import { DEFAULT_PITCH_ZONE_CATALOG, type PitchZoneCatalog } from "../core/pitchZones";
import { applyTrimAndRamp, computeLeadingSilenceTrim } from "../core/silenceTrim";
import type {
  DecodedZoneBuffer,
  PitchZoneId,
  SampleDecodeResult,
  SampleLoaderPort,
} from "../ports/sampleLoader";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export interface SampleLoaderOptions {
  readonly audioBaseUrl: string;
  readonly silenceThresholdDb: number;
  readonly maxLeadingTrimMs: number;
  readonly fetchFn?: typeof fetch;
  readonly catalog?: PitchZoneCatalog;
}

function isRelativeLocalUrl(url: string): boolean {
  return !/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url);
}

/**
 * Fetches local static piano MP3 assets, decodes required pitch zones
 * within a strict timeout budget, and trims leading MP3 priming silence once.
 */
export class FetchWebAudioSampleLoader implements SampleLoaderPort {
  private readonly session: WebAudioSessionAdapter;
  private readonly audioBaseUrl: string;
  private readonly silenceThresholdDb: number;
  private readonly maxLeadingTrimMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly catalog: PitchZoneCatalog;
  private readonly cache = new Map<PitchZoneId, DecodedZoneBuffer>();
  private disposed = false;

  constructor(session: WebAudioSessionAdapter, options: SampleLoaderOptions) {
    this.session = session;
    this.audioBaseUrl = options.audioBaseUrl;
    this.silenceThresholdDb = options.silenceThresholdDb;
    this.maxLeadingTrimMs = options.maxLeadingTrimMs;
    this.fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.catalog = options.catalog ?? DEFAULT_PITCH_ZONE_CATALOG;
  }

  async ensureZonesDecoded(
    zoneIds: readonly PitchZoneId[],
    timeoutMs: number
  ): Promise<SampleDecodeResult> {
    if (this.disposed) {
      return { ok: false, reason: "no-context", detail: "SampleLoader disposed" };
    }

    const uniqueMissing = Array.from(new Set(zoneIds)).filter((id) => !this.cache.has(id));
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
      uniqueMissing.map((zoneId) => this.fetchAndDecodeZone(ctx, zoneId, controller.signal))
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
      const result = await Promise.race([decodeAllPromise, timeoutPromise]);
      return result;
    } catch (err) {
      const tagged = err as { reason?: "fetch-error" | "decode-error"; message?: string };
      return {
        ok: false,
        reason: tagged.reason ?? "fetch-error",
        detail: tagged.message ?? String(err),
      };
    } finally {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    }
  }

  getDecodedBuffer(zoneId: PitchZoneId): DecodedZoneBuffer | undefined {
    return this.cache.get(zoneId);
  }

  dispose(): void {
    this.disposed = true;
    this.cache.clear();
  }

  private async fetchAndDecodeZone(
    ctx: AudioContext,
    zoneId: PitchZoneId,
    signal: AbortSignal
  ): Promise<void> {
    const zone = this.catalog.getZone(zoneId);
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

    if (this.disposed) {
      return;
    }

    const trimmedBuffer = this.trimDecodedBuffer(ctx, decoded);
    this.cache.set(zoneId, {
      zoneId,
      sampleRate: trimmedBuffer.audioBuffer.sampleRate,
      durationSec: trimmedBuffer.audioBuffer.duration,
      trimmedLeadingSamples: trimmedBuffer.trimmedLeadingSamples,
      audioBuffer: trimmedBuffer.audioBuffer,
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
      const trimmed = applyTrimAndRamp(decoded.getChannelData(ch), trimWindow);
      outBuf.getChannelData(ch).set(trimmed);
    }

    return {
      audioBuffer: outBuf,
      trimmedLeadingSamples: trimWindow.trimSamples,
    };
  }
}
