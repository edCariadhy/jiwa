import type { Command } from "./commands";
import type { DomainError } from "./errors";
import type {
  DslStripRequest,
  DslSyntaxError,
  MusicXMLWarning,
  RehearsalLinkDecodeResult,
  RehearsalLinkEncodeResult,
  RehearsalLinkParams,
} from "./interop";
import type {
  LintDiagnostic,
  RulePackSummary,
  SetRulePackRequest,
  SetRulePackResult,
} from "./lint";
import type { PlaybackPlan } from "./playback";
import type {
  DirectorNoteDTO,
  EnsemblePreset,
  MeasureDTO,
  MeasureMetaDTO,
  ScoreDTO,
  SpanDTO,
} from "./score";

export interface StaffMeasurePatch {
  readonly partId: string;
  readonly staffId: string;
  readonly measure: MeasureDTO;
}

export interface MeasurePatch {
  readonly measureId: string;
  readonly meta: MeasureMetaDTO;
  readonly staffMeasures: readonly StaffMeasurePatch[];
}

export interface ScoreDelta {
  readonly nextId: number;
  readonly metadata?: { readonly title: string; readonly composer: string };
  readonly measureOrderChanged: boolean;
  readonly measureIds?: readonly string[];
  readonly updatedMeasures: readonly MeasurePatch[];
  readonly spansChanged: boolean;
  readonly spans?: readonly SpanDTO[];
  readonly directorNotesChanged?: boolean;
  readonly directorNotes?: readonly DirectorNoteDTO[];
}

export interface HistoryMeta {
  readonly revision: number;
  readonly cleanRevision: number;
  readonly isDirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export type DispatchResult =
  | {
      readonly ok: true;
      readonly history: HistoryMeta;
      readonly affectedMeasureIds: readonly string[];
      readonly createdEventId?: string;
      readonly delta?: ScoreDelta;
      readonly fullScore?: ScoreDTO;
      readonly diagnostics: readonly LintDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly error: DomainError;
      readonly dslError?: DslSyntaxError;
      readonly history: HistoryMeta;
    };

export interface ScoreCorePort {
  init(): Promise<void>;
  newPreset(preset: EnsemblePreset): DispatchResult;
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  dispatch(cmd: Command): DispatchResult;
  parseDslAndApply(req: DslStripRequest): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
  lint(): readonly LintDiagnostic[];
  listRulePacks(): readonly RulePackSummary[];
  setRulePack(req: SetRulePackRequest): SetRulePackResult;
  compilePlayback(options?: { readonly humanize?: boolean }): PlaybackPlan;
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  importMusicXml(
    rawXml: string | Uint8Array,
  ): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };
  exportMusicXml(): string;
  encodeRehearsalLink(params: RehearsalLinkParams): RehearsalLinkEncodeResult;
  decodeRehearsalLink(hash: string): RehearsalLinkDecodeResult & {
    readonly history?: HistoryMeta;
    readonly diagnostics?: readonly LintDiagnostic[];
  };
  markClean(): HistoryMeta;
  dispose(): void;
}
