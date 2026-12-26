package score

import (
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestJW1GraceTupletRoundTripAndLegacyCompat(t *testing.T) {
	// F-01C / M-04: plain score emits zero G\t or T\t lines and re-encodes byte-identically.
	plain := newTestScore(t)
	mID := plain.MeasureMap[0].MeasureID
	vID := NodeID(plain.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	e5 := note.Pitch{Step: note.StepE, Octave: 5}

	plain, _, _, _, _, err := plain.Apply(PutEventCommand{
		MeasureID: mID, VoiceID: vID, Offset: mf(0, 1), Kind: note.KindNote, Duration: mf(1, 4), Pitch: &c5,
	})
	if err != nil {
		t.Fatal(err)
	}
	plainRaw := serializeJW1(plain)
	if strings.Contains(plainRaw, "\nG\t") || strings.Contains(plainRaw, "\nT\t") {
		t.Fatalf("F-01C / M-04: plain jw1 payload emitted G/T lines:\n%s", plainRaw)
	}
	codec := RehearsalLinkCodec{}
	plainLink, err := codec.Encode(plain, RehearsalLinkParams{})
	if err != nil {
		t.Fatalf("Encode plain link: %v", err)
	}
	plainDecoded, err := codec.Decode(plainLink.Hash)
	if err != nil {
		t.Fatalf("Decode plain link: %v", err)
	}
	plainLink2, err := codec.Encode(plainDecoded.Score, RehearsalLinkParams{})
	if err != nil {
		t.Fatalf("re-Encode plain link: %v", err)
	}
	if plainLink.Hash != plainLink2.Hash {
		t.Fatalf("F-01C: plain link did not re-encode byte-identically")
	}

	// F-01D: acciaccatura, appoggiatura, grace chord, trailing Nachschlag, 3:2 triplet (2 notes + rest), 9:6 non-coprime tuplet.
	s := newTestScore(t)
	brFalse := false
	tm32 := &note.TupletMeta{GroupID: "tup_32", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mf(1, 8), Bracket: &brFalse, ShowNumber: note.TupletShowActual}
	tm96 := &note.TupletMeta{GroupID: "tup_96", ActualNotes: 9, NormalNotes: 6, WrittenDuration: mf(1, 16), ShowNumber: note.TupletShowBoth}

	graceChord := note.Event{
		EventID: string(s.MintID(PrefixEvent)), Kind: note.KindChord, Duration: mf(0, 1),
		Pitches: []note.Pitch{c5, e5},
		Grace:   &note.GraceMeta{Kind: note.GraceAcciaccatura, DisplayDuration: mf(1, 16)},
	}
	s.Parts[0].Staves[0].Measures[0].Voices[0].Events = []note.Event{
		mustGrace(t, s.MintID(PrefixEvent), note.GraceAcciaccatura, mf(1, 8), d5),
		{EventID: string(s.MintID(PrefixEvent)), Kind: note.KindNote, Duration: mf(1, 12), Pitch: &c5, Tuplet: tm32.Clone()},
		{EventID: string(s.MintID(PrefixEvent)), Kind: note.KindRest, Duration: mf(1, 12), Tuplet: tm32.Clone()},
		{EventID: string(s.MintID(PrefixEvent)), Kind: note.KindNote, Duration: mf(1, 12), Pitch: &e5, Tuplet: tm32.Clone()},
		graceChord,
		{EventID: string(s.MintID(PrefixEvent)), Kind: note.KindNote, Duration: mf(1, 24), Pitch: &c5, Tuplet: tm96.Clone()},
		note.NewRest(string(s.MintID(PrefixEvent)), mf(17, 24)),
		mustGrace(t, s.MintID(PrefixEvent), note.GraceAppoggiatura, mf(1, 8), d5),
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("rich score invalid: %v", err)
	}

	link, err := codec.Encode(s, RehearsalLinkParams{})
	if err != nil {
		t.Fatalf("Encode rich link: %v", err)
	}
	decoded, err := codec.Decode(link.Hash)
	if err != nil {
		t.Fatalf("Decode rich link: %v", err)
	}
	gotEvs := decoded.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(gotEvs) != 8 {
		t.Fatalf("expected 8 events after jw1 round-trip, got %d", len(gotEvs))
	}
	if !gotEvs[0].IsGrace() || gotEvs[0].Grace.Kind != note.GraceAcciaccatura {
		t.Fatalf("lost acciaccatura: %+v", gotEvs[0])
	}
	if !gotEvs[4].IsChord() || !gotEvs[4].IsGrace() {
		t.Fatalf("lost grace chord: %+v", gotEvs[4])
	}
	if !gotEvs[7].IsGrace() || gotEvs[7].Grace.Kind != note.GraceAppoggiatura {
		t.Fatalf("lost trailing appoggiatura: %+v", gotEvs[7])
	}
	if gotEvs[1].Tuplet == nil || gotEvs[1].Tuplet.GroupID != "tup_32" || gotEvs[1].Tuplet.Bracket == nil || *gotEvs[1].Tuplet.Bracket {
		t.Fatalf("lost 3:2 tuplet metadata: %+v", gotEvs[1].Tuplet)
	}
	if gotEvs[5].Tuplet == nil || gotEvs[5].Tuplet.ActualNotes != 9 || gotEvs[5].Tuplet.NormalNotes != 6 || gotEvs[5].Tuplet.ShowNumber != note.TupletShowBoth {
		t.Fatalf("lost non-coprime 9:6 tuplet metadata: %+v", gotEvs[5].Tuplet)
	}

	// JSON round-trip preserves everything identically.
	jsonBytes, err := EncodeJSON(s)
	if err != nil {
		t.Fatalf("EncodeJSON: %v", err)
	}
	jsonDecoded, err := DecodeJSON(jsonBytes)
	if err != nil {
		t.Fatalf("DecodeJSON: %v", err)
	}
	if !measureEqual(s.Parts[0].Staves[0].Measures[0], jsonDecoded.Parts[0].Staves[0].Measures[0]) {
		t.Fatal("JSON round-trip altered grace/tuplet measure")
	}
}

func TestJW1GraceTupletNegatives(t *testing.T) {
	base := "JW1\t\t\t1\nM\tts=4/4,ks=0:major,tp=120:1/4\nP\tmelody\tMel\tMel\ttreble\nV\t0\t0\t0\t0\tr:1/1\n"
	cases := []struct {
		name string
		raw  string
	}{
		{"bad G column count", base + "G\t0\tacciaccatura\n"},
		{"G evSeq out of bounds", base + "G\t9\tacciaccatura\t1/8\n"},
		{"bad G kind", base + "G\t0\tmordent\t1/8\n"},
		{"bad T column count", base + "T\t0\ttup_1\t3\t2\n"},
		{"T evSeq out of bounds", base + "T\t9\ttup_1\t3\t2\t1/8\t\tactual\n"},
		{"bad T ratio", base + "T\t0\ttup_1\tx\t2\t1/8\t\tactual\n"},
		{"bad T bracket", base + "T\t0\ttup_1\t3\t2\t1/8\tyes\tactual\n"},
		{"zero-duration chord missing G line", "JW1\t\t\t1\nM\tts=4/4,ks=0:major,tp=120:1/4\nP\tmelody\tMel\tMel\ttreble\nV\t0\t0\t0\t0\tc:C5,E5:0/1 r:1/1\n"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := parseJW1(tc.raw); err == nil {
				t.Fatalf("expected error for malformed jw1 %s", tc.name)
			}
		})
	}
}
