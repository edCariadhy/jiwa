import type { EditorAction, EditorSnapshot } from "../domain/actions";

export class ImportWarningBannerView {
  public readonly root: HTMLElement;
  private readonly textEl: HTMLSpanElement;

  public constructor(dispatch: (action: EditorAction) => void) {
    this.root = document.createElement("div");
    this.root.className = "jiwa-warning-banner";
    this.root.dataset.testid = "import-warning-banner";
    this.root.setAttribute("role", "status");
    this.root.setAttribute("aria-live", "polite");
    this.root.hidden = true;
    this.root.style.background = "var(--lint-amber-bg)";
    this.root.style.borderBottom = "1px solid var(--lint-amber)";
    this.root.style.color = "var(--text-primary)";
    this.root.style.padding = "6px 12px";
    this.root.style.display = "flex";
    this.root.style.justifyContent = "space-between";
    this.root.style.alignItems = "center";

    this.textEl = document.createElement("span");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jiwa-btn";
    closeBtn.dataset.testid = "dismiss-warnings-btn";
    closeBtn.textContent = "Dismiss";
    closeBtn.addEventListener("click", () => dispatch({ type: "DismissWarnings" }));

    this.root.append(this.textEl, closeBtn);
  }

  public render(snap: EditorSnapshot): void {
    const count = snap.warnings.length;
    this.root.hidden = count === 0;
    if (count === 0) {
      this.textEl.textContent = "";
      return;
    }
    const firstMessage = snap.warnings[0]?.message ?? "";
    this.textEl.textContent = `Imported with ${count} MusicXML warning(s): ${firstMessage}`;
  }
}
