package playback

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

const maxTrillSlices = 32

type ornamentSlice struct {
	pitch    note.Pitch
	offset   measure.Fraction
	duration measure.Fraction
}

// ornamentRealizer subdivides a pitched event carrying ornaments into exact rational
// diatonic slices using the active measure's KeySignature. Zero floating-point fields.
type ornamentRealizer struct {
	key note.KeySignature
}

func newOrnamentRealizer(key note.KeySignature) ornamentRealizer {
	return ornamentRealizer{key: key}
}

func (or ornamentRealizer) primaryOrnament(ev note.Event) (note.OrnamentKind, bool) {
	if len(ev.Ornaments) == 0 {
		return "", false
	}
	best := ev.Ornaments[0]
	for _, o := range ev.Ornaments[1:] {
		if ornamentPriority(o) < ornamentPriority(best) {
			best = o
		}
	}
	return best, true
}

func ornamentPriority(o note.OrnamentKind) int {
	switch o {
	case note.OrnamentTrill:
		return 0
	case note.OrnamentTurn:
		return 1
	case note.OrnamentMordent:
		return 2
	default:
		return 99
	}
}

func (or ornamentRealizer) subdivide(kind note.OrnamentKind, main note.Pitch, dur measure.Fraction) []ornamentSlice {
	if !dur.IsPositive() {
		return nil
	}
	upper := main.TransposeDiatonic(1, or.key)
	lower := main.TransposeDiatonic(-1, or.key)

	switch kind {
	case note.OrnamentTrill:
		return subdivideTrill(main, upper, dur)
	case note.OrnamentTurn:
		return subdivideTurn(main, upper, lower, dur)
	case note.OrnamentMordent:
		return subdivideMordent(main, lower, dur)
	default:
		return []ornamentSlice{{pitch: main, offset: measure.Fraction{Num: 0, Den: 1}, duration: dur}}
	}
}

func subdivideTrill(main, upper note.Pitch, dur measure.Fraction) []ornamentSlice {
	half, err := dur.Div(measure.MustFraction(2, 1))
	if err != nil || !half.IsPositive() {
		return []ornamentSlice{{pitch: main, offset: measure.Fraction{Num: 0, Den: 1}, duration: dur}}
	}
	step := measure.MustFraction(1, 32)
	if half.Cmp(step) < 0 {
		step = half
	}
	q, err := dur.Div(step)
	count := int(q.Num / q.Den)
	if err != nil || count < 2 {
		count = 2
	}
	if count > maxTrillSlices {
		count = maxTrillSlices
	}

	slices := make([]ornamentSlice, count)
	offset := measure.Fraction{Num: 0, Den: 1}
	for i := 0; i < count; i++ {
		p := main
		if i%2 == 1 {
			p = upper
		}
		d := step
		if i == count-1 {
			d, _ = dur.Sub(offset)
		}
		slices[i] = ornamentSlice{pitch: p, offset: offset, duration: d}
		offset, _ = offset.Add(d)
	}
	return slices
}

func subdivideTurn(main, upper, lower note.Pitch, dur measure.Fraction) []ornamentSlice {
	q, err := dur.Div(measure.MustFraction(4, 1))
	if err != nil || !q.IsPositive() {
		return []ornamentSlice{{pitch: main, offset: measure.Fraction{Num: 0, Den: 1}, duration: dur}}
	}
	pitches := [4]note.Pitch{upper, main, lower, main}
	slices := make([]ornamentSlice, 4)
	offset := measure.Fraction{Num: 0, Den: 1}
	for i, p := range pitches {
		d := q
		if i == 3 {
			d, _ = dur.Sub(offset)
		}
		slices[i] = ornamentSlice{pitch: p, offset: offset, duration: d}
		offset, _ = offset.Add(d)
	}
	return slices
}

func subdivideMordent(main, lower note.Pitch, dur measure.Fraction) []ornamentSlice {
	threshold := measure.MustFraction(1, 4)
	var d0, d1, d2 measure.Fraction
	if dur.Cmp(threshold) >= 0 {
		step := measure.MustFraction(1, 32)
		d0, d1 = step, step
		twoSteps, _ := step.Add(step)
		d2, _ = dur.Sub(twoSteps)
	} else {
		third, err := dur.Div(measure.MustFraction(3, 1))
		if err != nil || !third.IsPositive() {
			return []ornamentSlice{{pitch: main, offset: measure.Fraction{Num: 0, Den: 1}, duration: dur}}
		}
		d0, d1 = third, third
		twoThirds, _ := third.Add(third)
		d2, _ = dur.Sub(twoThirds)
	}
	off1 := d0
	off2, _ := d0.Add(d1)
	return []ornamentSlice{
		{pitch: main, offset: measure.Fraction{Num: 0, Den: 1}, duration: d0},
		{pitch: lower, offset: off1, duration: d1},
		{pitch: main, offset: off2, duration: d2},
	}
}
