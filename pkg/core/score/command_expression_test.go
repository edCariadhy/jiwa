package score

import (
	"bytes"
	"encoding/json"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestToggleArticulationCommandAndUndo_F03A(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	s0 := newSingleNoteBarScore(t, 4, pitch(note.StepC, 0, 4), nil)
	origJSON, _ := EncodeJSON(s0)

	// UnmarshalCommand round-trip.
	raw := []byte(`{"type":"ToggleArticulation","measureId":"m_1","voiceId":"v_1","eventId":"e_1","articulation":"tenuto"}`)
	cmd1, err := UnmarshalCommand(raw)
	if err != nil {
		t.Fatalf("UnmarshalCommand ToggleArticulation failed: %v", err)
	}
	s1, p1, _, _, ch1, err := s0.Apply(cmd1)
	if err != nil || !ch1 {
		t.Fatalf("ToggleArticulation(tenuto) failed: ch=%v err=%v", ch1, err)
	}
	assertSliceEqual(t, s1.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Articulations, []note.ArticulationKind{note.ArticTenuto})

	// Add staccato -> canonical ["staccato", "tenuto"].
	s2, p2, _, _, ch2, err := s1.Apply(ToggleArticulationCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Articulation: note.ArticStaccato,
	})
	if err != nil || !ch2 {
		t.Fatalf("ToggleArticulation(staccato) failed: ch=%v err=%v", ch2, err)
	}
	assertSliceEqual(t, s2.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Articulations, []note.ArticulationKind{note.ArticStaccato, note.ArticTenuto})

	// Toggle staccato off -> ["tenuto"].
	s3, p3, _, _, ch3, err := s2.Apply(ToggleArticulationCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Articulation: note.ArticStaccato,
	})
	if err != nil || !ch3 {
		t.Fatalf("ToggleArticulation(staccato off) failed: ch=%v err=%v", ch3, err)
	}
	assertSliceEqual(t, s3.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Articulations, []note.ArticulationKind{note.ArticTenuto})

	// Byte-identical 1-step Undo/Redo across all 3 steps.
	s3JSON, _ := EncodeJSON(s3)
	u2 := p3.ApplyReverse(s3)
	u1 := p2.ApplyReverse(u2)
	u0 := p1.ApplyReverse(u1)
	u0JSON, _ := EncodeJSON(u0)
	if !bytes.Equal(origJSON, u0JSON) {
		t.Fatalf("F-03A Undo mismatch:\nwant=%s\ngot=%s", origJSON, u0JSON)
	}
	r1 := p1.ApplyForward(u0)
	r2 := p2.ApplyForward(r1)
	r3 := p3.ApplyForward(r2)
	r3JSON, _ := EncodeJSON(r3)
	if !bytes.Equal(s3JSON, r3JSON) {
		t.Fatalf("F-03A Redo mismatch:\nwant=%s\ngot=%s", s3JSON, r3JSON)
	}
	_ = q
}

func TestSetFermataCommandTargetsAndNoOp_F03B(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4, e4, g4 := pitch(note.StepC, 0, 4), pitch(note.StepE, 0, 4), pitch(note.StepG, 0, 4)
	ch, _ := note.NewChord("e_2", q, []note.Pitch{c4, e4, g4})
	s0 := newRestFermataScore(t, 4, []note.Event{
		note.NewNote("e_1", q, c4),
		ch,
		note.NewRest("e_3", q),
		note.NewRest("e_4", q),
	})

	// Set normal on note, chord, and rest via UnmarshalCommand and typed structs.
	rawSet := []byte(`{"type":"SetFermata","measureId":"m_1","voiceId":"v_1","eventId":"e_1","fermata":"normal"}`)
	cmdSet, err := UnmarshalCommand(rawSet)
	if err != nil {
		t.Fatalf("UnmarshalCommand SetFermata failed: %v", err)
	}
	s1, p1, _, _, ch1, err := s0.Apply(cmdSet)
	if err != nil || !ch1 {
		t.Fatalf("SetFermata(note, normal) failed: ch=%v err=%v", ch1, err)
	}
	nm := note.FermataNormal
	s2, _, _, _, ch2, err := s1.Apply(SetFermataCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_2", Fermata: &nm})
	if err != nil || !ch2 {
		t.Fatalf("SetFermata(chord, normal) failed: ch=%v err=%v", ch2, err)
	}
	s3, _, _, _, ch3, err := s2.Apply(SetFermataCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_3", Fermata: &nm})
	if err != nil || !ch3 {
		t.Fatalf("SetFermata(rest, normal) failed: ch=%v err=%v", ch3, err)
	}
	evs := s3.Parts[0].Staves[0].Measures[0].Voices[0].Events
	for i := 0; i < 3; i++ {
		if evs[i].Fermata == nil || *evs[i].Fermata != note.FermataNormal {
			t.Fatalf("F-03B event[%d] expected fermata normal, got %+v", i, evs[i].Fermata)
		}
	}

	// Replace normal -> angled, then idempotent angled -> angled.
	ang := note.FermataAngled
	s4, p4, _, _, ch4, err := s3.Apply(SetFermataCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Fermata: &ang})
	if err != nil || !ch4 {
		t.Fatalf("SetFermata(angled) failed: ch=%v err=%v", ch4, err)
	}
	if _, _, _, _, chNoOp, err := s4.Apply(SetFermataCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Fermata: &ang}); err != nil || chNoOp {
		t.Fatalf("F-03B expected idempotent no-op for identical fermata, got changed=%v err=%v", chNoOp, err)
	}

	// Undo angled -> normal.
	s3Undone := p4.ApplyReverse(s4)
	s3JSON, _ := EncodeJSON(s3)
	s3UJSON, _ := EncodeJSON(s3Undone)
	if !bytes.Equal(s3JSON, s3UJSON) {
		t.Fatalf("F-03B Undo angled->normal mismatch")
	}

	// Clear via JSON null.
	rawClear := []byte(`{"type":"SetFermata","measureId":"m_1","voiceId":"v_1","eventId":"e_1","fermata":null}`)
	cmdClear, err := UnmarshalCommand(rawClear)
	if err != nil {
		t.Fatalf("UnmarshalCommand SetFermata null failed: %v", err)
	}
	s5, p5, _, _, ch5, err := s4.Apply(cmdClear)
	if err != nil || !ch5 || s5.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Fermata != nil {
		t.Fatalf("F-03B expected clear fermata via null, got changed=%v err=%v ev=%+v", ch5, err, s5.Parts[0].Staves[0].Measures[0].Voices[0].Events[0])
	}
	if _, _, _, _, chClearNoOp, err := s5.Apply(cmdClear); err != nil || chClearNoOp {
		t.Fatalf("F-03B expected nil->nil no-op, got changed=%v err=%v", chClearNoOp, err)
	}
	s4Undone := p5.ApplyReverse(s5)
	s4JSON, _ := EncodeJSON(s4)
	s4UJSON, _ := EncodeJSON(s4Undone)
	if !bytes.Equal(s4JSON, s4UJSON) {
		t.Fatalf("F-03B Undo clear->angled mismatch")
	}
	// Undo first step.
	s0JSON, _ := EncodeJSON(s0)
	s0UJSON, _ := EncodeJSON(p1.ApplyReverse(s1))
	if !bytes.Equal(s0JSON, s0UJSON) {
		t.Fatalf("F-03B Undo normal->nil mismatch")
	}
}

func TestToggleOrnamentCommandAndUndo_F03C(t *testing.T) {
	s0 := newSingleNoteBarScore(t, 4, pitch(note.StepC, 0, 4), nil)
	origJSON, _ := EncodeJSON(s0)

	raw := []byte(`{"type":"ToggleOrnament","measureId":"m_1","voiceId":"v_1","eventId":"e_1","ornament":"mordent"}`)
	cmd1, err := UnmarshalCommand(raw)
	if err != nil {
		t.Fatalf("UnmarshalCommand ToggleOrnament failed: %v", err)
	}
	s1, p1, _, _, ch1, err := s0.Apply(cmd1)
	if err != nil || !ch1 {
		t.Fatalf("ToggleOrnament(mordent) failed: ch=%v err=%v", ch1, err)
	}
	assertSliceEqual(t, s1.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Ornaments, []note.OrnamentKind{note.OrnamentMordent})

	s2, p2, _, _, ch2, err := s1.Apply(ToggleOrnamentCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Ornament: note.OrnamentTrill,
	})
	if err != nil || !ch2 {
		t.Fatalf("ToggleOrnament(trill) failed: ch=%v err=%v", ch2, err)
	}
	assertSliceEqual(t, s2.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Ornaments, []note.OrnamentKind{note.OrnamentTrill, note.OrnamentMordent})

	s3, p3, _, _, ch3, err := s2.Apply(ToggleOrnamentCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Ornament: note.OrnamentMordent,
	})
	if err != nil || !ch3 {
		t.Fatalf("ToggleOrnament(mordent off) failed: ch=%v err=%v", ch3, err)
	}
	assertSliceEqual(t, s3.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Ornaments, []note.OrnamentKind{note.OrnamentTrill})

	u0 := p1.ApplyReverse(p2.ApplyReverse(p3.ApplyReverse(s3)))
	u0JSON, _ := EncodeJSON(u0)
	if !bytes.Equal(origJSON, u0JSON) {
		t.Fatalf("F-03C Undo mismatch")
	}
	r3 := p3.ApplyForward(p2.ApplyForward(p1.ApplyForward(u0)))
	s3JSON, _ := EncodeJSON(s3)
	r3JSON, _ := EncodeJSON(r3)
	if !bytes.Equal(s3JSON, r3JSON) {
		t.Fatalf("F-03C Redo mismatch")
	}
}

func TestBatchExpressionCommandDiffAndUndo_F03D_M07(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4 := pitch(note.StepC, 0, 4)
	s0 := newRestFermataScore(t, 4, []note.Event{
		note.NewNote("e_1", q, c4),
		note.NewNote("e_2", q, pitch(note.StepD, 0, 4)),
		note.NewRest("e_3", measure.Fraction{Num: 1, Den: 2}),
	})
	origJSON, _ := EncodeJSON(s0)
	nm := note.FermataNormal

	batch := BatchCommand{
		Label: "Add expressions",
		Commands: []Command{
			ToggleArticulationCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Articulation: note.ArticStaccato},
			SetFermataCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_2", Fermata: &nm},
		},
	}
	// Ensure BatchCommand JSON round-trips expression commands.
	raw, err := json.Marshal(batch)
	if err != nil {
		t.Fatalf("Marshal BatchCommand failed: %v", err)
	}
	decoded, err := UnmarshalCommand(raw)
	if err != nil {
		t.Fatalf("UnmarshalCommand BatchCommand failed: %v", err)
	}

	s1, patch, _, _, changed, err := s0.Apply(decoded)
	if err != nil || !changed {
		t.Fatalf("BatchCommand Apply failed: changed=%v err=%v", changed, err)
	}
	if len(patch.Touched) == 0 {
		t.Fatalf("F-03D/M-07 expected non-empty Patch.Touched for expression-only BatchCommand")
	}
	undone := patch.ApplyReverse(s1)
	undoneJSON, _ := EncodeJSON(undone)
	if !bytes.Equal(origJSON, undoneJSON) {
		t.Fatalf("F-03D Undo mismatch:\nwant=%s\ngot=%s", origJSON, undoneJSON)
	}
}

func TestExpressionCommandNegatives_F03N1_F03N2_F03N3_M06(t *testing.T) {
	s0 := newSingleNoteBarScore(t, 4, pitch(note.StepC, 0, 4), nil)
	origJSON, _ := EncodeJSON(s0)

	// F-03N1 / M-06: ToggleArticulation on rest -> ErrInvalidTarget.
	_, _, _, _, _, err := s0.Apply(ToggleArticulationCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_2", Articulation: note.ArticStaccato,
	})
	assertDomainErrCode(t, err, ErrInvalidTarget)

	// F-03N2 / M-06: ToggleOrnament on rest -> ErrInvalidTarget.
	_, _, _, _, _, err = s0.Apply(ToggleOrnamentCommand{
		MeasureID: "m_1", VoiceID: "v_1", EventID: "e_2", Ornament: note.OrnamentTrill,
	})
	assertDomainErrCode(t, err, ErrInvalidTarget)

	// F-03N3: invalid enum strings and nonexistent event ID.
	badF := note.FermataKind("inverted")
	for _, cmd := range []Command{
		ToggleArticulationCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Articulation: "staccatissimo"},
		SetFermataCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Fermata: &badF},
		ToggleOrnamentCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_1", Ornament: "schleifer"},
		ToggleArticulationCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_999", Articulation: note.ArticStaccato},
		SetFermataCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_999", Fermata: nil},
		ToggleOrnamentCommand{MeasureID: "m_1", VoiceID: "v_1", EventID: "e_999", Ornament: note.OrnamentTrill},
	} {
		if _, _, _, _, _, err := s0.Apply(cmd); err == nil {
			t.Fatalf("F-03N3 expected error for command %+v", cmd)
		}
	}

	afterJSON, _ := EncodeJSON(s0)
	if !bytes.Equal(origJSON, afterJSON) {
		t.Fatalf("failed commands mutated original score")
	}
}

func assertSliceEqual[T comparable](t *testing.T, got, want []T) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("slice length mismatch: got %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("slice[%d] mismatch: got %v, want %v", i, got[i], want[i])
		}
	}
}
