import type { Command } from "./commands";
import type { DomainError } from "./errors";
import type { PlaybackPlan } from "./playback";
import type { MeasureDTO, MeasureMetaDTO, ScoreDTO } from "./score";

export interface MeasurePatch {
  readonly measureId: string;
  readonly meta: MeasureMetaDTO;
  readonly measure: MeasureDTO;
}

export interface ScoreDelta {
  readonly nextId: number;
  readonly metadata?: { readonly title: string; readonly composer: string };
  readonly measureOrderChanged: boolean;
  readonly measureIds?: readonly string[];   // Present when measures added/deleted
  readonly updatedMeasures: readonly MeasurePatch[];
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
      readonly fullScore?: ScoreDTO; // Returned on load/structural reset
    }
  | {
      readonly ok: false;
      readonly error: DomainError;
      readonly history: HistoryMeta;
    };

export interface ScoreCorePort {
  init(): Promise<void>;
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  dispatch(cmd: Command): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
  compilePlayback(): PlaybackPlan;
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  markClean(): HistoryMeta;
  dispose(): void;
}
