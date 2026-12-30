import { describe, expect, it } from "vitest";
import { KeyIntentPolicy, type KeyEventDTO, type KeyIntentContext } from "../keyIntentPolicy";

function key(
  k: string,
  opts: Partial<Omit<KeyEventDTO, "key">> = {},
): KeyEventDTO {
  return {
    key: k,
    code: opts.code ?? (k === " " ? "Space" : `Key${k.toUpperCase()}`),
    shiftKey: opts.shiftKey ?? false,
    ctrlKey: opts.ctrlKey ?? false,
    metaKey: opts.metaKey ?? false,
    altKey: opts.altKey ?? false,
  };
}

const ARRANGE_CANVAS: KeyIntentContext = {
  posture: "arrange",
  substate: "NoteEntry",
  focusScope: "Canvas",
  readOnlyHashLock: false,
  shortcutModalOpen: false,
};

const REHEARSE_CANVAS: KeyIntentContext = {
  posture: "rehearse",
  substate: "Navigate",
  focusScope: "Canvas",
  readOnlyHashLock: false,
  shortcutModalOpen: false,
};

describe("KeyIntentPolicy (4-scope collision-free keymap)", () => {
  it("isolates MiniDslStrip, InlineTokenEditor, CommandPalette, and AgentModal from Canvas/Transport keys (FIX-AC2-01..03)", () => {
    for (const scope of ["MiniDslStrip", "InlineTokenEditor", "CommandPalette", "AgentModal"] as const) {
      const ctx: KeyIntentContext = { ...ARRANGE_CANVAS, focusScope: scope };
      for (const pitchKey of ["a", "b", "c", "d", "e", "f", "g"]) {
        expect(KeyIntentPolicy.resolve(key(pitchKey), ctx)).toBeNull();
      }
      expect(KeyIntentPolicy.resolve(key(" "), ctx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key("\\"), ctx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key("z", { ctrlKey: true }), ctx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key("z", { metaKey: true }), ctx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key("ArrowDown", { code: "ArrowDown" }), ctx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key("m"), ctx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key("x"), ctx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key("Escape"), ctx)).toEqual({ type: "CancelFocusScope" });
    }
  });

  it("keeps A-G sacred for pitch entry and rejects Shift+A..G & Alt+* collisions", () => {
    for (const step of ["a", "b", "c", "d", "e", "f", "g"]) {
      expect(KeyIntentPolicy.resolve(key(step), ARRANGE_CANVAS)).toEqual({
        type: "EnterPitch",
        step: step.toUpperCase(),
      });
      // Shift+A..G must never trigger a tool
      expect(KeyIntentPolicy.resolve(key(step.toUpperCase(), { shiftKey: true }), ARRANGE_CANVAS)).toBeNull();
      // Alt+* must never trigger anything
      expect(KeyIntentPolicy.resolve(key(step, { altKey: true }), ARRANGE_CANVAS)).toBeNull();
    }
  });

  it("maps Arrange commands without collisions (X, I/Shift+I, [/], Shift+P, K/J, W/Shift+W, Shift+M, `, L, \\)", () => {
    expect(KeyIntentPolicy.resolve(key("x"), ARRANGE_CANVAS)).toEqual({ type: "ToggleChordStack" });
    expect(KeyIntentPolicy.resolve(key("i"), ARRANGE_CANVAS)).toEqual({ type: "ApplyVoicing", kind: "invert-up" });
    expect(KeyIntentPolicy.resolve(key("I", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ApplyVoicing",
      kind: "invert-down",
    });
    expect(KeyIntentPolicy.resolve(key("["), ARRANGE_CANVAS)).toEqual({ type: "ApplyVoicing", kind: "spread-close" });
    expect(KeyIntentPolicy.resolve(key("]"), ARRANGE_CANVAS)).toEqual({ type: "ApplyVoicing", kind: "spread-open" });
    expect(KeyIntentPolicy.resolve(key("P", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({ type: "TogglePedalLock" });
    expect(KeyIntentPolicy.resolve(key("M", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleArrangeStaffMute",
    });
    expect(KeyIntentPolicy.resolve(key("k"), ARRANGE_CANVAS)).toEqual({ type: "StepStaff", delta: -1 });
    expect(KeyIntentPolicy.resolve(key("j"), ARRANGE_CANVAS)).toEqual({ type: "StepStaff", delta: 1 });
    expect(KeyIntentPolicy.resolve(key("w"), ARRANGE_CANVAS)).toEqual({ type: "SelectVerticalSlice" });
    expect(KeyIntentPolicy.resolve(key("W", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "SelectVoicePhrase",
    });
    expect(KeyIntentPolicy.resolve(key("`"), ARRANGE_CANVAS)).toEqual({
      type: "OpenFocusScope",
      scope: "MiniDslStrip",
      stripMode: "note",
    });
    expect(KeyIntentPolicy.resolve(key("l"), ARRANGE_CANVAS)).toEqual({
      type: "OpenFocusScope",
      scope: "MiniDslStrip",
      stripMode: "lyric",
    });
    expect(KeyIntentPolicy.resolve(key("\\"), ARRANGE_CANVAS)).toEqual({ type: "TogglePosture" });
  });

  it("scopes M and 1..9 (plus shifted symbols & key fallback) to Rehearse without leaking into Arrange (AC-2)", () => {
    expect(KeyIntentPolicy.resolve(key("m"), REHEARSE_CANVAS)).toEqual({ type: "ToggleMissingOne" });
    expect(KeyIntentPolicy.resolve(key("0", { code: "Digit0" }), REHEARSE_CANVAS)).toEqual({ type: "SetFullMix" });
    expect(KeyIntentPolicy.resolve(key("1", { code: "Digit1" }), REHEARSE_CANVAS)).toEqual({ type: "SetSpotlightByIndex", index: 0 });
    expect(KeyIntentPolicy.resolve(key("2"), REHEARSE_CANVAS)).toEqual({ type: "SetSpotlightByIndex", index: 1 });
    expect(KeyIntentPolicy.resolve(key("2", { shiftKey: true }), REHEARSE_CANVAS)).toEqual({
      type: "SetHardSoloByIndex",
      index: 1,
    });
    expect(KeyIntentPolicy.resolve(key("6", { code: "Digit6" }), REHEARSE_CANVAS)).toEqual({ type: "SetSpotlightByIndex", index: 5 });
    expect(KeyIntentPolicy.resolve(key("8", { code: "Digit8" }), REHEARSE_CANVAS)).toEqual({ type: "SetSpotlightByIndex", index: 7 });
    expect(KeyIntentPolicy.resolve(key("9", { code: "Digit9" }), REHEARSE_CANVAS)).toEqual({ type: "SetSpotlightByIndex", index: 8 });

    // Shifted US/UK symbols with physical code
    expect(KeyIntentPolicy.resolve(key("!", { code: "Digit1", shiftKey: true }), REHEARSE_CANVAS)).toEqual({ type: "SetHardSoloByIndex", index: 0 });
    expect(KeyIntentPolicy.resolve(key("^", { code: "Digit6", shiftKey: true }), REHEARSE_CANVAS)).toEqual({ type: "SetHardSoloByIndex", index: 5 });
    expect(KeyIntentPolicy.resolve(key("6", { code: "Digit6", shiftKey: true }), REHEARSE_CANVAS)).toEqual({ type: "SetHardSoloByIndex", index: 5 });
    expect(KeyIntentPolicy.resolve(key("*", { code: "Digit8", shiftKey: true }), REHEARSE_CANVAS)).toEqual({ type: "SetHardSoloByIndex", index: 7 });
    expect(KeyIntentPolicy.resolve(key("(", { code: "Digit9", shiftKey: true }), REHEARSE_CANVAS)).toEqual({ type: "SetHardSoloByIndex", index: 8 });

    // Fallback when physical code is omitted
    expect(KeyIntentPolicy.resolve(key("7", { code: "" }), REHEARSE_CANVAS)).toEqual({ type: "SetSpotlightByIndex", index: 6 });
    expect(KeyIntentPolicy.resolve(key("&", { code: "", shiftKey: true }), REHEARSE_CANVAS)).toEqual({ type: "SetHardSoloByIndex", index: 6 });

    // Arrange mode retains duration & chord-interval bindings (M2.4)
    expect(KeyIntentPolicy.resolve(key("6", { code: "Digit6" }), ARRANGE_CANVAS)).toEqual({ type: "SelectDuration", slot: "6" });
    expect(KeyIntentPolicy.resolve(key("^", { code: "Digit6", shiftKey: true }), ARRANGE_CANVAS)).toEqual({ type: "AddChordInterval", interval: 6 });
    expect(KeyIntentPolicy.resolve(key("l"), REHEARSE_CANVAS)).toEqual({ type: "ToggleLoopBracket" });
    expect(KeyIntentPolicy.resolve(key("c"), REHEARSE_CANVAS)).toMatchObject({ type: "RejectedInRehearse" });
  });

  it("maps Shift+ArrowUp/Down, Cmd+ArrowUp/Down (+/-1 octave), and Home/End boundary jumps", () => {
    expect(KeyIntentPolicy.resolve(key("ArrowUp", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "TransposeSelection",
      octaves: 1,
    });
    expect(KeyIntentPolicy.resolve(key("ArrowDown", { metaKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "TransposeSelection",
      octaves: -1,
    });
    expect(KeyIntentPolicy.resolve(key("Home"), ARRANGE_CANVAS)).toEqual({
      type: "MoveBoundary",
      boundary: "start",
    });
    expect(KeyIntentPolicy.resolve(key("End"), ARRANGE_CANVAS)).toEqual({
      type: "MoveBoundary",
      boundary: "end",
    });
  });

  it("F-12A/B/C: maps Q, Shift+Digit2..8 (US/UK code-first), Shift+Backspace/Delete, V, and Shift+V cleanly", () => {
    expect(KeyIntentPolicy.resolve(key("q"), ARRANGE_CANVAS)).toEqual({ type: "ToggleSameStaffChordMode" });
    expect(KeyIntentPolicy.resolve(key("£", { code: "Digit3", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "AddChordInterval",
      interval: 3,
    });
    expect(KeyIntentPolicy.resolve(key("%", { code: "Digit5", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "AddChordInterval",
      interval: 5,
    });
    expect(KeyIntentPolicy.resolve(key("*", { code: "Digit8", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "AddChordInterval",
      interval: 8,
    });
    expect(KeyIntentPolicy.resolve(key("Backspace", { code: "Backspace", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "RemoveTopChordTone",
    });
    expect(KeyIntentPolicy.resolve(key("Delete", { code: "Delete", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "RemoveTopChordTone",
    });
    expect(KeyIntentPolicy.resolve(key("v"), ARRANGE_CANVAS)).toEqual({ type: "CycleVoiceSlot" });
    expect(KeyIntentPolicy.resolve(key("V", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({ type: "AddVoice" });
    // Alt+* stays globally rejected
    expect(KeyIntentPolicy.resolve(key("q", { altKey: true }), ARRANGE_CANVAS)).toBeNull();
    expect(KeyIntentPolicy.resolve(key("3", { code: "Digit3", shiftKey: true, altKey: true }), ARRANGE_CANVAS)).toBeNull();
  });

  it("F-12A/F-12N1: maps collision-free expression shortcuts without clobbering S, T, R, Cmd+S, Cmd+O, or A-G", () => {
    expect(KeyIntentPolicy.resolve(key("S", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleArticulation",
      articulation: "staccato",
    });
    expect(KeyIntentPolicy.resolve(key("u"), ARRANGE_CANVAS)).toEqual({
      type: "ToggleArticulation",
      articulation: "accent",
    });
    expect(KeyIntentPolicy.resolve(key("U", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleArticulation",
      articulation: "marcato",
    });
    expect(KeyIntentPolicy.resolve(key("T", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleArticulation",
      articulation: "tenuto",
    });
    expect(KeyIntentPolicy.resolve(key("h"), ARRANGE_CANVAS)).toEqual({ type: "ToggleFermata" });
    expect(KeyIntentPolicy.resolve(key("H", { shiftKey: true }), ARRANGE_CANVAS)).toBeNull();
    expect(KeyIntentPolicy.resolve(key("R", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleOrnament",
      ornament: "trill",
    });
    expect(KeyIntentPolicy.resolve(key("o"), ARRANGE_CANVAS)).toEqual({
      type: "ToggleOrnament",
      ornament: "turn",
    });
    expect(KeyIntentPolicy.resolve(key("O", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleOrnament",
      ornament: "mordent",
    });

    // Preserved bindings
    expect(KeyIntentPolicy.resolve(key("s"), ARRANGE_CANVAS)).toEqual({ type: "ToggleSlur" });
    expect(KeyIntentPolicy.resolve(key("t"), ARRANGE_CANVAS)).toEqual({ type: "ToggleTie" });
    expect(KeyIntentPolicy.resolve(key("r"), ARRANGE_CANVAS)).toEqual({ type: "EnterRest" });
    expect(KeyIntentPolicy.resolve(key("s", { metaKey: true }), ARRANGE_CANVAS)).toEqual({ type: "SaveJsonRequested" });
    expect(KeyIntentPolicy.resolve(key("o", { ctrlKey: true }), ARRANGE_CANVAS)).toEqual({ type: "OpenJsonRequested" });

    // Non-Canvas isolation & Rehearse rejection
    const dslCtx: KeyIntentContext = { ...ARRANGE_CANVAS, focusScope: "MiniDslStrip" };
    expect(KeyIntentPolicy.resolve(key("h"), dslCtx)).toBeNull();
    expect(KeyIntentPolicy.resolve(key("u"), dslCtx)).toBeNull();
    expect(KeyIntentPolicy.resolve(key("h"), REHEARSE_CANVAS)).toMatchObject({ type: "RejectedInRehearse" });
  });

  it("F-12A/F-12N4: maps collision-free grace/tuplet shortcuts (/, P, Shift+N, Y, Shift+Y)", () => {
    expect(KeyIntentPolicy.resolve(key("/"), ARRANGE_CANVAS)).toEqual({
      type: "InsertGraceNote",
      kind: "acciaccatura",
    });
    expect(KeyIntentPolicy.resolve(key("p"), ARRANGE_CANVAS)).toEqual({
      type: "InsertGraceNote",
      kind: "appoggiatura",
    });
    expect(KeyIntentPolicy.resolve(key("N", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleGraceSlash",
    });
    expect(KeyIntentPolicy.resolve(key("y"), ARRANGE_CANVAS)).toEqual({
      type: "ApplyTuplet",
      actualNotes: 3,
      normalNotes: 2,
    });
    expect(KeyIntentPolicy.resolve(key("Y", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "RemoveTuplet",
    });

    // Preserved bindings: ?, Shift+P, N, Cmd/Ctrl+Y, Alt+*
    expect(KeyIntentPolicy.resolve(key("?", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleShortcutModal",
    });
    expect(KeyIntentPolicy.resolve(key("P", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "TogglePedalLock",
    });
    expect(KeyIntentPolicy.resolve(key("n"), ARRANGE_CANVAS)).toEqual({ type: "EnterNoteEntry" });
    expect(KeyIntentPolicy.resolve(key("y", { ctrlKey: true }), ARRANGE_CANVAS)).toEqual({ type: "Redo" });
    expect(KeyIntentPolicy.resolve(key("/", { altKey: true }), ARRANGE_CANVAS)).toBeNull();

    // Non-Canvas isolation & Rehearse rejection
    const dslCtx: KeyIntentContext = { ...ARRANGE_CANVAS, focusScope: "MiniDslStrip" };
    expect(KeyIntentPolicy.resolve(key("/"), dslCtx)).toBeNull();
    expect(KeyIntentPolicy.resolve(key("y"), dslCtx)).toBeNull();
    expect(KeyIntentPolicy.resolve(key("/"), REHEARSE_CANVAS)).toMatchObject({ type: "RejectedInRehearse" });
    expect(KeyIntentPolicy.resolve(key("y"), REHEARSE_CANVAS)).toMatchObject({ type: "RejectedInRehearse" });
  });

  it("F-12A/F-12N1: maps collision-free repeat/volta/barline shortcuts ({, }, ;, ', Shift+L) without clobbering [, ], \", L, or Alt+*", () => {
    expect(KeyIntentPolicy.resolve(key("{", { code: "BracketLeft", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleRepeat",
      side: "start",
    });
    expect(KeyIntentPolicy.resolve(key("}", { code: "BracketRight", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ToggleRepeat",
      side: "end",
    });
    expect(KeyIntentPolicy.resolve(key(";", { code: "Semicolon" }), ARRANGE_CANVAS)).toEqual({
      type: "CycleVolta",
    });
    expect(KeyIntentPolicy.resolve(key("'", { code: "Quote" }), ARRANGE_CANVAS)).toEqual({
      type: "CycleBarline",
    });
    expect(KeyIntentPolicy.resolve(key("L", { shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "ClearVolta",
      wholeGroup: true,
    });

    // Preserved bindings: [, ], UK Shift+2 ("), Arrange L, Rehearse L
    expect(KeyIntentPolicy.resolve(key("[", { code: "BracketLeft" }), ARRANGE_CANVAS)).toEqual({
      type: "ApplyVoicing",
      kind: "spread-close",
    });
    expect(KeyIntentPolicy.resolve(key("]", { code: "BracketRight" }), ARRANGE_CANVAS)).toEqual({
      type: "ApplyVoicing",
      kind: "spread-open",
    });
    expect(KeyIntentPolicy.resolve(key('"', { code: "Quote", shiftKey: true }), ARRANGE_CANVAS)).toEqual({
      type: "AddChordInterval",
      interval: 2,
    });
    expect(KeyIntentPolicy.resolve(key("l"), ARRANGE_CANVAS)).toEqual({
      type: "OpenFocusScope",
      scope: "MiniDslStrip",
      stripMode: "lyric",
    });
    expect(KeyIntentPolicy.resolve(key("l"), REHEARSE_CANVAS)).toEqual({
      type: "ToggleLoopBracket",
    });

    // Alt+* rejected globally
    for (const k of ["{", "}", ";", "'", "L"]) {
      expect(KeyIntentPolicy.resolve(key(k, { altKey: true, shiftKey: k === "L" }), ARRANGE_CANVAS)).toBeNull();
    }

    // Non-Canvas isolation & Rehearse rejection
    const dslCtx: KeyIntentContext = { ...ARRANGE_CANVAS, focusScope: "MiniDslStrip" };
    for (const k of ["{", "}", ";", "'"]) {
      expect(KeyIntentPolicy.resolve(key(k), dslCtx)).toBeNull();
      expect(KeyIntentPolicy.resolve(key(k), REHEARSE_CANVAS)).toMatchObject({ type: "RejectedInRehearse" });
    }
    expect(KeyIntentPolicy.resolve(key("L", { shiftKey: true }), dslCtx)).toBeNull();
    expect(KeyIntentPolicy.resolve(key("L", { shiftKey: true }), REHEARSE_CANVAS)).toMatchObject({
      type: "RejectedInRehearse",
    });
  });
});
