import type { InstrumentKind, PartTimbrePlan, TimedEvent } from "../../contracts/playback";
import { PlaybackDomainError } from "./errors";
import type {
  ParsedSoundFont,
  SoundFontFormat,
  SoundFontPreset,
  SoundFontSampleHeader,
  SoundFontZone,
} from "./soundfontParser";
import {
  StudioExpressionProfile,
  velocityToBrightnessScale,
  velocityToMusicalGain,
} from "./studioExpression";
import { ENVELOPE_GAIN_FLOOR, TimbreProfileVO, type VibratoParams } from "./timbrePresets";

export const SOUNDFONT_MIN_PLAYBACK_RATE = 0.25;
export const SOUNDFONT_MAX_PLAYBACK_RATE = 4.0;

const SAFE_MIN_SR = 8000;
const SAFE_MAX_SR = 96_000;
const PERCUSSION_BANK = 128;

const DEFAULT_PROGRAM_BY_KIND: Readonly<Record<InstrumentKind, number>> = {
  piano: 0,
  organ: 19,
  strings: 48,
  vocal: 52,
  brass: 60,
  woodwind: 71,
};

const FAMILY_RANGE_BY_KIND: Readonly<Record<InstrumentKind, readonly [number, number]>> = {
  piano: [0, 7],
  organ: [16, 23],
  strings: [40, 51],
  vocal: [52, 55],
  brass: [56, 63],
  woodwind: [64, 79],
};

export interface SoundFontZoneMatch {
  readonly preset: SoundFontPreset;
  readonly zone: SoundFontZone;
  readonly sample: SoundFontSampleHeader;
  readonly rootKey: number;
  readonly playbackRate: number;
  readonly bufferSampleRate: number;
  readonly effectiveStart: number;
  readonly effectiveEnd: number;
  readonly loopEnabled: boolean;
  readonly loopStartFrame: number;
  readonly loopEndFrame: number;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const clampInt = (value: number, min: number, max: number): number =>
  clamp(Math.round(value), min, max);

const rangeDist = (val: number, lo: number, hi: number): number =>
  val < lo ? lo - val : val > hi ? val - hi : 0;

function resolveRootKey(zone: SoundFontZone, sample: SoundFontSampleHeader): number {
  if (zone.rootKey >= 0 && zone.rootKey <= 127) return zone.rootKey;
  if (sample.originalPitch === 255) return 60;
  return clampInt(sample.originalPitch, 0, 127);
}

function comparePresets(a: SoundFontPreset, b: SoundFontPreset): number {
  return a.bank - b.bank || a.preset - b.preset;
}

function preferBankZero(candidates: readonly SoundFontPreset[]): SoundFontPreset | undefined {
  if (candidates.length === 0) return undefined;
  return candidates.find((p) => p.bank === 0) ?? candidates[0];
}

/** Immutable Value Object resolving SF2 PCM vs SF3 relative loop frames safely. */
export class SoundFontLoopBounds {
  readonly enabled: boolean;
  readonly startSec: number;
  readonly endSec: number;

  private constructor(enabled: boolean, startSec: number, endSec: number) {
    this.enabled = enabled;
    this.startSec = startSec;
    this.endSec = endSec;
  }

  static resolveForBuffer(
    match: SoundFontZoneMatch,
    decodedSampleRate: number,
    bufferLength: number,
    bufferDurationSec: number
  ): SoundFontLoopBounds {
    if (
      !match.loopEnabled ||
      !Number.isFinite(decodedSampleRate) ||
      decodedSampleRate <= 0 ||
      bufferLength <= 0 ||
      bufferDurationSec <= 0
    ) {
      return new SoundFontLoopBounds(false, 0, 0);
    }
    const clampedStart = clamp(match.loopStartFrame, 0, bufferLength);
    const clampedEnd = clamp(match.loopEndFrame, 0, bufferLength);
    const startSec = clamp(clampedStart / decodedSampleRate, 0, bufferDurationSec);
    const endSec = clamp(clampedEnd / decodedSampleRate, 0, bufferDurationSec);
    return endSec > startSec
      ? new SoundFontLoopBounds(true, startSec, endSec)
      : new SoundFontLoopBounds(false, 0, 0);
  }
}

/** Immutable Value Object encapsulating calibrated loudness and hairpin filter math. */
export class SoundFontNoteExpression {
  readonly startGain: number;
  readonly endGain: number;
  readonly startCutoffHz: number;
  readonly endCutoffHz: number;
  readonly lpfQ: number;
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly gainFloor: number;
  readonly vibrato?: VibratoParams;

  private constructor(
    startGain: number,
    endGain: number,
    startCutoffHz: number,
    endCutoffHz: number,
    lpfQ: number,
    attackSec: number,
    releaseSec: number,
    vibrato?: VibratoParams
  ) {
    this.startGain = startGain;
    this.endGain = endGain;
    this.startCutoffHz = startCutoffHz;
    this.endCutoffHz = endCutoffHz;
    this.lpfQ = lpfQ;
    this.attackSec = attackSec;
    this.releaseSec = releaseSec;
    this.gainFloor = ENVELOPE_GAIN_FLOOR;
    this.vibrato = vibrato;
  }

  static forNote(
    instrument: InstrumentKind,
    midiPitch: number,
    velocity: number,
    endVelocity: number,
    durationSec: number,
    timbre?: PartTimbrePlan
  ): SoundFontNoteExpression {
    const profile = StudioExpressionProfile.forInstrument(instrument);
    const startGain = velocityToMusicalGain(velocity, 0.9);
    const endGain = velocityToMusicalGain(endVelocity, 0.9);
    const baseHz = Math.max(200, profile.computeVelocityLpfHz(100, midiPitch));
    const timbreVo = timbre ? TimbreProfileVO.fromDTO(timbre) : undefined;
    const freqHz = 440 * Math.pow(2, (midiPitch - 69) / 12);
    const timbreCutoff = timbreVo ? timbreVo.computeBrightnessFilter(freqHz) : undefined;
    const anchorHz = timbreCutoff ? Math.min(18_000, Math.max(baseHz, timbreCutoff.cutoffHz)) : baseHz;

    const startCutoffHz = clamp(anchorHz * velocityToBrightnessScale(velocity), 200, 18_000);
    const endCutoffHz = clamp(anchorHz * velocityToBrightnessScale(endVelocity), 200, 18_000);
    const adsr = timbreVo ? timbreVo.computeAdsr(durationSec) : undefined;
    const attackSec = adsr ? adsr.attackSec : profile.computeAttackSec(durationSec);
    const releaseSec = adsr ? adsr.releaseSec : profile.computeReleaseSec();
    const lpfQ = timbreCutoff ? timbreCutoff.q : profile.lpfQ;

    return new SoundFontNoteExpression(
      startGain,
      endGain,
      startCutoffHz,
      endCutoffHz,
      lpfQ,
      attackSec,
      releaseSec,
      timbreVo?.computeVibrato()
    );
  }

  shouldRampFilter(): boolean {
    return Math.abs(this.endCutoffHz - this.startCutoffHz) > 1;
  }

  releaseEndSec(startSec: number, durationSec: number): number {
    return startSec + Math.max(0.01, durationSec) + this.releaseSec;
  }
}

export function computeSoundFontNoteExpression(
  instrument: InstrumentKind,
  midiPitch: number,
  velocity: number,
  endVelocity: number,
  durationSec: number,
  timbre?: PartTimbrePlan
): SoundFontNoteExpression {
  return SoundFontNoteExpression.forNote(instrument, midiPitch, velocity, endVelocity, durationSec, timbre);
}

/** Indexed pure domain catalog implementing 1-based GM mapping, 4-step cascade, and 6-key matching. */
export class SoundfontCatalog {
  readonly format: SoundFontFormat;
  readonly name: string;
  readonly presetCount: number;
  private readonly samples: readonly SoundFontSampleHeader[];
  private readonly melodic: readonly SoundFontPreset[];

  private constructor(parsed: ParsedSoundFont, melodic: readonly SoundFontPreset[]) {
    this.format = parsed.format;
    this.name = parsed.name;
    this.presetCount = parsed.presets.length;
    this.samples = parsed.samples;
    this.melodic = Object.freeze(melodic);
  }

  static fromParsed(parsed: ParsedSoundFont): SoundfontCatalog {
    const melodic = parsed.presets
      .filter((p) => p.bank !== PERCUSSION_BANK && p.zones.length > 0)
      .slice()
      .sort(comparePresets);
    if (melodic.length === 0) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", "SoundFont has zero melodic presets");
    }
    return new SoundfontCatalog(parsed, melodic);
  }

  hasPlayablePresets(): boolean {
    return this.melodic.length > 0;
  }

  melodicPresets(): readonly SoundFontPreset[] {
    return this.melodic;
  }

  selectPreset(kind: InstrumentKind, midiProgram?: number): SoundFontPreset | undefined {
    if (this.melodic.length === 0) return undefined;
    const defaultProg = DEFAULT_PROGRAM_BY_KIND[kind];
    const targetProg =
      midiProgram !== undefined && Number.isFinite(midiProgram)
        ? clampInt(midiProgram - 1, 0, 127)
        : defaultProg;

    // 1. Exact target program (bank 0 preferred, else lowest melodic bank).
    const exact = preferBankZero(this.melodic.filter((p) => p.preset === targetProg));
    if (exact) return exact;

    // 2. Canonical InstrumentKind default program.
    const fallbackDefault = preferBankZero(this.melodic.filter((p) => p.preset === defaultProg));
    if (fallbackDefault) return fallbackDefault;

    // 3. Nearest program distance inside zero-based GM family range.
    const [lo, hi] = FAMILY_RANGE_BY_KIND[kind];
    const familyMatches = this.melodic
      .filter((p) => p.preset >= lo && p.preset <= hi)
      .slice()
      .sort(
        (a, b) =>
          Math.abs(a.preset - targetProg) - Math.abs(b.preset - targetProg) ||
          (a.bank === 0 ? 0 : 1) - (b.bank === 0 ? 0 : 1) ||
          a.bank - b.bank ||
          a.preset - b.preset
      );
    if (familyMatches.length > 0) return familyMatches[0];

    // 4. First playable melodic preset (excluding percussion bank 128).
    return this.melodic[0];
  }

  resolve(
    kind: InstrumentKind,
    midiPitch: number,
    velocity: number,
    midiProgram?: number
  ): SoundFontZoneMatch | undefined {
    if (!Number.isFinite(midiPitch) || midiPitch < 0 || midiPitch > 127) return undefined;
    const preset = this.selectPreset(kind, midiProgram);
    if (!preset || preset.zones.length === 0) return undefined;

    const clampedVel = clamp(Number.isFinite(velocity) ? velocity : 64, 0, 127);
    let bestZone: SoundFontZone | undefined;
    let bestKey: readonly [number, number, number, number, number, number] | undefined;

    for (const zone of preset.zones) {
      const sample = this.samples[zone.sampleIndex];
      if (!sample || sample.isRom) continue;
      const rootKey = resolveRootKey(zone, sample);
      const tuple: readonly [number, number, number, number, number, number] = [
        rangeDist(midiPitch, zone.minKey, zone.maxKey),
        rangeDist(clampedVel, zone.minVelocity, zone.maxVelocity),
        Math.abs(midiPitch - rootKey),
        Math.abs(clampedVel - (zone.minVelocity + zone.maxVelocity) / 2),
        (zone.maxKey - zone.minKey) + (zone.maxVelocity - zone.minVelocity),
        zone.zoneIndex,
      ];
      if (!bestKey || compareTuple(tuple, bestKey) < 0) {
        bestKey = tuple;
        bestZone = zone;
      }
    }

    if (!bestZone) return undefined;
    const sample = this.samples[bestZone.sampleIndex]!;
    const rootKey = resolveRootKey(bestZone, sample);
    const rawSr = sample.sampleRate > 0 ? sample.sampleRate : 44_100;
    const bufferSampleRate = clamp(rawSr, SAFE_MIN_SR, SAFE_MAX_SR);
    const srRatio = rawSr / bufferSampleRate;
    const totalCents =
      (midiPitch - rootKey) * 100 +
      bestZone.coarseTune * 100 +
      bestZone.fineTune +
      sample.pitchCorrection;
    const playbackRate = clamp(
      srRatio * Math.pow(2, totalCents / 1200),
      SOUNDFONT_MIN_PLAYBACK_RATE,
      SOUNDFONT_MAX_PLAYBACK_RATE
    );

    const isCompressed = sample.isCompressed;
    const effectiveStart = isCompressed ? sample.start : sample.start + bestZone.startOffset;
    const effectiveEnd = isCompressed ? sample.end : sample.end + bestZone.endOffset;
    const loopStartFrame = isCompressed
      ? sample.startLoop
      : sample.startLoop + bestZone.startLoopOffset - effectiveStart;
    const loopEndFrame = isCompressed
      ? sample.endLoop
      : sample.endLoop + bestZone.endLoopOffset - effectiveStart;

    return Object.freeze({
      preset,
      zone: bestZone,
      sample,
      rootKey,
      playbackRate,
      bufferSampleRate,
      effectiveStart,
      effectiveEnd,
      loopEnabled: bestZone.sampleModes === 1 || bestZone.sampleModes === 3,
      loopStartFrame,
      loopEndFrame,
    });
  }

  requiredSampleIndicesFor(
    events: readonly TimedEvent[],
    partTimbres?: readonly PartTimbrePlan[]
  ): readonly number[] {
    const timbreByPart = new Map((partTimbres ?? []).map((t) => [t.partId, t]));
    const indices = new Set<number>();
    for (const ev of events) {
      const timbre = timbreByPart.get(ev.partId);
      const match = this.resolve(
        timbre?.instrument ?? ev.instrument,
        ev.midiPitch,
        ev.velocity,
        timbre?.midiProgram
      );
      if (match) indices.add(match.sample.index);
    }
    return Array.from(indices).sort((a, b) => a - b);
  }
}

function compareTuple(
  a: readonly [number, number, number, number, number, number],
  b: readonly [number, number, number, number, number, number]
): number {
  for (let i = 0; i < 6; i += 1) {
    if (a[i]! !== b[i]!) return a[i]! - b[i]!;
  }
  return 0;
}
