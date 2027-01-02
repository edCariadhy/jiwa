import type {
  AgentPromptPacket,
  AgentProposal,
  AuditionTrack,
  ByokProviderConfig,
  Command,
  CustomTimbrePreset,
  DslStripRequest,
  EngraverLayoutMode,
  EnsemblePreset,
  LoopBracket,
  MixState,
  PartRole,
  PartTimbrePlan,
  PlayheadFrame,
  RehearsalLinkParams,
  RulePackSummary,
  ScoreDTO,
  SetRulePackRequest,
  StagePosition,
  TempoTrainerConfig,
} from "../../contracts";
import type { FocusScope, NotationLens } from "./actions";

export type InlineFocusTarget = "direction-editor" | "director-note-editor";

export type EditorEffect =
  | { readonly type: "HydrateRehearsalLink"; readonly hash: string }
  | { readonly type: "CreateEnsemblePreset"; readonly preset: EnsemblePreset }
  | { readonly type: "LoadDemo" }
  | { readonly type: "PickAndLoadJson" }
  | { readonly type: "PickAndImportMusicXml" }
  | { readonly type: "SaveJson" }
  | { readonly type: "ExportMusicXml" }
  | { readonly type: "EncodeAndCopyRehearsalLink"; readonly params: RehearsalLinkParams; readonly label?: string }
  | { readonly type: "DispatchCommand"; readonly origin: "edit" | "chord-stack" | "chord-entry" | "voice" | "preset" | "grace-tuplet"; readonly command: Command }
  | { readonly type: "DispatchTimbreCommand"; readonly command: Command }
  | { readonly type: "PersistCustomTimbres"; readonly presets: readonly CustomTimbrePreset[] }
  | { readonly type: "DispatchDslStrip"; readonly request: DslStripRequest; readonly advanceBar: boolean }
  | { readonly type: "UndoCommand" }
  | { readonly type: "RedoCommand" }
  | { readonly type: "CompileAndHotSwapPlan" }
  | { readonly type: "CoalescedRenderScore"; readonly layoutMode: EngraverLayoutMode }
  | { readonly type: "SwitchNotationLens"; readonly lens: NotationLens }
  | { readonly type: "RenderOverlay" }
  | { readonly type: "UpdatePlayheadFastPath"; readonly frame: PlayheadFrame }
  | { readonly type: "SyncUnlockAudio" }
  | { readonly type: "StartPlayback"; readonly fromSec: number }
  | { readonly type: "PausePlayback" }
  | { readonly type: "StopPlayback" }
  | { readonly type: "AuditionChord"; readonly pitches: readonly number[]; readonly partRole?: PartRole; readonly timbre?: PartTimbrePlan }
  | { readonly type: "SyncSpotlightCssAttr"; readonly staffN: number | null }
  | { readonly type: "SyncMixState"; readonly mixState: MixState }
  | { readonly type: "SyncLoopBracket"; readonly loop: LoopBracket | null }
  | { readonly type: "SyncTempoTrainer"; readonly config: TempoTrainerConfig }
  | { readonly type: "SyncStagePosition"; readonly partId: string; readonly position: StagePosition }
  | { readonly type: "SyncUnloadGuard"; readonly isDirty: boolean }
  | { readonly type: "ClearLocationHash" }
  | { readonly type: "ConfirmReturnToStudioHome" }
  | { readonly type: "FocusCanvas" }
  | {
      readonly type: "FocusScopeElement";
      readonly scope: Exclude<FocusScope, "Canvas">;
      readonly stripMode?: "note" | "lyric";
      readonly target?: InlineFocusTarget;
    }
  | { readonly type: "ScrollEventIntoView"; readonly eventId: string }
  | { readonly type: "TriggerOverflowFlash"; readonly durationMs: number }
  | { readonly type: "ApplyRulePack"; readonly request: SetRulePackRequest }
  | { readonly type: "CopyAgentPrompt"; readonly packet: AgentPromptPacket }
  | {
      readonly type: "ValidateAgentReply";
      readonly proposal: AgentProposal;
      readonly currentScore: ScoreDTO;
      readonly activeRulePack: RulePackSummary;
      readonly customRulePackJson?: string;
    }
  | { readonly type: "ComposeWithByok"; readonly promptText: string; readonly config: ByokProviderConfig }
  | { readonly type: "SyncGhostAuditionTrack"; readonly track: AuditionTrack }
  | { readonly type: "TeardownGhostDiffAudio" }
  | { readonly type: "CommitGhostCommands"; readonly commands: readonly Command[]; readonly label?: string }
  | { readonly type: "CommitGhostFullScore"; readonly scoreJson: string }
  | { readonly type: "AnnouncePolite"; readonly message: string }
  | { readonly type: "AnnounceAssertive"; readonly message: string };
