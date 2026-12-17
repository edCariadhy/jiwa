import type { DomainError, HistoryMeta, ScoreDTO, ScoreDelta } from "../contracts";

export type WasmMethod =
  | "newSession"
  | "dispatch"
  | "undo"
  | "redo"
  | "compilePlayback"
  | "exportJson"
  | "loadJson"
  | "markClean"
  | "dispose";

export interface WasmRuntimeConfig {
  readonly wasmUrl?: string;
  readonly wasmExecUrl?: string;
}

export interface WasmCommandBridge {
  call(method: WasmMethod, arg?: string): string;
  isReady(): boolean;
  release(): void;
}

export interface WasmRuntimeLoader {
  load(): Promise<WasmCommandBridge>;
  dispose(): void;
}

export interface DeltaScoreCache {
  current(): ScoreDTO;
  applyDelta(delta: ScoreDelta): ScoreDTO;
  replace(score: ScoreDTO): ScoreDTO;
}

export interface WasmSessionInitResponse {
  readonly ok: boolean;
  readonly score?: ScoreDTO;
  readonly history?: HistoryMeta;
  readonly error?: DomainError;
}
