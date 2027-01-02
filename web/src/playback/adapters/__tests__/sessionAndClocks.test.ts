import { describe, expect, it, vi } from "vitest";
import { AudioContextClockAdapter, PerformanceClockAdapter } from "../clocks";
import { BrowserFrameSchedulerAdapter } from "../frameScheduler";
import { WebAudioSessionAdapter } from "../webAudioSession";

function createFakeAudioContext(opts: {
  state?: AudioContextState;
  advances?: boolean;
}) {
  let state: AudioContextState = opts.state ?? "suspended";
  let currentTime = 0;
  let resumeCalls = 0;
  let closeCalls = 0;

  const ctx = {
    get state() {
      return state;
    },
    get currentTime() {
      return currentTime;
    },
    resume: vi.fn(() => {
      resumeCalls++;
      state = "running";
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
  } as unknown as AudioContext;

  return {
    ctx,
    getResumeCalls: () => resumeCalls,
    getCloseCalls: () => closeCalls,
  };
}

describe("WebAudioSessionAdapter & ClockAdapters", () => {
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
