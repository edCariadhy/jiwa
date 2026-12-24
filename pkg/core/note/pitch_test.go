package note_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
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

	// Lower bound A0 (MIDI 21)
	a0 := note.Pitch{Step: note.StepA, Alter: 0, Octave: 0}
	if err := a0.Validate(); err != nil || a0.MIDI() != 21 {
		t.Fatalf("expected A0 valid MIDI 21, got midi=%d err=%v", a0.MIDI(), err)
	}
	for range 12 {
		a0 = a0.TransposeOctaves(-1)
		if a0.MIDI() < 21 || a0.MIDI() > 108 {
			t.Fatalf("octave down clamped out of bounds: %+v (%d)", a0, a0.MIDI())
		}
		a0 = a0.TransposeDiatonic(-1, cMajor)
		if a0.MIDI() < 21 || a0.MIDI() > 108 {
			t.Fatalf("diatonic down clamped out of bounds: %+v (%d)", a0, a0.MIDI())
		}
	}

	// Upper bound C8 (MIDI 108)
	p := note.Pitch{Step: note.StepC, Alter: 0, Octave: 7}
	for range 12 {
		p = p.TransposeOctaves(1)
		if p.MIDI() < 21 || p.MIDI() > 108 {
			t.Fatalf("octave up out of bounds: %+v (%d)", p, p.MIDI())
		}
		p = p.TransposeDiatonic(1, cMajor)
		if p.MIDI() < 21 || p.MIDI() > 108 {
			t.Fatalf("diatonic up out of bounds: %+v (%d)", p, p.MIDI())
		}
	}
	if p.MIDI() != 108 {
		t.Fatalf("expected repeated upward clamp to reach C8 (108), got %+v (%d)", p, p.MIDI())
	}

	// Out-of-bounds validation checks
	for _, bad := range []note.Pitch{
		{Step: note.StepG, Alter: 0, Octave: 0},
		{Step: note.StepA, Alter: -1, Octave: 0},
		{Step: note.StepC, Alter: 1, Octave: 8},
		{Step: note.StepD, Alter: 0, Octave: 8},
		{Step: "H", Alter: 0, Octave: 4},
		{Step: note.StepC, Alter: 3, Octave: 4},
	} {
		if err := bad.Validate(); err == nil {
			t.Fatalf("expected invalid pitch %+v to fail Validate()", bad)
		}
	}
}

func TestNearestOctaveAndLyrics(t *testing.T) {
	cMajor := note.KeySignature{Fifths: 0, Mode: "major"}
	ebMajor := note.KeySignature{Fifths: -3, Mode: "major"}
	if got := note.NearestOctave(nil, note.StepG, cMajor, 0); got != (note.Pitch{Step: note.StepG, Alter: 0, Octave: 4}) {
		t.Fatalf("nil prev should default to octave 4, got %+v", got)
	}
	if got := note.NearestOctave(nil, note.StepB, ebMajor, note.DefaultOctaveForClef("treble-8vb")); got != (note.Pitch{Step: note.StepB, Alter: -1, Octave: 3}) {
		t.Fatalf("nil prev on treble-8vb should default to octave 3 (Bb3), got %+v", got)
	}
	b4 := note.Pitch{Step: note.StepB, Alter: 0, Octave: 4}
	if got := note.NearestOctave(&b4, note.StepC, cMajor, 4); got != (note.Pitch{Step: note.StepC, Alter: 0, Octave: 5}) {
		t.Fatalf("expected C5 after B4, got %+v", got)
	}
	c5 := note.Pitch{Step: note.StepC, Alter: 0, Octave: 5}
	if got := note.NearestOctave(&c5, note.StepB, cMajor, 4); got != b4 {
		t.Fatalf("expected B4 after C5, got %+v", got)
	}
	if got := note.PitchFromMIDI(58, ebMajor); got != (note.Pitch{Step: note.StepB, Alter: -1, Octave: 3}) {
		t.Fatalf("expected Bb3 from MIDI 58 in Eb major, got %+v", got)
	}

	ev := note.NewNote("e_1", measure.MustFraction(1, 4), b4)
	ev2, err := ev.WithLyrics([]note.Lyric{{Verse: 1, Text: "A", Syllabic: note.SyllabicBegin}})
	if err != nil || len(ev2.Lyrics) != 1 {
		t.Fatalf("expected valid lyric attachment, got err=%v", err)
	}
	if _, err := ev.WithLyrics([]note.Lyric{
		{Verse: 1, Text: "A", Syllabic: note.SyllabicSingle},
		{Verse: 1, Text: "B", Syllabic: note.SyllabicSingle},
	}); err == nil {
		t.Fatalf("expected duplicate verse to fail")
	}
	rest := note.NewRest("e_2", measure.MustFraction(1, 4))
	if _, err := rest.WithLyrics([]note.Lyric{{Verse: 1, Text: "A", Syllabic: note.SyllabicSingle}}); err == nil {
		t.Fatalf("expected lyric on rest to fail")
	}
}
