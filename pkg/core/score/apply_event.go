package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) applyPutEvent(c PutEventCommand) (*Score, Patch, []string, string, bool, error) {
	mIdx, ok := s.FindMeasureIndex(c.MeasureID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}
	origMeasure := s.Parts[0].Staves[0].Measures[mIdx]
	origVoice, err := origMeasure.FindVoice(c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}

	cap := s.EffectiveCapacity(mIdx)
	end, err := c.Offset.Add(c.Duration)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if end.Cmp(cap) > 0 {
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

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	var resolvedPitch *note.Pitch
	if c.Kind == note.KindNote {
		if c.Pitch != nil {
			p := *c.Pitch
			resolvedPitch = &p
		} else {
			p := s.ResolveNearestOctave(mIdx, c.Offset, c.PitchInput.Step)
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

	pinned := collectSurvivingNotes(*origVoice, c.Offset, end, "")
	pinned = append(pinned, note.PinnedSpan{Offset: c.Offset, Event: newEvent})

	normalized, err := normalizeMeasureVoice(next, mIdx, *origVoice, pinned)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	return finalizeSingleMeasureEdit(s, next, beforeNextID, mIdx, origMeasure, normalized, string(newID))
}

func (s *Score) applyDeleteEvent(c DeleteEventCommand) (*Score, Patch, []string, bool, error) {
	mIdx, ok := s.FindMeasureIndex(c.MeasureID)
	if !ok {
		return nil, Patch{}, nil, false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}
	origMeasure := s.Parts[0].Staves[0].Measures[mIdx]
	origVoice, err := origMeasure.FindVoice(c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	_, evIdx, found := origVoice.OffsetOf(string(c.EventID))
	if !found {
		return nil, Patch{}, nil, false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", c.EventID))
	}
	if origVoice.Events[evIdx].IsRest() {
		return s, Patch{}, nil, false, nil
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	pinned := collectSurvivingNotes(*origVoice, measure.Fraction{}, measure.Fraction{}, string(c.EventID))
	normalized, err := normalizeMeasureVoice(next, mIdx, *origVoice, pinned)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	out, patch, affected, _, changed, err := finalizeSingleMeasureEdit(s, next, beforeNextID, mIdx, origMeasure, normalized, "")
	return out, patch, affected, changed, err
}

func (s *Score) applySetEventPitch(c SetEventPitchCommand) (*Score, Patch, []string, bool, error) {
	mIdx, origMeasure, origVoice, evIdx, err := s.locateNoteEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	if *origVoice.Events[evIdx].Pitch == c.Pitch {
		return s, Patch{}, nil, false, nil
	}
	updatedEv, err := origVoice.Events[evIdx].WithPitch(c.Pitch)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	return replaceSingleEvent(s, mIdx, origMeasure, origVoice, evIdx, updatedEv)
}

func (s *Score) applyTransposeEvent(c TransposeEventCommand) (*Score, Patch, []string, bool, error) {
	mIdx, origMeasure, origVoice, evIdx, err := s.locateNoteEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	oldPitch := *origVoice.Events[evIdx].Pitch
	p := oldPitch.TransposeOctaves(c.Octaves).TransposeDiatonic(c.DiatonicSteps, s.ActiveKeySignature(mIdx))
	if p == oldPitch {
		return s, Patch{}, nil, false, nil
	}
	updatedEv, err := origVoice.Events[evIdx].WithPitch(p)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	return replaceSingleEvent(s, mIdx, origMeasure, origVoice, evIdx, updatedEv)
}

func (s *Score) applySetEventAccidental(c SetEventAccidentalCommand) (*Score, Patch, []string, bool, error) {
	mIdx, origMeasure, origVoice, evIdx, err := s.locateNoteEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	oldPitch := *origVoice.Events[evIdx].Pitch
	nextPitch, err := oldPitch.WithAlter(c.Alter)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	if nextPitch == oldPitch {
		return s, Patch{}, nil, false, nil
	}
	updatedEv, err := origVoice.Events[evIdx].WithPitch(nextPitch)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	return replaceSingleEvent(s, mIdx, origMeasure, origVoice, evIdx, updatedEv)
}

func (s *Score) applySetEventDuration(c SetEventDurationCommand) (*Score, Patch, []string, bool, error) {
	mIdx, ok := s.FindMeasureIndex(c.MeasureID)
	if !ok {
		return nil, Patch{}, nil, false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}
	origMeasure := s.Parts[0].Staves[0].Measures[mIdx]
	origVoice, err := origMeasure.FindVoice(c.VoiceID)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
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
	pinned := collectSurvivingNotes(*origVoice, off, end, string(c.EventID))
	pinned = append(pinned, note.PinnedSpan{Offset: off, Event: resized})
	normalized, err := normalizeMeasureVoice(next, mIdx, *origVoice, pinned)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	out, patch, affected, _, changed, err := finalizeSingleMeasureEdit(s, next, beforeNextID, mIdx, origMeasure, normalized, "")
	return out, patch, affected, changed, err
}

func (s *Score) locateNoteEvent(mID, vID, eID NodeID) (int, Measure, *note.Voice, int, error) {
	mIdx, ok := s.FindMeasureIndex(mID)
	if !ok {
		return -1, Measure{}, nil, -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", mID))
	}
	m := s.Parts[0].Staves[0].Measures[mIdx]
	v, err := m.FindVoice(vID)
	if err != nil {
		return -1, Measure{}, nil, -1, err
	}
	_, evIdx, found := v.OffsetOf(string(eID))
	if !found {
		return -1, Measure{}, nil, -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", eID))
	}
	if !v.Events[evIdx].IsNote() || v.Events[evIdx].Pitch == nil {
		return -1, Measure{}, nil, -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s is not a note", eID))
	}
	return mIdx, m, v, evIdx, nil
}

func collectSurvivingNotes(v note.Voice, exclStart, exclEnd measure.Fraction, skipID string) []note.PinnedSpan {
	hasExcl := exclEnd.IsPositive()
	var pinned []note.PinnedSpan
	cur := measure.Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		evEnd, _ := cur.Add(ev.Duration)
		if ev.IsNote() && ev.EventID != skipID {
			overlaps := hasExcl && cur.Cmp(exclEnd) < 0 && exclStart.Cmp(evEnd) < 0
			if !overlaps {
				pinned = append(pinned, note.PinnedSpan{Offset: cur, Event: ev.Clone()})
			}
		}
		cur = evEnd
	}
	return pinned
}

func normalizeMeasureVoice(next *Score, mIdx int, origVoice note.Voice, pinned []note.PinnedSpan) (note.Voice, error) {
	ts := next.ActiveTimeSignature(mIdx)
	cap := next.EffectiveCapacity(mIdx)
	origin := next.MetricOrigin(mIdx)
	return origVoice.NormalizeGaps(ts, origin, cap, pinned, func() string {
		return string(next.MintID(PrefixEvent))
	})
}

func replaceSingleEvent(s *Score, mIdx int, origM Measure, origV *note.Voice, evIdx int, updated note.Event) (*Score, Patch, []string, bool, error) {
	next := cloneScoreShallow(s)
	nextV := origV.Clone()
	nextV.Events[evIdx] = updated
	out, patch, affected, _, changed, err := finalizeSingleMeasureEdit(s, next, s.NextID, mIdx, origM, nextV, "")
	return out, patch, affected, changed, err
}

func finalizeSingleMeasureEdit(
	beforeScore *Score,
	nextScore *Score,
	beforeNextID uint64,
	mIdx int,
	origMeasure Measure,
	updatedVoice note.Voice,
	createdID string,
) (*Score, Patch, []string, string, bool, error) {
	afterM := origMeasure.Clone()
	afterM.Voices[0] = updatedVoice
	nextScore.Parts[0].Staves[0].Measures[mIdx] = afterM
	patch := Patch{
		BeforeNextID: beforeNextID,
		AfterNextID:  nextScore.NextID,
		Touched: []MeasureDeltaEntry{{
			Index:         mIdx,
			BeforeMeta:    beforeScore.MeasureMap[mIdx].Clone(),
			AfterMeta:     nextScore.MeasureMap[mIdx].Clone(),
			BeforeMeasure: origMeasure.Clone(),
			AfterMeasure:  afterM.Clone(),
		}},
	}
	return nextScore, patch, []string{string(origMeasure.MeasureID)}, createdID, true, nil
}
