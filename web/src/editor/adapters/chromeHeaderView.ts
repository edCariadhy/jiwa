import type { EditorAction, EditorSnapshot } from "../domain/actions";

export interface ChromeHeaderCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
}

/**
 * 36px Chrome Detox Header with strictly <= 6 top-level controls:
 * 1. File Menu (+ Dirty dot)
 * 2. Arrange | Rehearse posture toggle (or Rehearse Read-Only + Fork to Arrange)
 * 3. Compact Transport (Play/Pause + Bar M readout)
 * 4. Share #s=
 * 5. Cmd+K Command Palette
 * 6. ? Shortcut Legend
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
  private readonly timbreBtn: HTMLButtonElement;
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
    const menuItems: readonly [string, EditorAction][] = [
      ["New: SATB Choir", { type: "SelectPreset", preset: "satb-choir" }],
      ["New: SATB + Piano", { type: "SelectPreset", preset: "satb-piano" }],
      ["New: Single Melody", { type: "SelectPreset", preset: "single-melody" }],
      ["New: String Quartet", { type: "SelectPreset", preset: "string-quartet" }],
      ["New: Clarinet + Piano", { type: "SelectPreset", preset: "clarinet-piano" }],
      ["Load Demo: Abide With Me", { type: "LoadDemoRequested" }],
      ["Open .jiwa.json…", { type: "OpenJsonRequested" }],
      ["Save .jiwa.json", { type: "SaveJsonRequested" }],
      ["Import .musicxml / .mxl…", { type: "ImportMusicXmlRequested" }],
      ["Export .musicxml", { type: "ExportMusicXmlRequested" }],
      ["Print / Paginated View", { type: "SetLayoutMode", layoutMode: "paginated" }],
      ["Continuous Flow View", { type: "SetLayoutMode", layoutMode: "continuous" }],
      ["Undo (Cmd+Z)", { type: "Undo" }],
      ["Redo (Cmd+Shift+Z)", { type: "Redo" }],
    ];
    for (const [label, act] of menuItems) {
      const item = document.createElement("button");
      item.type = "button";
      item.textContent = label;
      if (act.type === "SaveJsonRequested") item.dataset.testid = "save-btn";
      if (act.type === "OpenJsonRequested") item.dataset.testid = "open-btn";
      if (act.type === "ImportMusicXmlRequested") item.dataset.testid = "import-musicxml-btn";
      item.addEventListener("click", () => {
        this.fileMenu.hidden = true;
        this.cb.dispatch(act);
        this.cb.focusCanvas();
      });
      this.fileMenu.appendChild(item);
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
    this.forkBtn = this.btn("Fork to Arrange", "Unlock read-only link and edit", () => {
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

    // 4. Share #s=
    const shareGroup = this.group("share");
    this.shareBtn = this.btn("Share #s=", "Copy rehearsal link", () => {
      this.cb.dispatch({ type: "ShareRehearsalLink" });
      this.cb.focusCanvas();
    });
    shareGroup.appendChild(this.shareBtn);

    // 5. Cmd+K & Timbre Trigger
    const paletteGroup = this.group("palette");
    this.paletteBtn = this.btn("Cmd+K", "Open Command Palette", () => {
      this.cb.dispatch({ type: "OpenFocusScope", scope: "CommandPalette" });
    });
    this.timbreBtn = this.btn("Timbre", "Playback Timbre", () => {
      this.cb.dispatch({ type: "ToggleTimbrePanel" });
    });
    this.timbreBtn.dataset.testid = "timbre-trigger";
    this.timbreBtn.setAttribute("aria-controls", "jiwa-timbre-panel");
    this.timbreBtn.setAttribute("aria-expanded", "false");
    this.timbreBtn.setAttribute("aria-pressed", "false");
    this.timbreBtn.hidden = true;
    paletteGroup.append(this.paletteBtn, this.timbreBtn);

    // 6. ?
    const helpGroup = this.group("help");
    this.helpBtn = this.btn("?", "Keyboard Shortcuts", () => {
      this.cb.dispatch({ type: "ToggleShortcutModal" });
    });
    helpGroup.appendChild(this.helpBtn);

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

    this.timbreBtn.hidden = snap.score === null;
    this.timbreBtn.setAttribute("aria-expanded", String(snap.timbrePanelOpen));
    this.timbreBtn.setAttribute("aria-pressed", String(snap.timbrePanelOpen));
    this.timbreBtn.classList.toggle("is-active", snap.timbrePanelOpen);

    const mId = snap.activePlayheadFrame?.activeMeasureId ?? snap.cursor.measureId;
    const mIdx = snap.score && mId ? snap.score.measureMap.findIndex((m) => m.measureId === mId) : 0;
    this.barReadout.textContent = `Bar ${Math.max(1, mIdx + 1)}`;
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
