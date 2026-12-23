import { EngraverError } from "./errors";
import { Rational } from "../../contracts/rational";

export type MeiDur = "1" | "2" | "4" | "8" | "16" | "32";

export interface TupletRatio {
  readonly num: number;
  readonly numbase: number;
}

const DYADIC_DENOMINATORS: readonly (readonly [number, MeiDur])[] = [
  [1, "1"],
  [2, "2"],
  [4, "4"],
  [8, "8"],
  [16, "16"],
  [32, "32"],
];

/** Value object mapping any positive Rational duration to MEI @dur + optional exact <tuplet>. */
export class DurationSpec {
  readonly dur: MeiDur;
  readonly tuplet: TupletRatio | null;

  private constructor(dur: MeiDur, tuplet: TupletRatio | null) {
    this.dur = dur;
    this.tuplet = tuplet;
  }

  /** Converts a positive Rational into a plain dyadic @dur or exact non-dyadic tuplet wrapper. */
  static fromRational(duration: Rational): DurationSpec {
    if (!duration.isPositive()) {
      throw new EngraverError("ErrInvalidScoreInput", "Event duration must be positive", {
        duration,
      });
    }

    if (duration.isDyadic()) {
      const match = DYADIC_DENOMINATORS.find(([den]) => den === duration.den);
      if (match) {
        return new DurationSpec(match[1], null);
      }
    }

    // Smallest dyadic base b = 1 / 2^k >= duration (clamped k in 0..5).
    let chosenDen = 1;
    let chosenDur: MeiDur = "1";
    for (const [den, label] of DYADIC_DENOMINATORS) {
      if (duration.num * den <= duration.den) {
        chosenDen = den;
        chosenDur = label;
      } else {
        break;
      }
    }

    const ratio = Rational.of(duration.den, duration.num * chosenDen);
    return new DurationSpec(chosenDur, { num: ratio.num, numbase: ratio.den });
  }

  isTuplet(): boolean {
    return this.tuplet !== null;
  }

  wrapXml(innerXml: string): string {
    if (this.tuplet === null) {
      return innerXml;
    }
    return `<tuplet num="${this.tuplet.num}" numbase="${this.tuplet.numbase}" bracket.visible="false" num.visible="false">${innerXml}</tuplet>`;
  }
}
