import { createNaturalStemExporter } from "./core/naturalStemRenderer";
import {
  createPureStemExporter,
  type StemExportPort,
  type StemExportRequest,
  type StemExportResult,
} from "./core/stemExporter";
import {
  createLiveWebAudioPlayerCore,
  createStudioLoaderOfflineResolver,
} from "./liveRuntime";
import type {
  PlaybackQualityMode,
  PlaybackQualityPort,
  SoundEngineControlPort,
} from "./ports";
import type { PlaybackPort } from "../contracts/playback";
import type { PlaybackConfig } from "./config";

export { createStudioLoaderOfflineResolver } from "./liveRuntime";

export { resolvePlaybackConfig, type PlaybackConfig } from "./config";
export {
  StudioSampleLoader,
  type StudioSampleLoaderOptions,
} from "./adapters/studioSampleLoader";
export {
  StudioSampleVoiceAdapter,
  type StudioSampleVoiceOptions,
} from "./adapters/studioSampleVoice";
export {
  DEFAULT_SOUNDBANK_CACHE_NAME,
  LazySoundbankLoader,
  type LazySoundbankLoaderOptions,
} from "./adapters/lazySoundbankLoader";
export {
  DEFAULT_CC0_MANIFEST_PATH,
  Cc0AcousticEngine,
  type Cc0AcousticEngineDeps,
} from "./adapters/cc0AcousticEngine";
export {
  LOCAL_SOUNDFONT_CACHE_NAME,
  LOCAL_SOUNDFONT_CACHE_URL,
  LOCAL_SOUNDFONT_DB_NAME,
  LOCAL_SOUNDFONT_STORE_NAME,
  SoundfontLocalStore,
  type SoundfontLocalStoreOptions,
} from "./adapters/soundfontLocalStore";
export {
  DEFAULT_SOUNDFONT_MANIFEST_PATH,
  SoundfontEngine,
  type SoundfontEngineDeps,
} from "./adapters/soundfontEngine";
export {
  LazySoundEngineRegistry,
  createLazyCc0AcousticEngineLoader,
  createLazySoundfontEngineLoader,
  createLazyStudioEngineLoader,
  type LazyCc0AcousticEngineLoaderDeps,
  type LazySoundEngineRegistryOptions,
  type LazySoundfontEngineLoaderDeps,
  type LazyStudioEngineLoaderDeps,
} from "./adapters/soundEngineRegistry";
export {
  MAX_RIFF_CHUNKS,
  MAX_RIFF_DEPTH,
  MAX_SF_BAGS,
  MAX_SF_GENERATORS,
  MAX_SF_INSTRUMENTS,
  MAX_SF_PRESETS,
  MAX_SF_SAMPLES,
  MAX_SOUNDFONT_BYTES,
  SoundFontBinarySpecification,
  parseSoundFont,
  type ParseSoundFontOptions,
  type ParsedSoundFont,
  type SoundFontFormat,
  type SoundFontPreset,
  type SoundFontSampleHeader,
  type SoundFontZone,
} from "./core/soundfontParser";
export {
  SOUNDFONT_MAX_PLAYBACK_RATE,
  SOUNDFONT_MIN_PLAYBACK_RATE,
  SoundFontLoopBounds,
  SoundFontNoteExpression,
  SoundfontCatalog,
  computeSoundFontNoteExpression,
  type SoundFontZoneMatch,
} from "./core/soundfontCatalog";
export {
  CC0_MAX_PLAYBACK_RATE,
  CC0_MIN_PLAYBACK_RATE,
  Cc0AcousticCatalog,
  Cc0LoopBounds,
  Cc0NoteExpression,
  buildCc0AcousticCatalog,
  normalizeCc0Family,
  type Cc0AcousticZone,
  type Cc0AcousticZoneMatch,
} from "./core/cc0AcousticCatalog";
export {
  DEFAULT_SOUNDBANK_BASE_URL,
  MAX_MANIFEST_ASSETS,
  MAX_MANIFEST_JSON_BYTES,
  MAX_PACK_TOTAL_BYTES,
  MAX_SINGLE_ASSET_BYTES,
  SoundbankAssetPath,
  SoundbankBaseUrl,
  SoundbankManifestSpecification,
  normalizeSoundbankBaseUrl,
  parseSoundbankManifest,
  parseSoundbankManifestJson,
  resolveSoundbankAssetUrl,
  tryNormalizeSoundbankBaseUrl,
  type RemoteSoundbankEngineId,
  type SoundbankAssetFormat,
  type SoundbankManifest,
  type SoundbankManifestAsset,
} from "./core/soundbankManifest";
export {
  SoundEngineActivationMachine,
  mapLoaderFailureToFallbackReason,
  type SoundEngineCommand,
  type SoundEngineEffect,
  type SoundEngineMachineConfig,
  type SoundEngineMachineSnapshot,
} from "./core/soundEngineMachine";
export type {
  ClearLocalSoundFontResult,
  DecodedStudioZoneAsset,
  HallReverbBusPort,
  HallReverbTelemetry,
  LoadLocalSoundFontOptions,
  LoadLocalSoundFontResult,
  LocalSoundFontClearResult,
  LocalSoundFontControlPort,
  LocalSoundFontErrorReason,
  LocalSoundFontMetadata,
  LocalSoundFontSaveResult,
  LocalSoundFontStorageTier,
  LocalSoundFontStorePort,
  LocalSoundFontStoredBank,
  OfflineStereoIrPcm,
  OfflineStudioAssetResolverPort,
  OfflineStudioZonePcm,
  OfflineStudioZoneResolution,
  PlaybackQualityMode,
  PlaybackQualityPort,
  SoundbankAssetLoadResult,
  SoundbankLoadFailure,
  SoundbankLoadFailureReason,
  SoundbankLoadOptions,
  SoundbankLoaderPort,
  SoundbankManifestLoadResult,
  SoundbankProgressEvent,
  SoundEngineActivateOptions,
  SoundEngineActivationResult,
  SoundEngineControlPort,
  SoundEngineFallbackReason,
  SoundEngineId,
  SoundEngineLoader,
  SoundEnginePhase,
  SoundEnginePlugin,
  SoundEnginePluginActivateOptions,
  SoundEnginePluginActivateResult,
  SoundEngineRegistrar,
  SoundEngineRegistry,
  SoundEngineStatus,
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
export {
  DEFAULT_MAX_REVERB_TAIL_SEC,
  InMemoryStudioPcmResolver,
  NaturalStudioStemExporter,
  createInMemoryStudioPcmResolver,
  createNaturalStemExporter,
  decodeStereoIrWav16,
  decodeWav16Pcm,
  renderNaturalStemWav,
  type DecodedWav16Pcm,
  type NaturalStemExporterOptions,
} from "./core/naturalStemRenderer";
export { WebAudioPlayer, type WebAudioPlayerDeps } from "./webAudioPlayer";

export interface QualityAwareStemExporterDeps {
  readonly getQualityMode: () => PlaybackQualityMode;
  readonly naturalExporter: StemExportPort;
  readonly fastExporter?: StemExportPort;
}

/**
 * Strategy delegate routing offline WAV stem renders between NaturalStudioStemExporter
 * and PureStemExporter based on the live PlaybackQualityMode.
 */
export class QualityAwareStemExporter implements StemExportPort {
  private readonly getQualityMode: () => PlaybackQualityMode;
  private readonly naturalExporter: StemExportPort;
  private readonly fastExporter: StemExportPort;

  constructor(deps: QualityAwareStemExporterDeps) {
    this.getQualityMode = deps.getQualityMode;
    this.naturalExporter = deps.naturalExporter;
    this.fastExporter = deps.fastExporter ?? createPureStemExporter();
  }

  renderStem(request: StemExportRequest): StemExportResult {
    return this.getQualityMode() === "studio-samples"
      ? this.naturalExporter.renderStem(request)
      : this.fastExporter.renderStem(request);
  }
}

export function createQualityAwareStemExporter(
  deps: QualityAwareStemExporterDeps
): StemExportPort {
  return new QualityAwareStemExporter(deps);
}

export interface WebAudioPlaybackRuntime {
  readonly player: PlaybackPort & PlaybackQualityPort & SoundEngineControlPort;
  readonly stemExporter: StemExportPort;
}

/**
 * Composition root constructing a shared-loader live player and quality-aware offline
 * stem exporter with zero fetch() calls and zero AudioContext creation on cold boot.
 */
export function createWebAudioPlaybackRuntime(
  overrides?: Partial<PlaybackConfig>
): WebAudioPlaybackRuntime {
  const { config, player, studioSampleLoader } = createLiveWebAudioPlayerCore(overrides);

  const stemExporter = createQualityAwareStemExporter({
    getQualityMode: () => player.getQualityMode(),
    fastExporter: createPureStemExporter(),
    naturalExporter: createNaturalStemExporter({
      resolver: createStudioLoaderOfflineResolver(studioSampleLoader),
      qualityMode: "studio-samples",
      reverbWetGain: config.reverbWetGain,
    }),
  });

  return { player, stemExporter };
}

/**
 * Composition root constructing a fully wired PlaybackPort backed by
 * 14 Piano MP3 + 4 Vocal WAV local assets with 3-band formant bank,
 * 2D Choir Stage spatializer, two-phase Hot-Swap, Loop/Tempo Trainer,
 * and automatic SynthFallback + PerformanceClock parity.
 */
export function createWebAudioPlayer(
  overrides?: Partial<PlaybackConfig>
): PlaybackPort & PlaybackQualityPort & SoundEngineControlPort {
  return createWebAudioPlaybackRuntime(overrides).player;
}
