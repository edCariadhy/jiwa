package measure

import (
	"errors"
	"fmt"
)

// ErrInvalidTimeSignature indicates a time signature with non-positive beats or beatType.
var ErrInvalidTimeSignature = errors.New("invalid time signature")

// TimeSignature defines numerator Beats and denominator BeatType.
type TimeSignature struct {
	Beats    int `json:"beats"`
	BeatType int `json:"beatType"`
}

// Validate enforces Beats >= 1 and BeatType >= 1.
func (ts TimeSignature) Validate() error {
	if ts.Beats < 1 || ts.BeatType < 1 {
		return fmt.Errorf("%w: %d/%d", ErrInvalidTimeSignature, ts.Beats, ts.BeatType)
	}
	return nil
}

// BarDuration returns the reduced whole-note capacity Beats/BeatType.
func (ts TimeSignature) BarDuration() Fraction {
	f, err := NewFraction(int64(ts.Beats), int64(ts.BeatType))
	if err != nil {
		return Fraction{Num: 0, Den: 1}
	}
	return f
}

// BeatUnit returns the reduced single-beat fraction 1/BeatType.
func (ts TimeSignature) BeatUnit() Fraction {
	f, err := NewFraction(1, int64(ts.BeatType))
	if err != nil {
		return Fraction{Num: 0, Den: 1}
	}
	return f
}

// IsDyadic reports whether BeatType is a positive power of two (1, 2, 4, 8, 16, ...).
//
// In rational meter, a dyadic time signature has a power-of-two beat unit matching
// standard Western note and rest values (whole, half, quarter, eighth, sixteenth).
// Non-dyadic meters (such as 5/10 or 8/10) use arbitrary rational beat units.
func (ts TimeSignature) IsDyadic() bool {
	return ts.BeatType > 0 && (ts.BeatType&(ts.BeatType-1)) == 0
}
