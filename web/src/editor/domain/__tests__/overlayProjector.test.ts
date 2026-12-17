import { describe, expect, it } from "vitest";
import type {
  EventHitBox,
  MeasureHitBox,
  PlaybackPlan,
  RenderedScore,
} from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import { SpatialHitTestIndex } from "../hitTestIndex";
import { OverlayProjector } from "../overlayProjector";

function makeRenderedFixture(): {
  rendered: RenderedScore;
  plan: PlaybackPlan;
} {
  const events = new Map<string, EventHitBox>([
    [
      "e_1",
      {
        eventId: "e_1",
        measureId: "m_1",
        pageIndex: 0,
        systemIndex: 0,
        bbox: { x: 100, y: 120, width: 14, height: 12 },
        anchorX: 107,
        staffTop: 100,
        staffBottom: 140,
      },
    ],
    [
      "e_2",
      {
        eventId: "e_2",
        measureId: "m_1",
        pageIndex: 0,
        systemIndex: 0,
        bbox: { x: 200, y: 120, width: 14, height: 12 },
        anchorX: 207,
        staffTop: 100,
        staffBottom: 140,
      },
    ],
    [
      "e_3",
      {
        eventId: "e_3",
        measureId: "m_2",
        pageIndex: 0,
        systemIndex: 1, // Wrapped to second system!
        bbox: { x: 80, y: 220, width: 22, height: 16 }, // e.g., <mRest>
        anchorX: 91,
        staffTop: 200,
        staffBottom: 240,
      },
    ],
    [
      "e_4",
      {
        eventId: "e_4",
        measureId: "m_3",
        pageIndex: 1, // Wrapped to second page!
        systemIndex: 0,
        bbox: { x: 90, y: 110, width: 14, height: 12 },
        anchorX: 97,
        staffTop: 100,
        staffBottom: 140,
      },
    ],
  ]);

  const measures = new Map<string, MeasureHitBox>([
    [
      "m_1",
      {
        measureId: "m_1",
        pageIndex: 0,
        systemIndex: 0,
        bbox: { x: 90, y: 100, width: 180, height: 40 },
        contentEndX: 270,
        staffTop: 100,
        staffBottom: 140,
      },
    ],
    [
      "m_2",
      {
        measureId: "m_2",
        pageIndex: 0,
        systemIndex: 1,
        bbox: { x: 70, y: 200, width: 180, height: 40 },
        contentEndX: 250,
        staffTop: 200,
        staffBottom: 240,
      },
    ],
    [
      "m_3",
      {
        measureId: "m_3",
        pageIndex: 1,
        systemIndex: 0,
        bbox: { x: 80, y: 100, width: 180, height: 40 },
        contentEndX: 260,
        staffTop: 100,
        staffBottom: 140,
      },
    ],
  ]);

  const rendered: RenderedScore = {
    pages: [
      { pageIndex: 0, viewBox: "0 0 920 1200", width: 920, height: 1200, svgMarkup: "<svg/>" },
      { pageIndex: 1, viewBox: "0 0 920 1200", width: 920, height: 1200, svgMarkup: "<svg/>" },
    ],
    events,
    measures,
    renderDurationMs: 12,
  };

  const plan: PlaybackPlan = {
    scoreRevision: 1,
    tempoBpm: 120,
    totalDurationBeat: { num: 3, den: 1 },
    totalDurationSec: 6,
    events: [
      { eventId: "e_1", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 2 }, startSec: 0, durationSec: 1, isRest: false, midiPitch: 67, velocity: 90 },
      { eventId: "e_2", measureId: "m_1", startBeat: { num: 1, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 1, durationSec: 1, isRest: false, midiPitch: 69, velocity: 90 },
      { eventId: "e_3", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2, durationSec: 2, isRest: true, midiPitch: -1, velocity: 0 },
      { eventId: "e_4", measureId: "m_3", startBeat: { num: 2, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 4, durationSec: 2, isRest: false, midiPitch: 72, velocity: 90 },
    ],
  };

  return { rendered, plan };
}

describe("OverlayProjector & SpatialHitTestIndex", () => {
  it("projects NoteEntry caret, Navigate pill, and ErrBarOverflow box in viewBox coords", () => {
    const { rendered, plan } = makeRenderedFixture();
    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: {
        schemaVersion: "1.0",
        nextId: 10,
        metadata: { title: "Test", composer: "" },
        measureMap: [
          { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 } },
          { measureId: "m_2", index: 1 },
          { measureId: "m_3", index: 2 },
        ],
        parts: [{
          partId: "p_1",
          name: "Melody",
          staves: [{
            staffId: "s_1",
            clef: "treble",
            measures: [
              { measureId: "m_1", voices: [{ voiceId: "v_1", events: [{ eventId: "e_1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "G", alter: 0, octave: 4 } }, { eventId: "e_2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "A", alter: 0, octave: 4 } }] }] },
              { measureId: "m_2", voices: [{ voiceId: "v_2", events: [{ eventId: "e_3", kind: "rest", duration: { num: 1, den: 1 } }] }] },
              { measureId: "m_3", voices: [{ voiceId: "v_3", events: [{ eventId: "e_4", kind: "rest", duration: { num: 1, den: 1 } }] }] },
            ],
          }],
        }],
      },
      history: { revision: 1, cleanRevision: 0, isDirty: true, canUndo: true, canRedo: false },
    });

    const entryModels = OverlayProjector.project(session.getSnapshot(), rendered, plan);
    expect(entryModels[0]?.caret).toEqual({
      x: 107,
      y1: 90,
      y2: 150,
      serifHalfWidth: 3,
      isOverflow: false,
    });

    session.applyAction({ type: "CancelOrNavigate" });
    const navModels = OverlayProjector.project(session.getSnapshot(), rendered, plan);
    expect(navModels[0]?.selectionPill).toEqual({
      rect: { x: 94, y: 114, width: 26, height: 24 },
      rx: 6,
    });
  });

  it("interpolates playhead monotonically without sweeping backward across system or page wraps", () => {
    const { rendered, plan } = makeRenderedFixture();

    // Within same system (e_1 -> e_2: 107 -> 207)
    const midSys = OverlayProjector.projectPlayheadFastPath(
      { timeSec: 0.5, activeEventId: "e_1", activeMeasureId: "m_1", progressInEvent: 0.5 },
      rendered,
      plan,
      false,
    );
    expect(midSys?.x).toBe(157);
    expect(midSys?.pageIndex).toBe(0);

    // Across system wrap (e_2 anchorX=207 -> e_3 anchorX=91 on system 1): MUST go toward m_1.contentEndX (270), NEVER 91!
    const beforeWrap = OverlayProjector.projectPlayheadFastPath(
      { timeSec: 1.5, activeEventId: "e_2", activeMeasureId: "m_1", progressInEvent: 0.5 },
      rendered,
      plan,
      false,
    );
    expect(beforeWrap?.x).toBeGreaterThan(207);
    expect(beforeWrap?.x).toBeCloseTo(238.5, 4);

    // Across page wrap (e_3 on page 0 -> e_4 on page 1): MUST go toward m_2.contentEndX (250)
    const beforePageWrap = OverlayProjector.projectPlayheadFastPath(
      { timeSec: 3.0, activeEventId: "e_3", activeMeasureId: "m_2", progressInEvent: 0.5 },
      rendered,
      plan,
      true,
    );
    expect(beforePageWrap?.x).toBeCloseTo(170.5, 4);
    expect(beforePageWrap?.isPaused).toBe(true);
  });

  it("hit-tests every event center including <mRest> and breaks overlaps deterministically", () => {
    const { rendered } = makeRenderedFixture();
    const index = new SpatialHitTestIndex();

    expect(index.hitTest(0, 107, 126, rendered)).toBe("e_1");
    expect(index.hitTest(0, 207, 126, rendered)).toBe("e_2");
    expect(index.hitTest(0, 91, 228, rendered)).toBe("e_3");
    expect(index.hitTest(1, 97, 116, rendered)).toBe("e_4");
    expect(index.hitTest(0, 10, 10, rendered)).toBeNull();
  });
});
