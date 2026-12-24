import type { Rect, RenderedScore } from "../../contracts/engraver";
import { Rational } from "../../contracts/rational";
import type { LyricDTO, Pitch, PitchStep, ScoreDTO } from "../../contracts/score";
import { ClefSpec } from "./clef";
import { KeySignatureSpec } from "./keySignature";
import { MetricContext } from "./metricContext";
import type { Specification } from "./ports";
import { SpanIndex, type EventLocation } from "./spanIndex";

const VALID_STEPS: ReadonlySet<PitchStep> = new Set(["C", "D", "E", "F", "G", "A", "B"]);
const STEP_SEMITONE: Readonly<Record<PitchStep, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};
const VALID_SYLLABICS: ReadonlySet<string> = new Set(["single", "begin", "middle", "end"]);
const MIN_MIDI_PITCH = 21; // A0
const MAX_MIDI_PITCH = 108; // C8

function computeMidiPitch(pitch: Pitch): number {
  return (pitch.octave + 1) * 12 + STEP_SEMITONE[pitch.step] + pitch.alter;
}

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

function validateLyrics(eventId: string, lyrics: readonly LyricDTO[], reasons: string[]): void {
  const seenVerses = new Set<number>();
  for (const l of lyrics) {
    if (l.verse !== 1 && l.verse !== 2 && l.verse !== 3 && l.verse !== 4) {
      reasons.push(`Invalid lyric verse on ${eventId}: ${String(l.verse)}`);
    } else if (seenVerses.has(l.verse)) {
      reasons.push(`Duplicate lyric verse ${l.verse} on ${eventId}`);
    } else {
      seenVerses.add(l.verse);
    }
    if (typeof l.text !== "string") {
      reasons.push(`Invalid lyric text on ${eventId}`);
    }
    if (!VALID_SYLLABICS.has(l.syllabic)) {
      reasons.push(`Invalid lyric syllabic on ${eventId}: ${String(l.syllabic)}`);
    }
  }
}

/** Specification validating v2.0 multistaff/multi-voice ScoreDTO invariants before serialization. */
export class EngraverInputSpec implements Specification<ScoreDTO> {
  isSatisfiedBy(score: ScoreDTO): boolean {
    return this.failureReasons(score).length === 0;
  }

  failureReasons(score: ScoreDTO): readonly string[] {
    const reasons: string[] = [];
    if (!score || typeof score !== "object") {
      return ["ScoreDTO must be an object"];
    }
    if (score.schemaVersion !== "2.0") {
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
    if (!Array.isArray(score.parts) || score.parts.length === 0) {
      reasons.push("parts must contain at least one part");
      return reasons;
    }

    const seenMetaIds = new Set<string>();
    const hasPickup = firstMeta.capacityOverride !== undefined;
    let activeTs = firstMeta.timeSignature;
    const metricContexts: MetricContext[] = [];

    for (let i = 0; i < score.measureMap.length; i++) {
      const meta = score.measureMap[i];
      if (!meta) {
        reasons.push(`Missing measureMap entry at index ${i}`);
        continue;
      }
      if (meta.index !== i) {
        reasons.push(`measureMap[${i}].index expected ${i}, got ${meta.index}`);
      }
      if (!meta.measureId || seenMetaIds.has(meta.measureId)) {
        reasons.push(`Duplicate or empty measureId at index ${i}: ${meta.measureId}`);
      } else {
        seenMetaIds.add(meta.measureId);
      }
      if (meta.keySignature) {
        try {
          KeySignatureSpec.fromDTO(meta.keySignature);
        } catch (err) {
          reasons.push(err instanceof Error ? err.message : `Invalid keySignature at index ${i}`);
        }
      }
      if (meta.timeSignature) {
        activeTs = meta.timeSignature;
      }
      try {
        metricContexts.push(new MetricContext(meta, activeTs, hasPickup));
      } catch (err) {
        reasons.push(err instanceof Error ? err.message : `Invalid metric context at index ${i}`);
      }
    }

    const seenPartIds = new Set<string>();
    const seenStaffIds = new Set<string>();
    const seenVoiceIds = new Set<string>();
    const seenEventIds = new Set<string>();
    const staffNByStaffId = new Map<string, number>();
    const eventLocationById = new Map<string, EventLocation>();
    let staffCounter = 0;

    for (const part of score.parts) {
      if (!part.partId || seenPartIds.has(part.partId)) {
        reasons.push(`Duplicate or empty partId: ${part.partId}`);
      } else {
        seenPartIds.add(part.partId);
      }
      if (!Array.isArray(part.staves) || part.staves.length === 0) {
        reasons.push(`Part ${part.partId} must contain at least one staff`);
        continue;
      }
      if (part.role === "piano" && part.staves.length !== 2) {
        reasons.push(`Piano part ${part.partId} must contain exactly 2 staves`);
      }

      for (const staff of part.staves) {
        if (!staff.staffId || seenStaffIds.has(staff.staffId)) {
          reasons.push(`Duplicate or empty staffId: ${staff.staffId}`);
        } else {
          seenStaffIds.add(staff.staffId);
          staffCounter += 1;
          staffNByStaffId.set(staff.staffId, staffCounter);
        }

        try {
          ClefSpec.fromKind(staff.clef);
        } catch (err) {
          reasons.push(err instanceof Error ? err.message : `Invalid clef on ${staff.staffId}`);
        }

        if (!Array.isArray(staff.measures) || staff.measures.length !== score.measureMap.length) {
          reasons.push(
            `Measure count mismatch on staff ${staff.staffId}: measureMap=${score.measureMap.length}, staff=${staff.measures?.length ?? 0}`
          );
          continue;
        }

        for (let i = 0; i < staff.measures.length; i++) {
          const meta = score.measureMap[i];
          const measure = staff.measures[i];
          const ctx = metricContexts[i];
          if (!meta || !measure) continue;

          if (meta.measureId !== measure.measureId) {
            reasons.push(
              `measureId mismatch on staff ${staff.staffId} index ${i}: ${meta.measureId} !== ${measure.measureId}`
            );
          }
          if (!Array.isArray(measure.voices) || measure.voices.length < 1 || measure.voices.length > 2) {
            reasons.push(`Measure ${meta.measureId} on staff ${staff.staffId} must have 1 or 2 voices`);
            continue;
          }

          for (let vIdx = 0; vIdx < measure.voices.length; vIdx++) {
            const voice = measure.voices[vIdx]!;
            if (!voice.voiceId || seenVoiceIds.has(voice.voiceId)) {
              reasons.push(`Duplicate or empty voiceId in ${meta.measureId}: ${voice.voiceId}`);
            } else {
              seenVoiceIds.add(voice.voiceId);
            }
            if (!Array.isArray(voice.events) || voice.events.length === 0) {
              reasons.push(`Voice ${voice.voiceId} in ${meta.measureId} must have at least one event`);
              continue;
            }

            let sumDuration = Rational.ZERO;
            for (const ev of voice.events) {
              if (!ev.eventId || seenEventIds.has(ev.eventId)) {
                reasons.push(`Duplicate or empty eventId in ${meta.measureId}: ${ev.eventId}`);
              } else {
                seenEventIds.add(ev.eventId);
                eventLocationById.set(ev.eventId, {
                  measureId: meta.measureId,
                  staffId: staff.staffId,
                  voiceId: voice.voiceId,
                  voiceSlot: vIdx as 0 | 1,
                });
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
                } else {
                  const midi = computeMidiPitch(p);
                  if (midi < MIN_MIDI_PITCH || midi > MAX_MIDI_PITCH) {
                    reasons.push(
                      `Pitch out of A0..C8 (MIDI 21..108) range on note ${ev.eventId}: midi=${midi}`
                    );
                  }
                }
                if (ev.lyrics) {
                  validateLyrics(ev.eventId, ev.lyrics, reasons);
                }
              } else if (ev.kind !== "rest") {
                reasons.push(`Unsupported event kind on ${String((ev as { eventId?: unknown }).eventId)}`);
              }
            }

            if (ctx && !sumDuration.equals(ctx.effectiveCapacity())) {
              reasons.push(
                `Measure ${meta.measureId} staff ${staff.staffId} voice ${voice.voiceId} sum ${sumDuration.num}/${sumDuration.den} !== capacity ${ctx.effectiveCapacity().num}/${ctx.effectiveCapacity().den}`
              );
            }
          }
        }
      }
    }

    if (!Array.isArray(score.spans)) {
      reasons.push("spans must be an array");
    } else {
      try {
        SpanIndex.fromScore(score, eventLocationById, staffNByStaffId);
      } catch (err) {
        reasons.push(err instanceof Error ? err.message : "Invalid score spans");
      }
    }

    return reasons;
  }
}

export interface HitMapCoverageCandidate {
  readonly score: ScoreDTO;
  readonly rendered: RenderedScore;
}

/** Specification enforcing EI-1 1:1 multistaff AST-to-HitBox bijection and geometry invariants. */
export class HitMapCoverageSpec implements Specification<HitMapCoverageCandidate> {
  isSatisfiedBy(candidate: HitMapCoverageCandidate): boolean {
    return this.failureReasons(candidate).length === 0;
  }

  failureReasons(candidate: HitMapCoverageCandidate): readonly string[] {
    const { score, rendered } = candidate;
    const reasons: string[] = [];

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

    const expectedStavesLen = rendered.systems.length * expectedStaffIds.size;
    if (rendered.staves.length !== expectedStavesLen) {
      reasons.push(
        `StaffHitBox count ${rendered.staves.length} !== systems(${rendered.systems.length}) * staves(${expectedStaffIds.size})`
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

    const hasPickup = score.measureMap[0]?.capacityOverride !== undefined;
    for (let i = 0; i < score.measureMap.length; i++) {
      const meta = score.measureMap[i]!;
      const isPickup = i === 0 && hasPickup;
      const expectedBarNum = isPickup ? 0 : hasPickup ? i : i + 1;
      const mBox = rendered.measures.get(meta.measureId);

      if (!mBox) {
        reasons.push(`Missing MeasureHitBox for ${meta.measureId}`);
      } else {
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
    }
    if (rendered.measures.size !== score.measureMap.length) {
      reasons.push(
        `MeasureHitBox count ${rendered.measures.size} !== AST measure count ${score.measureMap.length}`
      );
    }

    const expectedEventIds = new Set<string>();
    let curStaffN = 0;
    for (const part of score.parts) {
      for (const staff of part.staves) {
        curStaffN += 1;
        for (const measure of staff.measures) {
          for (let vIdx = 0; vIdx < measure.voices.length; vIdx++) {
            const voice = measure.voices[vIdx]!;
            const expectedLayerN = (vIdx + 1) as 1 | 2;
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

    return reasons;
  }
}

export function validateEngraverInput(score: ScoreDTO): readonly string[] {
  return new EngraverInputSpec().failureReasons(score);
}

export function validateHitMapCoverage(score: ScoreDTO, rendered: RenderedScore): readonly string[] {
  return new HitMapCoverageSpec().failureReasons({ score, rendered });
}
