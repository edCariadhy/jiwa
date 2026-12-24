package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) applyAppendMeasure(c AppendMeasureCommand) (*Score, Patch, []string, bool, error) {
	insertIdx := len(s.MeasureMap)
	if c.AfterMeasureID != "" {
		idx, ok := s.FindMeasureIndex(c.AfterMeasureID)
		if !ok {
			return nil, Patch{}, nil, false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("afterMeasureId %s not found", c.AfterMeasureID))
		}
		insertIdx = idx + 1
	}

	next := cloneScoreShallow(s)
	beforeNextID := s.NextID
	beforeMetas := cloneMeasureMetas(s.MeasureMap)
	insOp := insertSynchronizedMeasure(next, s.ActiveTimeSignature(insertIdx-1), insertIdx)

	patch := Patch{
		BeforeNextID:        beforeNextID,
		AfterNextID:         next.NextID,
		MeasureOrderChanged: true,
		BeforeMeasureMap:    beforeMetas,
		AfterMeasureMap:     cloneMeasureMetas(next.MeasureMap),
		Inserted:            []MeasureInsertOp{insOp},
	}
	return next, patch, []string{string(insOp.Meta.MeasureID)}, true, nil
}

func (s *Score) applyAppendMeasureAndPut(c AppendMeasureAndPutEventCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx := 0, 0
	if c.StaffID != "" {
		var ok bool
		pIdx, sIdx, ok = s.FindStaff(c.StaffID)
		if !ok {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("staff %s not found", c.StaffID))
		}
		if c.PartID != "" && s.Parts[pIdx].PartID != c.PartID {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("staff %s does not belong to part %s", c.StaffID, c.PartID))
		}
	} else if c.PartID != "" {
		found := false
		for i, p := range s.Parts {
			if p.PartID == c.PartID {
				pIdx = i
				found = true
				break
			}
		}
		if !found {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("part %s not found", c.PartID))
		}
	}

	lastIdx := len(s.MeasureMap) - 1
	ts := s.ActiveTimeSignature(lastIdx)
	barDur := ts.BarDuration()
	if c.Duration.Cmp(barDur) > 0 {
		return nil, Patch{}, nil, "", false, NewBarOverflowError(
			fmt.Sprintf("duration %s exceeds new measure capacity %s", c.Duration, barDur),
			BarOverflowDetails{Offset: measure.Fraction{Num: 0, Den: 1}, AttemptedDuration: c.Duration, RemainingCapacity: barDur},
		)
	}

	next := cloneScoreShallow(s)
	beforeNextID := s.NextID
	beforeMetas := cloneMeasureMetas(s.MeasureMap)
	insertIdx := len(next.MeasureMap)
	insOp := insertSynchronizedMeasure(next, ts, insertIdx)

	var resolvedPitch *note.Pitch
	if c.Kind == note.KindNote {
		if c.Pitch != nil {
			p := *c.Pitch
			resolvedPitch = &p
		} else {
			p := s.ResolveNearestOctaveForVoice(pIdx, sIdx, insertIdx, c.VoiceSlot, measure.Fraction{Num: 0, Den: 1}, c.PitchInput.Step)
			resolvedPitch = &p
		}
	}

	targetStaff := &next.Parts[pIdx].Staves[sIdx]
	targetM := &targetStaff.Measures[insertIdx]
	for len(targetM.Voices) <= c.VoiceSlot {
		vID := next.MintID(PrefixVoice)
		rests := buildEmptyRests(next, ts, measure.Fraction{Num: 0, Den: 1}, barDur)
		targetM.Voices = append(targetM.Voices, note.Voice{VoiceID: string(vID), Events: rests})
	}

	newEventID := next.MintID(PrefixEvent)
	pinned := []note.PinnedSpan{{
		Offset: measure.Fraction{Num: 0, Den: 1},
		Event:  note.Event{EventID: string(newEventID), Kind: c.Kind, Duration: c.Duration, Pitch: resolvedPitch},
	}}
	voice, err := targetM.Voices[c.VoiceSlot].NormalizeGaps(ts, measure.Fraction{Num: 0, Den: 1}, barDur, pinned, func() string {
		return string(next.MintID(PrefixEvent))
	})
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	targetM.Voices[c.VoiceSlot] = voice
	for k := range insOp.StaffMeasures {
		if insOp.StaffMeasures[k].StaffID == targetStaff.StaffID {
			insOp.StaffMeasures[k].Measure = targetM.Clone()
		}
	}

	patch := Patch{
		BeforeNextID:        beforeNextID,
		AfterNextID:         next.NextID,
		MeasureOrderChanged: true,
		BeforeMeasureMap:    beforeMetas,
		AfterMeasureMap:     cloneMeasureMetas(next.MeasureMap),
		Inserted:            []MeasureInsertOp{insOp},
	}
	return next, patch, []string{string(insOp.Meta.MeasureID)}, string(newEventID), true, nil
}

func (s *Score) applyDeleteMeasure(c DeleteMeasureCommand) (*Score, Patch, []string, bool, error) {
	if len(s.MeasureMap) <= 1 {
		return nil, Patch{}, nil, false, NewDomainError(ErrMinMeasures, "cannot delete the sole remaining measure")
	}
	idx, ok := s.FindMeasureIndex(c.MeasureID)
	if !ok {
		return nil, Patch{}, nil, false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}

	next := cloneScoreShallow(s)
	beforeMetas := cloneMeasureMetas(s.MeasureMap)
	remOp := MeasureRemoveOp{Index: idx, Meta: s.MeasureMap[idx].Clone()}
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			remOp.StaffMeasures = append(remOp.StaffMeasures, StaffMeasurePatch{
				PartID:  p.PartID,
				StaffID: st.StaffID,
				Measure: st.Measures[idx].Clone(),
			})
		}
	}

	next.MeasureMap = append(next.MeasureMap[:idx], next.MeasureMap[idx+1:]...)
	removeStaffMeasuresAt(next, idx)

	if idx == 0 {
		ts, ks, tp := s.ActiveTimeSignature(0), s.ActiveKeySignature(0), s.ActiveTempo(0)
		if next.MeasureMap[0].TimeSignature == nil {
			next.MeasureMap[0].TimeSignature = &ts
		}
		if next.MeasureMap[0].KeySignature == nil {
			next.MeasureMap[0].KeySignature = &ks
		}
		if next.MeasureMap[0].Tempo == nil {
			next.MeasureMap[0].Tempo = &tp
		}
		next.MeasureMap[0].CapacityOverride = nil
	}
	for i := range next.MeasureMap {
		next.MeasureMap[i].Index = i
	}

	patch := Patch{
		BeforeNextID:        s.NextID,
		AfterNextID:         next.NextID,
		MeasureOrderChanged: true,
		BeforeMeasureMap:    beforeMetas,
		AfterMeasureMap:     cloneMeasureMetas(next.MeasureMap),
		Removed:             []MeasureRemoveOp{remOp},
	}
	affected := []string{string(c.MeasureID)}
	if idx == 0 && len(next.MeasureMap) > 0 {
		affected = append(affected, string(next.MeasureMap[0].MeasureID))
	}
	return next, patch, affected, true, nil
}

func (s *Score) applySetTimeSignature(c SetTimeSignatureCommand) (*Score, Patch, []string, bool, error) {
	newTS := measure.TimeSignature{Beats: c.Beats, BeatType: c.BeatType}
	if s.ActiveTimeSignature(0) == newTS {
		return s, Patch{}, nil, false, nil
	}
	newBarDur := newTS.BarDuration()
	if s.MeasureMap[0].CapacityOverride != nil && s.MeasureMap[0].CapacityOverride.Cmp(newBarDur) >= 0 {
		vID := s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
		return nil, Patch{}, nil, false, NewBarOverflowError(
			fmt.Sprintf("existing pickup %s >= new bar duration %s", *s.MeasureMap[0].CapacityOverride, newBarDur),
			BarOverflowDetails{MeasureID: string(s.MeasureMap[0].MeasureID), VoiceID: vID, AttemptedDuration: *s.MeasureMap[0].CapacityOverride, RemainingCapacity: newBarDur},
		)
	}

	for i := range s.MeasureMap {
		newCap := newBarDur
		if i == 0 && s.MeasureMap[0].CapacityOverride != nil {
			newCap = *s.MeasureMap[0].CapacityOverride
		}
		for _, p := range s.Parts {
			for _, st := range p.Staves {
				for _, v := range st.Measures[i].Voices {
					if past, off, ev := v.HasNotesPast(newCap); past {
						end, _ := off.Add(ev.Duration)
						return nil, Patch{}, nil, false, NewBarOverflowError(
							fmt.Sprintf("note in measure %s extends to %s past new capacity %s", s.MeasureMap[i].MeasureID, end, newCap),
							BarOverflowDetails{MeasureID: string(s.MeasureMap[i].MeasureID), VoiceID: v.VoiceID, Offset: off, AttemptedDuration: ev.Duration, RemainingCapacity: newCap},
						)
					}
				}
			}
		}
	}

	next := cloneScoreShallow(s)
	beforeNextID := s.NextID
	next.MeasureMap[0].TimeSignature = &newTS

	var touched []StaffMeasureDeltaEntry
	var affected []string
	for i := range next.MeasureMap {
		affected = append(affected, string(s.MeasureMap[i].MeasureID))
		for pIdx := range next.Parts {
			for sIdx := range next.Parts[pIdx].Staves {
				origM := s.Parts[pIdx].Staves[sIdx].Measures[i]
				afterM := origM.Clone()
				for vIdx, origV := range origM.Voices {
					pinned := collectSurvivingNotes(origV, measure.Fraction{}, measure.Fraction{}, "")
					normV, err := normalizeMeasureVoice(next, i, origV, pinned)
					if err != nil {
						return nil, Patch{}, nil, false, err
					}
					afterM.Voices[vIdx] = normV
				}
				next.Parts[pIdx].Staves[sIdx].Measures[i] = afterM
				touched = append(touched, StaffMeasureDeltaEntry{
					PartIdx: pIdx, StaffIdx: sIdx, MeasureIdx: i,
					BeforeMeta: s.MeasureMap[i].Clone(), AfterMeta: next.MeasureMap[i].Clone(),
					BeforeMeasure: origM.Clone(), AfterMeasure: afterM.Clone(),
				})
			}
		}
	}
	return next, Patch{BeforeNextID: beforeNextID, AfterNextID: next.NextID, Touched: touched}, affected, true, nil
}

func (s *Score) applySetPickupDuration(c SetPickupDurationCommand) (*Score, Patch, []string, bool, error) {
	cur := s.MeasureMap[0].CapacityOverride
	if (cur == nil && c.CapacityOverride == nil) || (cur != nil && c.CapacityOverride != nil && cur.Equal(*c.CapacityOverride)) {
		return s, Patch{}, nil, false, nil
	}
	barDur := s.ActiveTimeSignature(0).BarDuration()
	if c.CapacityOverride != nil {
		if c.CapacityOverride.Cmp(barDur) >= 0 {
			return nil, Patch{}, nil, false, NewDomainError(ErrInvalidPickup, fmt.Sprintf("pickup %s must be < bar duration %s", *c.CapacityOverride, barDur))
		}
		for _, p := range s.Parts {
			for _, st := range p.Staves {
				for _, v := range st.Measures[0].Voices {
					if past, off, ev := v.HasNotesPast(*c.CapacityOverride); past {
						return nil, Patch{}, nil, false, NewBarOverflowError(
							fmt.Sprintf("existing note at %s exceeds pickup capacity %s", off, *c.CapacityOverride),
							BarOverflowDetails{MeasureID: string(s.MeasureMap[0].MeasureID), VoiceID: v.VoiceID, Offset: off, AttemptedDuration: ev.Duration, RemainingCapacity: *c.CapacityOverride},
						)
					}
				}
			}
		}
	}

	next := cloneScoreShallow(s)
	beforeNextID := s.NextID
	if c.CapacityOverride != nil {
		cp := *c.CapacityOverride
		next.MeasureMap[0].CapacityOverride = &cp
	} else {
		next.MeasureMap[0].CapacityOverride = nil
	}

	var touched []StaffMeasureDeltaEntry
	for pIdx := range next.Parts {
		for sIdx := range next.Parts[pIdx].Staves {
			origM := s.Parts[pIdx].Staves[sIdx].Measures[0]
			afterM := origM.Clone()
			for vIdx, origV := range origM.Voices {
				pinned := collectSurvivingNotes(origV, measure.Fraction{}, measure.Fraction{}, "")
				normV, err := normalizeMeasureVoice(next, 0, origV, pinned)
				if err != nil {
					return nil, Patch{}, nil, false, err
				}
				afterM.Voices[vIdx] = normV
			}
			next.Parts[pIdx].Staves[sIdx].Measures[0] = afterM
			touched = append(touched, StaffMeasureDeltaEntry{
				PartIdx: pIdx, StaffIdx: sIdx, MeasureIdx: 0,
				BeforeMeta: s.MeasureMap[0].Clone(), AfterMeta: next.MeasureMap[0].Clone(),
				BeforeMeasure: origM.Clone(), AfterMeasure: afterM.Clone(),
			})
		}
	}
	return next, Patch{BeforeNextID: beforeNextID, AfterNextID: next.NextID, Touched: touched}, []string{string(s.MeasureMap[0].MeasureID)}, true, nil
}

func (s *Score) applySetKeySignature(c SetKeySignatureCommand) (*Score, Patch, []string, bool, error) {
	newKS := note.KeySignature{Fifths: c.Fifths, Mode: c.Mode}
	if s.ActiveKeySignature(0) == newKS {
		return s, Patch{}, nil, false, nil
	}
	next := cloneScoreShallow(s)
	next.MeasureMap[0].KeySignature = &newKS
	return next, buildBar0MetaPatch(s, next), []string{string(s.MeasureMap[0].MeasureID)}, true, nil
}

func (s *Score) applySetTempo(c SetTempoCommand) (*Score, Patch, []string, bool, error) {
	newTempo := Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: c.BPM}
	if cur := s.ActiveTempo(0); cur.BPM == newTempo.BPM && cur.BeatUnit.Equal(newTempo.BeatUnit) {
		return s, Patch{}, nil, false, nil
	}
	next := cloneScoreShallow(s)
	next.MeasureMap[0].Tempo = &newTempo
	return next, buildBar0MetaPatch(s, next), []string{string(s.MeasureMap[0].MeasureID)}, true, nil
}

func (s *Score) applySetMetadata(c SetMetadataCommand) (*Score, Patch, []string, bool, error) {
	nextMD := s.Metadata
	if c.Title != nil {
		nextMD.Title = *c.Title
	}
	if c.Composer != nil {
		nextMD.Composer = *c.Composer
	}
	if s.Metadata.Equal(nextMD) {
		return s, Patch{}, nil, false, nil
	}
	next := cloneScoreShallow(s)
	next.Metadata = nextMD
	return next, Patch{BeforeNextID: s.NextID, AfterNextID: next.NextID, MetadataChanged: true, BeforeMetadata: s.Metadata, AfterMetadata: nextMD}, []string{}, true, nil
}
