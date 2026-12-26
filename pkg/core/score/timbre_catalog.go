package score

import "fmt"

// TimbrePresetSpec is an immutable canonical entry in the 14-preset built-in catalog.
type TimbrePresetSpec struct {
	ID                  TimbrePresetID
	DisplayName         string
	InstrumentFamily    string // "vocal" | "piano" | "strings" | "woodwind" | "brass" | "organ"
	MIDIProgram         int    // GM 1..128
	BrightnessPct       int
	AttackMs            int
	ReleaseMs           int
	VibratoDepthCents   int
	VibratoRateTenthsHz int
	WarmthPct           int
	VowelMorphPct       int
}

// ToResolved seeds a ResolvedTimbre from this built-in preset specification.
func (s TimbrePresetSpec) ToResolved(presetID TimbrePresetID) ResolvedTimbre {
	return ResolvedTimbre{
		PresetID:            presetID,
		BasePresetID:        s.ID,
		InstrumentFamily:    s.InstrumentFamily,
		MIDIProgram:         s.MIDIProgram,
		BrightnessPct:       s.BrightnessPct,
		AttackMs:            s.AttackMs,
		ReleaseMs:           s.ReleaseMs,
		VibratoDepthCents:   s.VibratoDepthCents,
		VibratoRateTenthsHz: s.VibratoRateTenthsHz,
		WarmthPct:           s.WarmthPct,
		VowelMorphPct:       s.VowelMorphPct,
	}
}

// ResolvedTimbre holds effective merged integer timbre parameters for a Part.
type ResolvedTimbre struct {
	PresetID            TimbrePresetID
	BasePresetID        TimbrePresetID
	InstrumentFamily    string
	MIDIProgram         int
	BrightnessPct       int
	AttackMs            int
	ReleaseMs           int
	VibratoDepthCents   int
	VibratoRateTenthsHz int
	WarmthPct           int
	VowelMorphPct       int
}

// ApplyShape overlays every non-nil integer field from shape onto a value copy of r.
func (r ResolvedTimbre) ApplyShape(shape *TimbreShape) ResolvedTimbre {
	if shape == nil {
		return r
	}
	if shape.BrightnessPct != nil {
		r.BrightnessPct = *shape.BrightnessPct
	}
	if shape.AttackMs != nil {
		r.AttackMs = *shape.AttackMs
	}
	if shape.ReleaseMs != nil {
		r.ReleaseMs = *shape.ReleaseMs
	}
	if shape.VibratoDepthCents != nil {
		r.VibratoDepthCents = *shape.VibratoDepthCents
	}
	if shape.VibratoRateTenthsHz != nil {
		r.VibratoRateTenthsHz = *shape.VibratoRateTenthsHz
	}
	if shape.WarmthPct != nil {
		r.WarmthPct = *shape.WarmthPct
	}
	if shape.VowelMorphPct != nil {
		r.VowelMorphPct = *shape.VowelMorphPct
	}
	return r
}

var builtinTimbreCatalog = []TimbrePresetSpec{
	{ID: "choir-aah", DisplayName: "Choir Aah", InstrumentFamily: "vocal", MIDIProgram: 53, BrightnessPct: 58, AttackMs: 45, ReleaseMs: 260, VibratoDepthCents: 12, VibratoRateTenthsHz: 52, WarmthPct: 62, VowelMorphPct: 67},
	{ID: "choir-ooh", DisplayName: "Choir Ooh", InstrumentFamily: "vocal", MIDIProgram: 54, BrightnessPct: 38, AttackMs: 65, ReleaseMs: 320, VibratoDepthCents: 10, VibratoRateTenthsHz: 48, WarmthPct: 78, VowelMorphPct: 33},
	{ID: "choir-eeh", DisplayName: "Choir Eeh", InstrumentFamily: "vocal", MIDIProgram: 53, BrightnessPct: 76, AttackMs: 35, ReleaseMs: 220, VibratoDepthCents: 14, VibratoRateTenthsHz: 55, WarmthPct: 42, VowelMorphPct: 100},
	{ID: "choir-hum", DisplayName: "Choir Hum", InstrumentFamily: "vocal", MIDIProgram: 53, BrightnessPct: 24, AttackMs: 85, ReleaseMs: 340, VibratoDepthCents: 6, VibratoRateTenthsHz: 45, WarmthPct: 86, VowelMorphPct: 0},
	{ID: "grand-piano", DisplayName: "Grand Piano", InstrumentFamily: "piano", MIDIProgram: 1, BrightnessPct: 68, AttackMs: 4, ReleaseMs: 380, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 48, VowelMorphPct: 0},
	{ID: "felt-piano", DisplayName: "Felt Piano", InstrumentFamily: "piano", MIDIProgram: 1, BrightnessPct: 32, AttackMs: 18, ReleaseMs: 520, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 82, VowelMorphPct: 0},
	{ID: "electric-piano", DisplayName: "Electric Piano", InstrumentFamily: "piano", MIDIProgram: 5, BrightnessPct: 55, AttackMs: 6, ReleaseMs: 420, VibratoDepthCents: 0, VibratoRateTenthsHz: 48, WarmthPct: 66, VowelMorphPct: 0},
	{ID: "bowed-strings", DisplayName: "Bowed Strings", InstrumentFamily: "strings", MIDIProgram: 49, BrightnessPct: 56, AttackMs: 75, ReleaseMs: 360, VibratoDepthCents: 14, VibratoRateTenthsHz: 54, WarmthPct: 72, VowelMorphPct: 0},
	{ID: "pizzicato-strings", DisplayName: "Pizzicato Strings", InstrumentFamily: "strings", MIDIProgram: 46, BrightnessPct: 64, AttackMs: 3, ReleaseMs: 140, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 50, VowelMorphPct: 0},
	{ID: "clarinet", DisplayName: "Clarinet", InstrumentFamily: "woodwind", MIDIProgram: 72, BrightnessPct: 48, AttackMs: 22, ReleaseMs: 130, VibratoDepthCents: 5, VibratoRateTenthsHz: 48, WarmthPct: 68, VowelMorphPct: 0},
	{ID: "flute", DisplayName: "Flute", InstrumentFamily: "woodwind", MIDIProgram: 74, BrightnessPct: 74, AttackMs: 28, ReleaseMs: 160, VibratoDepthCents: 12, VibratoRateTenthsHz: 52, WarmthPct: 38, VowelMorphPct: 0},
	{ID: "oboe", DisplayName: "Oboe", InstrumentFamily: "woodwind", MIDIProgram: 69, BrightnessPct: 78, AttackMs: 18, ReleaseMs: 120, VibratoDepthCents: 10, VibratoRateTenthsHz: 56, WarmthPct: 36, VowelMorphPct: 0},
	{ID: "french-horn", DisplayName: "French Horn", InstrumentFamily: "brass", MIDIProgram: 61, BrightnessPct: 46, AttackMs: 42, ReleaseMs: 240, VibratoDepthCents: 4, VibratoRateTenthsHz: 46, WarmthPct: 76, VowelMorphPct: 0},
	{ID: "pipe-organ", DisplayName: "Pipe Organ", InstrumentFamily: "organ", MIDIProgram: 20, BrightnessPct: 72, AttackMs: 12, ReleaseMs: 280, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 58, VowelMorphPct: 0},
}

var builtinTimbreIndex = func() map[TimbrePresetID]TimbrePresetSpec {
	idx := make(map[TimbrePresetID]TimbrePresetSpec, len(builtinTimbreCatalog))
	for _, spec := range builtinTimbreCatalog {
		idx[spec.ID] = spec
	}
	return idx
}()

// BuiltinTimbrePresets returns a defensive copy of the 14 built-in presets in canonical order.
func BuiltinTimbrePresets() []TimbrePresetSpec {
	out := make([]TimbrePresetSpec, len(builtinTimbreCatalog))
	copy(out, builtinTimbreCatalog)
	return out
}

// LookupBuiltinTimbre returns the spec for a built-in preset ID, or false if not found.
func LookupBuiltinTimbre(id TimbrePresetID) (TimbrePresetSpec, bool) {
	spec, ok := builtinTimbreIndex[id]
	return spec, ok
}

// DefaultTimbrePresetForRole returns the canonical built-in preset ID for a PartRole.
func DefaultTimbrePresetForRole(role PartRole) TimbrePresetID {
	switch role {
	case RoleSoprano, RoleAlto, RoleTenor, RoleBass, RoleMelody:
		return "choir-aah"
	case RolePiano:
		return "grand-piano"
	case RoleViolin, RoleViola, RoleCello:
		return "bowed-strings"
	case RoleClarinet:
		return "clarinet"
	case RoleHorn:
		return "french-horn"
	case RoleOrgan:
		return "pipe-organ"
	default:
		return "choir-aah"
	}
}

// ResolvePartTimbre deterministically merges built-in defaults, optional custom preset shape,
// and optional part shape overrides, honoring explicit 0 values at every layer.
func ResolvePartTimbre(part Part, customTimbres []CustomTimbrePreset) (ResolvedTimbre, error) {
	if part.Timbre == nil {
		defID := DefaultTimbrePresetForRole(part.Role)
		spec, _ := LookupBuiltinTimbre(defID)
		return spec.ToResolved(defID), nil
	}
	if cid, isCustom := part.Timbre.PresetID.CustomID(); isCustom {
		for _, cp := range customTimbres {
			if cp.ID != cid {
				continue
			}
			spec, ok := LookupBuiltinTimbre(cp.BasePresetID)
			if !ok {
				return ResolvedTimbre{}, NewDomainError(ErrInvalidScore, fmt.Sprintf("custom timbre %q has non-built-in basePresetId %q", cp.ID, cp.BasePresetID))
			}
			return spec.ToResolved(part.Timbre.PresetID).ApplyShape(cp.Shape).ApplyShape(part.Timbre.Shape), nil
		}
		return ResolvedTimbre{}, NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s references missing custom timbre %q", part.PartID, cid))
	}
	spec, ok := LookupBuiltinTimbre(part.Timbre.PresetID)
	if !ok {
		return ResolvedTimbre{}, NewDomainError(ErrInvalidScore, fmt.Sprintf("unknown timbre presetId %q", part.Timbre.PresetID))
	}
	return spec.ToResolved(spec.ID).ApplyShape(part.Timbre.Shape), nil
}
