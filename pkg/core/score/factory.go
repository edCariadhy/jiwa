package score

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// Config configures ScoreFactory to construct an invariant-valid initial Score.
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

type partTemplate struct {
	name      string
	shortName string
	role      PartRole
	clefs     []string
	transpose *PartTransposition
}

// ScoreFactory constructs invariant-valid v2.0 scores and ensemble presets.
type ScoreFactory struct{}

// NewDefault creates the canonical 4-bar 4/4 C-major 120 BPM single-melody v2.0 score.
func (ScoreFactory) NewDefault() *Score { return NewDefault() }

// New creates a single-melody v2.0 score from cfg.
func (ScoreFactory) New(cfg Config) *Score { return New(cfg) }

// NewPreset creates a v2.0 score for the specified EnsemblePreset.
func (ScoreFactory) NewPreset(preset EnsemblePreset, cfg Config) (*Score, error) {
	return NewPreset(preset, cfg)
}

// NewDefault creates the canonical 4-bar 4/4 C-major 120 BPM single-melody v2.0 score.
func NewDefault() *Score {
	return New(Config{
		Measures:      4,
		TimeSignature: measure.TimeSignature{Beats: 4, BeatType: 4},
		KeySignature:  note.KeySignature{Fifths: 0, Mode: "major"},
		Tempo:         Tempo{BeatUnit: measure.Fraction{Num: 1, Den: 4}, BPM: 120},
	})
}

// New constructs an invariant-valid single-melody v2.0 Score.
func New(cfg Config) *Score {
	s, _ := NewPreset(PresetSingleMelody, cfg)
	return s
}

// NewPreset constructs an invariant-valid v2.0 Score for PresetSATBChoir, PresetSATBPiano, or PresetSingleMelody.
func NewPreset(preset EnsemblePreset, cfg Config) (*Score, error) {
	templates, err := presetTemplates(preset)
	if err != nil {
		return nil, err
	}
	c := cfg.Normalized()
	s := &Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      Metadata{Title: c.Title, Composer: c.Composer},
		MeasureMap:    make([]MeasureMeta, c.Measures),
		Spans:         []Span{},
	}

	measureIDs := make([]NodeID, c.Measures)
	for i := 0; i < c.Measures; i++ {
		measureIDs[i] = s.MintID(PrefixMeasure)
		meta := MeasureMeta{MeasureID: measureIDs[i], Index: i}
		if i == 0 {
			ts, ks, tp := c.TimeSignature, c.KeySignature, c.Tempo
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

	s.Parts = make([]Part, 0, len(templates))
	for _, tmpl := range templates {
		p := Part{
			PartID:    s.MintID(PrefixPart),
			Name:      tmpl.name,
			ShortName: tmpl.shortName,
			Role:      tmpl.role,
			Transpose: tmpl.transpose.Clone(),
			Staves:    make([]Staff, 0, len(tmpl.clefs)),
		}
		for _, clef := range tmpl.clefs {
			st := Staff{
				StaffID:  s.MintID(PrefixStaff),
				Clef:     clef,
				Measures: make([]Measure, c.Measures),
			}
			for i := 0; i < c.Measures; i++ {
				vID := s.MintID(PrefixVoice)
				cap := s.EffectiveCapacity(i)
				origin := s.MetricOrigin(i)
				restDurs := note.DecomposeRests(c.TimeSignature, origin, cap, measure.Fraction{Num: 0, Den: 1}, cap)
				events := make([]note.Event, len(restDurs))
				for j, d := range restDurs {
					events[j] = note.NewRest(string(s.MintID(PrefixEvent)), d)
				}
				st.Measures[i] = Measure{
					MeasureID: measureIDs[i],
					Voices:    []note.Voice{{VoiceID: string(vID), Events: events}},
				}
			}
			p.Staves = append(p.Staves, st)
		}
		s.Parts = append(s.Parts, p)
	}
	return s, nil
}

func presetTemplates(preset EnsemblePreset) ([]partTemplate, error) {
	switch preset {
	case PresetSingleMelody, "":
		return []partTemplate{
			{name: "Melody", shortName: "Mel", role: RoleMelody, clefs: []string{string(ClefTreble)}},
		}, nil
	case PresetSATBChoir:
		return []partTemplate{
			{name: "Soprano", shortName: "S", role: RoleSoprano, clefs: []string{string(ClefTreble)}},
			{name: "Alto", shortName: "A", role: RoleAlto, clefs: []string{string(ClefTreble)}},
			{name: "Tenor", shortName: "T", role: RoleTenor, clefs: []string{string(ClefTreble8vb)}},
			{name: "Bass", shortName: "B", role: RoleBass, clefs: []string{string(ClefBass)}},
		}, nil
	case PresetSSAATTBBChoir:
		return []partTemplate{
			{name: "Soprano 1", shortName: "S1", role: RoleSoprano, clefs: []string{string(ClefTreble)}},
			{name: "Soprano 2", shortName: "S2", role: RoleSoprano, clefs: []string{string(ClefTreble)}},
			{name: "Alto 1", shortName: "A1", role: RoleAlto, clefs: []string{string(ClefTreble)}},
			{name: "Alto 2", shortName: "A2", role: RoleAlto, clefs: []string{string(ClefTreble)}},
			{name: "Tenor 1", shortName: "T1", role: RoleTenor, clefs: []string{string(ClefTreble8vb)}},
			{name: "Tenor 2", shortName: "T2", role: RoleTenor, clefs: []string{string(ClefTreble8vb)}},
			{name: "Bass 1", shortName: "B1", role: RoleBass, clefs: []string{string(ClefBass)}},
			{name: "Bass 2", shortName: "B2", role: RoleBass, clefs: []string{string(ClefBass)}},
		}, nil
	case PresetSATBPiano:
		return []partTemplate{
			{name: "Soprano", shortName: "S", role: RoleSoprano, clefs: []string{string(ClefTreble)}},
			{name: "Alto", shortName: "A", role: RoleAlto, clefs: []string{string(ClefTreble)}},
			{name: "Tenor", shortName: "T", role: RoleTenor, clefs: []string{string(ClefTreble8vb)}},
			{name: "Bass", shortName: "B", role: RoleBass, clefs: []string{string(ClefBass)}},
			{name: "Piano", shortName: "Pno", role: RolePiano, clefs: []string{string(ClefTreble), string(ClefBass)}},
		}, nil
	case PresetStringQuartet:
		return []partTemplate{
			{name: "Violin I", shortName: "Vln I", role: RoleViolin, clefs: []string{string(ClefTreble)}},
			{name: "Violin II", shortName: "Vln II", role: RoleViolin, clefs: []string{string(ClefTreble)}},
			{name: "Viola", shortName: "Vla", role: RoleViola, clefs: []string{string(ClefAlto)}},
			{name: "Cello", shortName: "Vc", role: RoleCello, clefs: []string{string(ClefBass)}},
		}, nil
	case PresetClarinetPiano:
		return []partTemplate{
			{name: "Bb Clarinet", shortName: "Cl", role: RoleClarinet, clefs: []string{string(ClefTreble)}, transpose: &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}},
			{name: "Piano", shortName: "Pno", role: RolePiano, clefs: []string{string(ClefTreble), string(ClefBass)}},
		}, nil
	default:
		return nil, NewDomainError(ErrInvalidTarget, "unknown ensemble preset")
	}
}
