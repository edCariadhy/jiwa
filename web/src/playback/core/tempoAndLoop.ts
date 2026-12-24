import type { LoopBracket, MeasureSpan, TempoTrainerConfig } from "../../contracts/playback";
import { PlaybackDomainError } from "./errors";

export const MIN_RATE_BPS = 5000;
export const MAX_RATE_BPS = 12500;
export const DEFAULT_RATE_BPS = 10000;
export const MAX_AUTO_RAMP_BPS = 10000;
export const RAMP_STEP_VALUE_BPS = 500;

/**
 * Value Object governing basis-point client-side Tempo Trainer rates
 * and +5%/loop auto-ramping strictly capped at 100% (10000 bps).
 */
export class TempoTrainerState {
  readonly rateBps: number;
  readonly rampStepBps: number;

  private constructor(rateBps: number, rampStepBps: number) {
    this.rateBps = rateBps;
    this.rampStepBps = rampStepBps;
  }

  static default(): TempoTrainerState {
    return new TempoTrainerState(DEFAULT_RATE_BPS, 0);
  }

  static fromDTO(cfg: TempoTrainerConfig): TempoTrainerState {
    if (!cfg || typeof cfg !== "object") {
      throw new PlaybackDomainError(
        "ErrInvalidTempoTrainer",
        "TempoTrainerConfig must be an object."
      );
    }
    if (!Number.isInteger(cfg.rateBps) || cfg.rateBps < MIN_RATE_BPS || cfg.rateBps > MAX_RATE_BPS) {
      throw new PlaybackDomainError(
        "ErrInvalidTempoTrainer",
        `rateBps must be an integer in [${MIN_RATE_BPS}..${MAX_RATE_BPS}], got ${String(cfg.rateBps)}`,
        { rateBps: cfg.rateBps }
      );
    }
    if (cfg.rampStepBps !== 0 && cfg.rampStepBps !== RAMP_STEP_VALUE_BPS) {
      throw new PlaybackDomainError(
        "ErrInvalidTempoTrainer",
        `rampStepBps must be 0 or ${RAMP_STEP_VALUE_BPS}, got ${String(cfg.rampStepBps)}`,
        { rampStepBps: cfg.rampStepBps }
      );
    }
    return new TempoTrainerState(cfg.rateBps, cfg.rampStepBps);
  }

  rateMultiplier(): number {
    return this.rateBps / DEFAULT_RATE_BPS;
  }

  scaleDurationSec(canonicalSec: number): number {
    return canonicalSec / this.rateMultiplier();
  }

  advanceOnLoopWrap(): { readonly next: TempoTrainerState; readonly changed: boolean } {
    if (this.rampStepBps === 0 || this.rateBps >= MAX_AUTO_RAMP_BPS) {
      return { next: this, changed: false };
    }
    const nextRate = Math.min(MAX_AUTO_RAMP_BPS, this.rateBps + this.rampStepBps);
    if (nextRate === this.rateBps) {
      return { next: this, changed: false };
    }
    return {
      next: new TempoTrainerState(nextRate, this.rampStepBps),
      changed: true,
    };
  }

  toDTO(): TempoTrainerConfig {
    return {
      rateBps: this.rateBps,
      rampStepBps: this.rampStepBps,
    };
  }
}

/**
 * Value Object modeling a validated 0-based inclusive bar-range Loop Bracket
 * resolved against gapless MeasureSpan geometry.
 */
export class LoopWindow {
  readonly startMeasureIndex: number;
  readonly endMeasureIndex: number;
  readonly startSec: number;
  readonly endSec: number;

  private constructor(
    startMeasureIndex: number,
    endMeasureIndex: number,
    startSec: number,
    endSec: number
  ) {
    this.startMeasureIndex = startMeasureIndex;
    this.endMeasureIndex = endMeasureIndex;
    this.startSec = startSec;
    this.endSec = endSec;
  }

  static fromBracket(
    bracket: LoopBracket,
    measureSpans: readonly MeasureSpan[]
  ): LoopWindow {
    if (!bracket || typeof bracket !== "object") {
      throw new PlaybackDomainError("ErrInvalidLoopBracket", "LoopBracket must be an object.");
    }
    if (
      !Number.isInteger(bracket.startMeasureIndex) ||
      !Number.isInteger(bracket.endMeasureIndex) ||
      bracket.startMeasureIndex < 0 ||
      bracket.startMeasureIndex > bracket.endMeasureIndex
    ) {
      throw new PlaybackDomainError(
        "ErrInvalidLoopBracket",
        `Invalid loop bracket range [${String(bracket.startMeasureIndex)}..${String(bracket.endMeasureIndex)}]`
      );
    }

    if (measureSpans.length > 0 && bracket.endMeasureIndex >= measureSpans.length) {
      throw new PlaybackDomainError(
        "ErrInvalidLoopBracket",
        `Loop bracket endMeasureIndex ${bracket.endMeasureIndex} exceeds measure count ${measureSpans.length}`
      );
    }

    if (measureSpans.length === 0) {
      return new LoopWindow(bracket.startMeasureIndex, bracket.endMeasureIndex, 0, 0);
    }

    const startMeasure = measureSpans[bracket.startMeasureIndex]!;
    const endMeasure = measureSpans[bracket.endMeasureIndex]!;
    return new LoopWindow(
      bracket.startMeasureIndex,
      bracket.endMeasureIndex,
      startMeasure.startSec,
      endMeasure.startSec + endMeasure.durationSec
    );
  }

  durationSec(): number {
    return Math.max(0, this.endSec - this.startSec);
  }

  contains(songSec: number): boolean {
    return songSec >= this.startSec - 1e-9 && songSec < this.endSec - 1e-9;
  }

  reclampTo(nextMeasureSpans: readonly MeasureSpan[]): LoopWindow | null {
    if (nextMeasureSpans.length === 0) {
      return null;
    }
    const maxIdx = nextMeasureSpans.length - 1;
    const startIdx = Math.min(this.startMeasureIndex, maxIdx);
    const endIdx = Math.max(startIdx, Math.min(this.endMeasureIndex, maxIdx));
    return LoopWindow.fromBracket({ startMeasureIndex: startIdx, endMeasureIndex: endIdx }, nextMeasureSpans);
  }

  toBracket(): LoopBracket {
    return {
      startMeasureIndex: this.startMeasureIndex,
      endMeasureIndex: this.endMeasureIndex,
    };
  }
}
