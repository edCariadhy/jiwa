import type { DirectorNoteDTO, RenderedScore } from "../../contracts";
import type { DirectorNoteEditorState, EditorAction, EditorPosture, EditorSnapshot } from "../domain/actions";
import { InlineEditorFocusFence } from "./inlineEditorFocusFence";

export interface DirectorNoteOverlayCallbacks {
  readonly dispatch: (action: EditorAction) => void;
}
export interface DirectorNoteBadgeItem {
  readonly noteId: string;
  readonly measureId: string;
  readonly measureNumber: number;
  readonly text: string;
  readonly active: boolean;
}
export interface DirectorNoteClusterProjection {
  readonly measureId: string;
  readonly measureNumber: number;
  readonly leftPct: number;
  readonly topPct: number;
  readonly items: readonly DirectorNoteBadgeItem[];
}

function parseViewBox(viewBox: string): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  const parts = viewBox.split(/\s+/).map(Number);
  const x = Number.isFinite(parts[0]) ? parts[0]! : 0;
  const y = Number.isFinite(parts[1]) ? parts[1]! : 0;
  const w = Number.isFinite(parts[2]) && parts[2]! > 0 ? parts[2]! : 1000;
  const h = Number.isFinite(parts[3]) && parts[3]! > 0 ? parts[3]! : 400;
  return { x, y, w, h };
}

/**
 * Pure zero-DOM geometry projection anchoring Director Note clusters to each measure's
 * top-right edge (contentEndX, mNumBBox.y ?? staffTop - 16) with deterministic signatures.
 */
export class DirectorNotePageProjection {
  public static projectPage(
    pageIndex: number,
    viewBox: string,
    rendered: RenderedScore,
    notes: readonly DirectorNoteDTO[],
    activeNoteId: string | null,
  ): readonly DirectorNoteClusterProjection[] {
    if (notes.length === 0) return Object.freeze([]);
    const vb = parseViewBox(viewBox);
    const byMeasure = new Map<string, DirectorNoteDTO[]>();
    for (const note of notes) {
      const bucket = byMeasure.get(note.measureId);
      if (bucket) bucket.push(note);
      else byMeasure.set(note.measureId, [note]);
    }
    const clusters: DirectorNoteClusterProjection[] = [];
    for (const [measureId, bucket] of byMeasure.entries()) {
      const hit = rendered.measures.get(measureId);
      if (!hit || hit.pageIndex !== pageIndex) continue;
      const rawLeft = ((hit.contentEndX - vb.x) / vb.w) * 100;
      const anchorY = hit.mNumBBox ? hit.mNumBBox.y : hit.staffTop - 16;
      const rawTop = ((anchorY - vb.y) / vb.h) * 100;
      clusters.push(
        Object.freeze({
          measureId,
          measureNumber: hit.measureNumber,
          leftPct: Math.min(99, Math.max(4, rawLeft)),
          topPct: Math.min(96, Math.max(0, rawTop)),
          items: Object.freeze(
            bucket.map((n) =>
              Object.freeze({
                noteId: n.noteId,
                measureId: n.measureId,
                measureNumber: hit.measureNumber,
                text: n.text,
                active: activeNoteId === n.noteId,
              }),
            ),
          ),
        }),
      );
    }
    return Object.freeze(clusters);
  }

  public static pageSignature(
    posture: EditorPosture,
    visible: boolean,
    clusters: readonly DirectorNoteClusterProjection[],
  ): string {
    if (!visible || clusters.length === 0) return `${posture}:${visible ? "1" : "0"}:`;
    return `${posture}:1:${JSON.stringify(clusters)}`;
  }
}

/** Pure zero-DOM Value Object projecting EditorSnapshot into Director Note overlay & editor state. */
export class DirectorNoteEditorViewModel {
  public readonly editor: DirectorNoteEditorState | null;
  public readonly editorOpen: boolean;
  public readonly badgesVisible: boolean;
  public readonly readOnlyBadges: boolean;
  public readonly readOnly: boolean;

  private constructor(snap: EditorSnapshot) {
    this.editor = snap.directorNoteEditor;
    this.readOnly = snap.rehearsal.readOnlyHashLock;
    this.editorOpen = snap.posture === "arrange" && snap.score !== null && snap.directorNoteEditor !== null;
    this.badgesVisible = snap.score !== null && (snap.posture === "arrange" || snap.directorNotesVisibleInRehearse);
    this.readOnlyBadges = snap.posture !== "arrange" || snap.rehearsal.readOnlyHashLock;
    Object.freeze(this);
  }

  public static fromSnapshot(snap: EditorSnapshot): DirectorNoteEditorViewModel {
    return new DirectorNoteEditorViewModel(snap);
  }

  public canDelete(): boolean {
    return this.editor !== null && this.editor.noteId !== null && !this.readOnly;
  }

  public headingText(): string {
    if (!this.editor) return "";
    return this.editor.noteId
      ? `Edit Director Note — Bar ${this.editor.measureNumber}`
      : `Director Note — Bar ${this.editor.measureNumber}`;
  }
}

interface EditorRefs {
  readonly openKey: number;
  readonly textarea: HTMLTextAreaElement;
  readonly errorEl: HTMLParagraphElement;
  readonly deleteBtn: HTMLButtonElement;
}

/**
 * Eager per-bar Director Notes overlay and Arrange-only editor.
 * Strictly uses .textContent (zero HTML-injection sinks), caches page signatures for 60fps
 * playhead ticks, and unmounts the neutral editorHost via replaceChildren() in Rehearse.
 */
export class DirectorNoteOverlayView {
  public readonly editorHost: HTMLDivElement;
  private readonly cb: DirectorNoteOverlayCallbacks;
  private readonly focusFence = new InlineEditorFocusFence();
  private readonly pageLayers = new Map<number, HTMLElement>();
  private readonly lastPageSigs = new Map<number, string>();
  private editorRefs: EditorRefs | null = null;

  public constructor(cb: DirectorNoteOverlayCallbacks) {
    this.cb = cb;
    this.editorHost = document.createElement("div");
    this.editorHost.className = "jiwa-director-note-editor-host";
  }

  public attachPage(pageIndex: number, pageEl: HTMLElement): HTMLElement {
    const layer = document.createElement("div");
    layer.className = "jiwa-director-note-layer";
    layer.dataset.pageIndex = String(pageIndex);
    pageEl.appendChild(layer);
    this.pageLayers.set(pageIndex, layer);
    return layer;
  }

  public clearAll(): void {
    for (const layer of this.pageLayers.values()) {
      layer.replaceChildren();
    }
    this.pageLayers.clear();
    this.lastPageSigs.clear();
    this.clearEditor();
  }

  public focusEditor(): void {
    this.focusFence.armFocus();
    if (!this.editorRefs) return;
    if (this.focusFence.consumeFocusGrant(this.editorRefs.openKey, true)) {
      this.editorRefs.textarea.focus({ preventScroll: true });
    }
  }

  public renderPage(pageIndex: number, snap: EditorSnapshot, rendered: RenderedScore): void {
    const layer = this.pageLayers.get(pageIndex);
    if (!layer) return;
    const vm = DirectorNoteEditorViewModel.fromSnapshot(snap);
    const page = rendered.pages[pageIndex];
    if (!vm.badgesVisible || !snap.score || !page) {
      if (this.lastPageSigs.has(pageIndex) || layer.childNodes.length > 0) {
        layer.replaceChildren();
        this.lastPageSigs.delete(pageIndex);
      }
      return;
    }

    const clusters = DirectorNotePageProjection.projectPage(
      pageIndex,
      page.viewBox,
      rendered,
      snap.score.directorNotes ?? [],
      vm.editor?.noteId ?? null,
    );
    const sig = DirectorNotePageProjection.pageSignature(snap.posture, vm.badgesVisible, clusters);
    if (this.lastPageSigs.get(pageIndex) === sig) return;

    layer.replaceChildren();
    for (const cluster of clusters) {
      layer.appendChild(this.buildCluster(cluster, vm.readOnlyBadges));
    }
    this.lastPageSigs.set(pageIndex, sig);
  }

  public render(snap: EditorSnapshot, rendered: RenderedScore | null): void {
    const vm = DirectorNoteEditorViewModel.fromSnapshot(snap);
    if (!vm.badgesVisible || !rendered) {
      for (const layer of this.pageLayers.values()) {
        if (layer.childNodes.length > 0) layer.replaceChildren();
      }
      this.lastPageSigs.clear();
    } else {
      for (const pageIndex of this.pageLayers.keys()) {
        this.renderPage(pageIndex, snap, rendered);
      }
    }

    if (!vm.editorOpen || !vm.editor) {
      this.clearEditor();
      return;
    }
    const editor = vm.editor;
    if (!this.focusFence.isMountedFor(editor.openKey) || !this.editorRefs) {
      this.mountEditor(vm, editor);
      this.focusFence.markMounted(editor.openKey);
    } else {
      this.editorRefs.errorEl.hidden = editor.error === null;
      this.editorRefs.errorEl.textContent = editor.error ?? "";
      this.editorRefs.deleteBtn.disabled = !vm.canDelete();
    }

    if (this.focusFence.consumeFocusGrant(editor.openKey, snap.focusScope === "InlineTokenEditor")) {
      this.editorRefs?.textarea.focus({ preventScroll: true });
    }
  }

  private clearEditor(): void {
    if (this.editorRefs !== null || this.editorHost.childNodes.length > 0) {
      this.editorHost.replaceChildren();
    }
    this.editorRefs = null;
    this.focusFence.reset();
  }

  private buildCluster(cluster: DirectorNoteClusterProjection, readOnly: boolean): HTMLDivElement {
    const wrapper = document.createElement("div");
    wrapper.className = "jiwa-director-note-cluster";
    wrapper.style.left = `${cluster.leftPct.toFixed(2)}%`;
    wrapper.style.top = `${cluster.topPct.toFixed(2)}%`;

    for (const item of cluster.items) {
      const label = `Bar ${item.measureNumber} director note: ${item.text}`;
      if (readOnly) {
        const span = document.createElement("span");
        span.className = "jiwa-director-note-badge jiwa-director-note-badge--readonly";
        span.setAttribute("role", "note");
        span.dataset.testid = "director-note-badge";
        span.dataset.measureId = item.measureId;
        span.dataset.noteId = item.noteId;
        span.setAttribute("aria-label", label);
        span.title = item.text;
        span.textContent = item.text;
        wrapper.appendChild(span);
        continue;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = item.active ? "jiwa-director-note-badge is-active" : "jiwa-director-note-badge";
      btn.dataset.testid = "director-note-badge";
      btn.dataset.measureId = item.measureId;
      btn.dataset.noteId = item.noteId;
      btn.setAttribute("aria-label", label);
      btn.setAttribute("aria-pressed", String(item.active));
      btn.title = item.text;
      btn.textContent = item.text;
      btn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.cb.dispatch({ type: "OpenDirectorNoteEditor", measureId: item.measureId, noteId: item.noteId });
      });
      wrapper.appendChild(btn);
    }
    return wrapper;
  }

  private mountEditor(vm: DirectorNoteEditorViewModel, editor: DirectorNoteEditorState): void {
    const dialog = document.createElement("aside");
    dialog.className = "jiwa-director-note-editor";
    dialog.dataset.testid = "director-note-editor";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-label", "Director Note Editor");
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
    closeBtn.setAttribute("aria-label", "Close Director Note Editor");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => this.cb.dispatch({ type: "CancelFocusScope" }));
    header.append(title, closeBtn);

    const form = document.createElement("form");
    form.className = "jiwa-inline-editor-form";

    const textarea = document.createElement("textarea");
    textarea.className = "jiwa-director-note-input";
    textarea.dataset.testid = "director-note-input";
    textarea.setAttribute("aria-label", `Director note for bar ${editor.measureNumber}`);
    textarea.rows = 3;
    textarea.maxLength = 400;
    textarea.placeholder = "Add a rehearsal cue for this bar...";
    textarea.value = editor.text;
    textarea.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) {
        ev.preventDefault();
        this.cb.dispatch({ type: "SaveDirectorNoteEditor", text: textarea.value });
      }
    });

    const errorEl = document.createElement("p");
    errorEl.className = "jiwa-inline-editor-error";
    errorEl.dataset.testid = "director-note-error";
    errorEl.setAttribute("role", "alert");
    errorEl.hidden = editor.error === null;
    errorEl.textContent = editor.error ?? "";

    const actions = document.createElement("div");
    actions.className = "jiwa-inline-editor-actions";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "jiwa-btn jiwa-btn--primary";
    saveBtn.dataset.testid = "director-note-save-btn";
    saveBtn.textContent = "Save Note";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "jiwa-btn jiwa-btn--danger";
    deleteBtn.dataset.testid = "director-note-delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.disabled = !vm.canDelete();
    deleteBtn.addEventListener("click", () => this.cb.dispatch({ type: "DeleteDirectorNoteEditor" }));
    actions.append(saveBtn, deleteBtn);

    if (editor.noteId !== null) {
      const addAnotherBtn = document.createElement("button");
      addAnotherBtn.type = "button";
      addAnotherBtn.className = "jiwa-btn";
      addAnotherBtn.dataset.testid = "director-note-add-another-btn";
      addAnotherBtn.textContent = "+ Add another";
      addAnotherBtn.addEventListener("click", () => {
        this.cb.dispatch({ type: "OpenDirectorNoteEditor", measureId: editor.measureId, forceNew: true });
      });
      actions.appendChild(addAnotherBtn);
    }

    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.cb.dispatch({ type: "SaveDirectorNoteEditor", text: textarea.value });
    });

    form.append(textarea, errorEl, actions);
    dialog.append(header, form);
    this.editorHost.replaceChildren(dialog);
    this.editorRefs = { openKey: editor.openKey, textarea, errorEl, deleteBtn };
  }
}
