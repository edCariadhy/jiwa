import type { ScoreEngraverPort } from "../domain/ports";

export type LazyNotationLensState = "idle" | "loading" | "ready" | "error" | "disposed";

export type NotationLensLoadOutcome =
  | { readonly status: "ready"; readonly engraver: ScoreEngraverPort }
  | { readonly status: "stale" }
  | { readonly status: "disposed" }
  | { readonly status: "failed"; readonly message: string };

export type NotationLensLoader = () => Promise<ScoreEngraverPort>;

/** Consumer lifecycle contract for activating, cancelling, and disposing the optional lens (3 methods). */
export interface NotationLensLifecyclePort {
  activate(): Promise<NotationLensLoadOutcome>;
  cancelPending(): void;
  dispose(): void;
}

/** Consumer read-only inspection contract for render-time engraver lookup (3 methods). */
export interface NotationLensQueryPort {
  getState(): LazyNotationLensState;
  getReady(): ScoreEngraverPort | null;
  isLoaded(): boolean;
}

type InternalLoadResult =
  | { readonly ok: true; readonly engraver: ScoreEngraverPort }
  | { readonly ok: false; readonly message: string };

function toErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return "Failed to load Notasi Angka engraver.";
}

function safeDispose(engraver: ScoreEngraverPort | null): void {
  if (!engraver) return;
  try {
    engraver.dispose();
  } catch {
    // Disposal errors must never mask primary failures or trigger unhandled rejections.
  }
}

/**
 * Single-flight, epoch-fenced Virtual Proxy managing lazy loading, silent cancellation,
 * partial-failure cleanup, and idempotent disposal for the optional notasi-angka engraver.
 */
export class LazyNotationLensController
  implements NotationLensLifecyclePort, NotationLensQueryPort
{
  private readonly loader?: NotationLensLoader;
  private state: LazyNotationLensState = "idle";
  private readyEngraver: ScoreEngraverPort | null = null;
  private inFlight: Promise<InternalLoadResult> | null = null;
  private epoch = 0;
  private disposed = false;

  public constructor(loader?: NotationLensLoader) {
    this.loader = loader;
  }

  public getState(): LazyNotationLensState {
    return this.state;
  }

  public getReady(): ScoreEngraverPort | null {
    return this.disposed ? null : this.readyEngraver;
  }

  public isLoaded(): boolean {
    return !this.disposed && this.readyEngraver !== null;
  }

  public async activate(): Promise<NotationLensLoadOutcome> {
    if (this.disposed) return { status: "disposed" };
    if (this.readyEngraver !== null) {
      this.epoch += 1;
      return { status: "ready", engraver: this.readyEngraver };
    }
    if (!this.loader) {
      this.state = "error";
      return { status: "failed", message: "Notasi Angka engraver is unavailable." };
    }

    const ticket = (this.epoch += 1);
    if (this.inFlight === null) {
      this.state = "loading";
      this.inFlight = this.loadAndInit(this.loader);
    }

    const result = await this.inFlight;
    if (this.disposed) return { status: "disposed" };
    if (ticket !== this.epoch) return { status: "stale" };
    if (!result.ok) return { status: "failed", message: result.message };
    return { status: "ready", engraver: result.engraver };
  }

  public cancelPending(): void {
    if (this.disposed) return;
    this.epoch += 1;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.epoch += 1;
    this.state = "disposed";
    this.inFlight = null;
    const cached = this.readyEngraver;
    this.readyEngraver = null;
    safeDispose(cached);
  }

  private async loadAndInit(loader: NotationLensLoader): Promise<InternalLoadResult> {
    let instance: ScoreEngraverPort | null = null;
    try {
      instance = await loader();
      if (this.disposed) {
        safeDispose(instance);
        instance = null;
        return { ok: false, message: "Disposed while loading." };
      }
      await instance.init();
      if (this.disposed) {
        safeDispose(instance);
        instance = null;
        return { ok: false, message: "Disposed while initializing." };
      }
      this.readyEngraver = instance;
      this.state = "ready";
      return { ok: true, engraver: instance };
    } catch (err: unknown) {
      safeDispose(instance);
      if (!this.disposed) this.state = "error";
      return { ok: false, message: toErrorMessage(err) };
    } finally {
      this.inFlight = null;
    }
  }
}
