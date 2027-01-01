package score_test

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

type directionFixture struct {
	s       *score.Score
	p1, p2  score.NodeID
	st1     score.NodeID
	m1, m2  score.NodeID
	v1, v2  score.NodeID
	ev1     score.NodeID
	ev2     score.NodeID
	evM2    score.NodeID
	evRest  score.NodeID
	evGrace score.NodeID
}

func mustNewDirectionFixture(t *testing.T) directionFixture {
	t.Helper()
	s, err := score.NewPreset(score.PresetSATBChoir, score.Config{Measures: 2})
	if err != nil {
		t.Fatalf("NewPreset failed: %v", err)
	}
	sess := session.NewFromScore(s)
	p1 := s.Parts[0].PartID
	p2 := s.Parts[1].PartID
	st1 := s.Parts[0].Staves[0].StaffID
	m1 := s.MeasureMap[0].MeasureID
	m2 := s.MeasureMap[1].MeasureID
	v1 := score.NodeID(s.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	v2 := score.NodeID(s.Parts[0].Staves[0].Measures[1].Voices[0].VoiceID)

	c5 := note.Pitch{Step: note.StepC, Octave: 5}
	d5 := note.Pitch{Step: note.StepD, Octave: 5}
	e5 := note.Pitch{Step: note.StepE, Octave: 5}
	q := measure.MustFraction(1, 4)

	r1, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m1, VoiceID: v1, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &c5,
	})
	if err != nil {
		t.Fatalf("put ev1: %v", err)
	}
	r2, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m1, VoiceID: v1, Offset: q, Kind: note.KindNote, Duration: q, Pitch: &d5,
	})
	if err != nil {
		t.Fatalf("put ev2: %v", err)
	}
	rM2, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m2, VoiceID: v2, Offset: measure.MustFraction(0, 1), Kind: note.KindNote, Duration: q, Pitch: &e5,
	})
	if err != nil {
		t.Fatalf("put evM2: %v", err)
	}
	rGrace, err := sess.Dispatch(score.InsertGraceNoteCommand{
		MeasureID: m1, VoiceID: v1, TargetEventID: score.NodeID(r2.CreatedEventID), Kind: note.GraceAcciaccatura, Pitch: &c5,
	})
	if err != nil {
		t.Fatalf("insert grace: %v", err)
	}

	snap := sess.Snapshot()
	var evRest score.NodeID
	for _, ev := range snap.Parts[0].Staves[0].Measures[0].Voices[0].Events {
		if ev.IsRest() {
			evRest = score.NodeID(ev.EventID)
			break
		}
	}
	if evRest == "" {
		t.Fatalf("expected rest event in m1")
	}

	return directionFixture{
		s:       snap,
		p1:      p1,
		p2:      p2,
		st1:     st1,
		m1:      m1,
		m2:      m2,
		v1:      v1,
		v2:      v2,
		ev1:     score.NodeID(r1.CreatedEventID),
		ev2:     score.NodeID(r2.CreatedEventID),
		evM2:    score.NodeID(rM2.CreatedEventID),
		evRest:  evRest,
		evGrace: score.NodeID(rGrace.CreatedEventID),
	}
}

func assertDomainErrorCode(t *testing.T, err error, want score.DomainErrorCode) {
	t.Helper()
	var domErr *score.DomainError
	if !errors.As(err, &domErr) || domErr.Code != want {
		t.Fatalf("got err=%v, want DomainError code %s", err, want)
	}
}

func mustEncode(t *testing.T, s *score.Score) string {
	t.Helper()
	b, err := score.EncodeJSON(s)
	if err != nil {
		t.Fatalf("EncodeJSON failed: %v", err)
	}
	return string(b)
}

func TestDynamicLevelsAndAccentMath(t *testing.T) {
	cases := []struct {
		lvl       score.DynamicLevel
		vel       int
		accent    bool
		sustain   bool
		settle    score.DynamicLevel
		settleOK  bool
		atk54     int
		atk86     int
		atk87     int
		atk90     int
		atk110    int
		atk127    int
		atkNeg50  int
	}{
		{score.DynPPP, 26, false, true, score.DynPPP, true, 26, 26, 26, 26, 26, 26, 26},
		{score.DynPP, 38, false, true, score.DynPP, true, 38, 38, 38, 38, 38, 38, 38},
		{score.DynP, 54, false, true, score.DynP, true, 54, 54, 54, 54, 54, 54, 54},
		{score.DynMP, 70, false, true, score.DynMP, true, 70, 70, 70, 70, 70, 70, 70},
		{score.DynMF, 86, false, true, score.DynMF, true, 86, 86, 86, 86, 86, 86, 86},
		{score.DynF, 102, false, true, score.DynF, true, 102, 102, 102, 102, 102, 102, 102},
		{score.DynFF, 116, false, true, score.DynFF, true, 116, 116, 116, 116, 116, 116, 116},
		{score.DynFFF, 124, false, true, score.DynFFF, true, 124, 124, 124, 124, 124, 124, 124},
		{score.DynSFZ, 114, true, false, "", false, 114, 114, 115, 118, 127, 127, 114},
		{score.DynSF, 114, true, false, "", false, 114, 114, 115, 118, 127, 127, 114},
		{score.DynFZ, 114, true, false, "", false, 114, 114, 115, 118, 127, 127, 114},
		{score.DynFP, 108, true, false, score.DynP, true, 108, 108, 109, 112, 127, 127, 108},
		{score.DynSFP, 108, true, false, score.DynP, true, 108, 108, 109, 112, 127, 127, 108},
	}
	for _, tc := range cases {
		if !tc.lvl.IsValid() || tc.lvl.Velocity() != tc.vel || tc.lvl.IsAccent() != tc.accent || tc.lvl.IsSustaining() != tc.sustain {
			t.Fatalf("%s: valid=%v vel=%d accent=%v sustain=%v", tc.lvl, tc.lvl.IsValid(), tc.lvl.Velocity(), tc.lvl.IsAccent(), tc.lvl.IsSustaining())
		}
		gotSettle, gotOK := tc.lvl.SettleLevel()
		if gotSettle != tc.settle || gotOK != tc.settleOK {
			t.Fatalf("%s: SettleLevel()=(%q,%v), want (%q,%v)", tc.lvl, gotSettle, gotOK, tc.settle, tc.settleOK)
		}
		for _, pair := range [][2]int{
			{54, tc.atk54}, {86, tc.atk86}, {87, tc.atk87}, {90, tc.atk90},
			{110, tc.atk110}, {127, tc.atk127}, {-50, tc.atkNeg50},
		} {
			if got := tc.lvl.ResolveAttackVelocity(pair[0]); got != pair[1] {
				t.Fatalf("%s: ResolveAttackVelocity(%d)=%d, want %d", tc.lvl, pair[0], got, pair[1])
			}
		}
	}

	// AC1-B1: invalid tokens
	for _, bad := range []score.DynamicLevel{"", "ultra-loud", "rfz", "pppp", "SFZ"} {
		if bad.IsValid() || bad.Velocity() != 86 || bad.IsAccent() || bad.IsSustaining() {
			t.Fatalf("bad token %q unexpected flags", bad)
		}
		if s, ok := bad.SettleLevel(); s != "" || ok {
			t.Fatalf("bad token %q SettleLevel()=(%q,%v), want empty/false", bad, s, ok)
		}
	}
}

func TestSetDynamicCommand(t *testing.T) {
	fx := mustNewDirectionFixture(t)
	baseJSON := mustEncode(t, fx.s)
	sess := session.NewFromScore(fx.s)

	// AC2-B7: marshaling Level == nil preserves explicit "level":null.
	clearRaw, err := json.Marshal(score.SetDynamicCommand{StaffID: fx.st1, StartEventID: fx.ev1, Level: nil})
	if err != nil {
		t.Fatalf("marshal clear: %v", err)
	}
	if !strings.Contains(string(clearRaw), `"level":null`) {
		t.Fatalf("expected explicit \"level\":null in %s", clearRaw)
	}

	// Insert ppp
	insertRaw := `{"type":"SetDynamic","staffId":"` + string(fx.st1) + `","startEventId":"` + string(fx.ev1) + `","level":"ppp"}`
	insertCmd, err := score.UnmarshalCommand([]byte(insertRaw))
	if err != nil {
		t.Fatalf("unmarshal insert: %v", err)
	}
	res1, err := sess.Dispatch(insertCmd)
	if err != nil {
		t.Fatalf("dispatch insert: %v", err)
	}
	s1 := sess.Snapshot()
	s1JSON := mustEncode(t, s1)
	if !res1.Changed || !strings.HasPrefix(res1.CreatedEventID, "dyn_") || s1.NextID != fx.s.NextID+1 {
		t.Fatalf("unexpected insert result: res=%+v nextID=%d (want %d)", res1, s1.NextID, fx.s.NextID+1)
	}
	if len(s1.Spans) != 1 || s1.Spans[0].Level != score.DynPPP || !res1.Patch.ToDelta(s1).SpansChanged {
		t.Fatalf("unexpected spans after insert: %+v patch=%+v", s1.Spans, res1.Patch)
	}

	// Replace in-place with sfz (preserves SpanID and NextID)
	origDynID := s1.Spans[0].SpanID
	sfz := score.DynSFZ
	res2, err := sess.Dispatch(score.SetDynamicCommand{StaffID: fx.st1, StartEventID: fx.ev1, Level: &sfz})
	if err != nil {
		t.Fatalf("dispatch replace: %v", err)
	}
	s2 := sess.Snapshot()
	s2JSON := mustEncode(t, s2)
	if !res2.Changed || res2.CreatedEventID != "" || s2.NextID != s1.NextID || len(s2.Spans) != 1 || s2.Spans[0].SpanID != origDynID || s2.Spans[0].Level != score.DynSFZ {
		t.Fatalf("in-place replace failed: res=%+v spans=%+v nextID=%d", res2, s2.Spans, s2.NextID)
	}

	// Idempotent no-op
	resNoop, err := sess.Dispatch(score.SetDynamicCommand{StaffID: fx.st1, StartEventID: fx.ev1, Level: &sfz})
	if err != nil || resNoop.Changed || resNoop.CreatedEventID != "" {
		t.Fatalf("expected no-op replace, got res=%+v err=%v", resNoop, err)
	}

	// Explicit null clear
	clearCmd, err := score.UnmarshalCommand([]byte(`{"type":"SetDynamic","staffId":"` + string(fx.st1) + `","startEventId":"` + string(fx.ev1) + `","level":null}`))
	if err != nil {
		t.Fatalf("unmarshal clear: %v", err)
	}
	res3, err := sess.Dispatch(clearCmd)
	if err != nil || !res3.Changed || len(sess.Snapshot().Spans) != 0 {
		t.Fatalf("clear failed: res=%+v err=%v spans=%+v", res3, err, sess.Snapshot().Spans)
	}
	s3JSON := mustEncode(t, sess.Snapshot())

	// Clear absent dynamic is no-op
	resAbs, err := sess.Dispatch(score.SetDynamicCommand{StaffID: fx.st1, StartEventID: fx.ev2, Level: nil})
	if err != nil || resAbs.Changed {
		t.Fatalf("absent clear should be no-op, got res=%+v err=%v", resAbs, err)
	}

	// 3-step Undo / Redo byte-exactness
	for _, want := range []string{s2JSON, s1JSON, baseJSON} {
		if _, err := sess.Undo(); err != nil {
			t.Fatalf("undo failed: %v", err)
		}
		if got := mustEncode(t, sess.Snapshot()); got != want {
			t.Fatalf("undo mismatch:\ngot:  %s\nwant: %s", got, want)
		}
	}
	for _, want := range []string{s1JSON, s2JSON, s3JSON} {
		if _, err := sess.Redo(); err != nil {
			t.Fatalf("redo failed: %v", err)
		}
		if got := mustEncode(t, sess.Snapshot()); got != want {
			t.Fatalf("redo mismatch:\ngot:  %s\nwant: %s", got, want)
		}
	}

	// AC2-B1..B6 negative cases
	badPayloads := []struct {
		raw  string
		code score.DomainErrorCode
	}{
		{`{"type":"SetDynamic","staffId":"` + string(fx.st1) + `","startEventId":"` + string(fx.ev1) + `","level":""}`, score.ErrInvalidSpan},
		{`{"type":"SetDynamic","staffId":"` + string(fx.st1) + `","startEventId":"` + string(fx.ev1) + `","level":"ultra-loud"}`, score.ErrInvalidSpan},
		{`{"type":"SetDynamic","staffId":"` + string(fx.st1) + `","startEventId":"e_999","level":"f"}`, score.ErrInvalidTarget},
		{`{"type":"SetDynamic","staffId":"s_999","startEventId":"` + string(fx.ev1) + `","level":"f"}`, score.ErrInvalidTarget},
		{`{"type":"SetDynamic","staffId":"","startEventId":"` + string(fx.ev1) + `","level":"f"}`, score.ErrInvalidTarget},
		{`{"type":"SetDynamic","staffId":"` + string(fx.st1) + `","startEventId":"","level":"f"}`, score.ErrInvalidTarget},
	}
	for _, tc := range badPayloads {
		cmd, err := score.UnmarshalCommand([]byte(tc.raw))
		if err != nil {
			t.Fatalf("unmarshal %s: %v", tc.raw, err)
		}
		_, _, _, _, _, err = fx.s.Apply(cmd)
		assertDomainErrorCode(t, err, tc.code)
	}
}

func TestSpanDirectionModelAndJSON(t *testing.T) {
	fx := mustNewDirectionFixture(t)

	// JSON omits voiceSlot on SpanDirection and preserves category/text/placement.
	dir := score.Span{
		SpanID: "dir_1", Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1,
		Category: score.DirectionTechnique, Text: "pizz.", Placement: score.DirectionAbove,
	}
	raw, err := json.Marshal(dir)
	if err != nil {
		t.Fatalf("marshal direction: %v", err)
	}
	want := `{"spanId":"dir_1","kind":"direction","staffId":"` + string(fx.st1) + `","startEventId":"` + string(fx.ev1) + `","category":"technique","text":"pizz.","placement":"above"}`
	if string(raw) != want {
		t.Fatalf("direction JSON mismatch:\ngot:  %s\nwant: %s", raw, want)
	}

	// Byte-identical JSON on existing SpanDynamic without direction fields.
	dynRaw, err := json.Marshal(score.Span{SpanID: "dyn_1", Kind: score.SpanDynamic, StaffID: fx.st1, StartEventID: fx.ev1, Level: score.DynMF})
	if err != nil {
		t.Fatal(err)
	}
	wantDyn := `{"spanId":"dyn_1","kind":"dynamic","staffId":"` + string(fx.st1) + `","startEventId":"` + string(fx.ev1) + `","level":"mf"}`
	if string(dynRaw) != wantDyn {
		t.Fatalf("dynamic JSON regression:\ngot:  %s\nwant: %s", dynRaw, wantDyn)
	}

	// Default placements for all 4 categories.
	if score.DirectionTechnique.DefaultPlacement() != score.DirectionAbove ||
		score.DirectionTempo.DefaultPlacement() != score.DirectionAbove ||
		score.DirectionRehearsal.DefaultPlacement() != score.DirectionAbove ||
		score.DirectionExpression.DefaultPlacement() != score.DirectionBelow {
		t.Fatalf("unexpected default placements")
	}

	// Co-location of 4 directions on ev1 + rest + grace anchoring + orphan pruning.
	sess := session.NewFromScore(fx.s)
	specs := []score.Span{
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTechnique, Text: "pizz."},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionExpression, Text: "dolce"},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit."},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionRehearsal, Text: "A"},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.evRest, Category: score.DirectionTempo, Text: "caesura"},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.evGrace, Category: score.DirectionExpression, Text: "leggiero"},
	}
	for _, sp := range specs {
		if _, err := sess.Dispatch(score.AddSpanCommand{Span: sp}); err != nil {
			t.Fatalf("AddSpan %+v failed: %v", sp, err)
		}
	}
	if len(sess.Snapshot().Spans) != 6 {
		t.Fatalf("expected 6 co-located directions, got %d", len(sess.Snapshot().Spans))
	}

	// Orphan pruning preserves all valid co-located directions on ev1.
	withOrphan := sess.Snapshot().Clone()
	orphanID := withOrphan.MintID(score.PrefixDirection)
	withOrphan.Spans = append(withOrphan.Spans, score.Span{
		SpanID: orphanID, Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: "e_9999",
		Category: score.DirectionTempo, Text: "gone", Placement: score.DirectionAbove,
	})
	if err := withOrphan.Validate(); err == nil {
		t.Fatalf("expected orphan direction to fail Validate")
	}
	// Delete m2 triggers reconcileSpans, pruning orphan while keeping all 6 live directions.
	pruned, _, _, _, _, err := withOrphan.Apply(score.DeleteMeasureCommand{MeasureID: fx.m2})
	if err != nil {
		t.Fatalf("DeleteMeasure failed: %v", err)
	}
	if len(pruned.Spans) != 6 {
		t.Fatalf("expected orphan pruned and 6 kept, got %d", len(pruned.Spans))
	}

	// AC3-B1..B9 validation boundaries.
	tp := note.Pitch{Step: note.StepC, Octave: 5}
	if err := (score.Span{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: strings.Repeat("é", 120)}).Validate(); err != nil {
		t.Fatalf("120 multi-byte runes should be valid: %v", err)
	}
	if err := (score.Span{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit.", Placement: ""}).Validate(); err != nil {
		t.Fatalf("empty placement should pass Validate and fall back to default: %v", err)
	}
	badSpans := []score.Span{
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: "mood", Text: "x"},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "   \t\n  "},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: strings.Repeat("é", 121)},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit.", Placement: "middle"},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit.", EndEventID: fx.ev2},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit.", TiePitch: &tp},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit.", Level: score.DynF},
		{Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit.", Direction: score.HairpinCresc},
		{Kind: score.SpanDynamic, StaffID: fx.st1, StartEventID: fx.ev1, Level: score.DynF, Category: score.DirectionTempo},
		{Kind: score.SpanDynamic, StaffID: fx.st1, StartEventID: fx.ev1, Level: score.DynF, Text: "x"},
		{Kind: score.SpanDynamic, StaffID: fx.st1, StartEventID: fx.ev1, Level: score.DynF, Placement: score.DirectionAbove},
		{SpanID: "dyn_1", Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit."},
	}
	for i, sp := range badSpans {
		assertDomainErrorCode(t, sp.Validate(), score.ErrInvalidSpan)
		_ = i
	}
}

func TestUpsertDirectionAndRemoveSpan(t *testing.T) {
	fx := mustNewDirectionFixture(t)
	sess := session.NewFromScore(fx.s)

	// AC4-B7: AddSpan normalizes text and default placement.
	rAdd, err := sess.Dispatch(score.AddSpanCommand{Span: score.Span{
		Kind: score.SpanDirection, StaffID: fx.st1, StartEventID: fx.ev1,
		Category: score.DirectionTempo, Text: "  rit.  ", Placement: "",
	}})
	if err != nil {
		t.Fatalf("AddSpan direction: %v", err)
	}
	if sp := sess.Snapshot().Spans[0]; sp.Text != "rit." || sp.Placement != score.DirectionAbove {
		t.Fatalf("AddSpan did not normalize direction: %+v", sp)
	}

	// Upsert insert expression (default below) with padded text.
	rUp1, err := sess.Dispatch(score.UpsertDirectionCommand{
		StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionExpression, Text: "  dolce  ",
	})
	if err != nil || !rUp1.Changed || !strings.HasPrefix(rUp1.CreatedEventID, "dir_") {
		t.Fatalf("UpsertDirection insert failed: res=%+v err=%v", rUp1, err)
	}
	dirID := score.NodeID(rUp1.CreatedEventID)
	if sp := sess.Snapshot().Spans[1]; sp.Text != "dolce" || sp.Placement != score.DirectionBelow {
		t.Fatalf("expected trimmed dolce/below, got %+v", sp)
	}

	// In-place update preserving SpanID and NextID.
	prevNext := sess.Snapshot().NextID
	rUp2, err := sess.Dispatch(score.UpsertDirectionCommand{
		SpanID: dirID, StaffID: fx.st1, StartEventID: fx.ev1,
		Category: score.DirectionTechnique, Text: "arco", Placement: score.DirectionBelow,
	})
	if err != nil || !rUp2.Changed || rUp2.CreatedEventID != "" || sess.Snapshot().NextID != prevNext {
		t.Fatalf("UpsertDirection update failed: res=%+v err=%v", rUp2, err)
	}

	// Move across measures returns both m1 and m2 in AffectedMeasureIDs.
	rMove, err := sess.Dispatch(score.UpsertDirectionCommand{
		SpanID: dirID, StaffID: fx.st1, StartEventID: fx.evM2,
		Category: score.DirectionTechnique, Text: "arco", Placement: score.DirectionBelow,
	})
	if err != nil || !rMove.Changed {
		t.Fatalf("UpsertDirection move failed: res=%+v err=%v", rMove, err)
	}
	aff := strings.Join(rMove.AffectedMeasures, ",")
	if !strings.Contains(aff, string(fx.m1)) || !strings.Contains(aff, string(fx.m2)) {
		t.Fatalf("expected both %s and %s in affected %v", fx.m1, fx.m2, rMove.AffectedMeasures)
	}

	// Normalized no-op.
	rNoop, err := sess.Dispatch(score.UpsertDirectionCommand{
		SpanID: dirID, StaffID: fx.st1, StartEventID: fx.evM2,
		Category: score.DirectionTechnique, Text: "  arco  ", Placement: score.DirectionBelow,
	})
	if err != nil || rNoop.Changed {
		t.Fatalf("expected no-op update, got res=%+v err=%v", rNoop, err)
	}

	// RemoveSpan + Undo/Redo byte-exact.
	beforeRem := mustEncode(t, sess.Snapshot())
	if _, err := sess.Dispatch(score.RemoveSpanCommand{SpanID: dirID}); err != nil {
		t.Fatalf("RemoveSpan failed: %v", err)
	}
	if _, err := sess.Undo(); err != nil || mustEncode(t, sess.Snapshot()) != beforeRem {
		t.Fatalf("Undo RemoveSpan failed: err=%v", err)
	}
	if _, err := sess.Redo(); err != nil || len(sess.Snapshot().Spans) != 1 {
		t.Fatalf("Redo RemoveSpan failed: err=%v spans=%+v", err, sess.Snapshot().Spans)
	}

	// AC4-B1..B6 negative cases
	_ = rAdd
	fLvl := score.DynF
	_, _, _, _, _, _ = fx.s.Apply(score.SetDynamicCommand{StaffID: fx.st1, StartEventID: fx.ev1, Level: &fLvl})
	badCmds := []struct {
		cmd  score.Command
		code score.DomainErrorCode
	}{
		{score.UpsertDirectionCommand{SpanID: "dir_9999", StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit."}, score.ErrInvalidTarget},
		{score.UpsertDirectionCommand{SpanID: "dyn_1", StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit."}, score.ErrInvalidTarget},
		{score.UpsertDirectionCommand{StaffID: fx.st1, StartEventID: "e_9999", Category: score.DirectionTempo, Text: "rit."}, score.ErrInvalidTarget},
		{score.UpsertDirectionCommand{StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "   "}, score.ErrInvalidSpan},
		{score.UpsertDirectionCommand{StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: strings.Repeat("x", 121)}, score.ErrInvalidSpan},
		{score.UpsertDirectionCommand{StaffID: fx.st1, StartEventID: fx.ev1, Category: score.DirectionTempo, Text: "rit.", Placement: "left"}, score.ErrInvalidSpan},
	}
	for _, tc := range badCmds {
		_, _, _, _, _, err := fx.s.Apply(tc.cmd)
		assertDomainErrorCode(t, err, tc.code)
	}
}

func TestDirectorNoteSchemaAndJSON(t *testing.T) {
	fx := mustNewDirectionFixture(t)

	// AC5-B4: empty slice omitted in JSON.
	if strings.Contains(mustEncode(t, fx.s), `"directorNotes"`) {
		t.Fatalf("empty directorNotes must be omitted in JSON")
	}
	sEmpty := fx.s.Clone()
	sEmpty.DirectorNotes = []score.DirectorNote{}
	if strings.Contains(mustEncode(t, sEmpty), `"directorNotes"`) {
		t.Fatalf("non-nil empty directorNotes must be omitted in JSON")
	}

	// Bar-wide and part-scoped round-trip.
	sNotes := fx.s.Clone()
	id1 := sNotes.MintID(score.PrefixDirectorNote)
	id2 := sNotes.MintID(score.PrefixDirectorNote)
	sNotes.DirectorNotes = []score.DirectorNote{
		{NoteID: id1, MeasureID: fx.m1, Text: "Breathe together before bar 2"},
		{NoteID: id2, MeasureID: fx.m2, PartID: fx.p1, Text: "Soprano watch F# tuning"},
	}
	raw := mustEncode(t, sNotes)
	decoded, err := score.DecodeJSON([]byte(raw))
	if err != nil {
		t.Fatalf("DecodeJSON failed: %v", err)
	}
	if len(decoded.DirectorNotes) != 2 || decoded.DirectorNotes[0].PartID != "" || decoded.DirectorNotes[1].PartID != fx.p1 {
		t.Fatalf("unexpected decoded director notes: %+v", decoded.DirectorNotes)
	}

	// AC5-B1..B3 Unicode rune bounds and trim-before-count.
	if err := (score.DirectorNote{MeasureID: fx.m1, Text: strings.Repeat("♪", 280)}).Validate(); err != nil {
		t.Fatalf("280 multi-byte runes should be valid: %v", err)
	}
	if err := (score.DirectorNote{MeasureID: fx.m1, Text: "  " + strings.Repeat("a", 280) + "  "}).Normalize().Validate(); err != nil {
		t.Fatalf("trimmed 280 runes should be valid: %v", err)
	}
	assertDomainErrorCode(t, (score.DirectorNote{MeasureID: fx.m1, Text: "   \n\t "}).Validate(), score.ErrInvalidScore)
	assertDomainErrorCode(t, (score.DirectorNote{MeasureID: fx.m1, Text: strings.Repeat("é", 281)}).Validate(), score.ErrInvalidScore)
}

func TestUpsertAndRemoveDirectorNote(t *testing.T) {
	fx := mustNewDirectionFixture(t)
	sess := session.NewFromScore(fx.s)

	r1, err := sess.Dispatch(score.UpsertDirectorNoteCommand{MeasureID: fx.m1, Text: "  Breathe before bar 2  "})
	if err != nil || !r1.Changed || !strings.HasPrefix(r1.CreatedEventID, "dn_") {
		t.Fatalf("insert bar-wide note failed: res=%+v err=%v", r1, err)
	}
	dn1 := score.NodeID(r1.CreatedEventID)
	if n := sess.Snapshot().DirectorNotes[0]; n.Text != "Breathe before bar 2" || n.PartID != "" {
		t.Fatalf("unexpected note 1: %+v", n)
	}

	r2, err := sess.Dispatch(score.UpsertDirectorNoteCommand{MeasureID: fx.m2, PartID: fx.p1, Text: "Watch tuning"})
	if err != nil || !r2.Changed {
		t.Fatalf("insert part-scoped note failed: res=%+v err=%v", r2, err)
	}
	dn2 := score.NodeID(r2.CreatedEventID)

	// AC6-B7: promote part-scoped note to bar-wide (full replacement) and move measure.
	rUp, err := sess.Dispatch(score.UpsertDirectorNoteCommand{NoteID: dn2, MeasureID: fx.m1, PartID: "", Text: "All watch tuning"})
	if err != nil || !rUp.Changed || rUp.CreatedEventID != "" {
		t.Fatalf("update failed: res=%+v err=%v", rUp, err)
	}
	if n := sess.Snapshot().DirectorNotes[1]; n.NoteID != dn2 || n.MeasureID != fx.m1 || n.PartID != "" || n.Text != "All watch tuning" {
		t.Fatalf("unexpected updated note: %+v", n)
	}

	// Normalized no-op.
	rNoop, err := sess.Dispatch(score.UpsertDirectorNoteCommand{NoteID: dn2, MeasureID: fx.m1, PartID: "", Text: "  All watch tuning  "})
	if err != nil || rNoop.Changed {
		t.Fatalf("expected no-op update, got res=%+v err=%v", rNoop, err)
	}

	// Remove both -> DirectorNotes == nil and omitted from JSON.
	if _, err := sess.Dispatch(score.RemoveDirectorNoteCommand{NoteID: dn1}); err != nil {
		t.Fatalf("remove dn1: %v", err)
	}
	if _, err := sess.Dispatch(score.RemoveDirectorNoteCommand{NoteID: dn2}); err != nil {
		t.Fatalf("remove dn2: %v", err)
	}
	if sess.Snapshot().DirectorNotes != nil || strings.Contains(mustEncode(t, sess.Snapshot()), `"directorNotes"`) {
		t.Fatalf("expected nil/omitted directorNotes after removing last note, got %+v", sess.Snapshot().DirectorNotes)
	}

	// AC6-B1..B6 negative cases
	badCmds := []struct {
		cmd  score.Command
		code score.DomainErrorCode
	}{
		{score.UpsertDirectorNoteCommand{NoteID: "dn_9999", MeasureID: fx.m1, Text: "x"}, score.ErrInvalidTarget},
		{score.UpsertDirectorNoteCommand{NoteID: "dir_1", MeasureID: fx.m1, Text: "x"}, score.ErrInvalidTarget},
		{score.UpsertDirectorNoteCommand{MeasureID: "m_9999", Text: "x"}, score.ErrInvalidTarget},
		{score.UpsertDirectorNoteCommand{MeasureID: fx.m1, PartID: "p_9999", Text: "x"}, score.ErrInvalidTarget},
		{score.UpsertDirectorNoteCommand{MeasureID: fx.m1, Text: "   "}, score.ErrInvalidScore},
		{score.UpsertDirectorNoteCommand{MeasureID: fx.m1, Text: strings.Repeat("x", 281)}, score.ErrInvalidScore},
		{score.RemoveDirectorNoteCommand{NoteID: "dn_9999"}, score.ErrInvalidTarget},
	}
	for _, tc := range badCmds {
		_, _, _, _, _, err := fx.s.Apply(tc.cmd)
		assertDomainErrorCode(t, err, tc.code)
	}
}

func TestDirectorNotesValidationSpecs(t *testing.T) {
	fx := mustNewDirectionFixture(t)
	muts := []func(s *score.Score){
		func(s *score.Score) {
			s.DirectorNotes = []score.DirectorNote{{NoteID: "", MeasureID: fx.m1, Text: "ok"}}
		},
		func(s *score.Score) {
			s.DirectorNotes = []score.DirectorNote{{NoteID: "dyn_1", MeasureID: fx.m1, Text: "ok"}}
		},
		func(s *score.Score) {
			s.DirectorNotes = []score.DirectorNote{{NoteID: "dn_bad!", MeasureID: fx.m1, Text: "ok"}}
		},
		func(s *score.Score) {
			id := s.MintID(score.PrefixDirectorNote)
			s.DirectorNotes = []score.DirectorNote{
				{NoteID: id, MeasureID: fx.m1, Text: "a"},
				{NoteID: id, MeasureID: fx.m1, Text: "b"},
			}
		},
		func(s *score.Score) {
			id, _ := score.FormatNodeID(score.PrefixDirectorNote, s.NextID)
			s.DirectorNotes = []score.DirectorNote{{NoteID: id, MeasureID: fx.m1, Text: "ok"}}
		},
		func(s *score.Score) {
			id := s.MintID(score.PrefixDirectorNote)
			s.DirectorNotes = []score.DirectorNote{{NoteID: id, MeasureID: "m_9999", Text: "ok"}}
		},
		func(s *score.Score) {
			id := s.MintID(score.PrefixDirectorNote)
			s.DirectorNotes = []score.DirectorNote{{NoteID: id, MeasureID: fx.m1, PartID: "p_9999", Text: "ok"}}
		},
		func(s *score.Score) {
			id := s.MintID(score.PrefixDirectorNote)
			s.DirectorNotes = []score.DirectorNote{{NoteID: id, MeasureID: fx.m1, Text: "   "}}
		},
		func(s *score.Score) {
			id := s.MintID(score.PrefixDirectorNote)
			s.DirectorNotes = []score.DirectorNote{{NoteID: id, MeasureID: fx.m1, Text: strings.Repeat("x", 281)}}
		},
	}
	for i, mutate := range muts {
		cp := fx.s.Clone()
		mutate(cp)
		if err := cp.Validate(); err == nil {
			t.Fatalf("case %d: expected Validate error", i)
		}
	}
}

func TestDirectorNotesPruningAndUndoRedo(t *testing.T) {
	fx := mustNewDirectionFixture(t)
	sess := session.NewFromScore(fx.s)
	if _, err := sess.Dispatch(score.UpsertDirectorNoteCommand{MeasureID: fx.m1, Text: "bar 1 note"}); err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Dispatch(score.UpsertDirectorNoteCommand{MeasureID: fx.m2, PartID: fx.p1, Text: "bar 2 p1"}); err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Dispatch(score.UpsertDirectorNoteCommand{MeasureID: fx.m1, PartID: fx.p2, Text: "bar 1 p2"}); err != nil {
		t.Fatal(err)
	}
	beforeDelM2 := mustEncode(t, sess.Snapshot())

	// DeleteMeasure prunes bar 2 note; Undo restores byte-identically.
	resDel, err := sess.Dispatch(score.DeleteMeasureCommand{MeasureID: fx.m2})
	if err != nil {
		t.Fatalf("DeleteMeasure failed: %v", err)
	}
	if len(sess.Snapshot().DirectorNotes) != 2 || !resDel.Patch.ToDelta(sess.Snapshot()).DirectorNotesChanged {
		t.Fatalf("expected 2 notes after DeleteMeasure, got %+v patch=%+v", sess.Snapshot().DirectorNotes, resDel.Patch)
	}
	if _, err := sess.Undo(); err != nil || mustEncode(t, sess.Snapshot()) != beforeDelM2 {
		t.Fatalf("Undo DeleteMeasure failed to restore director notes: err=%v", err)
	}
	if _, err := sess.Redo(); err != nil || len(sess.Snapshot().DirectorNotes) != 2 {
		t.Fatalf("Redo DeleteMeasure failed: err=%v", err)
	}

	// RemovePart prunes p2 note; Undo restores byte-identically (guards DirectorNotesChanged before StructureChanged).
	beforeRemP2 := mustEncode(t, sess.Snapshot())
	if _, err := sess.Dispatch(score.RemovePartCommand{PartID: fx.p2}); err != nil {
		t.Fatalf("RemovePart failed: %v", err)
	}
	if len(sess.Snapshot().DirectorNotes) != 1 {
		t.Fatalf("expected 1 note after RemovePart, got %+v", sess.Snapshot().DirectorNotes)
	}
	if _, err := sess.Undo(); err != nil || mustEncode(t, sess.Snapshot()) != beforeRemP2 {
		t.Fatalf("Undo RemovePart failed to restore director notes: err=%v", err)
	}
	if _, err := sess.Redo(); err != nil || len(sess.Snapshot().DirectorNotes) != 1 {
		t.Fatalf("Redo RemovePart failed: err=%v", err)
	}
}

func TestDirectorNotesIsolationDeltaAndBatchGuard(t *testing.T) {
	fx := mustNewDirectionFixture(t)
	sess := session.NewFromScore(fx.s)
	if _, err := sess.Dispatch(score.UpsertDirectorNoteCommand{MeasureID: fx.m1, Text: "original"}); err != nil {
		t.Fatal(err)
	}
	orig := sess.Snapshot()
	cp := orig.Clone()
	cp.DirectorNotes[0].Text = "mutated"
	if orig.DirectorNotes[0].Text != "original" {
		t.Fatalf("Clone aliased DirectorNotes slice")
	}

	// Unrelated edit omits directorNotesChanged/directorNotes in Delta JSON.
	resTempo, err := sess.Dispatch(score.SetTempoCommand{BPM: 108})
	if err != nil {
		t.Fatal(err)
	}
	deltaRaw, _ := json.Marshal(resTempo.Patch.ToDelta(sess.Snapshot()))
	if resTempo.Patch.DirectorNotesChanged || strings.Contains(string(deltaRaw), `"directorNotesChanged"`) || strings.Contains(string(deltaRaw), `"directorNotes"`) {
		t.Fatalf("unrelated edit leaked director notes into delta: %s", deltaRaw)
	}

	// BatchCommand add-then-prune resets stale DirectorNotesChanged and SpansChanged snapshots.
	_, notePatch, _, _, _, err := sess.Snapshot().Apply(score.BatchCommand{
		Commands: []score.Command{
			score.UpsertDirectorNoteCommand{MeasureID: fx.m2, Text: "temp"},
			score.DeleteMeasureCommand{MeasureID: fx.m2},
		},
	})
	if err != nil {
		t.Fatalf("note batch failed: %v", err)
	}
	if notePatch.DirectorNotesChanged {
		t.Fatalf("expected stale DirectorNotesChanged patch reset on add-then-prune batch")
	}

	batchSess := session.NewFromScore(fx.s)
	_, dirPatch, _, _, _, err := batchSess.Snapshot().Apply(score.BatchCommand{
		Commands: []score.Command{
			score.UpsertDirectionCommand{StaffID: fx.st1, StartEventID: fx.evM2, Category: score.DirectionTempo, Text: "temp"},
			score.DeleteMeasureCommand{MeasureID: fx.m2},
		},
	})
	if err != nil {
		t.Fatalf("direction batch failed: %v", err)
	}
	if dirPatch.SpansChanged {
		t.Fatalf("expected stale SpansChanged patch reset on add-then-prune batch")
	}
	if _, err := batchSess.Dispatch(score.BatchCommand{
		Commands: []score.Command{
			score.UpsertDirectionCommand{StaffID: fx.st1, StartEventID: fx.evM2, Category: score.DirectionTempo, Text: "temp"},
			score.UpsertDirectorNoteCommand{MeasureID: fx.m2, Text: "temp"},
			score.DeleteMeasureCommand{MeasureID: fx.m2},
		},
	}); err != nil {
		t.Fatalf("combined batch dispatch failed: %v", err)
	}
	if _, err := batchSess.Undo(); err != nil {
		t.Fatalf("batch undo failed: %v", err)
	}
	if _, err := batchSess.Redo(); err != nil {
		t.Fatalf("batch redo failed: %v", err)
	}
	if len(batchSess.Snapshot().Spans) != 0 || len(batchSess.Snapshot().DirectorNotes) != 0 {
		t.Fatalf("expected zero dangling spans/notes after batch undo/redo")
	}
}
