import type {
  AgentBridgeValidateRequest,
  AgentByokComposeRequest,
  AgentCompilePlaybackResult,
  AgentValidationResult,
  AudioBackendMode,
  BarReviewItem,
  BarReviewMap,
  ByokComposeResult,
  Command,
  CustomTimbrePreset,
  DispatchResult,
  DslStripRequest,
  EngraverOptions,
  EnsemblePreset,
  HistoryMeta,
  LintDiagnostic,
  LoopBracket,
  MixState,
  MusicXMLWarning,
  PartRole,
  PartTimbrePlan,
  PlaybackPlan,
  PlayheadFrame,
  RehearsalLinkDecodeResult,
  RehearsalLinkEncodeResult,
  RehearsalLinkParams,
  RenderedScore,
  RulePackSummary,
  ScoreDTO,
  SetRulePackRequest,
  SetRulePackResult,
  StagePosition,
  StudioRenderRequest,
  StudioRenderResult,
  TempoTrainerConfig,
  TransportState,
} from "../../contracts";
import type { PageOverlayModel, PlayheadGeometry } from "./overlayProjector";

/** 1. Command & DSL mutation slice of ScoreCorePort (4 methods) */
export interface CommandDispatcherPort {
  dispatch(cmd: Command): DispatchResult;
  parseDslAndApply(req: DslStripRequest): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
}

/** 2. Read, lint & playback compilation slice of ScoreCorePort (4 methods) */
export interface ScoreQueryPort {
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  lint(): readonly LintDiagnostic[];
  compilePlayback(options?: { readonly humanize?: boolean }): PlaybackPlan;
}

/** 3. Preset & JSON persistence slice of ScoreCorePort (4 methods) */
export interface ScorePersistencePort {
  newPreset(preset: EnsemblePreset): DispatchResult;
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  markClean(): HistoryMeta;
}

/** Binary file payload returned by BrowserFilePort.pickBinaryFile */
export type PickedBinaryFile = {
  readonly name: string;
  readonly size: number;
  readonly bytes: Uint8Array;
};

/** 4. MusicXML & JW1 Rehearsal Link interop slice of ScoreCorePort (4 methods) */
export interface ScoreInteropPort {
  importMusicXml(
    rawXml: string | Uint8Array,
  ): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };
  exportMusicXml(): string;
  encodeRehearsalLink(params: RehearsalLinkParams): RehearsalLinkEncodeResult;
  decodeRehearsalLink(hash: string): RehearsalLinkDecodeResult & {
    readonly history?: HistoryMeta;
    readonly diagnostics?: readonly LintDiagnostic[];
  };
}

/** 5. Lifecycle bootstrap slice (2 methods) */
export interface AsyncLifecyclePort {
  init(): Promise<void>;
  dispose(): void;
}

/** 6. EngraverPort consumer contract (3 methods) */
export interface ScoreEngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}

/** 7. Transport control slice of PlaybackPort (4 methods) */
export interface PlaybackControlPort {
  unlock(): void;
  play(fromSec?: number): Promise<void>;
  pause(): number;
  stop(): void;
}

/** 8. Playback plan & hot-swap slice (4 methods) */
export interface PlaybackPlanPort {
  loadPlan(plan: PlaybackPlan): void;
  hotSwapPlan(plan: PlaybackPlan): void;
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
}

/** 9. Rehearse mixer, stage, loop & tempo-trainer slice (4 methods) */
export interface PlaybackRehearsePort {
  setMixState(mix: MixState): void;
  setStagePosition(partId: string, pos: StagePosition): void;
  setLoopBracket(loop: LoopBracket | null): void;
  setTempoTrainer(config: TempoTrainerConfig): void;
}

/** 10. Cumulative chord-stack audition slice (1 method) */
export interface PlaybackAuditionPort {
  auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void;
}

/** Persistent custom timbre preset storage port (type alias preserves 15 export interfaces in ports.ts) */
export type TimbreStoragePort = {
  loadCustomTimbres(): readonly CustomTimbrePreset[];
  saveCustomTimbres(presets: readonly CustomTimbrePreset[]): void;
};

/** Ensemble rule-pack catalog & switching port (type alias preserves 15 export interfaces in ports.ts) */
export type RulePackPort = {
  listRulePacks(): readonly RulePackSummary[];
  setRulePack(req: SetRulePackRequest): SetRulePackResult;
};

/** Stateless agent validation, proposed playback compilation & optional BYOK compose port (type alias preserves 15 export interfaces in ports.ts) */
export type AgentBridgePort = {
  validateReply(req: AgentBridgeValidateRequest): AgentValidationResult;
  compileProposedPlayback(
    proposedScore: ScoreDTO,
    options?: { readonly humanize?: boolean },
  ): AgentCompilePlaybackResult;
  composeWithByok?(req: AgentByokComposeRequest): Promise<ByokComposeResult>;
};

/** Provider-agnostic read-only bar-level review & crop overlay store port (type alias preserves 15 export interfaces in ports.ts) */
export type BarReviewOverlayPort = {
  getReviews(): BarReviewMap;
  setReviews(items: readonly BarReviewItem[]): BarReviewMap;
  clear(): void;
  subscribe(listener: (reviews: BarReviewMap) => void): () => void;
};

/** Provider-neutral BYOK studio audio-to-audio render port (type alias preserves 15 export interfaces in ports.ts) */
export type StudioRenderPort = {
  renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>;
};

/** 11. Playback observer subscription slice (4 methods) */
export interface PlaybackObserverPort {
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onRateChange(cb: (rateBps: number) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
}

/** 12. Sheet & unified-viewBox SVG overlay adapter contract (4 methods) */
export interface SheetOverlayViewPort {
  mountPages(rendered: RenderedScore): void;
  renderOverlays(models: readonly PageOverlayModel[]): void;
  updatePlayhead(geometry: PlayheadGeometry | null): void;
  setSpotlightStaff(staffN: number | null): void;
}

/** 13. Viewport scroll coordination slice (1 method) */
export interface ViewportScrollPort {
  scrollToPoint(pageIndex: number, viewBoxY: number): void;
}

/** 14. Local file I/O, clipboard & dirty unload guard contract (4 methods) */
export interface BrowserFilePort {
  downloadTextFile(filename: string, content: string | Uint8Array, mimeType: string): void;
  pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>;
  copyToClipboard(text: string): Promise<boolean>;
  setDirtyUnloadGuard(isDirty: boolean): void;
}

/** 15. Focus isolation, confirmation & hash control contract (4 methods) */
export interface UiInteractionPort {
  focusCanvas(): void;
  isEditingTextInput(target: EventTarget | null): boolean;
  confirmDiscardUnsaved(): boolean;
  clearLocationHash(): void;
}
