package playback

import (
	"hash/fnv"
	"sort"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

type eventTiming struct {
	onsetBeat measure.Fraction
	endBeat   measure.Fraction
	staffID   score.NodeID
	event     note.Event
}

type dynPoint struct {
	beat     measure.Fraction
	velocity int
}

type hairpinRange struct {
	startBeat measure.Fraction
	endBeat   measure.Fraction
	startVel  int
	endVel    int
}

// articulationProfile captures attack velocity delta (from tie-chain head)
// and sounding gate factor (combining head tenuto/marcato with tail staccato).
type articulationProfile struct {
	velDelta int
	gate     measure.Fraction
}

func hasArticulation(ev note.Event, target note.ArticulationKind) bool {
	for _, a := range ev.Articulations {
		if a == target {
			return true
		}
	}
	return false
}

func resolveArticulationProfile(headEv, tailEv note.Event) articulationProfile {
	velDelta := 0
	headTenuto := hasArticulation(headEv, note.ArticTenuto)
	headMarcato := hasArticulation(headEv, note.ArticMarcato)
	if hasArticulation(headEv, note.ArticAccent) {
		velDelta += 18
	}
	if headMarcato {
		velDelta += 26
	}
	if headTenuto {
		velDelta += 6
	}

	tailStaccato := hasArticulation(tailEv, note.ArticStaccato)
	tailTenuto := hasArticulation(tailEv, note.ArticTenuto)

	gate := measure.MustFraction(1, 1)
	switch {
	case tailStaccato && (headTenuto || tailTenuto):
		gate = measure.MustFraction(3, 4)
	case tailStaccato:
		gate = measure.MustFraction(1, 2)
	case headMarcato:
		gate = measure.MustFraction(3, 4)
	}
	return articulationProfile{velDelta: velDelta, gate: gate}
}

func (ap articulationProfile) velocityDelta() int {
	return ap.velDelta
}

func (ap articulationProfile) gateFactor() measure.Fraction {
	return ap.gate
}

func buildExpressionTables(
	s *score.Score,
	steps []unrolledStep,
	evTiming map[stepEventKey]eventTiming,
	stepsByEventID map[string][]int,
	measureByEventID map[string]int,
) (map[string][]dynPoint, map[string][]hairpinRange) {
	dyns := make(map[string][]dynPoint)
	for _, sp := range s.Spans {
		if sp.Kind != score.SpanDynamic {
			continue
		}
		startID := string(sp.StartEventID)
		for _, k := range stepsByEventID[startID] {
			if t, ok := evTiming[stepEventKey{stepIdx: k, eventID: startID}]; ok {
				dyns[string(sp.StaffID)] = append(dyns[string(sp.StaffID)], dynPoint{
					beat:     t.onsetBeat,
					velocity: sp.Level.Velocity(),
				})
			}
		}
	}
	for k := range dyns {
		sort.Slice(dyns[k], func(i, j int) bool { return dyns[k][i].beat.Cmp(dyns[k][j].beat) < 0 })
	}

	hps := make(map[string][]hairpinRange)
	for _, sp := range s.Spans {
		if sp.Kind != score.SpanHairpin {
			continue
		}
		startID := string(sp.StartEventID)
		endID := string(sp.EndEventID)
		mEnd, okE := measureByEventID[endID]
		if !okE {
			continue
		}
		sList := dyns[string(sp.StaffID)]
		for _, k := range stepsByEventID[startID] {
			ts, ok1 := evTiming[stepEventKey{stepIdx: k, eventID: startID}]
			if !ok1 {
				continue
			}
			for kEnd := k; kEnd < len(steps); kEnd++ {
				if kEnd > k && steps[kEnd].writtenMeasureIdx <= steps[kEnd-1].writtenMeasureIdx {
					break
				}
				if steps[kEnd].writtenMeasureIdx != mEnd {
					continue
				}
				te, ok2 := evTiming[stepEventKey{stepIdx: kEnd, eventID: endID}]
				if !ok2 || ts.onsetBeat.Cmp(te.endBeat) >= 0 {
					continue
				}
				startVel := activeDynamicVel(ts.onsetBeat, sList)
				jumpedAfter := kEnd+1 < len(steps) && steps[kEnd+1].writtenMeasureIdx <= steps[kEnd].writtenMeasureIdx
				targetVel, foundTarget := 0, false
				if !jumpedAfter {
					targetVel, foundTarget = dynamicAtOrNear(te.endBeat, sList)
				}
				if !foundTarget {
					if sp.Direction == score.HairpinCresc {
						targetVel = clampDynVelocity(startVel + 16)
					} else {
						targetVel = clampDynVelocity(startVel - 16)
					}
				}
				hps[string(sp.StaffID)] = append(hps[string(sp.StaffID)], hairpinRange{
					startBeat: ts.onsetBeat,
					endBeat:   te.endBeat,
					startVel:  startVel,
					endVel:    targetVel,
				})
				break
			}
		}
	}
	for k := range hps {
		sort.Slice(hps[k], func(i, j int) bool { return hps[k][i].startBeat.Cmp(hps[k][j].startBeat) < 0 })
	}
	return dyns, hps
}

func activeDynamicVel(beat measure.Fraction, list []dynPoint) int {
	vel := 86
	for _, d := range list {
		if d.beat.Cmp(beat) <= 0 {
			vel = d.velocity
		} else {
			break
		}
	}
	return vel
}

func dynamicAtOrNear(beat measure.Fraction, list []dynPoint) (int, bool) {
	for _, d := range list {
		if d.beat.Equal(beat) {
			return d.velocity, true
		}
	}
	return 0, false
}

func isInsideHairpin(beat measure.Fraction, hps []hairpinRange) bool {
	for _, hp := range hps {
		if beat.Cmp(hp.startBeat) >= 0 && beat.Cmp(hp.endBeat) <= 0 {
			return true
		}
	}
	return false
}

func resolveVelocityAt(beat measure.Fraction, dyns []dynPoint, hps []hairpinRange, isEnd bool) int {
	for _, hp := range hps {
		inRange := beat.Cmp(hp.startBeat) >= 0 && beat.Cmp(hp.endBeat) < 0
		if isEnd {
			inRange = beat.Cmp(hp.startBeat) > 0 && beat.Cmp(hp.endBeat) <= 0
		}
		if inRange {
			span, err1 := hp.endBeat.Sub(hp.startBeat)
			off, err2 := beat.Sub(hp.startBeat)
			if err1 == nil && err2 == nil && span.IsPositive() {
				t, err3 := off.Div(span)
				if err3 == nil {
					delta := int64(hp.endVel - hp.startVel)
					return clampVelocity(hp.startVel + int((delta*t.Num)/t.Den))
				}
			}
		}
	}
	return activeDynamicVel(beat, dyns)
}

func deterministicHumanize(partID, voiceID, eventID string, startBeat measure.Fraction) (offsetUs int, velDelta int) {
	h := fnv.New64a()
	var buf [64]byte
	b := buf[:0]
	b = append(b, partID...)
	b = append(b, '|')
	b = append(b, voiceID...)
	b = append(b, '|')
	b = append(b, eventID...)
	b = append(b, '|')
	b = appendInt64(b, startBeat.Num)
	b = append(b, '/')
	b = appendInt64(b, startBeat.Den)
	_, _ = h.Write(b)
	sum := h.Sum64()
	offsetUs = int(sum%12001) - 6000
	velDelta = int((sum>>16)%9) - 4
	return offsetUs, velDelta
}

func appendInt64(dst []byte, v int64) []byte {
	if v < 0 {
		dst = append(dst, '-')
		v = -v
	}
	if v == 0 {
		return append(dst, '0')
	}
	var tmp [20]byte
	i := len(tmp)
	for v > 0 {
		i--
		tmp[i] = byte('0' + v%10)
		v /= 10
	}
	return append(dst, tmp[i:]...)
}

func clampDynVelocity(v int) int {
	if v < 38 {
		return 38
	}
	if v > 116 {
		return 116
	}
	return v
}

func clampVelocity(v int) int {
	if v < 1 {
		return 1
	}
	if v > 127 {
		return 127
	}
	return v
}
