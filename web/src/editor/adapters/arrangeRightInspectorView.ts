import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { EnsemblePartPolicy } from "../domain/ensemblePartPolicy";
import { TimbreMultiPartPolicy } from "../domain/timbreMultiPartPolicy";
import type { ChoralLinterRailView } from "./choralLinterRailView";

export interface DockableTimbrePanel {
  readonly root: HTMLElement;
  render(snap: EditorSnapshot): void;
}

export interface DockableStudioRenderPanel {
  readonly root: HTMLElement;
  render(snap: EditorSnapshot): void;
  pauseAudio(): void;
  dispose(): void;
}

export interface DockableSustainabilityRail {
  attachAnchor(anchor: Comment): void;
  render(snap: EditorSnapshot): void;
  dispose(): void;
}

export interface ArrangeRightInspectorDeps {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
  readonly linterRail: ChoralLinterRailView;
  readonly timbrePanel?: DockableTimbrePanel | null;
  readonly studioRenderPanel?: DockableStudioRenderPanel | null;
  readonly sustainabilityRail?: DockableSustainabilityRail | null;
  readonly getViewportWidth?: () => number;
  readonly floatingHost: HTMLElement;
  readonly floatingAnchor?: Comment | null;
}

/**
 * Pure zero-DOM Value Object projecting EditorSnapshot into unified Right Inspector state.
 */
export class ArrangeRightInspectorViewModel {
  public readonly visible: boolean;
  public readonly activeTab: "rules" | "sound";
  public readonly activePartId: string | null;
  public readonly hasMultiPartSelection: boolean;
  public readonly diagnosticCount: number;

  private constructor(snap: EditorSnapshot) {
    this.visible = snap.posture === "arrange" && snap.score !== null;
    this.activeTab = snap.timbrePanelOpen ? "sound" : "rules";
    this.activePartId = snap.score
      ? EnsemblePartPolicy.resolveActivePart(snap.score, snap.cursor, snap.selection)?.partId ?? null
      : null;
    this.hasMultiPartSelection = snap.score
      ? TimbreMultiPartPolicy.resolveSelectionPartIds(snap.score, snap.selection).length >= 2
      : false;
    this.diagnosticCount = snap.diagnostics.length;
  }

  public static fromSnapshot(snap: EditorSnapshot): ArrangeRightInspectorViewModel {
    return new ArrangeRightInspectorViewModel(snap);
  }

  public rulesTabLabel(): string {
    return this.diagnosticCount > 0 ? `Rules & Lint (${this.diagnosticCount})` : "Rules & Lint";
  }

  public shouldDockTimbre(): boolean {
    return this.visible;
  }

  public buildSoundTabAction(): EditorAction {
    if (this.hasMultiPartSelection) {
      return { type: "ToggleTimbrePanel", open: true };
    }
    return {
      type: "ToggleTimbrePanel",
      open: true,
      ...(this.activePartId ? { partId: this.activePartId } : {}),
    };
  }

  public buildRulesTabAction(): EditorAction {
    return { type: "CloseTimbrePanel" };
  }
}

/**
 * Unified Arrange-only Right Tabbed Inspector composing ChoralLinterRailView and TimbrePanelView.
 * Reparents TimbrePanelView back to floatingHost (.jiwa-app) in Rehearse/Hero so ac12 & ac27 hold.
 */
export class ArrangeRightInspectorView {
  public readonly root: HTMLElement;
  private readonly deps: ArrangeRightInspectorDeps;
  private readonly tabBar: HTMLDivElement;
  private readonly rulesTabBtn: HTMLButtonElement;
  private readonly soundTabBtn: HTMLButtonElement;
  private readonly studioTabBtn: HTMLButtonElement;
  private readonly rulesSlot: HTMLDivElement;
  private readonly soundSlot: HTMLDivElement;
  private readonly studioSlot: HTMLDivElement;
  private readonly sustainabilityAnchor: Comment;
  private timbrePanel: DockableTimbrePanel | null;
  private studioRenderPanel: DockableStudioRenderPanel | null;
  private sustainabilityRail: DockableSustainabilityRail | null;
  private currentVm: ArrangeRightInspectorViewModel | null = null;
  private lastSnap: EditorSnapshot | null = null;
  private studioTabActive = false;
  private lastTimbreOpen = false;

  public constructor(deps: ArrangeRightInspectorDeps) {
    this.deps = deps;
    this.timbrePanel = deps.timbrePanel ?? null;
    this.studioRenderPanel = deps.studioRenderPanel ?? null;
    this.sustainabilityRail = deps.sustainabilityRail ?? null;

    this.root = document.createElement("aside");
    this.root.className = "jiwa-right-inspector";
    this.root.dataset.testid = "arrange-right-inspector";
    this.root.setAttribute("aria-label", "Arrange Inspector");
    this.root.hidden = true;

    this.tabBar = document.createElement("div");
    this.tabBar.className = "jiwa-inspector-tabs";
    this.tabBar.setAttribute("role", "tablist");
    this.tabBar.setAttribute("aria-label", "Inspector Tabs");
    this.tabBar.hidden = true;

    this.rulesTabBtn = this.buildTab("inspector-tab-rules", "Rules & Lint", () => {
      this.studioTabActive = false;
      const action = this.currentVm?.buildRulesTabAction() ?? { type: "CloseTimbrePanel" as const };
      this.deps.dispatch(action);
      this.syncTabState();
      this.deps.focusCanvas();
    });

    this.soundTabBtn = this.buildTab("inspector-tab-sound", "Sound & Timbre", () => {
      this.studioTabActive = false;
      const action = this.currentVm?.buildSoundTabAction() ?? { type: "ToggleTimbrePanel" as const, open: true };
      this.deps.dispatch(action);
      this.syncTabState();
    });

    this.studioTabBtn = this.buildTab("inspector-tab-studio-render", "Studio Render", () => {
      this.studioTabActive = true;
      if (this.lastTimbreOpen) {
        this.deps.dispatch({ type: "CloseTimbrePanel" });
      }
      this.syncTabState();
    });
    this.studioTabBtn.hidden = true;

    this.tabBar.append(this.rulesTabBtn, this.soundTabBtn, this.studioTabBtn);

    const body = document.createElement("div");
    body.className = "jiwa-inspector-body";

    this.rulesSlot = document.createElement("div");
    this.rulesSlot.setAttribute("role", "tabpanel");
    this.rulesSlot.appendChild(this.deps.linterRail.root);

    this.soundSlot = document.createElement("div");
    this.soundSlot.setAttribute("role", "tabpanel");
    this.soundSlot.hidden = true;

    this.studioSlot = document.createElement("div");
    this.studioSlot.setAttribute("role", "tabpanel");
    this.studioSlot.hidden = true;
    if (this.studioRenderPanel) {
      this.studioSlot.appendChild(this.studioRenderPanel.root);
    }

    body.append(this.rulesSlot, this.soundSlot, this.studioSlot);
    this.sustainabilityAnchor = document.createComment("jiwa-anchor:sustainability-rail");
    this.root.append(this.tabBar, body, this.sustainabilityAnchor);
    this.sustainabilityRail?.attachAnchor(this.sustainabilityAnchor);
  }

  public attachTimbrePanel(panel: DockableTimbrePanel | null): void {
    this.timbrePanel = panel;
    if (this.currentVm !== null) {
      this.reconcileTimbreHost(this.currentVm);
    }
  }

  public attachStudioRenderPanel(panel: DockableStudioRenderPanel | null): void {
    this.studioRenderPanel = panel;
    if (panel && panel.root.parentElement !== this.studioSlot) {
      this.studioSlot.appendChild(panel.root);
    }
    if (this.lastSnap !== null) {
      this.render(this.lastSnap);
    }
  }

  public attachSustainabilityRail(rail: DockableSustainabilityRail | null): void {
    this.sustainabilityRail = rail;
    rail?.attachAnchor(this.sustainabilityAnchor);
    if (this.lastSnap !== null) {
      rail?.render(this.lastSnap);
    }
  }

  public render(snap: EditorSnapshot): void {
    const vm = ArrangeRightInspectorViewModel.fromSnapshot(snap);
    if (!this.lastTimbreOpen && snap.timbrePanelOpen) {
      this.studioTabActive = false;
    }
    this.lastTimbreOpen = snap.timbrePanelOpen;
    this.currentVm = vm;
    this.lastSnap = snap;

    const isDesktop = this.resolveViewportWidth() >= 1024;
    if (!vm.visible || !isDesktop) {
      this.studioTabActive = false;
      this.studioRenderPanel?.pauseAudio();
    }

    this.root.hidden = !vm.visible;
    this.tabBar.hidden = !vm.visible;
    this.deps.linterRail.root.classList.toggle("jiwa-linter-rail--embedded", vm.visible);

    this.reconcileTimbreHost(vm);
    this.syncTabState(isDesktop);

    this.deps.linterRail.render(snap);
    this.timbrePanel?.render(snap);
    if (this.studioRenderPanel) {
      if (this.studioRenderPanel.root.parentElement !== this.studioSlot) {
        this.studioSlot.appendChild(this.studioRenderPanel.root);
      }
      this.studioRenderPanel.render(snap);
    }
    this.sustainabilityRail?.render(snap);
  }

  private resolveViewportWidth(): number {
    return this.deps.getViewportWidth?.() ?? (typeof window !== "undefined" ? window.innerWidth : 1200);
  }

  private syncTabState(isDesktop = this.resolveViewportWidth() >= 1024): void {
    const vm = this.currentVm;
    if (!vm) return;
    const showStudioTab = vm.visible && isDesktop && this.studioRenderPanel !== null;
    const studioActive = showStudioTab && this.studioTabActive;
    const rulesActive = !studioActive && vm.activeTab === "rules";
    const soundActive = !studioActive && !rulesActive;

    this.rulesTabBtn.textContent = vm.rulesTabLabel();
    this.rulesTabBtn.setAttribute("aria-selected", String(rulesActive));
    this.rulesTabBtn.classList.toggle("is-active", rulesActive);
    this.soundTabBtn.setAttribute("aria-selected", String(soundActive));
    this.soundTabBtn.classList.toggle("is-active", soundActive);
    this.studioTabBtn.hidden = !showStudioTab;
    this.studioTabBtn.setAttribute("aria-selected", String(studioActive));
    this.studioTabBtn.classList.toggle("is-active", studioActive);

    this.rulesSlot.hidden = !vm.visible || !rulesActive;
    this.soundSlot.hidden = !vm.visible || !soundActive;
    this.studioSlot.hidden = !showStudioTab || !studioActive;
  }

  private reconcileTimbreHost(vm: ArrangeRightInspectorViewModel): void {
    if (!this.timbrePanel) return;
    const timbreRoot = this.timbrePanel.root;
    if (vm.shouldDockTimbre()) {
      timbreRoot.classList.add("jiwa-timbre-panel--docked");
      if (timbreRoot.parentElement !== this.soundSlot) {
        this.soundSlot.appendChild(timbreRoot);
      }
      return;
    }

    timbreRoot.classList.remove("jiwa-timbre-panel--docked");
    if (timbreRoot.parentElement !== this.deps.floatingHost) {
      const anchor = this.deps.floatingAnchor;
      if (anchor && anchor.parentNode === this.deps.floatingHost) {
        this.deps.floatingHost.insertBefore(timbreRoot, anchor);
      } else {
        this.deps.floatingHost.appendChild(timbreRoot);
      }
    }
  }

  private buildTab(testId: string, label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "jiwa-inspector-tab";
    btn.dataset.testid = testId;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", "false");
    btn.title = label;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }
}
