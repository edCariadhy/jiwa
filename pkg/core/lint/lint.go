// Package lint provides a zero-float, pure-Go ensemble rule-pack linter.
package lint

import (
	"fmt"
	"hash/fnv"
	"sort"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// LintCode enumerates deterministic lint diagnostic identifiers.
type LintCode string

const (
	CodeTessituraHigh   LintCode = "TESSITURA_HIGH"
	CodeTessituraLow    LintCode = "TESSITURA_LOW"
	CodeTessituraStrain LintCode = "TESSITURA_STRAIN"
	CodeParallelFifth   LintCode = "PARALLEL_FIFTH"
	CodeParallelOctave  LintCode = "PARALLEL_OCTAVE"
	CodeVoiceCrossing   LintCode = "VOICE_CROSSING"
)

// LintSeverity distinguishes advisory strain notes from voice-leading/range warnings.
type LintSeverity string

const (
	SeverityInfo    LintSeverity = "info"
	SeverityWarning LintSeverity = "warning"
)

// Diagnostic is an immutable lint finding anchored to stable AST eventIds.
type Diagnostic struct {
	ID         string       `json:"id"`
	Code       LintCode     `json:"code"`
	Severity   LintSeverity `json:"severity"`
	Message    string       `json:"message"`
	EventIDs   []string     `json:"eventIds"`
	PartIDs    []string     `json:"partIds"`
	MeasureID  string       `json:"measureId"`
	RulePackID string       `json:"rulePackId,omitempty"`
	mIdx       int
	startBeat  measure.Fraction
}

func (d Diagnostic) Key() string { return d.ID }
func (d Diagnostic) Validate() error {
	if d.Code == "" || d.Severity == "" || len(d.EventIDs) == 0 {
		return score.NewDomainError(score.ErrInvalidScore, "invalid lint diagnostic")
	}
	return nil
}

// Linter defines the 1-method pure lint port (<= 4 methods).
type Linter interface {
	Analyze(s *score.Score) []Diagnostic
}

// ChoralLinter implements Linter using the built-in immutable choral SATB rule pack.
type ChoralLinter struct{}

func (ChoralLinter) Analyze(s *score.Score) []Diagnostic {
	return AnalyzeWithPack(s, builtinChoralPack)
}

type eventMIDIKey struct {
	eventID string
	midi    int
}
type rangeDedupKey struct {
	code    LintCode
	eventID string
}
type rangeCandidate struct {
	partID, measureID string
	role              score.PartRole
	mIdx, midi        int
	startBeat, dur    measure.Fraction
	code              LintCode
	severity          LintSeverity
	rule              PartRangeRule
}
type partScanCtx struct {
	partID string
	role   score.PartRole
	shift  int
	rule   PartRangeRule
}
type voiceLeadSpan struct {
	partID, headEventID, measureID  string
	measureIdx, topMIDI, bottomMIDI int
	startBeat, endBeat              measure.Fraction
}
type voiceLeadTrack struct {
	partID                   string
	role                     score.PartRole
	roleRank, partIdx, staff int
	spans                    []voiceLeadSpan
}
type lintContext struct {
	score            *score.Score
	pack             RulePack
	barStarts        []measure.Fraction
	durByID          map[string]measure.Fraction
	tieNext, tiePrev map[eventMIDIKey]string
}
type parallelCtx struct {
	grid   []measure.Fraction
	cfg    VoiceLeadingConfig
	packID string
	seen   map[string]bool
}
type diagSpec struct {
	code, packID, measureID, msg string
	sev                          LintSeverity
	eventIDs, partIDs            []string
	mIdx                         int
	beat                         measure.Fraction
}

// AnalyzeWithPack evaluates s against pack without mutating either input.
// Returns a non-nil slice sorted deterministically by (measureIndex, startBeat, code, id).
func AnalyzeWithPack(s *score.Score, pack RulePack) []Diagnostic {
	if s == nil || len(s.MeasureMap) == 0 || pack.IsDisabled() {
		return []Diagnostic{}
	}
	barStarts := buildBarStarts(s)
	evByID, durByID := indexRelevantEvents(s, pack)
	tieNext, tiePrev := buildTieIndex(s.Spans, evByID)
	ctx := lintContext{score: s, pack: pack, barStarts: barStarts, durByID: durByID, tieNext: tieNext, tiePrev: tiePrev}

	var diags []Diagnostic
	if len(pack.Ranges) > 0 {
		diags = collectRangeDiagnostics(&ctx)
	}
	if pack.VoiceLeading.HasChecks() && len(pack.VoiceLeading.RoleOrder) > 0 {
		diags = append(diags, collectVoiceLeadingDiagnostics(s, pack, barStarts)...)
	}
	sortDiagnostics(diags)
	if len(diags) == 0 {
		return []Diagnostic{}
	}
	return diags
}

func buildBarStarts(s *score.Score) []measure.Fraction {
	barStarts := make([]measure.Fraction, len(s.MeasureMap))
	cur := measure.Fraction{Num: 0, Den: 1}
	for i := range s.MeasureMap {
		barStarts[i] = cur
		cur, _ = cur.Add(s.EffectiveCapacity(i))
	}
	return barStarts
}

func isPartRelevant(role score.PartRole, pack RulePack) bool {
	if _, ok := pack.Ranges[role]; ok {
		return true
	}
	if !pack.VoiceLeading.HasChecks() {
		return false
	}
	_, ok := pack.VoiceLeading.RoleRank(role)
	return ok
}

func indexRelevantEvents(s *score.Score, pack RulePack) (map[string]note.Event, map[string]measure.Fraction) {
	evByID := make(map[string]note.Event)
	durByID := make(map[string]measure.Fraction)
	for _, p := range s.Parts {
		if !isPartRelevant(p.Role, pack) {
			continue
		}
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						evByID[ev.EventID] = ev
						durByID[ev.EventID] = ev.Duration
					}
				}
			}
		}
	}
	return evByID, durByID
}

func buildTieIndex(spans []score.Span, evByID map[string]note.Event) (map[eventMIDIKey]string, map[eventMIDIKey]string) {
	tieNext, tiePrev := make(map[eventMIDIKey]string), make(map[eventMIDIKey]string)
	for _, sp := range spans {
		if sp.Kind != score.SpanTie {
			continue
		}
		startEv, okS := evByID[string(sp.StartEventID)]
		endEv, okE := evByID[string(sp.EndEventID)]
		if !okS || !okE {
			continue
		}
		if midi, err := sp.ResolveTieMIDI(startEv, endEv); err == nil {
			tieNext[eventMIDIKey{startEv.EventID, midi}] = endEv.EventID
			tiePrev[eventMIDIKey{endEv.EventID, midi}] = startEv.EventID
		}
	}
	return tieNext, tiePrev
}

func collectRangeDiagnostics(ctx *lintContext) []Diagnostic {
	bestByKey := make(map[rangeDedupKey]rangeCandidate)
	for _, p := range ctx.score.Parts {
		rule, ok := ctx.pack.RangeFor(p.Role)
		if !ok {
			continue
		}
		ps := partScanCtx{partID: string(p.PartID), role: p.Role, shift: p.Transpose.Semitones(), rule: rule}
		for _, st := range p.Staves {
			scanStaffRanges(ps, st, ctx, bestByKey)
		}
	}
	diags := make([]Diagnostic, 0, len(bestByKey))
	for key, cand := range bestByKey {
		diags = append(diags, formatRangeDiagnostic(key.eventID, cand, ctx.pack.ID))
	}
	return diags
}

func scanStaffRanges(ps partScanCtx, st score.Staff, ctx *lintContext, best map[rangeDedupKey]rangeCandidate) {
	for mIdx, m := range st.Measures {
		if mIdx >= len(ctx.barStarts) {
			break
		}
		for _, v := range m.Voices {
			pos := ctx.barStarts[mIdx]
			for _, ev := range v.Events {
				if ev.IsPitched() && !ev.IsGrace() {
					evalEventRanges(ps, m.MeasureID, mIdx, pos, ev, ctx, best)
				}
				pos, _ = pos.Add(ev.Duration)
			}
		}
	}
}

func evalEventRanges(ps partScanCtx, mID score.NodeID, mIdx int, pos measure.Fraction, ev note.Event, ctx *lintContext, best map[rangeDedupKey]rangeCandidate) {
	for _, pt := range ev.AllPitches() {
		writtenMIDI := pt.MIDI()
		if _, isCont := ctx.tiePrev[eventMIDIKey{ev.EventID, writtenMIDI}]; isCont {
			continue
		}
		totalDur := coalesceTieDuration(ev.EventID, writtenMIDI, ev.Duration, ctx)
		soundingMIDI := writtenMIDI + ps.shift
		code, sev, violated := ps.rule.EvaluatePitch(soundingMIDI, totalDur)
		if !violated {
			continue
		}
		key := rangeDedupKey{code: code, eventID: ev.EventID}
		cand := rangeCandidate{
			partID: ps.partID, role: ps.role, measureID: string(mID), mIdx: mIdx,
			startBeat: pos, code: code, severity: sev, midi: soundingMIDI, dur: totalDur, rule: ps.rule,
		}
		if prev, exists := best[key]; !exists || isMoreExtremeCandidate(cand, prev) {
			best[key] = cand
		}
	}
}

func coalesceTieDuration(startID string, writtenMIDI int, startDur measure.Fraction, ctx *lintContext) measure.Fraction {
	totalDur, curID := startDur, startID
	var visited map[string]bool
	for nxt, ok := ctx.tieNext[eventMIDIKey{curID, writtenMIDI}]; ok; nxt, ok = ctx.tieNext[eventMIDIKey{curID, writtenMIDI}] {
		if visited == nil {
			visited = map[string]bool{startID: true}
		}
		if visited[nxt] {
			return totalDur
		}
		visited[nxt] = true
		if d, exists := ctx.durByID[nxt]; exists {
			totalDur, _ = totalDur.Add(d)
		}
		curID = nxt
	}
	return totalDur
}

func isMoreExtremeCandidate(cand, prev rangeCandidate) bool {
	if cand.code == CodeTessituraLow && cand.midi != prev.midi {
		return cand.midi < prev.midi
	}
	if cand.midi != prev.midi {
		return cand.midi > prev.midi
	}
	return cand.dur.Cmp(prev.dur) > 0
}

func formatRangeDiagnostic(eventID string, c rangeCandidate, packID string) Diagnostic {
	msg := fmt.Sprintf("%s sustained top-of-range MIDI %d >= %s", c.role, c.midi, c.rule.EffectiveStrainDuration().String())
	if c.code == CodeTessituraHigh {
		msg = fmt.Sprintf("%s pitch MIDI %d exceeds tessitura ceiling %d", c.role, c.midi, c.rule.MaxMIDI)
	} else if c.code == CodeTessituraLow {
		msg = fmt.Sprintf("%s pitch MIDI %d below tessitura floor %d", c.role, c.midi, c.rule.MinMIDI)
	}
	return makeDiag(diagSpec{code: string(c.code), sev: c.severity, msg: msg, eventIDs: []string{eventID}, partIDs: []string{c.partID}, measureID: c.measureID, packID: packID, mIdx: c.mIdx, beat: c.startBeat})
}

func collectVoiceLeadingDiagnostics(s *score.Score, pack RulePack, barStarts []measure.Fraction) []Diagnostic {
	tracks := collectVoiceLeadingTracks(s, pack.VoiceLeading, barStarts)
	grid := collectRationalGrid(tracks)
	if len(grid) < 2 {
		return nil
	}
	var diags []Diagnostic
	if pack.VoiceLeading.VoiceCrossing {
		diags = append(diags, checkVoiceCrossings(tracks, grid, pack.ID)...)
	}
	if pack.VoiceLeading.ParallelFifths || pack.VoiceLeading.ParallelOctaves {
		pctx := parallelCtx{grid: grid, cfg: pack.VoiceLeading, packID: pack.ID, seen: make(map[string]bool)}
		for a := 0; a < len(tracks); a++ {
			for b := a + 1; b < len(tracks); b++ {
				diags = append(diags, checkTrackPairParallels(tracks[a], tracks[b], &pctx)...)
			}
		}
	}
	return diags
}

func collectVoiceLeadingTracks(s *score.Score, cfg VoiceLeadingConfig, barStarts []measure.Fraction) []voiceLeadTrack {
	var tracks []voiceLeadTrack
	for pIdx, p := range s.Parts {
		rank, ok := cfg.RoleRank(p.Role)
		if !ok {
			continue
		}
		shift := p.Transpose.Semitones()
		for sIdx, st := range p.Staves {
			if spans := extractStaffLeadSpans(string(p.PartID), shift, st, barStarts); len(spans) > 0 {
				tracks = append(tracks, voiceLeadTrack{string(p.PartID), p.Role, rank, pIdx, sIdx, spans})
			}
		}
	}
	sort.SliceStable(tracks, func(i, j int) bool {
		if tracks[i].roleRank != tracks[j].roleRank {
			return tracks[i].roleRank < tracks[j].roleRank
		}
		if tracks[i].partIdx != tracks[j].partIdx {
			return tracks[i].partIdx < tracks[j].partIdx
		}
		return tracks[i].staff < tracks[j].staff
	})
	return tracks
}

func extractStaffLeadSpans(partID string, shift int, st score.Staff, barStarts []measure.Fraction) []voiceLeadSpan {
	var spans []voiceLeadSpan
	for mIdx, m := range st.Measures {
		if mIdx >= len(barStarts) || len(m.Voices) == 0 {
			continue
		}
		pos := barStarts[mIdx]
		for _, ev := range m.Voices[0].Events {
			if ev.IsPitched() && !ev.IsGrace() {
				top, _ := ev.TopPitch()
				bot, _ := ev.BottomPitch()
				evEnd, _ := pos.Add(ev.Duration)
				spans = append(spans, voiceLeadSpan{partID, ev.EventID, string(m.MeasureID), mIdx, top.MIDI() + shift, bot.MIDI() + shift, pos, evEnd})
			}
			pos, _ = pos.Add(ev.Duration)
		}
	}
	return spans
}

func checkVoiceCrossings(tracks []voiceLeadTrack, grid []measure.Fraction, packID string) []Diagnostic {
	var diags []Diagnostic
	seen := make(map[[2]string]bool)
	for k := 0; k < len(tracks)-1; k++ {
		upper, lower := tracks[k], tracks[k+1]
		for i := 0; i < len(grid)-1; i++ {
			u, okU := leadSpanAt(upper.spans, grid[i])
			l, okL := leadSpanAt(lower.spans, grid[i])
			key := [2]string{u.headEventID, l.headEventID}
			if !okU || !okL || u.bottomMIDI >= l.topMIDI || seen[key] {
				continue
			}
			seen[key] = true
			msg := fmt.Sprintf("voice crossing between %s (%d) and %s (%d)", upper.role, u.bottomMIDI, lower.role, l.topMIDI)
			diags = append(diags, makeDiag(diagSpec{code: string(CodeVoiceCrossing), sev: SeverityWarning, msg: msg, eventIDs: []string{u.headEventID, l.headEventID}, partIDs: []string{u.partID, l.partID}, measureID: u.measureID, packID: packID, mIdx: u.measureIdx, beat: grid[i]}))
		}
	}
	return diags
}

func checkTrackPairParallels(upper, lower voiceLeadTrack, pctx *parallelCtx) []Diagnostic {
	var diags []Diagnostic
	for i := 0; i < len(pctx.grid)-2; i++ {
		t0, t1 := pctx.grid[i], pctx.grid[i+1]
		u1, okU1 := leadSpanAt(upper.spans, t0)
		l1, okL1 := leadSpanAt(lower.spans, t0)
		u2, okU2 := leadSpanAt(upper.spans, t1)
		l2, okL2 := leadSpanAt(lower.spans, t1)
		if !okU1 || !okL1 || !okU2 || !okL2 {
			continue
		}
		code, ok := classifyParallelMotion(u1.topMIDI, l1.bottomMIDI, u2.topMIDI, l2.bottomMIDI, pctx.cfg)
		dedup := fmt.Sprintf("%s|%s|%s|%s|%s", code, u1.headEventID, l1.headEventID, u2.headEventID, l2.headEventID)
		if !ok || pctx.seen[dedup] {
			continue
		}
		pctx.seen[dedup] = true
		msg := fmt.Sprintf("%s between %s and %s", code, upper.role, lower.role)
		diags = append(diags, makeDiag(diagSpec{code: string(code), sev: SeverityWarning, msg: msg, eventIDs: []string{u1.headEventID, l1.headEventID, u2.headEventID, l2.headEventID}, partIDs: []string{u1.partID, l1.partID}, measureID: u2.measureID, packID: pctx.packID, mIdx: u2.measureIdx, beat: t1}))
	}
	return diags
}

func classifyParallelMotion(u1, l1, u2, l2 int, cfg VoiceLeadingConfig) (LintCode, bool) {
	du, dl := u2-u1, l2-l1
	if !((du > 0 && dl > 0) || (du < 0 && dl < 0)) {
		return "", false
	}
	d1, d2 := absInt(u1-l1), absInt(u2-l2)
	if cfg.ParallelFifths && d1 > 0 && d2 > 0 && d1%12 == 7 && d2%12 == 7 {
		return CodeParallelFifth, true
	}
	if cfg.ParallelOctaves && d1%12 == 0 && d2%12 == 0 {
		return CodeParallelOctave, true
	}
	return "", false
}

func collectRationalGrid(tracks []voiceLeadTrack) []measure.Fraction {
	seen := make(map[string]measure.Fraction)
	for _, tr := range tracks {
		for _, sp := range tr.spans {
			seen[sp.startBeat.String()] = sp.startBeat
			seen[sp.endBeat.String()] = sp.endBeat
		}
	}
	grid := make([]measure.Fraction, 0, len(seen))
	for _, f := range seen {
		grid = append(grid, f)
	}
	sort.Slice(grid, func(i, j int) bool { return grid[i].Cmp(grid[j]) < 0 })
	return grid
}

func leadSpanAt(list []voiceLeadSpan, beat measure.Fraction) (voiceLeadSpan, bool) {
	idx := sort.Search(len(list), func(i int) bool { return list[i].startBeat.Cmp(beat) > 0 }) - 1
	if idx < 0 {
		return voiceLeadSpan{}, false
	}
	sp := list[idx]
	if beat.Cmp(sp.startBeat) >= 0 && beat.Cmp(sp.endBeat) < 0 {
		return sp, true
	}
	return voiceLeadSpan{}, false
}

func sortDiagnostics(diags []Diagnostic) {
	sort.Slice(diags, func(i, j int) bool {
		if diags[i].mIdx != diags[j].mIdx {
			return diags[i].mIdx < diags[j].mIdx
		}
		if cmp := diags[i].startBeat.Cmp(diags[j].startBeat); cmp != 0 {
			return cmp < 0
		}
		if diags[i].Code != diags[j].Code {
			return diags[i].Code < diags[j].Code
		}
		return diags[i].ID < diags[j].ID
	})
}

func makeDiag(sp diagSpec) Diagnostic {
	h := fnv.New64a()
	_, _ = h.Write([]byte(sp.code))
	for _, id := range sp.eventIDs {
		_, _ = h.Write([]byte("|"))
		_, _ = h.Write([]byte(id))
	}
	return Diagnostic{
		ID: fmt.Sprintf("lint_%016x", h.Sum64()), Code: LintCode(sp.code), Severity: sp.sev, Message: sp.msg,
		EventIDs: sp.eventIDs, PartIDs: sp.partIDs, MeasureID: sp.measureID, RulePackID: sp.packID,
		mIdx: sp.mIdx, startBeat: sp.beat,
	}
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
