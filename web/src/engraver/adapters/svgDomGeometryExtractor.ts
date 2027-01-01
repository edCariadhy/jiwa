import type { LayerN, Rect } from "../../contracts/engraver";
import {
  EngraverError,
  type RawEventGeometry,
  type RawMeasureGeometry,
  type RawPageGeometry,
  type RawStaffGeometry,
  type RawSystemGeometry,
} from "../core/errors";
import type { SvgGeometryExtractorPort } from "../core/ports";

interface SvgMatrixLike {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
  multiply(other: SvgMatrixLike): SvgMatrixLike;
}

interface PageProjectionCache {
  readonly rootCtmInv: SvgMatrixLike;
  readonly pageMarginEl: Element | null;
  readonly pageMarginToRoot: SvgMatrixLike | null;
}

interface SystemStaffBounds {
  readonly staffTop: number;
  readonly staffBottom: number;
  leftX: number;
  rightX: number;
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

function isVoltaStartMeasureNumber(el: Element): boolean {
  return (
    el.classList.contains("mNum") &&
    Boolean(el.parentElement?.previousElementSibling?.classList.contains("ending"))
  );
}

function canUsePageMarginCache(el: Element, pageMarginEl: Element | null): boolean {
  if (!pageMarginEl || isVoltaStartMeasureNumber(el)) return false;
  let cur: Element | null = el;
  while (cur !== null && cur !== pageMarginEl) {
    if (cur.hasAttribute("transform")) {
      return false;
    }
    cur = cur.parentElement;
  }
  return cur === pageMarginEl;
}

function collectNonVerseEventBoxes(
  container: Element,
  cache: PageProjectionCache,
  out: Rect[]
): void {
  for (const child of Array.from(container.children)) {
    if (child.classList.contains("verse")) continue;
    if (child.querySelector("g.verse")) {
      collectNonVerseEventBoxes(child, cache, out);
      continue;
    }
    const rect = projectElement(child as unknown as SVGGraphicsElement, cache);
    if (rect.width > 0 || rect.height > 0) {
      out.push(rect);
    }
  }
}

function projectEventBBox(evEl: Element, cache: PageProjectionCache): Rect {
  if (!evEl.querySelector("g.verse")) {
    return projectElement(evEl as unknown as SVGGraphicsElement, cache);
  }
  const boxes: Rect[] = [];
  collectNonVerseEventBoxes(evEl, cache, boxes);
  if (boxes.length === 0) {
    return projectElement(evEl as unknown as SVGGraphicsElement, cache);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.width > maxX) maxX = box.x + box.width;
    if (box.y + box.height > maxY) maxY = box.y + box.height;
  }
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) {
    return projectElement(evEl as unknown as SVGGraphicsElement, cache);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function projectElement(el: SVGGraphicsElement, cache: PageProjectionCache): Rect {
  let toRoot: SvgMatrixLike;
  if (cache.pageMarginToRoot && canUsePageMarginCache(el, cache.pageMarginEl)) {
    toRoot = cache.pageMarginToRoot;
  } else {
    const elCtm = el.getScreenCTM() as unknown as SvgMatrixLike | null;
    if (!elCtm) {
      throw new EngraverError("ErrVerovioRender", "Missing SVG screen CTM during hit-map extraction");
    }
    toRoot = cache.rootCtmInv.multiply(elCtm);
  }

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

function resolveLayerN(layerEl: Element, lIdx: number): LayerN {
  const rawAttr = layerEl.getAttribute("data-n");
  if (rawAttr !== null && rawAttr.trim() !== "") {
    const parsed = Number(rawAttr);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 4) {
      throw new EngraverError("ErrVerovioRender", `Invalid layer data-n: "${rawAttr}"`);
    }
    return parsed as LayerN;
  }
  const derived = lIdx + 1;
  if (derived < 1 || derived > 4) {
    throw new EngraverError("ErrVerovioRender", `Layer index out of 1..4 range: ${derived}`);
  }
  return derived as LayerN;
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

/** Page-CTM-cached and per-staff-cached SVG DOM extractor normalizing into page root viewBox. */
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

      const cache = this.buildProjectionCache(rootSvg);
      const systemEls = Array.from(rootSvg.querySelectorAll("g.system"));
      const systemContainers: Element[] = systemEls.length > 0 ? systemEls : [rootSvg];

      const events: RawEventGeometry[] = [];
      const measures: RawMeasureGeometry[] = [];
      const staves: RawStaffGeometry[] = [];
      const systems: RawSystemGeometry[] = [];

      for (let sysOffset = 0; sysOffset < systemContainers.length; sysOffset++) {
        const systemEl = systemContainers[sysOffset]!;
        const systemIndex = startingSystemIndex + sysOffset;
        const systemRect =
          systemEl === rootSvg
            ? { x: 0, y: 0, width, height }
            : projectElement(systemEl as unknown as SVGGraphicsElement, cache);

        const systemStaffBounds = new Map<number, SystemStaffBounds>();
        const measureEls = Array.from(systemEl.querySelectorAll("g.measure"));
        let firstMeasureId = "";
        let lastMeasureId = "";

        for (const measureEl of measureEls) {
          const measureId = measureEl.getAttribute("id");
          if (!measureId) continue;

          if (!firstMeasureId) firstMeasureId = measureId;
          lastMeasureId = measureId;

          const measureRect = projectElement(measureEl as unknown as SVGGraphicsElement, cache);
          const staffEls = Array.from(measureEl.querySelectorAll("g.staff"));
          let measureStaffTop = Infinity;
          let measureStaffBottom = -Infinity;
          let minEventX = Infinity;

          for (let sIdx = 0; sIdx < staffEls.length; sIdx++) {
            const staffEl = staffEls[sIdx]!;
            const attrN = Number(staffEl.getAttribute("data-n"));
            const staffN = Number.isInteger(attrN) && attrN >= 1 ? attrN : sIdx + 1;

            let cachedStaff = systemStaffBounds.get(staffN);
            if (!cachedStaff) {
              const bounds = this.extractStaffBounds(staffEl, measureRect, cache);
              cachedStaff = {
                staffTop: bounds.staffTop,
                staffBottom: bounds.staffBottom,
                leftX: measureRect.x,
                rightX: measureRect.x + measureRect.width,
              };
              systemStaffBounds.set(staffN, cachedStaff);
            } else {
              if (measureRect.x < cachedStaff.leftX) cachedStaff.leftX = measureRect.x;
              const measureRight = measureRect.x + measureRect.width;
              if (measureRight > cachedStaff.rightX) cachedStaff.rightX = measureRight;
            }

            if (cachedStaff.staffTop < measureStaffTop) measureStaffTop = cachedStaff.staffTop;
            if (cachedStaff.staffBottom > measureStaffBottom) measureStaffBottom = cachedStaff.staffBottom;

            const layerEls = Array.from(staffEl.querySelectorAll("g.layer"));
            const layerContainers = layerEls.length > 0 ? layerEls : [staffEl];

            for (let lIdx = 0; lIdx < layerContainers.length; lIdx++) {
              const layerEl = layerContainers[lIdx]!;
              const layerN = resolveLayerN(layerEl, lIdx);
              const eventEls = Array.from(
                layerEl.querySelectorAll("[id].chord, [id].note, [id].rest, [id].mRest")
              ).filter((el) => !(el.classList.contains("note") && el.closest("g.chord") !== null));

              for (const evEl of eventEls) {
                const eventId = evEl.getAttribute("id");
                if (!eventId) continue;

                const bbox = projectEventBBox(evEl, cache);
                if (bbox.x < minEventX) minEventX = bbox.x;
                const { anchorX, noteheadCenterY } = this.extractEventAnchor(evEl, bbox, cache);

                events.push({
                  eventId,
                  measureId,
                  staffN,
                  layerN,
                  systemIndex,
                  bbox,
                  anchorX,
                  noteheadCenterY,
                  staffTop: cachedStaff.staffTop,
                  staffBottom: cachedStaff.staffBottom,
                });
              }
            }
          }

          if (!Number.isFinite(measureStaffTop) || !Number.isFinite(measureStaffBottom)) {
            measureStaffTop = measureRect.y;
            measureStaffBottom = measureRect.y + measureRect.height;
          }

          const mNumEl = measureEl.querySelector("g.mNum");
          let mNumBBox: Rect | null = null;
          if (mNumEl) {
            const candidate = projectElement(mNumEl as unknown as SVGGraphicsElement, cache);
            if (candidate.width > 0 && candidate.height > 0) {
              mNumBBox = candidate;
            }
          }

          const contentStartX = Number.isFinite(minEventX) ? minEventX : measureRect.x;
          const contentEndX = this.extractContentEndX(measureEl, measureRect, contentStartX, cache);

          measures.push({
            measureId,
            systemIndex,
            bbox: measureRect,
            contentStartX,
            contentEndX,
            mNumBBox,
            staffTop: measureStaffTop,
            staffBottom: measureStaffBottom,
          });
        }

        const sortedStaffEntries = Array.from(systemStaffBounds.entries()).sort(([a], [b]) => a - b);
        for (const [staffN, bounds] of sortedStaffEntries) {
          staves.push({
            staffN,
            systemIndex,
            staffTop: bounds.staffTop,
            staffBottom: bounds.staffBottom,
            leftX: bounds.leftX,
            rightX: bounds.rightX,
          });
        }

        if (firstMeasureId && lastMeasureId) {
          systems.push({
            systemIndex,
            bbox: systemRect,
            firstMeasureId,
            lastMeasureId,
          });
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
        staves,
        systems,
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

  private buildProjectionCache(rootSvg: SVGSVGElement): PageProjectionCache {
    const rootCtm = rootSvg.getScreenCTM();
    if (!rootCtm) {
      throw new EngraverError("ErrVerovioRender", "Missing root SVG screen CTM during hit-map extraction");
    }
    const rootCtmInv = rootCtm.inverse() as unknown as SvgMatrixLike;
    const pageMarginEl = rootSvg.querySelector("g.page-margin");
    let pageMarginToRoot: SvgMatrixLike | null = null;
    if (pageMarginEl) {
      const marginCtm = (pageMarginEl as unknown as SVGGraphicsElement).getScreenCTM() as unknown as SvgMatrixLike | null;
      if (marginCtm) {
        pageMarginToRoot = rootCtmInv.multiply(marginCtm);
      }
    }
    return { rootCtmInv, pageMarginEl, pageMarginToRoot };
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
    staffEl: Element,
    measureRect: Rect,
    cache: PageProjectionCache
  ): { staffTop: number; staffBottom: number } {
    const staffRect = projectElement(staffEl as unknown as SVGGraphicsElement, cache);
    const lineYs: number[] = [];

    for (const child of Array.from(staffEl.children)) {
      if (child.tagName.toLowerCase() !== "path") continue;
      const lineRect = projectElement(child as unknown as SVGGraphicsElement, cache);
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

    if (staffRect.height > 0) {
      return {
        staffTop: staffRect.y,
        staffBottom: staffRect.y + staffRect.height,
      };
    }

    return {
      staffTop: measureRect.y,
      staffBottom: measureRect.y + measureRect.height,
    };
  }

  private extractContentEndX(
    measureEl: Element,
    measureRect: Rect,
    contentStartX: number,
    cache: PageProjectionCache
  ): number {
    const barLines = Array.from(measureEl.querySelectorAll("g.barLine"));
    let maxBarX = -Infinity;
    for (const barLine of barLines) {
      if (barLine.children.length === 0) continue;
      const rect = projectElement(barLine as unknown as SVGGraphicsElement, cache);
      if (rect.width <= 0 && rect.height <= 0) continue;
      const centerX = rect.x + rect.width / 2;
      if (centerX > maxBarX) {
        maxBarX = centerX;
      }
    }
    if (Number.isFinite(maxBarX) && maxBarX >= contentStartX) {
      return maxBarX;
    }
    return Math.max(contentStartX, measureRect.x + measureRect.width);
  }

  private extractEventAnchor(
    evEl: Element,
    fallbackBBox: Rect,
    cache: PageProjectionCache
  ): { anchorX: number; noteheadCenterY: number } {
    if (evEl.classList.contains("chord")) {
      const noteheads = Array.from(evEl.querySelectorAll(".notehead"));
      let minLeft = Infinity;
      let maxRight = -Infinity;
      let minCenterY = Infinity;
      let maxCenterY = -Infinity;
      for (const nh of noteheads) {
        const nhRect = projectElement(nh as unknown as SVGGraphicsElement, cache);
        if (nhRect.width <= 0 || nhRect.height <= 0) continue;
        const centerY = nhRect.y + nhRect.height / 2;
        if (nhRect.x < minLeft) minLeft = nhRect.x;
        if (nhRect.x + nhRect.width > maxRight) maxRight = nhRect.x + nhRect.width;
        if (centerY < minCenterY) minCenterY = centerY;
        if (centerY > maxCenterY) maxCenterY = centerY;
      }
      if (Number.isFinite(minLeft) && Number.isFinite(maxRight)) {
        return {
          anchorX: (minLeft + maxRight) / 2,
          noteheadCenterY: (minCenterY + maxCenterY) / 2,
        };
      }
    }
    if (evEl.classList.contains("note")) {
      const notehead = evEl.querySelector(".notehead");
      if (notehead) {
        const nhRect = projectElement(notehead as unknown as SVGGraphicsElement, cache);
        if (nhRect.width > 0 && nhRect.height > 0) {
          return {
            anchorX: nhRect.x + nhRect.width / 2,
            noteheadCenterY: nhRect.y + nhRect.height / 2,
          };
        }
      }
    }
    return {
      anchorX: fallbackBBox.x + fallbackBBox.width / 2,
      noteheadCenterY: fallbackBBox.y + fallbackBBox.height / 2,
    };
  }
}
