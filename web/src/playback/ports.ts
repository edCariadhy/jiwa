import type { InstrumentKind, PartTimbrePlan } from "../contracts/playback";
import type { PartRole, VoiceSlot } from "../contracts/score";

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
