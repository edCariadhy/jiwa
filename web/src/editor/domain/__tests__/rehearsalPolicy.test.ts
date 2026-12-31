import { describe, expect, it } from "vitest";
import type { PlayheadFrame, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import {
  CanOpenPopoverSpec,
  LOOP_WRAP_DROP_SEC,
  RehearsalPolicy,
} from "../rehearsalPolicy";
import { DIVISI_ARC_DEFAULTS, RehearsalState } from "../rehearsalState";

function makeScore(partCount: 4 | 8, measureCount = 8): ScoreDTO {
  const roster =
    partCount === 8
      ? ([
          ["p_1", "Soprano 1", "S1", "soprano"],
          ["p_2", "Soprano 2", "S2", "soprano"],
          ["p_3", "Alto 1", "A1", "alto"],
          ["p_4", "Alto 2", "A2", "alto"],
          ["p_5", "Tenor 1", "T1", "tenor"],
          ["p_6", "Tenor 2", "T2", "tenor"],
          ["p_7", "Bass 1", "B1", "bass"],
          ["p_8", "Bass 2", "B2", "bass"],
        ] as const)
      : ([
          ["p_1", "Soprano", "S", "soprano"],
          ["p_2", "Alto", "A", "alto"],
          ["p_3", "Tenor", "T", "tenor"],
          ["p_4", "Bass", "B", "bass"],
        ] as const);

  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "Rehearsal Fixture", composer: "Test" },
    measureMap: Array.from({ length: measureCount }, (_, i) => ({
      measureId: `m${i + 1}`,
      index: i,
      timeSignature: { beats: 4, beatType: 4 },
      tempo: { beatUnit: { num: 1, den: 4 }, bpm: 96 },
    })),
    parts: roster.map(([partId, name, shortName, role], idx) => ({
      partId,
      name,
      shortName,
      role,
      staves: [
        {
          staffId: `s_${idx + 1}`,
          clef: role === "bass" ? "bass" : role === "tenor" ? "treble-8vb" : "treble",
          measures: Array.from({ length: measureCount }, (_, m) => ({
            measureId: `m${m + 1}`,
            voices: [{ voiceId: `v_${idx + 1}_${m + 1}`, events: [] }],
          })),
        },
      ],
    })),
    spans: [],
  };
}

function makeFrame(timeSec: number): PlayheadFrame {
  return {
    timeSec,
    effectiveRateBps: 10000,
    activeMeasureId: "m1",
    activeEventIdsByStaff: {},
    progressInMeasure: 0,
    activeEventId: null,
    progressInEvent: 0,
  };
}

function bootedSnapshot(posture: "arrange" | "rehearse" = "rehearse", score: ScoreDTO | null = makeScore(4)) {
  const base = EditorSessionFactory.createBooting().snapshot();
  return {
    ...base,
    posture,
    substate: score ? "Navigate" as const : "EmptyPresetPicker" as const,
    score,
    rehearsal: score ? RehearsalState.createDefault(score, false) : base.rehearsal,
  };
}

describe("RehearsalPolicy loop-wrap counting (AC-1)", () => {
  it("exposes LOOP_WRAP_DROP_SEC = 0.05 and enforces strict > 0.05 wrap threshold (M1.1, M1.2)", () => {
    expect(LOOP_WRAP_DROP_SEC).toBe(0.05);
    const loopSnap = {
      ...bootedSnapshot("rehearse"),
      transport: "Playing" as const,
      rehearsal: RehearsalState.createDefault(makeScore(4)).withLoopBracket({
        startMeasureIndex: 0,
        endMeasureIndex: 0,
      }),
      activePlayheadFrame: makeFrame(1.05),
      loopRepCount: 1,
    };

    // Exact 0.05 drop MUST NOT increment (kills >= 0.05 mutant M1.1).
    expect(RehearsalPolicy.resolveLoopRepCountOnTick(loopSnap, makeFrame(1.00))).toBe(1);
    // Floating-point exact boundary check: 2.05 - 2.00 <= 0.05
    expect(
      RehearsalPolicy.resolveLoopRepCountOnTick(
        { ...loopSnap, activePlayheadFrame: makeFrame(2.05) },
        makeFrame(2.00),
      ),
    ).toBe(1);

    // 0.051 drop MUST increment by 1 (M1.2).
    expect(
      RehearsalPolicy.resolveLoopRepCountOnTick(
        { ...loopSnap, activePlayheadFrame: makeFrame(1.051) },
        makeFrame(1.00),
      ),
    ).toBe(2);
  });

  it("increments from PlayheadFrame.timeSec even with ramp off (M1.3, M1.4) and ignores non-Playing / loop-off (M1.6)", () => {
    const score = makeScore(4);
    const activeReh = RehearsalState.createDefault(score).withLoopBracket({
      startMeasureIndex: 0,
      endMeasureIndex: 0,
    });
    expect(activeReh.tempoTrainer.rampStepBps).toBe(0);

    const playing = {
      ...bootedSnapshot("rehearse", score),
      transport: "Playing" as const,
      rehearsal: activeReh,
      activePlayheadFrame: makeFrame(2.45),
      loopRepCount: 1,
    };
    expect(RehearsalPolicy.resolveLoopRepCountOnTick(playing, makeFrame(2.41))).toBe(1);
    expect(RehearsalPolicy.resolveLoopRepCountOnTick(playing, makeFrame(0.05))).toBe(2);
    expect(
      RehearsalPolicy.resolveLoopRepCountOnTick(
        { ...playing, activePlayheadFrame: makeFrame(2.48), loopRepCount: 2 },
        makeFrame(0.02),
      ),
    ).toBe(3);

    // No prior frame cannot wrap.
    expect(
      RehearsalPolicy.resolveLoopRepCountOnTick({ ...playing, activePlayheadFrame: null }, makeFrame(0.02)),
    ).toBe(1);
    // Paused / Stopped ignore backward timeSec (M1.6).
    expect(
      RehearsalPolicy.resolveLoopRepCountOnTick({ ...playing, transport: "Paused" }, makeFrame(0.02)),
    ).toBe(1);
    expect(
      RehearsalPolicy.resolveLoopRepCountOnTick({ ...playing, transport: "Stopped" }, makeFrame(0.02)),
    ).toBe(1);
    // Loop off ignores backward timeSec.
    expect(
      RehearsalPolicy.resolveLoopRepCountOnTick(
        { ...playing, rehearsal: activeReh.withLoopBracket(null) },
        makeFrame(0.02),
      ),
    ).toBe(1);
  });
});

describe("RehearsalPolicy popover rules & share actions (AC-3)", () => {
  it("evaluates CanOpenPopoverSpec across posture and score availability", () => {
    const spec = new CanOpenPopoverSpec();
    const score = makeScore(4);

    expect(spec.isSatisfiedBy({ score: null, posture: "arrange", popover: "share-sheet" })).toBe(false);
    expect(spec.isSatisfiedBy({ score: null, posture: "rehearse", popover: "loop-stepper" })).toBe(false);
    expect(spec.isSatisfiedBy({ score, posture: "arrange", popover: "share-sheet" })).toBe(true);
    expect(spec.isSatisfiedBy({ score, posture: "arrange", popover: "loop-stepper" })).toBe(false);
    expect(spec.isSatisfiedBy({ score, posture: "arrange", popover: "mobile-stage" })).toBe(false);
    expect(spec.isSatisfiedBy({ score, posture: "rehearse", popover: "share-sheet" })).toBe(true);
    expect(spec.isSatisfiedBy({ score, posture: "rehearse", popover: "loop-stepper" })).toBe(true);
    expect(spec.isSatisfiedBy({ score, posture: "rehearse", popover: "mobile-stage" })).toBe(true);
  });

  it("enforces modeless mutual exclusion across popovers and timbrePanelOpen while keeping focusScope Canvas (M3.1–M3.3)", () => {
    const score = makeScore(4);

    // Arrange: share-sheet toggles open/closed and closes timbrePanelOpen; loop-stepper & mobile-stage rejected.
    const arrOpen = RehearsalPolicy.applyAction(
      { type: "ToggleActivePopover", popover: "share-sheet" },
      { ...bootedSnapshot("arrange", score), timbrePanelOpen: true },
    );
    expect(arrOpen.state.activePopover).toBe("share-sheet");
    expect(arrOpen.state.timbrePanelOpen).toBe(false);
    expect(arrOpen.state.focusScope).toBe("Canvas");

    const arrClose = RehearsalPolicy.applyAction(
      { type: "ToggleActivePopover", popover: "share-sheet" },
      arrOpen.state,
    );
    expect(arrClose.state.activePopover).toBe("none");
    expect(arrClose.state.focusScope).toBe("Canvas");

    expect(
      RehearsalPolicy.applyAction({ type: "ToggleActivePopover", popover: "loop-stepper" }, bootedSnapshot("arrange", score))
        .state.activePopover,
    ).toBe("none");
    expect(
      RehearsalPolicy.applyAction({ type: "ToggleActivePopover", popover: "mobile-stage" }, bootedSnapshot("arrange", score))
        .state.activePopover,
    ).toBe("none");
    expect(
      RehearsalPolicy.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" }, bootedSnapshot("arrange", null))
        .state.activePopover,
    ).toBe("none");

    // Rehearse: switching popovers replaces previous popover (never stacked).
    const r1 = RehearsalPolicy.applyAction(
      { type: "ToggleActivePopover", popover: "loop-stepper" },
      bootedSnapshot("rehearse", score),
    );
    expect(r1.state.activePopover).toBe("loop-stepper");

    // Explicit open: false for a different popover leaves current popover intact.
    const rNoop = RehearsalPolicy.applyAction(
      { type: "ToggleActivePopover", popover: "mobile-stage", open: false },
      r1.state,
    );
    expect(rNoop.state.activePopover).toBe("loop-stepper");

    const r2 = RehearsalPolicy.applyAction(
      { type: "ToggleActivePopover", popover: "mobile-stage" },
      r1.state,
    );
    expect(r2.state.activePopover).toBe("mobile-stage");
    expect(r2.state.focusScope).toBe("Canvas");

    const r3 = RehearsalPolicy.applyAction(
      { type: "ToggleActivePopover", popover: "share-sheet" },
      r2.state,
    );
    expect(r3.state.activePopover).toBe("share-sheet");

    const rClosed = RehearsalPolicy.applyAction({ type: "CloseActivePopover" }, r3.state);
    expect(rClosed.state.activePopover).toBe("none");
    expect(RehearsalPolicy.applyAction({ type: "CloseActivePopover" }, rClosed.state).state).toBe(rClosed.state);
  });

  it("handles ShareRehearsalLink overrides (M3.4), RecordShareLink, and resets loopRepCount on bracket changes", () => {
    const score = makeScore(8);
    const snap = {
      ...bootedSnapshot("rehearse", score),
      activePopover: "loop-stepper" as const,
      rehearsal: RehearsalState.createDefault(score)
        .withSpotlight("p_5")
        .withLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 1 })
        .withTempoRate(8000),
      loopRepCount: 4,
      activePlayheadFrame: makeFrame(1.2),
    };

    // Omitted focusPartId uses current mixState.focusedPartId (p_5 -> t1).
    const legacy = RehearsalPolicy.applyAction({ type: "ShareRehearsalLink" }, snap);
    expect(legacy.effects).toEqual([
      {
        type: "EncodeAndCopyRehearsalLink",
        params: { mode: "rehearse", focus: "t1", loop: { startBar: 1, endBar: 2 }, rate: 0.8 },
      },
    ]);

    // Explicit null encodes full mix ("all").
    const full = RehearsalPolicy.applyAction({ type: "ShareRehearsalLink", focusPartId: null, label: "Full mix" }, snap);
    expect(full.effects).toEqual([
      {
        type: "EncodeAndCopyRehearsalLink",
        params: { mode: "rehearse", focus: "all", loop: { startBar: 1, endBar: 2 }, rate: 0.8 },
        label: "Full mix",
      },
    ]);

    // Explicit p_6 encodes t2 without colliding with T1.
    const t2 = RehearsalPolicy.applyAction({ type: "ShareRehearsalLink", focusPartId: "p_6", label: "Tenor 2" }, snap);
    expect(t2.effects).toEqual([
      {
        type: "EncodeAndCopyRehearsalLink",
        params: { mode: "rehearse", focus: "t2", loop: { startBar: 1, endBar: 2 }, rate: 0.8 },
        label: "Tenor 2",
      },
    ]);

    // No score -> no effect.
    expect(RehearsalPolicy.applyAction({ type: "ShareRehearsalLink" }, bootedSnapshot("rehearse", null)).effects).toEqual([]);

    // RecordShareLink stores frozen link metadata.
    const recorded = RehearsalPolicy.applyAction(
      { type: "RecordShareLink", url: "http://127.0.0.1:4173/?theme=indigo#s=1.abc", label: "Tenor 2" },
      snap,
    );
    expect(recorded.state.lastShareLink).toEqual({
      url: "http://127.0.0.1:4173/?theme=indigo#s=1.abc",
      label: "Tenor 2",
    });
    expect(Object.isFrozen(recorded.state.lastShareLink)).toBe(true);

    // SetLoopBracket and ToggleLoopBracket reset loopRepCount & activePlayheadFrame.
    const setRes = RehearsalPolicy.applyAction(
      { type: "SetLoopBracket", loop: { startMeasureIndex: 2, endMeasureIndex: 4 } },
      snap,
    );
    expect(setRes.state.loopRepCount).toBe(1);
    expect(setRes.state.activePlayheadFrame).toBeNull();
    expect(setRes.effects).toEqual([
      { type: "SyncLoopBracket", loop: { startMeasureIndex: 2, endMeasureIndex: 4 } },
      { type: "RenderOverlay" },
    ]);

    const toggleOff = RehearsalPolicy.applyAction({ type: "ToggleLoopBracket" }, snap);
    expect(toggleOff.state.rehearsal.loopBracket).toBeNull();
    expect(toggleOff.state.loopRepCount).toBe(1);
    expect(toggleOff.state.activePlayheadFrame).toBeNull();
    expect(toggleOff.effects).toEqual([
      { type: "SyncLoopBracket", loop: null },
      { type: "RenderOverlay" },
    ]);
  });
});

describe("RehearsalPolicy.reconcileAfterScoreLoad (AC-2, M2.2)", () => {
  it("resets rehearsal state, rep count, popover, share link, and emits 3 sync effects on load/preset", () => {
    const satb = makeScore(4);
    const divisi = makeScore(8);
    const dirtySnap = {
      ...bootedSnapshot("rehearse", satb),
      rehearsal: RehearsalState.createDefault(satb)
        .withStagePosition("p_2", { x: 0.9, y: 0.9 })
        .withLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 2 }),
      loopRepCount: 4,
      activePopover: "share-sheet" as const,
      lastShareLink: { url: "http://127.0.0.1:4173/?theme=indigo#s=old", label: "Alto" },
      activePlayheadFrame: makeFrame(1.5),
      pausedSec: 1.5,
    };

    for (const origin of ["load", "preset"] as const) {
      const sync = RehearsalPolicy.reconcileAfterScoreLoad(origin, dirtySnap, divisi);
      expect(sync.loopRepCount).toBe(1);
      expect(sync.activePopover).toBe("none");
      expect(sync.lastShareLink).toBeNull();
      expect(sync.activePlayheadFrame).toBeNull();
      expect(sync.pausedSec).toBe(0);
      expect(sync.rehearsal.loopBracket).toBeNull();
      expect(sync.rehearsal.stagePositions.get("p_1")).toEqual(DIVISI_ARC_DEFAULTS.s1);
      expect(sync.rehearsal.stagePositions.get("p_6")).toEqual(DIVISI_ARC_DEFAULTS.t2);
      expect(sync.rehearsal.stagePositions.get("p_8")).toEqual(DIVISI_ARC_DEFAULTS.b2);
      expect(sync.effects).toEqual([
        { type: "SyncMixState", mixState: sync.rehearsal.mixState },
        { type: "SyncLoopBracket", loop: null },
        { type: "SyncTempoTrainer", config: sync.rehearsal.tempoTrainer },
      ]);
    }
  });

  it("preserves rehearsal state untouched on non-load origins", () => {
    const satb = makeScore(4);
    const dirtySnap = {
      ...bootedSnapshot("arrange", satb),
      rehearsal: RehearsalState.createDefault(satb).withLoopBracket({
        startMeasureIndex: 0,
        endMeasureIndex: 1,
      }),
      loopRepCount: 3,
      activePopover: "share-sheet" as const,
      lastShareLink: { url: "http://127.0.0.1:4173/?theme=pop#s=keep", label: "Full" },
      activePlayheadFrame: makeFrame(0.9),
      pausedSec: 0.9,
    };

    for (const origin of ["edit", "timbre", "dsl", "voice", "chord-stack", "chord-entry", "grace-tuplet", "ghost-accept"] as const) {
      const sync = RehearsalPolicy.reconcileAfterScoreLoad(origin, dirtySnap, satb);
      expect(sync.rehearsal).toBe(dirtySnap.rehearsal);
      expect(sync.loopRepCount).toBe(3);
      expect(sync.activePopover).toBe("share-sheet");
      expect(sync.lastShareLink).toBe(dirtySnap.lastShareLink);
      expect(sync.activePlayheadFrame).toBe(dirtySnap.activePlayheadFrame);
      expect(sync.pausedSec).toBe(0.9);
      expect(sync.effects).toEqual([]);
    }
  });

  it("reconciles RehearsalState on edit origin when parts are added or removed", () => {
    const satb = makeScore(4);
    const draggedPos = { x: 0.12, y: 0.48 };
    const snap = {
      ...bootedSnapshot("arrange", satb),
      rehearsal: RehearsalState.createDefault(satb)
        .withStagePosition("p_1", draggedPos)
        .withSpotlight("p_2")
        .withToggleArrangeMute("p_2")
        .withLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 1 }),
    };

    // AddPart -> seeds new p_5 position, keeps dragged p_1 & mixState, emits no SyncMixState
    const withAdded: ScoreDTO = {
      ...satb,
      parts: [
        satb.parts[0]!,
        {
          partId: "p_5",
          name: "Soprano 2",
          shortName: "S2",
          role: "soprano",
          staves: [
            {
              staffId: "s_5",
              clef: "treble",
              measures: satb.measureMap.map((m) => ({
                measureId: m.measureId,
                voices: [{ voiceId: `v_5_${m.index + 1}`, events: [] }],
              })),
            },
          ],
        },
        ...satb.parts.slice(1),
      ],
    };
    const addSync = RehearsalPolicy.reconcileAfterScoreLoad("edit", snap, withAdded);
    expect(addSync.rehearsal.stagePositions.get("p_1")).toEqual(draggedPos);
    expect(addSync.rehearsal.stagePositions.get("p_5")).toEqual(DIVISI_ARC_DEFAULTS.s2);
    expect(addSync.effects).toEqual([]);

    // RemovePart of focused+muted p_2 -> purges p_2 and emits SyncMixState
    const withoutAlto: ScoreDTO = {
      ...satb,
      parts: [satb.parts[0]!, satb.parts[2]!, satb.parts[3]!],
    };
    const remSync = RehearsalPolicy.reconcileAfterScoreLoad("edit", snap, withoutAlto);
    expect(remSync.rehearsal.stagePositions.has("p_2")).toBe(false);
    expect(remSync.rehearsal.mixState).toEqual({
      mode: "full",
      focusedPartId: null,
      mutedPartIds: [],
    });
    expect(remSync.effects).toEqual([
      { type: "SyncMixState", mixState: remSync.rehearsal.mixState },
    ]);

    // ghost-accept remains unchanged even if part roster differs
    const ghostSync = RehearsalPolicy.reconcileAfterScoreLoad("ghost-accept", snap, withoutAlto);
    expect(ghostSync.rehearsal).toBe(snap.rehearsal);
    expect(ghostSync.effects).toEqual([]);
  });
});
