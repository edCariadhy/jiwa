package main

import (
	"bytes"
	"encoding/json"
	"errors"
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

// BridgeHandler encapsulates a single-threaded *session.Session with pure JSON envelope routing.
type BridgeHandler struct {
	session  *session.Session
	compiler playback.DefaultPlaybackCompiler
	linter   lint.ChoralLinter
	dsl      dsl.DslParser
	xml      musicxml.MusicXMLCodec
	links    score.RehearsalLinkCodec
}

// NewBridgeHandler creates a BridgeHandler initialized with the default 4-bar 4/4 score.
func NewBridgeHandler() *BridgeHandler {
	return &BridgeHandler{session: session.New()}
}

// NewSession resets the active session and returns the initial Score + HistoryMeta JSON.
func (h *BridgeHandler) NewSession() string {
	h.session = session.New()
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

// Lint runs the pure-Go choral linter on the active score snapshot.
func (h *BridgeHandler) Lint() string {
	return marshalCompact(h.nonNilDiagnostics())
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

// ImportMusicXML imports MusicXML v1, replaces active score on success, and returns sorted warnings.
func (h *BridgeHandler) ImportMusicXML(rawXML string) string {
	res, err := h.xml.Import([]byte(rawXML))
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
	diags := h.linter.Analyze(h.session.Snapshot())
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
