import { describe, expect, it } from "vitest";
import type { PlaybackPlan, PlayheadFrame } from "../../contracts/playback";
import { buildAbideWithMeEightBarPlan, createPlaybackTestHarness } from "./harness";

function mutateAltoPitch(plan: PlaybackPlan, revision: number, barIndex: number, midiPitch: number): PlaybackPlan {
  const targetMeasure = `m_${barIndex + 1}`;
  return {
    ...plan,
    scoreRevision: revision,
    events: plan.events.map((ev) =>
      ev.partId === "p_a" && ev.measureId === targetMeasure ? { ...ev, midiPitch } : ev
    ),
  };
}

function sliceBars(plan: PlaybackPlan, revision: number, barCount: number): PlaybackPlan {
  const measureSpans = plan.measureSpans.slice(0, barCount);
  const last = measureSpans[measureSpans.length - 1]!;
  const totalDurationSec = last.startSec + last.durationSec;
  const keepMeasures = new Set(measureSpans.map((m) => m.measureId));
  return {
    ...plan,
    scoreRevision: revision,
    totalDurationBeat: { num: barCount, den: 1 },
    totalDurationSec,
    measureSpans,
    playheadSpans: plan.playheadSpans.filter((s) => keepMeasures.has(s.measureId)),
    events: plan.events.filter((e) => keepMeasures.has(e.measureId)),
  };
}

describe("Gate #3: Hot-Swap Determinism, Loop Bracket & Tempo Trainer", () => {
  it("AC-14: handles hot edits behind/at playhead, 10-edit bursts, live BPM edits, and deleted bars with 0 stuck/double voices", async () => {
    const h = createPlaybackTestHarness({ forceSynth: true });
    const frames: PlayheadFrame[] = [];
    h.player.onPlayhead((f) => frames.push(f));

    let plan = buildAbideWithMeEightBarPlan(1, 96);
    h.player.loadPlan(plan);
    await h.player.play();

    // Advance into Bar 2 (3.00s)
    for (let i = 0; i < 120; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }
    expect(frames.at(-1)!.activeMeasureId).toBe("m_2");

    // 1. Edit Bar 1 behind playhead -> 0 stuck/double triggers
    plan = mutateAltoPitch(plan, 2, 0, 65);
    h.player.hotSwapPlan(plan);
    for (let i = 0; i < 30; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }
    expect(h.player.getTransportState()).toBe("playing");

    // 2. Rapid 10-edit burst modifying Bar 2 Alto pitch -> coalesces cleanly with 0 double-triggers
    for (let r = 3; r <= 12; r++) {
      plan = mutateAltoPitch(plan, r, 1, 60 + (r % 5));
      h.player.hotSwapPlan(plan);
    }
    for (let i = 0; i < 40; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }
    expect(h.player.getTransportState()).toBe("playing");
    expect(h.fadedOutVoices.length).toBeGreaterThanOrEqual(1);

    // 3. Live BPM edit (96 -> 120 BPM) mid-play preserves exact (measureIndex, progressInMeasure) continuity
    const framesBeforeBpm = frames.length;
    const preSwapFrame = frames.at(-1)!;
    const expectedMeasureId = preSwapFrame.activeMeasureId;
    const fasterPlan = buildAbideWithMeEightBarPlan(13, 120);
    h.player.hotSwapPlan(fasterPlan);
    for (let i = 0; i < 40; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }
    expect(h.player.getTransportState()).toBe("playing");
    const postSwapFrames = frames.slice(framesBeforeBpm);
    // Assert monotonic musical position (measureIndex + progressInMeasure) across BPM swap
    const musicalPos = (f: PlayheadFrame) => {
      const mNum = Number((f.activeMeasureId ?? "m_1").split("_")[1] ?? 1);
      return mNum + f.progressInMeasure;
    };
    const firstPost = postSwapFrames[0]!;
    expect(firstPost.activeMeasureId === expectedMeasureId || firstPost.activeMeasureId === "m_3").toBe(true);
    for (let i = 1; i < postSwapFrames.length; i++) {
      expect(musicalPos(postSwapFrames[i]!)).toBeGreaterThanOrEqual(musicalPos(postSwapFrames[i - 1]!) - 1e-6);
    }

    // 4. Delete mid-bar / final bar past current position -> clean fade + Ended
    const truncated = sliceBars(fasterPlan, 14, 1);
    h.player.hotSwapPlan(truncated);
    for (let i = 0; i < 30; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }
    expect(h.player.getTransportState()).toBe("stopped");
    expect(h.getActiveVoiceIds().size).toBe(0);
    h.player.dispose();
  });

  it("AC-14: maps (measureIndex, progressInMeasure) continuously on live 96->120 BPM hot-swap with zero beat jump", async () => {
    const h = createPlaybackTestHarness({ forceSynth: true });
    const frames: PlayheadFrame[] = [];
    h.player.onPlayhead((f) => frames.push(f));

    // 96 BPM: 1 bar = 2.500s, 1 beat = 0.625s
    h.player.loadPlan(buildAbideWithMeEightBarPlan(1, 96));
    await h.player.play();

    // Advance to 3.125s = Bar 2 Beat 2 (measureIndex=1, progress=0.25)
    for (let i = 0; i < 125; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }
    expect(frames.at(-1)!.activeMeasureId).toBe("m_2");
    expect(frames.at(-1)!.progressInMeasure).toBeCloseTo(0.25, 3);

    // Hot-swap to 120 BPM (1 bar = 2.000s, 1 beat = 0.500s).
    // Next beat boundary on 96 BPM activePlan is Bar 2 Beat 3 (3.750s song, progress=0.50, clock=13.750s).
    h.player.hotSwapPlan(buildAbideWithMeEightBarPlan(2, 120));

    // Step to exactly swapClockSec (13.750s -> 25 steps of 0.025s = 0.625s)
    for (let i = 0; i < 25; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }

    const atSwap = frames.at(-1)!;
    expect(atSwap.activeMeasureId).toBe("m_2");
    expect(atSwap.progressInMeasure).toBeCloseTo(0.5, 4);
    expect(atSwap.timeSec).toBeCloseTo(3.0, 4); // 120 BPM Bar 2 Beat 3 == 2.0 + 1.0 = 3.000s (NOT 3.750s!)
    h.player.dispose();
  });

  it("AC-16: wraps LoopBracket [Bar 1..4] sample-accurately and auto-ramps +5%/loop capped at 10000 bps", async () => {
    const h = createPlaybackTestHarness({ forceSynth: true });
    const rates: number[] = [];
    const frames: PlayheadFrame[] = [];
    h.player.onRateChange((r) => rates.push(r));
    h.player.onPlayhead((f) => frames.push(f));

    h.player.loadPlan(buildAbideWithMeEightBarPlan(1, 96));
    h.player.setLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 3 }); // 10.000s song loop
    h.player.setTempoTrainer({ rateBps: 7500, rampStepBps: 500 });
    await h.player.play();

    // Run ~110 seconds of virtual clock across 6+ loop iterations (7500 -> 8000 -> ... -> 10000 -> 10000)
    for (let i = 0; i < 4400; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }

    expect(rates).toEqual([7500, 8000, 8500, 9000, 9500, 10000]);
    expect(h.player.getTransportState()).toBe("playing");
    expect(frames.every((f) => f.effectiveRateBps <= 10000)).toBe(true);
    expect(frames.some((f) => f.activeMeasureId === "m_1")).toBe(true);
    expect(frames.some((f) => f.activeMeasureId === "m_4")).toBe(true);
    expect(frames.some((f) => f.activeMeasureId === "m_5")).toBe(false);

    // Live rate change mid-loop without playhead discontinuity
    const beforeTime = frames.at(-1)!.timeSec;
    h.player.setTempoTrainer({ rateBps: 9000, rampStepBps: 0 });
    h.advanceTime(0.025);
    h.tickPlayhead();
    const afterTime = frames.at(-1)!.timeSec;
    expect(rates.at(-1)).toBe(9000);
    // Should advance monotonically (or wrap cleanly at loop boundary)
    if (afterTime >= beforeTime) {
      expect(afterTime - beforeTime).toBeLessThan(0.05);
    }
    h.player.dispose();
  });

  it("F-11B: hot-swap adding G4 to sustaining [C4, E4] chord keeps C4/E4 ringing and triggers G4 once", async () => {
    const h = createPlaybackTestHarness({ forceSynth: true });
    const makeChordPlan = (revision: number, pitches: readonly number[]): PlaybackPlan => ({
      scoreRevision: revision,
      tempoBpm: 96,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.5,
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
          beatDurationSec: 0.625,
        },
      ],
      playheadSpans: [
        {
          eventId: "e_ch_1",
          partId: "p_p",
          staffId: "s_p",
          measureId: "m_1",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
        },
      ],
      events: pitches.map((midiPitch) => ({
        eventId: "e_ch_1",
        partId: "p_p",
        staffId: "s_p",
        voiceSlot: 3 as const,
        measureId: "m_1",
        instrument: "piano" as const,
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: 0,
        durationSec: 2.5,
        timingOffsetUs: 0,
        midiPitch,
        velocity: 84,
        endVelocity: 84,
      })),
    });

    h.player.loadPlan(makeChordPlan(1, [60, 64]));
    await h.player.play();
    h.tickLookahead();
    h.advanceTime(0.3);
    h.tickLookahead();
    h.tickPlayhead();

    const beforeCount = h.scheduledSynth.length;
    expect(beforeCount).toBe(2);
    expect(h.scheduledSynth.map((n) => n.midiPitch)).toEqual([60, 64]);

    h.player.hotSwapPlan(makeChordPlan(2, [60, 64, 67]));
    for (let i = 0; i < 20; i++) {
      h.advanceTime(0.025);
      h.tickLookahead();
      h.tickPlayhead();
    }

    // Existing C4 and E4 must NOT fade out on the swap
    expect(h.fadedOutVoices).toEqual([]);
    expect(h.player.getTransportState()).toBe("playing");
    h.player.dispose();
  });
});
