package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) applyInsertGraceNote(c InsertGraceNoteCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, err := s.resolveVoiceTarget(c.PartID, c.StaffID, c.MeasureID, c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	origM := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origV := origM.Voices[vIdx]
	insertIdx := len(origV.Events)
	resolveOff := s.EffectiveCapacity(mIdx)
	if c.TargetEventID != "" {
		off, idx, found := origV.OffsetOf(string(c.TargetEventID))
		if !found {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("target event %s not found", c.TargetEventID))
		}
		insertIdx = idx
		resolveOff = off
	}

	dispDur := measure.Fraction{Num: 1, Den: 8}
	if c.DisplayDuration != nil {
		dispDur = *c.DisplayDuration
	}
	var resolvedPitch note.Pitch
	if c.Pitch != nil {
		resolvedPitch = *c.Pitch
	} else {
		resolvedPitch = s.ResolveNearestOctaveForVoice(pIdx, sIdx, mIdx, vIdx, resolveOff, c.PitchInput.Step)
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	newID := next.MintID(PrefixEvent)
	graceEv, err := note.NewGraceNote(string(newID), c.Kind, dispDur, resolvedPitch)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}

	nextV := origV.Clone()
	nextEvents := make([]note.Event, 0, len(nextV.Events)+1)
	nextEvents = append(nextEvents, nextV.Events[:insertIdx]...)
	nextEvents = append(nextEvents, graceEv)
	nextEvents = append(nextEvents, nextV.Events[insertIdx:]...)
	nextV.Events = nextEvents
	return finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origM, nextV, string(newID))
}

func (s *Score) applyToggleGraceSlash(c ToggleGraceSlashCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locateAnyEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	updated, err := origV.Events[evIdx].ToggleGraceSlash()
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	next, patch, affected, changed, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updated)
	return next, patch, affected, "", changed, err
}

func (s *Score) applyApplyTuplet(c ApplyTupletCommand) (*Score, Patch, []string, string, bool, error) {
	ids, err := c.targetIDs()
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	pIdx, sIdx, mIdx, vIdx, err := s.resolveVoiceTarget("", "", c.MeasureID, c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	origM := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origV := origM.Voices[vIdx]
	if len(ids) == 1 {
		return s.applySingleEventTuplet(c, ids[0], pIdx, sIdx, mIdx, vIdx, origM, origV)
	}
	return s.applyMultiEventTuplet(c, ids, pIdx, sIdx, mIdx, vIdx, origM, origV)
}

func cloneBracketPtr(b *bool) *bool {
	if b == nil {
		return nil
	}
	cp := *b
	return &cp
}

func (s *Score) applySingleEventTuplet(
	c ApplyTupletCommand, targetID NodeID,
	pIdx, sIdx, mIdx, vIdx int, origM Measure, origV note.Voice,
) (*Score, Patch, []string, string, bool, error) {
	_, evIdx, found := origV.OffsetOf(string(targetID))
	if !found {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", targetID))
	}
	origEv := origV.Events[evIdx]
	if origEv.IsGrace() || origEv.IsTuplet() {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("cannot apply tuplet to grace or existing tuplet event %s", targetID))
	}
	normalFrac := measure.Fraction{Num: int64(c.NormalNotes), Den: 1}
	writtenDur, err := origEv.Duration.Div(normalFrac)
	if err != nil || !note.IsValidWrittenDuration(writtenDur) {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidDuration, fmt.Sprintf("event duration %s cannot be divided into %d valid written notes", origEv.Duration, c.NormalNotes))
	}
	ratio, _ := measure.NewFraction(int64(c.NormalNotes), int64(c.ActualNotes))
	slotDur, err := writtenDur.Mul(ratio)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	groupID := string(next.MintID(PrefixTuplet))
	meta := note.TupletMeta{
		GroupID: groupID, ActualNotes: c.ActualNotes, NormalNotes: c.NormalNotes,
		WrittenDuration: writtenDur, Bracket: cloneBracketPtr(c.Bracket), ShowNumber: c.ShowNumber,
	}

	nextV := origV.Clone()
	inserted := make([]note.Event, c.ActualNotes)
	head := origEv.Clone()
	head.Duration = slotDur
	head.Tuplet = meta.Clone()
	inserted[0] = head
	for i := 1; i < c.ActualNotes; i++ {
		r := note.NewRest(string(next.MintID(PrefixEvent)), slotDur)
		r.Tuplet = meta.Clone()
		inserted[i] = r
	}
	events := make([]note.Event, 0, len(nextV.Events)+c.ActualNotes-1)
	events = append(events, nextV.Events[:evIdx]...)
	events = append(events, inserted...)
	events = append(events, nextV.Events[evIdx+1:]...)
	nextV.Events = events
	return finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origM, nextV, groupID)
}

func (s *Score) applyMultiEventTuplet(
	c ApplyTupletCommand, ids []NodeID,
	pIdx, sIdx, mIdx, vIdx int, origM Measure, origV note.Voice,
) (*Score, Patch, []string, string, bool, error) {
	idxs, firstOff, writtenDur, err := validateMultiTupletTargets(origV, ids)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	groupSpan, err := writtenDur.Mul(measure.Fraction{Num: int64(c.NormalNotes), Den: 1})
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	cap := s.EffectiveCapacity(mIdx)
	groupEnd, err := firstOff.Add(groupSpan)
	if err != nil || groupEnd.Cmp(cap) > 0 {
		return nil, Patch{}, nil, "", false, NewBarOverflowError(
			fmt.Sprintf("tuplet group exceeds measure capacity %s", cap),
			BarOverflowDetails{MeasureID: string(c.MeasureID), VoiceID: string(c.VoiceID), Offset: firstOff, AttemptedDuration: groupSpan, RemainingCapacity: cap},
		)
	}
	ratio, _ := measure.NewFraction(int64(c.NormalNotes), int64(c.ActualNotes))
	slotDur, err := writtenDur.Mul(ratio)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	groupID := string(next.MintID(PrefixTuplet))
	meta := note.TupletMeta{
		GroupID: groupID, ActualNotes: c.ActualNotes, NormalNotes: c.NormalNotes,
		WrittenDuration: writtenDur, Bracket: cloneBracketPtr(c.Bracket), ShowNumber: c.ShowNumber,
	}
	idSet := make(map[string]bool, len(ids))
	for _, id := range ids {
		idSet[string(id)] = true
	}
	lastOff, _, _ := origV.OffsetOf(string(ids[len(ids)-1]))
	targetEnd, _ := lastOff.Add(writtenDur)
	exclEnd := targetEnd
	if groupEnd.Cmp(exclEnd) > 0 {
		exclEnd = groupEnd
	}
	pinned := collectSurvivingExcludingIDs(origV, firstOff, exclEnd, idSet)
	pos := firstOff
	for _, idx := range idxs {
		ev := origV.Events[idx].Clone()
		ev.Duration = slotDur
		ev.Tuplet = meta.Clone()
		pinned = append(pinned, note.PinnedSpan{Offset: pos, Event: ev})
		pos, _ = pos.Add(slotDur)
	}
	normV, err := normalizeMeasureVoice(next, mIdx, origV, pinned)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	return finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origM, normV, groupID)
}

func validateMultiTupletTargets(v note.Voice, ids []NodeID) ([]int, measure.Fraction, measure.Fraction, error) {
	idxs := make([]int, len(ids))
	var firstOff, writtenDur measure.Fraction
	for i, id := range ids {
		off, idx, found := v.OffsetOf(string(id))
		if !found {
			return nil, measure.Fraction{}, measure.Fraction{}, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", id))
		}
		ev := v.Events[idx]
		if ev.IsGrace() || ev.IsTuplet() {
			return nil, measure.Fraction{}, measure.Fraction{}, NewDomainError(ErrInvalidTarget, fmt.Sprintf("cannot include grace or existing tuplet event %s", id))
		}
		if i == 0 {
			firstOff = off
			writtenDur = ev.Duration
			if !note.IsValidWrittenDuration(writtenDur) {
				return nil, measure.Fraction{}, measure.Fraction{}, NewDomainError(ErrInvalidDuration, fmt.Sprintf("invalid tuplet written duration %s", writtenDur))
			}
		} else {
			if idx <= idxs[i-1] {
				return nil, measure.Fraction{}, measure.Fraction{}, NewDomainError(ErrInvalidTarget, "tuplet target eventIds must be strictly ordered")
			}
			for j := idxs[i-1] + 1; j < idx; j++ {
				if !v.Events[j].IsGrace() {
					return nil, measure.Fraction{}, measure.Fraction{}, NewDomainError(ErrInvalidTarget, "tuplet target eventIds must be contiguous")
				}
			}
			if !ev.Duration.Equal(writtenDur) {
				return nil, measure.Fraction{}, measure.Fraction{}, NewDomainError(ErrInvalidDuration, "all multi-event tuplet targets must share identical written duration")
			}
		}
		idxs[i] = idx
	}
	return idxs, firstOff, writtenDur, nil
}

func collectSurvivingExcludingIDs(v note.Voice, exclStart, exclEnd measure.Fraction, skipIDs map[string]bool) []note.PinnedSpan {
	var pinned []note.PinnedSpan
	cur := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		evEnd, _ := cur.Add(ev.Duration)
		if (ev.IsPitched() || ev.Fermata != nil || ev.Tuplet != nil) && !skipIDs[ev.EventID] {
			overlaps := cur.Cmp(exclEnd) < 0 && exclStart.Cmp(evEnd) < 0
			if !overlaps {
				pinned = append(pinned, note.PinnedSpan{Offset: cur, Event: ev.Clone()})
			}
		}
		cur = evEnd
	}
	return pinned
}

func (s *Score) applyRemoveTuplet(c RemoveTupletCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, err := s.resolveVoiceTarget("", "", c.MeasureID, c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	origM := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origV := origM.Voices[vIdx]

	var groupStart, groupEnd, writtenDur measure.Fraction
	var pitched []note.Event
	found := false
	cur := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range origV.Events {
		evEnd, _ := cur.Add(ev.Duration)
		if ev.Tuplet != nil && ev.Tuplet.GroupID == c.GroupID {
			if !found {
				groupStart = cur
				writtenDur = ev.Tuplet.WrittenDuration
				found = true
			}
			groupEnd = evEnd
			if ev.IsPitched() {
				cp := ev.Clone()
				cp.Tuplet = nil
				pitched = append(pitched, cp)
			}
		}
		cur = evEnd
	}
	if !found {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("tuplet group %q not found", c.GroupID))
	}

	span, _ := groupEnd.Sub(groupStart)
	pinned := collectSurvivingNotes(origV, groupStart, groupEnd, "")
	if len(pitched) == 1 && note.IsValidWrittenDuration(span) {
		pitched[0].Duration = span
		pinned = append(pinned, note.PinnedSpan{Offset: groupStart, Event: pitched[0]})
	} else if len(pitched) > 0 {
		if span.Cmp(writtenDur) < 0 {
			pitched[0].Duration = span
			pinned = append(pinned, note.PinnedSpan{Offset: groupStart, Event: pitched[0]})
		} else {
			q, _ := span.Div(writtenDur)
			capCount := int(q.Num / q.Den)
			pos := groupStart
			for i := 0; i < len(pitched) && i < capCount; i++ {
				pitched[i].Duration = writtenDur
				pinned = append(pinned, note.PinnedSpan{Offset: pos, Event: pitched[i]})
				pos, _ = pos.Add(writtenDur)
			}
		}
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	normV, err := normalizeMeasureVoice(next, mIdx, origV, pinned)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	return finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origM, normV, "")
}

func (s *Score) applyDeleteGraceEvent(pIdx, sIdx, mIdx, vIdx, evIdx int, origM Measure, origV note.Voice) (*Score, Patch, []string, bool, error) {
	next := cloneScoreShallow(s)
	nextV := origV.Clone()
	nextV.Events = append(nextV.Events[:evIdx], nextV.Events[evIdx+1:]...)
	out, patch, affected, _, changed, err := finalizeSingleStaffMeasureEdit(s, next, s.NextID, pIdx, sIdx, mIdx, vIdx, origM, nextV, "")
	return out, patch, affected, changed, err
}

func (s *Score) applyDeleteTupletNote(pIdx, sIdx, mIdx, vIdx, evIdx int, origM Measure, origV note.Voice) (*Score, Patch, []string, bool, error) {
	origEv := origV.Events[evIdx]
	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	rest := note.NewRest(string(next.MintID(PrefixEvent)), origEv.Duration)
	rest.Tuplet = origEv.Tuplet.Clone()
	nextV := origV.Clone()
	nextV.Events[evIdx] = rest
	out, patch, affected, _, changed, err := finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origM, nextV, "")
	return out, patch, affected, changed, err
}
