import type { EngraverOptions } from "../../contracts/engraver";
import { EngraverError } from "./errors";

export interface VerovioRenderOptions {
  readonly scale: number;
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly adjustPageHeight: boolean;
  readonly svgViewBox: boolean;
  readonly mmOutput: boolean;
  readonly breaks: "auto";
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
const TARGET_PAGE_HEIGHT_PX = 1200;

/** Immutable value object normalizing EngraverOptions into Verovio layout parameters. */
export class RenderConfig {
  readonly pageWidthPx: number;
  readonly scale: number;

  private constructor(pageWidthPx: number, scale: number) {
    this.pageWidthPx = pageWidthPx;
    this.scale = scale;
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
    return new RenderConfig(options.pageWidthPx, scale);
  }

  toVerovioOptions(): VerovioRenderOptions {
    return {
      scale: this.scale,
      pageWidth: Math.round((this.pageWidthPx * 100) / this.scale),
      pageHeight: Math.round((TARGET_PAGE_HEIGHT_PX * 100) / this.scale),
      adjustPageHeight: true,
      svgViewBox: true,
      mmOutput: false,
      breaks: "auto",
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
    return this.pageWidthPx === other.pageWidthPx && this.scale === other.scale;
  }
}
