import type {
  EventHitBox,
  MeasureHitBox,
  PageRender,
  RenderedScore,
  StaffHitBox,
  SystemHitBox,
} from "../../contracts/engraver";
import type { ScoreDTO } from "../../contracts/score";
import { EngraverError, type RawPageGeometry } from "./errors";
import { HitMapCoverageSpec } from "./hitMapCoverageSpec";

interface StaffMeta {
  readonly partId: string;
  readonly staffId: string;
  readonly staffN: number;
}

interface EventMeta {
  readonly partId: string;
  readonly staffId: string;
  readonly voiceId: string;
}

const coverageSpec = new HitMapCoverageSpec();

/** Normalizes raw per-page SVG geometry into an immutable RenderedScore and enforces 100% coverage. */
export function buildRenderedScore(
  score: ScoreDTO,
  rawPages: readonly RawPageGeometry[],
  renderDurationMs: number
): RenderedScore {
  const staffMetaByStaffN = new Map<number, StaffMeta>();
  const staffNByStaffId = new Map<string, number>();
  const eventMetaById = new Map<string, EventMeta>();
  const measureNumberById = new Map<string, number>();

  const hasPickup = score.measureMap[0]?.capacityOverride !== undefined;
  for (let i = 0; i < score.measureMap.length; i++) {
    const meta = score.measureMap[i]!;
    const barNum = i === 0 && hasPickup ? 0 : hasPickup ? i : i + 1;
    measureNumberById.set(meta.measureId, barNum);
  }

  let nextStaffN = 1;
  for (const part of score.parts) {
    for (const staff of part.staves) {
      const staffN = nextStaffN++;
      staffMetaByStaffN.set(staffN, { partId: part.partId, staffId: staff.staffId, staffN });
      staffNByStaffId.set(staff.staffId, staffN);

      for (const measure of staff.measures) {
        for (const voice of measure.voices) {
          for (const ev of voice.events) {
            eventMetaById.set(ev.eventId, {
              partId: part.partId,
              staffId: staff.staffId,
              voiceId: voice.voiceId,
            });
          }
        }
      }
    }
  }

  const pages: PageRender[] = [];
  const events = new Map<string, EventHitBox>();
  const measures = new Map<string, MeasureHitBox>();
  const staves: StaffHitBox[] = [];
  const systems: SystemHitBox[] = [];

  for (const rawPage of rawPages) {
    pages.push({
      pageIndex: rawPage.pageIndex,
      viewBox: rawPage.viewBox,
      width: rawPage.width,
      height: rawPage.height,
      svgMarkup: rawPage.svgMarkup,
    });

    for (const rawSys of rawPage.systems) {
      systems.push({
        pageIndex: rawPage.pageIndex,
        systemIndex: rawSys.systemIndex,
        bbox: rawSys.bbox,
        firstMeasureId: rawSys.firstMeasureId,
        lastMeasureId: rawSys.lastMeasureId,
      });
    }

    for (const rawStaff of rawPage.staves) {
      const staffMeta = staffMetaByStaffN.get(rawStaff.staffN);
      if (!staffMeta) {
        throw new EngraverError("ErrHitMapIncomplete", `Unknown staffN in geometry: ${rawStaff.staffN}`);
      }
      staves.push({
        partId: staffMeta.partId,
        staffId: staffMeta.staffId,
        staffN: rawStaff.staffN,
        pageIndex: rawPage.pageIndex,
        systemIndex: rawStaff.systemIndex,
        staffTop: rawStaff.staffTop,
        staffBottom: rawStaff.staffBottom,
        leftX: rawStaff.leftX,
        rightX: rawStaff.rightX,
      });
    }

    for (const m of rawPage.measures) {
      if (measures.has(m.measureId)) {
        throw new EngraverError("ErrHitMapIncomplete", `Duplicate measure geometry: ${m.measureId}`);
      }
      const measureNumber = measureNumberById.get(m.measureId);
      if (measureNumber === undefined) {
        throw new EngraverError("ErrHitMapIncomplete", `Unknown measureId in geometry: ${m.measureId}`);
      }
      measures.set(m.measureId, {
        measureId: m.measureId,
        measureNumber,
        pageIndex: rawPage.pageIndex,
        systemIndex: m.systemIndex,
        bbox: m.bbox,
        contentStartX: m.contentStartX,
        contentEndX: m.contentEndX,
        mNumBBox: measureNumber === 0 ? null : m.mNumBBox,
        staffTop: m.staffTop,
        staffBottom: m.staffBottom,
      });
    }

    for (const e of rawPage.events) {
      if (events.has(e.eventId)) {
        throw new EngraverError("ErrHitMapIncomplete", `Duplicate event geometry: ${e.eventId}`);
      }
      const evMeta = eventMetaById.get(e.eventId);
      if (!evMeta) {
        throw new EngraverError("ErrHitMapIncomplete", `Unknown eventId in geometry: ${e.eventId}`);
      }
      events.set(e.eventId, {
        eventId: e.eventId,
        partId: evMeta.partId,
        staffId: evMeta.staffId,
        voiceId: evMeta.voiceId,
        measureId: e.measureId,
        staffN: e.staffN,
        layerN: e.layerN,
        pageIndex: rawPage.pageIndex,
        systemIndex: e.systemIndex,
        bbox: e.bbox,
        anchorX: e.anchorX,
        noteheadCenterY: e.noteheadCenterY,
        staffTop: e.staffTop,
        staffBottom: e.staffBottom,
      });
    }
  }

  systems.sort((a, b) => a.systemIndex - b.systemIndex);

  const rendered: RenderedScore = {
    pages,
    events,
    measures,
    staves,
    systems,
    staffNByStaffId,
    renderDurationMs,
  };

  const reasons = coverageSpec.failureReasons({ score, rendered });
  if (reasons.length > 0) {
    throw new EngraverError("ErrHitMapIncomplete", reasons.join("; "), { reasons });
  }

  return rendered;
}
