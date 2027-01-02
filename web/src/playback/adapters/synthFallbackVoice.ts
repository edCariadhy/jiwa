import type { InstrumentKind } from "../../contracts/playback";
import { velocityToBrightnessScale, velocityToMusicalGain } from "../core/studioExpression";
import { TimbreProfileVO } from "../core/timbrePresets";
import type { ScheduledNoteCommand, VoiceRendererPort } from "../ports";
import type { WebAudioPartMixBusAdapter } from "./partMixBus";
import type { WebAudioSessionAdapter } from "./webAudioSession";

function clampLiveCutoffHz(baseCutoffHz: number, velocity: number): number {
  return Math.max(200, Math.min(18000, baseCutoffHz * velocityToBrightnessScale(velocity)));
}

interface SynthTimbreSpec {
  readonly osc1: OscillatorType;
  readonly osc2: OscillatorType;
  readonly detuneCents: number;
  readonly osc2Gain: number;
  readonly lpfMult: number;
  readonly lpfQ: number;
  readonly attackSec: number;
  readonly sustainRatio: number;
}

export const SYNTH_TIMBRES: Readonly<Record<InstrumentKind, SynthTimbreSpec>> = {
  vocal: { osc1: "sine", osc2: "triangle", detuneCents: 4, osc2Gain: 0.35, lpfMult: 5.0, lpfQ: 1.2, attackSec: 0.025, sustainRatio: 0.65 },
  piano: { osc1: "triangle", osc2: "sine", detuneCents: 3, osc2Gain: 0.35, lpfMult: 5.0, lpfQ: 1.2, attackSec: 0.005, sustainRatio: 0.28 },
  strings: { osc1: "sawtooth", osc2: "sawtooth", detuneCents: 8, osc2Gain: 0.45, lpfMult: 4.0, lpfQ: 1.0, attackSec: 0.045, sustainRatio: 0.78 },
  woodwind: { osc1: "square", osc2: "triangle", detuneCents: 2, osc2Gain: 0.3, lpfMult: 3.5, lpfQ: 1.5, attackSec: 0.018, sustainRatio: 0.72 },
  brass: { osc1: "sawtooth", osc2: "triangle", detuneCents: 5, osc2Gain: 0.4, lpfMult: 3.2, lpfQ: 1.8, attackSec: 0.022, sustainRatio: 0.75 },
  organ: { osc1: "square", osc2: "sine", detuneCents: 1, osc2Gain: 0.5, lpfMult: 6.0, lpfQ: 0.8, attackSec: 0.008, sustainRatio: 0.92 },
};

interface ActiveSynthVoice {
  readonly voiceId: string;
  readonly audioStartSec: number;
  readonly osc1: OscillatorNode;
  readonly osc2: OscillatorNode;
  readonly osc2Gain: GainNode;
  readonly filter: BiquadFilterNode;
  readonly env: GainNode;
  readonly lfo?: OscillatorNode;
  readonly lfoGain?: GainNode;
  stopped: boolean;
}

/**
 * Deterministic 2-oscillator Web Audio fallback routed through PartMixBusPort
 * with identical Hot-Swap cancel/fadeOut/hairpin semantics and headless CI no-op safety.
 */
export class SynthFallbackVoiceAdapter implements VoiceRendererPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly mixBus: WebAudioPartMixBusAdapter | null;
  private readonly releaseFadeSec: number;
  private readonly activeVoices = new Map<string, ActiveSynthVoice>();
  private fallbackMaster: GainNode | null = null;
  private fallbackCtx: AudioContext | null = null;

  constructor(
    session: WebAudioSessionAdapter,
    mixBus: WebAudioPartMixBusAdapter | null = null,
    releaseFadeSec = 0.015
  ) {
    this.session = session;
    this.mixBus = mixBus;
    this.releaseFadeSec = releaseFadeSec;
  }

  activeVoiceCount(): number {
    return this.activeVoices.size;
  }

  scheduleNote(cmd: ScheduledNoteCommand): void {
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    const inputs = this.mixBus?.getPartInputs(cmd.partId);
    const dest: AudioNode = inputs
      ? cmd.instrument === "vocal"
        ? inputs.vocalInput
        : inputs.pianoInput
      : this.mixBus?.getMasterNode() ?? this.ensureFallbackMaster(ctx);

    const freq = 440 * Math.pow(2, (cmd.midiPitch - 69) / 12);
    const start = cmd.audioStartSec;
    const noteEnd = start + cmd.durationSec;

    let osc1Type: OscillatorType;
    let osc2Type: OscillatorType;
    let detuneCents: number;
    let osc2GainValue: number;
    let cutoffHz: number;
    let filterQ: number;
    let attackSec: number;
    let releaseSec: number;
    let sustainRatio: number;
    let vibEnabled = false;
    let vibDepthCents = 0;
    let vibRateHz = 0;

    if (cmd.timbre) {
      const profile = TimbreProfileVO.fromDTO(cmd.timbre);
      const recipe = profile.recipe();
      const lpf = profile.computeBrightnessFilter(freq);
      const adsr = profile.computeAdsr(cmd.durationSec);
      const warmth = profile.computeWarmth();
      const vib = profile.computeVibrato();
      osc1Type = recipe.osc1;
      osc2Type = recipe.osc2;
      detuneCents = warmth.detuneCents;
      osc2GainValue = warmth.osc2Gain;
      cutoffHz = lpf.cutoffHz;
      filterQ = lpf.q;
      attackSec = adsr.attackSec;
      releaseSec = adsr.releaseSec;
      sustainRatio = recipe.sustainRatio;
      vibEnabled = vib.enabled;
      vibDepthCents = vib.depthCents;
      vibRateHz = vib.rateHz;
    } else {
      const legacy = SYNTH_TIMBRES[cmd.instrument] ?? SYNTH_TIMBRES.piano;
      osc1Type = legacy.osc1;
      osc2Type = legacy.osc2;
      detuneCents = legacy.detuneCents;
      osc2GainValue = legacy.osc2Gain;
      cutoffHz = Math.min(8000, freq * legacy.lpfMult);
      filterQ = legacy.lpfQ;
      attackSec = legacy.attackSec;
      releaseSec = this.releaseFadeSec;
      sustainRatio = legacy.sustainRatio;
    }

    const osc1 = ctx.createOscillator();
    osc1.type = osc1Type;
    osc1.frequency.setValueAtTime(freq, start);

    const osc2 = ctx.createOscillator();
    osc2.type = osc2Type;
    osc2.frequency.setValueAtTime(freq, start);
    osc2.detune.setValueAtTime(detuneCents, start);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(osc2GainValue, start);

    const startCutoff = clampLiveCutoffHz(cutoffHz, cmd.velocity);
    const endCutoff = clampLiveCutoffHz(cutoffHz, cmd.endVelocity);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(startCutoff, start);
    if (Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start) {
      filter.frequency.linearRampToValueAtTime(endCutoff, noteEnd);
    }
    filter.Q.setValueAtTime(filterQ, start);

    let lfo: OscillatorNode | undefined;
    let lfoGain: GainNode | undefined;
    if (vibEnabled) {
      lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(vibRateHz, start);
      lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(vibDepthCents, start);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.detune);
      lfoGain.connect(osc2.detune);
    }

    // Envelope GainNode MUST be allocated last (voices.test.ts createdGains.at(-1) invariant).
    const env = ctx.createGain();
    const startPeak = velocityToMusicalGain(cmd.velocity, 0.85);
    const endPeak = velocityToMusicalGain(cmd.endVelocity, 0.85);
    const sustainGain = Math.max(0.0001, endPeak * sustainRatio);
    const attackEnd = start + attackSec;
    const releaseEnd = noteEnd + releaseSec;

    env.gain.setValueAtTime(0.0001, start);
    if (noteEnd <= attackEnd) {
      env.gain.linearRampToValueAtTime(startPeak, noteEnd);
    } else {
      env.gain.linearRampToValueAtTime(startPeak, attackEnd);
      env.gain.linearRampToValueAtTime(sustainGain, noteEnd);
    }
    env.gain.linearRampToValueAtTime(0.0001, releaseEnd);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(dest);

    const entry: ActiveSynthVoice = {
      voiceId: cmd.voiceId,
      audioStartSec: start,
      osc1,
      osc2,
      osc2Gain,
      filter,
      env,
      lfo,
      lfoGain,
      stopped: false,
    };
    this.activeVoices.set(cmd.voiceId, entry);

    osc1.onended = () => {
      if (this.activeVoices.get(cmd.voiceId) === entry) {
        this.activeVoices.delete(cmd.voiceId);
      }
      entry.stopped = true;
      try {
        osc1.disconnect();
        osc2.disconnect();
        osc2Gain.disconnect();
        filter.disconnect();
        env.disconnect();
        lfo?.disconnect();
        lfoGain?.disconnect();
      } catch {
        // Ignore teardown errors.
      }
    };

    osc1.start(start);
    osc2.start(start);
    lfo?.start(start);
    osc1.stop(releaseEnd + 0.005);
    osc2.stop(releaseEnd + 0.005);
    lfo?.stop(releaseEnd + 0.005);
  }

  cancelVoicesFrom(audioStartSec: number): void {
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;

    for (const [voiceId, entry] of Array.from(this.activeVoices.entries())) {
      if (entry.audioStartSec >= audioStartSec - 1e-6) {
        if (entry.audioStartSec > now + 1e-6) {
          this.silenceUnstartedEntry(entry, now);
        } else {
          this.stopEntry(entry, now, 0.002);
        }
        this.activeVoices.delete(voiceId);
      }
    }
  }

  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void {
    const entry = this.activeVoices.get(voiceId);
    if (!entry) return;
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    this.stopEntry(entry, Math.max(now, atAudioSec), fadeSec);
    this.activeVoices.delete(voiceId);
  }

  stopAll(fadeOutSec: number): void {
    const ctx = this.session.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    for (const entry of this.activeVoices.values()) {
      if (entry.audioStartSec > now + 1e-6) {
        this.silenceUnstartedEntry(entry, now);
      } else {
        this.stopEntry(entry, now, fadeOutSec);
      }
    }
    this.activeVoices.clear();
  }

  private silenceUnstartedEntry(entry: ActiveSynthVoice, now: number): void {
    if (entry.stopped) return;
    entry.stopped = true;
    try {
      entry.env.gain.cancelScheduledValues(now);
      entry.env.gain.setValueAtTime(0.0001, now);
      const stopAt = Math.max(now, entry.audioStartSec);
      entry.osc1.stop(stopAt);
      entry.osc2.stop(stopAt);
      entry.lfo?.stop(stopAt);
    } catch {
      // Ignore already-stopped oscillators.
    }
  }

  private stopEntry(entry: ActiveSynthVoice, atSec: number, fadeSec: number): void {
    if (entry.stopped) return;
    entry.stopped = true;
    const fade = Math.max(0.001, fadeSec);
    try {
      entry.env.gain.cancelScheduledValues(atSec);
      entry.env.gain.setValueAtTime(Math.max(0.0001, entry.env.gain.value), atSec);
      entry.env.gain.linearRampToValueAtTime(0.0001, atSec + fade);
      entry.osc1.stop(atSec + fade + 0.005);
      entry.osc2.stop(atSec + fade + 0.005);
      entry.lfo?.stop(atSec + fade + 0.005);
    } catch {
      // Ignore already-stopped oscillators.
    }
  }

  private ensureFallbackMaster(ctx: AudioContext): GainNode {
    if (!this.fallbackMaster || this.fallbackCtx !== ctx) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.75, ctx.currentTime);
      gain.connect(ctx.destination);
      this.fallbackMaster = gain;
      this.fallbackCtx = ctx;
    }
    return this.fallbackMaster;
  }
}
