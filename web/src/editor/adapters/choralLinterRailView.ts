import type { EditorSnapshot } from "../domain/actions";

/**
 * Non-blocking Choral Linter rail in Arrange posture; renders 0 visible nodes in Rehearse (AC-12).
 */
export class ChoralLinterRailView {
  public readonly root: HTMLElement;

  public constructor() {
    this.root = document.createElement("aside");
    this.root.className = "jiwa-linter-rail";
    this.root.setAttribute("aria-label", "Choral Linter");
    this.root.hidden = true;
  }

  public render(snap: EditorSnapshot): void {
    if (snap.posture !== "arrange" || !snap.score) {
      this.root.hidden = true;
      this.root.replaceChildren();
      return;
    }
    this.root.hidden = false;
    this.root.replaceChildren();

    const heading = document.createElement("div");
    heading.style.fontWeight = "600";
    heading.style.marginBottom = "8px";
    heading.textContent =
      snap.diagnostics.length === 0
        ? "Choral Linter (0 issues)"
        : `Choral Linter (${snap.diagnostics.length})`;
    this.root.appendChild(heading);

    for (const diag of snap.diagnostics) {
      const item = document.createElement("div");
      item.className = "jiwa-linter-item";
      item.dataset.lintCode = diag.code;
      item.textContent = `${diag.code}: ${diag.message}`;
      this.root.appendChild(item);
    }
  }
}
