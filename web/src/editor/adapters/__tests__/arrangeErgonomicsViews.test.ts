// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { CursorPosition } from "../../domain/cursor";
import { EditorSessionFactory } from "../../domain/editorSession";
import { Selection2D } from "../../domain/selection2d";
import { ArrangeLeftDockView, ArrangeLeftDockViewModel } from "../arrangeLeftDockView";
import { ArrangeNotationPaletteView, NotationPaletteViewModel } from "../arrangeNotationPaletteView";
import { ArrangeRightInspectorView, ArrangeRightInspectorViewModel } from "../arrangeRightInspectorView";
import { ChoralLinterRailView } from "../choralLinterRailView";
import { OnCanvasTokenView } from "../onCanvasTokenView";
import { TimbrePanelView } from "../timbrePanelView";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeSatbScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "SATB Fixture", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [{ staffId: "s_s", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "C", alter: 0, octave: 5 } }, { eventId: "e_s2", kind: "rest", duration: { num: 3, den: 4 } }] }] }] }],
      },
      {
        partId: "p_a",
        name: "Alto",
        shortName: "A",
        role: "alto",
        staves: [{ staffId: "s_a", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_a1", events: [{ eventId: "e_a1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
      {
        partId: "p_t",
        name: "Tenor",
        shortName: "T",
        role: "tenor",
        staves: [{ staffId: "s_t", clef: "treble-8vb", measures: [{ measureId: "m1", voices: [{ voiceId: "v_t1", events: [{ eventId: "e_t1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
      {
        partId: "p_b",
        name: "Bass",
        shortName: "B",
        role: "bass",
        staves: [{ staffId: "s_b", clef: "bass", measures: [{ measureId: "m1", voices: [{ voiceId: "v_b1", events: [{ eventId: "e_b1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
    ],
    spans: [],
  };
}

function makeMixedScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 30,
    metadata: { title: "Mixed Fixture", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [{ staffId: "s_s", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
      {
        partId: "p_cl",
        name: "Bb Clarinet",
        shortName: "Cl",
        role: "clarinet",
        transpose: { diatonic: -3, chromatic: -5, octaveChange: 0 },
        staves: [{ staffId: "s_cl", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_cl1", events: [{ eventId: "e_cl1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
      {
        partId: "p_pno",
        name: "Piano",
        shortName: "Pno",
        role: "piano",
        staves: [
          { staffId: "s_pno_r", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_pr1", events: [{ eventId: "e_pr1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] },
          { staffId: "s_pno_l", clef: "bass", measures: [{ measureId: "m1", voices: [{ voiceId: "v_pl1", events: [{ eventId: "e_pl1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] },
        ],
      },
    ],
    spans: [],
  };
}

function makeSoloScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Solo Fixture", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_mel",
        name: "Melody",
        shortName: "Mel",
        role: "melody",
        staves: [{ staffId: "s_mel", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_m1", events: [{ eventId: "e_m1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
    ],
    spans: [],
  };
}

describe("Wave 2 Arrange Studio Ergonomics Views", () => {
  it("ArrangeLeftDockView: collapses, renders mixed controls without testid collision (M-6.1/M-6.2/M-6.3), preserves focus across ticks (M-6.4), and clears in Rehearse/Hero (M-9.1)", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const dock = new ArrangeLeftDockView({ dispatch, focusCanvas });
    const tokenView = new OnCanvasTokenView({ dispatch, focusCanvas });
    document.body.append(dock.root, tokenView.root);

    const session = EditorSessionFactory.createBooting();
    // Hero empty state -> 0 DOM children
    dock.render(session.snapshot());
    expect(dock.root.hidden).toBe(true);
    expect(dock.root.children.length).toBe(0);

    // Mixed score: vocal Split Divisi only on Soprano, 2 clefs on Piano, custom transpose on Clarinet
    session.applyAction({ type: "BootSucceeded", score: makeMixedScore(), history: HIST, diagnostics: [] });
    dock.render(session.snapshot());
    tokenView.render(session.snapshot());
    expect(dock.root.hidden).toBe(false);

    const rows = Array.from(dock.root.querySelectorAll('[data-testid="part-row"]'));
    expect(rows.map((r) => r.getAttribute("data-part-id"))).toEqual(["p_s", "p_cl", "p_pno"]);
    expect(rows[0]?.querySelector('[data-testid="part-split-divisi-btn"]')).not.toBeNull();
    expect(rows[1]?.querySelector('[data-testid="part-split-divisi-btn"]')).toBeNull();
    expect(rows[2]?.querySelector('[data-testid="part-split-divisi-btn"]')).toBeNull();
    expect(rows[2]?.querySelectorAll('[data-testid="part-row-clef"][data-staff-id]')).toHaveLength(2);
    expect(rows[1]?.querySelectorAll('[data-testid="part-row-instrument"] option')).toHaveLength(12);
    const clTranspose = rows[1]?.querySelector('[data-testid="part-row-transposition"]') as HTMLSelectElement;
    expect(clTranspose.value).toBe("custom:-3:-5:0");
    expect(clTranspose.querySelector('option[data-custom="true"]')?.textContent).toBe("Custom (-5)");

    // Collision-free testids vs .jiwa-token-bar (M-6.1)
    expect(tokenView.root.querySelectorAll('[data-testid="part-instrument-select"]')).toHaveLength(1);
    expect(dock.root.querySelectorAll('[data-testid="part-instrument-select"]')).toHaveLength(0);
    expect(tokenView.root.querySelectorAll('[data-testid="part-transposition-select"]')).toHaveLength(1);
    expect(dock.root.querySelectorAll('[data-testid="part-transposition-select"]')).toHaveLength(0);

    // Split Divisi dispatches AddPart with insertAfterPartId
    (rows[0]?.querySelector('[data-testid="part-split-divisi-btn"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: "AddPart",
      role: "soprano",
      insertAfterPartId: "p_s",
    }));

    // Structural signature preserves <select> DOM identity & focus across ticks and hovers (M-6.4)
    const vmBefore = ArrangeLeftDockViewModel.fromSnapshot(session.snapshot());
    const selBefore = rows[0]?.querySelector('[data-testid="part-row-instrument"]') as HTMLSelectElement;
    selBefore.focus();
    expect(document.activeElement).toBe(selBefore);
    session.applyAction({ type: "PointerHoverEvent", eventId: "e_s1" });
    session.applyAction({
      type: "PlayheadTick",
      frame: {
        timeSec: 0.5,
        effectiveRateBps: 10000,
        activeMeasureId: "m1",
        activeEventIdsByStaff: { s_s: "e_s1" },
        progressInMeasure: 0.25,
        activeEventId: "e_s1",
        progressInEvent: 0.25,
      },
    });
    dock.render(session.snapshot());
    expect(ArrangeLeftDockViewModel.fromSnapshot(session.snapshot()).structuralSignature()).toBe(vmBefore.structuralSignature());
    expect(dock.root.querySelector('[data-testid="part-row"] [data-testid="part-row-instrument"]')).toBe(selBefore);
    expect(document.activeElement).toBe(selBefore);

    // Grouped Add Staff picker
    const addBtn = Array.from(dock.root.querySelectorAll("button")).find((b) => b.textContent === "+ Add Staff")!;
    addBtn.click();
    const picker = dock.root.querySelector('[data-testid="add-part-picker"]') as HTMLElement;
    expect(picker.hidden).toBe(false);
    expect(Array.from(picker.querySelectorAll(".jiwa-add-part-group-title")).map((e) => e.textContent)).toEqual([
      "Choir",
      "Keyboard",
      "Strings & Winds",
    ]);
    (picker.querySelector('[data-template-id="piano"]') as HTMLButtonElement).click();
    expect(picker.hidden).toBe(true);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "AddPart", role: "piano", clefs: ["treble", "bass"] }));

    // Direct row interactions: FocusPart, SetStaffClef, SetPartInstrument, SetPartTransposition, RemovePart
    dispatch.mockClear();
    focusCanvas.mockClear();
    (rows[1]?.querySelector('[data-testid="part-select-btn"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "FocusPart", partId: "p_cl" });

    const pnoBassClef = rows[2]?.querySelectorAll('[data-testid="part-row-clef"]')[1] as HTMLSelectElement;
    pnoBassClef.value = "tenor";
    pnoBassClef.dispatchEvent(new Event("change"));
    expect(dispatch).toHaveBeenCalledWith({ type: "SetStaffClef", staffId: "s_pno_l", clef: "tenor" });

    const instSelect = rows[1]?.querySelector('[data-testid="part-row-instrument"]') as HTMLSelectElement;
    instSelect.value = "violin";
    instSelect.dispatchEvent(new Event("change"));
    expect(dispatch).toHaveBeenCalledWith({ type: "SetPartInstrument", partId: "p_cl", role: "violin" });

    clTranspose.value = "bb";
    clTranspose.dispatchEvent(new Event("change"));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SetPartTransposition",
      partId: "p_cl",
      transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
    });

    (rows[1]?.querySelector('[data-testid="part-remove-btn"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "RemovePart", partId: "p_cl" });
    expect(focusCanvas).toHaveBeenCalledTimes(5);

    // Rejected command reconciliation: non-focused stale <select> values snap back to snapshot
    dock.render(session.snapshot());
    expect(pnoBassClef.value).toBe("bass");
    expect(instSelect.value).toBe("clarinet");
    expect(clTranspose.value).toBe("custom:-3:-5:0");

    // Tab switching: Parts & Staves <-> Notation
    const partsTab = dock.root.querySelector('[data-testid="dock-tab-parts"]') as HTMLButtonElement;
    const notationTab = dock.root.querySelector('[data-testid="dock-tab-notation"]') as HTMLButtonElement;
    expect(partsTab.getAttribute("aria-selected")).toBe("true");
    notationTab.click();
    expect(notationTab.getAttribute("aria-selected")).toBe("true");
    expect(partsTab.getAttribute("aria-selected")).toBe("false");
    expect(dock.root.querySelector('[data-testid="notation-palette"]')).not.toBeNull();
    partsTab.click();
    expect(partsTab.getAttribute("aria-selected")).toBe("true");

    // Collapse toggle hides dock title so 36px collapsed rail never clips the expand button, then re-expands cleanly
    focusCanvas.mockClear();
    const toggle = dock.root.querySelector('[data-testid="arrange-left-dock-toggle"]') as HTMLButtonElement;
    const titleEl = dock.root.querySelector(".jiwa-dock-title") as HTMLElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(titleEl.hidden).toBe(false);
    toggle.click();
    expect(dock.root.classList.contains("is-collapsed")).toBe(true);
    expect(titleEl.hidden).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(focusCanvas).toHaveBeenCalledTimes(1);
    toggle.click();
    expect(dock.root.classList.contains("is-collapsed")).toBe(false);
    expect(titleEl.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    // Solo score disables part-remove-btn (M-6.3) and hides Split Divisi on non-vocal melody
    session.applyAction({ type: "BootSucceeded", score: makeSoloScore(), history: HIST, diagnostics: [] });
    dock.render(session.snapshot());
    const soloRemove = dock.root.querySelector('[data-testid="part-remove-btn"]') as HTMLButtonElement;
    expect(soloRemove.disabled).toBe(true);
    expect(dock.root.querySelector('[data-testid="part-split-divisi-btn"]')).toBeNull();

    // Rehearse posture clears to 0 children (M-9.1)
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    dock.render(session.snapshot());
    expect(dock.root.hidden).toBe(true);
    expect(dock.root.children.length).toBe(0);

    dock.root.remove();
    tokenView.root.remove();
  });

  it("ArrangeNotationPaletteView: renders 4 open accordions with <kbd> badges (M-7.2), reactive aria-pressed (M-7.3), and preserves Lyrics/Mini-DSL focus (M-7.1)", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const palette = new ArrangeNotationPaletteView({ dispatch, focusCanvas });

    const groups = Array.from(palette.root.querySelectorAll("details.jiwa-notation-group"));
    expect(groups).toHaveLength(4);
    expect(groups.every((g) => (g as HTMLDetailsElement).open)).toBe(true);

    const kbdTexts = Array.from(palette.root.querySelectorAll("kbd.jiwa-kbd-badge")).map((k) => k.textContent);
    for (const key of ["6", "5", "4", "3", "2", "1", "7", ".", "R", "Y", "Shift+Y", "/", "P", "Shift+N", "V", "Shift+V", "Q", "X", "I", "Shift+I", "[", "]", "Shift+P", "Shift+S", "U", "Shift+U", "Shift+T", "H", "Shift+R", "O", "Shift+O", "T", "S", "<", ">", "L", "`", "Cmd+B", "{", "}", ";", "Shift+L", "'"]) {
      expect(kbdTexts).toContain(key);
    }
    expect(palette.root.querySelector(".jiwa-notation-grid--dynamics-6")).not.toBeNull();
    expect(palette.root.querySelector(".jiwa-notation-grid--compact-4")).not.toBeNull();
    expect(palette.root.querySelector(".jiwa-notation-grid--compact-3")).not.toBeNull();
    expect(palette.root.querySelector('[data-tool-id="art-staccato"]')?.getAttribute("title")).toBe("Staccato (Shift+S)");

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "SelectDuration", slot: "3" });
    session.applyAction({ type: "ToggleDotted" });
    session.applyAction({ type: "ToggleSameStaffChordMode" });
    palette.render(session.snapshot());

    const vm = NotationPaletteViewModel.fromSnapshot(session.snapshot());
    expect(vm.isPressed("dur-3")).toBe(true);
    expect(vm.isPressed("dotted")).toBe(true);
    expect(vm.isPressed("chord-mode")).toBe(true);
    expect(palette.root.querySelector('[data-tool-id="dur-3"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(palette.root.querySelector('[data-tool-id="dotted"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(palette.root.querySelector('[data-tool-id="chord-mode"]')?.getAttribute("aria-pressed")).toBe("true");

    // Regular tool calls focusCanvas()
    focusCanvas.mockClear();
    (palette.root.querySelector('[data-tool-id="rest"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "EnterRest" });
    expect(focusCanvas).toHaveBeenCalledTimes(1);

    // Lyrics and Mini-DSL MUST NOT call focusCanvas() (M-7.1)
    focusCanvas.mockClear();
    (palette.root.querySelector('[data-tool-id="lyrics"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "lyric" });
    expect(focusCanvas).not.toHaveBeenCalled();

    (palette.root.querySelector('[data-tool-id="mini-dsl"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "note" });
    expect(focusCanvas).not.toHaveBeenCalled();

    // Expanded 11 contiguous dynamics (SetDynamic) inside .jiwa-notation-grid--dynamics-6
    const dynBtns = Array.from(palette.root.querySelectorAll(".jiwa-notation-grid--dynamics-6 button[data-tool-id]"));
    expect(dynBtns.map((b) => b.getAttribute("data-tool-id"))).toEqual([
      "dyn-ppp", "dyn-pp", "dyn-p", "dyn-mp", "dyn-mf", "dyn-f",
      "dyn-ff", "dyn-fff", "dyn-sfz", "dyn-fp", "dyn-clear",
    ]);
    const dynClear = palette.root.querySelector('[data-tool-id="dyn-clear"]') as HTMLButtonElement;
    expect(dynClear.classList.contains("jiwa-notation-btn--dynamic-clear")).toBe(true);

    focusCanvas.mockClear();
    (palette.root.querySelector('[data-tool-id="dyn-sfz"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetDynamic", level: "sfz" });
    expect(focusCanvas).toHaveBeenCalledTimes(1);

    focusCanvas.mockClear();
    dynClear.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetDynamic", level: null });
    expect(focusCanvas).toHaveBeenCalledTimes(1);

    // Quick techniques return focus to canvas
    focusCanvas.mockClear();
    (palette.root.querySelector('[data-tool-id="tech-pizz"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "QuickTechniqueDirection", text: "pizz." });
    expect(focusCanvas).toHaveBeenCalledTimes(1);

    focusCanvas.mockClear();
    (palette.root.querySelector('[data-tool-id="tech-arco"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "QuickTechniqueDirection", text: "arco" });
    expect(focusCanvas).toHaveBeenCalledTimes(1);

    // Inline popover triggers MUST NOT call focusCanvas() (preserveFocus: true)
    focusCanvas.mockClear();
    (palette.root.querySelector('[data-tool-id="add-direction"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenDirectionEditor" });
    expect(focusCanvas).not.toHaveBeenCalled();

    (palette.root.querySelector('[data-tool-id="add-director-note"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenDirectorNoteEditor" });
    expect(focusCanvas).not.toHaveBeenCalled();
  });

  it("ArrangeRightInspectorView: syncs tabs to timbrePanelOpen (M-8.1/M-8.2), avoids reparenting thrash (M-8.3), and preserves ac12/ac27 in Rehearse (M-9.2/M-9.3)", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const floatingHost = document.createElement("div");
    floatingHost.className = "jiwa-app";
    const linterRail = new ChoralLinterRailView({ dispatch });
    const timbrePanel = new TimbrePanelView({ dispatch });
    floatingHost.appendChild(timbrePanel.root);

    const inspector = new ArrangeRightInspectorView({
      dispatch,
      focusCanvas,
      linterRail,
      timbrePanel,
      floatingHost,
    });
    floatingHost.appendChild(inspector.root);

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    inspector.render(session.snapshot());

    expect(inspector.root.hidden).toBe(false);
    expect(linterRail.root.classList.contains("jiwa-linter-rail--embedded")).toBe(true);
    expect(timbrePanel.root.classList.contains("jiwa-timbre-panel--docked")).toBe(true);
    expect(inspector.root.contains(timbrePanel.root)).toBe(true);
    expect(inspector.root.querySelector('[data-testid="inspector-tab-rules"]')?.getAttribute("aria-selected")).toBe("true");

    // Clicking Sound & Timbre dispatches ToggleTimbrePanel with activePartId (M-8.2)
    (inspector.root.querySelector('[data-testid="inspector-tab-sound"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleTimbrePanel", open: true, partId: "p_s" });

    // Zero redundant appendChild on unchanged Arrange posture (M-8.3)
    const appendSpy = vi.spyOn(timbrePanel.root.parentElement!, "appendChild");
    session.applyAction({ type: "ToggleTimbrePanel", open: true, partId: "p_s" });
    inspector.render(session.snapshot());
    expect(appendSpy).not.toHaveBeenCalled();
    expect(ArrangeRightInspectorViewModel.fromSnapshot(session.snapshot()).activeTab).toBe("sound");
    expect(timbrePanel.root.hidden).toBe(false);

    // Clicking Rules & Lint dispatches CloseTimbrePanel and focuses canvas
    focusCanvas.mockClear();
    (inspector.root.querySelector('[data-testid="inspector-tab-rules"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "CloseTimbrePanel" });
    expect(focusCanvas).toHaveBeenCalledTimes(1);

    // Rehearse with timbre open (ac27): inspector hidden, linterRail attached with 0 children, timbre floats in floatingHost (M-9.2/M-9.3)
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    inspector.render(session.snapshot());
    expect(inspector.root.hidden).toBe(true);
    expect(inspector.root.contains(linterRail.root)).toBe(true);
    expect(linterRail.root.hidden).toBe(true);
    expect(linterRail.root.children.length).toBe(0);
    expect(timbrePanel.root.parentElement).toBe(floatingHost);
    expect(timbrePanel.root.classList.contains("jiwa-timbre-panel--docked")).toBe(false);
    expect(timbrePanel.root.hidden).toBe(false);

    // Rehearse with timbre closed: timbre hidden inside floatingHost
    session.applyAction({ type: "CloseTimbrePanel" });
    inspector.render(session.snapshot());
    expect(timbrePanel.root.hidden).toBe(true);
  });

  it("ArrangeRightInspectorView: omits partId on Sound & Timbre tab when Selection2D spans >= 2 parts (AC-8)", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const floatingHost = document.createElement("div");
    floatingHost.className = "jiwa-app";
    const linterRail = new ChoralLinterRailView({ dispatch });
    const timbrePanel = new TimbrePanelView({ dispatch });
    floatingHost.appendChild(timbrePanel.root);

    const inspector = new ArrangeRightInspectorView({
      dispatch,
      focusCanvas,
      linterRail,
      timbrePanel,
      floatingHost,
    });
    floatingHost.appendChild(inspector.root);

    const score = makeSatbScore();
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: HIST, diagnostics: [] });
    const sEv = CursorPosition.findEventById(score, "e_s1")!;
    const aEv = CursorPosition.findEventById(score, "e_a1")!;
    const multiSel = Selection2D.regionBlock(score, [0, 1], sEv, aEv);
    const snap = { ...session.snapshot(), selection: multiSel };

    expect(ArrangeRightInspectorViewModel.fromSnapshot(snap).hasMultiPartSelection).toBe(true);
    inspector.render(snap);
    (inspector.root.querySelector('[data-testid="inspector-tab-sound"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleTimbrePanel", open: true });
  });
});
