package playback

import "github.com/jiwa/jiwa/pkg/core/score"

const (
	minSoundingMIDI = 21
	maxSoundingMIDI = 108
)

// partSoundProfile caches the resolved playback instrument family and sounding semitone offset.
type partSoundProfile struct {
	instrument InstrumentKind
	semitones  int
}

func newPartSoundProfile(p score.Part) partSoundProfile {
	return partSoundProfile{
		instrument: instrumentForRole(p.Role),
		semitones:  p.Transpose.Semitones(),
	}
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
