import type { MixState, PlaybackPlan, StemExportRequest } from "../../contracts";
import type { EditorAction, EditorSnapshot, RecordedShareLink } from "../domain/actions";
import {
  type PartShareSlugEntry,
  type RehearsalState,
  resolvePartShareSlugs,
} from "../domain/rehearsalState";

function sanitizeStemSlug(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Immutable zero-DOM Value Object encapsulating deterministic WAV stem export metadata,
 * explicit mix-mode overrides (full vs hard-solo with empty mutes), and stage projection.
 */
export class StemExportTarget {
  public readonly kind: "full" | "part";
  public readonly partId: string | null;
  public readonly scoreSlug: string;
  public readonly partSlug: string;

  private constructor(params: {
    readonly kind: "full" | "part";
    readonly partId: string | null;
    readonly scoreSlug: string;
    readonly partSlug: string;
  }) {
    this.kind = params.kind;
    this.partId = params.partId;
    this.scoreSlug = params.scoreSlug;
    this.partSlug = params.partSlug;
  }

  public static full(scoreTitle: string): StemExportTarget {
    return new StemExportTarget({
      kind: "full",
      partId: null,
      scoreSlug: sanitizeStemSlug(scoreTitle, "score"),
      partSlug: "full",
    });
  }

  public static part(scoreTitle: string, partId: string, partSlug: string): StemExportTarget {
    return new StemExportTarget({
      kind: "part",
      partId,
      scoreSlug: sanitizeStemSlug(scoreTitle, "score"),
      partSlug: sanitizeStemSlug(partSlug, "part"),
    });
  }

  public busyKey(): string {
    return this.kind === "full" ? "full" : `part:${this.partId}`;
  }

  public filename(): string {
    return `${this.scoreSlug}-${this.partSlug}.wav`;
  }

  public mixState(): MixState {
    if (this.kind === "full") {
      return { mode: "full", focusedPartId: null, mutedPartIds: [] };
    }
    return { mode: "hard-solo", focusedPartId: this.partId, mutedPartIds: [] };
  }

  public toExportRequest(plan: PlaybackPlan, rehearsal: RehearsalState): StemExportRequest {
    return {
      plan,
      mix: this.mixState(),
      loopBracket: rehearsal.loopBracket,
      tempo: rehearsal.tempoTrainer,
      stagePositions: Object.fromEntries(rehearsal.stagePositions.entries()),
    };
  }

  public downloadedStatus(): string {
    return `Downloaded ${this.filename()}`;
  }
}

export interface ShareSheetStemExportSlot {
  readonly enabled: boolean;
  readonly busyTarget: string | null;
  readonly statusText: string;
  readonly onExportFull: () => void;
  readonly onExportPart: (partId: string, slug: string) => void;
}

export interface ShareSheetCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly stemExportSlot?: ShareSheetStemExportSlot | null;
  readonly getStemExportSlot?: () => ShareSheetStemExportSlot | null;
}

/**
 * Pure presentation Value Object projecting EditorSnapshot and optional Epic 4 stem export slot.
 * Zero DOM dependencies.
 */
export class ShareSheetViewModel {
  public readonly visible: boolean;
  public readonly partSlugs: readonly PartShareSlugEntry[];
  public readonly lastLink: RecordedShareLink | null;
  public readonly audioSlot: ShareSheetStemExportSlot | null;

  private constructor(params: {
    readonly visible: boolean;
    readonly partSlugs: readonly PartShareSlugEntry[];
    readonly lastLink: RecordedShareLink | null;
    readonly audioSlot: ShareSheetStemExportSlot | null;
  }) {
    this.visible = params.visible;
    this.partSlugs = params.partSlugs;
    this.lastLink = params.lastLink;
    this.audioSlot = params.audioSlot;
  }

  public static fromSnapshot(
    snap: EditorSnapshot,
    audioSlot?: ShareSheetStemExportSlot | null,
  ): ShareSheetViewModel {
    const score = snap.score;
    return new ShareSheetViewModel({
      visible: snap.activePopover === "share-sheet" && score !== null,
      partSlugs: score ? resolvePartShareSlugs(score) : [],
      lastLink: snap.lastShareLink,
      audioSlot: audioSlot ?? null,
    });
  }

  public partSignature(): string {
    return this.partSlugs.map((e) => `${e.partId}:${e.slug}:${e.label}`).join("|");
  }

  public isAudioSlotVisible(): boolean {
    return this.audioSlot !== null && this.audioSlot.enabled;
  }

  public isAudioBusy(): boolean {
    return this.audioSlot !== null && this.audioSlot.busyTarget !== null;
  }

  public ariaBusyValue(): "true" | "false" {
    return this.isAudioBusy() ? "true" : "false";
  }
}

/**
 * Modeless Choral Share Sheet mounted directly inside .jiwa-app (never inside .jiwa-header).
 * Provides Full Mix + collision-free per-part links, synchronous last-link readout, and a hidden Epic 4 audio slot.
 */
export class ShareSheetView {
  public readonly root: HTMLElement;
  private readonly cb: ShareSheetCallbacks;
  private readonly partsGrid: HTMLDivElement;
  private readonly lastLinkEl: HTMLDivElement;
  private readonly audioSlotEl: HTMLDivElement;
  private readonly partButtons = new Map<string, HTMLButtonElement>();
  private audioFullBtn: HTMLButtonElement | null = null;
  private audioPartButtons = new Map<string, HTMLButtonElement>();
  private audioStatusEl: HTMLParagraphElement | null = null;
  private activeAudioSlot: ShareSheetStemExportSlot | null = null;
  private lastPartSig = "";
  private lastAudioPartSig = "";
  private lastAudioVisible = false;

  public constructor(cb: ShareSheetCallbacks) {
    this.cb = cb;
    this.root = document.createElement("aside");
    this.root.id = "jiwa-share-sheet";
    this.root.className = "jiwa-share-sheet";
    this.root.dataset.testid = "share-sheet";
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "Share Rehearsal Links");
    this.root.tabIndex = -1;
    this.root.hidden = true;
    this.root.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      this.cb.dispatch({ type: "CloseActivePopover" });
    });

    const header = document.createElement("div");
    header.className = "jiwa-share-header";

    const title = document.createElement("h2");
    title.className = "jiwa-share-title";
    title.textContent = "Share Rehearsal Links";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jiwa-btn jiwa-popover-tap";
    closeBtn.dataset.testid = "share-close-btn";
    closeBtn.setAttribute("aria-label", "Close Share Sheet");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      this.cb.dispatch({ type: "CloseActivePopover" });
    });
    header.append(title, closeBtn);

    const fullBtn = document.createElement("button");
    fullBtn.type = "button";
    fullBtn.className = "jiwa-btn jiwa-share-full-btn";
    fullBtn.dataset.testid = "share-copy-full";
    fullBtn.textContent = "Copy Full Mix Link";
    fullBtn.addEventListener("click", () => {
      this.cb.dispatch({ type: "ShareRehearsalLink", focusPartId: null, label: "Full Mix link" });
    });

    this.partsGrid = document.createElement("div");
    this.partsGrid.className = "jiwa-share-parts";

    this.lastLinkEl = document.createElement("div");
    this.lastLinkEl.className = "jiwa-share-last-link";
    this.lastLinkEl.dataset.testid = "share-last-link";
    this.lastLinkEl.setAttribute("role", "status");
    this.lastLinkEl.setAttribute("aria-live", "polite");
    this.lastLinkEl.hidden = true;

    this.audioSlotEl = document.createElement("div");
    this.audioSlotEl.className = "jiwa-share-audio-slot";
    this.audioSlotEl.dataset.testid = "share-audio-slot";
    this.audioSlotEl.hidden = true;

    this.root.append(header, fullBtn, this.partsGrid, this.lastLinkEl, this.audioSlotEl);
  }

  public render(snap: EditorSnapshot): void {
    this.activeAudioSlot = this.cb.getStemExportSlot
      ? this.cb.getStemExportSlot()
      : (this.cb.stemExportSlot ?? null);
    const vm = ShareSheetViewModel.fromSnapshot(snap, this.activeAudioSlot);
    this.root.hidden = !vm.visible;
    if (!vm.visible) return;

    const sig = vm.partSignature();
    if (sig !== this.lastPartSig) {
      this.rebuildPartButtons(vm.partSlugs);
      this.lastPartSig = sig;
    }

    if (vm.lastLink) {
      this.lastLinkEl.hidden = false;
      this.lastLinkEl.dataset.url = vm.lastLink.url;
      this.lastLinkEl.title = vm.lastLink.url;
      this.lastLinkEl.textContent = vm.lastLink.url;
    } else {
      this.lastLinkEl.hidden = true;
      delete this.lastLinkEl.dataset.url;
      this.lastLinkEl.title = "";
      this.lastLinkEl.textContent = "";
    }

    this.renderAudioSlot(vm, sig);
  }

  private rebuildPartButtons(entries: readonly PartShareSlugEntry[]): void {
    this.partButtons.clear();
    const nodes: HTMLButtonElement[] = [];
    for (const entry of entries) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jiwa-btn jiwa-share-part-btn";
      btn.dataset.testid = `share-copy-part-${entry.slug}`;
      btn.dataset.partId = entry.partId;
      btn.textContent = entry.label;
      btn.addEventListener("click", () => {
        this.cb.dispatch({
          type: "ShareRehearsalLink",
          focusPartId: entry.partId,
          label: `${entry.label} link`,
        });
      });
      this.partButtons.set(entry.partId, btn);
      nodes.push(btn);
    }
    this.partsGrid.replaceChildren(...nodes);
  }

  private renderAudioSlot(vm: ShareSheetViewModel, sig: string): void {
    const visible = vm.isAudioSlotVisible();
    this.audioSlotEl.hidden = !visible;
    if (!visible || !vm.audioSlot) {
      this.audioSlotEl.removeAttribute("aria-busy");
      if (this.lastAudioVisible || this.audioSlotEl.childNodes.length > 0) {
        this.audioSlotEl.replaceChildren();
        this.audioFullBtn = null;
        this.audioPartButtons.clear();
        this.audioStatusEl = null;
        this.lastAudioPartSig = "";
        this.lastAudioVisible = false;
      }
      return;
    }

    if (!this.lastAudioVisible || sig !== this.lastAudioPartSig) {
      this.rebuildAudioSlot(vm.partSlugs);
      this.lastAudioPartSig = sig;
      this.lastAudioVisible = true;
    }

    const busy = vm.isAudioBusy();
    this.audioSlotEl.setAttribute("aria-busy", vm.ariaBusyValue());
    if (this.audioFullBtn) this.audioFullBtn.disabled = busy;
    for (const btn of this.audioPartButtons.values()) {
      btn.disabled = busy;
    }
    if (this.audioStatusEl) {
      this.audioStatusEl.textContent = vm.audioSlot.statusText;
      this.audioStatusEl.hidden = vm.audioSlot.statusText.length === 0;
    }
  }

  private rebuildAudioSlot(entries: readonly PartShareSlugEntry[]): void {
    const title = document.createElement("h3");
    title.className = "jiwa-share-audio-title";
    title.textContent = "Offline Audio Stems (.wav)";

    const fullBtn = document.createElement("button");
    fullBtn.type = "button";
    fullBtn.className = "jiwa-btn jiwa-share-full-btn";
    fullBtn.dataset.testid = "export-stem-full";
    fullBtn.textContent = "Download Full Mix (.wav)";
    fullBtn.addEventListener("click", () => {
      this.activeAudioSlot?.onExportFull();
    });
    this.audioFullBtn = fullBtn;

    const grid = document.createElement("div");
    grid.className = "jiwa-share-audio-parts";
    this.audioPartButtons.clear();
    for (const entry of entries) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jiwa-btn jiwa-share-part-btn";
      btn.dataset.testid = `export-stem-part-${entry.slug}`;
      btn.dataset.partId = entry.partId;
      btn.textContent = entry.label;
      btn.addEventListener("click", () => {
        this.activeAudioSlot?.onExportPart(entry.partId, entry.slug);
      });
      this.audioPartButtons.set(entry.partId, btn);
      grid.appendChild(btn);
    }

    const status = document.createElement("p");
    status.className = "jiwa-share-audio-status";
    status.dataset.testid = "stem-export-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    this.audioStatusEl = status;

    this.audioSlotEl.replaceChildren(title, fullBtn, grid, status);
  }
}
