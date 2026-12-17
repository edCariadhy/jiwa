import { EngraverError } from "./errors";
import type { VerovioToolkitPort } from "./ports";
import type { RenderConfig } from "./renderConfig";

export type EngraverLifecycleState =
  | "Uninitialized"
  | "Initializing"
  | "InitFailed"
  | "Ready"
  | "Rendering"
  | "Disposed";

/** Aggregate Root governing Verovio WASM initialization, config caching, rollback, and disposal. */
export class EngravingSession {
  private state: EngraverLifecycleState = "Uninitialized";
  private toolkit: VerovioToolkitPort | null = null;
  private inFlightInit: Promise<void> | null = null;
  private cachedConfig: RenderConfig | null = null;

  getState(): EngraverLifecycleState {
    return this.state;
  }

  beginInit(
    loader: () => Promise<VerovioToolkitPort>,
    onLateDispose?: (toolkit: VerovioToolkitPort) => void
  ): Promise<void> {
    if (this.state === "Disposed") {
      return Promise.reject(
        new EngraverError("ErrEngraverDisposed", "Engraver session has been disposed")
      );
    }
    if (this.state === "Ready") {
      return Promise.resolve();
    }
    if (this.state === "Initializing" && this.inFlightInit !== null) {
      return this.inFlightInit;
    }

    this.state = "Initializing";
    const promise = loader()
      .then((tk) => {
        if (this.state === "Disposed") {
          onLateDispose?.(tk);
          throw new EngraverError("ErrEngraverDisposed", "Engraver disposed during initialization");
        }
        this.markReady(tk);
      })
      .catch((err) => {
        if (this.state === "Disposed") {
          throw err instanceof EngraverError
            ? err
            : new EngraverError("ErrEngraverDisposed", "Engraver disposed during initialization");
        }
        this.markInitFailed();
        throw err instanceof EngraverError
          ? err
          : new EngraverError("ErrVerovioInit", "Failed to initialize Verovio WASM toolkit", {
              cause: err instanceof Error ? err.message : String(err),
            });
      });

    this.inFlightInit = promise;
    return promise;
  }

  markReady(toolkit: VerovioToolkitPort): void {
    if (this.state === "Disposed") {
      throw new EngraverError("ErrEngraverDisposed", "Cannot mark disposed session ready");
    }
    this.toolkit = toolkit;
    this.inFlightInit = null;
    this.cachedConfig = null;
    this.state = "Ready";
  }

  markInitFailed(): void {
    if (this.state === "Disposed") return;
    this.toolkit = null;
    this.inFlightInit = null;
    this.state = "InitFailed";
  }

  beginRender(): VerovioToolkitPort {
    if (this.state === "Disposed") {
      throw new EngraverError("ErrEngraverDisposed", "Cannot render after dispose()");
    }
    if (this.state !== "Ready" || this.toolkit === null) {
      throw new EngraverError("ErrEngraverNotReady", `Engraver is not ready (state=${this.state})`, {
        state: this.state,
      });
    }
    this.state = "Rendering";
    return this.toolkit;
  }

  shouldUpdateOptions(config: RenderConfig): boolean {
    return this.cachedConfig === null || !this.cachedConfig.equals(config);
  }

  completeRender(config: RenderConfig): void {
    if (this.state !== "Rendering") {
      throw new EngraverError("ErrEngraverNotReady", "completeRender called outside Rendering state");
    }
    this.cachedConfig = config;
    this.state = "Ready";
  }

  /** Rolls back Rendering -> Ready without clearing toolkit or poisoning cached options. */
  abortRender(): void {
    if (this.state === "Rendering") {
      this.state = "Ready";
    }
  }

  dispose(destroyToolkit?: (toolkit: VerovioToolkitPort) => void): void {
    if (this.state === "Disposed") {
      return;
    }
    const tk = this.toolkit;
    this.state = "Disposed";
    this.toolkit = null;
    this.inFlightInit = null;
    this.cachedConfig = null;
    if (tk !== null) {
      destroyToolkit?.(tk);
    }
  }
}
