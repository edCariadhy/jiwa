package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"strings"

	"github.com/jiwa/jiwa/pkg/core"
)

// SessionInitResponse matches the JSON returned by globalThis.__jiwaCore.newSession().
type SessionInitResponse struct {
	Ok      bool             `json:"ok"`
	Score   *core.Score      `json:"score"`
	History core.HistoryMeta `json:"history"`
}

// DispatchResponse matches the frozen TypeScript DispatchResult contract.
type DispatchResponse struct {
	Ok                 bool              `json:"ok"`
	History            core.HistoryMeta  `json:"history"`
	AffectedMeasureIDs []string          `json:"affectedMeasureIds,omitempty"`
	CreatedEventID     string            `json:"createdEventId,omitempty"`
	Delta              *core.ScoreDelta  `json:"delta,omitempty"`
	FullScore          *core.Score       `json:"fullScore,omitempty"`
	Error              *core.DomainError `json:"error,omitempty"`
}

// BridgeHandler encapsulates a single-threaded *core.Session with pure JSON envelope routing.
type BridgeHandler struct {
	session *core.Session
}

// NewBridgeHandler creates a BridgeHandler initialized with the default 4-bar 4/4 score.
func NewBridgeHandler() *BridgeHandler {
	return &BridgeHandler{session: core.NewSession()}
}

// NewSession resets the active session and returns the initial Score + HistoryMeta JSON.
func (h *BridgeHandler) NewSession() string {
	h.session = core.NewSession()
	return marshalCompact(SessionInitResponse{
		Ok:      true,
		Score:   h.session.Snapshot(),
		History: h.session.HistoryMeta(),
	})
}

// Dispatch parses cmdJSON and executes it atomically through core.Session.
func (h *BridgeHandler) Dispatch(cmdJSON string) string {
	cmd, err := core.UnmarshalCommand([]byte(cmdJSON))
	if err != nil {
		return h.errorResponse(err)
	}
	outcome, err := h.session.Dispatch(cmd)
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// Undo reverts the latest ScorePatch and returns DispatchResponse JSON.
func (h *BridgeHandler) Undo() string {
	outcome, err := h.session.Undo()
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// Redo reapplies the latest undone ScorePatch and returns DispatchResponse JSON.
func (h *BridgeHandler) Redo() string {
	outcome, err := h.session.Redo()
	if err != nil {
		return h.errorResponse(err)
	}
	return h.outcomeResponse(outcome)
}

// CompilePlayback compiles the current Score into a gapless PlaybackPlan JSON.
func (h *BridgeHandler) CompilePlayback() string {
	plan, err := h.session.CompilePlayback()
	if err != nil {
		return h.errorResponse(err)
	}
	b, err := core.MarshalPlaybackPlan(plan)
	if err != nil {
		return h.errorResponse(err)
	}
	return string(b)
}

// ExportJSON returns canonical 2-space indented .jiwa.json v1.0 using the same encoder as jiwa-cli.
func (h *BridgeHandler) ExportJSON() string {
	b, err := core.MarshalCanonicalJSON(h.session.Snapshot())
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
	})
}

// MarkClean marks the current revision saved and returns HistoryMeta JSON.
func (h *BridgeHandler) MarkClean() string {
	return marshalCompact(h.session.MarkClean())
}

func (h *BridgeHandler) outcomeResponse(outcome core.DispatchOutcome) string {
	snap := h.session.Snapshot()
	resp := DispatchResponse{
		Ok:                 true,
		History:            outcome.History,
		AffectedMeasureIDs: nonNilStrings(outcome.AffectedMeasures),
		CreatedEventID:     outcome.CreatedEventID,
	}
	if !outcome.Changed {
		emptyDelta := core.ScoreDelta{
			NextID:              snap.NextID,
			MeasureOrderChanged: false,
			UpdatedMeasures:     []core.MeasurePatch{},
		}
		resp.Delta = &emptyDelta
		return marshalCompact(resp)
	}

	if !outcome.Patch.MeasureOrderChanged || len(snap.MeasureMap) > 16 {
		delta := outcome.Patch.ToScoreDelta(snap)
		resp.Delta = &delta
	} else {
		resp.FullScore = snap
	}
	return marshalCompact(resp)
}

func (h *BridgeHandler) errorResponse(err error) string {
	var domErr *core.DomainError
	if !errors.As(err, &domErr) {
		domErr = core.NewDomainError(core.ErrInvalidScore, err.Error())
	}
	return marshalCompact(DispatchResponse{
		Ok:      false,
		History: h.session.HistoryMeta(),
		Error:   domErr,
	})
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
