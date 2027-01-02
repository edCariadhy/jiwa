import type { Fraction, PartRole, TimbrePresetID, VoiceSlot } from "./score";

export type InstrumentKind =
  | "vocal"
  | "piano"
  | "strings"
  | "woodwind"
  | "brass"
  | "organ";

export interface TimedEvent {
  readonly eventId: string;
  readonly tiedEventIds?: readonly string[];
  readonly partId: string;
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly measureId: string;
  readonly instrument: InstrumentKind;
  readonly timbrePresetId?: TimbrePresetID;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
  readonly timingOffsetUs: number;
  readonly midiPitch: number;
  readonly velocity: number;
  readonly endVelocity: number;
}

export interface PlayheadSpan {
  readonly eventId: string;
  readonly tiedFromId?: string;
  readonly partId: string;
  readonly staffId: string;
  readonly measureId: string;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
}

export interface MeasureSpan {
  readonly measureId: string;
  readonly measureIndex: number;
  readonly measureNumber: number;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
  readonly beatDurationSec: number;
}

export interface PartTimbrePlan {
  readonly partId: string;
  readonly presetId: TimbrePresetID;
  readonly basePresetId: TimbrePresetID;
  readonly instrument: InstrumentKind;
  readonly midiProgram: number;
  readonly brightnessPct: number;
  readonly attackMs: number;
  readonly releaseMs: number;
  readonly vibratoDepthCents: number;
  readonly vibratoRateTenthsHz: number;
  readonly warmthPct: number;
  readonly vowelMorphPct: number;
}

export interface PlaybackPlan {
  readonly scoreRevision: number;
  readonly tempoBpm: number;
  readonly totalDurationBeat: Fraction;
  readonly totalDurationSec: number;
  readonly partTimbres?: readonly PartTimbrePlan[];
  readonly events: readonly TimedEvent[];
  readonly playheadSpans: readonly PlayheadSpan[];
  readonly measureSpans: readonly MeasureSpan[];
}

export type AudioBackendMode = "idle" | "loading" | "hybrid-samples" | "synth-fallback";
export type TransportState = "stopped" | "playing" | "paused";
export type MixMode = "full" | "spotlight" | "hard-solo" | "missing-one";

export interface MixState {
  readonly mode: MixMode;
  readonly focusedPartId: string | null;
  readonly mutedPartIds: readonly string[];
}

export interface StagePosition {
  readonly x: number;
  readonly y: number;
}

export interface LoopBracket {
  readonly startMeasureIndex: number;
  readonly endMeasureIndex: number;
}

export interface TempoTrainerConfig {
  readonly rateBps: number;
  readonly rampStepBps: number;
}

export interface PlayheadFrame {
  readonly timeSec: number;
  readonly effectiveRateBps: number;
  readonly activeMeasureId: string | null;
  readonly activeEventIdsByStaff: Readonly<Record<string, string>>;
  readonly progressInMeasure: number;
  readonly activeEventId: string | null;
  readonly progressInEvent: number;
}

export interface PlaybackPort {
  unlock(): void;
  loadPlan(plan: PlaybackPlan): void;
  hotSwapPlan(plan: PlaybackPlan): void;
  play(fromSec?: number): Promise<void>;
  pause(): number;
  stop(): void;
  setMixState(mix: MixState): void;
  setStagePosition(partId: string, pos: StagePosition): void;
  setLoopBracket(loop: LoopBracket | null): void;
  setTempoTrainer(config: TempoTrainerConfig): void;
  auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void;
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onRateChange(cb: (rateBps: number) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
  dispose(): void;
}

export interface StemExportRequest {
  readonly plan: PlaybackPlan;
  readonly mix: MixState;
  readonly loopBracket?: LoopBracket | null;
  readonly tempo?: TempoTrainerConfig;
  readonly stagePositions?: Readonly<Record<string, StagePosition>>;
  readonly sampleRate?: number; // integer in [8000..96000], default 22050
}

export interface StemExportResult {
  readonly wavBytes: Uint8Array;
  readonly sampleRate: number;
  readonly channels: 2;
  readonly frameCount: number;
  readonly durationSec: number;
  readonly peakLinear: number;
}

export interface StemExportPort {
  renderStem(request: StemExportRequest): StemExportResult;
}
