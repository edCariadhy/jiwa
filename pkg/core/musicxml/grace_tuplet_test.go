package musicxml

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestGraceImportAndEdgeCases(t *testing.T) {
	codec := MusicXMLCodec{}

	t.Run("F-05N1 voice opens with grace note without dropping voice", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><grace slash="yes"/><pitch><step>G</step><octave>5</octave></pitch><voice>1</voice><type>16th</type></note>
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><type>whole</type></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(res.Warnings) != 0 {
			t.Fatalf("expected 0 warnings, got %+v", res.Warnings)
		}
		evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) != 2 {
			t.Fatalf("expected 2 events, got %d", len(evs))
		}
		if !evs[0].IsGrace() || evs[0].Grace.Kind != note.GraceAcciaccatura || !evs[0].Grace.DisplayDuration.Equal(measure.MustFraction(1, 16)) {
			t.Fatalf("unexpected grace event: %+v", evs[0])
		}
		if !evs[0].Duration.IsZero() {
			t.Fatalf("grace duration must be 0/1, got %s", evs[0].Duration)
		}
	})

	t.Run("F-06N1 missing grace type defaults DisplayDuration to 1/8", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><grace/><pitch><step>A</step><octave>4</octave></pitch><voice>1</voice></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		g := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
		if !g.IsGrace() || g.Grace.Kind != note.GraceAppoggiatura {
			t.Fatalf("expected appoggiatura grace, got %+v", g)
		}
		if !g.Grace.DisplayDuration.Equal(measure.MustFraction(1, 8)) {
			t.Fatalf("expected default displayDuration 1/8, got %s", g.Grace.DisplayDuration)
		}
	})

	t.Run("grace chord merge strips lyrics and ignores fermata", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><grace slash="yes"/><pitch><step>C</step><octave>5</octave></pitch><voice>1</voice><type>eighth</type>
        <notations><fermata/></notations><lyric number="1"><text>nope</text></lyric></note>
      <note><grace slash="yes"/><chord/><pitch><step>E</step><octave>5</octave></pitch><voice>1</voice><type>eighth</type>
        <lyric number="1"><text>nope2</text></lyric></note>
      <note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		g := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
		if !g.IsGrace() || len(g.AllPitches()) != 2 {
			t.Fatalf("expected 2-pitch grace chord, got %+v", g)
		}
		if len(g.Lyrics) != 0 || g.Fermata != nil {
			t.Fatalf("grace note must not retain lyrics or fermata: %+v", g)
		}
	})

	t.Run("trailing Nachschlag grace pinned at bar end", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Clarinet</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type>
        <notations><slur type="start" number="1"/></notations></note>
      <note><grace/><pitch><step>B</step><octave>4</octave></pitch><voice>1</voice><type>16th</type></note>
      <note><grace/><pitch><step>C</step><octave>5</octave></pitch><voice>1</voice><type>16th</type>
        <notations><slur type="stop" number="1"/></notations></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) != 3 || !evs[1].IsGrace() || !evs[2].IsGrace() {
			t.Fatalf("expected [whole, grace, grace], got %+v", evs)
		}
		if len(res.Score.Spans) != 1 || res.Score.Spans[0].Kind != score.SpanSlur {
			t.Fatalf("expected 1 main->grace slur span, got %+v", res.Score.Spans)
		}
	})
}

func TestTupletImportExactAndNested(t *testing.T) {
	codec := MusicXMLCodec{}

	t.Run("exact rational derivation ignores quantized division rounding", func(t *testing.T) {
		// 1024 divisions/quarter -> triplet eighth is 341/341/342, must import as exact 1/12 each.
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Clarinet</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1024</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>1</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><rest/><duration>341</duration><voice>1</voice><type>eighth</type>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>
        <notations><tuplet type="start" number="1" bracket="no"/></notations></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>341</duration><voice>1</voice><type>eighth</type>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note>
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>342</duration><voice>1</voice><type>eighth</type>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>
        <notations><tuplet type="stop" number="1"/></notations></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(res.Warnings) != 0 {
			t.Fatalf("expected 0 warnings, got %+v", res.Warnings)
		}
		evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) != 3 {
			t.Fatalf("expected 3 events (including pinned tuplet rest), got %d", len(evs))
		}
		want := measure.MustFraction(1, 12)
		for i, ev := range evs {
			if !ev.Duration.Equal(want) {
				t.Fatalf("ev[%d] dur=%s want %s", i, ev.Duration, want)
			}
			if ev.Tuplet == nil || ev.Tuplet.GroupID != evs[0].Tuplet.GroupID {
				t.Fatalf("ev[%d] tuplet group mismatch: %+v", i, ev.Tuplet)
			}
		}
	})

	t.Run("F-06N2 nested tuplet number=2 ignored cleanly", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>3</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>1</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>
        <notations><tuplet type="start" number="1"/><tuplet type="start" number="2"/></notations></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>
        <notations><tuplet type="stop" number="2"/><tuplet type="stop" number="1"/></notations></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(res.Warnings) != 0 {
			t.Fatalf("expected 0 warnings, got %+v", res.Warnings)
		}
		evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) != 3 || evs[0].Tuplet == nil || evs[0].Tuplet.GroupID != evs[2].Tuplet.GroupID {
			t.Fatalf("outer tuplet group corrupted: %+v", evs)
		}
	})

	t.Run("F-06N3 time-modification missing type falls back to raw duration", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>1</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice>
        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		ev := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
		if ev.Tuplet != nil || !ev.Duration.Equal(measure.MustFraction(1, 4)) {
			t.Fatalf("expected fallback raw 1/4 with nil Tuplet, got dur=%s tuplet=%+v", ev.Duration, ev.Tuplet)
		}
	})
}

func TestGraceSlurAndGraceTieRejected(t *testing.T) {
	codec := MusicXMLCodec{}
	xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Clarinet</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><grace slash="yes"/><pitch><step>D</step><octave>5</octave></pitch><tie type="start"/><voice>1</voice><type>16th</type>
        <notations><slur type="start" number="1"/></notations></note>
      <note><grace slash="yes"/><pitch><step>E</step><octave>5</octave></pitch><voice>1</voice><type>16th</type></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><tie type="stop"/><voice>1</voice><type>whole</type>
        <notations><slur type="stop" number="1"/></notations></note>
    </measure>
  </part>
</score-partwise>`
	res, err := codec.Import([]byte(xmlInput))
	if err != nil {
		t.Fatalf("Import failed: %v", err)
	}
	slurs, ties := 0, 0
	for _, sp := range res.Score.Spans {
		if sp.Kind == score.SpanSlur {
			slurs++
		}
		if sp.Kind == score.SpanTie {
			ties++
		}
	}
	if slurs != 1 || ties != 0 {
		t.Fatalf("expected 1 grace->main slur and 0 grace ties, got slurs=%d ties=%d", slurs, ties)
	}
}

func TestGraceAndTupletExportAndSafeDivisions(t *testing.T) {
	codec := MusicXMLCodec{}

	t.Run("F-06C export omits duration on grace and emits tuplet tags", func(t *testing.T) {
		bracketNo := false
		s := &score.Score{
			SchemaVersion: "2.0",
			NextID:        10,
			MeasureMap: []score.MeasureMeta{{
				MeasureID:     "m_1",
				Index:         0,
				TimeSignature: &measure.TimeSignature{Beats: 1, BeatType: 4},
				KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
				Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120},
			}},
			Parts: []score.Part{{
				PartID: "p_1", Name: "Flute", ShortName: "Fl", Role: score.RoleMelody,
				Staves: []score.Staff{{
					StaffID: "st_1", Clef: string(score.ClefTreble),
					Measures: []score.Measure{{
						MeasureID: "m_1",
						Voices: []note.Voice{{
							VoiceID: "v_1",
							Events: []note.Event{
								{
									EventID: "ev_1", Kind: note.KindNote, Duration: measure.Fraction{Num: 0, Den: 1},
									Pitch: &note.Pitch{Step: note.StepG, Octave: 5},
									Grace: &note.GraceMeta{Kind: note.GraceAcciaccatura, DisplayDuration: measure.MustFraction(1, 16)},
								},
								{
									EventID: "ev_2", Kind: note.KindRest, Duration: measure.MustFraction(1, 12),
									Tuplet: &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: measure.MustFraction(1, 8), Bracket: &bracketNo, ShowNumber: note.TupletShowActual},
								},
								{
									EventID: "ev_3", Kind: note.KindNote, Duration: measure.MustFraction(1, 12),
									Pitch:  &note.Pitch{Step: note.StepA, Octave: 5},
									Tuplet: &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: measure.MustFraction(1, 8)},
								},
								{
									EventID: "ev_4", Kind: note.KindNote, Duration: measure.MustFraction(1, 12),
									Pitch:  &note.Pitch{Step: note.StepB, Octave: 5},
									Tuplet: &note.TupletMeta{GroupID: "t1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: measure.MustFraction(1, 8)},
								},
							},
						}},
					}},
				}},
			}},
		}
		xmlBytes, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		out := string(xmlBytes)
		graceBlock := out[strings.Index(out, "<note>") : strings.Index(out, "</note>")+len("</note>")]
		if !strings.Contains(graceBlock, `<grace slash="yes"/>`) || strings.Contains(graceBlock, "<duration>") {
			t.Fatalf("grace note XML invalid (must have slash and omit duration):\n%s", graceBlock)
		}
		if !strings.Contains(out, "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>") {
			t.Fatalf("missing time-modification in export:\n%s", out)
		}
		if !strings.Contains(out, `<tuplet type="start" number="1" bracket="no" show-number="actual"/>`) {
			t.Fatalf("missing tuplet start tag in export:\n%s", out)
		}
		if !strings.Contains(out, `<tuplet type="stop" number="1"/>`) {
			t.Fatalf("missing tuplet stop tag in export:\n%s", out)
		}
	})

	t.Run("F-06N4 safeLCM64 clamps pathological denominators without overflow", func(t *testing.T) {
		div := int64(4)
		for _, prime := range []int64{3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43} {
			if next, ok := safeLCM64(div, prime, maxExportDivisions); ok {
				div = next
			}
		}
		if div <= 0 || div > maxExportDivisions {
			t.Fatalf("clamped divisions out of bounds: %d", div)
		}
	})
}

func TestWeberGraceAndTupletCorpus(t *testing.T) {
	codec := MusicXMLCodec{}
	repoRoot := filepath.Join("..", "..", "..")
	raw, err := os.ReadFile(filepath.Join(repoRoot, "testdata/corpus/ensemble/weber-concertino-clarinet.mxl"))
	if err != nil {
		t.Fatalf("read weber mxl: %v", err)
	}
	res, err := codec.Import(raw)
	if err != nil {
		t.Fatalf("import weber: %v", err)
	}
	if div := computeExportDivisions(res.Score); div != 3432 {
		t.Fatalf("expected Weber export divisions=3432, got %d", div)
	}
	graceCount, tupletRests := 0, 0
	for _, p := range res.Score.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						if ev.IsGrace() {
							graceCount++
						}
						if ev.IsRest() && ev.Tuplet != nil {
							tupletRests++
						}
					}
				}
			}
		}
	}
	if graceCount != 34 {
		t.Fatalf("expected 34 grace notes in Weber, got %d", graceCount)
	}
	if tupletRests != 3 {
		t.Fatalf("expected 3 tuplet rests in Weber, got %d", tupletRests)
	}
	for _, w := range res.Warnings {
		if w.Code == WarnUnsupportedElement && (w.Element == "grace" || w.Element == "tuplet" || w.Element == "time-modification") {
			t.Fatalf("unexpected grace/tuplet warning in Weber: %+v", w)
		}
		if w.Code == WarnUnclosedSpan && w.Element == "slur" {
			t.Fatalf("unexpected unclosed slur warning in Weber: %+v", w)
		}
	}
}
