import type { DirectionCategory, DirectionPlacement } from "../../contracts";
import type { DirectionEditorState, EditorAction, EditorSnapshot } from "../domain/actions";
import { InlineEditorFocusFence } from "./inlineEditorFocusFence";
import type { FocusableView } from "./lazyStudioPanels";

export interface DirectionEditorPopoverCallbacks {
  readonly dispatch: (action: EditorAction) => void;
}

export interface DirectionCategoryOption {
  readonly value: DirectionCategory;
  readonly label: string;
}

const CATEGORY_OPTIONS: readonly DirectionCategoryOption[] = Object.freeze([
  Object.freeze({ value: "technique", label: "Technique" }),
  Object.freeze({ value: "expression", label: "Expression" }),
  Object.freeze({ value: "tempo", label: "Tempo" }),
  Object.freeze({ value: "rehearsal", label: "Rehearsal" }),
]);

/** Pure zero-DOM Value Object projecting EditorSnapshot into Direction Editor dialog state. */
export class DirectionEditorViewModel {
  public readonly visible: boolean;
  public readonly editor: DirectionEditorState | null;
  public readonly readOnly: boolean;

  private constructor(snap: EditorSnapshot) {
    this.editor = snap.directionEditor;
    this.readOnly = snap.rehearsal.readOnlyHashLock;
    this.visible = snap.posture === "arrange" && snap.score !== null && snap.directionEditor !== null;
    Object.freeze(this);
  }

  public static fromSnapshot(snap: EditorSnapshot): DirectionEditorViewModel {
    return new DirectionEditorViewModel(snap);
  }

  public isEditMode(): boolean {
    return this.editor !== null && this.editor.spanId !== null;
  }

  public canDelete(): boolean {
    return this.editor !== null && this.editor.spanId !== null && !this.readOnly;
  }

  public headingText(): string {
    return this.isEditMode() ? "Edit Direction" : "Add Direction";
  }

  public categoryOptions(): readonly DirectionCategoryOption[] {
    return CATEGORY_OPTIONS;
  }
}

interface PopoverRefs {
  readonly openKey: number;
  readonly categorySelect: HTMLSelectElement;
  readonly placementSelect: HTMLSelectElement;
  readonly textInput: HTMLInputElement;
  readonly errorEl: HTMLParagraphElement;
  readonly deleteBtn: HTMLButtonElement;
}

/**
 * Lazy Arrange-only inline direction editor popover with neutral empty host,
 * strict replaceChildren() teardown, InlineEditorFocusFence, and zero HTML-injection sinks.
 */
export class DirectionEditorPopoverView implements FocusableView {
  public readonly root: HTMLDivElement;
  private readonly cb: DirectionEditorPopoverCallbacks;
  private readonly focusFence = new InlineEditorFocusFence();
  private refs: PopoverRefs | null = null;

  public constructor(cb: DirectionEditorPopoverCallbacks) {
    this.cb = cb;
    this.root = document.createElement("div");
    this.root.className = "jiwa-direction-editor-host";
  }

  public focus(): void {
    this.focusFence.armFocus();
    if (!this.refs) return;
    if (this.focusFence.consumeFocusGrant(this.refs.openKey, true)) {
      this.refs.textInput.focus({ preventScroll: true });
    }
  }

  public render(snap: EditorSnapshot): void {
    const vm = DirectionEditorViewModel.fromSnapshot(snap);
    if (!vm.visible || !vm.editor) {
      this.clear();
      return;
    }

    const editor = vm.editor;
    if (!this.focusFence.isMountedFor(editor.openKey) || !this.refs) {
      this.mountDialog(vm, editor);
      this.focusFence.markMounted(editor.openKey);
    } else {
      this.syncRefs(vm, editor);
    }

    if (this.focusFence.consumeFocusGrant(editor.openKey, snap.focusScope === "InlineTokenEditor")) {
      this.refs?.textInput.focus({ preventScroll: true });
    }
  }

  private clear(): void {
    if (this.refs !== null || this.root.childNodes.length > 0) {
      this.root.replaceChildren();
    }
    this.refs = null;
    this.focusFence.reset();
  }

  private mountDialog(vm: DirectionEditorViewModel, editor: DirectionEditorState): void {
    const dialog = document.createElement("aside");
    dialog.className = "jiwa-direction-editor-popover";
    dialog.dataset.testid = "direction-editor-popover";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-label", "Direction Editor");
    dialog.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      this.cb.dispatch({ type: "CancelFocusScope" });
    });

    const header = document.createElement("div");
    header.className = "jiwa-inline-editor-header";
    const title = document.createElement("span");
    title.className = "jiwa-inline-editor-title";
    title.textContent = vm.headingText();
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jiwa-btn jiwa-inline-editor-close";
    closeBtn.setAttribute("aria-label", "Close Direction Editor");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => this.cb.dispatch({ type: "CancelFocusScope" }));
    header.append(title, closeBtn);

    const form = document.createElement("form");
    form.className = "jiwa-inline-editor-form";

    const row = document.createElement("div");
    row.className = "jiwa-inline-editor-row";
    const categorySelect = this.buildSelect("direction-category-select", "Direction category",
      vm.categoryOptions().map((opt) => ({ value: opt.value, label: opt.label })),
      editor.category,
    );
    const placementSelect = this.buildSelect("direction-placement-select", "Direction placement",
      [{ value: "above", label: "Above" }, { value: "below", label: "Below" }],
      editor.placement,
    );
    row.append(categorySelect, placementSelect);

    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.className = "jiwa-inline-editor-input";
    textInput.dataset.testid = "direction-text-input";
    textInput.setAttribute("aria-label", "Direction text");
    textInput.maxLength = 240;
    textInput.placeholder = "e.g. dolce, pizz., rit., A";
    textInput.value = editor.text;

    const errorEl = document.createElement("p");
    errorEl.className = "jiwa-inline-editor-error";
    errorEl.dataset.testid = "direction-editor-error";
    errorEl.setAttribute("role", "alert");
    errorEl.hidden = editor.error === null;
    errorEl.textContent = editor.error ?? "";

    const actions = document.createElement("div");
    actions.className = "jiwa-inline-editor-actions";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "jiwa-btn jiwa-btn--primary";
    saveBtn.dataset.testid = "direction-save-btn";
    saveBtn.textContent = "Save";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "jiwa-btn jiwa-btn--danger";
    deleteBtn.dataset.testid = "direction-delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.disabled = !vm.canDelete();
    deleteBtn.addEventListener("click", () => this.cb.dispatch({ type: "DeleteDirectionEditor" }));
    actions.append(saveBtn, deleteBtn);

    if (vm.isEditMode()) {
      const addAnotherBtn = document.createElement("button");
      addAnotherBtn.type = "button";
      addAnotherBtn.className = "jiwa-btn";
      addAnotherBtn.dataset.testid = "direction-add-another-btn";
      addAnotherBtn.textContent = "+ Add another";
      addAnotherBtn.addEventListener("click", () => this.cb.dispatch({ type: "OpenDirectionEditor", forceNew: true }));
      actions.appendChild(addAnotherBtn);
    }

    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.cb.dispatch({
        type: "SaveDirectionEditor",
        category: categorySelect.value as DirectionCategory,
        text: textInput.value,
        placement: placementSelect.value as DirectionPlacement,
      });
    });

    form.append(row, textInput, errorEl, actions);
    dialog.append(header, form);
    this.root.replaceChildren(dialog);
    this.refs = { openKey: editor.openKey, categorySelect, placementSelect, textInput, errorEl, deleteBtn };
  }

  private syncRefs(vm: DirectionEditorViewModel, editor: DirectionEditorState): void {
    if (!this.refs) return;
    this.refs.errorEl.hidden = editor.error === null;
    this.refs.errorEl.textContent = editor.error ?? "";
    this.refs.deleteBtn.disabled = !vm.canDelete();
  }

  private buildSelect(
    testId: string,
    ariaLabel: string,
    options: readonly { readonly value: string; readonly label: string }[],
    selectedValue: string,
  ): HTMLSelectElement {
    const select = document.createElement("select");
    select.className = "jiwa-inline-editor-select";
    select.dataset.testid = testId;
    select.setAttribute("aria-label", ariaLabel);
    for (const opt of options) {
      const option = document.createElement("option");
      option.value = opt.value;
      option.textContent = opt.label;
      select.appendChild(option);
    }
    select.value = selectedValue;
    return select;
  }
}
