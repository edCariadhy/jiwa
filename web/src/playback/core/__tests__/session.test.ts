import { describe, expect, it } from "vitest";
import type { PlaybackPlan, TimedEvent } from "../../../contracts/playback";
import { PlaybackDomainError } from "../errors";
import { PlaybackSession } from "../session";

function makeScalePlan(revision = 1): PlaybackPlan {
  const pitches = [60, 62, 64, 65];
  const events: TimedEvent[] = pitches.map((midiPitch, i) => ({
    eventId: `e_${i + 1}`,
    measureId: "m_1",
    startBeat: { num: i, den: 4 },
    durationBeat: { num: 1, den: 4 },
    startSec: i * 0.5,
    durationSec: 0.5,
    isRest: false,
    midiPitch,
    velocity: 90,
  }));
  return {
    scoreRevision: revision,
    tempoBpm: 120,
    totalDurationBeat: { num: 1, den: 1 },
    totalDurationSec: 2.0,
    events,
  };
}

function makePlanWithRests(): PlaybackPlan {
  return {
    scoreRevision: 2,
    tempoBpm: 120,
    totalDurationBeat: { num: 1, den: 1 },
    totalDurationSec: 2.0,
    events: [
      {
        eventId: "e_1",
        measureId: "m_1",
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 1, den: 4 },
        startSec: 0.0,
        durationSec: 0.5,
        isRest: false,
        midiPitch: 67,
        velocity: 90,
      },
      {
        eventId: "e_2",
        measureId: "m_1",
        startBeat: { num: 1, den: 4 },
        durationBeat: { num: 1, den: 2 },
        startSec: 0.5,
        durationSec: 1.0,
        isRest: true,
        midiPitch: -1,
        velocity: 0,
      },
      {
        eventId: "e_3",
        measureId: "m_1",
        startBeat: { num: 3, den: 4 },
        durationBeat: { num: 1, den: 4 },
        startSec: 1.5,
        durationSec: 0.5,
        isRest: false,
        midiPitch: 72,
        velocity: 90,
      },
    ],
  };
}

function createSession(forceSynth = false): PlaybackSession {
  return new PlaybackSession({
    forceSynth,
    lookaheadIntervalMs: 25,
    lookaheadWindowSec: 0.1,
    releaseFadeSec: 0.015,
  });
}

describe("PlaybackSession Aggregate Root", () => {
  it("handles UnlockSync without mutating state and transitions cold boot -> loading -> piano -> playing", () => {
    const session = createSession(false);

    const unlockRes = session.dispatch({ type: "UnlockSync" });
    expect(unlockRes.effects).toEqual([{ type: "UnlockAudioContextSync" }]);
    expect(unlockRes.state.transport).toBe("stopped");
    expect(unlockRes.state.backend).toBe("idle");

    session.dispatch({ type: "LoadPlan", plan: makeScalePlan() });

    const playRes = session.dispatch({ type: "RequestPlay" });
    expect(playRes.state.internalTransport).toBe("starting");
    expect(playRes.state.transport).toBe("stopped"); // Public projection
    expect(playRes.state.backend).toBe("loading");
    expect(playRes.effects).toEqual([
      { type: "EmitBackendChange", mode: "loading" },
      {
        type: "PrepareBackendAndClock",
        generation: playRes.state.playGeneration,
        requiredZones: [60, 63, 66],
        forceSynth: false,
      },
    ]);

    const readyRes = session.dispatch({
      type: "BackendAndClockReady",
      generation: playRes.state.playGeneration,
      backend: "piano",
      clock: "audio-context",
      clockNowSec: 10.0,
      decodedZones: [60, 63, 66],
    });
    expect(readyRes.state.transport).toBe("playing");
    expect(readyRes.state.backend).toBe("piano");
    expect(readyRes.state.clock).toBe("audio-context");

    const effectTypes = readyRes.effects.map((e) => e.type);
    expect(effectTypes).toContain("EmitBackendChange");
    expect(effectTypes).toContain("StartLookahead");
    expect(effectTypes).toContain("StartPlayheadLoop");
    expect(effectTypes).toContain("ScheduleVoice");
    expect(effectTypes).toContain("EmitPlayheadFrame");
    expect(effectTypes).toContain("IdlePrefetchZones");
  });

  it("forces synth-fallback on cold boot when forceSynth is true and uses warm fast path on restart", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeScalePlan() });

    const cold = session.dispatch({ type: "RequestPlay" });
    expect(cold.state.backend).toBe("synth-fallback");
    expect(cold.effects[0]).toEqual({ type: "EmitBackendChange", mode: "synth-fallback" });
    expect(cold.effects[1]).toMatchObject({
      type: "PrepareBackendAndClock",
      forceSynth: true,
    });

    session.dispatch({
      type: "BackendAndClockReady",
      generation: cold.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 1.0,
    });

    session.dispatch({ type: "Stop" });
    expect(session.transportState).toBe("stopped");

    // Warm restart skips PrepareBackendAndClock completely
    const warm = session.dispatch({ type: "RequestPlay", clockNowSec: 5.0 });
    expect(warm.state.transport).toBe("playing");
    expect(warm.effects.some((e) => e.type === "PrepareBackendAndClock")).toBe(false);
    expect(warm.effects.some((e) => e.type === "StartLookahead")).toBe(true);
    expect(warm.effects.some((e) => e.type === "ScheduleVoice")).toBe(true);
  });

  it("schedules each non-rest event exactly once across LookaheadTicks and emits zero voices for rests", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makePlanWithRests() });
    const req = session.dispatch({ type: "RequestPlay" });
    const ready = session.dispatch({
      type: "BackendAndClockReady",
      generation: req.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 100.0,
    });

    const scheduled: string[] = [];
    for (const eff of ready.effects) {
      if (eff.type === "ScheduleVoice") scheduled.push(eff.command.eventId);
    }
    expect(scheduled).toEqual(["e_1"]); // e_1 at 0.0s; e_2 is rest at 0.5s; e_3 at 1.5s

    // Tick every 25ms across 2.0s
    for (let ms = 25; ms <= 2000; ms += 25) {
      const tick = session.dispatch({ type: "LookaheadTick", clockNowSec: 100.0 + ms / 1000 });
      for (const eff of tick.effects) {
        if (eff.type === "ScheduleVoice") {
          scheduled.push(eff.command.eventId);
          expect(eff.command.audioStartSec).toBeCloseTo(100.0 + 1.5, 6);
        }
      }
    }
    // Rest e_2 never scheduled; e_1 and e_3 scheduled exactly once
    expect(scheduled).toEqual(["e_1", "e_3"]);
  });

  it("interpolates PlayheadTick continuously and emits StopLoops + EmitEnded at EOF", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeScalePlan() });
    const req = session.dispatch({ type: "RequestPlay" });
    session.dispatch({
      type: "BackendAndClockReady",
      generation: req.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 10.0,
    });

    const mid = session.dispatch({ type: "PlayheadTick", clockNowSec: 10.75 });
    expect(mid.effects).toEqual([
      {
        type: "EmitPlayheadFrame",
        frame: {
          timeSec: 0.75,
          activeEventId: "e_2",
          activeMeasureId: "m_1",
          progressInEvent: 0.5,
        },
      },
    ]);

    const eof = session.dispatch({ type: "PlayheadTick", clockNowSec: 12.0 });
    expect(eof.state.transport).toBe("stopped");
    expect(eof.state.pausedSec).toBe(0);
    expect(eof.effects).toEqual([{ type: "StopLoops" }, { type: "EmitEnded" }]);
  });

  it("preserves exact pausedSec across Pause and Resume", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeScalePlan() });
    const req = session.dispatch({ type: "RequestPlay" });
    session.dispatch({
      type: "BackendAndClockReady",
      generation: req.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 20.0,
    });

    const paused = session.dispatch({ type: "Pause", clockNowSec: 20.825 });
    expect(paused.state.transport).toBe("paused");
    expect(paused.state.pausedSec).toBeCloseTo(0.825, 6);
    expect(paused.effects).toEqual([
      { type: "StopLoops" },
      { type: "SilenceVoices", fadeOutSec: 0.015 },
    ]);

    const resumed = session.dispatch({ type: "RequestPlay", clockNowSec: 30.0 });
    expect(resumed.state.transport).toBe("playing");
    expect(resumed.state.pausedSec).toBe(0);
    const frameEffect = resumed.effects.find((e) => e.type === "EmitPlayheadFrame");
    expect(frameEffect?.type).toBe("EmitPlayheadFrame");
    if (frameEffect?.type === "EmitPlayheadFrame") {
      expect(frameEffect.frame.activeEventId).toBe("e_2");
      expect(frameEffect.frame.activeMeasureId).toBe("m_1");
      expect(frameEffect.frame.timeSec).toBeCloseTo(0.825, 6);
      expect(frameEffect.frame.progressInEvent).toBeCloseTo(0.65, 6);
    }
  });

  it("drops stale BackendAndClockReady completions after Stop, Pause, or LoadPlan (playGeneration guard)", () => {
    const session = createSession(false);
    session.dispatch({ type: "LoadPlan", plan: makeScalePlan(1) });
    const req1 = session.dispatch({ type: "RequestPlay" });
    const staleGen = req1.state.playGeneration;

    // User cancels mid-load via Stop
    const stopRes = session.dispatch({ type: "Stop" });
    expect(stopRes.state.transport).toBe("stopped");
    expect(stopRes.state.playGeneration).toBeGreaterThan(staleGen);

    // Late async decode arrives -> must be a complete no-op
    const late1 = session.dispatch({
      type: "BackendAndClockReady",
      generation: staleGen,
      backend: "piano",
      clock: "audio-context",
      clockNowSec: 5.0,
    });
    expect(late1.effects).toEqual([]);
    expect(late1.state.transport).toBe("stopped");

    // Also test Pause during starting then stale completion
    const req2 = session.dispatch({ type: "RequestPlay", fromSec: 0.5 });
    const pauseDuringStart = session.dispatch({ type: "Pause" });
    expect(pauseDuringStart.state.transport).toBe("paused");
    expect(pauseDuringStart.state.pausedSec).toBe(0.5);

    const late2 = session.dispatch({
      type: "BackendAndClockReady",
      generation: req2.state.playGeneration,
      backend: "piano",
      clock: "audio-context",
      clockNowSec: 6.0,
    });
    expect(late2.effects).toEqual([]);
    expect(late2.state.transport).toBe("paused");
  });

  it("invalidates active playback on valid LoadPlan and mutates zero state on invalid LoadPlan", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeScalePlan(1) });
    const req = session.dispatch({ type: "RequestPlay" });
    session.dispatch({
      type: "BackendAndClockReady",
      generation: req.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 1.0,
    });

    // Invalid plan leaves state intact
    const badPlan = { ...makeScalePlan(99), tempoBpm: 999 };
    expect(() => session.dispatch({ type: "LoadPlan", plan: badPlan })).toThrowError(
      PlaybackDomainError
    );
    expect(session.transportState).toBe("playing");
    expect(session.loadedRevision).toBe(1);

    // Valid new plan stops loops, silences voices, and resets to stopped
    const replaceRes = session.dispatch({ type: "LoadPlan", plan: makeScalePlan(5) });
    expect(replaceRes.state.transport).toBe("stopped");
    expect(replaceRes.state.loadedRevision).toBe(5);
    expect(replaceRes.effects).toEqual([
      { type: "StopLoops" },
      { type: "SilenceVoices", fadeOutSec: 0.015 },
    ]);
  });

  it("emits EmitEnded for empty/null plan and enforces idempotent Dispose + ErrPlaybackDisposed", () => {
    const session = createSession(true);
    const noPlanPlay = session.dispatch({ type: "RequestPlay" });
    expect(noPlanPlay.effects).toEqual([{ type: "EmitEnded" }]);

    expect(() =>
      session.dispatch({ type: "RequestPlay", fromSec: Number.NaN })
    ).toThrowError(PlaybackDomainError);

    const d1 = session.dispatch({ type: "Dispose" });
    expect(d1.effects.map((e) => e.type)).toEqual([
      "StopLoops",
      "SilenceVoices",
      "ClearSubscribers",
      "DisposeSampleCache",
      "CloseAudioSession",
    ]);

    // Idempotent second Dispose
    const d2 = session.dispatch({ type: "Dispose" });
    expect(d2.effects).toEqual([]);

    // Post-dispose command fails with ErrPlaybackDisposed
    try {
      session.dispatch({ type: "RequestPlay" });
      expect.unreachable("Expected ErrPlaybackDisposed");
    } catch (err) {
      expect(err).toBeInstanceOf(PlaybackDomainError);
      expect((err as PlaybackDomainError).code).toBe("ErrPlaybackDisposed");
    }
  });
});
