import type {
  EngraverPort,
  PlaybackPlan,
  PlaybackPort,
  RenderedScore,
  ScoreCorePort,
} from "../../contracts";
import type { EditorAction } from "../domain/actions";
import { CursorPosition } from "../domain/cursor";
import { EditorSession, EditorSessionFactory } from "../domain/editorSession";
import type { EditorEffect } from "../domain/effects";
import { KeyIntentPolicy } from "../domain/keyIntentPolicy";
import { OverlayProjector } from "../domain/overlayProjector";
import type {
  AsyncLifecyclePort,
  BrowserFilePort,
  CommandDispatcherPort,
  PlaybackControlPort,
  PlaybackObserverPort,
  PlaybackPlanPort,
  ScoreEngraverPort,
  ScorePersistencePort,
  ScoreQueryPort,
} from "../domain/ports";
import { BrowserFileAdapter } from "./browserFileAdapter";
import { DomFocusAdapter } from "./domFocusAdapter";
import { ImportErrorBannerView } from "./importErrorBannerView";
import { SheetViewport } from "./sheetViewport";
import { ShortcutModalView } from "./shortcutModalView";
import { StatusBarView } from "./statusBarView";
import { TopBarView } from "./topBarView";

export interface EditorConfig {
  readonly pageWidthPx: number;
  readonly scale: number;
  readonly overflowFlashMs: number;
}

export interface JiwaMetricsSnapshot {
  readonly wasmCallsInRaf: number;
  readonly wasmCallsInHover: number;
  readonly lastRenderDurationMs: number;
  readonly lastKeystrokeToPaintMs: number;
}

declare global {
  interface Window {
    __jiwaMetrics?: JiwaMetricsSnapshot;
  }
}

export interface EditorShellDeps {
  readonly scoreCore: ScoreCorePort;
  readonly engraver: EngraverPort;
  readonly playback: PlaybackPort;
  readonly config: EditorConfig;
  readonly fileAdapter?: BrowserFilePort & { dispose(): void };
}

/**
 * Orchestrates EditorSession effects across segregated Core, Engraver, Playback, and View ports.
 */
export class EditorShell {
  private readonly session: EditorSession;
  private readonly keyPolicy = new KeyIntentPolicy();
  private readonly cmdPort: CommandDispatcherPort;
  private readonly queryPort: ScoreQueryPort;
  private readonly persistPort: ScorePersistencePort;
  private readonly coreLife: AsyncLifecyclePort;
  private readonly engraverPort: ScoreEngraverPort;
  private readonly pbCtrl: PlaybackControlPort;
  private readonly pbPlan: PlaybackPlanPort;
  private readonly pbObs: PlaybackObserverPort;
  private readonly pbDispose: { dispose(): void };
  private readonly filePort: BrowserFilePort & { dispose(): void };
  private readonly uiPort: DomFocusAdapter;
  private readonly topBar: TopBarView;
  private readonly bannerView: ImportErrorBannerView;
  private readonly viewport: SheetViewport;
  private readonly statusBar: StatusBarView;
  private readonly modalView: ShortcutModalView;

  private renderedScore: RenderedScore | null = null;
  private cachedPlan: PlaybackPlan | null = null;
  private overflowTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribers: (() => void)[] = [];
  private disposed = false;

  private wasmCallsInRaf = 0;
  private wasmCallsInHover = 0;
  private inRafCallback = false;
  private inHoverCallback = false;
  private lastRenderDurationMs = 0;
  private lastKeystrokeToPaintMs = 0;
  private activeKeystrokeStartMs: number | null = null;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onVisibilityBound: () => void;

  public constructor(root: HTMLElement, deps: EditorShellDeps) {
    this.cmdPort = deps.scoreCore;
    this.queryPort = deps.scoreCore;
    this.persistPort = deps.scoreCore;
    this.coreLife = deps.scoreCore;
    this.engraverPort = deps.engraver;
    this.pbCtrl = deps.playback;
    this.pbPlan = deps.playback;
    this.pbObs = deps.playback;
    this.pbDispose = deps.playback;
    this.config = deps.config;

    this.session = EditorSessionFactory.createBooting(deps.config.overflowFlashMs);
    this.filePort = deps.fileAdapter ?? new BrowserFileAdapter();

    const shellEl = document.createElement("div");
    shellEl.className = "jiwa-shell";
    const topEl = document.createElement("header");
    const bannerEl = document.createElement("div");
    const deskEl = document.createElement("main");
    const statusEl = document.createElement("footer");
    const modalEl = document.createElement("div");
    shellEl.append(topEl, bannerEl, deskEl, statusEl, modalEl);
    root.replaceChildren(shellEl);

    this.viewport = new SheetViewport(
      deskEl,
      (eventId) => this.dispatch({ type: "PointerClickEvent", eventId }),
      () => {
        this.inHoverCallback = true;
        try {
          /* Hover path reads only cached RenderedScore/DOM, 0 ScoreCore calls */
        } finally {
          this.inHoverCallback = false;
        }
      },
    );
    this.uiPort = new DomFocusAdapter(() => this.viewport.getCanvasElement());
    this.topBar = new TopBarView(topEl, this.uiPort, (action) => this.dispatch(action));
    this.bannerView = new ImportErrorBannerView(bannerEl, this.uiPort, () =>
      this.dispatch({ type: "DismissImportError" }),
    );
    this.statusBar = new StatusBarView(statusEl);
    this.modalView = new ShortcutModalView(modalEl, this.uiPort, () =>
      this.dispatch({ type: "ToggleShortcutModal", open: false }),
    );

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onVisibilityBound = () => {
      if (document.visibilityState === "hidden") {
        this.dispatch({ type: "VisibilityHidden" });
      }
    };
    this.installMetricsHook();
  }

  private readonly config: EditorConfig;

  public async boot(): Promise<void> {
    await Promise.all([this.coreLife.init(), this.engraverPort.init()]);
    if (this.disposed) return;

    window.addEventListener("keydown", this.onKeyDownBound);
    document.addEventListener("visibilitychange", this.onVisibilityBound);

    this.unsubscribers.push(
      this.pbObs.onPlayhead((frame) => {
        this.inRafCallback = true;
        try {
          this.dispatch({ type: "PlayheadTick", frame });
        } finally {
          this.inRafCallback = false;
        }
      }),
      this.pbObs.onEnded(() => {
        this.dispatch({ type: "PlaybackEnded" });
      }),
      this.pbObs.onBackendChange((backendMode) => {
        this.dispatch({ type: "BackendChanged", backendMode });
      }),
    );

    const score = this.queryPort.getScore();
    const history = this.queryPort.getHistoryMeta();
    this.dispatch({ type: "BootSucceeded", score, history });
  }

  public dispose(): void {
    this.disposed = true;
    if (this.overflowTimer !== null) {
      clearTimeout(this.overflowTimer);
      this.overflowTimer = null;
    }
    window.removeEventListener("keydown", this.onKeyDownBound);
    document.removeEventListener("visibilitychange", this.onVisibilityBound);
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
    this.filePort.dispose();
    this.viewport.dispose();
    this.coreLife.dispose();
    this.engraverPort.dispose();
    this.pbDispose.dispose();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const snap = this.session.getSnapshot();
    const intent = this.keyPolicy.resolve(
      {
        key: e.key,
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        isEditingTextInput: this.uiPort.isEditingTextInput(e.target),
      },
      snap.mode,
      snap.shortcutModalOpen,
    );
    if (intent.preventDefault) e.preventDefault();
    if (!intent.action) return;
    this.activeKeystrokeStartMs = performance.now();
    this.dispatch(intent.action);
  }

  private dispatch(action: EditorAction): void {
    if (this.disposed) return;
    const output = this.session.applyAction(action);
    this.syncViews(output.snapshot);
    this.runEffects(output.effects);
    if (this.activeKeystrokeStartMs !== null && action.type !== "PlayheadTick") {
      this.lastKeystrokeToPaintMs = performance.now() - this.activeKeystrokeStartMs;
      this.activeKeystrokeStartMs = null;
    }
  }

  private syncViews(snapshot: ReturnType<EditorSession["getSnapshot"]>): void {
    this.topBar.render(snapshot);
    this.statusBar.render(snapshot);
    this.bannerView.render(snapshot.importError);
    this.modalView.render(snapshot.shortcutModalOpen);
  }

  private runEffects(effects: readonly EditorEffect[]): void {
    for (const eff of effects) {
      if (this.disposed) return;
      this.executeEffect(eff);
    }
  }

  private executeEffect(eff: EditorEffect): void {
    switch (eff.type) {
      case "SyncUnlockAudio":
        this.pbCtrl.unlock();
        return;
      case "CompilePlanIfStale":
        if (this.session.isPlanStale(this.cachedPlan)) {
          this.recordHotPathCoreCall();
          this.cachedPlan = this.queryPort.compilePlayback();
        }
        this.pbPlan.loadPlan(this.cachedPlan!);
        return;
      case "StartPlayback": {
        const plan = this.cachedPlan;
        const startSec = plan ? this.session.resolvePlayStartSec(plan, eff.target) : 0;
        void this.pbCtrl.play(startSec);
        return;
      }
      case "PausePlayback": {
        const pausedSec = this.pbCtrl.pause();
        this.dispatch({ type: "PlaybackPausedSynced", pausedSec });
        return;
      }
      case "StopPlayback":
        this.pbCtrl.stop();
        this.viewport.updatePlayhead(null);
        return;
      case "UpdatePlayheadFastPath":
        if (this.renderedScore) {
          const geom = OverlayProjector.projectPlayheadFastPath(
            eff.frame,
            this.renderedScore,
            this.cachedPlan,
            this.session.getSnapshot().mode === "Paused",
          );
          this.viewport.updatePlayhead(geom);
        }
        return;
      case "RenderScore":
        this.renderScoreAndOverlays();
        return;
      case "RenderOverlay":
        this.renderOverlaysOnly();
        return;
      case "FocusCanvas":
        this.uiPort.focusCanvas();
        return;
      case "BlurActiveInput":
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        return;
      case "SyncUnloadGuard":
        this.filePort.setDirtyUnloadGuard(eff.isDirty);
        return;
      case "ScrollEventIntoView":
        if (this.renderedScore) {
          const hit = this.renderedScore.events.get(eff.eventId);
          if (hit) this.viewport.scrollToPoint(hit.pageIndex, hit.bbox.y);
        }
        return;
      case "DispatchCommand": {
        this.recordHotPathCoreCall();
        const res = this.cmdPort.dispatch(eff.command);
        const out = this.session.handleDispatchResult(eff.origin, res, this.queryPort.getScore());
        this.syncViews(out.snapshot);
        this.runEffects(out.effects);
        return;
      }
      case "DispatchUndo": {
        this.recordHotPathCoreCall();
        const res = this.cmdPort.undo();
        const out = this.session.handleDispatchResult(eff.origin, res, this.queryPort.getScore());
        this.syncViews(out.snapshot);
        this.runEffects(out.effects);
        return;
      }
      case "DispatchRedo": {
        this.recordHotPathCoreCall();
        const res = this.cmdPort.redo();
        const out = this.session.handleDispatchResult(eff.origin, res, this.queryPort.getScore());
        this.syncViews(out.snapshot);
        this.runEffects(out.effects);
        return;
      }
      case "TriggerOverflowFlash":
        if (this.overflowTimer !== null) clearTimeout(this.overflowTimer);
        this.overflowTimer = setTimeout(() => {
          this.overflowTimer = null;
          this.dispatch({ type: "ClearOverflowFeedback" });
        }, eff.durationMs);
        return;
      case "ExportAndDownloadJson": {
        const snap = this.session.getSnapshot();
        const base = (snap.score?.metadata.title || "score")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "score";
        this.filePort.downloadJson(`${base}.jiwa.json`, this.persistPort.exportJson());
        return;
      }
      case "MarkClean":
        this.dispatch({ type: "SaveSucceeded", history: this.persistPort.markClean() });
        return;
      case "ConfirmDiscardAndOpen":
        if (this.uiPort.confirmDiscardUnsaved()) {
          void this.openAndLoadFile();
        }
        return;
      case "PickAndLoadJson":
        void this.openAndLoadFile();
        return;
      case "ConfirmDiscardAndLoadDemo":
        if (this.uiPort.confirmDiscardUnsaved()) {
          void this.loadDemoScore(eff.slug);
        }
        return;
      case "LoadBundledDemo":
        void this.loadDemoScore(eff.slug);
        return;
      case "AnnouncePolite":
      case "AnnounceAssertive":
        return;
    }
  }

  private renderScoreAndOverlays(): void {
    const snap = this.session.getSnapshot();
    if (!snap.score) return;
    if (this.cachedPlan && this.cachedPlan.scoreRevision !== snap.history.revision) {
      this.cachedPlan = null;
    }
    this.renderedScore = this.engraverPort.render(snap.score, {
      pageWidthPx: this.config.pageWidthPx,
      scale: this.config.scale,
    });
    this.lastRenderDurationMs = this.renderedScore.renderDurationMs;
    this.viewport.mountPages(this.renderedScore);
    this.renderOverlaysOnly();
    this.scrollCursorIntoViewIfNeeded();
  }

  private renderOverlaysOnly(): void {
    if (!this.renderedScore) return;
    const models = OverlayProjector.project(
      this.session.getSnapshot(),
      this.renderedScore,
      this.cachedPlan,
    );
    this.viewport.renderOverlays(models);
  }

  private scrollCursorIntoViewIfNeeded(): void {
    const snap = this.session.getSnapshot();
    if (!snap.score || !this.renderedScore || snap.mode !== "NoteEntry") return;
    if (snap.cursor.isGhostEnd()) {
      const lastId = snap.score.measureMap.at(-1)?.measureId;
      const mHit = lastId ? this.renderedScore.measures.get(lastId) : undefined;
      if (mHit) this.viewport.scrollToPoint(mHit.pageIndex, mHit.staffTop);
      return;
    }
    const loc = snap.cursor.resolveEventAt(snap.score);
    const hit = loc ? this.renderedScore.events.get(loc.event.eventId) : undefined;
    if (hit) this.viewport.scrollToPoint(hit.pageIndex, hit.bbox.y);
    else {
      const first = CursorPosition.jumpBoundary(snap.score, "start");
      const firstHit = first ? this.renderedScore.events.get(first.event.eventId) : undefined;
      if (firstHit) this.viewport.scrollToPoint(firstHit.pageIndex, firstHit.bbox.y);
    }
  }

  private loadJsonText(raw: string): void {
    const res = this.persistPort.loadJson(raw);
    if (!res.ok) {
      this.dispatch({ type: "LoadFailed", error: res.error });
      return;
    }
    this.cachedPlan = null;
    this.dispatch({
      type: "LoadSucceeded",
      score: res.fullScore ?? this.queryPort.getScore(),
      history: res.history,
    });
  }

  private async openAndLoadFile(): Promise<void> {
    const raw = await this.filePort.pickJsonFile();
    if (raw === null || this.disposed) return;
    this.loadJsonText(raw);
  }

  public async loadDemoScore(slug = "happy-birthday"): Promise<void> {
    const safeSlug = slug.replace(/[^a-z0-9-]/gi, "");
    try {
      const resp = await fetch(`./demos/${safeSlug}.jiwa.json`, { credentials: "same-origin" });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} loading demo "${safeSlug}"`);
      }
      const raw = await resp.text();
      if (this.disposed) return;
      this.loadJsonText(raw);
    } catch (err) {
      if (this.disposed) return;
      this.dispatch({
        type: "LoadFailed",
        error: {
          code: "ErrInvalidScore",
          message: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  private recordHotPathCoreCall(): void {
    if (this.inRafCallback) this.wasmCallsInRaf++;
    if (this.inHoverCallback) this.wasmCallsInHover++;
  }

  private installMetricsHook(): void {
    const self = this;
    Object.defineProperty(window, "__jiwaMetrics", {
      configurable: true,
      enumerable: true,
      get(): JiwaMetricsSnapshot {
        return Object.freeze({
          wasmCallsInRaf: self.wasmCallsInRaf,
          wasmCallsInHover: self.wasmCallsInHover,
          lastRenderDurationMs: self.lastRenderDurationMs,
          lastKeystrokeToPaintMs: self.lastKeystrokeToPaintMs,
        });
      },
    });
  }
}
