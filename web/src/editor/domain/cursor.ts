import type {
  EventDTO,
  KeySignature,
  MeasureDTO,
  PartRole,
  Pitch,
  ScoreDTO,
  Tempo,
  TimeSignature,
  VoiceSlot,
} from "../../contracts";
import { Rational } from "../../contracts";

const CURSOR_STEP_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function pitchMidi(p: Pitch): number {
  return (p.octave + 1) * 12 + (CURSOR_STEP_SEMITONE[p.step] ?? 0) + p.alter;
}

export interface LocatedEvent {
  readonly partId: string;
  readonly partRole: PartRole;
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly voiceId: string;
  readonly measureId: string;
  readonly measureIndex: number;
  readonly eventIndex: number;
  readonly event: EventDTO;
  readonly offset: Rational;
}

export interface StaffDescriptor {
  readonly partId: string;
  readonly partRole: PartRole;
  readonly staffId: string;
  readonly staffIndex: number;
  readonly measures: readonly MeasureDTO[];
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

export function getTimeSignatureAt(score: ScoreDTO, measureIndex: number): TimeSignature {
  let active = getRootTimeSignature(score);
  const limit = Math.min(measureIndex, score.measureMap.length - 1);
  for (let i = 0; i <= limit; i++) {
    const ts = score.measureMap[i]?.timeSignature;
    if (ts) active = ts;
  }
  return active;
}

export function getMeasureCapacity(score: ScoreDTO, measureIndex: number): Rational {
  const meta = score.measureMap[measureIndex];
  if (!meta) return Rational.ONE;
  return Rational.effectiveCapacity(meta, getTimeSignatureAt(score, measureIndex));
}

/**
 * Pure read-only multistaff cursor position over ScoreDTO (SlotCursor | GhostEndCursor).
 */
export class CursorPosition {
  public readonly kind: "slot" | "ghost-end";
  public readonly partId: string | null;
  public readonly staffId: string | null;
  public readonly voiceSlot: VoiceSlot;
  public readonly voiceId: string | null;
  public readonly measureId: string | null;
  public readonly offset: Rational | null;
  public readonly eventId: string | null;

  private constructor(
    kind: "slot" | "ghost-end",
    partId: string | null,
    staffId: string | null,
    voiceSlot: VoiceSlot,
    voiceId: string | null,
    measureId: string | null,
    offset: Rational | null,
    eventId: string | null = null,
  ) {
    this.kind = kind;
    this.partId = partId;
    this.staffId = staffId;
    this.voiceSlot = voiceSlot;
    this.voiceId = voiceId;
    this.measureId = measureId;
    this.offset = offset;
    this.eventId = eventId;
  }

  public static slot(
    partId: string,
    staffId: string,
    voiceSlot: VoiceSlot,
    voiceId: string,
    measureId: string,
    offset: Rational,
    eventId: string | null = null,
  ): CursorPosition {
    return new CursorPosition("slot", partId, staffId, voiceSlot, voiceId, measureId, offset, eventId);
  }

  public static ghostEnd(
    partId: string | null = null,
    staffId: string | null = null,
    voiceSlot: VoiceSlot = 0,
  ): CursorPosition {
    return new CursorPosition("ghost-end", partId, staffId, voiceSlot, null, null, null, null);
  }

  public static listStaves(score: ScoreDTO): readonly StaffDescriptor[] {
    const out: StaffDescriptor[] = [];
    for (const part of score.parts) {
      for (const staff of part.staves) {
        out.push({
          partId: part.partId,
          partRole: part.role,
          staffId: staff.staffId,
          staffIndex: out.length,
          measures: staff.measures,
        });
      }
    }
    return out;
  }

  public static startOfScore(score: ScoreDTO): CursorPosition {
    const first = CursorPosition.listStaves(score)[0];
    const firstMeasure = first?.measures[0];
    const firstVoice = firstMeasure?.voices[0];
    if (!first || !firstMeasure || !firstVoice) {
      return CursorPosition.ghostEnd(first?.partId ?? null, first?.staffId ?? null, 0);
    }
    return CursorPosition.slot(
      first.partId,
      first.staffId,
      0,
      firstVoice.voiceId,
      firstMeasure.measureId,
      Rational.ZERO,
    );
  }

  public static flattenEvents(
    score: ScoreDTO,
    filterStaffId?: string,
    filterVoiceSlot?: VoiceSlot,
  ): readonly LocatedEvent[] {
    const out: LocatedEvent[] = [];
    for (const part of score.parts) {
      for (const staff of part.staves) {
        if (filterStaffId !== undefined && staff.staffId !== filterStaffId) continue;
        for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
          const measure = staff.measures[mIdx];
          if (!measure) continue;
          for (let vSlotIdx = 0; vSlotIdx < measure.voices.length; vSlotIdx++) {
            const vSlot = Math.min(3, vSlotIdx) as VoiceSlot;
            if (filterVoiceSlot !== undefined && vSlot !== filterVoiceSlot) continue;
            const voice = measure.voices[vSlotIdx];
            if (!voice) continue;
            let cursor = Rational.ZERO;
            for (let eIdx = 0; eIdx < voice.events.length; eIdx++) {
              const event = voice.events[eIdx];
              if (!event) continue;
              out.push({
                partId: part.partId,
                partRole: part.role,
                staffId: staff.staffId,
                voiceSlot: vSlot,
                voiceId: voice.voiceId,
                measureId: measure.measureId,
                measureIndex: mIdx,
                eventIndex: eIdx,
                event,
                offset: cursor,
              });
              cursor = cursor.add(Rational.fromFraction(event.duration));
            }
          }
        }
      }
    }
    return out;
  }

  public static findEventById(score: ScoreDTO, eventId: string): LocatedEvent | null {
    const all = CursorPosition.flattenEvents(score);
    return all.find((item) => item.event.eventId === eventId) ?? null;
  }

  public static previousEventBeforeSlot(
    score: ScoreDTO,
    staffId: string | null,
    voiceSlot: VoiceSlot,
    measureId: string | null,
    offset: Rational | null,
  ): LocatedEvent | null {
    const all = CursorPosition.flattenEvents(score, staffId ?? undefined, voiceSlot);
    if (all.length === 0) return null;
    if (!measureId || !offset) return all[all.length - 1] ?? null;
    const mIdx = score.measureMap.findIndex((m) => m.measureId === measureId);
    let prev: LocatedEvent | null = null;
    for (const item of all) {
      if (item.measureIndex < mIdx || (item.measureIndex === mIdx && item.offset.lt(offset))) {
        prev = item;
      } else {
        break;
      }
    }
    return prev;
  }

  public static findTiedContinuationIds(score: ScoreDTO): ReadonlySet<string> {
    const incomingMidis = new Map<string, Set<number>>();
    const legacyUntyped = new Set<string>();
    for (const span of score.spans) {
      if (span.kind !== "tie") continue;
      if (span.tiePitch) {
        let set = incomingMidis.get(span.endEventId);
        if (!set) {
          set = new Set<number>();
          incomingMidis.set(span.endEventId, set);
        }
        set.add(pitchMidi(span.tiePitch));
      } else {
        legacyUntyped.add(span.endEventId);
      }
    }

    const tied = new Set<string>();
    for (const item of CursorPosition.flattenEvents(score)) {
      const ev = item.event;
      if (ev.kind === "rest") continue;
      if (ev.kind === "note") {
        if (legacyUntyped.has(ev.eventId) || incomingMidis.get(ev.eventId)?.has(pitchMidi(ev.pitch))) {
          tied.add(ev.eventId);
        }
      } else {
        const set = incomingMidis.get(ev.eventId);
        if (set && ev.pitches.length > 0 && ev.pitches.every((p) => set.has(pitchMidi(p)))) {
          tied.add(ev.eventId);
        }
      }
    }
    return tied;
  }

  public static stepEvent(
    score: ScoreDTO,
    currentEventId: string,
    delta: -1 | 1,
  ): LocatedEvent | null {
    const current = CursorPosition.findEventById(score, currentEventId);
    if (!current) return CursorPosition.flattenEvents(score)[0] ?? null;
    const all = CursorPosition.flattenEvents(score, current.staffId, current.voiceSlot);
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
    const current = CursorPosition.findEventById(score, currentEventId);
    if (!current) return CursorPosition.flattenEvents(score)[0] ?? null;
    const staves = CursorPosition.listStaves(score);
    const staffDesc = staves.find((s) => s.staffId === current.staffId);
    if (!staffDesc) return null;
    const targetMeasureIdx = Math.max(
      0,
      Math.min(staffDesc.measures.length - 1, current.measureIndex + delta),
    );
    const targetMeasure = staffDesc.measures[targetMeasureIdx];
    const targetVoice = targetMeasure?.voices[current.voiceSlot] ?? targetMeasure?.voices[0];
    const firstEvent = targetVoice?.events[0];
    if (!targetMeasure || !targetVoice || !firstEvent) return null;
    return {
      partId: staffDesc.partId,
      partRole: staffDesc.partRole,
      staffId: staffDesc.staffId,
      voiceSlot: targetMeasure.voices[current.voiceSlot] ? current.voiceSlot : 0,
      voiceId: targetVoice.voiceId,
      measureId: targetMeasure.measureId,
      measureIndex: targetMeasureIdx,
      eventIndex: 0,
      event: firstEvent,
      offset: Rational.ZERO,
    };
  }

  public static stepStaff(
    score: ScoreDTO,
    staffId: string,
    measureIndex: number,
    offset: Rational,
    delta: -1 | 1,
    voiceSlot: VoiceSlot = 0,
  ): LocatedEvent | null {
    const staves = CursorPosition.listStaves(score);
    if (staves.length === 0) return null;
    const currentIdx = staves.findIndex((s) => s.staffId === staffId);
    if (currentIdx < 0) return null;
    const nextIdx = Math.max(0, Math.min(staves.length - 1, currentIdx + delta));
    const targetStaff = staves[nextIdx];
    if (!targetStaff) return null;
    const mIdx = Math.max(0, Math.min(targetStaff.measures.length - 1, measureIndex));
    const measure = targetStaff.measures[mIdx];
    if (!measure) return null;
    const useSlot = measure.voices[voiceSlot] ? voiceSlot : 0;
    const voice = measure.voices[useSlot];
    if (!voice || voice.events.length === 0) return null;
    let cursor = Rational.ZERO;
    for (let i = 0; i < voice.events.length; i++) {
      const ev = voice.events[i];
      if (!ev) continue;
      const dur = Rational.fromFraction(ev.duration);
      const end = cursor.add(dur);
      if (offset.gte(cursor) && offset.lt(end)) {
        return {
          partId: targetStaff.partId,
          partRole: targetStaff.partRole,
          staffId: targetStaff.staffId,
          voiceSlot: useSlot,
          voiceId: voice.voiceId,
          measureId: measure.measureId,
          measureIndex: mIdx,
          eventIndex: i,
          event: ev,
          offset: cursor,
        };
      }
      cursor = end;
    }
    const lastIdx = voice.events.length - 1;
    const lastEv = voice.events[lastIdx]!;
    return {
      partId: targetStaff.partId,
      partRole: targetStaff.partRole,
      staffId: targetStaff.staffId,
      voiceSlot: useSlot,
      voiceId: voice.voiceId,
      measureId: measure.measureId,
      measureIndex: mIdx,
      eventIndex: lastIdx,
      event: lastEv,
      offset: cursor.sub(Rational.fromFraction(lastEv.duration)),
    };
  }

  public isGhostEnd(): boolean {
    return this.kind === "ghost-end";
  }

  public resolveEventAt(score: ScoreDTO): LocatedEvent | null {
    if (this.kind !== "slot" || !this.measureId || !this.staffId || !this.offset) return null;
    const all = CursorPosition.flattenEvents(score, this.staffId, this.voiceSlot);
    if (this.eventId !== null) {
      const exact = all.find((e) => e.event.eventId === this.eventId);
      if (exact) return exact;
    }
    const atOffset = all.filter((e) => e.measureId === this.measureId && e.offset.equals(this.offset!));
    return atOffset.find((e) => e.event.kind === "rest" || e.event.grace === undefined) ?? atOffset[0] ?? null;
  }

  public toggleVoiceSlot(score: ScoreDTO): CursorPosition {
    if (this.kind !== "slot" || !this.partId || !this.staffId || !this.measureId) return this;
    const staves = CursorPosition.listStaves(score);
    const staff = staves.find((s) => s.staffId === this.staffId);
    const measure = staff?.measures.find((m) => m.measureId === this.measureId);
    if (!measure || measure.voices.length < 2) return this;
    const nextSlot = ((this.voiceSlot + 1) % measure.voices.length) as VoiceSlot;
    const nextVoice = measure.voices[nextSlot];
    if (!nextVoice) return this;
    return CursorPosition.slot(
      this.partId,
      this.staffId,
      nextSlot,
      nextVoice.voiceId,
      this.measureId,
      this.offset ?? Rational.ZERO,
    );
  }

  public switchToVoiceSlot(score: ScoreDTO, targetSlot: VoiceSlot): CursorPosition | null {
    if (this.kind !== "slot" || !this.partId || !this.staffId || !this.measureId) return null;
    const staff = CursorPosition.listStaves(score).find((s) => s.staffId === this.staffId);
    const measure = staff?.measures.find((m) => m.measureId === this.measureId);
    const nextVoice = measure?.voices[targetSlot];
    if (!nextVoice) return null;
    return CursorPosition.slot(
      this.partId,
      this.staffId,
      targetSlot,
      nextVoice.voiceId,
      this.measureId,
      this.offset ?? Rational.ZERO,
    );
  }

  public advanceAfterInsert(
    score: ScoreDTO,
    measureId: string,
    offset: Rational,
    duration: Rational,
  ): CursorPosition {
    const staves = CursorPosition.listStaves(score);
    const targetStaff =
      staves.find((s) => s.staffId === this.staffId) ?? staves[0];
    if (!targetStaff) return CursorPosition.ghostEnd();

    let mIdx = targetStaff.measures.findIndex((m) => m.measureId === measureId);
    if (mIdx < 0) return CursorPosition.ghostEnd(targetStaff.partId, targetStaff.staffId, this.voiceSlot);

    if (duration.isZero()) {
      const measure = targetStaff.measures[mIdx]!;
      const useSlot = measure.voices[this.voiceSlot] ? this.voiceSlot : 0;
      const voice = measure.voices[useSlot];
      if (!voice) return CursorPosition.ghostEnd(targetStaff.partId, targetStaff.staffId, this.voiceSlot);
      return CursorPosition.slot(targetStaff.partId, targetStaff.staffId, useSlot, voice.voiceId, measure.measureId, offset);
    }

    let remainingOffset = offset.add(duration);
    while (mIdx < targetStaff.measures.length) {
      const cap = getMeasureCapacity(score, mIdx);
      if (remainingOffset.lt(cap)) {
        const measure = targetStaff.measures[mIdx]!;
        const voice = measure.voices[this.voiceSlot] ?? measure.voices[0];
        if (!voice) break;
        return CursorPosition.slot(
          targetStaff.partId,
          targetStaff.staffId,
          measure.voices[this.voiceSlot] ? this.voiceSlot : 0,
          voice.voiceId,
          measure.measureId,
          remainingOffset,
        );
      }
      remainingOffset = remainingOffset.sub(cap);
      mIdx += 1;
    }

    return CursorPosition.ghostEnd(targetStaff.partId, targetStaff.staffId, this.voiceSlot);
  }

  public equals(other: CursorPosition): boolean {
    if (this.kind !== other.kind) return false;
    if (this.kind === "ghost-end") {
      return this.staffId === other.staffId && this.voiceSlot === other.voiceSlot;
    }
    return (
      this.staffId === other.staffId &&
      this.voiceSlot === other.voiceSlot &&
      this.measureId === other.measureId &&
      this.voiceId === other.voiceId &&
      this.eventId === other.eventId &&
      this.offset !== null &&
      other.offset !== null &&
      this.offset.equals(other.offset)
    );
  }
}
