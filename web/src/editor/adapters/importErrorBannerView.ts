import type { EditorAction, EditorSnapshot } from "../domain/actions";

export class ImportErrorBannerView {
  public readonly root: HTMLElement;
  private readonly textEl: HTMLSpanElement;

  public constructor(dispatch: (action: EditorAction) => void) {
    this.root = document.createElement("div");
    this.root.className = "jiwa-error-banner";
    this.root.dataset.testid = "import-error-banner";
    this.root.setAttribute("role", "alert");
    this.root.hidden = true;
    this.root.style.background = "#FEF2F2";
    this.root.style.borderBottom = "1px solid #DC2626";
    this.root.style.padding = "6px 12px";
    this.root.style.display = "flex";
    this.root.style.justifyContent = "space-between";
    this.root.style.alignItems = "center";

    this.textEl = document.createElement("span");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jiwa-btn";
    closeBtn.textContent = "Dismiss";
    closeBtn.addEventListener("click", () => dispatch({ type: "DismissError" }));

    this.root.append(this.textEl, closeBtn);
  }

  public render(snap: EditorSnapshot): void {
    const msgs: string[] = [];
    if (snap.errorBanner) msgs.push(snap.errorBanner);
    if (snap.warnings.length > 0) {
      msgs.push(`MusicXML warnings (${snap.warnings.length}): ${snap.warnings[0]?.message ?? ""}`);
    }
    this.root.hidden = msgs.length === 0;
    this.textEl.textContent = msgs.join(" | ");
  }
}
