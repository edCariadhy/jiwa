import type { Fraction, MeasureMetaDTO, TimeSignature } from "./score";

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
 * Immutable exact rational number normalized by GCD with positive denominator,
 * matching pkg/core/measure Fraction invariants.
 */
export class Rational {
  public static readonly ZERO = new Rational(0, 1);
  public static readonly QUARTER = new Rational(1, 4);
  public static readonly ONE = new Rational(1, 1);
  public static readonly WHOLE = Rational.ONE;

  public readonly num: number;
  public readonly den: number;

  private constructor(num: number, den: number) {
    this.num = num;
    this.den = den;
  }

  /** Constructs a normalized Rational, rejecting non-integers or non-positive denominators. */
  public static of(num: number, den: number): Rational {
    if (!Number.isInteger(num) || !Number.isInteger(den) || den <= 0) {
      throw new RangeError(`Invalid rational fraction: ${num}/${den}`);
    }
    if (num === 0) {
      return Rational.ZERO;
    }
    const g = gcd(num, den);
    return new Rational(num / g, den / g);
  }

  /** Converts a contract Fraction DTO into a validated Rational. */
  public static fromFraction(f: Fraction): Rational {
    if (!f || typeof f !== "object") {
      throw new RangeError("Missing fraction DTO");
    }
    return Rational.of(f.num, f.den);
  }

  /** Computes the effective beat capacity of a measure (pickup override or active meter). */
  public static effectiveCapacity(meta: MeasureMetaDTO, rootTimeSig: TimeSignature): Rational {
    if (meta.capacityOverride !== undefined) {
      return Rational.fromFraction(meta.capacityOverride);
    }
    const ts = meta.timeSignature ?? rootTimeSig;
    return Rational.of(ts.beats, ts.beatType);
  }

  public add(other: Rational): Rational {
    const g = gcd(this.den, other.den);
    const denA = this.den / g;
    const denB = other.den / g;
    return Rational.of(this.num * denB + other.num * denA, denA * other.den);
  }

  public sub(other: Rational): Rational {
    const g = gcd(this.den, other.den);
    const denA = this.den / g;
    const denB = other.den / g;
    return Rational.of(this.num * denB - other.num * denA, denA * other.den);
  }

  public mul(other: Rational): Rational {
    return Rational.of(this.num * other.num, this.den * other.den);
  }

  public div(other: Rational): Rational {
    if (other.num === 0) {
      throw new RangeError("Division by zero rational");
    }
    const sign = other.num < 0 ? -1 : 1;
    return Rational.of(sign * this.num * other.den, this.den * Math.abs(other.num));
  }

  public compare(other: Rational): -1 | 0 | 1 {
    const lhs = this.num * other.den;
    const rhs = other.num * this.den;
    if (lhs < rhs) return -1;
    if (lhs > rhs) return 1;
    return 0;
  }

  public equals(other: Rational): boolean {
    return this.num === other.num && this.den === other.den;
  }

  public isZero(): boolean {
    return this.num === 0;
  }

  public isPositive(): boolean {
    return this.num > 0;
  }

  public lt(other: Rational): boolean {
    return this.compare(other) < 0;
  }

  public lte(other: Rational): boolean {
    return this.compare(other) <= 0;
  }

  public gt(other: Rational): boolean {
    return this.compare(other) > 0;
  }

  public gte(other: Rational): boolean {
    return this.compare(other) >= 0;
  }

  /** True iff this rational is an un-dotted plain dyadic note duration (1/2^k, k in 0..5). */
  public isDyadic(): boolean {
    return this.num === 1 && this.den >= 1 && this.den <= 32 && (this.den & (this.den - 1)) === 0;
  }

  /** Exact Euclidean integer bucket index for metric beaming without floating-point rounding. */
  public bucketIndex(bucketSize: Rational): number {
    if (!bucketSize.isPositive()) {
      throw new RangeError("Bucket size must be positive");
    }
    const n = this.num * bucketSize.den;
    const d = this.den * bucketSize.num;
    const rem = ((n % d) + d) % d;
    return (n - rem) / d;
  }

  public toFractionDTO(): Fraction {
    return { num: this.num, den: this.den };
  }

  public toDisplayString(): string {
    return `${this.num}/${this.den}`;
  }
}
