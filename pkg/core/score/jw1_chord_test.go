package score

import (
	"bytes"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestJW1ChordAndPartialTieRoundTrip_F01C(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4, e4, g4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4), pitch(note.StepG, 0, 4)
	a4 := pitch(note.StepA, 0, 4)

	ev1, _ := note.NewChord("e_1", q, []note.Pitch{c4, e4, g4})
	ev1, _ = ev1.WithLyrics([]note.Lyric{{Verse: 1, Text: "Hal", Syllabic: note.SyllabicSingle}})
	ev2, _ := note.NewChord("e_2", q, []note.Pitch{c4, e4, a4})
	ev2, _ = ev2.WithLyrics([]note.Lyric{{Verse: 1, Text: "le", Syllabic: note.SyllabicSingle}})
	tieE := e4
	s := newTwoBarChordScore(t, ev1, ev2, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieE},
	})
	if err := s.Validate(); err != nil {
		t.Fatal(err)
	}

	jw1 := serializeJW1(s)
	if !strings.Contains(jw1, "c:C4,E4,G4:1/4:1:s:Hal") {
		t.Fatalf("expected compact chord token in JW1, got:\n%s", jw1)
	}
	if !strings.Contains(jw1, "S\ttie\t0\t0\t0\t1\tE4") {
		t.Fatalf("expected 7-column partial tie in JW1, got:\n%s", jw1)
	}

	parsed, err := parseJW1(jw1)
	if err != nil {
		t.Fatalf("parseJW1 failed: %v", err)
	}
	if err := parsed.Validate(); err != nil {
		t.Fatalf("parsed JW1 invalid: %v", err)
	}
	got1 := parsed.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !got1.IsChord() || !got1.EqualPitches(ev1) || len(got1.Lyrics) != 1 || got1.Lyrics[0].Text != "Hal" {
		t.Fatalf("unexpected decoded chord: %+v", got1)
	}
	if len(parsed.Spans) != 1 || parsed.Spans[0].TiePitch == nil || *parsed.Spans[0].TiePitch != e4 {
		t.Fatalf("unexpected decoded partial tie: %+v", parsed.Spans)
	}

	// Reject 7th column on slur line.
	badJW1 := strings.Replace(jw1, "S\ttie\t0\t0\t0\t1\tE4", "S\tslur\t0\t0\t0\t1\tE4", 1)
	_, err = parseJW1(badJW1)
	assertDomainErrCode(t, err, ErrInvalidSpan)

	// Legacy single-note link remains 6 columns and decodes with TiePitch == nil.
	n1 := note.NewNote("e_1", q, c4)
	n2 := note.NewNote("e_2", q, c4)
	legacy := newTwoBarChordScore(t, n1, n2, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
	})
	legacyJW1 := serializeJW1(legacy)
	if !strings.Contains(legacyJW1, "S\ttie\t0\t0\t0\t1\n") {
		t.Fatalf("expected legacy 6-column tie, got:\n%s", legacyJW1)
	}
	codec := RehearsalLinkCodec{}
	encRes, err := codec.Encode(s, RehearsalLinkParams{Mode: "rehearse", Focus: "all"})
	if err != nil || !encRes.Ok {
		t.Fatalf("RehearsalLinkCodec.Encode failed: err=%v res=%+v", err, encRes)
	}
	decRes, err := codec.Decode(encRes.Hash)
	if err != nil || !decRes.Ok {
		t.Fatalf("RehearsalLinkCodec.Decode failed: err=%v res=%+v", err, decRes)
	}
	j1, _ := EncodeJSON(parsed)
	j2, _ := EncodeJSON(decRes.Score)
	if !bytes.Equal(j1, j2) {
		t.Fatalf("RehearsalLinkCodec round-trip mismatch")
	}
}

func TestVoicingTransformSkipsChordsSafely(t *testing.T) {
	s, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
	if err != nil {
		t.Fatal(err)
	}
	q := measure.Fraction{Num: 1, Den: 4}
	c4, e4, g4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4), pitch(note.StepG, 0, 4)
	m0 := s.MeasureMap[0].MeasureID
	v0 := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	s, _, _, _, _, err = s.Apply(PutChordCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.Fraction{Num: 0, Den: 1}, Duration: q, Pitches: []note.Pitch{c4, e4, g4},
	})
	if err != nil {
		t.Fatal(err)
	}
	_, _, _, _, _, err = s.Apply(ApplyVoicingTransformCommand{
		Kind: VoicingSpreadClose, MeasureID: m0, Offset: measure.Fraction{Num: 0, Den: 1},
	})
	if err != nil {
		t.Fatalf("ApplyVoicingTransform panicked or failed on chord: %v", err)
	}
}
