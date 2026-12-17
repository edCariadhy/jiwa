import type {
  EventDTO,
  KeySignature,
  MeasureDTO,
  ScoreDTO,
  Tempo,
  TimeSignature,
} from "../../contracts";
import { RationalOffset } from "./rational";

export interface LocatedEvent {
  readonly measureId: string;
  readonly measureIndex: number;
  readonly voiceId: string;
  readonly eventIndex: number;
  readonly event: EventDTO;
  readonly offset: RationalOffset;
}

export function getRootTimeSignature(score: ScoreDTO): TimeSignature {
  return score.measureMap[0]?.timeSignature ?? { beats: 4, beatType: 4 };
}

export function getActiveKeySignature(score: ScoreDTO): KeySignature {
  return score.measureMap[0]?.keySignature ?? { fifths: 0, mode: "major" };
}

export function getActiveTempo(score: ScoreDTO): Tempo {
  return score.measureMap[0]?.tempo ?? { beatUnit: { num: 1, den: 4 }, bpm: 120 };
}

function getPrimaryMeasures(score: ScoreDTO): readonly MeasureDTO[] {
  return score.parts[0]?.staves[0]?.measures ?? [];
}

/**
 * Pure read-only cursor position over ScoreDTO (SlotCursor | GhostEndCursor).
 */
export class CursorPosition {
  private static readonly GHOST_INSTANCE = new CursorPosition("ghost-end", null, null, null);

  public readonly kind: "slot" | "ghost-end";
  public readonly measureId: string | null;
  public readonly voiceId: string | null;
  public readonly offset: RationalOffset | null;

  private constructor(
    kind: "slot" | "ghost-end",
    measureId: string | null,
    voiceId: string | null,
    offset: RationalOffset | null,
  ) {
    this.kind = kind;
    this.measureId = measureId;
    this.voiceId = voiceId;
    this.offset = offset;
  }

  public static slot(
    measureId: string,
    voiceId: string,
    offset: RationalOffset,
  ): CursorPosition {
    return new CursorPosition("slot", measureId, voiceId, offset);
  }

  public static ghostEnd(): CursorPosition {
    return CursorPosition.GHOST_INSTANCE;
  }

  public static startOfScore(score: ScoreDTO): CursorPosition {
    const firstMeasure = getPrimaryMeasures(score)[0];
    const firstVoice = firstMeasure?.voices[0];
    if (!firstMeasure || !firstVoice) {
      return CursorPosition.ghostEnd();
    }
    return CursorPosition.slot(firstMeasure.measureId, firstVoice.voiceId, RationalOffset.ZERO);
  }

  public static flattenEvents(score: ScoreDTO): readonly LocatedEvent[] {
    const measures = getPrimaryMeasures(score);
    const out: LocatedEvent[] = [];
    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const measure = measures[mIdx];
      const voice = measure?.voices[0];
      if (!measure || !voice) continue;
      let cursor = RationalOffset.ZERO;
      for (let eIdx = 0; eIdx < voice.events.length; eIdx++) {
        const event = voice.events[eIdx];
        if (!event) continue;
        out.push({
          measureId: measure.measureId,
          measureIndex: mIdx,
          voiceId: voice.voiceId,
          eventIndex: eIdx,
          event,
          offset: cursor,
        });
        cursor = cursor.add(RationalOffset.fromFraction(event.duration));
      }
    }
    return out;
  }

  public static findEventById(score: ScoreDTO, eventId: string): LocatedEvent | null {
    const all = CursorPosition.flattenEvents(score);
    return all.find((item) => item.event.eventId === eventId) ?? null;
  }

  public static stepEvent(
    score: ScoreDTO,
    currentEventId: string,
    delta: -1 | 1,
  ): LocatedEvent | null {
    const all = CursorPosition.flattenEvents(score);
    if (all.length === 0) return null;
    const idx = all.findIndex((item) => item.event.eventId === currentEventId);
    if (idx < 0) return all[0] ?? null;
    const targetIdx = Math.max(0, Math.min(all.length - 1, idx + delta));
    return all[targetIdx] ?? null;
  }

  public static stepMeasure(
    score: ScoreDTO,
    currentEventId: string,
    delta: -1 | 1,
  ): LocatedEvent | null {
    const all = CursorPosition.flattenEvents(score);
    if (all.length === 0) return null;
    const current = all.find((item) => item.event.eventId === currentEventId);
    if (!current) return all[0] ?? null;
    const targetMeasureIdx = Math.max(
      0,
      Math.min(score.measureMap.length - 1, current.measureIndex + delta),
    );
    return all.find((item) => item.measureIndex === targetMeasureIdx) ?? current;
  }

  public static jumpBoundary(
    score: ScoreDTO,
    edge: "start" | "end",
  ): LocatedEvent | null {
    const all = CursorPosition.flattenEvents(score);
    if (all.length === 0) return null;
    return edge === "start" ? (all[0] ?? null) : (all[all.length - 1] ?? null);
  }

  public static previousEventBeforeSlot(
    score: ScoreDTO,
    cursor: CursorPosition,
  ): LocatedEvent | null {
    const all = CursorPosition.flattenEvents(score);
    if (all.length === 0) return null;
    if (cursor.isGhostEnd()) {
      return all[all.length - 1] ?? null;
    }
    const target = cursor.resolveEventAt(score);
    if (!target) {
      return all[all.length - 1] ?? null;
    }
    const idx = all.findIndex((item) => item.event.eventId === target.event.eventId);
    if (idx <= 0) return null;
    return all[idx - 1] ?? null;
  }

  public isGhostEnd(): boolean {
    return this.kind === "ghost-end";
  }

  public equals(other: CursorPosition): boolean {
    if (this.kind !== other.kind) return false;
    if (this.kind === "ghost-end") return true;
    return (
      this.measureId === other.measureId &&
      this.voiceId === other.voiceId &&
      this.offset !== null &&
      other.offset !== null &&
      this.offset.equals(other.offset)
    );
  }

  public resolveEventAt(score: ScoreDTO): LocatedEvent | null {
    if (this.kind === "ghost-end" || !this.measureId || !this.offset) {
      return null;
    }
    const measures = getPrimaryMeasures(score);
    const mIdx = measures.findIndex((m) => m.measureId === this.measureId);
    if (mIdx < 0) return null;
    const measure = measures[mIdx];
    const voice =
      measure?.voices.find((v) => v.voiceId === this.voiceId) ?? measure?.voices[0];
    if (!measure || !voice) return null;

    let acc = RationalOffset.ZERO;
    for (let eIdx = 0; eIdx < voice.events.length; eIdx++) {
      const event = voice.events[eIdx];
      if (!event) continue;
      const dur = RationalOffset.fromFraction(event.duration);
      const end = acc.add(dur);
      if (acc.equals(this.offset) || (acc.lte(this.offset) && this.offset.lt(end))) {
        return {
          measureId: measure.measureId,
          measureIndex: mIdx,
          voiceId: voice.voiceId,
          eventIndex: eIdx,
          event,
          offset: acc,
        };
      }
      acc = end;
    }
    return null;
  }

  public advanceAfterInsert(
    score: ScoreDTO,
    insertedMeasureId: string,
    insertedOffset: RationalOffset,
    insertedDuration: RationalOffset,
  ): CursorPosition {
    const mIdx = score.measureMap.findIndex((m) => m.measureId === insertedMeasureId);
    if (mIdx < 0) {
      return CursorPosition.ghostEnd();
    }
    const meta = score.measureMap[mIdx];
    const measures = getPrimaryMeasures(score);
    const measure = measures[mIdx];
    const voiceId = measure?.voices[0]?.voiceId ?? this.voiceId ?? "v_1";
    if (!meta) {
      return CursorPosition.ghostEnd();
    }
    const rootTs = getRootTimeSignature(score);
    const capacity = RationalOffset.effectiveCapacity(meta, rootTs);
    const nextOffset = insertedOffset.add(insertedDuration);
    if (nextOffset.lt(capacity)) {
      return CursorPosition.slot(insertedMeasureId, voiceId, nextOffset);
    }
    const nextMeta = score.measureMap[mIdx + 1];
    const nextMeasure = measures[mIdx + 1];
    if (nextMeta && nextMeasure) {
      const nextVoiceId = nextMeasure.voices[0]?.voiceId ?? voiceId;
      return CursorPosition.slot(nextMeta.measureId, nextVoiceId, RationalOffset.ZERO);
    }
    return CursorPosition.ghostEnd();
  }
}
