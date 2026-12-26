package score

import (
	"bytes"
	"encoding/json"
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func pitch(step note.PitchStep, alter, oct int) note.Pitch {
	return note.Pitch{Step: step, Alter: alter, Octave: oct}
}

func newTwoBarChordScore(t *testing.T, e1, e2 note.Event, spans []Span) *Score {
	t.Helper()
	s := &Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      Metadata{Title: "Chord Span Test"},
		MeasureMap: []MeasureMeta{
			{
				MeasureID:     "m_1",
				Index:         0,
				TimeSignature: &measure.TimeSignature{Beats: 1, BeatType: 4},
				KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
				Tempo:         &Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: 100},
			},
			{MeasureID: "m_2", Index: 1},
		},
		Parts: []Part{{
			PartID: "p_1", Name: "Piano", ShortName: "Pno", Role: RoleMelody,
			Staves: []Staff{{
				StaffID: "s_1", Clef: "treble",
				Measures: []Measure{
					{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: []note.Event{e1}}}},
					{MeasureID: "m_2", Voices: []note.Voice{{VoiceID: "v_2", Events: []note.Event{e2}}}},
				},
			}},
		}},
		Spans: spans,
	}
	return s
}

func TestSpanChordCloneEqualAndLegacyJSON_F01B(t *testing.T) {
	c4 := pitch(note.StepC, 0, 4)
	e4 := pitch(note.StepE, 0, 4)
	sp := Span{
		SpanID: "t_10", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0,
		StartEventID: "e_1", EndEventID: "e_2", TiePitch: &c4,
	}
	cloned := sp.Clone()
	if !sp.Equal(cloned) {
		t.Fatalf("expected clone to equal original")
	}
	*cloned.TiePitch = e4
	if *sp.TiePitch != c4 {
		t.Fatalf("Span.Clone aliased TiePitch pointer")
	}
	if sp.Equal(cloned) {
		t.Fatalf("Span.Equal missed TiePitch difference")
	}

	// Legacy tie omits "tiePitch".
	legacy := Span{
		SpanID: "t_11", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0,
		StartEventID: "e_1", EndEventID: "e_2",
	}
	raw, err := json.Marshal(legacy)
	if err != nil {
		t.Fatalf("Marshal legacy span failed: %v", err)
	}
	if bytes.Contains(raw, []byte(`"tiePitch"`)) {
		t.Fatalf("legacy span JSON must omit tiePitch, got %s", raw)
	}
	// Tie with TiePitch emits it.
	raw2, err := json.Marshal(sp)
	if err != nil {
		t.Fatalf("Marshal tie span failed: %v", err)
	}
	if !bytes.Contains(raw2, []byte(`"tiePitch"`)) {
		t.Fatalf("partial tie JSON must include tiePitch, got %s", raw2)
	}
}

func TestPartialChordTiesAndLyrics_F04A_F04B_F04C(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4, e4, g4, b4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4), pitch(note.StepG, 0, 4), pitch(note.StepB, 0, 4)
	a4, c5 := pitch(note.StepA, 0, 4), pitch(note.StepC, 0, 5)

	// F-04A & F-04B: 2 of 4 chord tones tied WITH lyric allowed.
	ev1, err := note.NewChord("e_1", q, []note.Pitch{c4, e4, g4, b4})
	if err != nil {
		t.Fatal(err)
	}
	ev2, err := note.NewChord("e_2", q, []note.Pitch{c4, e4, a4, c5})
	if err != nil {
		t.Fatal(err)
	}
	ev2, err = ev2.WithLyrics([]note.Lyric{{Verse: 1, Text: "sing", Syllabic: note.SyllabicSingle}})
	if err != nil {
		t.Fatal(err)
	}
	tieC, tieE := c4, e4
	s := newTwoBarChordScore(t, ev1, ev2, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieC},
		{SpanID: "t_2", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieE},
		{SpanID: "sl_3", Kind: SpanSlur, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
	})
	if err := s.Validate(); err != nil {
		t.Fatalf("F-04A/B/C expected valid partial chord ties + lyric + slur, got %v", err)
	}
	incoming := s.TiedIncomingMIDIs()
	if !incoming["e_2"][60] || !incoming["e_2"][64] || len(incoming["e_2"]) != 2 {
		t.Fatalf("unexpected TiedIncomingMIDIs: %+v", incoming)
	}
	if s.TiedContinuationIDs()["e_2"] {
		t.Fatalf("partially tied chord e_2 must not be in TiedContinuationIDs")
	}

	// F-04C: legacy TiePitch == nil on Note <-> Chord.
	nE := note.NewNote("e_1", q, e4)
	chCEG, _ := note.NewChord("e_2", q, []note.Pitch{c4, e4, g4})
	sNC := newTwoBarChordScore(t, nE, chCEG, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
	})
	if err := sNC.Validate(); err != nil {
		t.Fatalf("Note->Chord legacy tie failed: %v", err)
	}
	if !sNC.TiedIncomingMIDIs()["e_2"][64] {
		t.Fatalf("expected Note->Chord legacy tie to resolve MIDI 64")
	}

	chCEG1, _ := note.NewChord("e_1", q, []note.Pitch{c4, e4, g4})
	nG := note.NewNote("e_2", q, g4)
	sCN := newTwoBarChordScore(t, chCEG1, nG, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
	})
	if err := sCN.Validate(); err != nil {
		t.Fatalf("Chord->Note legacy tie failed: %v", err)
	}
	if !sCN.TiedIncomingMIDIs()["e_2"][67] || !sCN.TiedContinuationIDs()["e_2"] {
		t.Fatalf("expected Chord->Note legacy tie to resolve MIDI 67 and fully tie e_2")
	}
}

func TestPartialChordTieNegativesAndTwoPassUndo_F04N1_F04N4(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4, e4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4)

	// F-04N1: TiePitch on non-tie span rejected (kills M-08).
	for _, sp := range []Span{
		{SpanID: "sl_1", Kind: SpanSlur, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &c4},
		{SpanID: "dyn_1", Kind: SpanDynamic, StaffID: "s_1", StartEventID: "e_1", Level: DynF, TiePitch: &c4},
		{SpanID: "hp_1", Kind: SpanHairpin, StaffID: "s_1", StartEventID: "e_1", EndEventID: "e_2", Direction: HairpinCresc, TiePitch: &c4},
	} {
		assertDomainErrCode(t, sp.Validate(), ErrInvalidSpan)
	}

	// F-04N2: ambiguous Chord -> Chord tie with TiePitch == nil rejected.
	ev1, _ := note.NewChord("e_1", q, []note.Pitch{c4, e4})
	ev2, _ := note.NewChord("e_2", q, []note.Pitch{c4, e4})
	sAmb := newTwoBarChordScore(t, ev1, ev2, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
	})
	assertDomainErrCode(t, sAmb.Validate(), ErrInvalidSpan)

	// F-04N3: same-MIDI branching tie rejected (kills M-09).
	tieC1, tieC2 := c4, c4
	sDup := newTwoBarChordScore(t, ev1, ev2, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieC1},
		{SpanID: "t_2", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieC2},
	})
	assertDomainErrCode(t, sDup.Validate(), ErrInvalidSpan)

	// F-04N4: fully-tied chord WITH lyric rejected by Validate, and stripped cleanly by reconcileSpans with 1-step Undo (kills M-10).
	ev2Lyric, _ := ev2.WithLyrics([]note.Lyric{{Verse: 1, Text: "hold", Syllabic: note.SyllabicSingle}})
	tieE := e4
	sFull := newTwoBarChordScore(t, ev1, ev2Lyric, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieC1},
		{SpanID: "t_2", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieE},
	})
	assertDomainErrCode(t, sFull.Validate(), ErrInvalidSpan)

	// Start with only C4 tied and lyric present (valid).
	// Two-pass reconcileSpans must strip lyrics regardless of span order, without mutating pre-command Score,
	// and mergeStrippedMeasuresIntoPatch must record m_2 so 1-step Undo restores lyrics byte-identically.
	for _, spansOrder := range [][]Span{
		{
			{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieC1},
			{SpanID: "t_2", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieE},
		},
		{
			{SpanID: "t_2", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieE},
			{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieC1},
		},
	} {
		before := newTwoBarChordScore(t, ev1, ev2Lyric, spansOrder)
		origJSON, _ := EncodeJSON(before)
		next := cloneScoreShallow(before)
		stripped := next.reconcileSpans()
		if len(stripped) != 1 || stripped[0].measureIdx != 1 {
			t.Fatalf("expected reconcileSpans to report stripped measure 1, got %+v", stripped)
		}
		if len(next.Parts[0].Staves[0].Measures[1].Voices[0].Events[0].Lyrics) != 0 {
			t.Fatalf("expected reconcileSpans to strip lyrics on fully-tied chord")
		}
		if len(before.Parts[0].Staves[0].Measures[1].Voices[0].Events[0].Lyrics) != 1 {
			t.Fatalf("reconcileSpans mutated pre-command score lyrics")
		}
		if err := next.Validate(); err != nil {
			t.Fatalf("expected reconciled score valid, got %v", err)
		}
		patch := Patch{BeforeNextID: before.NextID, AfterNextID: next.NextID}
		affected := mergeStrippedMeasuresIntoPatch(before, next, &patch, nil, stripped)
		if len(affected) != 1 || affected[0] != "m_2" {
			t.Fatalf("expected m_2 in affected, got %v", affected)
		}
		undone := patch.ApplyReverse(next)
		undoneJSON, _ := EncodeJSON(undone)
		if !bytes.Equal(origJSON, undoneJSON) {
			t.Fatalf("Undo did not restore stripped lyrics byte-identically:\norig: %s\nundo: %s", origJSON, undoneJSON)
		}
	}

	// Direct AddSpanCommand completing full tie on chord with lyrics fails ErrInvalidSpan.
	sPartial := newTwoBarChordScore(t, ev1, ev2Lyric, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieC1},
	})
	if err := sPartial.Validate(); err != nil {
		t.Fatalf("expected sPartial valid, got %v", err)
	}
	_, _, _, _, _, err := sPartial.Apply(AddSpanCommand{
		Span: Span{Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieE},
	})
	assertDomainErrCode(t, err, ErrInvalidSpan)
}

func TestSpanVoiceSlotBounds_F03N4(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4 := pitch(note.StepC, 0, 4)
	s := &Score{
		SchemaVersion: "2.0",
		NextID:        100,
		MeasureMap: []MeasureMeta{
			{
				MeasureID: "m_1", Index: 0,
				TimeSignature: &measure.TimeSignature{Beats: 1, BeatType: 4},
				KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
				Tempo:         &Tempo{BeatUnit: q, BPM: 120},
			},
			{MeasureID: "m_2", Index: 1},
		},
		Parts: []Part{{
			PartID: "p_1", Name: "P", ShortName: "P", Role: RoleMelody,
			Staves: []Staff{{
				StaffID: "s_1", Clef: "treble",
				Measures: []Measure{
					{
						MeasureID: "m_1",
						Voices: []note.Voice{
							{VoiceID: "v_1", Events: []note.Event{note.NewRest("e_1", q)}},
							{VoiceID: "v_2", Events: []note.Event{note.NewRest("e_2", q)}},
							{VoiceID: "v_3", Events: []note.Event{note.NewNote("e_3", q, c4)}},
							{VoiceID: "v_4", Events: []note.Event{note.NewNote("e_4", q, c4)}},
						},
					},
					{
						MeasureID: "m_2",
						Voices: []note.Voice{
							{VoiceID: "v_5", Events: []note.Event{note.NewRest("e_5", q)}},
							{VoiceID: "v_6", Events: []note.Event{note.NewRest("e_6", q)}},
							{VoiceID: "v_7", Events: []note.Event{note.NewNote("e_7", q, c4)}},
							{VoiceID: "v_8", Events: []note.Event{note.NewNote("e_8", q, c4)}},
						},
					},
				},
			}},
		}},
		Spans: []Span{
			{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 2, StartEventID: "e_3", EndEventID: "e_7"},
			{SpanID: "sl_2", Kind: SpanSlur, StaffID: "s_1", VoiceSlot: 3, StartEventID: "e_4", EndEventID: "e_8"},
		},
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("F-03N4 expected 4-voice score with spans on slots 2 & 3 valid, got %v", err)
	}
	badSpan := Span{SpanID: "t_3", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 4, StartEventID: "e_3", EndEventID: "e_7"}
	assertDomainErrCode(t, badSpan.Validate(), ErrInvalidSpan)
}

func assertDomainErrCode(t *testing.T, err error, code DomainErrorCode) {
	t.Helper()
	var de *DomainError
	if !errors.As(err, &de) || de.Code != code {
		t.Fatalf("expected DomainError %s, got %v", code, err)
	}
}
