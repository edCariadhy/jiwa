import type { AudioSessionPort } from "../ports/audioSession";
import type { ClockKind, ClockPort } from "../ports/clock";

/**
 * Hardware-synced monotonic clock backed by AudioContext.currentTime.
 */
export class AudioContextClockAdapter implements ClockPort {
  private readonly session: AudioSessionPort;

  constructor(session: AudioSessionPort) {
    this.session = session;
  }

  nowSec(): number {
    return this.session.getCurrentTimeSec();
  }

  isRunning(): boolean {
    return true;
  }

  kind(): ClockKind {
    return "audio-context";
  }
}

/**
 * Monotonic fallback clock backed by performance.now() for headless Chromium
 * or environments with a stalled audio sink.
 */
export class PerformanceClockAdapter implements ClockPort {
  private readonly nowMsFn: () => number;

  constructor(nowMsFn: () => number = () => performance.now()) {
    this.nowMsFn = nowMsFn;
  }

  nowSec(): number {
    return this.nowMsFn() / 1000;
  }

  isRunning(): boolean {
    return true;
  }

  kind(): ClockKind {
    return "performance";
  }
}
