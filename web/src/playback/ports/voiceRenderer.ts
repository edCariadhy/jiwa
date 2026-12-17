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
