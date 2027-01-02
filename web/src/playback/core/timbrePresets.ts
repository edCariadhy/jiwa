import type { InstrumentKind, PartTimbrePlan } from "../../contracts/playback";
import type { BuiltinTimbrePresetID, TimbrePresetID } from "../../contracts/score";
import { PlaybackDomainError } from "./errors";

export type OscWaveform = "sine" | "triangle" | "sawtooth" | "square";

export interface SynthTimbreRecipe {
  readonly osc1: OscWaveform;
  readonly osc2: OscWaveform;
  readonly baseDetuneCents: number;
  readonly osc2Gain: number;
  readonly lpfMult: number;
  readonly lpfQ: number;
  readonly sustainRatio: number;
}

export interface BuiltinTimbrePresetSpec {
  readonly id: BuiltinTimbrePresetID;
  readonly displayName: string;
  readonly instrument: InstrumentKind;
  readonly midiProgram: number;
  readonly brightnessPct: number;
  readonly attackMs: number;
  readonly releaseMs: number;
  readonly vibratoDepthCents: number;
  readonly vibratoRateTenthsHz: number;
  readonly warmthPct: number;
  readonly vowelMorphPct: number;
  readonly recipe: SynthTimbreRecipe;
}

export interface BrightnessFilterParams {
  readonly cutoffHz: number;
  readonly q: number;
}

export interface AdsrTimingParams {
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly gainFloor: number;
}

export interface VibratoParams {
  readonly enabled: boolean;
  readonly depthCents: number;
  readonly rateHz: number;
}

export interface WarmthDetuneParams {
  readonly detuneCents: number;
  readonly osc2Gain: number;
}

export interface VowelFormantBand {
  readonly frequencyHz: number;
  readonly q: number;
  readonly gainLinear: number;
}

const VALID_INSTRUMENTS: ReadonlySet<InstrumentKind> = new Set([
  "vocal",
  "piano",
  "strings",
  "woodwind",
  "brass",
  "organ",
]);

const VOCAL_SAMPLE_PRESETS: ReadonlySet<string> = new Set([
  "choir-aah",
  "choir-ooh",
  "choir-eeh",
  "choir-hum",
]);

const FAMILY_DEFAULT_PRESET: Readonly<Record<InstrumentKind, BuiltinTimbrePresetID>> = {
  vocal: "choir-aah",
  piano: "grand-piano",
  strings: "bowed-strings",
  woodwind: "clarinet",
  brass: "french-horn",
  organ: "pipe-organ",
};

const FORMANT_QS: readonly [number, number, number] = [5.0, 7.0, 9.0];
const FORMANT_GAINS: readonly [number, number, number] = [1.0, 0.7, 0.45];

interface VowelAnchor {
  readonly morphPct: number;
  readonly freqs: readonly [number, number, number];
}

const VOWEL_ANCHORS: readonly VowelAnchor[] = [
  { morphPct: 0, freqs: [280, 900, 2200] },
  { morphPct: 33, freqs: [325, 700, 2530] },
  { morphPct: 67, freqs: [730, 1090, 2440] },
  { morphPct: 100, freqs: [270, 2290, 3010] },
];

export const ENVELOPE_GAIN_FLOOR = 0.0001;

function p(
  id: BuiltinTimbrePresetID, displayName: string, instrument: InstrumentKind, midiProgram: number,
  brightnessPct: number, attackMs: number, releaseMs: number, vibratoDepthCents: number,
  vibratoRateTenthsHz: number, warmthPct: number, vowelMorphPct: number,
  osc1: OscWaveform, osc2: OscWaveform, baseDetuneCents: number, osc2Gain: number,
  lpfMult: number, lpfQ: number, sustainRatio: number
): BuiltinTimbrePresetSpec {
  return {
    id, displayName, instrument, midiProgram, brightnessPct, attackMs, releaseMs,
    vibratoDepthCents, vibratoRateTenthsHz, warmthPct, vowelMorphPct,
    recipe: { osc1, osc2, baseDetuneCents, osc2Gain, lpfMult, lpfQ, sustainRatio },
  };
}

export const BUILTIN_TIMBRE_PRESETS: Readonly<Record<BuiltinTimbrePresetID, BuiltinTimbrePresetSpec>> = {
  "choir-aah": p("choir-aah", "Choir Aah", "vocal", 53, 58, 45, 260, 12, 52, 62, 67, "sawtooth", "triangle", 9, 0.45, 5.0, 1.1, 0.88),
  "choir-ooh": p("choir-ooh", "Choir Ooh", "vocal", 54, 38, 65, 320, 10, 48, 78, 33, "triangle", "sine", 8, 0.5, 3.6, 1.2, 0.9),
  "choir-eeh": p("choir-eeh", "Choir Eeh", "vocal", 53, 76, 35, 220, 14, 55, 42, 100, "sawtooth", "sawtooth", 10, 0.4, 7.0, 1.4, 0.86),
  "choir-hum": p("choir-hum", "Choir Hum", "vocal", 53, 24, 85, 340, 6, 45, 86, 0, "sine", "triangle", 5, 0.55, 2.6, 0.9, 0.92),
  "grand-piano": p("grand-piano", "Grand Piano", "piano", 1, 68, 4, 380, 0, 50, 48, 0, "triangle", "sawtooth", 4, 0.35, 8.0, 0.8, 0.22),
  "felt-piano": p("felt-piano", "Felt Piano", "piano", 1, 32, 18, 520, 0, 50, 82, 0, "sine", "triangle", 6, 0.48, 3.2, 0.7, 0.18),
  "electric-piano": p("electric-piano", "Electric Piano", "piano", 5, 55, 6, 420, 0, 48, 66, 0, "sine", "triangle", 7, 0.42, 6.0, 1.3, 0.3),
  "bowed-strings": p("bowed-strings", "Bowed Strings", "strings", 49, 56, 75, 360, 14, 54, 72, 0, "sawtooth", "sawtooth", 14, 0.65, 6.0, 1.0, 0.9),
  "pizzicato-strings": p("pizzicato-strings", "Pizzicato Strings", "strings", 46, 64, 3, 140, 0, 50, 50, 0, "triangle", "sawtooth", 5, 0.35, 7.0, 1.2, 0.08),
  clarinet: p("clarinet", "Clarinet", "woodwind", 72, 48, 22, 130, 5, 48, 68, 0, "square", "triangle", 4, 0.3, 4.5, 1.1, 0.85),
  flute: p("flute", "Flute", "woodwind", 74, 74, 28, 160, 12, 52, 38, 0, "sine", "triangle", 3, 0.25, 6.5, 0.9, 0.88),
  oboe: p("oboe", "Oboe", "woodwind", 69, 78, 18, 120, 10, 56, 36, 0, "sawtooth", "square", 4, 0.38, 7.5, 1.8, 0.86),
  "french-horn": p("french-horn", "French Horn", "brass", 61, 46, 42, 240, 4, 46, 76, 0, "sawtooth", "triangle", 6, 0.45, 4.2, 1.3, 0.84),
  "pipe-organ": p("pipe-organ", "Pipe Organ", "organ", 20, 72, 12, 280, 0, 50, 58, 0, "sawtooth", "square", 3, 0.55, 8.5, 0.8, 0.98),
};

function clamp(v: number, min: number, max: number): number {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

function assertIntRange(field: string, value: unknown, min: number, max: number, partId: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new PlaybackDomainError(
      "ErrInvalidPlaybackPlan",
      `PartTimbrePlan (${partId}) ${field} must be integer in [${min}..${max}], got ${String(value)}`
    );
  }
  return value;
}

function assertNonEmptyString(field: string, value: unknown, context: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new PlaybackDomainError(
      "ErrInvalidPlaybackPlan",
      `PartTimbrePlan (${context}) ${field} must be a non-empty string.`
    );
  }
  return value;
}

export function resolveSynthTimbreRecipe(
  basePresetId: TimbrePresetID,
  instrument: InstrumentKind
): SynthTimbreRecipe {
  const direct = (BUILTIN_TIMBRE_PRESETS as Readonly<Record<string, BuiltinTimbrePresetSpec>>)[basePresetId];
  if (direct) return direct.recipe;
  const fallbackId = FAMILY_DEFAULT_PRESET[instrument] ?? "grand-piano";
  return BUILTIN_TIMBRE_PRESETS[fallbackId].recipe;
}

export function computeAcousticBrightnessScale(brightnessPct: number): number {
  return Math.pow(2, (brightnessPct - 50) / 50);
}

export function computeBrightnessFilter(
  freqHz: number,
  recipe: SynthTimbreRecipe,
  brightnessPct: number
): BrightnessFilterParams {
  const baseHz = Math.max(180, freqHz * recipe.lpfMult);
  const scale = Math.pow(2, (brightnessPct - 50) / 25);
  const cutoffHz = clamp(baseHz * scale, 120, 18000);
  const q = clamp(recipe.lpfQ * (0.85 + 0.3 * (brightnessPct / 100)), 0.5, 8.0);
  return { cutoffHz, q };
}

export function computeAdsrTimings(
  attackMs: number,
  releaseMs: number,
  durationSec: number
): AdsrTimingParams {
  const attackSec = Math.min(attackMs / 1000, Math.max(0.001, durationSec * 0.6));
  const releaseSec = releaseMs / 1000;
  return { attackSec, releaseSec, gainFloor: ENVELOPE_GAIN_FLOOR };
}

export function computeVibratoParams(
  vibratoDepthCents: number,
  vibratoRateTenthsHz: number
): VibratoParams {
  const enabled = vibratoDepthCents > 0 && vibratoRateTenthsHz > 0;
  return { enabled, depthCents: vibratoDepthCents, rateHz: vibratoRateTenthsHz / 10 };
}

export function computeWarmthDetune(
  recipe: SynthTimbreRecipe,
  warmthPct: number
): WarmthDetuneParams {
  const t = warmthPct / 100;
  const detuneCents = recipe.baseDetuneCents * (0.4 + 1.2 * t);
  const osc2Gain = clamp(recipe.osc2Gain * (0.6 + 0.8 * t), 0.05, 1.0);
  return { detuneCents, osc2Gain };
}

export function interpolateVowelFormants(
  vowelMorphPct: number
): readonly [VowelFormantBand, VowelFormantBand, VowelFormantBand] {
  const pct = clamp(vowelMorphPct, 0, 100);
  let lo = VOWEL_ANCHORS[0]!;
  let hi = VOWEL_ANCHORS[VOWEL_ANCHORS.length - 1]!;
  for (let i = 0; i < VOWEL_ANCHORS.length - 1; i++) {
    const a = VOWEL_ANCHORS[i]!;
    const b = VOWEL_ANCHORS[i + 1]!;
    if (pct >= a.morphPct && pct <= b.morphPct) {
      lo = a;
      hi = b;
      break;
    }
  }
  const span = hi.morphPct - lo.morphPct;
  const alpha = span > 0 ? (pct - lo.morphPct) / span : 0;
  const makeBand = (idx: 0 | 1 | 2): VowelFormantBand => ({
    frequencyHz: lo.freqs[idx] + alpha * (hi.freqs[idx] - lo.freqs[idx]),
    q: FORMANT_QS[idx],
    gainLinear: FORMANT_GAINS[idx],
  });
  return [makeBand(0), makeBand(1), makeBand(2)];
}

export function shouldUseSampleLayerForTimbre(timbre: PartTimbrePlan): boolean {
  if (timbre.instrument === "piano") return timbre.basePresetId === "grand-piano";
  if (timbre.instrument === "vocal") return VOCAL_SAMPLE_PRESETS.has(timbre.basePresetId);
  return false;
}

export function computeTimbreSignature(timbre: PartTimbrePlan | undefined): string | undefined {
  if (!timbre) return undefined;
  return [
    timbre.presetId,
    timbre.basePresetId,
    timbre.instrument,
    timbre.midiProgram,
    timbre.brightnessPct,
    timbre.attackMs,
    timbre.releaseMs,
    timbre.vibratoDepthCents,
    timbre.vibratoRateTenthsHz,
    timbre.warmthPct,
    timbre.vowelMorphPct,
  ].join("|");
}

export class TimbreProfileVO {
  readonly dto: PartTimbrePlan;
  private readonly cachedRecipe: SynthTimbreRecipe;
  private readonly cachedSignature: string;

  private constructor(dto: PartTimbrePlan) {
    this.dto = Object.freeze({ ...dto });
    this.cachedRecipe = resolveSynthTimbreRecipe(dto.basePresetId, dto.instrument);
    this.cachedSignature = computeTimbreSignature(dto)!;
  }

  static fromDTO(raw: PartTimbrePlan): TimbreProfileVO {
    if (!raw || typeof raw !== "object") {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", "PartTimbrePlan entry must be an object.");
    }
    const partId = assertNonEmptyString("partId", raw.partId, "unknown");
    const presetId = assertNonEmptyString("presetId", raw.presetId, partId) as TimbrePresetID;
    const basePresetId = assertNonEmptyString("basePresetId", raw.basePresetId, partId) as TimbrePresetID;
    if (!VALID_INSTRUMENTS.has(raw.instrument)) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `PartTimbrePlan (${partId}) invalid instrument ${String(raw.instrument)}`
      );
    }
    return new TimbreProfileVO({
      partId,
      presetId,
      basePresetId,
      instrument: raw.instrument,
      midiProgram: assertIntRange("midiProgram", raw.midiProgram, 1, 128, partId),
      brightnessPct: assertIntRange("brightnessPct", raw.brightnessPct, 0, 100, partId),
      attackMs: assertIntRange("attackMs", raw.attackMs, 1, 500, partId),
      releaseMs: assertIntRange("releaseMs", raw.releaseMs, 10, 2000, partId),
      vibratoDepthCents: assertIntRange("vibratoDepthCents", raw.vibratoDepthCents, 0, 50, partId),
      vibratoRateTenthsHz: assertIntRange("vibratoRateTenthsHz", raw.vibratoRateTenthsHz, 0, 100, partId),
      warmthPct: assertIntRange("warmthPct", raw.warmthPct, 0, 100, partId),
      vowelMorphPct: assertIntRange("vowelMorphPct", raw.vowelMorphPct, 0, 100, partId),
    });
  }

  signature(): string {
    return this.cachedSignature;
  }

  hasVibrato(): boolean {
    return this.dto.vibratoDepthCents > 0 && this.dto.vibratoRateTenthsHz > 0;
  }

  usesSampleLayer(): boolean {
    return shouldUseSampleLayerForTimbre(this.dto);
  }

  recipe(): SynthTimbreRecipe {
    return this.cachedRecipe;
  }

  computeBrightnessFilter(freqHz: number): BrightnessFilterParams {
    return computeBrightnessFilter(freqHz, this.cachedRecipe, this.dto.brightnessPct);
  }

  computeAcousticBrightnessScale(): number {
    return computeAcousticBrightnessScale(this.dto.brightnessPct);
  }

  computeAdsr(durationSec: number): AdsrTimingParams {
    return computeAdsrTimings(this.dto.attackMs, this.dto.releaseMs, durationSec);
  }

  computeVibrato(): VibratoParams {
    return computeVibratoParams(this.dto.vibratoDepthCents, this.dto.vibratoRateTenthsHz);
  }

  computeAcousticVibrato(): VibratoParams | null {
    const baseDefaultDepth =
      (BUILTIN_TIMBRE_PRESETS as Readonly<Record<string, BuiltinTimbrePresetSpec>>)[this.dto.basePresetId]
        ?.vibratoDepthCents ?? 0;
    if (this.dto.vibratoRateTenthsHz <= 0 || this.dto.vibratoDepthCents <= baseDefaultDepth) {
      return null;
    }
    return {
      enabled: true,
      depthCents: this.dto.vibratoDepthCents - baseDefaultDepth,
      rateHz: this.dto.vibratoRateTenthsHz / 10,
    };
  }

  computeWarmth(): WarmthDetuneParams {
    return computeWarmthDetune(this.cachedRecipe, this.dto.warmthPct);
  }

  computeVowelFormants(): readonly [VowelFormantBand, VowelFormantBand, VowelFormantBand] {
    return interpolateVowelFormants(this.dto.vowelMorphPct);
  }

  toDTO(): PartTimbrePlan {
    return this.dto;
  }
}

export function validatePartTimbres(
  partTimbres: readonly PartTimbrePlan[] | undefined
): ReadonlyMap<string, TimbreProfileVO> {
  const map = new Map<string, TimbreProfileVO>();
  if (partTimbres === undefined) return map;
  if (!Array.isArray(partTimbres)) {
    throw new PlaybackDomainError("ErrInvalidPlaybackPlan", "PlaybackPlan.partTimbres must be an array.");
  }
  for (let i = 0; i < partTimbres.length; i++) {
    const vo = TimbreProfileVO.fromDTO(partTimbres[i]!);
    if (map.has(vo.dto.partId)) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Duplicate PartTimbrePlan entry for partId "${vo.dto.partId}"`
      );
    }
    map.set(vo.dto.partId, vo);
  }
  return map;
}
