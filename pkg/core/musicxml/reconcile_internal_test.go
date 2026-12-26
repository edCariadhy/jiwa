package musicxml

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestReconcileImportedSpansWhiteBoxFX36(t *testing.T) {
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	d4 := note.Pitch{Step: note.StepD, Octave: 4}
	e4 := note.Pitch{Step: note.StepE, Octave: 4}

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      score.Metadata{Title: "FX-3.6 White-Box"},
	}
	mID := s.MintID(score.PrefixMeasure)
	s.MeasureMap = []score.MeasureMeta{{
		MeasureID:     mID,
		Index:         0,
		TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
		KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
		Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
	}}
	pID := s.MintID(score.PrefixPart)
	stID := s.MintID(score.PrefixStaff)
	vID := s.MintID(score.PrefixVoice)

	// Bar 1 (4/4): C4(1/4) -> C4(1/4, lyric) -> Rest(1/4) -> C4(1/4)
	e0 := s.MintID(score.PrefixEvent)
	e1 := s.MintID(score.PrefixEvent)
	eRest := s.MintID(score.PrefixEvent)
	e3 := s.MintID(score.PrefixEvent)
	n1 := note.NewNote(string(e1), measure.MustFraction(1, 4), c4)
	n1.Lyrics = []note.Lyric{{Verse: 1, Text: "stripme", Syllabic: note.SyllabicSingle}}

	// Bar 2 (4/4): D4(1/4) -> E4(1/4) -> C4(1/2)
	m2ID := s.MintID(score.PrefixMeasure)
	s.MeasureMap = append(s.MeasureMap, score.MeasureMeta{MeasureID: m2ID, Index: 1})
	v2ID := s.MintID(score.PrefixVoice)
	e4ID := s.MintID(score.PrefixEvent)
	e5ID := s.MintID(score.PrefixEvent)
	e6ID := s.MintID(score.PrefixEvent)

	s.Parts = []score.Part{{
		PartID:    pID,
		Name:      "Soprano",
		ShortName: "S",
		Role:      score.RoleSoprano,
		Staves: []score.Staff{{
			StaffID: stID,
			Clef:    string(score.ClefTreble),
			Measures: []score.Measure{
				{
					MeasureID: mID,
					Voices: []note.Voice{{
						VoiceID: string(vID),
						Events: []note.Event{
							note.NewNote(string(e0), measure.MustFraction(1, 4), c4),
							n1,
							note.NewRest(string(eRest), measure.MustFraction(1, 4)),
							note.NewNote(string(e3), measure.MustFraction(1, 4), c4),
						},
					}},
				},
				{
					MeasureID: m2ID,
					Voices: []note.Voice{{
						VoiceID: string(v2ID),
						Events: []note.Event{
							note.NewNote(string(e4ID), measure.MustFraction(1, 4), d4),
							note.NewNote(string(e5ID), measure.MustFraction(1, 4), e4),
							note.NewNote(string(e6ID), measure.MustFraction(1, 2), c4),
						},
					}},
				},
			},
		}},
	}}

	missingID := s.MintID(score.PrefixEvent)
	s.Spans = []score.Span{
		// Duplicate dynamics on (stID, e0): first kept, second dropped.
		{SpanID: s.MintID(score.PrefixDynamic), Kind: score.SpanDynamic, StaffID: stID, StartEventID: e0, Level: score.DynF},
		{SpanID: s.MintID(score.PrefixDynamic), Kind: score.SpanDynamic, StaffID: stID, StartEventID: e0, Level: score.DynP},

		// Overlapping hairpins on stID: first kept (e0..e3), second dropped (e1..e4ID).
		{SpanID: s.MintID(score.PrefixHairpin), Kind: score.SpanHairpin, StaffID: stID, StartEventID: e0, EndEventID: e3, Direction: score.HairpinCresc},
		{SpanID: s.MintID(score.PrefixHairpin), Kind: score.SpanHairpin, StaffID: stID, StartEventID: e1, EndEventID: e4ID, Direction: score.HairpinDim},

		// Reversed slur (e5ID -> e4ID) and unpitched slur (e0 -> eRest): both dropped.
		{SpanID: s.MintID(score.PrefixSlur), Kind: score.SpanSlur, StaffID: stID, VoiceSlot: 0, StartEventID: e5ID, EndEventID: e4ID},
		{SpanID: s.MintID(score.PrefixSlur), Kind: score.SpanSlur, StaffID: stID, VoiceSlot: 0, StartEventID: e0, EndEventID: eRest},

		// Valid surviving tie (e0 -> e1) whose continuation carries a lyric to strip.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e0, EndEventID: e1},
		// Branching tie reusing start e0: dropped.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e0, EndEventID: e1},
		// Non-contiguous tie across rest (e1 -> e3): dropped.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e1, EndEventID: e3},
		// Dangling tie pointing to missing EventID: dropped.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e3, EndEventID: missingID},
	}

	warnings := reconcileImportedSpans(s)

	if err := s.Validate(); err != nil {
		t.Fatalf("expected s.Validate() == nil after reconcileImportedSpans, got: %v", err)
	}
	if len(s.Spans) != 3 {
		t.Fatalf("expected exactly 3 surviving spans (1 dynamic, 1 hairpin, 1 tie), got %d: %+v", len(s.Spans), s.Spans)
	}

	// Verify lyric was stripped from surviving tie continuation note e1.
	gotE1 := s.Parts[0].Staves[0].Measures[0].Voices[0].Events[1]
	if len(gotE1.Lyrics) != 0 {
		t.Fatalf("expected lyrics stripped on surviving tie continuation e1, got %+v", gotE1.Lyrics)
	}

	// Verify exact WarnUnclosedSpan counts per span kind.
	gotByElem := make(map[string]int)
	for _, w := range warnings {
		if w.Code != WarnUnclosedSpan {
			t.Fatalf("expected WarnUnclosedSpan, got %+v", w)
		}
		gotByElem[w.Element]++
	}
	wantByElem := map[string]int{
		string(score.SpanDynamic): 1,
		string(score.SpanHairpin): 1,
		string(score.SpanSlur):    2,
		string(score.SpanTie):     3,
	}
	for elem, want := range wantByElem {
		if gotByElem[elem] != want {
			t.Fatalf("element %q: got %d WarnUnclosedSpan warnings, want %d (all: %+v)", elem, gotByElem[elem], want, warnings)
		}
	}
	if len(warnings) != 7 {
		t.Fatalf("expected 7 total warnings, got %d: %+v", len(warnings), warnings)
	}
}

func TestReconcilePartialChordTies(t *testing.T) {
	c4 := note.Pitch{Step: note.StepC, Octave: 4}
	e4 := note.Pitch{Step: note.StepE, Octave: 4}
	g4 := note.Pitch{Step: note.StepG, Octave: 4}

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      score.Metadata{Title: "Partial Chord Ties"},
	}
	m0ID := s.MintID(score.PrefixMeasure)
	s.MeasureMap = []score.MeasureMeta{{
		MeasureID:     m0ID,
		Index:         0,
		TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
		KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
		Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
	}}
	pID := s.MintID(score.PrefixPart)
	stID := s.MintID(score.PrefixStaff)
	vID := s.MintID(score.PrefixVoice)

	e0 := s.MintID(score.PrefixEvent) // C4 note
	e1 := s.MintID(score.PrefixEvent) // [C4, E4, G4] chord (partially tied from e0, lyric kept)
	e2 := s.MintID(score.PrefixEvent) // [C4, E4, G4] chord (2-of-3 tied from e1, lyric kept)
	e3 := s.MintID(score.PrefixEvent) // [C4, E4] chord (fully tied from e2, lyric stripped)

	ch1, _ := note.NewChord(string(e1), measure.MustFraction(1, 4), []note.Pitch{c4, e4, g4})
	ch1.Lyrics = []note.Lyric{{Verse: 1, Text: "keep1", Syllabic: note.SyllabicSingle}}
	ch2, _ := note.NewChord(string(e2), measure.MustFraction(1, 4), []note.Pitch{c4, e4, g4})
	ch2.Lyrics = []note.Lyric{{Verse: 1, Text: "keep2", Syllabic: note.SyllabicSingle}}
	ch3, _ := note.NewChord(string(e3), measure.MustFraction(1, 4), []note.Pitch{c4, e4})
	ch3.Lyrics = []note.Lyric{{Verse: 1, Text: "strip", Syllabic: note.SyllabicSingle}}

	s.Parts = []score.Part{{
		PartID: pID, Name: "Soprano", ShortName: "S", Role: score.RoleSoprano,
		Staves: []score.Staff{{
			StaffID: stID, Clef: string(score.ClefTreble),
			Measures: []score.Measure{{
				MeasureID: m0ID,
				Voices: []note.Voice{{
					VoiceID: string(vID),
					Events: []note.Event{
						note.NewNote(string(e0), measure.MustFraction(1, 4), c4),
						ch1,
						ch2,
						ch3,
					},
				}},
			}},
		}},
	}}

	tieC := c4
	tieE := e4
	s.Spans = []score.Span{
		// Note -> Chord with TiePitch == nil: allowed (resolves to C4).
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e0, EndEventID: e1},
		// Ambiguous Chord -> Chord with TiePitch == nil: rejected.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e1, EndEventID: e2},
		// 2 distinct MIDIs between e1 and e2: both accepted.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e1, EndEventID: e2, TiePitch: &tieC},
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e1, EndEventID: e2, TiePitch: &tieE},
		// Duplicate same-MIDI branching tie on (e1, C4): rejected.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e1, EndEventID: e2, TiePitch: &tieC},
		// Fully tie e3 ([C4, E4]) from e2.
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e2, EndEventID: e3, TiePitch: &tieC},
		{SpanID: s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: e2, EndEventID: e3, TiePitch: &tieE},
		// Slur spanning chord endpoints: accepted.
		{SpanID: s.MintID(score.PrefixSlur), Kind: score.SpanSlur, StaffID: stID, VoiceSlot: 0, StartEventID: e0, EndEventID: e2},
	}

	warnings := reconcileImportedSpans(s)
	if err := s.Validate(); err != nil {
		t.Fatalf("expected valid score after reconcileImportedSpans, got: %v", err)
	}
	if len(s.Spans) != 6 {
		t.Fatalf("expected 6 surviving spans (5 ties + 1 slur), got %d: %+v", len(s.Spans), s.Spans)
	}
	if len(warnings) != 2 {
		t.Fatalf("expected 2 dropped-tie warnings, got %d: %+v", len(warnings), warnings)
	}

	evs := s.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(evs[1].Lyrics) != 1 || evs[1].Lyrics[0].Text != "keep1" {
		t.Fatalf("expected lyric keep1 on partially-tied chord e1, got %+v", evs[1].Lyrics)
	}
	if len(evs[2].Lyrics) != 1 || evs[2].Lyrics[0].Text != "keep2" {
		t.Fatalf("expected lyric keep2 on partially-tied chord e2, got %+v", evs[2].Lyrics)
	}
	if len(evs[3].Lyrics) != 0 {
		t.Fatalf("expected lyric stripped on fully-tied chord e3, got %+v", evs[3].Lyrics)
	}
}
