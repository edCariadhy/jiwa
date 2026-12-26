package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func loadAbideDemoScore(t *testing.T) []byte {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "web", "src", "editor", "adapters", "demoAbideWithMe.json"))
	if err != nil {
		t.Fatalf("read demoAbideWithMe.json: %v", err)
	}
	return raw
}

func runCLIReplay(t *testing.T, initialJSON []byte, opsJSON string) []byte {
	t.Helper()
	script := `{"initialScore":` + string(initialJSON) + `,"ops":` + opsJSON + `}`
	var out, errBuf bytes.Buffer
	if code := run([]string{"replay", "-"}, strings.NewReader(script), &out, &errBuf); code != 0 {
		t.Fatalf("replay exited %d: %s", code, errBuf.String())
	}
	return out.Bytes()
}

func runCLICompilePlayback(t *testing.T, scoreJSON []byte) []byte {
	t.Helper()
	var out, errBuf bytes.Buffer
	if code := run([]string{"compile-playback", "--no-humanize", "-"}, bytes.NewReader(scoreJSON), &out, &errBuf); code != 0 {
		t.Fatalf("compile-playback exited %d: %s", code, errBuf.String())
	}
	return out.Bytes()
}

func assertAllTwelveTimbreKeys(t *testing.T, rawPlan []byte, wantCount int) {
	t.Helper()
	var decoded struct {
		PartTimbres []map[string]any `json:"partTimbres"`
	}
	if err := json.Unmarshal(rawPlan, &decoded); err != nil {
		t.Fatalf("unmarshal raw plan: %v", err)
	}
	if len(decoded.PartTimbres) != wantCount {
		t.Fatalf("got %d partTimbres, want %d", len(decoded.PartTimbres), wantCount)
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
				t.Fatalf("partTimbres[%d] missing key %q", i, k)
			}
		}
	}
}

func TestCLITimbreSubcommandsPlayback(t *testing.T) {
	demoRaw := loadAbideDemoScore(t)
	demoScore, err := score.DecodeJSON(demoRaw)
	if err != nil {
		t.Fatalf("DecodeJSON demo: %v", err)
	}
	if len(demoScore.Parts) != 4 {
		t.Fatalf("expected 4 parts in Abide With Me demo, got %d", len(demoScore.Parts))
	}
	p1 := string(demoScore.Parts[0].PartID)
	p2 := string(demoScore.Parts[1].PartID)
	p3 := string(demoScore.Parts[2].PartID)
	p4 := string(demoScore.Parts[3].PartID)

	t.Run("FIX-AC10-02a built-in presets with untimbred P3 are deterministic and route families", func(t *testing.T) {
		ops := `[
			{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + p1 + `","timbre":{"presetId":"flute","shape":{"brightnessPct":85,"attackMs":25,"releaseMs":180,"vibratoDepthCents":15,"vibratoRateTenthsHz":52,"warmthPct":30}}}},
			{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + p2 + `","timbre":{"presetId":"choir-ooh","shape":{"vowelMorphPct":85}}}},
			{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + p4 + `","timbre":{"presetId":"pizzicato-strings","shape":{"brightnessPct":65,"attackMs":5,"releaseMs":120}}}}
		]`
		replayed := runCLIReplay(t, demoRaw, ops)
		run1 := runCLICompilePlayback(t, replayed)
		run2 := runCLICompilePlayback(t, replayed)
		if !bytes.Equal(run1, run2) {
			t.Fatalf("compile-playback --no-humanize was not byte-identical across runs")
		}
		assertAllTwelveTimbreKeys(t, run1, 4)

		var plan playback.Plan
		if err := json.Unmarshal(run1, &plan); err != nil {
			t.Fatalf("unmarshal Plan: %v", err)
		}
		wantOrder := []string{p1, p2, p3, p4}
		for i, wantID := range wantOrder {
			if plan.PartTimbres[i].PartID != wantID {
				t.Fatalf("partTimbres[%d].PartID = %q, want %q", i, plan.PartTimbres[i].PartID, wantID)
			}
		}
		if plan.PartTimbres[0].PresetID != "flute" || plan.PartTimbres[0].Instrument != playback.InstrumentWoodwind || plan.PartTimbres[0].MIDIProgram != 74 {
			t.Fatalf("unexpected P1 timbre: %+v", plan.PartTimbres[0])
		}
		if plan.PartTimbres[1].PresetID != "choir-ooh" || plan.PartTimbres[1].VowelMorphPct != 85 {
			t.Fatalf("unexpected P2 timbre: %+v", plan.PartTimbres[1])
		}
		if plan.PartTimbres[2].PresetID != score.DefaultTimbrePresetForRole(demoScore.Parts[2].Role) {
			t.Fatalf("unexpected P3 default timbre: %+v", plan.PartTimbres[2])
		}
		if plan.PartTimbres[3].PresetID != "pizzicato-strings" || plan.PartTimbres[3].Instrument != playback.InstrumentStrings || plan.PartTimbres[3].MIDIProgram != 46 {
			t.Fatalf("unexpected P4 timbre: %+v", plan.PartTimbres[3])
		}

		var p1Events, p4Events int
		for _, ev := range plan.Events {
			if ev.PartID == p1 {
				p1Events++
				if ev.Instrument != playback.InstrumentWoodwind {
					t.Fatalf("P1 event %s instrument = %q, want woodwind", ev.EventID, ev.Instrument)
				}
			}
			if ev.PartID == p4 {
				p4Events++
				if ev.Instrument != playback.InstrumentStrings {
					t.Fatalf("P4 event %s instrument = %q, want strings", ev.EventID, ev.Instrument)
				}
			}
		}
		if p1Events == 0 || p4Events == 0 {
			t.Fatalf("expected events for P1 (%d) and P4 (%d)", p1Events, p4Events)
		}
	})

	t.Run("FIX-AC10-02a custom preset with explicit zeros preserves all keys verbatim", func(t *testing.T) {
		ops := `[
			{"op":"dispatch","command":{"type":"SaveCustomTimbre","preset":{"id":"dry-flute","name":"Dry Flute","basePresetId":"flute","shape":{"brightnessPct":40,"vibratoDepthCents":0,"warmthPct":80}}}},
			{"op":"dispatch","command":{"type":"SetPartTimbre","partId":"` + p1 + `","timbre":{"presetId":"custom:dry-flute","shape":{"brightnessPct":0,"vibratoDepthCents":0,"vibratoRateTenthsHz":0,"warmthPct":0,"vowelMorphPct":0}}}}
		]`
		replayed := runCLIReplay(t, demoRaw, ops)
		run1 := runCLICompilePlayback(t, replayed)
		run2 := runCLICompilePlayback(t, replayed)
		if !bytes.Equal(run1, run2) {
			t.Fatalf("custom preset compile-playback --no-humanize was not byte-identical across runs")
		}
		assertAllTwelveTimbreKeys(t, run1, 4)

		rawStr := string(run1)
		for _, want := range []string{
			`"presetId":"custom:dry-flute"`,
			`"basePresetId":"flute"`,
			`"brightnessPct":0`,
			`"vibratoDepthCents":0`,
			`"vibratoRateTenthsHz":0`,
			`"warmthPct":0`,
			`"vowelMorphPct":0`,
		} {
			if !strings.Contains(rawStr, want) {
				t.Fatalf("expected %s verbatim in CLI compile-playback output", want)
			}
		}
	})

	t.Run("dangling custom timbre reference exits 1 with DomainError JSON", func(t *testing.T) {
		broken := demoScore.Clone()
		broken.Parts[0].Timbre = &score.PartTimbre{PresetID: "custom:missing"}
		brokenRaw, err := json.Marshal(broken)
		if err != nil {
			t.Fatalf("marshal broken score: %v", err)
		}
		var out, errBuf bytes.Buffer
		code := run([]string{"compile-playback", "--no-humanize", "-"}, bytes.NewReader(brokenRaw), &out, &errBuf)
		if code != 1 {
			t.Fatalf("expected exit 1, got %d (stdout=%s)", code, out.String())
		}
		var domErr score.DomainError
		if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
			t.Fatalf("expected DomainError JSON on stderr, got %q (%v)", errBuf.String(), err)
		}
		if domErr.Code != score.ErrInvalidScore {
			t.Fatalf("expected ErrInvalidScore, got %s (%s)", domErr.Code, domErr.Message)
		}
	})
}
