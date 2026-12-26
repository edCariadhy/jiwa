package score

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// Chord command kinds registered in commandDecoders and Score.applyWithoutReconcile.
const (
	CmdAddChordTone    CommandKind = "AddChordTone"
	CmdRemoveChordTone CommandKind = "RemoveChordTone"
	CmdSetChordPitches CommandKind = "SetChordPitches"
	CmdPutChord        CommandKind = "PutChord"
)

// AddChordToneCommand adds a sounding pitch to an existing KindNote or KindChord event,
// preserving EventID, Duration, and Lyrics and materializing legacy nil-TiePitch ties on upgrade.
type AddChordToneCommand struct {
	MeasureID NodeID     `json:"measureId"`
	VoiceID   NodeID     `json:"voiceId"`
	EventID   NodeID     `json:"eventId"`
	Pitch     note.Pitch `json:"pitch"`
}

func (c AddChordToneCommand) CommandType() CommandKind { return CmdAddChordTone }
func (c AddChordToneCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for AddChordTone")
	}
	return wrapDomainError(c.Pitch.Validate())
}

// RemoveChordToneCommand removes an exact pitch from a KindChord event,
// downgrading a 2-note chord back to KindNote while preserving EventID, Duration, and Lyrics.
type RemoveChordToneCommand struct {
	MeasureID NodeID     `json:"measureId"`
	VoiceID   NodeID     `json:"voiceId"`
	EventID   NodeID     `json:"eventId"`
	Pitch     note.Pitch `json:"pitch"`
}

func (c RemoveChordToneCommand) CommandType() CommandKind { return CmdRemoveChordTone }
func (c RemoveChordToneCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for RemoveChordTone")
	}
	return wrapDomainError(c.Pitch.Validate())
}

// SetChordPitchesCommand replaces a pitched event's pitches with normalized ascending MIDI pitches.
type SetChordPitchesCommand struct {
	MeasureID NodeID       `json:"measureId"`
	VoiceID   NodeID       `json:"voiceId"`
	EventID   NodeID       `json:"eventId"`
	Pitches   []note.Pitch `json:"pitches"`
}

func (c SetChordPitchesCommand) CommandType() CommandKind { return CmdSetChordPitches }
func (c SetChordPitchesCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for SetChordPitches")
	}
	if _, err := note.NormalizeChordPitches(c.Pitches); err != nil {
		return ToDomainError(err)
	}
	return nil
}

// PutChordCommand inserts a KindChord (>= 2 pitches) at Offset, optionally auto-tying across barlines.
type PutChordCommand struct {
	PartID    NodeID           `json:"partId,omitempty"`
	StaffID   NodeID           `json:"staffId,omitempty"`
	MeasureID NodeID           `json:"measureId"`
	VoiceID   NodeID           `json:"voiceId"`
	Offset    measure.Fraction `json:"offset"`
	Duration  measure.Fraction `json:"duration"`
	Pitches   []note.Pitch     `json:"pitches"`
	AutoTie   bool             `json:"autoTie,omitempty"`
}

func (c PutChordCommand) CommandType() CommandKind { return CmdPutChord }
func (c PutChordCommand) Validate() error {
	if c.PartID != "" && c.PartID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid partId")
	}
	if c.StaffID != "" && c.StaffID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid staffId")
	}
	if err := c.MeasureID.Validate(); err != nil {
		return NewDomainError(ErrInvalidTarget, err.Error())
	}
	if err := c.VoiceID.Validate(); err != nil {
		return NewDomainError(ErrInvalidTarget, err.Error())
	}
	if err := c.Offset.Validate(); err != nil || c.Offset.Num < 0 {
		return NewDomainError(ErrInvalidDuration, "offset must be non-negative canonical fraction")
	}
	if err := c.Duration.Validate(); err != nil || !c.Duration.IsPositive() {
		return NewDomainError(ErrInvalidDuration, "duration must be positive canonical fraction")
	}
	if len(c.Pitches) < 2 {
		return NewDomainError(ErrInvalidScore, "PutChord requires at least 2 pitches")
	}
	if _, err := note.NormalizeChordPitches(c.Pitches); err != nil {
		return ToDomainError(err)
	}
	return nil
}
