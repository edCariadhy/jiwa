import type { ClefKind, PartDTO, PartRole, ScoreDTO } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { CANONICAL_PART_ROLES, EnsemblePartPolicy, PART_ROLE_LABELS, TRANSPOSITION_PRESETS, TranspositionSelectModel } from "../domain/ensemblePartPolicy";
import { STAFF_ADD_CATALOG, StaffArrangePolicy } from "../domain/staffArrangePolicy";
import { ArrangeNotationPaletteView } from "./arrangeNotationPaletteView";

export interface ArrangeLeftDockCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
}

const CLEF_OPTIONS: readonly { readonly value: ClefKind; readonly label: string }[] = [
  { value: "treble", label: "Treble" },
  { value: "treble-8vb", label: "Treble 8vb" },
  { value: "alto", label: "Alto" },
  { value: "tenor", label: "Tenor" },
  { value: "bass", label: "Bass" },
];
const ROLE_OPTIONS = CANONICAL_PART_ROLES.map((r) => ({ value: r, label: PART_ROLE_LABELS[r] }));
const TRANSPOSE_OPTIONS = TRANSPOSITION_PRESETS.map((p) => ({ value: p.id, label: p.label }));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function appendOptions(sel: HTMLSelectElement, items: readonly { readonly value: string; readonly label: string }[]): void {
  for (const item of items) {
    const opt = document.createElement("option");
    opt.value = item.value;
    opt.textContent = item.label;
    sel.appendChild(opt);
  }
}

function syncSelectValue(sel: HTMLSelectElement, expected: string): void {
  if (typeof document !== "undefined" && document.activeElement === sel) return;
  if (sel.value !== expected) sel.value = expected;
}

/** Pure zero-DOM Value Object projecting EditorSnapshot into Arrange Left Dock state. */
export class ArrangeLeftDockViewModel {
  public readonly visible: boolean;
  public readonly score: ScoreDTO | null;
  public readonly parts: readonly PartDTO[];
  public readonly activePartId: string | null;
  public readonly canRemovePart: boolean;
  public readonly readOnly: boolean;

  private constructor(snap: EditorSnapshot) {
    this.score = snap.score;
    this.visible = snap.posture === "arrange" && snap.score !== null;
    this.parts = snap.score?.parts ?? [];
    this.activePartId = snap.score ? EnsemblePartPolicy.resolveActivePart(snap.score, snap.cursor, snap.selection)?.partId ?? null : null;
    this.readOnly = snap.rehearsal.readOnlyHashLock;
    this.canRemovePart = StaffArrangePolicy.canRemovePart(snap.score) && !this.readOnly;
  }

  public static fromSnapshot(snap: EditorSnapshot): ArrangeLeftDockViewModel {
    return new ArrangeLeftDockViewModel(snap);
  }

  public structuralSignature(): string {
    const partSig = this.parts
      .map((p) => {
        const staves = p.staves.map((s) => `${s.staffId}:${s.clef}`).join(",");
        const tr = p.transpose ? `${p.transpose.diatonic ?? 0}:${p.transpose.chromatic ?? 0}:${p.transpose.octaveChange ?? 0}` : "0:0:0";
        return `${p.partId}|${p.name}|${p.shortName}|${p.role}|${staves}|${tr}`;
      })
      .join(";");
    return `${this.parts.length}:${this.readOnly ? "1" : "0"}::${partSig}`;
  }

  public isActivePart(partId: string): boolean { return this.activePartId === partId; }
  public isVocalDivisiEligible(part: PartDTO): boolean { return StaffArrangePolicy.isVocalDivisiEligible(part.role); }
  public transpositionModelFor(part: PartDTO): TranspositionSelectModel { return TranspositionSelectModel.fromPart(part); }
}

interface PartRowRef {
  readonly row: HTMLDivElement;
  readonly selectBtn: HTMLButtonElement;
  readonly splitBtn: HTMLButtonElement | null;
  readonly removeBtn: HTMLButtonElement;
  readonly clefSelects: readonly HTMLSelectElement[];
  readonly instrumentSelect: HTMLSelectElement;
  readonly transposeSelect: HTMLSelectElement;
}

/**
 * Collapsible Arrange-only Left Studio Dock (Parts & Staves + Notation tabs).
 * Renders 0 DOM children in Rehearse and Hero empty states (M-9.1).
 */
export class ArrangeLeftDockView {
  public readonly root: HTMLElement;
  private readonly cb: ArrangeLeftDockCallbacks;
  private readonly headerEl: HTMLDivElement;
  private readonly titleEl: HTMLSpanElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly tabsEl: HTMLDivElement;
  private readonly partsTabBtn: HTMLButtonElement;
  private readonly notationTabBtn: HTMLButtonElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly partsPanel: HTMLDivElement;
  private readonly partsList: HTMLDivElement;
  private readonly addToggleBtn: HTMLButtonElement;
  private readonly addPicker: HTMLDivElement;
  private readonly notationPanel: HTMLDivElement;
  private readonly notationPalette: ArrangeNotationPaletteView;
  private readonly rowRefs = new Map<string, PartRowRef>();
  private collapsed = false;
  private activeTab: "parts" | "notation" = "parts";
  private addPickerOpen = false;
  private mountedInArrange = false;
  private lastStructSig = "";
  private currentScore: ScoreDTO | null = null;

  public constructor(cb: ArrangeLeftDockCallbacks) {
    this.cb = cb;
    this.root = el("aside", "jiwa-left-dock");
    this.root.dataset.testid = "arrange-left-dock";
    this.root.setAttribute("aria-label", "Arrange Studio Dock");
    this.root.hidden = true;

    this.headerEl = el("div", "jiwa-dock-header");
    this.titleEl = el("span", "jiwa-dock-title", "Studio");
    this.toggleBtn = this.buildButton("jiwa-btn", "«", "arrange-left-dock-toggle", () => {
      this.collapsed = !this.collapsed;
      this.syncCollapseAndTabs();
      this.cb.focusCanvas();
    });
    this.toggleBtn.setAttribute("aria-expanded", "true");
    this.toggleBtn.setAttribute("aria-label", "Toggle Arrange Studio Dock");
    this.headerEl.append(this.titleEl, this.toggleBtn);

    this.tabsEl = el("div", "jiwa-dock-tabs");
    this.tabsEl.setAttribute("role", "tablist");
    this.partsTabBtn = this.buildTab("dock-tab-parts", "Parts & Staves", () => { this.activeTab = "parts"; this.syncCollapseAndTabs(); });
    this.notationTabBtn = this.buildTab("dock-tab-notation", "Notation", () => { this.activeTab = "notation"; this.syncCollapseAndTabs(); });
    this.tabsEl.append(this.partsTabBtn, this.notationTabBtn);

    this.bodyEl = el("div", "jiwa-dock-body");
    this.partsPanel = el("div", "");
    this.partsPanel.setAttribute("role", "tabpanel");
    this.partsList = el("div", "jiwa-part-row-controls");
    this.addToggleBtn = this.buildButton("jiwa-btn", "+ Add Staff", "", () => { this.addPickerOpen = !this.addPickerOpen; this.syncAddPicker(); });
    this.addToggleBtn.setAttribute("aria-expanded", "false");
    this.addPicker = this.buildAddPartPicker();
    this.partsPanel.append(this.partsList, this.addToggleBtn, this.addPicker);

    this.notationPanel = el("div", "");
    this.notationPanel.setAttribute("role", "tabpanel");
    this.notationPanel.hidden = true;
    this.notationPalette = new ArrangeNotationPaletteView(cb);
    this.notationPanel.appendChild(this.notationPalette.root);
    this.bodyEl.append(this.partsPanel, this.notationPanel);
  }

  public render(snap: EditorSnapshot): void {
    const vm = ArrangeLeftDockViewModel.fromSnapshot(snap);
    this.currentScore = vm.score;
    if (!vm.visible) {
      this.root.hidden = true;
      this.root.replaceChildren();
      this.mountedInArrange = false;
      this.lastStructSig = "";
      this.addPickerOpen = false;
      this.rowRefs.clear();
      return;
    }
    if (!this.mountedInArrange) {
      this.root.hidden = false;
      this.root.append(this.headerEl, this.tabsEl, this.bodyEl);
      this.mountedInArrange = true;
    }
    const sig = vm.structuralSignature();
    if (sig !== this.lastStructSig) {
      this.rebuildPartRows(vm);
      this.lastStructSig = sig;
    }
    this.patchPartRows(vm);
    this.addToggleBtn.disabled = vm.readOnly;
    if (vm.readOnly) this.addPickerOpen = false;
    this.syncAddPicker();
    this.syncCollapseAndTabs();
    this.notationPalette.render(snap);
  }

  private rebuildPartRows(vm: ArrangeLeftDockViewModel): void {
    this.partsList.replaceChildren();
    this.rowRefs.clear();
    for (const part of vm.parts) {
      const ref = this.buildPartRow(part, vm);
      this.rowRefs.set(part.partId, ref);
      this.partsList.appendChild(ref.row);
    }
  }

  private patchPartRows(vm: ArrangeLeftDockViewModel): void {
    for (const part of vm.parts) {
      const ref = this.rowRefs.get(part.partId);
      if (!ref) continue;
      const active = vm.isActivePart(part.partId);
      ref.row.classList.toggle("is-active", active);
      if (active) ref.selectBtn.setAttribute("aria-current", "true");
      else ref.selectBtn.removeAttribute("aria-current");
      ref.removeBtn.disabled = !vm.canRemovePart;
      if (ref.splitBtn) ref.splitBtn.disabled = vm.readOnly;
      part.staves.forEach((staff, idx) => {
        const cs = ref.clefSelects[idx];
        if (!cs) return;
        cs.disabled = vm.readOnly;
        syncSelectValue(cs, staff.clef);
      });
      ref.instrumentSelect.disabled = vm.readOnly;
      syncSelectValue(ref.instrumentSelect, part.role);
      ref.transposeSelect.disabled = vm.readOnly;
      syncSelectValue(ref.transposeSelect, vm.transpositionModelFor(part).selectedValue);
    }
  }

  private buildPartRow(part: PartDTO, vm: ArrangeLeftDockViewModel): PartRowRef {
    const row = el("div", "jiwa-part-row");
    row.dataset.testid = "part-row";
    row.dataset.partId = part.partId;
    const header = el("div", "jiwa-part-row-header");
    const selectBtn = this.buildButton("jiwa-btn", part.name, "part-select-btn", () => {
      this.cb.dispatch({ type: "FocusPart", partId: part.partId });
      this.cb.focusCanvas();
    });
    const removeBtn = this.buildButton("jiwa-btn", "Remove", "part-remove-btn", () => {
      this.cb.dispatch({ type: "RemovePart", partId: part.partId });
      this.cb.focusCanvas();
    });
    removeBtn.disabled = !vm.canRemovePart;
    header.append(selectBtn, removeBtn);

    const controls = el("div", "jiwa-part-row-controls");
    const clefSelects = part.staves.map((staff) => {
      const sel = this.buildClefSelect(staff.staffId, staff.clef, vm.readOnly);
      controls.appendChild(sel);
      return sel;
    });
    const instrumentSelect = this.buildInstrumentSelect(part.partId, part.role, vm.readOnly);
    const transposeSelect = this.buildTranspositionSelect(part, vm);
    controls.append(instrumentSelect, transposeSelect);

    const split = vm.isVocalDivisiEligible(part) ? this.buildSplitDivisiActions(part.partId, vm.readOnly) : null;
    if (split) row.append(header, controls, split.actions);
    else row.append(header, controls);
    return { row, selectBtn, splitBtn: split?.btn ?? null, removeBtn, clefSelects, instrumentSelect, transposeSelect };
  }

  private buildSplitDivisiActions(partId: string, readOnly: boolean): { actions: HTMLDivElement; btn: HTMLButtonElement } {
    const actions = el("div", "jiwa-part-row-actions");
    const btn = this.buildButton("jiwa-btn", "Split Divisi", "part-split-divisi-btn", () => {
      const action = this.currentScore ? StaffArrangePolicy.buildSplitDivisiAction(this.currentScore, partId) : null;
      if (!action) return;
      this.cb.dispatch(action);
      this.cb.focusCanvas();
    });
    btn.disabled = readOnly;
    actions.appendChild(btn);
    return { actions, btn };
  }

  private buildClefSelect(staffId: string, clef: ClefKind, readOnly: boolean): HTMLSelectElement {
    const sel = this.createSelect("part-row-clef", `Clef for staff ${staffId}`, readOnly, CLEF_OPTIONS, clef);
    sel.dataset.staffId = staffId;
    sel.addEventListener("change", () => {
      this.cb.dispatch({ type: "SetStaffClef", staffId, clef: sel.value as ClefKind });
      this.cb.focusCanvas();
    });
    return sel;
  }

  private buildInstrumentSelect(partId: string, role: PartRole, readOnly: boolean): HTMLSelectElement {
    const sel = this.createSelect("part-row-instrument", `Instrument for part ${partId}`, readOnly, ROLE_OPTIONS, role);
    sel.addEventListener("change", () => {
      this.cb.dispatch({ type: "SetPartInstrument", partId, role: sel.value as PartRole });
      this.cb.focusCanvas();
    });
    return sel;
  }

  private buildTranspositionSelect(part: PartDTO, vm: ArrangeLeftDockViewModel): HTMLSelectElement {
    const model = vm.transpositionModelFor(part);
    const sel = this.createSelect("part-row-transposition", `Transposition for part ${part.partId}`, vm.readOnly, TRANSPOSE_OPTIONS, model.selectedValue);
    const custom = model.customOption();
    if (custom) {
      const opt = document.createElement("option");
      opt.value = custom.value;
      opt.textContent = custom.label;
      opt.dataset.custom = "true";
      sel.appendChild(opt);
      sel.value = custom.value;
    }
    sel.addEventListener("change", () => {
      const parsed = TranspositionSelectModel.parseOptionValue(sel.value);
      if (!parsed.ok) return;
      this.cb.dispatch({ type: "SetPartTransposition", partId: part.partId, transpose: parsed.transpose });
      this.cb.focusCanvas();
    });
    return sel;
  }

  private buildAddPartPicker(): HTMLDivElement {
    const picker = el("div", "jiwa-add-part-picker");
    picker.dataset.testid = "add-part-picker";
    picker.hidden = true;
    for (const group of STAFF_ADD_CATALOG) {
      const wrap = el("div", "jiwa-add-part-group");
      wrap.appendChild(el("div", "jiwa-add-part-group-title", group.label));
      for (const item of group.items) {
        const btn = this.buildButton("jiwa-btn", item.label, "", () => {
          const action = this.currentScore ? StaffArrangePolicy.buildCatalogAddPartAction(this.currentScore, item.id) : null;
          if (!action) return;
          this.addPickerOpen = false;
          this.syncAddPicker();
          this.cb.dispatch(action);
          this.cb.focusCanvas();
        });
        btn.dataset.templateId = item.id;
        wrap.appendChild(btn);
      }
      picker.appendChild(wrap);
    }
    return picker;
  }

  private syncAddPicker(): void {
    this.addPicker.hidden = !this.addPickerOpen;
    this.addToggleBtn.setAttribute("aria-expanded", String(this.addPickerOpen));
  }

  private syncCollapseAndTabs(): void {
    this.root.classList.toggle("is-collapsed", this.collapsed);
    this.titleEl.hidden = this.collapsed;
    this.toggleBtn.setAttribute("aria-expanded", String(!this.collapsed));
    this.toggleBtn.textContent = this.collapsed ? "»" : "«";
    this.tabsEl.hidden = this.collapsed;
    this.bodyEl.hidden = this.collapsed;
    const partsActive = this.activeTab === "parts";
    this.partsTabBtn.setAttribute("aria-selected", String(partsActive));
    this.partsTabBtn.classList.toggle("is-active", partsActive);
    this.notationTabBtn.setAttribute("aria-selected", String(!partsActive));
    this.notationTabBtn.classList.toggle("is-active", !partsActive);
    this.partsPanel.hidden = !partsActive;
    this.notationPanel.hidden = partsActive;
  }

  private createSelect(testId: string, ariaLabel: string, disabled: boolean, options: readonly { readonly value: string; readonly label: string }[], value: string): HTMLSelectElement {
    const sel = el("select", "jiwa-token-chip");
    sel.dataset.testid = testId;
    sel.setAttribute("aria-label", ariaLabel);
    sel.disabled = disabled;
    appendOptions(sel, options);
    sel.value = value;
    return sel;
  }

  private buildButton(className: string, label: string, testId: string, onClick: () => void): HTMLButtonElement {
    const btn = el("button", className, label);
    btn.type = "button";
    if (testId) btn.dataset.testid = testId;
    btn.addEventListener("click", onClick);
    return btn;
  }

  private buildTab(testId: string, label: string, onClick: () => void): HTMLButtonElement {
    const btn = this.buildButton("jiwa-dock-tab", label, testId, onClick);
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", "false");
    return btn;
  }
}
