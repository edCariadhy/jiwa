import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AGENT_MAX_COMMANDS,
  AGENT_MAX_MCP_BYTES,
  AgentErrorVO,
  AgentProposalBoundsVO,
  BAR_REVIEW_SEVERITIES,
  BYOK_PROTOCOLS,
  BYOK_STORAGE_MODES,
  ByokConfigPolicyVO,
  IsValidBarReviewSeveritySpec,
  IsValidByokProtocolSpec,
  IsWithinAgentBoundsSpec,
} from "../index";
import type {
  AgentValidationError,
  BarReviewItem,
  ContractSpecification,
  DomainError,
  McpScoreBridgePort,
  McpToolResult,
  McpValidateScoreData,
  ScoreDTO,
} from "../index";

function makeMinimalScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 1,
    metadata: { title: "Fixture", composer: "Tester" },
    measureMap: [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 100 },
      },
    ],
    parts: [],
    spans: [],
  };
}

describe("agent-contracts constants and AgentProposalBoundsVO", () => {
  it("matches shared MCP engine limits", () => {
    expect(AGENT_MAX_COMMANDS).toBe(1024);
    expect(AGENT_MAX_MCP_BYTES).toBe(32 * 1024 * 1024);
    expect(BYOK_PROTOCOLS).toEqual(["openai-compatible", "gemini", "anthropic"]);
    expect(BYOK_STORAGE_MODES).toEqual(["memory", "session", "local"]);
    expect(BAR_REVIEW_SEVERITIES).toEqual(["info", "warning", "error"]);
  });

  it("accepts inclusive command bounds and rejects out-of-range or non-integer counts", () => {
    const bounds = AgentProposalBoundsVO.DEFAULT;
    expect(bounds.isCommandCountValid(1)).toBe(true);
    expect(bounds.isCommandCountValid(1024)).toBe(true);
    expect(bounds.validateCommandCount(1)).toBeNull();
    expect(bounds.validateCommandCount(1024)).toBeNull();

    for (const invalid of [0, -1, 1025, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(bounds.isCommandCountValid(invalid)).toBe(false);
      const err = bounds.validateCommandCount(invalid);
      expect(err).not.toBeNull();
      expect(err?.stage).toBe("parse");
      expect(err?.copyableText).toContain("[parse:");
    }
  });

  it("accepts inclusive byte bounds and rejects out-of-range or non-integer sizes", () => {
    const bounds = AgentProposalBoundsVO.DEFAULT;
    expect(bounds.isByteLengthValid(1)).toBe(true);
    expect(bounds.isByteLengthValid(AGENT_MAX_MCP_BYTES)).toBe(true);
    expect(bounds.validateByteLength(1)).toBeNull();
    expect(bounds.validateByteLength(AGENT_MAX_MCP_BYTES)).toBeNull();

    for (const invalid of [
      0,
      -1,
      AGENT_MAX_MCP_BYTES + 1,
      2.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(bounds.isByteLengthValid(invalid)).toBe(false);
      const err = bounds.validateByteLength(invalid);
      expect(err).not.toBeNull();
      expect(err?.stage).toBe("protocol");
      expect(err?.copyableText).toContain("[protocol:");
    }
  });

  it("rejects invalid custom bounds in AgentProposalBoundsVO.of", () => {
    expect(() => AgentProposalBoundsVO.of(0, 100)).toThrow(RangeError);
    expect(() => AgentProposalBoundsVO.of(10, -5)).toThrow(RangeError);
    expect(() => AgentProposalBoundsVO.of(1.5, 100)).toThrow(RangeError);
    expect(() => AgentProposalBoundsVO.of(10, Number.POSITIVE_INFINITY)).toThrow(RangeError);

    const custom = AgentProposalBoundsVO.of(4, 256);
    expect(Object.isFrozen(custom)).toBe(true);
    expect(custom.isCommandCountValid(4)).toBe(true);
    expect(custom.isCommandCountValid(5)).toBe(false);
    expect(custom.isByteLengthValid(256)).toBe(true);
    expect(custom.isByteLengthValid(257)).toBe(false);
  });
});

describe("AgentErrorVO", () => {
  it("normalizes blank code and message with deterministic copyableText", () => {
    const err = AgentErrorVO.create("parse", "  ", "   ");
    expect(Object.isFrozen(err)).toBe(true);
    expect(err.stage).toBe("parse");
    expect(err.code.length).toBeGreaterThan(0);
    expect(err.message.length).toBeGreaterThan(0);
    expect(err.copyableText).toBe(`[parse:${err.code}] ${err.message}`);

    const dto: AgentValidationError = err.toDTO();
    expect(dto).toEqual({
      stage: err.stage,
      code: err.code,
      message: err.message,
      copyableText: err.copyableText,
    });
  });

  it("maps DomainError and JSON-RPC codes to retryability stages", () => {
    const domainErr: DomainError = {
      code: "ErrInvalidTempo",
      message: "tempo must be between 20 and 300 BPM",
    };
    const fromDomain = AgentErrorVO.fromDomainError(domainErr);
    expect(fromDomain.stage).toBe("domain");
    expect(fromDomain.code).toBe("ErrInvalidTempo");
    expect(fromDomain.copyableText).toBe(
      "[domain:ErrInvalidTempo] tempo must be between 20 and 300 BPM",
    );
    expect(fromDomain.isRetryableByAssistant()).toBe(true);

    const fromParse = AgentErrorVO.create("parse", "BAD_JSON", "Unexpected token");
    expect(fromParse.isRetryableByAssistant()).toBe(true);

    const fromBridge = AgentErrorVO.fromProtocolError(-32603, "Bridge unavailable");
    expect(fromBridge.stage).toBe("bridge");
    expect(fromBridge.code).toBe("-32603");
    expect(fromBridge.copyableText).toBe("[bridge:-32603] Bridge unavailable");
    expect(fromBridge.isRetryableByAssistant()).toBe(false);

    const fromProtocol = AgentErrorVO.fromProtocolError(-32602, "Invalid params");
    expect(fromProtocol.stage).toBe("protocol");
    expect(fromProtocol.code).toBe("-32602");
    expect(fromProtocol.copyableText).toBe("[protocol:-32602] Invalid params");
    expect(fromProtocol.isRetryableByAssistant()).toBe(false);
  });
});

describe("ByokConfigPolicyVO", () => {
  it("defaults to empty memory-only configuration", () => {
    const empty = ByokConfigPolicyVO.empty();
    expect(Object.isFrozen(empty)).toBe(true);
    expect(Object.isFrozen(empty.config)).toBe(true);
    expect(empty.config).toEqual({
      protocol: "openai-compatible",
      endpointUrl: "",
      model: "",
      apiKey: "",
      storageMode: "memory",
    });
    expect(empty.usesVolatileMemoryOnly()).toBe(true);
    expect(empty.isReadyToSend()).toBe(false);
    expect(empty.redactedSummary()).toEqual({
      protocol: "openai-compatible",
      endpointHost: "",
      model: "",
      storageMode: "memory",
      hasApiKey: false,
    });
  });

  it("normalizes unsupported protocol and storageMode fail-closed", () => {
    const normalized = ByokConfigPolicyVO.fromConfig({
      protocol: "unsupported-proto" as never,
      endpointUrl: "http://127.0.0.1:8080/v1",
      model: "local-model",
      apiKey: "dummy-token-value-1234",
      storageMode: "disk" as never,
    });
    expect(normalized.config.protocol).toBe("openai-compatible");
    expect(normalized.config.storageMode).toBe("memory");
    expect(normalized.usesVolatileMemoryOnly()).toBe(true);
    expect(normalized.isReadyToSend()).toBe(true);
  });

  it("redacts apiKey from summaries, handles malformed URLs safely, and clears key immutably", () => {
    const fakeSecret = "test-secret-opaque-987654321";
    const policy = ByokConfigPolicyVO.fromConfig({
      protocol: "anthropic",
      endpointUrl: "https://example.invalid:8443/v1/messages",
      model: "custom-model-v1",
      apiKey: fakeSecret,
      storageMode: "session",
    });
    expect(policy.usesVolatileMemoryOnly()).toBe(false);
    expect(policy.isReadyToSend()).toBe(true);

    const summary = policy.redactedSummary();
    expect(summary).toEqual({
      protocol: "anthropic",
      endpointHost: "example.invalid:8443",
      model: "custom-model-v1",
      storageMode: "session",
      hasApiKey: true,
    });
    expect(JSON.stringify(summary)).not.toContain(fakeSecret);

    const badUrlPolicy = ByokConfigPolicyVO.fromConfig({
      ...policy.config,
      endpointUrl: "not a valid url",
    });
    expect(badUrlPolicy.redactedSummary().endpointHost).toBe("");

    const cleared = policy.withClearedKey();
    expect(cleared).not.toBe(policy);
    expect(cleared.config.apiKey).toBe("");
    expect(cleared.config.endpointUrl).toBe(policy.config.endpointUrl);
    expect(cleared.config.model).toBe(policy.config.model);
    expect(cleared.config.protocol).toBe(policy.config.protocol);
    expect(cleared.config.storageMode).toBe(policy.config.storageMode);
    expect(cleared.isReadyToSend()).toBe(false);
    expect(cleared.redactedSummary().hasApiKey).toBe(false);
    expect(policy.config.apiKey).toBe(fakeSecret);
  });
});

describe("ContractSpecification predicates", () => {
  it("validates BYOK protocols, bar review severities, and combined bounds", () => {
    const protocolSpec: ContractSpecification<unknown> = new IsValidByokProtocolSpec();
    expect(protocolSpec.isSatisfiedBy("openai-compatible")).toBe(true);
    expect(protocolSpec.isSatisfiedBy("gemini")).toBe(true);
    expect(protocolSpec.isSatisfiedBy("anthropic")).toBe(true);
    expect(protocolSpec.isSatisfiedBy("other")).toBe(false);
    expect(protocolSpec.isSatisfiedBy(42)).toBe(false);
    expect(protocolSpec.isSatisfiedBy(null)).toBe(false);

    const severitySpec: ContractSpecification<unknown> = new IsValidBarReviewSeveritySpec();
    expect(severitySpec.isSatisfiedBy("info")).toBe(true);
    expect(severitySpec.isSatisfiedBy("warning")).toBe(true);
    expect(severitySpec.isSatisfiedBy("error")).toBe(true);
    expect(severitySpec.isSatisfiedBy("critical")).toBe(false);
    expect(severitySpec.isSatisfiedBy(undefined)).toBe(false);

    const boundsSpec = new IsWithinAgentBoundsSpec(AgentProposalBoundsVO.of(10, 100));
    expect(boundsSpec.isSatisfiedBy({ commandCount: 1, byteLength: 100 })).toBe(true);
    expect(boundsSpec.isSatisfiedBy({ commandCount: 11, byteLength: 50 })).toBe(false);
    expect(boundsSpec.isSatisfiedBy({ commandCount: 5, byteLength: 101 })).toBe(false);
    expect(boundsSpec.isSatisfiedBy({ commandCount: 5 })).toBe(true);
    expect(boundsSpec.isSatisfiedBy({ byteLength: 100 })).toBe(true);

    const reviewItem: BarReviewItem = {
      measureId: "m1",
      severity: "warning",
      message: "Check voice spacing",
    };
    expect(severitySpec.isSatisfiedBy(reviewItem.severity)).toBe(true);
  });
});

describe("McpScoreBridgePort structural contract", () => {
  it("discriminates ok, protocol error, and domain error tool results", () => {
    const score = makeMinimalScore();
    const fakeBridge: McpScoreBridgePort = {
      validateScore(input): McpToolResult<McpValidateScoreData> {
        const firstMeasure = input.measureMap[0]!;
        return {
          ok: true,
          data: {
            valid: true,
            schemaVersion: input.schemaVersion,
            title: input.metadata.title,
            composer: input.metadata.composer,
            partCount: input.parts.length,
            measureCount: input.measureMap.length,
            tempoBpm: firstMeasure.tempo?.bpm ?? 100,
            timeSignature: firstMeasure.timeSignature ?? { beats: 4, beatType: 4 },
            keySignature: firstMeasure.keySignature ?? { fifths: 0, mode: "major" },
            parts: [],
          },
        };
      },
      dispatchCommands() {
        return {
          ok: false,
          kind: "domain",
          error: { code: "ErrInvalidTempo", message: "bad tempo" },
          rawText: '{"code":"ErrInvalidTempo","message":"bad tempo"}',
        };
      },
      lintScore() {
        return {
          ok: false,
          kind: "protocol",
          code: -32603,
          message: "bridge closed",
        };
      },
      compilePlayback() {
        return {
          ok: true,
          data: {
            scoreRevision: 0,
            tempoBpm: 100,
            totalDurationBeat: { num: 0, den: 1 },
            totalDurationSec: 0,
            events: [],
            playheadSpans: [],
            measureSpans: [],
          },
        };
      },
    };

    const validated = fakeBridge.validateScore(score);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.data.tempoBpm).toBe(100);
    }

    const dispatched = fakeBridge.dispatchCommands(score, []);
    expect(dispatched.ok).toBe(false);
    if (!dispatched.ok && dispatched.kind === "domain") {
      expect(dispatched.error.code).toBe("ErrInvalidTempo");
    }

    const linted = fakeBridge.lintScore(score);
    expect(linted.ok).toBe(false);
    if (!linted.ok && linted.kind === "protocol") {
      expect(linted.code).toBe(-32603);
    }

    const compiled = fakeBridge.compilePlayback(score, { humanize: true, revision: 1 });
    expect(compiled.ok).toBe(true);
  });
});

describe("static ISP, ontology isolation, and zero-secret audit", () => {
  it("preserves exact 15 export interface blocks and adds segregated type aliases in ports.ts", () => {
    const portsSrc = readFileSync(resolve(process.cwd(), "src/editor/domain/ports.ts"), "utf8");
    const ifaceBlocks = portsSrc.match(/export interface \w+\s*\{[^}]+\}/g) ?? [];
    expect(ifaceBlocks.length).toBe(15);

    const countTypeMethods = (typeName: string): number => {
      const pattern = new RegExp(`export type ${typeName}\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`);
      const match = portsSrc.match(pattern);
      expect(match, `missing export type ${typeName}`).not.toBeNull();
      const body = match?.[1] ?? "";
      return body
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => /^\w+\??\s*\(/.test(line)).length;
    };

    expect(countTypeMethods("AgentBridgePort")).toBe(3);
    expect(countTypeMethods("BarReviewOverlayPort")).toBe(4);
  });

  it("keeps agent.ts and ports.ts free of forbidden secret prefixes and hardcoded cloud URLs", () => {
    const badTokens = [
      "sk-" + "proj-",
      "AIza" + "Sy",
      "AK" + "IA",
      "https://" + "api.",
      "https://" + "generativelanguage.",
    ];
    for (const relPath of ["src/contracts/agent.ts", "src/editor/domain/ports.ts"]) {
      const src = readFileSync(resolve(process.cwd(), relPath), "utf8");
      for (const tok of badTokens) {
        expect(src.includes(tok), `forbidden token found in ${relPath}`).toBe(false);
      }
    }
  });
});
