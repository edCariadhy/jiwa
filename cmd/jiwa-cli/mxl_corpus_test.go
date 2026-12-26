package main

import (
	"bytes"
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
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
		if w.Code == musicxml.WarnChordTruncated || w.Code == musicxml.WarnExtraVoiceDropped || w.Code == musicxml.WarnTranspositionApplied {
			t.Fatalf("%s emitted forbidden warning %s: %+v", phase, w.Code, w)
		}
		if w.Code == musicxml.WarnUnsupportedElement {
			switch w.Element {
			case "articulations", "fermata", "ornaments", "grace", "tuplet", "time-modification", "repeat", "ending":
				t.Fatalf("%s emitted forbidden expression/grace/tuplet/repeat warning %s: %+v", phase, w.Element, w)
			}
		}
	}
}

var expectedCorpusRoles = map[string][]score.PartRole{
	"bach-bwv1.6":               {score.RoleHorn, score.RoleSoprano, score.RoleAlto, score.RoleTenor, score.RoleBass},
	"bach-bwv10.7":              {score.RoleSoprano, score.RoleAlto, score.RoleTenor, score.RoleBass},
	"bach-bwv101.7":             {score.RoleSoprano, score.RoleAlto, score.RoleTenor, score.RoleBass},
	"monteverdi-madrigal-3-1":   {score.RoleMelody, score.RoleMelody, score.RoleAlto, score.RoleTenor, score.RoleBass},
	"chorale-with-parallels":    {score.RoleMelody, score.RoleMelody, score.RoleMelody, score.RoleMelody},
	"mozart-k155-mvt1":          {score.RoleViolin, score.RoleViolin, score.RoleViola, score.RoleCello},
	"mozart-k458-mvt2":          {score.RoleViolin, score.RoleViolin, score.RoleViola, score.RoleCello},
	"haydn-op74no1-mvt3":        {score.RoleViolin, score.RoleViolin, score.RoleViola, score.RoleCello},
	"schumann-op41no1-mvt2":     {score.RoleViolin, score.RoleViolin, score.RoleViola, score.RoleCello},
	"corelli-op3no1-grave":      {score.RoleViolin, score.RoleViolin, score.RoleOrgan},
	"weber-concertino-clarinet": {score.RoleClarinet, score.RolePiano},
	"handel-lascia-chio-pianga": {score.RoleSoprano, score.RolePiano},
	"verdi-la-donna-e-mobile":   {score.RolePiano},
	"schumann-dichterliebe-no2": {score.RoleSoprano, score.RolePiano},
	"mozart-k545-mvt1-expo":     {score.RolePiano},
	"joplin-maple-leaf-rag":     {score.RolePiano},
}

func assertCorpusRoles(t *testing.T, id, phase string, s *score.Score) {
	t.Helper()
	want, ok := expectedCorpusRoles[id]
	if !ok {
		t.Fatalf("%s: missing expected roles entry for %s", phase, id)
	}
	if len(s.Parts) != len(want) {
		t.Fatalf("%s: %s parts len=%d want %d", phase, id, len(s.Parts), len(want))
	}
	for i, w := range want {
		if s.Parts[i].Role != w {
			t.Fatalf("%s: %s part[%d] role=%q want %q", phase, id, i, s.Parts[i].Role, w)
		}
	}
}

func countCorpusExpressions(s *score.Score) (artics, fermatas, restFermatas, ornaments int) {
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, e := range v.Events {
						artics += len(e.Articulations)
						if e.Fermata != nil {
							fermatas++
							if e.IsRest() {
								restFermatas++
							}
						}
						ornaments += len(e.Ornaments)
					}
				}
			}
		}
	}
	return artics, fermatas, restFermatas, ornaments
}

var expectedRepeatedSteps = map[string]int{
	"verdi-la-donna-e-mobile": 70,
	"mozart-k458-mvt2":        122,
	"haydn-op74no1-mvt3":      208,
	"schumann-op41no1-mvt2":   103,
	"joplin-maple-leaf-rag":   145,
}

func countCorpusBarlinesAndVoltas(s *score.Score) (repeats, barlineStyles, voltaBars int) {
	for _, m := range s.MeasureMap {
		if m.BarlineLeft == score.BarlineRepeatStart {
			repeats++
		}
		if m.BarlineRight.IsRepeatEnd() {
			repeats++
		}
		if m.BarlineLeft != score.BarlineRegular {
			barlineStyles++
		}
		if m.BarlineRight != score.BarlineRegular {
			barlineStyles++
		}
		if m.Volta != nil {
			voltaBars++
		}
	}
	return repeats, barlineStyles, voltaBars
}

func assertSchumannJumpSafeTies(t *testing.T, s *score.Score, plan playback.Plan) {
	t.Helper()
	m35ID := string(s.MeasureMap[34].MeasureID)
	m36ID := string(s.MeasureMap[35].MeasureID)
	m51ID := string(s.MeasureMap[50].MeasureID)
	m52ID := string(s.MeasureMap[51].MeasureID)

	var m35Spans, m51Spans []int
	for i, ms := range plan.MeasureSpans {
		if ms.MeasureID == m35ID {
			m35Spans = append(m35Spans, i)
		}
		if ms.MeasureID == m51ID {
			m51Spans = append(m51Spans, i)
		}
	}
	if len(m35Spans) != 2 || len(m51Spans) != 1 {
		t.Fatalf("schumann unexpected step occurrences: m35=%v m51=%v", m35Spans, m51Spans)
	}
	// Pass 1 of m35 jumps back to m28, so no tie may connect m35 (pass 1) to m36.
	// Pass 2 of m35 continues linearly to m36, so at least one tie connects m35 (pass 2) to m36.
	m35Pass1 := plan.MeasureSpans[m35Spans[0]]
	m35Pass2 := plan.MeasureSpans[m35Spans[1]]
	m35End1 := m35Pass1.StartBeat
	m35End1, _ = m35End1.Add(m35Pass1.DurationBeat)
	m35End2 := m35Pass2.StartBeat
	m35End2, _ = m35End2.Add(m35Pass2.DurationBeat)
	m35IDSet := map[string]bool{}
	m36IDSet := map[string]bool{}
	m51IDSet := map[string]bool{}
	m52IDSet := map[string]bool{}
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				var target map[string]bool
				switch string(m.MeasureID) {
				case m35ID:
					target = m35IDSet
				case m36ID:
					target = m36IDSet
				case m51ID:
					target = m51IDSet
				case m52ID:
					target = m52IDSet
				}
				if target == nil {
					continue
				}
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						target[ev.EventID] = true
					}
				}
			}
		}
	}

	pass1Crossed36 := false
	pass2Crossed36 := false
	m51Crossed52 := false
	for _, ev := range plan.Events {
		if !ev.IsTiedChain() {
			continue
		}
		if m35IDSet[ev.EventID] {
			has36 := false
			for _, id := range ev.TiedEventIDs {
				if m36IDSet[id] {
					has36 = true
					break
				}
			}
			if has36 {
				if ev.StartBeat.Cmp(m35End1) < 0 {
					pass1Crossed36 = true
				} else if ev.StartBeat.Cmp(m35End2) < 0 {
					pass2Crossed36 = true
				}
			}
		}
		if m51IDSet[ev.EventID] {
			for _, id := range ev.TiedEventIDs {
				if m52IDSet[id] {
					m51Crossed52 = true
					break
				}
			}
		}
	}
	if pass1Crossed36 {
		t.Fatalf("schumann pass-1 m35 tie leaked across repeat jump into m36")
	}
	if !pass2Crossed36 {
		t.Logf("note: schumann pass-2 m35->m36 has no cross-bar tie detected in plan events")
	}
	if m51Crossed52 {
		t.Fatalf("schumann m51 tie leaked across 1st-ending repeat jump into m52")
	}
}

func validatePlaybackPlanInvariants(t *testing.T, id string, s *score.Score, plan playback.Plan) {
	t.Helper()
	const eps = 1e-6
	writtenTotal := measure.Fraction{Num: 0, Den: 1}
	for mIdx := range s.MeasureMap {
		var err error
		writtenTotal, err = writtenTotal.Add(s.EffectiveCapacity(mIdx))
		if err != nil {
			t.Fatalf("%s: writtenTotal.Add(m%d): %v", id, mIdx, err)
		}
	}
	if wantSteps, repeated := expectedRepeatedSteps[id]; repeated {
		if len(plan.MeasureSpans) != wantSteps {
			t.Fatalf("%s: MeasureSpans len=%d want unrolled %d", id, len(plan.MeasureSpans), wantSteps)
		}
		if plan.TotalDurationBeat.Cmp(writtenTotal) <= 0 {
			t.Fatalf("%s: TotalDurationBeat=%s must exceed written bar sum %s", id, plan.TotalDurationBeat, writtenTotal)
		}
	} else {
		if !plan.TotalDurationBeat.Equal(writtenTotal) {
			t.Fatalf("%s: TotalDurationBeat=%s want written bar sum %s", id, plan.TotalDurationBeat, writtenTotal)
		}
		if len(plan.MeasureSpans) != len(s.MeasureMap) {
			t.Fatalf("%s: MeasureSpans len=%d want %d", id, len(plan.MeasureSpans), len(s.MeasureMap))
		}
	}
	cur := 0.0
	for i, ms := range plan.MeasureSpans {
		if ms.MeasureIndex != i {
			t.Fatalf("%s: MeasureSpan[%d].MeasureIndex=%d want sequential %d", id, i, ms.MeasureIndex, i)
		}
		if math.Abs(ms.StartSec-cur) > eps {
			t.Fatalf("%s: MeasureSpan[%d] gap start=%.6f want %.6f", id, i, ms.StartSec, cur)
		}
		cur = ms.StartSec + ms.DurationSec
	}
	if math.Abs(cur-plan.TotalDurationSec) > eps {
		t.Fatalf("%s: MeasureSpans end=%.6f != TotalDurationSec=%.6f", id, cur, plan.TotalDurationSec)
	}
	prevStart := -1.0
	for i, ev := range plan.Events {
		if ev.StartSec < -eps || ev.DurationSec <= 0 {
			t.Fatalf("%s: TimedEvent[%d] invalid timing start=%.6f dur=%.6f", id, i, ev.StartSec, ev.DurationSec)
		}
		if ev.StartSec+ev.DurationSec > plan.TotalDurationSec+eps {
			t.Fatalf("%s: TimedEvent[%d] exceeds TotalDurationSec (%.6f > %.6f)", id, i, ev.StartSec+ev.DurationSec, plan.TotalDurationSec)
		}
		if ev.StartSec+eps < prevStart {
			t.Fatalf("%s: TimedEvent[%d] non-monotonic startSec=%.6f < %.6f", id, i, ev.StartSec, prevStart)
		}
		prevStart = ev.StartSec
		if ev.Velocity < 1 || ev.Velocity > 127 || ev.EndVelocity < 1 || ev.EndVelocity > 127 {
			t.Fatalf("%s: TimedEvent[%d] velocity out of [1..127]: %d/%d", id, i, ev.Velocity, ev.EndVelocity)
		}
	}
	byStaff := make(map[string][]playback.PlayheadSpan)
	for i, ps := range plan.PlayheadSpans {
		if ps.DurationBeat.IsZero() {
			t.Fatalf("%s: PlayheadSpan[%d] (%s) has zero metric duration", id, i, ps.EventID)
		}
		if ps.StartSec+ps.DurationSec > plan.TotalDurationSec+eps {
			t.Fatalf("%s: PlayheadSpan[%d] exceeds TotalDurationSec (%.6f > %.6f)", id, i, ps.StartSec+ps.DurationSec, plan.TotalDurationSec)
		}
		byStaff[ps.StaffID] = append(byStaff[ps.StaffID], ps)
	}
	for staffID, spans := range byStaff {
		curStaff := 0.0
		for i, ps := range spans {
			if math.Abs(ps.StartSec-curStaff) > eps && ps.StartSec > curStaff {
				t.Fatalf("%s: staff %s PlayheadSpan[%d] gap start=%.6f > %.6f", id, staffID, i, ps.StartSec, curStaff)
			}
			if ps.StartSec+ps.DurationSec > curStaff {
				curStaff = ps.StartSec + ps.DurationSec
			}
		}
		if math.Abs(curStaff-plan.TotalDurationSec) > eps {
			t.Fatalf("%s: staff %s PlayheadSpans end=%.6f != TotalDurationSec=%.6f", id, staffID, curStaff, plan.TotalDurationSec)
		}
	}
}

func countCorpusGraceAndTuplets(s *score.Score) (graces, tupletNotes, tupletRests int) {
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, e := range v.Events {
						if e.IsGrace() {
							graces++
						}
						if e.Tuplet != nil {
							if e.IsRest() {
								tupletRests++
							} else {
								tupletNotes++
							}
						}
					}
				}
			}
		}
	}
	return graces, tupletNotes, tupletRests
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
			assertCorpusRoles(t, tc.ID, "initial import", imp.Score)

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
			validatePlaybackPlanInvariants(t, tc.ID, imp.Score, plan)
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
			assertCorpusRoles(t, tc.ID, "round-trip re-import", rt.Score)
			for i := range imp.Score.Parts {
				if !rt.Score.Parts[i].Transpose.Equal(imp.Score.Parts[i].Transpose) {
					t.Fatalf("%s: part[%d] transpose drift: orig=%+v rt=%+v", tc.ID, i, imp.Score.Parts[i].Transpose, rt.Score.Parts[i].Transpose)
				}
			}
			for mIdx := range imp.Score.MeasureMap {
				origKS := imp.Score.MeasureMap[mIdx].KeySignature
				rtKS := rt.Score.MeasureMap[mIdx].KeySignature
				if (origKS == nil) != (rtKS == nil) || (origKS != nil && *origKS != *rtKS) {
					t.Fatalf("%s: bar %d concert key drift: orig=%+v rt=%+v", tc.ID, mIdx+1, origKS, rtKS)
				}
			}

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
			origA, origF, origRF, origO := countCorpusExpressions(imp.Score)
			rtA, rtF, rtRF, rtO := countCorpusExpressions(rt.Score)
			if origA != rtA || origF != rtF || origRF != rtRF || origO != rtO {
				t.Fatalf("%s: expression round-trip drift: orig=(%d,%d,%d,%d) rt=(%d,%d,%d,%d)",
					tc.ID, origA, origF, origRF, origO, rtA, rtF, rtRF, rtO)
			}
			origG, origTN, origTR := countCorpusGraceAndTuplets(imp.Score)
			rtG, rtTN, rtTR := countCorpusGraceAndTuplets(rt.Score)
			if origG != rtG || origTN != rtTN || origTR != rtTR {
				t.Fatalf("%s: grace/tuplet round-trip drift: orig=(%d,%d,%d) rt=(%d,%d,%d)",
					tc.ID, origG, origTN, origTR, rtG, rtTN, rtTR)
			}
			origReps, origStyles, origVoltas := countCorpusBarlinesAndVoltas(imp.Score)
			rtReps, rtStyles, rtVoltas := countCorpusBarlinesAndVoltas(rt.Score)
			if origReps != rtReps || origStyles != rtStyles || origVoltas != rtVoltas {
				t.Fatalf("%s: barline/volta round-trip drift: orig=(rep=%d,sty=%d,vol=%d) rt=(rep=%d,sty=%d,vol=%d)",
					tc.ID, origReps, origStyles, origVoltas, rtReps, rtStyles, rtVoltas)
			}
			switch tc.ID {
			case "bach-bwv10.7":
				if origF != 16 {
					t.Fatalf("bach-bwv10.7: expected 16 fermatas, got %d", origF)
				}
			case "bach-bwv101.7":
				if origF != 24 || len(imp.Warnings) != 0 {
					t.Fatalf("bach-bwv101.7: expected 24 fermatas and 0 warnings, got f=%d warnings=%+v", origF, imp.Warnings)
				}
			case "mozart-k545-mvt1-expo":
				if origO != 1 || len(imp.Warnings) != 0 {
					t.Fatalf("mozart-k545-mvt1-expo: expected 1 ornament and 0 warnings, got o=%d warnings=%+v", origO, imp.Warnings)
				}
			case "weber-concertino-clarinet":
				if origRF < 2 || origG != 34 || origTR != 3 {
					t.Fatalf("weber-concertino-clarinet: expected rf>=2 graces=34 tupletRests=3, got rf=%d g=%d tr=%d", origRF, origG, origTR)
				}
				wantTr := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
				if !imp.Score.Parts[0].Transpose.Equal(wantTr) {
					t.Fatalf("weber P1 transpose = %+v, want %+v", imp.Score.Parts[0].Transpose, wantTr)
				}
				if got := imp.Score.MeasureMap[0].KeySignature; got == nil || got.Fifths != -3 {
					t.Fatalf("weber bar 1 concert key = %+v, want -3", got)
				}
				if got := imp.Score.ActivePartKeySignature(0, 0).Fifths; got != -1 {
					t.Fatalf("weber P1 written key fifths = %d, want -1", got)
				}
				p1ID, p2ID := string(imp.Score.Parts[0].PartID), string(imp.Score.Parts[1].PartID)
				sawP1, sawP2 := false, false
				for _, ev := range plan.Events {
					if ev.PartID == p1ID {
						sawP1 = true
						if ev.Instrument != playback.InstrumentWoodwind {
							t.Fatalf("weber P1 instrument = %q, want woodwind", ev.Instrument)
						}
					} else if ev.PartID == p2ID {
						sawP2 = true
						if ev.Instrument != playback.InstrumentPiano {
							t.Fatalf("weber P2 instrument = %q, want piano", ev.Instrument)
						}
					}
				}
				if !sawP1 || !sawP2 {
					t.Fatalf("weber plan missing P1 (%v) or P2 (%v) events", sawP1, sawP2)
				}
			case "corelli-op3no1-grave":
				p3ID := string(imp.Score.Parts[2].PartID)
				for _, ev := range plan.Events {
					if ev.PartID == p3ID && ev.Instrument != playback.InstrumentOrgan {
						t.Fatalf("corelli P3 instrument = %q, want organ", ev.Instrument)
					}
				}
			case "bach-bwv1.6":
				p1ID := string(imp.Score.Parts[0].PartID)
				for _, ev := range plan.Events {
					if ev.PartID == p1ID && ev.Instrument != playback.InstrumentBrass {
						t.Fatalf("bach-bwv1.6 P1 instrument = %q, want brass", ev.Instrument)
					}
				}
			case "mozart-k155-mvt1":
				for _, ev := range plan.Events {
					if ev.Instrument != playback.InstrumentStrings {
						t.Fatalf("%s instrument = %q, want strings", tc.ID, ev.Instrument)
					}
				}
			case "haydn-op74no1-mvt3":
				for _, ev := range plan.Events {
					if ev.Instrument != playback.InstrumentStrings {
						t.Fatalf("%s instrument = %q, want strings", tc.ID, ev.Instrument)
					}
				}
				if origG != 30 {
					t.Fatalf("haydn-op74no1-mvt3: expected 30 grace notes, got %d", origG)
				}
				if imp.Score.MeasureMap[73].Volta == nil || imp.Score.MeasureMap[74].Volta == nil {
					t.Fatalf("haydn-op74no1-mvt3: expected normalized 1st ending idx=73 and open 2nd ending idx=74")
				}
			case "mozart-k458-mvt2":
				for _, ev := range plan.Events {
					if ev.Instrument != playback.InstrumentStrings {
						t.Fatalf("%s instrument = %q, want strings", tc.ID, ev.Instrument)
					}
				}
				for _, idx := range []int{37, 61} {
					v1, v2 := imp.Score.MeasureMap[idx].Volta, imp.Score.MeasureMap[idx+1].Volta
					if v1 == nil || v2 == nil || len(v1.Numbers) != 1 || v1.Numbers[0] != 1 || !v2.OpenRight {
						t.Fatalf("mozart-k458-mvt2: expected normalized volta pair at idx=%d/%d, got %+v / %+v", idx, idx+1, v1, v2)
					}
				}
			case "schumann-op41no1-mvt2":
				for _, ev := range plan.Events {
					if ev.Instrument != playback.InstrumentStrings {
						t.Fatalf("%s instrument = %q, want strings", tc.ID, ev.Instrument)
					}
				}
				v48 := imp.Score.MeasureMap[47].Volta
				v52 := imp.Score.MeasureMap[51].Volta
				if v48 == nil || v52 == nil || !v52.OpenRight {
					t.Fatalf("schumann-op41no1-mvt2: expected m48-51 1st ending and open m52 2nd ending")
				}
				for i := 48; i <= 50; i++ {
					if imp.Score.MeasureMap[i].Volta == nil || imp.Score.MeasureMap[i].Volta.GroupID != v48.GroupID {
						t.Fatalf("schumann-op41no1-mvt2: m%d volta group mismatch", i+1)
					}
				}
				assertSchumannJumpSafeTies(t, imp.Score, plan)
			case "joplin-maple-leaf-rag":
				if origReps != 8 || imp.Score.MeasureMap[17].Volta != nil {
					t.Fatalf("joplin-maple-leaf-rag: expected 8 repeats and nil volta on idx=17, got reps=%d v17=%+v", origReps, imp.Score.MeasureMap[17].Volta)
				}
				if imp.Score.MeasureMap[67].BarlineRight != score.BarlineDouble || imp.Score.MeasureMap[84].BarlineRight != score.BarlineFinal {
					t.Fatalf("joplin-maple-leaf-rag: expected double on idx=67 and final on idx=84")
				}
			}
			t.Logf("parts=%d bars=%d steps=%d tones=%d/%d staff2Dirs=%d chordLyrics=%d expr=(a=%d,f=%d,rf=%d,o=%d) gt=(g=%d,tn=%d,tr=%d) rv=(r=%d,s=%d,v=%d) maxSimul=%d",
				origParts, origBars, len(plan.MeasureSpans), rtTones, origTones, origStaff2Dirs, origChordLyrics, origA, origF, origRF, origO, origG, origTN, origTR, origReps, origStyles, origVoltas, maxSimulStaffOnset(plan))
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
