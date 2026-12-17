package core_test

import (
	"encoding/json"
	"math"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func TestPlaybackCompiler(t *testing.T) {
	t.Run("AC-10 c-major-scale exact timings and zero float drift", func(t *testing.T) {
		raw := loadFixtureBytes(t, "c-major-scale.fixture.json")
		var fix struct {
			Setup struct {
				Title           string             `json:"title"`
				KeySignature    core.KeySignature  `json:"keySignature"`
				TimeSignature   core.TimeSignature `json:"timeSignature"`
				PickupDuration  *core.Fraction     `json:"pickupDuration"`
				Tempo           core.Tempo         `json:"tempo"`
				InitialMeasures int                `json:"initialMeasures"`
			} `json:"setup"`
			KeyboardScript       []string `json:"keyboardScript"`
			ExpectedPlaybackPlan struct {
				TotalDurationSec float64 `json:"totalDurationSec"`
				Events           []struct {
					IsRest       bool          `json:"isRest"`
					MIDIPitch    int           `json:"midiPitch"`
					Velocity     int           `json:"velocity"`
					StartBeat    core.Fraction `json:"startBeat"`
					DurationBeat core.Fraction `json:"durationBeat"`
					StartSec     float64       `json:"startSec"`
					DurationSec  float64       `json:"durationSec"`
				} `json:"events"`
			} `json:"expectedPlaybackPlan"`
		}
		if err := json.Unmarshal(raw, &fix); err != nil {
			t.Fatalf("unmarshal fixture: %v", err)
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
			_, err := sess.Dispatch(core.PutEventCommand{
				MeasureID:  snap.MeasureMap[mIdx].MeasureID,
				VoiceID:    snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID,
				Offset:     offset,
				Kind:       core.KindNote,
				Duration:   dur,
				PitchInput: &core.PitchInput{Step: core.PitchStep(key)},
			})
			if err != nil {
				t.Fatalf("PutEvent %s failed: %v", key, err)
			}
			offset, _ = offset.Add(dur)
		}

		plan, err := sess.CompilePlayback()
		if err != nil {
			t.Fatalf("CompilePlayback failed: %v", err)
		}
		if plan.TotalDurationSec != fix.ExpectedPlaybackPlan.TotalDurationSec {
			t.Fatalf("totalDurationSec got %v, want %v", plan.TotalDurationSec, fix.ExpectedPlaybackPlan.TotalDurationSec)
		}
		if len(plan.Events) != len(fix.ExpectedPlaybackPlan.Events) {
			t.Fatalf("event count got %d, want %d", len(plan.Events), len(fix.ExpectedPlaybackPlan.Events))
		}
		for i, exp := range fix.ExpectedPlaybackPlan.Events {
			got := plan.Events[i]
			if got.IsRest != exp.IsRest || got.MIDIPitch != exp.MIDIPitch || got.Velocity != exp.Velocity ||
				!got.StartBeat.Equal(exp.StartBeat) || !got.DurationBeat.Equal(exp.DurationBeat) ||
				got.StartSec != exp.StartSec || got.DurationSec != exp.DurationSec {
				t.Fatalf("event[%d] got %+v, want %+v", i, got, exp)
			}
		}
	})

	t.Run("AC-10 happy-birthday 12.50s and gapless rests", func(t *testing.T) {
		raw := loadFixtureBytes(t, "happy-birthday.fixture.json")
		var fix happyBirthdayFixture
		if err := json.Unmarshal(raw, &fix); err != nil {
			t.Fatalf("unmarshal happy-birthday: %v", err)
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
		var lastMID, lastVID core.NodeID
		var lastEID string
		for _, tok := range fix.KeyboardScript {
			if d, ok := durMap[tok]; ok {
				curDur = d
				continue
			}
			if tok == "Shift+ArrowUp" {
				_, _ = sess.Dispatch(core.TransposeEventCommand{
					MeasureID: lastMID, VoiceID: lastVID, EventID: core.NodeID(lastEID), Octaves: 1,
				})
				continue
			}
			snap := sess.Snapshot()
			if offset.Cmp(snap.EffectiveCapacity(mIdx)) >= 0 {
				mIdx++
				offset = core.MustFraction(0, 1)
			}
			if mIdx >= len(snap.MeasureMap) {
				res, _ := sess.Dispatch(core.AppendMeasureAndPutEventCommand{
					Kind: core.KindNote, Duration: curDur, PitchInput: &core.PitchInput{Step: core.PitchStep(tok)},
				})
				snap = sess.Snapshot()
				lastMID = snap.MeasureMap[mIdx].MeasureID
				lastVID = snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID
				lastEID = res.CreatedEventID
				offset = curDur
				continue
			}
			lastMID = snap.MeasureMap[mIdx].MeasureID
			lastVID = snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID
			res, _ := sess.Dispatch(core.PutEventCommand{
				MeasureID: lastMID, VoiceID: lastVID, Offset: offset, Kind: core.KindNote,
				Duration: curDur, PitchInput: &core.PitchInput{Step: core.PitchStep(tok)},
			})
			lastEID = res.CreatedEventID
			offset, _ = offset.Add(curDur)
		}

		plan, err := sess.CompilePlayback()
		if err != nil {
			t.Fatalf("CompilePlayback failed: %v", err)
		}
		if plan.TotalDurationSec != 12.5 || !plan.TotalDurationBeat.Equal(core.MustFraction(25, 4)) {
			t.Fatalf("expected 12.5s / 25/4, got %v / %s", plan.TotalDurationSec, plan.TotalDurationBeat)
		}
		if len(plan.Events) != 26 {
			t.Fatalf("expected 26 events (25 notes + 1 rest), got %d", len(plan.Events))
		}
		if plan.Events[0].StartSec != 0.0 || plan.Events[2].StartSec != 0.5 {
			t.Fatalf("pickup startSec mismatch: ev0=%v ev2=%v", plan.Events[0].StartSec, plan.Events[2].StartSec)
		}
		last := plan.Events[len(plan.Events)-1]
		if !last.IsRest || last.MIDIPitch != -1 || last.Velocity != 0 {
			t.Fatalf("expected trailing rest with midiPitch=-1 velocity=0, got %+v", last)
		}
		for i := 0; i < len(plan.Events)-1; i++ {
			if plan.Events[i].StartSec+plan.Events[i].DurationSec != plan.Events[i+1].StartSec {
				t.Fatalf("gap/overlap at event[%d]: %v + %v != %v", i, plan.Events[i].StartSec, plan.Events[i].DurationSec, plan.Events[i+1].StartSec)
			}
		}
	})

	t.Run("AC-10 tempo bounds 40 and 240 BPM", func(t *testing.T) {
		for _, tc := range []struct {
			bpm int
			sec float64
		}{{40, 1.5}, {240, 0.25}} {
			s := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
				Measures: 1,
				Tempo:    core.Tempo{BeatUnit: core.MustFraction(1, 4), BPM: tc.bpm},
			})
			sess := core.NewSessionFromScore(s)
			p := core.Pitch{Step: core.StepC, Alter: 0, Octave: 4}
			_, _ = sess.Dispatch(core.PutEventCommand{
				MeasureID: s.MeasureMap[0].MeasureID,
				VoiceID:   s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID,
				Offset:    core.MustFraction(0, 1),
				Kind:      core.KindNote,
				Duration:  core.MustFraction(1, 4),
				Pitch:     &p,
			})
			plan, err := sess.CompilePlayback()
			if err != nil {
				t.Fatalf("CompilePlayback(%d BPM) failed: %v", tc.bpm, err)
			}
			if math.Abs(plan.Events[0].DurationSec-tc.sec) > 1e-12 {
				t.Fatalf("%d BPM quarter duration got %v, want %v", tc.bpm, plan.Events[0].DurationSec, tc.sec)
			}
		}
	})
}
