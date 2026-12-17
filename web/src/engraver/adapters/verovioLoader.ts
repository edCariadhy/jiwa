import { EngraverError } from "../core/errors";
import type { VerovioRuntimeLoaderPort, VerovioToolkitPort } from "../core/ports";
import { type RawVerovioToolkit, VerovioWasmToolkitAdapter } from "./verovioToolkitAdapter";

export interface VerovioLoaderConfig {
  readonly assetBaseUrl?: string;
}

type VerovioModuleFactory = (moduleArg?: { wasmBinary?: Uint8Array | ArrayBuffer }) => Promise<unknown>;
type VerovioToolkitCtor = new (verovioModule: unknown) => RawVerovioToolkit;

function resolveAssetUrl(relativePath: string, assetBaseUrl?: string): string {
  const envBase = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  const rawBase = assetBaseUrl ?? envBase ?? "/";
  const originBase =
    typeof globalThis.location?.href === "string" ? globalThis.location.href : "http://127.0.0.1/";
  const resolvedBase = new URL(rawBase, originBase);
  return new URL(relativePath, resolvedBase).href;
}

/** Loads local non-Humdrum Verovio WASM assets strictly from the local origin (0 CDN requests). */
export class VerovioWasmLoader implements VerovioRuntimeLoaderPort {
  private readonly assetBaseUrl?: string;

  constructor(config?: VerovioLoaderConfig) {
    this.assetBaseUrl = config?.assetBaseUrl;
  }

  async loadToolkit(): Promise<VerovioToolkitPort> {
    try {
      const wasmJsUrl = resolveAssetUrl("vendor/verovio/verovio-wasm.js", this.assetBaseUrl);
      const toolkitJsUrl = resolveAssetUrl("vendor/verovio/verovio-toolkit.mjs", this.assetBaseUrl);
      const wasmBinaryUrl = resolveAssetUrl("vendor/verovio/verovio-wasm.wasm", this.assetBaseUrl);

      const wasmResponse = await fetch(wasmBinaryUrl, { credentials: "same-origin" });
      if (!wasmResponse.ok) {
        throw new Error(`HTTP ${wasmResponse.status} fetching ${wasmBinaryUrl}`);
      }
      const wasmBinary = await wasmResponse.arrayBuffer();

      const [wasmMod, toolkitMod] = await Promise.all([
        import(/* @vite-ignore */ wasmJsUrl) as Promise<{ default: VerovioModuleFactory }>,
        import(/* @vite-ignore */ toolkitJsUrl) as Promise<{ VerovioToolkit: VerovioToolkitCtor }>,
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
