package note

import "github.com/jiwa/jiwa/pkg/core/measure"

// DecomposeRests computes canonical positive reduced rest durations covering [start, end)
// inside a measure with time signature ts, metric origin, and bar capacity.
//
// Dyadic meters (power-of-two beat units such as 4/4, 3/4, 6/8) decompose gaps into
// beat-boundary-aligned power-of-two Western rests (1/1, 1/2, 1/4, 1/8, 1/16, ...).
// Non-dyadic meters (such as 5/10 or 8/10) fall back to beat-unit grid alignment
// with an exact rational remainder.
func DecomposeRests(ts measure.TimeSignature, origin, capacity, start, end measure.Fraction) []measure.Fraction {
	if start.Cmp(end) >= 0 {
		return nil
	}
	isPickup := !origin.IsZero()
	if !isPickup && start.IsZero() && end.Equal(capacity) && !ts.IsDyadic() {
		return []measure.Fraction{capacity}
	}
	beatUnit := ts.BeatUnit()
	if isDyadicSpan(ts, start, end) {
		return decomposeDyadic(origin, start, end, beatUnit)
	}
	return decomposeNonDyadic(start, end, beatUnit)
}

// isDyadicSpan reports whether ts has a power-of-two beat unit and both span
// endpoints lie on the minimum dyadic grid (at least 1/16).
func isDyadicSpan(ts measure.TimeSignature, start, end measure.Fraction) bool {
	if !ts.IsDyadic() {
		return false
	}
	gridDen := int64(16)
	if int64(ts.BeatType) > gridDen {
		gridDen = int64(ts.BeatType)
	}
	grid := measure.MustFraction(1, gridDen)
	return start.IsMultipleOf(grid) && end.IsMultipleOf(grid)
}

// decomposeDyadic emits beat-boundary-aligned power-of-two rests for dyadic intervals.
func decomposeDyadic(origin, start, end, beatUnit measure.Fraction) []measure.Fraction {
	candidates := []measure.Fraction{
		measure.MustFraction(1, 1),
		measure.MustFraction(1, 2),
		measure.MustFraction(1, 4),
		measure.MustFraction(1, 8),
		measure.MustFraction(1, 16),
	}
	if beatUnit.Den > 16 && beatUnit.IsPositive() {
		for d := int64(32); d <= beatUnit.Den; d *= 2 {
			candidates = append(candidates, measure.MustFraction(1, d))
		}
	}

	var out []measure.Fraction
	pos := start
	for pos.Cmp(end) < 0 {
		rem, _ := end.Sub(pos)
		metricPos, _ := origin.Add(pos)
		chosen := measure.Fraction{}
		for _, d := range candidates {
			if d.Cmp(rem) <= 0 && metricPos.IsMultipleOf(d) {
				chosen = d
				break
			}
		}
		if !chosen.IsPositive() {
			// Safe fallback if origin was non-dyadic (e.g., 1/10 pickup in 4/4).
			tail := decomposeNonDyadic(pos, end, beatUnit)
			return append(out, tail...)
		}
		out = append(out, chosen)
		pos, _ = pos.Add(chosen)
	}
	return out
}

// decomposeNonDyadic handles arbitrary rational meters such as 5/10 and 8/10 with guaranteed termination.
func decomposeNonDyadic(start, end, beatUnit measure.Fraction) []measure.Fraction {
	if !beatUnit.IsPositive() {
		beatUnit = measure.MustFraction(1, 4)
	}
	var out []measure.Fraction
	pos := start
	for pos.Cmp(end) < 0 {
		rem, _ := end.Sub(pos)
		var step measure.Fraction
		if !pos.IsMultipleOf(beatUnit) {
			q, err := pos.Div(beatUnit)
			if err == nil {
				nextK := q.Num/q.Den + 1
				nextGrid, errMul := measure.MustFraction(nextK, 1).Mul(beatUnit)
				if errMul == nil {
					toGrid, errSub := nextGrid.Sub(pos)
					if errSub == nil && toGrid.IsPositive() && toGrid.Cmp(rem) < 0 {
						step = toGrid
					} else {
						step = rem
					}
				} else {
					step = rem
				}
			} else {
				step = rem
			}
		} else if beatUnit.Cmp(rem) <= 0 {
			step = beatUnit
		} else {
			step = rem
		}
		out = append(out, step)
		pos, _ = pos.Add(step)
	}
	return out
}
