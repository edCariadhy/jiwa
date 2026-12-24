import { AudioZoneCatalog, DEFAULT_AUDIO_ZONE_CATALOG } from "../core/audioCatalog";
import {
  applyTrimAndRamp,
  computeLeadingSilenceTrim,
  verifyLoopContinuity,
} from "../core/silenceTrim";
import type {
  DecodedAudioAsset,
  PianoZoneId,
  SampleDecodeResult,
  SampleLoaderPort,
  VocalZoneId,
} from "../ports";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export interface SampleLoaderOptions {
  readonly audioBaseUrl: string;
  readonly silenceThresholdDb: number;
  readonly maxLeadingTrimMs: number;
  readonly maxLoopDiscontinuity?: number;
  readonly fetchFn?: typeof fetch;
  readonly catalog?: AudioZoneCatalog;
}

function isRelativeLocalUrl(url: string): boolean {
  return !/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url);
}

/**
 * Fetches strictly relative local Piano MP3 & Vocal WAV assets, decodes them
 * within timeoutMs, trims MP3 priming silence once, and validates WAV zero-crossing loops.
 */
export class FetchWebAudioSampleLoader implements SampleLoaderPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly audioBaseUrl: string;
  private readonly silenceThresholdDb: number;
  private readonly maxLeadingTrimMs: number;
  private readonly maxLoopDiscontinuity: number;
  private readonly fetchFn: typeof fetch;
  private readonly catalog: AudioZoneCatalog;
  private readonly pianoCache = new Map<PianoZoneId, DecodedAudioAsset>();
  private readonly vocalCache = new Map<VocalZoneId, DecodedAudioAsset>();
  private disposed = false;

  constructor(session: WebAudioSessionAdapter, options: SampleLoaderOptions) {
    this.session = session;
    this.audioBaseUrl = options.audioBaseUrl;
    this.silenceThresholdDb = options.silenceThresholdDb;
    this.maxLeadingTrimMs = options.maxLeadingTrimMs;
    this.maxLoopDiscontinuity = options.maxLoopDiscontinuity ?? 0.005;
    this.fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.catalog = options.catalog ?? DEFAULT_AUDIO_ZONE_CATALOG;
  }

  ensurePianoZonesDecoded(
    zoneIds: readonly PianoZoneId[],
    timeoutMs: number
  ): Promise<SampleDecodeResult> {
    return this.ensureZones("piano", zoneIds, timeoutMs);
  }

  ensureVocalZonesDecoded(
    zoneIds: readonly VocalZoneId[],
    timeoutMs: number
  ): Promise<SampleDecodeResult> {
    return this.ensureZones("vocal", zoneIds, timeoutMs);
  }

  getDecodedAsset(
    kind: "piano" | "vocal",
    zoneId: PianoZoneId | VocalZoneId
  ): DecodedAudioAsset | undefined {
    return kind === "piano"
      ? this.pianoCache.get(zoneId as PianoZoneId)
      : this.vocalCache.get(zoneId as VocalZoneId);
  }

  dispose(): void {
    this.disposed = true;
    this.pianoCache.clear();
    this.vocalCache.clear();
  }

  private async ensureZones(
    kind: "piano" | "vocal",
    zoneIds: readonly (PianoZoneId | VocalZoneId)[],
    timeoutMs: number
  ): Promise<SampleDecodeResult> {
    if (this.disposed) {
      return { ok: false, reason: "no-context", detail: "SampleLoader disposed" };
    }

    const cache = kind === "piano" ? this.pianoCache : this.vocalCache;
    const uniqueMissing = Array.from(new Set(zoneIds)).filter(
      (id) => !(cache as Map<number, DecodedAudioAsset>).has(id)
    );
    if (uniqueMissing.length === 0) {
      return { ok: true, decodedCount: 0, elapsedMs: 0 };
    }

    const ctx = this.session.getAudioContext();
    if (!ctx || ctx.state === "closed") {
      return { ok: false, reason: "no-context", detail: "AudioContext unavailable" };
    }

    const startMs = Date.now();
    const controller = new AbortController();
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const decodeAllPromise = Promise.all(
      uniqueMissing.map((zoneId) => this.fetchAndDecodeZone(ctx, kind, zoneId, controller.signal))
    ).then(
      (): SampleDecodeResult => ({
        ok: true,
        decodedCount: uniqueMissing.length,
        elapsedMs: Date.now() - startMs,
      })
    );

    const timeoutPromise = new Promise<SampleDecodeResult>((resolve) => {
      timerId = setTimeout(() => {
        controller.abort();
        resolve({
          ok: false,
          reason: "timeout",
          detail: `Sample decode timed out after ${timeoutMs}ms`,
        });
      }, Math.max(1, timeoutMs));
    });

    try {
      return await Promise.race([decodeAllPromise, timeoutPromise]);
    } catch (err) {
      const tagged = err as {
        reason?: "fetch-error" | "decode-error" | "loop-discontinuity";
        message?: string;
      };
      return {
        ok: false,
        reason: tagged.reason ?? "fetch-error",
        detail: tagged.message ?? String(err),
      };
    } finally {
      if (timerId !== null) clearTimeout(timerId);
    }
  }

  private async fetchAndDecodeZone(
    ctx: AudioContext,
    kind: "piano" | "vocal",
    zoneId: PianoZoneId | VocalZoneId,
    signal: AbortSignal
  ): Promise<void> {
    const zone =
      kind === "piano"
        ? this.catalog.getPianoZone(zoneId as PianoZoneId)
        : this.catalog.getVocalZone(zoneId as VocalZoneId);
    const url = zone.assetPath(this.audioBaseUrl);
    if (!isRelativeLocalUrl(url)) {
      throw Object.assign(new Error(`Refusing non-local audio asset URL: ${url}`), {
        reason: "fetch-error" as const,
      });
    }

    let response: Response;
    try {
      response = await this.fetchFn(url, { signal });
    } catch (err) {
      throw Object.assign(
        new Error(`Fetch failed for ${url}: ${err instanceof Error ? err.message : String(err)}`),
        { reason: "fetch-error" as const }
      );
    }

    if (!response.ok) {
      throw Object.assign(new Error(`HTTP ${response.status} loading ${url}`), {
        reason: "fetch-error" as const,
      });
    }

    let decoded: AudioBuffer;
    try {
      const arrayBuf = await response.arrayBuffer();
      decoded = await ctx.decodeAudioData(arrayBuf);
    } catch (err) {
      throw Object.assign(
        new Error(
          `decodeAudioData failed for ${url}: ${err instanceof Error ? err.message : String(err)}`
        ),
        { reason: "decode-error" as const }
      );
    }

    if (this.disposed) return;

    if (kind === "piano") {
      const trimmed = this.trimDecodedBuffer(ctx, decoded);
      this.pianoCache.set(zoneId as PianoZoneId, {
        kind: "piano",
        zoneId,
        sampleRate: trimmed.audioBuffer.sampleRate,
        durationSec: trimmed.audioBuffer.duration,
        trimmedLeadingSamples: trimmed.trimmedLeadingSamples,
        loopStartSec: 0,
        loopEndSec: trimmed.audioBuffer.duration,
        audioBuffer: trimmed.audioBuffer,
      });
      return;
    }

    if (decoded.numberOfChannels > 0 && decoded.length > 1) {
      const ch0 = decoded.getChannelData(0);
      const check = verifyLoopContinuity(ch0, 0, ch0.length, this.maxLoopDiscontinuity);
      if (!check.ok) {
        throw Object.assign(
          new Error(
            `Vocal loop discontinuity in ${url}: delta=${check.delta} >= ${this.maxLoopDiscontinuity}`
          ),
          { reason: "loop-discontinuity" as const }
        );
      }
    }

    this.vocalCache.set(zoneId as VocalZoneId, {
      kind: "vocal",
      zoneId,
      sampleRate: decoded.sampleRate,
      durationSec: decoded.duration,
      trimmedLeadingSamples: 0,
      loopStartSec: 0,
      loopEndSec: decoded.duration,
      audioBuffer: decoded,
    });
  }

  private trimDecodedBuffer(
    ctx: AudioContext,
    decoded: AudioBuffer
  ): { readonly audioBuffer: AudioBuffer; readonly trimmedLeadingSamples: number } {
    if (decoded.numberOfChannels === 0 || decoded.length === 0) {
      return { audioBuffer: decoded, trimmedLeadingSamples: 0 };
    }
    const ch0 = decoded.getChannelData(0);
    const trimWindow = computeLeadingSilenceTrim(ch0, decoded.sampleRate, {
      thresholdDb: this.silenceThresholdDb,
      maxTrimMs: this.maxLeadingTrimMs,
    });
    if (trimWindow.trimSamples === 0 || trimWindow.trimmedSampleCount() === 0) {
      return { audioBuffer: decoded, trimmedLeadingSamples: 0 };
    }
    const outLen = trimWindow.trimmedSampleCount();
    const outBuf = ctx.createBuffer(decoded.numberOfChannels, outLen, decoded.sampleRate);
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      outBuf.getChannelData(ch).set(applyTrimAndRamp(decoded.getChannelData(ch), trimWindow));
    }
    return { audioBuffer: outBuf, trimmedLeadingSamples: trimWindow.trimSamples };
  }
}
