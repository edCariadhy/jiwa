package playback

import (
	"math"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func approxEq(a, b, eps float64) bool {
	return math.Abs(a-b) <= eps
}

func makeSinglePartScore(t *testing.T, key note.KeySignature, bpm int, events []note.Event) *score.Score {
	t.Helper()
	ts := measure.TimeSignature{Beats: 4, BeatType: 4}
	tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: bpm}
	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      score.Metadata{Title: "Test"},
		MeasureMap: []score.MeasureMeta{
			{MeasureID: "m_1", TimeSignature: &ts, KeySignature: &key, Tempo: &tp},
		},
		Parts: []score.Part{
			{
				PartID: "p_1", Name: "Soprano", ShortName: "S", Role: score.RoleSoprano,
				Staves: []score.Staff{
					{
						StaffID: "st_1", Clef: string(score.ClefTreble),
						Measures: []score.Measure{
							{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: events}}},
						},
					},
				},
			},
		},
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("score validate: %v", err)
	}
	return s
}

func TestFermataHoldShapesAndNoWrittenBeatDrift(t *testing.T) {
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	cases := []struct {
		name    string
		kind    note.FermataKind
		wantSec float64
	}{
		{"normal", note.FermataNormal, 2.25},  // 3 beats * 0.5 + 1 beat * 0.5 * 1.5
		{"angled", note.FermataAngled, 2.125}, // 3 beats * 0.5 + 1 beat * 0.5 * 1.25
		{"square", note.FermataSquare, 2.5},   // 3 beats * 0.5 + 1 beat * 0.5 * 2.0
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := tc.kind
			ev1 := note.NewNote("e_1", measure.MustFraction(1, 4), c4)
			ev1.Fermata = &f
			evs := []note.Event{
				ev1,
				note.NewNote("e_2", measure.MustFraction(3, 4), c4),
			}
			s := makeSinglePartScore(t, note.KeySignature{Fifths: 0, Mode: "major"}, 120, evs)
			plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
			if err != nil {
				t.Fatalf("Compile: %v", err)
			}
			if !plan.TotalDurationBeat.Equal(measure.MustFraction(1, 1)) {
				t.Fatalf("written TotalDurationBeat drifted: %s", plan.TotalDurationBeat)
			}
			if !approxEq(plan.TotalDurationSec, tc.wantSec, 1e-6) {
				t.Fatalf("TotalDurationSec=%.6f, want %.6f", plan.TotalDurationSec, tc.wantSec)
			}
			if !approxEq(plan.MeasureSpans[0].DurationSec, tc.wantSec, 1e-6) {
				t.Fatalf("MeasureSpan.DurationSec=%.6f, want %.6f", plan.MeasureSpans[0].DurationSec, tc.wantSec)
			}
			if !approxEq(plan.Events[0].DurationSec, 0.5*(tc.wantSec-1.5)/0.5, 1e-6) {
				t.Fatalf("event[0] DurationSec=%.6f unexpected", plan.Events[0].DurationSec)
			}
			if !approxEq(plan.Events[1].StartSec, plan.Events[0].StartSec+plan.Events[0].DurationSec, 1e-6) {
				t.Fatalf("event[1] StartSec misaligned: %.6f", plan.Events[1].StartSec)
			}
		})
	}
}

func TestFermataSimultaneousMaxNotCompoundedAndRestAlignment(t *testing.T) {
	ts := measure.TimeSignature{Beats: 4, BeatType: 4}
	ks := note.KeySignature{Fifths: 0, Mode: "major"}
	tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120}
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	g4 := note.Pitch{Step: note.StepG, Octave: 4}
	normal := note.FermataNormal
	square := note.FermataSquare

	e1 := note.NewNote("e_1", measure.MustFraction(1, 2), g4)
	e1.Fermata = &normal
	e2 := note.NewNote("e_2", measure.MustFraction(1, 2), g4)

	r1 := note.NewRest("e_3", measure.MustFraction(1, 2))
	r1.Fermata = &square
	a2 := note.NewNote("e_4", measure.MustFraction(1, 2), c4)

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      score.Metadata{Title: "Sync"},
		MeasureMap: []score.MeasureMeta{
			{MeasureID: "m_1", TimeSignature: &ts, KeySignature: &ks, Tempo: &tp},
		},
		Parts: []score.Part{
			{
				PartID: "p_1", Name: "S", ShortName: "S", Role: score.RoleSoprano,
				Staves: []score.Staff{{StaffID: "st_1", Clef: "treble", Measures: []score.Measure{{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: []note.Event{e1, e2}}}}}}},
			},
			{
				PartID: "p_2", Name: "A", ShortName: "A", Role: score.RoleAlto,
				Staves: []score.Staff{{StaffID: "st_2", Clef: "treble", Measures: []score.Measure{{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_2", Events: []note.Event{r1, a2}}}}}}},
			},
		},
	}
	plan, err := Compile(s, 1)
	if err != nil {
		t.Fatalf("Compile: %v", err)
	}
	// First half note stretched by max(3/2, 2/1) = 2.0 => 2.0s; second half note nominal 1.0s => total 3.0s.
	if !approxEq(plan.TotalDurationSec, 3.0, 1e-6) {
		t.Fatalf("TotalDurationSec=%.6f, want 3.0 (max factor 2/1, not compounded)", plan.TotalDurationSec)
	}
	var s2Start, a2Start float64
	for _, ev := range plan.Events {
		if ev.EventID == "e_2" {
			s2Start = ev.StartSec
		}
		if ev.EventID == "e_4" {
			a2Start = ev.StartSec
		}
	}
	if !approxEq(s2Start, 2.0, 1e-6) || !approxEq(a2Start, 2.0, 1e-6) {
		t.Fatalf("post-fermata alignment drifted: s2=%.6f a2=%.6f (want 2.0)", s2Start, a2Start)
	}
}

func TestFermataTiedContinuationStretchesOnlySecondBar(t *testing.T) {
	ts := measure.TimeSignature{Beats: 4, BeatType: 4}
	ks := note.KeySignature{Fifths: 0, Mode: "major"}
	tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120}
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	normal := note.FermataNormal

	ev1 := note.NewNote("e_1", measure.MustFraction(1, 1), c4)
	ev2 := note.NewNote("e_2", measure.MustFraction(1, 1), c4)
	ev2.Fermata = &normal

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      score.Metadata{Title: "TieFermata"},
		MeasureMap: []score.MeasureMeta{
			{Index: 0, MeasureID: "m_1", TimeSignature: &ts, KeySignature: &ks, Tempo: &tp},
			{Index: 1, MeasureID: "m_2"},
		},
		Parts: []score.Part{
			{
				PartID: "p_1", Name: "S", ShortName: "S", Role: score.RoleSoprano,
				Staves: []score.Staff{{StaffID: "st_1", Clef: "treble", Measures: []score.Measure{
					{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: []note.Event{ev1}}}},
					{MeasureID: "m_2", Voices: []note.Voice{{VoiceID: "v_2", Events: []note.Event{ev2}}}},
				}}},
			},
		},
		Spans: []score.Span{
			{SpanID: "t_1", Kind: score.SpanTie, StaffID: "st_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
		},
	}
	plan, err := Compile(s, 1)
	if err != nil {
		t.Fatalf("Compile: %v", err)
	}
	// m1 = 2.0s nominal, m2 = 2.0s * 1.5 = 3.0s => total 5.0s
	if !approxEq(plan.TotalDurationSec, 5.0, 1e-6) {
		t.Fatalf("TotalDurationSec=%.6f, want 5.0", plan.TotalDurationSec)
	}
	if !approxEq(plan.MeasureSpans[0].DurationSec, 2.0, 1e-6) || !approxEq(plan.MeasureSpans[1].DurationSec, 3.0, 1e-6) {
		t.Fatalf("measure spans=%v,%v want 2.0,3.0", plan.MeasureSpans[0].DurationSec, plan.MeasureSpans[1].DurationSec)
	}
	if len(plan.Events) != 1 || !approxEq(plan.Events[0].DurationSec, 5.0, 1e-6) {
		t.Fatalf("tied event DurationSec unexpected: %+v", plan.Events)
	}
}

func TestArticulationProfilesAndTiedChainHeadTail(t *testing.T) {
	ts := measure.TimeSignature{Beats: 4, BeatType: 4}
	ks := note.KeySignature{Fifths: 0, Mode: "major"}
	tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120}
	c4 := note.Pitch{Step: note.StepC, Octave: 4}

	// Head has accent (+18), tail has staccato (gate 1/2).
	eHead := note.NewNote("e_1", measure.MustFraction(1, 2), c4)
	eHead.Articulations = []note.ArticulationKind{note.ArticAccent}
	eTail := note.NewNote("e_2", measure.MustFraction(1, 2), c4)
	eTail.Articulations = []note.ArticulationKind{note.ArticStaccato}

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      score.Metadata{Title: "ArticTie"},
		MeasureMap: []score.MeasureMeta{
			{MeasureID: "m_1", TimeSignature: &ts, KeySignature: &ks, Tempo: &tp},
		},
		Parts: []score.Part{{
			PartID: "p_1", Name: "S", ShortName: "S", Role: score.RoleSoprano,
			Staves: []score.Staff{{StaffID: "st_1", Clef: "treble", Measures: []score.Measure{
				{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: []note.Event{eHead, eTail}}}},
			}}},
		}},
		Spans: []score.Span{
			{SpanID: "t_1", Kind: score.SpanTie, StaffID: "st_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
		},
	}
	plan, err := Compile(s, 1)
	if err != nil {
		t.Fatalf("Compile: %v", err)
	}
	ev := plan.Events[0]
	if ev.Velocity != 86+18 {
		t.Fatalf("velocity=%d, want %d", ev.Velocity, 86+18)
	}
	if !ev.DurationBeat.Equal(measure.MustFraction(1, 2)) {
		t.Fatalf("sounding DurationBeat=%s, want 1/2 (staccato on tail)", ev.DurationBeat)
	}
	if !approxEq(ev.DurationSec, 1.0, 1e-6) {
		t.Fatalf("sounding DurationSec=%.6f, want 1.0", ev.DurationSec)
	}
	// PlayheadSpan remains full written durations (1:1 per AST event).
	if len(plan.PlayheadSpans) != 2 {
		t.Fatalf("PlayheadSpans len=%d, want 2", len(plan.PlayheadSpans))
	}
	if !plan.PlayheadSpans[0].DurationBeat.Equal(measure.MustFraction(1, 2)) || !plan.PlayheadSpans[1].DurationBeat.Equal(measure.MustFraction(1, 2)) {
		t.Fatalf("PlayheadSpans written beats mutated: %+v", plan.PlayheadSpans)
	}

	// Test staccato + tenuto (3/4 gate, +6 vel) and marcato (3/4 gate, +26 vel) + clamp [1..127]
	mEv := note.NewNote("e_3", measure.MustFraction(1, 2), c4)
	mEv.Articulations = []note.ArticulationKind{note.ArticMarcato}
	stEv := note.NewNote("e_4", measure.MustFraction(1, 2), c4)
	stEv.Articulations = []note.ArticulationKind{note.ArticStaccato, note.ArticTenuto}
	s2 := makeSinglePartScore(t, ks, 120, []note.Event{mEv, stEv})
	plan2, err := Compile(s2, 1)
	if err != nil {
		t.Fatalf("Compile s2: %v", err)
	}
	if plan2.Events[0].Velocity != 86+26 || !plan2.Events[0].DurationBeat.Equal(measure.MustFraction(3, 8)) {
		t.Fatalf("marcato unexpected: vel=%d dur=%s", plan2.Events[0].Velocity, plan2.Events[0].DurationBeat)
	}
	if plan2.Events[1].Velocity != 86+6 || !plan2.Events[1].DurationBeat.Equal(measure.MustFraction(3, 8)) {
		t.Fatalf("staccato+tenuto unexpected: vel=%d dur=%s", plan2.Events[1].Velocity, plan2.Events[1].DurationBeat)
	}
}

func TestOrnamentsDiatonicAndPriorityAndShortMordentAndChordTopOnly(t *testing.T) {
	// G major B4 trill -> [B4, C5]
	b4 := note.Pitch{Step: note.StepB, Octave: 4}
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	trillEv := note.NewNote("e_1", measure.MustFraction(1, 1), b4)
	trillEv.Ornaments = []note.OrnamentKind{note.OrnamentTrill, note.OrnamentTurn, note.OrnamentMordent} // priority: trill
	sG := makeSinglePartScore(t, note.KeySignature{Fifths: 1, Mode: "major"}, 120, []note.Event{trillEv})
	planG, err := Compile(sG, 1)
	if err != nil {
		t.Fatalf("Compile trill: %v", err)
	}
	if len(planG.Events) != 32 {
		t.Fatalf("expected 32 capped trill slices, got %d", len(planG.Events))
	}
	if planG.Events[0].MIDIPitch != b4.MIDI() || planG.Events[1].MIDIPitch != c5.MIDI() {
		t.Fatalf("G-major B4 trill pitches=%d,%d want %d,%d", planG.Events[0].MIDIPitch, planG.Events[1].MIDIPitch, b4.MIDI(), c5.MIDI())
	}
	if len(planG.PlayheadSpans) != 1 {
		t.Fatalf("expected strictly 1 PlayheadSpan for ornamented event, got %d", len(planG.PlayheadSpans))
	}

	// D major E4 turn -> [F#4, E4, D4, E4]
	e4 := note.Pitch{Step: note.StepE, Octave: 4}
	fs4 := note.Pitch{Step: note.StepF, Alter: 1, Octave: 4}
	d4 := note.Pitch{Step: note.StepD, Octave: 4}
	turnEv := note.NewNote("e_2", measure.MustFraction(1, 1), e4)
	turnEv.Ornaments = []note.OrnamentKind{note.OrnamentTurn}
	sD := makeSinglePartScore(t, note.KeySignature{Fifths: 2, Mode: "major"}, 120, []note.Event{turnEv})
	planD, err := Compile(sD, 1)
	if err != nil {
		t.Fatalf("Compile turn: %v", err)
	}
	wantTurn := []int{fs4.MIDI(), e4.MIDI(), d4.MIDI(), e4.MIDI()}
	if len(planD.Events) != 4 {
		t.Fatalf("expected 4 turn slices, got %d", len(planD.Events))
	}
	for i, w := range wantTurn {
		if planD.Events[i].MIDIPitch != w {
			t.Fatalf("turn[%d] MIDI=%d, want %d", i, planD.Events[i].MIDIPitch, w)
		}
	}

	// F major F4 mordent -> [F4, E4, F4]; short 1/8 note falls back to equal thirds.
	f4 := note.Pitch{Step: note.StepF, Octave: 4}
	mordShort := note.NewNote("e_3", measure.MustFraction(1, 8), f4)
	mordShort.Ornaments = []note.OrnamentKind{note.OrnamentMordent}
	padRest := note.NewRest("e_4", measure.MustFraction(7, 8))
	sF := makeSinglePartScore(t, note.KeySignature{Fifths: -1, Mode: "major"}, 120, []note.Event{mordShort, padRest})
	planF, err := Compile(sF, 1)
	if err != nil {
		t.Fatalf("Compile mordent: %v", err)
	}
	if len(planF.Events) != 3 {
		t.Fatalf("expected 3 mordent slices, got %d", len(planF.Events))
	}
	wantThird := measure.MustFraction(1, 24)
	for i, ev := range planF.Events {
		if !ev.DurationBeat.Equal(wantThird) {
			t.Fatalf("short mordent slice[%d] dur=%s, want %s", i, ev.DurationBeat, wantThird)
		}
	}
	if planF.Events[0].MIDIPitch != f4.MIDI() || planF.Events[1].MIDIPitch != e4.MIDI() || planF.Events[2].MIDIPitch != f4.MIDI() {
		t.Fatalf("F-major mordent pitches unexpected: %d,%d,%d", planF.Events[0].MIDIPitch, planF.Events[1].MIDIPitch, planF.Events[2].MIDIPitch)
	}

	// Chord: only top pitch receives ornament; lower tones sustain.
	chordEv, err := note.NewChord("e_5", measure.MustFraction(1, 1), []note.Pitch{d4, fs4, b4})
	if err != nil {
		t.Fatalf("NewChord: %v", err)
	}
	chordEv.Ornaments = []note.OrnamentKind{note.OrnamentTurn}
	sCh := makeSinglePartScore(t, note.KeySignature{Fifths: 2, Mode: "major"}, 120, []note.Event{chordEv})
	planCh, err := Compile(sCh, 1)
	if err != nil {
		t.Fatalf("Compile chord turn: %v", err)
	}
	// 2 lower sustained tones + 4 turn slices on top pitch = 6 TimedEvents, 1 PlayheadSpan.
	if len(planCh.Events) != 6 {
		t.Fatalf("expected 6 events (2 sustained + 4 turn slices), got %d", len(planCh.Events))
	}
	if len(planCh.PlayheadSpans) != 1 {
		t.Fatalf("expected 1 PlayheadSpan for ornamented chord, got %d", len(planCh.PlayheadSpans))
	}
}
