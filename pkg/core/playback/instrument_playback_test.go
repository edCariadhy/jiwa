package playback_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestAllTwelveRolesMapToSixInstrumentKinds(t *testing.T) {
	tests := []struct {
		role score.PartRole
		want playback.InstrumentKind
	}{
		{score.RoleSoprano, playback.InstrumentVocal},
		{score.RoleAlto, playback.InstrumentVocal},
		{score.RoleTenor, playback.InstrumentVocal},
		{score.RoleBass, playback.InstrumentVocal},
		{score.RoleMelody, playback.InstrumentVocal},
		{score.RolePiano, playback.InstrumentPiano},
		{score.RoleViolin, playback.InstrumentStrings},
		{score.RoleViola, playback.InstrumentStrings},
		{score.RoleCello, playback.InstrumentStrings},
		{score.RoleClarinet, playback.InstrumentWoodwind},
		{score.RoleHorn, playback.InstrumentBrass},
		{score.RoleOrgan, playback.InstrumentOrgan},
	}

	for _, tc := range tests {
		t.Run(string(tc.role), func(t *testing.T) {
			if !tc.want.IsValid() {
				t.Fatalf("expected InstrumentKind %q to be valid", tc.want)
			}
			staffCount := 1
			if tc.role == score.RolePiano {
				staffCount = 2
			}
			p := score.Part{
				PartID: "p_1", Name: string(tc.role), ShortName: "X", Role: tc.role,
				Staves: make([]score.Staff, staffCount),
			}
			for i := 0; i < staffCount; i++ {
				p.Staves[i] = score.Staff{
					StaffID: score.NodeID("s_" + string(rune('1'+i))),
					Clef:    string(score.ClefTreble),
					Measures: []score.Measure{{
						MeasureID: "m_1",
						Voices: []note.Voice{{
							VoiceID: "v_" + string(rune('1'+i)),
							Events: []note.Event{
								note.NewNote("e_"+string(rune('1'+i)), measure.MustFraction(1, 1), note.Pitch{Step: note.StepC, Octave: 4}),
							},
						}},
					}},
				}
			}
			s := &score.Score{
				SchemaVersion: "2.0",
				NextID:        10,
				Metadata:      score.Metadata{Title: "Role Map"},
				MeasureMap: []score.MeasureMeta{{
					MeasureID:     "m_1",
					Index:         0,
					KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
					TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
					Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
				}},
				Parts: []score.Part{p},
				Spans: []score.Span{},
			}
			plan, err := playback.Compile(s, 1)
			if err != nil {
				t.Fatalf("Compile failed: %v", err)
			}
			if len(plan.Events) == 0 || plan.Events[0].Instrument != tc.want {
				t.Fatalf("role %s: got instrument %q, want %q", tc.role, plan.Events[0].Instrument, tc.want)
			}
		})
	}
}

func TestSoundingMIDIClampingAndWrittenTieMatching(t *testing.T) {
	t.Run("FIX-AC7-02 Bb Clarinet written C5 -> sounding Bb4 and extreme clamps", func(t *testing.T) {
		bbClarinet := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
		s := &score.Score{
			SchemaVersion: "2.0",
			NextID:        20,
			Metadata:      score.Metadata{Title: "Clamp Test"},
			MeasureMap: []score.MeasureMeta{{
				MeasureID:     "m_1",
				Index:         0,
				KeySignature:  &note.KeySignature{Fifths: -3, Mode: "major"},
				TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
				Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
			}},
			Parts: []score.Part{{
				PartID:    "p_1",
				Name:      "Bb Clarinet",
				ShortName: "Cl",
				Role:      score.RoleClarinet,
				Transpose: bbClarinet,
				Staves: []score.Staff{{
					StaffID: "s_1",
					Clef:    string(score.ClefTreble),
					Measures: []score.Measure{{
						MeasureID: "m_1",
						Voices: []note.Voice{{
							VoiceID: "v_1",
							Events: []note.Event{
								note.NewNote("e_1", measure.MustFraction(1, 4), note.Pitch{Step: note.StepC, Octave: 5}), // 72 -> 70
								note.NewNote("e_2", measure.MustFraction(1, 4), note.Pitch{Step: note.StepC, Octave: 1}), // 24 -> 22
								note.NewNote("e_3", measure.MustFraction(1, 4), note.Pitch{Step: note.StepA, Octave: 0}), // 21 - 2 -> 21 clamp
								note.NewNote("e_4", measure.MustFraction(1, 4), note.Pitch{Step: note.StepB, Alter: -1, Octave: 0}), // 22 - 2 -> 21 clamp
							},
						}},
					}},
				}},
			}},
			Spans: []score.Span{},
		}
		plan, err := playback.Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		want := []int{70, 22, 21, 21}
		if len(plan.Events) != len(want) {
			t.Fatalf("got %d events, want %d", len(plan.Events), len(want))
		}
		for i, w := range want {
			if plan.Events[i].MIDIPitch != w {
				t.Fatalf("event[%d] midi = %d, want %d", i, plan.Events[i].MIDIPitch, w)
			}
		}
	})

	t.Run("FIX-AC7-02 high clamp ceiling 108", func(t *testing.T) {
		ebUp := &score.PartTransposition{Diatonic: 2, Chromatic: 3, OctaveChange: 0}
		s := &score.Score{
			SchemaVersion: "2.0",
			NextID:        10,
			Metadata:      score.Metadata{Title: "High Clamp"},
			MeasureMap: []score.MeasureMeta{{
				MeasureID:     "m_1",
				Index:         0,
				KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
				TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
				Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
			}},
			Parts: []score.Part{{
				PartID:    "p_1",
				Name:      "Horn",
				ShortName: "Hn",
				Role:      score.RoleHorn,
				Transpose: ebUp,
				Staves: []score.Staff{{
					StaffID: "s_1",
					Clef:    string(score.ClefTreble),
					Measures: []score.Measure{{
						MeasureID: "m_1",
						Voices: []note.Voice{{
							VoiceID: "v_1",
							Events: []note.Event{
								note.NewNote("e_1", measure.MustFraction(1, 1), note.Pitch{Step: note.StepB, Octave: 7}), // 107 + 3 -> 108
							},
						}},
					}},
				}},
			}},
			Spans: []score.Span{},
		}
		plan, err := playback.Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if plan.Events[0].Instrument != playback.InstrumentBrass {
			t.Fatalf("got instrument %q, want brass", plan.Events[0].Instrument)
		}
		if plan.Events[0].MIDIPitch != 108 {
			t.Fatalf("got midi %d, want clamped 108", plan.Events[0].MIDIPitch)
		}
	})

	t.Run("FIX-AC7-03 trill uses written key signature before shifting", func(t *testing.T) {
		bbClarinet := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
		trillEv := note.NewNote("e_1", measure.MustFraction(1, 2), note.Pitch{Step: note.StepA, Octave: 4})
		trillEv.Ornaments = []note.OrnamentKind{note.OrnamentTrill}
		restEv := note.NewRest("e_2", measure.MustFraction(1, 2))
		s := &score.Score{
			SchemaVersion: "2.0",
			NextID:        10,
			Metadata:      score.Metadata{Title: "Written Key Trill"},
			MeasureMap: []score.MeasureMeta{{
				MeasureID:     "m_1",
				Index:         0,
				KeySignature:  &note.KeySignature{Fifths: -3, Mode: "major"}, // concert Eb major -> written F major (-1)
				TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
				Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
			}},
			Parts: []score.Part{{
				PartID:    "p_1",
				Name:      "Bb Clarinet",
				ShortName: "Cl",
				Role:      score.RoleClarinet,
				Transpose: bbClarinet,
				Staves: []score.Staff{{
					StaffID: "s_1",
					Clef:    string(score.ClefTreble),
					Measures: []score.Measure{{
						MeasureID: "m_1",
						Voices: []note.Voice{{
							VoiceID: "v_1",
							Events:  []note.Event{trillEv, restEv},
						}},
					}},
				}},
			}},
			Spans: []score.Span{},
		}
		plan, err := playback.Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if len(plan.Events) < 2 {
			t.Fatalf("expected subdivided trill events, got %d", len(plan.Events))
		}
		seen67, seen68 := false, false
		for _, ev := range plan.Events {
			if ev.MIDIPitch == 67 {
				seen67 = true
			} else if ev.MIDIPitch == 68 {
				seen68 = true
			} else {
				t.Fatalf("unexpected trill sounding MIDI %d (want only 67=G4 and 68=Ab4)", ev.MIDIPitch)
			}
		}
		if !seen67 || !seen68 {
			t.Fatalf("expected both sounding G4 (67) and Ab4 (68), got seen67=%v seen68=%v", seen67, seen68)
		}
	})
}
