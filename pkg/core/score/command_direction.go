package score

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// Direction, dynamic-set, and director-note command kinds.
const (
	CmdSetDynamic         CommandKind = "SetDynamic"
	CmdUpsertDirection    CommandKind = "UpsertDirection"
	CmdUpsertDirectorNote CommandKind = "UpsertDirectorNote"
	CmdRemoveDirectorNote CommandKind = "RemoveDirectorNote"
)

// SetDynamicCommand inserts, replaces in-place, or clears (when Level == nil) a SpanDynamic.
type SetDynamicCommand struct {
	StaffID      NodeID        `json:"staffId"`
	StartEventID NodeID        `json:"startEventId"`
	Level        *DynamicLevel `json:"level"`
}

func (c SetDynamicCommand) CommandType() CommandKind { return CmdSetDynamic }
func (c SetDynamicCommand) Validate() error {
	if err := c.StaffID.Validate(); err != nil {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid staffId: %v", err))
	}
	if err := c.StartEventID.Validate(); err != nil {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid startEventId: %v", err))
	}
	if c.Level != nil && !c.Level.IsValid() {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid dynamic level %q", *c.Level))
	}
	return nil
}

// UpsertDirectionCommand inserts (when SpanID is empty) or updates a SpanDirection in-place.
type UpsertDirectionCommand struct {
	SpanID       NodeID             `json:"spanId,omitempty"`
	StaffID      NodeID             `json:"staffId"`
	StartEventID NodeID             `json:"startEventId"`
	Category     DirectionCategory  `json:"category"`
	Text         string             `json:"text"`
	Placement    DirectionPlacement `json:"placement,omitempty"`
}

func (c UpsertDirectionCommand) CommandType() CommandKind { return CmdUpsertDirection }
func (c UpsertDirectionCommand) Validate() error {
	if c.SpanID != "" {
		if err := c.SpanID.Validate(); err != nil || c.SpanID.Prefix() != PrefixDirection {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid direction spanId %q", c.SpanID))
		}
	}
	if err := c.StaffID.Validate(); err != nil {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid staffId: %v", err))
	}
	if err := c.StartEventID.Validate(); err != nil {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid startEventId: %v", err))
	}
	return validateDirectionSpan(Span{
		Kind:         SpanDirection,
		StaffID:      c.StaffID,
		StartEventID: c.StartEventID,
		Category:     c.Category,
		Text:         c.Text,
		Placement:    c.Placement,
	})
}

// UpsertDirectorNoteCommand inserts (when NoteID is empty) or replaces a DirectorNote in-place.
type UpsertDirectorNoteCommand struct {
	NoteID    NodeID `json:"noteId,omitempty"`
	MeasureID NodeID `json:"measureId"`
	PartID    NodeID `json:"partId,omitempty"`
	Text      string `json:"text"`
}

func (c UpsertDirectorNoteCommand) CommandType() CommandKind { return CmdUpsertDirectorNote }
func (c UpsertDirectorNoteCommand) Validate() error {
	if c.NoteID != "" {
		if err := c.NoteID.Validate(); err != nil || c.NoteID.Prefix() != PrefixDirectorNote {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid director noteId %q", c.NoteID))
		}
	}
	if err := c.MeasureID.Validate(); err != nil {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid measureId: %v", err))
	}
	if c.PartID != "" {
		if err := c.PartID.Validate(); err != nil {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid partId: %v", err))
		}
	}
	trimmed := strings.TrimSpace(c.Text)
	runeCount := utf8.RuneCountInString(trimmed)
	if runeCount < 1 || runeCount > MaxDirectorNoteTextRunes {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("director note text length %d must be in [1..%d] runes", runeCount, MaxDirectorNoteTextRunes))
	}
	return nil
}

// RemoveDirectorNoteCommand deletes a DirectorNote by NoteID.
type RemoveDirectorNoteCommand struct {
	NoteID NodeID `json:"noteId"`
}

func (c RemoveDirectorNoteCommand) CommandType() CommandKind { return CmdRemoveDirectorNote }
func (c RemoveDirectorNoteCommand) Validate() error {
	if err := c.NoteID.Validate(); err != nil || c.NoteID.Prefix() != PrefixDirectorNote {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid director noteId %q", c.NoteID))
	}
	return nil
}
