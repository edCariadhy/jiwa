package score

import "fmt"

func (s *Score) findCustomTimbreIndex(id string) int {
	for i := range s.CustomTimbres {
		if s.CustomTimbres[i].ID == id {
			return i
		}
	}
	return -1
}

func (s *Score) validateCustomTimbreRef(pt *PartTimbre) error {
	if pt == nil {
		return nil
	}
	cid, isCustom := pt.PresetID.CustomID()
	if !isCustom {
		return nil
	}
	if s.findCustomTimbreIndex(cid) < 0 {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("custom timbre %q not found", cid))
	}
	return nil
}

func (s *Score) applySetPartTimbre(c SetPartTimbreCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, err := s.findPartIndex(c.PartID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	norm := c.Timbre.Normalize()
	if err := s.validateCustomTimbreRef(norm); err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if s.Parts[pIdx].Timbre.Equal(norm) {
		return s, Patch{}, []string{}, "", false, nil
	}
	next := cloneScoreShallow(s)
	next.Parts[pIdx].Timbre = norm
	return next, buildStructuralPatch(s, next), []string{}, "", true, nil
}

func (s *Score) applySaveCustomTimbre(c SaveCustomTimbreCommand) (*Score, Patch, []string, string, bool, error) {
	norm := c.Preset.Normalize()
	idx := s.findCustomTimbreIndex(norm.ID)
	if idx >= 0 && s.CustomTimbres[idx].Equal(norm) {
		return s, Patch{}, []string{}, "", false, nil
	}
	next := cloneScoreShallow(s)
	if idx >= 0 {
		next.CustomTimbres[idx] = norm
	} else {
		next.CustomTimbres = append(next.CustomTimbres, norm)
	}
	return next, buildStructuralPatch(s, next), []string{}, "", true, nil
}

func (s *Score) applyDeleteCustomTimbre(c DeleteCustomTimbreCommand) (*Score, Patch, []string, string, bool, error) {
	idx := s.findCustomTimbreIndex(c.ID)
	if idx < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("custom timbre %q not found", c.ID))
	}
	deleted := s.CustomTimbres[idx]
	next := cloneScoreShallow(s)
	remaining := append(next.CustomTimbres[:idx], next.CustomTimbres[idx+1:]...)
	next.CustomTimbres = cloneCustomTimbres(remaining)
	for i := range next.Parts {
		pt := next.Parts[i].Timbre
		if pt == nil {
			continue
		}
		cid, isCustom := pt.PresetID.CustomID()
		if !isCustom || cid != deleted.ID {
			continue
		}
		next.Parts[i].Timbre = &PartTimbre{
			PresetID: deleted.BasePresetID,
			Shape:    deleted.Shape.Merge(pt.Shape).Normalize(),
		}
	}
	return next, buildStructuralPatch(s, next), []string{}, "", true, nil
}
