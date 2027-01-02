import type {
  ArticulationKind,
  BarlineStyle,
  ClefKind,
  CustomTimbrePreset,
  DirectionCategory,
  DirectionPlacement,
  DynamicLevel,
  EnsemblePreset,
  FermataKind,
  Fraction,
  GraceKind,
  HairpinDirection,
  KeySignature,
  LyricDTO,
  OrnamentKind,
  PartRole,
  PartTimbre,
  PartTranspositionDTO,
  Pitch,
  PitchStep,
  TimeSignature,
  TupletShowNumber,
  VoiceSlot,
} from "./score";

export interface PitchInput {
  readonly step: PitchStep;
}

export type AddSpanPayload =
  | {
      readonly kind: "tie";
      readonly staffId: string;
      readonly voiceSlot: VoiceSlot;
      readonly startEventId: string;
      readonly endEventId: string;
      readonly tiePitch?: Pitch;
    }
  | {
      readonly kind: "slur";
      readonly staffId: string;
      readonly voiceSlot: VoiceSlot;
      readonly startEventId: string;
      readonly endEventId: string;
    }
  | {
      readonly kind: "dynamic";
      readonly staffId: string;
      readonly startEventId: string;
      readonly level: DynamicLevel;
    }
  | {
      readonly kind: "hairpin";
      readonly staffId: string;
      readonly startEventId: string;
      readonly endEventId: string;
      readonly direction: HairpinDirection;
    }
  | {
      readonly kind: "direction";
      readonly staffId: string;
      readonly startEventId: string;
      readonly category: DirectionCategory;
      readonly text: string;
      readonly placement?: DirectionPlacement;
    };

export interface SetDynamic {
  readonly type: "SetDynamic";
  readonly staffId: string;
  readonly startEventId: string;
  readonly level: DynamicLevel | null;
}

export interface UpsertDirection {
  readonly type: "UpsertDirection";
  readonly spanId?: string;
  readonly staffId: string;
  readonly startEventId: string;
  readonly category: DirectionCategory;
  readonly text: string;
  readonly placement?: DirectionPlacement;
}

export interface UpsertDirectorNote {
  readonly type: "UpsertDirectorNote";
  readonly noteId?: string;
  readonly measureId: string;
  readonly partId?: string;
  readonly text: string;
}

export interface RemoveDirectorNote {
  readonly type: "RemoveDirectorNote";
  readonly noteId: string;
}

export type VoicingTransformKind =
  | "invert-up"
  | "invert-down"
  | "spread-close"
  | "spread-open";

export type Command =
  | {
      readonly type: "PutEvent";
      readonly partId?: string;
      readonly staffId?: string;
      readonly measureId: string;
      readonly voiceId: string;
      readonly offset: Fraction;
      readonly kind: "note" | "rest";
      readonly duration: Fraction;
      readonly pitch?: Pitch;
      readonly pitchInput?: PitchInput;
      readonly autoTie?: boolean;
    }
  | {
      readonly type: "DeleteEvent";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
    }
  | {
      readonly type: "SetEventPitch";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly pitch: Pitch;
    }
  | {
      readonly type: "TransposeEvent";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly diatonicSteps?: number;
      readonly octaves?: number;
    }
  | {
      readonly type: "SetEventAccidental";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly alter: -1 | 0 | 1;
    }
  | {
      readonly type: "SetEventDuration";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly duration: Fraction;
    }
  | { readonly type: "AppendMeasure"; readonly afterMeasureId?: string }
  | {
      readonly type: "AppendMeasureAndPutEvent";
      readonly partId?: string;
      readonly staffId?: string;
      readonly voiceSlot?: VoiceSlot;
      readonly kind: "note" | "rest";
      readonly duration: Fraction;
      readonly pitch?: Pitch;
      readonly pitchInput?: PitchInput;
    }
  | { readonly type: "DeleteMeasure"; readonly measureId: string }
  | { readonly type: "SetTimeSignature"; readonly beats: number; readonly beatType: number }
  | { readonly type: "SetPickupDuration"; readonly capacityOverride: Fraction | null }
  | { readonly type: "SetKeySignature"; readonly fifths: number; readonly mode: "major" | "minor" }
  | { readonly type: "SetTempo"; readonly bpm: number }
  | { readonly type: "SetMetadata"; readonly title?: string; readonly composer?: string }
  | { readonly type: "BatchCommand"; readonly commands: readonly Command[]; readonly label?: string }
  | {
      readonly type: "InitEnsemblePreset";
      readonly preset: EnsemblePreset;
      readonly measures?: number;
      readonly timeSignature?: TimeSignature;
      readonly keySignature?: KeySignature;
      readonly tempo?: { readonly beatUnit: Fraction; readonly bpm: number };
      readonly metadata?: { readonly title: string; readonly composer: string };
    }
  | {
      readonly type: "AddPart";
      readonly role: PartRole;
      readonly name: string;
      readonly shortName: string;
      readonly clefs: readonly ClefKind[];
      readonly transpose?: PartTranspositionDTO;
      readonly timbre?: PartTimbre;
      readonly insertAfterPartId?: string;
    }
  | { readonly type: "RemovePart"; readonly partId: string }
  | {
      readonly type: "SetPartInstrument";
      readonly partId: string;
      readonly role: PartRole;
      readonly name?: string;
      readonly shortName?: string;
    }
  | {
      readonly type: "SetPartTransposition";
      readonly partId: string;
      readonly transpose: PartTranspositionDTO | null;
    }
  | { readonly type: "SetStaffClef"; readonly staffId: string; readonly clef: ClefKind }
  | { readonly type: "AddVoice"; readonly staffId: string; readonly measureId: string }
  | { readonly type: "RemoveVoice"; readonly staffId: string; readonly measureId: string; readonly voiceId: string }
  | { readonly type: "SetEventLyrics"; readonly eventId: string; readonly lyrics: readonly LyricDTO[] }
  | { readonly type: "AddSpan"; readonly span: AddSpanPayload }
  | { readonly type: "RemoveSpan"; readonly spanId: string }
  | {
      readonly type: "ApplyVoicingTransform";
      readonly kind: VoicingTransformKind;
      readonly measureId: string;
      readonly offset: Fraction;
      readonly endMeasureId?: string;
      readonly endOffset?: Fraction;
      readonly pedalLock: boolean;
    }
  | {
      readonly type: "AddChordTone";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly pitch: Pitch;
    }
  | {
      readonly type: "RemoveChordTone";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly pitch: Pitch;
    }
  | {
      readonly type: "SetChordPitches";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly pitches: readonly Pitch[];
    }
  | {
      readonly type: "PutChord";
      readonly partId?: string;
      readonly staffId?: string;
      readonly measureId: string;
      readonly voiceId: string;
      readonly offset: Fraction;
      readonly duration: Fraction;
      readonly pitches: readonly Pitch[];
      readonly autoTie?: boolean;
    }
  | {
      readonly type: "ToggleArticulation";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly articulation: ArticulationKind;
    }
  | {
      readonly type: "SetFermata";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly fermata: FermataKind | null;
    }
  | {
      readonly type: "ToggleOrnament";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly ornament: OrnamentKind;
    }
  | {
      readonly type: "InsertGraceNote";
      readonly partId?: string;
      readonly staffId?: string;
      readonly measureId: string;
      readonly voiceId: string;
      readonly targetEventId?: string;
      readonly kind: GraceKind;
      readonly displayDuration?: Fraction;
      readonly pitch?: Pitch;
      readonly pitchInput?: PitchInput;
    }
  | {
      readonly type: "ToggleGraceSlash";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
    }
  | {
      readonly type: "ApplyTuplet";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId?: string;
      readonly eventIds?: readonly string[];
      readonly actualNotes: number;
      readonly normalNotes: number;
      readonly bracket?: boolean;
      readonly showNumber?: TupletShowNumber;
    }
  | {
      readonly type: "RemoveTuplet";
      readonly measureId: string;
      readonly voiceId: string;
      readonly groupId: string;
    }
  | {
      readonly type: "SetBarline";
      readonly measureId: string;
      readonly barlineLeft?: BarlineStyle | "";
      readonly barlineRight?: BarlineStyle | "";
      readonly repeatTimes?: number;
    }
  | {
      readonly type: "ToggleRepeat";
      readonly measureId: string;
      readonly side: "start" | "end";
      readonly times?: number;
    }
  | {
      readonly type: "SetVolta";
      readonly measureIds: readonly string[];
      readonly numbers: readonly number[];
      readonly text?: string;
      readonly openRight?: boolean;
    }
  | {
      readonly type: "ClearVolta";
      readonly measureId: string;
      readonly wholeGroup?: boolean;
    }
  | {
      readonly type: "SetPartTimbre";
      readonly partId: string;
      readonly timbre: PartTimbre | null;
    }
  | {
      readonly type: "SaveCustomTimbre";
      readonly preset: CustomTimbrePreset;
    }
  | {
      readonly type: "DeleteCustomTimbre";
      readonly id: string;
    }
  | SetDynamic
  | UpsertDirection
  | UpsertDirectorNote
  | RemoveDirectorNote;
