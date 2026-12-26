package score

import "fmt"

const (
	CmdSetPartInstrument    CommandKind = "SetPartInstrument"
	CmdSetPartTransposition CommandKind = "SetPartTransposition"
)

// SetPartInstrumentCommand updates a part's Role and optional display names.
// Promoting a 1-staff part to RolePiano synthesizes a rest-filled bass 2nd staff;
// switching a 2-staff part to a non-piano role retains both staves non-destructively.
type SetPartInstrumentCommand struct {
	PartID    NodeID   `json:"partId"`
	Role      PartRole `json:"role"`
	Name      *string  `json:"name,omitempty"`
	ShortName *string  `json:"shortName,omitempty"`
}

func (c SetPartInstrumentCommand) CommandType() CommandKind { return CmdSetPartInstrument }
func (c SetPartInstrumentCommand) Validate() error {
	if c.PartID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid partId")
	}
	if !c.Role.IsValid() {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid part role %q", c.Role))
	}
	return nil
}

// SetPartTranspositionCommand sets or clears a part's written-to-sounding transposition.
// Zero transpositions normalize to nil (Concert C) without mutating written event pitches.
type SetPartTranspositionCommand struct {
	PartID    NodeID             `json:"partId"`
	Transpose *PartTransposition `json:"transpose"`
}

func (c SetPartTranspositionCommand) CommandType() CommandKind { return CmdSetPartTransposition }
func (c SetPartTranspositionCommand) Validate() error {
	if c.PartID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid partId")
	}
	return c.Transpose.Normalize().Validate()
}
