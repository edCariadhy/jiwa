import {
  DEFAULT_SOUNDBANK_BASE_URL,
  MAX_MANIFEST_JSON_BYTES,
  MAX_SINGLE_ASSET_BYTES,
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
const DISPOSED_ERR: SoundbankLoadFailure = { ok: false, reason: "disposed", detail: "Soundbank loader disposed" };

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

type ByteResult = { readonly ok: true; readonly bytes: Uint8Array; readonly contentType: string } | SoundbankLoadFailure;

interface LoadSpec<T> {
  readonly phase: "manifest" | "asset";
  readonly path: string;
  readonly defaultMaxBytes: number;
  readonly defaultContentType: string;
  readonly map: Map<string, InFlightEntry<T>>;
  readonly options?: SoundbankLoadOptions;
  readonly fromCache: (res: Response, url: string, maxBytes: number) => Promise<T | null>;
  readonly toResult: (bytes: Uint8Array, url: string) => T;
}

const positiveInt = (raw: number | undefined): number | null =>
  typeof raw === "number" && Number.isInteger(raw) && raw > 0 ? raw : null;

const clampTimeout = (raw: number | undefined, fallback: number): number =>
  raw !== undefined && Number.isFinite(raw) && raw > 0
    ? Math.max(1, Math.min(300_000, Math.round(raw)))
    : fallback;

const isAbortError = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "name" in err && (err as { name?: unknown }).name === "AbortError";

function readGlobalCachesSafely(): CacheStorage | undefined {
  try {
    return typeof globalThis.caches !== "undefined" ? globalThis.caches : undefined;
  } catch {
    return undefined;
  }
}

function parseUncompressedLength(headers: Headers): number | null {
  const enc = headers.get("content-encoding");
  if (enc !== null && enc.trim().toLowerCase() !== "identity") return null;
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

function safeNotify(cb: ((event: SoundbankProgressEvent) => void) | undefined, ev: SoundbankProgressEvent): void {
  if (!cb) return;
  try {
    cb(ev);
  } catch {
    // Isolate throwing progress listeners.
  }
}

function detachWaiter<T>(waiters: Set<Waiter<T>>, waiter: Waiter<T>): void {
  if (waiter.timer !== null) {
    clearTimeout(waiter.timer);
    waiter.timer = null;
  }
  waiter.cleanupAbort?.();
  waiter.cleanupAbort = null;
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
  private readonly bypassEntries = new Set<InFlightEntry<unknown>>();
  private disposed = false;

  constructor(options?: LazySoundbankLoaderOptions) {
    this.rawBaseUrl = options?.baseUrl ?? DEFAULT_SOUNDBANK_BASE_URL;
    this.timeoutMs = clampTimeout(options?.timeoutMs, DEFAULT_FETCH_TIMEOUT_MS);
    this.maxManifestBytes = positiveInt(options?.maxManifestBytes) ?? MAX_MANIFEST_JSON_BYTES;
    this.maxAssetBytes = positiveInt(options?.maxAssetBytes) ?? MAX_SINGLE_ASSET_BYTES;
    this.cacheName = options?.cacheName ?? DEFAULT_SOUNDBANK_CACHE_NAME;
    this.fetchFn = options?.fetchFn;
    this.cacheStorage = options?.cacheStorage;
  }

  loadManifest(manifestPath: string, options?: SoundbankLoadOptions): Promise<SoundbankManifestLoadResult> {
    return this.executeLoad<SoundbankManifestLoadResult>({
      phase: "manifest",
      path: manifestPath,
      defaultMaxBytes: this.maxManifestBytes,
      defaultContentType: "application/json",
      map: this.inFlightManifests,
      options,
      fromCache: (res, url, maxBytes) => this.decodeCachedManifest(res, url, manifestPath, maxBytes, options),
      toResult: (bytes, url) => this.parseManifestResult(bytes, url),
    });
  }

  loadAsset(assetPath: string, options?: SoundbankLoadOptions): Promise<SoundbankAssetLoadResult> {
    return this.executeLoad<SoundbankAssetLoadResult>({
      phase: "asset",
      path: assetPath,
      defaultMaxBytes: this.maxAssetBytes,
      defaultContentType: "application/octet-stream",
      map: this.inFlightAssets,
      options,
      fromCache: (res, url, maxBytes) => this.decodeCachedAsset(res, url, assetPath, maxBytes, options),
      toResult: (bytes, url) => ({
        ok: true as const,
        buffer: bytes.slice().buffer,
        url,
        bytes: bytes.byteLength,
        fromCache: false,
      }),
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abortEntries(this.inFlightManifests.values());
    this.inFlightManifests.clear();
    this.abortEntries(this.inFlightAssets.values());
    this.inFlightAssets.clear();
    this.abortEntries(this.bypassEntries.values());
    this.bypassEntries.clear();
  }

  private async executeLoad<T extends { readonly ok: boolean }>(spec: LoadSpec<T>): Promise<T> {
    const pre = this.preflight(spec.path, spec.options);
    if (!pre.ok) return pre as unknown as T;
    const maxBytes = positiveInt(spec.options?.maxBytes) ?? spec.defaultMaxBytes;
    const bypass = Boolean(spec.options?.bypassCache);
    if (!bypass) {
      const cached = await this.readCacheEntry(pre.value, maxBytes, spec.fromCache);
      if (cached !== null) return cached;
      if (this.disposed) return DISPOSED_ERR as unknown as T;
      if (spec.options?.signal?.aborted) {
        return { ok: false, reason: "aborted", detail: "Request aborted before fetch" } as unknown as T;
      }
    }
    const result = await this.joinOrStartTransfer(spec, pre.value, maxBytes);
    if (!bypass || spec.phase !== "manifest" || result.ok) return result;
    const reason = (result as unknown as SoundbankLoadFailure).reason;
    if ((reason !== "offline" && reason !== "timeout") || this.disposed || spec.options?.signal?.aborted) return result;
    return (await this.readCacheEntry(pre.value, maxBytes, spec.fromCache)) ?? result;
  }

  private preflight(
    assetPath: string,
    options?: SoundbankLoadOptions
  ): { readonly ok: true; readonly value: string } | SoundbankLoadFailure {
    if (this.disposed) return DISPOSED_ERR;
    try {
      const value = resolveSoundbankAssetUrl(this.rawBaseUrl, assetPath, options?.versionToken);
      if (options?.signal?.aborted) return { ok: false, reason: "aborted", detail: "Request aborted before start" };
      return { ok: true, value };
    } catch (err) {
      return { ok: false, reason: "invalid-url", detail: err instanceof Error ? err.message : "Invalid URL" };
    }
  }

  private async openCacheSafely(): Promise<Cache | null> {
    try {
      const storage = this.cacheStorage ?? readGlobalCachesSafely();
      return storage && typeof storage.open === "function" ? await storage.open(this.cacheName) : null;
    } catch {
      return null;
    }
  }

  private async evictSafely(cache: Cache, url: string): Promise<void> {
    try { await cache.delete(url); } catch { /* fault-isolated */ }
  }

  private async readCacheEntry<T>(
    url: string,
    maxBytes: number,
    decode: (res: Response, url: string, maxBytes: number) => Promise<T | null>
  ): Promise<T | null> {
    const cache = await this.openCacheSafely();
    if (!cache) return null;
    let matched: Response | undefined;
    try { matched = await cache.match(url); } catch { return null; }
    if (!matched) return null;
    try {
      const result = await decode(matched, url, maxBytes);
      if (result === null) await this.evictSafely(cache, url);
      return result;
    } catch {
      await this.evictSafely(cache, url);
      return null;
    }
  }

  private async decodeCachedManifest(
    matched: Response,
    url: string,
    manifestPath: string,
    maxBytes: number,
    options?: SoundbankLoadOptions
  ): Promise<SoundbankManifestLoadResult | null> {
    const text = await matched.text();
    const len = new TextEncoder().encode(text).byteLength;
    if (len > maxBytes) return null;
    const manifest = parseSoundbankManifestJson(text);
    this.notifyCacheHit(options, "manifest", manifestPath, len);
    return { ok: true, manifest, url, fromCache: true };
  }

  private async decodeCachedAsset(
    matched: Response,
    url: string,
    assetPath: string,
    maxBytes: number,
    options?: SoundbankLoadOptions
  ): Promise<SoundbankAssetLoadResult | null> {
    const buf = await matched.arrayBuffer();
    if (buf.byteLength > maxBytes) return null;
    this.notifyCacheHit(options, "asset", assetPath, buf.byteLength);
    return { ok: true, buffer: new Uint8Array(buf).slice().buffer, url, bytes: buf.byteLength, fromCache: true };
  }

  private notifyCacheHit(
    options: SoundbankLoadOptions | undefined,
    phase: "manifest" | "asset",
    assetPath: string,
    bytes: number
  ): void {
    safeNotify(options?.onProgress, {
      engineId: options?.engineId,
      phase,
      assetPath,
      loadedBytes: bytes,
      totalBytes: bytes,
      fraction: 1,
      fromCache: true,
    });
  }

  private parseManifestResult(bytes: Uint8Array, url: string): SoundbankManifestLoadResult {
    try {
      return { ok: true as const, manifest: parseSoundbankManifestJson(new TextDecoder().decode(bytes)), url, fromCache: false };
    } catch (err) {
      return { ok: false as const, reason: "invalid-manifest" as const, detail: err instanceof Error ? err.message : "Invalid manifest" };
    }
  }

  private async putCacheSafely(url: string, bytes: Uint8Array, contentType: string): Promise<void> {
    const cache = await this.openCacheSafely();
    if (!cache) return;
    try {
      await cache.put(url, new Response(bytes.slice().buffer, { status: 200, headers: { "Content-Type": contentType } }));
    } catch { /* ignore QuotaExceededError / SecurityError */ }
  }

  private joinOrStartTransfer<T extends { readonly ok: boolean }>(spec: LoadSpec<T>, url: string, maxBytes: number): Promise<T> {
    const bypass = Boolean(spec.options?.bypassCache);
    const existing = bypass ? undefined : spec.map.get(url);
    const entry: InFlightEntry<T> = existing ?? { controller: new AbortController(), waiters: new Set<Waiter<T>>() };
    const isOwner = existing === undefined;
    if (isOwner) {
      if (bypass) this.bypassEntries.add(entry as InFlightEntry<unknown>);
      else spec.map.set(url, entry);
    }
    return new Promise<T>((resolve) => {
      this.attachWaiter(entry, spec.options, resolve);
      if (!isOwner) return;
      void this.runTransfer(spec, url, maxBytes, entry).finally(() => {
        if (bypass) this.bypassEntries.delete(entry as InFlightEntry<unknown>);
        else if (spec.map.get(url) === entry) spec.map.delete(url);
      });
    });
  }

  private attachWaiter<T>(
    entry: InFlightEntry<T>,
    options: SoundbankLoadOptions | undefined,
    resolve: (result: T) => void
  ): void {
    const waiter: Waiter<T> = { resolve, onProgress: options?.onProgress, engineId: options?.engineId, timer: null, cleanupAbort: null };
    entry.waiters.add(waiter);
    const cancel = (reason: "timeout" | "aborted", detail: string) => {
      if (!entry.waiters.has(waiter)) return;
      detachWaiter(entry.waiters, waiter);
      waiter.resolve({ ok: false, reason, detail } as unknown as T);
      if (entry.waiters.size === 0) entry.controller.abort();
    };
    const timeoutMs = clampTimeout(options?.timeoutMs, this.timeoutMs);
    waiter.timer = setTimeout(() => cancel("timeout", `Soundbank request timed out after ${timeoutMs}ms`), timeoutMs);
    if (!options?.signal) return;
    const onAbort = () => cancel("aborted", "Soundbank request aborted by caller");
    options.signal.addEventListener("abort", onAbort, { once: true });
    waiter.cleanupAbort = () => options.signal?.removeEventListener("abort", onAbort);
  }

  private async runTransfer<T extends { readonly ok: boolean }>(
    spec: LoadSpec<T>,
    url: string,
    maxBytes: number,
    entry: InFlightEntry<T>
  ): Promise<void> {
    const outcome = await this.fetchValidatedBytes(spec, url, maxBytes, entry);
    if (!outcome.ok) return this.resolveAllWaiters(entry.waiters, () => outcome as unknown as T);
    const validated = spec.toResult(outcome.bytes, url);
    if (!validated.ok) return this.resolveAllWaiters(entry.waiters, () => validated);
    await this.putCacheSafely(url, outcome.bytes, outcome.contentType);
    this.resolveAllWaiters(entry.waiters, () => spec.toResult(outcome.bytes, url));
  }

  private async fetchValidatedBytes<T>(
    spec: LoadSpec<T>,
    url: string,
    maxBytes: number,
    entry: InFlightEntry<T>
  ): Promise<ByteResult> {
    const fetchFn = this.fetchFn ?? (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : undefined);
    if (!fetchFn) return { ok: false, reason: "offline", detail: "Fetch API unavailable" };
    let response: Response;
    try {
      const init: RequestInit = spec.options?.bypassCache
        ? { signal: entry.controller.signal, cache: "no-cache" }
        : { signal: entry.controller.signal };
      response = await fetchFn(url, init);
    } catch (err) {
      return this.mapReadError(err, entry.controller.signal, "Network fetch failed");
    }
    if (response.type === "opaque" || response.type === "opaqueredirect" || response.redirected || response.status !== 200) {
      return { ok: false, reason: "http-error", status: response.status, detail: `Rejected response (status=${response.status}, type=${response.type})` };
    }
    const contentLength = parseUncompressedLength(response.headers);
    if (contentLength !== null && contentLength > maxBytes) {
      entry.controller.abort();
      return { ok: false, reason: "size-limit-exceeded", detail: `Content-Length (${contentLength}) > ${maxBytes}` };
    }
    const total = contentLength ?? positiveInt(spec.options?.expectedBytes);
    const read = response.body && typeof response.body.getReader === "function"
      ? await this.readStreamBody(response.body.getReader(), spec.phase, spec.path, total, maxBytes, entry)
      : await this.readBufferedBody(response, spec.phase, spec.path, total, maxBytes, entry);
    if (!read.ok) return read;
    if (contentLength !== null && read.bytes.byteLength !== contentLength) {
      return { ok: false, reason: "http-error", detail: `Truncated body (${read.bytes.byteLength}/${contentLength})` };
    }
    return { ok: true, bytes: read.bytes, contentType: response.headers.get("content-type") || spec.defaultContentType };
  }

  private async readStreamBody<T>(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    phase: "manifest" | "asset",
    assetPath: string,
    total: number | null,
    maxBytes: number,
    entry: InFlightEntry<T>
  ): Promise<{ readonly ok: true; readonly bytes: Uint8Array } | SoundbankLoadFailure> {
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        loaded += value.byteLength;
        if (loaded > maxBytes) {
          try { await reader.cancel(); } catch { /* ignore */ }
          entry.controller.abort();
          return { ok: false, reason: "size-limit-exceeded", detail: `Stream exceeded maxBytes (${maxBytes})` };
        }
        chunks.push(value);
        this.broadcast(entry.waiters, phase, assetPath, loaded, total, total ? Math.min(1, loaded / total) : null);
      }
      return { ok: true, bytes: concatChunks(chunks, loaded) };
    } catch (err) {
      return this.mapReadError(err, entry.controller.signal, "Soundbank stream failed");
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
  }

  private async readBufferedBody<T>(
    response: Response,
    phase: "manifest" | "asset",
    assetPath: string,
    total: number | null,
    maxBytes: number,
    entry: InFlightEntry<T>
  ): Promise<{ readonly ok: true; readonly bytes: Uint8Array } | SoundbankLoadFailure> {
    try {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > maxBytes) return { ok: false, reason: "size-limit-exceeded", detail: `Body (${bytes.byteLength}) > ${maxBytes}` };
      this.broadcast(entry.waiters, phase, assetPath, bytes.byteLength, total ?? bytes.byteLength, 1);
      return { ok: true, bytes };
    } catch (err) {
      return this.mapReadError(err, entry.controller.signal, "Soundbank read failed");
    }
  }

  private mapReadError(err: unknown, signal: AbortSignal, fallback: string): SoundbankLoadFailure {
    if (this.disposed) return DISPOSED_ERR;
    if (isAbortError(err) || signal.aborted) return { ok: false, reason: "aborted", detail: "Soundbank transfer aborted" };
    return { ok: false, reason: "offline", detail: err instanceof Error ? err.message : fallback };
  }

  private broadcast<T>(
    waiters: Set<Waiter<T>>,
    phase: "manifest" | "asset",
    assetPath: string,
    loadedBytes: number,
    totalBytes: number | null,
    fraction: number | null
  ): void {
    for (const w of Array.from(waiters)) {
      safeNotify(w.onProgress, { engineId: w.engineId, phase, assetPath, loadedBytes, totalBytes, fraction, fromCache: false });
    }
  }

  private resolveAllWaiters<T>(waiters: Set<Waiter<T>>, makeResult: () => T): void {
    for (const w of Array.from(waiters)) {
      detachWaiter(waiters, w);
      w.resolve(makeResult());
    }
  }

  private abortEntries<T>(entries: Iterable<InFlightEntry<T>>): void {
    for (const entry of Array.from(entries)) {
      entry.controller.abort();
      this.resolveAllWaiters(entry.waiters, () => DISPOSED_ERR as unknown as T);
    }
  }
}
