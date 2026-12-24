import type { UiInteractionPort } from "../domain/ports";

export class DomFocusAdapter implements UiInteractionPort {
  private readonly canvasEl: HTMLElement;
  private readonly onConfirmDiscard: () => boolean;

  public constructor(canvasEl: HTMLElement, onConfirmDiscard?: () => boolean) {
    this.canvasEl = canvasEl;
    this.onConfirmDiscard = onConfirmDiscard ?? (() => window.confirm("Discard unsaved changes?"));
  }

  public focusCanvas(): void {
    this.canvasEl.focus({ preventScroll: true });
  }

  public isEditingTextInput(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
  }

  public confirmDiscardUnsaved(): boolean {
    return this.onConfirmDiscard();
  }

  public clearLocationHash(): void {
    if (typeof window !== "undefined" && window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }
}
