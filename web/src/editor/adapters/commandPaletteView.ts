import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { CANONICAL_PART_ROLES, PART_ROLE_LABELS, TRANSPOSITION_PRESETS } from "../domain/ensemblePartPolicy";

interface PaletteItem {
  readonly label: string;
  readonly shortcut: string;
  readonly action: EditorAction;
  readonly arrangeOnly?: boolean;
}

const PALETTE_ITEMS: readonly PaletteItem[] = [
  { label: "Open BYO-Agent Bridge", shortcut: "", arrangeOnly: true, action: { type: "OpenAgentBridge" } },
  { label: "Toggle Arrange / Rehearse Posture", shortcut: "\\", action: { type: "TogglePosture" } },
  { label: "Toggle Chord Mode (Same-Staff)", shortcut: "Q", action: { type: "ToggleSameStaffChordMode" } },
  { label: "Add Chord Tone: +3rd", shortcut: "Shift+3", action: { type: "AddChordInterval", interval: 3 } },
  { label: "Add Chord Tone: +5th", shortcut: "Shift+5", action: { type: "AddChordInterval", interval: 5 } },
  { label: "Add Chord Tone: +Octave", shortcut: "Shift+8", action: { type: "AddChordInterval", interval: 8 } },
  { label: "Remove Top Chord Tone", shortcut: "Shift+Backspace", action: { type: "RemoveTopChordTone" } },
  { label: "Add Voice to Staff (up to 4)", shortcut: "Shift+V", action: { type: "AddVoice" } },
  { label: "Remove Active Voice (V2–V4)", shortcut: "", action: { type: "RemoveActiveVoice" } },
  { label: "Switch to Voice 1", shortcut: "", action: { type: "SwitchVoiceSlot", voiceSlot: 0 } },
  { label: "Switch to Voice 2", shortcut: "", action: { type: "SwitchVoiceSlot", voiceSlot: 1 } },
  { label: "Switch to Voice 3", shortcut: "", action: { type: "SwitchVoiceSlot", voiceSlot: 2 } },
  { label: "Switch to Voice 4", shortcut: "", action: { type: "SwitchVoiceSlot", voiceSlot: 3 } },
  { label: "Toggle Staccato", shortcut: "Shift+S", action: { type: "ToggleArticulation", articulation: "staccato" } },
  { label: "Toggle Accent", shortcut: "U", action: { type: "ToggleArticulation", articulation: "accent" } },
  { label: "Toggle Marcato", shortcut: "Shift+U", action: { type: "ToggleArticulation", articulation: "marcato" } },
  { label: "Toggle Tenuto", shortcut: "Shift+T", action: { type: "ToggleArticulation", articulation: "tenuto" } },
  { label: "Toggle Fermata", shortcut: "H", action: { type: "ToggleFermata" } },
  { label: "Toggle Trill", shortcut: "Shift+R", action: { type: "ToggleOrnament", ornament: "trill" } },
  { label: "Toggle Turn", shortcut: "O", action: { type: "ToggleOrnament", ornament: "turn" } },
  { label: "Toggle Mordent", shortcut: "Shift+O", action: { type: "ToggleOrnament", ornament: "mordent" } },
  { label: "Insert Acciaccatura (Slashed Grace)", shortcut: "/", action: { type: "InsertGraceNote", kind: "acciaccatura" } },
  { label: "Insert Appoggiatura (Unslashed Grace)", shortcut: "P", action: { type: "InsertGraceNote", kind: "appoggiatura" } },
  { label: "Toggle Grace Slash", shortcut: "Shift+N", action: { type: "ToggleGraceSlash" } },
  { label: "Apply Triplet (3:2)", shortcut: "Y", action: { type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 } },
  { label: "Remove Tuplet", shortcut: "Shift+Y", action: { type: "RemoveTuplet" } },
  { label: "Toggle Repeat Start (|:)", shortcut: "{", action: { type: "ToggleRepeat", side: "start" } },
  { label: "Toggle Repeat End (:|)", shortcut: "}", action: { type: "ToggleRepeat", side: "end" } },
  { label: "Cycle Volta Ending (1. / 2. / Clear)", shortcut: ";", action: { type: "CycleVolta" } },
  { label: "Set 1st Ending (1.)", shortcut: "", action: { type: "SetVolta", numbers: [1], openRight: false } },
  { label: "Set 2nd Ending (2. Open)", shortcut: "", action: { type: "SetVolta", numbers: [2], openRight: true } },
  { label: "Clear Volta Ending", shortcut: "Shift+L", action: { type: "ClearVolta", wholeGroup: true } },
  { label: "Cycle Barline (Regular / || / |])", shortcut: "'", action: { type: "CycleBarline" } },
  { label: "Set Double Barline (||)", shortcut: "", action: { type: "SetBarline", barlineRight: "double" } },
  { label: "Set Final Barline (|])", shortcut: "", action: { type: "SetBarline", barlineRight: "final" } },
  { label: "Reset Regular Barline", shortcut: "", action: { type: "SetBarline", barlineRight: "" } },
  { label: "Toggle Chord-Stack Entry", shortcut: "X", action: { type: "ToggleChordStack" } },
  { label: "Invert Voicing Up", shortcut: "I", action: { type: "ApplyVoicing", kind: "invert-up" } },
  { label: "Invert Voicing Down", shortcut: "Shift+I", action: { type: "ApplyVoicing", kind: "invert-down" } },
  { label: "Close Voicing Spread", shortcut: "[", action: { type: "ApplyVoicing", kind: "spread-close" } },
  { label: "Open Drop-2 Spread", shortcut: "]", action: { type: "ApplyVoicing", kind: "spread-open" } },
  { label: "Toggle Bass Pedal Lock", shortcut: "Shift+P", action: { type: "TogglePedalLock" } },
  { label: "Open Mini-DSL Strip", shortcut: "`", action: { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "note" } },
  { label: "Open Lyric Strip", shortcut: "L", action: { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "lyric" } },
  { label: "Append Measure", shortcut: "Cmd+B", action: { type: "AppendMeasure" } },
  { label: "New: SATB Choir", shortcut: "", action: { type: "SelectPreset", preset: "satb-choir" } },
  { label: "New: SSAATTBB Divisi (8-Part)", shortcut: "", action: { type: "SelectPreset", preset: "ssaattbb-choir" } },
  { label: "New: SATB + Piano", shortcut: "", action: { type: "SelectPreset", preset: "satb-piano" } },
  { label: "New: String Quartet", shortcut: "", action: { type: "SelectPreset", preset: "string-quartet" } },
  { label: "New: Clarinet + Piano", shortcut: "", action: { type: "SelectPreset", preset: "clarinet-piano" } },
  ...CANONICAL_PART_ROLES.map((role): PaletteItem => ({
    label: `Set Part Instrument: ${PART_ROLE_LABELS[role]}`,
    shortcut: "",
    action: { type: "SetPartInstrument", role },
  })),
  ...TRANSPOSITION_PRESETS.map((preset): PaletteItem => ({
    label: `Transpose Part: ${preset.label}`,
    shortcut: "",
    action: { type: "SetPartTransposition", transpose: preset.transpose },
  })),
  { label: "Load Demo: Abide With Me (SATB)", shortcut: "", action: { type: "LoadDemoRequested" } },
  { label: "Print / Paginated View", shortcut: "", action: { type: "SetLayoutMode", layoutMode: "paginated" } },
  { label: "Continuous Flow View", shortcut: "", action: { type: "SetLayoutMode", layoutMode: "continuous" } },
  { label: "Toggle Timbre Panel", shortcut: "", action: { type: "ToggleTimbrePanel" } },
  { label: "Reset Active Part Timbre", shortcut: "", action: { type: "ResetPartTimbre" } },
];

export class CommandPaletteView {
  public readonly root: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly list: HTMLDivElement;
  private readonly dispatch: (action: EditorAction) => void;
  private arrangeAvailable = false;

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
    const open = snap.focusScope === "CommandPalette";
    this.root.hidden = !open;
  }

  private renderList(query: string): void {
    const q = query.trim().toLowerCase();
    this.list.replaceChildren();
    for (const item of PALETTE_ITEMS) {
      if (item.arrangeOnly && !this.arrangeAvailable) continue;
      if (q && !item.label.toLowerCase().includes(q)) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jiwa-btn";
      btn.style.width = "100%";
      btn.style.marginBottom = "4px";
      btn.style.display = "flex";
      btn.style.justifyContent = "space-between";
      btn.innerHTML = `<span>${item.label}</span><kbd>${item.shortcut}</kbd>`;
      btn.addEventListener("click", () => {
        this.dispatch({ type: "CancelFocusScope" });
        this.dispatch(item.action);
      });
      this.list.appendChild(btn);
    }
  }
}
