package playback

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

type tieNodeKey struct {
	eventID string
	midi    int
}

// tieGraph resolves per-MIDI tie chains across single-note and chord boundaries
// using exact rational durations only (zero floating-point state).
type tieGraph struct {
	next map[tieNodeKey]tieNodeKey
	prev map[tieNodeKey]tieNodeKey
	head map[tieNodeKey]string
}

func newTieGraph(s *score.Score, evTiming map[string]eventTiming) tieGraph {
	g := tieGraph{
		next: make(map[tieNodeKey]tieNodeKey),
		prev: make(map[tieNodeKey]tieNodeKey),
		head: make(map[tieNodeKey]string),
	}
	for _, sp := range s.Spans {
		if sp.Kind != score.SpanTie {
			continue
		}
		startT, okS := evTiming[string(sp.StartEventID)]
		endT, okE := evTiming[string(sp.EndEventID)]
		if !okS || !okE {
			continue
		}
		midi, err := sp.ResolveTieMIDI(startT.event, endT.event)
		if err != nil {
			continue
		}
		from := tieNodeKey{eventID: string(sp.StartEventID), midi: midi}
		to := tieNodeKey{eventID: string(sp.EndEventID), midi: midi}
		g.next[from] = to
		g.prev[to] = from
	}

	for node := range g.prev {
		cur := node
		seen := map[tieNodeKey]bool{cur: true}
		for p, ok := g.prev[cur]; ok && !seen[p]; p, ok = g.prev[cur] {
			seen[p] = true
			cur = p
		}
		g.head[node] = cur.eventID
	}
	return g
}

func (g tieGraph) isContinuation(eventID string, midi int) bool {
	_, ok := g.head[tieNodeKey{eventID: eventID, midi: midi}]
	return ok
}

func (g tieGraph) resolveChain(
	eventID string,
	midi int,
	baseDur measure.Fraction,
	evTiming map[string]eventTiming,
) ([]string, measure.Fraction) {
	chainIDs := []string{eventID}
	totalDur := baseDur
	cur := tieNodeKey{eventID: eventID, midi: midi}
	seen := map[tieNodeKey]bool{cur: true}
	for nxt, ok := g.next[cur]; ok && !seen[nxt]; nxt, ok = g.next[cur] {
		seen[nxt] = true
		chainIDs = append(chainIDs, nxt.eventID)
		if nt, exists := evTiming[nxt.eventID]; exists {
			totalDur, _ = totalDur.Add(nt.event.Duration)
		}
		cur = nxt
	}
	return chainIDs, totalDur
}

func (g tieGraph) playheadTiedFrom(ev note.Event) string {
	pitches := ev.AllPitches()
	if len(pitches) == 0 {
		return ""
	}
	firstHead := ""
	for i, p := range pitches {
		headID, ok := g.head[tieNodeKey{eventID: ev.EventID, midi: p.MIDI()}]
		if !ok {
			return ""
		}
		if i == 0 {
			firstHead = headID
		}
	}
	return firstHead
}
