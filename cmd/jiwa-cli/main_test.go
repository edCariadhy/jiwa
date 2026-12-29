package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestCLISubcommands(t *testing.T) {
	t.Run("replay, validate, and compile-playback round-trip", func(t *testing.T) {
		script := `{
			"initialScore": null,
			"ops": [
				{ "op": "dispatch", "command": { "type": "SetTimeSignature", "beats": 3, "beatType": 4 } },
				{ "op": "dispatch", "command": { "type": "SetPickupDuration", "capacityOverride": { "num": 1, "den": 4 } } },
				{ "op": "dispatch", "command": { "type": "PutEvent", "measureId": "m_1", "voiceId": "v_7", "offset": { "num": 0, "den": 1 }, "kind": "note", "duration": { "num": 1, "den": 8 }, "pitchInput": { "step": "G" } } },
				{ "op": "undo" },
				{ "op": "redo" }
			]
		}`

		var replayOut, replayErr bytes.Buffer
		code := run([]string{"replay", "-"}, strings.NewReader(script), &replayOut, &replayErr)
		if code != 0 {
			t.Fatalf("replay exited %d: %s", code, replayErr.String())
		}

		var valOut, valErr bytes.Buffer
		code = run([]string{"validate", "-"}, bytes.NewReader(replayOut.Bytes()), &valOut, &valErr)
		if code != 0 {
			t.Fatalf("validate exited %d: %s", code, valErr.String())
		}

		var pbOut, pbErr bytes.Buffer
		code = run([]string{"compile-playback", "-"}, bytes.NewReader(replayOut.Bytes()), &pbOut, &pbErr)
		if code != 0 {
			t.Fatalf("compile-playback exited %d: %s", code, pbErr.String())
		}
		var plan playback.Plan
		if err := json.Unmarshal(pbOut.Bytes(), &plan); err != nil {
			t.Fatalf("unmarshal playback plan: %v", err)
		}
		if len(plan.PlayheadSpans) != 8 {
			t.Fatalf("expected 8 playhead spans (2 in pickup + 2*3 bars), got %d", len(plan.PlayheadSpans))
		}
		if len(plan.Events) != 1 || plan.Events[0].MIDIPitch != 67 {
			t.Fatalf("expected first note G4 (67), got %+v", plan.Events)
		}
	})

	t.Run("lint, import-xml, export-xml, encode-link, decode-link, and replay preset/dsl", func(t *testing.T) {
		initScript := `{"preset":"satb-choir","ops":[]}`
		var initOut, initErr bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(initScript), &initOut, &initErr); code != 0 {
			t.Fatalf("SATB init replay failed: %s", initErr.String())
		}
		satbScore, err := score.DecodeJSON(initOut.Bytes())
		if err != nil {
			t.Fatalf("DecodeJSON satbScore failed: %v", err)
		}
		stID := string(satbScore.Parts[0].Staves[0].StaffID)
		mID := string(satbScore.MeasureMap[0].MeasureID)
		vID := satbScore.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

		script := `{"preset":"satb-choir","ops":[{"op":"dsl","dsl":{"input":"@mf g4:2 a4:4 f4:4","mode":"note","staffId":"` + stID + `","measureId":"` + mID + `","voiceId":"` + vID + `","offset":{"num":0,"den":1}}}]}`
		var replayOut, replayErr bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(script), &replayOut, &replayErr); code != 0 {
			t.Fatalf("SATB replay failed: %s", replayErr.String())
		}

		var lintOut, lintErr bytes.Buffer
		if code := run([]string{"lint", "-"}, bytes.NewReader(replayOut.Bytes()), &lintOut, &lintErr); code != 0 {
			t.Fatalf("lint failed: %s", lintErr.String())
		}

		var xmlOut, xmlErr bytes.Buffer
		if code := run([]string{"export-xml", "-"}, bytes.NewReader(replayOut.Bytes()), &xmlOut, &xmlErr); code != 0 {
			t.Fatalf("export-xml failed: %s", xmlErr.String())
		}

		var impOut, impErr bytes.Buffer
		if code := run([]string{"import-xml", "-"}, bytes.NewReader(xmlOut.Bytes()), &impOut, &impErr); code != 0 {
			t.Fatalf("import-xml failed: %s", impErr.String())
		}
		if !strings.Contains(impOut.String(), `"ok":true`) {
			t.Fatalf("unexpected import-xml output: %s", impOut.String())
		}

		var encOut, encErr bytes.Buffer
		if code := run([]string{"encode-link", "--focus=alto", "--loop=1-2", "--rate=0.8", "-"}, bytes.NewReader(replayOut.Bytes()), &encOut, &encErr); code != 0 {
			t.Fatalf("encode-link failed: %s", encErr.String())
		}
		var encRes score.RehearsalLinkEncodeResult
		if err := json.Unmarshal(encOut.Bytes(), &encRes); err != nil || !encRes.Ok {
			t.Fatalf("unexpected encode-link result: %s (%v)", encOut.String(), err)
		}

		var decOut, decErr bytes.Buffer
		if code := run([]string{"decode-link", encRes.Hash}, nil, &decOut, &decErr); code != 0 {
			t.Fatalf("decode-link failed: %s", decErr.String())
		}
		if !strings.Contains(decOut.String(), `"focus":"alto"`) {
			t.Fatalf("unexpected decode-link output: %s", decOut.String())
		}

		var pbCleanOut, pbCleanErr bytes.Buffer
		if code := run([]string{"compile-playback", "--no-humanize", "-"}, bytes.NewReader(replayOut.Bytes()), &pbCleanOut, &pbCleanErr); code != 0 {
			t.Fatalf("compile-playback --no-humanize failed: %s", pbCleanErr.String())
		}
		if !strings.Contains(pbCleanOut.String(), `"timingOffsetUs":0`) {
			t.Fatalf("expected timingOffsetUs:0 with --no-humanize: %s", pbCleanOut.String())
		}
	})

	t.Run("validate rejects invalid score with exit 1 and DomainError JSON", func(t *testing.T) {
		var out, errBuf bytes.Buffer
		code := run([]string{"validate", "-"}, strings.NewReader("{bad json"), &out, &errBuf)
		if code != 1 {
			t.Fatalf("expected exit 1, got %d", code)
		}
		var domErr score.DomainError
		if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
			t.Fatalf("expected DomainError JSON on stderr, got %q (%v)", errBuf.String(), err)
		}
		if domErr.Code != score.ErrInvalidScore {
			t.Fatalf("expected ErrInvalidScore, got %s", domErr.Code)
		}
	})

	t.Run("replay rejects overflowing command cleanly", func(t *testing.T) {
		script := `{
			"initialScore": null,
			"ops": [
				{ "op": "dispatch", "command": { "type": "PutEvent", "measureId": "m_1", "voiceId": "v_7", "offset": { "num": 3, "den": 4 }, "kind": "note", "duration": { "num": 1, "den": 2 }, "pitch": { "step": "C", "alter": 0, "octave": 4 } } }
			]
		}`
		var out, errBuf bytes.Buffer
		code := run([]string{"replay", "-"}, strings.NewReader(script), &out, &errBuf)
		if code != 1 {
			t.Fatalf("expected exit 1, got %d", code)
		}
		var domErr score.DomainError
		if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
			t.Fatalf("expected DomainError JSON on stderr, got %q (%v)", errBuf.String(), err)
		}
		if domErr.Code != score.ErrBarOverflow {
			t.Fatalf("expected ErrBarOverflow, got %s", domErr.Code)
		}
	})
}

func TestCLITimbreSubcommands(t *testing.T) {
	initScript := `{"preset":"satb-choir","ops":[]}`
	var initOut, initErr bytes.Buffer
	if code := run([]string{"replay", "-"}, strings.NewReader(initScript), &initOut, &initErr); code != 0 {
		t.Fatalf("SATB init replay failed: %s", initErr.String())
	}
	satbScore, err := score.DecodeJSON(initOut.Bytes())
	if err != nil {
		t.Fatalf("DecodeJSON satbScore failed: %v", err)
	}
	pID := string(satbScore.Parts[0].PartID)

	t.Run("FIX-AC10-01 SetPartTimbre lifecycle on demo score", func(t *testing.T) {
		script := `{
			"preset": "satb-choir",
			"ops": [
				{ "op": "dispatch", "command": {
					"type": "SetPartTimbre",
					"partId": "` + pID + `",
					"timbre": {
						"presetId": "choir-ooh",
						"shape": {
							"brightnessPct": 0,
							"attackMs": 35,
							"releaseMs": 220,
							"vibratoDepthCents": 0,
							"vibratoRateTenthsHz": 0,
							"warmthPct": 0,
							"vowelMorphPct": 0
						}
					}
				}}
			]
		}`
		var out, errBuf bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(script), &out, &errBuf); code != 0 {
			t.Fatalf("replay exited %d: %s", code, errBuf.String())
		}
		compact := strings.ReplaceAll(out.String(), " ", "")
		for _, want := range []string{
			`"brightnessPct":0`,
			`"vibratoDepthCents":0`,
			`"vibratoRateTenthsHz":0`,
			`"warmthPct":0`,
			`"vowelMorphPct":0`,
		} {
			if !strings.Contains(compact, want) {
				t.Errorf("expected %s preserved in CLI JSON output", want)
			}
		}

		var valOut, valErr bytes.Buffer
		if code := run([]string{"validate", "-"}, bytes.NewReader(out.Bytes()), &valOut, &valErr); code != 0 {
			t.Fatalf("validate exited %d: %s", code, valErr.String())
		}
		var pbOut, pbErr bytes.Buffer
		if code := run([]string{"compile-playback", "--no-humanize", "-"}, bytes.NewReader(out.Bytes()), &pbOut, &pbErr); code != 0 {
			t.Fatalf("compile-playback exited %d: %s", code, pbErr.String())
		}

		undoScript := `{
			"preset": "satb-choir",
			"ops": [
				{ "op": "dispatch", "command": { "type": "SetPartTimbre", "partId": "` + pID + `", "timbre": { "presetId": "choir-ooh" } } },
				{ "op": "undo" }
			]
		}`
		var undoOut, undoErr bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(undoScript), &undoOut, &undoErr); code != 0 {
			t.Fatalf("undo replay exited %d: %s", code, undoErr.String())
		}
		if strings.Contains(undoOut.String(), `"timbre"`) {
			t.Fatalf("expected timbre cleared after undo: %s", undoOut.String())
		}

		redoScript := `{
			"preset": "satb-choir",
			"ops": [
				{ "op": "dispatch", "command": { "type": "SetPartTimbre", "partId": "` + pID + `", "timbre": { "presetId": "choir-ooh" } } },
				{ "op": "undo" },
				{ "op": "redo" }
			]
		}`
		var redoOut, redoErr bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(redoScript), &redoOut, &redoErr); code != 0 {
			t.Fatalf("redo replay exited %d: %s", code, redoErr.String())
		}
		if !strings.Contains(redoOut.String(), `"choir-ooh"`) {
			t.Fatalf("expected choir-ooh restored after redo: %s", redoOut.String())
		}
	})

	t.Run("FIX-AC10-02 SaveCustomTimbre, SetPartTimbre, DeleteCustomTimbre lifecycle", func(t *testing.T) {
		deleteScript := `{
			"preset": "satb-choir",
			"ops": [
				{ "op": "dispatch", "command": { "type": "SaveCustomTimbre", "preset": { "id": "velvet-choir", "name": "Velvet Choir", "basePresetId": "choir-aah", "shape": { "brightnessPct": 40, "warmthPct": 85 } } } },
				{ "op": "dispatch", "command": { "type": "SetPartTimbre", "partId": "` + pID + `", "timbre": { "presetId": "custom:velvet-choir", "shape": { "warmthPct": 90 } } } },
				{ "op": "dispatch", "command": { "type": "DeleteCustomTimbre", "id": "velvet-choir" } }
			]
		}`
		var delOut, delErr bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(deleteScript), &delOut, &delErr); code != 0 {
			t.Fatalf("delete replay exited %d: %s", code, delErr.String())
		}
		if strings.Contains(delOut.String(), `"customTimbres"`) {
			t.Fatalf("expected customTimbres omitted after delete: %s", delOut.String())
		}
		var valOut, valErr bytes.Buffer
		if code := run([]string{"validate", "-"}, bytes.NewReader(delOut.Bytes()), &valOut, &valErr); code != 0 {
			t.Fatalf("validate after delete exited %d: %s", code, valErr.String())
		}
		delScore, err := score.DecodeJSON(delOut.Bytes())
		if err != nil {
			t.Fatalf("DecodeJSON: %v", err)
		}
		if delScore.Parts[0].Timbre == nil || delScore.Parts[0].Timbre.PresetID != "choir-aah" ||
			delScore.Parts[0].Timbre.Shape == nil || *delScore.Parts[0].Timbre.Shape.WarmthPct != 90 ||
			*delScore.Parts[0].Timbre.Shape.BrightnessPct != 40 {
			t.Fatalf("unexpected detached timbre: %+v", delScore.Parts[0].Timbre)
		}

		undoScript := `{
			"preset": "satb-choir",
			"ops": [
				{ "op": "dispatch", "command": { "type": "SaveCustomTimbre", "preset": { "id": "velvet-choir", "name": "Velvet Choir", "basePresetId": "choir-aah" } } },
				{ "op": "dispatch", "command": { "type": "SetPartTimbre", "partId": "` + pID + `", "timbre": { "presetId": "custom:velvet-choir" } } },
				{ "op": "dispatch", "command": { "type": "DeleteCustomTimbre", "id": "velvet-choir" } },
				{ "op": "undo" }
			]
		}`
		var undoOut, undoErr bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(undoScript), &undoOut, &undoErr); code != 0 {
			t.Fatalf("undo replay exited %d: %s", code, undoErr.String())
		}
		if !strings.Contains(undoOut.String(), `"custom:velvet-choir"`) || !strings.Contains(undoOut.String(), `"customTimbres"`) {
			t.Fatalf("expected custom preset and ref restored on undo: %s", undoOut.String())
		}
	})

	t.Run("FIX-AC10-03 all 14 built-in presets and negative exit-1 checks", func(t *testing.T) {
		for _, spec := range score.BuiltinTimbrePresets() {
			script := `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + pID + `","timbre":{"presetId":"` + string(spec.ID) + `"}}}]}`
			var out, errBuf bytes.Buffer
			if code := run([]string{"replay", "-"}, strings.NewReader(script), &out, &errBuf); code != 0 {
				t.Fatalf("preset %s replay failed (%d): %s", spec.ID, code, errBuf.String())
			}
			var valOut, valErr bytes.Buffer
			if code := run([]string{"validate", "-"}, bytes.NewReader(out.Bytes()), &valOut, &valErr); code != 0 {
				t.Fatalf("preset %s validate failed (%d): %s", spec.ID, code, valErr.String())
			}
			var pbOut, pbErr bytes.Buffer
			if code := run([]string{"compile-playback", "--no-humanize", "-"}, bytes.NewReader(out.Bytes()), &pbOut, &pbErr); code != 0 {
				t.Fatalf("preset %s compile-playback failed (%d): %s", spec.ID, code, pbErr.String())
			}
		}

		badScripts := []struct {
			name   string
			script string
		}{
			{"unknown preset", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + pID + `","timbre":{"presetId":"laser-harp"}}}]}`},
			{"dangling custom ref", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + pID + `","timbre":{"presetId":"custom:missing"}}}]}`},
			{"invalid custom id", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SaveCustomTimbre","preset":{"id":"-Bad_ID","name":"Bad","basePresetId":"choir-aah"}}}]}`},
			{"blank name", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SaveCustomTimbre","preset":{"id":"ok","name":"   ","basePresetId":"choir-aah"}}}]}`},
			{"long name", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SaveCustomTimbre","preset":{"id":"ok","name":"` + strings.Repeat("a", 81) + `","basePresetId":"choir-aah"}}}]}`},
			{"custom base chain", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SaveCustomTimbre","preset":{"id":"ok","name":"Ok","basePresetId":"custom:parent"}}}]}`},
			{"attackMs 0", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + pID + `","timbre":{"presetId":"choir-aah","shape":{"attackMs":0}}}}]}`},
			{"brightnessPct 150", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + pID + `","timbre":{"presetId":"choir-aah","shape":{"brightnessPct":150}}}}]}`},
			{"releaseMs 5", `{"preset":"satb-choir","ops":[{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + pID + `","timbre":{"presetId":"choir-aah","shape":{"releaseMs":5}}}}]}`},
		}
		for _, tc := range badScripts {
			var out, errBuf bytes.Buffer
			if code := run([]string{"replay", "-"}, strings.NewReader(tc.script), &out, &errBuf); code != 1 {
				t.Errorf("%s: expected exit 1, got %d (stderr=%s)", tc.name, code, errBuf.String())
			}
		}

		// Duplicate custom preset IDs rejected by validate.
		dupScore := satbScore.Clone()
		dupScore.CustomTimbres = []score.CustomTimbrePreset{
			{ID: "dup", Name: "One", BasePresetID: "choir-aah"},
			{ID: "dup", Name: "Two", BasePresetID: "choir-ooh"},
		}
		dupJSON, _ := json.Marshal(dupScore)
		var valOut, valErr bytes.Buffer
		if code := run([]string{"validate", "-"}, bytes.NewReader(dupJSON), &valOut, &valErr); code != 1 {
			t.Fatalf("duplicate custom IDs: expected exit 1, got %d", code)
		}
	})
}

func makeCLITestScore(t *testing.T, preset score.EnsemblePreset, midiPitch int, durNum, durDen int64) []byte {
	t.Helper()
	var initOut, initErr bytes.Buffer
	script := `{"preset":"` + string(preset) + `","ops":[]}`
	if code := run([]string{"replay", "-"}, strings.NewReader(script), &initOut, &initErr); code != 0 {
		t.Fatalf("replay preset %s failed: %s", preset, initErr.String())
	}
	s, err := score.DecodeJSON(initOut.Bytes())
	if err != nil {
		t.Fatalf("DecodeJSON preset %s: %v", preset, err)
	}
	mID := string(s.MeasureMap[0].MeasureID)
	vID := s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
	step, alter, octave := midiToStepAlterOctave(midiPitch)
	putScript := `{
		"preset": "` + string(preset) + `",
		"ops": [{
			"op": "dispatch",
			"command": {
				"type": "PutEvent",
				"measureId": "` + mID + `",
				"voiceId": "` + vID + `",
				"offset": {"num": 0, "den": 1},
				"kind": "note",
				"duration": {"num": ` + jsonNumber(durNum) + `, "den": ` + jsonNumber(durDen) + `},
				"pitch": {"step": "` + step + `", "alter": ` + jsonNumber(alter) + `, "octave": ` + jsonNumber(int64(octave)) + `}
			}
		}]
	}`
	var out, errBuf bytes.Buffer
	if code := run([]string{"replay", "-"}, strings.NewReader(putScript), &out, &errBuf); code != 0 {
		t.Fatalf("replay PutEvent failed: %s", errBuf.String())
	}
	return out.Bytes()
}

func jsonNumber(v int64) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func midiToStepAlterOctave(midi int) (string, int64, int) {
	names := []struct {
		step  string
		alter int64
	}{
		{"C", 0}, {"C", 1}, {"D", 0}, {"D", 1}, {"E", 0}, {"F", 0},
		{"F", 1}, {"G", 0}, {"G", 1}, {"A", 0}, {"A", 1}, {"B", 0},
	}
	pc := ((midi % 12) + 12) % 12
	oct := (midi / 12) - 1
	return names[pc].step, names[pc].alter, oct
}

func TestCLILintRulePacks(t *testing.T) {
	tmpDir := t.TempDir()

	// SATB score with Soprano Bb4 (MIDI 70) quarter note: valid in choral, violates tight soprano pack (max 67).
	satbBb4 := makeCLITestScore(t, score.PresetSATBChoir, 70, 1, 4)
	satbBb4Path := filepath.Join(tmpDir, "satb-bb4.json")
	if err := os.WriteFile(satbBb4Path, satbBb4, 0o600); err != nil {
		t.Fatalf("write satbBb4: %v", err)
	}

	// SATB score with Soprano C6 (MIDI 84) quarter note: violates default choral pack.
	satbC6 := makeCLITestScore(t, score.PresetSATBChoir, 84, 1, 4)
	satbC6Path := filepath.Join(tmpDir, "satb-c6.json")
	if err := os.WriteFile(satbC6Path, satbC6, 0o600); err != nil {
		t.Fatalf("write satbC6: %v", err)
	}

	// SATB score with Soprano G5 (MIDI 79) whole note (4/4 >= 3/4): triggers TESSITURA_STRAIN with literal ">=".
	satbStrain := makeCLITestScore(t, score.PresetSATBChoir, 79, 1, 1)
	satbStrainPath := filepath.Join(tmpDir, "satb-strain.json")
	if err := os.WriteFile(satbStrainPath, satbStrain, 0o600); err != nil {
		t.Fatalf("write satbStrain: %v", err)
	}

	// String quartet score with Violin I low note (MIDI 50, below violin min 55).
	stringsLow := makeCLITestScore(t, score.PresetStringQuartet, 50, 1, 4)
	stringsLowPath := filepath.Join(tmpDir, "strings-low.json")
	if err := os.WriteFile(stringsLowPath, stringsLow, 0o600); err != nil {
		t.Fatalf("write stringsLow: %v", err)
	}

	tightSopranoJSON := `{"id":"custom-tight-soprano","name":"Tight Soprano","ranges":{"soprano":{"minMidi":60,"maxMidi":67}},"voiceLeading":{"parallelFifths":false,"parallelOctaves":false,"voiceCrossing":false}}`
	tightSopranoPath := filepath.Join(tmpDir, "tight.json")
	if err := os.WriteFile(tightSopranoPath, []byte(tightSopranoJSON), 0o600); err != nil {
		t.Fatalf("write tight.json: %v", err)
	}

	badRulesPath := filepath.Join(tmpDir, "bad-rules.json")
	if err := os.WriteFile(badRulesPath, []byte(`{"id":"","name":"Bad"}`), 0o600); err != nil {
		t.Fatalf("write bad-rules.json: %v", err)
	}

	t.Run("F-AC4-DEFAULT defaults to choral and emits [] on clean demo", func(t *testing.T) {
		var out, errBuf bytes.Buffer
		if code := run([]string{"lint", satbC6Path}, nil, &out, &errBuf); code != 0 {
			t.Fatalf("exit %d: %s", code, errBuf.String())
		}
		var diags []lint.Diagnostic
		if err := json.Unmarshal(out.Bytes(), &diags); err != nil {
			t.Fatalf("unmarshal: %v (%s)", err, out.String())
		}
		if len(diags) == 0 || diags[0].RulePackID != lint.PackIDChoral {
			t.Fatalf("expected choral diagnostic, got %+v", diags)
		}

		demoPath := filepath.Join("..", "..", "web", "src", "editor", "adapters", "demoAbideWithMe.json")
		var dOut, dErr bytes.Buffer
		if code := run([]string{"lint", demoPath}, nil, &dOut, &dErr); code != 0 {
			t.Fatalf("demo lint exit %d: %s", code, dErr.String())
		}
		if dOut.String() != "[]\n" {
			t.Fatalf("expected clean demo stdout %q, got %q", "[]\n", dOut.String())
		}
	})

	t.Run("F-AC4-FLAGS supports before/after positional, = form, --, and stdin", func(t *testing.T) {
		// --pack none outputs "[]\n" (never null).
		var noneOut, noneErr bytes.Buffer
		if code := run([]string{"lint", "--pack", "none", satbC6Path}, nil, &noneOut, &noneErr); code != 0 {
			t.Fatalf("none exit %d: %s", code, noneErr.String())
		}
		if noneOut.String() != "[]\n" {
			t.Fatalf("expected []\\n for --pack none, got %q", noneOut.String())
		}

		// Post-positional --pack=strings (kills M-AC4-1 flag.FlagSet mutant).
		var strOut, strErr bytes.Buffer
		if code := run([]string{"lint", stringsLowPath, "--pack=strings"}, nil, &strOut, &strErr); code != 0 {
			t.Fatalf("post-positional --pack=strings exit %d: %s", code, strErr.String())
		}
		var strDiags []lint.Diagnostic
		if err := json.Unmarshal(strOut.Bytes(), &strDiags); err != nil {
			t.Fatalf("unmarshal strings diags: %v", err)
		}
		if len(strDiags) == 0 || strDiags[0].RulePackID != lint.PackIDStrings {
			t.Fatalf("expected strings diagnostic, got %+v", strDiags)
		}

		// --pack keyboard with stdin "-".
		kbScore := makeCLITestScore(t, score.PresetSATBPiano, 60, 1, 4)
		var kbOut, kbErr bytes.Buffer
		if code := run([]string{"lint", "--pack", "keyboard", "-"}, bytes.NewReader(kbScore), &kbOut, &kbErr); code != 0 {
			t.Fatalf("keyboard stdin exit %d: %s", code, kbErr.String())
		}
		if kbOut.String() != "[]\n" {
			t.Fatalf("expected []\\n for clean piano score, got %q", kbOut.String())
		}

		// --rules <path> <score.json>
		var r1Out, r1Err bytes.Buffer
		if code := run([]string{"lint", "--rules", tightSopranoPath, satbBb4Path}, nil, &r1Out, &r1Err); code != 0 {
			t.Fatalf("--rules exit %d: %s", code, r1Err.String())
		}
		if !strings.Contains(r1Out.String(), `"rulePackId":"custom-tight-soprano"`) {
			t.Fatalf("expected custom-tight-soprano diagnostic, got %s", r1Out.String())
		}

		// --rules=<path> -
		var r2Out, r2Err bytes.Buffer
		if code := run([]string{"lint", "--rules=" + tightSopranoPath, "-"}, bytes.NewReader(satbBb4), &r2Out, &r2Err); code != 0 {
			t.Fatalf("--rules= stdin exit %d: %s", code, r2Err.String())
		}
		if r2Out.String() != r1Out.String() {
			t.Fatalf("expected identical output for --rules and --rules= forms:\n%s\nvs\n%s", r1Out.String(), r2Out.String())
		}

		// -- terminator
		var dashOut, dashErr bytes.Buffer
		if code := run([]string{"lint", "--", satbC6Path}, nil, &dashOut, &dashErr); code != 0 {
			t.Fatalf("-- terminator exit %d: %s", code, dashErr.String())
		}
		if !strings.Contains(dashOut.String(), `"rulePackId":"choral"`) {
			t.Fatalf("expected choral diagnostic after --, got %s", dashOut.String())
		}

		// --rules - <score.json> (rules from stdin, score from file)
		var rsOut, rsErr bytes.Buffer
		if code := run([]string{"lint", "--rules", "-", satbBb4Path}, strings.NewReader(tightSopranoJSON), &rsOut, &rsErr); code != 0 {
			t.Fatalf("--rules - exit %d: %s", code, rsErr.String())
		}
		if !strings.Contains(rsOut.String(), `"rulePackId":"custom-tight-soprano"`) {
			t.Fatalf("expected custom-tight-soprano diagnostic from stdin rules, got %s", rsOut.String())
		}
	})

	t.Run("F-AC4-ESC preserves literal >= without HTML escaping", func(t *testing.T) {
		var out, errBuf bytes.Buffer
		if code := run([]string{"lint", satbStrainPath}, nil, &out, &errBuf); code != 0 {
			t.Fatalf("exit %d: %s", code, errBuf.String())
		}
		raw := out.String()
		if !strings.Contains(raw, string(lint.CodeTessituraStrain)) {
			t.Fatalf("expected TESSITURA_STRAIN in %s", raw)
		}
		if !strings.Contains(raw, ">=") {
			t.Fatalf("expected literal >= in %s", raw)
		}
		if strings.Contains(raw, `\u003e=`) {
			t.Fatalf("unexpected HTML-escaped \\u003e= in %s", raw)
		}
	})

	t.Run("F-AC4-ERR fail-closed error matrix", func(t *testing.T) {
		cases := []struct {
			name string
			args []string
			want score.DomainErrorCode
		}{
			{"F-AC4-ERR-MUTEX", []string{"lint", "--pack", "choral", "--rules", tightSopranoPath, satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-DUP-PACK", []string{"lint", "--pack", "choral", "--pack", "strings", satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-DUP-RULES", []string{"lint", "--rules", tightSopranoPath, "--rules", tightSopranoPath, satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-UNKNOWN-FLAG", []string{"lint", "--bogus", satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-SHORT-FLAG", []string{"lint", "-x", satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-MISSING-PACK-VAL", []string{"lint", satbBb4Path, "--pack"}, score.ErrInvalidTarget},
			{"F-AC4-ERR-MISSING-RULES-VAL", []string{"lint", satbBb4Path, "--rules"}, score.ErrInvalidTarget},
			{"F-AC4-ERR-EMPTY-PACK-EQ", []string{"lint", "--pack=", satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-EMPTY-RULES-EQ", []string{"lint", "--rules=", satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-UNKNOWN-PACK", []string{"lint", "--pack", "jazz", satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-EXTRA-POS", []string{"lint", satbBb4Path, satbC6Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-MISSING-TARGET", []string{"lint", "--pack", "none"}, score.ErrInvalidTarget},
			{"F-AC4-ERR-DOUBLE-STDIN", []string{"lint", "--rules", "-", "-"}, score.ErrInvalidTarget},
			{"F-AC4-ERR-BAD-RULES-FILE", []string{"lint", "--rules", badRulesPath, satbBb4Path}, score.ErrInvalidTarget},
			{"F-AC4-ERR-MISSING-RULES-FILE", []string{"lint", "--rules", filepath.Join(tmpDir, "missing.json"), satbBb4Path}, score.ErrInvalidScore},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				var out, errBuf bytes.Buffer
				code := run(tc.args, nil, &out, &errBuf)
				if code != 1 {
					t.Fatalf("%s: expected exit 1, got %d (stdout=%q stderr=%q)", tc.name, code, out.String(), errBuf.String())
				}
				if out.Len() != 0 {
					t.Fatalf("%s: expected empty stdout, got %q", tc.name, out.String())
				}
				var domErr score.DomainError
				if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
					t.Fatalf("%s: expected DomainError JSON on stderr, got %q (%v)", tc.name, errBuf.String(), err)
				}
				if domErr.Code != tc.want {
					t.Fatalf("%s: code=%q, want %q (stderr=%q)", tc.name, domErr.Code, tc.want, errBuf.String())
				}
			})
		}
	})
}
