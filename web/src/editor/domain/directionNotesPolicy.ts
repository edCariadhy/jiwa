import type {
  Command,
  DirectionCategory,
  DirectionPlacement,
  DirectionSpanDTO,
  DirectorNoteDTO,
  ScoreDTO,
} from "../../contracts";
import type { DirectionEditorState, DirectorNoteEditorState, EditorAction, EditorSnapshot } from "./actions";
import { CursorPosition, type LocatedEvent } from "./cursor";
import type { EditorEffect } from "./effects";
import { RepeatVoltaPolicy } from "./repeatVoltaPolicy";
import type { Selection2D } from "./selection2d";
import { BaseSpec, CanMutateInPostureSpec, RequiresStopBeforeEditSpec } from "./specifications";
import { StaffArrangePolicy } from "./staffArrangePolicy";

export const DIRECTION_MAX_RUNES = 120;
export const DIRECTOR_NOTE_MAX_RUNES = 280;

export type DirectionNotesAction = Extract<
  EditorAction,
  | { type: "SetDynamic" } | { type: "AddDynamic" } | { type: "QuickTechniqueDirection" }
  | { type: "OpenDirectionEditor" } | { type: "OpenDirectionEditorById" }
  | { type: "SaveDirectionEditor" } | { type: "DeleteDirectionEditor" } | { type: "CloseDirectionEditor" }
  | { type: "OpenDirectorNoteEditor" } | { type: "SaveDirectorNoteEditor" }
  | { type: "DeleteDirectorNoteEditor" } | { type: "CloseDirectorNoteEditor" }
  | { type: "ToggleDirectorNotesInRehearse" }
>;

export interface DirectionNotesTransition {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

export interface InlineEditorAnchorContext {
  readonly score: ScoreDTO;
  readonly directionEditor: DirectionEditorState | null;
  readonly directorNoteEditor: DirectorNoteEditorState | null;
}

type DraftResult<T> = { readonly ok: true; readonly draft: T } | { readonly ok: false; readonly error: string };
const CAN_MUTATE_SPEC = new CanMutateInPostureSpec();
const STOP_BEFORE_EDIT_SPEC = new RequiresStopBeforeEditSpec();

function stopIfPaused(snap: EditorSnapshot, effects: EditorEffect[]): EditorSnapshot {
  if (!STOP_BEFORE_EDIT_SPEC.isSatisfiedBy(snap.transport)) return snap;
  effects.push({ type: "StopPlayback" });
  return { ...snap, transport: "Stopped", pausedSec: 0, activePlayheadFrame: null, loopRepCount: 1 };
}

function stopAndDispatch(snap: EditorSnapshot, command: Command): { readonly state: EditorSnapshot; readonly effects: EditorEffect[] } {
  const effects: EditorEffect[] = [];
  const state = stopIfPaused(snap, effects);
  effects.push({ type: "DispatchCommand", origin: "edit", command });
  return { state, effects };
}

function findDirectionSpan(score: ScoreDTO, spanId: string): DirectionSpanDTO | null {
  return score.spans.find((s): s is DirectionSpanDTO => s.kind === "direction" && s.spanId === spanId) ?? null;
}

function findDirectionAt(score: ScoreDTO, staffId: string, startEventId: string, category?: DirectionCategory): DirectionSpanDTO | null {
  return score.spans.find((s): s is DirectionSpanDTO =>
    s.kind === "direction" && s.staffId === staffId && s.startEventId === startEventId && (category === undefined || s.category === category),
  ) ?? null;
}

const findDirectorNoteById = (score: ScoreDTO, noteId: string): DirectorNoteDTO | null =>
  (score.directorNotes ?? []).find((note) => note.noteId === noteId) ?? null;

const measureNumberForId = (score: ScoreDTO, measureId: string): number =>
  score.measureMap.findIndex((m) => m.measureId === measureId) + 1;

function closeTransition(snap: EditorSnapshot, extraEffects: EditorEffect[] = []): DirectionNotesTransition {
  return { state: { ...snap, directionEditor: null, directorNoteEditor: null, focusScope: "Canvas" }, effects: [...extraEffects, { type: "FocusCanvas" }] };
}

function openDirectionTransition(snap: EditorSnapshot, staffId: string, startEventId: string, existing: DirectionSpanDTO | null): DirectionNotesTransition {
  const openKey = snap.inlineEditorSeq + 1;
  return {
    state: {
      ...snap,
      directionEditor: {
        openKey, spanId: existing?.spanId ?? null, staffId, startEventId,
        category: existing?.category ?? "expression", text: existing?.text ?? "", placement: existing?.placement ?? "above", error: null,
      },
      directorNoteEditor: null, activePopover: "none", focusScope: "InlineTokenEditor", dslError: null, inlineEditorSeq: openKey,
    },
    effects: [{ type: "FocusScopeElement", scope: "InlineTokenEditor", target: "direction-editor" }],
  };
}

function openDirectorNoteTransition(snap: EditorSnapshot, measureId: string, measureNumber: number, existing: DirectorNoteDTO | null): DirectionNotesTransition {
  const openKey = snap.inlineEditorSeq + 1;
  return {
    state: {
      ...snap,
      directionEditor: null,
      directorNoteEditor: { openKey, noteId: existing?.noteId ?? null, measureId, measureNumber, text: existing?.text ?? "", error: null },
      activePopover: "none", focusScope: "InlineTokenEditor", dslError: null, inlineEditorSeq: openKey,
    },
    effects: [{ type: "FocusScopeElement", scope: "InlineTokenEditor", target: "director-note-editor" }],
  };
}

function validateRuneText(rawText: string, max: number, label: string): { readonly ok: true; readonly text: string; readonly runes: number } | { readonly ok: false; readonly error: string } {
  const text = rawText.trim();
  const runes = Array.from(text).length;
  if (runes === 0) return { ok: false, error: `${label} cannot be empty.` };
  if (runes > max) return { ok: false, error: `${label} must be ${max} characters or fewer.` };
  return { ok: true, text, runes };
}

export class CanEditInlineDirectionsSpec extends BaseSpec<EditorSnapshot> {
  public isSatisfiedBy(snap: EditorSnapshot): boolean {
    return snap.posture === "arrange" && !snap.rehearsal.readOnlyHashLock && snap.score !== null;
  }
}

export class IsInlineEditorAnchorAliveSpec extends BaseSpec<InlineEditorAnchorContext> {
  public isSatisfiedBy(ctx: InlineEditorAnchorContext): boolean {
    const { score, directionEditor: dir, directorNoteEditor: note } = ctx;
    if (dir && (!CursorPosition.findEventById(score, dir.startEventId) || (dir.spanId && !findDirectionSpan(score, dir.spanId)))) {
      return false;
    }
    if (note && (measureNumberForId(score, note.measureId) === 0 || (note.noteId && !findDirectorNoteById(score, note.noteId)))) {
      return false;
    }
    return true;
  }
}

const IS_ANCHOR_ALIVE_SPEC = new IsInlineEditorAnchorAliveSpec();

export class DirectionDraftVO {
  private constructor(
    private readonly dirCategory: DirectionCategory,
    private readonly dirText: string,
    private readonly dirPlacement: DirectionPlacement,
    private readonly dirRuneCount: number,
  ) { Object.freeze(this); }

  public static parse(category: DirectionCategory, rawText: string, placement: DirectionPlacement = "above"): DraftResult<DirectionDraftVO> {
    const res = validateRuneText(rawText, DIRECTION_MAX_RUNES, "Direction text");
    return res.ok ? { ok: true, draft: new DirectionDraftVO(category, res.text, placement, res.runes) } : res;
  }

  public category(): DirectionCategory { return this.dirCategory; }
  public text(): string { return this.dirText; }
  public placement(): DirectionPlacement { return this.dirPlacement; }
  public runeCount(): number { return this.dirRuneCount; }

  public toUpsertCommand(staffId: string, startEventId: string, spanId?: string | null): Command {
    return { type: "UpsertDirection", ...(spanId ? { spanId } : {}), staffId, startEventId, category: this.dirCategory, text: this.dirText, placement: this.dirPlacement };
  }
}

export class DirectorNoteDraftVO {
  private constructor(private readonly noteText: string, private readonly noteRuneCount: number) { Object.freeze(this); }

  public static parse(rawText: string): DraftResult<DirectorNoteDraftVO> {
    const res = validateRuneText(rawText, DIRECTOR_NOTE_MAX_RUNES, "Director note");
    return res.ok ? { ok: true, draft: new DirectorNoteDraftVO(res.text, res.runes) } : res;
  }

  public text(): string { return this.noteText; }
  public runeCount(): number { return this.noteRuneCount; }

  public toUpsertCommand(measureId: string, noteId?: string | null): Command {
    return { type: "UpsertDirectorNote", ...(noteId ? { noteId } : {}), measureId, text: this.noteText };
  }
}

export class DirectionNotesPolicy {
  public static initialSnapshotFields(): Pick<
    EditorSnapshot,
    "directionEditor" | "directorNoteEditor" | "directorNotesVisibleInRehearse" | "inlineEditorSeq"
  > {
    return { directionEditor: null, directorNoteEditor: null, directorNotesVisibleInRehearse: true, inlineEditorSeq: 0 };
  }

  public static clearedEditors(): Pick<EditorSnapshot, "directionEditor" | "directorNoteEditor"> {
    return { directionEditor: null, directorNoteEditor: null };
  }

  public static resolveEventTarget(score: ScoreDTO, cursor: CursorPosition, selection: Selection2D | null, lastEnteredEventId: string | null): LocatedEvent | null {
    if (selection !== null) {
      const primary = selection.primaryEventId ? CursorPosition.findEventById(score, selection.primaryEventId) : null;
      return primary ?? selection.resolveLocatedEvents(score)[0] ?? null;
    }
    return StaffArrangePolicy.resolveDynamicFallbackEvent(score, cursor, lastEnteredEventId);
  }

  public static closeInlineEditorsIfOpen(snap: EditorSnapshot, effects: EditorEffect[]): EditorSnapshot {
    if (!snap.directionEditor && !snap.directorNoteEditor && snap.focusScope !== "InlineTokenEditor") return snap;
    effects.push({ type: "FocusCanvas" });
    return {
      ...snap,
      directionEditor: null,
      directorNoteEditor: null,
      focusScope: snap.focusScope === "InlineTokenEditor" ? "Canvas" : snap.focusScope,
    };
  }

  public static reconcileAfterDispatch(
    origin: Extract<EditorAction, { type: "DispatchSucceeded" }>["origin"],
    snap: EditorSnapshot,
    nextScore: ScoreDTO,
    effects: EditorEffect[],
  ): EditorSnapshot {
    if (origin === "load" || origin === "preset") {
      return DirectionNotesPolicy.closeInlineEditorsIfOpen({ ...snap, directorNotesVisibleInRehearse: true }, effects);
    }
    if (!snap.directionEditor && !snap.directorNoteEditor) return snap;
    const alive = IS_ANCHOR_ALIVE_SPEC.isSatisfiedBy({ score: nextScore, directionEditor: snap.directionEditor, directorNoteEditor: snap.directorNoteEditor });
    return alive ? snap : DirectionNotesPolicy.closeInlineEditorsIfOpen(snap, effects);
  }

  public static applyAction(action: DirectionNotesAction, snap: EditorSnapshot): DirectionNotesTransition {
    if (action.type === "ToggleDirectorNotesInRehearse") {
      const nextVisible = action.visible ?? !snap.directorNotesVisibleInRehearse;
      return {
        state: { ...snap, directorNotesVisibleInRehearse: nextVisible },
        effects: [{ type: "RenderOverlay" }, { type: "AnnouncePolite", message: nextVisible ? "Director notes shown." : "Director notes hidden." }],
      };
    }
    if (!CAN_MUTATE_SPEC.isSatisfiedBy({ posture: snap.posture, readOnlyHashLock: snap.rehearsal.readOnlyHashLock })) {
      return { state: snap, effects: [{ type: "AnnouncePolite", message: "Rehearse mode is read-only." }] };
    }
    if (action.type === "CloseDirectionEditor" || action.type === "CloseDirectorNoteEditor") {
      return closeTransition(snap);
    }
    const score = snap.score;
    if (!score) {
      return { state: snap, effects: [{ type: "AnnouncePolite", message: "Open a score to edit directions and notes." }] };
    }
    switch (action.type) {
      case "SetDynamic":
      case "AddDynamic": {
        const command = snap.selection !== null
          ? snap.selection.buildDynamicBatch(score, action.level)
          : StaffArrangePolicy.buildFallbackDynamicCommand(score, snap.cursor, snap.lastEnteredEventId, action.level);
        return command ? stopAndDispatch(snap, command) : { state: snap, effects: [{ type: "AnnouncePolite", message: "No note selected for dynamic." }] };
      }
      case "QuickTechniqueDirection": return DirectionNotesPolicy.handleQuickTechnique(score, action.text, snap);
      case "OpenDirectionEditor": return DirectionNotesPolicy.handleOpenDirection(score, Boolean(action.forceNew), snap);
      case "OpenDirectionEditorById": return DirectionNotesPolicy.handleOpenDirectionById(score, action.spanId, snap);
      case "SaveDirectionEditor": return DirectionNotesPolicy.handleSaveDirection(action, snap);
      case "DeleteDirectionEditor": return DirectionNotesPolicy.handleDelete(snap, snap.directionEditor?.spanId ? { type: "RemoveSpan", spanId: snap.directionEditor.spanId } : null);
      case "OpenDirectorNoteEditor": return DirectionNotesPolicy.handleOpenDirectorNote(score, action, snap);
      case "SaveDirectorNoteEditor": return DirectionNotesPolicy.handleSaveDirectorNote(action.text, snap);
      case "DeleteDirectorNoteEditor": return DirectionNotesPolicy.handleDelete(snap, snap.directorNoteEditor?.noteId ? { type: "RemoveDirectorNote", noteId: snap.directorNoteEditor.noteId } : null);
    }
  }

  private static handleQuickTechnique(score: ScoreDTO, text: "pizz." | "arco", snap: EditorSnapshot): DirectionNotesTransition {
    const loc = DirectionNotesPolicy.resolveEventTarget(score, snap.cursor, snap.selection, snap.lastEnteredEventId);
    if (!loc) return { state: snap, effects: [{ type: "AnnouncePolite", message: "No note selected for technique direction." }] };
    const existing = findDirectionAt(score, loc.staffId, loc.event.eventId, "technique");
    return stopAndDispatch(snap, {
      type: "UpsertDirection", ...(existing ? { spanId: existing.spanId } : {}),
      staffId: loc.staffId, startEventId: loc.event.eventId, category: "technique", text, placement: "above",
    });
  }

  private static handleOpenDirection(score: ScoreDTO, forceNew: boolean, snap: EditorSnapshot): DirectionNotesTransition {
    const cur = forceNew ? snap.directionEditor : null;
    const target = cur && CursorPosition.findEventById(score, cur.startEventId)
      ? { staffId: cur.staffId, startEventId: cur.startEventId }
      : (() => {
          const t = DirectionNotesPolicy.resolveEventTarget(score, snap.cursor, snap.selection, snap.lastEnteredEventId);
          return t ? { staffId: t.staffId, startEventId: t.event.eventId } : null;
        })();
    if (!target) return { state: snap, effects: [{ type: "AnnouncePolite", message: "Select a note to add a direction." }] };
    return openDirectionTransition(snap, target.staffId, target.startEventId, forceNew ? null : findDirectionAt(score, target.staffId, target.startEventId));
  }

  private static handleOpenDirectionById(score: ScoreDTO, spanId: string, snap: EditorSnapshot): DirectionNotesTransition {
    const existing = findDirectionSpan(score, spanId);
    if (!existing || !CursorPosition.findEventById(score, existing.startEventId)) {
      return { state: snap, effects: [{ type: "AnnouncePolite", message: "Direction not found." }] };
    }
    return openDirectionTransition(snap, existing.staffId, existing.startEventId, existing);
  }

  private static handleSaveDirection(action: Extract<DirectionNotesAction, { type: "SaveDirectionEditor" }>, snap: EditorSnapshot): DirectionNotesTransition {
    const editor = snap.directionEditor;
    if (!editor) return { state: snap, effects: [] };
    const placement: DirectionPlacement = action.placement ?? editor.placement;
    const parsed = DirectionDraftVO.parse(action.category, action.text, placement);
    if (!parsed.ok) {
      return {
        state: { ...snap, directionEditor: { ...editor, category: action.category, text: action.text, placement, error: parsed.error } },
        effects: [{ type: "AnnounceAssertive", message: parsed.error }],
      };
    }
    const dispatched = stopAndDispatch(snap, parsed.draft.toUpsertCommand(editor.staffId, editor.startEventId, editor.spanId));
    return closeTransition(dispatched.state, dispatched.effects);
  }

  private static handleOpenDirectorNote(score: ScoreDTO, action: Extract<DirectionNotesAction, { type: "OpenDirectorNoteEditor" }>, snap: EditorSnapshot): DirectionNotesTransition {
    const byId = action.noteId ? findDirectorNoteById(score, action.noteId) : null;
    if (action.noteId && !byId) return { state: snap, effects: [{ type: "AnnouncePolite", message: "Director note not found." }] };
    const explicitId = action.measureId && measureNumberForId(score, action.measureId) > 0 ? action.measureId : null;
    const currentId = action.forceNew && snap.directorNoteEditor && measureNumberForId(score, snap.directorNoteEditor.measureId) > 0 ? snap.directorNoteEditor.measureId : null;
    const measureId = byId?.measureId ?? explicitId ?? currentId ?? RepeatVoltaPolicy.resolveActiveMeasureId(score, snap.cursor, snap.selection);
    const measureNumber = measureId ? measureNumberForId(score, measureId) : 0;
    if (!measureId || measureNumber === 0) return { state: snap, effects: [{ type: "AnnouncePolite", message: "Select a measure to add a director note." }] };
    const existing = byId ?? (action.forceNew ? null : (score.directorNotes ?? []).find((n) => n.measureId === measureId) ?? null);
    return openDirectorNoteTransition(snap, measureId, measureNumber, existing);
  }

  private static handleSaveDirectorNote(rawText: string, snap: EditorSnapshot): DirectionNotesTransition {
    const editor = snap.directorNoteEditor;
    if (!editor) return { state: snap, effects: [] };
    const parsed = DirectorNoteDraftVO.parse(rawText);
    if (!parsed.ok) {
      return { state: { ...snap, directorNoteEditor: { ...editor, text: rawText, error: parsed.error } }, effects: [{ type: "AnnounceAssertive", message: parsed.error }] };
    }
    const dispatched = stopAndDispatch(snap, parsed.draft.toUpsertCommand(editor.measureId, editor.noteId));
    return closeTransition(dispatched.state, dispatched.effects);
  }

  private static handleDelete(snap: EditorSnapshot, command: Command | null): DirectionNotesTransition {
    if (!command) return closeTransition(snap);
    const dispatched = stopAndDispatch(snap, command);
    return closeTransition(dispatched.state, dispatched.effects);
  }
}
