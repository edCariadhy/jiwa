package score

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func newRestFermataScore(t *testing.T, beats int, events []note.Event) *Score {
	t.Helper()
	q := measure.Fraction{Num: 1, Den: 4}
	s := &Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      Metadata{Title: "Rest Fermata Test"},
		MeasureMap: []MeasureMeta{{
			MeasureID:     "m_1",
			Index:         0,
			TimeSignature: &measure.TimeSignature{Beats: beats, BeatType: 4},
			KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
			Tempo:         &Tempo{BeatUnit: q, BPM: 120},
		}},
		Parts: []Part{{
			PartID: "p_1", Name: "P", ShortName: "P", Role: RoleMelody,
			Staves: []Staff{{
				StaffID: "s_1", Clef: "treble",
				Measures: []Measure{{
					MeasureID: "m_1",
					Voices:    []note.Voice{{VoiceID: "v_1", Events: events}},
				}},
			}},
		}},
		Spans: []Span{},
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("fixture score invalid: %v", err)
	}
	return s
}

func TestRestFermataSurvivesNeighboringEdits_F02A_M04(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	h := measure.Fraction{Num: 1, Den: 2}
	fm := note.FermataNormal
	r1 := note.NewRest("r_1", q)
	r1.Fermata = &fm
	e1 := note.NewNote("e_1", q, pitch(note.StepC, 0, 4))
	r2 := note.NewRest("r_2", h)

	s := newRestFermataScore(t, 4, []note.Event{r1, e1, r2})

	// PutEvent at offset 1/2 (neighboring, non-overlapping with r1).
	d4 := pitch(note.StepD, 0, 4)
	s, _, _, createdID, _, err := s.Apply(PutEventCommand{
		MeasureID: "m_1", VoiceID: "v_1", Offset: h, Kind: note.KindNote, Duration: q, Pitch: &d4,
	})
	if err != nil {
		t.Fatalf("PutEvent failed: %v", err)
	}
	assertRestFermataPresent(t, s, "r_1", note.FermataNormal, "after PutEvent")

	// DeleteEvent on e1.
	s, _, _, _, _, err = s.Apply(DeleteEventCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1",
	})
	if err != nil {
		t.Fatalf("DeleteEvent failed: %v", err)
	}
	assertRestFermataPresent(t, s, "r_1", note.FermataNormal, "after DeleteEvent")

	// SetEventDuration on the inserted D4 from 1/4 to 1/2.
	s, _, _, _, _, err = s.Apply(SetEventDurationCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: NodeID(createdID), Duration: h,
	})
	if err != nil {
		t.Fatalf("SetEventDuration failed: %v", err)
	}
	assertRestFermataPresent(t, s, "r_1", note.FermataNormal, "after SetEventDuration")
}

func assertRestFermataPresent(t *testing.T, s *Score, evID string, want note.FermataKind, ctx string) {
	t.Helper()
	for _, ev := range s.Parts[0].Staves[0].Measures[0].Voices[0].Events {
		if ev.EventID == evID {
			if !ev.IsRest() || ev.Fermata == nil || *ev.Fermata != want {
				t.Fatalf("F-02A/M-04 %s: expected rest %s with fermata %q, got %+v", ctx, evID, want, ev)
			}
			return
		}
	}
	t.Fatalf("F-02A/M-04 %s: rest fermata %s was dropped", ctx, evID)
}

func TestRestFermataSetTimeSignatureFittingAndOverflow_F02B_F02N1_M05(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	h := measure.Fraction{Num: 1, Den: 2}
	ang := note.FermataAngled

	// F-02B: fitting rest fermata [0, 1/2) survives SetTimeSignature(3/4).
	rFit := note.NewRest("e_10", h)
	rFit.Fermata = &ang
	sFit := newRestFermataScore(t, 4, []note.Event{rFit, note.NewRest("e_11", h)})
	sFit, _, _, _, _, err := sFit.Apply(SetTimeSignatureCommand{Beats: 3, BeatType: 4})
	if err != nil {
		t.Fatalf("F-02B SetTimeSignature(3/4) failed: %v", err)
	}
	assertRestFermataPresent(t, sFit, "e_10", note.FermataAngled, "after SetTimeSignature(3/4)")

	// F-02N1 / M-05: trailing rest fermata [3/4, 1/1) is unpinned cleanly on SetTimeSignature(2/4).
	nm := note.FermataNormal
	rTrail := note.NewRest("e_21", q)
	rTrail.Fermata = &nm
	sShrink := newRestFermataScore(t, 4, []note.Event{note.NewRest("e_20", measure.Fraction{Num: 3, Den: 4}), rTrail})
	sShrinkTS, _, _, _, _, err := sShrink.Apply(SetTimeSignatureCommand{Beats: 2, BeatType: 4})
	if err != nil {
		t.Fatalf("F-02N1/M-05 SetTimeSignature(2/4) must not overflow on trailing rest fermata: %v", err)
	}
	if err := sShrinkTS.Validate(); err != nil {
		t.Fatalf("F-02N1/M-05 score invalid after shrink: %v", err)
	}
	for _, ev := range sShrinkTS.Parts[0].Staves[0].Measures[0].Voices[0].Events {
		if ev.EventID == "e_21" {
			t.Fatalf("F-02N1 expected out-of-range trailing rest fermata e_21 to be unpinned")
		}
	}

	// Also verify SetPickupDuration(1/2) unpins trailing rest fermata cleanly.
	sShrinkPU, _, _, _, _, err := sShrink.Apply(SetPickupDurationCommand{CapacityOverride: &h})
	if err != nil {
		t.Fatalf("F-02N1/M-05 SetPickupDuration(1/2) must not overflow on trailing rest fermata: %v", err)
	}
	if err := sShrinkPU.Validate(); err != nil {
		t.Fatalf("F-02N1/M-05 score invalid after pickup shrink: %v", err)
	}
}

func TestRestFermataOverlappingPutResolvesCleanly_F02N2(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	nm := note.FermataNormal
	r1 := note.NewRest("r_1", q)
	r1.Fermata = &nm
	s := newRestFermataScore(t, 4, []note.Event{r1, note.NewRest("r_2", measure.Fraction{Num: 3, Den: 4})})

	e4 := pitch(note.StepE, 0, 4)
	next, _, _, _, _, err := s.Apply(PutEventCommand{
		MeasureID: "m_1", VoiceID: "v_1", Offset: measure.Fraction{Num: 0, Den: 1}, Kind: note.KindNote, Duration: q, Pitch: &e4,
	})
	if err != nil {
		t.Fatalf("F-02N2 overlapping PutEvent failed: %v", err)
	}
	if err := next.Validate(); err != nil {
		t.Fatalf("F-02N2 score invalid: %v", err)
	}
	first := next.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !first.IsNote() || first.Pitch == nil || *first.Pitch != e4 {
		t.Fatalf("F-02N2 expected note E4 to replace rest fermata, got %+v", first)
	}
}

func TestPreserveExpressionsAcrossNonExpressionEdits_F02C(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	h := measure.Fraction{Num: 1, Den: 2}
	nm := note.FermataNormal
	ev := note.NewNote("e_1", q, pitch(note.StepC, 0, 4))
	ev.Articulations = []note.ArticulationKind{note.ArticStaccato}
	ev.Fermata = &nm
	ev.Ornaments = []note.OrnamentKind{note.OrnamentTrill}

	s := newRestFermataScore(t, 4, []note.Event{ev, note.NewRest("r_2", measure.Fraction{Num: 3, Den: 4})})

	var err error
	s, _, _, _, _, err = s.Apply(SetEventPitchCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: pitch(note.StepD, 0, 4),
	})
	if err != nil {
		t.Fatalf("SetEventPitch failed: %v", err)
	}
	s, _, _, _, _, err = s.Apply(AddChordToneCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: pitch(note.StepF, 1, 4),
	})
	if err != nil {
		t.Fatalf("AddChordTone failed: %v", err)
	}
	s, _, _, _, _, err = s.Apply(SetEventDurationCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Duration: h,
	})
	if err != nil {
		t.Fatalf("SetEventDuration failed: %v", err)
	}
	s, _, _, _, _, err = s.Apply(SetEventLyricsCommand{
		EventID: "e_1", Lyrics: []note.Lyric{{Verse: 1, Text: "La", Syllabic: note.SyllabicSingle}},
	})
	if err != nil {
		t.Fatalf("SetEventLyrics failed: %v", err)
	}

	got := s.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !got.EqualExpressions(ev) {
		t.Fatalf("F-02C expected expressions preserved across edits: want %+v, got %+v", ev, got)
	}
}

func TestMeasureEqualDetectsExpressionDelta_M07(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	a := newRestFermataScore(t, 4, []note.Event{note.NewNote("e_1", q, pitch(note.StepC, 0, 4)), note.NewRest("r_2", measure.Fraction{Num: 3, Den: 4})})
	b := a.Clone()
	b.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Articulations = []note.ArticulationKind{note.ArticStaccato}

	ma := a.Parts[0].Staves[0].Measures[0]
	mb := b.Parts[0].Staves[0].Measures[0]
	if measureEqual(ma, mb) {
		t.Fatalf("M-07 measureEqual returned true for measures differing only in expressions")
	}
	patch := buildDiffPatch(a, b)
	if len(patch.Touched) != 1 {
		t.Fatalf("M-07 buildDiffPatch expected 1 touched measure for expression-only delta, got %d", len(patch.Touched))
	}
}
