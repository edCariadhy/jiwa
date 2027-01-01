import type { Command, DomainError, PlaybackPlan, ScoreDTO } from "../contracts";
import {
  MCP_MAX_MESSAGE_BYTES,
  MCP_RPC_ERROR_CODES,
  type McpCallResult,
  type McpCompilePlaybackOptions,
  type McpDispatchCommandsData,
  type McpDomainError,
  type McpLintScoreData,
  type McpLintScoreOptions,
  type McpProtocolError,
  type McpToolName,
  type McpValidateScoreData,
  type RawMcpTransport,
  type WasmMcpClientOptions,
} from "./mcpTypes";

let cachedUtf8Encoder: TextEncoder | null = null;

function getUtf8Encoder(): TextEncoder {
  cachedUtf8Encoder ??= new TextEncoder();
  return cachedUtf8Encoder;
}

interface RawJiwaMcpGlobal {
  handleMcpRequest(rawJson: string): string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function protocolError(code: number, message: string): McpProtocolError {
  return { ok: false, kind: "protocol", code, message };
}

function parseJsonSafe(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false };
  }
}

function isDomainError(value: unknown): value is DomainError {
  return (
    isRecord(value) &&
    typeof value["code"] === "string" &&
    typeof value["message"] === "string"
  );
}

function decodeDomainError(rawText: string): McpDomainError {
  const parsed = parseJsonSafe(rawText);
  if (parsed.ok && isDomainError(parsed.value)) {
    return { ok: false, kind: "domain", error: parsed.value, rawText };
  }
  return {
    ok: false,
    kind: "domain",
    error: {
      code: "ErrInvalidScore",
      message: rawText || "MCP tool returned an error",
    },
    rawText,
  };
}

function isValidateScoreData(value: unknown): value is McpValidateScoreData {
  return isRecord(value) && typeof value["valid"] === "boolean";
}

function isDispatchCommandsData(value: unknown): value is McpDispatchCommandsData {
  return isRecord(value) && isRecord(value["score"]) && typeof value["changed"] === "boolean";
}

function isLintScoreData(value: unknown): value is McpLintScoreData {
  return (
    isRecord(value) &&
    typeof value["packId"] === "string" &&
    Array.isArray(value["diagnostics"])
  );
}

function isPlaybackPlan(value: unknown): value is PlaybackPlan {
  return isRecord(value) && Array.isArray(value["events"]);
}

function extractFirstTextContent(result: unknown): { isError: boolean; text: string } | null {
  if (!isRecord(result) || typeof result["isError"] !== "boolean") {
    return null;
  }
  const content = result["content"];
  if (!Array.isArray(content) || content.length === 0) {
    return null;
  }
  const first = content[0];
  if (!isRecord(first) || first["type"] !== "text" || typeof first["text"] !== "string") {
    return null;
  }
  return { isError: result["isError"], text: first["text"] };
}

function resolveGlobalMcpBridge(): RawJiwaMcpGlobal | null {
  const candidate = (globalThis as Record<string, unknown>)["__jiwaMcp"];
  if (!isRecord(candidate) || typeof candidate["handleMcpRequest"] !== "function") {
    return null;
  }
  return candidate as unknown as RawJiwaMcpGlobal;
}

export class McpPayloadPolicy {
  private readonly maxBytes: number;

  private constructor(maxBytes: number) {
    this.maxBytes =
      Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : MCP_MAX_MESSAGE_BYTES;
  }

  public static default(): McpPayloadPolicy {
    return new McpPayloadPolicy(MCP_MAX_MESSAGE_BYTES);
  }

  public static withLimit(maxBytes: number): McpPayloadPolicy {
    return new McpPayloadPolicy(maxBytes);
  }

  public max(): number {
    return this.maxBytes;
  }

  public measureUtf8Bytes(raw: string): number {
    return getUtf8Encoder().encode(raw).byteLength;
  }

  public validateFrame(raw: string): McpProtocolError | null {
    const bytes = this.measureUtf8Bytes(raw);
    if (bytes <= this.maxBytes) {
      return null;
    }
    return protocolError(
      MCP_RPC_ERROR_CODES.INVALID_REQUEST,
      `MCP request payload size ${bytes} exceeds ${this.maxBytes} byte limit`,
    );
  }
}

export class McpRpcCodec {
  public encodeToolCall(id: number, name: McpToolName, args: Record<string, unknown>): string {
    return JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: args },
    });
  }

  public decodeToolCallResponse<T>(
    rawResponse: string,
    expectedId: number,
    isValidPayload?: (value: unknown) => value is T,
  ): McpCallResult<T> {
    if (typeof rawResponse !== "string" || rawResponse.trim() === "") {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "Empty MCP response");
    }
    const envelope = parseJsonSafe(rawResponse);
    if (!envelope.ok || !isRecord(envelope.value) || envelope.value["jsonrpc"] !== "2.0") {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "Invalid JSON-RPC 2.0 response envelope");
    }
    const frame = envelope.value;
    if ("error" in frame && frame["error"] !== undefined) {
      const rpcErr = frame["error"];
      if (isRecord(rpcErr) && typeof rpcErr["code"] === "number" && typeof rpcErr["message"] === "string") {
        return protocolError(rpcErr["code"], rpcErr["message"]);
      }
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "Malformed JSON-RPC error payload");
    }
    if (frame["id"] !== expectedId) {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "Mismatched JSON-RPC response id");
    }
    const content = extractFirstTextContent(frame["result"]);
    if (!content) {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "Malformed MCP tool result content");
    }
    if (content.isError) {
      return decodeDomainError(content.text);
    }
    const payload = parseJsonSafe(content.text);
    if (!payload.ok) {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "Invalid JSON inside MCP tool result");
    }
    if (isValidPayload && !isValidPayload(payload.value)) {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "Unexpected MCP tool payload shape");
    }
    return { ok: true, data: payload.value as T };
  }
}

export class GlobalMcpTransport implements RawMcpTransport {
  public isAvailable(): boolean {
    return resolveGlobalMcpBridge() !== null;
  }

  public handleMcpRequest(rawJson: string): string {
    const bridge = resolveGlobalMcpBridge();
    if (!bridge) {
      throw new Error("MCP WASM bridge is unavailable");
    }
    return bridge.handleMcpRequest(rawJson);
  }
}

export class WasmMcpClient {
  private transport: RawMcpTransport | null;
  private readonly policy: McpPayloadPolicy;
  private readonly codec: McpRpcCodec;
  private nextRequestId = 1;
  private disposed = false;

  public constructor(
    transport: RawMcpTransport = new GlobalMcpTransport(),
    options?: WasmMcpClientOptions,
  ) {
    this.transport = transport;
    this.policy =
      options?.maxPayloadBytes !== undefined
        ? McpPayloadPolicy.withLimit(options.maxPayloadBytes)
        : McpPayloadPolicy.default();
    this.codec = new McpRpcCodec();
  }

  public validateScore(score: ScoreDTO): McpCallResult<McpValidateScoreData> {
    return this.callTool("validate_score", { score }, isValidateScoreData);
  }

  public dispatchCommands(
    score: ScoreDTO,
    commands: readonly Command[],
    pack?: string,
  ): McpCallResult<McpDispatchCommandsData> {
    const args: Record<string, unknown> = { score, commands };
    if (pack !== undefined) {
      args["pack"] = pack;
    }
    return this.callTool("dispatch_commands", args, isDispatchCommandsData);
  }

  public lintScore(score: ScoreDTO, opts?: McpLintScoreOptions): McpCallResult<McpLintScoreData> {
    if (opts?.pack !== undefined && opts?.customJson !== undefined) {
      return protocolError(
        MCP_RPC_ERROR_CODES.INVALID_PARAMS,
        "pack and customJson are mutually exclusive",
      );
    }
    const args: Record<string, unknown> = { score };
    if (opts?.pack !== undefined) {
      args["pack"] = opts.pack;
    } else if (opts?.customJson !== undefined) {
      args["customJson"] = opts.customJson;
    }
    return this.callTool("lint_score", args, isLintScoreData);
  }

  public compilePlayback(
    score: ScoreDTO,
    opts?: McpCompilePlaybackOptions,
  ): McpCallResult<PlaybackPlan> {
    if (opts?.revision !== undefined && (!Number.isInteger(opts.revision) || opts.revision < 0)) {
      return protocolError(
        MCP_RPC_ERROR_CODES.INVALID_PARAMS,
        "revision must be a non-negative integer",
      );
    }
    const args: Record<string, unknown> = { score };
    if (opts?.humanize !== undefined) {
      args["humanize"] = opts.humanize;
    }
    if (opts?.revision !== undefined) {
      args["revision"] = opts.revision;
    }
    return this.callTool("compile_playback", args, isPlaybackPlan);
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public dispose(): void {
    this.disposed = true;
    this.transport = null;
  }

  private callTool<T>(
    name: McpToolName,
    args: Record<string, unknown>,
    isValidPayload: (value: unknown) => value is T,
  ): McpCallResult<T> {
    if (this.disposed || this.transport === null) {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "WasmMcpClient has been disposed");
    }
    if (this.transport.isAvailable && !this.transport.isAvailable()) {
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, "MCP WASM bridge is unavailable");
    }
    const requestId = this.nextRequestId;
    let frame: string;
    try {
      frame = this.codec.encodeToolCall(requestId, name, args);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to serialize MCP request";
      return protocolError(MCP_RPC_ERROR_CODES.INVALID_PARAMS, msg);
    }
    const sizeErr = this.policy.validateFrame(frame);
    if (sizeErr !== null) {
      return sizeErr;
    }
    this.nextRequestId += 1;
    let rawResponse: string;
    try {
      rawResponse = this.transport.handleMcpRequest(frame);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "MCP transport threw an exception";
      return protocolError(MCP_RPC_ERROR_CODES.INTERNAL_ERROR, msg);
    }
    return this.codec.decodeToolCallResponse(rawResponse, requestId, isValidPayload);
  }
}
