import {
  AgentErrorVO,
  type AgentBridgeValidateRequest,
  type AgentByokComposeRequest,
  type AgentCompilePlaybackResult,
  type AgentValidationError,
  type AgentValidationResult,
  type ByokComposeResult,
  type McpScoreBridgePort,
  type McpToolResult,
  type ScoreDTO,
} from "../../contracts";
import type { AgentBridgePort } from "../domain/ports";
import { ByokComposeAdapter } from "./byokComposeAdapter";

function mapMcpError(res: Extract<McpToolResult<unknown>, { readonly ok: false }>): AgentValidationError {
  if (res.kind === "protocol") {
    return AgentErrorVO.fromProtocolError(res.code, res.message).toDTO();
  }
  return AgentErrorVO.fromDomainError(res.error).toDTO();
}

function buildLintOptions(
  req: AgentBridgeValidateRequest,
): { readonly pack?: string; readonly customJson?: string } {
  if (!req.activeRulePack.builtIn && req.customRulePackJson && req.customRulePackJson.trim().length > 0) {
    return { customJson: req.customRulePackJson };
  }
  return { pack: req.activeRulePack.id };
}

/**
 * Stateless browser adapter implementing domain-owned AgentBridgePort strictly over
 * structural McpScoreBridgePort from ../../contracts (zero direct WASM client imports).
 */
export class BrowserAgentBridgeAdapter implements AgentBridgePort {
  private readonly mcp: McpScoreBridgePort;
  private readonly byok: ByokComposeAdapter;

  public constructor(mcp: McpScoreBridgePort, byok?: ByokComposeAdapter) {
    this.mcp = mcp;
    this.byok = byok ?? new ByokComposeAdapter();
  }

  public validateReply(req: AgentBridgeValidateRequest): AgentValidationResult {
    if (req.proposal.kind === "commands") {
      const useCustomLint =
        !req.activeRulePack.builtIn &&
        typeof req.customRulePackJson === "string" &&
        req.customRulePackJson.trim().length > 0;
      const packArg = useCustomLint ? "none" : req.activeRulePack.id;
      const dispatched = this.mcp.dispatchCommands(req.currentScore, req.proposal.commands, packArg);
      if (!dispatched.ok) {
        return { ok: false, error: mapMcpError(dispatched) };
      }

      let diagnostics = dispatched.data.diagnostics;
      if (useCustomLint) {
        const linted = this.mcp.lintScore(dispatched.data.score, { customJson: req.customRulePackJson });
        if (!linted.ok) {
          return { ok: false, error: mapMcpError(linted) };
        }
        diagnostics = linted.data.diagnostics;
      }

      return {
        ok: true,
        proposal: req.proposal,
        proposedScore: dispatched.data.score,
        diagnostics,
        affectedMeasureIds: dispatched.data.affectedMeasureIds,
        createdEventIds: dispatched.data.createdEventIds,
        changed: dispatched.data.changed,
      };
    }

    const validated = this.mcp.validateScore(req.proposal.score);
    if (!validated.ok) {
      return { ok: false, error: mapMcpError(validated) };
    }

    const linted = this.mcp.lintScore(req.proposal.score, buildLintOptions(req));
    if (!linted.ok) {
      return { ok: false, error: mapMcpError(linted) };
    }

    return {
      ok: true,
      proposal: req.proposal,
      proposedScore: req.proposal.score,
      diagnostics: linted.data.diagnostics,
      affectedMeasureIds: req.proposal.score.measureMap.map((m) => m.measureId),
      createdEventIds: [],
      changed: true,
    };
  }

  public compileProposedPlayback(
    proposedScore: ScoreDTO,
    options?: { readonly humanize?: boolean },
  ): AgentCompilePlaybackResult {
    const compiled = this.mcp.compilePlayback(proposedScore, { humanize: options?.humanize });
    if (!compiled.ok) {
      return { ok: false, error: mapMcpError(compiled) };
    }
    return { ok: true, plan: compiled.data };
  }

  public composeWithByok(req: AgentByokComposeRequest): Promise<ByokComposeResult> {
    return this.byok.compose(req);
  }
}
