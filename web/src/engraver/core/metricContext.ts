import type { EventDTO, MeasureMetaDTO, TimeSignature } from "../../contracts/score";
import { Rational } from "../../contracts/rational";
import { EngraverError } from "./errors";

/** Encapsulates meter, pickup anacrusis capacity, metric origin, and <mRest> rules for a measure. */
export class MetricContext {
  private readonly meta: MeasureMetaDTO;
  private readonly activeTimeSignature: TimeSignature;
  private readonly pickupCap: Rational | null;
  private readonly hasPickupInScore: boolean;

  constructor(
    meta: MeasureMetaDTO,
    activeTimeSignature: TimeSignature,
    hasPickupInScore = false
  ) {
    if (
      !Number.isInteger(activeTimeSignature.beats) ||
      activeTimeSignature.beats < 1 ||
      !Number.isInteger(activeTimeSignature.beatType) ||
      activeTimeSignature.beatType < 1
    ) {
      throw new EngraverError("ErrInvalidScoreInput", "Invalid time signature", {
        timeSignature: activeTimeSignature,
      });
    }
    this.meta = meta;
    this.activeTimeSignature = activeTimeSignature;
    const fullBar = Rational.of(activeTimeSignature.beats, activeTimeSignature.beatType);

    if (meta.capacityOverride !== undefined) {
      if (meta.index !== 0) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          "capacityOverride is only permitted on measure index 0",
          { measureId: meta.measureId, index: meta.index }
        );
      }
      const override = Rational.fromFraction(meta.capacityOverride);
      if (!override.isPositive() || !override.lt(fullBar)) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          "Pickup capacityOverride must satisfy 0 < cap < barDuration",
          { measureId: meta.measureId, override, fullBar }
        );
      }
      this.pickupCap = override;
    } else {
      this.pickupCap = null;
    }

    this.hasPickupInScore = hasPickupInScore || this.pickupCap !== null;
  }

  timeSignature(): TimeSignature {
    return this.activeTimeSignature;
  }

  barDuration(): Rational {
    return Rational.of(this.activeTimeSignature.beats, this.activeTimeSignature.beatType);
  }

  isPickup(): boolean {
    return this.pickupCap !== null;
  }

  effectiveCapacity(): Rational {
    return this.pickupCap ?? this.barDuration();
  }

  /** Offset from start of an ideal full bar where this measure's contents begin. */
  metricOrigin(): Rational {
    return this.pickupCap !== null ? this.barDuration().sub(this.pickupCap) : Rational.ZERO;
  }

  /** Display bar number: 0 for pickup bar 0, otherwise 1-based (or index when pickup exists). */
  displayBarNumber(index: number): number {
    if (this.isPickup()) {
      return 0;
    }
    return this.hasPickupInScore ? index : index + 1;
  }

  /** EI-2 strict multi-voice <mRest> predicate: single voice, non-pickup, single full-bar rest. */
  isWholeBarMRest(events: readonly EventDTO[], voiceCount = 1): boolean {
    if (voiceCount !== 1 || this.isPickup() || events.length !== 1) {
      return false;
    }
    const only = events[0];
    if (!only || only.kind !== "rest" || only.tuplet !== undefined) {
      return false;
    }
    return Rational.fromFraction(only.duration).equals(this.effectiveCapacity());
  }
}
