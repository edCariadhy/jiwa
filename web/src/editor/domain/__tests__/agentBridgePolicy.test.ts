import { describe, expect, it } from "vitest";
import { AGENT_MAX_COMMANDS, AGENT_MAX_MCP_BYTES, type HistoryMeta, type ScoreDTO } from "../../../contracts";
import {
  AgentBridgePolicy,
  AgentPromptPacketBuilder,
  AgentReplyParser,
  CanOpenAgentBridgeSpec,
  FullScoreRollbackVO,
  IsValidByokEndpointSpec,
} from "../agentBridgePolicy";
import { EditorSessionFactory } from "../editorSession";

const CLEAN_HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Abide With Me", composer: "Monk" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 96 } },
    ],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [
          {
            staffId: "s_s",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_s1",
                    events: [
                      { eventId: "e_s1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "F", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    spans: [],
  };
}

function bootedSnap() {
  const session = EditorSessionFactory.createBooting();
  session.applyAction({ type: "BootSucceeded", score: makeScore(), history: CLEAN_HIST, diagnostics: [] });
  return session.snapshot();
}

describe("AgentPromptPacketBuilder (FIX-AC3-01..03)", () => {
  it("produces byte-identical deterministic packets containing all 4 required sections", () => {
    const score = makeScore();
    const diags = [
      {
        id: "d1",
        severity: "warning" as const,
        code: "TESSITURA_HIGH" as const,
        measureId: "m1",
        partIds: ["p_s"],
        eventIds: ["e_s1"],
        message: "Sample warning",
      },
    ];
    const instruction = "Raise the opening Soprano note by two steps and brighten tempo to 112 BPM";
    const pack = { id: "choral", name: "Choral (SATB)", builtIn: true };

    const p1 = AgentPromptPacketBuilder.build(score, instruction, pack, diags);
    const p2 = AgentPromptPacketBuilder.build(score, instruction, pack, diags);

    expect(p1.text).toBe(p2.text);
    expect(p1.byteLength).toBe(new TextEncoder().encode(p1.text).byteLength);
    expect(p1.diagnosticCount).toBe(1);
    expect(p1.rulePackId).toBe("choral");
    expect(p1.text).toContain(instruction);
    expect(p1.text).toContain(JSON.stringify(score));
    expect(p1.text).toContain("Choral (SATB)");
    expect(p1.text).toContain("TESSITURA_HIGH");
    expect(p1.text).toContain("m1");
    expect(p1.text).toContain("REPLY CONTRACT");
  });

  it("populates agentPromptPreview synchronously on CopyAgentPromptRequested", () => {
    const snap = { ...bootedSnap(), agentInstruction: "Set tempo to 112" };
    const res = AgentBridgePolicy.applyAction({ type: "CopyAgentPromptRequested" }, snap);
    expect(res.state.agentPromptPreview).toContain("Set tempo to 112");
    expect(res.effects).toHaveLength(1);
    expect(res.effects[0]?.type).toBe("CopyAgentPrompt");
  });
});

describe("AgentReplyParser fail-closed matrix (FIX-AC4-01, FIX-AC4-05, FIX-AC5-01, FIX-AC5-03..04)", () => {
  it("rejects empty, malformed, unclosed/multiple fences, unknown shapes, and bad commands", () => {
    const invalidCases = [
      ["empty", ""],
      ["whitespace", "   \n\t  "],
      ["malformed json", '{"commands": [{"type": "SetTempo",'],
      ["unknown object", '{"hello": "world"}'],
      ["plain text", "just text"],
      ["primitive number", "42"],
      ["unclosed fence", "```json\n[]"],
      ["invalid inline fence", "```json [] ```"],
      ["multiple fences", "```json\n[]\n```\n```json\n[]\n```"],
      ["empty commands bare", "[]"],
      ["empty commands wrapped", '{"commands": []}'],
      ["too many commands", JSON.stringify(Array.from({ length: AGENT_MAX_COMMANDS + 1 }, () => ({ type: "SetTempo", bpm: 100 })))],
      ["command missing type", '[{"bpm": 100}]'],
      ["command blank type", '[{"type": "   "}]'],
      ["empty fenced block", "```json\n   \n```"],
    ] as const;

    for (const [label, raw] of invalidCases) {
      const res = AgentReplyParser.parse(raw);
      expect(res.ok, label).toBe(false);
      if (!res.ok) {
        expect(res.error.stage).toBe("parse");
        expect(res.error.copyableText.length).toBeGreaterThan(0);
      }
    }
  });

  it("accepts raw and fenced bare commands, wrapped commands, 1..1024 boundaries, and v1.0/v2.0 full scores", () => {
    expect(AgentReplyParser.parse('[{"type":"SetTempo","bpm":112}]').ok).toBe(true);
    expect(AgentReplyParser.parse('Here you go:\n```json\n[{"type":"SetTempo","bpm":112}]\n```\nDone!').ok).toBe(true);
    expect(AgentReplyParser.parse('{"commands":[{"type":"SetTempo","bpm":112}]}').ok).toBe(true);
    expect(AgentReplyParser.parse('```\n{"commands":[{"type":"SetTempo","bpm":112}]}\n```').ok).toBe(true);

    const exactMax = JSON.stringify(Array.from({ length: AGENT_MAX_COMMANDS }, () => ({ type: "SetTempo", bpm: 100 })));
    expect(AgentReplyParser.parse(exactMax).ok).toBe(true);

    const fullV2 = AgentReplyParser.parse(JSON.stringify(makeScore()));
    expect(fullV2.ok).toBe(true);
    if (fullV2.ok) expect(fullV2.proposal.kind).toBe("full-score");

    const fullV1 = AgentReplyParser.parse(JSON.stringify({ ...makeScore(), schemaVersion: "1.0" }));
    expect(fullV1.ok).toBe(true);
  });

  it("rejects multi-byte UTF-8 payloads over 32 MiB before WASM (FIX-AC4-05)", () => {
    // 4 UTF-8 bytes per emoji, 2 UTF-16 code units per emoji -> > 32 MiB bytes while JS .length < 32M.
    const emojiCount = Math.floor(AGENT_MAX_MCP_BYTES / 4) + 16;
    const huge = "😀".repeat(emojiCount);
    expect(huge.length).toBeLessThan(AGENT_MAX_MCP_BYTES);
    const res = AgentReplyParser.parse(huge);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("ErrPayloadTooLarge");
  });

  it("rejects 100_000 chars of unclosed backticks linearly in < 50ms (FIX-AC5-04)", () => {
    const adversarial = "```" + "   \n".repeat(25_000);
    const start = performance.now();
    const res = AgentReplyParser.parse(adversarial);
    const elapsedMs = performance.now() - start;
    expect(res.ok).toBe(false);
    expect(elapsedMs).toBeLessThan(50);
  });
});

describe("BYOK endpoint allowlist & policy reducer (FIX-AC4-02, FIX-AC6-02)", () => {
  it("enforces strict https:// and loopback http:// endpoint allowlist", () => {
    const spec = new IsValidByokEndpointSpec();
    expect(spec.isSatisfiedBy("https://example.invalid/v1/chat/completions")).toBe(true);
    expect(spec.isSatisfiedBy("http://localhost:11434/v1/chat/completions")).toBe(true);
    expect(spec.isSatisfiedBy("http://127.0.0.1:8080/api/generate")).toBe(true);
    expect(spec.isSatisfiedBy("http://[::1]:8080/api")).toBe(true);

    expect(spec.isSatisfiedBy("http://example.invalid/v1/chat/completions")).toBe(false);
    expect(spec.isSatisfiedBy("file:///etc/passwd")).toBe(false);
    expect(spec.isSatisfiedBy("javascript:alert(1)")).toBe(false);
    expect(spec.isSatisfiedBy("data:text/plain,hi")).toBe(false);
    expect(spec.isSatisfiedBy("")).toBe(false);
    expect(spec.isSatisfiedBy("not-a-url")).toBe(false);
  });

  it("preserves draft verbatim with zero ValidateAgentReply effects on parse failure", () => {
    const snap = { ...bootedSnap(), agentModalOpen: true, focusScope: "AgentModal" as const };
    const badDraft = '{"commands": [{"type": "SetTempo",';
    const res = AgentBridgePolicy.applyAction({ type: "SubmitAgentReply", rawText: badDraft }, snap);
    expect(res.state.agentReplyDraft).toBe(badDraft);
    expect(res.state.agentModalOpen).toBe(true);
    expect(res.state.agentBusy).toBe(false);
    expect(res.state.agentValidationError).not.toBeNull();
    expect(res.effects.some((e) => e.type === "ValidateAgentReply")).toBe(false);
  });

  it("emits ValidateAgentReply with customRulePackJson when active pack is custom", () => {
    const snap = {
      ...bootedSnap(),
      agentModalOpen: true,
      focusScope: "AgentModal" as const,
      activeRulePack: { id: "custom-x", name: "Custom X", builtIn: false },
      rulePackCustomDraft: '{"id":"custom-x","rules":[]}',
    };
    const res = AgentBridgePolicy.applyAction(
      { type: "SubmitAgentReply", rawText: '[{"type":"SetTempo","bpm":112}]' },
      snap,
    );
    expect(res.state.agentBusy).toBe(true);
    expect(res.effects).toHaveLength(1);
    expect(res.effects[0]).toMatchObject({
      type: "ValidateAgentReply",
      customRulePackJson: '{"id":"custom-x","rules":[]}',
    });
  });

  it("supports CanOpenAgentBridgeSpec and FullScoreRollbackVO phase transitions", () => {
    const spec = new CanOpenAgentBridgeSpec();
    const score = makeScore();
    expect(spec.isSatisfiedBy({ posture: "arrange", readOnlyHashLock: false, score })).toBe(true);
    expect(spec.isSatisfiedBy({ posture: "rehearse", readOnlyHashLock: false, score })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "arrange", readOnlyHashLock: true, score })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "arrange", readOnlyHashLock: false, score: null })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "arrange", readOnlyHashLock: false, score: null, initialTab: "byok" })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "arrange", readOnlyHashLock: false, score: null, initialTab: "mcp" })).toBe(true);
    expect(spec.isSatisfiedBy({ posture: "rehearse", readOnlyHashLock: false, score: null, initialTab: "mcp" })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "arrange", readOnlyHashLock: true, score: null, initialTab: "mcp" })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "rehearse", readOnlyHashLock: false, score, initialTab: "mcp" })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "arrange", readOnlyHashLock: true, score, initialTab: "mcp" })).toBe(false);

    const emptySession = EditorSessionFactory.createBooting();
    emptySession.applyAction({ type: "BootToEmpty" });
    const mcpOpen = emptySession.applyAction({ type: "OpenAgentBridge", initialTab: "mcp" });
    expect(mcpOpen.state.agentModalOpen).toBe(true);
    expect(mcpOpen.state.agentModalTab).toBe("mcp");
    expect(mcpOpen.state.focusScope).toBe("AgentModal");
    expect(mcpOpen.effects).toEqual([{ type: "FocusScopeElement", scope: "AgentModal" }]);

    const closed = emptySession.applyAction({ type: "CloseAgentBridge" });
    expect(closed.state.agentModalOpen).toBe(false);
    const byokDenied = emptySession.applyAction({ type: "OpenAgentBridge", initialTab: "byok" });
    expect(byokDenied.state.agentModalOpen).toBe(false);

    const airgap = AgentBridgePolicy.applyRehearseAirgap({ ...mcpOpen.state, agentModalOpen: true, agentModalTab: "mcp" });
    expect(airgap.state.agentModalOpen).toBe(false);
    expect(airgap.state.agentModalTab).toBe("byok");

    const applied = FullScoreRollbackVO.createApplied('{"a":1}', '{"a":2}');
    expect(applied.canUndo()).toBe(true);
    expect(applied.canRedo()).toBe(false);
    const undone = FullScoreRollbackVO.from(applied.markUndone());
    expect(undone.canUndo()).toBe(false);
    expect(undone.canRedo()).toBe(true);
    expect(undone.markApplied().phase).toBe("applied");
  });

  it("rejects invalid BYOK endpoint before emitting ComposeWithByok and pipes ByokComposeSucceeded through parser", () => {
    const snap = { ...bootedSnap(), agentModalOpen: true, focusScope: "AgentModal" as const };
    const bad = AgentBridgePolicy.applyAction(
      {
        type: "RequestByokCompose",
        config: {
          protocol: "openai-compatible",
          endpointUrl: "http://example.invalid/v1",
          model: "test",
          apiKey: "dummy",
          storageMode: "memory",
        },
      },
      snap,
    );
    expect(bad.effects.some((e) => e.type === "ComposeWithByok")).toBe(false);
    expect(bad.state.agentValidationError?.code).toBe("ErrInvalidByokEndpoint");

    const ok = AgentBridgePolicy.applyAction(
      {
        type: "RequestByokCompose",
        config: {
          protocol: "openai-compatible",
          endpointUrl: "http://localhost:11434/v1/chat/completions",
          model: "local",
          apiKey: "dummy",
          storageMode: "memory",
        },
      },
      snap,
    );
    expect(ok.state.agentBusy).toBe(true);
    expect(ok.effects.some((e) => e.type === "ComposeWithByok")).toBe(true);

    const badReply = AgentBridgePolicy.applyAction({ type: "ByokComposeSucceeded", replyText: "not json" }, ok.state);
    expect(badReply.state.agentBusy).toBe(false);
    expect(badReply.effects.some((e) => e.type === "ValidateAgentReply")).toBe(false);

    const goodReply = AgentBridgePolicy.applyAction(
      { type: "ByokComposeSucceeded", replyText: '[{"type":"SetTempo","bpm":120}]' },
      ok.state,
    );
    expect(goodReply.effects.some((e) => e.type === "ValidateAgentReply")).toBe(true);
  });
});
