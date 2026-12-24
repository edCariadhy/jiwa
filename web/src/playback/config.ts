import type { PlaybackLoggerPort } from "./ports";

export interface PlaybackConfig {
  readonly audioBaseUrl: string;
  readonly forceSynth: boolean;
  readonly decodeTimeoutMs: number;
  readonly clockProbeMs: number;
  readonly lookaheadIntervalMs: number;
  readonly lookaheadWindowSec: number;
  readonly minSwapLeadSec: number;
  readonly releaseFadeSec: number;
  readonly silenceThresholdDb: number;
  readonly maxLeadingTrimMs: number;
  readonly maxLoopDiscontinuity: number;
  readonly logger?: PlaybackLoggerPort;
}

export const DEFAULT_PLAYBACK_CONFIG: Omit<PlaybackConfig, "forceSynth" | "logger"> = {
  audioBaseUrl: "./audio",
  decodeTimeoutMs: 250,
  clockProbeMs: 100,
  lookaheadIntervalMs: 25,
  lookaheadWindowSec: 0.1,
  minSwapLeadSec: 0.025,
  releaseFadeSec: 0.015,
  silenceThresholdDb: -54,
  maxLeadingTrimMs: 45,
  maxLoopDiscontinuity: 0.005,
};

function readForceSynthFromQuery(search?: string): boolean {
  const raw =
    search !== undefined
      ? search
      : typeof globalThis.location !== "undefined"
        ? globalThis.location.search
        : "";
  if (!raw) return false;
  const params = new URLSearchParams(raw);
  return params.get("audio") === "synth";
}

export function resolvePlaybackConfig(
  overrides?: Partial<PlaybackConfig>,
  querySearch?: string
): PlaybackConfig {
  return {
    audioBaseUrl: overrides?.audioBaseUrl ?? DEFAULT_PLAYBACK_CONFIG.audioBaseUrl,
    forceSynth: overrides?.forceSynth ?? readForceSynthFromQuery(querySearch),
    decodeTimeoutMs: overrides?.decodeTimeoutMs ?? DEFAULT_PLAYBACK_CONFIG.decodeTimeoutMs,
    clockProbeMs: overrides?.clockProbeMs ?? DEFAULT_PLAYBACK_CONFIG.clockProbeMs,
    lookaheadIntervalMs:
      overrides?.lookaheadIntervalMs ?? DEFAULT_PLAYBACK_CONFIG.lookaheadIntervalMs,
    lookaheadWindowSec:
      overrides?.lookaheadWindowSec ?? DEFAULT_PLAYBACK_CONFIG.lookaheadWindowSec,
    minSwapLeadSec: overrides?.minSwapLeadSec ?? DEFAULT_PLAYBACK_CONFIG.minSwapLeadSec,
    releaseFadeSec: overrides?.releaseFadeSec ?? DEFAULT_PLAYBACK_CONFIG.releaseFadeSec,
    silenceThresholdDb:
      overrides?.silenceThresholdDb ?? DEFAULT_PLAYBACK_CONFIG.silenceThresholdDb,
    maxLeadingTrimMs: overrides?.maxLeadingTrimMs ?? DEFAULT_PLAYBACK_CONFIG.maxLeadingTrimMs,
    maxLoopDiscontinuity:
      overrides?.maxLoopDiscontinuity ?? DEFAULT_PLAYBACK_CONFIG.maxLoopDiscontinuity,
    logger: overrides?.logger,
  };
}
