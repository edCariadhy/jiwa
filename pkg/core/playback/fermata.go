package playback

import (
	"math/big"
	"sort"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

type fermataInterval struct {
	start  measure.Fraction
	end    measure.Fraction
	factor measure.Fraction
}

// fermataTimeline maps exact written whole-note beats to exact *big.Rat seconds,
// stretching any beat segment covered by one or more fermatas by the maximum active factor.
// It holds zero floating-point fields so static core purity invariants remain satisfied.
type fermataTimeline struct {
	breakpoints []measure.Fraction
	rates       []*big.Rat
	cumSec      []*big.Rat
}

func fermataHoldFactor(kind note.FermataKind) measure.Fraction {
	switch kind {
	case note.FermataAngled:
		return measure.MustFraction(5, 4)
	case note.FermataSquare:
		return measure.MustFraction(2, 1)
	default:
		return measure.MustFraction(3, 2)
	}
}

func newFermataTimeline(s *score.Score, steps []unrolledStep, totalBeat measure.Fraction) fermataTimeline {
	intervals := collectFermataIntervals(s, steps, totalBeat)
	bps := collectBreakpoints(steps, totalBeat, intervals)

	segCount := len(bps) - 1
	if segCount < 0 {
		segCount = 0
	}
	rates := make([]*big.Rat, segCount)
	cumSec := make([]*big.Rat, segCount+1)
	cumSec[0] = new(big.Rat)

	for k := 0; k < segCount; k++ {
		segStart, segEnd := bps[k], bps[k+1]
		mIdx := 0
		if len(steps) > 0 {
			mIdx = steps[enclosingStepIndex(steps, segStart)].writtenMeasureIdx
		}
		tempo := s.ActiveTempo(mIdx)
		maxFactor := maxCoveringFermataFactor(intervals, segStart, segEnd)

		rate := secPerWholeNoteRat(tempo, maxFactor)
		segDur, _ := segEnd.Sub(segStart)
		segDurRat := fracToRat(segDur)
		segSec := new(big.Rat).Mul(segDurRat, rate)

		rates[k] = rate
		cumSec[k+1] = new(big.Rat).Add(cumSec[k], segSec)
	}

	return fermataTimeline{
		breakpoints: bps,
		rates:       rates,
		cumSec:      cumSec,
	}
}

func collectFermataIntervals(s *score.Score, steps []unrolledStep, totalBeat measure.Fraction) []fermataInterval {
	zero := measure.Fraction{Num: 0, Den: 1}
	var out []fermataInterval
	for _, stp := range steps {
		mIdx := stp.writtenMeasureIdx
		for _, p := range s.Parts {
			for _, st := range p.Staves {
				m := st.Measures[mIdx]
				for _, v := range m.Voices {
					pos := stp.startBeat
					for _, ev := range v.Events {
						end, _ := pos.Add(ev.Duration)
						if ev.Fermata != nil {
							sBeat := clampBeat(pos, zero, totalBeat)
							eBeat := clampBeat(end, zero, totalBeat)
							if sBeat.Cmp(eBeat) < 0 {
								out = append(out, fermataInterval{
									start:  sBeat,
									end:    eBeat,
									factor: fermataHoldFactor(*ev.Fermata),
								})
							}
						}
						pos = end
					}
				}
			}
		}
	}
	return out
}

func collectBreakpoints(steps []unrolledStep, totalBeat measure.Fraction, intervals []fermataInterval) []measure.Fraction {
	raw := make([]measure.Fraction, 0, len(steps)+1+len(intervals)*2)
	for _, stp := range steps {
		raw = append(raw, stp.startBeat)
	}
	raw = append(raw, totalBeat)
	for _, iv := range intervals {
		raw = append(raw, iv.start, iv.end)
	}
	sort.Slice(raw, func(i, j int) bool {
		return raw[i].Cmp(raw[j]) < 0
	})
	unique := make([]measure.Fraction, 0, len(raw))
	for _, b := range raw {
		if len(unique) == 0 || !unique[len(unique)-1].Equal(b) {
			unique = append(unique, b)
		}
	}
	return unique
}

func maxCoveringFermataFactor(intervals []fermataInterval, segStart, segEnd measure.Fraction) measure.Fraction {
	maxF := measure.MustFraction(1, 1)
	for _, iv := range intervals {
		if iv.start.Cmp(segStart) <= 0 && iv.end.Cmp(segEnd) >= 0 {
			if iv.factor.Cmp(maxF) > 0 {
				maxF = iv.factor
			}
		}
	}
	return maxF
}

func enclosingStepIndex(steps []unrolledStep, beat measure.Fraction) int {
	for i := len(steps) - 1; i >= 0; i-- {
		if beat.Cmp(steps[i].startBeat) >= 0 {
			return i
		}
	}
	return 0
}

func secPerWholeNoteRat(tempo score.Tempo, factor measure.Fraction) *big.Rat {
	if tempo.BPM <= 0 || tempo.BeatUnit.Num <= 0 {
		return new(big.Rat)
	}
	rate := new(big.Rat).SetFrac64(60*tempo.BeatUnit.Den, int64(tempo.BPM)*tempo.BeatUnit.Num)
	return rate.Mul(rate, fracToRat(factor))
}

func fracToRat(f measure.Fraction) *big.Rat {
	if f.Den <= 0 {
		return new(big.Rat)
	}
	return new(big.Rat).SetFrac64(f.Num, f.Den)
}

func clampBeat(b, lo, hi measure.Fraction) measure.Fraction {
	if b.Cmp(lo) < 0 {
		return lo
	}
	if b.Cmp(hi) > 0 {
		return hi
	}
	return b
}

func (ft fermataTimeline) beatToSecRat(b measure.Fraction) *big.Rat {
	if len(ft.breakpoints) == 0 || len(ft.rates) == 0 {
		return new(big.Rat)
	}
	if b.Cmp(ft.breakpoints[0]) <= 0 {
		return new(big.Rat).Set(ft.cumSec[0])
	}
	last := len(ft.breakpoints) - 1
	if b.Cmp(ft.breakpoints[last]) >= 0 {
		return new(big.Rat).Set(ft.cumSec[last])
	}
	idx := sort.Search(len(ft.breakpoints), func(i int) bool {
		return ft.breakpoints[i].Cmp(b) > 0
	}) - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= len(ft.rates) {
		idx = len(ft.rates) - 1
	}
	off, _ := b.Sub(ft.breakpoints[idx])
	deltaSec := new(big.Rat).Mul(fracToRat(off), ft.rates[idx])
	return new(big.Rat).Add(ft.cumSec[idx], deltaSec)
}

func (ft fermataTimeline) beatToSec(b measure.Fraction) float64 {
	f, _ := ft.beatToSecRat(b).Float64()
	return f
}

func (ft fermataTimeline) totalDurationSec() float64 {
	if len(ft.cumSec) == 0 {
		return 0
	}
	f, _ := ft.cumSec[len(ft.cumSec)-1].Float64()
	return f
}
