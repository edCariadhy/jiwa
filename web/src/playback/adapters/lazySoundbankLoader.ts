import {
  DEFAULT_SOUNDBANK_BASE_URL,
  MAX_MANIFEST_JSON_BYTES,
  MAX_SINGLE_ASSET_BYTES,
  type SoundbankManifest,
  parseSoundbankManifestJson,
  resolveSoundbankAssetUrl,
} from "../core/soundbankManifest";
import type {
  SoundbankAssetLoadResult,
  SoundbankLoadFailure,
  SoundbankLoadOptions,
  SoundbankLoaderPort,
  SoundbankManifestLoadResult,
  SoundbankProgressEvent,
} from "../ports";

export const DEFAULT_SOUNDBANK_CACHE_NAME = "jiwa-soundbanks-v1";
const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
const STRICT_UINT_RE = /^\d+$/;

export interface LazySoundbankLoaderOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly maxManifestBytes?: number;
  readonly maxAssetBytes?: number;
  readonly cacheName?: string;
  readonly fetchFn?: typeof fetch;
  readonly cacheStorage?: CacheStorage;
}

interface Waiter<T> {
  readonly resolve: (result: T) => void;
  readonly onProgress?: (event: SoundbankProgressEvent) => void;
  readonly engineId?: SoundbankProgressEvent["engineId"];
  timer: ReturnType<typeof setTimeout> | null;
  cleanupAbort: (() => void) | null;
}

interface InFlightEntry<T> {
  readonly controller: AbortController;
  readonly waiters: Set<Waiter<T>>;
}

type ByteFetchOutcome =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly contentType: string }
  | SoundbankLoadFailure;

function readGlobalCachesSafely(): CacheStorage | undefined {
  try {
    return typeof globalThis.caches !== "undefined" ? globalThis.caches : undefined;
  } catch {
    return undefined;
  }
}

function positiveInt(raw: number | undefined): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 ? raw : null;
}

function parseUncompressedContentLength(headers: Headers): number | null {
  const encoding = headers.get("content-encoding");
  if (encoding !== null && encoding.trim().toLowerCase() !== "identity") return null;
  const raw = headers.get("content-length")?.trim();
  if (!raw || !STRICT_UINT_RE.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function concatChunks(chunks: readonly Uint8Array[], totalLen: number): Uint8Array {
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name?: unknown }).name === "AbortError"
  );
}

function safeNotify(
  cb: ((event: SoundbankProgressEvent) => void) | undefined,
  event: SoundbankProgressEvent
): void {
  if (!cb) return;
  try {
    cb(event);
  } catch {
    // Isolate throwing progress listeners so sibling waiters and downloads continue.
  }
}

function detachWaiter<T>(waiters: Set<Waiter<T>>, waiter: Waiter<T>): void {
  if (waiter.timer !== null) {
    clearTimeout(waiter.timer);
    waiter.timer = null;
  }
  if (waiter.cleanupAbort !== null) {
    waiter.cleanupAbort();
    waiter.cleanupAbort = null;
  }
  waiters.delete(waiter);
}

/**
 * Fault-isolated Cache API + streaming soundbank loader implementing SD-2.
 * Performs zero I/O or globalThis.caches access during construction.
 */
export class LazySoundbankLoader implements SoundbankLoaderPort {
  private readonly rawBaseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxManifestBytes: number;
  private readonly maxAssetBytes: number;
  private readonly cacheName: string;
  private readonly fetchFn?: typeof fetch;
  private readonly cacheStorage?: CacheStorage;

  private readonly inFlightManifests = new Map<string, InFlightEntry<SoundbankManifestLoadResult>>();
  private readonly inFlightAssets = new Map<string, InFlightEntry<SoundbankAssetLoadResult>>();
  private disposed = false;

  constructor(options?: LazySoundbankLoaderOptions) {
    this.rawBaseUrl = options?.baseUrl ?? DEFAULT_SOUNDBANK_BASE_URL;
    const rawTimeout = options?.timeoutMs;
    this.timeoutMs =
      rawTimeout !== undefined && Number.isFinite(rawTimeout) && rawTimeout > 0
        ? Math.max(1, Math.min(300_000, Math.round(rawTimeout)))
        : DEFAULT_FETCH_TIMEOUT_MS;
    this.maxManifestBytes = positiveInt(options?.maxManifestBytes) ?? MAX_MANIFEST_JSON_BYTES;
    this.maxAssetBytes = positiveInt(options?.maxAssetBytes) ?? MAX_SINGLE_ASSET_BYTES;
    this.cacheName = options?.cacheName ?? DEFAULT_SOUNDBANK_CACHE_NAME;
    this.fetchFn = options?.fetchFn;
    this.cacheStorage = options?.cacheStorage;
  }

  async loadManifest(
    manifestPath: string,
    options?: SoundbankLoadOptions
  ): Promise<SoundbankManifestLoadResult> {
    if (this.disposed) {
      return { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };
    }
    const url = this.tryResolveUrl(manifestPath, options?.versionToken);
    if (!url.ok) return url;
    if (options?.signal?.aborted) {
      return { ok: false, reason: "aborted", detail: "Request aborted before start" };
    }

    const maxBytes = positiveInt(options?.maxBytes) ?? this.maxManifestBytes;
    if (!options?.bypassCache) {
      const cached = await this.readCachedManifest(url.value, manifestPath, maxBytes, options);
      if (cached) return cached;
      if (this.disposed) {
        return { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };
      }
      if (options?.signal?.aborted) {
        return { ok: false, reason: "aborted", detail: "Request aborted before fetch" };
      }
    }

    return this.joinOrStartTransfer(
      this.inFlightManifests,
      url.value,
      options,
      (entry) => this.runManifestFetch(url.value, manifestPath, maxBytes, options, entry)
    );
  }

  async loadAsset(
    assetPath: string,
    options?: SoundbankLoadOptions
  ): Promise<SoundbankAssetLoadResult> {
    if (this.disposed) {
      return { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };
    }
    const url = this.tryResolveUrl(assetPath, options?.versionToken);
    if (!url.ok) return url;
    if (options?.signal?.aborted) {
      return { ok: false, reason: "aborted", detail: "Request aborted before start" };
    }

    const maxBytes = positiveInt(options?.maxBytes) ?? this.maxAssetBytes;
    if (!options?.bypassCache) {
      const cached = await this.readCachedAsset(url.value, assetPath, maxBytes, options);
      if (cached) return cached;
      if (this.disposed) {
        return { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };
      }
      if (options?.signal?.aborted) {
        return { ok: false, reason: "aborted", detail: "Request aborted before fetch" };
      }
    }

    return this.joinOrStartTransfer(
      this.inFlightAssets,
      url.value,
      options,
      (entry) => this.runAssetFetch(url.value, assetPath, maxBytes, options, entry)
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const failure: SoundbankLoadFailure = {
      ok: false,
      reason: "disposed",
      detail: "Soundbank loader disposed",
    };
    this.abortAndClearMap(this.inFlightManifests, failure);
    this.abortAndClearMap(this.inFlightAssets, failure);
  }

  private tryResolveUrl(
    assetPath: string,
    versionToken?: string
  ): { readonly ok: true; readonly value: string } | SoundbankLoadFailure {
    try {
      return { ok: true, value: resolveSoundbankAssetUrl(this.rawBaseUrl, assetPath, versionToken) };
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Invalid soundbank URL";
      return { ok: false, reason: "invalid-url", detail };
    }
  }

  private async openCacheSafely(): Promise<Cache | null> {
    try {
      const storage = this.cacheStorage ?? readGlobalCachesSafely();
      if (!storage || typeof storage.open !== "function") return null;
      return await storage.open(this.cacheName);
    } catch {
      return null;
    }
  }

  private async evictSafely(cache: Cache, url: string): Promise<void> {
    try {
      await cache.delete(url);
    } catch {
      // Fault-isolated eviction.
    }
  }

  private async putCacheSafely(
    url: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<void> {
    const cache = await this.openCacheSafely();
    if (!cache) return;
    try {
      await cache.put(
        url,
        new Response(bytes.slice().buffer, {
          status: 200,
          headers: { "Content-Type": contentType },
        })
      );
    } catch {
      // Ignore QuotaExceededError / SecurityError to keep network path healthy.
    }
  }

  private async readCachedManifest(
    url: string,
    manifestPath: string,
    maxBytes: number,
    options?: SoundbankLoadOptions
  ): Promise<SoundbankManifestLoadResult | null> {
    const cache = await this.openCacheSafely();
    if (!cache) return null;
    let matched: Response | undefined;
    try {
      matched = await cache.match(url);
    } catch {
      return null;
    }
    if (!matched) return null;
    try {
      const text = await matched.text();
      const encodedLen = new TextEncoder().encode(text).byteLength;
      if (encodedLen > maxBytes) {
        await this.evictSafely(cache, url);
        return null;
      }
      const manifest: SoundbankManifest = parseSoundbankManifestJson(text);
      safeNotify(options?.onProgress, {
        engineId: options?.engineId,
        phase: "manifest",
        assetPath: manifestPath,
        loadedBytes: encodedLen,
        totalBytes: encodedLen,
        fraction: 1,
        fromCache: true,
      });
      return { ok: true, manifest, url, fromCache: true };
    } catch {
      await this.evictSafely(cache, url);
      return null;
    }
  }

  private async readCachedAsset(
    url: string,
    assetPath: string,
    maxBytes: number,
    options?: SoundbankLoadOptions
  ): Promise<SoundbankAssetLoadResult | null> {
    const cache = await this.openCacheSafely();
    if (!cache) return null;
    let matched: Response | undefined;
    try {
      matched = await cache.match(url);
    } catch {
      return null;
    }
    if (!matched) return null;
    try {
      const buf = await matched.arrayBuffer();
      if (buf.byteLength > maxBytes) {
        await this.evictSafely(cache, url);
        return null;
      }
      const copy = new Uint8Array(buf).slice().buffer;
      safeNotify(options?.onProgress, {
        engineId: options?.engineId,
        phase: "asset",
        assetPath,
        loadedBytes: buf.byteLength,
        totalBytes: buf.byteLength,
        fraction: 1,
        fromCache: true,
      });
      return { ok: true, buffer: copy, url, bytes: buf.byteLength, fromCache: true };
    } catch {
      await this.evictSafely(cache, url);
      return null;
    }
  }

  private joinOrStartTransfer<T extends { readonly ok: boolean }>(
    map: Map<string, InFlightEntry<T>>,
    url: string,
    options: SoundbankLoadOptions | undefined,
    startFn: (entry: InFlightEntry<T>) => Promise<void>
  ): Promise<T> {
    const existing = options?.bypassCache ? undefined : map.get(url);
    const entry: InFlightEntry<T> = existing ?? {
      controller: new AbortController(),
      waiters: new Set<Waiter<T>>(),
    };
    const isOwner = existing === undefined;
    if (isOwner && !options?.bypassCache) {
      map.set(url, entry);
    }

    return new Promise<T>((resolve) => {
      const waiter: Waiter<T> = {
        resolve,
        onProgress: options?.onProgress,
        engineId: options?.engineId,
        timer: null,
        cleanupAbort: null,
      };
      entry.waiters.add(waiter);

      const cancelWaiter = (reason: "timeout" | "aborted", detail: string) => {
        if (!entry.waiters.has(waiter)) return;
        detachWaiter(entry.waiters, waiter);
        waiter.resolve({ ok: false, reason, detail } as unknown as T);
        if (entry.waiters.size === 0) {
          entry.controller.abort();
        }
      };

      const rawTimeout = options?.timeoutMs;
      const timeoutMs =
        rawTimeout !== undefined && Number.isFinite(rawTimeout) && rawTimeout > 0
          ? Math.max(1, Math.min(300_000, Math.round(rawTimeout)))
          : this.timeoutMs;
      waiter.timer = setTimeout(() => {
        cancelWaiter("timeout", `Soundbank request timed out after ${timeoutMs}ms`);
      }, timeoutMs);

      const signal = options?.signal;
      if (signal) {
        const onAbort = () => cancelWaiter("aborted", "Soundbank request aborted by caller");
        signal.addEventListener("abort", onAbort, { once: true });
        waiter.cleanupAbort = () => signal.removeEventListener("abort", onAbort);
      }

      if (isOwner) {
        void startFn(entry).finally(() => {
          if (map.get(url) === entry) map.delete(url);
        });
      }
    });
  }

  private async runManifestFetch(
    url: string,
    manifestPath: string,
    maxBytes: number,
    options: SoundbankLoadOptions | undefined,
    entry: InFlightEntry<SoundbankManifestLoadResult>
  ): Promise<void> {
    const outcome = await this.fetchValidatedBytes(
      url,
      "manifest",
      manifestPath,
      maxBytes,
      options?.expectedBytes,
      "application/json",
      entry
    );
    if (!outcome.ok) {
      this.resolveAllWaiters(entry.waiters, () => outcome);
      return;
    }

    let manifest: SoundbankManifest;
    try {
      const text = new TextDecoder().decode(outcome.bytes);
      manifest = parseSoundbankManifestJson(text);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Invalid soundbank manifest";
      this.resolveAllWaiters(entry.waiters, () => ({
        ok: false as const,
        reason: "invalid-manifest" as const,
        detail,
      }));
      return;
    }

    await this.putCacheSafely(url, outcome.bytes, outcome.contentType);
    this.resolveAllWaiters(entry.waiters, () => ({
      ok: true as const,
      manifest,
      url,
      fromCache: false,
    }));
  }

  private async runAssetFetch(
    url: string,
    assetPath: string,
    maxBytes: number,
    options: SoundbankLoadOptions | undefined,
    entry: InFlightEntry<SoundbankAssetLoadResult>
  ): Promise<void> {
    const outcome = await this.fetchValidatedBytes(
      url,
      "asset",
      assetPath,
      maxBytes,
      options?.expectedBytes,
      "application/octet-stream",
      entry
    );
    if (!outcome.ok) {
      this.resolveAllWaiters(entry.waiters, () => outcome);
      return;
    }

    await this.putCacheSafely(url, outcome.bytes, outcome.contentType);
    this.resolveAllWaiters(entry.waiters, () => ({
      ok: true as const,
      buffer: outcome.bytes.slice().buffer,
      url,
      bytes: outcome.bytes.byteLength,
      fromCache: false,
    }));
  }

  private async fetchValidatedBytes<T>(
    url: string,
    phase: "manifest" | "asset",
    assetPath: string,
    maxBytes: number,
    expectedBytes: number | undefined,
    defaultContentType: string,
    entry: InFlightEntry<T>
  ): Promise<ByteFetchOutcome> {
    const fetchFn =
      this.fetchFn ?? (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : undefined);
    if (!fetchFn) {
      return { ok: false, reason: "offline", detail: "Fetch API unavailable" };
    }

    let response: Response;
    try {
      response = await fetchFn(url, { signal: entry.controller.signal });
    } catch (err) {
      if (this.disposed) return { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };
      if (isAbortError(err) || entry.controller.signal.aborted) {
        return { ok: false, reason: "aborted", detail: "Soundbank fetch aborted" };
      }
      return {
        ok: false,
        reason: "offline",
        detail: err instanceof Error ? err.message : "Network fetch failed",
      };
    }

    if (
      response.type === "opaque" ||
      response.type === "opaqueredirect" ||
      response.redirected === true ||
      response.status !== 200
    ) {
      return {
        ok: false,
        reason: "http-error",
        status: response.status,
        detail: `Rejected soundbank response (status=${response.status}, type=${response.type})`,
      };
    }

    const contentLength = parseUncompressedContentLength(response.headers);
    const totalBytes = contentLength ?? positiveInt(expectedBytes);
    if (contentLength !== null && contentLength > maxBytes) {
      entry.controller.abort();
      return {
        ok: false,
        reason: "size-limit-exceeded",
        detail: `Content-Length (${contentLength}) exceeds limit (${maxBytes})`,
      };
    }

    const readOutcome = await this.readResponseBytes(
      response,
      phase,
      assetPath,
      totalBytes,
      maxBytes,
      entry
    );
    if (!readOutcome.ok) return readOutcome;

    if (contentLength !== null && readOutcome.bytes.byteLength !== contentLength) {
      return {
        ok: false,
        reason: "http-error",
        detail: `Truncated response body (${readOutcome.bytes.byteLength}/${contentLength})`,
      };
    }

    const contentType = response.headers.get("content-type") || defaultContentType;
    return { ok: true, bytes: readOutcome.bytes, contentType };
  }

  private async readResponseBytes<T>(
    response: Response,
    phase: "manifest" | "asset",
    assetPath: string,
    totalBytes: number | null,
    maxBytes: number,
    entry: InFlightEntry<T>
  ): Promise<{ readonly ok: true; readonly bytes: Uint8Array } | SoundbankLoadFailure> {
    if (response.body && typeof response.body.getReader === "function") {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let loadedBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          loadedBytes += value.byteLength;
          if (loadedBytes > maxBytes) {
            try {
              await reader.cancel();
            } catch {
              // Ignore cancel errors.
            }
            entry.controller.abort();
            return {
              ok: false,
              reason: "size-limit-exceeded",
              detail: `Stream exceeded maxBytes (${maxBytes})`,
            };
          }
          chunks.push(value);
          const fraction = totalBytes !== null ? Math.min(1, loadedBytes / totalBytes) : null;
          this.broadcastProgress(entry.waiters, phase, assetPath, loadedBytes, totalBytes, fraction);
        }
        return { ok: true, bytes: concatChunks(chunks, loadedBytes) };
      } catch (err) {
        if (this.disposed) return { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };
        if (isAbortError(err) || entry.controller.signal.aborted) {
          return { ok: false, reason: "aborted", detail: "Soundbank stream aborted" };
        }
        return {
          ok: false,
          reason: "offline",
          detail: err instanceof Error ? err.message : "Soundbank stream failed",
        };
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // Ignore lock release errors.
        }
      }
    }

    try {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > maxBytes) {
        return {
          ok: false,
          reason: "size-limit-exceeded",
          detail: `Response body (${bytes.byteLength}) exceeds maxBytes (${maxBytes})`,
        };
      }
      const resolvedTotal = totalBytes ?? bytes.byteLength;
      this.broadcastProgress(entry.waiters, phase, assetPath, bytes.byteLength, resolvedTotal, 1);
      return { ok: true, bytes };
    } catch (err) {
      if (this.disposed) return { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };
      if (isAbortError(err) || entry.controller.signal.aborted) {
        return { ok: false, reason: "aborted", detail: "Soundbank read aborted" };
      }
      return {
        ok: false,
        reason: "offline",
        detail: err instanceof Error ? err.message : "Soundbank read failed",
      };
    }
  }

  private broadcastProgress<T>(
    waiters: Set<Waiter<T>>,
    phase: "manifest" | "asset",
    assetPath: string,
    loadedBytes: number,
    totalBytes: number | null,
    fraction: number | null
  ): void {
    for (const waiter of Array.from(waiters)) {
      safeNotify(waiter.onProgress, {
        engineId: waiter.engineId,
        phase,
        assetPath,
        loadedBytes,
        totalBytes,
        fraction,
        fromCache: false,
      });
    }
  }

  private resolveAllWaiters<T>(waiters: Set<Waiter<T>>, makeResult: () => T): void {
    for (const waiter of Array.from(waiters)) {
      detachWaiter(waiters, waiter);
      waiter.resolve(makeResult());
    }
  }

  private abortAndClearMap<T>(map: Map<string, InFlightEntry<T>>, failure: SoundbankLoadFailure): void {
    for (const entry of Array.from(map.values())) {
      entry.controller.abort();
      this.resolveAllWaiters(entry.waiters, () => failure as unknown as T);
    }
    map.clear();
  }
}
