package dsl_test

import (
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/dsl"
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func TestDslParserAndLyricStrip(t *testing.T) {
	parser := dsl.DslParser{}

	t.Run("abs pitch with sticky duration and barline", func(t *testing.T) {
		s := score.New(score.Config{Measures: 2})
		sess := session.NewFromScore(s)
		req := dsl.ParseRequest{
			Input:     "g4:8 g | a:4 b:4.",
			Mode:      "auto",
			StaffID:   s.Parts[0].Staves[0].StaffID,
			MeasureID: s.MeasureMap[0].MeasureID,
			VoiceID:   score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID),
			Offset:    measure.MustFraction(0, 1),
		}
		batch, err := parser.Parse(sess.Snapshot(), req)
		if err != nil {
			t.Fatalf("Parse failed: %v", err)
		}
		if _, err := sess.Dispatch(batch); err != nil {
			t.Fatalf("Dispatch(batch) failed: %v", err)
		}
		snap := sess.Snapshot()
		bar0 := snap.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if bar0[0].Pitch.MIDI() != 67 || !bar0[0].Duration.Equal(measure.MustFraction(1, 8)) ||
			bar0[1].Pitch.MIDI() != 67 || !bar0[1].Duration.Equal(measure.MustFraction(1, 8)) {
			t.Fatalf("unexpected bar0 events: %+v", bar0)
		}
		bar1 := snap.Parts[0].Staves[0].Measures[1].Voices[0].Events
		if bar1[0].Pitch.Step != note.StepA || !bar1[0].Duration.Equal(measure.MustFraction(1, 4)) ||
			bar1[1].Pitch.Step != note.StepB || !bar1[1].Duration.Equal(measure.MustFraction(3, 8)) {
			t.Fatalf("unexpected bar1 events: %+v", bar1)
		}
		if _, err := sess.Undo(); err != nil {
			t.Fatalf("Undo failed: %v", err)
		}
		if sess.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events[0].IsNote() {
			t.Fatalf("1-step undo did not revert DSL batch")
		}
	})

	t.Run("scale degrees in Eb major with dynamic and tie", func(t *testing.T) {
		s := score.New(score.Config{
			Measures:     1,
			KeySignature: note.KeySignature{Fifths: -3, Mode: "major"},
		})
		sess := session.NewFromScore(s)
		batch, err := parser.Parse(sess.Snapshot(), dsl.ParseRequest{
			Input:     "@mf 3:2~ 3:4 r:4",
			Mode:      "note",
			StaffID:   s.Parts[0].Staves[0].StaffID,
			MeasureID: s.MeasureMap[0].MeasureID,
			VoiceID:   score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID),
			Offset:    measure.MustFraction(0, 1),
		})
		if err != nil {
			t.Fatalf("Parse failed: %v", err)
		}
		if _, err := sess.Dispatch(batch); err != nil {
			t.Fatalf("Dispatch failed: %v", err)
		}
		snap := sess.Snapshot()
		evs := snap.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if evs[0].Pitch.MIDI() != 67 || evs[1].Pitch.MIDI() != 67 || !evs[2].IsRest() {
			t.Fatalf("unexpected Eb major scale degree events: %+v", evs)
		}
		if len(snap.Spans) != 2 {
			t.Fatalf("expected 1 dynamic + 1 tie span, got %+v", snap.Spans)
		}
	})

	t.Run("lyric strip skips rests and tied continuations", func(t *testing.T) {
		s := score.New(score.Config{Measures: 2})
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		m1 := s.MeasureMap[1].MeasureID
		v1 := score.NodeID(s.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID)
		stID := s.Parts[0].Staves[0].StaffID
		g4 := note.Pitch{Step: note.StepG, Octave: 4}
		q := measure.MustFraction(1, 4)

		r1, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &g4})
		// offset 1/4 left as Rest
		r3, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(1, 2), Kind: note.KindNote, Duration: q, Pitch: &g4})
		r4, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(3, 4), Kind: note.KindNote, Duration: q, Pitch: &g4})
		_, _ = sess.Dispatch(score.AddSpanCommand{Span: score.Span{
			Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0,
			StartEventID: score.NodeID(r3.CreatedEventID), EndEventID: score.NodeID(r4.CreatedEventID),
		}})
		r5, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m1, VoiceID: v1, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &g4})
		r6, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m1, VoiceID: v1, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &g4})

		batch, err := parser.Parse(sess.Snapshot(), dsl.ParseRequest{
			Input:     "L: A-bide with me;",
			Mode:      "auto",
			StaffID:   stID,
			MeasureID: m0,
			VoiceID:   v0,
			Offset:    measure.MustFraction(0, 1),
		})
		if err != nil {
			t.Fatalf("lyric Parse failed: %v", err)
		}
		if _, err := sess.Dispatch(batch); err != nil {
			t.Fatalf("lyric Dispatch failed: %v", err)
		}
		snap := sess.Snapshot()
		findLyrics := func(id string) []note.Lyric {
			_, _, mi, vi, ei, _ := snap.FindEventLocation(score.NodeID(id))
			return snap.Parts[0].Staves[0].Measures[mi].Voices[vi].Events[ei].Lyrics
		}
		if l1 := findLyrics(r1.CreatedEventID); len(l1) != 1 || l1[0].Text != "A" || l1[0].Syllabic != note.SyllabicBegin {
			t.Fatalf("unexpected r1 lyrics: %+v", l1)
		}
		if l3 := findLyrics(r3.CreatedEventID); len(l3) != 1 || l3[0].Text != "bide" || l3[0].Syllabic != note.SyllabicEnd {
			t.Fatalf("unexpected r3 lyrics: %+v", l3)
		}
		if l4 := findLyrics(r4.CreatedEventID); len(l4) != 0 {
			t.Fatalf("tied continuation r4 must have 0 lyrics, got %+v", l4)
		}
		if l5 := findLyrics(r5.CreatedEventID); len(l5) != 1 || l5[0].Text != "with" {
			t.Fatalf("unexpected r5 lyrics: %+v", l5)
		}
		if l6 := findLyrics(r6.CreatedEventID); len(l6) != 1 || l6[0].Text != "me;" {
			t.Fatalf("unexpected r6 lyrics: %+v", l6)
		}
	})

	t.Run("syntax error leaves zero mutation and exact column", func(t *testing.T) {
		s := score.New(score.Config{Measures: 1})
		before, _ := score.EncodeJSON(s)
		for _, tc := range []struct {
			input   string
			wantCol int
			wantTok string
		}{
			{"g4:3 a4:4", 4, "g4:3"},
			{"@ultra c4:4", 1, "@ultra"},
			{"@rfz c4:4", 1, "@rfz"},
		} {
			_, err := parser.Parse(s, dsl.ParseRequest{
				Input:     tc.input,
				Mode:      "note",
				StaffID:   s.Parts[0].Staves[0].StaffID,
				MeasureID: s.MeasureMap[0].MeasureID,
				VoiceID:   score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID),
				Offset:    measure.MustFraction(0, 1),
			})
			var synErr *dsl.SyntaxError
			if !errors.As(err, &synErr) || synErr.Column != tc.wantCol || synErr.Token != tc.wantTok {
				t.Fatalf("input %q: got err=%v, want col=%d tok=%q", tc.input, err, tc.wantCol, tc.wantTok)
			}
		}
		after, _ := score.EncodeJSON(s)
		if string(before) != string(after) {
			t.Fatalf("Score mutated on failed DSL parse")
		}
	})

	t.Run("lyric strip targets chords and partially-tied chords, skipping fully-tied", func(t *testing.T) {
		s := score.New(score.Config{Measures: 1})
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		stID := s.Parts[0].Staves[0].StaffID
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		e4 := note.Pitch{Step: note.StepE, Octave: 4}
		g4 := note.Pitch{Step: note.StepG, Octave: 4}
		q := measure.MustFraction(1, 4)

		r1, _ := sess.Dispatch(score.PutChordCommand{MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1), Duration: q, Pitches: []note.Pitch{c4, e4}})
		r2, _ := sess.Dispatch(score.PutChordCommand{MeasureID: m0, VoiceID: v0, Offset: q, Duration: q, Pitches: []note.Pitch{c4, e4}})
		r3, _ := sess.Dispatch(score.PutChordCommand{MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(1, 2), Duration: q, Pitches: []note.Pitch{c4, g4}})
		// Tie both C4 and E4 into r2 (fully tied -> skip), and only C4 into r3 (partially tied -> keep).
		tpC, tpE := c4, e4
		for _, sp := range []score.Span{
			{Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: score.NodeID(r1.CreatedEventID), EndEventID: score.NodeID(r2.CreatedEventID), TiePitch: &tpC},
			{Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: score.NodeID(r1.CreatedEventID), EndEventID: score.NodeID(r2.CreatedEventID), TiePitch: &tpE},
			{Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: score.NodeID(r2.CreatedEventID), EndEventID: score.NodeID(r3.CreatedEventID), TiePitch: &tpC},
		} {
			if _, err := sess.Dispatch(score.AddSpanCommand{Span: sp}); err != nil {
				t.Fatalf("AddSpan failed: %v", err)
			}
		}

		batch, err := parser.Parse(sess.Snapshot(), dsl.ParseRequest{
			Input: "L: One Two", Mode: "auto", StaffID: stID, MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1),
		})
		if err != nil {
			t.Fatalf("lyric strip on chords failed: %v", err)
		}
		if _, err := sess.Dispatch(batch); err != nil {
			t.Fatalf("Dispatch failed: %v", err)
		}
		snap := sess.Snapshot()
		findLyrics := func(id string) []note.Lyric {
			_, _, mi, vi, ei, _ := snap.FindEventLocation(score.NodeID(id))
			return snap.Parts[0].Staves[0].Measures[mi].Voices[vi].Events[ei].Lyrics
		}
		if l1 := findLyrics(r1.CreatedEventID); len(l1) != 1 || l1[0].Text != "One" {
			t.Fatalf("expected r1='One', got %+v", l1)
		}
		if l2 := findLyrics(r2.CreatedEventID); len(l2) != 0 {
			t.Fatalf("fully tied r2 must be skipped, got %+v", l2)
		}
		if l3 := findLyrics(r3.CreatedEventID); len(l3) != 1 || l3[0].Text != "Two" {
			t.Fatalf("partially tied r3 must receive 'Two', got %+v", l3)
		}
	})

	t.Run("lyric strip skips grace notes_F02D", func(t *testing.T) {
		s := score.New(score.Config{Measures: 1})
		sess := session.NewFromScore(s)
		m0 := s.MeasureMap[0].MeasureID
		v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		stID := s.Parts[0].Staves[0].StaffID
		c5 := note.Pitch{Step: note.StepC, Octave: 5}
		d5 := note.Pitch{Step: note.StepD, Octave: 5}
		q := measure.MustFraction(1, 4)

		r1, err := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c5})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: v0, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &c5}); err != nil {
			t.Fatal(err)
		}
		if _, err := sess.Dispatch(score.InsertGraceNoteCommand{
			MeasureID: m0, VoiceID: v0, TargetEventID: score.NodeID(r1.CreatedEventID),
			Kind: note.GraceAcciaccatura, Pitch: &d5,
		}); err != nil {
			t.Fatal(err)
		}

		batch, err := parser.Parse(sess.Snapshot(), dsl.ParseRequest{
			Input: "L: Glo-ry", Mode: "auto", StaffID: stID, MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1),
		})
		if err != nil {
			t.Fatalf("lyric strip with grace note failed: %v", err)
		}
		if _, err := sess.Dispatch(batch); err != nil {
			t.Fatalf("Dispatch lyric batch failed: %v", err)
		}
		evs := sess.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs[0].Lyrics) != 0 {
			t.Fatalf("F-02D: grace note stole lyric syllable: %+v", evs[0].Lyrics)
		}
		if len(evs[1].Lyrics) != 1 || evs[1].Lyrics[0].Text != "Glo" ||
			len(evs[2].Lyrics) != 1 || evs[2].Lyrics[0].Text != "ry" {
			t.Fatalf("F-02D: expected Glo/ry on main notes, got %+v / %+v", evs[1].Lyrics, evs[2].Lyrics)
		}
		if err := sess.Snapshot().Validate(); err != nil {
			t.Fatalf("score invalid after lyric strip: %v", err)
		}
	})

	t.Run("transposed part resolves note DSL in written key", func(t *testing.T) {
		s, err := score.NewPreset(score.PresetClarinetPiano, score.Config{
			Measures:     1,
			KeySignature: note.KeySignature{Fifths: -3, Mode: "major"},
		})
		if err != nil {
			t.Fatal(err)
		}
		m0 := s.MeasureMap[0].MeasureID
		stID := s.Parts[0].Staves[0].StaffID
		v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)

		// Concert Eb (-3) -> Bb Clarinet written F major (-1): B->Bb, E->En, degree 4->Bb.
		batch, err := parser.Parse(s, dsl.ParseRequest{
			Input:     "B4:4 E4:4 4:4",
			Mode:      "note",
			StaffID:   stID,
			MeasureID: m0,
			VoiceID:   v0,
			Offset:    measure.MustFraction(0, 1),
		})
		if err != nil {
			t.Fatalf("Parse on Bb clarinet failed: %v", err)
		}
		next, _, _, _, _, err := s.Apply(batch)
		if err != nil {
			t.Fatalf("Apply DSL batch failed: %v", err)
		}
		evs := next.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) < 3 {
			t.Fatalf("expected >= 3 events, got %d", len(evs))
		}
		if got := *evs[0].Pitch; got.Step != note.StepB || got.Alter != -1 {
			t.Fatalf("expected written B4 -> Bb4 in F major, got %+v", got)
		}
		if got := *evs[1].Pitch; got.Step != note.StepE || got.Alter != 0 {
			t.Fatalf("expected written E4 -> E natural in F major, got %+v", got)
		}
		if got := *evs[2].Pitch; got.Step != note.StepB || got.Alter != -1 {
			t.Fatalf("expected scale degree 4 -> Bb in F major, got %+v", got)
		}
	})

	t.Run("expanded dynamics and multi-note pointer isolation", func(t *testing.T) {
		for _, tc := range []struct {
			input string
			want  score.DynamicLevel
		}{
			{"@sfz c4:4", score.DynSFZ},
			{"@SFZ c4:4", score.DynSFZ},
			{"@fp c4:4", score.DynFP},
			{"@ppp c4:4", score.DynPPP},
			{"@fff c4:4", score.DynFFF},
		} {
			s := score.New(score.Config{Measures: 1})
			batch, err := parser.Parse(s, dsl.ParseRequest{
				Input:     tc.input,
				Mode:      "note",
				StaffID:   s.Parts[0].Staves[0].StaffID,
				MeasureID: s.MeasureMap[0].MeasureID,
				VoiceID:   score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID),
				Offset:    measure.MustFraction(0, 1),
			})
			if err != nil {
				t.Fatalf("input %q failed: %v", tc.input, err)
			}
			next, _, _, _, _, err := s.Apply(batch)
			if err != nil {
				t.Fatalf("apply %q failed: %v", tc.input, err)
			}
			if len(next.Spans) != 1 || next.Spans[0].Level != tc.want {
				t.Fatalf("input %q: got spans %+v, want level %s", tc.input, next.Spans, tc.want)
			}
		}

		// Two distinct dynamics in one strip must not alias the loop variable pointer.
		s := score.New(score.Config{Measures: 1})
		batch, err := parser.Parse(s, dsl.ParseRequest{
			Input:     "@ppp c4:4 @fff d4:4",
			Mode:      "note",
			StaffID:   s.Parts[0].Staves[0].StaffID,
			MeasureID: s.MeasureMap[0].MeasureID,
			VoiceID:   score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID),
			Offset:    measure.MustFraction(0, 1),
		})
		if err != nil {
			t.Fatalf("multi-dynamic parse failed: %v", err)
		}
		var dynLevels []score.DynamicLevel
		for _, cmd := range batch.Commands {
			if dc, ok := cmd.(score.SetDynamicCommand); ok && dc.Level != nil {
				dynLevels = append(dynLevels, *dc.Level)
			}
		}
		if len(dynLevels) != 2 || dynLevels[0] != score.DynPPP || dynLevels[1] != score.DynFFF {
			t.Fatalf("expected [ppp fff] SetDynamicCommands, got %+v", dynLevels)
		}
		next, _, _, _, _, err := s.Apply(batch)
		if err != nil {
			t.Fatalf("multi-dynamic apply failed: %v", err)
		}
		if len(next.Spans) != 2 || next.Spans[0].Level != score.DynPPP || next.Spans[1].Level != score.DynFFF {
			t.Fatalf("expected applied spans [ppp fff], got %+v", next.Spans)
		}
	})
}
