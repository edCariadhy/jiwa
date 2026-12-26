package playback

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	maxRepeatJumpsPerBarline = 16
	minUnrolledStepsCap      = 512
	unrolledStepsMultiplier  = 8
)

// unrolledStep represents one performed occurrence of a written measure in an
// unrolled playback timeline. Zero floating-point fields.
type unrolledStep struct {
	stepIdx           int
	writtenMeasureIdx int
	pass              int
	startBeat         measure.Fraction
	durationBeat      measure.Fraction
}

func (us unrolledStep) endBeat() measure.Fraction {
	end, _ := us.startBeat.Add(us.durationBeat)
	return end
}

type stepEventKey struct {
	stepIdx int
	eventID string
}

// repeatUnroller expands a Score's MeasureMap repeats and voltas into a bounded,
// deterministic sequence of unrolledStep values using exact rational beats.
type repeatUnroller struct{}

func newRepeatUnroller() repeatUnroller {
	return repeatUnroller{}
}

func (repeatUnroller) unroll(s *score.Score) ([]unrolledStep, measure.Fraction, error) {
	barCount := len(s.MeasureMap)
	maxSteps := max(barCount*unrolledStepsMultiplier, minUnrolledStepsCap)
	steps := make([]unrolledStep, 0, barCount)
	jumpCounts := make(map[int]int)

	m := 0
	repeatStart := 0
	pass := 1
	curBeat := measure.Fraction{Num: 0, Den: 1}

	for m >= 0 && m < barCount && len(steps) < maxSteps {
		meta := s.MeasureMap[m]
		if meta.BarlineLeft == score.BarlineRepeatStart && m != repeatStart {
			repeatStart = m
			pass = 1
		}
		if meta.Volta != nil && !meta.Volta.ContainsPass(pass) {
			gid := meta.Volta.GroupID
			for m < barCount && s.MeasureMap[m].Volta != nil && s.MeasureMap[m].Volta.GroupID == gid {
				m++
			}
			if m < barCount && s.MeasureMap[m].Volta == nil {
				pass = 1
				repeatStart = m
			}
			continue
		}

		dur := s.EffectiveCapacity(m)
		nextBeat, err := curBeat.Add(dur)
		if err != nil {
			return nil, measure.Fraction{}, score.ToDomainError(err)
		}
		steps = append(steps, unrolledStep{
			stepIdx:           len(steps),
			writtenMeasureIdx: m,
			pass:              pass,
			startBeat:         curBeat,
			durationBeat:      dur,
		})
		curBeat = nextBeat

		if meta.BarlineRight.IsRepeatEnd() {
			totalPasses := resolveRepeatTotalPasses(s.MeasureMap, m)
			maxJumps := min(totalPasses-1, maxRepeatJumpsPerBarline)
			if pass < totalPasses && jumpCounts[m] < maxJumps {
				jumpCounts[m]++
				pass++
				m = repeatStart
				continue
			}
			m++
			pass = 1
			repeatStart = m
			continue
		}
		if meta.Volta != nil && isLastBarOfVoltaGroup(s.MeasureMap, m) {
			m++
			pass = 1
			repeatStart = m
			continue
		}
		m++
	}
	return steps, curBeat, nil
}

func resolveRepeatTotalPasses(mm []score.MeasureMeta, m int) int {
	if mm[m].RepeatTimes >= score.MinRepeatTimes {
		return mm[m].RepeatTimes
	}
	maxEnding := 2
	for j := m; j >= 0 && mm[j].Volta != nil; j-- {
		if n := mm[j].Volta.MaxNumber(); n > maxEnding {
			maxEnding = n
		}
	}
	for j := m + 1; j < len(mm) && mm[j].Volta != nil; j++ {
		if n := mm[j].Volta.MaxNumber(); n > maxEnding {
			maxEnding = n
		}
	}
	return maxEnding
}

func isLastBarOfVoltaGroup(mm []score.MeasureMeta, m int) bool {
	if mm[m].Volta == nil {
		return false
	}
	if m+1 >= len(mm) || mm[m+1].Volta == nil {
		return true
	}
	return mm[m+1].Volta.GroupID != mm[m].Volta.GroupID
}

func buildStepIndex(s *score.Score, steps []unrolledStep) (
	evTiming map[stepEventKey]eventTiming,
	stepsByEventID map[string][]int,
	measureByEventID map[string]int,
) {
	evTiming = make(map[stepEventKey]eventTiming)
	stepsByEventID = make(map[string][]int)
	measureByEventID = make(map[string]int)

	for _, stp := range steps {
		mIdx := stp.writtenMeasureIdx
		for _, p := range s.Parts {
			for _, st := range p.Staves {
				m := st.Measures[mIdx]
				for _, v := range m.Voices {
					pos := stp.startBeat
					for _, ev := range v.Events {
						end, _ := pos.Add(ev.Duration)
						evTiming[stepEventKey{stepIdx: stp.stepIdx, eventID: ev.EventID}] = eventTiming{
							onsetBeat: pos,
							endBeat:   end,
							staffID:   st.StaffID,
							event:     ev,
						}
						stepsByEventID[ev.EventID] = append(stepsByEventID[ev.EventID], stp.stepIdx)
						measureByEventID[ev.EventID] = mIdx
						pos = end
					}
				}
			}
		}
	}
	return evTiming, stepsByEventID, measureByEventID
}
