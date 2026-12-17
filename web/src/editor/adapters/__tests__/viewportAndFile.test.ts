// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { EventHitBox, MeasureHitBox, PageRender, RenderedScore } from "../../../contracts";
import { BrowserFileAdapter } from "../browserFileAdapter";
import { SheetViewport } from "../sheetViewport";
import { SvgOverlayRenderer } from "../svgOverlayRenderer";

function makeMultiPageRendered(pageCount: number): RenderedScore {
  const pages: PageRender[] = [];
  const events = new Map<string, EventHitBox>();
  const measures = new Map<string, MeasureHitBox>();

  for (let p = 0; p < pageCount; p++) {
    pages.push({
      pageIndex: p,
      viewBox: "0 0 920 1200",
      width: 920,
      height: 1200,
      svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 1200"><g id="e_${p + 1}"></g></svg>`,
    });
    events.set(`e_${p + 1}`, {
      eventId: `e_${p + 1}`,
      measureId: `m_${p + 1}`,
      pageIndex: p,
      systemIndex: 0,
      bbox: { x: 100, y: 120, width: 16, height: 14 },
      anchorX: 108,
      staffTop: 100,
      staffBottom: 140,
    });
    measures.set(`m_${p + 1}`, {
      measureId: `m_${p + 1}`,
      pageIndex: p,
      systemIndex: 0,
      bbox: { x: 90, y: 100, width: 200, height: 40 },
      contentEndX: 290,
      staffTop: 100,
      staffBottom: 140,
    });
  }

  return { pages, events, measures, renderDurationMs: 10 };
}

describe("SheetViewport, SvgOverlayRenderer & BrowserFileAdapter", () => {
  it("synchronizes overlay viewBox with notation SVG and updates playhead in-place without node churn", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const renderer = new SvgOverlayRenderer(svg, "0 0 920 1200", 0);

    expect(svg.getAttribute("viewBox")).toBe("0 0 920 1200");
    const playheadGroup = svg.querySelector("g.jiwa-playhead")!;
    const line = playheadGroup.querySelector("line")!;
    const diamond = playheadGroup.querySelector("polygon")!;

    renderer.updatePlayhead({
      pageIndex: 0,
      x: 150,
      y1: 88,
      y2: 152,
      isPaused: false,
      diamondSize: 10,
    });
    expect(line.getAttribute("x1")).toBe("150");
    expect(line.getAttribute("stroke-dasharray")).toBeNull();
    expect(playheadGroup.getAttribute("display")).toBe("inline");

    renderer.updatePlayhead({
      pageIndex: 0,
      x: 220,
      y1: 88,
      y2: 152,
      isPaused: true,
      diamondSize: 10,
    });
    expect(svg.querySelector("g.jiwa-playhead")?.querySelector("line")).toBe(line);
    expect(svg.querySelector("g.jiwa-playhead")?.querySelector("polygon")).toBe(diamond);
    expect(line.getAttribute("x1")).toBe("220");
    expect(line.getAttribute("stroke-dasharray")).toBe("5 4");
  });

  it("virtualizes > 4 pages while mounting active overlay pages and supporting CTM hit-testing", () => {
    document.body.innerHTML = `<div id="desk"></div>`;
    const desk = document.getElementById("desk")!;
    const clicked: string[] = [];
    const viewport = new SheetViewport(desk, (eventId) => clicked.push(eventId));

    const rendered = makeMultiPageRendered(12); // e.g. 300-measure multi-page score
    viewport.mountPages(rendered);

    const canvas = viewport.getCanvasElement();
    expect(canvas.getAttribute("tabindex")).toBe("0");
    expect(canvas.getAttribute("role")).toBe("application");

    const pageNodes = desk.querySelectorAll(".jiwa-page");
    expect(pageNodes).toHaveLength(12);

    // Off-screen page 10 starts unmounted (placeholder only)
    expect(pageNodes[10]?.querySelector(".jiwa-notation-layer")?.innerHTML).toBe("");

    // Rendering an overlay on page 10 forces page 10 to mount immediately
    viewport.renderOverlays([
      {
        pageIndex: 10,
        viewBox: "0 0 920 1200",
        caret: { x: 108, y1: 90, y2: 150, serifHalfWidth: 3, isOverflow: false },
        lastEnteredHalo: null,
        ghostEnd: null,
        overflowBox: null,
        selectionPill: null,
        playhead: null,
      },
    ]);
    expect(pageNodes[10]?.querySelector(".jiwa-notation-layer svg")).not.toBeNull();
    expect(pageNodes[10]?.querySelector("svg.jiwa-overlay")?.getAttribute("viewBox")).toBe(
      "0 0 920 1200",
    );

    // Verify CTM pointer hit-testing
    const page0Svg = pageNodes[0]!.querySelector<SVGSVGElement>(".jiwa-notation-layer svg")!;
    (page0Svg as unknown as { createSVGPoint: () => unknown }).createSVGPoint = () => ({
      x: 0,
      y: 0,
      matrixTransform: () => ({ x: 108, y: 127 }),
    });
    (page0Svg as unknown as { getScreenCTM: () => unknown }).getScreenCTM = () => ({
      inverse: () => ({}),
    });

    pageNodes[0]!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 50 }));
    expect(clicked).toEqual(["e_1"]);

    viewport.dispose();
  });

  it("attaches and detaches window beforeunload guard strictly according to isDirty", () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const fileAdapter = new BrowserFileAdapter();

    fileAdapter.setDirtyUnloadGuard(true);
    expect(addSpy).toHaveBeenCalledWith("beforeunload", expect.any(Function));

    fileAdapter.setDirtyUnloadGuard(false);
    expect(removeSpy).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    fileAdapter.dispose();
  });

  it("wraps caret stem and serifs in a <g class='jiwa-caret jiwa-caret-overflow'> group for 2D visibility", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const renderer = new SvgOverlayRenderer(svg, "0 0 920 1200", 0);

    renderer.renderStatic({
      pageIndex: 0,
      viewBox: "0 0 920 1200",
      caret: { x: 150, y1: 28, y2: 76, serifHalfWidth: 6, isOverflow: true },
      lastEnteredHalo: null,
      ghostEnd: null,
      overflowBox: null,
      selectionPill: null,
      playhead: null,
    });

    const caretGroup = svg.querySelector("g.jiwa-caret.jiwa-caret-overflow");
    expect(caretGroup).not.toBeNull();
    expect(caretGroup?.querySelectorAll("line")).toHaveLength(3);
  });
});
