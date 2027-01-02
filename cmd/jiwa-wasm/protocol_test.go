package main

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/mcp"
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

	mID := initResp.Score.MeasureMap[0].MeasureID
	vID := initResp.Score.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
	dispRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + string(mID) + `","voiceId":"` + vID + `","offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitchInput":{"step":"C"}}`)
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

	errRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + string(mID) + `","voiceId":"` + vID + `","offset":{"num":3,"den":4},"kind":"note","duration":{"num":1,"den":2},"pitch":{"step":"F","alter":0,"octave":4}}`)
	var errResp DispatchResponse
	if err := json.Unmarshal([]byte(errRaw), &errResp); err != nil {
		t.Fatalf("unmarshal error Dispatch: %v", err)
	}
	if errResp.Ok || errResp.Error == nil || errResp.Error.Code != score.ErrBarOverflow {
		t.Fatalf("expected ErrBarOverflow response, got %s", errRaw)
	}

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

	pbRaw := h.CompilePlayback(`{"humanize":false}`)
	var plan playback.Plan
	if err := json.Unmarshal([]byte(pbRaw), &plan); err != nil {
		t.Fatalf("unmarshal CompilePlayback: %v", err)
	}
	if plan.TotalDurationSec != 8.0 {
		t.Fatalf("expected 8.0s for 4 bars 4/4 at 120 BPM, got %v", plan.TotalDurationSec)
	}

	// Epic 2 methods: NewPreset, ParseDslAndApply, Lint, ExportMusicXML/ImportMusicXML, Encode/DecodeRehearsalLink
	presetRaw := h.NewPreset(`"satb-choir"`)
	var presetResp DispatchResponse
	if err := json.Unmarshal([]byte(presetRaw), &presetResp); err != nil || !presetResp.Ok || presetResp.FullScore == nil || len(presetResp.FullScore.Parts) != 4 {
		t.Fatalf("NewPreset failed: %s (%v)", presetRaw, err)
	}
	satbM0 := string(presetResp.FullScore.MeasureMap[0].MeasureID)
	satbS0 := string(presetResp.FullScore.Parts[0].Staves[0].StaffID)
	satbV0 := presetResp.FullScore.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
	dslRaw := h.ParseDslAndApply(`{"input":"@mf g4:2 a4:4 f4:4","mode":"note","staffId":"` + satbS0 + `","measureId":"` + satbM0 + `","voiceId":"` + satbV0 + `","offset":{"num":0,"den":1}}`)
	if !strings.Contains(dslRaw, `"ok":true`) {
		t.Fatalf("ParseDslAndApply failed: %s", dslRaw)
	}
	badDslRaw := h.ParseDslAndApply(`{"input":"g4:3","mode":"note","staffId":"` + satbS0 + `","measureId":"` + satbM0 + `","voiceId":"` + satbV0 + `","offset":{"num":0,"den":1}}`)
	if !strings.Contains(badDslRaw, `"ErrDslSyntax"`) || !strings.Contains(badDslRaw, `"column":4`) {
		t.Fatalf("expected DslSyntaxError at col 4, got %s", badDslRaw)
	}
	xmlOut := h.ExportMusicXML()
	if !strings.Contains(xmlOut, "<score-partwise") {
		t.Fatalf("ExportMusicXML failed: %s", xmlOut)
	}
	impOut := h.ImportMusicXML(xmlOut)
	if !strings.Contains(impOut, `"ok":true`) {
		t.Fatalf("ImportMusicXML failed: %s", impOut)
	}
	encOut := h.EncodeRehearsalLink(`{"mode":"rehearse","focus":"a","loop":{"startBar":1,"endBar":4},"rate":0.8}`)
	var encRes score.RehearsalLinkEncodeResult
	if err := json.Unmarshal([]byte(encOut), &encRes); err != nil || !encRes.Ok {
		t.Fatalf("EncodeRehearsalLink failed: %s", encOut)
	}
	decOut := h.DecodeRehearsalLink(encRes.Hash)
	if !strings.Contains(decOut, `"ok":true`) || !strings.Contains(decOut, `"focus":"a"`) {
		t.Fatalf("DecodeRehearsalLink failed: %s", decOut)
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
	updatedIDs := map[string]score.MeasureMeta{}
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

func TestImportPayloadPolicyValidateLength(t *testing.T) {
	policy := DefaultImportPayloadPolicy()
	if policy.MinBytes != MinWasmImportBytes || policy.MaxBytes != MaxWasmImportBytes {
		t.Fatalf("unexpected policy bounds: %+v", policy)
	}
	if MinWasmImportBytes != 1 || MaxWasmImportBytes != 32<<20 {
		t.Fatalf("unexpected constants: min=%d max=%d", MinWasmImportBytes, MaxWasmImportBytes)
	}

	cases := []struct {
		name    string
		size    int
		wantErr bool
	}{
		{name: "zero", size: 0, wantErr: true},
		{name: "negative", size: -1, wantErr: true},
		{name: "min bound", size: 1, wantErr: false},
		{name: "max bound", size: 32 << 20, wantErr: false},
		{name: "over max", size: (32 << 20) + 1, wantErr: true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := policy.ValidateLength(tc.size)
			if !tc.wantErr {
				if err != nil {
					t.Fatalf("ValidateLength(%d) unexpected error: %v", tc.size, err)
				}
				return
			}
			var domErr *score.DomainError
			if !errors.As(err, &domErr) || domErr.Code != score.ErrUnsupportedMusicXML {
				t.Fatalf("ValidateLength(%d) want ErrUnsupportedMusicXML, got %v", tc.size, err)
			}
		})
	}
}

func TestBridgeImportMusicXMLBytesAndRejectImportPreserveSession(t *testing.T) {
	h := NewBridgeHandler()
	mID := h.session.Snapshot().MeasureMap[0].MeasureID
	vID := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

	// Mutate session so history is non-trivial (revision=1, isDirty=true, canUndo=true).
	dispRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + string(mID) + `","voiceId":"` + vID + `","offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitchInput":{"step":"C"}}`)
	if !strings.Contains(dispRaw, `"ok":true`) {
		t.Fatalf("setup Dispatch failed: %s", dispRaw)
	}
	beforeJSON := h.ExportJSON()
	beforeHistory := h.session.HistoryMeta()

	invalidCases := []struct {
		name string
		call func() string
	}{
		{name: "nil bytes", call: func() string { return h.ImportMusicXMLBytes(nil) }},
		{name: "empty bytes", call: func() string { return h.ImportMusicXMLBytes([]byte{}) }},
		{name: "corrupt bytes", call: func() string { return h.ImportMusicXMLBytes([]byte("PK\x03\x04\xff\x00\xfe")) }},
		{name: "reject import", call: func() string { return h.RejectImport("bad payload type") }},
	}

	for _, tc := range invalidCases {
		t.Run(tc.name, func(t *testing.T) {
			raw := tc.call()
			var resp DispatchResponse
			if err := json.Unmarshal([]byte(raw), &resp); err != nil {
				t.Fatalf("unmarshal response: %v (raw=%s)", err, raw)
			}
			if resp.Ok || resp.Error == nil || resp.Error.Code != score.ErrUnsupportedMusicXML {
				t.Fatalf("expected ErrUnsupportedMusicXML, got %s", raw)
			}
			if resp.History != beforeHistory {
				t.Fatalf("expected live history %+v, got %+v", beforeHistory, resp.History)
			}
			if resp.Diagnostics == nil {
				t.Fatalf("expected non-nil diagnostics slice in %s", raw)
			}
			if got := h.ExportJSON(); got != beforeJSON {
				t.Fatalf("active session score mutated after failed import")
			}
		})
	}

	// Valid bytes import succeeds and string ImportMusicXML remains backward-compatible.
	validXML := h.ExportMusicXML()
	byteRespRaw := h.ImportMusicXMLBytes([]byte(validXML))
	var byteResp DispatchResponse
	if err := json.Unmarshal([]byte(byteRespRaw), &byteResp); err != nil {
		t.Fatalf("unmarshal ImportMusicXMLBytes success: %v", err)
	}
	if !byteResp.Ok || byteResp.FullScore == nil || byteResp.Diagnostics == nil {
		t.Fatalf("expected ok FullScore from ImportMusicXMLBytes, got %s", byteRespRaw)
	}

	strRespRaw := h.ImportMusicXML(validXML)
	var strResp DispatchResponse
	if err := json.Unmarshal([]byte(strRespRaw), &strResp); err != nil || !strResp.Ok || strResp.FullScore == nil {
		t.Fatalf("expected ok FullScore from ImportMusicXML string, got %s (%v)", strRespRaw, err)
	}
}

func TestWasmProtocolChordsFourVoicesAndMxlCorpus(t *testing.T) {
	h := NewBridgeHandler()
	snap := h.session.Snapshot()
	mID := string(snap.MeasureMap[0].MeasureID)
	sID := string(snap.Parts[0].Staves[0].StaffID)
	v0ID := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

	// Put C4 root note then upgrade to chord via AddChordTone, pop via RemoveChordTone, replace via SetChordPitches.
	putRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + mID + `","voiceId":"` + v0ID + `","offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitch":{"step":"C","alter":0,"octave":4}}`)
	var putResp DispatchResponse
	if err := json.Unmarshal([]byte(putRaw), &putResp); err != nil || !putResp.Ok || putResp.CreatedEventID == "" {
		t.Fatalf("PutEvent root failed: %s (%v)", putRaw, err)
	}
	evID := putResp.CreatedEventID

	for _, cmd := range []string{
		`{"type":"AddChordTone","measureId":"` + mID + `","voiceId":"` + v0ID + `","eventId":"` + evID + `","pitch":{"step":"E","alter":0,"octave":4}}`,
		`{"type":"AddChordTone","measureId":"` + mID + `","voiceId":"` + v0ID + `","eventId":"` + evID + `","pitch":{"step":"G","alter":0,"octave":4}}`,
		`{"type":"RemoveChordTone","measureId":"` + mID + `","voiceId":"` + v0ID + `","eventId":"` + evID + `","pitch":{"step":"G","alter":0,"octave":4}}`,
		`{"type":"SetChordPitches","measureId":"` + mID + `","voiceId":"` + v0ID + `","eventId":"` + evID + `","pitches":[{"step":"G","alter":0,"octave":4},{"step":"C","alter":0,"octave":4},{"step":"E","alter":0,"octave":4}]}`,
		`{"type":"PutChord","partId":"` + string(snap.Parts[0].PartID) + `","staffId":"` + sID + `","measureId":"` + mID + `","voiceId":"` + v0ID + `","offset":{"num":1,"den":4},"duration":{"num":1,"den":4},"pitches":[{"step":"D","alter":0,"octave":4},{"step":"F","alter":0,"octave":4},{"step":"A","alter":0,"octave":4}]}`,
	} {
		raw := h.Dispatch(cmd)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok {
			t.Fatalf("chord command failed: %s -> %s (%v)", cmd, raw, err)
		}
	}

	// Add voices up to 4 (slots 1, 2, 3), verify 5th is rejected, remove slot 2, undo/redo.
	for i := 0; i < 3; i++ {
		raw := h.Dispatch(`{"type":"AddVoice","staffId":"` + sID + `","measureId":"` + mID + `"}`)
		if !strings.Contains(raw, `"ok":true`) {
			t.Fatalf("AddVoice %d failed: %s", i+2, raw)
		}
	}
	if len(h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices) != 4 {
		t.Fatalf("expected 4 voices on measure 0")
	}
	if raw := h.Dispatch(`{"type":"AddVoice","staffId":"` + sID + `","measureId":"` + mID + `"}`); strings.Contains(raw, `"ok":true`) {
		t.Fatalf("expected 5th AddVoice to be rejected, got %s", raw)
	}
	v2ID := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[2].VoiceID
	if raw := h.Dispatch(`{"type":"RemoveVoice","staffId":"` + sID + `","measureId":"` + mID + `","voiceId":"` + v2ID + `"}`); !strings.Contains(raw, `"ok":true`) {
		t.Fatalf("RemoveVoice slot 2 failed: %s", raw)
	}
	if len(h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices) != 3 {
		t.Fatalf("expected 3 voices after RemoveVoice")
	}
	if undoRaw := h.Undo(); !strings.Contains(undoRaw, `"ok":true`) || len(h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices) != 4 {
		t.Fatalf("Undo RemoveVoice failed: %s", undoRaw)
	}
	if redoRaw := h.Redo(); !strings.Contains(redoRaw, `"ok":true`) || len(h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices) != 3 {
		t.Fatalf("Redo RemoveVoice failed: %s", redoRaw)
	}

	// Import real corpus .mxl scores with chords & 4-voice textures via ImportMusicXMLBytes.
	for _, rel := range []string{
		"testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl",
		"testdata/corpus/ensemble/weber-concertino-clarinet.mxl",
	} {
		data, err := os.ReadFile(filepath.Join("..", "..", filepath.FromSlash(rel)))
		if err != nil {
			t.Fatalf("read %s: %v", rel, err)
		}
		raw := h.ImportMusicXMLBytes(data)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok || resp.FullScore == nil {
			t.Fatalf("ImportMusicXMLBytes(%s) failed: err=%v ok=%v", rel, err, resp.Ok)
		}
		for _, w := range resp.Warnings {
			if w.Code == "WarnChordTruncated" || w.Code == "WarnExtraVoiceDropped" {
				t.Fatalf("%s emitted forbidden warning %s: %s", rel, w.Code, w.Message)
			}
		}
	}
}

func TestWasmProtocolExpressionsAndUndoRedo(t *testing.T) {
	h := NewBridgeHandler()
	snap := h.session.Snapshot()
	mID := string(snap.MeasureMap[0].MeasureID)
	vID := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

	// Put a note at beat 0 and a chord at beat 1; leave trailing gap rest at beat 2.
	putNoteRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + mID + `","voiceId":"` + vID + `","offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitch":{"step":"C","alter":0,"octave":4}}`)
	var putNoteResp DispatchResponse
	if err := json.Unmarshal([]byte(putNoteRaw), &putNoteResp); err != nil || !putNoteResp.Ok {
		t.Fatalf("PutEvent note failed: %s (%v)", putNoteRaw, err)
	}
	noteID := putNoteResp.CreatedEventID

	putChordRaw := h.Dispatch(`{"type":"PutChord","measureId":"` + mID + `","voiceId":"` + vID + `","offset":{"num":1,"den":4},"duration":{"num":1,"den":4},"pitches":[{"step":"C","alter":0,"octave":4},{"step":"E","alter":0,"octave":4},{"step":"G","alter":0,"octave":4}]}`)
	var putChordResp DispatchResponse
	if err := json.Unmarshal([]byte(putChordRaw), &putChordResp); err != nil || !putChordResp.Ok {
		t.Fatalf("PutChord failed: %s (%v)", putChordRaw, err)
	}
	chordID := putChordResp.CreatedEventID

	events := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(events) < 3 || !events[2].IsRest() {
		t.Fatalf("expected trailing rest at index 2, got %+v", events)
	}
	restID := string(events[2].EventID)

	// ToggleArticulation & ToggleOrnament on note and chord.
	for _, cmd := range []string{
		`{"type":"ToggleArticulation","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + noteID + `","articulation":"staccato"}`,
		`{"type":"ToggleOrnament","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + noteID + `","ornament":"trill"}`,
		`{"type":"SetFermata","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + noteID + `","fermata":"normal"}`,
		`{"type":"SetFermata","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + chordID + `","fermata":"angled"}`,
		`{"type":"SetFermata","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + restID + `","fermata":"square"}`,
	} {
		raw := h.Dispatch(cmd)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok {
			t.Fatalf("expression command failed: %s -> %s (%v)", cmd, raw, err)
		}
	}

	evAfter := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(evAfter[0].Articulations) != 1 || evAfter[0].Articulations[0] != "staccato" {
		t.Fatalf("expected staccato on note, got %+v", evAfter[0].Articulations)
	}
	if len(evAfter[0].Ornaments) != 1 || evAfter[0].Ornaments[0] != "trill" {
		t.Fatalf("expected trill on note, got %+v", evAfter[0].Ornaments)
	}
	if evAfter[0].Fermata == nil || *evAfter[0].Fermata != "normal" {
		t.Fatalf("expected normal fermata on note, got %+v", evAfter[0].Fermata)
	}
	if evAfter[1].Fermata == nil || *evAfter[1].Fermata != "angled" {
		t.Fatalf("expected angled fermata on chord, got %+v", evAfter[1].Fermata)
	}
	if evAfter[2].Fermata == nil || *evAfter[2].Fermata != "square" {
		t.Fatalf("expected square fermata on rest, got %+v", evAfter[2].Fermata)
	}

	// Clear fermata on rest via null.
	clearRaw := h.Dispatch(`{"type":"SetFermata","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + restID + `","fermata":null}`)
	if !strings.Contains(clearRaw, `"ok":true`) {
		t.Fatalf("SetFermata null clear failed: %s", clearRaw)
	}
	if got := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events[2].Fermata; got != nil {
		t.Fatalf("expected cleared fermata on rest, got %+v", got)
	}

	// Undo/Redo restores byte-identically.
	afterClearJSON := h.ExportJSON()
	undoRaw := h.Undo()
	if !strings.Contains(undoRaw, `"ok":true`) {
		t.Fatalf("Undo failed: %s", undoRaw)
	}
	if got := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events[2].Fermata; got == nil || *got != "square" {
		t.Fatalf("expected square fermata restored after Undo, got %+v", got)
	}
	redoRaw := h.Redo()
	if !strings.Contains(redoRaw, `"ok":true`) {
		t.Fatalf("Redo failed: %s", redoRaw)
	}
	if got := h.ExportJSON(); got != afterClearJSON {
		t.Fatalf("expected byte-identical JSON after Redo")
	}

	// Rest rejects ToggleArticulation and ToggleOrnament with ErrInvalidTarget without mutating state.
	beforeRejectJSON := h.ExportJSON()
	for _, badCmd := range []string{
		`{"type":"ToggleArticulation","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + restID + `","articulation":"accent"}`,
		`{"type":"ToggleOrnament","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + restID + `","ornament":"turn"}`,
	} {
		raw := h.Dispatch(badCmd)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil {
			t.Fatalf("unmarshal bad expression resp: %v (%s)", err, raw)
		}
		if resp.Ok || resp.Error == nil || resp.Error.Code != score.ErrInvalidTarget {
			t.Fatalf("expected ErrInvalidTarget for %s, got %s", badCmd, raw)
		}
		if got := h.ExportJSON(); got != beforeRejectJSON {
			t.Fatalf("session mutated after rejected rest expression %s", badCmd)
		}
	}
}

func TestWasmProtocolGraceNotesTupletsAndMxlCorpus(t *testing.T) {
	h := NewBridgeHandler()
	snap := h.session.Snapshot()
	mID := string(snap.MeasureMap[0].MeasureID)
	sID := string(snap.Parts[0].Staves[0].StaffID)
	pID := string(snap.Parts[0].PartID)
	vID := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

	// Put a quarter note at beat 0 and a quarter note at beat 1.
	putRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + mID + `","voiceId":"` + vID + `","offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitch":{"step":"C","alter":0,"octave":4}}`)
	var putResp DispatchResponse
	if err := json.Unmarshal([]byte(putRaw), &putResp); err != nil || !putResp.Ok || putResp.CreatedEventID == "" {
		t.Fatalf("PutEvent note failed: %s (%v)", putRaw, err)
	}
	noteID := putResp.CreatedEventID

	// Reject ToggleGraceSlash on non-grace note with ErrInvalidTarget without mutating state.
	beforeRejectJSON := h.ExportJSON()
	badSlashRaw := h.Dispatch(`{"type":"ToggleGraceSlash","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + noteID + `"}`)
	var badSlashResp DispatchResponse
	if err := json.Unmarshal([]byte(badSlashRaw), &badSlashResp); err != nil {
		t.Fatalf("unmarshal bad ToggleGraceSlash: %v (%s)", err, badSlashRaw)
	}
	if badSlashResp.Ok || badSlashResp.Error == nil || badSlashResp.Error.Code != score.ErrInvalidTarget {
		t.Fatalf("expected ErrInvalidTarget for ToggleGraceSlash on non-grace note, got %s", badSlashRaw)
	}
	if got := h.ExportJSON(); got != beforeRejectJSON {
		t.Fatalf("session mutated after rejected ToggleGraceSlash")
	}

	// Insert acciaccatura before noteID.
	graceRaw := h.Dispatch(`{"type":"InsertGraceNote","partId":"` + pID + `","staffId":"` + sID + `","measureId":"` + mID + `","voiceId":"` + vID + `","targetEventId":"` + noteID + `","kind":"acciaccatura","displayDuration":{"num":1,"den":8},"pitch":{"step":"D","alter":0,"octave":4}}`)
	var graceResp DispatchResponse
	if err := json.Unmarshal([]byte(graceRaw), &graceResp); err != nil || !graceResp.Ok || graceResp.CreatedEventID == "" {
		t.Fatalf("InsertGraceNote failed: %s (%v)", graceRaw, err)
	}
	graceID := graceResp.CreatedEventID

	// ToggleGraceSlash flips acciaccatura -> appoggiatura.
	toggleRaw := h.Dispatch(`{"type":"ToggleGraceSlash","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + graceID + `"}`)
	var toggleResp DispatchResponse
	if err := json.Unmarshal([]byte(toggleRaw), &toggleResp); err != nil || !toggleResp.Ok {
		t.Fatalf("ToggleGraceSlash failed: %s (%v)", toggleRaw, err)
	}
	ev0 := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if ev0.Grace == nil || ev0.Grace.Kind != "appoggiatura" {
		t.Fatalf("expected appoggiatura after ToggleGraceSlash, got %+v", ev0.Grace)
	}

	// ApplyTuplet (3:2) on noteID creates 3 triplet events sharing a GroupID.
	tupletRaw := h.Dispatch(`{"type":"ApplyTuplet","measureId":"` + mID + `","voiceId":"` + vID + `","eventId":"` + noteID + `","actualNotes":3,"normalNotes":2}`)
	var tupletResp DispatchResponse
	if err := json.Unmarshal([]byte(tupletRaw), &tupletResp); err != nil || !tupletResp.Ok {
		t.Fatalf("ApplyTuplet failed: %s (%v)", tupletRaw, err)
	}
	eventsAfterTuplet := h.session.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(eventsAfterTuplet) < 4 || eventsAfterTuplet[1].Tuplet == nil {
		t.Fatalf("expected triplet events after ApplyTuplet, got %+v", eventsAfterTuplet)
	}
	groupID := eventsAfterTuplet[1].Tuplet.GroupID

	// RemoveTuplet dissolves groupID back to metric notation.
	afterTupletJSON := h.ExportJSON()
	remRaw := h.Dispatch(`{"type":"RemoveTuplet","measureId":"` + mID + `","voiceId":"` + vID + `","groupId":"` + groupID + `"}`)
	var remResp DispatchResponse
	if err := json.Unmarshal([]byte(remRaw), &remResp); err != nil || !remResp.Ok {
		t.Fatalf("RemoveTuplet failed: %s (%v)", remRaw, err)
	}
	afterRemoveJSON := h.ExportJSON()

	// Undo restores tuplet; Redo re-removes it byte-identically.
	if undoRaw := h.Undo(); !strings.Contains(undoRaw, `"ok":true`) {
		t.Fatalf("Undo RemoveTuplet failed: %s", undoRaw)
	}
	if got := h.ExportJSON(); got != afterTupletJSON {
		t.Fatalf("expected byte-identical JSON after Undo RemoveTuplet")
	}
	if redoRaw := h.Redo(); !strings.Contains(redoRaw, `"ok":true`) {
		t.Fatalf("Redo RemoveTuplet failed: %s", redoRaw)
	}
	if got := h.ExportJSON(); got != afterRemoveJSON {
		t.Fatalf("expected byte-identical JSON after Redo RemoveTuplet")
	}

	// Import Weber & Mozart .mxl corpus scores via ImportMusicXMLBytes with 0 grace/tuplet warnings.
	for _, rel := range []string{
		"testdata/corpus/ensemble/weber-concertino-clarinet.mxl",
		"testdata/corpus/chamber/mozart-k155-mvt1.mxl",
	} {
		data, err := os.ReadFile(filepath.Join("..", "..", filepath.FromSlash(rel)))
		if err != nil {
			t.Fatalf("read %s: %v", rel, err)
		}
		raw := h.ImportMusicXMLBytes(data)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok || resp.FullScore == nil {
			t.Fatalf("ImportMusicXMLBytes(%s) failed: err=%v ok=%v", rel, err, resp.Ok)
		}
		for _, w := range resp.Warnings {
			lower := strings.ToLower(string(w.Code) + " " + w.Message)
			if strings.Contains(lower, "grace") || strings.Contains(lower, "tuplet") || strings.Contains(lower, "time-modification") {
				t.Fatalf("%s emitted forbidden grace/tuplet warning %s: %s", rel, w.Code, w.Message)
			}
		}
	}
}

func TestWasmProtocolRepeatsVoltasBarlinesAndMxlCorpus(t *testing.T) {
	h := NewBridgeHandler()
	snap := h.session.Snapshot()
	m0 := string(snap.MeasureMap[0].MeasureID)
	m1 := string(snap.MeasureMap[1].MeasureID)
	m2 := string(snap.MeasureMap[2].MeasureID)
	m3 := string(snap.MeasureMap[3].MeasureID)

	// Invalid-target rejection leaves session byte-identical.
	beforeRejectJSON := h.ExportJSON()
	for _, badCmd := range []string{
		`{"type":"SetBarline","measureId":"m_missing","barlineRight":"double"}`,
		`{"type":"ToggleRepeat","measureId":"` + m0 + `","side":"start","times":3}`,
		`{"type":"SetVolta","measureIds":["` + m0 + `","` + m2 + `"],"numbers":[1]}`,
		`{"type":"ClearVolta","measureId":"m_missing","wholeGroup":true}`,
	} {
		raw := h.Dispatch(badCmd)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil {
			t.Fatalf("unmarshal bad repeat/volta resp: %v (%s)", err, raw)
		}
		if resp.Ok || resp.Error == nil {
			t.Fatalf("expected error for %s, got %s", badCmd, raw)
		}
		if got := h.ExportJSON(); got != beforeRejectJSON {
			t.Fatalf("session mutated after rejected command %s", badCmd)
		}
	}

	// SetBarline, ToggleRepeat (start, end with times:3), SetVolta (closed 1st + open 2nd), ClearVolta.
	for _, cmd := range []string{
		`{"type":"SetBarline","measureId":"` + m3 + `","barlineRight":"final"}`,
		`{"type":"ToggleRepeat","measureId":"` + m0 + `","side":"start"}`,
		`{"type":"ToggleRepeat","measureId":"` + m1 + `","side":"end","times":3}`,
		`{"type":"SetVolta","measureIds":["` + m1 + `","` + m2 + `"],"numbers":[1],"text":"1.","openRight":false}`,
		`{"type":"SetVolta","measureIds":["` + m3 + `"],"numbers":[2],"text":"2.","openRight":true}`,
	} {
		raw := h.Dispatch(cmd)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok {
			t.Fatalf("repeat/volta command failed: %s -> %s (%v)", cmd, raw, err)
		}
	}
	afterSet := h.session.Snapshot()
	if afterSet.MeasureMap[0].BarlineLeft != score.BarlineRepeatStart {
		t.Fatalf("expected repeat-start on m0, got %+v", afterSet.MeasureMap[0].BarlineLeft)
	}
	if afterSet.MeasureMap[1].BarlineRight != score.BarlineRepeatEnd || afterSet.MeasureMap[1].RepeatTimes != 3 {
		t.Fatalf("expected repeat-end x3 on m1, got barline=%+v times=%d", afterSet.MeasureMap[1].BarlineRight, afterSet.MeasureMap[1].RepeatTimes)
	}
	if afterSet.MeasureMap[1].Volta == nil || afterSet.MeasureMap[2].Volta == nil || afterSet.MeasureMap[1].Volta.GroupID != afterSet.MeasureMap[2].Volta.GroupID {
		t.Fatalf("expected contiguous 2-bar volta 1 on m1..m2, got %+v / %+v", afterSet.MeasureMap[1].Volta, afterSet.MeasureMap[2].Volta)
	}
	if afterSet.MeasureMap[3].Volta == nil || !afterSet.MeasureMap[3].Volta.OpenRight {
		t.Fatalf("expected open volta 2 on m3, got %+v", afterSet.MeasureMap[3].Volta)
	}

	// ClearVolta wholeGroup on m1 clears both m1 and m2 atomically; Undo/Redo restores byte-identically.
	beforeClearJSON := h.ExportJSON()
	clearRaw := h.Dispatch(`{"type":"ClearVolta","measureId":"` + m1 + `","wholeGroup":true}`)
	if !strings.Contains(clearRaw, `"ok":true`) {
		t.Fatalf("ClearVolta failed: %s", clearRaw)
	}
	afterClearJSON := h.ExportJSON()
	cleared := h.session.Snapshot()
	if cleared.MeasureMap[1].Volta != nil || cleared.MeasureMap[2].Volta != nil {
		t.Fatalf("expected volta cleared on m1 and m2, got %+v / %+v", cleared.MeasureMap[1].Volta, cleared.MeasureMap[2].Volta)
	}
	if undoRaw := h.Undo(); !strings.Contains(undoRaw, `"ok":true`) {
		t.Fatalf("Undo ClearVolta failed: %s", undoRaw)
	}
	if got := h.ExportJSON(); got != beforeClearJSON {
		t.Fatalf("expected byte-identical JSON after Undo ClearVolta")
	}
	if redoRaw := h.Redo(); !strings.Contains(redoRaw, `"ok":true`) {
		t.Fatalf("Redo ClearVolta failed: %s", redoRaw)
	}
	if got := h.ExportJSON(); got != afterClearJSON {
		t.Fatalf("expected byte-identical JSON after Redo ClearVolta")
	}

	// Import Joplin (145 unrolled steps) & Schumann (103 unrolled steps) via ImportMusicXMLBytes.
	cases := []struct {
		rel       string
		wantSteps int
	}{
		{rel: "testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl", wantSteps: 145},
		{rel: "testdata/corpus/chamber/schumann-op41no1-mvt2.mxl", wantSteps: 103},
	}
	for _, tc := range cases {
		data, err := os.ReadFile(filepath.Join("..", "..", filepath.FromSlash(tc.rel)))
		if err != nil {
			t.Fatalf("read %s: %v", tc.rel, err)
		}
		raw := h.ImportMusicXMLBytes(data)
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok || resp.FullScore == nil {
			t.Fatalf("ImportMusicXMLBytes(%s) failed: err=%v ok=%v", tc.rel, err, resp.Ok)
		}
		for _, w := range resp.Warnings {
			lower := strings.ToLower(string(w.Code) + " " + w.Message)
			if strings.Contains(lower, "repeat") || strings.Contains(lower, "ending") || strings.Contains(lower, "volta") {
				t.Fatalf("%s emitted forbidden repeat/ending warning %s: %s", tc.rel, w.Code, w.Message)
			}
		}
		pbRaw := h.CompilePlayback(`{"humanize":false}`)
		var plan playback.Plan
		if err := json.Unmarshal([]byte(pbRaw), &plan); err != nil {
			t.Fatalf("unmarshal CompilePlayback(%s): %v", tc.rel, err)
		}
		if len(plan.MeasureSpans) != tc.wantSteps {
			t.Fatalf("%s unrolled measureSpans=%d, want %d", tc.rel, len(plan.MeasureSpans), tc.wantSteps)
		}
	}
}

func TestWasmProtocolEnsembleInstrumentsTranspositionAndMxlCorpus(t *testing.T) {
	h := NewBridgeHandler()

	// NewPreset("string-quartet") produces 4 parts with violin/violin/viola/cello roles and 4 staves.
	sqRaw := h.NewPreset(`"string-quartet"`)
	var sqResp DispatchResponse
	if err := json.Unmarshal([]byte(sqRaw), &sqResp); err != nil || !sqResp.Ok || sqResp.FullScore == nil {
		t.Fatalf("NewPreset(string-quartet) failed: %s (%v)", sqRaw, err)
	}
	wantSQRoles := []score.PartRole{score.RoleViolin, score.RoleViolin, score.RoleViola, score.RoleCello}
	if len(sqResp.FullScore.Parts) != 4 {
		t.Fatalf("string-quartet parts=%d, want 4", len(sqResp.FullScore.Parts))
	}
	for i, want := range wantSQRoles {
		if sqResp.FullScore.Parts[i].Role != want {
			t.Fatalf("string-quartet part[%d].Role=%q, want %q", i, sqResp.FullScore.Parts[i].Role, want)
		}
	}

	// NewPreset("clarinet-piano") produces 2 parts: Bb clarinet (1 staff) + piano (2 staves).
	cpRaw := h.NewPreset(`"clarinet-piano"`)
	var cpResp DispatchResponse
	if err := json.Unmarshal([]byte(cpRaw), &cpResp); err != nil || !cpResp.Ok || cpResp.FullScore == nil {
		t.Fatalf("NewPreset(clarinet-piano) failed: %s (%v)", cpRaw, err)
	}
	if len(cpResp.FullScore.Parts) != 2 {
		t.Fatalf("clarinet-piano parts=%d, want 2", len(cpResp.FullScore.Parts))
	}
	clPart := cpResp.FullScore.Parts[0]
	pnPart := cpResp.FullScore.Parts[1]
	if clPart.Role != score.RoleClarinet || len(clPart.Staves) != 1 || clPart.Transpose == nil ||
		clPart.Transpose.Diatonic != -1 || clPart.Transpose.Chromatic != -2 || clPart.Transpose.OctaveChange != 0 {
		t.Fatalf("unexpected clarinet part: %+v", clPart)
	}
	if pnPart.Role != score.RolePiano || len(pnPart.Staves) != 2 {
		t.Fatalf("unexpected piano part: %+v", pnPart)
	}

	// SetPartInstrument on 1-staff single-melody -> piano synthesizes 2nd bass staff; Undo restores 1 staff.
	smRaw := h.NewPreset(`"single-melody"`)
	var smResp DispatchResponse
	if err := json.Unmarshal([]byte(smRaw), &smResp); err != nil || !smResp.Ok || smResp.FullScore == nil {
		t.Fatalf("NewPreset(single-melody) failed: %s (%v)", smRaw, err)
	}
	beforeSM := h.ExportJSON()
	p0ID := string(smResp.FullScore.Parts[0].PartID)
	toPianoRaw := h.Dispatch(`{"type":"SetPartInstrument","partId":"` + p0ID + `","role":"piano"}`)
	var toPianoResp DispatchResponse
	if err := json.Unmarshal([]byte(toPianoRaw), &toPianoResp); err != nil || !toPianoResp.Ok || toPianoResp.FullScore == nil {
		t.Fatalf("SetPartInstrument(piano) expected ok FullScore, got %s (%v)", toPianoRaw, err)
	}
	if got := toPianoResp.FullScore.Parts[0]; got.Role != score.RolePiano || len(got.Staves) != 2 {
		t.Fatalf("expected 2-staff piano after promotion, got role=%q staves=%d", got.Role, len(got.Staves))
	}

	// Piano -> organ keeps 2 staves.
	toOrganRaw := h.Dispatch(`{"type":"SetPartInstrument","partId":"` + p0ID + `","role":"organ"}`)
	var toOrganResp DispatchResponse
	if err := json.Unmarshal([]byte(toOrganRaw), &toOrganResp); err != nil || !toOrganResp.Ok || toOrganResp.FullScore == nil {
		t.Fatalf("SetPartInstrument(organ) failed: %s (%v)", toOrganRaw, err)
	}
	if got := toOrganResp.FullScore.Parts[0]; got.Role != score.RoleOrgan || len(got.Staves) != 2 {
		t.Fatalf("expected 2-staff organ, got role=%q staves=%d", got.Role, len(got.Staves))
	}

	// Undo organ -> piano, Undo piano -> single-melody byte-identically.
	if raw := h.Undo(); !strings.Contains(raw, `"ok":true`) {
		t.Fatalf("Undo organ failed: %s", raw)
	}
	if raw := h.Undo(); !strings.Contains(raw, `"ok":true`) {
		t.Fatalf("Undo piano failed: %s", raw)
	}
	if got := h.ExportJSON(); got != beforeSM {
		t.Fatalf("expected byte-identical single-melody JSON after Undo")
	}

	// SetPartTransposition: Bb -> Concert C (null) -> Undo -> Redo.
	toBbRaw := h.Dispatch(`{"type":"SetPartTransposition","partId":"` + p0ID + `","transpose":{"diatonic":-1,"chromatic":-2,"octaveChange":0}}`)
	var toBbResp DispatchResponse
	if err := json.Unmarshal([]byte(toBbRaw), &toBbResp); err != nil || !toBbResp.Ok || toBbResp.FullScore == nil {
		t.Fatalf("SetPartTransposition(Bb) failed: %s (%v)", toBbRaw, err)
	}
	afterBbJSON := h.ExportJSON()
	if tr := toBbResp.FullScore.Parts[0].Transpose; tr == nil || tr.Diatonic != -1 || tr.Chromatic != -2 {
		t.Fatalf("expected Bb transpose, got %+v", tr)
	}
	toNullRaw := h.Dispatch(`{"type":"SetPartTransposition","partId":"` + p0ID + `","transpose":null}`)
	var toNullResp DispatchResponse
	if err := json.Unmarshal([]byte(toNullRaw), &toNullResp); err != nil || !toNullResp.Ok || toNullResp.FullScore == nil {
		t.Fatalf("SetPartTransposition(null) failed: %s (%v)", toNullRaw, err)
	}
	afterNullJSON := h.ExportJSON()
	if tr := toNullResp.FullScore.Parts[0].Transpose; tr != nil {
		t.Fatalf("expected nil transpose for Concert C, got %+v", tr)
	}
	if raw := h.Undo(); !strings.Contains(raw, `"ok":true`) || h.ExportJSON() != afterBbJSON {
		t.Fatalf("Undo SetPartTransposition(null) did not restore Bb JSON")
	}
	if raw := h.Redo(); !strings.Contains(raw, `"ok":true`) || h.ExportJSON() != afterNullJSON {
		t.Fatalf("Redo SetPartTransposition(null) did not restore Concert C JSON")
	}

	// AddPart with transpose preserves transposition metadata.
	addRaw := h.Dispatch(`{"type":"AddPart","role":"horn","name":"Horn in F","shortName":"Hn.","clefs":["treble"],"transpose":{"diatonic":-4,"chromatic":-7,"octaveChange":0}}`)
	var addResp DispatchResponse
	if err := json.Unmarshal([]byte(addRaw), &addResp); err != nil || !addResp.Ok || addResp.FullScore == nil {
		t.Fatalf("AddPart(horn, F) failed: %s (%v)", addRaw, err)
	}
	added := addResp.FullScore.Parts[len(addResp.FullScore.Parts)-1]
	if added.Role != score.RoleHorn || added.Transpose == nil || added.Transpose.Diatonic != -4 || added.Transpose.Chromatic != -7 {
		t.Fatalf("unexpected added horn part: %+v", added)
	}

	// Corpus: weber-concertino-clarinet.mxl & mozart-k155-mvt1.mxl.
	weberBytes, err := os.ReadFile(filepath.Join("..", "..", "testdata", "corpus", "ensemble", "weber-concertino-clarinet.mxl"))
	if err != nil {
		t.Fatalf("read weber: %v", err)
	}
	weberRaw := h.ImportMusicXMLBytes(weberBytes)
	var weberResp DispatchResponse
	if err := json.Unmarshal([]byte(weberRaw), &weberResp); err != nil || !weberResp.Ok || weberResp.FullScore == nil {
		t.Fatalf("ImportMusicXMLBytes(weber) failed: err=%v ok=%v", err, weberResp.Ok)
	}
	for _, w := range weberResp.Warnings {
		if w.Code == "WarnTranspositionApplied" {
			t.Fatalf("weber emitted forbidden WarnTranspositionApplied: %s", w.Message)
		}
	}
	if ks := weberResp.FullScore.MeasureMap[0].KeySignature; ks == nil || ks.Fifths != -3 {
		t.Fatalf("weber concert key expected fifths=-3, got %+v", ks)
	}
	if weberResp.FullScore.Parts[0].Role != score.RoleClarinet || weberResp.FullScore.Parts[0].Transpose == nil ||
		weberResp.FullScore.Parts[0].Transpose.Diatonic != -1 || weberResp.FullScore.Parts[0].Transpose.Chromatic != -2 {
		t.Fatalf("weber part[0] expected Bb clarinet, got %+v", weberResp.FullScore.Parts[0])
	}
	var weberPlan playback.Plan
	if err := json.Unmarshal([]byte(h.CompilePlayback(`{"humanize":false}`)), &weberPlan); err != nil {
		t.Fatalf("unmarshal weber plan: %v", err)
	}
	hasWoodwind, hasPiano := false, false
	for _, ev := range weberPlan.Events {
		if ev.Instrument == "woodwind" {
			hasWoodwind = true
		}
		if ev.Instrument == "piano" {
			hasPiano = true
		}
	}
	if !hasWoodwind || !hasPiano {
		t.Fatalf("weber plan expected woodwind+piano instruments, got woodwind=%v piano=%v", hasWoodwind, hasPiano)
	}

	mozartBytes, err := os.ReadFile(filepath.Join("..", "..", "testdata", "corpus", "chamber", "mozart-k155-mvt1.mxl"))
	if err != nil {
		t.Fatalf("read mozart: %v", err)
	}
	mozartRaw := h.ImportMusicXMLBytes(mozartBytes)
	var mozartResp DispatchResponse
	if err := json.Unmarshal([]byte(mozartRaw), &mozartResp); err != nil || !mozartResp.Ok || mozartResp.FullScore == nil {
		t.Fatalf("ImportMusicXMLBytes(mozart) failed: err=%v ok=%v", err, mozartResp.Ok)
	}
	if len(mozartResp.FullScore.Parts) != 4 {
		t.Fatalf("mozart parts=%d, want 4", len(mozartResp.FullScore.Parts))
	}
	for i, want := range wantSQRoles {
		if mozartResp.FullScore.Parts[i].Role != want {
			t.Fatalf("mozart part[%d].Role=%q, want %q", i, mozartResp.FullScore.Parts[i].Role, want)
		}
	}
	var mozartPlan playback.Plan
	if err := json.Unmarshal([]byte(h.CompilePlayback(`{"humanize":false}`)), &mozartPlan); err != nil {
		t.Fatalf("unmarshal mozart plan: %v", err)
	}
	hasStrings := false
	for _, ev := range mozartPlan.Events {
		if ev.Instrument == "strings" {
			hasStrings = true
		}
	}
	if !hasStrings {
		t.Fatalf("mozart plan expected strings instrument")
	}
}

func TestWasmProtocolTimbreCommandsAndPlayback(t *testing.T) {
	t.Run("lifecycle_undo_redo_and_atomic_delete", func(t *testing.T) {
		h := NewBridgeHandler()

		// AddPart with initial timbre attaches grand-piano and returns fullScore.
		addRaw := h.Dispatch(`{"type":"AddPart","role":"piano","name":"Piano","shortName":"Pno","clefs":["treble","bass"],"timbre":{"presetId":"grand-piano"}}`)
		var addResp DispatchResponse
		if err := json.Unmarshal([]byte(addRaw), &addResp); err != nil || !addResp.Ok || addResp.FullScore == nil {
			t.Fatalf("AddPart with timbre failed: %s (%v)", addRaw, err)
		}
		added := addResp.FullScore.Parts[len(addResp.FullScore.Parts)-1]
		if added.Timbre == nil || added.Timbre.PresetID != "grand-piano" {
			t.Fatalf("expected added part timbre grand-piano, got %+v", added.Timbre)
		}
		addedID := string(added.PartID)

		// SaveCustomTimbre with bare slug id and explicit zero vibratoDepthCents.
		saveRaw := h.Dispatch(`{"type":"SaveCustomTimbre","preset":{"id":"warm-horn","name":"Warm Horn","basePresetId":"french-horn","shape":{"brightnessPct":40,"warmthPct":80,"vibratoDepthCents":0}}}`)
		var saveResp DispatchResponse
		if err := json.Unmarshal([]byte(saveRaw), &saveResp); err != nil || !saveResp.Ok || saveResp.FullScore == nil {
			t.Fatalf("SaveCustomTimbre failed: %s (%v)", saveRaw, err)
		}
		if len(saveResp.FullScore.CustomTimbres) != 1 || saveResp.FullScore.CustomTimbres[0].ID != "warm-horn" {
			t.Fatalf("expected customTimbres=[warm-horn], got %+v", saveResp.FullScore.CustomTimbres)
		}

		// SetPartTimbre to custom:warm-horn, Undo -> grand-piano, Redo -> custom:warm-horn byte-identically.
		setRaw := h.Dispatch(`{"type":"SetPartTimbre","partId":"` + addedID + `","timbre":{"presetId":"custom:warm-horn"}}`)
		var setResp DispatchResponse
		if err := json.Unmarshal([]byte(setRaw), &setResp); err != nil || !setResp.Ok || setResp.FullScore == nil {
			t.Fatalf("SetPartTimbre(custom:warm-horn) failed: %s (%v)", setRaw, err)
		}
		afterSetJSON := h.ExportJSON()
		if got := setResp.FullScore.Parts[len(setResp.FullScore.Parts)-1].Timbre; got == nil || got.PresetID != "custom:warm-horn" {
			t.Fatalf("expected part timbre custom:warm-horn, got %+v", got)
		}
		if undoRaw := h.Undo(); !strings.Contains(undoRaw, `"ok":true`) {
			t.Fatalf("Undo SetPartTimbre failed: %s", undoRaw)
		}
		if got := h.session.Snapshot().Parts[len(h.session.Snapshot().Parts)-1].Timbre; got == nil || got.PresetID != "grand-piano" {
			t.Fatalf("expected Undo to restore grand-piano, got %+v", got)
		}
		if redoRaw := h.Redo(); !strings.Contains(redoRaw, `"ok":true`) {
			t.Fatalf("Redo SetPartTimbre failed: %s", redoRaw)
		}
		if got := h.ExportJSON(); got != afterSetJSON {
			t.Fatalf("expected byte-identical JSON after Redo SetPartTimbre")
		}

		// SetPartTimbre explicit null clears override; Undo restores custom:warm-horn; Redo clears again.
		clearRaw := h.Dispatch(`{"type":"SetPartTimbre","partId":"` + addedID + `","timbre":null}`)
		var clearResp DispatchResponse
		if err := json.Unmarshal([]byte(clearRaw), &clearResp); err != nil || !clearResp.Ok || clearResp.FullScore == nil {
			t.Fatalf("SetPartTimbre(null) failed: %s (%v)", clearRaw, err)
		}
		afterClearJSON := h.ExportJSON()
		if got := clearResp.FullScore.Parts[len(clearResp.FullScore.Parts)-1].Timbre; got != nil {
			t.Fatalf("expected nil timbre after null clear, got %+v", got)
		}
		if undoRaw := h.Undo(); !strings.Contains(undoRaw, `"ok":true`) || h.ExportJSON() != afterSetJSON {
			t.Fatalf("Undo SetPartTimbre(null) did not restore custom:warm-horn byte-identically: %s", undoRaw)
		}
		if redoRaw := h.Redo(); !strings.Contains(redoRaw, `"ok":true`) || h.ExportJSON() != afterClearJSON {
			t.Fatalf("Redo SetPartTimbre(null) did not re-clear timbre byte-identically: %s", redoRaw)
		}

		// Re-assign custom:warm-horn, then DeleteCustomTimbre atomically detaches to french-horn with merged shape.
		reAssignRaw := h.Dispatch(`{"type":"SetPartTimbre","partId":"` + addedID + `","timbre":{"presetId":"custom:warm-horn"}}`)
		if !strings.Contains(reAssignRaw, `"ok":true`) {
			t.Fatalf("re-assign custom:warm-horn failed: %s", reAssignRaw)
		}
		beforeDeleteJSON := h.ExportJSON()

		delRaw := h.Dispatch(`{"type":"DeleteCustomTimbre","id":"warm-horn"}`)
		var delResp DispatchResponse
		if err := json.Unmarshal([]byte(delRaw), &delResp); err != nil || !delResp.Ok || delResp.FullScore == nil {
			t.Fatalf("DeleteCustomTimbre failed: %s (%v)", delRaw, err)
		}
		if len(delResp.FullScore.CustomTimbres) != 0 {
			t.Fatalf("expected customTimbres empty after delete, got %+v", delResp.FullScore.CustomTimbres)
		}
		detached := delResp.FullScore.Parts[len(delResp.FullScore.Parts)-1].Timbre
		if detached == nil || detached.PresetID != "french-horn" || detached.Shape == nil {
			t.Fatalf("expected detached french-horn with merged shape, got %+v", detached)
		}
		if detached.Shape.BrightnessPct == nil || *detached.Shape.BrightnessPct != 40 ||
			detached.Shape.WarmthPct == nil || *detached.Shape.WarmthPct != 80 ||
			detached.Shape.VibratoDepthCents == nil || *detached.Shape.VibratoDepthCents != 0 {
			t.Fatalf("unexpected detached shape: %+v", detached.Shape)
		}
		if undoRaw := h.Undo(); !strings.Contains(undoRaw, `"ok":true`) || h.ExportJSON() != beforeDeleteJSON {
			t.Fatalf("1-step Undo DeleteCustomTimbre did not restore custom preset and part ref byte-identically: %s", undoRaw)
		}
	})

	t.Run("compile_playback_12_keys_and_explicit_zeros", func(t *testing.T) {
		h := NewBridgeHandler()
		presetRaw := h.NewPreset(`"satb-piano"`)
		var presetResp DispatchResponse
		if err := json.Unmarshal([]byte(presetRaw), &presetResp); err != nil || !presetResp.Ok || presetResp.FullScore == nil {
			t.Fatalf("NewPreset(satb-piano) failed: %s (%v)", presetRaw, err)
		}
		sopranoID := string(presetResp.FullScore.Parts[0].PartID)
		pianoID := string(presetResp.FullScore.Parts[len(presetResp.FullScore.Parts)-1].PartID)

		if raw := h.Dispatch(`{"type":"SetPartTimbre","partId":"` + sopranoID + `","timbre":{"presetId":"choir-aah","shape":{"vowelMorphPct":0,"vibratoDepthCents":0}}}`); !strings.Contains(raw, `"ok":true`) {
			t.Fatalf("SetPartTimbre soprano failed: %s", raw)
		}
		if raw := h.Dispatch(`{"type":"SetPartTimbre","partId":"` + pianoID + `","timbre":{"presetId":"felt-piano"}}`); !strings.Contains(raw, `"ok":true`) {
			t.Fatalf("SetPartTimbre piano failed: %s", raw)
		}

		pbRaw := h.CompilePlayback(`{"humanize":false}`)
		var plan playback.Plan
		if err := json.Unmarshal([]byte(pbRaw), &plan); err != nil {
			t.Fatalf("unmarshal CompilePlayback: %v (raw=%s)", err, pbRaw)
		}
		var rawObj map[string]any
		if err := json.Unmarshal([]byte(pbRaw), &rawObj); err != nil {
			t.Fatalf("unmarshal raw playback map: %v", err)
		}

		snap := h.session.Snapshot()
		if len(plan.PartTimbres) != len(snap.Parts) {
			t.Fatalf("partTimbres len=%d, want %d", len(plan.PartTimbres), len(snap.Parts))
		}
		rawTimbres, ok := rawObj["partTimbres"].([]any)
		if !ok || len(rawTimbres) != len(snap.Parts) {
			t.Fatalf("raw partTimbres missing or wrong length: %T %+v", rawObj["partTimbres"], rawObj["partTimbres"])
		}
		requiredKeys := []string{
			"partId", "presetId", "basePresetId", "instrument", "midiProgram",
			"brightnessPct", "attackMs", "releaseMs", "vibratoDepthCents",
			"vibratoRateTenthsHz", "warmthPct", "vowelMorphPct",
		}
		for i, p := range snap.Parts {
			if plan.PartTimbres[i].PartID != string(p.PartID) {
				t.Fatalf("partTimbres[%d].partId=%q, want %q", i, plan.PartTimbres[i].PartID, p.PartID)
			}
			entryMap, ok := rawTimbres[i].(map[string]any)
			if !ok {
				t.Fatalf("partTimbres[%d] not object: %T", i, rawTimbres[i])
			}
			if len(entryMap) != len(requiredKeys) {
				t.Fatalf("partTimbres[%d] key count=%d, want %d (%v)", i, len(entryMap), len(requiredKeys), entryMap)
			}
			for _, k := range requiredKeys {
				if _, exists := entryMap[k]; !exists {
					t.Fatalf("partTimbres[%d] missing required key %q", i, k)
				}
			}
		}
		if plan.PartTimbres[0].PresetID != "choir-aah" || plan.PartTimbres[0].VowelMorphPct != 0 || plan.PartTimbres[0].VibratoDepthCents != 0 {
			t.Fatalf("expected soprano explicit zeros preserved, got %+v", plan.PartTimbres[0])
		}
		if plan.PartTimbres[len(plan.PartTimbres)-1].PresetID != "felt-piano" {
			t.Fatalf("expected piano preset felt-piano, got %+v", plan.PartTimbres[len(plan.PartTimbres)-1])
		}
		if !strings.Contains(pbRaw, `"vowelMorphPct":0`) || !strings.Contains(pbRaw, `"vibratoDepthCents":0`) {
			t.Fatalf("expected explicit zeros serialized verbatim in CompilePlayback JSON, got %s", pbRaw)
		}
	})

	t.Run("save_custom_timbre_then_put_event_compact_delta_preserves_timbres", func(t *testing.T) {
		h := NewBridgeHandler()
		presetRaw := h.NewPreset(`"satb-choir"`)
		var presetResp DispatchResponse
		if err := json.Unmarshal([]byte(presetRaw), &presetResp); err != nil || !presetResp.Ok || presetResp.FullScore == nil {
			t.Fatalf("NewPreset(satb-choir) failed: %s (%v)", presetRaw, err)
		}
		sopranoID := string(presetResp.FullScore.Parts[0].PartID)
		m0 := string(presetResp.FullScore.MeasureMap[0].MeasureID)
		v0 := presetResp.FullScore.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

		if raw := h.Dispatch(`{"type":"SaveCustomTimbre","preset":{"id":"velvet-choir","name":"Velvet Choir","basePresetId":"choir-aah","shape":{"brightnessPct":35,"warmthPct":90}}}`); !strings.Contains(raw, `"ok":true`) {
			t.Fatalf("SaveCustomTimbre failed: %s", raw)
		}
		if raw := h.Dispatch(`{"type":"SetPartTimbre","partId":"` + sopranoID + `","timbre":{"presetId":"custom:velvet-choir"}}`); !strings.Contains(raw, `"ok":true`) {
			t.Fatalf("SetPartTimbre failed: %s", raw)
		}

		putRaw := h.Dispatch(`{"type":"PutEvent","measureId":"` + m0 + `","voiceId":"` + v0 + `","offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitch":{"step":"G","alter":0,"octave":4}}`)
		var putResp DispatchResponse
		if err := json.Unmarshal([]byte(putRaw), &putResp); err != nil {
			t.Fatalf("unmarshal PutEvent: %v (raw=%s)", err, putRaw)
		}
		if !putResp.Ok || putResp.Delta == nil || putResp.FullScore != nil || len(putResp.Delta.UpdatedMeasures) != 1 {
			t.Fatalf("expected compact 1-measure delta on PutEvent, got %s", putRaw)
		}
		snap := h.session.Snapshot()
		if len(snap.CustomTimbres) != 1 || snap.CustomTimbres[0].ID != "velvet-choir" {
			t.Fatalf("expected velvet-choir retained after delta PutEvent, got %+v", snap.CustomTimbres)
		}
		var plan playback.Plan
		if err := json.Unmarshal([]byte(h.CompilePlayback(`{"humanize":false}`)), &plan); err != nil {
			t.Fatalf("unmarshal CompilePlayback after delta: %v", err)
		}
		if len(plan.PartTimbres) == 0 || plan.PartTimbres[0].PresetID != "custom:velvet-choir" || plan.PartTimbres[0].BasePresetID != "choir-aah" {
			t.Fatalf("expected soprano resolved to custom:velvet-choir/choir-aah, got %+v", plan.PartTimbres)
		}
	})

	t.Run("valid_presets_and_rejection_isolation", func(t *testing.T) {
		h := NewBridgeHandler()
		partID := string(h.session.Snapshot().Parts[0].PartID)

		for _, cmd := range []string{
			`{"type":"SetPartTimbre","partId":"` + partID + `","timbre":{"presetId":"oboe"}}`,
			`{"type":"SetPartTimbre","partId":"` + partID + `","timbre":{"presetId":"pipe-organ"}}`,
			`{"type":"SaveCustomTimbre","preset":{"id":"amber-reed","name":"Amber Reed","basePresetId":"oboe","shape":{"warmthPct":70}}}`,
			`{"type":"SetPartTimbre","partId":"` + partID + `","timbre":{"presetId":"custom:amber-reed"}}`,
			`{"type":"SetPartTimbre","partId":"` + partID + `","timbre":null}`,
		} {
			raw := h.Dispatch(cmd)
			var resp DispatchResponse
			if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok {
				t.Fatalf("expected valid timbre cmd %s to succeed, got %s (%v)", cmd, raw, err)
			}
		}

		beforeJSON := h.ExportJSON()
		for _, badCmd := range []string{
			`{"type":"SetPartTimbre","partId":"` + partID + `","timbre":{"presetId":"laser-harp"}}`,
			`{"type":"SetPartTimbre","partId":"` + partID + `","timbre":{"presetId":"custom:missing-id"}}`,
			`{"type":"SaveCustomTimbre","preset":{"id":"custom:bad","name":"Bad Slug","basePresetId":"oboe"}}`,
			`{"type":"SetPartTimbre","partId":"` + partID + `","timbre":{"presetId":"oboe","shape":{"brightnessPct":150}}}`,
		} {
			raw := h.Dispatch(badCmd)
			var resp DispatchResponse
			if err := json.Unmarshal([]byte(raw), &resp); err != nil {
				t.Fatalf("unmarshal rejected cmd %s: %v (raw=%s)", badCmd, err, raw)
			}
			if resp.Ok || resp.Error == nil {
				t.Fatalf("expected rejection for %s, got %s", badCmd, raw)
			}
			if got := h.ExportJSON(); got != beforeJSON {
				t.Fatalf("session state mutated after rejected cmd %s", badCmd)
			}
		}
	})
}

func TestWasmProtocolSSAATTBBDivisiAndLinks(t *testing.T) {
	h := NewBridgeHandler()

	presetRaw := h.NewPreset(`"ssaattbb-choir"`)
	var presetResp DispatchResponse
	if err := json.Unmarshal([]byte(presetRaw), &presetResp); err != nil || !presetResp.Ok || presetResp.FullScore == nil {
		t.Fatalf("NewPreset(ssaattbb-choir) failed: %s (%v)", presetRaw, err)
	}
	wantShort := []string{"S1", "S2", "A1", "A2", "T1", "T2", "B1", "B2"}
	wantClefs := []string{"treble", "treble", "treble", "treble", "treble-8vb", "treble-8vb", "bass", "bass"}
	assertShortAndClefs := func(label string, s *score.Score) {
		t.Helper()
		if s == nil || len(s.Parts) != 8 {
			t.Fatalf("%s expected 8 parts, got %v", label, s)
		}
		for i := range wantShort {
			if s.Parts[i].ShortName != wantShort[i] {
				t.Fatalf("%s part[%d].ShortName=%q, want %q", label, i, s.Parts[i].ShortName, wantShort[i])
			}
			if len(s.Parts[i].Staves) != 1 || s.Parts[i].Staves[0].Clef != wantClefs[i] {
				t.Fatalf("%s part[%d] staves=%+v, want clef %q", label, i, s.Parts[i].Staves, wantClefs[i])
			}
		}
	}
	assertShortAndClefs("NewPreset", presetResp.FullScore)

	pbRaw := h.CompilePlayback(`{"humanize":false}`)
	var plan playback.Plan
	if err := json.Unmarshal([]byte(pbRaw), &plan); err != nil {
		t.Fatalf("unmarshal CompilePlayback: %v", err)
	}
	if plan.TotalDurationSec != 8.0 || len(plan.MeasureSpans) != 4 {
		t.Fatalf("unexpected playback plan: duration=%v spans=%d", plan.TotalDurationSec, len(plan.MeasureSpans))
	}

	encOut := h.EncodeRehearsalLink(`{"mode":"rehearse","focus":"t2","loop":{"startBar":1,"endBar":4},"rate":0.85}`)
	var encRes score.RehearsalLinkEncodeResult
	if err := json.Unmarshal([]byte(encOut), &encRes); err != nil || !encRes.Ok {
		t.Fatalf("EncodeRehearsalLink(t2) failed: %s (%v)", encOut, err)
	}
	if encRes.CharLength > score.MaxRehearsalHashChars {
		t.Fatalf("EncodeRehearsalLink(t2) CharLength=%d > %d", encRes.CharLength, score.MaxRehearsalHashChars)
	}
	decOut := h.DecodeRehearsalLink(encRes.Hash)
	var decResp RehearsalDecodeBridgeResponse
	if err := json.Unmarshal([]byte(decOut), &decResp); err != nil || !decResp.Ok {
		t.Fatalf("DecodeRehearsalLink(t2) failed: %s (%v)", decOut, err)
	}
	if decResp.Params.Focus != "t2" {
		t.Fatalf("decoded focus=%q, want t2", decResp.Params.Focus)
	}
	assertShortAndClefs("DecodeRehearsalLink(t2)", decResp.Score)

	s2PartFocus := "part:" + string(presetResp.FullScore.Parts[1].PartID)
	encPartOut := h.EncodeRehearsalLink(`{"mode":"rehearse","focus":"` + s2PartFocus + `"}`)
	var encPartRes score.RehearsalLinkEncodeResult
	if err := json.Unmarshal([]byte(encPartOut), &encPartRes); err != nil || !encPartRes.Ok {
		t.Fatalf("EncodeRehearsalLink(%s) failed: %s (%v)", s2PartFocus, encPartOut, err)
	}
	decPartOut := h.DecodeRehearsalLink(encPartRes.Hash)
	var decPartResp RehearsalDecodeBridgeResponse
	if err := json.Unmarshal([]byte(decPartOut), &decPartResp); err != nil || !decPartResp.Ok {
		t.Fatalf("DecodeRehearsalLink(%s) failed: %s (%v)", s2PartFocus, decPartOut, err)
	}
	if decPartResp.Params.Focus != s2PartFocus {
		t.Fatalf("decoded part focus=%q, want %q", decPartResp.Params.Focus, s2PartFocus)
	}
	assertShortAndClefs("DecodeRehearsalLink(part)", decPartResp.Score)

	for _, badFocus := range []string{"part:", "part:m_1", "s3"} {
		raw := h.EncodeRehearsalLink(`{"mode":"rehearse","focus":"` + badFocus + `"}`)
		var res score.RehearsalLinkEncodeResult
		if err := json.Unmarshal([]byte(raw), &res); err != nil {
			t.Fatalf("unmarshal invalid EncodeRehearsalLink(%q): %v (%s)", badFocus, err, raw)
		}
		if res.Ok || res.Error == nil || res.Error.Code != score.ErrInvalidTarget {
			t.Fatalf("expected ErrInvalidTarget for focus %q, got %s", badFocus, raw)
		}
	}
}

func TestWasmProtocolRulePacks(t *testing.T) {
	const tightSopranoJSON = `{"id":"custom-tight-soprano","name":"Tight Soprano","ranges":{"soprano":{"minMidi":60,"maxMidi":67}},"voiceLeading":{"parallelFifths":false,"parallelOctaves":false,"voiceCrossing":false}}`

	putSopranoNote := func(t *testing.T, h *BridgeHandler, step string, alter int64, octave int64, durNum, durDen int64) {
		t.Helper()
		snap := h.session.Snapshot()
		mID := string(snap.MeasureMap[0].MeasureID)
		vID := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
		cmd, _ := json.Marshal(map[string]any{
			"type":      "PutEvent",
			"measureId": mID,
			"voiceId":   vID,
			"offset":    map[string]any{"num": 0, "den": 1},
			"kind":      "note",
			"duration":  map[string]any{"num": durNum, "den": durDen},
			"pitch":     map[string]any{"step": step, "alter": alter, "octave": octave},
		})
		raw := h.Dispatch(string(cmd))
		var resp DispatchResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok {
			t.Fatalf("PutEvent failed: %s (%v)", raw, err)
		}
	}

	t.Run("F-AC5-LIST canonical built-in order and camelCase builtIn", func(t *testing.T) {
		h := NewBridgeHandler()
		raw := h.ListRulePacks()
		var list []lint.RulePackSummary
		if err := json.Unmarshal([]byte(raw), &list); err != nil {
			t.Fatalf("unmarshal ListRulePacks: %v (%s)", err, raw)
		}
		want := []string{"choral", "strings", "keyboard", "none"}
		if len(list) != len(want) {
			t.Fatalf("len=%d, want %d (%s)", len(list), len(want), raw)
		}
		for i, id := range want {
			if list[i].ID != id || !list[i].BuiltIn {
				t.Fatalf("list[%d]=%+v, want id=%q builtIn=true", i, list[i], id)
			}
		}
		if !strings.Contains(raw, `"builtIn":true`) {
			t.Fatalf("expected camelCase builtIn:true in %s", raw)
		}
	})

	t.Run("F-AC5-STATE persistence across mutations, stateless override, and NewSession reset", func(t *testing.T) {
		h := NewBridgeHandler()
		var initResp DispatchResponse
		if err := json.Unmarshal([]byte(h.NewPreset(`"satb-choir"`)), &initResp); err != nil || !initResp.Ok {
			t.Fatalf("NewPreset failed: %v", err)
		}
		putSopranoNote(t, h, "B", -1, 4, 1, 4) // MIDI 70 (Bb4): ok in choral, high in tight soprano

		var setChoral SetRulePackResponse
		if err := json.Unmarshal([]byte(h.SetRulePack(`{"packId":"choral"}`)), &setChoral); err != nil || !setChoral.Ok {
			t.Fatalf("SetRulePack(choral) failed: %+v (%v)", setChoral, err)
		}
		if got := h.Lint(); got != "[]" {
			t.Fatalf("expected [] under choral, got %s", got)
		}

		reqCustom, _ := json.Marshal(SetRulePackRequest{CustomJSON: tightSopranoJSON})
		var setCustom SetRulePackResponse
		if err := json.Unmarshal([]byte(h.SetRulePack(string(reqCustom))), &setCustom); err != nil || !setCustom.Ok {
			t.Fatalf("SetRulePack(custom) failed: %+v (%v)", setCustom, err)
		}
		if setCustom.ActivePack.ID != "custom-tight-soprano" || setCustom.ActivePack.BuiltIn {
			t.Fatalf("unexpected activePack: %+v", setCustom.ActivePack)
		}
		if len(setCustom.Diagnostics) == 0 || setCustom.Diagnostics[0].RulePackID != "custom-tight-soprano" {
			t.Fatalf("expected custom-tight-soprano diagnostics, got %+v", setCustom.Diagnostics)
		}

		// Persistence across Undo / Redo / LoadJSON / Export->ImportXML / RehearsalLink / NewPreset
		assertCustomDiag := func(label, raw string) {
			t.Helper()
			if !strings.Contains(raw, `"rulePackId":"custom-tight-soprano"`) {
				t.Fatalf("%s: expected custom-tight-soprano diagnostic in %s", label, raw)
			}
		}
		exportedJSON := h.ExportJSON()
		exportedXML := h.ExportMusicXML()
		var encRes score.RehearsalLinkEncodeResult
		_ = json.Unmarshal([]byte(h.EncodeRehearsalLink(`{"mode":"rehearse","focus":"all"}`)), &encRes)

		assertCustomDiag("LoadJSON", h.LoadJSON(exportedJSON))
		assertCustomDiag("ImportMusicXML", h.ImportMusicXML(exportedXML))
		assertCustomDiag("DecodeRehearsalLink", h.DecodeRehearsalLink(encRes.Hash))

		putSopranoNote(t, h, "A", 0, 4, 1, 4) // MIDI 69
		assertCustomDiag("Undo", h.Undo())
		assertCustomDiag("Redo", h.Redo())

		// DSL mutation keeps activePack.
		snap := h.session.Snapshot()
		dslReq, _ := json.Marshal(map[string]any{
			"input":     "@mf a4:4",
			"mode":      "note",
			"staffId":   string(snap.Parts[0].Staves[0].StaffID),
			"measureId": string(snap.MeasureMap[0].MeasureID),
			"voiceId":   snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID,
			"offset":    map[string]any{"num": 0, "den": 1},
		})
		assertCustomDiag("ParseDslAndApply", h.ParseDslAndApply(string(dslReq)))

		// Stateless override Lint("none") does NOT mutate activePack.
		if got := h.Lint("none"); got != "[]" {
			t.Fatalf("expected Lint(\"none\") == [], got %s", got)
		}
		assertCustomDiag("Lint after override", h.Lint())

		// NewPreset preserves activePack; NewSession resets activePack back to choral.
		presetRaw := h.NewPreset(`"satb-choir"`)
		putSopranoNote(t, h, "B", -1, 4, 1, 4)
		if !strings.Contains(h.Lint(), `"rulePackId":"custom-tight-soprano"`) {
			t.Fatalf("expected NewPreset to preserve activePack (presetResp=%s)", presetRaw)
		}
		h.NewSession()
		var sessInit DispatchResponse
		_ = json.Unmarshal([]byte(h.NewPreset(`"satb-choir"`)), &sessInit)
		putSopranoNote(t, h, "B", -1, 4, 1, 4)
		if got := h.Lint(); got != "[]" {
			t.Fatalf("expected NewSession to reset activePack to choral, got %s", got)
		}
	})

	t.Run("F-AC5-UNDEF zero-arg, empty, undefined, and null lint calls use activePack", func(t *testing.T) {
		h := NewBridgeHandler()
		_ = h.NewPreset(`"satb-choir"`)
		putSopranoNote(t, h, "C", 0, 6, 1, 4)
		want := h.Lint()
		for _, arg := range []string{"", " ", "undefined", "null"} {
			if got := h.Lint(arg); got != want {
				t.Fatalf("Lint(%q)=%s, want %s", arg, got, want)
			}
		}
	})

	t.Run("F-AC5-1MIB rejects oversized rule-pack payloads before mutation", func(t *testing.T) {
		policy := DefaultRulePackPayloadPolicy()
		if err := policy.ValidateLength(MaxRulePackBytes + 1); err == nil || score.ToDomainError(err).Code != score.ErrPayloadTooLarge {
			t.Fatalf("expected ErrPayloadTooLarge, got %v", err)
		}
		h := NewBridgeHandler()
		oversized := strings.Repeat(" ", MaxRulePackBytes+1)
		raw := h.SetRulePack(oversized)
		var resp SetRulePackResponse
		if err := json.Unmarshal([]byte(raw), &resp); err != nil {
			t.Fatalf("unmarshal: %v", err)
		}
		if resp.Ok || resp.Error == nil || resp.Error.Code != score.ErrPayloadTooLarge || resp.ActivePack.ID != lint.PackIDChoral {
			t.Fatalf("unexpected oversized response: %+v", resp)
		}
	})

	t.Run("F-AC6-ATOMIC rejects invalid setRulePack payloads without mutating activePack", func(t *testing.T) {
		h := NewBridgeHandler()
		_ = h.NewPreset(`"satb-choir"`)
		putSopranoNote(t, h, "C", 0, 6, 1, 4)
		wantLint := h.Lint()

		badPayloads := []string{
			"",
			"not-json",
			"{}",
			`{"packId":"choral","customJson":"{}"}`,
			`{"packId":"choral","customJson":""}`,
			`{"packId":"unknown"}`,
			`{"packId":""}`,
			`{"packId":"choral","extra":1}`,
			`{"customJson":"{\"id\":\"\"}"}`,
		}
		for _, p := range badPayloads {
			raw := h.SetRulePack(p)
			var resp SetRulePackResponse
			if err := json.Unmarshal([]byte(raw), &resp); err != nil {
				t.Fatalf("payload %q unmarshal: %v (%s)", p, err, raw)
			}
			if resp.Ok || resp.Error == nil || resp.ActivePack.ID != lint.PackIDChoral {
				t.Fatalf("payload %q should fail atomically, got %s", p, raw)
			}
			if got := h.Lint(); got != wantLint {
				t.Fatalf("payload %q mutated activePack lint: got %s want %s", p, got, wantLint)
			}
		}
	})

	t.Run("F-AC6-PARITY preserves literal >= and matches lint.AnalyzeWithPack", func(t *testing.T) {
		h := NewBridgeHandler()
		_ = h.NewPreset(`"satb-choir"`)
		putSopranoNote(t, h, "G", 0, 5, 1, 1) // MIDI 79 whole note -> TESSITURA_STRAIN

		got := h.Lint()
		if !strings.Contains(got, string(lint.CodeTessituraStrain)) || !strings.Contains(got, ">=") || strings.Contains(got, `\u003e=`) {
			t.Fatalf("expected literal >= without HTML escaping in %s", got)
		}

		reg := lint.DefaultRulePackRegistry()
		for _, id := range []string{"choral", "strings", "keyboard", "none"} {
			pack, _ := reg.Get(id)
			want := marshalCompact(lint.AnalyzeWithPack(h.session.Snapshot(), pack))
			if want == "null" {
				want = "[]"
			}
			if gotOverride := h.Lint(id); gotOverride != want {
				t.Fatalf("Lint(%q)=%s, want %s", id, gotOverride, want)
			}
		}
	})
}

func makeMCPTestMXLBase64(t *testing.T, xmlContent []byte) string {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	container := `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0">
  <rootfiles>
    <rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>
  </rootfiles>
</container>`
	w1, err := zw.Create("META-INF/container.xml")
	if err != nil {
		t.Fatalf("create container.xml: %v", err)
	}
	if _, err := w1.Write([]byte(container)); err != nil {
		t.Fatalf("write container.xml: %v", err)
	}
	w2, err := zw.Create("score.musicxml")
	if err != nil {
		t.Fatalf("create score.musicxml: %v", err)
	}
	if _, err := w2.Write(xmlContent); err != nil {
		t.Fatalf("write score.musicxml: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("close zip: %v", err)
	}
	return base64.StdEncoding.EncodeToString(buf.Bytes())
}

func assertMCPBridgeError(t *testing.T, raw string, wantCode int) {
	t.Helper()
	var env struct {
		JSONRPC string          `json:"jsonrpc"`
		ID      json.RawMessage `json:"id"`
		Error   *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal([]byte(raw), &env); err != nil {
		t.Fatalf("invalid JSON-RPC error %q: %v", raw, err)
	}
	if env.JSONRPC != "2.0" || string(bytes.TrimSpace(env.ID)) != "null" || env.Error == nil || env.Error.Code != wantCode {
		t.Fatalf("unexpected error envelope (want code %d, id null): %s", wantCode, raw)
	}
	if strings.Contains(raw, "\n") {
		t.Fatalf("expected compact single-line JSON-RPC error, got %q", raw)
	}
}

func TestMCPBridgeHandler(t *testing.T) {
	t.Run("AC8-02 7-tool parity and zero HTML escaping", func(t *testing.T) {
		demoRaw, err := os.ReadFile(filepath.Join("..", "..", "web", "src", "editor", "adapters", "demoAbideWithMe.json"))
		if err != nil {
			t.Fatalf("read demoAbideWithMe.json: %v", err)
		}
		demoRaw = bytes.TrimSpace(demoRaw)
		var demoScore score.Score
		if err := json.Unmarshal(demoRaw, &demoScore); err != nil {
			t.Fatalf("unmarshal demo score: %v", err)
		}
		mID := demoScore.MeasureMap[0].MeasureID
		vID := demoScore.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

		h := NewMCPBridgeHandler()
		router := mcp.NewRouter()

		expReq := fmt.Sprintf(`{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"export_musicxml","arguments":{"score":%s}}}`, string(demoRaw))
		expResp := h.HandleRequest(expReq)
		var expEnv struct {
			Result mcp.ToolCallResult `json:"result"`
		}
		if err := json.Unmarshal([]byte(expResp), &expEnv); err != nil || expEnv.Result.IsError {
			t.Fatalf("export_musicxml failed: err=%v resp=%s", err, expResp)
		}
		var expOut struct {
			XML string `json:"xml"`
		}
		if err := json.Unmarshal([]byte(expEnv.Result.Content[0].Text), &expOut); err != nil {
			t.Fatalf("decode export_musicxml output: %v", err)
		}
		mxlB64 := makeMCPTestMXLBase64(t, []byte(expOut.XML))

		requests := []struct {
			name string
			req  string
		}{
			{"initialize", `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}`},
			{"ping", `{"jsonrpc":"2.0","id":2,"method":"ping"}`},
			{"tools/list", `{"jsonrpc":"2.0","id":3,"method":"tools/list"}`},
			{"validate_score", fmt.Sprintf(`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"validate_score","arguments":{"score":%s}}}`, string(demoRaw))},
			{"lint_score", fmt.Sprintf(`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"lint_score","arguments":{"score":%s,"pack":"choral"}}}`, string(demoRaw))},
			{"dispatch_commands", fmt.Sprintf(`{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"dispatch_commands","arguments":{"score":%s,"commands":[{"type":"PutEvent","measureId":%q,"voiceId":%q,"offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitchInput":{"step":"C"}}],"pack":"choral"}}}`, string(demoRaw), mID, vID)},
			{"compile_playback", fmt.Sprintf(`{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"compile_playback","arguments":{"score":%s,"revision":1}}}`, string(demoRaw))},
			{"encode_rehearsal_link", fmt.Sprintf(`{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"encode_rehearsal_link","arguments":{"score":%s}}}`, string(demoRaw))},
			{"import_musicxml_mxl", fmt.Sprintf(`{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"import_musicxml","arguments":{"mxlBase64":%q}}}`, mxlB64)},
			{"export_musicxml", expReq},
		}

		for _, tc := range requests {
			got := h.HandleRequest(tc.req)
			wantBytes, emit := router.HandleRequest([]byte(tc.req))
			if !emit {
				t.Fatalf("%s: expected emitted response from router", tc.name)
			}
			if got != string(wantBytes) {
				t.Fatalf("%s: bridge output differs from direct mcp.Router", tc.name)
			}
			for _, esc := range []string{`\u0026`, `\u003c`, `\u003e`} {
				if strings.Contains(got, esc) {
					t.Fatalf("%s: unexpected HTML escape %s in response", tc.name, esc)
				}
			}
			if tc.name == "encode_rehearsal_link" && !strings.Contains(got, "&mode=rehearse&focus=all") {
				t.Fatalf("encode_rehearsal_link missing literal &: %s", got)
			}
			if tc.name == "export_musicxml" && !strings.Contains(got, "<score-partwise") {
				t.Fatalf("export_musicxml missing literal <score-partwise: %s", got)
			}
			if strings.HasPrefix(tc.name, "validate_") || strings.HasPrefix(tc.name, "lint_") ||
				strings.HasPrefix(tc.name, "dispatch_") || strings.HasPrefix(tc.name, "compile_") ||
				strings.HasPrefix(tc.name, "encode_") || strings.HasPrefix(tc.name, "import_") ||
				strings.HasPrefix(tc.name, "export_") {
				var env struct {
					Result mcp.ToolCallResult `json:"result"`
				}
				if err := json.Unmarshal([]byte(got), &env); err != nil {
					t.Fatalf("%s: unmarshal tool result: %v", tc.name, err)
				}
				if env.Result.IsError {
					t.Fatalf("%s: expected isError=false, got %s", tc.name, got)
				}
			}
		}
	})

	t.Run("AC8-03 notifications return empty string", func(t *testing.T) {
		h := NewMCPBridgeHandler()
		for _, notif := range []string{
			`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
			`{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":1}}`,
		} {
			if got := h.HandleRequest(notif); got != "" {
				t.Fatalf("notification %s returned %q, want empty string", notif, got)
			}
		}
	})

	t.Run("AC8-04 empty whitespace and malformed JSON return -32700", func(t *testing.T) {
		h := NewMCPBridgeHandler()
		for _, raw := range []string{"", "   \t\r\n", `{"jsonrpc":"2.0"`} {
			assertMCPBridgeError(t, h.HandleRequest(raw), mcp.CodeParseError)
		}
	})

	t.Run("AC8-05 payload bounds and RejectInvalidRequest", func(t *testing.T) {
		policy := DefaultMCPPayloadPolicy()
		if policy.Max() != mcp.MaxMCPMessageBytes {
			t.Fatalf("Max()=%d, want %d", policy.Max(), mcp.MaxMCPMessageBytes)
		}
		if err := policy.ValidateLength(mcp.MaxMCPMessageBytes); err != nil {
			t.Fatalf("exact max length should pass, got %v", err)
		}
		if err := policy.ValidateLength(mcp.MaxMCPMessageBytes + 1); err == nil || score.ToDomainError(err).Code != score.ErrPayloadTooLarge {
			t.Fatalf("expected ErrPayloadTooLarge, got %v", err)
		}
		if err := policy.ValidateLength(0); err != nil {
			t.Fatalf("zero length must pass so empty classifies as -32700, got %v", err)
		}
		if err := policy.ValidateLength(-1); err == nil || score.ToDomainError(err).Code != score.ErrPayloadTooLarge {
			t.Fatalf("expected ErrPayloadTooLarge on -1, got %v", err)
		}
		if NewMCPPayloadPolicy(0).Max() != mcp.MaxMCPMessageBytes {
			t.Fatalf("non-positive policy should normalize to default")
		}

		bounded := NewMCPBridgeHandlerWithConfig(mcp.NewRouter(), NewMCPPayloadPolicy(128))
		oversized := strings.Repeat("x", 129)
		assertMCPBridgeError(t, bounded.HandleRequest(oversized), mcp.CodeInvalidRequest)
		assertMCPBridgeError(t, bounded.RejectInvalidRequest("bad arg"), mcp.CodeInvalidRequest)
	})

	t.Run("AC8-06 strict session isolation from BridgeHandler", func(t *testing.T) {
		editor := NewBridgeHandler()
		_ = editor.NewPreset(`"satb-choir"`)
		initSnap := editor.session.Snapshot()
		initMID := string(initSnap.MeasureMap[0].MeasureID)
		initVID := initSnap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
		putRaw := editor.Dispatch(fmt.Sprintf(`{"type":"PutEvent","measureId":%q,"voiceId":%q,"offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitch":{"step":"C","alter":0,"octave":5}}`, initMID, initVID))
		var putResp DispatchResponse
		if err := json.Unmarshal([]byte(putRaw), &putResp); err != nil || !putResp.Ok {
			t.Fatalf("PutEvent failed: err=%v resp=%s", err, putRaw)
		}

		customPack := `{"id":"tight-soprano","name":"Tight Soprano","ranges":{"soprano":{"minMidi":60,"maxMidi":64}},"voiceLeading":{"parallelFifths":false,"parallelOctaves":false,"voiceCrossing":false}}`
		setResp := editor.SetRulePack(fmt.Sprintf(`{"customJson":%q}`, customPack))
		var parsedSet SetRulePackResponse
		if err := json.Unmarshal([]byte(setResp), &parsedSet); err != nil || !parsedSet.Ok {
			t.Fatalf("SetRulePack failed: err=%v resp=%s", err, setResp)
		}

		scoreBefore := editor.ExportJSON()
		metaBefore := editor.session.HistoryMeta()
		packBefore := editor.rulePacks.Active()
		lintBefore := editor.Lint()

		if metaBefore.Revision == 0 || !metaBefore.CanUndo {
			t.Fatalf("expected mutated editor history, got %+v", metaBefore)
		}

		mcpBridge := NewMCPBridgeHandler()
		var snap score.Score
		if err := json.Unmarshal([]byte(scoreBefore), &snap); err != nil {
			t.Fatalf("unmarshal snapshot: %v", err)
		}
		mID := snap.MeasureMap[0].MeasureID
		vID := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID

		dispatchReq := fmt.Sprintf(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"dispatch_commands","arguments":{"score":%s,"commands":[{"type":"PutEvent","measureId":%q,"voiceId":%q,"offset":{"num":0,"den":1},"kind":"note","duration":{"num":1,"den":4},"pitchInput":{"step":"D"}}],"pack":"none"}}}`, scoreBefore, mID, vID)
		_ = mcpBridge.HandleRequest(dispatchReq)
		_ = mcpBridge.HandleRequest(fmt.Sprintf(`{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"lint_score","arguments":{"score":%s,"pack":"none"}}}`, scoreBefore))
		_ = mcpBridge.HandleRequest(fmt.Sprintf(`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"lint_score","arguments":{"score":%s,"pack":"strings"}}}`, scoreBefore))

		if got := editor.ExportJSON(); got != scoreBefore {
			t.Fatalf("editor score mutated by MCP call")
		}
		if got := editor.session.HistoryMeta(); got != metaBefore {
			t.Fatalf("editor HistoryMeta mutated: got %+v want %+v", got, metaBefore)
		}
		if got := editor.rulePacks.Active(); got.ID != packBefore.ID || got.Name != packBefore.Name {
			t.Fatalf("editor activePack mutated: got %+v want %+v", got, packBefore)
		}
		if got := editor.Lint(); got != lintBefore {
			t.Fatalf("editor lint mutated: got %s want %s", got, lintBefore)
		}
	})
}

func TestMCPBridgeLifecycle(t *testing.T) {
	t.Run("AC9-04 disposal state machine and nil safety", func(t *testing.T) {
		var nilHandler *MCPBridgeHandler
		if !nilHandler.IsDisposed() {
			t.Fatalf("nil handler should report IsDisposed()==true")
		}
		nilHandler.Dispose()
		assertMCPBridgeError(t, nilHandler.HandleRequest(`{"jsonrpc":"2.0","id":1,"method":"ping"}`), mcp.CodeInternalError)

		h := NewMCPBridgeHandler()
		if h.IsDisposed() {
			t.Fatalf("fresh handler must not be disposed")
		}
		h.Dispose()
		h.Dispose()
		if !h.IsDisposed() {
			t.Fatalf("disposed handler must report IsDisposed()==true")
		}
		for _, raw := range []string{
			`{"jsonrpc":"2.0","id":1,"method":"ping"}`,
			`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		} {
			got := h.HandleRequest(raw)
			assertMCPBridgeError(t, got, mcp.CodeInternalError)
			if !strings.Contains(got, mcpDisposedMessage) {
				t.Fatalf("expected disposed message in %s", got)
			}
		}
	})

	t.Run("concurrent HandleRequest and Dispose race safety", func(t *testing.T) {
		h := NewMCPBridgeHandler()
		const workers = 8
		const iters = 25
		var wg sync.WaitGroup
		wg.Add(workers + 1)

		for i := 0; i < workers; i++ {
			go func() {
				defer wg.Done()
				for j := 0; j < iters; j++ {
					raw := h.HandleRequest(`{"jsonrpc":"2.0","id":1,"method":"ping"}`)
					if strings.Contains(raw, `"error"`) {
						assertMCPBridgeError(t, raw, mcp.CodeInternalError)
					} else if !strings.Contains(raw, `"result":{}`) {
						t.Errorf("unexpected concurrent ping response: %s", raw)
					}
				}
			}()
		}
		go func() {
			defer wg.Done()
			h.Dispose()
			h.Dispose()
		}()
		wg.Wait()
	})

	t.Run("AC9-01..03 main.go mount order and dispose contract", func(t *testing.T) {
		srcBytes, err := os.ReadFile("main.go")
		if err != nil {
			t.Fatalf("read main.go: %v", err)
		}
		src := string(srcBytes)

		idxMcpSet := strings.Index(src, `js.Global().Set("__jiwaMcp"`)
		idxCoreSet := strings.Index(src, `js.Global().Set("__jiwaCore"`)
		if idxMcpSet < 0 || idxCoreSet < 0 || idxMcpSet >= idxCoreSet {
			t.Fatalf("__jiwaMcp must be mounted strictly before __jiwaCore (mcp=%d core=%d)", idxMcpSet, idxCoreSet)
		}

		idxLengthGuard := strings.Index(src, `objectCtor.Invoke(arg).Get("length").Int()`)
		extractStart := strings.Index(src, "func extractBoundedMCPRequest")
		if extractStart < 0 || idxLengthGuard < 0 {
			t.Fatalf("extractBoundedMCPRequest or O(1) length guard missing")
		}
		extractBody := src[extractStart:]
		relLen := strings.Index(extractBody, `objectCtor.Invoke(arg).Get("length").Int()`)
		relStr := strings.Index(extractBody, "arg.String()")
		if relLen < 0 || relStr < 0 || relLen >= relStr {
			t.Fatalf("O(1) length guard must execute before arg.String() in extractBoundedMCPRequest")
		}

		if !strings.Contains(src, `register(mcpBridge, "handleMcpRequest",`) {
			t.Fatalf("handleMcpRequest must be registered via register() for js.Func cleanup")
		}
		if !strings.Contains(src, "mcpHandler.Dispose()") || !strings.Contains(src, `js.Global().Delete("__jiwaMcp")`) || !strings.Contains(src, `js.Global().Delete("__jiwaCore")`) {
			t.Fatalf("dispose() must call mcpHandler.Dispose() and delete both __jiwaMcp and __jiwaCore")
		}
	})
}

func TestWasmProtocolAddPartAdjacentDivisi(t *testing.T) {
	h := NewBridgeHandler()

	presetRaw := h.NewPreset(`"satb-choir"`)
	var presetResp DispatchResponse
	if err := json.Unmarshal([]byte(presetRaw), &presetResp); err != nil || !presetResp.Ok || presetResp.FullScore == nil || len(presetResp.FullScore.Parts) != 4 {
		t.Fatalf("NewPreset(satb-choir) failed: %s (%v)", presetRaw, err)
	}
	beforeJSON := h.ExportJSON()
	sopranoID := string(presetResp.FullScore.Parts[0].PartID)

	dispRaw := h.Dispatch(`{"type":"AddPart","role":"soprano","name":"Soprano 2","shortName":"S2","clefs":["treble"],"insertAfterPartId":"` + sopranoID + `"}`)
	var dispResp DispatchResponse
	if err := json.Unmarshal([]byte(dispRaw), &dispResp); err != nil {
		t.Fatalf("unmarshal adjacent AddPart: %v (raw=%s)", err, dispRaw)
	}
	if !dispResp.Ok || dispResp.FullScore == nil || len(dispResp.FullScore.Parts) != 5 {
		t.Fatalf("expected ok FullScore with 5 parts, got %s", dispRaw)
	}
	gotNames := make([]string, len(dispResp.FullScore.Parts))
	for i, p := range dispResp.FullScore.Parts {
		gotNames[i] = p.Name
	}
	wantNames := []string{"Soprano", "Soprano 2", "Alto", "Tenor", "Bass"}
	for i, want := range wantNames {
		if gotNames[i] != want {
			t.Fatalf("part order got=%v, want=%v", gotNames, wantNames)
		}
	}
	if dispResp.FullScore.Parts[1].ShortName != "S2" || string(dispResp.FullScore.Parts[1].PartID) != dispResp.CreatedEventID {
		t.Fatalf("unexpected inserted part: part=%+v createdEventId=%q", dispResp.FullScore.Parts[1], dispResp.CreatedEventID)
	}

	afterJSON := h.ExportJSON()
	if undoRaw := h.Undo(); !strings.Contains(undoRaw, `"ok":true`) {
		t.Fatalf("Undo adjacent AddPart failed: %s", undoRaw)
	}
	if got := h.ExportJSON(); got != beforeJSON {
		t.Fatalf("expected byte-identical JSON after Undo")
	}
	if redoRaw := h.Redo(); !strings.Contains(redoRaw, `"ok":true`) {
		t.Fatalf("Redo adjacent AddPart failed: %s", redoRaw)
	}
	if got := h.ExportJSON(); got != afterJSON {
		t.Fatalf("expected byte-identical JSON after Redo")
	}

	// Omitting insertAfterPartId appends to the end.
	appendRaw := h.Dispatch(`{"type":"AddPart","role":"piano","name":"Piano","shortName":"Pno","clefs":["treble","bass"]}`)
	var appendResp DispatchResponse
	if err := json.Unmarshal([]byte(appendRaw), &appendResp); err != nil || !appendResp.Ok || appendResp.FullScore == nil {
		t.Fatalf("append AddPart failed: %s (%v)", appendRaw, err)
	}
	lastIdx := len(appendResp.FullScore.Parts) - 1
	if appendResp.FullScore.Parts[lastIdx].Name != "Piano" {
		t.Fatalf("expected Piano at final index %d, got %+v", lastIdx, appendResp.FullScore.Parts[lastIdx])
	}

	// Invalid insertAfterPartId values return ErrInvalidTarget without mutating state.
	stableJSON := h.ExportJSON()
	for _, badID := range []string{"p_9999", "m_1", "bad"} {
		badRaw := h.Dispatch(`{"type":"AddPart","role":"soprano","name":"Bad","shortName":"B","clefs":["treble"],"insertAfterPartId":"` + badID + `"}`)
		var badResp DispatchResponse
		if err := json.Unmarshal([]byte(badRaw), &badResp); err != nil {
			t.Fatalf("unmarshal bad AddPart(%s): %v (raw=%s)", badID, err, badRaw)
		}
		if badResp.Ok || badResp.Error == nil || badResp.Error.Code != score.ErrInvalidTarget {
			t.Fatalf("expected ErrInvalidTarget for insertAfterPartId=%q, got %s", badID, badRaw)
		}
		if got := h.ExportJSON(); got != stableJSON {
			t.Fatalf("session mutated after rejected insertAfterPartId=%q", badID)
		}
	}
}

func mustDispatchOK(t *testing.T, h *BridgeHandler, cmdJSON string) (DispatchResponse, map[string]any) {
	t.Helper()
	raw := h.Dispatch(cmdJSON)
	var resp DispatchResponse
	if err := json.Unmarshal([]byte(raw), &resp); err != nil {
		t.Fatalf("unmarshal dispatch response: %v (raw=%s)", err, raw)
	}
	if !resp.Ok {
		t.Fatalf("expected ok:true for %s, got %s", cmdJSON, raw)
	}
	var rawMap map[string]any
	if err := json.Unmarshal([]byte(raw), &rawMap); err != nil {
		t.Fatalf("unmarshal raw dispatch map: %v", err)
	}
	return resp, rawMap
}

func mustUndoRedoDelta(t *testing.T, h *BridgeHandler, op string) DispatchResponse {
	t.Helper()
	var raw string
	if op == "undo" {
		raw = h.Undo()
	} else {
		raw = h.Redo()
	}
	var resp DispatchResponse
	if err := json.Unmarshal([]byte(raw), &resp); err != nil || !resp.Ok || resp.Delta == nil {
		t.Fatalf("%s expected ok delta response, got %s (%v)", op, raw, err)
	}
	return resp
}

func putQuarterNote(t *testing.T, h *BridgeHandler, mID, vID string, beatNum int64, step string, octave int) string {
	t.Helper()
	num, den := beatNum, int64(4)
	switch {
	case num == 0:
		den = 1
	case num%2 == 0:
		num, den = num/2, den/2
	}
	cmd := fmt.Sprintf(
		`{"type":"PutEvent","measureId":%q,"voiceId":%q,"offset":{"num":%d,"den":%d},"kind":"note","duration":{"num":1,"den":4},"pitch":{"step":%q,"alter":0,"octave":%d}}`,
		mID, vID, num, den, step, octave,
	)
	resp, _ := mustDispatchOK(t, h, cmd)
	if resp.CreatedEventID == "" {
		t.Fatalf("PutEvent returned empty createdEventId for %s", cmd)
	}
	return resp.CreatedEventID
}

func rawJSONMap(t *testing.T, raw string) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		t.Fatalf("unmarshal raw JSON map: %v (raw=%s)", err, raw)
	}
	return m
}

func countSpansOfKind(spans []score.Span, kind score.SpanKind) int {
	n := 0
	for _, sp := range spans {
		if sp.Kind == kind {
			n++
		}
	}
	return n
}

func TestWasmProtocolExpressiveDirectionsDirectorNotesAndTimbre(t *testing.T) {
	t.Run("SetDynamic lifecycle and undo redo", func(t *testing.T) {
		h := NewBridgeHandler()
		_, _ = mustDispatchOK(t, h, `{"type":"InitEnsemblePreset","preset":"string-quartet","measures":2}`)
		snap := h.session.Snapshot()
		m0 := string(snap.MeasureMap[0].MeasureID)
		s0 := string(snap.Parts[0].Staves[0].StaffID)
		v0 := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
		ev0 := putQuarterNote(t, h, m0, v0, 0, "G", 4)
		beforeDynJSON := h.ExportJSON()

		insResp, _ := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"SetDynamic","staffId":%q,"startEventId":%q,"level":"sfz"}`, s0, ev0))
		if insResp.Delta == nil || !insResp.Delta.SpansChanged || insResp.CreatedEventID == "" {
			t.Fatalf("SetDynamic insert expected spansChanged delta & createdEventId, got %+v", insResp)
		}
		afterInsJSON := h.ExportJSON()
		spans := h.session.Snapshot().Spans
		if countSpansOfKind(spans, score.SpanDynamic) != 1 || spans[0].Level != score.DynSFZ {
			t.Fatalf("expected single sfz dynamic span, got %+v", spans)
		}

		// Replace in-place with fp (no duplicate dynamic span).
		repResp, _ := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"SetDynamic","staffId":%q,"startEventId":%q,"level":"fp"}`, s0, ev0))
		if repResp.Delta == nil || !repResp.Delta.SpansChanged {
			t.Fatalf("SetDynamic replace expected spansChanged delta, got %+v", repResp)
		}
		spans = h.session.Snapshot().Spans
		if countSpansOfKind(spans, score.SpanDynamic) != 1 || spans[0].Level != score.DynFP {
			t.Fatalf("expected replaced single fp dynamic span, got %+v", spans)
		}

		// Clear with explicit JSON null.
		clrResp, _ := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"SetDynamic","staffId":%q,"startEventId":%q,"level":null}`, s0, ev0))
		if clrResp.Delta == nil || !clrResp.Delta.SpansChanged {
			t.Fatalf("SetDynamic clear expected spansChanged delta, got %+v", clrResp)
		}
		if countSpansOfKind(h.session.Snapshot().Spans, score.SpanDynamic) != 0 {
			t.Fatalf("expected 0 dynamic spans after null clear, got %+v", h.session.Snapshot().Spans)
		}

		// Invalid dynamic level rejected byte-identically.
		beforeReject := h.ExportJSON()
		badRaw := h.Dispatch(fmt.Sprintf(`{"type":"SetDynamic","staffId":%q,"startEventId":%q,"level":"rfz"}`, s0, ev0))
		var badResp DispatchResponse
		if err := json.Unmarshal([]byte(badRaw), &badResp); err != nil || badResp.Ok || badResp.Error == nil {
			t.Fatalf("expected error for invalid level rfz, got %s (%v)", badRaw, err)
		}
		if got := h.ExportJSON(); got != beforeReject {
			t.Fatalf("score mutated after rejected SetDynamic(rfz)")
		}

		// Undo clear -> undo replace -> undo insert -> redo insert byte-exact.
		u1 := mustUndoRedoDelta(t, h, "undo")
		if !u1.Delta.SpansChanged || len(u1.AffectedMeasureIDs) != 0 {
			t.Fatalf("Undo clear expected spansChanged with empty affectedMeasureIds, got %+v", u1)
		}
		u2 := mustUndoRedoDelta(t, h, "undo")
		if !u2.Delta.SpansChanged || h.ExportJSON() != afterInsJSON {
			t.Fatalf("Undo replace failed to restore afterInsJSON")
		}
		u3 := mustUndoRedoDelta(t, h, "undo")
		if !u3.Delta.SpansChanged || h.ExportJSON() != beforeDynJSON {
			t.Fatalf("Undo insert failed to restore beforeDynJSON")
		}
		r1 := mustUndoRedoDelta(t, h, "redo")
		if !r1.Delta.SpansChanged || h.ExportJSON() != afterInsJSON {
			t.Fatalf("Redo insert failed to restore afterInsJSON")
		}
	})

	t.Run("UpsertDirection AddSpan direction and undo redo", func(t *testing.T) {
		h := NewBridgeHandler()
		_, _ = mustDispatchOK(t, h, `{"type":"InitEnsemblePreset","preset":"string-quartet","measures":2}`)
		snap := h.session.Snapshot()
		m0 := string(snap.MeasureMap[0].MeasureID)
		s0 := string(snap.Parts[0].Staves[0].StaffID)
		v0 := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
		ev0 := putQuarterNote(t, h, m0, v0, 0, "G", 4)
		ev1 := putQuarterNote(t, h, m0, v0, 1, "A", 4)
		ev2 := putQuarterNote(t, h, m0, v0, 2, "B", 4)

		specs := []struct {
			evID      string
			cat       score.DirectionCategory
			text      string
			placement string
			wantPlace score.DirectionPlacement
		}{
			{ev0, score.DirectionTechnique, "pizz.", "", score.DirectionAbove},
			{ev0, score.DirectionExpression, "dolce", "", score.DirectionBelow},
			{ev1, score.DirectionTempo, "rit.", "", score.DirectionAbove},
			{ev0, score.DirectionRehearsal, "A", "", score.DirectionAbove},
			{ev2, score.DirectionTechnique, "arco", "below", score.DirectionBelow},
		}
		var firstSpanID string
		for i, sp := range specs {
			placeField := ""
			if sp.placement != "" {
				placeField = fmt.Sprintf(`,"placement":%q`, sp.placement)
			}
			cmd := fmt.Sprintf(`{"type":"UpsertDirection","staffId":%q,"startEventId":%q,"category":%q,"text":%q%s}`, s0, sp.evID, sp.cat, sp.text, placeField)
			resp, _ := mustDispatchOK(t, h, cmd)
			if resp.Delta == nil || !resp.Delta.SpansChanged || resp.CreatedEventID == "" {
				t.Fatalf("UpsertDirection[%d] expected spansChanged delta, got %+v", i, resp)
			}
			if i == 0 {
				firstSpanID = resp.CreatedEventID
			}
			found := false
			for _, got := range h.session.Snapshot().Spans {
				if string(got.SpanID) == resp.CreatedEventID {
					found = true
					if got.Placement != sp.wantPlace || got.Category != sp.cat || got.Text != sp.text {
						t.Fatalf("direction[%d] got=%+v, want cat=%s text=%s place=%s", i, got, sp.cat, sp.text, sp.wantPlace)
					}
				}
			}
			if !found {
				t.Fatalf("direction[%d] span %s missing from score", i, resp.CreatedEventID)
			}
		}

		// Update first direction in-place by spanId.
		beforeUpd := h.ExportJSON()
		updResp, _ := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"UpsertDirection","spanId":%q,"staffId":%q,"startEventId":%q,"category":"technique","text":"pizz. (snap)","placement":"above"}`, firstSpanID, s0, ev0))
		if updResp.Delta == nil || !updResp.Delta.SpansChanged || countSpansOfKind(h.session.Snapshot().Spans, score.SpanDirection) != 5 {
			t.Fatalf("in-place UpsertDirection expected 5 spans and spansChanged, got %+v", updResp)
		}
		afterUpd := h.ExportJSON()

		// Insert via AddSpan direction variant.
		addResp, _ := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"AddSpan","span":{"kind":"direction","staffId":%q,"startEventId":%q,"category":"expression","text":"espr."}}`, s0, ev2))
		if addResp.Delta == nil || !addResp.Delta.SpansChanged || countSpansOfKind(h.session.Snapshot().Spans, score.SpanDirection) != 6 {
			t.Fatalf("AddSpan(direction) expected 6 spans, got %+v", addResp)
		}

		// Blank text rejected byte-identically.
		beforeReject := h.ExportJSON()
		badRaw := h.Dispatch(fmt.Sprintf(`{"type":"UpsertDirection","staffId":%q,"startEventId":%q,"category":"technique","text":"   "}`, s0, ev0))
		var badResp DispatchResponse
		if err := json.Unmarshal([]byte(badRaw), &badResp); err != nil || badResp.Ok || badResp.Error == nil {
			t.Fatalf("expected error for blank direction text, got %s (%v)", badRaw, err)
		}
		if h.ExportJSON() != beforeReject {
			t.Fatalf("score mutated after rejected blank UpsertDirection")
		}

		// Undo AddSpan -> Undo update -> Redo update byte-exact.
		uAdd := mustUndoRedoDelta(t, h, "undo")
		if !uAdd.Delta.SpansChanged || h.ExportJSON() != afterUpd {
			t.Fatalf("Undo AddSpan(direction) failed to restore afterUpd")
		}
		uUpd := mustUndoRedoDelta(t, h, "undo")
		if !uUpd.Delta.SpansChanged || len(uUpd.AffectedMeasureIDs) != 0 || h.ExportJSON() != beforeUpd {
			t.Fatalf("Undo UpsertDirection update failed to restore beforeUpd")
		}
		rUpd := mustUndoRedoDelta(t, h, "redo")
		if !rUpd.Delta.SpansChanged || h.ExportJSON() != afterUpd {
			t.Fatalf("Redo UpsertDirection update failed to restore afterUpd")
		}
	})

	t.Run("DirectorNote omitempty raw JSON, unrelated omission, and undo redo", func(t *testing.T) {
		h := NewBridgeHandler()
		_, _ = mustDispatchOK(t, h, `{"type":"InitEnsemblePreset","preset":"string-quartet","measures":2}`)
		snap := h.session.Snapshot()
		m0 := string(snap.MeasureMap[0].MeasureID)
		p0 := string(snap.Parts[0].PartID)
		beforeIns := h.ExportJSON()

		// Insert bar-wide note (partId omitted).
		insResp, _ := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"UpsertDirectorNote","measureId":%q,"text":"Watch cutoff"}`, m0))
		if insResp.Delta == nil || !insResp.Delta.DirectorNotesChanged || insResp.CreatedEventID == "" {
			t.Fatalf("UpsertDirectorNote insert expected directorNotesChanged & createdEventId, got %+v", insResp)
		}
		noteID := insResp.CreatedEventID
		if _, has := rawJSONMap(t, h.ExportJSON())["directorNotes"]; !has {
			t.Fatalf("expected raw score JSON to contain directorNotes after insert")
		}

		// Promote same noteId to part-scoped note.
		_, _ = mustDispatchOK(t, h, fmt.Sprintf(`{"type":"UpsertDirectorNote","noteId":%q,"measureId":%q,"partId":%q,"text":"Cue Violin I"}`, noteID, m0, p0))
		notes := h.session.Snapshot().DirectorNotes
		if len(notes) != 1 || string(notes[0].PartID) != p0 || notes[0].Text != "Cue Violin I" {
			t.Fatalf("expected single promoted director note, got %+v", notes)
		}
		afterPromote := h.ExportJSON()

		// Unrelated SetTempo omits both directorNotesChanged and directorNotes in raw delta JSON.
		_, tempoRawMap := mustDispatchOK(t, h, `{"type":"SetTempo","bpm":96}`)
		tempoDelta, ok := tempoRawMap["delta"].(map[string]any)
		if !ok {
			t.Fatalf("SetTempo expected delta object, got %+v", tempoRawMap)
		}
		if _, has := tempoDelta["directorNotesChanged"]; has {
			t.Fatalf("unrelated SetTempo delta must omit directorNotesChanged, got %+v", tempoDelta)
		}
		if _, has := tempoDelta["directorNotes"]; has {
			t.Fatalf("unrelated SetTempo delta must omit directorNotes, got %+v", tempoDelta)
		}
		_ = mustUndoRedoDelta(t, h, "undo") // revert SetTempo

		// Remove last note -> delta sets directorNotesChanged:true and omits directorNotes; score JSON omits directorNotes.
		remResp, remRawMap := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"RemoveDirectorNote","noteId":%q}`, noteID))
		if remResp.Delta == nil || !remResp.Delta.DirectorNotesChanged {
			t.Fatalf("RemoveDirectorNote expected directorNotesChanged:true, got %+v", remResp)
		}
		remDelta, ok := remRawMap["delta"].(map[string]any)
		if !ok {
			t.Fatalf("RemoveDirectorNote expected delta object, got %+v", remRawMap)
		}
		if changed, _ := remDelta["directorNotesChanged"].(bool); !changed {
			t.Fatalf("raw delta directorNotesChanged must be true, got %+v", remDelta)
		}
		if _, has := remDelta["directorNotes"]; has {
			t.Fatalf("raw delta must omit directorNotes when empty, got %+v", remDelta)
		}
		if _, has := rawJSONMap(t, h.ExportJSON())["directorNotes"]; has {
			t.Fatalf("raw score JSON must omit directorNotes after removing last note")
		}
		afterRemove := h.ExportJSON()

		// Removing nonexistent noteId fails byte-identically.
		badRaw := h.Dispatch(`{"type":"RemoveDirectorNote","noteId":"dn_9999"}`)
		var badResp DispatchResponse
		if err := json.Unmarshal([]byte(badRaw), &badResp); err != nil || badResp.Ok || badResp.Error == nil {
			t.Fatalf("expected error for nonexistent noteId, got %s (%v)", badRaw, err)
		}
		if h.ExportJSON() != afterRemove {
			t.Fatalf("score mutated after rejected RemoveDirectorNote")
		}

		// Undo remove -> Redo remove -> Undo promote -> Undo insert byte-exact.
		uRem := mustUndoRedoDelta(t, h, "undo")
		if !uRem.Delta.DirectorNotesChanged || len(uRem.AffectedMeasureIDs) != 0 || h.ExportJSON() != afterPromote {
			t.Fatalf("Undo RemoveDirectorNote failed to restore afterPromote")
		}
		rRem := mustUndoRedoDelta(t, h, "redo")
		if !rRem.Delta.DirectorNotesChanged || h.ExportJSON() != afterRemove {
			t.Fatalf("Redo RemoveDirectorNote failed to restore afterRemove")
		}
		_ = mustUndoRedoDelta(t, h, "undo") // undo remove
		_ = mustUndoRedoDelta(t, h, "undo") // undo promote
		uIns := mustUndoRedoDelta(t, h, "undo")
		if !uIns.Delta.DirectorNotesChanged || h.ExportJSON() != beforeIns {
			t.Fatalf("Undo UpsertDirectorNote insert failed to restore beforeIns")
		}
	})

	t.Run("DeleteMeasure over 16 bars prunes directorNote via delta", func(t *testing.T) {
		h := NewBridgeHandler()
		_, _ = mustDispatchOK(t, h, `{"type":"InitEnsemblePreset","preset":"string-quartet","measures":18}`)
		snap := h.session.Snapshot()
		m17 := string(snap.MeasureMap[16].MeasureID)
		_, _ = mustDispatchOK(t, h, fmt.Sprintf(`{"type":"UpsertDirectorNote","measureId":%q,"text":"Temp bar 17 note"}`, m17))

		delResp, delRawMap := mustDispatchOK(t, h, fmt.Sprintf(`{"type":"DeleteMeasure","measureId":%q}`, m17))
		if delResp.FullScore != nil || delResp.Delta == nil {
			t.Fatalf("DeleteMeasure on 18-bar score expected delta (not fullScore), got %+v", delResp)
		}
		if !delResp.Delta.MeasureOrderChanged || !delResp.Delta.DirectorNotesChanged {
			t.Fatalf("expected measureOrderChanged && directorNotesChanged, got %+v", delResp.Delta)
		}
		if len(h.session.Snapshot().DirectorNotes) != 0 {
			t.Fatalf("expected bar 17 director note pruned, got %+v", h.session.Snapshot().DirectorNotes)
		}
		delDelta := delRawMap["delta"].(map[string]any)
		if _, has := delDelta["directorNotes"]; has {
			t.Fatalf("pruned DeleteMeasure delta must omit directorNotes, got %+v", delDelta)
		}
		if _, has := rawJSONMap(t, h.ExportJSON())["directorNotes"]; has {
			t.Fatalf("raw score JSON must omit directorNotes after pruning last note")
		}
	})

	t.Run("CompilePlayback timbrePresetId switches and omitempty", func(t *testing.T) {
		h := NewBridgeHandler()
		_, _ = mustDispatchOK(t, h, `{"type":"InitEnsemblePreset","preset":"string-quartet","measures":2}`)
		snap := h.session.Snapshot()
		m1 := string(snap.MeasureMap[1].MeasureID)
		p0 := string(snap.Parts[0].PartID)
		s0 := string(snap.Parts[0].Staves[0].StaffID)
		v0 := snap.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID
		b0 := putQuarterNote(t, h, m1, v0, 0, "G", 4)
		b1 := putQuarterNote(t, h, m1, v0, 1, "A", 4)
		b2 := putQuarterNote(t, h, m1, v0, 2, "B", 4)

		_, _ = mustDispatchOK(t, h, fmt.Sprintf(`{"type":"UpsertDirection","staffId":%q,"startEventId":%q,"category":"technique","text":"pizz."}`, s0, b0))
		_, _ = mustDispatchOK(t, h, fmt.Sprintf(`{"type":"UpsertDirection","staffId":%q,"startEventId":%q,"category":"technique","text":"arco"}`, s0, b2))

		eventsByID := func(raw string) map[string]map[string]any {
			var decoded struct {
				Events []map[string]any `json:"events"`
			}
			if err := json.Unmarshal([]byte(raw), &decoded); err != nil {
				t.Fatalf("unmarshal CompilePlayback JSON: %v", err)
			}
			out := make(map[string]map[string]any, len(decoded.Events))
			for _, ev := range decoded.Events {
				if id, ok := ev["eventId"].(string); ok {
					out[id] = ev
				}
			}
			return out
		}

		bowedEvents := eventsByID(h.CompilePlayback(`{"humanize":false}`))
		for _, id := range []string{b0, b1} {
			if got := bowedEvents[id]["timbrePresetId"]; got != "pizzicato-strings" {
				t.Fatalf("bowed base %s timbrePresetId=%v, want pizzicato-strings", id, got)
			}
		}
		if _, has := bowedEvents[b2]["timbrePresetId"]; has {
			t.Fatalf("bowed base %s after arco must omit timbrePresetId, got %v", b2, bowedEvents[b2]["timbrePresetId"])
		}

		// Switch base part timbre to pizzicato-strings; arco now overrides to bowed-strings.
		_, _ = mustDispatchOK(t, h, fmt.Sprintf(`{"type":"SetPartTimbre","partId":%q,"timbre":{"presetId":"pizzicato-strings"}}`, p0))
		pizzEvents := eventsByID(h.CompilePlayback(`{"humanize":false}`))
		if got := pizzEvents[b2]["timbrePresetId"]; got != "bowed-strings" {
			t.Fatalf("pizzicato base %s after arco timbrePresetId=%v, want bowed-strings", b2, got)
		}
	})
}
