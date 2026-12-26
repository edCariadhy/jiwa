import type { ScoreDTO } from "./score";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type EngraverLayoutMode = "continuous" | "paginated";
export type LayerN = 1 | 2 | 3 | 4;

export interface EventHitBox {
  readonly eventId: string;
  readonly partId: string;
  readonly staffId: string;
  readonly voiceId: string;
  readonly measureId: string;
  readonly staffN: number;
  readonly layerN: LayerN;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly anchorX: number;
  readonly noteheadCenterY: number;
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface MeasureHitBox {
  readonly measureId: string;
  readonly measureNumber: number;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentStartX: number;
  readonly contentEndX: number;
  readonly mNumBBox: Rect | null;
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface StaffHitBox {
  readonly partId: string;
  readonly staffId: string;
  readonly staffN: number;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly staffTop: number;
  readonly staffBottom: number;
  readonly leftX: number;
  readonly rightX: number;
}

export interface SystemHitBox {
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly firstMeasureId: string;
  readonly lastMeasureId: string;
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
  readonly staves: readonly StaffHitBox[];
  readonly systems: readonly SystemHitBox[];
  readonly staffNByStaffId: ReadonlyMap<string, number>;
  readonly renderDurationMs: number;
}

export interface EngraverOptions {
  readonly pageWidthPx: number;
  readonly scale?: number;
  readonly layoutMode?: EngraverLayoutMode;
}

export interface EngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}
