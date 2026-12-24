package measure_test

import (
	"errors"
	"math"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

func TestFractionInvariants(t *testing.T) {
	t.Run("sixteen sixteenths sum to 1/1", func(t *testing.T) {
		sixteenth := measure.MustFraction(1, 16)
		sum := measure.MustFraction(0, 1)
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
		halfA, err := measure.NewFraction(2, 4)
		if err != nil {
			t.Fatalf("NewFraction(2,4) failed: %v", err)
		}
		if halfA.Num != 1 || halfA.Den != 2 {
			t.Fatalf("expected {1,2}, got %+v", halfA)
		}
		sum, err := halfA.Add(measure.MustFraction(2, 4))
		if err != nil {
			t.Fatalf("Add failed: %v", err)
		}
		if sum.Num != 1 || sum.Den != 1 {
			t.Fatalf("expected {1,1}, got %+v", sum)
		}

		zero, err := measure.NewFraction(0, -7)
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
		_, err := measure.NewFraction(1, 0)
		if !errors.Is(err, measure.ErrInvalidDuration) {
			t.Fatalf("expected ErrInvalidDuration for den=0, got %v", err)
		}

		negDen, err := measure.NewFraction(3, -6)
		if err != nil {
			t.Fatalf("NewFraction(3,-6) failed: %v", err)
		}
		if negDen.Num != -1 || negDen.Den != 2 {
			t.Fatalf("expected {-1,2}, got %+v", negDen)
		}

		rawBad := measure.Fraction{Num: 2, Den: 4}
		if err := rawBad.Validate(); err == nil {
			t.Fatalf("expected unreduced fraction {2,4} to fail Validate()")
		}
		rawNegDen := measure.Fraction{Num: 1, Den: -2}
		if err := rawNegDen.Validate(); err == nil {
			t.Fatalf("expected negative denominator {1,-2} to fail Validate()")
		}
		rawBadZero := measure.Fraction{Num: 0, Den: 4}
		if err := rawBadZero.Validate(); err == nil {
			t.Fatalf("expected non-canonical zero {0,4} to fail Validate()")
		}
	})

	t.Run("overflow-safe arithmetic and comparison on large coprime denominators", func(t *testing.T) {
		p1 := int64(3_037_000_507)
		p2 := int64(3_037_000_511)
		a := measure.MustFraction(1, p1)
		b := measure.MustFraction(1, p2)

		if cmp := a.Cmp(b); cmp <= 0 {
			t.Fatalf("expected 1/%d > 1/%d, got cmp=%d", p1, p2, cmp)
		}
		if cmp := b.Cmp(a); cmp >= 0 {
			t.Fatalf("expected 1/%d < 1/%d, got cmp=%d", p2, p1, cmp)
		}
		if cmp := a.Cmp(a); cmp != 0 {
			t.Fatalf("expected a.Cmp(a) == 0, got %d", cmp)
		}

		diff, err := a.Sub(a)
		if err != nil {
			t.Fatalf("a.Sub(a) failed: %v", err)
		}
		if !diff.IsZero() {
			t.Fatalf("expected 0, got %+v", diff)
		}

		f1 := measure.MustFraction(2, 4_000_000_003)
		f2 := measure.MustFraction(1, 4_000_000_003)
		s, err := f1.Add(f2)
		if err != nil {
			t.Fatalf("f1.Add(f2) with shared large den failed: %v", err)
		}
		if s.Num != 3 || s.Den != 4_000_000_003 {
			t.Fatalf("expected 3/4000000003, got %+v", s)
		}

		if _, err := a.Add(b); !errors.Is(err, measure.ErrInvalidDuration) {
			t.Fatalf("expected ErrInvalidDuration when reduced denominator p1*p2 exceeds int64, got %v", err)
		}

		if _, err := measure.NewFraction(math.MinInt64, -1); err == nil {
			t.Fatalf("expected error for MinInt64 / -1 overflow")
		}
		minHalf, err := measure.NewFraction(math.MinInt64, 2)
		if err != nil {
			t.Fatalf("NewFraction(MinInt64, 2) failed: %v", err)
		}
		if minHalf.Num != math.MinInt64/2 || minHalf.Den != 1 {
			t.Fatalf("expected MinInt64/2, got %+v", minHalf)
		}
	})

	t.Run("IsMultipleOf and Mul/Div", func(t *testing.T) {
		quarter := measure.MustFraction(1, 4)
		eighth := measure.MustFraction(1, 8)
		tenth := measure.MustFraction(1, 10)
		threeQuarters := measure.MustFraction(3, 4)

		if !threeQuarters.IsMultipleOf(quarter) {
			t.Fatalf("3/4 should be a multiple of 1/4")
		}
		if !threeQuarters.IsMultipleOf(eighth) {
			t.Fatalf("3/4 should be a multiple of 1/8")
		}
		if threeQuarters.IsMultipleOf(tenth) {
			t.Fatalf("3/4 should NOT be a multiple of 1/10")
		}
		if quarter.IsMultipleOf(measure.MustFraction(0, 1)) {
			t.Fatalf("nothing is a multiple of 0")
		}

		prod, err := measure.MustFraction(2, 3).Mul(measure.MustFraction(3, 4))
		if err != nil || prod.Num != 1 || prod.Den != 2 {
			t.Fatalf("expected 1/2, got %+v (err=%v)", prod, err)
		}
		quot, err := measure.MustFraction(1, 2).Div(measure.MustFraction(3, 4))
		if err != nil || quot.Num != 2 || quot.Den != 3 {
			t.Fatalf("expected 2/3, got %+v (err=%v)", quot, err)
		}
		if _, err := quarter.Div(measure.MustFraction(0, 1)); !errors.Is(err, measure.ErrInvalidDuration) {
			t.Fatalf("expected division by zero error, got %v", err)
		}
	})

	t.Run("DecomposeWestern dotted and undotted rationals", func(t *testing.T) {
		cases := []struct {
			f    measure.Fraction
			den  int64
			dots int
			ok   bool
		}{
			{measure.MustFraction(1, 1), 1, 0, true},
			{measure.MustFraction(1, 4), 4, 0, true},
			{measure.MustFraction(1, 32), 32, 0, true},
			{measure.MustFraction(3, 2), 1, 1, true},
			{measure.MustFraction(3, 4), 2, 1, true},
			{measure.MustFraction(3, 8), 4, 1, true},
			{measure.MustFraction(3, 16), 8, 1, true},
			{measure.MustFraction(3, 32), 16, 1, true},
			{measure.MustFraction(7, 8), 2, 2, true},
			{measure.MustFraction(7, 16), 4, 2, true},
			{measure.MustFraction(7, 32), 8, 2, true},
			{measure.MustFraction(5, 8), 0, 0, false},
			{measure.MustFraction(1, 10), 0, 0, false},
		}
		for _, tc := range cases {
			den, dots, ok := tc.f.DecomposeWestern()
			if ok != tc.ok || den != tc.den || dots != tc.dots {
				t.Fatalf("DecomposeWestern(%s) = (%d, %d, %v); want (%d, %d, %v)",
					tc.f, den, dots, ok, tc.den, tc.dots, tc.ok)
			}
		}
	})
}
