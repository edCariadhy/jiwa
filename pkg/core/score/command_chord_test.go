package score

import (
	"bytes"
	"encoding/json"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func newSingleNoteBarScore(t *testing.T, beats int, p note.Pitch, lyrics []note.Lyric) *Score {
	t.Helper()
	q := measure.Fraction{Num: 1, Den: 4}
	e1 := note.NewNote("e_1", q, p)
	if len(lyrics) > 0 {
		var err error
		e1, err = e1.WithLyrics(lyrics)
		if err != nil {
			t.Fatal(err)
		}
	}
	events := []note.Event{e1}
	for i := 1; i < beats; i++ {
		events = append(events, note.NewRest(string(FormatID("e", uint64(i+1))), q))
	}
	return &Score{
		SchemaVersion: "2.0",
		NextID:        100,
		Metadata:      Metadata{Title: "Chord Cmd Test"},
		MeasureMap: []MeasureMeta{{
			MeasureID:     "m_1",
			Index:         0,
			TimeSignature: &measure.TimeSignature{Beats: beats, BeatType: 4},
			KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
			Tempo:         &Tempo{BeatUnit: q, BPM: 120},
		}},
		Parts: []Part{{
			PartID: "p_1", Name: "P", ShortName: "P", Role: RoleMelody,
			Staves: []Staff{{
				StaffID: "s_1", Clef: "treble",
				Measures: []Measure{{
					MeasureID: "m_1",
					Voices:    []note.Voice{{VoiceID: "v_1", Events: events}},
				}},
			}},
		}},
		Spans: []Span{},
	}
}

func FormatID(prefix string, n uint64) NodeID {
	id, _ := FormatNodeID(prefix, n)
	return id
}

func TestChordCommandAddRemoveSetAndUndo_F02A_F02B_F02C(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4, e4, g4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4), pitch(note.StepG, 0, 4)

	// F-02A: AddChordToneCommand upgrades Note -> Chord and materializes legacy TiePitch: nil tie.
	e1 := note.NewNote("e_1", q, c4)
	e1, _ = e1.WithLyrics([]note.Lyric{{Verse: 1, Text: "A", Syllabic: note.SyllabicSingle}})
	e2 := note.NewNote("e_2", q, c4)
	s := newTwoBarChordScore(t, e1, e2, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
	})
	if err := s.Validate(); err != nil {
		t.Fatal(err)
	}
	origJSON, _ := EncodeJSON(s)

	s1, p1, _, _, changed, err := s.Apply(AddChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: g4})
	if err != nil || !changed {
		t.Fatalf("AddChordTone failed: changed=%v err=%v", changed, err)
	}
	gotEv := s1.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !gotEv.IsChord() || gotEv.EventID != "e_1" || len(gotEv.Lyrics) != 1 || !gotEv.Duration.Equal(q) {
		t.Fatalf("unexpected upgraded chord: %+v", gotEv)
	}
	if s1.Spans[0].TiePitch == nil || *s1.Spans[0].TiePitch != c4 {
		t.Fatalf("expected legacy tie to materialize TiePitch=C4, got %+v", s1.Spans[0].TiePitch)
	}
	if !p1.SpansChanged {
		t.Fatalf("expected Patch.SpansChanged == true when legacy tie materialized")
	}

	// Duplicate exact pitch is a no-op.
	if _, _, _, _, changed, err := s1.Apply(AddChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: g4}); err != nil || changed {
		t.Fatalf("duplicate AddChordTone expected no-op: changed=%v err=%v", changed, err)
	}

	// 1-step Undo restores KindNote and TiePitch == nil byte-identically.
	undo1 := p1.ApplyReverse(s1)
	undo1JSON, _ := EncodeJSON(undo1)
	if !bytes.Equal(origJSON, undo1JSON) {
		t.Fatalf("F-02A Undo mismatch:\norig: %s\nundo: %s", origJSON, undo1JSON)
	}
	// Redo forward restores chord and materialized tie.
	redo1 := p1.ApplyForward(undo1)
	if redo1.Spans[0].TiePitch == nil || *redo1.Spans[0].TiePitch != c4 {
		t.Fatalf("F-02A Redo failed to restore TiePitch")
	}

	// F-02B: RemoveChordToneCommand 3->2 (pruning E4 tie) and 2->1 downgrade to KindNote.
	ch3, _ := note.NewChord("e_1", q, []note.Pitch{c4, e4, g4})
	ch3, _ = ch3.WithLyrics([]note.Lyric{{Verse: 1, Text: "A", Syllabic: note.SyllabicSingle}})
	ch3End, _ := note.NewChord("e_2", q, []note.Pitch{c4, e4, g4})
	tieE := e4
	sB := newTwoBarChordScore(t, ch3, ch3End, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2", TiePitch: &tieE},
	})
	sBOrigJSON, _ := EncodeJSON(sB)
	sB1, pB1, _, _, changed, err := sB.Apply(RemoveChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: e4})
	if err != nil || !changed {
		t.Fatalf("RemoveChordTone 3->2 failed: changed=%v err=%v", changed, err)
	}
	if len(sB1.Spans) != 0 {
		t.Fatalf("expected TiePitch=E4 span to be pruned, got %+v", sB1.Spans)
	}
	sB2, pB2, _, _, changed, err := sB1.Apply(RemoveChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: g4})
	if err != nil || !changed {
		t.Fatalf("RemoveChordTone 2->1 failed: changed=%v err=%v", changed, err)
	}
	downEv := sB2.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !downEv.IsNote() || *downEv.Pitch != c4 || downEv.Pitches != nil || downEv.EventID != "e_1" || len(downEv.Lyrics) != 1 {
		t.Fatalf("unexpected downgraded event: %+v", downEv)
	}
	sBUndo := pB1.ApplyReverse(pB2.ApplyReverse(sB2))
	sBUndoJSON, _ := EncodeJSON(sBUndo)
	if !bytes.Equal(sBOrigJSON, sBUndoJSON) {
		t.Fatalf("F-02B 2-step Undo mismatch")
	}

	// F-02C: SetChordPitchesCommand normalizes unsorted pitches and materializes legacy tie.
	sC := newTwoBarChordScore(t, e1, e2, []Span{
		{SpanID: "t_1", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 0, StartEventID: "e_1", EndEventID: "e_2"},
	})
	sC1, pC1, _, _, changed, err := sC.Apply(SetChordPitchesCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitches: []note.Pitch{g4, c4, e4},
	})
	if err != nil || !changed {
		t.Fatalf("SetChordPitches failed: changed=%v err=%v", changed, err)
	}
	gotC := sC1.Parts[0].Staves[0].Measures[0].Voices[0].Events[0]
	if !gotC.IsChord() || gotC.Pitches[0] != c4 || gotC.Pitches[1] != e4 || gotC.Pitches[2] != g4 {
		t.Fatalf("unexpected normalized chord: %+v", gotC)
	}
	if sC1.Spans[0].TiePitch == nil || *sC1.Spans[0].TiePitch != c4 {
		t.Fatalf("SetChordPitches upgrade failed to materialize legacy tie")
	}
	if !pC1.SpansChanged {
		t.Fatalf("expected SpansChanged=true on SetChordPitches upgrade")
	}
	// len==1 downgrades to KindNote.
	sC2, _, _, _, changed, err := sC1.Apply(SetChordPitchesCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitches: []note.Pitch{c4},
	})
	if err != nil || !changed || !sC2.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].IsNote() {
		t.Fatalf("SetChordPitches len==1 downgrade failed")
	}
}

func TestPutChordAutoTieAndVoiceProvisioning_F02D(t *testing.T) {
	c4, e4, g4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4), pitch(note.StepG, 0, 4)
	s := newSingleNoteBarScore(t, 4, c4, nil)
	// Add voices 1 and 2 on m_1 (m_2 does not exist yet and will be appended with only voice 0 until provisioned).
	var err error
	s, _, _, v1ID, _, err := s.Apply(AddVoiceCommand{StaffID: "s_1", MeasureID: "m_1"})
	if err != nil {
		t.Fatal(err)
	}
	s, _, _, v2ID, _, err := s.Apply(AddVoiceCommand{StaffID: "s_1", MeasureID: "m_1"})
	if err != nil {
		t.Fatal(err)
	}
	_ = v1ID
	origJSON, _ := EncodeJSON(s)

	// Non-auto-tie overflow returns ErrBarOverflow with details.
	_, _, _, _, _, ovErr := s.Apply(PutChordCommand{
		StaffID: "s_1", MeasureID: "m_1", VoiceID: NodeID(v2ID),
		Offset:   measure.Fraction{Num: 3, Den: 4},
		Duration: measure.Fraction{Num: 1, Den: 2},
		Pitches:  []note.Pitch{g4, c4, e4},
		AutoTie:  false,
	})
	assertDomainErrCode(t, ovErr, ErrBarOverflow)

	// F-02D: AutoTie splits across barline, provisions voices 0..2 on appended m_2, creates 3 ascending-MIDI ties.
	next, patch, affected, headID, changed, err := s.Apply(PutChordCommand{
		StaffID: "s_1", MeasureID: "m_1", VoiceID: NodeID(v2ID),
		Offset:   measure.Fraction{Num: 3, Den: 4},
		Duration: measure.Fraction{Num: 1, Den: 2},
		Pitches:  []note.Pitch{g4, c4, e4},
		AutoTie:  true,
	})
	if err != nil || !changed || headID == "" {
		t.Fatalf("PutChord AutoTie failed: changed=%v headID=%q err=%v", changed, headID, err)
	}
	if len(next.MeasureMap) != 2 || len(affected) != 2 {
		t.Fatalf("expected 2 measures after AutoTie spill, got %d (affected=%v)", len(next.MeasureMap), affected)
	}
	if len(next.Parts[0].Staves[0].Measures[1].Voices) != 3 {
		t.Fatalf("expected voice slot 2 provisioned on m_2, got %d voices", len(next.Parts[0].Staves[0].Measures[1].Voices))
	}
	if len(next.Spans) != 3 {
		t.Fatalf("expected 3 per-pitch SpanTies, got %d: %+v", len(next.Spans), next.Spans)
	}
	wantMIDI := []int{60, 64, 67}
	for i, sp := range next.Spans {
		if sp.Kind != SpanTie || sp.VoiceSlot != 2 || sp.TiePitch == nil || sp.TiePitch.MIDI() != wantMIDI[i] {
			t.Fatalf("span[%d] unexpected: %+v", i, sp)
		}
	}
	undone := patch.ApplyReverse(next)
	undoneJSON, _ := EncodeJSON(undone)
	if !bytes.Equal(origJSON, undoneJSON) {
		t.Fatalf("F-02D Undo mismatch:\norig: %s\nundo: %s", origJSON, undoneJSON)
	}
}

func TestChordCommandNegativesAndJSONRoundTrip_F02N1_F02N4(t *testing.T) {
	c4, cSharp4, dFlat4, e4 := pitch(note.StepC, 0, 4), pitch(note.StepC, 1, 4), pitch(note.StepD, -1, 4), pitch(note.StepE, 0, 4)
	s := newSingleNoteBarScore(t, 4, dFlat4, nil)

	// F-02N1: enharmonic MIDI collision on AddChordToneCommand (kills M-03).
	_, _, _, _, _, err := s.Apply(AddChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: cSharp4})
	assertDomainErrCode(t, err, ErrInvalidTarget)

	// F-02N2: empty or duplicate SetChordPitchesCommand.
	_, _, _, _, _, err = s.Apply(SetChordPitchesCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitches: nil})
	assertDomainErrCode(t, err, ErrInvalidScore)
	_, _, _, _, _, err = s.Apply(SetChordPitchesCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitches: []note.Pitch{c4, c4}})
	assertDomainErrCode(t, err, ErrInvalidScore)

	// F-02N3: RemoveChordToneCommand on KindNote rejected (kills M-04).
	_, _, _, _, _, err = s.Apply(RemoveChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: dFlat4})
	assertDomainErrCode(t, err, ErrInvalidTarget)

	// F-02N4: TransposeEventCommand clamping MIDI collision on chord rejected (kills M-05).
	b7, c8 := pitch(note.StepB, 0, 7), pitch(note.StepC, 0, 8)
	sTop := newSingleNoteBarScore(t, 4, b7, nil)
	sTop, _, _, _, _, err = sTop.Apply(AddChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: c8})
	if err != nil {
		t.Fatal(err)
	}
	_, _, _, _, _, err = sTop.Apply(TransposeEventCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", DiatonicSteps: 1})
	assertDomainErrCode(t, err, ErrOutOfRange)

	// JSON UnmarshalCommand + BatchCommand round-trip.
	payloads := []string{
		`{"type":"AddChordTone","measureId":"m_1","voiceId":"v_1","eventId":"e_1","pitch":{"step":"E","alter":0,"octave":4}}`,
		`{"type":"RemoveChordTone","measureId":"m_1","voiceId":"v_1","eventId":"e_1","pitch":{"step":"E","alter":0,"octave":4}}`,
		`{"type":"SetChordPitches","measureId":"m_1","voiceId":"v_1","eventId":"e_1","pitches":[{"step":"C","alter":0,"octave":4},{"step":"G","alter":0,"octave":4}]}`,
		`{"type":"PutChord","measureId":"m_1","voiceId":"v_1","offset":{"num":0,"den":1},"duration":{"num":1,"den":4},"pitches":[{"step":"C","alter":0,"octave":4},{"step":"E","alter":0,"octave":4}],"autoTie":true}`,
	}
	for _, raw := range payloads {
		cmd, err := UnmarshalCommand([]byte(raw))
		if err != nil {
			t.Fatalf("UnmarshalCommand failed for %s: %v", raw, err)
		}
		if err := cmd.Validate(); err != nil {
			t.Fatalf("Validate failed for %s: %v", raw, err)
		}
	}
	batch := BatchCommand{
		Commands: []Command{
			AddChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: e4},
			AddChordToneCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Pitch: pitch(note.StepG, 0, 4)},
		},
	}
	bJSON, err := json.Marshal(batch)
	if err != nil {
		t.Fatalf("Marshal BatchCommand failed: %v", err)
	}
	bCmd, err := UnmarshalCommand(bJSON)
	if err != nil {
		t.Fatalf("Unmarshal BatchCommand failed: %v", err)
	}
	sBatchBase := newSingleNoteBarScore(t, 4, c4, nil)
	sBatch, pBatch, _, _, changed, err := sBatchBase.Apply(bCmd)
	if err != nil || !changed || len(sBatch.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Pitches) != 3 {
		t.Fatalf("BatchCommand chord apply failed: changed=%v err=%v", changed, err)
	}
	if !pBatch.ApplyReverse(sBatch).Parts[0].Staves[0].Measures[0].Voices[0].Events[0].IsNote() {
		t.Fatalf("BatchCommand Undo failed to restore single note")
	}
}

func TestPutEventAutoTieProvisionsVoiceSlot(t *testing.T) {
	c4 := pitch(note.StepC, 0, 4)
	s := newSingleNoteBarScore(t, 4, c4, nil)
	s, _, _, _, _, err := s.Apply(AddVoiceCommand{StaffID: "s_1", MeasureID: "m_1"})
	if err != nil {
		t.Fatal(err)
	}
	s, _, _, v2ID, _, err := s.Apply(AddVoiceCommand{StaffID: "s_1", MeasureID: "m_1"})
	if err != nil {
		t.Fatal(err)
	}
	origJSON, _ := EncodeJSON(s)
	next, patch, _, _, changed, err := s.Apply(PutEventCommand{
		StaffID: "s_1", MeasureID: "m_1", VoiceID: NodeID(v2ID),
		Offset:   measure.Fraction{Num: 3, Den: 4},
		Kind:     note.KindNote,
		Duration: measure.Fraction{Num: 1, Den: 2},
		Pitch:    &c4,
		AutoTie:  true,
	})
	if err != nil || !changed {
		t.Fatalf("PutEvent AutoTie voice 2 failed: changed=%v err=%v", changed, err)
	}
	if len(next.Parts[0].Staves[0].Measures[1].Voices) != 3 {
		t.Fatalf("expected voice slot 2 provisioned on m_2")
	}
	undoneJSON, _ := EncodeJSON(patch.ApplyReverse(next))
	if !bytes.Equal(origJSON, undoneJSON) {
		t.Fatalf("PutEvent AutoTie Undo mismatch")
	}
}
