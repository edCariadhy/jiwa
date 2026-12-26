package playback

import (
	"math"
	"reflect"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func stepWrittenIndices(steps []unrolledStep) []int {
	out := make([]int, len(steps))
	for i, s := range steps {
		out[i] = s.writtenMeasureIdx
	}
	return out
}

func makeMeasureMapScore(bars int) *score.Score {
	s, _ := score.NewPreset(score.PresetSingleMelody, score.Config{
		Title:    "Repeat Test",
		Measures: bars,
		Tempo:    score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
	})
	return s
}

func TestRepeatUnroller(t *testing.T) {
	u := newRepeatUnroller()

	t.Run("F-07N2 non-repeated identity unroll", func(t *testing.T) {
		s := makeMeasureMapScore(4)
		steps, total, err := u.unroll(s)
		if err != nil {
			t.Fatalf("unroll: %v", err)
		}
		if !reflect.DeepEqual(stepWrittenIndices(steps), []int{0, 1, 2, 3}) {
			t.Fatalf("got %v, want [0 1 2 3]", stepWrittenIndices(steps))
		}
		if !total.Equal(measure.MustFraction(4, 1)) {
			t.Fatalf("total=%s want 4", total)
		}
	})

	t.Run("F-07B custom repeatTimes=3 plays 3 passes", func(t *testing.T) {
		s := makeMeasureMapScore(2)
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatEnd
		s.MeasureMap[1].RepeatTimes = 3
		steps, total, err := u.unroll(s)
		if err != nil {
			t.Fatalf("unroll: %v", err)
		}
		want := []int{0, 1, 0, 1, 0, 1}
		if !reflect.DeepEqual(stepWrittenIndices(steps), want) {
			t.Fatalf("got %v, want %v", stepWrittenIndices(steps), want)
		}
		if !total.Equal(measure.MustFraction(6, 1)) {
			t.Fatalf("total=%s want 6", total)
		}
	})

	t.Run("F-07C implicit 2nd ending resets pass and repeatStart", func(t *testing.T) {
		s := makeMeasureMapScore(4)
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatEnd
		s.MeasureMap[1].Volta = &score.VoltaMeta{GroupID: "v1", Numbers: []int{1}}
		s.MeasureMap[3].BarlineRight = score.BarlineFinal
		steps, total, err := u.unroll(s)
		if err != nil {
			t.Fatalf("unroll: %v", err)
		}
		want := []int{0, 1, 0, 2, 3}
		if !reflect.DeepEqual(stepWrittenIndices(steps), want) {
			t.Fatalf("got %v, want %v", stepWrittenIndices(steps), want)
		}
		if !total.Equal(measure.MustFraction(5, 1)) {
			t.Fatalf("total=%s want 5", total)
		}
	})

	t.Run("F-07A three-ending volta unrolls all 3 passes", func(t *testing.T) {
		s := makeMeasureMapScore(4)
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatEnd
		s.MeasureMap[1].Volta = &score.VoltaMeta{GroupID: "v1", Numbers: []int{1}}
		s.MeasureMap[2].BarlineRight = score.BarlineRepeatEnd
		s.MeasureMap[2].Volta = &score.VoltaMeta{GroupID: "v2", Numbers: []int{2}}
		s.MeasureMap[3].Volta = &score.VoltaMeta{GroupID: "v3", Numbers: []int{3}, OpenRight: true}
		steps, _, err := u.unroll(s)
		if err != nil {
			t.Fatalf("unroll: %v", err)
		}
		want := []int{0, 1, 0, 2, 0, 3}
		if !reflect.DeepEqual(stepWrittenIndices(steps), want) {
			t.Fatalf("got %v, want %v", stepWrittenIndices(steps), want)
		}
	})

	t.Run("F-07A corpus repeat topologies match exact step counts", func(t *testing.T) {
		cases := []struct {
			name  string
			setup func() *score.Score
			want  int
		}{
			{
				name: "verdi-70",
				setup: func() *score.Score {
					s := makeMeasureMapScore(35)
					s.MeasureMap[34].BarlineRight = score.BarlineRepeatEnd
					return s
				},
				want: 70,
			},
			{
				name: "mozart-122",
				setup: func() *score.Score {
					s := makeMeasureMapScore(63)
					s.MeasureMap[7].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[27].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[37].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[37].Volta = &score.VoltaMeta{GroupID: "v1", Numbers: []int{1}}
					s.MeasureMap[38].Volta = &score.VoltaMeta{GroupID: "v2", Numbers: []int{2}, OpenRight: true}
					s.MeasureMap[39].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[61].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[61].Volta = &score.VoltaMeta{GroupID: "v3", Numbers: []int{1}}
					s.MeasureMap[62].Volta = &score.VoltaMeta{GroupID: "v4", Numbers: []int{2}, OpenRight: true}
					return s
				},
				want: 122,
			},
			{
				name: "haydn-208",
				setup: func() *score.Score {
					s := makeMeasureMapScore(113)
					s.MeasureMap[13].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[14].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[59].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[73].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[73].Volta = &score.VoltaMeta{GroupID: "v1", Numbers: []int{1}}
					s.MeasureMap[74].Volta = &score.VoltaMeta{GroupID: "v2", Numbers: []int{2}, OpenRight: true}
					s.MeasureMap[75].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[96].BarlineRight = score.BarlineRepeatEnd
					return s
				},
				want: 208,
			},
			{
				name: "schumann-103",
				setup: func() *score.Score {
					s := makeMeasureMapScore(83)
					s.MeasureMap[27].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[34].BarlineRight = score.BarlineRepeatEnd
					for i := 47; i <= 50; i++ {
						s.MeasureMap[i].Volta = &score.VoltaMeta{GroupID: "v1", Numbers: []int{1}}
					}
					s.MeasureMap[50].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[51].Volta = &score.VoltaMeta{GroupID: "v2", Numbers: []int{2}, OpenRight: true}
					return s
				},
				want: 103,
			},
			{
				name: "joplin-145",
				setup: func() *score.Score {
					s := makeMeasureMapScore(85)
					s.MeasureMap[1].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[16].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[16].Volta = &score.VoltaMeta{GroupID: "v1", Numbers: []int{1}}
					s.MeasureMap[18].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[33].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[33].Volta = &score.VoltaMeta{GroupID: "v2", Numbers: []int{1}}
					s.MeasureMap[34].Volta = &score.VoltaMeta{GroupID: "v3", Numbers: []int{2}}
					s.MeasureMap[51].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[66].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[66].Volta = &score.VoltaMeta{GroupID: "v4", Numbers: []int{1}}
					s.MeasureMap[67].Volta = &score.VoltaMeta{GroupID: "v5", Numbers: []int{2}}
					s.MeasureMap[68].BarlineLeft = score.BarlineRepeatStart
					s.MeasureMap[83].BarlineRight = score.BarlineRepeatEnd
					s.MeasureMap[83].Volta = &score.VoltaMeta{GroupID: "v6", Numbers: []int{1}}
					s.MeasureMap[84].Volta = &score.VoltaMeta{GroupID: "v7", Numbers: []int{2}}
					return s
				},
				want: 145,
			},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				steps, _, err := u.unroll(tc.setup())
				if err != nil {
					t.Fatalf("unroll: %v", err)
				}
				if len(steps) != tc.want {
					t.Fatalf("%s: got %d steps, want %d", tc.name, len(steps), tc.want)
				}
				for i, st := range steps {
					if st.stepIdx != i {
						t.Fatalf("%s: step[%d].stepIdx=%d", tc.name, i, st.stepIdx)
					}
				}
			})
		}
	})

	t.Run("F-07N1 adversarial repeatTimes=16 cycle guard terminates", func(t *testing.T) {
		s := makeMeasureMapScore(40)
		for i := 0; i < 40; i++ {
			s.MeasureMap[i].BarlineRight = score.BarlineRepeatBoth
			s.MeasureMap[i].RepeatTimes = 16
		}
		steps, total, err := u.unroll(s)
		if err != nil {
			t.Fatalf("unroll: %v", err)
		}
		maxCap := max(len(s.MeasureMap)*8, 512)
		if len(steps) > maxCap {
			t.Fatalf("cycle guard failed: got %d steps > cap %d", len(steps), maxCap)
		}
		if !total.IsPositive() {
			t.Fatalf("expected positive total duration, got %s", total)
		}
	})
}

func TestSequentialMeasureSpansAndJumpSafeTies(t *testing.T) {
	t.Run("F-08A sequential MeasureSpans and gapless PlayheadSpans", func(t *testing.T) {
		s := makeMeasureMapScore(3)
		sess := session.NewFromScore(s)
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		for i := 0; i < 3; i++ {
			vID := score.NodeID(s.Parts[0].Staves[0].Measures[i].Voices[0].VoiceID)
			if _, err := sess.Dispatch(score.PutEventCommand{
				MeasureID: s.MeasureMap[i].MeasureID,
				VoiceID:   vID,
				Offset:    measure.MustFraction(0, 1),
				Kind:      note.KindNote,
				Duration:  measure.MustFraction(1, 1),
				Pitch:     &c4,
			}); err != nil {
				t.Fatalf("PutEvent m%d: %v", i, err)
			}
		}
		s = sess.Snapshot()
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatEnd
		s.MeasureMap[2].BarlineRight = score.BarlineFinal

		plan, err := (DefaultPlaybackCompiler{}).Compile(s, 1, CompileOptions{})
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		if len(plan.MeasureSpans) != 5 {
			t.Fatalf("expected 5 unrolled MeasureSpans, got %d", len(plan.MeasureSpans))
		}
		cur := 0.0
		for i, ms := range plan.MeasureSpans {
			if ms.MeasureIndex != i {
				t.Fatalf("MeasureSpan[%d].MeasureIndex=%d want %d", i, ms.MeasureIndex, i)
			}
			if math.Abs(ms.StartSec-cur) > 1e-6 {
				t.Fatalf("MeasureSpan[%d] gap: start=%.6f want %.6f", i, ms.StartSec, cur)
			}
			cur = ms.StartSec + ms.DurationSec
		}
		if math.Abs(cur-plan.TotalDurationSec) > 1e-6 {
			t.Fatalf("MeasureSpans end=%.6f != TotalDurationSec=%.6f", cur, plan.TotalDurationSec)
		}
		// Check PlayheadSpans cover [0, TotalDurationSec] gaplessly.
		curPS := 0.0
		for i, ps := range plan.PlayheadSpans {
			if math.Abs(ps.StartSec-curPS) > 1e-6 {
				t.Fatalf("PlayheadSpan[%d] gap: start=%.6f want %.6f", i, ps.StartSec, curPS)
			}
			curPS = ps.StartSec + ps.DurationSec
		}
		if math.Abs(curPS-plan.TotalDurationSec) > 1e-6 {
			t.Fatalf("PlayheadSpans end=%.6f != TotalDurationSec=%.6f", curPS, plan.TotalDurationSec)
		}
	})

	t.Run("F-08B jump-safe ties break on pass-1 jump and sustain on pass-2 linear continuation", func(t *testing.T) {
		// Mirror Schumann m35-36: m0(repeat-start) -> m1(repeat-end) tied to m2(final).
		// Pass 1: m0 -> m1 -> (jump to m0) => tie m1->m2 MUST break on pass 1!
		// Pass 2: m0 -> m1 -> m2 (linear) => tie m1->m2 MUST sustain unbroken on pass 2!
		s := makeMeasureMapScore(3)
		sess := session.NewFromScore(s)
		staffID := s.Parts[0].Staves[0].StaffID
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		var evIDs [3]string
		for i := 0; i < 3; i++ {
			vID := score.NodeID(s.Parts[0].Staves[0].Measures[i].Voices[0].VoiceID)
			res, err := sess.Dispatch(score.PutEventCommand{
				MeasureID: s.MeasureMap[i].MeasureID,
				VoiceID:   vID,
				Offset:    measure.MustFraction(0, 1),
				Kind:      note.KindNote,
				Duration:  measure.MustFraction(1, 1),
				Pitch:     &c4,
			})
			if err != nil {
				t.Fatalf("PutEvent m%d: %v", i, err)
			}
			evIDs[i] = res.CreatedEventID
		}
		if _, err := sess.Dispatch(score.AddSpanCommand{
			Span: score.Span{
				Kind:         score.SpanTie,
				StaffID:      staffID,
				VoiceSlot:    0,
				StartEventID: score.NodeID(evIDs[1]),
				EndEventID:   score.NodeID(evIDs[2]),
			},
		}); err != nil {
			t.Fatalf("AddSpan tie: %v", err)
		}
		s = sess.Snapshot()
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatEnd
		s.MeasureMap[2].BarlineRight = score.BarlineFinal

		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		// Unrolled steps: [m0(beat 0), m1(beat 1), m0(beat 2), m1(beat 3), m2(beat 4)]
		// Expected pitched events: 4 (pass 1: m0 dur 1, m1 dur 1 NOT tied; pass 2: m0 dur 1, m1+m2 tied dur 2).
		if len(plan.Events) != 4 {
			t.Fatalf("expected 4 pitched events (pass1 broken tie, pass2 sustained tie), got %d: %+v", len(plan.Events), plan.Events)
		}
		if plan.Events[1].IsTiedChain() || !plan.Events[1].DurationBeat.Equal(measure.MustFraction(1, 1)) {
			t.Fatalf("pass-1 m1 should NOT be tied across jump: %+v", plan.Events[1])
		}
		if !plan.Events[3].IsTiedChain() || !plan.Events[3].DurationBeat.Equal(measure.MustFraction(2, 1)) {
			t.Fatalf("pass-2 m1->m2 should sustain tied chain of dur 2: %+v", plan.Events[3])
		}
	})

	t.Run("F-08C repeated fermata, dynamics, hairpin, and isolated grace tail-trimming", func(t *testing.T) {
		// 2-bar repeated score:
		// m0: C4 whole note with fermata + dynamic p + hairpin cresc start
		// m1: D4 whole note with dynamic f (hairpin end) + trailing grace E4 (Nachschlag)
		s := makeMeasureMapScore(2)
		sess := session.NewFromScore(s)
		staffID := s.Parts[0].Staves[0].StaffID
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		d4 := note.Pitch{Step: note.StepD, Octave: 4}
		e4 := note.Pitch{Step: note.StepE, Octave: 4}

		v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		v1 := score.NodeID(s.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID)
		r0, err := sess.Dispatch(score.PutEventCommand{
			MeasureID: s.MeasureMap[0].MeasureID, VoiceID: v0,
			Offset: measure.MustFraction(0, 1), Kind: note.KindNote,
			Duration: measure.MustFraction(1, 1), Pitch: &c4,
		})
		if err != nil {
			t.Fatalf("put m0: %v", err)
		}
		r1, err := sess.Dispatch(score.PutEventCommand{
			MeasureID: s.MeasureMap[1].MeasureID, VoiceID: v1,
			Offset: measure.MustFraction(0, 1), Kind: note.KindNote,
			Duration: measure.MustFraction(1, 1), Pitch: &d4,
		})
		if err != nil {
			t.Fatalf("put m1: %v", err)
		}
		// Fermata on m0 C4.
		fNorm := note.FermataNormal
		if _, err := sess.Dispatch(score.SetFermataCommand{
			MeasureID: s.MeasureMap[0].MeasureID, VoiceID: v0,
			EventID: score.NodeID(r0.CreatedEventID), Fermata: &fNorm,
		}); err != nil {
			t.Fatalf("fermata m0: %v", err)
		}
		// Trailing grace E4 on m1.
		gDur := measure.MustFraction(1, 8)
		if _, err := sess.Dispatch(score.InsertGraceNoteCommand{
			MeasureID: s.MeasureMap[1].MeasureID, VoiceID: v1,
			Kind: note.GraceAcciaccatura, DisplayDuration: &gDur, Pitch: &e4,
		}); err != nil {
			t.Fatalf("grace m1: %v", err)
		}
		// Dynamics p on m0, f on m1, hairpin cresc m0 -> m1.
		for _, sp := range []score.Span{
			{Kind: score.SpanDynamic, StaffID: staffID, StartEventID: score.NodeID(r0.CreatedEventID), Level: score.DynP},
			{Kind: score.SpanDynamic, StaffID: staffID, StartEventID: score.NodeID(r1.CreatedEventID), Level: score.DynF},
			{Kind: score.SpanHairpin, StaffID: staffID, StartEventID: score.NodeID(r0.CreatedEventID), EndEventID: score.NodeID(r1.CreatedEventID), Direction: score.HairpinCresc},
		} {
			if _, err := sess.Dispatch(score.AddSpanCommand{Span: sp}); err != nil {
				t.Fatalf("add span %s: %v", sp.Kind, err)
			}
		}

		s = sess.Snapshot()
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatEnd

		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		// At 120 BPM, 1 whole note = 2.0s; fermata normal = 1.5x => m0 = 3.0s, m1 = 2.0s => 2 passes = 10.0s!
		if math.Abs(plan.TotalDurationSec-10.0) > 1e-6 {
			t.Fatalf("expected repeated fermata total 10.0s, got %.6f", plan.TotalDurationSec)
		}
		if len(plan.Events) != 6 {
			t.Fatalf("expected 6 events (2 passes * [m0, m1, grace]), got %d: %+v", len(plan.Events), plan.Events)
		}
		// Pass 1 m0 (beat 0) and pass 2 m0 (beat 2) must both stretch to 3.0s and reset velocity to p.
		if math.Abs(plan.Events[0].DurationSec-3.0) > 1e-6 || math.Abs(plan.Events[3].DurationSec-3.0) > 1e-6 {
			t.Fatalf("expected both m0 fermata passes = 3.0s, got p1=%.6f p2=%.6f", plan.Events[0].DurationSec, plan.Events[3].DurationSec)
		}
		if plan.Events[0].Velocity != plan.Events[3].Velocity {
			t.Fatalf("expected pass-2 dynamic reset matching pass-1: p1=%d p2=%d", plan.Events[0].Velocity, plan.Events[3].Velocity)
		}
		// Pass 1 m0 should crescendo (StartVel < EndVel).
		if plan.Events[0].EndVelocity <= plan.Events[0].Velocity || plan.Events[3].EndVelocity <= plan.Events[3].Velocity {
			t.Fatalf("expected hairpin cresc on both passes: p1=%d->%d p2=%d->%d",
				plan.Events[0].Velocity, plan.Events[0].EndVelocity, plan.Events[3].Velocity, plan.Events[3].EndVelocity)
		}
		// Pass 1 m1 and pass 2 m1 must both be trimmed identically by their own trailing grace note.
		if !plan.Events[1].DurationBeat.Equal(plan.Events[4].DurationBeat) {
			t.Fatalf("m1 grace trim differed across passes: p1=%s p2=%s", plan.Events[1].DurationBeat, plan.Events[4].DurationBeat)
		}
	})

	t.Run("F-08N2 hairpin written across repeat jump does not span backwards or merge passes", func(t *testing.T) {
		s := makeMeasureMapScore(3)
		sess := session.NewFromScore(s)
		staffID := s.Parts[0].Staves[0].StaffID
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		var ids [3]string
		for i := 0; i < 3; i++ {
			vID := score.NodeID(s.Parts[0].Staves[0].Measures[i].Voices[0].VoiceID)
			res, err := sess.Dispatch(score.PutEventCommand{
				MeasureID: s.MeasureMap[i].MeasureID, VoiceID: vID,
				Offset: measure.MustFraction(0, 1), Kind: note.KindNote,
				Duration: measure.MustFraction(1, 1), Pitch: &c4,
			})
			if err != nil {
				t.Fatalf("put m%d: %v", i, err)
			}
			ids[i] = res.CreatedEventID
		}
		// m0(repeat-start), m1(repeat-end), m2(final). Hairpin from m1 -> m2.
		// Pass 1 jumps from m1 to m0 (no hairpin across jump). Pass 2 continues m1 -> m2 (valid hairpin).
		if _, err := sess.Dispatch(score.AddSpanCommand{
			Span: score.Span{Kind: score.SpanDynamic, StaffID: staffID, StartEventID: score.NodeID(ids[0]), Level: score.DynP},
		}); err != nil {
			t.Fatalf("add dyn: %v", err)
		}
		if _, err := sess.Dispatch(score.AddSpanCommand{
			Span: score.Span{Kind: score.SpanHairpin, StaffID: staffID, StartEventID: score.NodeID(ids[1]), EndEventID: score.NodeID(ids[2]), Direction: score.HairpinCresc},
		}); err != nil {
			t.Fatalf("add hp: %v", err)
		}
		s = sess.Snapshot()
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatEnd
		s.MeasureMap[2].BarlineRight = score.BarlineFinal

		plan, err := Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile: %v", err)
		}
		// Pass-1 m1 (Events[1]) must stay flat at p (no cross-jump hairpin);
		// Pass-2 m1 (Events[3]) starts the valid linear hairpin to m2 (Events[4]).
		if plan.Events[1].Velocity != plan.Events[1].EndVelocity {
			t.Fatalf("pass-1 m1 must not receive cross-jump hairpin: %d->%d", plan.Events[1].Velocity, plan.Events[1].EndVelocity)
		}
		if plan.Events[3].EndVelocity <= plan.Events[3].Velocity {
			t.Fatalf("pass-2 m1->m2 linear hairpin should crescendo: %d->%d", plan.Events[3].Velocity, plan.Events[3].EndVelocity)
		}
	})
}
