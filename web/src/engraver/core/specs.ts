import type { RenderedScore } from "../../contracts/engraver";
import type { PitchStep, ScoreDTO } from "../../contracts/score";
import { KeySignatureSpec } from "./keySignature";
import { MetricContext } from "./metricContext";
import type { Specification } from "./ports";
import { Rational } from "./rational";

const VALID_STEPS: ReadonlySet<PitchStep> = new Set(["C", "D", "E", "F", "G", "A", "B"]);

export interface HitMapCoverageCandidate {
  readonly score: ScoreDTO;
  readonly rendered: RenderedScore;
}

/** Validates ScoreDTO structural integrity, measure alignment, capacities, and unique IDs. */
export class EngraverInputSpec implements Specification<ScoreDTO> {
  isSatisfiedBy(score: ScoreDTO): boolean {
    return this.failureReasons(score).length === 0;
  }

  failureReasons(score: ScoreDTO): readonly string[] {
    const reasons: string[] = [];
    if (!score || typeof score !== "object") {
      return ["ScoreDTO must be an object"];
    }
    if (score.schemaVersion !== "1.0") {
      reasons.push(`Unsupported schemaVersion: ${String(score.schemaVersion)}`);
    }
    if (!Array.isArray(score.measureMap) || score.measureMap.length === 0) {
      reasons.push("measureMap must contain at least one measure");
      return reasons;
    }

    const firstMeta = score.measureMap[0];
    if (!firstMeta?.timeSignature) {
      reasons.push("measureMap[0].timeSignature is required");
      return reasons;
    }
    if (!firstMeta.keySignature) {
      reasons.push("measureMap[0].keySignature is required");
      return reasons;
    }
    try {
      KeySignatureSpec.fromDTO(firstMeta.keySignature);
    } catch (err) {
      reasons.push(err instanceof Error ? err.message : "Invalid keySignature");
    }

    const staff = score.parts?.[0]?.staves?.[0];
    if (!staff || !Array.isArray(staff.measures)) {
      reasons.push("parts[0].staves[0].measures is required");
      return reasons;
    }
    if (staff.measures.length !== score.measureMap.length) {
      reasons.push(
        `Measure count mismatch: measureMap=${score.measureMap.length}, staff=${staff.measures.length}`
      );
      return reasons;
    }

    const seenMeasureIds = new Set<string>();
    const seenEventIds = new Set<string>();
    const hasPickup = firstMeta.capacityOverride !== undefined;
    let activeTs = firstMeta.timeSignature;

    for (let i = 0; i < score.measureMap.length; i++) {
      const meta = score.measureMap[i];
      const measure = staff.measures[i];
      if (!meta || !measure) {
        reasons.push(`Missing measure entry at index ${i}`);
        continue;
      }
      if (meta.index !== i) {
        reasons.push(`measureMap[${i}].index expected ${i}, got ${meta.index}`);
      }
      if (!meta.measureId || seenMeasureIds.has(meta.measureId)) {
        reasons.push(`Duplicate or empty measureId at index ${i}: ${meta.measureId}`);
      } else {
        seenMeasureIds.add(meta.measureId);
      }
      if (meta.measureId !== measure.measureId) {
        reasons.push(`measureId mismatch at index ${i}: ${meta.measureId} !== ${measure.measureId}`);
      }
      if (meta.timeSignature) {
        activeTs = meta.timeSignature;
      }

      let ctx: MetricContext;
      try {
        ctx = new MetricContext(meta, activeTs, hasPickup);
      } catch (err) {
        reasons.push(err instanceof Error ? err.message : `Invalid metric context at index ${i}`);
        continue;
      }

      const voice = measure.voices?.[0];
      if (!voice || !Array.isArray(voice.events)) {
        reasons.push(`Measure ${meta.measureId} missing voice[0]`);
        continue;
      }

      let sumDuration = Rational.ZERO;
      for (const ev of voice.events) {
        if (!ev.eventId || seenEventIds.has(ev.eventId)) {
          reasons.push(`Duplicate or empty eventId in ${meta.measureId}: ${ev.eventId}`);
        } else {
          seenEventIds.add(ev.eventId);
        }
        try {
          const dur = Rational.fromFraction(ev.duration);
          if (!dur.isPositive()) {
            reasons.push(`Non-positive duration on event ${ev.eventId}`);
          }
          sumDuration = sumDuration.add(dur);
        } catch (err) {
          reasons.push(err instanceof Error ? err.message : `Invalid duration on ${ev.eventId}`);
        }

        if (ev.kind === "note") {
          const p = ev.pitch;
          if (
            !p ||
            !VALID_STEPS.has(p.step) ||
            !Number.isInteger(p.octave) ||
            p.alter < -2 ||
            p.alter > 2 ||
            !Number.isInteger(p.alter)
          ) {
            reasons.push(`Invalid pitch on note ${ev.eventId}`);
          }
        } else if (ev.kind !== "rest") {
          reasons.push(`Unsupported event kind on ${String((ev as { eventId?: unknown }).eventId)}`);
        }
      }

      if (!sumDuration.equals(ctx.effectiveCapacity())) {
        reasons.push(
          `Measure ${meta.measureId} sum ${sumDuration.num}/${sumDuration.den} !== capacity ${ctx.effectiveCapacity().num}/${ctx.effectiveCapacity().den}`
        );
      }
    }

    return reasons;
  }
}

/** Validates 100% AST-to-HitBox coverage, finite positive bboxes, staff bounds, and monotonic anchorX. */
export class HitMapCoverageSpec implements Specification<HitMapCoverageCandidate> {
  isSatisfiedBy(candidate: HitMapCoverageCandidate): boolean {
    return this.failureReasons(candidate).length === 0;
  }

  failureReasons(candidate: HitMapCoverageCandidate): readonly string[] {
    const reasons: string[] = [];
    const { score, rendered } = candidate;

    if (rendered.pages.length === 0) {
      reasons.push("RenderedScore must contain at least one page");
    }
    for (let i = 0; i < rendered.pages.length; i++) {
      const page = rendered.pages[i];
      if (!page || page.pageIndex !== i) {
        reasons.push(`Page index mismatch at ${i}`);
      } else if (
        !page.svgMarkup ||
        !page.viewBox ||
        !Number.isFinite(page.width) ||
        page.width <= 0 ||
        !Number.isFinite(page.height) ||
        page.height <= 0
      ) {
        reasons.push(`Invalid page dimensions or markup on page ${i}`);
      }
    }

    const measures = score.parts[0]?.staves[0]?.measures ?? [];
    const expectedEventIds = new Set<string>();

    for (const measure of measures) {
      const mBox = rendered.measures.get(measure.measureId);
      if (!mBox) {
        reasons.push(`Missing MeasureHitBox for ${measure.measureId}`);
      } else if (
        !Number.isFinite(mBox.bbox.width) ||
        mBox.bbox.width <= 0 ||
        !Number.isFinite(mBox.bbox.height) ||
        mBox.bbox.height <= 0 ||
        !Number.isFinite(mBox.contentEndX) ||
        !(mBox.staffTop < mBox.staffBottom)
      ) {
        reasons.push(`Invalid MeasureHitBox geometry for ${measure.measureId}`);
      }

      const events = measure.voices[0]?.events ?? [];
      let prevAnchorX = -Infinity;
      for (const ev of events) {
        expectedEventIds.add(ev.eventId);
        const eBox = rendered.events.get(ev.eventId);
        if (!eBox) {
          reasons.push(`Missing EventHitBox for ${ev.eventId}`);
          continue;
        }
        if (
          !Number.isFinite(eBox.bbox.x) ||
          !Number.isFinite(eBox.bbox.y) ||
          !Number.isFinite(eBox.bbox.width) ||
          eBox.bbox.width <= 0 ||
          !Number.isFinite(eBox.bbox.height) ||
          eBox.bbox.height <= 0 ||
          !Number.isFinite(eBox.anchorX) ||
          !(eBox.staffTop < eBox.staffBottom)
        ) {
          reasons.push(`Invalid EventHitBox geometry for ${ev.eventId}`);
          continue;
        }
        if (!(eBox.anchorX > prevAnchorX)) {
          reasons.push(
            `Non-monotonic anchorX in measure ${measure.measureId} at ${ev.eventId}: ${eBox.anchorX} <= ${prevAnchorX}`
          );
        }
        prevAnchorX = eBox.anchorX;
      }
    }

    if (rendered.events.size !== expectedEventIds.size) {
      reasons.push(
        `EventHitBox count ${rendered.events.size} !== AST event count ${expectedEventIds.size}`
      );
    }

    return reasons;
  }
}
