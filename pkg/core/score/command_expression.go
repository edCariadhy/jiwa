package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/note"
)

// Expression command kinds registered in commandDecoders and Score.applyWithoutReconcile.
const (
	CmdToggleArticulation CommandKind = "ToggleArticulation"
	CmdSetFermata         CommandKind = "SetFermata"
	CmdToggleOrnament     CommandKind = "ToggleOrnament"
)

// ToggleArticulationCommand toggles an articulation kind on a pitched event
// (note or chord), maintaining canonical rank order and nil when empty.
type ToggleArticulationCommand struct {
	MeasureID    NodeID                `json:"measureId"`
	VoiceID      NodeID                `json:"voiceId"`
	EventID      NodeID                `json:"eventId"`
	Articulation note.ArticulationKind `json:"articulation"`
}

func (c ToggleArticulationCommand) CommandType() CommandKind { return CmdToggleArticulation }
func (c ToggleArticulationCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for ToggleArticulation")
	}
	if !c.Articulation.IsValid() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid articulation %q", c.Articulation))
	}
	return nil
}

// SetFermataCommand sets or clears (when Fermata is nil) a fermata on any note, chord, or rest event.
type SetFermataCommand struct {
	MeasureID NodeID            `json:"measureId"`
	VoiceID   NodeID            `json:"voiceId"`
	EventID   NodeID            `json:"eventId"`
	Fermata   *note.FermataKind `json:"fermata"`
}

func (c SetFermataCommand) CommandType() CommandKind { return CmdSetFermata }
func (c SetFermataCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for SetFermata")
	}
	if c.Fermata != nil && !c.Fermata.IsValid() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid fermata %q", *c.Fermata))
	}
	return nil
}

// ToggleOrnamentCommand toggles an ornament kind on a pitched event
// (note or chord), maintaining canonical rank order and nil when empty.
type ToggleOrnamentCommand struct {
	MeasureID NodeID            `json:"measureId"`
	VoiceID   NodeID            `json:"voiceId"`
	EventID   NodeID            `json:"eventId"`
	Ornament  note.OrnamentKind `json:"ornament"`
}

func (c ToggleOrnamentCommand) CommandType() CommandKind { return CmdToggleOrnament }
func (c ToggleOrnamentCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for ToggleOrnament")
	}
	if !c.Ornament.IsValid() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid ornament %q", c.Ornament))
	}
	return nil
}
