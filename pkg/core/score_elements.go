package core

import "fmt"

// MeasureMeta holds timeline properties for a measure in Score.MeasureMap.
type MeasureMeta struct {
	MeasureID        NodeID         `json:"measureId"`
	Index            int            `json:"index"`
	TimeSignature    *TimeSignature `json:"timeSignature,omitempty"`
	CapacityOverride *Fraction      `json:"capacityOverride,omitempty"`
	KeySignature     *KeySignature  `json:"keySignature,omitempty"`
	Tempo            *Tempo         `json:"tempo,omitempty"`
}

// EffectiveCapacity returns CapacityOverride when set on measure 0, else ts.BarDuration().
func (mm MeasureMeta) EffectiveCapacity(ts TimeSignature) Fraction {
	if mm.Index == 0 && mm.CapacityOverride != nil {
		return *mm.CapacityOverride
	}
	return ts.BarDuration()
}

// MetricOrigin returns BarDuration - EffectiveCapacity (0 unless pickup measure).
func (mm MeasureMeta) MetricOrigin(ts TimeSignature) Fraction {
	full := ts.BarDuration()
	eff := mm.EffectiveCapacity(ts)
	diff, err := full.Sub(eff)
	if err != nil {
		return Fraction{Num: 0, Den: 1}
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
	return cp
}

// Event represents a single note or rest in a Voice.
type Event struct {
	EventID  NodeID    `json:"eventId"`
	Kind     EventKind `json:"kind"`
	Duration Fraction  `json:"duration"`
	Pitch    *Pitch    `json:"pitch,omitempty"`
}

// IsNote reports whether e is a pitched note.
func (e Event) IsNote() bool {
	return e.Kind == KindNote
}

// IsRest reports whether e is a rest.
func (e Event) IsRest() bool {
	return e.Kind == KindRest
}

// Validate checks event ID, positive reduced duration, kind, and pitch invariant.
func (e Event) Validate() error {
	if err := e.EventID.Validate(); err != nil {
		return err
	}
	if err := e.Duration.Validate(); err != nil {
		return err
	}
	if !e.Duration.IsPositive() {
		return NewDomainError(ErrInvalidDuration, fmt.Sprintf("event %s duration must be positive", e.EventID))
	}
	switch e.Kind {
	case KindNote:
		if e.Pitch == nil {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("note event %s missing pitch", e.EventID))
		}
		if err := e.Pitch.Validate(); err != nil {
			return err
		}
	case KindRest:
		if e.Pitch != nil {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("rest event %s cannot carry pitch", e.EventID))
		}
	default:
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("unknown event kind %q", e.Kind))
	}
	return nil
}

// WithPitch returns a copy of e with pitch p (for notes only).
func (e Event) WithPitch(p Pitch) (Event, error) {
	if !e.IsNote() {
		return Event{}, NewDomainError(ErrInvalidTarget, "cannot set pitch on a rest event")
	}
	if err := p.Validate(); err != nil {
		return Event{}, err
	}
	cp := e.Clone()
	cp.Pitch = &p
	return cp, nil
}

// WithDuration returns a copy of e with positive reduced duration d.
func (e Event) WithDuration(d Fraction) (Event, error) {
	if err := d.Validate(); err != nil {
		return Event{}, err
	}
	if !d.IsPositive() {
		return Event{}, NewDomainError(ErrInvalidDuration, "event duration must be positive")
	}
	cp := e.Clone()
	cp.Duration = d
	return cp, nil
}

// Clone returns a deep copy of Event.
func (e Event) Clone() Event {
	cp := e
	if e.Pitch != nil {
		p := *e.Pitch
		cp.Pitch = &p
	}
	return cp
}

// Voice holds a sequence of non-overlapping Events filling one measure.
type Voice struct {
	VoiceID NodeID  `json:"voiceId"`
	Events  []Event `json:"events"`
}

// TotalDuration sums all event durations in exact rational arithmetic.
func (v Voice) TotalDuration() (Fraction, error) {
	sum := Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		var err error
		sum, err = sum.Add(ev.Duration)
		if err != nil {
			return Fraction{}, err
		}
	}
	return sum, nil
}

// OffsetOf returns the rational start offset and slice index of target event id.
func (v Voice) OffsetOf(id NodeID) (Fraction, int, bool) {
	cur := Fraction{Num: 0, Den: 1}
	for i, ev := range v.Events {
		if ev.EventID == id {
			return cur, i, true
		}
		next, err := cur.Add(ev.Duration)
		if err != nil {
			return Fraction{}, -1, false
		}
		cur = next
	}
	return Fraction{}, -1, false
}

// HasNotesPast reports whether any pitched note extends strictly past limit.
func (v Voice) HasNotesPast(limit Fraction) (bool, Fraction, Event) {
	cur := Fraction{Num: 0, Den: 1}
	for _, ev := range v.Events {
		end, err := cur.Add(ev.Duration)
		if err != nil {
			return true, cur, ev
		}
		if ev.IsNote() && end.Cmp(limit) > 0 {
			return true, cur, ev
		}
		cur = end
	}
	return false, Fraction{Num: 0, Den: 1}, Event{}
}

// LastNoteBefore returns the pitch of the latest Note starting strictly before offset.
func (v Voice) LastNoteBefore(offset Fraction) (Pitch, bool) {
	cur := Fraction{Num: 0, Den: 1}
	var last Pitch
	found := false
	for _, ev := range v.Events {
		if cur.Cmp(offset) >= 0 {
			break
		}
		if ev.IsNote() && ev.Pitch != nil {
			last = *ev.Pitch
			found = true
		}
		next, err := cur.Add(ev.Duration)
		if err != nil {
			break
		}
		cur = next
	}
	return last, found
}

// Clone returns a deep copy of Voice.
func (v Voice) Clone() Voice {
	events := make([]Event, len(v.Events))
	for i, ev := range v.Events {
		events[i] = ev.Clone()
	}
	return Voice{
		VoiceID: v.VoiceID,
		Events:  events,
	}
}

// Measure holds the musical voices for one bar in a Staff.
type Measure struct {
	MeasureID NodeID  `json:"measureId"`
	Voices    []Voice `json:"voices"`
}

// PrimaryVoice returns voice 0 or ErrInvalidScore if empty.
func (m *Measure) PrimaryVoice() (*Voice, error) {
	if len(m.Voices) == 0 {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s has no voices", m.MeasureID))
	}
	return &m.Voices[0], nil
}

// FindVoice locates a voice by NodeID.
func (m *Measure) FindVoice(id NodeID) (*Voice, error) {
	for i := range m.Voices {
		if m.Voices[i].VoiceID == id {
			return &m.Voices[i], nil
		}
	}
	return nil, NewDomainError(ErrInvalidTarget, fmt.Sprintf("voice %s not found in measure %s", id, m.MeasureID))
}

// Clone returns a deep copy of Measure.
func (m Measure) Clone() Measure {
	voices := make([]Voice, len(m.Voices))
	for i, v := range m.Voices {
		voices[i] = v.Clone()
	}
	return Measure{
		MeasureID: m.MeasureID,
		Voices:    voices,
	}
}

// Validate verifies measure ID, non-empty voices, valid events, and exact bar capacity.
func (m Measure) Validate(capacity Fraction) error {
	if err := m.MeasureID.Validate(); err != nil {
		return err
	}
	if len(m.Voices) == 0 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s has zero voices", m.MeasureID))
	}
	for _, v := range m.Voices {
		if err := v.VoiceID.Validate(); err != nil {
			return err
		}
		if len(v.Events) == 0 {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("voice %s has zero events", v.VoiceID))
		}
		for _, ev := range v.Events {
			if err := ev.Validate(); err != nil {
				return err
			}
		}
		total, err := v.TotalDuration()
		if err != nil {
			return err
		}
		if !total.Equal(capacity) {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s voice %s duration %s != capacity %s", m.MeasureID, v.VoiceID, total, capacity))
		}
	}
	return nil
}

// Staff holds one staff of ordered Measures.
type Staff struct {
	StaffID  NodeID    `json:"staffId"`
	Clef     string    `json:"clef"`
	Measures []Measure `json:"measures"`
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
	return Staff{
		StaffID:  s.StaffID,
		Clef:     s.Clef,
		Measures: measures,
	}
}

// Validate verifies StaffID and clef.
func (s Staff) Validate() error {
	if err := s.StaffID.Validate(); err != nil {
		return err
	}
	if s.Clef != "treble" {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("unsupported clef %q", s.Clef))
	}
	return nil
}

// Part holds one musical part containing one or more staves.
type Part struct {
	PartID NodeID  `json:"partId"`
	Name   string  `json:"name"`
	Staves []Staff `json:"staves"`
}

// PrimaryStaff returns staff 0 or ErrInvalidScore if empty.
func (p *Part) PrimaryStaff() (*Staff, error) {
	if len(p.Staves) == 0 {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s has no staves", p.PartID))
	}
	return &p.Staves[0], nil
}

// Clone returns a deep copy of Part.
func (p Part) Clone() Part {
	staves := make([]Staff, len(p.Staves))
	for i, st := range p.Staves {
		staves[i] = st.Clone()
	}
	return Part{
		PartID: p.PartID,
		Name:   p.Name,
		Staves: staves,
	}
}

// Validate verifies PartID and staff presence.
func (p Part) Validate() error {
	if err := p.PartID.Validate(); err != nil {
		return err
	}
	if len(p.Staves) == 0 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s has no staves", p.PartID))
	}
	for _, st := range p.Staves {
		if err := st.Validate(); err != nil {
			return err
		}
	}
	return nil
}
