export interface Fraction {
  readonly num: number;
  readonly den: number;
}

export type PitchStep = "C" | "D" | "E" | "F" | "G" | "A" | "B";
export type Alter = -2 | -1 | 0 | 1 | 2;

export interface Pitch {
  readonly step: PitchStep;
  readonly alter: Alter;
  readonly octave: number;
}

export type ClefKind = "treble" | "treble-8vb" | "alto" | "tenor" | "bass";
export type PartRole =
  | "soprano"
  | "alto"
  | "tenor"
  | "bass"
  | "piano"
  | "melody"
  | "violin"
  | "viola"
  | "cello"
  | "clarinet"
  | "horn"
  | "organ";
export type EnsemblePreset =
  | "satb-choir"
  | "ssaattbb-choir"
  | "satb-piano"
  | "single-melody"
  | "string-quartet"
  | "clarinet-piano";

export interface PartTranspositionDTO {
  readonly diatonic?: number;
  readonly chromatic?: number;
  readonly octaveChange?: number;
}

export type BuiltinTimbrePresetID =
  | "choir-aah"
  | "choir-ooh"
  | "choir-eeh"
  | "choir-hum"
  | "grand-piano"
  | "felt-piano"
  | "electric-piano"
  | "bowed-strings"
  | "pizzicato-strings"
  | "clarinet"
  | "flute"
  | "oboe"
  | "french-horn"
  | "pipe-organ";

export type TimbrePresetID = BuiltinTimbrePresetID | (string & {});

export interface TimbreShape {
  readonly brightnessPct?: number;
  readonly attackMs?: number;
  readonly releaseMs?: number;
  readonly vibratoDepthCents?: number;
  readonly vibratoRateTenthsHz?: number;
  readonly warmthPct?: number;
  readonly vowelMorphPct?: number;
}

export interface PartTimbre {
  readonly presetId: TimbrePresetID;
  readonly shape?: TimbreShape;
}

export interface CustomTimbrePreset {
  readonly id: string;
  readonly name: string;
  readonly basePresetId: TimbrePresetID;
  readonly shape?: TimbreShape;
}
export type SyllabicKind = "single" | "begin" | "middle" | "end";
export type DynamicLevel =
  | "ppp"
  | "pp"
  | "p"
  | "mp"
  | "mf"
  | "f"
  | "ff"
  | "fff"
  | "sfz"
  | "sf"
  | "fz"
  | "fp"
  | "sfp";
export type DirectionCategory = "technique" | "expression" | "tempo" | "rehearsal";
export type DirectionPlacement = "above" | "below";
export type HairpinDirection = "cresc" | "dim";
export type ArticulationKind = "staccato" | "accent" | "marcato" | "tenuto";
export type FermataKind = "normal" | "angled" | "square";
export type OrnamentKind = "trill" | "turn" | "mordent";
export type GraceKind = "acciaccatura" | "appoggiatura";
export type TupletShowNumber = "actual" | "both" | "none";
export type BarlineStyle =
  | "double"
  | "final"
  | "repeat-start"
  | "repeat-end"
  | "repeat-both";

export interface VoltaMetaDTO {
  readonly groupId: string;
  readonly numbers: readonly number[];
  readonly text?: string;
  readonly openRight?: boolean;
}

export interface GraceMetaDTO {
  readonly kind: GraceKind;
  readonly displayDuration: Fraction;
}

export interface TupletMetaDTO {
  readonly groupId: string;
  readonly actualNotes: number;
  readonly normalNotes: number;
  readonly writtenDuration: Fraction;
  readonly bracket?: boolean;
  readonly showNumber?: TupletShowNumber;
}

export interface LyricDTO {
  readonly verse: 1 | 2 | 3 | 4;
  readonly text: string;
  readonly syllabic: SyllabicKind;
}

export interface TimeSignature {
  readonly beats: number;
  readonly beatType: number;
}

export interface KeySignature {
  readonly fifths: number;
  readonly mode: "major" | "minor";
}

export interface Tempo {
  readonly beatUnit: Fraction;
  readonly bpm: number;
}

export interface MeasureMetaDTO {
  readonly measureId: string;
  readonly index: number;
  readonly timeSignature?: TimeSignature;
  readonly capacityOverride?: Fraction;
  readonly keySignature?: KeySignature;
  readonly tempo?: Tempo;
  readonly barlineLeft?: BarlineStyle;
  readonly barlineRight?: BarlineStyle;
  readonly repeatTimes?: number;
  readonly volta?: VoltaMetaDTO;
}

export type VoiceSlot = 0 | 1 | 2 | 3;

export interface NoteEventDTO {
  readonly eventId: string;
  readonly kind: "note";
  readonly duration: Fraction;
  readonly pitch: Pitch;
  readonly lyrics?: readonly LyricDTO[];
  readonly articulations?: readonly ArticulationKind[];
  readonly fermata?: FermataKind;
  readonly ornaments?: readonly OrnamentKind[];
  readonly grace?: GraceMetaDTO;
  readonly tuplet?: TupletMetaDTO;
}

export interface ChordEventDTO {
  readonly eventId: string;
  readonly kind: "chord";
  readonly duration: Fraction;
  readonly pitches: readonly Pitch[];
  readonly lyrics?: readonly LyricDTO[];
  readonly articulations?: readonly ArticulationKind[];
  readonly fermata?: FermataKind;
  readonly ornaments?: readonly OrnamentKind[];
  readonly grace?: GraceMetaDTO;
  readonly tuplet?: TupletMetaDTO;
}

export interface RestEventDTO {
  readonly eventId: string;
  readonly kind: "rest";
  readonly duration: Fraction;
  readonly fermata?: FermataKind;
  readonly tuplet?: TupletMetaDTO;
}

export type EventDTO = NoteEventDTO | ChordEventDTO | RestEventDTO;

export interface VoiceDTO {
  readonly voiceId: string;
  readonly events: readonly EventDTO[];
}

export interface MeasureDTO {
  readonly measureId: string;
  readonly voices: readonly VoiceDTO[];
}

export interface StaffDTO {
  readonly staffId: string;
  readonly clef: ClefKind;
  readonly measures: readonly MeasureDTO[];
}

export interface PartDTO {
  readonly partId: string;
  readonly name: string;
  readonly shortName: string;
  readonly role: PartRole;
  readonly transpose?: PartTranspositionDTO;
  readonly timbre?: PartTimbre;
  readonly staves: readonly StaffDTO[];
}

export interface TieSpanDTO {
  readonly spanId: string;
  readonly kind: "tie";
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly startEventId: string;
  readonly endEventId: string;
  readonly tiePitch?: Pitch;
}

export interface DirectionSpanDTO {
  readonly spanId: string;
  readonly kind: "direction";
  readonly staffId: string;
  readonly startEventId: string;
  readonly category: DirectionCategory;
  readonly text: string;
  readonly placement?: DirectionPlacement;
}

export interface DirectorNoteDTO {
  readonly noteId: string;
  readonly measureId: string;
  readonly partId?: string;
  readonly text: string;
}

export type SpanDTO =
  | TieSpanDTO
  | {
      readonly spanId: string;
      readonly kind: "slur";
      readonly staffId: string;
      readonly voiceSlot: VoiceSlot;
      readonly startEventId: string;
      readonly endEventId: string;
    }
  | {
      readonly spanId: string;
      readonly kind: "dynamic";
      readonly staffId: string;
      readonly startEventId: string;
      readonly level: DynamicLevel;
    }
  | {
      readonly spanId: string;
      readonly kind: "hairpin";
      readonly staffId: string;
      readonly startEventId: string;
      readonly endEventId: string;
      readonly direction: HairpinDirection;
    }
  | DirectionSpanDTO;

export interface ScoreDTO {
  readonly schemaVersion: "2.0";
  readonly nextId: number;
  readonly metadata: { readonly title: string; readonly composer: string };
  readonly measureMap: readonly MeasureMetaDTO[];
  readonly parts: readonly PartDTO[];
  readonly spans: readonly SpanDTO[];
  readonly customTimbres?: readonly CustomTimbrePreset[];
  readonly directorNotes?: readonly DirectorNoteDTO[];
}
