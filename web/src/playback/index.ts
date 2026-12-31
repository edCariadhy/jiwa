import type { PlaybackPort } from "../contracts/playback";
import { HybridAuditionVoiceAdapter } from "./adapters/auditionVoice";
import { AudioContextClockAdapter, PerformanceClockAdapter } from "./adapters/clocks";
import { BrowserFrameSchedulerAdapter } from "./adapters/frameScheduler";
import { HybridSampleVoiceAdapter } from "./adapters/hybridVoiceRenderer";
import { WebAudioPartMixBusAdapter } from "./adapters/partMixBus";
import { FetchWebAudioSampleLoader } from "./adapters/sampleLoader";
import { StudioSampleLoader } from "./adapters/studioSampleLoader";
import { StudioSampleVoiceAdapter } from "./adapters/studioSampleVoice";
import { SynthFallbackVoiceAdapter } from "./adapters/synthFallbackVoice";
import { WebAudioSessionAdapter } from "./adapters/webAudioSession";
import { type PlaybackConfig, resolvePlaybackConfig } from "./config";
import type { PlaybackQualityPort } from "./ports";
import { WebAudioPlayer } from "./webAudioPlayer";

export { resolvePlaybackConfig, type PlaybackConfig } from "./config";
export {
  StudioSampleLoader,
  type StudioSampleLoaderOptions,
} from "./adapters/studioSampleLoader";
export {
  StudioSampleVoiceAdapter,
  type StudioSampleVoiceOptions,
} from "./adapters/studioSampleVoice";
export type {
  DecodedStudioZoneAsset,
  HallReverbBusPort,
  HallReverbTelemetry,
  PlaybackQualityMode,
  PlaybackQualityPort,
  StudioAssetLoadResult,
  StudioSampleLoaderPort,
} from "./ports";
export {
  AudioZone,
  AudioZoneCatalog,
  DEFAULT_AUDIO_ZONE_CATALOG,
  PIANO_ZONES,
  VOCAL_ZONES,
  type AudioZoneMapping,
  type RequiredAudioZones,
} from "./core/audioCatalog";
export {
  ALL_STUDIO_FAMILIES,
  CORE_STUDIO_FAMILIES,
  StudioBankCatalog,
  StudioBankZone,
  StudioImpulseResponse,
  instrumentToStudioFamily,
  isValidRelativeCacheBustedUrl,
  parseStudioBankManifest,
  type StudioBankFamily,
  type StudioBankManifestRaw,
  type StudioBankZoneRaw,
  type StudioImpulseResponseRaw,
  type StudioZoneMapping,
} from "./core/studioBankCatalog";
export {
  DEFAULT_HALL_REVERB_WET_GAIN,
  LegatoCrossfadePlan,
  STUDIO_FAMILY_ENVELOPES,
  STUDIO_FAMILY_REVERB_SENDS,
  StudioExpressionProfile,
  StudioQualityMachine,
  computeLegatoCrossfade,
  computeVelocityLpfHz,
  synthesizeFallbackHallIrSamples,
  type FallbackHallIrSamples,
  type LegatoPreviousVoice,
  type StudioFamilyEnvelope,
  type StudioQualityCommand,
  type StudioQualityEffect,
  type StudioQualityPhase,
  type StudioQualitySnapshot,
} from "./core/studioExpression";
export { PlaybackDomainError, type PlaybackErrorCode } from "./core/errors";
export { StagePositionVO, isVocalRole, type PartProfile } from "./core/mixAndStage";
export { LoopWindow, TempoTrainerState } from "./core/tempoAndLoop";
export {
  BUILTIN_TIMBRE_PRESETS,
  TimbreProfileVO,
  computeAdsrTimings,
  computeBrightnessFilter,
  computeTimbreSignature,
  computeVibratoParams,
  computeWarmthDetune,
  interpolateVowelFormants,
  resolveSynthTimbreRecipe,
  shouldUseSampleLayerForTimbre,
  validatePartTimbres,
  type AdsrTimingParams,
  type BrightnessFilterParams,
  type BuiltinTimbrePresetSpec,
  type OscWaveform,
  type SynthTimbreRecipe,
  type VibratoParams,
  type VowelFormantBand,
  type WarmthDetuneParams,
} from "./core/timbrePresets";
export { ValidatedPlaybackPlan } from "./core/validatedPlan";
export {
  createPureStemExporter,
  encodeWav16,
  renderStemWav,
  type StemExportPort,
  type StemExportRequest,
  type StemExportResult,
} from "./core/stemExporter";
export { WebAudioPlayer, type WebAudioPlayerDeps } from "./webAudioPlayer";

/**
 * Composition root constructing a fully wired PlaybackPort backed by
 * 14 Piano MP3 + 4 Vocal WAV local assets with 3-band formant bank,
 * 2D Choir Stage spatializer, two-phase Hot-Swap, Loop/Tempo Trainer,
 * and automatic SynthFallback + PerformanceClock parity.
 */
export function createWebAudioPlayer(
  overrides?: Partial<PlaybackConfig>
): PlaybackPort & PlaybackQualityPort {
  const config = resolvePlaybackConfig(overrides);
  const audioSession = new WebAudioSessionAdapter();
  const audioContextClock = new AudioContextClockAdapter(audioSession);
  const performanceClock = new PerformanceClockAdapter();
  const sampleLoader = new FetchWebAudioSampleLoader(audioSession, {
    audioBaseUrl: config.audioBaseUrl,
    silenceThresholdDb: config.silenceThresholdDb,
    maxLeadingTrimMs: config.maxLeadingTrimMs,
    maxLoopDiscontinuity: config.maxLoopDiscontinuity,
  });
  const studioSampleLoader = new StudioSampleLoader(audioSession, {
    audioBaseUrl: config.audioBaseUrl,
    studioManifestFile: config.studioManifestFile,
    maxLoopDiscontinuity: config.maxLoopDiscontinuity,
  });
  const mixBus = new WebAudioPartMixBusAdapter(audioSession);
  const synthVoice = new SynthFallbackVoiceAdapter(
    audioSession,
    mixBus,
    config.releaseFadeSec
  );
  const hybridVoice = new HybridSampleVoiceAdapter(
    audioSession,
    sampleLoader,
    mixBus,
    config.releaseFadeSec,
    synthVoice
  );
  let playerRef: WebAudioPlayer | null = null;
  const studioVoice = new StudioSampleVoiceAdapter(
    audioSession,
    studioSampleLoader,
    mixBus,
    hybridVoice,
    {
      releaseFadeSec: config.releaseFadeSec,
      isEnabled: () => playerRef?.getQualityMode() === "studio-samples",
    }
  );
  const auditionVoice = new HybridAuditionVoiceAdapter(
    audioSession,
    sampleLoader,
    mixBus,
    config.releaseFadeSec
  );
  const scheduler = new BrowserFrameSchedulerAdapter();

  playerRef = new WebAudioPlayer({
    config,
    audioSession,
    audioContextClock,
    performanceClock,
    sampleLoader,
    studioSampleLoader,
    mixBus,
    studioVoice,
    hybridVoice,
    synthVoice,
    auditionVoice,
    scheduler,
  });
  return playerRef;
}
