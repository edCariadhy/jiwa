package score

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// CustomTimbrePrefix prefixes references to score-scoped custom timbre presets.
const CustomTimbrePrefix = "custom:"

// Inclusive integer bounds for timbre shaping parameters and custom preset metadata.
const (
	MinTimbreBrightnessPct       = 0
	MaxTimbreBrightnessPct       = 100
	MinTimbreAttackMs            = 1
	MaxTimbreAttackMs            = 500
	MinTimbreReleaseMs           = 10
	MaxTimbreReleaseMs           = 2000
	MinTimbreVibratoDepthCents   = 0
	MaxTimbreVibratoDepthCents   = 50
	MinTimbreVibratoRateTenthsHz = 0
	MaxTimbreVibratoRateTenthsHz = 100
	MinTimbreWarmthPct           = 0
	MaxTimbreWarmthPct           = 100
	MinTimbreVowelMorphPct       = 0
	MaxTimbreVowelMorphPct       = 100

	MaxCustomTimbreIDLen     = 40
	MaxCustomTimbreNameRunes = 80
)

// TimbrePresetID identifies either a built-in catalog preset or a "custom:<id>" reference.
type TimbrePresetID string

// IsBuiltIn reports whether id names one of the canonical built-in catalog presets.
func (id TimbrePresetID) IsBuiltIn() bool {
	_, ok := LookupBuiltinTimbre(id)
	return ok
}

// IsCustom reports whether id carries the "custom:" prefix.
func (id TimbrePresetID) IsCustom() bool {
	return strings.HasPrefix(string(id), CustomTimbrePrefix)
}

// CustomID extracts the slug following "custom:", if present.
func (id TimbrePresetID) CustomID() (string, bool) {
	return strings.CutPrefix(string(id), CustomTimbrePrefix)
}

// Validate checks that id is either a built-in preset ID or a syntactically valid "custom:<slug>".
func (id TimbrePresetID) Validate() error {
	if cid, ok := id.CustomID(); ok {
		if !isValidCustomTimbreID(cid) {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid custom timbre presetId %q", id))
		}
		return nil
	}
	if id.IsBuiltIn() {
		return nil
	}
	return NewDomainError(ErrInvalidScore, fmt.Sprintf("unknown timbre presetId %q", id))
}

func isLowerASCIIAlnum(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9')
}

// isValidCustomTimbreID checks ^[a-z0-9][a-z0-9-]{0,39}$ via an ASCII byte loop.
func isValidCustomTimbreID(id string) bool {
	if len(id) < 1 || len(id) > MaxCustomTimbreIDLen {
		return false
	}
	if !isLowerASCIIAlnum(id[0]) {
		return false
	}
	for i := 1; i < len(id); i++ {
		if !isLowerASCIIAlnum(id[i]) && id[i] != '-' {
			return false
		}
	}
	return true
}

func cloneIntPtr(p *int) *int {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}

func intPtrEqual(a, b *int) bool {
	if a == nil && b == nil {
		return true
	}
	if a == nil || b == nil {
		return false
	}
	return *a == *b
}

func validateIntRange(field string, p *int, minV, maxV int) error {
	if p == nil {
		return nil
	}
	if *p < minV || *p > maxV {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("timbre %s %d out of range [%d..%d]", field, *p, minV, maxV))
	}
	return nil
}

// TimbreShape holds sparse integer overrides for timbre shaping.
// Nil means inherit from the lower layer; non-nil 0 is an explicit override.
type TimbreShape struct {
	BrightnessPct       *int `json:"brightnessPct,omitempty"`
	AttackMs            *int `json:"attackMs,omitempty"`
	ReleaseMs           *int `json:"releaseMs,omitempty"`
	VibratoDepthCents   *int `json:"vibratoDepthCents,omitempty"`
	VibratoRateTenthsHz *int `json:"vibratoRateTenthsHz,omitempty"`
	WarmthPct           *int `json:"warmthPct,omitempty"`
	VowelMorphPct       *int `json:"vowelMorphPct,omitempty"`
}

// IsEmpty reports whether s is nil or has all shaping pointers unset.
func (s *TimbreShape) IsEmpty() bool {
	if s == nil {
		return true
	}
	return s.BrightnessPct == nil &&
		s.AttackMs == nil &&
		s.ReleaseMs == nil &&
		s.VibratoDepthCents == nil &&
		s.VibratoRateTenthsHz == nil &&
		s.WarmthPct == nil &&
		s.VowelMorphPct == nil
}

// Clone returns a deep copy of s with freshly allocated integer pointers.
func (s *TimbreShape) Clone() *TimbreShape {
	if s == nil {
		return nil
	}
	return &TimbreShape{
		BrightnessPct:       cloneIntPtr(s.BrightnessPct),
		AttackMs:            cloneIntPtr(s.AttackMs),
		ReleaseMs:           cloneIntPtr(s.ReleaseMs),
		VibratoDepthCents:   cloneIntPtr(s.VibratoDepthCents),
		VibratoRateTenthsHz: cloneIntPtr(s.VibratoRateTenthsHz),
		WarmthPct:           cloneIntPtr(s.WarmthPct),
		VowelMorphPct:       cloneIntPtr(s.VowelMorphPct),
	}
}

// Normalize collapses an empty shape to nil and deep-clones non-empty shapes.
func (s *TimbreShape) Normalize() *TimbreShape {
	if s.IsEmpty() {
		return nil
	}
	return s.Clone()
}

// Equal reports whether s and other represent the same overrides,
// treating nil and all-nil shapes as equal while keeping explicit 0 distinct from nil.
func (s *TimbreShape) Equal(other *TimbreShape) bool {
	if s.IsEmpty() && other.IsEmpty() {
		return true
	}
	if s.IsEmpty() || other.IsEmpty() {
		return false
	}
	return intPtrEqual(s.BrightnessPct, other.BrightnessPct) &&
		intPtrEqual(s.AttackMs, other.AttackMs) &&
		intPtrEqual(s.ReleaseMs, other.ReleaseMs) &&
		intPtrEqual(s.VibratoDepthCents, other.VibratoDepthCents) &&
		intPtrEqual(s.VibratoRateTenthsHz, other.VibratoRateTenthsHz) &&
		intPtrEqual(s.WarmthPct, other.WarmthPct) &&
		intPtrEqual(s.VowelMorphPct, other.VowelMorphPct)
}

// Merge overlays every non-nil pointer from overlay onto a deep clone of s.
// Explicit 0 values in overlay override lower-layer values.
func (s *TimbreShape) Merge(overlay *TimbreShape) *TimbreShape {
	out := s.Clone()
	if out == nil {
		out = &TimbreShape{}
	}
	if overlay != nil {
		if overlay.BrightnessPct != nil {
			out.BrightnessPct = cloneIntPtr(overlay.BrightnessPct)
		}
		if overlay.AttackMs != nil {
			out.AttackMs = cloneIntPtr(overlay.AttackMs)
		}
		if overlay.ReleaseMs != nil {
			out.ReleaseMs = cloneIntPtr(overlay.ReleaseMs)
		}
		if overlay.VibratoDepthCents != nil {
			out.VibratoDepthCents = cloneIntPtr(overlay.VibratoDepthCents)
		}
		if overlay.VibratoRateTenthsHz != nil {
			out.VibratoRateTenthsHz = cloneIntPtr(overlay.VibratoRateTenthsHz)
		}
		if overlay.WarmthPct != nil {
			out.WarmthPct = cloneIntPtr(overlay.WarmthPct)
		}
		if overlay.VowelMorphPct != nil {
			out.VowelMorphPct = cloneIntPtr(overlay.VowelMorphPct)
		}
	}
	return out.Normalize()
}

// Validate checks every non-nil field against its inclusive integer bounds.
func (s *TimbreShape) Validate() error {
	if s == nil {
		return nil
	}
	if err := validateIntRange("brightnessPct", s.BrightnessPct, MinTimbreBrightnessPct, MaxTimbreBrightnessPct); err != nil {
		return err
	}
	if err := validateIntRange("attackMs", s.AttackMs, MinTimbreAttackMs, MaxTimbreAttackMs); err != nil {
		return err
	}
	if err := validateIntRange("releaseMs", s.ReleaseMs, MinTimbreReleaseMs, MaxTimbreReleaseMs); err != nil {
		return err
	}
	if err := validateIntRange("vibratoDepthCents", s.VibratoDepthCents, MinTimbreVibratoDepthCents, MaxTimbreVibratoDepthCents); err != nil {
		return err
	}
	if err := validateIntRange("vibratoRateTenthsHz", s.VibratoRateTenthsHz, MinTimbreVibratoRateTenthsHz, MaxTimbreVibratoRateTenthsHz); err != nil {
		return err
	}
	if err := validateIntRange("warmthPct", s.WarmthPct, MinTimbreWarmthPct, MaxTimbreWarmthPct); err != nil {
		return err
	}
	return validateIntRange("vowelMorphPct", s.VowelMorphPct, MinTimbreVowelMorphPct, MaxTimbreVowelMorphPct)
}

// PartTimbre attaches an optional preset reference and sparse shape override to a Part.
type PartTimbre struct {
	PresetID TimbrePresetID `json:"presetId"`
	Shape    *TimbreShape   `json:"shape,omitempty"`
}

// Clone returns a deep copy of pt.
func (pt *PartTimbre) Clone() *PartTimbre {
	if pt == nil {
		return nil
	}
	return &PartTimbre{
		PresetID: pt.PresetID,
		Shape:    pt.Shape.Clone(),
	}
}

// Normalize returns a deep copy of pt with an empty shape collapsed to nil.
func (pt *PartTimbre) Normalize() *PartTimbre {
	if pt == nil {
		return nil
	}
	return &PartTimbre{
		PresetID: pt.PresetID,
		Shape:    pt.Shape.Normalize(),
	}
}

// Equal reports whether pt and other have identical presetId and equivalent shapes.
func (pt *PartTimbre) Equal(other *PartTimbre) bool {
	if pt == nil && other == nil {
		return true
	}
	if pt == nil || other == nil {
		return false
	}
	return pt.PresetID == other.PresetID && pt.Shape.Equal(other.Shape)
}

// Validate checks presetId syntax/membership and shaping bounds.
func (pt *PartTimbre) Validate() error {
	if pt == nil {
		return nil
	}
	if err := pt.PresetID.Validate(); err != nil {
		return err
	}
	return pt.Shape.Validate()
}

// CustomTimbrePreset defines a score-scoped reusable timbre preset built on a built-in base.
type CustomTimbrePreset struct {
	ID           string         `json:"id"`
	Name         string         `json:"name"`
	BasePresetID TimbrePresetID `json:"basePresetId"`
	Shape        *TimbreShape   `json:"shape,omitempty"`
}

// Clone returns a deep copy of p.
func (p CustomTimbrePreset) Clone() CustomTimbrePreset {
	return CustomTimbrePreset{
		ID:           p.ID,
		Name:         p.Name,
		BasePresetID: p.BasePresetID,
		Shape:        p.Shape.Clone(),
	}
}

// Normalize trims surrounding whitespace from Name and collapses empty Shape to nil.
func (p CustomTimbrePreset) Normalize() CustomTimbrePreset {
	return CustomTimbrePreset{
		ID:           p.ID,
		Name:         strings.TrimSpace(p.Name),
		BasePresetID: p.BasePresetID,
		Shape:        p.Shape.Normalize(),
	}
}

// Equal reports whether p and other match across all fields and shape overrides.
func (p CustomTimbrePreset) Equal(other CustomTimbrePreset) bool {
	return p.ID == other.ID &&
		p.Name == other.Name &&
		p.BasePresetID == other.BasePresetID &&
		p.Shape.Equal(other.Shape)
}

// Validate checks ID slug grammar, trimmed Name rune count, built-in BasePresetID, and shape bounds.
func (p CustomTimbrePreset) Validate() error {
	if !isValidCustomTimbreID(p.ID) {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid custom timbre id %q", p.ID))
	}
	trimmed := strings.TrimSpace(p.Name)
	runes := utf8.RuneCountInString(trimmed)
	if runes < 1 || runes > MaxCustomTimbreNameRunes {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("custom timbre name length %d must be in [1..%d] runes", runes, MaxCustomTimbreNameRunes))
	}
	if !p.BasePresetID.IsBuiltIn() {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("custom timbre %q basePresetId %q must be a built-in preset", p.ID, p.BasePresetID))
	}
	return p.Shape.Validate()
}

func cloneCustomTimbres(src []CustomTimbrePreset) []CustomTimbrePreset {
	if len(src) == 0 {
		return nil
	}
	out := make([]CustomTimbrePreset, len(src))
	for i, p := range src {
		out[i] = p.Clone()
	}
	return out
}

func customTimbresEqual(a, b []CustomTimbrePreset) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !a[i].Equal(b[i]) {
			return false
		}
	}
	return true
}
