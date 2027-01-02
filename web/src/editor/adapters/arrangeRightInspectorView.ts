import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { EnsemblePartPolicy } from "../domain/ensemblePartPolicy";
import { TimbreMultiPartPolicy } from "../domain/timbreMultiPartPolicy";
import type { ChoralLinterRailView } from "./choralLinterRailView";

export interface DockableTimbrePanel {
  readonly root: HTMLElement;
  render(snap: EditorSnapshot): void;
}

export interface ArrangeRightInspectorDeps {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
  readonly linterRail: ChoralLinterRailView;
  readonly timbrePanel?: DockableTimbrePanel | null;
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
  private readonly rulesSlot: HTMLDivElement;
  private readonly soundSlot: HTMLDivElement;
  private timbrePanel: DockableTimbrePanel | null;
  private currentVm: ArrangeRightInspectorViewModel | null = null;

  public constructor(deps: ArrangeRightInspectorDeps) {
    this.deps = deps;
    this.timbrePanel = deps.timbrePanel ?? null;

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
      const action = this.currentVm?.buildRulesTabAction() ?? { type: "CloseTimbrePanel" as const };
      this.deps.dispatch(action);
      this.deps.focusCanvas();
    });

    this.soundTabBtn = this.buildTab("inspector-tab-sound", "Sound & Timbre", () => {
      const action = this.currentVm?.buildSoundTabAction() ?? { type: "ToggleTimbrePanel" as const, open: true };
      this.deps.dispatch(action);
    });

    this.tabBar.append(this.rulesTabBtn, this.soundTabBtn);

    const body = document.createElement("div");
    body.className = "jiwa-inspector-body";

    this.rulesSlot = document.createElement("div");
    this.rulesSlot.setAttribute("role", "tabpanel");
    this.rulesSlot.appendChild(this.deps.linterRail.root);

    this.soundSlot = document.createElement("div");
    this.soundSlot.setAttribute("role", "tabpanel");
    this.soundSlot.hidden = true;

    body.append(this.rulesSlot, this.soundSlot);
    this.root.append(this.tabBar, body);
  }

  public attachTimbrePanel(panel: DockableTimbrePanel | null): void {
    this.timbrePanel = panel;
    if (this.currentVm !== null) {
      this.reconcileTimbreHost(this.currentVm);
    }
  }

  public render(snap: EditorSnapshot): void {
    const vm = ArrangeRightInspectorViewModel.fromSnapshot(snap);
    this.currentVm = vm;

    this.root.hidden = !vm.visible;
    this.tabBar.hidden = !vm.visible;
    this.deps.linterRail.root.classList.toggle("jiwa-linter-rail--embedded", vm.visible);

    this.reconcileTimbreHost(vm);

    const rulesActive = vm.activeTab === "rules";
    this.rulesTabBtn.textContent = vm.rulesTabLabel();
    this.rulesTabBtn.setAttribute("aria-selected", String(rulesActive));
    this.rulesTabBtn.classList.toggle("is-active", rulesActive);
    this.soundTabBtn.setAttribute("aria-selected", String(!rulesActive));
    this.soundTabBtn.classList.toggle("is-active", !rulesActive);

    this.rulesSlot.hidden = !vm.visible || !rulesActive;
    this.soundSlot.hidden = !vm.visible || rulesActive;

    this.deps.linterRail.render(snap);
    this.timbrePanel?.render(snap);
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
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }
}
