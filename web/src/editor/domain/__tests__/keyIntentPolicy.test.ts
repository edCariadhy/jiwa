import { describe, expect, it } from "vitest";
import type { KeyEventDTO } from "../actions";
import { KeyIntentPolicy } from "../keyIntentPolicy";

function key(
  k: string,
  opts: Partial<Omit<KeyEventDTO, "key">> = {},
): KeyEventDTO {
  return {
    key: k,
    code: opts.code ?? "",
    shiftKey: opts.shiftKey ?? false,
    ctrlKey: opts.ctrlKey ?? false,
    metaKey: opts.metaKey ?? false,
    altKey: opts.altKey ?? false,
    isEditingTextInput: opts.isEditingTextInput ?? false,
  };
}

describe("KeyIntentPolicy", () => {
  const policy = new KeyIntentPolicy();

  it("suppresses all score keys except Escape when editing a text input", () => {
    const gInText = policy.resolve(
      key("g", { isEditingTextInput: true }),
      "NoteEntry",
      false,
    );
    expect(gInText.action).toBeNull();
    expect(gInText.preventDefault).toBe(false);

    const escInText = policy.resolve(
      key("Escape", { isEditingTextInput: true }),
      "NoteEntry",
      false,
    );
    expect(escInText.action).toEqual({ type: "BlurTextInput" });
    expect(escInText.preventDefault).toBe(true);
  });

  it("suppresses score keys when shortcut modal is open except Escape and ?", () => {
    expect(policy.resolve(key("a"), "NoteEntry", true).action).toBeNull();
    expect(policy.resolve(key("Escape"), "NoteEntry", true).action).toEqual({
      type: "ToggleShortcutModal",
      open: false,
    });
    expect(policy.resolve(key("?"), "NoteEntry", true).action).toEqual({
      type: "ToggleShortcutModal",
      open: false,
    });
  });

  it("maps top-row 2..7 and Numpad2..Numpad7 durations plus reserved 1 and . hints", () => {
    for (const slot of ["2", "3", "4", "5", "6", "7"] as const) {
      const topRow = policy.resolve(key(slot), "NoteEntry", false);
      expect(topRow.action).toEqual({ type: "SelectDuration", slot });
      expect(topRow.preventDefault).toBe(true);

      const numpad = policy.resolve(
        key(slot, { code: `Numpad${slot}` }),
        "NoteEntry",
        false,
      );
      expect(numpad.action).toEqual({ type: "SelectDuration", slot });
    }

    expect(policy.resolve(key("1"), "NoteEntry", false).action).toEqual({
      type: "ReservedKeyHint",
      key: "1",
    });
    expect(policy.resolve(key("."), "NoteEntry", false).action).toEqual({
      type: "ReservedKeyHint",
      key: ".",
    });
  });

  it("maps pitches A-G, rests R, accidentals =/+/#/-/_/0, and transposition arrows", () => {
    expect(policy.resolve(key("g"), "NoteEntry", false).action).toEqual({
      type: "EnterPitch",
      step: "G",
    });
    expect(policy.resolve(key("C", { shiftKey: true }), "NoteEntry", false).action).toEqual({
      type: "EnterPitch",
      step: "C",
    });
    expect(policy.resolve(key("r"), "NoteEntry", false).action).toEqual({
      type: "EnterRest",
    });

    for (const sharpKey of ["=", "+", "#"]) {
      expect(policy.resolve(key(sharpKey), "NoteEntry", false).action).toEqual({
        type: "SetAccidental",
        alter: 1,
      });
    }
    for (const flatKey of ["-", "_"]) {
      expect(policy.resolve(key(flatKey), "NoteEntry", false).action).toEqual({
        type: "SetAccidental",
        alter: -1,
      });
    }
    expect(policy.resolve(key("0"), "NoteEntry", false).action).toEqual({
      type: "SetAccidental",
      alter: 0,
    });

    expect(policy.resolve(key("ArrowUp"), "NoteEntry", false).action).toEqual({
      type: "TransposePitch",
      diatonicSteps: 1,
    });
    expect(policy.resolve(key("ArrowDown"), "NoteEntry", false).action).toEqual({
      type: "TransposePitch",
      diatonicSteps: -1,
    });
    expect(
      policy.resolve(key("ArrowUp", { shiftKey: true }), "NoteEntry", false).action,
    ).toEqual({ type: "TransposePitch", octaves: 1 });
    expect(
      policy.resolve(key("ArrowDown", { metaKey: true }), "NoteEntry", false).action,
    ).toEqual({ type: "TransposePitch", octaves: -1 });
  });

  it("maps navigation, mode switching, deletion, transport, undo/redo, file, and help", () => {
    expect(policy.resolve(key("ArrowLeft"), "Navigate", false).action).toEqual({
      type: "MoveSelection",
      direction: "left",
    });
    expect(
      policy.resolve(key("ArrowRight", { ctrlKey: true }), "Navigate", false).action,
    ).toEqual({ type: "MoveSelection", direction: "bar-right" });
    expect(policy.resolve(key("Home"), "Navigate", false).action).toEqual({
      type: "MoveSelection",
      direction: "home",
    });
    expect(policy.resolve(key("End"), "Navigate", false).action).toEqual({
      type: "MoveSelection",
      direction: "end",
    });

    expect(policy.resolve(key("n"), "Navigate", false).action).toEqual({
      type: "EnterNoteEntry",
    });
    expect(policy.resolve(key("Enter"), "Navigate", false).action).toEqual({
      type: "EnterNoteEntry",
    });
    expect(policy.resolve(key("Escape"), "NoteEntry", false).action).toEqual({
      type: "CancelOrNavigate",
    });
    expect(policy.resolve(key("Backspace"), "NoteEntry", false).action).toEqual({
      type: "BackspaceEvent",
    });
    expect(policy.resolve(key("Delete"), "Navigate", false).action).toEqual({
      type: "DeleteEvent",
    });
    expect(policy.resolve(key("b", { metaKey: true }), "NoteEntry", false).action).toEqual({
      type: "AppendMeasure",
    });
    expect(
      policy.resolve(key("Backspace", { ctrlKey: true }), "Navigate", false).action,
    ).toEqual({ type: "DeleteMeasure" });

    expect(policy.resolve(key(" "), "NoteEntry", false).action).toEqual({
      type: "PlayToggle",
    });
    expect(policy.resolve(key(" ", { shiftKey: true }), "NoteEntry", false).action).toEqual({
      type: "PlayFromStart",
    });
    expect(policy.resolve(key("z", { metaKey: true }), "NoteEntry", false).action).toEqual({
      type: "Undo",
    });
    expect(
      policy.resolve(key("Z", { metaKey: true, shiftKey: true }), "NoteEntry", false).action,
    ).toEqual({ type: "Redo" });
    expect(policy.resolve(key("y", { ctrlKey: true }), "NoteEntry", false).action).toEqual({
      type: "Redo",
    });
    expect(policy.resolve(key("s", { ctrlKey: true }), "NoteEntry", false).action).toEqual({
      type: "SaveRequested",
    });
    expect(policy.resolve(key("o", { metaKey: true }), "NoteEntry", false).action).toEqual({
      type: "OpenRequested",
    });
    expect(policy.resolve(key("?"), "NoteEntry", false).action).toEqual({
      type: "ToggleShortcutModal",
    });
  });
});
