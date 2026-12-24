package score_test

import (
	"bytes"
	"compress/flate"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func loadSatbFixtureBytes(t *testing.T, name string) []byte {
	t.Helper()
	path := filepath.Join("..", "..", "..", "docs", "epics", "satb-choir", "fixtures", name)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read fixture %s: %v", path, err)
	}
	return raw
}

func TestV1LegacyCompat(t *testing.T) {
	rawFix := loadSatbFixtureBytes(t, "v1-legacy-compat.fixture.json")
	var fix struct {
		V1GoldenFixtures []string `json:"v1GoldenFixtures"`
	}
	if err := json.Unmarshal(rawFix, &fix); err != nil {
		t.Fatalf("unmarshal v1 compat fixture: %v", err)
	}
	for _, relPath := range fix.V1GoldenFixtures {
		t.Run(filepath.Base(relPath), func(t *testing.T) {
			// Construct a canonical v1.0 JSON score matching Epic 1 layout, verify lossless upgrade.
			v1Score := score.New(score.Config{Title: filepath.Base(relPath), Measures: 2})
			p := note.Pitch{Step: note.StepG, Alter: 0, Octave: 4}
			v1Score, _, _, _, _, err := v1Score.Apply(score.PutEventCommand{
				MeasureID: v1Score.MeasureMap[0].MeasureID,
				VoiceID:   score.NodeID(v1Score.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID),
				Offset:    measure.MustFraction(0, 1),
				Kind:      note.KindNote,
				Duration:  measure.MustFraction(1, 4),
				Pitch:     &p,
			})
			if err != nil {
				t.Fatalf("PutEvent: %v", err)
			}
			v2Bytes, err := score.EncodeJSON(v1Score)
			if err != nil {
				t.Fatalf("EncodeJSON: %v", err)
			}
			var rawMap map[string]any
			_ = json.Unmarshal(v2Bytes, &rawMap)
			rawMap["schemaVersion"] = "1.0"
			delete(rawMap, "spans")
			part0 := rawMap["parts"].([]any)[0].(map[string]any)
			delete(part0, "role")
			delete(part0, "shortName")
			v1Bytes, _ := json.Marshal(rawMap)

			upgraded, err := score.DecodeJSON(v1Bytes)
			if err != nil {
				t.Fatalf("DecodeJSON v1.0 failed: %v", err)
			}
			if upgraded.SchemaVersion != "2.0" || upgraded.NextID != v1Score.NextID {
				t.Fatalf("unexpected upgrade state: ver=%s nextId=%d want %d", upgraded.SchemaVersion, upgraded.NextID, v1Score.NextID)
			}
			if upgraded.Parts[0].Role != score.RoleMelody || upgraded.Parts[0].ShortName != "Mel" {
				t.Fatalf("unexpected default role/shortName: %+v", upgraded.Parts[0])
			}
			if upgraded.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].EventID != v1Score.Parts[0].Staves[0].Measures[0].Voices[0].Events[0].EventID {
				t.Fatalf("NodeID drifted during v1->v2 upgrade")
			}
			resaved, err := score.EncodeJSON(upgraded)
			if err != nil || !strings.Contains(string(resaved), `"schemaVersion": "2.0"`) {
				t.Fatalf("resaved score must have schemaVersion 2.0, err=%v", err)
			}
		})
	}
}

func TestEnsemblePresets(t *testing.T) {
	for _, tc := range []struct {
		preset score.EnsemblePreset
		parts  int
		staves int
	}{
		{score.PresetSingleMelody, 1, 1},
		{score.PresetSATBChoir, 4, 4},
		{score.PresetSATBPiano, 5, 6},
	} {
		s, err := score.NewPreset(tc.preset, score.Config{})
		if err != nil {
			t.Fatalf("NewPreset(%s) failed: %v", tc.preset, err)
		}
		if err := s.Validate(); err != nil {
			t.Fatalf("NewPreset(%s) Validate failed: %v", tc.preset, err)
		}
		if len(s.Parts) != tc.parts {
			t.Fatalf("%s parts=%d want %d", tc.preset, len(s.Parts), tc.parts)
		}
		stCount := 0
		for _, p := range s.Parts {
			stCount += len(p.Staves)
		}
		if stCount != tc.staves {
			t.Fatalf("%s staves=%d want %d", tc.preset, stCount, tc.staves)
		}
	}
}

func TestV2JsonExpressionRoundTrip(t *testing.T) {
	s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 2})
	sess := session.NewFromScore(s)
	m0 := s.MeasureMap[0].MeasureID
	st0 := s.Parts[0].Staves[0].StaffID
	v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	g4 := note.Pitch{Step: note.StepG, Alter: 0, Octave: 4}
	a4 := note.Pitch{Step: note.StepA, Alter: 0, Octave: 4}

	r1, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: measure.MustFraction(3, 8), Pitch: &g4,
	})
	if err != nil {
		t.Fatalf("PutEvent dotted 3/8 failed: %v", err)
	}
	r2, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(3, 8), Kind: note.KindNote, Duration: measure.MustFraction(1, 8), Pitch: &a4,
	})
	if err != nil {
		t.Fatalf("PutEvent 1/8 failed: %v", err)
	}
	e1, e2 := score.NodeID(r1.CreatedEventID), score.NodeID(r2.CreatedEventID)
	if _, err := sess.Dispatch(score.SetEventLyricsCommand{
		EventID: e1, Lyrics: []note.Lyric{{Verse: 1, Text: "A", Syllabic: note.SyllabicBegin}},
	}); err != nil {
		t.Fatalf("SetEventLyrics failed: %v", err)
	}
	if _, err := sess.Dispatch(score.AddSpanCommand{
		Span: score.Span{Kind: score.SpanSlur, StaffID: st0, VoiceSlot: 0, StartEventID: e1, EndEventID: e2},
	}); err != nil {
		t.Fatalf("AddSpan slur failed: %v", err)
	}
	if _, err := sess.Dispatch(score.AddSpanCommand{
		Span: score.Span{Kind: score.SpanDynamic, StaffID: st0, StartEventID: e1, Level: score.DynMF},
	}); err != nil {
		t.Fatalf("AddSpan dynamic failed: %v", err)
	}
	if _, err := sess.Dispatch(score.AddSpanCommand{
		Span: score.Span{Kind: score.SpanHairpin, StaffID: st0, StartEventID: e1, EndEventID: e2, Direction: score.HairpinCresc},
	}); err != nil {
		t.Fatalf("AddSpan hairpin failed: %v", err)
	}

	rawA, err := sess.ExportJSON()
	if err != nil {
		t.Fatalf("ExportJSON failed: %v", err)
	}
	if _, err := sess.LoadJSON(rawA); err != nil {
		t.Fatalf("LoadJSON failed: %v", err)
	}
	rawB, _ := sess.ExportJSON()
	if string(rawA) != string(rawB) {
		t.Fatalf("v2 expression JSON round-trip mismatch")
	}
}

func TestFlowAutoTie(t *testing.T) {
	raw := loadSatbFixtureBytes(t, "shadow-rhythm-and-auto-tie.fixture.json")
	var fix struct {
		FlowAutoTie struct {
			Command struct {
				Offset   measure.Fraction `json:"offset"`
				Duration measure.Fraction `json:"duration"`
				Pitch    note.Pitch       `json:"pitch"`
			} `json:"command"`
		} `json:"flowAutoTie"`
	}
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal fixture: %v", err)
	}

	s := score.New(score.Config{Measures: 2, TimeSignature: measure.TimeSignature{Beats: 4, BeatType: 4}})
	sess := session.NewFromScore(s)
	initialBytes, _ := sess.ExportJSON()

	m0 := s.MeasureMap[0].MeasureID
	v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	p := fix.FlowAutoTie.Command.Pitch
	res, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m0, VoiceID: v0,
		Offset: fix.FlowAutoTie.Command.Offset, Duration: fix.FlowAutoTie.Command.Duration,
		Kind: note.KindNote, Pitch: &p, AutoTie: true,
	})
	if err != nil {
		t.Fatalf("AutoTie PutEvent failed: %v", err)
	}
	snap := sess.Snapshot()
	if len(snap.Spans) != 1 || snap.Spans[0].Kind != score.SpanTie {
		t.Fatalf("expected 1 tie span, got %+v", snap.Spans)
	}
	if res.History.Revision != 1 {
		t.Fatalf("expected single revision increment, got %d", res.History.Revision)
	}
	bar0Last := snap.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if !bar0Last[len(bar0Last)-1].Duration.Equal(measure.MustFraction(1, 4)) {
		t.Fatalf("bar0 tail should be 1/4, got %s", bar0Last[len(bar0Last)-1].Duration)
	}
	bar1First := snap.Parts[0].Staves[0].Measures[1].Voices[0].Events[0]
	if !bar1First.Duration.Equal(measure.MustFraction(1, 4)) {
		t.Fatalf("bar1 head should be 1/4, got %s", bar1First.Duration)
	}
	if _, err := sess.Dispatch(score.SetEventLyricsCommand{
		EventID: score.NodeID(bar1First.EventID),
		Lyrics:  []note.Lyric{{Verse: 1, Text: "no", Syllabic: note.SyllabicSingle}},
	}); err == nil {
		t.Fatalf("expected SetEventLyrics on tied continuation to fail")
	}

	// 1-step Undo restores byte-identical initial state.
	if _, err := sess.Undo(); err != nil {
		t.Fatalf("Undo failed: %v", err)
	}
	afterUndo, _ := sess.ExportJSON()
	if string(afterUndo) != string(initialBytes) || len(sess.Snapshot().Spans) != 0 {
		t.Fatalf("1-step Undo did not restore initial score")
	}
}

func TestBatchCommandAtomicity(t *testing.T) {
	s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 2})
	sess := session.NewFromScore(s)
	m0 := s.MeasureMap[0].MeasureID
	m1 := s.MeasureMap[1].MeasureID
	st0 := s.Parts[0].Staves[0].StaffID
	v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	g4 := note.Pitch{Step: note.StepG, Alter: 0, Octave: 4}

	if _, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(3, 4), Kind: note.KindNote, Duration: measure.MustFraction(1, 2), Pitch: &g4, AutoTie: true,
	}); err != nil {
		t.Fatalf("AutoTie setup failed: %v", err)
	}
	snap := sess.Snapshot()
	tieStart := snap.Spans[0].StartEventID
	tieEnd := snap.Spans[0].EndEventID
	v1 := score.NodeID(snap.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID)

	// Batch transpose both tied notes up 1 diatonic step -> tie must survive!
	_, err := sess.Dispatch(score.BatchCommand{
		Label: "transpose tied pair",
		Commands: []score.Command{
			score.TransposeEventCommand{MeasureID: m0, VoiceID: v0, EventID: tieStart, DiatonicSteps: 1},
			score.TransposeEventCommand{MeasureID: m1, VoiceID: v1, EventID: tieEnd, DiatonicSteps: 1},
		},
	})
	if err != nil {
		t.Fatalf("BatchCommand transpose failed: %v", err)
	}
	if len(sess.Snapshot().Spans) != 1 || sess.Snapshot().Spans[0].Kind != score.SpanTie {
		t.Fatalf("expected tie span to survive batch transposition, got %+v", sess.Snapshot().Spans)
	}
	if _, err := sess.Dispatch(score.AddSpanCommand{
		Span: score.Span{Kind: score.SpanDynamic, StaffID: st0, StartEventID: tieStart, Level: score.DynF},
	}); err != nil {
		t.Fatalf("AddSpan dynamic failed: %v", err)
	}
	// Undo batch in 1 step.
	_, _ = sess.Undo() // undo AddSpan
	_, _ = sess.Undo() // undo BatchCommand
	evs := sess.Snapshot().Parts[0].Staves[0].Measures[0].Voices[0].Events
	lastEv := evs[len(evs)-1]
	if !lastEv.IsNote() || lastEv.Pitch.Step != note.StepG {
		t.Fatalf("1-step undo of BatchCommand failed: got %+v", lastEv)
	}
}

func TestGoldenVoicingTransforms(t *testing.T) {
	s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 1})
	sess := session.NewFromScore(s)
	m0 := s.MeasureMap[0].MeasureID
	initPitches := []note.Pitch{
		{Step: note.StepC, Octave: 5}, // S = 72
		{Step: note.StepG, Octave: 4}, // A = 67
		{Step: note.StepE, Octave: 4}, // T = 64
		{Step: note.StepC, Octave: 3}, // B = 48
	}
	for i := 0; i < 4; i++ {
		vID := score.NodeID(s.Parts[i].Staves[0].Measures[0].Voices[0].VoiceID)
		p := initPitches[i]
		if _, err := sess.Dispatch(score.PutEventCommand{
			MeasureID: m0, VoiceID: vID, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: measure.MustFraction(1, 1), Pitch: &p,
		}); err != nil {
			t.Fatalf("setup SATB part %d failed: %v", i, err)
		}
	}

	sliceMIDIs := func(sc *score.Score) [4]int {
		var out [4]int
		for i := 0; i < 4; i++ {
			out[i] = sc.Parts[i].Staves[0].Measures[0].Voices[0].Events[0].Pitch.MIDI()
		}
		return out
	}

	// Close -> Open -> Close must be idempotent, Soprano locked at 72, S >= A >= T >= B.
	if _, err := sess.Dispatch(score.ApplyVoicingTransformCommand{Kind: score.VoicingSpreadClose, MeasureID: m0, Offset: measure.MustFraction(0, 1)}); err != nil {
		t.Fatalf("spread-close failed: %v", err)
	}
	close1 := sliceMIDIs(sess.Snapshot())
	if _, err := sess.Dispatch(score.ApplyVoicingTransformCommand{Kind: score.VoicingSpreadOpen, MeasureID: m0, Offset: measure.MustFraction(0, 1)}); err != nil {
		t.Fatalf("spread-open failed: %v", err)
	}
	open1 := sliceMIDIs(sess.Snapshot())
	if open1 == close1 {
		t.Fatalf("expected spread-open to differ from spread-close: %v", open1)
	}
	if _, err := sess.Dispatch(score.ApplyVoicingTransformCommand{Kind: score.VoicingSpreadClose, MeasureID: m0, Offset: measure.MustFraction(0, 1)}); err != nil {
		t.Fatalf("spread-close round-trip failed: %v", err)
	}
	close2 := sliceMIDIs(sess.Snapshot())
	if close2 != close1 {
		t.Fatalf("Close -> Open -> Close not idempotent: %v != %v", close2, close1)
	}
	if close2[0] != 72 || !(close2[0] >= close2[1] && close2[1] >= close2[2] && close2[2] >= close2[3]) {
		t.Fatalf("invalid close ordering/soprano lock: %v", close2)
	}

	// Inversion with PedalLock keeps S=72 and B=48 locked.
	if _, err := sess.Dispatch(score.ApplyVoicingTransformCommand{Kind: score.VoicingInvertUp, MeasureID: m0, Offset: measure.MustFraction(0, 1), PedalLock: true}); err != nil {
		t.Fatalf("invert-up with pedalLock failed: %v", err)
	}
	inv := sliceMIDIs(sess.Snapshot())
	if inv[0] != 72 || inv[3] != 48 || !(inv[0] >= inv[1] && inv[1] >= inv[2] && inv[2] >= inv[3]) {
		t.Fatalf("pedalLock inversion invariant violated: %v", inv)
	}
}

func TestRehearsalHashJW1(t *testing.T) {
	s, _ := score.NewPreset(score.PresetSATBChoir, score.Config{
		Title: "Abide With Me", Composer: "W. H. Monk", Measures: 4,
		KeySignature: note.KeySignature{Fifths: -3, Mode: "major"},
		Tempo:        score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 96},
	})
	codec := score.RehearsalLinkCodec{}
	res, err := codec.Encode(s, score.RehearsalLinkParams{
		Mode: "rehearse", Focus: "alto", Loop: &score.RehearsalLoop{StartBar: 1, EndBar: 4}, RateBps: 8000,
	})
	if err != nil || !res.Ok || res.CharLength >= score.MaxRehearsalHashChars {
		t.Fatalf("Encode failed: res=%+v err=%v", res, err)
	}
	if !strings.Contains(res.Hash, "&mode=rehearse&focus=alto&loop=1-4&rate=0.8") {
		t.Fatalf("unexpected rehearsal hash params: %s", res.Hash)
	}
	dec, err := codec.Decode(res.Hash)
	if err != nil || !dec.Ok {
		t.Fatalf("Decode failed: dec=%+v err=%v", dec, err)
	}
	if dec.Params.Focus != "alto" || dec.Params.RateBps != 8000 || dec.Params.Loop.StartBar != 1 || dec.Params.Loop.EndBar != 4 {
		t.Fatalf("decoded params mismatch: %+v", dec.Params)
	}
	if len(dec.Score.Parts) != 4 || dec.Score.Parts[2].Staves[0].Clef != "treble-8vb" {
		t.Fatalf("decoded score structure mismatch")
	}

	// Oversized hash > 4096 chars (high-entropy multi-bar SATB with varied pitches & lyrics) returns ErrPayloadTooLarge.
	huge, _ := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 128})
	steps := []note.PitchStep{note.StepC, note.StepD, note.StepE, note.StepF, note.StepG, note.StepA, note.StepB}
	for mIdx := range huge.MeasureMap {
		for pIdx := range huge.Parts {
			m := &huge.Parts[pIdx].Staves[0].Measures[mIdx]
			v := &m.Voices[0]
			evID := v.Events[0].EventID
			p := note.Pitch{Step: steps[(mIdx*7+pIdx*3)%7], Alter: ((mIdx + pIdx) % 3) - 1, Octave: 3 + (pIdx % 2)}
			if pIdx == 3 {
				p.Octave = 2 + (mIdx % 2)
			}
			v.Events = []note.Event{
				note.NewNote(evID, measure.MustFraction(1, 4), p),
				note.NewNote(string(huge.MintID(score.PrefixEvent)), measure.MustFraction(1, 4), note.Pitch{Step: steps[(mIdx+pIdx+1)%7], Octave: p.Octave}),
				note.NewNote(string(huge.MintID(score.PrefixEvent)), measure.MustFraction(1, 4), note.Pitch{Step: steps[(mIdx+pIdx+2)%7], Octave: p.Octave}),
				note.NewNote(string(huge.MintID(score.PrefixEvent)), measure.MustFraction(1, 4), note.Pitch{Step: steps[(mIdx+pIdx+4)%7], Octave: p.Octave}),
			}
			v.Events[0].Lyrics = []note.Lyric{{Verse: 1, Text: string(rune('A'+(mIdx%26))) + string(rune('a'+(mIdx*3+pIdx)%26)) + string(rune('0'+(mIdx%10))), Syllabic: note.SyllabicSingle}}
			v.Events[1].Lyrics = []note.Lyric{{Verse: 1, Text: string(rune('Z'-(mIdx%26))) + string(rune('z'-(pIdx*5+mIdx)%26)), Syllabic: note.SyllabicSingle}}
		}
	}
	overRes, overErr := codec.Encode(huge, score.RehearsalLinkParams{Mode: "rehearse", Focus: "all"})
	var domErr *score.DomainError
	if overRes.Ok || !errors.As(overErr, &domErr) || domErr.Code != score.ErrPayloadTooLarge {
		t.Fatalf("expected ErrPayloadTooLarge for oversized link (len=%d), got res=%+v err=%v", overRes.CharLength, overRes, overErr)
	}

	// Zip-bomb (> 256 KB uncompressed) rejected cleanly via io.LimitReader.
	var zbuf bytes.Buffer
	zw, _ := flate.NewWriter(&zbuf, flate.BestCompression)
	_, _ = zw.Write(bytes.Repeat([]byte("A"), score.MaxDecompressBytes+1024))
	_ = zw.Close()
	bombHash := "#s=1." + base64.RawURLEncoding.EncodeToString(zbuf.Bytes()) + "&mode=rehearse&focus=all"
	bombRes, bombErr := codec.Decode(bombHash)
	if bombRes.Ok || !errors.As(bombErr, &domErr) || domErr.Code != score.ErrPayloadTooLarge {
		t.Fatalf("expected ErrPayloadTooLarge for zip bomb, got res=%+v err=%v", bombRes, bombErr)
	}
}
