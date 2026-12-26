package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
)

type corpusManifest struct {
	Scores []corpusEntry `json:"scores"`
}

type corpusEntry struct {
	ID   string `json:"id"`
	Path string `json:"path"`
}

func countPitchedTones(s *score.Score) int {
	n := 0
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, e := range v.Events {
						n += len(e.AllPitches())
					}
				}
			}
		}
	}
	return n
}

func countChordLyrics(s *score.Score) int {
	n := 0
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, e := range v.Events {
						if e.IsChord() && len(e.Lyrics) > 0 {
							n += len(e.Lyrics)
						}
					}
				}
			}
		}
	}
	return n
}

func countStaff2Directions(s *score.Score) int {
	staff2 := make(map[score.NodeID]bool)
	for _, p := range s.Parts {
		if len(p.Staves) > 1 {
			staff2[p.Staves[1].StaffID] = true
		}
	}
	n := 0
	for _, sp := range s.Spans {
		if (sp.Kind == score.SpanDynamic || sp.Kind == score.SpanHairpin) && staff2[sp.StaffID] {
			n++
		}
	}
	return n
}

func maxSimulStaffOnset(plan playback.Plan) int {
	type onsetKey struct {
		staffID string
		beat    string
	}
	counts := make(map[onsetKey]int)
	max := 0
	for _, ev := range plan.Events {
		k := onsetKey{staffID: ev.StaffID, beat: ev.StartBeat.String()}
		counts[k]++
		if counts[k] > max {
			max = counts[k]
		}
	}
	return max
}

func assertNoChordOrVoiceWarnings(t *testing.T, phase string, ws []musicxml.Warning) {
	t.Helper()
	for _, w := range ws {
		if w.Code == musicxml.WarnChordTruncated || w.Code == musicxml.WarnExtraVoiceDropped {
			t.Fatalf("%s emitted forbidden warning %s: %+v", phase, w.Code, w)
		}
	}
}

func TestCorpusMXLRoundTripCLI(t *testing.T) {
	repoRoot := filepath.Join("..", "..")
	manifestBytes, err := os.ReadFile(filepath.Join(repoRoot, "testdata/corpus/manifest.json"))
	if err != nil {
		t.Fatalf("read corpus manifest: %v", err)
	}
	var manifest corpusManifest
	if err := json.Unmarshal(manifestBytes, &manifest); err != nil {
		t.Fatalf("decode corpus manifest: %v", err)
	}
	if len(manifest.Scores) != 16 {
		t.Fatalf("expected 16 corpus scores in manifest.json, got %d", len(manifest.Scores))
	}

	requirePolyphony := map[string]bool{
		"joplin-maple-leaf-rag":    true,
		"mozart-k155-mvt1":         true,
		"schumann-dichterliebe-no2": true,
	}
	requireStaff2Dirs := map[string]bool{
		"weber-concertino-clarinet": true,
		"handel-lascia-chio-pianga": true,
		"joplin-maple-leaf-rag":     true,
		"verdi-la-donna-e-mobile":   true,
	}

	for _, tc := range manifest.Scores {
		t.Run(tc.ID, func(t *testing.T) {
			fullPath := filepath.Join(repoRoot, tc.Path)

			var impOut, impErr bytes.Buffer
			if code := run([]string{"import-xml", fullPath}, nil, &impOut, &impErr); code != 0 {
				t.Fatalf("import-xml %s exited %d: %s", tc.Path, code, impErr.String())
			}
			var imp musicxml.ImportResult
			if err := json.Unmarshal(impOut.Bytes(), &imp); err != nil {
				t.Fatalf("decode ImportResult: %v", err)
			}
			if !imp.Ok || imp.Score == nil {
				t.Fatalf("expected ok ImportResult with score")
			}
			assertNoChordOrVoiceWarnings(t, "initial import", imp.Warnings)

			origParts := len(imp.Score.Parts)
			origBars := len(imp.Score.MeasureMap)
			origTones := countPitchedTones(imp.Score)
			origStaff2Dirs := countStaff2Directions(imp.Score)
			origChordLyrics := countChordLyrics(imp.Score)
			if origParts < 1 || origBars < 1 || origTones < 1 {
				t.Fatalf("unexpected empty score: parts=%d bars=%d tones=%d", origParts, origBars, origTones)
			}

			scoreBytes, err := score.EncodeJSON(imp.Score)
			if err != nil {
				t.Fatalf("EncodeJSON: %v", err)
			}

			var valOut, valErr bytes.Buffer
			if code := run([]string{"validate", "-"}, bytes.NewReader(scoreBytes), &valOut, &valErr); code != 0 {
				t.Fatalf("validate exited %d: %s", code, valErr.String())
			}
			if !strings.Contains(valOut.String(), `"ok":true`) {
				t.Fatalf("unexpected validate output: %s", valOut.String())
			}

			var pbOut, pbErr bytes.Buffer
			if code := run([]string{"compile-playback", "-"}, bytes.NewReader(scoreBytes), &pbOut, &pbErr); code != 0 {
				t.Fatalf("compile-playback exited %d: %s", code, pbErr.String())
			}
			var plan playback.Plan
			if err := json.Unmarshal(pbOut.Bytes(), &plan); err != nil {
				t.Fatalf("decode playback.Plan: %v", err)
			}
			if len(plan.Events) < 1 {
				t.Fatalf("expected >= 1 playback event, got 0")
			}
			if requirePolyphony[tc.ID] {
				if got := maxSimulStaffOnset(plan); got < 3 {
					t.Fatalf("%s: expected max_simul_staff >= 3, got %d", tc.ID, got)
				}
			}

			var xmlOut, xmlErr bytes.Buffer
			if code := run([]string{"export-xml", "-"}, bytes.NewReader(scoreBytes), &xmlOut, &xmlErr); code != 0 {
				t.Fatalf("export-xml exited %d: %s", code, xmlErr.String())
			}
			if !bytes.Contains(xmlOut.Bytes(), []byte("<score-partwise")) {
				t.Fatalf("exported XML missing <score-partwise")
			}

			var rtOut, rtErr bytes.Buffer
			if code := run([]string{"import-xml", "-"}, bytes.NewReader(xmlOut.Bytes()), &rtOut, &rtErr); code != 0 {
				t.Fatalf("re-import exited %d: %s", code, rtErr.String())
			}
			var rt musicxml.ImportResult
			if err := json.Unmarshal(rtOut.Bytes(), &rt); err != nil {
				t.Fatalf("decode round-trip ImportResult: %v", err)
			}
			if !rt.Ok || rt.Score == nil {
				t.Fatalf("expected ok round-trip ImportResult")
			}
			assertNoChordOrVoiceWarnings(t, "round-trip re-import", rt.Warnings)

			rtTones := countPitchedTones(rt.Score)
			if len(rt.Score.Parts) != origParts || len(rt.Score.MeasureMap) != origBars {
				t.Fatalf("round-trip shape mismatch: got parts=%d bars=%d want parts=%d bars=%d",
					len(rt.Score.Parts), len(rt.Score.MeasureMap), origParts, origBars)
			}
			if rtTones*100 < origTones*98 {
				t.Fatalf("round-trip tone retention < 98%%: got %d / %d", rtTones, origTones)
			}
			if requireStaff2Dirs[tc.ID] {
				rtStaff2Dirs := countStaff2Directions(rt.Score)
				if origStaff2Dirs == 0 || rtStaff2Dirs != origStaff2Dirs {
					t.Fatalf("%s: staff-2 directions mismatch: orig=%d rt=%d", tc.ID, origStaff2Dirs, rtStaff2Dirs)
				}
			}
			if tc.ID == "verdi-la-donna-e-mobile" {
				rtChordLyrics := countChordLyrics(rt.Score)
				if origChordLyrics == 0 || rtChordLyrics != origChordLyrics {
					t.Fatalf("%s: chord lyrics mismatch: orig=%d rt=%d", tc.ID, origChordLyrics, rtChordLyrics)
				}
			}
			t.Logf("parts=%d bars=%d tones=%d/%d staff2Dirs=%d chordLyrics=%d maxSimul=%d",
				origParts, origBars, rtTones, origTones, origStaff2Dirs, origChordLyrics, maxSimulStaffOnset(plan))
		})
	}

	t.Run("FX-4.B1 binary stdin pipe parity", func(t *testing.T) {
		fullPath := filepath.Join(repoRoot, "testdata/corpus/choral/bach-bwv1.6.mxl")
		raw, err := os.ReadFile(fullPath)
		if err != nil {
			t.Fatalf("ReadFile: %v", err)
		}
		var fileOut, fileErr bytes.Buffer
		if code := run([]string{"import-xml", fullPath}, nil, &fileOut, &fileErr); code != 0 {
			t.Fatalf("file import exited %d: %s", code, fileErr.String())
		}
		var stdinOut, stdinErr bytes.Buffer
		if code := run([]string{"import-xml", "-"}, bytes.NewReader(raw), &stdinOut, &stdinErr); code != 0 {
			t.Fatalf("stdin import exited %d: %s", code, stdinErr.String())
		}
		if !bytes.Equal(fileOut.Bytes(), stdinOut.Bytes()) {
			t.Fatalf("binary stdin output differed from file-path output (len %d vs %d)", stdinOut.Len(), fileOut.Len())
		}
	})

	t.Run("negative corrupt mxl exits 1 with ErrUnsupportedMusicXML", func(t *testing.T) {
		corrupt := []byte("PK\x03\x04\xff\x00\xfe\x01corrupt")
		var out, errBuf bytes.Buffer
		if code := run([]string{"import-xml", "-"}, bytes.NewReader(corrupt), &out, &errBuf); code != 1 {
			t.Fatalf("expected exit 1, got %d", code)
		}
		var domErr score.DomainError
		if err := json.Unmarshal(errBuf.Bytes(), &domErr); err != nil {
			t.Fatalf("expected DomainError JSON on stderr, got %q (%v)", errBuf.String(), err)
		}
		if domErr.Code != score.ErrUnsupportedMusicXML {
			t.Fatalf("expected ErrUnsupportedMusicXML, got %s", domErr.Code)
		}
	})
}
