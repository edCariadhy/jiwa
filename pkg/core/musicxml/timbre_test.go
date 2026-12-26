package musicxml

import (
	"bytes"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func intPtr(v int) *int { return &v }

func TestMIDIProgramToTimbreMapping(t *testing.T) {
	tests := []struct {
		prog   int
		want   score.TimbrePresetID
		wantOK bool
	}{
		{0, "", false},
		{1, "", false}, // mandatory DAW placeholder guard
		{2, "grand-piano", true},
		{3, "grand-piano", true},
		{4, "grand-piano", true},
		{5, "electric-piano", true},
		{6, "electric-piano", true},
		{7, "", false},
		{16, "", false},
		{17, "pipe-organ", true},
		{18, "pipe-organ", true},
		{19, "pipe-organ", true},
		{20, "pipe-organ", true},
		{21, "pipe-organ", true},
		{22, "", false},
		{25, "", false}, // acoustic guitar (unmapped)
		{40, "", false},
		{41, "bowed-strings", true},
		{42, "bowed-strings", true},
		{43, "bowed-strings", true},
		{44, "bowed-strings", true},
		{45, "", false},
		{46, "pizzicato-strings", true},
		{47, "", false},
		{49, "bowed-strings", true},
		{50, "bowed-strings", true},
		{51, "bowed-strings", true},
		{52, "bowed-strings", true},
		{53, "choir-aah", true},
		{54, "choir-ooh", true},
		{55, "choir-aah", true},
		{56, "", false},
		{61, "french-horn", true},
		{62, "", false},
		{69, "oboe", true},
		{70, "oboe", true},
		{71, "", false},
		{72, "clarinet", true},
		{73, "flute", true},
		{74, "flute", true},
		{75, "flute", true},
		{76, "flute", true},
		{77, "", false},
		{128, "", false},
	}
	for _, tc := range tests {
		got, ok := mapMIDIProgramToTimbre(tc.prog)
		if ok != tc.wantOK || got != tc.want {
			t.Errorf("mapMIDIProgramToTimbre(%d) = (%q, %v), want (%q, %v)", tc.prog, got, ok, tc.want, tc.wantOK)
		}
	}
}

func TestIdentificationWriteCombinations(t *testing.T) {
	codec := timbreMetadataCodec{}

	t.Run("empty composer and no timbre omits identification", func(t *testing.T) {
		s := &score.Score{
			Parts: []score.Part{{Role: score.RoleSoprano}},
		}
		var buf bytes.Buffer
		if err := codec.writeIdentification(&buf, s); err != nil {
			t.Fatalf("writeIdentification error: %v", err)
		}
		if buf.Len() != 0 {
			t.Fatalf("expected empty output, got %q", buf.String())
		}
	})

	t.Run("composer only keeps single-line format", func(t *testing.T) {
		s := &score.Score{
			Metadata: score.Metadata{Composer: "W. H. Monk"},
			Parts:    []score.Part{{Role: score.RoleSoprano}},
		}
		var buf bytes.Buffer
		if err := codec.writeIdentification(&buf, s); err != nil {
			t.Fatalf("writeIdentification error: %v", err)
		}
		want := "  <identification><creator type=\"composer\">W. H. Monk</creator></identification>\n"
		if buf.String() != want {
			t.Fatalf("got %q, want %q", buf.String(), want)
		}
	})

	t.Run("timbre only omits creator element", func(t *testing.T) {
		s := &score.Score{
			Parts: []score.Part{{Role: score.RoleSoprano, Timbre: &score.PartTimbre{PresetID: "flute"}}},
		}
		var buf bytes.Buffer
		if err := codec.writeIdentification(&buf, s); err != nil {
			t.Fatalf("writeIdentification error: %v", err)
		}
		got := buf.String()
		if strings.Count(got, "<identification>") != 1 {
			t.Fatalf("expected 1 <identification>, got:\n%s", got)
		}
		if strings.Contains(got, "<creator") {
			t.Fatalf("expected no <creator>, got:\n%s", got)
		}
		if !strings.Contains(got, `name="jiwa:timbre:part:P1"`) {
			t.Fatalf("expected P1 timbre field, got:\n%s", got)
		}
	})

	t.Run("combined composer custom and part timbres deterministic and escaped", func(t *testing.T) {
		s := &score.Score{
			Metadata: score.Metadata{Composer: "J.S. Bach"},
			CustomTimbres: []score.CustomTimbrePreset{{
				ID:           "warm-reed",
				Name:         "  Warm & Reed <1>  ",
				BasePresetID: "oboe",
				Shape:        &score.TimbreShape{WarmthPct: intPtr(90)},
			}},
			Parts: []score.Part{
				{Role: score.RoleSoprano, Timbre: &score.PartTimbre{PresetID: "custom:warm-reed", Shape: &score.TimbreShape{}}},
				{Role: score.RoleAlto, Timbre: nil},
				{Role: score.RoleTenor, Timbre: &score.PartTimbre{PresetID: "flute", Shape: &score.TimbreShape{VibratoDepthCents: intPtr(0)}}},
			},
		}
		var buf1, buf2 bytes.Buffer
		if err := codec.writeIdentification(&buf1, s); err != nil {
			t.Fatalf("first writeIdentification error: %v", err)
		}
		if err := codec.writeIdentification(&buf2, s); err != nil {
			t.Fatalf("second writeIdentification error: %v", err)
		}
		if !bytes.Equal(buf1.Bytes(), buf2.Bytes()) {
			t.Fatalf("non-deterministic output:\n%s\nvs\n%s", buf1.String(), buf2.String())
		}
		got := buf1.String()
		if strings.Count(got, "<identification>") != 1 {
			t.Fatalf("expected 1 <identification>, got:\n%s", got)
		}
		creatorIdx := strings.Index(got, `<creator type="composer">J.S. Bach</creator>`)
		miscIdx := strings.Index(got, "<miscellaneous>")
		if creatorIdx < 0 || miscIdx < 0 || creatorIdx >= miscIdx {
			t.Fatalf("expected <creator> before <miscellaneous>, got:\n%s", got)
		}
		customIdx := strings.Index(got, `name="jiwa:timbre:custom"`)
		p1Idx := strings.Index(got, `name="jiwa:timbre:part:P1"`)
		p3Idx := strings.Index(got, `name="jiwa:timbre:part:P3"`)
		if customIdx < 0 || p1Idx < 0 || p3Idx < 0 || !(customIdx < p1Idx && p1Idx < p3Idx) {
			t.Fatalf("wrong field order, got:\n%s", got)
		}
		if strings.Contains(got, `name="jiwa:timbre:part:P2"`) {
			t.Fatalf("expected nil P2 omitted, got:\n%s", got)
		}
		if !strings.Contains(got, "Warm &amp; Reed &lt;1&gt;") {
			t.Fatalf("expected XML-escaped custom name, got:\n%s", got)
		}
		if !strings.Contains(got, "&#34;vibratoDepthCents&#34;:0") {
			t.Fatalf("expected explicit 0 preserved, got:\n%s", got)
		}
		if strings.Contains(got, "&#34;shape&#34;:{}") {
			t.Fatalf("expected empty shape normalized away on P1, got:\n%s", got)
		}
	})
}

func TestTimbreMetadataParseAndResolve(t *testing.T) {
	codec := timbreMetadataCodec{}

	t.Run("nil identification yields empty table and nil custom slice", func(t *testing.T) {
		tbl := codec.parseIdentification(nil)
		if tbl.CustomTimbres() != nil {
			t.Fatalf("expected nil CustomTimbres, got %+v", tbl.CustomTimbres())
		}
		if pt := tbl.ResolvePart("P1", xmlScorePart{}); pt != nil {
			t.Fatalf("expected nil PartTimbre, got %+v", pt)
		}
	})

	t.Run("custom-first ordering even when part field precedes custom field", func(t *testing.T) {
		ident := &xmlIdentification{
			Miscellaneous: &xmlMiscellaneous{
				Fields: []xmlMiscellaneousField{
					{Name: "jiwa:timbre:part:P1", Text: `{"presetId":"custom:velvet","shape":{"vibratoDepthCents":0}}`},
					{Name: "jiwa:timbre:custom", Text: `[{"id":"velvet","name":"Velvet","basePresetId":"choir-aah","shape":{"warmthPct":80}}]`},
				},
			},
		}
		tbl := codec.parseIdentification(ident)
		custom := tbl.CustomTimbres()
		if len(custom) != 1 || custom[0].ID != "velvet" {
			t.Fatalf("unexpected custom timbres: %+v", custom)
		}
		pt := tbl.ResolvePart("P1", xmlScorePart{
			MidiInstruments: []xmlMidiInstrument{{MidiProgram: 74}},
		})
		if pt == nil || pt.PresetID != "custom:velvet" || pt.Shape == nil || pt.Shape.VibratoDepthCents == nil || *pt.Shape.VibratoDepthCents != 0 {
			t.Fatalf("unexpected resolved P1 timbre: %+v", pt)
		}
		// Verify clone isolation.
		*pt.Shape.VibratoDepthCents = 42
		ptAgain := tbl.ResolvePart("P1", xmlScorePart{})
		if *ptAgain.Shape.VibratoDepthCents != 0 {
			t.Fatalf("ResolvePart did not return cloned pointer")
		}
	})

	t.Run("duplicate custom ID first valid entry wins", func(t *testing.T) {
		ident := &xmlIdentification{
			Miscellaneous: &xmlMiscellaneous{
				Fields: []xmlMiscellaneousField{
					{Name: "jiwa:timbre:custom", Text: `[
						{"id":"dup","name":"","basePresetId":"clarinet"},
						{"id":"dup","name":"First Valid","basePresetId":"oboe"},
						{"id":"dup","name":"Second Valid","basePresetId":"flute"}
					]`},
				},
			},
		}
		tbl := codec.parseIdentification(ident)
		custom := tbl.CustomTimbres()
		if len(custom) != 1 || custom[0].BasePresetID != "oboe" || custom[0].Name != "First Valid" {
			t.Fatalf("expected first valid custom preset (oboe), got %+v", custom)
		}
	})

	t.Run("malformed JSON, out-of-range shaping, unknown preset, and dangling ref fall back", func(t *testing.T) {
		ident := &xmlIdentification{
			Miscellaneous: &xmlMiscellaneous{
				Fields: []xmlMiscellaneousField{
					{Name: "jiwa:timbre:custom", Text: `{not-json`},
					{Name: "jiwa:timbre:part:P1", Text: `{"presetId":"custom:foo"}`},
					{Name: "jiwa:timbre:part:P2", Text: `{broken`},
					{Name: "jiwa:timbre:part:P3", Text: `{"presetId":"flute","shape":{"brightnessPct":150}}`},
					{Name: "jiwa:timbre:part:P4", Text: `{"presetId":"kazoo-supreme"}`},
				},
			},
		}
		tbl := codec.parseIdentification(ident)
		if tbl.CustomTimbres() != nil {
			t.Fatalf("expected nil custom timbres on bad JSON, got %+v", tbl.CustomTimbres())
		}
		if got := tbl.ResolvePart("P1", xmlScorePart{MidiInstruments: []xmlMidiInstrument{{MidiProgram: 74}}}); got == nil || got.PresetID != "flute" {
			t.Fatalf("P1 expected Tier-2 flute fallback, got %+v", got)
		}
		if got := tbl.ResolvePart("P2", xmlScorePart{MidiInstruments: []xmlMidiInstrument{{MidiProgram: 5}}}); got == nil || got.PresetID != "electric-piano" {
			t.Fatalf("P2 expected Tier-2 electric-piano fallback, got %+v", got)
		}
		if got := tbl.ResolvePart("P3", xmlScorePart{}); got != nil {
			t.Fatalf("P3 expected nil fallback, got %+v", got)
		}
		if got := tbl.ResolvePart("P4", xmlScorePart{MidiInstruments: []xmlMidiInstrument{{MidiProgram: 1}}}); got != nil {
			t.Fatalf("P4 expected nil (DAW prog=1 guard), got %+v", got)
		}
	})
}

func makeTestScoreWithParts(parts []score.Part, custom []score.CustomTimbrePreset, composer string) *score.Score {
	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      score.Metadata{Title: "Timbre Test", Composer: composer},
		CustomTimbres: custom,
		MeasureMap: []score.MeasureMeta{
			{
				MeasureID:     "m_1",
				Index:         0,
				KeySignature:  &note.KeySignature{Fifths: 0, Mode: "major"},
				TimeSignature: &measure.TimeSignature{Beats: 4, BeatType: 4},
				Tempo:         &score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 100},
			},
		},
		Spans: []score.Span{},
	}
	for _, p := range parts {
		staffCount := 1
		if p.Role == score.RolePiano {
			staffCount = 2
		}
		if p.PartID == "" {
			p.PartID = s.MintID(score.PrefixPart)
		}
		p.Staves = make([]score.Staff, staffCount)
		for sIdx := 0; sIdx < staffCount; sIdx++ {
			ev := note.NewNote(string(s.MintID(score.PrefixEvent)), measure.MustFraction(1, 1), note.Pitch{Step: note.StepC, Octave: 4})
			p.Staves[sIdx] = score.Staff{
				StaffID: s.MintID(score.PrefixStaff),
				Clef:    defaultClefForRole(p.Role),
				Measures: []score.Measure{{
					MeasureID: "m_1",
					Voices: []note.Voice{{
						VoiceID: string(s.MintID(score.PrefixVoice)),
						Events:  []note.Event{ev},
					}},
				}},
			}
		}
		s.Parts = append(s.Parts, p)
	}
	return s
}

func assertNoUnsupportedWarnings(t *testing.T, warnings []Warning) {
	t.Helper()
	for _, w := range warnings {
		if w.Code == WarnUnsupportedElement {
			t.Fatalf("unexpected WarnUnsupportedElement: %+v", w)
		}
	}
}

func TestTimbreExportInstrumentsAndIdentification(t *testing.T) {
	codec := MusicXMLCodec{}

	t.Run("FIX-AC4-01 explicit timbre emits resolved midi-program and keeps instrument-sound", func(t *testing.T) {
		s := makeTestScoreWithParts([]score.Part{
			{Name: "Soprano", Role: score.RoleSoprano, Timbre: &score.PartTimbre{PresetID: "flute"}},
			{Name: "Alto", Role: score.RoleAlto, Timbre: &score.PartTimbre{PresetID: "choir-ooh"}},
			{Name: "Tenor", Role: score.RoleTenor, Timbre: &score.PartTimbre{PresetID: "electric-piano"}},
			{Name: "Bass", Role: score.RoleBass, Timbre: &score.PartTimbre{PresetID: "pizzicato-strings"}},
		}, nil, "Composer")

		raw, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export error: %v", err)
		}
		xmlStr := string(raw)
		for _, want := range []string{
			"<instrument-sound>voice.soprano</instrument-sound>",
			"<midi-program>74</midi-program>",
			"<instrument-sound>voice.alto</instrument-sound>",
			"<midi-program>54</midi-program>",
			"<instrument-sound>voice.tenor</instrument-sound>",
			"<midi-program>5</midi-program>",
			"<instrument-sound>voice.bass</instrument-sound>",
			"<midi-program>46</midi-program>",
		} {
			if !strings.Contains(xmlStr, want) {
				t.Errorf("missing %s in exported XML:\n%s", want, xmlStr)
			}
		}

		rt, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("Import error: %v", err)
		}
		assertNoUnsupportedWarnings(t, rt.Warnings)
		wantRoles := []score.PartRole{score.RoleSoprano, score.RoleAlto, score.RoleTenor, score.RoleBass}
		for i, wr := range wantRoles {
			if rt.Score.Parts[i].Role != wr {
				t.Errorf("part %d role = %q, want %q", i, rt.Score.Parts[i].Role, wr)
			}
		}
	})

	t.Run("FIX-AC4-02 RoleMelody with explicit timbre omits instrument-sound", func(t *testing.T) {
		s := makeTestScoreWithParts([]score.Part{
			{Name: "Part 1", Role: score.RoleMelody, Timbre: &score.PartTimbre{PresetID: "flute"}},
		}, nil, "")

		raw, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export error: %v", err)
		}
		xmlStr := string(raw)
		if !strings.Contains(xmlStr, `<score-instrument id="P1-I1">`) ||
			!strings.Contains(xmlStr, "<instrument-name>Melody</instrument-name>") ||
			!strings.Contains(xmlStr, "<midi-program>74</midi-program>") {
			t.Fatalf("missing expected melody instrument metadata:\n%s", xmlStr)
		}
		if strings.Contains(xmlStr, "<instrument-sound>") {
			t.Fatalf("RoleMelody must omit <instrument-sound>, got:\n%s", xmlStr)
		}
	})

	t.Run("FIX-AC4-03 untimbred strings preserve 41/42/43 and melody omitted", func(t *testing.T) {
		s := makeTestScoreWithParts([]score.Part{
			{Name: "Part 1", Role: score.RoleViolin},
			{Name: "Part 2", Role: score.RoleViola},
			{Name: "Part 3", Role: score.RoleCello},
			{Name: "Part 4", Role: score.RoleMelody},
		}, nil, "")

		raw, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export error: %v", err)
		}
		xmlStr := string(raw)
		if strings.Count(xmlStr, "<score-instrument ") != 3 || strings.Count(xmlStr, "<midi-instrument ") != 3 {
			t.Fatalf("expected 3 instrument blocks (melody omitted), got:\n%s", xmlStr)
		}
		for _, want := range []string{"<midi-program>41</midi-program>", "<midi-program>42</midi-program>", "<midi-program>43</midi-program>"} {
			if !strings.Contains(xmlStr, want) {
				t.Errorf("missing %s", want)
			}
		}
		if strings.Contains(xmlStr, "<identification>") || strings.Contains(xmlStr, "<miscellaneous>") {
			t.Fatalf("FIX-AC5-02 expected no <identification> or <miscellaneous>:\n%s", xmlStr)
		}
	})

	t.Run("FIX-AC5-01 and FIX-AC5-04 combined export determinism", func(t *testing.T) {
		s := makeTestScoreWithParts([]score.Part{
			{Name: "Soprano", Role: score.RoleSoprano, Timbre: &score.PartTimbre{PresetID: "custom:warm-reed"}},
			{Name: "Alto", Role: score.RoleAlto},
			{Name: "Tenor", Role: score.RoleTenor, Timbre: &score.PartTimbre{PresetID: "flute", Shape: &score.TimbreShape{VibratoDepthCents: intPtr(0)}}},
		}, []score.CustomTimbrePreset{{
			ID:           "warm-reed",
			Name:         "Warm & Reed <1>",
			BasePresetID: "oboe",
			Shape:        &score.TimbreShape{WarmthPct: intPtr(90)},
		}}, "J.S. Bach")

		raw1, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export 1 error: %v", err)
		}
		raw2, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export 2 error: %v", err)
		}
		if !bytes.Equal(raw1, raw2) {
			t.Fatalf("non-deterministic Export output")
		}
		xmlStr := string(raw1)
		if strings.Count(xmlStr, "<identification>") != 1 {
			t.Fatalf("expected exactly 1 <identification>, got:\n%s", xmlStr)
		}
		if !strings.Contains(xmlStr, "Warm &amp; Reed &lt;1&gt;") {
			t.Fatalf("expected XML-escaped custom name, got:\n%s", xmlStr)
		}
		customIdx := strings.Index(xmlStr, `name="jiwa:timbre:custom"`)
		p1Idx := strings.Index(xmlStr, `name="jiwa:timbre:part:P1"`)
		p3Idx := strings.Index(xmlStr, `name="jiwa:timbre:part:P3"`)
		if !(customIdx > 0 && p1Idx > customIdx && p3Idx > p1Idx) {
			t.Fatalf("wrong field order in exported XML:\n%s", xmlStr)
		}
		if strings.Contains(xmlStr, `name="jiwa:timbre:part:P2"`) {
			t.Fatalf("expected P2 omitted when Timbre == nil")
		}
	})
}

func TestTimbreRoundTripEndToEnd(t *testing.T) {
	codec := MusicXMLCodec{}

	t.Run("FIX-AC6-01 and FIX-AC6-03 full round-trip with custom preset, sparse shape, explicit 0, and re-minted PartIDs", func(t *testing.T) {
		s := makeTestScoreWithParts([]score.Part{
			{
				PartID: "p_9001", Name: "Soprano", Role: score.RoleSoprano,
				Timbre: &score.PartTimbre{PresetID: "custom:velvet-choir", Shape: &score.TimbreShape{AttackMs: intPtr(35), VibratoDepthCents: intPtr(0)}},
			},
			{PartID: "p_9002", Name: "Alto", Role: score.RoleAlto, Timbre: &score.PartTimbre{PresetID: "felt-piano"}},
			{
				PartID: "p_9003", Name: "Tenor", Role: score.RoleTenor,
				Timbre: &score.PartTimbre{PresetID: "choir-eeh", Shape: &score.TimbreShape{VowelMorphPct: intPtr(12)}},
			},
			{PartID: "p_9004", Name: "Bass", Role: score.RoleBass, Timbre: &score.PartTimbre{PresetID: "choir-hum"}},
		}, []score.CustomTimbrePreset{{
			ID:           "velvet-choir",
			Name:         "Velvet Choir",
			BasePresetID: "choir-aah",
			Shape:        &score.TimbreShape{BrightnessPct: intPtr(40), VibratoDepthCents: intPtr(0), WarmthPct: intPtr(85)},
		}}, "Tester")
		s.NextID = 9005

		raw, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export error: %v", err)
		}
		rt, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("Import error: %v", err)
		}
		assertNoUnsupportedWarnings(t, rt.Warnings)
		if err := rt.Score.Validate(); err != nil {
			t.Fatalf("re-imported score failed Validate: %v", err)
		}
		if len(rt.Score.CustomTimbres) != 1 || !rt.Score.CustomTimbres[0].Equal(s.CustomTimbres[0]) {
			t.Fatalf("customTimbres mismatch: got %+v, want %+v", rt.Score.CustomTimbres, s.CustomTimbres)
		}
		for i, orig := range s.Parts {
			got := rt.Score.Parts[i]
			if got.PartID == orig.PartID {
				t.Errorf("part %d expected freshly minted PartID, still %q", i, got.PartID)
			}
			if !got.Timbre.Equal(orig.Timbre) {
				t.Errorf("part %d timbre mismatch: got %+v, want %+v", i, got.Timbre, orig.Timbre)
			}
			if got.Role != orig.Role {
				t.Errorf("part %d role = %q, want %q", i, got.Role, orig.Role)
			}
		}
		// Verify unset fields remain nil.
		p0Shape := rt.Score.Parts[0].Timbre.Shape
		if p0Shape.BrightnessPct != nil || p0Shape.ReleaseMs != nil || p0Shape.WarmthPct != nil {
			t.Fatalf("expected unset shape fields to remain nil, got %+v", p0Shape)
		}
		if p0Shape.VibratoDepthCents == nil || *p0Shape.VibratoDepthCents != 0 {
			t.Fatalf("expected explicit 0 vibratoDepthCents preserved, got %+v", p0Shape)
		}
	})

	t.Run("FIX-AC6-02 Abide With Me style 4-part fixture with nil P3", func(t *testing.T) {
		s := makeTestScoreWithParts([]score.Part{
			{
				Name: "Soprano", Role: score.RoleSoprano,
				Timbre: &score.PartTimbre{
					PresetID: "flute",
					Shape: &score.TimbreShape{
						BrightnessPct: intPtr(85), AttackMs: intPtr(25), ReleaseMs: intPtr(180),
						VibratoDepthCents: intPtr(15), VibratoRateTenthsHz: intPtr(52), WarmthPct: intPtr(30),
					},
				},
			},
			{Name: "Alto", Role: score.RoleAlto, Timbre: &score.PartTimbre{PresetID: "choir-ooh", Shape: &score.TimbreShape{VowelMorphPct: intPtr(85)}}},
			{Name: "Tenor", Role: score.RoleTenor, Timbre: nil},
			{Name: "Bass", Role: score.RoleBass, Timbre: &score.PartTimbre{PresetID: "pizzicato-strings", Shape: &score.TimbreShape{BrightnessPct: intPtr(65), AttackMs: intPtr(5), ReleaseMs: intPtr(120)}}},
		}, nil, "W. H. Monk")

		raw, err := codec.Export(s)
		if err != nil {
			t.Fatalf("Export error: %v", err)
		}
		xmlStr := string(raw)
		for _, prog := range []string{"74", "54", "46"} {
			if !strings.Contains(xmlStr, "<midi-program>"+prog+"</midi-program>") {
				t.Errorf("missing <midi-program>%s</midi-program>", prog)
			}
		}
		if strings.Contains(xmlStr, `name="jiwa:timbre:part:P3"`) {
			t.Fatalf("expected P3 omitted from miscellaneous metadata when Timbre == nil")
		}
		rt, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("Import error: %v", err)
		}
		assertNoUnsupportedWarnings(t, rt.Warnings)
		for _, idx := range []int{0, 1, 3} {
			if !rt.Score.Parts[idx].Timbre.Equal(s.Parts[idx].Timbre) {
				t.Errorf("part %d timbre mismatch: got %+v, want %+v", idx, rt.Score.Parts[idx].Timbre, s.Parts[idx].Timbre)
			}
		}
		// P3 (untimbred RoleTenor) exports <midi-program>53</midi-program> with no jiwa:timbre:part:P3,
		// so Tier 2 maps 53 -> choir-aah, matching DefaultTimbrePresetForRole(RoleTenor).
		if rt.Score.Parts[2].Timbre == nil || rt.Score.Parts[2].Timbre.PresetID != score.DefaultTimbrePresetForRole(score.RoleTenor) {
			t.Errorf("part 2 expected Tier-2 choir-aah matching RoleTenor default, got %+v", rt.Score.Parts[2].Timbre)
		}
	})
}

func TestExternalTimbreImportAndFallback(t *testing.T) {
	codec := MusicXMLCodec{}

	wrapScoreXML := func(identInner, partListInner, attrsInner string) []byte {
		return []byte(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  ` + identInner + `
  <part-list>` + partListInner + `</part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths><mode>major</mode></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        ` + attrsInner + `
      </attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>whole</type></note>
    </measure>
  </part>
</score-partwise>`)
	}

	t.Run("FIX-AC7-02 DAW prog=1 guard single-staff soprano and two-staff piano", func(t *testing.T) {
		single := wrapScoreXML("",
			`<score-part id="P1"><part-name>Soprano</part-name><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part>`,
			`<clef><sign>G</sign><line>2</line></clef>`,
		)
		res, err := codec.Import(single)
		if err != nil {
			t.Fatalf("Import single error: %v", err)
		}
		assertNoUnsupportedWarnings(t, res.Warnings)
		if res.Score.Parts[0].Role != score.RoleSoprano || res.Score.Parts[0].Timbre != nil {
			t.Fatalf("single-staff prog=1 got role=%q timbre=%+v, want soprano/nil", res.Score.Parts[0].Role, res.Score.Parts[0].Timbre)
		}

		piano := wrapScoreXML("",
			`<score-part id="P1"><part-name>Piano</part-name><midi-instrument id="P1-I1"><midi-program>1</midi-program></midi-instrument></score-part>`,
			`<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>`,
		)
		pRes, err := codec.Import(piano)
		if err != nil {
			t.Fatalf("Import piano error: %v", err)
		}
		assertNoUnsupportedWarnings(t, pRes.Warnings)
		if pRes.Score.Parts[0].Role != score.RolePiano || pRes.Score.Parts[0].Timbre != nil {
			t.Fatalf("two-staff piano prog=1 got role=%q timbre=%+v, want piano/nil", pRes.Score.Parts[0].Role, pRes.Score.Parts[0].Timbre)
		}
		resolved, err := score.ResolvePartTimbre(pRes.Score.Parts[0], pRes.Score.CustomTimbres)
		if err != nil || resolved.PresetID != "grand-piano" {
			t.Fatalf("piano Tier-3 resolve = (%+v, %v), want grand-piano", resolved, err)
		}
	})

	t.Run("FIX-AC7-03 zero and unmapped programs leave timbre nil", func(t *testing.T) {
		for _, prog := range []string{"0", "25", "128"} {
			raw := wrapScoreXML("",
				`<score-part id="P1"><part-name>Lead</part-name><midi-instrument id="P1-I1"><midi-program>`+prog+`</midi-program></midi-instrument></score-part>`,
				`<clef><sign>G</sign><line>2</line></clef>`,
			)
			res, err := codec.Import(raw)
			if err != nil {
				t.Fatalf("prog=%s Import error: %v", prog, err)
			}
			assertNoUnsupportedWarnings(t, res.Warnings)
			if res.Score.Parts[0].Timbre != nil {
				t.Errorf("prog=%s expected nil timbre, got %+v", prog, res.Score.Parts[0].Timbre)
			}
		}
	})

	t.Run("FIX-AC7-04 Tier-1 wins over Tier-2 midi-program", func(t *testing.T) {
		raw := wrapScoreXML(
			`<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"felt-piano"}</miscellaneous-field></miscellaneous></identification>`,
			`<score-part id="P1"><part-name>Lead</part-name><midi-instrument id="P1-I1"><midi-program>74</midi-program></midi-instrument></score-part>`,
			`<clef><sign>G</sign><line>2</line></clef>`,
		)
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("Import error: %v", err)
		}
		assertNoUnsupportedWarnings(t, res.Warnings)
		if res.Score.Parts[0].Timbre == nil || res.Score.Parts[0].Timbre.PresetID != "felt-piano" {
			t.Fatalf("expected Tier-1 felt-piano, got %+v", res.Score.Parts[0].Timbre)
		}
	})

	t.Run("FIX-AC8-01..05 malformed and dangling metadata gracefully fall back with zero WarnUnsupportedElement", func(t *testing.T) {
		cases := []struct {
			name   string
			ident  string
			prog   string
			want   score.TimbrePresetID // "" means nil
			custom score.TimbrePresetID // "" means empty CustomTimbres
		}{
			{
				name:  "FIX-AC8-01 malformed custom JSON",
				ident: `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:custom">{not-json</miscellaneous-field><miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"custom:foo"}</miscellaneous-field></miscellaneous></identification>`,
				prog:  "74",
				want:  "flute",
			},
			{
				name:   "FIX-AC8-02 duplicate custom ID first wins",
				ident:  `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:custom">[{"id":"dup","name":"One","basePresetId":"oboe"},{"id":"dup","name":"Two","basePresetId":"flute"}]</miscellaneous-field><miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"custom:dup"}</miscellaneous-field></miscellaneous></identification>`,
				prog:   "74",
				want:   "custom:dup",
				custom: "oboe",
			},
			{
				name:  "FIX-AC8-03 malformed part JSON",
				ident: `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:part:P1">{broken</miscellaneous-field></miscellaneous></identification>`,
				prog:  "5",
				want:  "electric-piano",
			},
			{
				name:  "FIX-AC8-04 out-of-range shaping brightnessPct 150",
				ident: `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"flute","shape":{"brightnessPct":150}}</miscellaneous-field></miscellaneous></identification>`,
				prog:  "0",
				want:  "",
			},
			{
				name:  "FIX-AC8-04 out-of-range shaping attackMs 0",
				ident: `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"flute","shape":{"attackMs":0}}</miscellaneous-field></miscellaneous></identification>`,
				prog:  "0",
				want:  "",
			},
			{
				name:  "FIX-AC8-05 unknown preset",
				ident: `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"kazoo-supreme"}</miscellaneous-field></miscellaneous></identification>`,
				prog:  "1",
				want:  "",
			},
			{
				name:  "FIX-AC8-05 dangling custom ref",
				ident: `<identification><miscellaneous><miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"custom:missing"}</miscellaneous-field></miscellaneous></identification>`,
				prog:  "1",
				want:  "",
			},
		}

		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				raw := wrapScoreXML(
					tc.ident,
					`<score-part id="P1"><part-name>Lead</part-name><midi-instrument id="P1-I1"><midi-program>`+tc.prog+`</midi-program></midi-instrument></score-part>`,
					`<clef><sign>G</sign><line>2</line></clef>`,
				)
				res, err := codec.Import(raw)
				if err != nil {
					t.Fatalf("Import error: %v", err)
				}
				assertNoUnsupportedWarnings(t, res.Warnings)
				if err := res.Score.Validate(); err != nil {
					t.Fatalf("Validate error: %v", err)
				}
				if tc.custom == "" && len(res.Score.CustomTimbres) != 0 {
					t.Fatalf("expected empty CustomTimbres, got %+v", res.Score.CustomTimbres)
				}
				if tc.custom != "" && (len(res.Score.CustomTimbres) != 1 || res.Score.CustomTimbres[0].BasePresetID != tc.custom) {
					t.Fatalf("expected custom base %q, got %+v", tc.custom, res.Score.CustomTimbres)
				}
				got := res.Score.Parts[0].Timbre
				if tc.want == "" {
					if got != nil {
						t.Fatalf("expected nil timbre, got %+v", got)
					}
					return
				}
				if got == nil || got.PresetID != tc.want {
					t.Fatalf("expected preset %q, got %+v", tc.want, got)
				}
			})
		}
	})
}
