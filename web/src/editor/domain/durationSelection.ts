import type { TimeSignature } from "../../contracts";
import { Rational } from "../../contracts";

export type DurationSlot = "1" | "2" | "3" | "4" | "5" | "6" | "7";

const DYADIC_DENOMINATORS: Record<Exclude<DurationSlot, "7">, number> = {
  "1": 32,
  "2": 16,
  "3": 8,
  "4": 4,
  "5": 2,
  "6": 1,
};

const DOT_MULTIPLIER = Rational.of(3, 2);

/**
 * Sticky keyboard duration selection (slots 1..6 dyadic, slot 7 = 1/beatType) with optional dot (×3/2).
 */
export class DurationSelection {
  public static readonly DEFAULT = new DurationSelection("4", false);

  public readonly slot: DurationSlot;
  public readonly dotted: boolean;

  private constructor(slot: DurationSlot, dotted: boolean) {
    this.slot = slot;
    this.dotted = dotted;
  }

  public static fromSlot(slot: DurationSlot, dotted = false): DurationSelection {
    return new DurationSelection(slot, dotted);
  }

  public withSlot(slot: DurationSlot): DurationSelection {
    return new DurationSelection(slot, this.dotted);
  }

  public withDottedToggled(): DurationSelection {
    return new DurationSelection(this.slot, !this.dotted);
  }

  public resolveFraction(activeTimeSig: TimeSignature): Rational {
    const base =
      this.slot === "7"
        ? Rational.of(1, activeTimeSig.beatType)
        : Rational.of(1, DYADIC_DENOMINATORS[this.slot]);
    return this.dotted ? base.mul(DOT_MULTIPLIER) : base;
  }

  public label(activeTimeSig: TimeSignature): string {
    return this.resolveFraction(activeTimeSig).toDisplayString();
  }

  public isMeterBeatUnit(): boolean {
    return this.slot === "7";
  }

  public equals(other: DurationSelection): boolean {
    return this.slot === other.slot && this.dotted === other.dotted;
  }
}
