import type { EditorAction, EditorSnapshot } from "../domain/actions";

export interface MiniDslStripCallbacks {
  readonly dispatch: (action: EditorAction) => void;
}

/**
 * 1-line Backtick (`) / L Mini-DSL & Lyric Strip with inline syntax error feedback.
 */
export class MiniDslStripView {
  public readonly root: HTMLElement;
  private readonly modeBadge: HTMLSpanElement;
  private readonly input: HTMLInputElement;
  private readonly errorEl: HTMLDivElement;
  private mode: "note" | "lyric" = "note";
  private readonly cb: MiniDslStripCallbacks;

  public constructor(cb: MiniDslStripCallbacks) {
    this.cb = cb;
    this.root = document.createElement("div");
    this.root.className = "jiwa-dsl-strip";
    this.root.hidden = true;

    this.modeBadge = document.createElement("span");
    this.modeBadge.textContent = "DSL";

    this.input = document.createElement("input");
    this.input.type = "text";
    this.input.className = "jiwa-dsl-input";
    this.input.placeholder = "e.g. G4/2 G4/4 F4/4 or L: A-bide with me";

    this.errorEl = document.createElement("div");
    this.errorEl.className = "jiwa-dsl-error";
    this.errorEl.hidden = true;

    this.input.addEventListener("keydown", (ev) => {
      if (ev.key === "Tab") {
        ev.preventDefault();
        this.mode = this.mode === "note" ? "lyric" : "note";
        this.updateBadge();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        this.cb.dispatch({ type: "CancelFocusScope" });
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        this.cb.dispatch({
          type: "SubmitDslStrip",
          input: this.input.value,
          mode: this.mode,
          advanceBar: ev.shiftKey,
        });
      }
    });

    this.root.append(this.modeBadge, this.input, this.errorEl);
  }

  public focus(mode: "note" | "lyric"): void {
    this.mode = mode;
    this.updateBadge();
    this.root.hidden = false;
    this.input.value = mode === "lyric" && !this.input.value.startsWith("L:") ? "L: " : "";
    this.input.focus();
  }

  public render(snap: EditorSnapshot): void {
    const open = snap.focusScope === "MiniDslStrip";
    this.root.hidden = !open;
    if (!open) return;

    if (snap.dslError) {
      this.errorEl.hidden = false;
      this.errorEl.textContent = `Col ${snap.dslError.column} (${snap.dslError.token}): ${snap.dslError.message}`;
    } else {
      this.errorEl.hidden = true;
      this.errorEl.textContent = "";
    }
  }

  private updateBadge(): void {
    this.modeBadge.textContent = this.mode === "lyric" ? "Lyric (Tab)" : "Mini-DSL (Tab)";
  }
}
