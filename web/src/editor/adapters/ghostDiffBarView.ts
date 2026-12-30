import type { EditorAction, EditorSnapshot } from "../domain/actions";

export interface GhostDiffBarCallbacks {
  readonly dispatch: (action: EditorAction) => void;
}

/** Immutable presentation Value Object for the floating Ghost-Diff review bar. */
export class GhostDiffBarViewModel {
  private readonly visible: boolean;
  private readonly chips: readonly string[];
  private readonly undoHint: string | null;
  private readonly auditionLabel: string;
  private readonly auditionIsProposed: boolean;

  private constructor(snap: EditorSnapshot) {
    const diff = snap.posture === "arrange" ? snap.ghostDiff : null;
    this.visible = diff !== null;
    if (!diff) {
      this.chips = Object.freeze([]);
      this.undoHint = null;
      this.auditionLabel = "Audition: Original";
      this.auditionIsProposed = false;
      Object.freeze(this);
      return;
    }

    const s = diff.summary;
    const nextChips: string[] = [];
    if (s.addedCount > 0) nextChips.push(`+${s.addedCount} added`);
    if (s.modifiedCount > 0) nextChips.push(`~${s.modifiedCount} modified`);
    if (s.removedCount > 0) nextChips.push(`-${s.removedCount} removed`);
    if (s.appendedMeasureCount > 0) nextChips.push(`+${s.appendedMeasureCount} bars`);
    if (s.removedMeasureIds.length > 0) nextChips.push(`-${s.removedMeasureIds.length} bars`);
    for (const partName of s.addedPartNames) {
      nextChips.push(`+${partName}`);
    }
    if (s.tempoChange) {
      nextChips.push(`Tempo ${s.tempoChange.fromBpm} → ${s.tempoChange.toBpm} BPM`);
    }
    if (s.metadataChanged) nextChips.push("Header updated");
    if (nextChips.length === 0) nextChips.push("No note changes");

    this.chips = Object.freeze(nextChips);
    this.undoHint = diff.replacesUndoHistoryHint
      ? "Full-score replacement resets earlier undo history; 1-step Undo reverts this proposal."
      : null;
    this.auditionIsProposed = diff.auditionTrack === "proposed";
    this.auditionLabel = this.auditionIsProposed ? "Audition: Proposed" : "Audition: Original";
    Object.freeze(this);
  }

  public static fromSnapshot(snap: EditorSnapshot): GhostDiffBarViewModel {
    return new GhostDiffBarViewModel(snap);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public summaryChips(): readonly string[] {
    return this.chips;
  }

  public undoNotice(): string | null {
    return this.undoHint;
  }

  public auditionButtonLabel(): string {
    return this.auditionLabel;
  }

  public auditionPressed(): boolean {
    return this.auditionIsProposed;
  }
}

/**
 * Pointer-enabled HTML floating bar (z-index: 36) for Ghost-Diff summary,
 * A/B audio audition toggle, atomic Accept, and Cancel.
 * Calls replaceChildren() on hide / Rehearse to maintain strict 0-node airgap.
 */
export class GhostDiffBarView {
  public readonly root: HTMLElement;
  private readonly cb: GhostDiffBarCallbacks;
  private lastRenderSig: string | null = null;

  public constructor(cb: GhostDiffBarCallbacks) {
    this.cb = cb;
    this.root = document.createElement("aside");
    this.root.className = "jiwa-ghost-diff-bar";
    this.root.dataset.testid = "ghost-diff-bar";
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "Ghost Note Diff Preview");
    this.root.hidden = true;
  }

  public render(snap: EditorSnapshot): void {
    const vm = GhostDiffBarViewModel.fromSnapshot(snap);
    if (!vm.isVisible()) {
      if (this.lastRenderSig !== null || !this.root.hidden || this.root.childNodes.length > 0) {
        this.root.hidden = true;
        this.root.replaceChildren();
        this.lastRenderSig = null;
      }
      return;
    }

    const sig = JSON.stringify([vm.summaryChips(), vm.undoNotice(), vm.auditionButtonLabel(), vm.auditionPressed()]);
    if (sig === this.lastRenderSig && !this.root.hidden) {
      return;
    }

    this.root.hidden = false;
    const chipRow = document.createElement("div");
    chipRow.className = "jiwa-ghost-diff-chips";
    for (const label of vm.summaryChips()) {
      const chip = document.createElement("span");
      chip.className = "jiwa-ghost-diff-chip";
      chip.textContent = label;
      chipRow.appendChild(chip);
    }

    const actions = document.createElement("div");
    actions.className = "jiwa-ghost-diff-actions";

    const auditionBtn = document.createElement("button");
    auditionBtn.type = "button";
    auditionBtn.className = "jiwa-btn";
    auditionBtn.dataset.testid = "ghost-diff-audition-btn";
    auditionBtn.textContent = vm.auditionButtonLabel();
    auditionBtn.setAttribute("aria-pressed", String(vm.auditionPressed()));
    auditionBtn.classList.toggle("is-active", vm.auditionPressed());
    auditionBtn.addEventListener("click", () => this.cb.dispatch({ type: "ToggleGhostAudition" }));

    const acceptBtn = document.createElement("button");
    acceptBtn.type = "button";
    acceptBtn.className = "jiwa-btn jiwa-btn--primary";
    acceptBtn.dataset.testid = "ghost-diff-accept-btn";
    acceptBtn.textContent = "Accept";
    acceptBtn.addEventListener("click", () => this.cb.dispatch({ type: "AcceptGhostDiff" }));

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "jiwa-btn";
    cancelBtn.dataset.testid = "ghost-diff-cancel-btn";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => this.cb.dispatch({ type: "CancelGhostDiff" }));

    actions.append(auditionBtn, acceptBtn, cancelBtn);

    const children: HTMLElement[] = [chipRow];
    const hint = vm.undoNotice();
    if (hint) {
      const hintEl = document.createElement("p");
      hintEl.className = "jiwa-ghost-diff-undo-hint";
      hintEl.dataset.testid = "ghost-diff-undo-hint";
      hintEl.textContent = hint;
      children.push(hintEl);
    }
    children.push(actions);

    this.root.replaceChildren(...children);
    this.lastRenderSig = sig;
  }
}
