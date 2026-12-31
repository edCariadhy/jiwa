import {
  AgentErrorVO,
  type AuditionTrack,
  type ByokProviderConfig,
  type EngraverLayoutMode,
  type EnsemblePreset,
  type PlaybackPlan,
  type RenderedScore,
  type ScoreCorePort,
  type ScoreDTO,
  type StemExportPort,
} from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { EditorSession, EditorSessionFactory } from "../domain/editorSession";
import type { EditorEffect } from "../domain/effects";
import { ImportFilePolicy, JIWA_JSON_FILE_ACCEPT, MUSICXML_FILE_ACCEPT } from "../domain/importFilePolicy";
import { KeyIntentPolicy } from "../domain/keyIntentPolicy";
import { OverlayProjector, PlayheadInterpolationStrategy, resolvePreferredPlayheadStaffId } from "../domain/overlayProjector";
import type {
  AgentBridgePort,
  AsyncLifecyclePort,
  BarReviewOverlayPort,
  BrowserFilePort,
  CommandDispatcherPort,
  PlaybackAuditionPort,
  PlaybackControlPort,
  PlaybackObserverPort,
  PlaybackPlanPort,
  PlaybackRehearsePort,
  RulePackPort,
  ScoreEngraverPort,
  ScoreInteropPort,
  ScorePersistencePort,
  ScoreQueryPort,
  TimbreStoragePort,
  UiInteractionPort,
} from "../domain/ports";
import { RequiresDirtyDiscardConfirmSpec } from "../domain/specifications";
import { AgentBridgeModalView } from "./agentBridgeModalView";
import { ArrangeLeftDockView } from "./arrangeLeftDockView";
import { ArrangeRightInspectorView } from "./arrangeRightInspectorView";
import { BarReviewOverlayView } from "./barReviewOverlayView";
import { ChoralLinterRailView } from "./choralLinterRailView";
import { ChromeHeaderView } from "./chromeHeaderView";
import { CommandPaletteView } from "./commandPaletteView";
import { createDemoLoader, type DemoLoaderPort } from "./demoLoader";
import { CursorMicroHudView } from "./cursorMicroHudView";
import { DomFocusAdapter, NativeControlKeyGuard } from "./domFocusAdapter";
import { EmptyPresetView, HeroAuditionCadence, type HeroAuditionCallbacks, type HeroVoiceRole } from "./emptyPresetView";
import { GhostDiffBarView } from "./ghostDiffBarView";
import { ImportErrorBannerView } from "./importErrorBannerView";
import { ImportWarningBannerView } from "./importWarningBannerView";
import { MiniDslStripView } from "./miniDslStripView";
import { RehearseDockView } from "./rehearseDockView";
import {
  ShareSheetView,
  StemExportTarget,
  type ShareSheetStemExportSlot,
} from "./shareSheetView";
import { SheetViewport } from "./sheetViewport";
import { ShortcutModalView } from "./shortcutModalView";
import { StudioMoodAdapter, type StudioMoodController } from "./studioMoodAdapter";
import { type EditorPlaybackQualityPort, TimbrePanelView } from "./timbrePanelView";
import { buildRehearsalShareUrl } from "../domain/rehearsalState";

export interface EditorConfig {
  readonly pageWidthPx?: number;
  readonly scale?: number;
  readonly layoutMode?: EngraverLayoutMode;
  readonly overflowFlashMs?: number;
  readonly initialHash?: string;
  readonly initialPreset?: EnsemblePreset;
  readonly viewportWidth?: number;
}

export interface EditorMetrics {
  wasmCallsInRaf: number;
  wasmCallsInHover: number;
  verovioRendersOnSpotlight: number;
  lastRenderDurationMs: number;
  lastHotEditCompileMs: number;
  lastKeystrokeToPaintMs: number;
}

export interface EditorShellDeps {
  readonly coreLife: AsyncLifecyclePort;
  readonly coreCmd: CommandDispatcherPort;
  readonly coreQuery: ScoreQueryPort;
  readonly corePersist: ScorePersistencePort;
  readonly coreInterop: ScoreInteropPort;
  readonly coreRulePacks?: RulePackPort;
  readonly engraver: ScoreEngraverPort;
  readonly pbCtrl: PlaybackControlPort;
  readonly pbPlan: PlaybackPlanPort;
  readonly pbRehearse: PlaybackRehearsePort;
  readonly pbAudition: PlaybackAuditionPort;
  readonly pbObs: PlaybackObserverPort;
  readonly pbQuality?: EditorPlaybackQualityPort;
  readonly pbDispose?: { dispose(): void };
  readonly files: BrowserFilePort;
  readonly stemExporter?: StemExportPort;
  readonly timbreStorage?: TimbreStoragePort;
  readonly agentBridge?: AgentBridgePort;
  readonly barReview?: BarReviewOverlayPort;
  readonly studioMood?: StudioMoodController;
  readonly demoLoader?: DemoLoaderPort;
  readonly ui?: UiInteractionPort;
  readonly config?: EditorConfig;
}

/**
 * Pure monotonic ticket fence guarding async boot and LoadDemo continuations
 * against stale overwrites and post-dispose mutations.
 */
class ScoreLoadEpochGuard {
  private epoch = 0;
  private disposed = false;

  public next(): number {
    this.epoch += 1;
    return this.epoch;
  }

  public invalidate(): void {
    this.epoch += 1;
  }

  public markDisposed(): void {
    this.disposed = true;
    this.epoch += 1;
  }

  public isCurrent(ticket: number): boolean {
    return !this.disposed && ticket === this.epoch;
  }
}

interface GhostAuditionContext {
  readonly track: AuditionTrack;
  readonly snap: EditorSnapshot;
  readonly originalPlan: PlaybackPlan;
  readonly agentBridge?: AgentBridgePort;
  readonly pbCtrl: PlaybackControlPort;
  readonly pbPlan: PlaybackPlanPort;
}

/**
 * Stateful coordinator encapsulating SD-1 A/B audio audition transitions,
 * clamped playhead seeking, hot-swap vs. loadPlan selection, and idempotent teardown.
 */
class GhostAuditionCoordinator {
  private proposedPlan: PlaybackPlan | null = null;
  private loadedPlanSource: AuditionTrack | null = null;
  private activeAuditionTrack: AuditionTrack = "original";

  public markOriginalLoaded(): void {
    this.loadedPlanSource = "original";
  }

  public resetSource(): void {
    this.loadedPlanSource = null;
  }

  public resolveActivePlan(snap: EditorSnapshot, originalPlan: PlaybackPlan | null): PlaybackPlan | null {
    if (
      snap.posture === "arrange" &&
      snap.ghostDiff?.auditionTrack === "proposed" &&
      this.proposedPlan !== null
    ) {
      return this.proposedPlan;
    }
    return originalPlan;
  }

  public clampSeekSec(currentSec: number, plan: PlaybackPlan): number {
    const maxSec = Math.max(0, plan.totalDurationSec - 0.05);
    if (!Number.isFinite(currentSec) || currentSec < 0) return 0;
    return Math.min(currentSec, maxSec);
  }

  public switchTrack(ctx: GhostAuditionContext): { readonly ok: true } | { readonly ok: false; readonly message: string } {
    ctx.pbCtrl.unlock();
    let targetPlan: PlaybackPlan;

    if (ctx.track === "proposed") {
      if (!ctx.snap.ghostDiff) {
        return { ok: false, message: "No active ghost-diff proposal to audition." };
      }
      if (!this.proposedPlan) {
        if (!ctx.agentBridge) {
          return { ok: false, message: "Agent bridge unavailable for playback audition." };
        }
        const compiled = ctx.agentBridge.compileProposedPlayback(ctx.snap.ghostDiff.proposedScore);
        if (!compiled.ok) {
          return { ok: false, message: compiled.error.message };
        }
        this.proposedPlan = compiled.plan;
      }
      targetPlan = this.proposedPlan;
    } else {
      targetPlan = ctx.originalPlan;
    }

    const rawSec = ctx.snap.activePlayheadFrame?.timeSec ?? ctx.snap.pausedSec ?? 0;
    const seekSec = this.clampSeekSec(rawSec, targetPlan);
    const isPlaying = ctx.pbPlan.getTransportState() === "playing" || ctx.snap.transport === "Playing";

    if (isPlaying) {
      ctx.pbPlan.hotSwapPlan(targetPlan);
    } else {
      ctx.pbPlan.loadPlan(targetPlan);
      void ctx.pbCtrl.play(seekSec);
    }

    this.loadedPlanSource = ctx.track;
    this.activeAuditionTrack = ctx.track;
    return { ok: true };
  }

  public teardown(pbCtrl: PlaybackControlPort): void {
    if (this.loadedPlanSource === "proposed" || this.activeAuditionTrack === "proposed") {
      pbCtrl.stop();
    }
    this.proposedPlan = null;
    this.loadedPlanSource = null;
    this.activeAuditionTrack = "original";
  }
}

/**
 * Adapter Coordinator orchestrating EditorSession, 15 ISP ports, rAF coalescing, hot-swap, and #s= hydration.
 */
export class EditorShell {
  private readonly deps: EditorShellDeps;
  private readonly config: EditorConfig;
  private readonly session: EditorSession;
  private readonly dirtySpec = new RequiresDirtyDiscardConfirmSpec();
  private readonly metrics: EditorMetrics = {
    wasmCallsInRaf: 0,
    wasmCallsInHover: 0,
    verovioRendersOnSpotlight: 0,
    lastRenderDurationMs: 0,
    lastHotEditCompileMs: 0,
    lastKeystrokeToPaintMs: 0,
  };

  private activeInRaf = false;
  private activeInHover = false;
  private activeInSpotlight = false;

  private header!: ChromeHeaderView;
  private banner!: ImportErrorBannerView;
  private warningBanner!: ImportWarningBannerView;
  private tokenView!: import("./onCanvasTokenView").OnCanvasTokenView;
  private emptyView!: EmptyPresetView;
  private viewport!: SheetViewport;
  private leftDock!: ArrangeLeftDockView;
  private rightInspector!: ArrangeRightInspectorView;
  private linterRail!: ChoralLinterRailView;
  private microHud!: CursorMicroHudView;
  private dslStrip!: MiniDslStripView;
  private rehearseDock!: RehearseDockView;
  private timbrePanel!: TimbrePanelView;
  private shareSheet!: ShareSheetView;
  private palette!: CommandPaletteView;
  private shortcutModal!: ShortcutModalView;
  private agentModal!: AgentBridgeModalView;
  private ghostDiffBar!: GhostDiffBarView;
  private barReviewView!: BarReviewOverlayView;
  private ui!: UiInteractionPort;

  private readonly audition = new GhostAuditionCoordinator();
  private readonly demoLoader: DemoLoaderPort;
  private readonly loadEpoch = new ScoreLoadEpochGuard();
  private byokAbort: AbortController | null = null;
  private revertingAuditionError = false;
  private rendered: RenderedScore | null = null;
  private cachedPlan: PlaybackPlan | null = null;
  private planLoadedInPlayback = false;
  private stemBusyTarget: string | null = null;
  private stemStatusText = "";
  private renderRafId: number | null = null;
  private pendingRenderLayout: EngraverLayoutMode | null = null;
  private overflowTimer: ReturnType<typeof setTimeout> | null = null;
  private heroAuditionTimers: ReturnType<typeof setTimeout>[] = [];
  private readonly studioMood: StudioMoodController;
  private unsubs: (() => void)[] = [];
  private disposed = false;

  public constructor(deps: EditorShellDeps) {
    this.deps = deps;
    this.config = deps.config ?? {};
    this.demoLoader = deps.demoLoader ?? createDemoLoader();
    this.studioMood = deps.studioMood ?? new StudioMoodAdapter();
    this.session = EditorSessionFactory.createBooting({
      layoutMode: this.config.layoutMode,
      overflowFlashMs: this.config.overflowFlashMs,
    });
  }

  public snapshot(): EditorSnapshot {
    return this.session.snapshot();
  }

  public getMetrics(): Readonly<EditorMetrics> {
    return Object.freeze({ ...this.metrics });
  }

  public async mount(container: HTMLElement): Promise<void> {
    const hash = this.config.initialHash ?? (typeof window !== "undefined" ? window.location.hash : "");
    const isBareBoot = !(hash && hash.startsWith("#s=")) && !this.config.initialPreset;
    const demoPromise = isBareBoot ? this.demoLoader.load().catch(() => null) : null;

    const dispatch = (action: EditorAction) => this.dispatch(action);
    this.barReviewView = new BarReviewOverlayView({
      onSelectMeasure: (measureId) => dispatch({ type: "SelectBarReviewMeasure", measureId }),
      onClosePopover: () => dispatch({ type: "CloseBarReviewPopover" }),
    });
    this.viewport = new SheetViewport({
      dispatch,
      focusCanvas: () => this.ui.focusCanvas(),
      barReviewView: this.barReviewView,
    });
    this.ui = this.deps.ui ?? new DomFocusAdapter(this.viewport.root);

    const { OnCanvasTokenView } = await import("./onCanvasTokenView");
    if (this.disposed) return;
    this.header = new ChromeHeaderView({
      dispatch,
      focusCanvas: () => this.ui.focusCanvas(),
      initialMood: this.studioMood.current(),
      onSelectMood: (mood) => this.studioMood.apply(mood, true),
    });
    this.banner = new ImportErrorBannerView(dispatch);
    this.warningBanner = new ImportWarningBannerView(dispatch);
    this.tokenView = new OnCanvasTokenView({ dispatch, focusCanvas: () => this.ui.focusCanvas() });
    this.emptyView = new EmptyPresetView(dispatch, this.createHeroAuditionController());
    this.leftDock = new ArrangeLeftDockView({ dispatch, focusCanvas: () => this.ui.focusCanvas() });
    this.linterRail = new ChoralLinterRailView({ dispatch });
    this.microHud = new CursorMicroHudView();
    this.dslStrip = new MiniDslStripView({ dispatch });
    this.rehearseDock = new RehearseDockView({
      dispatch,
      onUnlockAudio: () => this.deps.pbCtrl.unlock(),
    });
    const pbQuality = this.deps.pbQuality;
    this.timbrePanel = new TimbrePanelView(
      pbQuality
        ? {
            dispatch,
            getQualityMode: () => pbQuality.getQualityMode(),
            onSelectQualityMode: (mode) => pbQuality.setQualityMode(mode),
          }
        : { dispatch },
    );
    if (pbQuality) {
      this.timbrePanel.syncQualityMode(pbQuality.getQualityMode());
      this.unsubs.push(pbQuality.onQualityModeChange((mode) => this.timbrePanel.syncQualityMode(mode)));
    }
    this.shareSheet = new ShareSheetView({
      dispatch,
      getStemExportSlot: () => this.resolveStemExportSlot(),
    });
    this.palette = new CommandPaletteView(dispatch);
    this.shortcutModal = new ShortcutModalView(dispatch);
    this.agentModal = new AgentBridgeModalView({
      dispatch,
      onByokSend: (config) => dispatch({ type: "RequestByokCompose", config }),
      onCopyError: (copyableText) => this.copyTextSafely(copyableText, "Validation error copied."),
      onCopyText: (text, label) => this.copyTextSafely(text, `${label} copied.`),
    });
    this.ghostDiffBar = new GhostDiffBarView({ dispatch });

    const app = document.createElement("div");
    app.className = "jiwa-app";
    this.rightInspector = new ArrangeRightInspectorView({
      dispatch,
      focusCanvas: () => this.ui.focusCanvas(),
      linterRail: this.linterRail,
      timbrePanel: this.timbrePanel,
      floatingHost: app,
    });

    const workspace = document.createElement("div");
    workspace.className = "jiwa-workspace";
    workspace.append(this.tokenView.root, this.emptyView.root, this.viewport.root);

    const main = document.createElement("main");
    main.className = "jiwa-main";
    main.append(this.leftDock.root, workspace, this.rightInspector.root);

    app.append(
      this.header.root,
      this.banner.root,
      this.warningBanner.root,
      main,
      this.microHud.root,
      this.dslStrip.root,
      this.rehearseDock.root,
      this.timbrePanel.root,
      this.shareSheet.root,
      this.palette.root,
      this.shortcutModal.root,
      this.ghostDiffBar.root,
      this.barReviewView.popoverRoot,
      this.agentModal.root,
    );
    container.replaceChildren(app);
    this.renderViews(this.session.snapshot());

    if (typeof window !== "undefined") {
      Object.defineProperty(window, "__jiwaMetrics", {
        configurable: true,
        enumerable: true,
        get: () => this.getMetrics(),
      });
      const onKeyDown = (ev: KeyboardEvent) => this.handleKeyDown(ev);
      const onVisibility = () => {
        if (document.visibilityState === "hidden") this.dispatch({ type: "VisibilityHidden" });
      };
      window.addEventListener("keydown", onKeyDown);
      document.addEventListener("visibilitychange", onVisibility);
      this.unsubs.push(
        () => window.removeEventListener("keydown", onKeyDown),
        () => document.removeEventListener("visibilitychange", onVisibility),
      );
    }

    this.unsubs.push(
      this.deps.pbObs.onPlayhead((frame) => {
        this.activeInRaf = true;
        try {
          this.dispatch({ type: "PlayheadTick", frame });
        } finally {
          this.activeInRaf = false;
        }
      }),
      this.deps.pbObs.onRateChange((rateBps) => this.dispatch({ type: "RateChanged", rateBps })),
      this.deps.pbObs.onEnded(() => this.dispatch({ type: "PlaybackEnded" })),
    );

    if (this.deps.barReview) {
      this.unsubs.push(
        this.deps.barReview.subscribe((reviews) => {
          const flat = Object.values(reviews).flat();
          if (flat.length === 0) this.dispatch({ type: "ClearBarReviews" });
          else this.dispatch({ type: "SetBarReviews", items: flat });
        }),
      );
    }

    await Promise.all([this.deps.coreLife.init(), this.deps.engraver.init()]);
    if (this.disposed) return;

    if (this.deps.coreRulePacks) {
      this.dispatch({
        type: "HydrateRulePacks",
        packs: this.deps.coreRulePacks.listRulePacks(),
      });
    }

    if (this.deps.timbreStorage) {
      this.dispatch({
        type: "HydrateStoredCustomTimbres",
        presets: this.deps.timbreStorage.loadCustomTimbres(),
      });
    }

    if (hash && hash.startsWith("#s=")) {
      this.dispatch({ type: "BootWithHash", hash });
    } else if (this.config.initialPreset) {
      this.dispatch({ type: "SelectPreset", preset: this.config.initialPreset });
    } else {
      await this.bootBareWithDemo(demoPromise);
    }
    if (this.disposed) return;

    if (this.deps.barReview) {
      const initialReviews = Object.values(this.deps.barReview.getReviews()).flat();
      if (initialReviews.length > 0) {
        this.dispatch({ type: "SetBarReviews", items: initialReviews });
      }
    }
  }

  public dispatch(action: EditorAction): void {
    if (this.disposed) return;
    if (action.type === "BootToEmpty") {
      this.loadEpoch.invalidate();
    }
    const prevHover = this.activeInHover;
    const prevSpot = this.activeInSpotlight;
    if (action.type === "PointerHoverEvent") this.activeInHover = true;
    if (
      action.type === "SetSpotlight" ||
      action.type === "SetSpotlightByIndex" ||
      action.type === "SetHardSolo" ||
      action.type === "SetHardSoloByIndex" ||
      action.type === "ToggleMissingOne" ||
      action.type === "SetFullMix"
    ) {
      this.activeInSpotlight = true;
    }

    try {
      const t0 = typeof performance !== "undefined" ? performance.now() : 0;
      const { state, effects } = this.session.applyAction(action);
      if (!state.agentModalOpen) {
        this.abortByok();
      }
      this.runEffects(effects, state);
      this.renderViews(this.session.snapshot());
      if (action.type !== "PlayheadTick" && typeof performance !== "undefined") {
        this.metrics.lastKeystrokeToPaintMs = performance.now() - t0;
      }
    } finally {
      this.activeInHover = prevHover;
      this.activeInSpotlight = prevSpot;
    }
  }

  public flushPendingRender(): void {
    if (this.pendingRenderLayout === null) return;
    const mode = this.pendingRenderLayout;
    this.pendingRenderLayout = null;
    if (this.renderRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.renderRafId);
      this.renderRafId = null;
    }
    this.executeRender(mode);
  }

  public dispose(): void {
    this.disposed = true;
    this.loadEpoch.markDisposed();
    this.teardownGhostDiffAudio();
    this.clearHeroAuditionTimers();
    if (this.renderRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.renderRafId);
    }
    if (this.overflowTimer !== null) clearTimeout(this.overflowTimer);
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.deps.files.setDirtyUnloadGuard(false);
    this.deps.pbCtrl.stop();
    this.deps.pbDispose?.dispose();
    this.deps.coreLife.dispose();
    this.deps.engraver.dispose();
  }

  private createHeroAuditionController(): HeroAuditionCallbacks {
    return {
      playProgression: (onEnded) => {
        this.clearHeroAuditionTimers();
        this.deps.pbCtrl.unlock();
        for (const step of HeroAuditionCadence.steps()) {
          const timer = setTimeout(() => {
            if (this.disposed) return;
            this.deps.pbAudition.auditionChord(step.pitches, "soprano");
          }, step.delayMs);
          this.heroAuditionTimers.push(timer);
        }
        const endTimer = setTimeout(() => {
          this.clearHeroAuditionTimers();
          if (!this.disposed) onEnded();
        }, HeroAuditionCadence.totalDurationMs());
        this.heroAuditionTimers.push(endTimer);
      },
      stop: () => this.clearHeroAuditionTimers(),
      playVoice: (role: HeroVoiceRole) => {
        this.deps.pbCtrl.unlock();
        this.deps.pbAudition.auditionChord(HeroAuditionCadence.voicePreview(role), role);
      },
    };
  }

  private clearHeroAuditionTimers(): void {
    for (const timer of this.heroAuditionTimers) {
      clearTimeout(timer);
    }
    this.heroAuditionTimers = [];
  }

  private recordCoreCall(): void {
    if (this.activeInRaf) this.metrics.wasmCallsInRaf += 1;
    if (this.activeInHover) this.metrics.wasmCallsInHover += 1;
  }

  private handleKeyDown(ev: KeyboardEvent): void {
    const snap = this.session.snapshot();
    if (snap.focusScope === "Canvas" && this.ui.isEditingTextInput(ev.target)) {
      return;
    }
    if (snap.focusScope === "Canvas" && ev.target instanceof HTMLElement) {
      const inputType = ev.target instanceof HTMLInputElement ? ev.target.type : "";
      if (NativeControlKeyGuard.classifyCanvasTargetKey(ev.target.tagName, inputType, ev) === "passthrough") {
        return;
      }
    }
    if (
      ev.key === "Escape" &&
      snap.focusScope === "Canvas" &&
      !snap.shortcutModalOpen &&
      snap.activeBarReviewMeasureId !== null
    ) {
      ev.preventDefault();
      this.dispatch({ type: "CloseBarReviewPopover" });
      return;
    }
    if (
      ev.key === "Escape" &&
      snap.focusScope === "Canvas" &&
      !snap.shortcutModalOpen &&
      snap.activePopover !== "none"
    ) {
      ev.preventDefault();
      this.dispatch({ type: "CloseActivePopover" });
      return;
    }
    const intent = KeyIntentPolicy.resolve(
      {
        key: ev.key,
        code: ev.code,
        shiftKey: ev.shiftKey,
        ctrlKey: ev.ctrlKey,
        metaKey: ev.metaKey,
        altKey: ev.altKey,
      },
      {
        posture: snap.posture,
        substate: snap.substate,
        focusScope: snap.focusScope,
        readOnlyHashLock: snap.rehearsal.readOnlyHashLock,
        shortcutModalOpen: snap.shortcutModalOpen,
      },
    );
    if (!intent) return;
    ev.preventDefault();
    if ("reason" in intent && intent.type === "RejectedInRehearse") {
      this.header.announce(intent.reason, "polite");
      return;
    }
    if (intent.type === "PlayToggle" || intent.type === "PlayFromStart") {
      this.deps.pbCtrl.unlock();
    }
    this.dispatch(intent);
  }

  private runEffects(effects: readonly EditorEffect[], snap: EditorSnapshot): void {
    for (const eff of effects) {
      switch (eff.type) {
        case "HydrateRehearsalLink": {
          this.loadEpoch.invalidate();
          this.teardownGhostDiffAudio();
          this.recordCoreCall();
          const res = this.deps.coreInterop.decodeRehearsalLink(eff.hash);
          if (res.ok) {
            this.resetCachedPlanAndStemStatus();
            this.dispatch({
              type: "BootSucceeded",
              score: res.score,
              history: res.history ?? this.deps.coreQuery.getHistoryMeta(),
              diagnostics: res.diagnostics ?? this.deps.coreQuery.lint(),
              linkParams: res.params,
            });
          } else {
            this.dispatch({ type: "BootFailed", message: res.error.message });
            this.dispatch({ type: "BootToEmpty" });
          }
          break;
        }
        case "CreateEnsemblePreset": {
          this.loadEpoch.invalidate();
          this.teardownGhostDiffAudio();
          this.recordCoreCall();
          const res = this.deps.corePersist.newPreset(eff.preset);
          this.handleCoreResult("preset", res);
          break;
        }
        case "LoadDemo": {
          this.teardownGhostDiffAudio();
          this.deps.pbCtrl.stop();
          const ticket = this.loadEpoch.next();
          const cached = this.demoLoader.peekCached?.();
          if (cached && cached.trim().length > 0) {
            this.recordCoreCall();
            this.handleCoreResult("load", this.deps.corePersist.loadJson(cached));
            break;
          }
          void this.handleLoadDemo(ticket);
          break;
        }
        case "DispatchCommand": {
          this.recordCoreCall();
          const res = this.deps.coreCmd.dispatch(eff.command);
          this.handleCoreResult(eff.origin, res);
          break;
        }
        case "DispatchTimbreCommand": {
          this.recordCoreCall();
          const res = this.deps.coreCmd.dispatch(eff.command);
          this.handleCoreResult("timbre", res);
          break;
        }
        case "PersistCustomTimbres":
          this.deps.timbreStorage?.saveCustomTimbres(eff.presets);
          break;
        case "DispatchDslStrip": {
          this.recordCoreCall();
          const res = this.deps.coreCmd.parseDslAndApply(eff.request);
          this.handleCoreResult("dsl", res, undefined, eff.advanceBar);
          break;
        }
        case "UndoCommand":
          this.teardownGhostDiffAudio();
          this.recordCoreCall();
          this.handleCoreResult("edit", this.deps.coreCmd.undo());
          break;
        case "RedoCommand":
          this.teardownGhostDiffAudio();
          this.recordCoreCall();
          this.handleCoreResult("edit", this.deps.coreCmd.redo());
          break;
        case "SaveJson": {
          this.recordCoreCall();
          this.deps.files.downloadTextFile("score.jiwa.json", this.deps.corePersist.exportJson(), "application/json");
          const cleanHistory = this.deps.corePersist.markClean();
          this.dispatch({ type: "SaveSucceeded", history: cleanHistory });
          break;
        }
        case "ExportMusicXml":
          this.recordCoreCall();
          this.deps.files.downloadTextFile("score.musicxml", this.deps.coreInterop.exportMusicXml(), "application/xml");
          break;
        case "PickAndLoadJson":
          if (this.dirtySpec.isSatisfiedBy(snap.history) && !this.ui.confirmDiscardUnsaved()) break;
          this.loadEpoch.invalidate();
          this.teardownGhostDiffAudio();
          this.deps.pbCtrl.stop();
          void this.handlePickedJson();
          break;
        case "PickAndImportMusicXml":
          if (this.dirtySpec.isSatisfiedBy(snap.history) && !this.ui.confirmDiscardUnsaved()) break;
          this.loadEpoch.invalidate();
          this.teardownGhostDiffAudio();
          this.deps.pbCtrl.stop();
          void this.handlePickedMusicXml();
          break;
        case "EncodeAndCopyRehearsalLink": {
          this.recordCoreCall();
          const enc = this.deps.coreInterop.encodeRehearsalLink(eff.params);
          if (enc.ok) {
            const baseOriginPath =
              typeof window !== "undefined" && window.location.origin && window.location.origin !== "null"
                ? `${window.location.origin}${window.location.pathname}`
                : "";
            const url = buildRehearsalShareUrl(baseOriginPath, enc.hash, this.studioMood.current());
            const label = eff.label ?? "Rehearsal link";
            this.dispatch({ type: "RecordShareLink", url, label });
            try {
              void Promise.resolve(this.deps.files.copyToClipboard(url)).catch(() => false);
            } catch {
              // Clipboard failure must never block synchronous readout or emit unhandled rejections.
            }
            this.header.announce(`${label} copied.`, "polite");
          } else if (enc.error.code === "ErrPayloadTooLarge") {
            this.deps.files.downloadTextFile("score.jiwa.json", this.deps.corePersist.exportJson(), "application/json");
            this.header.announce("Score too large for URL; downloaded .jiwa.json instead.", "polite");
          }
          break;
        }
        case "CompileAndHotSwapPlan": {
          this.recordCoreCall();
          const t0 = typeof performance !== "undefined" ? performance.now() : 0;
          const nextPlan = this.deps.coreQuery.compilePlayback();
          if (typeof performance !== "undefined") this.metrics.lastHotEditCompileMs = performance.now() - t0;
          this.cachedPlan = nextPlan;
          this.deps.pbPlan.hotSwapPlan(nextPlan);
          this.planLoadedInPlayback = true;
          this.audition.markOriginalLoaded();
          break;
        }
        case "CoalescedRenderScore":
          this.scheduleRender(eff.layoutMode);
          break;
        case "RenderOverlay":
          if (this.rendered) {
            this.viewport.renderOverlays(
              OverlayProjector.project(snap, this.rendered, this.audition.resolveActivePlan(snap, this.cachedPlan)),
            );
          }
          break;
        case "UpdatePlayheadFastPath":
          if (this.rendered) {
            this.viewport.updatePlayhead(
              PlayheadInterpolationStrategy.project(
                eff.frame,
                this.rendered,
                this.audition.resolveActivePlan(snap, this.cachedPlan),
                snap.transport === "Paused",
                resolvePreferredPlayheadStaffId(snap),
              ),
            );
          }
          break;
        case "ScrollEventIntoView": {
          const hit = this.rendered?.events.get(eff.eventId);
          if (hit) this.viewport.scrollToPoint(hit.pageIndex, hit.bbox.y);
          break;
        }
        case "SyncUnlockAudio":
          this.deps.pbCtrl.unlock();
          break;
        case "StartPlayback": {
          const originalPlan = this.ensureCachedPlan();
          const plan = this.audition.resolveActivePlan(snap, originalPlan) ?? originalPlan;
          if (!this.planLoadedInPlayback) {
            this.deps.pbPlan.loadPlan(plan);
            this.planLoadedInPlayback = true;
            if (plan === originalPlan) this.audition.markOriginalLoaded();
          }
          void this.deps.pbCtrl.play(eff.fromSec);
          break;
        }
        case "PausePlayback":
          this.deps.pbCtrl.pause();
          break;
        case "StopPlayback":
          this.deps.pbCtrl.stop();
          break;
        case "AuditionChord":
          this.deps.pbAudition.auditionChord(eff.pitches, eff.partRole, eff.timbre);
          break;
        case "SyncMixState":
          this.deps.pbRehearse.setMixState(eff.mixState);
          if (this.rendered && snap.score) {
            const staffN = snap.posture === "rehearse"
              ? snap.rehearsal.resolveSpotlightStaffN(snap.score, this.rendered.staffNByStaffId)
              : null;
            this.viewport.setSpotlightStaff(staffN);
          }
          break;
        case "SyncSpotlightCssAttr":
          this.viewport.setSpotlightStaff(eff.staffN);
          break;
        case "SyncLoopBracket":
          this.deps.pbRehearse.setLoopBracket(eff.loop);
          break;
        case "SyncTempoTrainer":
          this.deps.pbRehearse.setTempoTrainer(eff.config);
          break;
        case "SyncStagePosition":
          this.deps.pbRehearse.setStagePosition(eff.partId, eff.position);
          break;
        case "SyncUnloadGuard":
          this.deps.files.setDirtyUnloadGuard(eff.isDirty);
          break;
        case "ClearLocationHash":
          this.ui.clearLocationHash();
          break;
        case "FocusCanvas":
          this.ui.focusCanvas();
          break;
        case "FocusScopeElement":
          if (eff.scope === "MiniDslStrip") this.dslStrip.focus(eff.stripMode ?? "note");
          else if (eff.scope === "CommandPalette") this.palette.focus();
          else if (eff.scope === "AgentModal") this.agentModal.focus();
          break;
        case "CopyAgentPrompt":
          this.copyTextSafely(eff.packet.text, "Prompt copied.");
          break;
        case "ValidateAgentReply": {
          if (!this.deps.agentBridge) {
            this.dispatch({
              type: "AgentValidationFailed",
              error: AgentErrorVO.create("bridge", "ErrBridgeUnavailable", "Agent bridge is not configured.").toDTO(),
            });
            break;
          }
          const res = this.deps.agentBridge.validateReply({
            currentScore: eff.currentScore,
            proposal: eff.proposal,
            activeRulePack: eff.activeRulePack,
            customRulePackJson: eff.customRulePackJson,
          });
          if (res.ok) this.dispatch({ type: "AgentValidationSucceeded", result: res });
          else this.dispatch({ type: "AgentValidationFailed", error: res.error });
          break;
        }
        case "ComposeWithByok":
          this.runByokCompose(eff.promptText, eff.config);
          break;
        case "SyncGhostAuditionTrack": {
          if (this.revertingAuditionError) {
            this.revertingAuditionError = false;
            break;
          }
          const res = this.audition.switchTrack({
            track: eff.track,
            snap,
            originalPlan: this.ensureCachedPlan(),
            agentBridge: this.deps.agentBridge,
            pbCtrl: this.deps.pbCtrl,
            pbPlan: this.deps.pbPlan,
          });
          if (!res.ok) {
            this.header.announce(res.message, "assertive");
            if (eff.track === "proposed" && snap.ghostDiff?.auditionTrack === "proposed") {
              this.revertingAuditionError = true;
              try {
                this.dispatch({ type: "ToggleGhostAudition" });
              } finally {
                this.revertingAuditionError = false;
              }
            }
          }
          break;
        }
        case "TeardownGhostDiffAudio":
          this.teardownGhostDiffAudio();
          break;
        case "CommitGhostCommands": {
          this.teardownGhostDiffAudio();
          this.recordCoreCall();
          const res = this.deps.coreCmd.dispatch({
            type: "BatchCommand",
            commands: [...eff.commands],
            ...(eff.label ? { label: eff.label } : {}),
          });
          this.handleCoreResult("ghost-accept", res);
          break;
        }
        case "CommitGhostFullScore": {
          this.loadEpoch.invalidate();
          this.teardownGhostDiffAudio();
          this.recordCoreCall();
          const res = this.deps.corePersist.loadJson(eff.scoreJson);
          this.handleCoreResult("ghost-accept", res);
          break;
        }
        case "TriggerOverflowFlash":
          if (this.overflowTimer !== null) clearTimeout(this.overflowTimer);
          this.overflowTimer = setTimeout(() => this.dispatch({ type: "DismissError" }), eff.durationMs);
          break;
        case "ApplyRulePack": {
          if (!this.deps.coreRulePacks) break;
          this.recordCoreCall();
          const res = this.deps.coreRulePacks.setRulePack(eff.request);
          if (res.ok) {
            this.dispatch({
              type: "RulePackApplied",
              activePack: res.activePack,
              diagnostics: res.diagnostics,
            });
          } else {
            this.dispatch({
              type: "RulePackFailed",
              error: res.error,
              activePack: res.activePack,
              diagnostics: res.diagnostics,
            });
          }
          break;
        }
        case "AnnouncePolite":
          this.header.announce(eff.message, "polite");
          break;
        case "AnnounceAssertive":
          this.header.announce(eff.message, "assertive");
          break;
      }
    }
  }

  private async bootBareWithDemo(demoPromise: Promise<string | null> | null): Promise<void> {
    const ticket = this.loadEpoch.next();
    const demoJson = demoPromise ? await demoPromise : null;
    if (!this.loadEpoch.isCurrent(ticket)) return;
    if (!demoJson || demoJson.trim().length === 0) {
      this.dispatch({ type: "BootToEmpty" });
      return;
    }
    this.recordCoreCall();
    const res = this.deps.corePersist.loadJson(demoJson);
    if (!res.ok) {
      this.dispatch({ type: "BootToEmpty" });
      return;
    }
    this.handleCoreResult("load", res);
    this.ui.focusCanvas();
  }

  private async handleLoadDemo(ticket: number): Promise<void> {
    try {
      const json = await this.demoLoader.load();
      if (!this.loadEpoch.isCurrent(ticket)) return;
      this.recordCoreCall();
      this.handleCoreResult("load", this.deps.corePersist.loadJson(json));
    } catch (err: unknown) {
      if (!this.loadEpoch.isCurrent(ticket)) return;
      const message = err instanceof Error && err.message ? err.message : "Failed to load demo score.";
      this.dispatch({
        type: "DispatchFailed",
        error: { code: "ErrInvalidScore", message },
      });
    }
  }

  private async handlePickedJson(): Promise<void> {
    try {
      const f = await this.deps.files.pickBinaryFile(JIWA_JSON_FILE_ACCEPT);
      if (!f || this.disposed) return;
      const content = new TextDecoder("utf-8", { fatal: true }).decode(f.bytes);
      this.recordCoreCall();
      this.handleCoreResult("load", this.deps.corePersist.loadJson(content));
    } catch (err: unknown) {
      this.dispatchFileError(err, "ErrInvalidScore");
    }
  }

  private async handlePickedMusicXml(): Promise<void> {
    try {
      const f = await this.deps.files.pickBinaryFile(MUSICXML_FILE_ACCEPT);
      if (!f || this.disposed) return;
      this.recordCoreCall();
      const res = this.deps.coreInterop.importMusicXml(f.bytes);
      this.handleCoreResult("load", res, res.warnings);
    } catch (err: unknown) {
      this.dispatchFileError(err, "ErrUnsupportedMusicXML");
    }
  }

  private dispatchFileError(err: unknown, fallbackCode: "ErrInvalidScore" | "ErrUnsupportedMusicXML"): void {
    if (this.disposed) return;
    this.dispatch({
      type: "DispatchFailed",
      error: ImportFilePolicy.toDomainError(err, fallbackCode),
    });
  }

  private teardownGhostDiffAudio(): void {
    this.abortByok();
    this.audition.teardown(this.deps.pbCtrl);
    this.planLoadedInPlayback = false;
  }

  private abortByok(): void {
    if (this.byokAbort) {
      this.byokAbort.abort();
      this.byokAbort = null;
    }
  }

  private copyTextSafely(text: string, successMessage: string): void {
    try {
      void Promise.resolve(this.deps.files.copyToClipboard(text))
        .then((ok) => {
          if (!this.disposed && ok) this.header.announce(successMessage, "polite");
        })
        .catch(() => false);
    } catch {
      // Clipboard failure must never emit unhandled rejections.
    }
  }

  private runByokCompose(promptText: string, config: ByokProviderConfig): void {
    if (!this.deps.agentBridge?.composeWithByok) {
      this.dispatch({
        type: "ByokComposeFailed",
        error: AgentErrorVO.create("bridge", "ErrByokUnavailable", "BYOK compose adapter is not configured.").toDTO(),
      });
      return;
    }
    this.abortByok();
    const controller = new AbortController();
    this.byokAbort = controller;

    void this.deps.agentBridge
      .composeWithByok({ promptText, config, signal: controller.signal })
      .then((res) => {
        if (this.disposed || this.byokAbort !== controller || controller.signal.aborted) return;
        this.byokAbort = null;
        if (res.ok) this.dispatch({ type: "ByokComposeSucceeded", replyText: res.replyText });
        else this.dispatch({ type: "ByokComposeFailed", error: res.error });
      })
      .catch((err: unknown) => {
        if (this.disposed || this.byokAbort !== controller || controller.signal.aborted) return;
        this.byokAbort = null;
        const msg = err instanceof Error ? err.message : String(err);
        this.dispatch({
          type: "ByokComposeFailed",
          error: AgentErrorVO.create("bridge", "ErrByokNetwork", msg).toDTO(),
        });
      });
  }

  private resetCachedPlanAndStemStatus(): void {
    this.cachedPlan = null;
    this.planLoadedInPlayback = false;
    this.audition.resetSource();
    this.stemStatusText = "";
  }

  private ensureCachedPlan(): PlaybackPlan {
    if (this.cachedPlan === null) {
      this.recordCoreCall();
      this.cachedPlan = this.deps.coreQuery.compilePlayback();
      this.planLoadedInPlayback = false;
    }
    return this.cachedPlan;
  }

  private resolveStemExportSlot(): ShareSheetStemExportSlot | null {
    if (!this.deps.stemExporter) return null;
    return {
      enabled: true,
      busyTarget: this.stemBusyTarget,
      statusText: this.stemStatusText,
      onExportFull: () => this.handleStemExport(null, null),
      onExportPart: (partId, slug) => this.handleStemExport(partId, slug),
    };
  }

  private handleStemExport(partId: string | null, slug: string | null): void {
    if (this.disposed || !this.deps.stemExporter || this.stemBusyTarget !== null) return;
    const snap = this.session.snapshot();
    if (!snap.score) return;

    const target = partId === null
      ? StemExportTarget.full(snap.score.metadata.title)
      : StemExportTarget.part(snap.score.metadata.title, partId, slug ?? partId);

    this.stemBusyTarget = target.busyKey();
    this.stemStatusText = `Rendering ${target.filename()}...`;
    this.shareSheet.render(snap);

    try {
      const plan = this.ensureCachedPlan();
      const req = target.toExportRequest(plan, snap.rehearsal);
      const res = this.deps.stemExporter.renderStem(req);
      this.deps.files.downloadTextFile(target.filename(), res.wavBytes, "audio/wav");
      this.stemStatusText = target.downloadedStatus();
    } catch (err: unknown) {
      this.stemStatusText = err instanceof Error && err.message
        ? `Export failed: ${err.message}`
        : "Export failed.";
    } finally {
      this.stemBusyTarget = null;
      this.shareSheet.render(this.session.snapshot());
    }
  }

  private handleCoreResult(
    origin: "edit" | "chord-stack" | "chord-entry" | "voice" | "dsl" | "preset" | "load" | "grace-tuplet" | "timbre" | "ghost-accept",
    res: ReturnType<ScoreCorePort["dispatch"]>,
    warnings?: readonly import("../../contracts").MusicXMLWarning[],
    advanceBar?: boolean,
  ): void {
    if (res.ok) {
      this.resetCachedPlanAndStemStatus();
      const score: ScoreDTO = res.fullScore ?? this.deps.coreQuery.getScore();
      this.dispatch({
        type: "DispatchSucceeded",
        origin,
        score,
        history: res.history,
        diagnostics: res.diagnostics,
        createdEventId: res.createdEventId,
        warnings,
        advanceStripBar: advanceBar,
      });
    } else {
      this.dispatch({
        type: "DispatchFailed",
        error: res.error,
        dslError: res.dslError,
        history: res.history,
      });
    }
  }

  private scheduleRender(layoutMode: EngraverLayoutMode): void {
    this.pendingRenderLayout = layoutMode;
    if (typeof requestAnimationFrame !== "function") {
      this.flushPendingRender();
      return;
    }
    if (this.renderRafId !== null) return;
    this.renderRafId = requestAnimationFrame(() => {
      this.renderRafId = null;
      this.flushPendingRender();
    });
  }

  private executeRender(layoutMode: EngraverLayoutMode): void {
    const snap = this.session.snapshot();
    if (!snap.score) return;
    if (this.activeInSpotlight) this.metrics.verovioRendersOnSpotlight += 1;
    const vw = this.config.viewportWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1200);
    const scale = this.config.scale ?? (vw <= 767 ? 32 : 40);
    let rendered: RenderedScore;
    try {
      rendered = this.deps.engraver.render(snap.score, {
        pageWidthPx: this.config.pageWidthPx ?? Math.min(1000, vw - 48),
        scale,
        layoutMode,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.dispatch({ type: "DispatchFailed", error: { code: "ErrInvalidScore", message } });
      return;
    }
    this.rendered = rendered;
    this.metrics.lastRenderDurationMs = rendered.renderDurationMs;
    this.viewport.mountPages(rendered);
    const staffN = snap.posture === "rehearse"
      ? snap.rehearsal.resolveSpotlightStaffN(snap.score, rendered.staffNByStaffId)
      : null;
    this.viewport.setSpotlightStaff(staffN);
    this.viewport.renderOverlays(
      OverlayProjector.project(snap, rendered, this.audition.resolveActivePlan(snap, this.cachedPlan)),
    );
    this.viewport.renderBarReviews(snap);
  }

  private renderViews(snap: EditorSnapshot): void {
    this.header.render(snap);
    this.banner.render(snap);
    this.warningBanner.render(snap);
    this.tokenView.render(snap);
    this.viewport.renderScoreHeader(snap);
    this.viewport.renderBarReviews(snap);
    this.emptyView.render(snap);
    this.leftDock.render(snap);
    this.rightInspector.render(snap);
    this.microHud.render(snap);
    this.dslStrip.render(snap);
    this.rehearseDock.render(snap);
    this.shareSheet.render(snap);
    this.palette.render(snap);
    this.shortcutModal.render(snap);
    this.ghostDiffBar.render(snap);
    this.agentModal.render(snap);
  }
}
