import type { HistoryMeta } from "../../contracts";
import type { CursorPosition } from "./cursor";

export type EditorMode = "Booting" | "NoteEntry" | "Navigate" | "Playing" | "Paused";

export function canMutateScore(mode: EditorMode): boolean {
  return mode === "NoteEntry" || mode === "Navigate";
}

export function requiresStopBeforeEdit(mode: EditorMode): boolean {
  return mode === "Paused";
}

export function isGhostEndAppend(mode: EditorMode, cursor: CursorPosition): boolean {
  return mode === "NoteEntry" && cursor.isGhostEnd();
}

export function isValidCustomMeter(beats: number, beatType: number): boolean {
  return (
    Number.isInteger(beats) &&
    beats >= 1 &&
    Number.isInteger(beatType) &&
    beatType >= 1
  );
}

export function requiresDirtyDiscardConfirm(history: HistoryMeta): boolean {
  return history.revision !== history.cleanRevision;
}
