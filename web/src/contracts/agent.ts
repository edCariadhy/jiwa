import type { Command } from "./commands";
import type { DomainError } from "./errors";
import type { LintDiagnostic, RulePackSummary } from "./lint";
import type { PlaybackPlan } from "./playback";
import type { KeySignature, Pitch, ScoreDTO, TimeSignature } from "./score";

export const AGENT_MAX_COMMANDS = 1024;
export const AGENT_MAX_MCP_BYTES = 32 * 1024 * 1024;

export const BYOK_PROTOCOLS = ["openai-compatible", "gemini", "anthropic"] as const;
export const BYOK_STORAGE_MODES = ["memory", "session", "local"] as const;
export const BAR_REVIEW_SEVERITIES = ["info", "warning", "error"] as const;

export type AgentProposal =
  | { readonly kind: "commands"; readonly commands: readonly Command[] }
  | { readonly kind: "full-score"; readonly scoreJson: string; readonly score: ScoreDTO };

export interface AgentPromptPacket {
  readonly text: string;
  readonly instruction: string;
  readonly rulePackId: string;
  readonly diagnosticCount: number;
  readonly byteLength: number;
}

export type AgentErrorStage = "parse" | "protocol" | "domain" | "bridge";

export interface AgentValidationError {
  readonly stage: AgentErrorStage;
  readonly code: string;
  readonly message: string;
  readonly copyableText: string;
}

export type AgentValidationResult =
  | {
      readonly ok: true;
      readonly proposal: AgentProposal;
      readonly proposedScore: ScoreDTO;
      readonly diagnostics: readonly LintDiagnostic[];
      readonly affectedMeasureIds: readonly string[];
      readonly createdEventIds: readonly string[];
      readonly changed: boolean;
    }
  | { readonly ok: false; readonly error: AgentValidationError };

export type GhostDiffStatus = "added" | "modified" | "removed";
export type AuditionTrack = "original" | "proposed";

export interface GhostDiffEventChange {
  readonly key: string;
  readonly status: GhostDiffStatus;
  readonly partId: string;
  readonly staffId: string;
  readonly measureId: string;
  readonly voiceSlot: number;
  readonly offsetNum: number;
  readonly offsetDen: number;
  readonly graceOrdinal: number;
  readonly originalEventId?: string;
  readonly proposedEventId?: string;
  readonly pitches: readonly Pitch[];
}

export interface GhostDiffSummary {
  readonly addedCount: number;
  readonly modifiedCount: number;
  readonly removedCount: number;
  readonly appendedMeasureCount: number;
  readonly removedMeasureIds: readonly string[];
  readonly addedPartNames: readonly string[];
  readonly tempoChange: { readonly fromBpm: number; readonly toBpm: number } | null;
  readonly metadataChanged: boolean;
}

export interface GhostDiffModel {
  readonly proposal: AgentProposal;
  readonly originalScore: ScoreDTO;
  readonly proposedScore: ScoreDTO;
  readonly proposedDiagnostics: readonly LintDiagnostic[];
  readonly changes: readonly GhostDiffEventChange[];
  readonly summary: GhostDiffSummary;
  readonly auditionTrack: AuditionTrack;
  readonly replacesUndoHistoryHint: boolean;
}

export type ByokProtocol = (typeof BYOK_PROTOCOLS)[number];
export type ByokStorageMode = (typeof BYOK_STORAGE_MODES)[number];

export interface ByokProviderConfig {
  readonly protocol: ByokProtocol;
  readonly endpointUrl: string;
  readonly model: string;
  readonly apiKey: string;
  readonly storageMode: ByokStorageMode;
}

export interface ByokRedactedSummary {
  readonly protocol: ByokProtocol;
  readonly endpointHost: string;
  readonly model: string;
  readonly storageMode: ByokStorageMode;
  readonly hasApiKey: boolean;
}

export type ByokComposeResult =
  | { readonly ok: true; readonly replyText: string }
  | { readonly ok: false; readonly error: AgentValidationError };

export type BarReviewSeverity = (typeof BAR_REVIEW_SEVERITIES)[number];

export interface BarReviewItem {
  readonly measureId: string;
  readonly severity: BarReviewSeverity;
  readonly message: string;
  readonly cropImageUrl?: string;
  readonly sourceLabel?: string;
}

export type BarReviewMap = Readonly<Record<string, readonly BarReviewItem[]>>;

export interface AgentBridgeValidateRequest {
  readonly currentScore: ScoreDTO;
  readonly proposal: AgentProposal;
  readonly activeRulePack: RulePackSummary;
  readonly customRulePackJson?: string;
}

export type AgentCompilePlaybackResult =
  | { readonly ok: true; readonly plan: PlaybackPlan }
  | { readonly ok: false; readonly error: AgentValidationError };

export interface AgentByokComposeRequest {
  readonly promptText: string;
  readonly config: ByokProviderConfig;
  readonly signal?: AbortSignal;
}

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

export interface McpLintScoreData {
  readonly packId: string;
  readonly packName: string;
  readonly builtIn: boolean;
  readonly diagnosticCount: number;
  readonly diagnostics: readonly LintDiagnostic[];
}

export interface McpDispatchCommandsData {
  readonly score: ScoreDTO;
  readonly changed: boolean;
  readonly appliedCount: number;
  readonly affectedMeasureIds: readonly string[];
  readonly createdEventIds: readonly string[];
  readonly diagnostics: readonly LintDiagnostic[];
}

export type McpProtocolError = {
  readonly ok: false;
  readonly kind: "protocol";
  readonly code: number;
  readonly message: string;
};

export type McpDomainToolError = {
  readonly ok: false;
  readonly kind: "domain";
  readonly error: DomainError;
  readonly rawText: string;
};

export type McpToolResult<T> =
  | { readonly ok: true; readonly data: T }
  | McpProtocolError
  | McpDomainToolError;

export interface McpScoreBridgePort {
  validateScore(score: ScoreDTO): McpToolResult<McpValidateScoreData>;
  dispatchCommands(
    score: ScoreDTO,
    commands: readonly Command[],
    pack?: string,
  ): McpToolResult<McpDispatchCommandsData>;
  lintScore(
    score: ScoreDTO,
    opts?: { readonly pack?: string; readonly customJson?: string },
  ): McpToolResult<McpLintScoreData>;
  compilePlayback(
    score: ScoreDTO,
    opts?: { readonly humanize?: boolean; readonly revision?: number },
  ): McpToolResult<PlaybackPlan>;
}

export interface ContractSpecification<T> {
  isSatisfiedBy(candidate: T): boolean;
}

function safeParseHost(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed === "") {
    return "";
  }
  try {
    return new URL(trimmed).host;
  } catch {
    return "";
  }
}

export class AgentErrorVO {
  readonly stage: AgentErrorStage;
  readonly code: string;
  readonly message: string;
  readonly copyableText: string;

  private constructor(stage: AgentErrorStage, code: string, message: string) {
    const normalizedCode = code.trim() || "UNKNOWN_ERROR";
    const normalizedMessage = message.trim() || "Validation failed";
    this.stage = stage;
    this.code = normalizedCode;
    this.message = normalizedMessage;
    this.copyableText = `[${stage}:${normalizedCode}] ${normalizedMessage}`;
    Object.freeze(this);
  }

  static create(stage: AgentErrorStage, code: string, message: string): AgentErrorVO {
    return new AgentErrorVO(stage, code, message);
  }

  static fromDomainError(err: DomainError): AgentErrorVO {
    return new AgentErrorVO("domain", err.code, err.message);
  }

  static fromProtocolError(code: number, message: string): AgentErrorVO {
    const stage: AgentErrorStage = code === -32603 ? "bridge" : "protocol";
    return new AgentErrorVO(stage, String(code), message);
  }

  isRetryableByAssistant(): boolean {
    return this.stage === "parse" || this.stage === "domain";
  }

  toDTO(): AgentValidationError {
    return Object.freeze({
      stage: this.stage,
      code: this.code,
      message: this.message,
      copyableText: this.copyableText,
    });
  }
}

export class AgentProposalBoundsVO {
  static readonly DEFAULT: AgentProposalBoundsVO = AgentProposalBoundsVO.of(
    AGENT_MAX_COMMANDS,
    AGENT_MAX_MCP_BYTES,
  );

  readonly maxCommands: number;
  readonly maxMcpBytes: number;

  private constructor(maxCommands: number, maxMcpBytes: number) {
    this.maxCommands = maxCommands;
    this.maxMcpBytes = maxMcpBytes;
    Object.freeze(this);
  }

  static of(maxCommands: number, maxMcpBytes: number): AgentProposalBoundsVO {
    if (!Number.isSafeInteger(maxCommands) || maxCommands <= 0) {
      throw new RangeError(`maxCommands must be a positive safe integer, got ${maxCommands}`);
    }
    if (!Number.isSafeInteger(maxMcpBytes) || maxMcpBytes <= 0) {
      throw new RangeError(`maxMcpBytes must be a positive safe integer, got ${maxMcpBytes}`);
    }
    return new AgentProposalBoundsVO(maxCommands, maxMcpBytes);
  }

  isCommandCountValid(count: number): boolean {
    return Number.isInteger(count) && count >= 1 && count <= this.maxCommands;
  }

  isByteLengthValid(byteLength: number): boolean {
    return Number.isInteger(byteLength) && byteLength >= 1 && byteLength <= this.maxMcpBytes;
  }

  validateCommandCount(count: number): AgentValidationError | null {
    if (this.isCommandCountValid(count)) {
      return null;
    }
    return AgentErrorVO.create(
      "parse",
      "INVALID_COMMAND_COUNT",
      `Command count ${count} must be an integer in [1..${this.maxCommands}]`,
    ).toDTO();
  }

  validateByteLength(byteLength: number): AgentValidationError | null {
    if (this.isByteLengthValid(byteLength)) {
      return null;
    }
    return AgentErrorVO.create(
      "protocol",
      "PAYLOAD_SIZE_OUT_OF_BOUNDS",
      `Payload byte length ${byteLength} must be an integer in [1..${this.maxMcpBytes}]`,
    ).toDTO();
  }
}

export class ByokConfigPolicyVO {
  readonly config: ByokProviderConfig;

  private constructor(config: ByokProviderConfig) {
    this.config = Object.freeze({ ...config });
    Object.freeze(this);
  }

  static empty(protocol: ByokProtocol = "openai-compatible"): ByokConfigPolicyVO {
    const normalizedProtocol = ByokConfigPolicyVO.isSupportedProtocol(protocol)
      ? protocol
      : "openai-compatible";
    return new ByokConfigPolicyVO({
      protocol: normalizedProtocol,
      endpointUrl: "",
      model: "",
      apiKey: "",
      storageMode: "memory",
    });
  }

  static fromConfig(config: ByokProviderConfig): ByokConfigPolicyVO {
    const protocol = ByokConfigPolicyVO.isSupportedProtocol(config.protocol)
      ? config.protocol
      : "openai-compatible";
    const storageMode = ByokConfigPolicyVO.isSupportedStorageMode(config.storageMode)
      ? config.storageMode
      : "memory";
    return new ByokConfigPolicyVO({
      protocol,
      endpointUrl: config.endpointUrl.trim(),
      model: config.model.trim(),
      apiKey: config.apiKey.trim(),
      storageMode,
    });
  }

  static isSupportedProtocol(value: unknown): value is ByokProtocol {
    return typeof value === "string" && (BYOK_PROTOCOLS as readonly string[]).includes(value);
  }

  static isSupportedStorageMode(value: unknown): value is ByokStorageMode {
    return typeof value === "string" && (BYOK_STORAGE_MODES as readonly string[]).includes(value);
  }

  usesVolatileMemoryOnly(): boolean {
    return this.config.storageMode === "memory";
  }

  isReadyToSend(): boolean {
    return (
      this.config.endpointUrl.length > 0 &&
      this.config.model.length > 0 &&
      this.config.apiKey.length > 0
    );
  }

  redactedSummary(): ByokRedactedSummary {
    return Object.freeze({
      protocol: this.config.protocol,
      endpointHost: safeParseHost(this.config.endpointUrl),
      model: this.config.model,
      storageMode: this.config.storageMode,
      hasApiKey: this.config.apiKey.length > 0,
    });
  }

  withClearedKey(): ByokConfigPolicyVO {
    return new ByokConfigPolicyVO({
      ...this.config,
      apiKey: "",
    });
  }
}

export class IsValidByokProtocolSpec implements ContractSpecification<unknown> {
  isSatisfiedBy(candidate: unknown): boolean {
    return ByokConfigPolicyVO.isSupportedProtocol(candidate);
  }
}

export class IsValidBarReviewSeveritySpec implements ContractSpecification<unknown> {
  isSatisfiedBy(candidate: unknown): boolean {
    return (
      typeof candidate === "string" &&
      (BAR_REVIEW_SEVERITIES as readonly string[]).includes(candidate)
    );
  }
}

export class IsWithinAgentBoundsSpec
  implements ContractSpecification<{ readonly commandCount?: number; readonly byteLength?: number }>
{
  private readonly bounds: AgentProposalBoundsVO;

  constructor(bounds: AgentProposalBoundsVO = AgentProposalBoundsVO.DEFAULT) {
    this.bounds = bounds;
  }

  isSatisfiedBy(candidate: { readonly commandCount?: number; readonly byteLength?: number }): boolean {
    if (
      candidate.commandCount !== undefined &&
      !this.bounds.isCommandCountValid(candidate.commandCount)
    ) {
      return false;
    }
    if (
      candidate.byteLength !== undefined &&
      !this.bounds.isByteLengthValid(candidate.byteLength)
    ) {
      return false;
    }
    return true;
  }
}
