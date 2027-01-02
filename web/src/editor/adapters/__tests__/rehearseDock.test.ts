// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { RehearseDockView, RehearseDockViewModel, normalizeStagePointer } from "../rehearseDockView";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeSatbScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Abide", composer: "" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      { partId: "p_s", name: "Soprano", shortName: "S", role: "soprano", staves: [{ staffId: "s_s", clef: "treble", measures: [] }] },
      { partId: "p_a", name: "Alto", shortName: "A", role: "alto", staves: [{ staffId: "s_a", clef: "treble", measures: [] }] },
    ],
    spans: [],
  };
}

describe("RehearseDockView (EUI-6)", () => {
  it("dispatches Spotlight, HardSolo, MissingOne, TempoTrainer, and clamped 2D Stage drag", () => {
    const dispatch = vi.fn();
    const dock = new RehearseDockView({ dispatch });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "TogglePosture" });
    dock.render(session.snapshot());

    expect(dock.root.hidden).toBe(false);

    const altoPill = dock.root.querySelector('button[data-part-id="p_a"]') as HTMLButtonElement;
    altoPill.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetSpotlight", partId: "p_a" });

    altoPill.dispatchEvent(new MouseEvent("click", { shiftKey: true, bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "SetHardSolo", partId: "p_a" });

    const muteAlto = dock.root.querySelector('button[aria-label="Mute Alto"]') as HTMLButtonElement;
    muteAlto.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleMissingOne", partId: "p_a" });

    const rate75 = dock.root.querySelector('button[data-rate-bps="7500"]') as HTMLButtonElement;
    rate75.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetTempoTrainerRate", rateBps: 7500 });

    const stageEl = dock.root.querySelector(".jiwa-stage-2d") as HTMLDivElement;
    vi.spyOn(stageEl, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 140,
      height: 80,
      right: 140,
      bottom: 80,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const nodeS = dock.root.querySelector('.jiwa-stage-node[data-part-id="p_s"]') as HTMLDivElement;
    nodeS.dispatchEvent(new MouseEvent("pointerdown", { clientX: 200, clientY: -10, bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SetStagePosition",
      partId: "p_s",
      position: { x: 1, y: 0 },
    });
  });

  it("sets data-active-voice for Spotlight/HardSolo vs Full/Missing-One (M5.2)", () => {
    const dock = new RehearseDockView({ dispatch: vi.fn() });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "TogglePosture" });

    dock.render(session.snapshot());
    expect(dock.root.dataset.activeVoice).toBe("all");

    session.applyAction({ type: "SetSpotlight", partId: "p_a" });
    dock.render(session.snapshot());
    expect(dock.root.dataset.activeVoice).toBe("alto");

    session.applyAction({ type: "SetHardSolo", partId: "p_s" });
    dock.render(session.snapshot());
    expect(dock.root.dataset.activeVoice).toBe("soprano");

    session.applyAction({ type: "ToggleMissingOne", partId: "p_a" });
    dock.render(session.snapshot());
    expect(dock.root.dataset.activeVoice).toBe("all");

    session.applyAction({ type: "SetFullMix" });
    dock.render(session.snapshot());
    expect(dock.root.dataset.activeVoice).toBe("all");
  });

  it("reconciles pills and stage nodes in place across 30 PlayheadTicks and rebuilds on partSig change (M5.1)", () => {
    const dock = new RehearseDockView({ dispatch: vi.fn() });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "TogglePosture" });
    dock.render(session.snapshot());

    const pillBefore = dock.root.querySelector('button.jiwa-voice-pill[data-part-id="p_a"]');
    const desktopNodeBefore = dock.root.querySelector('.jiwa-stage-2d:not(.jiwa-stage-2d--mobile) .jiwa-stage-node[data-part-id="p_a"]');
    const mobileNodeBefore = dock.root.querySelector('.jiwa-stage-2d--mobile .jiwa-stage-node[data-part-id="p_a"]');

    for (let i = 1; i <= 30; i++) {
      session.applyAction({
        type: "PlayheadTick",
        frame: {
          timeSec: i * 0.05,
          effectiveRateBps: 10000,
          activeMeasureId: "m1",
          activeEventIdsByStaff: {},
          progressInMeasure: (i % 20) / 20,
          activeEventId: null,
          progressInEvent: 0,
        },
      });
      dock.render(session.snapshot());
    }

    expect(dock.root.querySelector('button.jiwa-voice-pill[data-part-id="p_a"]')).toBe(pillBefore);
    expect(dock.root.querySelector('.jiwa-stage-2d:not(.jiwa-stage-2d--mobile) .jiwa-stage-node[data-part-id="p_a"]')).toBe(desktopNodeBefore);
    expect(dock.root.querySelector('.jiwa-stage-2d--mobile .jiwa-stage-node[data-part-id="p_a"]')).toBe(mobileNodeBefore);

    // Changing partSig triggers a clean rebuild
    const expandedScore: ScoreDTO = {
      ...makeSatbScore(),
      parts: [
        ...makeSatbScore().parts,
        { partId: "p_t", name: "Tenor", shortName: "T", role: "tenor", staves: [{ staffId: "s_t", clef: "treble", measures: [] }] },
      ],
    };
    session.applyAction({ type: "BootSucceeded", score: expandedScore, history: HIST, diagnostics: [] });
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    dock.render(session.snapshot());
    expect(dock.root.querySelectorAll("button.jiwa-voice-pill")).toHaveLength(3);
    expect(dock.root.querySelector('button.jiwa-voice-pill[data-part-id="p_t"]')?.getAttribute("data-voice-role")).toBe("tenor");
  });

  it("supports 1-bar loop bootstrap (M6.1), clamped stepper bounds (M6.2), persistent rep badge (M6.3), and bare integer values (M6.4)", () => {
    const dispatch = vi.fn();
    const dock = new RehearseDockView({ dispatch });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "TogglePosture" });
    session.applyAction({ type: "ToggleActivePopover", popover: "loop-stepper" });
    dock.render(session.snapshot());

    const startVal = dock.root.querySelector('[data-testid="loop-start-val"]') as HTMLElement;
    const endVal = dock.root.querySelector('[data-testid="loop-end-val"]') as HTMLElement;
    const repBadge = dock.root.querySelector('[data-testid="loop-rep-badge"]') as HTMLElement;
    const clearBtn = dock.root.querySelector('[data-testid="loop-clear-btn"]') as HTMLButtonElement;
    const endDec = dock.root.querySelector('[data-testid="loop-end-dec"]') as HTMLButtonElement;
    const startInc = dock.root.querySelector('[data-testid="loop-start-inc"]') as HTMLButtonElement;

    expect(startVal.textContent).toBe("1");
    expect(endVal.textContent).toBe("1");
    expect(repBadge.hidden).toBe(true);
    expect(dock.root.querySelector('#jiwa-loop-popover [data-testid="loop-rep-badge"]')).toBeNull();
    expect(clearBtn.disabled).toBe(true);
    expect(endDec.disabled).toBe(false);
    expect(startInc.disabled).toBe(false);

    // 1-bar bootstrap from Off activates 1..1
    endDec.click();
    expect(dispatch).toHaveBeenCalledWith({
      type: "SetLoopBracket",
      loop: { startMeasureIndex: 0, endMeasureIndex: 0 },
    });

    // Multi-bar clamping via ViewModel
    const multiScore: ScoreDTO = {
      ...makeSatbScore(),
      measureMap: [0, 1, 2, 3].map((i) => ({ measureId: `m${i + 1}`, index: i, timeSignature: { beats: 4, beatType: 4 } })),
    };
    session.applyAction({ type: "BootSucceeded", score: multiScore, history: HIST, diagnostics: [] });
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 1, endMeasureIndex: 2 } });
    session.applyAction({ type: "PlayToggle" });
    session.applyAction({
      type: "PlayheadTick",
      frame: { timeSec: 2.0, effectiveRateBps: 10000, activeMeasureId: "m3", activeEventIdsByStaff: {}, progressInMeasure: 0.9, activeEventId: null, progressInEvent: 0 },
    });
    session.applyAction({
      type: "PlayheadTick",
      frame: { timeSec: 0.5, effectiveRateBps: 10000, activeMeasureId: "m2", activeEventIdsByStaff: {}, progressInMeasure: 0.1, activeEventId: null, progressInEvent: 0 },
    });
    // Popover closed, rep badge still visible on dock with ×2
    dock.render(session.snapshot());
    expect((dock.root.querySelector('[data-testid="loop-popover"]') as HTMLElement).hidden).toBe(true);
    expect(repBadge.hidden).toBe(false);
    expect(repBadge.textContent).toBe("×2");

    const vm = RehearseDockViewModel.fromSnapshot(session.snapshot());
    expect(vm.stepLoopBounds("start", -1)).toEqual({ startMeasureIndex: 0, endMeasureIndex: 2 });
    expect(vm.stepLoopBounds("start", 1)).toEqual({ startMeasureIndex: 2, endMeasureIndex: 2 });
    expect(vm.stepLoopBounds("end", 1)).toEqual({ startMeasureIndex: 1, endMeasureIndex: 3 });
    expect(vm.boundButtonState().clearDisabled).toBe(false);

    // Popover buttons must NEVER carry .jiwa-mobile-tap (M7.1)
    expect(dock.root.querySelectorAll("#jiwa-loop-popover .jiwa-mobile-tap")).toHaveLength(0);
    expect(dock.root.querySelectorAll("#jiwa-mobile-stage-popover .jiwa-mobile-tap")).toHaveLength(0);

    // Clear loop dispatches null
    session.applyAction({ type: "ToggleActivePopover", popover: "loop-stepper" });
    dock.render(session.snapshot());
    clearBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetLoopBracket", loop: null });
  });

  it("orders desktop stage before mobile stage popover (M7.3), isolates mobile drag rects, and contains Escape (M6.5)", () => {
    const dispatch = vi.fn();
    const dock = new RehearseDockView({ dispatch });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "TogglePosture" });
    session.applyAction({ type: "ToggleActivePopover", popover: "mobile-stage" });
    dock.render(session.snapshot());

    const desktopStage = dock.root.querySelector(".jiwa-rehearse-dock > .jiwa-stage-2d") as HTMLDivElement;
    const mobilePop = dock.root.querySelector('[data-testid="mobile-stage-popover"]') as HTMLDivElement;
    expect(desktopStage.compareDocumentPosition(mobilePop) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const mobileStage = mobilePop.querySelector(".jiwa-stage-2d--mobile") as HTMLDivElement;
    vi.spyOn(mobileStage, "getBoundingClientRect").mockReturnValue({
      left: 100,
      top: 200,
      width: 280,
      height: 140,
      right: 380,
      bottom: 340,
      x: 100,
      y: 200,
      toJSON: () => ({}),
    });
    const mNode = mobileStage.querySelector('.jiwa-stage-node[data-part-id="p_a"]') as HTMLDivElement;
    mNode.dispatchEvent(new MouseEvent("pointerdown", { clientX: 240, clientY: 270, bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SetStagePosition",
      partId: "p_a",
      position: { x: 0.5, y: 0.5 },
    });

    expect(normalizeStagePointer(-20, 500, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 1 });

    // Local Escape stops propagation and dispatches CloseActivePopover
    const parentSpy = vi.fn();
    dock.root.addEventListener("keydown", parentSpy);
    mobilePop.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "CloseActivePopover" });
    expect(parentSpy).not.toHaveBeenCalled();

    const loopPop = dock.root.querySelector('[data-testid="loop-popover"]') as HTMLDivElement;
    loopPop.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(parentSpy).not.toHaveBeenCalled();
  });

  it("renders always-visible director-notes-toggle-btn before mobileStageToggle and stageEl, syncing label and aria-pressed", () => {
    const dispatch = vi.fn();
    const dock = new RehearseDockView({ dispatch });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "TogglePosture" });
    dock.render(session.snapshot());

    const toggle = dock.root.querySelector('[data-testid="director-notes-toggle-btn"]') as HTMLButtonElement;
    const mobileToggle = dock.root.querySelector('[data-testid="mobile-stage-toggle"]') as HTMLButtonElement;
    const desktopStage = dock.root.querySelector(".jiwa-rehearse-dock > .jiwa-stage-2d") as HTMLDivElement;
    expect(toggle.hidden).toBe(false);
    expect(toggle.classList.contains("jiwa-mobile-tap")).toBe(true);
    expect(toggle.textContent).toBe("Notes");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(toggle.compareDocumentPosition(mobileToggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle.compareDocumentPosition(desktopStage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    toggle.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleDirectorNotesInRehearse" });

    session.applyAction({
      type: "BootSucceeded",
      score: {
        ...makeSatbScore(),
        directorNotes: [
          { noteId: "dn_1", measureId: "m1", text: "One" },
          { noteId: "dn_2", measureId: "m1", text: "Two" },
        ],
      },
      history: HIST,
      diagnostics: [],
    });
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    session.applyAction({ type: "ToggleDirectorNotesInRehearse", visible: false });
    dock.render(session.snapshot());
    expect(toggle.textContent).toBe("Notes (2)");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
  });
});
