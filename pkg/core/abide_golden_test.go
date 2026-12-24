package core_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

type abideFixture struct {
	Setup struct {
		Title         string                `json:"title"`
		Composer      string                `json:"composer"`
		KeySignature  note.KeySignature     `json:"keySignature"`
		TimeSignature measure.TimeSignature `json:"timeSignature"`
		Tempo         score.Tempo           `json:"tempo"`
	} `json:"setup"`
	Bars []struct {
		Bar      int `json:"bar"`
		Dynamics []struct {
			Beat measure.Fraction   `json:"beat"`
			Mark score.DynamicLevel `json:"mark"`
		} `json:"dynamics"`
		Hairpins []struct {
			Kind      score.HairpinDirection `json:"kind"`
			StartBar  int                    `json:"startBar"`
			StartBeat measure.Fraction       `json:"startBeat"`
			EndBar    int                    `json:"endBar"`
			EndBeat   measure.Fraction       `json:"endBeat"`
		} `json:"hairpins"`
		Lyrics []struct {
			Offset   measure.Fraction  `json:"offset"`
			Text     string            `json:"text"`
			Syllabic note.SyllabicKind `json:"syllabic"`
		} `json:"lyrics"`
		Voices map[string][]struct {
			Kind     note.EventKind   `json:"kind"`
			Pitch    string           `json:"pitch"`
			Alter    *int             `json:"alter"`
			Offset   measure.Fraction `json:"offset"`
			Duration measure.Fraction `json:"duration"`
			Slur     string           `json:"slur"`
			TieStart bool             `json:"tieStart"`
			TieStop  bool             `json:"tieStop"`
		} `json:"voices"`
	} `json:"bars"`
}

func parseFixturePitch(s string, alterOverride *int) note.Pitch {
	step := note.PitchStep(s[:1])
	rest := s[1:]
	alter := 0
	for len(rest) > 1 && (rest[0] == 'b' || rest[0] == '#') {
		if rest[0] == 'b' {
			alter--
		} else {
			alter++
		}
		rest = rest[1:]
	}
	if alterOverride != nil {
		alter = *alterOverride
	}
	oct := int(rest[0] - '0')
	return note.Pitch{Step: step, Alter: alter, Octave: oct}
}

func buildAbideWithMeScore(t *testing.T, barLimit int) *score.Score {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "..", "docs", "epics", "satb-choir", "fixtures", "abide-with-me-satb.fixture.json"))
	if err != nil {
		t.Fatalf("read abide fixture: %v", err)
	}
	var fix abideFixture
	if err := json.Unmarshal(raw, &fix); err != nil {
		t.Fatalf("unmarshal abide fixture: %v", err)
	}

	s, err := score.NewPreset(score.PresetSATBChoir, score.Config{
		Title:         fix.Setup.Title,
		Composer:      fix.Setup.Composer,
		Measures:      barLimit,
		KeySignature:  fix.Setup.KeySignature,
		TimeSignature: fix.Setup.TimeSignature,
		Tempo:         fix.Setup.Tempo,
	})
	if err != nil {
		t.Fatalf("NewPreset failed: %v", err)
	}
	sess := session.NewFromScore(s)

	roleIdx := map[string]int{"soprano": 0, "alto": 1, "tenor": 2, "bass": 3}
	slurStartByPart := make(map[string]score.NodeID)
	tieStartByPart := make(map[string]score.NodeID)
	eventAtBarOffset := make(map[string]map[string]score.NodeID) // part -> "bar:offset" -> eventID

	for _, bar := range fix.Bars {
		if bar.Bar > barLimit {
			continue
		}
		mIdx := bar.Bar - 1
		mID := sess.Snapshot().MeasureMap[mIdx].MeasureID
		for roleName, evs := range bar.Voices {
			pIdx := roleIdx[roleName]
			stID := sess.Snapshot().Parts[pIdx].Staves[0].StaffID
			vID := score.NodeID(sess.Snapshot().Parts[pIdx].Staves[0].Measures[mIdx].Voices[0].VoiceID)
			if eventAtBarOffset[roleName] == nil {
				eventAtBarOffset[roleName] = make(map[string]score.NodeID)
			}
			for _, ev := range evs {
				var res session.DispatchOutcome
				var err error
				if ev.Kind == note.KindRest {
					res, err = sess.Dispatch(score.PutEventCommand{
						MeasureID: mID, VoiceID: vID, Offset: ev.Offset, Kind: note.KindRest, Duration: ev.Duration,
					})
				} else {
					p := parseFixturePitch(ev.Pitch, ev.Alter)
					res, err = sess.Dispatch(score.PutEventCommand{
						MeasureID: mID, VoiceID: vID, Offset: ev.Offset, Kind: note.KindNote, Duration: ev.Duration, Pitch: &p,
					})
				}
				if err != nil {
					t.Fatalf("bar %d %s PutEvent failed: %v", bar.Bar, roleName, err)
				}
				eID := score.NodeID(res.CreatedEventID)
				eventAtBarOffset[roleName][strings.TrimSpace(string(rune('0'+bar.Bar)))+":"+ev.Offset.String()] = eID
				if ev.Slur == "start" {
					slurStartByPart[roleName] = eID
				} else if ev.Slur == "end" {
					if startID, ok := slurStartByPart[roleName]; ok {
						_, err := sess.Dispatch(score.AddSpanCommand{
							Span: score.Span{Kind: score.SpanSlur, StaffID: stID, VoiceSlot: 0, StartEventID: startID, EndEventID: eID},
						})
						if err != nil {
							t.Fatalf("AddSpan slur failed: %v", err)
						}
						delete(slurStartByPart, roleName)
					}
				}
				if ev.TieStart {
					tieStartByPart[roleName] = eID
				}
				if ev.TieStop {
					if startID, ok := tieStartByPart[roleName]; ok {
						_, err := sess.Dispatch(score.AddSpanCommand{
							Span: score.Span{Kind: score.SpanTie, StaffID: stID, VoiceSlot: 0, StartEventID: startID, EndEventID: eID},
						})
						if err != nil {
							t.Fatalf("AddSpan tie failed: %v", err)
						}
						delete(tieStartByPart, roleName)
					}
				}
			}
		}

		// Attach dynamics and lyrics on Soprano (representative choral lyric/dynamic track).
		sStaff := sess.Snapshot().Parts[0].Staves[0].StaffID
		for _, dyn := range bar.Dynamics {
			target := eventAtBarOffset["soprano"][string(rune('0'+bar.Bar))+":"+dyn.Beat.String()]
			if target != "" {
				if _, err := sess.Dispatch(score.AddSpanCommand{
					Span: score.Span{Kind: score.SpanDynamic, StaffID: sStaff, StartEventID: target, Level: dyn.Mark},
				}); err != nil {
					t.Fatalf("bar %d AddSpan dynamic failed: %v", bar.Bar, err)
				}
			}
		}
		for _, ly := range bar.Lyrics {
			target := eventAtBarOffset["soprano"][string(rune('0'+bar.Bar))+":"+ly.Offset.String()]
			if target != "" {
				if _, err := sess.Dispatch(score.SetEventLyricsCommand{
					EventID: target, Lyrics: []note.Lyric{{Verse: 1, Text: ly.Text, Syllabic: ly.Syllabic}},
				}); err != nil {
					t.Fatalf("bar %d SetEventLyrics failed: %v", bar.Bar, err)
				}
			}
		}
	}

	// Wire hairpins after all bars are populated so endBar:startBeat endpoints exist.
	sStaff := sess.Snapshot().Parts[0].Staves[0].StaffID
	for _, bar := range fix.Bars {
		if bar.Bar > barLimit {
			continue
		}
		for _, hp := range bar.Hairpins {
			if hp.EndBar > barLimit {
				continue
			}
			sEv := eventAtBarOffset["soprano"][string(rune('0'+hp.StartBar))+":"+hp.StartBeat.String()]
			eEv := eventAtBarOffset["soprano"][string(rune('0'+hp.EndBar))+":"+hp.EndBeat.String()]
			if sEv != "" && eEv != "" {
				if _, err := sess.Dispatch(score.AddSpanCommand{
					Span: score.Span{Kind: score.SpanHairpin, StaffID: sStaff, StartEventID: sEv, EndEventID: eEv, Direction: hp.Kind},
				}); err != nil {
					t.Fatalf("bar %d AddSpan hairpin failed: %v", bar.Bar, err)
				}
			}
		}
	}

	return sess.Snapshot()
}

func TestGoldenAbideWithMeSATB(t *testing.T) {
	s4 := buildAbideWithMeScore(t, 4)
	s8 := buildAbideWithMeScore(t, 8)

	// 1. Exact rational {1, 1} bar capacities across 4 parts x 8 bars & Bar 7 Soprano A-natural4.
	for i := range s8.MeasureMap {
		if !s8.EffectiveCapacity(i).Equal(measure.MustFraction(1, 1)) {
			t.Fatalf("bar %d capacity got %s, want 1/1", i, s8.EffectiveCapacity(i))
		}
	}
	bar7SopLast := s8.Parts[0].Staves[0].Measures[6].Voices[0].Events[3]
	if bar7SopLast.Pitch.MIDI() != 69 || bar7SopLast.Pitch.Alter != 0 {
		t.Fatalf("bar 7 soprano beat 4 got %+v (MIDI %d), want A4 natural (MIDI 69)", bar7SopLast.Pitch, bar7SopLast.Pitch.MIDI())
	}

	// 2. Exact PlaybackPlan 10.000s (4-bar) & 20.000s (8-bar), plus Tenor Bar 4 coalesced tie.
	compiler := playback.DefaultPlaybackCompiler{}
	plan4, err := compiler.Compile(s4, 1, playback.CompileOptions{Humanize: false})
	if err != nil || plan4.TotalDurationSec != 10.0 {
		t.Fatalf("4-bar playback got %v (err=%v), want 10.0s", plan4.TotalDurationSec, err)
	}
	plan8, err := compiler.Compile(s8, 1, playback.CompileOptions{Humanize: false})
	if err != nil || plan8.TotalDurationSec != 20.0 {
		t.Fatalf("8-bar playback got %v (err=%v), want 20.0s", plan8.TotalDurationSec, err)
	}

	tenorBar4ID := string(s8.MeasureMap[3].MeasureID)
	tenorPartID := string(s8.Parts[2].PartID)
	var tenorBar4Events []playback.TimedEvent
	for _, ev := range plan8.Events {
		if ev.PartID == tenorPartID && ev.MeasureID == tenorBar4ID {
			tenorBar4Events = append(tenorBar4Events, ev)
		}
	}
	if len(tenorBar4Events) != 1 {
		t.Fatalf("expected 1 coalesced Tenor Bar 4 TimedEvent, got %d (%+v)", len(tenorBar4Events), tenorBar4Events)
	}
	te := tenorBar4Events[0]
	if te.MIDIPitch != 58 || !te.StartBeat.Equal(measure.MustFraction(3, 1)) ||
		!te.DurationBeat.Equal(measure.MustFraction(3, 4)) || te.StartSec != 7.5 || te.DurationSec != 1.875 {
		t.Fatalf("Tenor Bar 4 coalesced event mismatch: %+v", te)
	}
	var tenorBar4Spans int
	for _, ps := range plan8.PlayheadSpans {
		if ps.PartID == tenorPartID && ps.MeasureID == tenorBar4ID && (ps.EventID == te.EventID || ps.TiedFromID == te.EventID) {
			tenorBar4Spans++
		}
	}
	if tenorBar4Spans != 2 {
		t.Fatalf("expected 2 PlayheadSpans for Tenor Bar 4 tie chain, got %d", tenorBar4Spans)
	}

	// 3. Zero choral lint diagnostics across all 8 bars.
	diags := (lint.ChoralLinter{}).Analyze(s8)
	if len(diags) != 0 {
		t.Fatalf("expected 0 lint diagnostics on Abide With Me, got %+v", diags)
	}

	// 4. MusicXML export/import round-trip with 0 warnings.
	xmlCodec := musicxml.MusicXMLCodec{}
	xmlBytes, err := xmlCodec.Export(s8)
	if err != nil {
		t.Fatalf("MusicXML Export failed: %v", err)
	}
	xmlRes, err := xmlCodec.Import(xmlBytes)
	if err != nil || len(xmlRes.Warnings) != 0 {
		t.Fatalf("MusicXML Import round-trip failed: err=%v warnings=%+v", err, xmlRes.Warnings)
	}

	// 5. JW1 Rehearsal Link encodes strictly < 4096 chars and decodes losslessly.
	linkCodec := score.RehearsalLinkCodec{}
	linkRes, err := linkCodec.Encode(s8, score.RehearsalLinkParams{
		Mode: "rehearse", Focus: "a", Loop: &score.RehearsalLoop{StartBar: 1, EndBar: 4}, RateBps: 8000,
	})
	if err != nil || !linkRes.Ok || linkRes.CharLength >= 4096 {
		t.Fatalf("JW1 encode failed: res=%+v err=%v", linkRes, err)
	}
	decRes, err := linkCodec.Decode(linkRes.Hash)
	if err != nil || !decRes.Ok || len(decRes.Score.Parts) != 4 || len(decRes.Score.MeasureMap) != 8 {
		t.Fatalf("JW1 decode failed: res=%+v err=%v", decRes, err)
	}
}

func BenchmarkHotEditSATBPiano(b *testing.B) {
	s, _ := score.NewPreset(score.PresetSATBPiano, score.Config{Measures: 8})
	m0 := s.MeasureMap[0].MeasureID
	v0 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	g4 := note.Pitch{Step: note.StepG, Octave: 4}
	compiler := playback.DefaultPlaybackCompiler{}
	linter := lint.ChoralLinter{}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		next, _, _, _, _, err := s.Apply(score.PutEventCommand{
			MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: measure.MustFraction(1, 4), Pitch: &g4,
		})
		if err != nil {
			b.Fatalf("Apply failed: %v", err)
		}
		if _, err := compiler.Compile(next, i+1, playback.CompileOptions{Humanize: true}); err != nil {
			b.Fatalf("Compile failed: %v", err)
		}
		_ = linter.Analyze(next)
	}
}
