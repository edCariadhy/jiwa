package playback

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

type tieNodeKey struct {
	stepIdx int
	eventID string
	midi    int
}

// tieGraph resolves per-MIDI tie chains across unrolled steps, breaking ties
// cleanly across repeat jumps while sustaining linear continuations.
// Zero floating-point state.
type tieGraph struct {
	next map[tieNodeKey]tieNodeKey
	prev map[tieNodeKey]tieNodeKey
	head map[tieNodeKey]string
}

func newTieGraph(
	s *score.Score,
	steps []unrolledStep,
	evTiming map[stepEventKey]eventTiming,
	stepsByEventID map[string][]int,
	measureByEventID map[string]int,
) tieGraph {
	g := tieGraph{
		next: make(map[tieNodeKey]tieNodeKey),
		prev: make(map[tieNodeKey]tieNodeKey),
		head: make(map[tieNodeKey]string),
	}
	for _, sp := range s.Spans {
		if sp.Kind != score.SpanTie {
			continue
		}
		startID := string(sp.StartEventID)
		endID := string(sp.EndEventID)
		mStart, okMS := measureByEventID[startID]
		mEnd, okME := measureByEventID[endID]
		if !okMS || !okME {
			continue
		}
		for _, k := range stepsByEventID[startID] {
			startT, okS := evTiming[stepEventKey{stepIdx: k, eventID: startID}]
			if !okS {
				continue
			}
			targetStep := k
			if mStart != mEnd {
				if k+1 >= len(steps) || steps[k+1].writtenMeasureIdx != mEnd {
					continue
				}
				targetStep = k + 1
			}
			endT, okE := evTiming[stepEventKey{stepIdx: targetStep, eventID: endID}]
			if !okE {
				continue
			}
			midi, err := sp.ResolveTieMIDI(startT.event, endT.event)
			if err != nil {
				continue
			}
			from := tieNodeKey{stepIdx: k, eventID: startID, midi: midi}
			to := tieNodeKey{stepIdx: targetStep, eventID: endID, midi: midi}
			g.next[from] = to
			g.prev[to] = from
		}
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

func (g tieGraph) isContinuation(stepIdx int, eventID string, midi int) bool {
	_, ok := g.head[tieNodeKey{stepIdx: stepIdx, eventID: eventID, midi: midi}]
	return ok
}

func (g tieGraph) resolveChain(
	stepIdx int,
	eventID string,
	midi int,
	baseDur measure.Fraction,
	evTiming map[stepEventKey]eventTiming,
) ([]string, int, measure.Fraction) {
	chainIDs := []string{eventID}
	tailStepIdx := stepIdx
	totalDur := baseDur
	cur := tieNodeKey{stepIdx: stepIdx, eventID: eventID, midi: midi}
	seen := map[tieNodeKey]bool{cur: true}
	for nxt, ok := g.next[cur]; ok && !seen[nxt]; nxt, ok = g.next[cur] {
		seen[nxt] = true
		chainIDs = append(chainIDs, nxt.eventID)
		tailStepIdx = nxt.stepIdx
		if nt, exists := evTiming[stepEventKey{stepIdx: nxt.stepIdx, eventID: nxt.eventID}]; exists {
			totalDur, _ = totalDur.Add(nt.event.Duration)
		}
		cur = nxt
	}
	return chainIDs, tailStepIdx, totalDur
}

func (g tieGraph) playheadTiedFrom(stepIdx int, ev note.Event) string {
	pitches := ev.AllPitches()
	if len(pitches) == 0 {
		return ""
	}
	firstHead := ""
	for i, p := range pitches {
		headID, ok := g.head[tieNodeKey{stepIdx: stepIdx, eventID: ev.EventID, midi: p.MIDI()}]
		if !ok {
			return ""
		}
		if i == 0 {
			firstHead = headID
		}
	}
	return firstHead
}
