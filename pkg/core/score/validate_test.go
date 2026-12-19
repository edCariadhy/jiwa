package score_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func loadFixtureBytes(t *testing.T, name string) []byte {
	t.Helper()
	path := filepath.Join("..", "..", "..", "docs", "epics", "single-score-mvp", "fixtures", name)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("failed to read fixture %s: %v", path, err)
	}
	return raw
}

type barAutoRestFixture struct {
	Cases []struct {
		ID               string                `json:"id"`
		TimeSignature    measure.TimeSignature `json:"timeSignature"`
		PickupDuration   *measure.Fraction     `json:"pickupDuration"`
		EmptyBarExpected []struct {
			Kind     note.EventKind   `json:"kind"`
			Offset   measure.Fraction `json:"offset"`
			Duration measure.Fraction `json:"duration"`
		} `json:"emptyBarExpected"`
		Action struct {
			Type        string           `json:"type"`
			Offset      measure.Fraction `json:"offset"`
			Kind        note.EventKind   `json:"kind"`
			Pitch       *note.Pitch      `json:"pitch"`
			Duration    measure.Fraction `json:"duration"`
			TargetAlias string           `json:"targetAlias"`
		} `json:"action"`
		ExpectedEvents []struct {
			Kind     note.EventKind   `json:"kind"`
			Offset   measure.Fraction `json:"offset"`
			Duration measure.Fraction `json:"duration"`
		} `json:"expectedEvents"`
		ExpectedInvariants *struct {
			FirstEvent struct {
				Kind     note.EventKind   `json:"kind"`
				Offset   measure.Fraction `json:"offset"`
				Duration measure.Fraction `json:"duration"`
			} `json:"firstEvent"`
			SumDuration                         measure.Fraction `json:"sumDuration"`
			AllRemainingArePositiveReducedRests bool             `json:"allRemainingArePositiveReducedRests"`
		} `json:"expectedInvariants"`
		InitialEvents []struct {
			IDAlias  string           `json:"idAlias"`
			Kind     note.EventKind   `json:"kind"`
			Duration measure.Fraction `json:"duration"`
		} `json:"initialEvents"`
		ExpectedPreservedAliases []string         `json:"expectedPreservedAliases"`
		ExpectedSlot1Kind        note.EventKind   `json:"expectedSlot1Kind"`
		ExpectedSlot1Duration    measure.Fraction `json:"expectedSlot1Duration"`
	} `json:"cases"`
}

func TestGoldenBarAutoRestFill(t *testing.T) {
	raw := loadFixtureBytes(t, "bar-auto-rest-fill.fixture.json")
	var fix barAutoRestFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal fixture: %v", err)
	}

	for _, tc := range fix.Cases {
		t.Run(tc.ID, func(t *testing.T) {
			if tc.Action.Type == "DeleteEvent" {
				s := score.New(score.Config{
					Measures:      1,
					TimeSignature: tc.TimeSignature,
					KeySignature:  note.KeySignature{Fifths: 0, Mode: "major"},
					Tempo:         score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
				})
				aliasToID := map[string]string{}
				var allNotes []note.PinnedSpan
				offset := measure.MustFraction(0, 1)
				for _, initEv := range tc.InitialEvents {
					p := note.Pitch{Step: note.StepC, Alter: 0, Octave: 4}
					id := string(s.MintID(score.PrefixEvent))
					aliasToID[initEv.IDAlias] = id
					allNotes = append(allNotes, note.PinnedSpan{
						Offset: offset,
						Event: note.Event{
							EventID:  id,
							Kind:     note.KindNote,
							Duration: initEv.Duration,
							Pitch:    &p,
						},
					})
					offset, _ = offset.Add(initEv.Duration)
				}
				voice := s.Parts[0].Staves[0].Measures[0].Voices[0]
				cap := s.EffectiveCapacity(0)
				origin := s.MetricOrigin(0)
				voice, err := voice.NormalizeGaps(tc.TimeSignature, origin, cap, allNotes, func() string {
					return string(s.MintID(score.PrefixEvent))
				})
				if err != nil {
					t.Fatalf("initial NormalizeGaps failed: %v", err)
				}

				targetID := aliasToID[tc.Action.TargetAlias]
				var remaining []note.PinnedSpan
				cur := measure.MustFraction(0, 1)
				for _, ev := range voice.Events {
					if ev.IsNote() && ev.EventID != targetID {
						remaining = append(remaining, note.PinnedSpan{Offset: cur, Event: ev})
					}
					cur, _ = cur.Add(ev.Duration)
				}
				afterVoice, err := voice.NormalizeGaps(tc.TimeSignature, origin, cap, remaining, func() string {
					return string(s.MintID(score.PrefixEvent))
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
				idxMap := map[string]int{"N1": 0, "N3": 2, "N4": 3}
				for _, alias := range tc.ExpectedPreservedAliases {
					evIdx := idxMap[alias]
					if afterVoice.Events[evIdx].EventID != aliasToID[alias] {
						t.Fatalf("alias %s ID changed: want %s, got %s", alias, aliasToID[alias], afterVoice.Events[evIdx].EventID)
					}
				}
				return
			}

			s := score.New(score.Config{
				Measures:       1,
				TimeSignature:  tc.TimeSignature,
				PickupDuration: tc.PickupDuration,
				KeySignature:   note.KeySignature{Fifths: 0, Mode: "major"},
				Tempo:          score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
			})
			if err := s.Validate(); err != nil {
				t.Fatalf("initial score failed Validate(): %v", err)
			}
			emptyEvents := s.Parts[0].Staves[0].Measures[0].Voices[0].Events
			if len(emptyEvents) != len(tc.EmptyBarExpected) {
				t.Fatalf("empty bar event count: got %d, want %d (%+v)", len(emptyEvents), len(tc.EmptyBarExpected), emptyEvents)
			}
			cur := measure.MustFraction(0, 1)
			for i, exp := range tc.EmptyBarExpected {
				ev := emptyEvents[i]
				if ev.Kind != exp.Kind || !cur.Equal(exp.Offset) || !ev.Duration.Equal(exp.Duration) {
					t.Fatalf("empty bar event[%d] got kind=%s off=%s dur=%s; want kind=%s off=%s dur=%s",
						i, ev.Kind, cur, ev.Duration, exp.Kind, exp.Offset, exp.Duration)
				}
				cur, _ = cur.Add(ev.Duration)
			}

			voice := s.Parts[0].Staves[0].Measures[0].Voices[0]
			cap := s.EffectiveCapacity(0)
			origin := s.MetricOrigin(0)
			pinned := []note.PinnedSpan{{
				Offset: tc.Action.Offset,
				Event: note.Event{
					EventID:  string(s.MintID(score.PrefixEvent)),
					Kind:     tc.Action.Kind,
					Duration: tc.Action.Duration,
					Pitch:    tc.Action.Pitch,
				},
			}}
			updated, err := voice.NormalizeGaps(tc.TimeSignature, origin, cap, pinned, func() string {
				return string(s.MintID(score.PrefixEvent))
			})
			if err != nil {
				t.Fatalf("NormalizeGaps failed: %v", err)
			}

			if len(tc.ExpectedEvents) > 0 {
				if len(updated.Events) != len(tc.ExpectedEvents) {
					t.Fatalf("after action event count: got %d, want %d (%+v)", len(updated.Events), len(tc.ExpectedEvents), updated.Events)
				}
				cur = measure.MustFraction(0, 1)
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
