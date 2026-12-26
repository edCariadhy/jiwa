package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) locatePitchedEvent(mID, vID, eID NodeID) (int, int, int, int, int, Measure, note.Voice, error) {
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
	if !v.Events[evIdx].IsPitched() {
		return -1, -1, -1, -1, -1, Measure{}, note.Voice{}, NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s is not a pitched event", eID))
	}
	return pIdx, sIdx, mIdx, vIdx, evIdx, m, v, nil
}

// materializeLegacyTies assigns explicit TiePitch = &origPitch on any legacy nil-TiePitch tie
// touching eventID when upgrading KindNote -> KindChord and origPitch's MIDI remains present.
func materializeLegacyTies(next *Score, eventID NodeID, origPitch note.Pitch, upgraded note.Event) {
	if !upgraded.ContainsMIDI(origPitch.MIDI()) {
		return
	}
	for i := range next.Spans {
		sp := &next.Spans[i]
		if sp.Kind != SpanTie || sp.TiePitch != nil {
			continue
		}
		if sp.StartEventID == eventID || sp.EndEventID == eventID {
			p := origPitch
			sp.TiePitch = &p
		}
	}
}

// provisionVoiceSlot appends canonical rest-filled voices until measure (pIdx, sIdx, mIdx)
// contains slot vIdx. Callers must snapshot BeforeMeasure prior to invoking this helper.
func provisionVoiceSlot(next *Score, pIdx, sIdx, mIdx, vIdx int) {
	m := next.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	if len(m.Voices) > vIdx {
		return
	}
	afterM := m.Clone()
	ts := next.ActiveTimeSignature(mIdx)
	origin := next.MetricOrigin(mIdx)
	cap := next.EffectiveCapacity(mIdx)
	for len(afterM.Voices) <= vIdx {
		vID := next.MintID(PrefixVoice)
		rests := buildEmptyRests(next, ts, origin, cap)
		afterM.Voices = append(afterM.Voices, note.Voice{VoiceID: string(vID), Events: rests})
	}
	next.Parts[pIdx].Staves[sIdx].Measures[mIdx] = afterM
}

func (s *Score) applyAddChordTone(c AddChordToneCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	origEv := origV.Events[evIdx]
	updatedEv, changed, err := origEv.AddPitch(c.Pitch)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	if !changed {
		return s, Patch{}, nil, "", false, nil
	}
	next, patch, affected, _, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if origEv.IsNote() && updatedEv.IsChord() && origEv.Pitch != nil {
		materializeLegacyTies(next, c.EventID, *origEv.Pitch, updatedEv)
	}
	return next, patch, affected, "", true, nil
}

func (s *Score) applyRemoveChordTone(c RemoveChordToneCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	updatedEv, err := origV.Events[evIdx].RemovePitch(c.Pitch)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	next, patch, affected, changed, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	return next, patch, affected, "", changed, err
}

func (s *Score) applySetChordPitches(c SetChordPitchesCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	origEv := origV.Events[evIdx]
	updatedEv, err := origEv.WithPitches(c.Pitches)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	if origEv.EqualPitches(updatedEv) {
		return s, Patch{}, nil, "", false, nil
	}
	next, patch, affected, _, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if origEv.IsNote() && updatedEv.IsChord() && origEv.Pitch != nil {
		materializeLegacyTies(next, c.EventID, *origEv.Pitch, updatedEv)
	}
	return next, patch, affected, "", true, nil
}

func (s *Score) applyPutChord(c PutChordCommand) (*Score, Patch, []string, string, bool, error) {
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
		if !c.AutoTie {
			rem, _ := cap.Sub(c.Offset)
			if rem.Num < 0 {
				rem = measure.Fraction{Num: 0, Den: 1}
			}
			return nil, Patch{}, nil, "", false, NewBarOverflowError(
				fmt.Sprintf("chord at %s+%s exceeds bar capacity %s", c.Offset, c.Duration, cap),
				BarOverflowDetails{
					MeasureID:         string(c.MeasureID),
					VoiceID:           string(c.VoiceID),
					Offset:            c.Offset,
					AttemptedDuration: c.Duration,
					RemainingCapacity: rem,
				},
			)
		}
		return s.applyPutChordAutoTie(pIdx, sIdx, mIdx, vIdx, c)
	}

	norm, err := note.NormalizeChordPitches(c.Pitches)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	origMeasure := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	origVoice := origMeasure.Voices[vIdx]
	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	newID := next.MintID(PrefixEvent)
	newEvent, err := note.NewChord(string(newID), c.Duration, norm)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	pinned := collectSurvivingNotes(origVoice, c.Offset, end, "")
	pinned = append(pinned, note.PinnedSpan{Offset: c.Offset, Event: newEvent})
	normalized, err := normalizeMeasureVoice(next, mIdx, origVoice, pinned)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	return finalizeSingleStaffMeasureEdit(s, next, beforeNextID, pIdx, sIdx, mIdx, vIdx, origMeasure, normalized, string(newID))
}

func (s *Score) applyPutChordAutoTie(pIdx, sIdx, mIdx, vIdx int, c PutChordCommand) (*Score, Patch, []string, string, bool, error) {
	if c.Offset.Cmp(s.EffectiveCapacity(mIdx)) >= 0 {
		return nil, Patch{}, nil, "", false, NewBarOverflowError(
			fmt.Sprintf("offset %s >= bar capacity", c.Offset),
			BarOverflowDetails{MeasureID: string(c.MeasureID), VoiceID: string(c.VoiceID), Offset: c.Offset, AttemptedDuration: c.Duration},
		)
	}
	norm, err := note.NormalizeChordPitches(c.Pitches)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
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
			inserted = append(inserted, appendSynchronizedMeasure(next, next.ActiveTimeSignature(curMIdx-1)))
		}
		// Capture pre-provisioning measure state so Undo removes auto-provisioned voices cleanly.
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
		newEv, err := note.NewChord(string(segID), seg, norm)
		if err != nil {
			return nil, Patch{}, nil, "", false, ToDomainError(err)
		}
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
				PartIdx: pIdx, StaffIdx: sIdx, MeasureIdx: curMIdx,
				BeforeMeta: s.MeasureMap[curMIdx].Clone(), AfterMeta: next.MeasureMap[curMIdx].Clone(),
				BeforeMeasure: beforeM, AfterMeasure: afterM.Clone(),
			})
		}

		if prevSegID == "" {
			headSegID = segID
		} else {
			for _, p := range norm {
				pCopy := p
				next.Spans = append(next.Spans, Span{
					SpanID:       next.MintID(PrefixTie),
					Kind:         SpanTie,
					StaffID:      staffID,
					VoiceSlot:    vIdx,
					StartEventID: prevSegID,
					EndEventID:   segID,
					TiePitch:     &pCopy,
				})
			}
		}
		prevSegID = segID
		rem, _ = rem.Sub(seg)
		curMIdx++
		curOffset = measure.Fraction{Num: 0, Den: 1}
	}

	patch := Patch{
		BeforeNextID: beforeNextID, AfterNextID: next.NextID,
		SpansChanged: true, BeforeSpans: beforeSpans, AfterSpans: cloneSpans(next.Spans),
		MeasureOrderChanged: len(inserted) > 0,
		BeforeMeasureMap:    beforeMetas, AfterMeasureMap: cloneMeasureMetas(next.MeasureMap),
		Inserted: inserted, Touched: touched,
	}
	return next, patch, affected, string(headSegID), true, nil
}
