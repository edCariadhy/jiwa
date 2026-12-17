import type {
  EventHitBox,
  MeasureHitBox,
  PageRender,
  RenderedScore,
} from "../../contracts/engraver";
import type { ScoreDTO } from "../../contracts/score";
import { EngraverError, type RawPageGeometry } from "./errors";
import { HitMapCoverageSpec } from "./specs";

const coverageSpec = new HitMapCoverageSpec();

/** Normalizes raw per-page SVG geometry into an immutable RenderedScore and enforces 100% coverage. */
export function buildRenderedScore(
  score: ScoreDTO,
  rawPages: readonly RawPageGeometry[],
  renderDurationMs: number
): RenderedScore {
  const pages: PageRender[] = [];
  const events = new Map<string, EventHitBox>();
  const measures = new Map<string, MeasureHitBox>();

  for (const rawPage of rawPages) {
    pages.push({
      pageIndex: rawPage.pageIndex,
      viewBox: rawPage.viewBox,
      width: rawPage.width,
      height: rawPage.height,
      svgMarkup: rawPage.svgMarkup,
    });

    for (const m of rawPage.measures) {
      if (measures.has(m.measureId)) {
        throw new EngraverError("ErrHitMapIncomplete", `Duplicate measure geometry: ${m.measureId}`);
      }
      measures.set(m.measureId, {
        measureId: m.measureId,
        pageIndex: rawPage.pageIndex,
        systemIndex: m.systemIndex,
        bbox: m.bbox,
        contentEndX: m.contentEndX,
        staffTop: m.staffTop,
        staffBottom: m.staffBottom,
      });
    }

    for (const e of rawPage.events) {
      if (events.has(e.eventId)) {
        throw new EngraverError("ErrHitMapIncomplete", `Duplicate event geometry: ${e.eventId}`);
      }
      events.set(e.eventId, {
        eventId: e.eventId,
        measureId: e.measureId,
        pageIndex: rawPage.pageIndex,
        systemIndex: e.systemIndex,
        bbox: e.bbox,
        anchorX: e.anchorX,
        staffTop: e.staffTop,
        staffBottom: e.staffBottom,
      });
    }
  }

  const rendered: RenderedScore = {
    pages,
    events,
    measures,
    renderDurationMs,
  };

  const reasons = coverageSpec.failureReasons({ score, rendered });
  if (reasons.length > 0) {
    throw new EngraverError("ErrHitMapIncomplete", reasons.join("; "), { reasons });
  }

  return rendered;
}
