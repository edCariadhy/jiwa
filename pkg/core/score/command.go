package score

import (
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

// CommandEnvelope decodes JSON command payloads from CLI and WASM.
type CommandEnvelope struct {
	Type             CommandKind       `json:"type"`
	MeasureID        string            `json:"measureId,omitempty"`
	VoiceID          string            `json:"voiceId,omitempty"`
	EventID          string            `json:"eventId,omitempty"`
	AfterMeasureID   string            `json:"afterMeasureId,omitempty"`
	Offset           *measure.Fraction `json:"offset,omitempty"`
	Kind             note.EventKind    `json:"kind,omitempty"`
	Duration         *measure.Fraction `json:"duration,omitempty"`
	Pitch            *note.Pitch       `json:"pitch,omitempty"`
	PitchInput       *note.PitchInput  `json:"pitchInput,omitempty"`
	DiatonicSteps    int               `json:"diatonicSteps,omitempty"`
	Octaves          int               `json:"octaves,omitempty"`
	Alter            *int              `json:"alter,omitempty"`
	Beats            int               `json:"beats,omitempty"`
	BeatType         int               `json:"beatType,omitempty"`
	CapacityOverride *measure.Fraction `json:"capacityOverride"`
	Fifths           *int              `json:"fifths,omitempty"`
	Mode             string            `json:"mode,omitempty"`
	BPM              int               `json:"bpm,omitempty"`
	Title            *string           `json:"title,omitempty"`
	Composer         *string           `json:"composer,omitempty"`
}

// UnmarshalCommand parses a JSON CommandEnvelope into a Command value.
func UnmarshalCommand(raw []byte) (Command, error) {
	var env CommandEnvelope
	if err := json.Unmarshal(raw, &env); err != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid command JSON: %v", err))
	}
	return env.Decode()
}

// Decode converts CommandEnvelope into a concrete Command implementation.
func (e CommandEnvelope) Decode() (Command, error) {
	switch e.Type {
	case CmdPutEvent:
		var off, dur measure.Fraction
		if e.Offset != nil {
			off = *e.Offset
		}
		if e.Duration != nil {
			dur = *e.Duration
		}
		return PutEventCommand{
			MeasureID:  NodeID(e.MeasureID),
			VoiceID:    NodeID(e.VoiceID),
			Offset:     off,
			Kind:       e.Kind,
			Duration:   dur,
			Pitch:      e.Pitch,
			PitchInput: e.PitchInput,
		}, nil
	case CmdDeleteEvent:
		return DeleteEventCommand{
			MeasureID: NodeID(e.MeasureID),
			VoiceID:   NodeID(e.VoiceID),
			EventID:   NodeID(e.EventID),
		}, nil
	case CmdSetEventPitch:
		var p note.Pitch
		if e.Pitch != nil {
			p = *e.Pitch
		}
		return SetEventPitchCommand{
			MeasureID: NodeID(e.MeasureID),
			VoiceID:   NodeID(e.VoiceID),
			EventID:   NodeID(e.EventID),
			Pitch:     p,
		}, nil
	case CmdTransposeEvent:
		return TransposeEventCommand{
			MeasureID:     NodeID(e.MeasureID),
			VoiceID:       NodeID(e.VoiceID),
			EventID:       NodeID(e.EventID),
			DiatonicSteps: e.DiatonicSteps,
			Octaves:       e.Octaves,
		}, nil
	case CmdSetEventAccidental:
		alter := 99
		if e.Alter != nil {
			alter = *e.Alter
		}
		return SetEventAccidentalCommand{
			MeasureID: NodeID(e.MeasureID),
			VoiceID:   NodeID(e.VoiceID),
			EventID:   NodeID(e.EventID),
			Alter:     alter,
		}, nil
	case CmdSetEventDuration:
		var dur measure.Fraction
		if e.Duration != nil {
			dur = *e.Duration
		}
		return SetEventDurationCommand{
			MeasureID: NodeID(e.MeasureID),
			VoiceID:   NodeID(e.VoiceID),
			EventID:   NodeID(e.EventID),
			Duration:  dur,
		}, nil
	case CmdAppendMeasure:
		return AppendMeasureCommand{AfterMeasureID: NodeID(e.AfterMeasureID)}, nil
	case CmdAppendMeasureAndPut:
		var dur measure.Fraction
		if e.Duration != nil {
			dur = *e.Duration
		}
		return AppendMeasureAndPutEventCommand{
			Kind:       e.Kind,
			Duration:   dur,
			Pitch:      e.Pitch,
			PitchInput: e.PitchInput,
		}, nil
	case CmdDeleteMeasure:
		return DeleteMeasureCommand{MeasureID: NodeID(e.MeasureID)}, nil
	case CmdSetTimeSignature:
		return SetTimeSignatureCommand{Beats: e.Beats, BeatType: e.BeatType}, nil
	case CmdSetPickupDuration:
		return SetPickupDurationCommand{CapacityOverride: e.CapacityOverride}, nil
	case CmdSetKeySignature:
		fifths := 99
		if e.Fifths != nil {
			fifths = *e.Fifths
		}
		return SetKeySignatureCommand{Fifths: fifths, Mode: e.Mode}, nil
	case CmdSetTempo:
		return SetTempoCommand{BPM: e.BPM}, nil
	case CmdSetMetadata:
		return SetMetadataCommand{Title: e.Title, Composer: e.Composer}, nil
	default:
		return nil, NewDomainError(ErrInvalidTarget, fmt.Sprintf("unknown command type %q", e.Type))
	}
}

// PutEventCommand inserts a note or rest at Offset, displacing overlapping notes.
type PutEventCommand struct {
	MeasureID  NodeID
	VoiceID    NodeID
	Offset     measure.Fraction
	Kind       note.EventKind
	Duration   measure.Fraction
	Pitch      *note.Pitch
	PitchInput *note.PitchInput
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
	Pitch     note.Pitch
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
	Duration  measure.Fraction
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
	Kind       note.EventKind
	Duration   measure.Fraction
	Pitch      *note.Pitch
	PitchInput *note.PitchInput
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
	return wrapDomainError(measure.TimeSignature{Beats: c.Beats, BeatType: c.BeatType}.Validate())
}

// SetPickupDurationCommand sets or clears Bar 0's anacrusis capacity override.
type SetPickupDurationCommand struct {
	CapacityOverride *measure.Fraction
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
	return wrapDomainError(note.KeySignature{Fifths: c.Fifths, Mode: c.Mode}.Validate())
}

// SetTempoCommand updates the score-wide tempo BPM on Measure 0.
type SetTempoCommand struct {
	BPM int
}

func (c SetTempoCommand) CommandType() CommandKind { return CmdSetTempo }
func (c SetTempoCommand) Validate() error {
	return Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: c.BPM}.Validate()
}

// SetMetadataCommand updates title and/or composer metadata.
type SetMetadataCommand struct {
	Title    *string
	Composer *string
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
