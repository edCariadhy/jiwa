import type { Fraction, MeasureMetaDTO, TimeSignature } from "../../contracts";

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

/**
 * Exact normalized rational beat/duration value object matching pkg/core Fraction invariants.
 */
export class RationalOffset {
  public static readonly ZERO = new RationalOffset(0, 1);
  public static readonly ONE = new RationalOffset(1, 1);

  public readonly num: number;
  public readonly den: number;

  private constructor(num: number, den: number) {
    this.num = num;
    this.den = den;
  }

  public static of(num: number, den: number): RationalOffset {
    if (!Number.isInteger(num) || !Number.isInteger(den) || den <= 0) {
      throw new RangeError(`Invalid rational fraction: ${num}/${den}`);
    }
    if (num === 0) {
      return RationalOffset.ZERO;
    }
    const g = gcd(num, den);
    return new RationalOffset(num / g, den / g);
  }

  public static fromFraction(f: Fraction): RationalOffset {
    return RationalOffset.of(f.num, f.den);
  }

  public static effectiveCapacity(
    meta: MeasureMetaDTO,
    rootTimeSig: TimeSignature,
  ): RationalOffset {
    if (meta.capacityOverride !== undefined) {
      return RationalOffset.fromFraction(meta.capacityOverride);
    }
    const ts = meta.timeSignature ?? rootTimeSig;
    return RationalOffset.of(ts.beats, ts.beatType);
  }

  public add(other: RationalOffset): RationalOffset {
    const g = gcd(this.den, other.den);
    const denA = this.den / g;
    const denB = other.den / g;
    return RationalOffset.of(this.num * denB + other.num * denA, denA * other.den);
  }

  public sub(other: RationalOffset): RationalOffset {
    const g = gcd(this.den, other.den);
    const denA = this.den / g;
    const denB = other.den / g;
    return RationalOffset.of(this.num * denB - other.num * denA, denA * other.den);
  }

  public compare(other: RationalOffset): -1 | 0 | 1 {
    const lhs = this.num * other.den;
    const rhs = other.num * this.den;
    if (lhs < rhs) return -1;
    if (lhs > rhs) return 1;
    return 0;
  }

  public equals(other: RationalOffset): boolean {
    return this.num === other.num && this.den === other.den;
  }

  public isZero(): boolean {
    return this.num === 0;
  }

  public isPositive(): boolean {
    return this.num > 0;
  }

  public lt(other: RationalOffset): boolean {
    return this.compare(other) < 0;
  }

  public lte(other: RationalOffset): boolean {
    return this.compare(other) <= 0;
  }

  public gt(other: RationalOffset): boolean {
    return this.compare(other) > 0;
  }

  public gte(other: RationalOffset): boolean {
    return this.compare(other) >= 0;
  }

  public toFractionDTO(): Fraction {
    return { num: this.num, den: this.den };
  }

  public toDisplayString(): string {
    return `${this.num}/${this.den}`;
  }
}
