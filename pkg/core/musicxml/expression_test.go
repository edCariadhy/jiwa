package musicxml

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"unicode/utf8"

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

func makeSingleBarXML(partName, attrsExtra, body string) string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>` + partName + `</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        ` + attrsExtra + `
      </attributes>
      ` + body + `
    </measure>
  </part>
</score-partwise>`
}

func directionSpansOf(s *score.Score) []score.Span {
	var out []score.Span
	for _, sp := range s.Spans {
		if sp.Kind == score.SpanDirection {
			out = append(out, sp)
		}
	}
	return out
}

func TestDynamicThirteenTokenRoundTripAndCoercions(t *testing.T) {
	codec := MusicXMLCodec{}
	canonical := []score.DynamicLevel{
		score.DynPPP, score.DynPP, score.DynP, score.DynMP,
		score.DynMF, score.DynF, score.DynFF, score.DynFFF,
		score.DynSFZ, score.DynSF, score.DynFZ, score.DynFP, score.DynSFP,
	}

	for _, dyn := range canonical {
		t.Run("lossless_"+string(dyn), func(t *testing.T) {
			raw := makeSingleBarXML(
				"Violin I",
				`<clef><sign>G</sign><line>2</line></clef>`,
				`<direction><direction-type><dynamics><`+string(dyn)+`/></dynamics></direction-type></direction>
				<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
			)
			imp, err := codec.Import([]byte(raw))
			if err != nil {
				t.Fatalf("Import failed: %v", err)
			}
			for _, w := range imp.Warnings {
				if w.Code == WarnDynamicCoerced {
					t.Fatalf("unexpected WarnDynamicCoerced for canonical %s: %+v", dyn, w)
				}
			}
			exported, err := codec.Export(imp.Score)
			if err != nil {
				t.Fatalf("Export failed: %v", err)
			}
			wantTag := "<dynamics><" + string(dyn) + "/></dynamics>"
			if !strings.Contains(string(exported), wantTag) {
				t.Fatalf("exported XML missing %s:\n%s", wantTag, exported)
			}
			rt, err := codec.Import(exported)
			if err != nil {
				t.Fatalf("re-import failed: %v", err)
			}
			for _, w := range rt.Warnings {
				if w.Code == WarnDynamicCoerced {
					t.Fatalf("unexpected WarnDynamicCoerced on round-trip for %s: %+v", dyn, w)
				}
			}
			var found []score.DynamicLevel
			for _, sp := range rt.Score.Spans {
				if sp.Kind == score.SpanDynamic {
					found = append(found, sp.Level)
				}
			}
			if !reflect.DeepEqual(found, []score.DynamicLevel{dyn}) {
				t.Fatalf("got dynamics %v, want [%s]", found, dyn)
			}
		})
	}

	coercions := []struct {
		tag  string
		want score.DynamicLevel
	}{
		{"pppp", score.DynPPP},
		{"ppppp", score.DynPPP},
		{"pppppp", score.DynPPP},
		{"ffff", score.DynFFF},
		{"fffff", score.DynFFF},
		{"ffffff", score.DynFFF},
		{"sffz", score.DynSFZ},
		{"sff", score.DynSFZ},
		{"sfpp", score.DynSFP},
		{"rf", score.DynF},
		{"rfz", score.DynF},
		{"customunknown", score.DynMF},
	}
	for _, tc := range coercions {
		t.Run("coerce_"+tc.tag, func(t *testing.T) {
			raw := makeSingleBarXML(
				"Violin I",
				`<clef><sign>G</sign><line>2</line></clef>`,
				`<direction><direction-type><dynamics><`+tc.tag+`/></dynamics></direction-type></direction>
				<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
			)
			imp, err := codec.Import([]byte(raw))
			if err != nil {
				t.Fatalf("Import failed: %v", err)
			}
			var sawWarn bool
			for _, w := range imp.Warnings {
				if w.Code == WarnDynamicCoerced && w.Element == tc.tag {
					sawWarn = true
				}
			}
			if !sawWarn {
				t.Fatalf("expected WarnDynamicCoerced for <%s/>, got %+v", tc.tag, imp.Warnings)
			}
			var gotLvl score.DynamicLevel
			for _, sp := range imp.Score.Spans {
				if sp.Kind == score.SpanDynamic {
					gotLvl = sp.Level
				}
			}
			if gotLvl != tc.want {
				t.Fatalf("coerced <%s/> -> %q, want %q", tc.tag, gotLvl, tc.want)
			}
		})
	}
}

func TestSpanDirectionExportEscapingAndPlacement(t *testing.T) {
	codec := MusicXMLCodec{}
	baseXML := makeSingleBarXML(
		"Piano",
		`<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`,
		`<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type><staff>1</staff></note>
		<backup><duration>16</duration></backup>
		<note><pitch><step>C</step><octave>3</octave></pitch><duration>16</duration><voice>5</voice><type>whole</type><staff>2</staff></note>`,
	)
	imp, err := codec.Import([]byte(baseXML))
	if err != nil {
		t.Fatalf("base import failed: %v", err)
	}
	s := imp.Score
	st1 := s.Parts[0].Staves[0].StaffID
	st2 := s.Parts[0].Staves[1].StaffID
	e1 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].EventID)
	e2 := score.NodeID(s.Parts[0].Staves[1].Measures[0].Voices[0].Events[0].EventID)

	s.Spans = append(s.Spans,
		score.Span{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionRehearsal, Text: "A", Placement: score.DirectionAbove},
		score.Span{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionTechnique, Text: "pizz.", Placement: score.DirectionAbove},
		score.Span{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionExpression, Text: "dolce", Placement: score.DirectionAbove},
		score.Span{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionExpression, Text: "a & b < c > d", Placement: score.DirectionBelow},
		score.Span{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionExpression, Text: "gì<Lar", Placement: score.DirectionBelow},
		score.Span{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st2, StartEventID: e2, Category: score.DirectionTempo, Text: "rit.", Placement: score.DirectionAbove},
		score.Span{SpanID: s.MintID(score.PrefixDynamic), Kind: score.SpanDynamic, StaffID: st1, StartEventID: e1, Level: score.DynMF},
	)

	xmlBytes, err := codec.Export(s)
	if err != nil {
		t.Fatalf("Export failed: %v", err)
	}
	xmlStr := string(xmlBytes)
	for _, want := range []string{
		`<direction placement="above"><direction-type><rehearsal>A</rehearsal></direction-type><staff>1</staff></direction>`,
		`<direction placement="above"><direction-type><words>pizz.</words></direction-type><staff>1</staff></direction>`,
		`<direction placement="above"><direction-type><words>dolce</words></direction-type><staff>1</staff></direction>`,
		`<words>a &amp; b &lt; c &gt; d</words>`,
		`<words>gì&lt;Lar</words>`,
		`<direction placement="above"><direction-type><words>rit.</words></direction-type><staff>2</staff></direction>`,
		`<direction><direction-type><dynamics><mf/></dynamics></direction-type><staff>1</staff></direction>`,
	} {
		if !strings.Contains(xmlStr, want) {
			t.Fatalf("exported XML missing %s:\n%s", want, xmlStr)
		}
	}

	rt, err := codec.Import(xmlBytes)
	if err != nil {
		t.Fatalf("re-import failed: %v", err)
	}
	dirs := directionSpansOf(rt.Score)
	if len(dirs) != 6 {
		t.Fatalf("expected 6 round-tripped directions, got %d: %+v", len(dirs), dirs)
	}
	if dirs[2].Text != "dolce" || dirs[2].Placement != score.DirectionAbove {
		t.Fatalf("explicit placement override lost on dolce: %+v", dirs[2])
	}
	if dirs[3].Text != "a & b < c > d" {
		t.Fatalf("XML entity unescaping failed: %+v", dirs[3])
	}
	if dirs[4].Text != "gì<Lar" {
		t.Fatalf("UTF-8 XML entity unescaping failed: %+v", dirs[4])
	}
	rtSt2 := rt.Score.Parts[0].Staves[1].StaffID
	if dirs[5].Text != "rit." || dirs[5].StaffID != rtSt2 || dirs[5].Category != score.DirectionTempo {
		t.Fatalf("staff-2 direction mismatch: %+v (want staff %s)", dirs[5], rtSt2)
	}

	t.Run("case_insensitive_and_invalid_placement", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Violin",
			`<clef><sign>G</sign><line>2</line></clef>`,
			`<direction placement="ABOVE"><direction-type><words>dolce</words></direction-type></direction>
			<direction placement="middle"><direction-type><words>espressivo</words></direction-type></direction>
			<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		got := directionSpansOf(res.Score)
		if len(got) != 2 {
			t.Fatalf("expected 2 directions, got %+v", got)
		}
		if got[0].Placement != score.DirectionAbove {
			t.Fatalf("placement=ABOVE did not normalize to above: %+v", got[0])
		}
		if got[1].Placement != score.DirectionBelow {
			t.Fatalf("invalid placement=middle did not default to below: %+v", got[1])
		}
	})
}

func TestCoLocatedMultiDirectionAndClassifier(t *testing.T) {
	codec := MusicXMLCodec{}

	t.Run("AC9-C1_sibling_directions", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Violin",
			`<clef><sign>G</sign><line>2</line></clef>`,
			`<direction><direction-type><words>rit.</words></direction-type></direction>
			<direction><direction-type><rehearsal>A</rehearsal></direction-type></direction>
			<note><pitch><step>G</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		got := directionSpansOf(res.Score)
		if len(got) != 2 || got[0].Category != score.DirectionTempo || got[0].Text != "rit." ||
			got[1].Category != score.DirectionRehearsal || got[1].Text != "A" {
			t.Fatalf("unexpected AC9-C1 directions: %+v", got)
		}
	})

	t.Run("AC9-C2_multiple_direction_types", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Clarinet",
			`<clef><sign>G</sign><line>2</line></clef>`,
			`<direction>
				<direction-type><words>Allegro</words></direction-type>
				<direction-type><words>dolce</words></direction-type>
			</direction>
			<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		got := directionSpansOf(res.Score)
		if len(got) != 2 || got[0].Category != score.DirectionTempo || got[0].Text != "Allegro" ||
			got[1].Category != score.DirectionExpression || got[1].Text != "dolce" {
			t.Fatalf("unexpected AC9-C2 directions: %+v", got)
		}
	})

	t.Run("AC9-C3_multiple_children_in_direction_type", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Violin",
			`<clef><sign>G</sign><line>2</line></clef>`,
			`<direction><direction-type>
				<rehearsal>B</rehearsal>
				<words>pizz.</words>
				<words>dolce</words>
			</direction-type></direction>
			<note><pitch><step>E</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		got := directionSpansOf(res.Score)
		if len(got) != 3 || got[0].Text != "B" || got[1].Text != "pizz." || got[2].Text != "dolce" {
			t.Fatalf("unexpected AC9-C3 directions: %+v", got)
		}
	})

	t.Run("AC9-C4_two_staff_isolation", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Piano",
			`<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`,
			`<direction><direction-type><words>pizz.</words></direction-type><staff>1</staff></direction>
			<direction><direction-type><words>dolce</words></direction-type><staff>2</staff></direction>
			<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type><staff>1</staff></note>
			<backup><duration>16</duration></backup>
			<note><pitch><step>C</step><octave>3</octave></pitch><duration>16</duration><voice>5</voice><type>whole</type><staff>2</staff></note>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		st1 := res.Score.Parts[0].Staves[0].StaffID
		st2 := res.Score.Parts[0].Staves[1].StaffID
		got := directionSpansOf(res.Score)
		if len(got) != 2 || got[0].StaffID != st1 || got[0].Text != "pizz." || got[1].StaffID != st2 || got[1].Text != "dolce" {
			t.Fatalf("cross-staff leak detected: %+v (st1=%s st2=%s)", got, st1, st2)
		}
	})

	t.Run("words_classifier_matrix", func(t *testing.T) {
		cases := []struct {
			words string
			want  score.DirectionCategory
		}{
			{"pizz.", score.DirectionTechnique},
			{"pizzicato", score.DirectionTechnique},
			{"arco", score.DirectionTechnique},
			{"coll'arco", score.DirectionTechnique},
			{"col arco", score.DirectionTechnique},
			{"con sord.", score.DirectionTechnique},
			{"senza sord.", score.DirectionTechnique},
			{"sul pont.", score.DirectionTechnique},
			{"sul tasto", score.DirectionTechnique},
			{"col legno", score.DirectionTechnique},
			{"trem.", score.DirectionTechnique},
			{"div.", score.DirectionTechnique},
			{"unis.", score.DirectionTechnique},
			{"ord.", score.DirectionTechnique},
			{"nat.", score.DirectionTechnique},
			{"mute", score.DirectionTechnique},
			{"muted", score.DirectionTechnique},
			{"open", score.DirectionTechnique},
			{"solo", score.DirectionTechnique},
			{"tutti", score.DirectionTechnique},
			{"a2", score.DirectionTechnique},
			{"a 2", score.DirectionTechnique},
			{"harm.", score.DirectionTechnique},
			{"harmonic", score.DirectionTechnique},
			{"harmonics", score.DirectionTechnique},
			{"flageolet", score.DirectionTechnique},
			{"spicc.", score.DirectionTechnique},
			{"una corda", score.DirectionTechnique},
			{"tre corde", score.DirectionTechnique},
			{"l.h.", score.DirectionTechnique},
			{"r.h.", score.DirectionTechnique},
			{"m.g.", score.DirectionTechnique},
			{"m.d.", score.DirectionTechnique},
			{"ped.", score.DirectionTechnique},
			{"rit.", score.DirectionTempo},
			{"ritardando", score.DirectionTempo},
			{"riten.", score.DirectionTempo},
			{"rall.", score.DirectionTempo},
			{"accel.", score.DirectionTempo},
			{"stringendo", score.DirectionTempo},
			{"allarg.", score.DirectionTempo},
			{"rubato", score.DirectionTempo},
			{"a tempo", score.DirectionTempo},
			{"Tempo I", score.DirectionTempo},
			{"Tempo Di Marcia", score.DirectionTempo},
			{"più mosso", score.DirectionTempo},
			{"meno mosso", score.DirectionTempo},
			{"poco rit.", score.DirectionTempo},
			{"molto accel.", score.DirectionTempo},
			{"Allegro", score.DirectionTempo},
			{"Andante maestoso", score.DirectionTempo},
			{"Adagio ma non troppo", score.DirectionTempo},
			{"Adagio", score.DirectionTempo},
			{"Presto", score.DirectionTempo},
			{"Largo", score.DirectionTempo},
			{"dolce", score.DirectionExpression},
			{"espressivo", score.DirectionExpression},
			{"cantabile", score.DirectionExpression},
			{"risoluto", score.DirectionExpression},
			{"con passione", score.DirectionExpression},
			{"cresc.", score.DirectionExpression},
			{"dim.", score.DirectionExpression},
			{"sempre", score.DirectionExpression},
			{"mezza voce", score.DirectionExpression},
		}
		var b strings.Builder
		for _, tc := range cases {
			b.WriteString(`<direction><direction-type><words>`)
			b.WriteString(tc.words)
			b.WriteString(`</words></direction-type></direction>`)
		}
		b.WriteString(`<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`)
		res, err := codec.Import([]byte(makeSingleBarXML("Violin", `<clef><sign>G</sign><line>2</line></clef>`, b.String())))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		got := directionSpansOf(res.Score)
		if len(got) != len(cases) {
			t.Fatalf("got %d direction spans, want %d", len(got), len(cases))
		}
		for i, tc := range cases {
			if got[i].Category != tc.want {
				t.Errorf("words %q: got category %q, want %q", tc.words, got[i].Category, tc.want)
			}
		}
	})
}

func TestDirectionSanitizationFlushAndReconciler(t *testing.T) {
	codec := MusicXMLCodec{}

	t.Run("AC10-S1_blank_silently_skipped", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Voice",
			`<clef><sign>G</sign><line>2</line></clef>`,
			`<direction><direction-type><words></words></direction-type></direction>
			<direction><direction-type><words>   `+"\n\t"+` </words></direction-type></direction>
			<direction><direction-type><rehearsal>  </rehearsal></direction-type></direction>
			<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(directionSpansOf(res.Score)) != 0 {
			t.Fatalf("expected 0 directions for blank tags, got %+v", directionSpansOf(res.Score))
		}
		if len(res.Warnings) != 0 {
			t.Fatalf("expected 0 warnings for blank tags, got %+v", res.Warnings)
		}
	})

	t.Run("AC10-S2_utf8_rune_truncation", func(t *testing.T) {
		longText := strings.Repeat("é", 150)
		raw := makeSingleBarXML(
			"Voice",
			`<clef><sign>G</sign><line>2</line></clef>`,
			`<direction><direction-type><words>`+longText+`</words></direction-type></direction>
			<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("score invalid after long UTF-8 words: %v", err)
		}
		dirs := directionSpansOf(res.Score)
		if len(dirs) != 1 {
			t.Fatalf("expected 1 truncated direction, got %+v", dirs)
		}
		if !utf8.ValidString(dirs[0].Text) {
			t.Fatalf("truncated text is invalid UTF-8")
		}
		if rc := utf8.RuneCountInString(dirs[0].Text); rc != score.MaxDirectionTextRunes {
			t.Fatalf("got %d runes, want %d", rc, score.MaxDirectionTextRunes)
		}
	})

	t.Run("AC10-S3_unanchored_measure_end_flush", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Violin",
			`<clef><sign>G</sign><line>2</line></clef>`,
			`<note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>
			<direction><direction-type><words>rit.</words></direction-type></direction>`,
		)
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(directionSpansOf(res.Score)) != 0 {
			t.Fatalf("expected unanchored direction dropped, got %+v", directionSpansOf(res.Score))
		}
		var sawFlush bool
		for _, w := range res.Warnings {
			if w.Code == WarnUnclosedSpan && w.Element == "direction" {
				sawFlush = true
			}
		}
		if !sawFlush {
			t.Fatalf("expected WarnUnclosedSpan(element=direction), got %+v", res.Warnings)
		}
	})

	t.Run("AC10-R1_R2_reconciler_accepts_colocated_and_drops_invalid", func(t *testing.T) {
		raw := makeSingleBarXML(
			"Piano",
			`<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`,
			`<note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type><staff>1</staff></note>
			<backup><duration>16</duration></backup>
			<note><pitch><step>C</step><octave>3</octave></pitch><duration>16</duration><voice>5</voice><type>whole</type><staff>2</staff></note>`,
		)
		imp, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("base import failed: %v", err)
		}
		s := imp.Score
		st1 := s.Parts[0].Staves[0].StaffID
		st2 := s.Parts[0].Staves[1].StaffID
		e1 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].EventID)
		dupID := s.MintID(score.PrefixDirection)
		s.Spans = []score.Span{
			{SpanID: dupID, Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionTempo, Text: "rit.", Placement: score.DirectionAbove},
			{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionRehearsal, Text: "A", Placement: score.DirectionAbove},
			{SpanID: "", Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionExpression, Text: "empty-id"},
			{SpanID: dupID, Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionExpression, Text: "dup-id"},
			{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: "e_missing", Category: score.DirectionExpression, Text: "orphan"},
			{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st2, StartEventID: e1, Category: score.DirectionExpression, Text: "wrong-staff"},
			{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionExpression, Text: "   "},
			{SpanID: s.MintID(score.PrefixDirection), Kind: score.SpanDirection, StaffID: st1, StartEventID: e1, Category: score.DirectionExpression, Text: strings.Repeat("x", score.MaxDirectionTextRunes+1)},
		}
		warns := reconcileImportedSpans(s)
		if err := s.Validate(); err != nil {
			t.Fatalf("score invalid after reconcileImportedSpans: %v", err)
		}
		if len(s.Spans) != 2 {
			t.Fatalf("expected 2 valid co-located directions kept, got %d: %+v", len(s.Spans), s.Spans)
		}
		if len(warns) != 6 {
			t.Fatalf("expected 6 WarnUnclosedSpan warnings, got %d: %+v", len(warns), warns)
		}
		for _, w := range warns {
			if w.Code != WarnUnclosedSpan || w.Element != "direction" {
				t.Fatalf("unexpected reconciler warning: %+v", w)
			}
		}
	})
}

func TestCorpusDirectionsCompatibility(t *testing.T) {
	repoRoot := filepath.Join("..", "..", "..")
	codec := MusicXMLCodec{}
	cases := []struct {
		id              string
		relPath         string
		wantMinDirs     int
		wantDirText     []string
		wantLosslessDyn []score.DynamicLevel
	}{
		{
			id:      "bach-bwv1.6",
			relPath: "testdata/corpus/choral/bach-bwv1.6.mxl",
		},
		{
			id:      "mozart-k155-mvt1",
			relPath: "testdata/corpus/chamber/mozart-k155-mvt1.mxl",
		},
		{
			id:      "handel-lascia-chio-pianga",
			relPath: "testdata/corpus/ensemble/handel-lascia-chio-pianga.mxl",
		},
		{
			id:              "weber-concertino-clarinet",
			relPath:         "testdata/corpus/ensemble/weber-concertino-clarinet.mxl",
			wantMinDirs:     2,
			wantDirText:     []string{"Allegro", "dolce"},
			wantLosslessDyn: []score.DynamicLevel{score.DynFZ, score.DynPPP},
		},
		{
			id:              "schumann-op41no1-mvt2",
			relPath:         "testdata/corpus/chamber/schumann-op41no1-mvt2.mxl",
			wantMinDirs:     2,
			wantDirText:     []string{"pizz.", "arco"},
			wantLosslessDyn: []score.DynamicLevel{score.DynFP, score.DynSF},
		},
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
			if err := imp.Score.Validate(); err != nil {
				t.Fatalf("Validate %s: %v", tc.id, err)
			}
			for _, w := range imp.Warnings {
				if w.Code != WarnDynamicCoerced {
					continue
				}
				for _, dyn := range tc.wantLosslessDyn {
					if strings.EqualFold(w.Element, string(dyn)) {
						t.Fatalf("%s unexpectedly coerced %s: %+v", tc.id, dyn, w)
					}
				}
			}
			dirs := directionSpansOf(imp.Score)
			if len(dirs) < tc.wantMinDirs {
				t.Fatalf("%s got %d directions, want >= %d", tc.id, len(dirs), tc.wantMinDirs)
			}
			dirTexts := make(map[string]bool)
			for _, d := range dirs {
				dirTexts[d.Text] = true
			}
			for _, want := range tc.wantDirText {
				if !dirTexts[want] {
					t.Fatalf("%s missing direction %q (saw %v)", tc.id, want, dirTexts)
				}
			}
			if tc.id == "schumann-op41no1-mvt2" {
				var sawPizz, sawArco bool
				for _, d := range dirs {
					if d.Category == score.DirectionTechnique && strings.HasPrefix(strings.ToLower(d.Text), "pizz") {
						sawPizz = true
					}
					if d.Category == score.DirectionTechnique && strings.HasPrefix(strings.ToLower(d.Text), "arco") {
						sawArco = true
					}
				}
				if !sawPizz || !sawArco {
					t.Fatalf("schumann expected technique pizz and arco directions (sawPizz=%v sawArco=%v)", sawPizz, sawArco)
				}
			}

			exported, err := codec.Export(imp.Score)
			if err != nil {
				t.Fatalf("Export %s: %v", tc.id, err)
			}
			rt, err := codec.Import(exported)
			if err != nil {
				t.Fatalf("re-import %s: %v", tc.id, err)
			}
			if err := rt.Score.Validate(); err != nil {
				t.Fatalf("round-trip Validate %s: %v", tc.id, err)
			}
		})
	}
}
