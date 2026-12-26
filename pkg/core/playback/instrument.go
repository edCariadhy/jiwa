package playback

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	minSoundingMIDI      = 21
	maxSoundingMIDI      = 108
	minTimbreMIDIProgram = 1
	maxTimbreMIDIProgram = 128
)

// PartTimbrePlan carries fully resolved integer timbre parameters for one Score Part.
type PartTimbrePlan struct {
	PartID              string               `json:"partId"`
	PresetID            score.TimbrePresetID `json:"presetId"`
	BasePresetID        score.TimbrePresetID `json:"basePresetId"`
	Instrument          InstrumentKind       `json:"instrument"`
	MIDIProgram         int                  `json:"midiProgram"`
	BrightnessPct       int                  `json:"brightnessPct"`
	AttackMs            int                  `json:"attackMs"`
	ReleaseMs           int                  `json:"releaseMs"`
	VibratoDepthCents   int                  `json:"vibratoDepthCents"`
	VibratoRateTenthsHz int                  `json:"vibratoRateTenthsHz"`
	WarmthPct           int                  `json:"warmthPct"`
	VowelMorphPct       int                  `json:"vowelMorphPct"`
}

// Validate checks required IDs, instrument family membership, GM program, and shaping bounds.
func (pt PartTimbrePlan) Validate() error {
	if pt.PartID == "" {
		return score.NewDomainError(score.ErrInvalidScore, "partTimbre partId must not be empty")
	}
	if pt.PresetID == "" {
		return score.NewDomainError(score.ErrInvalidScore, "partTimbre presetId must not be empty")
	}
	if pt.BasePresetID == "" {
		return score.NewDomainError(score.ErrInvalidScore, "partTimbre basePresetId must not be empty")
	}
	if !pt.Instrument.IsValid() {
		return score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("invalid partTimbre instrument %q", pt.Instrument))
	}
	checks := []struct {
		field string
		val   int
		minV  int
		maxV  int
	}{
		{"midiProgram", pt.MIDIProgram, minTimbreMIDIProgram, maxTimbreMIDIProgram},
		{"brightnessPct", pt.BrightnessPct, score.MinTimbreBrightnessPct, score.MaxTimbreBrightnessPct},
		{"attackMs", pt.AttackMs, score.MinTimbreAttackMs, score.MaxTimbreAttackMs},
		{"releaseMs", pt.ReleaseMs, score.MinTimbreReleaseMs, score.MaxTimbreReleaseMs},
		{"vibratoDepthCents", pt.VibratoDepthCents, score.MinTimbreVibratoDepthCents, score.MaxTimbreVibratoDepthCents},
		{"vibratoRateTenthsHz", pt.VibratoRateTenthsHz, score.MinTimbreVibratoRateTenthsHz, score.MaxTimbreVibratoRateTenthsHz},
		{"warmthPct", pt.WarmthPct, score.MinTimbreWarmthPct, score.MaxTimbreWarmthPct},
		{"vowelMorphPct", pt.VowelMorphPct, score.MinTimbreVowelMorphPct, score.MaxTimbreVowelMorphPct},
	}
	for _, c := range checks {
		if err := validateTimbreIntRange(c.field, c.val, c.minV, c.maxV); err != nil {
			return err
		}
	}
	return nil
}

// HasVibrato reports whether both vibrato depth and rate are positive.
func (pt PartTimbrePlan) HasVibrato() bool {
	return pt.VibratoDepthCents > 0 && pt.VibratoRateTenthsHz > 0
}

func validateTimbreIntRange(field string, val, minV, maxV int) error {
	if val < minV || val > maxV {
		return score.NewDomainError(
			score.ErrOutOfRange,
			fmt.Sprintf("timbre %s %d out of range [%d..%d]", field, val, minV, maxV),
		)
	}
	return nil
}

// partSoundProfile caches the resolved playback instrument family and sounding semitone offset.
type partSoundProfile struct {
	instrument InstrumentKind
	semitones  int
}

func newPartSoundProfile(p score.Part, customTimbres []score.CustomTimbrePreset) (partSoundProfile, PartTimbrePlan, error) {
	resolved, err := score.ResolvePartTimbre(p, customTimbres)
	if err != nil {
		return partSoundProfile{}, PartTimbrePlan{}, err
	}
	inst := InstrumentKind(resolved.InstrumentFamily)
	if !inst.IsValid() {
		inst = instrumentForRole(p.Role)
	}
	profile := partSoundProfile{
		instrument: inst,
		semitones:  p.Transpose.Semitones(),
	}
	planEntry := PartTimbrePlan{
		PartID:              string(p.PartID),
		PresetID:            resolved.PresetID,
		BasePresetID:        resolved.BasePresetID,
		Instrument:          inst,
		MIDIProgram:         resolved.MIDIProgram,
		BrightnessPct:       resolved.BrightnessPct,
		AttackMs:            resolved.AttackMs,
		ReleaseMs:           resolved.ReleaseMs,
		VibratoDepthCents:   resolved.VibratoDepthCents,
		VibratoRateTenthsHz: resolved.VibratoRateTenthsHz,
		WarmthPct:           resolved.WarmthPct,
		VowelMorphPct:       resolved.VowelMorphPct,
	}
	if err := planEntry.Validate(); err != nil {
		return partSoundProfile{}, PartTimbrePlan{}, err
	}
	return profile, planEntry, nil
}

func buildPartTimbreProfiles(parts []score.Part, customTimbres []score.CustomTimbrePreset) ([]partSoundProfile, []PartTimbrePlan, error) {
	profiles := make([]partSoundProfile, len(parts))
	timbres := make([]PartTimbrePlan, len(parts))
	for i, p := range parts {
		prof, entry, err := newPartSoundProfile(p, customTimbres)
		if err != nil {
			return nil, nil, err
		}
		profiles[i] = prof
		timbres[i] = entry
	}
	return profiles, timbres, nil
}

func (ps partSoundProfile) isTransposed() bool {
	return ps.semitones != 0
}

func (ps partSoundProfile) soundingMIDI(writtenMIDI int) int {
	shifted := writtenMIDI + ps.semitones
	if shifted < minSoundingMIDI {
		return minSoundingMIDI
	}
	if shifted > maxSoundingMIDI {
		return maxSoundingMIDI
	}
	return shifted
}

func instrumentForRole(role score.PartRole) InstrumentKind {
	switch role {
	case score.RolePiano:
		return InstrumentPiano
	case score.RoleViolin, score.RoleViola, score.RoleCello:
		return InstrumentStrings
	case score.RoleClarinet:
		return InstrumentWoodwind
	case score.RoleHorn:
		return InstrumentBrass
	case score.RoleOrgan:
		return InstrumentOrgan
	default:
		return InstrumentVocal
	}
}
