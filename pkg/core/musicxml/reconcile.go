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

type tieOpenKey struct {
	staffIdx  int
	voiceSlot int
	midi      int
}

type openTieEntry struct {
	eventID score.NodeID
	isChord bool
	pitch   note.Pitch
}

func recordVoiceTies(st *measureParseState, stID score.NodeID, sIdx, vSlot int, pn pendingNote) {
	eID := score.NodeID(pn.ev.EventID)
	for _, p := range pn.ev.AllPitches() {
		midi := p.MIDI()
		key := tieOpenKey{staffIdx: sIdx, voiceSlot: vSlot, midi: midi}
		if _, isStop := pn.tieStops[midi]; isStop {
			if open, ok := st.openTies[key]; ok {
				var tiePitch *note.Pitch
				if open.isChord || pn.ev.IsChord() {
					pCopy := p
					tiePitch = &pCopy
				}
				st.s.Spans = append(st.s.Spans, score.Span{
					SpanID: st.s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: vSlot,
					StartEventID: open.eventID, EndEventID: eID, TiePitch: tiePitch,
				})
				delete(st.openTies, key)
			} else {
				*st.warnings = append(*st.warnings, Warning{
					Code: WarnUnclosedSpan, MeasureNumber: st.mNum, PartName: st.pName, Element: "tie",
					Message: fmt.Sprintf("ignored unmatched tie stop on MIDI %d", midi),
				})
			}
		}
		if _, isStart := pn.tieStarts[midi]; isStart {
			st.openTies[key] = openTieEntry{eventID: eID, isChord: pn.ev.IsChord(), pitch: p}
		}
	}
}

type tiePitchKey struct {
	eventID score.NodeID
	midi    int
}

// spanReconciler mirrors score.SpanIntegritySpec and UniqueIDSpec for imported
// scores before Score.Validate(), dropping invalid spans with WarnUnclosedSpan.
type spanReconciler struct {
	tl              map[score.NodeID]importTimelineSlot
	staffPartName   map[score.NodeID]string
	seenSpanID      map[score.NodeID]bool
	tieOut          map[tiePitchKey]bool
	tieIn           map[tiePitchKey]bool
	tieInMIDIs      map[score.NodeID]map[int]bool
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
		tieOut:          make(map[tiePitchKey]bool),
		tieIn:           make(map[tiePitchKey]bool),
		tieInMIDIs:      make(map[score.NodeID]map[int]bool),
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
	case score.SpanDirection:
		ok = true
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
	if !start.event.IsPitched() || !end.event.IsPitched() {
		r.warn(sp, mNum, "dropped tie on non-pitched endpoint")
		return false
	}
	if start.event.Grace != nil || end.event.Grace != nil {
		r.warn(sp, mNum, "dropped tie on grace note endpoint")
		return false
	}
	midi, ok := resolveImportTieMIDI(sp, start.event, end.event)
	if !ok {
		r.warn(sp, mNum, "dropped tie with pitch mismatch or ambiguous chord tie")
		return false
	}
	if !start.endBeat.Equal(end.onsetBeat) {
		r.warn(sp, mNum, "dropped non-contiguous tie")
		return false
	}
	outKey := tiePitchKey{eventID: sp.StartEventID, midi: midi}
	inKey := tiePitchKey{eventID: sp.EndEventID, midi: midi}
	if r.tieOut[outKey] || r.tieIn[inKey] {
		r.warn(sp, mNum, "dropped branching tie")
		return false
	}
	r.tieOut[outKey] = true
	r.tieIn[inKey] = true
	if r.tieInMIDIs[sp.EndEventID] == nil {
		r.tieInMIDIs[sp.EndEventID] = make(map[int]bool)
	}
	r.tieInMIDIs[sp.EndEventID][midi] = true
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
	if !start.event.IsPitched() || !end.event.IsPitched() {
		r.warn(sp, mNum, "dropped slur on non-pitched endpoint")
		return false
	}
	if !slotBefore(start, end) {
		r.warn(sp, mNum, "dropped reversed or zero-length slur")
		return false
	}
	return true
}

func slotBefore(a, b importTimelineSlot) bool {
	if cmp := a.onsetBeat.Cmp(b.onsetBeat); cmp != 0 {
		return cmp < 0
	}
	if a.measureIdx != b.measureIdx {
		return a.measureIdx < b.measureIdx
	}
	return a.eventIdx < b.eventIdx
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
	for id, midis := range r.tieInMIDIs {
		slot, ok := r.tl[id]
		if !ok || !allPitchesInSet(slot.event, midis) {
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

func resolveImportTieMIDI(sp score.Span, startEv, endEv note.Event) (int, bool) {
	midi, err := sp.ResolveTieMIDI(startEv, endEv)
	if err != nil {
		return 0, false
	}
	return midi, true
}

func allPitchesInSet(ev note.Event, midis map[int]bool) bool {
	pitches := ev.AllPitches()
	if len(pitches) == 0 || len(midis) == 0 {
		return false
	}
	for _, p := range pitches {
		if !midis[p.MIDI()] {
			return false
		}
	}
	return true
}
