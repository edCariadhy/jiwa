import { describe, expect, it } from "vitest";
import type { MeasureSpan, PlaybackPlan, PlayheadSpan, TimedEvent } from "../../../contracts/playback";
import { PlaybackDomainError } from "../errors";
import { SPOTLIGHT_NON_FOCUSED_GAIN } from "../mixAndStage";
import { PlaybackSession } from "../session";

function makeSatbPlan(revision = 1, bars = 2, pitchOverride?: Partial<Record<string, number>>): PlaybackPlan {
  const beatSec = 0.625; // 96 BPM
  const barSec = 2.5;
  const parts = [
    { partId: "p_s", staffId: "s_s", pitch: pitchOverride?.p_s ?? 67 },
    { partId: "p_a", staffId: "s_a", pitch: pitchOverride?.p_a ?? 63 },
    { partId: "p_t", staffId: "s_t", pitch: pitchOverride?.p_t ?? 58 },
    { partId: "p_b", staffId: "s_b", pitch: pitchOverride?.p_b ?? 51 },
  ];

  const measureSpans: MeasureSpan[] = [];
  const events: TimedEvent[] = [];
  const playheadSpans: PlayheadSpan[] = [];

  for (let b = 0; b < bars; b++) {
    measureSpans.push({
      measureId: `m_${b + 1}`,
      measureIndex: b,
      measureNumber: b + 1,
      startBeat: { num: b, den: 1 },
      durationBeat: { num: 1, den: 1 },
      startSec: b * barSec,
      durationSec: barSec,
      beatDurationSec: beatSec,
    });
    for (const p of parts) {
      events.push({
        eventId: `e_${p.partId}_${b + 1}`,
        partId: p.partId,
        staffId: p.staffId,
        voiceSlot: 0,
        measureId: `m_${b + 1}`,
        instrument: "vocal",
        startBeat: { num: b, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: b * barSec,
        durationSec: barSec,
        timingOffsetUs: 0,
        midiPitch: p.pitch,
        velocity: 86,
        endVelocity: 86,
      });
      playheadSpans.push({
        eventId: `e_${p.partId}_${b + 1}`,
        partId: p.partId,
        staffId: p.staffId,
        measureId: `m_${b + 1}`,
        startBeat: { num: b, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: b * barSec,
        durationSec: barSec,
      });
    }
  }

  return {
    scoreRevision: revision,
    tempoBpm: 96,
    totalDurationBeat: { num: bars, den: 1 },
    totalDurationSec: bars * barSec,
    events,
    playheadSpans,
    measureSpans,
  };
}

function createSession(forceSynth = false): PlaybackSession {
  return new PlaybackSession({
    forceSynth,
    lookaheadIntervalMs: 25,
    lookaheadWindowSec: 0.1,
    minSwapLeadSec: 0.025,
    releaseFadeSec: 0.015,
  });
}

describe("PlaybackSession Aggregate Root (SD-1 – SD-3)", () => {
  it("cold boots -> hybrid-samples, drops stale BackendAndClockReady, and supports warm restart", () => {
    const session = createSession(false);
    expect(session.dispatch({ type: "UnlockSync" }).effects).toEqual([
      { type: "UnlockAudioContextSync" },
    ]);

    session.dispatch({ type: "LoadPlan", plan: makeSatbPlan(1, 2) });
    const play1 = session.dispatch({ type: "RequestPlay" });
    expect(play1.state.internalTransport).toBe("starting");
    expect(play1.state.transport).toBe("stopped");
    expect(play1.state.backend).toBe("loading");

    // Cancel mid-load
    const staleGen = play1.state.playGeneration;
    session.dispatch({ type: "Stop" });
    const late = session.dispatch({
      type: "BackendAndClockReady",
      generation: staleGen,
      backend: "hybrid-samples",
      clock: "audio-context",
      clockNowSec: 1.0,
    });
    expect(late.effects).toEqual([]);
    expect(late.state.transport).toBe("stopped");

    // Second cold boot completes
    const play2 = session.dispatch({ type: "RequestPlay" });
    const ready = session.dispatch({
      type: "BackendAndClockReady",
      generation: play2.state.playGeneration,
      backend: "hybrid-samples",
      clock: "audio-context",
      clockNowSec: 10.0,
    });
    expect(ready.state.transport).toBe("playing");
    expect(ready.state.backend).toBe("hybrid-samples");

    session.dispatch({ type: "Stop" });
    const warm = session.dispatch({ type: "RequestPlay", clockNowSec: 15.0 });
    expect(warm.state.transport).toBe("playing");
    expect(warm.effects.some((e) => e.type === "PrepareBackendAndClock")).toBe(false);
  });

  it("performs two-phase beat-boundary HotSwapPlan, coalesces bursts, preserves untouched voices, and fades changed/deleted bars", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeSatbPlan(1, 2) });
    const req = session.dispatch({ type: "RequestPlay" });
    session.dispatch({
      type: "BackendAndClockReady",
      generation: req.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 10.0,
    });

    // Advance to 0.2s (Bar 1 beat 1.32) and send 10 rapid burst hot-swaps changing Alto pitch
    for (let rev = 2; rev <= 11; rev++) {
      const res = session.dispatch({
        type: "HotSwapPlan",
        plan: makeSatbPlan(rev, 2, { p_a: 60 + (rev % 5) }),
        clockNowSec: 10.2,
      });
      expect(res.state.hasPendingHotSwap).toBe(true);
    }

    // Next beat boundary from 0.225s at 96 BPM (beat=0.625s) is 0.625s -> clock = 10.625s
    // Lookahead at 10.55s (horizon 10.65s >= 10.625s) commits Phase 1 Audio!
    const phase1 = session.dispatch({ type: "LookaheadTick", clockNowSec: 10.55 });
    expect(phase1.effects.some((e) => e.type === "CancelVoicesFrom")).toBe(true);
    const fadeOuts = phase1.effects.filter((e) => e.type === "FadeOutVoice");
    expect(fadeOuts).toHaveLength(1); // Only Alto changed; S, T, B kept ringing!

    // Visual commit at 10.625s promotes revision 11 cleanly
    const phase2 = session.dispatch({ type: "PlayheadTick", clockNowSec: 10.625 });
    expect(phase2.state.hasPendingHotSwap).toBe(false);
    expect(phase2.state.loadedRevision).toBe(11);
    expect(phase2.effects.some((e) => e.type === "EmitPlayheadFrame")).toBe(true);

    // Deleting currently playing final bar (from 2 bars -> 1 bar while in Bar 2) fades out & emits Ended
    session.dispatch({ type: "LookaheadTick", clockNowSec: 12.45 }); // Schedules Bar 2 voices
    session.dispatch({ type: "PlayheadTick", clockNowSec: 13.0 }); // songTime = 3.0s (Bar 2)
    session.dispatch({
      type: "HotSwapPlan",
      plan: makeSatbPlan(12, 1),
      clockNowSec: 13.0,
    });
    const endAudio = session.dispatch({ type: "LookaheadTick", clockNowSec: 13.1 });
    expect(endAudio.effects.filter((e) => e.type === "FadeOutVoice")).toHaveLength(4);
    const endVisual = session.dispatch({ type: "PlayheadTick", clockNowSec: 13.125 });
    expect(endVisual.state.transport).toBe("stopped");
    expect(endVisual.effects.some((e) => e.type === "EmitEnded")).toBe(true);
  });

  it("wraps LoopBracket sample-accurately and auto-ramps TempoTrainer +5%/loop capped at 10000 bps", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeSatbPlan(1, 4) });
    session.dispatch({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 0 } });
    session.dispatch({
      type: "SetTempoTrainer",
      config: { rateBps: 9500, rampStepBps: 500 },
      clockNowSec: 0,
    });

    const req = session.dispatch({ type: "RequestPlay" });
    session.dispatch({
      type: "BackendAndClockReady",
      generation: req.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 10.0,
    });

    // At 9500 bps (0.95x), 1 bar (2.5s song) takes 2.5 / 0.95 = 2.6315789s wall time -> wrapClock = 12.6315789s
    const wrapLook = session.dispatch({ type: "LookaheadTick", clockNowSec: 12.56 });
    expect(wrapLook.effects.some((e) => e.type === "ScheduleVoice")).toBe(true);

    const wrapTick = session.dispatch({ type: "PlayheadTick", clockNowSec: 12.64 });
    expect(wrapTick.state.effectiveRateBps).toBe(10000);
    expect(wrapTick.effects).toContainEqual({ type: "EmitRateChange", rateBps: 10000 });

    // Next loop wrap stays capped at 10000 (AC-16 Mutant 1)
    session.dispatch({ type: "LookaheadTick", clockNowSec: 15.05 });
    const wrap2 = session.dispatch({ type: "PlayheadTick", clockNowSec: 15.14 });
    expect(wrap2.state.effectiveRateBps).toBe(10000);
    expect(wrap2.effects.some((e) => e.type === "EmitRateChange")).toBe(false);

    // Live SetTempoTrainer mid-play re-anchors with zero playhead jump
    const rateChange = session.dispatch({
      type: "SetTempoTrainer",
      config: { rateBps: 7500, rampStepBps: 0 },
      clockNowSec: 15.5,
    });
    expect(rateChange.state.effectiveRateBps).toBe(7500);
    expect(rateChange.effects.some((e) => e.type === "CancelVoicesFrom")).toBe(true);
    expect(rateChange.effects).toContainEqual({ type: "EmitRateChange", rateBps: 7500 });
  });

  it("applies Spotlight, 2D Stage, and AuditionChord without disturbing active transport", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeSatbPlan(1, 2) });
    const req = session.dispatch({ type: "RequestPlay" });
    session.dispatch({
      type: "BackendAndClockReady",
      generation: req.state.playGeneration,
      backend: "synth-fallback",
      clock: "performance",
      clockNowSec: 10.0,
    });

    const mixRes = session.dispatch({
      type: "SetMixState",
      mix: { mode: "spotlight", focusedPartId: "p_a", mutedPartIds: [] },
    });
    expect(mixRes.state.transport).toBe("playing");
    const applyMix = mixRes.effects.find((e) => e.type === "ApplyMix");
    expect(applyMix?.type).toBe("ApplyMix");
    if (applyMix?.type === "ApplyMix") {
      expect(applyMix.targets.find((t) => t.partId === "p_s")!.partMixGain).toBe(
        SPOTLIGHT_NON_FOCUSED_GAIN
      );
    }

    const stageRes = session.dispatch({
      type: "SetStagePosition",
      partId: "p_s",
      position: { x: 1.0, y: 0.0 },
    });
    expect(stageRes.state.transport).toBe("playing");
    expect(stageRes.effects[0]).toMatchObject({ type: "ApplyStagePosition", partId: "p_s" });

    const audRes = session.dispatch({
      type: "AuditionChord",
      pitches: [67, 63, 58, 51, 67],
      partRole: "soprano",
    });
    expect(audRes.state.transport).toBe("playing");
    const audEff = audRes.effects[0];
    expect(audEff?.type).toBe("PlayAuditionChord");
    if (audEff?.type === "PlayAuditionChord") {
      expect(audEff.commands).toHaveLength(4);
    }
  });

  it("enforces zero-mutation on all domain error codes and idempotent Dispose", () => {
    const session = createSession(true);
    session.dispatch({ type: "LoadPlan", plan: makeSatbPlan(1, 2) });

    expect(() =>
      session.dispatch({ type: "RequestPlay", fromSec: Number.NaN })
    ).toThrowError(PlaybackDomainError);
    expect(() =>
      session.dispatch({ type: "SetLoopBracket", loop: { startMeasureIndex: 3, endMeasureIndex: 1 } })
    ).toThrowError(PlaybackDomainError);
    expect(() =>
      session.dispatch({
        type: "SetTempoTrainer",
        config: { rateBps: 4000, rampStepBps: 0 },
        clockNowSec: 0,
      })
    ).toThrowError(PlaybackDomainError);
    expect(() =>
      session.dispatch({ type: "SetStagePosition", partId: "", position: { x: 0.5, y: 0.5 } })
    ).toThrowError(PlaybackDomainError);
    expect(() =>
      session.dispatch({ type: "AuditionChord", pitches: [12] })
    ).toThrowError(PlaybackDomainError);

    expect(session.loadedRevision).toBe(1);

    const d1 = session.dispatch({ type: "Dispose" });
    expect(d1.state.internalTransport).toBe("disposed");
    expect(session.dispatch({ type: "Dispose" }).effects).toEqual([]);
    expect(() => session.dispatch({ type: "Stop" })).toThrowError(PlaybackDomainError);
  });
});
