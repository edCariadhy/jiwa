package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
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

		// Validate the produced .jiwa.json via stdin.
		var valOut, valErr bytes.Buffer
		code = run([]string{"validate", "-"}, bytes.NewReader(replayOut.Bytes()), &valOut, &valErr)
		if code != 0 {
			t.Fatalf("validate exited %d: %s", code, valErr.String())
		}

		// Compile playback via stdin.
		var pbOut, pbErr bytes.Buffer
		code = run([]string{"compile-playback", "-"}, bytes.NewReader(replayOut.Bytes()), &pbOut, &pbErr)
		if code != 0 {
			t.Fatalf("compile-playback exited %d: %s", code, pbErr.String())
		}
		var plan core.PlaybackPlan
		if err := json.Unmarshal(pbOut.Bytes(), &plan); err != nil {
			t.Fatalf("unmarshal playback plan: %v", err)
		}
		if len(plan.Events) != 8 {
			t.Fatalf("expected 8 events (2 in pickup + 2*3 bars), got %d", len(plan.Events))
		}
		if plan.Events[0].IsRest || plan.Events[0].MIDIPitch != 67 {
			t.Fatalf("expected first event G4 (67), got %+v", plan.Events[0])
		}
	})

	t.Run("validate rejects invalid score with exit 1 and DomainError JSON", func(t *testing.T) {
		var out, errBuf bytes.Buffer
		code := run([]string{"validate", "-"}, strings.NewReader("{bad json"), &out, &errBuf)
		if code != 1 {
			t.Fatalf("expected exit 1, got %d", code)
		}
		var domErr core.DomainError
		if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
			t.Fatalf("expected DomainError JSON on stderr, got %q (%v)", errBuf.String(), err)
		}
		if domErr.Code != core.ErrInvalidScore {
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
		var domErr core.DomainError
		if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
			t.Fatalf("expected DomainError JSON on stderr, got %q", errBuf.String())
		}
		if domErr.Code != core.ErrBarOverflow {
			t.Fatalf("expected ErrBarOverflow, got %s", domErr.Code)
		}
	})
}
