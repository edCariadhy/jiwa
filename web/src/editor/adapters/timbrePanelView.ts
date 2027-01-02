import type { CustomTimbrePreset, PartDTO, TimbrePresetID, TimbreShape } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import type { TimbreSectionGroup } from "../domain/timbreMultiPartPolicy";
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
import { TimbrePanelViewModel } from "./timbrePanelViewModel";
import { TimbreSoundEngineSectionView, type SoundEnginePreferenceStorePort, type TimbreSoundEngineCallbacks } from "./timbreSoundEngineSection";

export { TimbrePanelViewModel };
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
    cb.onLoadLocalSoundFont && cb.onClearLocalSoundFont,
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
 * Modeless floating Playback Timbre drawer.
 * Creates controls once and updates them in place so focus never drops while dragging, toggling, or typing.
 */
export class TimbrePanelView {
  public readonly root: HTMLElement;
  private readonly cb: TimbrePanelCallbacks;
  private readonly readOnlyBanner: HTMLParagraphElement;
  private readonly soundEngineSection: TimbreSoundEngineSectionView | null;
  private readonly qualitySelect: HTMLSelectElement | null;
  private readonly groupsRow: HTMLDivElement;
  private readonly groupAllBtn: HTMLButtonElement;
  private readonly groupUpperBtn: HTMLButtonElement;
  private readonly groupLowerBtn: HTMLButtonElement;
  private readonly chipsRow: HTMLDivElement;
  private readonly chipButtons = new Map<string, HTMLButtonElement>();
  private readonly partSelect: HTMLSelectElement;
  private readonly mixedBadge: HTMLParagraphElement;
  private readonly mixedPresetOption: HTMLOptionElement;
  private readonly presetSelect: HTMLSelectElement;
  private readonly sliders: readonly SliderControl[];
  private readonly resetBtn: HTMLButtonElement;
  private readonly customNameInput: HTMLInputElement;
  private readonly saveCustomBtn: HTMLButtonElement;
  private readonly deleteCustomBtn: HTMLButtonElement;
  private readonly feedback: HTMLParagraphElement;

  private activePartIds: readonly string[] = [];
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

    this.groupsRow = document.createElement("div"); this.groupsRow.className = "jiwa-timbre-groups";
    this.groupsRow.setAttribute("role", "group"); this.groupsRow.setAttribute("aria-label", "Part section shortcuts");
    this.groupAllBtn = this.buildGroupButton("timbre-group-all", "All", "all");
    this.groupUpperBtn = this.buildGroupButton("timbre-group-upper", "Upper", "upper");
    this.groupLowerBtn = this.buildGroupButton("timbre-group-lower", "Lower", "lower");
    this.groupsRow.append(this.groupAllBtn, this.groupUpperBtn, this.groupLowerBtn); this.groupsRow.hidden = true;

    this.chipsRow = document.createElement("div"); this.chipsRow.className = "jiwa-timbre-part-chips";
    this.chipsRow.setAttribute("role", "group"); this.chipsRow.setAttribute("aria-label", "Target parts"); this.chipsRow.hidden = true;

    this.partSelect = document.createElement("select"); this.partSelect.className = "jiwa-timbre-select";
    this.partSelect.dataset.testid = "timbre-part-select"; this.partSelect.setAttribute("aria-label", "Target Part");
    this.partSelect.addEventListener("change", () => {
      if (!this.partSelect.value) return;
      this.cb.dispatch({ type: "SelectTimbrePart", partId: this.partSelect.value });
    });

    const targetStack = document.createElement("div"); targetStack.className = "jiwa-timbre-target-stack";
    targetStack.append(this.groupsRow, this.chipsRow, this.partSelect);

    this.mixedBadge = document.createElement("p"); this.mixedBadge.className = "jiwa-timbre-mixed-badge";
    this.mixedBadge.dataset.testid = "timbre-mixed-badge"; this.mixedBadge.setAttribute("role", "status");
    this.mixedBadge.setAttribute("aria-live", "polite"); this.mixedBadge.hidden = true;

    this.mixedPresetOption = document.createElement("option"); this.mixedPresetOption.value = "";
    this.mixedPresetOption.disabled = true; this.mixedPresetOption.hidden = true; this.mixedPresetOption.textContent = "Mixed presets…";

    this.presetSelect = document.createElement("select"); this.presetSelect.className = "jiwa-timbre-select";
    this.presetSelect.dataset.testid = "timbre-preset-select"; this.presetSelect.setAttribute("aria-label", "Timbre Preset");
    this.presetSelect.addEventListener("change", () => {
      if (this.activePartIds.length === 0 || !this.presetSelect.value) return;
      this.cb.dispatch({ type: "SetPartTimbrePreset", ...this.singleTargetScope(), presetId: this.presetSelect.value });
    });

    const slidersWrap = document.createElement("div"); slidersWrap.className = "jiwa-timbre-sliders";
    this.sliders = SLIDER_SPECS.map((spec) => this.buildSliderControl(spec, slidersWrap));

    this.resetBtn = document.createElement("button"); this.resetBtn.type = "button"; this.resetBtn.className = "jiwa-btn";
    this.resetBtn.dataset.testid = "timbre-reset-btn"; this.resetBtn.textContent = "Reset to Role Default";
    this.resetBtn.addEventListener("click", () => {
      if (this.activePartIds.length === 0) return;
      this.cb.dispatch({ type: "ResetPartTimbre", ...this.singleTargetScope() });
    });

    const customSection = document.createElement("div"); customSection.className = "jiwa-timbre-custom";
    this.customNameInput = document.createElement("input"); this.customNameInput.type = "text"; this.customNameInput.maxLength = 80;
    this.customNameInput.className = "jiwa-timbre-input"; this.customNameInput.dataset.testid = "timbre-save-custom-name";
    this.customNameInput.placeholder = "Custom preset name…"; this.customNameInput.setAttribute("aria-label", "Custom preset name");
    this.customNameInput.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); this.handleSaveCustom(); } });
    this.customNameInput.addEventListener("input", () => { if (this.hasValidationError) this.clearValidationError(); });

    const customActions = document.createElement("div"); customActions.className = "jiwa-timbre-custom-actions";
    this.saveCustomBtn = document.createElement("button"); this.saveCustomBtn.type = "button"; this.saveCustomBtn.className = "jiwa-btn";
    this.saveCustomBtn.dataset.testid = "timbre-save-custom-btn"; this.saveCustomBtn.textContent = "Save Custom";
    this.saveCustomBtn.addEventListener("click", () => this.handleSaveCustom());

    this.deleteCustomBtn = document.createElement("button"); this.deleteCustomBtn.type = "button"; this.deleteCustomBtn.className = "jiwa-btn";
    this.deleteCustomBtn.dataset.testid = "timbre-delete-custom-btn"; this.deleteCustomBtn.textContent = "Delete Custom";
    this.deleteCustomBtn.addEventListener("click", () => {
      const id = this.activePresetId ? TimbrePolicy.extractCustomId(this.activePresetId) : null;
      if (id) this.cb.dispatch({ type: "DeleteCustomTimbre", id });
    });

    customActions.append(this.saveCustomBtn, this.deleteCustomBtn);
    customSection.append(this.customNameInput, customActions);

    this.feedback = document.createElement("p"); this.feedback.className = "jiwa-timbre-feedback";
    this.feedback.dataset.testid = "timbre-validation-feedback"; this.feedback.setAttribute("role", "status");
    this.feedback.setAttribute("aria-live", "polite");

    this.root.append(header, this.readOnlyBanner);
    if (this.soundEngineSection) this.root.appendChild(this.soundEngineSection.root);
    if (this.qualitySelect) this.root.appendChild(this.buildField("Playback Quality", this.qualitySelect));
    this.root.append(
      this.buildField("Part", targetStack), this.mixedBadge, this.buildField("Preset", this.presetSelect),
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
    this.activePartIds = vm.targetPartIds;
    this.activePartId = vm.activePartId;
    this.activePresetId = vm.plan?.presetId ?? null;

    const partSig = vm.partOptionsSignature();
    if (partSig !== this.lastPartSig) {
      this.lastPartSig = partSig;
      this.rebuildPartControls(vm.parts);
    }
    if (vm.activePartId && this.partSelect.value !== vm.activePartId) {
      this.partSelect.value = vm.activePartId;
    }
    this.syncTargetingControls(vm);

    const presetSig = vm.presetOptionsSignature();
    if (presetSig !== this.lastPresetSig) {
      this.lastPresetSig = presetSig;
      this.rebuildPresetOptions(vm.customPresets);
    }
    this.syncMixedAndPresetState(vm);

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
      if (vm.isFieldMixed(control.spec.field)) {
        control.output.textContent = "Mixed";
        control.output.dataset.mixed = "true";
        control.input.setAttribute("aria-valuetext", "Mixed");
      } else {
        control.output.textContent = control.spec.format(val);
        delete control.output.dataset.mixed;
        control.input.removeAttribute("aria-valuetext");
      }
    }
  }

  private singleTargetScope(): { readonly partId?: string } {
    return this.activePartIds.length === 1 ? { partId: this.activePartIds[0] } : {};
  }

  private syncTargetingControls(vm: TimbrePanelViewModel): void {
    this.groupsRow.hidden = !vm.canShowGroups;
    this.chipsRow.hidden = !vm.canShowGroups;
    this.groupUpperBtn.hidden = !vm.hasUpperGroup;
    this.groupLowerBtn.hidden = !vm.hasLowerGroup;

    this.syncPressedButton(this.groupAllBtn, vm.activeGroup === "all");
    this.syncPressedButton(this.groupUpperBtn, vm.activeGroup === "upper");
    this.syncPressedButton(this.groupLowerBtn, vm.activeGroup === "lower");

    for (const [partId, chip] of this.chipButtons) {
      this.syncPressedButton(chip, vm.isPartTargeted(partId));
      if (vm.isSoleSelected(partId)) {
        chip.dataset.soleSelected = "true";
      } else {
        delete chip.dataset.soleSelected;
      }
      chip.disabled = false;
    }
  }

  private syncMixedAndPresetState(vm: TimbrePanelViewModel): void {
    const badgeText = vm.mixedBadgeText();
    this.mixedBadge.hidden = !vm.hasMixedValues;
    if (this.mixedBadge.textContent !== badgeText) {
      this.mixedBadge.textContent = badgeText;
    }

    this.mixedPresetOption.hidden = !vm.presetMixed;
    if (vm.presetMixed) {
      this.presetSelect.dataset.mixed = "true";
      this.presetSelect.value = "";
      return;
    }
    delete this.presetSelect.dataset.mixed;
    if (vm.plan && this.presetSelect.value !== vm.plan.presetId) {
      this.presetSelect.value = vm.plan.presetId;
    }
  }

  private syncPressedButton(btn: HTMLButtonElement, pressed: boolean): void {
    btn.setAttribute("aria-pressed", String(pressed));
    btn.classList.toggle("is-active", pressed);
  }

  private buildGroupButton(testId: string, label: string, group: TimbreSectionGroup): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "jiwa-btn jiwa-timbre-group-btn";
    btn.dataset.testid = testId;
    btn.setAttribute("aria-pressed", "false");
    btn.textContent = label;
    btn.addEventListener("click", () => this.cb.dispatch({ type: "SelectTimbreGroup", group }));
    return btn;
  }

  private buildSliderControl(spec: SliderSpec, container: HTMLElement): SliderControl {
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
      if (this.activePartIds.length === 0) return;
      const val = Number(input.value);
      output.textContent = spec.format(val);
      delete output.dataset.mixed;
      input.removeAttribute("aria-valuetext");
      const patch: TimbreShape = { [spec.field]: val };
      this.cb.dispatch({
        type: "UpdatePartTimbreShape",
        ...this.singleTargetScope(),
        patch,
      });
    };
    input.addEventListener("input", emitShape);
    input.addEventListener("change", emitShape);

    row.append(labelRow, input);
    container.appendChild(row);
    return { spec, input, output };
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

  private rebuildPartControls(parts: readonly PartDTO[]): void {
    this.partSelect.replaceChildren();
    this.chipsRow.replaceChildren();
    this.chipButtons.clear();

    for (const part of parts) {
      const opt = document.createElement("option");
      opt.value = part.partId;
      opt.textContent = part.name;
      this.partSelect.appendChild(opt);

      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "jiwa-btn jiwa-timbre-chip";
      chip.dataset.testid = "timbre-part-chip";
      chip.dataset.partId = part.partId;
      chip.dataset.role = part.role;
      chip.setAttribute("aria-pressed", "false");
      chip.textContent = part.name;
      chip.addEventListener("click", () => {
        this.cb.dispatch({ type: "ToggleTimbrePart", partId: part.partId });
      });
      this.chipButtons.set(part.partId, chip);
      this.chipsRow.appendChild(chip);
    }
  }

  private rebuildPresetOptions(customPresets: readonly CustomTimbrePreset[]): void {
    this.presetSelect.replaceChildren(this.mixedPresetOption);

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
