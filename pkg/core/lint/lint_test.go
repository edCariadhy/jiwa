package lint_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func putSATBNotes(t *testing.T, sess *session.Session, partIdx int, notes []struct {
	pitch note.Pitch
	dur   measure.Fraction
}) []string {
	t.Helper()
	var ids []string
	off := measure.MustFraction(0, 1)
	snap := sess.Snapshot()
	mID := snap.MeasureMap[0].MeasureID
	vID := score.NodeID(snap.Parts[partIdx].Staves[0].Measures[0].Voices[0].VoiceID)
	for _, n := range notes {
		p := n.pitch
		res, err := sess.Dispatch(score.PutEventCommand{
			MeasureID: mID, VoiceID: vID, Offset: off,
			Kind: note.KindNote, Duration: n.dur, Pitch: &p,
		})
		if err != nil {
			t.Fatalf("PutEvent part %d failed: %v", partIdx, err)
		}
		ids = append(ids, res.CreatedEventID)
		off, _ = off.Add(n.dur)
	}
	return ids
}

func TestChoralLinterPositiveAndNegativeVectors(t *testing.T) {
	linter := lint.ChoralLinter{}
	q := measure.MustFraction(1, 4)

	t.Run("positive tessitura and strain vectors", func(t *testing.T) {
		cases := []struct {
			name string
			part int
			p    note.Pitch
			dur  measure.Fraction
			want lint.LintCode
		}{
			{"tenor_too_high", 2, note.Pitch{Step: note.StepA, Octave: 4}, q, lint.CodeTessituraHigh},
			{"alto_too_low", 1, note.Pitch{Step: note.StepF, Alter: 1, Octave: 3}, q, lint.CodeTessituraLow},
			{"soprano_too_high", 0, note.Pitch{Step: note.StepA, Octave: 5}, q, lint.CodeTessituraHigh},
			{"bass_too_low", 3, note.Pitch{Step: note.StepE, Octave: 2}, q, lint.CodeTessituraLow},
			{"tenor_sustained_g4", 2, note.Pitch{Step: note.StepG, Octave: 4}, measure.MustFraction(3, 4), lint.CodeTessituraStrain},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
				sess := session.NewFromScore(s)
				ids := putSATBNotes(t, sess, tc.part, []struct {
					pitch note.Pitch
					dur   measure.Fraction
				}{{tc.p, tc.dur}})
				diags := linter.Analyze(sess.Snapshot())
				if len(diags) != 1 || diags[0].Code != tc.want || diags[0].EventIDs[0] != ids[0] {
					t.Fatalf("expected 1 %s anchored on %s, got %+v", tc.want, ids[0], diags)
				}
			})
		}
	})

	t.Run("tied sustained strain deduplicated on head eventId", func(t *testing.T) {
		s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 2})
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		v0 := score.NodeID(s.Parts[2].Staves[0].Measures[0].Voices[0].VoiceID)
		g4 := note.Pitch{Step: note.StepG, Octave: 4}
		res, err := sess.Dispatch(score.PutEventCommand{
			MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(1, 2),
			Kind: note.KindNote, Duration: measure.MustFraction(3, 4), Pitch: &g4, AutoTie: true,
		})
		if err != nil {
			t.Fatalf("AutoTie failed: %v", err)
		}
		diags := linter.Analyze(sess.Snapshot())
		if len(diags) != 1 || diags[0].Code != lint.CodeTessituraStrain || diags[0].EventIDs[0] != res.CreatedEventID {
			t.Fatalf("expected 1 deduplicated TESSITURA_STRAIN on %s, got %+v", res.CreatedEventID, diags)
		}
	})

	t.Run("parallel fifths, octaves, and voice crossing", func(t *testing.T) {
		s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sess := session.NewFromScore(s)
		putSATBNotes(t, sess, 0, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepG, Octave: 4}, q}, {note.Pitch{Step: note.StepA, Octave: 4}, q}})
		putSATBNotes(t, sess, 3, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepC, Octave: 3}, q}, {note.Pitch{Step: note.StepD, Octave: 3}, q}})
		diags := linter.Analyze(sess.Snapshot())
		if len(diags) != 1 || diags[0].Code != lint.CodeParallelFifth {
			t.Fatalf("expected 1 PARALLEL_FIFTH, got %+v", diags)
		}

		s2, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sess2 := session.NewFromScore(s2)
		putSATBNotes(t, sess2, 1, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepE, Octave: 4}, q}, {note.Pitch{Step: note.StepF, Octave: 4}, q}})
		putSATBNotes(t, sess2, 2, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepE, Octave: 3}, q}, {note.Pitch{Step: note.StepF, Octave: 3}, q}})
		diags2 := linter.Analyze(sess2.Snapshot())
		if len(diags2) != 1 || diags2[0].Code != lint.CodeParallelOctave {
			t.Fatalf("expected 1 PARALLEL_OCTAVE, got %+v", diags2)
		}

		s3, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sess3 := session.NewFromScore(s3)
		putSATBNotes(t, sess3, 0, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepD, Octave: 4}, q}})
		putSATBNotes(t, sess3, 1, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepF, Octave: 4}, q}})
		diags3 := linter.Analyze(sess3.Snapshot())
		if len(diags3) != 1 || diags3[0].Code != lint.CodeVoiceCrossing {
			t.Fatalf("expected 1 VOICE_CROSSING, got %+v", diags3)
		}
	})

	t.Run("zero false positives (Silence = Good)", func(t *testing.T) {
		type pairVec struct {
			name string
			uP   int
			u    []note.Pitch
			lP   int
			l    []note.Pitch
		}
		vecs := []pairVec{
			{"repeated_chord_p5", 0, []note.Pitch{{Step: note.StepG, Octave: 4}, {Step: note.StepG, Octave: 4}}, 3, []note.Pitch{{Step: note.StepC, Octave: 3}, {Step: note.StepC, Octave: 3}}},
			{"unison_repetition", 0, []note.Pitch{{Step: note.StepG, Octave: 4}, {Step: note.StepG, Octave: 4}}, 1, []note.Pitch{{Step: note.StepG, Octave: 4}, {Step: note.StepG, Octave: 4}}},
			{"contrary_motion_to_p5", 0, []note.Pitch{{Step: note.StepA, Octave: 4}, {Step: note.StepG, Octave: 4}}, 3, []note.Pitch{{Step: note.StepB, Octave: 2}, {Step: note.StepC, Octave: 3}}},
			{"p5_to_diminished_5th", 0, []note.Pitch{{Step: note.StepG, Octave: 4}, {Step: note.StepF, Octave: 4}}, 3, []note.Pitch{{Step: note.StepC, Octave: 3}, {Step: note.StepB, Octave: 2}}},
			{"adjacent_unison_sa", 0, []note.Pitch{{Step: note.StepE, Octave: 4}}, 1, []note.Pitch{{Step: note.StepE, Octave: 4}}},
		}
		for _, tc := range vecs {
			t.Run(tc.name, func(t *testing.T) {
				s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
				sess := session.NewFromScore(s)
				var uNotes, lNotes []struct {
					pitch note.Pitch
					dur   measure.Fraction
				}
				for _, p := range tc.u {
					uNotes = append(uNotes, struct {
						pitch note.Pitch
						dur   measure.Fraction
					}{p, q})
				}
				for _, p := range tc.l {
					lNotes = append(lNotes, struct {
						pitch note.Pitch
						dur   measure.Fraction
					}{p, q})
				}
				putSATBNotes(t, sess, tc.uP, uNotes)
				putSATBNotes(t, sess, tc.lP, lNotes)
				if diags := linter.Analyze(sess.Snapshot()); len(diags) != 0 {
					t.Fatalf("%s emitted unexpected diagnostics: %+v", tc.name, diags)
				}
			})
		}

		// Piano parallel octaves ignored completely.
		sPno, _ := score.NewPreset(score.PresetSATBPiano, score.Config{Measures: 1})
		sessPno := session.NewFromScore(sPno)
		m0 := sPno.MeasureMap[0].MeasureID
		rhV := score.NodeID(sPno.Parts[4].Staves[0].Measures[0].Voices[0].VoiceID)
		lhV := score.NodeID(sPno.Parts[4].Staves[1].Measures[0].Voices[0].VoiceID)
		c5, d5 := note.Pitch{Step: note.StepC, Octave: 5}, note.Pitch{Step: note.StepD, Octave: 5}
		c3, d3 := note.Pitch{Step: note.StepC, Octave: 3}, note.Pitch{Step: note.StepD, Octave: 3}
		_, _ = sessPno.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: rhV, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c5})
		_, _ = sessPno.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: rhV, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &d5})
		_, _ = sessPno.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: lhV, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c3})
		_, _ = sessPno.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: lhV, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &d3})
		if diags := linter.Analyze(sessPno.Snapshot()); len(diags) != 0 {
			t.Fatalf("piano parallel octaves should be ignored, got %+v", diags)
		}
	})

	t.Run("chord tessitura, partial-tie strain, and voice-leading safety (F-04N5)", func(t *testing.T) {
		s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 2})
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		m1 := s.MeasureMap[1].MeasureID
		sv0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		sv1 := score.NodeID(s.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID)
		av0 := score.NodeID(s.Parts[1].Staves[0].Measures[0].Voices[0].VoiceID)
		sSt := s.Parts[0].Staves[0].StaffID

		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		e4 := note.Pitch{Step: note.StepE, Octave: 4}
		g5 := note.Pitch{Step: note.StepG, Octave: 5}
		c7 := note.Pitch{Step: note.StepC, Octave: 7}
		h := measure.MustFraction(1, 2)

		// Soprano bar 0: chord [C4, E4, C7] -> C7 exceeds tessitura high without panic.
		res1, err := sess.Dispatch(score.PutChordCommand{
			MeasureID: m0, VoiceID: sv0, Offset: measure.MustFraction(0, 1), Duration: h, Pitches: []note.Pitch{c4, e4, c7},
		})
		if err != nil {
			t.Fatalf("PutChord soprano bar 0 failed: %v", err)
		}
		// Soprano bar 0 beat 2..4 + bar 1 beat 0..2: G5 partially tied across barline (total G5 dur = 1 >= 3/4 -> TESSITURA_STRAIN).
		res2, err := sess.Dispatch(score.PutChordCommand{
			MeasureID: m0, VoiceID: sv0, Offset: h, Duration: h, Pitches: []note.Pitch{c4, g5},
		})
		if err != nil {
			t.Fatal(err)
		}
		res3, err := sess.Dispatch(score.PutChordCommand{
			MeasureID: m1, VoiceID: sv1, Offset: measure.MustFraction(0, 1), Duration: h, Pitches: []note.Pitch{e4, g5},
		})
		if err != nil {
			t.Fatal(err)
		}
		tp := g5
		if _, err := sess.Dispatch(score.AddSpanCommand{Span: score.Span{
			Kind: score.SpanTie, StaffID: sSt, VoiceSlot: 0,
			StartEventID: score.NodeID(res2.CreatedEventID), EndEventID: score.NodeID(res3.CreatedEventID), TiePitch: &tp,
		}}); err != nil {
			t.Fatal(err)
		}
		// Alto bar 0: G4 crosses above Soprano chord bottom C4 -> VOICE_CROSSING.
		g4 := note.Pitch{Step: note.StepG, Octave: 4}
		if _, err := sess.Dispatch(score.PutEventCommand{
			MeasureID: m0, VoiceID: av0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: h, Pitch: &g4,
		}); err != nil {
			t.Fatal(err)
		}

		diags := linter.Analyze(sess.Snapshot())
		var gotHigh, gotStrain, gotCross bool
		for _, d := range diags {
			if d.Code == lint.CodeTessituraHigh && d.EventIDs[0] == res1.CreatedEventID {
				gotHigh = true
			}
			if d.Code == lint.CodeTessituraStrain && d.EventIDs[0] == res2.CreatedEventID {
				gotStrain = true
			}
			if d.Code == lint.CodeVoiceCrossing {
				gotCross = true
			}
		}
		if !gotHigh || !gotStrain || !gotCross {
			t.Fatalf("expected high=%v strain=%v cross=%v, got diags=%+v", gotHigh, gotStrain, gotCross, diags)
		}
	})
}

func TestChoralLinterSkipsGraceNotes_F02D(t *testing.T) {
	s, err := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
	if err != nil {
		t.Fatal(err)
	}
	sess := session.NewFromScore(s)
	q := measure.MustFraction(1, 4)
	sIDs := putSATBNotes(t, sess, 0, []struct {
		pitch note.Pitch
		dur   measure.Fraction
	}{{note.Pitch{Step: note.StepG, Octave: 4}, q}})
	putSATBNotes(t, sess, 1, []struct {
		pitch note.Pitch
		dur   measure.Fraction
	}{{note.Pitch{Step: note.StepE, Octave: 4}, q}})
	putSATBNotes(t, sess, 2, []struct {
		pitch note.Pitch
		dur   measure.Fraction
	}{{note.Pitch{Step: note.StepC, Octave: 4}, q}})
	putSATBNotes(t, sess, 3, []struct {
		pitch note.Pitch
		dur   measure.Fraction
	}{{note.Pitch{Step: note.StepC, Octave: 3}, q}})

	// Insert an out-of-range low grace note (would trigger tessitura + voice crossing if not skipped).
	snap := sess.Snapshot()
	mID := snap.MeasureMap[0].MeasureID
	sopVID := score.NodeID(snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	lowGrace := note.Pitch{Step: note.StepC, Octave: 2}
	if _, err := sess.Dispatch(score.InsertGraceNoteCommand{
		MeasureID: mID, VoiceID: sopVID, TargetEventID: score.NodeID(sIDs[0]),
		Kind: note.GraceAcciaccatura, Pitch: &lowGrace,
	}); err != nil {
		t.Fatalf("InsertGraceNote failed: %v", err)
	}

	diags := (lint.ChoralLinter{}).Analyze(sess.Snapshot())
	if len(diags) != 0 {
		t.Fatalf("F-02D: expected 0 diagnostics for grace note, got %+v", diags)
	}
}

func TestChoralLinterSkipsInstrumentsAndShiftsTransposedVocal(t *testing.T) {
	linter := lint.ChoralLinter{}

	// 1. Violin + Cello in parallel octaves/fifths must emit 0 diagnostics.
	sq, err := score.NewPreset(score.PresetStringQuartet, score.Config{Measures: 1})
	if err != nil {
		t.Fatal(err)
	}
	sessSQ := session.NewFromScore(sq)
	q := measure.MustFraction(1, 4)
	m0 := sq.MeasureMap[0].MeasureID
	vlnV := score.NodeID(sq.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	vcV := score.NodeID(sq.Parts[3].Staves[0].Measures[0].Voices[0].VoiceID)
	c5, d5 := note.Pitch{Step: note.StepC, Octave: 5}, note.Pitch{Step: note.StepD, Octave: 5}
	c3, d3 := note.Pitch{Step: note.StepC, Octave: 3}, note.Pitch{Step: note.StepD, Octave: 3}
	_, _ = sessSQ.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vlnV, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c5})
	_, _ = sessSQ.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vlnV, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &d5})
	_, _ = sessSQ.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vcV, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c3})
	_, _ = sessSQ.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vcV, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &d3})
	if diags := linter.Analyze(sessSQ.Snapshot()); len(diags) != 0 {
		t.Fatalf("expected 0 lint diagnostics for violin+cello parallel octaves, got %+v", diags)
	}

	// 2. Transposed soprano (-1, -2, 0): written A5 (MIDI 81) sounds G5 (MIDI 79), tied across 1/2+1/2 -> TESSITURA_STRAIN (not TESSITURA_HIGH).
	satb, err := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 2})
	if err != nil {
		t.Fatal(err)
	}
	sess := session.NewFromScore(satb)
	bb := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
	if _, err := sess.Dispatch(score.SetPartTranspositionCommand{PartID: satb.Parts[0].PartID, Transpose: bb}); err != nil {
		t.Fatal(err)
	}
	mBar0 := satb.MeasureMap[0].MeasureID
	mBar1 := satb.MeasureMap[1].MeasureID
	sSt := satb.Parts[0].Staves[0].StaffID
	sv0 := score.NodeID(satb.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	sv1 := score.NodeID(satb.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID)
	h := measure.MustFraction(1, 2)
	a5 := note.Pitch{Step: note.StepA, Octave: 5}
	r1, err := sess.Dispatch(score.PutEventCommand{MeasureID: mBar0, VoiceID: sv0, Offset: h, Kind: note.KindNote, Duration: h, Pitch: &a5})
	if err != nil {
		t.Fatal(err)
	}
	r2, err := sess.Dispatch(score.PutEventCommand{MeasureID: mBar1, VoiceID: sv1, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: h, Pitch: &a5})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Dispatch(score.AddSpanCommand{Span: score.Span{
		Kind: score.SpanTie, StaffID: sSt, VoiceSlot: 0,
		StartEventID: score.NodeID(r1.CreatedEventID), EndEventID: score.NodeID(r2.CreatedEventID),
	}}); err != nil {
		t.Fatal(err)
	}
	diags := linter.Analyze(sess.Snapshot())
	if len(diags) != 1 || diags[0].Code != lint.CodeTessituraStrain {
		t.Fatalf("expected single TESSITURA_STRAIN on sounding G5 (tied written A5 in Bb), got %+v", diags)
	}
}

func BenchmarkLint(b *testing.B) {
	s, _ := score.NewPreset(score.PresetSATBPiano, score.Config{Measures: 16})
	sess := session.NewFromScore(s)
	q := measure.MustFraction(1, 4)
	chord := []note.Pitch{
		{Step: note.StepG, Octave: 4},
		{Step: note.StepE, Octave: 4},
		{Step: note.StepC, Octave: 4},
		{Step: note.StepC, Octave: 3},
	}
	for mIdx := range s.MeasureMap {
		mID := s.MeasureMap[mIdx].MeasureID
		for pIdx := 0; pIdx < 4; pIdx++ {
			vID := score.NodeID(s.Parts[pIdx].Staves[0].Measures[mIdx].Voices[0].VoiceID)
			for beat := int64(0); beat < 4; beat++ {
				p := chord[pIdx]
				_, _ = sess.Dispatch(score.PutEventCommand{
					MeasureID: mID, VoiceID: vID, Offset: measure.MustFraction(beat, 4), Kind: note.KindNote, Duration: q, Pitch: &p,
				})
			}
		}
	}
	snap := sess.Snapshot()
	linter := lint.ChoralLinter{}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = linter.Analyze(snap)
	}
}
