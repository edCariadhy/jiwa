import {
  STUDIO_RENDER_MAX_OUTPUT_BYTES,
  StudioRenderErrorVO,
  type StudioRenderError,
  type StudioRenderProvider,
  type StudioRenderRequest,
  type StudioRenderResult,
} from "../../contracts";
import type { StudioRenderPort } from "../domain/ports";
import { StudioRenderEndpointVO, StudioRenderPolicy, scrubStudioRenderSecret } from "../domain/studioRenderPolicy";

const CHUNK_SIZE = 8192;
const MAX_ERROR_BODY_BYTES = 4096;
const DEFAULT_POLL_DELAY_MS = 500;
export const STUDIO_RENDER_MAX_POLLS = 12;

const PENDING_STATUSES = new Set(["starting", "processing", "queued"]);
const FAILED_STATUSES = new Set(["failed", "canceled", "cancelled"]);
const REJECTED_MIMES = new Set([
  "text/html", "image/svg+xml", "application/javascript",
  "text/javascript", "application/xhtml+xml", "text/plain", "application/json",
]);
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3",
  "audio/ogg", "audio/flac", "audio/mp4", "audio/aac", "audio/webm",
]);
const DANGEROUS_PREFIXES = ["<!doctype", "<html", "<svg", "<script"];

export interface BuiltPrimaryRequest {
  readonly url: string; readonly headers: Readonly<Record<string, string>>;
  readonly body: string; readonly credentials: "omit"; readonly referrerPolicy: "no-referrer";
}
export type BuildRenderRequestResult =
  | { readonly ok: true; readonly request: BuiltPrimaryRequest }
  | { readonly ok: false; readonly error: StudioRenderError };
export type ParsedProviderPayload =
  | { readonly kind: "pending"; readonly pollUrl: string }
  | { readonly kind: "audio-url"; readonly url: string; readonly filenameHint?: string }
  | { readonly kind: "audio-base64"; readonly base64: string; readonly mimeType: string; readonly filenameHint?: string }
  | { readonly kind: "error"; readonly error: StudioRenderError };
export type DecodeAudioResult =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly error: StudioRenderError };
export type VerifiedAudioResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly mimeType: string }
  | { readonly ok: false; readonly error: StudioRenderError };
export interface ByokStudioRenderAdapterOptions { readonly pollDelayMs?: number; }

const makeErr = (stage: StudioRenderError["stage"], code: string, message: string): StudioRenderError =>
  StudioRenderErrorVO.create(stage, code, message).toDTO();
const fail = (stage: StudioRenderError["stage"], code: string, message: string) =>
  ({ ok: false as const, error: makeErr(stage, code, message) });
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const asStr = (v: unknown): string | null =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : null;

function parseDataUri(raw: string): { readonly base64: string; readonly mimeType: string } | null {
  const m = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(raw);
  const mime = m?.[1]?.trim().toLowerCase();
  const base64 = m?.[2];
  return mime && base64 ? { mimeType: mime, base64 } : null;
}

function normalizeAudioMime(rawContentType: string): string {
  const base = (rawContentType.split(";")[0] ?? "").trim().toLowerCase();
  if (base === "audio/x-wav" || base === "audio/wave") return "audio/wav";
  return base === "audio/mp3" ? "audio/mpeg" : base;
}

function sniffAudioMagic(bytes: Uint8Array): string | null {
  const b0 = bytes[0] ?? -1, b1 = bytes[1] ?? -1, b2 = bytes[2] ?? -1, b3 = bytes[3] ?? -1;
  if (bytes.byteLength >= 12 && b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) return "audio/wav";
  if (bytes.byteLength >= 3 && b0 === 0x49 && b1 === 0x44 && b2 === 0x33) return "audio/mpeg";
  if (bytes.byteLength >= 2 && b0 === 0xff && (b1 & 0xe0) === 0xe0) return "audio/mpeg";
  if (bytes.byteLength >= 4 && b0 === 0x4f && b1 === 0x67 && b2 === 0x67 && b3 === 0x53) return "audio/ogg";
  if (bytes.byteLength >= 4 && b0 === 0x66 && b1 === 0x4c && b2 === 0x61 && b3 === 0x43) return "audio/flac";
  return null;
}

function hasDangerousMarkupPrefix(bytes: Uint8Array): boolean {
  let text = "";
  for (let i = 0; i < Math.min(bytes.byteLength, 32); i += 1) text += String.fromCharCode(bytes[i] ?? 0);
  const head = text.trimStart().toLowerCase();
  return DANGEROUS_PREFIXES.some((prefix) => head.startsWith(prefix));
}

function extractAudioOutcome(raw: string, fallbackMime: string, filenameHint?: string): ParsedProviderPayload {
  const dataUri = parseDataUri(raw);
  if (dataUri) return { kind: "audio-base64", base64: dataUri.base64, mimeType: dataUri.mimeType, filenameHint };
  if (fallbackMime) return { kind: "audio-base64", base64: raw, mimeType: fallbackMime, filenameHint };
  return { kind: "audio-url", url: raw, filenameHint };
}

function extractProviderError(record: Record<string, unknown>, apiKey: string): string | null {
  const rawErr = record.error ?? record.detail;
  const direct = asStr(rawErr);
  if (direct) return scrubStudioRenderSecret(direct, apiKey);
  const nested = isRecord(rawErr) ? (asStr(rawErr.message) ?? asStr(rawErr.detail)) : null;
  return nested ? scrubStudioRenderSecret(nested, apiKey) : null;
}

function resolveCandidateAudioField(provider: StudioRenderProvider, record: Record<string, unknown>): string | null {
  if (provider === "replicate") {
    const out = record.output;
    return Array.isArray(out) ? asStr(out.find((item) => typeof item === "string")) : asStr(out);
  }
  const cands = provider === "fal"
    ? [isRecord(record.audio) ? record.audio.url : null, isRecord(record.audio_file) ? record.audio_file.url : null, record.output]
    : [record.audio_url, isRecord(record.audio) ? record.audio.url : null, record.output];
  for (const cand of cands) {
    const s = asStr(cand);
    if (s) return s;
  }
  return null;
}

function buildAuthHeader(provider: StudioRenderProvider, apiKey: string): string | null {
  const key = apiKey.trim();
  if (!key) return null;
  return provider === "replicate" ? `Token ${key}` : provider === "fal" ? `Key ${key}` : `Bearer ${key}`;
}

export class StudioRenderWireCodec {
  static encodeWavToBase64DataUri(wavBytes: Uint8Array): string {
    let binary = "";
    for (let i = 0; i < wavBytes.byteLength; i += CHUNK_SIZE) {
      let chunk = "";
      for (let j = i; j < Math.min(i + CHUNK_SIZE, wavBytes.byteLength); j += 1) chunk += String.fromCharCode(wavBytes[j] ?? 0);
      binary += chunk;
    }
    return `data:audio/wav;base64,${btoa(binary)}`;
  }

  static buildPrimaryRequest(req: StudioRenderRequest): BuildRenderRequestResult {
    const validationErr = StudioRenderPolicy.validateRequest(req);
    if (validationErr !== null) return { ok: false, error: validationErr };
    const parsedUrl = StudioRenderEndpointVO.parse(req.config.endpointUrl);
    if (!parsedUrl.ok) return { ok: false, error: parsedUrl.error };

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const auth = buildAuthHeader(req.config.provider, req.config.apiKey);
    if (auth !== null) headers.Authorization = auth;
    if (req.config.provider === "replicate") headers.Prefer = "wait=60";

    const dataUri = StudioRenderWireCodec.encodeWavToBase64DataUri(req.wavBytes);
    const model = req.config.model?.trim() ?? "";
    const prompt = req.stylePrompt.trim();
    const payload = req.config.provider === "replicate"
      ? { input: { prompt, audio: dataUri }, ...(model ? { version: model } : {}) }
      : req.config.provider === "fal"
        ? { prompt, audio_url: dataUri, ...(model ? { model } : {}) }
        : { prompt, audio_data_uri: dataUri, sample_rate: req.sampleRate, duration_sec: req.durationSec, ...(model ? { model } : {}) };

    return {
      ok: true,
      request: Object.freeze({
        url: parsedUrl.value.normalizedUrl, headers: Object.freeze(headers),
        body: JSON.stringify(payload), credentials: "omit", referrerPolicy: "no-referrer",
      }),
    };
  }
  static parseJsonOutcome(provider: StudioRenderProvider, payload: unknown, apiKey: string): ParsedProviderPayload {
    if (!isRecord(payload)) return { kind: "error", error: makeErr("response", "ErrInvalidProviderResponse", "Provider returned an invalid JSON response.") };
    const status = asStr(payload.status)?.toLowerCase() ?? "";
    if (provider === "replicate" && PENDING_STATUSES.has(status)) {
      const pollUrl = isRecord(payload.urls) ? asStr(payload.urls.get) : null;
      return pollUrl ? { kind: "pending", pollUrl } : { kind: "error", error: makeErr("response", "ErrMissingPollUrl", "Provider response is pending without a poll URL.") };
    }
    const providerErr = extractProviderError(payload, apiKey);
    if (FAILED_STATUSES.has(status) || providerErr !== null) return { kind: "error", error: makeErr("response", "ErrProviderFailure", providerErr ?? "Studio render provider reported failure.") };
    const filenameHint = asStr(payload.filename) ?? asStr(payload.file_name) ?? undefined;
    const b64 = asStr(payload.audio_base64) ?? asStr(payload.audioBase64);
    if (b64) return extractAudioOutcome(b64, asStr(payload.mime_type) ?? asStr(payload.content_type) ?? "audio/wav", filenameHint);
    const candidate = resolveCandidateAudioField(provider, payload);
    return candidate ? extractAudioOutcome(candidate, "", filenameHint) : { kind: "error", error: makeErr("response", "ErrMissingAudioOutput", "Provider response did not include audio output.") };
  }
  static validateSameOriginPollUrl(pollUrl: string, endpointUrl: string): StudioRenderError | null {
    const endpoint = StudioRenderEndpointVO.parse(endpointUrl);
    if (!endpoint.ok) return endpoint.error;
    if (!StudioRenderEndpointVO.parse(pollUrl).ok || !endpoint.value.isSameOriginAs(pollUrl)) {
      return makeErr("response", "ErrPollCrossOrigin", "Polling URL origin must match the configured endpoint origin.");
    }
    return null;
  }
  static validateSecondaryAudioUrl(assetUrl: string): StudioRenderError | null {
    return StudioRenderEndpointVO.parse(assetUrl).ok ? null : makeErr("response", "ErrUnsafeAudioUrl", "Returned audio URL must use HTTPS or loopback HTTP without credentials.");
  }
  static decodeBoundedBase64Audio(base64: string, maxBytes = STUDIO_RENDER_MAX_OUTPUT_BYTES): DecodeAudioResult {
    const clean = base64.replace(/\s+/g, "");
    if (!clean) return fail("response", "ErrEmptyAudioOutput", "Returned audio payload is empty.");
    const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
    const estimated = Math.floor((clean.length * 3) / 4) - padding;
    if (estimated <= 0) return fail("response", "ErrEmptyAudioOutput", "Returned audio payload is empty.");
    if (estimated > maxBytes) return fail("response", "ErrOutputTooLarge", `Returned audio exceeds the ${maxBytes}-byte safety limit.`);
    try {
      const bin = atob(clean);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
      if (out.byteLength === 0) return fail("response", "ErrEmptyAudioOutput", "Returned audio payload is empty.");
      return out.byteLength > maxBytes ? fail("response", "ErrOutputTooLarge", `Returned audio exceeds the ${maxBytes}-byte safety limit.`) : { ok: true, bytes: out };
    } catch { return fail("response", "ErrInvalidAudioBase64", "Returned base64 audio payload could not be decoded."); }
  }
  static verifyAudioBytesAndMime(bytes: Uint8Array, rawContentType: string): VerifiedAudioResult {
    if (bytes.byteLength === 0) return fail("response", "ErrEmptyAudioOutput", "Returned audio payload is empty.");
    if (bytes.byteLength > STUDIO_RENDER_MAX_OUTPUT_BYTES) return fail("response", "ErrOutputTooLarge", `Returned audio exceeds the ${STUDIO_RENDER_MAX_OUTPUT_BYTES}-byte safety limit.`);
    const baseMime = normalizeAudioMime(rawContentType);
    if (REJECTED_MIMES.has(baseMime) || hasDangerousMarkupPrefix(bytes)) return fail("response", "ErrUnsupportedAudioMime", "Returned payload is not a supported audio format.");
    const sniffed = sniffAudioMagic(bytes);
    if (baseMime === "" || baseMime === "application/octet-stream") {
      return sniffed ? { ok: true, bytes, mimeType: sniffed } : fail("response", "ErrUnsupportedAudioMime", "Returned binary payload failed audio header verification.");
    }
    return ALLOWED_AUDIO_MIMES.has(baseMime) ? { ok: true, bytes, mimeType: sniffed ?? baseMime } : fail("response", "ErrUnsupportedAudioMime", `Unsupported audio MIME type: ${baseMime}`);
  }
  static mapFetchError(err: unknown, apiKey: string, signal?: AbortSignal): StudioRenderError {
    if (signal?.aborted || (typeof err === "object" && err !== null && (err as { name?: unknown }).name === "AbortError")) return makeErr("cancelled", "ErrRenderCancelled", "Studio render was cancelled.");
    return makeErr("network", "ErrRenderCorsOrOffline", scrubStudioRenderSecret(err instanceof Error && err.message ? err.message : "Network request failed (CORS or offline).", apiKey));
  }
  static mapHttpError(status: number, statusText: string, bodyText: string, apiKey: string, code = "ErrRenderHttp"): StudioRenderError {
    return makeErr("http", code, scrubStudioRenderSecret(`HTTP ${status}: ${bodyText.trim() || statusText.trim() || "Request failed"}`, apiKey));
  }
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<DecodeAudioResult> {
  const parsedLen = Number.parseInt(response.headers?.get("content-length") ?? "", 10);
  if (Number.isFinite(parsedLen) && parsedLen > maxBytes) return fail("response", "ErrOutputTooLarge", `Returned audio exceeds the ${maxBytes}-byte safety limit.`);
  if (!response.body || typeof response.body.getReader !== "function") {
    const buf = new Uint8Array(await response.arrayBuffer());
    return buf.byteLength > maxBytes ? fail("response", "ErrOutputTooLarge", `Returned audio exceeds the ${maxBytes}-byte safety limit.`) : { ok: true, bytes: buf };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return fail("response", "ErrOutputTooLarge", `Returned audio exceeds the ${maxBytes}-byte safety limit.`);
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock?.(); }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return { ok: true, bytes: merged };
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const res = await readBoundedBytes(response, maxBytes);
  return res.ok ? new TextDecoder("utf-8", { fatal: false }).decode(res.bytes) : "";
}

function waitWithAbort(delayMs: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (delayMs <= 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    const onAbort = () => { clearTimeout(timer); resolve(false); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(true); }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export class ByokStudioRenderAdapter implements StudioRenderPort {
  private readonly fetchImpl?: typeof fetch;
  private readonly pollDelayMs: number;

  public constructor(fetchImpl?: typeof fetch, options?: ByokStudioRenderAdapterOptions) {
    this.fetchImpl = fetchImpl;
    this.pollDelayMs = options?.pollDelayMs ?? DEFAULT_POLL_DELAY_MS;
  }

  public async renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult> {
    if (req.signal?.aborted) return fail("cancelled", "ErrRenderCancelled", "Studio render was cancelled.");
    const built = StudioRenderWireCodec.buildPrimaryRequest(req);
    if (!built.ok) return { ok: false, error: built.error };
    const fetcher = this.fetchImpl ?? globalThis.fetch;
    try {
      const response = await fetcher(built.request.url, {
        method: "POST", headers: { ...built.request.headers }, body: built.request.body,
        credentials: built.request.credentials, referrerPolicy: built.request.referrerPolicy, signal: req.signal,
      });
      return await this.handlePrimaryResponse(response, built.request, req, fetcher);
    } catch (err: unknown) {
      return { ok: false, error: StudioRenderWireCodec.mapFetchError(err, req.config.apiKey, req.signal) };
    }
  }
  private async handlePrimaryResponse(response: Response, built: BuiltPrimaryRequest, req: StudioRenderRequest, fetcher: typeof fetch): Promise<StudioRenderResult> {
    if (!response.ok) return { ok: false, error: StudioRenderWireCodec.mapHttpError(response.status, response.statusText, await readBoundedText(response, MAX_ERROR_BODY_BYTES), req.config.apiKey) };
    const contentType = response.headers?.get("content-type") ?? "";
    const baseMime = normalizeAudioMime(contentType);
    if (baseMime.startsWith("audio/") || baseMime === "application/octet-stream") return this.verifyResponseAudio(response, contentType, req.config.provider);
    return this.parseAndResolveJson(response, built, req, fetcher, 0);
  }
  private async parseAndResolveJson(response: Response, built: BuiltPrimaryRequest, req: StudioRenderRequest, fetcher: typeof fetch, pollCount: number): Promise<StudioRenderResult> {
    let parsed: unknown;
    try { parsed = JSON.parse(await readBoundedText(response, STUDIO_RENDER_MAX_OUTPUT_BYTES)); }
    catch { return fail("response", "ErrInvalidProviderResponse", "Provider returned malformed JSON."); }
    return this.resolveOutcome(StudioRenderWireCodec.parseJsonOutcome(req.config.provider, parsed, req.config.apiKey), built, req, fetcher, pollCount);
  }
  private async resolveOutcome(outcome: ParsedProviderPayload, built: BuiltPrimaryRequest, req: StudioRenderRequest, fetcher: typeof fetch, pollCount: number): Promise<StudioRenderResult> {
    if (outcome.kind === "error") return { ok: false, error: outcome.error };
    if (outcome.kind === "audio-base64") {
      const decoded = StudioRenderWireCodec.decodeBoundedBase64Audio(outcome.base64, STUDIO_RENDER_MAX_OUTPUT_BYTES);
      if (!decoded.ok) return { ok: false, error: decoded.error };
      const verified = StudioRenderWireCodec.verifyAudioBytesAndMime(decoded.bytes, outcome.mimeType);
      if (!verified.ok) return { ok: false, error: verified.error };
      return { ok: true, audioBytes: verified.bytes, mimeType: verified.mimeType, provider: req.config.provider, filenameHint: outcome.filenameHint };
    }
    return outcome.kind === "audio-url" ? this.fetchAudioAsset(outcome.url, outcome.filenameHint, req, fetcher) : this.pollUntilComplete(outcome.pollUrl, built, req, fetcher, pollCount);
  }
  private async pollUntilComplete(pollUrl: string, built: BuiltPrimaryRequest, req: StudioRenderRequest, fetcher: typeof fetch, pollCount: number): Promise<StudioRenderResult> {
    const originErr = StudioRenderWireCodec.validateSameOriginPollUrl(pollUrl, built.url);
    if (originErr !== null) return { ok: false, error: originErr };
    if (pollCount >= STUDIO_RENDER_MAX_POLLS) return fail("response", "ErrAsyncStillPending", `Studio render is still processing after ${STUDIO_RENDER_MAX_POLLS} status checks. Retry shortly.`);
    if (!(await waitWithAbort(this.pollDelayMs, req.signal))) return fail("cancelled", "ErrRenderCancelled", "Studio render was cancelled.");
    const headers: Record<string, string> = built.headers.Authorization ? { Authorization: built.headers.Authorization } : {};
    const response = await fetcher(pollUrl, { method: "GET", headers, credentials: "omit", referrerPolicy: "no-referrer", signal: req.signal });
    if (!response.ok) return { ok: false, error: StudioRenderWireCodec.mapHttpError(response.status, response.statusText, await readBoundedText(response, MAX_ERROR_BODY_BYTES), req.config.apiKey) };
    return this.parseAndResolveJson(response, built, req, fetcher, pollCount + 1);
  }
  private async fetchAudioAsset(assetUrl: string, filenameHint: string | undefined, req: StudioRenderRequest, fetcher: typeof fetch): Promise<StudioRenderResult> {
    const urlErr = StudioRenderWireCodec.validateSecondaryAudioUrl(assetUrl);
    if (urlErr !== null) return { ok: false, error: urlErr };
    const response = await fetcher(assetUrl, { method: "GET", credentials: "omit", referrerPolicy: "no-referrer", signal: req.signal });
    if (!response.ok) return { ok: false, error: StudioRenderWireCodec.mapHttpError(response.status, response.statusText, await readBoundedText(response, MAX_ERROR_BODY_BYTES), req.config.apiKey, "ErrAudioDownloadHttp") };
    return this.verifyResponseAudio(response, response.headers?.get("content-type") ?? "", req.config.provider, filenameHint);
  }
  private async verifyResponseAudio(response: Response, contentType: string, provider: StudioRenderProvider, filenameHint?: string): Promise<StudioRenderResult> {
    const read = await readBoundedBytes(response, STUDIO_RENDER_MAX_OUTPUT_BYTES);
    if (!read.ok) return { ok: false, error: read.error };
    const verified = StudioRenderWireCodec.verifyAudioBytesAndMime(read.bytes, contentType);
    if (!verified.ok) return { ok: false, error: verified.error };
    return { ok: true, audioBytes: verified.bytes, mimeType: verified.mimeType, provider, filenameHint };
  }
}
