import { CacheableResponsePolicy, fetchImmutableCachedAsset } from "./assetCache";
import type { WasmCallArg, WasmCommandBridge, WasmMethod, WasmRuntimeConfig, WasmRuntimeLoader } from "./types";

declare const __JIWA_WASM_HASH__: string | undefined;
declare const __JIWA_WASM_EXEC_HASH__: string | undefined;

export function appendVersionQuery(url: string, hash: string | undefined): string {
  if (!hash || hash === "dev") {
    return url;
  }
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}v=${encodeURIComponent(hash)}`;
}

function defaultWasmUrl(): string {
  return typeof __JIWA_WASM_HASH__ === "string" && __JIWA_WASM_HASH__ !== "dev"
    ? `./jiwa-core.wasm?v=${__JIWA_WASM_HASH__}`
    : "./jiwa-core.wasm";
}

function defaultWasmExecUrl(): string {
  const hash = typeof __JIWA_WASM_EXEC_HASH__ === "string" ? __JIWA_WASM_EXEC_HASH__ : undefined;
  return appendVersionQuery("./wasm_exec.js", hash);
}

export interface GoRuntimeTimers {
  readonly exited?: boolean;
  readonly _scheduledTimeouts?: Map<number, ReturnType<typeof setTimeout>>;
}

// Clear timers leaked by Go's wasm_exec.js after runtime.wasmExit sets exited=true;
// otherwise pending scheduleTimeoutEvent callbacks throw "Go program has already exited".
export function clearGoRuntimeTimeouts(go: GoRuntimeTimers): void {
  const timeouts = go._scheduledTimeouts;
  if (!timeouts) return;
  for (const timer of timeouts.values()) {
    clearTimeout(timer);
  }
  timeouts.clear();
}

interface GoRuntimeInstance extends GoRuntimeTimers {
  importObject: WebAssembly.Imports;
  run(instance: WebAssembly.Instance): Promise<void>;
}

interface GoConstructor {
  new (): GoRuntimeInstance;
}

type RawGlobalBridge = Record<WasmMethod, (arg?: WasmCallArg) => string>;

function getGlobalScope(): Record<string, unknown> {
  return globalThis as unknown as Record<string, unknown>;
}

class GlobalWasmCommandBridge implements WasmCommandBridge {
  private disposed = false;

  public isReady(): boolean {
    if (this.disposed) return false;
    return Boolean(getGlobalScope()["__jiwaCore"]);
  }

  public call(method: WasmMethod, arg?: WasmCallArg): string {
    if (this.disposed) {
      throw new Error("WasmCommandBridge has been disposed");
    }
    const raw = getGlobalScope()["__jiwaCore"] as RawGlobalBridge | undefined;
    if (!raw || typeof raw[method] !== "function") {
      throw new Error(`__jiwaCore.${method} is unavailable`);
    }
    return raw[method](arg);
  }

  public release(): void {
    if (this.disposed) return;
    const raw = getGlobalScope()["__jiwaCore"] as RawGlobalBridge | undefined;
    if (raw && typeof raw.dispose === "function") {
      raw.dispose();
    }
    this.disposed = true;
  }
}

export interface BrowserWasmLoaderConfig extends WasmRuntimeConfig {
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
  readonly baseUrl?: string;
}

export class BrowserWasmLoader implements WasmRuntimeLoader {
  private readonly wasmUrl: string;
  private readonly wasmExecUrl: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly cachesImpl?: CacheStorage | null;
  private readonly baseUrl?: string;
  private readonly responsePolicy = new CacheableResponsePolicy();
  private bridge: WasmCommandBridge | null = null;
  private activeGo: GoRuntimeTimers | null = null;
  private loadPromise: Promise<WasmCommandBridge> | null = null;

  public constructor(config: BrowserWasmLoaderConfig = {}) {
    this.wasmUrl = config.wasmUrl ?? defaultWasmUrl();
    this.wasmExecUrl = config.wasmExecUrl ?? defaultWasmExecUrl();
    this.fetchImpl = config.fetchImpl;
    this.cachesImpl = config.cachesImpl;
    this.baseUrl = config.baseUrl;
  }

  public async load(): Promise<WasmCommandBridge> {
    if (this.bridge?.isReady()) {
      return this.bridge;
    }
    if (!this.loadPromise) {
      this.loadPromise = this.bootRuntime().finally(() => {
        this.loadPromise = null;
      });
    }
    return this.loadPromise;
  }

  public dispose(): void {
    if (this.bridge) {
      this.bridge.release();
      this.bridge = null;
    }
    if (this.activeGo?.exited) {
      clearGoRuntimeTimeouts(this.activeGo);
      this.activeGo = null;
    }
  }

  private async bootRuntime(): Promise<WasmCommandBridge> {
    await this.ensureWasmExecLoaded();
    const GoCtor = getGlobalScope()["Go"] as GoConstructor | undefined;
    if (!GoCtor) {
      throw new Error("Go WASM runtime (wasm_exec.js) did not register globalThis.Go");
    }

    const go = new GoCtor();
    this.activeGo = go;
    const response = await fetchImmutableCachedAsset(this.wasmUrl, {
      fetchImpl: this.fetchImpl,
      cachesImpl: this.cachesImpl,
      baseUrl: this.baseUrl,
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch ${this.wasmUrl}: HTTP ${response.status}`);
    }

    const instantiated = await this.instantiateWasm(response, go.importObject);

    void go.run(instantiated.instance).finally(() => {
      clearGoRuntimeTimeouts(go);
      if (this.activeGo === go) {
        this.activeGo = null;
      }
    });
    await this.awaitGlobalBridgeReady();

    const bridge = new GlobalWasmCommandBridge();
    this.bridge = bridge;
    return bridge;
  }

  private async instantiateWasm(
    response: Response,
    importObject: WebAssembly.Imports,
  ): Promise<WebAssembly.WebAssemblyInstantiatedSource> {
    if (
      typeof WebAssembly.instantiateStreaming === "function" &&
      this.responsePolicy.supportsStreamingWasm(response)
    ) {
      try {
        return await WebAssembly.instantiateStreaming(response.clone(), importObject);
      } catch {
        // Fall back to buffered instantiation below when streaming fails.
      }
    }
    const bytes = await response.arrayBuffer();
    return WebAssembly.instantiate(bytes, importObject);
  }

  private async ensureWasmExecLoaded(): Promise<void> {
    if (typeof getGlobalScope()["Go"] === "function") {
      return;
    }
    if (typeof document === "undefined") {
      throw new Error("Cannot load wasm_exec.js outside browser DOM without preloaded globalThis.Go");
    }
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = this.wasmExecUrl;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to load ${this.wasmExecUrl}`));
      document.head.appendChild(script);
    });
  }

  private async awaitGlobalBridgeReady(): Promise<void> {
    const deadline = Date.now() + 5000;
    while (!getGlobalScope()["__jiwaCore"]) {
      if (Date.now() > deadline) {
        throw new Error("Timed out waiting for globalThis.__jiwaCore registration");
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 1));
    }
  }
}
