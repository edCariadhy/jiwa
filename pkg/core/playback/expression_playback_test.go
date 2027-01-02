package playback

import (
	"encoding/json"
	"math"
	"strings"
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

func makeQuarterBarScore(t *testing.T, role score.PartRole, barCount int, spans []score.Span) (*score.Score, [][]score.NodeID) {
	t.Helper()
	ts := measure.TimeSignature{Beats: 4, BeatType: 4}
	ks := note.KeySignature{Fifths: 0, Mode: "major"}
	tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120}
	c4 := note.Pitch{Step: note.StepC, Octave: 4}

	meta := make([]score.MeasureMeta, barCount)
	measures := make([]score.Measure, barCount)
	ids := make([][]score.NodeID, barCount)
	next := 1
	for mIdx := 0; mIdx < barCount; mIdx++ {
		mID := score.NodeID("m_" + itoaSimple(mIdx+1))
		mm := score.MeasureMeta{Index: mIdx, MeasureID: mID}
		if mIdx == 0 {
			mm.TimeSignature = &ts
			mm.KeySignature = &ks
			mm.Tempo = &tp
		}
		meta[mIdx] = mm
		evs := make([]note.Event, 4)
		mEvIDs := make([]score.NodeID, 4)
		for b := 0; b < 4; b++ {
			id := "e_" + itoaSimple(next)
			next++
			evs[b] = note.NewNote(id, measure.MustFraction(1, 4), c4)
			mEvIDs[b] = score.NodeID(id)
		}
		ids[mIdx] = mEvIDs
		measures[mIdx] = score.Measure{
			MeasureID: mID,
			Voices:    []note.Voice{{VoiceID: "v_" + itoaSimple(mIdx+1), Events: evs}},
		}
	}
	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1000,
		Metadata:      score.Metadata{Title: "Expressive"},
		MeasureMap:    meta,
		Parts: []score.Part{{
			PartID: "p_1", Name: "Part 1", ShortName: "P1", Role: role,
			Staves: []score.Staff{{StaffID: "st_1", Clef: string(score.ClefTreble), Measures: measures}},
		}},
		Spans: spans,
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("score validate: %v", err)
	}
	return s, ids
}

func itoaSimple(n int) string {
	if n == 0 {
		return "0"
	}
	var buf [12]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	return string(buf[i:])
}

func eventsByID(plan Plan, id score.NodeID) []TimedEvent {
	var out []TimedEvent
	for _, ev := range plan.Events {
		if ev.EventID == string(id) {
			out = append(out, ev)
		}
	}
	return out
}

func firstEvent(t *testing.T, plan Plan, id score.NodeID) TimedEvent {
	t.Helper()
	evs := eventsByID(plan, id)
	if len(evs) == 0 {
		t.Fatalf("event %s not found in plan", id)
	}
	return evs[0]
}

// AC-1: ppp/fff velocities and widened [26, 124] fallback hairpin clamp bounds.
func TestAC1ExtremeDynamicsAndHairpinClampBounds(t *testing.T) {
	s, ids := makeQuarterBarScore(t, score.RoleViolin, 2, nil)
	e1, e2, e4 := ids[0][0], ids[0][1], ids[0][3]
	e6, e7, e8 := ids[1][1], ids[1][2], ids[1][3]
	s.Spans = []score.Span{
		{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e1, Level: score.DynPPP},
		{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e2, Level: score.DynPP},
		{SpanID: "hp_1", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: e2, EndEventID: e4, Direction: score.HairpinDim},
		{SpanID: "dyn_3", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e6, Level: score.DynFF},
		{SpanID: "hp_2", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: e6, EndEventID: e7, Direction: score.HairpinCresc},
		{SpanID: "dyn_4", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e8, Level: score.DynFFF},
	}
	plan, err := Compile(s, 1)
	if err != nil {
		t.Fatalf("Compile: %v", err)
	}
	if got := firstEvent(t, plan, e1).Velocity; got != 26 {
		t.Fatalf("e1 ppp vel=%d, want 26", got)
	}
	if got := firstEvent(t, plan, e2).Velocity; got != 38 {
		t.Fatalf("e2 pp vel=%d, want 38", got)
	}
	if got := firstEvent(t, plan, e4).EndVelocity; got < 26 || got >= 38 {
		t.Fatalf("AC1-B1: dim from pp ended at %d, want in [26, 37]", got)
	}
	if got := firstEvent(t, plan, e6).Velocity; got != 116 {
		t.Fatalf("e6 ff vel=%d, want 116", got)
	}
	if got := firstEvent(t, plan, e7).EndVelocity; got <= 116 || got > 124 {
		t.Fatalf("AC1-B2: cresc from ff ended at %d, want in [117, 124]", got)
	}
	if got := firstEvent(t, plan, e8).Velocity; got != 124 {
		t.Fatalf("e8 fff vel=%d, want 124", got)
	}

	// AC1-B3 / AC1-B4: fallback dim from ppp stays at 26; fallback cresc from fff stays at 124.
	sClamp, cIDs := makeQuarterBarScore(t, score.RoleViolin, 2, nil)
	sClamp.Spans = []score.Span{
		{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: cIDs[0][0], Level: score.DynPPP},
		{SpanID: "hp_1", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: cIDs[0][0], EndEventID: cIDs[0][2], Direction: score.HairpinDim},
		{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: cIDs[1][0], Level: score.DynFFF},
		{SpanID: "hp_2", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: cIDs[1][0], EndEventID: cIDs[1][2], Direction: score.HairpinCresc},
	}
	planClamp, err := Compile(sClamp, 1)
	if err != nil {
		t.Fatalf("Compile clamp: %v", err)
	}
	if got := firstEvent(t, planClamp, cIDs[0][2]).EndVelocity; got != 26 {
		t.Fatalf("AC1-B3: dim from ppp ended at %d, want 26", got)
	}
	if got := firstEvent(t, planClamp, cIDs[1][2]).EndVelocity; got != 124 {
		t.Fatalf("AC1-B4: cresc from fff ended at %d, want 124", got)
	}
}

// AC-2: sfz/sf/fz non-latching spikes and hairpin target isolation.
func TestAC2NonLatchingAccents(t *testing.T) {
	accents := []score.DynamicLevel{score.DynSFZ, score.DynSF, score.DynFZ}
	for _, acc := range accents {
		t.Run("from_p_"+string(acc), func(t *testing.T) {
			s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
			e1, e2, e3, e4 := ids[0][0], ids[0][1], ids[0][2], ids[0][3]
			s.Spans = []score.Span{
				{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e1, Level: score.DynP},
				{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e2, Level: acc},
			}
			plan, err := Compile(s, 1)
			if err != nil {
				t.Fatalf("Compile: %v", err)
			}
			ev2 := firstEvent(t, plan, e2)
			if ev2.Velocity != 114 || ev2.EndVelocity != 114 {
				t.Fatalf("%s from p: got vel=%d end=%d, want 114/114", acc, ev2.Velocity, ev2.EndVelocity)
			}
			if got := firstEvent(t, plan, e3).Velocity; got != 54 {
				t.Fatalf("e3 after %s vel=%d, want 54", acc, got)
			}
			if got := firstEvent(t, plan, e4).Velocity; got != 54 {
				t.Fatalf("e4 after %s vel=%d, want 54", acc, got)
			}
		})
	}

	// AC2-B1 (mf -> sfz -> mf), AC2-B2 (f -> sf -> f = 127), AC2-B3 (mf -> fz -> mf).
	cases := []struct {
		name      string
		base      score.DynamicLevel
		acc       score.DynamicLevel
		wantSpike int
		wantAfter int
	}{
		{"AC2-B1_mf_sfz", score.DynMF, score.DynSFZ, 114, 86},
		{"AC2-B2_f_sf", score.DynF, score.DynSF, 127, 102},
		{"AC2-B3_mf_fz", score.DynMF, score.DynFZ, 114, 86},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
			s.Spans = []score.Span{
				{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: tc.base},
				{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: tc.acc},
			}
			plan, err := Compile(s, 1)
			if err != nil {
				t.Fatalf("Compile: %v", err)
			}
			ev2 := firstEvent(t, plan, ids[0][1])
			if ev2.Velocity != tc.wantSpike || ev2.EndVelocity != tc.wantSpike {
				t.Fatalf("spike=%d/%d, want %d/%d", ev2.Velocity, ev2.EndVelocity, tc.wantSpike, tc.wantSpike)
			}
			if got := firstEvent(t, plan, ids[0][2]).Velocity; got != tc.wantAfter {
				t.Fatalf("after vel=%d, want %d", got, tc.wantAfter)
			}
		})
	}

	// AC2-B4: p < sfz ramps cleanly on middle note and spikes on arrival note.
	s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
	s.Spans = []score.Span{
		{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynP},
		{SpanID: "hp_1", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: ids[0][0], EndEventID: ids[0][1], Direction: score.HairpinCresc},
		{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][2], Level: score.DynSFZ},
	}
	plan, err := Compile(s, 1)
	if err != nil {
		t.Fatalf("Compile AC2-B4: %v", err)
	}
	if ev2 := firstEvent(t, plan, ids[0][1]); ev2.Velocity <= 54 || ev2.Velocity >= 114 {
		t.Fatalf("AC2-B4: e2 vel=%d, want strictly in (54, 114)", ev2.Velocity)
	}
	if ev3 := firstEvent(t, plan, ids[0][2]); ev3.Velocity != 114 || ev3.EndVelocity != 114 {
		t.Fatalf("AC2-B4: e3 vel=%d/%d, want 114/114", ev3.Velocity, ev3.EndVelocity)
	}
}

// AC-3: fp/sfp spike-then-settle, hairpin composition, same-beat ordering, humanize, and inside-hairpin tail.
func TestAC3SettleAccentsAndHairpins(t *testing.T) {
	for _, acc := range []score.DynamicLevel{score.DynFP, score.DynSFP} {
		t.Run("FX-AC3-FP_"+string(acc), func(t *testing.T) {
			s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
			e1, e2, e3, e4 := ids[0][0], ids[0][1], ids[0][2], ids[0][3]
			s.Spans = []score.Span{
				{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e1, Level: score.DynP},
				{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e2, Level: acc},
				{SpanID: "dyn_3", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: e4, Level: score.DynMF},
			}
			plan, err := Compile(s, 1)
			if err != nil {
				t.Fatalf("Compile: %v", err)
			}
			ev2 := firstEvent(t, plan, e2)
			if ev2.Velocity != 108 || ev2.EndVelocity != 54 {
				t.Fatalf("%s: got %d/%d, want 108/54", acc, ev2.Velocity, ev2.EndVelocity)
			}
			if got := firstEvent(t, plan, e3).Velocity; got != 54 {
				t.Fatalf("e3 settle vel=%d, want 54", got)
			}
			if got := firstEvent(t, plan, e4).Velocity; got != 86 {
				t.Fatalf("e4 mf vel=%d, want 86", got)
			}
		})
	}

	// FX-AC3-HAIRPIN-A: p < fp (wedge e1..e2 arriving at e3=fp).
	t.Run("FX-AC3-HAIRPIN-A_p_cresc_fp", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynP},
			{SpanID: "hp_1", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: ids[0][0], EndEventID: ids[0][1], Direction: score.HairpinCresc},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][2], Level: score.DynFP},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		ev2 := firstEvent(t, plan, ids[0][1])
		ev3 := firstEvent(t, plan, ids[0][2])
		if ev2.Velocity <= 54 {
			t.Fatalf("e2 vel=%d, want > 54 (not flattened by fp settle)", ev2.Velocity)
		}
		if ev3.Velocity <= ev2.Velocity || ev3.EndVelocity != 54 {
			t.Fatalf("e3 vel=%d/%d, want > %d and end=54", ev3.Velocity, ev3.EndVelocity, ev2.Velocity)
		}
	})

	// FX-AC3-HAIRPIN-B: fp < f (wedge e1..e2 arriving at e3=f).
	t.Run("FX-AC3-HAIRPIN-B_fp_cresc_f", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynFP},
			{SpanID: "hp_1", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: ids[0][0], EndEventID: ids[0][1], Direction: score.HairpinCresc},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][2], Level: score.DynF},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		ev1 := firstEvent(t, plan, ids[0][0])
		ev2 := firstEvent(t, plan, ids[0][1])
		ev3 := firstEvent(t, plan, ids[0][2])
		if ev1.Velocity != 108 {
			t.Fatalf("e1 fp vel=%d, want 108", ev1.Velocity)
		}
		if ev2.Velocity <= 54 || ev2.Velocity >= 102 {
			t.Fatalf("e2 vel=%d, want strictly in (54, 102)", ev2.Velocity)
		}
		if ev3.Velocity != 102 {
			t.Fatalf("e3 f vel=%d, want 102", ev3.Velocity)
		}
	})

	// FX-AC3-HAIRPIN-C: ff -> fp -> none.
	t.Run("FX-AC3-HAIRPIN-C_ff_fp", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynFF},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: score.DynFP},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		ev2 := firstEvent(t, plan, ids[0][1])
		if ev2.Velocity != 127 || ev2.EndVelocity != 54 {
			t.Fatalf("e2=%d/%d, want 127/54", ev2.Velocity, ev2.EndVelocity)
		}
		if got := firstEvent(t, plan, ids[0][2]).Velocity; got != 54 {
			t.Fatalf("e3=%d, want 54", got)
		}
	})

	// AC3-B1: same-beat mf + fp across two voices (fp ordered before mf to kill sort bugs).
	t.Run("AC3-B1_same_beat_mf_and_fp", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		eV2 := note.NewNote("e_20", measure.MustFraction(1, 1), c4)
		s.Parts[0].Staves[0].Measures[0].Voices = append(s.Parts[0].Staves[0].Measures[0].Voices, note.Voice{
			VoiceID: "v_2", Events: []note.Event{eV2},
		})
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: "e_20", Level: score.DynFP},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynMF},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		ev1 := firstEvent(t, plan, ids[0][0])
		if ev1.Velocity != 108 || ev1.EndVelocity != 54 {
			t.Fatalf("e1=%d/%d, want 108/54", ev1.Velocity, ev1.EndVelocity)
		}
		if got := firstEvent(t, plan, ids[0][1]).Velocity; got != 54 {
			t.Fatalf("e2=%d, want 54", got)
		}
	})

	// AC3-B2: fp with no preceding dynamic.
	t.Run("AC3-B2_fp_no_preceding_dyn", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynFP},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		ev1 := firstEvent(t, plan, ids[0][0])
		if ev1.Velocity != 108 || ev1.EndVelocity != 54 {
			t.Fatalf("e1=%d/%d, want 108/54", ev1.Velocity, ev1.EndVelocity)
		}
		if got := firstEvent(t, plan, ids[0][1]).Velocity; got != 54 {
			t.Fatalf("e2=%d, want 54", got)
		}
	})

	// AC3-B3: sfp with humanize applies velocity delta to EndVelocity.
	t.Run("AC3-B3_sfp_humanized_end_vel", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynSFP},
		}
		plan, err := Compile(s, 1, CompileOptions{Humanize: true})
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		_, hDelta := deterministicHumanize("p_1", "v_1", string(ids[0][0]), measure.MustFraction(0, 1))
		ev1 := firstEvent(t, plan, ids[0][0])
		wantEnd := clampVelocity(54 + hDelta)
		if ev1.EndVelocity != wantEnd {
			t.Fatalf("sfp humanized EndVelocity=%d, want %d (delta=%d)", ev1.EndVelocity, wantEnd, hDelta)
		}
	})

	// AC3-B4: fp inside a hairpin tracks hairpin end velocity instead of forcing 54.
	t.Run("AC3-B4_fp_inside_hairpin", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynP},
			{SpanID: "hp_1", Kind: score.SpanHairpin, StaffID: "st_1", StartEventID: ids[0][0], EndEventID: ids[0][2], Direction: score.HairpinCresc},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: score.DynFP},
			{SpanID: "dyn_3", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][3], Level: score.DynF},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		ev2 := firstEvent(t, plan, ids[0][1])
		if ev2.EndVelocity == 54 || ev2.EndVelocity <= 54 {
			t.Fatalf("AC3-B4: fp inside p<f hairpin EndVelocity=%d, want > 54 tracking hairpin", ev2.EndVelocity)
		}
	})
}

// AC-4: Chord, multi-voice, grace, ornament, tie continuation, rest, and repeat isolation.
func TestAC4AccentIsolationAcrossMusicalConstructs(t *testing.T) {
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	e4 := note.Pitch{Step: note.StepE, Octave: 4}
	g4 := note.Pitch{Step: note.StepG, Octave: 4}

	t.Run("AC4-V1_chord_sfz", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		chord, err := note.NewChord(string(ids[0][0]), measure.MustFraction(1, 4), []note.Pitch{c4, e4, g4})
		if err != nil {
			t.Fatalf("NewChord: %v", err)
		}
		s.Parts[0].Staves[0].Measures[0].Voices[0].Events[0] = chord
		// Place p on beat 1 and sfz on beat 2 chord.
		chord2, err := note.NewChord(string(ids[0][1]), measure.MustFraction(1, 4), []note.Pitch{c4, e4, g4})
		if err != nil {
			t.Fatalf("NewChord 2: %v", err)
		}
		s.Parts[0].Staves[0].Measures[0].Voices[0].Events[1] = chord2
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynP},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: score.DynSFZ},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		evs := eventsByID(plan, ids[0][1])
		if len(evs) != 3 {
			t.Fatalf("expected 3 chord pitches, got %d", len(evs))
		}
		for _, ev := range evs {
			if ev.Velocity != 114 {
				t.Fatalf("chord pitch %d vel=%d, want 114", ev.MIDIPitch, ev.Velocity)
			}
		}
		if got := firstEvent(t, plan, ids[0][2]).Velocity; got != 54 {
			t.Fatalf("next beat vel=%d, want 54", got)
		}
	})

	t.Run("AC4-V2_two_voice_simultaneous_sfz", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		v2Events := []note.Event{
			note.NewNote("e_21", measure.MustFraction(1, 4), e4),
			note.NewNote("e_22", measure.MustFraction(1, 4), e4),
			note.NewNote("e_23", measure.MustFraction(1, 2), e4),
		}
		s.Parts[0].Staves[0].Measures[0].Voices = append(s.Parts[0].Staves[0].Measures[0].Voices, note.Voice{
			VoiceID: "v_2", Events: v2Events,
		})
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynP},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: score.DynSFZ},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		if got := firstEvent(t, plan, ids[0][1]).Velocity; got != 114 {
			t.Fatalf("v1 beat 2 vel=%d, want 114", got)
		}
		if got := firstEvent(t, plan, "e_22").Velocity; got != 114 {
			t.Fatalf("v2 beat 2 vel=%d, want 114", got)
		}
		if got := firstEvent(t, plan, "e_23").Velocity; got != 54 {
			t.Fatalf("v2 beat 3 vel=%d, want 54", got)
		}
	})

	t.Run("AC4-G1_and_G2_grace_isolation", func(t *testing.T) {
		grace, err := note.NewGraceNote("e_90", note.GraceAppoggiatura, measure.MustFraction(1, 8), g4)
		if err != nil {
			t.Fatalf("NewGraceNote: %v", err)
		}
		evs := []note.Event{
			note.NewNote("e_1", measure.MustFraction(1, 4), c4),
			grace,
			note.NewNote("e_2", measure.MustFraction(3, 4), c4),
		}
		// G1: sfz on host e_2 must NOT spike grace note.
		s1 := makeSinglePartScore(t, note.KeySignature{Fifths: 0, Mode: "major"}, 120, evs)
		s1.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: "e_1", Level: score.DynP},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: "e_2", Level: score.DynSFZ},
		}
		plan1, err := Compile(s1, 1)
		if err != nil {
			t.Fatalf("Compile G1: %v", err)
		}
		if got := firstEvent(t, plan1, "e_90").Velocity; got != 54 {
			t.Fatalf("AC4-G1: grace note vel=%d, want 54 (no host double-spike)", got)
		}
		if got := firstEvent(t, plan1, "e_2").Velocity; got != 114 {
			t.Fatalf("AC4-G1: host note vel=%d, want 114", got)
		}

		// G2: sfz anchored directly to grace note spikes grace only.
		s2 := makeSinglePartScore(t, note.KeySignature{Fifths: 0, Mode: "major"}, 120, evs)
		s2.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: "e_1", Level: score.DynP},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: "e_90", Level: score.DynSFZ},
		}
		plan2, err := Compile(s2, 1)
		if err != nil {
			t.Fatalf("Compile G2: %v", err)
		}
		if got := firstEvent(t, plan2, "e_90").Velocity; got != 114 {
			t.Fatalf("AC4-G2: grace note vel=%d, want 114", got)
		}
		if got := firstEvent(t, plan2, "e_2").Velocity; got != 54 {
			t.Fatalf("AC4-G2: host note vel=%d, want 54", got)
		}
	})

	t.Run("AC4-O1_and_O2_ornament_slice_zero_only", func(t *testing.T) {
		for _, tc := range []struct {
			name      string
			lvl       score.DynamicLevel
			wantFirst int
			wantRest  int
		}{
			{"O1_sfz", score.DynSFZ, 114, 54},
			{"O2_fp", score.DynFP, 108, 54},
		} {
			t.Run(tc.name, func(t *testing.T) {
				s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
				s.Parts[0].Staves[0].Measures[0].Voices[0].Events[1].Ornaments = []note.OrnamentKind{note.OrnamentTurn}
				s.Spans = []score.Span{
					{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynP},
					{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: tc.lvl},
				}
				plan, err := Compile(s, 1)
				if err != nil {
					t.Fatalf("Compile: %v", err)
				}
				slices := eventsByID(plan, ids[0][1])
				if len(slices) < 2 {
					t.Fatalf("expected >= 2 ornament slices, got %d", len(slices))
				}
				if slices[0].Velocity != tc.wantFirst {
					t.Fatalf("slice[0] vel=%d, want %d", slices[0].Velocity, tc.wantFirst)
				}
				for i := 1; i < len(slices); i++ {
					if slices[i].Velocity != tc.wantRest {
						t.Fatalf("slice[%d] vel=%d, want %d", i, slices[i].Velocity, tc.wantRest)
					}
				}
			})
		}
	})

	t.Run("AC4-T1_tied_continuation_fp", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "t_1", Kind: score.SpanTie, StaffID: "st_1", VoiceSlot: 0, StartEventID: ids[0][0], EndEventID: ids[0][1]},
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynF},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: score.DynFP},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		if len(eventsByID(plan, ids[0][1])) != 0 {
			t.Fatalf("tied continuation must not re-articulate")
		}
		if got := firstEvent(t, plan, ids[0][2]).Velocity; got != 54 {
			t.Fatalf("note after tied continuation fp vel=%d, want 54", got)
		}
	})

	t.Run("AC4-R1_rest_anchored_fp", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Parts[0].Staves[0].Measures[0].Voices[0].Events[1] = note.NewRest(string(ids[0][1]), measure.MustFraction(1, 4))
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynMF},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: score.DynFP},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		if got := firstEvent(t, plan, ids[0][2]).Velocity; got != 54 {
			t.Fatalf("note after rest-anchored fp vel=%d, want 54", got)
		}
	})

	t.Run("AC4-REP_repeat_unrolled_sfz", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[0].BarlineRight = score.BarlineRepeatEnd
		s.Spans = []score.Span{
			{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][0], Level: score.DynP},
			{SpanID: "dyn_2", Kind: score.SpanDynamic, StaffID: "st_1", StartEventID: ids[0][1], Level: score.DynSFZ},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		e1s := eventsByID(plan, ids[0][0])
		e2s := eventsByID(plan, ids[0][1])
		e3s := eventsByID(plan, ids[0][2])
		if len(e1s) != 2 || len(e2s) != 2 || len(e3s) != 2 {
			t.Fatalf("expected 2 passes per event, got %d/%d/%d", len(e1s), len(e2s), len(e3s))
		}
		for pass := 0; pass < 2; pass++ {
			if e1s[pass].Velocity != 54 || e2s[pass].Velocity != 114 || e3s[pass].Velocity != 54 {
				t.Fatalf("pass %d velocities=%d/%d/%d, want 54/114/54", pass, e1s[pass].Velocity, e2s[pass].Velocity, e3s[pass].Velocity)
			}
		}
	})
}

// AC-5: Mid-piece pizz./arco timbre override and JSON omitempty baseline.
func TestAC5PizzicatoArcoTimbreOverrideAndJSON(t *testing.T) {
	s, ids := makeQuarterBarScore(t, score.RoleViolin, 2, nil)
	s.Spans = []score.Span{
		{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][1], Category: score.DirectionTechnique, Text: "pizz."},
		{SpanID: "dir_2", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[1][0], Category: score.DirectionTechnique, Text: "arco"},
	}
	plan, err := Compile(s, 1)
	if err != nil {
		t.Fatalf("Compile: %v", err)
	}
	if ev1 := firstEvent(t, plan, ids[0][0]); ev1.TimbrePresetID != "" || ev1.HasTimbreOverride() {
		t.Fatalf("e1 timbre=%q, want empty", ev1.TimbrePresetID)
	}
	for _, id := range []score.NodeID{ids[0][1], ids[0][2], ids[0][3]} {
		if ev := firstEvent(t, plan, id); ev.TimbrePresetID != "pizzicato-strings" || !ev.HasTimbreOverride() {
			t.Fatalf("%s timbre=%q, want pizzicato-strings", id, ev.TimbrePresetID)
		}
	}
	for _, id := range ids[1] {
		if ev := firstEvent(t, plan, id); ev.TimbrePresetID != "" || ev.HasTimbreOverride() {
			t.Fatalf("%s after arco timbre=%q, want empty", id, ev.TimbrePresetID)
		}
	}
	raw, err := MarshalPlan(plan)
	if err != nil {
		t.Fatalf("MarshalPlan: %v", err)
	}
	var decoded struct {
		Events []map[string]any `json:"events"`
	}
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("Unmarshal: %v", err)
	}
	if _, has := decoded.Events[0]["timbrePresetId"]; has {
		t.Fatalf("e1 JSON must omit timbrePresetId when empty")
	}
	if decoded.Events[1]["timbrePresetId"] != "pizzicato-strings" {
		t.Fatalf("e2 JSON timbrePresetId=%v, want pizzicato-strings", decoded.Events[1]["timbrePresetId"])
	}

	// AC5-B1 / AC5-B2: token case and punctuation variants.
	for _, tok := range []string{"PIZZ.", "pizz", "Pizzicato!", "pizz.,"} {
		if sw, ok := parseTechniqueSwitch(tok); !ok || sw != techPizzicato {
			t.Fatalf("AC5-B1: parseTechniqueSwitch(%q)=(%v,%v), want (techPizzicato,true)", tok, sw, ok)
		}
	}
	for _, tok := range []string{"ARCO", "arco.", "coll'arco", "col arco:"} {
		if sw, ok := parseTechniqueSwitch(tok); !ok || sw != techArco {
			t.Fatalf("AC5-B2: parseTechniqueSwitch(%q)=(%v,%v), want (techArco,true)", tok, sw, ok)
		}
	}

	// AC5-B3: pizzicato-base part reverts to bowed-strings on arco.
	sPizz, pIDs := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
	sPizz.Parts[0].Timbre = &score.PartTimbre{PresetID: "pizzicato-strings"}
	sPizz.Spans = []score.Span{
		{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: pIDs[0][1], Category: score.DirectionTechnique, Text: "arco"},
	}
	planPizz, err := Compile(sPizz, 1)
	if err != nil {
		t.Fatalf("Compile pizz base: %v", err)
	}
	if got := firstEvent(t, planPizz, pIDs[0][0]).TimbrePresetID; got != "" {
		t.Fatalf("AC5-B3: e1 timbre=%q, want empty", got)
	}
	if got := firstEvent(t, planPizz, pIDs[0][1]).TimbrePresetID; got != "bowed-strings" {
		t.Fatalf("AC5-B3: e2 arco on pizz base timbre=%q, want bowed-strings", got)
	}

	// AC5-B4: baseline score JSON has zero timbrePresetId keys.
	sBase, _ := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
	planBase, err := Compile(sBase, 1)
	if err != nil {
		t.Fatalf("Compile base: %v", err)
	}
	rawBase, err := MarshalPlan(planBase)
	if err != nil {
		t.Fatalf("MarshalPlan base: %v", err)
	}
	if strings.Contains(string(rawBase), "timbrePresetId") {
		t.Fatalf("AC5-B4: baseline JSON must not contain timbrePresetId")
	}

	// AC5-B5: co-located pizz. then arco deterministically resolves to last (arco -> "").
	sColoc, cIDs := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
	sColoc.Spans = []score.Span{
		{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: cIDs[0][0], Category: score.DirectionTechnique, Text: "pizz."},
		{SpanID: "dir_2", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: cIDs[0][0], Category: score.DirectionTechnique, Text: "arco"},
	}
	planColoc, err := Compile(sColoc, 1)
	if err != nil {
		t.Fatalf("Compile coloc: %v", err)
	}
	if got := firstEvent(t, planColoc, cIDs[0][0]).TimbrePresetID; got != "" {
		t.Fatalf("AC5-B5: co-located pizz+arco timbre=%q, want empty", got)
	}
}

// AC-6: Technique category filtering, non-interference, role-agnostic, staff-scoped, rest, propagation, repeats.
func TestAC6TechniqueScopeAndPropagation(t *testing.T) {
	t.Run("AC6-S1_S2_non_technique_ignored", func(t *testing.T) {
		for _, cat := range []score.DirectionCategory{score.DirectionExpression, score.DirectionTempo, score.DirectionRehearsal} {
			s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
			s.Spans = []score.Span{
				{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][0], Category: cat, Text: "pizz."},
			}
			plan, err := Compile(s, 1)
			if err != nil {
				t.Fatalf("Compile %s: %v", cat, err)
			}
			if got := firstEvent(t, plan, ids[0][0]).TimbrePresetID; got != "" {
				t.Fatalf("category %s leaked timbre=%q", cat, got)
			}
		}
	})

	t.Run("AC6-S3_unrelated_techniques_preserve_pizz", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][0], Category: score.DirectionTechnique, Text: "pizz."},
			{SpanID: "dir_2", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][1], Category: score.DirectionTechnique, Text: "con sord."},
			{SpanID: "dir_3", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][2], Category: score.DirectionTechnique, Text: "trem."},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		for _, id := range ids[0][:3] {
			if got := firstEvent(t, plan, id).TimbrePresetID; got != "pizzicato-strings" {
				t.Fatalf("%s timbre=%q, want pizzicato-strings", id, got)
			}
		}
	})

	t.Run("AC6-S4_vocal_role_accepts_pizz_without_mutating_instrument", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleSoprano, 1, nil)
		s.Spans = []score.Span{
			{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][0], Category: score.DirectionTechnique, Text: "pizz."},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		ev := firstEvent(t, plan, ids[0][0])
		if ev.TimbrePresetID != "pizzicato-strings" || ev.Instrument != InstrumentVocal {
			t.Fatalf("vocal pizz got timbre=%q inst=%q", ev.TimbrePresetID, ev.Instrument)
		}
	})

	t.Run("AC6-S5_two_staff_isolation", func(t *testing.T) {
		ts := measure.TimeSignature{Beats: 4, BeatType: 4}
		ks := note.KeySignature{Fifths: 0, Mode: "major"}
		tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120}
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		s := &score.Score{
			SchemaVersion: "2.0", NextID: 100, Metadata: score.Metadata{Title: "Piano"},
			MeasureMap: []score.MeasureMeta{{MeasureID: "m_1", TimeSignature: &ts, KeySignature: &ks, Tempo: &tp}},
			Parts: []score.Part{{
				PartID: "p_1", Name: "Piano", ShortName: "Pno", Role: score.RolePiano,
				Staves: []score.Staff{
					{StaffID: "st_2", Clef: "treble", Measures: []score.Measure{{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: []note.Event{note.NewNote("e_1", measure.MustFraction(1, 1), c4)}}}}}},
					{StaffID: "st_3", Clef: "bass", Measures: []score.Measure{{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_2", Events: []note.Event{note.NewNote("e_2", measure.MustFraction(1, 1), c4)}}}}}},
				},
			}},
			Spans: []score.Span{
				{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_2", StartEventID: "e_1", Category: score.DirectionTechnique, Text: "pizz."},
			},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		if got := firstEvent(t, plan, "e_1").TimbrePresetID; got != "pizzicato-strings" {
			t.Fatalf("st_2 timbre=%q, want pizzicato-strings", got)
		}
		if got := firstEvent(t, plan, "e_2").TimbrePresetID; got != "" {
			t.Fatalf("st_3 leaked timbre=%q, want empty", got)
		}
	})

	t.Run("AC6-S6_rest_anchored_pizz", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.Parts[0].Staves[0].Measures[0].Voices[0].Events[0] = note.NewRest(string(ids[0][0]), measure.MustFraction(1, 4))
		s.Spans = []score.Span{
			{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][0], Category: score.DirectionTechnique, Text: "pizz."},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		if got := firstEvent(t, plan, ids[0][1]).TimbrePresetID; got != "pizzicato-strings" {
			t.Fatalf("after rest pizz timbre=%q, want pizzicato-strings", got)
		}
	})

	t.Run("AC6-S7_propagation_chord_tie_grace_ornament", func(t *testing.T) {
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		e4 := note.Pitch{Step: note.StepE, Octave: 4}
		g4 := note.Pitch{Step: note.StepG, Octave: 4}
		grace, err := note.NewGraceNote("e_3", note.GraceAcciaccatura, measure.MustFraction(1, 8), g4)
		if err != nil {
			t.Fatalf("NewGraceNote: %v", err)
		}
		chord, _ := note.NewChord("e_2", measure.MustFraction(1, 4), []note.Pitch{c4, e4})
		orn := note.NewNote("e_6", measure.MustFraction(1, 4), c4)
		orn.Ornaments = []note.OrnamentKind{note.OrnamentTurn}
		evs := []note.Event{
			note.NewNote("e_1", measure.MustFraction(1, 8), c4),
			chord,
			grace,
			note.NewNote("e_4", measure.MustFraction(1, 8), c4),
			note.NewNote("e_5", measure.MustFraction(1, 4), c4),
			orn,
		}
		s := makeSinglePartScore(t, note.KeySignature{Fifths: 0, Mode: "major"}, 120, evs)
		s.Parts[0].Role = score.RoleViolin
		s.Spans = []score.Span{
			{SpanID: "t_1", Kind: score.SpanTie, StaffID: "st_1", VoiceSlot: 0, StartEventID: "e_4", EndEventID: "e_5"},
			{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: "e_1", Category: score.DirectionTechnique, Text: "pizz."},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		for _, ev := range plan.Events {
			if ev.TimbrePresetID != "pizzicato-strings" {
				t.Fatalf("event %s (pitch=%d) lost pizzicato-strings: got %q", ev.EventID, ev.MIDIPitch, ev.TimbrePresetID)
			}
		}
	})

	t.Run("AC6-S8_repeat_unrolled_pizz", func(t *testing.T) {
		s, ids := makeQuarterBarScore(t, score.RoleViolin, 1, nil)
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[0].BarlineRight = score.BarlineRepeatEnd
		s.Spans = []score.Span{
			{SpanID: "dir_1", Kind: score.SpanDirection, StaffID: "st_1", StartEventID: ids[0][1], Category: score.DirectionTechnique, Text: "pizz."},
		}
		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		e1s := eventsByID(plan, ids[0][0])
		e2s := eventsByID(plan, ids[0][1])
		if len(e1s) != 2 || len(e2s) != 2 {
			t.Fatalf("expected 2 passes, got %d/%d", len(e1s), len(e2s))
		}
		if e1s[0].TimbrePresetID != "" || e2s[0].TimbrePresetID != "pizzicato-strings" {
			t.Fatalf("pass 1 timbres=%q/%q, want ''/'pizzicato-strings'", e1s[0].TimbrePresetID, e2s[0].TimbrePresetID)
		}
		if e1s[1].TimbrePresetID != "pizzicato-strings" || e2s[1].TimbrePresetID != "pizzicato-strings" {
			t.Fatalf("pass 2 timbres=%q/%q, want 'pizzicato-strings'/'pizzicato-strings'", e1s[1].TimbrePresetID, e2s[1].TimbrePresetID)
		}
	})
}
