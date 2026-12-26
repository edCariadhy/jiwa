package score

import (
	"bytes"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestJW1ExpressionLegacyByteCompat_F01C_M03(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	s := newRestFermataScore(t, 4, []note.Event{
		note.NewNote("e_1", q, pitch(note.StepC, 0, 4)),
		note.NewRest("e_2", measure.Fraction{Num: 3, Den: 4}),
	})

	jsonBytes, err := EncodeJSON(s)
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{`"articulations"`, `"fermata"`, `"ornaments"`} {
		if strings.Contains(string(jsonBytes), key) {
			t.Fatalf("F-01C/M-03 plain score JSON must omit %s, got:\n%s", key, jsonBytes)
		}
	}
	decoded, err := DecodeJSON(jsonBytes)
	if err != nil {
		t.Fatal(err)
	}
	reencoded, err := EncodeJSON(decoded)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(jsonBytes, reencoded) {
		t.Fatalf("F-01C JSON round-trip not byte-identical")
	}

	jw1 := serializeJW1(s)
	if strings.Contains(jw1, "\nE\t") {
		t.Fatalf("F-01C/M-03 plain score JW1 must emit zero E lines, got:\n%s", jw1)
	}
	parsed, err := parseJW1(jw1)
	if err != nil {
		t.Fatalf("parseJW1 plain score failed: %v", err)
	}
	if serializeJW1(parsed) != jw1 {
		t.Fatalf("F-01C plain score JW1 round-trip not byte-identical")
	}
}

func TestJW1ExpressionRoundTripAndLyricsIsolation_F01D(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4, e4, g4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4), pitch(note.StepG, 0, 4)
	fmNorm := note.FermataNormal
	fmAng := note.FermataAngled
	fmSq := note.FermataSquare

	n1 := note.NewNote("e_1", q, c4)
	n1.Articulations = []note.ArticulationKind{note.ArticStaccato, note.ArticAccent}
	n1.Fermata = &fmNorm
	n1.Ornaments = []note.OrnamentKind{note.OrnamentTrill}

	ch, _ := note.NewChord("e_2", q, []note.Pitch{c4, e4, g4})
	ch.Articulations = []note.ArticulationKind{note.ArticTenuto}
	ch.Lyrics = []note.Lyric{{Verse: 1, Text: "a:b|c", Syllabic: note.SyllabicSingle}}

	r1 := note.NewRest("e_3", q)
	r1.Fermata = &fmAng

	r2 := note.NewRest("e_4", q)
	r2.Fermata = &fmSq

	s := newRestFermataScore(t, 4, []note.Event{n1, ch, r1, r2})

	jw1 := serializeJW1(s)
	if !strings.Contains(jw1, "E\t0\tstaccato,accent\tnormal\ttrill\n") {
		t.Fatalf("expected E line for note 0, got:\n%s", jw1)
	}
	if !strings.Contains(jw1, "E\t1\ttenuto\t\t\n") {
		t.Fatalf("expected E line for chord 1, got:\n%s", jw1)
	}
	if !strings.Contains(jw1, "E\t2\t\tangled\t\n") || !strings.Contains(jw1, "E\t3\t\tsquare\t\n") {
		t.Fatalf("expected E lines for rest fermatas, got:\n%s", jw1)
	}

	parsed, err := parseJW1(jw1)
	if err != nil {
		t.Fatalf("parseJW1 expressive score failed: %v", err)
	}
	wantEvs := s.Parts[0].Staves[0].Measures[0].Voices[0].Events
	gotEvs := parsed.Parts[0].Staves[0].Measures[0].Voices[0].Events
	for i := range wantEvs {
		if !wantEvs[i].EqualExpressions(gotEvs[i]) {
			t.Fatalf("F-01D event[%d] expression mismatch:\nwant=%+v\ngot=%+v", i, wantEvs[i], gotEvs[i])
		}
	}
	if len(gotEvs[1].Lyrics) != 1 || gotEvs[1].Lyrics[0].Text != "a:b|c" {
		t.Fatalf("F-01D lyric text with delimiters corrupted: %+v", gotEvs[1].Lyrics)
	}

	// Full RehearsalLinkCodec + JSON round-trip.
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
		t.Fatalf("F-01D RehearsalLinkCodec JSON mismatch:\nwant=%s\ngot=%s", j1, j2)
	}
	// Also verify EncodeJSON/DecodeJSON preserves expressions byte-identically on s itself.
	rawS, err := EncodeJSON(s)
	if err != nil {
		t.Fatal(err)
	}
	decS, err := DecodeJSON(rawS)
	if err != nil {
		t.Fatal(err)
	}
	reS, err := EncodeJSON(decS)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(rawS, reS) {
		t.Fatalf("F-01D JSON round-trip mismatch:\nwant=%s\ngot=%s", rawS, reS)
	}
}

func TestJW1ExpressionMalformedLinesRejected(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	s := newRestFermataScore(t, 4, []note.Event{
		note.NewNote("e_1", q, pitch(note.StepC, 0, 4)),
		note.NewRest("e_2", measure.Fraction{Num: 3, Den: 4}),
	})
	base := serializeJW1(s)

	cases := []struct {
		name string
		line string
	}{
		{"too few cols", "E\t0\tstaccato\tnormal\n"},
		{"too many cols", "E\t0\tstaccato\tnormal\ttrill\textra\n"},
		{"non-numeric evSeq", "E\tabc\tstaccato\t\t\n"},
		{"out of bounds evSeq", "E\t99\tstaccato\t\t\n"},
		{"negative evSeq", "E\t-1\tstaccato\t\t\n"},
		{"rest with articulation", "E\t1\tstaccato\t\t\n"},
		{"rest with ornament", "E\t1\t\t\ttrill\n"},
		{"unsorted articulations", "E\t0\taccent,staccato\t\t\n"},
		{"invalid articulation enum", "E\t0\tstaccatissimo\t\t\n"},
		{"invalid fermata enum", "E\t0\t\tinverted\t\n"},
		{"invalid ornament enum", "E\t0\t\t\tschleifer\n"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := parseJW1(base + tc.line)
			if err == nil {
				t.Fatalf("expected error for malformed E line %q", tc.line)
			}
			assertDomainErrCode(t, err, ErrInvalidScore)
		})
	}
}
