import {
  LegatoCrossfadePlan,
  type LegatoPreviousVoice,
  StudioExpressionProfile,
} from "../core/studioExpression";
import { TimbreProfileVO } from "../core/timbrePresets";
import type {
  DecodedStudioZoneAsset,
  ScheduledNoteCommand,
  StudioSampleLoaderPort,
  VoiceRendererPort,
} from "../ports";
import type { WebAudioPartMixBusAdapter } from "./partMixBus";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export interface StudioSampleVoiceOptions {
  readonly releaseFadeSec?: number;
  readonly isEnabled?: () => boolean;
}

interface VoiceLayerNodes {
  readonly source: AudioBufferSourceNode;
  readonly filter: BiquadFilterNode;
  readonly lfo: OscillatorNode | null;
  readonly lfoGain: GainNode | null;
  readonly gain: GainNode;
  stopped: boolean;
}

interface ActiveStudioVoice extends LegatoPreviousVoice {
  readonly voiceId: string;
  readonly slotKey: string;
  readonly primary: VoiceLayerNodes;
  readonly secondary: VoiceLayerNodes | null;
  stopped: boolean;
}

interface LayerEnvelopeSpec {
  readonly startSec: number;
  readonly noteEndSec: number;
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly gainFloor: number;
  readonly startGain: number;
  readonly endGain: number;
  readonly startCutoffHz: number;
  readonly endCutoffHz: number;
  readonly lpfQ: number;
  readonly vibrato: { readonly enabled: boolean; readonly rateHz: number; readonly depthCents: number } | null;
}

function clampHz(hz: number): number {
  return Math.max(300, Math.min(18000, hz));
}

function velocityCurve(velocity: number): number {
  if (!Number.isFinite(velocity) || velocity <= 0) return 0;
  return Math.pow(Math.min(1, velocity / 127), 0.85);
}

function disconnectLayer(layer: VoiceLayerNodes): void {
  const nodes: AudioNode[] = [layer.source, layer.filter, layer.gain];
  if (layer.lfo) nodes.push(layer.lfo);
  if (layer.lfoGain) nodes.push(layer.lfoGain);
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      // Ignore teardown disconnect errors.
    }
  }
}

function stopLayer(layer: VoiceLayerNodes, atSec: number, fadeSec: number, silenceOnly: boolean): void {
  if (layer.stopped) return;
  layer.stopped = true;
  try {
    layer.gain.gain.cancelScheduledValues(atSec);
    if (silenceOnly) {
      layer.gain.gain.setValueAtTime(0.0001, atSec);
    } else {
      const safeFade = Math.max(0.001, fadeSec);
      layer.gain.gain.setValueAtTime(Math.max(0.0001, layer.gain.gain.value), atSec);
      layer.gain.gain.linearRampToValueAtTime(0.0001, atSec + safeFade);
    }
  } catch {
    // Ignore closed AudioParam errors.
  }
  const stopAt = silenceOnly ? atSec : atSec + Math.max(0.001, fadeSec) + 0.005;
  try {
    layer.source.stop(stopAt);
  } catch {
    // Ignore already-stopped AudioBufferSourceNode.
  }
  if (layer.lfo) {
    try {
      layer.lfo.stop(stopAt);
    } catch {
      // Ignore already-stopped LFO.
    }
  }
}

/**
 * Expressive 6-family studio sampler voice renderer with velocity LPF warmth,
 * chord-safe legato crossfades, synchronous fallback, and zero double-stop safety (SD-3B).
 */
export class StudioSampleVoiceAdapter implements VoiceRendererPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly studioLoader: StudioSampleLoaderPort;
  private readonly mixBus: WebAudioPartMixBusAdapter;
  private readonly fallbackVoice: VoiceRendererPort;
  private readonly isEnabled?: () => boolean;
  private readonly activeVoices = new Map<string, ActiveStudioVoice>();
  private readonly slotVoices = new Map<string, ActiveStudioVoice[]>();

  constructor(
    session: WebAudioSessionAdapter,
    studioLoader: StudioSampleLoaderPort,
    mixBus: WebAudioPartMixBusAdapter,
    fallbackVoice: VoiceRendererPort,
    options?: StudioSampleVoiceOptions
  ) {
    this.session = session;
    this.studioLoader = studioLoader;
    this.mixBus = mixBus;
    this.fallbackVoice = fallbackVoice;
    this.isEnabled = options?.isEnabled;
  }

  activeVoiceCount(): number {
    return this.activeVoices.size;
  }

  scheduleNote(cmd: ScheduledNoteCommand): void {
    if (this.isEnabled && !this.isEnabled()) {
      this.fallbackVoice.scheduleNote(cmd);
      return;
    }

    const effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument;
    const resolved = this.studioLoader.resolveZoneAsset(effectiveInstrument, cmd.midiPitch);
    if (!resolved) {
      this.fallbackVoice.scheduleNote(cmd);
      return;
    }

    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    const inputs = this.mixBus.getPartInputs(cmd.partId);
    const fallbackMaster = inputs ? null : this.mixBus.getMasterNode();
    if (!inputs && !fallbackMaster) return;

    const isVocal = effectiveInstrument === "vocal";
    const dest: AudioNode = inputs
      ? (isVocal ? inputs.vocalInput : inputs.pianoInput)
      : fallbackMaster!;

    const spec = this.buildEnvelopeSpec(cmd, effectiveInstrument);
    const slotKey = `${cmd.partId}:${cmd.voiceSlot}`;
    const legatoAttackSec = this.applyLegatoCrossfades(slotKey, cmd.audioStartSec, ctx.currentTime, spec.attackSec);
    const finalSpec: LayerEnvelopeSpec = { ...spec, attackSec: legatoAttackSec };

    // Schedule optional piano lead layer before primary envelope GainNode so createdGains.at(-1) holds.
    let secondary: VoiceLayerNodes | null = null;
    if (isVocal && !cmd.timbre) {
      const pianoResolved = this.studioLoader.resolveZoneAsset("piano", cmd.midiPitch);
      if (pianoResolved) {
        const pianoDest: AudioNode = inputs ? inputs.pianoInput : fallbackMaster!;
        secondary = this.createAndStartLayer(
          ctx,
          pianoResolved.asset,
          pianoResolved.playbackRate,
          pianoDest,
          finalSpec
        );
      }
    }

    const primary = this.createAndStartLayer(
      ctx,
      resolved.asset,
      resolved.playbackRate,
      dest,
      finalSpec
    );

    const entry: ActiveStudioVoice = {
      voiceId: cmd.voiceId,
      slotKey,
      audioStartSec: finalSpec.startSec,
      noteEndSec: finalSpec.noteEndSec,
      attackEndSec: finalSpec.startSec + finalSpec.attackSec,
      startGain: finalSpec.startGain,
      endGain: finalSpec.endGain,
      gainFloor: finalSpec.gainFloor,
      primary,
      secondary,
      stopped: false,
    };

    this.activeVoices.set(cmd.voiceId, entry);
    this.registerSlotVoice(slotKey, entry);

    primary.source.onended = () => {
      if (this.activeVoices.get(cmd.voiceId) === entry) {
        this.activeVoices.delete(cmd.voiceId);
      }
      this.removeSlotVoice(entry);
      entry.stopped = true;
      entry.primary.stopped = true;
      disconnectLayer(entry.primary);
      if (entry.secondary) {
        entry.secondary.stopped = true;
        disconnectLayer(entry.secondary);
      }
    };
  }

  cancelVoicesFrom(audioStartSec: number): void {
    this.fallbackVoice.cancelVoicesFrom(audioStartSec);
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;

    for (const [voiceId, entry] of Array.from(this.activeVoices.entries())) {
      if (entry.audioStartSec >= audioStartSec - 1e-6) {
        this.terminateEntry(entry, now, 0.002);
        this.activeVoices.delete(voiceId);
        this.removeSlotVoice(entry);
      }
    }
  }

  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void {
    this.fallbackVoice.fadeOutVoice(voiceId, atAudioSec, fadeSec);
    const entry = this.activeVoices.get(voiceId);
    if (!entry) return;
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    this.terminateEntry(entry, Math.max(now, atAudioSec), fadeSec, false);
    this.activeVoices.delete(voiceId);
    this.removeSlotVoice(entry);
  }

  stopAll(fadeOutSec: number): void {
    this.fallbackVoice.stopAll(fadeOutSec);
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    for (const entry of this.activeVoices.values()) {
      this.terminateEntry(entry, now, fadeOutSec);
    }
    this.activeVoices.clear();
    this.slotVoices.clear();
  }

  private buildEnvelopeSpec(
    cmd: ScheduledNoteCommand,
    instrument: ScheduledNoteCommand["instrument"]
  ): LayerEnvelopeSpec {
    const profile = StudioExpressionProfile.forInstrument(instrument);
    const startSec = cmd.audioStartSec;
    const noteEndSec = startSec + cmd.durationSec;
    const startGain = profile.computeLinearGain(cmd.velocity);
    const endGain = profile.computeLinearGain(cmd.endVelocity);

    if (cmd.timbre) {
      const timbreVo = TimbreProfileVO.fromDTO(cmd.timbre);
      const freq = 440 * Math.pow(2, (cmd.midiPitch - 69) / 12);
      const lpf = timbreVo.computeBrightnessFilter(freq);
      const adsr = timbreVo.computeAdsr(cmd.durationSec);
      const startCutoffHz = clampHz(lpf.cutoffHz * (0.55 + 0.65 * velocityCurve(cmd.velocity)));
      const endCutoffHz = clampHz(lpf.cutoffHz * (0.55 + 0.65 * velocityCurve(cmd.endVelocity)));
      return {
        startSec,
        noteEndSec,
        attackSec: adsr.attackSec,
        releaseSec: adsr.releaseSec,
        gainFloor: adsr.gainFloor,
        startGain,
        endGain,
        startCutoffHz,
        endCutoffHz,
        lpfQ: lpf.q,
        vibrato: timbreVo.computeVibrato(),
      };
    }

    return {
      startSec,
      noteEndSec,
      attackSec: profile.computeAttackSec(cmd.durationSec),
      releaseSec: profile.computeReleaseSec(),
      gainFloor: 0.0001,
      startGain,
      endGain,
      startCutoffHz: profile.computeVelocityLpfHz(cmd.velocity, cmd.midiPitch),
      endCutoffHz: profile.computeVelocityLpfHz(cmd.endVelocity, cmd.midiPitch),
      lpfQ: profile.lpfQ,
      vibrato: null,
    };
  }

  private applyLegatoCrossfades(
    slotKey: string,
    nextStartSec: number,
    nowSec: number,
    baseAttackSec: number
  ): number {
    const entries = this.slotVoices.get(slotKey);
    if (!entries || entries.length === 0) return baseAttackSec;

    let incomingAttack = baseAttackSec;
    for (const prev of entries) {
      if (prev.stopped) continue;
      const plan = LegatoCrossfadePlan.evaluate(prev, nextStartSec, nowSec);
      if (!plan) continue;
      try {
        prev.primary.gain.gain.cancelScheduledValues(plan.fadeStartSec);
        prev.primary.gain.gain.setValueAtTime(plan.prevAnchorGain, plan.fadeStartSec);
        prev.primary.gain.gain.linearRampToValueAtTime(0.0001, plan.fadeEndSec);
        if (prev.secondary) {
          prev.secondary.gain.gain.cancelScheduledValues(plan.fadeStartSec);
          prev.secondary.gain.gain.setValueAtTime(plan.prevAnchorGain, plan.fadeStartSec);
          prev.secondary.gain.gain.linearRampToValueAtTime(0.0001, plan.fadeEndSec);
        }
      } catch {
        // Ignore closed AudioParam errors.
      }
      incomingAttack = Math.min(incomingAttack, plan.incomingAttackSec(baseAttackSec));
    }
    return incomingAttack;
  }

  private createAndStartLayer(
    ctx: AudioContext,
    asset: DecodedStudioZoneAsset,
    playbackRate: number,
    dest: AudioNode,
    spec: LayerEnvelopeSpec
  ): VoiceLayerNodes {
    const releaseEndSec = spec.noteEndSec + spec.releaseSec;

    const source = ctx.createBufferSource();
    source.buffer = asset.audioBuffer;
    source.playbackRate.setValueAtTime(playbackRate, spec.startSec);
    if (asset.loop) {
      source.loop = true;
      source.loopStart = asset.loopStartSec;
      source.loopEnd = asset.loopEndSec;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(spec.startCutoffHz, spec.startSec);
    filter.Q.setValueAtTime(spec.lpfQ, spec.startSec);
    if (Math.abs(spec.endCutoffHz - spec.startCutoffHz) > 1) {
      filter.frequency.linearRampToValueAtTime(spec.endCutoffHz, spec.noteEndSec);
    }

    let lfo: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    if (spec.vibrato?.enabled && "detune" in source && source.detune != null) {
      lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(spec.vibrato.rateHz, spec.startSec);
      lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(spec.vibrato.depthCents, spec.startSec);
      lfo.connect(lfoGain);
      lfoGain.connect(source.detune);
    }

    // Envelope GainNode allocated last to preserve createdGains.at(-1) invariant.
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(spec.gainFloor, spec.startSec);
    const attackEnd = spec.startSec + spec.attackSec;
    if (spec.noteEndSec <= attackEnd) {
      gain.gain.linearRampToValueAtTime(spec.startGain, spec.noteEndSec);
    } else {
      gain.gain.linearRampToValueAtTime(spec.startGain, attackEnd);
      gain.gain.linearRampToValueAtTime(spec.endGain, spec.noteEndSec);
    }
    gain.gain.linearRampToValueAtTime(0.0001, releaseEndSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    source.start(spec.startSec);
    if (lfo) lfo.start(spec.startSec);
    source.stop(releaseEndSec + 0.005);
    if (lfo) lfo.stop(releaseEndSec + 0.005);

    return { source, filter, lfo, lfoGain, gain, stopped: false };
  }

  private terminateEntry(
    entry: ActiveStudioVoice,
    nowSec: number,
    fadeSec: number,
    allowUnstartedSilence = true
  ): void {
    if (entry.stopped) return;
    entry.stopped = true;
    const silenceOnly = allowUnstartedSilence && entry.audioStartSec > nowSec + 1e-6;
    const stopAt = silenceOnly ? Math.max(nowSec, entry.audioStartSec) : nowSec;
    stopLayer(entry.primary, stopAt, fadeSec, silenceOnly);
    if (entry.secondary) stopLayer(entry.secondary, stopAt, fadeSec, silenceOnly);
  }

  private registerSlotVoice(slotKey: string, entry: ActiveStudioVoice): void {
    let list = this.slotVoices.get(slotKey);
    if (!list) {
      list = [];
      this.slotVoices.set(slotKey, list);
    }
    list.push(entry);
  }

  private removeSlotVoice(entry: ActiveStudioVoice): void {
    const list = this.slotVoices.get(entry.slotKey);
    if (!list) return;
    const idx = list.indexOf(entry);
    if (idx !== -1) list.splice(idx, 1);
    if (list.length === 0) this.slotVoices.delete(entry.slotKey);
  }
}
