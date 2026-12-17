import type { DomainError } from "../../contracts";
import type { UiInteractionPort } from "../domain/ports";

/**
 * Dismissible inline red banner pinned above the sheet for invalid .jiwa.json imports.
 */
export class ImportErrorBannerView {
  private readonly banner: HTMLDivElement;
  private readonly msgSpan: HTMLSpanElement;

  public constructor(
    private readonly root: HTMLElement,
    private readonly ui: UiInteractionPort,
    private readonly onDismiss: () => void,
  ) {
    this.banner = document.createElement("div");
    this.banner.className = "jiwa-error-banner";
    this.banner.hidden = true;
    this.banner.setAttribute("role", "alert");
    this.banner.setAttribute("data-testid", "import-error-banner");

    this.msgSpan = document.createElement("span");
    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "jiwa-btn";
    dismissBtn.textContent = "×";
    dismissBtn.setAttribute("aria-label", "Dismiss import error");
    dismissBtn.setAttribute("data-testid", "dismiss-import-error");
    dismissBtn.addEventListener("click", () => {
      this.onDismiss();
      this.ui.focusCanvas();
    });

    this.banner.append(this.msgSpan, dismissBtn);
    this.root.replaceChildren(this.banner);
  }

  public render(error: DomainError | null): void {
    if (!error) {
      this.banner.hidden = true;
      this.msgSpan.textContent = "";
      return;
    }
    this.banner.hidden = false;
    this.msgSpan.textContent = `Could not open .jiwa.json (${error.code}): ${error.message}`;
  }
}
