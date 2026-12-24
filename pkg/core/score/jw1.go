package score

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func serializeJW1(s *Score) string {
	var b strings.Builder
	fmt.Fprintf(&b, "JW1\t%s\t%s\t%d\n", percentEscape(s.Metadata.Title), percentEscape(s.Metadata.Composer), len(s.MeasureMap))

	var mmTokens []string
	for _, mm := range s.MeasureMap {
		var segs []string
		if mm.TimeSignature != nil {
			segs = append(segs, fmt.Sprintf("ts=%d/%d", mm.TimeSignature.Beats, mm.TimeSignature.BeatType))
		}
		if mm.CapacityOverride != nil {
			segs = append(segs, fmt.Sprintf("cap=%d/%d", mm.CapacityOverride.Num, mm.CapacityOverride.Den))
		}
		if mm.KeySignature != nil {
			segs = append(segs, fmt.Sprintf("ks=%d:%s", mm.KeySignature.Fifths, mm.KeySignature.Mode))
		}
		if mm.Tempo != nil {
			segs = append(segs, fmt.Sprintf("tp=%d:%d/%d", mm.Tempo.BPM, mm.Tempo.BeatUnit.Num, mm.Tempo.BeatUnit.Den))
		}
		mmTokens = append(mmTokens, strings.Join(segs, ","))
	}
	b.WriteString("M\t" + strings.Join(mmTokens, ";") + "\n")

	staffSeqMap := make(map[NodeID]int)
	evSeqMap := make(map[NodeID]int)
	staffSeq := 0
	evSeq := 0

	for pIdx, p := range s.Parts {
		var clefs []string
		for _, st := range p.Staves {
			clefs = append(clefs, st.Clef)
			staffSeqMap[st.StaffID] = staffSeq
			staffSeq++
		}
		fmt.Fprintf(&b, "P\t%s\t%s\t%s\t%s\n", p.Role, percentEscape(p.Name), percentEscape(p.ShortName), strings.Join(clefs, ","))
		for sIdx, st := range p.Staves {
			for mIdx, m := range st.Measures {
				for vIdx, v := range m.Voices {
					var evTokens []string
					for _, ev := range v.Events {
						evSeqMap[NodeID(ev.EventID)] = evSeq
						evSeq++
						if ev.IsRest() {
							evTokens = append(evTokens, fmt.Sprintf("r:%d/%d", ev.Duration.Num, ev.Duration.Den))
						} else {
							tok := fmt.Sprintf("n:%s%s%d:%d/%d", ev.Pitch.Step, encodeAlter(ev.Pitch.Alter), ev.Pitch.Octave, ev.Duration.Num, ev.Duration.Den)
							if len(ev.Lyrics) > 0 {
								var lyParts []string
								for _, l := range ev.Lyrics {
									lyParts = append(lyParts, fmt.Sprintf("%d:%s:%s", l.Verse, l.Syllabic[:1], percentEscape(l.Text)))
								}
								tok += ":" + strings.Join(lyParts, "|")
							}
							evTokens = append(evTokens, tok)
						}
					}
					fmt.Fprintf(&b, "V\t%d\t%d\t%d\t%d\t%s\n", pIdx, sIdx, mIdx, vIdx, strings.Join(evTokens, " "))
				}
			}
		}
	}
	for _, sp := range s.Spans {
		sSeq := staffSeqMap[sp.StaffID]
		e1 := evSeqMap[sp.StartEventID]
		switch sp.Kind {
		case SpanTie, SpanSlur:
			e2 := evSeqMap[sp.EndEventID]
			fmt.Fprintf(&b, "S\t%s\t%d\t%d\t%d\t%d\n", sp.Kind, sSeq, sp.VoiceSlot, e1, e2)
		case SpanDynamic:
			fmt.Fprintf(&b, "S\tdynamic\t%d\t%d\t%s\n", sSeq, e1, sp.Level)
		case SpanHairpin:
			e2 := evSeqMap[sp.EndEventID]
			fmt.Fprintf(&b, "S\thairpin\t%d\t%d\t%d\t%s\n", sSeq, e1, e2, sp.Direction)
		}
	}
	return b.String()
}

func parseJW1(raw string) (*Score, error) {
	lines := strings.Split(strings.TrimSuffix(raw, "\n"), "\n")
	if len(lines) < 3 {
		return nil, NewDomainError(ErrInvalidScore, "truncated JW1 payload")
	}
	hdr := strings.Split(lines[0], "\t")
	if len(hdr) != 4 || hdr[0] != "JW1" {
		return nil, NewDomainError(ErrInvalidScore, "invalid JW1 header")
	}
	title := percentUnescape(hdr[1])
	composer := percentUnescape(hdr[2])
	barCount, err := strconv.Atoi(hdr[3])
	if err != nil || barCount < 1 {
		return nil, NewDomainError(ErrInvalidScore, "invalid JW1 measure count")
	}

	s := &Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      Metadata{Title: title, Composer: composer},
		MeasureMap:    make([]MeasureMeta, barCount),
		Spans:         []Span{},
	}
	for i := 0; i < barCount; i++ {
		s.MeasureMap[i] = MeasureMeta{MeasureID: s.MintID(PrefixMeasure), Index: i}
	}

	var staffBySeq []NodeID
	var evIDBySeq []NodeID

	for _, line := range lines[1:] {
		if line == "" {
			continue
		}
		cols := strings.Split(line, "\t")
		switch cols[0] {
		case "M":
			if len(cols) != 2 {
				return nil, NewDomainError(ErrInvalidScore, "invalid JW1 measure line")
			}
			if err := parseJW1Measures(s, cols[1], barCount); err != nil {
				return nil, err
			}
		case "P":
			if len(cols) != 5 {
				return nil, NewDomainError(ErrInvalidScore, "invalid JW1 part line")
			}
			name := percentUnescape(cols[2])
			shortName := percentUnescape(cols[3])
			clefs := strings.Split(cols[4], ",")
			p := Part{
				PartID:    s.MintID(PrefixPart),
				Role:      PartRole(cols[1]),
				Name:      name,
				ShortName: shortName,
				Staves:    make([]Staff, len(clefs)),
			}
			for sIdx, cl := range clefs {
				stID := s.MintID(PrefixStaff)
				ms := make([]Measure, barCount)
				for i := 0; i < barCount; i++ {
					ms[i] = Measure{MeasureID: s.MeasureMap[i].MeasureID}
				}
				p.Staves[sIdx] = Staff{StaffID: stID, Clef: cl, Measures: ms}
				staffBySeq = append(staffBySeq, stID)
			}
			s.Parts = append(s.Parts, p)
		case "V":
			if len(cols) != 6 {
				return nil, NewDomainError(ErrInvalidScore, "invalid JW1 voice line")
			}
			pIdx, _ := strconv.Atoi(cols[1])
			sIdx, _ := strconv.Atoi(cols[2])
			mIdx, _ := strconv.Atoi(cols[3])
			if pIdx < 0 || pIdx >= len(s.Parts) || sIdx < 0 || sIdx >= len(s.Parts[pIdx].Staves) || mIdx < 0 || mIdx >= barCount {
				return nil, NewDomainError(ErrInvalidScore, "JW1 voice target out of bounds")
			}
			vID := s.MintID(PrefixVoice)
			var events []note.Event
			for _, tok := range strings.Fields(cols[5]) {
				ev, err := decodeJW1Event(s, tok)
				if err != nil {
					return nil, err
				}
				evIDBySeq = append(evIDBySeq, NodeID(ev.EventID))
				events = append(events, ev)
			}
			s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Voices = append(s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Voices, note.Voice{
				VoiceID: string(vID), Events: events,
			})
		case "S":
			if err := parseJW1Span(s, cols, staffBySeq, evIDBySeq); err != nil {
				return nil, err
			}
		}
	}

	if err := s.Validate(); err != nil {
		return nil, err
	}
	return s, nil
}

func parseJW1Measures(s *Score, raw string, barCount int) error {
	bars := strings.Split(raw, ";")
	if len(bars) != barCount {
		return NewDomainError(ErrInvalidScore, "JW1 measureMap length mismatch")
	}
	for i, bStr := range bars {
		if bStr == "" {
			continue
		}
		for _, kv := range strings.Split(bStr, ",") {
			k, v, ok := strings.Cut(kv, "=")
			if !ok {
				continue
			}
			switch k {
			case "ts":
				a, b, _ := strings.Cut(v, "/")
				beats, _ := strconv.Atoi(a)
				bt, _ := strconv.Atoi(b)
				ts := measure.TimeSignature{Beats: beats, BeatType: bt}
				s.MeasureMap[i].TimeSignature = &ts
			case "cap":
				f, err := parseFrac(v)
				if err != nil {
					return err
				}
				s.MeasureMap[i].CapacityOverride = &f
			case "ks":
				fStr, mode, _ := strings.Cut(v, ":")
				fifths, _ := strconv.Atoi(fStr)
				ks := note.KeySignature{Fifths: fifths, Mode: mode}
				s.MeasureMap[i].KeySignature = &ks
			case "tp":
				bStr, uStr, _ := strings.Cut(v, ":")
				bpm, _ := strconv.Atoi(bStr)
				u, err := parseFrac(uStr)
				if err != nil {
					return err
				}
				tp := Tempo{BeatUnit: u, BPM: bpm}
				s.MeasureMap[i].Tempo = &tp
			}
		}
	}
	return nil
}

func parseJW1Span(s *Score, cols []string, staffBySeq, evIDBySeq []NodeID) error {
	if len(cols) < 5 {
		return NewDomainError(ErrInvalidSpan, "invalid JW1 span line")
	}
	sSeq, _ := strconv.Atoi(cols[2])
	if sSeq < 0 || sSeq >= len(staffBySeq) {
		return NewDomainError(ErrInvalidSpan, "JW1 span staff out of bounds")
	}
	stID := staffBySeq[sSeq]
	switch SpanKind(cols[1]) {
	case SpanTie, SpanSlur:
		if len(cols) != 6 {
			return NewDomainError(ErrInvalidSpan, "invalid JW1 tie/slur line")
		}
		vSlot, _ := strconv.Atoi(cols[3])
		e1, _ := strconv.Atoi(cols[4])
		e2, _ := strconv.Atoi(cols[5])
		if e1 < 0 || e1 >= len(evIDBySeq) || e2 < 0 || e2 >= len(evIDBySeq) {
			return NewDomainError(ErrInvalidSpan, "JW1 span event out of bounds")
		}
		sp := Span{Kind: SpanKind(cols[1]), StaffID: stID, VoiceSlot: vSlot, StartEventID: evIDBySeq[e1], EndEventID: evIDBySeq[e2]}
		sp.SpanID = s.MintID(sp.Prefix())
		s.Spans = append(s.Spans, sp)
	case SpanDynamic:
		e1, _ := strconv.Atoi(cols[3])
		if e1 < 0 || e1 >= len(evIDBySeq) {
			return NewDomainError(ErrInvalidSpan, "JW1 dynamic event out of bounds")
		}
		sp := Span{Kind: SpanDynamic, StaffID: stID, StartEventID: evIDBySeq[e1], Level: DynamicLevel(cols[4])}
		sp.SpanID = s.MintID(PrefixDynamic)
		s.Spans = append(s.Spans, sp)
	case SpanHairpin:
		if len(cols) != 6 {
			return NewDomainError(ErrInvalidSpan, "invalid JW1 hairpin line")
		}
		e1, _ := strconv.Atoi(cols[3])
		e2, _ := strconv.Atoi(cols[4])
		if e1 < 0 || e1 >= len(evIDBySeq) || e2 < 0 || e2 >= len(evIDBySeq) {
			return NewDomainError(ErrInvalidSpan, "JW1 hairpin event out of bounds")
		}
		sp := Span{Kind: SpanHairpin, StaffID: stID, StartEventID: evIDBySeq[e1], EndEventID: evIDBySeq[e2], Direction: HairpinDirection(cols[5])}
		sp.SpanID = s.MintID(PrefixHairpin)
		s.Spans = append(s.Spans, sp)
	}
	return nil
}

func decodeJW1Event(s *Score, tok string) (note.Event, error) {
	parts := strings.SplitN(tok, ":", 4)
	if len(parts) < 2 {
		return note.Event{}, NewDomainError(ErrInvalidScore, "invalid JW1 event token")
	}
	evID := string(s.MintID(PrefixEvent))
	if parts[0] == "r" {
		d, err := parseFrac(parts[1])
		if err != nil {
			return note.Event{}, err
		}
		return note.NewRest(evID, d), nil
	}
	if parts[0] != "n" || len(parts) < 3 {
		return note.Event{}, NewDomainError(ErrInvalidScore, "invalid JW1 note token")
	}
	p, err := decodeCompactPitch(parts[1])
	if err != nil {
		return note.Event{}, err
	}
	d, err := parseFrac(parts[2])
	if err != nil {
		return note.Event{}, err
	}
	ev := note.NewNote(evID, d, p)
	if len(parts) == 4 && parts[3] != "" {
		var lyrics []note.Lyric
		for _, lp := range strings.Split(parts[3], "|") {
			segs := strings.SplitN(lp, ":", 3)
			if len(segs) != 3 {
				continue
			}
			vNum, _ := strconv.Atoi(segs[0])
			txt := percentUnescape(segs[2])
			lyrics = append(lyrics, note.Lyric{
				Verse:    vNum,
				Syllabic: decodeSyllabicShort(segs[1]),
				Text:     txt,
			})
		}
		ev.Lyrics = lyrics
	}
	return ev, nil
}

func parseFrac(s string) (measure.Fraction, error) {
	a, b, ok := strings.Cut(s, "/")
	if !ok {
		return measure.Fraction{}, NewDomainError(ErrInvalidDuration, "malformed fraction")
	}
	num, err1 := strconv.ParseInt(a, 10, 64)
	den, err2 := strconv.ParseInt(b, 10, 64)
	if err1 != nil || err2 != nil {
		return measure.Fraction{}, NewDomainError(ErrInvalidDuration, "malformed fraction")
	}
	return measure.NewFraction(num, den)
}

func encodeAlter(a int) string {
	switch a {
	case -2:
		return "bb"
	case -1:
		return "b"
	case 1:
		return "#"
	case 2:
		return "##"
	default:
		return ""
	}
}

func decodeCompactPitch(s string) (note.Pitch, error) {
	if len(s) < 2 {
		return note.Pitch{}, NewDomainError(ErrOutOfRange, "invalid compact pitch")
	}
	step := note.PitchStep(s[:1])
	rest := s[1:]
	alter := 0
	for len(rest) > 1 && (rest[0] == '#' || rest[0] == 'b') {
		if rest[0] == '#' {
			alter++
		} else {
			alter--
		}
		rest = rest[1:]
	}
	oct, err := strconv.Atoi(rest)
	if err != nil {
		return note.Pitch{}, NewDomainError(ErrOutOfRange, "invalid compact octave")
	}
	p := note.Pitch{Step: step, Alter: alter, Octave: oct}
	if err := p.Validate(); err != nil {
		return note.Pitch{}, ToDomainError(err)
	}
	return p, nil
}

func decodeSyllabicShort(c string) note.SyllabicKind {
	switch c {
	case "b":
		return note.SyllabicBegin
	case "m":
		return note.SyllabicMiddle
	case "e":
		return note.SyllabicEnd
	default:
		return note.SyllabicSingle
	}
}
