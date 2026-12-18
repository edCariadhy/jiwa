import type {
  AudioBackendMode,
  Command,
  DispatchResult,
  DomainError,
  HistoryMeta,
  PlaybackPlan,
  PlayheadFrame,
  ScoreDTO,
} from "../../contracts";
import type {
  EditorAction,
  EditorSnapshot,
  NavigationDirection,
  OverflowFeedback,
  PersistenceBadge,
  TransitionOutput,
} from "./actions";
import { CursorPosition, getRootTimeSignature, type LocatedEvent } from "./cursor";
import { DurationSelection } from "./durationSelection";
import type { DispatchOrigin, EditorEffect, PlayStartTarget } from "./effects";
import { RationalOffset } from "./rational";
import {
  CanMutateScoreSpec,
  IsGhostEndAppendSpec,
  RequiresDirtyDiscardConfirmSpec,
  RequiresStopBeforeEditSpec,
  type EditorMode,
} from "./specifications";

export type { EditorSnapshot, OverflowFeedback, PersistenceBadge, TransitionOutput };

const INITIAL_HISTORY: HistoryMeta = { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false };
const canMutateSpec = new CanMutateScoreSpec();
const requiresStopSpec = new RequiresStopBeforeEditSpec();
const isGhostEndSpec = new IsGhostEndAppendSpec();
const requiresDirtyConfirmSpec = new RequiresDirtyDiscardConfirmSpec();

function toScoreWideCommand(action: EditorAction): Command | null {
  if (action.type === "SetTimeSignature") return { type: "SetTimeSignature", beats: action.beats, beatType: action.beatType };
  if (action.type === "SetPickupDuration") return { type: "SetPickupDuration", capacityOverride: action.capacityOverride };
  if (action.type === "SetKeySignature") return { type: "SetKeySignature", fifths: action.fifths, mode: action.mode };
  if (action.type === "SetTempo") return { type: "SetTempo", bpm: action.bpm };
  if (action.type === "SetMetadata") return { type: "SetMetadata", title: action.title, composer: action.composer };
  return null;
}

function resolveMovedEvent(score: ScoreDTO, currentId: string, dir: NavigationDirection): LocatedEvent | null {
  if (dir === "left") return CursorPosition.stepEvent(score, currentId, -1);
  if (dir === "right") return CursorPosition.stepEvent(score, currentId, 1);
  if (dir === "bar-left") return CursorPosition.stepMeasure(score, currentId, -1);
  if (dir === "bar-right") return CursorPosition.stepMeasure(score, currentId, 1);
  return CursorPosition.jumpBoundary(score, dir === "home" ? "start" : "end");
}

export class EditorSessionFactory {
  public static createBooting(overflowFlashMs = 600): EditorSession {
    return new EditorSession(overflowFlashMs);
  }
}

/** Pure Aggregate Root owning the complete interactive editor session state machine. */
export class EditorSession {
  private _mode: EditorMode = "Booting";
  private _score: ScoreDTO | null = null;
  private _history: HistoryMeta = INITIAL_HISTORY;
  private _cursor: CursorPosition = CursorPosition.ghostEnd();
  private _selectedEventId: string | null = null;
  private _lastEnteredEventId: string | null = null;
  private _durationSelection: DurationSelection = DurationSelection.DEFAULT;
  private _audioMode: AudioBackendMode = "idle";
  private _pausedSec = 0;
  private _activePlayheadFrame: PlayheadFrame | null = null;
  private _overflowFeedback: OverflowFeedback | null = null;
  private _importError: DomainError | null = null;
  private _shortcutModalOpen = false;
  private _hasSavedOrLoaded = false;
  private _statusMessage = "Loading score engine...";

  public constructor(private readonly overflowFlashMs = 600) {}

  public getSnapshot(): EditorSnapshot {
    return {
      mode: this._mode, score: this._score, history: this._history, cursor: this._cursor,
      selectedEventId: this._selectedEventId, lastEnteredEventId: this._lastEnteredEventId,
      durationSelection: this._durationSelection, audioMode: this._audioMode, pausedSec: this._pausedSec,
      activePlayheadFrame: this._activePlayheadFrame, overflowFeedback: this._overflowFeedback,
      importError: this._importError, shortcutModalOpen: this._shortcutModalOpen,
      persistenceBadge: this.derivePersistenceBadge(), statusMessage: this._statusMessage,
    };
  }

  public derivePersistenceBadge(): PersistenceBadge {
    if (this._history.revision !== this._history.cleanRevision) return "Dirty";
    return this._hasSavedOrLoaded || this._history.cleanRevision > 0 ? "Saved" : "NewClean";
  }

  public isPlanStale(cachedPlan: PlaybackPlan | null): boolean {
    return !cachedPlan || cachedPlan.scoreRevision !== this._history.revision;
  }

  public resolvePlayStartSec(plan: PlaybackPlan, target: PlayStartTarget): number {
    if (target.kind === "zero") return 0;
    if (target.kind === "paused") return target.sec;
    return this.findEventStartSec(plan, target.eventId);
  }

  public applyAction(action: EditorAction): TransitionOutput {
    if (this._mode === "Booting") {
      return action.type === "BootSucceeded" ? this.applyBoot(action.score, action.history) : this.out([]);
    }
    const scoreWideCmd = toScoreWideCommand(action);
    if (scoreWideCmd) return this.applyScoreWideCommand(scoreWideCmd, { kind: "score-wide" });

    switch (action.type) {
      case "BootSucceeded": return this.out([]);
      case "ToggleShortcutModal":
        this._shortcutModalOpen = action.open ?? !this._shortcutModalOpen;
        return this.out(this._shortcutModalOpen ? [] : [{ type: "FocusCanvas" }]);
      case "BlurTextInput": return this.out([{ type: "BlurActiveInput" }, { type: "FocusCanvas" }]);
      case "DismissImportError": this._importError = null; return this.out([]);
      case "ClearOverflowFeedback": this._overflowFeedback = null; return this.out([{ type: "RenderOverlay" }]);
      case "BackendChanged": this._audioMode = action.backendMode; return this.out([]);
      case "ReservedKeyHint":
        this._statusMessage = action.key === "1"
          ? "32nd notes (1) arrive in Epic 2; use 2–7 for Epic 1 durations."
          : "Dotted durations (.) arrive in Epic 2; use 2–7 for Epic 1 durations.";
        return this.out([{ type: "AnnouncePolite", message: this._statusMessage }]);
      case "SaveRequested": return this.out([{ type: "ExportAndDownloadJson" }, { type: "MarkClean" }]);
      case "SaveSucceeded":
        this._history = action.history;
        this._hasSavedOrLoaded = true;
        this._statusMessage = "Saved score (.jiwa.json)";
        return this.out([{ type: "SyncUnloadGuard", isDirty: false }, { type: "AnnouncePolite", message: this._statusMessage }]);
      case "OpenRequested":
        return this.out([requiresDirtyConfirmSpec.isSatisfiedBy(this._history) ? { type: "ConfirmDiscardAndOpen" } : { type: "PickAndLoadJson" }]);
      case "LoadDemoRequested": {
        const slug = action.slug ?? "happy-birthday";
        return this.out([requiresDirtyConfirmSpec.isSatisfiedBy(this._history) ? { type: "ConfirmDiscardAndLoadDemo", slug } : { type: "LoadBundledDemo", slug }]);
      }
      case "LoadSucceeded": return this.applyLoadSucceeded(action.score, action.history);
      case "LoadFailed":
        this._importError = action.error;
        this._statusMessage = action.error.message;
        return this.out([{ type: "AnnounceAssertive", message: action.error.message }]);
      case "SelectDuration": return this.applySelectDuration(action.slot);
      case "PlayToggle": return this.applyPlayToggle(false);
      case "PlayFromStart": return this.applyPlayToggle(true);
      case "PlayheadTick":
        if (this._mode !== "Playing") return this.out([]);
        this._activePlayheadFrame = action.frame;
        return this.out([{ type: "UpdatePlayheadFastPath", frame: action.frame }]);
      case "PlaybackPausedSynced":
        this._pausedSec = action.pausedSec;
        return this.out([]);
      case "VisibilityHidden":
        return this._mode === "Playing" ? this.pausePlayback("Playback paused (tab inactive)") : this.out([]);
      case "PlaybackEnded":
        return (this._mode === "Playing" || this._mode === "Paused")
          ? this.stopToNavigate(CursorPosition.jumpBoundary(this._score!, "start")?.event.eventId ?? null, "Playback finished")
          : this.out([]);
      case "CancelOrNavigate": return this.applyCancelOrNavigate();
      case "EnterNoteEntry": return this.applyEnterNoteEntry();
      case "PointerClickEvent": return this.applyPointerClick(action.eventId);
      case "MoveSelection": return this.applyMoveSelection(action.direction);
      case "EnterPitch": return this.applyEnterEvent("note", action.step);
      case "EnterRest": return this.applyEnterEvent("rest");
      case "TransposePitch": return this.applyModifyTargetedEvent({ kind: "transpose", diatonicSteps: action.diatonicSteps, octaves: action.octaves });
      case "SetAccidental": return this.applyModifyTargetedEvent({ kind: "accidental", alter: action.alter });
      case "ResizeDuration": return this.applyResizeDuration(action.duration);
      case "BackspaceEvent": return this.applyDeleteEvent(true);
      case "DeleteEvent": return this.applyDeleteEvent(false);
      case "AppendMeasure": return this.applyScoreWideCommand({ type: "AppendMeasure" }, { kind: "append-measure", wasGhostEnd: this._cursor.isGhostEnd() });
      case "DeleteMeasure": return this.applyDeleteMeasure();
      case "Undo": return this.applyHistory("undo");
      case "Redo": return this.applyHistory("redo");
      default: return this.out([]);
    }
  }

  public handleDispatchResult(origin: DispatchOrigin, res: DispatchResult, updatedScore?: ScoreDTO): TransitionOutput {
    if (!res.ok) {
      this._history = res.history;
      if (res.error.code === "ErrBarOverflow" && res.error.overflow) {
        const rem = RationalOffset.fromFraction(res.error.overflow.remainingCapacity);
        const att = RationalOffset.fromFraction(res.error.overflow.attemptedDuration);
        const message = `Bar full: ${rem.toDisplayString()} beat capacity remaining, attempted ${att.toDisplayString()}.`;
        this._overflowFeedback = { details: res.error.overflow, message };
        this._statusMessage = message;
        return this.out([{ type: "RenderOverlay" }, { type: "TriggerOverflowFlash", durationMs: this.overflowFlashMs }, { type: "AnnounceAssertive", message }]);
      }
      this._statusMessage = res.error.message;
      return this.out([{ type: "AnnounceAssertive", message: res.error.message }]);
    }

    const nextScore = updatedScore ?? res.fullScore ?? this._score;
    this._score = nextScore;
    this._history = res.history;
    this._overflowFeedback = null;
    this._importError = null;
    if (nextScore) this.reconcilePositionAfterMutation(origin, res.createdEventId, nextScore);
    return this.out([{ type: "RenderScore" }, { type: "SyncUnloadGuard", isDirty: res.history.isDirty }]);
  }

  private applyBoot(score: ScoreDTO, history: HistoryMeta): TransitionOutput {
    this._mode = "NoteEntry";
    this._score = score;
    this._history = history;
    this._cursor = CursorPosition.startOfScore(score);
    this._durationSelection = DurationSelection.DEFAULT;
    this._hasSavedOrLoaded = false;
    this._statusMessage = "Note Entry — Bar 1";
    return this.out([{ type: "RenderScore" }, { type: "SyncUnloadGuard", isDirty: history.isDirty }, { type: "FocusCanvas" }]);
  }

  private reconcilePositionAfterMutation(origin: DispatchOrigin, createdEventId: string | undefined, nextScore: ScoreDTO): void {
    if (origin.kind === "insert") {
      this._lastEnteredEventId = createdEventId ?? null;
      const mId = origin.isGhostAppend ? nextScore.measureMap[nextScore.measureMap.length - 1]?.measureId : origin.measureId;
      if (mId) {
        this._cursor = this._cursor.advanceAfterInsert(nextScore, mId, origin.isGhostAppend ? RationalOffset.ZERO : origin.offset, origin.duration);
      }
      return;
    }
    if (origin.kind === "delete-event") {
      if (this._lastEnteredEventId === origin.deletedEventId) this._lastEnteredEventId = null;
      if (this._mode === "NoteEntry" && origin.nextCursor) this._cursor = origin.nextCursor;
      else if (this._mode === "Navigate") {
        const located = CursorPosition.slot(origin.targetMeasureId, origin.targetVoiceId, origin.targetOffset).resolveEventAt(nextScore);
        this._selectedEventId = located?.event.eventId ?? CursorPosition.jumpBoundary(nextScore, "start")?.event.eventId ?? null;
      }
      return;
    }
    if (origin.kind === "append-measure") {
      if (this._mode === "NoteEntry" && origin.wasGhostEnd) {
        const lastMeasure = nextScore.parts[0]?.staves[0]?.measures.at(-1);
        const firstVoice = lastMeasure?.voices[0];
        if (lastMeasure && firstVoice) this._cursor = CursorPosition.slot(lastMeasure.measureId, firstVoice.voiceId, RationalOffset.ZERO);
      }
      return;
    }
    if (origin.kind !== "modify-event") this.clampCursorAndSelectionToScore(nextScore);
  }

  private clampCursorAndSelectionToScore(score: ScoreDTO): void {
    if (this._lastEnteredEventId && !CursorPosition.findEventById(score, this._lastEnteredEventId)) this._lastEnteredEventId = null;
    if (this._selectedEventId && !CursorPosition.findEventById(score, this._selectedEventId)) {
      this._selectedEventId = CursorPosition.jumpBoundary(score, "start")?.event.eventId ?? null;
    }
    if (!this._cursor.isGhostEnd()) {
      const located = this._cursor.resolveEventAt(score);
      this._cursor = located ? CursorPosition.slot(located.measureId, located.voiceId, located.offset) : CursorPosition.startOfScore(score);
    }
  }

  private applyLoadSucceeded(score: ScoreDTO, history: HistoryMeta): TransitionOutput {
    this._score = score;
    this._history = history;
    this._mode = "Navigate";
    this._selectedEventId = CursorPosition.jumpBoundary(score, "start")?.event.eventId ?? null;
    this._lastEnteredEventId = null;
    this._cursor = CursorPosition.startOfScore(score);
    this._pausedSec = 0;
    this._activePlayheadFrame = null;
    this._importError = null;
    this._overflowFeedback = null;
    this._hasSavedOrLoaded = true;
    this._statusMessage = `Loaded "${score.metadata.title || "Score"}"`;
    return this.out([{ type: "StopPlayback" }, { type: "RenderScore" }, { type: "SyncUnloadGuard", isDirty: false }, { type: "FocusCanvas" }]);
  }

  private applySelectDuration(slot: DurationSelection["slot"]): TransitionOutput {
    this._durationSelection = DurationSelection.fromSlot(slot);
    if (!this._score) return this.out([]);
    this._statusMessage = `Duration: ${this._durationSelection.label(getRootTimeSignature(this._score))}`;
    return this.out([{ type: "AnnouncePolite", message: this._statusMessage }]);
  }

  private applyPlayToggle(fromStart: boolean): TransitionOutput {
    if (!this._score || this._score.measureMap.length === 0) return this.out([]);
    if (this._mode === "Playing" && !fromStart) return this.pausePlayback("Paused");
    if (this._mode === "Playing" && fromStart) {
      this._pausedSec = 0;
      this._activePlayheadFrame = null;
    }
    const target = this.capturePlayStartTarget(fromStart);
    this._mode = "Playing";
    this._overflowFeedback = null;
    this._statusMessage = "Playing";
    return this.out([{ type: "SyncUnlockAudio" }, { type: "CompilePlanIfStale" }, { type: "StartPlayback", target }, { type: "RenderOverlay" }, { type: "AnnouncePolite", message: "Playing" }]);
  }

  private capturePlayStartTarget(fromStart: boolean): PlayStartTarget {
    if (fromStart) return { kind: "zero" };
    if (this._mode === "Paused") return { kind: "paused", sec: this._pausedSec };
    if (this._mode === "NoteEntry" && this._score) {
      return this._cursor.isGhostEnd()
        ? { kind: "zero" }
        : { kind: "event", eventId: this._cursor.resolveEventAt(this._score)?.event.eventId ?? null };
    }
    return this._mode === "Navigate" ? { kind: "event", eventId: this._selectedEventId } : { kind: "zero" };
  }

  private pausePlayback(message: string): TransitionOutput {
    this._pausedSec = this._activePlayheadFrame?.timeSec ?? this._pausedSec;
    this._mode = "Paused";
    this._statusMessage = message;
    return this.out([{ type: "PausePlayback" }, { type: "RenderOverlay" }, { type: "AnnouncePolite", message }]);
  }

  private stopToNavigate(targetEventId: string | null, message: string): TransitionOutput {
    this._mode = "Navigate";
    this._pausedSec = 0;
    this._activePlayheadFrame = null;
    this._selectedEventId = targetEventId;
    this._statusMessage = message;
    return this.out([{ type: "StopPlayback" }, { type: "RenderOverlay" }, { type: "AnnouncePolite", message }]);
  }

  private applyCancelOrNavigate(): TransitionOutput {
    if (this._shortcutModalOpen) { this._shortcutModalOpen = false; return this.out([{ type: "FocusCanvas" }]); }
    if (!this._score) return this.out([]);
    if (this._mode === "Playing" || this._mode === "Paused") {
      const targetId = this._activePlayheadFrame?.activeEventId ?? this._selectedEventId ?? CursorPosition.jumpBoundary(this._score, "start")?.event.eventId ?? null;
      return this.stopToNavigate(targetId, "Navigate");
    }
    if (this._mode === "NoteEntry") {
      this._mode = "Navigate";
      this._selectedEventId = this._lastEnteredEventId ?? this._cursor.resolveEventAt(this._score)?.event.eventId ?? CursorPosition.jumpBoundary(this._score, "start")?.event.eventId ?? null;
      this._overflowFeedback = null;
      this._statusMessage = "Navigate";
      return this.out([{ type: "RenderOverlay" }, { type: "AnnouncePolite", message: "Navigate mode" }]);
    }
    return this.out([]);
  }

  private applyEnterNoteEntry(): TransitionOutput {
    if (!this._score) return this.out([]);
    if (this._mode === "Playing") return this.rejectWhilePlaying();
    const effects = this.stopPausedIfNeeded(true);
    const located = (this._selectedEventId ? CursorPosition.findEventById(this._score, this._selectedEventId) : null) ?? CursorPosition.jumpBoundary(this._score, "start");
    this._mode = "NoteEntry";
    if (located) {
      this._cursor = CursorPosition.slot(located.measureId, located.voiceId, located.offset);
      this._lastEnteredEventId = located.event.kind === "note" ? located.event.eventId : null;
    } else {
      this._cursor = CursorPosition.startOfScore(this._score);
    }
    this._statusMessage = "Note Entry";
    effects.push({ type: "RenderOverlay" }, { type: "AnnouncePolite", message: "Note Entry mode" });
    return this.out(effects);
  }

  private applyPointerClick(eventId: string): TransitionOutput {
    if (!this._score || !CursorPosition.findEventById(this._score, eventId)) return this.out([]);
    const effects: EditorEffect[] = [];
    if (this._mode === "Playing" || requiresStopSpec.isSatisfiedBy(this._mode)) {
      effects.push({ type: "StopPlayback" });
      this._pausedSec = 0;
      this._activePlayheadFrame = null;
    }
    this._mode = "Navigate";
    this._selectedEventId = eventId;
    this._overflowFeedback = null;
    this._statusMessage = "Navigate";
    effects.push({ type: "RenderOverlay" }, { type: "FocusCanvas" });
    return this.out(effects);
  }

  private applyMoveSelection(direction: NavigationDirection): TransitionOutput {
    if (!this._score) return this.out([]);
    if (this._mode === "Playing") return this.rejectWhilePlaying();
    const effects = this.stopPausedIfNeeded();
    const currentId = this._selectedEventId ?? this._lastEnteredEventId ?? this._cursor.resolveEventAt(this._score)?.event.eventId ?? CursorPosition.jumpBoundary(this._score, "start")?.event.eventId ?? null;
    if (!currentId) return this.out([]);
    const next = resolveMovedEvent(this._score, currentId, direction);
    if (!next) return this.out([]);
    this._mode = "Navigate";
    this._selectedEventId = next.event.eventId;
    this._overflowFeedback = null;
    this._statusMessage = `Navigate — Bar ${next.measureIndex + 1}`;
    effects.push({ type: "RenderOverlay" }, { type: "ScrollEventIntoView", eventId: next.event.eventId });
    return this.out(effects);
  }

  private applyEnterEvent(kind: "note" | "rest", step?: "C" | "D" | "E" | "F" | "G" | "A" | "B"): TransitionOutput {
    if (!this._score) return this.out([]);
    if (this._mode === "Playing") return this.rejectWhilePlaying();
    if (this._mode === "Paused") {
      this._statusMessage = "Paused — press Space to resume, or N to edit here.";
      return this.out([{ type: "AnnouncePolite", message: this._statusMessage }]);
    }
    if (this._mode === "Navigate") {
      const located = this._selectedEventId ? CursorPosition.findEventById(this._score, this._selectedEventId) : CursorPosition.jumpBoundary(this._score, "start");
      if (!located) return this.out([]);
      this._mode = "NoteEntry";
      this._cursor = CursorPosition.slot(located.measureId, located.voiceId, located.offset);
    }
    const duration = this._durationSelection.resolveFraction(getRootTimeSignature(this._score));
    const pitchInput = kind === "note" && step ? { step } : undefined;
    if (isGhostEndSpec.isSatisfiedBy({ mode: this._mode, cursor: this._cursor })) {
      return this.out([{ type: "DispatchCommand", command: { type: "AppendMeasureAndPutEvent", kind, duration: duration.toFractionDTO(), pitchInput }, origin: { kind: "insert", measureId: "", offset: RationalOffset.ZERO, duration, isGhostAppend: true } }]);
    }
    const { measureId, voiceId, offset } = this._cursor;
    if (!measureId || !voiceId || !offset) return this.out([]);
    return this.out([{ type: "DispatchCommand", command: { type: "PutEvent", measureId, voiceId, offset: offset.toFractionDTO(), kind, duration: duration.toFractionDTO(), pitchInput }, origin: { kind: "insert", measureId, offset, duration, isGhostAppend: false } }]);
  }

  private applyModifyTargetedEvent(mod: { readonly kind: "transpose"; readonly diatonicSteps?: number; readonly octaves?: number } | { readonly kind: "accidental"; readonly alter: -1 | 0 | 1 }): TransitionOutput {
    if (!this._score || this._mode === "Playing") return this._mode === "Playing" ? this.rejectWhilePlaying() : this.out([]);
    if (!canMutateSpec.isSatisfiedBy(this._mode)) return this.out([]);
    const targetId = this._mode === "Navigate" ? this._selectedEventId : this._lastEnteredEventId;
    const located = targetId ? CursorPosition.findEventById(this._score, targetId) : null;
    if (!located || located.event.kind !== "note") return this.out([]);
    const command: Command = mod.kind === "transpose"
      ? { type: "TransposeEvent", measureId: located.measureId, voiceId: located.voiceId, eventId: located.event.eventId, diatonicSteps: mod.diatonicSteps, octaves: mod.octaves }
      : { type: "SetEventAccidental", measureId: located.measureId, voiceId: located.voiceId, eventId: located.event.eventId, alter: mod.alter };
    return this.out([{ type: "DispatchCommand", command, origin: { kind: "modify-event", eventId: located.event.eventId } }]);
  }

  private applyResizeDuration(duration: { readonly num: number; readonly den: number }): TransitionOutput {
    if (!this._score || this._mode === "Playing") return this._mode === "Playing" ? this.rejectWhilePlaying() : this.out([]);
    if (this._mode !== "Navigate" || !this._selectedEventId) return this.out([]);
    const located = CursorPosition.findEventById(this._score, this._selectedEventId);
    if (!located) return this.out([]);
    return this.out([{ type: "DispatchCommand", command: { type: "SetEventDuration", measureId: located.measureId, voiceId: located.voiceId, eventId: located.event.eventId, duration }, origin: { kind: "modify-event", eventId: located.event.eventId } }]);
  }

  private applyDeleteEvent(isBackspace: boolean): TransitionOutput {
    if (!this._score || this._mode === "Playing") return this._mode === "Playing" ? this.rejectWhilePlaying() : this.out([]);
    if (!canMutateSpec.isSatisfiedBy(this._mode)) return this.out([]);
    const located = this._mode === "Navigate"
      ? (this._selectedEventId ? CursorPosition.findEventById(this._score, this._selectedEventId) : null)
      : isBackspace ? CursorPosition.previousEventBeforeSlot(this._score, this._cursor) : this._cursor.resolveEventAt(this._score);
    if (!located) return this.out([]);
    const nextCursor = this._mode === "NoteEntry" && isBackspace ? CursorPosition.slot(located.measureId, located.voiceId, located.offset) : null;
    return this.out([{ type: "DispatchCommand", command: { type: "DeleteEvent", measureId: located.measureId, voiceId: located.voiceId, eventId: located.event.eventId }, origin: { kind: "delete-event", nextCursor, targetMeasureId: located.measureId, targetVoiceId: located.voiceId, targetOffset: located.offset, deletedEventId: located.event.eventId } }]);
  }

  private applyDeleteMeasure(): TransitionOutput {
    if (!this._score || this._mode === "Playing") return this._mode === "Playing" ? this.rejectWhilePlaying() : this.out([]);
    const effects = this.stopPausedIfNeeded();
    const targetMeasureId = this._mode === "Navigate" && this._selectedEventId
      ? CursorPosition.findEventById(this._score, this._selectedEventId)?.measureId
      : this._cursor.measureId ?? this._score.measureMap.at(-1)?.measureId;
    if (!targetMeasureId) return this.out([]);
    const idx = this._score.measureMap.findIndex((m) => m.measureId === targetMeasureId);
    effects.push({ type: "DispatchCommand", command: { type: "DeleteMeasure", measureId: targetMeasureId }, origin: { kind: "delete-measure", deletedIndex: Math.max(0, idx) } });
    return this.out(effects);
  }

  private applyScoreWideCommand(command: Command, origin: DispatchOrigin): TransitionOutput {
    if (!this._score || this._mode === "Playing") return this._mode === "Playing" ? this.rejectWhilePlaying() : this.out([]);
    const effects = this.stopPausedIfNeeded();
    effects.push({ type: "DispatchCommand", command, origin });
    return this.out(effects);
  }

  private applyHistory(op: "undo" | "redo"): TransitionOutput {
    if (!this._score || this._mode === "Playing") return this._mode === "Playing" ? this.rejectWhilePlaying() : this.out([]);
    const effects = this.stopPausedIfNeeded();
    const origin: DispatchOrigin = { kind: "history", op };
    effects.push(op === "undo" ? { type: "DispatchUndo", origin } : { type: "DispatchRedo", origin });
    return this.out(effects);
  }

  private stopPausedIfNeeded(preservePausedTarget = false): EditorEffect[] {
    if (!requiresStopSpec.isSatisfiedBy(this._mode)) return [];
    if (preservePausedTarget && this._activePlayheadFrame?.activeEventId) this._selectedEventId = this._activePlayheadFrame.activeEventId;
    this._mode = "Navigate";
    this._pausedSec = 0;
    this._activePlayheadFrame = null;
    return [{ type: "StopPlayback" }];
  }

  private rejectWhilePlaying(): TransitionOutput {
    const message = "Playing — press Space to pause or Esc to stop and edit.";
    this._statusMessage = message;
    return this.out([{ type: "AnnouncePolite", message }]);
  }

  private findEventStartSec(plan: PlaybackPlan, eventId: string | null): number {
    return eventId ? (plan.events.find((e) => e.eventId === eventId)?.startSec ?? 0) : 0;
  }

  private out(effects: readonly EditorEffect[]): TransitionOutput {
    return { snapshot: this.getSnapshot(), effects };
  }
}
