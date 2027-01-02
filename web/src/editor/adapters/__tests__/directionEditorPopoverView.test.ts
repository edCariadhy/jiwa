// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { DirectionEditorPopoverView, DirectionEditorViewModel } from "../directionEditorPopoverView";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Direction Fixture", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [{ staffId: "s_s", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 5 } }] }] }] }],
      },
    ],
    spans: [
      { spanId: "dir_1", kind: "direction", staffId: "s_s", startEventId: "e_s1", category: "expression", text: "dolce", placement: "above" },
    ],
  };
}

describe("DirectionEditorPopoverView", () => {
  it("keeps neutral host empty when closed or in Rehearse, mounts in Arrange, and handles submit/delete/escape", () => {
    const dispatch = vi.fn();
    const view = new DirectionEditorPopoverView({ dispatch });
    document.body.appendChild(view.root);

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });

    // Closed -> 0 children and zero testid on neutral host
    view.render(session.snapshot());
    expect(view.root.children.length).toBe(0);
    expect(view.root.getAttribute("data-testid")).toBeNull();
    expect(document.querySelectorAll('[data-testid="direction-editor-popover"]')).toHaveLength(0);

    // Open create mode
    session.applyAction({ type: "OpenDirectionEditor", forceNew: true });
    view.focus(); // arm before render (effect-before-render order)
    view.render(session.snapshot());
    expect(view.root.querySelector('[data-testid="direction-editor-popover"]')).not.toBeNull();
    const input = view.root.querySelector('[data-testid="direction-text-input"]') as HTMLInputElement;
    const catSelect = view.root.querySelector('[data-testid="direction-category-select"]') as HTMLSelectElement;
    const deleteBtn = view.root.querySelector('[data-testid="direction-delete-btn"]') as HTMLButtonElement;
    expect(document.activeElement).toBe(input);
    expect(deleteBtn.disabled).toBe(true);
    expect(DirectionEditorViewModel.fromSnapshot(session.snapshot()).headingText()).toBe("Add Direction");

    // 30 PlayheadTicks must NOT rebuild input or steal focus from category <select>
    input.value = "dolce cantabile";
    catSelect.value = "expression";
    catSelect.focus();
    for (let i = 1; i <= 30; i++) {
      session.applyAction({
        type: "PlayheadTick",
        frame: { timeSec: i * 0.05, effectiveRateBps: 10000, activeMeasureId: "m1", activeEventIdsByStaff: {}, progressInMeasure: 0.2, activeEventId: null, progressInEvent: 0 },
      });
      view.render(session.snapshot());
    }
    expect(view.root.querySelector('[data-testid="direction-text-input"]')).toBe(input);
    expect(input.value).toBe("dolce cantabile");
    expect(document.activeElement).toBe(catSelect);

    // Submit dispatches SaveDirectionEditor
    (view.root.querySelector("form") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SaveDirectionEditor",
      category: "expression",
      text: "dolce cantabile",
      placement: "above",
    });

    // Escape stops propagation and dispatches CancelFocusScope
    const parentSpy = vi.fn();
    view.root.addEventListener("keydown", parentSpy);
    const dialog = view.root.querySelector('[data-testid="direction-editor-popover"]') as HTMLElement;
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "CancelFocusScope" });
    expect(parentSpy).not.toHaveBeenCalled();

    // Edit mode enables Delete and shows + Add another
    session.applyAction({ type: "OpenDirectionEditorById", spanId: "dir_1" });
    view.render(session.snapshot());
    expect(DirectionEditorViewModel.fromSnapshot(session.snapshot()).headingText()).toBe("Edit Direction");
    const editDelete = view.root.querySelector('[data-testid="direction-delete-btn"]') as HTMLButtonElement;
    expect(editDelete.disabled).toBe(false);
    editDelete.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "DeleteDirectionEditor" });

    // Switching to Rehearse unmounts strictly to 0 DOM nodes
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    view.render(session.snapshot());
    expect(view.root.children.length).toBe(0);
    expect(document.querySelectorAll('[data-testid="direction-editor-popover"]')).toHaveLength(0);

    view.root.remove();
  });

  it("escapes XSS payloads via .value/.textContent and has zero HTML-injection sinks", () => {
    const src = readFileSync(resolve(__dirname, "../directionEditorPopoverView.ts"), "utf8");
    expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);

    const xss = '<img src=x onerror="window.__xss=1">';
    const view = new DirectionEditorPopoverView({ dispatch: vi.fn() });
    document.body.appendChild(view.root);
    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: {
        ...makeScore(),
        spans: [{ spanId: "dir_xss", kind: "direction", staffId: "s_s", startEventId: "e_s1", category: "expression", text: xss, placement: "above" }],
      },
      history: HIST,
      diagnostics: [],
    });
    session.applyAction({ type: "OpenDirectionEditorById", spanId: "dir_xss" });
    view.render(session.snapshot());

    expect((view.root.querySelector('[data-testid="direction-text-input"]') as HTMLInputElement).value).toBe(xss);
    expect(view.root.querySelectorAll("img")).toHaveLength(0);
    expect((window as { __xss?: unknown }).__xss).toBeUndefined();
    view.root.remove();
  });
});
