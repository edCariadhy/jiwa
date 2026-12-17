package core_test

import (
	"errors"
	"math"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func TestFractionInvariants(t *testing.T) {
	t.Run("sixteen sixteenths sum to 1/1", func(t *testing.T) {
		sixteenth := core.MustFraction(1, 16)
		sum := core.MustFraction(0, 1)
		for range 16 {
			var err error
			sum, err = sum.Add(sixteenth)
			if err != nil {
				t.Fatalf("Add failed: %v", err)
			}
		}
		if sum.Num != 1 || sum.Den != 1 {
			t.Fatalf("expected {1, 1}, got %+v", sum)
		}
	})

	t.Run("reduction and zero normalization", func(t *testing.T) {
		halfA, err := core.NewFraction(2, 4)
		if err != nil {
			t.Fatalf("NewFraction(2,4) failed: %v", err)
		}
		if halfA.Num != 1 || halfA.Den != 2 {
			t.Fatalf("expected {1,2}, got %+v", halfA)
		}
		sum, err := halfA.Add(core.MustFraction(2, 4))
		if err != nil {
			t.Fatalf("Add failed: %v", err)
		}
		if sum.Num != 1 || sum.Den != 1 {
			t.Fatalf("expected {1,1}, got %+v", sum)
		}

		zero, err := core.NewFraction(0, -7)
		if err != nil {
			t.Fatalf("NewFraction(0,-7) failed: %v", err)
		}
		if zero.Num != 0 || zero.Den != 1 {
			t.Fatalf("expected {0,1}, got %+v", zero)
		}
		if !zero.IsZero() || zero.IsPositive() {
			t.Fatalf("zero predicate mismatch: IsZero=%v IsPositive=%v", zero.IsZero(), zero.IsPositive())
		}
	})

	t.Run("negative and zero denominator handling", func(t *testing.T) {
		_, err := core.NewFraction(1, 0)
		var domErr *core.DomainError
		if !errors.As(err, &domErr) || domErr.Code != core.ErrInvalidDuration {
			t.Fatalf("expected ErrInvalidDuration for den=0, got %v", err)
		}

		negDen, err := core.NewFraction(3, -6)
		if err != nil {
			t.Fatalf("NewFraction(3,-6) failed: %v", err)
		}
		if negDen.Num != -1 || negDen.Den != 2 {
			t.Fatalf("expected {-1,2}, got %+v", negDen)
		}

		rawBad := core.Fraction{Num: 2, Den: 4}
		if err := rawBad.Validate(); err == nil {
			t.Fatalf("expected unreduced fraction {2,4} to fail Validate()")
		}
		rawNegDen := core.Fraction{Num: 1, Den: -2}
		if err := rawNegDen.Validate(); err == nil {
			t.Fatalf("expected negative denominator {1,-2} to fail Validate()")
		}
		rawBadZero := core.Fraction{Num: 0, Den: 4}
		if err := rawBadZero.Validate(); err == nil {
			t.Fatalf("expected non-canonical zero {0,4} to fail Validate()")
		}
	})

	t.Run("overflow-safe arithmetic and comparison on large coprime denominators", func(t *testing.T) {
		// Large primes whose product exceeds int64 (MaxInt64 ~ 9.22e18, 3_037_000_507^2 > MaxInt64)
		p1 := int64(3_037_000_507)
		p2 := int64(3_037_000_511)
		a := core.MustFraction(1, p1)
		b := core.MustFraction(1, p2)

		if cmp := a.Cmp(b); cmp <= 0 {
			t.Fatalf("expected 1/%d > 1/%d, got cmp=%d", p1, p2, cmp)
		}
		if cmp := b.Cmp(a); cmp >= 0 {
			t.Fatalf("expected 1/%d < 1/%d, got cmp=%d", p2, p1, cmp)
		}
		if cmp := a.Cmp(a); cmp != 0 {
			t.Fatalf("expected a.Cmp(a) == 0, got %d", cmp)
		}

		// Sub of equal large fractions cancels cleanly even if intermediate LCM overflows int64
		diff, err := a.Sub(a)
		if err != nil {
			t.Fatalf("a.Sub(a) failed: %v", err)
		}
		if !diff.IsZero() {
			t.Fatalf("expected 0, got %+v", diff)
		}

		// Add of two fractions with shared large factor whose intermediate product overflows int64
		// Den = 3_000_000_019 * 2 and 3_000_000_019 * 3 -> LCM fits in int64? 1.8e10? Wait:
		// Use 4_000_000_000 * 1_000_000_000 = 4e18 (fits in int64!), but individual mul without GCD pre-reduce overflows!
		// Even better: (2/4_000_000_003) + (1/4_000_000_003) = 3/4_000_000_003 (must succeed via GCD pre-reduction!)
		f1 := core.MustFraction(2, 4_000_000_003)
		f2 := core.MustFraction(1, 4_000_000_003)
		s, err := f1.Add(f2)
		if err != nil {
			t.Fatalf("f1.Add(f2) with shared large den failed: %v", err)
		}
		if s.Num != 3 || s.Den != 4_000_000_003 {
			t.Fatalf("expected 3/4000000003, got %+v", s)
		}

		// Sum whose final reduced denominator overflows int64 returns typed ErrInvalidDuration instead of wrapping silently
		if _, err := a.Add(b); err == nil {
			t.Fatalf("expected overflow error when reduced denominator p1*p2 exceeds int64")
		}

		// MinInt64 edge case
		if _, err := core.NewFraction(math.MinInt64, -1); err == nil {
			t.Fatalf("expected error for MinInt64 / -1 overflow")
		}
		minHalf, err := core.NewFraction(math.MinInt64, 2)
		if err != nil {
			t.Fatalf("NewFraction(MinInt64, 2) failed: %v", err)
		}
		if minHalf.Num != math.MinInt64/2 || minHalf.Den != 1 {
			t.Fatalf("expected MinInt64/2, got %+v", minHalf)
		}
	})

	t.Run("IsMultipleOf and Mul/Div", func(t *testing.T) {
		quarter := core.MustFraction(1, 4)
		eighth := core.MustFraction(1, 8)
		tenth := core.MustFraction(1, 10)
		threeQuarters := core.MustFraction(3, 4)

		if !threeQuarters.IsMultipleOf(quarter) {
			t.Fatalf("3/4 should be a multiple of 1/4")
		}
		if !threeQuarters.IsMultipleOf(eighth) {
			t.Fatalf("3/4 should be a multiple of 1/8")
		}
		if threeQuarters.IsMultipleOf(tenth) {
			t.Fatalf("3/4 should NOT be a multiple of 1/10")
		}
		if quarter.IsMultipleOf(core.MustFraction(0, 1)) {
			t.Fatalf("nothing is a multiple of 0")
		}

		prod, err := core.MustFraction(2, 3).Mul(core.MustFraction(3, 4))
		if err != nil || prod.Num != 1 || prod.Den != 2 {
			t.Fatalf("expected 1/2, got %+v (err=%v)", prod, err)
		}
		quot, err := core.MustFraction(1, 2).Div(core.MustFraction(3, 4))
		if err != nil || quot.Num != 2 || quot.Den != 3 {
			t.Fatalf("expected 2/3, got %+v (err=%v)", quot, err)
		}
		if _, err := quarter.Div(core.MustFraction(0, 1)); err == nil {
			t.Fatalf("expected division by zero error")
		}
	})
}
