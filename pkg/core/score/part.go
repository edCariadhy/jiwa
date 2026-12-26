package score

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// MeasureMeta holds timeline properties for a measure in Score.MeasureMap.
type MeasureMeta struct {
	MeasureID        NodeID                 `json:"measureId"`
	Index            int                    `json:"index"`
	TimeSignature    *measure.TimeSignature `json:"timeSignature,omitempty"`
	CapacityOverride *measure.Fraction      `json:"capacityOverride,omitempty"`
	KeySignature     *note.KeySignature     `json:"keySignature,omitempty"`
	Tempo            *Tempo                 `json:"tempo,omitempty"`
	BarlineLeft      BarlineStyle           `json:"barlineLeft,omitempty"`
	BarlineRight     BarlineStyle           `json:"barlineRight,omitempty"`
	RepeatTimes      int                    `json:"repeatTimes,omitempty"`
	Volta            *VoltaMeta             `json:"volta,omitempty"`
}

// ValidateBarlines checks orthogonal barline placement, RepeatTimes bounds, and Volta validity.
func (mm MeasureMeta) ValidateBarlines() error {
	if !mm.BarlineLeft.IsValidLeft() {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s has invalid barlineLeft %q", mm.MeasureID, mm.BarlineLeft))
	}
	if !mm.BarlineRight.IsValidRight() {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s has invalid barlineRight %q", mm.MeasureID, mm.BarlineRight))
	}
	if mm.RepeatTimes != 0 {
		if !mm.BarlineRight.IsRepeatEnd() {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s sets repeatTimes=%d without repeat-end/repeat-both barlineRight", mm.MeasureID, mm.RepeatTimes))
		}
		if mm.RepeatTimes < MinRepeatTimes || mm.RepeatTimes > MaxRepeatTimes {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s repeatTimes %d must be in [%d..%d]", mm.MeasureID, mm.RepeatTimes, MinRepeatTimes, MaxRepeatTimes))
		}
	}
	if mm.Volta != nil {
		return mm.Volta.Validate()
	}
	return nil
}

// HasRepeatOrVolta reports whether the measure carries any non-default barline, repeat, or volta metadata.
func (mm MeasureMeta) HasRepeatOrVolta() bool {
	return mm.BarlineLeft != BarlineRegular || mm.BarlineRight != BarlineRegular || mm.RepeatTimes != 0 || mm.Volta != nil
}

// EffectiveCapacity returns CapacityOverride when set on measure 0, else ts.BarDuration().
func (mm MeasureMeta) EffectiveCapacity(ts measure.TimeSignature) measure.Fraction {
	if mm.Index == 0 && mm.CapacityOverride != nil {
		return *mm.CapacityOverride
	}
	return ts.BarDuration()
}

// MetricOrigin returns BarDuration - EffectiveCapacity (0 unless pickup measure).
func (mm MeasureMeta) MetricOrigin(ts measure.TimeSignature) measure.Fraction {
	full := ts.BarDuration()
	eff := mm.EffectiveCapacity(ts)
	diff, err := full.Sub(eff)
	if err != nil {
		return measure.Fraction{Num: 0, Den: 1}
	}
	return diff
}

// IsPickup reports whether this measure carries an anacrusis capacity override.
func (mm MeasureMeta) IsPickup() bool {
	return mm.Index == 0 && mm.CapacityOverride != nil
}

// Clone returns a deep copy of MeasureMeta.
func (mm MeasureMeta) Clone() MeasureMeta {
	cp := mm
	if mm.TimeSignature != nil {
		ts := *mm.TimeSignature
		cp.TimeSignature = &ts
	}
	if mm.CapacityOverride != nil {
		co := *mm.CapacityOverride
		cp.CapacityOverride = &co
	}
	if mm.KeySignature != nil {
		ks := *mm.KeySignature
		cp.KeySignature = &ks
	}
	if mm.Tempo != nil {
		tp := *mm.Tempo
		cp.Tempo = &tp
	}
	cp.Volta = mm.Volta.Clone()
	return cp
}

// MaxVoicesPerStaff caps simultaneous polyphonic voices per measure on a single staff.
const MaxVoicesPerStaff = 4

// Measure holds the musical voices (1..MaxVoicesPerStaff) for one bar in a Staff.
type Measure struct {
	MeasureID NodeID       `json:"measureId"`
	Voices    []note.Voice `json:"voices"`
}

// PrimaryVoice returns voice 0 or ErrInvalidScore if empty.
func (m *Measure) PrimaryVoice() (*note.Voice, error) {
	if len(m.Voices) == 0 {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s has no voices", m.MeasureID))
	}
	return &m.Voices[0], nil
}

// FindVoice locates a voice by NodeID.
func (m *Measure) FindVoice(id NodeID) (*note.Voice, error) {
	for i := range m.Voices {
		if m.Voices[i].VoiceID == string(id) {
			return &m.Voices[i], nil
		}
	}
	return nil, NewDomainError(ErrInvalidTarget, fmt.Sprintf("voice %s not found in measure %s", id, m.MeasureID))
}

// Clone returns a deep copy of Measure.
func (m Measure) Clone() Measure {
	voices := make([]note.Voice, len(m.Voices))
	for i, v := range m.Voices {
		voices[i] = v.Clone()
	}
	return Measure{MeasureID: m.MeasureID, Voices: voices}
}

// Validate verifies measure ID, 1..MaxVoicesPerStaff voices, valid events, and exact bar capacity.
func (m Measure) Validate(capacity measure.Fraction) error {
	if err := m.MeasureID.Validate(); err != nil {
		return err
	}
	if len(m.Voices) == 0 || len(m.Voices) > MaxVoicesPerStaff {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s must have 1..%d voices, got %d", m.MeasureID, MaxVoicesPerStaff, len(m.Voices)))
	}
	for _, v := range m.Voices {
		if err := NodeID(v.VoiceID).Validate(); err != nil {
			return err
		}
		if len(v.Events) == 0 {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("voice %s has zero events", v.VoiceID))
		}
		for _, ev := range v.Events {
			if err := NodeID(ev.EventID).Validate(); err != nil {
				return err
			}
			if err := ev.Validate(); err != nil {
				return ToDomainError(err)
			}
		}
		total, err := v.TotalDuration()
		if err != nil {
			return ToDomainError(err)
		}
		if !total.Equal(capacity) {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s voice %s duration %s != capacity %s", m.MeasureID, v.VoiceID, total, capacity))
		}
		if err := validateVoiceTupletGroups(m.MeasureID, v); err != nil {
			return err
		}
	}
	return nil
}

func validateVoiceTupletGroups(mID NodeID, v note.Voice) error {
	closed := make(map[string]bool)
	activeID := ""
	var activeMeta *note.TupletMeta
	for _, ev := range v.Events {
		if ev.IsGrace() {
			continue
		}
		if ev.Tuplet == nil {
			if activeID != "" {
				closed[activeID] = true
				activeID = ""
				activeMeta = nil
			}
			continue
		}
		if ev.Tuplet.GroupID == activeID {
			if !activeMeta.SameRatio(ev.Tuplet) {
				return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s voice %s tuplet group %q has mismatched ratios", mID, v.VoiceID, activeID))
			}
			continue
		}
		if activeID != "" {
			closed[activeID] = true
		}
		if closed[ev.Tuplet.GroupID] {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s voice %s tuplet group %q is not contiguous", mID, v.VoiceID, ev.Tuplet.GroupID))
		}
		activeID = ev.Tuplet.GroupID
		activeMeta = ev.Tuplet
	}
	return nil
}

// Staff holds one staff of ordered Measures.
type Staff struct {
	StaffID  NodeID    `json:"staffId"`
	Clef     string    `json:"clef"`
	Measures []Measure `json:"measures"`
}

// DefaultOctave returns the clef-aware initial octave for pitch placement.
func (s Staff) DefaultOctave() int {
	return note.DefaultOctaveForClef(s.Clef)
}

// FindMeasure returns a pointer and index for the given MeasureID.
func (s *Staff) FindMeasure(id NodeID) (*Measure, int, bool) {
	for i := range s.Measures {
		if s.Measures[i].MeasureID == id {
			return &s.Measures[i], i, true
		}
	}
	return nil, -1, false
}

// Clone returns a deep copy of Staff.
func (s Staff) Clone() Staff {
	measures := make([]Measure, len(s.Measures))
	for i, m := range s.Measures {
		measures[i] = m.Clone()
	}
	return Staff{StaffID: s.StaffID, Clef: s.Clef, Measures: measures}
}

// Validate verifies StaffID and supported ClefKind.
func (s Staff) Validate() error {
	if err := s.StaffID.Validate(); err != nil {
		return err
	}
	if !ClefKind(s.Clef).IsValid() {
		return NewDomainError(ErrInvalidClef, fmt.Sprintf("unsupported clef %q", s.Clef))
	}
	return nil
}

// Part holds one musical part containing 1..2 staves.
type Part struct {
	PartID    NodeID             `json:"partId"`
	Name      string             `json:"name"`
	ShortName string             `json:"shortName"`
	Role      PartRole           `json:"role"`
	Transpose *PartTransposition `json:"transpose,omitempty"`
	Timbre    *PartTimbre        `json:"timbre,omitempty"`
	Staves    []Staff            `json:"staves"`
}

// IsVocal reports whether this part is an SATB vocal voice.
func (p Part) IsVocal() bool { return p.Role.IsVocal() }

// PrimaryStaff returns staff 0 or ErrInvalidScore if empty.
func (p *Part) PrimaryStaff() (*Staff, error) {
	if len(p.Staves) == 0 {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s has no staves", p.PartID))
	}
	return &p.Staves[0], nil
}

// FindStaff locates a staff within this part by StaffID.
func (p *Part) FindStaff(id NodeID) (*Staff, int, bool) {
	for i := range p.Staves {
		if p.Staves[i].StaffID == id {
			return &p.Staves[i], i, true
		}
	}
	return nil, -1, false
}

// Clone returns a deep copy of Part.
func (p Part) Clone() Part {
	staves := make([]Staff, len(p.Staves))
	for i, st := range p.Staves {
		staves[i] = st.Clone()
	}
	return Part{
		PartID:    p.PartID,
		Name:      p.Name,
		ShortName: p.ShortName,
		Role:      p.Role,
		Transpose: p.Transpose.Clone(),
		Timbre:    p.Timbre.Clone(),
		Staves:    staves,
	}
}

// Validate verifies PartID, Role, ShortName, and 1..2 valid staves.
func (p Part) Validate() error {
	if err := p.PartID.Validate(); err != nil {
		return err
	}
	if !p.Role.IsValid() {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s has invalid role %q", p.PartID, p.Role))
	}
	if p.Transpose != nil {
		if err := p.Transpose.Validate(); err != nil {
			return err
		}
	}
	if err := p.Timbre.Validate(); err != nil {
		return err
	}
	if len(p.Staves) < 1 || len(p.Staves) > 2 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s must have 1..2 staves, got %d", p.PartID, len(p.Staves)))
	}
	if p.Role == RolePiano && len(p.Staves) != 2 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("piano part %s must have 2 staves, got %d", p.PartID, len(p.Staves)))
	}
	for _, st := range p.Staves {
		if err := st.Validate(); err != nil {
			return err
		}
	}
	return nil
}
