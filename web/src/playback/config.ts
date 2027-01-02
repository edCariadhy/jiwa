import {
  DEFAULT_SOUNDBANK_BASE_URL,
  tryNormalizeSoundbankBaseUrl,
} from "./core/soundbankManifest";
import type { PlaybackLoggerPort, PlaybackQualityMode } from "./ports";

export interface PlaybackConfig {
  readonly audioBaseUrl: string;
  readonly soundbankBaseUrl: string;
  readonly soundbankFetchTimeoutMs: number;
  readonly forceSynth: boolean;
  readonly qualityMode: PlaybackQualityMode;
  readonly studioManifestFile: string;
  readonly studioDecodeTimeoutMs: number;
  readonly reverbWetGain: number;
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
  soundbankBaseUrl: DEFAULT_SOUNDBANK_BASE_URL,
  soundbankFetchTimeoutMs: 15000,
  qualityMode: "fast-offline",
  studioManifestFile: "studio-bank.json",
  studioDecodeTimeoutMs: 4000,
  reverbWetGain: 0.3,
  decodeTimeoutMs: 250,
  clockProbeMs: 350,
  lookaheadIntervalMs: 25,
  lookaheadWindowSec: 0.1,
  minSwapLeadSec: 0.025,
  releaseFadeSec: 0.015,
  silenceThresholdDb: -54,
  maxLeadingTrimMs: 45,
  maxLoopDiscontinuity: 0.005,
};

function getQuerySearch(search?: string): string {
  if (search !== undefined) return search;
  return typeof globalThis.location !== "undefined" ? globalThis.location.search : "";
}

function readForceSynthFromQuery(search?: string): boolean {
  const raw = getQuerySearch(search);
  if (!raw) return false;
  return new URLSearchParams(raw).get("audio") === "synth";
}

function readQualityModeFromQuery(search?: string): PlaybackQualityMode {
  const raw = getQuerySearch(search);
  if (!raw) return DEFAULT_PLAYBACK_CONFIG.qualityMode;
  const params = new URLSearchParams(raw);
  if (params.get("audio") === "studio") return "studio-samples";
  const quality = params.get("quality");
  if (quality === "studio-samples" || quality === "fast-offline") return quality;
  return DEFAULT_PLAYBACK_CONFIG.qualityMode;
}

function normalizeReverbWetGain(raw: number | undefined): number {
  if (raw === undefined) return DEFAULT_PLAYBACK_CONFIG.reverbWetGain;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(1, raw));
}

function normalizeStudioDecodeTimeoutMs(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_PLAYBACK_CONFIG.studioDecodeTimeoutMs;
  }
  return raw;
}

function normalizeStudioManifestFile(raw: string | undefined): string {
  if (typeof raw !== "string") return DEFAULT_PLAYBACK_CONFIG.studioManifestFile;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_PLAYBACK_CONFIG.studioManifestFile;
}

function normalizeSoundbankFetchTimeoutMs(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) {
    return DEFAULT_PLAYBACK_CONFIG.soundbankFetchTimeoutMs;
  }
  return Math.max(1, Math.min(300_000, Math.round(raw)));
}

function readMetaEnv(): Readonly<Record<string, string | undefined>> | undefined {
  return (import.meta as { env?: Readonly<Record<string, string | undefined>> }).env;
}

export function resolvePlaybackConfig(
  overrides?: Partial<PlaybackConfig>,
  querySearch?: string,
  env?: Readonly<Record<string, string | undefined>>
): PlaybackConfig {
  const forceSynth = overrides?.forceSynth ?? readForceSynthFromQuery(querySearch);
  const qualityMode: PlaybackQualityMode = forceSynth
    ? "fast-offline"
    : overrides?.qualityMode ?? readQualityModeFromQuery(querySearch);
  const metaEnv = readMetaEnv();
  const soundbankBaseUrl =
    tryNormalizeSoundbankBaseUrl(overrides?.soundbankBaseUrl) ??
    tryNormalizeSoundbankBaseUrl(env?.VITE_SOUNDBANK_BASE_URL ?? metaEnv?.VITE_SOUNDBANK_BASE_URL) ??
    DEFAULT_SOUNDBANK_BASE_URL;

  return {
    audioBaseUrl: overrides?.audioBaseUrl ?? DEFAULT_PLAYBACK_CONFIG.audioBaseUrl,
    soundbankBaseUrl,
    soundbankFetchTimeoutMs: normalizeSoundbankFetchTimeoutMs(overrides?.soundbankFetchTimeoutMs),
    forceSynth,
    qualityMode,
    studioManifestFile: normalizeStudioManifestFile(overrides?.studioManifestFile),
    studioDecodeTimeoutMs: normalizeStudioDecodeTimeoutMs(overrides?.studioDecodeTimeoutMs),
    reverbWetGain: normalizeReverbWetGain(overrides?.reverbWetGain),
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
