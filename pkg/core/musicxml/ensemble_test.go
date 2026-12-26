package musicxml_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func buildSingleBarXML(partListInner, attrsInner string) []byte {
	return []byte(fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>%s</part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        %s
      </attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>
    </measure>
  </part>
</score-partwise>`, partListInner, attrsInner))
}

func TestPartRoleClassificationMatrix(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	tests := []struct {
		name       string
		partList   string
		attrs      string
		wantRole   score.PartRole
		wantStaves int
	}{
		{
			name:       "FIX-AC5-02 single-staff DAW Grand Piano prog 1 stays melody",
			partList:   `<score-part id="P1"><part-name>Canto</part-name><score-instrument id="P1-I1"><instrument-name>Grand Piano</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part>`,
			attrs:      `<clef><sign>G</sign><line>2</line></clef>`,
			wantRole:   score.RoleMelody,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-02 two-staff Grand Piano prog 1 classifies as piano",
			partList:   `<score-part id="P1"><part-name>MusicXML Part</part-name><score-instrument id="P1-I1"><instrument-name>Grand Piano</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part>`,
			attrs:      `<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`,
			wantRole:   score.RolePiano,
			wantStaves: 2,
		},
		{
			name:       "FIX-AC5-03 bare Alt never misclassifies as alto",
			partList:   `<score-part id="P1"><part-name>Alt</part-name></score-part>`,
			attrs:      `<clef><sign>G</sign><line>2</line></clef>`,
			wantRole:   score.RoleMelody,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-03 Violone e Organo checks organ before strings",
			partList:   `<score-part id="P1"><part-name>Violone e Organo</part-name><score-instrument id="P1-I1"><instrument-sound>strings.cello</instrument-sound></score-instrument><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part>`,
			attrs:      `<clef><sign>F</sign><line>4</line></clef>`,
			wantRole:   score.RoleOrgan,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-03 Violoncello checked before violin",
			partList:   `<score-part id="P1"><part-name>Violoncello</part-name></score-part>`,
			attrs:      `<clef><sign>F</sign><line>4</line></clef>`,
			wantRole:   score.RoleCello,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-04 synthetic Tier-1 single-staff Piano forces 2 staves",
			partList:   `<score-part id="P1"><part-name>Piano</part-name></score-part>`,
			attrs:      `<clef><sign>G</sign><line>2</line></clef>`,
			wantRole:   score.RolePiano,
			wantStaves: 2,
		},
		{
			name:       "FIX-AC5-01 Horn 2 abbreviation Hn 2",
			partList:   `<score-part id="P1"><part-name>Horn 2</part-name><part-abbreviation>Hn 2</part-abbreviation><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part>`,
			attrs:      `<clef><sign>G</sign><line>2</line></clef>`,
			wantRole:   score.RoleHorn,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-01 GM 49 alto clef disambiguates to viola",
			partList:   `<score-part id="P1"><part-name>Part 1</part-name><midi-instrument id="P1-I1"><midi-program>49</midi-program></midi-instrument></score-part>`,
			attrs:      `<clef><sign>C</sign><line>3</line></clef>`,
			wantRole:   score.RoleViola,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-01 GM 49 bass clef disambiguates to cello",
			partList:   `<score-part id="P1"><part-name>MusicXML Part</part-name><midi-instrument id="P1-I1"><midi-program>49</midi-program></midi-instrument></score-part>`,
			attrs:      `<clef><sign>F</sign><line>4</line></clef>`,
			wantRole:   score.RoleCello,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-01 GM 53 treble-8vb disambiguates to tenor",
			partList:   `<score-part id="P1"><part-name>MusicXML Part</part-name><score-instrument id="P1-I1"><instrument-name>Choir Aahs</instrument-name></score-instrument><midi-instrument id="P1-I1"><midi-program>53</midi-program></midi-instrument></score-part>`,
			attrs:      `<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>`,
			wantRole:   score.RoleTenor,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-01 GM 53 bass clef disambiguates to bass",
			partList:   `<score-part id="P1"><part-name>MusicXML Part</part-name><midi-instrument id="P1-I1"><midi-program>53</midi-program></midi-instrument></score-part>`,
			attrs:      `<clef><sign>F</sign><line>4</line></clef>`,
			wantRole:   score.RoleBass,
			wantStaves: 1,
		},
		{
			name:       "FIX-AC5-01 Tier 2 unnamed 2-staff falls back to piano",
			partList:   `<score-part id="P1"><part-name></part-name></score-part>`,
			attrs:      `<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`,
			wantRole:   score.RolePiano,
			wantStaves: 2,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			res, err := codec.Import(buildSingleBarXML(tc.partList, tc.attrs))
			if err != nil {
				t.Fatalf("Import failed: %v", err)
			}
			p := res.Score.Parts[0]
			if p.Role != tc.wantRole {
				t.Fatalf("role = %q, want %q", p.Role, tc.wantRole)
			}
			if len(p.Staves) != tc.wantStaves {
				t.Fatalf("staves = %d, want %d", len(p.Staves), tc.wantStaves)
			}
		})
	}
}

func TestTransposeAndConcertKeyResolution(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FIX-AC6-01 mixed Weber clarinet and piano prefers concert key", func(t *testing.T) {
		raw := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1"><part-name>Bb Clarinet</part-name></score-part>
    <score-part id="P2"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>-1</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
        <transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>
    </measure>
    <measure number="2">
      <attributes><key><fifths>0</fifths><mode>major</mode></key></attributes>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>-3</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <note><pitch><step>E</step><alter>-1</alter><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type><staff>1</staff></note>
      <backup><duration>16</duration></backup>
      <note><pitch><step>E</step><alter>-1</alter><octave>3</octave></pitch><duration>16</duration><voice>2</voice><type>whole</type><staff>2</staff></note>
    </measure>
    <measure number="2">
      <attributes><key><fifths>-2</fifths><mode>major</mode></key></attributes>
      <note><pitch><step>B</step><alter>-1</alter><octave>3</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type><staff>1</staff></note>
      <backup><duration>16</duration></backup>
      <note><pitch><step>B</step><alter>-1</alter><octave>2</octave></pitch><duration>16</duration><voice>2</voice><type>whole</type><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(raw))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnTranspositionApplied {
				t.Fatalf("unexpected WarnTranspositionApplied: %+v", w)
			}
		}
		if got := res.Score.ActiveKeySignature(0).Fifths; got != -3 {
			t.Fatalf("bar 1 concert fifths = %d, want -3", got)
		}
		if got := res.Score.ActiveKeySignature(1).Fifths; got != -2 {
			t.Fatalf("bar 2 concert fifths = %d, want -2", got)
		}
		if got := res.Score.ActivePartKeySignature(0, 0).Fifths; got != -1 {
			t.Fatalf("bar 1 clarinet written fifths = %d, want -1", got)
		}
		if got := res.Score.ActivePartKeySignature(0, 1).Fifths; got != 0 {
			t.Fatalf("bar 2 clarinet written fifths = %d, want 0", got)
		}

		// FIX-AC6-03: Export emits written <key> on P1, concert <key> on P2, and <transpose> after <clef>.
		exported, err := codec.Export(res.Score)
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		xmlStr := string(exported)
		if !strings.Contains(xmlStr, "<instrument-sound>wind.reed.clarinet</instrument-sound>") {
			t.Fatalf("exported XML missing clarinet instrument-sound")
		}
		clefIdx := strings.Index(xmlStr, "</clef>")
		trIdx := strings.Index(xmlStr, "<transpose>")
		if clefIdx < 0 || trIdx < 0 || trIdx < clefIdx {
			t.Fatalf("expected <transpose> after </clef> in exported XML (clef=%d, transpose=%d)", clefIdx, trIdx)
		}
		if !strings.Contains(xmlStr, "<key><fifths>-1</fifths><mode>major</mode></key>") ||
			!strings.Contains(xmlStr, "<key><fifths>-3</fifths><mode>major</mode></key>") ||
			!strings.Contains(xmlStr, "<key><fifths>0</fifths><mode>major</mode></key>") ||
			!strings.Contains(xmlStr, "<key><fifths>-2</fifths><mode>major</mode></key>") {
			t.Fatalf("exported XML missing expected written/concert keys:\n%s", xmlStr)
		}

		rt, err := codec.Import(exported)
		if err != nil {
			t.Fatalf("re-import failed: %v", err)
		}
		if rt.Score.Parts[0].Role != score.RoleClarinet || rt.Score.Parts[1].Role != score.RolePiano {
			t.Fatalf("round-trip roles drifted: %q, %q", rt.Score.Parts[0].Role, rt.Score.Parts[1].Role)
		}
		if !rt.Score.Parts[0].Transpose.Equal(res.Score.Parts[0].Transpose) {
			t.Fatalf("round-trip transpose drifted: %+v vs %+v", rt.Score.Parts[0].Transpose, res.Score.Parts[0].Transpose)
		}
		if rt.Score.ActiveKeySignature(0).Fifths != -3 || rt.Score.ActiveKeySignature(1).Fifths != -2 {
			t.Fatalf("round-trip concert keys drifted: %d, %d", rt.Score.ActiveKeySignature(0).Fifths, rt.Score.ActiveKeySignature(1).Fifths)
		}
	})

	t.Run("FIX-AC6-02 omitted diatonic octave overflow folding", func(t *testing.T) {
		raw := buildSingleBarXML(
			`<score-part id="P1"><part-name>Bb Clarinet</part-name></score-part>`,
			`<clef><sign>G</sign><line>2</line></clef><transpose><chromatic>-14</chromatic></transpose>`,
		)
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		want := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: -1}
		if !res.Score.Parts[0].Transpose.Equal(want) {
			t.Fatalf("Transpose = %+v, want %+v", res.Score.Parts[0].Transpose, want)
		}
		if got := res.Score.ActiveKeySignature(0).Fifths; got != -2 {
			t.Fatalf("concert fifths = %d, want -2", got)
		}
	})
}

func TestExportInstrumentMetadataRoundTripAllRoles(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	allRoles := []score.PartRole{
		score.RoleSoprano, score.RoleAlto, score.RoleTenor, score.RoleBass,
		score.RolePiano, score.RoleMelody,
		score.RoleViolin, score.RoleViola, score.RoleCello,
		score.RoleClarinet, score.RoleHorn, score.RoleOrgan,
	}

	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      score.Metadata{Title: "All Roles"},
		MeasureMap: []score.MeasureMeta{
			{
				MeasureID:     "m_1",
				Index:         0,
				KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
				TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
				Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 100},
			},
		},
		Spans: []score.Span{},
	}
	for i, role := range allRoles {
		staffCount := 1
		if role == score.RolePiano {
			staffCount = 2
		}
		p := score.Part{
			PartID:    s.MintID(score.PrefixPart),
			Name:      fmt.Sprintf("Part %d", i+1), // generic name forces Tier 2/3 recovery
			ShortName: "",
			Role:      role,
			Staves:    make([]score.Staff, staffCount),
		}
		for sIdx := 0; sIdx < staffCount; sIdx++ {
			ev := note.NewRest(string(s.MintID(score.PrefixEvent)), measure.MustFraction(1, 1))
			p.Staves[sIdx] = score.Staff{
				StaffID: s.MintID(score.PrefixStaff),
				Clef:    string(score.ClefTreble),
				Measures: []score.Measure{{
					MeasureID: "m_1",
					Voices: []note.Voice{{
						VoiceID: string(s.MintID(score.PrefixVoice)),
						Events:  []note.Event{ev},
					}},
				}},
			}
		}
		s.Parts = append(s.Parts, p)
	}

	xmlBytes, err := codec.Export(s)
	if err != nil {
		t.Fatalf("Export failed: %v", err)
	}
	xmlStr := string(xmlBytes)
	if got := strings.Count(xmlStr, "<score-instrument "); got != 11 {
		t.Fatalf("expected 11 <score-instrument> tags (omitted for melody), got %d", got)
	}
	if got := strings.Count(xmlStr, "<midi-instrument "); got != 11 {
		t.Fatalf("expected 11 <midi-instrument> tags (omitted for melody), got %d", got)
	}

	rt, err := codec.Import(xmlBytes)
	if err != nil {
		t.Fatalf("re-import failed: %v", err)
	}
	for i, wantRole := range allRoles {
		if got := rt.Score.Parts[i].Role; got != wantRole {
			t.Fatalf("part %d role = %q, want %q", i, got, wantRole)
		}
	}
}
