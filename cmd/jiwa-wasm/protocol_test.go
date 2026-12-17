package main

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func TestWasmProtocolBridge(t *testing.T) {
	h := NewBridgeHandler()

	initRaw := h.NewSession()
	var initResp SessionInitResponse
	if err := json.Unmarshal([]byte(initRaw), &initResp); err != nil {
		t.Fatalf("unmarshal NewSession: %v", err)
	}
	if !initResp.Ok || initResp.Score == nil || len(initResp.Score.MeasureMap) != 4 {
		t.Fatalf("unexpected NewSession response: %s", initRaw)
	}

	// Single-measure PutEvent returns ScoreDelta (not fullScore).
	mID := initResp.Score.MeasureMap[0].MeasureID
	vID := initResp.Score.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
	dispRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + string(mID) + `","voiceId":"` + string(vID) + `","offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitchInput":{"step":"C"}}`)
	var dispResp DispatchResponse
	if err := json.Unmarshal([]byte(dispRaw), &dispResp); err != nil {
		t.Fatalf("unmarshal Dispatch: %v", err)
	}
	if !dispResp.Ok || dispResp.Delta == nil || dispResp.FullScore != nil || dispResp.CreatedEventID == "" {
		t.Fatalf("expected delta response on single-measure PutEvent, got %s", dispRaw)
	}
	if len(dispResp.Delta.UpdatedMeasures) != 1 {
		t.Fatalf("expected 1 updated measure in delta, got %d", len(dispResp.Delta.UpdatedMeasures))
	}

	// Error response leaves state untouched and returns typed DomainError.
	errRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + string(mID) + `","voiceId":"` + string(vID) + `","offset":{"num":3,"den":4},"kind":"note","duration":{"num":1,"den":2},"pitch":{"step":"F","alter":0,"octave":4}}`)
	var errResp DispatchResponse
	if err := json.Unmarshal([]byte(errRaw), &errResp); err != nil {
		t.Fatalf("unmarshal error Dispatch: %v", err)
	}
	if errResp.Ok || errResp.Error == nil || errResp.Error.Code != core.ErrBarOverflow {
		t.Fatalf("expected ErrBarOverflow response, got %s", errRaw)
	}

	// Undo / Redo / MarkClean / CompilePlayback / ExportJSON / LoadJSON.
	undoRaw := h.Undo()
	if !strings.Contains(undoRaw, `"canRedo":true`) {
		t.Fatalf("expected canRedo:true after Undo, got %s", undoRaw)
	}
	redoRaw := h.Redo()
	if !strings.Contains(redoRaw, `"canUndo":true`) {
		t.Fatalf("expected canUndo:true after Redo, got %s", redoRaw)
	}
	cleanRaw := h.MarkClean()
	if !strings.Contains(cleanRaw, `"isDirty":false`) {
		t.Fatalf("expected isDirty:false after MarkClean, got %s", cleanRaw)
	}

	pbRaw := h.CompilePlayback()
	var plan core.PlaybackPlan
	if err := json.Unmarshal([]byte(pbRaw), &plan); err != nil {
		t.Fatalf("unmarshal CompilePlayback: %v", err)
	}
	if plan.TotalDurationSec != 8.0 {
		t.Fatalf("expected 8.0s for 4 bars 4/4 at 120 BPM, got %v", plan.TotalDurationSec)
	}

	exported := h.ExportJSON()
	loadRaw := h.LoadJSON(exported)
	var loadResp DispatchResponse
	if err := json.Unmarshal([]byte(loadRaw), &loadResp); err != nil || !loadResp.Ok || loadResp.FullScore == nil {
		t.Fatalf("expected valid FullScore on LoadJSON, got %s", loadRaw)
	}
}

func TestWasmProtocol300MeasureDeltaPayloadSize(t *testing.T) {
	h := NewBridgeHandler()
	for i := 0; i < 296; i++ {
		raw := h.Dispatch(`{"type":"AppendMeasure"}`)
		if !strings.Contains(raw, `"ok":true`) {
			t.Fatalf("AppendMeasure %d failed: %s", i, raw)
		}
	}
	// On >16 measures, even AppendMeasure emits compact ScoreDelta instead of fullScore!
	appendRaw := h.Dispatch(`{"type":"AppendMeasure"}`)
	var resp DispatchResponse
	if err := json.Unmarshal([]byte(appendRaw), &resp); err != nil {
		t.Fatalf("unmarshal >16 AppendMeasure: %v", err)
	}
	if resp.FullScore != nil || resp.Delta == nil || !resp.Delta.MeasureOrderChanged {
		t.Fatalf("expected compact ScoreDelta on >16 measures, got fullScore=%v delta=%v", resp.FullScore != nil, resp.Delta)
	}
}

func TestWasmProtocolDeleteMeasureUndoRedoOver16Measures(t *testing.T) {
	h := NewBridgeHandler()
	// Grow from 4 to 18 measures (>16 delta threshold).
	for len(h.session.Snapshot().MeasureMap) < 18 {
		raw := h.Dispatch(`{"type":"AppendMeasure"}`)
		if !strings.Contains(raw, `"ok":true`) {
			t.Fatalf("AppendMeasure failed: %s", raw)
		}
	}

	snap := h.session.Snapshot()
	m0 := string(snap.MeasureMap[0].MeasureID)
	m1 := string(snap.MeasureMap[1].MeasureID)
	m5 := string(snap.MeasureMap[5].MeasureID)

	// 1. Delete middle measure (index > 0) -> Undo -> Redo.
	delMidRaw := h.Dispatch(`{"type":"DeleteMeasure","measureId":"` + m5 + `"}`)
	var delMidResp DispatchResponse
	if err := json.Unmarshal([]byte(delMidRaw), &delMidResp); err != nil || !delMidResp.Ok || delMidResp.Delta == nil {
		t.Fatalf("DeleteMeasure(m5) expected delta, got %s", delMidRaw)
	}

	undoMidRaw := h.Undo()
	var undoMidResp DispatchResponse
	if err := json.Unmarshal([]byte(undoMidRaw), &undoMidResp); err != nil || !undoMidResp.Ok || undoMidResp.Delta == nil {
		t.Fatalf("Undo DeleteMeasure(m5) expected delta, got %s", undoMidRaw)
	}
	foundRestored := false
	for _, up := range undoMidResp.Delta.UpdatedMeasures {
		if up.MeasureID == m5 {
			foundRestored = true
		}
	}
	if !foundRestored {
		t.Fatalf("Undo DeleteMeasure(m5) delta.UpdatedMeasures missing restored %s: %+v", m5, undoMidResp.Delta.UpdatedMeasures)
	}

	// 2. Delete Bar 0 (index == 0) -> Undo -> Redo.
	delBar0Raw := h.Dispatch(`{"type":"DeleteMeasure","measureId":"` + m0 + `"}`)
	var delBar0Resp DispatchResponse
	if err := json.Unmarshal([]byte(delBar0Raw), &delBar0Resp); err != nil || !delBar0Resp.Ok || delBar0Resp.Delta == nil {
		t.Fatalf("DeleteMeasure(m0) expected delta, got %s", delBar0Raw)
	}
	if len(delBar0Resp.Delta.UpdatedMeasures) == 0 || delBar0Resp.Delta.UpdatedMeasures[0].MeasureID != m1 {
		t.Fatalf("DeleteMeasure(m0) should emit promoted %s in UpdatedMeasures, got %+v", m1, delBar0Resp.Delta.UpdatedMeasures)
	}

	undoBar0Raw := h.Undo()
	var undoBar0Resp DispatchResponse
	if err := json.Unmarshal([]byte(undoBar0Raw), &undoBar0Resp); err != nil || !undoBar0Resp.Ok || undoBar0Resp.Delta == nil {
		t.Fatalf("Undo DeleteMeasure(m0) expected delta, got %s", undoBar0Raw)
	}
	updatedIDs := map[string]core.MeasureMeta{}
	for _, up := range undoBar0Resp.Delta.UpdatedMeasures {
		updatedIDs[up.MeasureID] = up.Meta
	}
	if _, ok := updatedIDs[m0]; !ok {
		t.Fatalf("Undo DeleteMeasure(m0) missing restored %s in UpdatedMeasures", m0)
	}
	m1Meta, ok := updatedIDs[m1]
	if !ok {
		t.Fatalf("Undo DeleteMeasure(m0) missing demoted Bar 1 (%s) in UpdatedMeasures", m1)
	}
	if m1Meta.TimeSignature != nil || m1Meta.KeySignature != nil || m1Meta.Tempo != nil {
		t.Fatalf("demoted Bar 1 (%s) should have nil migrated header fields, got %+v", m1, m1Meta)
	}

	redoBar0Raw := h.Redo()
	if !strings.Contains(redoBar0Raw, `"ok":true`) {
		t.Fatalf("Redo DeleteMeasure(m0) failed: %s", redoBar0Raw)
	}
}
