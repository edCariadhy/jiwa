package playback_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func buildChordTestScore(t *testing.T) (*score.Score, score.NodeID, score.NodeID, score.NodeID) {
	t.Helper()
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	e4 := note.Pitch{Step: note.StepE, Octave: 4}
	g4 := note.Pitch{Step: note.StepG, Octave: 4}
	b4 := note.Pitch{Step: note.StepB, Octave: 4}

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      score.Metadata{Title: "Chord Playback Fixtures"},
	}
	m0 := s.MintID(score.PrefixMeasure)
	m1 := s.MintID(score.PrefixMeasure)
	s.MeasureMap = []score.MeasureMeta{
		{
			MeasureID:     m0,
			Index:         0,
			TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
			KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
			Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
		},
		{MeasureID: m1, Index: 1},
	}
	pID := s.MintID(score.PrefixPart)
	stID := s.MintID(score.PrefixStaff)
	v0 := s.MintID(score.PrefixVoice)
	v1 := s.MintID(score.PrefixVoice)
	e0 := s.MintID(score.PrefixEvent)
	e1 := s.MintID(score.PrefixEvent)
	e2 := s.MintID(score.PrefixEvent)

	ch0, err := note.NewChord(string(e0), measure.MustFraction(1, 1), []note.Pitch{c4, e4, g4, b4})
	if err != nil {
		t.Fatalf("NewChord bar 1: %v", err)
	}
	ch1, err := note.NewChord(string(e1), measure.MustFraction(1, 2), []note.Pitch{c4, e4, g4, b4})
	if err != nil {
		t.Fatalf("NewChord bar 2a: %v", err)
	}
	ch2, err := note.NewChord(string(e2), measure.MustFraction(1, 2), []note.Pitch{c4, e4})
	if err != nil {
		t.Fatalf("NewChord bar 2b: %v", err)
	}

	s.Parts = []score.Part{{
		PartID: pID, Name: "Soprano", ShortName: "S", Role: score.RoleSoprano,
		Staves: []score.Staff{{
			StaffID: stID, Clef: string(score.ClefTreble),
			Measures: []score.Measure{
				{MeasureID: m0, Voices: []note.Voice{{VoiceID: string(v0), Events: []note.Event{ch0}}}},
				{MeasureID: m1, Voices: []note.Voice{{VoiceID: string(v1), Events: []note.Event{ch1, ch2}}}},
			},
		}},
	}}

	tieC, tieE := c4, e4
	s.Spans = []score.Span{
		// F-08A: 2-of-4 partial chord tie bar 1 -> bar 2a (C4, E4 tied; G4, B4 untied).
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e0, EndEventID: e1, TiePitch: &tieC},
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e0, EndEventID: e1, TiePitch: &tieE},
		// F-08N1: bar 2b [C4, E4] is fully tied from bar 2a (chain head is e0).
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e1, EndEventID: e2, TiePitch: &tieC},
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e1, EndEventID: e2, TiePitch: &tieE},
		// F-08B: dynamic p at e0 + cresc hairpin across e0..e2.
		{SpanID: s.MintID(score.PrefixDynamic), Kind: score.SpanDynamic, StaffID: stID, StartEventID: e0, Level: score.DynP},
		{SpanID: s.MintID(score.PrefixHairpin), Kind: score.SpanHairpin, StaffID: stID, StartEventID: e0, EndEventID: e2, Direction: score.HairpinCresc},
	}
	return s, e0, e1, e2
}

func TestChordPlaybackPartialTiesHairpinAndPlayhead(t *testing.T) {
	s, e0, e1, e2 := buildChordTestScore(t)
	plan, err := playback.Compile(s, 1, playback.CompileOptions{Humanize: false})
	if err != nil {
		t.Fatalf("Compile failed: %v", err)
	}

	// Strictly 1 PlayheadSpan per AST event (3 total).
	if len(plan.PlayheadSpans) != 3 {
		t.Fatalf("expected 3 PlayheadSpans, got %d: %+v", len(plan.PlayheadSpans), plan.PlayheadSpans)
	}
	bySpanID := make(map[string]playback.PlayheadSpan)
	for _, ps := range plan.PlayheadSpans {
		bySpanID[ps.EventID] = ps
	}
	if bySpanID[string(e0)].TiedFromID != "" {
		t.Fatalf("e0 TiedFromID = %q, want empty", bySpanID[string(e0)].TiedFromID)
	}
	// F-08A: partially-tied chord e1 MUST have empty TiedFromID.
	if bySpanID[string(e1)].TiedFromID != "" {
		t.Fatalf("partially-tied chord e1 TiedFromID = %q, want empty", bySpanID[string(e1)].TiedFromID)
	}
	// F-08N1: fully-tied chord e2 MUST point to tie chain head e0.
	if bySpanID[string(e2)].TiedFromID != string(e0) {
		t.Fatalf("fully-tied chord e2 TiedFromID = %q, want %q", bySpanID[string(e2)].TiedFromID, string(e0))
	}

	// TimedEvents: bar 1 onset has 4 tones [60,64,67,71]; bar 2a onset has 2 untied tones [67,71].
	if len(plan.Events) != 6 {
		t.Fatalf("expected 6 TimedEvents, got %d: %+v", len(plan.Events), plan.Events)
	}
	// C4 (60) and E4 (64) extend across all 3 events (duration = 2/1 whole notes = 4.0s at 120bpm).
	for _, idx := range []int{0, 1} {
		ev := plan.Events[idx]
		if !ev.DurationBeat.Equal(measure.MustFraction(2, 1)) {
			t.Fatalf("tied tone MIDI %d DurationBeat = %s, want 2/1", ev.MIDIPitch, ev.DurationBeat)
		}
		if len(ev.TiedEventIDs) != 3 {
			t.Fatalf("tied tone MIDI %d TiedEventIDs = %+v, want 3 IDs", ev.MIDIPitch, ev.TiedEventIDs)
		}
	}
	// G4 (67) and B4 (71) terminate at bar 1 end (duration = 1/1 whole note = 2.0s).
	for _, idx := range []int{2, 3} {
		ev := plan.Events[idx]
		if !ev.DurationBeat.Equal(measure.MustFraction(1, 1)) {
			t.Fatalf("untied tone MIDI %d DurationBeat = %s, want 1/1", ev.MIDIPitch, ev.DurationBeat)
		}
		if len(ev.TiedEventIDs) != 0 {
			t.Fatalf("untied tone MIDI %d should have empty TiedEventIDs, got %+v", ev.MIDIPitch, ev.TiedEventIDs)
		}
	}
	// F-08B: tied C4 reaches hairpin end (higher EndVelocity than untied G4 ending at bar 1).
	if plan.Events[0].EndVelocity <= plan.Events[2].EndVelocity {
		t.Fatalf("expected tied C4 EndVelocity (%d) > untied G4 EndVelocity (%d)",
			plan.Events[0].EndVelocity, plan.Events[2].EndVelocity)
	}
	// Zero humanization when Humanize=false.
	for _, ev := range plan.Events {
		if ev.TimingOffsetUs != 0 {
			t.Fatalf("expected TimingOffsetUs=0 when Humanize=false, got %d", ev.TimingOffsetUs)
		}
	}
}

func TestChordPlaybackSharedHumanization(t *testing.T) {
	s, _, _, _ := buildChordTestScore(t)
	plan, err := playback.Compile(s, 1, playback.CompileOptions{Humanize: true})
	if err != nil {
		t.Fatalf("Compile failed: %v", err)
	}
	if len(plan.Events) < 4 {
		t.Fatalf("expected >= 4 TimedEvents, got %d", len(plan.Events))
	}
	// F-08C: all 4 sibling tones of bar-1 chord must share identical TimingOffsetUs.
	wantOffset := plan.Events[0].TimingOffsetUs
	for i := 1; i < 4; i++ {
		if plan.Events[i].TimingOffsetUs != wantOffset {
			t.Fatalf("sibling chord tone[%d] TimingOffsetUs=%d != tone[0] %d",
				i, plan.Events[i].TimingOffsetUs, wantOffset)
		}
	}
	// All 4 tones start inside the same chord event, so their initial Velocity must match.
	wantVel := plan.Events[0].Velocity
	for i := 1; i < 4; i++ {
		if plan.Events[i].Velocity != wantVel {
			t.Fatalf("sibling chord tone[%d] Velocity=%d != tone[0] %d",
				i, plan.Events[i].Velocity, wantVel)
		}
	}
}

func TestPlaybackFourVoicesAndDeterministicOrder(t *testing.T) {
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	e4 := note.Pitch{Step: note.StepE, Octave: 4}
	g4 := note.Pitch{Step: note.StepG, Octave: 4}
	a4 := note.Pitch{Step: note.StepA, Octave: 4}
	c5 := note.Pitch{Step: note.StepC, Octave: 5}

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      score.Metadata{Title: "4-Voice Deterministic Sort"},
	}
	m0 := s.MintID(score.PrefixMeasure)
	s.MeasureMap = []score.MeasureMeta{{
		MeasureID:     m0,
		Index:         0,
		TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
		KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
		Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
	}}
	pID := s.MintID(score.PrefixPart)
	stID := s.MintID(score.PrefixStaff)
	v0 := s.MintID(score.PrefixVoice)
	v1 := s.MintID(score.PrefixVoice)
	v2 := s.MintID(score.PrefixVoice)
	v3 := s.MintID(score.PrefixVoice)

	ch0, _ := note.NewChord(string(s.MintID(score.PrefixEvent)), measure.MustFraction(1, 1), []note.Pitch{c4, e4})
	s.Parts = []score.Part{{
		PartID: pID, Name: "Soprano", ShortName: "S", Role: score.RoleSoprano,
		Staves: []score.Staff{{
			StaffID: stID, Clef: string(score.ClefTreble),
			Measures: []score.Measure{{
				MeasureID: m0,
				Voices: []note.Voice{
					{VoiceID: string(v0), Events: []note.Event{ch0}},
					{VoiceID: string(v1), Events: []note.Event{note.NewNote(string(s.MintID(score.PrefixEvent)), measure.MustFraction(1, 1), g4)}},
					{VoiceID: string(v2), Events: []note.Event{note.NewNote(string(s.MintID(score.PrefixEvent)), measure.MustFraction(1, 1), a4)}},
					{VoiceID: string(v3), Events: []note.Event{note.NewNote(string(s.MintID(score.PrefixEvent)), measure.MustFraction(1, 1), c5)}},
				},
			}},
		}},
	}}

	plan, err := playback.Compile(s, 1, playback.CompileOptions{})
	if err != nil {
		t.Fatalf("Compile failed: %v", err)
	}
	if len(plan.Events) != 5 {
		t.Fatalf("expected 5 TimedEvents across 4 voices, got %d", len(plan.Events))
	}
	want := [][2]int{{0, 60}, {0, 64}, {1, 67}, {2, 69}, {3, 72}}
	for i, w := range want {
		ev := plan.Events[i]
		if ev.VoiceSlot != w[0] || ev.MIDIPitch != w[1] {
			t.Fatalf("event[%d] = (voice=%d, midi=%d), want (voice=%d, midi=%d)",
				i, ev.VoiceSlot, ev.MIDIPitch, w[0], w[1])
		}
	}
}
