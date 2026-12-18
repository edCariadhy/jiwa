import type { Command, PlayheadFrame } from "../../contracts";
import type { CursorPosition } from "./cursor";
import type { RationalOffset } from "./rational";

export type PlayStartTarget =
  | { readonly kind: "zero" }
  | { readonly kind: "paused"; readonly sec: number }
  | { readonly kind: "event"; readonly eventId: string | null };

export type DispatchOrigin =
  | {
      readonly kind: "insert";
      readonly measureId: string;
      readonly offset: RationalOffset;
      readonly duration: RationalOffset;
      readonly isGhostAppend: boolean;
    }
  | {
      readonly kind: "delete-event";
      readonly nextCursor: CursorPosition | null;
      readonly targetMeasureId: string;
      readonly targetVoiceId: string;
      readonly targetOffset: RationalOffset;
      readonly deletedEventId: string;
    }
  | { readonly kind: "modify-event"; readonly eventId: string }
  | { readonly kind: "append-measure"; readonly wasGhostEnd: boolean }
  | { readonly kind: "delete-measure"; readonly deletedIndex: number }
  | { readonly kind: "score-wide" }
  | { readonly kind: "history"; readonly op: "undo" | "redo" };

export type EditorEffect =
  | { readonly type: "RenderScore" }
  | { readonly type: "RenderOverlay" }
  | { readonly type: "FocusCanvas" }
  | { readonly type: "BlurActiveInput" }
  | { readonly type: "SyncUnloadGuard"; readonly isDirty: boolean }
  | { readonly type: "DispatchCommand"; readonly command: Command; readonly origin: DispatchOrigin }
  | { readonly type: "DispatchUndo"; readonly origin: DispatchOrigin }
  | { readonly type: "DispatchRedo"; readonly origin: DispatchOrigin }
  | { readonly type: "ScrollEventIntoView"; readonly eventId: string }
  | { readonly type: "SyncUnlockAudio" }
  | { readonly type: "CompilePlanIfStale" }
  | { readonly type: "StartPlayback"; readonly target: PlayStartTarget }
  | { readonly type: "PausePlayback" }
  | { readonly type: "StopPlayback" }
  | { readonly type: "UpdatePlayheadFastPath"; readonly frame: PlayheadFrame }
  | { readonly type: "TriggerOverflowFlash"; readonly durationMs: number }
  | { readonly type: "ExportAndDownloadJson" }
  | { readonly type: "MarkClean" }
  | { readonly type: "ConfirmDiscardAndOpen" }
  | { readonly type: "PickAndLoadJson" }
  | { readonly type: "ConfirmDiscardAndLoadDemo"; readonly slug: string }
  | { readonly type: "LoadBundledDemo"; readonly slug: string }
  | { readonly type: "AnnouncePolite"; readonly message: string }
  | { readonly type: "AnnounceAssertive"; readonly message: string };
