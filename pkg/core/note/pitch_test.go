package note_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/note"
)

func loadFixtureBytes(t *testing.T, name string) []byte {
	t.Helper()
	path := filepath.Join("..", "..", "..", "docs", "epics", "single-score-mvp", "fixtures", name)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("failed to read fixture %s: %v", path, err)
	}
	return raw
}

type keySigFixture struct {
	Cases []struct {
		ID   string `json:"id"`
		Keys []struct {
			Name                     string `json:"name"`
			Fifths                   int    `json:"fifths"`
			ExpectedScaleOctave4Midi []int  `json:"expectedScaleOctave4Midi"`
			ExpectedFSharp4Midi      int    `json:"expectedFSharp4Midi"`
			ExpectedCSharp4Midi      int    `json:"expectedCSharp4Midi"`
			ExpectedGSharp4Midi      int    `json:"expectedGSharp4Midi"`
			ExpectedBFlat4Midi       int    `json:"expectedBFlat4Midi"`
			ExpectedEFlat4Midi       int    `json:"expectedEFlat4Midi"`
			ExpectedAFlat4Midi       int    `json:"expectedAFlat4Midi"`
		} `json:"keys"`
	} `json:"cases"`
}

func TestKeySigAccidentals(t *testing.T) {
	raw := loadFixtureBytes(t, "key-sig-accidentals.fixture.json")
	var fix keySigFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal key-sig fixture: %v", err)
	}

	steps := []note.PitchStep{note.StepC, note.StepD, note.StepE, note.StepF, note.StepG, note.StepA, note.StepB}
	for _, tc := range fix.Cases {
		if tc.ID != "all-7-major-keys-diatonic-spot-check" {
			continue
		}
		for _, k := range tc.Keys {
			ks := note.KeySignature{Fifths: k.Fifths, Mode: "major"}
			if err := ks.Validate(); err != nil {
				t.Fatalf("KeySignature(%d) Validate failed: %v", k.Fifths, err)
			}
			diatonicMidi := func(step note.PitchStep) int {
				p := note.Pitch{Step: step, Alter: ks.DiatonicAlter(step), Octave: 4}
				return p.MIDI()
			}
			if len(k.ExpectedScaleOctave4Midi) == 7 {
				for i, s := range steps {
					if got := diatonicMidi(s); got != k.ExpectedScaleOctave4Midi[i] {
						t.Fatalf("key %s step %s: got MIDI %d, want %d", k.Name, s, got, k.ExpectedScaleOctave4Midi[i])
					}
				}
			}
			if k.ExpectedFSharp4Midi != 0 && diatonicMidi(note.StepF) != k.ExpectedFSharp4Midi {
				t.Fatalf("key %s F: got %d, want %d", k.Name, diatonicMidi(note.StepF), k.ExpectedFSharp4Midi)
			}
			if k.ExpectedCSharp4Midi != 0 && diatonicMidi(note.StepC) != k.ExpectedCSharp4Midi {
				t.Fatalf("key %s C: got %d, want %d", k.Name, diatonicMidi(note.StepC), k.ExpectedCSharp4Midi)
			}
			if k.ExpectedGSharp4Midi != 0 && diatonicMidi(note.StepG) != k.ExpectedGSharp4Midi {
				t.Fatalf("key %s G: got %d, want %d", k.Name, diatonicMidi(note.StepG), k.ExpectedGSharp4Midi)
			}
			if k.ExpectedBFlat4Midi != 0 && diatonicMidi(note.StepB) != k.ExpectedBFlat4Midi {
				t.Fatalf("key %s B: got %d, want %d", k.Name, diatonicMidi(note.StepB), k.ExpectedBFlat4Midi)
			}
			if k.ExpectedEFlat4Midi != 0 && diatonicMidi(note.StepE) != k.ExpectedEFlat4Midi {
				t.Fatalf("key %s E: got %d, want %d", k.Name, diatonicMidi(note.StepE), k.ExpectedEFlat4Midi)
			}
			if k.ExpectedAFlat4Midi != 0 && diatonicMidi(note.StepA) != k.ExpectedAFlat4Midi {
				t.Fatalf("key %s A: got %d, want %d", k.Name, diatonicMidi(note.StepA), k.ExpectedAFlat4Midi)
			}
		}
	}
}

func TestPitchClamping(t *testing.T) {
	cMajor := note.KeySignature{Fifths: 0, Mode: "major"}

	// Lower bound C3 (MIDI 48)
	c3 := note.Pitch{Step: note.StepC, Alter: 0, Octave: 3}
	if err := c3.Validate(); err != nil || c3.MIDI() != 48 {
		t.Fatalf("expected C3 valid MIDI 48, got midi=%d err=%v", c3.MIDI(), err)
	}
	for range 10 {
		c3 = c3.TransposeOctaves(-1)
		if c3.MIDI() < 48 || c3.MIDI() > 96 {
			t.Fatalf("octave down clamped out of bounds: %+v (%d)", c3, c3.MIDI())
		}
		c3 = c3.TransposeDiatonic(-1, cMajor)
		if c3.MIDI() < 48 || c3.MIDI() > 96 {
			t.Fatalf("diatonic down clamped out of bounds: %+v (%d)", c3, c3.MIDI())
		}
	}

	// Upper bound C7 (MIDI 96)
	p := note.Pitch{Step: note.StepC, Alter: 0, Octave: 6}
	for range 10 {
		p = p.TransposeOctaves(1)
		if p.MIDI() < 48 || p.MIDI() > 96 {
			t.Fatalf("octave up out of bounds: %+v (%d)", p, p.MIDI())
		}
		p = p.TransposeDiatonic(1, cMajor)
		if p.MIDI() < 48 || p.MIDI() > 96 {
			t.Fatalf("diatonic up out of bounds: %+v (%d)", p, p.MIDI())
		}
	}
	if p.MIDI() != 96 {
		t.Fatalf("expected repeated upward clamp to reach C7 (96), got %+v (%d)", p, p.MIDI())
	}

	// Out-of-bounds validation checks
	for _, bad := range []note.Pitch{
		{Step: note.StepB, Alter: 0, Octave: 2},
		{Step: note.StepC, Alter: -1, Octave: 3},
		{Step: note.StepC, Alter: 1, Octave: 7},
		{Step: note.StepD, Alter: 0, Octave: 7},
		{Step: "H", Alter: 0, Octave: 4},
		{Step: note.StepC, Alter: 3, Octave: 4},
	} {
		if err := bad.Validate(); err == nil {
			t.Fatalf("expected invalid pitch %+v to fail Validate()", bad)
		}
	}
}

func TestNearestOctave(t *testing.T) {
	cMajor := note.KeySignature{Fifths: 0, Mode: "major"}
	if got := note.NearestOctave(nil, note.StepG, cMajor); got != (note.Pitch{Step: note.StepG, Alter: 0, Octave: 4}) {
		t.Fatalf("nil prev should default to octave 4, got %+v", got)
	}
	b4 := note.Pitch{Step: note.StepB, Alter: 0, Octave: 4}
	if got := note.NearestOctave(&b4, note.StepC, cMajor); got != (note.Pitch{Step: note.StepC, Alter: 0, Octave: 5}) {
		t.Fatalf("expected C5 after B4, got %+v", got)
	}
	c5 := note.Pitch{Step: note.StepC, Alter: 0, Octave: 5}
	if got := note.NearestOctave(&c5, note.StepB, cMajor); got != b4 {
		t.Fatalf("expected B4 after C5, got %+v", got)
	}
}
