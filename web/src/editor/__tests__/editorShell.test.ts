// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { EditorShell } from "../adapters/editorShell";
import { FakeEngraver, FakePlayback, FakeScoreCore } from "./fakes";

describe("EditorShell Integration", () => {
  it("synchronously unlocks audio before await play, skips WASM during rAF playhead, pauses on visibilitychange, skips engrave on overflow, and disposes cleanly", async () => {
    document.body.innerHTML = `<div id="app"></div>`;
    const root = document.getElementById("app")!;
    const core = new FakeScoreCore();
    const engraver = new FakeEngraver();
    const playback = new FakePlayback();

    const shell = new EditorShell(root, {
      scoreCore: core,
      engraver,
      playback,
      config: { pageWidthPx: 920, scale: 40, overflowFlashMs: 600 },
    });
    await shell.boot();

    expect(engraver.renderCount).toBe(1);

    // Enter 3 quarter notes (beats 0, 1, 2)
    for (const key of ["c", "d", "e"]) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    }
    expect(engraver.renderCount).toBe(4);

    // Overflow attempt (1/2 note in 1/4 remaining) -> skips engraver.render(), announces assertive
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "5" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "f" }));
    expect(engraver.renderCount).toBe(4);
    expect(root.querySelector('[aria-live="assertive"]')?.textContent).toContain("Bar full");

    // Space -> synchronous unlock() BEFORE play(), and rAF playhead does 0 ScoreCore calls
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(playback.unlockOrder).toEqual(["unlock", "play"]);

    const callsBeforeRaf = core.callCount;
    playback.emitPlayhead({
      timeSec: 0.25,
      activeEventId: "e_15",
      activeMeasureId: "m_1",
      progressInEvent: 0.5,
    });
    expect(core.callCount).toBe(callsBeforeRaf);
    expect(window.__jiwaMetrics?.wasmCallsInRaf).toBe(0);

    // visibilitychange hidden -> Paused
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(root.querySelector('[data-testid="mode-badge"]')?.textContent).toBe("PAUSED");

    // dispose detaches window keydown listener cleanly
    const removeWindowSpy = vi.spyOn(window, "removeEventListener");
    shell.dispose();
    expect(removeWindowSpy).toHaveBeenCalledWith("keydown", expect.any(Function));
  });

  it("starts playback from mid-score NoteEntry, Navigate selection, Paused resume at exact pausedSec, GhostEnd (->0), and Shift+Space (->0)", async () => {
    document.body.innerHTML = `<div id="app"></div>`;
    const root = document.getElementById("app")!;
    const core = new FakeScoreCore();
    const engraver = new FakeEngraver();
    const playback = new FakePlayback();

    const shell = new EditorShell(root, {
      scoreCore: core,
      engraver,
      playback,
      config: { pageWidthPx: 920, scale: 40, overflowFlashMs: 600 },
    });
    await shell.boot();

    // Enter 2 quarter notes (beats 0..1/2); cursor is now at beat 2/4 (1.0s)
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "d" }));

    // 1. Space from mid-score NoteEntry -> starts at 1.0s
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(playback.playCalls).toEqual([1.0]);

    // 2. Pause returns exact 1.37s -> Space resumes at 1.37s (NOT 0)
    playback.nextPauseReturnSec = 1.37;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(playback.playCalls).toEqual([1.0, 1.37]);

    // 3. Escape -> Navigate to second note (e_17 at 0.5s) -> Space starts at 0.5s
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Home" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(playback.playCalls.at(-1)).toBeCloseTo(0.5, 5);

    // 4. Shift+Space from mid-score -> starts at 0
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", shiftKey: true }));
    expect(playback.playCalls.at(-1)).toBe(0);

    // 5. Fill final bar m_4 to GhostEndCursor -> Space starts at 0
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "End" }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "n" }));
    for (let i = 0; i < 4; i++) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "e" }));
    }
    expect(root.querySelector('[data-testid="position-readout"]')?.textContent).toContain("End (+)");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(playback.playCalls.at(-1)).toBe(0);

    shell.dispose();
  });
});
