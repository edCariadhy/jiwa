package score

import "fmt"

// Validate enforces all canonical structural, ID, capacity, and pitch invariants on s.
func (s *Score) Validate() error {
	if err := s.validateHeader(); err != nil {
		return err
	}
	if err := s.validateUniqueIDs(); err != nil {
		return err
	}
	return s.validateMeasures()
}

func (s *Score) validateHeader() error {
	if s == nil {
		return NewDomainError(ErrInvalidScore, "score is nil")
	}
	if s.SchemaVersion != "1.0" {
		return NewDomainError(ErrSchemaVersion, fmt.Sprintf("unsupported schemaVersion %q; expected \"1.0\"", s.SchemaVersion))
	}
	if len(s.MeasureMap) < 1 {
		return NewDomainError(ErrInvalidScore, "score must contain at least 1 measure")
	}
	if len(s.Parts) != 1 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("expected 1 part in Epic 1, got %d", len(s.Parts)))
	}
	if err := s.Parts[0].Validate(); err != nil {
		return err
	}
	staff := s.Parts[0].Staves[0]
	if len(staff.Measures) != len(s.MeasureMap) {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap length (%d) != staff measures length (%d)", len(s.MeasureMap), len(staff.Measures)))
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
		if meta.MeasureID != staff.Measures[i].MeasureID {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measureMap[%d].measureId %s != staff measureId %s", i, meta.MeasureID, staff.Measures[i].MeasureID))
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
	return nil
}

func (s *Score) validateUniqueIDs() error {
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
	return nil
}

func (s *Score) validateMeasures() error {
	staff := s.Parts[0].Staves[0]
	for i, m := range staff.Measures {
		if err := m.Validate(s.EffectiveCapacity(i)); err != nil {
			return err
		}
	}
	return nil
}
