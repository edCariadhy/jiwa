package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) applyBatch(c BatchCommand) (*Score, Patch, []string, string, bool, error) {
	cur := cloneScoreShallow(s)
	anyChanged := false
	var lastCreatedID string
	seenAffected := make(map[string]bool)
	var affected []string

	for _, sub := range c.Commands {
		next, _, subAffected, createdID, changed, err := cur.applyWithoutReconcile(sub)
		if err != nil {
			return nil, Patch{}, nil, "", false, err
		}
		if changed {
			anyChanged = true
			cur = next
			if createdID != "" {
				lastCreatedID = createdID
			}
			for _, mID := range subAffected {
				if !seenAffected[mID] {
					seenAffected[mID] = true
					affected = append(affected, mID)
				}
			}
		}
	}
	if !anyChanged {
		return s, Patch{}, []string{}, "", false, nil
	}
	patch := buildDiffPatch(s, cur)
	return cur, patch, affected, lastCreatedID, true, nil
}

func (s *Score) applyInitEnsemblePreset(c InitEnsemblePresetCommand) (*Score, Patch, []string, string, bool, error) {
	cfg := Config{Measures: c.Measures}
	if c.TimeSignature != nil {
		cfg.TimeSignature = *c.TimeSignature
	}
	if c.KeySignature != nil {
		cfg.KeySignature = *c.KeySignature
	}
	if c.Tempo != nil {
		cfg.Tempo = *c.Tempo
	}
	if c.Metadata != nil {
		cfg.Title = c.Metadata.Title
		cfg.Composer = c.Metadata.Composer
	}
	next, err := NewPreset(c.Preset, cfg)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	return next, buildStructuralPatch(s, next), allMeasureIDs(next), "", true, nil
}

func validateAddPart(c AddPartCommand) error {
	if !c.Role.IsValid() {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid part role %q", c.Role))
	}
	if len(c.Clefs) < 1 || len(c.Clefs) > 2 {
		return NewDomainError(ErrInvalidScore, "part must declare 1..2 clefs")
	}
	if c.Role == RolePiano && len(c.Clefs) != 2 {
		return NewDomainError(ErrInvalidScore, "piano part requires 2 clefs")
	}
	for _, cl := range c.Clefs {
		if !ClefKind(cl).IsValid() {
			return NewDomainError(ErrInvalidClef, fmt.Sprintf("unsupported clef %q", cl))
		}
	}
	if c.InsertAfterPartID != "" {
		if c.InsertAfterPartID.Prefix() != PrefixPart || c.InsertAfterPartID.Validate() != nil {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid insertAfterPartId %q", c.InsertAfterPartID))
		}
	}
	if err := c.Transpose.Normalize().Validate(); err != nil {
		return err
	}
	return c.Timbre.Validate()
}

func findPartIndex(parts []Part, id NodeID) int {
	for i, p := range parts {
		if p.PartID == id {
			return i
		}
	}
	return -1
}

func (s *Score) applyAddPart(c AddPartCommand) (*Score, Patch, []string, string, bool, error) {
	normTimbre := c.Timbre.Normalize()
	if err := s.validateCustomTimbreRef(normTimbre); err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	insertPos := len(s.Parts)
	if c.InsertAfterPartID != "" {
		idx := findPartIndex(s.Parts, c.InsertAfterPartID)
		if idx < 0 {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("part %s not found", c.InsertAfterPartID))
		}
		insertPos = idx + 1
	}
	next := cloneScoreShallow(s)
	p := Part{
		PartID:    next.MintID(PrefixPart),
		Name:      c.Name,
		ShortName: c.ShortName,
		Role:      c.Role,
		Transpose: c.Transpose.Normalize(),
		Timbre:    normTimbre,
		Staves:    make([]Staff, 0, len(c.Clefs)),
	}
	for _, cl := range c.Clefs {
		st := Staff{StaffID: next.MintID(PrefixStaff), Clef: cl, Measures: make([]Measure, len(next.MeasureMap))}
		for i := range next.MeasureMap {
			vID := next.MintID(PrefixVoice)
			rests := buildEmptyRests(next, next.ActiveTimeSignature(i), next.MetricOrigin(i), next.EffectiveCapacity(i))
			st.Measures[i] = Measure{MeasureID: next.MeasureMap[i].MeasureID, Voices: []note.Voice{{VoiceID: string(vID), Events: rests}}}
		}
		p.Staves = append(p.Staves, st)
	}
	parts := make([]Part, 0, len(next.Parts)+1)
	parts = append(parts, next.Parts[:insertPos]...)
	parts = append(parts, p)
	parts = append(parts, next.Parts[insertPos:]...)
	next.Parts = parts
	return next, buildStructuralPatch(s, next), allMeasureIDs(next), string(p.PartID), true, nil
}

func (s *Score) applyRemovePart(c RemovePartCommand) (*Score, Patch, []string, string, bool, error) {
	if len(s.Parts) <= 1 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidScore, "cannot remove the sole remaining part")
	}
	idx := findPartIndex(s.Parts, c.PartID)
	if idx < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("part %s not found", c.PartID))
	}
	next := cloneScoreShallow(s)
	next.Parts = append(next.Parts[:idx], next.Parts[idx+1:]...)
	return next, buildStructuralPatch(s, next), allMeasureIDs(next), "", true, nil
}

func (s *Score) applySetStaffClef(c SetStaffClefCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, ok := s.FindStaff(c.StaffID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("staff %s not found", c.StaffID))
	}
	if s.Parts[pIdx].Staves[sIdx].Clef == c.Clef {
		return s, Patch{}, nil, "", false, nil
	}
	next := cloneScoreShallow(s)
	next.Parts[pIdx].Staves[sIdx].Clef = c.Clef
	return next, buildStructuralPatch(s, next), allMeasureIDs(next), "", true, nil
}

func (s *Score) applyAddVoice(c AddVoiceCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, ok := s.FindStaff(c.StaffID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("staff %s not found", c.StaffID))
	}
	mIdx, ok := s.FindMeasureIndex(c.MeasureID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}
	origM := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	if len(origM.Voices) >= MaxVoicesPerStaff {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s on staff %s already has %d voices", c.MeasureID, c.StaffID, MaxVoicesPerStaff))
	}
	next := cloneScoreShallow(s)
	beforeNextID := s.NextID
	vID := next.MintID(PrefixVoice)
	rests := buildEmptyRests(next, next.ActiveTimeSignature(mIdx), next.MetricOrigin(mIdx), next.EffectiveCapacity(mIdx))
	afterM := origM.Clone()
	afterM.Voices = append(afterM.Voices, note.Voice{VoiceID: string(vID), Events: rests})
	next.Parts[pIdx].Staves[sIdx].Measures[mIdx] = afterM
	patch := Patch{
		BeforeNextID: beforeNextID, AfterNextID: next.NextID,
		Touched: []StaffMeasureDeltaEntry{{
			PartIdx: pIdx, StaffIdx: sIdx, MeasureIdx: mIdx,
			BeforeMeta: s.MeasureMap[mIdx].Clone(), AfterMeta: next.MeasureMap[mIdx].Clone(),
			BeforeMeasure: origM.Clone(), AfterMeasure: afterM.Clone(),
		}},
	}
	return next, patch, []string{string(c.MeasureID)}, string(vID), true, nil
}

func (s *Score) applyRemoveVoice(c RemoveVoiceCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, ok := s.FindStaff(c.StaffID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("staff %s not found", c.StaffID))
	}
	mIdx, ok := s.FindMeasureIndex(c.MeasureID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}
	origM := s.Parts[pIdx].Staves[sIdx].Measures[mIdx]
	vIdx := -1
	for i, v := range origM.Voices {
		if v.VoiceID == string(c.VoiceID) {
			vIdx = i
			break
		}
	}
	if vIdx < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("voice %s not found in measure %s", c.VoiceID, c.MeasureID))
	}
	if vIdx == 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, "cannot remove primary voice 0")
	}
	next := cloneScoreShallow(s)
	afterM := origM.Clone()
	afterM.Voices = append(afterM.Voices[:vIdx], afterM.Voices[vIdx+1:]...)
	next.Parts[pIdx].Staves[sIdx].Measures[mIdx] = afterM

	inMeasure := make(map[NodeID]bool)
	for _, v := range origM.Voices {
		for _, ev := range v.Events {
			inMeasure[NodeID(ev.EventID)] = true
		}
	}
	for i := range next.Spans {
		sp := &next.Spans[i]
		if sp.StaffID != c.StaffID || (sp.Kind != SpanTie && sp.Kind != SpanSlur) {
			continue
		}
		if sp.VoiceSlot > vIdx && inMeasure[sp.StartEventID] && inMeasure[sp.EndEventID] {
			sp.VoiceSlot--
		}
	}

	patch := Patch{
		BeforeNextID: s.NextID, AfterNextID: next.NextID,
		Touched: []StaffMeasureDeltaEntry{{
			PartIdx: pIdx, StaffIdx: sIdx, MeasureIdx: mIdx,
			BeforeMeta: s.MeasureMap[mIdx].Clone(), AfterMeta: next.MeasureMap[mIdx].Clone(),
			BeforeMeasure: origM.Clone(), AfterMeasure: afterM.Clone(),
		}},
	}
	return next, patch, []string{string(c.MeasureID)}, "", true, nil
}

func (s *Score) applyAddSpan(c AddSpanCommand) (*Score, Patch, []string, string, bool, error) {
	next := cloneScoreShallow(s)
	sp := c.Span.Clone().Normalize()
	sp.SpanID = next.MintID(sp.Prefix())
	beforeSpans := cloneSpans(s.Spans)
	next.Spans = append(next.Spans, sp)
	if err := (SpanIntegritySpec{}).IsSatisfiedBy(next); err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	var affected []string
	if _, _, mIdx, _, _, ok := next.FindEventLocation(sp.StartEventID); ok {
		affected = []string{string(next.MeasureMap[mIdx].MeasureID)}
	}
	patch := Patch{
		BeforeNextID: s.NextID, AfterNextID: next.NextID,
		SpansChanged: true, BeforeSpans: beforeSpans, AfterSpans: cloneSpans(next.Spans),
	}
	return next, patch, affected, string(sp.SpanID), true, nil
}

func (s *Score) applyRemoveSpan(c RemoveSpanCommand) (*Score, Patch, []string, string, bool, error) {
	idx := -1
	for i, sp := range s.Spans {
		if sp.SpanID == c.SpanID {
			idx = i
			break
		}
	}
	if idx < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("span %s not found", c.SpanID))
	}
	next := cloneScoreShallow(s)
	beforeSpans := cloneSpans(s.Spans)
	next.Spans = append(next.Spans[:idx], next.Spans[idx+1:]...)
	patch := Patch{
		BeforeNextID: s.NextID, AfterNextID: next.NextID,
		SpansChanged: true, BeforeSpans: beforeSpans, AfterSpans: cloneSpans(next.Spans),
	}
	return next, patch, []string{}, "", true, nil
}
