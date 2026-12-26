package musicxml

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func hasExpressionWarning(ws []Warning) bool {
	for _, w := range ws {
		if w.Code != WarnUnsupportedElement {
			continue
		}
		switch w.Element {
		case "articulations", "fermata", "ornaments":
			return true
		}
	}
	return false
}

func countExpressions(s *score.Score) (artics, fermatas, restFermatas, ornaments int) {
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						artics += len(ev.Articulations)
						if ev.Fermata != nil {
							fermatas++
							if ev.IsRest() {
								restFermatas++
							}
						}
						ornaments += len(ev.Ornaments)
					}
				}
			}
		}
	}
	return artics, fermatas, restFermatas, ornaments
}

func TestExpressionImportMappingsAndMultipleNotations(t *testing.T) {
	raw := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>4</duration><voice>1</voice><type>quarter</type>
        <notations><articulations><staccato/><staccatissimo/><accent/></articulations></notations>
        <notations><articulations><strong-accent/><tenuto/><detached-legato/></articulations></notations>
        <notations><fermata type="upright">angled</fermata></notations>
        <notations><ornaments><trill-mark/><inverted-turn/><inverted-mordent/></ornaments></notations>
      </note>
      <note>
        <pitch><step>D</step><octave>4</octave></pitch>
        <duration>4</duration><voice>1</voice><type>quarter</type>
        <notations><fermata type="upright">square</fermata><ornaments><delayed-turn/></ornaments></notations>
      </note>
      <note>
        <pitch><step>E</step><octave>4</octave></pitch>
        <duration>4</duration><voice>1</voice><type>quarter</type>
        <notations><fermata/><ornaments><mordent/></ornaments></notations>
      </note>
      <note>
        <rest/>
        <duration>4</duration><voice>1</voice><type>quarter</type>
        <notations><fermata type="upright">normal</fermata><articulations><staccato/></articulations><ornaments><trill-mark/></ornaments></notations>
      </note>
    </measure>
  </part>
</score-partwise>`

	codec := MusicXMLCodec{}
	res, err := codec.Import([]byte(raw))
	if err != nil {
		t.Fatalf("Import failed: %v", err)
	}
	if len(res.Warnings) != 0 {
		t.Fatalf("expected 0 warnings, got %+v", res.Warnings)
	}
	evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(evs) != 4 {
		t.Fatalf("expected 4 events, got %d", len(evs))
	}

	wantArtics := []note.ArticulationKind{note.ArticStaccato, note.ArticAccent, note.ArticMarcato, note.ArticTenuto}
	if !reflect.DeepEqual(evs[0].Articulations, wantArtics) {
		t.Fatalf("ev0 articulations=%v, want %v", evs[0].Articulations, wantArtics)
	}
	if evs[0].Fermata == nil || *evs[0].Fermata != note.FermataAngled {
		t.Fatalf("ev0 fermata=%v, want angled", evs[0].Fermata)
	}
	wantOrns := []note.OrnamentKind{note.OrnamentTrill, note.OrnamentTurn, note.OrnamentMordent}
	if !reflect.DeepEqual(evs[0].Ornaments, wantOrns) {
		t.Fatalf("ev0 ornaments=%v, want %v", evs[0].Ornaments, wantOrns)
	}

	if evs[1].Fermata == nil || *evs[1].Fermata != note.FermataSquare {
		t.Fatalf("ev1 fermata=%v, want square", evs[1].Fermata)
	}
	if !reflect.DeepEqual(evs[1].Ornaments, []note.OrnamentKind{note.OrnamentTurn}) {
		t.Fatalf("ev1 ornaments=%v, want [turn]", evs[1].Ornaments)
	}

	if evs[2].Fermata == nil || *evs[2].Fermata != note.FermataNormal {
		t.Fatalf("ev2 fermata=%v, want normal", evs[2].Fermata)
	}
	if !reflect.DeepEqual(evs[2].Ornaments, []note.OrnamentKind{note.OrnamentMordent}) {
		t.Fatalf("ev2 ornaments=%v, want [mordent]", evs[2].Ornaments)
	}

	// Rest accepts fermata only; articulations/ornaments must be stripped.
	if !evs[3].IsRest() || evs[3].Fermata == nil || *evs[3].Fermata != note.FermataNormal {
		t.Fatalf("ev3 rest fermata lost: %+v", evs[3])
	}
	if len(evs[3].Articulations) != 0 || len(evs[3].Ornaments) != 0 {
		t.Fatalf("ev3 rest must drop articulations/ornaments: %+v", evs[3])
	}
}

func TestDuplicateStaccatoDedup(t *testing.T) {
	raw := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>16</duration><voice>1</voice><type>whole</type>
        <notations><articulations><staccato/><staccato/><staccatissimo/></articulations></notations>
      </note>
    </measure>
  </part>
</score-partwise>`

	codec := MusicXMLCodec{}
	res, err := codec.Import([]byte(raw))
	if err != nil {
		t.Fatalf("Import failed: %v", err)
	}
	ev := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !reflect.DeepEqual(ev.Articulations, []note.ArticulationKind{note.ArticStaccato}) {
		t.Fatalf("expected deduplicated [staccato], got %v", ev.Articulations)
	}
}

func TestChordExpressionMerge(t *testing.T) {
	raw := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>16</duration><voice>1</voice><type>whole</type>
        <notations><articulations><accent/></articulations></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>E</step><octave>4</octave></pitch>
        <duration>16</duration><voice>1</voice><type>whole</type>
        <notations><articulations><staccato/><accent/></articulations><fermata>square</fermata><ornaments><trill-mark/></ornaments></notations>
      </note>
      <note>
        <chord/>
        <pitch><step>G</step><octave>4</octave></pitch>
        <duration>16</duration><voice>1</voice><type>whole</type>
        <notations><fermata>angled</fermata><ornaments><mordent/></ornaments></notations>
      </note>
    </measure>
  </part>
</score-partwise>`

	codec := MusicXMLCodec{}
	res, err := codec.Import([]byte(raw))
	if err != nil {
		t.Fatalf("Import failed: %v", err)
	}
	ev := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !ev.IsChord() || len(ev.AllPitches()) != 3 {
		t.Fatalf("expected 3-tone chord, got %+v", ev)
	}
	wantArtics := []note.ArticulationKind{note.ArticStaccato, note.ArticAccent}
	if !reflect.DeepEqual(ev.Articulations, wantArtics) {
		t.Fatalf("chord articulations=%v, want %v", ev.Articulations, wantArtics)
	}
	if ev.Fermata == nil || *ev.Fermata != note.FermataSquare {
		t.Fatalf("chord fermata=%v, want square (first fermata wins)", ev.Fermata)
	}
	wantOrns := []note.OrnamentKind{note.OrnamentTrill, note.OrnamentMordent}
	if !reflect.DeepEqual(ev.Ornaments, wantOrns) {
		t.Fatalf("chord ornaments=%v, want %v", ev.Ornaments, wantOrns)
	}

	// F-06N2: primary tone export only (1 <articulations>, 1 <fermata>, 1 <ornaments> in XML)
	xmlBytes, err := codec.Export(res.Score)
	if err != nil {
		t.Fatalf("Export failed: %v", err)
	}
	xmlStr := string(xmlBytes)
	if c := strings.Count(xmlStr, "<articulations>"); c != 1 {
		t.Fatalf("expected 1 <articulations> on primary chord tone, got %d:\n%s", c, xmlStr)
	}
	if c := strings.Count(xmlStr, "<fermata"); c != 1 {
		t.Fatalf("expected 1 <fermata on primary chord tone, got %d:\n%s", c, xmlStr)
	}
	if c := strings.Count(xmlStr, "<ornaments>"); c != 1 {
		t.Fatalf("expected 1 <ornaments> on primary chord tone, got %d:\n%s", c, xmlStr)
	}
}

func TestNonCorpusNotationSubtagsIgnored(t *testing.T) {
	raw := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Clarinet</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>16</duration><voice>1</voice><type>whole</type>
        <notations>
          <articulations><breath-mark/><caesura/><spiccato/></articulations>
          <ornaments><wavy-line type="start"/><accidental-mark>sharp</accidental-mark><tremolo>2</tremolo><schleifer/></ornaments>
        </notations>
      </note>
    </measure>
  </part>
</score-partwise>`

	codec := MusicXMLCodec{}
	res, err := codec.Import([]byte(raw))
	if err != nil {
		t.Fatalf("Import failed: %v", err)
	}
	if len(res.Warnings) != 0 {
		t.Fatalf("expected 0 warnings for non-corpus sub-tags, got %+v", res.Warnings)
	}
	ev := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if ev.HasExpressions() {
		t.Fatalf("expected no mapped expressions, got %+v", ev)
	}
}

func TestRestFermataPinAndExportRoundTrip(t *testing.T) {
	raw := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Solo</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <rest/>
        <duration>8</duration><voice>1</voice><type>half</type>
        <notations><fermata type="upright">square</fermata></notations>
      </note>
      <note>
        <rest/>
        <duration>4</duration><voice>1</voice><type>quarter</type>
        <notations><fermata type="upright">angled</fermata></notations>
      </note>
      <note>
        <rest/>
        <duration>4</duration><voice>1</voice><type>quarter</type>
        <notations><fermata type="upright"/></notations>
      </note>
    </measure>
  </part>
</score-partwise>`

	codec := MusicXMLCodec{}
	res, err := codec.Import([]byte(raw))
	if err != nil {
		t.Fatalf("Import failed: %v", err)
	}
	evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(evs) != 3 {
		t.Fatalf("expected 3 pinned rest events, got %d", len(evs))
	}
	wantF := []note.FermataKind{note.FermataSquare, note.FermataAngled, note.FermataNormal}
	for i, w := range wantF {
		if !evs[i].IsRest() || evs[i].Fermata == nil || *evs[i].Fermata != w {
			t.Fatalf("ev[%d] fermata=%v, want %v", i, evs[i].Fermata, w)
		}
	}

	xmlBytes, err := codec.Export(res.Score)
	if err != nil {
		t.Fatalf("Export failed: %v", err)
	}
	xmlStr := string(xmlBytes)
	if !strings.Contains(xmlStr, `<fermata type="upright">square</fermata>`) ||
		!strings.Contains(xmlStr, `<fermata type="upright">angled</fermata>`) ||
		!strings.Contains(xmlStr, `<fermata type="upright"/>`) {
		t.Fatalf("exported XML missing expected rest fermata shapes:\n%s", xmlStr)
	}

	rt, err := codec.Import(xmlBytes)
	if err != nil {
		t.Fatalf("re-import failed: %v", err)
	}
	if len(rt.Warnings) != 0 {
		t.Fatalf("expected 0 warnings on rest fermata round-trip, got %+v", rt.Warnings)
	}
	rtEvs := rt.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(rtEvs) != 3 {
		t.Fatalf("expected 3 rest events after round-trip, got %d", len(rtEvs))
	}
	for i, w := range wantF {
		if !rtEvs[i].IsRest() || rtEvs[i].Fermata == nil || *rtEvs[i].Fermata != w {
			t.Fatalf("rt ev[%d] fermata=%v, want %v", i, rtEvs[i].Fermata, w)
		}
	}
}

func TestCorpusExpressionRoundTripFixtures(t *testing.T) {
	repoRoot := filepath.Join("..", "..", "..")
	codec := MusicXMLCodec{}

	cases := []struct {
		id               string
		relPath          string
		wantMinArtics    int
		wantFermatas     int
		wantRestFermatas int
		wantOrnaments    int
		zeroAllWarnings  bool
	}{
		{"haydn-op74no1-mvt3", "testdata/corpus/chamber/haydn-op74no1-mvt3.mxl", 1, 0, 0, 0, false},
		{"weber-concertino-clarinet", "testdata/corpus/ensemble/weber-concertino-clarinet.mxl", 1, 1, 2, 1, false},
		{"bach-bwv10.7", "testdata/corpus/choral/bach-bwv10.7.mxl", 0, 16, 0, 0, false},
		{"bach-bwv101.7", "testdata/corpus/choral/bach-bwv101.7.mxl", 0, 24, 0, 0, true},
		{"mozart-k545-mvt1-expo", "testdata/corpus/keyboard-vocal/mozart-k545-mvt1-expo.mxl", 0, 0, 0, 1, true},
	}

	for _, tc := range cases {
		t.Run(tc.id, func(t *testing.T) {
			raw, err := os.ReadFile(filepath.Join(repoRoot, tc.relPath))
			if err != nil {
				t.Fatalf("ReadFile %s: %v", tc.relPath, err)
			}
			imp, err := codec.Import(raw)
			if err != nil {
				t.Fatalf("Import %s: %v", tc.id, err)
			}
			if hasExpressionWarning(imp.Warnings) {
				t.Fatalf("%s initial import had expression warnings: %+v", tc.id, imp.Warnings)
			}
			if tc.zeroAllWarnings && len(imp.Warnings) != 0 {
				t.Fatalf("%s expected 0 warnings, got %+v", tc.id, imp.Warnings)
			}
			a1, f1, rf1, o1 := countExpressions(imp.Score)
			if a1 < tc.wantMinArtics || f1 < tc.wantFermatas || rf1 < tc.wantRestFermatas || o1 < tc.wantOrnaments {
				t.Fatalf("%s counts artics=%d fermatas=%d restFermatas=%d ornaments=%d below expected minima",
					tc.id, a1, f1, rf1, o1)
			}

			exported, err := codec.Export(imp.Score)
			if err != nil {
				t.Fatalf("Export %s: %v", tc.id, err)
			}
			rt, err := codec.Import(exported)
			if err != nil {
				t.Fatalf("re-import %s: %v", tc.id, err)
			}
			if hasExpressionWarning(rt.Warnings) {
				t.Fatalf("%s round-trip had expression warnings: %+v", tc.id, rt.Warnings)
			}
			a2, f2, rf2, o2 := countExpressions(rt.Score)
			if a1 != a2 || f1 != f2 || rf1 != rf2 || o1 != o2 {
				t.Fatalf("%s round-trip expression drift: orig=(%d,%d,%d,%d) rt=(%d,%d,%d,%d)",
					tc.id, a1, f1, rf1, o1, a2, f2, rf2, o2)
			}
		})
	}
	_ = measure.Fraction{}
}
