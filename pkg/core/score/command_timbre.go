package score

// Timbre mutation command kinds.
const (
	CmdSetPartTimbre      CommandKind = "SetPartTimbre"
	CmdSaveCustomTimbre   CommandKind = "SaveCustomTimbre"
	CmdDeleteCustomTimbre CommandKind = "DeleteCustomTimbre"
)

// SetPartTimbreCommand assigns or clears (via explicit null) a Part's timbre override.
type SetPartTimbreCommand struct {
	PartID NodeID      `json:"partId"`
	Timbre *PartTimbre `json:"timbre"` // explicit null clears override; do not tag omitempty
}

func (c SetPartTimbreCommand) CommandType() CommandKind { return CmdSetPartTimbre }
func (c SetPartTimbreCommand) Validate() error {
	if c.PartID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid partId")
	}
	return c.Timbre.Validate()
}

// SaveCustomTimbreCommand upserts a score-scoped custom timbre preset in place.
type SaveCustomTimbreCommand struct {
	Preset CustomTimbrePreset `json:"preset"`
}

func (c SaveCustomTimbreCommand) CommandType() CommandKind { return CmdSaveCustomTimbre }
func (c SaveCustomTimbreCommand) Validate() error {
	return c.Preset.Validate()
}

// DeleteCustomTimbreCommand removes a custom timbre preset and atomically detaches referencing parts.
type DeleteCustomTimbreCommand struct {
	ID string `json:"id"`
}

func (c DeleteCustomTimbreCommand) CommandType() CommandKind { return CmdDeleteCustomTimbre }
func (c DeleteCustomTimbreCommand) Validate() error {
	if !isValidCustomTimbreID(c.ID) {
		return NewDomainError(ErrInvalidTarget, "invalid custom timbre id")
	}
	return nil
}
