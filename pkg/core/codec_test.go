package core_test

import (
	"encoding/json"
	"errors"
	"math"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func TestJiwaJsonRoundTripAndValidation(t *testing.T) {
	codec := core.CanonicalJSONCodec{}
	sess := core.NewSession()

	// Make a small edit then export & re-import byte-identically.
	m0 := sess.Snapshot().MeasureMap[0].MeasureID
	v0 := sess.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
	p := core.Pitch{Step: core.StepG, Alter: 1, Octave: 4}
	if _, err := sess.Dispatch(core.PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: core.MustFraction(0, 1), Kind: core.KindNote,
		Duration: core.MustFraction(1, 4), Pitch: &p,
	}); err != nil {
		t.Fatalf("PutEvent failed: %v", err)
	}
	rawA, err := sess.ExportJSON()
	if err != nil {
		t.Fatalf("ExportJSON failed: %v", err)
	}

	if _, err := sess.LoadJSON(rawA); err != nil {
		t.Fatalf("LoadJSON(rawA) failed: %v", err)
	}
	rawB, err := sess.ExportJSON()
	if err != nil {
		t.Fatalf("ExportJSON after reload failed: %v", err)
	}
	if string(rawA) != string(rawB) {
		t.Fatalf("round-trip .jiwa.json not byte-identical")
	}

	// Load invalid-jiwa-json.fixture.json and verify all 11 negative vectors reject cleanly without mutating active Session.
	negRaw := loadFixtureBytes(t, "invalid-jiwa-json.fixture.json")
	var negFix struct {
		Vectors []struct {
			ID       string `json:"id"`
			RawInput string `json:"rawInput"`
		} `json:"vectors"`
	}
	if err := json.Unmarshal(negRaw, &negFix); err != nil {
		t.Fatalf("unmarshal negative fixture: %v", err)
	}
	if len(negFix.Vectors) != 11 {
		t.Fatalf("expected 11 negative vectors, got %d", len(negFix.Vectors))
	}

	mutators := map[string]func(map[string]any){
		"missing_schema_version": func(d map[string]any) { delete(d, "schemaVersion") },
		"unsupported_major_version": func(d map[string]any) { d["schemaVersion"] = "2.0" },
		"zero_denominator_fraction": func(d map[string]any) {
			ev := firstEventMap(d)
			ev["duration"] = map[string]any{"num": 1, "den": 0}
		},
		"negative_denominator_fraction": func(d map[string]any) {
			ev := firstEventMap(d)
			ev["duration"] = map[string]any{"num": 1, "den": -4}
		},
		"invalid_time_signature_zero_beats": func(d map[string]any) {
			mm := d["measureMap"].([]any)[0].(map[string]any)
			mm["timeSignature"] = map[string]any{"beats": 0, "beatType": 4}
		},
		"invalid_time_signature_zero_beattype": func(d map[string]any) {
			mm := d["measureMap"].([]any)[0].(map[string]any)
			mm["timeSignature"] = map[string]any{"beats": 4, "beatType": 0}
		},
		"duplicate_event_ids": func(d map[string]any) {
			m0 := firstMeasureMap(d)
			m1 := secondMeasureMap(d)
			ev0 := m0["voices"].([]any)[0].(map[string]any)["events"].([]any)[0].(map[string]any)
			ev1 := m1["voices"].([]any)[0].(map[string]any)["events"].([]any)[0].(map[string]any)
			ev1["eventId"] = ev0["eventId"]
		},
		"broken_bar_capacity_sum": func(d map[string]any) {
			ev := firstEventMap(d)
			ev["duration"] = map[string]any{"num": 3, "den": 4}
		},
		"out_of_range_tempo": func(d map[string]any) {
			mm := d["measureMap"].([]any)[0].(map[string]any)
			mm["tempo"] = map[string]any{"beatUnit": map[string]any{"num": 1, "den": 4}, "bpm": 300}
		},
		"out_of_range_pitch_octave": func(d map[string]any) {
			ev := firstEventMap(d)
			ev["pitch"] = map[string]any{"step": "C", "alter": 0, "octave": 8}
		},
	}

	beforeBytes, _ := sess.ExportJSON()
	for _, vec := range negFix.Vectors {
		t.Run(vec.ID, func(t *testing.T) {
			var payload []byte
			if vec.RawInput != "" {
				payload = []byte(vec.RawInput)
			} else {
				var doc map[string]any
				if err := json.Unmarshal(rawA, &doc); err != nil {
					t.Fatalf("unmarshal base doc: %v", err)
				}
				fn, ok := mutators[vec.ID]
				if !ok {
					t.Fatalf("missing mutator for %s", vec.ID)
				}
				fn(doc)
				payload, _ = json.Marshal(doc)
			}

			if _, err := codec.DecodeScore(payload); err == nil {
				t.Fatalf("DecodeScore unexpectedly accepted vector %s", vec.ID)
			}
			if _, err := sess.LoadJSON(payload); err == nil {
				t.Fatalf("Session.LoadJSON unexpectedly accepted vector %s", vec.ID)
			}
			afterBytes, _ := sess.ExportJSON()
			if string(afterBytes) != string(beforeBytes) {
				t.Fatalf("active Session mutated on failed LoadJSON(%s)", vec.ID)
			}
		})
	}
}

func TestFlexibleMeters(t *testing.T) {
	raw := loadFixtureBytes(t, "flexible-meter-and-unbounded-bars.fixture.json")
	var fix struct {
		NonDyadicCases []struct {
			ID                    string             `json:"id"`
			TimeSignature         core.TimeSignature `json:"timeSignature"`
			TempoBPM              int                `json:"tempoBpm"`
			KeyboardScript        []string           `json:"keyboardScript"`
			ExpectedBarDuration   core.Fraction      `json:"expectedBarDuration"`
			ExpectedEventCount    int                `json:"expectedEventCount"`
			ExpectedEventDuration core.Fraction      `json:"expectedEventDuration"`
			ExpectedPlayback      struct {
				TotalDurationSec float64   `json:"totalDurationSec"`
				StartSecs        []float64 `json:"startSecs"`
				DurationSecEach  float64   `json:"durationSecEach"`
			} `json:"expectedPlayback"`
		} `json:"nonDyadicCases"`
		InvalidMeters []core.TimeSignature `json:"invalidMeters"`
	}
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal flexible fixture: %v", err)
	}

	for _, tc := range fix.NonDyadicCases {
		t.Run(tc.ID, func(t *testing.T) {
			s := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
				Measures:      1,
				TimeSignature: tc.TimeSignature,
				Tempo:         core.Tempo{BeatUnit: core.MustFraction(1, 4), BPM: tc.TempoBPM},
			})
			if !s.EffectiveCapacity(0).Equal(tc.ExpectedBarDuration) {
				t.Fatalf("bar duration got %s, want %s", s.EffectiveCapacity(0), tc.ExpectedBarDuration)
			}
			sess := core.NewSessionFromScore(s)
			beatUnit := tc.TimeSignature.BeatUnit()
			offset := core.MustFraction(0, 1)
			mID := s.MeasureMap[0].MeasureID
			vID := s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
			for _, tok := range tc.KeyboardScript {
				if tok == "7" {
					continue
				}
				if _, err := sess.Dispatch(core.PutEventCommand{
					MeasureID:  mID,
					VoiceID:    vID,
					Offset:     offset,
					Kind:       core.KindNote,
					Duration:   beatUnit,
					PitchInput: &core.PitchInput{Step: core.PitchStep(tok)},
				}); err != nil {
					t.Fatalf("PutEvent %s failed: %v", tok, err)
				}
				offset, _ = offset.Add(beatUnit)
			}
			events := sess.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events
			if len(events) != tc.ExpectedEventCount {
				t.Fatalf("event count got %d, want %d", len(events), tc.ExpectedEventCount)
			}
			for _, ev := range events {
				if !ev.Duration.Equal(tc.ExpectedEventDuration) {
					t.Fatalf("event duration got %s, want %s", ev.Duration, tc.ExpectedEventDuration)
				}
			}
			plan, err := sess.CompilePlayback()
			if err != nil {
				t.Fatalf("CompilePlayback failed: %v", err)
			}
			if math.Abs(plan.TotalDurationSec-tc.ExpectedPlayback.TotalDurationSec) > 1e-12 {
				t.Fatalf("totalDurationSec got %v, want %v", plan.TotalDurationSec, tc.ExpectedPlayback.TotalDurationSec)
			}
			for i, expStart := range tc.ExpectedPlayback.StartSecs {
				if math.Abs(plan.Events[i].StartSec-expStart) > 1e-12 ||
					math.Abs(plan.Events[i].DurationSec-tc.ExpectedPlayback.DurationSecEach) > 1e-12 {
					t.Fatalf("event[%d] time got (%v, %v), want (%v, %v)", i, plan.Events[i].StartSec, plan.Events[i].DurationSec, expStart, tc.ExpectedPlayback.DurationSecEach)
				}
			}
		})
	}

	sess := core.NewSession()
	for _, bad := range fix.InvalidMeters {
		_, err := sess.Dispatch(core.SetTimeSignatureCommand{Beats: bad.Beats, BeatType: bad.BeatType})
		var domErr *core.DomainError
		if !errors.As(err, &domErr) || domErr.Code != core.ErrInvalidTimeSignature {
			t.Fatalf("expected ErrInvalidTimeSignature for %+v, got %v", bad, err)
		}
	}
}

func TestUnbounded300Measures(t *testing.T) {
	sess := core.NewSession()
	for len(sess.Snapshot().MeasureMap) < 300 {
		if _, err := sess.Dispatch(core.AppendMeasureCommand{}); err != nil {
			t.Fatalf("AppendMeasure failed at %d: %v", len(sess.Snapshot().MeasureMap), err)
		}
	}
	snap := sess.Snapshot()
	if len(snap.MeasureMap) != 300 {
		t.Fatalf("expected 300 measures, got %d", len(snap.MeasureMap))
	}

	m299 := snap.MeasureMap[299].MeasureID
	v299 := snap.Parts[0].Staves[0].Measures[299].Voices[0].VoiceID
	c5 := core.Pitch{Step: core.StepC, Alter: 0, Octave: 5}
	if _, err := sess.Dispatch(core.PutEventCommand{
		MeasureID: m299,
		VoiceID:   v299,
		Offset:    core.MustFraction(0, 1),
		Kind:      core.KindNote,
		Duration:  core.MustFraction(1, 4),
		Pitch:     &c5,
	}); err != nil {
		t.Fatalf("PutEvent on measure 299 failed: %v", err)
	}

	raw1, err := sess.ExportJSON()
	if err != nil {
		t.Fatalf("ExportJSON 300 bars failed: %v", err)
	}
	if _, err := sess.LoadJSON(raw1); err != nil {
		t.Fatalf("LoadJSON 300 bars failed: %v", err)
	}
	raw2, err := sess.ExportJSON()
	if err != nil {
		t.Fatalf("re-ExportJSON 300 bars failed: %v", err)
	}
	if string(raw1) != string(raw2) {
		t.Fatalf("300-measure round-trip not byte-identical")
	}

	plan, err := sess.CompilePlayback()
	if err != nil {
		t.Fatalf("CompilePlayback 300 bars failed: %v", err)
	}
	if plan.TotalDurationSec != 600.0 {
		t.Fatalf("expected 600.0s for 300 bars of 4/4 at 120 BPM, got %v", plan.TotalDurationSec)
	}
}

func firstMeasureMap(d map[string]any) map[string]any {
	return d["parts"].([]any)[0].(map[string]any)["staves"].([]any)[0].(map[string]any)["measures"].([]any)[0].(map[string]any)
}

func secondMeasureMap(d map[string]any) map[string]any {
	return d["parts"].([]any)[0].(map[string]any)["staves"].([]any)[0].(map[string]any)["measures"].([]any)[1].(map[string]any)
}

func firstEventMap(d map[string]any) map[string]any {
	return firstMeasureMap(d)["voices"].([]any)[0].(map[string]any)["events"].([]any)[0].(map[string]any)
}
