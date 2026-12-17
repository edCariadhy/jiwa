import { describe, expect, it, vi } from "vitest";
import type {
  AudioBackendMode,
  PlaybackPlan,
  PlayheadFrame,
  TimedEvent,
} from "../../contracts/playback";
import { resolvePlaybackConfig } from "../config";
import type { AudioSessionPort } from "../ports/audioSession";
import type { ClockPort } from "../ports/clock";
import type { FrameSchedulerPort } from "../ports/frameScheduler";
import type { SampleDecodeResult, SampleLoaderPort } from "../ports/sampleLoader";
import type { ScheduledNoteCommand, VoiceRendererPort } from "../ports/voiceRenderer";
import { WebAudioPlayer } from "../webAudioPlayer";

function createTestHarness(opts?: {
  forceSynth?: boolean;
  clockAdvances?: boolean;
  decodeResult?: SampleDecodeResult;
  decodeDeferred?: boolean;
  unlockStatus?: "running" | "resuming" | "unavailable";
}) {
  let virtualTimeSec = 10.0;
  let lookaheadCb: (() => void) | null = null;
  let playheadCb: (() => void) | null = null;
  let unlockCalls = 0;
  let closeCalls = 0;

  let resolveDecode: ((res: SampleDecodeResult) => void) | null = null;
  const scheduledPiano: ScheduledNoteCommand[] = [];
  const scheduledSynth: ScheduledNoteCommand[] = [];
  let activeVoices = 0;
  let stopAllCalls = 0;

  const audioSession: AudioSessionPort = {
    unlockSync: () => {
      unlockCalls++;
      return opts?.unlockStatus ?? "running";
    },
    probeClockAdvance: async () => opts?.clockAdvances ?? true,
    getCurrentTimeSec: () => virtualTimeSec,
    close: async () => {
      closeCalls++;
    },
  };

  const audioContextClock: ClockPort = {
    nowSec: () => virtualTimeSec,
    isRunning: () => true,
    kind: () => "audio-context",
  };

  const performanceClock: ClockPort = {
    nowSec: () => virtualTimeSec,
    isRunning: () => true,
    kind: () => "performance",
  };

  const sampleLoader: SampleLoaderPort = {
    ensureZonesDecoded: async () => {
      if (opts?.decodeDeferred) {
        return new Promise<SampleDecodeResult>((resolve) => {
          resolveDecode = resolve;
        });
      }
      return opts?.decodeResult ?? { ok: true, decodedCount: 5, elapsedMs: 12 };
    },
    getDecodedBuffer: () => undefined,
    dispose: vi.fn(),
  };

  const pianoVoice: VoiceRendererPort = {
    scheduleNote: (cmd) => {
      activeVoices++;
      scheduledPiano.push(cmd);
    },
    stopAll: () => {
      stopAllCalls++;
      activeVoices = 0;
    },
    mode: () => "piano",
  };

  const synthVoice: VoiceRendererPort = {
    scheduleNote: (cmd) => {
      activeVoices++;
      scheduledSynth.push(cmd);
    },
    stopAll: () => {
      stopAllCalls++;
      activeVoices = 0;
    },
    mode: () => "synth-fallback",
  };

  const scheduler: FrameSchedulerPort = {
    startLookahead: (_ms, cb) => {
      lookaheadCb = cb;
    },
    stopLookahead: () => {
      lookaheadCb = null;
    },
    startPlayheadLoop: (cb) => {
      playheadCb = cb;
    },
    stopPlayheadLoop: () => {
      playheadCb = null;
    },
  };

  const player = new WebAudioPlayer({
    config: resolvePlaybackConfig({
      forceSynth: opts?.forceSynth ?? false,
      decodeTimeoutMs: 250,
      clockProbeMs: 100,
    }),
    audioSession,
    audioContextClock,
    performanceClock,
    sampleLoader,
    pianoVoice,
    synthVoice,
    scheduler,
  });

  return {
    player,
    advanceTime: (deltaSec: number) => {
      virtualTimeSec += deltaSec;
    },
    tickLookahead: () => lookaheadCb?.(),
    tickPlayhead: () => playheadCb?.(),
    hasActiveTimers: () => lookaheadCb !== null || playheadCb !== null,
    getUnlockCalls: () => unlockCalls,
    getCloseCalls: () => closeCalls,
    getActiveVoices: () => activeVoices,
    getStopAllCalls: () => stopAllCalls,
    scheduledPiano,
    scheduledSynth,
    resolveDeferredDecode: (res: SampleDecodeResult) => resolveDecode?.(res),
  };
}

function buildHappyBirthdayPlan(): PlaybackPlan {
  // 25 notes + 1 trailing rest = 26 events, 12.50s total
  const durations = [
    0.25, 0.25, 0.5, 0.5, 0.5, 1.0, 0.25, 0.25, 0.5, 0.5, 0.5, 1.0,
    0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 0.5, 0.25, 0.25, 0.5, 0.5, 0.5, 1.0, 0.5,
  ];
  const pitches = [
    67, 67, 69, 67, 72, 71, 67, 67, 69, 67, 74, 72,
    67, 67, 79, 76, 72, 71, 69, 77, 77, 76, 72, 74, 72, -1,
  ];

  let cursorSec = 0;
  const events: TimedEvent[] = durations.map((dur, i) => {
    const isRest = pitches[i] === -1;
    const ev: TimedEvent = {
      eventId: `e_${i + 1}`,
      measureId: `m_${Math.floor(i / 3) + 1}`,
      startBeat: { num: i, den: 8 },
      durationBeat: { num: Math.round(dur * 2), den: 4 },
      startSec: cursorSec,
      durationSec: dur,
      isRest,
      midiPitch: pitches[i]!,
      velocity: isRest ? 0 : 90,
    };
    cursorSec += dur;
    return ev;
  });

  return {
    scoreRevision: 1,
    tempoBpm: 120,
    totalDurationBeat: { num: 25, den: 4 },
    totalDurationSec: 12.5,
    events,
  };
}

function buildFiveTenPlan(): PlaybackPlan {
  return {
    scoreRevision: 2,
    tempoBpm: 120,
    totalDurationBeat: { num: 1, den: 2 },
    totalDurationSec: 1.0,
    events: [0, 0.2, 0.4, 0.6, 0.8].map((startSec, i) => ({
      eventId: `e_${i + 1}`,
      measureId: "m_1",
      startBeat: { num: i, den: 10 },
      durationBeat: { num: 1, den: 10 },
      startSec,
      durationSec: 0.2,
      isRest: false,
      midiPitch: 60 + i * 2,
      velocity: 90,
    })),
  };
}

describe("WebAudioPlayer PlaybackPort Contract", () => {
  it("1. transitions idle -> loading -> piano on single-gesture unlock + play, and falls back to synth-fallback when forced or decode fails", async () => {
    const h1 = createTestHarness({ forceSynth: false });
    const modes: AudioBackendMode[] = [];
    h1.player.onBackendChange((m) => modes.push(m));

    h1.player.loadPlan(buildFiveTenPlan());
    h1.player.unlock();
    expect(h1.getUnlockCalls()).toBe(1);

    await h1.player.play();
    expect(modes).toEqual(["loading", "piano"]);
    expect(h1.player.getBackendMode()).toBe("piano");
    expect(h1.player.getTransportState()).toBe("playing");
    expect(h1.scheduledPiano.length).toBeGreaterThanOrEqual(1);
    h1.player.dispose();

    // forceSynth: true -> immediate synth-fallback
    const h2 = createTestHarness({ forceSynth: true });
    const modes2: AudioBackendMode[] = [];
    h2.player.onBackendChange((m) => modes2.push(m));
    h2.player.loadPlan(buildFiveTenPlan());
    h2.player.unlock();
    await h2.player.play();
    expect(modes2).toEqual(["synth-fallback"]);
    expect(h2.player.getBackendMode()).toBe("synth-fallback");
    expect(h2.scheduledSynth.length).toBeGreaterThanOrEqual(1);
    h2.player.dispose();

    // Decode timeout -> graceful synth-fallback
    const h3 = createTestHarness({
      decodeResult: { ok: false, reason: "timeout", detail: "250ms exceeded" },
    });
    h3.player.loadPlan(buildFiveTenPlan());
    h3.player.unlock();
    await h3.player.play();
    expect(h3.player.getBackendMode()).toBe("synth-fallback");
    expect(h3.player.getTransportState()).toBe("playing");
    h3.player.dispose();
  });

  it("2. handles stalled AudioContext via PerformanceClock across Happy Birthday (12.50s) and 5/10 (1.00s) with <= 5ms error and clean EOF", async () => {
    const h = createTestHarness({ clockAdvances: false });
    const frames: PlayheadFrame[] = [];
    let endedCount = 0;

    h.player.onPlayhead((f) => frames.push(f));
    h.player.onEnded(() => endedCount++);
    h.player.loadPlan(buildHappyBirthdayPlan());
    h.player.unlock();
    await h.player.play();

    // Step virtual clock by 25ms increments through 12.50s
    for (let ms = 25; ms <= 12525; ms += 25) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }

    expect(endedCount).toBe(1);
    expect(h.player.getTransportState()).toBe("stopped");
    expect(h.hasActiveTimers()).toBe(false);
    // 25 pitched notes scheduled, 1 trailing rest skipped
    expect(h.scheduledPiano).toHaveLength(25);
    // Verify mid-song playhead alignment within <= 5ms
    const midFrame = frames.find((f) => Math.abs(f.timeSec - 6.5) < 0.005);
    expect(midFrame).toBeDefined();
    expect(midFrame!.activeEventId).toBe("e_15");

    // Non-dyadic 5/10 (1.00s) warm playback
    const frames510: PlayheadFrame[] = [];
    let ended510 = 0;
    const unsubF = h.player.onPlayhead((f) => frames510.push(f));
    const unsubE = h.player.onEnded(() => ended510++);
    h.player.loadPlan(buildFiveTenPlan());
    await h.player.play();
    for (let ms = 25; ms <= 1025; ms += 25) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }
    expect(ended510).toBe(1);
    expect(frames510.some((f) => f.activeEventId === "e_3")).toBe(true);
    unsubF();
    unsubE();
    h.player.dispose();
  });

  it("3. freezes exact pausedSec on pause(), resumes cleanly, and cancels playback on loadPlan()", async () => {
    const h = createTestHarness({ forceSynth: true });
    h.player.loadPlan(buildFiveTenPlan());
    h.player.unlock();
    await h.player.play();

    h.advanceTime(0.45);
    const pausedSec = h.player.pause();
    expect(pausedSec).toBeCloseTo(0.45, 6);
    expect(h.player.getTransportState()).toBe("paused");
    expect(h.getStopAllCalls()).toBeGreaterThanOrEqual(1);
    expect(h.hasActiveTimers()).toBe(false);

    // Resume from pausedSec
    h.advanceTime(2.0);
    await h.player.play();
    expect(h.player.getTransportState()).toBe("playing");

    // LoadPlan while playing stops & resets cleanly
    h.player.loadPlan(buildHappyBirthdayPlan());
    expect(h.player.getTransportState()).toBe("stopped");
    expect(h.hasActiveTimers()).toBe(false);
    h.player.dispose();
  });

  it("4. guards against ghost playback when stop() cancels mid-decode (playGeneration)", async () => {
    const h = createTestHarness({ decodeDeferred: true });
    h.player.loadPlan(buildFiveTenPlan());
    h.player.unlock();

    const playPromise = h.player.play();
    // User presses Esc / stop before decode finishes
    h.player.stop();
    expect(h.player.getTransportState()).toBe("stopped");

    // Deferred decode finishes late
    h.resolveDeferredDecode({ ok: true, decodedCount: 3, elapsedMs: 80 });
    await playPromise;

    expect(h.player.getTransportState()).toBe("stopped");
    expect(h.hasActiveTimers()).toBe(false);
    expect(h.scheduledPiano).toHaveLength(0);
    h.player.dispose();
  });

  it("5. leaves 0 active timers, 0 retained subscribers, and 0 active voices across 1,000 lifecycle cycles", async () => {
    const plan = buildFiveTenPlan();

    for (let i = 0; i < 1000; i++) {
      const h = createTestHarness({ forceSynth: true });
      h.player.onPlayhead(() => {});
      h.player.onEnded(() => {});
      h.player.onBackendChange(() => {});

      h.player.loadPlan(plan);
      h.player.unlock();
      await h.player.play();
      h.advanceTime(0.1);
      h.player.pause();
      h.player.stop();
      h.player.dispose();

      expect(h.hasActiveTimers()).toBe(false);
      expect(h.player.subscriberCount()).toBe(0);
      expect(h.getActiveVoices()).toBe(0);
      expect(h.getCloseCalls()).toBe(1);
    }
  });
});
