// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { SvgDomGeometryExtractor } from "../adapters/svgDomGeometryExtractor";

interface FakeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FakeMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  inverse(): FakeMatrix;
  multiply(other: FakeMatrix): FakeMatrix;
}

function makeMatrix(a: number, d: number, e: number, f: number): FakeMatrix {
  return {
    a,
    b: 0,
    c: 0,
    d,
    e,
    f,
    inverse() {
      return makeMatrix(1 / a, 1 / d, -e / a, -f / d);
    },
    multiply(other: FakeMatrix) {
      return makeMatrix(a * other.a, d * other.d, a * other.e + e, d * other.f + f);
    },
  };
}

describe("SvgDomGeometryExtractor (Page-CTM & Per-Staff Cached)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("caches page CTM in O(1) calls, caches per-(system,staffN) bounds, extracts 2-layer/multistaff/mNum/noteheadCenterY, and disposes cleanly", () => {
    const svgMarkup = `
      <svg viewBox="0 0 920 320" xmlns="http://www.w3.org/2000/svg">
        <svg class="definition-scale" viewBox="0 0 23000 8000">
          <g class="page-margin">
            <g class="system">
              <g id="m_1" class="measure" data-n="1">
                <g class="mNum"><text x="50" y="300">1</text></g>
                <g class="staff" data-n="1">
                  <path d="M0 500 L5000 500" />
                  <path d="M0 700 L5000 700" />
                  <path d="M0 900 L5000 900" />
                  <path d="M0 1100 L5000 1100" />
                  <path d="M0 1300 L5000 1300" />
                  <g class="layer" data-n="1">
                    <g id="e_1" class="note">
                      <g class="accid"></g>
                      <g class="notehead"></g>
                    </g>
                    <g id="e_2" class="rest"></g>
                  </g>
                  <g class="layer" data-n="2">
                    <g id="e_3" class="note">
                      <g class="notehead"></g>
                    </g>
                  </g>
                </g>
                <g class="staff" data-n="2">
                  <path d="M0 2000 L5000 2000" />
                  <path d="M0 2200 L5000 2200" />
                  <path d="M0 2400 L5000 2400" />
                  <path d="M0 2600 L5000 2600" />
                  <path d="M0 2800 L5000 2800" />
                  <g class="layer" data-n="1">
                    <g id="e_4" class="note">
                      <g class="notehead"></g>
                    </g>
                  </g>
                </g>
                <g class="barLine"><path d="M4980 500 L4980 2800" /></g>
              </g>
              <g id="m_2" class="measure" data-n="2">
                <g class="mNum"><text x="5050" y="300">2</text></g>
                <g class="staff" data-n="1">
                  <path d="M5000 500 L10000 500" />
                  <path d="M5000 700 L10000 700" />
                  <path d="M5000 900 L10000 900" />
                  <path d="M5000 1100 L10000 1100" />
                  <path d="M5000 1300 L10000 1300" />
                  <g class="layer" data-n="1">
                    <g id="e_5" class="mRest"></g>
                  </g>
                </g>
                <g class="staff" data-n="2">
                  <path d="M5000 2000 L10000 2000" />
                  <path d="M5000 2200 L10000 2200" />
                  <path d="M5000 2400 L10000 2400" />
                  <path d="M5000 2600 L10000 2600" />
                  <path d="M5000 2800 L10000 2800" />
                  <g class="layer" data-n="1">
                    <g id="e_6" class="mRest"></g>
                  </g>
                </g>
                <g class="barLine"><path d="M9980 500 L9980 2800" /></g>
              </g>
            </g>
          </g>
        </svg>
      </svg>
    `;

    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();
      const origCreate = document.createElement.bind(document);
      let hostRef: HTMLDivElement | null = null;
      document.createElement = ((tag: string) => {
        const el = origCreate(tag);
        if (tag === "div") hostRef = el as HTMLDivElement;
        return el;
      }) as typeof document.createElement;

      const rootCtm = makeMatrix(2, 2, 100, 50);
      const innerCtm = makeMatrix(0.08, 0.08, 140, 70);
      let ctmCallCount = 0;

      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = function (this: SVGElement) {
        ctmCallCount += 1;
        if (this.tagName.toLowerCase() === "svg" && !this.classList.contains("definition-scale")) {
          return rootCtm;
        }
        return innerCtm;
      };
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        if (this.classList.contains("system")) return { x: 0, y: 300, width: 10000, height: 2500 };
        if (this.id === "m_1") return { x: 0, y: 500, width: 5000, height: 2300 };
        if (this.id === "m_2") return { x: 5000, y: 500, width: 5000, height: 2300 };
        if (this.classList.contains("mNum")) {
          const isM2 = this.closest("#m_2") !== null;
          return { x: isM2 ? 5050 : 50, y: 250, width: 200, height: 150 };
        }
        if (this.classList.contains("staff")) {
          const x = this.closest("#m_2") ? 5000 : 0;
          const staffN = this.getAttribute("data-n");
          return { x, y: staffN === "2" ? 2000 : 500, width: 5000, height: 800 };
        }
        if (this.tagName.toLowerCase() === "path") {
          const d = this.getAttribute("d") ?? "";
          const match = d.match(/M(\d+) (\d+)/);
          const x = match ? Number(match[1]) : 0;
          const y = match ? Number(match[2]) : 500;
          return { x, y, width: 5000, height: 0 };
        }
        if (this.classList.contains("barLine")) {
          const isM2 = this.closest("#m_2") !== null;
          return { x: isM2 ? 9980 : 4980, y: 500, width: 20, height: 2300 };
        }
        if (this.id === "e_1") return { x: 1000, y: 700, width: 500, height: 600 };
        if (this.id === "e_3") return { x: 1100, y: 900, width: 400, height: 500 };
        if (this.id === "e_4") return { x: 1000, y: 2200, width: 500, height: 600 };
        if (this.classList.contains("notehead")) {
          const parentId = this.parentElement?.id;
          if (parentId === "e_1") return { x: 1250, y: 850, width: 250, height: 200 };
          if (parentId === "e_3") return { x: 1200, y: 1050, width: 250, height: 200 };
          if (parentId === "e_4") return { x: 1250, y: 2350, width: 250, height: 200 };
        }
        if (this.id === "e_2") return { x: 2500, y: 800, width: 300, height: 250 };
        if (this.id === "e_5") return { x: 7000, y: 700, width: 400, height: 200 };
        if (this.id === "e_6") return { x: 7000, y: 2200, width: 400, height: 200 };
        return { x: 0, y: 0, width: 100, height: 100 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 3);

        expect(hostRef).not.toBeNull();
        expect(hostRef!.style.visibility).toBe("hidden");
        expect(hostRef!.style.display).not.toBe("none");

        // O(1) CTM queries per page (1 rootSvg + 1 page-margin = 2 calls total)
        expect(ctmCallCount).toBeLessThanOrEqual(2);

        expect(raw.viewBox).toBe("0 0 920 320");
        expect(raw.systemCount).toBe(1);
        expect(raw.systems).toHaveLength(1);
        expect(raw.systems[0]).toMatchObject({
          systemIndex: 3,
          firstMeasureId: "m_1",
          lastMeasureId: "m_2",
        });

        expect(raw.staves).toHaveLength(2);
        expect(raw.staves[0]).toMatchObject({
          staffN: 1,
          systemIndex: 3,
          staffTop: 500 * 0.04 + 10,
          staffBottom: 1300 * 0.04 + 10,
          leftX: 20,
          rightX: 10000 * 0.04 + 20,
        });
        expect(raw.staves[1]).toMatchObject({
          staffN: 2,
          systemIndex: 3,
          staffTop: 2000 * 0.04 + 10,
          staffBottom: 2800 * 0.04 + 10,
        });

        const e1 = raw.events.find((e) => e.eventId === "e_1")!;
        expect(e1.staffN).toBe(1);
        expect(e1.layerN).toBe(1);
        expect(e1.anchorX).toBeCloseTo(75, 5);
        expect(e1.noteheadCenterY).toBeCloseTo(950 * 0.04 + 10, 5);

        const e3 = raw.events.find((e) => e.eventId === "e_3")!;
        expect(e3.staffN).toBe(1);
        expect(e3.layerN).toBe(2);

        const e4 = raw.events.find((e) => e.eventId === "e_4")!;
        expect(e4.staffN).toBe(2);
        expect(e4.layerN).toBe(1);
        expect(e4.staffTop).toBeCloseTo(2000 * 0.04 + 10, 5);
        expect(e4.staffBottom).toBeCloseTo(2800 * 0.04 + 10, 5);

        const m1 = raw.measures.find((m) => m.measureId === "m_1")!;
        expect(m1.mNumBBox).not.toBeNull();
        expect(m1.contentStartX).toBeCloseTo(60, 5);
        expect(m1.contentEndX).toBeCloseTo(4990 * 0.04 + 20, 5);
        expect(m1.staffTop).toBeCloseTo(500 * 0.04 + 10, 5);
        expect(m1.staffBottom).toBeCloseTo(2800 * 0.04 + 10, 5);

        extractor.dispose();
        expect(document.querySelector("[data-jiwa-engraver-host]")).toBeNull();
      } finally {
        document.createElement = origCreate;
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });

  it("extracts 4 layers, indexes g.chord 1:1 excluding nested g.note, and computes notehead-centered chord anchors (F-10A, F-10N1, M-19)", () => {
    const svgMarkup = `
      <svg viewBox="0 0 920 320" xmlns="http://www.w3.org/2000/svg">
        <svg class="definition-scale" viewBox="0 0 23000 8000">
          <g class="page-margin">
            <g class="system">
              <g id="m_1" class="measure" data-n="1">
                <g class="mNum"><text x="50" y="300">1</text></g>
                <g class="staff" data-n="1">
                  <path d="M0 500 L5000 500" />
                  <path d="M0 1300 L5000 1300" />
                  <g class="layer" data-n="1">
                    <g id="e_ch" class="chord">
                      <g class="stem"></g>
                      <g id="e_ch__p0" class="note"><g class="notehead nh0"></g></g>
                      <g id="e_ch__p1" class="note"><g class="notehead nh1"></g></g>
                    </g>
                  </g>
                  <g class="layer" data-n="2">
                    <g id="e_v2" class="rest"></g>
                  </g>
                  <g class="layer" data-n="3">
                    <g id="e_v3" class="rest"></g>
                  </g>
                  <g class="layer" data-n="4">
                    <g id="e_v4" class="note"><g class="notehead nh4"></g></g>
                  </g>
                </g>
                <g class="barLine"><path d="M4980 500 L4980 1300" /></g>
              </g>
            </g>
          </g>
        </svg>
      </svg>
    `;

    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();
      const rootCtm = makeMatrix(1, 1, 0, 0);
      const innerCtm = makeMatrix(1, 1, 0, 0);
      let ctmCalls = 0;

      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = function (this: SVGElement) {
        ctmCalls += 1;
        return this.tagName.toLowerCase() === "svg" && !this.classList.contains("definition-scale")
          ? rootCtm
          : innerCtm;
      };
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        if (this.id === "e_ch") return { x: 80, y: 10, width: 200, height: 300 }; // Tall stem + wide accid
        if (this.classList.contains("nh0")) return { x: 100, y: 100, width: 20, height: 10 }; // centerY = 105
        if (this.classList.contains("nh1")) return { x: 120, y: 140, width: 20, height: 10 }; // centerY = 145
        if (this.classList.contains("nh4")) return { x: 105, y: 120, width: 20, height: 10 };
        if (this.classList.contains("staff")) return { x: 0, y: 50, width: 500, height: 120 };
        if (this.tagName.toLowerCase() === "path") {
          const d = this.getAttribute("d") ?? "";
          const y = d.includes("1300") ? 170 : 50;
          return { x: 0, y, width: 500, height: 0 };
        }
        return { x: 100, y: 50, width: 40, height: 20 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 0);
        expect(ctmCalls).toBeLessThanOrEqual(2);
        expect(raw.events.map((e) => e.eventId)).toEqual(["e_ch", "e_v2", "e_v3", "e_v4"]);
        expect(raw.events.some((e) => e.eventId.includes("__p"))).toBe(false);
        expect(raw.events.map((e) => e.layerN)).toEqual([1, 2, 3, 4]);

        const ch = raw.events[0]!;
        // anchorX = (minLeft=100 + maxRight=140) / 2 = 120
        expect(ch.anchorX).toBeCloseTo(120, 5);
        // noteheadCenterY = (minCenterY=105 + maxCenterY=145) / 2 = 125 (ignores tall stem bbox!)
        expect(ch.noteheadCenterY).toBeCloseTo(125, 5);

        // DOM g.note markup remains completely intact in svgMarkup
        expect(raw.svgMarkup).toContain('id="e_ch__p0"');
        expect(raw.svgMarkup).toContain('id="e_ch__p1"');

        extractor.dispose();
      } finally {
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });

  it("ignores g.artic, g.fermata, g.trill, g.turn, and g.mordent in both g.measure and g.layer and preserves notehead anchors (F-10N1, F-10N2, M-20)", () => {
    const svgMarkup = `
      <svg viewBox="0 0 920 320" xmlns="http://www.w3.org/2000/svg">
        <svg class="definition-scale" viewBox="0 0 23000 8000">
          <g class="page-margin">
            <g class="system">
              <g id="m_1" class="measure" data-n="1">
                <g class="mNum"><text x="50" y="300">1</text></g>
                <g class="staff" data-n="1">
                  <path d="M0 500 L5000 500" />
                  <path d="M0 1300 L5000 1300" />
                  <g class="layer" data-n="1">
                    <g id="e_n1" class="note">
                      <g class="notehead nh_n1"></g>
                      <g id="ar_e_n1" class="artic"></g>
                    </g>
                    <g id="e_c1" class="chord">
                      <g id="e_c1__p0" class="note"><g class="notehead nh_c0"></g></g>
                      <g id="e_c1__p1" class="note"><g class="notehead nh_c1"></g></g>
                      <g class="artic"></g>
                    </g>
                    <g id="e_r1" class="rest"></g>
                    <g id="fm_layer_defensive" class="fermata"></g>
                    <g id="tr_layer_defensive" class="trill"></g>
                    <g id="tu_layer_defensive" class="turn"></g>
                    <g id="mo_layer_defensive" class="mordent"></g>
                  </g>
                </g>
                <g id="fm_e_n1" class="fermata"></g>
                <g id="tr_e_n1" class="trill"></g>
                <g id="tu_e_c1" class="turn"></g>
                <g id="mo_e_c1" class="mordent"></g>
                <g id="fm_e_r1" class="fermata"></g>
                <g class="barLine"><path d="M4980 500 L4980 1300" /></g>
              </g>
            </g>
          </g>
        </svg>
      </svg>
    `;

    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();
      const rootCtm = makeMatrix(1, 1, 0, 0);
      const innerCtm = makeMatrix(1, 1, 0, 0);

      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = function (this: SVGElement) {
        return this.tagName.toLowerCase() === "svg" && !this.classList.contains("definition-scale")
          ? rootCtm
          : innerCtm;
      };
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        if (this.id === "e_n1") return { x: 40, y: 10, width: 80, height: 220 };
        if (this.classList.contains("nh_n1")) return { x: 50, y: 80, width: 20, height: 10 };
        if (this.id === "e_c1") return { x: 140, y: 10, width: 80, height: 240 };
        if (this.classList.contains("nh_c0")) return { x: 150, y: 70, width: 20, height: 10 };
        if (this.classList.contains("nh_c1")) return { x: 170, y: 110, width: 20, height: 10 };
        if (this.classList.contains("staff")) return { x: 0, y: 50, width: 500, height: 120 };
        if (this.tagName.toLowerCase() === "path") {
          const d = this.getAttribute("d") ?? "";
          const y = d.includes("1300") ? 170 : 50;
          return { x: 0, y, width: 500, height: 0 };
        }
        return { x: 240, y: 60, width: 24, height: 24 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 0);
        expect(raw.events.map((e) => e.eventId)).toEqual(["e_n1", "e_c1", "e_r1"]);
        expect(
          raw.events.some((e) => /^(fm_|tr_|tu_|mo_|ar_)/.test(e.eventId))
        ).toBe(false);

        const n1 = raw.events[0]!;
        expect(n1.anchorX).toBeCloseTo(60, 5);
        expect(n1.noteheadCenterY).toBeCloseTo(85, 5);

        const c1 = raw.events[1]!;
        expect(c1.anchorX).toBeCloseTo(170, 5);
        expect(c1.noteheadCenterY).toBeCloseTo(95, 5);

        extractor.dispose();
      } finally {
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });

  it("indexes grace note, grace chord, tuplet note/rest, and trailing Nachschlag 1:1 with zero tuplet wrapper pollution and monotonic anchorX (F-10A, M-20)", () => {
    const svgMarkup = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 240" width="800" height="240">
        <g class="page-margin">
          <g class="system">
            <g id="m_1" class="measure">
              <g class="staff">
                <path d="M0,500 L7000,500" />
                <path d="M0,1300 L7000,1300" />
                <g class="layer">
                  <g id="ev_g" class="note"><g class="notehead nh_g"></g></g>
                  <g id="ev_gc" class="chord">
                    <g id="ev_gc__p0" class="note"><g class="notehead nh_gc0"></g></g>
                    <g id="ev_gc__p1" class="note"><g class="notehead nh_gc1"></g></g>
                  </g>
                  <g id="ev_main" class="note"><g class="notehead nh_main"></g></g>
                  <g id="tup_wrap" class="tuplet">
                    <g id="tup_brk" class="tupletBracket"></g>
                    <g id="tup_num" class="tupletNum"></g>
                    <g class="beam">
                      <g id="ev_t1" class="note"><g class="notehead nh_t1"></g></g>
                      <g id="ev_t2" class="note"><g class="notehead nh_t2"></g></g>
                    </g>
                    <g id="ev_trest" class="rest"></g>
                  </g>
                  <g id="ev_trail" class="note"><g class="notehead nh_trail"></g></g>
                </g>
              </g>
            </g>
          </g>
        </g>
      </svg>
    `;

    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();
      const rootCtm = makeMatrix(1, 1, 0, 0);
      const innerCtm = makeMatrix(1, 1, 0, 0);

      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = function (this: SVGElement) {
        return this.tagName.toLowerCase() === "svg" && !this.classList.contains("definition-scale")
          ? rootCtm
          : innerCtm;
      };
      const boxes: Record<string, FakeBox> = {
        ev_g: { x: 20, y: 70, width: 12, height: 24 },
        nh_g: { x: 20, y: 80, width: 12, height: 8 },
        ev_gc: { x: 45, y: 60, width: 16, height: 38 },
        nh_gc0: { x: 45, y: 72, width: 14, height: 8 },
        nh_gc1: { x: 45, y: 86, width: 14, height: 8 },
        ev_main: { x: 80, y: 50, width: 18, height: 48 },
        nh_main: { x: 80, y: 78, width: 18, height: 10 },
        ev_t1: { x: 130, y: 50, width: 18, height: 48 },
        nh_t1: { x: 130, y: 78, width: 18, height: 10 },
        ev_t2: { x: 165, y: 50, width: 18, height: 48 },
        nh_t2: { x: 165, y: 78, width: 18, height: 10 },
        ev_trest: { x: 200, y: 65, width: 14, height: 22 },
        ev_trail: { x: 240, y: 70, width: 12, height: 24 },
        nh_trail: { x: 240, y: 80, width: 12, height: 8 },
      };
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        if (this.id && boxes[this.id]) return boxes[this.id]!;
        for (const key of Object.keys(boxes)) {
          if (key.startsWith("nh_") && this.classList.contains(key)) return boxes[key]!;
        }
        if (this.classList.contains("staff")) return { x: 0, y: 50, width: 500, height: 120 };
        if (this.tagName.toLowerCase() === "path") {
          const d = this.getAttribute("d") ?? "";
          return { x: 0, y: d.includes("1300") ? 170 : 50, width: 500, height: 0 };
        }
        return { x: 10, y: 40, width: 300, height: 140 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 0);
        expect(raw.events.map((e) => e.eventId)).toEqual([
          "ev_g",
          "ev_gc",
          "ev_main",
          "ev_t1",
          "ev_t2",
          "ev_trest",
          "ev_trail",
        ]);
        expect(raw.events.some((e) => /^(tup_|ev_gc__p)/.test(e.eventId))).toBe(false);

        for (let i = 1; i < raw.events.length; i++) {
          expect(raw.events[i]!.anchorX).toBeGreaterThan(raw.events[i - 1]!.anchorX);
        }
        extractor.dispose();
      } finally {
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });

  it("ignores g.ending/g.voltaBracket/g.barLine pollution and resolves contentEndX to rightmost g.barLine on dual-repeat bars (F-10N1, F-10N2, M-21)", () => {
    const svgMarkup = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 240" width="800" height="240">
        <g class="page-margin">
          <g class="system">
            <g id="ending_wrap" class="ending systemMilestone">
              <g id="volta_brk" class="voltaBracket"></g>
            </g>
            <g id="m_rep" class="measure" data-n="1">
              <g class="mNum"><text x="10" y="20">1</text></g>
              <g id="bl_left" class="barLine"><path d="M12 50 L12 170" /></g>
              <g class="staff" data-n="1">
                <path d="M12 50 L300 50" />
                <path d="M12 170 L300 170" />
                <g class="layer" data-n="1">
                  <g id="ev_r1" class="note"><g class="notehead nh_r1"></g></g>
                  <g id="ev_r2" class="rest"></g>
                </g>
              </g>
              <g id="bl_right" class="barLine"><path d="M294 50 L294 170" /></g>
            </g>
          </g>
        </g>
      </svg>
    `;

    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();
      const identity = makeMatrix(1, 1, 0, 0);
      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = () => identity;
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        if (this.id === "m_rep") return { x: 10, y: 40, width: 290, height: 140 };
        if (this.id === "bl_left") return { x: 12, y: 50, width: 6, height: 120 }; // center = 15
        if (this.id === "bl_right") return { x: 290, y: 50, width: 8, height: 120 }; // center = 294
        if (this.id === "ev_r1") return { x: 80, y: 70, width: 16, height: 32 };
        if (this.classList.contains("nh_r1")) return { x: 80, y: 80, width: 16, height: 10 };
        if (this.id === "ev_r2") return { x: 180, y: 75, width: 16, height: 22 };
        if (this.classList.contains("staff")) return { x: 12, y: 50, width: 288, height: 120 };
        if (this.tagName.toLowerCase() === "path") {
          const d = this.getAttribute("d") ?? "";
          return { x: 12, y: d.includes("170") ? 170 : 50, width: 288, height: 0 };
        }
        return { x: 10, y: 20, width: 14, height: 12 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 0);
        expect(raw.measures.map((m) => m.measureId)).toEqual(["m_rep"]);
        expect(raw.events.map((e) => e.eventId)).toEqual(["ev_r1", "ev_r2"]);
        expect(raw.events.some((e) => /^(ending_|volta_|bl_)/.test(e.eventId))).toBe(false);

        const m = raw.measures[0]!;
        expect(m.contentStartX).toBeCloseTo(80, 5);
        expect(m.contentEndX).toBeCloseTo(294, 5);
        expect(m.contentStartX).toBeLessThanOrEqual(m.contentEndX);
        extractor.dispose();
      } finally {
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });

  it("skips empty/zero-size and left-only g.barLine elements while keeping vertical zero-width right barlines (joplin m_1/m_18 regression)", () => {
    const svgMarkup = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 240" width="920" height="240">
        <g class="page-margin">
          <g class="system">
            <g id="m_empty_bl" class="measure" data-n="1">
              <g class="mNum"><text x="80" y="20">1</text></g>
              <g class="staff" data-n="1">
                <path d="M80 50 L245 50" />
                <path d="M80 170 L245 170" />
                <g class="layer" data-n="1">
                  <g id="ev_e1" class="note"><g class="notehead nh_e1"></g></g>
                </g>
              </g>
              <g id="bl_empty" class="barLine"></g>
            </g>
            <g id="m_left_only" class="measure" data-n="2">
              <g class="mNum"><text x="250" y="20">2</text></g>
              <g id="bl_left_only" class="barLine"><path d="M255 50 L255 170" /></g>
              <g class="staff" data-n="1">
                <path d="M255 50 L400 50" />
                <path d="M255 170 L400 170" />
                <g class="layer" data-n="1">
                  <g id="ev_e2" class="note"><g class="notehead nh_e2"></g></g>
                </g>
              </g>
              <g id="bl_empty_2" class="barLine"></g>
            </g>
            <g id="m_vert_right" class="measure" data-n="3">
              <g class="mNum"><text x="405" y="20">3</text></g>
              <g class="staff" data-n="1">
                <path d="M405 50 L560 50" />
                <path d="M405 170 L560 170" />
                <g class="layer" data-n="1">
                  <g id="ev_e3" class="note"><g class="notehead nh_e3"></g></g>
                </g>
              </g>
              <g id="bl_vert_right" class="barLine"><path d="M555 50 L555 170" /></g>
            </g>
          </g>
        </g>
      </svg>
    `;

    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();
      const identity = makeMatrix(1, 1, 20, 20);
      const rootCtm = makeMatrix(1, 1, 0, 0);
      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = function (this: SVGElement) {
        return this.tagName.toLowerCase() === "svg" ? rootCtm : identity;
      };
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        // Empty <g class="barLine"> returns origin 0,0,0,0 which projects to page margin (20, 20)
        if (this.id === "bl_empty" || this.id === "bl_empty_2") return { x: 0, y: 0, width: 0, height: 0 };
        if (this.id === "m_empty_bl") return { x: 60, y: 30, width: 165, height: 140 }; // right=245
        if (this.id === "ev_e1") return { x: 149, y: 70, width: 16, height: 32 }; // x=169
        if (this.classList.contains("nh_e1")) return { x: 149, y: 80, width: 16, height: 10 };
        if (this.id === "m_left_only") return { x: 230, y: 30, width: 150, height: 140 }; // right=400
        if (this.id === "bl_left_only") return { x: 235, y: 30, width: 8, height: 120 }; // center=259
        if (this.id === "ev_e2") return { x: 270, y: 70, width: 16, height: 32 }; // x=290
        if (this.classList.contains("nh_e2")) return { x: 270, y: 80, width: 16, height: 10 };
        if (this.id === "m_vert_right") return { x: 385, y: 30, width: 155, height: 140 }; // right=560
        if (this.id === "ev_e3") return { x: 420, y: 70, width: 16, height: 32 }; // x=440
        if (this.classList.contains("nh_e3")) return { x: 420, y: 80, width: 16, height: 10 };
        // Single vertical barline path has width=0, height=120 -> MUST be kept (center=555)
        if (this.id === "bl_vert_right") return { x: 535, y: 30, width: 0, height: 120 };
        if (this.classList.contains("staff")) return { x: 60, y: 30, width: 165, height: 120 };
        if (this.tagName.toLowerCase() === "path") {
          const d = this.getAttribute("d") ?? "";
          return { x: 60, y: d.includes("170") ? 150 : 30, width: 165, height: 0 };
        }
        return { x: 60, y: 0, width: 14, height: 12 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 0);
        const m1 = raw.measures.find((m) => m.measureId === "m_empty_bl")!;
        expect(m1.contentStartX).toBeCloseTo(169, 5);
        expect(m1.contentEndX).toBeCloseTo(245, 5);
        expect(m1.contentStartX).toBeLessThanOrEqual(m1.contentEndX);

        const m2 = raw.measures.find((m) => m.measureId === "m_left_only")!;
        expect(m2.contentStartX).toBeCloseTo(290, 5);
        expect(m2.contentEndX).toBeCloseTo(400, 5);
        expect(m2.contentStartX).toBeLessThanOrEqual(m2.contentEndX);

        const m3 = raw.measures.find((m) => m.measureId === "m_vert_right")!;
        expect(m3.contentStartX).toBeCloseTo(440, 5);
        expect(m3.contentEndX).toBeCloseTo(555, 5);
        expect(m3.contentStartX).toBeLessThanOrEqual(m3.contentEndX);

        extractor.dispose();
      } finally {
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });

  it("excludes child g.verse lyric boxes from note/chord event bboxes and queries live CTM for volta-start mNum", () => {
    const svgMarkup = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 300" width="800" height="300">
        <g class="page-margin">
          <g class="system">
            <g class="ending systemMilestone"><g class="voltaBracket"></g></g>
            <g id="m_volta" class="measure" data-n="11">
              <g id="mnum_11" class="mNum"><text x="100" y="30">11</text></g>
              <g class="staff" data-n="1">
                <path d="M80 60 L400 60" />
                <path d="M80 140 L400 140" />
                <g class="layer" data-n="1">
                  <g id="ev_sung" class="note">
                    <g class="notehead nh_sung"></g>
                    <g class="stem st_sung"></g>
                    <g class="verse v1"><g class="syl"><text>De-</text></g></g>
                    <g class="verse v2"><g class="syl"><text>serve</text></g></g>
                  </g>
                  <g id="ev_verse_only" class="note">
                    <g class="verse v_only"><g class="syl"><text>Oh</text></g></g>
                  </g>
                </g>
              </g>
              <g class="barLine"><path d="M398 60 L398 140" /></g>
            </g>
          </g>
        </g>
      </svg>
    `;

    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();
      const rootCtm = makeMatrix(1, 1, 0, 0);
      const marginCtm = makeMatrix(1, 1, 0, 0);
      const shiftedMNumCtm = makeMatrix(1, 1, 0, -24);
      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = function (this: SVGElement) {
        if (this.tagName.toLowerCase() === "svg") return rootCtm;
        if (this.id === "mnum_11") return shiftedMNumCtm;
        return marginCtm;
      };
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        if (this.id === "m_volta") return { x: 80, y: 30, width: 320, height: 220 };
        if (this.id === "mnum_11") return { x: 95, y: 36, width: 16, height: 12 };
        if (this.id === "ev_sung") return { x: 140, y: 70, width: 42, height: 160 }; // inflated by 2 verses below
        if (this.id === "ev_verse_only") return { x: 220, y: 90, width: 28, height: 120 };
        if (this.classList.contains("nh_sung")) return { x: 140, y: 86, width: 14, height: 10 };
        if (this.classList.contains("st_sung")) return { x: 140, y: 92, width: 2, height: 34 };
        if (this.classList.contains("v1")) return { x: 136, y: 175, width: 30, height: 16 };
        if (this.classList.contains("v2")) return { x: 134, y: 205, width: 42, height: 16 };
        if (this.classList.contains("v_only")) return { x: 220, y: 175, width: 28, height: 16 };
        if (this.classList.contains("staff")) return { x: 80, y: 60, width: 320, height: 80 };
        if (this.tagName.toLowerCase() === "path") {
          const d = this.getAttribute("d") ?? "";
          return { x: 80, y: d.includes("140") ? 140 : 60, width: 320, height: 0 };
        }
        return { x: 398, y: 60, width: 2, height: 80 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 0);
        const ev = raw.events.find((e) => e.eventId === "ev_sung")!;
        // Tight union of notehead (86..96) + stem (92..126) = y 86..126 (height 40), excluding verses at y=175..221!
        expect(ev.bbox.y).toBeCloseTo(86, 5);
        expect(ev.bbox.height).toBeCloseTo(40, 5);
        expect(ev.bbox.y + ev.bbox.height).toBeLessThan(150);

        const evFallback = raw.events.find((e) => e.eventId === "ev_verse_only")!;
        expect(evFallback.bbox).toEqual({ x: 220, y: 90, width: 28, height: 120 });

        const m = raw.measures.find((item) => item.measureId === "m_volta")!;
        // Volta-start mNum used live shifted CTM (36 - 24 = 12)
        expect(m.mNumBBox?.y).toBeCloseTo(12, 5);
        extractor.dispose();
      } finally {
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });
});
