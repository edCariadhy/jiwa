import { Rational } from "../../contracts/rational";
import { EngraverError } from "./errors";

export type MeiDur = "1" | "2" | "4" | "8" | "16" | "32" | "64";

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
  [64, "64"],
];

const DEN_TO_DUR: ReadonlyMap<number, MeiDur> = new Map(DYADIC_DENOMINATORS);

/** Value object mapping any positive Rational duration to plain/@dots MEI @dur or exact <tuplet>. */
export class DurationSpec {
  readonly dur: MeiDur;
  readonly dots: 0 | 1 | 2;
  readonly tuplet: TupletRatio | null;

  private constructor(dur: MeiDur, dots: 0 | 1 | 2, tuplet: TupletRatio | null) {
    this.dur = dur;
    this.dots = dots;
    this.tuplet = tuplet;
  }

  /** Resolves plain dyadic, single-dotted, double-dotted, or exact non-dyadic tuplet in strict priority order. */
  static fromRational(duration: Rational): DurationSpec {
    if (!duration.isPositive()) {
      throw new EngraverError("ErrInvalidScoreInput", "Event duration must be positive", {
        duration,
      });
    }

    // 1. Plain dyadic: 1 / 2^k (k in 0..6)
    if (duration.num === 1) {
      const dur = DEN_TO_DUR.get(duration.den);
      if (dur) {
        return new DurationSpec(dur, 0, null);
      }
    }

    // 2. Single-dotted dyadic: 3 / 2^(k+1) -> baseDen = den / 2 in {1..64}
    if (duration.num === 3 && duration.den % 2 === 0) {
      const dur = DEN_TO_DUR.get(duration.den / 2);
      if (dur) {
        return new DurationSpec(dur, 1, null);
      }
    }

    // 3. Double-dotted dyadic: 7 / 2^(k+2) -> baseDen = den / 4 in {1..64}
    if (duration.num === 7 && duration.den % 4 === 0) {
      const dur = DEN_TO_DUR.get(duration.den / 4);
      if (dur) {
        return new DurationSpec(dur, 2, null);
      }
    }

    // 4. Non-dyadic fallback: smallest dyadic base b = 1 / 2^k >= duration (k in 0..6).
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
    return new DurationSpec(chosenDur, 0, { num: ratio.num, numbase: ratio.den });
  }

  isTuplet(): boolean {
    return this.tuplet !== null;
  }

  isFlagged(): boolean {
    return (
      this.tuplet === null &&
      (this.dur === "8" || this.dur === "16" || this.dur === "32" || this.dur === "64")
    );
  }

  toMeiAttrs(): string {
    return this.dots > 0 ? `dur="${this.dur}" dots="${this.dots}"` : `dur="${this.dur}"`;
  }

  wrapXml(innerXml: string): string {
    if (this.tuplet === null) {
      return innerXml;
    }
    return `<tuplet num="${this.tuplet.num}" numbase="${this.tuplet.numbase}" bracket.visible="false" num.visible="false">${innerXml}</tuplet>`;
  }
}
