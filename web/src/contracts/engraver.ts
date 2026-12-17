import type { ScoreDTO } from "./score";

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number; }

export interface EventHitBox {
  readonly eventId: string;
  readonly measureId: string;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;         // Normalized to page SVG viewBox coordinate space
  readonly anchorX: number;    // Notehead/rest visual center X (excluding leading accidental)
  readonly staffTop: number;   // Top line Y of owning staff in page viewBox coordinates
  readonly staffBottom: number;// Bottom line Y of owning staff in page viewBox coordinates
}

export interface MeasureHitBox {
  readonly measureId: string;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentEndX: number; // Right barline X for Ghost '+' End Caret & playhead end snap
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface PageRender {
  readonly pageIndex: number;
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  readonly svgMarkup: string;
}

export interface RenderedScore {
  readonly pages: readonly PageRender[];
  readonly events: ReadonlyMap<string, EventHitBox>;
  readonly measures: ReadonlyMap<string, MeasureHitBox>;
  readonly renderDurationMs: number;
}

export interface EngraverOptions {
  readonly pageWidthPx: number;   // e.g. 920px matching 03b-design.md --jiwa-sheet-max-w
  readonly scale?: number;        // Default 40 (Verovio standard legible staff size)
}

export interface EngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}
