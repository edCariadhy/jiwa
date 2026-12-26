package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) locateAnyEvent(mID, vID, eID NodeID) (int, int, int, int, int, Measure, note.Voice, error) {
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
	return pIdx, sIdx, mIdx, vIdx, evIdx, m, v, nil
}

func (s *Score) applyToggleArticulation(c ToggleArticulationCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	updatedEv, err := origV.Events[evIdx].ToggleArticulation(c.Articulation)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	next, patch, affected, changed, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	return next, patch, affected, "", changed, err
}

func (s *Score) applySetFermata(c SetFermataCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locateAnyEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	updatedEv, changed, err := origV.Events[evIdx].WithFermata(c.Fermata)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	if !changed {
		return s, Patch{}, nil, "", false, nil
	}
	next, patch, affected, _, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	return next, patch, affected, "", true, err
}

func (s *Score) applyToggleOrnament(c ToggleOrnamentCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, sIdx, mIdx, vIdx, evIdx, origM, origV, err := s.locatePitchedEvent(c.MeasureID, c.VoiceID, c.EventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	updatedEv, err := origV.Events[evIdx].ToggleOrnament(c.Ornament)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	next, patch, affected, changed, err := replaceSingleEvent(s, pIdx, sIdx, mIdx, vIdx, origM, origV, evIdx, updatedEv)
	return next, patch, affected, "", changed, err
}
