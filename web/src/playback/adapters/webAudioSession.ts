import type { AudioSessionPort, AudioUnlockStatus } from "../ports/audioSession";

export type AudioContextFactory = () => AudioContext | null;

function defaultAudioContextFactory(): AudioContext | null {
  const g = globalThis as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (typeof Ctor !== "function") {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Browser AudioSessionPort adapter managing lazy AudioContext creation,
 * synchronous gesture unlock, stalled-clock detection, and idempotent disposal.
 */
export class WebAudioSessionAdapter implements AudioSessionPort {
  private ctx: AudioContext | null = null;
  private closed = false;
  private readonly factory: AudioContextFactory;

  constructor(factory: AudioContextFactory = defaultAudioContextFactory) {
    this.factory = factory;
  }

  getAudioContext(): AudioContext | null {
    if (this.closed) return null;
    if (!this.ctx) {
      this.ctx = this.factory();
    }
    return this.ctx;
  }

  unlockSync(): AudioUnlockStatus {
    const ctx = this.getAudioContext();
    if (!ctx || ctx.state === "closed") {
      return "unavailable";
    }
    if (ctx.state === "running") {
      return "running";
    }
    try {
      // Must be invoked synchronously inside the user-gesture callstack.
      const maybePromise = ctx.resume();
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {
          // Handled safely via stalled-clock / decode fallback policies.
        });
      }
    } catch {
      return "unavailable";
    }
    return (ctx.state as AudioContextState) === "running" ? "running" : "resuming";
  }

  async probeClockAdvance(probeMs: number): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx || this.closed || ctx.state === "closed") {
      return false;
    }
    const startSec = ctx.currentTime;
    await new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, probeMs)));
    if (!this.ctx || this.closed || this.ctx.state === "closed") {
      return false;
    }
    return this.ctx.currentTime - startSec > 0.005;
  }

  getCurrentTimeSec(): number {
    if (!this.ctx || this.closed) {
      return 0;
    }
    return this.ctx.currentTime;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") {
      try {
        await ctx.close();
      } catch {
        // Ignore browser-specific close errors during teardown.
      }
    }
  }
}
