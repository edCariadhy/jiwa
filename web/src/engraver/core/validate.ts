import { Rational } from "../../contracts/rational";
import type {
  ChordEventDTO,
  EventDTO,
  LyricDTO,
  NoteEventDTO,
  ScoreDTO,
  VoiceSlot,
} from "../../contracts/score";
import { ClefSpec } from "./clef";
import { EventExpressionSpec } from "./expression";
import { KeySignatureSpec } from "./keySignature";
import { MetricContext } from "./metricContext";
import type { Specification } from "./ports";
import { RepeatVoltaSpec } from "./repeats";
import { TranspositionSpec, isValidPartRole } from "./scoreDef";
import {
  SpanIndex,
  computeMidiPitch,
  isValidPitchInRange,
  type EventLocation,
} from "./spanIndex";
import { GraceTupletSpec } from "./tupletGrace";

export {
  HitMapCoverageSpec,
  validateHitMapCoverage,
  type HitMapCoverageCandidate,
} from "./hitMapCoverageSpec";

const MAX_VOICES_PER_STAFF = 4;
const VALID_SYLLABICS: ReadonlySet<string> = new Set(["single", "begin", "middle", "end"]);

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

function validateNoteEvent(ev: NoteEventDTO, reasons: string[]): void {
  if ((ev as { pitches?: unknown }).pitches !== undefined) {
    reasons.push(`Note event ${ev.eventId} must not contain pitches`);
  }
  const pitch = ev.pitch;
  if (!isValidPitchInRange(pitch)) {
    const raw = pitch as { step?: string; octave?: number; alter?: number } | null | undefined;
    const validStep =
      raw && (raw.step === "C" || raw.step === "D" || raw.step === "E" || raw.step === "F" || raw.step === "G" || raw.step === "A" || raw.step === "B");
    if (
      validStep &&
      Number.isInteger(raw.octave) &&
      Number.isInteger(raw.alter) &&
      (raw.alter as number) >= -2 &&
      (raw.alter as number) <= 2
    ) {
      const midi = computeMidiPitch(raw as NoteEventDTO["pitch"]);
      reasons.push(`Pitch out of A0..C8 (MIDI 21..108) range on note ${ev.eventId}: midi=${midi}`);
    } else {
      reasons.push(`Invalid pitch on note ${ev.eventId}`);
    }
  }
  if (ev.lyrics) {
    validateLyrics(ev.eventId, ev.lyrics, reasons);
  }
}

function validateChordEvent(ev: ChordEventDTO, reasons: string[]): void {
  if ((ev as { pitch?: unknown }).pitch !== undefined) {
    reasons.push(`Chord event ${ev.eventId} must not contain singular pitch`);
  }
  if (!Array.isArray(ev.pitches) || ev.pitches.length < 2) {
    reasons.push(`Chord event ${ev.eventId} must contain at least 2 pitches`);
    return;
  }

  let prevMidi = -Infinity;
  for (let i = 0; i < ev.pitches.length; i++) {
    const p = ev.pitches[i];
    if (!isValidPitchInRange(p)) {
      reasons.push(`Invalid or out-of-range pitch at index ${i} on chord ${ev.eventId}`);
      return;
    }
    const midi = computeMidiPitch(p);
    if (midi <= prevMidi) {
      reasons.push(
        `Chord event ${ev.eventId} pitches must be strictly ascending MIDI (${prevMidi} >= ${midi} at index ${i})`
      );
      return;
    }
    prevMidi = midi;
  }

  if (ev.lyrics) {
    validateLyrics(ev.eventId, ev.lyrics, reasons);
  }
}

function validateEventPayload(ev: EventDTO, reasons: string[]): void {
  if (ev.kind === "note") {
    validateNoteEvent(ev, reasons);
    EventExpressionSpec.validateEvent(ev, reasons);
    return;
  }
  if (ev.kind === "chord") {
    validateChordEvent(ev, reasons);
    EventExpressionSpec.validateEvent(ev, reasons);
    return;
  }
  if (ev.kind === "rest") {
    const raw = ev as { pitch?: unknown; pitches?: unknown; lyrics?: unknown };
    if (raw.pitch !== undefined || raw.pitches !== undefined || raw.lyrics !== undefined) {
      reasons.push(`Rest event ${ev.eventId} must not carry pitch, pitches, or lyrics`);
    }
    EventExpressionSpec.validateEvent(ev, reasons);
    return;
  }
  reasons.push(`Unsupported event kind on ${String((ev as { eventId?: unknown }).eventId)}`);
}

/** Specification validating v2.0 multistaff, 4-voice, and chord ScoreDTO invariants before serialization. */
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

    const metricContexts = this.validateMeasureMap(score, reasons);
    const { eventLocationById, staffNByStaffId } = this.validateParts(score, metricContexts, reasons);

    if (!Array.isArray(score.spans)) {
      reasons.push("spans must be an array");
    } else {
      this.validateControlIdCollisions(score, eventLocationById, reasons);
      try {
        SpanIndex.fromScore(score, eventLocationById, staffNByStaffId);
      } catch (err) {
        reasons.push(err instanceof Error ? err.message : "Invalid score spans");
      }
    }

    return reasons;
  }

  private validateControlIdCollisions(
    score: ScoreDTO,
    eventLocationById: ReadonlyMap<string, EventLocation>,
    reasons: string[]
  ): void {
    const usedIds = new Set<string>();
    for (const meta of score.measureMap) {
      if (meta?.measureId) usedIds.add(meta.measureId);
    }
    for (const eventId of eventLocationById.keys()) {
      usedIds.add(eventId);
    }
    for (const span of score.spans) {
      if (span?.spanId) usedIds.add(span.spanId);
    }
    for (const loc of eventLocationById.values()) {
      if (!loc.event) continue;
      for (const ctrlId of EventExpressionSpec.collectControlIds(loc.event)) {
        if (usedIds.has(ctrlId)) {
          reasons.push(`Control event ID collision: ${ctrlId} already exists in score`);
        }
      }
    }
  }

  private validateMeasureMap(score: ScoreDTO, reasons: string[]): MetricContext[] {
    const seenMetaIds = new Set<string>();
    const hasPickup = score.measureMap[0]?.capacityOverride !== undefined;
    let activeTs = score.measureMap[0]!.timeSignature!;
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

    RepeatVoltaSpec.validateMeasureMap(score.measureMap, reasons);
    return metricContexts;
  }

  private validateParts(
    score: ScoreDTO,
    metricContexts: readonly MetricContext[],
    reasons: string[]
  ): {
    readonly eventLocationById: Map<string, EventLocation>;
    readonly staffNByStaffId: Map<string, number>;
  } {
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
      if (!isValidPartRole(part.role)) {
        reasons.push(`Invalid part role on ${part.partId}: ${String(part.role)}`);
      }
      TranspositionSpec.validate(part.transpose, part.partId, reasons);
      if (!Array.isArray(part.staves) || part.staves.length === 0) {
        reasons.push(`Part ${part.partId} must contain at least one staff`);
        continue;
      }
      if (part.role === "piano" && part.staves.length !== 2) {
        reasons.push(`Piano part ${part.partId} must contain exactly 2 staves`);
      }
      if (part.role === "organ" && (part.staves.length < 1 || part.staves.length > 2)) {
        reasons.push(`Organ part ${part.partId} must contain 1 or 2 staves`);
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
          if (
            !Array.isArray(measure.voices) ||
            measure.voices.length < 1 ||
            measure.voices.length > MAX_VOICES_PER_STAFF
          ) {
            reasons.push(
              `Measure ${meta.measureId} on staff ${staff.staffId} must have 1 to ${MAX_VOICES_PER_STAFF} voices`
            );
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
                  voiceSlot: vIdx as VoiceSlot,
                  event: ev,
                });
              }

              try {
                const dur = Rational.fromFraction(ev.duration);
                GraceTupletSpec.validateEvent(ev, dur, reasons);
                sumDuration = sumDuration.add(dur);
              } catch (err) {
                reasons.push(err instanceof Error ? err.message : `Invalid duration on ${ev.eventId}`);
              }

              validateEventPayload(ev, reasons);
            }

            GraceTupletSpec.validateVoiceTupletGroups(voice.voiceId, voice.events, reasons);
            if (ctx && !sumDuration.equals(ctx.effectiveCapacity())) {
              reasons.push(
                `Measure ${meta.measureId} staff ${staff.staffId} voice ${voice.voiceId} sum ${sumDuration.num}/${sumDuration.den} !== capacity ${ctx.effectiveCapacity().num}/${ctx.effectiveCapacity().den}`
              );
            }
          }
        }
      }
    }

    return { eventLocationById, staffNByStaffId };
  }
}

export function validateEngraverInput(score: ScoreDTO): readonly string[] {
  return new EngraverInputSpec().failureReasons(score);
}
