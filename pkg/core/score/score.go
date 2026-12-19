package score

import (
	"fmt"
	"math/big"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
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

// Tempo maps whole-note beat fractions to wall-clock seconds.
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

// BeatToSeconds converts an exact whole-note beat offset to seconds via GCD-reduced math/big.Rat.
func (t Tempo) BeatToSeconds(beat measure.Fraction) float64 {
	if beat.IsZero() || t.BPM <= 0 || t.BeatUnit.Num <= 0 {
		return 0
	}
	var beatRat, unitFactor, sec big.Rat
	beatRat.SetFrac64(beat.Num, beat.Den)
	unitFactor.SetFrac64(60*t.BeatUnit.Den, int64(t.BPM)*t.BeatUnit.Num)
	sec.Mul(&beatRat, &unitFactor)
	f, _ := sec.Float64()
	return f
}

// MeasureMeta holds timeline properties for a measure in Score.MeasureMap.
type MeasureMeta struct {
	MeasureID        NodeID                 `json:"measureId"`
	Index            int                    `json:"index"`
	TimeSignature    *measure.TimeSignature `json:"timeSignature,omitempty"`
	CapacityOverride *measure.Fraction      `json:"capacityOverride,omitempty"`
	KeySignature     *note.KeySignature     `json:"keySignature,omitempty"`
	Tempo            *Tempo                 `json:"tempo,omitempty"`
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
	return cp
}

// Measure holds the musical voices for one bar in a Staff.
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
	return Measure{
		MeasureID: m.MeasureID,
		Voices:    voices,
	}
}

// Validate verifies measure ID, non-empty voices, valid events, and exact bar capacity.
func (m Measure) Validate(capacity measure.Fraction) error {
	if err := m.MeasureID.Validate(); err != nil {
		return err
	}
	if len(m.Voices) == 0 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %s has zero voices", m.MeasureID))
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

// Score is the Aggregate Root owning canonical musical state and monotonic NextID.
type Score struct {
	SchemaVersion string        `json:"schemaVersion"`
	NextID        uint64        `json:"nextId"`
	Metadata      Metadata      `json:"metadata"`
	MeasureMap    []MeasureMeta `json:"measureMap"`
	Parts         []Part        `json:"parts"`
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

// ResolveNearestOctave scans backward across rests and barlines to pick the unique
// minimum-distance octave for step in the active key signature, clamped to [C3..C7].
func (s *Score) ResolveNearestOctave(measureIdx int, offset measure.Fraction, step note.PitchStep) note.Pitch {
	var prev *note.Pitch
	measures := s.Parts[0].Staves[0].Measures
	if measureIdx >= 0 && measureIdx < len(measures) {
		if p, ok := measures[measureIdx].Voices[0].LastNoteBefore(offset); ok {
			prev = &p
		}
	}
	startPrev := measureIdx - 1
	if startPrev >= len(measures) {
		startPrev = len(measures) - 1
	}
	for i := startPrev; prev == nil && i >= 0; i-- {
		pv := measures[i].Voices[0]
		if cap, err := pv.TotalDuration(); err == nil {
			if p, ok := pv.LastNoteBefore(cap); ok {
				prev = &p
			}
		}
	}
	return note.NearestOctave(prev, step, s.ActiveKeySignature(measureIdx))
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
	return &Score{
		SchemaVersion: s.SchemaVersion,
		NextID:        s.NextID,
		Metadata:      s.Metadata,
		MeasureMap:    mm,
		Parts:         parts,
	}
}

// Config configures New to construct an invariant-valid initial Score.
type Config struct {
	Title          string
	Composer       string
	Measures       int
	TimeSignature  measure.TimeSignature
	PickupDuration *measure.Fraction
	KeySignature   note.KeySignature
	Tempo          Tempo
}

// Normalized fills zero-valued config fields with canonical defaults.
func (c Config) Normalized() Config {
	if c.Measures <= 0 {
		c.Measures = 4
	}
	if c.TimeSignature.Beats <= 0 || c.TimeSignature.BeatType <= 0 {
		c.TimeSignature = measure.TimeSignature{Beats: 4, BeatType: 4}
	}
	if c.KeySignature.Mode == "" {
		c.KeySignature.Mode = "major"
	}
	if c.Tempo.BPM == 0 {
		c.Tempo = Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: 120}
	}
	if c.Tempo.BeatUnit.Den == 0 {
		c.Tempo.BeatUnit = measure.Fraction{Num: 1, Den: 4}
	}
	return c
}

// NewDefault creates the canonical 4-bar 4/4 C-major 120 BPM score (NextID=15).
func NewDefault() *Score {
	return New(Config{
		Measures:      4,
		TimeSignature: measure.TimeSignature{Beats: 4, BeatType: 4},
		KeySignature:  note.KeySignature{Fifths: 0, Mode: "major"},
		Tempo:         Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: 120},
	})
}

// New constructs an invariant-valid Score with canonical auto-rest decomposition.
func New(cfg Config) *Score {
	c := cfg.Normalized()
	s := &Score{
		SchemaVersion: "1.0",
		NextID:        1,
		Metadata:      Metadata{Title: c.Title, Composer: c.Composer},
		MeasureMap:    make([]MeasureMeta, c.Measures),
	}

	measureIDs := make([]NodeID, c.Measures)
	for i := 0; i < c.Measures; i++ {
		measureIDs[i] = s.MintID(PrefixMeasure)
		meta := MeasureMeta{
			MeasureID: measureIDs[i],
			Index:     i,
		}
		if i == 0 {
			ts := c.TimeSignature
			ks := c.KeySignature
			tp := c.Tempo
			meta.TimeSignature = &ts
			meta.KeySignature = &ks
			meta.Tempo = &tp
			if c.PickupDuration != nil {
				p := *c.PickupDuration
				meta.CapacityOverride = &p
			}
		}
		s.MeasureMap[i] = meta
	}

	partID := s.MintID(PrefixPart)
	staffID := s.MintID(PrefixStaff)

	voiceIDs := make([]NodeID, c.Measures)
	for i := 0; i < c.Measures; i++ {
		voiceIDs[i] = s.MintID(PrefixVoice)
	}

	measures := make([]Measure, c.Measures)
	for i := 0; i < c.Measures; i++ {
		cap := s.EffectiveCapacity(i)
		origin := s.MetricOrigin(i)
		restDurs := measure.DecomposeRests(c.TimeSignature, origin, cap, measure.Fraction{Num: 0, Den: 1}, cap)
		events := make([]note.Event, len(restDurs))
		for j, d := range restDurs {
			events[j] = note.Event{
				EventID:  string(s.MintID(PrefixEvent)),
				Kind:     note.KindRest,
				Duration: d,
			}
		}
		measures[i] = Measure{
			MeasureID: measureIDs[i],
			Voices: []note.Voice{{
				VoiceID: string(voiceIDs[i]),
				Events:  events,
			}},
		}
	}

	s.Parts = []Part{{
		PartID: partID,
		Name:   "Melody",
		Staves: []Staff{{
			StaffID:  staffID,
			Clef:     "treble",
			Measures: measures,
		}},
	}}
	return s
}
