import { STUDIO_RENDER_PROVIDERS, StudioRenderBoundsVO, StudioRenderErrorVO } from "../../contracts";
import type { StudioRenderAuditionTrack, StudioRenderConfig, StudioRenderError, StudioRenderProvider, StudioRenderRequest } from "../../contracts";
import { BaseSpec } from "./specifications";

export type StudioRenderPhase = "idle" | "exporting-wav" | "rendering" | "ready" | "error" | "cancelled" | "disposed";

export interface StudioRenderState {
  readonly phase: StudioRenderPhase;
  readonly requestToken: number;
  readonly auditionTrack: StudioRenderAuditionTrack;
  readonly isPlayingStudioAudio: boolean;
  readonly error: StudioRenderError | null;
  readonly renderedRevision: ScoreRevisionFingerprint | null;
  readonly isStale: boolean;
  readonly renderedProvider: StudioRenderProvider | null;
  readonly renderedMimeType: string | null;
  readonly renderedFilenameHint: string | null;
}

export type StudioRenderEffect =
  | { readonly type: "ExportScoreWav"; readonly requestToken: number; readonly config: StudioRenderConfig; readonly stylePrompt: string; readonly scoreRevision: ScoreRevisionFingerprint }
  | { readonly type: "InvokeStudioRender"; readonly requestToken: number; readonly request: Omit<StudioRenderRequest, "signal"> }
  | { readonly type: "AbortInFlight" }
  | { readonly type: "StopScoreSamples" }
  | { readonly type: "StartStudioAudio" }
  | { readonly type: "PauseStudioAudio" }
  | { readonly type: "RevokeAudioUrl" };

export interface StudioRenderTransition {
  readonly state: StudioRenderState;
  readonly effects: readonly StudioRenderEffect[];
}

export type StudioRenderCommand =
  | { readonly type: "StartRender"; readonly config: StudioRenderConfig; readonly stylePrompt: string; readonly scoreRevision: ScoreRevisionFingerprint }
  | { readonly type: "WavExported"; readonly requestToken: number; readonly config: StudioRenderConfig; readonly stylePrompt: string; readonly wavBytes: Uint8Array; readonly sampleRate: number; readonly durationSec: number }
  | { readonly type: "WavExportFailed"; readonly requestToken: number; readonly error: StudioRenderError }
  | { readonly type: "RenderSucceeded"; readonly requestToken: number; readonly provider: StudioRenderProvider; readonly mimeType: string; readonly filenameHint?: string; readonly renderedRevision: ScoreRevisionFingerprint; readonly currentRevision?: ScoreRevisionFingerprint }
  | { readonly type: "RenderFailed"; readonly requestToken: number; readonly error: StudioRenderError; readonly apiKey: string }
  | { readonly type: "CancelRender" }
  | { readonly type: "SelectAuditionTrack"; readonly track: StudioRenderAuditionTrack }
  | { readonly type: "PlayStudioAudio" }
  | { readonly type: "PauseStudioAudio" }
  | { readonly type: "StudioAudioEnded" }
  | { readonly type: "ScoreSamplesStarted" }
  | { readonly type: "ScoreRevisionChanged"; readonly currentRevision: ScoreRevisionFingerprint }
  | { readonly type: "LeaveArrangeOrUnloadScore" }
  | { readonly type: "Dispose" };

export type EndpointParseResult =
  | { readonly ok: true; readonly value: StudioRenderEndpointVO }
  | { readonly ok: false; readonly error: StudioRenderError };

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const AUTH_HEADER_REGEX = /Authorization:\s*(Token|Key|Bearer)\s+\S+/gi;
const REDACTED_TOKEN = "[REDACTED]";

const validationError = (code: string, message: string): StudioRenderError =>
  StudioRenderErrorVO.create("validation", code, message).toDTO();

function tryParseUrl(rawUrl: string): URL | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (trimmed === "") return null;
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

export class StudioRenderEndpointVO {
  readonly normalizedUrl: string;
  readonly protocol: "https:" | "http:";
  readonly hostname: string;
  readonly origin: string;

  private constructor(parsed: URL) {
    this.normalizedUrl = parsed.toString();
    this.protocol = parsed.protocol === "http:" ? "http:" : "https:";
    this.hostname = parsed.hostname.toLowerCase();
    this.origin = parsed.origin;
    Object.freeze(this);
  }

  static parse(rawUrl: string): EndpointParseResult {
    const parsed = tryParseUrl(rawUrl);
    if (!parsed || !parsed.hostname) {
      return { ok: false, error: validationError("ErrInvalidEndpointUrl", "Endpoint URL is empty or invalid") };
    }
    if (parsed.username.length > 0 || parsed.password.length > 0) {
      return { ok: false, error: validationError("ErrEndpointCredentialsForbidden", "Endpoint URL must not contain embedded credentials") };
    }
    if (parsed.protocol === "https:") return { ok: true, value: new StudioRenderEndpointVO(parsed) };
    if (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
      return { ok: true, value: new StudioRenderEndpointVO(parsed) };
    }
    return { ok: false, error: validationError("ErrUnsafeEndpointScheme", "Endpoint must use HTTPS or loopback HTTP") };
  }

  isLoopback(): boolean {
    return LOOPBACK_HOSTS.has(this.hostname);
  }

  requiresApiKey(): boolean {
    return !this.isLoopback();
  }

  isSameOriginAs(otherRawUrl: string): boolean {
    const other = tryParseUrl(otherRawUrl);
    if (!other || other.username.length > 0 || other.password.length > 0) return false;
    return this.origin !== "null" && other.origin === this.origin;
  }
}

export class ScoreRevisionFingerprint {
  readonly historyRevision: number;
  readonly scoreRef: unknown;

  private constructor(historyRevision: number, scoreRef: unknown) {
    this.historyRevision = historyRevision;
    this.scoreRef = scoreRef;
    Object.freeze(this);
  }

  static of(historyRevision: number, scoreRef: unknown): ScoreRevisionFingerprint {
    return new ScoreRevisionFingerprint(historyRevision, scoreRef);
  }

  equals(other: ScoreRevisionFingerprint | null): boolean {
    if (other === null) return false;
    return this.historyRevision === other.historyRevision && this.scoreRef === other.scoreRef;
  }

  isStaleAgainst(current: ScoreRevisionFingerprint): boolean {
    return !this.equals(current);
  }
}

export class IsValidStudioRenderEndpointSpec extends BaseSpec<string> {
  public isSatisfiedBy(candidate: string): boolean {
    return StudioRenderEndpointVO.parse(candidate).ok;
  }
}

export class CanSelectStudioTrackSpec extends BaseSpec<{
  readonly phase: StudioRenderPhase;
  readonly track: StudioRenderAuditionTrack;
}> {
  public isSatisfiedBy(candidate: { readonly phase: StudioRenderPhase; readonly track: StudioRenderAuditionTrack }): boolean {
    return candidate.track === "score-samples" || candidate.phase === "ready";
  }
}

const CAN_SELECT_TRACK_SPEC = new CanSelectStudioTrackSpec();

export function scrubStudioRenderSecret(text: string, apiKey: string): string {
  let scrubbed = text.replace(AUTH_HEADER_REGEX, `Authorization: $1 ${REDACTED_TOKEN}`);
  const trimmedKey = apiKey.trim();
  if (trimmedKey.length < 4) return scrubbed;
  scrubbed = scrubbed.split(trimmedKey).join(REDACTED_TOKEN);
  const encodedKey = encodeURIComponent(trimmedKey);
  if (encodedKey !== trimmedKey && encodedKey.length >= 4) {
    scrubbed = scrubbed.split(encodedKey).join(REDACTED_TOKEN);
  }
  return scrubbed;
}

const hasInFlightRender = (phase: StudioRenderPhase): boolean =>
  phase === "exporting-wav" || phase === "rendering";

const noop = (state: StudioRenderState): StudioRenderTransition => ({ state, effects: [] });

function resetState(phase: StudioRenderPhase, requestToken: number): StudioRenderState {
  return Object.freeze({
    phase, requestToken, auditionTrack: "score-samples", isPlayingStudioAudio: false,
    error: null, renderedRevision: null, isStale: false,
    renderedProvider: null, renderedMimeType: null, renderedFilenameHint: null,
  });
}

function collectCleanupEffects(state: StudioRenderState, revokeReady: boolean): StudioRenderEffect[] {
  const effects: StudioRenderEffect[] = [];
  if (hasInFlightRender(state.phase)) effects.push({ type: "AbortInFlight" });
  if (state.isPlayingStudioAudio) effects.push({ type: "PauseStudioAudio" });
  if (revokeReady && state.phase === "ready") effects.push({ type: "RevokeAudioUrl" });
  return effects;
}

function reduceStartRender(
  state: StudioRenderState,
  cmd: Extract<StudioRenderCommand, { readonly type: "StartRender" }>,
): StudioRenderTransition {
  const preflightErr = StudioRenderPolicy.validateConfigAndPrompt(cmd.config, cmd.stylePrompt);
  if (preflightErr !== null) {
    const inFlight = hasInFlightRender(state.phase);
    return {
      state: Object.freeze({
        ...state, phase: "error", requestToken: inFlight ? state.requestToken + 1 : state.requestToken,
        auditionTrack: "score-samples", isPlayingStudioAudio: false, error: preflightErr,
      }),
      effects: collectCleanupEffects(state, false),
    };
  }
  const nextToken = state.requestToken + 1;
  const effects = collectCleanupEffects(state, true);
  effects.push({ type: "ExportScoreWav", requestToken: nextToken, config: cmd.config, stylePrompt: cmd.stylePrompt, scoreRevision: cmd.scoreRevision });
  return { state: resetState("exporting-wav", nextToken), effects };
}

function reduceWavExported(
  state: StudioRenderState,
  cmd: Extract<StudioRenderCommand, { readonly type: "WavExported" }>,
): StudioRenderTransition {
  if (state.phase !== "exporting-wav" || cmd.requestToken !== state.requestToken) return noop(state);
  const wavErr = StudioRenderPolicy.validateWavPayload(cmd.wavBytes, cmd.durationSec, cmd.sampleRate);
  if (wavErr !== null) {
    return { state: Object.freeze({ ...state, phase: "error", error: wavErr }), effects: [] };
  }
  const request: Omit<StudioRenderRequest, "signal"> = {
    wavBytes: cmd.wavBytes, sampleRate: cmd.sampleRate, durationSec: cmd.durationSec,
    stylePrompt: cmd.stylePrompt, config: cmd.config,
  };
  return {
    state: Object.freeze({ ...state, phase: "rendering", error: null }),
    effects: [{ type: "InvokeStudioRender", requestToken: cmd.requestToken, request }],
  };
}

function reduceRenderSucceeded(
  state: StudioRenderState,
  cmd: Extract<StudioRenderCommand, { readonly type: "RenderSucceeded" }>,
): StudioRenderTransition {
  if (state.phase !== "rendering" || cmd.requestToken !== state.requestToken) return noop(state);
  const currentRev = cmd.currentRevision ?? cmd.renderedRevision;
  return {
    state: Object.freeze({
      ...state, phase: "ready", auditionTrack: "score-samples", isPlayingStudioAudio: false, error: null,
      renderedRevision: cmd.renderedRevision, isStale: cmd.renderedRevision.isStaleAgainst(currentRev),
      renderedProvider: cmd.provider, renderedMimeType: cmd.mimeType, renderedFilenameHint: cmd.filenameHint ?? null,
    }),
    effects: [],
  };
}

function reduceSelectTrack(state: StudioRenderState, track: StudioRenderAuditionTrack): StudioRenderTransition {
  if (!CAN_SELECT_TRACK_SPEC.isSatisfiedBy({ phase: state.phase, track })) return noop(state);
  if (track === "studio-render") {
    return { state: Object.freeze({ ...state, auditionTrack: "studio-render" }), effects: [{ type: "StopScoreSamples" }] };
  }
  const effects: StudioRenderEffect[] = state.isPlayingStudioAudio ? [{ type: "PauseStudioAudio" }] : [];
  return { state: Object.freeze({ ...state, auditionTrack: "score-samples", isPlayingStudioAudio: false }), effects };
}

export class StudioRenderPolicy {
  static initialState(): StudioRenderState {
    return resetState("idle", 0);
  }

  static validateEndpointUrl(rawUrl: string): StudioRenderError | null {
    const parsed = StudioRenderEndpointVO.parse(rawUrl);
    return parsed.ok ? null : parsed.error;
  }

  static validateConfigAndPrompt(config: StudioRenderConfig, stylePrompt: string): StudioRenderError | null {
    if (!(STUDIO_RENDER_PROVIDERS as readonly string[]).includes(config.provider)) {
      return validationError("ErrUnsupportedProvider", `Unsupported provider: ${config.provider}`);
    }
    const parsed = StudioRenderEndpointVO.parse(config.endpointUrl);
    if (!parsed.ok) return parsed.error;
    const trimmedPrompt = stylePrompt.trim();
    if (trimmedPrompt.length === 0) return validationError("ErrEmptyPrompt", "Style prompt is required");
    if (!StudioRenderBoundsVO.DEFAULT.isPromptValid(trimmedPrompt)) {
      return validationError("ErrPromptTooLong", `Style prompt exceeds ${StudioRenderBoundsVO.DEFAULT.maxPromptChars} characters`);
    }
    if (parsed.value.requiresApiKey() && config.apiKey.trim().length === 0) {
      return validationError("ErrMissingApiKey", "API key is required for remote endpoints");
    }
    return null;
  }

  static validateWavPayload(wavBytes: Uint8Array, durationSec: number, sampleRate: number): StudioRenderError | null {
    const b = StudioRenderBoundsVO.DEFAULT;
    if (wavBytes.byteLength < b.minWavBytes) return validationError("ErrWavTooSmall", `WAV payload must be at least ${b.minWavBytes} bytes`);
    if (wavBytes.byteLength > b.maxWavBytes) return validationError("ErrWavTooLarge", `WAV payload exceeds ${b.maxWavBytes} bytes`);
    if (!Number.isFinite(durationSec) || durationSec <= 0) return validationError("ErrInvalidDuration", "Audio duration must be a finite positive number");
    if (durationSec > b.maxDurationSec) return validationError("ErrDurationTooLong", `Audio duration exceeds ${b.maxDurationSec} seconds`);
    if (!b.isSampleRateValid(sampleRate)) return validationError("ErrInvalidSampleRate", `Sample rate must be an integer in [${b.minSampleRate}..${b.maxSampleRate}]`);
    return null;
  }

  static validateRequest(req: StudioRenderRequest): StudioRenderError | null {
    return StudioRenderPolicy.validateConfigAndPrompt(req.config, req.stylePrompt)
      ?? StudioRenderPolicy.validateWavPayload(req.wavBytes, req.durationSec, req.sampleRate);
  }

  static reduce(state: StudioRenderState, cmd: StudioRenderCommand): StudioRenderTransition {
    if (state.phase === "disposed") return noop(state);
    switch (cmd.type) {
      case "StartRender": return reduceStartRender(state, cmd);
      case "WavExported": return reduceWavExported(state, cmd);
      case "WavExportFailed":
        return state.phase === "exporting-wav" && cmd.requestToken === state.requestToken
          ? { state: Object.freeze({ ...state, phase: "error", error: StudioRenderErrorVO.create("export", cmd.error.code, cmd.error.message).toDTO() }), effects: [] }
          : noop(state);
      case "RenderSucceeded": return reduceRenderSucceeded(state, cmd);
      case "RenderFailed":
        return state.phase === "rendering" && cmd.requestToken === state.requestToken
          ? { state: Object.freeze({ ...state, phase: "error", error: StudioRenderErrorVO.create(cmd.error.stage, cmd.error.code, scrubStudioRenderSecret(cmd.error.message, cmd.apiKey)).toDTO() }), effects: [] }
          : noop(state);
      case "CancelRender":
        return hasInFlightRender(state.phase)
          ? { state: Object.freeze({ ...state, phase: "cancelled", requestToken: state.requestToken + 1, auditionTrack: "score-samples", isPlayingStudioAudio: false, error: null }), effects: [{ type: "AbortInFlight" }] }
          : noop(state);
      case "SelectAuditionTrack": return reduceSelectTrack(state, cmd.track);
      case "PlayStudioAudio":
        return state.phase === "ready"
          ? { state: Object.freeze({ ...state, auditionTrack: "studio-render", isPlayingStudioAudio: true }), effects: [{ type: "StopScoreSamples" }, { type: "StartStudioAudio" }] }
          : noop(state);
      case "PauseStudioAudio":
        return state.isPlayingStudioAudio ? { state: Object.freeze({ ...state, isPlayingStudioAudio: false }), effects: [{ type: "PauseStudioAudio" }] } : noop(state);
      case "StudioAudioEnded":
        return { state: Object.freeze({ ...state, isPlayingStudioAudio: false }), effects: [] };
      case "ScoreSamplesStarted":
        if (state.isPlayingStudioAudio) return { state: Object.freeze({ ...state, auditionTrack: "score-samples", isPlayingStudioAudio: false }), effects: [{ type: "PauseStudioAudio" }] };
        return state.auditionTrack === "score-samples" ? noop(state) : { state: Object.freeze({ ...state, auditionTrack: "score-samples" }), effects: [] };
      case "ScoreRevisionChanged":
        return state.phase === "ready" && state.renderedRevision !== null
          ? { state: Object.freeze({ ...state, isStale: state.renderedRevision.isStaleAgainst(cmd.currentRevision) }), effects: [] }
          : noop(state);
      case "LeaveArrangeOrUnloadScore":
        return { state: resetState("idle", state.requestToken + 1), effects: collectCleanupEffects(state, true) };
      case "Dispose":
        return { state: resetState("disposed", state.requestToken + 1), effects: [{ type: "AbortInFlight" }, { type: "PauseStudioAudio" }, { type: "RevokeAudioUrl" }] };
    }
  }
}
