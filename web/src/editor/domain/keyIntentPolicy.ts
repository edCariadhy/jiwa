import type { PitchStep } from "../../contracts";
import type { EditorAction, KeyEventDTO } from "./actions";
import type { DurationSlot } from "./durationSelection";
import type { EditorMode } from "./specifications";

export interface KeyIntentResult {
  readonly action: EditorAction | null;
  readonly preventDefault: boolean;
}

const PITCH_STEPS: ReadonlySet<string> = new Set(["C", "D", "E", "F", "G", "A", "B"]);
const DURATION_SLOTS: ReadonlySet<string> = new Set(["2", "3", "4", "5", "6", "7"]);

function intent(action: EditorAction, preventDefault = true): KeyIntentResult {
  return { action, preventDefault };
}

/**
 * Pure Strategy mapping laptop keyboard gestures (zero numpad required) to EditorActions.
 */
export class KeyIntentPolicy {
  public resolve(
    ev: KeyEventDTO,
    _mode: EditorMode,
    shortcutModalOpen: boolean,
  ): KeyIntentResult {
    if (ev.isEditingTextInput) {
      if (ev.key === "Escape") {
        return intent({ type: "BlurTextInput" });
      }
      return { action: null, preventDefault: false };
    }

    if (shortcutModalOpen) {
      if (ev.key === "Escape" || ev.key === "?") {
        return intent({ type: "ToggleShortcutModal", open: false });
      }
      return { action: null, preventDefault: false };
    }

    const mod = ev.metaKey || ev.ctrlKey;
    const lower = ev.key.toLowerCase();

    if (mod) {
      return this.resolveModified(ev, lower);
    }

    if (ev.altKey) {
      return { action: null, preventDefault: false };
    }

    return this.resolveUnmodified(ev, lower);
  }

  private resolveModified(ev: KeyEventDTO, lower: string): KeyIntentResult {
    if (ev.key === "ArrowUp") {
      return intent({ type: "TransposePitch", octaves: 1 });
    }
    if (ev.key === "ArrowDown") {
      return intent({ type: "TransposePitch", octaves: -1 });
    }
    if (ev.key === "ArrowLeft") {
      return intent({ type: "MoveSelection", direction: "bar-left" });
    }
    if (ev.key === "ArrowRight") {
      return intent({ type: "MoveSelection", direction: "bar-right" });
    }
    if (ev.key === "Backspace") {
      return intent({ type: "DeleteMeasure" });
    }
    if (lower === "b") {
      return intent({ type: "AppendMeasure" });
    }
    if (lower === "z") {
      return intent(ev.shiftKey ? { type: "Redo" } : { type: "Undo" });
    }
    if (lower === "y") {
      return intent({ type: "Redo" });
    }
    if (lower === "s") {
      return intent({ type: "SaveRequested" });
    }
    if (lower === "o") {
      return intent({ type: "OpenRequested" });
    }
    return { action: null, preventDefault: false };
  }

  private resolveUnmodified(ev: KeyEventDTO, lower: string): KeyIntentResult {
    if (ev.key === "?" || (ev.key === "/" && ev.shiftKey)) {
      return intent({ type: "ToggleShortcutModal" });
    }
    if (ev.key === " " || ev.code === "Space") {
      return intent(ev.shiftKey ? { type: "PlayFromStart" } : { type: "PlayToggle" });
    }
    if (ev.key === "Escape") {
      return intent({ type: "CancelOrNavigate" });
    }
    if (ev.key === "Enter" || lower === "n") {
      return intent({ type: "EnterNoteEntry" });
    }
    if (ev.key === "Backspace") {
      return intent({ type: "BackspaceEvent" });
    }
    if (ev.key === "Delete") {
      return intent({ type: "DeleteEvent" });
    }
    if (ev.key === "Home") {
      return intent({ type: "MoveSelection", direction: "home" });
    }
    if (ev.key === "End") {
      return intent({ type: "MoveSelection", direction: "end" });
    }
    if (ev.key === "ArrowLeft") {
      return intent({ type: "MoveSelection", direction: "left" });
    }
    if (ev.key === "ArrowRight") {
      return intent({ type: "MoveSelection", direction: "right" });
    }
    if (ev.key === "ArrowUp") {
      return intent(
        ev.shiftKey
          ? { type: "TransposePitch", octaves: 1 }
          : { type: "TransposePitch", diatonicSteps: 1 },
      );
    }
    if (ev.key === "ArrowDown") {
      return intent(
        ev.shiftKey
          ? { type: "TransposePitch", octaves: -1 }
          : { type: "TransposePitch", diatonicSteps: -1 },
      );
    }

    const numpadMatch = /^Numpad([2-7])$/.exec(ev.code);
    const slotCandidate = numpadMatch?.[1] ?? ev.key;
    if (DURATION_SLOTS.has(slotCandidate)) {
      return intent({ type: "SelectDuration", slot: slotCandidate as DurationSlot });
    }
    if (ev.key === "1" || ev.key === ".") {
      return intent({ type: "ReservedKeyHint", key: ev.key });
    }

    if (ev.key === "=" || ev.key === "+" || ev.key === "#") {
      return intent({ type: "SetAccidental", alter: 1 });
    }
    if (ev.key === "-" || ev.key === "_") {
      return intent({ type: "SetAccidental", alter: -1 });
    }
    if (ev.key === "0") {
      return intent({ type: "SetAccidental", alter: 0 });
    }

    const upper = ev.key.toUpperCase();
    if (PITCH_STEPS.has(upper)) {
      return intent({ type: "EnterPitch", step: upper as PitchStep });
    }
    if (upper === "R") {
      return intent({ type: "EnterRest" });
    }

    return { action: null, preventDefault: false };
  }
}
