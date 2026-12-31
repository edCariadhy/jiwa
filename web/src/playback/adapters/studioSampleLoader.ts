import type { InstrumentKind, TimedEvent } from "../../contracts/playback";
import {
  ALL_STUDIO_FAMILIES,
  StudioBankCatalog,
  type StudioBankFamily,
  type StudioBankZone,
  isValidRelativeCacheBustedUrl,
} from "../core/studioBankCatalog";
import { verifyLoopContinuity } from "../core/silenceTrim";
import type {
  DecodedStudioZoneAsset,
  StudioAssetLoadResult,
  StudioSampleLoaderPort,
} from "../ports";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export interface StudioSampleLoaderOptions {
  readonly audioBaseUrl: string;
  readonly studioManifestFile?: string;
  readonly maxLoopDiscontinuity?: number;
  readonly fetchFn?: typeof fetch;
}

interface InFlightLoad<T> {
  readonly promise: Promise<T>;
  readonly controller: AbortController;
  waiters: number;
}

type AssetFailureReason =
  | "invalid-url"
  | "timeout"
  | "fetch-error"
  | "decode-error"
  | "no-context"
  | "loop-discontinuity"
  | "disposed";

interface TaggedAssetError extends Error {
  readonly reason: AssetFailureReason;
}

const DEFAULT_MANIFEST_FILE = "studio-bank.json";
const DEFAULT_MAX_LOOP_DISCONTINUITY = 0.005;
const SCHEME_PREFIX_RE = /^[a-z][a-z0-9+.-]*:/i;
const STUDIO_FAMILY_SET: ReadonlySet<string> = new Set(ALL_STUDIO_FAMILIES);

function makeTaggedError(reason: AssetFailureReason, message: string): TaggedAssetError {
  return Object.assign(new Error(message), { reason });
}

function toFailure(err: unknown, fallback: AssetFailureReason = "fetch-error"): StudioAssetLoadResult {
  const tagged = err as { reason?: AssetFailureReason; message?: string };
  return {
    ok: false,
    reason: tagged?.reason ?? fallback,
    detail: tagged?.message ?? String(err),
  };
}

function isSafeRelativeManifestSegment(raw: string): boolean {
  if (raw.startsWith("/") || raw.startsWith("//") || SCHEME_PREFIX_RE.test(raw)) return false;
  if (raw.includes("\\") || raw.includes("#") || raw.includes("?")) return false;
  return !raw.split("/").includes("..");
}

function resolveManifestUrl(baseUrl: string, manifestFile: string): string | null {
  const base = baseUrl.trim().replace(/\/+$/, "");
  const file = manifestFile.trim();
  if (file.length === 0) return null;
  if (base.length > 0 && !isSafeRelativeManifestSegment(base)) return null;
  if (!isSafeRelativeManifestSegment(file)) return null;
  const joined = base.length === 0 ? file : `${base}/${file}`;
  if (!isSafeRelativeManifestSegment(joined)) return null;
  return joined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findInvalidRawAssetUrl(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  const ir = raw.impulseResponse;
  if (isRecord(ir) && typeof ir.url === "string" && !isValidRelativeCacheBustedUrl(ir.url)) {
    return ir.url;
  }
  const families = raw.families;
  if (!isRecord(families)) return null;
  for (const entries of Object.values(families)) {
    if (!Array.isArray(entries)) continue;
    for (const z of entries) {
      if (isRecord(z) && typeof z.url === "string" && !isValidRelativeCacheBustedUrl(z.url)) {
        return z.url;
      }
    }
  }
  return null;
}

/**
 * Lazy-loading, cache-busted Studio Sample Bank & stereo IR adapter (SD-2).
 * Constructor performs zero fetch() and zero AudioContext reads.
 */
export class StudioSampleLoader implements StudioSampleLoaderPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly audioBaseUrl: string;
  private readonly studioManifestFile: string;
  private readonly maxLoopDiscontinuity: number;
  private readonly fetchFn: typeof fetch;

  private catalog: StudioBankCatalog | null = null;
  private impulseResponse: AudioBuffer | null = null;
  private readonly zoneCache = new Map<string, DecodedStudioZoneAsset>();

  private manifestInFlight: InFlightLoad<StudioBankCatalog> | null = null;
  private readonly zoneInFlight = new Map<string, InFlightLoad<DecodedStudioZoneAsset>>();
  private irInFlight: InFlightLoad<AudioBuffer> | null = null;
  private disposed = false;

  constructor(session: WebAudioSessionAdapter, options: StudioSampleLoaderOptions) {
    this.session = session;
    this.audioBaseUrl = options.audioBaseUrl;
    this.studioManifestFile = options.studioManifestFile ?? DEFAULT_MANIFEST_FILE;
    this.maxLoopDiscontinuity = options.maxLoopDiscontinuity ?? DEFAULT_MAX_LOOP_DISCONTINUITY;
    this.fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
  }

  async prefetchForEvents(
    events: readonly TimedEvent[],
    timeoutMs: number
  ): Promise<StudioAssetLoadResult> {
    if (this.disposed) {
      return { ok: false, reason: "disposed", detail: "StudioSampleLoader disposed" };
    }
    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") {
      return { ok: false, reason: "no-context", detail: "AudioContext unavailable" };
    }

    const startMs = Date.now();
    const manifestOutcome = await this.awaitLoad(
      () => this.getOrStartManifestLoad(),
      timeoutMs
    );
    if (!manifestOutcome.ok) return manifestOutcome.failure;
    if (this.disposed) {
      return { ok: false, reason: "disposed", detail: "StudioSampleLoader disposed" };
    }

    const catalog = manifestOutcome.value;
    const required = catalog.requiredZonesFor(events);
    const tasks: Promise<StudioAssetLoadResult>[] = [];

    for (const [family, zones] of required.entries()) {
      for (const zone of zones) {
        const key = `${family}:${zone.zoneId}`;
        if (this.zoneCache.has(key)) continue;
        tasks.push(this.loadZoneWithTimeout(ctx, family, zone, timeoutMs));
      }
    }

    if (!this.impulseResponse) {
      tasks.push(this.loadIrWithTimeout(ctx, catalog, timeoutMs));
    }

    const settled = await Promise.allSettled(tasks);
    if (this.disposed) {
      return { ok: false, reason: "disposed", detail: "StudioSampleLoader disposed" };
    }

    let firstFailure: StudioAssetLoadResult | null = null;
    for (const item of settled) {
      if (item.status === "fulfilled" && !item.value.ok && !firstFailure) {
        firstFailure = item.value;
      } else if (item.status === "rejected" && !firstFailure) {
        firstFailure = toFailure(item.reason);
      }
    }

    if (firstFailure) return firstFailure;
    return {
      ok: true,
      decodedZones: this.zoneCache.size,
      hasImpulseResponse: this.impulseResponse !== null,
      elapsedMs: Date.now() - startMs,
    };
  }

  resolveZoneAsset(
    instrument: InstrumentKind | StudioBankFamily,
    midiPitch: number
  ):
    | {
        readonly asset: DecodedStudioZoneAsset;
        readonly playbackRate: number;
        readonly catalog: StudioBankCatalog;
      }
    | undefined {
    if (this.disposed || !this.catalog) return undefined;
    if (!Number.isInteger(midiPitch) || midiPitch < 0 || midiPitch > 127) return undefined;

    const mapping = STUDIO_FAMILY_SET.has(instrument)
      ? this.catalog.hasFamily(instrument as StudioBankFamily)
        ? this.catalog.mapFamilyMidi(instrument as StudioBankFamily, midiPitch)
        : null
      : this.catalog.mapInstrumentMidi(instrument as InstrumentKind, midiPitch);
    if (!mapping) return undefined;

    const asset = this.zoneCache.get(`${mapping.family}:${mapping.zoneId}`);
    if (!asset) return undefined;
    return { asset, playbackRate: mapping.playbackRate, catalog: this.catalog };
  }

  getImpulseResponse(): AudioBuffer | null {
    return this.disposed ? null : this.impulseResponse;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.manifestInFlight?.controller.abort();
    for (const entry of this.zoneInFlight.values()) entry.controller.abort();
    this.irInFlight?.controller.abort();
    this.manifestInFlight = null;
    this.zoneInFlight.clear();
    this.irInFlight = null;
    this.zoneCache.clear();
    this.catalog = null;
    this.impulseResponse = null;
  }

  private async loadZoneWithTimeout(
    ctx: AudioContext,
    family: StudioBankFamily,
    zone: StudioBankZone,
    timeoutMs: number
  ): Promise<StudioAssetLoadResult> {
    const outcome = await this.awaitLoad(
      () => this.getOrStartZoneLoad(ctx, family, zone),
      timeoutMs
    );
    if (!outcome.ok) return outcome.failure;
    return { ok: true, decodedZones: 1, hasImpulseResponse: this.impulseResponse !== null, elapsedMs: 0 };
  }

  private async loadIrWithTimeout(
    ctx: AudioContext,
    catalog: StudioBankCatalog,
    timeoutMs: number
  ): Promise<StudioAssetLoadResult> {
    const outcome = await this.awaitLoad(
      () => this.getOrStartIrLoad(ctx, catalog),
      timeoutMs
    );
    if (!outcome.ok) return outcome.failure;
    return { ok: true, decodedZones: 0, hasImpulseResponse: true, elapsedMs: 0 };
  }

  private async awaitLoad<T>(
    getEntry: () => InFlightLoad<T>,
    timeoutMs: number
  ): Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: StudioAssetLoadResult }> {
    let entry: InFlightLoad<T>;
    try {
      entry = getEntry();
    } catch (err) {
      return { ok: false, failure: toFailure(err) };
    }

    entry.waiters += 1;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => {
        timedOut = true;
        reject(makeTaggedError("timeout", `Studio asset load timed out after ${timeoutMs}ms`));
      }, Math.max(1, timeoutMs));
    });

    try {
      const value = await Promise.race([entry.promise, timeoutPromise]);
      return { ok: true, value };
    } catch (err) {
      if (this.disposed) {
        return { ok: false, failure: { ok: false, reason: "disposed", detail: "StudioSampleLoader disposed" } };
      }
      return { ok: false, failure: toFailure(err) };
    } finally {
      if (timerId !== null) clearTimeout(timerId);
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (timedOut && entry.waiters === 0) entry.controller.abort();
    }
  }

  private getOrStartManifestLoad(): InFlightLoad<StudioBankCatalog> {
    if (this.catalog) {
      return { promise: Promise.resolve(this.catalog), controller: new AbortController(), waiters: 0 };
    }
    if (this.manifestInFlight) return this.manifestInFlight;

    const url = resolveManifestUrl(this.audioBaseUrl, this.studioManifestFile);
    if (!url) {
      throw makeTaggedError("invalid-url", `Invalid studio manifest URL: ${this.audioBaseUrl}/${this.studioManifestFile}`);
    }

    const controller = new AbortController();
    const promise = this.fetchAndParseManifest(url, controller.signal);
    const entry: InFlightLoad<StudioBankCatalog> = { promise, controller, waiters: 0 };
    this.manifestInFlight = entry;
    void promise.catch(() => {}).finally(() => {
      if (this.manifestInFlight === entry) this.manifestInFlight = null;
    });
    return entry;
  }

  private async fetchAndParseManifest(url: string, signal: AbortSignal): Promise<StudioBankCatalog> {
    let response: Response;
    try {
      response = await this.fetchFn(url, { signal });
    } catch (err) {
      throw makeTaggedError("fetch-error", `Manifest fetch failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (this.disposed) throw makeTaggedError("disposed", "StudioSampleLoader disposed");
    if (!response.ok) throw makeTaggedError("fetch-error", `HTTP ${response.status} loading ${url}`);

    let raw: unknown;
    try {
      raw = await response.json();
    } catch (err) {
      throw makeTaggedError("decode-error", `Invalid JSON in ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (this.disposed) throw makeTaggedError("disposed", "StudioSampleLoader disposed");

    const invalidUrl = findInvalidRawAssetUrl(raw);
    if (invalidUrl !== null) {
      throw makeTaggedError("invalid-url", `Invalid relative cache-busted asset URL: ${invalidUrl}`);
    }

    let catalog: StudioBankCatalog;
    try {
      catalog = StudioBankCatalog.parse(raw);
    } catch (err) {
      throw makeTaggedError("decode-error", err instanceof Error ? err.message : String(err));
    }

    if (this.disposed) throw makeTaggedError("disposed", "StudioSampleLoader disposed");
    this.catalog = catalog;
    return catalog;
  }

  private getOrStartZoneLoad(
    ctx: AudioContext,
    family: StudioBankFamily,
    zone: StudioBankZone
  ): InFlightLoad<DecodedStudioZoneAsset> {
    const key = `${family}:${zone.zoneId}`;
    const existing = this.zoneInFlight.get(key);
    if (existing) return existing;

    const resolvedUrl = zone.assetPath(this.audioBaseUrl);
    if (!isValidRelativeCacheBustedUrl(zone.url) || !isValidRelativeCacheBustedUrl(resolvedUrl)) {
      throw makeTaggedError("invalid-url", `Invalid studio zone URL: ${zone.url}`);
    }

    const controller = new AbortController();
    const promise = this.fetchAndDecodeZone(ctx, family, zone, resolvedUrl, controller.signal);
    const entry: InFlightLoad<DecodedStudioZoneAsset> = { promise, controller, waiters: 0 };
    this.zoneInFlight.set(key, entry);
    void promise.catch(() => {}).finally(() => {
      if (this.zoneInFlight.get(key) === entry) this.zoneInFlight.delete(key);
    });
    return entry;
  }

  private async fetchAndDecodeZone(
    ctx: AudioContext,
    family: StudioBankFamily,
    zone: StudioBankZone,
    url: string,
    signal: AbortSignal
  ): Promise<DecodedStudioZoneAsset> {
    const decoded = await this.fetchAndDecodeAudioBuffer(ctx, url, signal);
    if (this.disposed) throw makeTaggedError("disposed", "StudioSampleLoader disposed");

    let loopStartSec = 0;
    let loopEndSec = decoded.duration;
    if (zone.loop) {
      const ch0 = decoded.numberOfChannels > 0 ? decoded.getChannelData(0) : new Float32Array(0);
      const scale = decoded.sampleRate / zone.sampleRate;
      const scaledStart = Math.round((zone.loopStartSample ?? 0) * scale);
      const scaledEnd = Math.min(
        ch0.length,
        zone.loopEndSample !== null ? Math.round(zone.loopEndSample * scale) : ch0.length
      );
      const check = verifyLoopContinuity(ch0, scaledStart, scaledEnd, this.maxLoopDiscontinuity);
      if (!check.ok) {
        throw makeTaggedError(
          "loop-discontinuity",
          `Studio loop discontinuity in ${url}: delta=${check.delta} >= ${this.maxLoopDiscontinuity}`
        );
      }
      loopStartSec = scaledStart / decoded.sampleRate;
      loopEndSec = scaledEnd / decoded.sampleRate;
    }

    const asset: DecodedStudioZoneAsset = {
      family,
      zoneId: zone.zoneId,
      sampleRate: decoded.sampleRate,
      durationSec: decoded.duration,
      loop: zone.loop,
      loopStartSec,
      loopEndSec,
      audioBuffer: decoded,
    };
    this.zoneCache.set(`${family}:${zone.zoneId}`, asset);
    return asset;
  }

  private getOrStartIrLoad(ctx: AudioContext, catalog: StudioBankCatalog): InFlightLoad<AudioBuffer> {
    if (this.irInFlight) return this.irInFlight;

    const ir = catalog.impulseResponse;
    const resolvedUrl = catalog.impulseResponseAssetPath(this.audioBaseUrl);
    if (!isValidRelativeCacheBustedUrl(ir.url) || !isValidRelativeCacheBustedUrl(resolvedUrl)) {
      throw makeTaggedError("invalid-url", `Invalid studio IR URL: ${ir.url}`);
    }

    const controller = new AbortController();
    const promise = this.fetchAndDecodeIr(ctx, resolvedUrl, controller.signal);
    const entry: InFlightLoad<AudioBuffer> = { promise, controller, waiters: 0 };
    this.irInFlight = entry;
    void promise.catch(() => {}).finally(() => {
      if (this.irInFlight === entry) this.irInFlight = null;
    });
    return entry;
  }

  private async fetchAndDecodeIr(
    ctx: AudioContext,
    url: string,
    signal: AbortSignal
  ): Promise<AudioBuffer> {
    const decoded = await this.fetchAndDecodeAudioBuffer(ctx, url, signal);
    if (this.disposed) throw makeTaggedError("disposed", "StudioSampleLoader disposed");
    if (decoded.numberOfChannels < 2 || decoded.length === 0) {
      throw makeTaggedError(
        "decode-error",
        `Studio IR must be non-empty stereo (got ${decoded.numberOfChannels}ch, ${decoded.length} samples)`
      );
    }
    this.impulseResponse = decoded;
    return decoded;
  }

  private async fetchAndDecodeAudioBuffer(
    ctx: AudioContext,
    url: string,
    signal: AbortSignal
  ): Promise<AudioBuffer> {
    let response: Response;
    try {
      response = await this.fetchFn(url, { signal });
    } catch (err) {
      throw makeTaggedError("fetch-error", `Fetch failed for ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (this.disposed) throw makeTaggedError("disposed", "StudioSampleLoader disposed");
    if (!response.ok) throw makeTaggedError("fetch-error", `HTTP ${response.status} loading ${url}`);

    try {
      const arrayBuf = await response.arrayBuffer();
      return await ctx.decodeAudioData(arrayBuf);
    } catch (err) {
      throw makeTaggedError("decode-error", `decodeAudioData failed for ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
