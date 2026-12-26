package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// Grace and tuplet command kinds registered in commandDecoders and applyWithoutReconcile.
const (
	CmdInsertGraceNote  CommandKind = "InsertGraceNote"
	CmdToggleGraceSlash CommandKind = "ToggleGraceSlash"
	CmdApplyTuplet      CommandKind = "ApplyTuplet"
	CmdRemoveTuplet     CommandKind = "RemoveTuplet"
)

// InsertGraceNoteCommand inserts a zero-metric grace note before TargetEventID
// or as a trailing end-of-measure Nachschlag when TargetEventID is empty.
type InsertGraceNoteCommand struct {
	PartID          NodeID            `json:"partId,omitempty"`
	StaffID         NodeID            `json:"staffId,omitempty"`
	MeasureID       NodeID            `json:"measureId"`
	VoiceID         NodeID            `json:"voiceId"`
	TargetEventID   NodeID            `json:"targetEventId,omitempty"`
	Kind            note.GraceKind    `json:"kind"`
	DisplayDuration *measure.Fraction `json:"displayDuration,omitempty"`
	Pitch           *note.Pitch       `json:"pitch,omitempty"`
	PitchInput      *note.PitchInput  `json:"pitchInput,omitempty"`
}

func (c InsertGraceNoteCommand) CommandType() CommandKind { return CmdInsertGraceNote }
func (c InsertGraceNoteCommand) Validate() error {
	if c.PartID != "" && c.PartID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid partId")
	}
	if c.StaffID != "" && c.StaffID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid staffId")
	}
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId or voiceId for InsertGraceNote")
	}
	if c.TargetEventID != "" && c.TargetEventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid targetEventId for InsertGraceNote")
	}
	if !c.Kind.IsValid() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid grace kind %q", c.Kind))
	}
	if c.DisplayDuration != nil && !note.IsValidGraceDisplayDuration(*c.DisplayDuration) {
		return NewDomainError(ErrInvalidDuration, fmt.Sprintf("invalid grace displayDuration %s", *c.DisplayDuration))
	}
	return validateEventPayload(note.KindNote, c.Pitch, c.PitchInput)
}

// ToggleGraceSlashCommand flips a grace event between acciaccatura and appoggiatura.
type ToggleGraceSlashCommand struct {
	MeasureID NodeID `json:"measureId"`
	VoiceID   NodeID `json:"voiceId"`
	EventID   NodeID `json:"eventId"`
}

func (c ToggleGraceSlashCommand) CommandType() CommandKind { return CmdToggleGraceSlash }
func (c ToggleGraceSlashCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for ToggleGraceSlash")
	}
	return nil
}

// ApplyTupletCommand subdivides a single event or groups ActualNotes contiguous events into a tuplet.
type ApplyTupletCommand struct {
	MeasureID   NodeID                `json:"measureId"`
	VoiceID     NodeID                `json:"voiceId"`
	EventID     NodeID                `json:"eventId,omitempty"`
	EventIDs    []NodeID              `json:"eventIds,omitempty"`
	ActualNotes int                   `json:"actualNotes"`
	NormalNotes int                   `json:"normalNotes"`
	Bracket     *bool                 `json:"bracket,omitempty"`
	ShowNumber  note.TupletShowNumber `json:"showNumber,omitempty"`
}

func (c ApplyTupletCommand) targetIDs() ([]NodeID, error) {
	if c.EventID != "" && len(c.EventIDs) > 0 {
		return nil, NewDomainError(ErrInvalidTarget, "ApplyTuplet accepts either eventId or eventIds, not both")
	}
	if c.EventID != "" {
		return []NodeID{c.EventID}, nil
	}
	if len(c.EventIDs) == 0 {
		return nil, NewDomainError(ErrInvalidTarget, "ApplyTuplet requires eventId or eventIds")
	}
	return c.EventIDs, nil
}

func (c ApplyTupletCommand) CommandType() CommandKind { return CmdApplyTuplet }
func (c ApplyTupletCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId or voiceId for ApplyTuplet")
	}
	if c.ActualNotes < 2 {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("tuplet actualNotes %d must be >= 2", c.ActualNotes))
	}
	if c.NormalNotes < 1 {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("tuplet normalNotes %d must be >= 1", c.NormalNotes))
	}
	if !c.ShowNumber.IsValid() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid tuplet showNumber %q", c.ShowNumber))
	}
	ids, err := c.targetIDs()
	if err != nil {
		return err
	}
	if len(ids) != 1 && len(ids) != c.ActualNotes {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("ApplyTuplet expects 1 or %d target events, got %d", c.ActualNotes, len(ids)))
	}
	for _, id := range ids {
		if id.Validate() != nil {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid eventId %q in ApplyTuplet", id))
		}
	}
	return nil
}

// RemoveTupletCommand dissolves a tuplet GroupID back to standard metric notation.
type RemoveTupletCommand struct {
	MeasureID NodeID `json:"measureId"`
	VoiceID   NodeID `json:"voiceId"`
	GroupID   string `json:"groupId"`
}

func (c RemoveTupletCommand) CommandType() CommandKind { return CmdRemoveTuplet }
func (c RemoveTupletCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId or voiceId for RemoveTuplet")
	}
	if c.GroupID == "" {
		return NewDomainError(ErrInvalidTarget, "RemoveTuplet requires non-empty groupId")
	}
	return nil
}
