package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/note"
)

const (
	MinTranspositionDiatonic     = -14
	MaxTranspositionDiatonic     = 14
	MinTranspositionChromatic    = -24
	MaxTranspositionChromatic    = 24
	MinTranspositionOctaveChange = -2
	MaxTranspositionOctaveChange = 2
	MinTranspositionSemitones    = -36
	MaxTranspositionSemitones    = 36
)

// canonicalFifthsByPC maps chromatic pitch class [0..11] to the circle-of-fifths
// offset with minimal accidentals such that (7*f) mod 12 == pc.
var canonicalFifthsByPC = [12]int{0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5}

// PartTransposition represents an exact integer written-to-sounding interval offset.
// Concert C parts MUST be represented as nil; non-nil zero structs fail Validate().
type PartTransposition struct {
	Diatonic     int `json:"diatonic,omitempty"`
	Chromatic    int `json:"chromatic,omitempty"`
	OctaveChange int `json:"octaveChange,omitempty"`
}

// NewPartTranspositionFromChromatic constructs a canonical PartTransposition from a
// chromatic semitone offset (folding octave overflow into OctaveChange), returning nil for 0.
func NewPartTranspositionFromChromatic(chromatic int) *PartTransposition {
	if chromatic == 0 {
		return nil
	}
	oct := chromatic / 12
	rem := chromatic % 12
	if rem == 0 {
		return &PartTransposition{OctaveChange: oct}
	}
	f := canonicalFifthsForChromatic(rem)
	d := (7*rem - f) / 12
	return &PartTransposition{
		Diatonic:     d,
		Chromatic:    rem,
		OctaveChange: oct,
	}
}

// IsZero reports whether t is nil or represents a zero interval offset.
func (t *PartTransposition) IsZero() bool {
	return t == nil || (t.Diatonic == 0 && t.Chromatic == 0 && t.OctaveChange == 0)
}

// Normalize returns nil for zero/nil transpositions, or a defensive copy otherwise.
func (t *PartTransposition) Normalize() *PartTransposition {
	if t.IsZero() {
		return nil
	}
	return t.Clone()
}

// Clone returns a defensive copy of t (nil-safe).
func (t *PartTransposition) Clone() *PartTransposition {
	if t == nil {
		return nil
	}
	cp := *t
	return &cp
}

// Equal performs nil-safe value equality.
func (t *PartTransposition) Equal(other *PartTransposition) bool {
	if t == nil || other == nil {
		return t == other
	}
	return *t == *other
}

// Semitones returns total sounding-minus-written semitones (0 when nil).
func (t *PartTransposition) Semitones() int {
	if t == nil {
		return 0
	}
	return t.Chromatic + 12*t.OctaveChange
}

// DiatonicSteps returns total sounding-minus-written diatonic steps (0 when nil).
func (t *PartTransposition) DiatonicSteps() int {
	if t == nil {
		return 0
	}
	return t.Diatonic + 7*t.OctaveChange
}

// FifthsDelta returns the exact circle-of-fifths shift from written to concert key.
func (t *PartTransposition) FifthsDelta() int {
	if t == nil || (t.Diatonic == 0 && t.Chromatic == 0) {
		return 0
	}
	if t.Diatonic != 0 {
		return 7*t.Chromatic - 12*t.Diatonic
	}
	return canonicalFifthsForChromatic(t.Chromatic)
}

// Validate enforces non-nil non-zero normalization, interval bounds, and diatonic/chromatic consistency.
func (t *PartTransposition) Validate() error {
	if t == nil {
		return nil
	}
	if t.Diatonic == 0 && t.Chromatic == 0 && t.OctaveChange == 0 {
		return NewDomainError(ErrInvalidScore, "non-nil zero transposition must be normalized to nil")
	}
	if t.Diatonic < MinTranspositionDiatonic || t.Diatonic > MaxTranspositionDiatonic {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("transposition diatonic %d out of range [%d..%d]", t.Diatonic, MinTranspositionDiatonic, MaxTranspositionDiatonic))
	}
	if t.Chromatic < MinTranspositionChromatic || t.Chromatic > MaxTranspositionChromatic {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("transposition chromatic %d out of range [%d..%d]", t.Chromatic, MinTranspositionChromatic, MaxTranspositionChromatic))
	}
	if t.OctaveChange < MinTranspositionOctaveChange || t.OctaveChange > MaxTranspositionOctaveChange {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("transposition octaveChange %d out of range [%d..%d]", t.OctaveChange, MinTranspositionOctaveChange, MaxTranspositionOctaveChange))
	}
	if semi := t.Semitones(); semi < MinTranspositionSemitones || semi > MaxTranspositionSemitones {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("transposition semitones %d out of range [%d..%d]", semi, MinTranspositionSemitones, MaxTranspositionSemitones))
	}
	if t.Diatonic != 0 && absInt(7*t.Chromatic-12*t.Diatonic) > 7 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("inconsistent transposition interval diatonic=%d chromatic=%d", t.Diatonic, t.Chromatic))
	}
	return nil
}

// WrittenKeySignature projects a concert KeySignature into this part's written key.
func (t *PartTransposition) WrittenKeySignature(concert note.KeySignature) note.KeySignature {
	if t == nil {
		return concert
	}
	return note.KeySignature{
		Fifths: wrapFifths(concert.Fifths - t.FifthsDelta()),
		Mode:   concert.Mode,
	}
}

// ConcertKeySignature projects a written KeySignature into the concert key.
func (t *PartTransposition) ConcertKeySignature(written note.KeySignature) note.KeySignature {
	if t == nil {
		return written
	}
	return note.KeySignature{
		Fifths: wrapFifths(written.Fifths + t.FifthsDelta()),
		Mode:   written.Mode,
	}
}

func canonicalFifthsForChromatic(chromatic int) int {
	pc := ((chromatic % 12) + 12) % 12
	return canonicalFifthsByPC[pc]
}

func wrapFifths(fifths int) int {
	for fifths > 7 {
		fifths -= 12
	}
	for fifths < -7 {
		fifths += 12
	}
	return fifths
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
