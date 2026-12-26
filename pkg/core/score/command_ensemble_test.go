package score_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestEnsemblePresetsStringQuartetAndClarinetPiano(t *testing.T) {
	sq, err := score.NewPreset(score.PresetStringQuartet, score.Config{Measures: 2, Title: "Quartet"})
	if err != nil {
		t.Fatalf("NewPreset(PresetStringQuartet) failed: %v", err)
	}
	if err := sq.Validate(); err != nil {
		t.Fatalf("String Quartet invalid: %v", err)
	}
	if len(sq.Parts) != 4 {
		t.Fatalf("expected 4 parts in String Quartet, got %d", len(sq.Parts))
	}
	wantSQ := []struct {
		name  string
		short string
		role  score.PartRole
		clef  string
	}{
		{"Violin I", "Vln I", score.RoleViolin, string(score.ClefTreble)},
		{"Violin II", "Vln II", score.RoleViolin, string(score.ClefTreble)},
		{"Viola", "Vla", score.RoleViola, string(score.ClefAlto)},
		{"Cello", "Vc", score.RoleCello, string(score.ClefBass)},
	}
	for i, w := range wantSQ {
		p := sq.Parts[i]
		if p.Name != w.name || p.ShortName != w.short || p.Role != w.role || len(p.Staves) != 1 || p.Staves[0].Clef != w.clef || p.Transpose != nil {
			t.Fatalf("quartet part %d mismatch: got %+v, want %+v", i, p, w)
		}
	}

	cp, err := score.NewPreset(score.PresetClarinetPiano, score.Config{Measures: 2, Title: "Duo"})
	if err != nil {
		t.Fatalf("NewPreset(PresetClarinetPiano) failed: %v", err)
	}
	if err := cp.Validate(); err != nil {
		t.Fatalf("Clarinet+Piano invalid: %v", err)
	}
	if len(cp.Parts) != 2 || len(cp.Parts[0].Staves) != 1 || len(cp.Parts[1].Staves) != 2 {
		t.Fatalf("expected 2 parts (1+2 staves), got parts=%d", len(cp.Parts))
	}
	wantBb := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
	if cp.Parts[0].Role != score.RoleClarinet || cp.Parts[0].ShortName != "Cl" || !cp.Parts[0].Transpose.Equal(wantBb) {
		t.Fatalf("clarinet part mismatch: %+v", cp.Parts[0])
	}
	if cp.Parts[1].Role != score.RolePiano || cp.Parts[1].ShortName != "Pno" || cp.Parts[1].Transpose != nil {
		t.Fatalf("piano part mismatch: %+v", cp.Parts[1])
	}

	// InitEnsemblePresetCommand supports both new presets.
	base := score.New(score.Config{Measures: 1})
	next, patch, _, _, changed, err := base.Apply(score.InitEnsemblePresetCommand{Preset: score.PresetClarinetPiano, Measures: 1})
	if err != nil || !changed || !patch.StructureChanged || len(next.Parts) != 2 {
		t.Fatalf("InitEnsemblePreset(clarinet-piano) failed: changed=%v struct=%v err=%v", changed, patch.StructureChanged, err)
	}
}

func TestSetPartInstrumentCommandAndUndoRedo(t *testing.T) {
	base := score.New(score.Config{Measures: 2})
	baseJSON, _ := score.EncodeJSON(base)
	pID := base.Parts[0].PartID

	// 1-staff melody -> piano synthesizes rest-filled bass 2nd staff.
	pName, pShort := "Piano", "Pno"
	withPiano, patch, _, _, changed, err := base.Apply(score.SetPartInstrumentCommand{
		PartID: pID, Role: score.RolePiano, Name: &pName, ShortName: &pShort,
	})
	if err != nil || !changed || !patch.StructureChanged {
		t.Fatalf("melody->piano failed: changed=%v struct=%v err=%v", changed, patch.StructureChanged, err)
	}
	if len(withPiano.Parts[0].Staves) != 2 || withPiano.Parts[0].Staves[1].Clef != string(score.ClefBass) {
		t.Fatalf("expected 2nd bass staff synthesized, got %+v", withPiano.Parts[0].Staves)
	}

	// 1-step Undo/Redo is byte-identical.
	undone := patch.ApplyReverse(withPiano)
	undoneJSON, _ := score.EncodeJSON(undone)
	if string(undoneJSON) != string(baseJSON) {
		t.Fatalf("undo mismatch:\ngot:  %s\nwant: %s", undoneJSON, baseJSON)
	}
	redone := patch.ApplyForward(undone)
	withPianoJSON, _ := score.EncodeJSON(withPiano)
	redoneJSON, _ := score.EncodeJSON(redone)
	if string(redoneJSON) != string(withPianoJSON) {
		t.Fatalf("redo mismatch")
	}

	// 2-staff piano -> organ retains both staves non-destructively.
	oName := "Organ"
	withOrgan, orgPatch, _, _, changed, err := withPiano.Apply(score.SetPartInstrumentCommand{
		PartID: pID, Role: score.RoleOrgan, Name: &oName,
	})
	if err != nil || !changed || !orgPatch.StructureChanged {
		t.Fatalf("piano->organ failed: changed=%v err=%v", changed, err)
	}
	if len(withOrgan.Parts[0].Staves) != 2 || withOrgan.Parts[0].ShortName != "Pno" || withOrgan.Parts[0].Name != "Organ" {
		t.Fatalf("piano->organ mismatch: %+v", withOrgan.Parts[0])
	}

	// Idempotent no-op.
	_, _, _, _, changed, err = withOrgan.Apply(score.SetPartInstrumentCommand{
		PartID: pID, Role: score.RoleOrgan,
	})
	if err != nil || changed {
		t.Fatalf("expected idempotent no-op, got changed=%v err=%v", changed, err)
	}

	// Invalid partId / invalid role rejected with zero mutation.
	if _, _, _, _, _, err := base.Apply(score.SetPartInstrumentCommand{PartID: "p_999", Role: score.RoleViolin}); err == nil {
		t.Fatalf("expected error for missing partId")
	}
	if _, _, _, _, _, err := base.Apply(score.SetPartInstrumentCommand{PartID: pID, Role: "kazoophone"}); err == nil {
		t.Fatalf("expected error for invalid role")
	}
}

func TestSetPartTranspositionCommandAndUndoRedo(t *testing.T) {
	base := score.New(score.Config{Measures: 1})
	pID := base.Parts[0].PartID
	m0 := base.MeasureMap[0].MeasureID
	v0 := score.NodeID(base.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	base, _, _, _, _, err := base.Apply(score.PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1),
		Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &c5,
	})
	if err != nil {
		t.Fatalf("PutEvent C5 failed: %v", err)
	}
	baseJSON, _ := score.EncodeJSON(base)

	bb := &score.PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
	trScore, patch, _, _, changed, err := base.Apply(score.SetPartTranspositionCommand{
		PartID: pID, Transpose: bb,
	})
	if err != nil || !changed || !patch.StructureChanged {
		t.Fatalf("SetPartTransposition failed: changed=%v struct=%v err=%v", changed, patch.StructureChanged, err)
	}
	// Written C5 must remain unchanged.
	gotPitch := *trScore.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Pitch
	if gotPitch != c5 {
		t.Fatalf("SetPartTransposition altered written pitch: got %+v, want %+v", gotPitch, c5)
	}

	// Byte-identical 1-step Undo/Redo.
	undone := patch.ApplyReverse(trScore)
	undoneJSON, _ := score.EncodeJSON(undone)
	if string(undoneJSON) != string(baseJSON) {
		t.Fatalf("undo mismatch")
	}
	redone := patch.ApplyForward(undone)
	trJSON, _ := score.EncodeJSON(trScore)
	redoneJSON, _ := score.EncodeJSON(redone)
	if string(redoneJSON) != string(trJSON) {
		t.Fatalf("redo mismatch")
	}

	// Zero struct normalizes to nil (Concert C).
	cleared, clearPatch, _, _, changed, err := trScore.Apply(score.SetPartTranspositionCommand{
		PartID: pID, Transpose: &score.PartTransposition{},
	})
	if err != nil || !changed || !clearPatch.StructureChanged || cleared.Parts[0].Transpose != nil {
		t.Fatalf("expected zero struct to normalize to nil, got tr=%+v changed=%v err=%v", cleared.Parts[0].Transpose, changed, err)
	}

	// BatchCommand detects Transpose diff and emits StructureChanged==true.
	batched, bPatch, _, _, changed, err := base.Apply(score.BatchCommand{
		Commands: []score.Command{
			score.SetPartTranspositionCommand{PartID: pID, Transpose: bb},
		},
	})
	if err != nil || !changed || !bPatch.StructureChanged || !batched.Parts[0].Transpose.Equal(bb) {
		t.Fatalf("BatchCommand SetPartTransposition failed: struct=%v changed=%v err=%v", bPatch.StructureChanged, changed, err)
	}

	// Reject out-of-range transposition.
	_, _, _, _, _, err = base.Apply(score.SetPartTranspositionCommand{
		PartID: pID, Transpose: &score.PartTransposition{OctaveChange: 5},
	})
	var domErr *score.DomainError
	if !errors.As(err, &domErr) || domErr.Code != score.ErrOutOfRange {
		t.Fatalf("expected ErrOutOfRange, got %v", err)
	}
}

func TestAddPartTransposeAndUnmarshalEnsembleCommands(t *testing.T) {
	rawSetInst := `{"type":"SetPartInstrument","partId":"p_1","role":"clarinet","name":"Bb Clarinet","shortName":"Cl"}`
	cmdInst, err := score.UnmarshalCommand([]byte(rawSetInst))
	if err != nil {
		t.Fatalf("UnmarshalCommand(SetPartInstrument) failed: %v", err)
	}
	if cmdInst.CommandType() != score.CmdSetPartInstrument {
		t.Fatalf("unexpected CommandType: %s", cmdInst.CommandType())
	}

	rawSetTr := `{"type":"SetPartTransposition","partId":"p_1","transpose":{"diatonic":-1,"chromatic":-2}}`
	cmdTr, err := score.UnmarshalCommand([]byte(rawSetTr))
	if err != nil {
		t.Fatalf("UnmarshalCommand(SetPartTransposition) failed: %v", err)
	}
	if cmdTr.CommandType() != score.CmdSetPartTransposition {
		t.Fatalf("unexpected CommandType: %s", cmdTr.CommandType())
	}

	rawAdd := `{"type":"AddPart","role":"horn","name":"Horn in F","shortName":"Hn","clefs":["treble"],"transpose":{"diatonic":-4,"chromatic":-7}}`
	cmdAdd, err := score.UnmarshalCommand([]byte(rawAdd))
	if err != nil {
		t.Fatalf("UnmarshalCommand(AddPart) failed: %v", err)
	}
	s := score.New(score.Config{Measures: 1})
	next, patch, _, _, changed, err := s.Apply(cmdAdd)
	if err != nil || !changed || !patch.StructureChanged {
		t.Fatalf("AddPart with transpose failed: changed=%v err=%v", changed, err)
	}
	wantF := &score.PartTransposition{Diatonic: -4, Chromatic: -7, OctaveChange: 0}
	if len(next.Parts) != 2 || next.Parts[1].Role != score.RoleHorn || !next.Parts[1].Transpose.Equal(wantF) {
		t.Fatalf("added horn mismatch: %+v", next.Parts[1])
	}

	// Ensure BatchCommand JSON round-trip preserves new command types.
	bRaw, err := json.Marshal(score.BatchCommand{Commands: []score.Command{cmdInst, cmdTr}})
	if err != nil {
		t.Fatalf("marshal batch failed: %v", err)
	}
	if _, err := score.UnmarshalCommand(bRaw); err != nil {
		t.Fatalf("unmarshal batch failed: %v", err)
	}
}
