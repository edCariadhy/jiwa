import type { ClefKind, PartDTO, PartRole, ScoreDTO } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import {
  CANONICAL_PART_ROLES,
  EnsemblePartPolicy,
  PART_ROLE_LABELS,
  TRANSPOSITION_PRESETS,
  TranspositionSelectModel,
} from "../domain/ensemblePartPolicy";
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

/**
 * Pure zero-DOM Value Object projecting EditorSnapshot into Arrange Left Dock state.
 */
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
    this.activePartId = snap.score
      ? EnsemblePartPolicy.resolveActivePart(snap.score, snap.cursor, snap.selection)?.partId ?? null
      : null;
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
        const tr = p.transpose
          ? `${p.transpose.diatonic ?? 0}:${p.transpose.chromatic ?? 0}:${p.transpose.octaveChange ?? 0}`
          : "0:0:0";
        return `${p.partId}|${p.name}|${p.shortName}|${p.role}|${staves}|${tr}`;
      })
      .join(";");
    return `${this.parts.length}:${this.readOnly ? "1" : "0"}::${partSig}`;
  }

  public isActivePart(partId: string): boolean {
    return this.activePartId === partId;
  }

  public isVocalDivisiEligible(part: PartDTO): boolean {
    return StaffArrangePolicy.isVocalDivisiEligible(part.role);
  }

  public transpositionModelFor(part: PartDTO): TranspositionSelectModel {
    return TranspositionSelectModel.fromPart(part);
  }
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

    this.root = document.createElement("aside");
    this.root.className = "jiwa-left-dock";
    this.root.dataset.testid = "arrange-left-dock";
    this.root.setAttribute("aria-label", "Arrange Studio Dock");
    this.root.hidden = true;

    this.headerEl = document.createElement("div");
    this.headerEl.className = "jiwa-dock-header";
    const title = document.createElement("span");
    title.className = "jiwa-dock-title";
    title.textContent = "Studio";
    this.toggleBtn = document.createElement("button");
    this.toggleBtn.type = "button";
    this.toggleBtn.className = "jiwa-btn";
    this.toggleBtn.dataset.testid = "arrange-left-dock-toggle";
    this.toggleBtn.setAttribute("aria-expanded", "true");
    this.toggleBtn.setAttribute("aria-label", "Toggle Arrange Studio Dock");
    this.toggleBtn.textContent = "«";
    this.toggleBtn.addEventListener("click", () => {
      this.collapsed = !this.collapsed;
      this.syncCollapseAndTabs();
      this.cb.focusCanvas();
    });
    this.headerEl.append(title, this.toggleBtn);

    this.tabsEl = document.createElement("div");
    this.tabsEl.className = "jiwa-dock-tabs";
    this.tabsEl.setAttribute("role", "tablist");
    this.partsTabBtn = this.buildTab("dock-tab-parts", "Parts & Staves", () => {
      this.activeTab = "parts";
      this.syncCollapseAndTabs();
    });
    this.notationTabBtn = this.buildTab("dock-tab-notation", "Notation", () => {
      this.activeTab = "notation";
      this.syncCollapseAndTabs();
    });
    this.tabsEl.append(this.partsTabBtn, this.notationTabBtn);

    this.bodyEl = document.createElement("div");
    this.bodyEl.className = "jiwa-dock-body";

    this.partsPanel = document.createElement("div");
    this.partsPanel.setAttribute("role", "tabpanel");
    this.partsList = document.createElement("div");
    this.partsList.className = "jiwa-part-row-controls";

    this.addToggleBtn = document.createElement("button");
    this.addToggleBtn.type = "button";
    this.addToggleBtn.className = "jiwa-btn";
    this.addToggleBtn.textContent = "+ Add Staff";
    this.addToggleBtn.setAttribute("aria-expanded", "false");
    this.addToggleBtn.addEventListener("click", () => {
      this.addPickerOpen = !this.addPickerOpen;
      this.syncAddPicker();
    });

    this.addPicker = this.buildAddPartPicker();
    this.partsPanel.append(this.partsList, this.addToggleBtn, this.addPicker);

    this.notationPanel = document.createElement("div");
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
      for (const cs of ref.clefSelects) cs.disabled = vm.readOnly;
      ref.instrumentSelect.disabled = vm.readOnly;
      ref.transposeSelect.disabled = vm.readOnly;
    }
  }

  private buildPartRow(part: PartDTO, vm: ArrangeLeftDockViewModel): PartRowRef {
    const row = document.createElement("div");
    row.className = "jiwa-part-row";
    row.dataset.testid = "part-row";
    row.dataset.partId = part.partId;

    const header = document.createElement("div");
    header.className = "jiwa-part-row-header";
    const selectBtn = document.createElement("button");
    selectBtn.type = "button";
    selectBtn.className = "jiwa-btn";
    selectBtn.dataset.testid = "part-select-btn";
    selectBtn.textContent = part.name;
    selectBtn.addEventListener("click", () => {
      this.cb.dispatch({ type: "FocusPart", partId: part.partId });
      this.cb.focusCanvas();
    });

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "jiwa-btn";
    removeBtn.dataset.testid = "part-remove-btn";
    removeBtn.textContent = "Remove";
    removeBtn.disabled = !vm.canRemovePart;
    removeBtn.addEventListener("click", () => {
      this.cb.dispatch({ type: "RemovePart", partId: part.partId });
      this.cb.focusCanvas();
    });
    header.append(selectBtn, removeBtn);

    const controls = document.createElement("div");
    controls.className = "jiwa-part-row-controls";
    const clefSelects = part.staves.map((staff) => {
      const sel = this.buildClefSelect(staff.staffId, staff.clef, vm.readOnly);
      controls.appendChild(sel);
      return sel;
    });
    const instrumentSelect = this.buildInstrumentSelect(part.partId, part.role, vm.readOnly);
    const transposeSelect = this.buildTranspositionSelect(part, vm);
    controls.append(instrumentSelect, transposeSelect);

    let splitBtn: HTMLButtonElement | null = null;
    if (vm.isVocalDivisiEligible(part)) {
      const actions = document.createElement("div");
      actions.className = "jiwa-part-row-actions";
      splitBtn = document.createElement("button");
      splitBtn.type = "button";
      splitBtn.className = "jiwa-btn";
      splitBtn.dataset.testid = "part-split-divisi-btn";
      splitBtn.textContent = "Split Divisi";
      splitBtn.disabled = vm.readOnly;
      splitBtn.addEventListener("click", () => {
        if (!this.currentScore) return;
        const action = StaffArrangePolicy.buildSplitDivisiAction(this.currentScore, part.partId);
        if (!action) return;
        this.cb.dispatch(action);
        this.cb.focusCanvas();
      });
      actions.appendChild(splitBtn);
      row.append(header, controls, actions);
    } else {
      row.append(header, controls);
    }

    return { row, selectBtn, splitBtn, removeBtn, clefSelects, instrumentSelect, transposeSelect };
  }

  private buildClefSelect(staffId: string, clef: ClefKind, readOnly: boolean): HTMLSelectElement {
    const sel = document.createElement("select");
    sel.className = "jiwa-token-chip";
    sel.dataset.testid = "part-row-clef";
    sel.dataset.staffId = staffId;
    sel.setAttribute("aria-label", `Clef for staff ${staffId}`);
    sel.disabled = readOnly;
    for (const opt of CLEF_OPTIONS) {
      const el = document.createElement("option");
      el.value = opt.value;
      el.textContent = opt.label;
      sel.appendChild(el);
    }
    sel.value = clef;
    sel.addEventListener("change", () => {
      this.cb.dispatch({ type: "SetStaffClef", staffId, clef: sel.value as ClefKind });
      this.cb.focusCanvas();
    });
    return sel;
  }

  private buildInstrumentSelect(partId: string, role: PartRole, readOnly: boolean): HTMLSelectElement {
    const sel = document.createElement("select");
    sel.className = "jiwa-token-chip";
    sel.dataset.testid = "part-row-instrument";
    sel.setAttribute("aria-label", `Instrument for part ${partId}`);
    sel.disabled = readOnly;
    for (const r of CANONICAL_PART_ROLES) {
      const opt = document.createElement("option");
      opt.value = r;
      opt.textContent = PART_ROLE_LABELS[r];
      sel.appendChild(opt);
    }
    sel.value = role;
    sel.addEventListener("change", () => {
      this.cb.dispatch({ type: "SetPartInstrument", partId, role: sel.value as PartRole });
      this.cb.focusCanvas();
    });
    return sel;
  }

  private buildTranspositionSelect(part: PartDTO, vm: ArrangeLeftDockViewModel): HTMLSelectElement {
    const sel = document.createElement("select");
    sel.className = "jiwa-token-chip";
    sel.dataset.testid = "part-row-transposition";
    sel.setAttribute("aria-label", `Transposition for part ${part.partId}`);
    sel.disabled = vm.readOnly;
    for (const preset of TRANSPOSITION_PRESETS) {
      const opt = document.createElement("option");
      opt.value = preset.id;
      opt.textContent = preset.label;
      sel.appendChild(opt);
    }
    const model = vm.transpositionModelFor(part);
    const custom = model.customOption();
    if (custom) {
      const opt = document.createElement("option");
      opt.value = custom.value;
      opt.textContent = custom.label;
      opt.dataset.custom = "true";
      sel.appendChild(opt);
    }
    sel.value = model.selectedValue;
    sel.addEventListener("change", () => {
      const parsed = TranspositionSelectModel.parseOptionValue(sel.value);
      if (!parsed.ok) return;
      this.cb.dispatch({ type: "SetPartTransposition", partId: part.partId, transpose: parsed.transpose });
      this.cb.focusCanvas();
    });
    return sel;
  }

  private buildAddPartPicker(): HTMLDivElement {
    const picker = document.createElement("div");
    picker.className = "jiwa-add-part-picker";
    picker.dataset.testid = "add-part-picker";
    picker.hidden = true;

    for (const group of STAFF_ADD_CATALOG) {
      const wrap = document.createElement("div");
      wrap.className = "jiwa-add-part-group";
      const heading = document.createElement("div");
      heading.className = "jiwa-add-part-group-title";
      heading.textContent = group.label;
      wrap.appendChild(heading);

      for (const item of group.items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "jiwa-btn";
        btn.dataset.templateId = item.id;
        btn.textContent = item.label;
        btn.addEventListener("click", () => {
          if (!this.currentScore) return;
          const action = StaffArrangePolicy.buildCatalogAddPartAction(this.currentScore, item.id);
          if (!action) return;
          this.addPickerOpen = false;
          this.syncAddPicker();
          this.cb.dispatch(action);
          this.cb.focusCanvas();
        });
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

  private buildTab(testId: string, label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "jiwa-dock-tab";
    btn.dataset.testid = testId;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", "false");
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }
}
