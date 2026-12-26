package score

import (
	"encoding/json"
	"strings"
	"testing"
)

func mustSATBScore(t *testing.T) *Score {
	t.Helper()
	s, err := NewPreset(PresetSATBChoir, Config{Measures: 2})
	if err != nil {
		t.Fatalf("NewPreset: %v", err)
	}
	return s
}

func TestSetPartTimbreAndUndoRedo(t *testing.T) {
	t.Run("FIX-AC5-01 decode, apply, undo, redo with all 7 shaping fields", func(t *testing.T) {
		s := mustSATBScore(t)
		rawBefore, _ := EncodeJSON(s)
		pID := string(s.Parts[0].PartID)
		cmdJSON := `{
			"type": "SetPartTimbre",
			"partId": "` + pID + `",
			"timbre": {
				"presetId": "choir-ooh",
				"shape": {
					"brightnessPct": 72,
					"attackMs": 35,
					"releaseMs": 220,
					"vibratoDepthCents": 18,
					"vibratoRateTenthsHz": 55,
					"warmthPct": 60,
					"vowelMorphPct": 80
				}
			}
		}`
		cmd, err := UnmarshalCommand([]byte(cmdJSON))
		if err != nil {
			t.Fatalf("UnmarshalCommand: %v", err)
		}
		next, patch, affected, createdID, changed, err := s.Apply(cmd)
		if err != nil {
			t.Fatalf("Apply: %v", err)
		}
		if !changed || createdID != "" || !patch.StructureChanged || len(affected) != 0 {
			t.Fatalf("unexpected apply metadata: changed=%v createdID=%q struct=%v affected=%v", changed, createdID, patch.StructureChanged, affected)
		}
		if next.Parts[0].Timbre == nil || next.Parts[0].Timbre.PresetID != "choir-ooh" {
			t.Fatalf("unexpected stored timbre: %+v", next.Parts[0].Timbre)
		}
		rawAfter, _ := EncodeJSON(next)

		reverted := patch.ApplyReverse(next)
		rawUndo, _ := EncodeJSON(reverted)
		if string(rawUndo) != string(rawBefore) {
			t.Fatalf("undo mismatch:\n got: %s\nwant: %s", rawUndo, rawBefore)
		}
		redone := patch.ApplyForward(reverted)
		rawRedo, _ := EncodeJSON(redone)
		if string(rawRedo) != string(rawAfter) {
			t.Fatalf("redo mismatch:\n got: %s\nwant: %s", rawRedo, rawAfter)
		}
	})

	t.Run("FIX-AC5-02 null reset and no-op invariant", func(t *testing.T) {
		s := mustSATBScore(t)
		pID := s.Parts[0].PartID
		// Null on already-nil timbre is a no-op.
		clearCmd, err := UnmarshalCommand([]byte(`{"type":"SetPartTimbre","partId":"` + string(pID) + `","timbre":null}`))
		if err != nil {
			t.Fatalf("UnmarshalCommand: %v", err)
		}
		_, _, _, _, changed, err := s.Apply(clearCmd)
		if err != nil || changed {
			t.Fatalf("expected no-op clearing nil timbre, got changed=%v err=%v", changed, err)
		}
		// Apply preset, re-apply equal with empty shape (no-op), then clear via null.
		s1, _, _, _, changed, err := s.Apply(SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "choir-ooh"}})
		if err != nil || !changed {
			t.Fatalf("set timbre failed: %v", err)
		}
		_, _, _, _, changed, err = s1.Apply(SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "choir-ooh", Shape: &TimbreShape{}}})
		if err != nil || changed {
			t.Fatalf("expected no-op on empty shape equal to nil, got changed=%v err=%v", changed, err)
		}
		s2, patch, _, _, changed, err := s1.Apply(clearCmd)
		if err != nil || !changed || s2.Parts[0].Timbre != nil {
			t.Fatalf("expected null reset, got changed=%v timbre=%+v err=%v", changed, s2.Parts[0].Timbre, err)
		}
		reverted := patch.ApplyReverse(s2)
		if reverted.Parts[0].Timbre == nil || reverted.Parts[0].Timbre.PresetID != "choir-ooh" {
			t.Fatalf("undo after null reset failed: %+v", reverted.Parts[0].Timbre)
		}
	})

	t.Run("FIX-AC5-03 error codes for bad target, dangling ref, unknown preset, out of range", func(t *testing.T) {
		s := mustSATBScore(t)
		pID := s.Parts[0].PartID
		cases := []struct {
			name string
			cmd  Command
			want DomainErrorCode
		}{
			{"unknown partId", SetPartTimbreCommand{PartID: "p_999", Timbre: &PartTimbre{PresetID: "choir-aah"}}, ErrInvalidTarget},
			{"dangling custom ref", SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "custom:does-not-exist"}}, ErrInvalidTarget},
			{"unknown built-in", SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "laser-harp"}}, ErrInvalidScore},
			{"attackMs 0", SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "choir-aah", Shape: &TimbreShape{AttackMs: intPtr(0)}}}, ErrOutOfRange},
			{"releaseMs 5000", SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "choir-aah", Shape: &TimbreShape{ReleaseMs: intPtr(5000)}}}, ErrOutOfRange},
			{"brightnessPct 150", SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "choir-aah", Shape: &TimbreShape{BrightnessPct: intPtr(150)}}}, ErrOutOfRange},
		}
		for _, tc := range cases {
			if _, _, _, _, _, err := s.Apply(tc.cmd); domCode(err) != tc.want {
				t.Errorf("%s: expected %s, got %v", tc.name, tc.want, err)
			}
		}
	})

	t.Run("FIX-AC5-04 empty shape normalized on persist", func(t *testing.T) {
		s := mustSATBScore(t)
		pID := string(s.Parts[0].PartID)
		cmd, err := UnmarshalCommand([]byte(`{"type":"SetPartTimbre","partId":"` + pID + `","timbre":{"presetId":"choir-aah","shape":{}}}`))
		if err != nil {
			t.Fatalf("UnmarshalCommand: %v", err)
		}
		next, _, _, _, _, err := s.Apply(cmd)
		if err != nil {
			t.Fatalf("Apply: %v", err)
		}
		if next.Parts[0].Timbre.Shape != nil {
			t.Fatalf("expected empty shape normalized to nil, got %+v", next.Parts[0].Timbre.Shape)
		}
		raw, _ := EncodeJSON(next)
		if strings.Contains(string(raw), `"shape"`) {
			t.Fatalf("expected shape omitted from JSON: %s", raw)
		}
	})
}

func TestSaveAndDeleteCustomTimbreAndCrossCommands(t *testing.T) {
	t.Run("FIX-AC6-01 SaveCustomTimbre append, trim, normalize, empty createdID", func(t *testing.T) {
		s := mustSATBScore(t)
		cmd, err := UnmarshalCommand([]byte(`{
			"type": "SaveCustomTimbre",
			"preset": {
				"id": "velvet-choir",
				"name": "  Velvet Choir  ",
				"basePresetId": "choir-aah",
				"shape": {}
			}
		}`))
		if err != nil {
			t.Fatalf("UnmarshalCommand: %v", err)
		}
		next, _, _, createdID, changed, err := s.Apply(cmd)
		if err != nil {
			t.Fatalf("Apply: %v", err)
		}
		if !changed || createdID != "" {
			t.Fatalf("expected changed=true and empty createdID, got changed=%v createdID=%q", changed, createdID)
		}
		if len(next.CustomTimbres) != 1 || next.CustomTimbres[0].Name != "Velvet Choir" || next.CustomTimbres[0].Shape != nil {
			t.Fatalf("unexpected custom preset: %+v", next.CustomTimbres)
		}
	})

	t.Run("FIX-AC6-02 SaveCustomTimbre in-place update preserves slice order", func(t *testing.T) {
		s := mustSATBScore(t)
		s.CustomTimbres = []CustomTimbrePreset{
			{ID: "alpha", Name: "Alpha", BasePresetID: "choir-aah"},
			{ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah"},
			{ID: "omega", Name: "Omega", BasePresetID: "choir-hum"},
		}
		upd := SaveCustomTimbreCommand{Preset: CustomTimbrePreset{ID: "velvet-choir", Name: "Velvet Choir II", BasePresetID: "choir-ooh"}}
		next, _, _, _, changed, err := s.Apply(upd)
		if err != nil || !changed {
			t.Fatalf("update failed: changed=%v err=%v", changed, err)
		}
		if next.CustomTimbres[0].ID != "alpha" || next.CustomTimbres[1].ID != "velvet-choir" || next.CustomTimbres[2].ID != "omega" {
			t.Fatalf("slice order changed: %+v", next.CustomTimbres)
		}
		if next.CustomTimbres[1].Name != "Velvet Choir II" || next.CustomTimbres[1].BasePresetID != "choir-ooh" {
			t.Fatalf("preset not updated in place: %+v", next.CustomTimbres[1])
		}
		if _, _, _, _, changed, err := next.Apply(upd); err != nil || changed {
			t.Fatalf("expected no-op on identical preset, got changed=%v err=%v", changed, err)
		}
	})

	t.Run("FIX-AC6-03 DeleteCustomTimbre atomic detachment and byte-identical undo/redo", func(t *testing.T) {
		s := mustSATBScore(t)
		s.CustomTimbres = []CustomTimbrePreset{{
			ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah",
			Shape: &TimbreShape{BrightnessPct: intPtr(40), WarmthPct: intPtr(85), VowelMorphPct: intPtr(30)},
		}}
		s.Parts[0].Timbre = &PartTimbre{
			PresetID: "custom:velvet-choir",
			Shape:    &TimbreShape{WarmthPct: intPtr(90), VibratoDepthCents: intPtr(0)},
		}
		s.Parts[1].Timbre = &PartTimbre{PresetID: "custom:velvet-choir"}
		s.Parts[2].Timbre = &PartTimbre{PresetID: "choir-ooh"}

		res0Before, _ := ResolvePartTimbre(s.Parts[0], s.CustomTimbres)
		res1Before, _ := ResolvePartTimbre(s.Parts[1], s.CustomTimbres)
		rawBefore, _ := EncodeJSON(s)

		next, patch, affected, _, changed, err := s.Apply(DeleteCustomTimbreCommand{ID: "velvet-choir"})
		if err != nil || !changed || len(affected) != 0 {
			t.Fatalf("delete failed: changed=%v affected=%v err=%v", changed, affected, err)
		}
		if next.CustomTimbres != nil {
			t.Fatalf("expected empty CustomTimbres normalized to nil, got %+v", next.CustomTimbres)
		}
		res0After, err := ResolvePartTimbre(next.Parts[0], next.CustomTimbres)
		if err != nil {
			t.Fatalf("ResolvePartTimbre p0 after delete: %v", err)
		}
		res1After, err := ResolvePartTimbre(next.Parts[1], next.CustomTimbres)
		if err != nil {
			t.Fatalf("ResolvePartTimbre p1 after delete: %v", err)
		}
		res0After.PresetID, res1After.PresetID = res0Before.PresetID, res1Before.PresetID
		if res0After != res0Before || res1After != res1Before {
			t.Fatalf("resolved acoustics drifted after delete")
		}
		if next.Parts[2].Timbre == nil || next.Parts[2].Timbre.PresetID != "choir-ooh" {
			t.Fatalf("unrelated part mutated: %+v", next.Parts[2].Timbre)
		}
		rawAfter, _ := EncodeJSON(next)
		if strings.Contains(string(rawAfter), `"customTimbres"`) {
			t.Fatalf("expected customTimbres omitted after delete: %s", rawAfter)
		}

		reverted := patch.ApplyReverse(next)
		rawUndo, _ := EncodeJSON(reverted)
		if string(rawUndo) != string(rawBefore) {
			t.Fatalf("undo mismatch after delete:\n got: %s\nwant: %s", rawUndo, rawBefore)
		}
		redone := patch.ApplyForward(reverted)
		rawRedo, _ := EncodeJSON(redone)
		if string(rawRedo) != string(rawAfter) {
			t.Fatalf("redo mismatch after delete:\n got: %s\nwant: %s", rawRedo, rawAfter)
		}
	})

	t.Run("FIX-AC6-04 DeleteCustomTimbre missing ID", func(t *testing.T) {
		s := mustSATBScore(t)
		if _, _, _, _, _, err := s.Apply(DeleteCustomTimbreCommand{ID: "does-not-exist"}); domCode(err) != ErrInvalidTarget {
			t.Fatalf("expected ErrInvalidTarget, got %v", err)
		}
	})

	t.Run("FIX-AC6-05 AddPartCommand optional Timbre", func(t *testing.T) {
		s := mustSATBScore(t)
		s.CustomTimbres = []CustomTimbrePreset{{ID: "velvet-choir", Name: "Velvet", BasePresetID: "choir-aah"}}
		next, _, _, createdID, _, err := s.Apply(AddPartCommand{
			Role: RoleViolin, Name: "Violin", ShortName: "Vln", Clefs: []string{"treble"},
			Timbre: &PartTimbre{PresetID: "custom:velvet-choir"},
		})
		if err != nil || createdID == "" {
			t.Fatalf("AddPart with valid custom timbre failed: %v", err)
		}
		if next.Parts[len(next.Parts)-1].Timbre.PresetID != "custom:velvet-choir" {
			t.Fatalf("timbre not stored on new part")
		}
		if _, _, _, _, _, err := s.Apply(AddPartCommand{
			Role: RoleViolin, Name: "Violin", ShortName: "Vln", Clefs: []string{"treble"},
			Timbre: &PartTimbre{PresetID: "custom:missing"},
		}); domCode(err) != ErrInvalidTarget {
			t.Fatalf("expected ErrInvalidTarget for missing custom ref, got %v", err)
		}
		if _, _, _, _, _, err := s.Apply(AddPartCommand{
			Role: RoleViolin, Name: "Violin", ShortName: "Vln", Clefs: []string{"treble"},
			Timbre: &PartTimbre{PresetID: "choir-aah", Shape: &TimbreShape{AttackMs: intPtr(0)}},
		}); domCode(err) != ErrOutOfRange {
			t.Fatalf("expected ErrOutOfRange for attackMs=0, got %v", err)
		}
	})

	t.Run("FIX-AC6-06 SetPartInstrument and InitEnsemblePreset interactions", func(t *testing.T) {
		s := mustSATBScore(t)
		s.CustomTimbres = []CustomTimbrePreset{{ID: "velvet-choir", Name: "Velvet", BasePresetID: "choir-aah"}}
		s.Parts[1].Timbre = &PartTimbre{PresetID: "felt-piano"}

		// SetPartInstrument leaves Timbre untouched.
		s1, _, _, _, _, err := s.Apply(SetPartInstrumentCommand{PartID: s.Parts[0].PartID, Role: RolePiano})
		if err != nil {
			t.Fatalf("SetPartInstrument p0: %v", err)
		}
		if s1.Parts[0].Timbre != nil {
			t.Fatalf("expected nil timbre preserved on p0")
		}
		res0, _ := ResolvePartTimbre(s1.Parts[0], s1.CustomTimbres)
		if res0.PresetID != "grand-piano" {
			t.Fatalf("expected role default grand-piano, got %s", res0.PresetID)
		}
		s2, _, _, _, _, err := s1.Apply(SetPartInstrumentCommand{PartID: s1.Parts[1].PartID, Role: RoleOrgan})
		if err != nil {
			t.Fatalf("SetPartInstrument p1: %v", err)
		}
		if s2.Parts[1].Timbre == nil || s2.Parts[1].Timbre.PresetID != "felt-piano" {
			t.Fatalf("expected explicit override felt-piano preserved, got %+v", s2.Parts[1].Timbre)
		}

		// InitEnsemblePreset resets CustomTimbres to nil; undo restores losslessly.
		s3, patch, _, _, _, err := s2.Apply(InitEnsemblePresetCommand{Preset: PresetStringQuartet, Measures: 2})
		if err != nil {
			t.Fatalf("InitEnsemblePreset: %v", err)
		}
		if s3.CustomTimbres != nil {
			t.Fatalf("expected CustomTimbres nil after InitEnsemblePreset")
		}
		reverted := patch.ApplyReverse(s3)
		if !customTimbresEqual(reverted.CustomTimbres, s2.CustomTimbres) {
			t.Fatalf("undo InitEnsemblePreset dropped CustomTimbres")
		}
	})
}

func TestTimbreBatchIsolationAndNegativeSave(t *testing.T) {
	t.Run("FIX-AC7-06 SaveCustomTimbre rejects invalid presets", func(t *testing.T) {
		s := mustSATBScore(t)
		cases := []struct {
			preset CustomTimbrePreset
			want   DomainErrorCode
		}{
			{CustomTimbrePreset{ID: "-Bad", Name: "X", BasePresetID: "choir-aah"}, ErrInvalidScore},
			{CustomTimbrePreset{ID: "ok", Name: "   ", BasePresetID: "choir-aah"}, ErrInvalidScore},
			{CustomTimbrePreset{ID: "ok", Name: strings.Repeat("a", 81), BasePresetID: "choir-aah"}, ErrInvalidScore},
			{CustomTimbrePreset{ID: "ok", Name: "X", BasePresetID: "custom:other"}, ErrInvalidScore},
			{CustomTimbrePreset{ID: "ok", Name: "X", BasePresetID: "choir-aah", Shape: &TimbreShape{AttackMs: intPtr(0)}}, ErrOutOfRange},
		}
		for i, tc := range cases {
			if _, _, _, _, _, err := s.Apply(SaveCustomTimbreCommand{Preset: tc.preset}); domCode(err) != tc.want {
				t.Errorf("case %d: expected %s, got %v", i, tc.want, err)
			}
		}
	})

	t.Run("FIX-AC8-01 mutating caller command pointers after apply", func(t *testing.T) {
		s := mustSATBScore(t)
		b := 72
		next, patch, _, _, _, err := s.Apply(SetPartTimbreCommand{
			PartID: s.Parts[0].PartID,
			Timbre: &PartTimbre{PresetID: "choir-aah", Shape: &TimbreShape{BrightnessPct: &b}},
		})
		if err != nil {
			t.Fatalf("Apply SetPartTimbre: %v", err)
		}
		b = 1
		if *next.Parts[0].Timbre.Shape.BrightnessPct != 72 {
			t.Fatalf("stored timbre mutated via caller pointer")
		}
		if *patch.ApplyForward(s).Parts[0].Timbre.Shape.BrightnessPct != 72 {
			t.Fatalf("patch mutated via caller pointer")
		}
	})

	t.Run("FIX-AC8-05 BatchCommand save+assign and delete undo/redo atomicity", func(t *testing.T) {
		s := mustSATBScore(t)
		pID := s.Parts[0].PartID
		rawBefore, _ := EncodeJSON(s)

		batchA := BatchCommand{Commands: []Command{
			SaveCustomTimbreCommand{Preset: CustomTimbrePreset{ID: "velvet-choir", Name: "Velvet", BasePresetID: "choir-aah"}},
			SetPartTimbreCommand{PartID: pID, Timbre: &PartTimbre{PresetID: "custom:velvet-choir"}},
			SetPartTimbreCommand{PartID: s.Parts[1].PartID, Timbre: nil},
		}}
		enc, err := json.Marshal(batchA)
		if err != nil {
			t.Fatalf("Marshal BatchCommand: %v", err)
		}
		if !strings.Contains(string(enc), `"timbre":null`) {
			t.Fatalf("expected explicit timbre:null preserved in BatchCommand JSON: %s", enc)
		}

		s1, patchA, _, _, _, err := s.Apply(batchA)
		if err != nil {
			t.Fatalf("Apply batchA: %v", err)
		}
		if len(s1.CustomTimbres) != 1 || s1.Parts[0].Timbre.PresetID != "custom:velvet-choir" {
			t.Fatalf("unexpected batchA state")
		}
		undoA := patchA.ApplyReverse(s1)
		rawUndoA, _ := EncodeJSON(undoA)
		if string(rawUndoA) != string(rawBefore) {
			t.Fatalf("undo batchA mismatch")
		}

		batchB := BatchCommand{Commands: []Command{DeleteCustomTimbreCommand{ID: "velvet-choir"}}}
		s2, patchB, _, _, _, err := s1.Apply(batchB)
		if err != nil {
			t.Fatalf("Apply batchB: %v", err)
		}
		if s2.CustomTimbres != nil || s2.Parts[0].Timbre.PresetID != "choir-aah" {
			t.Fatalf("unexpected batchB state")
		}
		undoB := patchB.ApplyReverse(s2)
		if len(undoB.CustomTimbres) != 1 || undoB.Parts[0].Timbre.PresetID != "custom:velvet-choir" {
			t.Fatalf("undo batchB failed to restore custom preset and ref")
		}
	})
}
