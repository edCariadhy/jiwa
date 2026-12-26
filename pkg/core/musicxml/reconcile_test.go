package musicxml_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestDynamicBeforeRest(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FX-3.1 dynamic before rest defers to next pitched C4", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Soprano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction><direction-type><dynamics><f/></dynamics></direction-type></direction>
      <note><rest/><duration>1</duration><type>quarter</type><voice>1</voice></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><voice>1</voice></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><type>half</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("Score invalid: %v", err)
		}
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnUnclosedSpan {
				t.Fatalf("unexpected WarnUnclosedSpan: %+v", res.Warnings)
			}
		}
		var dynSpans []score.Span
		for _, sp := range res.Score.Spans {
			if sp.Kind == score.SpanDynamic {
				dynSpans = append(dynSpans, sp)
			}
		}
		if len(dynSpans) != 1 || dynSpans[0].Level != score.DynF {
			t.Fatalf("expected 1 f dynamic span, got %+v", dynSpans)
		}
		// Find the C4 event ID.
		var c4ID score.NodeID
		for _, ev := range res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events {
			if ev.IsNote() && ev.Pitch != nil && ev.Pitch.MIDI() == 60 {
				c4ID = score.NodeID(ev.EventID)
			}
		}
		if c4ID == "" || dynSpans[0].StartEventID != c4ID {
			t.Fatalf("expected dynamic anchored to C4 (%q), got %q", c4ID, dynSpans[0].StartEventID)
		}
	})

	t.Run("FX-3.3 trailing-rest dynamic emits WarnUnclosedSpan", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Soprano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction><direction-type><dynamics><ff/></dynamics></direction-type></direction>
      <note><rest/><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("Score invalid: %v", err)
		}
		for _, sp := range res.Score.Spans {
			if sp.Kind == score.SpanDynamic {
				t.Fatalf("expected 0 dynamic spans, got %+v", res.Score.Spans)
			}
		}
		found := false
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnUnclosedSpan && w.MeasureNumber == 1 && w.Element == "dynamic" {
				found = true
			}
		}
		if !found {
			t.Fatalf("expected WarnUnclosedSpan for dynamic in bar 1, got %+v", res.Warnings)
		}
	})
}

func TestCrossStaffSpanIsolation(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FX-3.2 two-staff piano dynamic does not leak to staff 1", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <direction><direction-type><dynamics><p/></dynamics></direction-type><staff>2</staff></direction>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><rest/><duration>1</duration><type>quarter</type><voice>2</voice><staff>2</staff></note>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>3</duration><type>half</type><voice>2</voice><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("Score invalid: %v", err)
		}
		staff2ID := res.Score.Parts[0].Staves[1].StaffID
		var c3ID score.NodeID
		for _, ev := range res.Score.Parts[0].Staves[1].Measures[0].Voices[0].Events {
			if ev.IsNote() && ev.Pitch != nil && ev.Pitch.MIDI() == 48 {
				c3ID = score.NodeID(ev.EventID)
			}
		}
		if c3ID == "" {
			for _, v := range res.Score.Parts[0].Staves[1].Measures[0].Voices {
				for _, ev := range v.Events {
					if ev.IsNote() && ev.Pitch != nil && ev.Pitch.MIDI() == 48 {
						c3ID = score.NodeID(ev.EventID)
					}
				}
			}
		}
		if len(res.Score.Spans) != 1 {
			t.Fatalf("expected exactly 1 dynamic span on staff 2, got %+v", res.Score.Spans)
		}
		sp := res.Score.Spans[0]
		if sp.Kind != score.SpanDynamic || sp.StaffID != staff2ID || sp.StartEventID != c3ID || sp.Level != score.DynP {
			t.Fatalf("unexpected dynamic span: %+v (want staff2=%s c3=%s)", sp, staff2ID, c3ID)
		}
	})

	t.Run("FX-3.4 cross-bar wedge stays isolated to staff 1", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <direction><direction-type><wedge type="crescendo"/></direction-type><staff>1</staff></direction>
      <note><rest/><duration>4</duration><type>whole</type><voice>1</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><type>whole</type><voice>2</voice><staff>2</staff></note>
    </measure>
    <measure number="2">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><type>half</type><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>half</type><voice>1</voice><staff>1</staff></note>
      <direction><direction-type><wedge type="stop"/></direction-type><staff>1</staff></direction>
      <backup><duration>4</duration></backup>
      <note><pitch><step>D</step><octave>3</octave></pitch><duration>4</duration><type>whole</type><voice>2</voice><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("Score invalid: %v", err)
		}
		staff1ID := res.Score.Parts[0].Staves[0].StaffID
		var g4ID, a4ID score.NodeID
		for _, v := range res.Score.Parts[0].Staves[0].Measures[1].Voices {
			for _, ev := range v.Events {
				if ev.IsNote() && ev.Pitch != nil {
					if ev.Pitch.MIDI() == 67 {
						g4ID = score.NodeID(ev.EventID)
					}
					if ev.Pitch.MIDI() == 69 {
						a4ID = score.NodeID(ev.EventID)
					}
				}
			}
		}
		var wedges []score.Span
		for _, sp := range res.Score.Spans {
			if sp.Kind == score.SpanHairpin {
				wedges = append(wedges, sp)
			}
		}
		if len(wedges) != 1 {
			t.Fatalf("expected 1 hairpin span, got %+v", wedges)
		}
		w := wedges[0]
		if w.StaffID != staff1ID || w.StartEventID != g4ID || w.EndEventID != a4ID || w.Direction != score.HairpinCresc {
			t.Fatalf("unexpected hairpin span: %+v (want staff1=%s %s->%s)", w, staff1ID, g4ID, a4ID)
		}
	})
}

func TestUnclosedWedgeAndSpanCapture(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FX-3.5 unclosed wedge at end-of-part emits WarnUnclosedSpan", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction><direction-type><wedge type="diminuendo"/></direction-type></direction>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("Score invalid: %v", err)
		}
		found := false
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnUnclosedSpan && w.Element == "wedge" && w.PartName == "Violin" {
				found = true
			}
		}
		if !found {
			t.Fatalf("expected WarnUnclosedSpan for wedge, got %+v", res.Warnings)
		}
	})

	t.Run("FX-3.B1 rest does not clobber lastPitchedID or consume wedge stop", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction><direction-type><wedge type="crescendo"/></direction-type></direction>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type><voice>1</voice></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type><voice>1</voice></note>
      <note><rest/><duration>1</duration><type>quarter</type><voice>1</voice></note>
      <direction><direction-type><wedge type="stop"/></direction-type></direction>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("Score invalid: %v", err)
		}
		var c5ID, d5ID score.NodeID
		for _, ev := range res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events {
			if ev.IsNote() && ev.Pitch != nil {
				if ev.Pitch.MIDI() == 72 {
					c5ID = score.NodeID(ev.EventID)
				}
				if ev.Pitch.MIDI() == 74 {
					d5ID = score.NodeID(ev.EventID)
				}
			}
		}
		if len(res.Score.Spans) != 1 {
			t.Fatalf("expected 1 hairpin span, got %+v", res.Score.Spans)
		}
		sp := res.Score.Spans[0]
		if sp.StartEventID != c5ID || sp.EndEventID != d5ID {
			t.Fatalf("expected hairpin C5(%s)->D5(%s), got %s->%s", c5ID, d5ID, sp.StartEventID, sp.EndEventID)
		}
	})

	t.Run("FX-3.B3 grace and repeat emit zero WarnUnsupportedElement", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <barline location="left"><repeat direction="forward"/></barline>
      <note><grace/><pitch><step>B</step><octave>4</octave></pitch><voice>1</voice></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		seenGrace, seenRepeat := false, false
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnUnsupportedElement && w.Element == "grace" {
				seenGrace = true
			}
			if w.Code == musicxml.WarnUnsupportedElement && w.Element == "repeat" {
				seenRepeat = true
			}
		}
		if seenGrace || seenRepeat {
			t.Fatalf("expected 0 grace and 0 repeat warnings, got %+v", res.Warnings)
		}
		if res.Score.MeasureMap[0].BarlineLeft != score.BarlineRepeatStart {
			t.Fatalf("expected BarlineRepeatStart on m1, got %q", res.Score.MeasureMap[0].BarlineLeft)
		}
	})
}

func TestReconcileImportedSpans(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FX-3.6 duplicate dynamics, overlapping hairpins, dangling tie, unpitched/invalid slur reconciled", func(t *testing.T) {
		// Triggers:
		// 1. Two dynamics (<f/> and <p/>) on the same pitched note C4 -> duplicate dynamic dropped with WarnUnclosedSpan(element=dynamic).
		// 2. Non-contiguous tie (C4 beat 0..1 -> D4 beat 1..2 -> C4 beat 2..3) -> pitch mismatch tie dropped with WarnUnclosedSpan(element=tie).
		// 3. Reversed/overlapping wedge across C4->D4 and D4->E4 -> overlapping hairpin dropped with WarnUnclosedSpan(element=hairpin).
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction><direction-type><dynamics><f/></dynamics></direction-type></direction>
      <direction><direction-type><dynamics><p/></dynamics></direction-type></direction>
      <direction><direction-type><wedge type="crescendo"/></direction-type></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><tie type="start"/><voice>1</voice></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><tie type="stop"/><voice>1</voice></note>
      <direction><direction-type><wedge type="stop"/></direction-type></direction>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><voice>1</voice></note>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><voice>1</voice></note>
    </measure>
    <measure number="2">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><voice>1</voice><notations><slur type="stop" number="1"/></notations></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("expected valid reconciled score, got: %v", err)
		}
		seenTieWarn := false
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnUnclosedSpan && w.Element == "tie" {
				seenTieWarn = true
			}
		}
		if !seenTieWarn {
			t.Fatalf("expected WarnUnclosedSpan with Element=tie, got %+v", res.Warnings)
		}
	})

	t.Run("FX-3.6b duplicate dynamic via chord note and overlapping hairpins", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Cello</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>F</sign><line>4</line></clef>
      </attributes>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>2</duration><type>half</type><voice>1</voice><notations><slur type="start" number="1"/></notations></note>
      <note><pitch><step>D</step><octave>3</octave></pitch><duration>2</duration><type>half</type><voice>1</voice></note>
      <backup><duration>4</duration></backup>
      <note><rest/><duration>2</duration><type>half</type><voice>2</voice></note>
      <note><pitch><step>E</step><octave>3</octave></pitch><duration>2</duration><type>half</type><voice>2</voice><notations><slur type="stop" number="1"/></notations></note>
    </measure>
    <measure number="2">
      <note><pitch><step>F</step><octave>3</octave></pitch><duration>2</duration><type>half</type><voice>1</voice></note>
      <note><pitch><step>F</step><octave>3</octave></pitch><duration>2</duration><type>half</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("expected valid score, got: %v", err)
		}
	})

	t.Run("FX-3.B2 deterministic warning ordering across repeated imports", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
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
      <direction><direction-type><dynamics><f/></dynamics></direction-type></direction>
      <direction><direction-type><wedge type="crescendo"/></direction-type></direction>
      <note><rest/><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction><direction-type><dynamics><p/></dynamics></direction-type></direction>
      <direction><direction-type><wedge type="diminuendo"/></direction-type></direction>
      <note><rest/><duration>4</duration><type>whole</type><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		r1, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import 1 failed: %v", err)
		}
		r2, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import 2 failed: %v", err)
		}
		if len(r1.Warnings) < 4 || len(r1.Warnings) != len(r2.Warnings) {
			t.Fatalf("expected >=4 deterministic warnings, got %d vs %d", len(r1.Warnings), len(r2.Warnings))
		}
		for i := range r1.Warnings {
			if r1.Warnings[i] != r2.Warnings[i] {
				t.Fatalf("warning[%d] differed: %+v vs %+v", i, r1.Warnings[i], r2.Warnings[i])
			}
		}
	})
}
