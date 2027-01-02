import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PLAYBACK_CONFIG, resolvePlaybackConfig } from "../../config";
import { AudioContextClockAdapter, PerformanceClockAdapter } from "../clocks";
import { BrowserFrameSchedulerAdapter } from "../frameScheduler";
import { WebAudioSessionAdapter } from "../webAudioSession";

function createFakeAudioContext(opts: {
  state?: AudioContextState;
  advances?: boolean;
  withBufferApi?: boolean;
  resumeKeepsState?: boolean;
  sampleRate?: number;
}) {
  let state: AudioContextState = opts.state ?? "suspended";
  let currentTime = 0;
  let resumeCalls = 0;
  let closeCalls = 0;
  const createdBuffers: Array<{ channels: number; length: number; sampleRate: number }> = [];
  const createdSources: Array<{
    buffer: unknown;
    connectedTo: unknown;
    startedAt: number | null;
    disconnected: boolean;
    onended: (() => void) | null;
  }> = [];
  const destination = { kind: "destination" } as unknown as AudioDestinationNode;

  const base: Record<string, unknown> = {
    get state() {
      return state;
    },
    get currentTime() {
      return currentTime;
    },
    resume: vi.fn(() => {
      resumeCalls++;
      if (!opts.resumeKeepsState) {
        state = "running";
      }
      if (opts.advances !== false) {
        setTimeout(() => {
          currentTime += 0.1;
        }, 10);
      }
      return Promise.resolve();
    }),
    close: vi.fn(() => {
      closeCalls++;
      state = "closed";
      return Promise.resolve();
    }),
  };

  if (opts.withBufferApi) {
    base.sampleRate = opts.sampleRate ?? 48000;
    base.destination = destination;
    base.createBuffer = vi.fn((channels: number, length: number, sampleRate: number) => {
      const buf = { channels, length, sampleRate };
      createdBuffers.push(buf);
      return buf as unknown as AudioBuffer;
    });
    base.createBufferSource = vi.fn(() => {
      const src = {
        buffer: null as unknown,
        connectedTo: null as unknown,
        startedAt: null as number | null,
        disconnected: false,
        onended: null as (() => void) | null,
        connect: vi.fn((dest: unknown) => {
          src.connectedTo = dest;
        }),
        disconnect: vi.fn(() => {
          src.disconnected = true;
        }),
        start: vi.fn((when?: number) => {
          src.startedAt = when ?? 0;
        }),
      };
      createdSources.push(src);
      return src as unknown as AudioBufferSourceNode;
    });
  }

  return {
    ctx: base as unknown as AudioContext,
    destination,
    createdBuffers,
    createdSources,
    getResumeCalls: () => resumeCalls,
    getCloseCalls: () => closeCalls,
    setState: (next: AudioContextState) => {
      state = next;
    },
    advanceCurrentTime: (delta: number) => {
      currentTime += delta;
    },
  };
}

function withNavigatorAudioSession(
  value: { type?: string } | undefined,
  run: () => void,
  opts?: { throwOnSet?: boolean }
) {
  const nav = globalThis.navigator as unknown as Record<string, unknown>;
  const hadOwn = Object.prototype.hasOwnProperty.call(nav, "audioSession");
  const prevDescriptor = hadOwn ? Object.getOwnPropertyDescriptor(nav, "audioSession") : undefined;

  if (value === undefined) {
    Object.defineProperty(nav, "audioSession", {
      configurable: true,
      value: undefined,
    });
  } else if (opts?.throwOnSet) {
    const throwingObj = {};
    Object.defineProperty(throwingObj, "type", {
      configurable: true,
      get: () => "auto",
      set: () => {
        throw new Error("read-only audioSession.type");
      },
    });
    Object.defineProperty(nav, "audioSession", {
      configurable: true,
      value: throwingObj,
    });
  } else {
    Object.defineProperty(nav, "audioSession", {
      configurable: true,
      value,
    });
  }

  try {
    run();
  } finally {
    if (hadOwn && prevDescriptor) {
      Object.defineProperty(nav, "audioSession", prevDescriptor);
    } else {
      delete nav.audioSession;
    }
  }
}

describe("WebAudioSessionAdapter & ClockAdapters", () => {
  it("uses 350ms default clockProbeMs to tolerate slow mobile audio HAL wakeup", () => {
    expect(DEFAULT_PLAYBACK_CONFIG.clockProbeMs).toBe(350);
    expect(resolvePlaybackConfig().clockProbeMs).toBe(350);
  });

  it("calls AudioContext.resume() synchronously in unlockSync and handles missing AudioContext", () => {
    const missingSession = new WebAudioSessionAdapter(() => null);
    expect(missingSession.unlockSync()).toBe("unavailable");
    expect(missingSession.getCurrentTimeSec()).toBe(0);

    const fake = createFakeAudioContext({ state: "suspended" });
    const session = new WebAudioSessionAdapter(() => fake.ctx);

    const status = session.unlockSync();
    expect(fake.getResumeCalls()).toBe(1);
    expect(status).toBe("running");
  });

  it("sets navigator.audioSession.type to playback for suspended and running contexts and tolerates unsupported/throwing setters", () => {
    const audioSessionObj = { type: "auto" };
    withNavigatorAudioSession(audioSessionObj, () => {
      const suspended = createFakeAudioContext({ state: "suspended" });
      const s1 = new WebAudioSessionAdapter(() => suspended.ctx);
      expect(s1.unlockSync()).toBe("running");
      expect(audioSessionObj.type).toBe("playback");
    });

    const audioSessionRunning = { type: "auto" };
    withNavigatorAudioSession(audioSessionRunning, () => {
      const running = createFakeAudioContext({ state: "running", withBufferApi: true });
      const s2 = new WebAudioSessionAdapter(() => running.ctx);
      expect(s2.unlockSync()).toBe("running");
      expect(audioSessionRunning.type).toBe("playback");
      expect(running.createdSources).toHaveLength(0);
    });

    withNavigatorAudioSession(undefined, () => {
      const running = createFakeAudioContext({ state: "running" });
      const s3 = new WebAudioSessionAdapter(() => running.ctx);
      expect(s3.unlockSync()).toBe("running");
    });

    withNavigatorAudioSession(
      { type: "auto" },
      () => {
        const suspended = createFakeAudioContext({ state: "suspended" });
        const s4 = new WebAudioSessionAdapter(() => suspended.ctx);
        expect(s4.unlockSync()).toBe("running");
      },
      { throwOnSet: true }
    );
  });

  it("primes a 1-sample silent buffer strictly for suspended/interrupted contexts and skips minimal doubles", () => {
    const suspended = createFakeAudioContext({
      state: "suspended",
      withBufferApi: true,
      sampleRate: 44100,
    });
    const sSuspended = new WebAudioSessionAdapter(() => suspended.ctx);
    expect(sSuspended.unlockSync()).toBe("running");
    expect(suspended.createdBuffers).toEqual([{ channels: 1, length: 1, sampleRate: 44100 }]);
    expect(suspended.createdSources).toHaveLength(1);
    expect(suspended.createdSources[0]!.connectedTo).toBe(suspended.destination);
    expect(suspended.createdSources[0]!.startedAt).toBe(0);
    suspended.createdSources[0]!.onended?.();
    expect(suspended.createdSources[0]!.disconnected).toBe(true);

    const interrupted = createFakeAudioContext({
      state: "interrupted" as AudioContextState,
      withBufferApi: true,
      resumeKeepsState: true,
    });
    const sInterrupted = new WebAudioSessionAdapter(() => interrupted.ctx);
    expect(sInterrupted.unlockSync()).toBe("resuming");
    expect(interrupted.getResumeCalls()).toBe(1);
    expect(interrupted.createdBuffers).toEqual([{ channels: 1, length: 1, sampleRate: 48000 }]);
    expect(interrupted.createdSources).toHaveLength(1);
    expect(interrupted.createdSources[0]!.startedAt).toBe(0);

    const running = createFakeAudioContext({ state: "running", withBufferApi: true });
    const sRunning = new WebAudioSessionAdapter(() => running.ctx);
    expect(sRunning.unlockSync()).toBe("running");
    expect(running.createdBuffers).toHaveLength(0);
    expect(running.createdSources).toHaveLength(0);

    const minimal = createFakeAudioContext({ state: "suspended", withBufferApi: false });
    const sMinimal = new WebAudioSessionAdapter(() => minimal.ctx);
    expect(sMinimal.unlockSync()).toBe("running");
    expect(minimal.getResumeCalls()).toBe(1);
  });

  it("polls in probeClockAdvance for slow mobile wakeups, exits early on fast clocks, and aborts on close", async () => {
    vi.useFakeTimers();
    try {
      // Slow mobile wakeup (~120ms) within 350ms budget, initially still suspended
      const slow = createFakeAudioContext({
        state: "suspended",
        advances: false,
        resumeKeepsState: true,
      });
      const slowSession = new WebAudioSessionAdapter(() => slow.ctx);
      slowSession.unlockSync();
      const slowPromise = slowSession.probeClockAdvance(350);
      await vi.advanceTimersByTimeAsync(90);
      expect(slow.getResumeCalls()).toBeGreaterThan(1);
      slow.setState("running");
      slow.advanceCurrentTime(0.02);
      await vi.advanceTimersByTimeAsync(30);
      await expect(slowPromise).resolves.toBe(true);

      // Early exit (< 200ms) when fast clock advances at 10ms
      const fast = createFakeAudioContext({ state: "suspended", advances: true });
      const fastSession = new WebAudioSessionAdapter(() => fast.ctx);
      fastSession.unlockSync();
      const startMs = Date.now();
      const fastPromise = fastSession.probeClockAdvance(350);
      await vi.advanceTimersByTimeAsync(30);
      await expect(fastPromise).resolves.toBe(true);
      expect(Date.now() - startMs).toBeLessThan(200);

      // Permanently stalled clock returns false after budget
      const stalled = createFakeAudioContext({ state: "suspended", advances: false });
      const stalledSession = new WebAudioSessionAdapter(() => stalled.ctx);
      stalledSession.unlockSync();
      const stalledPromise = stalledSession.probeClockAdvance(60);
      await vi.advanceTimersByTimeAsync(60);
      await expect(stalledPromise).resolves.toBe(false);

      // Close mid-probe exits false
      const closing = createFakeAudioContext({ state: "suspended", advances: false });
      const closingSession = new WebAudioSessionAdapter(() => closing.ctx);
      closingSession.unlockSync();
      const closingPromise = closingSession.probeClockAdvance(350);
      await vi.advanceTimersByTimeAsync(15);
      await closingSession.close();
      await vi.advanceTimersByTimeAsync(15);
      await expect(closingPromise).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("distinguishes advancing hardware clocks from stalled headless clocks in probeClockAdvance", async () => {
    const advancingFake = createFakeAudioContext({ state: "suspended", advances: true });
    const advancingSession = new WebAudioSessionAdapter(() => advancingFake.ctx);
    advancingSession.unlockSync();
    await expect(advancingSession.probeClockAdvance(30)).resolves.toBe(true);

    const stalledFake = createFakeAudioContext({ state: "suspended", advances: false });
    const stalledSession = new WebAudioSessionAdapter(() => stalledFake.ctx);
    stalledSession.unlockSync();
    await expect(stalledSession.probeClockAdvance(20)).resolves.toBe(false);

    await advancingSession.close();
    await advancingSession.close();
    expect(advancingFake.getCloseCalls()).toBe(1);
  });

  it("exposes identical monotonic seconds on AudioContextClockAdapter and PerformanceClockAdapter", () => {
    const fake = createFakeAudioContext({ state: "running" });
    const session = new WebAudioSessionAdapter(() => fake.ctx);
    session.unlockSync();

    const audioClock = new AudioContextClockAdapter(session);
    expect(audioClock.kind()).toBe("audio-context");
    expect(audioClock.isRunning()).toBe(true);
    expect(audioClock.nowSec()).toBe(0);

    let fakeNowMs = 1250;
    const perfClock = new PerformanceClockAdapter(() => fakeNowMs);
    expect(perfClock.kind()).toBe("performance");
    expect(perfClock.isRunning()).toBe(true);
    expect(perfClock.nowSec()).toBe(1.25);
    fakeNowMs = 1750;
    expect(perfClock.nowSec()).toBe(1.75);
  });
});

describe("BrowserFrameSchedulerAdapter", () => {
  it("starts and stops lookahead intervals and rAF loops with zero leaked timers", () => {
    let nextId = 1;
    const activeIntervals = new Set<number>();
    const activeRafs = new Set<number>();
    const rafQueue = new Map<number, (ts: number) => void>();

    const scheduler = new BrowserFrameSchedulerAdapter({
      setInterval: (_cb, _ms) => {
        const id = nextId++;
        activeIntervals.add(id);
        return id as unknown as ReturnType<typeof setInterval>;
      },
      clearInterval: (id) => {
        activeIntervals.delete(id as unknown as number);
      },
      requestAnimationFrame: (cb) => {
        const id = nextId++;
        activeRafs.add(id);
        rafQueue.set(id, cb);
        return id;
      },
      cancelAnimationFrame: (id) => {
        activeRafs.delete(id);
        rafQueue.delete(id);
      },
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });

    for (let cycle = 0; cycle < 20; cycle++) {
      let frames = 0;
      scheduler.startLookahead(25, () => {});
      scheduler.startPlayheadLoop(() => {
        frames++;
      });
      expect(activeIntervals.size).toBe(1);
      expect(activeRafs.size).toBe(1);

      const firstRaf = Array.from(rafQueue.entries())[0];
      if (firstRaf) {
        rafQueue.delete(firstRaf[0]);
        activeRafs.delete(firstRaf[0]);
        firstRaf[1](16);
      }
      expect(frames).toBe(1);

      scheduler.stopLookahead();
      scheduler.stopPlayheadLoop();
      expect(activeIntervals.size).toBe(0);
      expect(activeRafs.size).toBe(0);
      expect(scheduler.hasActiveTimers()).toBe(false);
    }
  });
});
