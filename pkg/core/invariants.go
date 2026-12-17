package core

import (
	"fmt"
	"sort"
)

// Specification defines a composable domain invariant predicate.
type Specification[T any] interface {
	IsSatisfiedBy(candidate T) error
}

// CompositeSpec combines multiple specifications in sequential order.
type CompositeSpec[T any] struct {
	Specs []Specification[T]
}

// IsSatisfiedBy returns the first invariant violation across all child specs.
func (c CompositeSpec[T]) IsSatisfiedBy(candidate T) error {
	for _, spec := range c.Specs {
		if err := spec.IsSatisfiedBy(candidate); err != nil {
			return err
		}
	}
	return nil
}

// ScoreHeaderSpec validates schemaVersion, measureMap header settings, and structural alignment.
type ScoreHeaderSpec struct{}

// IsSatisfiedBy enforces Score header and structural invariants.
func (ScoreHeaderSpec) IsSatisfiedBy(s *Score) error {
	if s == nil {
		return NewDomainError(ErrInvalidScore, "score is nil")
	}
	if s.SchemaVersion != "1.0" {
		return NewDomainError(ErrSchemaVersion, fmt.Sprintf("unsupported schemaVersion %q; expected \"1.0\"", s.SchemaVersion))
	}
	if len(s.MeasureMap) < 1 {
		return NewDomainError(ErrInvalidScore, "score must contain at least 1 measure")
	}
	if len(s.Parts) != 1 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("expected 1 part in Epic 1, got %d", len(s.Parts)))
	}
	if err := s.Parts[0].Validate(); err != nil {
		return err
	}
	staff := s.Parts[0].Staves[0]
	if len(staff.Measures) != len(s.MeasureMap) {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap length (%d) != staff measures length (%d)", len(s.MeasureMap), len(staff.Measures)))
	}

	m0 := s.MeasureMap[0]
	if m0.TimeSignature == nil {
		return NewDomainError(ErrInvalidTimeSignature, "measureMap[0].timeSignature is required")
	}
	if err := m0.TimeSignature.Validate(); err != nil {
		return err
	}
	if m0.KeySignature == nil {
		return NewDomainError(ErrInvalidKeySignature, "measureMap[0].keySignature is required")
	}
	if err := m0.KeySignature.Validate(); err != nil {
		return err
	}
	if m0.Tempo == nil {
		return NewDomainError(ErrInvalidTempo, "measureMap[0].tempo is required")
	}
	if err := m0.Tempo.Validate(); err != nil {
		return err
	}

	for i, meta := range s.MeasureMap {
		if meta.Index != i {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap[%d].index = %d; expected %d", i, meta.Index, i))
		}
		if meta.MeasureID != staff.Measures[i].MeasureID {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap[%d].measureId %s != staff measureId %s", i, meta.MeasureID, staff.Measures[i].MeasureID))
		}
		if meta.TimeSignature != nil {
			if err := meta.TimeSignature.Validate(); err != nil {
				return err
			}
		}
		if meta.KeySignature != nil {
			if err := meta.KeySignature.Validate(); err != nil {
				return err
			}
		}
		if meta.Tempo != nil {
			if err := meta.Tempo.Validate(); err != nil {
				return err
			}
		}
		if meta.CapacityOverride != nil {
			if i != 0 {
				return NewDomainError(ErrInvalidPickup, fmt.Sprintf("capacityOverride only permitted on measure index 0 (found on %d)", i))
			}
			if err := meta.CapacityOverride.Validate(); err != nil {
				return NewDomainError(ErrInvalidPickup, err.Error())
			}
			barDur := s.ActiveTimeSignature(0).BarDuration()
			if !meta.CapacityOverride.IsPositive() || meta.CapacityOverride.Cmp(barDur) >= 0 {
				return NewDomainError(ErrInvalidPickup, fmt.Sprintf("pickup duration %s must satisfy 0 < cap < %s", *meta.CapacityOverride, barDur))
			}
		}
	}
	return nil
}

// UniqueIDSpec enforces ID format, global uniqueness, and suffix < Score.NextID.
type UniqueIDSpec struct{}

// IsSatisfiedBy checks all node IDs across the score.
func (UniqueIDSpec) IsSatisfiedBy(s *Score) error {
	if s == nil {
		return NewDomainError(ErrInvalidScore, "score is nil")
	}
	seen := make(map[NodeID]struct{})
	checkID := func(id NodeID) error {
		if err := id.Validate(); err != nil {
			return err
		}
		n, err := id.NumericSuffix()
		if err != nil {
			return err
		}
		if n >= s.NextID {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("node id %s suffix %d >= nextId %d", id, n, s.NextID))
		}
		if _, dup := seen[id]; dup {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("duplicate node id %s", id))
		}
		seen[id] = struct{}{}
		return nil
	}

	for _, meta := range s.MeasureMap {
		if err := checkID(meta.MeasureID); err != nil {
			return err
		}
	}
	for _, p := range s.Parts {
		if err := checkID(p.PartID); err != nil {
			return err
		}
		for _, st := range p.Staves {
			if err := checkID(st.StaffID); err != nil {
				return err
			}
			for _, m := range st.Measures {
				if _, ok := seen[m.MeasureID]; !ok {
					if err := checkID(m.MeasureID); err != nil {
						return err
					}
				}
				for _, v := range m.Voices {
					if err := checkID(v.VoiceID); err != nil {
						return err
					}
					for _, ev := range v.Events {
						if err := checkID(ev.EventID); err != nil {
							return err
						}
					}
				}
			}
		}
	}
	return nil
}

// BarCapacitySpec verifies that every measure voice sums exactly to EffectiveCapacity.
type BarCapacitySpec struct{}

// IsSatisfiedBy enforces universal measure capacity conservation.
func (BarCapacitySpec) IsSatisfiedBy(s *Score) error {
	if s == nil || len(s.Parts) == 0 || len(s.Parts[0].Staves) == 0 {
		return NewDomainError(ErrInvalidScore, "missing primary staff")
	}
	staff := s.Parts[0].Staves[0]
	for i, m := range staff.Measures {
		cap := s.EffectiveCapacity(i)
		if err := m.Validate(cap); err != nil {
			return err
		}
	}
	return nil
}

// PitchBoundsSpec validates every event pitch against treble-staff C3..C7 invariants.
type PitchBoundsSpec struct{}

// IsSatisfiedBy validates pitch presence and bounds for all events.
func (PitchBoundsSpec) IsSatisfiedBy(s *Score) error {
	if s == nil {
		return NewDomainError(ErrInvalidScore, "score is nil")
	}
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						if err := ev.Validate(); err != nil {
							return err
						}
					}
				}
			}
		}
	}
	return nil
}

// NewScoreInvariantSpec composes all canonical Score specifications.
func NewScoreInvariantSpec() Specification[*Score] {
	return CompositeSpec[*Score]{
		Specs: []Specification[*Score]{
			ScoreHeaderSpec{},
			UniqueIDSpec{},
			BarCapacitySpec{},
			PitchBoundsSpec{},
		},
	}
}

// RestDecompositionStrategy decomposes an empty beat interval [start, end) into canonical rests.
type RestDecompositionStrategy interface {
	Supports(ts TimeSignature, start, end Fraction) bool
	Decompose(origin, start, end, beatUnit Fraction) []Fraction
}

// DyadicRestStrategy emits beat-boundary-aligned Western rests for dyadic intervals.
type DyadicRestStrategy struct{}

// Supports returns true for power-of-2 beatType meters whose span endpoints lie on the minimum dyadic grid.
func (DyadicRestStrategy) Supports(ts TimeSignature, start, end Fraction) bool {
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

// Decompose decomposes [start, end) using largest power-of-2 duration aligned to metricPos = origin + pos.
func (DyadicRestStrategy) Decompose(origin, start, end, beatUnit Fraction) []Fraction {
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
			tail := NonDyadicRestStrategy{}.Decompose(origin, pos, end, beatUnit)
			return append(out, tail...)
		}
		out = append(out, chosen)
		pos, _ = pos.Add(chosen)
	}
	return out
}

// NonDyadicRestStrategy handles arbitrary rational meters such as 5/10 and 8/10 with guaranteed termination.
type NonDyadicRestStrategy struct{}

// Supports always returns true as the universal rational fallback strategy.
func (NonDyadicRestStrategy) Supports(_ TimeSignature, _, _ Fraction) bool {
	return true
}

// Decompose decomposes [start, end) into grid-aligned beat units plus exact rational tail.
func (NonDyadicRestStrategy) Decompose(_, start, end, beatUnit Fraction) []Fraction {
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

// RestDecomposer selects the appropriate RestDecompositionStrategy for a gap.
type RestDecomposer struct {
	strategies []RestDecompositionStrategy
}

// NewRestDecomposer creates a RestDecomposer ordered with DyadicRestStrategy then NonDyadicRestStrategy.
func NewRestDecomposer() *RestDecomposer {
	return &RestDecomposer{
		strategies: []RestDecompositionStrategy{
			DyadicRestStrategy{},
			NonDyadicRestStrategy{},
		},
	}
}

// Decompose computes canonical positive reduced rest durations covering [start, end).
func (rd *RestDecomposer) Decompose(ts TimeSignature, origin, capacity, start, end Fraction) []Fraction {
	if start.Cmp(end) >= 0 {
		return nil
	}
	isPickup := !origin.IsZero()
	if !isPickup && start.IsZero() && end.Equal(capacity) && !ts.IsDyadic() {
		return []Fraction{capacity}
	}
	beatUnit := ts.BeatUnit()
	for _, strat := range rd.strategies {
		if strat.Supports(ts, start, end) {
			return strat.Decompose(origin, start, end, beatUnit)
		}
	}
	return NonDyadicRestStrategy{}.Decompose(origin, start, end, beatUnit)
}

// PinnedSpan pairs a rational bar offset with a pinned Event to preserve across gap normalization.
type PinnedSpan struct {
	Offset Fraction
	Event  Event
}

type restSlotKey struct {
	Offset   Fraction
	Duration Fraction
}

// NormalizeGaps refills every non-pinned interval in [0, cap) with canonical rests,
// preserving existing Note IDs and identical-(offset, duration) Rest IDs.
func (v Voice) NormalizeGaps(
	ts TimeSignature,
	origin, cap Fraction,
	pinned []PinnedSpan,
	decomposer *RestDecomposer,
	mint func() NodeID,
) (Voice, error) {
	if decomposer == nil {
		decomposer = NewRestDecomposer()
	}

	priorRests := make(map[restSlotKey]NodeID)
	cur := Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		if ev.IsRest() {
			priorRests[restSlotKey{Offset: cur, Duration: ev.Duration}] = ev.EventID
		}
		var err error
		cur, err = cur.Add(ev.Duration)
		if err != nil {
			return Voice{}, err
		}
	}

	sorted := make([]PinnedSpan, len(pinned))
	copy(sorted, pinned)
	sort.Slice(sorted, func(i, j int) bool {
		return sorted[i].Offset.Cmp(sorted[j].Offset) < 0
	})

	usedRestIDs := make(map[NodeID]bool)
	for _, p := range sorted {
		if p.Event.IsRest() {
			usedRestIDs[p.Event.EventID] = true
		}
	}

	emitRests := func(start, end Fraction, dst []Event) []Event {
		durs := decomposer.Decompose(ts, origin, cap, start, end)
		pos := start
		for _, d := range durs {
			key := restSlotKey{Offset: pos, Duration: d}
			id, ok := priorRests[key]
			if !ok || usedRestIDs[id] {
				id = mint()
			}
			usedRestIDs[id] = true
			dst = append(dst, Event{
				EventID:  id,
				Kind:     KindRest,
				Duration: d,
			})
			pos, _ = pos.Add(d)
		}
		return dst
	}

	var out []Event
	cursor := Fraction{Num: 0, Den: 1}
	for _, p := range sorted {
		if p.Offset.Cmp(cursor) < 0 {
			return Voice{}, NewDomainError(ErrInvalidScore, "overlapping pinned spans in NormalizeGaps")
		}
		end, err := p.Offset.Add(p.Event.Duration)
		if err != nil {
			return Voice{}, err
		}
		if end.Cmp(cap) > 0 {
			return Voice{}, NewDomainError(ErrBarOverflow, "pinned event exceeds measure capacity")
		}
		if cursor.Cmp(p.Offset) < 0 {
			out = emitRests(cursor, p.Offset, out)
		}
		out = append(out, p.Event.Clone())
		cursor = end
	}
	if cursor.Cmp(cap) < 0 {
		out = emitRests(cursor, cap, out)
	}

	return Voice{
		VoiceID: v.VoiceID,
		Events:  out,
	}, nil
}
