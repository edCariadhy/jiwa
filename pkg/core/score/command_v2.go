package score

import (
	"encoding/json"
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// BatchCommand composes multiple commands into 1 atomic Patch and 1 undo step.
type BatchCommand struct {
	Commands []Command `json:"-"`
	Label    string    `json:"label,omitempty"`
}

// UnmarshalJSON decodes nested JSON commands polymorphically.
func (c *BatchCommand) UnmarshalJSON(data []byte) error {
	var raw struct {
		Commands []json.RawMessage `json:"commands"`
		Label    string            `json:"label,omitempty"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	c.Label = raw.Label
	c.Commands = make([]Command, 0, len(raw.Commands))
	for _, rc := range raw.Commands {
		cmd, err := UnmarshalCommand(rc)
		if err != nil {
			return err
		}
		c.Commands = append(c.Commands, cmd)
	}
	return nil
}

// MarshalJSON encodes BatchCommand with each command's "type" tag preserved.
func (c BatchCommand) MarshalJSON() ([]byte, error) {
	rawCmds := make([]json.RawMessage, 0, len(c.Commands))
	for _, cmd := range c.Commands {
		b, err := json.Marshal(cmd)
		if err != nil {
			return nil, err
		}
		var obj map[string]json.RawMessage
		if err := json.Unmarshal(b, &obj); err != nil {
			return nil, err
		}
		tBytes, _ := json.Marshal(cmd.CommandType())
		obj["type"] = tBytes
		enc, err := json.Marshal(obj)
		if err != nil {
			return nil, err
		}
		rawCmds = append(rawCmds, enc)
	}
	return json.Marshal(struct {
		Type     CommandKind       `json:"type"`
		Label    string            `json:"label,omitempty"`
		Commands []json.RawMessage `json:"commands"`
	}{Type: CmdBatch, Label: c.Label, Commands: rawCmds})
}

func (c BatchCommand) CommandType() CommandKind { return CmdBatch }
func (c BatchCommand) Validate() error            { return validateBatchDepth(c, 0) }

func validateBatchDepth(c BatchCommand, depth int) error {
	if depth > 2 {
		return NewDomainError(ErrInvalidTarget, "BatchCommand nesting depth exceeded")
	}
	if len(c.Commands) == 0 {
		return NewDomainError(ErrInvalidTarget, "BatchCommand requires at least one command")
	}
	for _, sub := range c.Commands {
		if sub == nil {
			return NewDomainError(ErrInvalidTarget, "BatchCommand contains nil command")
		}
		if nested, ok := sub.(BatchCommand); ok {
			if err := validateBatchDepth(nested, depth+1); err != nil {
				return err
			}
			continue
		}
		if err := sub.Validate(); err != nil {
			return err
		}
	}
	return nil
}

// InitEnsemblePresetCommand replaces the score with a canonical ensemble preset.
type InitEnsemblePresetCommand struct {
	Preset        EnsemblePreset         `json:"preset"`
	Measures      int                    `json:"measures,omitempty"`
	TimeSignature *measure.TimeSignature `json:"timeSignature,omitempty"`
	KeySignature  *note.KeySignature     `json:"keySignature,omitempty"`
	Tempo         *Tempo                 `json:"tempo,omitempty"`
	Metadata      *Metadata              `json:"metadata,omitempty"`
}

func (c InitEnsemblePresetCommand) CommandType() CommandKind { return CmdInitEnsemblePreset }
func (c InitEnsemblePresetCommand) Validate() error {
	if _, err := presetTemplates(c.Preset); err != nil {
		return err
	}
	if c.TimeSignature != nil {
		if err := c.TimeSignature.Validate(); err != nil {
			return ToDomainError(err)
		}
	}
	if c.KeySignature != nil {
		if err := c.KeySignature.Validate(); err != nil {
			return ToDomainError(err)
		}
	}
	if c.Tempo != nil {
		if err := c.Tempo.Validate(); err != nil {
			return err
		}
	}
	return nil
}

// AddPartCommand adds a synchronized rest-filled Part to the Score.
type AddPartCommand struct {
	Role      PartRole           `json:"role"`
	Name      string             `json:"name"`
	ShortName string             `json:"shortName"`
	Clefs     []string           `json:"clefs"`
	Transpose *PartTransposition `json:"transpose,omitempty"`
	Timbre    *PartTimbre        `json:"timbre,omitempty"`
}

func (c AddPartCommand) CommandType() CommandKind { return CmdAddPart }
func (c AddPartCommand) Validate() error {
	if !c.Role.IsValid() {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid part role %q", c.Role))
	}
	if len(c.Clefs) < 1 || len(c.Clefs) > 2 {
		return NewDomainError(ErrInvalidScore, "part must declare 1..2 clefs")
	}
	if c.Role == RolePiano && len(c.Clefs) != 2 {
		return NewDomainError(ErrInvalidScore, "piano part requires 2 clefs")
	}
	for _, cl := range c.Clefs {
		if !ClefKind(cl).IsValid() {
			return NewDomainError(ErrInvalidClef, fmt.Sprintf("unsupported clef %q", cl))
		}
	}
	if err := c.Transpose.Normalize().Validate(); err != nil {
		return err
	}
	return c.Timbre.Validate()
}

// RemovePartCommand removes an existing Part (rejects removing sole remaining part).
type RemovePartCommand struct {
	PartID NodeID `json:"partId"`
}

func (c RemovePartCommand) CommandType() CommandKind { return CmdRemovePart }
func (c RemovePartCommand) Validate() error {
	if c.PartID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid partId")
	}
	return nil
}

// SetStaffClefCommand updates Staff.Clef without modifying canonical sounding pitches.
type SetStaffClefCommand struct {
	StaffID NodeID `json:"staffId"`
	Clef    string `json:"clef"`
}

func (c SetStaffClefCommand) CommandType() CommandKind { return CmdSetStaffClef }
func (c SetStaffClefCommand) Validate() error {
	if c.StaffID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid staffId")
	}
	if !ClefKind(c.Clef).IsValid() {
		return NewDomainError(ErrInvalidClef, fmt.Sprintf("unsupported clef %q", c.Clef))
	}
	return nil
}

// AddVoiceCommand appends Voice 2 (rest-filled) to a staff measure.
type AddVoiceCommand struct {
	StaffID   NodeID `json:"staffId"`
	MeasureID NodeID `json:"measureId"`
}

func (c AddVoiceCommand) CommandType() CommandKind { return CmdAddVoice }
func (c AddVoiceCommand) Validate() error {
	if c.StaffID.Validate() != nil || c.MeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid staffId or measureId")
	}
	return nil
}

// RemoveVoiceCommand removes Voice 2 from a staff measure (Voice 1 cannot be removed).
type RemoveVoiceCommand struct {
	StaffID   NodeID `json:"staffId"`
	MeasureID NodeID `json:"measureId"`
	VoiceID   NodeID `json:"voiceId"`
}

func (c RemoveVoiceCommand) CommandType() CommandKind { return CmdRemoveVoice }
func (c RemoveVoiceCommand) Validate() error {
	if c.StaffID.Validate() != nil || c.MeasureID.Validate() != nil || c.VoiceID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid IDs for RemoveVoice")
	}
	return nil
}

// SetEventLyricsCommand replaces lyrics on a pitched non-tied-continuation note.
type SetEventLyricsCommand struct {
	EventID NodeID       `json:"eventId"`
	Lyrics  []note.Lyric `json:"lyrics"`
}

func (c SetEventLyricsCommand) CommandType() CommandKind { return CmdSetEventLyrics }
func (c SetEventLyricsCommand) Validate() error {
	if c.EventID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid eventId")
	}
	seen := make(map[int]struct{}, len(c.Lyrics))
	for _, l := range c.Lyrics {
		if err := l.Validate(); err != nil {
			return NewDomainError(ErrInvalidSpan, err.Error())
		}
		if _, dup := seen[l.Verse]; dup {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("duplicate lyric verse %d", l.Verse))
		}
		seen[l.Verse] = struct{}{}
	}
	return nil
}

// AddSpanCommand adds a tie, slur, dynamic, or hairpin span, minting SpanID deterministically.
type AddSpanCommand struct {
	Span Span `json:"span"`
}

func (c AddSpanCommand) CommandType() CommandKind { return CmdAddSpan }
func (c AddSpanCommand) Validate() error {
	sp := c.Span
	sp.SpanID = ""
	return sp.Validate()
}

// RemoveSpanCommand removes a Span by SpanID.
type RemoveSpanCommand struct {
	SpanID NodeID `json:"spanId"`
}

func (c RemoveSpanCommand) CommandType() CommandKind { return CmdRemoveSpan }
func (c RemoveSpanCommand) Validate() error {
	if c.SpanID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid spanId")
	}
	return nil
}

// VoicingTransformKind enumerates pure SATB voicing transforms.
type VoicingTransformKind string

const (
	VoicingInvertUp    VoicingTransformKind = "invert-up"
	VoicingInvertDown  VoicingTransformKind = "invert-down"
	VoicingSpreadClose VoicingTransformKind = "spread-close"
	VoicingSpreadOpen  VoicingTransformKind = "spread-open"
)

// ApplyVoicingTransformCommand runs an atomic SATB voicing transform across one or more slices.
type ApplyVoicingTransformCommand struct {
	Kind         VoicingTransformKind `json:"kind"`
	MeasureID    NodeID               `json:"measureId"`
	Offset       measure.Fraction     `json:"offset"`
	EndMeasureID NodeID               `json:"endMeasureId,omitempty"`
	EndOffset    *measure.Fraction    `json:"endOffset,omitempty"`
	PedalLock    bool                 `json:"pedalLock"`
}

func (c ApplyVoicingTransformCommand) CommandType() CommandKind { return CmdApplyVoicingTransform }
func (c ApplyVoicingTransformCommand) Validate() error {
	switch c.Kind {
	case VoicingInvertUp, VoicingInvertDown, VoicingSpreadClose, VoicingSpreadOpen:
	default:
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("unknown voicing transform %q", c.Kind))
	}
	if c.MeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId")
	}
	if err := c.Offset.Validate(); err != nil || c.Offset.Num < 0 {
		return NewDomainError(ErrInvalidDuration, "offset must be non-negative canonical fraction")
	}
	if c.EndMeasureID != "" && c.EndMeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid endMeasureId")
	}
	if c.EndOffset != nil {
		if err := c.EndOffset.Validate(); err != nil || c.EndOffset.Num < 0 {
			return NewDomainError(ErrInvalidDuration, "endOffset must be non-negative canonical fraction")
		}
	}
	return nil
}

// Apply executes cmd purely via 5-stage pipeline (Validate -> Guard -> CoW -> reconcileSpans+Validate -> Patch).
func (s *Score) Apply(cmd Command) (*Score, Patch, []string, string, bool, error) {
	if cmd == nil {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, "command is nil")
	}
	if err := cmd.Validate(); err != nil {
		return nil, Patch{}, nil, "", false, err
	}

	next, patch, affected, createdID, changed, err := s.applyWithoutReconcile(cmd)
	if err != nil {
		return nil, Patch{}, nil, "", false, ToDomainError(err)
	}
	if !changed {
		return s, Patch{}, []string{}, "", false, nil
	}

	beforeSpans := cloneSpans(s.Spans)
	strippedRefs := next.reconcileSpans()
	if !spansEqual(beforeSpans, next.Spans) {
		patch.SpansChanged = true
		patch.BeforeSpans = beforeSpans
		patch.AfterSpans = cloneSpans(next.Spans)
	}
	if len(strippedRefs) > 0 {
		affected = mergeStrippedMeasuresIntoPatch(s, next, &patch, affected, strippedRefs)
	}

	if err := next.Validate(); err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if affected == nil {
		affected = []string{}
	}
	return next, patch, affected, createdID, true, nil
}

func mergeStrippedMeasuresIntoPatch(before, after *Score, patch *Patch, affected []string, refs []strippedMeasureRef) []string {
	if patch.StructureChanged {
		patch.AfterParts = cloneParts(after.Parts)
	}
	seenAffected := make(map[string]bool, len(affected))
	for _, id := range affected {
		seenAffected[id] = true
	}
	for _, ref := range refs {
		afterM := after.Parts[ref.partIdx].Staves[ref.staffIdx].Measures[ref.measureIdx]
		mID := string(afterM.MeasureID)
		if !seenAffected[mID] {
			seenAffected[mID] = true
			affected = append(affected, mID)
		}
		if patch.StructureChanged {
			continue
		}
		updated := false
		for i := range patch.Touched {
			t := &patch.Touched[i]
			if t.PartIdx == ref.partIdx && t.StaffIdx == ref.staffIdx && t.MeasureIdx == ref.measureIdx {
				t.AfterMeasure = afterM.Clone()
				updated = true
				break
			}
		}
		if !updated {
			beforeM := before.Parts[ref.partIdx].Staves[ref.staffIdx].Measures[ref.measureIdx]
			meta := after.MeasureMap[ref.measureIdx].Clone()
			patch.Touched = append(patch.Touched, StaffMeasureDeltaEntry{
				PartIdx:       ref.partIdx,
				StaffIdx:      ref.staffIdx,
				MeasureIdx:    ref.measureIdx,
				BeforeMeta:    before.MeasureMap[ref.measureIdx].Clone(),
				AfterMeta:     meta,
				BeforeMeasure: beforeM.Clone(),
				AfterMeasure:  afterM.Clone(),
			})
		}
	}
	return affected
}

func (s *Score) applyWithoutReconcile(cmd Command) (*Score, Patch, []string, string, bool, error) {
	switch c := cmd.(type) {
	case PutEventCommand:
		return s.applyPutEvent(c)
	case DeleteEventCommand:
		next, patch, affected, changed, err := s.applyDeleteEvent(c)
		return next, patch, affected, "", changed, err
	case SetEventPitchCommand:
		next, patch, affected, changed, err := s.applySetEventPitch(c)
		return next, patch, affected, "", changed, err
	case TransposeEventCommand:
		next, patch, affected, changed, err := s.applyTransposeEvent(c)
		return next, patch, affected, "", changed, err
	case SetEventAccidentalCommand:
		next, patch, affected, changed, err := s.applySetEventAccidental(c)
		return next, patch, affected, "", changed, err
	case SetEventDurationCommand:
		next, patch, affected, changed, err := s.applySetEventDuration(c)
		return next, patch, affected, "", changed, err
	case AppendMeasureCommand:
		next, patch, affected, changed, err := s.applyAppendMeasure(c)
		return next, patch, affected, "", changed, err
	case AppendMeasureAndPutEventCommand:
		return s.applyAppendMeasureAndPut(c)
	case DeleteMeasureCommand:
		next, patch, affected, changed, err := s.applyDeleteMeasure(c)
		return next, patch, affected, "", changed, err
	case SetTimeSignatureCommand:
		next, patch, affected, changed, err := s.applySetTimeSignature(c)
		return next, patch, affected, "", changed, err
	case SetPickupDurationCommand:
		next, patch, affected, changed, err := s.applySetPickupDuration(c)
		return next, patch, affected, "", changed, err
	case SetKeySignatureCommand:
		next, patch, affected, changed, err := s.applySetKeySignature(c)
		return next, patch, affected, "", changed, err
	case SetTempoCommand:
		next, patch, affected, changed, err := s.applySetTempo(c)
		return next, patch, affected, "", changed, err
	case SetMetadataCommand:
		next, patch, affected, changed, err := s.applySetMetadata(c)
		return next, patch, affected, "", changed, err
	case BatchCommand:
		return s.applyBatch(c)
	case InitEnsemblePresetCommand:
		return s.applyInitEnsemblePreset(c)
	case AddPartCommand:
		return s.applyAddPart(c)
	case RemovePartCommand:
		return s.applyRemovePart(c)
	case SetStaffClefCommand:
		return s.applySetStaffClef(c)
	case AddVoiceCommand:
		return s.applyAddVoice(c)
	case RemoveVoiceCommand:
		return s.applyRemoveVoice(c)
	case SetEventLyricsCommand:
		return s.applySetEventLyrics(c)
	case AddSpanCommand:
		return s.applyAddSpan(c)
	case RemoveSpanCommand:
		return s.applyRemoveSpan(c)
	case ApplyVoicingTransformCommand:
		return s.applyVoicingTransform(c)
	case AddChordToneCommand:
		return s.applyAddChordTone(c)
	case RemoveChordToneCommand:
		return s.applyRemoveChordTone(c)
	case SetChordPitchesCommand:
		return s.applySetChordPitches(c)
	case PutChordCommand:
		return s.applyPutChord(c)
	case ToggleArticulationCommand:
		return s.applyToggleArticulation(c)
	case SetFermataCommand:
		return s.applySetFermata(c)
	case ToggleOrnamentCommand:
		return s.applyToggleOrnament(c)
	case InsertGraceNoteCommand:
		return s.applyInsertGraceNote(c)
	case ToggleGraceSlashCommand:
		return s.applyToggleGraceSlash(c)
	case ApplyTupletCommand:
		return s.applyApplyTuplet(c)
	case RemoveTupletCommand:
		return s.applyRemoveTuplet(c)
	case SetBarlineCommand:
		return s.applySetBarline(c)
	case ToggleRepeatCommand:
		return s.applyToggleRepeat(c)
	case SetVoltaCommand:
		return s.applySetVolta(c)
	case ClearVoltaCommand:
		return s.applyClearVolta(c)
	case SetPartInstrumentCommand:
		return s.applySetPartInstrument(c)
	case SetPartTranspositionCommand:
		return s.applySetPartTransposition(c)
	case SetPartTimbreCommand:
		return s.applySetPartTimbre(c)
	case SaveCustomTimbreCommand:
		return s.applySaveCustomTimbre(c)
	case DeleteCustomTimbreCommand:
		return s.applyDeleteCustomTimbre(c)
	default:
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("unsupported command %s", cmd.CommandType()))
	}
}
