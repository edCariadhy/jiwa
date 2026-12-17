export interface Fraction { readonly num: number; readonly den: number; }
export type PitchStep = "C" | "D" | "E" | "F" | "G" | "A" | "B";
export type Alter = -2 | -1 | 0 | 1 | 2;
export interface Pitch { readonly step: PitchStep; readonly alter: Alter; readonly octave: number; }

export interface TimeSignature { readonly beats: number; readonly beatType: number; }
export interface KeySignature { readonly fifths: number; readonly mode: "major" | "minor"; }
export interface Tempo { readonly beatUnit: Fraction; readonly bpm: number; }

export interface MeasureMetaDTO {
  readonly measureId: string;
  readonly index: number;
  readonly timeSignature?: TimeSignature;
  readonly capacityOverride?: Fraction;
  readonly keySignature?: KeySignature;
  readonly tempo?: Tempo;
}

export interface NoteEventDTO {
  readonly eventId: string;
  readonly kind: "note";
  readonly duration: Fraction;
  readonly pitch: Pitch;
}
export interface RestEventDTO {
  readonly eventId: string;
  readonly kind: "rest";
  readonly duration: Fraction;
}
export type EventDTO = NoteEventDTO | RestEventDTO;

export interface VoiceDTO { readonly voiceId: string; readonly events: readonly EventDTO[]; }
export interface MeasureDTO { readonly measureId: string; readonly voices: readonly VoiceDTO[]; }
export interface StaffDTO { readonly staffId: string; readonly clef: "treble"; readonly measures: readonly MeasureDTO[]; }
export interface PartDTO { readonly partId: string; readonly name: string; readonly staves: readonly StaffDTO[]; }

export interface ScoreDTO {
  readonly schemaVersion: "1.0";
  readonly nextId: number;
  readonly metadata: { readonly title: string; readonly composer: string };
  readonly measureMap: readonly MeasureMetaDTO[];
  readonly parts: readonly PartDTO[];
}
