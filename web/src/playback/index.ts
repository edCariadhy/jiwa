import type { InstrumentKind, PlaybackPort } from "../contracts/playback";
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
import { createNaturalStemExporter } from "./core/naturalStemRenderer";
import {
  createPureStemExporter,
  type StemExportPort,
  type StemExportRequest,
  type StemExportResult,
} from "./core/stemExporter";
import type { StudioBankFamily } from "./core/studioBankCatalog";
import type {
  OfflineStereoIrPcm,
  OfflineStudioAssetResolverPort,
  OfflineStudioZoneResolution,
  PlaybackQualityMode,
  PlaybackQualityPort,
  StudioSampleLoaderPort,
} from "./ports";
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
  OfflineStereoIrPcm,
  OfflineStudioAssetResolverPort,
  OfflineStudioZonePcm,
  OfflineStudioZoneResolution,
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

/**
 * Bridges a live StudioSampleLoaderPort to the pure OfflineStudioAssetResolverPort
 * without leaking Web Audio buffer types into playback/core.
 */
export function createStudioLoaderOfflineResolver(
  loader: StudioSampleLoaderPort
): OfflineStudioAssetResolverPort {
  return {
    resolveZonePcm(
      instrument: InstrumentKind | StudioBankFamily,
      midiPitch: number
    ): OfflineStudioZoneResolution | undefined {
      const resolved = loader.resolveZoneAsset(instrument, midiPitch);
      if (!resolved) return undefined;
      const { asset, playbackRate } = resolved;
      const samples = asset.audioBuffer.getChannelData(0);
      const maxStart = Math.max(0, samples.length - 1);
      const loopStartSample = asset.loop
        ? Math.min(maxStart, Math.max(0, Math.round(asset.loopStartSec * asset.sampleRate)))
        : 0;
      const loopEndSample = asset.loop
        ? Math.min(samples.length, Math.max(loopStartSample + 1, Math.round(asset.loopEndSec * asset.sampleRate)))
        : samples.length;
      return {
        zone: {
          family: asset.family,
          zoneId: asset.zoneId,
          sampleRate: asset.sampleRate,
          samples,
          loop: asset.loop && loopEndSample > loopStartSample,
          loopStartSample,
          loopEndSample,
        },
        playbackRate,
      };
    },
    getImpulseResponsePcm(): OfflineStereoIrPcm | null {
      const ir = loader.getImpulseResponse();
      if (!ir) return null;
      const left = ir.getChannelData(0);
      const right = ir.numberOfChannels >= 2 ? ir.getChannelData(1) : left;
      return { sampleRate: ir.sampleRate, left, right };
    },
  };
}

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
  readonly player: PlaybackPort & PlaybackQualityPort;
  readonly stemExporter: StemExportPort;
}

/**
 * Composition root constructing a shared-loader live player and quality-aware offline
 * stem exporter with zero fetch() calls and zero AudioContext creation on cold boot.
 */
export function createWebAudioPlaybackRuntime(
  overrides?: Partial<PlaybackConfig>
): WebAudioPlaybackRuntime {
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

  const stemExporter = createQualityAwareStemExporter({
    getQualityMode: () => playerRef.getQualityMode(),
    fastExporter: createPureStemExporter(),
    naturalExporter: createNaturalStemExporter({
      resolver: createStudioLoaderOfflineResolver(studioSampleLoader),
      qualityMode: "studio-samples",
      reverbWetGain: config.reverbWetGain,
    }),
  });

  return { player: playerRef, stemExporter };
}

/**
 * Composition root constructing a fully wired PlaybackPort backed by
 * 14 Piano MP3 + 4 Vocal WAV local assets with 3-band formant bank,
 * 2D Choir Stage spatializer, two-phase Hot-Swap, Loop/Tempo Trainer,
 * and automatic SynthFallback + PerformanceClock parity.
 */
export function createWebAudioPlayer(
  overrides?: Partial<PlaybackConfig>
): PlaybackPort & PlaybackQualityPort {
  return createWebAudioPlaybackRuntime(overrides).player;
}
