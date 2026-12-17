package core_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func loadFixtureBytes(t *testing.T, name string) []byte {
	t.Helper()
	path := filepath.Join("..", "..", "docs", "epics", "single-score-mvp", "fixtures", name)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("failed to read fixture %s: %v", path, err)
	}
	return raw
}

type barAutoRestFixture struct {
	Cases []struct {
		ID               string             `json:"id"`
		TimeSignature    core.TimeSignature `json:"timeSignature"`
		PickupDuration   *core.Fraction     `json:"pickupDuration"`
		EmptyBarExpected []struct {
			Kind     core.EventKind `json:"kind"`
			Offset   core.Fraction  `json:"offset"`
			Duration core.Fraction  `json:"duration"`
		} `json:"emptyBarExpected"`
		Action struct {
			Type        string         `json:"type"`
			Offset      core.Fraction  `json:"offset"`
			Kind        core.EventKind `json:"kind"`
			Pitch       *core.Pitch    `json:"pitch"`
			Duration    core.Fraction  `json:"duration"`
			TargetAlias string         `json:"targetAlias"`
		} `json:"action"`
		ExpectedEvents []struct {
			Kind     core.EventKind `json:"kind"`
			Offset   core.Fraction  `json:"offset"`
			Duration core.Fraction  `json:"duration"`
		} `json:"expectedEvents"`
		ExpectedInvariants *struct {
			FirstEvent struct {
				Kind     core.EventKind `json:"kind"`
				Offset   core.Fraction  `json:"offset"`
				Duration core.Fraction  `json:"duration"`
			} `json:"firstEvent"`
			SumDuration                        core.Fraction `json:"sumDuration"`
			AllRemainingArePositiveReducedRests bool          `json:"allRemainingArePositiveReducedRests"`
		} `json:"expectedInvariants"`
		InitialEvents []struct {
			IDAlias  string         `json:"idAlias"`
			Kind     core.EventKind `json:"kind"`
			Duration core.Fraction  `json:"duration"`
		} `json:"initialEvents"`
		ExpectedPreservedAliases []string       `json:"expectedPreservedAliases"`
		ExpectedSlot1Kind        core.EventKind `json:"expectedSlot1Kind"`
		ExpectedSlot1Duration    core.Fraction  `json:"expectedSlot1Duration"`
	} `json:"cases"`
}

func TestGoldenBarAutoRestFill(t *testing.T) {
	raw := loadFixtureBytes(t, "bar-auto-rest-fill.fixture.json")
	var fix barAutoRestFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal fixture: %v", err)
	}

	decomposer := core.NewRestDecomposer()

	for _, tc := range fix.Cases {
		t.Run(tc.ID, func(t *testing.T) {
			if tc.Action.Type == "DeleteEvent" {
				// Build a 4/4 measure with 4 quarter notes N1..N4 and verify sibling ID preservation.
				score := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
					Measures:      1,
					TimeSignature: tc.TimeSignature,
					KeySignature:  core.KeySignature{Fifths: 0, Mode: "major"},
					Tempo:         core.Tempo{BeatUnit: core.MustFraction(1, 4), BPM: 120},
				})
				mID := score.MeasureMap[0].MeasureID
				vID := score.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
				aliasToID := map[string]core.NodeID{}
				offset := core.MustFraction(0, 1)
				for _, initEv := range tc.InitialEvents {
					p := core.Pitch{Step: core.StepC, Alter: 0, Octave: 4}
					pinned := []core.PinnedSpan{{
						Offset: offset,
						Event: core.Event{
							EventID:  score.MintID(core.PrefixEvent),
							Kind:     core.KindNote,
							Duration: initEv.Duration,
							Pitch:    &p,
						},
					}}
					// Accumulate all notes to normalize together.
					_ = pinned
					aliasToID[initEv.IDAlias] = pinned[0].Event.EventID
					offset, _ = offset.Add(initEv.Duration)
				}

				// Construct pinned notes directly in voice via NormalizeGaps.
				var allNotes []core.PinnedSpan
				offset = core.MustFraction(0, 1)
				for _, initEv := range tc.InitialEvents {
					p := core.Pitch{Step: core.StepC, Alter: 0, Octave: 4}
					id := aliasToID[initEv.IDAlias]
					allNotes = append(allNotes, core.PinnedSpan{
						Offset: offset,
						Event: core.Event{
							EventID:  id,
							Kind:     core.KindNote,
							Duration: initEv.Duration,
							Pitch:    &p,
						},
					})
					offset, _ = offset.Add(initEv.Duration)
				}
				voice := score.Parts[0].Staves[0].Measures[0].Voices[0]
				cap := score.EffectiveCapacity(0)
				origin := score.MetricOrigin(0)
				voice, err := voice.NormalizeGaps(tc.TimeSignature, origin, cap, allNotes, decomposer, func() core.NodeID {
					return score.MintID(core.PrefixEvent)
				})
				if err != nil {
					t.Fatalf("initial NormalizeGaps failed: %v", err)
				}

				// Delete target N2 by removing it from pinned notes and normalizing.
				targetID := aliasToID[tc.Action.TargetAlias]
				var remaining []core.PinnedSpan
				cur := core.MustFraction(0, 1)
				for _, ev := range voice.Events {
					if ev.IsNote() && ev.EventID != targetID {
						remaining = append(remaining, core.PinnedSpan{Offset: cur, Event: ev})
					}
					cur, _ = cur.Add(ev.Duration)
				}
				afterVoice, err := voice.NormalizeGaps(tc.TimeSignature, origin, cap, remaining, decomposer, func() core.NodeID {
					return score.MintID(core.PrefixEvent)
				})
				if err != nil {
					t.Fatalf("delete NormalizeGaps failed: %v", err)
				}
				if len(afterVoice.Events) != 4 {
					t.Fatalf("expected 4 events after deleting N2, got %d", len(afterVoice.Events))
				}
				if afterVoice.Events[1].Kind != tc.ExpectedSlot1Kind || !afterVoice.Events[1].Duration.Equal(tc.ExpectedSlot1Duration) {
					t.Fatalf("slot 1 mismatch: got %+v", afterVoice.Events[1])
				}
				// Verify N1 (idx 0), N3 (idx 2), N4 (idx 3) IDs preserved.
				idxMap := map[string]int{"N1": 0, "N3": 2, "N4": 3}
				for _, alias := range tc.ExpectedPreservedAliases {
					evIdx := idxMap[alias]
					if afterVoice.Events[evIdx].EventID != aliasToID[alias] {
						t.Fatalf("alias %s ID changed: want %s, got %s", alias, aliasToID[alias], afterVoice.Events[evIdx].EventID)
					}
				}
				_ = mID
				_ = vID
				return
			}

			// Verify empty bar rest decomposition.
			score := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
				Measures:       1,
				TimeSignature:  tc.TimeSignature,
				PickupDuration: tc.PickupDuration,
				KeySignature:   core.KeySignature{Fifths: 0, Mode: "major"},
				Tempo:          core.Tempo{BeatUnit: core.MustFraction(1, 4), BPM: 120},
			})
			if err := core.NewScoreInvariantSpec().IsSatisfiedBy(score); err != nil {
				t.Fatalf("initial score failed ScoreInvariantSpec: %v", err)
			}
			emptyEvents := score.Parts[0].Staves[0].Measures[0].Voices[0].Events
			if len(emptyEvents) != len(tc.EmptyBarExpected) {
				t.Fatalf("empty bar event count: got %d, want %d (%+v)", len(emptyEvents), len(tc.EmptyBarExpected), emptyEvents)
			}
			cur := core.MustFraction(0, 1)
			for i, exp := range tc.EmptyBarExpected {
				ev := emptyEvents[i]
				if ev.Kind != exp.Kind || !cur.Equal(exp.Offset) || !ev.Duration.Equal(exp.Duration) {
					t.Fatalf("empty bar event[%d] got kind=%s off=%s dur=%s; want kind=%s off=%s dur=%s",
						i, ev.Kind, cur, ev.Duration, exp.Kind, exp.Offset, exp.Duration)
				}
				cur, _ = cur.Add(ev.Duration)
			}

			// Apply PutEvent action via NormalizeGaps.
			voice := score.Parts[0].Staves[0].Measures[0].Voices[0]
			cap := score.EffectiveCapacity(0)
			origin := score.MetricOrigin(0)
			pinned := []core.PinnedSpan{{
				Offset: tc.Action.Offset,
				Event: core.Event{
					EventID:  score.MintID(core.PrefixEvent),
					Kind:     tc.Action.Kind,
					Duration: tc.Action.Duration,
					Pitch:    tc.Action.Pitch,
				},
			}}
			updated, err := voice.NormalizeGaps(tc.TimeSignature, origin, cap, pinned, decomposer, func() core.NodeID {
				return score.MintID(core.PrefixEvent)
			})
			if err != nil {
				t.Fatalf("NormalizeGaps failed: %v", err)
			}

			if len(tc.ExpectedEvents) > 0 {
				if len(updated.Events) != len(tc.ExpectedEvents) {
					t.Fatalf("after action event count: got %d, want %d (%+v)", len(updated.Events), len(tc.ExpectedEvents), updated.Events)
				}
				cur = core.MustFraction(0, 1)
				for i, exp := range tc.ExpectedEvents {
					ev := updated.Events[i]
					if ev.Kind != exp.Kind || !cur.Equal(exp.Offset) || !ev.Duration.Equal(exp.Duration) {
						t.Fatalf("after action event[%d] got kind=%s off=%s dur=%s; want kind=%s off=%s dur=%s",
							i, ev.Kind, cur, ev.Duration, exp.Kind, exp.Offset, exp.Duration)
					}
					cur, _ = cur.Add(ev.Duration)
				}
			}

			if tc.ExpectedInvariants != nil {
				if len(updated.Events) < 1 {
					t.Fatalf("expected >= 1 event")
				}
				first := updated.Events[0]
				if first.Kind != tc.ExpectedInvariants.FirstEvent.Kind ||
					!first.Duration.Equal(tc.ExpectedInvariants.FirstEvent.Duration) {
					t.Fatalf("first event mismatch: got %+v", first)
				}
				sum, err := updated.TotalDuration()
				if err != nil || !sum.Equal(tc.ExpectedInvariants.SumDuration) {
					t.Fatalf("sumDuration got %s (err=%v), want %s", sum, err, tc.ExpectedInvariants.SumDuration)
				}
				if tc.ExpectedInvariants.AllRemainingArePositiveReducedRests {
					for i := 1; i < len(updated.Events); i++ {
						ev := updated.Events[i]
						if !ev.IsRest() || !ev.Duration.IsPositive() || ev.Duration.Validate() != nil {
							t.Fatalf("remaining event[%d] invalid rest: %+v", i, ev)
						}
					}
				}
			}
		})
	}
}

type keySigFixture struct {
	Cases []struct {
		ID   string `json:"id"`
		Keys []struct {
			Name                     string `json:"name"`
			Fifths                   int    `json:"fifths"`
			ExpectedScaleOctave4Midi []int  `json:"expectedScaleOctave4Midi"`
			ExpectedFSharp4Midi      int    `json:"expectedFSharp4Midi"`
			ExpectedCSharp4Midi      int    `json:"expectedCSharp4Midi"`
			ExpectedGSharp4Midi      int    `json:"expectedGSharp4Midi"`
			ExpectedBFlat4Midi       int    `json:"expectedBFlat4Midi"`
			ExpectedEFlat4Midi       int    `json:"expectedEFlat4Midi"`
			ExpectedAFlat4Midi       int    `json:"expectedAFlat4Midi"`
		} `json:"keys"`
	} `json:"cases"`
}

func TestKeySigAccidentals(t *testing.T) {
	raw := loadFixtureBytes(t, "key-sig-accidentals.fixture.json")
	var fix keySigFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal key-sig fixture: %v", err)
	}

	steps := []core.PitchStep{core.StepC, core.StepD, core.StepE, core.StepF, core.StepG, core.StepA, core.StepB}
	for _, tc := range fix.Cases {
		if tc.ID != "all-7-major-keys-diatonic-spot-check" {
			continue
		}
		for _, k := range tc.Keys {
			ks := core.KeySignature{Fifths: k.Fifths, Mode: "major"}
			if err := ks.Validate(); err != nil {
				t.Fatalf("KeySignature(%d) Validate failed: %v", k.Fifths, err)
			}
			diatonicMidi := func(step core.PitchStep) int {
				p := core.Pitch{Step: step, Alter: ks.DiatonicAlter(step), Octave: 4}
				return p.MIDI()
			}
			if len(k.ExpectedScaleOctave4Midi) == 7 {
				for i, s := range steps {
					if got := diatonicMidi(s); got != k.ExpectedScaleOctave4Midi[i] {
						t.Fatalf("key %s step %s: got MIDI %d, want %d", k.Name, s, got, k.ExpectedScaleOctave4Midi[i])
					}
				}
			}
			if k.ExpectedFSharp4Midi != 0 && diatonicMidi(core.StepF) != k.ExpectedFSharp4Midi {
				t.Fatalf("key %s F: got %d, want %d", k.Name, diatonicMidi(core.StepF), k.ExpectedFSharp4Midi)
			}
			if k.ExpectedCSharp4Midi != 0 && diatonicMidi(core.StepC) != k.ExpectedCSharp4Midi {
				t.Fatalf("key %s C: got %d, want %d", k.Name, diatonicMidi(core.StepC), k.ExpectedCSharp4Midi)
			}
			if k.ExpectedGSharp4Midi != 0 && diatonicMidi(core.StepG) != k.ExpectedGSharp4Midi {
				t.Fatalf("key %s G: got %d, want %d", k.Name, diatonicMidi(core.StepG), k.ExpectedGSharp4Midi)
			}
			if k.ExpectedBFlat4Midi != 0 && diatonicMidi(core.StepB) != k.ExpectedBFlat4Midi {
				t.Fatalf("key %s B: got %d, want %d", k.Name, diatonicMidi(core.StepB), k.ExpectedBFlat4Midi)
			}
			if k.ExpectedEFlat4Midi != 0 && diatonicMidi(core.StepE) != k.ExpectedEFlat4Midi {
				t.Fatalf("key %s E: got %d, want %d", k.Name, diatonicMidi(core.StepE), k.ExpectedEFlat4Midi)
			}
			if k.ExpectedAFlat4Midi != 0 && diatonicMidi(core.StepA) != k.ExpectedAFlat4Midi {
				t.Fatalf("key %s A: got %d, want %d", k.Name, diatonicMidi(core.StepA), k.ExpectedAFlat4Midi)
			}
		}
	}
}

func TestPitchClamping(t *testing.T) {
	cMajor := core.KeySignature{Fifths: 0, Mode: "major"}

	// Lower bound C3 (MIDI 48)
	c3 := core.Pitch{Step: core.StepC, Alter: 0, Octave: 3}
	if err := c3.Validate(); err != nil || c3.MIDI() != 48 {
		t.Fatalf("expected C3 valid MIDI 48, got midi=%d err=%v", c3.MIDI(), err)
	}
	for range 10 {
		c3 = c3.TransposeOctaves(-1)
		if c3.MIDI() < 48 || c3.MIDI() > 96 {
			t.Fatalf("octave down clamped out of bounds: %+v (%d)", c3, c3.MIDI())
		}
		c3 = c3.TransposeDiatonic(-1, cMajor)
		if c3.MIDI() < 48 || c3.MIDI() > 96 {
			t.Fatalf("diatonic down clamped out of bounds: %+v (%d)", c3, c3.MIDI())
		}
	}

	// Upper bound C7 (MIDI 96)
	p := core.Pitch{Step: core.StepC, Alter: 0, Octave: 6}
	for range 10 {
		p = p.TransposeOctaves(1)
		if p.MIDI() < 48 || p.MIDI() > 96 {
			t.Fatalf("octave up out of bounds: %+v (%d)", p, p.MIDI())
		}
		p = p.TransposeDiatonic(1, cMajor)
		if p.MIDI() < 48 || p.MIDI() > 96 {
			t.Fatalf("diatonic up out of bounds: %+v (%d)", p, p.MIDI())
		}
	}
	if p.MIDI() != 96 {
		t.Fatalf("expected repeated upward clamp to reach C7 (96), got %+v (%d)", p, p.MIDI())
	}

	// Out-of-bounds validation checks
	for _, bad := range []core.Pitch{
		{Step: core.StepB, Alter: 0, Octave: 2},
		{Step: core.StepC, Alter: -1, Octave: 3},
		{Step: core.StepC, Alter: 1, Octave: 7},
		{Step: core.StepD, Alter: 0, Octave: 7},
		{Step: "H", Alter: 0, Octave: 4},
		{Step: core.StepC, Alter: 3, Octave: 4},
	} {
		if err := bad.Validate(); err == nil {
			t.Fatalf("expected invalid pitch %+v to fail Validate()", bad)
		}
	}
}
