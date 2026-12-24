package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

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
