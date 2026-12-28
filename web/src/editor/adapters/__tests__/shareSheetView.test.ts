// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { ShareSheetView, ShareSheetViewModel, type ShareSheetStemExportSlot } from "../shareSheetView";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeSatbScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Abide", composer: "" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      { partId: "p_1", name: "Soprano", shortName: "S", role: "soprano", staves: [{ staffId: "s_1", clef: "treble", measures: [] }] },
      { partId: "p_2", name: "Alto", shortName: "A", role: "alto", staves: [{ staffId: "s_2", clef: "treble", measures: [] }] },
      { partId: "p_3", name: "Tenor", shortName: "T", role: "tenor", staves: [{ staffId: "s_3", clef: "treble", measures: [] }] },
      { partId: "p_4", name: "Bass", shortName: "B", role: "bass", staves: [{ staffId: "s_4", clef: "bass", measures: [] }] },
    ],
    spans: [],
  };
}

function makeSsaattbbScore(): ScoreDTO {
  const defs = [
    ["p_1", "Soprano 1", "S1", "soprano"],
    ["p_2", "Soprano 2", "S2", "soprano"],
    ["p_3", "Alto 1", "A1", "alto"],
    ["p_4", "Alto 2", "A2", "alto"],
    ["p_5", "Tenor 1", "T1", "tenor"],
    ["p_6", "Tenor 2", "T2", "tenor"],
    ["p_7", "Bass 1", "B1", "bass"],
    ["p_8", "Bass 2", "B2", "bass"],
  ] as const;
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Divisi", composer: "" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: defs.map(([partId, name, shortName, role], idx) => ({
      partId,
      name,
      shortName,
      role,
      staves: [{ staffId: `s_${idx + 1}`, clef: role === "bass" ? "bass" : "treble", measures: [] }],
    })),
    spans: [],
  };
}

describe("ShareSheetView & ShareSheetViewModel (RD2 / AC-8)", () => {
  it("renders SATB and SSAATTBB collision-free part buttons, reconciles in place, and records last link", () => {
    const dispatch = vi.fn();
    const view = new ShareSheetView({ dispatch });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    view.render(session.snapshot());

    expect(view.root.hidden).toBe(false);
    expect(view.root.dataset.testid).toBe("share-sheet");
    expect(view.root.getAttribute("role")).toBe("region");

    const altoBtn = view.root.querySelector('[data-testid="share-copy-part-alto"]') as HTMLButtonElement;
    expect(altoBtn).not.toBeNull();
    altoBtn.click();
    expect(dispatch).toHaveBeenCalledWith({
      type: "ShareRehearsalLink",
      focusPartId: "p_2",
      label: "Alto link",
    });

    const fullBtn = view.root.querySelector('[data-testid="share-copy-full"]') as HTMLButtonElement;
    fullBtn.click();
    expect(dispatch).toHaveBeenCalledWith({
      type: "ShareRehearsalLink",
      focusPartId: null,
      label: "Full Mix link",
    });

    // Zero-teardown DOM identity across re-render with unchanged partSig
    session.applyAction({ type: "RecordShareLink", url: "https://jiwa.app/?theme=lilac#s=1.xyz", label: "Alto link" });
    view.render(session.snapshot());
    expect(view.root.querySelector('[data-testid="share-copy-part-alto"]')).toBe(altoBtn);

    const lastLink = view.root.querySelector('[data-testid="share-last-link"]') as HTMLElement;
    expect(lastLink.hidden).toBe(false);
    expect(lastLink.dataset.url).toBe("https://jiwa.app/?theme=lilac#s=1.xyz");
    expect(lastLink.textContent).toBe("https://jiwa.app/?theme=lilac#s=1.xyz");

    // SSAATTBB rebuilds with distinct t1/t2 slugs
    session.applyAction({ type: "BootSucceeded", score: makeSsaattbbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    view.render(session.snapshot());
    expect(view.root.querySelector('[data-testid="share-copy-part-t1"]')).not.toBeNull();
    expect(view.root.querySelector('[data-testid="share-copy-part-t2"]')).not.toBeNull();
    expect(lastLink.hidden).toBe(true);
  });

  it("hides Epic 4 share-audio-slot with 0 buttons by default (M8.4) and wires callbacks when enabled", () => {
    const dispatch = vi.fn();
    const defaultView = new ShareSheetView({ dispatch });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    defaultView.render(session.snapshot());

    const hiddenSlot = defaultView.root.querySelector('[data-testid="share-audio-slot"]') as HTMLElement;
    expect(hiddenSlot.hidden).toBe(true);
    expect(hiddenSlot.querySelectorAll("button")).toHaveLength(0);

    // Enabled Epic 4 slot
    const onExportFull = vi.fn();
    const onExportPart = vi.fn();
    const slot: ShareSheetStemExportSlot = {
      enabled: true,
      busyTarget: null,
      statusText: "Ready",
      onExportFull,
      onExportPart,
    };
    const vm = ShareSheetViewModel.fromSnapshot(session.snapshot(), slot);
    expect(vm.isAudioSlotVisible()).toBe(true);
    expect(vm.isAudioBusy()).toBe(false);

    const enabledView = new ShareSheetView({ dispatch, stemExportSlot: slot });
    enabledView.render(session.snapshot());
    const activeSlot = enabledView.root.querySelector('[data-testid="share-audio-slot"]') as HTMLElement;
    expect(activeSlot.hidden).toBe(false);
    (activeSlot.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement).click();
    expect(onExportFull).toHaveBeenCalledTimes(1);
    (activeSlot.querySelector('[data-testid="export-stem-part-bass"]') as HTMLButtonElement).click();
    expect(onExportPart).toHaveBeenCalledWith("p_4", "bass");
    expect(activeSlot.querySelector('[data-testid="stem-export-status"]')?.textContent).toBe("Ready");

    // Busy disables export triggers
    const busyView = new ShareSheetView({
      dispatch,
      stemExportSlot: { ...slot, busyTarget: "full", statusText: "Rendering…" },
    });
    busyView.render(session.snapshot());
    expect((busyView.root.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement).disabled).toBe(true);
    expect((busyView.root.querySelector('[data-testid="export-stem-part-alto"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it("closes cleanly via share-close-btn and contained Escape keydown", () => {
    const dispatch = vi.fn();
    const view = new ShareSheetView({ dispatch });
    const wrapper = document.createElement("div");
    const parentSpy = vi.fn();
    wrapper.addEventListener("keydown", parentSpy);
    wrapper.appendChild(view.root);

    (view.root.querySelector('[data-testid="share-close-btn"]') as HTMLButtonElement).click();
    expect(dispatch).toHaveBeenCalledWith({ type: "CloseActivePopover" });

    dispatch.mockClear();
    view.root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "CloseActivePopover" });
    expect(parentSpy).not.toHaveBeenCalled();
  });
});
