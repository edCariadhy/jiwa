import type { InstrumentKind, PartTimbrePlan, TimedEvent } from "../contracts/playback";
import type { PartRole, VoiceSlot } from "../contracts/score";
import type { StudioBankCatalog, StudioBankFamily } from "./core/studioBankCatalog";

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
