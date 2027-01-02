import type { HistoryMeta, ScoreDTO } from "../../contracts";
import type { EditorSnapshot } from "./actions";
import { CursorPosition } from "./cursor";
import { DirectionNotesPolicy } from "./directionNotesPolicy";
import type { EditorEffect } from "./effects";
import { RehearsalState } from "./rehearsalState";
import { BaseSpec } from "./specifications";

export interface StudioHomeTransition {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

const CLEAN_HISTORY: HistoryMeta = { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false };
const EMPTY_SCORE_SEED: ScoreDTO = {
  schemaVersion: "2.0", nextId: 1, metadata: { title: "", composer: "" },
  measureMap: [], parts: [], spans: [],
};

export class CanReturnToStudioHomeSpec extends BaseSpec<EditorSnapshot> {
  public isSatisfiedBy(snap: EditorSnapshot): boolean { return snap.score !== null || snap.substate !== "EmptyPresetPicker"; }
}

const CAN_RETURN_SPEC = new CanReturnToStudioHomeSpec();

export class StudioHomeResetPlan {
  private constructor(
    private readonly clearHash: boolean,
    private readonly teardownGhost: boolean,
    private readonly closeInlineEditor: boolean,
  ) { Object.freeze(this); }

  public static forSnapshot(snap: EditorSnapshot): StudioHomeResetPlan {
    const inlineOpen = snap.directionEditor !== null || snap.directorNoteEditor !== null || snap.focusScope === "InlineTokenEditor";
    return new StudioHomeResetPlan(snap.rehearsal.readOnlyHashLock, snap.ghostDiff !== null, inlineOpen);
  }
  public requiresHashClear(): boolean { return this.clearHash; }
  public requiresGhostTeardown(): boolean { return this.teardownGhost; }
  public requiresFocusCanvas(): boolean { return this.closeInlineEditor; }

  public toTransition(snap: EditorSnapshot): StudioHomeTransition {
    const rehearsal = RehearsalState.createDefault(EMPTY_SCORE_SEED, false);
    const state: EditorSnapshot = {
      ...snap, ...DirectionNotesPolicy.clearedEditors(), directorNotesVisibleInRehearse: true,
      posture: "arrange", substate: "EmptyPresetPicker", transport: "Stopped", focusScope: "Canvas",
      shortcutModalOpen: false, notationLens: "western", score: null, history: CLEAN_HISTORY, diagnostics: [],
      cursor: CursorPosition.ghostEnd(), selection: null, shadowManualOverrideOffset: null,
      chordStack: null, chordInputMode: false, rehearsal, loopRepCount: 1,
      activePopover: "none", lastShareLink: null, hoveredEventId: null, lastEnteredEventId: null,
      activePlayheadFrame: null, pausedSec: 0, overflowActive: false, errorBanner: null,
      dslError: null, warnings: [], timbrePanelOpen: false, timbreTargetPartId: null, timbreTargetPartIds: [],
      agentModalOpen: false, agentModalTab: "byok", agentBusy: false, agentValidationError: null,
      ghostDiff: null, ghostFullScoreRollback: null, activeBarReviewMeasureId: null,
    };
    const effects: EditorEffect[] = [
      { type: "StopPlayback" }, { type: "SyncUnloadGuard", isDirty: false },
      { type: "SyncSpotlightCssAttr", staffN: null }, { type: "SyncMixState", mixState: rehearsal.mixState },
    ];
    if (this.teardownGhost) effects.push({ type: "TeardownGhostDiffAudio" });
    if (this.clearHash) effects.push({ type: "ClearLocationHash" });
    if (this.closeInlineEditor) effects.push({ type: "FocusCanvas" });
    return { state, effects };
  }
}

export class StudioHomePolicy {
  public static requestReturn(snap: EditorSnapshot): StudioHomeTransition {
    return CAN_RETURN_SPEC.isSatisfiedBy(snap) ? { state: snap, effects: [{ type: "ConfirmReturnToStudioHome" }] } : { state: snap, effects: [] };
  }
  public static buildReturnReset(snap: EditorSnapshot): StudioHomeTransition {
    return StudioHomeResetPlan.forSnapshot(snap).toTransition(snap);
  }
}
