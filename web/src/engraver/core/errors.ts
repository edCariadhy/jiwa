import type { Rect } from "../../contracts/engraver";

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
  readonly eventCount: number;
}

/** Unvalidated event geometry extracted in root page viewBox coordinates. */
export interface RawEventGeometry {
  readonly eventId: string;
  readonly measureId: string;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly anchorX: number;
  readonly staffTop: number;
  readonly staffBottom: number;
}

/** Unvalidated measure geometry extracted in root page viewBox coordinates. */
export interface RawMeasureGeometry {
  readonly measureId: string;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentEndX: number;
  readonly staffTop: number;
  readonly staffBottom: number;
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
}
