import type { AudioSessionPort, AudioUnlockStatus } from "../ports";

export type AudioContextFactory = () => AudioContext | null;

interface NavigatorWithAudioSession {
  audioSession?: { type?: string };
}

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

function ensurePlaybackAudioSession(): void {
  try {
    const nav = (globalThis as { navigator?: NavigatorWithAudioSession }).navigator;
    if (nav?.audioSession && typeof nav.audioSession === "object") {
      nav.audioSession.type = "playback";
    }
  } catch {
    // Ignore unsupported or read-only navigator.audioSession implementations.
  }
}

function tryResumeContext(ctx: AudioContext): boolean {
  try {
    const maybePromise = ctx.resume();
    if (maybePromise && typeof maybePromise.catch === "function") {
      maybePromise.catch(() => {
        // Handled safely via stalled-clock / decode fallback policies.
      });
    }
    return true;
  } catch {
    return false;
  }
}

function primeSilentBufferSync(ctx: AudioContext): void {
  try {
    if (
      typeof ctx.createBuffer !== "function" ||
      typeof ctx.createBufferSource !== "function" ||
      !ctx.destination
    ) {
      return;
    }
    const sampleRate =
      typeof ctx.sampleRate === "number" && ctx.sampleRate > 0 ? ctx.sampleRate : 22050;
    const buffer = ctx.createBuffer(1, 1, sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      try {
        source.disconnect();
      } catch {
        // Ignore browser-specific disconnect errors after teardown.
      }
    };
    source.start(0);
  } catch {
    // Priming failure must never mask a valid ctx.resume().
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
    // Switch iOS Safari out of "auto" so Web Audio bypasses the hardware mute switch.
    ensurePlaybackAudioSession();
    if (ctx.state === "running") {
      return "running";
    }
    // Must be invoked synchronously inside the user-gesture callstack.
    if (!tryResumeContext(ctx)) {
      return "unavailable";
    }
    primeSilentBufferSync(ctx);
    return (ctx.state as AudioContextState) === "running" ? "running" : "resuming";
  }

  async probeClockAdvance(probeMs: number): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx || this.closed || ctx.state === "closed") {
      return false;
    }
    const startSec = ctx.currentTime;
    const budgetMs = Math.max(0, probeMs);
    const pollIntervalMs = 15;
    const startWallMs = Date.now();

    while (Date.now() - startWallMs < budgetMs) {
      const remainingMs = budgetMs - (Date.now() - startWallMs);
      await new Promise<void>((resolve) =>
        setTimeout(resolve, Math.min(pollIntervalMs, remainingMs))
      );
      const active = this.ctx;
      if (!active || this.closed || active.state === "closed") {
        return false;
      }
      if (active.currentTime - startSec > 0.005) {
        return true;
      }
      if (active.state !== "running") {
        tryResumeContext(active);
      }
    }

    return (
      !this.closed &&
      Boolean(this.ctx) &&
      this.ctx!.state !== "closed" &&
      this.ctx!.currentTime - startSec > 0.005
    );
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
