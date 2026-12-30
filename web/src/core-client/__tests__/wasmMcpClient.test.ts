import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import demoAbideWithMe from "../../editor/adapters/demoAbideWithMe.json";
import type { Command, DomainError, ScoreDTO } from "../../contracts";
import {
  MCP_MAX_MESSAGE_BYTES,
  MCP_RPC_ERROR_CODES,
  McpPayloadPolicy,
  McpRpcCodec,
  WasmMcpClient,
  clearGoRuntimeTimeouts,
  type McpDispatchCommandsData,
  type McpLintScoreData,
  type McpValidateScoreData,
  type RawMcpTransport,
} from "../index";
import type { GoRuntimeTimers } from "../wasmLoader";

const WEB_ROOT = path.resolve(__dirname, "../../..");
const WASM_EXEC_PATH = path.join(WEB_ROOT, "public", "wasm_exec.js");
const WASM_BIN_PATH = path.join(WEB_ROOT, "public", "jiwa-core.wasm");
const WASM_BOOT_DEADLINE_MS = 5_000;
const CUSTOM_RULE_PACK_JSON = JSON.stringify({
  id: "tight-soprano",
  name: "Tight Soprano",
  ranges: { soprano: { minMidi: 60, maxMidi: 64 } },
  voiceLeading: { parallelFifths: false, parallelOctaves: false, voiceCrossing: false },
});

const SAMPLE_SCORE = demoAbideWithMe as unknown as ScoreDTO;

interface ParsedRpcRequest {
  readonly jsonrpc: string;
  readonly id: number;
  readonly method: string;
  readonly params: {
    readonly name: string;
    readonly arguments: Record<string, unknown>;
  };
}

function makeTextSuccessResponse(id: number, payload: unknown): string {
  return JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: {
      isError: false,
      content: [{ type: "text", text: JSON.stringify(payload) }],
    },
  });
}

function makeTextErrorResponse(id: number, text: string): string {
  return JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: {
      isError: true,
      content: [{ type: "text", text }],
    },
  });
}

function makeValidateOutput(overrides: Partial<McpValidateScoreData> = {}): McpValidateScoreData {
  return {
    valid: true,
    schemaVersion: "2.0",
    title: "Abide With Me",
    composer: "W. H. Monk",
    partCount: 4,
    measureCount: 8,
    tempoBpm: 96,
    timeSignature: { beats: 4, beatType: 4 },
    keySignature: { fifths: -3, mode: "major" },
    parts: [
      { partId: "p_s", name: "Soprano", shortName: "S", role: "soprano", staffCount: 1 },
    ],
    ...overrides,
  };
}

function makeDispatchOutput(score: ScoreDTO = SAMPLE_SCORE): McpDispatchCommandsData {
  return {
    score,
    changed: true,
    appliedCount: 1,
    affectedMeasureIds: ["m_1"],
    createdEventIds: [],
    diagnostics: [],
  };
}

function makeLintOutput(overrides: Partial<McpLintScoreData> = {}): McpLintScoreData {
  return {
    packId: "choral",
    packName: "Choral SATB",
    builtIn: true,
    diagnosticCount: 0,
    diagnostics: [],
    ...overrides,
  };
}

function makeFakeTransport(handler: (raw: string, req: ParsedRpcRequest) => string): {
  transport: RawMcpTransport;
  calls: string[];
  requests: ParsedRpcRequest[];
} {
  const calls: string[] = [];
  const requests: ParsedRpcRequest[] = [];
  const transport: RawMcpTransport = {
    isAvailable: () => true,
    handleMcpRequest(rawJson: string): string {
      calls.push(rawJson);
      const parsed = JSON.parse(rawJson) as ParsedRpcRequest;
      requests.push(parsed);
      return handler(rawJson, parsed);
    },
  };
  return { transport, calls, requests };
}

function loadWasmExec(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g["Go"] === "function") return;
  const src = readFileSync(WASM_EXEC_PATH, "utf8");
  vm.runInThisContext(src, { filename: WASM_EXEC_PATH });
}

async function bootRealWasm(): Promise<{
  exitPromise: Promise<void>;
  cleanup(): Promise<void>;
}> {
  loadWasmExec();
  const g = globalThis as Record<string, unknown>;
  const GoCtor = g["Go"] as new () => GoRuntimeTimers & {
    importObject: WebAssembly.Imports;
    run(inst: WebAssembly.Instance): Promise<void>;
  };

  const wasmBytes = readFileSync(WASM_BIN_PATH);
  const go = new GoCtor();
  const { instance } = await WebAssembly.instantiate(wasmBytes, go.importObject);
  const exitPromise = go.run(instance).finally(() => {
    clearGoRuntimeTimeouts(go);
  });

  const deadline = performance.now() + WASM_BOOT_DEADLINE_MS;
  while (!g["__jiwaMcp"] || !g["__jiwaCore"]) {
    if (performance.now() >= deadline) {
      clearGoRuntimeTimeouts(go);
      throw new Error(`WASM runtime did not register __jiwaMcp/__jiwaCore within ${WASM_BOOT_DEADLINE_MS}ms`);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 1));
  }

  return {
    exitPromise,
    async cleanup(): Promise<void> {
      const core = g["__jiwaCore"] as { dispose?: () => void } | undefined;
      core?.dispose?.();
      await exitPromise;
      clearGoRuntimeTimeouts(go);
    },
  };
}

describe("WasmMcpClient", () => {
  afterEach(() => {
    const g = globalThis as Record<string, unknown>;
    delete g["__jiwaMcp"];
  });

  it("frames all 4 stateless MCP tools with exact argument keys and monotonic IDs (FIX-AC5-01, FIX-AC5-02)", () => {
    const commands: readonly Command[] = [{ type: "SetTempo", bpm: 112 }];
    const fake = makeFakeTransport((_raw, req) => {
      switch (req.params.name) {
        case "validate_score":
          return makeTextSuccessResponse(req.id, makeValidateOutput());
        case "dispatch_commands":
          return makeTextSuccessResponse(req.id, makeDispatchOutput());
        case "lint_score":
          return makeTextSuccessResponse(
            req.id,
            req.params.arguments["customJson"] !== undefined
              ? makeLintOutput({ packId: "tight-soprano", packName: "Tight Soprano", builtIn: false })
              : makeLintOutput(),
          );
        case "compile_playback":
          return makeTextSuccessResponse(req.id, {
            scoreRevision: 3,
            tempoBpm: 96,
            totalDurationBeat: { num: 32, den: 1 },
            totalDurationSec: 20,
            events: [],
            playheadSpans: [],
            measureSpans: [],
          });
        default:
          throw new Error(`unexpected tool: ${req.params.name}`);
      }
    });

    const client = new WasmMcpClient(fake.transport);

    const validateRes = client.validateScore(SAMPLE_SCORE);
    expect(validateRes.ok).toBe(true);
    if (validateRes.ok) {
      expect(validateRes.data.valid).toBe(true);
      expect(validateRes.data.measureCount).toBe(8);
    }

    const dispatchDefault = client.dispatchCommands(SAMPLE_SCORE, commands);
    expect(dispatchDefault.ok).toBe(true);
    if (dispatchDefault.ok) {
      expect(dispatchDefault.data.changed).toBe(true);
    }

    const dispatchNone = client.dispatchCommands(SAMPLE_SCORE, commands, "none");
    expect(dispatchNone.ok).toBe(true);

    const lintDefault = client.lintScore(SAMPLE_SCORE);
    expect(lintDefault.ok).toBe(true);

    const lintChoral = client.lintScore(SAMPLE_SCORE, { pack: "choral" });
    expect(lintChoral.ok).toBe(true);

    const lintCustom = client.lintScore(SAMPLE_SCORE, { customJson: CUSTOM_RULE_PACK_JSON });
    expect(lintCustom.ok).toBe(true);
    if (lintCustom.ok) {
      expect(lintCustom.data.builtIn).toBe(false);
      expect(lintCustom.data.packId).toBe("tight-soprano");
    }

    const compileDefault = client.compilePlayback(SAMPLE_SCORE);
    expect(compileDefault.ok).toBe(true);

    const compileExplicit = client.compilePlayback(SAMPLE_SCORE, { humanize: false, revision: 3 });
    expect(compileExplicit.ok).toBe(true);
    if (compileExplicit.ok) {
      expect(compileExplicit.data.scoreRevision).toBe(3);
    }

    expect(fake.requests.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(fake.requests.every((r) => r.jsonrpc === "2.0" && r.method === "tools/call")).toBe(true);

    expect(Object.keys(fake.requests[0]!.params.arguments)).toEqual(["score"]);
    expect(Object.keys(fake.requests[1]!.params.arguments)).toEqual(["score", "commands"]);
    expect(Object.keys(fake.requests[2]!.params.arguments)).toEqual(["score", "commands", "pack"]);
    expect(fake.requests[2]!.params.arguments["pack"]).toBe("none");
    expect(Object.keys(fake.requests[3]!.params.arguments)).toEqual(["score"]);
    expect(Object.keys(fake.requests[4]!.params.arguments)).toEqual(["score", "pack"]);
    expect(Object.keys(fake.requests[5]!.params.arguments)).toEqual(["score", "customJson"]);
    expect(Object.keys(fake.requests[6]!.params.arguments)).toEqual(["score"]);
    expect(Object.keys(fake.requests[7]!.params.arguments)).toEqual(["score", "humanize", "revision"]);
    expect(fake.requests[7]!.params.arguments["humanize"]).toBe(false);
    expect(fake.requests[7]!.params.arguments["revision"]).toBe(3);
  });

  it("rejects invalid pre-call arguments with -32602 and zero transport calls", () => {
    const fake = makeFakeTransport(() => {
      throw new Error("transport must not be called");
    });
    const client = new WasmMcpClient(fake.transport);

    const bothLint = client.lintScore(SAMPLE_SCORE, { pack: "choral", customJson: CUSTOM_RULE_PACK_JSON });
    expect(bothLint).toMatchObject({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INVALID_PARAMS,
    });

    const negRev = client.compilePlayback(SAMPLE_SCORE, { revision: -1 });
    expect(negRev).toMatchObject({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INVALID_PARAMS,
    });

    const fracRev = client.compilePlayback(SAMPLE_SCORE, { revision: 1.5 });
    expect(fracRev).toMatchObject({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INVALID_PARAMS,
    });

    const circular = { ...SAMPLE_SCORE } as Record<string, unknown>;
    circular["self"] = circular;
    const unserializable = client.validateScore(circular as unknown as ScoreDTO);
    expect(unserializable).toMatchObject({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INVALID_PARAMS,
    });

    expect(fake.calls).toHaveLength(0);
  });

  it("distinguishes Tier 1 protocol errors from Tier 2 structured and plain-text domain errors (FIX-AC4-04, FIX-AC8-03)", () => {
    const structuredError: DomainError = {
      code: "ErrBarOverflow",
      message: "duration exceeds bar capacity",
      overflow: {
        measureId: "m_1",
        voiceId: "v_1",
        offset: { num: 3, den: 4 },
        attemptedDuration: { num: 1, den: 2 },
        remainingCapacity: { num: 1, den: 4 },
      },
    };

    const responses = [
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }),
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid request" } }),
      JSON.stringify({ jsonrpc: "2.0", id: 3, error: { code: -32602, message: "invalid params" } }),
      JSON.stringify({ jsonrpc: "2.0", id: 4, error: { code: -32603, message: "internal error" } }),
      makeTextErrorResponse(5, JSON.stringify(structuredError)),
      makeTextErrorResponse(6, "bar overflow"),
      makeTextErrorResponse(7, ""),
      makeTextErrorResponse(8, "playback failed"),
    ];
    let idx = 0;
    const fake = makeFakeTransport(() => responses[idx++]!);
    const client = new WasmMcpClient(fake.transport);

    expect(client.validateScore(SAMPLE_SCORE)).toEqual({
      ok: false,
      kind: "protocol",
      code: -32700,
      message: "parse error",
    });
    expect(client.validateScore(SAMPLE_SCORE)).toEqual({
      ok: false,
      kind: "protocol",
      code: -32600,
      message: "invalid request",
    });
    expect(client.validateScore(SAMPLE_SCORE)).toEqual({
      ok: false,
      kind: "protocol",
      code: -32602,
      message: "invalid params",
    });
    expect(client.validateScore(SAMPLE_SCORE)).toEqual({
      ok: false,
      kind: "protocol",
      code: -32603,
      message: "internal error",
    });

    const structuredRes = client.dispatchCommands(SAMPLE_SCORE, [{ type: "SetTempo", bpm: 999 }]);
    expect(structuredRes).toEqual({
      ok: false,
      kind: "domain",
      error: structuredError,
      rawText: JSON.stringify(structuredError),
    });

    const plainTextRes = client.dispatchCommands(SAMPLE_SCORE, [{ type: "SetTempo", bpm: 999 }]);
    expect(plainTextRes).toEqual({
      ok: false,
      kind: "domain",
      error: { code: "ErrInvalidScore", message: "bar overflow" },
      rawText: "bar overflow",
    });

    const emptyErrRes = client.lintScore(SAMPLE_SCORE);
    expect(emptyErrRes).toEqual({
      ok: false,
      kind: "domain",
      error: { code: "ErrInvalidScore", message: "MCP tool returned an error" },
      rawText: "",
    });

    const compileErrRes = client.compilePlayback(SAMPLE_SCORE);
    expect(compileErrRes).toEqual({
      ok: false,
      kind: "domain",
      error: { code: "ErrInvalidScore", message: "playback failed" },
      rawText: "playback failed",
    });
  });

  it("fails closed with -32603 on malformed responses, mismatched IDs, wrong shapes, and transport throws", () => {
    const codec = new McpRpcCodec();
    const malformedCases = [
      "",
      "not json",
      "null",
      "[]",
      JSON.stringify({ jsonrpc: "1.0", id: 1, result: {} }),
      JSON.stringify({ jsonrpc: "2.0", id: 99, result: { isError: false, content: [{ type: "text", text: "{}" }] } }),
      JSON.stringify({ jsonrpc: "2.0", id: 1, result: { isError: "no", content: [{ type: "text", text: "{}" }] } }),
      JSON.stringify({ jsonrpc: "2.0", id: 1, result: { isError: false, content: [] } }),
      JSON.stringify({ jsonrpc: "2.0", id: 1, result: { isError: false, content: [{ type: "image", text: "{}" }] } }),
      JSON.stringify({ jsonrpc: "2.0", id: 1, result: { isError: false, content: [{ type: "text", text: "bad-json" }] } }),
    ];

    for (const raw of malformedCases) {
      const res = codec.decodeToolCallResponse(raw, 1);
      expect(res).toMatchObject({
        ok: false,
        kind: "protocol",
        code: MCP_RPC_ERROR_CODES.INTERNAL_ERROR,
      });
    }

    const wrongShapeFake = makeFakeTransport((_raw, req) =>
      makeTextSuccessResponse(req.id, { unexpected: true }),
    );
    const wrongShapeClient = new WasmMcpClient(wrongShapeFake.transport);
    expect(wrongShapeClient.validateScore(SAMPLE_SCORE)).toMatchObject({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INTERNAL_ERROR,
    });

    const throwingTransport: RawMcpTransport = {
      isAvailable: () => true,
      handleMcpRequest() {
        throw new Error("boom from transport");
      },
    };
    const throwingClient = new WasmMcpClient(throwingTransport);
    expect(throwingClient.validateScore(SAMPLE_SCORE)).toEqual({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INTERNAL_ERROR,
      message: "boom from transport",
    });
  });

  it("enforces exact UTF-8 byte ceiling including multi-byte emoji mutant killer (FIX-AC4-01, FIX-AC4-05)", () => {
    expect(MCP_MAX_MESSAGE_BYTES).toBe(33_554_432);
    expect(McpPayloadPolicy.default().max()).toBe(33_554_432);
    expect(McpPayloadPolicy.withLimit(0).max()).toBe(33_554_432);
    expect(McpPayloadPolicy.withLimit(-1).max()).toBe(33_554_432);
    expect(McpPayloadPolicy.withLimit(Number.NaN).max()).toBe(33_554_432);
    expect(McpPayloadPolicy.withLimit(Number.POSITIVE_INFINITY).max()).toBe(33_554_432);
    expect(McpPayloadPolicy.withLimit(256.9).max()).toBe(256);

    const codec = new McpRpcCodec();
    const asciiScore: ScoreDTO = {
      ...SAMPLE_SCORE,
      metadata: { ...SAMPLE_SCORE.metadata, title: "Hello" },
    };
    const exactFrame = codec.encodeToolCall(1, "validate_score", { score: asciiScore });
    const exactBytes = new TextEncoder().encode(exactFrame).byteLength;

    const passFake = makeFakeTransport((_raw, req) => makeTextSuccessResponse(req.id, makeValidateOutput()));
    const passClient = new WasmMcpClient(passFake.transport, { maxPayloadBytes: exactBytes });
    expect(passClient.validateScore(asciiScore).ok).toBe(true);
    expect(passFake.calls).toHaveLength(1);

    const failFake = makeFakeTransport((_raw, req) => makeTextSuccessResponse(req.id, makeValidateOutput()));
    const failClient = new WasmMcpClient(failFake.transport, { maxPayloadBytes: exactBytes - 1 });
    expect(failClient.validateScore(asciiScore)).toMatchObject({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INVALID_REQUEST,
    });
    expect(failFake.calls).toHaveLength(0);

    // Multi-byte UTF-8 mutant killer: each "🎵" is 2 UTF-16 code units (.length += 2) but 4 UTF-8 bytes.
    const emojiScore: ScoreDTO = {
      ...SAMPLE_SCORE,
      metadata: { ...SAMPLE_SCORE.metadata, title: "🎵".repeat(100) },
    };
    const emojiFrame = codec.encodeToolCall(1, "validate_score", { score: emojiScore });
    const utf16Len = emojiFrame.length;
    const utf8Len = new TextEncoder().encode(emojiFrame).byteLength;
    expect(utf8Len).toBeGreaterThan(utf16Len);

    const midLimit = utf16Len + 10;
    expect(utf16Len).toBeLessThanOrEqual(midLimit);
    expect(utf8Len).toBeGreaterThan(midLimit);

    const emojiFake = makeFakeTransport((_raw, req) => makeTextSuccessResponse(req.id, makeValidateOutput()));
    const emojiClient = new WasmMcpClient(emojiFake.transport, { maxPayloadBytes: midLimit });
    const emojiRes = emojiClient.validateScore(emojiScore);
    expect(emojiRes).toMatchObject({
      ok: false,
      kind: "protocol",
      code: MCP_RPC_ERROR_CODES.INVALID_REQUEST,
    });
    expect(emojiFake.calls).toHaveLength(0);
  });

  it("handles missing bridge, lazy mount, idempotent disposal, and strict __jiwaCore isolation (FIX-AC4-03)", () => {
    const g = globalThis as Record<string, unknown>;
    const originalDescriptor = Object.getOwnPropertyDescriptor(g, "__jiwaCore");
    const coreSpy = vi.fn(() => {
      throw new Error("__jiwaCore must never be accessed by WasmMcpClient");
    });

    Object.defineProperty(g, "__jiwaCore", {
      configurable: true,
      enumerable: false,
      get: coreSpy,
    });

    try {
      const client = new WasmMcpClient();
      expect(client.isDisposed()).toBe(false);

      // Bridge absent pre-boot -> fail closed -32603.
      expect(client.validateScore(SAMPLE_SCORE)).toMatchObject({
        ok: false,
        kind: "protocol",
        code: MCP_RPC_ERROR_CODES.INTERNAL_ERROR,
      });

      // Bridge mounted lazily after client construction -> immediately works.
      const handleSpy = vi.fn((raw: string): string => {
        const req = JSON.parse(raw) as ParsedRpcRequest;
        if (req.params.name === "validate_score") return makeTextSuccessResponse(req.id, makeValidateOutput());
        if (req.params.name === "dispatch_commands") return makeTextSuccessResponse(req.id, makeDispatchOutput());
        if (req.params.name === "lint_score") return makeTextSuccessResponse(req.id, makeLintOutput());
        return makeTextSuccessResponse(req.id, {
          scoreRevision: 0,
          tempoBpm: 96,
          totalDurationBeat: { num: 32, den: 1 },
          totalDurationSec: 20,
          events: [],
          playheadSpans: [],
          measureSpans: [],
        });
      });
      g["__jiwaMcp"] = { handleMcpRequest: handleSpy };

      expect(client.validateScore(SAMPLE_SCORE).ok).toBe(true);
      expect(client.dispatchCommands(SAMPLE_SCORE, [{ type: "SetTempo", bpm: 100 }]).ok).toBe(true);
      expect(client.lintScore(SAMPLE_SCORE).ok).toBe(true);
      expect(client.compilePlayback(SAMPLE_SCORE).ok).toBe(true);

      // Deleting __jiwaMcp externally -> subsequent calls fail closed.
      delete g["__jiwaMcp"];
      expect(client.validateScore(SAMPLE_SCORE)).toMatchObject({
        ok: false,
        kind: "protocol",
        code: MCP_RPC_ERROR_CODES.INTERNAL_ERROR,
      });

      // Re-mount, dispose client twice -> idempotent, leaves __jiwaMcp intact, zero further calls.
      g["__jiwaMcp"] = { handleMcpRequest: handleSpy };
      const callsBeforeDispose = handleSpy.mock.calls.length;
      client.dispose();
      client.dispose();
      expect(client.isDisposed()).toBe(true);
      expect(g["__jiwaMcp"]).toBeDefined();
      expect(client.validateScore(SAMPLE_SCORE)).toMatchObject({
        ok: false,
        kind: "protocol",
        code: MCP_RPC_ERROR_CODES.INTERNAL_ERROR,
      });
      expect(handleSpy).toHaveBeenCalledTimes(callsBeforeDispose);
      expect(coreSpy).not.toHaveBeenCalled();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(g, "__jiwaCore", originalDescriptor);
      } else {
        delete g["__jiwaCore"];
      }
    }
  });

  it("interoperates end-to-end with real web/public/jiwa-core.wasm via GlobalMcpTransport", async () => {
    const g = globalThis as Record<string, unknown>;
    const runtime = await bootRealWasm();
    try {
      const client = new WasmMcpClient();

      const validateRes = client.validateScore(SAMPLE_SCORE);
      expect(validateRes.ok).toBe(true);
      if (!validateRes.ok) return;
      expect(validateRes.data.valid).toBe(true);
      expect(validateRes.data.measureCount).toBe(8);

      const dispatchRes = client.dispatchCommands(SAMPLE_SCORE, [{ type: "SetTempo", bpm: 112 }], "none");
      expect(dispatchRes.ok).toBe(true);
      if (!dispatchRes.ok) return;
      expect(dispatchRes.data.changed).toBe(true);
      expect(dispatchRes.data.appliedCount).toBe(1);
      const updated = dispatchRes.data.score;

      const reValidateRes = client.validateScore(updated);
      expect(reValidateRes.ok).toBe(true);
      if (reValidateRes.ok) {
        expect(reValidateRes.data.tempoBpm).toBe(112);
      }

      const choralLint = client.lintScore(updated, { pack: "choral" });
      expect(choralLint.ok).toBe(true);
      if (choralLint.ok) {
        expect(choralLint.data.packId).toBe("choral");
        expect(choralLint.data.builtIn).toBe(true);
      }

      const customLint = client.lintScore(updated, { customJson: CUSTOM_RULE_PACK_JSON });
      expect(customLint.ok).toBe(true);
      if (customLint.ok) {
        expect(customLint.data.packId).toBe("tight-soprano");
        expect(customLint.data.builtIn).toBe(false);
      }

      const playbackRes = client.compilePlayback(updated, { humanize: false, revision: 1 });
      expect(playbackRes.ok).toBe(true);
      if (playbackRes.ok) {
        expect(playbackRes.data.scoreRevision).toBe(1);
        expect(playbackRes.data.tempoBpm).toBe(112);
        expect(playbackRes.data.events.length).toBeGreaterThan(0);
      }

      const invalidTargetRes = client.dispatchCommands(updated, [
        { type: "DeleteMeasure", measureId: "m_does_not_exist" },
      ]);
      expect(invalidTargetRes.ok).toBe(false);
      if (!invalidTargetRes.ok) {
        expect(invalidTargetRes.kind).toBe("domain");
      }

      client.dispose();
      expect(client.isDisposed()).toBe(true);
      expect(g["__jiwaCore"]).toBeDefined();
    } finally {
      await runtime.cleanup();
    }
  });
});
