package core

import "fmt"

// PutEventCommand inserts a note or rest at Offset, displacing overlapping notes.
type PutEventCommand struct {
	MeasureID  NodeID
	VoiceID    NodeID
	Offset     Fraction
	Kind       EventKind
	Duration   Fraction
	Pitch      *Pitch
	PitchInput *PitchInput
}

func (c PutEventCommand) CommandType() CommandKind { return CmdPutEvent }
func (c PutEventCommand) Validate() error {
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
	return validateEventPayload(c.Kind, c.Pitch, c.PitchInput)
}

// DeleteEventCommand removes a note and refills rests (no-op on rest).
type DeleteEventCommand struct {
	MeasureID NodeID
	VoiceID   NodeID
	EventID   NodeID
}

func (c DeleteEventCommand) CommandType() CommandKind { return CmdDeleteEvent }
func (c DeleteEventCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for DeleteEvent")
	}
	return nil
}

// SetEventPitchCommand replaces a note's sounding pitch.
type SetEventPitchCommand struct {
	MeasureID NodeID
	VoiceID   NodeID
	EventID   NodeID
	Pitch     Pitch
}

func (c SetEventPitchCommand) CommandType() CommandKind { return CmdSetEventPitch }
func (c SetEventPitchCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for SetEventPitch")
	}
	return c.Pitch.Validate()
}

// TransposeEventCommand shifts a note by octaves and/or diatonic steps.
type TransposeEventCommand struct {
	MeasureID     NodeID
	VoiceID       NodeID
	EventID       NodeID
	DiatonicSteps int
	Octaves       int
}

func (c TransposeEventCommand) CommandType() CommandKind { return CmdTransposeEvent }
func (c TransposeEventCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for TransposeEvent")
	}
	if c.DiatonicSteps == 0 && c.Octaves == 0 {
		return NewDomainError(ErrInvalidTarget, "TransposeEvent requires non-zero diatonicSteps or octaves")
	}
	return nil
}

// SetEventAccidentalCommand sets Alter in {-1, 0, 1} on an existing note.
type SetEventAccidentalCommand struct {
	MeasureID NodeID
	VoiceID   NodeID
	EventID   NodeID
	Alter     int
}

func (c SetEventAccidentalCommand) CommandType() CommandKind { return CmdSetEventAccidental }
func (c SetEventAccidentalCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for SetEventAccidental")
	}
	if c.Alter < -1 || c.Alter > 1 {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("accidental alter %d must be in {-1, 0, 1}", c.Alter))
	}
	return nil
}

// SetEventDurationCommand resizes an existing event in place.
type SetEventDurationCommand struct {
	MeasureID NodeID
	VoiceID   NodeID
	EventID   NodeID
	Duration  Fraction
}

func (c SetEventDurationCommand) CommandType() CommandKind { return CmdSetEventDuration }
func (c SetEventDurationCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for SetEventDuration")
	}
	if err := c.Duration.Validate(); err != nil || !c.Duration.IsPositive() {
		return NewDomainError(ErrInvalidDuration, "duration must be positive canonical fraction")
	}
	return nil
}

// AppendMeasureCommand inserts an empty measure after AfterMeasureID (or at end).
type AppendMeasureCommand struct {
	AfterMeasureID NodeID
}

func (c AppendMeasureCommand) CommandType() CommandKind { return CmdAppendMeasure }
func (c AppendMeasureCommand) Validate() error {
	if c.AfterMeasureID != "" && c.AfterMeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid afterMeasureId")
	}
	return nil
}

// AppendMeasureAndPutEventCommand appends a bar and writes its first event atomically.
type AppendMeasureAndPutEventCommand struct {
	Kind       EventKind
	Duration   Fraction
	Pitch      *Pitch
	PitchInput *PitchInput
}

func (c AppendMeasureAndPutEventCommand) CommandType() CommandKind { return CmdAppendMeasureAndPut }
func (c AppendMeasureAndPutEventCommand) Validate() error {
	if err := c.Duration.Validate(); err != nil || !c.Duration.IsPositive() {
		return NewDomainError(ErrInvalidDuration, "duration must be positive canonical fraction")
	}
	return validateEventPayload(c.Kind, c.Pitch, c.PitchInput)
}

// DeleteMeasureCommand removes a measure (rejects if sole remaining measure).
type DeleteMeasureCommand struct {
	MeasureID NodeID
}

func (c DeleteMeasureCommand) CommandType() CommandKind { return CmdDeleteMeasure }
func (c DeleteMeasureCommand) Validate() error {
	if c.MeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId for DeleteMeasure")
	}
	return nil
}

// SetTimeSignatureCommand updates the score-wide time signature on Measure 0.
type SetTimeSignatureCommand struct {
	Beats    int
	BeatType int
}

func (c SetTimeSignatureCommand) CommandType() CommandKind { return CmdSetTimeSignature }
func (c SetTimeSignatureCommand) Validate() error {
	return TimeSignature{Beats: c.Beats, BeatType: c.BeatType}.Validate()
}

// SetPickupDurationCommand sets or clears Bar 0's anacrusis capacity override.
type SetPickupDurationCommand struct {
	CapacityOverride *Fraction
}

func (c SetPickupDurationCommand) CommandType() CommandKind { return CmdSetPickupDuration }
func (c SetPickupDurationCommand) Validate() error {
	if c.CapacityOverride != nil {
		if err := c.CapacityOverride.Validate(); err != nil || !c.CapacityOverride.IsPositive() {
			return NewDomainError(ErrInvalidPickup, "pickup duration must be positive canonical fraction")
		}
	}
	return nil
}

// SetKeySignatureCommand updates the score-wide key signature on Measure 0.
type SetKeySignatureCommand struct {
	Fifths int
	Mode   string
}

func (c SetKeySignatureCommand) CommandType() CommandKind { return CmdSetKeySignature }
func (c SetKeySignatureCommand) Validate() error {
	return KeySignature{Fifths: c.Fifths, Mode: c.Mode}.Validate()
}

// SetTempoCommand updates the score-wide tempo BPM on Measure 0.
type SetTempoCommand struct {
	BPM int
}

func (c SetTempoCommand) CommandType() CommandKind { return CmdSetTempo }
func (c SetTempoCommand) Validate() error {
	return Tempo{BeatUnit: Fraction{Num: 1, Den: 4}, BPM: c.BPM}.Validate()
}

// SetMetadataCommand updates title and/or composer metadata.
type SetMetadataCommand struct {
	Title    *string
	Composer *string
}

func (c SetMetadataCommand) CommandType() CommandKind { return CmdSetMetadata }
func (c SetMetadataCommand) Validate() error            { return nil }

func validateEventPayload(kind EventKind, pitch *Pitch, pitchInput *PitchInput) error {
	switch kind {
	case KindNote:
		if pitch != nil {
			return pitch.Validate()
		}
		if pitchInput != nil {
			return pitchInput.Validate()
		}
		return NewDomainError(ErrInvalidScore, "note event requires pitch or pitchInput")
	case KindRest:
		if pitch != nil || pitchInput != nil {
			return NewDomainError(ErrInvalidScore, "rest event cannot specify pitch")
		}
		return nil
	default:
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid event kind %q", kind))
	}
}
