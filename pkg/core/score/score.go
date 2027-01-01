package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// PartRole identifies the choral/instrumental role of a Part.
type PartRole string

const (
	RoleSoprano  PartRole = "soprano"
	RoleAlto     PartRole = "alto"
	RoleTenor    PartRole = "tenor"
	RoleBass     PartRole = "bass"
	RolePiano    PartRole = "piano"
	RoleMelody   PartRole = "melody"
	RoleViolin   PartRole = "violin"
	RoleViola    PartRole = "viola"
	RoleCello    PartRole = "cello"
	RoleClarinet PartRole = "clarinet"
	RoleHorn     PartRole = "horn"
	RoleOrgan    PartRole = "organ"
)

// IsValid reports whether r is a supported PartRole.
func (r PartRole) IsValid() bool {
	switch r {
	case RoleSoprano, RoleAlto, RoleTenor, RoleBass, RolePiano, RoleMelody,
		RoleViolin, RoleViola, RoleCello, RoleClarinet, RoleHorn, RoleOrgan:
		return true
	default:
		return false
	}
}

// IsVocal reports whether r is an SATB vocal part subject to choral voicing/linting.
func (r PartRole) IsVocal() bool {
	switch r {
	case RoleSoprano, RoleAlto, RoleTenor, RoleBass:
		return true
	default:
		return false
	}
}

// ClefKind enumerates the 5 supported musical clefs.
type ClefKind string

const (
	ClefTreble    ClefKind = "treble"
	ClefTreble8vb ClefKind = "treble-8vb"
	ClefAlto      ClefKind = "alto"
	ClefTenor     ClefKind = "tenor"
	ClefBass      ClefKind = "bass"
)

// IsValid reports whether c is one of the 5 supported clefs.
func (c ClefKind) IsValid() bool {
	switch c {
	case ClefTreble, ClefTreble8vb, ClefAlto, ClefTenor, ClefBass:
		return true
	default:
		return false
	}
}

// EnsemblePreset identifies canonical Epic 2 score presets.
type EnsemblePreset string

const (
	PresetSATBChoir     EnsemblePreset = "satb-choir"
	PresetSSAATTBBChoir EnsemblePreset = "ssaattbb-choir"
	PresetSATBPiano     EnsemblePreset = "satb-piano"
	PresetSingleMelody  EnsemblePreset = "single-melody"
	PresetStringQuartet EnsemblePreset = "string-quartet"
	PresetClarinetPiano EnsemblePreset = "clarinet-piano"
)

// Metadata holds document-level descriptive properties.
type Metadata struct {
	Title    string `json:"title"`
	Composer string `json:"composer"`
}

// Equal reports whether two Metadata structs have identical fields.
func (m Metadata) Equal(other Metadata) bool {
	return m.Title == other.Title && m.Composer == other.Composer
}

// Tempo maps whole-note beat fractions to BPM (seconds conversion lives in pkg/core/playback).
type Tempo struct {
	BeatUnit measure.Fraction `json:"beatUnit"`
	BPM      int              `json:"bpm"`
}

// Validate enforces BPM in [40..240] and BeatUnit == 1/4.
func (t Tempo) Validate() error {
	if t.BPM < 40 || t.BPM > 240 {
		return NewDomainError(ErrInvalidTempo, fmt.Sprintf("tempo bpm %d out of range [40..240]", t.BPM))
	}
	if err := t.BeatUnit.Validate(); err != nil || !t.BeatUnit.Equal(measure.Fraction{Num: 1, Den: 4}) {
		return NewDomainError(ErrInvalidTempo, fmt.Sprintf("tempo beatUnit must be 1/4, got %s", t.BeatUnit))
	}
	return nil
}

// Score is the Aggregate Root owning canonical musical state and monotonic NextID.
type Score struct {
	SchemaVersion string               `json:"schemaVersion"`
	NextID        uint64               `json:"nextId"`
	Metadata      Metadata             `json:"metadata"`
	MeasureMap    []MeasureMeta        `json:"measureMap"`
	Parts         []Part               `json:"parts"`
	Spans         []Span               `json:"spans"`
	CustomTimbres []CustomTimbrePreset `json:"customTimbres,omitempty"`
	DirectorNotes []DirectorNote       `json:"directorNotes,omitempty"`
}

// MintID allocates a deterministic monotonic NodeID and advances NextID.
func (s *Score) MintID(prefix string) NodeID {
	if s.NextID == 0 {
		s.NextID = 1
	}
	id, err := FormatNodeID(prefix, s.NextID)
	if err != nil {
		return NodeID(fmt.Sprintf("%s_%d", prefix, s.NextID))
	}
	s.NextID++
	return id
}

// FindMeasureIndex locates measureIdx in MeasureMap by MeasureID.
func (s *Score) FindMeasureIndex(id NodeID) (int, bool) {
	for i := range s.MeasureMap {
		if s.MeasureMap[i].MeasureID == id {
			return i, true
		}
	}
	return -1, false
}

// FindStaff locates a Staff by StaffID across all parts.
func (s *Score) FindStaff(staffID NodeID) (partIdx, staffIdx int, ok bool) {
	for pIdx := range s.Parts {
		for sIdx := range s.Parts[pIdx].Staves {
			if s.Parts[pIdx].Staves[sIdx].StaffID == staffID {
				return pIdx, sIdx, true
			}
		}
	}
	return -1, -1, false
}

// FindVoiceLocation locates a Voice across all parts, staves, and measures.
func (s *Score) FindVoiceLocation(voiceID NodeID) (partIdx, staffIdx, measureIdx, voiceIdx int, ok bool) {
	target := string(voiceID)
	for pIdx := range s.Parts {
		for sIdx := range s.Parts[pIdx].Staves {
			for mIdx := range s.Parts[pIdx].Staves[sIdx].Measures {
				for vIdx := range s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Voices {
					if s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Voices[vIdx].VoiceID == target {
						return pIdx, sIdx, mIdx, vIdx, true
					}
				}
			}
		}
	}
	return -1, -1, -1, -1, false
}

// FindEventLocation locates an Event across all parts, staves, measures, and voices.
func (s *Score) FindEventLocation(eventID NodeID) (partIdx, staffIdx, measureIdx, voiceIdx, eventIdx int, ok bool) {
	target := string(eventID)
	for pIdx := range s.Parts {
		for sIdx := range s.Parts[pIdx].Staves {
			for mIdx := range s.Parts[pIdx].Staves[sIdx].Measures {
				for vIdx := range s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Voices {
					for eIdx := range s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Voices[vIdx].Events {
						if s.Parts[pIdx].Staves[sIdx].Measures[mIdx].Voices[vIdx].Events[eIdx].EventID == target {
							return pIdx, sIdx, mIdx, vIdx, eIdx, true
						}
					}
				}
			}
		}
	}
	return -1, -1, -1, -1, -1, false
}

// ActiveTimeSignature resolves the effective TimeSignature at measureIdx.
func (s *Score) ActiveTimeSignature(measureIdx int) measure.TimeSignature {
	if len(s.MeasureMap) == 0 {
		return measure.TimeSignature{Beats: 4, BeatType: 4}
	}
	if measureIdx >= len(s.MeasureMap) {
		measureIdx = len(s.MeasureMap) - 1
	}
	for i := measureIdx; i >= 0; i-- {
		if s.MeasureMap[i].TimeSignature != nil {
			return *s.MeasureMap[i].TimeSignature
		}
	}
	return measure.TimeSignature{Beats: 4, BeatType: 4}
}

// ActiveKeySignature resolves the effective KeySignature at measureIdx.
func (s *Score) ActiveKeySignature(measureIdx int) note.KeySignature {
	if len(s.MeasureMap) == 0 {
		return note.KeySignature{Fifths: 0, Mode: "major"}
	}
	if measureIdx >= len(s.MeasureMap) {
		measureIdx = len(s.MeasureMap) - 1
	}
	for i := measureIdx; i >= 0; i-- {
		if s.MeasureMap[i].KeySignature != nil {
			return *s.MeasureMap[i].KeySignature
		}
	}
	return note.KeySignature{Fifths: 0, Mode: "major"}
}

// ActivePartKeySignature resolves the effective written KeySignature for partIdx at measureIdx.
func (s *Score) ActivePartKeySignature(partIdx, measureIdx int) note.KeySignature {
	concert := s.ActiveKeySignature(measureIdx)
	if partIdx < 0 || partIdx >= len(s.Parts) {
		return concert
	}
	return s.Parts[partIdx].Transpose.WrittenKeySignature(concert)
}

// ActiveTempo resolves the effective Tempo at measureIdx.
func (s *Score) ActiveTempo(measureIdx int) Tempo {
	if len(s.MeasureMap) == 0 {
		return Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: 120}
	}
	if measureIdx >= len(s.MeasureMap) {
		measureIdx = len(s.MeasureMap) - 1
	}
	for i := measureIdx; i >= 0; i-- {
		if s.MeasureMap[i].Tempo != nil {
			return *s.MeasureMap[i].Tempo
		}
	}
	return Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: 120}
}

// EffectiveCapacity returns the exact rational capacity of measureIdx.
func (s *Score) EffectiveCapacity(measureIdx int) measure.Fraction {
	if measureIdx < 0 || measureIdx >= len(s.MeasureMap) {
		return measure.Fraction{Num: 0, Den: 1}
	}
	return s.MeasureMap[measureIdx].EffectiveCapacity(s.ActiveTimeSignature(measureIdx))
}

// MetricOrigin returns BarDuration - EffectiveCapacity for measureIdx.
func (s *Score) MetricOrigin(measureIdx int) measure.Fraction {
	if measureIdx < 0 || measureIdx >= len(s.MeasureMap) {
		return measure.Fraction{Num: 0, Den: 1}
	}
	return s.MeasureMap[measureIdx].MetricOrigin(s.ActiveTimeSignature(measureIdx))
}

// ResolveNearestOctave resolves nearest octave on primary part/staff/voice.
func (s *Score) ResolveNearestOctave(measureIdx int, offset measure.Fraction, step note.PitchStep) note.Pitch {
	return s.ResolveNearestOctaveForVoice(0, 0, measureIdx, 0, offset, step)
}

// ResolveNearestOctaveForVoice scans backward on (partIdx, staffIdx, voiceIdx) and falls back to staff clef octave.
func (s *Score) ResolveNearestOctaveForVoice(partIdx, staffIdx, measureIdx, voiceIdx int, offset measure.Fraction, step note.PitchStep) note.Pitch {
	var prev *note.Pitch
	st := s.Parts[partIdx].Staves[staffIdx]
	measures := st.Measures
	if measureIdx >= 0 && measureIdx < len(measures) && voiceIdx < len(measures[measureIdx].Voices) {
		if p, ok := measures[measureIdx].Voices[voiceIdx].LastNoteBefore(offset); ok {
			prev = &p
		}
	}
	startPrev := measureIdx - 1
	if startPrev >= len(measures) {
		startPrev = len(measures) - 1
	}
	for i := startPrev; prev == nil && i >= 0; i-- {
		if voiceIdx >= len(measures[i].Voices) {
			continue
		}
		pv := measures[i].Voices[voiceIdx]
		if cap, err := pv.TotalDuration(); err == nil {
			if p, ok := pv.LastNoteBefore(cap); ok {
				prev = &p
			}
		}
	}
	return note.NearestOctave(prev, step, s.ActivePartKeySignature(partIdx, measureIdx), st.DefaultOctave())
}

// Clone returns a deep copy of Score for copy-on-write transitions.
func (s *Score) Clone() *Score {
	if s == nil {
		return nil
	}
	mm := make([]MeasureMeta, len(s.MeasureMap))
	for i, m := range s.MeasureMap {
		mm[i] = m.Clone()
	}
	parts := make([]Part, len(s.Parts))
	for i, p := range s.Parts {
		parts[i] = p.Clone()
	}
	spans := cloneSpans(s.Spans)
	return &Score{
		SchemaVersion: s.SchemaVersion,
		NextID:        s.NextID,
		Metadata:      s.Metadata,
		MeasureMap:    mm,
		Parts:         parts,
		Spans:         spans,
		CustomTimbres: cloneCustomTimbres(s.CustomTimbres),
		DirectorNotes: cloneDirectorNotes(s.DirectorNotes),
	}
}
