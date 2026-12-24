import type { PageOverlayModel, PlayheadGeometry } from "../domain/overlayProjector";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Unified-viewBox <svg class="jiwa-overlay"> renderer with 0-allocation 60fps playhead updates.
 */
export class SvgOverlayRenderer {
  private readonly pageLayers = new Map<
    number,
    { readonly svg: SVGSVGElement; readonly staticGroup: SVGGElement; readonly playhead: SVGLineElement }
  >();

  public attachPage(pageIndex: number, container: HTMLElement, viewBox: string): void {
    const svg = svgEl("svg", { class: "jiwa-overlay", viewBox, "aria-hidden": "true" });
    svg.style.pointerEvents = "none";
    const staticGroup = svgEl("g", { class: "jiwa-overlay-static" });
    const playhead = svgEl("line", {
      class: "jiwa-playhead",
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
      stroke: "#2563EB",
      "stroke-width": 2,
      visibility: "hidden",
    });
    svg.append(staticGroup, playhead);
    container.appendChild(svg);
    this.pageLayers.set(pageIndex, { svg, staticGroup, playhead });
  }

  public clearAll(): void {
    this.pageLayers.clear();
  }

  public renderOverlays(models: readonly PageOverlayModel[]): void {
    for (const model of models) {
      const layer = this.pageLayers.get(model.pageIndex);
      if (!layer) continue;
      layer.svg.setAttribute("viewBox", model.viewBox);
      const g = layer.staticGroup;
      g.replaceChildren();

      for (const halo of model.tessituraHalos) {
        g.appendChild(
          svgEl("circle", {
            class: "jiwa-tessitura-halo",
            "data-lint-halo": halo.id,
            cx: halo.cx,
            cy: halo.cy,
            r: halo.r,
            fill: "#FFFBEB",
            "fill-opacity": 0.45,
            stroke: "#F59E0B",
            "stroke-width": 2,
          }),
        );
      }

      for (const stem of model.shadowStems) {
        g.appendChild(
          svgEl("rect", {
            class: "jiwa-shadow-stem",
            x: stem.x - 1,
            y: stem.yTop,
            width: 2,
            height: Math.max(2, stem.yBottom - stem.yTop),
            fill: "#2563EB",
            opacity: stem.opacity,
          }),
        );
      }

      for (const rect of model.selectionRects) {
        g.appendChild(
          svgEl("rect", {
            class: "jiwa-selection-rect",
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            rx: 4,
            fill: "#2563EB",
            "fill-opacity": 0.14,
            stroke: "#2563EB",
            "stroke-width": 1.5,
          }),
        );
      }

      if (model.caret) {
        g.appendChild(
          svgEl("line", {
            class: "jiwa-caret",
            x1: model.caret.x,
            y1: model.caret.y1,
            x2: model.caret.x,
            y2: model.caret.y2,
            stroke: model.caret.isChordStack ? "#7C3AED" : "#2563EB",
            "stroke-width": 2.5,
          }),
        );
      }

      if (model.ghostSlot) {
        g.appendChild(
          svgEl("rect", {
            class: "jiwa-ghost-slot",
            x: model.ghostSlot.x,
            y: model.ghostSlot.y,
            width: model.ghostSlot.width,
            height: model.ghostSlot.height,
            fill: "none",
            stroke: "#2563EB",
            "stroke-dasharray": "4 3",
          }),
        );
      }

      if (model.overflowBox) {
        g.appendChild(
          svgEl("rect", {
            class: "jiwa-overflow-box",
            x: model.overflowBox.x,
            y: model.overflowBox.y,
            width: model.overflowBox.width,
            height: model.overflowBox.height,
            fill: "#F59E0B",
            "fill-opacity": 0.25,
            stroke: "#F59E0B",
          }),
        );
      }

      for (const line of model.voiceLeadingHairlines) {
        const pts = line.points.map((p) => `${p.x},${p.y}`).join(" ");
        g.appendChild(
          svgEl("polyline", {
            class: "jiwa-lint-hairline",
            "data-lint-hairline": line.id,
            points: pts,
            fill: "none",
            stroke: "#DC2626",
            "stroke-width": 1.75,
            "stroke-dasharray": "4 3",
          }),
        );
      }

      for (const loopBracket of model.loopBrackets) {
        g.appendChild(
          svgEl("rect", {
            class: "jiwa-loop-bracket",
            x: loopBracket.x1,
            y: loopBracket.y - 1.5,
            width: Math.max(2, loopBracket.x2 - loopBracket.x1),
            height: 3,
            fill: "#2563EB",
          }),
        );
      }

      this.updatePlayhead(model.playhead);
    }
  }

  public updatePlayhead(geometry: PlayheadGeometry | null): void {
    for (const [pageIdx, layer] of this.pageLayers.entries()) {
      if (!geometry || geometry.pageIndex !== pageIdx) {
        layer.playhead.setAttribute("visibility", "hidden");
        continue;
      }
      layer.playhead.setAttribute("x1", String(geometry.x));
      layer.playhead.setAttribute("x2", String(geometry.x));
      layer.playhead.setAttribute("y1", String(geometry.y1));
      layer.playhead.setAttribute("y2", String(geometry.y2));
      layer.playhead.setAttribute("stroke", geometry.isPaused ? "#F59E0B" : "#2563EB");
      if (geometry.isPaused) {
        layer.playhead.setAttribute("stroke-dasharray", "5 4");
      } else {
        layer.playhead.removeAttribute("stroke-dasharray");
      }
      layer.playhead.setAttribute("visibility", "visible");
    }
  }
}
