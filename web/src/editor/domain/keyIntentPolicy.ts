import type { PitchStep } from "../../contracts";
import type { ArrangeSubstate, EditorAction, EditorPosture, FocusScope } from "./actions";
import type { DurationSlot } from "./durationSelection";

export interface KeyEventDTO {
  readonly key: string;
  readonly code: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

export interface KeyIntentContext {
  readonly posture: EditorPosture;
  readonly substate: ArrangeSubstate;
  readonly focusScope: FocusScope;
  readonly readOnlyHashLock: boolean;
  readonly shortcutModalOpen: boolean;
}

export type KeyIntentResult =
  | EditorAction
  | { readonly type: "RejectedInRehearse"; readonly reason: string }
  | null;

const PITCH_KEYS = new Set<string>(["A", "B", "C", "D", "E", "F", "G"]);
const NUMPAD_SLOT: Record<string, DurationSlot> = {
  Numpad1: "1",
  Numpad2: "2",
  Numpad3: "3",
  Numpad4: "4",
  Numpad5: "5",
  Numpad6: "6",
  Numpad7: "7",
};

const SHIFT_INTERVAL_SYMBOLS: Record<string, 2 | 3 | 4 | 5 | 6 | 7 | 8> = {
  "@": 2,
  '"': 2,
  "#": 3,
  "£": 3,
  "$": 4,
  "%": 5,
  "^": 6,
  "&": 7,
  "*": 8,
};

const SHIFT_REHEARSE_DIGIT_SYMBOLS: Readonly<Record<string, number>> = {
  "!": 1,
  "@": 2,
  '"': 2,
  "#": 3,
  "£": 3,
  $: 4,
  "%": 5,
  "^": 6,
  "&": 7,
  "*": 8,
  "(": 9,
};

function resolveRehearseDigit(ev: KeyEventDTO): number | null {
  const codeMatch = /^Digit([1-9])$/.exec(ev.code);
  if (codeMatch) return Number(codeMatch[1]);
  if (/^[1-9]$/.test(ev.key)) return Number(ev.key);
  if (ev.shiftKey) return SHIFT_REHEARSE_DIGIT_SYMBOLS[ev.key] ?? null;
  return null;
}

/**
 * Pure 4-scope collision-free KeyIntentPolicy Strategy (02b Decision 1, AC-6).
 * - Rejects all Alt+* shortcuts.
 * - Isolates MiniDslStrip, InlineTokenEditor, and CommandPalette from Canvas/Transport keys.
 * - Keeps A-G sacred for pitch entry in Arrange (zero Shift+A..G tools).
 */
export class KeyIntentPolicy {
  public static resolve(ev: KeyEventDTO, ctx: KeyIntentContext): KeyIntentResult {
    // Reject all Alt+* bindings globally
    if (ev.altKey) return null;

    const mod = ev.metaKey || ev.ctrlKey;
    const upper = ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;

    // 1. Non-Canvas focus scopes own 100% of printable keys & Space
    if (ctx.focusScope !== "Canvas") {
      if (ev.key === "Escape") return { type: "CancelFocusScope" };
      if (mod && upper === "K" && ctx.focusScope === "CommandPalette") {
        return { type: "CancelFocusScope" };
      }
      return null;
    }

    // Shortcut legend modal open inside Canvas
    if (ctx.shortcutModalOpen) {
      if (ev.key === "Escape" || ev.key === "?") return { type: "ToggleShortcutModal" };
      return null;
    }

    // Global Canvas shortcuts (shared Arrange + Rehearse)
    if (mod && upper === "K") return { type: "OpenFocusScope", scope: "CommandPalette" };
    if (ev.key === "?") return { type: "ToggleShortcutModal" };
    if (ev.key === "\\" && !mod) return { type: "TogglePosture" };
    if (ev.key === " " || ev.code === "Space") {
      return ev.shiftKey ? { type: "PlayFromStart" } : { type: "PlayToggle" };
    }

    // Rehearse posture bindings
    if (ctx.posture === "rehearse") {
      return KeyIntentPolicy.resolveRehearse(ev, mod);
    }

    // Arrange posture bindings
    return KeyIntentPolicy.resolveArrange(ev, upper, mod);
  }

  private static resolveRehearse(ev: KeyEventDTO, mod: boolean): KeyIntentResult {
    if (mod) return null;
    if (ev.key === "Escape") return { type: "StopRequested" };
    if (ev.key === "0" || (ev.code === "Digit0" && !ev.shiftKey)) return { type: "SetFullMix" };
    const digit = resolveRehearseDigit(ev);
    if (digit !== null) {
      const idx = digit - 1;
      return ev.shiftKey
        ? { type: "SetHardSoloByIndex", index: idx }
        : { type: "SetSpotlightByIndex", index: idx };
    }
    const upper = ev.key.toUpperCase();
    if (upper === "M") return { type: "ToggleMissingOne" };
    if (upper === "L" && !ev.shiftKey) return { type: "ToggleLoopBracket" };
    return { type: "RejectedInRehearse", reason: "Rehearse mode is read-only." };
  }

  private static resolveArrange(ev: KeyEventDTO, upper: string, mod: boolean): KeyIntentResult {
    // Cmd/Ctrl shortcuts
    if (mod) {
      if (upper === "Z" && ev.shiftKey) return { type: "Redo" };
      if (upper === "Z") return { type: "Undo" };
      if (upper === "Y") return { type: "Redo" };
      if (upper === "B") return { type: "AppendMeasure" };
      if (ev.key === "Backspace" || ev.key === "Delete") return { type: "DeleteMeasure" };
      if (upper === "S") return { type: "SaveJsonRequested" };
      if (upper === "O") return { type: "OpenJsonRequested" };
      if (ev.key === "ArrowLeft") return { type: "MoveSelection", delta: -1, byMeasure: true };
      if (ev.key === "ArrowRight") return { type: "MoveSelection", delta: 1, byMeasure: true };
      if (ev.key === "ArrowUp") return { type: "TransposeSelection", octaves: 1 };
      if (ev.key === "ArrowDown") return { type: "TransposeSelection", octaves: -1 };
      return null;
    }

    // Sacred A-G pitch entry (zero Shift+A..G tool bindings!)
    if (PITCH_KEYS.has(upper)) {
      if (ev.shiftKey) return null;
      return { type: "EnterPitch", step: upper as PitchStep };
    }

    // Shift+Digit2..8 diatonic interval stacking (physical ev.code first for US/UK layout independence)
    if (ev.shiftKey) {
      const codeMatch = /^Digit([2-8])$/.exec(ev.code);
      if (codeMatch) {
        return { type: "AddChordInterval", interval: Number(codeMatch[1]) as 2 | 3 | 4 | 5 | 6 | 7 | 8 };
      }
      const symInterval = SHIFT_INTERVAL_SYMBOLS[ev.key];
      if (symInterval !== undefined) {
        return { type: "AddChordInterval", interval: symInterval };
      }
    }

    // Duration slots 1..7 & dotted .
    if (/^[1-7]$/.test(ev.key) && !ev.shiftKey) {
      return { type: "SelectDuration", slot: ev.key as DurationSlot };
    }
    const numpad = NUMPAD_SLOT[ev.code];
    if (numpad) return { type: "SelectDuration", slot: numpad };
    if (ev.key === ".") return { type: "ToggleDotted" };

    // Navigation & 2D Selection
    if (ev.key === "Escape") return { type: "CancelOrNavigate" };
    if (ev.key === "Enter") return { type: "EnterNoteEntry" };
    if (ev.key === "Home") return { type: "MoveBoundary", boundary: "start" };
    if (ev.key === "End") return { type: "MoveBoundary", boundary: "end" };
    if (ev.key === "ArrowLeft") {
      return ev.shiftKey
        ? { type: "ExtendSelection", axis: "horizontal", delta: -1 }
        : { type: "MoveSelection", delta: -1 };
    }
    if (ev.key === "ArrowRight") {
      return ev.shiftKey
        ? { type: "ExtendSelection", axis: "horizontal", delta: 1 }
        : { type: "MoveSelection", delta: 1 };
    }
    if (ev.key === "ArrowUp") {
      return ev.shiftKey
        ? { type: "TransposeSelection", octaves: 1 }
        : { type: "TransposeSelection", diatonicSteps: 1 };
    }
    if (ev.key === "ArrowDown") {
      return ev.shiftKey
        ? { type: "TransposeSelection", octaves: -1 }
        : { type: "TransposeSelection", diatonicSteps: -1 };
    }

    if (upper === "K") {
      return ev.shiftKey
        ? { type: "ExtendSelection", axis: "vertical", delta: -1 }
        : { type: "StepStaff", delta: -1 };
    }
    if (upper === "J") {
      return ev.shiftKey
        ? { type: "ExtendSelection", axis: "vertical", delta: 1 }
        : { type: "StepStaff", delta: 1 };
    }
    if (upper === "W") {
      return ev.shiftKey ? { type: "SelectVoicePhrase" } : { type: "SelectVerticalSlice" };
    }

    // Note Entry, Chord-Stack, Voice, Expression & Voicing
    if (upper === "R" && !ev.shiftKey) return { type: "EnterRest" };
    if (upper === "N" && !ev.shiftKey) return { type: "EnterNoteEntry" };
    if (upper === "Q" && !ev.shiftKey) return { type: "ToggleSameStaffChordMode" };
    if (upper === "X" && !ev.shiftKey) return { type: "ToggleChordStack" };
    if (upper === "V") return ev.shiftKey ? { type: "AddVoice" } : { type: "CycleVoiceSlot" };
    if (upper === "T" && !ev.shiftKey) return { type: "ToggleTie" };
    if (upper === "S" && !ev.shiftKey) return { type: "ToggleSlur" };
    if (upper === "S" && ev.shiftKey) return { type: "ToggleArticulation", articulation: "staccato" };
    if (upper === "U") {
      return { type: "ToggleArticulation", articulation: ev.shiftKey ? "marcato" : "accent" };
    }
    if (upper === "T" && ev.shiftKey) return { type: "ToggleArticulation", articulation: "tenuto" };
    if (upper === "H" && !ev.shiftKey) return { type: "ToggleFermata" };
    if (upper === "R" && ev.shiftKey) return { type: "ToggleOrnament", ornament: "trill" };
    if (upper === "O") {
      return { type: "ToggleOrnament", ornament: ev.shiftKey ? "mordent" : "turn" };
    }
    if (ev.key === "<") return { type: "AddHairpin", direction: "cresc" };
    if (ev.key === ">") return { type: "AddHairpin", direction: "dim" };
    if (upper === "I") {
      return { type: "ApplyVoicing", kind: ev.shiftKey ? "invert-down" : "invert-up" };
    }
    if (ev.key === "[") return { type: "ApplyVoicing", kind: "spread-close" };
    if (ev.key === "]") return { type: "ApplyVoicing", kind: "spread-open" };
    if (upper === "P" && ev.shiftKey) return { type: "TogglePedalLock" };
    if (upper === "M" && ev.shiftKey) return { type: "ToggleArrangeStaffMute" };

    // Grace Notes & Tuplets (collision-free Arrange shortcuts: /, P, Shift+N, Y, Shift+Y)
    if (ev.key === "/" && !ev.shiftKey) return { type: "InsertGraceNote", kind: "acciaccatura" };
    if (upper === "P" && !ev.shiftKey) return { type: "InsertGraceNote", kind: "appoggiatura" };
    if (upper === "N" && ev.shiftKey) return { type: "ToggleGraceSlash" };
    if (upper === "Y") {
      return ev.shiftKey
        ? { type: "RemoveTuplet" }
        : { type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 };
    }

    // Repeats, Voltas & Structural Barlines (collision-free Arrange shortcuts: {, }, ;, ', Shift+L)
    if (ev.key === "{") return { type: "ToggleRepeat", side: "start" };
    if (ev.key === "}") return { type: "ToggleRepeat", side: "end" };
    if (ev.key === ";" && !ev.shiftKey) return { type: "CycleVolta" };
    if (ev.key === "'" && !ev.shiftKey) return { type: "CycleBarline" };
    if (upper === "L" && ev.shiftKey) return { type: "ClearVolta", wholeGroup: true };

    // Accidentals & Delete
    if (ev.key === "=" || ev.key === "+") return { type: "SetAccidental", alter: 1 };
    if (ev.key === "-") return { type: "SetAccidental", alter: -1 };
    if (ev.key === "0") return { type: "SetAccidental", alter: 0 };
    if (ev.key === "Backspace" || ev.key === "Delete") {
      return ev.shiftKey ? { type: "RemoveTopChordTone" } : { type: "DeleteSelection" };
    }

    // Mini-DSL / Lyric Strip
    if (ev.key === "`") return { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "note" };
    if (upper === "L" && !ev.shiftKey) {
      return { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "lyric" };
    }

    return null;
  }
}
