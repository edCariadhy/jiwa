import type { UiInteractionPort } from "../domain/ports";

/**
 * Browser DOM focus & text-input guard implementing UiInteractionPort.
 */
export class DomFocusAdapter implements UiInteractionPort {
  public constructor(
    private readonly getCanvasEl: () => HTMLElement | null,
    private readonly confirmFn: (msg: string) => boolean = (msg) =>
      typeof window !== "undefined" ? window.confirm(msg) : true,
  ) {}

  public focusCanvas(): void {
    const el = this.getCanvasEl();
    if (el) {
      el.focus({ preventScroll: true });
    }
  }

  public isEditingTextInput(target: EventTarget | null): boolean {
    if (!target || typeof HTMLElement === "undefined") return false;
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return true;
    }
    return target.isContentEditable;
  }

  public confirmDiscardUnsaved(): boolean {
    return this.confirmFn(
      "You have unsaved changes. Discard them and open another .jiwa.json score?",
    );
  }
}
