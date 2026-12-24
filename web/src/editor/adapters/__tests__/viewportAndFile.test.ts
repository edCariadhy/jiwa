// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { RenderedScore } from "../../../contracts";
import { BrowserFileAdapter } from "../browserFileAdapter";
import { SheetViewport } from "../sheetViewport";

function makeRendered(): RenderedScore {
  return {
    pages: [{ pageIndex: 0, viewBox: "0 0 1000 400", width: 1000, height: 400, svgMarkup: "<svg></svg>" }],
    events: new Map([
      [
        "e1",
        {
          eventId: "e1",
          partId: "p1",
          staffId: "s1",
          voiceId: "v1",
          measureId: "m1",
          staffN: 1,
          layerN: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 100, y: 50, width: 20, height: 30 },
          anchorX: 110,
          noteheadCenterY: 65,
          staffTop: 40,
          staffBottom: 80,
        },
      ],
    ]),
    measures: new Map([
      [
        "m1",
        {
          measureId: "m1",
          measureNumber: 1,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 50, y: 40, width: 200, height: 100 },
          contentStartX: 70,
          contentEndX: 250,
          mNumBBox: { x: 50, y: 15, width: 24, height: 16 },
          staffTop: 40,
          staffBottom: 140,
        },
      ],
      [
        "m2",
        {
          measureId: "m2",
          measureNumber: 2,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x: 250, y: 40, width: 200, height: 100 },
          contentStartX: 260,
          contentEndX: 450,
          mNumBBox: { x: 250, y: 15, width: 24, height: 16 },
          staffTop: 40,
          staffBottom: 140,
        },
      ],
    ]),
    staves: [],
    systems: [],
    staffNByStaffId: new Map([["s1", 1]]),
    renderDurationMs: 2,
  };
}

describe("SheetViewport, SvgOverlayRenderer & BrowserFileAdapter (EUI-7)", () => {
  it("sets data-spotlight-staff with 0 SVG remounts and keeps pointer-events: none on overlays", () => {
    const dispatch = vi.fn();
    const viewport = new SheetViewport({ dispatch });
    viewport.mountPages(makeRendered());

    const pageEl = viewport.root.querySelector(".jiwa-page") as HTMLDivElement;
    const overlaySvg = pageEl.querySelector("svg.jiwa-overlay") as SVGSVGElement;
    expect(overlaySvg.getAttribute("viewBox")).toBe("0 0 1000 400");
    expect(overlaySvg.style.pointerEvents).toBe("none");

    viewport.setSpotlightStaff(2);
    expect(viewport.root.getAttribute("data-spotlight-staff")).toBe("2");
    expect(viewport.root.querySelector(".jiwa-page")).toBe(pageEl);

    viewport.updatePlayhead({ pageIndex: 0, x: 150, y1: 28, y2: 152, isPaused: false });
    const playhead = overlaySvg.querySelector(".jiwa-playhead")!;
    expect(playhead.getAttribute("x1")).toBe("150");
    expect(playhead.getAttribute("visibility")).toBe("visible");
  });

  it("drags mNumBBox to emit SetLoopBracket and manages beforeunload guard", () => {
    const dispatch = vi.fn();
    const viewport = new SheetViewport({ dispatch });
    viewport.mountPages(makeRendered());
    const pageEl = viewport.root.querySelector(".jiwa-page") as HTMLDivElement;
    vi.spyOn(pageEl, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 400,
      right: 1000,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    pageEl.dispatchEvent(new MouseEvent("pointerdown", { clientX: 58, clientY: 20, bubbles: true }));
    pageEl.dispatchEvent(new MouseEvent("pointerup", { clientX: 258, clientY: 20, bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SetLoopBracket",
      loop: { startMeasureIndex: 0, endMeasureIndex: 1 },
    });

    const files = new BrowserFileAdapter();
    files.setDirtyUnloadGuard(true);
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    files.dispose();
  });
});
