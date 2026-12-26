package musicxml_test

import (
	"bytes"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func TestVoiceMapAndSparseVoices(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("sparse staff-2 voices 5 and 6 map to slots 0 and 1 across bars", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><voice>5</voice><staff>2</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>C</step><octave>2</octave></pitch><duration>4</duration><voice>6</voice><staff>2</staff></note>
    </measure>
    <measure number="2">
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>D</step><octave>3</octave></pitch><duration>4</duration><voice>6</voice><staff>2</staff></note>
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
		// Staff 2 bar 2 only has voice "6" (mapped to slot 1), so dense Voices[0..1]
		// must emit a whole-bar rest at slot 0 and D3 at slot 1 (F-07C).
		lhBar2 := res.Score.Parts[0].Staves[1].Measures[1]
		if len(lhBar2.Voices) != 2 {
			t.Fatalf("expected 2 dense voices on staff 2 bar 2, got %d", len(lhBar2.Voices))
		}
		if !lhBar2.Voices[0].Events[0].IsRest() {
			t.Fatalf("expected slot 0 to be padded rest, got %+v", lhBar2.Voices[0].Events[0])
		}
		got := lhBar2.Voices[1].Events[0]
		if !got.IsNote() || got.Pitch.MIDI() != 50 {
			t.Fatalf("expected D3 (50) in voice slot 1, got %+v", got)
		}
	})

	t.Run("empty voice defaults to 1", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Soprano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><voice>   </voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		v0 := res.Score.Parts[0].Staves[0].Measures[0].Voices[0]
		if len(v0.Events) < 2 {
			t.Fatalf("expected >= 2 events in voice 0, got %d", len(v0.Events))
		}
	})

	t.Run("F-07N1 5th voice dropped and cursor advances only for primary", func(t *testing.T) {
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
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>3</voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>4</voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>A</step><octave>3</octave></pitch><duration>2</duration><voice>5</voice></note>
      <note><chord/><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>5</voice></note>
      <note><pitch><step>B</step><octave>3</octave></pitch><duration>2</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		dropped := 0
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnExtraVoiceDropped {
				dropped++
			}
		}
		if dropped != 2 {
			t.Fatalf("expected 2 WarnExtraVoiceDropped warnings (primary + chord tone of voice 5), got %d: %+v", dropped, res.Warnings)
		}
		m0 := res.Score.Parts[0].Staves[0].Measures[0]
		if len(m0.Voices) != score.MaxVoicesPerStaff {
			t.Fatalf("expected 4 voices, got %d", len(m0.Voices))
		}
		// Verify voice 5's chord tone did not advance cursor past 2: B3 must land at index 1 (beat 2..4), not be truncated.
		v0 := m0.Voices[0]
		if len(v0.Events) != 2 || v0.Events[1].Pitch == nil || v0.Events[1].Pitch.MIDI() != 59 {
			t.Fatalf("expected B3 (59) at beat 2 in voice 0 (cursor advanced by primary only), got %+v", v0.Events)
		}
	})
}

func TestChordGroupingOrphanAndGrace(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("4-tone chord grouped ascending MIDI with deduped lyrics and zero truncation", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Soprano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note>
        <pitch><step>B</step><octave>4</octave></pitch>
        <duration>4</duration><voice>1</voice>
        <lyric number="1"><syllabic>single</syllabic><text>La</text></lyric>
      </note>
      <note>
        <chord/><pitch><step>C</step><octave>4</octave></pitch>
        <duration>4</duration><voice>1</voice>
        <lyric number="1"><syllabic>single</syllabic><text>Dup</text></lyric>
        <lyric number="2"><syllabic>single</syllabic><text>Ah</text></lyric>
      </note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnChordTruncated {
				t.Fatalf("unexpected WarnChordTruncated: %+v", res.Warnings)
			}
		}
		ev := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
		if ev.Kind != note.KindChord {
			t.Fatalf("expected KindChord, got %s", ev.Kind)
		}
		wantMIDI := []int{60, 64, 67, 71}
		pitches := ev.AllPitches()
		if len(pitches) != len(wantMIDI) {
			t.Fatalf("expected %d unique pitches, got %+v", len(wantMIDI), pitches)
		}
		for i, want := range wantMIDI {
			if pitches[i].MIDI() != want {
				t.Fatalf("pitch[%d] = %d, want %d", i, pitches[i].MIDI(), want)
			}
		}
		if len(ev.Lyrics) != 2 || ev.Lyrics[0].Text != "La" || ev.Lyrics[1].Text != "Ah" {
			t.Fatalf("expected deduped lyrics [La, Ah], got %+v", ev.Lyrics)
		}
	})

	t.Run("F-07N2 orphan chord tones ignored after bar start rest and backup", func(t *testing.T) {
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
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
      <note><rest/><duration>2</duration><voice>1</voice></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
      <backup><duration>2</duration></backup>
      <note><chord/><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) != 2 || !evs[0].IsRest() || !evs[1].IsNote() || evs[1].Pitch.MIDI() != 60 {
			t.Fatalf("expected [rest, C4], got %+v", evs)
		}
	})

	t.Run("F-07N3 grace chord tone ignored without mutating primary or cursor", func(t *testing.T) {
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
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
      <note><grace/><chord/><pitch><step>E</step><octave>4</octave></pitch><voice>1</voice></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) != 2 || !evs[0].IsNote() || !evs[1].IsNote() {
			t.Fatalf("expected two single notes [C4, D4], got %+v", evs)
		}
		graceWarns := 0
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnUnsupportedElement && w.Element == "grace" {
				graceWarns++
			}
		}
		if graceWarns != 0 {
			t.Fatalf("expected 0 grace warnings (grace now supported), got %d: %+v", graceWarns, res.Warnings)
		}
	})
}

func TestVoiceMapNaturalSortAndOverflow(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}
	xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Choir</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>10</voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><voice>a</voice></note>
    </measure>
  </part>
</score-partwise>`
	res, err := codec.Import([]byte(xmlInput))
	if err != nil {
		t.Fatalf("Import failed: %v", err)
	}
	vs := res.Score.Parts[0].Staves[0].Measures[0].Voices
	if len(vs) != 4 {
		t.Fatalf("expected 4 voices, got %d", len(vs))
	}
	// Natural sort: "1" (F4=65), "2" (A4=69), "10" (C5=72), "a" (D4=62).
	wantMIDIs := []int{65, 69, 72, 62}
	for i, want := range wantMIDIs {
		got := vs[i].Events[0].Pitch.MIDI()
		if got != want {
			t.Fatalf("voice[%d] MIDI = %d, want %d", i, got, want)
		}
	}
}

func TestPartialChordTieImport(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("2-of-4 partial chord tie emits ascending MIDI TiePitch and keeps lyric", func(t *testing.T) {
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
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><tie type="start"/><voice>1</voice><notations><tied type="start"/></notations></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><tie type="start"/><voice>1</voice><notations><tied type="start"/></notations></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
      <note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
    </measure>
    <measure number="2">
      <note>
        <pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><tie type="stop"/><voice>1</voice><notations><tied type="stop"/></notations>
        <lyric number="1"><syllabic>single</syllabic><text>Keep</text></lyric>
      </note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><tie type="stop"/><voice>1</voice><notations><tied type="stop"/></notations></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
      <note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice></note>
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
		if len(res.Score.Spans) != 2 {
			t.Fatalf("expected 2 tie spans, got %+v", res.Score.Spans)
		}
		if res.Score.Spans[0].TiePitch == nil || res.Score.Spans[0].TiePitch.MIDI() != 60 {
			t.Fatalf("span[0] TiePitch = %+v, want C4 (60)", res.Score.Spans[0].TiePitch)
		}
		if res.Score.Spans[1].TiePitch == nil || res.Score.Spans[1].TiePitch.MIDI() != 64 {
			t.Fatalf("span[1] TiePitch = %+v, want E4 (64)", res.Score.Spans[1].TiePitch)
		}
		bar2Ev := res.Score.Parts[0].Staves[0].Measures[1].Voices[0].Events[0]
		if len(bar2Ev.Lyrics) != 1 || bar2Ev.Lyrics[0].Text != "Keep" {
			t.Fatalf("expected lyric Keep on partially-tied chord, got %+v", bar2Ev.Lyrics)
		}
	})

	t.Run("fully-tied chord strips lyric with WarnLyricOnTiedNote", func(t *testing.T) {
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
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><tie type="start"/><voice>1</voice></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><tie type="start"/><voice>1</voice></note>
    </measure>
    <measure number="2">
      <note>
        <pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><tie type="stop"/><voice>1</voice>
        <lyric number="1"><syllabic>single</syllabic><text>Drop</text></lyric>
      </note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><tie type="stop"/><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		bar2Ev := res.Score.Parts[0].Staves[0].Measures[1].Voices[0].Events[0]
		if len(bar2Ev.Lyrics) != 0 {
			t.Fatalf("expected lyrics stripped on fully-tied chord, got %+v", bar2Ev.Lyrics)
		}
		found := false
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnLyricOnTiedNote {
				found = true
			}
		}
		if !found {
			t.Fatalf("expected WarnLyricOnTiedNote, got %+v", res.Warnings)
		}
	})

	t.Run("single-note tie keeps TiePitch nil", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Soprano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/><voice>1</voice></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(res.Score.Spans) != 1 || res.Score.Spans[0].TiePitch != nil {
			t.Fatalf("expected 1 single-note tie with nil TiePitch, got %+v", res.Score.Spans)
		}
	})
}

func TestExportRoundTripChordsVoicesAndStaff2Directions(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("F-07A 4+4 grand-staff voices export as 1..4 and 5..8 with zero collisions", func(t *testing.T) {
		s, err := score.NewPreset(score.PresetSATBPiano, score.Config{
			Title: "Grand 4+4", Measures: 1,
		})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		sess := session.NewFromScore(s)
		mID := s.MeasureMap[0].MeasureID
		pianoIdx := len(s.Parts) - 1
		rhPitches := []note.Pitch{
			{Step: note.StepC, Octave: 5}, {Step: note.StepA, Octave: 4},
			{Step: note.StepF, Octave: 4}, {Step: note.StepD, Octave: 4},
		}
		lhPitches := []note.Pitch{
			{Step: note.StepC, Octave: 3}, {Step: note.StepA, Octave: 2},
			{Step: note.StepF, Octave: 2}, {Step: note.StepD, Octave: 2},
		}
		for sIdx, pitches := range [][]note.Pitch{rhPitches, lhPitches} {
			stID := sess.Snapshot().Parts[pianoIdx].Staves[sIdx].StaffID
			for v := 0; v < score.MaxVoicesPerStaff; v++ {
				if v > 0 {
					if _, err := sess.Dispatch(score.AddVoiceCommand{StaffID: stID, MeasureID: mID}); err != nil {
						t.Fatalf("AddVoice staff %d v %d: %v", sIdx, v, err)
					}
				}
				vID := score.NodeID(sess.Snapshot().Parts[pianoIdx].Staves[sIdx].Measures[0].Voices[v].VoiceID)
				p := pitches[v]
				if _, err := sess.Dispatch(score.PutEventCommand{
					MeasureID: mID, VoiceID: vID, Offset: measure.MustFraction(0, 1),
					Kind: note.KindNote, Duration: measure.MustFraction(1, 1), Pitch: &p,
				}); err != nil {
					t.Fatalf("PutEvent staff %d v %d: %v", sIdx, v, err)
				}
			}
		}

		xmlBytes, err := codec.Export(sess.Snapshot())
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		for _, wantTag := range []string{"<voice>1</voice>", "<voice>4</voice>", "<voice>5</voice>", "<voice>8</voice>"} {
			if !bytes.Contains(xmlBytes, []byte(wantTag)) {
				t.Fatalf("expected %s in exported XML:\n%s", wantTag, string(xmlBytes))
			}
		}
		rt, err := codec.Import(xmlBytes)
		if err != nil {
			t.Fatalf("re-import failed: %v", err)
		}
		if len(rt.Warnings) != 0 {
			t.Fatalf("expected 0 warnings on 4+4 round-trip, got %+v", rt.Warnings)
		}
		for sIdx, want := range [][]note.Pitch{rhPitches, lhPitches} {
			vs := rt.Score.Parts[pianoIdx].Staves[sIdx].Measures[0].Voices
			if len(vs) != 4 {
				t.Fatalf("staff %d: expected 4 voices, got %d", sIdx, len(vs))
			}
			for v := 0; v < 4; v++ {
				if vs[v].Events[0].Pitch.MIDI() != want[v].MIDI() {
					t.Fatalf("staff %d voice %d: got MIDI %d, want %d", sIdx, v, vs[v].Events[0].Pitch.MIDI(), want[v].MIDI())
				}
			}
		}
	})

	t.Run("F-07B chord ties lyrics slurs and staff-2 directions round-trip cleanly", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/><voice>1</voice><staff>1</staff>
        <notations><tied type="start"/><slur type="start" number="1"/></notations>
        <lyric number="1"><syllabic>single</syllabic><text>Word</text></lyric>
      </note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><tie type="start"/><voice>1</voice><staff>1</staff><notations><tied type="stop"/><tied type="start"/></notations></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/><voice>1</voice><staff>1</staff><notations><tied type="start"/></notations></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>4</duration></backup>
      <direction><direction-type><dynamics><p/></dynamics></direction-type><staff>2</staff></direction>
      <direction><direction-type><wedge type="crescendo" number="1"/></direction-type><staff>2</staff></direction>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>2</duration><voice>5</voice><staff>2</staff></note>
      <note><pitch><step>D</step><octave>3</octave></pitch><duration>2</duration><voice>5</voice><staff>2</staff></note>
      <direction><direction-type><wedge type="stop" number="1"/></direction-type><staff>2</staff></direction>
    </measure>
    <measure number="2">
      <note>
        <pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><voice>1</voice><staff>1</staff><notations><tied type="stop"/></notations>
        <lyric number="1"><syllabic>single</syllabic><text>Hold</text></lyric>
      </note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><voice>1</voice><staff>1</staff><notations><tied type="stop"/></notations></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff><notations><slur type="stop" number="1"/></notations></note>
      <backup><duration>4</duration></backup>
      <note><pitch><step>E</step><octave>3</octave></pitch><duration>4</duration><voice>5</voice><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`
		orig, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(orig.Warnings) != 0 {
			t.Fatalf("expected 0 warnings on initial import, got %+v", orig.Warnings)
		}
		xmlBytes, err := codec.Export(orig.Score)
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		if !bytes.Contains(xmlBytes, []byte("<chord/>")) {
			t.Fatalf("expected <chord/> in exported XML:\n%s", string(xmlBytes))
		}
		if !bytes.Contains(xmlBytes, []byte("<staff>2</staff></direction>")) {
			t.Fatalf("expected <staff>2</staff> on direction in exported XML:\n%s", string(xmlBytes))
		}

		rt, err := codec.Import(xmlBytes)
		if err != nil {
			t.Fatalf("re-import failed: %v", err)
		}
		if len(rt.Warnings) != 0 {
			t.Fatalf("expected 0 warnings on round-trip, got %+v", rt.Warnings)
		}
		// Verify 3 tie spans (C4 note->chord, C4 chord->chord, E4 chord->chord) in ascending MIDI order.
		var tieMIDIs []int
		staff2ID := rt.Score.Parts[0].Staves[1].StaffID
		staff2Dyn, staff2Hp := 0, 0
		for _, sp := range rt.Score.Spans {
			switch sp.Kind {
			case score.SpanTie:
				if sp.TiePitch != nil {
					tieMIDIs = append(tieMIDIs, sp.TiePitch.MIDI())
				}
			case score.SpanDynamic:
				if sp.StaffID == staff2ID {
					staff2Dyn++
				}
			case score.SpanHairpin:
				if sp.StaffID == staff2ID {
					staff2Hp++
				}
			}
		}
		if len(tieMIDIs) != 3 || tieMIDIs[0] != 60 || tieMIDIs[1] != 60 || tieMIDIs[2] != 64 {
			t.Fatalf("unexpected round-trip tie MIDIs: %+v", tieMIDIs)
		}
		if staff2Dyn != 1 || staff2Hp != 1 {
			t.Fatalf("expected staff-2 dynamic=1 hairpin=1, got dyn=%d hp=%d", staff2Dyn, staff2Hp)
		}
		// Verify lyric "Hold" survived on partially-tied chord in bar 2.
		rhBar2Ev0 := rt.Score.Parts[0].Staves[0].Measures[1].Voices[0].Events[0]
		if len(rhBar2Ev0.Lyrics) != 1 || rhBar2Ev0.Lyrics[0].Text != "Hold" {
			t.Fatalf("expected chord lyric Hold to round-trip, got %+v", rhBar2Ev0.Lyrics)
		}
	})
}
