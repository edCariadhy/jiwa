import { Rational } from "../../contracts/rational";
import type { LayerN } from "../../contracts/engraver";
import type {
  Alter, ArticulationKind, BarlineStyle, DirectionCategory, DirectionPlacement,
  DynamicLevel, EventDTO, FermataKind, GraceKind, HairpinDirection, KeySignature,
  LyricDTO, OrnamentKind, PartRole, Pitch, PitchStep, ScoreDTO, Tempo,
  TimeSignature, TupletMetaDTO, VoiceSlot, VoltaMetaDTO,
} from "../../contracts/score";
import { DirectionSpanSpec } from "./directions";
import { EngraverError } from "./errors";
import { KeySignatureSpec } from "./keySignature";
import { MetricContext } from "./metricContext";
import { SpanIndex, computeMidiPitch, isValidPitchInRange, type EventLocation } from "./spanIndex";
import { validateEngraverInput } from "./validate";

export type ChromaticSlash = "none" | "raised" | "lowered" | "double-raised" | "double-lowered";

export interface ProjectedDigit { readonly degree: 1 | 2 | 3 | 4 | 5 | 6 | 7; readonly octaveOffset: number; readonly slash: ChromaticSlash; }
export type ProjectedSlotKind = "note" | "chord" | "rest" | "sustain";

export interface ProjectedSlot {
  readonly slotKey: string; readonly ownerEventId: string; readonly kind: ProjectedSlotKind;
  readonly onset: Rational; readonly duration: Rational; readonly digits: readonly ProjectedDigit[];
  readonly overbarLevel: 0 | 1 | 2 | 3; readonly isPrimary: boolean;
}
export interface ProjectedOverbarGroup {
  readonly level: 1 | 2 | 3; readonly startSlotKey: string; readonly endSlotKey: string;
  readonly startOffset: Rational; readonly endOffset: Rational;
}
export interface ProjectedEvent {
  readonly eventId: string; readonly kind: "note" | "chord" | "rest";
  readonly onset: Rational; readonly duration: Rational;
  readonly isGrace: boolean; readonly graceKind?: GraceKind; readonly isTiedContinuation: boolean;
  readonly primarySlot: ProjectedSlot; readonly sustainSlots: readonly ProjectedSlot[];
  readonly lyrics: readonly LyricDTO[]; readonly articulations?: readonly ArticulationKind[];
  readonly fermata?: FermataKind; readonly ornaments?: readonly OrnamentKind[]; readonly tuplet?: TupletMetaDTO;
}
export interface ProjectedVoice {
  readonly voiceId: string; readonly layerN: LayerN;
  readonly events: readonly ProjectedEvent[]; readonly overbarGroups: readonly ProjectedOverbarGroup[];
}
export interface ProjectedMeasureStaff {
  readonly partId: string; readonly staffId: string; readonly staffN: number;
  readonly voices: readonly ProjectedVoice[];
}
export interface ProjectedMeasure {
  readonly measureId: string; readonly measureIndex: number; readonly measureNumber: number;
  readonly isPickup: boolean; readonly capacity: Rational;
  readonly timeSignature: TimeSignature; readonly beatUnit: Rational;
  readonly keySignature: KeySignature; readonly keyChangeLabel: string | null;
  readonly tempo: Tempo | null; readonly barlineLeft?: BarlineStyle; readonly barlineRight?: BarlineStyle;
  readonly repeatTimes?: number; readonly volta?: VoltaMetaDTO;
  readonly unifiedOffsets: readonly Rational[]; readonly staves: readonly ProjectedMeasureStaff[];
}
export interface ProjectedStaffMeta {
  readonly partId: string; readonly partName: string; readonly shortName: string;
  readonly role: PartRole; readonly staffId: string; readonly staffN: number;
}

export interface ProjectedSpans {
  readonly slurs: readonly {
    readonly spanId: string; readonly staffId: string; readonly staffN: number;
    readonly voiceSlot: VoiceSlot; readonly startEventId: string; readonly endEventId: string;
  }[];
  readonly dynamics: readonly {
    readonly spanId: string; readonly staffId: string; readonly staffN: number;
    readonly startEventId: string; readonly level: DynamicLevel;
  }[];
  readonly hairpins: readonly {
    readonly spanId: string; readonly staffId: string; readonly staffN: number;
    readonly startEventId: string; readonly endEventId: string; readonly direction: HairpinDirection;
  }[];
  readonly directions: readonly {
    readonly spanId: string; readonly staffId: string; readonly staffN: number;
    readonly startEventId: string; readonly category: DirectionCategory;
    readonly text: string; readonly placement: DirectionPlacement;
  }[];
}

export interface ProjectedNotasiScore {
  readonly title: string;
  readonly composer: string;
  readonly doKeyLabel: string;
  readonly rootTimeSignature: TimeSignature;
  readonly rootTempo: Tempo | null;
  readonly hasPickup: boolean;
  readonly staves: readonly ProjectedStaffMeta[];
  readonly measures: readonly ProjectedMeasure[];
  readonly spans: ProjectedSpans;
  readonly staffNByStaffId: ReadonlyMap<string, number>;
}

interface KeyTableEntry {
  readonly fifths: number; readonly majorLabel: string; readonly majorStep: PitchStep;
  readonly doBaseOctave: number; readonly minorLabel: string;
}

const DIATONIC_STEPS: readonly PitchStep[] = ["C", "D", "E", "F", "G", "A", "B"];
const STEP_INDEX = new Map<PitchStep, number>(DIATONIC_STEPS.map((s, i) => [s, i]));
const KEY_TABLE: readonly KeyTableEntry[] = [
  [-7, "Cb", "C", 4, "Ab"], [-6, "Gb", "G", 4, "Eb"], [-5, "Db", "D", 4, "Bb"],
  [-4, "Ab", "A", 3, "F"],  [-3, "Eb", "E", 4, "C"],  [-2, "Bb", "B", 3, "G"],
  [-1, "F", "F", 4, "D"],   [0, "C", "C", 4, "A"],    [1, "G", "G", 4, "E"],
  [2, "D", "D", 4, "B"],    [3, "A", "A", 3, "F#"],   [4, "E", "E", 4, "C#"],
  [5, "B", "B", 3, "G#"],   [6, "F#", "F", 4, "D#"],  [7, "C#", "C", 4, "A#"],
].map(([fifths, majorLabel, majorStep, doBaseOctave, minorLabel]) => ({
  fifths: fifths as number, majorLabel: majorLabel as string, majorStep: majorStep as PitchStep,
  doBaseOctave: doBaseOctave as number, minorLabel: minorLabel as string,
}));

const KEY_BY_FIFTHS = new Map(KEY_TABLE.map((e) => [e.fifths, e]));
const KEY_BY_MAJOR_LABEL = new Map(KEY_TABLE.map((e) => [e.majorLabel, e]));
const SLASH_TO_DELTA = new Map<ChromaticSlash, number>([
  ["none", 0], ["raised", 1], ["lowered", -1], ["double-raised", 2], ["double-lowered", -2],
]);
const DO_HEADER_PATTERN = /^do\s*=\s*([A-G][#b]?)(?:\s*\(\s*la\s*=\s*([A-G][#b]?)\s*\))?$/;

const HALF = Rational.of(1, 2);
const THIRD = Rational.of(1, 3);
const QUARTER = Rational.of(1, 4);
const EIGHTH = Rational.of(1, 8);
const THREE_QUARTERS = Rational.of(3, 4);
const THREE_EIGHTHS = Rational.of(3, 8);

function deltaToSlash(delta: number): ChromaticSlash {
  if (delta === 0) return "none";
  if (delta === 1) return "raised";
  if (delta === -1) return "lowered";
  return delta >= 2 ? "double-raised" : "double-lowered";
}

function diatonicNumber(step: PitchStep, octave: number): number {
  return octave * 7 + (STEP_INDEX.get(step) ?? 0);
}

/** Immutable invertible movable-do value object across all 15 major/minor keys. */
export class MovableDoScale {
  readonly keySpec: KeySignatureSpec;
  private readonly entry: KeyTableEntry;
  private readonly tonicDiatonic: number;

  private constructor(keySpec: KeySignatureSpec, entry: KeyTableEntry) {
    this.keySpec = keySpec;
    this.entry = entry;
    this.tonicDiatonic = diatonicNumber(entry.majorStep, entry.doBaseOctave);
  }

  static fromKeySignature(keySig: KeySignature): MovableDoScale {
    return MovableDoScale.fromKeySpec(KeySignatureSpec.fromDTO(keySig));
  }

  static fromKeySpec(keySpec: KeySignatureSpec): MovableDoScale {
    const entry = KEY_BY_FIFTHS.get(keySpec.fifths);
    if (!entry) throw new EngraverError("ErrInvalidScoreInput", `Unsupported key fifths: ${keySpec.fifths}`);
    return new MovableDoScale(keySpec, entry);
  }

  static parseDoHeader(raw: string): MovableDoScale | null {
    const match = DO_HEADER_PATTERN.exec(raw.trim());
    if (!match) return null;
    const entry = KEY_BY_MAJOR_LABEL.get(match[1]!);
    if (!entry) return null;
    const minorLabel = match[2];
    if (minorLabel !== undefined && entry.minorLabel !== minorLabel) return null;
    return MovableDoScale.fromKeySignature({ fifths: entry.fifths, mode: minorLabel ? "minor" : "major" });
  }

  formatDoLabel(): string {
    return this.keySpec.mode === "minor"
      ? `do = ${this.entry.majorLabel} (la = ${this.entry.minorLabel})`
      : `do = ${this.entry.majorLabel}`;
  }

  projectPitch(pitch: Pitch): ProjectedDigit {
    const diff = diatonicNumber(pitch.step, pitch.octave) - this.tonicDiatonic;
    const octaveOffset = Math.floor(diff / 7);
    const degree = ((((diff % 7) + 7) % 7) + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
    return { degree, octaveOffset, slash: deltaToSlash(pitch.alter - this.keySpec.defaultAlter(pitch.step)) };
  }

  toPitch(digit: ProjectedDigit): Pitch | null {
    const absDiatonic = this.tonicDiatonic + digit.octaveOffset * 7 + (digit.degree - 1);
    const step = DIATONIC_STEPS[((absDiatonic % 7) + 7) % 7]!;
    const delta = SLASH_TO_DELTA.get(digit.slash);
    if (delta === undefined) return null;
    const alter = this.keySpec.defaultAlter(step) + delta;
    if (alter < -2 || alter > 2) return null;
    const pitch: Pitch = { step, alter: alter as Alter, octave: Math.floor(absDiatonic / 7) };
    return isValidPitchInRange(pitch) ? pitch : null;
  }
}

export interface SlotDecompositionContext {
  readonly beatUnit: Rational;
  readonly metricOrigin: Rational;
  readonly scale: MovableDoScale;
  readonly isTiedContinuation: boolean;
}

interface TimeSlice { readonly onset: Rational; readonly duration: Rational; }

function splitBeatSlices(onset: Rational, duration: Rational, beatUnit: Rational, metricOrigin: Rational): TimeSlice[] {
  const expanded: TimeSlice[] = [];
  const end = onset.add(duration);
  let cursor = onset;
  while (cursor.lt(end)) {
    const bucket = metricOrigin.add(cursor).bucketIndex(beatUnit);
    const nextBoundary = beatUnit.mul(Rational.of(bucket + 1, 1)).sub(metricOrigin);
    const sliceEnd = end.lt(nextBoundary) ? end : nextBoundary;
    const sliceDur = sliceEnd.sub(cursor);
    const ratio = sliceDur.div(beatUnit);
    if (ratio.equals(THREE_QUARTERS)) {
      const first = beatUnit.mul(HALF);
      expanded.push({ onset: cursor, duration: first }, { onset: cursor.add(first), duration: beatUnit.mul(QUARTER) });
    } else if (ratio.equals(THREE_EIGHTHS)) {
      const first = beatUnit.mul(QUARTER);
      expanded.push({ onset: cursor, duration: first }, { onset: cursor.add(first), duration: beatUnit.mul(EIGHTH) });
    } else {
      expanded.push({ onset: cursor, duration: sliceDur });
    }
    cursor = sliceEnd;
  }
  return expanded;
}

/** Stateless strategy for exact rational beat-slot decomposition and overbar grouping. */
export class NotasiOverbarPolicy {
  beatUnitFor(ts: TimeSignature): Rational {
    return Rational.of(1, ts.beatType);
  }

  levelForRatio(ratio: Rational): 0 | 1 | 2 | 3 {
    if (ratio.gte(Rational.ONE)) return 0;
    if (ratio.gte(HALF) || ratio.equals(THIRD)) return 1;
    if (ratio.gte(QUARTER)) return 2;
    return 3;
  }

  decomposeEventSlots(
    ev: EventDTO,
    onset: Rational,
    ctx: SlotDecompositionContext
  ): { readonly primarySlot: ProjectedSlot; readonly sustainSlots: readonly ProjectedSlot[] } {
    if (ev.kind !== "rest" && ev.grace !== undefined) {
      const primarySlot: ProjectedSlot = {
        slotKey: `${ev.eventId}#0`, ownerEventId: ev.eventId,
        kind: ev.kind === "chord" ? "chord" : "note",
        onset, duration: Rational.ZERO, digits: this.projectEventDigits(ev, ctx.scale),
        overbarLevel: 0, isPrimary: true,
      };
      return { primarySlot, sustainSlots: [] };
    }
    const slices = splitBeatSlices(onset, Rational.fromFraction(ev.duration), ctx.beatUnit, ctx.metricOrigin);
    const slots = slices.map((slice, idx): ProjectedSlot => {
      const isPrimary = idx === 0;
      const kind = this.slotKindFor(ev, isPrimary, ctx.isTiedContinuation);
      const digits = kind === "note" || kind === "chord" ? this.projectEventDigits(ev, ctx.scale) : [];
      return {
        slotKey: `${ev.eventId}#${idx}`, ownerEventId: ev.eventId, kind,
        onset: slice.onset, duration: slice.duration, digits,
        overbarLevel: this.levelForRatio(slice.duration.div(ctx.beatUnit)), isPrimary,
      };
    });
    return { primarySlot: slots[0]!, sustainSlots: slots.slice(1) };
  }

  groupOverbars(
    slots: readonly ProjectedSlot[],
    beatUnit: Rational,
    metricOrigin: Rational
  ): readonly ProjectedOverbarGroup[] {
    const groups: ProjectedOverbarGroup[] = [];
    for (const level of [1, 2, 3] as const) {
      let start: ProjectedSlot | null = null;
      let end: ProjectedSlot | null = null;
      let activeBucket = -1;
      const flush = (): void => {
        if (!start || !end) return;
        groups.push({
          level, startSlotKey: start.slotKey, endSlotKey: end.slotKey,
          startOffset: start.onset, endOffset: end.onset.add(end.duration),
        });
        start = null; end = null; activeBucket = -1;
      };
      for (const slot of slots) {
        if (slot.duration.isZero()) continue;
        if (slot.overbarLevel < level) { flush(); continue; }
        const bucket = metricOrigin.add(slot.onset).bucketIndex(beatUnit);
        if (start && bucket === activeBucket) end = slot;
        else { flush(); start = slot; end = slot; activeBucket = bucket; }
      }
      flush();
    }
    return groups;
  }

  private slotKindFor(ev: EventDTO, isPrimary: boolean, isTied: boolean): ProjectedSlotKind {
    if (ev.kind === "rest") return "rest";
    if (!isPrimary || isTied) return "sustain";
    return ev.kind === "chord" ? "chord" : "note";
  }

  private projectEventDigits(ev: EventDTO, scale: MovableDoScale): readonly ProjectedDigit[] {
    if (ev.kind === "note") return [scale.projectPitch(ev.pitch)];
    if (ev.kind === "chord") {
      return [...ev.pitches].sort((a, b) => computeMidiPitch(b) - computeMidiPitch(a)).map((p) => scale.projectPitch(p));
    }
    return [];
  }
}

interface MeasureProjArgs {
  readonly beatUnit: Rational;
  readonly metricOrigin: Rational;
  readonly scale: MovableDoScale;
  readonly staffNByStaffId: ReadonlyMap<string, number>;
  readonly spanIndex: SpanIndex;
  readonly offsets: Rational[];
}

/** Pure domain service projecting a validated ScoreDTO into an immutable ProjectedNotasiScore. */
export class NotasiAngkaProjector {
  private readonly policy: NotasiOverbarPolicy;
  constructor(policy = new NotasiOverbarPolicy()) { this.policy = policy; }

  project(score: ScoreDTO): ProjectedNotasiScore {
    const reasons = validateEngraverInput(score);
    if (reasons.length > 0) throw new EngraverError("ErrInvalidScoreInput", reasons.join("; "), { reasons });

    const { staves, staffNByStaffId, eventLocationById } = this.indexScore(score);
    const spanIndex = SpanIndex.fromScore(score, eventLocationById, staffNByStaffId);
    const firstMeta = score.measureMap[0]!;
    const hasPickup = firstMeta.capacityOverride !== undefined;
    const rootTimeSignature = firstMeta.timeSignature!;
    let activeTs = rootTimeSignature;
    let activeScale = MovableDoScale.fromKeySignature(firstMeta.keySignature!);
    const rootScale = activeScale;
    const measures: ProjectedMeasure[] = [];

    for (let i = 0; i < score.measureMap.length; i++) {
      const meta = score.measureMap[i]!;
      if (meta.timeSignature) activeTs = meta.timeSignature;
      let keyChangeLabel: string | null = null;
      if (i > 0 && meta.keySignature) {
        activeScale = MovableDoScale.fromKeySignature(meta.keySignature);
        keyChangeLabel = activeScale.formatDoLabel();
      }
      const metricCtx = new MetricContext(meta, activeTs, hasPickup);
      const beatUnit = this.policy.beatUnitFor(activeTs);
      const offsets: Rational[] = [];
      const measureStaves = this.projectMeasureStaves(score, i, {
        beatUnit, metricOrigin: metricCtx.metricOrigin(), scale: activeScale,
        staffNByStaffId, spanIndex, offsets,
      });
      measures.push({
        measureId: meta.measureId, measureIndex: i, measureNumber: metricCtx.displayBarNumber(i),
        isPickup: metricCtx.isPickup(), capacity: metricCtx.effectiveCapacity(),
        timeSignature: activeTs, beatUnit,
        keySignature: { fifths: activeScale.keySpec.fifths, mode: activeScale.keySpec.mode },
        keyChangeLabel, tempo: meta.tempo ?? null,
        ...(meta.barlineLeft !== undefined ? { barlineLeft: meta.barlineLeft } : {}),
        ...(meta.barlineRight !== undefined ? { barlineRight: meta.barlineRight } : {}),
        ...(meta.repeatTimes !== undefined ? { repeatTimes: meta.repeatTimes } : {}),
        ...(meta.volta !== undefined ? { volta: meta.volta } : {}),
        unifiedOffsets: deduplicateSortedRationals(offsets), staves: measureStaves,
      });
    }

    return {
      title: score.metadata.title, composer: score.metadata.composer,
      doKeyLabel: rootScale.formatDoLabel(), rootTimeSignature,
      rootTempo: firstMeta.tempo ?? null, hasPickup, staves, measures,
      spans: this.projectSpans(score, staffNByStaffId), staffNByStaffId,
    };
  }

  private indexScore(score: ScoreDTO) {
    const staves: ProjectedStaffMeta[] = [];
    const staffNByStaffId = new Map<string, number>();
    const eventLocationById = new Map<string, EventLocation>();
    let staffN = 0;
    for (const part of score.parts) {
      for (const staff of part.staves) {
        staffN += 1;
        staffNByStaffId.set(staff.staffId, staffN);
        staves.push({ partId: part.partId, partName: part.name, shortName: part.shortName, role: part.role, staffId: staff.staffId, staffN });
        for (const measure of staff.measures) {
          measure.voices.forEach((voice, vIdx) => {
            for (const ev of voice.events) {
              eventLocationById.set(ev.eventId, { measureId: measure.measureId, staffId: staff.staffId, voiceId: voice.voiceId, voiceSlot: vIdx as VoiceSlot, event: ev });
            }
          });
        }
      }
    }
    return { staves, staffNByStaffId, eventLocationById };
  }

  private projectMeasureStaves(score: ScoreDTO, measureIndex: number, args: MeasureProjArgs): ProjectedMeasureStaff[] {
    const out: ProjectedMeasureStaff[] = [];
    for (const part of score.parts) {
      for (const staff of part.staves) {
        const staffN = args.staffNByStaffId.get(staff.staffId)!;
        const measure = staff.measures[measureIndex]!;
        const voices = measure.voices.map((voice, vIdx) => this.projectVoice(voice, (vIdx + 1) as LayerN, args));
        out.push({ partId: part.partId, staffId: staff.staffId, staffN, voices });
      }
    }
    return out;
  }

  private projectVoice(voice: ScoreDTO["parts"][number]["staves"][number]["measures"][number]["voices"][number], layerN: LayerN, args: MeasureProjArgs): ProjectedVoice {
    const events: ProjectedEvent[] = [];
    const voiceSlots: ProjectedSlot[] = [];
    let onset = Rational.ZERO;
    for (const ev of voice.events) {
      const isTiedContinuation = args.spanIndex.isTiedContinuation(ev.eventId);
      const isGrace = ev.kind !== "rest" && ev.grace !== undefined;
      const { primarySlot, sustainSlots } = this.policy.decomposeEventSlots(ev, onset, {
        beatUnit: args.beatUnit, metricOrigin: args.metricOrigin, scale: args.scale, isTiedContinuation,
      });
      args.offsets.push(onset, ...sustainSlots.map((s) => s.onset));
      voiceSlots.push(primarySlot, ...sustainSlots);
      events.push({
        eventId: ev.eventId, kind: ev.kind, onset, duration: Rational.fromFraction(ev.duration),
        isGrace, ...(ev.kind !== "rest" && ev.grace !== undefined ? { graceKind: ev.grace.kind } : {}),
        isTiedContinuation, primarySlot, sustainSlots,
        lyrics: ev.kind !== "rest" && ev.lyrics ? ev.lyrics : [],
        ...(ev.kind !== "rest" && ev.articulations ? { articulations: ev.articulations } : {}),
        ...(ev.fermata !== undefined ? { fermata: ev.fermata } : {}),
        ...(ev.kind !== "rest" && ev.ornaments ? { ornaments: ev.ornaments } : {}),
        ...(ev.tuplet !== undefined ? { tuplet: ev.tuplet } : {}),
      });
      onset = onset.add(Rational.fromFraction(ev.duration));
    }
    return { voiceId: voice.voiceId, layerN, events, overbarGroups: this.policy.groupOverbars(voiceSlots, args.beatUnit, args.metricOrigin) };
  }

  private projectSpans(score: ScoreDTO, staffNByStaffId: ReadonlyMap<string, number>): ProjectedSpans {
    const slurs: ProjectedSpans["slurs"][number][] = [];
    const dynamics: ProjectedSpans["dynamics"][number][] = [];
    const hairpins: ProjectedSpans["hairpins"][number][] = [];
    const directions: ProjectedSpans["directions"][number][] = [];
    for (const span of score.spans) {
      if (span.kind === "tie") continue;
      const staffN = staffNByStaffId.get(span.staffId)!;
      if (span.kind === "slur") {
        slurs.push({ spanId: span.spanId, staffId: span.staffId, staffN, voiceSlot: span.voiceSlot, startEventId: span.startEventId, endEventId: span.endEventId });
      } else if (span.kind === "dynamic") {
        dynamics.push({ spanId: span.spanId, staffId: span.staffId, staffN, startEventId: span.startEventId, level: span.level });
      } else if (span.kind === "hairpin") {
        hairpins.push({ spanId: span.spanId, staffId: span.staffId, staffN, startEventId: span.startEventId, endEventId: span.endEventId, direction: span.direction });
      } else if (span.kind === "direction") {
        const spec = DirectionSpanSpec.fromSpan(span);
        directions.push({ spanId: span.spanId, staffId: span.staffId, staffN, startEventId: span.startEventId, category: span.category, text: spec.trimmedText(), placement: spec.effectivePlacement() });
      }
    }
    return { slurs, dynamics, hairpins, directions };
  }
}

function deduplicateSortedRationals(items: readonly Rational[]): readonly Rational[] {
  const sorted = [...items].sort((a, b) => a.compare(b));
  const unique: Rational[] = [];
  for (const r of sorted) {
    if (unique.length === 0 || !unique[unique.length - 1]!.equals(r)) unique.push(r);
  }
  return unique;
}

export function formatDoKeyLabel(keySig: KeySignature): string {
  return MovableDoScale.fromKeySignature(keySig).formatDoLabel();
}

export function projectPitchToNotasiDigit(pitch: Pitch, keySpec: KeySignatureSpec): ProjectedDigit {
  return MovableDoScale.fromKeySpec(keySpec).projectPitch(pitch);
}

export function projectScoreToNotasiAngka(score: ScoreDTO): ProjectedNotasiScore {
  return new NotasiAngkaProjector().project(score);
}
