import type {
  InstrumentKind,
  PlaybackPort,
  StemExportPort,
  StemExportRequest,
  StemExportResult,
} from "../contracts/playback";
import { HybridAuditionVoiceAdapter } from "./adapters/auditionVoice";
import { AudioContextClockAdapter, PerformanceClockAdapter } from "./adapters/clocks";
import { BrowserFrameSchedulerAdapter } from "./adapters/frameScheduler";
import { HybridSampleVoiceAdapter } from "./adapters/hybridVoiceRenderer";
import { WebAudioPartMixBusAdapter } from "./adapters/partMixBus";
import { FetchWebAudioSampleLoader } from "./adapters/sampleLoader";
import { LazySoundbankLoader } from "./adapters/lazySoundbankLoader";
import {
  LazySoundEngineRegistry,
  createLazyCc0AcousticEngineLoader,
  createLazySoundfontEngineLoader,
  createLazyStudioEngineLoader,
} from "./adapters/soundEngineRegistry";
import { StudioSampleLoader } from "./adapters/studioSampleLoader";
import { SynthFallbackVoiceAdapter } from "./adapters/synthFallbackVoice";
import { WebAudioSessionAdapter } from "./adapters/webAudioSession";
import { type PlaybackConfig, resolvePlaybackConfig } from "./config";
import type { StudioBankFamily } from "./core/studioBankCatalog";
import type {
  LocalSoundFontStorePort,
  OfflineStereoIrPcm,
  OfflineStudioAssetResolverPort,
  OfflineStudioZoneResolution,
  PlaybackQualityPort,
  SoundbankLoaderPort,
  SoundEngineControlPort,
  SoundEngineRegistrar,
  StudioSampleLoaderPort,
} from "./ports";
import { WebAudioPlayer } from "./webAudioPlayer";

export interface LiveWebAudioPlayerCore {
  readonly config: PlaybackConfig;
  readonly player: WebAudioPlayer;
  readonly studioSampleLoader: StudioSampleLoader;
  readonly soundbankLoader: LazySoundbankLoader;
  readonly soundEngineRegistry: LazySoundEngineRegistry;
}

export interface LiveWebAudioPlaybackRuntime {
  readonly player: PlaybackPort & PlaybackQualityPort & SoundEngineControlPort;
  loadStemExporter(): Promise<StemExportPort>;
}

export interface LazyStemExporterModules {
  readonly fastExporter: StemExportPort;
  readonly naturalExporter: StemExportPort;
}

export interface LiveSoundEngineRegistrationContext {
  readonly registrar: SoundEngineRegistrar;
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly config: PlaybackConfig;
}

export interface LiveRuntimeOptions {
  readonly loadStemExporterModules?: (deps: {
    readonly resolver: OfflineStudioAssetResolverPort;
    readonly reverbWetGain: number;
  }) => Promise<LazyStemExporterModules>;
  readonly registerSoundEngines?: (ctx: LiveSoundEngineRegistrationContext) => void;
}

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
        ? Math.min(
            samples.length,
            Math.max(loopStartSample + 1, Math.round(asset.loopEndSec * asset.sampleRate))
          )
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

/**
 * Constructs the live Web Audio player and shared StudioSampleLoader with zero
 * fetch() calls, zero AudioContext creation, and zero offline stem-exporter imports.
 */
export function createLiveWebAudioPlayerCore(
  overrides?: Partial<PlaybackConfig>,
  options?: Pick<LiveRuntimeOptions, "registerSoundEngines">
): LiveWebAudioPlayerCore {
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
  const soundbankLoader = new LazySoundbankLoader({
    baseUrl: config.soundbankBaseUrl,
    timeoutMs: config.soundbankFetchTimeoutMs,
  });
  const soundEngineRegistry = new LazySoundEngineRegistry({
    forceSynth: config.forceSynth,
    initialEngineId: config.qualityMode,
    releaseFadeSec: config.releaseFadeSec,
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
  soundEngineRegistry.register(
    "studio-samples",
    createLazyStudioEngineLoader({
      audioSession,
      studioSampleLoader,
      mixBus,
      fallbackVoice: hybridVoice,
      releaseFadeSec: config.releaseFadeSec,
      studioDecodeTimeoutMs: config.studioDecodeTimeoutMs,
      isEnabled: () => playerRef?.getSoundEngine() === "studio-samples",
    })
  );
  soundEngineRegistry.register(
    "cc0-acoustic",
    createLazyCc0AcousticEngineLoader({
      soundbankLoader,
      audioSession,
      mixBus,
      fallbackVoice: hybridVoice,
      releaseFadeSec: config.releaseFadeSec,
    })
  );
  let localStorePromise: Promise<LocalSoundFontStorePort> | null = null;
  const getLocalSoundFontStore = (): Promise<LocalSoundFontStorePort> => {
    if (!localStorePromise) {
      const run = import("./adapters/soundfontLocalStore").then(
        (m) => new m.SoundfontLocalStore()
      );
      run.catch(() => {
        if (localStorePromise === run) localStorePromise = null;
      });
      localStorePromise = run;
    }
    return localStorePromise;
  };
  soundEngineRegistry.register(
    "soundfont",
    createLazySoundfontEngineLoader({
      soundbankLoader,
      getLocalStore: getLocalSoundFontStore,
      audioSession,
      mixBus,
      fallbackVoice: hybridVoice,
      releaseFadeSec: config.releaseFadeSec,
      onLocalMetadataLoaded: (meta) => playerRef?.syncLocalSoundFontMetadata(meta),
    })
  );
  options?.registerSoundEngines?.({
    registrar: soundEngineRegistry,
    soundbankLoader,
    config,
  });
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
    soundEngineRegistry,
    loadLocalSoundFontStore: getLocalSoundFontStore,
    mixBus,
    hybridVoice,
    synthVoice,
    auditionVoice,
    scheduler,
  });

  return { config, player: playerRef, studioSampleLoader, soundbankLoader, soundEngineRegistry };
}

async function defaultLoadStemExporterModules(deps: {
  readonly resolver: OfflineStudioAssetResolverPort;
  readonly reverbWetGain: number;
}): Promise<LazyStemExporterModules> {
  const [{ createPureStemExporter }, { createNaturalStemExporter }] = await Promise.all([
    import("./core/stemExporter"),
    import("./core/naturalStemRenderer"),
  ]);
  return {
    fastExporter: createPureStemExporter(),
    naturalExporter: createNaturalStemExporter({
      resolver: deps.resolver,
      qualityMode: "studio-samples",
      reverbWetGain: deps.reverbWetGain,
    }),
  };
}

/**
 * Lean live playback composition root keeping offline WAV stem renderers out of cold boot.
 * loadStemExporter() is single-flight memoized, clears on transient failure, and routes
 * renderStem() dynamically using the player's live PlaybackQualityMode.
 */
export function createLiveWebAudioPlaybackRuntime(
  overrides?: Partial<PlaybackConfig>,
  options?: LiveRuntimeOptions
): LiveWebAudioPlaybackRuntime {
  const { config, player, studioSampleLoader } = createLiveWebAudioPlayerCore(overrides, options);
  const loadModules = options?.loadStemExporterModules ?? defaultLoadStemExporterModules;

  let cachedExporter: StemExportPort | null = null;
  let inFlight: Promise<StemExportPort> | null = null;

  const loadStemExporter = (): Promise<StemExportPort> => {
    if (cachedExporter !== null) return Promise.resolve(cachedExporter);
    if (inFlight !== null) return inFlight;

    const run = loadModules({
      resolver: createStudioLoaderOfflineResolver(studioSampleLoader),
      reverbWetGain: config.reverbWetGain,
    })
      .then(({ fastExporter, naturalExporter }): StemExportPort => {
        const delegate: StemExportPort = {
          renderStem(request: StemExportRequest): StemExportResult {
            return player.getQualityMode() === "studio-samples"
              ? naturalExporter.renderStem(request)
              : fastExporter.renderStem(request);
          },
        };
        cachedExporter = delegate;
        return delegate;
      })
      .finally(() => {
        if (inFlight === run) {
          inFlight = null;
        }
      });

    inFlight = run;
    return run;
  };

  return { player, loadStemExporter };
}
