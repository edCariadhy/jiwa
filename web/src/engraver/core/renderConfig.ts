import type { EngraverLayoutMode, EngraverOptions } from "../../contracts/engraver";
import { EngraverError } from "./errors";

export interface VerovioRenderOptions {
  readonly font: "Bravura";
  readonly scale: number;
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly adjustPageHeight: boolean;
  readonly svgViewBox: boolean;
  readonly mmOutput: boolean;
  readonly breaks: "auto";
  readonly condense: "none";
  readonly mnumInterval: 1;
  readonly dynamDist: number;
  readonly lyricTopMinMargin: number;
  readonly lyricWordSpace: number;
  readonly spacingStaff: number;
  readonly spacingSystem: number;
  readonly svgAdditionalAttribute: readonly string[];
  readonly svgCss: string;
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
const ENGRAVER_SVG_CSS = [
  'g.syl text, g.label text, g.labelAbbr text, g.mNum text, g.voltaBracket text, g.dir text, g.tempo text { font-family: "Newsreader", Georgia, serif; }',
  "g.mNum text { fill: #55607B; font-style: italic; }",
  "g.ending + g.measure > g.mNum { transform: translateY(-340px); }",
].join(" ");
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
      font: "Bravura",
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
      dynamDist: 2,
      lyricTopMinMargin: 3,
      lyricWordSpace: 1.6,
      spacingStaff: 14,
      spacingSystem: 8,
      svgAdditionalAttribute: [...SVG_ADDITIONAL_ATTRIBUTES],
      svgCss: ENGRAVER_SVG_CSS,
      header: "none",
      footer: "none",
      pageMarginTop: 60,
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
