import type { PartTimbrePlan, TimedEvent } from "../../contracts/playback";
import { PlaybackDomainError } from "./errors";
import type { SoundbankManifest, SoundbankManifestAsset } from "./soundbankManifest";
import { ALL_STUDIO_FAMILIES, type StudioBankFamily } from "./studioBankCatalog";
import {
  StudioExpressionProfile,
  velocityToBrightnessScale,
  velocityToMusicalGain,
} from "./studioExpression";
import { TimbreProfileVO, type VibratoParams } from "./timbrePresets";

export const CC0_MIN_PLAYBACK_RATE = 0.25;
export const CC0_MAX_PLAYBACK_RATE = 4.0;

const MIN_LPF_HZ = 200;
const MAX_LPF_HZ = 18000;
const MAX_GAIN = 0.9;
const GAIN_FLOOR = 0.0001;

const FAMILY_ALIAS_MAP: Readonly<Record<string, StudioBankFamily>> = {
  choir: "choir",
  vocal: "choir",
  vocals: "choir",
  voice: "choir",
  voices: "choir",
  strings: "strings",
  string: "strings",
  brass: "brass",
  woodwinds: "woodwinds",
  woodwind: "woodwinds",
  piano: "piano",
  organ: "organ",
  percussion: "percussion",
};

export interface Cc0AcousticZone {
  readonly asset: SoundbankManifestAsset;
  readonly family: StudioBankFamily;
  readonly rootMidi: number;
  readonly minMidi: number;
  readonly maxMidi: number;
  readonly minVelocity: number;
  readonly maxVelocity: number;
  readonly manifestIndex: number;
}

export interface Cc0AcousticZoneMatch {
  readonly family: StudioBankFamily;
  readonly zone: Cc0AcousticZone;
  readonly asset: SoundbankManifestAsset;
  readonly playbackRate: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function rangeDist(value: number, lo: number, hi: number): number {
  if (value < lo) return lo - value;
  if (value > hi) return value - hi;
  return 0;
}

function invalidManifest(message: string): never {
  throw new PlaybackDomainError("ErrInvalidPlaybackPlan", message);
}

/** Normalizes a raw family or instrument alias case-insensitively to a canonical family. */
export function normalizeCc0Family(raw: string): StudioBankFamily | undefined {
  if (typeof raw !== "string") return undefined;
  return FAMILY_ALIAS_MAP[raw.trim().toLowerCase()];
}

interface ZoneRank {
  readonly pitchDist: number;
  readonly velDist: number;
  readonly rootDist: number;
  readonly velMidDist: number;
  readonly span: number;
  readonly rootMidi: number;
  readonly manifestIndex: number;
}

function rankZone(zone: Cc0AcousticZone, midiPitch: number, velocity: number): ZoneRank {
  const velMid = (zone.minVelocity + zone.maxVelocity) * 0.5;
  return {
    pitchDist: rangeDist(midiPitch, zone.minMidi, zone.maxMidi),
    velDist: rangeDist(velocity, zone.minVelocity, zone.maxVelocity),
    rootDist: Math.abs(midiPitch - zone.rootMidi),
    velMidDist: Math.abs(velocity - velMid),
    span: zone.maxMidi - zone.minMidi + (zone.maxVelocity - zone.minVelocity),
    rootMidi: zone.rootMidi,
    manifestIndex: zone.manifestIndex,
  };
}

function isBetterRank(a: ZoneRank, b: ZoneRank): boolean {
  if (a.pitchDist !== b.pitchDist) return a.pitchDist < b.pitchDist;
  if (a.velDist !== b.velDist) return a.velDist < b.velDist;
  if (a.rootDist !== b.rootDist) return a.rootDist < b.rootDist;
  if (a.velMidDist !== b.velMidDist) return a.velMidDist < b.velMidDist;
  if (a.span !== b.span) return a.span < b.span;
  if (a.rootMidi !== b.rootMidi) return a.rootMidi < b.rootMidi;
  return a.manifestIndex < b.manifestIndex;
}

/**
 * Pure immutable multi-velocity zone catalog for cc0-acoustic sample packs.
 * Enforces engineId matching, non-empty playable zones, exact family matching,
 * deterministic six-key tie-breaking, and two-octave playback-rate clamping.
 */
export class Cc0AcousticCatalog {
  private constructor(
    readonly packId: string,
    readonly license: string,
    private readonly orderedFamilies: readonly StudioBankFamily[],
    private readonly zonesByFamily: ReadonlyMap<StudioBankFamily, readonly Cc0AcousticZone[]>
  ) {}

  static fromManifest(manifest: SoundbankManifest): Cc0AcousticCatalog {
    if (manifest.engineId !== "cc0-acoustic") {
      invalidManifest(`Expected cc0-acoustic manifest, got '${manifest.engineId}'`);
    }

    const buckets = new Map<StudioBankFamily, Cc0AcousticZone[]>();
    let totalZones = 0;

    for (let i = 0; i < manifest.assets.length; i += 1) {
      const asset = manifest.assets[i]!;
      if (asset.family === undefined) continue;
      const family = normalizeCc0Family(asset.family);
      if (family === undefined) continue;
      const rootMidi = asset.rootMidi;
      if (typeof rootMidi !== "number" || !Number.isInteger(rootMidi) || rootMidi < 0 || rootMidi > 127) {
        continue;
      }

      const zone: Cc0AcousticZone = Object.freeze({
        asset,
        family,
        rootMidi,
        minMidi: asset.minMidi ?? 0,
        maxMidi: asset.maxMidi ?? 127,
        minVelocity: asset.minVelocity ?? 0,
        maxVelocity: asset.maxVelocity ?? 127,
        manifestIndex: i,
      });

      let list = buckets.get(family);
      if (!list) {
        list = [];
        buckets.set(family, list);
      }
      list.push(zone);
      totalZones += 1;
    }

    if (totalZones === 0) {
      invalidManifest("cc0-acoustic manifest contains zero playable zones");
    }

    const orderedFamilies: StudioBankFamily[] = [];
    const frozenMap = new Map<StudioBankFamily, readonly Cc0AcousticZone[]>();
    for (const family of ALL_STUDIO_FAMILIES) {
      const list = buckets.get(family);
      if (!list || list.length === 0) continue;
      orderedFamilies.push(family);
      frozenMap.set(family, Object.freeze(list));
    }

    return new Cc0AcousticCatalog(manifest.packId, manifest.license, Object.freeze(orderedFamilies), frozenMap);
  }

  families(): readonly StudioBankFamily[] {
    return this.orderedFamilies;
  }

  hasFamily(family: StudioBankFamily): boolean {
    return this.zonesByFamily.has(family);
  }

  zonesForFamily(family: StudioBankFamily): readonly Cc0AcousticZone[] {
    return this.zonesByFamily.get(family) ?? [];
  }

  resolve(instrument: string, midiPitch: number, velocity: number): Cc0AcousticZoneMatch | undefined {
    if (!Number.isFinite(midiPitch) || midiPitch < 0 || midiPitch > 127) return undefined;
    const family = normalizeCc0Family(instrument);
    if (family === undefined) return undefined;
    const zones = this.zonesByFamily.get(family);
    if (!zones || zones.length === 0) return undefined;

    const clampedVel = !Number.isFinite(velocity) ? 0 : clamp(velocity, 0, 127);
    let bestZone = zones[0]!;
    let bestRank = rankZone(bestZone, midiPitch, clampedVel);

    for (let i = 1; i < zones.length; i += 1) {
      const candidate = zones[i]!;
      const rank = rankZone(candidate, midiPitch, clampedVel);
      if (isBetterRank(rank, bestRank)) {
        bestZone = candidate;
        bestRank = rank;
      }
    }

    const rawRate = Math.pow(2, (midiPitch - bestZone.rootMidi) / 12);
    const playbackRate = clamp(rawRate, CC0_MIN_PLAYBACK_RATE, CC0_MAX_PLAYBACK_RATE);

    return Object.freeze({
      family,
      zone: bestZone,
      asset: bestZone.asset,
      playbackRate,
    });
  }

  requiredAssetsFor(events: readonly TimedEvent[]): readonly SoundbankManifestAsset[] {
    if (events.length === 0) return [];
    const seen = new Map<string, { readonly manifestIndex: number; readonly asset: SoundbankManifestAsset }>();

    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i]!;
      const match = this.resolve(ev.instrument, ev.midiPitch, ev.velocity);
      if (!match || seen.has(match.asset.id)) continue;
      seen.set(match.asset.id, { manifestIndex: match.zone.manifestIndex, asset: match.asset });
    }

    return Array.from(seen.values())
      .sort((a, b) => a.manifestIndex - b.manifestIndex)
      .map((entry) => entry.asset);
  }
}

export function buildCc0AcousticCatalog(manifest: SoundbankManifest): Cc0AcousticCatalog {
  return Cc0AcousticCatalog.fromManifest(manifest);
}

/** Pure immutable Value Object converting sample loop points to clamped buffer seconds. */
export class Cc0LoopBounds {
  readonly enabled: boolean;
  readonly startSec: number;
  readonly endSec: number;

  private constructor(enabled: boolean, startSec: number, endSec: number) {
    this.enabled = enabled;
    this.startSec = startSec;
    this.endSec = endSec;
    Object.freeze(this);
  }

  static fromAsset(
    asset: SoundbankManifestAsset,
    decodedSampleRate: number,
    bufferDurationSec: number
  ): Cc0LoopBounds {
    const rate = asset.sampleRate ?? decodedSampleRate;
    const hasSamples = asset.loopStartSample !== undefined && asset.loopEndSample !== undefined;
    if (asset.loop !== true || !hasSamples || !Number.isFinite(rate) || rate <= 0 || !Number.isFinite(bufferDurationSec) || bufferDurationSec <= 0) {
      return new Cc0LoopBounds(false, 0, 0);
    }

    const startSec = clamp(asset.loopStartSample! / rate, 0, bufferDurationSec);
    const endSec = clamp(asset.loopEndSample! / rate, 0, bufferDurationSec);
    if (endSec <= startSec) {
      return new Cc0LoopBounds(false, 0, 0);
    }
    return new Cc0LoopBounds(true, startSec, endSec);
  }
}

/** Pure immutable Value Object encapsulating calibrated loudness, brightness hairpins, and ADSR. */
export class Cc0NoteExpression {
  readonly startGain: number;
  readonly endGain: number;
  readonly startCutoffHz: number;
  readonly endCutoffHz: number;
  readonly lpfQ: number;
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly gainFloor: number;
  readonly vibrato: VibratoParams | null;

  private constructor(fields: {
    readonly startGain: number;
    readonly endGain: number;
    readonly startCutoffHz: number;
    readonly endCutoffHz: number;
    readonly lpfQ: number;
    readonly attackSec: number;
    readonly releaseSec: number;
    readonly gainFloor: number;
    readonly vibrato: VibratoParams | null;
  }) {
    this.startGain = fields.startGain;
    this.endGain = fields.endGain;
    this.startCutoffHz = fields.startCutoffHz;
    this.endCutoffHz = fields.endCutoffHz;
    this.lpfQ = fields.lpfQ;
    this.attackSec = fields.attackSec;
    this.releaseSec = fields.releaseSec;
    this.gainFloor = fields.gainFloor;
    this.vibrato = fields.vibrato ? Object.freeze({ ...fields.vibrato }) : null;
    Object.freeze(this);
  }

  static forNote(
    family: StudioBankFamily,
    midiPitch: number,
    velocity: number,
    endVelocity: number,
    durationSec: number,
    timbre?: PartTimbrePlan
  ): Cc0NoteExpression {
    const startGain = velocityToMusicalGain(velocity, MAX_GAIN);
    const endGain = velocityToMusicalGain(endVelocity, MAX_GAIN);
    const startScale = velocityToBrightnessScale(velocity);
    const endScale = velocityToBrightnessScale(endVelocity);

    if (timbre) {
      const timbreVo = TimbreProfileVO.fromDTO(timbre);
      const freq = 440 * Math.pow(2, (midiPitch - 69) / 12);
      const lpf = timbreVo.computeBrightnessFilter(freq);
      const adsr = timbreVo.computeAdsr(durationSec);
      return new Cc0NoteExpression({
        startGain,
        endGain,
        startCutoffHz: clamp(lpf.cutoffHz * startScale, MIN_LPF_HZ, MAX_LPF_HZ),
        endCutoffHz: clamp(lpf.cutoffHz * endScale, MIN_LPF_HZ, MAX_LPF_HZ),
        lpfQ: lpf.q,
        attackSec: adsr.attackSec,
        releaseSec: adsr.releaseSec,
        gainFloor: adsr.gainFloor,
        vibrato: timbreVo.computeVibrato(),
      });
    }

    const profile = StudioExpressionProfile.forFamily(family);
    const baseMidHz = (profile.lpfMinHz + profile.lpfMaxHz) * 0.5;
    const pitchBoost = clamp(Math.pow(2, (midiPitch - 60) / 36), 0.65, 1.65);
    const baseCutoffHz = baseMidHz * pitchBoost;

    return new Cc0NoteExpression({
      startGain,
      endGain,
      startCutoffHz: clamp(baseCutoffHz * startScale, MIN_LPF_HZ, MAX_LPF_HZ),
      endCutoffHz: clamp(baseCutoffHz * endScale, MIN_LPF_HZ, MAX_LPF_HZ),
      lpfQ: profile.lpfQ,
      attackSec: profile.computeAttackSec(durationSec),
      releaseSec: profile.computeReleaseSec(),
      gainFloor: GAIN_FLOOR,
      vibrato: null,
    });
  }

  shouldRampFilter(): boolean {
    return Math.abs(this.endCutoffHz - this.startCutoffHz) > 1;
  }

  releaseEndSec(startSec: number, durationSec: number): number {
    return startSec + durationSec + this.releaseSec;
  }
}
