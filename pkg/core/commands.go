package core

import (
	"encoding/json"
	"fmt"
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
	Type             CommandKind `json:"type"`
	MeasureID        string      `json:"measureId,omitempty"`
	VoiceID          string      `json:"voiceId,omitempty"`
	EventID          string      `json:"eventId,omitempty"`
	AfterMeasureID   string      `json:"afterMeasureId,omitempty"`
	Offset           *Fraction   `json:"offset,omitempty"`
	Kind             EventKind   `json:"kind,omitempty"`
	Duration         *Fraction   `json:"duration,omitempty"`
	Pitch            *Pitch      `json:"pitch,omitempty"`
	PitchInput       *PitchInput `json:"pitchInput,omitempty"`
	DiatonicSteps    int         `json:"diatonicSteps,omitempty"`
	Octaves          int         `json:"octaves,omitempty"`
	Alter            *int        `json:"alter,omitempty"`
	Beats            int         `json:"beats,omitempty"`
	BeatType         int         `json:"beatType,omitempty"`
	CapacityOverride *Fraction   `json:"capacityOverride"`
	Fifths           *int        `json:"fifths,omitempty"`
	Mode             string      `json:"mode,omitempty"`
	BPM              int         `json:"bpm,omitempty"`
	Title            *string     `json:"title,omitempty"`
	Composer         *string     `json:"composer,omitempty"`
}

// UnmarshalCommand parses a JSON CommandEnvelope into a validated Command value.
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
		var off, dur Fraction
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
		var p Pitch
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
		var dur Fraction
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
		var dur Fraction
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

// ResolveNearestOctave scans backward across rests and barlines to pick the unique
// minimum-distance octave for step in active key signature, clamped to [C3..C7].
func (s *Score) ResolveNearestOctave(measureIdx int, offset Fraction, step PitchStep) Pitch {
	key := s.ActiveKeySignature(measureIdx)
	alter := key.DiatonicAlter(step)
	targetIdx := stepIndices[step]

	var prev Pitch
	found := false
	measures := s.Parts[0].Staves[0].Measures
	if measureIdx >= 0 && measureIdx < len(measures) {
		v := measures[measureIdx].Voices[0]
		if p, ok := v.LastNoteBefore(offset); ok {
			prev = p
			found = true
		}
	}
	startPrev := measureIdx - 1
	if startPrev >= len(measures) {
		startPrev = len(measures) - 1
	}
	for i := startPrev; !found && i >= 0; i-- {
		pv := measures[i].Voices[0]
		if cap, err := pv.TotalDuration(); err == nil {
			if p, ok := pv.LastNoteBefore(cap); ok {
				prev = p
				found = true
			}
		}
	}

	bestOct := 4
	if found {
		prevPos := prev.DiatonicPosition()
		bestDist := 1 << 30
		for _, oct := range []int{prev.Octave - 1, prev.Octave, prev.Octave + 1} {
			pos := oct*7 + targetIdx
			dist := pos - prevPos
			if dist < 0 {
				dist = -dist
			}
			if dist < bestDist {
				bestDist = dist
				bestOct = oct
			}
		}
	}

	cand := Pitch{Step: step, Alter: alter, Octave: bestOct}
	for cand.MIDI() < MinMIDIPitch {
		cand.Octave++
	}
	for cand.MIDI() > MaxMIDIPitch {
		cand.Octave--
	}
	return cand
}

// Apply executes cmd purely via 5-stage pipeline (Validate -> Guard -> CoW -> Invariant -> Patch).
func (s *Score) Apply(cmd Command) (*Score, ScorePatch, []string, string, bool, error) {
	if cmd == nil {
		return nil, ScorePatch{}, nil, "", false, NewDomainError(ErrInvalidTarget, "command is nil")
	}
	if err := cmd.Validate(); err != nil {
		return nil, ScorePatch{}, nil, "", false, err
	}

	var (
		next      *Score
		patch     ScorePatch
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
		return nil, ScorePatch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("unsupported command %s", cmd.CommandType()))
	}

	if err != nil {
		return nil, ScorePatch{}, nil, "", false, err
	}
	if !changed {
		return s, ScorePatch{}, []string{}, "", false, nil
	}
	if err := next.Validate(); err != nil {
		return nil, ScorePatch{}, nil, "", false, err
	}
	if affected == nil {
		affected = []string{}
	}
	return next, patch, affected, createdID, true, nil
}
