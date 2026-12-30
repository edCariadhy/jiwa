import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { getActiveTempo } from "../domain/cursor";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface EngravedScoreHeaderModel {
  readonly title: string;
  readonly displayTitle: string;
  readonly composer: string;
  readonly displayComposer: string;
  readonly showComposer: boolean;
  readonly bpm: number;
  readonly editable: boolean;
}

export function buildEngravedScoreHeaderModel(
  snap: EditorSnapshot,
): EngravedScoreHeaderModel | null {
  if (!snap.score) return null;
  const editable = snap.posture === "arrange";
  const rawTitle = snap.score.metadata.title.trim();
  const rawComposer = snap.score.metadata.composer.trim();
  const tempo = getActiveTempo(snap.score);
  return {
    title: rawTitle,
    displayTitle: rawTitle || "Untitled",
    composer: rawComposer,
    displayComposer: rawComposer || (editable ? "Composer" : ""),
    showComposer: rawComposer.length > 0 || editable,
    bpm: tempo.bpm,
    editable,
  };
}

export interface EngravedScoreHeaderCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas: () => void;
}

type EditableField = "title" | "composer" | "tempo";

function createQuarterNoteSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "jiwa-tempo-glyph");
  svg.setAttribute("viewBox", "0 0 14 22");
  svg.setAttribute("width", "11");
  svg.setAttribute("height", "17");
  svg.setAttribute("aria-hidden", "true");

  const head = document.createElementNS(SVG_NS, "ellipse");
  head.setAttribute("cx", "5.2");
  head.setAttribute("cy", "17.2");
  head.setAttribute("rx", "4.4");
  head.setAttribute("ry", "3.0");
  head.setAttribute("transform", "rotate(-22 5.2 17.2)");
  head.setAttribute("fill", "currentColor");

  const stem = document.createElementNS(SVG_NS, "line");
  stem.setAttribute("x1", "9.0");
  stem.setAttribute("y1", "16.4");
  stem.setAttribute("x2", "9.0");
  stem.setAttribute("y2", "2.2");
  stem.setAttribute("stroke", "currentColor");
  stem.setAttribute("stroke-width", "1.65");
  stem.setAttribute("stroke-linecap", "round");

  svg.append(head, stem);
  return svg;
}

/**
 * MuseScore-style engraved score page header mounted directly inside .jiwa-sheet above Measure 1.
 * Displays centered serif Title, right-aligned italic Composer, and left-aligned metronome Tempo mark.
 */
export class EngravedScoreHeaderView {
  public readonly root: HTMLElement;
  private readonly titleEl: HTMLButtonElement;
  private readonly composerEl: HTMLButtonElement;
  private readonly tempoEl: HTMLButtonElement;
  private readonly tempoValueEl: HTMLSpanElement;
  private readonly inlineForm: HTMLFormElement;
  private readonly inlineInput: HTMLInputElement;
  private readonly cb: EngravedScoreHeaderCallbacks;
  private model: EngravedScoreHeaderModel | null = null;
  private activeField: EditableField | null = null;

  public constructor(cb: EngravedScoreHeaderCallbacks) {
    this.cb = cb;
    this.root = document.createElement("header");
    this.root.className = "jiwa-score-header";
    this.root.setAttribute("aria-label", "Score Header");
    this.root.hidden = true;

    this.titleEl = document.createElement("button");
    this.titleEl.type = "button";
    this.titleEl.className = "jiwa-score-header-title";
    this.titleEl.dataset.testid = "score-header-title";
    this.titleEl.addEventListener("click", () => {
      if (this.model?.editable) this.openEditor("title", this.model.title);
    });

    const metaRow = document.createElement("div");
    metaRow.className = "jiwa-score-header-meta";

    this.tempoEl = document.createElement("button");
    this.tempoEl.type = "button";
    this.tempoEl.className = "jiwa-score-header-tempo";
    this.tempoEl.dataset.testid = "score-header-tempo";
    this.tempoValueEl = document.createElement("span");
    this.tempoValueEl.className = "jiwa-tempo-value";
    this.tempoValueEl.textContent = "= 120";
    this.tempoEl.append(createQuarterNoteSvg(), this.tempoValueEl);
    this.tempoEl.addEventListener("click", () => {
      if (this.model?.editable) this.openEditor("tempo", String(this.model.bpm));
    });

    this.composerEl = document.createElement("button");
    this.composerEl.type = "button";
    this.composerEl.className = "jiwa-score-header-composer";
    this.composerEl.dataset.testid = "score-header-composer";
    this.composerEl.addEventListener("click", () => {
      if (this.model?.editable) this.openEditor("composer", this.model.composer);
    });

    metaRow.append(this.tempoEl, this.composerEl);

    this.inlineForm = document.createElement("form");
    this.inlineForm.className = "jiwa-score-header-editor";
    this.inlineForm.hidden = true;
    this.inlineInput = document.createElement("input");
    this.inlineInput.type = "text";
    this.inlineInput.className = "jiwa-score-header-input";
    this.inlineInput.dataset.testid = "score-header-input";
    this.inlineForm.appendChild(this.inlineInput);

    this.inlineForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.commitEditor();
    });
    this.inlineInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.closeEditor();
      }
    });

    this.root.append(this.titleEl, metaRow, this.inlineForm);
  }

  public setWidth(widthPx: number | null): void {
    if (widthPx && widthPx > 0) {
      this.root.style.width = `${widthPx}px`;
    } else {
      this.root.style.removeProperty("width");
    }
  }

  public render(snap: EditorSnapshot): void {
    const model = buildEngravedScoreHeaderModel(snap);
    this.model = model;
    if (!model) {
      this.root.hidden = true;
      return;
    }
    this.root.hidden = false;
    this.root.dataset.editable = model.editable ? "true" : "false";

    this.titleEl.textContent = model.displayTitle;
    this.titleEl.disabled = !model.editable;
    this.titleEl.title = model.editable ? "Click to edit score title" : "";

    this.composerEl.textContent = model.displayComposer;
    this.composerEl.hidden = !model.showComposer;
    this.composerEl.disabled = !model.editable;
    this.composerEl.dataset.placeholder = model.composer.length === 0 ? "true" : "false";
    this.composerEl.title = model.editable ? "Click to edit composer" : "";

    this.tempoValueEl.textContent = `= ${model.bpm}`;
    this.tempoEl.setAttribute("aria-label", `Tempo quarter note equals ${model.bpm} BPM`);
    this.tempoEl.disabled = !model.editable;
    this.tempoEl.title = model.editable ? "Click to edit tempo (BPM)" : "";
  }

  private openEditor(field: EditableField, initial: string): void {
    this.activeField = field;
    this.inlineInput.value = initial;
    this.inlineInput.placeholder =
      field === "title" ? "Score title" : field === "composer" ? "Composer" : "BPM (20–300)";
    this.inlineInput.setAttribute(
      "aria-label",
      field === "title" ? "Edit score title" : field === "composer" ? "Edit composer" : "Edit tempo BPM",
    );
    this.inlineForm.hidden = false;
    this.cb.dispatch({ type: "OpenFocusScope", scope: "InlineTokenEditor" });
    this.inlineInput.focus();
    this.inlineInput.select();
  }

  private commitEditor(): void {
    const val = this.inlineInput.value.trim();
    if (this.activeField === "title") {
      this.cb.dispatch({ type: "SetMetadata", title: val });
    } else if (this.activeField === "composer") {
      this.cb.dispatch({ type: "SetMetadata", composer: val });
    } else if (this.activeField === "tempo") {
      const bpm = Number(val);
      if (Number.isFinite(bpm) && bpm >= 20 && bpm <= 300) {
        this.cb.dispatch({ type: "SetTempo", bpm });
      }
    }
    this.closeEditor();
  }

  private closeEditor(): void {
    this.activeField = null;
    this.inlineForm.hidden = true;
    this.cb.dispatch({ type: "CancelFocusScope" });
    this.cb.focusCanvas();
  }
}
