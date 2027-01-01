package score

import "fmt"

// Specification defines the composable pure-domain invariant contract (<= 1 method).
type Specification[T any] interface {
	IsSatisfiedBy(candidate T) error
}

// CompositeSpec evaluates a sequence of Specifications in order.
type CompositeSpec[T any] struct {
	Specs []Specification[T]
}

// IsSatisfiedBy returns the first failing specification error, if any.
func (c CompositeSpec[T]) IsSatisfiedBy(candidate T) error {
	for _, spec := range c.Specs {
		if err := spec.IsSatisfiedBy(candidate); err != nil {
			return err
		}
	}
	return nil
}

// HeaderSpec verifies schemaVersion, MeasureMap alignment, and Part/Staff headers.
type HeaderSpec struct{}

// IsSatisfiedBy validates score header, measureMap, and multistaff alignment invariants.
func (HeaderSpec) IsSatisfiedBy(s *Score) error {
	if s == nil {
		return NewDomainError(ErrInvalidScore, "score is nil")
	}
	if s.SchemaVersion != "2.0" {
		return NewDomainError(ErrSchemaVersion, fmt.Sprintf("unsupported schemaVersion %q; expected \"2.0\"", s.SchemaVersion))
	}
	if len(s.MeasureMap) < 1 {
		return NewDomainError(ErrInvalidScore, "score must contain at least 1 measure")
	}
	if len(s.Parts) < 1 {
		return NewDomainError(ErrInvalidScore, "score must contain at least 1 part")
	}

	for _, p := range s.Parts {
		if err := p.Validate(); err != nil {
			return err
		}
		for _, st := range p.Staves {
			if len(st.Measures) != len(s.MeasureMap) {
				return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap length (%d) != staff %s measures length (%d)", len(s.MeasureMap), st.StaffID, len(st.Measures)))
			}
		}
	}

	m0 := s.MeasureMap[0]
	if m0.TimeSignature == nil {
		return NewDomainError(ErrInvalidTimeSignature, "measureMap[0].timeSignature is required")
	}
	if err := m0.TimeSignature.Validate(); err != nil {
		return ToDomainError(err)
	}
	if m0.KeySignature == nil {
		return NewDomainError(ErrInvalidKeySignature, "measureMap[0].keySignature is required")
	}
	if err := m0.KeySignature.Validate(); err != nil {
		return ToDomainError(err)
	}
	if m0.Tempo == nil {
		return NewDomainError(ErrInvalidTempo, "measureMap[0].tempo is required")
	}
	if err := m0.Tempo.Validate(); err != nil {
		return err
	}

	for i, meta := range s.MeasureMap {
		if meta.Index != i {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap[%d].index = %d; expected %d", i, meta.Index, i))
		}
		for _, p := range s.Parts {
			for _, st := range p.Staves {
				if meta.MeasureID != st.Measures[i].MeasureID {
					return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap[%d].measureId %s != staff %s measureId %s", i, meta.MeasureID, st.StaffID, st.Measures[i].MeasureID))
				}
			}
		}
		if meta.TimeSignature != nil {
			if err := meta.TimeSignature.Validate(); err != nil {
				return ToDomainError(err)
			}
		}
		if meta.KeySignature != nil {
			if err := meta.KeySignature.Validate(); err != nil {
				return ToDomainError(err)
			}
		}
		if meta.Tempo != nil {
			if err := meta.Tempo.Validate(); err != nil {
				return err
			}
		}
		if meta.CapacityOverride != nil {
			if i != 0 {
				return NewDomainError(ErrInvalidPickup, fmt.Sprintf("capacityOverride only permitted on measure index 0 (found on %d)", i))
			}
			if err := meta.CapacityOverride.Validate(); err != nil {
				return NewDomainError(ErrInvalidPickup, err.Error())
			}
			barDur := s.ActiveTimeSignature(0).BarDuration()
			if !meta.CapacityOverride.IsPositive() || meta.CapacityOverride.Cmp(barDur) >= 0 {
				return NewDomainError(ErrInvalidPickup, fmt.Sprintf("pickup duration %s must satisfy 0 < cap < %s", *meta.CapacityOverride, barDur))
			}
		}
	}
	if err := validateMeasureMapRepeatsAndVoltas(s.MeasureMap); err != nil {
		return err
	}
	return nil
}

// UniqueIDSpec enforces monotonic NodeID syntax, uniqueness, and < NextID bounds.
type UniqueIDSpec struct{}

// IsSatisfiedBy verifies all structural and span IDs are unique and < NextID.
func (UniqueIDSpec) IsSatisfiedBy(s *Score) error {
	seen := make(map[NodeID]struct{})
	checkID := func(id NodeID) error {
		if err := id.Validate(); err != nil {
			return err
		}
		n, err := id.NumericSuffix()
		if err != nil {
			return err
		}
		if n >= s.NextID {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("node id %s suffix %d >= nextId %d", id, n, s.NextID))
		}
		if _, dup := seen[id]; dup {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("duplicate node id %s", id))
		}
		seen[id] = struct{}{}
		return nil
	}

	for _, meta := range s.MeasureMap {
		if err := checkID(meta.MeasureID); err != nil {
			return err
		}
	}
	for _, p := range s.Parts {
		if err := checkID(p.PartID); err != nil {
			return err
		}
		for _, st := range p.Staves {
			if err := checkID(st.StaffID); err != nil {
				return err
			}
			for _, m := range st.Measures {
				if _, ok := seen[m.MeasureID]; !ok {
					if err := checkID(m.MeasureID); err != nil {
						return err
					}
				}
				for _, v := range m.Voices {
					if err := checkID(NodeID(v.VoiceID)); err != nil {
						return err
					}
					for _, ev := range v.Events {
						if err := checkID(NodeID(ev.EventID)); err != nil {
							return err
						}
					}
				}
			}
		}
	}
	for _, sp := range s.Spans {
		if sp.SpanID == "" {
			return NewDomainError(ErrInvalidSpan, "span missing spanId")
		}
		if err := checkID(sp.SpanID); err != nil {
			return err
		}
	}
	for _, dn := range s.DirectorNotes {
		if dn.NoteID == "" {
			return NewDomainError(ErrInvalidScore, "director note missing noteId")
		}
		if dn.NoteID.Prefix() != PrefixDirectorNote {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("director note id %s must have prefix %q", dn.NoteID, PrefixDirectorNote))
		}
		if err := checkID(dn.NoteID); err != nil {
			return err
		}
	}
	return nil
}

// MultistaffCapacitySpec verifies every measure across every part and staff sums to EffectiveCapacity.
type MultistaffCapacitySpec struct{}

// IsSatisfiedBy validates every voice in every staff measure.
func (MultistaffCapacitySpec) IsSatisfiedBy(s *Score) error {
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for i, m := range st.Measures {
				if err := m.Validate(s.EffectiveCapacity(i)); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

// SpanIntegritySpec validates tie, slur, dynamic, and hairpin invariants and lyrics rules.
type SpanIntegritySpec struct{}

// IsSatisfiedBy verifies every Span against the exact rational event timeline.
func (SpanIntegritySpec) IsSatisfiedBy(s *Score) error {
	if len(s.Spans) == 0 {
		return nil
	}
	tl := buildEventTimelineIndex(s)
	tieOut := make(map[tieMIDIKey]bool)
	tieIn := make(map[tieMIDIKey]bool)
	tieInByEvent := make(map[NodeID]map[int]bool)
	seenDyn := make(map[dynKey]bool)
	hairpinsByStaff := make(map[NodeID][]hairpinInterval)

	// Pass 1: validate span references, pitch resolution, contiguity, and (eventID, midi) branching.
	for _, sp := range s.Spans {
		if err := sp.Validate(); err != nil {
			return err
		}
		startSlot, okStart := tl[sp.StartEventID]
		if !okStart {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("span %s startEventId %s not found", sp.SpanID, sp.StartEventID))
		}
		if startSlot.staffID != sp.StaffID {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("span %s startEventId %s does not belong to staff %s", sp.SpanID, sp.StartEventID, sp.StaffID))
		}
		switch sp.Kind {
		case SpanTie:
			endSlot, okEnd := tl[sp.EndEventID]
			if !okEnd || endSlot.staffID != sp.StaffID {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie %s endEventId %s invalid on staff %s", sp.SpanID, sp.EndEventID, sp.StaffID))
			}
			if startSlot.voiceSlot != sp.VoiceSlot || endSlot.voiceSlot != sp.VoiceSlot {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie %s voiceSlot mismatch", sp.SpanID))
			}
			midi, err := sp.ResolveTieMIDI(startSlot.event, endSlot.event)
			if err != nil {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie %s invalid: %v", sp.SpanID, err))
			}
			if !startSlot.endBeat.Equal(endSlot.onsetBeat) {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie %s endpoints not contiguous (%s != %s)", sp.SpanID, startSlot.endBeat, endSlot.onsetBeat))
			}
			outKey := tieMIDIKey{eventID: sp.StartEventID, midi: midi}
			inKey := tieMIDIKey{eventID: sp.EndEventID, midi: midi}
			if tieOut[outKey] || tieIn[inKey] {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie %s branches on already-tied (event, midi) (%s, %d)", sp.SpanID, sp.EndEventID, midi))
			}
			tieOut[outKey], tieIn[inKey] = true, true
			if tieInByEvent[sp.EndEventID] == nil {
				tieInByEvent[sp.EndEventID] = make(map[int]bool)
			}
			tieInByEvent[sp.EndEventID][midi] = true

		case SpanSlur:
			endSlot, okEnd := tl[sp.EndEventID]
			if !okEnd || endSlot.staffID != sp.StaffID {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("slur %s endEventId %s invalid on staff %s", sp.SpanID, sp.EndEventID, sp.StaffID))
			}
			if startSlot.voiceSlot != sp.VoiceSlot || endSlot.voiceSlot != sp.VoiceSlot {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("slur %s voiceSlot mismatch", sp.SpanID))
			}
			if !startSlot.event.IsPitched() || !endSlot.event.IsPitched() {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("slur %s endpoints must be pitched events", sp.SpanID))
			}
			if !slotBefore(startSlot, endSlot) {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("slur %s start must precede end", sp.SpanID))
			}

		case SpanDynamic:
			key := dynKey{staffID: sp.StaffID, eventID: sp.StartEventID}
			if seenDyn[key] {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("duplicate dynamic on staff %s event %s", sp.StaffID, sp.StartEventID))
			}
			seenDyn[key] = true

		case SpanHairpin:
			endSlot, okEnd := tl[sp.EndEventID]
			if !okEnd || endSlot.staffID != sp.StaffID {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("hairpin %s endEventId %s invalid on staff %s", sp.SpanID, sp.EndEventID, sp.StaffID))
			}
			if startSlot.onsetBeat.Cmp(endSlot.onsetBeat) >= 0 {
				return NewDomainError(ErrInvalidSpan, fmt.Sprintf("hairpin %s start must precede end", sp.SpanID))
			}
			cand := hairpinInterval{start: startSlot.onsetBeat, end: endSlot.endBeat}
			for _, prev := range hairpinsByStaff[sp.StaffID] {
				if cand.start.Cmp(prev.end) < 0 && prev.start.Cmp(cand.end) < 0 {
					return NewDomainError(ErrInvalidSpan, fmt.Sprintf("hairpin %s overlaps another hairpin on staff %s", sp.SpanID, sp.StaffID))
				}
			}
			hairpinsByStaff[sp.StaffID] = append(hairpinsByStaff[sp.StaffID], cand)

		case SpanDirection:
			// Multiple co-located directions are permitted on any live event on the target staff.
		}
	}

	// Pass 2: reject lyrics only on fully-tied continuation events (order-independent).
	for id, tiedMIDIs := range tieInByEvent {
		slot, ok := tl[id]
		if !ok {
			continue
		}
		if isFullyTied(slot.event, tiedMIDIs) && len(slot.event.Lyrics) > 0 {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("fully tied continuation event %s cannot carry lyrics", id))
		}
	}
	return nil
}

func slotBefore(a, b eventTimelineSlot) bool {
	if cmp := a.onsetBeat.Cmp(b.onsetBeat); cmp != 0 {
		return cmp < 0
	}
	if a.measureIdx != b.measureIdx {
		return a.measureIdx < b.measureIdx
	}
	return a.eventIdx < b.eventIdx
}

// TimbreSpec validates score-scoped custom timbre presets and cross-part references.
type TimbreSpec struct{}

// IsSatisfiedBy enforces custom preset validity, uniqueness, and no dangling part refs.
func (TimbreSpec) IsSatisfiedBy(s *Score) error {
	defined := make(map[string]struct{}, len(s.CustomTimbres))
	for _, preset := range s.CustomTimbres {
		if err := preset.Validate(); err != nil {
			return err
		}
		if _, dup := defined[preset.ID]; dup {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("duplicate custom timbre id %q", preset.ID))
		}
		defined[preset.ID] = struct{}{}
	}
	for _, p := range s.Parts {
		if p.Timbre == nil {
			continue
		}
		cid, isCustom := p.Timbre.PresetID.CustomID()
		if !isCustom {
			continue
		}
		if _, ok := defined[cid]; !ok {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s references missing custom timbre %q", p.PartID, cid))
		}
	}
	return nil
}

var scoreValidationSpec = CompositeSpec[*Score]{
	Specs: []Specification[*Score]{
		HeaderSpec{},
		TimbreSpec{},
		UniqueIDSpec{},
		MultistaffCapacitySpec{},
		SpanIntegritySpec{},
		DirectorNotesSpec{},
	},
}

// Validate enforces all canonical structural, ID, capacity, pitch, and span invariants on s.
func (s *Score) Validate() error {
	return scoreValidationSpec.IsSatisfiedBy(s)
}
