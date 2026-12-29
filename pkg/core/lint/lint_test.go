package lint_test

import (
	"encoding/json"
	"errors"
	"strings"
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

func TestRulePackRegistryAndBuiltIns(t *testing.T) {
	reg := lint.DefaultRulePackRegistry()
	list := reg.List()
	wantOrder := []string{lint.PackIDChoral, lint.PackIDStrings, lint.PackIDKeyboard, lint.PackIDNone}
	if len(list) != len(wantOrder) {
		t.Fatalf("expected %d built-in packs, got %d", len(wantOrder), len(list))
	}
	for i, wantID := range wantOrder {
		if list[i].ID != wantID || !list[i].IsBuiltIn() {
			t.Fatalf("slot %d: expected built-in %q, got %+v", i, wantID, list[i])
		}
		if err := list[i].Validate(); err != nil {
			t.Fatalf("summary %q invalid: %v", wantID, err)
		}
	}

	choral, ok := reg.Get(lint.PackIDChoral)
	if !ok || !choral.BuiltIn || !choral.VoiceLeading.ParallelFifths || !choral.VoiceLeading.ParallelOctaves || !choral.VoiceLeading.VoiceCrossing {
		t.Fatalf("unexpected choral pack: ok=%v pack=%+v", ok, choral)
	}
	if sop, ok := choral.RangeFor(score.RoleSoprano); !ok || sop.MinMIDI != 60 || sop.MaxMIDI != 79 || sop.StrainMIDI == nil || *sop.StrainMIDI != 79 || sop.EffectiveStrainDuration().String() != "3/4" {
		t.Fatalf("unexpected choral soprano range: %+v", sop)
	}
	if ten, ok := choral.RangeFor(score.RoleTenor); !ok || ten.MinMIDI != 48 || ten.MaxMIDI != 67 || ten.StrainMIDI == nil || *ten.StrainMIDI != 67 || ten.EffectiveStrainDuration().String() != "3/4" {
		t.Fatalf("unexpected choral tenor range: %+v", ten)
	}

	stringsPack, ok := reg.Get(lint.PackIDStrings)
	if !ok || !stringsPack.BuiltIn || !stringsPack.VoiceLeading.HasChecks() || len(stringsPack.Ranges) != 3 {
		t.Fatalf("unexpected strings pack: ok=%v pack=%+v", ok, stringsPack)
	}
	if vln, _ := stringsPack.RangeFor(score.RoleViolin); vln.MinMIDI != 55 || vln.MaxMIDI != 100 {
		t.Fatalf("unexpected violin range: %+v", vln)
	}
	if vc, _ := stringsPack.RangeFor(score.RoleCello); vc.MinMIDI != 36 || vc.MaxMIDI != 76 {
		t.Fatalf("unexpected cello range: %+v", vc)
	}

	kbdPack, ok := reg.Get(lint.PackIDKeyboard)
	if !ok || !kbdPack.BuiltIn || kbdPack.VoiceLeading.HasChecks() || len(kbdPack.Ranges) != 2 {
		t.Fatalf("unexpected keyboard pack: ok=%v pack=%+v", ok, kbdPack)
	}
	nonePack, ok := reg.Get(lint.PackIDNone)
	if !ok || !nonePack.BuiltIn || !nonePack.IsDisabled() || len(nonePack.Ranges) != 0 {
		t.Fatalf("unexpected none pack: ok=%v pack=%+v", ok, nonePack)
	}

	// Defensive cloning: mutating returned copy must not affect registry.
	choral.Name = "mutated"
	choral.Ranges[score.RoleSoprano] = lint.PartRangeRule{MinMIDI: 1, MaxMIDI: 2}
	choral.VoiceLeading.RoleOrder[0] = score.RoleBass
	choralAgain, _ := reg.Get(lint.PackIDChoral)
	if choralAgain.Name == "mutated" || choralAgain.Ranges[score.RoleSoprano].MinMIDI != 60 || choralAgain.VoiceLeading.RoleOrder[0] != score.RoleSoprano {
		t.Fatalf("registry clone mutated: %+v", choralAgain)
	}

	// Diagnostic JSON stamping for choral and strings.
	s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
	sess := session.NewFromScore(s)
	putSATBNotes(t, sess, 0, []struct {
		pitch note.Pitch
		dur   measure.Fraction
	}{{note.Pitch{Step: note.StepA, Octave: 5}, measure.MustFraction(1, 4)}})
	diags := lint.AnalyzeWithPack(sess.Snapshot(), choralAgain)
	if len(diags) != 1 || diags[0].RulePackID != lint.PackIDChoral {
		t.Fatalf("expected rulePackId=choral, got %+v", diags)
	}
	raw, err := json.Marshal(diags)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), `"rulePackId":"choral"`) {
		t.Fatalf("missing rulePackId JSON field: %s", string(raw))
	}
}

func TestAnalyzeWithPackMultiEnsembleAndEdgeCases(t *testing.T) {
	reg := lint.DefaultRulePackRegistry()
	choral, _ := reg.Get(lint.PackIDChoral)
	stringsPack, _ := reg.Get(lint.PackIDStrings)
	kbdPack, _ := reg.Get(lint.PackIDKeyboard)
	nonePack, _ := reg.Get(lint.PackIDNone)
	q := measure.MustFraction(1, 4)

	t.Run("strings duplicate violin role and cello low", func(t *testing.T) {
		sq, err := score.NewPreset(score.PresetStringQuartet, score.Config{Measures: 1})
		if err != nil {
			t.Fatal(err)
		}
		sess := session.NewFromScore(sq)
		m0 := sq.MeasureMap[0].MeasureID
		vln1 := score.NodeID(sq.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		vln2 := score.NodeID(sq.Parts[1].Staves[0].Measures[0].Voices[0].VoiceID)
		vc := score.NodeID(sq.Parts[3].Staves[0].Measures[0].Voices[0].VoiceID)
		g5, a5 := note.Pitch{Step: note.StepG, Octave: 5}, note.Pitch{Step: note.StepA, Octave: 5}
		c5, d5 := note.Pitch{Step: note.StepC, Octave: 5}, note.Pitch{Step: note.StepD, Octave: 5}
		b1 := note.Pitch{Step: note.StepB, Octave: 1} // MIDI 35 < 36
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vln1, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &g5})
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vln1, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &a5})
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vln2, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c5})
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vln2, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &d5})
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: vc, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &b1})

		if diags := lint.AnalyzeWithPack(sess.Snapshot(), choral); len(diags) != 0 {
			t.Fatalf("choral should emit 0 diagnostics on string quartet, got %+v", diags)
		}
		diags := lint.AnalyzeWithPack(sess.Snapshot(), stringsPack)
		var gotP5, gotLow bool
		for _, d := range diags {
			if d.RulePackID != lint.PackIDStrings {
				t.Fatalf("expected rulePackId=strings, got %+v", d)
			}
			if d.Code == lint.CodeParallelFifth {
				gotP5 = true
			}
			if d.Code == lint.CodeTessituraLow && d.PartIDs[0] == string(sq.Parts[3].PartID) {
				gotLow = true
			}
		}
		if !gotP5 || !gotLow {
			t.Fatalf("expected parallel fifth (Vln I/II) and cello low, got %+v", diags)
		}
		raw, _ := json.Marshal(diags)
		if !strings.Contains(string(raw), `"rulePackId":"strings"`) {
			t.Fatalf("expected strings rulePackId in JSON: %s", string(raw))
		}
	})

	t.Run("ssaattbb 8-voice divisi separate tracks", func(t *testing.T) {
		s, err := score.NewPreset(score.PresetSSAATTBBChoir, score.Config{Measures: 1})
		if err != nil {
			t.Fatal(err)
		}
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		s1V := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		s2V := score.NodeID(s.Parts[1].Staves[0].Measures[0].Voices[0].VoiceID)
		g5, a5 := note.Pitch{Step: note.StepG, Octave: 5}, note.Pitch{Step: note.StepA, Octave: 5}
		c5, d5 := note.Pitch{Step: note.StepC, Octave: 5}, note.Pitch{Step: note.StepD, Octave: 5}
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: s1V, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &g5})
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: s1V, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &a5})
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: s2V, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c5})
		_, _ = sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: s2V, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &d5})
		diags := lint.AnalyzeWithPack(sess.Snapshot(), choral)
		var gotP5 bool
		for _, d := range diags {
			if d.Code == lint.CodeParallelFifth {
				gotP5 = true
			}
		}
		if !gotP5 {
			t.Fatalf("expected parallel fifth between S1 and S2 divisi tracks, got %+v", diags)
		}
	})

	t.Run("keyboard scans staff 1 and suppresses voice leading", func(t *testing.T) {
		s, err := score.NewPreset(score.PresetSATBPiano, score.Config{Measures: 1})
		if err != nil {
			t.Fatal(err)
		}
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		rhV := score.NodeID(s.Parts[4].Staves[0].Measures[0].Voices[0].VoiceID)
		lhV := score.NodeID(s.Parts[4].Staves[1].Measures[0].Voices[0].VoiceID)
		c5, g5 := note.Pitch{Step: note.StepC, Octave: 5}, note.Pitch{Step: note.StepG, Octave: 5}
		d5, a5 := note.Pitch{Step: note.StepD, Octave: 5}, note.Pitch{Step: note.StepA, Octave: 5}
		a0 := note.Pitch{Step: note.StepA, Octave: 0} // MIDI 21 (lowest valid PutEvent pitch)
		if _, err := sess.Dispatch(score.PutChordCommand{MeasureID: m0, VoiceID: rhV, Offset: measure.MustFraction(0, 1), Duration: q, Pitches: []note.Pitch{c5, g5}}); err != nil {
			t.Fatal(err)
		}
		if _, err := sess.Dispatch(score.PutChordCommand{MeasureID: m0, VoiceID: rhV, Offset: q, Duration: q, Pitches: []note.Pitch{d5, a5}}); err != nil {
			t.Fatal(err)
		}
		if _, err := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: lhV, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &a0}); err != nil {
			t.Fatal(err)
		}
		// Valid A0 (21) on staff 1 with parallel fifths on staff 0 -> 0 diagnostics under keyboard.
		if diags := lint.AnalyzeWithPack(sess.Snapshot(), kbdPack); len(diags) != 0 {
			t.Fatalf("expected 0 keyboard diagnostics for valid A0 + staff 0 parallel fifths, got %+v", diags)
		}
		// Snapshot mutation to MIDI 20 (G#0) on staff 1 -> 1 TESSITURA_LOW, 0 voice-leading diagnostics.
		snap := sess.Snapshot().Clone()
		gSharp0 := note.Pitch{Step: note.StepG, Alter: 1, Octave: 0}
		snap.Parts[4].Staves[1].Measures[0].Voices[0].Events[0].Pitch = &gSharp0
		diags := lint.AnalyzeWithPack(snap, kbdPack)
		if len(diags) != 1 || diags[0].Code != lint.CodeTessituraLow || diags[0].RulePackID != lint.PackIDKeyboard {
			t.Fatalf("expected exactly 1 keyboard TESSITURA_LOW on staff 1, got %+v", diags)
		}
		// Command-dispatched staff 1 scan with a custom piano range pack (minMidi=48).
		customKbd, err := lint.ParseRulePackJSON([]byte(`{"id":"kbd-tight","ranges":{"piano":{"minMidi":48,"maxMidi":84}},"voiceLeading":{"parallelFifths":false,"parallelOctaves":false,"voiceCrossing":false}}`))
		if err != nil {
			t.Fatal(err)
		}
		diagsCustom := lint.AnalyzeWithPack(sess.Snapshot(), customKbd)
		if len(diagsCustom) != 1 || diagsCustom[0].Code != lint.CodeTessituraLow || diagsCustom[0].RulePackID != "kbd-tight" {
			t.Fatalf("expected 1 custom keyboard TESSITURA_LOW on staff 1 A0, got %+v", diagsCustom)
		}
	})

	t.Run("none pack returns non-nil empty slice", func(t *testing.T) {
		s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sess := session.NewFromScore(s)
		putSATBNotes(t, sess, 0, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepC, Octave: 7}, q}})
		diags := lint.AnalyzeWithPack(sess.Snapshot(), nonePack)
		if diags == nil || len(diags) != 0 {
			t.Fatalf("expected non-nil empty slice, got %#v", diags)
		}
		raw, _ := json.Marshal(diags)
		if string(raw) != "[]" {
			t.Fatalf("expected JSON [], got %s", string(raw))
		}
	})

	t.Run("multi-pitch chord deduplication keeps extremes and unique IDs", func(t *testing.T) {
		s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		sv0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		// MIDI 81 (A5), 83 (B5), 84 (C6)
		_, err := sess.Dispatch(score.PutChordCommand{
			MeasureID: m0, VoiceID: sv0, Offset: measure.MustFraction(0, 1), Duration: q,
			Pitches: []note.Pitch{{Step: note.StepA, Octave: 5}, {Step: note.StepB, Octave: 5}, {Step: note.StepC, Octave: 6}},
		})
		if err != nil {
			t.Fatal(err)
		}
		diags := lint.AnalyzeWithPack(sess.Snapshot(), choral)
		if len(diags) != 1 || diags[0].Code != lint.CodeTessituraHigh || !strings.Contains(diags[0].Message, "84") {
			t.Fatalf("expected 1 deduplicated TESSITURA_HIGH citing MIDI 84, got %+v", diags)
		}

		// Both low (57, 58) and high (81, 84) in a single chord -> 1 low (57) + 1 high (84), unique IDs.
		s2, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sess2 := session.NewFromScore(s2)
		m0b := s2.MeasureMap[0].MeasureID
		sv0b := score.NodeID(s2.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		_, err = sess2.Dispatch(score.PutChordCommand{
			MeasureID: m0b, VoiceID: sv0b, Offset: measure.MustFraction(0, 1), Duration: q,
			Pitches: []note.Pitch{
				{Step: note.StepA, Octave: 3}, {Step: note.StepB, Alter: -1, Octave: 3},
				{Step: note.StepA, Octave: 5}, {Step: note.StepC, Octave: 6},
			},
		})
		if err != nil {
			t.Fatal(err)
		}
		diags2 := lint.AnalyzeWithPack(sess2.Snapshot(), choral)
		if len(diags2) != 2 || diags2[0].ID == diags2[1].ID {
			t.Fatalf("expected 2 unique diagnostics, got %+v", diags2)
		}
	})

	t.Run("inclusive boundaries, transposition, and custom strainDuration", func(t *testing.T) {
		s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sess := session.NewFromScore(s)
		putSATBNotes(t, sess, 0, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{
			{note.Pitch{Step: note.StepC, Octave: 4}, q}, // MIDI 60 inclusive
			{note.Pitch{Step: note.StepG, Octave: 5}, q}, // MIDI 79 inclusive
		})
		if diags := lint.AnalyzeWithPack(sess.Snapshot(), choral); len(diags) != 0 {
			t.Fatalf("inclusive bounds 60/79 should emit 0 diags, got %+v", diags)
		}

		// Written F5 (77) transposed +4 semitones -> sounding A5 (81) -> TESSITURA_HIGH.
		sT, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sessT := session.NewFromScore(sT)
		shift := &score.PartTransposition{Diatonic: 2, Chromatic: 4, OctaveChange: 0}
		if _, err := sessT.Dispatch(score.SetPartTranspositionCommand{PartID: sT.Parts[0].PartID, Transpose: shift}); err != nil {
			t.Fatal(err)
		}
		putSATBNotes(t, sessT, 0, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepF, Octave: 5}, q}})
		diagsT := lint.AnalyzeWithPack(sessT.Snapshot(), choral)
		if len(diagsT) != 1 || diagsT[0].Code != lint.CodeTessituraHigh || !strings.Contains(diagsT[0].Message, "81") {
			t.Fatalf("expected sounding MIDI 81 TESSITURA_HIGH, got %+v", diagsT)
		}

		// Custom strain threshold 2/4 reduced to 1/2.
		custom, err := lint.ParseRulePackJSON([]byte(`{
			"id": "custom-strain-2-4",
			"name": "",
			"ranges": {"soprano": {"minMidi": 60, "maxMidi": 76, "strainMidi": 74, "strainDuration": {"num": 2, "den": 4}}},
			"voiceLeading": {"parallelFifths": false, "parallelOctaves": false, "voiceCrossing": false}
		}`))
		if err != nil {
			t.Fatal(err)
		}
		sC, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
		sessC := session.NewFromScore(sC)
		putSATBNotes(t, sessC, 0, []struct {
			pitch note.Pitch
			dur   measure.Fraction
		}{{note.Pitch{Step: note.StepE, Alter: -1, Octave: 5}, measure.MustFraction(1, 2)}}) // Eb5 = 75
		diagsC := custom.Analyze(sessC.Snapshot())
		if len(diagsC) != 1 || diagsC[0].Code != lint.CodeTessituraStrain || !strings.Contains(diagsC[0].Message, " >= 1/2") {
			t.Fatalf("expected TESSITURA_STRAIN >= 1/2, got %+v", diagsC)
		}
	})
}

func TestParseRulePackJSON(t *testing.T) {
	t.Run("valid normalization and boundaries", func(t *testing.T) {
		pack, err := lint.ParseRulePackJSON([]byte(`{
			"id": "custom-strain-2-4",
			"name": "",
			"builtIn": true,
			"ranges": {"soprano": {"minMidi": 60, "maxMidi": 76, "strainMidi": 74, "strainDuration": {"num": 2, "den": 4}}},
			"voiceLeading": {"parallelFifths": true, "parallelOctaves": true, "voiceCrossing": true, "roleOrder": ["soprano"]}
		}`))
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if pack.BuiltIn || pack.Name != "custom-strain-2-4" {
			t.Fatalf("unexpected normalization: %+v", pack)
		}
		if sd := pack.Ranges[score.RoleSoprano].EffectiveStrainDuration(); sd.Num != 1 || sd.Den != 2 {
			t.Fatalf("expected reduced 1/2 strainDuration, got %+v", sd)
		}

		neg, err := lint.ParseRulePackJSON([]byte(`{"id":"neg-strain","ranges":{"soprano":{"minMidi":60,"maxMidi":64,"strainMidi":-1}},"voiceLeading":{}}`))
		if err != nil || neg.BuiltIn || neg.Ranges[score.RoleSoprano].StrainMIDI != nil {
			t.Fatalf("expected nil strainMidi and builtIn=false, got err=%v pack=%+v", err, neg)
		}

		// Exact 64-char ID passes.
		id64 := strings.Repeat("a", lint.MaxRulePackIDLen)
		if _, err := lint.ParseRulePackJSON([]byte(`{"id":"` + id64 + `"}`)); err != nil {
			t.Fatalf("exact 64-char ID failed: %v", err)
		}

		// Exact 65536-byte valid JSON passes.
		base := `{"id":"ok-size","ranges":{},"voiceLeading":{}}`
		padded := base + strings.Repeat(" ", lint.MaxRulePackJSONBytes-len(base))
		if len(padded) != lint.MaxRulePackJSONBytes {
			t.Fatalf("bad padding length %d", len(padded))
		}
		if _, err := lint.ParseRulePackJSON([]byte(padded)); err != nil {
			t.Fatalf("exact 65536-byte payload failed: %v", err)
		}
	})

	// Build 33-range payload (over MaxRulePackRanges=32).
	var b strings.Builder
	b.WriteString(`{"id":"too-many","ranges":{`)
	for i := 0; i < 33; i++ {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(`"r` + string(rune('a'+i%26)) + string(rune('0'+i/26)) + `":{"minMidi":60,"maxMidi":72}`)
	}
	b.WriteString(`}}`)

	cases := []struct {
		name     string
		payload  string
		wantCode score.DomainErrorCode
	}{
		{"empty", "   ", score.ErrInvalidScore},
		{"over_64k", `{"id":"x"}` + strings.Repeat(" ", lint.MaxRulePackJSONBytes), score.ErrPayloadTooLarge},
		{"malformed", "{not json", score.ErrInvalidScore},
		{"non_object_root", "[]", score.ErrInvalidScore},
		{"trailing_garbage", `{"id":"ok"}{}`, score.ErrInvalidScore},
		{"unknown_field_root", `{"id":"ok","foo":123}`, score.ErrInvalidScore},
		{"unknown_field_range", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":72,"extra":1}}}`, score.ErrInvalidScore},
		{"dup_key_root", `{"id":"a","id":"b"}`, score.ErrInvalidScore},
		{"dup_key_nested", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":72},"soprano":{"minMidi":61,"maxMidi":73}}}`, score.ErrInvalidScore},
		{"empty_id", `{"id":""}`, score.ErrInvalidTarget},
		{"padded_id", `{"id":" my-pack "}`, score.ErrInvalidTarget},
		{"long_id_65", `{"id":"` + strings.Repeat("a", 65) + `"}`, score.ErrInvalidTarget},
		{"bad_id_char", `{"id":"bad/id spaces!"}`, score.ErrInvalidTarget},
		{"long_name_129", `{"id":"ok","name":"` + strings.Repeat("n", 129) + `"}`, score.ErrOutOfRange},
		{"long_desc_513", `{"id":"ok","description":"` + strings.Repeat("d", 513) + `"}`, score.ErrOutOfRange},
		{"too_many_ranges", b.String(), score.ErrOutOfRange},
		{"bad_role", `{"id":"ok","ranges":{"kazoo":{"minMidi":60,"maxMidi":72}}}`, score.ErrInvalidTarget},
		{"midi_low", `{"id":"ok","ranges":{"soprano":{"minMidi":-1,"maxMidi":72}}}`, score.ErrOutOfRange},
		{"midi_high", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":128}}}`, score.ErrOutOfRange},
		{"midi_inverted", `{"id":"ok","ranges":{"soprano":{"minMidi":72,"maxMidi":60}}}`, score.ErrOutOfRange},
		{"strain_below_min", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":79,"strainMidi":59}}}`, score.ErrOutOfRange},
		{"strain_above_max", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":79,"strainMidi":80}}}`, score.ErrOutOfRange},
		{"strain_below_neg1", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":79,"strainMidi":-2}}}`, score.ErrOutOfRange},
		{"strain_dur_zero_den", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":79,"strainDuration":{"num":3,"den":0}}}}`, score.ErrInvalidDuration},
		{"strain_dur_neg_num", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":79,"strainDuration":{"num":-1,"den":4}}}}`, score.ErrInvalidDuration},
		{"strain_dur_zero_num", `{"id":"ok","ranges":{"soprano":{"minMidi":60,"maxMidi":79,"strainDuration":{"num":0,"den":4}}}}`, score.ErrInvalidDuration},
		{"role_order_invalid", `{"id":"ok","voiceLeading":{"roleOrder":["kazoo"]}}`, score.ErrInvalidTarget},
		{"role_order_dup", `{"id":"ok","voiceLeading":{"roleOrder":["soprano","soprano"]}}`, score.ErrInvalidTarget},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := lint.ParseRulePackJSON([]byte(tc.payload))
			var domErr *score.DomainError
			if !errors.As(err, &domErr) {
				t.Fatalf("expected *score.DomainError(%s), got %T (%v)", tc.wantCode, err, err)
			}
			if domErr.Code != tc.wantCode {
				t.Fatalf("expected code %s, got %s (%s)", tc.wantCode, domErr.Code, domErr.Message)
			}
		})
	}
}
