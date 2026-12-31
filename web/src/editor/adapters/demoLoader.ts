declare const __JIWA_DEMO_HASH__: string | undefined;

export const DEFAULT_DEMO_ASSET_PATH = "./demos/ode-to-joy.jiwa.json";

export interface DemoLoaderPort {
  load(): Promise<string>;
  peekCached?(): string | null;
}

export interface DemoLoaderConfig {
  readonly url?: string;
  readonly hash?: string;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Pure immutable value object encapsulating subpath-safe, cache-busted demo URL resolution.
 */
export class DemoAssetUrl {
  private readonly basePath: string;
  private readonly hash: string | undefined;

  private constructor(basePath: string, hash: string | undefined) {
    this.basePath = basePath;
    this.hash = hash;
  }

  public static from(basePath: string = DEFAULT_DEMO_ASSET_PATH, hash?: string): DemoAssetUrl {
    const cleanBase = basePath.trim() || DEFAULT_DEMO_ASSET_PATH;
    const normalizedHash = hash?.trim();
    const validHash = normalizedHash && normalizedHash !== "dev" ? normalizedHash : undefined;
    return new DemoAssetUrl(cleanBase, validHash);
  }

  public isCacheBusted(): boolean {
    return this.hash !== undefined;
  }

  public toUrl(): string {
    if (!this.hash) return this.basePath;
    const sep = this.basePath.includes("?") ? "&" : "?";
    return `${this.basePath}${sep}v=${encodeURIComponent(this.hash)}`;
  }
}

export function resolveDemoAssetUrl(basePath?: string, hash?: string): string {
  const effectiveHash =
    arguments.length >= 2
      ? hash
      : typeof __JIWA_DEMO_HASH__ === "string"
        ? __JIWA_DEMO_HASH__
        : undefined;
  return DemoAssetUrl.from(basePath, effectiveHash).toUrl();
}

/**
 * Single-flight caching adapter for same-origin static demo JSON with unpoisoned error retry.
 */
export class CachedDemoLoader implements DemoLoaderPort {
  private readonly url: string;
  private readonly fetchImpl?: typeof fetch;
  private cachedJson: string | null = null;
  private inFlight: Promise<string> | null = null;

  public constructor(config: DemoLoaderConfig = {}) {
    this.url =
      "hash" in config
        ? resolveDemoAssetUrl(config.url, config.hash)
        : resolveDemoAssetUrl(config.url);
    this.fetchImpl = config.fetchImpl;
  }

  public peekCached(): string | null {
    return this.cachedJson;
  }

  public load(): Promise<string> {
    if (this.cachedJson !== null) {
      return Promise.resolve(this.cachedJson);
    }
    if (this.inFlight !== null) {
      return this.inFlight;
    }
    const fetchFn = this.fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== "function") {
      return Promise.reject(new Error("Fetch API is unavailable for loading the demo score."));
    }
    this.inFlight = this.fetchAndCache(fetchFn).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async fetchAndCache(fetchFn: typeof fetch): Promise<string> {
    const res = await fetchFn(this.url);
    if (!res.ok) {
      throw new Error(`Failed to load demo score (HTTP ${res.status}).`);
    }
    const text = await res.text();
    if (text.trim().length === 0) {
      throw new Error("Demo score payload was empty.");
    }
    this.cachedJson = text;
    return text;
  }
}

export function createDemoLoader(config?: DemoLoaderConfig): DemoLoaderPort {
  return new CachedDemoLoader(config);
}
