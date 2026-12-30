import type { PageOverlayModel, PlayheadGeometry } from "../domain/overlayProjector";

const SVG_NS = "http://www.w3.org/2000/svg";

export type PulsePhase = "a" | "b";

export function selectActivePlayhead(models: readonly PageOverlayModel[]): PlayheadGeometry | null {
  for (const model of models) {
    if (model.playhead) return model.playhead;
  }
  return null;
}

export function nextPulsePhase(
  prevOnsetKey: string | null,
  prevPhase: PulsePhase,
  nextOnsetKey: string | undefined,
): { readonly onsetKey: string | null; readonly phase: PulsePhase; readonly changed: boolean } {
  if (!nextOnsetKey) {
    return { onsetKey: prevOnsetKey, phase: prevPhase, changed: false };
  }
  if (prevOnsetKey === nextOnsetKey) {
    return { onsetKey: prevOnsetKey, phase: prevPhase, changed: false };
  }
  const phase: PulsePhase = prevPhase === "a" ? "b" : "a";
  return { onsetKey: nextOnsetKey, phase, changed: true };
}

interface PageLayer {
  readonly svg: SVGSVGElement;
  readonly barGlow: SVGRectElement;
  readonly staticGroup: SVGGElement;
  readonly playhead: SVGLineElement;
  lastOnsetKey: string | null;
  pulsePhase: PulsePhase;
}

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
 * Unified-viewBox <svg class="jiwa-overlay"> renderer with 0-reflow beat-pulse playhead and active-bar glow.
 */
export class SvgOverlayRenderer {
  private readonly pageLayers = new Map<number, PageLayer>();

  public attachPage(pageIndex: number, container: HTMLElement, viewBox: string): void {
    const svg = svgEl("svg", { class: "jiwa-overlay", viewBox, "aria-hidden": "true" });
    svg.style.pointerEvents = "none";
    const barGlow = svgEl("rect", {
      class: "jiwa-active-bar-glow",
      "data-testid": "active-bar-glow",
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      rx: 4,
      visibility: "hidden",
    });
    const staticGroup = svgEl("g", { class: "jiwa-overlay-static" });
    const playhead = svgEl("line", {
      class: "jiwa-playhead",
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 0,
      stroke: "var(--accent-cta)",
      "stroke-width": 2,
      visibility: "hidden",
    });
    svg.append(barGlow, staticGroup, playhead);
    container.appendChild(svg);
    this.pageLayers.set(pageIndex, {
      svg,
      barGlow,
      staticGroup,
      playhead,
      lastOnsetKey: null,
      pulsePhase: "a",
    });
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

      if (model.ghostDiff) {
        const gd = model.ghostDiff;
        if (gd.markers.length > 0 || gd.removedMeasures.length > 0 || gd.appendedStub !== null) {
          const diffGroup = svgEl("g", { class: "jiwa-ghost-diff" });

          for (const rm of gd.removedMeasures) {
            diffGroup.appendChild(
              svgEl("rect", {
                class: "jiwa-ghost-removed-measure",
                x: rm.x,
                y: rm.y,
                width: rm.width,
                height: rm.height,
                fill: "#DC2626",
                "fill-opacity": 0.12,
                stroke: "#DC2626",
                "stroke-width": 1.25,
                "stroke-dasharray": "4 3",
              }),
            );
            diffGroup.appendChild(
              svgEl("line", {
                class: "jiwa-ghost-removed-strike",
                x1: rm.x,
                y1: rm.y,
                x2: rm.x + rm.width,
                y2: rm.y + rm.height,
                stroke: "#DC2626",
                "stroke-width": 1.5,
                "stroke-opacity": 0.65,
              }),
            );
          }

          for (const marker of gd.markers) {
            for (const ledger of marker.ledgerLines) {
              diffGroup.appendChild(
                svgEl("line", {
                  class: `jiwa-ghost-ledger jiwa-ghost-ledger--${marker.status}`,
                  x1: ledger.x1,
                  x2: ledger.x2,
                  y1: ledger.y,
                  y2: ledger.y,
                  "stroke-width": 1.25,
                }),
              );
            }
            diffGroup.appendChild(
              svgEl("ellipse", {
                class: `jiwa-ghost-note jiwa-ghost-note--${marker.status}`,
                cx: marker.cx,
                cy: marker.cy,
                rx: marker.rx || 5.5,
                ry: marker.ry || 4,
                "fill-opacity": 0.45,
                "stroke-width": 1.5,
              }),
            );
          }

          if (gd.appendedStub) {
            const stub = gd.appendedStub;
            diffGroup.appendChild(
              svgEl("rect", {
                class: "jiwa-ghost-appended-stub",
                x: stub.x,
                y: stub.y,
                width: stub.width,
                height: stub.height,
                rx: 4,
                fill: "#059669",
                "fill-opacity": 0.08,
                stroke: "#059669",
                "stroke-width": 1.5,
                "stroke-dasharray": "5 4",
              }),
            );
            const label = svgEl("text", {
              class: "jiwa-ghost-appended-label",
              x: stub.x + stub.width / 2,
              y: stub.y + stub.height / 2 + 4,
              "text-anchor": "middle",
              "font-size": 12,
              fill: "#059669",
            });
            label.textContent = stub.label;
            diffGroup.appendChild(label);
          }

          g.appendChild(diffGroup);
        }
      }

    }

    // Resolve active playhead once after updating all pages so later null-playhead pages never wipe page 0.
    this.updatePlayhead(selectActivePlayhead(models));
  }

  public updatePlayhead(geometry: PlayheadGeometry | null): void {
    for (const [pageIdx, layer] of this.pageLayers.entries()) {
      if (!geometry || geometry.pageIndex !== pageIdx) {
        layer.playhead.setAttribute("visibility", "hidden");
        layer.barGlow.setAttribute("visibility", "hidden");
        layer.lastOnsetKey = null;
        layer.playhead.classList.remove("jiwa-playhead--pulse-a", "jiwa-playhead--pulse-b");
        continue;
      }

      layer.playhead.setAttribute("x1", String(geometry.x));
      layer.playhead.setAttribute("x2", String(geometry.x));
      layer.playhead.setAttribute("y1", String(geometry.y1));
      layer.playhead.setAttribute("y2", String(geometry.y2));
      layer.playhead.setAttribute("stroke", geometry.isPaused ? "var(--lint-amber)" : "var(--accent-cta)");
      if (geometry.isPaused) {
        layer.playhead.setAttribute("stroke-dasharray", "5 4");
      } else {
        layer.playhead.removeAttribute("stroke-dasharray");
      }
      layer.playhead.setAttribute("visibility", "visible");

      if (geometry.barGlow) {
        layer.barGlow.setAttribute("x", String(geometry.barGlow.x));
        layer.barGlow.setAttribute("y", String(geometry.barGlow.y));
        layer.barGlow.setAttribute("width", String(geometry.barGlow.width));
        layer.barGlow.setAttribute("height", String(geometry.barGlow.height));
        layer.barGlow.setAttribute("visibility", "visible");
      } else {
        layer.barGlow.setAttribute("visibility", "hidden");
      }

      const next = nextPulsePhase(layer.lastOnsetKey, layer.pulsePhase, geometry.onsetKey);
      layer.lastOnsetKey = next.onsetKey;
      layer.pulsePhase = next.phase;
      if (next.changed && !geometry.isPaused) {
        const activeClass = next.phase === "a" ? "jiwa-playhead--pulse-a" : "jiwa-playhead--pulse-b";
        const inactiveClass = next.phase === "a" ? "jiwa-playhead--pulse-b" : "jiwa-playhead--pulse-a";
        layer.playhead.classList.remove(inactiveClass);
        layer.playhead.classList.add(activeClass);
      } else if (geometry.isPaused) {
        layer.playhead.classList.remove("jiwa-playhead--pulse-a", "jiwa-playhead--pulse-b");
      }
    }
  }
}
