package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) resolveVoiceTarget(partID, staffID, measureID, voiceID NodeID) (int, int, int, int, error) {
	pIdx, sIdx, mIdx, vIdx, ok := s.FindVoiceLocation(voiceID)
	if !ok {
		return -1, -1, -1, -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("voice %s not found", voiceID))
	}
	if s.MeasureMap[mIdx].MeasureID != measureID {
		return -1, -1, -1, -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("voice %s does not belong to measure %s", voiceID, measureID))
	}
	if partID != "" && s.Parts[pIdx].PartID != partID {
		return -1, -1, -1, -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("voice %s does not belong to part %s", voiceID, partID))
	}
	if staffID != "" && s.Parts[pIdx].Staves[sIdx].StaffID != staffID {
		return -1, -1, -1, -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("voice %s does not belong to staff %s", voiceID, staffID))
	}
	return pIdx, sIdx, mIdx, vIdx, nil
}

func (s *Score) applyPutEvent(c PutEventCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, err := s.resolveVoiceTarget(c.PartID, c.StaffID, c.MeasureID, c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	cap := s.EffectiveCapacity(mIdx)
	end, err := c.Offset.Add(c.Duration)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if end.Cmp(cap) > 0 {
		if !c.AutoTie || c.Kind != note.KindNote {
			rem, _ := cap.Sub(c.Offset)
			if rem.Num < 0 {
				rem = measure.Fraction{Num: 0, Den: 1}
			}
			return nil, Patch{}, nil, "", false, NewBarOverflowError(
				fmt.Sprintf("event at %s+%s exceeds bar capacity %s", c.Offset, c.Duration, cap),
				BarOverflowDetails{
					MeasureID:         string(c.MeasureID),
					VoiceID:           string(c.VoiceID),
					Offset:            c.Offset,
					AttemptedDuration: c.Duration,
					RemainingCapacity: rem,
				},
			)
		}
		return s.applyPutEventAutoTie(pIdx, sIdx, mIdx, vIdx, c)
	}

	origMeasure := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origVoice := origMeasure.Voices[vIdx]
	next := cloneScoreShallow(s)
	beforeNextID := next.NextID

	var resolvedPitch *note.Pitch
	if c.Kind == note.KindNote {
		if c.Pitch != nil {
			p := *c.Pitch
			resolvedPitch = &p
		} else {
			p := s.ResolveNearestOctaveForVoice(pIdx, sIdx, mIdx, vIdx, c.Offset, c.PitchInput.Step)
			resolvedPitch = &p
		}
	}

	newID := next.MintID(PrefixEvent)
	newEvent := note.Event{
		EventID:  string(newID),
		Kind:     c.Kind,
		Duration: c.Duration,
		Pitch:    resolvedPitch,
	}

	pinned := collectSurvivingNotes(origVoice, c.Offset, end, "")
	pinned = append(pinned, note.PinnedSpan{Offset: c.Offset, Event: newEvent})
	normalized, err := normalizeMeasureVoice(next, mIdx, origVoice, pinned)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	return finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origMeasure, normalized, string(newID))
}

func (s *Score) applyPutEventAutoTie(pIdx, sIdx, mIdx, vIdx int, c PutEventCommand) (*Score, Patch, []string, string, bool, error) {
	if c.Offset.Cmp(s.EffectiveCapacity(mIdx)) >= 0 {
		return nil, Patch{}, nil, "", false, NewBarOverflowError(
			fmt.Sprintf("offset %s >= bar capacity", c.Offset),
			BarOverflowDetails{MeasureID: string(c.MeasureID), VoiceID: string(c.VoiceID), Offset: c.Offset, AttemptedDuration: c.Duration},
		)
	}
	var resolvedPitch note.Pitch
	if c.Pitch != nil {
		resolvedPitch = *c.Pitch
	} else {
		resolvedPitch = s.ResolveNearestOctaveForVoice(pIdx, sIdx, mIdx, vIdx, c.Offset, c.PitchInput.Step)
	}

	next := cloneScoreShallow(s)
	beforeNextID := s.NextID
	beforeMetas := cloneMeasureMetas(s.MeasureMap)
	beforeSpans := cloneSpans(s.Spans)
	staffID := next.Parts[pIdx].Staves[sIdx].StaffID

	rem := c.Duration
	curMIdx := mIdx
	curOffset := c.Offset
	var prevSegID, headSegID NodeID
	var touched []StaffMeasureDeltaEntry
	var inserted []MeasureInsertOp
	var affected []string

	for rem.IsPositive() {
		isNewBar := curMIdx >= len(next.MeasureMap)
		if isNewBar {
			insOp := appendSynchronizedMeasure(next, next.ActiveTimeSignature(curMIdx-1))
			inserted = append(inserted, insOp)
		}
		beforeM := next.Parts[pIdx].Staves[sIdx].Measures[curMIdx].Clone()
		provisionVoiceSlot(next, pIdx, sIdx, curMIdx, vIdx)

		barCap := next.EffectiveCapacity(curMIdx)
		avail, _ := barCap.Sub(curOffset)
		seg := rem
		if seg.Cmp(avail) > 0 {
			seg = avail
		}
		segEnd, _ := curOffset.Add(seg)

		origM := next.Parts[pIdx].Staves[sIdx].Measures[curMIdx]
		origV := origM.Voices[vIdx]
		segID := next.MintID(PrefixEvent)
		segPitch := resolvedPitch
		newEv := note.Event{EventID: string(segID), Kind: note.KindNote, Duration: seg, Pitch: &segPitch}
		pinned := collectSurvivingNotes(origV, curOffset, segEnd, "")
		pinned = append(pinned, note.PinnedSpan{Offset: curOffset, Event: newEv})
		normV, err := normalizeMeasureVoice(next, curMIdx, origV, pinned)
		if err != nil {
			return nil, Patch{}, nil, "", false, err
		}

		afterM := origM.Clone()
		afterM.Voices[vIdx] = normV
		next.Parts[pIdx].Staves[sIdx].Measures[curMIdx] = afterM
		affected = append(affected, string(afterM.MeasureID))

		if isNewBar {
			opIdx := len(inserted) - 1
			for k := range inserted[opIdx].StaffMeasures {
				if inserted[opIdx].StaffMeasures[k].StaffID == staffID {
					inserted[opIdx].StaffMeasures[k].Measure = afterM.Clone()
				}
			}
		} else {
			touched = append(touched, StaffMeasureDeltaEntry{
				PartIdx:       pIdx,
				StaffIdx:      sIdx,
				MeasureIdx:    curMIdx,
				BeforeMeta:    s.MeasureMap[curMIdx].Clone(),
				AfterMeta:     next.MeasureMap[curMIdx].Clone(),
				BeforeMeasure: beforeM,
				AfterMeasure:  afterM.Clone(),
			})
		}

		if prevSegID == "" {
			headSegID = segID
		} else {
			next.Spans = append(next.Spans, Span{
				SpanID:       next.MintID(PrefixTie),
				Kind:         SpanTie,
				StaffID:      staffID,
				VoiceSlot:    vIdx,
				StartEventID: prevSegID,
				EndEventID:   segID,
			})
		}

		prevSegID = segID
		rem, _ = rem.Sub(seg)
		curMIdx++
		curOffset = measure.Fraction{Num: 0, Den: 1}
	}

	patch := Patch{
		BeforeNextID:        beforeNextID,
		AfterNextID:         next.NextID,
		SpansChanged:        true,
		BeforeSpans:         beforeSpans,
		AfterSpans:          cloneSpans(next.Spans),
		MeasureOrderChanged: len(inserted) > 0,
		BeforeMeasureMap:    beforeMetas,
		AfterMeasureMap:     cloneMeasureMetas(next.MeasureMap),
		Inserted:            inserted,
		Touched:             touched,
	}
	return next, patch, affected, string(headSegID), true, nil
}

func (s *Score) applyDeleteEvent(c DeleteEventCommand) (*Score, Patch, []string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, err := s.resolveVoiceTarget("", "", c.MeasureID, c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	origMeasure := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origVoice := origMeasure.Voices[vIdx]
	_, evIdx, found := origVoice.OffsetOf(string(c.EventID))
	if !found {
		return nil, Patch{}, nil, false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", c.EventID))
	}
	if origVoice.Events[evIdx].IsRest() {
		return s, Patch{}, nil, false, nil
	}
	if origVoice.Events[evIdx].IsGrace() {
		return s.applyDeleteGraceEvent(pIdx, sIdx, mIdx, vIdx, evIdx, origMeasure, origVoice)
	}
	if origVoice.Events[evIdx].IsPitched() && origVoice.Events[evIdx].IsTuplet() {
		return s.applyDeleteTupletNote(pIdx, sIdx, mIdx, vIdx, evIdx, origMeasure, origVoice)
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	pinned := collectSurvivingNotes(origVoice, measure.Fraction{}, measure.Fraction{}, string(c.EventID))
	normalized, err := normalizeMeasureVoice(next, mIdx, origVoice, pinned)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	out, patch, affected, _, changed, err := finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origMeasure, normalized, "")
	return out, patch, affected, changed, err
}

func (s *Score) applySetEventPitch(c SetEventPitchCommand) (*Score, Patch, []string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locateNoteEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	if *origV.Events[evIdx].Pitch == c.Pitch {
		return s, Patch{}, nil, false, nil
	}
	updatedEv, err := origV.Events[evIdx].WithPitch(c.Pitch)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	return replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
}

func (s *Score) applyTransposeEvent(c TransposeEventCommand) (*Score, Patch, []string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	origEv := origV.Events[evIdx]
	key := s.ActivePartKeySignature(pIdx, mIdx)
	if origEv.IsNote() {
		oldPitch := *origEv.Pitch
		p := oldPitch.TransposeOctaves(c.Octaves).TransposeDiatonic(c.DiatonicSteps, key)
		if p == oldPitch {
			return s, Patch{}, nil, false, nil
		}
		updatedEv, err := origEv.WithPitch(p)
		if err != nil {
			return nil, Patch{}, nil, false, err
		}
		return replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	}
	transposed := make([]note.Pitch, len(origEv.Pitches))
	changed := false
	for i, oldP := range origEv.Pitches {
		nextP := oldP.TransposeOctaves(c.Octaves).TransposeDiatonic(c.DiatonicSteps, key)
		transposed[i] = nextP
		if nextP != oldP {
			changed = true
		}
	}
	if !changed {
		return s, Patch{}, nil, false, nil
	}
	norm, err := note.NormalizeChordPitches(transposed)
	if err != nil {
		return nil, Patch{}, nil, false, NewDomainError(ErrOutOfRange, fmt.Sprintf("chord transposition collapsed MIDI pitches: %v", err))
	}
	updatedEv, err := origEv.WithPitches(norm)
	if err != nil {
		return nil, Patch{}, nil, false, ToDomainError(err)
	}
	return replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
}

func (s *Score) applySetEventAccidental(c SetEventAccidentalCommand) (*Score, Patch, []string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locateNoteEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	oldPitch := *origV.Events[evIdx].Pitch
	nextPitch, err := oldPitch.WithAlter(c.Alter)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	if nextPitch == oldPitch {
		return s, Patch{}, nil, false, nil
	}
	updatedEv, err := origV.Events[evIdx].WithPitch(nextPitch)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	return replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
}

func (s *Score) applySetEventDuration(c SetEventDurationCommand) (*Score, Patch, []string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, err := s.resolveVoiceTarget("", "", c.MeasureID, c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	origMeasure := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origVoice := origMeasure.Voices[vIdx]
	off, evIdx, found := origVoice.OffsetOf(string(c.EventID))
	if !found {
		return nil, Patch{}, nil, false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", c.EventID))
	}
	cap := s.EffectiveCapacity(mIdx)
	end, err := off.Add(c.Duration)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	if end.Cmp(cap) > 0 {
		rem, _ := cap.Sub(off)
		return nil, Patch{}, nil, false, NewBarOverflowError(
			fmt.Sprintf("resized event at %s+%s exceeds bar capacity %s", off, c.Duration, cap),
			BarOverflowDetails{
				MeasureID:         string(c.MeasureID),
				VoiceID:           string(c.VoiceID),
				Offset:            off,
				AttemptedDuration: c.Duration,
				RemainingCapacity: rem,
			},
		)
	}
	if origVoice.Events[evIdx].Duration.Equal(c.Duration) {
		return s, Patch{}, nil, false, nil
	}

	resized, err := origVoice.Events[evIdx].WithDuration(c.Duration)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	pinned := collectSurvivingNotes(origVoice, off, end, string(c.EventID))
	pinned = append(pinned, note.PinnedSpan{Offset: off, Event: resized})
	normalized, err := normalizeMeasureVoice(next, mIdx, origVoice, pinned)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	out, patch, affected, _, changed, err := finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origMeasure, normalized, "")
	return out, patch, affected, changed, err
}

func (s *Score) applySetEventLyrics(c SetEventLyricsCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, ok := s.FindEventLocation(c.EventID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", c.EventID))
	}
	if s.TiedContinuationIDs()[string(c.EventID)] {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidSpan, fmt.Sprintf("cannot attach lyrics to tied continuation event %s", c.EventID))
	}
	origM := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origV := origM.Voices[vIdx]
	updatedEv, err := origV.Events[evIdx].WithLyrics(c.Lyrics)
	if err != nil {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidSpan, err.Error())
	}
	out, patch, affected, changed, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	return out, patch, affected, "", changed, err
}

func (s *Score) locateNoteEvent(mID, vID, eID NodeID) (int, int, int, int, int, Measure, note.Voice, error) {
	pIdx, sIdx, mIdx, vIdx, err := s.resolveVoiceTarget("", "", mID, vID)
	if err != nil {
		return -1, -1, -1, -1, -1, Measure{}, note.Voice{}, err
	}
	m := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	v := m.Voices[vIdx]
	_, evIdx, found := v.OffsetOf(string(eID))
	if !found {
		return -1, -1, -1, -1, -1, Measure{}, note.Voice{}, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", eID))
	}
	if !v.Events[evIdx].IsNote() || v.Events[evIdx].Pitch == nil {
		return -1, -1, -1, -1, -1, Measure{}, note.Voice{}, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s is not a note", eID))
	}
	return pIdx, sIdx, mIdx, vIdx, evIdx, m, v, nil
}

func collectSurvivingNotes(v note.Voice, exclStart, exclEnd measure.Fraction, skipID string) []note.PinnedSpan {
	hasExcl := exclEnd.IsPositive()
	var pinned []note.PinnedSpan
	cur := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		evEnd, _ := cur.Add(ev.Duration)
		if (ev.IsPitched() || ev.Fermata != nil || ev.Tuplet != nil) && ev.EventID != skipID {
			overlaps := hasExcl && cur.Cmp(exclEnd) < 0 && exclStart.Cmp(evEnd) < 0
			if !overlaps {
				pinned = append(pinned, note.PinnedSpan{Offset: cur, Event: ev.Clone()})
			}
		}
		cur = evEnd
	}
	return pinned
}

func collectSurvivingWithinCapacity(v note.Voice, cap measure.Fraction) []note.PinnedSpan {
	pinned := collectSurvivingNotes(v, measure.Fraction{}, measure.Fraction{}, "")
	out := make([]note.PinnedSpan, 0, len(pinned))
	for _, p := range pinned {
		if p.Event.IsGrace() && p.Offset.Cmp(cap) > 0 {
			continue
		}
		if p.Event.IsRest() {
			end, _ := p.Offset.Add(p.Event.Duration)
			if end.Cmp(cap) > 0 {
				continue
			}
		}
		out = append(out, p)
	}
	return out
}

func normalizeMeasureVoice(next *Score, mIdx int, origVoice note.Voice, pinned []note.PinnedSpan) (note.Voice, error) {
	ts := next.ActiveTimeSignature(mIdx)
	cap := next.EffectiveCapacity(mIdx)
	origin := next.MetricOrigin(mIdx)
	return origVoice.NormalizeGaps(ts, origin, cap, pinned, func() string {
		return string(next.MintID(PrefixEvent))
	})
}

func replaceSingleEvent(s *Score, pIdx, sIdx, mIdx, vIdx int, origM Measure, origV note.Voice, evIdx int, updated note.Event) (*Score, Patch, []string, bool, error) {
	next := cloneScoreShallow(s)
	nextV := origV.Clone()
	nextV.Events[evIdx] = updated
	out, patch, affected, _, changed, err := finalizeSingleStaffMeasureEdit(s, next, s.NextID, pIdx, sIdx, mIdx, vIdx, origM, nextV, "")
	return out, patch, affected, changed, err
}

func finalizeSingleStaffMeasureEdit(
	beforeScore *Score,
	nextScore *Score,
	beforeNextID uint64,
	pIdx, sIdx, mIdx, vIdx int,
	origMeasure Measure,
	updatedVoice note.Voice,
	createdID string,
) (*Score, Patch, []string, string, bool, error) {
	afterM := origMeasure.Clone()
	afterM.Voices[vIdx] = updatedVoice
	nextScore.Parts[pIdx].Staves[sIdx].Measures[mIdx] = afterM
	patch := Patch{
		BeforeNextID: beforeNextID,
		AfterNextID:  nextScore.NextID,
		Touched: []StaffMeasureDeltaEntry{{
			PartIdx:       pIdx,
			StaffIdx:      sIdx,
			MeasureIdx:    mIdx,
			BeforeMeta:    beforeScore.MeasureMap[mIdx].Clone(),
			AfterMeta:     nextScore.MeasureMap[mIdx].Clone(),
			BeforeMeasure: origMeasure.Clone(),
			AfterMeasure:  afterM.Clone(),
		}},
	}
	return nextScore, patch, []string{string(origMeasure.MeasureID)}, createdID, true, nil
}
