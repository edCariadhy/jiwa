import { StagePositionVO, getFormantBankSpec, isVocalRole } from "../core/mixAndStage";
import type {
  PartMixBusPort,
  PartMixTarget,
  PlaybackPartRole,
  StageAcousticParams,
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
}

export interface PartBusInputs {
  readonly pianoInput: GainNode;
  readonly vocalInput: GainNode;
}

interface PartBusNodes {
  readonly role: PlaybackPartRole;
  readonly pianoInput: GainNode;
  readonly vocalInput: GainNode;
  readonly formantNodes: readonly AudioNode[];
  readonly partMixGain: GainNode;
  readonly depthLpf: BiquadFilterNode;
  readonly depthGain: GainNode;
  readonly panner: StereoPannerNode | null;
}

function rampParam(param: AudioParam, target: number, now: number, rampSec: number): void {
  const safeRamp = Math.max(0.001, rampSec);
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(target, now + safeRamp);
}

/**
 * Web Audio per-part mixing, 3-band parallel vocal formant bank, 2D Choir Stage spatializer,
 * and master DynamicsCompressorNode bus. Degrades cleanly in headless environments.
 */
export class WebAudioPartMixBusAdapter implements PartMixBusPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly buses = new Map<string, PartBusNodes>();
  private readonly telemetry = new Map<string, PartBusTelemetry>();
  private masterOut: AudioNode | null = null;
  private masterCtx: AudioContext | null = null;

  constructor(session: WebAudioSessionAdapter) {
    this.session = session;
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
    const formantNodes: AudioNode[] = [];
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
        formantNodes.push(bp, bandGain);
      }
    }

    pianoInput.connect(partMixGain);
    partMixGain.connect(depthLpf);
    depthLpf.connect(depthGain);
    if (panner) {
      depthGain.connect(panner);
      panner.connect(master);
    } else {
      depthGain.connect(master);
    }

    this.buses.set(partId, {
      role,
      pianoInput,
      vocalInput,
      formantNodes,
      partMixGain,
      depthLpf,
      depthGain,
      panner,
    });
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

  private disconnectBusNodes(nodes: PartBusNodes): void {
    try {
      nodes.pianoInput.disconnect();
      nodes.vocalInput.disconnect();
      for (const fn of nodes.formantNodes) fn.disconnect();
      nodes.partMixGain.disconnect();
      nodes.depthLpf.disconnect();
      nodes.depthGain.disconnect();
      nodes.panner?.disconnect();
    } catch {
      // Ignore teardown disconnect errors.
    }
  }

  dispose(): void {
    for (const nodes of this.buses.values()) {
      this.disconnectBusNodes(nodes);
    }
    this.buses.clear();
    try {
      this.masterOut?.disconnect();
    } catch {
      // Ignore
    }
    this.masterOut = null;
    this.masterCtx = null;
  }

  private ensureMasterBus(ctx: AudioContext): AudioNode {
    if (this.masterOut && this.masterCtx === ctx) {
      return this.masterOut;
    }
    let node: AudioNode;
    if (typeof ctx.createDynamicsCompressor === "function") {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-12, ctx.currentTime);
      comp.knee.setValueAtTime(12, ctx.currentTime);
      comp.ratio.setValueAtTime(4, ctx.currentTime);
      comp.attack.setValueAtTime(0.005, ctx.currentTime);
      comp.release.setValueAtTime(0.12, ctx.currentTime);
      comp.connect(ctx.destination);
      node = comp;
    } else {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.85, ctx.currentTime);
      gain.connect(ctx.destination);
      node = gain;
    }
    this.masterOut = node;
    this.masterCtx = ctx;
    return node;
  }
}
