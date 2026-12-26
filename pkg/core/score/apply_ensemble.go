package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/note"
)

func (s *Score) findPartIndex(partID NodeID) (int, error) {
	for i, p := range s.Parts {
		if p.PartID == partID {
			return i, nil
		}
	}
	return -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("part %s not found", partID))
}

func (s *Score) applySetPartInstrument(c SetPartInstrumentCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, err := s.findPartIndex(c.PartID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	orig := s.Parts[pIdx]
	name := orig.Name
	if c.Name != nil {
		name = *c.Name
	}
	shortName := orig.ShortName
	if c.ShortName != nil {
		shortName = *c.ShortName
	}
	needsSecondStaff := c.Role == RolePiano && len(orig.Staves) == 1
	if orig.Role == c.Role && orig.Name == name && orig.ShortName == shortName && !needsSecondStaff {
		return s, Patch{}, []string{}, "", false, nil
	}

	next := cloneScoreShallow(s)
	p := &next.Parts[pIdx]
	p.Role = c.Role
	p.Name = name
	p.ShortName = shortName
	if needsSecondStaff {
		p.Staves = append(p.Staves, buildEmptyStaff(next, string(ClefBass)))
	}
	return next, buildStructuralPatch(s, next), allMeasureIDs(next), "", true, nil
}

func (s *Score) applySetPartTransposition(c SetPartTranspositionCommand) (*Score, Patch, []string, string, bool, error) {
	pIdx, err := s.findPartIndex(c.PartID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	norm := c.Transpose.Normalize()
	if s.Parts[pIdx].Transpose.Equal(norm) {
		return s, Patch{}, []string{}, "", false, nil
	}

	next := cloneScoreShallow(s)
	next.Parts[pIdx].Transpose = norm
	return next, buildStructuralPatch(s, next), allMeasureIDs(next), "", true, nil
}

func buildEmptyStaff(next *Score, clef string) Staff {
	st := Staff{
		StaffID:  next.MintID(PrefixStaff),
		Clef:     clef,
		Measures: make([]Measure, len(next.MeasureMap)),
	}
	for i := range next.MeasureMap {
		vID := next.MintID(PrefixVoice)
		rests := buildEmptyRests(next, next.ActiveTimeSignature(i), next.MetricOrigin(i), next.EffectiveCapacity(i))
		st.Measures[i] = Measure{
			MeasureID: next.MeasureMap[i].MeasureID,
			Voices:    []note.Voice{{VoiceID: string(vID), Events: rests}},
		}
	}
	return st
}
