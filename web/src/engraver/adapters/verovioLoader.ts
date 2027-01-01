import { EngraverError } from "../core/errors";
import type { VerovioRuntimeLoaderPort, VerovioToolkitPort } from "../core/ports";
import { type RawVerovioToolkit, VerovioWasmToolkitAdapter } from "./verovioToolkitAdapter";

declare const __JIWA_VEROVIO_HASH__: string | undefined;

const VEROVIO_CACHE_NAME = "jiwa-immutable-assets-v1";

export interface VerovioLoaderConfig {
  readonly assetBaseUrl?: string;
  readonly verovioHash?: string;
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
  readonly importModule?: (url: string) => Promise<unknown>;
}

type VerovioModuleFactory = (moduleArg?: { wasmBinary?: Uint8Array | ArrayBuffer }) => Promise<unknown>;
type VerovioToolkitCtor = new (verovioModule: unknown) => RawVerovioToolkit;

export function resolveVerovioAssetUrl(
  relativePath: string,
  assetBaseUrl?: string,
  versionHash?: string,
): string {
  const envBase = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  const rawBase = assetBaseUrl ?? envBase ?? "/";
  const originBase =
    typeof globalThis.location?.href === "string" ? globalThis.location.href : "http://127.0.0.1/";
  const url = new URL(relativePath, new URL(rawBase, originBase));
  const trimmed = versionHash?.trim() ?? "";
  if (trimmed && trimmed !== "dev") {
    url.searchParams.set("v", trimmed);
  }
  return url.href;
}

function defaultVerovioHash(): string | undefined {
  return typeof __JIWA_VEROVIO_HASH__ === "string" ? __JIWA_VEROVIO_HASH__ : undefined;
}

// Self-contained Cache API helper keeps web/src/engraver free of core-client imports (docs/ontology.cue).
async function fetchCachedVerovioWasm(
  url: string,
  versionHash: string | undefined,
  fetchImpl: typeof fetch,
  cachesImpl: CacheStorage | null,
): Promise<Response> {
  const trimmed = versionHash?.trim() ?? "";
  if (!trimmed || trimmed === "dev" || !cachesImpl) {
    return fetchImpl(url, { credentials: "same-origin" });
  }
  const target = new URL(url);
  let cache: Cache | null = null;
  try {
    cache = await cachesImpl.open(VEROVIO_CACHE_NAME);
    const hit = await cache.match(target.href);
    if (hit) return hit;
  } catch {
    return fetchImpl(url, { credentials: "same-origin" });
  }
  const response = await fetchImpl(url, { credentials: "same-origin" });
  if (!response.ok || response.status !== 200 || response.type === "opaque" || response.type === "opaqueredirect") {
    return response;
  }
  const clone = response.clone();
  void cache.put(target.href, clone).then(async () => {
    const keys = await cache!.keys();
    await Promise.all(
      keys
        .filter((entry) => {
          const parsed = new URL(entry.url);
          return parsed.origin === target.origin && parsed.pathname === target.pathname && parsed.href !== target.href;
        })
        .map((entry) => cache!.delete(entry.url)),
    );
  }).catch(() => {});
  return response;
}

/** Loads local non-Humdrum Verovio WASM assets strictly from the local origin (0 CDN requests). */
export class VerovioWasmLoader implements VerovioRuntimeLoaderPort {
  private readonly assetBaseUrl?: string;
  private readonly verovioHash?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly cachesImpl: CacheStorage | null;
  private readonly importModule: (url: string) => Promise<unknown>;

  constructor(config?: VerovioLoaderConfig) {
    this.assetBaseUrl = config?.assetBaseUrl;
    this.verovioHash = config?.verovioHash ?? defaultVerovioHash();
    this.fetchImpl = config?.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.cachesImpl =
      config?.cachesImpl !== undefined
        ? config.cachesImpl
        : typeof globalThis.caches !== "undefined"
          ? globalThis.caches
          : null;
    this.importModule = config?.importModule ?? ((url) => import(/* @vite-ignore */ url));
  }

  async loadToolkit(): Promise<VerovioToolkitPort> {
    try {
      const wasmJsUrl = resolveVerovioAssetUrl("vendor/verovio/verovio-wasm.js", this.assetBaseUrl, this.verovioHash);
      const toolkitJsUrl = resolveVerovioAssetUrl("vendor/verovio/verovio-toolkit.mjs", this.assetBaseUrl, this.verovioHash);
      const wasmBinaryUrl = resolveVerovioAssetUrl("vendor/verovio/verovio-wasm.wasm", this.assetBaseUrl, this.verovioHash);

      const wasmResponse = await fetchCachedVerovioWasm(
        wasmBinaryUrl,
        this.verovioHash,
        this.fetchImpl,
        this.cachesImpl,
      );
      if (!wasmResponse.ok) {
        throw new Error(`HTTP ${wasmResponse.status} fetching ${wasmBinaryUrl}`);
      }
      const wasmBinary = await wasmResponse.arrayBuffer();

      const [wasmMod, toolkitMod] = await Promise.all([
        this.importModule(wasmJsUrl) as Promise<{ default: VerovioModuleFactory }>,
        this.importModule(toolkitJsUrl) as Promise<{ VerovioToolkit: VerovioToolkitCtor }>,
      ]);

      const verovioModule = await wasmMod.default({ wasmBinary });
      const rawToolkit = new toolkitMod.VerovioToolkit(verovioModule);
      return new VerovioWasmToolkitAdapter(rawToolkit);
    } catch (err) {
      throw new EngraverError("ErrVerovioInit", "Failed to load local Verovio WASM runtime", {
        cause: err instanceof Error ? err.message : String(err),
      });
    }
  }

  destroyToolkit(toolkit: VerovioToolkitPort): void {
    if (toolkit instanceof VerovioWasmToolkitAdapter) {
      toolkit.destroy();
    }
  }
}
