package score

import (
	"fmt"
	"strings"
)

func resolveStaffEventMeasure(s *Score, staffID, eventID NodeID) (NodeID, error) {
	pIdx, sIdx, mIdx, _, _, ok := s.FindEventLocation(eventID)
	if !ok {
		return "", NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s not found", eventID))
	}
	if s.Parts[pIdx].Staves[sIdx].StaffID != staffID {
		return "", NewDomainError(ErrInvalidTarget, fmt.Sprintf("event %s does not belong to staff %s", eventID, staffID))
	}
	return s.MeasureMap[mIdx].MeasureID, nil
}

func findDynamicSpanIndex(spans []Span, staffID, eventID NodeID) int {
	for i, sp := range spans {
		if sp.Kind == SpanDynamic && sp.StaffID == staffID && sp.StartEventID == eventID {
			return i
		}
	}
	return -1
}

func findSpanIndexByID(spans []Span, id NodeID) int {
	for i, sp := range spans {
		if sp.SpanID == id {
			return i
		}
	}
	return -1
}

func findDirectorNoteIndex(notes []DirectorNote, id NodeID) int {
	for i, dn := range notes {
		if dn.NoteID == id {
			return i
		}
	}
	return -1
}

func buildSpanPatch(before, next *Score) Patch {
	return Patch{
		BeforeNextID: before.NextID,
		AfterNextID:  next.NextID,
		SpansChanged: true,
		BeforeSpans:  cloneSpans(before.Spans),
		AfterSpans:   cloneSpans(next.Spans),
	}
}

func buildDirectorNotesPatch(before, next *Score) Patch {
	return Patch{
		BeforeNextID:         before.NextID,
		AfterNextID:          next.NextID,
		DirectorNotesChanged: true,
		BeforeDirectorNotes:  cloneDirectorNotes(before.DirectorNotes),
		AfterDirectorNotes:   cloneDirectorNotes(next.DirectorNotes),
	}
}

func (s *Score) applySetDynamic(c SetDynamicCommand) (*Score, Patch, []string, string, bool, error) {
	mID, err := resolveStaffEventMeasure(s, c.StaffID, c.StartEventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	idx := findDynamicSpanIndex(s.Spans, c.StaffID, c.StartEventID)
	if c.Level == nil {
		if idx < 0 {
			return s, Patch{}, []string{}, "", false, nil
		}
		next := cloneScoreShallow(s)
		next.Spans = append(next.Spans[:idx], next.Spans[idx+1:]...)
		return next, buildSpanPatch(s, next), []string{string(mID)}, "", true, nil
	}
	if idx >= 0 {
		if s.Spans[idx].Level == *c.Level {
			return s, Patch{}, []string{}, "", false, nil
		}
		next := cloneScoreShallow(s)
		next.Spans[idx].Level = *c.Level
		return next, buildSpanPatch(s, next), []string{string(mID)}, "", true, nil
	}
	next := cloneScoreShallow(s)
	sp := Span{
		SpanID:       next.MintID(PrefixDynamic),
		Kind:         SpanDynamic,
		StaffID:      c.StaffID,
		StartEventID: c.StartEventID,
		Level:        *c.Level,
	}
	next.Spans = append(next.Spans, sp)
	return next, buildSpanPatch(s, next), []string{string(mID)}, string(sp.SpanID), true, nil
}

func (s *Score) applyUpsertDirection(c UpsertDirectionCommand) (*Score, Patch, []string, string, bool, error) {
	targetMID, err := resolveStaffEventMeasure(s, c.StaffID, c.StartEventID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	cand := Span{
		SpanID:       c.SpanID,
		Kind:         SpanDirection,
		StaffID:      c.StaffID,
		StartEventID: c.StartEventID,
		Category:     c.Category,
		Text:         c.Text,
		Placement:    c.Placement,
	}.Normalize()
	if c.SpanID == "" {
		next := cloneScoreShallow(s)
		cand.SpanID = next.MintID(PrefixDirection)
		next.Spans = append(next.Spans, cand)
		return next, buildSpanPatch(s, next), []string{string(targetMID)}, string(cand.SpanID), true, nil
	}
	idx := findSpanIndexByID(s.Spans, c.SpanID)
	if idx < 0 || s.Spans[idx].Kind != SpanDirection {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("direction span %s not found", c.SpanID))
	}
	existing := s.Spans[idx]
	if existing.Equal(cand) {
		return s, Patch{}, []string{}, "", false, nil
	}
	affected := []string{string(targetMID)}
	if _, _, prevMIdx, _, _, ok := s.FindEventLocation(existing.StartEventID); ok {
		prevMID := string(s.MeasureMap[prevMIdx].MeasureID)
		if prevMID != string(targetMID) {
			affected = []string{prevMID, string(targetMID)}
		}
	}
	next := cloneScoreShallow(s)
	next.Spans[idx] = cand
	return next, buildSpanPatch(s, next), affected, "", true, nil
}

func (s *Score) applyUpsertDirectorNote(c UpsertDirectorNoteCommand) (*Score, Patch, []string, string, bool, error) {
	if _, ok := s.FindMeasureIndex(c.MeasureID); !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}
	if c.PartID != "" && findPartIndex(s.Parts, c.PartID) < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("part %s not found", c.PartID))
	}
	normText := strings.TrimSpace(c.Text)
	if c.NoteID == "" {
		next := cloneScoreShallow(s)
		dn := DirectorNote{
			NoteID:    next.MintID(PrefixDirectorNote),
			MeasureID: c.MeasureID,
			PartID:    c.PartID,
			Text:      normText,
		}
		next.DirectorNotes = append(next.DirectorNotes, dn)
		return next, buildDirectorNotesPatch(s, next), []string{string(c.MeasureID)}, string(dn.NoteID), true, nil
	}
	idx := findDirectorNoteIndex(s.DirectorNotes, c.NoteID)
	if idx < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("director note %s not found", c.NoteID))
	}
	cand := DirectorNote{
		NoteID:    c.NoteID,
		MeasureID: c.MeasureID,
		PartID:    c.PartID,
		Text:      normText,
	}
	if s.DirectorNotes[idx].Equal(cand) {
		return s, Patch{}, []string{}, "", false, nil
	}
	next := cloneScoreShallow(s)
	next.DirectorNotes[idx] = cand
	return next, buildDirectorNotesPatch(s, next), []string{string(c.MeasureID)}, "", true, nil
}

func (s *Score) applyRemoveDirectorNote(c RemoveDirectorNoteCommand) (*Score, Patch, []string, string, bool, error) {
	idx := findDirectorNoteIndex(s.DirectorNotes, c.NoteID)
	if idx < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("director note %s not found", c.NoteID))
	}
	affected := []string{string(s.DirectorNotes[idx].MeasureID)}
	next := cloneScoreShallow(s)
	remaining := append(next.DirectorNotes[:idx], next.DirectorNotes[idx+1:]...)
	next.DirectorNotes = cloneDirectorNotes(remaining)
	return next, buildDirectorNotesPatch(s, next), affected, "", true, nil
}
