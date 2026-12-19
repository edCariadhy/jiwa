package measure_test

import (
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

func TestTimeSignature(t *testing.T) {
	if err := (measure.TimeSignature{Beats: 0, BeatType: 4}).Validate(); !errors.Is(err, measure.ErrInvalidTimeSignature) {
		t.Fatalf("expected ErrInvalidTimeSignature for 0/4, got %v", err)
	}
	if err := (measure.TimeSignature{Beats: 4, BeatType: 0}).Validate(); !errors.Is(err, measure.ErrInvalidTimeSignature) {
		t.Fatalf("expected ErrInvalidTimeSignature for 4/0, got %v", err)
	}

	ts44 := measure.TimeSignature{Beats: 4, BeatType: 4}
	if !ts44.IsDyadic() || !ts44.BarDuration().Equal(measure.MustFraction(1, 1)) || !ts44.BeatUnit().Equal(measure.MustFraction(1, 4)) {
		t.Fatalf("unexpected 4/4 properties: dyadic=%v bar=%s beat=%s", ts44.IsDyadic(), ts44.BarDuration(), ts44.BeatUnit())
	}

	ts510 := measure.TimeSignature{Beats: 5, BeatType: 10}
	if ts510.IsDyadic() || !ts510.BarDuration().Equal(measure.MustFraction(1, 2)) || !ts510.BeatUnit().Equal(measure.MustFraction(1, 10)) {
		t.Fatalf("unexpected 5/10 properties: dyadic=%v bar=%s beat=%s", ts510.IsDyadic(), ts510.BarDuration(), ts510.BeatUnit())
	}
}
