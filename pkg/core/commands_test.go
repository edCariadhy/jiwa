package core_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func TestNearestOctavePlacement(t *testing.T) {
	t.Run("rest-lookback mutant C5, Rest, Rest, B -> B4 and B4 -> C5", func(t *testing.T) {
		s := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
			Measures:      2,
			TimeSignature: core.TimeSignature{Beats: 4, BeatType: 4},
		})
		m1 := s.MeasureMap[0].MeasureID
		v1 := s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
		m2 := s.MeasureMap[1].MeasureID
		v2 := s.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID

		// Put C5 at 0/1 in Bar 0.
		c5 := core.Pitch{Step: core.StepC, Alter: 0, Octave: 5}
		s2, _, _, _, _, err := s.Apply(core.PutEventCommand{
			MeasureID: m1,
			VoiceID:   v1,
			Offset:    core.MustFraction(0, 1),
			Kind:      core.KindNote,
			Duration:  core.MustFraction(1, 4),
			Pitch:     &c5,
		})
		if err != nil {
			t.Fatalf("PutEvent C5 failed: %v", err)
		}

		// Bar 0 has [C5(1/4), Rest(1/4), Rest(1/2)]. Place B at offset 3/4 across two rests!
		s3, _, _, idB, _, err := s2.Apply(core.PutEventCommand{
			MeasureID:  m1,
			VoiceID:    v1,
			Offset:     core.MustFraction(3, 4),
			Kind:       core.KindNote,
			Duration:   core.MustFraction(1, 4),
			PitchInput: &core.PitchInput{Step: core.StepB},
		})
		if err != nil {
			t.Fatalf("PutEvent B failed: %v", err)
		}
		evB := findEventByID(t, s3, m1, idB)
		if evB.Pitch.Octave != 4 || evB.Pitch.Step != core.StepB {
			t.Fatalf("expected B4 across rests from C5, got %+v", evB.Pitch)
		}

		// Place C in Bar 1 at 0/1 across barline from B4 -> must choose C5 (+1 step), not C4 (-6 steps).
		s4, _, _, idC, _, err := s3.Apply(core.PutEventCommand{
			MeasureID:  m2,
			VoiceID:    v2,
			Offset:     core.MustFraction(0, 1),
			Kind:       core.KindNote,
			Duration:   core.MustFraction(1, 4),
			PitchInput: &core.PitchInput{Step: core.StepC},
		})
		if err != nil {
			t.Fatalf("PutEvent C in Bar 1 failed: %v", err)
		}
		evC := findEventByID(t, s4, m2, idC)
		if evC.Pitch.Octave != 5 || evC.Pitch.Step != core.StepC {
			t.Fatalf("expected C5 after B4 across barline, got %+v", evC.Pitch)
		}
	})
}

func findEventByID(t *testing.T, s *core.Score, mID core.NodeID, eID string) core.Event {
	t.Helper()
	idx, ok := s.FindMeasureIndex(mID)
	if !ok {
		t.Fatalf("measure %s not found", mID)
	}
	for _, ev := range s.Parts[0].Staves[0].Measures[idx].Voices[0].Events {
		if string(ev.EventID) == eID {
			return ev
		}
	}
	t.Fatalf("event %s not found in measure %s", eID, mID)
	return core.Event{}
}

type beatOverflowFixture struct {
	Cases []struct {
		ID    string `json:"id"`
		Setup struct {
			TimeSignature  core.TimeSignature `json:"timeSignature"`
			PickupDuration *core.Fraction     `json:"pickupDuration"`
			ExistingNotes  []struct {
				Offset   core.Fraction `json:"offset"`
				Duration core.Fraction `json:"duration"`
				Pitch    core.Pitch    `json:"pitch"`
			} `json:"existingNotes"`
		} `json:"setup"`
		RejectedCommand struct {
			Type            string         `json:"type"`
			MeasureIndex    int            `json:"measureIndex"`
			Offset          core.Fraction  `json:"offset"`
			Duration        core.Fraction  `json:"duration"`
			Pitch           *core.Pitch    `json:"pitch"`
			TargetNoteIndex int            `json:"targetNoteIndex"`
			Beats           int            `json:"beats"`
			BeatType        int            `json:"beatType"`
			PickupDuration  *core.Fraction `json:"pickupDuration"`
		} `json:"rejectedCommand"`
		ExpectedError struct {
			Code              core.DomainErrorCode `json:"code"`
			Offset            *core.Fraction       `json:"offset"`
			AttemptedDuration *core.Fraction       `json:"attemptedDuration"`
			RemainingCapacity *core.Fraction       `json:"remainingCapacity"`
		} `json:"expectedError"`
	} `json:"cases"`
}

func TestGoldenBeatOverflowBoundary(t *testing.T) {
	raw := loadFixtureBytes(t, "beat-overflow-boundary.fixture.json")
	var fix beatOverflowFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal beat-overflow fixture: %v", err)
	}

	for _, tc := range fix.Cases {
		t.Run(tc.ID, func(t *testing.T) {
			score := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
				Measures:       1,
				TimeSignature:  tc.Setup.TimeSignature,
				PickupDuration: tc.Setup.PickupDuration,
			})
			sess := core.NewSessionFromScore(score)
			mID := score.MeasureMap[0].MeasureID
			vID := score.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

			var createdIDs []string
			for _, n := range tc.Setup.ExistingNotes {
				p := n.Pitch
				res, err := sess.Dispatch(core.PutEventCommand{
					MeasureID: mID,
					VoiceID:   vID,
					Offset:    n.Offset,
					Kind:      core.KindNote,
					Duration:  n.Duration,
					Pitch:     &p,
				})
				if err != nil {
					t.Fatalf("setup PutEvent failed: %v", err)
				}
				createdIDs = append(createdIDs, res.CreatedEventID)
			}

			beforeBytes, _ := json.Marshal(sess.Snapshot())
			beforeMeta := sess.HistoryMeta()

			var cmd core.Command
			switch tc.RejectedCommand.Type {
			case "PutEvent":
				cmd = core.PutEventCommand{
					MeasureID: mID,
					VoiceID:   vID,
					Offset:    tc.RejectedCommand.Offset,
					Kind:      core.KindNote,
					Duration:  tc.RejectedCommand.Duration,
					Pitch:     tc.RejectedCommand.Pitch,
				}
			case "SetEventDuration":
				cmd = core.SetEventDurationCommand{
					MeasureID: mID,
					VoiceID:   vID,
					EventID:   core.NodeID(createdIDs[tc.RejectedCommand.TargetNoteIndex]),
					Duration:  tc.RejectedCommand.Duration,
				}
			case "SetTimeSignature":
				cmd = core.SetTimeSignatureCommand{
					Beats:    tc.RejectedCommand.Beats,
					BeatType: tc.RejectedCommand.BeatType,
				}
			case "SetPickupDuration":
				cmd = core.SetPickupDurationCommand{
					CapacityOverride: tc.RejectedCommand.PickupDuration,
				}
			default:
				t.Fatalf("unknown command type %s", tc.RejectedCommand.Type)
			}

			_, err := sess.Dispatch(cmd)
			var domErr *core.DomainError
			if !errors.As(err, &domErr) || domErr.Code != tc.ExpectedError.Code {
				t.Fatalf("expected error %s, got %v", tc.ExpectedError.Code, err)
			}
			if tc.ExpectedError.Offset != nil {
				if domErr.Overflow == nil {
					t.Fatalf("expected Overflow details on ErrBarOverflow")
				}
				if !domErr.Overflow.Offset.Equal(*tc.ExpectedError.Offset) ||
					!domErr.Overflow.AttemptedDuration.Equal(*tc.ExpectedError.AttemptedDuration) ||
					!domErr.Overflow.RemainingCapacity.Equal(*tc.ExpectedError.RemainingCapacity) {
					t.Fatalf("overflow details mismatch: got %+v", domErr.Overflow)
				}
			}

			afterBytes, _ := json.Marshal(sess.Snapshot())
			if string(beforeBytes) != string(afterBytes) {
				t.Fatalf("AST mutated on rejected command")
			}
			if sess.HistoryMeta() != beforeMeta {
				t.Fatalf("history meta changed on rejected command: before=%+v after=%+v", beforeMeta, sess.HistoryMeta())
			}
		})
	}

	// Exact-fit false positive mutant check: Note(1/4) at 3/4 in 4/4 MUST succeed.
	sess := core.NewSession()
	m1 := sess.Snapshot().MeasureMap[0].MeasureID
	v1 := sess.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
	p := core.Pitch{Step: core.StepF, Alter: 0, Octave: 4}
	if _, err := sess.Dispatch(core.PutEventCommand{
		MeasureID: m1,
		VoiceID:   v1,
		Offset:    core.MustFraction(3, 4),
		Kind:      core.KindNote,
		Duration:  core.MustFraction(1, 4),
		Pitch:     &p,
	}); err != nil {
		t.Fatalf("exact fit Note(1/4) at 3/4 failed: %v", err)
	}
}

type cMajorFixture struct {
	Setup struct {
		Title           string             `json:"title"`
		KeySignature    core.KeySignature  `json:"keySignature"`
		TimeSignature   core.TimeSignature `json:"timeSignature"`
		PickupDuration  *core.Fraction     `json:"pickupDuration"`
		Tempo           core.Tempo         `json:"tempo"`
		InitialMeasures int                `json:"initialMeasures"`
	} `json:"setup"`
	KeyboardScript       []string `json:"keyboardScript"`
	ExpectedScoreSummary struct {
		MeasureCount int `json:"measureCount"`
		Measures     []struct {
			Index             int           `json:"index"`
			EffectiveCapacity core.Fraction `json:"effectiveCapacity"`
			Events            []struct {
				Kind     core.EventKind `json:"kind"`
				Pitch    core.Pitch     `json:"pitch"`
				Offset   core.Fraction  `json:"offset"`
				Duration core.Fraction  `json:"duration"`
				MIDI     int            `json:"midi"`
			} `json:"events"`
		} `json:"measures"`
	} `json:"expectedScoreSummary"`
}

func TestGoldenCMajorScale(t *testing.T) {
	raw := loadFixtureBytes(t, "c-major-scale.fixture.json")
	var fix cMajorFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal c-major fixture: %v", err)
	}

	s := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
		Title:          fix.Setup.Title,
		Measures:       fix.Setup.InitialMeasures,
		TimeSignature:  fix.Setup.TimeSignature,
		PickupDuration: fix.Setup.PickupDuration,
		KeySignature:   fix.Setup.KeySignature,
		Tempo:          fix.Setup.Tempo,
	})
	sess := core.NewSessionFromScore(s)

	dur := core.MustFraction(1, 4)
	mIdx := 0
	offset := core.MustFraction(0, 1)
	for _, key := range fix.KeyboardScript {
		snap := sess.Snapshot()
		if offset.Cmp(snap.EffectiveCapacity(mIdx)) >= 0 {
			mIdx++
			offset = core.MustFraction(0, 1)
		}
		mID := snap.MeasureMap[mIdx].MeasureID
		vID := snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID
		if _, err := sess.Dispatch(core.PutEventCommand{
			MeasureID:  mID,
			VoiceID:    vID,
			Offset:     offset,
			Kind:       core.KindNote,
			Duration:   dur,
			PitchInput: &core.PitchInput{Step: core.PitchStep(key)},
		}); err != nil {
			t.Fatalf("PutEvent %s failed: %v", key, err)
		}
		offset, _ = offset.Add(dur)
	}

	final := sess.Snapshot()
	if len(final.MeasureMap) != fix.ExpectedScoreSummary.MeasureCount {
		t.Fatalf("measureCount got %d, want %d", len(final.MeasureMap), fix.ExpectedScoreSummary.MeasureCount)
	}
	for i, expM := range fix.ExpectedScoreSummary.Measures {
		gotM := final.Parts[0].Staves[0].Measures[i].Voices[0].Events
		if len(gotM) != len(expM.Events) {
			t.Fatalf("bar %d event count got %d, want %d", i, len(gotM), len(expM.Events))
		}
		cur := core.MustFraction(0, 1)
		for j, expE := range expM.Events {
			ev := gotM[j]
			if ev.Kind != expE.Kind || !cur.Equal(expE.Offset) || !ev.Duration.Equal(expE.Duration) {
				t.Fatalf("bar %d ev %d mismatch: got %+v at %s", i, j, ev, cur)
			}
			if *ev.Pitch != expE.Pitch || ev.Pitch.MIDI() != expE.MIDI {
				t.Fatalf("bar %d ev %d pitch got %+v (midi %d), want %+v (midi %d)", i, j, ev.Pitch, ev.Pitch.MIDI(), expE.Pitch, expE.MIDI)
			}
			cur, _ = cur.Add(ev.Duration)
		}
	}
}

type happyBirthdayFixture struct {
	Setup struct {
		Title           string             `json:"title"`
		KeySignature    core.KeySignature  `json:"keySignature"`
		TimeSignature   core.TimeSignature `json:"timeSignature"`
		PickupDuration  *core.Fraction     `json:"pickupDuration"`
		Tempo           core.Tempo         `json:"tempo"`
		InitialMeasures int                `json:"initialMeasures"`
	} `json:"setup"`
	KeyboardScript       []string `json:"keyboardScript"`
	ExpectedScoreSummary struct {
		MeasureCount      int           `json:"measureCount"`
		PitchedNoteCount  int           `json:"pitchedNoteCount"`
		TotalEventCount   int           `json:"totalEventCount"`
		TotalDurationBeat core.Fraction `json:"totalDurationBeat"`
		Measures          []struct {
			Index             int           `json:"index"`
			EffectiveCapacity core.Fraction `json:"effectiveCapacity"`
			Events            []struct {
				Kind     core.EventKind `json:"kind"`
				Pitch    *core.Pitch    `json:"pitch"`
				Duration core.Fraction  `json:"duration"`
				MIDI     int            `json:"midi"`
			} `json:"events"`
		} `json:"measures"`
	} `json:"expectedScoreSummary"`
}

func TestGoldenHappyBirthdayCore(t *testing.T) {
	raw := loadFixtureBytes(t, "happy-birthday.fixture.json")
	var fix happyBirthdayFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal happy-birthday fixture: %v", err)
	}
	if len(fix.KeyboardScript) != 39 {
		t.Fatalf("expected 39-step script, got %d", len(fix.KeyboardScript))
	}

	s := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
		Title:          fix.Setup.Title,
		Measures:       fix.Setup.InitialMeasures,
		TimeSignature:  fix.Setup.TimeSignature,
		PickupDuration: fix.Setup.PickupDuration,
		KeySignature:   fix.Setup.KeySignature,
		Tempo:          fix.Setup.Tempo,
	})
	sess := core.NewSessionFromScore(s)

	durMap := map[string]core.Fraction{
		"3": core.MustFraction(1, 8),
		"4": core.MustFraction(1, 4),
		"5": core.MustFraction(1, 2),
	}
	curDur := core.MustFraction(1, 4)
	mIdx := 0
	offset := core.MustFraction(0, 1)
	var lastMeasureID core.NodeID
	var lastVoiceID core.NodeID
	var lastEventID string

	for _, tok := range fix.KeyboardScript {
		if d, ok := durMap[tok]; ok {
			curDur = d
			continue
		}
		if tok == "Shift+ArrowUp" {
			if _, err := sess.Dispatch(core.TransposeEventCommand{
				MeasureID: lastMeasureID,
				VoiceID:   lastVoiceID,
				EventID:   core.NodeID(lastEventID),
				Octaves:   1,
			}); err != nil {
				t.Fatalf("TransposeEvent Shift+ArrowUp failed: %v", err)
			}
			continue
		}

		// Pitch entry (A..G)
		snap := sess.Snapshot()
		if offset.Cmp(snap.EffectiveCapacity(mIdx)) >= 0 {
			mIdx++
			offset = core.MustFraction(0, 1)
		}
		if mIdx >= len(snap.MeasureMap) {
			res, err := sess.Dispatch(core.AppendMeasureAndPutEventCommand{
				Kind:       core.KindNote,
				Duration:   curDur,
				PitchInput: &core.PitchInput{Step: core.PitchStep(tok)},
			})
			if err != nil {
				t.Fatalf("AppendMeasureAndPutEvent(%s) failed: %v", tok, err)
			}
			snap = sess.Snapshot()
			lastMeasureID = snap.MeasureMap[mIdx].MeasureID
			lastVoiceID = snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID
			lastEventID = res.CreatedEventID
			offset = curDur
			continue
		}

		mID := snap.MeasureMap[mIdx].MeasureID
		vID := snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID
		res, err := sess.Dispatch(core.PutEventCommand{
			MeasureID:  mID,
			VoiceID:    vID,
			Offset:     offset,
			Kind:       core.KindNote,
			Duration:   curDur,
			PitchInput: &core.PitchInput{Step: core.PitchStep(tok)},
		})
		if err != nil {
			t.Fatalf("PutEvent(%s) in bar %d failed: %v", tok, mIdx, err)
		}
		lastMeasureID = mID
		lastVoiceID = vID
		lastEventID = res.CreatedEventID
		offset, _ = offset.Add(curDur)
	}

	final := sess.Snapshot()
	if len(final.MeasureMap) != fix.ExpectedScoreSummary.MeasureCount {
		t.Fatalf("measureCount got %d, want %d", len(final.MeasureMap), fix.ExpectedScoreSummary.MeasureCount)
	}
	noteCount := 0
	eventCount := 0
	totalDur := core.MustFraction(0, 1)
	for i, expM := range fix.ExpectedScoreSummary.Measures {
		events := final.Parts[0].Staves[0].Measures[i].Voices[0].Events
		if len(events) != len(expM.Events) {
			t.Fatalf("bar %d event count got %d, want %d", i, len(events), len(expM.Events))
		}
		for j, expE := range expM.Events {
			ev := events[j]
			eventCount++
			totalDur, _ = totalDur.Add(ev.Duration)
			if ev.Kind != expE.Kind || !ev.Duration.Equal(expE.Duration) {
				t.Fatalf("bar %d ev %d mismatch: got %+v", i, j, ev)
			}
			if expE.Kind == core.KindNote {
				noteCount++
				if *ev.Pitch != *expE.Pitch || ev.Pitch.MIDI() != expE.MIDI {
					t.Fatalf("bar %d ev %d pitch got %+v (midi %d), want %+v (midi %d)", i, j, ev.Pitch, ev.Pitch.MIDI(), expE.Pitch, expE.MIDI)
				}
			}
		}
	}
	if noteCount != fix.ExpectedScoreSummary.PitchedNoteCount {
		t.Fatalf("noteCount got %d, want %d", noteCount, fix.ExpectedScoreSummary.PitchedNoteCount)
	}
	if eventCount != fix.ExpectedScoreSummary.TotalEventCount {
		t.Fatalf("eventCount got %d, want %d", eventCount, fix.ExpectedScoreSummary.TotalEventCount)
	}
	if !totalDur.Equal(fix.ExpectedScoreSummary.TotalDurationBeat) {
		t.Fatalf("totalDurationBeat got %s, want %s", totalDur, fix.ExpectedScoreSummary.TotalDurationBeat)
	}
}
