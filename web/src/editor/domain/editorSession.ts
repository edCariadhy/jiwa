import type { Command, EngraverLayoutMode, HistoryMeta, ScoreDTO } from "../../contracts";
import { Rational } from "../../contracts";
import type { ArrangeSubstate, EditorAction, EditorPosture, EditorSnapshot } from "./actions";
import { AgentBridgePolicy, FullScoreRollbackVO } from "./agentBridgePolicy";
import { BarReviewPolicy } from "./barReviewPolicy";
import { ChordStackSession } from "./chordStack";
import { ChordVoicePolicy } from "./chordVoicePolicy";
import { CursorPosition, getTimeSignatureAt } from "./cursor";
import { DirectionNotesPolicy } from "./directionNotesPolicy";
import { DurationSelection } from "./durationSelection";
import type { EditorEffect } from "./effects";
import { EnsemblePartPolicy } from "./ensemblePartPolicy";
import { ExpressionPolicy } from "./expressionPolicy";
import { GhostDiffPolicy } from "./ghostDiffPolicy";
import { GraceTupletPolicy } from "./graceTupletPolicy";
import { NavigationPolicy } from "./navigationPolicy";
import { RepeatVoltaPolicy } from "./repeatVoltaPolicy";
import { RehearsalPolicy } from "./rehearsalPolicy";
import { RehearsalState } from "./rehearsalState";
import { RulePackPolicy } from "./rulePackPolicy";
import { Selection2D } from "./selection2d";
import { ShadowRhythmPolicy } from "./shadowRhythm";
import { SOLE_PART_REMOVAL_MESSAGE, StaffArrangePolicy } from "./staffArrangePolicy";
import { StudioHomePolicy } from "./studioHomePolicy";
import { TimbrePolicy } from "./timbrePolicy";
import {
  CanApplyVoicingTransformSpec,
  CanHotEditWhilePlayingSpec,
  CanMutateInPostureSpec,
  IsGhostEndAppendSpec,
  RequiresStopBeforeEditSpec,
} from "./specifications";

export interface SessionConfig {
  readonly layoutMode?: EngraverLayoutMode;
  readonly overflowFlashMs?: number;
}

export interface TransitionResult {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

const EMPTY_HISTORY: HistoryMeta = { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false };
const PITCH_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export class EditorSessionFactory {
  public static createBooting(config: SessionConfig = {}): EditorSession {
    const emptyScore: ScoreDTO = {
      schemaVersion: "2.0", nextId: 1, metadata: { title: "", composer: "" },
      measureMap: [], parts: [], spans: [],
    };
    return new EditorSession({
      posture: "arrange", substate: "Booting", transport: "Stopped", focusScope: "Canvas",
      dslStripMode: "note", shortcutModalOpen: false, layoutMode: config.layoutMode ?? "continuous", notationLens: "western",
      score: null, history: EMPTY_HISTORY, diagnostics: [], cursor: CursorPosition.ghostEnd(),
      selection: null, duration: DurationSelection.DEFAULT, shadowManualOverrideOffset: null,
      chordStack: null, chordInputMode: false, pedalLock: false, rehearsal: RehearsalState.createDefault(emptyScore, false),
      loopRepCount: 1, activePopover: "none", lastShareLink: null,
      hoveredEventId: null, lastEnteredEventId: null, activePlayheadFrame: null, pausedSec: 0,
      overflowActive: false, errorBanner: null, dslError: null, warnings: [],
      ...TimbrePolicy.initialSnapshotFields(),
      ...RulePackPolicy.initialSnapshotFields(),
      ...AgentBridgePolicy.initialSnapshotFields(),
      ...DirectionNotesPolicy.initialSnapshotFields(),
    }, config.overflowFlashMs ?? 600);
  }
}

/**
 * Pure Aggregate Root managing interactive Arrange <-> Rehearse session state.
 */
export class EditorSession {
  private snap: EditorSnapshot;
  private readonly overflowFlashMs: number;
  private readonly canMutateSpec = new CanMutateInPostureSpec();
  private readonly hotEditSpec = new CanHotEditWhilePlayingSpec();
  private readonly stopBeforeEditSpec = new RequiresStopBeforeEditSpec();
  private readonly ghostEndSpec = new IsGhostEndAppendSpec();
  private readonly voicingSpec = new CanApplyVoicingTransformSpec();

  public constructor(initial: EditorSnapshot, overflowFlashMs = 600) {
    this.snap = initial;
    this.overflowFlashMs = overflowFlashMs;
  }

  public snapshot(): EditorSnapshot {
    return this.snap;
  }

  public applyAction(action: EditorAction): TransitionResult {
    const effects: EditorEffect[] = [];
    const next = this.snap;

    switch (action.type) {
      case "BootWithHash": return this.commit(next, [{ type: "HydrateRehearsalLink", hash: action.hash }]);
      case "BootSucceeded": return this.handleBootSucceeded(action, next, effects);
      case "BootToEmpty": return this.commit({ ...next, substate: "EmptyPresetPicker" }, effects);
      case "ReturnToStudioHomeRequested": { const res = StudioHomePolicy.requestReturn(next); return this.commit(res.state, res.effects); }
      case "ReturnToStudioHome": { const res = StudioHomePolicy.buildReturnReset(next); return this.commit(res.state, res.effects); }
      case "BootFailed": return this.commit({ ...next, errorBanner: action.message }, effects);
      case "SelectPreset": return this.commit(next, [{ type: "CreateEnsemblePreset", preset: action.preset }]);
      case "LoadDemoRequested": return this.commit(next, [{ type: "LoadDemo" }]);
      case "OpenJsonRequested": return this.commit(next, [{ type: "PickAndLoadJson" }]);
      case "ImportMusicXmlRequested": return this.commit(next, [{ type: "PickAndImportMusicXml" }]);
      case "SaveJsonRequested": return this.commit(next, [{ type: "SaveJson" }]);
      case "ExportMusicXmlRequested": return this.commit(next, [{ type: "ExportMusicXml" }]);
      case "OpenFocusScope": { const m = action.stripMode ?? next.dslStripMode; return this.commit({ ...next, ...DirectionNotesPolicy.clearedEditors(), focusScope: action.scope, dslStripMode: m, dslError: null }, [{ type: "FocusScopeElement", scope: action.scope, stripMode: m }]); }
      case "CancelFocusScope": {
        const closingModal = next.focusScope === "AgentModal";
        return this.commit({ ...next, ...DirectionNotesPolicy.clearedEditors(), focusScope: "Canvas", dslError: null, ...(closingModal ? { agentModalOpen: false, agentBusy: false } : {}) }, [{ type: "FocusCanvas" }]);
      }
      case "ToggleShortcutModal": { const open = !next.shortcutModalOpen; return this.commit({ ...next, shortcutModalOpen: open }, open ? [] : [{ type: "FocusCanvas" }]); }
      case "DismissError": return this.commit({ ...next, errorBanner: null, overflowActive: false }, effects);
      case "DismissWarnings": return this.commit({ ...next, warnings: [] }, effects);
      case "TogglePosture": return this.handleTogglePosture(next, effects);
      case "SetPosture": return action.posture === next.posture ? this.commit(next, effects) : this.handleTogglePosture(next, effects);
      case "SaveSucceeded": return this.commit({ ...next, history: action.history }, [{ type: "SyncUnloadGuard", isDirty: action.history.isDirty }]);
      case "ForkToArrange": return this.commit({ ...next, ...DirectionNotesPolicy.clearedEditors(), focusScope: "Canvas", posture: "arrange", substate: "Navigate", activePopover: "none", rehearsal: next.rehearsal.withUnlockedHash() }, [{ type: "ClearLocationHash" }, { type: "SyncSpotlightCssAttr", staffN: null }, { type: "RenderOverlay" }, { type: "FocusCanvas" }]);
      case "PointerHoverEvent": return next.hoveredEventId === action.eventId ? this.commit(next, effects) : this.commit({ ...next, hoveredEventId: action.eventId }, [{ type: "RenderOverlay" }]);
      case "SetLayoutMode": return this.commit({ ...next, layoutMode: action.layoutMode }, next.score ? [{ type: "CoalescedRenderScore", layoutMode: action.layoutMode }] : []);
      case "FocusPart": { const res = StaffArrangePolicy.applyFocusPart(action.partId, next); return this.commit(res.state, res.effects); }
      case "DispatchSucceeded": return this.handleDispatchSucceeded(action, next, effects);
      case "DispatchFailed": return this.handleDispatchFailed(action, next, effects);
      case "SetSpotlight": case "SetSpotlightByIndex": case "SetHardSolo": case "SetHardSoloByIndex": case "ToggleMissingOne": case "SetFullMix":
      case "ToggleArrangeStaffMute": case "SetLoopBracket": case "ToggleLoopBracket": case "SetTempoTrainerRate": case "ToggleTempoTrainerRamp":
      case "SetStagePosition": case "ShareRehearsalLink": case "ToggleActivePopover": case "CloseActivePopover": case "RecordShareLink": {
        const res = RehearsalPolicy.applyAction(action, next); return this.commit(res.state, res.effects);
      }
      case "PlayToggle": case "PlayFromStart": case "PlayheadTick": case "VisibilityHidden": case "PlaybackEnded": case "StopRequested": case "RateChanged":
        return this.handleTransportAction(action, next, effects);
      case "HydrateStoredCustomTimbres": case "ToggleTimbrePanel": case "CloseTimbrePanel": case "SelectTimbrePart": case "ToggleTimbrePart": case "SelectTimbreGroup":
      case "SetPartTimbrePreset": case "UpdatePartTimbreShape": case "ResetPartTimbre": case "SaveCustomTimbre": case "DeleteCustomTimbre": {
        const res = TimbrePolicy.applyAction(action, next);
        return this.commit(res.state.timbrePanelOpen && res.state.activePopover !== "none" ? { ...res.state, activePopover: "none" } : res.state, res.effects);
      }
      case "HydrateRulePacks": case "SelectRulePack": case "OpenCustomRulePackDrawer": case "UpdateCustomRulePackDraft":
      case "ApplyCustomRulePackJson": case "CancelCustomRulePack": case "RulePackApplied": case "RulePackFailed": case "JumpToDiagnostic": {
        const res = RulePackPolicy.applyAction(action, next); return this.commit(res.state, res.effects);
      }
      case "OpenAgentBridge": case "CloseAgentBridge": case "UpdateAgentInstruction": case "UpdateAgentReplyDraft":
      case "CopyAgentPromptRequested": case "SubmitAgentReply": case "RequestByokCompose": case "ByokComposeSucceeded":
      case "ByokComposeFailed": case "AgentValidationSucceeded": case "AgentValidationFailed": {
        const res = AgentBridgePolicy.applyAction(action, next);
        return this.commit(action.type === "OpenAgentBridge" && res.state.agentModalOpen ? { ...res.state, ...DirectionNotesPolicy.clearedEditors() } : res.state, res.effects);
      }
      case "SetDynamic": case "AddDynamic": case "QuickTechniqueDirection":
      case "OpenDirectionEditor": case "OpenDirectionEditorById": case "SaveDirectionEditor": case "DeleteDirectionEditor": case "CloseDirectionEditor":
      case "OpenDirectorNoteEditor": case "SaveDirectorNoteEditor": case "DeleteDirectorNoteEditor": case "CloseDirectorNoteEditor":
      case "ToggleDirectorNotesInRehearse": {
        const res = DirectionNotesPolicy.applyAction(action, next); return this.commit(res.state, res.effects);
      }
      case "ToggleGhostAudition": case "AcceptGhostDiff": case "CancelGhostDiff": {
        const res = GhostDiffPolicy.applyAction(action, next); return this.commit(res.state, res.effects);
      }
      case "SetBarReviews": case "ClearBarReviews": case "SelectBarReviewMeasure": case "CloseBarReviewPopover": {
        const res = BarReviewPolicy.applyAction(action, next); return this.commit(res.state, res.effects);
      }
      case "SetNotationLens": return action.lens === next.notationLens ? this.commit(next, effects) : this.commit({ ...next, notationLens: action.lens, errorBanner: null }, [{ type: "SwitchNotationLens", lens: action.lens }]);
      case "NotationLensLoadFailed": return this.commit({ ...next, notationLens: "western", errorBanner: action.message }, [{ type: "AnnounceAssertive", message: action.message }]);
      default: return this.handleArrangeAction(action, next, effects);
    }
  }

  private handleBootSucceeded(action: Extract<EditorAction, { type: "BootSucceeded" }>, next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    const isHash = action.linkParams !== undefined;
    const rehearsal = isHash
      ? RehearsalState.fromRehearsalLinkParams(action.score, action.linkParams!, true)
      : RehearsalState.createDefault(action.score, false);
    const posture: EditorPosture = isHash ? "rehearse" : "arrange";
    next = {
      ...next, ...DirectionNotesPolicy.clearedEditors(), focusScope: "Canvas", directorNotesVisibleInRehearse: true,
      posture, substate: isHash ? "Navigate" : "NoteEntry",
      score: action.score, history: action.history, diagnostics: action.diagnostics,
      cursor: CursorPosition.startOfScore(action.score), selection: null, rehearsal, ...TimbrePolicy.targetsForScore(action.score),
      loopRepCount: 1, activePopover: "none", lastShareLink: null, activePlayheadFrame: null, pausedSec: 0, errorBanner: null, warnings: [],
    };
    effects.push({ type: "CoalescedRenderScore", layoutMode: next.layoutMode }, { type: "SyncUnloadGuard", isDirty: action.history.isDirty }, { type: "FocusCanvas" });
    if (isHash) {
      const airgap = AgentBridgePolicy.applyRehearseAirgap(next);
      next = airgap.state;
      effects.push(...airgap.effects, { type: "SyncMixState", mixState: rehearsal.mixState }, { type: "SyncLoopBracket", loop: rehearsal.loopBracket }, { type: "SyncTempoTrainer", config: rehearsal.tempoTrainer });
    }
    return this.commit(next, effects);
  }

  private handleTogglePosture(next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    if (next.posture === "rehearse" && next.rehearsal.readOnlyHashLock) {
      return this.commit(next, [{ type: "AnnouncePolite", message: "Read-only rehearsal link — click Edit copy to edit." }]);
    }
    const toRehearse = next.posture === "arrange";
    next = DirectionNotesPolicy.closeInlineEditorsIfOpen(next, effects);
    next = { ...next, posture: toRehearse ? "rehearse" : "arrange", substate: toRehearse ? "Navigate" : next.substate === "ChordStack" ? "NoteEntry" : next.substate, chordStack: null, chordInputMode: false, activePopover: "none" };
    if (toRehearse) { const airgap = AgentBridgePolicy.applyRehearseAirgap(next); next = airgap.state; effects.push(...airgap.effects); }
    effects.push({ type: "SyncMixState", mixState: next.rehearsal.mixState }, { type: "RenderOverlay" }, { type: "AnnouncePolite", message: toRehearse ? "Rehearse posture" : "Arrange posture" });
    return this.commit(next, effects);
  }

  private handleDispatchFailed(action: Extract<EditorAction, { type: "DispatchFailed" }>, next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    const isOverflow = action.error.code === "ErrBarOverflow";
    next = {
      ...next, history: action.history ?? next.history, overflowActive: isOverflow,
      errorBanner: action.error.code === "ErrDslSyntax" ? null : action.error.message, dslError: action.dslError ?? null,
    };
    if (isOverflow) effects.push({ type: "TriggerOverflowFlash", durationMs: this.overflowFlashMs }, { type: "RenderOverlay" });
    effects.push({ type: "AnnounceAssertive", message: action.error.message });
    return this.commit(next, effects);
  }

  private handleTransportAction(action: Extract<EditorAction, { type: "PlayToggle" | "PlayFromStart" | "PlayheadTick" | "VisibilityHidden" | "PlaybackEnded" | "StopRequested" | "RateChanged" }>, next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    switch (action.type) {
      case "PlayToggle": {
        if (!next.score) return this.commit(next, effects);
        if (next.transport === "Playing") return this.commit({ ...next, transport: "Paused" }, [{ type: "PausePlayback" }, { type: "RenderOverlay" }]);
        const isResume = next.transport === "Paused";
        const base = isResume ? next : { ...next, loopRepCount: 1, activePlayheadFrame: null };
        return this.commit({ ...base, transport: "Playing" }, [{ type: "SyncUnlockAudio" }, { type: "StartPlayback", fromSec: isResume ? next.pausedSec : 0 }, { type: "RenderOverlay" }]);
      }
      case "PlayFromStart": return !next.score ? this.commit(next, effects) : this.commit({ ...next, transport: "Playing", pausedSec: 0, loopRepCount: 1, activePlayheadFrame: null }, [{ type: "SyncUnlockAudio" }, { type: "StartPlayback", fromSec: 0 }, { type: "RenderOverlay" }]);
      case "PlayheadTick": return next.transport !== "Playing" ? this.commit(next, effects) : this.commit({ ...next, activePlayheadFrame: action.frame, pausedSec: action.frame.timeSec, loopRepCount: RehearsalPolicy.resolveLoopRepCountOnTick(next, action.frame) }, [{ type: "UpdatePlayheadFastPath", frame: action.frame }]);
      case "VisibilityHidden": return next.transport !== "Playing" ? this.commit(next, effects) : this.commit({ ...next, transport: "Paused" }, [{ type: "PausePlayback" }, { type: "RenderOverlay" }]);
      case "PlaybackEnded": case "StopRequested": return this.commit({ ...next, transport: "Stopped", pausedSec: 0, activePlayheadFrame: null, loopRepCount: 1 }, [{ type: "StopPlayback" }, { type: "RenderOverlay" }]);
      case "RateChanged": return this.commit({ ...next, rehearsal: next.rehearsal.withTempoRate(action.rateBps) }, effects);
    }
  }

  private stopIfPaused(next: EditorSnapshot, effects: EditorEffect[]): EditorSnapshot {
    if (!this.stopBeforeEditSpec.isSatisfiedBy(next.transport)) return next;
    effects.push({ type: "StopPlayback" });
    return { ...next, transport: "Stopped", pausedSec: 0, activePlayheadFrame: null, loopRepCount: 1 };
  }

  private handleArrangeAction(action: EditorAction, next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    if (!this.canMutateSpec.isSatisfiedBy({ posture: next.posture, readOnlyHashLock: next.rehearsal.readOnlyHashLock })) {
      return this.commit(next, [{ type: "AnnouncePolite", message: "Rehearse mode is read-only." }]);
    }
    const score = next.score;

    switch (action.type) {
      case "SelectDuration": return this.commit({ ...next, duration: next.duration.withSlot(action.slot), shadowManualOverrideOffset: next.cursor.offset }, [{ type: "RenderOverlay" }]);
      case "ToggleDotted": return this.commit({ ...next, duration: next.duration.withDottedToggled(), shadowManualOverrideOffset: next.cursor.offset }, [{ type: "RenderOverlay" }]);
      case "TogglePedalLock": next = { ...next, pedalLock: !next.pedalLock }; return this.commit(next, [{ type: "AnnouncePolite", message: `Pedal lock ${next.pedalLock ? "on" : "off"}` }]);
      case "ToggleChordStack": {
        if (!score) return this.commit(next, effects);
        if (next.substate === "ChordStack") return this.commit({ ...next, substate: "NoteEntry", chordStack: null }, [{ type: "RenderOverlay" }]);
        const mId = next.cursor.measureId ?? score.measureMap[0]?.measureId;
        const cs = mId ? ChordStackSession.startAt(score, mId, next.cursor.offset ?? Rational.ZERO, next.cursor.staffId ?? undefined) : null;
        return cs ? this.commit({ ...next, substate: "ChordStack", chordStack: cs, chordInputMode: false }, [{ type: "RenderOverlay" }]) : this.commit(next, effects);
      }
      case "ToggleSameStaffChordMode": {
        const enable = !next.chordInputMode;
        const loc = enable && score && next.selection?.primaryEventId ? CursorPosition.findEventById(score, next.selection.primaryEventId) : null;
        const cursor = loc ? CursorPosition.slot(loc.partId, loc.staffId, loc.voiceSlot, loc.voiceId, loc.measureId, loc.offset) : next.cursor;
        return this.commit({ ...next, chordInputMode: enable, chordStack: null, substate: enable ? "NoteEntry" : next.substate, cursor }, [{ type: "RenderOverlay" }, { type: "AnnouncePolite", message: enable ? "Chord entry mode on." : "Chord entry mode off." }]);
      }
      case "AddChordInterval": case "RemoveTopChordTone": case "AddVoice": case "RemoveActiveVoice": case "SwitchVoiceSlot":
        return this.handleChordOrVoice(action, next, effects);
      case "EnterPitch": case "EnterRest": return this.handleNoteEntry(action, next, effects);
      case "CancelOrNavigate": {
        if (next.transport === "Playing") {
          effects.push({ type: "StopPlayback" });
          next = { ...next, transport: "Stopped", pausedSec: 0, activePlayheadFrame: null, loopRepCount: 1 };
        }
        const targetId = next.lastEnteredEventId ?? (score ? next.cursor.resolveEventAt(score)?.event.eventId : null) ?? null;
        return this.commit({ ...next, substate: "Navigate", chordStack: null, chordInputMode: false, selection: score && targetId ? Selection2D.single(score, targetId) : null }, [...effects, { type: "RenderOverlay" }, { type: "FocusCanvas" }]);
      }
      case "EnterNoteEntry": {
        next = this.stopIfPaused(next, effects);
        const loc = score && next.selection?.primaryEventId ? CursorPosition.findEventById(score, next.selection.primaryEventId) : null;
        return this.commit({ ...next, substate: "NoteEntry", cursor: loc ? GraceTupletPolicy.slotForEvent(loc) : next.cursor, selection: null }, [...effects, { type: "RenderOverlay" }]);
      }
      case "PointerClickEvent": case "MoveSelection": case "MoveBoundary": case "StepStaff": case "ExtendSelection":
      case "SelectVerticalSlice": case "SelectVoicePhrase": case "PointerDragSelection": case "CycleVoiceSlot": {
        const res = NavigationPolicy.applyAction(action, next);
        return this.commit(res.state, res.effects);
      }
      case "ApplyVoicing": {
        if (!score || !this.voicingSpec.isSatisfiedBy({ posture: next.posture, selection: next.selection, score })) return this.commit(next, effects);
        const info = next.selection!.resolveVocalSliceInfo(score)!;
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: { type: "ApplyVoicingTransform", kind: action.kind, measureId: info.measureId, offset: info.offset, pedalLock: next.pedalLock } }]);
      }
      case "TransposeSelection": case "DeleteSelection": {
        const sel = next.selection;
        if (!score) return this.commit(next, effects);
        if (sel) {
          next = this.stopIfPaused(next, effects);
          const cmd = action.type === "TransposeSelection"
            ? sel.buildTransposeBatch(score, { diatonicSteps: action.diatonicSteps, octaves: action.octaves })
            : sel.buildDeleteBatch(score);
          return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
        }
        const fallbackLoc = (next.lastEnteredEventId ? CursorPosition.findEventById(score, next.lastEnteredEventId) : null)
          ?? CursorPosition.previousEventBeforeSlot(score, next.cursor.staffId, next.cursor.voiceSlot, next.cursor.measureId, next.cursor.offset);
        if (!fallbackLoc) return this.commit(next, effects);
        next = this.stopIfPaused(next, effects);
        const singleCmd: Command = action.type === "TransposeSelection"
          ? { type: "TransposeEvent", measureId: fallbackLoc.measureId, voiceId: fallbackLoc.voiceId, eventId: fallbackLoc.event.eventId, diatonicSteps: action.diatonicSteps, octaves: action.octaves }
          : { type: "DeleteEvent", measureId: fallbackLoc.measureId, voiceId: fallbackLoc.voiceId, eventId: fallbackLoc.event.eventId };
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: singleCmd }]);
      }
      case "ToggleSlur":
      case "AddHairpin": {
        const cmd = score && next.selection ? next.selection.buildSlurOrHairpinCommand(score, action.type === "ToggleSlur" ? "slur" : action.direction) : null;
        if (!cmd) return this.commit(next, effects);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
      }
      case "ToggleTie": {
        const curEv = score ? next.cursor.resolveEventAt(score) : null;
        const nextEv = score && curEv && curEv.event.kind !== "rest" ? CursorPosition.stepEvent(score, curEv.event.eventId, 1) : null;
        const tieCmd = curEv && nextEv ? ChordVoicePolicy.buildChordTieCommands(curEv, nextEv) : null;
        if (!tieCmd) return this.commit(next, effects);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: tieCmd }]);
      }
      case "ToggleArticulation": case "ToggleFermata": case "ToggleOrnament": {
        const cmd = score ? ExpressionPolicy.buildCommand(action, score, next.cursor, next.selection, next.lastEnteredEventId) : null;
        if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: ExpressionPolicy.rejectionMessage(action) }]);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
      }
      case "InsertGraceNote": case "ToggleGraceSlash": case "ApplyTuplet": case "RemoveTuplet": {
        const cmd = score ? GraceTupletPolicy.buildCommand(action, score, next.cursor, next.selection, next.lastEnteredEventId) : null;
        if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: GraceTupletPolicy.rejectionMessage(action) }]);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "grace-tuplet", command: cmd }]);
      }
      case "ToggleRepeat": case "CycleVolta": case "SetVolta": case "CycleBarline": case "SetBarline": case "ClearVolta": {
        const cmd = score ? RepeatVoltaPolicy.buildCommand(action, score, next.cursor, next.selection) : null;
        if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: RepeatVoltaPolicy.rejectionMessage(action) }]);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
      }
      case "SetAccidental": {
        const evId = next.selection?.primaryEventId ?? next.lastEnteredEventId ?? (score ? next.cursor.resolveEventAt(score)?.event.eventId : undefined);
        const loc = score && evId
          ? (CursorPosition.findEventById(score, evId) ?? CursorPosition.previousEventBeforeSlot(score, next.cursor.staffId, next.cursor.voiceSlot, next.cursor.measureId, next.cursor.offset))
          : (score ? CursorPosition.previousEventBeforeSlot(score, next.cursor.staffId, next.cursor.voiceSlot, next.cursor.measureId, next.cursor.offset) : null);
        if (!loc || loc.event.kind === "rest") return this.commit(next, effects);
        next = this.stopIfPaused(next, effects);
        const cmd = loc.event.kind === "chord"
          ? ChordVoicePolicy.buildSetChordAccidentalCommand(loc, action.alter)
          : ({ type: "SetEventAccidental", measureId: loc.measureId, voiceId: loc.voiceId, eventId: loc.event.eventId, alter: action.alter } as const);
        return cmd ? this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]) : this.commit(next, effects);
      }
      case "SubmitDslStrip": {
        const { staffId, measureId, voiceId, offset } = next.cursor;
        if (!score || !staffId || !measureId || !voiceId || !offset) return this.commit(next, effects);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchDslStrip", request: { input: action.input, mode: action.mode, staffId, measureId, voiceId, offset }, advanceBar: Boolean(action.advanceBar) }]);
      }
      case "Undo": case "Redo": {
        next = DirectionNotesPolicy.closeInlineEditorsIfOpen(this.stopIfPaused(next, effects), effects);
        if (next.ghostDiff !== null) { next = { ...next, ghostDiff: null }; effects.push({ type: "TeardownGhostDiffAudio" }); }
        const rb = next.ghostFullScoreRollback ? FullScoreRollbackVO.from(next.ghostFullScoreRollback) : null;
        if (action.type === "Undo" && rb?.canUndo()) return this.commit({ ...next, ghostFullScoreRollback: rb.markUndone() }, [...effects, { type: "CommitGhostFullScore", scoreJson: rb.toState().beforeJson }]);
        if (action.type === "Redo" && rb?.canRedo()) return this.commit({ ...next, ghostFullScoreRollback: rb.markApplied() }, [...effects, { type: "CommitGhostFullScore", scoreJson: rb.toState().afterJson }]);
        return this.commit({ ...next, ghostFullScoreRollback: null }, [...effects, { type: action.type === "Undo" ? "UndoCommand" : "RedoCommand" }]);
      }
      case "AppendMeasure": next = this.stopIfPaused(next, effects); return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: { type: "AppendMeasure" } }]);
      case "DeleteMeasure": {
        const measureId = next.cursor.measureId;
        if (!measureId) return this.commit(next, effects);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: { type: "DeleteMeasure", measureId } }]);
      }
      case "SetPartInstrument": case "SetPartTransposition": {
        const cmd = score ? EnsemblePartPolicy.buildCommand(action, score, next.cursor, next.selection) : null;
        if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: EnsemblePartPolicy.rejectionMessage(action) }]);
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
      }
      case "AddPart": { const addCmd: Command = action; next = this.stopIfPaused(next, effects); return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: addCmd }]); }
      case "RemovePart": { if (!StaffArrangePolicy.canRemovePart(score)) return this.commit(next, [{ type: "AnnouncePolite", message: SOLE_PART_REMOVAL_MESSAGE }]); const remCmd: Command = action; next = this.stopIfPaused(next, effects); return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: remCmd }]); }
      case "SetMetadata": case "SetTimeSignature": case "SetPickupDuration": case "SetKeySignature":
      case "SetTempo": case "SetStaffClef": case "DispatchCommandDirect":
        next = this.stopIfPaused(next, effects);
        return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: action.type === "DispatchCommandDirect" ? action.command : (action as unknown as Command) }]);
    }
    return this.commit(next, effects);
  }

  private handleChordOrVoice(action: EditorAction, next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    const score = next.score;
    if (!score) return this.commit(next, effects);
    if (action.type === "SwitchVoiceSlot") {
      const switched = next.cursor.switchToVoiceSlot(score, action.voiceSlot);
      return switched ? this.commit({ ...next, cursor: switched }, [{ type: "RenderOverlay" }]) : this.commit(next, [{ type: "AnnouncePolite", message: `Voice V${action.voiceSlot + 1} does not exist in this measure.` }]);
    }
    if (action.type === "AddVoice" || action.type === "RemoveActiveVoice") {
      const cmd = action.type === "AddVoice" ? ChordVoicePolicy.buildAddVoiceCommand(score, next.cursor) : ChordVoicePolicy.buildRemoveActiveVoiceCommand(score, next.cursor);
      if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: action.type === "AddVoice" ? "Maximum 4 voices per staff." : "Primary voice V1 cannot be removed." }]);
      next = this.stopIfPaused(next, effects);
      return this.commit(next, [...effects, { type: "DispatchCommand", origin: "voice", command: cmd }]);
    }
    const loc = ChordVoicePolicy.resolveTargetPitchedEvent(score, next.cursor, next.selection?.primaryEventId ?? null, next.lastEnteredEventId);
    const res = !loc ? null : action.type === "AddChordInterval" ? ChordVoicePolicy.buildAddChordToneByInterval(loc, action.interval, EnsemblePartPolicy.resolveWrittenKeySignature(score, loc.partId, loc.measureIndex)) : ChordVoicePolicy.buildRemoveTopChordTone(loc);
    if (!res) return this.commit(next, [{ type: "AnnouncePolite", message: action.type === "RemoveTopChordTone" ? "No extra chord tone to remove." : "Cannot add chord interval here." }]);
    next = this.stopIfPaused(next, effects);
    return this.commit(next, [...effects, { type: "DispatchCommand", origin: "chord-entry", command: res.command }, { type: "AuditionChord", pitches: EnsemblePartPolicy.toSoundingMidiPitches(score, loc!.partId, res.midiPitches), partRole: loc!.partRole, timbre: TimbrePolicy.resolvePartTimbrePlan(score, loc!.partId, next.storedCustomTimbres) }]);
  }

  private handleNoteEntry(action: Extract<EditorAction, { type: "EnterPitch" | "EnterRest" }>, next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    const score = next.score;
    if (!score) return this.commit(next, effects);
    next = this.stopIfPaused(next, effects);
    const isNote = action.type === "EnterPitch";
    const mIdx = next.cursor.measureId ? Math.max(0, score.measureMap.findIndex((m) => m.measureId === next.cursor.measureId)) : 0;
    const activeTs = getTimeSignatureAt(score, mIdx);
    const origin = isNote && next.chordInputMode ? "chord-entry" : "edit";

    if (isNote && next.chordInputMode) {
      const atCursor = next.cursor.resolveEventAt(score);
      const res = atCursor && atCursor.event.kind !== "rest" ? ChordVoicePolicy.buildAddChordToneByStep(atCursor, action.step, EnsemblePartPolicy.resolveWrittenKeySignature(score, atCursor.partId, mIdx)) : null;
      if (res) return this.commit(next, [...effects, { type: "DispatchCommand", origin: "chord-entry", command: res.command }, { type: "AuditionChord", pitches: EnsemblePartPolicy.toSoundingMidiPitches(score, atCursor!.partId, res.midiPitches), partRole: atCursor!.partRole, timbre: TimbrePolicy.resolvePartTimbrePlan(score, atCursor!.partId, next.storedCustomTimbres) }]);
    }

    if (next.substate === "ChordStack" && next.chordStack && isNote) {
      const staffId = next.chordStack.activeStaffId() ?? next.cursor.staffId ?? "s1";
      const st = CursorPosition.listStaves(score).find((s) => s.staffId === staffId);
      const vId = st?.measures.find((mm) => mm.measureId === next.chordStack!.measureId)?.voices[0]?.voiceId ?? "v1";
      const adv = next.chordStack.advanceWithPitch(60 + (PITCH_SEMITONE[action.step] ?? 0));
      next = { ...next, chordStack: adv.next };
      effects.push(
        { type: "DispatchCommand", origin: "chord-stack", command: { type: "PutEvent", partId: st?.partId, staffId, measureId: adv.next.measureId, voiceId: vId, offset: adv.next.offset, kind: "note", duration: next.duration.resolveFraction(activeTs), pitchInput: { step: action.step }, autoTie: true } },
        { type: "AuditionChord", pitches: EnsemblePartPolicy.toSoundingMidiPitches(score, st?.partId, adv.pitches), partRole: st?.partRole, timbre: TimbrePolicy.resolvePartTimbrePlan(score, st?.partId, next.storedCustomTimbres) },
      );
      return this.commit(next, effects);
    }

    if (this.ghostEndSpec.isSatisfiedBy({ posture: next.posture, arrangeMode: next.substate, cursor: next.cursor })) {
      effects.push({ type: "DispatchCommand", origin, command: { type: "AppendMeasureAndPutEvent", partId: next.cursor.partId ?? undefined, staffId: next.cursor.staffId ?? undefined, voiceSlot: next.cursor.voiceSlot, kind: isNote ? "note" : "rest", duration: next.duration.resolveFraction(activeTs), pitchInput: isNote ? { step: action.step } : undefined } });
      return this.commit(next, effects);
    }

    const resolved = ShadowRhythmPolicy.resolveEntryDuration(score, next.posture, next.substate, next.cursor, next.duration, activeTs, next.shadowManualOverrideOffset);
    if (resolved.clearOverride) next = { ...next, shadowManualOverrideOffset: null };
    if (next.cursor.kind === "slot" && next.cursor.measureId && next.cursor.voiceId && next.cursor.offset) {
      effects.push({ type: "DispatchCommand", origin, command: { type: "PutEvent", partId: next.cursor.partId ?? undefined, staffId: next.cursor.staffId ?? undefined, measureId: next.cursor.measureId, voiceId: next.cursor.voiceId, offset: next.cursor.offset, kind: isNote ? "note" : "rest", duration: resolved.duration, pitchInput: isNote ? { step: action.step } : undefined, autoTie: isNote } });
    }
    return this.commit(next, effects);
  }

  private handleDispatchSucceeded(action: Extract<EditorAction, { type: "DispatchSucceeded" }>, next: EditorSnapshot, effects: EditorEffect[]): TransitionResult {
    const tSync = TimbrePolicy.reconcileAfterDispatch(action.origin, next, action.score);
    const rSync = RehearsalPolicy.reconcileAfterScoreLoad(action.origin, next, action.score);
    let substate: ArrangeSubstate = next.substate, focusScope = next.focusScope, chordInputMode = next.chordInputMode;
    if (action.origin === "preset") { substate = "NoteEntry"; chordInputMode = false; }
    else if (action.origin === "load") { substate = "Navigate"; chordInputMode = false; }
    else if (action.origin === "dsl") { focusScope = action.advanceStripBar ? "MiniDslStrip" : "Canvas"; if (!action.advanceStripBar) effects.push({ type: "FocusCanvas" }); }
    let cursor = action.origin === "timbre" || action.origin === "ghost-accept"
      ? next.cursor
      : ChordVoicePolicy.reconcileAfterDispatch(action.origin, next.score, action.score, next.cursor, action.createdEventId);
    let selection = next.selection, lastEnteredEventId = action.createdEventId ?? next.lastEnteredEventId;
    if (action.origin === "grace-tuplet") {
      const rec = GraceTupletPolicy.reconcileAfterDispatch(action.score, next.cursor, next.selection, action.createdEventId, next.lastEnteredEventId);
      cursor = rec.cursor; selection = rec.selection; lastEnteredEventId = rec.lastEnteredEventId;
    } else if (action.origin === "edit") {
      const rec = StaffArrangePolicy.reconcileAfterPartEdit({ prevScore: next.score, nextScore: action.score, prevCursor: next.cursor, nextCursor: cursor, prevSelection: next.selection, prevLastEnteredEventId: next.lastEnteredEventId, createdEventId: action.createdEventId });
      cursor = rec.cursor; selection = rec.selection; lastEnteredEventId = rec.lastEnteredEventId;
    } else if (action.origin === "chord-stack" && next.chordStack && next.chordStack.currentIndex === 0) {
      cursor = cursor.advanceAfterInsert(action.score, next.chordStack.measureId, next.chordStack.offset, next.duration.resolveFraction(getTimeSignatureAt(action.score, 0)));
      if (cursor.measureId && cursor.offset) next = { ...next, chordStack: ChordStackSession.startAt(action.score, cursor.measureId, cursor.offset) };
    }
    let ghostDiff = next.ghostDiff, ghostFullScoreRollback = next.ghostFullScoreRollback;
    if (action.origin !== "ghost-accept" && action.origin !== "timbre") {
      ghostFullScoreRollback = null;
      if (ghostDiff !== null) { ghostDiff = null; effects.push({ type: "TeardownGhostDiffAudio" }); }
    }
    const barReviews = action.origin === "load" || action.origin === "preset" ? BarReviewPolicy.sanitizeReviews(Object.values(next.barReviews).flat(), action.score) : next.barReviews;
    const activeBarReviewMeasureId = action.origin === "load" || action.origin === "preset" ? null : next.activeBarReviewMeasureId;
    next = {
      ...next, substate, focusScope, chordInputMode, score: action.score, history: action.history, diagnostics: action.diagnostics,
      cursor, selection, lastEnteredEventId, overflowActive: false, errorBanner: null, dslError: null,
      ghostDiff, ghostFullScoreRollback, barReviews, activeBarReviewMeasureId,
      rehearsal: rSync.rehearsal, loopRepCount: rSync.loopRepCount, activePopover: rSync.activePopover,
      lastShareLink: rSync.lastShareLink, activePlayheadFrame: rSync.activePlayheadFrame, pausedSec: rSync.pausedSec,
      timbreTargetPartId: tSync.timbreTargetPartId, timbreTargetPartIds: tSync.timbreTargetPartIds, storedCustomTimbres: tSync.storedCustomTimbres, hydratedCustomTimbreIds: tSync.hydratedCustomTimbreIds,
      warnings: action.origin === "load" || action.origin === "preset" ? (action.warnings ?? []) : next.warnings,
    };
    next = DirectionNotesPolicy.reconcileAfterDispatch(action.origin, next, action.score, effects);
    if (this.hotEditSpec.isSatisfiedBy({ posture: next.posture, transport: next.transport }) || (action.origin === "timbre" && next.transport === "Playing")) effects.push({ type: "CompileAndHotSwapPlan" });
    if (action.origin !== "timbre") effects.push({ type: "CoalescedRenderScore", layoutMode: next.layoutMode });
    effects.push(...rSync.effects, ...tSync.effects, { type: "SyncUnloadGuard", isDirty: action.history.isDirty });
    return this.commit(next, effects);
  }

  private commit(next: EditorSnapshot, effects: readonly EditorEffect[]): TransitionResult {
    this.snap = next;
    return { state: next, effects };
  }
}
