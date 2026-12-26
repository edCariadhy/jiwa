package note

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

// GraceKind enumerates slashed (acciaccatura) and unslashed (appoggiatura) grace notes.
type GraceKind string

const (
	GraceAcciaccatura GraceKind = "acciaccatura"
	GraceAppoggiatura GraceKind = "appoggiatura"
)

// IsValid reports whether k is acciaccatura or appoggiatura.
func (k GraceKind) IsValid() bool {
	return k == GraceAcciaccatura || k == GraceAppoggiatura
}

// GraceMeta captures zero-metric ornamental grace metadata attached to a pitched Event.
type GraceMeta struct {
	Kind            GraceKind        `json:"kind"`
	DisplayDuration measure.Fraction `json:"displayDuration"`
}

// Validate enforces a valid GraceKind and positive dyadic/single-dotted DisplayDuration.
func (g GraceMeta) Validate() error {
	if !g.Kind.IsValid() {
		return fmt.Errorf("%w: invalid grace kind %q", ErrInvalidEvent, g.Kind)
	}
	if !IsValidGraceDisplayDuration(g.DisplayDuration) {
		return fmt.Errorf("%w: invalid grace displayDuration %s", ErrInvalidEvent, g.DisplayDuration)
	}
	return nil
}

// Clone returns a deep copy of GraceMeta.
func (g *GraceMeta) Clone() *GraceMeta {
	if g == nil {
		return nil
	}
	cp := *g
	return &cp
}

// Equal reports value equality between two optional GraceMeta pointers.
func (g *GraceMeta) Equal(other *GraceMeta) bool {
	if g == nil || other == nil {
		return g == other
	}
	return g.Kind == other.Kind && g.DisplayDuration.Equal(other.DisplayDuration)
}

// Toggled returns a copy of g with Acciaccatura <-> Appoggiatura inverted.
func (g GraceMeta) Toggled() GraceMeta {
	cp := g
	if cp.Kind == GraceAcciaccatura {
		cp.Kind = GraceAppoggiatura
	} else {
		cp.Kind = GraceAcciaccatura
	}
	return cp
}

// TupletShowNumber enumerates optional tuplet numeral display styles.
type TupletShowNumber string

const (
	TupletShowActual TupletShowNumber = "actual"
	TupletShowBoth   TupletShowNumber = "both"
	TupletShowNone   TupletShowNumber = "none"
)

// IsValid reports whether s is empty or one of "actual", "both", "none".
func (s TupletShowNumber) IsValid() bool {
	switch s {
	case "", TupletShowActual, TupletShowBoth, TupletShowNone:
		return true
	default:
		return false
	}
}

// TupletMeta records exact grouped rational tuplet identity without lossy ratio reduction.
type TupletMeta struct {
	GroupID         string           `json:"groupId"`
	ActualNotes     int              `json:"actualNotes"`
	NormalNotes     int              `json:"normalNotes"`
	WrittenDuration measure.Fraction `json:"writtenDuration"`
	Bracket         *bool            `json:"bracket,omitempty"`
	ShowNumber      TupletShowNumber `json:"showNumber,omitempty"`
}

// Validate enforces group identity, ratio bounds, written duration validity,
// and exact rational scaling Duration == WrittenDuration * NormalNotes / ActualNotes.
func (t TupletMeta) Validate(eventDur measure.Fraction) error {
	if t.GroupID == "" {
		return fmt.Errorf("%w: tuplet groupId cannot be empty", ErrInvalidEvent)
	}
	if t.ActualNotes < 2 {
		return fmt.Errorf("%w: tuplet actualNotes %d must be >= 2", ErrInvalidEvent, t.ActualNotes)
	}
	if t.NormalNotes < 1 {
		return fmt.Errorf("%w: tuplet normalNotes %d must be >= 1", ErrInvalidEvent, t.NormalNotes)
	}
	if !t.ShowNumber.IsValid() {
		return fmt.Errorf("%w: invalid tuplet showNumber %q", ErrInvalidEvent, t.ShowNumber)
	}
	if !IsValidWrittenDuration(t.WrittenDuration) {
		return fmt.Errorf("%w: invalid tuplet writtenDuration %s", ErrInvalidEvent, t.WrittenDuration)
	}
	ratio, err := measure.NewFraction(int64(t.NormalNotes), int64(t.ActualNotes))
	if err != nil {
		return err
	}
	expected, err := t.WrittenDuration.Mul(ratio)
	if err != nil {
		return err
	}
	if !eventDur.Equal(expected) {
		return fmt.Errorf("%w: tuplet event duration %s != expected %s (%s * %d/%d)",
			measure.ErrInvalidDuration, eventDur, expected, t.WrittenDuration, t.NormalNotes, t.ActualNotes)
	}
	return nil
}

// Clone returns a deep copy of TupletMeta including the optional Bracket pointer.
func (t *TupletMeta) Clone() *TupletMeta {
	if t == nil {
		return nil
	}
	cp := *t
	if t.Bracket != nil {
		b := *t.Bracket
		cp.Bracket = &b
	}
	return &cp
}

// Equal reports value equality between two optional TupletMeta pointers.
func (t *TupletMeta) Equal(other *TupletMeta) bool {
	if t == nil || other == nil {
		return t == other
	}
	if t.GroupID != other.GroupID ||
		t.ActualNotes != other.ActualNotes ||
		t.NormalNotes != other.NormalNotes ||
		!t.WrittenDuration.Equal(other.WrittenDuration) ||
		t.ShowNumber != other.ShowNumber {
		return false
	}
	if (t.Bracket == nil) != (other.Bracket == nil) {
		return false
	}
	return t.Bracket == nil || *t.Bracket == *other.Bracket
}

// SameRatio reports whether t and other share identical literal ActualNotes and NormalNotes.
func (t *TupletMeta) SameRatio(other *TupletMeta) bool {
	if t == nil || other == nil {
		return t == other
	}
	return t.ActualNotes == other.ActualNotes && t.NormalNotes == other.NormalNotes
}

// IsValidGraceDisplayDuration accepts undotted 1/4..1/64 and single-dotted 3/8..3/128.
func IsValidGraceDisplayDuration(f measure.Fraction) bool {
	if f.Validate() != nil || !f.IsPositive() {
		return false
	}
	switch f.Num {
	case 1:
		return f.Den == 4 || f.Den == 8 || f.Den == 16 || f.Den == 32 || f.Den == 64
	case 3:
		return f.Den == 8 || f.Den == 16 || f.Den == 32 || f.Den == 64 || f.Den == 128
	default:
		return false
	}
}

// IsValidWrittenDuration accepts undotted 1/1..1/64, single-dotted 3/2..3/128,
// and double-dotted 7/4..7/128 Western durations.
func IsValidWrittenDuration(f measure.Fraction) bool {
	if f.Validate() != nil || !f.IsPositive() {
		return false
	}
	switch f.Num {
	case 1:
		return f.Den == 1 || f.Den == 2 || f.Den == 4 || f.Den == 8 || f.Den == 16 || f.Den == 32 || f.Den == 64
	case 3:
		return f.Den == 2 || f.Den == 4 || f.Den == 8 || f.Den == 16 || f.Den == 32 || f.Den == 64 || f.Den == 128
	case 7:
		return f.Den == 4 || f.Den == 8 || f.Den == 16 || f.Den == 32 || f.Den == 64 || f.Den == 128
	default:
		return false
	}
}

// NewGraceNote constructs a validated zero-metric KindNote grace event.
func NewGraceNote(id string, kind GraceKind, displayDur measure.Fraction, pitch Pitch) (Event, error) {
	p := pitch
	ev := Event{
		EventID:  id,
		Kind:     KindNote,
		Duration: measure.Fraction{Num: 0, Den: 1},
		Pitch:    &p,
		Grace: &GraceMeta{
			Kind:            kind,
			DisplayDuration: displayDur,
		},
	}
	if err := ev.Validate(); err != nil {
		return Event{}, err
	}
	return ev, nil
}

// IsGrace reports whether e is a zero-metric grace event.
func (e Event) IsGrace() bool {
	return e.Grace != nil
}

// IsTuplet reports whether e belongs to a grouped rational tuplet.
func (e Event) IsTuplet() bool {
	return e.Tuplet != nil
}

// ToggleGraceSlash flips a grace event between acciaccatura and appoggiatura.
func (e Event) ToggleGraceSlash() (Event, error) {
	if !e.IsGrace() {
		return Event{}, fmt.Errorf("%w: event %s is not a grace note", ErrInvalidTarget, e.EventID)
	}
	cp := e.Clone()
	next := cp.Grace.Toggled()
	cp.Grace = &next
	return cp, nil
}

// EqualGraceTuplet compares Grace and Tuplet metadata by value.
func (e Event) EqualGraceTuplet(other Event) bool {
	return e.Grace.Equal(other.Grace) && e.Tuplet.Equal(other.Tuplet)
}

func (e Event) validateGraceAndTuplet() error {
	if e.Grace != nil {
		if !e.Duration.IsZero() {
			return fmt.Errorf("%w: grace event %s duration must be 0/1, got %s", measure.ErrInvalidDuration, e.EventID, e.Duration)
		}
		if !e.IsPitched() {
			return fmt.Errorf("%w: grace event %s must be pitched", ErrInvalidEvent, e.EventID)
		}
		if len(e.Lyrics) > 0 || e.Fermata != nil || e.Tuplet != nil {
			return fmt.Errorf("%w: grace event %s cannot carry lyrics, fermata, or tuplet metadata", ErrInvalidEvent, e.EventID)
		}
		return e.Grace.Validate()
	}
	if !e.Duration.IsPositive() {
		return fmt.Errorf("%w: event %s duration must be positive", measure.ErrInvalidDuration, e.EventID)
	}
	if e.Tuplet != nil {
		return e.Tuplet.Validate(e.Duration)
	}
	return nil
}
