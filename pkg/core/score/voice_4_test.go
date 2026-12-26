package score

import (
	"bytes"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestFourVoiceAddAndCap_F03A_F03N1_F03N2_F03N3(t *testing.T) {
	if MaxVoicesPerStaff != 4 {
		t.Fatalf("expected MaxVoicesPerStaff == 4, got %d", MaxVoicesPerStaff)
	}
	c4 := pitch(note.StepC, 0, 4)
	s := newSingleNoteBarScore(t, 4, c4, nil)

	var voiceIDs []string
	voiceIDs = append(voiceIDs, "v_1")
	for i := 1; i < 4; i++ {
		var vID string
		var changed bool
		var err error
		s, _, _, vID, changed, err = s.Apply(AddVoiceCommand{StaffID: "s_1", MeasureID: "m_1"})
		if err != nil || !changed {
			t.Fatalf("AddVoice %d failed: changed=%v err=%v", i+1, changed, err)
		}
		voiceIDs = append(voiceIDs, vID)
	}
	if len(s.Parts[0].Staves[0].Measures[0].Voices) != 4 {
		t.Fatalf("expected 4 voices, got %d", len(s.Parts[0].Staves[0].Measures[0].Voices))
	}

	// F-03N1: 5th voice rejected (kills M-06).
	_, _, _, _, _, err := s.Apply(AddVoiceCommand{StaffID: "s_1", MeasureID: "m_1"})
	assertDomainErrCode(t, err, ErrInvalidTarget)

	// F-03N2: primary voice 0 protected.
	_, _, _, _, _, err = s.Apply(RemoveVoiceCommand{StaffID: "s_1", MeasureID: "m_1", VoiceID: NodeID(voiceIDs[0])})
	assertDomainErrCode(t, err, ErrInvalidTarget)

	// F-03N3: unknown voice ID rejected.
	_, _, _, _, _, err = s.Apply(RemoveVoiceCommand{StaffID: "s_1", MeasureID: "m_1", VoiceID: "v_999"})
	assertDomainErrCode(t, err, ErrInvalidTarget)

	// F-03C: remove outer voice 3; Undo restores it byte-identically.
	origJSON, _ := EncodeJSON(s)
	next, patch, _, _, changed, err := s.Apply(RemoveVoiceCommand{StaffID: "s_1", MeasureID: "m_1", VoiceID: NodeID(voiceIDs[3])})
	if err != nil || !changed || len(next.Parts[0].Staves[0].Measures[0].Voices) != 3 {
		t.Fatalf("F-03C remove outer voice 3 failed: changed=%v err=%v", changed, err)
	}
	undoneJSON, _ := EncodeJSON(patch.ApplyReverse(next))
	if !bytes.Equal(origJSON, undoneJSON) {
		t.Fatalf("F-03C Undo mismatch")
	}
}

func TestRemoveMiddleVoiceSpanSlotRemapping_F03B(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4, d4 := pitch(note.StepC, 0, 4), pitch(note.StepD, 0, 4)

	s := &Score{
		SchemaVersion: "2.0",
		NextID:        100,
		MeasureMap: []MeasureMeta{
			{
				MeasureID: "m_1", Index: 0,
				TimeSignature: &measure.TimeSignature{Beats: 2, BeatType: 4},
				KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
				Tempo:         &Tempo{BeatUnit: q, BPM: 120},
			},
			{MeasureID: "m_2", Index: 1},
		},
		Parts: []Part{{
			PartID: "p_1", Name: "P", ShortName: "P", Role: RoleMelody,
			Staves: []Staff{{
				StaffID: "s_1", Clef: "treble",
				Measures: []Measure{
					{
						MeasureID: "m_1",
						Voices: []note.Voice{
							{VoiceID: "v_1", Events: []note.Event{note.NewNote("e_1", q, c4), note.NewNote("e_2", q, d4)}},
							{VoiceID: "v_2", Events: []note.Event{note.NewNote("e_3", q, c4), note.NewNote("e_4", q, d4)}},
							{VoiceID: "v_3", Events: []note.Event{note.NewNote("e_5", q, c4), note.NewNote("e_6", q, c4)}},
							{VoiceID: "v_4", Events: []note.Event{note.NewNote("e_7", q, c4), note.NewNote("e_8", q, d4)}},
						},
					},
					{
						MeasureID: "m_2",
						Voices: []note.Voice{
							{VoiceID: "v_5", Events: []note.Event{note.NewRest("e_9", q), note.NewRest("e_10", q)}},
							{VoiceID: "v_6", Events: []note.Event{note.NewRest("e_11", q), note.NewRest("e_12", q)}},
							{VoiceID: "v_7", Events: []note.Event{note.NewNote("e_13", q, c4), note.NewRest("e_14", q)}},
							{VoiceID: "v_8", Events: []note.Event{note.NewRest("e_15", q), note.NewRest("e_16", q)}},
						},
					},
				},
			}},
		}},
		Spans: []Span{
			{SpanID: "sl_1", Kind: SpanSlur, StaffID: "s_1", VoiceSlot: 1, StartEventID: "e_3", EndEventID: "e_4"}, // deleted voice
			{SpanID: "t_2", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 2, StartEventID: "e_5", EndEventID: "e_6"},   // shifted 2->1
			{SpanID: "sl_3", Kind: SpanSlur, StaffID: "s_1", VoiceSlot: 3, StartEventID: "e_7", EndEventID: "e_8"}, // shifted 3->2
			{SpanID: "t_4", Kind: SpanTie, StaffID: "s_1", VoiceSlot: 2, StartEventID: "e_6", EndEventID: "e_13"},  // broken cross-bar
		},
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("fixture score invalid: %v", err)
	}
	origJSON, _ := EncodeJSON(s)

	next, patch, _, _, changed, err := s.Apply(RemoveVoiceCommand{StaffID: "s_1", MeasureID: "m_1", VoiceID: "v_2"})
	if err != nil || !changed {
		t.Fatalf("RemoveVoice v_2 failed: changed=%v err=%v", changed, err)
	}
	if len(next.Parts[0].Staves[0].Measures[0].Voices) != 3 {
		t.Fatalf("expected 3 voices on m_1 after removal")
	}
	if !patch.SpansChanged {
		t.Fatalf("expected Patch.SpansChanged == true")
	}
	if len(next.Spans) != 2 {
		t.Fatalf("expected 2 surviving spans (t_2 slot 1, sl_3 slot 2), got %+v", next.Spans)
	}
	if next.Spans[0].SpanID != "t_2" || next.Spans[0].VoiceSlot != 1 {
		t.Fatalf("expected t_2 decremented to VoiceSlot 1, got %+v", next.Spans[0])
	}
	if next.Spans[1].SpanID != "sl_3" || next.Spans[1].VoiceSlot != 2 {
		t.Fatalf("expected sl_3 decremented to VoiceSlot 2, got %+v", next.Spans[1])
	}
	undoneJSON, _ := EncodeJSON(patch.ApplyReverse(next))
	if !bytes.Equal(origJSON, undoneJSON) {
		t.Fatalf("F-03B Undo mismatch:\norig: %s\nundo: %s", origJSON, undoneJSON)
	}
}
