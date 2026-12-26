import type { UiInteractionPort } from "../domain/ports";

export interface CanvasKeyEventLike {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}

const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "number",
]);

const GLOBAL_CONTROL_SHORTCUT_KEYS = new Set(["Z", "Y", "K"]);

/**
 * Pure keyboard-isolation strategy distinguishing text-entry controls from native
 * sliders, selects, and buttons inside Canvas scope.
 */
export class NativeControlKeyGuard {
  public static isTextEntryDescriptor(
    tagName: string,
    inputType: string,
    isContentEditable: boolean,
  ): boolean {
    if (isContentEditable) return true;
    const tag = tagName.toUpperCase();
    if (tag === "TEXTAREA") return true;
    if (tag !== "INPUT") return false;
    return TEXT_INPUT_TYPES.has(inputType.trim().toLowerCase());
  }

  public static isTextEntryTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const inputType = target instanceof HTMLInputElement ? target.type : "";
    return NativeControlKeyGuard.isTextEntryDescriptor(
      target.tagName,
      inputType,
      target.isContentEditable,
    );
  }

  public static classifyCanvasTargetKey(
    tagName: string,
    inputType: string,
    ev: CanvasKeyEventLike,
  ): "forward" | "passthrough" {
    const tag = tagName.toUpperCase();
    const isRangeOrSelect =
      tag === "SELECT" || (tag === "INPUT" && inputType.trim().toLowerCase() === "range");

    if (isRangeOrSelect) {
      const isPlainSpace =
        (ev.key === " " || ev.code === "Space") && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
      if (isPlainSpace) return "forward";

      const isGlobalModShortcut =
        (ev.ctrlKey || ev.metaKey) &&
        !ev.altKey &&
        GLOBAL_CONTROL_SHORTCUT_KEYS.has(ev.key.toUpperCase());
      if (isGlobalModShortcut) return "forward";

      return "passthrough";
    }

    if (tag === "BUTTON") {
      const isPlainEnter = ev.key === "Enter" && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
      if (isPlainEnter) return "passthrough";
    }

    return "forward";
  }
}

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
    return NativeControlKeyGuard.isTextEntryTarget(target);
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
