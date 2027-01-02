import { describe, expect, it } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { CanReturnToStudioHomeSpec, StudioHomePolicy, StudioHomeResetPlan } from "../studioHomePolicy";
import { EditorSessionFactory } from "../editorSession";
import { GhostDiffPolicy } from "../ghostDiffPolicy";

const DIRTY_HIST: HistoryMeta = { revision: 3, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false };

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Ode to Joy", composer: "Ludwig van Beethoven" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 } },
    ],
    parts: [
      {
        partId: "p_17",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [
          {
            staffId: "s_1",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_1",
                    events: [
                      { eventId: "e_1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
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

describe("StudioHomePolicy & CanReturnToStudioHomeSpec (SH-01, AC-6)", () => {
  it("treats already-clean Studio Home as a no-op", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootToEmpty" });
    const snap = session.snapshot();

    expect(new CanReturnToStudioHomeSpec().isSatisfiedBy(snap)).toBe(false);
    const req = StudioHomePolicy.requestReturn(snap);
    expect(req.effects).toEqual([]);
    expect(req.state).toBe(snap);

    const viaSession = session.applyAction({ type: "ReturnToStudioHomeRequested" });
    expect(viaSession.effects).toEqual([]);
  });

  it("emits ConfirmReturnToStudioHome when a score is loaded", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: DIRTY_HIST, diagnostics: [] });
    const snap = session.snapshot();

    expect(new CanReturnToStudioHomeSpec().isSatisfiedBy(snap)).toBe(true);
    const res = session.applyAction({ type: "ReturnToStudioHomeRequested" });
    expect(res.effects).toEqual([{ type: "ConfirmReturnToStudioHome" }]);
    expect(res.state.score).not.toBeNull();
  });

  it("resets active score state cleanly and emits ordered teardown effects", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: DIRTY_HIST, diagnostics: [] });
    session.applyAction({ type: "OpenAgentBridge", initialTab: "mcp" });
    const before = {
      ...session.snapshot(),
      errorBanner: "Old error",
      overflowActive: true,
      shortcutModalOpen: true,
      timbrePanelOpen: true,
      timbreTargetPartId: "p_17",
      timbreTargetPartIds: ["p_17", "p_97"],
      activePopover: "share-sheet" as const,
      lastShareLink: { url: "#s=1abc", label: "Soprano" },
      hoveredEventId: "e_1",
      lastEnteredEventId: "e_1",
      pausedSec: 4.5,
      loopRepCount: 3,
      activeBarReviewMeasureId: "m1",
    };

    const plan = StudioHomeResetPlan.forSnapshot(before);
    expect(plan.requiresHashClear()).toBe(false);
    expect(plan.requiresGhostTeardown()).toBe(false);

    const res = StudioHomePolicy.buildReturnReset(before);
    expect(res.state.substate).toBe("EmptyPresetPicker");
    expect(res.state.posture).toBe("arrange");
    expect(res.state.transport).toBe("Stopped");
    expect(res.state.focusScope).toBe("Canvas");
    expect(res.state.score).toBeNull();
    expect(res.state.history.isDirty).toBe(false);
    expect(res.state.history.revision).toBe(0);
    expect(res.state.rehearsal.readOnlyHashLock).toBe(false);
    expect(res.state.errorBanner).toBeNull();
    expect(res.state.overflowActive).toBe(false);
    expect(res.state.shortcutModalOpen).toBe(false);
    expect(res.state.timbrePanelOpen).toBe(false);
    expect(res.state.timbreTargetPartId).toBeNull();
    expect(res.state.timbreTargetPartIds).toEqual([]);
    expect(res.state.activePopover).toBe("none");
    expect(res.state.lastShareLink).toBeNull();
    expect(res.state.hoveredEventId).toBeNull();
    expect(res.state.lastEnteredEventId).toBeNull();
    expect(res.state.pausedSec).toBe(0);
    expect(res.state.loopRepCount).toBe(1);
    expect(res.state.agentModalOpen).toBe(false);
    expect(res.state.agentModalTab).toBe("byok");
    expect(res.state.activeBarReviewMeasureId).toBeNull();
    expect(res.effects.map((e) => e.type)).toEqual([
      "StopPlayback",
      "SyncUnloadGuard",
      "SyncSpotlightCssAttr",
      "SyncMixState",
    ]);
  });

  it("emits ClearLocationHash and TeardownGhostDiffAudio when returning from hash-locked ghost diff", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: makeScore(),
      history: DIRTY_HIST,
      diagnostics: [],
      linkParams: { mode: "rehearse", focus: "all", rate: 1 },
    });
    const score = makeScore();
    const hashSnap = {
      ...session.snapshot(),
      ghostDiff: GhostDiffPolicy.computeDiff(score, score, { kind: "commands", commands: [] }, [], false),
    };
    const plan = StudioHomeResetPlan.forSnapshot(hashSnap);
    expect(plan.requiresHashClear()).toBe(true);
    expect(plan.requiresGhostTeardown()).toBe(true);

    const res = StudioHomePolicy.buildReturnReset(hashSnap);
    expect(res.state.rehearsal.readOnlyHashLock).toBe(false);
    expect(res.state.posture).toBe("arrange");
    expect(res.effects.map((e) => e.type)).toEqual([
      "StopPlayback",
      "SyncUnloadGuard",
      "SyncSpotlightCssAttr",
      "SyncMixState",
      "TeardownGhostDiffAudio",
      "ClearLocationHash",
    ]);
  });

  it("preserves errorBanner on BootFailed followed by BootToEmpty", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootFailed", message: "Invalid rehearsal link" });
    session.applyAction({ type: "BootToEmpty" });
    const snap = session.snapshot();

    expect(snap.substate).toBe("EmptyPresetPicker");
    expect(snap.errorBanner).toBe("Invalid rehearsal link");
  });

  it("tears down open inline direction/note editors, resets directorNotesVisibleInRehearse, and appends FocusCanvas on return", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: DIRTY_HIST, diagnostics: [] });
    session.applyAction({ type: "ToggleDirectorNotesInRehearse", visible: false });
    session.applyAction({ type: "OpenDirectionEditor" });
    const openSnap = session.snapshot();
    expect(openSnap.directionEditor).not.toBeNull();
    expect(openSnap.directorNotesVisibleInRehearse).toBe(false);

    const plan = StudioHomeResetPlan.forSnapshot(openSnap);
    expect(plan.requiresFocusCanvas()).toBe(true);

    const res = StudioHomePolicy.buildReturnReset(openSnap);
    expect(res.state.directionEditor).toBeNull();
    expect(res.state.directorNoteEditor).toBeNull();
    expect(res.state.directorNotesVisibleInRehearse).toBe(true);
    expect(res.state.focusScope).toBe("Canvas");
    expect(res.effects.map((e) => e.type)).toEqual([
      "StopPlayback",
      "SyncUnloadGuard",
      "SyncSpotlightCssAttr",
      "SyncMixState",
      "FocusCanvas",
    ]);
  });
});
