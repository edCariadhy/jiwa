import type { HeroAudioSpectrumFrame } from "./heroAuditionController";

export type HeroVizActiveMode = "ambient" | "live" | "reduced";
export type HeroVizVoiceRole = "soprano" | "alto" | "tenor" | "bass";

export interface HeroVisualizerPalette {
  readonly soprano: string;
  readonly alto: string;
  readonly tenor: string;
  readonly bass: string;
  readonly ink: string;
}

export interface HeroAudioVisualizerOptions {
  readonly sampleAudioFrame?: (freqOut?: Uint8Array, waveOut?: Uint8Array) => HeroAudioSpectrumFrame | null;
}

interface BandSpec {
  readonly role: HeroVizVoiceRole;
  readonly cssVar: string;
  readonly fallbackColor: string;
  readonly minHz: number;
  readonly maxHz: number;
  readonly yRatio: number;
  readonly phase: number;
  readonly freq: number;
}

interface RibbonStyle {
  readonly alpha: number;
  readonly lineWidth: number;
  readonly fillAlpha: number;
}

// Matches SVG viewBox (600x264) lane centers and charter choral FFT bands.
const VIEWBOX_W = 600;
const VIEWBOX_H = 264;
const HUB_NORM_X = 52 / VIEWBOX_W;
const HUB_NORM_Y = 128 / VIEWBOX_H;
const RIBBON_X_START = 208 / VIEWBOX_W;
const RIBBON_X_SPAN = (582 - 208) / VIEWBOX_W;
const HUB_TICK_COUNT = 32;
const RIBBON_SEGMENTS = 48;
const MAX_DPR = 2;
const FALLBACK_INK = "#161748";
const DEFAULT_FREQ_BUFFER_SIZE = 128;
const DEFAULT_WAVE_BUFFER_SIZE = 256;

const CHORAL_BANDS: readonly BandSpec[] = [
  { role: "soprano", cssVar: "--v-soprano", fallbackColor: "#1C88B5", minHz: 330, maxHz: 1800, yRatio: 36 / VIEWBOX_H, phase: 0.0, freq: 2.8 },
  { role: "alto", cssVar: "--v-alto", fallbackColor: "#F24C8B", minHz: 220, maxHz: 880, yRatio: 96 / VIEWBOX_H, phase: 1.45, freq: 2.3 },
  { role: "tenor", cssVar: "--v-tenor", fallbackColor: "#E59500", minHz: 140, maxHz: 520, yRatio: 156 / VIEWBOX_H, phase: 2.9, freq: 1.9 },
  { role: "bass", cssVar: "--v-bass", fallbackColor: "#3C8254", minHz: 80, maxHz: 260, yRatio: 216 / VIEWBOX_H, phase: 4.35, freq: 1.45 },
];

function clampInt(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

/**
 * Extracts normalized [0, 1] energies for [soprano, alto, tenor, bass] using
 * dynamic sampleRate / fftSize bin math. Writes directly into `out` (zero alloc).
 */
export function extractChoralBandEnergies(frame: HeroAudioSpectrumFrame, out: Float32Array): boolean {
  const freq = frame.frequencyData;
  const len = freq.length;
  if (len === 0 || frame.sampleRate <= 0 || frame.fftSize <= 0) {
    out.fill(0);
    return false;
  }

  let hasSignal = false;
  for (let i = 0; i < CHORAL_BANDS.length; i++) {
    const band = CHORAL_BANDS[i]!;
    const startBin = clampInt(Math.round((band.minHz * frame.fftSize) / frame.sampleRate), 0, len - 1);
    const endBin = clampInt(Math.round((band.maxHz * frame.fftSize) / frame.sampleRate), startBin, len - 1);
    let sum = 0;
    for (let bin = startBin; bin <= endBin; bin++) sum += freq[bin] ?? 0;
    const avg = sum / ((endBin - startBin + 1) * 255);
    out[i] = avg;
    if (avg > 0) hasSignal = true;
  }
  return hasSignal;
}

/**
 * Produces gentle ambient breathing waves or a deterministic 120 BPM live envelope
 * fallback (used only when headless Chromium emits all-zero FFT buffers).
 */
export function computeSyntheticBandEnergies(timeSec: number, liveFallback: boolean, out: Float32Array): void {
  for (let i = 0; i < CHORAL_BANDS.length; i++) {
    const band = CHORAL_BANDS[i]!;
    if (!liveFallback) {
      out[i] = 0.08 + 0.1 * (0.5 + 0.5 * Math.sin(timeSec * 0.85 + band.phase));
      continue;
    }
    const slow = 0.5 + 0.5 * Math.sin(timeSec * (1.8 + i * 0.25) + band.phase);
    const fast = 0.5 + 0.5 * Math.cos(timeSec * (4.0 - i * 0.3) + band.phase * 0.7);
    out[i] = 0.24 + slow * 0.22 + fast * 0.12;
  }
}

function resolveReducedMotionQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)");
  } catch {
    return null;
  }
}

function readPalette(): HeroVisualizerPalette {
  const fallback: HeroVisualizerPalette = {
    soprano: CHORAL_BANDS[0]!.fallbackColor,
    alto: CHORAL_BANDS[1]!.fallbackColor,
    tenor: CHORAL_BANDS[2]!.fallbackColor,
    bass: CHORAL_BANDS[3]!.fallbackColor,
    ink: FALLBACK_INK,
  };
  if (typeof window === "undefined" || typeof getComputedStyle !== "function") return fallback;
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string, fb: string): string => styles.getPropertyValue(name).trim() || fb;
  return {
    soprano: read("--v-soprano", fallback.soprano),
    alto: read("--v-alto", fallback.alto),
    tenor: read("--v-tenor", fallback.tenor),
    bass: read("--v-bass", fallback.bass),
    ink: read("--ink-primary", fallback.ink),
  };
}

/** Pure projection mapping spotlight & playback state to archival ribbon alpha/weight. */
export function resolveSpotlightStyle(
  role: HeroVizVoiceRole,
  spotlight: HeroVizVoiceRole | null,
  playing: boolean,
): RibbonStyle {
  if (spotlight === role) return { alpha: 0.78, lineWidth: playing ? 2.6 : 2.2, fillAlpha: 0.14 };
  if (spotlight !== null) return { alpha: 0.1, lineWidth: 1.1, fillAlpha: 0 };
  if (playing) return { alpha: 0.52, lineWidth: 1.9, fillAlpha: 0.08 };
  return { alpha: 0.34, lineWidth: 1.4, fillAlpha: 0.05 };
}

function traceWaveEdge(
  ctx: CanvasRenderingContext2D,
  geom: { readonly x0: number; readonly span: number; readonly baseY: number; readonly amp: number },
  phaseShift: number,
  options: { readonly reverse: boolean; readonly startPath: boolean; readonly freq: number },
): void {
  const step = options.reverse ? -1 : 1;
  const from = options.reverse ? RIBBON_SEGMENTS : 0;
  const to = options.reverse ? 0 : RIBBON_SEGMENTS;
  for (let s = from; options.reverse ? s >= to : s <= to; s += step) {
    const u = s / RIBBON_SEGMENTS;
    const x = geom.x0 + geom.span * u;
    const wave = Math.sin(u * Math.PI * 2 * options.freq + phaseShift);
    const y = geom.baseY + wave * geom.amp * Math.sin(Math.PI * u);
    if (options.startPath && s === from) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

/**
 * DPR-scaled transparent archival canvas renderer layered behind hero-voice-flow-svg.
 * Renders 4-band SATB Inkqualizer ribbons and a 32-tick polar (AST) hub halo with
 * zero per-frame allocations, visibility pausing, and static reduced-motion parity.
 */
export class HeroAudioVisualizer {
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly sampleAudioFrame?: HeroAudioVisualizerOptions["sampleAudioFrame"];
  private readonly freqBuf = new Uint8Array(new ArrayBuffer(DEFAULT_FREQ_BUFFER_SIZE));
  private readonly waveBuf = new Uint8Array(new ArrayBuffer(DEFAULT_WAVE_BUFFER_SIZE));
  private readonly rawBands = new Float32Array(CHORAL_BANDS.length);
  private readonly smoothBands = new Float32Array(CHORAL_BANDS.length);
  private readonly mediaQuery: MediaQueryList | null;
  private readonly resizeObserver: ResizeObserver | null = null;
  private readonly themeObserver: MutationObserver | null = null;

  private palette: HeroVisualizerPalette;
  private cachedThemeKey = "";
  private width = 0;
  private height = 0;
  private visible = false;
  private docHidden = false;
  private reducedMotion = false;
  private playing = false;
  private spotlight: HeroVizVoiceRole | null = null;
  private disposed = false;
  private rafId: number | null = null;
  private startTsMs = 0;

  private readonly onVisibilityChange = (): void => {
    this.docHidden = typeof document !== "undefined" ? Boolean(document.hidden) : false;
    if (this.shouldAnimate()) this.startLoop();
    else this.stopLoop();
  };

  private readonly onWindowResize = (): void => {
    this.resize();
  };

  private readonly onReducedMotionChange = (ev: MediaQueryListEvent | { matches: boolean }): void => {
    this.reducedMotion = Boolean(ev.matches);
    this.syncActiveAttribute();
    if (this.reducedMotion) {
      this.stopLoop();
      if (this.visible) this.paintFrame(0);
      return;
    }
    if (this.shouldAnimate()) this.startLoop();
  };

  private readonly tick = (tsMs: number): void => {
    this.rafId = null;
    if (!this.shouldAnimate()) return;
    if (this.startTsMs === 0) this.startTsMs = tsMs;
    this.paintFrame(Math.max(0, (tsMs - this.startTsMs) / 1000));
    this.rafId = requestAnimationFrame(this.tick);
  };

  public constructor(options: HeroAudioVisualizerOptions = {}) {
    this.sampleAudioFrame = options.sampleAudioFrame;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "jiwa-hero-viz";
    this.canvas.dataset.testid = "hero-audio-viz";
    this.canvas.setAttribute("aria-hidden", "true");
    this.ctx = this.safeGetContext();

    this.docHidden = typeof document !== "undefined" ? Boolean(document.hidden) : false;
    this.mediaQuery = resolveReducedMotionQuery();
    this.reducedMotion = Boolean(this.mediaQuery?.matches);
    this.palette = this.refreshPalette(true);
    this.syncActiveAttribute();

    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.onVisibilityChange);
    if (typeof window !== "undefined") window.addEventListener("resize", this.onWindowResize);
    this.bindMediaListener(true);
    if (typeof ResizeObserver === "function") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    }
    if (typeof MutationObserver === "function" && typeof document !== "undefined") {
      this.themeObserver = new MutationObserver(() => {
        this.refreshPalette(true);
        if (this.visible && this.reducedMotion) this.paintFrame(0);
      });
      this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }
  }

  public setVisible(visible: boolean): void {
    if (this.disposed) return;
    this.visible = visible;
    this.syncActiveAttribute();
    if (!visible) {
      this.stopLoop();
      return;
    }
    this.refreshPalette(true);
    this.measureAndScale();
    this.paintFrame(0);
    if (this.shouldAnimate()) this.startLoop();
  }

  public updateState(playing: boolean, spotlight: HeroVizVoiceRole | null): void {
    if (this.disposed) return;
    this.playing = playing;
    this.spotlight = spotlight;
    this.refreshPalette(false);
    this.syncActiveAttribute();
    if (!this.visible) return;
    if (this.reducedMotion) {
      this.stopLoop();
      this.paintFrame(0);
      return;
    }
    this.paintFrame(this.startTsMs > 0 ? Math.max(0, (performance.now() - this.startTsMs) / 1000) : 0);
    if (this.shouldAnimate() && this.rafId === null) this.startLoop();
  }

  public resize(): void {
    if (this.disposed || !this.visible) return;
    this.refreshPalette(false);
    this.measureAndScale();
    this.paintFrame(0);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.themeObserver?.disconnect();
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onVisibilityChange);
    if (typeof window !== "undefined") window.removeEventListener("resize", this.onWindowResize);
    this.bindMediaListener(false);
  }

  private safeGetContext(): CanvasRenderingContext2D | null {
    try {
      return this.canvas.getContext("2d");
    } catch {
      return null;
    }
  }

  private bindMediaListener(attach: boolean): void {
    const mq = this.mediaQuery;
    if (!mq) return;
    if (attach) {
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", this.onReducedMotionChange);
      else if (typeof mq.addListener === "function") mq.addListener(this.onReducedMotionChange);
      return;
    }
    if (typeof mq.removeEventListener === "function") mq.removeEventListener("change", this.onReducedMotionChange);
    else if (typeof mq.removeListener === "function") mq.removeListener(this.onReducedMotionChange);
  }

  private activeMode(): HeroVizActiveMode {
    if (this.reducedMotion) return "reduced";
    return this.playing ? "live" : "ambient";
  }

  private syncActiveAttribute(): void {
    this.canvas.setAttribute("data-viz-active", this.activeMode());
  }

  private shouldAnimate(): boolean {
    return !this.disposed && this.visible && !this.docHidden && !this.reducedMotion;
  }

  private startLoop(): void {
    if (this.rafId !== null || typeof requestAnimationFrame !== "function") return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId === null) return;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  private refreshPalette(force: boolean): HeroVisualizerPalette {
    const themeKey = typeof document !== "undefined" ? (document.documentElement.getAttribute("data-theme") ?? "") : "";
    if (!force && themeKey === this.cachedThemeKey) return this.palette;
    this.cachedThemeKey = themeKey;
    this.palette = readPalette();
    return this.palette;
  }

  private measureAndScale(): void {
    const rect = this.canvas.getBoundingClientRect();
    const nextW = rect.width > 0 ? Math.round(rect.width) : VIEWBOX_W;
    const nextH = rect.height > 0 ? Math.round(rect.height) : VIEWBOX_H;
    const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, MAX_DPR);
    this.width = nextW;
    this.height = nextH;
    this.canvas.width = Math.round(nextW * dpr);
    this.canvas.height = Math.round(nextH * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private sampleTargetEnergies(tSec: number, mode: HeroVizActiveMode): void {
    if (mode === "reduced") {
      this.rawBands.fill(0.24);
      return;
    }
    if (mode === "ambient") {
      computeSyntheticBandEnergies(tSec, false, this.rawBands);
      return;
    }
    const frame = this.sampleAudioFrame?.(this.freqBuf, this.waveBuf) ?? null;
    if (frame && extractChoralBandEnergies(frame, this.rawBands)) return;
    computeSyntheticBandEnergies(tSec, true, this.rawBands);
  }

  private paintFrame(tSec: number): void {
    const ctx = this.ctx;
    if (!ctx || this.width <= 0 || this.height <= 0) return;

    this.refreshPalette(false);
    const mode = this.activeMode();
    this.sampleTargetEnergies(tSec, mode);

    const smoothRate = mode === "reduced" ? 1 : mode === "live" ? 0.32 : 0.14;
    let avgEnergy = 0;
    for (let i = 0; i < CHORAL_BANDS.length; i++) {
      const next = this.smoothBands[i]! + (this.rawBands[i]! - this.smoothBands[i]!) * smoothRate;
      this.smoothBands[i] = next;
      avgEnergy += next;
    }
    avgEnergy /= CHORAL_BANDS.length;

    ctx.clearRect(0, 0, this.width, this.height);
    this.drawInkqualizerRibbons(ctx, tSec, mode);
    this.drawPolarHubRing(ctx, tSec, avgEnergy, mode);
  }

  private drawInkqualizerRibbons(ctx: CanvasRenderingContext2D, tSec: number, mode: HeroVizActiveMode): void {
    const x0 = this.width * RIBBON_X_START;
    const span = this.width * RIBBON_X_SPAN;
    const maxAmp = Math.max(5, this.height * 0.085);
    const speed = mode === "live" ? 2.4 : mode === "ambient" ? 0.9 : 0;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let i = 0; i < CHORAL_BANDS.length; i++) {
      const band = CHORAL_BANDS[i]!;
      const energy = this.smoothBands[i] ?? 0.14;
      const baseY = band.yRatio * this.height;
      const color = this.palette[band.role];
      const style = resolveSpotlightStyle(band.role, this.spotlight, mode === "live");
      const amp = maxAmp * (0.28 + energy * 0.95);
      const shift = band.phase - tSec * speed;

      if (style.fillAlpha > 0) {
        ctx.beginPath();
        traceWaveEdge(ctx, { x0, span, baseY, amp }, shift, { reverse: false, startPath: true, freq: band.freq });
        traceWaveEdge(ctx, { x0, span, baseY, amp: -amp * 0.55 }, shift + 0.65, { reverse: true, startPath: false, freq: band.freq });
        ctx.closePath();
        ctx.globalAlpha = style.fillAlpha;
        ctx.fillStyle = color;
        ctx.fill();
      }

      ctx.beginPath();
      traceWaveEdge(ctx, { x0, span, baseY, amp }, shift, { reverse: false, startPath: true, freq: band.freq });
      ctx.globalAlpha = style.alpha;
      ctx.lineWidth = style.lineWidth;
      ctx.strokeStyle = color;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPolarHubRing(ctx: CanvasRenderingContext2D, tSec: number, avgEnergy: number, mode: HeroVizActiveMode): void {
    const scale = Math.min(this.width / VIEWBOX_W, this.height / VIEWBOX_H);
    const cx = HUB_NORM_X * this.width;
    const cy = HUB_NORM_Y * this.height;
    const baseRadius = 24 * scale;
    const ringColor = this.spotlight ? this.palette[this.spotlight] : this.palette.ink;

    ctx.save();
    ctx.strokeStyle = ringColor;
    ctx.lineCap = "round";
    ctx.lineWidth = mode === "live" ? 1.5 : 1.1;
    ctx.globalAlpha = mode === "live" ? 0.52 : mode === "reduced" ? 0.28 : 0.22;

    for (let i = 0; i < HUB_TICK_COUNT; i++) {
      const angle = (i / HUB_TICK_COUNT) * Math.PI * 2 - Math.PI / 2;
      const bandEnergy = this.smoothBands[i % CHORAL_BANDS.length] ?? avgEnergy;
      const harmonic = mode === "reduced" ? 0.45 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(i * 0.78 + tSec * (mode === "live" ? 3.2 : 1.0)));
      const tickLen = (3.2 + (avgEnergy * 0.5 + bandEnergy * 0.5) * 11 * harmonic) * scale;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      ctx.beginPath();
      ctx.moveTo(cx + cosA * baseRadius, cy + sinA * baseRadius);
      ctx.lineTo(cx + cosA * (baseRadius + tickLen), cy + sinA * (baseRadius + tickLen));
      ctx.stroke();
    }

    ctx.restore();
  }
}
