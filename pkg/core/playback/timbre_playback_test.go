package playback_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func intPtr(v int) *int { return &v }

func makeTimbreTestScore(parts []score.Part, customTimbres []score.CustomTimbrePreset) *score.Score {
	return &score.Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      score.Metadata{Title: "Timbre Test"},
		MeasureMap: []score.MeasureMeta{{
			MeasureID:     "m_1",
			Index:         0,
			KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
			TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
			Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
		}},
		CustomTimbres: customTimbres,
		Parts:         parts,
		Spans:         []score.Span{},
	}
}

func makeSingleNotePart(num int, role score.PartRole, timbre *score.PartTimbre, events ...note.Event) score.Part {
	sNum := strconv.Itoa(num)
	id := "p_" + sNum
	staffID := score.NodeID("s_" + sNum)
	voiceID := "v_" + sNum
	if len(events) == 0 {
		events = []note.Event{
			note.NewNote("e_"+sNum, measure.MustFraction(1, 1), note.Pitch{Step: note.StepC, Octave: 4}),
		}
	}
	return score.Part{
		PartID:    score.NodeID(id),
		Name:      id,
		ShortName: id,
		Role:      role,
		Timbre:    timbre,
		Staves: []score.Staff{{
			StaffID: staffID,
			Clef:    string(score.ClefTreble),
			Measures: []score.Measure{{
				MeasureID: "m_1",
				Voices: []note.Voice{{
					VoiceID: voiceID,
					Events:  events,
				}},
			}},
		}},
	}
}

func validPartTimbrePlan() playback.PartTimbrePlan {
	return playback.PartTimbrePlan{
		PartID:              "P1",
		PresetID:            "flute",
		BasePresetID:        "flute",
		Instrument:          playback.InstrumentWoodwind,
		MIDIProgram:         74,
		BrightnessPct:       74,
		AttackMs:            28,
		ReleaseMs:           160,
		VibratoDepthCents:   12,
		VibratoRateTenthsHz: 52,
		WarmthPct:           38,
		VowelMorphPct:       0,
	}
}

func assertDomainErrorCode(t *testing.T, err error, want score.DomainErrorCode) {
	t.Helper()
	if err == nil {
		t.Fatalf("expected error %s, got nil", want)
	}
	var domErr *score.DomainError
	if !errors.As(err, &domErr) {
		t.Fatalf("expected *score.DomainError(%s), got %T: %v", want, err, err)
	}
	if domErr.Code != want {
		t.Fatalf("expected error code %s, got %s (%s)", want, domErr.Code, domErr.Message)
	}
}

func TestPartTimbrePlanValidate(t *testing.T) {
	t.Run("FIX-AC2-02 boundary violations and valid extremes", func(t *testing.T) {
		tests := []struct {
			name    string
			mutate  func(*playback.PartTimbrePlan)
			wantErr score.DomainErrorCode
		}{
			{"empty partId", func(p *playback.PartTimbrePlan) { p.PartID = "" }, score.ErrInvalidScore},
			{"empty presetId", func(p *playback.PartTimbrePlan) { p.PresetID = "" }, score.ErrInvalidScore},
			{"empty basePresetId", func(p *playback.PartTimbrePlan) { p.BasePresetID = "" }, score.ErrInvalidScore},
			{"invalid instrument", func(p *playback.PartTimbrePlan) { p.Instrument = "kazoo" }, score.ErrInvalidScore},
			{"midiProgram 0", func(p *playback.PartTimbrePlan) { p.MIDIProgram = 0 }, score.ErrOutOfRange},
			{"midiProgram 129", func(p *playback.PartTimbrePlan) { p.MIDIProgram = 129 }, score.ErrOutOfRange},
			{"brightness -1", func(p *playback.PartTimbrePlan) { p.BrightnessPct = -1 }, score.ErrOutOfRange},
			{"brightness 101", func(p *playback.PartTimbrePlan) { p.BrightnessPct = 101 }, score.ErrOutOfRange},
			{"attack 0", func(p *playback.PartTimbrePlan) { p.AttackMs = 0 }, score.ErrOutOfRange},
			{"attack 501", func(p *playback.PartTimbrePlan) { p.AttackMs = 501 }, score.ErrOutOfRange},
			{"release 9", func(p *playback.PartTimbrePlan) { p.ReleaseMs = 9 }, score.ErrOutOfRange},
			{"release 2001", func(p *playback.PartTimbrePlan) { p.ReleaseMs = 2001 }, score.ErrOutOfRange},
			{"vibratoDepth -1", func(p *playback.PartTimbrePlan) { p.VibratoDepthCents = -1 }, score.ErrOutOfRange},
			{"vibratoDepth 51", func(p *playback.PartTimbrePlan) { p.VibratoDepthCents = 51 }, score.ErrOutOfRange},
			{"vibratoRate -1", func(p *playback.PartTimbrePlan) { p.VibratoRateTenthsHz = -1 }, score.ErrOutOfRange},
			{"vibratoRate 101", func(p *playback.PartTimbrePlan) { p.VibratoRateTenthsHz = 101 }, score.ErrOutOfRange},
			{"warmth -1", func(p *playback.PartTimbrePlan) { p.WarmthPct = -1 }, score.ErrOutOfRange},
			{"warmth 101", func(p *playback.PartTimbrePlan) { p.WarmthPct = 101 }, score.ErrOutOfRange},
			{"vowelMorph -1", func(p *playback.PartTimbrePlan) { p.VowelMorphPct = -1 }, score.ErrOutOfRange},
			{"vowelMorph 101", func(p *playback.PartTimbrePlan) { p.VowelMorphPct = 101 }, score.ErrOutOfRange},
			{"valid min extremes", func(p *playback.PartTimbrePlan) {
				p.MIDIProgram = 1
				p.BrightnessPct = score.MinTimbreBrightnessPct
				p.AttackMs = score.MinTimbreAttackMs
				p.ReleaseMs = score.MinTimbreReleaseMs
				p.VibratoDepthCents = score.MinTimbreVibratoDepthCents
				p.VibratoRateTenthsHz = score.MinTimbreVibratoRateTenthsHz
				p.WarmthPct = score.MinTimbreWarmthPct
				p.VowelMorphPct = score.MinTimbreVowelMorphPct
			}, ""},
			{"valid max extremes", func(p *playback.PartTimbrePlan) {
				p.MIDIProgram = 128
				p.BrightnessPct = score.MaxTimbreBrightnessPct
				p.AttackMs = score.MaxTimbreAttackMs
				p.ReleaseMs = score.MaxTimbreReleaseMs
				p.VibratoDepthCents = score.MaxTimbreVibratoDepthCents
				p.VibratoRateTenthsHz = score.MaxTimbreVibratoRateTenthsHz
				p.WarmthPct = score.MaxTimbreWarmthPct
				p.VowelMorphPct = score.MaxTimbreVowelMorphPct
			}, ""},
		}

		for _, tc := range tests {
			t.Run(tc.name, func(t *testing.T) {
				pt := validPartTimbrePlan()
				tc.mutate(&pt)
				err := pt.Validate()
				if tc.wantErr == "" {
					if err != nil {
						t.Fatalf("expected nil error, got %v", err)
					}
					return
				}
				assertDomainErrorCode(t, err, tc.wantErr)
			})
		}
	})
}

func TestPartTimbrePlanHasVibrato(t *testing.T) {
	t.Run("FIX-AC1-02 truth table", func(t *testing.T) {
		tests := []struct {
			name  string
			depth int
			rate  int
			want  bool
		}{
			{"both zero", 0, 0, false},
			{"zero depth positive rate", 0, 52, false},
			{"positive depth zero rate", 15, 0, false},
			{"both positive", 15, 52, true},
		}
		for _, tc := range tests {
			t.Run(tc.name, func(t *testing.T) {
				pt := validPartTimbrePlan()
				pt.VibratoDepthCents = tc.depth
				pt.VibratoRateTenthsHz = tc.rate
				if got := pt.HasVibrato(); got != tc.want {
					t.Fatalf("HasVibrato(depth=%d, rate=%d) = %v, want %v", tc.depth, tc.rate, got, tc.want)
				}
			})
		}
	})
}

func TestPartTimbrePlanCompilation(t *testing.T) {
	t.Run("FIX-AC1-01 ordered 4-part mixed SATB with untimbred role default", func(t *testing.T) {
		s := makeTimbreTestScore([]score.Part{
			makeSingleNotePart(1, score.RoleSoprano, &score.PartTimbre{
				PresetID: "flute",
				Shape: &score.TimbreShape{
					BrightnessPct:       intPtr(85),
					AttackMs:            intPtr(25),
					ReleaseMs:           intPtr(180),
					VibratoDepthCents:   intPtr(15),
					VibratoRateTenthsHz: intPtr(52),
					WarmthPct:           intPtr(30),
				},
			}),
			makeSingleNotePart(2, score.RoleAlto, nil),
			makeSingleNotePart(3, score.RoleTenor, &score.PartTimbre{
				PresetID: "choir-ooh",
				Shape:    &score.TimbreShape{VowelMorphPct: intPtr(85)},
			}),
			makeSingleNotePart(4, score.RoleBass, &score.PartTimbre{
				PresetID: "pizzicato-strings",
				Shape: &score.TimbreShape{
					BrightnessPct: intPtr(65),
					AttackMs:      intPtr(5),
					ReleaseMs:     intPtr(120),
				},
			}),
		}, nil)

		plan, err := playback.Compile(s, 1, playback.CompileOptions{Humanize: false})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if err := plan.Validate(); err != nil {
			t.Fatalf("plan.Validate failed: %v", err)
		}
		if len(plan.PartTimbres) != 4 {
			t.Fatalf("got %d partTimbres, want 4", len(plan.PartTimbres))
		}

		wantP1 := playback.PartTimbrePlan{
			PartID: "p_1", PresetID: "flute", BasePresetID: "flute",
			Instrument: playback.InstrumentWoodwind, MIDIProgram: 74,
			BrightnessPct: 85, AttackMs: 25, ReleaseMs: 180,
			VibratoDepthCents: 15, VibratoRateTenthsHz: 52, WarmthPct: 30, VowelMorphPct: 0,
		}
		if plan.PartTimbres[0] != wantP1 {
			t.Fatalf("partTimbres[0] = %+v, want %+v", plan.PartTimbres[0], wantP1)
		}

		altoDef, err := score.ResolvePartTimbre(s.Parts[1], nil)
		if err != nil {
			t.Fatalf("ResolvePartTimbre(p_2): %v", err)
		}
		if got := plan.PartTimbres[1]; got.PartID != "p_2" || got.PresetID != altoDef.PresetID || got.BasePresetID != altoDef.BasePresetID || got.Instrument != playback.InstrumentVocal || got.MIDIProgram != altoDef.MIDIProgram {
			t.Fatalf("partTimbres[1] = %+v, want role default %+v", got, altoDef)
		}

		if got := plan.PartTimbres[2]; got.PartID != "p_3" || got.PresetID != "choir-ooh" || got.BasePresetID != "choir-ooh" || got.Instrument != playback.InstrumentVocal || got.MIDIProgram != 54 || got.VowelMorphPct != 85 {
			t.Fatalf("partTimbres[2] = %+v, unexpected choir-ooh values", got)
		}

		if got := plan.PartTimbres[3]; got.PartID != "p_4" || got.PresetID != "pizzicato-strings" || got.BasePresetID != "pizzicato-strings" || got.Instrument != playback.InstrumentStrings || got.MIDIProgram != 46 || got.BrightnessPct != 65 || got.AttackMs != 5 || got.ReleaseMs != 120 {
			t.Fatalf("partTimbres[3] = %+v, unexpected pizzicato-strings values", got)
		}

		raw, err := playback.MarshalPlan(plan)
		if err != nil {
			t.Fatalf("MarshalPlan failed: %v", err)
		}
		var decoded struct {
			PartTimbres []map[string]any `json:"partTimbres"`
		}
		if err := json.Unmarshal(raw, &decoded); err != nil {
			t.Fatalf("Unmarshal raw plan: %v", err)
		}
		wantKeys := []string{
			"partId", "presetId", "basePresetId", "instrument", "midiProgram",
			"brightnessPct", "attackMs", "releaseMs", "vibratoDepthCents",
			"vibratoRateTenthsHz", "warmthPct", "vowelMorphPct",
		}
		for i, entry := range decoded.PartTimbres {
			if len(entry) != len(wantKeys) {
				t.Fatalf("partTimbres[%d] has %d keys, want %d: %+v", i, len(entry), len(wantKeys), entry)
			}
			for _, k := range wantKeys {
				if _, ok := entry[k]; !ok {
					t.Fatalf("partTimbres[%d] missing required key %q", i, k)
				}
			}
		}
	})

	t.Run("FIX-AC1-02 explicit zero overrides serialized verbatim", func(t *testing.T) {
		s := makeTimbreTestScore([]score.Part{
			makeSingleNotePart(1, score.RoleSoprano, &score.PartTimbre{
				PresetID: "flute",
				Shape: &score.TimbreShape{
					BrightnessPct:       intPtr(0),
					VibratoDepthCents:   intPtr(0),
					VibratoRateTenthsHz: intPtr(0),
					WarmthPct:           intPtr(0),
					VowelMorphPct:       intPtr(0),
				},
			}),
		}, nil)

		plan, err := playback.Compile(s, 1, playback.CompileOptions{Humanize: false})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if plan.PartTimbres[0].HasVibrato() {
			t.Fatalf("expected HasVibrato()==false for zero vibrato override")
		}
		raw, err := playback.MarshalPlan(plan)
		if err != nil {
			t.Fatalf("MarshalPlan failed: %v", err)
		}
		jsonStr := string(raw)
		for _, want := range []string{
			`"brightnessPct":0`,
			`"vibratoDepthCents":0`,
			`"vibratoRateTenthsHz":0`,
			`"warmthPct":0`,
			`"vowelMorphPct":0`,
		} {
			if !strings.Contains(jsonStr, want) {
				t.Fatalf("expected %s verbatim in JSON, got %s", want, jsonStr)
			}
		}
	})

	t.Run("FIX-AC1-03 non-lexicographic part ordering preserved", func(t *testing.T) {
		nums := []int{60, 2, 30, 10, 9, 1}
		wantIDs := []string{"p_60", "p_2", "p_30", "p_10", "p_9", "p_1"}
		parts := make([]score.Part, len(nums))
		for i, n := range nums {
			parts[i] = makeSingleNotePart(n, score.RoleSoprano, nil)
		}
		plan, err := playback.Compile(makeTimbreTestScore(parts, nil), 1)
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if len(plan.PartTimbres) != len(wantIDs) {
			t.Fatalf("got %d partTimbres, want %d", len(plan.PartTimbres), len(wantIDs))
		}
		for i, wantID := range wantIDs {
			if plan.PartTimbres[i].PartID != wantID {
				t.Fatalf("partTimbres[%d].PartID = %q, want %q", i, plan.PartTimbres[i].PartID, wantID)
			}
		}
	})

	t.Run("FIX-AC2-01 three-layer custom override precedence and explicit zero", func(t *testing.T) {
		custom := []score.CustomTimbrePreset{{
			ID:           "dry-flute",
			Name:         "Dry Flute",
			BasePresetID: "flute",
			Shape: &score.TimbreShape{
				BrightnessPct:     intPtr(40),
				VibratoDepthCents: intPtr(0),
				WarmthPct:         intPtr(80),
			},
		}}
		s := makeTimbreTestScore([]score.Part{
			makeSingleNotePart(1, score.RoleSoprano, &score.PartTimbre{
				PresetID: "custom:dry-flute",
			}),
			makeSingleNotePart(2, score.RoleSoprano, &score.PartTimbre{
				PresetID: "custom:dry-flute",
				Shape: &score.TimbreShape{
					BrightnessPct:     intPtr(0),
					VibratoDepthCents: intPtr(22),
				},
			}),
		}, custom)

		plan, err := playback.Compile(s, 1, playback.CompileOptions{Humanize: false})
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		p1 := plan.PartTimbres[0]
		if p1.PresetID != "custom:dry-flute" || p1.BasePresetID != "flute" ||
			p1.Instrument != playback.InstrumentWoodwind || p1.MIDIProgram != 74 ||
			p1.BrightnessPct != 40 || p1.VibratoDepthCents != 0 || p1.WarmthPct != 80 {
			t.Fatalf("unexpected P1 resolved timbre: %+v", p1)
		}
		p2 := plan.PartTimbres[1]
		if p2.PresetID != "custom:dry-flute" || p2.BasePresetID != "flute" ||
			p2.BrightnessPct != 0 || p2.VibratoDepthCents != 22 || p2.WarmthPct != 80 {
			t.Fatalf("unexpected P2 resolved timbre: %+v", p2)
		}

		// FIX-AC2-04: 5 consecutive runs are byte-identical under Humanize: false.
		first, err := playback.MarshalPlan(plan)
		if err != nil {
			t.Fatalf("MarshalPlan run 1: %v", err)
		}
		for run := 2; run <= 5; run++ {
			nextPlan, err := playback.Compile(s, 1, playback.CompileOptions{Humanize: false})
			if err != nil {
				t.Fatalf("Compile run %d: %v", run, err)
			}
			nextRaw, err := playback.MarshalPlan(nextPlan)
			if err != nil {
				t.Fatalf("MarshalPlan run %d: %v", run, err)
			}
			if !bytes.Equal(first, nextRaw) {
				t.Fatalf("run %d diverged from run 1", run)
			}
		}
	})

	t.Run("FIX-AC2-03 Plan.Validate duplicate guard, empty literal compat, and invalid compile refs", func(t *testing.T) {
		base := playback.Plan{
			ScoreRevision:     1,
			TempoBPM:          120,
			TotalDurationBeat: measure.MustFraction(1, 1),
		}
		if err := base.Validate(); err != nil {
			t.Fatalf("nil PartTimbres should pass Plan.Validate: %v", err)
		}
		base.PartTimbres = []playback.PartTimbrePlan{}
		if err := base.Validate(); err != nil {
			t.Fatalf("empty PartTimbres should pass Plan.Validate: %v", err)
		}

		dup := validPartTimbrePlan()
		base.PartTimbres = []playback.PartTimbrePlan{dup, dup}
		assertDomainErrorCode(t, base.Validate(), score.ErrInvalidScore)

		badEntry := validPartTimbrePlan()
		badEntry.AttackMs = 0
		base.PartTimbres = []playback.PartTimbrePlan{badEntry}
		assertDomainErrorCode(t, base.Validate(), score.ErrOutOfRange)

		for _, badPreset := range []score.TimbrePresetID{"custom:nonexistent", "not-a-preset"} {
			badScore := makeTimbreTestScore([]score.Part{
				makeSingleNotePart(1, score.RoleSoprano, &score.PartTimbre{PresetID: badPreset}),
			}, nil)
			_, err := playback.Compile(badScore, 1)
			assertDomainErrorCode(t, err, score.ErrInvalidScore)
		}
	})
}

func TestPartTimbreInstrumentRoutingAndPreservation(t *testing.T) {
	t.Run("FIX-AC3-01 all 14 built-in presets plus custom french-horn route TimedEvent.Instrument", func(t *testing.T) {
		presets := score.BuiltinTimbrePresets()
		if len(presets) != 14 {
			t.Fatalf("expected 14 built-in presets, got %d", len(presets))
		}
		for _, spec := range presets {
			t.Run(string(spec.ID), func(t *testing.T) {
				s := makeTimbreTestScore([]score.Part{
					makeSingleNotePart(1, score.RoleSoprano, &score.PartTimbre{PresetID: spec.ID}),
				}, nil)
				plan, err := playback.Compile(s, 1)
				if err != nil {
					t.Fatalf("Compile(%s) failed: %v", spec.ID, err)
				}
				want := playback.InstrumentKind(spec.InstrumentFamily)
				if plan.PartTimbres[0].Instrument != want {
					t.Fatalf("partTimbres[0].Instrument = %q, want %q", plan.PartTimbres[0].Instrument, want)
				}
				if len(plan.Events) == 0 {
					t.Fatalf("expected at least 1 timed event")
				}
				for i, ev := range plan.Events {
					if ev.Instrument != want {
						t.Fatalf("event[%d].Instrument = %q, want %q", i, ev.Instrument, want)
					}
				}
			})
		}

		t.Run("custom french-horn routes to brass", func(t *testing.T) {
			s := makeTimbreTestScore([]score.Part{
				makeSingleNotePart(1, score.RoleSoprano, &score.PartTimbre{PresetID: "custom:warm-horn"}),
			}, []score.CustomTimbrePreset{{
				ID:           "warm-horn",
				Name:         "Warm Horn",
				BasePresetID: "french-horn",
			}})
			plan, err := playback.Compile(s, 1)
			if err != nil {
				t.Fatalf("Compile failed: %v", err)
			}
			if plan.PartTimbres[0].Instrument != playback.InstrumentBrass || plan.Events[0].Instrument != playback.InstrumentBrass {
				t.Fatalf("expected brass routing, got plan=%q event=%q", plan.PartTimbres[0].Instrument, plan.Events[0].Instrument)
			}
		})
	})

	t.Run("FIX-AC3-02 Bb Clarinet transposition and written-key trill preserved under flute timbre", func(t *testing.T) {
		bbClarinet := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
		makeScore := func(timbre *score.PartTimbre) *score.Score {
			trillEv := note.NewNote("e_2", measure.MustFraction(1, 2), note.Pitch{Step: note.StepC, Octave: 5})
			trillEv.Ornaments = []note.OrnamentKind{note.OrnamentTrill}
			part := makeSingleNotePart(1, score.RoleClarinet, timbre,
				note.NewNote("e_1", measure.MustFraction(1, 4), note.Pitch{Step: note.StepC, Octave: 5}),
				trillEv,
				note.NewRest("e_3", measure.MustFraction(1, 4)),
			)
			part.Transpose = bbClarinet
			s := makeTimbreTestScore([]score.Part{part}, nil)
			s.MeasureMap[0].KeySignature = &note.KeySignature{Fifths: -3, Mode: "major"} // concert Eb major -> written F major
			return s
		}

		untimbred, err := playback.Compile(makeScore(nil), 1, playback.CompileOptions{Humanize: false})
		if err != nil {
			t.Fatalf("untimbred Compile failed: %v", err)
		}
		timbred, err := playback.Compile(makeScore(&score.PartTimbre{PresetID: "flute"}), 1, playback.CompileOptions{Humanize: false})
		if err != nil {
			t.Fatalf("timbred Compile failed: %v", err)
		}

		if len(timbred.Events) != len(untimbred.Events) || len(timbred.Events) < 3 {
			t.Fatalf("event count mismatch: timbred=%d untimbred=%d", len(timbred.Events), len(untimbred.Events))
		}
		if timbred.Events[0].MIDIPitch != 70 {
			t.Fatalf("written C5 sounding MIDI = %d, want 70 (Bb4)", timbred.Events[0].MIDIPitch)
		}
		for i := range timbred.Events {
			if timbred.Events[i].Instrument != playback.InstrumentWoodwind {
				t.Fatalf("event[%d].Instrument = %q, want woodwind", i, timbred.Events[i].Instrument)
			}
			if timbred.Events[i].MIDIPitch != untimbred.Events[i].MIDIPitch {
				t.Fatalf("event[%d] MIDI mismatch: timbred=%d untimbred=%d", i, timbred.Events[i].MIDIPitch, untimbred.Events[i].MIDIPitch)
			}
			if timbred.Events[i].StartBeat.Cmp(untimbred.Events[i].StartBeat) != 0 ||
				timbred.Events[i].DurationBeat.Cmp(untimbred.Events[i].DurationBeat) != 0 {
				t.Fatalf("event[%d] timing mismatch under timbre override", i)
			}
		}
	})

	t.Run("FIX-AC3-03 pipe-organ clamps extreme transposed notes to [21..108]", func(t *testing.T) {
		lowPart := makeSingleNotePart(1, score.RoleSoprano, &score.PartTimbre{PresetID: "pipe-organ"},
			note.NewNote("e_1", measure.MustFraction(1, 1), note.Pitch{Step: note.StepA, Octave: 0}), // written 21 - 12 -> clamped 21
		)
		lowPart.Transpose = &score.PartTransposition{OctaveChange: -1}
		highPart := makeSingleNotePart(2, score.RoleSoprano, &score.PartTimbre{PresetID: "pipe-organ"},
			note.NewNote("e_2", measure.MustFraction(1, 1), note.Pitch{Step: note.StepC, Octave: 8}), // written 108 + 12 -> clamped 108
		)
		highPart.Transpose = &score.PartTransposition{OctaveChange: 1}
		s := makeTimbreTestScore([]score.Part{lowPart, highPart}, nil)
		plan, err := playback.Compile(s, 1)
		if err != nil {
			t.Fatalf("Compile failed: %v", err)
		}
		if len(plan.Events) != 2 {
			t.Fatalf("got %d events, want 2", len(plan.Events))
		}
		if plan.Events[0].Instrument != playback.InstrumentOrgan || plan.Events[0].MIDIPitch != 21 {
			t.Fatalf("low note = {inst:%q midi:%d}, want {organ 21}", plan.Events[0].Instrument, plan.Events[0].MIDIPitch)
		}
		if plan.Events[1].Instrument != playback.InstrumentOrgan || plan.Events[1].MIDIPitch != 108 {
			t.Fatalf("high note = {inst:%q midi:%d}, want {organ 108}", plan.Events[1].Instrument, plan.Events[1].MIDIPitch)
		}
	})
}
