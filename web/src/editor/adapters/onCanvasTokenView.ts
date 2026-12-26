import type { ClefKind, PartRole } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { getActiveKeySignature, getActiveTempo, getRootTimeSignature } from "../domain/cursor";
import {
  CANONICAL_PART_ROLES,
  EnsemblePartPolicy,
  PART_ROLE_LABELS,
  TRANSPOSITION_PRESETS,
  TranspositionSelectModel,
} from "../domain/ensemblePartPolicy";
import { IsValidCustomMeterSpec } from "../domain/specifications";

export interface OnCanvasTokenCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
}

const CLEF_OPTIONS: readonly ClefKind[] = ["treble", "treble-8vb", "alto", "tenor", "bass"];

/**
 * Clickable on-canvas score metadata & notation tokens (Title, Composer, Key, Meter/Pickup, Tempo, Staff Clef).
 */
export class OnCanvasTokenView {
  public readonly root: HTMLElement;
  private readonly titleBtn: HTMLButtonElement;
  private readonly composerBtn: HTMLButtonElement;
  private readonly keyBtn: HTMLButtonElement;
  private readonly meterBtn: HTMLButtonElement;
  private readonly pickupBtn: HTMLButtonElement;
  private readonly tempoBtn: HTMLButtonElement;
  private readonly clefSelect: HTMLSelectElement;
  private readonly instrumentSelect: HTMLSelectElement;
  private readonly transpositionSelect: HTMLSelectElement;
  private readonly inlineForm: HTMLFormElement;
  private readonly inlineInput: HTMLInputElement;
  private readonly validMeterSpec = new IsValidCustomMeterSpec();
  private activeToken: "title" | "composer" | "key" | "meter" | "pickup" | "tempo" | null = null;
  private currentSnap: EditorSnapshot | null = null;
  private readonly cb: OnCanvasTokenCallbacks;

  public constructor(cb: OnCanvasTokenCallbacks) {
    this.cb = cb;
    this.root = document.createElement("div");
    this.root.className = "jiwa-token-bar";
    this.root.hidden = true;

    this.titleBtn = this.chip("Untitled", () =>
      this.openToken("title", this.currentSnap?.score?.metadata.title ?? ""),
    );
    this.composerBtn = this.chip("Composer", () =>
      this.openToken("composer", this.currentSnap?.score?.metadata.composer ?? ""),
    );
    this.keyBtn = this.chip("C major", () => {
      if (!this.currentSnap?.score) return;
      const k = getActiveKeySignature(this.currentSnap.score);
      this.openToken("key", `${k.fifths} ${k.mode}`);
    });
    this.meterBtn = this.chip("4/4", () => {
      if (!this.currentSnap?.score) return;
      const ts = getRootTimeSignature(this.currentSnap.score);
      this.openToken("meter", `${ts.beats}/${ts.beatType}`);
    });
    this.pickupBtn = this.chip("Pickup: None", () => {
      const cap = this.currentSnap?.score?.measureMap[0]?.capacityOverride;
      this.openToken("pickup", cap ? `${cap.num}/${cap.den}` : "none");
    });
    this.tempoBtn = this.chip("♩=120", () => {
      if (!this.currentSnap?.score) return;
      this.openToken("tempo", String(getActiveTempo(this.currentSnap.score).bpm));
    });

    this.clefSelect = document.createElement("select");
    this.clefSelect.className = "jiwa-token-chip";
    this.clefSelect.setAttribute("aria-label", "Active Staff Clef");
    for (const c of CLEF_OPTIONS) {
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = `Clef: ${c}`;
      this.clefSelect.appendChild(opt);
    }
    this.clefSelect.addEventListener("change", () => {
      const staffId = this.currentSnap?.cursor.staffId ?? this.currentSnap?.score?.parts[0]?.staves[0]?.staffId;
      if (staffId) {
        this.cb.dispatch({ type: "SetStaffClef", staffId, clef: this.clefSelect.value as ClefKind });
      }
      this.cb.focusCanvas();
    });

    this.instrumentSelect = document.createElement("select");
    this.instrumentSelect.className = "jiwa-token-chip";
    this.instrumentSelect.dataset.testid = "part-instrument-select";
    this.instrumentSelect.setAttribute("aria-label", "Active Part Instrument");
    for (const role of CANONICAL_PART_ROLES) {
      const opt = document.createElement("option");
      opt.value = role;
      opt.textContent = `Part: ${PART_ROLE_LABELS[role]}`;
      this.instrumentSelect.appendChild(opt);
    }
    this.instrumentSelect.addEventListener("change", () => {
      const activePart = this.currentSnap
        ? EnsemblePartPolicy.resolveActivePart(this.currentSnap.score, this.currentSnap.cursor, this.currentSnap.selection)
        : null;
      if (activePart) {
        this.cb.dispatch({ type: "SetPartInstrument", partId: activePart.partId, role: this.instrumentSelect.value as PartRole });
      }
      this.cb.focusCanvas();
    });

    this.transpositionSelect = document.createElement("select");
    this.transpositionSelect.className = "jiwa-token-chip";
    this.transpositionSelect.dataset.testid = "part-transposition-select";
    this.transpositionSelect.setAttribute("aria-label", "Active Part Transposition");
    for (const preset of TRANSPOSITION_PRESETS) {
      const opt = document.createElement("option");
      opt.value = preset.id;
      opt.textContent = preset.label;
      this.transpositionSelect.appendChild(opt);
    }
    this.transpositionSelect.addEventListener("change", () => {
      const activePart = this.currentSnap
        ? EnsemblePartPolicy.resolveActivePart(this.currentSnap.score, this.currentSnap.cursor, this.currentSnap.selection)
        : null;
      const parsed = TranspositionSelectModel.parseOptionValue(this.transpositionSelect.value);
      if (activePart && parsed.ok) {
        this.cb.dispatch({ type: "SetPartTransposition", partId: activePart.partId, transpose: parsed.transpose });
      }
      this.cb.focusCanvas();
    });

    this.inlineForm = document.createElement("form");
    this.inlineForm.hidden = true;
    this.inlineInput = document.createElement("input");
    this.inlineInput.type = "text";
    this.inlineInput.className = "jiwa-token-input";
    this.inlineForm.appendChild(this.inlineInput);

    this.inlineInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.closeEditor();
      }
    });
    this.inlineForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.commitEditor();
    });

    this.root.append(
      this.titleBtn,
      this.composerBtn,
      this.keyBtn,
      this.meterBtn,
      this.pickupBtn,
      this.tempoBtn,
      this.clefSelect,
      this.instrumentSelect,
      this.transpositionSelect,
      this.inlineForm,
    );
  }

  public render(snap: EditorSnapshot): void {
    this.currentSnap = snap;
    this.root.hidden = snap.score === null || snap.posture === "rehearse";
    if (!snap.score) return;
    this.titleBtn.textContent = snap.score.metadata.title || "Untitled";
    this.composerBtn.textContent = snap.score.metadata.composer || "Composer";
    const key = getActiveKeySignature(snap.score);
    this.keyBtn.textContent = `${key.fifths >= 0 ? `+${key.fifths}` : key.fifths} ${key.mode}`;
    const ts = getRootTimeSignature(snap.score);
    this.meterBtn.textContent = `${ts.beats}/${ts.beatType}`;
    const cap = snap.score.measureMap[0]?.capacityOverride;
    this.pickupBtn.textContent = cap ? `Pickup: ${cap.num}/${cap.den}` : "Pickup: None";
    const tempo = getActiveTempo(snap.score);
    this.tempoBtn.textContent = `♩=${tempo.bpm}`;

    const staffId = snap.cursor.staffId ?? snap.score.parts[0]?.staves[0]?.staffId;
    const activeStaff = snap.score.parts.flatMap((p) => p.staves).find((s) => s.staffId === staffId);
    if (activeStaff) this.clefSelect.value = activeStaff.clef;

    const activePart = EnsemblePartPolicy.resolveActivePart(snap.score, snap.cursor, snap.selection);
    if (activePart) {
      this.instrumentSelect.value = activePart.role;
      const model = TranspositionSelectModel.fromPart(activePart);
      const existingCustom = this.transpositionSelect.querySelector('option[data-custom="true"]');
      const customOpt = model.customOption();
      if (customOpt) {
        const opt = (existingCustom as HTMLOptionElement | null) ?? document.createElement("option");
        opt.dataset.custom = "true";
        opt.value = customOpt.value;
        opt.textContent = customOpt.label;
        if (!existingCustom) this.transpositionSelect.appendChild(opt);
      } else if (existingCustom) {
        existingCustom.remove();
      }
      this.transpositionSelect.value = model.selectedValue;
    }
  }

  private openToken(
    kind: "title" | "composer" | "key" | "meter" | "pickup" | "tempo",
    initial: string,
  ): void {
    this.activeToken = kind;
    this.inlineInput.value = initial;
    this.inlineForm.hidden = false;
    this.cb.dispatch({ type: "OpenFocusScope", scope: "InlineTokenEditor" });
    this.inlineInput.focus();
    this.inlineInput.select();
  }

  private commitEditor(): void {
    const val = this.inlineInput.value.trim();
    if (this.activeToken === "title") {
      this.cb.dispatch({ type: "SetMetadata", title: val });
    } else if (this.activeToken === "composer") {
      this.cb.dispatch({ type: "SetMetadata", composer: val });
    } else if (this.activeToken === "meter") {
      const m = /^(\d+)\s*\/\s*(\d+)$/.exec(val);
      if (m) {
        const beats = Number(m[1]);
        const beatType = Number(m[2]);
        if (this.validMeterSpec.isSatisfiedBy({ beats, beatType })) {
          this.cb.dispatch({ type: "SetTimeSignature", beats, beatType });
        }
      }
    } else if (this.activeToken === "pickup") {
      if (!val || val.toLowerCase() === "none") {
        this.cb.dispatch({ type: "SetPickupDuration", capacityOverride: null });
      } else {
        const m = /^(\d+)\s*\/\s*(\d+)$/.exec(val);
        if (m) {
          this.cb.dispatch({
            type: "SetPickupDuration",
            capacityOverride: { num: Number(m[1]), den: Number(m[2]) },
          });
        }
      }
    } else if (this.activeToken === "tempo") {
      const bpm = Number(val);
      if (Number.isFinite(bpm) && bpm >= 20 && bpm <= 300) {
        this.cb.dispatch({ type: "SetTempo", bpm });
      }
    } else if (this.activeToken === "key") {
      const parts = val.split(/\s+/);
      const fifths = Number(parts[0]);
      const mode = parts[1] === "minor" ? "minor" : "major";
      if (Number.isInteger(fifths) && fifths >= -7 && fifths <= 7) {
        this.cb.dispatch({ type: "SetKeySignature", fifths, mode });
      }
    }
    this.closeEditor();
  }

  private closeEditor(): void {
    this.activeToken = null;
    this.inlineForm.hidden = true;
    this.cb.dispatch({ type: "CancelFocusScope" });
    this.cb.focusCanvas();
  }

  private chip(text: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "jiwa-token-chip";
    b.textContent = text;
    b.addEventListener("click", onClick);
    return b;
  }
}
