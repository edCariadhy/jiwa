// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, PlaybackPlan, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { RehearsalState } from "../../domain/rehearsalState";
import {
  ShareSheetView,
  ShareSheetViewModel,
  StemExportTarget,
  type ShareSheetStemExportSlot,
} from "../shareSheetView";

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

  it("builds deterministic StemExportTarget payloads with empty mutes, slug fallbacks, and Record stagePositions (FX-06b–FX-06d)", () => {
    const score = makeSatbScore();
    const rehearsal = RehearsalState.createDefault(score)
      .withToggleArrangeMute("p_2")
      .withLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 1 })
      .withTempoRate(7500)
      .withStagePosition("p_1", { x: 0.12, y: 0.34 });

    const plan: PlaybackPlan = {
      scoreRevision: 1,
      tempoBpm: 96,
      totalDurationBeat: { num: 2, den: 1 },
      totalDurationSec: 5,
      events: [],
      playheadSpans: [],
      measureSpans: [],
    };

    const fullTarget = StemExportTarget.full("Abide With Me!");
    expect(fullTarget.busyKey()).toBe("full");
    expect(fullTarget.filename()).toBe("abide-with-me-full.wav");
    expect(fullTarget.downloadedStatus()).toBe("Downloaded abide-with-me-full.wav");
    expect(fullTarget.mixState()).toEqual({ mode: "full", focusedPartId: null, mutedPartIds: [] });

    const fullReq = fullTarget.toExportRequest(plan, rehearsal);
    expect(fullReq.mix).toEqual({ mode: "full", focusedPartId: null, mutedPartIds: [] });
    expect(fullReq.loopBracket).toEqual({ startMeasureIndex: 0, endMeasureIndex: 1 });
    expect(fullReq.tempo).toEqual({ rateBps: 7500, rampStepBps: 0 });
    expect(fullReq.stagePositions?.p_1).toEqual({ x: 0.12, y: 0.34 });

    const blankTitleTarget = StemExportTarget.full("!!!");
    expect(blankTitleTarget.filename()).toBe("score-full.wav");

    const partTarget = StemExportTarget.part("Abide With Me", "p_1", "Soprano");
    expect(partTarget.busyKey()).toBe("part:p_1");
    expect(partTarget.filename()).toBe("abide-with-me-soprano.wav");
    expect(partTarget.mixState()).toEqual({ mode: "hard-solo", focusedPartId: "p_1", mutedPartIds: [] });

    const fallbackPartTarget = StemExportTarget.part("   ", "p_4", "!!!");
    expect(fallbackPartTarget.filename()).toBe("score-part.wav");
  });

  it("resolves getStemExportSlot dynamically without stale closures and syncs aria-busy (M6.2, FX-06e)", () => {
    const dispatch = vi.fn();
    const firstFull = vi.fn();
    const secondFull = vi.fn();
    const secondPart = vi.fn();

    let currentSlot: ShareSheetStemExportSlot = {
      enabled: true,
      busyTarget: null,
      statusText: "",
      onExportFull: firstFull,
      onExportPart: vi.fn(),
    };

    const view = new ShareSheetView({
      dispatch,
      getStemExportSlot: () => currentSlot,
    });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    view.render(session.snapshot());

    const slotEl = view.root.querySelector('[data-testid="share-audio-slot"]') as HTMLElement;
    expect(slotEl.getAttribute("aria-busy")).toBe("false");
    const fullBtn = slotEl.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement;
    fullBtn.click();
    expect(firstFull).toHaveBeenCalledTimes(1);

    // Swap slot callbacks & busy state dynamically; DOM button is reused without stale closure
    currentSlot = {
      enabled: true,
      busyTarget: "full",
      statusText: "Rendering abide-full.wav...",
      onExportFull: secondFull,
      onExportPart: secondPart,
    };
    const busyVm = ShareSheetViewModel.fromSnapshot(session.snapshot(), currentSlot);
    expect(busyVm.ariaBusyValue()).toBe("true");
    view.render(session.snapshot());
    expect(slotEl.getAttribute("aria-busy")).toBe("true");
    expect(fullBtn.disabled).toBe(true);

    // Back to idle with updated callbacks
    currentSlot = { ...currentSlot, busyTarget: null, statusText: "Downloaded abide-full.wav" };
    view.render(session.snapshot());
    expect(slotEl.getAttribute("aria-busy")).toBe("false");
    expect(fullBtn.disabled).toBe(false);
    fullBtn.click();
    expect(firstFull).toHaveBeenCalledTimes(1);
    expect(secondFull).toHaveBeenCalledTimes(1);
    (slotEl.querySelector('[data-testid="export-stem-part-alto"]') as HTMLButtonElement).click();
    expect(secondPart).toHaveBeenCalledWith("p_2", "alto");
  });
});
