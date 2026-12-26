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

func countPitchedTones(s *score.Score) int {
	n := 0
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, e := range v.Events {
						if e.IsNote() && e.Pitch != nil {
							n++
						}
					}
				}
			}
		}
	}
	return n
}

func TestCorpusMXLRoundTripCLI(t *testing.T) {
	corpus := []struct {
		id   string
		path string
	}{
		{"FX-4.1 bach-bwv1.6", "testdata/corpus/choral/bach-bwv1.6.mxl"},
		{"FX-4.2 chorale-with-parallels", "testdata/corpus/choral/chorale-with-parallels.mxl"},
		{"FX-4.3 monteverdi-madrigal-3-1", "testdata/corpus/choral/monteverdi-madrigal-3-1.mxl"},
		{"FX-4.4 mozart-k155-mvt1", "testdata/corpus/chamber/mozart-k155-mvt1.mxl"},
		{"FX-4.5 mozart-k458-mvt2", "testdata/corpus/chamber/mozart-k458-mvt2.mxl"},
		{"FX-4.6 schumann-op41no1-mvt2", "testdata/corpus/chamber/schumann-op41no1-mvt2.mxl"},
		{"FX-4.7 verdi-la-donna-e-mobile", "testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl"},
		{"FX-4.8 joplin-maple-leaf-rag", "testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl"},
	}

	repoRoot := filepath.Join("..", "..")
	for _, tc := range corpus {
		t.Run(tc.id, func(t *testing.T) {
			fullPath := filepath.Join(repoRoot, tc.path)

			var impOut, impErr bytes.Buffer
			if code := run([]string{"import-xml", fullPath}, nil, &impOut, &impErr); code != 0 {
				t.Fatalf("import-xml %s exited %d: %s", tc.path, code, impErr.String())
			}
			var imp musicxml.ImportResult
			if err := json.Unmarshal(impOut.Bytes(), &imp); err != nil {
				t.Fatalf("decode ImportResult: %v", err)
			}
			if !imp.Ok || imp.Score == nil {
				t.Fatalf("expected ok ImportResult with score")
			}
			origParts := len(imp.Score.Parts)
			origBars := len(imp.Score.MeasureMap)
			origTones := countPitchedTones(imp.Score)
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
			rtTones := countPitchedTones(rt.Score)
			if len(rt.Score.Parts) != origParts || len(rt.Score.MeasureMap) != origBars {
				t.Fatalf("round-trip shape mismatch: got parts=%d bars=%d want parts=%d bars=%d",
					len(rt.Score.Parts), len(rt.Score.MeasureMap), origParts, origBars)
			}
			if rtTones*100 < origTones*98 {
				t.Fatalf("round-trip tone retention < 98%%: got %d / %d", rtTones, origTones)
			}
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
