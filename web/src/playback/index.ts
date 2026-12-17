import type { PlaybackPort } from "../contracts/playback";
import { AudioContextClockAdapter, PerformanceClockAdapter } from "./adapters/clocks";
import { BrowserFrameSchedulerAdapter } from "./adapters/frameScheduler";
import { PianoSamplerVoiceAdapter } from "./adapters/pianoSamplerVoice";
import { FetchWebAudioSampleLoader } from "./adapters/sampleLoader";
import { SynthFallbackVoiceAdapter } from "./adapters/synthFallbackVoice";
import { WebAudioSessionAdapter } from "./adapters/webAudioSession";
import { type PlaybackConfig, resolvePlaybackConfig } from "./config";
import { WebAudioPlayer } from "./webAudioPlayer";

export { resolvePlaybackConfig, type PlaybackConfig } from "./config";
export { PlaybackDomainError, type PlaybackErrorCode } from "./core/errors";
export {
  DEFAULT_PITCH_ZONE_CATALOG,
  PITCH_ZONES,
  PitchZone,
  PitchZoneCatalog,
  type PitchZoneMapping,
} from "./core/pitchZones";
export { ValidatedPlaybackPlan } from "./core/validatedPlan";
export { WebAudioPlayer, type WebAudioPlayerDeps } from "./webAudioPlayer";

/**
 * Composition root constructing a fully wired PlaybackPort backed by
 * local minor-third piano samples with automatic SynthFallback & PerformanceClock.
 */
export function createWebAudioPlayer(overrides?: Partial<PlaybackConfig>): PlaybackPort {
  const config = resolvePlaybackConfig(overrides);
  const audioSession = new WebAudioSessionAdapter();
  const audioContextClock = new AudioContextClockAdapter(audioSession);
  const performanceClock = new PerformanceClockAdapter();
  const sampleLoader = new FetchWebAudioSampleLoader(audioSession, {
    audioBaseUrl: config.audioBaseUrl,
    silenceThresholdDb: config.silenceThresholdDb,
    maxLeadingTrimMs: config.maxLeadingTrimMs,
  });
  const pianoVoice = new PianoSamplerVoiceAdapter(
    audioSession,
    sampleLoader,
    config.releaseFadeSec
  );
  const synthVoice = new SynthFallbackVoiceAdapter(audioSession, config.releaseFadeSec);
  const scheduler = new BrowserFrameSchedulerAdapter();

  return new WebAudioPlayer({
    config,
    audioSession,
    audioContextClock,
    performanceClock,
    sampleLoader,
    pianoVoice,
    synthVoice,
    scheduler,
  });
}
