export const IMMUTABLE_ASSET_CACHE_NAME = "jiwa-immutable-assets-v1";

const DEFAULT_BASE_URL = "http://127.0.0.1/";

function resolveBaseUrl(baseUrl?: string): string {
  if (baseUrl) {
    return baseUrl;
  }
  return typeof globalThis.location?.href === "string" ? globalThis.location.href : DEFAULT_BASE_URL;
}

function resolveCacheStorage(cachesImpl?: CacheStorage | null): CacheStorage | null {
  if (cachesImpl !== undefined) {
    return cachesImpl;
  }
  return typeof globalThis.caches !== "undefined" ? globalThis.caches : null;
}

export interface ImmutableAssetCacheOptions {
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
  readonly baseUrl?: string;
  readonly cacheName?: string;
  readonly requestInit?: RequestInit;
}

export interface AssetCacheFetcherPort {
  fetch(url: string): Promise<Response>;
}

/** Immutable normalized URL key for versioned runtime assets eligible for permanent caching. */
export class VersionedAssetKey {
  public readonly href: string;
  public readonly origin: string;
  public readonly pathname: string;
  public readonly version: string;

  private constructor(url: URL, version: string) {
    this.href = url.href;
    this.origin = url.origin;
    this.pathname = url.pathname;
    this.version = version;
    Object.freeze(this);
  }

  public static parse(rawUrl: string, baseUrl?: string): VersionedAssetKey | null {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl, resolveBaseUrl(baseUrl));
    } catch {
      return null;
    }
    const version = parsed.searchParams.get("v")?.trim() ?? "";
    if (!version || version === "dev") {
      return null;
    }
    return new VersionedAssetKey(parsed, version);
  }

  public isStaleVariantOf(candidateUrl: string): boolean {
    let candidate: URL;
    try {
      candidate = new URL(candidateUrl);
    } catch {
      return false;
    }
    return (
      candidate.origin === this.origin &&
      candidate.pathname === this.pathname &&
      candidate.href !== this.href
    );
  }
}

/** Pure policy guarding cache write eligibility and streaming WASM MIME safety. */
export class CacheableResponsePolicy {
  public isCacheable(response: Response): boolean {
    if (!response.ok || response.status !== 200) {
      return false;
    }
    return response.type !== "opaque" && response.type !== "opaqueredirect";
  }

  public supportsStreamingWasm(response: Response): boolean {
    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    return contentType.includes("application/wasm");
  }
}

/** Read-through Cache API coordinator with non-blocking clone writes and scoped stale pruning. */
export class ImmutableAssetCache implements AssetCacheFetcherPort {
  private readonly fetchImpl: typeof fetch;
  private readonly cachesImpl: CacheStorage | null;
  private readonly baseUrl?: string;
  private readonly cacheName: string;
  private readonly requestInit?: RequestInit;
  private readonly policy = new CacheableResponsePolicy();

  public constructor(options: ImmutableAssetCacheOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.cachesImpl = resolveCacheStorage(options.cachesImpl);
    this.baseUrl = options.baseUrl;
    this.cacheName = options.cacheName ?? IMMUTABLE_ASSET_CACHE_NAME;
    this.requestInit = options.requestInit;
  }

  public async fetch(url: string): Promise<Response> {
    const key = VersionedAssetKey.parse(url, this.baseUrl);
    if (!key || !this.cachesImpl) {
      return this.fetchImpl(url, this.requestInit);
    }

    const cache = await this.openCacheSafely();
    if (!cache) {
      return this.fetchImpl(url, this.requestInit);
    }

    const cached = await this.matchCacheSafely(cache, key.href);
    if (cached) {
      return cached;
    }

    const response = await this.fetchImpl(url, this.requestInit);
    if (this.policy.isCacheable(response)) {
      const cacheClone = response.clone();
      void this.storeAndPrune(cache, key, cacheClone);
    }
    return response;
  }

  private async openCacheSafely(): Promise<Cache | null> {
    try {
      return await this.cachesImpl!.open(this.cacheName);
    } catch {
      return null;
    }
  }

  private async matchCacheSafely(cache: Cache, href: string): Promise<Response | null> {
    try {
      return (await cache.match(href)) ?? null;
    } catch {
      return null;
    }
  }

  private async storeAndPrune(
    cache: Cache,
    key: VersionedAssetKey,
    responseClone: Response,
  ): Promise<void> {
    try {
      await cache.put(key.href, responseClone);
    } catch {
      return;
    }
    try {
      const entries = await cache.keys();
      await Promise.all(
        entries
          .filter((entry) => key.isStaleVariantOf(entry.url))
          .map((entry) => cache.delete(entry.url)),
      );
    } catch {
      // Ignore quota/security failures during best-effort stale cleanup.
    }
  }
}

export async function fetchImmutableCachedAsset(
  url: string,
  options?: ImmutableAssetCacheOptions,
): Promise<Response> {
  return new ImmutableAssetCache(options).fetch(url);
}
