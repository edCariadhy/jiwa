package note

import (
	"fmt"
	"sort"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

// Voice holds a sequence of non-overlapping Events filling one measure.
type Voice struct {
	VoiceID string  `json:"voiceId"`
	Events  []Event `json:"events"`
}

// PinnedSpan pairs a rational bar offset with a pinned Event to preserve across gap normalization.
type PinnedSpan struct {
	Offset measure.Fraction
	Event  Event
}

// TotalDuration sums all event durations in exact rational arithmetic.
func (v Voice) TotalDuration() (measure.Fraction, error) {
	sum := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		var err error
		sum, err = sum.Add(ev.Duration)
		if err != nil {
			return measure.Fraction{}, err
		}
	}
	return sum, nil
}

// OffsetOf returns the rational start offset and slice index of target event id.
func (v Voice) OffsetOf(id string) (measure.Fraction, int, bool) {
	cur := measure.Fraction{Num: 0, Den: 1}
	for i, ev := range v.Events {
		if ev.EventID == id {
			return cur, i, true
		}
		next, err := cur.Add(ev.Duration)
		if err != nil {
			return measure.Fraction{}, -1, false
		}
		cur = next
	}
	return measure.Fraction{}, -1, false
}

// HasNotesPast reports whether any pitched note or chord extends strictly past limit.
func (v Voice) HasNotesPast(limit measure.Fraction) (bool, measure.Fraction, Event) {
	cur := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		end, err := cur.Add(ev.Duration)
		if err != nil {
			return true, cur, ev
		}
		if ev.IsPitched() && end.Cmp(limit) > 0 {
			return true, cur, ev
		}
		cur = end
	}
	return false, measure.Fraction{Num: 0, Den: 1}, Event{}
}

// HasMetricNotesPast reports whether any non-grace pitched event extends strictly past limit.
func (v Voice) HasMetricNotesPast(limit measure.Fraction) (bool, measure.Fraction, Event) {
	cur := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		end, err := cur.Add(ev.Duration)
		if err != nil {
			return true, cur, ev
		}
		if ev.IsPitched() && !ev.IsGrace() && end.Cmp(limit) > 0 {
			return true, cur, ev
		}
		cur = end
	}
	return false, measure.Fraction{Num: 0, Den: 1}, Event{}
}

// LastNoteBefore returns the top sounding pitch of the latest non-grace pitched event starting strictly before offset.
func (v Voice) LastNoteBefore(offset measure.Fraction) (Pitch, bool) {
	cur := measure.Fraction{Num: 0, Den: 1}
	var last Pitch
	found := false
	for _, ev := range v.Events {
		if cur.Cmp(offset) >= 0 {
			break
		}
		if !ev.IsGrace() {
			if p, ok := ev.TopPitch(); ok {
				last = p
				found = true
			}
		}
		next, err := cur.Add(ev.Duration)
		if err != nil {
			break
		}
		cur = next
	}
	return last, found
}

// Clone returns a deep copy of Voice.
func (v Voice) Clone() Voice {
	events := make([]Event, len(v.Events))
	for i, ev := range v.Events {
		events[i] = ev.Clone()
	}
	return Voice{
		VoiceID: v.VoiceID,
		Events:  events,
	}
}

type restSlotKey struct {
	Offset   measure.Fraction
	Duration measure.Fraction
}

// NormalizeGaps refills every non-pinned interval in [0, capacity) with canonical rests,
// preserving existing Note IDs and identical-(offset, duration) Rest IDs.
func (v Voice) NormalizeGaps(
	ts measure.TimeSignature,
	origin, capacity measure.Fraction,
	pinned []PinnedSpan,
	mint func() string,
) (Voice, error) {
	priorRests := make(map[restSlotKey]string)
	cur := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		if ev.IsRest() {
			priorRests[restSlotKey{Offset: cur, Duration: ev.Duration}] = ev.EventID
		}
		var err error
		cur, err = cur.Add(ev.Duration)
		if err != nil {
			return Voice{}, err
		}
	}

	sorted := make([]PinnedSpan, len(pinned))
	copy(sorted, pinned)
	sort.SliceStable(sorted, func(i, j int) bool {
		if cmp := sorted[i].Offset.Cmp(sorted[j].Offset); cmp != 0 {
			return cmp < 0
		}
		return sorted[i].Event.IsGrace() && !sorted[j].Event.IsGrace()
	})

	usedRestIDs := make(map[string]bool)
	for _, p := range sorted {
		if p.Event.IsRest() {
			usedRestIDs[p.Event.EventID] = true
		}
	}

	emitRests := func(start, end measure.Fraction, dst []Event) []Event {
		durs := DecomposeRests(ts, origin, capacity, start, end)
		pos := start
		for _, d := range durs {
			key := restSlotKey{Offset: pos, Duration: d}
			id, ok := priorRests[key]
			if !ok || usedRestIDs[id] {
				id = mint()
			}
			usedRestIDs[id] = true
			dst = append(dst, NewRest(id, d))
			pos, _ = pos.Add(d)
		}
		return dst
	}

	var out []Event
	cursor := measure.Fraction{Num: 0, Den: 1}
	for _, p := range sorted {
		if p.Offset.Cmp(cursor) < 0 {
			return Voice{}, fmt.Errorf("%w: overlapping pinned spans in NormalizeGaps", ErrInvalidEvent)
		}
		end, err := p.Offset.Add(p.Event.Duration)
		if err != nil {
			return Voice{}, err
		}
		if end.Cmp(capacity) > 0 {
			return Voice{}, fmt.Errorf("%w: pinned event exceeds measure capacity", ErrBarOverflow)
		}
		if cursor.Cmp(p.Offset) < 0 {
			out = emitRests(cursor, p.Offset, out)
		}
		out = append(out, p.Event.Clone())
		cursor = end
	}
	if cursor.Cmp(capacity) < 0 {
		out = emitRests(cursor, capacity, out)
	}

	return Voice{
		VoiceID: v.VoiceID,
		Events:  out,
	}, nil
}
