package score

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestPartRoleTaxonomyAndVocalIsolation(t *testing.T) {
	vocalRoles := []PartRole{RoleSoprano, RoleAlto, RoleTenor, RoleBass}
	nonVocalRoles := []PartRole{
		RolePiano, RoleMelody, RoleViolin, RoleViola,
		RoleCello, RoleClarinet, RoleHorn, RoleOrgan,
	}

	all := append(append([]PartRole{}, vocalRoles...), nonVocalRoles...)
	if len(all) != 12 {
		t.Fatalf("expected 12 canonical PartRoles, got %d", len(all))
	}

	seen := make(map[PartRole]bool, len(all))
	for _, r := range all {
		if seen[r] {
			t.Fatalf("duplicate PartRole constant %q", r)
		}
		seen[r] = true
		if !r.IsValid() {
			t.Fatalf("expected role %q to be valid", r)
		}
	}

	for _, r := range vocalRoles {
		if !r.IsVocal() {
			t.Fatalf("expected vocal role %q to return IsVocal()==true", r)
		}
	}
	for _, r := range nonVocalRoles {
		if r.IsVocal() {
			t.Fatalf("expected non-vocal role %q to return IsVocal()==false", r)
		}
	}
	if PartRole("trumpet").IsValid() || PartRole("").IsValid() {
		t.Fatalf("expected unknown/empty role to return IsValid()==false")
	}
}

func TestPartStaffCountValidationMatrix(t *testing.T) {
	makePart := func(role PartRole, staffCount int) Part {
		staves := make([]Staff, staffCount)
		for i := range staves {
			clef := string(ClefTreble)
			if i == 1 {
				clef = string(ClefBass)
			}
			staves[i] = Staff{
				StaffID: NodeID("st_" + string(rune('1'+i))),
				Clef:    clef,
			}
		}
		return Part{
			PartID:    "p_1",
			Name:      string(role),
			ShortName: "X",
			Role:      role,
			Staves:    staves,
		}
	}

	cases := []struct {
		role    PartRole
		staves  int
		wantErr bool
	}{
		{RolePiano, 1, true},
		{RolePiano, 2, false},
		{RolePiano, 3, true},
		{RoleOrgan, 1, false},
		{RoleOrgan, 2, false},
		{RoleOrgan, 3, true},
		{RoleViolin, 1, false},
		{RoleViolin, 2, false},
		{RoleViolin, 3, true},
		{RoleViola, 1, false},
		{RoleCello, 1, false},
		{RoleClarinet, 1, false},
		{RoleHorn, 1, false},
	}

	for _, tc := range cases {
		err := makePart(tc.role, tc.staves).Validate()
		if tc.wantErr && err == nil {
			t.Fatalf("role=%s staves=%d: expected error, got nil", tc.role, tc.staves)
		}
		if !tc.wantErr && err != nil {
			t.Fatalf("role=%s staves=%d: unexpected error: %v", tc.role, tc.staves, err)
		}
		if tc.wantErr {
			var domErr *DomainError
			if !errors.As(err, &domErr) || domErr.Code != ErrInvalidScore {
				t.Fatalf("role=%s staves=%d: expected ErrInvalidScore, got %v", tc.role, tc.staves, err)
			}
		}
	}
}

func TestPartTranspositionLatticeAndConstructors(t *testing.T) {
	concertEb := note.KeySignature{Fifths: -3, Mode: "major"}

	cases := []struct {
		name         string
		tr           *PartTransposition
		semitones    int
		diatonicStep int
		fifthsDelta  int
		writtenEb    int
	}{
		{"concert C", nil, 0, 0, 0, -3},
		{"Bb", &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}, -2, -1, -2, -1},
		{"F", &PartTransposition{Diatonic: -4, Chromatic: -7, OctaveChange: 0}, -7, -4, -1, -2},
		{"Eb", &PartTransposition{Diatonic: -5, Chromatic: -9, OctaveChange: 0}, -9, -5, -3, 0},
		{"A", &PartTransposition{Diatonic: -2, Chromatic: -3, OctaveChange: 0}, -3, -2, 3, -6},
		{"octave down", &PartTransposition{Diatonic: 0, Chromatic: 0, OctaveChange: -1}, -12, -7, 0, -3},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := tc.tr.Validate(); err != nil {
				t.Fatalf("Validate failed: %v", err)
			}
			if got := tc.tr.Semitones(); got != tc.semitones {
				t.Fatalf("Semitones()=%d, want %d", got, tc.semitones)
			}
			if got := tc.tr.DiatonicSteps(); got != tc.diatonicStep {
				t.Fatalf("DiatonicSteps()=%d, want %d", got, tc.diatonicStep)
			}
			if got := tc.tr.FifthsDelta(); got != tc.fifthsDelta {
				t.Fatalf("FifthsDelta()=%d, want %d", got, tc.fifthsDelta)
			}
			written := tc.tr.WrittenKeySignature(concertEb)
			if written.Fifths != tc.writtenEb || written.Mode != concertEb.Mode {
				t.Fatalf("WrittenKeySignature=%+v, want fifths=%d mode=major", written, tc.writtenEb)
			}
			roundTrip := tc.tr.ConcertKeySignature(written)
			if roundTrip != concertEb {
				t.Fatalf("ConcertKeySignature=%+v, want %+v", roundTrip, concertEb)
			}
		})
	}

	// Chromatic-only with Diatonic==0 uses canonical least-accidentals fifths.
	chromOnly := &PartTransposition{Diatonic: 0, Chromatic: -2, OctaveChange: 0}
	if got := chromOnly.FifthsDelta(); got != -2 {
		t.Fatalf("chromatic-only -2 FifthsDelta()=%d, want -2", got)
	}

	// wrapFifths checks: +8 -> -4, -8 -> +4.
	if got := wrapFifths(8); got != -4 {
		t.Fatalf("wrapFifths(8)=%d, want -4", got)
	}
	if got := wrapFifths(-8); got != 4 {
		t.Fatalf("wrapFifths(-8)=%d, want +4", got)
	}

	// NewPartTranspositionFromChromatic checks including octave folding.
	fromCases := []struct {
		chrom int
		want  *PartTransposition
	}{
		{0, nil},
		{-2, &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}},
		{-3, &PartTransposition{Diatonic: -2, Chromatic: -3, OctaveChange: 0}},
		{-7, &PartTransposition{Diatonic: -4, Chromatic: -7, OctaveChange: 0}},
		{-9, &PartTransposition{Diatonic: -5, Chromatic: -9, OctaveChange: 0}},
		{-12, &PartTransposition{Diatonic: 0, Chromatic: 0, OctaveChange: -1}},
		{-14, &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: -1}},
	}
	for _, tc := range fromCases {
		got := NewPartTranspositionFromChromatic(tc.chrom)
		if !got.Equal(tc.want) {
			t.Fatalf("NewPartTranspositionFromChromatic(%d)=%+v, want %+v", tc.chrom, got, tc.want)
		}
		if err := got.Validate(); err != nil {
			t.Fatalf("NewPartTranspositionFromChromatic(%d) invalid: %v", tc.chrom, err)
		}
	}
}

func TestPartTranspositionValidationBoundaries(t *testing.T) {
	cases := []struct {
		name     string
		tr       *PartTransposition
		wantCode DomainErrorCode
	}{
		{"non-nil zero", &PartTransposition{}, ErrInvalidScore},
		{"diatonic high", &PartTransposition{Diatonic: 15, Chromatic: 24}, ErrOutOfRange},
		{"chromatic high", &PartTransposition{Diatonic: 14, Chromatic: 25}, ErrOutOfRange},
		{"diatonic low", &PartTransposition{Diatonic: -15, Chromatic: -24}, ErrOutOfRange},
		{"chromatic low", &PartTransposition{Diatonic: -14, Chromatic: -25}, ErrOutOfRange},
		{"octave high", &PartTransposition{OctaveChange: 3}, ErrOutOfRange},
		{"octave low", &PartTransposition{OctaveChange: -3}, ErrOutOfRange},
		{"semitones overflow", &PartTransposition{Diatonic: -14, Chromatic: -24, OctaveChange: -2}, ErrOutOfRange},
		{"inconsistent interval", &PartTransposition{Diatonic: 1, Chromatic: 10}, ErrInvalidScore},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.tr.Validate()
			if err == nil {
				t.Fatalf("expected error %s, got nil", tc.wantCode)
			}
			var domErr *DomainError
			if !errors.As(err, &domErr) || domErr.Code != tc.wantCode {
				t.Fatalf("expected code %s, got %v", tc.wantCode, err)
			}
		})
	}

	// Part.Validate must reject non-nil zero transposition.
	p := Part{
		PartID: "p_1", Name: "Cl", ShortName: "Cl", Role: RoleClarinet,
		Transpose: &PartTransposition{},
		Staves:    []Staff{{StaffID: "st_1", Clef: string(ClefTreble)}},
	}
	if err := p.Validate(); err == nil {
		t.Fatalf("expected Part.Validate to reject non-nil zero Transpose")
	}
	if p.Transpose.Normalize() != nil {
		t.Fatalf("expected Normalize() on zero struct to return nil")
	}
}

func TestCloneAndDiffTransposePreservation(t *testing.T) {
	s := New(Config{Measures: 1})
	bb := &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
	s.Parts[0].Transpose = bb.Clone()
	s.Parts[0].Role = RoleClarinet

	// Non-structural edit via SetEventPitchCommand must preserve Part.Transpose through cloneScoreShallow.
	m0 := s.MeasureMap[0].MeasureID
	v0 := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	s1, _, _, createdID, changed, err := s.Apply(PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1),
		Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &c5,
	})
	if err != nil || !changed {
		t.Fatalf("PutEvent failed: changed=%v err=%v", changed, err)
	}
	if !s1.Parts[0].Transpose.Equal(bb) {
		t.Fatalf("PutEvent wiped Part.Transpose: got %+v, want %+v", s1.Parts[0].Transpose, bb)
	}

	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	s2, _, _, _, changed, err := s1.Apply(SetEventPitchCommand{
		MeasureID: m0, VoiceID: v0, EventID: NodeID(createdID), Pitch: d5,
	})
	if err != nil || !changed {
		t.Fatalf("SetEventPitch failed: changed=%v err=%v", changed, err)
	}
	if !s2.Parts[0].Transpose.Equal(bb) {
		t.Fatalf("SetEventPitch wiped Part.Transpose: got %+v, want %+v", s2.Parts[0].Transpose, bb)
	}

	// Mutating copy must not alias original.
	cp := s2.Parts[0].Clone()
	cp.Transpose.Chromatic = -7
	if s2.Parts[0].Transpose.Chromatic != -2 {
		t.Fatalf("Part.Clone aliased Transpose pointer")
	}

	// partsStructureEqual must detect Transpose-only differences.
	other := s2.Clone()
	other.Parts[0].Transpose = nil
	if partsStructureEqual(s2.Parts, other.Parts) {
		t.Fatalf("partsStructureEqual returned true when only Transpose differed")
	}
}

func TestTransposeJSONBackwardCompatibility(t *testing.T) {
	legacy := New(Config{Measures: 1})
	rawLegacy, err := EncodeJSON(legacy)
	if err != nil {
		t.Fatalf("EncodeJSON failed: %v", err)
	}
	if strings.Contains(string(rawLegacy), `"transpose"`) {
		t.Fatalf("expected legacy JSON to omit transpose field, got %s", rawLegacy)
	}
	decodedLegacy, err := DecodeJSON(rawLegacy)
	if err != nil {
		t.Fatalf("DecodeJSON legacy failed: %v", err)
	}
	if decodedLegacy.Parts[0].Transpose != nil {
		t.Fatalf("expected nil Transpose for legacy score, got %+v", decodedLegacy.Parts[0].Transpose)
	}

	bbScore := New(Config{Measures: 1})
	bbScore.Parts[0].Role = RoleClarinet
	bbScore.Parts[0].Transpose = &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
	rawBB, err := EncodeJSON(bbScore)
	if err != nil {
		t.Fatalf("EncodeJSON bb failed: %v", err)
	}
	var parsed map[string]any
	if err := json.Unmarshal(rawBB, &parsed); err != nil {
		t.Fatalf("json.Unmarshal failed: %v", err)
	}
	if !strings.Contains(string(rawBB), `"transpose"`) {
		t.Fatalf("expected transposed JSON to include transpose field, got %s", rawBB)
	}
	decodedBB, err := DecodeJSON(rawBB)
	if err != nil {
		t.Fatalf("DecodeJSON bb failed: %v", err)
	}
	if !decodedBB.Parts[0].Transpose.Equal(bbScore.Parts[0].Transpose) {
		t.Fatalf("round-trip Transpose mismatch: got %+v, want %+v", decodedBB.Parts[0].Transpose, bbScore.Parts[0].Transpose)
	}
}

func TestPartTranspositionWrittenKeyResolution(t *testing.T) {
	s, err := NewPreset(PresetClarinetPiano, Config{
		Measures:     1,
		KeySignature: note.KeySignature{Fifths: -3, Mode: "major"},
	})
	if err != nil {
		t.Fatalf("NewPreset failed: %v", err)
	}
	// Concert key Eb (-3); Bb Clarinet (-1, -2, 0) -> written F major (-1).
	if got := s.ActivePartKeySignature(0, 0); got.Fifths != -1 || got.Mode != "major" {
		t.Fatalf("ActivePartKeySignature(0,0)=%+v, want F major (-1)", got)
	}
	// Out-of-bounds partIdx falls back to concert key.
	if got := s.ActivePartKeySignature(99, 0); got.Fifths != -3 || got.Mode != "major" {
		t.Fatalf("ActivePartKeySignature(99,0)=%+v, want Eb major (-3)", got)
	}
	// Piano (concert C) stays in Eb (-3).
	if got := s.ActivePartKeySignature(1, 0); got.Fifths != -3 || got.Mode != "major" {
		t.Fatalf("ActivePartKeySignature(1,0)=%+v, want Eb major (-3)", got)
	}

	// ResolveNearestOctaveForVoice on Bb Clarinet must use written F major (B->Bb, E->En).
	pB := s.ResolveNearestOctaveForVoice(0, 0, 0, 0, measure.MustFraction(0, 1), note.StepB)
	if pB.Alter != -1 {
		t.Fatalf("expected written B in F major to be Bb (alter=-1), got %+v", pB)
	}
	pE := s.ResolveNearestOctaveForVoice(0, 0, 0, 0, measure.MustFraction(0, 1), note.StepE)
	if pE.Alter != 0 {
		t.Fatalf("expected written E in F major to be E natural (alter=0), got %+v", pE)
	}

	// Put written A4 then TransposeEventCommand +1 diatonic step -> Bb4 (written F major), NOT A->B natural.
	m0 := s.MeasureMap[0].MeasureID
	v0 := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	a4 := note.Pitch{Step: note.StepA, Octave: 4}
	s1, _, _, evID, _, err := s.Apply(PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1),
		Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &a4,
	})
	if err != nil {
		t.Fatalf("PutEvent A4 failed: %v", err)
	}
	s2, _, _, _, _, err := s1.Apply(TransposeEventCommand{
		MeasureID: m0, VoiceID: v0, EventID: NodeID(evID), DiatonicSteps: 1,
	})
	if err != nil {
		t.Fatalf("TransposeEvent failed: %v", err)
	}
	got := *s2.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].Pitch
	if got.Step != note.StepB || got.Alter != -1 || got.Octave != 4 {
		t.Fatalf("expected TransposeEvent(+1) on A4 in written F major to yield Bb4, got %+v", got)
	}
}
