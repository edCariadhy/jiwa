import type { EditorAction, EditorSnapshot } from "../domain/actions";

const SHORTCUTS: readonly [string, string][] = [
  ["A – G", "Enter pitch (adopts Shadow Rhythm in A/T/B)"],
  ["R", "Enter rest"],
  ["1 – 7 / .", "Duration 1/32..1/1, 1/BeatType, Dot (×3/2)"],
  ["X", "Toggle Vertical Chord-Stack (S→A→T→B)"],
  ["Q", "Toggle Same-Staff Chord Entry mode"],
  ["Shift+2..8", "Stack diatonic interval above top chord tone"],
  ["Shift+Backspace", "Remove top tone from active chord"],
  ["V / Shift+V", "Cycle active voice / Add voice (up to 4)"],
  ["Shift+S / U / Shift+U / Shift+T", "Staccato / Accent / Marcato / Tenuto"],
  ["H", "Toggle Fermata (note, chord, or rest)"],
  ["Shift+R / O / Shift+O", "Trill / Turn / Mordent"],
  ["/ / P / Shift+N", "Insert Acciaccatura / Appoggiatura / Toggle Grace Slash"],
  ["Y / Shift+Y", "Apply Triplet (3:2) / Remove Tuplet"],
  ["{ / }", "Toggle Repeat Start (|:) / Repeat End (:|)"],
  ["; / ' / Shift+L", "Cycle Volta (1./2.) / Cycle Barline (||, |]) / Clear Volta"],
  ["I / Shift+I", "Invert voicing up / down (Soprano locked)"],
  ["[ / ]", "Close / Open Drop-2 spread"],
  ["Shift+P", "Toggle Bass Pedal Lock"],
  ["K / J", "Staff Up / Down"],
  ["W / Shift+W", "Select Vertical Slice / Voice Phrase"],
  ["` / L", "Mini-DSL Strip / Lyric Strip"],
  ["\\", "Toggle Arrange ↔ Rehearse posture"],
  ["1–5 / Shift+1–5 / M / 0", "Rehearse: Spotlight / Hard Solo / Missing-One / All"],
  ["Space / Shift+Space", "Play / Pause / Play from start"],
  ["Cmd+K / ?", "Command Palette / Shortcut Legend"],
];

export class ShortcutModalView {
  public readonly root: HTMLElement;

  public constructor(dispatch: (action: EditorAction) => void) {
    this.root = document.createElement("div");
    this.root.className = "jiwa-modal-backdrop";
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", "Keyboard Shortcuts");

    const modal = document.createElement("div");
    modal.className = "jiwa-modal";

    const header = document.createElement("div");
    header.style.display = "flex";
    header.style.justifyContent = "space-between";
    header.style.marginBottom = "10px";
    const title = document.createElement("strong");
    title.textContent = "Collision-Free Keyboard Shortcuts";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jiwa-btn";
    closeBtn.textContent = "Esc";
    closeBtn.addEventListener("click", () => dispatch({ type: "ToggleShortcutModal" }));
    header.append(title, closeBtn);

    const grid = document.createElement("div");
    grid.style.display = "grid";
    grid.style.gridTemplateColumns = "1fr 1fr";
    grid.style.gap = "8px";
    for (const [k, desc] of SHORTCUTS) {
      const row = document.createElement("div");
      row.innerHTML = `<code>${k}</code> <span>${desc}</span>`;
      grid.appendChild(row);
    }

    modal.append(header, grid);
    this.root.appendChild(modal);
    this.root.addEventListener("click", (ev) => {
      if (ev.target === this.root) dispatch({ type: "ToggleShortcutModal" });
    });
  }

  public render(snap: EditorSnapshot): void {
    this.root.hidden = !snap.shortcutModalOpen;
  }
}
