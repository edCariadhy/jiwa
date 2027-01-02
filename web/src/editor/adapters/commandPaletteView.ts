import type { EditorAction, EditorSnapshot, NotationLens } from "../domain/actions";
import { CANONICAL_PART_ROLES, PART_ROLE_LABELS, TRANSPOSITION_PRESETS } from "../domain/ensemblePartPolicy";

export type PaletteCategoryId =
  | "score-file"
  | "parts-instruments"
  | "voices-chords"
  | "expression-rhythm"
  | "bars-repeats"
  | "sound-ai";

interface PaletteCategoryDef {
  readonly id: PaletteCategoryId;
  readonly label: string;
}

const PALETTE_CATEGORIES: readonly PaletteCategoryDef[] = Object.freeze([
  { id: "score-file", label: "Score & File" },
  { id: "parts-instruments", label: "Parts & Instruments" },
  { id: "voices-chords", label: "Voices & Chords" },
  { id: "expression-rhythm", label: "Expression & Rhythm" },
  { id: "bars-repeats", label: "Bars & Repeats" },
  { id: "sound-ai", label: "Sound & AI" },
]);

export interface PaletteItem {
  readonly label: string;
  readonly shortcut: string;
  readonly category: PaletteCategoryId;
  readonly action: EditorAction;
  readonly arrangeOnly?: boolean;
}

export interface PaletteCategoryBucket {
  readonly id: PaletteCategoryId;
  readonly label: string;
  readonly items: readonly PaletteItem[];
}

const PALETTE_ITEMS: readonly PaletteItem[] = [
  { label: "Studio Home", shortcut: "", category: "score-file", action: { type: "ReturnToStudioHomeRequested" } },
  { label: "Open BYO-Agent Bridge", shortcut: "", category: "sound-ai", arrangeOnly: true, action: { type: "OpenAgentBridge" } },
  { label: "Toggle Arrange / Rehearse Posture", shortcut: "\\", category: "score-file", action: { type: "TogglePosture" } },
  { label: "Toggle Chord Mode (Same-Staff)", shortcut: "Q", category: "voices-chords", action: { type: "ToggleSameStaffChordMode" } },
  { label: "Add Chord Tone: +3rd", shortcut: "Shift+3", category: "voices-chords", action: { type: "AddChordInterval", interval: 3 } },
  { label: "Add Chord Tone: +5th", shortcut: "Shift+5", category: "voices-chords", action: { type: "AddChordInterval", interval: 5 } },
  { label: "Add Chord Tone: +Octave", shortcut: "Shift+8", category: "voices-chords", action: { type: "AddChordInterval", interval: 8 } },
  { label: "Remove Top Chord Tone", shortcut: "Shift+Backspace", category: "voices-chords", action: { type: "RemoveTopChordTone" } },
  { label: "Add Voice to Staff (up to 4)", shortcut: "Shift+V", category: "voices-chords", action: { type: "AddVoice" } },
  { label: "Remove Active Voice (V2–V4)", shortcut: "", category: "voices-chords", action: { type: "RemoveActiveVoice" } },
  { label: "Switch to Voice 1", shortcut: "", category: "voices-chords", action: { type: "SwitchVoiceSlot", voiceSlot: 0 } },
  { label: "Switch to Voice 2", shortcut: "", category: "voices-chords", action: { type: "SwitchVoiceSlot", voiceSlot: 1 } },
  { label: "Switch to Voice 3", shortcut: "", category: "voices-chords", action: { type: "SwitchVoiceSlot", voiceSlot: 2 } },
  { label: "Switch to Voice 4", shortcut: "", category: "voices-chords", action: { type: "SwitchVoiceSlot", voiceSlot: 3 } },
  { label: "Toggle Staccato", shortcut: "Shift+S", category: "expression-rhythm", action: { type: "ToggleArticulation", articulation: "staccato" } },
  { label: "Toggle Accent", shortcut: "U", category: "expression-rhythm", action: { type: "ToggleArticulation", articulation: "accent" } },
  { label: "Toggle Marcato", shortcut: "Shift+U", category: "expression-rhythm", action: { type: "ToggleArticulation", articulation: "marcato" } },
  { label: "Toggle Tenuto", shortcut: "Shift+T", category: "expression-rhythm", action: { type: "ToggleArticulation", articulation: "tenuto" } },
  { label: "Toggle Fermata", shortcut: "H", category: "expression-rhythm", action: { type: "ToggleFermata" } },
  { label: "Toggle Trill", shortcut: "Shift+R", category: "expression-rhythm", action: { type: "ToggleOrnament", ornament: "trill" } },
  { label: "Toggle Turn", shortcut: "O", category: "expression-rhythm", action: { type: "ToggleOrnament", ornament: "turn" } },
  { label: "Toggle Mordent", shortcut: "Shift+O", category: "expression-rhythm", action: { type: "ToggleOrnament", ornament: "mordent" } },
  { label: "Insert Acciaccatura (Slashed Grace)", shortcut: "/", category: "expression-rhythm", action: { type: "InsertGraceNote", kind: "acciaccatura" } },
  { label: "Insert Appoggiatura (Unslashed Grace)", shortcut: "P", category: "expression-rhythm", action: { type: "InsertGraceNote", kind: "appoggiatura" } },
  { label: "Toggle Grace Slash", shortcut: "Shift+N", category: "expression-rhythm", action: { type: "ToggleGraceSlash" } },
  { label: "Apply Triplet (3:2)", shortcut: "Y", category: "expression-rhythm", action: { type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 } },
  { label: "Remove Tuplet", shortcut: "Shift+Y", category: "expression-rhythm", action: { type: "RemoveTuplet" } },
  { label: "Toggle Repeat Start (|:)", shortcut: "{", category: "bars-repeats", action: { type: "ToggleRepeat", side: "start" } },
  { label: "Toggle Repeat End (:|)", shortcut: "}", category: "bars-repeats", action: { type: "ToggleRepeat", side: "end" } },
  { label: "Cycle Volta Ending (1. / 2. / Clear)", shortcut: ";", category: "bars-repeats", action: { type: "CycleVolta" } },
  { label: "Set 1st Ending (1.)", shortcut: "", category: "bars-repeats", action: { type: "SetVolta", numbers: [1], openRight: false } },
  { label: "Set 2nd Ending (2. Open)", shortcut: "", category: "bars-repeats", action: { type: "SetVolta", numbers: [2], openRight: true } },
  { label: "Clear Volta Ending", shortcut: "Shift+L", category: "bars-repeats", action: { type: "ClearVolta", wholeGroup: true } },
  { label: "Cycle Barline (Regular / || / |])", shortcut: "'", category: "bars-repeats", action: { type: "CycleBarline" } },
  { label: "Set Double Barline (||)", shortcut: "", category: "bars-repeats", action: { type: "SetBarline", barlineRight: "double" } },
  { label: "Set Final Barline (|])", shortcut: "", category: "bars-repeats", action: { type: "SetBarline", barlineRight: "final" } },
  { label: "Reset Regular Barline", shortcut: "", category: "bars-repeats", action: { type: "SetBarline", barlineRight: "" } },
  { label: "Toggle Chord-Stack Entry", shortcut: "X", category: "voices-chords", action: { type: "ToggleChordStack" } },
  { label: "Invert Voicing Up", shortcut: "I", category: "voices-chords", action: { type: "ApplyVoicing", kind: "invert-up" } },
  { label: "Invert Voicing Down", shortcut: "Shift+I", category: "voices-chords", action: { type: "ApplyVoicing", kind: "invert-down" } },
  { label: "Close Voicing Spread", shortcut: "[", category: "voices-chords", action: { type: "ApplyVoicing", kind: "spread-close" } },
  { label: "Open Drop-2 Spread", shortcut: "]", category: "voices-chords", action: { type: "ApplyVoicing", kind: "spread-open" } },
  { label: "Toggle Bass Pedal Lock", shortcut: "Shift+P", category: "voices-chords", action: { type: "TogglePedalLock" } },
  { label: "Open Mini-DSL Strip", shortcut: "`", category: "expression-rhythm", action: { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "note" } },
  { label: "Open Lyric Strip", shortcut: "L", category: "expression-rhythm", action: { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "lyric" } },
  { label: "Append Measure", shortcut: "Cmd+B", category: "bars-repeats", action: { type: "AppendMeasure" } },
  { label: "New: SATB Choir", shortcut: "", category: "score-file", action: { type: "SelectPreset", preset: "satb-choir" } },
  { label: "New: SSAATTBB Divisi (8-Part)", shortcut: "", category: "score-file", action: { type: "SelectPreset", preset: "ssaattbb-choir" } },
  { label: "New: SATB + Piano", shortcut: "", category: "score-file", action: { type: "SelectPreset", preset: "satb-piano" } },
  { label: "New: String Quartet", shortcut: "", category: "score-file", action: { type: "SelectPreset", preset: "string-quartet" } },
  { label: "New: Clarinet + Piano", shortcut: "", category: "score-file", action: { type: "SelectPreset", preset: "clarinet-piano" } },
  ...CANONICAL_PART_ROLES.map((role): PaletteItem => ({
    label: `Set Part Instrument: ${PART_ROLE_LABELS[role]}`,
    shortcut: "",
    category: "parts-instruments",
    action: { type: "SetPartInstrument", role },
  })),
  ...TRANSPOSITION_PRESETS.map((preset): PaletteItem => ({
    label: `Transpose Part: ${preset.label}`,
    shortcut: "",
    category: "parts-instruments",
    action: { type: "SetPartTransposition", transpose: preset.transpose },
  })),
  { label: "Load Demo: Ode to Joy (SATB)", shortcut: "", category: "score-file", action: { type: "LoadDemoRequested" } },
  { label: "Print / Paginated View", shortcut: "", category: "score-file", action: { type: "SetLayoutMode", layoutMode: "paginated" } },
  { label: "Continuous Flow View", shortcut: "", category: "score-file", action: { type: "SetLayoutMode", layoutMode: "continuous" } },
  { label: "Notation Lens: Notasi Angka", shortcut: "", category: "score-file", action: { type: "SetNotationLens", lens: "notasi-angka" } },
  { label: "Notation Lens: Western Staff", shortcut: "", category: "score-file", action: { type: "SetNotationLens", lens: "western" } },
  { label: "Toggle Timbre Panel", shortcut: "", category: "sound-ai", action: { type: "ToggleTimbrePanel" } },
  { label: "Reset Active Part Timbre", shortcut: "", category: "sound-ai", action: { type: "ResetPartTimbre" } },
];

/**
 * Pure zero-DOM Value Object grouping and filtering Command Palette items across 6 categories.
 */
export class CommandPaletteFilterModel {
  private readonly groups: readonly PaletteCategoryBucket[];

  private constructor(groups: readonly PaletteCategoryBucket[]) {
    this.groups = groups;
  }

  public static filter(
    items: readonly PaletteItem[],
    query: string,
    arrangeAvailable: boolean,
  ): CommandPaletteFilterModel {
    const q = query.trim().toLowerCase();
    const byCategory = new Map<PaletteCategoryId, PaletteItem[]>();
    for (const cat of PALETTE_CATEGORIES) byCategory.set(cat.id, []);

    for (const item of items) {
      if (item.arrangeOnly && !arrangeAvailable) continue;
      if (q && !item.label.toLowerCase().includes(q)) continue;
      byCategory.get(item.category)?.push(item);
    }

    const groups: PaletteCategoryBucket[] = [];
    for (const cat of PALETTE_CATEGORIES) {
      const bucket = byCategory.get(cat.id) ?? [];
      if (bucket.length > 0) {
        groups.push({ id: cat.id, label: cat.label, items: bucket });
      }
    }
    return new CommandPaletteFilterModel(groups);
  }

  public nonEmptyGroups(): readonly PaletteCategoryBucket[] {
    return this.groups;
  }

  public totalVisibleCount(): number {
    return this.groups.reduce((sum, g) => sum + g.items.length, 0);
  }
}

export class CommandPaletteView {
  public readonly root: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly list: HTMLDivElement;
  private readonly dispatch: (action: EditorAction) => void;
  private arrangeAvailable = false;
  private activeLens: NotationLens = "western";

  public constructor(dispatch: (action: EditorAction) => void) {
    this.dispatch = dispatch;
    this.root = document.createElement("div");
    this.root.className = "jiwa-modal-backdrop";
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", "Command Palette");

    const modal = document.createElement("div");
    modal.className = "jiwa-modal";

    this.input = document.createElement("input");
    this.input.type = "text";
    this.input.className = "jiwa-palette-input";
    this.input.placeholder = "Type a command…";

    this.list = document.createElement("div");
    this.list.style.marginTop = "8px";

    this.input.addEventListener("input", () => this.renderList(this.input.value));
    this.input.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.dispatch({ type: "CancelFocusScope" });
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        const first = this.list.querySelector("button");
        first?.click();
      }
    });

    modal.append(this.input, this.list);
    this.root.appendChild(modal);
    this.root.addEventListener("click", (ev) => {
      if (ev.target === this.root) this.dispatch({ type: "CancelFocusScope" });
    });
  }

  public focus(): void {
    this.root.hidden = false;
    this.input.value = "";
    this.renderList("");
    this.input.focus();
  }

  public render(snap: EditorSnapshot): void {
    this.arrangeAvailable =
      snap.posture === "arrange" && snap.score !== null && !snap.rehearsal.readOnlyHashLock;
    this.activeLens = snap.notationLens;
    const open = snap.focusScope === "CommandPalette";
    this.root.hidden = !open;
  }

  private renderList(query: string): void {
    const model = CommandPaletteFilterModel.filter(PALETTE_ITEMS, query, this.arrangeAvailable);
    this.list.replaceChildren();
    for (const group of model.nonEmptyGroups()) {
      const heading = document.createElement("div");
      heading.className = "jiwa-palette-group-heading";
      heading.setAttribute("role", "presentation");
      heading.textContent = group.label;
      this.list.appendChild(heading);

      for (const item of group.items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "jiwa-btn";
        btn.style.width = "100%";
        btn.style.marginBottom = "4px";
        btn.style.display = "flex";
        btn.style.justifyContent = "space-between";
        const labelSpan = document.createElement("span");
        labelSpan.textContent = item.label;
        const kbd = document.createElement("kbd");
        kbd.textContent = item.shortcut;
        btn.append(labelSpan, kbd);
        if (item.action.type === "SetNotationLens") {
          btn.setAttribute("aria-pressed", String(item.action.lens === this.activeLens));
        }
        btn.addEventListener("click", () => {
          this.dispatch({ type: "CancelFocusScope" });
          this.dispatch(item.action);
        });
        this.list.appendChild(btn);
      }
    }
  }
}
