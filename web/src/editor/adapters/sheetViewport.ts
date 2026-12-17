import type { PageRender, RenderedScore } from "../../contracts";
import { SpatialHitTestIndex } from "../domain/hitTestIndex";
import type { PageOverlayModel, PlayheadGeometry } from "../domain/overlayProjector";
import type { SheetOverlayViewPort } from "../domain/ports";
import { SvgOverlayRenderer } from "./svgOverlayRenderer";

const SVG_NS = "http://www.w3.org/2000/svg";
const VIRTUALIZE_THRESHOLD_PAGES = 4;

interface MountedPage {
  readonly page: PageRender;
  readonly container: HTMLDivElement;
  readonly notationLayer: HTMLDivElement;
  readonly overlayRenderer: SvgOverlayRenderer;
  svgMounted: boolean;
}

/**
 * Multi-page virtualized Verovio SVG sheet + unified-viewBox overlay & CTM pointer hit-testing.
 */
export class SheetViewport implements SheetOverlayViewPort {
  private readonly canvasEl: HTMLDivElement;
  private readonly hitTestIndex = new SpatialHitTestIndex();
  private renderedScore: RenderedScore | null = null;
  private pages: MountedPage[] = [];
  private observer: IntersectionObserver | null = null;

  public constructor(
    private readonly deskRoot: HTMLElement,
    private readonly onEventClick: (eventId: string) => void,
    private readonly onEventHover?: () => void,
  ) {
    this.deskRoot.className = "jiwa-desk";
    this.canvasEl = document.createElement("div");
    this.canvasEl.className = "jiwa-viewport";
    this.canvasEl.tabIndex = 0;
    this.canvasEl.setAttribute("role", "application");
    this.canvasEl.setAttribute(
      "aria-label",
      "Score editor canvas. Press question mark for keyboard shortcuts.",
    );
    this.canvasEl.setAttribute("data-testid", "score-canvas");

    this.renderBootSkeleton();
    this.deskRoot.replaceChildren(this.canvasEl);
  }

  public getCanvasElement(): HTMLElement {
    return this.canvasEl;
  }

  public mountPages(rendered: RenderedScore): void {
    this.disconnectObserver();
    this.renderedScore = rendered;
    this.pages = [];

    const virtualize = rendered.pages.length > VIRTUALIZE_THRESHOLD_PAGES;
    const fragment = document.createDocumentFragment();

    if (virtualize && typeof IntersectionObserver !== "undefined") {
      this.observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const idxStr = (entry.target as HTMLElement).dataset.pageIndex;
            const idx = Number(idxStr);
            if (!Number.isInteger(idx)) continue;
            if (entry.isIntersecting) {
              this.ensurePageSvgMounted(idx);
            }
          }
        },
        { root: this.deskRoot, rootMargin: "600px 0px" },
      );
    }

    for (const page of rendered.pages) {
      const container = document.createElement("div");
      container.className = "jiwa-page";
      container.dataset.pageIndex = String(page.pageIndex);
      container.style.aspectRatio = `${page.width} / ${page.height}`;

      const notationLayer = document.createElement("div");
      notationLayer.className = "jiwa-notation-layer";

      const overlaySvg = document.createElementNS(SVG_NS, "svg");
      const overlayRenderer = new SvgOverlayRenderer(
        overlaySvg,
        page.viewBox,
        page.pageIndex,
      );

      container.addEventListener("pointerdown", (e) =>
        this.handlePointerDown(page.pageIndex, e),
      );
      if (this.onEventHover) {
        container.addEventListener("pointermove", () => this.onEventHover?.());
      }

      container.append(notationLayer, overlaySvg);
      fragment.append(container);

      const mounted: MountedPage = {
        page,
        container,
        notationLayer,
        overlayRenderer,
        svgMounted: false,
      };
      this.pages.push(mounted);

      if (!virtualize || page.pageIndex < 2) {
        this.ensurePageSvgMounted(page.pageIndex);
      }
      this.observer?.observe(container);
    }

    this.canvasEl.replaceChildren(fragment);
  }

  public renderOverlays(models: readonly PageOverlayModel[]): void {
    const byPage = new Map<number, PageOverlayModel>();
    for (const m of models) {
      byPage.set(m.pageIndex, m);
    }

    for (const entry of this.pages) {
      const idx = entry.page.pageIndex;
      const model = byPage.get(idx) ?? null;
      if (
        model &&
        (model.caret || model.selectionPill || model.ghostEnd || model.playhead)
      ) {
        this.ensurePageSvgMounted(idx);
      }
      entry.overlayRenderer.renderStatic(model);
    }
  }

  public updatePlayhead(geometry: PlayheadGeometry | null): void {
    if (geometry) {
      this.ensurePageSvgMounted(geometry.pageIndex);
    }
    for (const entry of this.pages) {
      entry.overlayRenderer.updatePlayhead(geometry);
    }
  }

  public scrollToPoint(pageIndex: number, viewBoxY: number): void {
    const entry = this.pages[pageIndex];
    if (!entry) return;
    this.ensurePageSvgMounted(pageIndex);
    if (typeof entry.container.scrollIntoView === "function") {
      const ratio = viewBoxY / Math.max(1, entry.page.height);
      const targetTop =
        entry.container.offsetTop + ratio * entry.container.clientHeight - 120;
      if (typeof this.deskRoot.scrollTo === "function") {
        this.deskRoot.scrollTo({ top: Math.max(0, targetTop), behavior: "auto" });
      }
    }
  }

  public dispose(): void {
    this.disconnectObserver();
    this.pages = [];
    this.renderedScore = null;
  }

  private ensurePageSvgMounted(pageIndex: number): void {
    const entry = this.pages[pageIndex];
    if (!entry || entry.svgMounted) return;
    entry.notationLayer.innerHTML = entry.page.svgMarkup;
    entry.svgMounted = true;
  }

  private handlePointerDown(pageIndex: number, event: PointerEvent | MouseEvent): void {
    if (!this.renderedScore) return;
    const entry = this.pages[pageIndex];
    if (!entry) return;
    const svg = entry.notationLayer.querySelector<SVGSVGElement>("svg");
    if (!svg) return;

    const coords = this.clientToViewBox(svg, entry.page, event.clientX, event.clientY);
    if (!coords) return;

    const hitId = this.hitTestIndex.hitTest(
      pageIndex,
      coords.x,
      coords.y,
      this.renderedScore,
    );
    if (hitId) {
      this.onEventClick(hitId);
    }
  }

  private clientToViewBox(
    svg: SVGSVGElement,
    page: PageRender,
    clientX: number,
    clientY: number,
  ): { x: number; y: number } | null {
    if (typeof svg.createSVGPoint === "function" && typeof svg.getScreenCTM === "function") {
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const local = pt.matrixTransform(ctm.inverse());
        return { x: local.x, y: local.y };
      }
    }
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * page.width,
      y: ((clientY - rect.top) / rect.height) * page.height,
    };
  }

  private disconnectObserver(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  private renderBootSkeleton(): void {
    const skel = document.createElement("div");
    skel.className = "jiwa-skeleton";
    skel.setAttribute("aria-label", "Loading notation");
    for (let i = 0; i < 5; i++) {
      const line = document.createElement("div");
      line.className = "jiwa-skeleton-line";
      skel.append(line);
    }
    this.canvasEl.replaceChildren(skel);
  }
}
