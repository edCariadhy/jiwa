import type { ScoreDTO, SpanDTO } from "../../contracts/score";
import { EngraverError } from "./errors";

export interface EventLocation {
  readonly measureId: string;
  readonly staffId: string;
  readonly voiceId: string;
  readonly voiceSlot: 0 | 1;
}

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const EMPTY_SPANS: readonly SpanDTO[] = [];

/** Immutable value object indexing score spans by origin measure and tracking tied continuations. */
export class SpanIndex {
  private readonly spansByOriginMeasureId: ReadonlyMap<string, readonly SpanDTO[]>;
  private readonly tiedContinuationIds: ReadonlySet<string>;
  readonly count: number;

  private constructor(
    spansByOriginMeasureId: ReadonlyMap<string, readonly SpanDTO[]>,
    tiedContinuationIds: ReadonlySet<string>,
    count: number
  ) {
    this.spansByOriginMeasureId = spansByOriginMeasureId;
    this.tiedContinuationIds = tiedContinuationIds;
    this.count = count;
  }

  static fromScore(
    score: ScoreDTO,
    eventLocationById: ReadonlyMap<string, EventLocation>,
    staffNByStaffId: ReadonlyMap<string, number>
  ): SpanIndex {
    const byMeasure = new Map<string, SpanDTO[]>();
    const tiedContinuations = new Set<string>();
    const seenSpanIds = new Set<string>();
    const spans = score.spans ?? [];

    for (const span of spans) {
      if (!span.spanId || seenSpanIds.has(span.spanId)) {
        throw new EngraverError("ErrInvalidScoreInput", `Duplicate or empty spanId: ${span.spanId}`, {
          span,
        });
      }
      seenSpanIds.add(span.spanId);

      if (!staffNByStaffId.has(span.staffId)) {
        throw new EngraverError("ErrInvalidScoreInput", `Span ${span.spanId} references unknown staffId: ${span.staffId}`, {
          span,
        });
      }

      const startLoc = eventLocationById.get(span.startEventId);
      if (!startLoc || startLoc.staffId !== span.staffId) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          `Span ${span.spanId} startEventId ${span.startEventId} invalid for staff ${span.staffId}`,
          { span }
        );
      }

      if (span.kind === "tie" || span.kind === "slur" || span.kind === "hairpin") {
        const endLoc = eventLocationById.get(span.endEventId);
        if (!endLoc || endLoc.staffId !== span.staffId) {
          throw new EngraverError(
            "ErrInvalidScoreInput",
            `Span ${span.spanId} endEventId ${span.endEventId} invalid for staff ${span.staffId}`,
            { span }
          );
        }
        if (span.kind === "tie") {
          tiedContinuations.add(span.endEventId);
        }
      }

      const bucket = byMeasure.get(startLoc.measureId);
      if (bucket) {
        bucket.push(span);
      } else {
        byMeasure.set(startLoc.measureId, [span]);
      }
    }

    return new SpanIndex(byMeasure, tiedContinuations, spans.length);
  }

  isTiedContinuation(eventId: string): boolean {
    return this.tiedContinuationIds.has(eventId);
  }

  spansStartingInMeasure(measureId: string): readonly SpanDTO[] {
    return this.spansByOriginMeasureId.get(measureId) ?? EMPTY_SPANS;
  }

  serializeMeasureSpansXml(
    measureId: string,
    staffNByStaffId: ReadonlyMap<string, number>,
    indent: string
  ): readonly string[] {
    const spans = this.spansStartingInMeasure(measureId);
    if (spans.length === 0) {
      return [];
    }

    const lines: string[] = [];
    for (const span of spans) {
      const staffN = staffNByStaffId.get(span.staffId);
      if (staffN === undefined) {
        throw new EngraverError("ErrInvalidScoreInput", `Missing staffN for span ${span.spanId}`);
      }
      const id = escapeXmlAttr(span.spanId);
      const start = escapeXmlAttr(span.startEventId);

      switch (span.kind) {
        case "tie":
          lines.push(
            `${indent}<tie xml:id="${id}" staff="${staffN}" startid="#${start}" endid="#${escapeXmlAttr(span.endEventId)}"/>`
          );
          break;
        case "slur":
          lines.push(
            `${indent}<slur xml:id="${id}" staff="${staffN}" startid="#${start}" endid="#${escapeXmlAttr(span.endEventId)}"/>`
          );
          break;
        case "dynamic":
          lines.push(
            `${indent}<dynam xml:id="${id}" staff="${staffN}" startid="#${start}">${escapeXmlAttr(span.level)}</dynam>`
          );
          break;
        case "hairpin": {
          const form = span.direction === "cresc" ? "cres" : "dim";
          lines.push(
            `${indent}<hairpin xml:id="${id}" staff="${staffN}" form="${form}" startid="#${start}" endid="#${escapeXmlAttr(span.endEventId)}"/>`
          );
          break;
        }
      }
    }

    return lines;
  }
}
