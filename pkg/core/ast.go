package core

import "fmt"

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
func (s *Score) ActiveTimeSignature(measureIdx int) TimeSignature {
	if len(s.MeasureMap) == 0 {
		return TimeSignature{Beats: 4, BeatType: 4}
	}
	if measureIdx >= len(s.MeasureMap) {
		measureIdx = len(s.MeasureMap) - 1
	}
	for i := measureIdx; i >= 0; i-- {
		if s.MeasureMap[i].TimeSignature != nil {
			return *s.MeasureMap[i].TimeSignature
		}
	}
	return TimeSignature{Beats: 4, BeatType: 4}
}

// ActiveKeySignature resolves the effective KeySignature at measureIdx.
func (s *Score) ActiveKeySignature(measureIdx int) KeySignature {
	if len(s.MeasureMap) == 0 {
		return KeySignature{Fifths: 0, Mode: "major"}
	}
	if measureIdx >= len(s.MeasureMap) {
		measureIdx = len(s.MeasureMap) - 1
	}
	for i := measureIdx; i >= 0; i-- {
		if s.MeasureMap[i].KeySignature != nil {
			return *s.MeasureMap[i].KeySignature
		}
	}
	return KeySignature{Fifths: 0, Mode: "major"}
}

// ActiveTempo resolves the effective Tempo at measureIdx.
func (s *Score) ActiveTempo(measureIdx int) Tempo {
	if len(s.MeasureMap) == 0 {
		return Tempo{BeatUnit: Fraction{Num: 1, Den: 4}, BPM: 120}
	}
	if measureIdx >= len(s.MeasureMap) {
		measureIdx = len(s.MeasureMap) - 1
	}
	for i := measureIdx; i >= 0; i-- {
		if s.MeasureMap[i].Tempo != nil {
			return *s.MeasureMap[i].Tempo
		}
	}
	return Tempo{BeatUnit: Fraction{Num: 1, Den: 4}, BPM: 120}
}

// EffectiveCapacity returns the exact rational capacity of measureIdx.
func (s *Score) EffectiveCapacity(measureIdx int) Fraction {
	if measureIdx < 0 || measureIdx >= len(s.MeasureMap) {
		return Fraction{Num: 0, Den: 1}
	}
	return s.MeasureMap[measureIdx].EffectiveCapacity(s.ActiveTimeSignature(measureIdx))
}

// MetricOrigin returns BarDuration - EffectiveCapacity for measureIdx.
func (s *Score) MetricOrigin(measureIdx int) Fraction {
	if measureIdx < 0 || measureIdx >= len(s.MeasureMap) {
		return Fraction{Num: 0, Den: 1}
	}
	return s.MeasureMap[measureIdx].MetricOrigin(s.ActiveTimeSignature(measureIdx))
}

// Validate checks the full ScoreInvariantSpec on s.
func (s *Score) Validate() error {
	return NewScoreInvariantSpec().IsSatisfiedBy(s)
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

// ScoreConfig configures ScoreFactory.NewScoreWithConfig.
type ScoreConfig struct {
	Title          string
	Composer       string
	Measures       int
	TimeSignature  TimeSignature
	PickupDuration *Fraction
	KeySignature   KeySignature
	Tempo          Tempo
}

// Normalized fills zero-valued config fields with canonical defaults.
func (c ScoreConfig) Normalized() ScoreConfig {
	if c.Measures <= 0 {
		c.Measures = 4
	}
	if c.TimeSignature.Beats <= 0 || c.TimeSignature.BeatType <= 0 {
		c.TimeSignature = TimeSignature{Beats: 4, BeatType: 4}
	}
	if c.KeySignature.Mode == "" {
		c.KeySignature.Mode = "major"
	}
	if c.Tempo.BPM == 0 {
		c.Tempo = Tempo{BeatUnit: Fraction{Num: 1, Den: 4}, BPM: 120}
	}
	if c.Tempo.BeatUnit.Den == 0 {
		c.Tempo.BeatUnit = Fraction{Num: 1, Den: 4}
	}
	return c
}

// ScoreFactory constructs invariant-valid initial Score aggregates.
type ScoreFactory struct{}

// NewDefaultScore creates the canonical 4-bar 4/4 C-major 120 BPM score (NextID=15).
func (f ScoreFactory) NewDefaultScore() *Score {
	return f.NewScoreWithConfig(ScoreConfig{
		Measures:      4,
		TimeSignature: TimeSignature{Beats: 4, BeatType: 4},
		KeySignature:  KeySignature{Fifths: 0, Mode: "major"},
		Tempo:         Tempo{BeatUnit: Fraction{Num: 1, Den: 4}, BPM: 120},
	})
}

// NewScoreWithConfig constructs a valid score with canonical auto-rest decomposition.
func (f ScoreFactory) NewScoreWithConfig(cfg ScoreConfig) *Score {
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

	decomposer := NewRestDecomposer()
	measures := make([]Measure, c.Measures)
	for i := 0; i < c.Measures; i++ {
		cap := s.EffectiveCapacity(i)
		origin := s.MetricOrigin(i)
		restDurs := decomposer.Decompose(c.TimeSignature, origin, cap, Fraction{Num: 0, Den: 1}, cap)
		events := make([]Event, len(restDurs))
		for j, d := range restDurs {
			events[j] = Event{
				EventID:  s.MintID(PrefixEvent),
				Kind:     KindRest,
				Duration: d,
			}
		}
		measures[i] = Measure{
			MeasureID: measureIDs[i],
			Voices: []Voice{{
				VoiceID: voiceIDs[i],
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
