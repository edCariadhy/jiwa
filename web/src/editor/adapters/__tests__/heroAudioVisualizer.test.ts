// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroAudioSpectrumFrame } from "../heroAuditionController";
import {
  computeSyntheticBandEnergies,
  extractChoralBandEnergies,
  HeroAudioVisualizer,
  resolveSpotlightStyle,
} from "../heroAudioVisualizer";

interface RecordedDraw {
  alphas: number[];
  lineWidths: number[];
  strokeStyles: string[];
  fillStyles: string[];
  moves: number;
  lines: number;
  strokes: number;
  fills: number;
  cleared: number;
}

function createFakeCanvasContext(record: RecordedDraw): CanvasRenderingContext2D {
  let globalAlpha = 1;
  let lineWidth = 1;
  let strokeStyle: string | CanvasGradient | CanvasPattern = "#000000";
  let fillStyle: string | CanvasGradient | CanvasPattern = "#000000";

  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(() => {
      record.cleared += 1;
    }),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(() => {
      record.moves += 1;
    }),
    lineTo: vi.fn(() => {
      record.lines += 1;
    }),
    stroke: vi.fn(() => {
      record.alphas.push(globalAlpha);
      record.lineWidths.push(lineWidth);
      record.strokeStyles.push(String(strokeStyle));
      record.strokes += 1;
    }),
    fill: vi.fn(() => {
      record.fillStyles.push(String(fillStyle));
      record.fills += 1;
    }),
    get globalAlpha() {
      return globalAlpha;
    },
    set globalAlpha(val: number) {
      globalAlpha = val;
    },
    get lineWidth() {
      return lineWidth;
    },
    set lineWidth(val: number) {
      lineWidth = val;
    },
    get strokeStyle() {
      return strokeStyle;
    },
    set strokeStyle(val: string | CanvasGradient | CanvasPattern) {
      strokeStyle = val;
    },
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(val: string | CanvasGradient | CanvasPattern) {
      fillStyle = val;
    },
    set lineCap(_v: CanvasLineCap) {},
    set lineJoin(_v: CanvasLineJoin) {},
  } as unknown as CanvasRenderingContext2D;
}

describe("HeroAudioVisualizer", () => {
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }>;
  let nextRafId: number;
  let cancelRafMock: ReturnType<typeof vi.fn>;
  let requestRafMock: ReturnType<typeof vi.fn>;
  let mediaListeners: Set<(ev: { matches: boolean }) => void>;
  let reducedMotionMatches: boolean;
  let resizeCallbacks: Array<() => void>;
  let docHidden: boolean;
  let drawRecord: RecordedDraw;
  let getContextSpy: { mockRestore(): void; mockReturnValue(value: CanvasRenderingContext2D | null): unknown };
  let rectSpy: { mockRestore(): void };

  beforeEach(() => {
    rafQueue = [];
    nextRafId = 1;
    reducedMotionMatches = false;
    docHidden = false;
    mediaListeners = new Set();
    resizeCallbacks = [];
    drawRecord = {
      alphas: [],
      lineWidths: [],
      strokeStyles: [],
      fillStyles: [],
      moves: 0,
      lines: 0,
      strokes: 0,
      fills: 0,
      cleared: 0,
    };

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => docHidden,
    });

    requestRafMock = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    });
    cancelRafMock = vi.fn((id: number) => {
      rafQueue = rafQueue.filter((entry) => entry.id !== id);
    });
    vi.stubGlobal("requestAnimationFrame", requestRafMock);
    vi.stubGlobal("cancelAnimationFrame", cancelRafMock);

    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reducedMotionMatches : false,
      media: query,
      addEventListener: (_type: string, listener: (ev: { matches: boolean }) => void) => {
        mediaListeners.add(listener);
      },
      removeEventListener: (_type: string, listener: (ev: { matches: boolean }) => void) => {
        mediaListeners.delete(listener);
      },
      addListener: (listener: (ev: { matches: boolean }) => void) => {
        mediaListeners.add(listener);
      },
      removeListener: (listener: (ev: { matches: boolean }) => void) => {
        mediaListeners.delete(listener);
      },
      dispatchEvent: () => true,
    }));

    vi.stubGlobal(
      "ResizeObserver",
      class {
        private readonly cb: () => void;
        public constructor(cb: () => void) {
          this.cb = cb;
          resizeCallbacks.push(cb);
        }
        public observe(): void {}
        public disconnect(): void {
          resizeCallbacks = resizeCallbacks.filter((fn) => fn !== this.cb);
        }
      },
    );

    const fakeCtx = createFakeCanvasContext(drawRecord);
    getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(fakeCtx) as unknown as typeof getContextSpy;
    rectSpy = vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 600,
      bottom: 264,
      width: 600,
      height: 264,
      toJSON: () => ({}),
    });

    document.documentElement.style.setProperty("--v-soprano", "#1C88B5");
    document.documentElement.style.setProperty("--v-alto", "#F24C8B");
    document.documentElement.style.setProperty("--v-tenor", "#E59500");
    document.documentElement.style.setProperty("--v-bass", "#3C8254");
    document.documentElement.style.setProperty("--ink-primary", "#161748");
    document.documentElement.setAttribute("data-theme", "indigo");
  });

  afterEach(() => {
    getContextSpy.mockRestore();
    rectSpy.mockRestore();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("data-theme");
  });

  function flushOneFrame(tsMs: number): void {
    const entry = rafQueue.shift();
    if (!entry) return;
    entry.cb(tsMs);
  }

  function resetRecord(): void {
    drawRecord.alphas.length = 0;
    drawRecord.lineWidths.length = 0;
    drawRecord.strokeStyles.length = 0;
    drawRecord.fillStyles.length = 0;
    drawRecord.moves = 0;
    drawRecord.lines = 0;
    drawRecord.strokes = 0;
    drawRecord.fills = 0;
    drawRecord.cleared = 0;
  }

  it("extracts 4 SATB choral FFT bands using dynamic sampleRate / fftSize bin math", () => {
    const out = new Float32Array(4);
    const freq48 = new Uint8Array(128);
    // At 48000 Hz, fftSize 256 -> bin width = 187.5 Hz.
    // Bass 80-260Hz -> bin 0..1; Soprano 330-1800Hz -> bin 2..10
    freq48[0] = 0;
    freq48[1] = 255; // ~187.5 Hz (bass & tenor)
    freq48[7] = 255; // ~1312.5 Hz (soprano only)

    const frame48: HeroAudioSpectrumFrame = {
      frequencyData: freq48,
      timeDomainData: new Uint8Array(128).fill(128),
      sampleRate: 48_000,
      fftSize: 256,
    };

    expect(extractChoralBandEnergies(frame48, out)).toBe(true);
    // Order: [soprano, alto, tenor, bass]
    expect(out[3]).toBeGreaterThan(0.4); // bass strongly energized
    expect(out[0]).toBeGreaterThan(0); // soprano energized by bin 7

    const silent = new Uint8Array(128);
    expect(
      extractChoralBandEnergies(
        { frequencyData: silent, timeDomainData: new Uint8Array(128).fill(128), sampleRate: 44_100, fftSize: 256 },
        out,
      ),
    ).toBe(false);
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);
    computeSyntheticBandEnergies(1.2, true, out);
    expect(out.every((v) => v > 0 && v < 1)).toBe(true);
    expect(resolveSpotlightStyle("soprano", "soprano", true).alpha).toBeCloseTo(0.78, 2);
    expect(resolveSpotlightStyle("alto", "soprano", true).alpha).toBeCloseTo(0.1, 2);
  });

  it("transitions between ambient and live states and stays paused while hidden", () => {
    const sampleAudioFrame = vi.fn(() => null);
    const viz = new HeroAudioVisualizer({ sampleAudioFrame });
    expect(viz.canvas.dataset.testid).toBe("hero-audio-viz");
    expect(viz.canvas.getAttribute("aria-hidden")).toBe("true");
    expect(viz.canvas.dataset.vizActive).toBe("ambient");
    expect(requestRafMock).not.toHaveBeenCalled();

    viz.setVisible(true);
    expect(requestRafMock).toHaveBeenCalledTimes(1);
    expect(viz.canvas.dataset.vizActive).toBe("ambient");
    expect(drawRecord.cleared).toBeGreaterThan(0);
    // 4 SATB ribbons + 32 polar ticks = >= 36 stroke calls
    expect(drawRecord.strokes).toBeGreaterThanOrEqual(36);

    viz.updateState(true, null);
    expect(viz.canvas.dataset.vizActive).toBe("live");
    // Paints immediately on transition to live, then polls again on the next rAF frame.
    expect(sampleAudioFrame).toHaveBeenCalledTimes(1);
    flushOneFrame(16);
    expect(sampleAudioFrame).toHaveBeenCalledTimes(2);
    // Headless null/zero-buffer fallback still paints active ribbons and ring
    expect(drawRecord.strokes).toBeGreaterThanOrEqual(72);

    // Pause on document.hidden
    docHidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(cancelRafMock).toHaveBeenCalled();
    expect(rafQueue).toHaveLength(0);

    // Resume on document visible
    docHidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(rafQueue).toHaveLength(1);

    // Pause when view hides
    viz.setVisible(false);
    expect(rafQueue).toHaveLength(0);

    viz.dispose();
  });

  it("boosts spotlighted voice ribbon alpha (~0.78) and dims others (~0.10)", () => {
    const viz = new HeroAudioVisualizer();
    viz.setVisible(true);
    resetRecord();

    viz.updateState(true, "soprano");
    expect(viz.canvas.dataset.vizActive).toBe("live");

    const hasBright = drawRecord.alphas.some((a) => Math.abs(a - 0.78) < 0.03);
    const hasDim = drawRecord.alphas.some((a) => Math.abs(a - 0.1) < 0.03);
    expect(hasBright).toBe(true);
    expect(hasDim).toBe(true);

    const hasRichStroke = drawRecord.lineWidths.some((w) => w >= 2.4);
    expect(hasRichStroke).toBe(true);

    viz.dispose();
  });

  it("reads mood CSS tokens dynamically across indigo, lilac, and pop themes", () => {
    const viz = new HeroAudioVisualizer();
    viz.setVisible(true);
    expect(drawRecord.strokeStyles).toContain("#1C88B5");

    resetRecord();
    document.documentElement.setAttribute("data-theme", "lilac");
    document.documentElement.style.setProperty("--v-soprano", "#3FA5D6");
    viz.updateState(false, null);
    expect(drawRecord.strokeStyles).toContain("#3FA5D6");

    resetRecord();
    document.documentElement.setAttribute("data-theme", "pop");
    document.documentElement.style.setProperty("--v-soprano", "#00A8CC");
    viz.updateState(false, null);
    expect(drawRecord.strokeStyles).toContain("#00A8CC");

    viz.dispose();
  });

  it("runs zero rAF under prefers-reduced-motion: reduce and refreshes static contour on resize & spotlight", () => {
    reducedMotionMatches = true;
    const viz = new HeroAudioVisualizer();
    expect(viz.canvas.dataset.vizActive).toBe("reduced");

    viz.setVisible(true);
    expect(requestRafMock).not.toHaveBeenCalled();
    expect(drawRecord.strokes).toBeGreaterThanOrEqual(36);

    resetRecord();
    viz.updateState(true, "alto");
    expect(viz.canvas.dataset.vizActive).toBe("reduced");
    expect(requestRafMock).not.toHaveBeenCalled();
    expect(drawRecord.strokes).toBeGreaterThanOrEqual(36);

    resetRecord();
    for (const cb of resizeCallbacks) cb();
    expect(requestRafMock).not.toHaveBeenCalled();
    expect(drawRecord.strokes).toBeGreaterThanOrEqual(36);

    // Live transition back from reduced motion starts rAF
    reducedMotionMatches = false;
    for (const listener of mediaListeners) {
      listener({ matches: false });
    }
    expect(viz.canvas.dataset.vizActive).toBe("live");
    expect(requestRafMock).toHaveBeenCalled();

    viz.dispose();
    expect(rafQueue).toHaveLength(0);
    expect(resizeCallbacks).toHaveLength(0);
  });

  it("degrades safely when 2D canvas context is unavailable", () => {
    getContextSpy.mockReturnValue(null);
    const viz = new HeroAudioVisualizer();
    expect(() => {
      viz.setVisible(true);
      viz.updateState(true, "bass");
      viz.setVisible(false);
      viz.dispose();
    }).not.toThrow();
  });
});
