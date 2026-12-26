package score

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/note"
)

// encodeJW1GraceTuplet writes optional G\t... and T\t... lines only for events
// carrying Grace or Tuplet metadata, keeping plain legacy links byte-identical.
func encodeJW1GraceTuplet(b *strings.Builder, s *Score, evSeqMap map[NodeID]int) {
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						seq := evSeqMap[NodeID(ev.EventID)]
						if ev.Grace != nil {
							fmt.Fprintf(b, "G\t%d\t%s\t%d/%d\n",
								seq, ev.Grace.Kind,
								ev.Grace.DisplayDuration.Num, ev.Grace.DisplayDuration.Den)
						}
						if ev.Tuplet != nil {
							br := ""
							if ev.Tuplet.Bracket != nil {
								if *ev.Tuplet.Bracket {
									br = "1"
								} else {
									br = "0"
								}
							}
							fmt.Fprintf(b, "T\t%d\t%s\t%d\t%d\t%d/%d\t%s\t%s\n",
								seq, percentEscape(ev.Tuplet.GroupID),
								ev.Tuplet.ActualNotes, ev.Tuplet.NormalNotes,
								ev.Tuplet.WrittenDuration.Num, ev.Tuplet.WrittenDuration.Den,
								br, ev.Tuplet.ShowNumber)
						}
					}
				}
			}
		}
	}
}

func parseJW1Grace(s *Score, cols []string, evLocBySeq []jw1EventLoc) error {
	if len(cols) != 4 {
		return NewDomainError(ErrInvalidScore, "invalid JW1 grace line")
	}
	evSeq, err := strconv.Atoi(cols[1])
	if err != nil || evSeq < 0 || evSeq >= len(evLocBySeq) {
		return NewDomainError(ErrInvalidScore, "JW1 grace event out of bounds")
	}
	dispDur, err := parseFrac(cols[3])
	if err != nil {
		return err
	}
	loc := evLocBySeq[evSeq]
	ev := &s.Parts[loc.pIdx].Staves[loc.sIdx].Measures[loc.mIdx].Voices[loc.vIdx].Events[loc.evIdx]
	ev.Grace = &note.GraceMeta{
		Kind:            note.GraceKind(cols[2]),
		DisplayDuration: dispDur,
	}
	return nil
}

func parseJW1Tuplet(s *Score, cols []string, evLocBySeq []jw1EventLoc) error {
	if len(cols) != 8 {
		return NewDomainError(ErrInvalidScore, "invalid JW1 tuplet line")
	}
	evSeq, err := strconv.Atoi(cols[1])
	if err != nil || evSeq < 0 || evSeq >= len(evLocBySeq) {
		return NewDomainError(ErrInvalidScore, "JW1 tuplet event out of bounds")
	}
	actual, err1 := strconv.Atoi(cols[3])
	normal, err2 := strconv.Atoi(cols[4])
	if err1 != nil || err2 != nil {
		return NewDomainError(ErrInvalidScore, "invalid JW1 tuplet ratio")
	}
	writtenDur, err := parseFrac(cols[5])
	if err != nil {
		return err
	}
	var bracket *bool
	switch cols[6] {
	case "":
	case "1":
		b := true
		bracket = &b
	case "0":
		b := false
		bracket = &b
	default:
		return NewDomainError(ErrInvalidScore, "invalid JW1 tuplet bracket flag")
	}
	loc := evLocBySeq[evSeq]
	ev := &s.Parts[loc.pIdx].Staves[loc.sIdx].Measures[loc.mIdx].Voices[loc.vIdx].Events[loc.evIdx]
	ev.Tuplet = &note.TupletMeta{
		GroupID:         percentUnescape(cols[2]),
		ActualNotes:     actual,
		NormalNotes:     normal,
		WrittenDuration: writtenDur,
		Bracket:         bracket,
		ShowNumber:      note.TupletShowNumber(cols[7]),
	}
	return nil
}
