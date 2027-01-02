import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { DEFAULT_STUDIO_MOOD, STUDIO_MOODS, type StudioMood } from "../domain/studioMood";

export interface ChromeHeaderCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
  readonly initialMood?: StudioMood;
  readonly onSelectMood?: (mood: StudioMood) => void;
}

const MOOD_LABELS: Readonly<Record<StudioMood, string>> = {
  indigo: "Indigo mood",
  lilac: "Lilac mood",
  pop: "Pop mood",
};

/**
 * 36px Chrome Detox Header with strictly <= 6 top-level control groups:
 * 1. File Menu (+ Dirty dot)
 * 2. Arrange | Rehearse posture toggle (or Rehearse Read-Only + Edit copy)
 * 3. Compact Transport (Play/Pause + Bar M readout)
 * 4. Share
 * 5. Cmd+K Command Palette (hidden in Rehearse) & Timbre Trigger
 * 6. Studio Mood dots + ? Shortcut Legend
 */
export class ChromeHeaderView {
  public readonly root: HTMLElement;
  private readonly fileBtn: HTMLButtonElement;
  private readonly dirtyDot: HTMLSpanElement;
  private readonly fileMenu: HTMLDivElement;
  private readonly arrangeBtn: HTMLButtonElement;
  private readonly rehearseBtn: HTMLButtonElement;
  private readonly forkBtn: HTMLButtonElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly barReadout: HTMLSpanElement;
  private readonly shareBtn: HTMLButtonElement;
  private readonly paletteBtn: HTMLButtonElement;
  private readonly agentBtn: HTMLButtonElement;
  private readonly timbreBtn: HTMLButtonElement;
  private readonly moodButtons = new Map<StudioMood, HTMLButtonElement>();
  private readonly helpBtn: HTMLButtonElement;
  private readonly politeLive: HTMLSpanElement;
  private readonly assertiveLive: HTMLSpanElement;
  private readonly cb: ChromeHeaderCallbacks;

  public constructor(cb: ChromeHeaderCallbacks) {
    this.cb = cb;
    this.root = document.createElement("header");
    this.root.className = "jiwa-header";
    this.root.setAttribute("role", "banner");

    // 1. File Menu
    const fileGroup = this.group("file");
    this.fileBtn = this.btn("jiwa ▾", "File menu", () => {
      this.fileMenu.hidden = !this.fileMenu.hidden;
    });
    this.dirtyDot = document.createElement("span");
    this.dirtyDot.className = "jiwa-dirty-dot";
    this.dirtyDot.hidden = true;
    this.dirtyDot.title = "Unsaved changes";
    this.fileMenu = document.createElement("div");
    this.fileMenu.className = "jiwa-dropdown-menu";
    this.fileMenu.hidden = true;
    const fileMenuSections: readonly { readonly label: string; readonly items: readonly [string, EditorAction][] }[] = [
      {
        label: "New Score",
        items: [
          ["New: SATB Choir", { type: "SelectPreset", preset: "satb-choir" }],
          ["New: SSAATTBB Divisi (8-Part)", { type: "SelectPreset", preset: "ssaattbb-choir" }],
          ["New: SATB + Piano", { type: "SelectPreset", preset: "satb-piano" }],
          ["New: Single Melody", { type: "SelectPreset", preset: "single-melody" }],
          ["New: String Quartet", { type: "SelectPreset", preset: "string-quartet" }],
          ["New: Clarinet + Piano", { type: "SelectPreset", preset: "clarinet-piano" }],
        ],
      },
      {
        label: "Open & Import",
        items: [
          ["Studio Home", { type: "ReturnToStudioHomeRequested" }],
          ["Load Demo: Ode to Joy", { type: "LoadDemoRequested" }],
          ["Open .jiwa.json…", { type: "OpenJsonRequested" }],
          ["Import .musicxml / .mxl…", { type: "ImportMusicXmlRequested" }],
        ],
      },
      {
        label: "Export",
        items: [
          ["Save .jiwa.json", { type: "SaveJsonRequested" }],
          ["Export .musicxml", { type: "ExportMusicXmlRequested" }],
        ],
      },
      {
        label: "View & History",
        items: [
          ["Print / Paginated View", { type: "SetLayoutMode", layoutMode: "paginated" }],
          ["Continuous Flow View", { type: "SetLayoutMode", layoutMode: "continuous" }],
          ["Notation Lens: Notasi Angka", { type: "SetNotationLens", lens: "notasi-angka" }],
          ["Notation Lens: Western Staff", { type: "SetNotationLens", lens: "western" }],
          ["Undo (Cmd+Z)", { type: "Undo" }],
          ["Redo (Cmd+Shift+Z)", { type: "Redo" }],
        ],
      },
    ];
    for (const section of fileMenuSections) {
      const heading = document.createElement("div");
      heading.className = "jiwa-dropdown-section-label";
      heading.setAttribute("role", "presentation");
      heading.textContent = section.label;
      this.fileMenu.appendChild(heading);
      for (const [label, act] of section.items) {
        const item = document.createElement("button");
        item.type = "button";
        item.textContent = label;
        if (act.type === "ReturnToStudioHomeRequested") item.dataset.testid = "studio-home-menu-btn";
        if (act.type === "SaveJsonRequested") item.dataset.testid = "save-btn";
        if (act.type === "OpenJsonRequested") item.dataset.testid = "open-btn";
        if (act.type === "ImportMusicXmlRequested") item.dataset.testid = "import-musicxml-btn";
        if (act.type === "SetNotationLens" && act.lens === "notasi-angka") item.dataset.testid = "lens-notasi-angka-menu-btn";
        if (act.type === "SetNotationLens" && act.lens === "western") item.dataset.testid = "lens-western-menu-btn";
        item.addEventListener("click", () => {
          this.fileMenu.hidden = true;
          this.cb.dispatch(act);
          if (act.type !== "ReturnToStudioHomeRequested") this.cb.focusCanvas();
        });
        this.fileMenu.appendChild(item);
      }
    }
    fileGroup.append(this.fileBtn, this.dirtyDot, this.fileMenu);

    // 2. Posture Toggle
    const postureGroup = this.group("posture");
    this.arrangeBtn = this.btn("Arrange", "Switch to Arrange posture", () => {
      this.cb.dispatch({ type: "SetPosture", posture: "arrange" });
      this.cb.focusCanvas();
    });
    this.rehearseBtn = this.btn("Rehearse", "Switch to Rehearse posture", () => {
      this.cb.dispatch({ type: "SetPosture", posture: "rehearse" });
      this.cb.focusCanvas();
    });
    this.forkBtn = this.btn("Edit copy", "Unlock read-only link and edit", () => {
      this.cb.dispatch({ type: "ForkToArrange" });
      this.cb.focusCanvas();
    });
    this.forkBtn.hidden = true;
    postureGroup.append(this.arrangeBtn, this.rehearseBtn, this.forkBtn);

    // 3. Compact Transport
    const transportGroup = this.group("transport");
    this.playBtn = this.btn("▶ Play", "Play or Pause (Space)", () => {
      this.cb.dispatch({ type: "PlayToggle" });
      this.cb.focusCanvas();
    });
    this.barReadout = document.createElement("span");
    this.barReadout.className = "jiwa-bar-readout";
    this.barReadout.textContent = "Bar 1";
    transportGroup.append(this.playBtn, this.barReadout);

    // 4. Share
    const shareGroup = this.group("share");
    this.shareBtn = this.btn("Share", "Share rehearsal links", () => {
      this.cb.dispatch({ type: "ToggleActivePopover", popover: "share-sheet" });
    });
    this.shareBtn.dataset.testid = "share-trigger";
    this.shareBtn.setAttribute("aria-controls", "jiwa-share-sheet");
    this.shareBtn.setAttribute("aria-expanded", "false");
    this.shareBtn.setAttribute("aria-pressed", "false");
    shareGroup.appendChild(this.shareBtn);

    // 5. Cmd+K, Agent Bridge & Timbre Trigger
    const paletteGroup = this.group("palette");
    this.paletteBtn = this.btn("Cmd+K", "Open Command Palette", () => {
      this.cb.dispatch({ type: "OpenFocusScope", scope: "CommandPalette" });
    });
    this.paletteBtn.classList.add("jiwa-palette-btn");
    this.agentBtn = this.btn("Agent", "BYO-Agent Compose Bridge", () => {
      this.cb.dispatch({ type: "OpenAgentBridge" });
    });
    this.agentBtn.dataset.testid = "agent-bridge-btn";
    this.agentBtn.setAttribute("aria-controls", "jiwa-agent-modal");
    this.agentBtn.setAttribute("aria-expanded", "false");
    this.agentBtn.setAttribute("aria-pressed", "false");
    this.agentBtn.hidden = true;
    this.timbreBtn = this.btn("Timbre", "Playback Timbre", () => {
      this.cb.dispatch({ type: "ToggleTimbrePanel" });
    });
    this.timbreBtn.dataset.testid = "timbre-trigger";
    this.timbreBtn.setAttribute("aria-controls", "jiwa-timbre-panel");
    this.timbreBtn.setAttribute("aria-expanded", "false");
    this.timbreBtn.setAttribute("aria-pressed", "false");
    this.timbreBtn.hidden = true;
    paletteGroup.append(this.paletteBtn, this.agentBtn, this.timbreBtn);

    // 6. Studio Mood dots + ?
    const helpGroup = this.group("help");
    const moodDots = document.createElement("div");
    moodDots.className = "jiwa-mood-dots";
    moodDots.setAttribute("role", "group");
    moodDots.setAttribute("aria-label", "Studio Mood");
    for (const mood of STUDIO_MOODS) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = `jiwa-mood-dot jiwa-mood-dot--${mood}`;
      dot.dataset.testid = `mood-btn-${mood}`;
      dot.setAttribute("aria-label", MOOD_LABELS[mood]);
      dot.title = MOOD_LABELS[mood];
      dot.addEventListener("click", () => {
        this.cb.onSelectMood?.(mood);
        this.syncMoodButtons(mood);
        this.cb.focusCanvas();
      });
      this.moodButtons.set(mood, dot);
      moodDots.appendChild(dot);
    }
    this.syncMoodButtons(this.cb.initialMood ?? DEFAULT_STUDIO_MOOD);

    this.helpBtn = this.btn("?", "Keyboard Shortcuts", () => {
      this.cb.dispatch({ type: "ToggleShortcutModal" });
    });
    helpGroup.append(moodDots, this.helpBtn);

    this.politeLive = document.createElement("span");
    this.politeLive.className = "jiwa-sr-only";
    this.politeLive.setAttribute("aria-live", "polite");
    this.assertiveLive = document.createElement("span");
    this.assertiveLive.className = "jiwa-sr-only";
    this.assertiveLive.dataset.testid = "status-assertive";
    this.assertiveLive.setAttribute("aria-live", "assertive");

    this.root.append(
      fileGroup,
      postureGroup,
      transportGroup,
      shareGroup,
      paletteGroup,
      helpGroup,
      this.politeLive,
      this.assertiveLive,
    );
  }

  public render(snap: EditorSnapshot): void {
    this.dirtyDot.hidden = !snap.history.isDirty;
    if (!snap.overflowActive && !snap.errorBanner) {
      this.assertiveLive.textContent = "";
    }
    const isRehearse = snap.posture === "rehearse";
    const readOnly = snap.rehearsal.readOnlyHashLock;
    this.arrangeBtn.hidden = readOnly;
    this.arrangeBtn.setAttribute("aria-pressed", String(!isRehearse));
    this.arrangeBtn.classList.toggle("is-active", !isRehearse);
    this.rehearseBtn.textContent = readOnly ? "Rehearse (Read-Only)" : "Rehearse";
    this.rehearseBtn.setAttribute("aria-pressed", String(isRehearse));
    this.rehearseBtn.classList.toggle("is-active", isRehearse);
    this.forkBtn.hidden = !readOnly;

    this.playBtn.textContent = snap.transport === "Playing" ? "❚❚ Pause" : "▶ Play";
    this.playBtn.setAttribute("aria-pressed", String(snap.transport === "Playing"));

    this.paletteBtn.hidden = isRehearse;

    const canOpenAgent = !isRehearse && snap.score !== null && !readOnly;
    this.agentBtn.hidden = !canOpenAgent;
    this.agentBtn.setAttribute("aria-expanded", String(snap.agentModalOpen));
    this.agentBtn.setAttribute("aria-pressed", String(snap.agentModalOpen));
    this.agentBtn.classList.toggle("is-active", snap.agentModalOpen);

    const shareOpen = snap.activePopover === "share-sheet";
    this.shareBtn.setAttribute("aria-expanded", String(shareOpen));
    this.shareBtn.setAttribute("aria-pressed", String(shareOpen));
    this.shareBtn.classList.toggle("is-active", shareOpen);

    this.timbreBtn.hidden = snap.score === null;
    this.timbreBtn.setAttribute("aria-expanded", String(snap.timbrePanelOpen));
    this.timbreBtn.setAttribute("aria-pressed", String(snap.timbrePanelOpen));
    this.timbreBtn.classList.toggle("is-active", snap.timbrePanelOpen);

    const mId = snap.activePlayheadFrame?.activeMeasureId ?? snap.cursor.measureId;
    const mIdx = snap.score && mId ? snap.score.measureMap.findIndex((m) => m.measureId === mId) : 0;
    this.barReadout.textContent = `Bar ${Math.max(1, mIdx + 1)}`;
  }

  public syncMoodButtons(activeMood: StudioMood): void {
    for (const [mood, btn] of this.moodButtons.entries()) {
      btn.setAttribute("aria-pressed", String(mood === activeMood));
    }
  }

  public announce(message: string, level: "polite" | "assertive"): void {
    const el = level === "assertive" ? this.assertiveLive : this.politeLive;
    el.textContent = message;
  }

  private group(id: string): HTMLDivElement {
    const el = document.createElement("div");
    el.className = "jiwa-header-control";
    el.dataset.controlGroup = id;
    return el;
  }

  private btn(label: string, title: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "jiwa-btn";
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", onClick);
    return b;
  }
}
