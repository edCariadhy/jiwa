package measure_test

import (
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

func TestTimeSignatureAndDecomposeRests(t *testing.T) {
	if err := (measure.TimeSignature{Beats: 0, BeatType: 4}).Validate(); !errors.Is(err, measure.ErrInvalidTimeSignature) {
		t.Fatalf("expected ErrInvalidTimeSignature for 0/4, got %v", err)
	}
	if err := (measure.TimeSignature{Beats: 4, BeatType: 0}).Validate(); !errors.Is(err, measure.ErrInvalidTimeSignature) {
		t.Fatalf("expected ErrInvalidTimeSignature for 4/0, got %v", err)
	}

	ts44 := measure.TimeSignature{Beats: 4, BeatType: 4}
	if !ts44.IsDyadic() || !ts44.BarDuration().Equal(measure.MustFraction(1, 1)) {
		t.Fatalf("unexpected 4/4 properties: dyadic=%v bar=%s", ts44.IsDyadic(), ts44.BarDuration())
	}

	// Empty 4/4 bar -> single whole rest 1/1.
	got := measure.DecomposeRests(ts44, measure.MustFraction(0, 1), measure.MustFraction(1, 1), measure.MustFraction(0, 1), measure.MustFraction(1, 1))
	if len(got) != 1 || !got[0].Equal(measure.MustFraction(1, 1)) {
		t.Fatalf("expected [1/1], got %v", got)
	}

	// Non-dyadic 5/10 empty bar -> single 1/2 rest; partial gap decomposes by 1/10 beat units.
	ts510 := measure.TimeSignature{Beats: 5, BeatType: 10}
	if ts510.IsDyadic() {
		t.Fatalf("5/10 must not be dyadic")
	}
	empty510 := measure.DecomposeRests(ts510, measure.MustFraction(0, 1), ts510.BarDuration(), measure.MustFraction(0, 1), ts510.BarDuration())
	if len(empty510) != 1 || !empty510[0].Equal(measure.MustFraction(1, 2)) {
		t.Fatalf("expected [1/2] for empty 5/10, got %v", empty510)
	}
	rem510 := measure.DecomposeRests(ts510, measure.MustFraction(0, 1), ts510.BarDuration(), measure.MustFraction(1, 10), ts510.BarDuration())
	if len(rem510) != 4 {
		t.Fatalf("expected 4 rests of 1/10, got %v", rem510)
	}
}
