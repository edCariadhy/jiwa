package musicxml

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

type importTimelineSlot struct {
	partIdx    int
	staffIdx   int
	measureIdx int
	voiceSlot  int
	eventIdx   int
	staffID    score.NodeID
	onsetBeat  measure.Fraction
	endBeat    measure.Fraction
	event      note.Event
}

type dynSpanKey struct {
	staffID score.NodeID
	eventID score.NodeID
}

type hairpinBeatRange struct {
	start measure.Fraction
	end   measure.Fraction
}

// spanReconciler mirrors score.SpanIntegritySpec and UniqueIDSpec for imported
// scores before Score.Validate(), dropping invalid spans with WarnUnclosedSpan.
type spanReconciler struct {
	tl              map[score.NodeID]importTimelineSlot
	staffPartName   map[score.NodeID]string
	seenSpanID      map[score.NodeID]bool
	tieOut          map[score.NodeID]bool
	tieIn           map[score.NodeID]bool
	seenDyn         map[dynSpanKey]bool
	hairpinsByStaff map[score.NodeID][]hairpinBeatRange
	warnings        []Warning
}

func newSpanReconciler(s *score.Score) *spanReconciler {
	tl, partNames := buildImportTimeline(s)
	return &spanReconciler{
		tl:              tl,
		staffPartName:   partNames,
		seenSpanID:      make(map[score.NodeID]bool, len(s.Spans)),
		tieOut:          make(map[score.NodeID]bool),
		tieIn:           make(map[score.NodeID]bool),
		seenDyn:         make(map[dynSpanKey]bool),
		hairpinsByStaff: make(map[score.NodeID][]hairpinBeatRange),
	}
}

func buildImportTimeline(s *score.Score) (map[score.NodeID]importTimelineSlot, map[score.NodeID]string) {
	tl := make(map[score.NodeID]importTimelineSlot)
	partNames := make(map[score.NodeID]string)
	if s == nil {
		return tl, partNames
	}
	barStarts := make([]measure.Fraction, len(s.MeasureMap))
	cur := measure.Fraction{Num: 0, Den: 1}
	for i := range s.MeasureMap {
		barStarts[i] = cur
		cur, _ = cur.Add(s.EffectiveCapacity(i))
	}
	for pIdx, p := range s.Parts {
		for sIdx, st := range p.Staves {
			partNames[st.StaffID] = p.Name
			for mIdx, m := range st.Measures {
				barStart := measure.Fraction{Num: 0, Den: 1}
				if mIdx < len(barStarts) {
					barStart = barStarts[mIdx]
				}
				for vIdx, v := range m.Voices {
					pos := barStart
					for eIdx, ev := range v.Events {
						end, _ := pos.Add(ev.Duration)
						tl[score.NodeID(ev.EventID)] = importTimelineSlot{
							partIdx: pIdx, staffIdx: sIdx, measureIdx: mIdx,
							voiceSlot: vIdx, eventIdx: eIdx, staffID: st.StaffID,
							onsetBeat: pos, endBeat: end, event: ev,
						}
						pos = end
					}
				}
			}
		}
	}
	return tl, partNames
}

func reconcileImportedSpans(s *score.Score) []Warning {
	if s == nil || len(s.Spans) == 0 {
		return nil
	}
	return newSpanReconciler(s).reconcile(s)
}

func (r *spanReconciler) reconcile(s *score.Score) []Warning {
	kept := make([]score.Span, 0, len(s.Spans))
	for _, sp := range s.Spans {
		if r.acceptSpan(sp) {
			kept = append(kept, sp)
		}
	}
	s.Spans = kept
	r.stripTiedContinuationLyrics(s)
	return r.warnings
}

func (r *spanReconciler) acceptSpan(sp score.Span) bool {
	if sp.SpanID == "" || r.seenSpanID[sp.SpanID] {
		r.warn(sp, 0, "dropped span with empty or duplicate spanId")
		return false
	}
	if err := sp.Validate(); err != nil {
		r.warn(sp, 0, fmt.Sprintf("dropped invalid %s span: %v", sp.Kind, err))
		return false
	}
	startSlot, okStart := r.tl[sp.StartEventID]
	if !okStart || startSlot.staffID != sp.StaffID {
		r.warn(sp, 0, fmt.Sprintf("dropped %s span with missing or mismatched startEventId", sp.Kind))
		return false
	}
	mNum := startSlot.measureIdx + 1
	var ok bool
	switch sp.Kind {
	case score.SpanTie:
		ok = r.acceptTie(sp, startSlot, mNum)
	case score.SpanSlur:
		ok = r.acceptSlur(sp, startSlot, mNum)
	case score.SpanDynamic:
		ok = r.acceptDynamic(sp, mNum)
	case score.SpanHairpin:
		ok = r.acceptHairpin(sp, startSlot, mNum)
	default:
		r.warn(sp, mNum, fmt.Sprintf("dropped unknown span kind %q", sp.Kind))
		return false
	}
	if ok {
		r.seenSpanID[sp.SpanID] = true
	}
	return ok
}

func (r *spanReconciler) acceptTie(sp score.Span, start importTimelineSlot, mNum int) bool {
	end, okEnd := r.tl[sp.EndEventID]
	if !okEnd || end.staffID != sp.StaffID {
		r.warn(sp, mNum, "dropped tie with missing or mismatched endEventId")
		return false
	}
	if start.voiceSlot != sp.VoiceSlot || end.voiceSlot != sp.VoiceSlot {
		r.warn(sp, mNum, "dropped tie with voiceSlot mismatch")
		return false
	}
	if !isPitchedEvent(start.event) || !isPitchedEvent(end.event) {
		r.warn(sp, mNum, "dropped tie on non-pitched endpoint")
		return false
	}
	if start.event.Pitch.MIDI() != end.event.Pitch.MIDI() {
		r.warn(sp, mNum, "dropped tie with pitch mismatch")
		return false
	}
	if !start.endBeat.Equal(end.onsetBeat) {
		r.warn(sp, mNum, "dropped non-contiguous tie")
		return false
	}
	if r.tieOut[sp.StartEventID] || r.tieIn[sp.EndEventID] {
		r.warn(sp, mNum, "dropped branching tie")
		return false
	}
	r.tieOut[sp.StartEventID] = true
	r.tieIn[sp.EndEventID] = true
	return true
}

func (r *spanReconciler) acceptSlur(sp score.Span, start importTimelineSlot, mNum int) bool {
	end, okEnd := r.tl[sp.EndEventID]
	if !okEnd || end.staffID != sp.StaffID {
		r.warn(sp, mNum, "dropped slur with missing or mismatched endEventId")
		return false
	}
	if start.voiceSlot != sp.VoiceSlot || end.voiceSlot != sp.VoiceSlot {
		r.warn(sp, mNum, "dropped slur with voiceSlot mismatch")
		return false
	}
	if !start.event.IsNote() || !end.event.IsNote() {
		r.warn(sp, mNum, "dropped slur on non-pitched endpoint")
		return false
	}
	if start.onsetBeat.Cmp(end.onsetBeat) >= 0 {
		r.warn(sp, mNum, "dropped reversed or zero-length slur")
		return false
	}
	return true
}

func (r *spanReconciler) acceptDynamic(sp score.Span, mNum int) bool {
	key := dynSpanKey{staffID: sp.StaffID, eventID: sp.StartEventID}
	if r.seenDyn[key] {
		r.warn(sp, mNum, "dropped duplicate dynamic on same note")
		return false
	}
	r.seenDyn[key] = true
	return true
}

func (r *spanReconciler) acceptHairpin(sp score.Span, start importTimelineSlot, mNum int) bool {
	end, okEnd := r.tl[sp.EndEventID]
	if !okEnd || end.staffID != sp.StaffID {
		r.warn(sp, mNum, "dropped hairpin with missing or mismatched endEventId")
		return false
	}
	if start.onsetBeat.Cmp(end.onsetBeat) >= 0 {
		r.warn(sp, mNum, "dropped reversed or zero-length hairpin")
		return false
	}
	cand := hairpinBeatRange{start: start.onsetBeat, end: end.endBeat}
	for _, prev := range r.hairpinsByStaff[sp.StaffID] {
		if cand.start.Cmp(prev.end) < 0 && prev.start.Cmp(cand.end) < 0 {
			r.warn(sp, mNum, "dropped overlapping hairpin on staff")
			return false
		}
	}
	r.hairpinsByStaff[sp.StaffID] = append(r.hairpinsByStaff[sp.StaffID], cand)
	return true
}

func (r *spanReconciler) stripTiedContinuationLyrics(s *score.Score) {
	for id := range r.tieIn {
		slot, ok := r.tl[id]
		if !ok {
			continue
		}
		ev := &s.Parts[slot.partIdx].Staves[slot.staffIdx].Measures[slot.measureIdx].Voices[slot.voiceSlot].Events[slot.eventIdx]
		if len(ev.Lyrics) > 0 {
			ev.Lyrics = nil
		}
	}
}

func (r *spanReconciler) warn(sp score.Span, mNum int, msg string) {
	r.warnings = append(r.warnings, Warning{
		Code:          WarnUnclosedSpan,
		MeasureNumber: mNum,
		PartName:      r.staffPartName[sp.StaffID],
		Element:       string(sp.Kind),
		Message:       msg,
	})
}

func isPitchedEvent(ev note.Event) bool {
	return ev.IsNote() && ev.Pitch != nil
}
