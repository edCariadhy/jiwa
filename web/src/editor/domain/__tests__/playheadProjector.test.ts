import { describe, expect, it } from "vitest";
import type { HistoryMeta, PlaybackPlan, RenderedScore, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import {
  PlayheadInterpolationStrategy,
  resolvePreferredPlayheadStaffId,
} from "../playheadProjector";

const HIST: HistoryMeta = {
  revision: 1,
  cleanRevision: 1,
  isDirty: false,
  canUndo: false,
  canRedo: false,
};

function makeFixture3ARendered(): RenderedScore {
  return {
    pages: [{ pageIndex: 0, viewBox: "0 0 800 400", width: 800, height: 400, svgMarkup: "<svg/>" }],
    events: new Map([
      [
        "ev_s1",
        {
          eventId: "ev_s1",
          partId: "p_1",
          staffId: "staff_1",
          voiceId: "v_1",
          measureId: "m_1",
          staffN: 1,
          layerN: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 130, y: 40, width: 20, height: 30 },
          anchorX: 140,
          noteheadCenterY: 55,
          staffTop: 40,
          staffBottom: 80,
        },
      ],
      [
        "ev_a1",
        {
          eventId: "ev_a1",
          partId: "p_2",
          staffId: "staff_2",
          voiceId: "v_2",
          measureId: "m_1",
          staffN: 2,
          layerN: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 210, y: 120, width: 20, height: 30 },
          anchorX: 220,
          noteheadCenterY: 135,
          staffTop: 120,
          staffBottom: 160,
        },
      ],
    ]),
    measures: new Map([
      [
        "m_1",
        {
          measureId: "m_1",
          measureNumber: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 100, y: 40, width: 400, height: 120 },
          contentStartX: 100,
          contentEndX: 500,
          mNumBBox: null,
          staffTop: 40,
          staffBottom: 160,
        },
      ],
    ]),
    staves: [
      { partId: "p_1", staffId: "staff_1", staffN: 1, pageIndex: 0, systemIndex: 0, staffTop: 40, staffBottom: 80, leftX: 100, rightX: 500 },
      { partId: "p_2", staffId: "staff_2", staffN: 2, pageIndex: 0, systemIndex: 0, staffTop: 120, staffBottom: 160, leftX: 100, rightX: 500 },
    ],
    systems: [
      { pageIndex: 0, systemIndex: 0, bbox: { x: 100, y: 40, width: 400, height: 120 }, firstMeasureId: "m_1", lastMeasureId: "m_1" },
    ],
    staffNByStaffId: new Map([["staff_1", 1], ["staff_2", 2]]),
    renderDurationMs: 2,
  };
}

function makePlan(durationSec = 2.0, beatDurationSec = 0.5): PlaybackPlan {
  return {
    scoreRevision: 1,
    tempoBpm: 120,
    totalDurationBeat: { num: 2, den: 1 },
    totalDurationSec: 10.0,
    events: [],
    measureSpans: [
      {
        measureId: "m_1",
        measureIndex: 0,
        measureNumber: 1,
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: 0.0,
        durationSec,
        beatDurationSec,
      },
      {
        measureId: "m_1",
        measureIndex: 0,
        measureNumber: 1,
        startBeat: { num: 2, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: 8.0,
        durationSec,
        beatDurationSec,
      },
    ],
    playheadSpans: [],
  };
}

function makeTwoPartScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Playhead Test", composer: "Test" },
    measureMap: [{ measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_1",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [{ staffId: "staff_1", clef: "treble", measures: [{ measureId: "m_1", voices: [{ voiceId: "v_1", events: [] }] }] }],
      },
      {
        partId: "p_2",
        name: "Alto",
        shortName: "A",
        role: "alto",
        staves: [{ staffId: "staff_2", clef: "treble", measures: [{ measureId: "m_1", voices: [{ voiceId: "v_2", events: [] }] }] }],
      },
    ],
    spans: [],
  };
}

describe("PlayheadInterpolationStrategy beat-click projection (AC-3)", () => {
  it("snaps strictly to activeHit.anchorX with zero gliding across progressInEvent 0.05 and 0.85 (M3.1)", () => {
    const rendered = makeFixture3ARendered();
    const plan = makePlan();

    const early = PlayheadInterpolationStrategy.project(
      {
        timeSec: 0.1,
        effectiveRateBps: 10000,
        activeMeasureId: "m_1",
        activeEventIdsByStaff: { staff_1: "ev_s1", staff_2: "ev_a1" },
        progressInMeasure: 0.05,
        activeEventId: "ev_s1",
        progressInEvent: 0.05,
      },
      rendered,
      plan,
    )!;
    const late = PlayheadInterpolationStrategy.project(
      {
        timeSec: 0.8,
        effectiveRateBps: 10000,
        activeMeasureId: "m_1",
        activeEventIdsByStaff: { staff_1: "ev_s1", staff_2: "ev_a1" },
        progressInMeasure: 0.4,
        activeEventId: "ev_s1",
        progressInEvent: 0.85,
      },
      rendered,
      plan,
    )!;

    expect(early.x).toBe(140);
    expect(late.x).toBe(140);
    expect(early.measureId).toBe("m_1");
    expect(early.barGlow).toEqual({ x: 100, y: 28, width: 400, height: 144 });
  });

  it("prefers preferredStaffId when present and falls back to activeEventId when missing (M3.2)", () => {
    const rendered = makeFixture3ARendered();
    const plan = makePlan();
    const frame = {
      timeSec: 0.2,
      effectiveRateBps: 10000,
      activeMeasureId: "m_1",
      activeEventIdsByStaff: { staff_1: "ev_s1", staff_2: "ev_a1" },
      progressInMeasure: 0.1,
      activeEventId: "ev_s1",
      progressInEvent: 0.2,
    };

    const preferred = PlayheadInterpolationStrategy.project(frame, rendered, plan, false, "staff_2")!;
    expect(preferred.x).toBe(220);

    const missing = PlayheadInterpolationStrategy.project(frame, rendered, plan, false, "staff_9")!;
    expect(missing.x).toBe(140);
  });

  it("quantizes measure fallback to discrete beat steps and respects 3/4 meter vs missing-span 4-beat default (M3.3, M3.5)", () => {
    const rendered = makeFixture3ARendered();
    const plan44 = makePlan(2.0, 0.5);

    const b0a = PlayheadInterpolationStrategy.project(
      { timeSec: 0.24, effectiveRateBps: 10000, activeMeasureId: "m_1", activeEventIdsByStaff: {}, progressInMeasure: 0.12, activeEventId: null, progressInEvent: 0 },
      rendered,
      plan44,
    )!;
    const b0b = PlayheadInterpolationStrategy.project(
      { timeSec: 0.42, effectiveRateBps: 10000, activeMeasureId: "m_1", activeEventIdsByStaff: {}, progressInMeasure: 0.21, activeEventId: null, progressInEvent: 0 },
      rendered,
      plan44,
    )!;
    const b1 = PlayheadInterpolationStrategy.project(
      { timeSec: 0.52, effectiveRateBps: 10000, activeMeasureId: "m_1", activeEventIdsByStaff: {}, progressInMeasure: 0.26, activeEventId: null, progressInEvent: 0 },
      rendered,
      plan44,
    )!;

    expect(b0a.beatIndex).toBe(0);
    expect(b0b.beatIndex).toBe(0);
    expect(b0a.x).toBe(100);
    expect(b0b.x).toBe(100);
    expect(b1.beatIndex).toBe(1);
    expect(b1.x).toBe(200);

    // 3/4 meter: 3 beats over [100..500]
    const plan34 = makePlan(1.5, 0.5);
    const beat2Of3 = PlayheadInterpolationStrategy.project(
      { timeSec: 1.1, effectiveRateBps: 10000, activeMeasureId: "m_1", activeEventIdsByStaff: {}, progressInMeasure: 0.7, activeEventId: null, progressInEvent: 0 },
      rendered,
      plan34,
    )!;
    expect(beat2Of3.beatIndex).toBe(2);
    expect(beat2Of3.x).toBeCloseTo(100 + (400 * 2) / 3, 6);

    // Missing plan/beatDurationSec defaults to 4 beats
    const nullPlanBeat3 = PlayheadInterpolationStrategy.project(
      { timeSec: 0, effectiveRateBps: 10000, activeMeasureId: "m_1", activeEventIdsByStaff: {}, progressInMeasure: 0.8, activeEventId: null, progressInEvent: 0 },
      rendered,
      null,
    )!;
    expect(nullPlanBeat3.beatIndex).toBe(3);
    expect(nullPlanBeat3.x).toBe(400);
  });

  it("emits repeat-pass-distinct onsetKey values for repeated measures (M3.4)", () => {
    const rendered = makeFixture3ARendered();
    const plan = makePlan(2.0, 0.5);

    const pass1 = PlayheadInterpolationStrategy.project(
      { timeSec: 0.0, effectiveRateBps: 10000, activeMeasureId: "m_1", activeEventIdsByStaff: {}, progressInMeasure: 0, activeEventId: null, progressInEvent: 0 },
      rendered,
      plan,
    )!;
    const pass2 = PlayheadInterpolationStrategy.project(
      { timeSec: 8.0, effectiveRateBps: 10000, activeMeasureId: "m_1", activeEventIdsByStaff: {}, progressInMeasure: 0, activeEventId: null, progressInEvent: 0 },
      rendered,
      plan,
    )!;

    expect(pass1.onsetKey).toBeDefined();
    expect(pass2.onsetKey).toBeDefined();
    expect(pass1.onsetKey).not.toBe(pass2.onsetKey);
  });

  it("resolves preferred staff ID strictly for Rehearse Spotlight and Hard Solo postures", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeTwoPartScore(), history: HIST, diagnostics: [] });

    // Arrange mode -> undefined
    expect(resolvePreferredPlayheadStaffId(session.snapshot())).toBeUndefined();

    // Rehearse Full -> undefined
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    expect(resolvePreferredPlayheadStaffId(session.snapshot())).toBeUndefined();

    // Rehearse Spotlight -> focused staff
    session.applyAction({ type: "SetSpotlight", partId: "p_2" });
    expect(resolvePreferredPlayheadStaffId(session.snapshot())).toBe("staff_2");

    // Rehearse Hard Solo -> focused staff
    session.applyAction({ type: "SetHardSolo", partId: "p_2" });
    expect(resolvePreferredPlayheadStaffId(session.snapshot())).toBe("staff_2");

    // Rehearse Missing-One -> undefined
    session.applyAction({ type: "ToggleMissingOne", partId: "p_2" });
    expect(resolvePreferredPlayheadStaffId(session.snapshot())).toBeUndefined();
  });
});
