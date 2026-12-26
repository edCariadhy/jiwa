import type { LayerN, Rect, RenderedScore } from "../../contracts/engraver";
import type { ScoreDTO } from "../../contracts/score";
import type { Specification } from "./ports";

function isPositiveFiniteRect(rect: Rect | null | undefined): rect is Rect {
  return (
    rect !== null &&
    rect !== undefined &&
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    rect.width > 0 &&
    Number.isFinite(rect.height) &&
    rect.height > 0
  );
}

export interface HitMapCoverageCandidate {
  readonly score: ScoreDTO;
  readonly rendered: RenderedScore;
}

/** Specification enforcing 1:1 multistaff/4-layer AST-to-HitBox bijection and chord geometry invariants. */
export class HitMapCoverageSpec implements Specification<HitMapCoverageCandidate> {
  isSatisfiedBy(candidate: HitMapCoverageCandidate): boolean {
    return this.failureReasons(candidate).length === 0;
  }

  failureReasons(candidate: HitMapCoverageCandidate): readonly string[] {
    const { score, rendered } = candidate;
    const reasons: string[] = [];

    this.checkPagesAndSystems(rendered, reasons);
    const expectedStaffIds = this.checkStaves(score, rendered, reasons);
    if (rendered.staves.length !== rendered.systems.length * expectedStaffIds.size) {
      reasons.push(
        `StaffHitBox count ${rendered.staves.length} !== systems(${rendered.systems.length}) * staves(${expectedStaffIds.size})`
      );
    }
    this.checkMeasures(score, rendered, reasons);
    this.checkEvents(score, rendered, reasons);

    return reasons;
  }

  private checkPagesAndSystems(rendered: RenderedScore, reasons: string[]): void {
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

    if (rendered.systems.length === 0) {
      reasons.push("RenderedScore must contain at least one system");
    }
    for (let s = 0; s < rendered.systems.length; s++) {
      const sys = rendered.systems[s];
      if (!sys || sys.systemIndex !== s) {
        reasons.push(`System index mismatch at ${s}`);
      } else if (
        sys.pageIndex < 0 ||
        sys.pageIndex >= rendered.pages.length ||
        !isPositiveFiniteRect(sys.bbox) ||
        !sys.firstMeasureId ||
        !sys.lastMeasureId
      ) {
        reasons.push(`Invalid SystemHitBox geometry at system ${s}`);
      }
    }
  }

  private checkStaves(
    score: ScoreDTO,
    rendered: RenderedScore,
    reasons: string[]
  ): ReadonlySet<string> {
    const expectedStaffIds = new Set<string>();
    const expectedStaffNById = new Map<string, number>();
    let staffN = 0;
    for (const part of score.parts) {
      for (const staff of part.staves) {
        staffN += 1;
        expectedStaffIds.add(staff.staffId);
        expectedStaffNById.set(staff.staffId, staffN);
        if (rendered.staffNByStaffId.get(staff.staffId) !== staffN) {
          reasons.push(`staffNByStaffId mismatch for ${staff.staffId}`);
        }
      }
    }
    if (rendered.staffNByStaffId.size !== expectedStaffIds.size) {
      reasons.push(
        `staffNByStaffId size ${rendered.staffNByStaffId.size} !== totalStaffCount ${expectedStaffIds.size}`
      );
    }

    const seenSystemStaff = new Set<string>();
    for (const st of rendered.staves) {
      const key = `${st.systemIndex}:${st.staffId}`;
      if (
        !expectedStaffIds.has(st.staffId) ||
        expectedStaffNById.get(st.staffId) !== st.staffN ||
        seenSystemStaff.has(key) ||
        !(st.staffTop < st.staffBottom) ||
        !Number.isFinite(st.leftX) ||
        !Number.isFinite(st.rightX) ||
        st.leftX > st.rightX
      ) {
        reasons.push(`Invalid StaffHitBox for ${key}`);
      }
      seenSystemStaff.add(key);
    }
    return expectedStaffIds;
  }

  private checkMeasures(score: ScoreDTO, rendered: RenderedScore, reasons: string[]): void {
    const hasPickup = score.measureMap[0]?.capacityOverride !== undefined;
    for (let i = 0; i < score.measureMap.length; i++) {
      const meta = score.measureMap[i]!;
      const isPickup = i === 0 && hasPickup;
      const expectedBarNum = isPickup ? 0 : hasPickup ? i : i + 1;
      const mBox = rendered.measures.get(meta.measureId);

      if (!mBox) {
        reasons.push(`Missing MeasureHitBox for ${meta.measureId}`);
        continue;
      }
      if (
        mBox.measureNumber !== expectedBarNum ||
        !isPositiveFiniteRect(mBox.bbox) ||
        !Number.isFinite(mBox.contentStartX) ||
        !Number.isFinite(mBox.contentEndX) ||
        mBox.contentStartX > mBox.contentEndX ||
        !(mBox.staffTop < mBox.staffBottom)
      ) {
        reasons.push(`Invalid MeasureHitBox geometry for ${meta.measureId}`);
      }
      if (isPickup) {
        if (mBox.mNumBBox !== null) {
          reasons.push(`Pickup bar ${meta.measureId} must have mNumBBox === null`);
        }
      } else if (!isPositiveFiniteRect(mBox.mNumBBox)) {
        reasons.push(`Missing or invalid mNumBBox on numbered bar ${meta.measureId}`);
      }
    }
    if (rendered.measures.size !== score.measureMap.length) {
      reasons.push(
        `MeasureHitBox count ${rendered.measures.size} !== AST measure count ${score.measureMap.length}`
      );
    }
  }

  private checkEvents(score: ScoreDTO, rendered: RenderedScore, reasons: string[]): void {
    const expectedEventIds = new Set<string>();
    let curStaffN = 0;
    for (const part of score.parts) {
      for (const staff of part.staves) {
        curStaffN += 1;
        for (const measure of staff.measures) {
          for (let vIdx = 0; vIdx < measure.voices.length; vIdx++) {
            const voice = measure.voices[vIdx]!;
            const expectedLayerN = (vIdx + 1) as LayerN;
            let prevAnchorX = -Infinity;

            for (const ev of voice.events) {
              expectedEventIds.add(ev.eventId);
              const eBox = rendered.events.get(ev.eventId);
              if (!eBox) {
                reasons.push(`Missing EventHitBox for ${ev.eventId}`);
                continue;
              }
              if (
                eBox.partId !== part.partId ||
                eBox.staffId !== staff.staffId ||
                eBox.voiceId !== voice.voiceId ||
                eBox.measureId !== measure.measureId ||
                eBox.staffN !== curStaffN ||
                eBox.layerN !== expectedLayerN ||
                !isPositiveFiniteRect(eBox.bbox) ||
                !Number.isFinite(eBox.anchorX) ||
                !Number.isFinite(eBox.noteheadCenterY) ||
                !(eBox.staffTop < eBox.staffBottom)
              ) {
                reasons.push(`Invalid EventHitBox metadata/geometry for ${ev.eventId}`);
                continue;
              }
              if (!(eBox.anchorX > prevAnchorX)) {
                reasons.push(
                  `Non-monotonic anchorX in (${measure.measureId}, ${staff.staffId}, ${voice.voiceId}) at ${ev.eventId}: ${eBox.anchorX} <= ${prevAnchorX}`
                );
              }
              prevAnchorX = eBox.anchorX;
            }
          }
        }
      }
    }

    if (rendered.events.size !== expectedEventIds.size) {
      reasons.push(
        `EventHitBox count ${rendered.events.size} !== AST event count ${expectedEventIds.size}`
      );
    }
  }
}

export function validateHitMapCoverage(score: ScoreDTO, rendered: RenderedScore): readonly string[] {
  return new HitMapCoverageSpec().failureReasons({ score, rendered });
}
