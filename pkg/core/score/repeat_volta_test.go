package score

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
)

func newTestScoreWithMeasures(t *testing.T, n int) *Score {
	t.Helper()
	s := NewDefault()
	for len(s.MeasureMap) < n {
		next, _, _, _, _, err := s.Apply(AppendMeasureCommand{})
		if err != nil {
			t.Fatalf("append measure: %v", err)
		}
		s = next
	}
	if len(s.MeasureMap) > n {
		s = s.Clone()
		for len(s.MeasureMap) > n {
			next, _, _, _, _, err := s.Apply(DeleteMeasureCommand{MeasureID: s.MeasureMap[len(s.MeasureMap)-1].MeasureID})
			if err != nil {
				t.Fatalf("delete measure: %v", err)
			}
			s = next
		}
	}
	return s
}

func TestMeasureMetaRepeatVoltaJSONRoundTrip(t *testing.T) {
	// F-01A: orthogonal barlines, repeatTimes: 3, grouped volta across valid styles.
	s := newTestScoreWithMeasures(t, 4)
	s.MeasureMap[0].BarlineLeft = BarlineRepeatStart
	s.MeasureMap[0].BarlineRight = BarlineDouble
	s.MeasureMap[1].BarlineLeft = BarlineDouble
	s.MeasureMap[1].BarlineRight = BarlineRepeatEnd
	s.MeasureMap[1].RepeatTimes = 3
	s.MeasureMap[1].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1., 2.", OpenRight: false}
	s.MeasureMap[2].BarlineRight = BarlineRepeatBoth
	s.MeasureMap[2].RepeatTimes = 2
	s.MeasureMap[2].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1., 2.", OpenRight: false}
	s.MeasureMap[3].BarlineRight = BarlineFinal
	s.MeasureMap[3].Volta = &VoltaMeta{GroupID: "vol_2", Numbers: []int{3}, Text: "3.", OpenRight: true}

	if err := s.Validate(); err != nil {
		t.Fatalf("expected valid score, got: %v", err)
	}
	if !s.MeasureMap[0].HasRepeatOrVolta() {
		t.Fatalf("expected HasRepeatOrVolta() == true on m[0]")
	}
	if !s.MeasureMap[1].Volta.ContainsPass(2) || s.MeasureMap[1].Volta.ContainsPass(3) {
		t.Fatalf("ContainsPass mismatch")
	}
	if got := s.MeasureMap[1].Volta.MaxNumber(); got != 2 {
		t.Fatalf("MaxNumber = %d, want 2", got)
	}

	raw, err := EncodeJSON(s)
	if err != nil {
		t.Fatalf("EncodeJSON: %v", err)
	}
	decoded, err := DecodeJSON(raw)
	if err != nil {
		t.Fatalf("DecodeJSON: %v", err)
	}
	for i := range s.MeasureMap {
		if !measureMetaEqual(s.MeasureMap[i], decoded.MeasureMap[i]) {
			t.Fatalf("measure %d mismatch after round-trip", i)
		}
	}

	// F-01B: 4-bar closed 1st ending + 1-bar open 2nd ending.
	s2 := newTestScoreWithMeasures(t, 5)
	v1 := VoltaMeta{GroupID: "vol_m48_m51", Numbers: []int{1}, Text: "1.", OpenRight: false}
	for i := 0; i < 4; i++ {
		s2.MeasureMap[i].Volta = v1.Clone()
	}
	s2.MeasureMap[3].BarlineRight = BarlineRepeatEnd
	s2.MeasureMap[4].Volta = &VoltaMeta{GroupID: "vol_m52", Numbers: []int{2}, Text: "2.", OpenRight: true}
	if err := s2.Validate(); err != nil {
		t.Fatalf("F-01B score should validate, got: %v", err)
	}
}

func TestMeasureMetaRepeatVoltaLegacyJSONOmitEmpty(t *testing.T) {
	// F-01C (JSON): legacy scores omit all repeat/volta fields byte-identically.
	s := NewDefault()
	raw, err := EncodeJSON(s)
	if err != nil {
		t.Fatalf("EncodeJSON: %v", err)
	}
	for _, forbidden := range []string{`"barlineLeft"`, `"barlineRight"`, `"repeatTimes"`, `"volta"`} {
		if strings.Contains(string(raw), forbidden) {
			t.Fatalf("legacy JSON must omit %s, got:\n%s", forbidden, raw)
		}
	}
	decoded, err := DecodeJSON(raw)
	if err != nil {
		t.Fatalf("DecodeJSON: %v", err)
	}
	reencoded, err := EncodeJSON(decoded)
	if err != nil {
		t.Fatalf("re-EncodeJSON: %v", err)
	}
	if !bytes.Equal(raw, reencoded) {
		t.Fatalf("legacy JSON not byte-identical after round-trip")
	}
	if decoded.MeasureMap[0].HasRepeatOrVolta() {
		t.Fatalf("legacy measure should have HasRepeatOrVolta() == false")
	}
}

func TestHeaderSpecRepeatVoltaValidation(t *testing.T) {
	cases := []struct {
		name  string
		setup func(s *Score)
	}{
		{"F-01N1 left final", func(s *Score) { s.MeasureMap[0].BarlineLeft = BarlineFinal }},
		{"F-01N1 left repeat-end", func(s *Score) { s.MeasureMap[0].BarlineLeft = BarlineRepeatEnd }},
		{"F-01N1 left repeat-both", func(s *Score) { s.MeasureMap[0].BarlineLeft = BarlineRepeatBoth }},
		{"F-01N1 left unknown", func(s *Score) { s.MeasureMap[0].BarlineLeft = "bogus" }},
		{"F-01N2 right repeat-start", func(s *Score) { s.MeasureMap[0].BarlineRight = BarlineRepeatStart }},
		{"F-01N2 right unknown", func(s *Score) { s.MeasureMap[0].BarlineRight = "bogus" }},
		{"F-01N3 repeatTimes on regular", func(s *Score) { s.MeasureMap[0].RepeatTimes = 2 }},
		{"F-01N3 repeatTimes on double", func(s *Score) {
			s.MeasureMap[0].BarlineRight = BarlineDouble
			s.MeasureMap[0].RepeatTimes = 3
		}},
		{"F-01N3 repeatTimes on final", func(s *Score) {
			s.MeasureMap[0].BarlineRight = BarlineFinal
			s.MeasureMap[0].RepeatTimes = 2
		}},
		{"F-01N4 repeatTimes 1", func(s *Score) {
			s.MeasureMap[0].BarlineRight = BarlineRepeatEnd
			s.MeasureMap[0].RepeatTimes = 1
		}},
		{"F-01N4 repeatTimes -1", func(s *Score) {
			s.MeasureMap[0].BarlineRight = BarlineRepeatEnd
			s.MeasureMap[0].RepeatTimes = -1
		}},
		{"F-01N4 repeatTimes 17", func(s *Score) {
			s.MeasureMap[0].BarlineRight = BarlineRepeatEnd
			s.MeasureMap[0].RepeatTimes = 17
		}},
		{"F-01N5 empty groupId", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "  ", Numbers: []int{1}}
		}},
		{"F-01N5 empty numbers", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: nil}
		}},
		{"F-01N5 number out of range 0", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{0}}
		}},
		{"F-01N5 number out of range 17", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{17}}
		}},
		{"F-01N5 unsorted numbers", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{2, 1}}
		}},
		{"F-01N5 duplicate numbers", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1, 1}}
		}},
		{"F-01N6 non-contiguous groupId", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1}}
			s.MeasureMap[2].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1}}
		}},
		{"F-01N6 mismatched numbers in group", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1}}
			s.MeasureMap[1].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{2}}
		}},
		{"F-01N6 mismatched text in group", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1}, Text: "1."}
			s.MeasureMap[1].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1}, Text: "1a."}
		}},
		{"F-01N6 mismatched openRight in group", func(s *Score) {
			s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1}, OpenRight: false}
			s.MeasureMap[1].Volta = &VoltaMeta{GroupID: "v1", Numbers: []int{1}, OpenRight: true}
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := newTestScoreWithMeasures(t, 3)
			tc.setup(s)
			err := (HeaderSpec{}).IsSatisfiedBy(s)
			if err == nil {
				t.Fatalf("expected error for %s, got nil", tc.name)
			}
			de, ok := err.(*DomainError)
			if !ok || de.Code != ErrInvalidScore {
				t.Fatalf("expected ErrInvalidScore, got %T (%v)", err, err)
			}
		})
	}
}

func TestVoltaMetaCloneIsolation(t *testing.T) {
	// F-02A: mutating cloned.Volta.Numbers[0] must not mutate original.
	orig := MeasureMeta{
		MeasureID: "m_1",
		Index:     0,
		Volta:     &VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1., 2.", OpenRight: false},
	}
	cloned := orig.Clone()
	cloned.Volta.Numbers[0] = 9
	cloned.Volta.Text = "changed"
	if orig.Volta.Numbers[0] != 1 || orig.Volta.Text != "1., 2." {
		t.Fatalf("clone aliased original: %+v", orig.Volta)
	}
	var nilVolta *VoltaMeta
	if nilVolta.Clone() != nil {
		t.Fatalf("nil Clone must return nil")
	}
	if !nilVolta.Equal(nil) || nilVolta.Equal(orig.Volta) || orig.Volta.Equal(nil) {
		t.Fatalf("nil-safe Equal failed")
	}
	if nilVolta.ContainsPass(1) || nilVolta.MaxNumber() != 0 {
		t.Fatalf("nil-safe helper failed")
	}
	// Ensure JSON schema keys match 05a Section 4.2.
	b, err := json.Marshal(orig)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	for _, want := range []string{`"groupId":"vol_1"`, `"numbers":[1,2]`, `"text":"1., 2."`} {
		if !strings.Contains(string(b), want) {
			t.Fatalf("expected %s in %s", want, b)
		}
	}
}

func TestMeasureMetaEqualRepeatVoltaDiff(t *testing.T) {
	// F-02B & F-02N3: detect deltas in all 4 fields with nil-safety.
	base := MeasureMeta{MeasureID: "m_1", Index: 0}
	cases := []struct {
		name   string
		mutate func(m *MeasureMeta)
	}{
		{"barlineLeft", func(m *MeasureMeta) { m.BarlineLeft = BarlineRepeatStart }},
		{"barlineRight", func(m *MeasureMeta) { m.BarlineRight = BarlineRepeatEnd }},
		{"repeatTimes", func(m *MeasureMeta) { m.RepeatTimes = 3 }},
		{"volta nil vs non-nil", func(m *MeasureMeta) { m.Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1}} }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			other := base.Clone()
			tc.mutate(&other)
			if measureMetaEqual(base, other) {
				t.Fatalf("expected measureMetaEqual == false for %s", tc.name)
			}
			if measureMetaEqual(other, base) {
				t.Fatalf("expected measureMetaEqual == false (symmetric) for %s", tc.name)
			}
		})
	}

	vBase := MeasureMeta{
		MeasureID: "m_1",
		Index:     0,
		Volta:     &VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1., 2.", OpenRight: false},
	}
	vCases := []struct {
		name   string
		mutate func(v *VoltaMeta)
	}{
		{"groupId", func(v *VoltaMeta) { v.GroupID = "vol_2" }},
		{"numbers", func(v *VoltaMeta) { v.Numbers = []int{1, 3} }},
		{"text", func(v *VoltaMeta) { v.Text = "1-2" }},
		{"openRight", func(v *VoltaMeta) { v.OpenRight = true }},
	}
	for _, tc := range vCases {
		t.Run("volta_"+tc.name, func(t *testing.T) {
			other := vBase.Clone()
			tc.mutate(other.Volta)
			if measureMetaEqual(vBase, other) {
				t.Fatalf("expected measureMetaEqual == false for volta %s", tc.name)
			}
		})
	}

	// buildDiffPatch captures barline/repeat/volta delta in Touched.
	sBefore := newTestScoreWithMeasures(t, 2)
	sAfter := sBefore.Clone()
	sAfter.MeasureMap[1].BarlineRight = BarlineRepeatEnd
	sAfter.MeasureMap[1].RepeatTimes = 3
	sAfter.MeasureMap[1].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1}}
	patch := buildDiffPatch(sBefore, sAfter)
	if len(patch.Touched) == 0 {
		t.Fatalf("expected buildDiffPatch to emit touched entries for repeat/volta change")
	}
}

func TestAppendMeasureVoltaContiguity(t *testing.T) {
	// F-02C: inserting inside a 2-bar volta inherits a deep copy of Volta.
	s := newTestScoreWithMeasures(t, 3)
	s.MeasureMap[0].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1}, Text: "1."}
	s.MeasureMap[1].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1}, Text: "1."}

	beforeJSON, _ := EncodeJSON(s)
	next, patch, _, _, changed, err := s.Apply(AppendMeasureCommand{AfterMeasureID: s.MeasureMap[0].MeasureID})
	if err != nil || !changed {
		t.Fatalf("append inside volta failed: changed=%v err=%v", changed, err)
	}
	if len(next.MeasureMap) != 4 {
		t.Fatalf("expected 4 measures, got %d", len(next.MeasureMap))
	}
	if next.MeasureMap[1].Volta == nil || next.MeasureMap[1].Volta.GroupID != "vol_1" {
		t.Fatalf("inserted bar inside volta must inherit vol_1, got %+v", next.MeasureMap[1].Volta)
	}
	// Ensure no slice aliasing between neighbor and inserted bar.
	next.MeasureMap[1].Volta.Numbers[0] = 9
	if next.MeasureMap[0].Volta.Numbers[0] != 1 {
		t.Fatalf("inherited volta aliased left neighbor")
	}
	next.MeasureMap[1].Volta.Numbers[0] = 1
	if err := next.Validate(); err != nil {
		t.Fatalf("score after insert inside volta invalid: %v", err)
	}
	rev := patch.ApplyReverse(next)
	revJSON, _ := EncodeJSON(rev)
	if !bytes.Equal(beforeJSON, revJSON) {
		t.Fatalf("undo of insert inside volta not byte-identical")
	}

	// F-02N1: inserting at the outer boundary of a volta leaves Volta == nil.
	edge, _, _, _, _, err := s.Apply(AppendMeasureCommand{AfterMeasureID: s.MeasureMap[1].MeasureID})
	if err != nil {
		t.Fatalf("append at volta edge failed: %v", err)
	}
	if edge.MeasureMap[2].Volta != nil {
		t.Fatalf("expected nil volta when inserting at outer edge, got %+v", edge.MeasureMap[2].Volta)
	}
}

func TestDeleteMeasureVoltaContiguity(t *testing.T) {
	// F-02C: deleting a middle bar of a 3-bar volta leaves remaining 2 bars contiguous.
	s := newTestScoreWithMeasures(t, 4)
	for i := 0; i < 3; i++ {
		s.MeasureMap[i].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1}, Text: "1."}
	}
	s.MeasureMap[3].Volta = &VoltaMeta{GroupID: "vol_2", Numbers: []int{2}, Text: "2.", OpenRight: true}

	beforeJSON, _ := EncodeJSON(s)
	next, patch, _, _, changed, err := s.Apply(DeleteMeasureCommand{MeasureID: s.MeasureMap[1].MeasureID})
	if err != nil || !changed {
		t.Fatalf("delete middle bar failed: changed=%v err=%v", changed, err)
	}
	if len(next.MeasureMap) != 3 {
		t.Fatalf("expected 3 measures, got %d", len(next.MeasureMap))
	}
	if next.MeasureMap[0].Volta.GroupID != "vol_1" || next.MeasureMap[1].Volta.GroupID != "vol_1" {
		t.Fatalf("remaining bars should stay in vol_1")
	}
	rev := patch.ApplyReverse(next)
	revJSON, _ := EncodeJSON(rev)
	if !bytes.Equal(beforeJSON, revJSON) {
		t.Fatalf("undo of delete inside volta not byte-identical")
	}

	// F-02N2: deleting sole bar of vol_2 removes group cleanly.
	afterSole, _, _, _, _, err := next.Apply(DeleteMeasureCommand{MeasureID: next.MeasureMap[2].MeasureID})
	if err != nil {
		t.Fatalf("delete sole volta bar failed: %v", err)
	}
	for _, mm := range afterSole.MeasureMap {
		if mm.Volta != nil && mm.Volta.GroupID == "vol_2" {
			t.Fatalf("vol_2 should have been removed cleanly")
		}
	}
}
