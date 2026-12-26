// Package lint provides a zero-float, pure-Go choral voice-leading and tessitura linter.
package lint

import (
	"fmt"
	"hash/fnv"
	"sort"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// LintCode enumerates deterministic choral diagnostic identifiers.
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
	ID        string       `json:"id"`
	Code      LintCode     `json:"code"`
	Severity  LintSeverity `json:"severity"`
	Message   string       `json:"message"`
	EventIDs  []string     `json:"eventIds"`
	PartIDs   []string     `json:"partIds"`
	MeasureID string       `json:"measureId"`
	mIdx      int
	startBeat measure.Fraction
}

// Key returns the deterministic deduplication key for this diagnostic.
func (d Diagnostic) Key() string { return d.ID }

// Validate checks that the diagnostic carries a code, severity, and anchor eventIds.
func (d Diagnostic) Validate() error {
	if d.Code == "" || d.Severity == "" || len(d.EventIDs) == 0 {
		return score.NewDomainError(score.ErrInvalidScore, "invalid lint diagnostic")
	}
	return nil
}

// Linter defines the 1-method pure choral lint port (<= 4 methods).
type Linter interface {
	Analyze(s *score.Score) []Diagnostic
}

// ChoralLinter implements Linter for sounding SATB vocal parts.
type ChoralLinter struct{}

type tessituraBounds struct {
	minMIDI int
	maxMIDI int
	strain  int
}

var satbTessitura = map[score.PartRole]tessituraBounds{
	score.RoleSoprano: {minMIDI: 60, maxMIDI: 79, strain: 79},
	score.RoleAlto:    {minMIDI: 55, maxMIDI: 74, strain: -1},
	score.RoleTenor:   {minMIDI: 48, maxMIDI: 67, strain: 67},
	score.RoleBass:    {minMIDI: 41, maxMIDI: 62, strain: -1},
}

type eventMIDIKey struct {
	eventID string
	midi    int
}

type vocalSpan struct {
	partID       string
	role         score.PartRole
	headEventID  string
	measureID    string
	measureIdx   int
	midi         int
	startBeat    measure.Fraction
	endBeat      measure.Fraction
	durationBeat measure.Fraction
}

type voiceLeadSpan struct {
	partID      string
	headEventID string
	measureID   string
	measureIdx  int
	topMIDI     int
	bottomMIDI  int
	startBeat   measure.Fraction
	endBeat     measure.Fraction
}

// Analyze inspects sounding SATB vocal parts in s and emits deterministic diagnostics (< 1ms SLA).
func (ChoralLinter) Analyze(s *score.Score) []Diagnostic {
	if s == nil || len(s.MeasureMap) == 0 {
		return []Diagnostic{}
	}

	barCount := len(s.MeasureMap)
	barStarts := make([]measure.Fraction, barCount)
	cur := measure.Fraction{Num: 0, Den: 1}
	for i := 0; i < barCount; i++ {
		barStarts[i] = cur
		cur, _ = cur.Add(s.EffectiveCapacity(i))
	}

	// Build event and duration lookup across vocal parts for tie resolution & coalescing.
	evByID := make(map[string]note.Event)
	durByID := make(map[string]measure.Fraction)
	for _, p := range s.Parts {
		if !p.IsVocal() || len(p.Staves) == 0 {
			continue
		}
		for _, m := range p.Staves[0].Measures {
			if len(m.Voices) == 0 {
				continue
			}
			for _, ev := range m.Voices[0].Events {
				evByID[ev.EventID] = ev
				durByID[ev.EventID] = ev.Duration
			}
		}
	}

	tieNext := make(map[eventMIDIKey]string)
	tiePrev := make(map[eventMIDIKey]string)
	for _, sp := range s.Spans {
		if sp.Kind != score.SpanTie {
			continue
		}
		startEv, okS := evByID[string(sp.StartEventID)]
		endEv, okE := evByID[string(sp.EndEventID)]
		if !okS || !okE {
			continue
		}
		midi, err := sp.ResolveTieMIDI(startEv, endEv)
		if err != nil {
			continue
		}
		tieNext[eventMIDIKey{eventID: startEv.EventID, midi: midi}] = endEv.EventID
		tiePrev[eventMIDIKey{eventID: endEv.EventID, midi: midi}] = startEv.EventID
	}

	spansByRole := make(map[score.PartRole][]vocalSpan)
	leadByRole := make(map[score.PartRole][]voiceLeadSpan)
	for _, p := range s.Parts {
		if !p.IsVocal() || len(p.Staves) == 0 {
			continue
		}
		partShift := p.Transpose.Semitones()
		for mIdx, m := range p.Staves[0].Measures {
			if len(m.Voices) == 0 {
				continue
			}
			pos := barStarts[mIdx]
			for _, ev := range m.Voices[0].Events {
				if ev.IsPitched() && !ev.IsGrace() {
					top, _ := ev.TopPitch()
					bot, _ := ev.BottomPitch()
					evEnd, _ := pos.Add(ev.Duration)
					leadByRole[p.Role] = append(leadByRole[p.Role], voiceLeadSpan{
						partID:      string(p.PartID),
						headEventID: ev.EventID,
						measureID:   string(m.MeasureID),
						measureIdx:  mIdx,
						topMIDI:     top.MIDI() + partShift,
						bottomMIDI:  bot.MIDI() + partShift,
						startBeat:   pos,
						endBeat:     evEnd,
					})
					for _, pt := range ev.AllPitches() {
						writtenMIDI := pt.MIDI()
						if tiePrev[eventMIDIKey{eventID: ev.EventID, midi: writtenMIDI}] != "" {
							continue
						}
						totalDur := ev.Duration
						curID := ev.EventID
						for nxt, ok := tieNext[eventMIDIKey{eventID: curID, midi: writtenMIDI}]; ok; nxt, ok = tieNext[eventMIDIKey{eventID: curID, midi: writtenMIDI}] {
							if d, exists := durByID[nxt]; exists {
								totalDur, _ = totalDur.Add(d)
							}
							curID = nxt
						}
						endBeat, _ := pos.Add(totalDur)
						spansByRole[p.Role] = append(spansByRole[p.Role], vocalSpan{
							partID:       string(p.PartID),
							role:         p.Role,
							headEventID:  ev.EventID,
							measureID:    string(m.MeasureID),
							measureIdx:   mIdx,
							midi:         writtenMIDI + partShift,
							startBeat:    pos,
							endBeat:      endBeat,
							durationBeat: totalDur,
						})
					}
				}
				pos, _ = pos.Add(ev.Duration)
			}
		}
	}

	var diags []Diagnostic
	strainDur := measure.Fraction{Num: 3, Den: 4}

	// 1. Tessitura & sustained strain checks (coalesced across per-pitch ties).
	for _, role := range []score.PartRole{score.RoleSoprano, score.RoleAlto, score.RoleTenor, score.RoleBass} {
		bounds := satbTessitura[role]
		for _, sp := range spansByRole[role] {
			if sp.midi > bounds.maxMIDI {
				diags = append(diags, makeDiag(CodeTessituraHigh, SeverityWarning,
					fmt.Sprintf("%s pitch MIDI %d exceeds tessitura ceiling %d", role, sp.midi, bounds.maxMIDI),
					[]string{sp.headEventID}, []string{sp.partID}, sp.measureID, sp.measureIdx, sp.startBeat))
			} else if sp.midi < bounds.minMIDI {
				diags = append(diags, makeDiag(CodeTessituraLow, SeverityWarning,
					fmt.Sprintf("%s pitch MIDI %d below tessitura floor %d", role, sp.midi, bounds.minMIDI),
					[]string{sp.headEventID}, []string{sp.partID}, sp.measureID, sp.measureIdx, sp.startBeat))
			} else if bounds.strain > 0 && sp.midi == bounds.strain && sp.durationBeat.Cmp(strainDur) >= 0 {
				diags = append(diags, makeDiag(CodeTessituraStrain, SeverityInfo,
					fmt.Sprintf("%s sustained top-of-range MIDI %d >= 3/4", role, sp.midi),
					[]string{sp.headEventID}, []string{sp.partID}, sp.measureID, sp.measureIdx, sp.startBeat))
			}
		}
	}

	// 2. Build exact rational time grid across all vocal voice-leading spans.
	grid := collectRationalGrid(leadByRole)
	if len(grid) >= 2 {
		adjacentPairs := [][2]score.PartRole{
			{score.RoleSoprano, score.RoleAlto},
			{score.RoleAlto, score.RoleTenor},
			{score.RoleTenor, score.RoleBass},
		}
		seenCross := make(map[[2]string]bool)
		for _, pair := range adjacentPairs {
			uSpans := leadByRole[pair[0]]
			lSpans := leadByRole[pair[1]]
			if len(uSpans) == 0 || len(lSpans) == 0 {
				continue
			}
			for i := 0; i < len(grid)-1; i++ {
				a := grid[i]
				u, okU := leadSpanAt(uSpans, a)
				l, okL := leadSpanAt(lSpans, a)
				if !okU || !okL || u.bottomMIDI >= l.topMIDI {
					continue
				}
				key := [2]string{u.headEventID, l.headEventID}
				if seenCross[key] {
					continue
				}
				seenCross[key] = true
				diags = append(diags, makeDiag(CodeVoiceCrossing, SeverityWarning,
					fmt.Sprintf("voice crossing between %s (%d) and %s (%d)", pair[0], u.bottomMIDI, pair[1], l.topMIDI),
					[]string{u.headEventID, l.headEventID}, []string{u.partID, l.partID},
					u.measureID, u.measureIdx, a))
			}
		}

		allPairs := [][2]score.PartRole{
			{score.RoleSoprano, score.RoleAlto},
			{score.RoleSoprano, score.RoleTenor},
			{score.RoleSoprano, score.RoleBass},
			{score.RoleAlto, score.RoleTenor},
			{score.RoleAlto, score.RoleBass},
			{score.RoleTenor, score.RoleBass},
		}
		seenPar := make(map[string]bool)
		for _, pair := range allPairs {
			uSpans := leadByRole[pair[0]]
			lSpans := leadByRole[pair[1]]
			if len(uSpans) == 0 || len(lSpans) == 0 {
				continue
			}
			for i := 0; i < len(grid)-2; i++ {
				t0, t1 := grid[i], grid[i+1]
				u1, okU1 := leadSpanAt(uSpans, t0)
				l1, okL1 := leadSpanAt(lSpans, t0)
				u2, okU2 := leadSpanAt(uSpans, t1)
				l2, okL2 := leadSpanAt(lSpans, t1)
				if !okU1 || !okL1 || !okU2 || !okL2 {
					continue
				}
				du := u2.topMIDI - u1.topMIDI
				dl := l2.bottomMIDI - l1.bottomMIDI
				if !((du > 0 && dl > 0) || (du < 0 && dl < 0)) {
					continue
				}
				d1 := absInt(u1.topMIDI - l1.bottomMIDI)
				d2 := absInt(u2.topMIDI - l2.bottomMIDI)
				var code LintCode
				if d1 > 0 && d2 > 0 && d1%12 == 7 && d2%12 == 7 {
					code = CodeParallelFifth
				} else if d1%12 == 0 && d2%12 == 0 {
					code = CodeParallelOctave
				} else {
					continue
				}
				dedup := fmt.Sprintf("%s|%s|%s|%s|%s", code, u1.headEventID, l1.headEventID, u2.headEventID, l2.headEventID)
				if seenPar[dedup] {
					continue
				}
				seenPar[dedup] = true
				diags = append(diags, makeDiag(code, SeverityWarning,
					fmt.Sprintf("%s between %s and %s", code, pair[0], pair[1]),
					[]string{u1.headEventID, l1.headEventID, u2.headEventID, l2.headEventID},
					[]string{u1.partID, l1.partID}, u2.measureID, u2.measureIdx, t1))
			}
		}
	}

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
	if diags == nil {
		return []Diagnostic{}
	}
	return diags
}

func collectRationalGrid(spansByRole map[score.PartRole][]voiceLeadSpan) []measure.Fraction {
	seen := make(map[string]measure.Fraction)
	for _, list := range spansByRole {
		for _, sp := range list {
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
	// Spans are sorted by startBeat.
	idx := sort.Search(len(list), func(i int) bool {
		return list[i].startBeat.Cmp(beat) > 0
	}) - 1
	if idx < 0 {
		return voiceLeadSpan{}, false
	}
	sp := list[idx]
	if beat.Cmp(sp.startBeat) >= 0 && beat.Cmp(sp.endBeat) < 0 {
		return sp, true
	}
	return voiceLeadSpan{}, false
}

func makeDiag(code LintCode, sev LintSeverity, msg string, eventIDs, partIDs []string, measureID string, mIdx int, beat measure.Fraction) Diagnostic {
	h := fnv.New64a()
	_, _ = h.Write([]byte(code))
	for _, id := range eventIDs {
		_, _ = h.Write([]byte("|"))
		_, _ = h.Write([]byte(id))
	}
	return Diagnostic{
		ID:        fmt.Sprintf("lint_%016x", h.Sum64()),
		Code:      code,
		Severity:  sev,
		Message:   msg,
		EventIDs:  eventIDs,
		PartIDs:   partIDs,
		MeasureID: measureID,
		mIdx:      mIdx,
		startBeat: beat,
	}
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
