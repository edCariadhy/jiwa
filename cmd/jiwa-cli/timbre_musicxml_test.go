package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestCLITimbreSubcommandsMusicXML(t *testing.T) {
	t.Run("export-xml and import-xml round-trip on demoAbideWithMe", func(t *testing.T) {
		demoBytes, err := os.ReadFile(filepath.Join("..", "..", "web", "src", "editor", "adapters", "demoAbideWithMe.json"))
		if err != nil {
			t.Fatalf("read demoAbideWithMe.json: %v", err)
		}
		demoScore, err := score.DecodeJSON(demoBytes)
		if err != nil {
			t.Fatalf("DecodeJSON demoAbideWithMe: %v", err)
		}
		if len(demoScore.Parts) < 4 {
			t.Fatalf("expected >=4 parts in demoAbideWithMe, got %d", len(demoScore.Parts))
		}
		p0ID := string(demoScore.Parts[0].PartID)
		p1ID := string(demoScore.Parts[1].PartID)
		p2ID := string(demoScore.Parts[2].PartID)
		p3ID := string(demoScore.Parts[3].PartID)

		script := map[string]any{
			"initialScore": json.RawMessage(demoBytes),
			"ops": []map[string]any{
				{
					"op": "dispatch",
					"command": map[string]any{
						"type": "SaveCustomTimbre",
						"preset": map[string]any{
							"id":           "warm-tenor",
							"name":         "Warm Tenor",
							"basePresetId": "choir-aah",
							"shape":        map[string]any{"warmthPct": 88},
						},
					},
				},
				{
					"op": "dispatch",
					"command": map[string]any{
						"type":   "SetPartTimbre",
						"partId": p0ID,
						"timbre": map[string]any{
							"presetId": "flute",
							"shape": map[string]any{
								"brightnessPct":       85,
								"attackMs":            25,
								"releaseMs":           180,
								"vibratoDepthCents":   15,
								"vibratoRateTenthsHz": 52,
								"warmthPct":           30,
							},
						},
					},
				},
				{
					"op": "dispatch",
					"command": map[string]any{
						"type":   "SetPartTimbre",
						"partId": p1ID,
						"timbre": map[string]any{
							"presetId": "choir-ooh",
							"shape":    map[string]any{"vowelMorphPct": 85},
						},
					},
				},
				{
					"op": "dispatch",
					"command": map[string]any{
						"type":   "SetPartTimbre",
						"partId": p2ID,
						"timbre": map[string]any{
							"presetId": "custom:warm-tenor",
							"shape":    map[string]any{"vibratoDepthCents": 0},
						},
					},
				},
				{
					"op": "dispatch",
					"command": map[string]any{
						"type":   "SetPartTimbre",
						"partId": p3ID,
						"timbre": map[string]any{
							"presetId": "pizzicato-strings",
							"shape":    map[string]any{"releaseMs": 120},
						},
					},
				},
			},
		}
		scriptBytes, err := json.Marshal(script)
		if err != nil {
			t.Fatalf("marshal replay script: %v", err)
		}

		var replayOut, replayErr bytes.Buffer
		if code := run([]string{"replay", "-"}, bytes.NewReader(scriptBytes), &replayOut, &replayErr); code != 0 {
			t.Fatalf("replay exited %d: %s", code, replayErr.String())
		}

		var xmlOut, xmlErr bytes.Buffer
		if code := run([]string{"export-xml", "-"}, bytes.NewReader(replayOut.Bytes()), &xmlOut, &xmlErr); code != 0 {
			t.Fatalf("export-xml exited %d: %s", code, xmlErr.String())
		}
		xmlStr := xmlOut.String()
		if got := strings.Count(xmlStr, "<identification>"); got != 1 {
			t.Fatalf("expected exactly 1 <identification>, got %d", got)
		}
		for _, want := range []string{
			"<midi-program>74</midi-program>",
			"<midi-program>54</midi-program>",
			"<midi-program>46</midi-program>",
		} {
			if !strings.Contains(xmlStr, want) {
				t.Errorf("export-xml missing %s", want)
			}
		}

		var impOut, impErr bytes.Buffer
		if code := run([]string{"import-xml", "-"}, bytes.NewReader(xmlOut.Bytes()), &impOut, &impErr); code != 0 {
			t.Fatalf("import-xml exited %d: %s", code, impErr.String())
		}
		var impRes musicxml.ImportResult
		if err := json.Unmarshal(impOut.Bytes(), &impRes); err != nil {
			t.Fatalf("unmarshal import-xml result: %v", err)
		}
		if !impRes.Ok || impRes.Score == nil {
			t.Fatalf("import-xml failed: %s", impOut.String())
		}
		for _, w := range impRes.Warnings {
			if w.Code == musicxml.WarnUnsupportedElement {
				t.Fatalf("unexpected WarnUnsupportedElement: %+v", w)
			}
		}
		if len(impRes.Score.CustomTimbres) != 1 || impRes.Score.CustomTimbres[0].ID != "warm-tenor" {
			t.Fatalf("unexpected CustomTimbres after round-trip: %+v", impRes.Score.CustomTimbres)
		}
		if impRes.Score.CustomTimbres[0].Shape == nil || impRes.Score.CustomTimbres[0].Shape.WarmthPct == nil || *impRes.Score.CustomTimbres[0].Shape.WarmthPct != 88 {
			t.Fatalf("custom warmthPct lost: %+v", impRes.Score.CustomTimbres[0].Shape)
		}

		parts := impRes.Score.Parts
		if parts[0].Timbre == nil || parts[0].Timbre.PresetID != "flute" ||
			parts[0].Timbre.Shape == nil || *parts[0].Timbre.Shape.BrightnessPct != 85 ||
			*parts[0].Timbre.Shape.AttackMs != 25 || *parts[0].Timbre.Shape.ReleaseMs != 180 ||
			*parts[0].Timbre.Shape.VibratoDepthCents != 15 || *parts[0].Timbre.Shape.VibratoRateTenthsHz != 52 ||
			*parts[0].Timbre.Shape.WarmthPct != 30 || parts[0].Timbre.Shape.VowelMorphPct != nil {
			t.Fatalf("P1 round-trip mismatch: %+v", parts[0].Timbre)
		}
		if parts[1].Timbre == nil || parts[1].Timbre.PresetID != "choir-ooh" ||
			parts[1].Timbre.Shape == nil || *parts[1].Timbre.Shape.VowelMorphPct != 85 {
			t.Fatalf("P2 round-trip mismatch: %+v", parts[1].Timbre)
		}
		if parts[2].Timbre == nil || parts[2].Timbre.PresetID != "custom:warm-tenor" ||
			parts[2].Timbre.Shape == nil || parts[2].Timbre.Shape.VibratoDepthCents == nil ||
			*parts[2].Timbre.Shape.VibratoDepthCents != 0 || parts[2].Timbre.Shape.BrightnessPct != nil {
			t.Fatalf("P3 round-trip mismatch (explicit 0 must survive): %+v", parts[2].Timbre)
		}
		if parts[3].Timbre == nil || parts[3].Timbre.PresetID != "pizzicato-strings" ||
			parts[3].Timbre.Shape == nil || *parts[3].Timbre.Shape.ReleaseMs != 120 {
			t.Fatalf("P4 round-trip mismatch: %+v", parts[3].Timbre)
		}

		scoreJSON, err := json.Marshal(impRes.Score)
		if err != nil {
			t.Fatalf("marshal re-imported score: %v", err)
		}
		var valOut, valErr bytes.Buffer
		if code := run([]string{"validate", "-"}, bytes.NewReader(scoreJSON), &valOut, &valErr); code != 0 {
			t.Fatalf("validate exited %d: %s", code, valErr.String())
		}
	})

	t.Run("external midi-program import without jiwa:timbre metadata", func(t *testing.T) {
		rawXML := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1"><part-name>Flute Line</part-name><midi-instrument id="P1-I1"><midi-program>74</midi-program></midi-instrument></score-part>
    <score-part id="P2"><part-name>Keys</part-name><midi-instrument id="P2-I1"><midi-program>5</midi-program></midi-instrument></score-part>
    <score-part id="P3"><part-name>Pluck</part-name><midi-instrument id="P3-I1"><midi-program>46</midi-program></midi-instrument></score-part>
    <score-part id="P4"><part-name>Choir</part-name><midi-instrument id="P4-I1"><midi-program>54</midi-program></midi-instrument></score-part>
    <score-part id="P5"><part-name>Soprano</part-name><midi-instrument id="P5-I1"><midi-program>1</midi-program></midi-instrument></score-part>
  </part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P2"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P3"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P4"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  <part id="P5"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
</score-partwise>`

		var impOut, impErr bytes.Buffer
		if code := run([]string{"import-xml", "-"}, strings.NewReader(rawXML), &impOut, &impErr); code != 0 {
			t.Fatalf("import-xml exited %d: %s", code, impErr.String())
		}
		var impRes musicxml.ImportResult
		if err := json.Unmarshal(impOut.Bytes(), &impRes); err != nil {
			t.Fatalf("unmarshal import-xml result: %v", err)
		}
		if !impRes.Ok || impRes.Score == nil || len(impRes.Score.Parts) != 5 {
			t.Fatalf("unexpected import result: %s", impOut.String())
		}
		wants := []score.TimbrePresetID{"flute", "electric-piano", "pizzicato-strings", "choir-ooh", ""}
		for i, want := range wants {
			got := impRes.Score.Parts[i].Timbre
			if want == "" {
				if got != nil {
					t.Errorf("P%d expected nil (DAW prog=1 guard), got %+v", i+1, got)
				}
				continue
			}
			if got == nil || got.PresetID != want {
				t.Errorf("P%d expected %q, got %+v", i+1, want, got)
			}
		}

		scoreJSON, err := json.Marshal(impRes.Score)
		if err != nil {
			t.Fatalf("marshal imported score: %v", err)
		}
		var valOut, valErr bytes.Buffer
		if code := run([]string{"validate", "-"}, bytes.NewReader(scoreJSON), &valOut, &valErr); code != 0 {
			t.Fatalf("validate exited %d: %s", code, valErr.String())
		}
	})
}
