package lint

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"sort"
	"strings"
	"unicode/utf8"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	PackIDChoral   = "choral"
	PackIDStrings  = "strings"
	PackIDKeyboard = "keyboard"
	PackIDNone     = "none"

	MaxRulePackJSONBytes = 64 << 10
	MaxRulePackRanges    = 32
	MaxRulePackIDLen     = 64
	MaxRulePackNameRunes = 128
	MaxRulePackDescRunes = 512
	maxRulePackJSONDepth = 16
)

var defaultStrainDuration = measure.Fraction{Num: 3, Den: 4}

// PartRangeRule defines inclusive sounding MIDI bounds and optional sustained strain criteria.
type PartRangeRule struct {
	MinMIDI        int               `json:"minMidi"`
	MaxMIDI        int               `json:"maxMidi"`
	StrainMIDI     *int              `json:"strainMidi,omitempty"`
	StrainDuration *measure.Fraction `json:"strainDuration,omitempty"`
}

func (r PartRangeRule) Validate() error {
	if r.MinMIDI < 0 || r.MinMIDI > 127 || r.MaxMIDI < 0 || r.MaxMIDI > 127 {
		return score.NewDomainError(score.ErrOutOfRange, fmt.Sprintf("midi range [%d..%d] out of [0..127]", r.MinMIDI, r.MaxMIDI))
	}
	if r.MinMIDI > r.MaxMIDI {
		return score.NewDomainError(score.ErrOutOfRange, fmt.Sprintf("minMidi %d exceeds maxMidi %d", r.MinMIDI, r.MaxMIDI))
	}
	if r.StrainMIDI != nil && (*r.StrainMIDI < -1 || *r.StrainMIDI > 127 || (*r.StrainMIDI >= 0 && (*r.StrainMIDI < r.MinMIDI || *r.StrainMIDI > r.MaxMIDI))) {
		return score.NewDomainError(score.ErrOutOfRange, fmt.Sprintf("strainMidi %d invalid for range [%d..%d]", *r.StrainMIDI, r.MinMIDI, r.MaxMIDI))
	}
	if r.StrainDuration != nil {
		if r.StrainDuration.Num <= 0 || r.StrainDuration.Den <= 0 {
			return score.NewDomainError(score.ErrInvalidDuration, "strainDuration must be a positive rational fraction")
		}
		if err := r.StrainDuration.Validate(); err != nil {
			return score.ToDomainError(err)
		}
	}
	return nil
}

func (r PartRangeRule) EffectiveStrainDuration() measure.Fraction {
	if r.StrainDuration != nil {
		return *r.StrainDuration
	}
	return defaultStrainDuration
}

func (r PartRangeRule) EvaluatePitch(soundingMIDI int, dur measure.Fraction) (LintCode, LintSeverity, bool) {
	if soundingMIDI > r.MaxMIDI {
		return CodeTessituraHigh, SeverityWarning, true
	}
	if soundingMIDI < r.MinMIDI {
		return CodeTessituraLow, SeverityWarning, true
	}
	if r.StrainMIDI != nil && *r.StrainMIDI >= 0 && soundingMIDI >= *r.StrainMIDI && dur.Cmp(r.EffectiveStrainDuration()) >= 0 {
		return CodeTessituraStrain, SeverityInfo, true
	}
	return "", "", false
}

func (r PartRangeRule) Clone() PartRangeRule {
	cp := r
	if r.StrainMIDI != nil {
		v := *r.StrainMIDI
		cp.StrainMIDI = &v
	}
	if r.StrainDuration != nil {
		d := *r.StrainDuration
		cp.StrainDuration = &d
	}
	return cp
}

// VoiceLeadingConfig controls voice-leading rules and vertical role ordering.
type VoiceLeadingConfig struct {
	ParallelFifths  bool             `json:"parallelFifths"`
	ParallelOctaves bool             `json:"parallelOctaves"`
	VoiceCrossing   bool             `json:"voiceCrossing"`
	RoleOrder       []score.PartRole `json:"roleOrder,omitempty"`
}

func (v VoiceLeadingConfig) Validate() error {
	seen := make(map[score.PartRole]struct{}, len(v.RoleOrder))
	for _, role := range v.RoleOrder {
		if !role.IsValid() {
			return score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("invalid role %q in voiceLeading.roleOrder", role))
		}
		if _, dup := seen[role]; dup {
			return score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("duplicate role %q in voiceLeading.roleOrder", role))
		}
		seen[role] = struct{}{}
	}
	return nil
}

func (v VoiceLeadingConfig) HasChecks() bool {
	return v.ParallelFifths || v.ParallelOctaves || v.VoiceCrossing
}

func (v VoiceLeadingConfig) RoleRank(role score.PartRole) (int, bool) {
	for i, r := range v.RoleOrder {
		if r == role {
			return i, true
		}
	}
	return -1, false
}

func (v VoiceLeadingConfig) Clone() VoiceLeadingConfig {
	cp := v
	if v.RoleOrder != nil {
		cp.RoleOrder = append([]score.PartRole(nil), v.RoleOrder...)
	}
	return cp
}

// RulePack encapsulates ensemble-specific pitch range and voice-leading rules.
type RulePack struct {
	ID           string                           `json:"id"`
	Name         string                           `json:"name"`
	Description  string                           `json:"description,omitempty"`
	BuiltIn      bool                             `json:"builtIn"`
	Ranges       map[score.PartRole]PartRangeRule `json:"ranges"`
	VoiceLeading VoiceLeadingConfig               `json:"voiceLeading"`
}

func (p RulePack) Validate() error {
	if err := validatePackHeader(p.ID, p.Name, p.Description); err != nil {
		return err
	}
	if len(p.Ranges) > MaxRulePackRanges {
		return score.NewDomainError(score.ErrOutOfRange, fmt.Sprintf("ranges count %d exceeds %d", len(p.Ranges), MaxRulePackRanges))
	}
	for _, role := range sortedRoles(p.Ranges) {
		if !role.IsValid() {
			return score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("invalid role %q in ranges", role))
		}
		if err := p.Ranges[role].Validate(); err != nil {
			return err
		}
	}
	return p.VoiceLeading.Validate()
}

func (p RulePack) Summary() RulePackSummary {
	return RulePackSummary{ID: p.ID, Name: p.Name, Description: p.Description, BuiltIn: p.BuiltIn}
}

func (p RulePack) RangeFor(role score.PartRole) (PartRangeRule, bool) {
	rule, ok := p.Ranges[role]
	return rule, ok
}

func (p RulePack) IsDisabled() bool                    { return len(p.Ranges) == 0 && !p.VoiceLeading.HasChecks() }
func (p RulePack) Analyze(s *score.Score) []Diagnostic { return AnalyzeWithPack(s, p) }

func (p RulePack) Clone() RulePack {
	cp := p
	cp.Ranges = make(map[score.PartRole]PartRangeRule, len(p.Ranges))
	for role, rule := range p.Ranges {
		cp.Ranges[role] = rule.Clone()
	}
	cp.VoiceLeading = p.VoiceLeading.Clone()
	return cp
}

// RulePackSummary is the lightweight catalog DTO for listing available rule packs.
type RulePackSummary struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	BuiltIn     bool   `json:"builtIn"`
}

func (s RulePackSummary) Validate() error { return validatePackHeader(s.ID, s.Name, s.Description) }
func (s RulePackSummary) IsBuiltIn() bool { return s.BuiltIn }

// RulePackCatalog defines the read-only catalog port (2 methods, ISP <= 4).
type RulePackCatalog interface {
	List() []RulePackSummary
	Get(id string) (RulePack, bool)
}

// RulePackRegistry stores immutable built-in rule packs in canonical display order.
type RulePackRegistry struct {
	order []string
	packs map[string]RulePack
}

func (r *RulePackRegistry) List() []RulePackSummary {
	out := make([]RulePackSummary, 0, len(r.order))
	for _, id := range r.order {
		out = append(out, r.packs[id].Summary())
	}
	return out
}

func (r *RulePackRegistry) Get(id string) (RulePack, bool) {
	pack, ok := r.packs[id]
	if !ok {
		return RulePack{}, false
	}
	return pack.Clone(), true
}

func (r *RulePackRegistry) Default() RulePack { return builtinChoralPack.Clone() }

func intPtr(v int) *int { return &v }
func fracPtr(num, den int64) *measure.Fraction {
	f := measure.Fraction{Num: num, Den: den}
	return &f
}

var (
	builtinChoralPack = RulePack{
		ID: PackIDChoral, Name: "Choral (SATB)", BuiltIn: true,
		Description: "Sounding SATB vocal tessitura, sustained strain, and voice-leading checks.",
		Ranges: map[score.PartRole]PartRangeRule{
			score.RoleSoprano: {MinMIDI: 60, MaxMIDI: 79, StrainMIDI: intPtr(79), StrainDuration: fracPtr(3, 4)},
			score.RoleAlto:    {MinMIDI: 55, MaxMIDI: 74},
			score.RoleTenor:   {MinMIDI: 48, MaxMIDI: 67, StrainMIDI: intPtr(67), StrainDuration: fracPtr(3, 4)},
			score.RoleBass:    {MinMIDI: 41, MaxMIDI: 62},
		},
		VoiceLeading: VoiceLeadingConfig{
			ParallelFifths: true, ParallelOctaves: true, VoiceCrossing: true,
			RoleOrder: []score.PartRole{score.RoleSoprano, score.RoleAlto, score.RoleTenor, score.RoleBass},
		},
	}
	builtinStringsPack = RulePack{
		ID: PackIDStrings, Name: "Strings", BuiltIn: true,
		Description: "String ensemble sounding ranges with parallel interval and crossing checks.",
		Ranges: map[score.PartRole]PartRangeRule{
			score.RoleViolin: {MinMIDI: 55, MaxMIDI: 100},
			score.RoleViola:  {MinMIDI: 48, MaxMIDI: 84},
			score.RoleCello:  {MinMIDI: 36, MaxMIDI: 76},
		},
		VoiceLeading: VoiceLeadingConfig{
			ParallelFifths: true, ParallelOctaves: true, VoiceCrossing: true,
			RoleOrder: []score.PartRole{score.RoleViolin, score.RoleViola, score.RoleCello},
		},
	}
	builtinKeyboardPack = RulePack{
		ID: PackIDKeyboard, Name: "Keyboard", BuiltIn: true,
		Description: "Multi-staff piano and organ range checks with voice-leading disabled.",
		Ranges: map[score.PartRole]PartRangeRule{
			score.RolePiano: {MinMIDI: 21, MaxMIDI: 108},
			score.RoleOrgan: {MinMIDI: 36, MaxMIDI: 96},
		},
	}
	builtinNonePack = RulePack{
		ID: PackIDNone, Name: "None (Off)", BuiltIn: true,
		Description: "Disables all range and voice-leading lint checks.",
		Ranges:      map[score.PartRole]PartRangeRule{},
	}
)

// DefaultRulePackRegistry returns the canonical immutable registry of built-in packs.
func DefaultRulePackRegistry() *RulePackRegistry {
	return &RulePackRegistry{
		order: []string{PackIDChoral, PackIDStrings, PackIDKeyboard, PackIDNone},
		packs: map[string]RulePack{
			PackIDChoral: builtinChoralPack.Clone(), PackIDStrings: builtinStringsPack.Clone(),
			PackIDKeyboard: builtinKeyboardPack.Clone(), PackIDNone: builtinNonePack.Clone(),
		},
	}
}

// ParseRulePackJSON strictly parses, normalizes, and validates an untrusted custom rule pack JSON payload.
func ParseRulePackJSON(raw []byte) (RulePack, error) {
	if len(raw) > MaxRulePackJSONBytes {
		return RulePack{}, score.NewDomainError(score.ErrPayloadTooLarge, fmt.Sprintf("rule pack JSON length %d exceeds %d bytes", len(raw), MaxRulePackJSONBytes))
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return RulePack{}, score.NewDomainError(score.ErrInvalidScore, "empty rule pack JSON")
	}
	if err := rejectDuplicateJSONKeys(raw); err != nil {
		return RulePack{}, err
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var pack RulePack
	if err := dec.Decode(&pack); err != nil {
		return RulePack{}, score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("invalid rule pack JSON: %v", err))
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		return RulePack{}, score.NewDomainError(score.ErrInvalidScore, "unexpected trailing JSON data")
	}
	return normalizeAndValidateCustomPack(pack)
}

func normalizeAndValidateCustomPack(pack RulePack) (RulePack, error) {
	pack.BuiltIn = false
	if pack.Ranges == nil {
		pack.Ranges = make(map[score.PartRole]PartRangeRule)
	}
	if err := validatePackHeader(pack.ID, pack.Name, pack.Description); err != nil {
		return RulePack{}, err
	}
	if strings.TrimSpace(pack.Name) == "" {
		pack.Name = pack.ID
	}
	if len(pack.Ranges) > MaxRulePackRanges {
		return RulePack{}, score.NewDomainError(score.ErrOutOfRange, fmt.Sprintf("ranges count %d exceeds %d", len(pack.Ranges), MaxRulePackRanges))
	}
	for _, role := range sortedRoles(pack.Ranges) {
		if !role.IsValid() {
			return RulePack{}, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("invalid role %q in ranges", role))
		}
		rule, err := normalizePartRangeRule(pack.Ranges[role])
		if err != nil {
			return RulePack{}, err
		}
		pack.Ranges[role] = rule
	}
	if err := pack.Validate(); err != nil {
		return RulePack{}, err
	}
	return pack, nil
}

func normalizePartRangeRule(rule PartRangeRule) (PartRangeRule, error) {
	if rule.StrainMIDI != nil && *rule.StrainMIDI == -1 {
		rule.StrainMIDI = nil
	}
	if rule.StrainDuration != nil {
		if rule.StrainDuration.Num <= 0 || rule.StrainDuration.Den <= 0 {
			return PartRangeRule{}, score.NewDomainError(score.ErrInvalidDuration, "strainDuration must be a positive rational fraction")
		}
		reduced, err := measure.NewFraction(rule.StrainDuration.Num, rule.StrainDuration.Den)
		if err != nil {
			return PartRangeRule{}, score.ToDomainError(err)
		}
		rule.StrainDuration = &reduced
	}
	return rule, nil
}

type jsonFrame struct {
	isObject, expectKey bool
	keys                map[string]struct{}
}

func rejectDuplicateJSONKeys(raw []byte) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	tok, err := dec.Token()
	if err != nil {
		return score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("invalid rule pack JSON: %v", err))
	}
	if delim, ok := tok.(json.Delim); !ok || delim != '{' {
		return score.NewDomainError(score.ErrInvalidScore, "rule pack JSON root must be an object")
	}
	stack := []jsonFrame{{isObject: true, expectKey: true, keys: make(map[string]struct{})}}
	for len(stack) > 0 {
		if tok, err = dec.Token(); err != nil {
			return score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("invalid rule pack JSON: %v", err))
		}
		if stack, err = stepJSONToken(stack, tok); err != nil {
			return err
		}
	}
	if _, err := dec.Token(); err != io.EOF {
		return score.NewDomainError(score.ErrInvalidScore, "unexpected trailing JSON data")
	}
	return nil
}

func stepJSONToken(stack []jsonFrame, tok json.Token) ([]jsonFrame, error) {
	top := &stack[len(stack)-1]
	delim, isDelim := tok.(json.Delim)
	if !isDelim {
		return stepJSONValue(stack, tok)
	}
	if (delim == '}' && top.isObject && top.expectKey) || (delim == ']' && !top.isObject) {
		stack = stack[:len(stack)-1]
		if len(stack) > 0 && stack[len(stack)-1].isObject {
			stack[len(stack)-1].expectKey = true
		}
		return stack, nil
	}
	if (delim == '{' || delim == '[') && (!top.isObject || !top.expectKey) {
		if len(stack) >= maxRulePackJSONDepth {
			return nil, score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("rule pack JSON nesting exceeds %d", maxRulePackJSONDepth))
		}
		return append(stack, jsonFrame{isObject: delim == '{', expectKey: delim == '{', keys: make(map[string]struct{})}), nil
	}
	return nil, score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("unexpected JSON delimiter %q", delim))
}

func stepJSONValue(stack []jsonFrame, tok json.Token) ([]jsonFrame, error) {
	top := &stack[len(stack)-1]
	if !top.isObject {
		return stack, nil
	}
	if !top.expectKey {
		top.expectKey = true
		return stack, nil
	}
	key, ok := tok.(string)
	if !ok {
		return nil, score.NewDomainError(score.ErrInvalidScore, "expected object key string in JSON")
	}
	if _, dup := top.keys[key]; dup {
		return nil, score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("duplicate JSON key %q", key))
	}
	top.keys[key] = struct{}{}
	top.expectKey = false
	return stack, nil
}

func validatePackHeader(id, name, desc string) error {
	if len(id) == 0 || len(id) > MaxRulePackIDLen {
		return score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("rule pack id length %d must be in [1..%d]", len(id), MaxRulePackIDLen))
	}
	for i := 0; i < len(id); i++ {
		b := id[i]
		if !((b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9') || b == '.' || b == '_' || b == '-') {
			return score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("rule pack id %q contains invalid char %q", id, b))
		}
	}
	if utf8.RuneCountInString(name) > MaxRulePackNameRunes {
		return score.NewDomainError(score.ErrOutOfRange, fmt.Sprintf("rule pack name exceeds %d characters", MaxRulePackNameRunes))
	}
	if utf8.RuneCountInString(desc) > MaxRulePackDescRunes {
		return score.NewDomainError(score.ErrOutOfRange, fmt.Sprintf("rule pack description exceeds %d characters", MaxRulePackDescRunes))
	}
	return nil
}

func sortedRoles(ranges map[score.PartRole]PartRangeRule) []score.PartRole {
	roles := make([]score.PartRole, 0, len(ranges))
	for role := range ranges {
		roles = append(roles, role)
	}
	sort.Slice(roles, func(i, j int) bool { return roles[i] < roles[j] })
	return roles
}
