import type { FrameSchedulerPort } from "../ports/frameScheduler";

export interface SchedulerHost {
  readonly setInterval: (cb: () => void, ms: number) => ReturnType<typeof setInterval>;
  readonly clearInterval: (id: ReturnType<typeof setInterval>) => void;
  readonly requestAnimationFrame?: (cb: (ts: number) => void) => number;
  readonly cancelAnimationFrame?: (id: number) => void;
  readonly setTimeout: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

function defaultSchedulerHost(): SchedulerHost {
  return {
    setInterval: (cb, ms) => globalThis.setInterval(cb, ms),
    clearInterval: (id) => globalThis.clearInterval(id),
    requestAnimationFrame:
      typeof globalThis.requestAnimationFrame === "function"
        ? (cb) => globalThis.requestAnimationFrame(cb)
        : undefined,
    cancelAnimationFrame:
      typeof globalThis.cancelAnimationFrame === "function"
        ? (id) => globalThis.cancelAnimationFrame(id)
        : undefined,
    setTimeout: (cb, ms) => globalThis.setTimeout(cb, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
  };
}

/**
 * Browser FrameSchedulerPort adapter managing 25ms lookahead intervals
 * and 60fps requestAnimationFrame playhead telemetry with zero leaked timers.
 */
export class BrowserFrameSchedulerAdapter implements FrameSchedulerPort {
  private readonly host: SchedulerHost;
  private lookaheadId: ReturnType<typeof setInterval> | null = null;
  private rafId: number | null = null;
  private fallbackFrameTimerId: ReturnType<typeof setTimeout> | null = null;
  private playheadActive = false;

  constructor(host: SchedulerHost = defaultSchedulerHost()) {
    this.host = host;
  }

  startLookahead(intervalMs: number, onTick: () => void): void {
    this.stopLookahead();
    this.lookaheadId = this.host.setInterval(onTick, intervalMs);
  }

  stopLookahead(): void {
    if (this.lookaheadId !== null) {
      this.host.clearInterval(this.lookaheadId);
      this.lookaheadId = null;
    }
  }

  startPlayheadLoop(onFrame: () => void): void {
    this.stopPlayheadLoop();
    this.playheadActive = true;

    const step = () => {
      if (!this.playheadActive) return;
      onFrame();
      if (!this.playheadActive) return;
      this.scheduleNextFrame(step);
    };

    this.scheduleNextFrame(step);
  }

  stopPlayheadLoop(): void {
    this.playheadActive = false;
    if (this.rafId !== null) {
      this.host.cancelAnimationFrame?.(this.rafId);
      this.rafId = null;
    }
    if (this.fallbackFrameTimerId !== null) {
      this.host.clearTimeout(this.fallbackFrameTimerId);
      this.fallbackFrameTimerId = null;
    }
  }

  hasActiveTimers(): boolean {
    return (
      this.lookaheadId !== null ||
      this.rafId !== null ||
      this.fallbackFrameTimerId !== null ||
      this.playheadActive
    );
  }

  private scheduleNextFrame(cb: () => void): void {
    if (this.host.requestAnimationFrame) {
      this.rafId = this.host.requestAnimationFrame(() => {
        this.rafId = null;
        cb();
      });
    } else {
      this.fallbackFrameTimerId = this.host.setTimeout(() => {
        this.fallbackFrameTimerId = null;
        cb();
      }, 16);
    }
  }
}
