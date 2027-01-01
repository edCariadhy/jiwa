package score

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// MaxDirectorNoteTextRunes bounds trimmed UTF-8 text length on a DirectorNote.
const MaxDirectorNoteTextRunes = 280

// DirectorNote stores a non-printing rehearsal annotation anchored to a Measure and optional Part.
type DirectorNote struct {
	NoteID    NodeID `json:"noteId"`
	MeasureID NodeID `json:"measureId"`
	PartID    NodeID `json:"partId,omitempty"`
	Text      string `json:"text"`
}

// Clone returns a value copy of DirectorNote.
func (dn DirectorNote) Clone() DirectorNote {
	return dn
}

// Equal reports value equality across all DirectorNote fields.
func (dn DirectorNote) Equal(other DirectorNote) bool {
	return dn.NoteID == other.NoteID &&
		dn.MeasureID == other.MeasureID &&
		dn.PartID == other.PartID &&
		dn.Text == other.Text
}

// Normalize returns a copy of dn with surrounding whitespace trimmed from Text.
func (dn DirectorNote) Normalize() DirectorNote {
	cp := dn
	cp.Text = strings.TrimSpace(cp.Text)
	return cp
}

// Validate checks structural fields and rune bounds of DirectorNote.
func (dn DirectorNote) Validate() error {
	if dn.NoteID != "" {
		if err := dn.NoteID.Validate(); err != nil {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid director note id: %v", err))
		}
		if dn.NoteID.Prefix() != PrefixDirectorNote {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("director note id %s must have prefix %q", dn.NoteID, PrefixDirectorNote))
		}
	}
	if err := dn.MeasureID.Validate(); err != nil {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid measureId on director note: %v", err))
	}
	if dn.PartID != "" {
		if err := dn.PartID.Validate(); err != nil {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid partId on director note: %v", err))
		}
	}
	trimmed := strings.TrimSpace(dn.Text)
	runeCount := utf8.RuneCountInString(trimmed)
	if runeCount < 1 || runeCount > MaxDirectorNoteTextRunes {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("director note text length %d must be in [1..%d] runes", runeCount, MaxDirectorNoteTextRunes))
	}
	return nil
}

func cloneDirectorNotes(src []DirectorNote) []DirectorNote {
	if len(src) == 0 {
		return nil
	}
	out := make([]DirectorNote, len(src))
	copy(out, src)
	return out
}

func directorNotesEqual(a, b []DirectorNote) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !a[i].Equal(b[i]) {
			return false
		}
	}
	return true
}

func liveMeasureAndPartSets(s *Score) (map[NodeID]bool, map[NodeID]bool) {
	measures := make(map[NodeID]bool, len(s.MeasureMap))
	for _, meta := range s.MeasureMap {
		measures[meta.MeasureID] = true
	}
	parts := make(map[NodeID]bool, len(s.Parts))
	for _, p := range s.Parts {
		parts[p.PartID] = true
	}
	return measures, parts
}

func (s *Score) reconcileDirectorNotes() {
	if s == nil {
		return
	}
	if len(s.DirectorNotes) == 0 {
		s.DirectorNotes = nil
		return
	}
	liveMeasures, liveParts := liveMeasureAndPartSets(s)
	kept := make([]DirectorNote, 0, len(s.DirectorNotes))
	for _, dn := range s.DirectorNotes {
		if !liveMeasures[dn.MeasureID] {
			continue
		}
		if dn.PartID != "" && !liveParts[dn.PartID] {
			continue
		}
		kept = append(kept, dn)
	}
	s.DirectorNotes = cloneDirectorNotes(kept)
}

// DirectorNotesSpec validates DirectorNote payloads and live Measure/Part references.
type DirectorNotesSpec struct{}

// IsSatisfiedBy verifies every DirectorNote references live score nodes and obeys text bounds.
func (DirectorNotesSpec) IsSatisfiedBy(s *Score) error {
	if len(s.DirectorNotes) == 0 {
		return nil
	}
	liveMeasures, liveParts := liveMeasureAndPartSets(s)
	for _, dn := range s.DirectorNotes {
		if err := dn.Validate(); err != nil {
			return err
		}
		if !liveMeasures[dn.MeasureID] {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("director note %s references missing measure %s", dn.NoteID, dn.MeasureID))
		}
		if dn.PartID != "" && !liveParts[dn.PartID] {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("director note %s references missing part %s", dn.NoteID, dn.PartID))
		}
	}
	return nil
}
