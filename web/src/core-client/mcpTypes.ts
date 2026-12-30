import type {
  Command,
  DomainError,
  KeySignature,
  LintDiagnostic,
  PlaybackPlan,
  ScoreDTO,
  TimeSignature,
} from "../contracts";

export const MCP_MAX_MESSAGE_BYTES = 32 * 1024 * 1024; // 33,554,432 bytes (matches Go mcp.MaxMCPMessageBytes)

export const MCP_RPC_ERROR_CODES = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
} as const;

export type McpToolName =
  | "validate_score"
  | "dispatch_commands"
  | "lint_score"
  | "compile_playback";

export interface RawMcpTransport {
  handleMcpRequest(rawJson: string): string;
  isAvailable?(): boolean;
}

export interface WasmMcpClientOptions {
  readonly maxPayloadBytes?: number;
}

export interface McpProtocolError {
  readonly ok: false;
  readonly kind: "protocol";
  readonly code: number;
  readonly message: string;
}

export interface McpDomainError {
  readonly ok: false;
  readonly kind: "domain";
  readonly error: DomainError;
  readonly rawText: string;
}

export interface McpSuccess<T> {
  readonly ok: true;
  readonly data: T;
}

export type McpCallResult<T> = McpSuccess<T> | McpProtocolError | McpDomainError;

export interface McpPartSummary {
  readonly partId: string;
  readonly name: string;
  readonly shortName: string;
  readonly role: string;
  readonly staffCount: number;
}

export interface McpValidateScoreData {
  readonly valid: boolean;
  readonly schemaVersion: string;
  readonly title: string;
  readonly composer: string;
  readonly partCount: number;
  readonly measureCount: number;
  readonly tempoBpm: number;
  readonly timeSignature: TimeSignature;
  readonly keySignature: KeySignature;
  readonly parts: readonly McpPartSummary[];
}

export interface McpDispatchCommandsData {
  readonly score: ScoreDTO;
  readonly changed: boolean;
  readonly appliedCount: number;
  readonly affectedMeasureIds: readonly string[];
  readonly createdEventIds: readonly string[];
  readonly diagnostics: readonly LintDiagnostic[];
}

export interface McpLintScoreOptions {
  readonly pack?: string;
  readonly customJson?: string;
}

export interface McpLintScoreData {
  readonly packId: string;
  readonly packName: string;
  readonly builtIn: boolean;
  readonly diagnosticCount: number;
  readonly diagnostics: readonly LintDiagnostic[];
}

export interface McpCompilePlaybackOptions {
  readonly humanize?: boolean;
  readonly revision?: number;
}
