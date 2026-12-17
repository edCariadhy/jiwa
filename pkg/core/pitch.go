package core

import (
	"fmt"
	"math/big"
)

// PitchStep identifies a diatonic letter name C..B.
type PitchStep string

const (
	StepC PitchStep = "C"
	StepD PitchStep = "D"
	StepE PitchStep = "E"
	StepF PitchStep = "F"
	StepG PitchStep = "G"
	StepA PitchStep = "A"
	StepB PitchStep = "B"
)

var orderedSteps = [7]PitchStep{StepC, StepD, StepE, StepF, StepG, StepA, StepB}

var stepSemitones = map[PitchStep]int{
	StepC: 0,
	StepD: 2,
	StepE: 4,
	StepF: 5,
	StepG: 7,
	StepA: 9,
	StepB: 11,
}

var stepIndices = map[PitchStep]int{
	StepC: 0,
	StepD: 1,
	StepE: 2,
	StepF: 3,
	StepG: 4,
	StepA: 5,
	StepB: 6,
}

// EventKind distinguishes pitched notes from rests.
type EventKind string

const (
	KindNote EventKind = "note"
	KindRest EventKind = "rest"
)

// MinMIDIPitch and MaxMIDIPitch freeze the Epic 1 treble-staff C3..C7 range.
const (
	MinMIDIPitch = 48
	MaxMIDIPitch = 96
)

// PitchInput requests automatic nearest-octave and key-signature resolution.
type PitchInput struct {
	Step PitchStep `json:"step"`
}

// Validate checks that Step is one of C..B.
func (pi PitchInput) Validate() error {
	if _, ok := stepIndices[pi.Step]; !ok {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("invalid pitch step %q", pi.Step))
	}
	return nil
}

// Pitch is an immutable value object representing canonical sounding spelled pitch.
type Pitch struct {
	Step   PitchStep `json:"step"`
	Alter  int       `json:"alter"`
	Octave int       `json:"octave"`
}

// Validate verifies step in C..B, alter in [-2..+2], and MIDI in [48..96].
func (p Pitch) Validate() error {
	if _, ok := stepIndices[p.Step]; !ok {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("invalid pitch step %q", p.Step))
	}
	if p.Alter < -2 || p.Alter > 2 {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("pitch alter %d out of range [-2..2]", p.Alter))
	}
	midi := p.MIDI()
	if midi < MinMIDIPitch || midi > MaxMIDIPitch {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("MIDI pitch %d out of treble range [%d..%d]", midi, MinMIDIPitch, MaxMIDIPitch))
	}
	return nil
}

// MIDI returns the sounding MIDI note number (C4 == 60).
func (p Pitch) MIDI() int {
	return (p.Octave+1)*12 + stepSemitones[p.Step] + p.Alter
}

// DiatonicPosition returns the linear staff coordinate 7*Octave + stepIndex.
func (p Pitch) DiatonicPosition() int {
	return p.Octave*7 + stepIndices[p.Step]
}

// WithAlter returns a copy of p with the given alter if within valid pitch bounds.
func (p Pitch) WithAlter(alter int) (Pitch, error) {
	next := Pitch{Step: p.Step, Alter: alter, Octave: p.Octave}
	if err := next.Validate(); err != nil {
		return Pitch{}, err
	}
	return next, nil
}

// TransposeOctaves shifts p by delta octaves if the result stays within C3..C7,
// otherwise returning p unchanged (safe clamping).
func (p Pitch) TransposeOctaves(delta int) Pitch {
	if delta == 0 {
		return p
	}
	candidate := Pitch{Step: p.Step, Alter: p.Alter, Octave: p.Octave + delta}
	if candidate.Validate() != nil {
		return p
	}
	return candidate
}

// TransposeDiatonic steps p diatonically along key, clamping cleanly within C3..C7.
func (p Pitch) TransposeDiatonic(steps int, key KeySignature) Pitch {
	if steps == 0 {
		return p
	}
	dir := 1
	count := steps
	if steps < 0 {
		dir = -1
		count = -steps
	}
	cur := p
	for range count {
		idx := stepIndices[cur.Step] + dir
		oct := cur.Octave
		if idx >= 7 {
			idx = 0
			oct++
		} else if idx < 0 {
			idx = 6
			oct--
		}
		step := orderedSteps[idx]
		next := Pitch{Step: step, Alter: key.DiatonicAlter(step), Octave: oct}
		if next.Validate() != nil {
			break
		}
		cur = next
	}
	return cur
}

// Metadata holds document-level descriptive properties.
type Metadata struct {
	Title    string `json:"title"`
	Composer string `json:"composer"`
}

// Equal reports whether two Metadata structs have identical fields.
func (m Metadata) Equal(other Metadata) bool {
	return m.Title == other.Title && m.Composer == other.Composer
}

// TimeSignature defines numerator Beats and denominator BeatType.
type TimeSignature struct {
	Beats    int `json:"beats"`
	BeatType int `json:"beatType"`
}

// Validate enforces Beats >= 1 and BeatType >= 1.
func (ts TimeSignature) Validate() error {
	if ts.Beats < 1 || ts.BeatType < 1 {
		return NewDomainError(ErrInvalidTimeSignature, fmt.Sprintf("invalid time signature %d/%d", ts.Beats, ts.BeatType))
	}
	return nil
}

// BarDuration returns the reduced whole-note capacity Beats/BeatType.
func (ts TimeSignature) BarDuration() Fraction {
	f, err := NewFraction(int64(ts.Beats), int64(ts.BeatType))
	if err != nil {
		return Fraction{Num: 0, Den: 1}
	}
	return f
}

// BeatUnit returns the reduced single-beat fraction 1/BeatType.
func (ts TimeSignature) BeatUnit() Fraction {
	f, err := NewFraction(1, int64(ts.BeatType))
	if err != nil {
		return Fraction{Num: 0, Den: 1}
	}
	return f
}

// IsDyadic reports whether BeatType is a positive power of two (1, 2, 4, 8, 16, ...).
func (ts TimeSignature) IsDyadic() bool {
	return ts.BeatType > 0 && (ts.BeatType&(ts.BeatType-1)) == 0
}

// KeySignature represents circle-of-fifths accidentals in [-7..+7].
type KeySignature struct {
	Fifths int    `json:"fifths"`
	Mode   string `json:"mode"`
}

var sharpOrder = [7]PitchStep{StepF, StepC, StepG, StepD, StepA, StepE, StepB}
var flatOrder = [7]PitchStep{StepB, StepE, StepA, StepD, StepG, StepC, StepF}

// Validate verifies Fifths in [-7..+7] and Mode in {"major", "minor"}.
func (ks KeySignature) Validate() error {
	if ks.Fifths < -7 || ks.Fifths > 7 {
		return NewDomainError(ErrInvalidKeySignature, fmt.Sprintf("key signature fifths %d out of range [-7..7]", ks.Fifths))
	}
	if ks.Mode != "major" && ks.Mode != "minor" {
		return NewDomainError(ErrInvalidKeySignature, fmt.Sprintf("invalid key signature mode %q", ks.Mode))
	}
	return nil
}

// DiatonicAlter returns -1, 0, or +1 for step under this key signature.
func (ks KeySignature) DiatonicAlter(step PitchStep) int {
	if ks.Fifths > 0 {
		limit := ks.Fifths
		if limit > 7 {
			limit = 7
		}
		for i := 0; i < limit; i++ {
			if sharpOrder[i] == step {
				return 1
			}
		}
	} else if ks.Fifths < 0 {
		limit := -ks.Fifths
		if limit > 7 {
			limit = 7
		}
		for i := 0; i < limit; i++ {
			if flatOrder[i] == step {
				return -1
			}
		}
	}
	return 0
}

// Tempo maps whole-note beat fractions to wall-clock seconds.
type Tempo struct {
	BeatUnit Fraction `json:"beatUnit"`
	BPM      int      `json:"bpm"`
}

// Validate enforces BPM in [40..240] and BeatUnit == 1/4.
func (t Tempo) Validate() error {
	if t.BPM < 40 || t.BPM > 240 {
		return NewDomainError(ErrInvalidTempo, fmt.Sprintf("tempo bpm %d out of range [40..240]", t.BPM))
	}
	if err := t.BeatUnit.Validate(); err != nil || !t.BeatUnit.Equal(Fraction{Num: 1, Den: 4}) {
		return NewDomainError(ErrInvalidTempo, fmt.Sprintf("tempo beatUnit must be 1/4, got %s", t.BeatUnit))
	}
	return nil
}

// BeatToSeconds converts an exact whole-note beat offset to seconds via GCD-reduced math/big.Rat.
func (t Tempo) BeatToSeconds(beat Fraction) float64 {
	if beat.IsZero() || t.BPM <= 0 || t.BeatUnit.Num <= 0 {
		return 0
	}
	var beatRat, unitFactor, sec big.Rat
	beatRat.SetFrac64(beat.Num, beat.Den)
	unitFactor.SetFrac64(60*t.BeatUnit.Den, int64(t.BPM)*t.BeatUnit.Num)
	sec.Mul(&beatRat, &unitFactor)
	f, _ := sec.Float64()
	return f
}
