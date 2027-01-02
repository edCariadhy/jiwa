import type {
  AgentProposal,
  AgentValidationError,
  AgentValidationResult,
  ArticulationKind,
  BarReviewItem,
  BarReviewMap,
  BarlineStyle,
  ByokProviderConfig,
  ClefKind,
  Command,
  CustomTimbrePreset,
  DirectionCategory,
  DirectionPlacement,
  DomainError,
  DslSyntaxError,
  DynamicLevel,
  EngraverLayoutMode,
  EnsemblePreset,
  FermataKind,
  Fraction,
  GhostDiffModel,
  GraceKind,
  HistoryMeta,
  LintDiagnostic,
  LoopBracket,
  MusicXMLWarning,
  OrnamentKind,
  PartRole,
  PartTimbre,
  PartTranspositionDTO,
  PitchStep,
  PlayheadFrame,
  RehearsalLinkParams,
  RulePackSummary,
  ScoreDTO,
  StagePosition,
  TimbrePresetID,
  TimbreShape,
  VoiceSlot,
  VoicingTransformKind,
} from "../../contracts";
import type { ChordStackSession } from "./chordStack";
import type { CursorPosition } from "./cursor";
import type { DurationSelection, DurationSlot } from "./durationSelection";
import type { RehearsalState } from "./rehearsalState";
import type { Selection2D } from "./selection2d";
import type { TimbreSectionGroup } from "./timbreMultiPartPolicy";

export type EditorPosture = "arrange" | "rehearse";
export type NotationLens = "western" | "notasi-angka";
export type ArrangeSubstate = "Booting" | "EmptyPresetPicker" | "NoteEntry" | "ChordStack" | "Navigate";
export type TransportLifecycle = "Stopped" | "Playing" | "Paused";
export type FocusScope = "Canvas" | "MiniDslStrip" | "InlineTokenEditor" | "CommandPalette" | "AgentModal";
export type ActiveEditorPopover = "none" | "loop-stepper" | "mobile-stage" | "share-sheet";
export type AgentModalTab = "byok" | "mcp";

export interface FullScoreRollbackState {
  readonly beforeJson: string;
  readonly afterJson: string;
  readonly phase: "applied" | "undone";
}

export interface RecordedShareLink {
  readonly url: string;
  readonly label: string;
}

export interface DirectionEditorState {
  readonly openKey: number;
  readonly spanId: string | null;
  readonly staffId: string;
  readonly startEventId: string;
  readonly category: DirectionCategory;
  readonly text: string;
  readonly placement: DirectionPlacement;
  readonly error: string | null;
}

export interface DirectorNoteEditorState {
  readonly openKey: number;
  readonly noteId: string | null;
  readonly measureId: string;
  readonly measureNumber: number;
  readonly text: string;
  readonly error: string | null;
}

export interface EditorSnapshot {
  readonly posture: EditorPosture;
  readonly substate: ArrangeSubstate;
  readonly transport: TransportLifecycle;
  readonly focusScope: FocusScope;
  readonly dslStripMode: "note" | "lyric";
  readonly shortcutModalOpen: boolean;
  readonly layoutMode: EngraverLayoutMode;
  readonly notationLens: NotationLens;
  readonly score: ScoreDTO | null;
  readonly history: HistoryMeta;
  readonly diagnostics: readonly LintDiagnostic[];
  readonly cursor: CursorPosition;
  readonly selection: Selection2D | null;
  readonly duration: DurationSelection;
  readonly shadowManualOverrideOffset: CursorPosition["offset"];
  readonly chordStack: ChordStackSession | null;
  readonly chordInputMode: boolean;
  readonly pedalLock: boolean;
  readonly rehearsal: RehearsalState;
  readonly loopRepCount: number;
  readonly activePopover: ActiveEditorPopover;
  readonly lastShareLink: RecordedShareLink | null;
  readonly hoveredEventId: string | null;
  readonly lastEnteredEventId: string | null;
  readonly activePlayheadFrame: PlayheadFrame | null;
  readonly pausedSec: number;
  readonly overflowActive: boolean;
  readonly errorBanner: string | null;
  readonly dslError: DslSyntaxError | null;
  readonly warnings: readonly MusicXMLWarning[];
  readonly timbrePanelOpen: boolean;
  readonly timbreTargetPartId: string | null;
  readonly timbreTargetPartIds: readonly string[];
  readonly storedCustomTimbres: readonly CustomTimbrePreset[];
  readonly hydratedCustomTimbreIds: readonly string[];
  readonly availableRulePacks: readonly RulePackSummary[];
  readonly activeRulePack: RulePackSummary;
  readonly rulePackCustomOpen: boolean;
  readonly rulePackCustomDraft: string;
  readonly rulePackError: string | null;
  readonly agentModalOpen: boolean;
  readonly agentModalTab: AgentModalTab;
  readonly agentInstruction: string;
  readonly agentReplyDraft: string;
  readonly agentPromptPreview: string;
  readonly agentValidationError: AgentValidationError | null;
  readonly agentBusy: boolean;
  readonly ghostDiff: GhostDiffModel | null;
  readonly ghostFullScoreRollback: FullScoreRollbackState | null;
  readonly barReviews: BarReviewMap;
  readonly activeBarReviewMeasureId: string | null;
  readonly directionEditor: DirectionEditorState | null;
  readonly directorNoteEditor: DirectorNoteEditorState | null;
  readonly directorNotesVisibleInRehearse: boolean;
  readonly inlineEditorSeq: number;
}

export type EditorAction =
  | { readonly type: "BootWithHash"; readonly hash: string }
  | {
      readonly type: "BootSucceeded";
      readonly score: ScoreDTO;
      readonly history: HistoryMeta;
      readonly diagnostics: readonly LintDiagnostic[];
      readonly linkParams?: RehearsalLinkParams;
    }
  | { readonly type: "BootToEmpty" }
  | { readonly type: "ReturnToStudioHomeRequested" }
  | { readonly type: "ReturnToStudioHome" }
  | { readonly type: "BootFailed"; readonly message: string }
  | { readonly type: "SelectPreset"; readonly preset: EnsemblePreset }
  | { readonly type: "LoadDemoRequested" }
  | { readonly type: "OpenJsonRequested" }
  | { readonly type: "ImportMusicXmlRequested" }
  | { readonly type: "SaveJsonRequested" }
  | { readonly type: "ExportMusicXmlRequested" }
  | { readonly type: "ShareRehearsalLink"; readonly focusPartId?: string | null; readonly label?: string }
  | { readonly type: "ToggleActivePopover"; readonly popover: Exclude<ActiveEditorPopover, "none">; readonly open?: boolean }
  | { readonly type: "CloseActivePopover" }
  | { readonly type: "RecordShareLink"; readonly url: string; readonly label: string }
  | { readonly type: "SelectDuration"; readonly slot: DurationSlot }
  | { readonly type: "ToggleDotted" }
  | { readonly type: "EnterPitch"; readonly step: PitchStep }
  | { readonly type: "EnterRest" }
  | { readonly type: "ToggleChordStack" }
  | { readonly type: "ToggleSameStaffChordMode" }
  | { readonly type: "AddChordInterval"; readonly interval: 2 | 3 | 4 | 5 | 6 | 7 | 8 }
  | { readonly type: "RemoveTopChordTone" }
  | { readonly type: "AddVoice" }
  | { readonly type: "RemoveActiveVoice" }
  | { readonly type: "SwitchVoiceSlot"; readonly voiceSlot: VoiceSlot }
  | { readonly type: "CycleVoiceSlot" }
  | { readonly type: "SetAccidental"; readonly alter: -1 | 0 | 1 }
  | { readonly type: "TransposeSelection"; readonly diatonicSteps?: number; readonly octaves?: number }
  | { readonly type: "DeleteSelection" }
  | { readonly type: "ToggleTie" }
  | { readonly type: "ToggleSlur" }
  | { readonly type: "ToggleArticulation"; readonly articulation: ArticulationKind }
  | { readonly type: "ToggleFermata"; readonly fermata?: FermataKind }
  | { readonly type: "ToggleOrnament"; readonly ornament: OrnamentKind }
  | { readonly type: "InsertGraceNote"; readonly kind: GraceKind }
  | { readonly type: "ToggleGraceSlash" }
  | { readonly type: "ApplyTuplet"; readonly actualNotes: number; readonly normalNotes: number }
  | { readonly type: "RemoveTuplet" }
  | { readonly type: "ToggleRepeat"; readonly side: "start" | "end"; readonly times?: number }
  | { readonly type: "CycleVolta" }
  | { readonly type: "SetVolta"; readonly numbers: readonly number[]; readonly openRight?: boolean }
  | { readonly type: "CycleBarline" }
  | {
      readonly type: "SetBarline";
      readonly barlineLeft?: BarlineStyle | "";
      readonly barlineRight?: BarlineStyle | "";
    }
  | { readonly type: "ClearVolta"; readonly wholeGroup?: boolean }
  | { readonly type: "AddDynamic"; readonly level: DynamicLevel }
  | { readonly type: "SetDynamic"; readonly level: DynamicLevel | null }
  | { readonly type: "QuickTechniqueDirection"; readonly text: "pizz." | "arco" }
  | { readonly type: "OpenDirectionEditor"; readonly forceNew?: boolean }
  | { readonly type: "OpenDirectionEditorById"; readonly spanId: string }
  | {
      readonly type: "SaveDirectionEditor";
      readonly category: DirectionCategory;
      readonly text: string;
      readonly placement?: DirectionPlacement;
    }
  | { readonly type: "DeleteDirectionEditor" }
  | { readonly type: "CloseDirectionEditor" }
  | {
      readonly type: "OpenDirectorNoteEditor";
      readonly measureId?: string;
      readonly noteId?: string;
      readonly forceNew?: boolean;
    }
  | { readonly type: "SaveDirectorNoteEditor"; readonly text: string }
  | { readonly type: "DeleteDirectorNoteEditor" }
  | { readonly type: "CloseDirectorNoteEditor" }
  | { readonly type: "ToggleDirectorNotesInRehearse"; readonly visible?: boolean }
  | { readonly type: "AddHairpin"; readonly direction: "cresc" | "dim" }
  | { readonly type: "ApplyVoicing"; readonly kind: VoicingTransformKind }
  | { readonly type: "TogglePedalLock" }
  | { readonly type: "CancelOrNavigate" }
  | { readonly type: "EnterNoteEntry" }
  | { readonly type: "MoveSelection"; readonly delta: -1 | 1; readonly byMeasure?: boolean }
  | { readonly type: "MoveBoundary"; readonly boundary: "start" | "end" }
  | { readonly type: "ExtendSelection"; readonly axis: "horizontal" | "vertical"; readonly delta: -1 | 1 }
  | { readonly type: "StepStaff"; readonly delta: -1 | 1 }
  | { readonly type: "SelectVerticalSlice" }
  | { readonly type: "SelectVoicePhrase" }
  | { readonly type: "PointerClickEvent"; readonly eventId: string }
  | { readonly type: "PointerDragSelection"; readonly staffIndices: readonly [number, number]; readonly startEventId: string; readonly endEventId: string }
  | { readonly type: "PointerHoverEvent"; readonly eventId: string | null }
  | { readonly type: "SetMetadata"; readonly title?: string; readonly composer?: string }
  | { readonly type: "SetTimeSignature"; readonly beats: number; readonly beatType: number }
  | { readonly type: "SetPickupDuration"; readonly capacityOverride: Fraction | null }
  | { readonly type: "SetKeySignature"; readonly fifths: number; readonly mode: "major" | "minor" }
  | { readonly type: "SetTempo"; readonly bpm: number }
  | { readonly type: "SetStaffClef"; readonly staffId: string; readonly clef: ClefKind }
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
  | { readonly type: "FocusPart"; readonly partId: string }
  | {
      readonly type: "SetPartInstrument";
      readonly partId?: string;
      readonly role: PartRole;
      readonly name?: string;
      readonly shortName?: string;
    }
  | {
      readonly type: "SetPartTransposition";
      readonly partId?: string;
      readonly transpose: PartTranspositionDTO | null;
    }
  | { readonly type: "SetLayoutMode"; readonly layoutMode: EngraverLayoutMode }
  | { readonly type: "SetNotationLens"; readonly lens: NotationLens }
  | { readonly type: "NotationLensLoadFailed"; readonly message: string }
  | { readonly type: "AppendMeasure" }
  | { readonly type: "DeleteMeasure" }
  | { readonly type: "Undo" }
  | { readonly type: "Redo" }
  | { readonly type: "OpenFocusScope"; readonly scope: Exclude<FocusScope, "Canvas">; readonly stripMode?: "note" | "lyric" }
  | { readonly type: "CancelFocusScope" }
  | { readonly type: "SubmitDslStrip"; readonly input: string; readonly mode: "auto" | "note" | "lyric"; readonly advanceBar?: boolean }
  | { readonly type: "ToggleShortcutModal" }
  | { readonly type: "DismissError" }
  | { readonly type: "DismissWarnings" }
  | { readonly type: "TogglePosture" }
  | { readonly type: "SetPosture"; readonly posture: EditorPosture }
  | { readonly type: "ForkToArrange" }
  | { readonly type: "SetSpotlight"; readonly partId: string }
  | { readonly type: "SetSpotlightByIndex"; readonly index: number }
  | { readonly type: "SetHardSolo"; readonly partId: string }
  | { readonly type: "SetHardSoloByIndex"; readonly index: number }
  | { readonly type: "ToggleMissingOne"; readonly partId?: string }
  | { readonly type: "SetFullMix" }
  | { readonly type: "ToggleArrangeStaffMute"; readonly partId?: string }
  | { readonly type: "SetLoopBracket"; readonly loop: LoopBracket | null }
  | { readonly type: "ToggleLoopBracket" }
  | { readonly type: "SaveSucceeded"; readonly history: HistoryMeta }
  | { readonly type: "SetTempoTrainerRate"; readonly rateBps: number }
  | { readonly type: "ToggleTempoTrainerRamp"; readonly enabled?: boolean }
  | { readonly type: "SetStagePosition"; readonly partId: string; readonly position: StagePosition }
  | { readonly type: "PlayToggle" }
  | { readonly type: "PlayFromStart" }
  | { readonly type: "PlayheadTick"; readonly frame: PlayheadFrame }
  | { readonly type: "VisibilityHidden" }
  | { readonly type: "PlaybackEnded" }
  | { readonly type: "StopRequested" }
  | { readonly type: "RateChanged"; readonly rateBps: number }
  | { readonly type: "HydrateStoredCustomTimbres"; readonly presets: readonly CustomTimbrePreset[] }
  | { readonly type: "ToggleTimbrePanel"; readonly open?: boolean; readonly partId?: string }
  | { readonly type: "CloseTimbrePanel" }
  | { readonly type: "SelectTimbrePart"; readonly partId: string }
  | { readonly type: "ToggleTimbrePart"; readonly partId: string }
  | { readonly type: "SelectTimbreGroup"; readonly group: TimbreSectionGroup }
  | { readonly type: "SetPartTimbrePreset"; readonly partId?: string; readonly presetId: TimbrePresetID }
  | { readonly type: "UpdatePartTimbreShape"; readonly partId?: string; readonly patch: TimbreShape }
  | { readonly type: "ResetPartTimbre"; readonly partId?: string }
  | { readonly type: "SaveCustomTimbre"; readonly partId?: string; readonly name: string }
  | { readonly type: "DeleteCustomTimbre"; readonly id: string }
  | { readonly type: "HydrateRulePacks"; readonly packs: readonly RulePackSummary[] }
  | { readonly type: "SelectRulePack"; readonly packId: string }
  | { readonly type: "OpenCustomRulePackDrawer" }
  | { readonly type: "UpdateCustomRulePackDraft"; readonly draft: string }
  | { readonly type: "ApplyCustomRulePackJson"; readonly draft?: string }
  | { readonly type: "CancelCustomRulePack" }
  | {
      readonly type: "RulePackApplied";
      readonly activePack: RulePackSummary;
      readonly diagnostics: readonly LintDiagnostic[];
    }
  | {
      readonly type: "RulePackFailed";
      readonly error: DomainError;
      readonly activePack?: RulePackSummary;
      readonly diagnostics?: readonly LintDiagnostic[];
    }
  | { readonly type: "JumpToDiagnostic"; readonly eventId: string }
  | { readonly type: "OpenAgentBridge"; readonly initialTab?: AgentModalTab }
  | { readonly type: "CloseAgentBridge" }
  | { readonly type: "UpdateAgentInstruction"; readonly instruction: string }
  | { readonly type: "UpdateAgentReplyDraft"; readonly draft: string }
  | { readonly type: "CopyAgentPromptRequested" }
  | { readonly type: "SubmitAgentReply"; readonly rawText?: string }
  | { readonly type: "RequestByokCompose"; readonly config: ByokProviderConfig }
  | { readonly type: "ByokComposeSucceeded"; readonly replyText: string }
  | { readonly type: "ByokComposeFailed"; readonly error: AgentValidationError }
  | { readonly type: "AgentValidationSucceeded"; readonly result: Extract<AgentValidationResult, { readonly ok: true }> }
  | { readonly type: "AgentValidationFailed"; readonly error: AgentValidationError }
  | { readonly type: "ToggleGhostAudition" }
  | { readonly type: "AcceptGhostDiff" }
  | { readonly type: "CancelGhostDiff" }
  | { readonly type: "SetBarReviews"; readonly items: readonly BarReviewItem[] }
  | { readonly type: "ClearBarReviews" }
  | { readonly type: "SelectBarReviewMeasure"; readonly measureId: string }
  | { readonly type: "CloseBarReviewPopover" }
  | { readonly type: "DispatchCommandDirect"; readonly command: Command }
  | {
      readonly type: "DispatchSucceeded";
      readonly origin: "edit" | "chord-stack" | "chord-entry" | "voice" | "dsl" | "preset" | "load" | "grace-tuplet" | "timbre" | "ghost-accept";
      readonly score: ScoreDTO;
      readonly history: HistoryMeta;
      readonly diagnostics: readonly LintDiagnostic[];
      readonly createdEventId?: string;
      readonly warnings?: readonly MusicXMLWarning[];
      readonly advanceStripBar?: boolean;
    }
  | {
      readonly type: "DispatchFailed";
      readonly error: DomainError;
      readonly dslError?: DslSyntaxError;
      readonly history?: HistoryMeta;
    };
