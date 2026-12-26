import type { LayerN, Rect } from "../../contracts/engraver";

/** Structured error codes emitted by the engraver bounded domain. */
export type EngraverErrorCode =
  | "ErrEngraverNotReady"
  | "ErrEngraverDisposed"
  | "ErrVerovioInit"
  | "ErrInvalidScoreInput"
  | "ErrVerovioRender"
  | "ErrHitMapIncomplete";

/** Typed domain error carrying an error code and optional diagnostic context. */
export class EngraverError extends Error {
  readonly code: EngraverErrorCode;
  readonly details?: Readonly<Record<string, unknown>>;

  constructor(
    code: EngraverErrorCode,
    message: string,
    details?: Readonly<Record<string, unknown>>
  ) {
    super(message);
    this.name = "EngraverError";
    this.code = code;
    this.details = details;
  }
}

/** Deterministic MEI 5.0 XML document emitted by MeiSerializer. */
export interface MeiDocument {
  readonly xml: string;
  readonly measureCount: number;
  readonly staffCount: number;
  readonly eventCount: number;
  readonly spanCount: number;
}

/** Unvalidated event geometry extracted in root page viewBox coordinates. */
export interface RawEventGeometry {
  readonly eventId: string;
  readonly measureId: string;
  readonly staffN: number;
  readonly layerN: LayerN;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly anchorX: number;
  readonly noteheadCenterY: number;
  readonly staffTop: number;
  readonly staffBottom: number;
}

/** Unvalidated measure geometry extracted in root page viewBox coordinates. */
export interface RawMeasureGeometry {
  readonly measureId: string;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentStartX: number;
  readonly contentEndX: number;
  readonly mNumBBox: Rect | null;
  readonly staffTop: number;
  readonly staffBottom: number;
}

/** Unvalidated per-staff system-span geometry extracted in root page viewBox coordinates. */
export interface RawStaffGeometry {
  readonly staffN: number;
  readonly systemIndex: number;
  readonly staffTop: number;
  readonly staffBottom: number;
  readonly leftX: number;
  readonly rightX: number;
}

/** Unvalidated system geometry extracted in root page viewBox coordinates. */
export interface RawSystemGeometry {
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly firstMeasureId: string;
  readonly lastMeasureId: string;
}

/** Per-page SVG markup and raw geometry returned by SvgGeometryExtractorPort. */
export interface RawPageGeometry {
  readonly pageIndex: number;
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  readonly svgMarkup: string;
  readonly systemCount: number;
  readonly events: readonly RawEventGeometry[];
  readonly measures: readonly RawMeasureGeometry[];
  readonly staves: readonly RawStaffGeometry[];
  readonly systems: readonly RawSystemGeometry[];
}
