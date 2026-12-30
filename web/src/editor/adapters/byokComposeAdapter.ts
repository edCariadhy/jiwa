import {
  AgentErrorVO,
  type AgentByokComposeRequest,
  type AgentValidationError,
  type ByokComposeResult,
  type ByokProtocol,
  type ByokProviderConfig,
} from "../../contracts";
import { AgentBridgePolicy } from "../domain/agentBridgePolicy";

export interface BuiltByokRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly credentials: "omit";
  readonly referrerPolicy: "no-referrer";
}

export type BuildByokRequestResult =
  | { readonly ok: true; readonly request: BuiltByokRequest }
  | { readonly ok: false; readonly error: AgentValidationError };

export type ExtractByokReplyResult =
  | { readonly ok: true; readonly replyText: string }
  | { readonly ok: false; readonly error: AgentValidationError };

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ANTHROPIC_API_VERSION = "2023-06-01";
const ANTHROPIC_MAX_TOKENS = 4096;

function isLoopbackEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function scrubSecret(text: string, apiKey: string): string {
  const key = apiKey.trim();
  if (key.length < 4) return text;
  return text.split(key).join("[REDACTED]");
}

function bridgeErr(code: string, message: string): AgentValidationError {
  return AgentErrorVO.create("bridge", code, message).toDTO();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Pure wire-framing codec for opt-in browser-local BYOK requests.
 * Enforces endpoint scheme allowlist, header-only auth, credentials: "omit", and secret scrubbing.
 */
export class ByokWireCodec {
  public static buildRequest(promptText: string, config: ByokProviderConfig): BuildByokRequestResult {
    const urlErr = AgentBridgePolicy.validateByokEndpointUrl(config.endpointUrl);
    if (urlErr) return { ok: false, error: urlErr };

    const url = config.endpointUrl.trim();
    const model = config.model.trim();
    const apiKey = config.apiKey.trim();

    if (model.length === 0) {
      return {
        ok: false,
        error: AgentErrorVO.create("parse", "ErrMissingByokModel", "Enter a model name before sending.").toDTO(),
      };
    }

    if (apiKey.length === 0 && !isLoopbackEndpoint(url)) {
      return {
        ok: false,
        error: AgentErrorVO.create("parse", "ErrMissingByokKey", "Enter an API key before sending to a remote endpoint.").toDTO(),
      };
    }

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    let body: unknown;

    switch (config.protocol) {
      case "openai-compatible":
        if (apiKey.length > 0) headers.Authorization = `Bearer ${apiKey}`;
        body = {
          model,
          messages: [{ role: "user", content: promptText }],
          temperature: 0,
        };
        break;
      case "gemini":
        if (apiKey.length > 0) headers["x-goog-api-key"] = apiKey;
        body = {
          contents: [{ role: "user", parts: [{ text: promptText }] }],
        };
        break;
      case "anthropic":
        if (apiKey.length > 0) headers["x-api-key"] = apiKey;
        headers["anthropic-version"] = ANTHROPIC_API_VERSION;
        headers["anthropic-dangerous-direct-browser-access"] = "true";
        body = {
          model,
          max_tokens: ANTHROPIC_MAX_TOKENS,
          messages: [{ role: "user", content: promptText }],
        };
        break;
    }

    return {
      ok: true,
      request: {
        url,
        headers: Object.freeze(headers),
        body: JSON.stringify(body),
        credentials: "omit",
        referrerPolicy: "no-referrer",
      },
    };
  }

  public static extractReplyText(protocol: ByokProtocol, payload: unknown): ExtractByokReplyResult {
    if (!isRecord(payload)) {
      return { ok: false, error: bridgeErr("ErrByokResponseShape", "Provider response was not a JSON object.") };
    }

    if (protocol === "openai-compatible") {
      const choices = payload.choices;
      const first = Array.isArray(choices) ? choices[0] : undefined;
      const message = isRecord(first) ? first.message : undefined;
      const content = isRecord(message) ? message.content : undefined;
      if (typeof content === "string" && content.trim().length > 0) {
        return { ok: true, replyText: content };
      }
      return { ok: false, error: bridgeErr("ErrByokResponseShape", "Missing choices[0].message.content in response.") };
    }

    if (protocol === "gemini") {
      const candidates = payload.candidates;
      const first = Array.isArray(candidates) ? candidates[0] : undefined;
      const content = isRecord(first) ? first.content : undefined;
      const parts = isRecord(content) ? content.parts : undefined;
      const firstPart = Array.isArray(parts) ? parts[0] : undefined;
      const text = isRecord(firstPart) ? firstPart.text : undefined;
      if (typeof text === "string" && text.trim().length > 0) {
        return { ok: true, replyText: text };
      }
      return { ok: false, error: bridgeErr("ErrByokResponseShape", "Missing candidates[0].content.parts[0].text in response.") };
    }

    const content = payload.content;
    const first = Array.isArray(content) ? content[0] : undefined;
    const text = isRecord(first) ? first.text : undefined;
    if (typeof text === "string" && text.trim().length > 0) {
      return { ok: true, replyText: text };
    }
    return { ok: false, error: bridgeErr("ErrByokResponseShape", "Missing content[0].text in response.") };
  }

  public static mapFetchError(err: unknown, apiKey: string): AgentValidationError {
    if (err instanceof Error && err.name === "AbortError") {
      return bridgeErr("ErrByokAborted", "BYOK request was cancelled.");
    }
    if (err instanceof TypeError) {
      const detail = scrubSecret(err.message || "Network or CORS failure", apiKey);
      return bridgeErr(
        "ErrByokCorsOrOffline",
        `Browser request failed (${detail}). Check CORS/network settings or use Copy Prompt + Paste & Apply instead.`,
      );
    }
    const raw = err instanceof Error ? err.message : String(err);
    const detail = scrubSecret(raw || "Request failed", apiKey);
    return bridgeErr(
      "ErrByokNetwork",
      `BYOK request error (${detail}). You can fall back to Copy Prompt + Paste & Apply.`,
    );
  }

  public static mapHttpError(status: number, statusText: string, bodyText: string, apiKey: string): AgentValidationError {
    const safeStatusText = scrubSecret(statusText || "HTTP Error", apiKey);
    const snippet = scrubSecret(bodyText.trim().slice(0, 180), apiKey);
    const suffix = snippet.length > 0 ? `: ${snippet}` : "";
    return bridgeErr("ErrByokHttp", `Provider returned HTTP ${status} (${safeStatusText})${suffix}`);
  }
}

/**
 * Browser-local opt-in BYOK sender. Never initiates network requests on construction or idle state.
 */
export class ByokComposeAdapter {
  private readonly fetchImpl: typeof fetch;

  public constructor(fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  public async compose(req: AgentByokComposeRequest): Promise<ByokComposeResult> {
    const built = ByokWireCodec.buildRequest(req.promptText, req.config);
    if (!built.ok) return built;

    let response: Response;
    try {
      response = await this.fetchImpl(built.request.url, {
        method: "POST",
        headers: { ...built.request.headers },
        body: built.request.body,
        credentials: built.request.credentials,
        referrerPolicy: built.request.referrerPolicy,
        signal: req.signal,
      });
    } catch (err: unknown) {
      return { ok: false, error: ByokWireCodec.mapFetchError(err, req.config.apiKey) };
    }

    if (!response.ok) {
      let bodyText = "";
      try {
        bodyText = await response.text();
      } catch {
        bodyText = "";
      }
      return {
        ok: false,
        error: ByokWireCodec.mapHttpError(response.status, response.statusText, bodyText, req.config.apiKey),
      };
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Invalid JSON response";
      return { ok: false, error: bridgeErr("ErrByokResponseJson", `Could not parse provider JSON: ${scrubSecret(msg, req.config.apiKey)}`) };
    }

    return ByokWireCodec.extractReplyText(req.config.protocol, payload);
  }
}
