import type { DomainError, HistoryMeta, LintDiagnostic, ScoreDTO, ScoreDelta } from "../contracts";

export type WasmMethod =
  | "newSession"
  | "newPreset"
  | "dispatch"
  | "parseDslAndApply"
  | "undo"
  | "redo"
  | "lint"
  | "listRulePacks"
  | "setRulePack"
  | "compilePlayback"
  | "exportJson"
  | "loadJson"
  | "importMusicXml"
  | "exportMusicXml"
  | "encodeRehearsalLink"
  | "decodeRehearsalLink"
  | "markClean"
  | "dispose";

export type WasmCallArg = string | Uint8Array;

export interface WasmRuntimeConfig {
  readonly wasmUrl?: string;
  readonly wasmExecUrl?: string;
}

export interface WasmCommandBridge {
  call(method: WasmMethod, arg?: WasmCallArg): string;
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
  readonly diagnostics?: readonly LintDiagnostic[];
  readonly error?: DomainError;
}
