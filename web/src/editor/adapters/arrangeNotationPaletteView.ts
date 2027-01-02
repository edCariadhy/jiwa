import type { ArticulationKind, BarlineStyle, EventDTO, OrnamentKind, VoiceSlot } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { CursorPosition } from "../domain/cursor";
import type { DurationSlot } from "../domain/durationSelection";

export interface ArrangeNotationPaletteCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
}

export type NotationToolLayout = "compact" | "dynamic" | "tile";

export interface NotationToolItem {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly layout?: NotationToolLayout;
  readonly extraClass?: string;
  readonly action: EditorAction;
  readonly toggleable?: boolean;
  readonly preserveFocus?: boolean;
}

export interface NotationSubRow {
  readonly kind: "compact-4" | "compact-3" | "dynamics-6" | "tiles-2";
  readonly items: readonly NotationToolItem[];
}

export interface NotationAccordionGroup {
  readonly id: "notes-rhythm" | "voices-chords" | "expression-lyrics" | "bars-repeats";
  readonly title: string;
  readonly items: readonly NotationToolItem[];
}

export const NOTATION_ACCORDION_GROUPS: readonly NotationAccordionGroup[] = Object.freeze([
  Object.freeze({
    id: "notes-rhythm",
    title: "Notes & Rhythm",
    items: Object.freeze<NotationToolItem[]>([
      { id: "dur-6", label: "1/1", shortcut: "6", layout: "compact", toggleable: true, action: { type: "SelectDuration", slot: "6" } },
      { id: "dur-5", label: "1/2", shortcut: "5", layout: "compact", toggleable: true, action: { type: "SelectDuration", slot: "5" } },
      { id: "dur-4", label: "1/4", shortcut: "4", layout: "compact", toggleable: true, action: { type: "SelectDuration", slot: "4" } },
      { id: "dur-3", label: "1/8", shortcut: "3", layout: "compact", toggleable: true, action: { type: "SelectDuration", slot: "3" } },
      { id: "dur-2", label: "1/16", shortcut: "2", layout: "compact", toggleable: true, action: { type: "SelectDuration", slot: "2" } },
      { id: "dur-1", label: "1/32", shortcut: "1", layout: "compact", toggleable: true, action: { type: "SelectDuration", slot: "1" } },
      { id: "dur-7", label: "Beat", shortcut: "7", layout: "compact", toggleable: true, action: { type: "SelectDuration", slot: "7" } },
      { id: "dotted", label: "Dot", shortcut: ".", layout: "compact", toggleable: true, action: { type: "ToggleDotted" } },
      { id: "rest", label: "Rest", shortcut: "R", action: { type: "EnterRest" } },
      { id: "tuplet-3-2", label: "Triplet 3:2", shortcut: "Y", toggleable: true, action: { type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 } },
      { id: "remove-tuplet", label: "Remove Tuplet", shortcut: "Shift+Y", action: { type: "RemoveTuplet" } },
      { id: "grace-acc", label: "Acciaccatura", shortcut: "/", toggleable: true, action: { type: "InsertGraceNote", kind: "acciaccatura" } },
      { id: "grace-app", label: "Appoggiatura", shortcut: "P", toggleable: true, action: { type: "InsertGraceNote", kind: "appoggiatura" } },
      { id: "grace-slash", label: "Grace Slash", shortcut: "Shift+N", action: { type: "ToggleGraceSlash" } },
    ]),
  }),
  Object.freeze({
    id: "voices-chords",
    title: "Voices & Chords",
    items: Object.freeze<NotationToolItem[]>([
      { id: "voice-0", label: "V1", layout: "compact", toggleable: true, action: { type: "SwitchVoiceSlot", voiceSlot: 0 } },
      { id: "voice-1", label: "V2", layout: "compact", toggleable: true, action: { type: "SwitchVoiceSlot", voiceSlot: 1 } },
      { id: "voice-2", label: "V3", layout: "compact", toggleable: true, action: { type: "SwitchVoiceSlot", voiceSlot: 2 } },
      { id: "voice-3", label: "V4", layout: "compact", toggleable: true, action: { type: "SwitchVoiceSlot", voiceSlot: 3 } },
      { id: "chord-3", label: "+3rd", shortcut: "Shift+3", layout: "compact", action: { type: "AddChordInterval", interval: 3 } },
      { id: "chord-5", label: "+5th", shortcut: "Shift+5", layout: "compact", action: { type: "AddChordInterval", interval: 5 } },
      { id: "chord-8", label: "+8ve", shortcut: "Shift+8", layout: "compact", action: { type: "AddChordInterval", interval: 8 } },
      { id: "cycle-voice", label: "Cycle Voice", shortcut: "V", action: { type: "CycleVoiceSlot" } },
      { id: "add-voice", label: "Add Voice", shortcut: "Shift+V", action: { type: "AddVoice" } },
      { id: "remove-voice", label: "Remove Voice", action: { type: "RemoveActiveVoice" } },
      { id: "chord-mode", label: "Chord Mode", shortcut: "Q", toggleable: true, action: { type: "ToggleSameStaffChordMode" } },
      { id: "chord-stack", label: "Chord-Stack", shortcut: "X", toggleable: true, action: { type: "ToggleChordStack" } },
      { id: "invert-up", label: "Invert Up", shortcut: "I", action: { type: "ApplyVoicing", kind: "invert-up" } },
      { id: "invert-down", label: "Invert Down", shortcut: "Shift+I", action: { type: "ApplyVoicing", kind: "invert-down" } },
      { id: "spread-close", label: "Close Spread", shortcut: "[", action: { type: "ApplyVoicing", kind: "spread-close" } },
      { id: "spread-open", label: "Open Drop-2", shortcut: "]", action: { type: "ApplyVoicing", kind: "spread-open" } },
      { id: "pedal-lock", label: "Pedal Lock", shortcut: "Shift+P", toggleable: true, action: { type: "TogglePedalLock" } },
    ]),
  }),
  Object.freeze({
    id: "expression-lyrics",
    title: "Expression & Lyrics",
    items: Object.freeze<NotationToolItem[]>([
      { id: "dyn-ppp", label: "ppp", layout: "dynamic", action: { type: "SetDynamic", level: "ppp" } },
      { id: "dyn-pp", label: "pp", layout: "dynamic", action: { type: "SetDynamic", level: "pp" } },
      { id: "dyn-p", label: "p", layout: "dynamic", action: { type: "SetDynamic", level: "p" } },
      { id: "dyn-mp", label: "mp", layout: "dynamic", action: { type: "SetDynamic", level: "mp" } },
      { id: "dyn-mf", label: "mf", layout: "dynamic", action: { type: "SetDynamic", level: "mf" } },
      { id: "dyn-f", label: "f", layout: "dynamic", action: { type: "SetDynamic", level: "f" } },
      { id: "dyn-ff", label: "ff", layout: "dynamic", action: { type: "SetDynamic", level: "ff" } },
      { id: "dyn-fff", label: "fff", layout: "dynamic", action: { type: "SetDynamic", level: "fff" } },
      { id: "dyn-sfz", label: "sfz", layout: "dynamic", action: { type: "SetDynamic", level: "sfz" } },
      { id: "dyn-fp", label: "fp", layout: "dynamic", action: { type: "SetDynamic", level: "fp" } },
      { id: "dyn-clear", label: "Clear", layout: "dynamic", extraClass: "jiwa-notation-btn--dynamic-clear", action: { type: "SetDynamic", level: null } },
      { id: "art-staccato", label: "Staccato", shortcut: "Shift+S", toggleable: true, action: { type: "ToggleArticulation", articulation: "staccato" } },
      { id: "art-accent", label: "Accent", shortcut: "U", toggleable: true, action: { type: "ToggleArticulation", articulation: "accent" } },
      { id: "art-marcato", label: "Marcato", shortcut: "Shift+U", toggleable: true, action: { type: "ToggleArticulation", articulation: "marcato" } },
      { id: "art-tenuto", label: "Tenuto", shortcut: "Shift+T", toggleable: true, action: { type: "ToggleArticulation", articulation: "tenuto" } },
      { id: "fermata", label: "Fermata", shortcut: "H", toggleable: true, action: { type: "ToggleFermata" } },
      { id: "orn-trill", label: "Trill", shortcut: "Shift+R", toggleable: true, action: { type: "ToggleOrnament", ornament: "trill" } },
      { id: "orn-turn", label: "Turn", shortcut: "O", toggleable: true, action: { type: "ToggleOrnament", ornament: "turn" } },
      { id: "orn-mordent", label: "Mordent", shortcut: "Shift+O", toggleable: true, action: { type: "ToggleOrnament", ornament: "mordent" } },
      { id: "tie", label: "Tie", shortcut: "T", action: { type: "ToggleTie" } },
      { id: "slur", label: "Slur", shortcut: "S", action: { type: "ToggleSlur" } },
      { id: "cresc", label: "Cresc.", shortcut: "<", action: { type: "AddHairpin", direction: "cresc" } },
      { id: "dim", label: "Dim.", shortcut: ">", action: { type: "AddHairpin", direction: "dim" } },
      { id: "lyrics", label: "Lyrics", shortcut: "L", preserveFocus: true, action: { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "lyric" } },
      { id: "mini-dsl", label: "Mini-DSL", shortcut: "`", preserveFocus: true, action: { type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "note" } },
      { id: "tech-pizz", label: "pizz.", action: { type: "QuickTechniqueDirection", text: "pizz." } },
      { id: "tech-arco", label: "arco", action: { type: "QuickTechniqueDirection", text: "arco" } },
      { id: "add-direction", label: "Direction…", preserveFocus: true, action: { type: "OpenDirectionEditor" } },
      { id: "add-director-note", label: "Director Note…", preserveFocus: true, action: { type: "OpenDirectorNoteEditor" } },
    ]),
  }),
  Object.freeze({
    id: "bars-repeats",
    title: "Bars & Repeats",
    items: Object.freeze<NotationToolItem[]>([
      { id: "append-bar", label: "Append Bar", shortcut: "Cmd+B", action: { type: "AppendMeasure" } },
      { id: "delete-bar", label: "Delete Bar", shortcut: "Cmd+⌫", action: { type: "DeleteMeasure" } },
      { id: "repeat-start", label: "Repeat |:", shortcut: "{", toggleable: true, action: { type: "ToggleRepeat", side: "start" } },
      { id: "repeat-end", label: "Repeat :|", shortcut: "}", toggleable: true, action: { type: "ToggleRepeat", side: "end" } },
      { id: "cycle-volta", label: "Cycle Volta", shortcut: ";", action: { type: "CycleVolta" } },
      { id: "clear-volta", label: "Clear Volta", shortcut: "Shift+L", action: { type: "ClearVolta", wholeGroup: true } },
      { id: "cycle-barline", label: "Cycle Barline", shortcut: "'", action: { type: "CycleBarline" } },
      { id: "barline-double", label: "Double ||", toggleable: true, action: { type: "SetBarline", barlineRight: "double" } },
      { id: "barline-final", label: "Final |]", toggleable: true, action: { type: "SetBarline", barlineRight: "final" } },
    ]),
  }),
]);

function partitionGroupRows(items: readonly NotationToolItem[]): readonly NotationSubRow[] {
  const rows: NotationSubRow[] = [];
  let i = 0;
  while (i < items.length) {
    const layout = items[i]!.layout ?? "tile";
    const chunk: NotationToolItem[] = [];
    while (i < items.length && (items[i]!.layout ?? "tile") === layout) {
      chunk.push(items[i]!);
      i += 1;
    }
    if (layout === "dynamic") {
      rows.push({ kind: "dynamics-6", items: chunk });
    } else if (layout === "compact") {
      // Split 4-voice chips from 3-interval chips cleanly when both appear in one run
      if (chunk.length === 7 && chunk[0]!.id.startsWith("voice-")) {
        rows.push({ kind: "compact-4", items: chunk.slice(0, 4) });
        rows.push({ kind: "compact-3", items: chunk.slice(4) });
      } else {
        rows.push({ kind: chunk.length === 3 ? "compact-3" : "compact-4", items: chunk });
      }
    } else {
      rows.push({ kind: "tiles-2", items: chunk });
    }
  }
  return rows;
}

function resolveActiveEvent(snap: EditorSnapshot): EventDTO | null {
  if (!snap.score) return null;
  if (snap.selection?.primaryEventId) {
    const sel = CursorPosition.findEventById(snap.score, snap.selection.primaryEventId);
    if (sel) return sel.event;
  }
  return snap.cursor.resolveEventAt(snap.score)?.event ?? null;
}

function resolveActiveMeasureVoiceCount(snap: EditorSnapshot): number {
  if (!snap.score || !snap.cursor.staffId || !snap.cursor.measureId) return 1;
  for (const part of snap.score.parts) {
    const staff = part.staves.find((s) => s.staffId === snap.cursor.staffId);
    const measure = staff?.measures.find((m) => m.measureId === snap.cursor.measureId);
    if (measure) return Math.max(1, measure.voices.length);
  }
  return 1;
}

/**
 * Pure zero-DOM Value Object projecting EditorSnapshot into reactive Notation palette states.
 */
export class NotationPaletteViewModel {
  public readonly durationSlot: DurationSlot;
  public readonly dotted: boolean;
  public readonly activeVoiceSlot: VoiceSlot;
  public readonly activeMeasureVoiceCount: number;
  public readonly chordInputMode: boolean;
  public readonly chordStackActive: boolean;
  public readonly pedalLock: boolean;
  public readonly readOnly: boolean;
  public readonly activeArticulations: ReadonlySet<ArticulationKind>;
  public readonly hasFermata: boolean;
  public readonly activeOrnaments: ReadonlySet<OrnamentKind>;
  public readonly isGraceNote: boolean;
  public readonly graceKind: "acciaccatura" | "appoggiatura" | null;
  public readonly hasTuplet: boolean;
  public readonly hasRepeatStart: boolean;
  public readonly hasRepeatEnd: boolean;
  public readonly hasVolta: boolean;
  public readonly barlineRight: BarlineStyle | "";

  private constructor(snap: EditorSnapshot) {
    const ev = resolveActiveEvent(snap);
    const measureMeta = snap.score && snap.cursor.measureId
      ? snap.score.measureMap.find((m) => m.measureId === snap.cursor.measureId) ?? null
      : null;

    this.durationSlot = snap.duration.slot;
    this.dotted = snap.duration.dotted;
    this.activeVoiceSlot = snap.cursor.voiceSlot;
    this.activeMeasureVoiceCount = resolveActiveMeasureVoiceCount(snap);
    this.chordInputMode = snap.chordInputMode;
    this.chordStackActive = snap.chordStack !== null;
    this.pedalLock = snap.pedalLock;
    this.readOnly = snap.rehearsal.readOnlyHashLock;
    this.activeArticulations = new Set<ArticulationKind>(
      ev && ev.kind !== "rest" ? ev.articulations ?? [] : [],
    );
    this.hasFermata = Boolean(ev?.fermata);
    this.activeOrnaments = new Set<OrnamentKind>(
      ev && ev.kind !== "rest" ? ev.ornaments ?? [] : [],
    );
    this.graceKind = ev && ev.kind !== "rest" ? ev.grace?.kind ?? null : null;
    this.isGraceNote = this.graceKind !== null;
    this.hasTuplet = Boolean(ev && ev.kind !== "rest" && ev.tuplet);
    this.hasRepeatStart = measureMeta?.barlineLeft === "repeat-start";
    this.hasRepeatEnd = measureMeta?.barlineRight === "repeat-end";
    this.hasVolta = Boolean(measureMeta?.volta);
    this.barlineRight = measureMeta?.barlineRight ?? "";
  }

  public static fromSnapshot(snap: EditorSnapshot): NotationPaletteViewModel {
    return new NotationPaletteViewModel(snap);
  }

  public isPressed(toolId: string): boolean {
    if (toolId.startsWith("dur-")) return this.durationSlot === toolId.slice(4);
    if (toolId.startsWith("voice-")) return this.activeVoiceSlot === Number(toolId.slice(6));
    if (toolId.startsWith("art-")) return this.activeArticulations.has(toolId.slice(4) as ArticulationKind);
    if (toolId.startsWith("orn-")) return this.activeOrnaments.has(toolId.slice(4) as OrnamentKind);
    switch (toolId) {
      case "dotted": return this.dotted;
      case "chord-mode": return this.chordInputMode;
      case "chord-stack": return this.chordStackActive;
      case "pedal-lock": return this.pedalLock;
      case "fermata": return this.hasFermata;
      case "tuplet-3-2": return this.hasTuplet;
      case "grace-acc": return this.graceKind === "acciaccatura";
      case "grace-app": return this.graceKind === "appoggiatura";
      case "repeat-start": return this.hasRepeatStart;
      case "repeat-end": return this.hasRepeatEnd;
      case "barline-double": return this.barlineRight === "double";
      case "barline-final": return this.barlineRight === "final";
      default: return false;
    }
  }

  public isDisabled(toolId: string): boolean {
    if (this.readOnly) return true;
    if (toolId === "remove-voice") {
      return this.activeVoiceSlot === 0 || this.activeMeasureVoiceCount <= 1;
    }
    return false;
  }
}

interface PaletteButtonRef {
  readonly btn: HTMLButtonElement;
  readonly toggleable: boolean;
}

/**
 * Collapsible 4-group Arrange Notation palette with shortcut badges and reactive aria-pressed state.
 */
export class ArrangeNotationPaletteView {
  public readonly root: HTMLDivElement;
  private readonly cb: ArrangeNotationPaletteCallbacks;
  private readonly buttonsById = new Map<string, PaletteButtonRef>();

  public constructor(cb: ArrangeNotationPaletteCallbacks) {
    this.cb = cb;
    this.root = document.createElement("div");
    this.root.className = "jiwa-notation-palette";
    this.root.dataset.testid = "notation-palette";

    for (const group of NOTATION_ACCORDION_GROUPS) {
      this.root.appendChild(this.buildAccordionGroup(group));
    }
  }

  public render(snap: EditorSnapshot): void {
    const vm = NotationPaletteViewModel.fromSnapshot(snap);
    for (const [toolId, ref] of this.buttonsById.entries()) {
      ref.btn.disabled = vm.isDisabled(toolId);
      if (!ref.toggleable) continue;
      const pressed = vm.isPressed(toolId);
      ref.btn.setAttribute("aria-pressed", String(pressed));
      ref.btn.classList.toggle("is-active", pressed);
    }
  }

  private buildAccordionGroup(group: NotationAccordionGroup): HTMLDetailsElement {
    const details = document.createElement("details");
    details.className = "jiwa-notation-group";
    details.open = true;
    details.dataset.groupId = group.id;

    const summary = document.createElement("summary");
    summary.className = "jiwa-notation-summary";
    summary.textContent = group.title;
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "jiwa-notation-group-body";
    for (const row of partitionGroupRows(group.items)) {
      const grid = document.createElement("div");
      grid.className = `jiwa-notation-grid jiwa-notation-grid--${row.kind}`;
      for (const item of row.items) {
        const btn = this.buildToolButton(item);
        this.buttonsById.set(item.id, { btn, toggleable: Boolean(item.toggleable) });
        grid.appendChild(btn);
      }
      body.appendChild(grid);
    }
    details.appendChild(body);
    return details;
  }

  private buildToolButton(item: NotationToolItem): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    const variant = item.layout ?? "tile";
    btn.className = `jiwa-notation-btn jiwa-notation-btn--${variant}`;
    if (item.extraClass) btn.classList.add(item.extraClass);
    btn.dataset.toolId = item.id;
    btn.title = item.shortcut ? `${item.label} (${item.shortcut})` : item.label;
    if (item.toggleable) btn.setAttribute("aria-pressed", "false");

    const labelSpan = document.createElement("span");
    labelSpan.className = "jiwa-notation-label";
    labelSpan.textContent = item.label;
    btn.appendChild(labelSpan);

    if (item.shortcut) {
      const kbd = document.createElement("kbd");
      kbd.className = "jiwa-kbd-badge";
      kbd.textContent = item.shortcut;
      btn.appendChild(kbd);
    }

    btn.addEventListener("click", () => {
      this.cb.dispatch(item.action);
      if (!item.preserveFocus) {
        this.cb.focusCanvas();
      }
    });
    return btn;
  }
}
