package score

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
)

func barlinePtr(b BarlineStyle) *BarlineStyle { return &b }
func intPtr(n int) *int                       { return &n }

func assertUndoRedoByteIdentical(t *testing.T, before, after *Score, patch Patch) {
	t.Helper()
	beforeJSON, err := EncodeJSON(before)
	if err != nil {
		t.Fatalf("EncodeJSON before: %v", err)
	}
	afterJSON, err := EncodeJSON(after)
	if err != nil {
		t.Fatalf("EncodeJSON after: %v", err)
	}
	rev := patch.ApplyReverse(after)
	revJSON, _ := EncodeJSON(rev)
	if !bytes.Equal(beforeJSON, revJSON) {
		t.Fatalf("ApplyReverse not byte-identical:\nwant=%s\ngot=%s", beforeJSON, revJSON)
	}
	fwd := patch.ApplyForward(before)
	fwdJSON, _ := EncodeJSON(fwd)
	if !bytes.Equal(afterJSON, fwdJSON) {
		t.Fatalf("ApplyForward not byte-identical:\nwant=%s\ngot=%s", afterJSON, fwdJSON)
	}
}

func TestSetBarlineCommand(t *testing.T) {
	// F-03A: partial updates, repeat-times auto-reset, idempotent no-op, 1-step Undo/Redo.
	s := newTestScoreWithMeasures(t, 2)
	m0 := s.MeasureMap[0].MeasureID

	next, patch, affected, _, changed, err := s.Apply(SetBarlineCommand{
		MeasureID:    m0,
		BarlineLeft:  barlinePtr(BarlineRepeatStart),
		BarlineRight: barlinePtr(BarlineRepeatEnd),
		RepeatTimes:  intPtr(3),
	})
	if err != nil || !changed {
		t.Fatalf("SetBarline failed: changed=%v err=%v", changed, err)
	}
	if len(affected) != 1 || affected[0] != string(m0) {
		t.Fatalf("unexpected affected: %v", affected)
	}
	if next.MeasureMap[0].BarlineLeft != BarlineRepeatStart || next.MeasureMap[0].BarlineRight != BarlineRepeatEnd || next.MeasureMap[0].RepeatTimes != 3 {
		t.Fatalf("unexpected measure meta: %+v", next.MeasureMap[0])
	}
	assertUndoRedoByteIdentical(t, s, next, patch)

	// Idempotent no-op when applying identical values.
	_, _, _, _, changed2, err := next.Apply(SetBarlineCommand{
		MeasureID:   m0,
		BarlineLeft: barlinePtr(BarlineRepeatStart),
	})
	if err != nil || changed2 {
		t.Fatalf("expected idempotent no-op, got changed=%v err=%v", changed2, err)
	}

	// Changing repeat-end to double automatically clears RepeatTimes to 0.
	cleared, patch2, _, _, changed3, err := next.Apply(SetBarlineCommand{
		MeasureID:    m0,
		BarlineRight: barlinePtr(BarlineDouble),
	})
	if err != nil || !changed3 {
		t.Fatalf("SetBarline to double failed: changed=%v err=%v", changed3, err)
	}
	if cleared.MeasureMap[0].BarlineRight != BarlineDouble || cleared.MeasureMap[0].RepeatTimes != 0 {
		t.Fatalf("expected repeatTimes reset to 0, got %+v", cleared.MeasureMap[0])
	}
	if cleared.MeasureMap[0].BarlineLeft != BarlineRepeatStart {
		t.Fatalf("BarlineLeft should not be clobbered")
	}
	assertUndoRedoByteIdentical(t, next, cleared, patch2)
}

func TestToggleRepeatCommand(t *testing.T) {
	// F-03B: toggle start & end with times:3; toggle off resets RepeatTimes = 0 (kills M-07).
	s := newTestScoreWithMeasures(t, 2)
	m0 := s.MeasureMap[0].MeasureID

	s1, p1, _, _, changed, err := s.Apply(ToggleRepeatCommand{MeasureID: m0, Side: RepeatSideStart})
	if err != nil || !changed || s1.MeasureMap[0].BarlineLeft != BarlineRepeatStart {
		t.Fatalf("toggle start on failed: changed=%v err=%v meta=%+v", changed, err, s1.MeasureMap[0])
	}
	assertUndoRedoByteIdentical(t, s, s1, p1)

	s2, p2, _, _, changed, err := s1.Apply(ToggleRepeatCommand{MeasureID: m0, Side: RepeatSideEnd, Times: intPtr(3)})
	if err != nil || !changed || s2.MeasureMap[0].BarlineRight != BarlineRepeatEnd || s2.MeasureMap[0].RepeatTimes != 3 {
		t.Fatalf("toggle end on failed: changed=%v err=%v meta=%+v", changed, err, s2.MeasureMap[0])
	}
	assertUndoRedoByteIdentical(t, s1, s2, p2)

	// Toggle end off resets RepeatTimes = 0 while keeping BarlineLeft intact.
	s3, p3, _, _, changed, err := s2.Apply(ToggleRepeatCommand{MeasureID: m0, Side: RepeatSideEnd})
	if err != nil || !changed || s3.MeasureMap[0].BarlineRight != BarlineRegular || s3.MeasureMap[0].RepeatTimes != 0 {
		t.Fatalf("toggle end off failed: changed=%v err=%v meta=%+v", changed, err, s3.MeasureMap[0])
	}
	if s3.MeasureMap[0].BarlineLeft != BarlineRepeatStart {
		t.Fatalf("BarlineLeft should remain repeat-start")
	}
	assertUndoRedoByteIdentical(t, s2, s3, p3)
}

func TestSetVoltaCommandAndSplitHealing(t *testing.T) {
	// F-03C: contiguous group, deterministic vol_* ID, split-enclosing-volta healing.
	s := newTestScoreWithMeasures(t, 4)
	mIDs := []NodeID{s.MeasureMap[0].MeasureID, s.MeasureMap[1].MeasureID, s.MeasureMap[2].MeasureID}

	s1, p1, affected, createdID, changed, err := s.Apply(SetVoltaCommand{
		MeasureIDs: mIDs,
		Numbers:    []int{1},
		Text:       "1.",
	})
	if err != nil || !changed {
		t.Fatalf("SetVolta failed: changed=%v err=%v", changed, err)
	}
	if !strings.HasPrefix(createdID, PrefixVolta+"_") {
		t.Fatalf("expected deterministic vol_* createdID, got %q", createdID)
	}
	if len(affected) != 3 {
		t.Fatalf("expected 3 affected measures, got %v", affected)
	}
	assertUndoRedoByteIdentical(t, s, s1, p1)

	// Overwrite middle bar m[1] -> splits old group into left m[0] and right m[2] with fresh ID.
	s2, p2, affected2, created2, changed, err := s1.Apply(SetVoltaCommand{
		MeasureIDs: []NodeID{s1.MeasureMap[1].MeasureID},
		Numbers:    []int{2},
		Text:       "2.",
		OpenRight:  true,
	})
	if err != nil || !changed {
		t.Fatalf("split SetVolta failed: changed=%v err=%v", changed, err)
	}
	if len(affected2) != 2 {
		t.Fatalf("expected overwritten bar + healed right tail in affected, got %v", affected2)
	}
	if s2.MeasureMap[0].Volta.GroupID != createdID {
		t.Fatalf("left tail should keep original GroupID %q", createdID)
	}
	if s2.MeasureMap[1].Volta.GroupID != created2 {
		t.Fatalf("middle bar should have new GroupID %q", created2)
	}
	if s2.MeasureMap[2].Volta.GroupID == createdID || s2.MeasureMap[2].Volta.GroupID == created2 {
		t.Fatalf("right tail must have a fresh healed GroupID, got %q", s2.MeasureMap[2].Volta.GroupID)
	}
	assertUndoRedoByteIdentical(t, s1, s2, p2)
}

func TestClearVoltaCommand(t *testing.T) {
	// F-03D: wholeGroup, single bar middle split healing, idempotent no-op.
	s := newTestScoreWithMeasures(t, 4)
	s1, _, _, gID, _, err := s.Apply(SetVoltaCommand{
		MeasureIDs: []NodeID{s.MeasureMap[0].MeasureID, s.MeasureMap[1].MeasureID, s.MeasureMap[2].MeasureID},
		Numbers:    []int{1},
		Text:       "1.",
	})
	if err != nil {
		t.Fatalf("setup SetVolta: %v", err)
	}

	// No-op on measure without volta.
	_, _, _, _, changed, err := s1.Apply(ClearVoltaCommand{MeasureID: s1.MeasureMap[3].MeasureID})
	if err != nil || changed {
		t.Fatalf("expected no-op on empty volta, got changed=%v err=%v", changed, err)
	}

	// Clear middle bar (WholeGroup: false) -> heals right tail with fresh GroupID.
	sSplit, pSplit, affected, _, changed, err := s1.Apply(ClearVoltaCommand{MeasureID: s1.MeasureMap[1].MeasureID})
	if err != nil || !changed {
		t.Fatalf("clear middle bar failed: changed=%v err=%v", changed, err)
	}
	if sSplit.MeasureMap[1].Volta != nil {
		t.Fatalf("middle bar volta should be nil")
	}
	if sSplit.MeasureMap[0].Volta.GroupID != gID || sSplit.MeasureMap[2].Volta.GroupID == gID {
		t.Fatalf("expected left=%q right!=%q, got left=%q right=%q", gID, gID, sSplit.MeasureMap[0].Volta.GroupID, sSplit.MeasureMap[2].Volta.GroupID)
	}
	if len(affected) != 2 {
		t.Fatalf("expected 2 affected bars on middle split, got %v", affected)
	}
	assertUndoRedoByteIdentical(t, s1, sSplit, pSplit)

	// Clear WholeGroup: true removes all bars sharing gID.
	sWhole, pWhole, affectedW, _, changed, err := s1.Apply(ClearVoltaCommand{MeasureID: s1.MeasureMap[1].MeasureID, WholeGroup: true})
	if err != nil || !changed || len(affectedW) != 3 {
		t.Fatalf("clear whole group failed: changed=%v affected=%v err=%v", changed, affectedW, err)
	}
	for i := 0; i < 3; i++ {
		if sWhole.MeasureMap[i].Volta != nil {
			t.Fatalf("measure %d volta should be nil", i)
		}
	}
	assertUndoRedoByteIdentical(t, s1, sWhole, pWhole)
}

func TestBatchRepeatVoltaUndoRedo(t *testing.T) {
	s := newTestScoreWithMeasures(t, 4)
	batch := BatchCommand{
		Label: "add repeat and voltas",
		Commands: []Command{
			ToggleRepeatCommand{MeasureID: s.MeasureMap[0].MeasureID, Side: RepeatSideStart},
			SetVoltaCommand{MeasureIDs: []NodeID{s.MeasureMap[1].MeasureID}, Numbers: []int{1}, Text: "1."},
			ToggleRepeatCommand{MeasureID: s.MeasureMap[1].MeasureID, Side: RepeatSideEnd, Times: intPtr(2)},
			SetVoltaCommand{MeasureIDs: []NodeID{s.MeasureMap[2].MeasureID}, Numbers: []int{2}, Text: "2.", OpenRight: true},
			SetBarlineCommand{MeasureID: s.MeasureMap[3].MeasureID, BarlineRight: barlinePtr(BarlineFinal)},
		},
	}
	next, patch, _, _, changed, err := s.Apply(batch)
	if err != nil || !changed {
		t.Fatalf("batch apply failed: changed=%v err=%v", changed, err)
	}
	assertUndoRedoByteIdentical(t, s, next, patch)
}

func TestUnmarshalRepeatVoltaCommands(t *testing.T) {
	payloads := []struct {
		raw  string
		kind CommandKind
	}{
		{`{"type":"SetBarline","measureId":"m_1","barlineLeft":"repeat-start","barlineRight":"repeat-end","repeatTimes":3}`, CmdSetBarline},
		{`{"type":"ToggleRepeat","measureId":"m_1","side":"end","times":3}`, CmdToggleRepeat},
		{`{"type":"SetVolta","measureIds":["m_1","m_2"],"numbers":[1,2],"text":"1., 2.","openRight":false}`, CmdSetVolta},
		{`{"type":"ClearVolta","measureId":"m_1","wholeGroup":true}`, CmdClearVolta},
	}
	for _, tc := range payloads {
		cmd, err := UnmarshalCommand([]byte(tc.raw))
		if err != nil {
			t.Fatalf("UnmarshalCommand(%s): %v", tc.kind, err)
		}
		if cmd.CommandType() != tc.kind {
			t.Fatalf("got kind %q, want %q", cmd.CommandType(), tc.kind)
		}
		if err := cmd.Validate(); err != nil {
			t.Fatalf("Validate(%s): %v", tc.kind, err)
		}
		// Ensure BatchCommand round-trip also succeeds.
		b, err := json.Marshal(BatchCommand{Commands: []Command{cmd}})
		if err != nil {
			t.Fatalf("Marshal BatchCommand(%s): %v", tc.kind, err)
		}
		if _, err := UnmarshalCommand(b); err != nil {
			t.Fatalf("Unmarshal BatchCommand(%s): %v", tc.kind, err)
		}
	}
}

func TestSetBarlineToggleRepeatSetVoltaNegative(t *testing.T) {
	s := newTestScoreWithMeasures(t, 4)
	cases := []struct {
		name string
		cmd  Command
		code DomainErrorCode
	}{
		{"F-03N1 SetBarline missing measure", SetBarlineCommand{MeasureID: "m_999", BarlineLeft: barlinePtr(BarlineDouble)}, ErrInvalidTarget},
		{"F-03N1 ToggleRepeat missing measure", ToggleRepeatCommand{MeasureID: "m_999", Side: RepeatSideStart}, ErrInvalidTarget},
		{"F-03N1 ClearVolta missing measure", ClearVoltaCommand{MeasureID: "m_999"}, ErrInvalidTarget},
		{"F-03N2 SetVolta empty measureIds", SetVoltaCommand{Numbers: []int{1}}, ErrInvalidTarget},
		{"F-03N2 SetVolta duplicate measureIds", SetVoltaCommand{MeasureIDs: []NodeID{s.MeasureMap[0].MeasureID, s.MeasureMap[0].MeasureID}, Numbers: []int{1}}, ErrInvalidTarget},
		{"F-03N2 SetVolta non-contiguous", SetVoltaCommand{MeasureIDs: []NodeID{s.MeasureMap[0].MeasureID, s.MeasureMap[2].MeasureID}, Numbers: []int{1}}, ErrInvalidTarget},
		{"F-03N3 ToggleRepeat invalid side", ToggleRepeatCommand{MeasureID: s.MeasureMap[0].MeasureID, Side: "middle"}, ErrInvalidTarget},
		{"F-03N3 ToggleRepeat times on start", ToggleRepeatCommand{MeasureID: s.MeasureMap[0].MeasureID, Side: RepeatSideStart, Times: intPtr(3)}, ErrInvalidTarget},
		{"F-03N3 ToggleRepeat times 1", ToggleRepeatCommand{MeasureID: s.MeasureMap[0].MeasureID, Side: RepeatSideEnd, Times: intPtr(1)}, ErrOutOfRange},
		{"F-03N3 ToggleRepeat times 17", ToggleRepeatCommand{MeasureID: s.MeasureMap[0].MeasureID, Side: RepeatSideEnd, Times: intPtr(17)}, ErrOutOfRange},
		{"SetBarline empty", SetBarlineCommand{MeasureID: s.MeasureMap[0].MeasureID}, ErrInvalidTarget},
		{"SetBarline times on double", SetBarlineCommand{MeasureID: s.MeasureMap[0].MeasureID, BarlineRight: barlinePtr(BarlineDouble), RepeatTimes: intPtr(2)}, ErrInvalidTarget},
		{"SetBarline times 17", SetBarlineCommand{MeasureID: s.MeasureMap[0].MeasureID, BarlineRight: barlinePtr(BarlineRepeatEnd), RepeatTimes: intPtr(17)}, ErrOutOfRange},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, _, _, _, changed, err := s.Apply(tc.cmd)
			if err == nil || changed {
				t.Fatalf("expected error for %s, got changed=%v err=%v", tc.name, changed, err)
			}
			de, ok := err.(*DomainError)
			if !ok || de.Code != tc.code {
				t.Fatalf("expected code %s, got %T (%v)", tc.code, err, err)
			}
		})
	}
}
