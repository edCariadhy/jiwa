import {
  AGENT_MAX_COMMANDS,
  AGENT_MAX_MCP_BYTES,
  AgentErrorVO,
  type AgentPromptPacket,
  type AgentProposal,
  type AgentValidationError,
  type Command,
  type LintDiagnostic,
  type RulePackSummary,
  type ScoreDTO,
} from "../../contracts";
import type { AgentModalTab, EditorAction, EditorPosture, EditorSnapshot, FullScoreRollbackState } from "./actions";
import type { EditorEffect } from "./effects";
import { GhostDiffPolicy } from "./ghostDiffPolicy";
import { BaseSpec } from "./specifications";

export type AgentBridgeAction = Extract<
  EditorAction,
  | { type: "OpenAgentBridge" }
  | { type: "CloseAgentBridge" }
  | { type: "UpdateAgentInstruction" }
  | { type: "UpdateAgentReplyDraft" }
  | { type: "CopyAgentPromptRequested" }
  | { type: "SubmitAgentReply" }
  | { type: "RequestByokCompose" }
  | { type: "ByokComposeSucceeded" }
  | { type: "ByokComposeFailed" }
  | { type: "AgentValidationSucceeded" }
  | { type: "AgentValidationFailed" }
>;

export interface AgentBridgeTransition {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

export type ParseReplyResult =
  | { readonly ok: true; readonly proposal: AgentProposal }
  | { readonly ok: false; readonly error: AgentValidationError };

export interface CanOpenAgentBridgeContext {
  readonly posture: EditorPosture;
  readonly readOnlyHashLock: boolean;
  readonly score: ScoreDTO | null;
  readonly initialTab?: AgentModalTab;
}

const UTF8_ENCODER = new TextEncoder();
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export class CanOpenAgentBridgeSpec extends BaseSpec<CanOpenAgentBridgeContext> {
  public isSatisfiedBy(ctx: CanOpenAgentBridgeContext): boolean {
    if (ctx.posture !== "arrange" || ctx.readOnlyHashLock) return false;
    if (ctx.initialTab === "mcp") return true;
    return ctx.score !== null;
  }
}

export class IsValidByokEndpointSpec extends BaseSpec<string> {
  public isSatisfiedBy(rawUrl: string): boolean {
    const trimmed = rawUrl.trim();
    if (trimmed.length === 0) return false;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:") return true;
      return parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
    } catch {
      return false;
    }
  }
}

const CAN_OPEN_SPEC = new CanOpenAgentBridgeSpec();
const VALID_ENDPOINT_SPEC = new IsValidByokEndpointSpec();

/** Immutable Value Object encapsulating single-step full-score Undo/Redo rollback phases. */
export class FullScoreRollbackVO {
  private readonly inner: FullScoreRollbackState;

  private constructor(inner: FullScoreRollbackState) {
    this.inner = Object.freeze({ ...inner });
    Object.freeze(this);
  }

  public static from(state: FullScoreRollbackState): FullScoreRollbackVO {
    return new FullScoreRollbackVO(state);
  }

  public static createApplied(beforeJson: string, afterJson: string): FullScoreRollbackVO {
    return new FullScoreRollbackVO({ beforeJson, afterJson, phase: "applied" });
  }

  public canUndo(): boolean {
    return this.inner.phase === "applied";
  }

  public canRedo(): boolean {
    return this.inner.phase === "undone";
  }

  public markUndone(): FullScoreRollbackState {
    return Object.freeze({ beforeJson: this.inner.beforeJson, afterJson: this.inner.afterJson, phase: "undone" });
  }

  public markApplied(): FullScoreRollbackState {
    return Object.freeze({ beforeJson: this.inner.beforeJson, afterJson: this.inner.afterJson, phase: "applied" });
  }

  public toState(): FullScoreRollbackState {
    return this.inner;
  }
}

/** Pure deterministic prompt packet builder aligned with llms.txt and ai.json. */
export class AgentPromptPacketBuilder {
  public static build(
    score: ScoreDTO,
    instruction: string,
    activeRulePack: RulePackSummary,
    diagnostics: readonly LintDiagnostic[],
  ): AgentPromptPacket {
    const compactScore = JSON.stringify(score);
    const diagLines = diagnostics.length === 0
      ? "(none)"
      : diagnostics.map((d) => `- [${d.severity}] ${d.code} (${d.measureId}): ${d.message}`).join("\n");
    const sections = [
      "=== INSTRUCTION ===",
      instruction.trim() || "(no instruction provided)",
      "",
      "=== CURRENT SCORE PAYLOAD (.jiwa.json v2.0) ===",
      compactScore,
      "",
      `=== ACTIVE RULE PACK: ${activeRulePack.name} (${activeRulePack.id}) ===`,
      diagLines,
      "",
      "=== REPLY CONTRACT ===",
      "Reply with raw JSON or a single fenced JSON block containing either:",
      `1. A command array [ ... ] or { "commands": [ ... ] } with 1..${AGENT_MAX_COMMANDS} typed Command objects (e.g. PutEvent, TransposeEvent, SetTempo, SetKeySignature, SetTimeSignature, AppendMeasure, DeleteEvent).`,
      '2. A full score JSON object with schemaVersion "2.0", measureMap array, and parts array.',
      'Use exact rational durations { "num": int, "den": int } with den > 0. Every reply is validated statelessly before preview.',
    ];
    const text = sections.join("\n");
    return {
      text,
      instruction,
      rulePackId: activeRulePack.id,
      diagnosticCount: diagnostics.length,
      byteLength: UTF8_ENCODER.encode(text).byteLength,
    };
  }
}

function parseErr(code: string, message: string): ParseReplyResult {
  return { ok: false, error: AgentErrorVO.create("parse", code, message).toDTO() };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateCommandList(list: readonly unknown[]): ParseReplyResult {
  if (list.length === 0) {
    return parseErr("ErrEmptyCommands", "Command array must contain at least 1 command (min 1).");
  }
  if (list.length > AGENT_MAX_COMMANDS) {
    return parseErr("ErrTooManyCommands", `Command array exceeds maximum of ${AGENT_MAX_COMMANDS} commands (got ${list.length}).`);
  }
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!isPlainObject(item) || typeof item.type !== "string" || item.type.trim().length === 0) {
      return parseErr("ErrInvalidCommandEntry", `Command at index ${i} must be an object with a non-empty string "type".`);
    }
  }
  return { ok: true, proposal: { kind: "commands", commands: list as readonly Command[] } };
}

function extractFenceCandidate(trimmed: string): { readonly ok: true; readonly jsonText: string } | { readonly ok: false; readonly error: AgentValidationError } {
  const positions: number[] = [];
  let cursor = 0;
  while (cursor < trimmed.length) {
    const idx = trimmed.indexOf("```", cursor);
    if (idx === -1) break;
    positions.push(idx);
    if (positions.length > 2) {
      return { ok: false, error: AgentErrorVO.create("parse", "ErrMultipleFences", "Expected at most one fenced JSON block.").toDTO() };
    }
    cursor = idx + 3;
  }
  if (positions.length === 0) return { ok: true, jsonText: trimmed };
  if (positions.length === 1) {
    return { ok: false, error: AgentErrorVO.create("parse", "ErrUnclosedFence", "Unclosed triple-backtick code fence.").toDTO() };
  }
  const openEnd = positions[0]! + 3;
  const closeStart = positions[1]!;
  const nlIdx = trimmed.indexOf("\n", openEnd);
  if (nlIdx === -1 || nlIdx >= closeStart) {
    return { ok: false, error: AgentErrorVO.create("parse", "ErrInvalidFence", "Fenced block must contain a newline before the closing fence.").toDTO() };
  }
  return { ok: true, jsonText: trimmed.slice(nlIdx + 1, closeStart).trim() };
}

/** Fail-closed linear O(n) parser turning untrusted reply text into typed AgentProposal unions. */
export class AgentReplyParser {
  public static parse(rawText: string): ParseReplyResult {
    const trimmed = rawText.trim();
    if (trimmed.length === 0) return parseErr("ErrEmptyReply", "Reply text is empty.");

    const extracted = extractFenceCandidate(trimmed);
    if (!extracted.ok) return extracted;

    const jsonText = extracted.jsonText;
    if (jsonText.length === 0) return parseErr("ErrEmptyReply", "Fenced JSON block is empty.");
    const byteLength = UTF8_ENCODER.encode(jsonText).byteLength;
    if (byteLength > AGENT_MAX_MCP_BYTES) {
      return parseErr("ErrPayloadTooLarge", `Reply payload (${byteLength} bytes) exceeds 32 MiB limit.`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invalid JSON syntax";
      return parseErr("ErrInvalidJson", `Malformed JSON reply: ${msg}`);
    }

    if (Array.isArray(parsed)) return validateCommandList(parsed);
    if (!isPlainObject(parsed)) {
      return parseErr("ErrUnsupportedProposalShape", "Reply JSON must be a command array, { commands: [...] }, or a full score object.");
    }
    if (Array.isArray(parsed.commands) && parsed.schemaVersion === undefined) {
      return validateCommandList(parsed.commands);
    }
    if (
      (parsed.schemaVersion === "1.0" || parsed.schemaVersion === "2.0") &&
      Array.isArray(parsed.measureMap) &&
      Array.isArray(parsed.parts)
    ) {
      return { ok: true, proposal: { kind: "full-score", scoreJson: JSON.stringify(parsed), score: parsed as unknown as ScoreDTO } };
    }
    return parseErr("ErrUnsupportedProposalShape", "Unsupported JSON object shape; expected commands array or v1.0/v2.0 score payload.");
  }
}

function buildValidateEffect(snap: EditorSnapshot, proposal: AgentProposal): EditorEffect {
  const isCustom = !snap.activeRulePack.builtIn;
  return {
    type: "ValidateAgentReply",
    proposal,
    currentScore: snap.score!,
    activeRulePack: snap.activeRulePack,
    ...(isCustom && snap.rulePackCustomDraft.trim().length > 0 ? { customRulePackJson: snap.rulePackCustomDraft } : {}),
  };
}

/** Pure domain policy owning BYO-Agent modal state, fail-closed parsing, BYOK gating, and Rehearse airgap. */
export class AgentBridgePolicy {
  public static initialSnapshotFields(): Pick<
    EditorSnapshot,
    | "agentModalOpen"
    | "agentModalTab"
    | "agentInstruction"
    | "agentReplyDraft"
    | "agentPromptPreview"
    | "agentValidationError"
    | "agentBusy"
    | "ghostDiff"
    | "ghostFullScoreRollback"
    | "barReviews"
    | "activeBarReviewMeasureId"
  > {
    return {
      agentModalOpen: false,
      agentModalTab: "byok",
      agentInstruction: "",
      agentReplyDraft: "",
      agentPromptPreview: "",
      agentValidationError: null,
      agentBusy: false,
      ghostDiff: null,
      ghostFullScoreRollback: null,
      barReviews: {},
      activeBarReviewMeasureId: null,
    };
  }

  public static formatCopyableError(err: AgentValidationError): string {
    return err.copyableText || `[${err.stage}:${err.code}] ${err.message}`;
  }

  public static validateByokEndpointUrl(rawUrl: string): AgentValidationError | null {
    if (VALID_ENDPOINT_SPEC.isSatisfiedBy(rawUrl)) return null;
    return AgentErrorVO.create(
      "parse",
      "ErrInvalidByokEndpoint",
      "Endpoint URL must use https:// or loopback http:// (localhost, 127.0.0.1, [::1]).",
    ).toDTO();
  }

  public static applyRehearseAirgap(snap: EditorSnapshot): AgentBridgeTransition {
    const needsTeardown = snap.ghostDiff !== null || snap.agentModalOpen || snap.activeBarReviewMeasureId !== null;
    const state: EditorSnapshot = {
      ...snap,
      agentModalOpen: false,
      agentModalTab: "byok",
      agentBusy: false,
      focusScope: "Canvas",
      ghostDiff: null,
      activeBarReviewMeasureId: null,
    };
    const effects: EditorEffect[] = needsTeardown ? [{ type: "TeardownGhostDiffAudio" }] : [];
    return { state, effects };
  }

  public static applyAction(action: AgentBridgeAction, snap: EditorSnapshot): AgentBridgeTransition {
    switch (action.type) {
      case "OpenAgentBridge": {
        const initialTab: AgentModalTab = action.initialTab ?? "byok";
        if (!CAN_OPEN_SPEC.isSatisfiedBy({ posture: snap.posture, readOnlyHashLock: snap.rehearsal.readOnlyHashLock, score: snap.score, initialTab: action.initialTab })) {
          return { state: snap, effects: [{ type: "AnnouncePolite", message: "Agent bridge is only available in Arrange mode." }] };
        }
        return {
          state: { ...snap, agentModalOpen: true, agentModalTab: initialTab, focusScope: "AgentModal", activePopover: "none", timbrePanelOpen: false, agentValidationError: null },
          effects: [{ type: "FocusScopeElement", scope: "AgentModal" }],
        };
      }
      case "CloseAgentBridge":
        return {
          state: { ...snap, agentModalOpen: false, agentBusy: false, focusScope: "Canvas" },
          effects: [{ type: "FocusCanvas" }],
        };
      case "UpdateAgentInstruction":
        return { state: { ...snap, agentInstruction: action.instruction }, effects: [] };
      case "UpdateAgentReplyDraft":
        return { state: { ...snap, agentReplyDraft: action.draft, agentValidationError: null }, effects: [] };
      case "CopyAgentPromptRequested": {
        if (!snap.score) return { state: snap, effects: [] };
        const packet = AgentPromptPacketBuilder.build(snap.score, snap.agentInstruction, snap.activeRulePack, snap.diagnostics);
        return {
          state: { ...snap, agentPromptPreview: packet.text },
          effects: [{ type: "CopyAgentPrompt", packet }],
        };
      }
      case "SubmitAgentReply": {
        if (!snap.score) return { state: snap, effects: [] };
        const draft = action.rawText ?? snap.agentReplyDraft;
        const parsed = AgentReplyParser.parse(draft);
        if (!parsed.ok) {
          return {
            state: { ...snap, agentReplyDraft: draft, agentBusy: false, agentValidationError: parsed.error },
            effects: [{ type: "AnnounceAssertive", message: parsed.error.message }],
          };
        }
        return {
          state: { ...snap, agentReplyDraft: draft, agentBusy: true, agentValidationError: null },
          effects: [buildValidateEffect(snap, parsed.proposal)],
        };
      }
      case "RequestByokCompose": {
        if (!snap.score) return { state: snap, effects: [] };
        const urlErr = AgentBridgePolicy.validateByokEndpointUrl(action.config.endpointUrl);
        if (urlErr) {
          return {
            state: { ...snap, agentBusy: false, agentValidationError: urlErr },
            effects: [{ type: "AnnounceAssertive", message: urlErr.message }],
          };
        }
        const packet = AgentPromptPacketBuilder.build(snap.score, snap.agentInstruction, snap.activeRulePack, snap.diagnostics);
        return {
          state: { ...snap, agentBusy: true, agentValidationError: null, agentPromptPreview: packet.text },
          effects: [{ type: "ComposeWithByok", promptText: packet.text, config: action.config }],
        };
      }
      case "ByokComposeSucceeded": {
        if (!snap.score) return { state: { ...snap, agentBusy: false, agentReplyDraft: action.replyText }, effects: [] };
        const parsed = AgentReplyParser.parse(action.replyText);
        if (!parsed.ok) {
          return {
            state: { ...snap, agentReplyDraft: action.replyText, agentBusy: false, agentValidationError: parsed.error },
            effects: [{ type: "AnnounceAssertive", message: parsed.error.message }],
          };
        }
        return {
          state: { ...snap, agentReplyDraft: action.replyText, agentBusy: true, agentValidationError: null },
          effects: [buildValidateEffect(snap, parsed.proposal)],
        };
      }
      case "ByokComposeFailed":
      case "AgentValidationFailed":
        return {
          state: { ...snap, agentBusy: false, agentModalOpen: true, agentValidationError: action.error },
          effects: [{ type: "AnnounceAssertive", message: action.error.message }],
        };
      case "AgentValidationSucceeded": {
        if (!snap.score) return { state: { ...snap, agentBusy: false }, effects: [] };
        const diff = GhostDiffPolicy.computeDiff(
          snap.score, action.result.proposedScore, action.result.proposal, action.result.diagnostics, snap.history.canUndo,
        );
        const effects: EditorEffect[] = snap.ghostDiff ? [{ type: "TeardownGhostDiffAudio" }] : [];
        effects.push({ type: "RenderOverlay" }, { type: "FocusCanvas" });
        return {
          state: { ...snap, agentModalOpen: false, agentBusy: false, focusScope: "Canvas", agentValidationError: null, ghostDiff: diff },
          effects,
        };
      }
    }
  }
}
