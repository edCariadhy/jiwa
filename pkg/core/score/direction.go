package score

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// MaxDirectionTextRunes bounds trimmed UTF-8 text length on a SpanDirection.
const MaxDirectionTextRunes = 120

// DynamicLevel enumerates the 13 canonical dynamic markings (8 sustaining, 5 accents).
type DynamicLevel string

const (
	DynPPP DynamicLevel = "ppp"
	DynPP  DynamicLevel = "pp"
	DynP   DynamicLevel = "p"
	DynMP  DynamicLevel = "mp"
	DynMF  DynamicLevel = "mf"
	DynF   DynamicLevel = "f"
	DynFF  DynamicLevel = "ff"
	DynFFF DynamicLevel = "fff"
	DynSFZ DynamicLevel = "sfz"
	DynSF  DynamicLevel = "sf"
	DynFZ  DynamicLevel = "fz"
	DynFP  DynamicLevel = "fp"
	DynSFP DynamicLevel = "sfp"
)

var dynamicVelocities = map[DynamicLevel]int{
	DynPPP: 26,
	DynPP:  38,
	DynP:   54,
	DynMP:  70,
	DynMF:  86,
	DynF:   102,
	DynFF:  116,
	DynFFF: 124,
	DynSFZ: 114,
	DynSF:  114,
	DynFZ:  114,
	DynFP:  108,
	DynSFP: 108,
}

// IsValid reports whether d is one of the 13 canonical dynamic tokens.
func (d DynamicLevel) IsValid() bool {
	_, ok := dynamicVelocities[d]
	return ok
}

// Velocity returns the canonical MIDI velocity for a dynamic level (default mf=86).
func (d DynamicLevel) Velocity() int {
	if v, ok := dynamicVelocities[d]; ok {
		return v
	}
	return 86
}

// IsAccent reports whether d is a sudden-accent token (sfz, sf, fz, fp, sfp).
func (d DynamicLevel) IsAccent() bool {
	switch d {
	case DynSFZ, DynSF, DynFZ, DynFP, DynSFP:
		return true
	default:
		return false
	}
}

// IsSustaining reports whether d is one of the 8 sustaining levels (ppp..fff).
func (d DynamicLevel) IsSustaining() bool {
	return d.IsValid() && !d.IsAccent()
}

// SettleLevel returns the sustaining level following a dynamic marking:
// sustaining levels return themselves, fp/sfp settle to p, and sfz/sf/fz/invalid return ("", false).
func (d DynamicLevel) SettleLevel() (DynamicLevel, bool) {
	if d.IsSustaining() {
		return d, true
	}
	if d == DynFP || d == DynSFP {
		return DynP, true
	}
	return "", false
}

// ResolveAttackVelocity computes the pure-integer MIDI attack velocity relative to activeVel.
func (d DynamicLevel) ResolveAttackVelocity(activeVel int) int {
	switch d {
	case DynSFZ, DynSF, DynFZ:
		return clampInt(maxInt(activeVel+28, 114), 1, 127)
	case DynFP, DynSFP:
		return clampInt(maxInt(activeVel+22, 108), 1, 127)
	default:
		return d.Velocity()
	}
}

// DirectionCategory classifies score-level text directions.
type DirectionCategory string

const (
	DirectionTechnique  DirectionCategory = "technique"
	DirectionExpression DirectionCategory = "expression"
	DirectionTempo      DirectionCategory = "tempo"
	DirectionRehearsal  DirectionCategory = "rehearsal"
)

// IsValid reports whether c is a supported DirectionCategory.
func (c DirectionCategory) IsValid() bool {
	switch c {
	case DirectionTechnique, DirectionExpression, DirectionTempo, DirectionRehearsal:
		return true
	default:
		return false
	}
}

// DefaultPlacement returns the canonical staff placement for c.
func (c DirectionCategory) DefaultPlacement() DirectionPlacement {
	if c == DirectionExpression {
		return DirectionBelow
	}
	return DirectionAbove
}

// DirectionPlacement positions a SpanDirection above or below the staff.
type DirectionPlacement string

const (
	DirectionAbove DirectionPlacement = "above"
	DirectionBelow DirectionPlacement = "below"
)

// IsValid reports whether p is above or below.
func (p DirectionPlacement) IsValid() bool {
	return p == DirectionAbove || p == DirectionBelow
}

// IsDirection reports whether sp is a SpanDirection.
func (sp Span) IsDirection() bool { return sp.Kind == SpanDirection }

// EffectivePlacement returns Placement when set, otherwise the Category default.
func (sp Span) EffectivePlacement() DirectionPlacement {
	if sp.Placement != "" {
		return sp.Placement
	}
	return sp.Category.DefaultPlacement()
}

// Normalize returns a canonical copy of sp (trimming text and filling default placement on SpanDirection).
func (sp Span) Normalize() Span {
	cp := sp.Clone()
	if cp.Kind != SpanDirection {
		return cp
	}
	cp.Text = strings.TrimSpace(cp.Text)
	if cp.Placement == "" && cp.Category.IsValid() {
		cp.Placement = cp.Category.DefaultPlacement()
	}
	return cp
}

func validateDirectionSpan(sp Span) error {
	if sp.EndEventID != "" || sp.TiePitch != nil || sp.Level != "" || sp.Direction != "" {
		return NewDomainError(ErrInvalidSpan, "direction span must not set endEventId, tiePitch, level, or direction")
	}
	if !sp.Category.IsValid() {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid direction category %q", sp.Category))
	}
	trimmed := strings.TrimSpace(sp.Text)
	runeCount := utf8.RuneCountInString(trimmed)
	if runeCount < 1 || runeCount > MaxDirectionTextRunes {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("direction text length %d must be in [1..%d] runes", runeCount, MaxDirectionTextRunes))
	}
	if sp.Placement != "" && !sp.Placement.IsValid() {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid direction placement %q", sp.Placement))
	}
	return nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}
