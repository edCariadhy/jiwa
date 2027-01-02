import type { LoopBracket, RenderedScore } from "../../contracts";
import type { EditorAction, EditorPosture, EditorSnapshot } from "../domain/actions";
import { SpatialHitTestIndex } from "../domain/hitTestIndex";
import type { PageOverlayModel, PlayheadGeometry } from "../domain/overlayProjector";
import type { SheetOverlayViewPort, ViewportScrollPort } from "../domain/ports";
import type { BarReviewOverlayView } from "./barReviewOverlayView";
import type { DirectorNoteOverlayView } from "./directorNoteOverlayView";
import { EngravedScoreHeaderView } from "./engravedScoreHeaderView";
import { SvgOverlayRenderer } from "./svgOverlayRenderer";

export interface SheetViewportCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly focusCanvas?: () => void;
  readonly onHoverMetric?: () => void;
  readonly barReviewView?: BarReviewOverlayView;
  readonly directorNoteView?: DirectorNoteOverlayView;
}

/**
 * Continuous-Flow / Paginated Score Viewport with SVG CTM hit-testing, >4-page virtualization,
 * 2D drag, mNum loop drag, and 0ms CSS Spotlight.
 */
export class SheetViewport implements SheetOverlayViewPort, ViewportScrollPort {
  public readonly root: HTMLElement;
  private readonly overlayRenderer = new SvgOverlayRenderer();
  private readonly scoreHeader: EngravedScoreHeaderView;
  private readonly cb: SheetViewportCallbacks;
  private hitIndex: SpatialHitTestIndex | null = null;
  private rendered: RenderedScore | null = null;
  private lastOverlayModels: readonly PageOverlayModel[] = [];
  private lastBarReviewState: { readonly snap: EditorSnapshot; readonly rendered: RenderedScore } | null = null;
  private lastDirectorNoteState: { readonly snap: EditorSnapshot; readonly rendered: RenderedScore } | null = null;
  private posture: EditorPosture = "arrange";
  private observer: IntersectionObserver | null = null;
  private dragStart: {
    readonly kind: "event" | "loop";
    readonly pageIndex: number;
    readonly startEventId?: string;
    readonly startStaffIdx?: number;
    readonly startMeasureIdx?: number;
  } | null = null;

  public constructor(cb: SheetViewportCallbacks) {
    this.cb = cb;
    this.root = document.createElement("div");
    this.root.className = "jiwa-sheet";
    this.root.setAttribute("role", "application");
    this.root.setAttribute("aria-label", "SATB Score Editor");
    this.root.tabIndex = 0;
    this.root.hidden = true;
    this.scoreHeader = new EngravedScoreHeaderView({
      dispatch: cb.dispatch,
      focusCanvas: () => (cb.focusCanvas ? cb.focusCanvas() : this.root.focus()),
    });
  }

  public renderScoreHeader(snap: EditorSnapshot): void {
    this.scoreHeader.render(snap);
  }

  public renderVisibility(snap: EditorSnapshot): void {
    this.posture = snap.posture;
    this.root.dataset.posture = snap.posture;
    this.root.hidden = snap.score === null;
  }

  public clear(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.rendered = null;
    this.hitIndex = null;
    this.lastOverlayModels = [];
    this.lastBarReviewState = null;
    this.lastDirectorNoteState = null;
    this.dragStart = null;
    this.overlayRenderer.clearAll();
    this.cb.barReviewView?.clearAll();
    this.cb.directorNoteView?.clearAll();
    this.setSpotlightStaff(null);
    this.root.replaceChildren();
    this.root.hidden = true;
  }

  public mountPages(rendered: RenderedScore): void {
    this.observer?.disconnect();
    this.observer = null;
    this.rendered = rendered;
    this.hitIndex = SpatialHitTestIndex.fromRendered(rendered);
    this.overlayRenderer.clearAll();
    this.cb.barReviewView?.clearAll();
    this.cb.directorNoteView?.clearAll();
    this.root.replaceChildren();
    this.scoreHeader.setWidth(rendered.pages[0]?.width ?? null);
    this.root.appendChild(this.scoreHeader.root);

    const useVirtualization =
      rendered.pages.length > 4 && typeof IntersectionObserver === "function";

    if (useVirtualization) {
      this.observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const idx = Number(el.dataset.pageIndex);
          const page = this.rendered?.pages[idx];
          if (!page) continue;
          if (entry.isIntersecting && !el.dataset.mounted) {
            this.hydratePage(el, page);
          }
        }
      }, { rootMargin: "400px 0px" });
    }

    for (const page of rendered.pages) {
      const pageEl = document.createElement("div");
      pageEl.className = "jiwa-page";
      pageEl.dataset.pageIndex = String(page.pageIndex);
      pageEl.style.width = `${page.width}px`;
      pageEl.style.minHeight = `${page.height}px`;

      if (!useVirtualization || page.pageIndex < 2) {
        this.hydratePage(pageEl, page);
      } else {
        this.observer?.observe(pageEl);
      }

      pageEl.addEventListener("pointerdown", (ev) => this.handlePointerDown(page.pageIndex, pageEl, page.viewBox, ev));
      pageEl.addEventListener("pointermove", (ev) => this.handlePointerMove(page.pageIndex, pageEl, page.viewBox, ev));
      pageEl.addEventListener("pointerup", (ev) => this.handlePointerUp(page.pageIndex, pageEl, page.viewBox, ev));

      this.root.appendChild(pageEl);
    }
  }

  private hydratePage(pageEl: HTMLElement, page: RenderedScore["pages"][number]): void {
    pageEl.dataset.mounted = "true";
    pageEl.innerHTML = page.svgMarkup;
    this.overlayRenderer.attachPage(page.pageIndex, pageEl, page.viewBox);
    this.cb.barReviewView?.attachPage(page.pageIndex, pageEl);
    this.cb.directorNoteView?.attachPage(page.pageIndex, pageEl);

    const cachedOverlay = this.lastOverlayModels.find((m) => m.pageIndex === page.pageIndex);
    if (cachedOverlay) {
      this.overlayRenderer.renderOverlays([cachedOverlay]);
    }
    if (this.lastBarReviewState && this.cb.barReviewView) {
      this.cb.barReviewView.renderPage(
        page.pageIndex,
        this.lastBarReviewState.snap,
        this.lastBarReviewState.rendered,
      );
    }
    if (this.lastDirectorNoteState && this.cb.directorNoteView) {
      this.cb.directorNoteView.renderPage(
        page.pageIndex,
        this.lastDirectorNoteState.snap,
        this.lastDirectorNoteState.rendered,
      );
    }
  }

  public renderOverlays(models: readonly PageOverlayModel[]): void {
    this.lastOverlayModels = models;
    this.overlayRenderer.renderOverlays(models);
  }

  public renderBarReviews(snap: EditorSnapshot): void {
    if (!this.cb.barReviewView) return;
    this.lastBarReviewState = this.rendered ? { snap, rendered: this.rendered } : null;
    this.cb.barReviewView.render(snap, this.rendered);
  }

  public renderDirectorNotes(snap: EditorSnapshot): void {
    if (!this.cb.directorNoteView) return;
    this.lastDirectorNoteState = this.rendered ? { snap, rendered: this.rendered } : null;
    this.cb.directorNoteView.render(snap, this.rendered);
  }

  public updatePlayhead(geometry: PlayheadGeometry | null): void {
    this.overlayRenderer.updatePlayhead(geometry);
  }

  public setSpotlightStaff(staffN: number | null): void {
    if (staffN === null) {
      this.root.removeAttribute("data-spotlight-staff");
    } else {
      this.root.setAttribute("data-spotlight-staff", String(staffN));
    }
  }

  public scrollToPoint(pageIndex: number, viewBoxY: number): void {
    const pageEl = this.root.querySelector(`[data-page-index="${pageIndex}"]`);
    if (pageEl && typeof pageEl.scrollIntoView === "function") {
      pageEl.scrollIntoView({ block: "nearest" });
    }
    void viewBoxY;
  }

  private toViewBoxCoords(
    pageEl: HTMLElement,
    viewBox: string,
    clientX: number,
    clientY: number,
  ): { readonly x: number; readonly y: number } {
    const svg = (pageEl.querySelector("svg:not(.jiwa-overlay)") ??
      pageEl.querySelector("svg.jiwa-overlay")) as SVGSVGElement | null;
    if (svg && typeof svg.createSVGPoint === "function" && typeof svg.getScreenCTM === "function") {
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(ctm.inverse());
        return { x: transformed.x, y: transformed.y };
      }
    }
    const parts = viewBox.split(/\s+/).map(Number);
    const vbX = parts[0] ?? 0;
    const vbY = parts[1] ?? 0;
    const vbW = parts[2] ?? 1000;
    const vbH = parts[3] ?? 400;
    const rect = pageEl.getBoundingClientRect();
    const w = rect.width || vbW;
    const h = rect.height || vbH;
    return {
      x: vbX + ((clientX - rect.left) / w) * vbW,
      y: vbY + ((clientY - rect.top) / h) * vbH,
    };
  }

  private handlePointerDown(pageIndex: number, pageEl: HTMLElement, viewBox: string, ev: PointerEvent | MouseEvent): void {
    if (ev.target instanceof Element) {
      if (ev.target.closest(".jiwa-bar-review-layer, .jiwa-bar-review-popover, .jiwa-director-note-layer, .jiwa-director-note-editor")) {
        return;
      }
      if (this.posture === "arrange") {
        const dirEl = ev.target.closest("g.dir[id], g.tempo[id], g.reh[id]");
        if (dirEl && dirEl.id) {
          ev.stopPropagation();
          this.cb.dispatch({ type: "OpenDirectionEditorById", spanId: dirEl.id });
          return;
        }
      }
    }
    if (!this.hitIndex || !this.rendered) return;
    const pt = this.toViewBoxCoords(pageEl, viewBox, ev.clientX, ev.clientY);

    const mNumHit = this.hitIndex.hitTestMeasureNumber(pageIndex, pt.x, pt.y);
    if (mNumHit) {
      this.dragStart = {
        kind: "loop",
        pageIndex,
        startMeasureIdx: Math.max(0, mNumHit.measureNumber - 1),
      };
      return;
    }

    const evHit = this.hitIndex.hitTestEvent(pageIndex, pt.x, pt.y);
    if (evHit) {
      this.dragStart = {
        kind: "event",
        pageIndex,
        startEventId: evHit.eventId,
        startStaffIdx: Math.max(0, evHit.staffN - 1),
      };
    }
  }

  private handlePointerMove(pageIndex: number, pageEl: HTMLElement, viewBox: string, ev: PointerEvent | MouseEvent): void {
    if (!this.hitIndex) return;
    this.cb.onHoverMetric?.();
    const pt = this.toViewBoxCoords(pageEl, viewBox, ev.clientX, ev.clientY);
    const hit = this.hitIndex.hitTestEvent(pageIndex, pt.x, pt.y);
    this.cb.dispatch({ type: "PointerHoverEvent", eventId: hit?.eventId ?? null });
  }

  private handlePointerUp(pageIndex: number, pageEl: HTMLElement, viewBox: string, ev: PointerEvent | MouseEvent): void {
    if (!this.hitIndex || !this.dragStart) return;
    const pt = this.toViewBoxCoords(pageEl, viewBox, ev.clientX, ev.clientY);

    if (this.dragStart.kind === "loop" && this.dragStart.startMeasureIdx !== undefined) {
      const mHit = this.hitIndex.hitTestMeasureNumber(pageIndex, pt.x, pt.y);
      const endIdx = mHit ? Math.max(0, mHit.measureNumber - 1) : this.dragStart.startMeasureIdx;
      const loop: LoopBracket = {
        startMeasureIndex: Math.min(this.dragStart.startMeasureIdx, endIdx),
        endMeasureIndex: Math.max(this.dragStart.startMeasureIdx, endIdx),
      };
      this.cb.dispatch({ type: "SetLoopBracket", loop });
      this.dragStart = null;
      return;
    }

    if (this.dragStart.kind === "event" && this.dragStart.startEventId) {
      const endHit = this.hitIndex.hitTestEvent(pageIndex, pt.x, pt.y);
      if (endHit && endHit.eventId !== this.dragStart.startEventId) {
        this.cb.dispatch({
          type: "PointerDragSelection",
          staffIndices: [this.dragStart.startStaffIdx ?? 0, Math.max(0, endHit.staffN - 1)],
          startEventId: this.dragStart.startEventId,
          endEventId: endHit.eventId,
        });
      } else {
        this.cb.dispatch({ type: "PointerClickEvent", eventId: this.dragStart.startEventId });
      }
    }
    this.dragStart = null;
  }
}
