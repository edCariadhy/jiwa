import type { Fraction, TimeSignature } from "../../contracts";
import type { EditorAction } from "../domain/actions";
import { getActiveKeySignature, getActiveTempo, getRootTimeSignature } from "../domain/cursor";
import { DurationSelection, type DurationSlot } from "../domain/durationSelection";
import type { EditorSnapshot } from "../domain/editorSession";
import type { UiInteractionPort } from "../domain/ports";
import { RationalOffset } from "../domain/rational";
import { IsValidCustomMeterSpec } from "../domain/specifications";

const KEY_OPTIONS: readonly { readonly fifths: number; readonly label: string }[] = [
  { fifths: 0, label: "C Maj" },
  { fifths: 1, label: "G Maj" },
  { fifths: 2, label: "D Maj" },
  { fifths: 3, label: "A Maj" },
  { fifths: -1, label: "F Maj" },
  { fifths: -2, label: "Bb Maj" },
  { fifths: -3, label: "Eb Maj" },
];

const TIME_PRESETS: readonly string[] = ["4/4", "3/4", "2/4", "6/8", "5/4", "7/8"];

const BASE_PICKUPS: readonly { readonly label: string; readonly value: string; readonly frac: Fraction | null }[] = [
  { label: "Pickup: None", value: "", frac: null },
  { label: "1/16", value: "1/16", frac: { num: 1, den: 16 } },
  { label: "1/8", value: "1/8", frac: { num: 1, den: 8 } },
  { label: "1/4", value: "1/4", frac: { num: 1, den: 4 } },
  { label: "1/2", value: "1/2", frac: { num: 1, den: 2 } },
];

const DURATION_PILLS: readonly { readonly slot: DurationSlot; readonly title: string; readonly label: string }[] = [
  { slot: "2", title: "1/16 (key 2)", label: "2: 1/16" },
  { slot: "3", title: "1/8 (key 3)", label: "3: 1/8" },
  { slot: "4", title: "1/4 (key 4)", label: "4: 1/4" },
  { slot: "5", title: "1/2 (key 5)", label: "5: 1/2" },
  { slot: "6", title: "1/1 (key 6)", label: "6: 1/1" },
  { slot: "7", title: "Meter beat unit (key 7)", label: "7: 1/4" },
];

const meterSpec = new IsValidCustomMeterSpec();

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

/**
 * Compact 48px TopBar with strict Focus-Return Contract and zero Epic 2-4 controls.
 */
export class TopBarView {
  private readonly titleInput: HTMLInputElement;
  private readonly keySelect: HTMLSelectElement;
  private readonly timeSelect: HTMLSelectElement;
  private readonly customMeterBtn: HTMLButtonElement;
  private readonly popover: HTMLDivElement;
  private readonly beatsInput: HTMLInputElement;
  private readonly beatTypeInput: HTMLInputElement;
  private readonly meterError: HTMLDivElement;
  private readonly pickupSelect: HTMLSelectElement;
  private readonly tempoInput: HTMLInputElement;
  private readonly pillButtons = new Map<DurationSlot, HTMLButtonElement>();
  private readonly playBtn: HTMLButtonElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly addBarBtn: HTMLButtonElement;
  private readonly demoBtn: HTMLButtonElement;
  private readonly openBtn: HTMLButtonElement;
  private readonly saveBtn: HTMLButtonElement;
  private readonly helpBtn: HTMLButtonElement;
  private lastTitle = "";
  private lastTempoBpm = 120;
  private lastTimeSigKey = "";
  private lastPickupKey = "";

  public constructor(
    private readonly root: HTMLElement,
    private readonly ui: UiInteractionPort,
    private readonly onAction: (action: EditorAction) => void,
  ) {
    this.root.className = "jiwa-topbar";
    const inner = el("div", "jiwa-topbar-inner");

    // Title
    const metaGroup = el("div", "jiwa-group");
    this.titleInput = el("input", "jiwa-input jiwa-title-input");
    this.titleInput.type = "text";
    this.titleInput.setAttribute("aria-label", "Score title");
    this.titleInput.setAttribute("data-testid", "title-input");
    this.titleInput.placeholder = "Untitled";
    this.titleInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.commitTitle();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.titleInput.value = this.lastTitle;
        this.titleInput.blur();
        this.ui.focusCanvas();
      }
    });
    this.titleInput.addEventListener("change", () => this.commitTitle());
    metaGroup.append(this.titleInput);

    // Key, Time, Custom Meter, Pickup, Tempo
    const setupGroup = el("div", "jiwa-group");
    this.keySelect = el("select", "jiwa-select");
    this.keySelect.setAttribute("aria-label", "Key signature");
    this.keySelect.setAttribute("data-testid", "key-select");
    for (const k of KEY_OPTIONS) {
      const opt = el("option");
      opt.value = String(k.fifths);
      opt.textContent = k.label;
      this.keySelect.append(opt);
    }
    this.keySelect.addEventListener("change", () => {
      this.dispatchAndFocus({
        type: "SetKeySignature",
        fifths: Number(this.keySelect.value),
        mode: "major",
      });
    });

    this.timeSelect = el("select", "jiwa-select");
    this.timeSelect.setAttribute("aria-label", "Time signature");
    this.timeSelect.setAttribute("data-testid", "time-select");
    this.timeSelect.addEventListener("change", () => {
      const [bStr, dStr] = this.timeSelect.value.split("/");
      const beats = Number(bStr);
      const beatType = Number(dStr);
      if (meterSpec.isSatisfiedBy({ beats, beatType })) {
        this.dispatchAndFocus({ type: "SetTimeSignature", beats, beatType });
      }
    });

    this.customMeterBtn = el("button", "jiwa-btn");
    this.customMeterBtn.type = "button";
    this.customMeterBtn.textContent = "Meter…";
    this.customMeterBtn.setAttribute("aria-label", "Custom time signature");
    this.customMeterBtn.setAttribute("data-testid", "custom-meter-btn");
    this.customMeterBtn.addEventListener("click", () => {
      this.togglePopover(this.popover.hidden);
    });

    this.pickupSelect = el("select", "jiwa-select");
    this.pickupSelect.setAttribute("aria-label", "Pickup duration");
    this.pickupSelect.setAttribute("data-testid", "pickup-select");
    this.pickupSelect.addEventListener("change", () => {
      const val = this.pickupSelect.value;
      if (!val) {
        this.dispatchAndFocus({ type: "SetPickupDuration", capacityOverride: null });
        return;
      }
      const [nStr, dStr] = val.split("/");
      const num = Number(nStr);
      const den = Number(dStr);
      if (Number.isInteger(num) && Number.isInteger(den) && num > 0 && den > 0) {
        this.dispatchAndFocus({ type: "SetPickupDuration", capacityOverride: { num, den } });
      }
    });

    this.tempoInput = el("input", "jiwa-input jiwa-tempo-input");
    this.tempoInput.type = "number";
    this.tempoInput.min = "40";
    this.tempoInput.max = "240";
    this.tempoInput.setAttribute("aria-label", "Tempo BPM");
    this.tempoInput.setAttribute("data-testid", "tempo-input");
    this.tempoInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.commitTempo();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.tempoInput.value = String(this.lastTempoBpm);
        this.tempoInput.blur();
        this.ui.focusCanvas();
      }
    });
    this.tempoInput.addEventListener("change", () => this.commitTempo());

    setupGroup.append(
      this.keySelect,
      this.timeSelect,
      this.customMeterBtn,
      this.pickupSelect,
      this.tempoInput,
    );

    // Duration pills 2..7
    const durGroup = el("div", "jiwa-group");
    durGroup.setAttribute("role", "group");
    durGroup.setAttribute("aria-label", "Note duration");
    for (const pill of DURATION_PILLS) {
      const btn = el("button", "jiwa-btn jiwa-pill");
      btn.type = "button";
      btn.textContent = pill.label;
      btn.title = pill.title;
      btn.setAttribute("data-duration-slot", pill.slot);
      btn.setAttribute("aria-pressed", "false");
      btn.addEventListener("click", () => {
        this.dispatchAndFocus({ type: "SelectDuration", slot: pill.slot });
      });
      this.pillButtons.set(pill.slot, btn);
      durGroup.append(btn);
    }

    // Transport & History & File & Help
    const actionGroup = el("div", "jiwa-group");
    this.playBtn = this.makeBtn("Play", "Play or pause (Space)", "play-btn", "jiwa-btn jiwa-btn-play", () =>
      this.dispatchAndFocus({ type: "PlayToggle" }),
    );
    this.undoBtn = this.makeBtn("Undo", "Undo (Cmd/Ctrl+Z)", "undo-btn", "jiwa-btn", () =>
      this.dispatchAndFocus({ type: "Undo" }),
    );
    this.redoBtn = this.makeBtn("Redo", "Redo (Cmd/Ctrl+Shift+Z)", "redo-btn", "jiwa-btn", () =>
      this.dispatchAndFocus({ type: "Redo" }),
    );
    this.addBarBtn = this.makeBtn("+ Bar", "Add bar (Cmd/Ctrl+B)", "add-bar-btn", "jiwa-btn", () =>
      this.dispatchAndFocus({ type: "AppendMeasure" }),
    );
    this.demoBtn = this.makeBtn("Demo", "Load Happy Birthday demo", "demo-btn", "jiwa-btn", () =>
      this.dispatchAndFocus({ type: "LoadDemoRequested", slug: "happy-birthday" }),
    );
    this.openBtn = this.makeBtn("Open", "Open .jiwa.json (Cmd/Ctrl+O)", "open-btn", "jiwa-btn", () =>
      this.dispatchAndFocus({ type: "OpenRequested" }),
    );
    this.saveBtn = this.makeBtn("Save", "Save .jiwa.json (Cmd/Ctrl+S)", "save-btn", "jiwa-btn", () =>
      this.dispatchAndFocus({ type: "SaveRequested" }),
    );
    this.helpBtn = this.makeBtn("?", "Keyboard shortcuts (?)", "help-btn", "jiwa-btn", () => {
      this.onAction({ type: "ToggleShortcutModal" });
      this.ui.focusCanvas();
    });

    actionGroup.append(
      this.playBtn,
      this.undoBtn,
      this.redoBtn,
      this.addBarBtn,
      this.demoBtn,
      this.openBtn,
      this.saveBtn,
      this.helpBtn,
    );

    const spacer = el("div", "jiwa-spacer");
    inner.append(
      metaGroup,
      el("div", "jiwa-divider"),
      setupGroup,
      el("div", "jiwa-divider"),
      durGroup,
      spacer,
      actionGroup,
    );

    // Custom Meter Popover
    this.popover = el("div", "jiwa-popover");
    this.popover.hidden = true;
    this.popover.setAttribute("role", "dialog");
    this.popover.setAttribute("aria-label", "Custom time signature");

    this.beatsInput = el("input", "jiwa-input");
    this.beatsInput.type = "number";
    this.beatsInput.min = "1";
    this.beatsInput.setAttribute("data-testid", "custom-beats");
    this.beatsInput.setAttribute("aria-label", "Beats");

    this.beatTypeInput = el("input", "jiwa-input");
    this.beatTypeInput.type = "number";
    this.beatTypeInput.min = "1";
    this.beatTypeInput.setAttribute("data-testid", "custom-beat-type");
    this.beatTypeInput.setAttribute("aria-label", "Beat type");

    const onPopoverKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.applyCustomMeter();
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.togglePopover(false);
        this.ui.focusCanvas();
      }
    };
    this.beatsInput.addEventListener("keydown", onPopoverKeyDown);
    this.beatTypeInput.addEventListener("keydown", onPopoverKeyDown);

    this.meterError = el("div", "jiwa-inline-error");
    this.meterError.hidden = true;
    this.meterError.setAttribute("role", "alert");
    this.meterError.setAttribute("data-testid", "custom-meter-error");

    const row1 = el("label", "jiwa-popover-row");
    row1.textContent = "Beats";
    row1.append(this.beatsInput);
    const row2 = el("label", "jiwa-popover-row");
    row2.textContent = "Beat unit";
    row2.append(this.beatTypeInput);

    const popActions = el("div", "jiwa-popover-actions");
    const cancelPop = this.makeBtn("Cancel", "Cancel", "custom-meter-cancel", "jiwa-btn", () => {
      this.togglePopover(false);
      this.ui.focusCanvas();
    });
    const applyPop = this.makeBtn("Apply", "Apply custom meter", "custom-meter-apply", "jiwa-btn", () => {
      this.applyCustomMeter();
    });
    popActions.append(cancelPop, applyPop);

    this.popover.append(row1, row2, this.meterError, popActions);
    this.root.replaceChildren(inner, this.popover);
  }

  public render(snapshot: EditorSnapshot): void {
    const score = snapshot.score;
    const isPlaying = snapshot.mode === "Playing";
    this.playBtn.textContent = isPlaying ? "Pause" : "Play";
    this.playBtn.setAttribute("aria-pressed", isPlaying ? "true" : "false");
    this.undoBtn.disabled = !snapshot.history.canUndo || isPlaying;
    this.redoBtn.disabled = !snapshot.history.canRedo || isPlaying;

    if (!score) return;

    this.lastTitle = score.metadata.title;
    if (document.activeElement !== this.titleInput) {
      this.titleInput.value = score.metadata.title;
    }

    const keySig = getActiveKeySignature(score);
    this.keySelect.value = String(keySig.fifths);

    const timeSig = getRootTimeSignature(score);
    this.syncTimeSelect(timeSig);
    this.syncPickupSelect(timeSig, score.measureMap[0]?.capacityOverride);

    const tempo = getActiveTempo(score);
    this.lastTempoBpm = tempo.bpm;
    if (document.activeElement !== this.tempoInput) {
      this.tempoInput.value = String(tempo.bpm);
    }

    for (const [slot, btn] of this.pillButtons) {
      btn.setAttribute("aria-pressed", snapshot.durationSelection.slot === slot ? "true" : "false");
      if (slot === "7") {
        btn.textContent = `7: ${DurationSelection.fromSlot("7").label(timeSig)}`;
      }
    }
  }

  private syncTimeSelect(ts: TimeSignature): void {
    const active = `${ts.beats}/${ts.beatType}`;
    if (this.lastTimeSigKey !== active) {
      this.lastTimeSigKey = active;
      const values = TIME_PRESETS.includes(active) ? TIME_PRESETS : [...TIME_PRESETS, active];
      this.timeSelect.replaceChildren(
        ...values.map((v) => {
          const opt = el("option");
          opt.value = v;
          opt.textContent = v;
          return opt;
        }),
      );
    }
    this.timeSelect.value = active;
  }

  private syncPickupSelect(ts: TimeSignature, override?: Fraction): void {
    const barCap = RationalOffset.of(ts.beats, ts.beatType);
    const current = override ? RationalOffset.fromFraction(override).toDisplayString() : "";
    const sigKey = `${barCap.toDisplayString()}|${ts.beats}/${ts.beatType}`;
    if (this.lastPickupKey !== sigKey) {
      this.lastPickupKey = sigKey;
      const seen = new Set<string>();
      const opts: { label: string; value: string }[] = [];
      for (const item of BASE_PICKUPS) {
        if (!item.frac) {
          opts.push({ label: item.label, value: "" });
          seen.add("");
        } else {
          const r = RationalOffset.fromFraction(item.frac);
          if (r.lt(barCap) && !seen.has(r.toDisplayString())) {
            opts.push({ label: r.toDisplayString(), value: r.toDisplayString() });
            seen.add(r.toDisplayString());
          }
        }
      }
      for (let k = 1; k < ts.beats; k++) {
        const r = RationalOffset.of(k, ts.beatType);
        const key = r.toDisplayString();
        if (r.lt(barCap) && !seen.has(key)) {
          opts.push({ label: `${k}/${ts.beatType}`, value: `${k}/${ts.beatType}` });
          seen.add(key);
        }
      }
      this.pickupSelect.replaceChildren(
        ...opts.map((o) => {
          const opt = el("option");
          opt.value = o.value;
          opt.textContent = o.label;
          return opt;
        }),
      );
    }
    this.pickupSelect.value = current;
  }

  private togglePopover(open: boolean): void {
    this.popover.hidden = !open;
    this.meterError.hidden = true;
    this.meterError.textContent = "";
    if (open) {
      const [bStr, dStr] = (this.lastTimeSigKey || "4/4").split("/");
      this.beatsInput.value = bStr ?? "4";
      this.beatTypeInput.value = dStr ?? "4";
      this.beatsInput.focus();
    }
  }

  private applyCustomMeter(): void {
    const beats = Number(this.beatsInput.value);
    const beatType = Number(this.beatTypeInput.value);
    if (!meterSpec.isSatisfiedBy({ beats, beatType })) {
      this.meterError.hidden = false;
      this.meterError.textContent = "Beats and beat unit must be positive integers (>= 1).";
      return;
    }
    this.togglePopover(false);
    this.dispatchAndFocus({ type: "SetTimeSignature", beats, beatType });
  }

  private commitTitle(): void {
    const next = this.titleInput.value.trim() || "Untitled";
    this.dispatchAndFocus({ type: "SetMetadata", title: next });
  }

  private commitTempo(): void {
    const bpm = Math.round(Number(this.tempoInput.value));
    if (Number.isInteger(bpm) && bpm >= 40 && bpm <= 240) {
      this.dispatchAndFocus({ type: "SetTempo", bpm });
    } else {
      this.tempoInput.value = String(this.lastTempoBpm);
      this.ui.focusCanvas();
    }
  }

  private dispatchAndFocus(action: EditorAction): void {
    this.onAction(action);
    this.ui.focusCanvas();
  }

  private makeBtn(
    label: string,
    title: string,
    testId: string,
    className: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = el("button", className);
    btn.type = "button";
    btn.textContent = label;
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.setAttribute("data-testid", testId);
    btn.addEventListener("click", onClick);
    return btn;
  }
}
