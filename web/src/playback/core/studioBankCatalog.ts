import type { InstrumentKind, TimedEvent } from "../../contracts/playback";
import { PlaybackDomainError } from "./errors";

export type StudioBankFamily =
  | "choir" | "strings" | "brass" | "woodwinds" | "piano" | "organ" | "percussion";

export const CORE_STUDIO_FAMILIES: readonly StudioBankFamily[] = [
  "choir", "strings", "brass", "woodwinds", "piano",
];

export const ALL_STUDIO_FAMILIES: readonly StudioBankFamily[] = [
  ...CORE_STUDIO_FAMILIES, "organ", "percussion",
];

export interface StudioBankZoneRaw {
  readonly zoneId: number;
  readonly note: string;
  readonly file: string;
  readonly url: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly sampleRate: number;
  readonly loop: boolean;
  readonly loopStartSample?: number;
  readonly loopEndSample?: number;
  readonly loopDelta?: number;
}

export interface StudioImpulseResponseRaw {
  readonly id: string;
  readonly file: string;
  readonly url: string;
  readonly channels: number;
  readonly sampleRate: number;
  readonly bitDepth?: number;
  readonly durationSec: number;
  readonly bytes: number;
  readonly sha256: string;
}

export interface StudioBankManifestRaw {
  readonly schemaVersion: string;
  readonly license: string;
  readonly totalBytes: number;
  readonly maxBudgetBytes?: number;
  readonly impulseResponse: StudioImpulseResponseRaw;
  readonly families: Readonly<Partial<Record<StudioBankFamily, readonly StudioBankZoneRaw[]>>>;
}

export interface StudioZoneMapping {
  readonly family: StudioBankFamily;
  readonly zone: StudioBankZone;
  readonly zoneId: number;
  readonly rootMidi: number;
  readonly playbackRate: number;
}

const PERMITTED_LICENSES = new Set(["CC0-1.0", "CC0", "MIT"]);
const MAX_LOOP_DISCONTINUITY = 0.005;
const SHA256_RE = /^[0-9a-f]{64}$/;
const VERSION_QUERY_RE = /^v=([0-9a-f]{8,64})$/;
const SCHEME_PREFIX_RE = /^[a-z][a-z0-9+.-]*:/i;

const INSTRUMENT_FAMILY_MAP: Readonly<Record<InstrumentKind, StudioBankFamily>> = {
  vocal: "choir", woodwind: "woodwinds", piano: "piano",
  strings: "strings", brass: "brass", organ: "organ",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidPlan(message: string, details?: Readonly<Record<string, unknown>>): never {
  throw new PlaybackDomainError("ErrInvalidPlaybackPlan", message, details);
}

function invalidZone(message: string, details?: Readonly<Record<string, unknown>>): never {
  throw new PlaybackDomainError("ErrInvalidPitchZone", message, details);
}

function requirePositiveInt(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    invalidPlan(`${label} must be a positive integer`, { value });
  }
  return value;
}

function requirePositiveNum(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    invalidPlan(`${label} must be positive`, { value });
  }
  return value;
}

function requireNonEmptyStr(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    invalidPlan(`${label} must be a non-empty string`, { value });
  }
  return value;
}

function isSafeRelativeFile(file: string): boolean {
  if (file.length === 0 || file.startsWith("/") || file.startsWith("//")) return false;
  if (SCHEME_PREFIX_RE.test(file) || file.includes("\\") || file.includes("?") || file.includes("#")) return false;
  return !file.split("/").includes("..");
}

function joinRelativeAssetUrl(baseUrl: string, relativeUrl: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  const rel = relativeUrl.replace(/^\/+/, "");
  return base.length === 0 ? rel : `${base}/${rel}`;
}

function assertMatchingAssetUrl(
  file: unknown,
  url: unknown,
  sha256: unknown,
  label: string
): { file: string; url: string; sha256: string } {
  if (typeof file !== "string" || !isSafeRelativeFile(file)) {
    invalidPlan(`${label} has invalid relative file path`, { file });
  }
  if (typeof sha256 !== "string" || !SHA256_RE.test(sha256)) {
    invalidPlan(`${label} has invalid sha256 digest`, { file });
  }
  if (typeof url !== "string" || !isValidRelativeCacheBustedUrl(url)) {
    invalidPlan(`${label} has invalid cache-busted relative URL`, { url });
  }
  const qIdx = url.indexOf("?");
  if (url.slice(0, qIdx) !== file || !sha256.startsWith(url.slice(qIdx + 3))) {
    invalidPlan(`${label} URL does not match file path and sha256 version`, { file, url });
  }
  return { file, url, sha256 };
}

/** Maps a core score InstrumentKind to its canonical Studio Sample Bank family key. */
export function instrumentToStudioFamily(instrument: InstrumentKind): StudioBankFamily {
  return INSTRUMENT_FAMILY_MAP[instrument];
}

/** Returns true iff `url` is a relative local path carrying a valid `?v=<hex>` cache-bust token. */
export function isValidRelativeCacheBustedUrl(url: string): boolean {
  if (typeof url !== "string" || url.length === 0) return false;
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) || url.startsWith("/") || SCHEME_PREFIX_RE.test(url)) return false;
  if (url.includes("\\") || url.includes("#")) return false;
  const parts = url.split("?");
  if (parts.length !== 2 || !parts[0] || !isSafeRelativeFile(parts[0])) return false;
  return VERSION_QUERY_RE.test(parts[1] ?? "");
}

function parseLoopBounds(
  raw: Record<string, unknown>,
  label: string
): { start: number; end: number; delta: number } {
  const { loopStartSample: start, loopEndSample: end, loopDelta: delta } = raw;
  if (typeof start !== "number" || !Number.isInteger(start) || start < 0) {
    invalidPlan(`${label} loopStartSample must be a non-negative integer`, { start });
  }
  if (typeof end !== "number" || !Number.isInteger(end) || end <= start) {
    invalidPlan(`${label} loopEndSample must exceed loopStartSample`, { start, end });
  }
  if (typeof delta !== "number" || !Number.isFinite(delta) || delta < 0 || delta >= MAX_LOOP_DISCONTINUITY) {
    invalidPlan(`${label} loopDelta must be in [0, ${MAX_LOOP_DISCONTINUITY})`, { delta });
  }
  return { start, end, delta };
}

function parseFamilyZones(family: StudioBankFamily, rawEntries: unknown): readonly StudioBankZone[] {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    invalidPlan(`Studio bank family ${family} must be a non-empty array`);
  }
  const parsed = rawEntries.map((z, idx) => new StudioBankZone(z, `${family}[${idx}]`));
  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i]!.zoneId <= parsed[i - 1]!.zoneId) {
      invalidPlan(`Studio bank family ${family} zoneIds must be strictly ascending`);
    }
  }
  return parsed;
}

/** Immutable Value Object representing a single validated Studio Sample Bank audio zone. */
export class StudioBankZone {
  readonly zoneId: number; readonly note: string; readonly file: string; readonly url: string;
  readonly bytes: number; readonly sha256: string; readonly sampleRate: number; readonly loop: boolean;
  readonly loopStartSample: number | null; readonly loopEndSample: number | null; readonly loopDelta: number | null;

  constructor(raw: unknown, label = "StudioBankZone") {
    if (!isRecord(raw)) invalidPlan(`${label} must be an object`);
    const { zoneId, loop } = raw;
    if (typeof zoneId !== "number" || !Number.isInteger(zoneId) || zoneId < 0 || zoneId > 127) {
      invalidPlan(`${label} zoneId must be an integer in [0..127]`, { zoneId });
    }
    if (typeof loop !== "boolean") invalidPlan(`${label} loop must be a boolean`, { loop });

    const asset = assertMatchingAssetUrl(raw.file, raw.url, raw.sha256, label);
    this.zoneId = zoneId;
    this.note = requireNonEmptyStr(raw.note, `${label} note`);
    this.file = asset.file; this.url = asset.url; this.sha256 = asset.sha256;
    this.bytes = requirePositiveInt(raw.bytes, `${label} bytes`);
    this.sampleRate = requirePositiveNum(raw.sampleRate, `${label} sampleRate`);
    this.loop = loop;
    const bounds = loop ? parseLoopBounds(raw, label) : null;
    this.loopStartSample = bounds ? bounds.start : null;
    this.loopEndSample = bounds ? bounds.end : null;
    this.loopDelta = bounds ? bounds.delta : null;
  }

  assetPath(baseUrl: string): string { return joinRelativeAssetUrl(baseUrl, this.url); }
  loopStartSec(): number | null { return this.loopStartSample === null ? null : this.loopStartSample / this.sampleRate; }
  loopEndSec(): number | null { return this.loopEndSample === null ? null : this.loopEndSample / this.sampleRate; }
}

/** Immutable Value Object representing the stereo concert-hall impulse response asset. */
export class StudioImpulseResponse {
  readonly id: string; readonly file: string; readonly url: string; readonly channels: number;
  readonly sampleRate: number; readonly durationSec: number; readonly bytes: number; readonly sha256: string;

  constructor(raw: unknown) {
    if (!isRecord(raw)) invalidPlan("impulseResponse must be an object");
    if (raw.channels !== 2) invalidPlan("impulseResponse must be stereo (channels === 2)", { channels: raw.channels });
    const asset = assertMatchingAssetUrl(raw.file, raw.url, raw.sha256, "impulseResponse");
    this.id = requireNonEmptyStr(raw.id, "impulseResponse id");
    this.file = asset.file; this.url = asset.url; this.sha256 = asset.sha256; this.channels = 2;
    this.sampleRate = requirePositiveNum(raw.sampleRate, "impulseResponse sampleRate");
    this.durationSec = requirePositiveNum(raw.durationSec, "impulseResponse durationSec");
    this.bytes = requirePositiveInt(raw.bytes, "impulseResponse bytes");
  }

  assetPath(baseUrl: string): string { return joinRelativeAssetUrl(baseUrl, this.url); }
}

/** Immutable manifest root governing lazy-loaded CC0 Studio Sample Bank zones and IR metadata. */
export class StudioBankCatalog {
  private constructor(
    readonly schemaVersion: string,
    readonly license: string,
    readonly totalBytes: number,
    readonly impulseResponse: StudioImpulseResponse,
    private readonly orderedFamilies: readonly StudioBankFamily[],
    private readonly zonesByFamily: ReadonlyMap<StudioBankFamily, readonly StudioBankZone[]>
  ) {}

  static parse(raw: unknown): StudioBankCatalog {
    if (!isRecord(raw)) invalidPlan("Studio bank manifest must be an object");
    if (raw.schemaVersion !== "1.0") invalidPlan(`Unsupported studio bank schemaVersion: ${String(raw.schemaVersion)}`);
    if (typeof raw.license !== "string" || !PERMITTED_LICENSES.has(raw.license.trim())) {
      invalidPlan(`Studio bank license must be permissive (CC0-1.0/CC0/MIT), got ${String(raw.license)}`);
    }
    const totalBytes = requirePositiveInt(raw.totalBytes, "Studio bank totalBytes");
    if (!isRecord(raw.families)) invalidPlan("Studio bank manifest missing families object");

    const ir = new StudioImpulseResponse(raw.impulseResponse);
    const zonesByFamily = new Map<StudioBankFamily, readonly StudioBankZone[]>();
    const orderedFamilies: StudioBankFamily[] = [];

    for (const family of ALL_STUDIO_FAMILIES) {
      const entries = raw.families[family];
      if (entries === undefined) {
        if (CORE_STUDIO_FAMILIES.includes(family)) invalidPlan(`Studio bank missing required family: ${family}`);
        continue;
      }
      orderedFamilies.push(family);
      zonesByFamily.set(family, parseFamilyZones(family, entries));
    }

    return new StudioBankCatalog(raw.schemaVersion, raw.license, totalBytes, ir, orderedFamilies, zonesByFamily);
  }

  families(): readonly StudioBankFamily[] {
    return this.orderedFamilies;
  }

  hasFamily(family: StudioBankFamily): boolean {
    return this.zonesByFamily.has(family);
  }

  zonesForFamily(family: StudioBankFamily): readonly StudioBankZone[] {
    const zones = this.zonesByFamily.get(family);
    if (!zones) invalidZone(`Unknown or unavailable studio family: ${String(family)}`, { family });
    return zones;
  }

  mapFamilyMidi(family: StudioBankFamily, midi: number): StudioZoneMapping {
    if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
      invalidZone(`MIDI pitch must be an integer in [0..127], got ${String(midi)}`, { midi });
    }
    const zones = this.zonesForFamily(family);
    let best = zones[0]!;
    let bestDist = Math.abs(midi - best.zoneId);
    for (let i = 1; i < zones.length; i++) {
      const candidate = zones[i]!;
      const dist = Math.abs(midi - candidate.zoneId);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
    return {
      family,
      zone: best,
      zoneId: best.zoneId,
      rootMidi: best.zoneId,
      playbackRate: Math.pow(2, (midi - best.zoneId) / 12),
    };
  }

  mapInstrumentMidi(instrument: InstrumentKind, midi: number): StudioZoneMapping {
    return this.mapFamilyMidi(instrumentToStudioFamily(instrument), midi);
  }

  requiredZonesFor(events: readonly TimedEvent[]): ReadonlyMap<StudioBankFamily, readonly StudioBankZone[]> {
    const seen = new Map<StudioBankFamily, Set<number>>();
    for (const ev of events) {
      const mapping = this.mapInstrumentMidi(ev.instrument, ev.midiPitch);
      let ids = seen.get(mapping.family);
      if (!ids) seen.set(mapping.family, (ids = new Set<number>()));
      ids.add(mapping.zoneId);
    }

    const result = new Map<StudioBankFamily, readonly StudioBankZone[]>();
    for (const family of ALL_STUDIO_FAMILIES) {
      const ids = seen.get(family);
      if (ids && ids.size > 0) {
        result.set(family, this.zonesForFamily(family).filter((z) => ids.has(z.zoneId)));
      }
    }
    return result;
  }

  impulseResponseAssetPath(baseUrl: string): string {
    return this.impulseResponse.assetPath(baseUrl);
  }
}

export function parseStudioBankManifest(raw: unknown): StudioBankCatalog {
  return StudioBankCatalog.parse(raw);
}
