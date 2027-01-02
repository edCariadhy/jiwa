export const STUDIO_RENDER_PROVIDERS = ["replicate", "fal", "custom"] as const;
export const STUDIO_RENDER_STORAGE_MODES = ["memory", "session", "local"] as const;
export const STUDIO_RENDER_AUDITION_TRACKS = ["score-samples", "studio-render"] as const;
export const STUDIO_RENDER_ERROR_STAGES = [
  "validation",
  "export",
  "network",
  "http",
  "response",
  "cancelled",
] as const;

export type StudioRenderProvider = (typeof STUDIO_RENDER_PROVIDERS)[number];
export type StudioRenderStorageMode = (typeof STUDIO_RENDER_STORAGE_MODES)[number];
export type StudioRenderAuditionTrack = (typeof STUDIO_RENDER_AUDITION_TRACKS)[number];
export type StudioRenderErrorStage = (typeof STUDIO_RENDER_ERROR_STAGES)[number];

export const STUDIO_RENDER_MIN_WAV_BYTES = 44;
export const STUDIO_RENDER_MAX_WAV_BYTES = 16 * 1024 * 1024;
export const STUDIO_RENDER_MAX_DURATION_SEC = 180;
export const STUDIO_RENDER_MAX_PROMPT_CHARS = 1000;
export const STUDIO_RENDER_MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
export const STUDIO_RENDER_MIN_SAMPLE_RATE = 8000;
export const STUDIO_RENDER_MAX_SAMPLE_RATE = 96000;

export interface StudioRenderConfig {
  readonly provider: StudioRenderProvider;
  readonly endpointUrl: string;
  readonly apiKey: string;
  readonly storageMode: StudioRenderStorageMode;
  readonly model?: string;
}

export interface StudioRenderRedactedConfig {
  readonly provider: StudioRenderProvider;
  readonly endpointHost: string;
  readonly storageMode: StudioRenderStorageMode;
  readonly hasApiKey: boolean;
  readonly model?: string;
}

export interface StudioRenderRequest {
  readonly wavBytes: Uint8Array;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly stylePrompt: string;
  readonly config: StudioRenderConfig;
  readonly signal?: AbortSignal;
}

export interface StudioRenderError {
  readonly stage: StudioRenderErrorStage;
  readonly code: string;
  readonly message: string;
}

export interface StudioRenderSuccess {
  readonly ok: true;
  readonly audioBytes: Uint8Array;
  readonly mimeType: string;
  readonly provider: StudioRenderProvider;
  readonly filenameHint?: string;
}

export interface StudioRenderFailure {
  readonly ok: false;
  readonly error: StudioRenderError;
}

export type StudioRenderResult = StudioRenderSuccess | StudioRenderFailure;

export interface StudioRenderBoundsInput {
  readonly minWavBytes: number;
  readonly maxWavBytes: number;
  readonly maxDurationSec: number;
  readonly maxPromptChars: number;
  readonly maxOutputBytes: number;
  readonly minSampleRate: number;
  readonly maxSampleRate: number;
}

function safeParseEndpointHost(rawUrl: string): string {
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

function assertPositiveSafeInteger(label: string, value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive safe integer, got ${value}`);
  }
}

export class StudioRenderErrorVO {
  readonly stage: StudioRenderErrorStage;
  readonly code: string;
  readonly message: string;

  private constructor(stage: StudioRenderErrorStage, code: string, message: string) {
    this.stage = stage;
    this.code = code.trim() || "UNKNOWN_ERROR";
    this.message = message.trim() || "Studio render failed";
    Object.freeze(this);
  }

  static create(stage: StudioRenderErrorStage, code: string, message: string): StudioRenderErrorVO {
    return new StudioRenderErrorVO(stage, code, message);
  }

  isCancelled(): boolean {
    return this.stage === "cancelled";
  }

  isValidationError(): boolean {
    return this.stage === "validation";
  }

  isRetryable(): boolean {
    return this.stage === "network" || this.stage === "http" || this.stage === "export";
  }

  toDTO(): StudioRenderError {
    return Object.freeze({
      stage: this.stage,
      code: this.code,
      message: this.message,
    });
  }
}

export class StudioRenderBoundsVO {
  static readonly DEFAULT: StudioRenderBoundsVO = StudioRenderBoundsVO.of({
    minWavBytes: STUDIO_RENDER_MIN_WAV_BYTES,
    maxWavBytes: STUDIO_RENDER_MAX_WAV_BYTES,
    maxDurationSec: STUDIO_RENDER_MAX_DURATION_SEC,
    maxPromptChars: STUDIO_RENDER_MAX_PROMPT_CHARS,
    maxOutputBytes: STUDIO_RENDER_MAX_OUTPUT_BYTES,
    minSampleRate: STUDIO_RENDER_MIN_SAMPLE_RATE,
    maxSampleRate: STUDIO_RENDER_MAX_SAMPLE_RATE,
  });

  readonly minWavBytes: number;
  readonly maxWavBytes: number;
  readonly maxDurationSec: number;
  readonly maxPromptChars: number;
  readonly maxOutputBytes: number;
  readonly minSampleRate: number;
  readonly maxSampleRate: number;

  private constructor(input: StudioRenderBoundsInput) {
    this.minWavBytes = input.minWavBytes;
    this.maxWavBytes = input.maxWavBytes;
    this.maxDurationSec = input.maxDurationSec;
    this.maxPromptChars = input.maxPromptChars;
    this.maxOutputBytes = input.maxOutputBytes;
    this.minSampleRate = input.minSampleRate;
    this.maxSampleRate = input.maxSampleRate;
    Object.freeze(this);
  }

  static of(input: StudioRenderBoundsInput): StudioRenderBoundsVO {
    assertPositiveSafeInteger("minWavBytes", input.minWavBytes);
    assertPositiveSafeInteger("maxWavBytes", input.maxWavBytes);
    assertPositiveSafeInteger("maxPromptChars", input.maxPromptChars);
    assertPositiveSafeInteger("maxOutputBytes", input.maxOutputBytes);
    assertPositiveSafeInteger("minSampleRate", input.minSampleRate);
    assertPositiveSafeInteger("maxSampleRate", input.maxSampleRate);

    if (input.minWavBytes > input.maxWavBytes) {
      throw new RangeError("minWavBytes must not exceed maxWavBytes");
    }
    if (!Number.isFinite(input.maxDurationSec) || input.maxDurationSec <= 0) {
      throw new RangeError(
        `maxDurationSec must be a finite positive number, got ${input.maxDurationSec}`,
      );
    }
    if (input.minSampleRate > input.maxSampleRate) {
      throw new RangeError("minSampleRate must not exceed maxSampleRate");
    }
    return new StudioRenderBoundsVO(input);
  }

  isWavByteLengthValid(byteLength: number): boolean {
    return (
      Number.isInteger(byteLength) &&
      byteLength >= this.minWavBytes &&
      byteLength <= this.maxWavBytes
    );
  }

  isDurationValid(durationSec: number): boolean {
    return Number.isFinite(durationSec) && durationSec > 0 && durationSec <= this.maxDurationSec;
  }

  isSampleRateValid(sampleRate: number): boolean {
    return (
      Number.isInteger(sampleRate) &&
      sampleRate >= this.minSampleRate &&
      sampleRate <= this.maxSampleRate
    );
  }

  isPromptValid(prompt: string): boolean {
    const len = prompt.trim().length;
    return len >= 1 && len <= this.maxPromptChars;
  }

  isOutputByteLengthValid(byteLength: number): boolean {
    return (
      Number.isInteger(byteLength) &&
      byteLength >= 1 &&
      byteLength <= this.maxOutputBytes
    );
  }
}

export class StudioRenderConfigVO {
  readonly config: StudioRenderConfig;

  private constructor(config: StudioRenderConfig) {
    this.config = Object.freeze({ ...config });
    Object.freeze(this);
  }

  static empty(provider: StudioRenderProvider = "replicate"): StudioRenderConfigVO {
    const normalizedProvider = StudioRenderConfigVO.isSupportedProvider(provider)
      ? provider
      : "replicate";
    return new StudioRenderConfigVO({
      provider: normalizedProvider,
      endpointUrl: "",
      apiKey: "",
      storageMode: "memory",
      model: "",
    });
  }

  static fromConfig(config: StudioRenderConfig): StudioRenderConfigVO {
    const provider = StudioRenderConfigVO.isSupportedProvider(config.provider)
      ? config.provider
      : "replicate";
    const storageMode = StudioRenderConfigVO.isSupportedStorageMode(config.storageMode)
      ? config.storageMode
      : "memory";
    return new StudioRenderConfigVO({
      provider,
      endpointUrl: config.endpointUrl.trim(),
      apiKey: config.apiKey.trim(),
      storageMode,
      model: (config.model ?? "").trim(),
    });
  }

  static isSupportedProvider(value: unknown): value is StudioRenderProvider {
    return (
      typeof value === "string" &&
      (STUDIO_RENDER_PROVIDERS as readonly string[]).includes(value)
    );
  }

  static isSupportedStorageMode(value: unknown): value is StudioRenderStorageMode {
    return (
      typeof value === "string" &&
      (STUDIO_RENDER_STORAGE_MODES as readonly string[]).includes(value)
    );
  }

  usesVolatileMemoryOnly(): boolean {
    return this.config.storageMode === "memory";
  }

  redactedSummary(): StudioRenderRedactedConfig {
    return Object.freeze({
      provider: this.config.provider,
      endpointHost: safeParseEndpointHost(this.config.endpointUrl),
      storageMode: this.config.storageMode,
      hasApiKey: this.config.apiKey.length > 0,
      model: this.config.model,
    });
  }

  withClearedKey(): StudioRenderConfigVO {
    return new StudioRenderConfigVO({
      ...this.config,
      apiKey: "",
    });
  }

  withStorageMode(mode: StudioRenderStorageMode): StudioRenderConfigVO {
    const normalizedMode = StudioRenderConfigVO.isSupportedStorageMode(mode)
      ? mode
      : "memory";
    return new StudioRenderConfigVO({
      ...this.config,
      storageMode: normalizedMode,
    });
  }
}
