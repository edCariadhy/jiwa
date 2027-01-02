import type {
  Command,
  DynamicLevel,
  ScoreDTO,
  VoiceSlot,
} from "../../contracts";
import { Rational } from "../../contracts";
import { CursorPosition, getMeasureCapacity, type LocatedEvent } from "./cursor";

export type SelectionKind = "event" | "vertical-slice" | "voice-phrase" | "region-block";

export interface VocalSliceInfo {
  readonly measureId: string;
  readonly offset: Rational;
  readonly pitchedVocalCount: number;
  readonly eventIds: readonly string[];
}

const VOCAL_ROLES = new Set(["soprano", "alto", "tenor", "bass"]);

/**
 * Immutable 2D Selection Algebra Value Object enforcing a single contiguous rectangle.
 */
export class Selection2D {
  public readonly kind: SelectionKind;
  public readonly anchorStaffIdx: number;
  public readonly extentStaffIdx: number;
  public readonly startMeasureIdx: number;
  public readonly startOffset: Rational;
  public readonly endMeasureIdx: number;
  public readonly endOffset: Rational;
  public readonly voiceSlot: VoiceSlot;
  public readonly primaryEventId: string | null;
  public readonly startEventId: string | null;
  public readonly endEventId: string | null;

  private constructor(params: {
    kind: SelectionKind;
    anchorStaffIdx: number;
    extentStaffIdx: number;
    startMeasureIdx: number;
    startOffset: Rational;
    endMeasureIdx: number;
    endOffset: Rational;
    voiceSlot: VoiceSlot;
    primaryEventId: string | null;
    startEventId?: string | null;
    endEventId?: string | null;
  }) {
    this.kind = params.kind;
    this.anchorStaffIdx = params.anchorStaffIdx;
    this.extentStaffIdx = params.extentStaffIdx;
    this.startMeasureIdx = params.startMeasureIdx;
    this.startOffset = params.startOffset;
    this.endMeasureIdx = params.endMeasureIdx;
    this.endOffset = params.endOffset;
    this.voiceSlot = params.voiceSlot;
    this.primaryEventId = params.primaryEventId;
    this.startEventId = params.startEventId ?? null;
    this.endEventId = params.endEventId ?? null;
  }

  public static single(score: ScoreDTO, eventId: string): Selection2D | null {
    const loc = CursorPosition.findEventById(score, eventId);
    if (!loc) return null;
    const staves = CursorPosition.listStaves(score);
    const sIdx = Math.max(0, staves.findIndex((s) => s.staffId === loc.staffId));
    const endOff = loc.offset.add(Rational.fromFraction(loc.event.duration));
    return new Selection2D({
      kind: "event",
      anchorStaffIdx: sIdx,
      extentStaffIdx: sIdx,
      startMeasureIdx: loc.measureIndex,
      startOffset: loc.offset,
      endMeasureIdx: loc.measureIndex,
      endOffset: endOff,
      voiceSlot: loc.voiceSlot,
      primaryEventId: eventId,
      startEventId: eventId,
      endEventId: eventId,
    });
  }

  public static verticalSlice(
    score: ScoreDTO,
    measureId: string,
    offset: Rational,
  ): Selection2D | null {
    const staves = CursorPosition.listStaves(score);
    const vocalIndices: number[] = [];
    for (let i = 0; i < staves.length; i++) {
      if (VOCAL_ROLES.has(staves[i]!.partRole)) vocalIndices.push(i);
    }
    const minS = vocalIndices[0] ?? 0;
    const maxS = vocalIndices[vocalIndices.length - 1] ?? 0;
    const mIdx = Math.max(0, score.measureMap.findIndex((m) => m.measureId === measureId));
    const firstEv = CursorPosition.flattenEvents(score, staves[minS]?.staffId, 0).find(
      (e) =>
        e.measureIndex === mIdx &&
        e.offset.equals(offset) &&
        (e.event.kind === "rest" || e.event.grace === undefined),
    );
    const dur = firstEv ? Rational.fromFraction(firstEv.event.duration) : Rational.QUARTER;
    return new Selection2D({
      kind: "vertical-slice",
      anchorStaffIdx: minS,
      extentStaffIdx: maxS,
      startMeasureIdx: mIdx,
      startOffset: offset,
      endMeasureIdx: mIdx,
      endOffset: offset.add(dur),
      voiceSlot: 0,
      primaryEventId: firstEv?.event.eventId ?? null,
    });
  }

  public static voicePhrase(
    score: ScoreDTO,
    staffId: string,
    measureId: string,
    voiceSlot: VoiceSlot = 0,
  ): Selection2D | null {
    const staves = CursorPosition.listStaves(score);
    const sIdx = staves.findIndex((s) => s.staffId === staffId);
    if (sIdx < 0) return null;
    const mIdx = Math.max(0, score.measureMap.findIndex((m) => m.measureId === measureId));
    const events = CursorPosition.flattenEvents(score, staffId, voiceSlot).filter(
      (e) => e.measureIndex === mIdx,
    );
    const first = events[0];
    const last = events[events.length - 1];
    if (!first || !last) return null;
    return new Selection2D({
      kind: "voice-phrase",
      anchorStaffIdx: sIdx,
      extentStaffIdx: sIdx,
      startMeasureIdx: mIdx,
      startOffset: first.offset,
      endMeasureIdx: mIdx,
      endOffset: last.offset.add(Rational.fromFraction(last.event.duration)),
      voiceSlot,
      primaryEventId: first.event.eventId,
      startEventId: first.event.eventId,
      endEventId: last.event.eventId,
    });
  }

  public static regionBlock(
    score: ScoreDTO,
    staffIndices: readonly [number, number],
    startLoc: LocatedEvent,
    endLoc: LocatedEvent,
  ): Selection2D {
    const minS = Math.min(staffIndices[0], staffIndices[1]);
    const maxS = Math.max(staffIndices[0], staffIndices[1]);
    const startBeforeEnd =
      startLoc.measureIndex < endLoc.measureIndex ||
      (startLoc.measureIndex === endLoc.measureIndex &&
        (startLoc.offset.lt(endLoc.offset) ||
          (startLoc.offset.equals(endLoc.offset) && startLoc.eventIndex <= endLoc.eventIndex)));
    const first = startBeforeEnd ? startLoc : endLoc;
    const last = startBeforeEnd ? endLoc : startLoc;
    return new Selection2D({
      kind: minS === maxS && first.measureIndex === last.measureIndex ? "voice-phrase" : "region-block",
      anchorStaffIdx: minS,
      extentStaffIdx: maxS,
      startMeasureIdx: first.measureIndex,
      startOffset: first.offset,
      endMeasureIdx: last.measureIndex,
      endOffset: last.offset.add(Rational.fromFraction(last.event.duration)),
      voiceSlot: first.voiceSlot,
      primaryEventId: first.event.eventId,
      startEventId: first.event.eventId,
      endEventId: last.event.eventId,
    });
  }

  public extendHorizontal(score: ScoreDTO, delta: -1 | 1): Selection2D {
    const staves = CursorPosition.listStaves(score);
    const anchorStaff = staves[this.anchorStaffIdx];
    if (!anchorStaff) return this;
    const events = CursorPosition.flattenEvents(score, anchorStaff.staffId, this.voiceSlot);
    if (events.length === 0) return this;
    const endIdx =
      this.endEventId !== null
        ? events.findIndex((e) => e.event.eventId === this.endEventId)
        : events.findIndex(
            (e) =>
              e.measureIndex === this.endMeasureIdx &&
              e.offset.add(Rational.fromFraction(e.event.duration)).equals(this.endOffset),
          );
    const startIdx =
      this.startEventId !== null
        ? events.findIndex((e) => e.event.eventId === this.startEventId)
        : events.findIndex(
            (e) => e.measureIndex === this.startMeasureIdx && e.offset.equals(this.startOffset),
          );
    if (delta > 0) {
      const next = events[Math.min(events.length - 1, (endIdx >= 0 ? endIdx : 0) + 1)];
      if (!next) return this;
      return new Selection2D({
        ...this,
        kind: this.anchorStaffIdx === this.extentStaffIdx ? "voice-phrase" : "region-block",
        endMeasureIdx: next.measureIndex,
        endOffset: next.offset.add(Rational.fromFraction(next.event.duration)),
        endEventId: next.event.eventId,
      });
    }
    const prev = events[Math.max(0, (startIdx >= 0 ? startIdx : 0) - 1)];
    if (!prev) return this;
    return new Selection2D({
      ...this,
      kind: this.anchorStaffIdx === this.extentStaffIdx ? "voice-phrase" : "region-block",
      startMeasureIdx: prev.measureIndex,
      startOffset: prev.offset,
      startEventId: prev.event.eventId,
    });
  }

  public extendVertical(score: ScoreDTO, delta: -1 | 1): Selection2D {
    const staves = CursorPosition.listStaves(score);
    if (staves.length === 0) return this;
    const nextExtent = Math.max(0, Math.min(staves.length - 1, this.extentStaffIdx + delta));
    const minS = Math.min(this.anchorStaffIdx, nextExtent);
    const maxS = Math.max(this.anchorStaffIdx, nextExtent);
    return new Selection2D({
      ...this,
      kind: minS === maxS ? "event" : "region-block",
      extentStaffIdx: nextExtent,
    });
  }

  public resolveLocatedEvents(score: ScoreDTO): readonly LocatedEvent[] {
    if (this.kind === "event" && this.primaryEventId !== null) {
      const loc = CursorPosition.findEventById(score, this.primaryEventId);
      return loc ? [loc] : [];
    }
    const staves = CursorPosition.listStaves(score);
    const minS = Math.min(this.anchorStaffIdx, this.extentStaffIdx);
    const maxS = Math.max(this.anchorStaffIdx, this.extentStaffIdx);
    if (minS === maxS && this.startEventId !== null && this.endEventId !== null) {
      const st = staves[minS];
      if (st) {
        const evs = CursorPosition.flattenEvents(score, st.staffId, this.voiceSlot);
        const i0 = evs.findIndex((e) => e.event.eventId === this.startEventId);
        const i1 = evs.findIndex((e) => e.event.eventId === this.endEventId);
        if (i0 >= 0 && i1 >= 0) {
          return evs.slice(Math.min(i0, i1), Math.max(i0, i1) + 1);
        }
      }
    }
    const out: LocatedEvent[] = [];
    for (let s = minS; s <= maxS; s++) {
      const st = staves[s];
      if (!st) continue;
      const evs = CursorPosition.flattenEvents(score, st.staffId, this.voiceSlot);
      for (const item of evs) {
        if (item.measureIndex < this.startMeasureIdx || item.measureIndex > this.endMeasureIdx) {
          continue;
        }
        if (item.event.duration.num === 0) {
          if (this.kind === "vertical-slice") continue;
          const afterStart =
            item.measureIndex > this.startMeasureIdx || item.offset.gte(this.startOffset);
          const beforeEnd =
            item.measureIndex < this.endMeasureIdx ||
            item.offset.lt(this.endOffset) ||
            (item.offset.equals(this.endOffset) &&
              item.offset.equals(getMeasureCapacity(score, item.measureIndex)));
          if (afterStart && beforeEnd) out.push(item);
          continue;
        }
        const evEnd = item.offset.add(Rational.fromFraction(item.event.duration));
        if (item.measureIndex === this.startMeasureIdx && evEnd.lte(this.startOffset)) continue;
        if (item.measureIndex === this.endMeasureIdx && item.offset.gte(this.endOffset)) continue;
        out.push(item);
      }
    }
    return out;
  }

  public resolveEventIds(score: ScoreDTO): readonly string[] {
    return this.resolveLocatedEvents(score).map((e) => e.event.eventId);
  }

  public resolveVocalSliceInfo(score: ScoreDTO): VocalSliceInfo | null {
    const tiedIds = CursorPosition.findTiedContinuationIds(score);
    const events = this.resolveLocatedEvents(score).filter(
      (e) =>
        VOCAL_ROLES.has(e.partRole) &&
        e.event.kind === "note" &&
        e.event.grace === undefined &&
        !tiedIds.has(e.event.eventId),
    );
    const first = events[0];
    if (!first) return null;
    const measureId = score.measureMap[this.startMeasureIdx]?.measureId ?? first.measureId;
    return {
      measureId,
      offset: this.startOffset,
      pitchedVocalCount: new Set(events.map((e) => e.partId)).size,
      eventIds: events.map((e) => e.event.eventId),
    };
  }

  public buildTransposeBatch(
    score: ScoreDTO,
    mod: { readonly diatonicSteps?: number; readonly octaves?: number },
  ): Command {
    const items = this.resolveLocatedEvents(score).filter(
      (e) => e.event.kind === "note" || e.event.kind === "chord",
    );
    return {
      type: "BatchCommand",
      label: "Transpose Selection",
      commands: items.map((item) => ({
        type: "TransposeEvent",
        measureId: item.measureId,
        voiceId: item.voiceId,
        eventId: item.event.eventId,
        diatonicSteps: mod.diatonicSteps,
        octaves: mod.octaves,
      })),
    };
  }

  public buildDeleteBatch(score: ScoreDTO): Command {
    const items = this.resolveLocatedEvents(score).filter(
      (e) => e.event.kind === "note" || e.event.kind === "chord",
    );
    return {
      type: "BatchCommand",
      label: "Delete Selection",
      commands: items.map((item) => ({
        type: "DeleteEvent",
        measureId: item.measureId,
        voiceId: item.voiceId,
        eventId: item.event.eventId,
      })),
    };
  }

  public buildDynamicBatch(score: ScoreDTO, level: DynamicLevel | null): Command | null {
    const items = this.resolveLocatedEvents(score);
    const firstByStaff = new Map<string, LocatedEvent>();
    for (const item of items) {
      if (!firstByStaff.has(item.staffId)) firstByStaff.set(item.staffId, item);
    }
    if (firstByStaff.size === 0) return null;
    return {
      type: "BatchCommand",
      label: level === null ? "Clear Dynamic" : `Dynamic ${level}`,
      commands: Array.from(firstByStaff.values()).map((item) => ({
        type: "SetDynamic",
        staffId: item.staffId,
        startEventId: item.event.eventId,
        level,
      })),
    };
  }

  public buildSlurOrHairpinCommand(
    score: ScoreDTO,
    kind: "slur" | "cresc" | "dim",
  ): Command | null {
    const items = this.resolveLocatedEvents(score);
    if (items.length < 2) return null;
    const first = items[0]!;
    const sameStaff = items.filter((i) => i.staffId === first.staffId);
    if (sameStaff.length < 2) return null;
    const start = sameStaff[0]!;
    const end = sameStaff[sameStaff.length - 1]!;
    if (kind === "slur") {
      return {
        type: "AddSpan",
        span: {
          kind: "slur",
          staffId: start.staffId,
          voiceSlot: start.voiceSlot,
          startEventId: start.event.eventId,
          endEventId: end.event.eventId,
        },
      };
    }
    return {
      type: "AddSpan",
      span: {
        kind: "hairpin",
        staffId: start.staffId,
        startEventId: start.event.eventId,
        endEventId: end.event.eventId,
        direction: kind,
      },
    };
  }
}
