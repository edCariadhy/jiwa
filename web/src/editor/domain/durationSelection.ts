import type { TimeSignature } from "../../contracts";
import { RationalOffset } from "./rational";

export type DurationSlot = "2" | "3" | "4" | "5" | "6" | "7";

const DYADIC_DENOMINATORS: Record<Exclude<DurationSlot, "7">, number> = {
  "2": 16,
  "3": 8,
  "4": 4,
  "5": 2,
  "6": 1,
};

/**
 * Sticky laptop duration selection (slots 2..6 dyadic + adaptive slot 7 = 1/beatType).
 */
export class DurationSelection {
  public static readonly DEFAULT = new DurationSelection("4");

  public readonly slot: DurationSlot;

  private constructor(slot: DurationSlot) {
    this.slot = slot;
  }

  public static fromSlot(slot: DurationSlot): DurationSelection {
    return new DurationSelection(slot);
  }

  public resolveFraction(activeTimeSig: TimeSignature): RationalOffset {
    if (this.slot === "7") {
      return RationalOffset.of(1, activeTimeSig.beatType);
    }
    return RationalOffset.of(1, DYADIC_DENOMINATORS[this.slot]);
  }

  public label(activeTimeSig: TimeSignature): string {
    return this.resolveFraction(activeTimeSig).toDisplayString();
  }

  public isMeterBeatUnit(): boolean {
    return this.slot === "7";
  }

  public equals(other: DurationSelection): boolean {
    return this.slot === other.slot;
  }
}
