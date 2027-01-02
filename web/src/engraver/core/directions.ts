import type { Rational } from "../../contracts/rational";
import type {
  DirectionCategory,
  DirectionPlacement,
  DirectionSpanDTO,
  DynamicLevel,
  HairpinDirection,
  SpanDTO,
} from "../../contracts/score";
import { EngraverError } from "./errors";
import type { Specification } from "./ports";

export const MAX_DIRECTION_TEXT_RUNES = 120;

export const CANONICAL_DYNAMIC_LEVELS: ReadonlySet<DynamicLevel> = new Set([
  "ppp",
  "pp",
  "p",
  "mp",
  "mf",
  "f",
  "ff",
  "fff",
  "sfz",
  "sf",
  "fz",
  "fp",
  "sfp",
]);

const ACCENT_DYNAMIC_LEVELS: ReadonlySet<DynamicLevel> = new Set([
  "sfz",
  "sf",
  "fz",
  "fp",
  "sfp",
]);

export const VALID_HAIRPIN_DIRECTIONS: ReadonlySet<HairpinDirection> = new Set([
  "cresc",
  "dim",
]);

export const VALID_DIRECTION_CATEGORIES: ReadonlySet<DirectionCategory> = new Set([
  "technique",
  "expression",
  "tempo",
  "rehearsal",
]);

export const VALID_DIRECTION_PLACEMENTS: ReadonlySet<DirectionPlacement> = new Set([
  "above",
  "below",
]);

const FORBIDDEN_FIELDS_BY_KIND: Readonly<Record<SpanDTO["kind"], readonly string[]>> = {
  tie: ["level", "direction", "category", "text", "placement"],
  slur: ["tiePitch", "level", "direction", "category", "text", "placement"],
  dynamic: ["endEventId", "tiePitch", "direction", "category", "text", "placement"],
  hairpin: ["tiePitch", "level", "category", "text", "placement"],
  direction: ["endEventId", "tiePitch", "level", "direction"],
};

/** Escapes XML special characters for safe MEI attribute values and element text. */
export function escapeMeiXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Computes exact 1-based MEI @tstamp from rational measure onset and active beatType. */
export function formatMeiTstamp(onset: Rational, beatType: number, isGrace: boolean): string {
  if (isGrace || onset.num <= 0 || !Number.isInteger(beatType) || beatType <= 0) {
    return "1";
  }
  const beat = 1 + (onset.num * beatType) / onset.den;
  return Number.isInteger(beat) ? String(beat) : beat.toFixed(6).replace(/\.?0+$/, "");
}

/** Validates exhaustive span kinds, hairpin directions, and cross-kind field hygiene. */
export class SpanHygieneSpec implements Specification<SpanDTO> {
  isSatisfiedBy(span: SpanDTO): boolean {
    return this.failureReasons(span).length === 0;
  }

  failureReasons(span: SpanDTO): readonly string[] {
    if (!span || typeof span !== "object") {
      return ["SpanDTO must be an object"];
    }
    if (!Object.prototype.hasOwnProperty.call(FORBIDDEN_FIELDS_BY_KIND, span.kind)) {
      return [`Unknown span kind on ${span.spanId}: ${String((span as { kind?: unknown }).kind)}`];
    }

    const reasons: string[] = [];
    const raw = span as unknown as Record<string, unknown>;
    for (const field of FORBIDDEN_FIELDS_BY_KIND[span.kind]) {
      if (raw[field] !== undefined) {
        reasons.push(`Span ${span.spanId} (${span.kind}) must not carry stray field ${field}`);
      }
    }
    if (span.kind === "hairpin" && !VALID_HAIRPIN_DIRECTIONS.has(span.direction)) {
      reasons.push(`Invalid hairpin direction on ${span.spanId}: ${String(span.direction)}`);
    }
    return reasons;
  }
}

/** Immutable value object representing a validated canonical dynamic span (13 tokens). */
export class DynamicSpanSpec {
  private readonly spanId: string;
  private readonly staffId: string;
  private readonly startEventId: string;
  private readonly level: DynamicLevel;

  private constructor(
    spanId: string,
    staffId: string,
    startEventId: string,
    level: DynamicLevel
  ) {
    this.spanId = spanId;
    this.staffId = staffId;
    this.startEventId = startEventId;
    this.level = level;
  }

  static fromSpan(span: Extract<SpanDTO, { readonly kind: "dynamic" }>): DynamicSpanSpec {
    if (!CANONICAL_DYNAMIC_LEVELS.has(span.level)) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Invalid dynamic level on span ${span.spanId}: ${String(span.level)}`,
        { span }
      );
    }
    return new DynamicSpanSpec(span.spanId, span.staffId, span.startEventId, span.level);
  }

  isAccent(): boolean {
    return ACCENT_DYNAMIC_LEVELS.has(this.level);
  }

  anchorKey(): string {
    return `${this.staffId}\0${this.startEventId}`;
  }

  toMeiXml(staffN: number, indent: string): string {
    const id = escapeMeiXml(this.spanId);
    const start = escapeMeiXml(this.startEventId);
    return `${indent}<dynam xml:id="${id}" staff="${staffN}" startid="#${start}">${escapeMeiXml(this.level)}</dynam>`;
  }
}

/** Immutable value object representing a validated score direction span. */
export class DirectionSpanSpec {
  private readonly spanId: string;
  private readonly startEventId: string;
  private readonly category: DirectionCategory;
  private readonly text: string;
  private readonly placement: DirectionPlacement | undefined;

  private constructor(
    spanId: string,
    startEventId: string,
    category: DirectionCategory,
    text: string,
    placement: DirectionPlacement | undefined
  ) {
    this.spanId = spanId;
    this.startEventId = startEventId;
    this.category = category;
    this.text = text;
    this.placement = placement;
  }

  static fromSpan(span: DirectionSpanDTO): DirectionSpanSpec {
    if (!VALID_DIRECTION_CATEGORIES.has(span.category)) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Invalid direction category on span ${span.spanId}: ${String(span.category)}`,
        { span }
      );
    }
    if (span.placement !== undefined && !VALID_DIRECTION_PLACEMENTS.has(span.placement)) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Invalid direction placement on span ${span.spanId}: ${String(span.placement)}`,
        { span }
      );
    }
    if (typeof span.text !== "string") {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Direction text on span ${span.spanId} must be a string`,
        { span }
      );
    }
    const trimmed = span.text.trim();
    const runeCount = Array.from(trimmed).length;
    if (runeCount < 1 || runeCount > MAX_DIRECTION_TEXT_RUNES) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Direction text length on span ${span.spanId} must be 1..${MAX_DIRECTION_TEXT_RUNES} runes, got ${runeCount}`,
        { span }
      );
    }
    return new DirectionSpanSpec(
      span.spanId,
      span.startEventId,
      span.category,
      trimmed,
      span.placement
    );
  }

  effectivePlacement(): DirectionPlacement {
    return this.placement ?? (this.category === "expression" ? "below" : "above");
  }

  trimmedText(): string {
    return this.text;
  }

  toMeiXml(staffN: number, tstamp: string, indent: string): string {
    const id = escapeMeiXml(this.spanId);
    const start = escapeMeiXml(this.startEventId);
    const place = this.effectivePlacement();
    const text = escapeMeiXml(this.text);

    switch (this.category) {
      case "technique":
        return `${indent}<dir xml:id="${id}" staff="${staffN}" startid="#${start}" place="${place}">${text}</dir>`;
      case "expression":
        return `${indent}<dir xml:id="${id}" staff="${staffN}" startid="#${start}" place="${place}"><rend fontstyle="italic">${text}</rend></dir>`;
      case "tempo":
        return `${indent}<tempo xml:id="${id}" staff="${staffN}" startid="#${start}" place="${place}">${text}</tempo>`;
      case "rehearsal":
        return `${indent}<reh xml:id="${id}" staff="${staffN}" tstamp="${escapeMeiXml(tstamp)}" place="${place}"><rend rend="box">${text}</rend></reh>`;
    }
  }
}
