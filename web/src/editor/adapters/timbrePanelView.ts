import type { CustomTimbrePreset, PartDTO, PartTimbrePlan, TimbrePresetID, TimbreShape } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import {
  CustomTimbreNameVO,
  EDITOR_BUILTIN_TIMBRE_PRESETS,
  TIMBRE_SHAPE_BOUNDS,
  TimbrePolicy,
} from "../domain/timbrePolicy";

import type {
  EditorLocalSoundFontMetadata, EditorPlaybackQualityMode,
  EditorPlaybackQualityPort, EditorSoundEngineStatus,
} from "./editorSoundEnginePort";
import { TimbreSoundEngineSectionView, type SoundEnginePreferenceStorePort, type TimbreSoundEngineCallbacks } from "./timbreSoundEngineSection";

export type { EditorPlaybackQualityMode, EditorPlaybackQualityPort };

export interface TimbrePanelCallbacks extends Partial<TimbreSoundEngineCallbacks> {
  readonly dispatch: (action: EditorAction) => void;
  readonly getQualityMode?: () => EditorPlaybackQualityMode;
  readonly onSelectQualityMode?: (mode: EditorPlaybackQualityMode) => void;
  readonly preferenceStore?: SoundEnginePreferenceStorePort;
}

function hasSoundEngineCallbacks(cb: TimbrePanelCallbacks): cb is TimbrePanelCallbacks & TimbreSoundEngineCallbacks {
  return Boolean(
    cb.getSoundEngineStatus && cb.onSelectSoundEngine && cb.getLocalSoundFont &&
    cb.onLoadLocalSoundFont && cb.onClearLocalSoundFont
  );
}

type SliderFieldKey = "brightnessPct" | "attackMs" | "releaseMs" | "vibratoDepthCents" | "warmthPct" | "vowelMorphPct";

interface SliderSpec { readonly field: SliderFieldKey; readonly testId: string; readonly label: string; readonly format: (value: number) => string; }

const SLIDER_SPECS: readonly SliderSpec[] = [
  { field: "brightnessPct", testId: "timbre-slider-brightness", label: "Brightness", format: (v) => `${v}%` },
  { field: "attackMs", testId: "timbre-slider-attack", label: "Attack", format: (v) => `${v} ms` },
  { field: "releaseMs", testId: "timbre-slider-release", label: "Release", format: (v) => `${v} ms` },
  { field: "vibratoDepthCents", testId: "timbre-slider-vibrato-depth", label: "Vibrato", format: (v) => `${v} ct` },
  { field: "warmthPct", testId: "timbre-slider-warmth", label: "Warmth", format: (v) => `${v}%` },
  { field: "vowelMorphPct", testId: "timbre-slider-vowel-morph", label: "Vowel Morph", format: (v) => TimbrePanelViewModel.formatVowelMorph(v) },
];

interface SliderControl { readonly spec: SliderSpec; readonly input: HTMLInputElement; readonly output: HTMLOutputElement; }

/**
 * Pure presentation Value Object projecting EditorSnapshot into renderable timbre drawer state.
 * Zero DOM dependencies.
 */
export class TimbrePanelViewModel {
  public readonly visible: boolean;
  public readonly parts: readonly PartDTO[];
  public readonly activePartId: string | null;
  public readonly plan: PartTimbrePlan | null;
  public readonly customPresets: readonly CustomTimbrePreset[];
  public readonly readOnly: boolean;
  public readonly isCustomSelected: boolean;

  private constructor(params: {
    readonly visible: boolean; readonly parts: readonly PartDTO[]; readonly activePartId: string | null;
    readonly plan: PartTimbrePlan | null; readonly customPresets: readonly CustomTimbrePreset[]; readonly readOnly: boolean;
  }) {
    this.visible = params.visible;
    this.parts = params.parts;
    this.activePartId = params.activePartId;
    this.plan = params.plan;
    this.customPresets = params.customPresets;
    this.readOnly = params.readOnly;
    this.isCustomSelected = params.plan !== null && params.plan.presetId.startsWith("custom:");
  }

  public get canMutate(): boolean {
    return this.plan !== null && !this.readOnly;
  }

  public get canDeleteCustom(): boolean {
    return this.isCustomSelected && !this.readOnly;
  }

  public static fromSnapshot(snap: EditorSnapshot): TimbrePanelViewModel {
    const score = snap.score;
    const visible = snap.timbrePanelOpen && score !== null;
    if (!score) {
      return new TimbrePanelViewModel({
        visible: false,
        parts: [],
        activePartId: null,
        plan: null,
        customPresets: snap.storedCustomTimbres,
        readOnly: snap.rehearsal.readOnlyHashLock,
      });
    }
    const activePartId = TimbrePolicy.resolveTargetPartId(score, snap.timbreTargetPartId, snap.cursor);
    const plan = TimbrePolicy.resolvePartTimbrePlan(score, activePartId, snap.storedCustomTimbres) ?? null;
    const customPresets = TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], snap.storedCustomTimbres);
    return new TimbrePanelViewModel({
      visible,
      parts: score.parts,
      activePartId,
      plan,
      customPresets,
      readOnly: snap.rehearsal.readOnlyHashLock,
    });
  }

  public static formatVowelMorph(pct: number): string {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (clamped < 17) return `Hum (${clamped}%)`;
    if (clamped < 50) return `Ooh (${clamped}%)`;
    if (clamped < 84) return `Aah (${clamped}%)`;
    return `Eeh (${clamped}%)`;
  }

  public partOptionsSignature(): string {
    return this.parts.map((p) => `${p.partId}:${p.name}`).join("|");
  }

  public presetOptionsSignature(): string {
    return this.customPresets.map((p) => `${p.id}:${p.name}`).join("|");
  }
}

/**
 * Modeless floating Playback Timbre drawer.
 * Creates controls once and updates them in place so focus never drops while dragging or typing.
 */
export class TimbrePanelView {
  public readonly root: HTMLElement;
  private readonly cb: TimbrePanelCallbacks;
  private readonly readOnlyBanner: HTMLParagraphElement;
  private readonly soundEngineSection: TimbreSoundEngineSectionView | null;
  private readonly qualitySelect: HTMLSelectElement | null;
  private readonly partSelect: HTMLSelectElement;
  private readonly presetSelect: HTMLSelectElement;
  private readonly sliders: readonly SliderControl[];
  private readonly resetBtn: HTMLButtonElement;
  private readonly customNameInput: HTMLInputElement;
  private readonly saveCustomBtn: HTMLButtonElement;
  private readonly deleteCustomBtn: HTMLButtonElement;
  private readonly feedback: HTMLParagraphElement;

  private activePartId: string | null = null;
  private activePresetId: TimbrePresetID | null = null;
  private lastPartSig = "";
  private lastPresetSig = "";
  private hasValidationError = false;

  public constructor(cb: TimbrePanelCallbacks) {
    this.cb = cb;

    this.root = document.createElement("aside");
    this.root.id = "jiwa-timbre-panel";
    this.root.className = "jiwa-timbre-panel";
    this.root.dataset.testid = "timbre-panel";
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "Playback Timbre");
    this.root.tabIndex = -1;
    this.root.hidden = true;

    this.root.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault(); ev.stopPropagation(); this.cb.dispatch({ type: "CloseTimbrePanel" });
    });

    const header = document.createElement("div"); header.className = "jiwa-timbre-header";
    const title = document.createElement("h2"); title.className = "jiwa-timbre-title"; title.textContent = "Playback Timbre";
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "jiwa-btn";
    closeBtn.dataset.testid = "timbre-close-btn"; closeBtn.setAttribute("aria-label", "Close Playback Timbre"); closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => this.cb.dispatch({ type: "CloseTimbrePanel" }));
    header.append(title, closeBtn);

    this.readOnlyBanner = document.createElement("p"); this.readOnlyBanner.className = "jiwa-timbre-readonly";
    this.readOnlyBanner.textContent = "Read-only rehearsal link — timbre editing is disabled."; this.readOnlyBanner.hidden = true;
    this.soundEngineSection = hasSoundEngineCallbacks(cb) ? new TimbreSoundEngineSectionView(cb, cb.preferenceStore) : null;
    this.qualitySelect = cb.getQualityMode && cb.onSelectQualityMode ? this.buildQualitySelect(cb.getQualityMode, cb.onSelectQualityMode) : null;

    this.partSelect = document.createElement("select");
    this.partSelect.className = "jiwa-timbre-select";
    this.partSelect.dataset.testid = "timbre-part-select";
    this.partSelect.setAttribute("aria-label", "Target Part");
    this.partSelect.addEventListener("change", () => {
      if (!this.partSelect.value) return;
      this.cb.dispatch({ type: "SelectTimbrePart", partId: this.partSelect.value });
    });

    this.presetSelect = document.createElement("select");
    this.presetSelect.className = "jiwa-timbre-select";
    this.presetSelect.dataset.testid = "timbre-preset-select";
    this.presetSelect.setAttribute("aria-label", "Timbre Preset");
    this.presetSelect.addEventListener("change", () => {
      if (!this.activePartId || !this.presetSelect.value) return;
      this.cb.dispatch({
        type: "SetPartTimbrePreset",
        partId: this.activePartId,
        presetId: this.presetSelect.value,
      });
    });

    const slidersWrap = document.createElement("div");
    slidersWrap.className = "jiwa-timbre-sliders";
    this.sliders = SLIDER_SPECS.map((spec) => {
      const row = document.createElement("div");
      row.className = "jiwa-timbre-slider-row";

      const labelRow = document.createElement("div");
      labelRow.className = "jiwa-timbre-slider-label";
      const label = document.createElement("label");
      const inputId = `jiwa-${spec.testId}`;
      label.htmlFor = inputId;
      label.textContent = spec.label;

      const output = document.createElement("output");
      output.htmlFor = inputId;
      output.className = "jiwa-timbre-output";
      labelRow.append(label, output);

      const input = document.createElement("input");
      input.id = inputId;
      input.type = "range";
      input.className = "jiwa-timbre-range";
      input.dataset.testid = spec.testId;
      const [min, max] = TIMBRE_SHAPE_BOUNDS[spec.field];
      input.min = String(min);
      input.max = String(max);
      input.step = "1";

      const emitShape = () => {
        if (!this.activePartId) return;
        const val = Number(input.value);
        output.textContent = spec.format(val);
        const patch: TimbreShape = { [spec.field]: val };
        this.cb.dispatch({
          type: "UpdatePartTimbreShape",
          partId: this.activePartId,
          patch,
        });
      };
      input.addEventListener("input", emitShape);
      input.addEventListener("change", emitShape);

      row.append(labelRow, input);
      slidersWrap.appendChild(row);
      return { spec, input, output };
    });

    this.resetBtn = document.createElement("button");
    this.resetBtn.type = "button";
    this.resetBtn.className = "jiwa-btn";
    this.resetBtn.dataset.testid = "timbre-reset-btn";
    this.resetBtn.textContent = "Reset to Role Default";
    this.resetBtn.addEventListener("click", () => {
      if (!this.activePartId) return;
      this.cb.dispatch({ type: "ResetPartTimbre", partId: this.activePartId });
    });

    const customSection = document.createElement("div");
    customSection.className = "jiwa-timbre-custom";

    this.customNameInput = document.createElement("input");
    this.customNameInput.type = "text";
    this.customNameInput.maxLength = 80;
    this.customNameInput.className = "jiwa-timbre-input";
    this.customNameInput.dataset.testid = "timbre-save-custom-name";
    this.customNameInput.placeholder = "Custom preset name…";
    this.customNameInput.setAttribute("aria-label", "Custom preset name");
    this.customNameInput.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      this.handleSaveCustom();
    });
    this.customNameInput.addEventListener("input", () => {
      if (!this.hasValidationError) return;
      this.clearValidationError();
    });

    const customActions = document.createElement("div");
    customActions.className = "jiwa-timbre-custom-actions";

    this.saveCustomBtn = document.createElement("button");
    this.saveCustomBtn.type = "button";
    this.saveCustomBtn.className = "jiwa-btn";
    this.saveCustomBtn.dataset.testid = "timbre-save-custom-btn";
    this.saveCustomBtn.textContent = "Save Custom";
    this.saveCustomBtn.addEventListener("click", () => this.handleSaveCustom());

    this.deleteCustomBtn = document.createElement("button");
    this.deleteCustomBtn.type = "button";
    this.deleteCustomBtn.className = "jiwa-btn";
    this.deleteCustomBtn.dataset.testid = "timbre-delete-custom-btn";
    this.deleteCustomBtn.textContent = "Delete Custom";
    this.deleteCustomBtn.addEventListener("click", () => {
      if (!this.activePresetId) return;
      const id = TimbrePolicy.extractCustomId(this.activePresetId);
      if (!id) return;
      this.cb.dispatch({ type: "DeleteCustomTimbre", id });
    });

    customActions.append(this.saveCustomBtn, this.deleteCustomBtn);
    customSection.append(this.customNameInput, customActions);

    this.feedback = document.createElement("p");
    this.feedback.className = "jiwa-timbre-feedback";
    this.feedback.dataset.testid = "timbre-validation-feedback";
    this.feedback.setAttribute("role", "status");
    this.feedback.setAttribute("aria-live", "polite");

    this.root.append(header, this.readOnlyBanner);
    if (this.soundEngineSection) this.root.appendChild(this.soundEngineSection.root);
    if (this.qualitySelect) this.root.appendChild(this.buildField("Playback Quality", this.qualitySelect));
    this.root.append(
      this.buildField("Part", this.partSelect), this.buildField("Preset", this.presetSelect),
      slidersWrap, this.resetBtn, customSection, this.feedback,
    );
    this.rebuildPresetOptions([]);
  }

  public syncQualityMode(mode: EditorPlaybackQualityMode): void {
    if (this.qualitySelect && this.qualitySelect.value !== mode) {
      this.qualitySelect.value = mode;
    }
  }

  public syncSoundEngineStatus(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null): void {
    this.soundEngineSection?.syncStatus(status, localMeta);
  }

  public render(snap: EditorSnapshot): void {
    const vm = TimbrePanelViewModel.fromSnapshot(snap);
    this.root.hidden = !vm.visible;
    this.activePartId = vm.activePartId;
    this.activePresetId = vm.plan?.presetId ?? null;

    const partSig = vm.partOptionsSignature();
    if (partSig !== this.lastPartSig) {
      this.lastPartSig = partSig;
      this.rebuildPartOptions(vm.parts);
    }
    if (vm.activePartId && this.partSelect.value !== vm.activePartId) {
      this.partSelect.value = vm.activePartId;
    }

    const presetSig = vm.presetOptionsSignature();
    if (presetSig !== this.lastPresetSig) {
      this.lastPresetSig = presetSig;
      this.rebuildPresetOptions(vm.customPresets);
    }
    if (vm.plan && this.presetSelect.value !== vm.plan.presetId) {
      this.presetSelect.value = vm.plan.presetId;
    }

    const disabled = !vm.canMutate;
    this.readOnlyBanner.hidden = !vm.readOnly;
    this.soundEngineSection?.syncEnabledState();
    if (this.qualitySelect) {
      this.qualitySelect.disabled = false;
      if (this.cb.getQualityMode) this.syncQualityMode(this.cb.getQualityMode());
    }
    this.presetSelect.disabled = disabled;
    this.resetBtn.disabled = disabled;
    this.customNameInput.disabled = disabled;
    this.saveCustomBtn.disabled = disabled;
    this.deleteCustomBtn.disabled = !vm.canDeleteCustom;

    for (const control of this.sliders) {
      control.input.disabled = disabled;
      const val = vm.plan ? vm.plan[control.spec.field] : 0;
      const strVal = String(val);
      if (control.input.value !== strVal) control.input.value = strVal;
      control.output.textContent = control.spec.format(val);
    }
  }

  private buildQualitySelect(
    getMode: () => EditorPlaybackQualityMode,
    onSelect: (mode: EditorPlaybackQualityMode) => void,
  ): HTMLSelectElement {
    const select = document.createElement("select");
    select.className = "jiwa-timbre-select";
    select.dataset.testid = "playback-quality-select";
    select.setAttribute("aria-label", "Playback Quality");
    for (const [value, label] of [
      ["fast-offline", "Fast Offline"],
      ["studio-samples", "Studio Samples"],
    ] as const) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      select.appendChild(opt);
    }
    select.value = getMode();
    select.addEventListener("change", () => {
      onSelect(select.value === "studio-samples" ? "studio-samples" : "fast-offline");
      const actual = getMode();
      if (select.value !== actual) select.value = actual;
    });
    return select;
  }

  private buildField(labelText: string, control: HTMLElement): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "jiwa-timbre-field";
    const label = document.createElement("label");
    label.className = "jiwa-timbre-field-label";
    label.textContent = labelText;
    wrap.append(label, control);
    return wrap;
  }

  private rebuildPartOptions(parts: readonly PartDTO[]): void {
    this.partSelect.replaceChildren();
    for (const part of parts) {
      const opt = document.createElement("option");
      opt.value = part.partId;
      opt.textContent = part.name;
      this.partSelect.appendChild(opt);
    }
  }

  private rebuildPresetOptions(customPresets: readonly CustomTimbrePreset[]): void {
    this.presetSelect.replaceChildren();

    const builtinGroup = document.createElement("optgroup");
    builtinGroup.label = "Built-In";
    for (const preset of EDITOR_BUILTIN_TIMBRE_PRESETS) {
      const opt = document.createElement("option");
      opt.value = preset.id;
      opt.textContent = preset.displayName;
      builtinGroup.appendChild(opt);
    }
    this.presetSelect.appendChild(builtinGroup);

    if (customPresets.length === 0) return;
    const customGroup = document.createElement("optgroup");
    customGroup.label = "Custom";
    for (const preset of customPresets) {
      const opt = document.createElement("option");
      opt.value = `custom:${preset.id}`;
      opt.textContent = preset.name;
      customGroup.appendChild(opt);
    }
    this.presetSelect.appendChild(customGroup);
  }

  private handleSaveCustom(): void {
    if (!this.activePartId) return;
    const parsed = CustomTimbreNameVO.parse(this.customNameInput.value);
    if (!parsed.ok) {
      this.hasValidationError = true;
      this.customNameInput.setAttribute("aria-invalid", "true");
      this.feedback.textContent = parsed.error;
      return;
    }
    this.clearValidationError();
    this.customNameInput.value = "";
    this.cb.dispatch({
      type: "SaveCustomTimbre",
      partId: this.activePartId,
      name: parsed.value.displayName(),
    });
  }

  private clearValidationError(): void {
    this.hasValidationError = false;
    this.customNameInput.removeAttribute("aria-invalid");
    this.feedback.textContent = "";
  }
}
