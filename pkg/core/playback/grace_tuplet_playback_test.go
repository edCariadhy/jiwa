package playback

import (
	"fmt"
	"math"
	"math/big"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func makeTestScore(ts measure.TimeSignature, bpm int, voices [][]note.Event, spans []score.Span) *score.Score {
	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        5000,
		MeasureMap:    make([]score.MeasureMeta, len(voices)),
		Spans:         spans,
	}
	if s.Spans == nil {
		s.Spans = []score.Span{}
	}
	measures := make([]score.Measure, len(voices))
	for i, evs := range voices {
		mID := score.NodeID(fmt.Sprintf("m_%d", i+1))
		meta := score.MeasureMeta{MeasureID: mID, Index: i}
		if i == 0 {
			tsCopy := ts
			meta.TimeSignature = &tsCopy
			ks := note.KeySignature{Fifths: 0, Mode: "major"}
			meta.KeySignature = &ks
			tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: bpm}
			meta.Tempo = &tp
		}
		s.MeasureMap[i] = meta
		measures[i] = score.Measure{
			MeasureID: mID,
			Voices: []note.Voice{{
				VoiceID: fmt.Sprintf("v_%d", i+1),
				Events:  evs,
			}},
		}
	}
	s.Parts = []score.Part{{
		PartID: "p_1", Name: "Clarinet", ShortName: "Cl", Role: score.RoleMelody,
		Staves: []score.Staff{{
			StaffID: "st_1", Clef: string(score.ClefTreble), Measures: measures,
		}},
	}}
	return s
}

func assertGaplessMetricPlayhead(t *testing.T, plan Plan) {
	t.Helper()
	const eps = 1e-6
	cur := 0.0
	for i, ps := range plan.PlayheadSpans {
		if ps.DurationBeat.IsZero() {
			t.Fatalf("PlayheadSpan[%d] (%s) has zero metric duration (grace leaked into playhead)", i, ps.EventID)
		}
		if math.Abs(ps.StartSec-cur) > eps {
			t.Fatalf("PlayheadSpan[%d] gap start=%.6f want %.6f", i, ps.StartSec, cur)
		}
		cur = ps.StartSec + ps.DurationSec
	}
	if math.Abs(cur-plan.TotalDurationSec) > eps {
		t.Fatalf("PlayheadSpans end=%.6f != TotalDurationSec=%.6f", cur, plan.TotalDurationSec)
	}
}

func TestGracePlaybackAcciaccaturaAndAppoggiatura(t *testing.T) {
	t.Run("F-07A leading acciaccatura steals 1/32 without drifting grid", func(t *testing.T) {
		g, _ := note.NewGraceNote("ev_1", note.GraceAcciaccatura, measure.MustFraction(1, 16), note.Pitch{Step: note.StepG, Octave: 5})
		h := note.NewNote("ev_2", measure.MustFraction(1, 4), note.Pitch{Step: note.StepF, Octave: 5})
		r := note.NewRest("ev_3", measure.MustFraction(3, 4))
		s := makeTestScore(measure.TimeSignature{Beats: 4, BeatType: 4}, 120, [][]note.Event{{g, h, r}}, nil)

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		if len(plan.Events) != 2 {
			t.Fatalf("expected 2 TimedEvents, got %d", len(plan.Events))
		}
		if !plan.Events[0].StartBeat.IsZero() || !plan.Events[0].DurationBeat.Equal(measure.MustFraction(1, 32)) {
			t.Fatalf("unexpected grace timing: start=%s dur=%s", plan.Events[0].StartBeat, plan.Events[0].DurationBeat)
		}
		if !plan.Events[1].StartBeat.Equal(measure.MustFraction(1, 32)) || !plan.Events[1].DurationBeat.Equal(measure.MustFraction(7, 32)) {
			t.Fatalf("unexpected host timing: start=%s dur=%s", plan.Events[1].StartBeat, plan.Events[1].DurationBeat)
		}
	})

	t.Run("F-07B leading appoggiatura steals D/2 undotted and D/3 dotted", func(t *testing.T) {
		g1, _ := note.NewGraceNote("ev_1", note.GraceAppoggiatura, measure.MustFraction(1, 8), note.Pitch{Step: note.StepA, Octave: 4})
		h1 := note.NewNote("ev_2", measure.MustFraction(1, 4), note.Pitch{Step: note.StepG, Octave: 4})
		g2, _ := note.NewGraceNote("ev_3", note.GraceAppoggiatura, measure.MustFraction(1, 8), note.Pitch{Step: note.StepB, Octave: 4})
		h2 := note.NewNote("ev_4", measure.MustFraction(3, 8), note.Pitch{Step: note.StepA, Octave: 4})
		r := note.NewRest("ev_5", measure.MustFraction(3, 8))
		s := makeTestScore(measure.TimeSignature{Beats: 4, BeatType: 4}, 120, [][]note.Event{{g1, h1, g2, h2, r}}, nil)

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		if !plan.Events[0].DurationBeat.Equal(measure.MustFraction(1, 8)) {
			t.Fatalf("undotted appoggiatura dur=%s want 1/8", plan.Events[0].DurationBeat)
		}
		if !plan.Events[2].DurationBeat.Equal(measure.MustFraction(1, 8)) {
			t.Fatalf("dotted appoggiatura dur=%s want 1/8 (1/3 of 3/8)", plan.Events[2].DurationBeat)
		}
	})

	t.Run("F-07N1 multi-note acciaccatura clamped to D/4", func(t *testing.T) {
		g1, _ := note.NewGraceNote("ev_1", note.GraceAcciaccatura, measure.MustFraction(1, 16), note.Pitch{Step: note.StepC, Octave: 5})
		g2, _ := note.NewGraceNote("ev_2", note.GraceAcciaccatura, measure.MustFraction(1, 16), note.Pitch{Step: note.StepD, Octave: 5})
		g3, _ := note.NewGraceNote("ev_3", note.GraceAcciaccatura, measure.MustFraction(1, 16), note.Pitch{Step: note.StepE, Octave: 5})
		h := note.NewNote("ev_4", measure.MustFraction(1, 8), note.Pitch{Step: note.StepF, Octave: 5})
		r := note.NewRest("ev_5", measure.MustFraction(7, 8))
		s := makeTestScore(measure.TimeSignature{Beats: 4, BeatType: 4}, 120, [][]note.Event{{g1, g2, g3, h, r}}, nil)

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		// D=1/8 -> D/4=1/32 total across 3 notes, host starts at 1/32.
		if !plan.Events[3].StartBeat.Equal(measure.MustFraction(1, 32)) {
			t.Fatalf("expected host start clamped to 1/32, got %s", plan.Events[3].StartBeat)
		}
	})
}

func TestGracePlaybackNachschlagAndTieHost(t *testing.T) {
	t.Run("F-07C trailing Nachschlag trims preceding note including tied continuation", func(t *testing.T) {
		n1 := note.NewNote("ev_1", measure.MustFraction(1, 2), note.Pitch{Step: note.StepC, Octave: 5})
		n2 := note.NewNote("ev_2", measure.MustFraction(1, 2), note.Pitch{Step: note.StepC, Octave: 5})
		g1, _ := note.NewGraceNote("ev_3", note.GraceAppoggiatura, measure.MustFraction(1, 16), note.Pitch{Step: note.StepB, Octave: 4})
		g2, _ := note.NewGraceNote("ev_4", note.GraceAppoggiatura, measure.MustFraction(1, 16), note.Pitch{Step: note.StepC, Octave: 5})
		tie := score.Span{
			SpanID: "t_1", Kind: score.SpanTie, StaffID: "st_1", VoiceSlot: 0,
			StartEventID: "ev_1", EndEventID: "ev_2",
		}
		s := makeTestScore(measure.TimeSignature{Beats: 2, BeatType: 4}, 120, [][]note.Event{{n1}, {n2, g1, g2}}, []score.Span{tie})

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		if len(plan.Events) != 3 {
			t.Fatalf("expected 3 events [tied_chain, g1, g2], got %d", len(plan.Events))
		}
		if !plan.Events[0].DurationBeat.Equal(measure.MustFraction(15, 16)) {
			t.Fatalf("expected tied chain trimmed to 15/16, got %s", plan.Events[0].DurationBeat)
		}
		if !plan.Events[1].StartBeat.Equal(measure.MustFraction(15, 16)) {
			t.Fatalf("expected Nachschlag start 15/16, got %s", plan.Events[1].StartBeat)
		}
	})

	t.Run("F-07N2 rest-only grace steals cleanly without negative timestamps", func(t *testing.T) {
		g, _ := note.NewGraceNote("ev_1", note.GraceAcciaccatura, measure.MustFraction(1, 16), note.Pitch{Step: note.StepG, Octave: 5})
		r := note.NewRest("ev_2", measure.MustFraction(1, 4))
		s := makeTestScore(measure.TimeSignature{Beats: 1, BeatType: 4}, 120, [][]note.Event{{g, r}}, nil)

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		if len(plan.Events) != 1 || plan.Events[0].StartSec < 0 {
			t.Fatalf("unexpected rest-only grace plan: %+v", plan.Events)
		}
	})

	t.Run("F-07N3 leading grace before tied head derives steal from head duration only", func(t *testing.T) {
		g, _ := note.NewGraceNote("ev_3", note.GraceAppoggiatura, measure.MustFraction(1, 8), note.Pitch{Step: note.StepD, Octave: 5})
		n1 := note.NewNote("ev_1", measure.MustFraction(1, 4), note.Pitch{Step: note.StepC, Octave: 5})
		n2 := note.NewNote("ev_2", measure.MustFraction(1, 4), note.Pitch{Step: note.StepC, Octave: 5})
		tie := score.Span{
			SpanID: "t_1", Kind: score.SpanTie, StaffID: "st_1", VoiceSlot: 0,
			StartEventID: "ev_1", EndEventID: "ev_2",
		}
		s := makeTestScore(measure.TimeSignature{Beats: 1, BeatType: 4}, 120, [][]note.Event{{g, n1}, {n2}}, []score.Span{tie})

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		// Head D=1/4 -> appoggiatura steals 1/8 (not 1/4 from tied total 1/2).
		if !plan.Events[0].DurationBeat.Equal(measure.MustFraction(1, 8)) {
			t.Fatalf("expected steal 1/8 from head only, got %s", plan.Events[0].DurationBeat)
		}
		if !plan.Events[1].DurationBeat.Equal(measure.MustFraction(3, 8)) {
			t.Fatalf("expected remaining tied duration 3/8, got %s", plan.Events[1].DurationBeat)
		}
	})
}

func TestTupletPlaybackExactAndDriftStress(t *testing.T) {
	t.Run("F-08B triplet with embedded rest at 120 BPM", func(t *testing.T) {
		d := measure.MustFraction(1, 12)
		wd := measure.MustFraction(1, 8)
		e1 := note.NewNote("ev_1", d, note.Pitch{Step: note.StepC, Octave: 5})
		e1.Tuplet = &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: wd}
		e2 := note.NewRest("ev_2", d)
		e2.Tuplet = &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: wd}
		e3 := note.NewNote("ev_3", d, note.Pitch{Step: note.StepE, Octave: 5})
		e3.Tuplet = &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: wd}
		s := makeTestScore(measure.TimeSignature{Beats: 1, BeatType: 4}, 120, [][]note.Event{{e1, e2, e3}}, nil)

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		if len(plan.Events) != 2 {
			t.Fatalf("expected 2 sounding notes, got %d", len(plan.Events))
		}
		if !plan.Events[1].StartBeat.Equal(measure.MustFraction(1, 6)) {
			t.Fatalf("expected E5 start 1/6, got %s", plan.Events[1].StartBeat)
		}
		if math.Abs(plan.Events[1].StartSec-(1.0/3.0)) > 1e-6 {
			t.Fatalf("expected E5 startSec=0.333333, got %.9f", plan.Events[1].StartSec)
		}
	})

	t.Run("F-08C tied triplet with tail staccato", func(t *testing.T) {
		d := measure.MustFraction(1, 12)
		wd := measure.MustFraction(1, 8)
		e1 := note.NewNote("ev_1", d, note.Pitch{Step: note.StepC, Octave: 5})
		e1.Tuplet = &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: wd}
		e2 := note.NewNote("ev_2", d, note.Pitch{Step: note.StepC, Octave: 5})
		e2.Tuplet = &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: wd}
		e2.Articulations = []note.ArticulationKind{note.ArticStaccato}
		e3 := note.NewRest("ev_3", d)
		e3.Tuplet = &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: wd}
		tie := score.Span{SpanID: "t_1", Kind: score.SpanTie, StaffID: "st_1", VoiceSlot: 0, StartEventID: "ev_1", EndEventID: "ev_2"}
		s := makeTestScore(measure.TimeSignature{Beats: 1, BeatType: 4}, 120, [][]note.Event{{e1, e2, e3}}, []score.Span{tie})

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if len(plan.Events) != 1 || !plan.Events[0].DurationBeat.Equal(measure.MustFraction(1, 12)) {
			t.Fatalf("expected 1 tied staccato event of 1/12 sounding duration, got %+v", plan.Events)
		}
	})

	t.Run("F-08N1 100 consecutive 13:12 groups have zero drift", func(t *testing.T) {
		d := measure.MustFraction(3, 104)
		wd := measure.MustFraction(1, 32)
		bars := make([][]note.Event, 100)
		evSeq := 1
		for m := 0; m < 100; m++ {
			evs := make([]note.Event, 0, 14)
			gid := fmt.Sprintf("t_%d", m)
			for i := 0; i < 13; i++ {
				ev := note.NewNote(fmt.Sprintf("ev_%d", evSeq), d, note.Pitch{Step: note.StepC, Octave: 5})
				evSeq++
				ev.Tuplet = &note.TupletMeta{GroupID: gid, ActualNotes: 13, NormalNotes: 12, WrittenDuration: wd}
				evs = append(evs, ev)
			}
			evs = append(evs, note.NewRest(fmt.Sprintf("ev_%d", evSeq), measure.MustFraction(5, 8)))
			evSeq++
			bars[m] = evs
		}
		s := makeTestScore(measure.TimeSignature{Beats: 4, BeatType: 4}, 120, bars, nil)
		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		last := plan.Events[len(plan.Events)-1]
		wantRat := new(big.Rat).Mul(
			new(big.Rat).SetFrac64(last.StartBeat.Num, last.StartBeat.Den),
			new(big.Rat).SetFrac64(60*4, 120),
		)
		wantSec, _ := wantRat.Float64()
		if math.Abs(last.StartSec-wantSec) > 1e-6 {
			t.Fatalf("drift exceeded 1e-6: got=%.9f want=%.9f", last.StartSec, wantSec)
		}
	})

	t.Run("F-08N2 all-rest tuplet group emits 0 events and gapless playhead", func(t *testing.T) {
		d := measure.MustFraction(1, 12)
		wd := measure.MustFraction(1, 8)
		evs := make([]note.Event, 3)
		for i := 0; i < 3; i++ {
			r := note.NewRest(fmt.Sprintf("ev_%d", i+1), d)
			r.Tuplet = &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: wd}
			evs[i] = r
		}
		s := makeTestScore(measure.TimeSignature{Beats: 1, BeatType: 4}, 120, [][]note.Event{evs}, nil)
		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		assertGaplessMetricPlayhead(t, plan)
		if len(plan.Events) != 0 {
			t.Fatalf("expected 0 TimedEvents for all-rest tuplet, got %d", len(plan.Events))
		}
	})
}
