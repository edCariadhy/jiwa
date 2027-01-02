import type { InstrumentKind, PartTimbrePlan, TimedEvent } from "../contracts/playback";
import type { PartRole, VoiceSlot } from "../contracts/score";
import type { StudioBankCatalog, StudioBankFamily } from "./core/studioBankCatalog";
import type { SoundbankManifest } from "./core/soundbankManifest";

export type AudioUnlockStatus = "running" | "resuming" | "unavailable";

export interface AudioSessionPort {
  unlockSync(): AudioUnlockStatus;
  probeClockAdvance(probeMs: number): Promise<boolean>;
  getCurrentTimeSec(): number;
  close(): Promise<void>;
}

export type ClockKind = "audio-context" | "performance";

export interface ClockPort {
  nowSec(): number;
  isRunning(): boolean;
  kind(): ClockKind;
}

export interface FrameSchedulerPort {
  startLookahead(intervalMs: number, onTick: () => void): void;
  stopLookahead(): void;
  startPlayheadLoop(onFrame: () => void): void;
  stopPlayheadLoop(): void;
}

export type PianoZoneId = 42 | 48 | 51 | 54 | 57 | 60 | 63 | 66 | 69 | 72 | 75 | 78 | 81 | 84;
export type VocalZoneId = 40 | 48 | 60 | 72;

export interface DecodedAudioAsset {
  readonly kind: "piano" | "vocal";
  readonly zoneId: PianoZoneId | VocalZoneId;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly trimmedLeadingSamples: number;
  readonly loopStartSec: number;
  readonly loopEndSec: number;
  readonly audioBuffer: AudioBuffer;
}

export type SampleDecodeResult =
  | { readonly ok: true; readonly decodedCount: number; readonly elapsedMs: number }
  | {
      readonly ok: false;
      readonly reason:
        | "timeout"
        | "fetch-error"
        | "decode-error"
        | "no-context"
        | "loop-discontinuity";
      readonly detail: string;
    };

export interface SampleLoaderPort {
  ensurePianoZonesDecoded(
    zoneIds: readonly PianoZoneId[],
    timeoutMs: number
  ): Promise<SampleDecodeResult>;
  ensureVocalZonesDecoded(
    zoneIds: readonly VocalZoneId[],
    timeoutMs: number
  ): Promise<SampleDecodeResult>;
  getDecodedAsset(
    kind: "piano" | "vocal",
    zoneId: PianoZoneId | VocalZoneId
  ): DecodedAudioAsset | undefined;
  dispose(): void;
}

export interface ScheduledNoteCommand {
  readonly voiceId: string;
  readonly eventId: string;
  readonly partId: string;
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly instrument: InstrumentKind;
  readonly midiPitch: number;
  readonly pianoRootMidi: PianoZoneId;
  readonly pianoPlaybackRate: number;
  readonly vocalRootMidi: VocalZoneId;
  readonly vocalPlaybackRate: number;
  readonly velocity: number;
  readonly endVelocity: number;
  readonly audioStartSec: number;
  readonly durationSec: number;
  readonly timbre?: PartTimbrePlan;
}

export interface VoiceRendererPort {
  scheduleNote(cmd: ScheduledNoteCommand): void;
  cancelVoicesFrom(audioStartSec: number): void;
  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void;
  stopAll(fadeOutSec: number): void;
}

export interface PartMixTarget {
  readonly partId: string;
  readonly partMixGain: number;
  readonly vocalSendGain: number;
  readonly pianoSendGain: number;
}

export interface StageAcousticParams {
  readonly pan: number;
  readonly depthGainLinear: number;
  readonly lpfHz: number;
}

export type PlaybackPartRole = PartRole;

export interface PartMixBusPort {
  ensurePartBus(partId: string, role: PlaybackPartRole): void;
  applyMixTargets(targets: readonly PartMixTarget[], rampSec: number): void;
  applyStageParams(partId: string, params: StageAcousticParams, rampSec: number): void;
  dispose(): void;
}

export interface TimbreFormantBusPort {
  applyTimbreFormants(
    partId: string,
    timbre: PartTimbrePlan | undefined,
    rampSec: number
  ): void;
}

export interface AuditionNoteCommand {
  readonly midiPitch: number;
  readonly pianoRootMidi: PianoZoneId;
  readonly pianoPlaybackRate: number;
  readonly vocalRootMidi: VocalZoneId;
  readonly vocalPlaybackRate: number;
  readonly role: PlaybackPartRole;
  readonly velocity: number;
  readonly durationSec: number;
  readonly timbre?: PartTimbrePlan;
}

export interface AuditionVoicePort {
  playChord(commands: readonly AuditionNoteCommand[]): void;
  stopAll(fadeOutSec: number): void;
}

export interface PlaybackLogEvent {
  readonly level: "info" | "warn" | "error";
  readonly event: string;
  readonly fields?: Readonly<Record<string, string | number | boolean>>;
}

export interface PlaybackLoggerPort {
  log(entry: PlaybackLogEvent): void;
  isEnabled(): boolean;
}

export type PlaybackQualityMode = "fast-offline" | "studio-samples";

export interface DecodedStudioZoneAsset {
  readonly family: StudioBankFamily;
  readonly zoneId: number;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly loop: boolean;
  readonly loopStartSec: number;
  readonly loopEndSec: number;
  readonly audioBuffer: AudioBuffer;
}

export type StudioAssetLoadResult =
  | {
      readonly ok: true;
      readonly decodedZones: number;
      readonly hasImpulseResponse: boolean;
      readonly elapsedMs: number;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "invalid-url"
        | "timeout"
        | "fetch-error"
        | "decode-error"
        | "no-context"
        | "loop-discontinuity"
        | "disposed";
      readonly detail: string;
    };

export interface StudioSampleLoaderPort {
  prefetchForEvents(events: readonly TimedEvent[], timeoutMs: number): Promise<StudioAssetLoadResult>;
  resolveZoneAsset(
    instrument: InstrumentKind | StudioBankFamily,
    midiPitch: number
  ):
    | {
        readonly asset: DecodedStudioZoneAsset;
        readonly playbackRate: number;
        readonly catalog: StudioBankCatalog;
      }
    | undefined;
  getImpulseResponse(): AudioBuffer | null;
  dispose(): void;
}

export interface HallReverbTelemetry {
  readonly supported: boolean;
  readonly active: boolean;
  readonly wetGain: number;
  readonly irSource: "none" | "synthetic-fallback" | "decoded-studio";
  readonly partSendCount: number;
}

export interface HallReverbBusPort {
  setReverbWetGain(wetGain: number, rampSec: number): void;
  setPartReverbSend(partId: string, sendGain: number, rampSec: number): void;
  setReverbImpulseResponse(buffer: AudioBuffer | null): void;
  getReverbTelemetry(): HallReverbTelemetry;
}

export interface PlaybackQualityPort {
  getQualityMode(): PlaybackQualityMode;
  setQualityMode(mode: PlaybackQualityMode): void;
  onQualityModeChange(cb: (mode: PlaybackQualityMode) => void): () => void;
}

export interface OfflineStudioZonePcm {
  readonly family: StudioBankFamily;
  readonly zoneId: number;
  readonly sampleRate: number;
  readonly samples: Float32Array;
  readonly loop: boolean;
  readonly loopStartSample: number;
  readonly loopEndSample: number;
}

export interface OfflineStudioZoneResolution {
  readonly zone: OfflineStudioZonePcm;
  readonly playbackRate: number;
}

export interface OfflineStereoIrPcm {
  readonly sampleRate: number;
  readonly left: Float32Array;
  readonly right: Float32Array;
}

export interface OfflineStudioAssetResolverPort {
  resolveZonePcm(
    instrument: InstrumentKind | StudioBankFamily,
    midiPitch: number
  ): OfflineStudioZoneResolution | undefined;
  getImpulseResponsePcm(): OfflineStereoIrPcm | null;
}

export interface AudioSpectrumFrame {
  readonly frequencyData: Uint8Array;
  readonly timeDomainData: Uint8Array;
  readonly sampleRate: number;
  readonly fftSize: number;
}

export interface AudioSpectrumTapPort {
  sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null;
}

export type SoundEngineId = "fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont";
export type SoundEnginePhase = "idle" | "loading" | "ready" | "fallback" | "error";

export type SoundEngineFallbackReason =
  | "force-synth-locked"
  | "not-registered"
  | "load-failed"
  | "activation-failed"
  | "offline"
  | "http-error"
  | "timeout"
  | "invalid-manifest"
  | "cancelled"
  | "disposed";

export interface SoundbankProgressEvent {
  readonly engineId?: SoundEngineId;
  readonly phase: "manifest" | "asset";
  readonly assetPath: string;
  readonly loadedBytes: number;
  readonly totalBytes: number | null;
  readonly fraction: number | null;
  readonly fromCache: boolean;
}

export interface SoundEngineStatus {
  readonly activeEngineId: SoundEngineId;
  readonly requestedEngineId: SoundEngineId;
  readonly phase: SoundEnginePhase;
  readonly progress: SoundbankProgressEvent | null;
  readonly fallbackReason?: SoundEngineFallbackReason;
  readonly detail?: string;
  readonly generation: number;
}

export type SoundbankLoadFailureReason =
  | "invalid-url"
  | "offline"
  | "http-error"
  | "timeout"
  | "invalid-manifest"
  | "size-limit-exceeded"
  | "aborted"
  | "disposed";

export interface SoundbankLoadFailure {
  readonly ok: false;
  readonly reason: SoundbankLoadFailureReason;
  readonly detail: string;
  readonly status?: number;
}

export type SoundbankManifestLoadResult =
  | { readonly ok: true; readonly manifest: SoundbankManifest; readonly url: string; readonly fromCache: boolean }
  | SoundbankLoadFailure;

export type SoundbankAssetLoadResult =
  | { readonly ok: true; readonly buffer: ArrayBuffer; readonly url: string; readonly bytes: number; readonly fromCache: boolean }
  | SoundbankLoadFailure;

export interface SoundbankLoadOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly onProgress?: (event: SoundbankProgressEvent) => void;
  readonly engineId?: SoundEngineId;
  readonly expectedBytes?: number;
  readonly maxBytes?: number;
  readonly versionToken?: string;
  readonly bypassCache?: boolean;
}

export interface SoundbankLoaderPort {
  loadManifest(manifestPath: string, options?: SoundbankLoadOptions): Promise<SoundbankManifestLoadResult>;
  loadAsset(assetPath: string, options?: SoundbankLoadOptions): Promise<SoundbankAssetLoadResult>;
  dispose(): void;
}

export interface SoundEnginePluginActivateOptions {
  readonly signal: AbortSignal;
  readonly onProgress?: (event: SoundbankProgressEvent) => void;
  readonly events?: readonly TimedEvent[];
  readonly partTimbres?: readonly PartTimbrePlan[];
}

export type SoundEnginePluginActivateResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">;
      readonly detail: string;
    };

export interface SoundEnginePlugin {
  readonly id: SoundEngineId;
  activate(options: SoundEnginePluginActivateOptions): Promise<SoundEnginePluginActivateResult>;
  getVoiceRenderer(): VoiceRendererPort | null;
  deactivate(releaseFadeSec: number): void;
  dispose(): void;
}

export type SoundEngineLoader = () => Promise<SoundEnginePlugin>;

export type SoundEngineActivationResult =
  | { readonly ok: true; readonly activeEngineId: SoundEngineId; readonly status: SoundEngineStatus }
  | {
      readonly ok: false;
      readonly activeEngineId: SoundEngineId;
      readonly reason: SoundEngineFallbackReason;
      readonly detail: string;
      readonly status: SoundEngineStatus;
    };

export interface SoundEngineRegistrar {
  register(id: SoundEngineId, loader: SoundEngineLoader): void;
}

export type LocalSoundFontStorageTier = "indexeddb" | "cache" | "memory";

export type LocalSoundFontErrorReason =
  | "empty-buffer"
  | "size-limit-exceeded"
  | "invalid-soundfont"
  | "force-synth-locked"
  | "disposed"
  | "storage-error";

export interface LocalSoundFontMetadata {
  readonly name: string;
  readonly bytes: number;
  readonly format: "sf2" | "sf3";
  readonly presetCount: number;
  readonly updatedAt: number;
  readonly storage: LocalSoundFontStorageTier;
}

export interface LoadLocalSoundFontOptions {
  readonly activate?: boolean;
}

export type LoadLocalSoundFontResult =
  | {
      readonly ok: true;
      readonly metadata: LocalSoundFontMetadata;
      readonly activation?: SoundEngineActivationResult;
    }
  | {
      readonly ok: false;
      readonly reason: LocalSoundFontErrorReason;
      readonly detail: string;
    };

export type ClearLocalSoundFontResult =
  | {
      readonly ok: true;
      readonly cleared: boolean;
      readonly activation?: SoundEngineActivationResult;
    }
  | {
      readonly ok: false;
      readonly reason: "disposed" | "storage-error";
      readonly detail: string;
    };

export interface SoundEngineActivateOptions {
  readonly forceReload?: boolean;
}

export type LocalSoundFontSaveResult =
  | { readonly ok: true; readonly metadata: LocalSoundFontMetadata }
  | {
      readonly ok: false;
      readonly reason: Exclude<LocalSoundFontErrorReason, "force-synth-locked" | "disposed">;
      readonly detail: string;
    };

export interface LocalSoundFontStoredBank {
  readonly buffer: ArrayBuffer;
  readonly metadata: LocalSoundFontMetadata;
}

export type LocalSoundFontClearResult =
  | { readonly ok: true; readonly cleared: boolean }
  | { readonly ok: false; readonly reason: "storage-error"; readonly detail: string };

export interface LocalSoundFontStorePort {
  save(buffer: ArrayBuffer, name: string): Promise<LocalSoundFontSaveResult>;
  load(): Promise<LocalSoundFontStoredBank | null>;
  getMetadata(): Promise<LocalSoundFontMetadata | null>;
  clear(): Promise<LocalSoundFontClearResult>;
}

export interface LocalSoundFontControlPort {
  loadLocalSoundFont(
    buffer: ArrayBuffer,
    name: string,
    options?: LoadLocalSoundFontOptions
  ): Promise<LoadLocalSoundFontResult>;
  clearLocalSoundFont(): Promise<ClearLocalSoundFontResult>;
  getLocalSoundFont(): LocalSoundFontMetadata | null;
}

export interface SoundEngineRegistry {
  activate(
    id: SoundEngineId,
    events?: readonly TimedEvent[],
    options?: SoundEngineActivateOptions
  ): Promise<SoundEngineActivationResult>;
  getActiveVoiceRenderer(): VoiceRendererPort | null;
  getStatus(): SoundEngineStatus;
  onStatusChange(cb: (status: SoundEngineStatus) => void): () => void;
  dispose(): void;
}

export interface SoundEngineControlPort extends LocalSoundFontControlPort {
  getSoundEngine(): SoundEngineId;
  setSoundEngine(id: SoundEngineId): Promise<SoundEngineActivationResult>;
  getSoundEngineStatus(): SoundEngineStatus;
  onSoundEngineStatus(cb: (status: SoundEngineStatus) => void): () => void;
}
