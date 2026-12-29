package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/dsl"
	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

// SessionInitResponse matches the JSON returned by globalThis.__jiwaCore.newSession().
type SessionInitResponse struct {
	Ok      bool                `json:"ok"`
	Score   *score.Score        `json:"score"`
	History session.HistoryMeta `json:"history"`
}

// DispatchResponse matches the frozen TypeScript DispatchResult contract.
type DispatchResponse struct {
	Ok                 bool                `json:"ok"`
	History            session.HistoryMeta `json:"history"`
	AffectedMeasureIDs []string            `json:"affectedMeasureIds,omitempty"`
	CreatedEventID     string              `json:"createdEventId,omitempty"`
	Delta              *score.Delta        `json:"delta,omitempty"`
	FullScore          *score.Score        `json:"fullScore,omitempty"`
	Diagnostics        []lint.Diagnostic   `json:"diagnostics"`
	Warnings           []musicxml.Warning  `json:"warnings,omitempty"`
	Error              *score.DomainError  `json:"error,omitempty"`
	DslError           *dsl.SyntaxError    `json:"dslError,omitempty"`
}

// RehearsalDecodeBridgeResponse merges RehearsalLinkDecodeResult with Session history & diagnostics.
type RehearsalDecodeBridgeResponse struct {
	Ok          bool                      `json:"ok"`
	Score       *score.Score              `json:"score,omitempty"`
	Params      score.RehearsalLinkParams `json:"params,omitempty"`
	History     session.HistoryMeta       `json:"history"`
	Diagnostics []lint.Diagnostic         `json:"diagnostics"`
	Error       *score.DomainError        `json:"error,omitempty"`
}

const (
	// MinWasmImportBytes is the smallest permitted payload length for importMusicXml.
	MinWasmImportBytes = 1
	// MaxWasmImportBytes caps raw import payloads at 32 MiB before Go allocation.
	MaxWasmImportBytes = 32 << 20
)

// ImportPayloadPolicy enforces bounded byte lengths at the JS<->WASM import boundary.
type ImportPayloadPolicy struct {
	MinBytes int
	MaxBytes int
}

// DefaultImportPayloadPolicy returns the canonical 1 B..32 MiB import policy.
func DefaultImportPayloadPolicy() ImportPayloadPolicy {
	return ImportPayloadPolicy{
		MinBytes: MinWasmImportBytes,
		MaxBytes: MaxWasmImportBytes,
	}
}

// ValidateLength rejects payload lengths outside [MinBytes, MaxBytes].
func (p ImportPayloadPolicy) ValidateLength(n int) error {
	if n < p.MinBytes || n > p.MaxBytes {
		return score.NewDomainError(
			score.ErrUnsupportedMusicXML,
			fmt.Sprintf("import payload size %d exceeds %d..%d byte limit", n, p.MinBytes, p.MaxBytes),
		)
	}
	return nil
}

// ValidateBytes validates a Go byte slice length against the policy bounds.
func (p ImportPayloadPolicy) ValidateBytes(raw []byte) error {
	return p.ValidateLength(len(raw))
}

// BridgeHandler encapsulates a single-threaded *session.Session with pure JSON envelope routing.
type BridgeHandler struct {
	session        *session.Session
	compiler       playback.DefaultPlaybackCompiler
	rulePacks      *RulePackSessionState
	rulePackPolicy RulePackPayloadPolicy
	dsl            dsl.DslParser
	xml            musicxml.MusicXMLCodec
	links          score.RehearsalLinkCodec
	importPolicy   ImportPayloadPolicy
}

// NewBridgeHandler creates a BridgeHandler initialized with the default 4-bar 4/4 score.
func NewBridgeHandler() *BridgeHandler {
	return &BridgeHandler{
		session:        session.New(),
		rulePacks:      NewRulePackSessionState(lint.DefaultRulePackRegistry()),
		rulePackPolicy: DefaultRulePackPayloadPolicy(),
		importPolicy:   DefaultImportPayloadPolicy(),
	}
}

// NewSession resets the active session and active rule pack, returning Score + HistoryMeta JSON.
func (h *BridgeHandler) NewSession() string {
	h.session = session.New()
	h.rulePacks.Reset()
	return marshalCompact(SessionInitResponse{
		Ok:      true,
		Score:   h.session.Snapshot(),
		History: h.session.HistoryMeta(),
	})
}

// NewPreset initializes a fresh ensemble preset and returns DispatchResponse JSON with fullScore.
func (h *BridgeHandler) NewPreset(presetJSON string) string {
	preset := strings.TrimSpace(presetJSON)
	if strings.HasPrefix(preset, "{") {
		var obj struct {
			Preset score.EnsemblePreset `json:"preset"`
		}
		if err := json.Unmarshal([]byte(preset), &obj); err != nil {
			return h.errorResponse(score.NewDomainError(score.ErrInvalidTarget, err.Error()))
		}
		preset = string(obj.Preset)
	} else {
		preset = strings.Trim(preset, `"`)
	}
	outcome, err := h.session.ResetPreset(score.EnsemblePreset(preset))
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// Dispatch parses cmdJSON and executes it atomically through score.Session.
func (h *BridgeHandler) Dispatch(cmdJSON string) string {
	cmd, err := score.UnmarshalCommand([]byte(cmdJSON))
	if err != nil {
		return h.errorResponse(err)
	}
	outcome, err := h.session.Dispatch(cmd)
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// ParseDslAndApply parses a Mini-DSL or Lyric Strip request and commits atomically.
func (h *BridgeHandler) ParseDslAndApply(reqJSON string) string {
	var req dsl.ParseRequest
	if err := json.Unmarshal([]byte(reqJSON), &req); err != nil {
		return h.errorResponse(score.NewDomainError(score.ErrDslSyntax, err.Error()))
	}
	batch, err := h.dsl.Parse(h.session.Snapshot(), req)
	if err != nil {
		var synErr *dsl.SyntaxError
		if errors.As(err, &synErr) {
			return marshalCompact(DispatchResponse{
				Ok:          false,
				History:     h.session.HistoryMeta(),
				Diagnostics: h.nonNilDiagnostics(),
				Error:       score.NewDomainError(score.ErrDslSyntax, synErr.Error()),
				DslError:    synErr,
			})
		}
		return h.errorResponse(err)
	}
	outcome, err := h.session.Dispatch(batch)
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// Undo reverts the latest Patch and returns DispatchResponse JSON.
func (h *BridgeHandler) Undo() string {
	outcome, err := h.session.Undo()
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// Redo reapplies the latest undone Patch and returns DispatchResponse JSON.
func (h *BridgeHandler) Redo() string {
	outcome, err := h.session.Redo()
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// ListRulePacks returns built-in rule pack summaries in canonical order.
func (h *BridgeHandler) ListRulePacks() string {
	return marshalCompact(h.rulePacks.List())
}

// SetRulePack validates reqJSON and atomically updates the active rule pack on success.
func (h *BridgeHandler) SetRulePack(reqJSON string) string {
	pack, err := h.rulePacks.Apply(reqJSON)
	if err != nil {
		return h.RejectRulePack(err)
	}
	return marshalCompact(SetRulePackResponse{
		Ok:          true,
		ActivePack:  pack.Summary(),
		Diagnostics: h.nonNilDiagnostics(),
	})
}

// RejectRulePack returns a fail-closed SetRulePackResponse carrying live activePack and diagnostics.
func (h *BridgeHandler) RejectRulePack(err error) string {
	return marshalCompact(SetRulePackResponse{
		Ok:          false,
		ActivePack:  h.rulePacks.Active().Summary(),
		Diagnostics: h.nonNilDiagnostics(),
		Error:       score.ToDomainError(err),
	})
}

// Lint runs the active rule pack, or a stateless one-off override if optPackArg is supplied.
func (h *BridgeHandler) Lint(optPackArg ...string) string {
	if len(optPackArg) == 0 {
		return marshalCompact(h.nonNilDiagnostics())
	}
	trimmed := strings.TrimSpace(optPackArg[0])
	if trimmed == "" || trimmed == "undefined" || trimmed == "null" {
		return marshalCompact(h.nonNilDiagnostics())
	}
	pack, err := h.rulePacks.ResolveOverride(optPackArg[0])
	if err != nil {
		return h.errorResponse(err)
	}
	diags := lint.AnalyzeWithPack(h.session.Snapshot(), pack)
	if diags == nil {
		diags = []lint.Diagnostic{}
	}
	return marshalCompact(diags)
}

// CompilePlayback compiles the current Score into a gapless playback.Plan JSON.
func (h *BridgeHandler) CompilePlayback(optsJSON string) string {
	opts := playback.CompileOptions{Humanize: true}
	if strings.TrimSpace(optsJSON) != "" && strings.TrimSpace(optsJSON) != "undefined" {
		if err := json.Unmarshal([]byte(optsJSON), &opts); err != nil {
			return h.errorResponse(score.NewDomainError(score.ErrInvalidScore, err.Error()))
		}
	}
	plan, err := h.compiler.Compile(h.session.Snapshot(), h.session.HistoryMeta().Revision, opts)
	if err != nil {
		return h.errorResponse(err)
	}
	b, err := playback.MarshalPlan(plan)
	if err != nil {
		return h.errorResponse(err)
	}
	return string(b)
}

// ExportJSON returns canonical 2-space indented .jiwa.json v2.0 using the same encoder as jiwa-cli.
func (h *BridgeHandler) ExportJSON() string {
	b, err := score.EncodeJSON(h.session.Snapshot())
	if err != nil {
		return h.errorResponse(err)
	}
	return string(b)
}

// LoadJSON validates and replaces the active Score, returning fullScore on success.
func (h *BridgeHandler) LoadJSON(rawJSON string) string {
	outcome, err := h.session.LoadJSON([]byte(rawJSON))
	if err != nil {
		return h.errorResponse(err)
	}
	return marshalCompact(DispatchResponse{
		Ok:                 true,
		History:            outcome.History,
		AffectedMeasureIDs: nonNilStrings(outcome.AffectedMeasures),
		FullScore:          h.session.Snapshot(),
		Diagnostics:        h.nonNilDiagnostics(),
	})
}

// ImportMusicXMLBytes imports raw MusicXML/MXL bytes, replaces active score on success, and returns sorted warnings.
func (h *BridgeHandler) ImportMusicXMLBytes(raw []byte) string {
	if err := h.importPolicy.ValidateBytes(raw); err != nil {
		return h.errorResponse(err)
	}
	res, err := h.xml.Import(raw)
	if err != nil {
		return h.errorResponse(err)
	}
	outcome, err := h.session.LoadScore(res.Score)
	if err != nil {
		return h.errorResponse(err)
	}
	return marshalCompact(DispatchResponse{
		Ok:                 true,
		History:            outcome.History,
		AffectedMeasureIDs: nonNilStrings(outcome.AffectedMeasures),
		FullScore:          h.session.Snapshot(),
		Diagnostics:        h.nonNilDiagnostics(),
		Warnings:           res.Warnings,
	})
}

// ImportMusicXML imports MusicXML text, delegating to ImportMusicXMLBytes for identical bounds and semantics.
func (h *BridgeHandler) ImportMusicXML(rawXML string) string {
	return h.ImportMusicXMLBytes([]byte(rawXML))
}

// RejectImport returns an ErrUnsupportedMusicXML envelope carrying live session history and diagnostics.
func (h *BridgeHandler) RejectImport(reason string) string {
	return h.errorResponse(score.NewDomainError(score.ErrUnsupportedMusicXML, reason))
}

// ExportMusicXML exports the active score as MusicXML v1 <score-partwise>.
func (h *BridgeHandler) ExportMusicXML() string {
	b, err := h.xml.Export(h.session.Snapshot())
	if err != nil {
		return h.errorResponse(err)
	}
	return string(b)
}

// EncodeRehearsalLink encodes the active score into a #s=1.<jw1> hash.
func (h *BridgeHandler) EncodeRehearsalLink(paramsJSON string) string {
	params := score.RehearsalLinkParams{Mode: "rehearse", Focus: "all"}
	if strings.TrimSpace(paramsJSON) != "" && strings.TrimSpace(paramsJSON) != "undefined" {
		if err := json.Unmarshal([]byte(paramsJSON), &params); err != nil {
			domErr := score.NewDomainError(score.ErrInvalidTarget, err.Error())
			return marshalCompact(score.RehearsalLinkEncodeResult{Ok: false, Error: domErr})
		}
	}
	res, _ := h.links.Encode(h.session.Snapshot(), params)
	return marshalCompact(res)
}

// DecodeRehearsalLink decodes a #s=1.<jw1> hash and replaces the active score cleanly.
func (h *BridgeHandler) DecodeRehearsalLink(hash string) string {
	res, err := h.links.Decode(hash)
	if err != nil || !res.Ok {
		domErr := res.Error
		if domErr == nil {
			domErr = score.ToDomainError(err)
		}
		return marshalCompact(RehearsalDecodeBridgeResponse{
			Ok:          false,
			History:     h.session.HistoryMeta(),
			Diagnostics: h.nonNilDiagnostics(),
			Error:       domErr,
		})
	}
	outcome, err := h.session.LoadScore(res.Score)
	if err != nil {
		return marshalCompact(RehearsalDecodeBridgeResponse{
			Ok:          false,
			History:     h.session.HistoryMeta(),
			Diagnostics: h.nonNilDiagnostics(),
			Error:       score.ToDomainError(err),
		})
	}
	return marshalCompact(RehearsalDecodeBridgeResponse{
		Ok:          true,
		Score:       h.session.Snapshot(),
		Params:      res.Params,
		History:     outcome.History,
		Diagnostics: h.nonNilDiagnostics(),
	})
}

// MarkClean marks the current revision saved and returns HistoryMeta JSON.
func (h *BridgeHandler) MarkClean() string {
	return marshalCompact(h.session.MarkClean())
}

func (h *BridgeHandler) outcomeResponse(outcome session.DispatchOutcome) string {
	snap := h.session.Snapshot()
	resp := DispatchResponse{
		Ok:                 true,
		History:            outcome.History,
		AffectedMeasureIDs: nonNilStrings(outcome.AffectedMeasures),
		CreatedEventID:     outcome.CreatedEventID,
		Diagnostics:        h.nonNilDiagnostics(),
	}
	if !outcome.Changed {
		emptyDelta := score.Delta{
			NextID:              snap.NextID,
			MeasureOrderChanged: false,
			UpdatedMeasures:     []score.MeasurePatch{},
		}
		resp.Delta = &emptyDelta
		return marshalCompact(resp)
	}

	if !outcome.FullScoreReset && !outcome.Patch.StructureChanged && (!outcome.Patch.MeasureOrderChanged || len(snap.MeasureMap) > 16) {
		delta := outcome.Patch.ToDelta(snap)
		resp.Delta = &delta
	} else {
		resp.FullScore = snap
	}
	return marshalCompact(resp)
}

func (h *BridgeHandler) errorResponse(err error) string {
	return marshalCompact(DispatchResponse{
		Ok:          false,
		History:     h.session.HistoryMeta(),
		Diagnostics: h.nonNilDiagnostics(),
		Error:       score.ToDomainError(err),
	})
}

func (h *BridgeHandler) nonNilDiagnostics() []lint.Diagnostic {
	diags := lint.AnalyzeWithPack(h.session.Snapshot(), h.rulePacks.Active())
	if diags == nil {
		return []lint.Diagnostic{}
	}
	return diags
}

func nonNilStrings(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func marshalCompact(v any) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
	return strings.TrimSuffix(buf.String(), "\n")
}
