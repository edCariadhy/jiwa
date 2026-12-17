import type { Fraction } from "./score";

export interface TimedEvent {
  readonly eventId: string;
  readonly measureId: string;
  readonly startBeat: Fraction;     // Exact whole-note rational offset from score start
  readonly durationBeat: Fraction;  // Exact whole-note rational duration
  readonly startSec: number;        // Gapless: ev[i].startSec + ev[i].durationSec === ev[i+1].startSec
  readonly durationSec: number;
  readonly isRest: boolean;
  readonly midiPitch: number;       // 48..96 for notes; -1 for rests
  readonly velocity: number;        // 90 for notes; 0 for rests
}

export interface PlaybackPlan {
  readonly scoreRevision: number;
  readonly tempoBpm: number;
  readonly totalDurationBeat: Fraction;
  readonly totalDurationSec: number;
  readonly events: readonly TimedEvent[];
}

export type AudioBackendMode = "idle" | "loading" | "piano" | "synth-fallback";
export type TransportState = "stopped" | "playing" | "paused";

export interface PlayheadFrame {
  readonly timeSec: number;
  readonly activeEventId: string | null;
  readonly activeMeasureId: string | null;
  readonly progressInEvent: number; // [0..1] for smooth linear interpolation to next anchorX
}

export interface PlaybackPort {
  unlock(): void; // MUST be called synchronously inside user gesture handler
  loadPlan(plan: PlaybackPlan): void;
  play(fromSec?: number): Promise<void>;
  pause(): number; // Returns frozen pausedSec
  stop(): void;
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
  dispose(): void;
}
