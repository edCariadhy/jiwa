package musicxml_test

import (
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func TestMusicXMLRoundTripAndWarningMatrix(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("lossless SATB round-trip with 0 warnings", func(t *testing.T) {
		s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{
			Title:        "Abide With Me",
			Composer:     "W. H. Monk",
			Measures:     2,
			KeySignature: note.KeySignature{Fifths: -3, Mode: "major"},
			Tempo:        score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 96},
		})
		sess := session.NewFromScore(s)
		m0, m1 := s.MeasureMap[0].MeasureID, s.MeasureMap[1].MeasureID

		// Soprano: dotted half G4 -> quarter A-natural4, slur across bars
		sStaff := s.Parts[0].Staves[0].StaffID
		sV0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
		sV1 := score.NodeID(s.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID)
		g4 := note.Pitch{Step: note.StepG, Octave: 4}
		aNat4 := note.Pitch{Step: note.StepA, Alter: 0, Octave: 4}
		r1, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: sV0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: measure.MustFraction(3, 4), Pitch: &g4})
		r2, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m1, VoiceID: sV1, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &aNat4})
		_, _ = sess.Dispatch(score.SetEventLyricsCommand{EventID: score.NodeID(r1.CreatedEventID), Lyrics: []note.Lyric{{Verse: 1, Text: "A", Syllabic: note.SyllabicBegin}}})
		_, _ = sess.Dispatch(score.SetEventLyricsCommand{EventID: score.NodeID(r2.CreatedEventID), Lyrics: []note.Lyric{{Verse: 1, Text: "bide", Syllabic: note.SyllabicEnd}}})
		_, _ = sess.Dispatch(score.AddSpanCommand{Span: score.Span{Kind: score.SpanSlur, StaffID: sStaff, VoiceSlot: 0, StartEventID: score.NodeID(r1.CreatedEventID), EndEventID: score.NodeID(r2.CreatedEventID)}})
		_, _ = sess.Dispatch(score.AddSpanCommand{Span: score.Span{Kind: score.SpanDynamic, StaffID: sStaff, StartEventID: score.NodeID(r1.CreatedEventID), Level: score.DynMF}})

		// Tenor (treble-8vb): tied Bb3(1/2) ~ Bb3(1/4)
		tStaff := s.Parts[2].Staves[0].StaffID
		tV0 := score.NodeID(s.Parts[2].Staves[0].Measures[0].Voices[0].VoiceID)
		bb3 := note.Pitch{Step: note.StepB, Alter: -1, Octave: 3}
		tr1, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: tV0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: measure.MustFraction(1, 2), Pitch: &bb3})
		tr2, _ := sess.Dispatch(score.PutEventCommand{MeasureID: m0, VoiceID: tV0, Offset: measure.MustFraction(1, 2), Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &bb3})
		_, _ = sess.Dispatch(score.AddSpanCommand{Span: score.Span{Kind: score.SpanTie, StaffID: tStaff, VoiceSlot: 0, StartEventID: score.NodeID(tr1.CreatedEventID), EndEventID: score.NodeID(tr2.CreatedEventID)}})

		xmlBytes, err := codec.Export(sess.Snapshot())
		if err != nil {
			t.Fatalf("Export failed: %v", err)
		}
		res, err := codec.Import(xmlBytes)
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if len(res.Warnings) != 0 {
			t.Fatalf("expected 0 warnings on round-trip, got %+v", res.Warnings)
		}
		if res.Score.Parts[2].Staves[0].Clef != "treble-8vb" {
			t.Fatalf("tenor clef not preserved: %s", res.Score.Parts[2].Staves[0].Clef)
		}
		bar1Note := res.Score.Parts[0].Staves[0].Measures[1].Voices[0].Events[0]
		if bar1Note.Pitch.MIDI() != 69 || bar1Note.Pitch.Alter != 0 {
			t.Fatalf("expected A-natural4 (MIDI 69, alter 0), got %+v", bar1Note.Pitch)
		}
		if len(res.Score.Spans) != 3 {
			t.Fatalf("expected 3 spans (slur, dynamic, tie), got %+v", res.Score.Spans)
		}
	})

	t.Run("unsupported tag warning matrix", func(t *testing.T) {
		xmlInput := `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Clarinet</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <transpose><chromatic>-2</chromatic></transpose>
      </attributes>
      <barline location="left"><repeat direction="forward"/></barline>
      <direction><direction-type><dynamics><sfz/></dynamics></direction-type></direction>
      <note><grace/><pitch><step>B</step><octave>4</octave></pitch><voice>1</voice></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration><tie type="start"/><voice>1</voice></note>
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>8</duration>
        <tie type="stop"/>
        <voice>1</voice>
        <notations><arpeggiate/></notations>
        <lyric number="1"><syllabic>single</syllabic><text>dropme</text></lyric>
      </note>
    </measure>
  </part>
</score-partwise>`
		res, err := codec.Import([]byte(xmlInput))
		if err != nil {
			t.Fatalf("Import failed: %v", err)
		}
		if err := res.Score.Validate(); err != nil {
			t.Fatalf("imported score invalid: %v", err)
		}
		wantCodes := map[musicxml.WarningCode]bool{
			musicxml.WarnDynamicCoerced:     false,
			musicxml.WarnUnsupportedElement: false,
			musicxml.WarnLyricOnTiedNote:    false,
		}
		for _, w := range res.Warnings {
			if w.Code == musicxml.WarnTranspositionApplied {
				t.Fatalf("unexpected WarnTranspositionApplied on lossless <transpose>: %+v", w)
			}
			wantCodes[w.Code] = true
			if w.Code == musicxml.WarnUnsupportedElement && w.Element == "repeat" {
				t.Fatalf("unexpected repeat warning: %+v", w)
			}
		}
		if res.Score.MeasureMap[0].BarlineLeft != score.BarlineRepeatStart {
			t.Fatalf("expected BarlineRepeatStart on m1, got %q", res.Score.MeasureMap[0].BarlineLeft)
		}
		for code, seen := range wantCodes {
			if !seen {
				t.Fatalf("missing expected warning code %s in %+v", code, res.Warnings)
			}
		}
		if res.Score.Parts[0].Role != score.RoleClarinet {
			t.Fatalf("expected RoleClarinet, got %q", res.Score.Parts[0].Role)
		}
		wantTr := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
		if !res.Score.Parts[0].Transpose.Equal(wantTr) {
			t.Fatalf("expected Transpose %+v, got %+v", wantTr, res.Score.Parts[0].Transpose)
		}
		if gotKS := res.Score.ActiveKeySignature(0); gotKS.Fifths != -2 || gotKS.Mode != "major" {
			t.Fatalf("expected concert key Bb major (-2), got %+v", gotKS)
		}
		// Written AST pitches preserved losslessly: grace B4 (71), C5 (72).
		evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
		if len(evs) != 3 || !evs[0].IsGrace() {
			t.Fatalf("expected [grace, C5, C5], got %+v", evs)
		}
		if evs[0].Pitch.MIDI() != 71 {
			t.Fatalf("expected written grace MIDI 71 (B4), got %d", evs[0].Pitch.MIDI())
		}
		if evs[1].Pitch.MIDI() != 72 {
			t.Fatalf("expected written MIDI 72 (C5), got %d", evs[1].Pitch.MIDI())
		}
		if len(evs[2].Lyrics) != 0 {
			t.Fatalf("expected 0 lyrics on tied continuation, got %+v", evs[2].Lyrics)
		}
		plan, err := playback.Compile(res.Score, 1)
		if err != nil {
			t.Fatalf("playback.Compile failed: %v", err)
		}
		var sawMain bool
		for _, pe := range plan.Events {
			if pe.Instrument != playback.InstrumentWoodwind {
				t.Fatalf("expected InstrumentWoodwind, got %q", pe.Instrument)
			}
			if pe.EventID == evs[1].EventID {
				sawMain = true
				if pe.MIDIPitch != 70 {
					t.Fatalf("expected sounding MIDI 70 (Bb4) for written C5, got %d", pe.MIDIPitch)
				}
			}
		}
		if !sawMain {
			t.Fatalf("missing playback event for main note %s", evs[1].EventID)
		}
	})

	t.Run("rejects score-timewise and mxl ZIP", func(t *testing.T) {
		var domErr *score.DomainError
		if _, err := codec.Import([]byte(`<score-timewise/>`)); !errors.As(err, &domErr) || domErr.Code != score.ErrUnsupportedMusicXML {
			t.Fatalf("expected ErrUnsupportedMusicXML for score-timewise, got %v", err)
		}
		if _, err := codec.Import([]byte("PK\x03\x04dummyzip")); !errors.As(err, &domErr) || domErr.Code != score.ErrUnsupportedMusicXML {
			t.Fatalf("expected ErrUnsupportedMusicXML for .mxl zip, got %v", err)
		}
	})
}
