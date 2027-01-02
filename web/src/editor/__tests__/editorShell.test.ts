// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { DemoLoaderPort } from "../adapters/demoLoader";
import { EditorShell } from "../adapters/editorShell";
import type { EditorPlaybackQualityMode, EditorPlaybackQualityPort } from "../adapters/timbrePanelView";
import { ImportFileRejectedError, MUSICXML_FILE_ACCEPT } from "../domain/importFilePolicy";
import {
  FakeAgentBridge,
  FakeBarReviewStore,
  FakeEngraver,
  FakeFiles,
  FakePlayback,
  FakeScoreCore,
  FakeStemExporter,
  FakeUi,
} from "./fakes";

const ODE_TO_JOY_JSON = readFileSync(
  resolve(__dirname, "../../../public/demos/ode-to-joy.jiwa.json"),
  "utf-8",
);

function createFakeDemoLoader(json = ODE_TO_JOY_JSON): DemoLoaderPort & { loadCalls: number } {
  let cached: string | null = null;
  const loader: DemoLoaderPort & { loadCalls: number } = {
    loadCalls: 0,
    peekCached: () => cached,
    load: async () => {
      loader.loadCalls += 1;
      cached = json;
      return json;
    },
  };
  return loader;
}

async function flushMicrotasks(turns = 4): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createShell(
  opts: {
    initialHash?: string;
    initialPreset?: "satb-choir";
    withStemExporter?: boolean;
    demoLoader?: DemoLoaderPort;
  } = {},
) {
  const core = new FakeScoreCore();
  const engraver = new FakeEngraver();
  const playback = new FakePlayback();
  const files = new FakeFiles();
  const ui = new FakeUi();
  const agentBridge = new FakeAgentBridge();
  const barReview = new FakeBarReviewStore();
  const stemExporter = opts.withStemExporter === false ? undefined : new FakeStemExporter();
  const demoLoader = opts.demoLoader ?? createFakeDemoLoader();
  const shell = new EditorShell({
    coreLife: core,
    coreCmd: core,
    coreQuery: core,
    corePersist: core,
    coreInterop: core,
    coreRulePacks: core,
    engraver,
    pbCtrl: playback,
    pbPlan: playback,
    pbRehearse: playback,
    pbAudition: playback,
    pbObs: playback,
    files,
    ui,
    agentBridge,
    barReview,
    stemExporter,
    demoLoader,
    config: { initialHash: opts.initialHash, initialPreset: opts.initialPreset },
  });
  return { shell, core, engraver, playback, files, ui, agentBridge, barReview, stemExporter, demoLoader };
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

    // LoadDemo boots the full 16-bar Ode to Joy SATB score asynchronously
    shell.dispatch({ type: "LoadDemoRequested" });
    await flushMicrotasks();
    expect(shell.snapshot().score?.metadata.title).toBe("Ode to Joy");
    expect(shell.snapshot().score?.measureMap).toHaveLength(16);
    expect(shell.snapshot().score?.parts).toHaveLength(4);
    const sopranoEvents = shell.snapshot().score?.parts[0]?.staves[0]?.measures[0]?.voices[0]?.events ?? [];
    expect(sopranoEvents.some((ev) => ev.kind === "note")).toBe(true);

    shell.dispose();
  });

  it("wires raw binary .mxl import to core and separates warning banner from error banner", async () => {
    const root = document.createElement("div");
    const { shell, core, files } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    const mxlBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]);
    core.importWarnings = [{ code: "WarnUnclosedSpan", measureNumber: 1, element: "dynamic", message: "Deferred dynamic" }];
    files.nextPick = { name: "mozart.mxl", size: mxlBytes.byteLength, bytes: mxlBytes };

    shell.dispatch({ type: "ImportMusicXmlRequested" });
    await Promise.resolve();
    await Promise.resolve();

    expect(files.lastPickAccept).toBe(MUSICXML_FILE_ACCEPT);
    expect(core.lastImportInput).toBeInstanceOf(Uint8Array);
    expect(Array.from(core.lastImportInput as Uint8Array)).toEqual([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]);

    const errBanner = root.querySelector('[data-testid="import-error-banner"]') as HTMLElement;
    const warnBanner = root.querySelector('[data-testid="import-warning-banner"]') as HTMLElement;
    expect(errBanner.hidden).toBe(true);
    expect(warnBanner.hidden).toBe(false);
    expect(warnBanner.textContent).toContain("Deferred dynamic");

    shell.dispose();
  });

  it("routes picker rejection, invalid UTF-8 JSON (FX-8.7), and engraver errors (FX-9.8) into errorBanner without score loss", async () => {
    const root = document.createElement("div");
    const { shell, engraver, files } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    const initialScore = shell.snapshot().score;

    // Picker rejection
    files.nextPickError = new ImportFileRejectedError({
      code: "ErrUnsupportedMusicXML",
      message: "Cannot import empty file.",
    });
    shell.dispatch({ type: "ImportMusicXmlRequested" });
    await Promise.resolve();
    await Promise.resolve();
    expect(shell.snapshot().errorBanner).toBe("Cannot import empty file.");
    expect(shell.snapshot().score).toBe(initialScore);

    // Invalid UTF-8 bytes in PickAndLoadJson (FX-8.7)
    files.nextPick = { name: "bad.jiwa.json", size: 2, bytes: new Uint8Array([0xff, 0xfe]) };
    shell.dispatch({ type: "OpenJsonRequested" });
    await Promise.resolve();
    await Promise.resolve();
    expect(shell.snapshot().errorBanner).toBeTruthy();
    expect(shell.snapshot().score).toBe(initialScore);

    // Engraver throw caught in executeRender (FX-9.8)
    engraver.throwOnRender = new Error("Verovio boom");
    shell.dispatch({ type: "SetLayoutMode", layoutMode: "paginated" });
    shell.flushPendingRender();
    const errBanner = root.querySelector('[data-testid="import-error-banner"]') as HTMLElement;
    expect(errBanner.hidden).toBe(false);
    expect(errBanner.textContent).toContain("Verovio boom");
    expect(shell.snapshot().score).toBe(initialScore);

    shell.dispose();
  });

  it("F-12A/C: forwards chord-entry and voice dispatch origins through EditorShell", async () => {
    const root = document.createElement("div");
    const { shell, core } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    shell.dispatch({ type: "ToggleSameStaffChordMode" });
    expect(shell.snapshot().chordInputMode).toBe(true);
    shell.dispatch({ type: "EnterPitch", step: "C" });
    expect(core.dispatched.some((c) => c.type === "AddChordTone")).toBe(true);

    shell.dispatch({ type: "AddVoice" });
    expect(core.dispatched.some((c) => c.type === "AddVoice")).toBe(true);

    shell.dispose();
  });

  it("F-12A/B: forwards expression commands through EditorShell to CommandDispatcherPort", async () => {
    const root = document.createElement("div");
    const { shell, core } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    shell.dispatch({ type: "ToggleArticulation", articulation: "staccato" });
    shell.dispatch({ type: "ToggleFermata" });
    shell.dispatch({ type: "ToggleOrnament", ornament: "trill" });

    expect(core.dispatched.some((c) => c.type === "ToggleArticulation")).toBe(true);
    expect(core.dispatched.some((c) => c.type === "SetFermata")).toBe(true);
    expect(core.dispatched.some((c) => c.type === "ToggleOrnament")).toBe(true);

    shell.dispose();
  });

  it("F-12A/F-12N3: forwards grace/tuplet commands through EditorShell with origin 'grace-tuplet'", async () => {
    const root = document.createElement("div");
    const { shell, core } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    shell.dispatch({ type: "InsertGraceNote", kind: "acciaccatura" });
    shell.dispatch({ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 });
    // Shift+N on non-grace rest politely rejects without dispatching
    shell.dispatch({ type: "ToggleGraceSlash" });

    expect(core.dispatched.some((c) => c.type === "InsertGraceNote")).toBe(true);
    expect(core.dispatched.some((c) => c.type === "ApplyTuplet")).toBe(true);
    expect(core.dispatched.some((c) => c.type === "ToggleGraceSlash")).toBe(false);

    shell.dispose();
  });

  it("F-12A/F-12N2: forwards repeat/volta/barline commands through EditorShell and ignores empty ClearVolta", async () => {
    const root = document.createElement("div");
    const { shell, core } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    // ClearVolta on measure with no volta is a polite no-op (zero dispatch)
    shell.dispatch({ type: "ClearVolta", wholeGroup: true });
    expect(core.dispatched.some((c) => c.type === "ClearVolta")).toBe(false);

    shell.dispatch({ type: "ToggleRepeat", side: "start" });
    shell.dispatch({ type: "ToggleRepeat", side: "end" });
    shell.dispatch({ type: "CycleVolta" });
    shell.dispatch({ type: "CycleBarline" });

    expect(core.dispatched.some((c) => c.type === "ToggleRepeat" && c.side === "start")).toBe(true);
    expect(core.dispatched.some((c) => c.type === "ToggleRepeat" && c.side === "end")).toBe(true);
    expect(core.dispatched.some((c) => c.type === "SetVolta")).toBe(true);
    expect(core.dispatched.some((c) => c.type === "SetBarline")).toBe(true);

    shell.dispose();
  });

  it("Wave 2 (RD4/AC-8): mounts share-sheet in .jiwa-app (M8.2) and updates share-last-link synchronously on clipboard rejection (M8.1)", async () => {
    const root = document.createElement("div");
    const { shell, files } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    expect(root.querySelector('[data-testid="share-sheet"]')).toBeNull();
    expect(root.querySelector('.jiwa-header [data-testid="share-sheet"]')).toBeNull();

    // Open Share Sheet via header trigger — lazy loads into .jiwa-app with active audio slot
    (root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    await shell.whenPanelsSettled();
    const sheet = root.querySelector('[data-testid="share-sheet"]') as HTMLElement;
    expect(sheet).not.toBeNull();
    expect(sheet.parentElement?.className).toBe("jiwa-app");
    expect(sheet.hidden).toBe(false);
    const audioSlot = sheet.querySelector('[data-testid="share-audio-slot"]') as HTMLElement;
    expect(audioSlot.hidden).toBe(false);
    expect(audioSlot.querySelector('[data-testid="export-stem-full"]')).not.toBeNull();
    expect(audioSlot.querySelector('[data-testid="export-stem-part-soprano"]')).not.toBeNull();
    expect(audioSlot.querySelector('[data-testid="export-stem-part-alto"]')).not.toBeNull();

    // Force clipboard rejection and verify synchronous readout with ?theme=indigo#s=
    vi.spyOn(files, "copyToClipboard").mockRejectedValueOnce(new Error("Clipboard denied"));
    (sheet.querySelector('[data-testid="share-copy-part-alto"]') as HTMLButtonElement).click();
    const lastLink = sheet.querySelector('[data-testid="share-last-link"]') as HTMLElement;
    expect(lastLink.hidden).toBe(false);
    expect(lastLink.dataset.url).toContain("?theme=indigo#s=1.abc");
    expect(lastLink.textContent).toBe(lastLink.dataset.url);

    // Wait a microtask to ensure no unhandled rejection
    await Promise.resolve();
    shell.dispose();
  });

  it("Wave 2 (RD4/M6.5): window Escape closes active popover while playing without stopping playback", async () => {
    const root = document.createElement("div");
    const { shell, playback } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    shell.dispatch({ type: "SetPosture", posture: "rehearse" });
    shell.dispatch({ type: "PlayToggle" });
    expect(shell.snapshot().transport).toBe("Playing");

    const stopsBefore = playback.stopCount;
    for (const popover of ["loop-stepper", "mobile-stage", "share-sheet"] as const) {
      shell.dispatch({ type: "ToggleActivePopover", popover });
      expect(shell.snapshot().activePopover).toBe(popover);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      expect(shell.snapshot().activePopover).toBe("none");
      expect(shell.snapshot().transport).toBe("Playing");
      expect(playback.stopCount).toBe(stopsBefore);
    }

    shell.dispose();
  });

  it("Wave 2 (SE3/FX-05a–c): lazily compiles on stem export without loadPlan, then loads once on Play, and invalidates on edits/load/timbre/hash", async () => {
    const root = document.createElement("div");
    const { shell, core, playback, files, stemExporter } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    expect(core.compileCount).toBe(0);
    expect(playback.loadPlanCount).toBe(0);

    (root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    await shell.whenPanelsSettled();
    (root.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement).click();

    // Lazy compile ran once without triggering loadPlan/sample prefetch (FX-05a, M5.1)
    expect(core.compileCount).toBe(1);
    expect(playback.loadPlanCount).toBe(0);
    expect(stemExporter!.requests).toHaveLength(1);
    expect(files.downloaded[0]).toMatchObject({
      name: "abide-with-me-full.wav",
      mimeType: "audio/wav",
    });
    expect(files.downloaded[0]?.content).toBeInstanceOf(Uint8Array);
    expect((root.querySelector('[data-testid="stem-export-status"]') as HTMLElement).textContent).toBe(
      "Downloaded abide-with-me-full.wav",
    );

    // Pressing Play after export loads cached plan once without recompiling (FX-05b, M5.2)
    shell.dispatch({ type: "PlayToggle" });
    expect(core.compileCount).toBe(1);
    expect(playback.loadPlanCount).toBe(1);
    shell.dispatch({ type: "PlayToggle" });

    // Edit invalidates cachedPlan, planLoadedInPlayback, and stemStatusText (FX-05c, M5.3)
    shell.dispatch({ type: "EnterPitch", step: "C" });
    expect((root.querySelector('[data-testid="stem-export-status"]') as HTMLElement).textContent).toBe("");
    (root.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement).click();
    expect(core.compileCount).toBe(2);
    expect(playback.loadPlanCount).toBe(1);
    shell.dispatch({ type: "PlayToggle" });
    expect(playback.loadPlanCount).toBe(2);

    // Preset / LoadDemo / HydrateRehearsalLink reset cached plan & status
    shell.dispatch({ type: "LoadDemoRequested" });
    await flushMicrotasks();
    if ((root.querySelector('[data-testid="share-sheet"]') as HTMLElement).hidden) {
      (root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    }
    expect((root.querySelector('[data-testid="stem-export-status"]') as HTMLElement).textContent).toBe("");
    (root.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement).click();
    expect(core.compileCount).toBe(3);

    shell.dispatch({ type: "BootWithHash", hash: "#s=1.abc&mode=rehearse&focus=a" });
    (root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    expect((root.querySelector('[data-testid="stem-export-status"]') as HTMLElement).textContent).toBe("");
    (root.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement).click();
    expect(core.compileCount).toBe(4);

    shell.dispose();
  });

  it("Wave 2 (SE3/FX-06b–f): enforces empty mutes for Full/Solo, blocks concurrent renders, recovers in finally with zero console.error, and hides slot when omitted", async () => {
    const root = document.createElement("div");
    const { shell, files, stemExporter } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    // Mute Alto in Arrange before exporting Full Mix (M6.1)
    shell.dispatch({ type: "ToggleArrangeStaffMute", partId: "p_a" });
    expect(shell.snapshot().rehearsal.mixState.mutedPartIds).toContain("p_a");

    (root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    await shell.whenPanelsSettled();
    const sheet = root.querySelector('[data-testid="share-sheet"]') as HTMLElement;
    const audioSlot = sheet.querySelector('[data-testid="share-audio-slot"]') as HTMLElement;
    const fullBtn = sheet.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement;
    const sopBtn = sheet.querySelector('[data-testid="export-stem-part-soprano"]') as HTMLButtonElement;

    // Trigger re-entrant click while rendering to verify single-flight guard & aria-busy="true" (M6.3)
    let sawAriaBusyDuringRender = "";
    stemExporter!.onRender = () => {
      sawAriaBusyDuringRender = audioSlot.getAttribute("aria-busy") ?? "";
      fullBtn.click(); // ignored while stemBusyTarget !== null
    };
    fullBtn.click();
    stemExporter!.onRender = null;

    expect(sawAriaBusyDuringRender).toBe("true");
    expect(audioSlot.getAttribute("aria-busy")).toBe("false");
    expect(fullBtn.disabled).toBe(false);
    expect(sheet.hidden).toBe(false);
    expect(stemExporter!.requests).toHaveLength(1);
    expect(stemExporter!.requests[0]?.mix).toEqual({
      mode: "full",
      focusedPartId: null,
      mutedPartIds: [],
    });

    // Per-part export uses hard-solo with empty mutes & keeps sheet open (FX-06c)
    sopBtn.click();
    expect(sheet.hidden).toBe(false);
    expect(stemExporter!.requests).toHaveLength(2);
    expect(stemExporter!.requests[1]?.mix).toEqual({
      mode: "hard-solo",
      focusedPartId: "p_s",
      mutedPartIds: [],
    });
    expect(files.downloaded[1]?.name).toBe("abide-with-me-soprano.wav");

    // Exporter throw surfaces error in stem-export-status, clears busy in finally, emits 0 console.error (FX-06f, M6.4)
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    stemExporter!.throwError = new Error("Synth boom");
    fullBtn.click();
    expect(errSpy).not.toHaveBeenCalled();
    expect(audioSlot.getAttribute("aria-busy")).toBe("false");
    expect(fullBtn.disabled).toBe(false);
    expect((sheet.querySelector('[data-testid="stem-export-status"]') as HTMLElement).textContent).toContain(
      "Synth boom",
    );
    errSpy.mockRestore();
    shell.dispose();

    // Omitting stemExporter hides share-audio-slot with 0 buttons (FX-06a)
    const bareRoot = document.createElement("div");
    const bare = createShell({ initialPreset: "satb-choir", withStemExporter: false });
    await bare.shell.mount(bareRoot);
    (bareRoot.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    await bare.shell.whenPanelsSettled();
    const hiddenSlot = bareRoot.querySelector('[data-testid="share-audio-slot"]') as HTMLElement;
    expect(hiddenSlot.hidden).toBe(true);
    expect(hiddenSlot.querySelectorAll("button")).toHaveLength(0);
    bare.shell.dispose();
  });

  it("F-AC8-HYDRATE..JUMP: hydrates rule packs, switches without re-engraving, fails closed on invalid JSON, and jumps to diagnostics", async () => {
    const root = document.createElement("div");
    const { shell, core, engraver, ui } = createShell({ initialPreset: "satb-choir" });
    const focusSpy = vi.spyOn(ui, "focusCanvas");

    core.diagnosticsByPack = {
      strings: [
        {
          id: "d_str",
          code: "TESSITURA_LOW",
          severity: "warning",
          message: "Low for violin",
          eventIds: ["e_s1"],
          partIds: ["p_s"],
          measureId: "m1",
          rulePackId: "strings",
        },
      ],
      none: [],
    };

    await shell.mount(root);
    shell.flushPendingRender();

    // F-AC8-HYDRATE
    expect(core.listRulePacksCallCount).toBe(1);
    expect(shell.snapshot().availableRulePacks.map((p) => p.id)).toEqual([
      "choral",
      "strings",
      "keyboard",
      "none",
    ]);
    expect(shell.snapshot().activeRulePack.id).toBe("choral");

    // F-AC8-SWITCH: 0 additional engraver renders
    const rendersBefore = engraver.renderCount;
    shell.dispatch({ type: "SelectRulePack", packId: "strings" });
    shell.flushPendingRender();
    expect(shell.snapshot().activeRulePack.id).toBe("strings");
    expect(shell.snapshot().diagnostics).toHaveLength(1);
    expect(engraver.renderCount).toBe(rendersBefore);

    // F-AC8-JUMP: clicking linter-item selects event & focuses canvas
    const itemBtn = root.querySelector('[data-testid="linter-item"]') as HTMLButtonElement;
    expect(itemBtn).not.toBeNull();
    focusSpy.mockClear();
    itemBtn.click();
    expect(shell.snapshot().selection?.primaryEventId).toBe("e_s1");
    const selectedItemBtn = root.querySelector('[data-testid="linter-item"]') as HTMLButtonElement;
    expect(selectedItemBtn.classList.contains("is-selected")).toBe(true);
    expect(focusSpy).toHaveBeenCalled();

    // Switch to none clears diagnostics with 0 re-renders
    shell.dispatch({ type: "SelectRulePack", packId: "none" });
    expect(shell.snapshot().activeRulePack.id).toBe("none");
    expect(shell.snapshot().diagnostics).toHaveLength(0);
    expect(engraver.renderCount).toBe(rendersBefore);

    // F-AC8-FAIL: invalid custom JSON preserves draft, keeps drawer open, and leaves active pack unchanged
    shell.dispatch({ type: "OpenCustomRulePackDrawer" });
    shell.dispatch({ type: "ApplyCustomRulePackJson", draft: '{"id":"","ranges":{}}' });
    expect(shell.snapshot().activeRulePack.id).toBe("none");
    expect(shell.snapshot().rulePackCustomOpen).toBe(true);
    expect(shell.snapshot().rulePackCustomDraft).toBe('{"id":"","ranges":{}}');
    expect(shell.snapshot().rulePackError).toContain("rule pack id length");
    const errEl = root.querySelector('[data-testid="rule-pack-error"]') as HTMLElement;
    expect(errEl.hidden).toBe(false);

    shell.dispose();
  });

  it("isolates AgentModal shortcuts, validates BYOK endpoint safely, wires MCP copy, and restores canvas on Escape", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const { shell, core, playback, ui, files, agentBridge } = createShell({ initialPreset: "satb-choir" });
    const focusSpy = vi.spyOn(ui, "focusCanvas");
    await shell.mount(root);
    shell.flushPendingRender();

    (root.querySelector('[data-testid="agent-bridge-btn"]') as HTMLButtonElement).click();
    await shell.whenPanelsSettled();
    expect(shell.snapshot().focusScope).toBe("AgentModal");

    const instructionInput = root.querySelector('[data-testid="agent-instruction-input"]') as HTMLInputElement;
    for (const key of ["a", "g", " ", "\\", "z"]) {
      instructionInput.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: key === "z", bubbles: true, cancelable: true }));
    }
    expect(core.dispatched).toHaveLength(0);
    expect(playback.state).toBe("stopped");
    expect(shell.snapshot().posture).toBe("arrange");

    // Insecure remote BYOK endpoint fails closed with zero score mutations and zero bridge calls
    const endpointInput = root.querySelector('[data-testid="agent-byok-endpoint"]') as HTMLInputElement;
    endpointInput.value = "http://remote.example/v1";
    endpointInput.dispatchEvent(new Event("input", { bubbles: true }));
    (root.querySelector('[data-testid="agent-byok-send-btn"]') as HTMLButtonElement).click();
    expect(core.dispatched).toHaveLength(0);
    expect(agentBridge.byokCalls).toHaveLength(0);
    const errBox = root.querySelector('[data-testid="agent-validation-error"]') as HTMLElement;
    expect(errBox.hidden).toBe(false);
    expect(errBox.getAttribute("role")).toBe("alert");

    // MCP onboarding copy wiring copies install command and absorbs clipboard rejection safely
    (root.querySelector('[data-testid="agent-tab-mcp"]') as HTMLButtonElement).click();
    (root.querySelector('[data-testid="agent-mcp-copy-install-btn"]') as HTMLButtonElement).click();
    expect(files.copied.some((text) => text.includes("install-jiwa-cli.sh"))).toBe(true);
    vi.spyOn(files, "copyToClipboard").mockRejectedValueOnce(new Error("Clipboard denied"));
    (root.querySelector('[data-testid="agent-mcp-copy-install-btn"]') as HTMLButtonElement).click();
    await Promise.resolve();

    // Escape closes modal and restores canvas focus
    focusSpy.mockClear();
    instructionInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(shell.snapshot().focusScope).toBe("Canvas");
    expect(shell.snapshot().agentModalOpen).toBe(false);
    expect(focusSpy).toHaveBeenCalled();

    shell.dispose();
    root.remove();
  });

  it("supports Command[] ghost-diff A/B audition (loadPlan + hotSwapPlan), BatchCommand Accept, and full-score rollback", async () => {
    const root = document.createElement("div");
    const { shell, core, playback, agentBridge } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    // Open modal & submit valid Command[] proposal
    shell.dispatch({ type: "OpenAgentBridge" });
    await shell.whenPanelsSettled();
    shell.dispatch({ type: "SubmitAgentReply", rawText: '[{"type":"SetTempo","bpm":112}]' });
    expect(shell.snapshot().ghostDiff).not.toBeNull();
    expect(agentBridge.validateCalls).toHaveLength(1);

    // Toggle audition from stopped -> unlocks, compiles proposed plan, calls loadPlan + play(clamped)
    const auditionBtn = root.querySelector('[data-testid="ghost-diff-audition-btn"]') as HTMLButtonElement;
    auditionBtn.click();
    expect(playback.unlocked).toBe(true);
    expect(agentBridge.compileCalls).toBe(1);
    expect(playback.loadPlanCount).toBe(1);
    expect(playback.lastLoadedPlan?.scoreRevision).toBe(99);
    expect(shell.snapshot().ghostDiff?.auditionTrack).toBe("proposed");

    // Live toggle while playing calls hotSwapPlan back to original
    (root.querySelector('[data-testid="ghost-diff-audition-btn"]') as HTMLButtonElement).click();
    expect(playback.hotSwapCount).toBeGreaterThanOrEqual(1);
    expect(shell.snapshot().ghostDiff?.auditionTrack).toBe("original");

    // Accept dispatches 1 atomic BatchCommand
    (root.querySelector('[data-testid="ghost-diff-accept-btn"]') as HTMLButtonElement).click();
    expect(shell.snapshot().ghostDiff).toBeNull();
    expect(core.dispatched).toHaveLength(1);
    expect(core.dispatched[0]?.type).toBe("BatchCommand");

    // Full-score proposal commits via ghost-accept
    const fullScore = core.getScore();
    shell.dispatch({ type: "OpenAgentBridge" });
    shell.dispatch({ type: "SubmitAgentReply", rawText: JSON.stringify(fullScore) });
    expect(shell.snapshot().ghostDiff?.replacesUndoHistoryHint).toBe(true);
    (root.querySelector('[data-testid="ghost-diff-accept-btn"]') as HTMLButtonElement).click();
    expect(shell.snapshot().ghostFullScoreRollback?.phase).toBe("applied");

    shell.dispose();
  });

  it("enforces strict 0-node Rehearse airgap across agent modal, ghost-diff, audition, and bar-review badges", async () => {
    const root = document.createElement("div");
    const { shell, playback, barReview } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    barReview.setReviews([{ measureId: "m1", severity: "error", message: "Check bar 1" }]);
    shell.dispatch({ type: "SelectBarReviewMeasure", measureId: "m1" });
    expect(root.querySelectorAll('[data-testid="bar-review-badge"]')).toHaveLength(1);

    shell.dispatch({ type: "OpenAgentBridge" });
    shell.dispatch({ type: "SubmitAgentReply", rawText: '[{"type":"SetTempo","bpm":120}]' });
    shell.dispatch({ type: "ToggleGhostAudition" });
    expect(shell.snapshot().ghostDiff?.auditionTrack).toBe("proposed");

    const stopsBefore = playback.stopCount;
    shell.dispatch({ type: "SetPosture", posture: "rehearse" });
    expect(playback.stopCount).toBeGreaterThan(stopsBefore);
    expect(shell.snapshot().ghostDiff).toBeNull();
    expect(shell.snapshot().agentModalOpen).toBe(false);
    expect((root.querySelector('[data-testid="agent-bridge-btn"]') as HTMLElement).hidden).toBe(true);
    expect((root.querySelector('[data-testid="ghost-diff-bar"]') as HTMLElement).hidden).toBe(true);
    expect(root.querySelector('[data-testid="ghost-diff-bar"]')?.children.length).toBe(0);
    expect(root.querySelectorAll('[data-testid="bar-review-badge"]')).toHaveLength(0);
    expect((root.querySelector('[data-testid="bar-review-popover"]') as HTMLElement).hidden).toBe(true);

    shell.dispose();
  });

  it("PR #98 P0: reloads Original plan when playing in Rehearse after Audition Proposed teardown", async () => {
    const root = document.createElement("div");
    const { shell, playback } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    // 1. Play Original in Arrange -> planLoadedInPlayback = true
    shell.dispatch({ type: "PlayToggle" });
    expect(playback.loadPlanCount).toBe(1);
    expect(playback.lastLoadedPlan?.scoreRevision).not.toBe(99);

    // 2. Stop playback
    shell.dispatch({ type: "StopRequested" });
    expect(playback.state).toBe("stopped");

    // 3. Submit proposal and audition Proposed (loads rev 99)
    shell.dispatch({ type: "OpenAgentBridge" });
    shell.dispatch({ type: "SubmitAgentReply", rawText: '[{"type":"SetTempo","bpm":112}]' });
    shell.dispatch({ type: "ToggleGhostAudition" });
    expect(playback.lastLoadedPlan?.scoreRevision).toBe(99);

    // 4. Switch to Rehearse -> teardown must clear planLoadedInPlayback
    shell.dispatch({ type: "SetPosture", posture: "rehearse" });
    const loadsBeforeRehearsePlay = playback.loadPlanCount;

    // 5. Press Play in Rehearse -> MUST reload Original plan, NOT leaked Proposed plan
    shell.dispatch({ type: "PlayToggle" });
    expect(playback.loadPlanCount).toBe(loadsBeforeRehearsePlay + 1);
    expect(playback.lastLoadedPlan?.scoreRevision).not.toBe(99);

    shell.dispose();
  });

  it("PR #98 P1: keeps auditionTrack 'original' and playback stopped when compileProposedPlayback fails", async () => {
    const root = document.createElement("div");
    const { shell, playback, agentBridge } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    agentBridge.compilePlaybackResult = {
      ok: false,
      error: { stage: "bridge", code: "ErrCompile", message: "Compile failed", copyableText: "[bridge:ErrCompile] Compile failed" },
    };

    shell.dispatch({ type: "OpenAgentBridge" });
    shell.dispatch({ type: "SubmitAgentReply", rawText: '[{"type":"SetTempo","bpm":112}]' });
    expect(playback.state).toBe("stopped");

    shell.dispatch({ type: "ToggleGhostAudition" });
    expect(shell.snapshot().ghostDiff?.auditionTrack).toBe("original");
    expect(playback.state).toBe("stopped");
    expect(playback.loadPlanCount).toBe(0);

    shell.dispose();
  });

  it("PR #98 P1: preserves ghost-diff-audition-btn and bar-review-badge DOM identity across PlayheadTick and PointerHoverEvent", async () => {
    const root = document.createElement("div");
    const { shell, barReview } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    barReview.setReviews([{ measureId: "m1", severity: "warning", message: "Check tenor entry" }]);
    shell.dispatch({ type: "OpenAgentBridge" });
    shell.dispatch({ type: "SubmitAgentReply", rawText: '[{"type":"SetTempo","bpm":112}]' });

    const auditionBtnBefore = root.querySelector('[data-testid="ghost-diff-audition-btn"]');
    const badgeBefore = root.querySelector('[data-testid="bar-review-badge"]');
    expect(auditionBtnBefore).not.toBeNull();
    expect(badgeBefore).not.toBeNull();

    shell.dispatch({
      type: "PlayheadTick",
      frame: {
        timeSec: 0.5,
        effectiveRateBps: 10000,
        activeMeasureId: "m1",
        activeEventIdsByStaff: { s_s: "e_s1" },
        progressInMeasure: 0.2,
        activeEventId: "e_s1",
        progressInEvent: 0.2,
      },
    });
    shell.dispatch({ type: "PointerHoverEvent", eventId: "e_s1" });

    expect(root.querySelector('[data-testid="ghost-diff-audition-btn"]')).toBe(auditionBtnBefore);
    expect(root.querySelector('[data-testid="bar-review-badge"]')).toBe(badgeBefore);

    shell.dispose();
  });

  it("Wave 2: mounts 4-zone Arrange shell, docks Timbre inside Right Inspector, and enforces Rehearse airgap with ac27 floating Timbre", async () => {
    const root = document.createElement("div");
    const { shell } = createShell({ initialPreset: "satb-choir" });
    await shell.mount(root);
    shell.flushPendingRender();

    const main = root.querySelector("main.jiwa-main") as HTMLElement;
    const app = root.querySelector(".jiwa-app") as HTMLElement;
    expect(Array.from(main.children).map((el) => el.getAttribute("data-testid") ?? el.className)).toEqual([
      "arrange-left-dock",
      "jiwa-workspace",
      "arrange-right-inspector",
    ]);

    const leftDock = root.querySelector('[data-testid="arrange-left-dock"]') as HTMLElement;
    const inspector = root.querySelector('[data-testid="arrange-right-inspector"]') as HTMLElement;
    const linterRail = root.querySelector(".jiwa-linter-rail") as HTMLElement;

    // Arrange default: left dock & inspector visible, Timbre remains deferred until opened
    expect(leftDock.hidden).toBe(false);
    expect(inspector.hidden).toBe(false);
    expect(root.querySelector('[data-testid="timbre-panel"]')).toBeNull();

    // Header timbre-trigger lazy-loads Timbre and docks it inside Sound & Timbre in-flow
    (root.querySelector('[data-testid="timbre-trigger"]') as HTMLButtonElement).click();
    await shell.whenPanelsSettled();
    const timbrePanel = root.querySelector('[data-testid="timbre-panel"]') as HTMLElement;
    expect(timbrePanel).not.toBeNull();
    expect(inspector.contains(timbrePanel)).toBe(true);
    expect(inspector.querySelector('[data-testid="inspector-tab-sound"]')?.getAttribute("aria-selected")).toBe("true");
    expect(timbrePanel.hidden).toBe(false);
    expect(timbrePanel.classList.contains("jiwa-timbre-panel--docked")).toBe(true);

    // Rehearse with Timbre still open (ac27): left dock empty, linter attached & empty, Timbre floats in .jiwa-app
    shell.dispatch({ type: "SetPosture", posture: "rehearse" });
    expect(leftDock.hidden).toBe(true);
    expect(leftDock.children.length).toBe(0);
    expect(inspector.hidden).toBe(true);
    expect(inspector.contains(linterRail)).toBe(true);
    expect(linterRail.hidden).toBe(true);
    expect(linterRail.children.length).toBe(0);
    expect(timbrePanel.parentElement).toBe(app);
    expect(timbrePanel.classList.contains("jiwa-timbre-panel--docked")).toBe(false);
    expect(timbrePanel.hidden).toBe(false);

    // Closing Timbre in Rehearse hides it cleanly inside .jiwa-app
    shell.dispatch({ type: "CloseTimbrePanel" });
    expect(timbrePanel.hidden).toBe(true);

    shell.dispose();
  });

  it("NPU-02: syncs initial pbQuality mode, forwards UI changes, reacts to external updates, and unsubscribes on dispose", async () => {
    let mode: EditorPlaybackQualityMode = "studio-samples";
    const listeners = new Set<(m: EditorPlaybackQualityMode) => void>();
    const unsubSpy = vi.fn();
    const setQualityMode = vi.fn((next: EditorPlaybackQualityMode) => {
      mode = next;
      for (const cb of listeners) cb(mode);
    });
    const pbQuality: EditorPlaybackQualityPort = {
      getQualityMode: () => mode,
      setQualityMode,
      onQualityModeChange: (cb) => {
        listeners.add(cb);
        return () => {
          listeners.delete(cb);
          unsubSpy();
        };
      },
    };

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
      pbQuality,
      files,
      ui,
      config: { initialPreset: "satb-choir" },
    });

    const root = document.createElement("div");
    await shell.mount(root);
    shell.flushPendingRender();

    expect(root.querySelector('[data-testid="playback-quality-select"]')).toBeNull();
    shell.dispatch({ type: "ToggleTimbrePanel", open: true });
    await shell.whenPanelsSettled();

    const select = root.querySelector('[data-testid="playback-quality-select"]') as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.value).toBe("studio-samples");

    // UI change -> pbQuality.setQualityMode
    select.value = "fast-offline";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(setQualityMode).toHaveBeenCalledWith("fast-offline");
    expect(mode).toBe("fast-offline");

    // External notification -> DOM sync
    mode = "studio-samples";
    for (const cb of listeners) cb("studio-samples");
    expect(select.value).toBe("studio-samples");

    // Dispose cleans up listener
    shell.dispose();
    expect(unsubSpy).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });

  it("SH-05 (AC-1): lands immediately on Studio Home with hidden .jiwa-sheet while warming engines and demo in parallel", async () => {
    const root = document.createElement("div");
    const coreInit = createDeferred<void>();
    const engraverInit = createDeferred<void>();
    const demoFetch = createDeferred<string>();
    const loadSpy = vi.fn(() => demoFetch.promise);
    const demoLoader: DemoLoaderPort = { load: loadSpy, peekCached: () => null };

    const { shell, core, engraver } = createShell({ demoLoader });
    vi.spyOn(core, "init").mockImplementation(() => coreInit.promise);
    vi.spyOn(engraver, "init").mockImplementation(() => engraverInit.promise);

    await shell.mount(root);

    // Studio Home is rendered immediately with .jiwa-sheet hidden before init resolves
    expect(shell.snapshot().substate).toBe("EmptyPresetPicker");
    expect(shell.snapshot().score).toBeNull();
    expect(shell.snapshot().errorBanner).toBeNull();
    expect(loadSpy).toHaveBeenCalledTimes(1);
    const studioHome = root.querySelector('[data-testid="studio-home"]') as HTMLElement;
    const sheet = root.querySelector(".jiwa-sheet") as HTMLElement;
    expect(studioHome.hidden).toBe(false);
    expect(sheet.hidden).toBe(true);

    coreInit.resolve();
    engraverInit.resolve();
    demoFetch.resolve(ODE_TO_JOY_JSON);
    await flushMicrotasks();

    // Still on Studio Home until the user explicitly opens Demo
    expect(shell.snapshot().substate).toBe("EmptyPresetPicker");
    expect(shell.snapshot().score).toBeNull();
    expect(sheet.hidden).toBe(true);

    // Clicking Open Demo reveals .jiwa-sheet and loads Ode to Joy
    (root.querySelector('[data-testid="hero-open-score-btn"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(shell.snapshot().score?.metadata.title).toBe("Ode to Joy"));
    shell.flushPendingRender();
    expect(studioHome.hidden).toBe(true);
    expect(sheet.hidden).toBe(false);
    expect(shell.snapshot().score?.measureMap).toHaveLength(16);
    expect(shell.snapshot().score?.parts).toHaveLength(4);

    shell.dispose();
  });

  it("ODJ-05 (AC-5): skips demo fetch on #s= hash, ?preset= query, and lets #s= win over ?preset=", async () => {
    for (const opts of [
      { initialHash: "#s=1.abc&mode=rehearse&focus=a" },
      { initialPreset: "satb-choir" as const },
      { initialHash: "#s=1.abc&mode=rehearse&focus=a", initialPreset: "satb-choir" as const },
    ]) {
      const root = document.createElement("div");
      const loadSpy = vi.fn(async () => ODE_TO_JOY_JSON);
      const { shell } = createShell({ ...opts, demoLoader: { load: loadSpy, peekCached: () => null } });
      await shell.mount(root);
      expect(loadSpy).toHaveBeenCalledTimes(0);
      if (opts.initialHash) {
        expect(shell.snapshot().posture).toBe("rehearse");
        expect(shell.snapshot().rehearsal.readOnlyHashLock).toBe(true);
      } else {
        expect(shell.snapshot().posture).toBe("arrange");
      }
      shell.dispose();
    }
  });

  it("SH-05 (AC-1): stays on Studio Home with zero errorBanner or unhandledRejection when background warmup or demo fetch fails", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (e: PromiseRejectionEvent) => unhandled.push(e.reason);
    window.addEventListener("unhandledrejection", onUnhandled);
    try {
      const offlineRoot = document.createElement("div");
      const offlineLoader: DemoLoaderPort = {
        load: vi.fn().mockRejectedValue(new Error("offline")),
        peekCached: () => null,
      };
      const offline = createShell({ demoLoader: offlineLoader });
      vi.spyOn(offline.core, "init").mockRejectedValueOnce(new Error("wasm offline"));
      await offline.shell.mount(offlineRoot);
      await flushMicrotasks();
      expect(offline.shell.snapshot().substate).toBe("EmptyPresetPicker");
      expect(offline.shell.snapshot().errorBanner).toBeNull();
      expect((offlineRoot.querySelector('[data-testid="studio-home"]') as HTMLElement).hidden).toBe(false);
      expect((offlineRoot.querySelector(".jiwa-sheet") as HTMLElement).hidden).toBe(true);
      expect(unhandled).toHaveLength(0);
      offline.shell.dispose();
    } finally {
      window.removeEventListener("unhandledrejection", onUnhandled);
    }
  });

  it("SH-06 (AC-1/2/3/5/6): handles cold-click warmup fence, return-to-home dirty guard, malformed #s= error, and score-optional MCP", async () => {
    // 1. Cold-click on SelectPreset while coreLife.init() is deferred awaits warmup cleanly
    const coldRoot = document.createElement("div");
    const coreInit = createDeferred<void>();
    const cold = createShell({ demoLoader: { load: vi.fn(async () => ODE_TO_JOY_JSON), peekCached: () => null } });
    vi.spyOn(cold.core, "init").mockImplementation(() => coreInit.promise);
    await cold.shell.mount(coldRoot);
    cold.shell.dispatch({ type: "SelectPreset", preset: "satb-choir" });
    expect(cold.shell.snapshot().score).toBeNull();
    coreInit.resolve();
    await vi.waitFor(() => expect(cold.shell.snapshot().score).not.toBeNull());

    // 2. Return-to-Home dirty guard: cancel preserves score, confirm clears sheet & returns to Studio Home
    cold.shell.dispatch({ type: "EnterPitch", step: "C" });
    expect(cold.shell.snapshot().history.isDirty).toBe(true);
    const confirmSpy = vi.spyOn(cold.ui, "confirmDiscardUnsaved").mockReturnValueOnce(false);
    cold.shell.dispatch({ type: "ReturnToStudioHomeRequested" });
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(cold.shell.snapshot().score).not.toBeNull();
    expect((coldRoot.querySelector(".jiwa-sheet") as HTMLElement).hidden).toBe(false);

    confirmSpy.mockReturnValueOnce(true);
    cold.shell.dispatch({ type: "ReturnToStudioHomeRequested" });
    expect(cold.shell.snapshot().score).toBeNull();
    expect(cold.shell.snapshot().substate).toBe("EmptyPresetPicker");
    expect((coldRoot.querySelector(".jiwa-sheet") as HTMLElement).hidden).toBe(true);
    expect((coldRoot.querySelector('[data-testid="studio-home"]') as HTMLElement).hidden).toBe(false);

    // 3. Score-optional MCP opens from Studio Home while Rehearse airgap blocks it
    cold.shell.dispatch({ type: "OpenAgentBridge", initialTab: "mcp" });
    expect(cold.shell.snapshot().agentModalOpen).toBe(true);
    expect(cold.shell.snapshot().agentModalTab).toBe("mcp");
    cold.shell.dispose();

    // 4. Malformed #s= preserves errorBanner after BootFailed + BootToEmpty
    const badRoot = document.createElement("div");
    const bad = createShell({ initialHash: "#s=1.bad" });
    vi.spyOn(bad.core, "decodeRehearsalLink").mockReturnValueOnce({
      ok: false,
      error: { code: "ErrInvalidScore", message: "Corrupt share hash" },
    });
    await bad.shell.mount(badRoot);
    expect(bad.shell.snapshot().substate).toBe("EmptyPresetPicker");
    expect(bad.shell.snapshot().errorBanner).toBe("Corrupt share hash");
    bad.shell.dispose();
  });

  it("ODJ-05 (AC-6): cancels post-dispose bare / boot continuation when disposed mid-fetch", async () => {
    const root = document.createElement("div");
    const demoFetch = createDeferred<string>();
    const { shell, core } = createShell({
      demoLoader: { load: () => demoFetch.promise, peekCached: () => null },
    });
    const loadJsonSpy = vi.spyOn(core, "loadJson");

    const mountPromise = shell.mount(root);
    await flushMicrotasks();
    shell.dispose();

    demoFetch.resolve(ODE_TO_JOY_JSON);
    await mountPromise;
    expect(loadJsonSpy).not.toHaveBeenCalled();
  });

  it("ODJ-05 (AC-6): stops playback, fences stale LoadDemo via ScoreLoadEpochGuard, and preserves active score on click failure", async () => {
    const root = document.createElement("div");
    const slowDemo = createDeferred<string>();
    const demoLoader: DemoLoaderPort = {
      load: vi.fn(() => slowDemo.promise),
      peekCached: () => null,
    };
    const { shell, core, playback } = createShell({ initialPreset: "satb-choir", demoLoader });
    await shell.mount(root);
    shell.flushPendingRender();

    // Start playing, then trigger slow LoadDemo -> stops playback immediately
    shell.dispatch({ type: "PlayToggle" });
    expect(shell.snapshot().transport).toBe("Playing");
    const stopsBefore = playback.stopCount;

    shell.dispatch({ type: "LoadDemoRequested" });
    expect(playback.stopCount).toBeGreaterThan(stopsBefore);

    // Load a newer preset before slow demo finishes -> stale demo must NOT overwrite
    const loadJsonSpy = vi.spyOn(core, "loadJson");
    shell.dispatch({ type: "SelectPreset", preset: "satb-choir" });
    const presetScore = shell.snapshot().score;

    slowDemo.resolve(ODE_TO_JOY_JSON);
    await flushMicrotasks();
    expect(loadJsonSpy).not.toHaveBeenCalled();
    expect(shell.snapshot().score).toBe(presetScore);
    shell.dispose();

    // Explicit LoadDemo failure preserves active score and surfaces DispatchFailed errorBanner
    const failRoot = document.createElement("div");
    const failLoader: DemoLoaderPort = {
      load: vi.fn().mockRejectedValue(new Error("Network down")),
      peekCached: () => null,
    };
    const failCase = createShell({ initialPreset: "satb-choir", demoLoader: failLoader });
    await failCase.shell.mount(failRoot);
    const activeScore = failCase.shell.snapshot().score;

    failCase.shell.dispatch({ type: "LoadDemoRequested" });
    await flushMicrotasks();
    expect(failCase.shell.snapshot().score).toBe(activeScore);
    expect(failCase.shell.snapshot().errorBanner).toContain("Network down");
    failCase.shell.dispose();
  });

  it("ELUI-05 (AC-1/3/4/7/8): isolates cold boot, deduplicates single-flight load, handles cancel/rollback/retry, Spotlight 0-render, scroll sync, and safe disposal", async () => {
    function createShellWithLens(
      loadNotasiAngkaEngraver?: () => Promise<FakeEngraver>,
      opts: { initialHash?: string; initialPreset?: "satb-choir" } = {},
    ) {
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
        coreRulePacks: core,
        engraver,
        loadNotasiAngkaEngraver,
        pbCtrl: playback,
        pbPlan: playback,
        pbRehearse: playback,
        pbAudition: playback,
        pbObs: playback,
        files,
        ui,
        demoLoader: createFakeDemoLoader(),
        config: { initialHash: opts.initialHash, initialPreset: opts.initialPreset },
      });
      return { shell, engraver };
    }

    // 1. Zero cold-boot calls across bare boot, demo load, #s= boot, and Western renders
    const coldLoader = vi.fn(async () => new FakeEngraver());
    const coldRoot = document.createElement("div");
    const cold = createShellWithLens(coldLoader);
    await cold.shell.mount(coldRoot);
    cold.shell.dispatch({ type: "LoadDemoRequested" });
    await flushMicrotasks();
    cold.shell.flushPendingRender();
    expect(coldLoader).not.toHaveBeenCalled();
    expect(cold.shell.snapshot().notationLens).toBe("western");
    cold.shell.dispose();

    const hashLoader = vi.fn(async () => new FakeEngraver());
    const hashRoot = document.createElement("div");
    const hash = createShellWithLens(hashLoader, {
      initialHash: "#s=1.abc&mode=rehearse&focus=a&loop=1-1&rate=0.8",
    });
    await hash.shell.mount(hashRoot);
    hash.shell.flushPendingRender();
    expect(hashLoader).not.toHaveBeenCalled();

    // 2. Posture-agnostic switching in read-only #s= link + idempotent no-op + Spotlight 0-render
    const hashWesternDispose = vi.spyOn(hash.engraver, "dispose");
    const naInHash = new FakeEngraver();
    const naInitSpy = vi.spyOn(naInHash, "init");
    const naDisposeSpy = vi.spyOn(naInHash, "dispose");
    hashLoader.mockResolvedValueOnce(naInHash);
    hash.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(6);
    hash.shell.flushPendingRender();
    expect(hash.shell.snapshot().notationLens).toBe("notasi-angka");
    expect(naInitSpy).toHaveBeenCalledTimes(1);
    expect(naInHash.renderCount).toBe(1);

    // Re-selecting already-active lens is a strict no-op
    hash.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(4);
    hash.shell.flushPendingRender();
    expect(naInHash.renderCount).toBe(1);

    // Spotlight toggle while in notasi-angka causes 0 engraver re-renders
    const rendersBeforeSpot = naInHash.renderCount;
    hash.shell.dispatch({ type: "SetSpotlight", partId: "p_s" });
    expect(naInHash.renderCount).toBe(rendersBeforeSpot);
    expect(hash.shell.getMetrics().verovioRendersOnSpotlight).toBe(0);
    expect(hashRoot.querySelector(".jiwa-sheet")?.getAttribute("data-spotlight-staff")).toBe("1");

    // Scroll continuity + switch back to Western + reuse cached lens without re-loading
    const wsEl = hashRoot.querySelector(".jiwa-workspace") as HTMLDivElement;
    wsEl.scrollTop = 140;
    wsEl.scrollLeft = 24;
    hash.shell.dispatch({ type: "SetNotationLens", lens: "western" });
    hash.shell.flushPendingRender();
    expect(hash.shell.snapshot().notationLens).toBe("western");
    expect(wsEl.scrollTop).toBe(140);
    expect(wsEl.scrollLeft).toBe(24);
    expect(hashLoader).toHaveBeenCalledTimes(1);

    hash.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(6);
    hash.shell.flushPendingRender();
    expect(hash.shell.snapshot().notationLens).toBe("notasi-angka");
    expect(hashLoader).toHaveBeenCalledTimes(1);
    expect(naInitSpy).toHaveBeenCalledTimes(1);

    // Studio Home resets lens to western
    hash.shell.dispatch({ type: "ReturnToStudioHomeRequested" });
    expect(hash.shell.snapshot().notationLens).toBe("western");
    hash.shell.dispose();
    expect(hashWesternDispose).toHaveBeenCalledTimes(1);
    expect(naDisposeSpy).toHaveBeenCalledTimes(1);

    // 3. Single-flight deduplication, pending-rAF Western fallback, stale cancel, and mid-flight dispose
    const deferredLoad = createDeferred<FakeEngraver>();
    let raceLoadCalls = 0;
    const race = createShellWithLens(() => {
      raceLoadCalls += 1;
      return deferredLoad.promise;
    }, { initialPreset: "satb-choir" });
    const raceRoot = document.createElement("div");
    await race.shell.mount(raceRoot);
    race.shell.flushPendingRender();
    const westernBefore = race.engraver.renderCount;

    race.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    // Pending rAF while loading falls back cleanly to Western engraver
    race.shell.dispatch({ type: "SetLayoutMode", layoutMode: "paginated" });
    race.shell.flushPendingRender();
    expect(race.engraver.renderCount).toBe(westernBefore + 1);

    // Switch back to Western and re-select notasi-angka before first load finishes -> still single-flight
    race.shell.dispatch({ type: "SetNotationLens", lens: "western" });
    race.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    expect(raceLoadCalls).toBe(1);

    // Cancel via switch-back before resolution -> caches silently without flipping active lens
    race.shell.dispatch({ type: "SetNotationLens", lens: "western" });
    const lateEngraver = new FakeEngraver();
    const lateInitSpy = vi.spyOn(lateEngraver, "init");
    deferredLoad.resolve(lateEngraver);
    await flushMicrotasks(8);
    race.shell.flushPendingRender();
    expect(lateInitSpy).toHaveBeenCalledTimes(1);
    expect(race.shell.snapshot().notationLens).toBe("western");

    // Re-activating later reuses silently cached instance
    race.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(6);
    race.shell.flushPendingRender();
    expect(race.shell.snapshot().notationLens).toBe("notasi-angka");
    expect(raceLoadCalls).toBe(1);
    expect(lateEngraver.renderCount).toBeGreaterThanOrEqual(1);
    race.shell.dispose();

    // 4. Studio Home mid-load cancellation
    const homeDeferred = createDeferred<FakeEngraver>();
    const homeCase = createShellWithLens(() => homeDeferred.promise, { initialPreset: "satb-choir" });
    const homeRoot = document.createElement("div");
    await homeCase.shell.mount(homeRoot);
    homeCase.shell.flushPendingRender();
    homeCase.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    homeCase.shell.dispatch({ type: "ReturnToStudioHomeRequested" });
    const homeLateEng = new FakeEngraver();
    homeDeferred.resolve(homeLateEng);
    await flushMicrotasks(8);
    expect(homeCase.shell.snapshot().notationLens).toBe("western");
    expect(homeCase.shell.snapshot().score).toBeNull();
    homeCase.shell.dispose();

    // 5. Mid-flight dispose disposes late-resolving engraver strictly once with zero errors
    const dispDeferred = createDeferred<FakeEngraver>();
    const dispCase = createShellWithLens(() => dispDeferred.promise, { initialPreset: "satb-choir" });
    const dispRoot = document.createElement("div");
    await dispCase.shell.mount(dispRoot);
    dispCase.shell.flushPendingRender();
    dispCase.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    dispCase.shell.dispose();
    const dispEng = new FakeEngraver();
    const dispSpy = vi.spyOn(dispEng, "dispose");
    dispDeferred.resolve(dispEng);
    await flushMicrotasks(8);
    expect(dispSpy).toHaveBeenCalledTimes(1);
    expect(dispEng.renderCount).toBe(0);

    // 6. Missing loader rolls back atomically and preserves assertive ARIA announcement
    const missingCase = createShellWithLens(undefined, { initialPreset: "satb-choir" });
    const missingRoot = document.createElement("div");
    await missingCase.shell.mount(missingRoot);
    missingCase.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(6);
    expect(missingCase.shell.snapshot().notationLens).toBe("western");
    expect(missingCase.shell.snapshot().errorBanner).toMatch(/unavailable/i);
    expect(missingRoot.querySelector('[data-testid="status-assertive"]')?.textContent).toMatch(/unavailable/i);
    missingCase.shell.dispose();

    // 7. Loader rejection, init() failure partial cleanup, stale error suppression & retry recovery
    const partialEng = new FakeEngraver();
    const partialDisposeSpy = vi.spyOn(partialEng, "dispose");
    vi.spyOn(partialEng, "init").mockRejectedValueOnce(new Error("init boom"));
    const recoveredEng = new FakeEngraver();
    const flakyLoader = vi
      .fn<() => Promise<FakeEngraver>>()
      .mockRejectedValueOnce(new Error("chunk failed"))
      .mockResolvedValueOnce(partialEng)
      .mockResolvedValueOnce(recoveredEng);

    const flakyCase = createShellWithLens(flakyLoader, { initialPreset: "satb-choir" });
    const flakyRoot = document.createElement("div");
    await flakyCase.shell.mount(flakyRoot);
    flakyCase.shell.flushPendingRender();

    // Attempt 1: loader rejects
    flakyCase.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(6);
    expect(flakyCase.shell.snapshot().notationLens).toBe("western");
    expect(flakyCase.shell.snapshot().errorBanner).toContain("chunk failed");
    expect(flakyRoot.querySelector('[data-testid="status-assertive"]')?.textContent).toContain("chunk failed");

    // Attempt 2: init() fails -> disposes partial instance & rolls back
    flakyCase.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(6);
    expect(partialDisposeSpy).toHaveBeenCalledTimes(1);
    expect(flakyCase.shell.snapshot().notationLens).toBe("western");
    expect(flakyCase.shell.snapshot().errorBanner).toContain("init boom");

    // Attempt 3: retry succeeds & clears errorBanner
    flakyCase.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    await flushMicrotasks(6);
    flakyCase.shell.flushPendingRender();
    expect(flakyCase.shell.snapshot().notationLens).toBe("notasi-angka");
    expect(flakyCase.shell.snapshot().errorBanner).toBeNull();
    expect(recoveredEng.renderCount).toBe(1);
    flakyCase.shell.dispose();

    // Stale rejection stays silent
    const staleRej = createDeferred<FakeEngraver>();
    const staleCase = createShellWithLens(() => staleRej.promise, { initialPreset: "satb-choir" });
    const staleRoot = document.createElement("div");
    await staleCase.shell.mount(staleRoot);
    staleCase.shell.dispatch({ type: "SetNotationLens", lens: "notasi-angka" });
    staleCase.shell.dispatch({ type: "SetNotationLens", lens: "western" });
    staleRej.reject(new Error("stale failure"));
    await flushMicrotasks(6);
    expect(staleCase.shell.snapshot().errorBanner).toBeNull();
    expect(staleCase.shell.snapshot().notationLens).toBe("western");
    staleCase.shell.dispose();
  });
});
