// Package note models sounding spelled pitch, key-signature accidentals,
// note/rest events, and single-voice beat timelines.
package note

import (
	"errors"
	"fmt"
	"sort"
)

// Sentinel errors returned by note domain validation and transformations.
var (
	ErrOutOfRange          = errors.New("pitch out of range")
	ErrInvalidKeySignature = errors.New("invalid key signature")
	ErrInvalidEvent        = errors.New("invalid event")
	ErrInvalidTarget       = errors.New("invalid target")
	ErrBarOverflow         = errors.New("event exceeds measure capacity")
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

// MinMIDIPitch and MaxMIDIPitch define the full 88-key sounding piano/choral range A0..C8.
const (
	MinMIDIPitch = 21
	MaxMIDIPitch = 108
)

// DefaultOctaveForClef returns the canonical initial octave when placing a first
// pitch on a staff with the given clef without prior note context.
func DefaultOctaveForClef(clef string) int {
	switch clef {
	case "treble-8vb", "tenor", "bass":
		return 3
	case "treble", "alto":
		return 4
	default:
		return 4
	}
}

// PitchInput requests automatic nearest-octave and key-signature resolution.
type PitchInput struct {
	Step PitchStep `json:"step"`
}

// Validate checks that Step is one of C..B.
func (pi PitchInput) Validate() error {
	if _, ok := stepIndices[pi.Step]; !ok {
		return fmt.Errorf("%w: invalid pitch step %q", ErrOutOfRange, pi.Step)
	}
	return nil
}

// Pitch is an immutable value object representing canonical sounding spelled pitch.
type Pitch struct {
	Step   PitchStep `json:"step"`
	Alter  int       `json:"alter"`
	Octave int       `json:"octave"`
}

// Validate verifies step in C..B, alter in [-2..+2], and MIDI in [21..108] (A0..C8).
func (p Pitch) Validate() error {
	if _, ok := stepIndices[p.Step]; !ok {
		return fmt.Errorf("%w: invalid pitch step %q", ErrOutOfRange, p.Step)
	}
	if p.Alter < -2 || p.Alter > 2 {
		return fmt.Errorf("%w: pitch alter %d out of range [-2..2]", ErrOutOfRange, p.Alter)
	}
	midi := p.MIDI()
	if midi < MinMIDIPitch || midi > MaxMIDIPitch {
		return fmt.Errorf("%w: MIDI pitch %d out of range [%d..%d]", ErrOutOfRange, midi, MinMIDIPitch, MaxMIDIPitch)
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

// Compare orders pitches by sounding MIDI, breaking enharmonic ties deterministically
// by DiatonicPosition and then Alter.
func (p Pitch) Compare(other Pitch) int {
	if d := p.MIDI() - other.MIDI(); d != 0 {
		return d
	}
	if d := p.DiatonicPosition() - other.DiatonicPosition(); d != 0 {
		return d
	}
	return p.Alter - other.Alter
}

// NormalizeChordPitches validates every pitch, sorts a defensive copy in ascending
// MIDI order, and rejects empty input or enharmonic/duplicate MIDI collisions.
func NormalizeChordPitches(pitches []Pitch) ([]Pitch, error) {
	if len(pitches) == 0 {
		return nil, fmt.Errorf("%w: chord pitches cannot be empty", ErrInvalidEvent)
	}
	sorted := make([]Pitch, len(pitches))
	for i, p := range pitches {
		if err := p.Validate(); err != nil {
			return nil, err
		}
		sorted[i] = p
	}
	sort.Slice(sorted, func(i, j int) bool {
		return sorted[i].Compare(sorted[j]) < 0
	})
	for i := 1; i < len(sorted); i++ {
		if sorted[i-1].MIDI() == sorted[i].MIDI() {
			return nil, fmt.Errorf("%w: duplicate MIDI pitch %d in chord", ErrInvalidEvent, sorted[i].MIDI())
		}
	}
	return sorted, nil
}

// WithAlter returns a copy of p with the given alter if within valid pitch bounds.
func (p Pitch) WithAlter(alter int) (Pitch, error) {
	next := Pitch{Step: p.Step, Alter: alter, Octave: p.Octave}
	if err := next.Validate(); err != nil {
		return Pitch{}, err
	}
	return next, nil
}

// TransposeOctaves shifts p by delta octaves if the result stays within A0..C8,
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

// TransposeDiatonic steps p diatonically along key, clamping cleanly within A0..C8.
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

// NearestOctave selects the unique minimum-diatonic-distance octave for step
// relative to prev (using defaultOctave when prev is nil, defaulting <= 0 to 4),
// applying key's diatonic accidental and clamping cleanly to [A0..C8].
func NearestOctave(prev *Pitch, step PitchStep, key KeySignature, defaultOctave int) Pitch {
	alter := key.DiatonicAlter(step)
	targetIdx := stepIndices[step]

	bestOct := defaultOctave
	if bestOct <= 0 {
		bestOct = 4
	}
	if prev != nil {
		prevPos := prev.DiatonicPosition()
		bestDist := 1 << 30
		for _, oct := range []int{prev.Octave - 1, prev.Octave, prev.Octave + 1} {
			pos := oct*7 + targetIdx
			dist := pos - prevPos
			if dist < 0 {
				dist = -dist
			}
			if dist < bestDist {
				bestDist = dist
				bestOct = oct
			}
		}
	}

	cand := Pitch{Step: step, Alter: alter, Octave: bestOct}
	for cand.MIDI() < MinMIDIPitch {
		cand.Octave++
	}
	for cand.MIDI() > MaxMIDIPitch {
		cand.Octave--
	}
	return cand
}

var sharpSpellingTable = [12]struct {
	step  PitchStep
	alter int
}{
	{StepC, 0}, {StepC, 1}, {StepD, 0}, {StepD, 1},
	{StepE, 0}, {StepF, 0}, {StepF, 1}, {StepG, 0},
	{StepG, 1}, {StepA, 0}, {StepA, 1}, {StepB, 0},
}

var flatSpellingTable = [12]struct {
	step  PitchStep
	alter int
}{
	{StepC, 0}, {StepD, -1}, {StepD, 0}, {StepE, -1},
	{StepE, 0}, {StepF, 0}, {StepG, -1}, {StepG, 0},
	{StepA, -1}, {StepA, 0}, {StepB, -1}, {StepB, 0},
}

// PitchFromMIDI deterministically spells a MIDI note clamped to [A0..C8] in key.
// It prefers diatonic steps belonging to key before falling back to sharp/flat spelling.
func PitchFromMIDI(midi int, key KeySignature) Pitch {
	if midi < MinMIDIPitch {
		midi = MinMIDIPitch
	}
	if midi > MaxMIDIPitch {
		midi = MaxMIDIPitch
	}
	pc := ((midi % 12) + 12) % 12
	octave := midi/12 - 1

	// Prefer diatonic spelling matching the active key signature.
	for _, step := range orderedSteps {
		alter := key.DiatonicAlter(step)
		if ((stepSemitones[step]+alter)%12+12)%12 == pc {
			cand := Pitch{Step: step, Alter: alter, Octave: octave}
			// Adjust octave for enharmonic edge cases (e.g. Cb / B#).
			if cand.MIDI() < midi {
				cand.Octave++
			} else if cand.MIDI() > midi {
				cand.Octave--
			}
			if cand.MIDI() == midi && cand.Validate() == nil {
				return cand
			}
		}
	}

	if key.Fifths < 0 {
		sp := flatSpellingTable[pc]
		return Pitch{Step: sp.step, Alter: sp.alter, Octave: octave}
	}
	sp := sharpSpellingTable[pc]
	return Pitch{Step: sp.step, Alter: sp.alter, Octave: octave}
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
		return fmt.Errorf("%w: key signature fifths %d out of range [-7..7]", ErrInvalidKeySignature, ks.Fifths)
	}
	if ks.Mode != "major" && ks.Mode != "minor" {
		return fmt.Errorf("%w: invalid key signature mode %q", ErrInvalidKeySignature, ks.Mode)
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
