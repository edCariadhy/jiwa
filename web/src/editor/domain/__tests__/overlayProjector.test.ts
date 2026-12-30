import { describe, expect, it } from "vitest";
import type { HistoryMeta, PlaybackPlan, RenderedScore, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import { GhostDiffPolicy } from "../ghostDiffPolicy";
import { SpatialHitTestIndex } from "../hitTestIndex";
import { OverlayProjector, PlayheadInterpolationStrategy } from "../overlayProjector";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Test", composer: "" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [
          {
            staffId: "s_s",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_s1",
                    events: [
                      { eventId: "e_s1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "C", alter: 0, octave: 5 } },
                      { eventId: "e_s2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "D", alter: 0, octave: 5 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        partId: "p_a",
        name: "Alto",
        shortName: "A",
        role: "alto",
        staves: [
          {
            staffId: "s_a",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_a1",
                    events: [
                      { eventId: "e_a1", kind: "rest", duration: { num: 1, den: 2 } },
                      { eventId: "e_a2", kind: "rest", duration: { num: 1, den: 2 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    spans: [],
  };
}

function makeRendered(): RenderedScore {
  return {
    pages: [{ pageIndex: 0, viewBox: "0 0 1000 400", width: 1000, height: 400, svgMarkup: "<svg/>" }],
    events: new Map([
      [
        "e_s1",
        {
          eventId: "e_s1",
          partId: "p_s",
          staffId: "s_s",
          voiceId: "v_s1",
          measureId: "m1",
          staffN: 1,
          layerN: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 100, y: 40, width: 20, height: 30 },
          anchorX: 110,
          noteheadCenterY: 52,
          staffTop: 40,
          staffBottom: 80,
        },
      ],
      [
        "e_s2",
        {
          eventId: "e_s2",
          partId: "p_s",
          staffId: "s_s",
          voiceId: "v_s1",
          measureId: "m1",
          staffN: 1,
          layerN: 1,
          pageIndex: 0,
          systemIndex: 1,
          bbox: { x: 80, y: 200, width: 20, height: 30 },
          anchorX: 90,
          noteheadCenterY: 212,
          staffTop: 200,
          staffBottom: 240,
        },
      ],
    ]),
    measures: new Map([
      [
        "m1",
        {
          measureId: "m1",
          measureNumber: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 50, y: 40, width: 300, height: 120 },
          contentStartX: 80,
          contentEndX: 350,
          mNumBBox: { x: 50, y: 20, width: 20, height: 14 },
          staffTop: 40,
          staffBottom: 160,
        },
      ],
    ]),
    staves: [
      { partId: "p_s", staffId: "s_s", staffN: 1, pageIndex: 0, systemIndex: 0, staffTop: 40, staffBottom: 80, leftX: 50, rightX: 350 },
      { partId: "p_a", staffId: "s_a", staffN: 2, pageIndex: 0, systemIndex: 0, staffTop: 120, staffBottom: 160, leftX: 50, rightX: 350 },
    ],
    systems: [
      { pageIndex: 0, systemIndex: 0, bbox: { x: 50, y: 40, width: 300, height: 120 }, firstMeasureId: "m1", lastMeasureId: "m1" },
    ],
    staffNByStaffId: new Map([["s_s", 1], ["s_a", 2]]),
    renderDurationMs: 4,
  };
}

describe("OverlayProjector & SpatialHitTestIndex", () => {
  it("projects Amber Tessitura Halos, hover-only Hairlines, Shadow Rhythm, and suppresses all in Rehearse (AC-12)", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    const rendered = makeRendered();
    session.applyAction({
      type: "BootSucceeded",
      score,
      history: HIST,
      diagnostics: [
        {
          id: "d1",
          code: "TESSITURA_HIGH",
          severity: "warning",
          message: "High C6",
          eventIds: ["e_s1"],
          partIds: ["p_s"],
          measureId: "m1",
        },
        {
          id: "d2",
          code: "PARALLEL_FIFTH",
          severity: "warning",
          message: "Parallel 5th",
          eventIds: ["e_s1", "e_s2"],
          partIds: ["p_s"],
          measureId: "m1",
        },
      ],
    });

    // Step to Alto to see Shadow Rhythm stems
    session.applyAction({ type: "StepStaff", delta: 1 });
    const arrangeModel = OverlayProjector.project(session.snapshot(), rendered, null)[0]!;
    expect(arrangeModel.tessituraHalos[0]).toMatchObject({ cx: 110, cy: 52 });
    expect(arrangeModel.voiceLeadingHairlines).toHaveLength(0);
    expect(arrangeModel.shadowStems.map((s) => s.opacity)).toEqual([0.55, 0.30]);

    // Hover e_s1 -> reveals Parallel 5th hairline
    session.applyAction({ type: "PointerHoverEvent", eventId: "e_s1" });
    const hoveredModel = OverlayProjector.project(session.snapshot(), rendered, null)[0]!;
    expect(hoveredModel.voiceLeadingHairlines).toHaveLength(1);
    expect(hoveredModel.voiceLeadingHairlines[0]?.label).toBe("∥5");

    // Rehearse posture suppresses 100% of Arrange & Linter overlays
    session.applyAction({ type: "TogglePosture" });
    const rehearseModel = OverlayProjector.project(session.snapshot(), rendered, null)[0]!;
    expect(rehearseModel.caret).toBeNull();
    expect(rehearseModel.selectionRects).toHaveLength(0);
    expect(rehearseModel.shadowStems).toHaveLength(0);
    expect(rehearseModel.tessituraHalos).toHaveLength(0);
    expect(rehearseModel.voiceLeadingHairlines).toHaveLength(0);
  });

  it("clamps Playhead interpolation to contentEndX across system wraps", () => {
    const rendered = makeRendered();
    const plan: PlaybackPlan = {
      scoreRevision: 1,
      tempoBpm: 100,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.4,
      events: [],
      measureSpans: [],
      playheadSpans: [
        { eventId: "e_s1", partId: "p_s", staffId: "s_s", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 2 }, startSec: 0, durationSec: 1.2 },
        { eventId: "e_s2", partId: "p_s", staffId: "s_s", measureId: "m1", startBeat: { num: 1, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 1.2, durationSec: 1.2 },
      ],
    };

    const geom = PlayheadInterpolationStrategy.project(
      {
        timeSec: 0.6,
        effectiveRateBps: 10000,
        activeMeasureId: "m1",
        activeEventIdsByStaff: { s_s: "e_s1" },
        progressInMeasure: 0.5,
        activeEventId: "e_s1",
        progressInEvent: 0.5,
      },
      rendered,
      plan,
    )!;
    // Beat-clicking playhead snaps strictly to activeHit.anchorX (110) with active-bar glow
    expect(geom.x).toBe(110);
    expect(geom.y1).toBe(28);
    expect(geom.y2).toBe(172);
    expect(geom.measureId).toBe("m1");
    expect(geom.barGlow).toEqual({ x: 50, y: 28, width: 300, height: 144 });
    expect(geom.onsetKey).toBe("m1@0:e_s1");
  });

  it("performs 0-WASM hit-testing for events, measure numbers, staves, and 2D drag rects", () => {
    const index = SpatialHitTestIndex.fromRendered(makeRendered());
    expect(index.hitTestEvent(0, 110, 52)?.eventId).toBe("e_s1");
    expect(index.hitTestMeasureNumber(0, 58, 26)?.measureId).toBe("m1");
    expect(index.hitTestStaff(0, 120, 140)?.staffId).toBe("s_a");
    expect(index.selectEventsInRect(0, { x: 95, y: 35, width: 30, height: 40 }).map((e) => e.eventId)).toEqual(["e_s1"]);
  });

  it("F-12B/F-12N1: skips soprano grace notes in OverlayProjector.projectShadowRhythm (no duplicate stems)", () => {
    const base = makeScore();
    const scoreWithGrace: ScoreDTO = {
      ...base,
      parts: base.parts.map((p) =>
        p.role !== "soprano"
          ? p
          : {
              ...p,
              staves: p.staves.map((st) => ({
                ...st,
                measures: st.measures.map((m) => ({
                  ...m,
                  voices: m.voices.map((v) => ({
                    ...v,
                    events: [
                      {
                        eventId: "e_g1",
                        kind: "note" as const,
                        duration: { num: 0, den: 1 },
                        pitch: { step: "D" as const, alter: 0, octave: 5 },
                        grace: { kind: "acciaccatura" as const, displayDuration: { num: 1, den: 8 } },
                      },
                      ...v.events,
                    ],
                  })),
                })),
              })),
            },
      ),
    };
    const baseRendered = makeRendered();
    const renderedWithGrace: RenderedScore = {
      ...baseRendered,
      events: new Map([
        ...baseRendered.events,
        [
          "e_g1",
          {
            eventId: "e_g1",
            partId: "p_s",
            staffId: "s_s",
            voiceId: "v_s1",
            measureId: "m1",
            staffN: 1,
            layerN: 1,
            pageIndex: 0,
            systemIndex: 0,
            bbox: { x: 82, y: 40, width: 14, height: 24 },
            anchorX: 89,
            noteheadCenterY: 50,
            staffTop: 40,
            staffBottom: 80,
          },
        ],
      ]),
    };

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: scoreWithGrace, history: HIST, diagnostics: [] });
    session.applyAction({ type: "StepStaff", delta: 1 });
    const model = OverlayProjector.project(session.snapshot(), renderedWithGrace, null)[0]!;
    expect(model.shadowStems.map((s) => s.x)).toEqual([110, 90]);
  });

  it("WR-4: matches repeated playheadSpans occurrence by frame.timeSec and clamps endX across volta-skip boundaries", () => {
    const base = makeRendered();
    // m1 has e_s1 (anchorX 110) followed by e_v1 (anchorX 200) on pass 1, and e_s1 followed by m2/e_v2 (anchorX 420) on pass 2.
    const rendered: RenderedScore = {
      ...base,
      events: new Map([
        ...base.events,
        [
          "e_v1",
          {
            eventId: "e_v1",
            partId: "p_s",
            staffId: "s_s",
            voiceId: "v_s1",
            measureId: "m1",
            staffN: 1,
            layerN: 1,
            pageIndex: 0,
            systemIndex: 0,
            bbox: { x: 190, y: 40, width: 20, height: 30 },
            anchorX: 200,
            noteheadCenterY: 52,
            staffTop: 40,
            staffBottom: 80,
          },
        ],
        [
          "e_v2",
          {
            eventId: "e_v2",
            partId: "p_s",
            staffId: "s_s",
            voiceId: "v_s1",
            measureId: "m2",
            staffN: 1,
            layerN: 1,
            pageIndex: 0,
            systemIndex: 0,
            bbox: { x: 410, y: 40, width: 20, height: 30 },
            anchorX: 420,
            noteheadCenterY: 52,
            staffTop: 40,
            staffBottom: 80,
          },
        ],
      ]),
    };
    const plan: PlaybackPlan = {
      scoreRevision: 2,
      tempoBpm: 120,
      totalDurationBeat: { num: 2, den: 1 },
      totalDurationSec: 4.0,
      events: [],
      measureSpans: [],
      playheadSpans: [
        // Pass 1: e_s1 [0..1] -> e_v1 (same measure m1) [1..2]
        { eventId: "e_s1", partId: "p_s", staffId: "s_s", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 2 }, startSec: 0, durationSec: 1 },
        { eventId: "e_v1", partId: "p_s", staffId: "s_s", measureId: "m1", startBeat: { num: 1, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 1, durationSec: 1 },
        // Pass 2: e_s1 [2..3] -> e_v2 (different measure m2, skipping volta 1) [3..4]
        { eventId: "e_s1", partId: "p_s", staffId: "s_s", measureId: "m1", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 2 }, startSec: 2, durationSec: 1 },
        { eventId: "e_v2", partId: "p_s", staffId: "s_s", measureId: "m2", startBeat: { num: 3, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 3, durationSec: 1 },
      ],
    };

    // Pass 1 at t=0.5 snaps strictly to e_s1 anchorX (110) with pass-1 onsetKey
    const pass1 = PlayheadInterpolationStrategy.project(
      {
        timeSec: 0.5,
        effectiveRateBps: 10000,
        activeMeasureId: "m1",
        activeEventIdsByStaff: { s_s: "e_s1" },
        progressInMeasure: 0.25,
        activeEventId: "e_s1",
        progressInEvent: 0.5,
      },
      rendered,
      plan,
    )!;
    expect(pass1.x).toBe(110);

    // Pass 2 at t=2.5 snaps strictly to e_s1 anchorX (110) with a distinct repeat-pass onsetKey
    const pass2 = PlayheadInterpolationStrategy.project(
      {
        timeSec: 2.5,
        effectiveRateBps: 10000,
        activeMeasureId: "m1",
        activeEventIdsByStaff: { s_s: "e_s1" },
        progressInMeasure: 0.25,
        activeEventId: "e_s1",
        progressInEvent: 0.5,
      },
      rendered,
      plan,
    )!;
    expect(pass2.x).toBe(110);
    expect(pass1.onsetKey).toBeDefined();
    expect(pass2.onsetKey).toBeDefined();
    expect(pass1.onsetKey).not.toBe(pass2.onsetKey);
  });

  it("projects ghostDiff in Arrange and emits strictly empty ghostDiff in Rehearse (AC-7, AC-11)", () => {
    const score = makeScore();
    const proposed: ScoreDTO = {
      ...score,
      parts: [
        {
          ...score.parts[0]!,
          staves: [
            {
              staffId: "s_s",
              clef: "treble",
              measures: [
                {
                  measureId: "m1",
                  voices: [
                    {
                      voiceId: "v_s1_new",
                      events: [
                        { eventId: "e_new1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "E", alter: 0, octave: 5 } },
                        { eventId: "e_new2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "D", alter: 0, octave: 5 } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        score.parts[1]!,
      ],
    };
    const diff = GhostDiffPolicy.computeDiff(
      score, proposed, { kind: "commands", commands: [{ type: "TransposeEvent", measureId: "m1", voiceId: "v_s1", eventId: "e_s1", diatonicSteps: 2 }] }, [], false,
    );
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: HIST, diagnostics: [] });
    const arrangeSnap = { ...session.snapshot(), ghostDiff: diff };
    const arrangePages = OverlayProjector.project(arrangeSnap, makeRendered(), null);
    expect(arrangePages[0]?.ghostDiff?.markers).toHaveLength(1);
    expect(arrangePages[0]?.ghostDiff?.markers[0]?.status).toBe("modified");

    const rehearsePages = OverlayProjector.project({ ...arrangeSnap, posture: "rehearse" }, makeRendered(), null);
    expect(rehearsePages[0]?.ghostDiff?.markers).toEqual([]);
    expect(rehearsePages[0]?.ghostDiff?.removedMeasures).toEqual([]);
    expect(rehearsePages[0]?.ghostDiff?.appendedStub).toBeNull();
  });
});
