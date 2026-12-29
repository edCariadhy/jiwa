package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// MaxRulePackBytes caps rule-pack JS->WASM payloads at 1 MiB before Go heap copy.
const MaxRulePackBytes = 1 << 20

// RulePackCatalog is the 2-method consumer-owned port for listing and resolving built-in rule packs.
type RulePackCatalog interface {
	List() []lint.RulePackSummary
	Get(id string) (lint.RulePack, bool)
}

// RulePackPayloadPolicy enforces bounded byte/code-unit lengths at the JS<->WASM rule-pack boundary.
type RulePackPayloadPolicy struct {
	MaxBytes int
}

// DefaultRulePackPayloadPolicy returns the canonical 1 MiB rule-pack payload cap.
func DefaultRulePackPayloadPolicy() RulePackPayloadPolicy {
	return RulePackPayloadPolicy{MaxBytes: MaxRulePackBytes}
}

// ValidateLength rejects payload lengths strictly greater than MaxBytes.
func (p RulePackPayloadPolicy) ValidateLength(n int) error {
	if n > p.MaxBytes {
		return score.NewDomainError(
			score.ErrPayloadTooLarge,
			fmt.Sprintf("rule pack payload size %d exceeds %d byte limit", n, p.MaxBytes),
		)
	}
	return nil
}

// ValidateBytes validates a Go byte slice length against the policy cap.
func (p RulePackPayloadPolicy) ValidateBytes(raw []byte) error {
	return p.ValidateLength(len(raw))
}

// SetRulePackRequest is the JSON wire request for globalThis.__jiwaCore.setRulePack(reqJson).
type SetRulePackRequest struct {
	PackID     string `json:"packId,omitempty"`
	CustomJSON string `json:"customJson,omitempty"`
}

// SetRulePackResponse is the JSON wire response for setRulePack(reqJson).
type SetRulePackResponse struct {
	Ok          bool                 `json:"ok"`
	ActivePack  lint.RulePackSummary `json:"activePack"`
	Diagnostics []lint.Diagnostic    `json:"diagnostics"`
	Error       *score.DomainError   `json:"error,omitempty"`
}

// RulePackSessionState owns the active lint.RulePack and enforces atomic fail-closed transitions.
type RulePackSessionState struct {
	catalog     RulePackCatalog
	defaultPack lint.RulePack
	active      lint.RulePack
	policy      RulePackPayloadPolicy
}

// NewRulePackSessionState initializes active state to the built-in choral rule pack.
func NewRulePackSessionState(catalog RulePackCatalog) *RulePackSessionState {
	choral, ok := catalog.Get(lint.PackIDChoral)
	if !ok {
		choral = lint.RulePack{ID: lint.PackIDChoral, Name: "Choral (SATB)", BuiltIn: true}
	}
	return &RulePackSessionState{
		catalog:     catalog,
		defaultPack: choral.Clone(),
		active:      choral.Clone(),
		policy:      DefaultRulePackPayloadPolicy(),
	}
}

// Active returns a cloned snapshot of the currently active rule pack.
func (s *RulePackSessionState) Active() lint.RulePack {
	return s.active.Clone()
}

// List returns built-in rule pack summaries in canonical order.
func (s *RulePackSessionState) List() []lint.RulePackSummary {
	out := s.catalog.List()
	if out == nil {
		return []lint.RulePackSummary{}
	}
	return out
}

// Reset restores the active rule pack back to the default choral pack.
func (s *RulePackSessionState) Reset() {
	s.active = s.defaultPack.Clone()
}

// Apply strictly validates reqJSON and atomically swaps active pack only on success.
func (s *RulePackSessionState) Apply(reqJSON string) (lint.RulePack, error) {
	if err := s.policy.ValidateLength(len(reqJSON)); err != nil {
		return lint.RulePack{}, err
	}
	if len(strings.TrimSpace(reqJSON)) == 0 {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidScore, "empty setRulePack request")
	}
	var wire struct {
		PackID     *string `json:"packId"`
		CustomJSON *string `json:"customJson"`
	}
	dec := json.NewDecoder(bytes.NewBufferString(reqJSON))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&wire); err != nil {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("invalid setRulePack JSON: %v", err))
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidScore, "unexpected trailing JSON data")
	}
	if (wire.PackID == nil) == (wire.CustomJSON == nil) {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidTarget, "setRulePack requires strictly one of packId or customJson")
	}
	var next lint.RulePack
	var err error
	if wire.PackID != nil {
		next, err = s.lookupBuiltIn(*wire.PackID)
	} else {
		next, err = s.parseCustom(*wire.CustomJSON)
	}
	if err != nil {
		return lint.RulePack{}, err
	}
	s.active = next.Clone()
	return next.Clone(), nil
}

// ResolveOverride resolves a one-off built-in pack ID or raw custom JSON without mutating active state.
func (s *RulePackSessionState) ResolveOverride(optArg string) (lint.RulePack, error) {
	if err := s.policy.ValidateLength(len(optArg)); err != nil {
		return lint.RulePack{}, err
	}
	trimmed := strings.TrimSpace(optArg)
	if strings.HasPrefix(trimmed, "{") {
		return lint.ParseRulePackJSON([]byte(trimmed))
	}
	return s.lookupBuiltIn(trimmed)
}

func (s *RulePackSessionState) lookupBuiltIn(id string) (lint.RulePack, error) {
	if id == "" {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidTarget, "packId must not be empty")
	}
	pack, ok := s.catalog.Get(id)
	if !ok {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("unknown rule pack %q", id))
	}
	return pack, nil
}

func (s *RulePackSessionState) parseCustom(raw string) (lint.RulePack, error) {
	if err := s.policy.ValidateLength(len(raw)); err != nil {
		return lint.RulePack{}, err
	}
	return lint.ParseRulePackJSON([]byte(raw))
}
