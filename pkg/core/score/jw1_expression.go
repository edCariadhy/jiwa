package score

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/note"
)

type jw1EventLoc struct {
	pIdx  int
	sIdx  int
	mIdx  int
	vIdx  int
	evIdx int
}

// encodeJW1Expressions writes optional E\t<evSeq>\t<articCSV>\t<fermata>\t<ornCSV>
// lines only for events where HasExpressions() is true, preserving byte-identical
// legacy links for plain scores.
func encodeJW1Expressions(b *strings.Builder, s *Score, evSeqMap map[NodeID]int) {
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						if !ev.HasExpressions() {
							continue
						}
						seq := evSeqMap[NodeID(ev.EventID)]
						fmt.Fprintf(b, "E\t%d\t%s\t%s\t%s\n",
							seq,
							joinArticulations(ev.Articulations),
							formatFermata(ev.Fermata),
							joinOrnaments(ev.Ornaments),
						)
					}
				}
			}
		}
	}
}

func joinArticulations(items []note.ArticulationKind) string {
	if len(items) == 0 {
		return ""
	}
	parts := make([]string, len(items))
	for i, a := range items {
		parts[i] = string(a)
	}
	return strings.Join(parts, ",")
}

func formatFermata(f *note.FermataKind) string {
	if f == nil {
		return ""
	}
	return string(*f)
}

func joinOrnaments(items []note.OrnamentKind) string {
	if len(items) == 0 {
		return ""
	}
	parts := make([]string, len(items))
	for i, o := range items {
		parts[i] = string(o)
	}
	return strings.Join(parts, ",")
}

func parseJW1Expression(s *Score, cols []string, evLocBySeq []jw1EventLoc) error {
	if len(cols) != 5 {
		return NewDomainError(ErrInvalidScore, "invalid JW1 expression line")
	}
	evSeq, err := strconv.Atoi(cols[1])
	if err != nil || evSeq < 0 || evSeq >= len(evLocBySeq) {
		return NewDomainError(ErrInvalidScore, "JW1 expression event out of bounds")
	}
	loc := evLocBySeq[evSeq]
	ev := &s.Parts[loc.pIdx].Staves[loc.sIdx].Measures[loc.mIdx].Voices[loc.vIdx].Events[loc.evIdx]

	if cols[2] != "" {
		raw := strings.Split(cols[2], ",")
		artics := make([]note.ArticulationKind, len(raw))
		for i, item := range raw {
			artics[i] = note.ArticulationKind(item)
		}
		ev.Articulations = artics
	}
	if cols[3] != "" {
		fm := note.FermataKind(cols[3])
		ev.Fermata = &fm
	}
	if cols[4] != "" {
		raw := strings.Split(cols[4], ",")
		orns := make([]note.OrnamentKind, len(raw))
		for i, item := range raw {
			orns[i] = note.OrnamentKind(item)
		}
		ev.Ornaments = orns
	}
	return nil
}
