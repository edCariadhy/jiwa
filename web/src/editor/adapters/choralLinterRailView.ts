import type { LintDiagnostic, RulePackSummary } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";

export interface ChoralLinterRailDeps {
  readonly dispatch?: (action: EditorAction) => void;
}

const CUSTOM_PACK_OPTION_VALUE = "custom";
const CUSTOM_PACK_PLACEHOLDER = JSON.stringify({
  id: "tight-soprano",
  name: "Tight Soprano",
  ranges: { soprano: { minMidi: 60, maxMidi: 64 } },
  voiceLeading: { parallelFifths: false, parallelOctaves: false, voiceCrossing: false },
});

export class LinterRailViewModel {
  public readonly visible: boolean;
  public readonly availablePacks: readonly RulePackSummary[];
  public readonly activePack: RulePackSummary;
  public readonly customDrawerOpen: boolean;
  public readonly customDraft: string;
  public readonly errorMessage: string | null;
  public readonly diagnostics: readonly LintDiagnostic[];
  public readonly selectedEventIds: ReadonlySet<string>;

  private constructor(snap: EditorSnapshot) {
    this.visible = snap.posture === "arrange" && snap.score !== null;
    this.availablePacks = snap.availableRulePacks;
    this.activePack = snap.activeRulePack;
    this.customDrawerOpen = snap.rulePackCustomOpen;
    this.customDraft = snap.rulePackCustomDraft;
    this.errorMessage = snap.rulePackError;
    this.diagnostics = snap.diagnostics;
    this.selectedEventIds = new Set(
      snap.score && snap.selection ? snap.selection.resolveEventIds(snap.score) : [],
    );
  }

  public static fromSnapshot(snap: EditorSnapshot): LinterRailViewModel {
    return new LinterRailViewModel(snap);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public headingText(): string {
    return this.diagnostics.length === 0
      ? "Choral Linter (0 issues)"
      : `Choral Linter (${this.diagnostics.length})`;
  }

  public selectValue(): string {
    if (this.customDrawerOpen || !this.activePack.builtIn) {
      return CUSTOM_PACK_OPTION_VALUE;
    }
    return this.activePack.id;
  }

  public showEditCustomButton(): boolean {
    return !this.activePack.builtIn && !this.customDrawerOpen;
  }

  public packOptionsSignature(): string {
    return this.availablePacks.map((p) => `${p.id}:${p.name}`).join("|");
  }

  public diagnosticsSignature(): string {
    return this.diagnostics
      .map((d) => {
        const primary = d.eventIds[0] ?? "";
        const selected = this.isDiagnosticSelected(d) ? "1" : "0";
        return `${d.id}:${d.code}:${primary}:${selected}:${d.message}`;
      })
      .join("|");
  }

  public isDiagnosticSelected(diag: LintDiagnostic): boolean {
    return diag.eventIds.some((id) => this.selectedEventIds.has(id));
  }
}

/**
 * Non-blocking Ensemble Linter rail in Arrange posture; renders 0 DOM children in Rehearse (AC-9/AC-12).
 */
export class ChoralLinterRailView {
  public readonly root: HTMLElement;
  private readonly dispatch?: (action: EditorAction) => void;
  private readonly headingEl: HTMLDivElement;
  private readonly headerEl: HTMLDivElement;
  private readonly selectEl: HTMLSelectElement;
  private readonly editCustomBtn: HTMLButtonElement;
  private readonly customDrawerEl: HTMLDivElement;
  private readonly customTextareaEl: HTMLTextAreaElement;
  private readonly applyBtn: HTMLButtonElement;
  private readonly cancelBtn: HTMLButtonElement;
  private readonly errorEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;

  private mountedInArrange = false;
  private lastPackOptionsSig = "";
  private lastDiagnosticsSig = "";

  public constructor(deps: ChoralLinterRailDeps = {}) {
    this.dispatch = deps.dispatch;
    this.root = document.createElement("aside");
    this.root.className = "jiwa-linter-rail";
    this.root.setAttribute("aria-label", "Choral Linter");
    this.root.hidden = true;

    this.headerEl = document.createElement("div");
    this.headerEl.className = "jiwa-linter-header";

    this.headingEl = document.createElement("div");
    this.headingEl.className = "jiwa-linter-heading";

    this.selectEl = document.createElement("select");
    this.selectEl.className = "jiwa-rule-pack-select";
    this.selectEl.dataset.testid = "rule-pack-select";
    this.selectEl.setAttribute("aria-label", "Ensemble rule pack");
    this.selectEl.addEventListener("change", () => {
      if (this.selectEl.value === CUSTOM_PACK_OPTION_VALUE) {
        this.dispatch?.({ type: "OpenCustomRulePackDrawer" });
        return;
      }
      this.dispatch?.({ type: "SelectRulePack", packId: this.selectEl.value });
    });

    this.editCustomBtn = document.createElement("button");
    this.editCustomBtn.type = "button";
    this.editCustomBtn.className = "jiwa-btn jiwa-rule-pack-edit-btn";
    this.editCustomBtn.dataset.testid = "rule-pack-edit-custom-btn";
    this.editCustomBtn.textContent = "Edit JSON";
    this.editCustomBtn.hidden = true;
    this.editCustomBtn.addEventListener("click", () => {
      this.dispatch?.({ type: "OpenCustomRulePackDrawer" });
    });

    this.headerEl.append(this.headingEl, this.selectEl, this.editCustomBtn);

    this.customDrawerEl = document.createElement("div");
    this.customDrawerEl.className = "jiwa-rule-pack-drawer";
    this.customDrawerEl.dataset.testid = "rule-pack-custom-drawer";
    this.customDrawerEl.hidden = true;

    this.customTextareaEl = document.createElement("textarea");
    this.customTextareaEl.className = "jiwa-rule-pack-json";
    this.customTextareaEl.dataset.testid = "rule-pack-custom-json";
    this.customTextareaEl.setAttribute("aria-label", "Custom rule pack JSON");
    this.customTextareaEl.placeholder = CUSTOM_PACK_PLACEHOLDER;
    this.customTextareaEl.rows = 6;
    this.customTextareaEl.spellcheck = false;
    this.customTextareaEl.addEventListener("input", () => {
      this.dispatch?.({ type: "UpdateCustomRulePackDraft", draft: this.customTextareaEl.value });
    });

    const actions = document.createElement("div");
    actions.className = "jiwa-rule-pack-actions";

    this.applyBtn = document.createElement("button");
    this.applyBtn.type = "button";
    this.applyBtn.className = "jiwa-btn";
    this.applyBtn.dataset.testid = "rule-pack-apply-btn";
    this.applyBtn.textContent = "Apply JSON";
    this.applyBtn.addEventListener("click", () => {
      this.dispatch?.({ type: "ApplyCustomRulePackJson", draft: this.customTextareaEl.value });
    });

    this.cancelBtn = document.createElement("button");
    this.cancelBtn.type = "button";
    this.cancelBtn.className = "jiwa-btn";
    this.cancelBtn.dataset.testid = "rule-pack-cancel-btn";
    this.cancelBtn.textContent = "Cancel";
    this.cancelBtn.addEventListener("click", () => {
      this.dispatch?.({ type: "CancelCustomRulePack" });
    });

    actions.append(this.applyBtn, this.cancelBtn);

    this.errorEl = document.createElement("div");
    this.errorEl.className = "jiwa-rule-pack-error";
    this.errorEl.dataset.testid = "rule-pack-error";
    this.errorEl.setAttribute("role", "alert");
    this.errorEl.hidden = true;

    this.customDrawerEl.append(this.customTextareaEl, actions, this.errorEl);

    this.listEl = document.createElement("div");
    this.listEl.className = "jiwa-linter-list";
  }

  public render(snap: EditorSnapshot): void {
    const vm = LinterRailViewModel.fromSnapshot(snap);
    if (!vm.isVisible()) {
      this.root.hidden = true;
      this.root.replaceChildren();
      this.mountedInArrange = false;
      this.lastPackOptionsSig = "";
      this.lastDiagnosticsSig = "";
      return;
    }

    if (!this.mountedInArrange) {
      this.root.hidden = false;
      this.root.append(this.headerEl, this.customDrawerEl, this.listEl);
      this.mountedInArrange = true;
    }

    this.headingEl.textContent = vm.headingText();

    const optionsSig = vm.packOptionsSignature();
    if (optionsSig !== this.lastPackOptionsSig) {
      this.syncPackOptions(vm.availablePacks);
      this.lastPackOptionsSig = optionsSig;
    }
    this.selectEl.value = vm.selectValue();

    this.editCustomBtn.hidden = !vm.showEditCustomButton();
    this.customDrawerEl.hidden = !vm.customDrawerOpen;
    if (this.customTextareaEl.value !== vm.customDraft) {
      this.customTextareaEl.value = vm.customDraft;
    }
    this.errorEl.hidden = vm.errorMessage === null;
    this.errorEl.textContent = vm.errorMessage ?? "";

    const diagSig = vm.diagnosticsSignature();
    if (diagSig !== this.lastDiagnosticsSig) {
      this.syncDiagnosticRows(vm);
      this.lastDiagnosticsSig = diagSig;
    }
  }

  private syncPackOptions(packs: readonly RulePackSummary[]): void {
    this.selectEl.replaceChildren();
    for (const pack of packs) {
      const opt = document.createElement("option");
      opt.value = pack.id;
      opt.textContent = pack.name;
      this.selectEl.appendChild(opt);
    }
    const customOpt = document.createElement("option");
    customOpt.value = CUSTOM_PACK_OPTION_VALUE;
    customOpt.textContent = "Custom JSON…";
    this.selectEl.appendChild(customOpt);
  }

  private syncDiagnosticRows(vm: LinterRailViewModel): void {
    this.listEl.replaceChildren();
    for (const diag of vm.diagnostics) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jiwa-linter-item";
      btn.dataset.testid = "linter-item";
      btn.dataset.lintCode = diag.code;
      const primaryEventId = diag.eventIds[0] ?? "";
      btn.dataset.eventId = primaryEventId;
      const selected = vm.isDiagnosticSelected(diag);
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-pressed", selected ? "true" : "false");
      btn.textContent = `${diag.code}: ${diag.message}`;
      btn.addEventListener("click", () => {
        if (!primaryEventId) return;
        this.dispatch?.({ type: "JumpToDiagnostic", eventId: primaryEventId });
      });
      this.listEl.appendChild(btn);
    }
  }
}
