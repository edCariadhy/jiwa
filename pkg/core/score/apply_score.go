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
	beforeNextID := next.NextID
	beforeMetas := cloneMeasureMetas(s.MeasureMap)

	newMeasure, newMeta := buildEmptyMeasure(next, s.ActiveTimeSignature(insertIdx-1), insertIdx)
	insertMeasureAt(next, insertIdx, newMeta, newMeasure)

	insertedCopy := newMeasure.Clone()
	patch := Patch{
		BeforeNextID:        beforeNextID,
		AfterNextID:         next.NextID,
		MeasureOrderChanged: true,
		BeforeMeasureMap:    beforeMetas,
		AfterMeasureMap:     cloneMeasureMetas(next.MeasureMap),
		InsertedIndex:       insertIdx,
		InsertedMeasure:     &insertedCopy,
	}
	return next, patch, []string{string(newMeasure.MeasureID)}, true, nil
}

func (s *Score) applyAppendMeasureAndPut(c AppendMeasureAndPutEventCommand) (*Score, Patch, []string, string, bool, error) {
	lastIdx := len(s.MeasureMap) - 1
	ts := s.ActiveTimeSignature(lastIdx)
	barDur := ts.BarDuration()
	if c.Duration.Cmp(barDur) > 0 {
		return nil, Patch{}, nil, "", false, NewBarOverflowError(
			fmt.Sprintf("duration %s exceeds new measure capacity %s", c.Duration, barDur),
			BarOverflowDetails{
				MeasureID:         "",
				VoiceID:           "",
				Offset:            measure.Fraction{Num: 0, Den: 1},
				AttemptedDuration: c.Duration,
				RemainingCapacity: barDur,
			},
		)
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	beforeMetas := cloneMeasureMetas(s.MeasureMap)

	insertIdx := len(next.MeasureMap)
	mID := next.MintID(PrefixMeasure)
	vID := next.MintID(PrefixVoice)
	meta := MeasureMeta{MeasureID: mID, Index: insertIdx}

	var resolvedPitch *note.Pitch
	if c.Kind == note.KindNote {
		if c.Pitch != nil {
			p := *c.Pitch
			resolvedPitch = &p
		} else {
			p := s.ResolveNearestOctave(insertIdx, measure.Fraction{Num: 0, Den: 1}, c.PitchInput.Step)
			resolvedPitch = &p
		}
	}

	newEventID := next.MintID(PrefixEvent)
	pinned := []note.PinnedSpan{{
		Offset: measure.Fraction{Num: 0, Den: 1},
		Event: note.Event{
			EventID:  string(newEventID),
			Kind:     c.Kind,
			Duration: c.Duration,
			Pitch:    resolvedPitch,
		},
	}}
	voice, err := (note.Voice{VoiceID: string(vID)}).NormalizeGaps(ts, measure.Fraction{Num: 0, Den: 1}, barDur, pinned, func() string {
		return string(next.MintID(PrefixEvent))
	})
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	newMeasure := Measure{MeasureID: mID, Voices: []note.Voice{voice}}
	insertMeasureAt(next, insertIdx, meta, newMeasure)

	insertedCopy := newMeasure.Clone()
	patch := Patch{
		BeforeNextID:        beforeNextID,
		AfterNextID:         next.NextID,
		MeasureOrderChanged: true,
		BeforeMeasureMap:    beforeMetas,
		AfterMeasureMap:     cloneMeasureMetas(next.MeasureMap),
		InsertedIndex:       insertIdx,
		InsertedMeasure:     &insertedCopy,
	}
	return next, patch, []string{string(mID)}, string(newEventID), true, nil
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
	removed := s.Parts[0].Staves[0].Measures[idx].Clone()

	next.MeasureMap = append(next.MeasureMap[:idx], next.MeasureMap[idx+1:]...)
	measures := next.Parts[0].Staves[0].Measures
	next.Parts[0].Staves[0].Measures = append(measures[:idx], measures[idx+1:]...)

	if idx == 0 {
		ts := s.ActiveTimeSignature(0)
		ks := s.ActiveKeySignature(0)
		tp := s.ActiveTempo(0)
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
		RemovedIndex:        idx,
		RemovedMeasure:      &removed,
	}
	affected := []string{string(c.MeasureID)}
	if idx == 0 && len(next.MeasureMap) > 0 {
		affected = append(affected, string(next.MeasureMap[0].MeasureID))
	}
	return next, patch, affected, true, nil
}

func (s *Score) applySetTimeSignature(c SetTimeSignatureCommand) (*Score, Patch, []string, bool, error) {
	newTS := measure.TimeSignature{Beats: c.Beats, BeatType: c.BeatType}
	curTS := s.ActiveTimeSignature(0)
	if curTS == newTS {
		return s, Patch{}, nil, false, nil
	}
	newBarDur := newTS.BarDuration()
	if s.MeasureMap[0].CapacityOverride != nil && s.MeasureMap[0].CapacityOverride.Cmp(newBarDur) >= 0 {
		vID := s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
		return nil, Patch{}, nil, false, NewBarOverflowError(
			fmt.Sprintf("existing pickup %s >= new bar duration %s", *s.MeasureMap[0].CapacityOverride, newBarDur),
			BarOverflowDetails{
				MeasureID:         string(s.MeasureMap[0].MeasureID),
				VoiceID:           vID,
				Offset:            measure.Fraction{Num: 0, Den: 1},
				AttemptedDuration: *s.MeasureMap[0].CapacityOverride,
				RemainingCapacity: newBarDur,
			},
		)
	}

	for i := range s.MeasureMap {
		newCap := newBarDur
		if i == 0 && s.MeasureMap[0].CapacityOverride != nil {
			newCap = *s.MeasureMap[0].CapacityOverride
		}
		v := s.Parts[0].Staves[0].Measures[i].Voices[0]
		if past, off, ev := v.HasNotesPast(newCap); past {
			end, _ := off.Add(ev.Duration)
			return nil, Patch{}, nil, false, NewBarOverflowError(
				fmt.Sprintf("note in measure %s extends to %s past new capacity %s", s.MeasureMap[i].MeasureID, end, newCap),
				BarOverflowDetails{
					MeasureID:         string(s.MeasureMap[i].MeasureID),
					VoiceID:           v.VoiceID,
					Offset:            off,
					AttemptedDuration: ev.Duration,
					RemainingCapacity: newCap,
				},
			)
		}
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	next.MeasureMap[0].TimeSignature = &newTS

	var touched []MeasureDeltaEntry
	var affected []string
	for i := range next.MeasureMap {
		origM := s.Parts[0].Staves[0].Measures[i]
		origV := origM.Voices[0]
		pinned := collectSurvivingNotes(origV, measure.Fraction{}, measure.Fraction{}, "")
		normV, err := normalizeMeasureVoice(next, i, origV, pinned)
		if err != nil {
			return nil, Patch{}, nil, false, err
		}
		afterM := origM.Clone()
		afterM.Voices[0] = normV
		next.Parts[0].Staves[0].Measures[i] = afterM
		touched = append(touched, MeasureDeltaEntry{
			Index:         i,
			BeforeMeta:    s.MeasureMap[i].Clone(),
			AfterMeta:     next.MeasureMap[i].Clone(),
			BeforeMeasure: origM.Clone(),
			AfterMeasure:  afterM.Clone(),
		})
		affected = append(affected, string(origM.MeasureID))
	}

	patch := Patch{
		BeforeNextID: beforeNextID,
		AfterNextID:  next.NextID,
		Touched:      touched,
	}
	return next, patch, affected, true, nil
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
		v := s.Parts[0].Staves[0].Measures[0].Voices[0]
		if past, off, ev := v.HasNotesPast(*c.CapacityOverride); past {
			return nil, Patch{}, nil, false, NewBarOverflowError(
				fmt.Sprintf("existing note at %s exceeds pickup capacity %s", off, *c.CapacityOverride),
				BarOverflowDetails{
					MeasureID:         string(s.MeasureMap[0].MeasureID),
					VoiceID:           v.VoiceID,
					Offset:            off,
					AttemptedDuration: ev.Duration,
					RemainingCapacity: *c.CapacityOverride,
				},
			)
		}
	}

	next := cloneScoreShallow(s)
	beforeNextID := next.NextID
	if c.CapacityOverride != nil {
		cp := *c.CapacityOverride
		next.MeasureMap[0].CapacityOverride = &cp
	} else {
		next.MeasureMap[0].CapacityOverride = nil
	}

	origM := s.Parts[0].Staves[0].Measures[0]
	origV := origM.Voices[0]
	pinned := collectSurvivingNotes(origV, measure.Fraction{}, measure.Fraction{}, "")
	normV, err := normalizeMeasureVoice(next, 0, origV, pinned)
	if err != nil {
		return nil, Patch{}, nil, false, err
	}
	out, patch, affected, _, changed, err := finalizeSingleMeasureEdit(s, next, beforeNextID, 0, origM, normV, "")
	return out, patch, affected, changed, err
}

func (s *Score) applySetKeySignature(c SetKeySignatureCommand) (*Score, Patch, []string, bool, error) {
	newKS := note.KeySignature{Fifths: c.Fifths, Mode: c.Mode}
	if s.ActiveKeySignature(0) == newKS {
		return s, Patch{}, nil, false, nil
	}
	next := cloneScoreShallow(s)
	next.MeasureMap[0].KeySignature = &newKS
	origM := s.Parts[0].Staves[0].Measures[0]
	patch := Patch{
		BeforeNextID: s.NextID,
		AfterNextID:  next.NextID,
		Touched: []MeasureDeltaEntry{{
			Index:         0,
			BeforeMeta:    s.MeasureMap[0].Clone(),
			AfterMeta:     next.MeasureMap[0].Clone(),
			BeforeMeasure: origM.Clone(),
			AfterMeasure:  origM.Clone(),
		}},
	}
	return next, patch, []string{string(origM.MeasureID)}, true, nil
}

func (s *Score) applySetTempo(c SetTempoCommand) (*Score, Patch, []string, bool, error) {
	newTempo := Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: c.BPM}
	if cur := s.ActiveTempo(0); cur.BPM == newTempo.BPM && cur.BeatUnit.Equal(newTempo.BeatUnit) {
		return s, Patch{}, nil, false, nil
	}
	next := cloneScoreShallow(s)
	next.MeasureMap[0].Tempo = &newTempo
	origM := s.Parts[0].Staves[0].Measures[0]
	patch := Patch{
		BeforeNextID: s.NextID,
		AfterNextID:  next.NextID,
		Touched: []MeasureDeltaEntry{{
			Index:         0,
			BeforeMeta:    s.MeasureMap[0].Clone(),
			AfterMeta:     next.MeasureMap[0].Clone(),
			BeforeMeasure: origM.Clone(),
			AfterMeasure:  origM.Clone(),
		}},
	}
	return next, patch, []string{string(origM.MeasureID)}, true, nil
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
	patch := Patch{
		BeforeNextID:    s.NextID,
		AfterNextID:     next.NextID,
		MetadataChanged: true,
		BeforeMetadata:  s.Metadata,
		AfterMetadata:   nextMD,
	}
	return next, patch, []string{}, true, nil
}

func buildEmptyMeasure(next *Score, ts measure.TimeSignature, index int) (Measure, MeasureMeta) {
	mID := next.MintID(PrefixMeasure)
	vID := next.MintID(PrefixVoice)
	barDur := ts.BarDuration()
	durs := measure.DecomposeRests(ts, measure.Fraction{Num: 0, Den: 1}, barDur, measure.Fraction{Num: 0, Den: 1}, barDur)
	events := make([]note.Event, len(durs))
	for i, d := range durs {
		events[i] = note.Event{EventID: string(next.MintID(PrefixEvent)), Kind: note.KindRest, Duration: d}
	}
	return Measure{MeasureID: mID, Voices: []note.Voice{{VoiceID: string(vID), Events: events}}},
		MeasureMeta{MeasureID: mID, Index: index}
}

func insertMeasureAt(next *Score, idx int, meta MeasureMeta, m Measure) {
	mm := make([]MeasureMeta, 0, len(next.MeasureMap)+1)
	mm = append(mm, next.MeasureMap[:idx]...)
	mm = append(mm, meta)
	mm = append(mm, next.MeasureMap[idx:]...)
	for i := range mm {
		mm[i].Index = i
	}
	next.MeasureMap = mm

	oldM := next.Parts[0].Staves[0].Measures
	ms := make([]Measure, 0, len(oldM)+1)
	ms = append(ms, oldM[:idx]...)
	ms = append(ms, m)
	ms = append(ms, oldM[idx:]...)
	next.Parts[0].Staves[0].Measures = ms
}
