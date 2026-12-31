package score_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

type expectedPartSpec struct {
	name      string
	shortName string
	role      score.PartRole
	clef      string
}

var wantSSAATTBBParts = []expectedPartSpec{
	{name: "Soprano 1", shortName: "S1", role: score.RoleSoprano, clef: string(score.ClefTreble)},
	{name: "Soprano 2", shortName: "S2", role: score.RoleSoprano, clef: string(score.ClefTreble)},
	{name: "Alto 1", shortName: "A1", role: score.RoleAlto, clef: string(score.ClefTreble)},
	{name: "Alto 2", shortName: "A2", role: score.RoleAlto, clef: string(score.ClefTreble)},
	{name: "Tenor 1", shortName: "T1", role: score.RoleTenor, clef: string(score.ClefTreble8vb)},
	{name: "Tenor 2", shortName: "T2", role: score.RoleTenor, clef: string(score.ClefTreble8vb)},
	{name: "Bass 1", shortName: "B1", role: score.RoleBass, clef: string(score.ClefBass)},
	{name: "Bass 2", shortName: "B2", role: score.RoleBass, clef: string(score.ClefBass)},
}

func assertSSAATTBBParts(t *testing.T, s *score.Score) {
	t.Helper()
	if len(s.Parts) != len(wantSSAATTBBParts) {
		t.Fatalf("parts len=%d, want %d", len(s.Parts), len(wantSSAATTBBParts))
	}
	seenIDs := make(map[score.NodeID]bool, len(s.Parts))
	for i, want := range wantSSAATTBBParts {
		got := s.Parts[i]
		if got.Name != want.name || got.ShortName != want.shortName || got.Role != want.role {
			t.Fatalf("part[%d] got=(name=%q short=%q role=%q), want=(%q %q %q)",
				i, got.Name, got.ShortName, got.Role, want.name, want.shortName, want.role)
		}
		if len(got.Staves) != 1 || got.Staves[0].Clef != want.clef {
			t.Fatalf("part[%d] staves=%+v, want 1 staff with clef %q", i, got.Staves, want.clef)
		}
		if got.PartID.Prefix() != score.PrefixPart || got.PartID.Validate() != nil {
			t.Fatalf("part[%d] invalid canonical PartID %q", i, got.PartID)
		}
		if seenIDs[got.PartID] {
			t.Fatalf("duplicate PartID %q", got.PartID)
		}
		seenIDs[got.PartID] = true
	}
}

func TestSSAATTBBPresetInvariants(t *testing.T) {
	s, err := score.NewPreset(score.PresetSSAATTBBChoir, score.Config{})
	if err != nil {
		t.Fatalf("NewPreset(ssaattbb-choir): %v", err)
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("Score.Validate(): %v", err)
	}
	assertSSAATTBBParts(t, s)

	plan, err := (playback.DefaultPlaybackCompiler{}).Compile(s, 0, playback.CompileOptions{Humanize: false})
	if err != nil {
		t.Fatalf("Compile playback: %v", err)
	}
	if plan.TotalDurationSec != 8.0 {
		t.Fatalf("TotalDurationSec=%v, want 8.0", plan.TotalDurationSec)
	}
	if len(plan.MeasureSpans) != 4 {
		t.Fatalf("len(MeasureSpans)=%d, want 4", len(plan.MeasureSpans))
	}
}

func TestSSAATTBBInitEnsemblePresetCommandUndoRedo(t *testing.T) {
	sess := session.New()
	if got := len(sess.Snapshot().Parts); got != 1 {
		t.Fatalf("initial default parts=%d, want 1", got)
	}

	out, err := sess.Dispatch(score.InitEnsemblePresetCommand{Preset: score.PresetSSAATTBBChoir})
	if err != nil {
		t.Fatalf("Dispatch InitEnsemblePresetCommand: %v", err)
	}
	if !out.Changed {
		t.Fatalf("expected Changed=true")
	}
	assertSSAATTBBParts(t, sess.Snapshot())

	if _, err := sess.Undo(); err != nil {
		t.Fatalf("Undo: %v", err)
	}
	afterUndo := sess.Snapshot()
	if len(afterUndo.Parts) != 1 || afterUndo.Parts[0].Role != score.RoleMelody {
		t.Fatalf("Undo expected 1-part default melody, got %+v", afterUndo.Parts)
	}

	if _, err := sess.Redo(); err != nil {
		t.Fatalf("Redo: %v", err)
	}
	assertSSAATTBBParts(t, sess.Snapshot())
}

func TestRehearsalLinkDivisiAndPartFocusValidation(t *testing.T) {
	validCases := []string{
		"", "all", "s", "a", "t", "b", "pno",
		"soprano", "alto", "tenor", "bass",
		"s1", "s2", "a1", "a2", "t1", "t2", "b1", "b2",
		"part:p_1", "part:p_5", "part:p_42",
	}
	for _, focus := range validCases {
		t.Run("valid_"+focus, func(t *testing.T) {
			p := score.RehearsalLinkParams{Mode: "rehearse", Focus: focus}
			if err := p.Validate(4); err != nil {
				t.Fatalf("Validate(focus=%q) unexpected error: %v", focus, err)
			}
		})
	}

	invalidCases := []string{
		"part:", "part:p_", "part:p_0",
		"part:m_1", "part:s_1", "part:v_1", "part:e_1",
		"part:foo", "part:p_1 extra", "part:P_1",
		"s0", "s3", "a3", "t0", "b9", "S1", "T2", "kazoo",
	}
	for _, focus := range invalidCases {
		t.Run("invalid_"+focus, func(t *testing.T) {
			p := score.RehearsalLinkParams{Mode: "rehearse", Focus: focus}
			err := p.Validate(4)
			var domErr *score.DomainError
			if !errors.As(err, &domErr) || domErr.Code != score.ErrInvalidTarget {
				t.Fatalf("Validate(focus=%q) want *DomainError(%s), got %v", focus, score.ErrInvalidTarget, err)
			}
		})
	}
}

func TestRehearsalLinkSSAATTBBRoundTrip(t *testing.T) {
	s, err := score.NewPreset(score.PresetSSAATTBBChoir, score.Config{})
	if err != nil {
		t.Fatalf("NewPreset: %v", err)
	}
	codec := score.RehearsalLinkCodec{}

	focuses := []string{
		"s2", "t2", "b2",
		"part:" + string(s.Parts[1].PartID),
	}
	for _, focus := range focuses {
		t.Run("focus_"+focus, func(t *testing.T) {
			enc, err := codec.Encode(s, score.RehearsalLinkParams{
				Mode:    "rehearse",
				Focus:   focus,
				Loop:    &score.RehearsalLoop{StartBar: 1, EndBar: 4},
				RateBps: 8500,
			})
			if err != nil || !enc.Ok {
				t.Fatalf("Encode(%q) failed: res=%+v err=%v", focus, enc, err)
			}
			if enc.CharLength > score.MaxRehearsalHashChars {
				t.Fatalf("Encode(%q) CharLength=%d > %d", focus, enc.CharLength, score.MaxRehearsalHashChars)
			}

			dec, err := codec.Decode(enc.Hash)
			if err != nil || !dec.Ok {
				t.Fatalf("Decode(%q) failed: res=%+v err=%v", focus, dec, err)
			}
			if dec.Params.Focus != focus {
				t.Fatalf("decoded Focus=%q, want %q", dec.Params.Focus, focus)
			}
			assertSSAATTBBParts(t, dec.Score)
		})
	}

	t.Run("percent_escaped_part_focus", func(t *testing.T) {
		enc, err := codec.Encode(s, score.RehearsalLinkParams{
			Mode:  "rehearse",
			Focus: "part:p_5",
		})
		if err != nil || !enc.Ok {
			t.Fatalf("Encode(part:p_5) failed: res=%+v err=%v", enc, err)
		}
		escaped := strings.Replace(enc.Hash, "focus=part:p_5", "focus=part%3Ap_5", 1)
		if escaped == enc.Hash {
			t.Fatalf("expected hash to contain focus=part:p_5, got %s", enc.Hash)
		}
		dec, err := codec.Decode(escaped)
		if err != nil || !dec.Ok {
			t.Fatalf("Decode percent-escaped hash failed: res=%+v err=%v", dec, err)
		}
		if dec.Params.Focus != "part:p_5" {
			t.Fatalf("decoded Focus=%q, want %q", dec.Params.Focus, "part:p_5")
		}
		assertSSAATTBBParts(t, dec.Score)
	})
}

func partNames(s *score.Score) []string {
	names := make([]string, len(s.Parts))
	for i, p := range s.Parts {
		names[i] = p.Name
	}
	return names
}

func assertPartNames(t *testing.T, got, want []string) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("part names=%v (len=%d), want %v (len=%d)", got, len(got), want, len(want))
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("part[%d] name=%q, want %q (all=%v)", i, got[i], want[i], got)
		}
	}
}

func TestAddPartAdjacentDivisiOrdering(t *testing.T) {
	s, err := score.NewPreset(score.PresetSATBChoir, score.Config{})
	if err != nil {
		t.Fatalf("NewPreset(satb-choir): %v", err)
	}
	sopranoID := s.Parts[0].PartID
	altoID := s.Parts[1].PartID
	bassID := s.Parts[3].PartID
	sopranoStaffID := s.Parts[0].Staves[0].StaffID
	m0 := s.MeasureMap[0].MeasureID

	// Add pitched notes in every SATB part plus a dynamic span on Soprano so sibling state is non-trivial.
	partPitches := []note.Pitch{
		{Step: note.StepG, Octave: 4},
		{Step: note.StepD, Octave: 4},
		{Step: note.StepB, Octave: 3},
		{Step: note.StepG, Octave: 3},
	}
	var sopranoEvID string
	for i, pitch := range partPitches {
		p := pitch
		v0 := score.NodeID(s.Parts[i].Staves[0].Measures[0].Voices[0].VoiceID)
		var createdID string
		s, _, _, createdID, _, err = s.Apply(score.PutEventCommand{
			MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1),
			Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &p,
		})
		if err != nil {
			t.Fatalf("PutEvent part[%d]: %v", i, err)
		}
		if i == 0 {
			sopranoEvID = createdID
		}
	}
	s, _, _, _, _, err = s.Apply(score.AddSpanCommand{
		Span: score.Span{
			Kind: score.SpanDynamic, StaffID: sopranoStaffID,
			StartEventID: score.NodeID(sopranoEvID), Level: score.DynMF,
		},
	})
	if err != nil {
		t.Fatalf("AddSpan dynamic: %v", err)
	}
	origSpansJSON, err := json.Marshal(s.Spans)
	if err != nil {
		t.Fatalf("marshal original spans: %v", err)
	}
	origPartIDs := []score.NodeID{s.Parts[0].PartID, s.Parts[1].PartID, s.Parts[2].PartID, s.Parts[3].PartID}
	origPartsJSON := make([][]byte, len(s.Parts))
	for i, p := range s.Parts {
		origPartsJSON[i], err = json.Marshal(p)
		if err != nil {
			t.Fatalf("marshal original part[%d]: %v", i, err)
		}
	}

	// Insert Soprano 2 immediately after Soprano (index 0 -> 1).
	next, _, _, createdID, changed, err := s.Apply(score.AddPartCommand{
		Role:              score.RoleSoprano,
		Name:              "Soprano 2",
		ShortName:         "S2",
		Clefs:             []string{string(score.ClefTreble)},
		InsertAfterPartID: sopranoID,
	})
	if err != nil || !changed {
		t.Fatalf("adjacent AddPart(Soprano 2): changed=%v err=%v", changed, err)
	}
	if err := next.Validate(); err != nil {
		t.Fatalf("next.Validate(): %v", err)
	}
	assertPartNames(t, partNames(next), []string{"Soprano", "Soprano 2", "Alto", "Tenor", "Bass"})
	if createdID != string(next.Parts[1].PartID) {
		t.Fatalf("createdID=%q, want %q", createdID, next.Parts[1].PartID)
	}

	// Verify new part has synchronized rest-filled measures matching MeasureMap.
	newPart := next.Parts[1]
	if len(newPart.Staves) != 1 || len(newPart.Staves[0].Measures) != len(next.MeasureMap) {
		t.Fatalf("new part staves/measures mismatch: %+v", newPart.Staves)
	}
	for mi, m := range newPart.Staves[0].Measures {
		if m.MeasureID != next.MeasureMap[mi].MeasureID {
			t.Fatalf("new part measure[%d] id=%q, want %q", mi, m.MeasureID, next.MeasureMap[mi].MeasureID)
		}
		if len(m.Voices) != 1 || len(m.Voices[0].Events) == 0 || !m.Voices[0].Events[0].IsRest() {
			t.Fatalf("new part measure[%d] expected rest-filled voice, got %+v", mi, m.Voices)
		}
	}

	// Verify sibling parts, notes, PartIDs, and spans are preserved verbatim.
	for origIdx, nextIdx := range []int{0, 2, 3, 4} {
		if next.Parts[nextIdx].PartID != origPartIDs[origIdx] {
			t.Fatalf("sibling part[%d] PartID=%q, want %q", nextIdx, next.Parts[nextIdx].PartID, origPartIDs[origIdx])
		}
		gotJSON, _ := json.Marshal(next.Parts[nextIdx])
		if !bytes.Equal(gotJSON, origPartsJSON[origIdx]) {
			t.Fatalf("sibling part[%d] mutated: got=%s want=%s", nextIdx, gotJSON, origPartsJSON[origIdx])
		}
	}
	gotSpansJSON, _ := json.Marshal(next.Spans)
	if !bytes.Equal(gotSpansJSON, origSpansJSON) {
		t.Fatalf("spans mutated: got=%s want=%s", gotSpansJSON, origSpansJSON)
	}

	// Verify original pre-apply slice was not aliased or mutated.
	assertPartNames(t, partNames(s), []string{"Soprano", "Alto", "Tenor", "Bass"})

	// Middle insertion after Alto.
	mid, _, _, _, _, err := next.Apply(score.AddPartCommand{
		Role:              score.RoleAlto,
		Name:              "Alto 2",
		ShortName:         "A2",
		Clefs:             []string{string(score.ClefTreble)},
		InsertAfterPartID: altoID,
	})
	if err != nil {
		t.Fatalf("adjacent AddPart(Alto 2): %v", err)
	}
	if err := mid.Validate(); err != nil {
		t.Fatalf("mid.Validate(): %v", err)
	}
	assertPartNames(t, partNames(mid), []string{"Soprano", "Soprano 2", "Alto", "Alto 2", "Tenor", "Bass"})

	// Tail insertion after Bass.
	tail, _, _, _, _, err := mid.Apply(score.AddPartCommand{
		Role:              score.RoleBass,
		Name:              "Bass 2",
		ShortName:         "B2",
		Clefs:             []string{string(score.ClefBass)},
		InsertAfterPartID: bassID,
	})
	if err != nil {
		t.Fatalf("adjacent AddPart(Bass 2): %v", err)
	}
	if err := tail.Validate(); err != nil {
		t.Fatalf("tail.Validate(): %v", err)
	}
	assertPartNames(t, partNames(tail), []string{"Soprano", "Soprano 2", "Alto", "Alto 2", "Tenor", "Bass", "Bass 2"})
}

func TestAddPartAdjacentUndoRedoAndBatch(t *testing.T) {
	sess := session.New()
	if _, err := sess.Dispatch(score.InitEnsemblePresetCommand{Preset: score.PresetSATBChoir}); err != nil {
		t.Fatalf("InitEnsemblePresetCommand: %v", err)
	}
	sopranoID := sess.Snapshot().Parts[0].PartID
	altoID := sess.Snapshot().Parts[1].PartID

	beforeJSON, err := score.EncodeJSON(sess.Snapshot())
	if err != nil {
		t.Fatalf("EncodeJSON(before): %v", err)
	}

	out, err := sess.Dispatch(score.AddPartCommand{
		Role:              score.RoleSoprano,
		Name:              "Soprano 2",
		ShortName:         "S2",
		Clefs:             []string{string(score.ClefTreble)},
		InsertAfterPartID: sopranoID,
	})
	if err != nil || !out.Changed {
		t.Fatalf("Dispatch adjacent AddPart: changed=%v err=%v", out.Changed, err)
	}
	assertPartNames(t, partNames(sess.Snapshot()), []string{"Soprano", "Soprano 2", "Alto", "Tenor", "Bass"})

	afterJSON, err := score.EncodeJSON(sess.Snapshot())
	if err != nil {
		t.Fatalf("EncodeJSON(after): %v", err)
	}

	if _, err := sess.Undo(); err != nil {
		t.Fatalf("Undo: %v", err)
	}
	undoneJSON, _ := score.EncodeJSON(sess.Snapshot())
	if !bytes.Equal(undoneJSON, beforeJSON) {
		t.Fatalf("Undo JSON mismatch:\ngot:  %s\nwant: %s", undoneJSON, beforeJSON)
	}

	if _, err := sess.Redo(); err != nil {
		t.Fatalf("Redo: %v", err)
	}
	redoneJSON, _ := score.EncodeJSON(sess.Snapshot())
	if !bytes.Equal(redoneJSON, afterJSON) {
		t.Fatalf("Redo JSON mismatch:\ngot:  %s\nwant: %s", redoneJSON, afterJSON)
	}

	// Atomic BatchCommand containing two adjacent AddPartCommands.
	sessBatch := session.New()
	if _, err := sessBatch.Dispatch(score.InitEnsemblePresetCommand{Preset: score.PresetSATBChoir}); err != nil {
		t.Fatalf("batch InitEnsemblePresetCommand: %v", err)
	}
	batchBeforeJSON, _ := score.EncodeJSON(sessBatch.Snapshot())

	batchOut, err := sessBatch.Dispatch(score.BatchCommand{
		Label: "split-sa-divisi",
		Commands: []score.Command{
			score.AddPartCommand{
				Role:              score.RoleSoprano,
				Name:              "Soprano 2",
				ShortName:         "S2",
				Clefs:             []string{string(score.ClefTreble)},
				InsertAfterPartID: sopranoID,
			},
			score.AddPartCommand{
				Role:              score.RoleAlto,
				Name:              "Alto 2",
				ShortName:         "A2",
				Clefs:             []string{string(score.ClefTreble)},
				InsertAfterPartID: altoID,
			},
		},
	})
	if err != nil || !batchOut.Changed {
		t.Fatalf("Dispatch BatchCommand: changed=%v err=%v", batchOut.Changed, err)
	}
	assertPartNames(t, partNames(sessBatch.Snapshot()), []string{"Soprano", "Soprano 2", "Alto", "Alto 2", "Tenor", "Bass"})
	batchAfterJSON, _ := score.EncodeJSON(sessBatch.Snapshot())

	if _, err := sessBatch.Undo(); err != nil {
		t.Fatalf("Batch Undo: %v", err)
	}
	batchUndoneJSON, _ := score.EncodeJSON(sessBatch.Snapshot())
	if !bytes.Equal(batchUndoneJSON, batchBeforeJSON) {
		t.Fatalf("Batch Undo JSON mismatch")
	}

	if _, err := sessBatch.Redo(); err != nil {
		t.Fatalf("Batch Redo: %v", err)
	}
	batchRedoneJSON, _ := score.EncodeJSON(sessBatch.Snapshot())
	if !bytes.Equal(batchRedoneJSON, batchAfterJSON) {
		t.Fatalf("Batch Redo JSON mismatch")
	}
}

func TestAddPartInsertAfterPartIDValidationAndDefaultAppend(t *testing.T) {
	base, err := score.NewPreset(score.PresetSATBChoir, score.Config{})
	if err != nil {
		t.Fatalf("NewPreset(satb-choir): %v", err)
	}
	baseJSON, _ := score.EncodeJSON(base)
	baseNextID := base.NextID

	invalidIDs := []score.NodeID{
		"p_9999", "p_0", "p_", "bad", "P_1", "m_1", "s_1", "v_1", "e_1",
	}
	for _, badID := range invalidIDs {
		t.Run("invalid_"+string(badID), func(t *testing.T) {
			_, _, _, _, changed, err := base.Apply(score.AddPartCommand{
				Role:              score.RoleSoprano,
				Name:              "Soprano 2",
				ShortName:         "S2",
				Clefs:             []string{string(score.ClefTreble)},
				InsertAfterPartID: badID,
			})
			var domErr *score.DomainError
			if !errors.As(err, &domErr) || domErr.Code != score.ErrInvalidTarget {
				t.Fatalf("Apply(insertAfterPartId=%q) want *DomainError(%s), got %v", badID, score.ErrInvalidTarget, err)
			}
			if changed {
				t.Fatalf("expected changed=false on error")
			}
			if base.NextID != baseNextID {
				t.Fatalf("NextID mutated on error: got %d want %d", base.NextID, baseNextID)
			}
			afterJSON, _ := score.EncodeJSON(base)
			if !bytes.Equal(afterJSON, baseJSON) {
				t.Fatalf("base score mutated on error")
			}
		})
	}

	// Default append when InsertAfterPartID is omitted.
	appended, _, _, _, changed, err := base.Apply(score.AddPartCommand{
		Role:      score.RolePiano,
		Name:      "Piano",
		ShortName: "Pno",
		Clefs:     []string{string(score.ClefTreble), string(score.ClefBass)},
	})
	if err != nil || !changed {
		t.Fatalf("default append AddPart failed: changed=%v err=%v", changed, err)
	}
	assertPartNames(t, partNames(appended), []string{"Soprano", "Alto", "Tenor", "Bass", "Piano"})

	// UnmarshalCommand decodes payloads with and without insertAfterPartId.
	cmdWith, err := score.UnmarshalCommand([]byte(`{"type":"AddPart","role":"soprano","name":"Soprano 2","shortName":"S2","clefs":["treble"],"insertAfterPartId":"p_5"}`))
	if err != nil {
		t.Fatalf("UnmarshalCommand with insertAfterPartId: %v", err)
	}
	addWith, ok := cmdWith.(score.AddPartCommand)
	if !ok || addWith.InsertAfterPartID != "p_5" {
		t.Fatalf("decoded AddPartCommand=%+v, want InsertAfterPartID=p_5", cmdWith)
	}

	cmdWithout, err := score.UnmarshalCommand([]byte(`{"type":"AddPart","role":"piano","name":"Piano","shortName":"Pno","clefs":["treble","bass"]}`))
	if err != nil {
		t.Fatalf("UnmarshalCommand without insertAfterPartId: %v", err)
	}
	addWithout, ok := cmdWithout.(score.AddPartCommand)
	if !ok || addWithout.InsertAfterPartID != "" {
		t.Fatalf("decoded AddPartCommand=%+v, want empty InsertAfterPartID", cmdWithout)
	}
}
