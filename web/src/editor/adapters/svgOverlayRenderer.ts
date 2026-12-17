import type { PageOverlayModel, PlayheadGeometry } from "../domain/overlayProjector";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
  }
  return node;
}

/**
 * Renders unified-viewBox interactive SVG overlays with pre-allocated 60fps playhead nodes.
 */
export class SvgOverlayRenderer {
  private readonly staticGroup: SVGGElement;
  private readonly playheadGroup: SVGGElement;
  private readonly playheadLine: SVGLineElement;
  private readonly playheadDiamond: SVGPolygonElement;

  public constructor(
    private readonly svg: SVGSVGElement,
    viewBox: string,
    private readonly pageIndex: number,
  ) {
    this.svg.setAttribute("class", "jiwa-overlay");
    this.svg.setAttribute("viewBox", viewBox);
    this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    this.svg.setAttribute("aria-hidden", "true");

    this.staticGroup = svgEl("g", { class: "jiwa-static-overlay" });
    this.playheadGroup = svgEl("g", { class: "jiwa-playhead", display: "none" });
    this.playheadLine = svgEl("line", { "stroke-width": "2.5" });
    this.playheadDiamond = svgEl("polygon", { "stroke-width": "1.5" });
    this.playheadGroup.append(this.playheadLine, this.playheadDiamond);

    this.svg.replaceChildren(this.staticGroup, this.playheadGroup);
  }

  public setViewBox(viewBox: string): void {
    this.svg.setAttribute("viewBox", viewBox);
  }

  public renderStatic(model: PageOverlayModel | null): void {
    if (!model) {
      this.staticGroup.replaceChildren();
      this.updatePlayhead(null);
      return;
    }

    const nodes: SVGElement[] = [];

    if (model.overflowBox) {
      const { x, y, width, height } = model.overflowBox.rect;
      nodes.push(
        svgEl("rect", {
          class: "jiwa-overflow-box",
          x: String(x),
          y: String(y),
          width: String(width),
          height: String(height),
          rx: "4",
          fill: "#fef3c7",
          "fill-opacity": "0.75",
          stroke: "#b45309",
          "stroke-width": "1.5",
          "stroke-dasharray": "4 3",
        }),
      );
    }

    if (model.selectionPill) {
      const { x, y, width, height } = model.selectionPill.rect;
      nodes.push(
        svgEl("rect", {
          class: "jiwa-selection-pill",
          x: String(x),
          y: String(y),
          width: String(width),
          height: String(height),
          rx: String(model.selectionPill.rx),
          fill: "rgba(2, 132, 199, 0.14)",
          stroke: "#0369a1",
          "stroke-width": "2",
        }),
      );
    }

    if (model.lastEnteredHalo) {
      nodes.push(
        svgEl("circle", {
          class: "jiwa-last-entered-halo",
          cx: String(model.lastEnteredHalo.cx),
          cy: String(model.lastEnteredHalo.cy),
          r: String(model.lastEnteredHalo.radius),
          fill: "#ccfbf1",
          "fill-opacity": "0.35",
          stroke: "#0f766e",
          "stroke-width": "1.5",
        }),
      );
    }

    if (model.caret) {
      const { x, y1, y2, serifHalfWidth, isOverflow } = model.caret;
      const stroke = isOverflow ? "#b45309" : "#0f766e";
      const width = isOverflow ? "3" : "2.5";
      const caretGroup = svgEl("g", {
        class: isOverflow ? "jiwa-caret jiwa-caret-overflow" : "jiwa-caret",
      });
      caretGroup.append(
        svgEl("line", {
          x1: String(x),
          y1: String(y1),
          x2: String(x),
          y2: String(y2),
          stroke,
          "stroke-width": width,
        }),
        svgEl("line", {
          x1: String(x - serifHalfWidth),
          y1: String(y1),
          x2: String(x + serifHalfWidth),
          y2: String(y1),
          stroke,
          "stroke-width": width,
        }),
        svgEl("line", {
          x1: String(x - serifHalfWidth),
          y1: String(y2),
          x2: String(x + serifHalfWidth),
          y2: String(y2),
          stroke,
          "stroke-width": width,
        }),
      );
      nodes.push(caretGroup);
    }

    if (model.ghostEnd) {
      const { rect, glyphX, glyphY } = model.ghostEnd;
      nodes.push(
        svgEl("rect", {
          class: "jiwa-ghost-end",
          x: String(rect.x),
          y: String(rect.y),
          width: String(rect.width),
          height: String(rect.height),
          rx: "6",
          fill: "#f0fdfa",
          stroke: "#0f766e",
          "stroke-width": "1.5",
          "stroke-dasharray": "4 3",
        }),
      );
      const text = svgEl("text", {
        x: String(glyphX),
        y: String(glyphY + 4),
        "text-anchor": "middle",
        fill: "#0f766e",
        "font-size": "16",
        "font-weight": "700",
      });
      text.textContent = "+";
      nodes.push(text);
    }

    this.staticGroup.replaceChildren(...nodes);
    this.updatePlayhead(model.playhead);
  }

  /**
   * 0-allocation, 0-reflow 60fps playhead attribute mutation.
   */
  public updatePlayhead(geometry: PlayheadGeometry | null): void {
    if (!geometry || geometry.pageIndex !== this.pageIndex) {
      this.playheadGroup.setAttribute("display", "none");
      return;
    }

    const color = geometry.isPaused ? "#b45309" : "#0f766e";
    this.playheadGroup.setAttribute("display", "inline");
    this.playheadLine.setAttribute("x1", String(geometry.x));
    this.playheadLine.setAttribute("x2", String(geometry.x));
    this.playheadLine.setAttribute("y1", String(geometry.y1));
    this.playheadLine.setAttribute("y2", String(geometry.y2));
    this.playheadLine.setAttribute("stroke", color);

    if (geometry.isPaused) {
      this.playheadLine.setAttribute("stroke-dasharray", "5 4");
      this.playheadDiamond.setAttribute("fill", "#ffffff");
    } else {
      this.playheadLine.removeAttribute("stroke-dasharray");
      this.playheadDiamond.setAttribute("fill", color);
    }

    const half = geometry.diamondSize / 2;
    const cx = geometry.x;
    const cy = geometry.y1;
    const points = `${cx},${cy - half} ${cx + half},${cy} ${cx},${cy + half} ${cx - half},${cy}`;
    this.playheadDiamond.setAttribute("points", points);
    this.playheadDiamond.setAttribute("stroke", color);
  }
}
