import type { PartTimbrePlan } from "../../contracts/playback";
import { StagePositionVO, getFormantBankSpec, isVocalRole } from "../core/mixAndStage";
import {
  STUDIO_FAMILY_REVERB_SENDS,
  synthesizeFallbackHallIrSamples,
} from "../core/studioExpression";
import { interpolateVowelFormants } from "../core/timbrePresets";
import type {
  AudioSpectrumFrame,
  AudioSpectrumTapPort,
  HallReverbBusPort,
  HallReverbTelemetry,
  PartMixBusPort,
  PartMixTarget,
  PlaybackPartRole,
  StageAcousticParams,
  TimbreFormantBusPort,
} from "../ports";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export interface PartBusTelemetry {
  readonly partId: string;
  readonly role: PlaybackPartRole;
  readonly partMixGain: number;
  readonly vocalSendGain: number;
  readonly pianoSendGain: number;
  readonly pan: number;
  readonly depthGainLinear: number;
  readonly lpfHz: number;
  readonly activeFormantCount?: number;
  readonly vowelMorphPct?: number;
}

export interface PartBusInputs {
  readonly pianoInput: GainNode;
  readonly vocalInput: GainNode;
}

interface FormantBandNodes {
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
}

interface PartBusNodes {
  readonly role: PlaybackPartRole;
  readonly pianoInput: GainNode;
  readonly vocalInput: GainNode;
  formantBands: FormantBandNodes[];
  readonly partMixGain: GainNode;
  readonly depthLpf: BiquadFilterNode;
  readonly depthGain: GainNode;
  readonly panner: StereoPannerNode | null;
  reverbSendGain: GainNode | null;
}

export interface WebAudioPartMixBusOptions {
  readonly initialReverbWetGain?: number;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function rampParam(param: AudioParam, target: number, now: number, rampSec: number): void {
  const safeRamp = Math.max(0.001, rampSec);
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(target, now + safeRamp);
}

const DEFAULT_SPECTRUM_FFT_SIZE = 256;
const DEFAULT_SPECTRUM_SMOOTHING = 0.82;
const DEFAULT_SPECTRUM_SAMPLE_RATE = 44100;

function resolvePositiveSampleRate(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  return DEFAULT_SPECTRUM_SAMPLE_RATE;
}

function resolveSpectrumDimensions(
  rawFftSize: unknown,
  rawBinCount: unknown
): { readonly fftSize: number; readonly binCount: number } {
  const fftSize =
    typeof rawFftSize === "number" && Number.isFinite(rawFftSize) && rawFftSize >= 2
      ? Math.floor(rawFftSize)
      : DEFAULT_SPECTRUM_FFT_SIZE;
  const binCount =
    typeof rawBinCount === "number" && Number.isFinite(rawBinCount) && rawBinCount >= 1
      ? Math.floor(rawBinCount)
      : Math.max(1, Math.floor(fftSize / 2));
  return { fftSize, binCount };
}

function isUsableArrayBufferView(
  buf: Uint8Array | undefined,
  minLen: number
): buf is Uint8Array<ArrayBuffer> {
  return buf !== undefined && buf.length >= minLen && buf.buffer instanceof ArrayBuffer;
}

/**
 * Passive dead-end AnalyserNode side-branch with zero-allocation Uint8Array<ArrayBuffer> reuse
 * and fault-isolated lifecycle management.
 */
class PassiveSpectrumTap {
  private analyser: AnalyserNode | null = null;
  private ctx: AudioContext | null = null;
  private freqBuf: Uint8Array<ArrayBuffer> | null = null;
  private waveBuf: Uint8Array<ArrayBuffer> | null = null;

  attach(ctx: AudioContext, tapSource: AudioNode): void {
    this.dispose();
    if (typeof ctx.createAnalyser !== "function") return;
    try {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = DEFAULT_SPECTRUM_FFT_SIZE;
      analyser.smoothingTimeConstant = DEFAULT_SPECTRUM_SMOOTHING;
      tapSource.connect(analyser);
      this.analyser = analyser;
      this.ctx = ctx;
    } catch {
      this.dispose();
    }
  }

  sample(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null {
    const analyser = this.analyser;
    const ctx = this.ctx;
    if (!analyser || !ctx || ctx.state === "closed") return null;
    if (
      typeof analyser.getByteFrequencyData !== "function" ||
      typeof analyser.getByteTimeDomainData !== "function"
    ) {
      return null;
    }

    const { fftSize, binCount } = resolveSpectrumDimensions(
      analyser.fftSize,
      analyser.frequencyBinCount
    );
    const freq = this.selectFrequencyBuffer(freqOut, binCount);
    const wave = this.selectWaveformBuffer(waveOut, fftSize);

    try {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(wave);
    } catch {
      return null;
    }

    return {
      frequencyData: freq,
      timeDomainData: wave,
      sampleRate: resolvePositiveSampleRate(ctx.sampleRate),
      fftSize,
    };
  }

  dispose(): void {
    const analyser = this.analyser;
    this.analyser = null;
    this.ctx = null;
    this.freqBuf = null;
    this.waveBuf = null;
    if (!analyser) return;
    try {
      analyser.disconnect();
    } catch {
      // Ignore teardown disconnect errors.
    }
  }

  private selectFrequencyBuffer(
    callerBuf: Uint8Array | undefined,
    binCount: number
  ): Uint8Array<ArrayBuffer> {
    if (isUsableArrayBufferView(callerBuf, binCount)) return callerBuf;
    if (!this.freqBuf || this.freqBuf.length !== binCount) {
      this.freqBuf = new Uint8Array(new ArrayBuffer(binCount));
    }
    return this.freqBuf;
  }

  private selectWaveformBuffer(
    callerBuf: Uint8Array | undefined,
    fftSize: number
  ): Uint8Array<ArrayBuffer> {
    if (isUsableArrayBufferView(callerBuf, fftSize)) return callerBuf;
    if (!this.waveBuf || this.waveBuf.length !== fftSize) {
      this.waveBuf = new Uint8Array(new ArrayBuffer(fftSize));
    }
    return this.waveBuf;
  }
}

/**
 * Web Audio per-part mixing, 3-band parallel vocal formant bank, 2D Choir Stage spatializer,
 * and master DynamicsCompressorNode bus. Degrades cleanly in headless environments.
 */
export class WebAudioPartMixBusAdapter
  implements PartMixBusPort, TimbreFormantBusPort, HallReverbBusPort, AudioSpectrumTapPort
{
  private readonly session: WebAudioSessionAdapter;
  private readonly buses = new Map<string, PartBusNodes>();
  private readonly telemetry = new Map<string, PartBusTelemetry>();
  private readonly partReverbSends = new Map<string, number>();
  private readonly spectrumTap = new PassiveSpectrumTap();
  private masterOut: AudioNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterCtx: AudioContext | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbReturnGain: GainNode | null = null;
  private reverbWetGain: number;
  private decodedIrBuffer: AudioBuffer | null = null;
  private fallbackIrBuffer: AudioBuffer | null = null;
  private fallbackIrCtx: AudioContext | null = null;

  constructor(session: WebAudioSessionAdapter, options?: WebAudioPartMixBusOptions) {
    this.session = session;
    this.reverbWetGain = clampUnit(options?.initialReverbWetGain ?? 0);
  }

  ensurePartBus(partId: string, role: PlaybackPartRole): void {
    const vocal = isVocalRole(role);
    const existingTel = this.telemetry.get(partId);
    if (!existingTel) {
      const stage = StagePositionVO.defaultForRole(role).toAcousticParams();
      this.telemetry.set(partId, {
        partId,
        role,
        partMixGain: 1.0,
        vocalSendGain: vocal ? 1.0 : 0.0,
        pianoSendGain: vocal ? 0.0 : 1.0,
        pan: stage.pan,
        depthGainLinear: stage.depthGainLinear,
        lpfHz: stage.lpfHz,
      });
    } else if (existingTel.role !== role) {
      this.telemetry.set(partId, {
        ...existingTel,
        role,
        vocalSendGain: vocal ? 1.0 : 0.0,
        pianoSendGain: vocal ? 0.0 : 1.0,
      });
    }

    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    const existingNodes = this.buses.get(partId);
    if (existingNodes && this.masterCtx === ctx) {
      if (existingNodes.role === role) return;
      this.disconnectBusNodes(existingNodes);
      this.buses.delete(partId);
    }

    const master = this.ensureMasterBus(ctx);
    const tel = this.telemetry.get(partId)!;

    const pianoInput = ctx.createGain();
    pianoInput.gain.setValueAtTime(tel.pianoSendGain, ctx.currentTime);

    const vocalInput = ctx.createGain();
    vocalInput.gain.setValueAtTime(tel.vocalSendGain, ctx.currentTime);

    const partMixGain = ctx.createGain();
    partMixGain.gain.setValueAtTime(tel.partMixGain, ctx.currentTime);

    const depthLpf = ctx.createBiquadFilter();
    depthLpf.type = "lowpass";
    depthLpf.frequency.setValueAtTime(tel.lpfHz, ctx.currentTime);
    depthLpf.Q.setValueAtTime(0.707, ctx.currentTime);

    const depthGain = ctx.createGain();
    depthGain.gain.setValueAtTime(tel.depthGainLinear, ctx.currentTime);

    const panner =
      typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(tel.pan, ctx.currentTime);
    }

    // 3-band parallel vocal formant bank (allocated solely for vocal roles)
    const formantBands: FormantBandNodes[] = [];
    if (vocal) {
      const spec = getFormantBankSpec(role);
      for (const band of spec.bands) {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(band.frequencyHz, ctx.currentTime);
        bp.Q.setValueAtTime(band.q, ctx.currentTime);

        const bandGain = ctx.createGain();
        bandGain.gain.setValueAtTime(band.gainLinear, ctx.currentTime);

        vocalInput.connect(bp);
        bp.connect(bandGain);
        bandGain.connect(partMixGain);
        formantBands.push({ filter: bp, gain: bandGain });
      }
    }

    pianoInput.connect(partMixGain);
    partMixGain.connect(depthLpf);
    depthLpf.connect(depthGain);
    const stageOut: AudioNode = panner ?? depthGain;
    if (panner) {
      depthGain.connect(panner);
      panner.connect(master);
    } else {
      depthGain.connect(master);
    }

    const nodes: PartBusNodes = {
      role,
      pianoInput,
      vocalInput,
      formantBands,
      partMixGain,
      depthLpf,
      depthGain,
      panner,
      reverbSendGain: null,
    };
    this.buses.set(partId, nodes);

    if (this.reverbWetGain > 0 && typeof ctx.createConvolver === "function") {
      const convolver = this.ensureReverbChain(ctx);
      if (convolver) {
        this.attachPartReverbSend(ctx, partId, nodes, stageOut, convolver);
      }
    }

    const curTel = this.telemetry.get(partId)!;
    this.telemetry.set(partId, { ...curTel, activeFormantCount: formantBands.length });
  }

  applyMixTargets(targets: readonly PartMixTarget[], rampSec: number): void {
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;

    for (const target of targets) {
      const prev = this.telemetry.get(target.partId);
      if (prev) {
        this.telemetry.set(target.partId, {
          ...prev,
          partMixGain: target.partMixGain,
          vocalSendGain: target.vocalSendGain,
          pianoSendGain: target.pianoSendGain,
        });
      }

      const nodes = this.buses.get(target.partId);
      if (nodes && ctx && ctx.state !== "closed") {
        rampParam(nodes.partMixGain.gain, target.partMixGain, now, rampSec);
        rampParam(nodes.vocalInput.gain, target.vocalSendGain, now, rampSec);
        rampParam(nodes.pianoInput.gain, target.pianoSendGain, now, rampSec);
      }
    }
  }

  applyStageParams(partId: string, params: StageAcousticParams, rampSec: number): void {
    const prev = this.telemetry.get(partId);
    if (prev) {
      this.telemetry.set(partId, {
        ...prev,
        pan: params.pan,
        depthGainLinear: params.depthGainLinear,
        lpfHz: params.lpfHz,
      });
    }

    const ctx = this.session.getAudioContext();
    const nodes = this.buses.get(partId);
    if (nodes && ctx && ctx.state !== "closed") {
      const now = ctx.currentTime;
      rampParam(nodes.depthGain.gain, params.depthGainLinear, now, rampSec);
      rampParam(nodes.depthLpf.frequency, params.lpfHz, now, rampSec);
      if (nodes.panner) {
        rampParam(nodes.panner.pan, params.pan, now, rampSec);
      }
    }
  }

  applyTimbreFormants(
    partId: string,
    timbre: PartTimbrePlan | undefined,
    rampSec: number
  ): void {
    const prevTel = this.telemetry.get(partId);
    const ctx = this.session.getAudioContext();
    const nodes = this.buses.get(partId);
    const isVocal = timbre?.instrument === "vocal";
    const wasVocal = nodes
      ? nodes.formantBands.length === 3
      : (prevTel?.activeFormantCount ?? (prevTel ? (isVocalRole(prevTel.role) ? 3 : 0) : 0)) === 3;
    const modeChanged = timbre !== undefined && isVocal !== wasVocal;

    if (prevTel) {
      this.telemetry.set(partId, {
        ...prevTel,
        vocalSendGain: modeChanged ? (isVocal ? 1.0 : 0.0) : prevTel.vocalSendGain,
        pianoSendGain: modeChanged ? (isVocal ? 0.0 : 1.0) : prevTel.pianoSendGain,
        activeFormantCount: isVocal ? 3 : timbre ? 0 : prevTel.activeFormantCount,
        vowelMorphPct: isVocal ? timbre.vowelMorphPct : undefined,
      });
    }

    if (!nodes || !ctx || ctx.state === "closed" || !timbre) return;

    const now = ctx.currentTime;
    if (isVocal) {
      const targetBands = interpolateVowelFormants(timbre.vowelMorphPct);
      if (nodes.formantBands.length === 3) {
        // Zero-realloc morphing: ramp existing 3 bandpass filters in place, preserving mix send gains.
        for (let i = 0; i < 3; i++) {
          const bandNodes = nodes.formantBands[i]!;
          const target = targetBands[i]!;
          rampParam(bandNodes.filter.frequency, target.frequencyHz, now, rampSec);
          rampParam(bandNodes.filter.Q, target.q, now, rampSec);
          rampParam(bandNodes.gain.gain, target.gainLinear, now, rampSec);
        }
        return;
      }
      this.clearFormantBands(nodes);
      const created: FormantBandNodes[] = [];
      for (const target of targetBands) {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(target.frequencyHz, now);
        bp.Q.setValueAtTime(target.q, now);
        const bandGain = ctx.createGain();
        bandGain.gain.setValueAtTime(target.gainLinear, now);
        nodes.vocalInput.connect(bp);
        bp.connect(bandGain);
        bandGain.connect(nodes.partMixGain);
        created.push({ filter: bp, gain: bandGain });
      }
      nodes.formantBands = created;
      rampParam(nodes.vocalInput.gain, 1.0, now, rampSec);
      rampParam(nodes.pianoInput.gain, 0.0, now, rampSec);
      return;
    }

    this.clearFormantBands(nodes);
    if (modeChanged) {
      rampParam(nodes.vocalInput.gain, 0.0, now, rampSec);
      rampParam(nodes.pianoInput.gain, 1.0, now, rampSec);
    }
  }

  private clearFormantBands(nodes: PartBusNodes): void {
    for (const band of nodes.formantBands) {
      try {
        band.filter.disconnect();
        band.gain.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
    }
    nodes.formantBands = [];
  }

  getPartInputs(partId: string): PartBusInputs | null {
    const nodes = this.buses.get(partId);
    if (!nodes) return null;
    return { pianoInput: nodes.pianoInput, vocalInput: nodes.vocalInput };
  }

  getPartTelemetry(partId: string): PartBusTelemetry | undefined {
    return this.telemetry.get(partId);
  }

  getMasterNode(): AudioNode | null {
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return null;
    return this.ensureMasterBus(ctx);
  }

  sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null {
    return this.spectrumTap.sample(freqOut, waveOut);
  }

  setReverbWetGain(wetGain: number, rampSec: number): void {
    const safeWet = clampUnit(wetGain);
    this.reverbWetGain = safeWet;
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    if (safeWet === 0) {
      if (this.reverbReturnGain && this.masterCtx === ctx) {
        rampParam(this.reverbReturnGain.gain, 0, ctx.currentTime, rampSec);
      }
      return;
    }

    const convolver = this.ensureReverbChain(ctx, false);
    if (!convolver || !this.reverbReturnGain) return;
    rampParam(this.reverbReturnGain.gain, safeWet, ctx.currentTime, rampSec);
  }

  setPartReverbSend(partId: string, sendGain: number, rampSec: number): void {
    const safeSend = clampUnit(sendGain);
    this.partReverbSends.set(partId, safeSend);
    const ctx = this.session.getAudioContext();
    const nodes = this.buses.get(partId);
    if (nodes?.reverbSendGain && ctx && ctx.state !== "closed") {
      rampParam(nodes.reverbSendGain.gain, safeSend, ctx.currentTime, rampSec);
    }
  }

  setReverbImpulseResponse(buffer: AudioBuffer | null): void {
    if (buffer !== null && (buffer.numberOfChannels < 1 || buffer.length < 2)) {
      return;
    }
    this.decodedIrBuffer = buffer;
    const ctx = this.session.getAudioContext();
    if (!this.convolver || !this.reverbReturnGain || !ctx || ctx.state === "closed") return;
    if (this.masterCtx !== ctx) return;

    const targetBuffer = buffer ?? this.getOrCreateFallbackIr(ctx);
    this.convolver.normalize = true;
    if (targetBuffer) {
      this.convolver.buffer = targetBuffer;
    }
    if (this.reverbWetGain > 0) {
      const now = ctx.currentTime;
      this.reverbReturnGain.gain.cancelScheduledValues(now);
      this.reverbReturnGain.gain.setValueAtTime(0.0001, now);
      this.reverbReturnGain.gain.linearRampToValueAtTime(this.reverbWetGain, now + 0.015);
    }
  }

  getReverbTelemetry(): HallReverbTelemetry {
    const ctx = this.session.getAudioContext();
    const supported = Boolean(
      ctx && ctx.state !== "closed" && typeof ctx.createConvolver === "function"
    );
    let partSendCount = 0;
    for (const nodes of this.buses.values()) {
      if (nodes.reverbSendGain) partSendCount += 1;
    }
    const irSource: HallReverbTelemetry["irSource"] = !this.convolver
      ? "none"
      : this.decodedIrBuffer
        ? "decoded-studio"
        : this.fallbackIrBuffer
          ? "synthetic-fallback"
          : "none";
    return {
      supported,
      active: Boolean(supported && this.convolver && this.reverbWetGain > 0),
      wetGain: this.reverbWetGain,
      irSource,
      partSendCount,
    };
  }

  private disconnectBusNodes(nodes: PartBusNodes): void {
    try {
      nodes.pianoInput.disconnect();
      nodes.vocalInput.disconnect();
      for (const band of nodes.formantBands) {
        band.filter.disconnect();
        band.gain.disconnect();
      }
      nodes.partMixGain.disconnect();
      nodes.depthLpf.disconnect();
      nodes.depthGain.disconnect();
      nodes.panner?.disconnect();
      nodes.reverbSendGain?.disconnect();
      nodes.reverbSendGain = null;
    } catch {
      // Ignore teardown disconnect errors.
    }
  }

  dispose(): void {
    for (const nodes of this.buses.values()) {
      this.disconnectBusNodes(nodes);
    }
    this.buses.clear();
    if (this.convolver) {
      try {
        this.convolver.buffer = null;
      } catch {
        // Ignore teardown errors.
      }
      try {
        this.convolver.disconnect();
      } catch {
        // Ignore teardown errors.
      }
      this.convolver = null;
    }
    try {
      this.reverbReturnGain?.disconnect();
    } catch {
      // Ignore teardown errors.
    }
    this.reverbReturnGain = null;
    this.fallbackIrBuffer = null;
    this.fallbackIrCtx = null;
    this.decodedIrBuffer = null;
    try {
      this.masterOut?.disconnect();
    } catch {
      // Ignore
    }
    this.masterOut = null;
    try {
      this.masterLimiter?.disconnect();
    } catch {
      // Ignore
    }
    this.masterLimiter = null;
    this.spectrumTap.dispose();
    this.masterCtx = null;
  }

  private ensureReverbChain(ctx: AudioContext, autoRamp = true): ConvolverNode | null {
    if (typeof ctx.createConvolver !== "function") return null;
    if (this.convolver && this.reverbReturnGain && this.masterCtx === ctx) {
      return this.convolver;
    }

    const master = this.ensureMasterBus(ctx);
    const convolver = ctx.createConvolver();
    const returnGain = ctx.createGain();
    returnGain.gain.setValueAtTime(0, ctx.currentTime);

    const irBuffer = this.decodedIrBuffer ?? this.getOrCreateFallbackIr(ctx);
    convolver.normalize = true;
    if (irBuffer) {
      convolver.buffer = irBuffer;
    }

    convolver.connect(returnGain);
    returnGain.connect(master);

    this.convolver = convolver;
    this.reverbReturnGain = returnGain;

    if (autoRamp && this.reverbWetGain > 0) {
      rampParam(returnGain.gain, this.reverbWetGain, ctx.currentTime, 0.03);
    }

    for (const [partId, nodes] of this.buses.entries()) {
      if (!nodes.reverbSendGain) {
        this.attachPartReverbSend(ctx, partId, nodes, nodes.panner ?? nodes.depthGain, convolver);
      }
    }
    return convolver;
  }

  private attachPartReverbSend(
    ctx: AudioContext,
    partId: string,
    nodes: PartBusNodes,
    stageOut: AudioNode,
    convolver: ConvolverNode
  ): void {
    const defaultSend = isVocalRole(nodes.role)
      ? STUDIO_FAMILY_REVERB_SENDS.choir
      : STUDIO_FAMILY_REVERB_SENDS.piano;
    const sendTarget = this.partReverbSends.get(partId) ?? defaultSend;
    const sendGain = ctx.createGain();
    sendGain.gain.setValueAtTime(sendTarget, ctx.currentTime);
    stageOut.connect(sendGain);
    sendGain.connect(convolver);
    nodes.reverbSendGain = sendGain;
  }

  private getOrCreateFallbackIr(ctx: AudioContext): AudioBuffer | null {
    if (this.fallbackIrBuffer && this.fallbackIrCtx === ctx) {
      return this.fallbackIrBuffer;
    }
    if (typeof ctx.createBuffer !== "function") return null;
    const pcm = synthesizeFallbackHallIrSamples(ctx.sampleRate ?? 44100);
    const buffer = ctx.createBuffer(2, pcm.length, pcm.sampleRate);
    buffer.getChannelData(0).set(pcm.left);
    buffer.getChannelData(1).set(pcm.right);
    this.fallbackIrBuffer = buffer;
    this.fallbackIrCtx = ctx;
    return buffer;
  }

  private ensureMasterBus(ctx: AudioContext): AudioNode {
    if (this.masterOut && this.masterCtx === ctx) {
      return this.masterOut;
    }
    const headroomTrim = ctx.createGain();
    headroomTrim.gain.setValueAtTime(0.42, ctx.currentTime);
    if (typeof ctx.createDynamicsCompressor === "function") {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-2, ctx.currentTime);
      limiter.knee.setValueAtTime(4, ctx.currentTime);
      limiter.ratio.setValueAtTime(12, ctx.currentTime);
      limiter.attack.setValueAtTime(0.003, ctx.currentTime);
      limiter.release.setValueAtTime(0.08, ctx.currentTime);
      headroomTrim.connect(limiter);
      limiter.connect(ctx.destination);
      this.masterLimiter = limiter;
    } else {
      headroomTrim.connect(ctx.destination);
      this.masterLimiter = null;
    }
    this.spectrumTap.attach(ctx, this.masterLimiter ?? headroomTrim);
    this.masterOut = headroomTrim;
    this.masterCtx = ctx;
    return headroomTrim;
  }
}
