// Package measure provides exact rational beat arithmetic (Fraction)
// and time signatures (TimeSignature) with zero internal dependencies.
package measure

import (
	"errors"
	"fmt"
	"math"
	"math/big"
	"math/bits"
)

// ErrInvalidDuration indicates a malformed, non-canonical, zero-denominator,
// or overflowing rational duration.
var ErrInvalidDuration = errors.New("invalid duration")

// Fraction represents an immutable, normalized exact rational value Num/Den
// where Den > 0, gcd(|Num|, Den) == 1, and Num == 0 implies Den == 1.
type Fraction struct {
	Num int64 `json:"num"`
	Den int64 `json:"den"`
}

// NewFraction constructs a reduced canonical Fraction, rejecting den == 0 or
// values whose reduced numerator/denominator exceed int64.
func NewFraction(num, den int64) (Fraction, error) {
	if den == 0 {
		return Fraction{}, fmt.Errorf("%w: fraction denominator cannot be zero", ErrInvalidDuration)
	}
	if num == 0 {
		return Fraction{Num: 0, Den: 1}, nil
	}

	// Fast path when neither input is math.MinInt64.
	if num != math.MinInt64 && den != math.MinInt64 {
		if den < 0 {
			num = -num
			den = -den
		}
		absNum := uint64(num)
		if num < 0 {
			absNum = uint64(-num)
		}
		g := gcdUint64(absNum, uint64(den))
		return Fraction{Num: num / int64(g), Den: den / int64(g)}, nil
	}

	// Exact big.Int fallback for MinInt64 edge cases.
	r := new(big.Rat).SetFrac(big.NewInt(num), big.NewInt(den))
	return ratToFraction(r)
}

// MustFraction constructs a reduced Fraction or panics if invalid.
func MustFraction(num, den int64) Fraction {
	f, err := NewFraction(num, den)
	if err != nil {
		panic(err)
	}
	return f
}

// Validate verifies that f is in canonical reduced form with Den > 0.
func (f Fraction) Validate() error {
	if f.Den <= 0 {
		return fmt.Errorf("%w: fraction denominator must be positive: %d/%d", ErrInvalidDuration, f.Num, f.Den)
	}
	if f.Num == 0 {
		if f.Den != 1 {
			return fmt.Errorf("%w: zero fraction must have denominator 1: %d/%d", ErrInvalidDuration, f.Num, f.Den)
		}
		return nil
	}
	absNum := absUint64(f.Num)
	if gcdUint64(absNum, uint64(f.Den)) != 1 {
		return fmt.Errorf("%w: fraction must be reduced: %d/%d", ErrInvalidDuration, f.Num, f.Den)
	}
	return nil
}

// Add returns the exact reduced sum f + other with overflow protection.
func (f Fraction) Add(other Fraction) (Fraction, error) {
	if err := f.Validate(); err != nil {
		return Fraction{}, err
	}
	if err := other.Validate(); err != nil {
		return Fraction{}, err
	}
	if f.Num == 0 {
		return other, nil
	}
	if other.Num == 0 {
		return f, nil
	}

	g := gcdUint64(uint64(f.Den), uint64(other.Den))
	denA := f.Den / int64(g)
	denB := other.Den / int64(g)

	lhs, ok1 := safeMul64(f.Num, denB)
	rhs, ok2 := safeMul64(other.Num, denA)
	num, ok3 := safeAdd64(lhs, rhs)
	den, ok4 := safeMul64(denA, other.Den)
	if ok1 && ok2 && ok3 && ok4 {
		return NewFraction(num, den)
	}

	var ra, rb, sum big.Rat
	ra.SetFrac64(f.Num, f.Den)
	rb.SetFrac64(other.Num, other.Den)
	sum.Add(&ra, &rb)
	return ratToFraction(&sum)
}

// Sub returns the exact reduced difference f - other with overflow protection.
func (f Fraction) Sub(other Fraction) (Fraction, error) {
	if other.Num == math.MinInt64 {
		var ra, rb, diff big.Rat
		ra.SetFrac64(f.Num, f.Den)
		rb.SetFrac64(other.Num, other.Den)
		diff.Sub(&ra, &rb)
		return ratToFraction(&diff)
	}
	return f.Add(Fraction{Num: -other.Num, Den: other.Den})
}

// Mul returns the exact reduced product f * other with cross-reduction and overflow protection.
func (f Fraction) Mul(other Fraction) (Fraction, error) {
	if err := f.Validate(); err != nil {
		return Fraction{}, err
	}
	if err := other.Validate(); err != nil {
		return Fraction{}, err
	}
	if f.Num == 0 || other.Num == 0 {
		return Fraction{Num: 0, Den: 1}, nil
	}

	g1 := gcdUint64(absUint64(f.Num), uint64(other.Den))
	g2 := gcdUint64(absUint64(other.Num), uint64(f.Den))

	aNum := f.Num / int64(g1)
	bDen := other.Den / int64(g1)
	bNum := other.Num / int64(g2)
	aDen := f.Den / int64(g2)

	num, ok1 := safeMul64(aNum, bNum)
	den, ok2 := safeMul64(aDen, bDen)
	if ok1 && ok2 {
		return NewFraction(num, den)
	}

	var ra, rb, prod big.Rat
	ra.SetFrac64(f.Num, f.Den)
	rb.SetFrac64(other.Num, other.Den)
	prod.Mul(&ra, &rb)
	return ratToFraction(&prod)
}

// Div returns the exact reduced quotient f / other.
func (f Fraction) Div(other Fraction) (Fraction, error) {
	if err := other.Validate(); err != nil {
		return Fraction{}, err
	}
	if other.Num == 0 {
		return Fraction{}, fmt.Errorf("%w: division by zero fraction", ErrInvalidDuration)
	}
	inv, err := NewFraction(other.Den, other.Num)
	if err != nil {
		return Fraction{}, err
	}
	return f.Mul(inv)
}

// Cmp compares f and other without overflow using 128-bit unsigned products.
func (f Fraction) Cmp(other Fraction) int {
	if f.Num == other.Num && f.Den == other.Den {
		return 0
	}
	switch {
	case f.Num < 0 && other.Num >= 0:
		return -1
	case f.Num >= 0 && other.Num < 0:
		return 1
	case f.Num == 0 && other.Num == 0:
		return 0
	}

	hi1, lo1 := bits.Mul64(absUint64(f.Num), uint64(other.Den))
	hi2, lo2 := bits.Mul64(absUint64(other.Num), uint64(f.Den))

	magCmp := 0
	if hi1 < hi2 || (hi1 == hi2 && lo1 < lo2) {
		magCmp = -1
	} else if hi1 > hi2 || (hi1 == hi2 && lo1 > lo2) {
		magCmp = 1
	}
	if f.Num < 0 {
		return -magCmp
	}
	return magCmp
}

// Equal returns true when f and other represent the identical rational number.
func (f Fraction) Equal(other Fraction) bool {
	return f.Cmp(other) == 0
}

// IsZero reports whether f == 0.
func (f Fraction) IsZero() bool {
	return f.Num == 0
}

// IsPositive reports whether f > 0.
func (f Fraction) IsPositive() bool {
	return f.Num > 0 && f.Den > 0
}

// IsMultipleOf reports whether f is an exact integer multiple of unit (unit > 0).
func (f Fraction) IsMultipleOf(unit Fraction) bool {
	if !unit.IsPositive() {
		return false
	}
	if err := f.Validate(); err != nil {
		return false
	}
	q, err := f.Div(unit)
	return err == nil && q.Den == 1
}

// String returns the canonical "num/den" text representation.
func (f Fraction) String() string {
	return fmt.Sprintf("%d/%d", f.Num, f.Den)
}

// DecomposeWestern reports whether f represents a single undotted (1/1..1/32),
// single-dotted (3/2..3/32), or double-dotted (7/8..7/32) Western duration,
// returning its base denominator and dot count in exact rational arithmetic.
func (f Fraction) DecomposeWestern() (baseDen int64, dots int, ok bool) {
	if err := f.Validate(); err != nil || !f.IsPositive() {
		return 0, 0, false
	}
	switch f.Num {
	case 1:
		switch f.Den {
		case 1, 2, 4, 8, 16, 32:
			return f.Den, 0, true
		}
	case 3:
		switch f.Den {
		case 2, 4, 8, 16, 32:
			return f.Den / 2, 1, true
		}
	case 7:
		switch f.Den {
		case 8, 16, 32:
			return f.Den / 4, 2, true
		}
	}
	return 0, 0, false
}

func gcdUint64(a, b uint64) uint64 {
	for b != 0 {
		a, b = b, a%b
	}
	if a == 0 {
		return 1
	}
	return a
}

func absUint64(v int64) uint64 {
	if v < 0 {
		return uint64(-v)
	}
	return uint64(v)
}

func safeMul64(a, b int64) (int64, bool) {
	if a == 0 || b == 0 {
		return 0, true
	}
	neg := (a < 0) != (b < 0)
	hi, lo := bits.Mul64(absUint64(a), absUint64(b))
	if hi != 0 {
		return 0, false
	}
	if neg {
		if lo > uint64(math.MaxInt64)+1 {
			return 0, false
		}
		if lo == uint64(math.MaxInt64)+1 {
			return math.MinInt64, true
		}
		return -int64(lo), true
	}
	if lo > math.MaxInt64 {
		return 0, false
	}
	return int64(lo), true
}

func safeAdd64(a, b int64) (int64, bool) {
	if (b > 0 && a > math.MaxInt64-b) || (b < 0 && a < math.MinInt64-b) {
		return 0, false
	}
	return a + b, true
}

func ratToFraction(r *big.Rat) (Fraction, error) {
	num := r.Num()
	den := r.Denom()
	if !num.IsInt64() || !den.IsInt64() {
		return Fraction{}, fmt.Errorf("%w: fraction arithmetic overflowed int64 range", ErrInvalidDuration)
	}
	d := den.Int64()
	if d <= 0 {
		return Fraction{}, fmt.Errorf("%w: fraction denominator must be positive", ErrInvalidDuration)
	}
	return Fraction{Num: num.Int64(), Den: d}, nil
}
