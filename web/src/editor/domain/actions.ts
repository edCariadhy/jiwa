import type {
  AudioBackendMode,
  BarOverflowDetails,
  DomainError,
  Fraction,
  HistoryMeta,
  PitchStep,
  PlayheadFrame,
  ScoreDTO,
} from "../../contracts";
import type { CursorPosition } from "./cursor";
import type { DurationSelection, DurationSlot } from "./durationSelection";
import type { EditorEffect } from "./effects";
import type { EditorMode } from "./specifications";

export type PersistenceBadge = "NewClean" | "Saved" | "Dirty";
export interface OverflowFeedback { readonly details: BarOverflowDetails; readonly message: string; }

export interface EditorSnapshot {
  readonly mode: EditorMode;
  readonly score: ScoreDTO | null;
  readonly history: HistoryMeta;
  readonly cursor: CursorPosition;
  readonly selectedEventId: string | null;
  readonly lastEnteredEventId: string | null;
  readonly durationSelection: DurationSelection;
  readonly audioMode: AudioBackendMode;
  readonly pausedSec: number;
  readonly activePlayheadFrame: PlayheadFrame | null;
  readonly overflowFeedback: OverflowFeedback | null;
  readonly importError: DomainError | null;
  readonly shortcutModalOpen: boolean;
  readonly persistenceBadge: PersistenceBadge;
  readonly statusMessage: string;
}

export interface TransitionOutput {
  readonly snapshot: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

export interface KeyEventDTO {
  readonly key: string;
  readonly code: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly isEditingTextInput: boolean;
}

export type NavigationDirection =
  | "left"
  | "right"
  | "bar-left"
  | "bar-right"
  | "home"
  | "end";

export type EditorAction =
  | { readonly type: "BootSucceeded"; readonly score: ScoreDTO; readonly history: HistoryMeta }
  | { readonly type: "SelectDuration"; readonly slot: DurationSlot }
  | { readonly type: "ResizeDuration"; readonly duration: Fraction }
  | { readonly type: "EnterPitch"; readonly step: PitchStep }
  | { readonly type: "EnterRest" }
  | { readonly type: "TransposePitch"; readonly diatonicSteps?: number; readonly octaves?: number }
  | { readonly type: "SetAccidental"; readonly alter: -1 | 0 | 1 }
  | { readonly type: "BackspaceEvent" }
  | { readonly type: "DeleteEvent" }
  | { readonly type: "MoveSelection"; readonly direction: NavigationDirection }
  | { readonly type: "EnterNoteEntry" }
  | { readonly type: "CancelOrNavigate" }
  | { readonly type: "PointerClickEvent"; readonly eventId: string }
  | { readonly type: "AppendMeasure" }
  | { readonly type: "DeleteMeasure" }
  | { readonly type: "SetTimeSignature"; readonly beats: number; readonly beatType: number }
  | { readonly type: "SetPickupDuration"; readonly capacityOverride: Fraction | null }
  | { readonly type: "SetKeySignature"; readonly fifths: number; readonly mode: "major" }
  | { readonly type: "SetTempo"; readonly bpm: number }
  | { readonly type: "SetMetadata"; readonly title?: string; readonly composer?: string }
  | { readonly type: "Undo" }
  | { readonly type: "Redo" }
  | { readonly type: "PlayToggle" }
  | { readonly type: "PlayFromStart" }
  | { readonly type: "PlayheadTick"; readonly frame: PlayheadFrame }
  | { readonly type: "PlaybackPausedSynced"; readonly pausedSec: number }
  | { readonly type: "PlaybackEnded" }
  | { readonly type: "VisibilityHidden" }
  | { readonly type: "BackendChanged"; readonly backendMode: AudioBackendMode }
  | { readonly type: "SaveRequested" }
  | { readonly type: "SaveSucceeded"; readonly history: HistoryMeta }
  | { readonly type: "OpenRequested" }
  | { readonly type: "LoadDemoRequested"; readonly slug?: string }
  | { readonly type: "LoadSucceeded"; readonly score: ScoreDTO; readonly history: HistoryMeta }
  | { readonly type: "LoadFailed"; readonly error: DomainError }
  | { readonly type: "DismissImportError" }
  | { readonly type: "ClearOverflowFeedback" }
  | { readonly type: "ToggleShortcutModal"; readonly open?: boolean }
  | { readonly type: "ReservedKeyHint"; readonly key: string }
  | { readonly type: "BlurTextInput" };
