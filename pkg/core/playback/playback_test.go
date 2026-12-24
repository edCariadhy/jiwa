package playback_test

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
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

func TestPlaybackCompiler(t *testing.T) {
	t.Run("AC-10 c-major-scale exact timings and zero float drift", func(t *testing.T) {
		raw := loadFixtureBytes(t, "c-major-scale.fixture.json")
		var fix struct {
			Setup struct {
				Title           string                `json:"title"`
				KeySignature    note.KeySignature     `json:"keySignature"`
				TimeSignature   measure.TimeSignature `json:"timeSignature"`
				PickupDuration  *measure.Fraction     `json:"pickupDuration"`
				Tempo           score.Tempo           `json:"tempo"`
				InitialMeasures int                   `json:"initialMeasures"`
			} `json:"setup"`
			KeyboardScript       []string `json:"keyboardScript"`
			ExpectedPlaybackPlan struct {
				TotalDurationSec float64 `json:"totalDurationSec"`
				Events           []struct {
					IsRest       bool             `json:"isRest"`
					MIDIPitch    int              `json:"midiPitch"`
					Velocity     int              `json:"velocity"`
					StartBeat    measure.Fraction `json:"startBeat"`
					DurationBeat measure.Fraction `json:"durationBeat"`
					StartSec     float64          `json:"startSec"`
					DurationSec  float64          `json:"durationSec"`
				} `json:"events"`
			} `json:"expectedPlaybackPlan"`
		}
		if err := json.Unmarshal(raw, &fix); err != nil {
			t.Fatalf("unmarshal fixture: %v", err)
		}

		s := score.New(score.Config{
			Title:          fix.Setup.Title,
			Measures:       fix.Setup.InitialMeasures,
			TimeSignature:  fix.Setup.TimeSignature,
			PickupDuration: fix.Setup.PickupDuration,
			KeySignature:   fix.Setup.KeySignature,
			Tempo:          fix.Setup.Tempo,
		})
		sess := session.NewFromScore(s)
		dur := measure.MustFraction(1, 4)
		mIdx := 0
		offset := measure.MustFraction(0, 1)
		for _, key := range fix.KeyboardScript {
			snap := sess.Snapshot()
			if offset.Cmp(snap.EffectiveCapacity(mIdx)) >= 0 {
				mIdx++
				offset = measure.MustFraction(0, 1)
			}
			_, err := sess.Dispatch(score.PutEventCommand{
				MeasureID:  snap.MeasureMap[mIdx].MeasureID,
				VoiceID:    score.NodeID(snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID),
				Offset:     offset,
				Kind:       note.KindNote,
				Duration:   dur,
				PitchInput: &note.PitchInput{Step: note.PitchStep(key)},
			})
			if err != nil {
				t.Fatalf("PutEvent %s failed: %v", key, err)
			}
			offset, _ = offset.Add(dur)
		}

		plan, err := playback.Compile(sess.Snapshot(), sess.HistoryMeta().Revision)
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if plan.TotalDurationSec != fix.ExpectedPlaybackPlan.TotalDurationSec {
			t.Fatalf("totalDurationSec got %v, want %v", plan.TotalDurationSec, fix.ExpectedPlaybackPlan.TotalDurationSec)
		}
		if len(plan.Events) != len(fix.ExpectedPlaybackPlan.Events) {
			t.Fatalf("event count got %d, want %d", len(plan.Events), len(fix.ExpectedPlaybackPlan.Events))
		}
		for i, exp := range fix.ExpectedPlaybackPlan.Events {
			got := plan.Events[i]
			if got.MIDIPitch != exp.MIDIPitch ||
				!got.StartBeat.Equal(exp.StartBeat) || !got.DurationBeat.Equal(exp.DurationBeat) ||
				got.StartSec != exp.StartSec || got.DurationSec != exp.DurationSec {
				t.Fatalf("event[%d] got %+v, want %+v", i, got, exp)
			}
		}
	})

	t.Run("AC-10 happy-birthday 12.50s and gapless rests", func(t *testing.T) {
		raw := loadFixtureBytes(t, "happy-birthday.fixture.json")
		var fix struct {
			Setup struct {
				Title           string                `json:"title"`
				KeySignature    note.KeySignature     `json:"keySignature"`
				TimeSignature   measure.TimeSignature `json:"timeSignature"`
				PickupDuration  *measure.Fraction     `json:"pickupDuration"`
				Tempo           score.Tempo           `json:"tempo"`
				InitialMeasures int                   `json:"initialMeasures"`
			} `json:"setup"`
			KeyboardScript []string `json:"keyboardScript"`
		}
		if err := json.Unmarshal(raw, &fix); err != nil {
			t.Fatalf("unmarshal happy-birthday: %v", err)
		}

		s := score.New(score.Config{
			Title:          fix.Setup.Title,
			Measures:       fix.Setup.InitialMeasures,
			TimeSignature:  fix.Setup.TimeSignature,
			PickupDuration: fix.Setup.PickupDuration,
			KeySignature:   fix.Setup.KeySignature,
			Tempo:          fix.Setup.Tempo,
		})
		sess := session.NewFromScore(s)
		durMap := map[string]measure.Fraction{
			"3": measure.MustFraction(1, 8),
			"4": measure.MustFraction(1, 4),
			"5": measure.MustFraction(1, 2),
		}
		curDur := measure.MustFraction(1, 4)
		mIdx := 0
		offset := measure.MustFraction(0, 1)
		var lastMID, lastVID score.NodeID
		var lastEID string
		for _, tok := range fix.KeyboardScript {
			if d, ok := durMap[tok]; ok {
				curDur = d
				continue
			}
			if tok == "Shift+ArrowUp" {
				_, _ = sess.Dispatch(score.TransposeEventCommand{
					MeasureID: lastMID, VoiceID: lastVID, EventID: score.NodeID(lastEID), Octaves: 1,
				})
				continue
			}
			snap := sess.Snapshot()
			if offset.Cmp(snap.EffectiveCapacity(mIdx)) >= 0 {
				mIdx++
				offset = measure.MustFraction(0, 1)
			}
			if mIdx >= len(snap.MeasureMap) {
				res, _ := sess.Dispatch(score.AppendMeasureAndPutEventCommand{
					Kind: note.KindNote, Duration: curDur, PitchInput: &note.PitchInput{Step: note.PitchStep(tok)},
				})
				snap = sess.Snapshot()
				lastMID = snap.MeasureMap[mIdx].MeasureID
				lastVID = score.NodeID(snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID)
				lastEID = res.CreatedEventID
				offset = curDur
				continue
			}
			lastMID = snap.MeasureMap[mIdx].MeasureID
			lastVID = score.NodeID(snap.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID)
			res, _ := sess.Dispatch(score.PutEventCommand{
				MeasureID: lastMID, VoiceID: lastVID, Offset: offset, Kind: note.KindNote,
				Duration: curDur, PitchInput: &note.PitchInput{Step: note.PitchStep(tok)},
			})
			lastEID = res.CreatedEventID
			offset, _ = offset.Add(curDur)
		}

		plan, err := playback.Compile(sess.Snapshot(), sess.HistoryMeta().Revision)
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if plan.TotalDurationSec != 12.5 || !plan.TotalDurationBeat.Equal(measure.MustFraction(25, 4)) {
			t.Fatalf("expected 12.5s / 25/4, got %v / %s", plan.TotalDurationSec, plan.TotalDurationBeat)
		}
		if len(plan.Events) != 25 {
			t.Fatalf("expected 25 audio note events, got %d", len(plan.Events))
		}
		if len(plan.PlayheadSpans) != 26 {
			t.Fatalf("expected 26 playhead spans (25 notes + 1 rest), got %d", len(plan.PlayheadSpans))
		}
		if plan.PlayheadSpans[0].StartSec != 0.0 || plan.PlayheadSpans[2].StartSec != 0.5 {
			t.Fatalf("pickup startSec mismatch: ev0=%v ev2=%v", plan.PlayheadSpans[0].StartSec, plan.PlayheadSpans[2].StartSec)
		}
		for i := 0; i < len(plan.PlayheadSpans)-1; i++ {
			if plan.PlayheadSpans[i].StartSec+plan.PlayheadSpans[i].DurationSec != plan.PlayheadSpans[i+1].StartSec {
				t.Fatalf("gap/overlap at playheadSpan[%d]: %v + %v != %v", i, plan.PlayheadSpans[i].StartSec, plan.PlayheadSpans[i].DurationSec, plan.PlayheadSpans[i+1].StartSec)
			}
		}
	})

	t.Run("AC-10 tempo bounds 40 and 240 BPM", func(t *testing.T) {
		for _, tc := range []struct {
			bpm int
			sec float64
		}{{40, 1.5}, {240, 0.25}} {
			s := score.New(score.Config{
				Measures: 1,
				Tempo:    score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: tc.bpm},
			})
			sess := session.NewFromScore(s)
			p := note.Pitch{Step: note.StepC, Alter: 0, Octave: 4}
			_, _ = sess.Dispatch(score.PutEventCommand{
				MeasureID: s.MeasureMap[0].MeasureID,
				VoiceID:   score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID),
				Offset:    measure.MustFraction(0, 1),
				Kind:      note.KindNote,
				Duration:  measure.MustFraction(1, 4),
				Pitch:     &p,
			})
			plan, err := playback.Compile(sess.Snapshot(), sess.HistoryMeta().Revision)
			if err != nil {
				t.Fatalf("Compile(%d BPM) failed: %v", tc.bpm, err)
			}
			if math.Abs(plan.Events[0].DurationSec-tc.sec) > 1e-12 {
				t.Fatalf("%d BPM quarter duration got %v, want %v", tc.bpm, plan.Events[0].DurationSec, tc.sec)
			}
		}
	})

	t.Run("non-dyadic flexible meters and 300-bar playback", func(t *testing.T) {
		raw := loadFixtureBytes(t, "flexible-meter-and-unbounded-bars.fixture.json")
		var fix struct {
			NonDyadicCases []struct {
				ID               string                `json:"id"`
				TimeSignature    measure.TimeSignature `json:"timeSignature"`
				TempoBPM         int                   `json:"tempoBpm"`
				KeyboardScript   []string              `json:"keyboardScript"`
				ExpectedPlayback struct {
					TotalDurationSec float64   `json:"totalDurationSec"`
					StartSecs        []float64 `json:"startSecs"`
					DurationSecEach  float64   `json:"durationSecEach"`
				} `json:"expectedPlayback"`
			} `json:"nonDyadicCases"`
		}
		if err := json.Unmarshal(raw, &fix); err != nil {
			t.Fatalf("unmarshal flexible fixture: %v", err)
		}

		for _, tc := range fix.NonDyadicCases {
			s := score.New(score.Config{
				Measures:      1,
				TimeSignature: tc.TimeSignature,
				Tempo:         score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: tc.TempoBPM},
			})
			sess := session.NewFromScore(s)
			beatUnit := tc.TimeSignature.BeatUnit()
			offset := measure.MustFraction(0, 1)
			mID := s.MeasureMap[0].MeasureID
			vID := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
			for _, tok := range tc.KeyboardScript {
				if tok == "7" {
					continue
				}
				if _, err := sess.Dispatch(score.PutEventCommand{
					MeasureID:  mID,
					VoiceID:    vID,
					Offset:     offset,
					Kind:       note.KindNote,
					Duration:   beatUnit,
					PitchInput: &note.PitchInput{Step: note.PitchStep(tok)},
				}); err != nil {
					t.Fatalf("PutEvent %s failed: %v", tok, err)
				}
				offset, _ = offset.Add(beatUnit)
			}
			plan, err := playback.Compile(sess.Snapshot(), sess.HistoryMeta().Revision)
			if err != nil {
				t.Fatalf("Compile %s failed: %v", tc.ID, err)
			}
			if math.Abs(plan.TotalDurationSec-tc.ExpectedPlayback.TotalDurationSec) > 1e-12 {
				t.Fatalf("%s totalDurationSec got %v, want %v", tc.ID, plan.TotalDurationSec, tc.ExpectedPlayback.TotalDurationSec)
			}
			for i, expStart := range tc.ExpectedPlayback.StartSecs {
				if math.Abs(plan.PlayheadSpans[i].StartSec-expStart) > 1e-12 ||
					math.Abs(plan.PlayheadSpans[i].DurationSec-tc.ExpectedPlayback.DurationSecEach) > 1e-12 {
					t.Fatalf("%s span[%d] time got (%v, %v), want (%v, %v)", tc.ID, i, plan.PlayheadSpans[i].StartSec, plan.PlayheadSpans[i].DurationSec, expStart, tc.ExpectedPlayback.DurationSecEach)
				}
			}
		}

		sess := session.New()
		for len(sess.Snapshot().MeasureMap) < 300 {
			if _, err := sess.Dispatch(score.AppendMeasureCommand{}); err != nil {
				t.Fatalf("AppendMeasure failed: %v", err)
			}
		}
		plan, err := playback.Compile(sess.Snapshot(), sess.HistoryMeta().Revision)
		if err != nil {
			t.Fatalf("Compile 300 bars failed: %v", err)
		}
		if plan.TotalDurationSec != 600.0 {
			t.Fatalf("expected 600.0s for 300 bars of 4/4 at 120 BPM, got %v", plan.TotalDurationSec)
		}
	})

	t.Run("SATB treble-8vb tie coalescing, hairpins, and deterministic humanization", func(t *testing.T) {
		s, err := score.NewPreset(score.PresetSATBChoir, score.Config{
			Measures:     2,
			KeySignature: note.KeySignature{Fifths: -3, Mode: "major"},
			Tempo:        score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 96},
		})
		if err != nil {
			t.Fatalf("NewPreset failed: %v", err)
		}
		sess := session.NewFromScore(s)
		// Tenor (part 2, treble-8vb): Bb3(1/2) ~ Bb3(1/4) in bar 0.
		m0 := s.MeasureMap[0].MeasureID
		tenorStaff := s.Parts[2].Staves[0].StaffID
		tenorV0 := score.NodeID(s.Parts[2].Staves[0].Measures[0].Voices[0].VoiceID)
		bb3 := note.Pitch{Step: note.StepB, Alter: -1, Octave: 3}
		r1, _ := sess.Dispatch(score.PutEventCommand{
			MeasureID: m0, VoiceID: tenorV0, Offset: measure.MustFraction(0, 1),
			Kind: note.KindNote, Duration: measure.MustFraction(1, 2), Pitch: &bb3,
		})
		r2, _ := sess.Dispatch(score.PutEventCommand{
			MeasureID: m0, VoiceID: tenorV0, Offset: measure.MustFraction(1, 2),
			Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &bb3,
		})
		_, _ = sess.Dispatch(score.AddSpanCommand{
			Span: score.Span{
				Kind: score.SpanTie, StaffID: tenorStaff, VoiceSlot: 0,
				StartEventID: score.NodeID(r1.CreatedEventID), EndEventID: score.NodeID(r2.CreatedEventID),
			},
		})
		_, _ = sess.Dispatch(score.AddSpanCommand{
			Span: score.Span{Kind: score.SpanDynamic, StaffID: tenorStaff, StartEventID: score.NodeID(r1.CreatedEventID), Level: score.DynMF},
		})
		_, _ = sess.Dispatch(score.AddSpanCommand{
			Span: score.Span{
				Kind: score.SpanHairpin, StaffID: tenorStaff,
				StartEventID: score.NodeID(r1.CreatedEventID), EndEventID: score.NodeID(r2.CreatedEventID), Direction: score.HairpinCresc,
			},
		})

		compiler := playback.DefaultPlaybackCompiler{}
		planClean, err := compiler.Compile(sess.Snapshot(), 1, playback.CompileOptions{Humanize: false})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if len(planClean.Events) != 1 {
			t.Fatalf("expected 1 coalesced TimedEvent, got %d", len(planClean.Events))
		}
		ev := planClean.Events[0]
		if ev.MIDIPitch != 58 || ev.DurationSec != 1.875 || len(ev.TiedEventIDs) != 2 {
			t.Fatalf("unexpected coalesced tenor event: %+v", ev)
		}
		if ev.EndVelocity <= ev.Velocity {
			t.Fatalf("expected cresc hairpin endVelocity > startVelocity: start=%d end=%d", ev.Velocity, ev.EndVelocity)
		}

		pA, _ := compiler.Compile(sess.Snapshot(), 1, playback.CompileOptions{Humanize: true})
		pB, _ := compiler.Compile(sess.Snapshot(), 1, playback.CompileOptions{Humanize: true})
		bA, _ := playback.MarshalPlan(pA)
		bB, _ := playback.MarshalPlan(pB)
		if string(bA) != string(bB) {
			t.Fatalf("humanized PlaybackPlan not byte-deterministic")
		}
		if pA.Events[0].TimingOffsetUs < -6000 || pA.Events[0].TimingOffsetUs > 6000 {
			t.Fatalf("timingOffsetUs out of bounds [-6000..6000]: %d", pA.Events[0].TimingOffsetUs)
		}
	})
}
