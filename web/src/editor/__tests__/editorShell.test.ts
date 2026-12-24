// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { EditorShell } from "../adapters/editorShell";
import { FakeEngraver, FakeFiles, FakePlayback, FakeScoreCore, FakeUi } from "./fakes";

function createShell(opts: { initialHash?: string; initialPreset?: "satb-choir" } = {}) {
  const core = new FakeScoreCore();
  const engraver = new FakeEngraver();
  const playback = new FakePlayback();
  const files = new FakeFiles();
  const ui = new FakeUi();
  const shell = new EditorShell({
    coreLife: core,
    coreCmd: core,
    coreQuery: core,
    corePersist: core,
    coreInterop: core,
    engraver,
    pbCtrl: playback,
    pbPlan: playback,
    pbRehearse: playback,
    pbAudition: playback,
    pbObs: playback,
    files,
    ui,
    config: { initialHash: opts.initialHash, initialPreset: opts.initialPreset },
  });
  return { shell, core, engraver, playback, files, ui };
}

describe("EditorShell Integration (EUI-8)", () => {
  it("hydrates #s= into Read-Only Rehearse with Spotlight, blocks edits, and unlocks on ForkToArrange", async () => {
    const root = document.createElement("div");
    const { shell, core, engraver, playback, ui } = createShell({
      initialHash: "#s=1.abc&mode=rehearse&focus=a&loop=1-1&rate=0.8",
    });
    await shell.mount(root);
    shell.flushPendingRender();

    expect(shell.snapshot().posture).toBe("rehearse");
    expect(shell.snapshot().rehearsal.readOnlyHashLock).toBe(true);
    expect(root.querySelector(".jiwa-sheet")?.getAttribute("data-spotlight-staff")).toBe("2");

    // Spotlight click causes 0 Verovio re-renders
    const rendersBefore = engraver.renderCount;
    shell.dispatch({ type: "SetSpotlight", partId: "p_s" });
    expect(engraver.renderCount).toBe(rendersBefore);
    expect(root.querySelector(".jiwa-sheet")?.getAttribute("data-spotlight-staff")).toBe("1");

    // Edits blocked in Rehearse
    shell.dispatch({ type: "EnterPitch", step: "C" });
    expect(core.dispatched.length).toBe(0);

    // ForkToArrange unlocks
    shell.dispatch({ type: "ForkToArrange" });
    expect(shell.snapshot().posture).toBe("arrange");
    expect(ui.clearedHash).toBe(true);

    shell.dispose();
    expect(playback.stopCount).toBeGreaterThanOrEqual(1);
  });

  it("supports Hot Edit-While-Playing without stop(), rAF playhead with 0 WASM, and ErrPayloadTooLarge fallback", async () => {
    const root = document.createElement("div");
    const { shell, core, playback, files } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);

    shell.dispatch({ type: "PlayToggle" });
    expect(playback.unlocked).toBe(true);
    expect(shell.snapshot().transport).toBe("Playing");

    // rAF playhead tick
    playback.emitPlayhead({
      timeSec: 0.5,
      effectiveRateBps: 10000,
      activeMeasureId: "m1",
      activeEventIdsByStaff: { s_s: "e_s1" },
      progressInMeasure: 0.25,
      activeEventId: "e_s1",
      progressInEvent: 0.25,
    });
    expect(shell.getMetrics().wasmCallsInRaf).toBe(0);

    // Edit while Playing -> hotSwapPlan without stop()
    const stopsBefore = playback.stopCount;
    shell.dispatch({ type: "EnterPitch", step: "D" });
    expect(playback.hotSwapCount).toBe(1);
    expect(playback.stopCount).toBe(stopsBefore);

    // ErrPayloadTooLarge fallback downloads .jiwa.json
    core.encodeTooLarge = true;
    shell.dispatch({ type: "ShareRehearsalLink" });
    expect(files.downloaded[0]?.name).toBe("score.jiwa.json");

    // Frozen read-only telemetry
    expect(Object.isFrozen((window as unknown as { __jiwaMetrics: unknown }).__jiwaMetrics)).toBe(true);

    // SaveJson -> SaveSucceeded clears dirty dot
    shell.dispatch({ type: "SaveJsonRequested" });
    expect(shell.snapshot().history.isDirty).toBe(false);
    expect((root.querySelector(".jiwa-dirty-dot") as HTMLElement).hidden).toBe(true);

    // LoadDemo boots the full 8-bar Abide With Me SATB score
    shell.dispatch({ type: "LoadDemoRequested" });
    expect(shell.snapshot().score?.metadata.title).toBe("Abide With Me");
    expect(shell.snapshot().score?.measureMap).toHaveLength(8);
    expect(shell.snapshot().score?.parts).toHaveLength(4);
    const sopranoEvents = shell.snapshot().score?.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? [];
    expect(sopranoEvents.some((ev) => ev.kind === "note")).toBe(true);

    shell.dispose();
  });
});
