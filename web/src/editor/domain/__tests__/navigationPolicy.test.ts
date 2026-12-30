import { describe, expect, it } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import { NavigationPolicy } from "../navigationPolicy";

const CLEAN_HIST: HistoryMeta = {
  revision: 1,
  cleanRevision: 1,
  isDirty: false,
  canUndo: false,
  canRedo: false,
};

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 50,
    metadata: { title: "Navigation Fixture", composer: "" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m2", index: 1, timeSignature: { beats: 4, beatType: 4 } },
    ],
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
                    voiceId: "v_s1_m1",
                    events: [
                      { eventId: "e_s1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "C", alter: 0, octave: 5 } },
                      { eventId: "e_s2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "D", alter: 0, octave: 5 } },
                    ],
                  },
                  {
                    voiceId: "v_s2_m1",
                    events: [
                      { eventId: "e_s1_v2", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "A", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_s1_m2",
                    events: [
                      { eventId: "e_s3", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: 0, octave: 5 } },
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
                    voiceId: "v_a1_m1",
                    events: [
                      { eventId: "e_a1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "F", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_a1_m2",
                    events: [
                      { eventId: "e_a2", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "G", alter: 0, octave: 4 } },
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

function bootedSnap() {
  const session = EditorSessionFactory.createBooting();
  session.applyAction({ type: "BootSucceeded", score: makeScore(), history: CLEAN_HIST, diagnostics: [] });
  return session.snapshot();
}

describe("NavigationPolicy", () => {
  it("handles PointerClickEvent, MoveSelection (with paused-transport stop), and MoveBoundary", () => {
    const snap = bootedSnap();
    const clicked = NavigationPolicy.applyAction({ type: "PointerClickEvent", eventId: "e_s1" }, snap);
    expect(clicked.state.substate).toBe("Navigate");
    expect(clicked.state.selection?.primaryEventId).toBe("e_s1");
    expect(clicked.effects).toEqual([{ type: "RenderOverlay" }, { type: "FocusCanvas" }]);

    const paused = { ...clicked.state, transport: "Paused" as const, pausedSec: 1.25, loopRepCount: 2 };
    const moved = NavigationPolicy.applyAction({ type: "MoveSelection", delta: 1 }, paused);
    expect(moved.state.transport).toBe("Stopped");
    expect(moved.state.pausedSec).toBe(0);
    expect(moved.state.loopRepCount).toBe(1);
    expect(moved.state.selection?.primaryEventId).toBe("e_s2");
    expect(moved.effects[0]).toEqual({ type: "StopPlayback" });
    expect(moved.effects.some((e) => e.type === "ScrollEventIntoView" && e.eventId === "e_s2")).toBe(true);

    const byBar = NavigationPolicy.applyAction({ type: "MoveSelection", delta: 1, byMeasure: true }, moved.state);
    expect(byBar.state.selection?.primaryEventId).toBe("e_s3");

    const start = NavigationPolicy.applyAction({ type: "MoveBoundary", boundary: "start" }, byBar.state);
    expect(start.state.selection?.primaryEventId).toBe("e_s1");
    const end = NavigationPolicy.applyAction({ type: "MoveBoundary", boundary: "end" }, start.state);
    expect(end.state.selection?.primaryEventId).toBe("e_s3");
  });

  it("handles StepStaff, ExtendSelection, SelectVerticalSlice, SelectVoicePhrase, PointerDragSelection, and CycleVoiceSlot", () => {
    const snap = bootedSnap();
    const clicked = NavigationPolicy.applyAction({ type: "PointerClickEvent", eventId: "e_s1" }, snap);

    const stepped = NavigationPolicy.applyAction({ type: "StepStaff", delta: 1 }, clicked.state);
    expect(stepped.state.cursor.staffId).toBe("s_a");
    expect(stepped.state.selection?.primaryEventId).toBe("e_a1");

    const extended = NavigationPolicy.applyAction({ type: "ExtendSelection", axis: "horizontal", delta: 1 }, clicked.state);
    expect(extended.state.selection?.resolveEventIds(snap.score!)).toEqual(["e_s1", "e_s2"]);

    const slice = NavigationPolicy.applyAction({ type: "SelectVerticalSlice" }, clicked.state);
    expect(slice.state.selection?.resolveEventIds(snap.score!)).toContain("e_a1");

    const phrase = NavigationPolicy.applyAction({ type: "SelectVoicePhrase" }, clicked.state);
    expect(phrase.state.selection?.resolveEventIds(snap.score!)).toEqual(["e_s1", "e_s2"]);

    const dragged = NavigationPolicy.applyAction(
      { type: "PointerDragSelection", staffIndices: [0, 1], startEventId: "e_s1", endEventId: "e_a1" },
      clicked.state,
    );
    expect(dragged.state.selection?.resolveEventIds(snap.score!)).toContain("e_s1");
    expect(dragged.state.selection?.resolveEventIds(snap.score!)).toContain("e_a1");

    const cycled = NavigationPolicy.applyAction({ type: "CycleVoiceSlot" }, clicked.state);
    expect(cycled.state.cursor.voiceSlot).toBe(1);

    const singleVoice = NavigationPolicy.applyAction({ type: "PointerClickEvent", eventId: "e_s3" }, clicked.state);
    const noCycle = NavigationPolicy.applyAction({ type: "CycleVoiceSlot" }, singleVoice.state);
    expect(noCycle.state.cursor.voiceSlot).toBe(0);
    expect(noCycle.effects[0]?.type).toBe("AnnouncePolite");
  });

  it("returns unchanged snapshot with zero effects when score is null", () => {
    const empty = EditorSessionFactory.createBooting().snapshot();
    const res = NavigationPolicy.applyAction({ type: "MoveSelection", delta: 1 }, empty);
    expect(res.state).toBe(empty);
    expect(res.effects).toEqual([]);
  });
});
