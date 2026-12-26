import type {
  Alter,
  Command,
  EventDTO,
  Fraction,
  KeySignature,
  Pitch,
  PitchStep,
  ScoreDTO,
  VoiceSlot,
} from "../../contracts";
import { Rational } from "../../contracts";
import { CursorPosition, type LocatedEvent } from "./cursor";
import { CanAddVoiceSpec, CanPopChordToneSpec, CanRemoveVoiceSpec } from "./specifications";

export const MAX_VOICES_PER_STAFF = 4;
const MIN_MIDI = 21;
const MAX_MIDI = 108;

const STEP_ORDER: readonly PitchStep[] = ["C", "D", "E", "F", "G", "A", "B"];
const STEP_SEMITONE: Record<PitchStep, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_ORDER: readonly PitchStep[] = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER: readonly PitchStep[] = ["B", "E", "A", "D", "G", "C", "F"];

export function pitchToMidi(p: Pitch): number {
  return (p.octave + 1) * 12 + (STEP_SEMITONE[p.step] ?? 0) + p.alter;
}

export function keyAlterForStep(step: PitchStep, key: KeySignature): Alter {
  const fifths = Math.max(-7, Math.min(7, Math.trunc(key.fifths)));
  if (fifths > 0) {
    return SHARP_ORDER.slice(0, fifths).includes(step) ? 1 : 0;
  }
  if (fifths < 0) {
    return FLAT_ORDER.slice(0, -fifths).includes(step) ? -1 : 0;
  }
  return 0;
}

/**
 * Immutable Value Object managing strictly ascending MIDI chord pitches [21..108]
 * with zero enharmonic duplicates and circle-of-fifths key-diatonic interval math.
 */
export class ChordPitchStack {
  private readonly items: readonly Pitch[];

  private constructor(items: readonly Pitch[]) {
    this.items = items;
  }

  public static fromEvent(event: EventDTO): ChordPitchStack {
    if (event.kind === "note") {
      return new ChordPitchStack([event.pitch]);
    }
    if (event.kind === "chord") {
      const sorted = [...event.pitches].sort((a, b) => pitchToMidi(a) - pitchToMidi(b));
      return new ChordPitchStack(sorted);
    }
    return new ChordPitchStack([]);
  }

  public static fromPitches(pitches: readonly Pitch[]): ChordPitchStack | null {
    if (pitches.length === 0) return null;
    const sorted = [...pitches].sort((a, b) => pitchToMidi(a) - pitchToMidi(b));
    for (let i = 0; i < sorted.length; i++) {
      const midi = pitchToMidi(sorted[i]!);
      if (midi < MIN_MIDI || midi > MAX_MIDI) return null;
      if (i > 0 && midi <= pitchToMidi(sorted[i - 1]!)) return null;
    }
    return new ChordPitchStack(sorted);
  }

  public pitches(): readonly Pitch[] {
    return this.items;
  }

  public midiValues(): readonly number[] {
    return this.items.map(pitchToMidi);
  }

  public top(): Pitch | null {
    return this.items.length > 0 ? this.items[this.items.length - 1]! : null;
  }

  public count(): number {
    return this.items.length;
  }

  public containsMidi(midi: number): boolean {
    return this.items.some((p) => pitchToMidi(p) === midi);
  }

  public withAppendedMidi(pitch: Pitch): ChordPitchStack | null {
    const midi = pitchToMidi(pitch);
    if (midi < MIN_MIDI || midi > MAX_MIDI || this.containsMidi(midi)) return null;
    const next = [...this.items, pitch].sort((a, b) => pitchToMidi(a) - pitchToMidi(b));
    return new ChordPitchStack(next);
  }

  public resolveNextPitchAbove(step: PitchStep, key: KeySignature): Pitch | null {
    const topPitch = this.top();
    const alter = keyAlterForStep(step, key);
    if (!topPitch) {
      const fallback: Pitch = { step, alter, octave: 4 };
      const midi = pitchToMidi(fallback);
      return midi >= MIN_MIDI && midi <= MAX_MIDI ? fallback : null;
    }
    const topMidi = pitchToMidi(topPitch);
    for (let octave = topPitch.octave; octave <= 8; octave++) {
      const candidate: Pitch = { step, alter, octave };
      const midi = pitchToMidi(candidate);
      if (midi > topMidi && midi <= MAX_MIDI && !this.containsMidi(midi)) {
        return candidate;
      }
    }
    return null;
  }

  public resolveDiatonicIntervalAbove(
    interval: 2 | 3 | 4 | 5 | 6 | 7 | 8,
    key: KeySignature,
  ): Pitch | null {
    const topPitch = this.top();
    if (!topPitch) return null;
    const baseIdx = STEP_ORDER.indexOf(topPitch.step);
    if (baseIdx < 0) return null;
    const total = baseIdx + (interval - 1);
    const step = STEP_ORDER[total % 7]!;
    const octave = topPitch.octave + Math.floor(total / 7);
    const alter = keyAlterForStep(step, key);
    const candidate: Pitch = { step, alter, octave };
    const midi = pitchToMidi(candidate);
    if (midi <= pitchToMidi(topPitch) || midi > MAX_MIDI || this.containsMidi(midi)) {
      return null;
    }
    return candidate;
  }
}

export interface ChordCommandResult {
  readonly command: Command;
  readonly midiPitches: readonly number[];
}

/**
 * Pure Strategy owning same-staff chord command construction, 4-voice commands,
 * partial-tie batching, and post-mutation cursor reconciliation.
 */
export class ChordVoicePolicy {
  private static readonly addVoiceSpec = new CanAddVoiceSpec();
  private static readonly removeVoiceSpec = new CanRemoveVoiceSpec();
  private static readonly popToneSpec = new CanPopChordToneSpec();

  public static buildAddChordToneByStep(
    loc: LocatedEvent,
    step: PitchStep,
    key: KeySignature,
  ): ChordCommandResult | null {
    if (loc.event.kind === "rest") return null;
    const stack = ChordPitchStack.fromEvent(loc.event);
    const pitch = stack.resolveNextPitchAbove(step, key);
    if (!pitch) return null;
    const updated = stack.withAppendedMidi(pitch);
    if (!updated) return null;
    return {
      command: {
        type: "AddChordTone",
        measureId: loc.measureId,
        voiceId: loc.voiceId,
        eventId: loc.event.eventId,
        pitch,
      },
      midiPitches: updated.midiValues(),
    };
  }

  public static buildAddChordToneByInterval(
    loc: LocatedEvent,
    interval: 2 | 3 | 4 | 5 | 6 | 7 | 8,
    key: KeySignature,
  ): ChordCommandResult | null {
    if (loc.event.kind === "rest") return null;
    const stack = ChordPitchStack.fromEvent(loc.event);
    const pitch = stack.resolveDiatonicIntervalAbove(interval, key);
    if (!pitch) return null;
    const updated = stack.withAppendedMidi(pitch);
    if (!updated) return null;
    return {
      command: {
        type: "AddChordTone",
        measureId: loc.measureId,
        voiceId: loc.voiceId,
        eventId: loc.event.eventId,
        pitch,
      },
      midiPitches: updated.midiValues(),
    };
  }

  public static buildRemoveTopChordTone(loc: LocatedEvent): ChordCommandResult | null {
    if (!ChordVoicePolicy.popToneSpec.isSatisfiedBy(loc.event)) return null;
    const stack = ChordPitchStack.fromEvent(loc.event);
    const top = stack.top();
    if (!top) return null;
    const remaining = stack.midiValues().slice(0, -1);
    return {
      command: {
        type: "RemoveChordTone",
        measureId: loc.measureId,
        voiceId: loc.voiceId,
        eventId: loc.event.eventId,
        pitch: top,
      },
      midiPitches: remaining,
    };
  }

  public static buildPutChordCommand(params: {
    readonly partId?: string;
    readonly staffId?: string;
    readonly measureId: string;
    readonly voiceId: string;
    readonly offset: Fraction;
    readonly duration: Fraction;
    readonly pitches: readonly Pitch[];
    readonly autoTie?: boolean;
  }): Command | null {
    const stack = ChordPitchStack.fromPitches(params.pitches);
    if (!stack || stack.count() < 2) return null;
    return {
      type: "PutChord",
      partId: params.partId,
      staffId: params.staffId,
      measureId: params.measureId,
      voiceId: params.voiceId,
      offset: params.offset,
      duration: params.duration,
      pitches: stack.pitches(),
      autoTie: params.autoTie,
    };
  }

  public static buildSetChordPitchesCommand(
    loc: LocatedEvent,
    pitches: readonly Pitch[],
  ): Command | null {
    if (loc.event.kind === "rest") return null;
    const stack = ChordPitchStack.fromPitches(pitches);
    if (!stack) return null;
    return {
      type: "SetChordPitches",
      measureId: loc.measureId,
      voiceId: loc.voiceId,
      eventId: loc.event.eventId,
      pitches: stack.pitches(),
    };
  }

  public static buildSetChordAccidentalCommand(
    loc: LocatedEvent,
    alter: -1 | 0 | 1,
  ): Command | null {
    const chord = loc.event;
    if (chord.kind !== "chord") return null;
    const nextPitches = chord.pitches.map((p, idx) =>
      idx === chord.pitches.length - 1 ? { ...p, alter } : p,
    );
    return ChordVoicePolicy.buildSetChordPitchesCommand(loc, nextPitches);
  }

  public static buildAddVoiceCommand(score: ScoreDTO, cursor: CursorPosition): Command | null {
    if (cursor.kind !== "slot" || !cursor.staffId || !cursor.measureId) return null;
    if (!ChordVoicePolicy.addVoiceSpec.isSatisfiedBy({ score, cursor })) return null;
    return {
      type: "AddVoice",
      staffId: cursor.staffId,
      measureId: cursor.measureId,
    };
  }

  public static buildRemoveActiveVoiceCommand(score: ScoreDTO, cursor: CursorPosition): Command | null {
    if (cursor.kind !== "slot" || !cursor.staffId || !cursor.measureId || !cursor.voiceId) return null;
    if (!ChordVoicePolicy.removeVoiceSpec.isSatisfiedBy({ score, cursor })) return null;
    return {
      type: "RemoveVoice",
      staffId: cursor.staffId,
      measureId: cursor.measureId,
      voiceId: cursor.voiceId,
    };
  }

  public static buildChordTieCommands(fromLoc: LocatedEvent, toLoc: LocatedEvent): Command | null {
    if (
      fromLoc.event.kind === "rest" ||
      toLoc.event.kind === "rest" ||
      fromLoc.event.grace !== undefined ||
      toLoc.event.grace !== undefined
    ) {
      return null;
    }
    if (fromLoc.event.kind === "note" && toLoc.event.kind === "note") {
      return {
        type: "AddSpan",
        span: {
          kind: "tie",
          staffId: fromLoc.staffId,
          voiceSlot: fromLoc.voiceSlot,
          startEventId: fromLoc.event.eventId,
          endEventId: toLoc.event.eventId,
        },
      };
    }
    const fromPitches = ChordPitchStack.fromEvent(fromLoc.event).pitches();
    const toMidis = new Set(ChordPitchStack.fromEvent(toLoc.event).midiValues());
    const shared = fromPitches.filter((p) => toMidis.has(pitchToMidi(p)));
    if (shared.length === 0) return null;
    if (shared.length === 1) {
      return {
        type: "AddSpan",
        span: {
          kind: "tie",
          staffId: fromLoc.staffId,
          voiceSlot: fromLoc.voiceSlot,
          startEventId: fromLoc.event.eventId,
          endEventId: toLoc.event.eventId,
          tiePitch: shared[0]!,
        },
      };
    }
    return {
      type: "BatchCommand",
      label: "Tie Chord Tones",
      commands: shared.map((tiePitch) => ({
        type: "AddSpan" as const,
        span: {
          kind: "tie" as const,
          staffId: fromLoc.staffId,
          voiceSlot: fromLoc.voiceSlot,
          startEventId: fromLoc.event.eventId,
          endEventId: toLoc.event.eventId,
          tiePitch,
        },
      })),
    };
  }

  public static reconcileCursorAfterVoiceMutation(
    score: ScoreDTO,
    cursor: CursorPosition,
    preferNewestVoice = false,
  ): CursorPosition {
    if (cursor.kind !== "slot" || !cursor.partId || !cursor.staffId || !cursor.measureId) return cursor;
    const staff = CursorPosition.listStaves(score).find((s) => s.staffId === cursor.staffId);
    const measure = staff?.measures.find((m) => m.measureId === cursor.measureId);
    if (!measure || measure.voices.length === 0) return CursorPosition.startOfScore(score);

    if (preferNewestVoice) {
      const slot = Math.min(MAX_VOICES_PER_STAFF - 1, measure.voices.length - 1) as VoiceSlot;
      const v = measure.voices[slot]!;
      return CursorPosition.slot(
        cursor.partId,
        cursor.staffId,
        slot,
        v.voiceId,
        cursor.measureId,
        cursor.offset ?? Rational.ZERO,
      );
    }

    const clampedSlot = Math.min(cursor.voiceSlot, measure.voices.length - 1) as VoiceSlot;
    const exactVoice = measure.voices[clampedSlot] ?? measure.voices[0]!;
    return CursorPosition.slot(
      cursor.partId,
      cursor.staffId,
      clampedSlot,
      exactVoice.voiceId,
      cursor.measureId,
      cursor.offset ?? Rational.ZERO,
    );
  }

  public static resolveTargetPitchedEvent(
    score: ScoreDTO,
    cursor: CursorPosition,
    selectionPrimaryId: string | null,
    lastEnteredEventId: string | null,
  ): LocatedEvent | null {
    if (selectionPrimaryId) {
      const selLoc = CursorPosition.findEventById(score, selectionPrimaryId);
      if (selLoc && selLoc.event.kind !== "rest") return selLoc;
    }
    const atCursor = cursor.resolveEventAt(score);
    if (atCursor && atCursor.event.kind !== "rest") return atCursor;
    if (lastEnteredEventId) {
      const lastLoc = CursorPosition.findEventById(score, lastEnteredEventId);
      if (lastLoc && lastLoc.event.kind !== "rest") return lastLoc;
    }
    const prev = CursorPosition.previousEventBeforeSlot(
      score,
      cursor.staffId,
      cursor.voiceSlot,
      cursor.measureId,
      cursor.offset,
    );
    return prev && prev.event.kind !== "rest" ? prev : null;
  }

  public static countVoicesAtCursor(score: ScoreDTO | null, cursor: CursorPosition): number {
    if (!score || cursor.kind !== "slot" || !cursor.staffId || !cursor.measureId) return 0;
    const staff = CursorPosition.listStaves(score).find((s) => s.staffId === cursor.staffId);
    return staff?.measures.find((m) => m.measureId === cursor.measureId)?.voices.length ?? 0;
  }

  public static reconcileAfterDispatch(
    origin: "edit" | "chord-stack" | "chord-entry" | "voice" | "dsl" | "preset" | "load" | "grace-tuplet",
    prevScore: ScoreDTO | null,
    nextScore: ScoreDTO,
    cursor: CursorPosition,
    createdEventId?: string,
  ): CursorPosition {
    if (origin === "preset" || origin === "load") return CursorPosition.startOfScore(nextScore);
    if (origin === "voice") {
      const prevVoices = ChordVoicePolicy.countVoicesAtCursor(prevScore, cursor);
      const nextVoices = ChordVoicePolicy.countVoicesAtCursor(nextScore, cursor);
      if (nextVoices < prevVoices) {
        const reset = CursorPosition.slot(
          cursor.partId ?? "",
          cursor.staffId ?? "",
          0,
          cursor.voiceId ?? "",
          cursor.measureId ?? "",
          cursor.offset ?? Rational.ZERO,
        );
        return ChordVoicePolicy.reconcileCursorAfterVoiceMutation(nextScore, reset, false);
      }
      return ChordVoicePolicy.reconcileCursorAfterVoiceMutation(nextScore, cursor, nextVoices > prevVoices);
    }
    let nextCursor = cursor;
    if (origin === "chord-entry" && createdEventId) {
      const loc = CursorPosition.findEventById(nextScore, createdEventId);
      if (loc) {
        nextCursor = CursorPosition.slot(loc.partId, loc.staffId, loc.voiceSlot, loc.voiceId, loc.measureId, loc.offset);
      }
    } else if (origin === "edit" && createdEventId) {
      const loc = CursorPosition.findEventById(nextScore, createdEventId);
      if (loc) {
        nextCursor = cursor.advanceAfterInsert(nextScore, loc.measureId, loc.offset, Rational.fromFraction(loc.event.duration));
      }
    }
    return ChordVoicePolicy.reconcileCursorAfterVoiceMutation(nextScore, nextCursor, false);
  }
}
