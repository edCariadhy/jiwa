package score

import (
	"bytes"
	"encoding/json"
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// CommandKind identifies each of the 14 frozen score mutation commands.
type CommandKind string

const (
	CmdPutEvent            CommandKind = "PutEvent"
	CmdDeleteEvent         CommandKind = "DeleteEvent"
	CmdSetEventPitch       CommandKind = "SetEventPitch"
	CmdTransposeEvent      CommandKind = "TransposeEvent"
	CmdSetEventAccidental  CommandKind = "SetEventAccidental"
	CmdSetEventDuration    CommandKind = "SetEventDuration"
	CmdAppendMeasure       CommandKind = "AppendMeasure"
	CmdAppendMeasureAndPut CommandKind = "AppendMeasureAndPutEvent"
	CmdDeleteMeasure       CommandKind = "DeleteMeasure"
	CmdSetTimeSignature    CommandKind = "SetTimeSignature"
	CmdSetPickupDuration   CommandKind = "SetPickupDuration"
	CmdSetKeySignature     CommandKind = "SetKeySignature"
	CmdSetTempo            CommandKind = "SetTempo"
	CmdSetMetadata         CommandKind = "SetMetadata"
)

// Command defines the polymorphic contract for all pure AST mutations.
type Command interface {
	CommandType() CommandKind
	Validate() error
}

// decodeCommand unmarshals a JSON payload directly into a concrete Command type T,
// avoiding a flat god-envelope struct and manual per-field copy switch.
func decodeCommand[T Command](raw []byte) (Command, error) {
	var cmd T
	if err := json.Unmarshal(raw, &cmd); err != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid command JSON: %v", err))
	}
	return cmd, nil
}

var commandDecoders = map[CommandKind]func([]byte) (Command, error){
	CmdPutEvent:            decodeCommand[PutEventCommand],
	CmdDeleteEvent:         decodeCommand[DeleteEventCommand],
	CmdSetEventPitch:       decodeCommand[SetEventPitchCommand],
	CmdTransposeEvent:      decodeCommand[TransposeEventCommand],
	CmdSetEventAccidental:  decodeCommand[SetEventAccidentalCommand],
	CmdSetEventDuration:    decodeCommand[SetEventDurationCommand],
	CmdAppendMeasure:       decodeCommand[AppendMeasureCommand],
	CmdAppendMeasureAndPut: decodeCommand[AppendMeasureAndPutEventCommand],
	CmdDeleteMeasure:       decodeCommand[DeleteMeasureCommand],
	CmdSetTimeSignature:    decodeCommand[SetTimeSignatureCommand],
	CmdSetPickupDuration:   decodeCommand[SetPickupDurationCommand],
	CmdSetKeySignature:     decodeCommand[SetKeySignatureCommand],
	CmdSetTempo:            decodeCommand[SetTempoCommand],
	CmdSetMetadata:         decodeCommand[SetMetadataCommand],
}

// UnmarshalCommand parses a JSON command payload into a concrete Command value.
func UnmarshalCommand(raw []byte) (Command, error) {
	kind, ok := extractCommandType(raw)
	if !ok {
		var header struct {
			Type CommandKind `json:"type"`
		}
		if err := json.Unmarshal(raw, &header); err != nil {
			return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid command JSON: %v", err))
		}
		kind = header.Type
	}
	decode, ok := commandDecoders[kind]
	if !ok {
		return nil, NewDomainError(ErrInvalidTarget, fmt.Sprintf("unknown command type %q", kind))
	}
	return decode(raw)
}

// extractCommandType scans raw JSON for a top-level `"type":"..."` field without
// reflection or allocation, falling back to json.Unmarshal on any edge case.
func extractCommandType(raw []byte) (CommandKind, bool) {
	const key = `"type"`
	idx := bytes.Index(raw, []byte(key))
	if idx < 0 {
		return "", false
	}
	i := idx + len(key)
	for i < len(raw) && (raw[i] == ' ' || raw[i] == '\t' || raw[i] == '\n' || raw[i] == '\r') {
		i++
	}
	if i >= len(raw) || raw[i] != ':' {
		return "", false
	}
	i++
	for i < len(raw) && (raw[i] == ' ' || raw[i] == '\t' || raw[i] == '\n' || raw[i] == '\r') {
		i++
	}
	if i >= len(raw) || raw[i] != '"' {
		return "", false
	}
	i++
	start := i
	for i < len(raw) && raw[i] != '"' {
		if raw[i] == '\\' {
			return "", false
		}
		i++
	}
	if i >= len(raw) {
		return "", false
	}
	return CommandKind(raw[start:i]), true
}

// PutEventCommand inserts a note or rest at Offset, displacing overlapping notes.
type PutEventCommand struct {
	MeasureID  NodeID           `json:"measureId"`
	VoiceID    NodeID           `json:"voiceId"`
	Offset     measure.Fraction `json:"offset"`
	Kind       note.EventKind   `json:"kind"`
	Duration   measure.Fraction `json:"duration"`
	Pitch      *note.Pitch      `json:"pitch,omitempty"`
	PitchInput *note.PitchInput `json:"pitchInput,omitempty"`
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
	MeasureID NodeID `json:"measureId"`
	VoiceID   NodeID `json:"voiceId"`
	EventID   NodeID `json:"eventId"`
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
	MeasureID NodeID     `json:"measureId"`
	VoiceID   NodeID     `json:"voiceId"`
	EventID   NodeID     `json:"eventId"`
	Pitch     note.Pitch `json:"pitch"`
}

func (c SetEventPitchCommand) CommandType() CommandKind { return CmdSetEventPitch }
func (c SetEventPitchCommand) Validate() error {
	if c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil || c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid target IDs for SetEventPitch")
	}
	return wrapDomainError(c.Pitch.Validate())
}

// TransposeEventCommand shifts a note by octaves and/or diatonic steps.
type TransposeEventCommand struct {
	MeasureID     NodeID `json:"measureId"`
	VoiceID       NodeID `json:"voiceId"`
	EventID       NodeID `json:"eventId"`
	DiatonicSteps int    `json:"diatonicSteps,omitempty"`
	Octaves       int    `json:"octaves,omitempty"`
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
	MeasureID NodeID `json:"measureId"`
	VoiceID   NodeID `json:"voiceId"`
	EventID   NodeID `json:"eventId"`
	Alter     int    `json:"alter"`
}

// UnmarshalJSON distinguishes omitted "alter" from explicit 0 (natural).
func (c *SetEventAccidentalCommand) UnmarshalJSON(data []byte) error {
	var raw struct {
		MeasureID NodeID `json:"measureId"`
		VoiceID   NodeID `json:"voiceId"`
		EventID   NodeID `json:"eventId"`
		Alter     *int   `json:"alter"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	c.MeasureID = raw.MeasureID
	c.VoiceID = raw.VoiceID
	c.EventID = raw.EventID
	if raw.Alter == nil {
		c.Alter = 99
	} else {
		c.Alter = *raw.Alter
	}
	return nil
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
	MeasureID NodeID           `json:"measureId"`
	VoiceID   NodeID           `json:"voiceId"`
	EventID   NodeID           `json:"eventId"`
	Duration  measure.Fraction `json:"duration"`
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
	AfterMeasureID NodeID `json:"afterMeasureId,omitempty"`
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
	Kind       note.EventKind   `json:"kind"`
	Duration   measure.Fraction `json:"duration"`
	Pitch      *note.Pitch      `json:"pitch,omitempty"`
	PitchInput *note.PitchInput `json:"pitchInput,omitempty"`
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
	MeasureID NodeID `json:"measureId"`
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
	Beats    int `json:"beats"`
	BeatType int `json:"beatType"`
}

func (c SetTimeSignatureCommand) CommandType() CommandKind { return CmdSetTimeSignature }
func (c SetTimeSignatureCommand) Validate() error {
	return wrapDomainError(measure.TimeSignature{Beats: c.Beats, BeatType: c.BeatType}.Validate())
}

// SetPickupDurationCommand sets or clears Bar 0's anacrusis capacity override.
type SetPickupDurationCommand struct {
	CapacityOverride *measure.Fraction `json:"capacityOverride"`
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
	Fifths int    `json:"fifths"`
	Mode   string `json:"mode"`
}

// UnmarshalJSON distinguishes omitted "fifths" from explicit 0 (C major / A minor).
func (c *SetKeySignatureCommand) UnmarshalJSON(data []byte) error {
	var raw struct {
		Fifths *int   `json:"fifths"`
		Mode   string `json:"mode"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	c.Mode = raw.Mode
	if raw.Fifths == nil {
		c.Fifths = 99
	} else {
		c.Fifths = *raw.Fifths
	}
	return nil
}

func (c SetKeySignatureCommand) CommandType() CommandKind { return CmdSetKeySignature }
func (c SetKeySignatureCommand) Validate() error {
	return wrapDomainError(note.KeySignature{Fifths: c.Fifths, Mode: c.Mode}.Validate())
}

// SetTempoCommand updates the score-wide tempo BPM on Measure 0.
type SetTempoCommand struct {
	BPM int `json:"bpm"`
}

func (c SetTempoCommand) CommandType() CommandKind { return CmdSetTempo }
func (c SetTempoCommand) Validate() error {
	return Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: c.BPM}.Validate()
}

// SetMetadataCommand updates title and/or composer metadata.
type SetMetadataCommand struct {
	Title    *string `json:"title,omitempty"`
	Composer *string `json:"composer,omitempty"`
}

func (c SetMetadataCommand) CommandType() CommandKind { return CmdSetMetadata }
func (c SetMetadataCommand) Validate() error            { return nil }

func validateEventPayload(kind note.EventKind, pitch *note.Pitch, pitchInput *note.PitchInput) error {
	switch kind {
	case note.KindNote:
		if pitch != nil {
			if err := pitch.Validate(); err != nil {
				return ToDomainError(err)
			}
			return nil
		}
		if pitchInput != nil {
			if err := pitchInput.Validate(); err != nil {
				return ToDomainError(err)
			}
			return nil
		}
		return NewDomainError(ErrInvalidScore, "note event requires pitch or pitchInput")
	case note.KindRest:
		if pitch != nil || pitchInput != nil {
			return NewDomainError(ErrInvalidScore, "rest event cannot specify pitch")
		}
		return nil
	default:
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid event kind %q", kind))
	}
}

// Apply executes cmd purely via 5-stage pipeline (Validate -> Guard -> CoW -> Invariant -> Patch).
func (s *Score) Apply(cmd Command) (*Score, Patch, []string, string, bool, error) {
	if cmd == nil {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, "command is nil")
	}
	if err := cmd.Validate(); err != nil {
		return nil, Patch{}, nil, "", false, err
	}

	var (
		next      *Score
		patch     Patch
		affected  []string
		createdID string
		changed   bool
		err       error
	)

	switch c := cmd.(type) {
	case PutEventCommand:
		next, patch, affected, createdID, changed, err = s.applyPutEvent(c)
	case DeleteEventCommand:
		next, patch, affected, changed, err = s.applyDeleteEvent(c)
	case SetEventPitchCommand:
		next, patch, affected, changed, err = s.applySetEventPitch(c)
	case TransposeEventCommand:
		next, patch, affected, changed, err = s.applyTransposeEvent(c)
	case SetEventAccidentalCommand:
		next, patch, affected, changed, err = s.applySetEventAccidental(c)
	case SetEventDurationCommand:
		next, patch, affected, changed, err = s.applySetEventDuration(c)
	case AppendMeasureCommand:
		next, patch, affected, changed, err = s.applyAppendMeasure(c)
	case AppendMeasureAndPutEventCommand:
		next, patch, affected, createdID, changed, err = s.applyAppendMeasureAndPut(c)
	case DeleteMeasureCommand:
		next, patch, affected, changed, err = s.applyDeleteMeasure(c)
	case SetTimeSignatureCommand:
		next, patch, affected, changed, err = s.applySetTimeSignature(c)
	case SetPickupDurationCommand:
		next, patch, affected, changed, err = s.applySetPickupDuration(c)
	case SetKeySignatureCommand:
		next, patch, affected, changed, err = s.applySetKeySignature(c)
	case SetTempoCommand:
		next, patch, affected, changed, err = s.applySetTempo(c)
	case SetMetadataCommand:
		next, patch, affected, changed, err = s.applySetMetadata(c)
	default:
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("unsupported command %s", cmd.CommandType()))
	}

	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	if !changed {
		return s, Patch{}, []string{}, "", false, nil
	}
	if err := next.Validate(); err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if affected == nil {
		affected = []string{}
	}
	return next, patch, affected, createdID, true, nil
}
