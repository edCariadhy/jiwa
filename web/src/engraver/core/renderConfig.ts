import type { EngraverLayoutMode, EngraverOptions } from "../../contracts/engraver";
import { EngraverError } from "./errors";

export interface VerovioRenderOptions {
  readonly scale: number;
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly adjustPageHeight: boolean;
  readonly svgViewBox: boolean;
  readonly mmOutput: boolean;
  readonly breaks: "auto";
  readonly condense: "none";
  readonly mnumInterval: 1;
  readonly svgAdditionalAttribute: readonly string[];
  readonly header: "none";
  readonly footer: "none";
  readonly pageMarginTop: number;
  readonly pageMarginBottom: number;
  readonly pageMarginLeft: number;
  readonly pageMarginRight: number;
  readonly svgHtml5: boolean;
  readonly svgBoundingBoxes: boolean;
}

const DEFAULT_SCALE = 40;
const MIN_SCALE = 15;
const MAX_SCALE = 100;
const CONTINUOUS_PAGE_HEIGHT = 60000;
const PAGINATED_TARGET_HEIGHT_PX = 1200;
const SVG_ADDITIONAL_ATTRIBUTES: readonly string[] = [
  "staff@n",
  "layer@n",
  "measure@n",
  "tie@staff",
  "slur@staff",
  "dynam@staff",
  "hairpin@staff",
];

/** Immutable value object normalizing EngraverOptions into Verovio layout parameters. */
export class RenderConfig {
  readonly pageWidthPx: number;
  readonly scale: number;
  readonly layoutMode: EngraverLayoutMode;

  private constructor(pageWidthPx: number, scale: number, layoutMode: EngraverLayoutMode) {
    this.pageWidthPx = pageWidthPx;
    this.scale = scale;
    this.layoutMode = layoutMode;
  }

  static fromOptions(options: EngraverOptions): RenderConfig {
    if (!options || !Number.isFinite(options.pageWidthPx) || options.pageWidthPx <= 0) {
      throw new EngraverError("ErrInvalidScoreInput", "pageWidthPx must be a positive finite number", {
        options,
      });
    }
    const scale = options.scale ?? DEFAULT_SCALE;
    if (!Number.isFinite(scale) || scale < MIN_SCALE || scale > MAX_SCALE) {
      throw new EngraverError("ErrInvalidScoreInput", "scale must be between 15 and 100", {
        scale,
      });
    }
    const layoutMode = options.layoutMode ?? "continuous";
    if (layoutMode !== "continuous" && layoutMode !== "paginated") {
      throw new EngraverError("ErrInvalidScoreInput", `Unsupported layoutMode: ${String(layoutMode)}`, {
        layoutMode,
      });
    }
    return new RenderConfig(options.pageWidthPx, scale, layoutMode);
  }

  toVerovioOptions(): VerovioRenderOptions {
    const isContinuous = this.layoutMode === "continuous";
    return {
      scale: this.scale,
      pageWidth: Math.round((this.pageWidthPx * 100) / this.scale),
      pageHeight: isContinuous
        ? CONTINUOUS_PAGE_HEIGHT
        : Math.round((PAGINATED_TARGET_HEIGHT_PX * 100) / this.scale),
      adjustPageHeight: isContinuous,
      svgViewBox: true,
      mmOutput: false,
      breaks: "auto",
      condense: "none",
      mnumInterval: 1,
      svgAdditionalAttribute: [...SVG_ADDITIONAL_ATTRIBUTES],
      header: "none",
      footer: "none",
      pageMarginTop: 40,
      pageMarginBottom: 40,
      pageMarginLeft: 40,
      pageMarginRight: 40,
      svgHtml5: false,
      svgBoundingBoxes: false,
    };
  }

  equals(other: RenderConfig | null | undefined): boolean {
    if (!other) return false;
    return (
      this.pageWidthPx === other.pageWidthPx &&
      this.scale === other.scale &&
      this.layoutMode === other.layoutMode
    );
  }
}
