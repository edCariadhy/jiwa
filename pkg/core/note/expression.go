package note

import "fmt"

// ArticulationKind enumerates the closed canonical articulation value set.
type ArticulationKind string

const (
	ArticStaccato ArticulationKind = "staccato"
	ArticAccent   ArticulationKind = "accent"
	ArticMarcato  ArticulationKind = "marcato"
	ArticTenuto   ArticulationKind = "tenuto"
)

var canonicalArticulations = [4]ArticulationKind{
	ArticStaccato,
	ArticAccent,
	ArticMarcato,
	ArticTenuto,
}

// Rank returns the canonical ordering rank in [0..3], or -1 for unknown values.
func (a ArticulationKind) Rank() int {
	switch a {
	case ArticStaccato:
		return 0
	case ArticAccent:
		return 1
	case ArticMarcato:
		return 2
	case ArticTenuto:
		return 3
	default:
		return -1
	}
}

// IsValid reports whether a belongs to the closed ArticulationKind set.
func (a ArticulationKind) IsValid() bool {
	return a.Rank() >= 0
}

// FermataKind enumerates the closed canonical fermata shape value set.
type FermataKind string

const (
	FermataNormal FermataKind = "normal"
	FermataAngled FermataKind = "angled"
	FermataSquare FermataKind = "square"
)

// IsValid reports whether f belongs to the closed FermataKind set.
func (f FermataKind) IsValid() bool {
	switch f {
	case FermataNormal, FermataAngled, FermataSquare:
		return true
	default:
		return false
	}
}

// OrnamentKind enumerates the closed canonical ornament value set.
type OrnamentKind string

const (
	OrnamentTrill   OrnamentKind = "trill"
	OrnamentTurn    OrnamentKind = "turn"
	OrnamentMordent OrnamentKind = "mordent"
)

var canonicalOrnaments = [3]OrnamentKind{
	OrnamentTrill,
	OrnamentTurn,
	OrnamentMordent,
}

// Rank returns the canonical ordering rank in [0..2], or -1 for unknown values.
func (o OrnamentKind) Rank() int {
	switch o {
	case OrnamentTrill:
		return 0
	case OrnamentTurn:
		return 1
	case OrnamentMordent:
		return 2
	default:
		return -1
	}
}

// IsValid reports whether o belongs to the closed OrnamentKind set.
func (o OrnamentKind) IsValid() bool {
	return o.Rank() >= 0
}

// NormalizeArticulations validates, deduplicates, and sorts articulations into canonical rank order
// without mutating the caller's slice. Returns nil, nil for empty input.
func NormalizeArticulations(items []ArticulationKind) ([]ArticulationKind, error) {
	if len(items) == 0 {
		return nil, nil
	}
	var present [4]bool
	count := 0
	for _, a := range items {
		r := a.Rank()
		if r < 0 {
			return nil, fmt.Errorf("%w: invalid articulation %q", ErrInvalidEvent, a)
		}
		if !present[r] {
			present[r] = true
			count++
		}
	}
	out := make([]ArticulationKind, 0, count)
	for r, ok := range present {
		if ok {
			out = append(out, canonicalArticulations[r])
		}
	}
	return out, nil
}

// NormalizeOrnaments validates, deduplicates, and sorts ornaments into canonical rank order
// without mutating the caller's slice. Returns nil, nil for empty input.
func NormalizeOrnaments(items []OrnamentKind) ([]OrnamentKind, error) {
	if len(items) == 0 {
		return nil, nil
	}
	var present [3]bool
	count := 0
	for _, o := range items {
		r := o.Rank()
		if r < 0 {
			return nil, fmt.Errorf("%w: invalid ornament %q", ErrInvalidEvent, o)
		}
		if !present[r] {
			present[r] = true
			count++
		}
	}
	out := make([]OrnamentKind, 0, count)
	for r, ok := range present {
		if ok {
			out = append(out, canonicalOrnaments[r])
		}
	}
	return out, nil
}

// HasExpressions reports whether e carries any articulation, fermata, or ornament.
func (e Event) HasExpressions() bool {
	return len(e.Articulations) > 0 || e.Fermata != nil || len(e.Ornaments) > 0
}

// ToggleArticulation returns a copy of e with a toggled on or off in canonical rank order.
// Rest events are rejected with ErrInvalidTarget; empty results are stored as nil.
func (e Event) ToggleArticulation(a ArticulationKind) (Event, error) {
	if !e.IsPitched() {
		return Event{}, fmt.Errorf("%w: cannot toggle articulation on a rest event", ErrInvalidTarget)
	}
	if !a.IsValid() {
		return Event{}, fmt.Errorf("%w: invalid articulation %q", ErrInvalidEvent, a)
	}
	cp := e.Clone()
	next := make([]ArticulationKind, 0, len(cp.Articulations)+1)
	found := false
	for _, cur := range cp.Articulations {
		if cur == a {
			found = true
			continue
		}
		next = append(next, cur)
	}
	if !found {
		next = append(next, a)
	}
	norm, err := NormalizeArticulations(next)
	if err != nil {
		return Event{}, err
	}
	cp.Articulations = norm
	return cp, nil
}

// WithFermata returns a copy of e with fermata f (allowed on notes, chords, and rests).
// Returns changed=false when the effective fermata value is already identical.
func (e Event) WithFermata(f *FermataKind) (Event, bool, error) {
	if e.IsGrace() && f != nil {
		return Event{}, false, fmt.Errorf("%w: cannot attach fermata to a grace event", ErrInvalidTarget)
	}
	if f != nil && !f.IsValid() {
		return Event{}, false, fmt.Errorf("%w: invalid fermata %q", ErrInvalidEvent, *f)
	}
	if fermatasEqual(e.Fermata, f) {
		return e, false, nil
	}
	cp := e.Clone()
	if f == nil {
		cp.Fermata = nil
		return cp, true, nil
	}
	v := *f
	cp.Fermata = &v
	return cp, true, nil
}

// ToggleOrnament returns a copy of e with o toggled on or off in canonical rank order.
// Rest events are rejected with ErrInvalidTarget; empty results are stored as nil.
func (e Event) ToggleOrnament(o OrnamentKind) (Event, error) {
	if !e.IsPitched() {
		return Event{}, fmt.Errorf("%w: cannot toggle ornament on a rest event", ErrInvalidTarget)
	}
	if !o.IsValid() {
		return Event{}, fmt.Errorf("%w: invalid ornament %q", ErrInvalidEvent, o)
	}
	cp := e.Clone()
	next := make([]OrnamentKind, 0, len(cp.Ornaments)+1)
	found := false
	for _, cur := range cp.Ornaments {
		if cur == o {
			found = true
			continue
		}
		next = append(next, cur)
	}
	if !found {
		next = append(next, o)
	}
	norm, err := NormalizeOrnaments(next)
	if err != nil {
		return Event{}, err
	}
	cp.Ornaments = norm
	return cp, nil
}

// EqualExpressions compares Articulations, dereferenced Fermata, and Ornaments by value.
func (e Event) EqualExpressions(other Event) bool {
	if !fermatasEqual(e.Fermata, other.Fermata) {
		return false
	}
	if len(e.Articulations) != len(other.Articulations) || len(e.Ornaments) != len(other.Ornaments) {
		return false
	}
	for i := range e.Articulations {
		if e.Articulations[i] != other.Articulations[i] {
			return false
		}
	}
	for i := range e.Ornaments {
		if e.Ornaments[i] != other.Ornaments[i] {
			return false
		}
	}
	return true
}

func fermatasEqual(a, b *FermataKind) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func (e Event) validateExpressions() error {
	if e.Fermata != nil && !e.Fermata.IsValid() {
		return fmt.Errorf("%w: event %s invalid fermata %q", ErrInvalidEvent, e.EventID, *e.Fermata)
	}
	if e.IsRest() {
		if len(e.Articulations) > 0 {
			return fmt.Errorf("%w: rest event %s cannot carry articulations", ErrInvalidEvent, e.EventID)
		}
		if len(e.Ornaments) > 0 {
			return fmt.Errorf("%w: rest event %s cannot carry ornaments", ErrInvalidEvent, e.EventID)
		}
		return nil
	}
	prevArtic := -1
	for _, a := range e.Articulations {
		r := a.Rank()
		if r < 0 {
			return fmt.Errorf("%w: event %s invalid articulation %q", ErrInvalidEvent, e.EventID, a)
		}
		if r <= prevArtic {
			return fmt.Errorf("%w: event %s articulations must be unique and canonically ordered", ErrInvalidEvent, e.EventID)
		}
		prevArtic = r
	}
	prevOrn := -1
	for _, o := range e.Ornaments {
		r := o.Rank()
		if r < 0 {
			return fmt.Errorf("%w: event %s invalid ornament %q", ErrInvalidEvent, e.EventID, o)
		}
		if r <= prevOrn {
			return fmt.Errorf("%w: event %s ornaments must be unique and canonically ordered", ErrInvalidEvent, e.EventID)
		}
		prevOrn = r
	}
	return nil
}
