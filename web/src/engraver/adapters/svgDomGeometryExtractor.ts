import type { Rect } from "../../contracts/engraver";
import {
  EngraverError,
  type RawEventGeometry,
  type RawMeasureGeometry,
  type RawPageGeometry,
} from "../core/errors";
import type { SvgGeometryExtractorPort } from "../core/ports";

interface SvgMatrixLike {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

function transformPoint(x: number, y: number, m: SvgMatrixLike): { x: number; y: number } {
  if (typeof DOMPoint !== "undefined") {
    const pt = new DOMPoint(x, y).matrixTransform(m as DOMMatrixInit);
    return { x: pt.x, y: pt.y };
  }
  return {
    x: m.a * x + m.c * y + m.e,
    y: m.b * x + m.d * y + m.f,
  };
}

function projectElementToRootViewBox(rootSvg: SVGSVGElement, el: SVGGraphicsElement): Rect {
  const rootCtm = rootSvg.getScreenCTM();
  const elCtm = el.getScreenCTM();
  if (!rootCtm || !elCtm) {
    throw new EngraverError("ErrVerovioRender", "Missing SVG screen CTM during hit-map extraction");
  }
  const toRoot = rootCtm.inverse().multiply(elCtm);
  const local = el.getBBox();
  const corners = [
    transformPoint(local.x, local.y, toRoot),
    transformPoint(local.x + local.width, local.y, toRoot),
    transformPoint(local.x, local.y + local.height, toRoot),
    transformPoint(local.x + local.width, local.y + local.height, toRoot),
  ];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function parseViewBox(rootSvg: SVGSVGElement): { viewBox: string; width: number; height: number } {
  const rawViewBox = rootSvg.getAttribute("viewBox") ?? "";
  const parts = rawViewBox.trim().split(/\s+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new EngraverError("ErrVerovioRender", `Invalid root SVG viewBox: "${rawViewBox}"`);
  }
  const width = parts[2]!;
  const height = parts[3]!;
  if (width <= 0 || height <= 0) {
    throw new EngraverError("ErrVerovioRender", `Non-positive root SVG viewBox: "${rawViewBox}"`);
  }
  return { viewBox: rawViewBox.trim(), width, height };
}

/** Browser SVG DOM CTM geometry extractor normalizing coordinates into each page's root viewBox. */
export class SvgDomGeometryExtractor implements SvgGeometryExtractorPort {
  private host: HTMLDivElement | null = null;

  extractPageGeometry(
    pageIndex: number,
    svgMarkup: string,
    startingSystemIndex: number
  ): RawPageGeometry {
    const host = this.ensureHost();
    host.innerHTML = svgMarkup;

    try {
      const rootSvg = host.querySelector("svg");
      if (!rootSvg) {
        throw new EngraverError("ErrVerovioRender", `Page ${pageIndex} produced no root <svg>`);
      }

      const { viewBox, width, height } = parseViewBox(rootSvg);
      host.style.width = `${width}px`;
      host.style.height = `${height}px`;

      const systems = Array.from(rootSvg.querySelectorAll("g.system"));
      const systemContainers: Element[] = systems.length > 0 ? systems : [rootSvg];
      const events: RawEventGeometry[] = [];
      const measures: RawMeasureGeometry[] = [];

      for (let sysOffset = 0; sysOffset < systemContainers.length; sysOffset++) {
        const systemEl = systemContainers[sysOffset]!;
        const systemIndex = startingSystemIndex + sysOffset;
        const measureEls = Array.from(systemEl.querySelectorAll("g.measure"));

        for (const measureEl of measureEls) {
          const measureId = measureEl.getAttribute("id");
          if (!measureId) continue;

          const measureRect = projectElementToRootViewBox(
            rootSvg,
            measureEl as unknown as SVGGraphicsElement
          );
          const { staffTop, staffBottom } = this.extractStaffBounds(rootSvg, measureEl, measureRect);
          const contentEndX = this.extractContentEndX(rootSvg, measureEl, measureRect);

          measures.push({
            measureId,
            systemIndex,
            bbox: measureRect,
            contentEndX,
            staffTop,
            staffBottom,
          });

          const eventEls = Array.from(
            measureEl.querySelectorAll("[id].note, [id].rest, [id].mRest")
          );
          for (const evEl of eventEls) {
            const eventId = evEl.getAttribute("id");
            if (!eventId) continue;

            const bbox = projectElementToRootViewBox(
              rootSvg,
              evEl as unknown as SVGGraphicsElement
            );
            const anchorX = this.extractAnchorX(rootSvg, evEl, bbox);

            events.push({
              eventId,
              measureId,
              systemIndex,
              bbox,
              anchorX,
              staffTop,
              staffBottom,
            });
          }
        }
      }

      return {
        pageIndex,
        viewBox,
        width,
        height,
        svgMarkup,
        systemCount: systemContainers.length,
        events,
        measures,
      };
    } finally {
      host.replaceChildren();
    }
  }

  dispose(): void {
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
  }

  private ensureHost(): HTMLDivElement {
    if (typeof document === "undefined" || !document.body) {
      throw new EngraverError("ErrVerovioRender", "Document body unavailable for SVG extraction");
    }
    if (!this.host || !this.host.isConnected) {
      const host = document.createElement("div");
      host.setAttribute("data-jiwa-engraver-host", "true");
      host.setAttribute("aria-hidden", "true");
      host.style.position = "fixed";
      host.style.left = "-100000px";
      host.style.top = "0";
      host.style.visibility = "hidden";
      host.style.pointerEvents = "none";
      host.style.contain = "layout style";
      document.body.appendChild(host);
      this.host = host;
    }
    return this.host;
  }

  private extractStaffBounds(
    rootSvg: SVGSVGElement,
    measureEl: Element,
    measureRect: Rect
  ): { staffTop: number; staffBottom: number } {
    const staffEl = measureEl.querySelector("g.staff");
    if (!staffEl) {
      return { staffTop: measureRect.y, staffBottom: measureRect.y + measureRect.height };
    }

    const staffRect = projectElementToRootViewBox(
      rootSvg,
      staffEl as unknown as SVGGraphicsElement
    );
    const lineYs: number[] = [];

    for (const child of Array.from(staffEl.children)) {
      if (child.tagName.toLowerCase() !== "path") continue;
      const lineRect = projectElementToRootViewBox(
        rootSvg,
        child as unknown as SVGGraphicsElement
      );
      if (lineRect.width > 0.5 * staffRect.width && lineRect.height <= 0.15 * staffRect.height) {
        lineYs.push(lineRect.y + lineRect.height / 2);
      }
    }

    if (lineYs.length >= 2) {
      return {
        staffTop: Math.min(...lineYs),
        staffBottom: Math.max(...lineYs),
      };
    }

    return {
      staffTop: staffRect.y,
      staffBottom: staffRect.y + staffRect.height,
    };
  }

  private extractContentEndX(
    rootSvg: SVGSVGElement,
    measureEl: Element,
    measureRect: Rect
  ): number {
    const barLines = Array.from(measureEl.querySelectorAll("g.barLine"));
    if (barLines.length === 0) {
      return measureRect.x + measureRect.width;
    }
    let maxBarX = -Infinity;
    for (const barLine of barLines) {
      const rect = projectElementToRootViewBox(rootSvg, barLine as unknown as SVGGraphicsElement);
      const centerX = rect.x + rect.width / 2;
      if (centerX > maxBarX) {
        maxBarX = centerX;
      }
    }
    return Number.isFinite(maxBarX) ? maxBarX : measureRect.x + measureRect.width;
  }

  private extractAnchorX(rootSvg: SVGSVGElement, evEl: Element, fallbackBBox: Rect): number {
    if (evEl.classList.contains("note")) {
      const notehead = evEl.querySelector(".notehead");
      if (notehead) {
        const nhRect = projectElementToRootViewBox(
          rootSvg,
          notehead as unknown as SVGGraphicsElement
        );
        if (nhRect.width > 0) {
          return nhRect.x + nhRect.width / 2;
        }
      }
    }
    return fallbackBBox.x + fallbackBBox.width / 2;
  }
}
