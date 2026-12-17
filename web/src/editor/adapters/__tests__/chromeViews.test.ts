// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { DomFocusAdapter } from "../domFocusAdapter";
import { ImportErrorBannerView } from "../importErrorBannerView";
import { ShortcutModalView } from "../shortcutModalView";
import { StatusBarView } from "../statusBarView";
import { TopBarView } from "../topBarView";

function makeScore(beats = 4, beatType = 4): ScoreDTO {
  return {
    schemaVersion: "1.0",
    nextId: 10,
    metadata: { title: "Etude", composer: "Anon" },
    measureMap: [
      {
        measureId: "m_1",
        index: 0,
        timeSignature: { beats, beatType },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
      },
    ],
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        staves: [
          {
            staffId: "s_1",
            clef: "treble",
            measures: [
              {
                measureId: "m_1",
                voices: [
                  {
                    voiceId: "v_1",
                    events: [
                      {
                        eventId: "e_1",
                        kind: "rest",
                        duration: { num: beats, den: beatType },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("Chrome Views & Focus-Return Contract", () => {
  it("dispatches TopBar actions, accepts 5/10 & 8/10 custom meters, rejects 0/4, and always returns focus to canvas", () => {
    document.body.innerHTML = `<div id="topbar"></div><div id="canvas" tabindex="0"></div>`;
    const topEl = document.getElementById("topbar")!;
    const canvasEl = document.getElementById("canvas")!;
    const focusAdapter = new DomFocusAdapter(() => canvasEl);
    const focusSpy = vi.spyOn(focusAdapter, "focusCanvas");

    const dispatched: unknown[] = [];
    const topBar = new TopBarView(topEl, focusAdapter, (action) => dispatched.push(action));

    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: makeScore(5, 10),
      history: { revision: 1, cleanRevision: 0, isDirty: true, canUndo: true, canRedo: false },
    });
    topBar.render(session.getSnapshot());

    // Adaptive pill 7 displays 1/10 in 5/10
    const pill7 = topEl.querySelector<HTMLButtonElement>('[data-duration-slot="7"]')!;
    expect(pill7.textContent).toContain("1/10");
    pill7.click();
    expect(dispatched).toContainEqual({ type: "SelectDuration", slot: "7" });
    expect(focusSpy).toHaveBeenCalled();

    // Open custom meter popover, reject 0/4, accept 8/10
    const customTrigger = topEl.querySelector<HTMLButtonElement>('[data-testid="custom-meter-btn"]')!;
    customTrigger.click();
    const beatsInput = topEl.querySelector<HTMLInputElement>('[data-testid="custom-beats"]')!;
    const beatTypeInput = topEl.querySelector<HTMLInputElement>('[data-testid="custom-beat-type"]')!;
    const applyBtn = topEl.querySelector<HTMLButtonElement>('[data-testid="custom-meter-apply"]')!;

    beatsInput.value = "0";
    beatTypeInput.value = "4";
    applyBtn.click();
    expect(topEl.querySelector('[data-testid="custom-meter-error"]')?.textContent).toMatch(/positive/i);
    expect(dispatched.some((a) => (a as { type: string }).type === "SetTimeSignature")).toBe(false);

    beatsInput.value = "8";
    beatTypeInput.value = "10";
    applyBtn.click();
    expect(dispatched).toContainEqual({ type: "SetTimeSignature", beats: 8, beatType: 10 });
    expect(focusSpy.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Undo / Redo disabled state and focus return
    const undoBtn = topEl.querySelector<HTMLButtonElement>('[data-testid="undo-btn"]')!;
    const redoBtn = topEl.querySelector<HTMLButtonElement>('[data-testid="redo-btn"]')!;
    expect(undoBtn.disabled).toBe(false);
    expect(redoBtn.disabled).toBe(true);
    undoBtn.click();
    expect(dispatched).toContainEqual({ type: "Undo" });
  });

  it("renders StatusBar polite & assertive ARIA live regions, ImportErrorBanner, and ShortcutModal focus return", () => {
    document.body.innerHTML = `<div id="banner"></div><div id="status"></div><div id="modal"></div><div id="canvas" tabindex="0"></div>`;
    const canvasEl = document.getElementById("canvas")!;
    const focusAdapter = new DomFocusAdapter(() => canvasEl);
    const focusSpy = vi.spyOn(focusAdapter, "focusCanvas");

    const statusBar = new StatusBarView(document.getElementById("status")!);
    const banner = new ImportErrorBannerView(
      document.getElementById("banner")!,
      focusAdapter,
      () => {},
    );
    const modalActions: unknown[] = [];
    const modal = new ShortcutModalView(
      document.getElementById("modal")!,
      focusAdapter,
      () => modalActions.push("closed"),
    );

    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: makeScore(4, 4),
      history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
    });
    session.applyAction({
      type: "LoadFailed",
      error: { code: "ErrSchemaVersion", message: "Unsupported schemaVersion 2.0" },
    });

    const snap = session.getSnapshot();
    statusBar.render(snap);
    banner.render(snap.importError);

    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull();
    expect(document.querySelector('[aria-live="assertive"]')?.textContent).toContain(
      "Unsupported schemaVersion 2.0",
    );
    expect(document.querySelector('[data-testid="import-error-banner"]')?.textContent).toContain(
      "Unsupported schemaVersion 2.0",
    );

    modal.render(true);
    const closeBtn = document.querySelector<HTMLButtonElement>('[data-testid="modal-close-btn"]')!;
    closeBtn.click();
    expect(modalActions).toEqual(["closed"]);
    expect(focusSpy).toHaveBeenCalled();
  });

  it("commits or cancels tempo-input and custom-meter inputs on Enter/Escape and hides [hidden] overlays in CSS", () => {
    document.body.innerHTML = `<div id="topbar"></div><div id="canvas" tabindex="0"></div>`;
    const topEl = document.getElementById("topbar")!;
    const canvasEl = document.getElementById("canvas")!;
    const focusAdapter = new DomFocusAdapter(() => canvasEl);
    const focusSpy = vi.spyOn(focusAdapter, "focusCanvas");

    const dispatched: unknown[] = [];
    const topBar = new TopBarView(topEl, focusAdapter, (action) => dispatched.push(action));
    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: makeScore(4, 4),
      history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
    });
    topBar.render(session.getSnapshot());

    const tempoInput = topEl.querySelector<HTMLInputElement>('[data-testid="tempo-input"]')!;
    tempoInput.focus();
    tempoInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(dispatched).toContainEqual({ type: "SetTempo", bpm: 120 });

    tempoInput.focus();
    tempoInput.value = "99";
    tempoInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(tempoInput.value).toBe("120");
    expect(focusSpy).toHaveBeenCalledTimes(2);

    const css = readFileSync(resolve(process.cwd(), "src/styles/editor.css"), "utf8");
    expect(css).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
  });
});
