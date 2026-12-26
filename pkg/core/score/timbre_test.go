package score

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

func domCode(err error) DomainErrorCode {
	if err == nil {
		return ""
	}
	var de *DomainError
	if errors.As(err, &de) {
		return de.Code
	}
	return ""
}

func TestTimbreShapeBoundsAndZeroPreservation(t *testing.T) {
	t.Run("FIX-AC2-01 inclusive bounds matrix", func(t *testing.T) {
		cases := []struct {
			name string
			make func(v int) *TimbreShape
			minV int
			maxV int
			bad  []int
		}{
			{"brightnessPct", func(v int) *TimbreShape { return &TimbreShape{BrightnessPct: &v} }, 0, 100, []int{-1, 101, 150}},
			{"attackMs", func(v int) *TimbreShape { return &TimbreShape{AttackMs: &v} }, 1, 500, []int{0, -5, 501}},
			{"releaseMs", func(v int) *TimbreShape { return &TimbreShape{ReleaseMs: &v} }, 10, 2000, []int{5, 9, 2001}},
			{"vibratoDepthCents", func(v int) *TimbreShape { return &TimbreShape{VibratoDepthCents: &v} }, 0, 50, []int{-1, 51}},
			{"vibratoRateTenthsHz", func(v int) *TimbreShape { return &TimbreShape{VibratoRateTenthsHz: &v} }, 0, 100, []int{-1, 101}},
			{"warmthPct", func(v int) *TimbreShape { return &TimbreShape{WarmthPct: &v} }, 0, 100, []int{-1, 101}},
			{"vowelMorphPct", func(v int) *TimbreShape { return &TimbreShape{VowelMorphPct: &v} }, 0, 100, []int{-1, 101}},
		}
		for _, tc := range cases {
			if err := tc.make(tc.minV).Validate(); err != nil {
				t.Errorf("%s min %d rejected: %v", tc.name, tc.minV, err)
			}
			if err := tc.make(tc.maxV).Validate(); err != nil {
				t.Errorf("%s max %d rejected: %v", tc.name, tc.maxV, err)
			}
			for _, badV := range tc.bad {
				err := tc.make(badV).Validate()
				if domCode(err) != ErrOutOfRange {
					t.Errorf("%s value %d: expected ErrOutOfRange, got %v", tc.name, badV, err)
				}
			}
		}
	})

	t.Run("FIX-AC2-02 explicit zero preserved in JSON and resolution", func(t *testing.T) {
		pt := PartTimbre{
			PresetID: "choir-aah",
			Shape: &TimbreShape{
				BrightnessPct:       intPtr(0),
				VibratoDepthCents:   intPtr(0),
				VibratoRateTenthsHz: intPtr(0),
				WarmthPct:           intPtr(0),
				VowelMorphPct:       intPtr(0),
			},
		}
		if pt.Shape.IsEmpty() {
			t.Fatal("expected shape with explicit 0s to be non-empty")
		}
		raw, err := json.Marshal(pt)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		s := string(raw)
		for _, key := range []string{
			`"brightnessPct":0`,
			`"vibratoDepthCents":0`,
			`"vibratoRateTenthsHz":0`,
			`"warmthPct":0`,
			`"vowelMorphPct":0`,
		} {
			if !strings.Contains(s, key) {
				t.Errorf("expected %s in JSON %s", key, s)
			}
		}
		resolved, err := ResolvePartTimbre(Part{Role: RoleSoprano, Timbre: &pt}, nil)
		if err != nil {
			t.Fatalf("ResolvePartTimbre: %v", err)
		}
		if resolved.BrightnessPct != 0 || resolved.VibratoDepthCents != 0 || resolved.VibratoRateTenthsHz != 0 ||
			resolved.WarmthPct != 0 || resolved.VowelMorphPct != 0 {
			t.Errorf("expected explicit zeros preserved, got %+v", resolved)
		}
		if resolved.AttackMs != 45 || resolved.ReleaseMs != 260 {
			t.Errorf("expected unset fields inherited from choir-aah, got A=%d R=%d", resolved.AttackMs, resolved.ReleaseMs)
		}
	})

	t.Run("FIX-AC2-03 empty shape normalization and equality", func(t *testing.T) {
		var nilShape *TimbreShape
		emptyShape := &TimbreShape{}
		if !emptyShape.IsEmpty() {
			t.Fatal("empty shape must report IsEmpty() == true")
		}
		if emptyShape.Normalize() != nil {
			t.Fatal("empty shape Normalize() must return nil")
		}
		if !nilShape.Equal(emptyShape) || !emptyShape.Equal(nilShape) {
			t.Fatal("nil and empty shape must be equal")
		}
		var decoded PartTimbre
		if err := json.Unmarshal([]byte(`{"presetId":"choir-aah","shape":{}}`), &decoded); err != nil {
			t.Fatalf("decode empty shape: %v", err)
		}
		if decoded.Normalize().Shape != nil {
			t.Fatal("Normalize must collapse decoded empty shape to nil")
		}
	})

	t.Run("FIX-AC2-04 explicit zero shape not equal to nil", func(t *testing.T) {
		var nilShape *TimbreShape
		zeroShape := &TimbreShape{VibratoDepthCents: intPtr(0)}
		if nilShape.Equal(zeroShape) || zeroShape.Equal(nilShape) {
			t.Fatal("explicit zero shape must not equal nil")
		}
		if zeroShape.IsEmpty() || zeroShape.Normalize() == nil {
			t.Fatal("explicit zero shape must remain non-empty after Normalize")
		}
	})
}

func TestBuiltinTimbreCatalogAndRoleDefaults(t *testing.T) {
	t.Run("FIX-AC3-01 and FIX-AC3-02 exact 14 presets and invariants", func(t *testing.T) {
		expected := []TimbrePresetSpec{
			{ID: "choir-aah", DisplayName: "Choir Aah", InstrumentFamily: "vocal", MIDIProgram: 53, BrightnessPct: 58, AttackMs: 45, ReleaseMs: 260, VibratoDepthCents: 12, VibratoRateTenthsHz: 52, WarmthPct: 62, VowelMorphPct: 67},
			{ID: "choir-ooh", DisplayName: "Choir Ooh", InstrumentFamily: "vocal", MIDIProgram: 54, BrightnessPct: 38, AttackMs: 65, ReleaseMs: 320, VibratoDepthCents: 10, VibratoRateTenthsHz: 48, WarmthPct: 78, VowelMorphPct: 33},
			{ID: "choir-eeh", DisplayName: "Choir Eeh", InstrumentFamily: "vocal", MIDIProgram: 53, BrightnessPct: 76, AttackMs: 35, ReleaseMs: 220, VibratoDepthCents: 14, VibratoRateTenthsHz: 55, WarmthPct: 42, VowelMorphPct: 100},
			{ID: "choir-hum", DisplayName: "Choir Hum", InstrumentFamily: "vocal", MIDIProgram: 53, BrightnessPct: 24, AttackMs: 85, ReleaseMs: 340, VibratoDepthCents: 6, VibratoRateTenthsHz: 45, WarmthPct: 86, VowelMorphPct: 0},
			{ID: "grand-piano", DisplayName: "Grand Piano", InstrumentFamily: "piano", MIDIProgram: 1, BrightnessPct: 68, AttackMs: 4, ReleaseMs: 380, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 48, VowelMorphPct: 0},
			{ID: "felt-piano", DisplayName: "Felt Piano", InstrumentFamily: "piano", MIDIProgram: 1, BrightnessPct: 32, AttackMs: 18, ReleaseMs: 520, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 82, VowelMorphPct: 0},
			{ID: "electric-piano", DisplayName: "Electric Piano", InstrumentFamily: "piano", MIDIProgram: 5, BrightnessPct: 55, AttackMs: 6, ReleaseMs: 420, VibratoDepthCents: 0, VibratoRateTenthsHz: 48, WarmthPct: 66, VowelMorphPct: 0},
			{ID: "bowed-strings", DisplayName: "Bowed Strings", InstrumentFamily: "strings", MIDIProgram: 49, BrightnessPct: 56, AttackMs: 75, ReleaseMs: 360, VibratoDepthCents: 14, VibratoRateTenthsHz: 54, WarmthPct: 72, VowelMorphPct: 0},
			{ID: "pizzicato-strings", DisplayName: "Pizzicato Strings", InstrumentFamily: "strings", MIDIProgram: 46, BrightnessPct: 64, AttackMs: 3, ReleaseMs: 140, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 50, VowelMorphPct: 0},
			{ID: "clarinet", DisplayName: "Clarinet", InstrumentFamily: "woodwind", MIDIProgram: 72, BrightnessPct: 48, AttackMs: 22, ReleaseMs: 130, VibratoDepthCents: 5, VibratoRateTenthsHz: 48, WarmthPct: 68, VowelMorphPct: 0},
			{ID: "flute", DisplayName: "Flute", InstrumentFamily: "woodwind", MIDIProgram: 74, BrightnessPct: 74, AttackMs: 28, ReleaseMs: 160, VibratoDepthCents: 12, VibratoRateTenthsHz: 52, WarmthPct: 38, VowelMorphPct: 0},
			{ID: "oboe", DisplayName: "Oboe", InstrumentFamily: "woodwind", MIDIProgram: 69, BrightnessPct: 78, AttackMs: 18, ReleaseMs: 120, VibratoDepthCents: 10, VibratoRateTenthsHz: 56, WarmthPct: 36, VowelMorphPct: 0},
			{ID: "french-horn", DisplayName: "French Horn", InstrumentFamily: "brass", MIDIProgram: 61, BrightnessPct: 46, AttackMs: 42, ReleaseMs: 240, VibratoDepthCents: 4, VibratoRateTenthsHz: 46, WarmthPct: 76, VowelMorphPct: 0},
			{ID: "pipe-organ", DisplayName: "Pipe Organ", InstrumentFamily: "organ", MIDIProgram: 20, BrightnessPct: 72, AttackMs: 12, ReleaseMs: 280, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 58, VowelMorphPct: 0},
		}

		got := BuiltinTimbrePresets()
		if len(got) != len(expected) {
			t.Fatalf("expected %d presets, got %d", len(expected), len(got))
		}
		validFamilies := map[string]bool{
			"vocal": true, "piano": true, "strings": true, "woodwind": true, "brass": true, "organ": true,
		}
		for i, want := range expected {
			if got[i] != want {
				t.Errorf("preset[%d] mismatch:\n got: %+v\nwant: %+v", i, got[i], want)
			}
			if !validFamilies[want.InstrumentFamily] {
				t.Errorf("invalid family %q on %s", want.InstrumentFamily, want.ID)
			}
			if want.MIDIProgram < 1 || want.MIDIProgram > 128 {
				t.Errorf("invalid MIDIProgram %d on %s", want.MIDIProgram, want.ID)
			}
			if want.VibratoDepthCents == 0 && (want.VibratoRateTenthsHz < 48 || want.VibratoRateTenthsHz > 50) {
				t.Errorf("straight-tone preset %s has VR=%d outside 48..50", want.ID, want.VibratoRateTenthsHz)
			}
			if _, ok := LookupBuiltinTimbre(want.ID); !ok {
				t.Errorf("LookupBuiltinTimbre(%q) returned false", want.ID)
			}
		}

		// Defensive copy check.
		got[0].DisplayName = "Mutated"
		if fresh := BuiltinTimbrePresets(); fresh[0].DisplayName != "Choir Aah" {
			t.Fatalf("catalog was mutated through returned slice: %q", fresh[0].DisplayName)
		}
		if _, ok := LookupBuiltinTimbre("unknown-id"); ok {
			t.Fatal("unknown-id should not match built-in catalog")
		}
		if _, ok := LookupBuiltinTimbre("custom:velvet-choir"); ok {
			t.Fatal("custom: id should not match built-in catalog")
		}
	})

	t.Run("FIX-AC3-03 12-role default mapping", func(t *testing.T) {
		cases := map[PartRole]TimbrePresetID{
			RoleSoprano:  "choir-aah",
			RoleAlto:     "choir-aah",
			RoleTenor:    "choir-aah",
			RoleBass:     "choir-aah",
			RoleMelody:   "choir-aah",
			RolePiano:    "grand-piano",
			RoleViolin:   "bowed-strings",
			RoleViola:    "bowed-strings",
			RoleCello:    "bowed-strings",
			RoleClarinet: "clarinet",
			RoleHorn:     "french-horn",
			RoleOrgan:    "pipe-organ",
			"":           "choir-aah",
			"kazoo":      "choir-aah",
		}
		for role, want := range cases {
			if got := DefaultTimbrePresetForRole(role); got != want {
				t.Errorf("DefaultTimbrePresetForRole(%q) = %q, want %q", role, got, want)
			}
		}
	})
}

func TestResolvePartTimbrePrecedence(t *testing.T) {
	t.Run("FIX-AC4-01 layer 1 role default", func(t *testing.T) {
		got, err := ResolvePartTimbre(Part{Role: RolePiano}, nil)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		want := ResolvedTimbre{
			PresetID: "grand-piano", BasePresetID: "grand-piano",
			InstrumentFamily: "piano", MIDIProgram: 1,
			BrightnessPct: 68, AttackMs: 4, ReleaseMs: 380,
			VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 48, VowelMorphPct: 0,
		}
		if got != want {
			t.Fatalf("got %+v, want %+v", got, want)
		}
	})

	t.Run("FIX-AC4-02 layer 1 + layer 3 built-in override", func(t *testing.T) {
		part := Part{
			Role: RoleSoprano,
			Timbre: &PartTimbre{
				PresetID: "choir-ooh",
				Shape: &TimbreShape{
					BrightnessPct: intPtr(72), AttackMs: intPtr(35), ReleaseMs: intPtr(220),
					VibratoDepthCents: intPtr(18), VibratoRateTenthsHz: intPtr(55),
					WarmthPct: intPtr(60), VowelMorphPct: intPtr(80),
				},
			},
		}
		got, err := ResolvePartTimbre(part, nil)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		want := ResolvedTimbre{
			PresetID: "choir-ooh", BasePresetID: "choir-ooh",
			InstrumentFamily: "vocal", MIDIProgram: 54,
			BrightnessPct: 72, AttackMs: 35, ReleaseMs: 220,
			VibratoDepthCents: 18, VibratoRateTenthsHz: 55, WarmthPct: 60, VowelMorphPct: 80,
		}
		if got != want {
			t.Fatalf("got %+v, want %+v", got, want)
		}
	})

	t.Run("FIX-AC4-03 full 3-layer merge with explicit zeros", func(t *testing.T) {
		customs := []CustomTimbrePreset{{
			ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah",
			Shape: &TimbreShape{
				BrightnessPct: intPtr(40), WarmthPct: intPtr(85),
				VowelMorphPct: intPtr(30), VibratoDepthCents: intPtr(0),
			},
		}}
		part := Part{
			Role: RoleSoprano,
			Timbre: &PartTimbre{
				PresetID: "custom:velvet-choir",
				Shape:    &TimbreShape{BrightnessPct: intPtr(0), WarmthPct: intPtr(90)},
			},
		}
		got, err := ResolvePartTimbre(part, customs)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		want := ResolvedTimbre{
			PresetID: "custom:velvet-choir", BasePresetID: "choir-aah",
			InstrumentFamily: "vocal", MIDIProgram: 53,
			BrightnessPct: 0, AttackMs: 45, ReleaseMs: 260,
			VibratoDepthCents: 0, VibratoRateTenthsHz: 52, WarmthPct: 90, VowelMorphPct: 30,
		}
		if got != want {
			t.Fatalf("got %+v, want %+v", got, want)
		}
	})

	t.Run("FIX-AC4-04 unknown, dangling, and chained custom refs rejected", func(t *testing.T) {
		cases := []struct {
			part    Part
			customs []CustomTimbrePreset
		}{
			{Part{Timbre: &PartTimbre{PresetID: "nonexistent-synth"}}, nil},
			{Part{Timbre: &PartTimbre{PresetID: "custom:missing-id"}}, nil},
			{
				Part{Timbre: &PartTimbre{PresetID: "custom:bad-base"}},
				[]CustomTimbrePreset{{ID: "bad-base", Name: "Bad", BasePresetID: "custom:other"}},
			},
		}
		for i, tc := range cases {
			if _, err := ResolvePartTimbre(tc.part, tc.customs); domCode(err) != ErrInvalidScore {
				t.Errorf("case %d: expected ErrInvalidScore, got %v", i, err)
			}
		}
	})
}

func TestCustomTimbrePresetValidation(t *testing.T) {
	t.Run("FIX-AC7-01 ASCII slug grammar", func(t *testing.T) {
		valid := []string{"a", "velvet-choir-2", "a" + strings.Repeat("b", 39)}
		for _, id := range valid {
			cp := CustomTimbrePreset{ID: id, Name: "Valid", BasePresetID: "choir-aah"}
			if err := cp.Validate(); err != nil {
				t.Errorf("expected id %q valid, got %v", id, err)
			}
		}
		invalid := []string{"", "-velvet", "Velvet", "velvet_choir", "velvet choir", "café-1", strings.Repeat("a", 41)}
		for _, id := range invalid {
			cp := CustomTimbrePreset{ID: id, Name: "Invalid", BasePresetID: "choir-aah"}
			if err := cp.Validate(); domCode(err) != ErrInvalidScore {
				t.Errorf("expected id %q rejected with ErrInvalidScore, got %v", id, err)
			}
		}
	})

	t.Run("FIX-AC7-02 trimmed rune count 1..80", func(t *testing.T) {
		invalid := []string{"", "   \t\n  ", strings.Repeat("a", 81)}
		for _, name := range invalid {
			cp := CustomTimbrePreset{ID: "ok", Name: name, BasePresetID: "choir-aah"}
			if err := cp.Validate(); domCode(err) != ErrInvalidScore {
				t.Errorf("expected name %q rejected with ErrInvalidScore, got %v", name, err)
			}
		}
		valid := []string{strings.Repeat("é", 80), "  " + strings.Repeat("a", 80) + "  "}
		for _, name := range valid {
			cp := CustomTimbrePreset{ID: "ok", Name: name, BasePresetID: "choir-aah"}
			if err := cp.Validate(); err != nil {
				t.Errorf("expected name valid, got %v", err)
			}
		}
	})

	t.Run("FIX-AC7-03 basePresetId must be built-in", func(t *testing.T) {
		for _, base := range []TimbrePresetID{"custom:other", "unknown-preset", ""} {
			cp := CustomTimbrePreset{ID: "ok", Name: "Ok", BasePresetID: base}
			if err := cp.Validate(); domCode(err) != ErrInvalidScore {
				t.Errorf("expected basePresetId %q rejected with ErrInvalidScore, got %v", base, err)
			}
		}
		cp := CustomTimbrePreset{ID: "ok", Name: "Ok", BasePresetID: "choir-aah"}
		if err := cp.Validate(); err != nil {
			t.Fatalf("expected valid basePresetId, got %v", err)
		}
	})
}

func TestTimbrePresetIDValidate(t *testing.T) {
	if err := TimbrePresetID("choir-aah").Validate(); err != nil {
		t.Errorf("built-in should pass: %v", err)
	}
	if err := TimbrePresetID("custom:velvet-choir").Validate(); err != nil {
		t.Errorf("valid custom ref should pass: %v", err)
	}
	for _, bad := range []TimbrePresetID{"", "unknown", "custom:", "custom:BadID"} {
		if err := bad.Validate(); domCode(err) != ErrInvalidScore {
			t.Errorf("expected %q rejected with ErrInvalidScore, got %v", bad, err)
		}
	}
}

func TestTimbreJSONAndLegacyCompatibility(t *testing.T) {
	t.Run("FIX-AC1-01 omit empty timbre fields", func(t *testing.T) {
		s, err := NewPreset(PresetSATBChoir, Config{Measures: 2})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		raw, err := EncodeJSON(s)
		if err != nil {
			t.Fatalf("EncodeJSON: %v", err)
		}
		if strings.Contains(string(raw), `"customTimbres"`) || strings.Contains(string(raw), `"timbre"`) {
			t.Fatalf("expected timbre keys omitted when nil: %s", raw)
		}
		s.CustomTimbres = []CustomTimbrePreset{}
		cloned := s.Clone()
		raw2, err := EncodeJSON(cloned)
		if err != nil {
			t.Fatalf("EncodeJSON cloned: %v", err)
		}
		if strings.Contains(string(raw2), `"customTimbres"`) {
			t.Fatalf("expected empty customTimbres normalized to nil and omitted: %s", raw2)
		}
	})

	t.Run("FIX-AC1-02 populated round-trip preserves explicit zero", func(t *testing.T) {
		s, err := NewPreset(PresetSATBChoir, Config{Measures: 2})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		s.CustomTimbres = []CustomTimbrePreset{{
			ID:           "velvet-choir",
			Name:         "Velvet Choir",
			BasePresetID: "choir-aah",
			Shape: &TimbreShape{
				BrightnessPct: intPtr(40),
				WarmthPct:     intPtr(85),
				VowelMorphPct: intPtr(30),
			},
		}}
		s.Parts[0].Timbre = &PartTimbre{
			PresetID: "custom:velvet-choir",
			Shape: &TimbreShape{
				VibratoDepthCents: intPtr(0),
				AttackMs:          intPtr(35),
			},
		}
		raw, err := EncodeJSON(s)
		if err != nil {
			t.Fatalf("EncodeJSON: %v", err)
		}
		if !strings.Contains(strings.ReplaceAll(string(raw), " ", ""), `"vibratoDepthCents":0`) {
			t.Fatalf("expected explicit zero preserved in JSON: %s", raw)
		}
		roundTrip, err := DecodeJSON(raw)
		if err != nil {
			t.Fatalf("DecodeJSON: %v", err)
		}
		if !customTimbresEqual(roundTrip.CustomTimbres, s.CustomTimbres) {
			t.Fatalf("customTimbres mismatch after round-trip")
		}
		if !roundTrip.Parts[0].Timbre.Equal(s.Parts[0].Timbre) {
			t.Fatalf("part timbre mismatch after round-trip")
		}
	})

	t.Run("FIX-AC1-03 JW1 rehearsal link backward compatibility", func(t *testing.T) {
		s, err := NewPreset(PresetSATBChoir, Config{Measures: 2})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		enc, err := (RehearsalLinkCodec{}).Encode(s, RehearsalLinkParams{})
		if err != nil {
			t.Fatalf("Encode rehearsal link: %v", err)
		}
		dec, err := (RehearsalLinkCodec{}).Decode(enc.Hash)
		if err != nil {
			t.Fatalf("Decode rehearsal link: %v", err)
		}
		if dec.Score.CustomTimbres != nil || dec.Score.Parts[0].Timbre != nil {
			t.Fatalf("expected legacy JW1 decode to have nil timbre fields")
		}
	})
}

func TestTimbreSpecAndUniqueIDIndependence(t *testing.T) {
	t.Run("FIX-AC7-04 Part.Validate vs TimbreSpec split", func(t *testing.T) {
		s, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		// Part.Validate accepts syntactically valid custom:<id>.
		s.Parts[0].Timbre = &PartTimbre{PresetID: "custom:velvet-choir"}
		if err := s.Parts[0].Validate(); err != nil {
			t.Fatalf("Part.Validate should accept syntactically valid custom ref: %v", err)
		}
		// Score.Validate (TimbreSpec) rejects missing custom:<id>.
		if err := s.Validate(); domCode(err) != ErrInvalidScore {
			t.Fatalf("expected ErrInvalidScore for dangling custom ref, got %v", err)
		}
		// Duplicate custom IDs rejected.
		s.CustomTimbres = []CustomTimbrePreset{
			{ID: "velvet-choir", Name: "One", BasePresetID: "choir-aah"},
			{ID: "velvet-choir", Name: "Two", BasePresetID: "choir-ooh"},
		}
		if err := s.Validate(); domCode(err) != ErrInvalidScore {
			t.Fatalf("expected ErrInvalidScore for duplicate custom id, got %v", err)
		}
	})

	t.Run("FIX-AC7-05 UniqueIDSpec ignores custom slug", func(t *testing.T) {
		s, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		s.CustomTimbres = []CustomTimbrePreset{
			{ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah"},
		}
		if err := s.Validate(); err != nil {
			t.Fatalf("expected non-numeric custom slug accepted by UniqueIDSpec: %v", err)
		}
	})
}

func TestTimbreCloneAndPatchOrdering(t *testing.T) {
	t.Run("FIX-AC8-02 clone isolation", func(t *testing.T) {
		s, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		s.CustomTimbres = []CustomTimbrePreset{{
			ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah",
			Shape: &TimbreShape{BrightnessPct: intPtr(40)},
		}}
		s.Parts[0].Timbre = &PartTimbre{
			PresetID: "custom:velvet-choir",
			Shape:    &TimbreShape{AttackMs: intPtr(35)},
		}
		cp := s.Clone()
		cp.CustomTimbres[0].Name = "Changed"
		*cp.CustomTimbres[0].Shape.BrightnessPct = 99
		*cp.Parts[0].Timbre.Shape.AttackMs = 250

		if s.CustomTimbres[0].Name != "Velvet Choir" || *s.CustomTimbres[0].Shape.BrightnessPct != 40 {
			t.Fatalf("original custom timbre mutated through clone: %+v", s.CustomTimbres[0])
		}
		if *s.Parts[0].Timbre.Shape.AttackMs != 35 {
			t.Fatalf("original part timbre mutated through clone: %+v", s.Parts[0].Timbre)
		}
	})

	t.Run("FIX-AC8-03 cloneScoreShallow preserves and isolates timbres", func(t *testing.T) {
		s, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		s.CustomTimbres = []CustomTimbrePreset{{
			ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah",
			Shape: &TimbreShape{WarmthPct: intPtr(70)},
		}}
		s.Parts[0].Timbre = &PartTimbre{
			PresetID: "custom:velvet-choir",
			Shape:    &TimbreShape{BrightnessPct: intPtr(55)},
		}
		shallow := cloneScoreShallow(s)
		*shallow.CustomTimbres[0].Shape.WarmthPct = 10
		*shallow.Parts[0].Timbre.Shape.BrightnessPct = 12
		if *s.CustomTimbres[0].Shape.WarmthPct != 70 || *s.Parts[0].Timbre.Shape.BrightnessPct != 55 {
			t.Fatalf("cloneScoreShallow aliased timbre pointers")
		}
	})

	t.Run("FIX-AC8-04 Patch restores CustomTimbres even when StructureChanged is true", func(t *testing.T) {
		before, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
		if err != nil {
			t.Fatalf("NewPreset: %v", err)
		}
		before.CustomTimbres = []CustomTimbrePreset{{
			ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah",
		}}
		after := before.Clone()
		after.CustomTimbres = nil
		p := buildStructuralPatch(before, after)
		if !p.CustomTimbresChanged || !p.StructureChanged {
			t.Fatalf("expected both CustomTimbresChanged and StructureChanged true")
		}
		reverted := p.ApplyReverse(after)
		if !customTimbresEqual(reverted.CustomTimbres, before.CustomTimbres) {
			t.Fatalf("ApplyReverse dropped CustomTimbres restoration")
		}
		reapplied := p.ApplyForward(before)
		if reapplied.CustomTimbres != nil {
			t.Fatalf("ApplyForward dropped CustomTimbres removal")
		}
	})
}
