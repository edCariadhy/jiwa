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
      return makeMatrix(
        a * other.a,
        d * other.d,
        a * other.e + e,
        d * other.f + f
      );
    },
  };
}

function attachSvgMetrics(
  el: Element,
  bbox: FakeBox,
  ctm: FakeMatrix
): void {
  Object.defineProperty(el, "getBBox", {
    configurable: true,
    value: () => bbox,
  });
  Object.defineProperty(el, "getScreenCTM", {
    configurable: true,
    value: () => ctm,
  });
}

describe("SvgDomGeometryExtractor", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("uses persistent visibility:hidden host, projects inner CTM coordinates to root viewBox, and disposes cleanly", () => {
    const svgMarkup = `
      <svg viewBox="0 0 920 200" xmlns="http://www.w3.org/2000/svg">
        <svg class="definition-scale" viewBox="0 0 23000 5000">
          <g class="page-margin">
            <g class="system">
              <g id="m_1" class="measure">
                <g class="staff">
                  <path d="M0 500 L5000 500" />
                  <path d="M0 700 L5000 700" />
                  <path d="M0 900 L5000 900" />
                  <path d="M0 1100 L5000 1100" />
                  <path d="M0 1300 L5000 1300" />
                  <g class="layer">
                    <g id="e_1" class="note">
                      <g class="accid"></g>
                      <g class="notehead"></g>
                    </g>
                    <g id="e_2" class="rest"></g>
                  </g>
                </g>
                <g class="barLine"><path d="M4980 500 L4980 1300" /></g>
              </g>
            </g>
            <g class="system">
              <g id="m_2" class="measure">
                <g class="staff">
                  <path d="M0 2500 L5000 2500" />
                  <path d="M0 2700 L5000 2700" />
                  <path d="M0 2900 L5000 2900" />
                  <path d="M0 3100 L5000 3100" />
                  <path d="M0 3300 L5000 3300" />
                  <g class="layer">
                    <g id="e_3" class="mRest"></g>
                  </g>
                </g>
                <g class="barLine"><path d="M4980 2500 L4980 3300" /></g>
              </g>
            </g>
          </g>
        </svg>
      </svg>
    `;

    // Install a deterministic DOMPoint polyfill if jsdom lacks it
    const prevDOMPoint = (globalThis as { DOMPoint?: unknown }).DOMPoint;
    (globalThis as { DOMPoint?: unknown }).DOMPoint = class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: FakeMatrix) {
        return { x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f };
      }
    };

    try {
      const extractor = new SvgDomGeometryExtractor();

      // Intercept innerHTML assignment by instrumenting elements after parser or overriding host creation
      const origCreate = document.createElement.bind(document);
      let hostRef: HTMLDivElement | null = null;
      document.createElement = ((tag: string) => {
        const el = origCreate(tag);
        if (tag === "div") {
          hostRef = el as HTMLDivElement;
        }
        return el;
      }) as typeof document.createElement;

      // Wrap rootSvg query by monkey-patching MutationObserver-free via prototype getScreenCTM on SVGElement
      const rootCtm = makeMatrix(2, 2, 100, 50); // screen = 2*root + (100, 50)
      // Inner CTM relative to root is 0.04 scale + (20, 10) offset -> screen = 0.08*inner + (140, 70)
      const innerCtm = makeMatrix(0.08, 0.08, 140, 70);

      // Attach default getBBox/getScreenCTM on SVGElement.prototype for test geometry
      const origSvgProto = SVGElement.prototype as unknown as Record<string, unknown>;
      const prevGetBBox = origSvgProto.getBBox;
      const prevGetScreenCTM = origSvgProto.getScreenCTM;

      origSvgProto.getScreenCTM = function (this: SVGElement) {
        if (this.tagName.toLowerCase() === "svg" && !this.classList.contains("definition-scale")) {
          return rootCtm;
        }
        return innerCtm;
      };
      origSvgProto.getBBox = function (this: SVGElement): FakeBox {
        if (this.id === "m_1") return { x: 0, y: 500, width: 5000, height: 800 };
        if (this.id === "m_2") return { x: 0, y: 2500, width: 5000, height: 800 };
        if (this.classList.contains("staff")) {
          const isSecond = this.closest("#m_2") !== null;
          return { x: 0, y: isSecond ? 2500 : 500, width: 5000, height: 800 };
        }
        if (this.tagName.toLowerCase() === "path") {
          if (this.closest(".barLine")) {
            const isSecond = this.closest("#m_2") !== null;
            return { x: 4980, y: isSecond ? 2500 : 500, width: 0, height: 800 };
          }
          const d = this.getAttribute("d") ?? "";
          const match = d.match(/M0 (\d+)/);
          const y = match ? Number(match[1]) : 500;
          return { x: 0, y, width: 5000, height: 0 };
        }
        if (this.classList.contains("barLine")) {
          const isSecond = this.closest("#m_2") !== null;
          return { x: 4980, y: isSecond ? 2500 : 500, width: 20, height: 800 };
        }
        if (this.id === "e_1") return { x: 1000, y: 700, width: 500, height: 600 };
        if (this.classList.contains("accid")) return { x: 1000, y: 750, width: 200, height: 300 };
        if (this.classList.contains("notehead")) return { x: 1250, y: 850, width: 250, height: 200 };
        if (this.id === "e_2") return { x: 2500, y: 800, width: 300, height: 250 };
        if (this.id === "e_3") return { x: 2000, y: 2700, width: 400, height: 200 };
        return { x: 0, y: 0, width: 100, height: 100 };
      };

      try {
        const raw = extractor.extractPageGeometry(0, svgMarkup, 5);

        // Verify host styling (never display: none)
        expect(hostRef).not.toBeNull();
        expect(hostRef!.style.visibility).toBe("hidden");
        expect(hostRef!.style.display).not.toBe("none");

        expect(raw.viewBox).toBe("0 0 920 200");
        expect(raw.systemCount).toBe(2);

        // e_1: bbox projected from (1000,700,500,600) by 0.04 + (20,10) => (60, 38, 20, 24)
        // anchorX comes from .notehead (1250 + 125 = 1375) * 0.04 + 20 = 75 (NOT bbox center 70!)
        const e1 = raw.events.find((e) => e.eventId === "e_1")!;
        expect(e1.systemIndex).toBe(5);
        expect(e1.bbox.x).toBeCloseTo(60, 5);
        expect(e1.bbox.y).toBeCloseTo(38, 5);
        expect(e1.bbox.width).toBeCloseTo(20, 5);
        expect(e1.bbox.height).toBeCloseTo(24, 5);
        expect(e1.anchorX).toBeCloseTo(75, 5);
        expect(e1.staffTop).toBeCloseTo(500 * 0.04 + 10, 5);
        expect(e1.staffBottom).toBeCloseTo(1300 * 0.04 + 10, 5);

        // m_1 contentEndX from .barLine center (4980 + 10 = 4990) * 0.04 + 20 = 219.6
        const m1 = raw.measures.find((m) => m.measureId === "m_1")!;
        expect(m1.systemIndex).toBe(5);
        expect(m1.contentEndX).toBeCloseTo(4990 * 0.04 + 20, 5);

        // m_2 and e_3 in second system have systemIndex = 6
        const e3 = raw.events.find((e) => e.eventId === "e_3")!;
        expect(e3.systemIndex).toBe(6);

        extractor.dispose();
        expect(document.querySelector("[data-jiwa-engraver-host]")).toBeNull();
      } finally {
        document.createElement = origCreate;
        origSvgProto.getBBox = prevGetBBox;
        origSvgProto.getScreenCTM = prevGetScreenCTM;
        attachSvgMetrics; // keep helper referenced if needed
      }
    } finally {
      (globalThis as { DOMPoint?: unknown }).DOMPoint = prevDOMPoint;
    }
  });
});
