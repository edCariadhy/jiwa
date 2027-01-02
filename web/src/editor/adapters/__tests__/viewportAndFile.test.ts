// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { RenderedScore } from "../../../contracts";
import { BrowserFileAdapter } from "../browserFileAdapter";
import { SheetViewport } from "../sheetViewport";
import { SvgOverlayRenderer } from "../svgOverlayRenderer";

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

  it("renders active-bar glow beneath static/playhead layers, alternates pulse-a/b on onsetKey, and fixes multi-page playhead wipe", () => {
    const page0 = document.createElement("div");
    const page1 = document.createElement("div");
    const renderer = new SvgOverlayRenderer();
    renderer.attachPage(0, page0, "0 0 1000 400");
    renderer.attachPage(1, page1, "0 0 1000 400");

    const svg0 = page0.querySelector("svg.jiwa-overlay")!;
    const svg1 = page1.querySelector("svg.jiwa-overlay")!;
    const children0 = Array.from(svg0.children).map((el) => el.getAttribute("class"));
    expect(children0).toEqual(["jiwa-active-bar-glow", "jiwa-overlay-static", "jiwa-playhead"]);

    const baseModel = {
      viewBox: "0 0 1000 400",
      selectionRects: [],
      shadowStems: [],
      caret: null,
      ghostSlot: null,
      overflowBox: null,
      tessituraHalos: [],
      voiceLeadingHairlines: [],
      loopBrackets: [],
    };

    // Page 0 has playhead while page 1 has playhead: null
    renderer.renderOverlays([
      {
        ...baseModel,
        pageIndex: 0,
        playhead: {
          pageIndex: 0,
          x: 120,
          y1: 20,
          y2: 200,
          isPaused: false,
          barGlow: { x: 80, y: 20, width: 180, height: 180 },
          onsetKey: "m1@0:e1",
        },
      },
      {
        ...baseModel,
        pageIndex: 1,
        playhead: null,
      },
    ]);

    const glow0 = svg0.querySelector('[data-testid="active-bar-glow"]')!;
    const playhead0 = svg0.querySelector(".jiwa-playhead")!;
    const playhead1 = svg1.querySelector(".jiwa-playhead")!;
    expect(playhead0.getAttribute("visibility")).toBe("visible");
    expect(playhead1.getAttribute("visibility")).toBe("hidden");
    expect(glow0.getAttribute("visibility")).toBe("visible");
    expect(glow0.getAttribute("x")).toBe("80");
    expect(glow0.getAttribute("width")).toBe("180");

    const firstPulse = playhead0.classList.contains("jiwa-playhead--pulse-a")
      ? "jiwa-playhead--pulse-a"
      : "jiwa-playhead--pulse-b";
    expect(playhead0.classList.contains(firstPulse)).toBe(true);

    // Same onsetKey does not flip pulse class
    renderer.updatePlayhead({
      pageIndex: 0,
      x: 120,
      y1: 20,
      y2: 200,
      isPaused: false,
      barGlow: { x: 80, y: 20, width: 180, height: 180 },
      onsetKey: "m1@0:e1",
    });
    expect(playhead0.classList.contains(firstPulse)).toBe(true);

    // New onsetKey flips pulse class without DOM reflow
    renderer.updatePlayhead({
      pageIndex: 0,
      x: 180,
      y1: 20,
      y2: 200,
      isPaused: false,
      barGlow: { x: 80, y: 20, width: 180, height: 180 },
      onsetKey: "m1@0:e2",
    });
    const otherPulse = firstPulse === "jiwa-playhead--pulse-a"
      ? "jiwa-playhead--pulse-b"
      : "jiwa-playhead--pulse-a";
    expect(playhead0.classList.contains(otherPulse)).toBe(true);
    expect(playhead0.classList.contains(firstPulse)).toBe(false);
  });

  it("dispatches OpenDirectionEditorById for g.dir/g.tempo/g.reh in Arrange, ignores in Rehearse, and ignores director note layer", () => {
    const dispatch = vi.fn();
    const viewport = new SheetViewport({ dispatch });
    const base = makeRendered();
    const rendered: RenderedScore = {
      ...base,
      pages: [{
        ...base.pages[0]!,
        svgMarkup: '<svg><g class="dir" id="dir_1"><text>pizz.</text></g><g class="tempo" id="dir_2"><text>rit.</text></g><g class="reh" id="dir_3"><text>A</text></g></svg>',
      }],
    };
    viewport.mountPages(rendered);
    const pageEl = viewport.root.querySelector(".jiwa-page") as HTMLDivElement;

    pageEl.querySelector("g.dir text")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    pageEl.querySelector("g.tempo text")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    pageEl.querySelector("g.reh text")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(dispatch).toHaveBeenNthCalledWith(1, { type: "OpenDirectionEditorById", spanId: "dir_1" });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: "OpenDirectionEditorById", spanId: "dir_2" });
    expect(dispatch).toHaveBeenNthCalledWith(3, { type: "OpenDirectionEditorById", spanId: "dir_3" });

    // Rehearse posture ignores direction clicks
    dispatch.mockClear();
    viewport.renderVisibility({ posture: "rehearse", score: null } as unknown as Parameters<typeof viewport.renderVisibility>[0]);
    expect(viewport.root.dataset.posture).toBe("rehearse");
    pageEl.querySelector("g.dir text")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(dispatch).not.toHaveBeenCalled();

    // Director note layer click never starts canvas selection drag
    viewport.renderVisibility({ posture: "arrange", score: null } as unknown as Parameters<typeof viewport.renderVisibility>[0]);
    const layer = document.createElement("div");
    layer.className = "jiwa-director-note-layer";
    pageEl.appendChild(layer);
    layer.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    expect(dispatch).not.toHaveBeenCalled();
  });
});
