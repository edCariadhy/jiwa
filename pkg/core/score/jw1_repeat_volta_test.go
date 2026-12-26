package score

import (
	"strings"
	"testing"
)

func TestJW1RepeatVoltaLegacyByteIdentical(t *testing.T) {
	// F-01C: legacy scores encode without bl=, br=, rt=, vo= and round-trip byte-identically.
	s := NewDefault()
	ser := serializeJW1(s)
	for _, tok := range []string{"bl=", "br=", "rt=", "vo="} {
		if strings.Contains(ser, tok) {
			t.Fatalf("legacy JW1 must omit %q, got:\n%s", tok, ser)
		}
	}
	decoded, err := parseJW1(ser)
	if err != nil {
		t.Fatalf("parseJW1 legacy: %v", err)
	}
	if reser := serializeJW1(decoded); reser != ser {
		t.Fatalf("legacy JW1 not byte-identical:\nwant:\n%s\ngot:\n%s", ser, reser)
	}
}

func TestJW1RepeatVoltaRoundTrip(t *testing.T) {
	// F-01D: full barlines, repeatTimes, multi-bar closed & open voltas, special punctuation in text.
	s := newTestScoreWithMeasures(t, 4)
	s.MeasureMap[0].BarlineLeft = BarlineRepeatStart
	s.MeasureMap[0].BarlineRight = BarlineDouble
	s.MeasureMap[1].BarlineRight = BarlineRepeatEnd
	s.MeasureMap[1].RepeatTimes = 3
	s.MeasureMap[1].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1., 2.; fine", OpenRight: false}
	s.MeasureMap[2].Volta = &VoltaMeta{GroupID: "vol_1", Numbers: []int{1, 2}, Text: "1., 2.; fine", OpenRight: false}
	s.MeasureMap[3].BarlineRight = BarlineFinal
	s.MeasureMap[3].Volta = &VoltaMeta{GroupID: "vol_2", Numbers: []int{3}, Text: "3. (1+2)", OpenRight: true}

	ser := serializeJW1(s)
	for _, want := range []string{"bl=repeat-start", "br=double", "br=repeat-end", "rt=3", "br=final", "vo=vol_1:1+2:0:"} {
		if !strings.Contains(ser, want) {
			t.Fatalf("expected %q in JW1:\n%s", want, ser)
		}
	}

	decoded, err := parseJW1(ser)
	if err != nil {
		t.Fatalf("parseJW1: %v", err)
	}
	for i := range s.MeasureMap {
		if !measureMetaEqual(s.MeasureMap[i], decoded.MeasureMap[i]) {
			t.Fatalf("measure %d mismatch after JW1 round-trip:\nwant=%+v\ngot=%+v", i, s.MeasureMap[i], decoded.MeasureMap[i])
		}
	}

	codec := RehearsalLinkCodec{}
	encRes, err := codec.Encode(s, RehearsalLinkParams{Mode: "rehearse"})
	if err != nil {
		t.Fatalf("RehearsalLinkCodec.Encode: %v", err)
	}
	decRes, err := codec.Decode(encRes.Hash)
	if err != nil {
		t.Fatalf("RehearsalLinkCodec.Decode: %v", err)
	}
	for i := range s.MeasureMap {
		if !measureMetaEqual(s.MeasureMap[i], decRes.Score.MeasureMap[i]) {
			t.Fatalf("measure %d mismatch after RehearsalLinkCodec round-trip", i)
		}
	}
}

func TestJW1RepeatVoltaNegative(t *testing.T) {
	base := newTestScoreWithMeasures(t, 3)
	ser := serializeJW1(base)
	lines := strings.Split(ser, "\n")

	replaceMLine := func(mLine string) string {
		cp := make([]string, len(lines))
		copy(cp, lines)
		cp[1] = mLine
		return strings.Join(cp, "\n")
	}

	cases := []struct {
		name  string
		mLine string
	}{
		{"malformed rt", "M\tts=4/4,ks=0:major,tp=120:1/4,rt=abc;;"},
		{"invalid bl=final", "M\tts=4/4,ks=0:major,tp=120:1/4,bl=final;;"},
		{"rt=17 out of range", "M\tts=4/4,ks=0:major,tp=120:1/4,br=repeat-end,rt=17;;"},
		{"malformed vo field count", "M\tts=4/4,ks=0:major,tp=120:1/4,vo=bad;;"},
		{"invalid vo number", "M\tts=4/4,ks=0:major,tp=120:1/4,vo=v1:x:0:;;"},
		{"empty vo numbers", "M\tts=4/4,ks=0:major,tp=120:1/4,vo=v1::0:;;"},
		{"invalid vo openRight", "M\tts=4/4,ks=0:major,tp=120:1/4,vo=v1:1:2:;;"},
		{"non-contiguous vo group", "M\tts=4/4,ks=0:major,tp=120:1/4,vo=v1:1:0:;;vo=v1:1:0:"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := parseJW1(replaceMLine(tc.mLine))
			if err == nil {
				t.Fatalf("expected error for %s, got nil", tc.name)
			}
			de, ok := err.(*DomainError)
			if !ok || de.Code != ErrInvalidScore {
				t.Fatalf("expected ErrInvalidScore for %s, got %T (%v)", tc.name, err, err)
			}
		})
	}
}
