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

export interface PlaybackLogEvent {
  readonly level: "info" | "warn" | "error";
  readonly event: string;
  readonly fields?: Readonly<Record<string, string | number | boolean>>;
}

export interface PlaybackLoggerPort {
  log(entry: PlaybackLogEvent): void;
  isEnabled(): boolean;
}

export type PitchZoneId = 48 | 51 | 54 | 57 | 60 | 63 | 66 | 69 | 72 | 75 | 78 | 81 | 84;

export interface DecodedZoneBuffer {
  readonly zoneId: PitchZoneId;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly trimmedLeadingSamples: number;
  readonly audioBuffer: AudioBuffer;
}

export type SampleDecodeResult =
  | { readonly ok: true; readonly decodedCount: number; readonly elapsedMs: number }
  | {
      readonly ok: false;
      readonly reason: "timeout" | "fetch-error" | "decode-error" | "no-context";
      readonly detail: string;
    };

export interface SampleLoaderPort {
  ensureZonesDecoded(zoneIds: readonly PitchZoneId[], timeoutMs: number): Promise<SampleDecodeResult>;
  getDecodedBuffer(zoneId: PitchZoneId): DecodedZoneBuffer | undefined;
  dispose(): void;
}

export interface ScheduledNoteCommand {
  readonly eventId: string;
  readonly midiPitch: number;
  readonly rootMidi: number;
  readonly playbackRate: number;
  readonly velocity: number;
  readonly audioStartSec: number;
  readonly durationSec: number;
}

export interface VoiceRendererPort {
  scheduleNote(cmd: ScheduledNoteCommand): void;
  stopAll(fadeOutSec: number): void;
  mode(): "piano" | "synth-fallback";
}
