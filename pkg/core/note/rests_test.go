package note_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestDecomposeRests(t *testing.T) {
	ts44 := measure.TimeSignature{Beats: 4, BeatType: 4}
	got := note.DecomposeRests(ts44, measure.MustFraction(0, 1), measure.MustFraction(1, 1), measure.MustFraction(0, 1), measure.MustFraction(1, 1))
	if len(got) != 1 || !got[0].Equal(measure.MustFraction(1, 1)) {
		t.Fatalf("expected [1/1], got %v", got)
	}

	ts510 := measure.TimeSignature{Beats: 5, BeatType: 10}
	empty510 := note.DecomposeRests(ts510, measure.MustFraction(0, 1), ts510.BarDuration(), measure.MustFraction(0, 1), ts510.BarDuration())
	if len(empty510) != 1 || !empty510[0].Equal(measure.MustFraction(1, 2)) {
		t.Fatalf("expected [1/2] for empty 5/10, got %v", empty510)
	}
	rem510 := note.DecomposeRests(ts510, measure.MustFraction(0, 1), ts510.BarDuration(), measure.MustFraction(1, 10), ts510.BarDuration())
	if len(rem510) != 4 {
		t.Fatalf("expected 4 rests of 1/10, got %v", rem510)
	}

	ts68 := measure.TimeSignature{Beats: 6, BeatType: 8}
	empty68 := note.DecomposeRests(ts68, measure.MustFraction(0, 1), ts68.BarDuration(), measure.MustFraction(0, 1), ts68.BarDuration())
	if len(empty68) != 2 || !empty68[0].Equal(measure.MustFraction(1, 2)) || !empty68[1].Equal(measure.MustFraction(1, 4)) {
		t.Fatalf("expected Epic 1 [1/2, 1/4] for 6/8 empty bar, got %v", empty68)
	}
}
