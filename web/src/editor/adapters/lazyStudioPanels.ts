import type { PlaybackPlan, StemExportRequest, StemExportResult } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import type { PlaybackAuditionPort, PlaybackControlPort, StudioRenderPort } from "../domain/ports";
import type { RehearsalState } from "../domain/rehearsalState";
import type { SustainabilityRailSponsorConfig } from "../domain/sustainabilityRailPolicy";
import type { HeroAuditionController, HeroAuditionRuntime } from "./heroAuditionController";
import type { DockableStudioRenderPanel, DockableSustainabilityRail } from "./arrangeRightInspectorView";

import type {
  EditorLocalSoundFontMetadata, EditorPlaybackQualityMode,
  EditorPlaybackQualityPort, EditorSoundEnginePort, EditorSoundEngineStatus,
} from "./editorSoundEnginePort";
export type * from "./editorSoundEnginePort";
export interface ShareSheetStemExportSlot {
  readonly enabled: boolean;
  readonly busyTarget: string | null;
  readonly statusText: string;
  readonly onExportFull: () => void;
  readonly onExportPart: (partId: string, slug: string) => void;
}
export interface StemExportTargetLike {
  busyKey(): string;
  filename(): string;
  toExportRequest(plan: PlaybackPlan, rehearsal: RehearsalState): StemExportRequest;
  downloadedStatus(): string;
}
export interface StemExportTargetFactoryLike {
  full(scoreTitle: string): StemExportTargetLike;
  part(scoreTitle: string, partId: string, partSlug: string): StemExportTargetLike;
}
export interface RenderableView { readonly root: HTMLElement; render(snap: EditorSnapshot): void; }
export interface FocusableView extends RenderableView { focus(): void; }
export interface MiniDslFocusableView extends RenderableView { focus(mode: "note" | "lyric"): void; }
export interface RightInspectorHandle extends RenderableView { attachTimbrePanel(panel: RenderableView | null): void; }
export interface TimbrePanelHandle extends RenderableView {
  syncQualityMode(mode: EditorPlaybackQualityMode): void;
  syncSoundEngineStatus?(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null): void;
}
export interface ArrangePanelBundle {
  readonly leftDock: RenderableView;
  readonly rightInspector: RightInspectorHandle;
  readonly tokenView: RenderableView;
  readonly microHud: RenderableView;
  readonly dslStrip: MiniDslFocusableView;
  readonly ghostDiffBar: RenderableView;
  readonly directionEditor?: FocusableView;
  readonly studioRenderPanel?: DockableStudioRenderPanel;
  readonly sustainabilityRail?: DockableSustainabilityRail;
}
export interface ShareSheetBundle {
  readonly view: RenderableView;
  readonly stemExportTarget: StemExportTargetFactoryLike;
}
export type LazyPanelSlotName =
  | "arrange" | "agentModal" | "timbrePanel" | "shareSheet" | "commandPalette" | "shortcutModal" | "emptyPreset";
export type DeferredFocusScope = "CommandPalette" | "AgentModal" | "MiniDslStrip" | "InlineTokenEditor";

/** Immutable Value Object guarding deferred focus requests against post-Escape focus theft. */
export class DeferredFocusIntent {
  public readonly scope: DeferredFocusScope; public readonly stripMode: "note" | "lyric";
  private constructor(scope: DeferredFocusScope, stripMode: "note" | "lyric") {
    this.scope = scope; this.stripMode = stripMode; Object.freeze(this);
  }
  public static create(scope: DeferredFocusScope, stripMode: "note" | "lyric" = "note"): DeferredFocusIntent {
    return new DeferredFocusIntent(scope, stripMode);
  }
  public ownerSlot(): LazyPanelSlotName {
    return this.scope === "CommandPalette" ? "commandPalette" : this.scope === "AgentModal" ? "agentModal" : "arrange";
  }
  public matchesSnapshot(snap: EditorSnapshot): boolean { return snap.focusScope === this.scope; }
}
/** Pure single-flight state coordinator with rising-edge anti-retry-storm gating & post-dispose cancellation. */
export class SingleFlightSlot<T> {
  private value: T | null = null; private inFlight: Promise<void> | null = null;
  private wasNeeded = false; private failedOnCurrentDemand = false; private disposed = false;
  public constructor(public readonly name: LazyPanelSlotName) {}
  public isLoaded(): boolean { return this.value !== null; }
  public get(): T | null { return this.value; }
  public pending(): Promise<void> | null { return this.inFlight; }
  public markDisposed(): void { this.disposed = true; this.inFlight = null; }
  public evaluateDemand(needed: boolean): boolean {
    if (this.disposed) return false;
    if (!needed) { this.wasNeeded = false; this.failedOnCurrentDemand = false; return false; }
    if (this.value !== null || this.inFlight !== null) { this.wasNeeded = true; return false; }
    if (this.failedOnCurrentDemand && this.wasNeeded) return false;
    this.wasNeeded = true; return true;
  }
  public startLoad(load: () => Promise<T>, onResolved: (loaded: T) => void, onRejected: (slot: LazyPanelSlotName, error: unknown) => void): Promise<void> {
    if (this.inFlight !== null) return this.inFlight;
    const run = load()
      .then((loaded) => { if (!this.disposed) { this.value = loaded; this.failedOnCurrentDemand = false; onResolved(loaded); } })
      .catch((error: unknown) => { if (!this.disposed) { this.failedOnCurrentDemand = true; onRejected(this.name, error); } })
      .finally(() => { if (this.inFlight === run) this.inFlight = null; });
    this.inFlight = run;
    return run;
  }
}

export interface LazyPanelAnchors {
  readonly leftDock: Comment;
  readonly rightInspector: Comment;
  readonly tokenView: Comment;
  readonly emptyPreset: Comment;
  readonly microHud: Comment;
  readonly dslStrip: Comment;
  readonly timbrePanel: Comment;
  readonly shareSheet: Comment;
  readonly commandPalette: Comment;
  readonly shortcutModal: Comment;
  readonly ghostDiffBar: Comment;
  readonly agentModal: Comment;
  readonly directionEditor?: Comment;
}

export function createLazyPanelAnchors(): LazyPanelAnchors {
  const c = (name: string) => document.createComment(`jiwa-anchor:${name}`);
  return {
    leftDock: c("left-dock"), rightInspector: c("right-inspector"), tokenView: c("token-view"),
    emptyPreset: c("empty-preset"), microHud: c("micro-hud"), dslStrip: c("dsl-strip"),
    timbrePanel: c("timbre-panel"), shareSheet: c("share-sheet"), commandPalette: c("command-palette"),
    shortcutModal: c("shortcut-modal"), ghostDiffBar: c("ghost-diff-bar"), agentModal: c("agent-modal"),
    directionEditor: c("direction-editor"),
  };
}

export interface LazyPanelLoaderMap {
  readonly arrange: () => Promise<ArrangePanelBundle>;
  readonly agentModal: () => Promise<FocusableView>;
  readonly timbrePanel: () => Promise<TimbrePanelHandle>;
  readonly shareSheet: () => Promise<ShareSheetBundle>;
  readonly commandPalette: () => Promise<FocusableView>;
  readonly shortcutModal: () => Promise<RenderableView>;
  readonly emptyPreset: () => Promise<RenderableView>;
}

export interface LazyStudioPanelsDeps {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
  readonly getLatestSnapshot: () => EditorSnapshot;
  readonly getStemExportSlot: () => ShareSheetStemExportSlot | null;
  readonly copyTextSafely: (text: string, successMessage: string) => void;
  readonly floatingHost: HTMLElement;
  readonly anchors: LazyPanelAnchors;
  readonly pbCtrl: PlaybackControlPort;
  readonly pbAudition: PlaybackAuditionPort;
  readonly pbQuality?: EditorPlaybackQualityPort;
  readonly pbSoundEngine?: EditorSoundEnginePort;
  readonly heroAuditionRuntime?: HeroAuditionRuntime;
  readonly ensureMcpReady?: () => Promise<void>;
  readonly studioRenderPort?: StudioRenderPort;
  readonly exportStudioRenderWav?: () => Promise<StemExportResult>;
  readonly stopScorePlayback?: () => void;
  readonly startScorePlayback?: () => void;
  readonly downloadAudioFile?: (filename: string, bytes: Uint8Array, mimeType: string) => void;
  readonly getViewportWidth?: () => number;
  readonly isSharedRehearsalLink?: () => boolean;
  readonly runtimeSponsorConfig?: SustainabilityRailSponsorConfig | null;
  readonly loaders?: Partial<LazyPanelLoaderMap>;
  readonly onLoadError?: (slot: LazyPanelSlotName, error: unknown) => void;
}

export interface LazyStudioPanelsCoordinator {
  render(snap: EditorSnapshot): void;
  requestFocus(scope: DeferredFocusScope, stripMode?: "note" | "lyric"): void;
  whenSettled(): Promise<void>;
  dispose(): void;
}

const SLOT_DEMAND: Readonly<Record<LazyPanelSlotName, (snap: EditorSnapshot) => boolean>> = {
  arrange: (s) => (s.posture === "arrange" && s.score !== null) || s.focusScope === "MiniDslStrip" || s.directionEditor !== null,
  agentModal: (s) => s.agentModalOpen || s.focusScope === "AgentModal",
  timbrePanel: (s) => s.timbrePanelOpen,
  shareSheet: (s) => s.activePopover === "share-sheet" && s.score !== null,
  commandPalette: (s) => s.focusScope === "CommandPalette",
  shortcutModal: (s) => s.shortcutModalOpen,
  emptyPreset: (s) => s.substate === "EmptyPresetPicker",
};

function insertBeforeAnchor(node: HTMLElement, anchor: Comment): void {
  anchor.parentNode?.insertBefore(node, anchor);
}

/**
 * 7-slot lazy UI coordinator managing dynamic imports, comment-anchor insertion,
 * bidirectional Timbre/Arrange docking (ac27), deferred focus, and disposal cleanup.
 */
export class LazyStudioPanels implements LazyStudioPanelsCoordinator {
  private readonly deps: LazyStudioPanelsDeps;
  private readonly loaders: LazyPanelLoaderMap;
  private readonly arrangeSlot = new SingleFlightSlot<ArrangePanelBundle>("arrange");
  private readonly agentModalSlot = new SingleFlightSlot<FocusableView>("agentModal");
  private readonly timbreSlot = new SingleFlightSlot<TimbrePanelHandle>("timbrePanel");
  private readonly shareSheetSlot = new SingleFlightSlot<ShareSheetBundle>("shareSheet");
  private readonly commandPaletteSlot = new SingleFlightSlot<FocusableView>("commandPalette");
  private readonly shortcutModalSlot = new SingleFlightSlot<RenderableView>("shortcutModal");
  private readonly emptyPresetSlot = new SingleFlightSlot<RenderableView>("emptyPreset");
  private pendingFocus: DeferredFocusIntent | null = null;
  private pbQualityUnsub: (() => void) | null = null;
  private pbSoundEngineUnsub: (() => void) | null = null;
  private heroAudition: HeroAuditionController | null = null;
  private disposed = false;

  public constructor(deps: LazyStudioPanelsDeps) {
    this.deps = deps;
    this.loaders = { ...this.createDefaultLoaders(), ...deps.loaders };
  }

  public render(snap: EditorSnapshot): void {
    if (this.disposed) return;

    const a = this.deps.anchors;
    this.driveSlot(this.arrangeSlot, snap, this.loaders.arrange, (b) => this.mountArrange(b));
    this.driveSlot(this.agentModalSlot, snap, this.loaders.agentModal, (v) =>
      this.mountSingle(v, a.agentModal, "agentModal")
    );
    this.driveSlot(this.timbreSlot, snap, this.loaders.timbrePanel, (v) => this.mountTimbre(v));
    this.driveSlot(this.shareSheetSlot, snap, this.loaders.shareSheet, (b) =>
      this.mountSingle(b.view, a.shareSheet, "shareSheet")
    );
    this.driveSlot(this.commandPaletteSlot, snap, this.loaders.commandPalette, (v) =>
      this.mountSingle(v, a.commandPalette, "commandPalette")
    );
    this.driveSlot(this.shortcutModalSlot, snap, this.loaders.shortcutModal, (v) =>
      this.mountSingle(v, a.shortcutModal, "shortcutModal")
    );
    this.driveSlot(this.emptyPresetSlot, snap, this.loaders.emptyPreset, (v) =>
      this.mountSingle(v, a.emptyPreset, "emptyPreset")
    );

    const arrange = this.arrangeSlot.get();
    if (arrange) this.renderArrangeBundle(arrange, snap);
    else this.timbreSlot.get()?.render(snap);

    this.emptyPresetSlot.get()?.render(snap);
    this.shareSheetSlot.get()?.view.render(snap);
    this.commandPaletteSlot.get()?.render(snap);
    this.shortcutModalSlot.get()?.render(snap);
    this.agentModalSlot.get()?.render(snap);
  }

  public renderShareSheetIfLoaded(snap: EditorSnapshot): void {
    if (!this.disposed) this.shareSheetSlot.get()?.view.render(snap);
  }

  public createStemExportTarget(
    scoreTitle: string,
    partId: string | null,
    slug: string | null
  ): StemExportTargetLike | null {
    const factory = this.shareSheetSlot.get()?.stemExportTarget;
    if (!factory) return null;
    return partId === null ? factory.full(scoreTitle) : factory.part(scoreTitle, partId, slug ?? partId);
  }

  public requestFocus(scope: DeferredFocusScope, stripMode: "note" | "lyric" = "note"): void {
    if (this.disposed) return;
    const intent = DeferredFocusIntent.create(scope, stripMode);
    if (this.tryFocusLoaded(intent)) {
      this.pendingFocus = null;
      return;
    }
    this.pendingFocus = intent;
  }

  public async whenSettled(): Promise<void> {
    while (true) {
      const pending = this.allSlots()
        .map((s) => s.pending())
        .filter((p): p is Promise<void> => p !== null);
      if (pending.length === 0) return;
      await Promise.allSettled(pending);
    }
  }

  public stopHeroAudition(): void { this.heroAudition?.stop(); }
  public notifyHeroPlaybackEnded(): void { this.heroAudition?.onPlaybackEnded(); }
  public pauseStudioRenderAudio(): void { this.arrangeSlot.get()?.studioRenderPanel?.pauseAudio(); }

  public dispose(): void {
    this.disposed = true; this.pendingFocus = null;
    this.arrangeSlot.get()?.studioRenderPanel?.dispose();
    this.arrangeSlot.get()?.sustainabilityRail?.dispose();
    this.heroAudition?.dispose(); this.heroAudition = null;
    this.pbQualityUnsub?.(); this.pbQualityUnsub = null;
    this.pbSoundEngineUnsub?.(); this.pbSoundEngineUnsub = null;
    for (const slot of this.allSlots()) slot.markDisposed();
  }

  private allSlots(): readonly SingleFlightSlot<unknown>[] {
    return [this.arrangeSlot, this.agentModalSlot, this.timbreSlot, this.shareSheetSlot, this.commandPaletteSlot, this.shortcutModalSlot, this.emptyPresetSlot];
  }

  private driveSlot<T>(slot: SingleFlightSlot<T>, snap: EditorSnapshot, load: () => Promise<T>, onResolved: (loaded: T) => void): void {
    if (!slot.evaluateDemand(SLOT_DEMAND[slot.name](snap))) return;
    void slot.startLoad(load, onResolved, (name, error) => this.deps.onLoadError?.(name, error));
  }

  private renderArrangeBundle(b: ArrangePanelBundle, snap: EditorSnapshot): void {
    b.tokenView.render(snap); b.leftDock.render(snap); b.rightInspector.render(snap);
    b.microHud.render(snap); b.dslStrip.render(snap); b.ghostDiffBar.render(snap);
    b.directionEditor?.render(snap);
  }

  private mountArrange(bundle: ArrangePanelBundle): void {
    const a = this.deps.anchors;
    insertBeforeAnchor(bundle.leftDock.root, a.leftDock); insertBeforeAnchor(bundle.rightInspector.root, a.rightInspector);
    insertBeforeAnchor(bundle.tokenView.root, a.tokenView); insertBeforeAnchor(bundle.microHud.root, a.microHud);
    insertBeforeAnchor(bundle.dslStrip.root, a.dslStrip); insertBeforeAnchor(bundle.ghostDiffBar.root, a.ghostDiffBar);
    if (bundle.directionEditor) {
      if (a.directionEditor?.parentNode) insertBeforeAnchor(bundle.directionEditor.root, a.directionEditor);
      else this.deps.floatingHost.appendChild(bundle.directionEditor.root);
    }
    const loadedTimbre = this.timbreSlot.get();
    if (loadedTimbre) bundle.rightInspector.attachTimbrePanel(loadedTimbre);
    const latest = this.deps.getLatestSnapshot();
    this.renderArrangeBundle(bundle, latest);
    this.flushPendingFocus("arrange", latest);
  }

  private mountTimbre(view: TimbrePanelHandle): void {
    const { pbQuality, pbSoundEngine } = this.deps;
    if (pbQuality) {
      view.syncQualityMode(pbQuality.getQualityMode());
      this.pbQualityUnsub?.();
      this.pbQualityUnsub = pbQuality.onQualityModeChange((mode) => { if (!this.disposed) view.syncQualityMode(mode); });
    }
    if (pbSoundEngine) {
      view.syncSoundEngineStatus?.(pbSoundEngine.getSoundEngineStatus(), pbSoundEngine.getLocalSoundFont());
      this.pbSoundEngineUnsub?.();
      this.pbSoundEngineUnsub = pbSoundEngine.onSoundEngineStatus((status) => {
        if (!this.disposed) view.syncSoundEngineStatus?.(status, pbSoundEngine.getLocalSoundFont());
      });
    }
    const arrange = this.arrangeSlot.get();
    if (arrange) {
      arrange.rightInspector.attachTimbrePanel(view);
      arrange.rightInspector.render(this.deps.getLatestSnapshot());
      return;
    }
    insertBeforeAnchor(view.root, this.deps.anchors.timbrePanel);
    view.render(this.deps.getLatestSnapshot());
  }

  private mountSingle(view: RenderableView, anchor: Comment, slot: LazyPanelSlotName): void {
    insertBeforeAnchor(view.root, anchor);
    const latest = this.deps.getLatestSnapshot();
    view.render(latest);
    this.flushPendingFocus(slot, latest);
  }

  private flushPendingFocus(slot: LazyPanelSlotName, latestSnap: EditorSnapshot): void {
    if (this.pendingFocus === null || this.pendingFocus.ownerSlot() !== slot) return;
    const intent = this.pendingFocus;
    this.pendingFocus = null;
    if (intent.matchesSnapshot(latestSnap)) this.tryFocusLoaded(intent);
  }

  private tryFocusLoaded(intent: DeferredFocusIntent): boolean {
    if (intent.scope === "CommandPalette") {
      const view = this.commandPaletteSlot.get();
      if (!view) return false;
      view.focus();
      return true;
    }
    if (intent.scope === "AgentModal") {
      const view = this.agentModalSlot.get();
      if (!view) return false;
      view.focus();
      return true;
    }
    const arrange = this.arrangeSlot.get();
    if (!arrange) return false;
    if (intent.scope === "InlineTokenEditor") {
      if (!arrange.directionEditor) return false;
      arrange.directionEditor.focus();
      return true;
    }
    arrange.dslStrip.focus(intent.stripMode);
    return true;
  }

  private async loadArrangeBundle(): Promise<ArrangePanelBundle> {
    const canWireStudio = Boolean(this.deps.exportStudioRenderWav && this.deps.stopScorePlayback && this.deps.downloadAudioFile);
    const [leftMod, rightMod, lintMod, tokMod, hudMod, dslMod, ghostMod, dirMod, railMod, studioMod, adapterMod] = await Promise.all([
      import("./arrangeLeftDockView"), import("./arrangeRightInspectorView"),
      import("./choralLinterRailView"), import("./onCanvasTokenView"),
      import("./cursorMicroHudView"), import("./miniDslStripView"),
      import("./ghostDiffBarView"), import("./directionEditorPopoverView"),
      import("./desktopSustainabilityRailView"),
      canWireStudio ? import("./studioRenderPanelView") : Promise.resolve(null),
      canWireStudio && !this.deps.studioRenderPort ? import("./byokStudioRenderAdapter") : Promise.resolve(null),
    ]);
    const { dispatch, focusCanvas, getViewportWidth, isSharedRehearsalLink, runtimeSponsorConfig } = this.deps;
    const sustainabilityRail = new railMod.DesktopSustainabilityRailView({ getViewportWidth, isSharedRehearsalLink, runtimeSponsorConfig });
    const studioRenderPanel = studioMod && this.deps.exportStudioRenderWav && this.deps.stopScorePlayback && this.deps.downloadAudioFile
      ? new studioMod.StudioRenderPanelView({
        renderPort: this.deps.studioRenderPort ?? new adapterMod!.ByokStudioRenderAdapter(),
        exportFullScoreWav: this.deps.exportStudioRenderWav,
        stopScorePlayback: this.deps.stopScorePlayback,
        startScorePlayback: this.deps.startScorePlayback,
        downloadAudioFile: this.deps.downloadAudioFile,
        getViewportWidth,
      })
      : undefined;
    return {
      leftDock: new leftMod.ArrangeLeftDockView({ dispatch, focusCanvas }),
      rightInspector: new rightMod.ArrangeRightInspectorView({
        dispatch, focusCanvas, linterRail: new lintMod.ChoralLinterRailView({ dispatch }),
        timbrePanel: this.timbreSlot.get(), studioRenderPanel: studioRenderPanel ?? null, sustainabilityRail,
        getViewportWidth, floatingHost: this.deps.floatingHost, floatingAnchor: this.deps.anchors.timbrePanel,
      }),
      tokenView: new tokMod.OnCanvasTokenView({ dispatch, focusCanvas }),
      microHud: new hudMod.CursorMicroHudView(),
      dslStrip: new dslMod.MiniDslStripView({ dispatch }),
      ghostDiffBar: new ghostMod.GhostDiffBarView({ dispatch }),
      directionEditor: new dirMod.DirectionEditorPopoverView({ dispatch }),
      sustainabilityRail,
      ...(studioRenderPanel ? { studioRenderPanel } : {}),
    };
  }

  private async loadEmptyPresetView(): Promise<RenderableView> {
    const [{ EmptyPresetView }, { HeroAuditionController }] = await Promise.all([
      import("./emptyPresetView"),
      import("./heroAuditionController"),
    ]);
    if (this.deps.heroAuditionRuntime) {
      this.heroAudition?.dispose();
      this.heroAudition = new HeroAuditionController(this.deps.heroAuditionRuntime);
    }
    return new EmptyPresetView(this.deps.dispatch, this.heroAudition ?? undefined);
  }

  private createDefaultLoaders(): LazyPanelLoaderMap {
    const { dispatch, copyTextSafely, getStemExportSlot, pbQuality, ensureMcpReady } = this.deps;
    return {
      arrange: () => this.loadArrangeBundle(),
      agentModal: async () => new (await import("./agentBridgeModalView")).AgentBridgeModalView({
        dispatch,
        onByokSend: (config) => dispatch({ type: "RequestByokCompose", config }),
        onCopyError: (text) => copyTextSafely(text, "Validation error copied."),
        onCopyText: (text, label) => copyTextSafely(text, `${label} copied.`),
        ensureMcpReady,
      }),
      timbrePanel: async () => {
        const { TimbrePanelView } = await import("./timbrePanelView");
        const { pbCtrl, pbSoundEngine } = this.deps;
        return new TimbrePanelView({
          dispatch,
          ...(pbQuality ? { getQualityMode: () => pbQuality.getQualityMode(), onSelectQualityMode: (mode) => pbQuality.setQualityMode(mode) } : {}),
          ...(pbSoundEngine ? {
            getSoundEngineStatus: () => pbSoundEngine.getSoundEngineStatus(),
            onSelectSoundEngine: (id) => { pbCtrl.unlock(); return pbSoundEngine.setSoundEngine(id); },
            getLocalSoundFont: () => pbSoundEngine.getLocalSoundFont(),
            onLoadLocalSoundFont: (buffer, name) => { pbCtrl.unlock(); return pbSoundEngine.loadLocalSoundFont(buffer, name); },
            onClearLocalSoundFont: () => pbSoundEngine.clearLocalSoundFont(),
          } : {}),
        });
      },
      shareSheet: async () => {
        const { ShareSheetView, StemExportTarget } = await import("./shareSheetView");
        return { view: new ShareSheetView({ dispatch, getStemExportSlot }), stemExportTarget: StemExportTarget };
      },
      commandPalette: async () => new (await import("./commandPaletteView")).CommandPaletteView(dispatch),
      shortcutModal: async () => new (await import("./shortcutModalView")).ShortcutModalView(dispatch),
      emptyPreset: () => this.loadEmptyPresetView(),
    };
  }
}
