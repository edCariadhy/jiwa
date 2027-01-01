package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/mcp"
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

type stubMCPStdioServer struct {
	gotOpts mcp.StdioOptions
	err     error
	called  bool
}

func (s *stubMCPStdioServer) Serve(_ io.Reader, _ io.Writer, opts mcp.StdioOptions) error {
	s.called = true
	s.gotOpts = opts
	return s.err
}

type failingWriter struct {
	err error
}

func (w failingWriter) Write(_ []byte) (int, error) {
	return 0, w.err
}

func assertDomainErrStderr(t *testing.T, label string, stderr []byte, wantCode score.DomainErrorCode) score.DomainError {
	t.Helper()
	var domErr score.DomainError
	if err := json.Unmarshal(stderr, &domErr); err != nil {
		t.Fatalf("%s: expected DomainError JSON on stderr, got %q (%v)", label, string(stderr), err)
	}
	if domErr.Code != wantCode {
		t.Fatalf("%s: code=%q, want %q (stderr=%q)", label, domErr.Code, wantCode, string(stderr))
	}
	return domErr
}

func TestCLIMCPArityAndRegression(t *testing.T) {
	t.Run("AC6-01 empty stdin exits 0 with silent streams", func(t *testing.T) {
		var out, errBuf bytes.Buffer
		code := run([]string{"mcp"}, strings.NewReader(""), &out, &errBuf)
		if code != 0 {
			t.Fatalf("expected exit 0, got %d (stderr=%q)", code, errBuf.String())
		}
		if out.Len() != 0 || errBuf.Len() != 0 {
			t.Fatalf("expected empty stdout/stderr, got stdout=%q stderr=%q", out.String(), errBuf.String())
		}
	})

	t.Run("AC6-02..05 fail-closed extra arguments", func(t *testing.T) {
		cases := []struct {
			name string
			args []string
		}{
			{"AC6-02 extra", []string{"mcp", "extra"}},
			{"AC6-03 dash", []string{"mcp", "-"}},
			{"AC6-04 double-dash", []string{"mcp", "--"}},
			{"AC6-05 flag", []string{"mcp", "--port"}},
			{"AC6-05b empty-arg", []string{"mcp", ""}},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				var out, errBuf bytes.Buffer
				code := run(tc.args, nil, &out, &errBuf)
				if code != 1 {
					t.Fatalf("%s: expected exit 1, got %d", tc.name, code)
				}
				if out.Len() != 0 {
					t.Fatalf("%s: expected empty stdout, got %q", tc.name, out.String())
				}
				assertDomainErrStderr(t, tc.name, errBuf.Bytes(), score.ErrInvalidTarget)
			})
		}
	})

	t.Run("AC6-06 no args prints usage including mcp", func(t *testing.T) {
		var out, errBuf bytes.Buffer
		code := run([]string{}, nil, &out, &errBuf)
		if code != 1 {
			t.Fatalf("expected exit 1, got %d", code)
		}
		if out.Len() != 0 {
			t.Fatalf("expected empty stdout, got %q", out.String())
		}
		domErr := assertDomainErrStderr(t, "no-args", errBuf.Bytes(), score.ErrInvalidTarget)
		if !strings.Contains(domErr.Message, "mcp") {
			t.Fatalf("expected usage message to mention mcp, got %q", domErr.Message)
		}
	})

	t.Run("AC6-07 legacy subcommands preserve missing-target error", func(t *testing.T) {
		legacy := []string{
			"validate",
			"replay",
			"compile-playback",
			"lint",
			"import-xml",
			"export-xml",
			"encode-link",
			"decode-link",
		}
		for _, subcmd := range legacy {
			t.Run(subcmd, func(t *testing.T) {
				var out, errBuf bytes.Buffer
				code := run([]string{subcmd}, nil, &out, &errBuf)
				if code != 1 {
					t.Fatalf("%s: expected exit 1, got %d", subcmd, code)
				}
				if out.Len() != 0 {
					t.Fatalf("%s: expected empty stdout, got %q", subcmd, out.String())
				}
				assertDomainErrStderr(t, subcmd, errBuf.Bytes(), score.ErrInvalidTarget)
			})
		}
	})

	t.Run("MCPCommandRunner unit tests with stub server", func(t *testing.T) {
		t.Run("forwards MaxMCPMessageBytes", func(t *testing.T) {
			stub := &stubMCPStdioServer{}
			var out, errBuf bytes.Buffer
			code := NewMCPCommandRunner(stub).Run(nil, nil, &out, &errBuf)
			if code != 0 || !stub.called {
				t.Fatalf("expected exit 0 and called=true, got code=%d called=%v stderr=%q", code, stub.called, errBuf.String())
			}
			if stub.gotOpts.MaxMessageBytes != mcp.MaxMCPMessageBytes {
				t.Fatalf("got MaxMessageBytes=%d, want %d", stub.gotOpts.MaxMessageBytes, mcp.MaxMCPMessageBytes)
			}
		})

		t.Run("maps Serve error to exit 1 and stderr JSON", func(t *testing.T) {
			stub := &stubMCPStdioServer{err: io.ErrClosedPipe}
			var out, errBuf bytes.Buffer
			code := NewMCPCommandRunner(stub).Run(nil, strings.NewReader(""), &out, &errBuf)
			if code != 1 {
				t.Fatalf("expected exit 1, got %d", code)
			}
			if out.Len() != 0 {
				t.Fatalf("expected empty stdout, got %q", out.String())
			}
			var domErr score.DomainError
			if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
				t.Fatalf("expected compact DomainError JSON, got %q (%v)", errBuf.String(), err)
			}
			if !strings.Contains(domErr.Message, io.ErrClosedPipe.Error()) {
				t.Fatalf("expected error message to mention closed pipe, got %q", domErr.Message)
			}
		})

		t.Run("guards nil server defensively", func(t *testing.T) {
			var out, errBuf bytes.Buffer
			code := NewMCPCommandRunner(nil).Run(nil, nil, &out, &errBuf)
			if code != 1 {
				t.Fatalf("expected exit 1, got %d", code)
			}
			if out.Len() != 0 {
				t.Fatalf("expected empty stdout, got %q", out.String())
			}
			assertDomainErrStderr(t, "nil-server", errBuf.Bytes(), score.ErrInvalidTarget)
		})

		t.Run("rejects invalid MCPCLIOptions maxMessageBytes", func(t *testing.T) {
			if err := (MCPCLIOptions{maxMessageBytes: 0}).Validate(); err == nil {
				t.Fatalf("expected error for non-positive maxMessageBytes")
			}
		})

		t.Run("tolerates nil streams without panic", func(t *testing.T) {
			if code := NewMCPCommandRunner(nil).Run([]string{"extra"}, nil, nil, nil); code != 1 {
				t.Fatalf("expected exit 1, got %d", code)
			}
		})
	})
}

func TestStdioFraming(t *testing.T) {
	t.Run("AC7-01 imports >64KiB Corelli MusicXML without truncation or HTML escaping", func(t *testing.T) {
		xmlPath := filepath.Join("..", "..", "testdata", "corpus", "chamber", "corelli-op3no1-grave.xml")
		xmlBytes, err := os.ReadFile(xmlPath)
		if err != nil {
			t.Fatalf("read Corelli fixture: %v", err)
		}
		req := map[string]any{
			"jsonrpc": "2.0",
			"id":      1,
			"method":  "tools/call",
			"params": map[string]any{
				"name":      "import_musicxml",
				"arguments": map[string]any{"xml": string(xmlBytes)},
			},
		}
		reqLine, err := json.Marshal(req)
		if err != nil {
			t.Fatalf("marshal request: %v", err)
		}
		if len(reqLine) <= 65536 {
			t.Fatalf("expected request line > 65536 bytes, got %d", len(reqLine))
		}

		var out, errBuf bytes.Buffer
		code := run([]string{"mcp"}, bytes.NewReader(append(reqLine, '\n')), &out, &errBuf)
		if code != 0 {
			t.Fatalf("expected exit 0, got %d (stderr=%q)", code, errBuf.String())
		}
		if errBuf.Len() != 0 {
			t.Fatalf("expected empty stderr, got %q", errBuf.String())
		}
		rawOut := out.String()
		for _, esc := range []string{`\u0026`, `\u003c`, `\u003e`} {
			if strings.Contains(rawOut, esc) {
				t.Fatalf("unexpected HTML escape %q in stdout", esc)
			}
		}
		lines := strings.Split(strings.TrimSuffix(rawOut, "\n"), "\n")
		if len(lines) != 1 {
			t.Fatalf("expected 1 response line, got %d", len(lines))
		}
		var resp struct {
			ID     int `json:"id"`
			Result struct {
				IsError bool `json:"isError"`
			} `json:"result"`
			Error *mcp.RPCError `json:"error"`
		}
		if err := json.Unmarshal([]byte(lines[0]), &resp); err != nil {
			t.Fatalf("unmarshal response: %v", err)
		}
		if resp.Error != nil || resp.ID != 1 || resp.Result.IsError {
			t.Fatalf("unexpected import_musicxml response: %+v", resp)
		}
	})

	t.Run("AC7-02 CRLF framing", func(t *testing.T) {
		input := "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}\r\n" +
			"{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2024-11-05\"}}\r\n"
		var out, errBuf bytes.Buffer
		code := run([]string{"mcp"}, strings.NewReader(input), &out, &errBuf)
		if code != 0 || errBuf.Len() != 0 {
			t.Fatalf("exit=%d stderr=%q", code, errBuf.String())
		}
		lines := strings.Split(strings.TrimSpace(out.String()), "\n")
		if len(lines) != 2 {
			t.Fatalf("expected 2 response lines, got %d: %q", len(lines), out.String())
		}
	})

	t.Run("AC7-03 blank and whitespace lines are ignored", func(t *testing.T) {
		input := "\n   \t\r\n{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}\n   \r\n{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"ping\"}\n\n"
		var out, errBuf bytes.Buffer
		code := run([]string{"mcp"}, strings.NewReader(input), &out, &errBuf)
		if code != 0 || errBuf.Len() != 0 {
			t.Fatalf("exit=%d stderr=%q", code, errBuf.String())
		}
		lines := strings.Split(strings.TrimSpace(out.String()), "\n")
		if len(lines) != 2 {
			t.Fatalf("expected 2 response lines, got %d: %q", len(lines), out.String())
		}
	})

	t.Run("AC7-04 trailing frame without newline before EOF", func(t *testing.T) {
		input := `{"jsonrpc":"2.0","id":7,"method":"ping"}`
		var out, errBuf bytes.Buffer
		code := run([]string{"mcp"}, strings.NewReader(input), &out, &errBuf)
		if code != 0 || errBuf.Len() != 0 {
			t.Fatalf("exit=%d stderr=%q", code, errBuf.String())
		}
		var resp map[string]any
		if err := json.Unmarshal(bytes.TrimSpace(out.Bytes()), &resp); err != nil {
			t.Fatalf("unmarshal response: %v (%q)", err, out.String())
		}
		if resp["id"] != float64(7) {
			t.Fatalf("expected id=7, got %v", resp["id"])
		}
	})

	t.Run("AC7-05 interactive pipe flushes ping and silences notification", func(t *testing.T) {
		prIn, pwIn := io.Pipe()
		prOut, pwOut := io.Pipe()
		var errBuf bytes.Buffer
		done := make(chan int, 1)
		go func() {
			done <- run([]string{"mcp"}, prIn, pwOut, &errBuf)
		}()

		if _, err := io.WriteString(pwIn, "{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n"); err != nil {
			t.Fatalf("write notification: %v", err)
		}
		if _, err := io.WriteString(pwIn, "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}\n"); err != nil {
			t.Fatalf("write ping: %v", err)
		}

		lineCh := make(chan string, 1)
		readErrCh := make(chan error, 1)
		go func() {
			line, err := bufio.NewReader(prOut).ReadString('\n')
			if err != nil {
				readErrCh <- err
				return
			}
			lineCh <- line
		}()

		select {
		case line := <-lineCh:
			var resp struct {
				ID     int             `json:"id"`
				Result json.RawMessage `json:"result"`
			}
			if err := json.Unmarshal([]byte(line), &resp); err != nil {
				t.Fatalf("unmarshal ping response: %v (%q)", err, line)
			}
			if resp.ID != 1 || string(resp.Result) != "{}" {
				t.Fatalf("unexpected interactive response: %s", line)
			}
		case err := <-readErrCh:
			t.Fatalf("read pipe response: %v", err)
		case <-time.After(5 * time.Second):
			t.Fatalf("timed out waiting for flushed ping response on io.Pipe")
		}

		_ = pwIn.Close()
		select {
		case code := <-done:
			if code != 0 {
				t.Fatalf("expected exit 0, got %d (stderr=%q)", code, errBuf.String())
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("timed out waiting for run() to exit after EOF")
		}
		_ = prOut.Close()
		_ = pwOut.Close()
	})

	t.Run("AC7-06 oversized line O(1) drain recovery", func(t *testing.T) {
		oversized := strings.Repeat("x", 2048) + "\n"
		input := oversized + "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"ping\"}\n"
		srv := stdioMCPServer{handler: mcp.NewRouter()}
		var out bytes.Buffer
		err := srv.Serve(strings.NewReader(input), &out, mcp.StdioOptions{MaxMessageBytes: 1024})
		if err != nil {
			t.Fatalf("Serve failed: %v", err)
		}
		lines := strings.Split(strings.TrimSpace(out.String()), "\n")
		if len(lines) != 2 {
			t.Fatalf("expected 2 response lines, got %d: %q", len(lines), out.String())
		}
		var first struct {
			ID    any           `json:"id"`
			Error *mcp.RPCError `json:"error"`
		}
		if err := json.Unmarshal([]byte(lines[0]), &first); err != nil {
			t.Fatalf("unmarshal first response: %v", err)
		}
		if first.ID != nil || first.Error == nil || first.Error.Code != mcp.CodeInvalidRequest {
			t.Fatalf("expected -32600 with id=null, got %s", lines[0])
		}
		var second struct {
			ID     int             `json:"id"`
			Result json.RawMessage `json:"result"`
		}
		if err := json.Unmarshal([]byte(lines[1]), &second); err != nil {
			t.Fatalf("unmarshal second response: %v", err)
		}
		if second.ID != 2 || string(second.Result) != "{}" {
			t.Fatalf("expected ping recovery response, got %s", lines[1])
		}
	})

	t.Run("AC7-07 fatal stdout write error exits 1", func(t *testing.T) {
		var errBuf bytes.Buffer
		code := run([]string{"mcp"}, strings.NewReader("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}\n"), failingWriter{err: io.ErrClosedPipe}, &errBuf)
		if code != 1 {
			t.Fatalf("expected exit 1, got %d", code)
		}
		var domErr score.DomainError
		if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
			t.Fatalf("expected compact DomainError JSON on stderr, got %q (%v)", errBuf.String(), err)
		}
		if !strings.Contains(domErr.Message, io.ErrClosedPipe.Error()) {
			t.Fatalf("expected closed pipe error on stderr, got %q", domErr.Message)
		}
	})

	t.Run("Oracle Check 3 parity with demoAbideWithMe.json", func(t *testing.T) {
		demoPath := filepath.Join("..", "..", "web", "src", "editor", "adapters", "demoAbideWithMe.json")
		demoRaw, err := os.ReadFile(demoPath)
		if err != nil {
			t.Fatalf("read demoAbideWithMe.json: %v", err)
		}
		reqs := []any{
			map[string]any{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": map[string]any{"protocolVersion": "2024-11-05"}},
			map[string]any{"jsonrpc": "2.0", "method": "notifications/initialized"},
			map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": map[string]any{}},
			map[string]any{"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": map[string]any{"name": "lint_score", "arguments": map[string]any{"score": json.RawMessage(demoRaw), "pack": "choral"}}},
		}
		var sb strings.Builder
		for _, r := range reqs {
			b, err := json.Marshal(r)
			if err != nil {
				t.Fatalf("marshal request: %v", err)
			}
			sb.Write(b)
			sb.WriteByte('\n')
		}

		var out, errBuf bytes.Buffer
		code := run([]string{"mcp"}, strings.NewReader(sb.String()), &out, &errBuf)
		if code != 0 || errBuf.Len() != 0 {
			t.Fatalf("exit=%d stderr=%q", code, errBuf.String())
		}
		rawOut := out.String()
		for _, esc := range []string{`\u0026`, `\u003c`, `\u003e`} {
			if strings.Contains(rawOut, esc) {
				t.Fatalf("unexpected HTML escape %q in stdout", esc)
			}
		}
		lines := strings.Split(strings.TrimSuffix(rawOut, "\n"), "\n")
		if len(lines) != 3 {
			t.Fatalf("expected 3 response lines, got %d", len(lines))
		}

		var listResp struct {
			ID     int `json:"id"`
			Result struct {
				Tools []struct {
					Name string `json:"name"`
				} `json:"tools"`
			} `json:"result"`
		}
		if err := json.Unmarshal([]byte(lines[1]), &listResp); err != nil {
			t.Fatalf("unmarshal tools/list: %v", err)
		}
		wantOrder := []string{
			"validate_score",
			"lint_score",
			"dispatch_commands",
			"compile_playback",
			"encode_rehearsal_link",
			"import_musicxml",
			"export_musicxml",
		}
		if len(listResp.Result.Tools) != len(wantOrder) {
			t.Fatalf("got %d tools, want %d", len(listResp.Result.Tools), len(wantOrder))
		}
		for i, want := range wantOrder {
			if listResp.Result.Tools[i].Name != want {
				t.Fatalf("tool[%d]=%q, want %q", i, listResp.Result.Tools[i].Name, want)
			}
		}

		var lintResp struct {
			ID     int `json:"id"`
			Result struct {
				IsError bool `json:"isError"`
				Content []struct {
					Text string `json:"text"`
				} `json:"content"`
			} `json:"result"`
		}
		if err := json.Unmarshal([]byte(lines[2]), &lintResp); err != nil {
			t.Fatalf("unmarshal lint_score response: %v", err)
		}
		if lintResp.ID != 3 || lintResp.Result.IsError || len(lintResp.Result.Content) == 0 {
			t.Fatalf("unexpected lint_score response: %s", lines[2])
		}
		var payload struct {
			DiagnosticCount int `json:"diagnosticCount"`
		}
		if err := json.Unmarshal([]byte(lintResp.Result.Content[0].Text), &payload); err != nil {
			t.Fatalf("unmarshal lint_score payload: %v", err)
		}
		if payload.DiagnosticCount != 0 {
			t.Fatalf("expected diagnosticCount=0 for demoAbideWithMe.json, got %d", payload.DiagnosticCount)
		}
	})
}

func TestCLIDynamicsDirectionsAndDirectorNotes(t *testing.T) {
	initScript := `{"preset":"satb-choir","ops":[]}`
	var initOut, initErr bytes.Buffer
	if code := run([]string{"replay", "-"}, strings.NewReader(initScript), &initOut, &initErr); code != 0 {
		t.Fatalf("SATB init replay failed: %s", initErr.String())
	}
	base, err := score.DecodeJSON(initOut.Bytes())
	if err != nil {
		t.Fatalf("DecodeJSON failed: %v", err)
	}
	p1 := string(base.Parts[0].PartID)
	st1 := string(base.Parts[0].Staves[0].StaffID)
	m1 := string(base.MeasureMap[0].MeasureID)
	m2 := string(base.MeasureMap[1].MeasureID)
	ev1 := base.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].EventID
	ev2 := base.Parts[0].Staves[0].Measures[1].Voices[0].Events[0].EventID

	t.Run("replay validate all 13 dynamics, directions, director notes, and undo/redo", func(t *testing.T) {
		ops := []string{}
		for _, lvl := range []string{"ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "sfz", "sf", "fz", "fp", "sfp"} {
			ops = append(ops, `{"op":"dispatch","command":{"type":"SetDynamic","staffId":"`+st1+`","startEventId":"`+ev1+`","level":"`+lvl+`"}}`)
		}
		ops = append(ops,
			`{"op":"dispatch","command":{"type":"SetDynamic","staffId":"`+st1+`","startEventId":"`+ev1+`","level":null}}`,
			`{"op":"dispatch","command":{"type":"SetDynamic","staffId":"`+st1+`","startEventId":"`+ev1+`","level":"sfz"}}`,
			`{"op":"dispatch","command":{"type":"UpsertDirection","staffId":"`+st1+`","startEventId":"`+ev1+`","category":"tempo","text":"rit."}}`,
			`{"op":"dispatch","command":{"type":"UpsertDirection","staffId":"`+st1+`","startEventId":"`+ev1+`","category":"expression","text":"dolce"}}`,
			`{"op":"dispatch","command":{"type":"UpsertDirectorNote","measureId":"`+m1+`","text":"Breathe before bar 2"}}`,
			`{"op":"dispatch","command":{"type":"UpsertDirectorNote","measureId":"`+m2+`","partId":"`+p1+`","text":"Soprano tuning"}}`,
			`{"op":"dispatch","command":{"type":"DeleteMeasure","measureId":"`+m2+`"}}`,
			`{"op":"undo"}`,
			`{"op":"redo"}`,
		)
		_ = ev2
		script := `{"preset":"satb-choir","ops":[` + strings.Join(ops, ",") + `]}`

		var out, errBuf bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(script), &out, &errBuf); code != 0 {
			t.Fatalf("replay exited %d: %s", code, errBuf.String())
		}
		var valOut, valErr bytes.Buffer
		if code := run([]string{"validate", "-"}, bytes.NewReader(out.Bytes()), &valOut, &valErr); code != 0 {
			t.Fatalf("validate exited %d: %s", code, valErr.String())
		}
		got, err := score.DecodeJSON(out.Bytes())
		if err != nil {
			t.Fatalf("DecodeJSON output failed: %v", err)
		}
		if len(got.DirectorNotes) != 1 || got.DirectorNotes[0].MeasureID != score.NodeID(m1) {
			t.Fatalf("expected 1 surviving director note on m1, got %+v", got.DirectorNotes)
		}
		if len(got.Spans) != 3 {
			t.Fatalf("expected 1 dynamic + 2 co-located directions, got %+v", got.Spans)
		}

		// Compare Undo+Redo byte-exactness against pre-undo state.
		noUndoScript := `{"preset":"satb-choir","ops":[` + strings.Join(ops[:len(ops)-2], ",") + `]}`
		var baseOut, baseErr bytes.Buffer
		if code := run([]string{"replay", "-"}, strings.NewReader(noUndoScript), &baseOut, &baseErr); code != 0 {
			t.Fatalf("baseline replay failed: %s", baseErr.String())
		}
		if !bytes.Equal(baseOut.Bytes(), out.Bytes()) {
			t.Fatalf("undo/redo JSON mismatch:\nbase: %s\ngot:  %s", baseOut.String(), out.String())
		}
	})

	t.Run("negative commands exit non-zero with DomainError JSON", func(t *testing.T) {
		cases := []struct {
			cmd  string
			want score.DomainErrorCode
		}{
			{`{"type":"SetDynamic","staffId":"` + st1 + `","startEventId":"` + ev1 + `","level":"ultra-loud"}`, score.ErrInvalidSpan},
			{`{"type":"UpsertDirection","staffId":"` + st1 + `","startEventId":"` + ev1 + `","category":"tempo","text":"   "}`, score.ErrInvalidSpan},
			{`{"type":"UpsertDirectorNote","measureId":"m_9999","text":"missing"}`, score.ErrInvalidTarget},
		}
		for _, tc := range cases {
			script := `{"preset":"satb-choir","ops":[{"op":"dispatch","command":` + tc.cmd + `}]}`
			var out, errBuf bytes.Buffer
			code := run([]string{"replay", "-"}, strings.NewReader(script), &out, &errBuf)
			if code == 0 {
				t.Fatalf("expected non-zero exit for %s", tc.cmd)
			}
			var domErr score.DomainError
			if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
				t.Fatalf("expected DomainError JSON on stderr, got %q (%v)", errBuf.String(), err)
			}
			if domErr.Code != tc.want {
				t.Fatalf("cmd %s: got code %s, want %s", tc.cmd, domErr.Code, tc.want)
			}
		}
	})
}
