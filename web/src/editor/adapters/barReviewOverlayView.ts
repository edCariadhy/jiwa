import type { BarReviewItem, BarReviewMap, BarReviewSeverity, RenderedScore } from "../../contracts";
import type { EditorSnapshot } from "../domain/actions";
import { BarReviewPolicy } from "../domain/barReviewPolicy";

export interface BarReviewOverlayCallbacks {
  readonly onSelectMeasure: (measureId: string) => void;
  readonly onClosePopover: () => void;
}

export interface BarReviewBadgeProjection {
  readonly measureId: string;
  readonly measureNumber: number;
  readonly severity: BarReviewSeverity;
  readonly count: number;
  readonly leftPct: number;
  readonly topPct: number;
  readonly active: boolean;
}

const SEVERITY_RANK: Readonly<Record<BarReviewSeverity, number>> = {
  info: 1,
  warning: 2,
  error: 3,
};

function parseViewBox(viewBox: string): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  const parts = viewBox.split(/\s+/).map(Number);
  const x = Number.isFinite(parts[0]) ? parts[0]! : 0;
  const y = Number.isFinite(parts[1]) ? parts[1]! : 0;
  const w = Number.isFinite(parts[2]) && parts[2]! > 0 ? parts[2]! : 1000;
  const h = Number.isFinite(parts[3]) && parts[3]! > 0 ? parts[3]! : 400;
  return { x, y, w, h };
}

function highestSeverity(items: readonly BarReviewItem[]): BarReviewSeverity {
  let best: BarReviewSeverity = "info";
  for (const item of items) {
    if (SEVERITY_RANK[item.severity] > SEVERITY_RANK[best]) {
      best = item.severity;
    }
  }
  return best;
}

/** Pure geometry projection mapping BarReviewMap entries onto responsive page percentage coords. */
export class BarReviewPageProjection {
  public static projectPage(
    pageIndex: number,
    viewBox: string,
    rendered: RenderedScore,
    reviews: BarReviewMap,
    activeMeasureId: string | null,
  ): readonly BarReviewBadgeProjection[] {
    const vb = parseViewBox(viewBox);
    const out: BarReviewBadgeProjection[] = [];

    for (const [measureId, items] of Object.entries(reviews)) {
      if (!items || items.length === 0) continue;
      const hit = rendered.measures.get(measureId);
      if (!hit || hit.pageIndex !== pageIndex) continue;
      const rawLeft = ((hit.bbox.x - vb.x) / vb.w) * 100;
      const rawTop = (((hit.mNumBBox ? hit.mNumBBox.y : hit.staffTop - 16) - vb.y) / vb.h) * 100;
      out.push(
        Object.freeze({
          measureId,
          measureNumber: hit.measureNumber,
          severity: highestSeverity(items),
          count: items.length,
          leftPct: Math.min(96, Math.max(0, rawLeft)),
          topPct: Math.min(96, Math.max(0, rawTop)),
          active: activeMeasureId === measureId,
        }),
      );
    }

    return Object.freeze(out);
  }
}

/**
 * Read-only HTML overlay rendering per-measure bar-review badges (z-index: 15) and
 * sanitized popover (z-index: 37). Strictly uses textContent (zero innerHTML) and
 * clears all DOM nodes in Rehearse posture or when score is null.
 */
export class BarReviewOverlayView {
  public readonly popoverRoot: HTMLElement;
  private readonly cb: BarReviewOverlayCallbacks;
  private readonly pageLayers = new Map<number, HTMLElement>();
  private readonly lastPageSigs = new Map<number, string>();
  private lastPopoverSig: string | null = null;

  public constructor(cb: BarReviewOverlayCallbacks) {
    this.cb = cb;
    this.popoverRoot = document.createElement("aside");
    this.popoverRoot.className = "jiwa-bar-review-popover";
    this.popoverRoot.dataset.testid = "bar-review-popover";
    this.popoverRoot.setAttribute("role", "dialog");
    this.popoverRoot.setAttribute("aria-label", "Bar Review");
    this.popoverRoot.hidden = true;
  }

  public attachPage(pageIndex: number, pageEl: HTMLElement): HTMLElement {
    const layer = document.createElement("div");
    layer.className = "jiwa-bar-review-layer";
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
    this.hidePopover();
  }

  public renderPage(pageIndex: number, snap: EditorSnapshot, rendered: RenderedScore): void {
    const layer = this.pageLayers.get(pageIndex);
    if (!layer) return;
    if (snap.posture !== "arrange" || snap.score === null) {
      if (this.lastPageSigs.has(pageIndex) || layer.childNodes.length > 0) {
        layer.replaceChildren();
        this.lastPageSigs.delete(pageIndex);
      }
      return;
    }

    const page = rendered.pages[pageIndex];
    if (!page) {
      if (this.lastPageSigs.has(pageIndex) || layer.childNodes.length > 0) {
        layer.replaceChildren();
        this.lastPageSigs.delete(pageIndex);
      }
      return;
    }

    const badges = BarReviewPageProjection.projectPage(
      pageIndex,
      page.viewBox,
      rendered,
      snap.barReviews,
      snap.activeBarReviewMeasureId,
    );
    const sig = JSON.stringify(badges);
    if (this.lastPageSigs.get(pageIndex) === sig) {
      return;
    }

    layer.replaceChildren();
    for (const badge of badges) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `jiwa-bar-review-badge jiwa-bar-review-badge--${badge.severity}`;
      if (badge.active) btn.classList.add("is-active");
      btn.dataset.testid = "bar-review-badge";
      btn.dataset.measureId = badge.measureId;
      btn.style.left = `${badge.leftPct.toFixed(2)}%`;
      btn.style.top = `${badge.topPct.toFixed(2)}%`;
      btn.setAttribute("aria-label", `Bar ${badge.measureNumber} review (${badge.count})`);
      btn.setAttribute("aria-pressed", String(badge.active));
      btn.textContent = badge.count > 1 ? `!${badge.count}` : "!";
      btn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.cb.onSelectMeasure(badge.measureId);
      });
      layer.appendChild(btn);
    }
    this.lastPageSigs.set(pageIndex, sig);
  }

  public render(snap: EditorSnapshot, rendered: RenderedScore | null): void {
    if (snap.posture !== "arrange" || snap.score === null || !rendered) {
      for (const layer of this.pageLayers.values()) {
        if (layer.childNodes.length > 0) layer.replaceChildren();
      }
      this.lastPageSigs.clear();
      this.hidePopover();
      return;
    }

    for (const pageIndex of this.pageLayers.keys()) {
      this.renderPage(pageIndex, snap, rendered);
    }

    const activeId = snap.activeBarReviewMeasureId;
    const items = activeId ? snap.barReviews[activeId] : undefined;
    if (!activeId || !items || items.length === 0 || !rendered.measures.has(activeId)) {
      this.hidePopover();
      return;
    }

    this.renderPopover(activeId, items, rendered);
  }

  private hidePopover(): void {
    if (this.lastPopoverSig !== null || !this.popoverRoot.hidden || this.popoverRoot.childNodes.length > 0) {
      this.popoverRoot.hidden = true;
      this.popoverRoot.replaceChildren();
      this.lastPopoverSig = null;
    }
  }

  private renderPopover(measureId: string, items: readonly BarReviewItem[], rendered: RenderedScore): void {
    const sig = JSON.stringify([measureId, items]);
    if (this.lastPopoverSig === sig && !this.popoverRoot.hidden) {
      return;
    }
    const mHit = rendered.measures.get(measureId);
    const barLabel = mHit ? `Bar ${mHit.measureNumber}` : measureId;

    const header = document.createElement("div");
    header.className = "jiwa-bar-review-popover-header";
    const title = document.createElement("strong");
    title.textContent = `Review — ${barLabel}`;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "jiwa-btn";
    closeBtn.dataset.testid = "bar-review-close-btn";
    closeBtn.textContent = "Close";
    closeBtn.addEventListener("click", () => this.cb.onClosePopover());
    header.append(title, closeBtn);

    const list = document.createElement("ul");
    list.className = "jiwa-bar-review-list";
    for (const item of items) {
      const li = document.createElement("li");
      li.className = `jiwa-bar-review-item jiwa-bar-review-item--${item.severity}`;

      const meta = document.createElement("div");
      meta.className = "jiwa-bar-review-meta";
      const sev = document.createElement("span");
      sev.className = "jiwa-bar-review-severity";
      sev.textContent = item.severity.toUpperCase();
      meta.appendChild(sev);
      if (item.sourceLabel) {
        const src = document.createElement("span");
        src.className = "jiwa-bar-review-source";
        src.textContent = item.sourceLabel;
        meta.appendChild(src);
      }

      const msg = document.createElement("p");
      msg.className = "jiwa-bar-review-message";
      msg.textContent = item.message;

      li.append(meta, msg);

      const safeCrop = BarReviewPolicy.sanitizeCropImageUrl(item.cropImageUrl);
      if (safeCrop) {
        const img = document.createElement("img");
        img.className = "jiwa-bar-review-crop";
        img.setAttribute("referrerpolicy", "no-referrer");
        img.alt = "Source scan crop";
        img.src = safeCrop;
        li.appendChild(img);
      }

      list.appendChild(li);
    }

    this.popoverRoot.replaceChildren(header, list);
    this.popoverRoot.hidden = false;
    this.lastPopoverSig = sig;
  }
}
