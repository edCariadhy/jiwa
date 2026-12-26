package note

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

func mustFrac(num, den int64) measure.Fraction {
	return measure.MustFraction(num, den)
}

func TestGraceNoteAndChordValidationAndJSONRoundTrip(t *testing.T) {
	// F-01A: valid acciaccatura & appoggiatura across dyadic and single-dotted display durations.
	validDurs := []measure.Fraction{
		mustFrac(1, 4), mustFrac(1, 8), mustFrac(1, 16), mustFrac(1, 32), mustFrac(1, 64),
		mustFrac(3, 8), mustFrac(3, 16), mustFrac(3, 32), mustFrac(3, 64), mustFrac(3, 128),
	}
	for _, kind := range []GraceKind{GraceAcciaccatura, GraceAppoggiatura} {
		for _, d := range validDurs {
			ev, err := NewGraceNote("ev_g", kind, d, Pitch{Step: StepD, Octave: 5})
			if err != nil {
				t.Fatalf("NewGraceNote(%s, %s) failed: %v", kind, d, err)
			}
			if !ev.IsGrace() || !ev.Duration.IsZero() {
				t.Fatalf("expected zero-metric grace event, got grace=%v dur=%s", ev.Grace, ev.Duration)
			}
			raw, err := json.Marshal(ev)
			if err != nil {
				t.Fatalf("marshal grace note: %v", err)
			}
			var decoded Event
			if err := json.Unmarshal(raw, &decoded); err != nil {
				t.Fatalf("unmarshal grace note: %v", err)
			}
			if err := decoded.Validate(); err != nil {
				t.Fatalf("decoded grace note invalid: %v", err)
			}
			if !ev.EqualGraceTuplet(decoded) {
				t.Fatalf("grace metadata mismatch after round-trip: %+v != %+v", ev.Grace, decoded.Grace)
			}
		}
	}

	// Grace chord with >= 2 ascending MIDI pitches.
	chord := Event{
		EventID:  "ev_g_ch",
		Kind:     KindChord,
		Duration: mustFrac(0, 1),
		Pitches:  []Pitch{{Step: StepC, Octave: 5}, {Step: StepE, Octave: 5}},
		Grace:    &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 8)},
	}
	if err := chord.Validate(); err != nil {
		t.Fatalf("valid grace chord rejected: %v", err)
	}
	cloned := chord.Clone()
	cloned.Grace.Kind = GraceAppoggiatura
	if chord.Grace.Kind != GraceAcciaccatura {
		t.Fatal("Clone aliased Grace pointer")
	}

	// ToggleGraceSlash flips acciaccatura <-> appoggiatura and rejects non-grace events.
	toggled, err := chord.ToggleGraceSlash()
	if err != nil || toggled.Grace.Kind != GraceAppoggiatura {
		t.Fatalf("ToggleGraceSlash failed: ev=%+v err=%v", toggled.Grace, err)
	}
	toggledBack, err := toggled.ToggleGraceSlash()
	if err != nil || toggledBack.Grace.Kind != GraceAcciaccatura {
		t.Fatalf("second ToggleGraceSlash failed: ev=%+v err=%v", toggledBack.Grace, err)
	}
	normalNote := NewNote("ev_n", mustFrac(1, 4), Pitch{Step: StepC, Octave: 5})
	if _, err := normalNote.ToggleGraceSlash(); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget on non-grace ToggleGraceSlash, got %v", err)
	}
}

func TestGraceEventNegativeInvariants(t *testing.T) {
	c5 := Pitch{Step: StepC, Octave: 5}
	ferm := FermataNormal
	cases := []struct {
		name    string
		ev      Event
		wantErr error
	}{
		{
			name: "F-01N1 non-zero duration on grace",
			ev: Event{
				EventID: "ev_1", Kind: KindNote, Duration: mustFrac(1, 16), Pitch: &c5,
				Grace: &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 8)},
			},
			wantErr: measure.ErrInvalidDuration,
		},
		{
			name: "F-01N2 grace on rest",
			ev: Event{
				EventID: "ev_2", Kind: KindRest, Duration: mustFrac(0, 1),
				Grace: &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 8)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N2 grace with lyrics",
			ev: Event{
				EventID: "ev_3", Kind: KindNote, Duration: mustFrac(0, 1), Pitch: &c5,
				Lyrics: []Lyric{{Verse: 1, Text: "la", Syllabic: SyllabicSingle}},
				Grace:  &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 8)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N2 grace with fermata",
			ev: Event{
				EventID: "ev_4", Kind: KindNote, Duration: mustFrac(0, 1), Pitch: &c5,
				Fermata: &ferm,
				Grace:   &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 8)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N2 grace with tuplet",
			ev: Event{
				EventID: "ev_5", Kind: KindNote, Duration: mustFrac(0, 1), Pitch: &c5,
				Grace: &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 8)},
				Tuplet: &TupletMeta{
					GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mustFrac(1, 8),
				},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N3 invalid grace kind",
			ev: Event{
				EventID: "ev_6", Kind: KindNote, Duration: mustFrac(0, 1), Pitch: &c5,
				Grace: &GraceMeta{Kind: GraceKind("mordent"), DisplayDuration: mustFrac(1, 8)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N3 zero display duration",
			ev: Event{
				EventID: "ev_7", Kind: KindNote, Duration: mustFrac(0, 1), Pitch: &c5,
				Grace: &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(0, 1)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N3 non-dyadic display duration",
			ev: Event{
				EventID: "ev_8", Kind: KindNote, Duration: mustFrac(0, 1), Pitch: &c5,
				Grace: &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 12)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N3 whole note display duration",
			ev: Event{
				EventID: "ev_9", Kind: KindNote, Duration: mustFrac(0, 1), Pitch: &c5,
				Grace: &GraceMeta{Kind: GraceAcciaccatura, DisplayDuration: mustFrac(1, 1)},
			},
			wantErr: ErrInvalidEvent,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := tc.ev.Validate()
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("got err=%v, want %v", err, tc.wantErr)
			}
		})
	}

	// Mutator guards on grace events (M-01).
	g, err := NewGraceNote("ev_g_guard", GraceAcciaccatura, mustFrac(1, 8), c5)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := g.WithDuration(mustFrac(1, 8)); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("WithDuration on grace: got %v, want ErrInvalidTarget", err)
	}
	if _, err := g.WithLyrics([]Lyric{{Verse: 1, Text: "a", Syllabic: SyllabicSingle}}); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("WithLyrics on grace: got %v, want ErrInvalidTarget", err)
	}
	if _, _, err := g.WithFermata(&ferm); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("WithFermata non-nil on grace: got %v, want ErrInvalidTarget", err)
	}
}

func TestTupletValidationCorpusRatiosAndClone(t *testing.T) {
	// F-01B: 3:2, 9:6 (non-coprime preserved literally), 11:12, 13:12.
	ratios := []struct {
		actual  int
		normal  int
		written measure.Fraction
		scaled  measure.Fraction
	}{
		{3, 2, mustFrac(1, 8), mustFrac(1, 12)},
		{9, 6, mustFrac(1, 16), mustFrac(1, 24)},
		{11, 12, mustFrac(1, 32), mustFrac(3, 88)},
		{13, 12, mustFrac(1, 32), mustFrac(3, 104)},
	}
	br := true
	c5 := Pitch{Step: StepC, Octave: 5}
	e5 := Pitch{Step: StepE, Octave: 5}
	for _, r := range ratios {
		for _, show := range []TupletShowNumber{"", TupletShowActual, TupletShowBoth, TupletShowNone} {
			tm := &TupletMeta{
				GroupID: "tup_1", ActualNotes: r.actual, NormalNotes: r.normal,
				WrittenDuration: r.written, Bracket: &br, ShowNumber: show,
			}
			noteEv := Event{EventID: "ev_n", Kind: KindNote, Duration: r.scaled, Pitch: &c5, Tuplet: tm}
			if err := noteEv.Validate(); err != nil {
				t.Fatalf("note tuplet %d:%d invalid: %v", r.actual, r.normal, err)
			}
			chordEv := Event{EventID: "ev_c", Kind: KindChord, Duration: r.scaled, Pitches: []Pitch{c5, e5}, Tuplet: tm}
			if err := chordEv.Validate(); err != nil {
				t.Fatalf("chord tuplet %d:%d invalid: %v", r.actual, r.normal, err)
			}
			restEv := Event{EventID: "ev_r", Kind: KindRest, Duration: r.scaled, Tuplet: tm}
			if err := restEv.Validate(); err != nil {
				t.Fatalf("rest tuplet %d:%d invalid: %v", r.actual, r.normal, err)
			}
			// Deep copy of Bracket pointer.
			cp := noteEv.Clone()
			*cp.Tuplet.Bracket = false
			if !*noteEv.Tuplet.Bracket {
				t.Fatal("Clone aliased Tuplet.Bracket pointer")
			}
			if noteEv.EqualGraceTuplet(cp) {
				t.Fatal("EqualGraceTuplet ignored Bracket difference")
			}
			if noteEv.Tuplet.ActualNotes != r.actual || noteEv.Tuplet.NormalNotes != r.normal {
				t.Fatalf("ratio reduced unexpectedly: %+v", noteEv.Tuplet)
			}
		}
	}

	// Negative tuplet cases (F-01N4, F-01N5, M-02).
	neg := []struct {
		name    string
		ev      Event
		wantErr error
	}{
		{
			name: "F-01N4 unscaled duration",
			ev: Event{
				EventID: "ev_t1", Kind: KindNote, Duration: mustFrac(1, 8), Pitch: &c5,
				Tuplet: &TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mustFrac(1, 8)},
			},
			wantErr: measure.ErrInvalidDuration,
		},
		{
			name: "F-01N4 quantized 341/4096 duration",
			ev: Event{
				EventID: "ev_t2", Kind: KindNote, Duration: mustFrac(341, 4096), Pitch: &c5,
				Tuplet: &TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mustFrac(1, 8)},
			},
			wantErr: measure.ErrInvalidDuration,
		},
		{
			name: "F-01N5 actualNotes < 2",
			ev: Event{
				EventID: "ev_t3", Kind: KindNote, Duration: mustFrac(1, 4), Pitch: &c5,
				Tuplet: &TupletMeta{GroupID: "tup_1", ActualNotes: 1, NormalNotes: 2, WrittenDuration: mustFrac(1, 8)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "F-01N5 normalNotes < 1",
			ev: Event{
				EventID: "ev_t4", Kind: KindNote, Duration: mustFrac(1, 8), Pitch: &c5,
				Tuplet: &TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 0, WrittenDuration: mustFrac(1, 8)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "empty groupId",
			ev: Event{
				EventID: "ev_t5", Kind: KindNote, Duration: mustFrac(1, 12), Pitch: &c5,
				Tuplet: &TupletMeta{GroupID: "", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mustFrac(1, 8)},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "invalid showNumber",
			ev: Event{
				EventID: "ev_t6", Kind: KindNote, Duration: mustFrac(1, 12), Pitch: &c5,
				Tuplet: &TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mustFrac(1, 8), ShowNumber: TupletShowNumber("ratio")},
			},
			wantErr: ErrInvalidEvent,
		},
		{
			name: "non-Western writtenDuration",
			ev: Event{
				EventID: "ev_t7", Kind: KindNote, Duration: mustFrac(1, 15), Pitch: &c5,
				Tuplet: &TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mustFrac(1, 10)},
			},
			wantErr: ErrInvalidEvent,
		},
	}
	for _, tc := range neg {
		t.Run(tc.name, func(t *testing.T) {
			if err := tc.ev.Validate(); !errors.Is(err, tc.wantErr) {
				t.Fatalf("got err=%v, want %v", err, tc.wantErr)
			}
		})
	}
}

func TestEventJSONOmitsGraceAndTupletWhenNil(t *testing.T) {
	// F-01C / M-04: plain events must never emit "grace" or "tuplet".
	ev := NewNote("ev_plain", mustFrac(1, 4), Pitch{Step: StepC, Octave: 4})
	raw, err := json.Marshal(ev)
	if err != nil {
		t.Fatal(err)
	}
	s := string(raw)
	if strings.Contains(s, `"grace"`) || strings.Contains(s, `"tuplet"`) {
		t.Fatalf("plain event JSON emitted grace/tuplet key: %s", s)
	}
}

func TestVoiceNormalizeGapsGraceRunTrailingAndTupletRest(t *testing.T) {
	ts := measure.TimeSignature{Beats: 4, BeatType: 4}
	origin := mustFrac(0, 1)
	cap := mustFrac(1, 1)
	seq := 0
	mint := func() string {
		seq++
		return "ev_m" + string(rune('0'+seq))
	}

	g1, _ := NewGraceNote("ev_g1", GraceAcciaccatura, mustFrac(1, 16), Pitch{Step: StepG, Octave: 5})
	g2, _ := NewGraceNote("ev_g2", GraceAcciaccatura, mustFrac(1, 16), Pitch{Step: StepA, Octave: 5})
	g3, _ := NewGraceNote("ev_g3", GraceAcciaccatura, mustFrac(1, 16), Pitch{Step: StepB, Octave: 5})
	main := NewNote("ev_c6", mustFrac(1, 4), Pitch{Step: StepC, Octave: 6})
	trailing, _ := NewGraceNote("ev_tr", GraceAppoggiatura, mustFrac(1, 8), Pitch{Step: StepD, Octave: 5})

	// F-02A (M-05) & F-02B (M-06): multi-note grace run preserved in order ahead of C6, plus trailing Nachschlag at offset == capacity.
	v := Voice{VoiceID: "v_1"}
	pinned := []PinnedSpan{
		{Offset: mustFrac(0, 1), Event: g1},
		{Offset: mustFrac(0, 1), Event: g2},
		{Offset: mustFrac(0, 1), Event: g3},
		{Offset: mustFrac(0, 1), Event: main},
		{Offset: mustFrac(1, 1), Event: trailing},
	}
	norm, err := v.NormalizeGaps(ts, origin, cap, pinned, mint)
	if err != nil {
		t.Fatalf("NormalizeGaps failed: %v", err)
	}
	wantPrefix := []string{"ev_g1", "ev_g2", "ev_g3", "ev_c6"}
	if len(norm.Events) < 5 {
		t.Fatalf("expected at least 5 events, got %d", len(norm.Events))
	}
	for i, id := range wantPrefix {
		if norm.Events[i].EventID != id {
			t.Fatalf("event[%d] = %s, want %s", i, norm.Events[i].EventID, id)
		}
	}
	if last := norm.Events[len(norm.Events)-1]; last.EventID != "ev_tr" {
		t.Fatalf("trailing Nachschlag lost: last event = %s", last.EventID)
	}

	// Trailing grace at offset == capacity -> HasNotesPast(capacity) == false.
	if past, _, _ := norm.HasNotesPast(cap); past {
		t.Fatal("HasNotesPast returned true for trailing grace at offset == capacity")
	}

	// F-02N1: grace strictly past limit -> HasNotesPast returns true, while HasMetricNotesPast returns false.
	overVoice := Voice{VoiceID: "v_over", Events: []Event{
		NewNote("ev_full", mustFrac(1, 1), Pitch{Step: StepC, Octave: 5}),
		trailing,
	}}
	if past, _, _ := overVoice.HasNotesPast(mustFrac(3, 4)); !past {
		t.Fatal("HasNotesPast should return true past 3/4")
	}
	justPast := Voice{VoiceID: "v_jp", Events: []Event{
		NewRest("ev_r1", mustFrac(5, 4)),
		trailing,
	}}
	if past, _, _ := justPast.HasNotesPast(cap); !past {
		t.Fatal("F-02N1: HasNotesPast should return true for grace at offset 5/4 > 1/1")
	}
	if past, _, _ := justPast.HasMetricNotesPast(cap); past {
		t.Fatal("HasMetricNotesPast should ignore grace notes")
	}

	// F-02N4: tuplet rest pinned through NormalizeGaps retains its EventID and Tuplet metadata.
	tm := &TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mustFrac(1, 8)}
	pCopy := Pitch{Step: StepC, Octave: 5}
	t1 := Event{EventID: "ev_t1", Kind: KindNote, Duration: mustFrac(1, 12), Pitch: &pCopy, Tuplet: tm}
	tr := Event{EventID: "ev_trst", Kind: KindRest, Duration: mustFrac(1, 12), Tuplet: tm.Clone()}
	t3 := Event{EventID: "ev_t3", Kind: KindNote, Duration: mustFrac(1, 12), Pitch: &pCopy, Tuplet: tm.Clone()}
	normT, err := v.NormalizeGaps(ts, origin, cap, []PinnedSpan{
		{Offset: mustFrac(0, 1), Event: t1},
		{Offset: mustFrac(1, 12), Event: tr},
		{Offset: mustFrac(1, 6), Event: t3},
	}, mint)
	if err != nil {
		t.Fatalf("NormalizeGaps with tuplet rest failed: %v", err)
	}
	if normT.Events[1].EventID != "ev_trst" || normT.Events[1].Tuplet == nil {
		t.Fatalf("tuplet rest lost metadata: %+v", normT.Events[1])
	}

	// LastNoteBefore skips grace notes.
	if p, ok := norm.LastNoteBefore(mustFrac(1, 4)); !ok || p != *main.Pitch {
		t.Fatalf("LastNoteBefore returned (%v, %v), want (%v, true)", p, ok, *main.Pitch)
	}
}
