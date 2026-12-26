package musicxml_test

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func importCorpusFile(t *testing.T, relPath string) musicxml.ImportResult {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", relPath))
	if err != nil {
		t.Fatalf("read %s: %v", relPath, err)
	}
	res, err := (musicxml.MusicXMLCodec{}).Import(raw)
	if err != nil {
		t.Fatalf("import %s: %v", relPath, err)
	}
	return res
}

func assertNoRepeatOrEndingWarnings(t *testing.T, label string, ws []musicxml.Warning) {
	t.Helper()
	for _, w := range ws {
		if w.Code == musicxml.WarnUnsupportedElement && (w.Element == "repeat" || w.Element == "ending") {
			t.Fatalf("%s: unexpected warning %+v", label, w)
		}
	}
}

func countBarlinesAndRepeats(s *score.Score) (repeats, barlineStyles int) {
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
	}
	return repeats, barlineStyles
}

func TestBarlineAndVoltaImportCorpus(t *testing.T) {
	t.Run("F-06A exact corpus repeat counts and zero repeat/ending warnings", func(t *testing.T) {
		cases := []struct {
			id      string
			path    string
			repeats int
		}{
			{"verdi-la-donna-e-mobile", "testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl", 1},
			{"mozart-k458-mvt2", "testdata/corpus/chamber/mozart-k458-mvt2.mxl", 5},
			{"haydn-op74no1-mvt3", "testdata/corpus/chamber/haydn-op74no1-mvt3.mxl", 6},
			{"schumann-op41no1-mvt2", "testdata/corpus/chamber/schumann-op41no1-mvt2.mxl", 3},
			{"joplin-maple-leaf-rag", "testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl", 8},
		}
		totalRepeats := 0
		for _, tc := range cases {
			res := importCorpusFile(t, tc.path)
			assertNoRepeatOrEndingWarnings(t, tc.id, res.Warnings)
			if err := res.Score.Validate(); err != nil {
				t.Fatalf("%s: invalid imported score: %v", tc.id, err)
			}
			reps, _ := countBarlinesAndRepeats(res.Score)
			if reps != tc.repeats {
				t.Fatalf("%s: got %d repeats, want %d", tc.id, reps, tc.repeats)
			}
			totalRepeats += reps
		}
		if totalRepeats != 23 {
			t.Fatalf("total repeats = %d, want 23", totalRepeats)
		}
	})

	t.Run("F-06B schumann multi-bar volta m48-51 and open m52", func(t *testing.T) {
		res := importCorpusFile(t, "testdata/corpus/chamber/schumann-op41no1-mvt2.mxl")
		assertNoRepeatOrEndingWarnings(t, "schumann", res.Warnings)
		mm := res.Score.MeasureMap
		v48 := mm[47].Volta
		if v48 == nil || v48.GroupID == "" || !reflect.DeepEqual(v48.Numbers, []int{1}) || v48.OpenRight {
			t.Fatalf("m48 volta mismatch: %+v", v48)
		}
		for idx := 48; idx <= 50; idx++ {
			v := mm[idx].Volta
			if v == nil || v.GroupID != v48.GroupID || !reflect.DeepEqual(v.Numbers, []int{1}) || v.OpenRight {
				t.Fatalf("m%d volta mismatch: got %+v, want group %s", idx+1, v, v48.GroupID)
			}
		}
		if mm[50].BarlineRight != score.BarlineRepeatEnd {
			t.Fatalf("m51 barlineRight=%q want %q", mm[50].BarlineRight, score.BarlineRepeatEnd)
		}
		v52 := mm[51].Volta
		if v52 == nil || !reflect.DeepEqual(v52.Numbers, []int{2}) || !v52.OpenRight {
			t.Fatalf("m52 volta mismatch: %+v", v52)
		}
		if mm[2].BarlineRight != score.BarlineDouble || mm[82].BarlineRight != score.BarlineFinal {
			t.Fatalf("expected double on m3 and final on m83, got m3=%q m83=%q", mm[2].BarlineRight, mm[82].BarlineRight)
		}
	})

	t.Run("F-06C joplin implicit 2nd ending and ending barlines", func(t *testing.T) {
		res := importCorpusFile(t, "testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl")
		assertNoRepeatOrEndingWarnings(t, "joplin", res.Warnings)
		mm := res.Score.MeasureMap
		if mm[17].Volta != nil {
			t.Fatalf("joplin idx=17 (implicit 2nd ending) must keep Volta==nil, got %+v", mm[17].Volta)
		}
		if mm[67].BarlineRight != score.BarlineDouble {
			t.Fatalf("joplin idx=67 (m67) barlineRight=%q want %q", mm[67].BarlineRight, score.BarlineDouble)
		}
		if mm[84].BarlineRight != score.BarlineFinal {
			t.Fatalf("joplin idx=84 (m84) barlineRight=%q want %q", mm[84].BarlineRight, score.BarlineFinal)
		}
	})

	t.Run("F-06D orphan stop repair on mozart m38/m62 and haydn m74", func(t *testing.T) {
		moz := importCorpusFile(t, "testdata/corpus/chamber/mozart-k458-mvt2.mxl")
		assertNoRepeatOrEndingWarnings(t, "mozart", moz.Warnings)
		for _, pair := range [][2]int{{37, 38}, {61, 62}} {
			v1 := moz.Score.MeasureMap[pair[0]].Volta
			v2 := moz.Score.MeasureMap[pair[1]].Volta
			if v1 == nil || !reflect.DeepEqual(v1.Numbers, []int{1}) || v1.OpenRight {
				t.Fatalf("mozart idx=%d expected normalized 1st ending, got %+v", pair[0], v1)
			}
			if v2 == nil || !reflect.DeepEqual(v2.Numbers, []int{2}) || !v2.OpenRight {
				t.Fatalf("mozart idx=%d expected open 2nd ending, got %+v", pair[1], v2)
			}
		}

		hay := importCorpusFile(t, "testdata/corpus/chamber/haydn-op74no1-mvt3.mxl")
		assertNoRepeatOrEndingWarnings(t, "haydn", hay.Warnings)
		v74 := hay.Score.MeasureMap[73].Volta
		v75 := hay.Score.MeasureMap[74].Volta
		if v74 == nil || !reflect.DeepEqual(v74.Numbers, []int{1}) || v74.OpenRight {
			t.Fatalf("haydn idx=73 expected normalized 1st ending, got %+v", v74)
		}
		if v75 == nil || !reflect.DeepEqual(v75.Numbers, []int{2}) || !v75.OpenRight {
			t.Fatalf("haydn idx=74 expected open 2nd ending, got %+v", v75)
		}
	})

	t.Run("F-05N1 handel D.S./Segno regression guard", func(t *testing.T) {
		res := importCorpusFile(t, "testdata/corpus/ensemble/handel-lascia-chio-pianga.mxl")
		assertNoRepeatOrEndingWarnings(t, "handel", res.Warnings)
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("handel invalid: %v", err)
		}
	})
}

func TestBarlineAndVoltaImportEdgeCases(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("F-06N1 mid-bar barline ignored cleanly", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><type>half</type><voice>1</voice></note>
      <barline location="middle"><bar-style>dashed</bar-style><repeat direction="backward"/></barline>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><type>half</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		assertNoRepeatOrEndingWarnings(t, "mid-bar", res.Warnings)
		mm := res.Score.MeasureMap[0]
		if mm.BarlineLeft != score.BarlineRegular || mm.BarlineRight != score.BarlineRegular {
			t.Fatalf("mid-bar barline should be ignored, got left=%q right=%q", mm.BarlineLeft, mm.BarlineRight)
		}
	})

	t.Run("F-06N2 unclosed ending start closes at backward repeat with OpenRight=true", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
    <measure number="2">
      <barline location="left"><ending number="1, 2" type="start">1., 2.</ending></barline>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice></note>
      <barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward" times="3"/></barline>
    </measure>
    <measure number="3">
      <barline location="left"><ending number="3" type="start"/></barline>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		assertNoRepeatOrEndingWarnings(t, "unclosed", res.Warnings)
		mm := res.Score.MeasureMap
		if mm[1].RepeatTimes != 3 {
			t.Fatalf("m2 RepeatTimes=%d want 3", mm[1].RepeatTimes)
		}
		if mm[1].Volta == nil || !mm[1].Volta.OpenRight || !reflect.DeepEqual(mm[1].Volta.Numbers, []int{1, 2}) || mm[1].Volta.Text != "1., 2." {
			t.Fatalf("m2 unclosed volta mismatch: %+v", mm[1].Volta)
		}
		if mm[2].Volta == nil || !mm[2].Volta.OpenRight || !reflect.DeepEqual(mm[2].Volta.Numbers, []int{3}) {
			t.Fatalf("m3 unclosed final volta mismatch: %+v", mm[2].Volta)
		}
	})

	t.Run("part-0 authority falls back to part 1 when part 0 has no barline", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1"><part-name>Soprano</part-name></score-part>
    <score-part id="P2"><part-name>Alto</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <barline location="left"><bar-style>light-light</bar-style></barline>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice></note>
      <barline location="right"><bar-style>light-heavy</bar-style></barline>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if res.Score.MeasureMap[0].BarlineLeft != score.BarlineDouble || res.Score.MeasureMap[0].BarlineRight != score.BarlineFinal {
			t.Fatalf("fallback barlines mismatch: left=%q right=%q", res.Score.MeasureMap[0].BarlineLeft, res.Score.MeasureMap[0].BarlineRight)
		}
	})
}

func TestBarlineAndVoltaExportAndRoundTrip(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("F-06E multi-part export, repeat-both split, repeatTimes=3, closed and open voltas", func(t *testing.T) {
		s, err := score.NewPreset(score.PresetSATBChoir, score.Config{
			Title:    "Multi-Part Repeats",
			Measures: 4,
			Tempo:    score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 100},
		})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		sess := session.NewFromScore(s)
		c4 := note.Pitch{Step: note.StepC, Octave: 4}
		for mIdx := 0; mIdx < 4; mIdx++ {
			vID := score.NodeID(s.Parts[0].Staves[0].Measures[mIdx].Voices[0].VoiceID)
			if _, err := sess.Dispatch(score.PutEventCommand{
				MeasureID: s.MeasureMap[mIdx].MeasureID,
				VoiceID:   vID,
				Offset:    measure.MustFraction(0, 1),
				Kind:      note.KindNote,
				Duration:  measure.MustFraction(1, 1),
				Pitch:     &c4,
			}); err != nil {
				t.Fatalf("PutEvent m%d: %v", mIdx, err)
			}
		}
		s = sess.Snapshot()
		// m0: repeat-start; m1: repeat-both (times=3) + closed multi-bar volta [1,2] starts m0..m1; m2: open volta [3]; m3: final
		s.MeasureMap[0].BarlineLeft = score.BarlineRepeatStart
		s.MeasureMap[1].BarlineRight = score.BarlineRepeatBoth
		s.MeasureMap[1].RepeatTimes = 3
		s.MeasureMap[0].Volta = &score.VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1 & 2.", OpenRight: false}
		s.MeasureMap[1].Volta = &score.VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1 & 2.", OpenRight: false}
		s.MeasureMap[2].Volta = &score.VoltaMeta{GroupID: "vol_2", Numbers: []int{3}, Text: "3.", OpenRight: true}
		s.MeasureMap[3].BarlineRight = score.BarlineFinal

		xmlBytes, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		xmlStr := string(xmlBytes)
		// Every part (4 SATB parts) must carry barlines.
		if got := strings.Count(xmlStr, `<repeat direction="forward"/>`); got != 8 {
			t.Fatalf("expected 8 forward repeats across 4 parts (m0 + split m2), got %d", got)
		}
		if got := strings.Count(xmlStr, `<repeat direction="backward" times="3"/>`); got != 4 {
			t.Fatalf("expected 4 backward repeats with times=3 across 4 parts, got %d", got)
		}
		if !strings.Contains(xmlStr, `<ending number="1,2" type="start">1 &amp; 2.</ending>`) {
			t.Fatalf("missing escaped volta start ending in exported XML:\n%s", xmlStr)
		}
		if !strings.Contains(xmlStr, `<ending number="3" type="discontinue"/>`) {
			t.Fatalf("missing open discontinue ending in exported XML:\n%s", xmlStr)
		}
		if strings.Count(xmlStr, `<bar-style>light-heavy</bar-style>`) < 8 {
			t.Fatalf("expected light-heavy on m1 and m3 across all 4 parts")
		}

		// Re-import and verify lossless repeat/volta metadata and 0 repeat/ending warnings.
		res, err := codec.Import(xmlBytes)
		if err != nil {
			t.Fatalf("Re-import failed: %v", err)
		}
		assertNoRepeatOrEndingWarnings(t, "multi-part round-trip", res.Warnings)
		mm := res.Score.MeasureMap
		if mm[0].BarlineLeft != score.BarlineRepeatStart || mm[1].BarlineRight != score.BarlineRepeatEnd || mm[1].RepeatTimes != 3 {
			t.Fatalf("repeat metadata drift: m0=%+v m1=%+v", mm[0], mm[1])
		}
		if mm[2].BarlineLeft != score.BarlineRepeatStart {
			t.Fatalf("repeat-both did not split forward repeat onto m2: %+v", mm[2])
		}
		if mm[0].Volta == nil || mm[1].Volta == nil || mm[0].Volta.GroupID != mm[1].Volta.GroupID || mm[0].Volta.Text != "1 & 2." || mm[0].Volta.OpenRight {
			t.Fatalf("closed multi-bar volta drift: m0=%+v m1=%+v", mm[0].Volta, mm[1].Volta)
		}
		if mm[2].Volta == nil || !mm[2].Volta.OpenRight || !reflect.DeepEqual(mm[2].Volta.Numbers, []int{3}) {
			t.Fatalf("open volta drift: m2=%+v", mm[2].Volta)
		}
		if mm[3].BarlineRight != score.BarlineFinal {
			t.Fatalf("final barline drift: m3=%q", mm[3].BarlineRight)
		}
	})

	t.Run("F-06N3 repeat-both on final measure exports without panic", func(t *testing.T) {
		s, err := score.NewPreset(score.PresetSingleMelody, score.Config{
			Title:    "Final Repeat Both",
			Measures: 1,
			Tempo:    score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
		})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		s.MeasureMap[0].BarlineRight = score.BarlineRepeatBoth
		xmlBytes, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		if !strings.Contains(string(xmlBytes), `<repeat direction="backward"/>`) {
			t.Fatalf("expected backward repeat on final bar, got:\n%s", string(xmlBytes))
		}
		res, err := codec.Import(xmlBytes)
		if err != nil {
			t.Fatalf("Re-import failed: %v", err)
		}
		if res.Score.MeasureMap[0].BarlineRight != score.BarlineRepeatEnd {
			t.Fatalf("expected BarlineRepeatEnd on re-import, got %q", res.Score.MeasureMap[0].BarlineRight)
		}
	})

	t.Run("F-06C joplin export does not fabricate bracket on implicit m18", func(t *testing.T) {
		orig := importCorpusFile(t, "testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl")
		xmlBytes, err := codec.Export(orig.Score)
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		rt, err := codec.Import(xmlBytes)
		if err != nil {
			t.Fatalf("Re-import failed: %v", err)
		}
		assertNoRepeatOrEndingWarnings(t, "joplin round-trip", rt.Warnings)
		if rt.Score.MeasureMap[17].Volta != nil {
			t.Fatalf("expected no fabricated volta on joplin idx=17 after round-trip, got %+v", rt.Score.MeasureMap[17].Volta)
		}
		origReps, origStyles := countBarlinesAndRepeats(orig.Score)
		rtReps, rtStyles := countBarlinesAndRepeats(rt.Score)
		if origReps != rtReps || origStyles != rtStyles {
			t.Fatalf("joplin barline/repeat drift: orig=(%d,%d) rt=(%d,%d)", origReps, origStyles, rtReps, rtStyles)
		}
	})
}
