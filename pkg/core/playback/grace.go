package playback

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

type graceSlice struct {
	eventIdx int
	start    measure.Fraction
	duration measure.Fraction
}

type trailingTrim struct {
	prevEventID string
	cutoffBeat  measure.Fraction
}

// voiceGracePlan pre-computes exact rational steal intervals for every grace run
// inside a single measure's voice before TimedEvents or ornaments are emitted.
// Zero floating-point fields.
type voiceGracePlan struct {
	hostStartShift map[int]measure.Fraction
	hostEndTrim    map[int]measure.Fraction
	slicesByRun    map[int][]graceSlice
	tiedTailTrims  map[int]trailingTrim
}

func (vp voiceGracePlan) hostShift(idx int) measure.Fraction {
	if s, ok := vp.hostStartShift[idx]; ok {
		return s
	}
	return measure.Fraction{Num: 0, Den: 1}
}

func (vp voiceGracePlan) hostTrim(idx int) measure.Fraction {
	if s, ok := vp.hostEndTrim[idx]; ok {
		return s
	}
	return measure.Fraction{Num: 0, Den: 1}
}

func (vp voiceGracePlan) slicesFor(runStart int) []graceSlice {
	return vp.slicesByRun[runStart]
}

func (vp voiceGracePlan) tiedTrimFor(runStart int) (trailingTrim, bool) {
	tt, ok := vp.tiedTailTrims[runStart]
	return tt, ok
}

// graceRunScheduler computes deterministic exact-rational grace stealing plans.
type graceRunScheduler struct{}

func newGraceRunScheduler() graceRunScheduler {
	return graceRunScheduler{}
}

func (gs graceRunScheduler) planVoice(
	stepIdx int,
	events []note.Event,
	barStart measure.Fraction,
	totalBeat measure.Fraction,
	tg tieGraph,
) voiceGracePlan {
	vp := voiceGracePlan{
		hostStartShift: make(map[int]measure.Fraction),
		hostEndTrim:    make(map[int]measure.Fraction),
		slicesByRun:    make(map[int][]graceSlice),
		tiedTailTrims:  make(map[int]trailingTrim),
	}

	pos := barStart
	lastPitchedIdx := -1
	lastPitchedEnd := measure.Fraction{Num: 0, Den: 1}
	lastRestDur := measure.Fraction{Num: 0, Den: 1}
	lastRestEnd := measure.Fraction{Num: 0, Den: 1}
	zero := measure.Fraction{Num: 0, Den: 1}

	i := 0
	for i < len(events) {
		ev := events[i]
		if ev.Grace == nil {
			end, _ := pos.Add(ev.Duration)
			if ev.IsPitched() {
				lastPitchedIdx = i
				lastPitchedEnd = end
			} else if ev.IsRest() {
				lastRestDur = ev.Duration
				lastRestEnd = end
			}
			pos = end
			i++
			continue
		}

		runStart := i
		for i < len(events) && events[i].Grace != nil {
			i++
		}
		runEnd := i
		k := runEnd - runStart

		// Case 1: Leading grace run before a pitched host note in the same voice/measure.
		if runEnd < len(events) && events[runEnd].IsPitched() {
			host := events[runEnd]
			steal := leadingGraceSteal(events[runStart].Grace.Kind, host, k)
			if steal.IsPositive() {
				vp.slicesByRun[runStart] = buildEqualSlices(runStart, k, pos, steal)
				vp.hostStartShift[runEnd] = steal
			}
			continue
		}

		// Case 2a: Trailing Nachschlag stealing from preceding pitched event.
		if lastPitchedIdx >= 0 {
			prevEv := events[lastPitchedIdx]
			steal := acciaccaturaSteal(prevEv.Duration, k)
			graceStart, _ := lastPitchedEnd.Sub(steal)
			if graceStart.Cmp(zero) < 0 {
				graceStart = zero
			}
			actualSteal, _ := lastPitchedEnd.Sub(graceStart)
			if actualSteal.IsPositive() {
				vp.slicesByRun[runStart] = buildEqualSlices(runStart, k, graceStart, actualSteal)
				anyCont, allCont := tieContinuationStatus(stepIdx, prevEv, tg)
				if !allCont {
					vp.hostEndTrim[lastPitchedIdx] = actualSteal
				}
				if anyCont {
					vp.tiedTailTrims[runStart] = trailingTrim{
						prevEventID: prevEv.EventID,
						cutoffBeat:  graceStart,
					}
				}
			}
			continue
		}

		// Case 2b: Rest-only fallback (no preceding pitched note in voice/measure).
		if runEnd < len(events) && events[runEnd].IsRest() {
			steal := acciaccaturaSteal(events[runEnd].Duration, k)
			endBeat, _ := pos.Add(steal)
			if endBeat.Cmp(totalBeat) > 0 {
				steal, _ = totalBeat.Sub(pos)
			}
			if steal.IsPositive() {
				vp.slicesByRun[runStart] = buildEqualSlices(runStart, k, pos, steal)
			}
			continue
		}
		if lastRestDur.IsPositive() {
			steal := acciaccaturaSteal(lastRestDur, k)
			graceStart, _ := lastRestEnd.Sub(steal)
			if graceStart.Cmp(zero) < 0 {
				graceStart = zero
			}
			actualSteal, _ := lastRestEnd.Sub(graceStart)
			if actualSteal.IsPositive() {
				vp.slicesByRun[runStart] = buildEqualSlices(runStart, k, graceStart, actualSteal)
			}
		}
	}
	return vp
}

func leadingGraceSteal(kind note.GraceKind, host note.Event, k int) measure.Fraction {
	if kind == note.GraceAppoggiatura {
		if isDottedBaseDuration(host) {
			s, _ := host.Duration.Div(measure.MustFraction(3, 1))
			return s
		}
		s, _ := host.Duration.Div(measure.MustFraction(2, 1))
		return s
	}
	return acciaccaturaSteal(host.Duration, k)
}

func acciaccaturaSteal(refDur measure.Fraction, k int) measure.Fraction {
	nominal := measure.MustFraction(int64(k), 32)
	capDur, _ := refDur.Div(measure.MustFraction(4, 1))
	if capDur.Cmp(nominal) < 0 {
		return capDur
	}
	return nominal
}

func isDottedBaseDuration(ev note.Event) bool {
	base := ev.Duration
	if ev.Tuplet != nil {
		base = ev.Tuplet.WrittenDuration
	}
	_, dots, ok := base.DecomposeWestern()
	return ok && dots > 0
}

func buildEqualSlices(runStart, k int, start, total measure.Fraction) []graceSlice {
	if k <= 0 || !total.IsPositive() {
		return nil
	}
	step, _ := total.Div(measure.MustFraction(int64(k), 1))
	slices := make([]graceSlice, k)
	cur := start
	acc := measure.Fraction{Num: 0, Den: 1}
	for j := 0; j < k; j++ {
		d := step
		if j == k-1 {
			d, _ = total.Sub(acc)
		}
		slices[j] = graceSlice{
			eventIdx: runStart + j,
			start:    cur,
			duration: d,
		}
		cur, _ = cur.Add(d)
		acc, _ = acc.Add(d)
	}
	return slices
}

func tieContinuationStatus(stepIdx int, ev note.Event, tg tieGraph) (anyCont, allCont bool) {
	pitches := ev.AllPitches()
	if len(pitches) == 0 {
		return false, false
	}
	allCont = true
	for _, p := range pitches {
		if tg.isContinuation(stepIdx, ev.EventID, p.MIDI()) {
			anyCont = true
		} else {
			allCont = false
		}
	}
	return anyCont, allCont
}

func trimEmittedTail(
	events *[]TimedEvent,
	stepIdx int,
	prevEventID string,
	cutoffBeat measure.Fraction,
	beatToSec func(measure.Fraction) float64,
) {
	src := *events
	cutoffSec := beatToSec(cutoffBeat)
	out := src[:0]
	for _, te := range src {
		if te.tailStepIdx != stepIdx {
			out = append(out, te)
			continue
		}
		belongs := te.EventID == prevEventID
		if !belongs && len(te.TiedEventIDs) > 0 {
			belongs = te.TiedEventIDs[len(te.TiedEventIDs)-1] == prevEventID
		}
		if !belongs {
			out = append(out, te)
			continue
		}
		if te.StartBeat.Cmp(cutoffBeat) >= 0 {
			continue
		}
		endBeat, _ := te.StartBeat.Add(te.DurationBeat)
		if endBeat.Cmp(cutoffBeat) > 0 {
			newDur, _ := cutoffBeat.Sub(te.StartBeat)
			if !newDur.IsPositive() {
				continue
			}
			te.DurationBeat = newDur
			te.DurationSec = cutoffSec - te.StartSec
		}
		out = append(out, te)
	}
	*events = out
}
