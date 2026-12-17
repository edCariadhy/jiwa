import type { Fraction } from "../../contracts/score";
import { EngraverError } from "./errors";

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

/** Immutable exact rational number normalized by GCD with positive denominator. */
export class Rational {
  static readonly ZERO = new Rational(0, 1);
  static readonly QUARTER = new Rational(1, 4);
  static readonly WHOLE = new Rational(1, 1);

  readonly num: number;
  readonly den: number;

  private constructor(num: number, den: number) {
    this.num = num;
    this.den = den;
  }

  /** Constructs a normalized Rational, rejecting non-integers or non-positive denominators. */
  static of(num: number, den: number): Rational {
    if (!Number.isInteger(num) || !Number.isInteger(den) || den <= 0) {
      throw new EngraverError("ErrInvalidScoreInput", "Invalid rational fraction", { num, den });
    }
    if (num === 0) {
      return Rational.ZERO;
    }
    const divisor = gcd(num, den);
    return new Rational(num / divisor, den / divisor);
  }

  /** Converts a contract Fraction DTO into a validated Rational. */
  static fromFraction(fraction: Fraction): Rational {
    if (!fraction || typeof fraction !== "object") {
      throw new EngraverError("ErrInvalidScoreInput", "Missing fraction DTO");
    }
    return Rational.of(fraction.num, fraction.den);
  }

  add(other: Rational): Rational {
    return Rational.of(this.num * other.den + other.num * this.den, this.den * other.den);
  }

  sub(other: Rational): Rational {
    return Rational.of(this.num * other.den - other.num * this.den, this.den * other.den);
  }

  mul(other: Rational): Rational {
    return Rational.of(this.num * other.num, this.den * other.den);
  }

  div(other: Rational): Rational {
    if (other.num === 0) {
      throw new EngraverError("ErrInvalidScoreInput", "Division by zero rational");
    }
    const sign = other.num < 0 ? -1 : 1;
    return Rational.of(sign * this.num * other.den, this.den * Math.abs(other.num));
  }

  compareTo(other: Rational): -1 | 0 | 1 {
    const lhs = this.num * other.den;
    const rhs = other.num * this.den;
    if (lhs < rhs) return -1;
    if (lhs > rhs) return 1;
    return 0;
  }

  equals(other: Rational): boolean {
    return this.num === other.num && this.den === other.den;
  }

  isLessThan(other: Rational): boolean {
    return this.compareTo(other) < 0;
  }

  isGreaterThan(other: Rational): boolean {
    return this.compareTo(other) > 0;
  }

  isPositive(): boolean {
    return this.num > 0;
  }

  /** True iff this rational is an un-dotted plain dyadic note duration (1/2^k, k in 0..5). */
  isDyadic(): boolean {
    return this.num === 1 && this.den >= 1 && this.den <= 32 && (this.den & (this.den - 1)) === 0;
  }

  /** Exact Euclidean integer bucket index for metric beaming without floating-point rounding. */
  bucketIndex(bucketSize: Rational): number {
    if (!bucketSize.isPositive()) {
      throw new EngraverError("ErrInvalidScoreInput", "Bucket size must be positive", {
        bucketSize,
      });
    }
    const n = this.num * bucketSize.den;
    const d = this.den * bucketSize.num;
    const rem = ((n % d) + d) % d;
    return (n - rem) / d;
  }
}
