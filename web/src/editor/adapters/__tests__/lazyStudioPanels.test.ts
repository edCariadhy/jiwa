// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type {
  AgentCompilePlaybackResult,
  AgentProposal,
  AgentValidationResult,
  ByokComposeResult,
  PlaybackPlan,
  ScoreDTO,
  StemExportPort,
  StemExportResult,
} from "../../../contracts";
import { createLiveWebAudioPlaybackRuntime } from "../../../playback/liveRuntime";
import {
  FakeEngraver,
  FakeFiles,
  FakePlayback,
  FakeScoreCore,
  FakeUi,
  makeSatbScore,
} from "../../__tests__/fakes";
import type { EditorSnapshot } from "../../domain/actions";
import { EditorSessionFactory } from "../../domain/editorSession";
import type { AgentBridgePort } from "../../domain/ports";
import { ArrangeRightInspectorView } from "../arrangeRightInspectorView";
import { ChoralLinterRailView } from "../choralLinterRailView";
import {
  EditorShell,
  resolvePlaybackAudioFrameSampler,
  type EditorShellDeps,
} from "../editorShell";
import {
  HeroAuditionController,
  type HeroAudioSpectrumFrame,
} from "../heroAuditionController";
import { LazyAgentBridgeAdapter } from "../lazyAgentBridgeAdapter";
import {
  createLazyPanelAnchors,
  LazyStudioPanels,
  SingleFlightSlot,
  type ArrangePanelBundle,
  type EditorLocalSoundFontMetadata,
  type EditorPlaybackQualityMode,
  type EditorPlaybackQualityPort,
  type EditorSoundEngineId,
  type EditorSoundEnginePort,
  type EditorSoundEngineStatus,
  type FocusableView,
  type LazyPanelLoaderMap,
  type MiniDslFocusableView,
  type RenderableView,
  type TimbrePanelHandle,
} from "../lazyStudioPanels";

function createDeferred<T>() {
  let resolve!: (v: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeSampleScore(title = "Test Choral"): ScoreDTO {
  const base = makeSatbScore();
  return { ...base, metadata: { ...base.metadata, title } };
}

function makePlan(): PlaybackPlan {
  return { scoreRevision: 1, totalDurationSec: 2, events: [], measures: [], partProfiles: {} } as unknown as PlaybackPlan;
}

function makeProposal(): AgentProposal {
  return { kind: "commands", commands: [{ type: "SetTempo", bpm: 104 }] };
}

function makeSnapshot(overrides?: Partial<EditorSnapshot>): EditorSnapshot {
  const session = EditorSessionFactory.createBooting({});
  return { ...session.snapshot(), score: makeSampleScore(), posture: "arrange", substate: "Navigate", ...overrides };
}

function makeView(testId: string, onRender?: (s: EditorSnapshot) => void): RenderableView {
  const root = document.createElement("div");
  root.dataset.testid = testId;
  return { root, render: (snap) => onRender?.(snap) };
}

function makeArrangeBundle(
  floatingHost: HTMLElement,
  floatingAnchor: Comment,
  events: string[],
  onDslFocus?: (mode: "note" | "lyric") => void
): ArrangePanelBundle {
  const leftDock = makeView("arrange-left-dock");
  const linterRail = new ChoralLinterRailView({});
  const rightInspector = new ArrangeRightInspectorView({
    dispatch: () => undefined,
    focusCanvas: () => undefined,
    linterRail,
    floatingHost,
    floatingAnchor,
  });
  const tokenView = makeView("token-view");
  const microHud = makeView("micro-hud");
  const dslStrip: MiniDslFocusableView = {
    root: makeView("dsl-strip").root,
    render: () => { events.push("dsl:render"); },
    focus: (mode) => { events.push(`dsl:focus:${mode}`); onDslFocus?.(mode); },
  };
  const ghostDiffBar = makeView("ghost-diff-bar");
  return { leftDock, rightInspector, tokenView, microHud, dslStrip, ghostDiffBar };
}

function makeShellHarness(extra?: Partial<EditorShellDeps>) {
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
    ...extra,
  });
  return { shell, downloaded: files.downloaded };
}

function makeCoordinatorHost() {
  const app = document.createElement("div");
  app.className = "jiwa-app";
  const main = document.createElement("main");
  main.className = "jiwa-main";
  const workspace = document.createElement("div");
  workspace.className = "jiwa-workspace";
  const viewport = document.createElement("div");
  viewport.className = "jiwa-viewport";
  const anchors = createLazyPanelAnchors();
  workspace.append(anchors.tokenView, anchors.emptyPreset, viewport);
  main.append(anchors.leftDock, workspace, anchors.rightInspector);
  app.append(
    main,
    anchors.microHud,
    anchors.dslStrip,
    anchors.timbrePanel,
    anchors.shareSheet,
    anchors.commandPalette,
    anchors.shortcutModal,
    anchors.ghostDiffBar,
    anchors.agentModal
  );
  return { app, main, workspace, anchors };
}

function makeSpyLoaders() {
  const counts: Record<keyof LazyPanelLoaderMap, number> = {
    arrange: 0, agentModal: 0, timbrePanel: 0, shareSheet: 0, commandPalette: 0, shortcutModal: 0, emptyPreset: 0,
  };
  const loaders: LazyPanelLoaderMap = {
    arrange: async () => { counts.arrange += 1; throw new Error("unexpected arrange"); },
    agentModal: async () => { counts.agentModal += 1; throw new Error("unexpected agentModal"); },
    timbrePanel: async () => { counts.timbrePanel += 1; throw new Error("unexpected timbrePanel"); },
    shareSheet: async () => { counts.shareSheet += 1; throw new Error("unexpected shareSheet"); },
    commandPalette: async () => { counts.commandPalette += 1; throw new Error("unexpected commandPalette"); },
    shortcutModal: async () => { counts.shortcutModal += 1; throw new Error("unexpected shortcutModal"); },
    emptyPreset: async () => { counts.emptyPreset += 1; throw new Error("unexpected emptyPreset"); },
  };
  return { counts, loaders };
}

function makeNoopPbCtrl() {
  return { unlock: () => undefined, play: async () => undefined, pause: () => 0, stop: () => undefined };
}

async function flushAsyncChain(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise<void>((r) => queueMicrotask(r));
}

describe("LazyStudioPanels T1–T8", () => {
  it("T1: deduplicates single-flight arrange loads and renders latest snapshot on resolve", async () => {
    const { app, anchors } = makeCoordinatorHost();
    const deferred = createDeferred<ArrangePanelBundle>();
    const loadArrange = vi.fn(() => deferred.promise);
    const renderedTitles: string[] = [];
    let latestSnap = makeSnapshot({ score: makeSampleScore("v1") });

    const panels = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => latestSnap,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: app,
      anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      loaders: { arrange: loadArrange },
    });

    panels.render(latestSnap);
    latestSnap = makeSnapshot({ score: makeSampleScore("v2") });
    panels.render(latestSnap);
    latestSnap = makeSnapshot({ score: makeSampleScore("v3") });
    panels.render(latestSnap);
    expect(loadArrange).toHaveBeenCalledTimes(1);

    const bundle = makeArrangeBundle(app, anchors.timbrePanel, []);
    bundle.leftDock.render = (s) => renderedTitles.push(s.score?.metadata.title ?? "");
    deferred.resolve(bundle);
    await panels.whenSettled();

    expect(renderedTitles).toEqual(["v3"]);
    panels.dispose();
  });

  it("T2: cancels mid-flight mount, render, and focus when disposed before resolution", async () => {
    const { app, anchors } = makeCoordinatorHost();
    const deferred = createDeferred<FocusableView>();
    const renderSpy = vi.fn();
    const focusSpy = vi.fn();
    const onLoadError = vi.fn();

    const panels = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => makeSnapshot({ focusScope: "CommandPalette" }),
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: app,
      anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      loaders: { commandPalette: () => deferred.promise },
      onLoadError,
    });

    panels.render(makeSnapshot({ focusScope: "CommandPalette" }));
    panels.requestFocus("CommandPalette");
    panels.dispose();

    const root = document.createElement("div");
    root.dataset.testid = "command-palette";
    deferred.resolve({ root, render: renderSpy, focus: focusSpy });
    await flushAsyncChain();

    expect(app.querySelector('[data-testid="command-palette"]')).toBeNull();
    expect(renderSpy).not.toHaveBeenCalled();
    expect(focusSpy).not.toHaveBeenCalled();
    expect(onLoadError).not.toHaveBeenCalled();
  });

  it("T3: prevents retry storm across PlayheadTick frames and retries on next rising edge", async () => {
    const slot = new SingleFlightSlot<string>("shareSheet");
    const errors: unknown[] = [];
    let calls = 0;

    expect(slot.evaluateDemand(true)).toBe(true);
    calls += 1;
    await slot.startLoad(
      async () => { throw new Error("network blip"); },
      () => undefined,
      (_s, err) => errors.push(err)
    );
    expect(errors).toHaveLength(1);

    for (let i = 0; i < 10; i++) expect(slot.evaluateDemand(true)).toBe(false);
    expect(calls).toBe(1);

    expect(slot.evaluateDemand(false)).toBe(false);
    expect(slot.evaluateDemand(true)).toBe(true);
    calls += 1;
    await slot.startLoad(async () => "ok", () => undefined, () => undefined);
    expect(calls).toBe(2);
    expect(slot.isLoaded()).toBe(true);
  });

  it("T4a & T4b: docks Timbre bidirectionally (ac27), loads 0 Arrange modules in Rehearse, and unsubscribes pbQuality on dispose", async () => {
    let mode: EditorPlaybackQualityMode = "studio-samples";
    const listeners = new Set<(m: EditorPlaybackQualityMode) => void>();
    const unsubSpy = vi.fn();
    const pbQuality: EditorPlaybackQualityPort = {
      getQualityMode: () => mode,
      setQualityMode: (next) => { mode = next; for (const cb of listeners) cb(next); },
      onQualityModeChange: (cb) => { listeners.add(cb); return () => { listeners.delete(cb); unsubSpy(); }; },
    };

    // T4a: Timbre first in Rehearse -> 0 Arrange loads
    const hostA = makeCoordinatorHost();
    const arrangeDeferredA = createDeferred<ArrangePanelBundle>();
    const arrangeSpyA = vi.fn(() => arrangeDeferredA.promise);
    const syncedModes: EditorPlaybackQualityMode[] = [];
    let snapA = makeSnapshot({ posture: "rehearse", timbrePanelOpen: true });
    const panelsA = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snapA,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: hostA.app,
      anchors: hostA.anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      pbQuality,
      loaders: {
        arrange: arrangeSpyA,
        timbrePanel: async (): Promise<TimbrePanelHandle> => ({
          ...makeView("timbre-panel"),
          syncQualityMode: (m) => syncedModes.push(m),
        }),
      },
    });
    panelsA.render(snapA);
    await panelsA.whenSettled();
    expect(arrangeSpyA).toHaveBeenCalledTimes(0);
    expect(syncedModes).toEqual(["studio-samples"]);
    expect(hostA.app.querySelectorAll('[data-testid="timbre-panel"]')).toHaveLength(1);
    expect(hostA.app.querySelector('[data-testid="timbre-panel"]')?.parentElement).toBe(hostA.app);

    // Enter Arrange -> docks inside right inspector
    snapA = makeSnapshot({ posture: "arrange", timbrePanelOpen: true });
    panelsA.render(snapA);
    arrangeDeferredA.resolve(makeArrangeBundle(hostA.app, hostA.anchors.timbrePanel, []));
    await panelsA.whenSettled();
    const inspectorA = hostA.app.querySelector('[data-testid="arrange-right-inspector"]')!;
    expect(inspectorA.contains(hostA.app.querySelector('[data-testid="timbre-panel"]'))).toBe(true);
    expect(hostA.app.querySelectorAll('[data-testid="timbre-panel"]')).toHaveLength(1);

    // Return to Rehearse -> reparents back to .jiwa-app
    snapA = makeSnapshot({ posture: "rehearse", timbrePanelOpen: true });
    panelsA.render(snapA);
    expect(hostA.app.querySelector('[data-testid="timbre-panel"]')?.parentElement).toBe(hostA.app);
    expect(hostA.app.querySelectorAll('[data-testid="timbre-panel"]')).toHaveLength(1);

    // External pbQuality notification reaches Timbre, then stops after dispose
    pbQuality.setQualityMode("fast-offline");
    expect(syncedModes).toEqual(["studio-samples", "fast-offline"]);
    panelsA.dispose();
    expect(unsubSpy).toHaveBeenCalledTimes(1);
    pbQuality.setQualityMode("studio-samples");
    expect(syncedModes).toEqual(["studio-samples", "fast-offline"]);

    // T4b: Arrange first, Timbre second -> docks immediately via attachTimbrePanel()
    const hostB = makeCoordinatorHost();
    let snapB = makeSnapshot({ posture: "arrange", timbrePanelOpen: false });
    const panelsB = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snapB,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: hostB.app,
      anchors: hostB.anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      loaders: {
        arrange: async () => makeArrangeBundle(hostB.app, hostB.anchors.timbrePanel, []),
        timbrePanel: async () => ({ ...makeView("timbre-panel"), syncQualityMode: () => undefined }),
      },
    });
    panelsB.render(snapB);
    await panelsB.whenSettled();
    snapB = makeSnapshot({ posture: "arrange", timbrePanelOpen: true });
    panelsB.render(snapB);
    await panelsB.whenSettled();
    const inspectorB = hostB.app.querySelector('[data-testid="arrange-right-inspector"]')!;
    expect(inspectorB.contains(hostB.app.querySelector('[data-testid="timbre-panel"]'))).toBe(true);
    expect(hostB.app.querySelectorAll('[data-testid="timbre-panel"]')).toHaveLength(1);
    panelsB.dispose();
  });

  it("T5: preserves comment-anchor sibling order, renders before focus, and skips focus after Escape", async () => {
    const { app, main, workspace, anchors } = makeCoordinatorHost();
    const events: string[] = [];
    const arrangeDeferred = createDeferred<ArrangePanelBundle>();
    const snap = makeSnapshot({ posture: "arrange", focusScope: "MiniDslStrip" });

    const panels = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snap,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: app,
      anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      loaders: { arrange: () => arrangeDeferred.promise },
    });

    panels.render(snap);
    panels.requestFocus("MiniDslStrip", "lyric");
    arrangeDeferred.resolve(makeArrangeBundle(app, anchors.timbrePanel, events));
    await panels.whenSettled();

    expect(Array.from(main.children).map((el) => el.getAttribute("data-testid") ?? el.className)).toEqual([
      "arrange-left-dock",
      "jiwa-workspace",
      "arrange-right-inspector",
    ]);
    expect(Array.from(workspace.children).map((el) => el.getAttribute("data-testid") ?? el.className)).toEqual([
      "token-view",
      "jiwa-viewport",
    ]);
    expect(events).toEqual(["dsl:render", "dsl:focus:lyric"]);
    panels.dispose();

    // Case 5b: Escape changes focusScope before CommandPalette resolves -> 0 focus calls
    const host2 = makeCoordinatorHost();
    const palDeferred = createDeferred<FocusableView>();
    const focusSpy = vi.fn();
    let snap2 = makeSnapshot({ focusScope: "CommandPalette" });
    const panels2 = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snap2,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: host2.app,
      anchors: host2.anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      loaders: { commandPalette: () => palDeferred.promise },
    });
    panels2.render(snap2);
    panels2.requestFocus("CommandPalette");
    snap2 = makeSnapshot({ focusScope: "Canvas" });
    palDeferred.resolve({ ...makeView("command-palette"), focus: focusSpy });
    await panels2.whenSettled();
    expect(focusSpy).not.toHaveBeenCalled();
    panels2.dispose();
  });

  it("T6: LazyAgentBridgeAdapter enforces typed pre-load errors, AbortSignal guards, retry recovery, and mid-load dispose", async () => {
    const bridgeDeferred = createDeferred<{ bridge: AgentBridgePort; dispose: () => void }>();
    const disposeSpy = vi.fn();
    const byokSpy = vi.fn(async (): Promise<ByokComposeResult> => ({ ok: true, replyText: "[]" }));
    const validateSpy = vi.fn((): AgentValidationResult => ({ ok: false, error: { stage: "bridge", code: "ErrX", message: "x", copyableText: "x" } }));
    const compileSpy = vi.fn((): AgentCompilePlaybackResult => ({ ok: true, plan: makePlan() }));
    const loadBridge = vi.fn(() => bridgeDeferred.promise);
    const adapter = new LazyAgentBridgeAdapter({ loadMcpBridge: async () => { throw new Error("unused"); }, loadBridge });

    // Pre-load sync calls never throw and return ErrBridgeNotReady
    const activeRulePack = { id: "choral", name: "Choral", builtIn: true };
    const preVal = adapter.validateReply({ currentScore: makeSampleScore(), proposal: makeProposal(), activeRulePack });
    expect(preVal.ok).toBe(false);
    if (!preVal.ok) expect(preVal.error.code).toBe("ErrBridgeNotReady");
    expect(loadBridge).toHaveBeenCalledTimes(1);

    // Concurrent ensureLoaded coalesces
    const p1 = adapter.ensureLoaded();
    const p2 = adapter.ensureLoaded();

    // Mid-load AbortSignal cancels composeWithByok without invoking inner bridge
    const abortCtrl = new AbortController();
    const byokPromise = adapter.composeWithByok({
      promptText: "hi",
      config: { protocol: "openai-compatible", endpointUrl: "https://example.com", apiKey: "k", model: "m", storageMode: "memory" },
      signal: abortCtrl.signal,
    });
    abortCtrl.abort();

    bridgeDeferred.resolve({
      bridge: { validateReply: validateSpy, compileProposedPlayback: compileSpy, composeWithByok: byokSpy },
      dispose: disposeSpy,
    });
    await Promise.all([p1, p2]);
    const abortedRes = await byokPromise;
    expect(abortedRes.ok).toBe(false);
    if (!abortedRes.ok) expect(abortedRes.error.code).toBe("ErrByokAborted");
    expect(byokSpy).not.toHaveBeenCalled();

    // Mid-load dispose calls late handle.dispose() exactly once
    const lateDeferred = createDeferred<{ bridge: AgentBridgePort; dispose: () => void }>();
    const lateDispose = vi.fn();
    const adapter2 = new LazyAgentBridgeAdapter({ loadMcpBridge: async () => { throw new Error("unused"); }, loadBridge: () => lateDeferred.promise });
    const loadP = adapter2.ensureLoaded();
    adapter2.dispose();
    lateDeferred.resolve({ bridge: { validateReply: validateSpy, compileProposedPlayback: compileSpy }, dispose: lateDispose });
    await loadP;
    expect(lateDispose).toHaveBeenCalledTimes(1);

    // Transient failure clears inFlight and retries cleanly
    let attempt = 0;
    const adapter3 = new LazyAgentBridgeAdapter({
      loadMcpBridge: async () => { throw new Error("unused"); },
      loadBridge: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error("offline");
        return { bridge: { validateReply: validateSpy, compileProposedPlayback: compileSpy } };
      },
    });
    await expect(adapter3.ensureLoaded()).rejects.toThrow("offline");
    const errRes = adapter3.validateReply({ currentScore: makeSampleScore(), proposal: makeProposal(), activeRulePack });
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) expect(errRes.error.code).toBe("ErrBridgeLoadFailed");
    await adapter3.ensureLoaded();
    expect(adapter3.isLoaded()).toBe(true);

    // EditorShell proactive warming on OpenAgentBridge & async ValidateAgentReply
    const warmDeferred = createDeferred<{ bridge: AgentBridgePort; dispose: () => void }>();
    const warmLoadSpy = vi.fn(() => warmDeferred.promise);
    const warmValidateSpy = vi.fn((): AgentValidationResult => ({
      ok: false,
      error: { stage: "bridge", code: "ErrWarmValidated", message: "validated", copyableText: "validated" },
    }));
    const warmAdapter = new LazyAgentBridgeAdapter({ loadMcpBridge: async () => { throw new Error("unused"); }, loadBridge: warmLoadSpy });
    const warmRoot = document.createElement("div");
    const warmHarness = makeShellHarness({ agentBridge: warmAdapter, config: { initialPreset: "satb-choir" } });
    await warmHarness.shell.mount(warmRoot);
    warmHarness.shell.dispatch({ type: "OpenAgentBridge" });
    expect(warmLoadSpy).toHaveBeenCalledTimes(1);
    warmHarness.shell.dispatch({ type: "SubmitAgentReply", rawText: '[{"type":"SetTempo","bpm":120}]' });
    warmDeferred.resolve({
      bridge: { validateReply: warmValidateSpy, compileProposedPlayback: compileSpy },
      dispose: () => undefined,
    });
    await warmHarness.shell.whenPanelsSettled();
    await flushAsyncChain();
    expect(warmValidateSpy).toHaveBeenCalledTimes(1);
    warmHarness.shell.dispose();
  });

  it("T7: handles lazy StemExportPort busy guard, error recovery, mid-load dispose, and liveRuntime quality routing", async () => {
    let moduleLoads = 0;
    const fastSpy = vi.fn((): StemExportResult => ({ wavBytes: new Uint8Array([1]), sampleRate: 44100, channels: 2, durationSec: 1, frameCount: 1, peakLinear: 0.1 }));
    const naturalSpy = vi.fn((): StemExportResult => ({ wavBytes: new Uint8Array([2]), sampleRate: 44100, channels: 2, durationSec: 1, frameCount: 1, peakLinear: 0.2 }));
    const runtime = createLiveWebAudioPlaybackRuntime(undefined, {
      loadStemExporterModules: async () => {
        moduleLoads += 1;
        if (moduleLoads === 1) throw new Error("transient");
        return { fastExporter: { renderStem: fastSpy }, naturalExporter: { renderStem: naturalSpy } };
      },
    });
    await expect(runtime.loadStemExporter()).rejects.toThrow("transient");
    const [e1, e2] = await Promise.all([runtime.loadStemExporter(), runtime.loadStemExporter()]);
    expect(e1).toBe(e2);
    expect(moduleLoads).toBe(2);
    runtime.player.setQualityMode("fast-offline");
    expect(e1.renderStem({ plan: makePlan(), mix: { mode: "full", focusedPartId: null, mutedPartIds: [] }, loopBracket: null, stagePositions: {} }).wavBytes[0]).toBe(1);
    runtime.player.setQualityMode("studio-samples");
    expect(e1.renderStem({ plan: makePlan(), mix: { mode: "full", focusedPartId: null, mutedPartIds: [] }, loopBracket: null, stagePositions: {} }).wavBytes[0]).toBe(2);

    // EditorShell lazy stem export: aria-busy="true", single-flight click guard, error recovery, 0 console.error
    const root = document.createElement("div");
    const exportDeferred = createDeferred<StemExportPort>();
    const loadStemExporter = vi.fn(() => exportDeferred.promise);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { shell, downloaded } = makeShellHarness({ loadStemExporter, config: { initialPreset: "satb-choir" } });
    await shell.mount(root);
    (root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    await shell.whenPanelsSettled();
    const audioSlot = root.querySelector('[data-testid="share-audio-slot"]') as HTMLElement;
    const fullBtn = root.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement;
    fullBtn.click();
    expect(audioSlot.getAttribute("aria-busy")).toBe("true");
    fullBtn.click();
    expect(loadStemExporter).toHaveBeenCalledTimes(1);

    exportDeferred.resolve({ renderStem: fastSpy });
    await flushAsyncChain();
    expect(downloaded).toHaveLength(1);
    expect(audioSlot.getAttribute("aria-busy")).toBe("false");
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
    shell.dispose();

    // Mid-load dispose cancels WAV download
    const root2 = document.createElement("div");
    const exportDeferred2 = createDeferred<StemExportPort>();
    const h2 = makeShellHarness({ loadStemExporter: () => exportDeferred2.promise, config: { initialPreset: "satb-choir" } });
    await h2.shell.mount(root2);
    (root2.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement).click();
    await h2.shell.whenPanelsSettled();
    (root2.querySelector('[data-testid="export-stem-full"]') as HTMLButtonElement).click();
    h2.shell.dispose();
    exportDeferred2.resolve({ renderStem: fastSpy });
    await flushAsyncChain();
    expect(h2.downloaded).toHaveLength(0);
  });

  it("T8: triggers zero lazy panel loads on mobile #s= rehearsal boot, play, ticks, and stop", async () => {
    const root = document.createElement("div");
    const { counts, loaders } = makeSpyLoaders();
    const { shell } = makeShellHarness({
      panelLoaders: loaders,
      config: { initialHash: "#s=1.abc&mode=rehearse&focus=a", viewportWidth: 390 },
    });

    await shell.mount(root);
    shell.dispatch({ type: "SetSpotlight", partId: "p_a" });
    shell.dispatch({ type: "PlayToggle" });
    for (let i = 0; i < 5; i++) {
      shell.dispatch({
        type: "PlayheadTick",
        frame: { timeSec: i * 0.1, effectiveRateBps: 10000, activeMeasureId: "m1", activeEventIdsByStaff: {}, progressInMeasure: 0.1, activeEventId: null, progressInEvent: 0 },
      });
    }
    shell.dispatch({ type: "StopRequested" });
    await shell.whenPanelsSettled();

    expect(counts).toEqual({
      arrange: 0, agentModal: 0, timbrePanel: 0, shareSheet: 0, commandPalette: 0, shortcutModal: 0, emptyPreset: 0,
    });
    shell.dispose();
  });

  it("T9: lazily instantiates HeroAuditionController for EmptyPresetPicker and disposes cleanly", async () => {
    const { app, anchors } = makeCoordinatorHost();
    const stopSpy = vi.fn();
    const setMixSpy = vi.fn();
    const runtime = {
      ensureEnginesReady: vi.fn(async () => undefined),
      loadDemoJson: vi.fn(async () => "{}"),
      compileDemoPlayback: vi.fn(() => ({
        ok: true as const,
        score: makeSampleScore("Ode to Joy"),
        plan: { totalDurationSec: 32, events: [], tempoChanges: [], loopPoints: [], measureTimeline: [] } as unknown as PlaybackPlan,
      })),
      pbCtrl: { unlock: vi.fn(), play: vi.fn(async () => undefined), pause: vi.fn(() => 0), stop: stopSpy },
      pbPlan: { loadPlan: vi.fn(), hotSwapPlan: vi.fn(), getTransportState: vi.fn(() => "stopped" as const), getBackendMode: vi.fn(() => "synth-fallback" as const) },
      pbRehearse: { setMixState: setMixSpy, setLoopBracket: vi.fn(), setTempoTrainer: vi.fn(), setStagePosition: vi.fn() },
      isOnStudioHome: vi.fn(() => true),
      onAnnounce: vi.fn(),
      onInvalidatePlaybackPlan: vi.fn(),
    };

    const panels = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => makeSnapshot({ substate: "EmptyPresetPicker", score: null }),
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: app,
      anchors,
      pbCtrl: runtime.pbCtrl,
      pbAudition: { auditionChord: () => undefined },
      heroAuditionRuntime: runtime,
    });

    panels.render(makeSnapshot({ substate: "EmptyPresetPicker", score: null }));
    await panels.whenSettled();

    const studioHome = app.querySelector('[data-testid="studio-home"]') as HTMLElement;
    expect(studioHome).not.toBeNull();
    const playBtn = studioHome.querySelector('[data-testid="hero-play-btn"]') as HTMLButtonElement;
    playBtn.click();
    await vi.waitFor(() => expect(playBtn.getAttribute("aria-pressed")).toBe("true"));

    panels.notifyHeroPlaybackEnded();
    expect(playBtn.getAttribute("aria-pressed")).toBe("false");
    expect(stopSpy).toHaveBeenCalled();

    panels.dispose();
  });

  it("T10: wires bound resolvePlaybackAudioFrameSampler through EditorShell to HeroAuditionController (AC-7)", async () => {
    const freqOut = new Uint8Array(new ArrayBuffer(128));
    const waveOut = new Uint8Array(new ArrayBuffer(256));
    const fixtureFrame: HeroAudioSpectrumFrame = {
      frequencyData: freqOut,
      timeDomainData: waveOut,
      sampleRate: 48000,
      fftSize: 256,
    };

    // Direct helper binding & omission checks
    const observedMarkers: string[] = [];
    const boundTarget = new FakePlayback() as FakePlayback & {
      marker: string;
      sampleAudioFrame: (f?: Uint8Array, w?: Uint8Array) => HeroAudioSpectrumFrame | null;
    };
    boundTarget.marker = "live-pb-ctrl";
    boundTarget.sampleAudioFrame = vi.fn(function (
      this: { marker: string },
      _f?: Uint8Array,
      _w?: Uint8Array
    ) {
      observedMarkers.push(this.marker);
      return fixtureFrame;
    });

    const sampler = resolvePlaybackAudioFrameSampler(boundTarget);
    expect(sampler).toBeTypeOf("function");
    expect(sampler!(freqOut, waveOut)).toBe(fixtureFrame);
    expect(observedMarkers).toEqual(["live-pb-ctrl"]);
    expect(boundTarget.sampleAudioFrame).toHaveBeenCalledWith(freqOut, waveOut);
    expect(resolvePlaybackAudioFrameSampler(new FakePlayback())).toBeUndefined();

    // T10a: Mounted bare-boot EditorShell forwards bound pbCtrl.sampleAudioFrame while playing
    observedMarkers.length = 0;
    (boundTarget.sampleAudioFrame as ReturnType<typeof vi.fn>).mockClear();
    let liveHeroCtrl: HeroAuditionController | null = null;
    const origSubscribe = HeroAuditionController.prototype.subscribe;
    const subSpy = vi
      .spyOn(HeroAuditionController.prototype, "subscribe")
      .mockImplementation(function (this: HeroAuditionController, listener) {
        liveHeroCtrl = this;
        return origSubscribe.call(this, listener);
      });

    const rootA = document.createElement("div");
    const coreA = new FakeScoreCore();
    const shellA = new EditorShell({
      coreLife: coreA,
      coreCmd: coreA,
      coreQuery: coreA,
      corePersist: coreA,
      coreInterop: coreA,
      engraver: new FakeEngraver(),
      pbCtrl: boundTarget,
      pbPlan: boundTarget,
      pbRehearse: boundTarget,
      pbAudition: boundTarget,
      pbObs: boundTarget,
      files: new FakeFiles(),
      ui: new FakeUi(),
      demoLoader: { load: async () => JSON.stringify(makeSampleScore("Ode to Joy")) },
    });

    try {
      await shellA.mount(rootA);
      await shellA.whenPanelsSettled();
      expect(liveHeroCtrl).not.toBeNull();
      expect(liveHeroCtrl!.sampleAudioFrame(freqOut, waveOut)).toBeNull();
      expect(boundTarget.sampleAudioFrame).not.toHaveBeenCalled();

      const playBtnA = rootA.querySelector('[data-testid="hero-play-btn"]') as HTMLButtonElement;
      expect(playBtnA).not.toBeNull();
      playBtnA.click();
      await vi.waitFor(() => expect(playBtnA.getAttribute("aria-pressed")).toBe("true"));

      expect(liveHeroCtrl!.sampleAudioFrame(freqOut, waveOut)).toBe(fixtureFrame);
      expect(observedMarkers).toEqual(["live-pb-ctrl"]);
      expect(boundTarget.sampleAudioFrame).toHaveBeenCalledTimes(1);
      expect(boundTarget.sampleAudioFrame).toHaveBeenCalledWith(freqOut, waveOut);

      playBtnA.click();
      expect(playBtnA.getAttribute("aria-pressed")).toBe("false");
      expect(liveHeroCtrl!.sampleAudioFrame(freqOut, waveOut)).toBeNull();
      expect(boundTarget.sampleAudioFrame).toHaveBeenCalledTimes(1);
    } finally {
      shellA.dispose();
    }

    // T10b: Mounted bare-boot EditorShell without sampler returns null without throwing
    liveHeroCtrl = null;
    const rootB = document.createElement("div");
    const coreB = new FakeScoreCore();
    const plainPb = new FakePlayback();
    const shellB = new EditorShell({
      coreLife: coreB,
      coreCmd: coreB,
      coreQuery: coreB,
      corePersist: coreB,
      coreInterop: coreB,
      engraver: new FakeEngraver(),
      pbCtrl: plainPb,
      pbPlan: plainPb,
      pbRehearse: plainPb,
      pbAudition: plainPb,
      pbObs: plainPb,
      files: new FakeFiles(),
      ui: new FakeUi(),
      demoLoader: { load: async () => JSON.stringify(makeSampleScore("Ode to Joy")) },
    });

    try {
      await shellB.mount(rootB);
      await shellB.whenPanelsSettled();
      const playBtnB = rootB.querySelector('[data-testid="hero-play-btn"]') as HTMLButtonElement;
      playBtnB.click();
      await vi.waitFor(() => expect(playBtnB.getAttribute("aria-pressed")).toBe("true"));
      expect(liveHeroCtrl).not.toBeNull();
      expect(() => liveHeroCtrl!.sampleAudioFrame(freqOut, waveOut)).not.toThrow();
      expect(liveHeroCtrl!.sampleAudioFrame(freqOut, waveOut)).toBeNull();
    } finally {
      shellB.dispose();
      subSpy.mockRestore();
    }
  });

  it("T11: invokes pbCtrl.unlock() synchronously before switch/load, syncs status pushes, unsubs once on double dispose, and supports legacy handle", async () => {
    const { app, anchors } = makeCoordinatorHost();
    const callOrder: string[] = [];
    const statusListeners = new Set<(s: EditorSoundEngineStatus) => void>();
    const unsubSpy = vi.fn();
    let currentStatus: EditorSoundEngineStatus = {
      activeEngineId: "fast-offline", requestedEngineId: "fast-offline", phase: "idle", progress: null, generation: 1,
    };
    let currentMeta: EditorLocalSoundFontMetadata | null = null;
    const pbSoundEngine: EditorSoundEnginePort = {
      getSoundEngine: () => currentStatus.activeEngineId,
      setSoundEngine: vi.fn(async (id: EditorSoundEngineId) => {
        callOrder.push(`setSoundEngine:${id}`);
        currentStatus = { activeEngineId: id, requestedEngineId: id, phase: "ready", progress: null, generation: 2 };
        return { ok: true as const, activeEngineId: id, status: currentStatus };
      }),
      getSoundEngineStatus: () => currentStatus,
      onSoundEngineStatus: (cb) => {
        statusListeners.add(cb);
        return () => { statusListeners.delete(cb); unsubSpy(); };
      },
      loadLocalSoundFont: vi.fn(async (_buf, name) => {
        callOrder.push(`loadLocalSoundFont:${name}`);
        currentMeta = { name, bytes: 128, format: "sf2", presetCount: 1, updatedAt: 1, storage: "memory" };
        return { ok: true as const, metadata: currentMeta };
      }),
      clearLocalSoundFont: vi.fn(async () => {
        callOrder.push("clearLocalSoundFont");
        currentMeta = null;
        return { ok: true as const, cleared: true };
      }),
      getLocalSoundFont: () => currentMeta,
    };
    const pbCtrl = {
      unlock: () => { callOrder.push("unlock"); },
      play: async () => undefined,
      pause: () => 0,
      stop: () => undefined,
    };

    const snap = makeSnapshot({ posture: "rehearse", timbrePanelOpen: true });
    const panels = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snap,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: app,
      anchors,
      pbCtrl,
      pbAudition: { auditionChord: () => undefined },
      pbSoundEngine,
    });
    panels.render(snap);
    await panels.whenSettled();

    // Default TimbrePanelView mounted with initial status sync
    const statusEl = app.querySelector('[data-testid="soundbank-status"]') as HTMLElement;
    expect(statusEl).not.toBeNull();
    expect(statusEl.dataset.engine).toBe("fast-offline");

    // Clicking mode calls unlock() synchronously BEFORE setSoundEngine()
    (app.querySelector('[data-testid="sound-engine-mode-cc0-acoustic"]') as HTMLButtonElement).click();
    await flushAsyncChain();
    expect(callOrder.slice(0, 2)).toEqual(["unlock", "setSoundEngine:cc0-acoustic"]);

    // Uploading local .sf2 calls unlock() synchronously BEFORE loadLocalSoundFont()
    callOrder.length = 0;
    const input = app.querySelector('[data-testid="soundfont-local-file-input"]') as HTMLInputElement;
    const file = new File([new Uint8Array([1, 2, 3, 4])], "choir.sf2", { type: "application/octet-stream" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new Uint8Array([1, 2, 3, 4]).buffer });
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await flushAsyncChain();
    expect(callOrder.slice(0, 2)).toEqual(["unlock", "loadLocalSoundFont:choir.sf2"]);

    // Push update reaches mounted view
    currentStatus = { activeEngineId: "studio-samples", requestedEngineId: "studio-samples", phase: "ready", progress: null, generation: 3 };
    for (const cb of statusListeners) cb(currentStatus);
    expect(statusEl.dataset.engine).toBe("studio-samples");

    // Double dispose unsubscribes exactly once and ignores subsequent pushes
    panels.dispose();
    panels.dispose();
    expect(unsubSpy).toHaveBeenCalledTimes(1);
    currentStatus = { activeEngineId: "cc0-acoustic", requestedEngineId: "cc0-acoustic", phase: "ready", progress: null, generation: 4 };
    for (const cb of statusListeners) cb(currentStatus);
    expect(statusEl.dataset.engine).toBe("studio-samples");

    // Legacy mock TimbrePanelHandle omitting syncSoundEngineStatus still works
    const host2 = makeCoordinatorHost();
    const panels2 = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snap,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: host2.app,
      anchors: host2.anchors,
      pbCtrl,
      pbAudition: { auditionChord: () => undefined },
      pbSoundEngine,
      loaders: {
        timbrePanel: async (): Promise<TimbrePanelHandle> => ({
          ...makeView("timbre-panel"),
          syncQualityMode: () => undefined,
        }),
      },
    });
    panels2.render(snap);
    await panels2.whenSettled();
    panels2.dispose();
  });

  it("T11: loads directionEditor lazily in Arrange bundle and defers InlineTokenEditor focus (with post-Escape cancel)", async () => {
    const host = makeCoordinatorHost();
    const arrangeDeferred = createDeferred<ArrangePanelBundle>();
    let snap = makeSnapshot({ posture: "arrange", focusScope: "InlineTokenEditor" });
    const focusDir = vi.fn();
    const renderDir = vi.fn();
    const panels = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snap,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: host.app,
      anchors: host.anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      loaders: { arrange: () => arrangeDeferred.promise },
    });

    panels.render(snap);
    panels.requestFocus("InlineTokenEditor");
    const baseBundle = makeArrangeBundle(host.app, host.anchors.timbrePanel, []);
    const dirRoot = document.createElement("div");
    dirRoot.className = "jiwa-direction-editor-host";
    arrangeDeferred.resolve({ ...baseBundle, directionEditor: { root: dirRoot, render: renderDir, focus: focusDir } });
    await panels.whenSettled();
    expect(renderDir).toHaveBeenCalled();
    expect(focusDir).toHaveBeenCalledTimes(1);
    expect(host.app.contains(dirRoot)).toBe(true);
    panels.dispose();

    // Post-Escape cancel before resolve must NOT call focus()
    const host2 = makeCoordinatorHost();
    const deferred2 = createDeferred<ArrangePanelBundle>();
    let snap2 = makeSnapshot({ posture: "arrange", focusScope: "InlineTokenEditor" });
    const focusDir2 = vi.fn();
    const panels2 = new LazyStudioPanels({
      dispatch: () => undefined,
      focusCanvas: () => undefined,
      getLatestSnapshot: () => snap2,
      getStemExportSlot: () => null,
      copyTextSafely: () => undefined,
      floatingHost: host2.app,
      anchors: host2.anchors,
      pbCtrl: makeNoopPbCtrl(),
      pbAudition: { auditionChord: () => undefined },
      loaders: { arrange: () => deferred2.promise },
    });
    panels2.render(snap2);
    panels2.requestFocus("InlineTokenEditor");
    snap2 = makeSnapshot({ posture: "arrange", focusScope: "Canvas" });
    deferred2.resolve({
      ...makeArrangeBundle(host2.app, host2.anchors.timbrePanel, []),
      directionEditor: { root: document.createElement("div"), render: () => undefined, focus: focusDir2 },
    });
    await panels2.whenSettled();
    expect(focusDir2).not.toHaveBeenCalled();
    panels2.dispose();
  });
});
