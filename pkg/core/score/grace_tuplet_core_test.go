package score

import (
	"errors"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func mf(num, den int64) measure.Fraction {
	return measure.MustFraction(num, den)
}

func isErrCode(err error, code DomainErrorCode) bool {
	return errors.Is(err, &DomainError{Code: code})
}

func newTestScore(t *testing.T) *Score {
	t.Helper()
	return NewDefault()
}

func mustGrace(t *testing.T, id NodeID, kind note.GraceKind, disp measure.Fraction, p note.Pitch) note.Event {
	t.Helper()
	ev, err := note.NewGraceNote(string(id), kind, disp, p)
	if err != nil {
		t.Fatalf("NewGraceNote: %v", err)
	}
	return ev
}

func TestTupletContiguity(t *testing.T) {
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	e5 := note.Pitch{Step: note.StepE, Octave: 5}

	tm32 := &note.TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mf(1, 8)}
	tm54 := &note.TupletMeta{GroupID: "tup_1", ActualNotes: 5, NormalNotes: 4, WrittenDuration: mf(1, 8)}

	// Valid: grace note inside tuplet is transparent to GroupID contiguity (Weber m86).
	mValid := Measure{
		MeasureID: "m_1",
		Voices: []note.Voice{{
			VoiceID: "v_1",
			Events: []note.Event{
				{EventID: "ev_1", Kind: note.KindNote, Duration: mf(1, 12), Pitch: &c5, Tuplet: tm32.Clone()},
				mustGrace(t, "ev_2", note.GraceAcciaccatura, mf(1, 16), d5),
				{EventID: "ev_3", Kind: note.KindNote, Duration: mf(1, 12), Pitch: &e5, Tuplet: tm32.Clone()},
				{EventID: "ev_4", Kind: note.KindRest, Duration: mf(1, 12), Tuplet: tm32.Clone()},
				note.NewRest("ev_5", mf(3, 4)),
			},
		}},
	}
	if err := mValid.Validate(mf(1, 1)); err != nil {
		t.Fatalf("grace inside tuplet should be valid, got %v", err)
	}

	// F-01N6 / M-03: non-contiguous GroupID split by non-tuplet metric event.
	mSplit := Measure{
		MeasureID: "m_1",
		Voices: []note.Voice{{
			VoiceID: "v_1",
			Events: []note.Event{
				{EventID: "ev_1", Kind: note.KindNote, Duration: mf(1, 12), Pitch: &c5, Tuplet: tm32.Clone()},
				note.NewNote("ev_2", mf(1, 4), d5),
				{EventID: "ev_3", Kind: note.KindNote, Duration: mf(1, 12), Pitch: &e5, Tuplet: tm32.Clone()},
				note.NewRest("ev_4", mf(7, 12)),
			},
		}},
	}
	if err := mSplit.Validate(mf(1, 1)); !isErrCode(err, ErrInvalidScore) {
		t.Fatalf("split tuplet group: got err=%v, want ErrInvalidScore", err)
	}

	// F-01N6 / M-03: adjacent events sharing GroupID with mismatched ratio (3:2 vs 5:4).
	mMismatch := Measure{
		MeasureID: "m_1",
		Voices: []note.Voice{{
			VoiceID: "v_1",
			Events: []note.Event{
				{EventID: "ev_1", Kind: note.KindNote, Duration: mf(1, 12), Pitch: &c5, Tuplet: tm32.Clone()},
				{EventID: "ev_2", Kind: note.KindNote, Duration: mf(1, 10), Pitch: &d5, Tuplet: tm54.Clone()},
				note.NewRest("ev_3", mf(49, 60)),
			},
		}},
	}
	if err := mMismatch.Validate(mf(1, 1)); !isErrCode(err, ErrInvalidScore) {
		t.Fatalf("mismatched tuplet ratio: got err=%v, want ErrInvalidScore", err)
	}
}

func TestTrailingGraceAndBarShrinkage(t *testing.T) {
	s := newTestScore(t)
	e5 := note.Pitch{Step: note.StepE, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}

	n1 := s.MintID(PrefixEvent)
	tr := s.MintID(PrefixEvent)
	s.Parts[0].Staves[0].Measures[0].Voices[0].Events = []note.Event{
		note.NewRest(string(s.MintID(PrefixEvent)), mf(3, 4)),
		note.NewNote(string(n1), mf(1, 4), e5),
		mustGrace(t, tr, note.GraceAppoggiatura, mf(1, 8), d5),
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("F-02B trailing grace should validate, got %v", err)
	}

	// Move E5 to beat 0 so metric note ends at 1/4 <= 3/4, while trailing grace sits at 1/1 > 3/4.
	n0 := s.MintID(PrefixEvent)
	s.Parts[0].Staves[0].Measures[0].Voices[0].Events = []note.Event{
		note.NewNote(string(n0), mf(1, 4), e5),
		note.NewRest(string(s.MintID(PrefixEvent)), mf(3, 4)),
		mustGrace(t, tr, note.GraceAppoggiatura, mf(1, 8), d5),
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("setup invalid: %v", err)
	}

	// F-02N2: shrinking 4/4 -> 3/4 clips trailing grace at offset 1/1 cleanly.
	nextScore, _, _, _, _, err := s.Apply(SetTimeSignatureCommand{Beats: 3, BeatType: 4})
	if err != nil {
		t.Fatalf("F-02N2 SetTimeSignature(3/4) failed: %v", err)
	}
	if err := nextScore.Validate(); err != nil {
		t.Fatalf("shrunk score invalid: %v", err)
	}
	for _, ev := range nextScore.Parts[0].Staves[0].Measures[0].Voices[0].Events {
		if ev.EventID == string(tr) {
			t.Fatal("trailing grace past 3/4 was not clipped during bar shrinkage")
		}
	}

	// Pickup shrinkage also clips trailing grace past pickup capacity.
	pickupCap := mf(1, 2)
	pickupScore, _, _, _, _, err := s.Apply(SetPickupDurationCommand{CapacityOverride: &pickupCap})
	if err != nil {
		t.Fatalf("SetPickupDuration(1/2) failed: %v", err)
	}
	if err := pickupScore.Validate(); err != nil {
		t.Fatalf("pickup score invalid: %v", err)
	}
}

func TestGraceSlurOrdering(t *testing.T) {
	s := newTestScore(t)
	// Add a second measure for cross-bar trailing-grace-to-next-main slur.
	s, _, _, _, _, err := s.Apply(AppendMeasureCommand{})
	if err != nil {
		t.Fatalf("AppendMeasure: %v", err)
	}
	staffID := s.Parts[0].Staves[0].StaffID

	g0 := s.MintID(PrefixEvent)
	m0 := s.MintID(PrefixEvent)
	g1 := s.MintID(PrefixEvent)
	g2 := s.MintID(PrefixEvent)
	m1 := s.MintID(PrefixEvent)
	m2 := s.MintID(PrefixEvent)
	tr := s.MintID(PrefixEvent)
	nextMain := s.MintID(PrefixEvent)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	e5 := note.Pitch{Step: note.StepE, Octave: 5}

	s.Parts[0].Staves[0].Measures[0].Voices[0].Events = []note.Event{
		mustGrace(t, g0, note.GraceAcciaccatura, mf(1, 8), d5),
		note.NewNote(string(m0), mf(1, 4), c5),
		mustGrace(t, g1, note.GraceAcciaccatura, mf(1, 16), d5),
		mustGrace(t, g2, note.GraceAcciaccatura, mf(1, 16), e5),
		note.NewNote(string(m1), mf(1, 2), c5),
		note.NewNote(string(m2), mf(1, 4), e5),
		mustGrace(t, tr, note.GraceAppoggiatura, mf(1, 8), d5),
	}
	s.Parts[0].Staves[0].Measures[1].Voices[0].Events = []note.Event{
		note.NewNote(string(nextMain), mf(1, 4), c5),
		note.NewRest(string(s.MintID(PrefixEvent)), mf(3, 4)),
	}

	// F-02C: all 3 grace-slur shapes + cross-bar trailing-grace-to-next-main slur.
	s.Spans = []Span{
		{SpanID: s.MintID(PrefixSlur), Kind: SpanSlur, StaffID: staffID, VoiceSlot: 0, StartEventID: g0, EndEventID: m0},
		{SpanID: s.MintID(PrefixSlur), Kind: SpanSlur, StaffID: staffID, VoiceSlot: 0, StartEventID: g1, EndEventID: g2},
		{SpanID: s.MintID(PrefixSlur), Kind: SpanSlur, StaffID: staffID, VoiceSlot: 0, StartEventID: m2, EndEventID: tr},
		{SpanID: s.MintID(PrefixSlur), Kind: SpanSlur, StaffID: staffID, VoiceSlot: 0, StartEventID: tr, EndEventID: nextMain},
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("F-02C grace slurs should validate, got %v", err)
	}
	s.reconcileSpans()
	if len(s.Spans) != 4 {
		t.Fatalf("reconcileSpans dropped valid grace slurs: kept %d/4", len(s.Spans))
	}

	// Reversed equal-beat slur (m0 -> g0) must fail Validate.
	bad := s.Clone()
	bad.Spans = []Span{{SpanID: bad.MintID(PrefixSlur), Kind: SpanSlur, StaffID: staffID, VoiceSlot: 0, StartEventID: m0, EndEventID: g0}}
	if err := bad.Validate(); !isErrCode(err, ErrInvalidSpan) {
		t.Fatalf("reversed grace slur: got err=%v, want ErrInvalidSpan", err)
	}

	// Self slur must fail Validate.
	self := s.Clone()
	self.Spans = []Span{{SpanID: self.MintID(PrefixSlur), Kind: SpanSlur, StaffID: staffID, VoiceSlot: 0, StartEventID: g0, EndEventID: g0}}
	if err := self.Validate(); !isErrCode(err, ErrInvalidSpan) {
		t.Fatalf("self grace slur: got err=%v, want ErrInvalidSpan", err)
	}
}

func TestGraceTieBan(t *testing.T) {
	s := newTestScore(t)
	staffID := s.Parts[0].Staves[0].StaffID
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	g0 := s.MintID(PrefixEvent)
	m0 := s.MintID(PrefixEvent)
	gEv := mustGrace(t, g0, note.GraceAcciaccatura, mf(1, 8), c5)
	mEv := note.NewNote(string(m0), mf(1, 4), c5)

	s.Parts[0].Staves[0].Measures[0].Voices[0].Events = []note.Event{
		gEv, mEv, note.NewRest(string(s.MintID(PrefixEvent)), mf(3, 4)),
	}

	// F-02N3 / M-07: SpanTie from grace to main rejected everywhere.
	tie := Span{SpanID: s.MintID(PrefixTie), Kind: SpanTie, StaffID: staffID, VoiceSlot: 0, StartEventID: g0, EndEventID: m0}
	if _, err := tie.ResolveTieMIDI(gEv, mEv); err == nil {
		t.Fatal("ResolveTieMIDI allowed grace start event")
	}
	if _, err := tie.ResolveTieMIDI(mEv, gEv); err == nil {
		t.Fatal("ResolveTieMIDI allowed grace end event")
	}
	s.Spans = []Span{tie}
	if err := s.Validate(); !isErrCode(err, ErrInvalidSpan) {
		t.Fatalf("Validate allowed SpanTie on grace: got %v", err)
	}
	s.reconcileSpans()
	if len(s.Spans) != 0 {
		t.Fatalf("reconcileSpans failed to prune grace tie: %+v", s.Spans)
	}
}

func TestTupletRestPinning(t *testing.T) {
	s := newTestScore(t)
	mID := s.MeasureMap[0].MeasureID
	vID := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	tm := &note.TupletMeta{GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mf(1, 8)}

	t1 := s.MintID(PrefixEvent)
	tr := s.MintID(PrefixEvent)
	t3 := s.MintID(PrefixEvent)
	s.Parts[0].Staves[0].Measures[0].Voices[0].Events = []note.Event{
		{EventID: string(t1), Kind: note.KindNote, Duration: mf(1, 12), Pitch: &c5, Tuplet: tm.Clone()},
		{EventID: string(tr), Kind: note.KindRest, Duration: mf(1, 12), Tuplet: tm.Clone()},
		{EventID: string(t3), Kind: note.KindNote, Duration: mf(1, 12), Pitch: &d5, Tuplet: tm.Clone()},
		note.NewRest(string(s.MintID(PrefixEvent)), mf(3, 4)),
	}

	// Put a note at beat 1 (1/4) to trigger NormalizeGaps over the whole measure.
	nextScore, _, _, _, _, err := s.Apply(PutEventCommand{
		MeasureID: mID, VoiceID: vID, Offset: mf(1, 4), Kind: note.KindNote, Duration: mf(1, 4), Pitch: &c5,
	})
	if err != nil {
		t.Fatalf("PutEventCommand failed: %v", err)
	}
	evs := nextScore.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(evs) < 3 || evs[1].EventID != string(tr) || evs[1].Tuplet == nil {
		t.Fatalf("F-02N4: tuplet rest not pinned through NormalizeGaps: %+v", evs)
	}
}

func TestMeasureEqualGraceTuplet(t *testing.T) {
	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	a := Measure{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: []note.Event{
		note.NewNote("ev_1", mf(1, 12), c5),
	}}}}
	b := a.Clone()
	b.Voices[0].Events[0].Tuplet = &note.TupletMeta{
		GroupID: "tup_1", ActualNotes: 3, NormalNotes: 2, WrittenDuration: mf(1, 8),
	}
	if measureEqual(a, b) {
		t.Fatal("M-09: measureEqual ignored Tuplet difference")
	}

	ga := Measure{MeasureID: "m_1", Voices: []note.Voice{{VoiceID: "v_1", Events: []note.Event{
		mustGrace(t, "ev_1", note.GraceAcciaccatura, mf(1, 8), c5),
	}}}}
	gb := ga.Clone()
	gb.Voices[0].Events[0].Grace.Kind = note.GraceAppoggiatura
	if measureEqual(ga, gb) {
		t.Fatal("M-09: measureEqual ignored Grace difference")
	}
}

func TestVoicingTransformSkipsGrace(t *testing.T) {
	s, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
	if err != nil {
		t.Fatal(err)
	}
	mID := s.MeasureMap[0].MeasureID
	pitches := []note.Pitch{
		{Step: note.StepG, Octave: 4},
		{Step: note.StepE, Octave: 4},
		{Step: note.StepC, Octave: 4},
		{Step: note.StepC, Octave: 3},
	}
	var sopFirstID string
	for i := 0; i < 4; i++ {
		vID := NodeID(s.Parts[i].Staves[0].Measures[0].Voices[0].VoiceID)
		p := pitches[i]
		var nid string
		s, _, _, nid, _, err = s.Apply(PutEventCommand{
			MeasureID: mID, VoiceID: vID, Offset: mf(0, 1), Kind: note.KindNote, Duration: mf(1, 4), Pitch: &p,
		})
		if err != nil {
			t.Fatal(err)
		}
		if i == 0 {
			sopFirstID = nid
		}
	}
	sopVID := NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	gracePitch := note.Pitch{Step: note.StepA, Octave: 5}
	s, _, _, gID, _, err := s.Apply(InsertGraceNoteCommand{
		MeasureID: mID, VoiceID: sopVID, TargetEventID: NodeID(sopFirstID),
		Kind: note.GraceAcciaccatura, Pitch: &gracePitch,
	})
	if err != nil {
		t.Fatal(err)
	}

	sAfter, _, _, _, changed, err := s.Apply(ApplyVoicingTransformCommand{
		Kind: VoicingSpreadOpen, MeasureID: mID, Offset: mf(0, 1), PedalLock: true,
	})
	if err != nil || !changed {
		t.Fatalf("ApplyVoicingTransform failed: changed=%v err=%v", changed, err)
	}
	sopEvs := sAfter.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if sopEvs[0].EventID != gID || *sopEvs[0].Pitch != gracePitch {
		t.Fatalf("F-02D: voicing transform mutated grace note: %+v", sopEvs[0])
	}
}
