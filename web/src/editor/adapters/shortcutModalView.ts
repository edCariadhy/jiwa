import type { UiInteractionPort } from "../domain/ports";

const SHORTCUT_SECTIONS: readonly {
  readonly title: string;
  readonly items: readonly [string, string][];
}[] = [
  {
    title: "Note Entry",
    items: [
      ["2 – 6", "1/16, 1/8, 1/4, 1/2, 1/1"],
      ["7", "Active meter beat unit (1/D)"],
      ["A – G", "Enter pitch (nearest octave)"],
      ["R", "Enter rest"],
      ["N / Enter", "Enter Note Entry mode"],
      ["Esc", "Switch to Navigate mode"],
    ],
  },
  {
    title: "Pitch & Accidentals",
    items: [
      ["↑ / ↓", "Diatonic step up / down"],
      ["Shift + ↑ / ↓", "Octave up / down"],
      ["= / - / 0", "Sharp / Flat / Natural"],
      ["Bksp / Del", "Replace note with rest"],
    ],
  },
  {
    title: "Navigation & Bars",
    items: [
      ["← / →", "Previous / Next event"],
      ["Cmd/Ctrl + ← / →", "Previous / Next bar"],
      ["Home / End", "First / Last event"],
      ["Cmd/Ctrl + B", "Append bar"],
      ["Cmd/Ctrl + Bksp", "Delete current bar"],
    ],
  },
  {
    title: "Playback & File",
    items: [
      ["Space", "Play / Pause from cursor"],
      ["Shift + Space", "Play from start"],
      ["Cmd/Ctrl + Z / ⇧Z", "Undo / Redo"],
      ["Cmd/Ctrl + S / O", "Save / Open .jiwa.json"],
      ["?", "Toggle shortcut legend"],
    ],
  },
];

/**
 * Centered 560px 2-column keyboard shortcut legend modal with focus trap and restore.
 */
export class ShortcutModalView {
  private readonly backdrop: HTMLDivElement;
  private readonly closeBtn: HTMLButtonElement;
  private isOpen = false;

  public constructor(
    private readonly root: HTMLElement,
    private readonly ui: UiInteractionPort,
    private readonly onClose: () => void,
  ) {
    this.backdrop = document.createElement("div");
    this.backdrop.className = "jiwa-modal-backdrop";
    this.backdrop.hidden = true;
    this.backdrop.addEventListener("click", (e) => {
      if (e.target === this.backdrop) this.close();
    });

    const card = document.createElement("div");
    card.className = "jiwa-modal-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "jiwa-shortcut-title");
    card.addEventListener("keydown", (e) => this.handleModalKeydown(e));

    const header = document.createElement("div");
    header.className = "jiwa-modal-header";
    const heading = document.createElement("h2");
    heading.id = "jiwa-shortcut-title";
    heading.style.margin = "0";
    heading.style.fontSize = "16px";
    heading.textContent = "Keyboard Shortcuts";

    this.closeBtn = document.createElement("button");
    this.closeBtn.type = "button";
    this.closeBtn.className = "jiwa-btn jiwa-modal-close";
    this.closeBtn.textContent = "Close";
    this.closeBtn.setAttribute("data-testid", "modal-close-btn");
    this.closeBtn.setAttribute("aria-label", "Close keyboard shortcuts");
    this.closeBtn.addEventListener("click", () => this.close());
    header.append(heading, this.closeBtn);

    const grid = document.createElement("div");
    grid.className = "jiwa-modal-grid";
    for (const sec of SHORTCUT_SECTIONS) {
      const box = document.createElement("section");
      const h3 = document.createElement("h3");
      h3.style.margin = "0 0 6px";
      h3.style.fontSize = "12px";
      h3.style.textTransform = "uppercase";
      h3.style.color = "var(--jiwa-ink-muted)";
      h3.textContent = sec.title;
      box.append(h3);

      for (const [keys, desc] of sec.items) {
        const row = document.createElement("div");
        row.style.display = "flex";
        row.style.justifyContent = "space-between";
        row.style.gap = "8px";
        row.style.marginBottom = "4px";
        row.style.fontSize = "12px";
        const kbd = document.createElement("kbd");
        kbd.className = "jiwa-kbd";
        kbd.textContent = keys;
        const txt = document.createElement("span");
        txt.textContent = desc;
        row.append(kbd, txt);
        box.append(row);
      }
      grid.append(box);
    }

    card.append(header, grid);
    this.backdrop.append(card);
    this.root.replaceChildren(this.backdrop);
  }

  public render(open: boolean): void {
    if (this.isOpen === open) return;
    this.isOpen = open;
    this.backdrop.hidden = !open;
    if (open) {
      this.closeBtn.focus();
    }
  }

  private close(): void {
    this.onClose();
    this.ui.focusCanvas();
  }

  private handleModalKeydown(e: KeyboardEvent): void {
    if (e.key === "Tab") {
      e.preventDefault();
      this.closeBtn.focus();
    }
  }
}
