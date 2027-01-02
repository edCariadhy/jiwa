import type { InstrumentKind } from "../../contracts/playback";
import type { PlaybackQualityMode } from "../ports";
import { type StudioBankFamily, instrumentToStudioFamily } from "./studioBankCatalog";

export const DEFAULT_HALL_REVERB_WET_GAIN = 0.3;

const FALLBACK_IR_DURATION_SEC = 1.1;
const FALLBACK_IR_SEED = 0x4a495749;
const FALLBACK_IR_PEAK_CAP = 0.82;
const FALLBACK_IR_FADE_SEC = 0.06;
const FALLBACK_IR_DAMP_ALPHA = 0.22;
const FALLBACK_IR_RT60_LN = -6.907755;

const LEGATO_CHORD_EPS_SEC = 1e-4;
const LEGATO_GAP_LIMIT_SEC = 0.025;
const LEGATO_MIN_FADE_SEC = 0.015;
const LEGATO_MAX_FADE_SEC = 0.04;
const LEGATO_GAIN_FLOOR = 0.0001;

const EARLY_TAP_MS: readonly (readonly [number, number, number])[] = [
  [12, 15.5, 0.56], [19, 22.5, -0.44], [27, 31, 0.38],
  [36, 41.5, -0.31], [45, 50, 0.27], [54, 60.5, -0.23],
  [64, 69.5, 0.19], [73, 79, -0.16], [82, 86, 0.13],
];

export interface StudioFamilyEnvelope {
  readonly attackMs: number;
  readonly releaseMs: number;
  readonly lpfMinHz: number;
  readonly lpfMaxHz: number;
  readonly lpfQ: number;
  readonly reverbSendGain: number;
  readonly sustainRatio: number;
}

export const STUDIO_FAMILY_ENVELOPES: Readonly<Record<StudioBankFamily, StudioFamilyEnvelope>> = {
  choir: { attackMs: 45, releaseMs: 240, lpfMinHz: 1100, lpfMaxHz: 5800, lpfQ: 0.75, reverbSendGain: 0.42, sustainRatio: 0.88 },
  strings: { attackMs: 65, releaseMs: 280, lpfMinHz: 950, lpfMaxHz: 6400, lpfQ: 0.8, reverbSendGain: 0.36, sustainRatio: 0.9 },
  brass: { attackMs: 38, releaseMs: 200, lpfMinHz: 750, lpfMaxHz: 7600, lpfQ: 1.1, reverbSendGain: 0.32, sustainRatio: 0.86 },
  woodwinds: { attackMs: 24, releaseMs: 130, lpfMinHz: 1000, lpfMaxHz: 6800, lpfQ: 0.9, reverbSendGain: 0.28, sustainRatio: 0.84 },
  piano: { attackMs: 4, releaseMs: 220, lpfMinHz: 900, lpfMaxHz: 9600, lpfQ: 0.7, reverbSendGain: 0.22, sustainRatio: 0.45 },
  organ: { attackMs: 12, releaseMs: 180, lpfMinHz: 1200, lpfMaxHz: 7200, lpfQ: 0.7, reverbSendGain: 0.44, sustainRatio: 0.95 },
  percussion: { attackMs: 3, releaseMs: 160, lpfMinHz: 1000, lpfMaxHz: 8800, lpfQ: 0.85, reverbSendGain: 0.26, sustainRatio: 0.3 },
};

export const STUDIO_FAMILY_REVERB_SENDS: Readonly<Record<StudioBankFamily, number>> = {
  choir: 0.42, strings: 0.36, brass: 0.32, woodwinds: 0.28, piano: 0.22, organ: 0.44, percussion: 0.26,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeVelocity(velocity: number): number {
  if (!Number.isFinite(velocity) || velocity <= 0) return 0;
  return Math.min(1, velocity / 127);
}

/** Exponential perceptual gain curve delivering wide dynamic contrast across markings. */
export function velocityToMusicalGain(velocity: number, maxGain = 0.9): number {
  if (!Number.isFinite(velocity) || velocity <= 0) return 0.001;
  const norm = Math.min(1, velocity / 127);
  const curved = 0.03 + 0.97 * norm * norm;
  return clamp(curved * maxGain, 0.001, 1);
}

/** Monotonic velocity-driven low-pass brightness multiplier in [0.45, 1.25]. */
export function velocityToBrightnessScale(velocity: number): number {
  const norm = normalizeVelocity(velocity);
  return 0.45 + 0.8 * Math.pow(norm, 0.9);
}

/** Immutable Value Object encapsulating per-family envelope, warmth LPF, and reverb sends. */
export class StudioExpressionProfile {
  private static readonly cache: Readonly<Record<StudioBankFamily, StudioExpressionProfile>> = {
    choir: new StudioExpressionProfile("choir", STUDIO_FAMILY_ENVELOPES.choir),
    strings: new StudioExpressionProfile("strings", STUDIO_FAMILY_ENVELOPES.strings),
    brass: new StudioExpressionProfile("brass", STUDIO_FAMILY_ENVELOPES.brass),
    woodwinds: new StudioExpressionProfile("woodwinds", STUDIO_FAMILY_ENVELOPES.woodwinds),
    piano: new StudioExpressionProfile("piano", STUDIO_FAMILY_ENVELOPES.piano),
    organ: new StudioExpressionProfile("organ", STUDIO_FAMILY_ENVELOPES.organ),
    percussion: new StudioExpressionProfile("percussion", STUDIO_FAMILY_ENVELOPES.percussion),
  };

  readonly family: StudioBankFamily;
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly lpfMinHz: number;
  readonly lpfMaxHz: number;
  readonly lpfQ: number;
  readonly reverbSendGain: number;
  readonly sustainRatio: number;

  private constructor(family: StudioBankFamily, spec: StudioFamilyEnvelope) {
    this.family = family;
    this.attackSec = spec.attackMs / 1000;
    this.releaseSec = spec.releaseMs / 1000;
    this.lpfMinHz = spec.lpfMinHz;
    this.lpfMaxHz = spec.lpfMaxHz;
    this.lpfQ = spec.lpfQ;
    this.reverbSendGain = spec.reverbSendGain;
    this.sustainRatio = spec.sustainRatio;
  }

  static forFamily(family: StudioBankFamily): StudioExpressionProfile {
    return StudioExpressionProfile.cache[family];
  }

  static forInstrument(instrument: InstrumentKind): StudioExpressionProfile {
    return StudioExpressionProfile.cache[instrumentToStudioFamily(instrument)];
  }

  computeVelocityLpfHz(velocity: number, midiPitch: number): number {
    const velCurve = Math.pow(normalizeVelocity(velocity), 0.85);
    const pitchBoost = clamp(Math.pow(2, (midiPitch - 60) / 36), 0.65, 1.65);
    return clamp((this.lpfMinHz + (this.lpfMaxHz - this.lpfMinHz) * velCurve) * pitchBoost, 300, 18000);
  }

  computeAttackSec(durationSec: number, legatoFadeSec?: number): number {
    const base = legatoFadeSec !== undefined ? Math.min(this.attackSec, legatoFadeSec) : this.attackSec;
    return clamp(base, 0.004, Number.isFinite(durationSec) && durationSec > 0 ? Math.max(0.004, durationSec * 0.45) : base);
  }
  computeReleaseSec(): number { return this.releaseSec; }
  computeLinearGain(velocity: number): number { return velocityToMusicalGain(velocity, 0.9); }
}

export const computeVelocityLpfHz = (family: StudioBankFamily, velocity: number, midiPitch: number): number =>
  StudioExpressionProfile.forFamily(family).computeVelocityLpfHz(velocity, midiPitch);

export interface LegatoPreviousVoice {
  readonly audioStartSec: number;
  readonly noteEndSec: number;
  readonly attackEndSec: number;
  readonly startGain: number;
  readonly endGain: number;
  readonly gainFloor: number;
}

/** Immutable Value Object planning chord-safe legato crossfades without duplicate stops. */
export class LegatoCrossfadePlan {
  readonly fadeStartSec: number;
  readonly fadeDurationSec: number;
  readonly fadeEndSec: number;
  readonly prevAnchorGain: number;

  private constructor(fadeStartSec: number, fadeDurationSec: number, prevAnchorGain: number) {
    this.fadeStartSec = fadeStartSec;
    this.fadeDurationSec = fadeDurationSec;
    this.fadeEndSec = fadeStartSec + fadeDurationSec;
    this.prevAnchorGain = Math.max(LEGATO_GAIN_FLOOR, prevAnchorGain);
  }

  static evaluate(prev: LegatoPreviousVoice, nextStartSec: number, nowSec: number): LegatoCrossfadePlan | null {
    if (nextStartSec <= prev.audioStartSec + LEGATO_CHORD_EPS_SEC) return null;
    if (nextStartSec > prev.noteEndSec + LEGATO_GAP_LIMIT_SEC) return null;
    const fadeStartSec = Math.max(nowSec, Math.min(nextStartSec, prev.noteEndSec));
    const overlapSec = Math.max(0, prev.noteEndSec - nextStartSec);
    const fadeDurationSec = clamp(0.02 + overlapSec * 0.5, LEGATO_MIN_FADE_SEC, LEGATO_MAX_FADE_SEC);
    return new LegatoCrossfadePlan(fadeStartSec, fadeDurationSec, interpolateVoiceGain(prev, fadeStartSec));
  }

  incomingAttackSec(baseAttackSec: number): number {
    return Math.max(0.004, Math.min(baseAttackSec, this.fadeDurationSec));
  }
}

function interpolateVoiceGain(prev: LegatoPreviousVoice, atSec: number): number {
  if (atSec <= prev.audioStartSec) return Math.max(LEGATO_GAIN_FLOOR, prev.gainFloor);
  if (atSec < prev.attackEndSec && prev.attackEndSec > prev.audioStartSec) {
    const t = (atSec - prev.audioStartSec) / (prev.attackEndSec - prev.audioStartSec);
    return Math.max(LEGATO_GAIN_FLOOR, prev.gainFloor + (prev.startGain - prev.gainFloor) * t);
  }
  const sustainSpan = prev.noteEndSec - prev.attackEndSec;
  if (atSec <= prev.noteEndSec && sustainSpan > 1e-6) {
    const t = (atSec - prev.attackEndSec) / sustainSpan;
    return Math.max(LEGATO_GAIN_FLOOR, prev.startGain + (prev.endGain - prev.startGain) * t);
  }
  return Math.max(LEGATO_GAIN_FLOOR, prev.endGain);
}

export const computeLegatoCrossfade = (
  prev: LegatoPreviousVoice,
  nextStartSec: number,
  nowSec: number
): LegatoCrossfadePlan | null => LegatoCrossfadePlan.evaluate(prev, nextStartSec, nowSec);

export interface FallbackHallIrSamples {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly length: number;
  readonly sampleRate: number;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 1.1s stereo hall IR (Mulberry32, decorrelated early taps, peak <= 0.82). */
export function synthesizeFallbackHallIrSamples(sampleRate: number): FallbackHallIrSamples {
  const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.round(sampleRate) : 44100;
  const length = Math.max(2, Math.round(sr * FALLBACK_IR_DURATION_SEC));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const nextRand = createMulberry32(FALLBACK_IR_SEED);

  for (const [leftMs, rightMs, gain] of EARLY_TAP_MS) {
    const li = Math.round((leftMs / 1000) * sr);
    const ri = Math.round((rightMs / 1000) * sr);
    if (li >= 0 && li < length) left[li] = left[li]! + gain;
    if (ri >= 0 && ri < length) right[ri] = right[ri]! + gain * 0.96;
  }

  let lpLeft = 0;
  let lpRight = 0;
  const fadeSamples = Math.max(1, Math.min(length - 1, Math.round(sr * FALLBACK_IR_FADE_SEC)));
  const fadeStart = length - fadeSamples;
  for (let i = 0; i < length; i++) {
    const decay = Math.exp((FALLBACK_IR_RT60_LN * (i / sr)) / FALLBACK_IR_DURATION_SEC);
    lpLeft += FALLBACK_IR_DAMP_ALPHA * (nextRand() * 2 - 1 - lpLeft);
    lpRight += FALLBACK_IR_DAMP_ALPHA * (nextRand() * 2 - 1 - lpRight);
    const fade = i >= fadeStart ? Math.max(0, (length - 1 - i) / Math.max(1, fadeSamples - 1)) : 1;
    left[i] = (left[i]! + lpLeft * decay * 0.42) * fade;
    right[i] = (right[i]! + lpRight * decay * 0.42) * fade;
  }
  left[length - 1] = 0;
  right[length - 1] = 0;

  let maxAbs = 0;
  for (let i = 0; i < length; i++) maxAbs = Math.max(maxAbs, Math.abs(left[i]!), Math.abs(right[i]!));
  if (maxAbs > FALLBACK_IR_PEAK_CAP) {
    const scale = FALLBACK_IR_PEAK_CAP / maxAbs;
    for (let i = 0; i < length; i++) { left[i] = left[i]! * scale; right[i] = right[i]! * scale; }
  }
  return { left, right, length, sampleRate: sr };
}

export type StudioQualityPhase = "fast-offline" | "studio-warming" | "studio-warm" | "disposed";

export interface StudioQualitySnapshot {
  readonly phase: StudioQualityPhase;
  readonly mode: PlaybackQualityMode;
  readonly forceSynth: boolean;
  readonly targetWetGain: number;
  readonly prefetchGen: number;
  readonly irReady: boolean;
}

export type StudioQualityCommand =
  | { readonly type: "SetQualityMode"; readonly mode: PlaybackQualityMode; readonly hasPlan: boolean }
  | { readonly type: "PlanChanged"; readonly hasPlan: boolean }
  | { readonly type: "PlayRequested"; readonly hasPlan: boolean }
  | { readonly type: "PrefetchCompleted"; readonly generation: number; readonly hasImpulseResponse: boolean }
  | { readonly type: "Dispose" };

export type StudioQualityEffect =
  | { readonly type: "NotifyQualityMode"; readonly mode: PlaybackQualityMode }
  | { readonly type: "SetReverbWetGain"; readonly wetGain: number; readonly rampSec: number }
  | { readonly type: "SyncPartReverbSends"; readonly rampSec: number }
  | { readonly type: "PrefetchStudioBank"; readonly generation: number }
  | { readonly type: "ApplyDecodedImpulseResponse" }
  | { readonly type: "ClearQualityListeners" }
  | { readonly type: "DisposeStudioLoader" };

/** Pure reducer governing quality mode transitions, forceSynth lock, and gen fencing (SD-1). */
export class StudioQualityMachine {
  private readonly forceSynth: boolean;
  private readonly targetWetGain: number;
  private qualityMode: PlaybackQualityMode;
  private phase: StudioQualityPhase;
  private prefetchGen = 0;
  private irReady = false;

  constructor(initialMode: PlaybackQualityMode, forceSynth: boolean, targetWetGain: number) {
    this.forceSynth = forceSynth;
    this.targetWetGain = Number.isFinite(targetWetGain) ? clamp(targetWetGain, 0, 1) : 0;
    this.qualityMode = forceSynth ? "fast-offline" : initialMode;
    this.phase = this.qualityMode === "studio-samples" ? "studio-warming" : "fast-offline";
  }

  snapshot(): StudioQualitySnapshot {
    return { phase: this.phase, mode: this.qualityMode, forceSynth: this.forceSynth, targetWetGain: this.targetWetGain, prefetchGen: this.prefetchGen, irReady: this.irReady };
  }
  mode(): PlaybackQualityMode { return this.qualityMode; }
  isStudioActive(): boolean { return this.phase !== "disposed" && !this.forceSynth && this.qualityMode === "studio-samples"; }
  isDisposed(): boolean { return this.phase === "disposed"; }

  dispatch(cmd: StudioQualityCommand): readonly StudioQualityEffect[] {
    if (cmd.type === "Dispose") {
      if (this.phase === "disposed") return [];
      this.phase = "disposed";
      this.prefetchGen += 1;
      return [{ type: "SetReverbWetGain", wetGain: 0, rampSec: 0.01 }, { type: "ClearQualityListeners" }, { type: "DisposeStudioLoader" }];
    }
    if (this.phase === "disposed") return [];
    if (cmd.type === "SetQualityMode") return this.handleSetMode(cmd.mode, cmd.hasPlan);
    if (cmd.type === "PrefetchCompleted") return this.handlePrefetchCompleted(cmd.generation, cmd.hasImpulseResponse);
    if (!this.isStudioActive() || !cmd.hasPlan) return [];
    return [{ type: "SyncPartReverbSends", rampSec: 0.02 }, { type: "SetReverbWetGain", wetGain: this.targetWetGain, rampSec: 0.03 }, { type: "PrefetchStudioBank", generation: this.prefetchGen }];
  }

  private handleSetMode(mode: PlaybackQualityMode, hasPlan: boolean): readonly StudioQualityEffect[] {
    if (mode === this.qualityMode) return [];
    if (mode === "studio-samples") {
      if (this.forceSynth) return [];
      this.qualityMode = "studio-samples";
      this.prefetchGen += 1;
      this.phase = this.irReady ? "studio-warm" : "studio-warming";
      const fx: StudioQualityEffect[] = [{ type: "NotifyQualityMode", mode: "studio-samples" }, { type: "SyncPartReverbSends", rampSec: 0.02 }, { type: "SetReverbWetGain", wetGain: this.targetWetGain, rampSec: 0.03 }];
      if (hasPlan) fx.push({ type: "PrefetchStudioBank", generation: this.prefetchGen });
      return fx;
    }
    this.qualityMode = "fast-offline";
    this.prefetchGen += 1;
    this.phase = "fast-offline";
    return [{ type: "NotifyQualityMode", mode: "fast-offline" }, { type: "SetReverbWetGain", wetGain: 0, rampSec: 0.03 }];
  }

  private handlePrefetchCompleted(generation: number, hasIr: boolean): readonly StudioQualityEffect[] {
    if (!this.isStudioActive() || generation !== this.prefetchGen || !hasIr) return [];
    this.irReady = true;
    this.phase = "studio-warm";
    return [{ type: "ApplyDecodedImpulseResponse" }];
  }
}
