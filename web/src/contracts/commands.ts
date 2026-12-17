import type { Fraction, Pitch, PitchStep } from "./score";

export interface PitchInput {
  readonly step: PitchStep; // Nearest-octave & active key-sig alter resolved identically by score-core
}

export type Command =
  | { readonly type: "PutEvent"; readonly measureId: string; readonly voiceId: string; readonly offset: Fraction; readonly kind: "note" | "rest"; readonly duration: Fraction; readonly pitch?: Pitch; readonly pitchInput?: PitchInput }
  | { readonly type: "DeleteEvent"; readonly measureId: string; readonly voiceId: string; readonly eventId: string }
  | { readonly type: "SetEventPitch"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly pitch: Pitch }
  | { readonly type: "TransposeEvent"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly diatonicSteps?: number; readonly octaves?: number }
  | { readonly type: "SetEventAccidental"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly alter: -1 | 0 | 1 }
  | { readonly type: "SetEventDuration"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly duration: Fraction }
  | { readonly type: "AppendMeasure"; readonly afterMeasureId?: string }
  | { readonly type: "AppendMeasureAndPutEvent"; readonly kind: "note" | "rest"; readonly duration: Fraction; readonly pitch?: Pitch; readonly pitchInput?: PitchInput }
  | { readonly type: "DeleteMeasure"; readonly measureId: string }
  | { readonly type: "SetTimeSignature"; readonly beats: number; readonly beatType: number }
  | { readonly type: "SetPickupDuration"; readonly capacityOverride: Fraction | null }
  | { readonly type: "SetKeySignature"; readonly fifths: number; readonly mode: "major" }
  | { readonly type: "SetTempo"; readonly bpm: number }
  | { readonly type: "SetMetadata"; readonly title?: string; readonly composer?: string };
