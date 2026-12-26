package score

import (
	"encoding/json"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestInsertGraceNoteAndUndoRedo(t *testing.T) {
	s := newTestScore(t)
	mID := s.MeasureMap[0].MeasureID
	vID := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	e5 := note.Pitch{Step: note.StepE, Octave: 5}

	s, _, _, hostID, _, err := s.Apply(PutEventCommand{
		MeasureID: mID, VoiceID: vID, Offset: mf(0, 1), Kind: note.KindNote, Duration: mf(1, 4), Pitch: &c5,
	})
	if err != nil {
		t.Fatalf("seed PutEvent: %v", err)
	}

	// F-03A: JSON UnmarshalCommand round-trip for InsertGraceNote.
	raw := []byte(`{"type":"InsertGraceNote","measureId":"` + string(mID) + `","voiceId":"` + string(vID) +
		`","targetEventId":"` + hostID + `","kind":"acciaccatura","displayDuration":{"num":1,"den":8},"pitch":{"step":"D","alter":0,"octave":5}}`)
	cmd, err := UnmarshalCommand(raw)
	if err != nil {
		t.Fatalf("UnmarshalCommand(InsertGraceNote): %v", err)
	}
	beforeLeading := s.Clone()
	s1, patch1, _, gLeadID, changed, err := s.Apply(cmd)
	if err != nil || !changed || gLeadID == "" {
		t.Fatalf("InsertGraceNote leading failed: id=%q changed=%v err=%v", gLeadID, changed, err)
	}
	evs := s1.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if evs[0].EventID != gLeadID || !evs[0].IsGrace() || evs[1].EventID != hostID {
		t.Fatalf("unexpected event order after leading grace insert: %+v", evs)
	}

	// Trailing Nachschlag insertion (TargetEventID empty).
	beforeTrail := s1.Clone()
	s2, patch2, _, gTrailID, _, err := s1.Apply(InsertGraceNoteCommand{
		MeasureID: mID, VoiceID: vID, Kind: note.GraceAppoggiatura, Pitch: &e5,
	})
	if err != nil {
		t.Fatalf("InsertGraceNote trailing failed: %v", err)
	}
	evs2 := s2.Parts[0].Staves[0].Measures[0].Voices[0].Events
	last := evs2[len(evs2)-1]
	if last.EventID != gTrailID || last.Grace.Kind != note.GraceAppoggiatura || !last.Grace.DisplayDuration.Equal(mf(1, 8)) {
		t.Fatalf("unexpected trailing grace: %+v", last)
	}

	// 1-step Undo/Redo byte-identical check.
	undone2 := patch2.ApplyReverse(s2)
	assertJSONEqual(t, beforeTrail, undone2)
	redone2 := patch2.ApplyForward(undone2)
	assertJSONEqual(t, s2, redone2)

	undone1 := patch1.ApplyReverse(s1)
	assertJSONEqual(t, beforeLeading, undone1)
	redone1 := patch1.ApplyForward(undone1)
	assertJSONEqual(t, s1, redone1)
	_ = d5
}

func TestToggleGraceSlashAndNegatives(t *testing.T) {
	s := newTestScore(t)
	mID := s.MeasureMap[0].MeasureID
	vID := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}

	s, _, _, hostID, _, err := s.Apply(PutEventCommand{
		MeasureID: mID, VoiceID: vID, Offset: mf(0, 1), Kind: note.KindNote, Duration: mf(1, 4), Pitch: &c5,
	})
	if err != nil {
		t.Fatal(err)
	}
	// F-03N1 / M-08: ToggleGraceSlash on non-grace event must fail with ErrInvalidTarget.
	if _, _, _, _, _, err := s.Apply(ToggleGraceSlashCommand{
		MeasureID: mID, VoiceID: vID, EventID: NodeID(hostID),
	}); !isErrCode(err, ErrInvalidTarget) {
		t.Fatalf("F-03N1 expected ErrInvalidTarget, got %v", err)
	}

	s, _, _, graceID, _, err := s.Apply(InsertGraceNoteCommand{
		MeasureID: mID, VoiceID: vID, TargetEventID: NodeID(hostID), Kind: note.GraceAcciaccatura, Pitch: &d5,
	})
	if err != nil {
		t.Fatal(err)
	}

	raw := []byte(`{"type":"ToggleGraceSlash","measureId":"` + string(mID) + `","voiceId":"` + string(vID) + `","eventId":"` + graceID + `"}`)
	cmd, err := UnmarshalCommand(raw)
	if err != nil {
		t.Fatalf("UnmarshalCommand(ToggleGraceSlash): %v", err)
	}
	before := s.Clone()
	s1, patch1, _, _, _, err := s.Apply(cmd)
	if err != nil {
		t.Fatalf("first ToggleGraceSlash: %v", err)
	}
	if s1.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Grace.Kind != note.GraceAppoggiatura {
		t.Fatal("expected appoggiatura after first toggle")
	}
	s2, _, _, _, _, err := s1.Apply(cmd)
	if err != nil {
		t.Fatalf("second ToggleGraceSlash: %v", err)
	}
	if s2.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Grace.Kind != note.GraceAcciaccatura {
		t.Fatal("expected acciaccatura after second toggle")
	}

	undone := patch1.ApplyReverse(s1)
	assertJSONEqual(t, before, undone)
}

func TestApplyRemoveTupletAndNegatives(t *testing.T) {
	s := newTestScore(t)
	mID := s.MeasureMap[0].MeasureID
	vID := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}

	s, _, _, hostID, _, err := s.Apply(PutEventCommand{
		MeasureID: mID, VoiceID: vID, Offset: mf(0, 1), Kind: note.KindNote, Duration: mf(1, 4), Pitch: &c5,
	})
	if err != nil {
		t.Fatal(err)
	}

	// F-03C: single-event ApplyTuplet JSON round-trip.
	rawApply := []byte(`{"type":"ApplyTuplet","measureId":"` + string(mID) + `","voiceId":"` + string(vID) +
		`","eventId":"` + hostID + `","actualNotes":3,"normalNotes":2}`)
	applyCmd, err := UnmarshalCommand(rawApply)
	if err != nil {
		t.Fatalf("UnmarshalCommand(ApplyTuplet): %v", err)
	}
	beforeApply := s.Clone()
	sTup, patchApply, _, groupID, _, err := s.Apply(applyCmd)
	if err != nil || groupID == "" {
		t.Fatalf("ApplyTuplet failed: groupID=%q err=%v", groupID, err)
	}
	evs := sTup.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(evs) < 3 {
		t.Fatalf("expected >= 3 events after triplet split, got %d", len(evs))
	}
	for i := 0; i < 3; i++ {
		if !evs[i].Duration.Equal(mf(1, 12)) || evs[i].Tuplet == nil || evs[i].Tuplet.GroupID != groupID {
			t.Fatalf("triplet member[%d] invalid: %+v", i, evs[i])
		}
	}
	if !evs[0].IsNote() || !evs[1].IsRest() || !evs[2].IsRest() {
		t.Fatalf("expected [note, rest, rest], got [%s, %s, %s]", evs[0].Kind, evs[1].Kind, evs[2].Kind)
	}

	// Undo/Redo single-event ApplyTuplet.
	undone := patchApply.ApplyReverse(sTup)
	assertJSONEqual(t, beforeApply, undone)
	redone := patchApply.ApplyForward(undone)
	assertJSONEqual(t, sTup, redone)

	// F-03N2: ApplyTuplet on grace note rejected without mutating score.
	sWithGrace, _, _, graceID, _, err := sTup.Apply(InsertGraceNoteCommand{
		MeasureID: mID, VoiceID: vID, TargetEventID: NodeID(evs[0].EventID), Kind: note.GraceAcciaccatura, Pitch: &d5,
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, _, _, err := sWithGrace.Apply(ApplyTupletCommand{
		MeasureID: mID, VoiceID: vID, EventID: NodeID(graceID), ActualNotes: 3, NormalNotes: 2,
	}); !isErrCode(err, ErrInvalidTarget) {
		t.Fatalf("F-03N2 expected ErrInvalidTarget on grace ApplyTuplet, got %v", err)
	}

	// F-03N3: RemoveTuplet on unknown GroupID rejected cleanly.
	if _, _, _, _, _, err := sTup.Apply(RemoveTupletCommand{
		MeasureID: mID, VoiceID: vID, GroupID: "tup_99999",
	}); !isErrCode(err, ErrInvalidTarget) {
		t.Fatalf("F-03N3 expected ErrInvalidTarget on unknown GroupID, got %v", err)
	}

	// RemoveTuplet JSON round-trip dissolves triplet back to quarter note C5.
	rawRem := []byte(`{"type":"RemoveTuplet","measureId":"` + string(mID) + `","voiceId":"` + string(vID) + `","groupId":"` + groupID + `"}`)
	remCmd, err := UnmarshalCommand(rawRem)
	if err != nil {
		t.Fatalf("UnmarshalCommand(RemoveTuplet): %v", err)
	}
	beforeRem := sTup.Clone()
	sDissolved, patchRem, _, _, _, err := sTup.Apply(remCmd)
	if err != nil {
		t.Fatalf("RemoveTuplet failed: %v", err)
	}
	dEv0 := sDissolved.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !dEv0.IsNote() || !dEv0.Duration.Equal(mf(1, 4)) || dEv0.Tuplet != nil {
		t.Fatalf("expected restored quarter note without tuplet, got %+v", dEv0)
	}
	undoneRem := patchRem.ApplyReverse(sDissolved)
	assertJSONEqual(t, beforeRem, undoneRem)

	// Multi-event ApplyTuplet (3 contiguous eighth notes -> 3:2 triplet spanning 1/4).
	sm := newTestScore(t)
	mmID := sm.MeasureMap[0].MeasureID
	mvID := NodeID(sm.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	var ids []NodeID
	for i := 0; i < 3; i++ {
		var nid string
		sm, _, _, nid, _, err = sm.Apply(PutEventCommand{
			MeasureID: mmID, VoiceID: mvID, Offset: mf(int64(i), 8), Kind: note.KindNote, Duration: mf(1, 8), Pitch: &c5,
		})
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, NodeID(nid))
	}
	sMulti, _, _, mGroupID, _, err := sm.Apply(ApplyTupletCommand{
		MeasureID: mmID, VoiceID: mvID, EventIDs: ids, ActualNotes: 3, NormalNotes: 2,
	})
	if err != nil || mGroupID == "" {
		t.Fatalf("multi-event ApplyTuplet failed: %v", err)
	}
	mEvs := sMulti.Parts[0].Staves[0].Measures[0].Voices[0].Events
	for i := 0; i < 3; i++ {
		if !mEvs[i].Duration.Equal(mf(1, 12)) || mEvs[i].Tuplet == nil || mEvs[i].Tuplet.GroupID != mGroupID {
			t.Fatalf("multi triplet[%d] invalid: %+v", i, mEvs[i])
		}
	}
}

func TestDeleteTupletNoteAndDeleteGraceNote(t *testing.T) {
	s := newTestScore(t)
	mID := s.MeasureMap[0].MeasureID
	vID := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	e5 := note.Pitch{Step: note.StepE, Octave: 5}
	tm := &note.TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mf(1, 8)}

	n1 := s.MintID(PrefixEvent)
	n2 := s.MintID(PrefixEvent)
	n3 := s.MintID(PrefixEvent)
	s.Parts[0].Staves[0].Measures[0].Voices[0].Events = []note.Event{
		{EventID: string(n1), Kind: note.KindNote, Duration: mf(1, 12), Pitch: &c5, Tuplet: tm.Clone()},
		{EventID: string(n2), Kind: note.KindNote, Duration: mf(1, 12), Pitch: &d5, Tuplet: tm.Clone()},
		{EventID: string(n3), Kind: note.KindNote, Duration: mf(1, 12), Pitch: &e5, Tuplet: tm.Clone()},
		note.NewRest(string(s.MintID(PrefixEvent)), mf(3, 4)),
	}

	// F-03D: deleting middle triplet note substitutes matching tuplet rest.
	beforeDel := s.Clone()
	sAfter, patchDel, _, _, _, err := s.Apply(DeleteEventCommand{
		MeasureID: mID, VoiceID: vID, EventID: n2,
	})
	if err != nil {
		t.Fatalf("DeleteEvent on tuplet note failed: %v", err)
	}
	mid := sAfter.Parts[0].Staves[0].Measures[0].Voices[0].Events[1]
	if !mid.IsRest() || !mid.Duration.Equal(mf(1, 12)) || mid.Tuplet == nil || mid.Tuplet.GroupID != "tup_1" {
		t.Fatalf("F-03D expected matching tuplet rest, got %+v", mid)
	}
	undone := patchDel.ApplyReverse(sAfter)
	assertJSONEqual(t, beforeDel, undone)

	// Deleting a grace note leaves metric events intact; undo restores exact AST including nextId.
	sG, patchG, _, gID, _, err := sAfter.Apply(InsertGraceNoteCommand{
		MeasureID: mID, VoiceID: vID, TargetEventID: n1, Kind: note.GraceAcciaccatura, Pitch: &d5,
	})
	if err != nil {
		t.Fatal(err)
	}
	sNoG, _, _, _, _, err := sG.Apply(DeleteEventCommand{
		MeasureID: mID, VoiceID: vID, EventID: NodeID(gID),
	})
	if err != nil {
		t.Fatalf("DeleteEvent on grace note failed: %v", err)
	}
	wantParts, _ := json.Marshal(sAfter.Parts)
	gotParts, _ := json.Marshal(sNoG.Parts)
	if string(wantParts) != string(gotParts) {
		t.Fatalf("parts mismatch after deleting grace note:\nwant: %s\ngot:  %s", wantParts, gotParts)
	}
	assertJSONEqual(t, sAfter, patchG.ApplyReverse(sG))
}

func TestBatchGraceTupletUndoRedo(t *testing.T) {
	s := newTestScore(t)
	mID := s.MeasureMap[0].MeasureID
	vID := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}

	s, _, _, hostID, _, err := s.Apply(PutEventCommand{
		MeasureID: mID, VoiceID: vID, Offset: mf(0, 1), Kind: note.KindNote, Duration: mf(1, 4), Pitch: &c5,
	})
	if err != nil {
		t.Fatal(err)
	}
	before := s.Clone()

	// M-09: BatchCommand relies on buildDiffPatch -> measureEqual capturing Grace & Tuplet edits.
	sBatch, patch, _, _, _, err := s.Apply(BatchCommand{
		Label: "grace+tuplet",
		Commands: []Command{
			ApplyTupletCommand{MeasureID: mID, VoiceID: vID, EventID: NodeID(hostID), ActualNotes: 3, NormalNotes: 2},
			InsertGraceNoteCommand{MeasureID: mID, VoiceID: vID, TargetEventID: NodeID(hostID), Kind: note.GraceAcciaccatura, Pitch: &d5},
		},
	})
	if err != nil {
		t.Fatalf("BatchCommand failed: %v", err)
	}
	undone := patch.ApplyReverse(sBatch)
	assertJSONEqual(t, before, undone)
	redone := patch.ApplyForward(undone)
	assertJSONEqual(t, sBatch, redone)
}

func assertJSONEqual(t *testing.T, want, got *Score) {
	t.Helper()
	wb, err := json.Marshal(want)
	if err != nil {
		t.Fatal(err)
	}
	gb, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	if string(wb) != string(gb) {
		t.Fatalf("score JSON mismatch:\nwant: %s\ngot:  %s", wb, gb)
	}
}
