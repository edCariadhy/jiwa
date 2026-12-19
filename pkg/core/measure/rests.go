package measure

// DecomposeRests computes canonical positive reduced rest durations covering [start, end)
// inside a measure with time signature ts, metric origin, and bar capacity.
func DecomposeRests(ts TimeSignature, origin, capacity, start, end Fraction) []Fraction {
	if start.Cmp(end) >= 0 {
		return nil
	}
	isPickup := !origin.IsZero()
	if !isPickup && start.IsZero() && end.Equal(capacity) && !ts.IsDyadic() {
		return []Fraction{capacity}
	}
	beatUnit := ts.BeatUnit()
	if isDyadicSpan(ts, start, end) {
		return decomposeDyadic(origin, start, end, beatUnit)
	}
	return decomposeNonDyadic(start, end, beatUnit)
}

func isDyadicSpan(ts TimeSignature, start, end Fraction) bool {
	if !ts.IsDyadic() {
		return false
	}
	gridDen := int64(16)
	if int64(ts.BeatType) > gridDen {
		gridDen = int64(ts.BeatType)
	}
	grid := MustFraction(1, gridDen)
	return start.IsMultipleOf(grid) && end.IsMultipleOf(grid)
}

// decomposeDyadic emits beat-boundary-aligned Western rests for dyadic intervals.
func decomposeDyadic(origin, start, end, beatUnit Fraction) []Fraction {
	candidates := []Fraction{
		MustFraction(1, 1),
		MustFraction(1, 2),
		MustFraction(1, 4),
		MustFraction(1, 8),
		MustFraction(1, 16),
	}
	if beatUnit.Den > 16 && beatUnit.IsPositive() {
		for d := int64(32); d <= beatUnit.Den; d *= 2 {
			candidates = append(candidates, MustFraction(1, d))
		}
	}

	var out []Fraction
	pos := start
	for pos.Cmp(end) < 0 {
		rem, _ := end.Sub(pos)
		metricPos, _ := origin.Add(pos)
		chosen := Fraction{}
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
func decomposeNonDyadic(start, end, beatUnit Fraction) []Fraction {
	if !beatUnit.IsPositive() {
		beatUnit = MustFraction(1, 4)
	}
	var out []Fraction
	pos := start
	for pos.Cmp(end) < 0 {
		rem, _ := end.Sub(pos)
		var step Fraction
		if !pos.IsMultipleOf(beatUnit) {
			q, err := pos.Div(beatUnit)
			if err == nil {
				nextK := q.Num/q.Den + 1
				nextGrid, errMul := MustFraction(nextK, 1).Mul(beatUnit)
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
