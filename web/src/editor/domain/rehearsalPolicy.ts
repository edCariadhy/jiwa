import type { PlayheadFrame, ScoreDTO } from "../../contracts";
import type {
  ActiveEditorPopover,
  EditorAction,
  EditorPosture,
  EditorSnapshot,
  RecordedShareLink,
} from "./actions";
import type { EditorEffect } from "./effects";
import { RehearsalState } from "./rehearsalState";
import { BaseSpec } from "./specifications";

export const LOOP_WRAP_DROP_SEC = 0.05;
const WRAP_EPSILON_SEC = 1e-9;

export type RehearsalPolicyAction = Extract<
  EditorAction,
  | { type: "SetSpotlight" }
  | { type: "SetSpotlightByIndex" }
  | { type: "SetHardSolo" }
  | { type: "SetHardSoloByIndex" }
  | { type: "ToggleMissingOne" }
  | { type: "SetFullMix" }
  | { type: "ToggleArrangeStaffMute" }
  | { type: "SetLoopBracket" }
  | { type: "ToggleLoopBracket" }
  | { type: "SetTempoTrainerRate" }
  | { type: "ToggleTempoTrainerRamp" }
  | { type: "SetStagePosition" }
  | { type: "ShareRehearsalLink" }
  | { type: "ToggleActivePopover" }
  | { type: "CloseActivePopover" }
  | { type: "RecordShareLink" }
>;

export interface RehearsalLoadSync {
  readonly rehearsal: RehearsalState;
  readonly loopRepCount: number;
  readonly activePopover: ActiveEditorPopover;
  readonly lastShareLink: RecordedShareLink | null;
  readonly activePlayheadFrame: PlayheadFrame | null;
  readonly pausedSec: number;
  readonly effects: readonly EditorEffect[];
}

export interface PopoverContext {
  readonly score: ScoreDTO | null;
  readonly posture: EditorPosture;
  readonly popover: Exclude<ActiveEditorPopover, "none">;
}

export class CanOpenPopoverSpec extends BaseSpec<PopoverContext> {
  public isSatisfiedBy(ctx: PopoverContext): boolean {
    if (ctx.score === null) return false;
    if (ctx.popover === "share-sheet") return true;
    return ctx.posture === "rehearse";
  }
}

const CAN_OPEN_POPOVER_SPEC = new CanOpenPopoverSpec();

interface PolicyResult {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

function applyTogglePopover(
  action: Extract<RehearsalPolicyAction, { type: "ToggleActivePopover" }>,
  snap: EditorSnapshot,
): PolicyResult {
  const wantOpen = action.open ?? snap.activePopover !== action.popover;
  if (!wantOpen) {
    if (snap.activePopover !== action.popover) return { state: snap, effects: [] };
    return { state: { ...snap, activePopover: "none" }, effects: [] };
  }
  const allowed = CAN_OPEN_POPOVER_SPEC.isSatisfiedBy({
    score: snap.score,
    posture: snap.posture,
    popover: action.popover,
  });
  if (!allowed) return { state: snap, effects: [] };
  return { state: { ...snap, activePopover: action.popover, timbrePanelOpen: false }, effects: [] };
}

function applyShareAction(
  action: Extract<RehearsalPolicyAction, { type: "ShareRehearsalLink" }>,
  snap: EditorSnapshot,
): PolicyResult {
  if (!snap.score) return { state: snap, effects: [] };
  const params = snap.rehearsal.toRehearsalLinkParams(snap.score, action.focusPartId);
  const effect: EditorEffect =
    action.label !== undefined
      ? { type: "EncodeAndCopyRehearsalLink", params, label: action.label }
      : { type: "EncodeAndCopyRehearsalLink", params };
  return { state: snap, effects: [effect] };
}

function applyMixMutation(
  action: RehearsalPolicyAction,
  snap: EditorSnapshot,
  score: ScoreDTO,
): RehearsalState {
  const currentPartId = snap.cursor.partId ?? score.parts[0]?.partId ?? null;
  switch (action.type) {
    case "SetSpotlight":
      return snap.rehearsal.withSpotlight(action.partId);
    case "SetSpotlightByIndex": {
      const target = score.parts[action.index];
      return target ? snap.rehearsal.withSpotlight(target.partId) : snap.rehearsal;
    }
    case "SetHardSolo":
      return snap.rehearsal.withHardSolo(action.partId);
    case "SetHardSoloByIndex": {
      const target = score.parts[action.index];
      return target ? snap.rehearsal.withHardSolo(target.partId) : snap.rehearsal;
    }
    case "ToggleMissingOne": {
      const pid = action.partId ?? snap.rehearsal.mixState.focusedPartId ?? currentPartId;
      return pid ? snap.rehearsal.withToggleMissingOne(pid) : snap.rehearsal;
    }
    case "SetFullMix":
      return snap.rehearsal.withFullMix();
    case "ToggleArrangeStaffMute": {
      const pid = action.partId ?? currentPartId;
      return pid ? snap.rehearsal.withToggleArrangeMute(pid) : snap.rehearsal;
    }
    default:
      return snap.rehearsal;
  }
}

function hasPartSetOrPositionDrift(
  prevScore: ScoreDTO | null,
  nextScore: ScoreDTO,
  rehearsal: RehearsalState,
): boolean {
  if (nextScore.parts.some((p) => !rehearsal.stagePositions.has(p.partId))) return true;
  if (!prevScore || prevScore.parts.length !== nextScore.parts.length) return true;
  return prevScore.parts.some((p, idx) => p.partId !== nextScore.parts[idx]?.partId);
}

function didMixStateChange(a: RehearsalState["mixState"], b: RehearsalState["mixState"]): boolean {
  if (a.mode !== b.mode || a.focusedPartId !== b.focusedPartId) return true;
  if (a.mutedPartIds.length !== b.mutedPartIds.length) return true;
  return a.mutedPartIds.some((id, idx) => id !== b.mutedPartIds[idx]);
}

/**
 * Pure domain policy owning rehearsal actions, loop-wrap counting,
 * modeless popover mutual exclusion, and score load reconciliation.
 */
export class RehearsalPolicy {
  public static resolveLoopRepCountOnTick(snap: EditorSnapshot, frame: PlayheadFrame): number {
    if (snap.transport !== "Playing") return snap.loopRepCount;
    if (snap.rehearsal.loopBracket === null) return snap.loopRepCount;
    if (snap.activePlayheadFrame === null) return snap.loopRepCount;
    // Guard against IEEE 754 drift (1.05 - 1.00 === 0.050000000000000044).
    const drop = snap.activePlayheadFrame.timeSec - frame.timeSec;
    return drop > LOOP_WRAP_DROP_SEC + WRAP_EPSILON_SEC ? snap.loopRepCount + 1 : snap.loopRepCount;
  }

  public static reconcileAfterScoreLoad(
    origin: Extract<EditorAction, { type: "DispatchSucceeded" }>["origin"],
    prevSnap: EditorSnapshot,
    nextScore: ScoreDTO,
  ): RehearsalLoadSync {
    if (origin === "edit") {
      if (!hasPartSetOrPositionDrift(prevSnap.score, nextScore, prevSnap.rehearsal)) {
        return {
          rehearsal: prevSnap.rehearsal, loopRepCount: prevSnap.loopRepCount,
          activePopover: prevSnap.activePopover, lastShareLink: prevSnap.lastShareLink,
          activePlayheadFrame: prevSnap.activePlayheadFrame, pausedSec: prevSnap.pausedSec, effects: [],
        };
      }
      const rehearsal = prevSnap.rehearsal.withReconciledParts(nextScore);
      const effects: EditorEffect[] = didMixStateChange(prevSnap.rehearsal.mixState, rehearsal.mixState)
        ? [{ type: "SyncMixState", mixState: rehearsal.mixState }]
        : [];
      return {
        rehearsal, loopRepCount: prevSnap.loopRepCount,
        activePopover: prevSnap.activePopover, lastShareLink: prevSnap.lastShareLink,
        activePlayheadFrame: prevSnap.activePlayheadFrame, pausedSec: prevSnap.pausedSec, effects,
      };
    }
    if (origin !== "load" && origin !== "preset") {
      return {
        rehearsal: prevSnap.rehearsal,
        loopRepCount: prevSnap.loopRepCount,
        activePopover: prevSnap.activePopover,
        lastShareLink: prevSnap.lastShareLink,
        activePlayheadFrame: prevSnap.activePlayheadFrame,
        pausedSec: prevSnap.pausedSec,
        effects: [],
      };
    }
    const rehearsal = RehearsalState.createDefault(nextScore, false);
    return {
      rehearsal,
      loopRepCount: 1,
      activePopover: "none",
      lastShareLink: null,
      activePlayheadFrame: null,
      pausedSec: 0,
      effects: [
        { type: "SyncMixState", mixState: rehearsal.mixState },
        { type: "SyncLoopBracket", loop: rehearsal.loopBracket },
        { type: "SyncTempoTrainer", config: rehearsal.tempoTrainer },
      ],
    };
  }

  public static applyAction(action: RehearsalPolicyAction, snap: EditorSnapshot): PolicyResult {
    if (action.type === "ToggleActivePopover") return applyTogglePopover(action, snap);
    if (action.type === "CloseActivePopover") {
      if (snap.activePopover === "none") return { state: snap, effects: [] };
      return { state: { ...snap, activePopover: "none" }, effects: [] };
    }
    if (action.type === "RecordShareLink") {
      const lastShareLink: RecordedShareLink = Object.freeze({ url: action.url, label: action.label });
      return { state: { ...snap, lastShareLink }, effects: [] };
    }
    if (action.type === "ShareRehearsalLink") return applyShareAction(action, snap);

    const score = snap.score;
    if (!score) return { state: snap, effects: [] };

    if (action.type === "SetLoopBracket" || action.type === "ToggleLoopBracket") {
      const nextLoop =
        action.type === "SetLoopBracket"
          ? action.loop
          : snap.rehearsal.loopBracket
            ? null
            : { startMeasureIndex: 0, endMeasureIndex: Math.max(0, score.measureMap.length - 1) };
      const reh = snap.rehearsal.withLoopBracket(nextLoop);
      return {
        state: { ...snap, rehearsal: reh, loopRepCount: 1, activePlayheadFrame: null },
        effects: [{ type: "SyncLoopBracket", loop: reh.loopBracket }, { type: "RenderOverlay" }],
      };
    }
    if (action.type === "SetTempoTrainerRate") {
      const reh = snap.rehearsal.withTempoRate(action.rateBps);
      return { state: { ...snap, rehearsal: reh }, effects: [{ type: "SyncTempoTrainer", config: reh.tempoTrainer }] };
    }
    if (action.type === "ToggleTempoTrainerRamp") {
      const reh = snap.rehearsal.withRampToggle(action.enabled);
      return { state: { ...snap, rehearsal: reh }, effects: [{ type: "SyncTempoTrainer", config: reh.tempoTrainer }] };
    }
    if (action.type === "SetStagePosition") {
      const reh = snap.rehearsal.withStagePosition(action.partId, action.position);
      const position = reh.stagePositions.get(action.partId)!;
      return { state: { ...snap, rehearsal: reh }, effects: [{ type: "SyncStagePosition", partId: action.partId, position }] };
    }

    const reh = applyMixMutation(action, snap, score);
    return { state: { ...snap, rehearsal: reh }, effects: [{ type: "SyncMixState", mixState: reh.mixState }] };
  }
}
