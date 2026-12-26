package note

import (
	"bytes"
	"encoding/json"
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

func TestPitchCompareAndNormalizeChordPitches(t *testing.T) {
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	cSharp4 := Pitch{Step: StepC, Alter: 1, Octave: 4}
	dFlat4 := Pitch{Step: StepD, Alter: -1, Octave: 4}
	e4 := Pitch{Step: StepE, Alter: 0, Octave: 4}
	g4 := Pitch{Step: StepG, Alter: 0, Octave: 4}

	if c4.Compare(e4) >= 0 || e4.Compare(c4) <= 0 || c4.Compare(c4) != 0 {
		t.Fatalf("unexpected MIDI ordering in Pitch.Compare")
	}
	if cSharp4.Compare(dFlat4) >= 0 || dFlat4.Compare(cSharp4) <= 0 {
		t.Fatalf("expected C#4 < Db4 via diatonic tie-breaker")
	}

	input := []Pitch{g4, c4, e4}
	norm, err := NormalizeChordPitches(input)
	if err != nil {
		t.Fatalf("NormalizeChordPitches failed: %v", err)
	}
	// Caller slice must not be mutated.
	if input[0] != g4 || input[1] != c4 || input[2] != e4 {
		t.Fatalf("NormalizeChordPitches mutated caller slice: %+v", input)
	}
	if len(norm) != 3 || norm[0] != c4 || norm[1] != e4 || norm[2] != g4 {
		t.Fatalf("unexpected normalized order: %+v", norm)
	}

	// Empty rejected.
	if _, err := NormalizeChordPitches(nil); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent for empty pitches, got %v", err)
	}
	// Duplicate and enharmonic duplicate MIDI rejected (kills M-01).
	if _, err := NormalizeChordPitches([]Pitch{c4, c4}); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent for duplicate pitch, got %v", err)
	}
	if _, err := NormalizeChordPitches([]Pitch{cSharp4, dFlat4}); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent for enharmonic collision, got %v", err)
	}
	// Out-of-range pitch rejected.
	if _, err := NormalizeChordPitches([]Pitch{{Step: StepC, Octave: 9}, e4}); !errors.Is(err, ErrOutOfRange) {
		t.Fatalf("expected ErrOutOfRange for invalid pitch, got %v", err)
	}
}

func TestChordEventJSONAndQueries_F01A_F01B(t *testing.T) {
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	e4 := Pitch{Step: StepE, Alter: 0, Octave: 4}
	g4 := Pitch{Step: StepG, Alter: 0, Octave: 4}
	dur := measure.Fraction{Num: 1, Den: 4}

	// F-01A: valid 3-tone C-major chord.
	ev, err := NewChord("ev_c_maj", dur, []Pitch{g4, c4, e4})
	if err != nil {
		t.Fatalf("NewChord failed: %v", err)
	}
	ev, err = ev.WithLyrics([]Lyric{{Verse: 1, Text: "Hal", Syllabic: SyllabicSingle}})
	if err != nil {
		t.Fatalf("WithLyrics on chord failed: %v", err)
	}
	if err := ev.Validate(); err != nil {
		t.Fatalf("Validate failed: %v", err)
	}
	if !ev.IsChord() || !ev.IsPitched() || ev.IsNote() || ev.IsRest() {
		t.Fatalf("unexpected kind predicates for chord")
	}
	if ev.Pitch != nil {
		t.Fatalf("expected nil Pitch on KindChord")
	}
	all := ev.AllPitches()
	if len(all) != 3 || all[0] != c4 || all[1] != e4 || all[2] != g4 {
		t.Fatalf("unexpected AllPitches: %+v", all)
	}
	// Mutating AllPitches copy must not affect event.
	all[0] = g4
	if ev.Pitches[0] != c4 {
		t.Fatalf("AllPitches leaked internal slice")
	}
	bot, ok := ev.BottomPitch()
	if !ok || bot != c4 || bot.MIDI() != 60 {
		t.Fatalf("unexpected BottomPitch: %+v, %v", bot, ok)
	}
	top, ok := ev.TopPitch()
	if !ok || top != g4 || top.MIDI() != 67 {
		t.Fatalf("unexpected TopPitch: %+v, %v", top, ok)
	}
	if !ev.ContainsMIDI(64) || ev.ContainsMIDI(65) {
		t.Fatalf("unexpected ContainsMIDI results")
	}

	raw, err := json.Marshal(ev)
	if err != nil {
		t.Fatalf("Marshal failed: %v", err)
	}
	if bytes.Contains(raw, []byte(`"pitch":`)) {
		t.Fatalf("KindChord JSON must omit pitch, got %s", raw)
	}
	var roundTrip Event
	if err := json.Unmarshal(raw, &roundTrip); err != nil {
		t.Fatalf("Unmarshal failed: %v", err)
	}
	if err := roundTrip.Validate(); err != nil || !roundTrip.EqualPitches(ev) || len(roundTrip.Lyrics) != 1 {
		t.Fatalf("round-trip mismatch: err=%v ev=%+v", err, roundTrip)
	}

	// F-01B: legacy single-note JSON omits "pitches".
	noteEv := NewNote("n1", dur, c4)
	noteRaw, err := json.Marshal(noteEv)
	if err != nil {
		t.Fatalf("Marshal note failed: %v", err)
	}
	if bytes.Contains(noteRaw, []byte(`"pitches"`)) {
		t.Fatalf("KindNote JSON must omit pitches, got %s", noteRaw)
	}
	var noteRT Event
	if err := json.Unmarshal(noteRaw, &noteRT); err != nil || noteRT.Pitches != nil {
		t.Fatalf("legacy note round-trip failed: err=%v pitches=%+v", err, noteRT.Pitches)
	}
	if !noteRT.IsPitched() || !noteRT.ContainsMIDI(60) || noteRT.ContainsMIDI(64) {
		t.Fatalf("unexpected single-note query methods")
	}
}

func TestChordValidationNegativesAndCloneIsolation_F01N1_F01N5(t *testing.T) {
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	cSharp4 := Pitch{Step: StepC, Alter: 1, Octave: 4}
	dFlat4 := Pitch{Step: StepD, Alter: -1, Octave: 4}
	e4 := Pitch{Step: StepE, Alter: 0, Octave: 4}
	dur := measure.Fraction{Num: 1, Den: 4}

	// F-01N1: KindChord with non-nil Pitch.
	bad := Event{EventID: "e1", Kind: KindChord, Duration: dur, Pitch: &c4, Pitches: []Pitch{c4, e4}}
	if !errors.Is(bad.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N1 expected ErrInvalidEvent, got %v", bad.Validate())
	}

	// F-01N2: KindChord with < 2 pitches.
	for _, ps := range [][]Pitch{nil, {}, {c4}} {
		e := Event{EventID: "e2", Kind: KindChord, Duration: dur, Pitches: ps}
		if !errors.Is(e.Validate(), ErrInvalidEvent) {
			t.Fatalf("F-01N2 expected ErrInvalidEvent for %v, got %v", ps, e.Validate())
		}
		if _, err := NewChord("e2", dur, ps); !errors.Is(err, ErrInvalidEvent) {
			t.Fatalf("NewChord expected ErrInvalidEvent for %v, got %v", ps, err)
		}
	}

	// F-01N3: descending, duplicate, and enharmonic duplicate MIDI (kills M-01).
	for _, ps := range [][]Pitch{{e4, c4}, {c4, c4}, {cSharp4, dFlat4}} {
		e := Event{EventID: "e3", Kind: KindChord, Duration: dur, Pitches: ps}
		if !errors.Is(e.Validate(), ErrInvalidEvent) {
			t.Fatalf("F-01N3 expected ErrInvalidEvent for %+v, got %v", ps, e.Validate())
		}
	}

	// F-01N4: KindNote with Pitches; KindRest with Pitch, Pitches, or Lyrics.
	nWithPitches := Event{EventID: "n1", Kind: KindNote, Duration: dur, Pitch: &c4, Pitches: []Pitch{c4, e4}}
	if !errors.Is(nWithPitches.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N4 note with pitches expected ErrInvalidEvent")
	}
	rWithPitches := Event{EventID: "r1", Kind: KindRest, Duration: dur, Pitches: []Pitch{c4, e4}}
	if !errors.Is(rWithPitches.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N4 rest with pitches expected ErrInvalidEvent")
	}

	// F-01N5: deep Clone isolation (kills M-02).
	orig, err := NewChord("c1", dur, []Pitch{c4, e4})
	if err != nil {
		t.Fatalf("NewChord failed: %v", err)
	}
	cloned := orig.Clone()
	cloned.Pitches[0] = Pitch{Step: StepD, Alter: 0, Octave: 4}
	if orig.Pitches[0] != c4 {
		t.Fatalf("F-01N5 Clone mutated original Pitches: %+v", orig.Pitches)
	}
}

func TestChordEventTransformsAndVoiceQueries(t *testing.T) {
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	cSharp4 := Pitch{Step: StepC, Alter: 1, Octave: 4}
	dFlat4 := Pitch{Step: StepD, Alter: -1, Octave: 4}
	e4 := Pitch{Step: StepE, Alter: 0, Octave: 4}
	g4 := Pitch{Step: StepG, Alter: 0, Octave: 4}
	dur := measure.Fraction{Num: 1, Den: 4}

	// AddPitch: note -> chord, duplicate no-op, enharmonic collision, rest rejection.
	n := NewNote("ev1", dur, c4)
	n, _ = n.WithLyrics([]Lyric{{Verse: 1, Text: "A", Syllabic: SyllabicSingle}})
	ch, changed, err := n.AddPitch(g4)
	if err != nil || !changed || !ch.IsChord() || ch.EventID != "ev1" || len(ch.Lyrics) != 1 {
		t.Fatalf("AddPitch upgrade failed: ch=%+v changed=%v err=%v", ch, changed, err)
	}
	dup, changed, err := ch.AddPitch(g4)
	if err != nil || changed || !dup.EqualPitches(ch) {
		t.Fatalf("AddPitch exact duplicate expected no-op: changed=%v err=%v", changed, err)
	}
	ch2, changed, err := ch.AddPitch(cSharp4)
	if err != nil || !changed {
		t.Fatalf("AddPitch C#4 failed: %v", err)
	}
	if _, _, err := ch2.AddPitch(dFlat4); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget on enharmonic collision, got %v", err)
	}
	rest := NewRest("r1", dur)
	if _, _, err := rest.AddPitch(c4); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget on rest AddPitch, got %v", err)
	}
	if _, err := rest.WithPitches([]Pitch{c4, e4}); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget on rest WithPitches, got %v", err)
	}
	if _, err := rest.RemovePitch(c4); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget on rest RemovePitch, got %v", err)
	}

	// RemovePitch: 3->2, 2->1 downgrade, absent pitch, note rejection.
	ch3, err := ch.WithPitches([]Pitch{g4, c4, e4})
	if err != nil {
		t.Fatalf("WithPitches failed: %v", err)
	}
	ch2b, err := ch3.RemovePitch(e4)
	if err != nil || !ch2b.IsChord() || len(ch2b.Pitches) != 2 || len(ch2b.Lyrics) != 1 {
		t.Fatalf("RemovePitch 3->2 failed: ch=%+v err=%v", ch2b, err)
	}
	downgraded, err := ch2b.RemovePitch(g4)
	if err != nil || !downgraded.IsNote() || downgraded.Pitches != nil || *downgraded.Pitch != c4 || downgraded.EventID != "ev1" || len(downgraded.Lyrics) != 1 {
		t.Fatalf("RemovePitch 2->1 downgrade failed: ev=%+v err=%v", downgraded, err)
	}
	if _, err := downgraded.RemovePitch(c4); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget removing from KindNote, got %v", err)
	}
	if _, err := ch3.RemovePitch(dFlat4); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget removing absent pitch, got %v", err)
	}

	// Voice.HasNotesPast & Voice.LastNoteBefore with chords.
	v := Voice{
		VoiceID: "v1",
		Events: []Event{
			ch3, // [0, 1/4) top pitch G4
			NewRest("r2", measure.Fraction{Num: 1, Den: 4}),
		},
	}
	past, off, ev := v.HasNotesPast(measure.Fraction{Num: 1, Den: 8})
	if !past || off.Cmp(measure.Fraction{Num: 0, Den: 1}) != 0 || ev.EventID != "ev1" {
		t.Fatalf("HasNotesPast missed chord: past=%v off=%v ev=%+v", past, off, ev)
	}
	last, ok := v.LastNoteBefore(measure.Fraction{Num: 1, Den: 2})
	if !ok || last != g4 {
		t.Fatalf("LastNoteBefore expected G4 from chord top pitch, got %+v, %v", last, ok)
	}
}
