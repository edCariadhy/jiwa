package playback

import (
	"hash/fnv"
	"sort"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	timbrePresetPizzicato score.TimbrePresetID = "pizzicato-strings"
	timbrePresetBowed     score.TimbrePresetID = "bowed-strings"
)

type eventTiming struct {
	onsetBeat measure.Fraction
	endBeat   measure.Fraction
	staffID   score.NodeID
	event     note.Event
}

type dynPoint struct {
	beat        measure.Fraction
	velocity    int
	strictAfter bool
}

func (d dynPoint) appliesAt(beat measure.Fraction, includeStrictAfter bool) (matched, past bool) {
	cmp := d.beat.Cmp(beat)
	if cmp > 0 {
		return false, true
	}
	return cmp < 0 || includeStrictAfter || !d.strictAfter, false
}

type accentPoint struct {
	beat  measure.Fraction
	level score.DynamicLevel
}

type hairpinRange struct {
	startBeat, endBeat measure.Fraction
	startVel, endVel   int
}

func (hp hairpinRange) overlaps(startBeat, endBeat measure.Fraction) bool {
	return startBeat.Cmp(hp.endBeat) < 0 && endBeat.Cmp(hp.startBeat) > 0
}

func (hp hairpinRange) interpolate(beat measure.Fraction, isEnd bool) (int, bool) {
	inRange := beat.Cmp(hp.startBeat) >= 0 && beat.Cmp(hp.endBeat) < 0
	if isEnd {
		inRange = beat.Cmp(hp.startBeat) > 0 && beat.Cmp(hp.endBeat) <= 0
	}
	if !inRange {
		return 0, false
	}
	span, err1 := hp.endBeat.Sub(hp.startBeat)
	off, err2 := beat.Sub(hp.startBeat)
	if err1 != nil || err2 != nil || !span.IsPositive() {
		return 0, false
	}
	t, err3 := off.Div(span)
	if err3 != nil {
		return 0, false
	}
	delta := int64(hp.endVel - hp.startVel)
	return clampVelocity(hp.startVel + int((delta*t.Num)/t.Den)), true
}

type techniqueSwitch uint8

const (
	techNone techniqueSwitch = iota
	techPizzicato
	techArco
)

func (sw techniqueSwitch) resolvePreset(basePreset score.TimbrePresetID) score.TimbrePresetID {
	switch sw {
	case techPizzicato:
		return timbrePresetPizzicato
	case techArco:
		if basePreset == timbrePresetPizzicato {
			return timbrePresetBowed
		}
	}
	return ""
}

func parseTechniqueSwitch(text string) (techniqueSwitch, bool) {
	norm := strings.TrimSpace(strings.TrimRight(strings.ToLower(strings.TrimSpace(text)), ".,:;!"))
	switch norm {
	case "pizz", "pizzicato":
		return techPizzicato, true
	case "arco", "coll'arco", "col arco":
		return techArco, true
	default:
		return techNone, false
	}
}

type techniquePoint struct {
	beat measure.Fraction
	sw   techniqueSwitch
}

type noteVelocityQuery struct {
	staffID                   string
	key                       stepEventKey
	onsetBeat, totalEndBeat   measure.Fraction
	articDelta, humanizeDelta int
}

type ornamentSliceQuery struct {
	staffID                   string
	sliceIdx                  int
	sliceStart, sliceEnd      measure.Fraction
	hostStartVel, hostEndVel  int
	hasAccent                 bool
	articDelta, humanizeDelta int
}

type graceVelocityQuery struct {
	staffID                   string
	key                       stepEventKey
	sliceStart, sliceEnd      measure.Fraction
	articDelta, humanizeDelta int
}

// expressionTables caches sustaining dynamics, hairpins, accents, and technique switches
// across unrolled repeat steps so compilePlan queries them in a single pass.
type expressionTables struct {
	dynsByStaff        map[string][]dynPoint
	hairpinsByStaff    map[string][]hairpinRange
	accentsByStepEvent map[stepEventKey]score.DynamicLevel
	accentsByStaff     map[string][]accentPoint
	techniquesByStaff  map[string][]techniquePoint
}

func (et expressionTables) overlapsHairpin(staffID string, startBeat, endBeat measure.Fraction) bool {
	for _, hp := range et.hairpinsByStaff[staffID] {
		if hp.overlaps(startBeat, endBeat) {
			return true
		}
	}
	return false
}

func (et expressionTables) resolveVelocityAt(staffID string, beat measure.Fraction, isEnd bool) int {
	for _, hp := range et.hairpinsByStaff[staffID] {
		if vel, ok := hp.interpolate(beat, isEnd); ok {
			return vel
		}
	}
	return activeDynamicVel(beat, et.dynsByStaff[staffID], false)
}

func (et expressionTables) accentFor(staffID string, key stepEventKey, beat measure.Fraction, isGrace bool) (score.DynamicLevel, bool) {
	if lvl, ok := et.accentsByStepEvent[key]; ok {
		return lvl, true
	}
	if isGrace {
		return "", false
	}
	return accentAtBeat(beat, et.accentsByStaff[staffID])
}

func (et expressionTables) resolveNoteVelocity(q noteVelocityQuery) (startVel, endVel int, hasAccent bool) {
	base := et.resolveVelocityAt(q.staffID, q.onsetBeat, false)
	lvl, hasAccent := et.accentFor(q.staffID, q.key, q.onsetBeat, false)
	if hasAccent {
		base = lvl.ResolveAttackVelocity(base)
	}
	startVel = clampVelocity(base + q.articDelta + q.humanizeDelta)
	if et.overlapsHairpin(q.staffID, q.onsetBeat, q.totalEndBeat) {
		return startVel, clampVelocity(et.resolveVelocityAt(q.staffID, q.totalEndBeat, true) + q.articDelta + q.humanizeDelta), hasAccent
	}
	if settle, ok := lvl.SettleLevel(); hasAccent && ok {
		return startVel, clampVelocity(settle.Velocity() + q.humanizeDelta), true
	}
	return startVel, startVel, hasAccent
}

func (et expressionTables) resolveOrnamentSliceVelocity(q ornamentSliceQuery) (startVel, endVel int) {
	if q.sliceIdx == 0 || !q.hasAccent {
		return q.hostStartVel, q.hostEndVel
	}
	startVel = clampVelocity(et.resolveVelocityAt(q.staffID, q.sliceStart, false) + q.articDelta + q.humanizeDelta)
	if et.overlapsHairpin(q.staffID, q.sliceStart, q.sliceEnd) {
		return startVel, clampVelocity(et.resolveVelocityAt(q.staffID, q.sliceEnd, true) + q.articDelta + q.humanizeDelta)
	}
	return startVel, startVel
}

func (et expressionTables) resolveGraceVelocity(q graceVelocityQuery) (startVel, endVel int) {
	base := et.resolveVelocityAt(q.staffID, q.sliceStart, false)
	lvl, hasAccent := et.accentFor(q.staffID, q.key, q.sliceStart, true)
	if hasAccent {
		base = lvl.ResolveAttackVelocity(base)
	}
	startVel = clampVelocity(base + q.articDelta + q.humanizeDelta)
	if settle, ok := lvl.SettleLevel(); hasAccent && ok && !et.overlapsHairpin(q.staffID, q.sliceStart, q.sliceEnd) {
		return startVel, clampVelocity(settle.Velocity() + q.humanizeDelta)
	}
	return startVel, startVel
}

func (et expressionTables) resolveTimbreOverride(staffID string, beat measure.Fraction, basePreset score.TimbrePresetID) score.TimbrePresetID {
	active := techNone
	for _, tp := range et.techniquesByStaff[staffID] {
		if tp.beat.Cmp(beat) > 0 {
			break
		}
		active = tp.sw
	}
	return active.resolvePreset(basePreset)
}

// articulationProfile captures attack velocity delta (from tie-chain head)
// and sounding gate factor (combining head tenuto/marcato with tail staccato).
type articulationProfile struct {
	velDelta int
	gate     measure.Fraction
}

func hasArticulation(ev note.Event, target note.ArticulationKind) bool {
	for _, a := range ev.Articulations {
		if a == target {
			return true
		}
	}
	return false
}

func resolveArticulationProfile(headEv, tailEv note.Event) articulationProfile {
	velDelta := 0
	headTenuto := hasArticulation(headEv, note.ArticTenuto)
	headMarcato := hasArticulation(headEv, note.ArticMarcato)
	if hasArticulation(headEv, note.ArticAccent) {
		velDelta += 18
	}
	if headMarcato {
		velDelta += 26
	}
	if headTenuto {
		velDelta += 6
	}
	tailStaccato := hasArticulation(tailEv, note.ArticStaccato)
	tailTenuto := hasArticulation(tailEv, note.ArticTenuto)
	gate := measure.MustFraction(1, 1)
	switch {
	case tailStaccato && (headTenuto || tailTenuto):
		gate = measure.MustFraction(3, 4)
	case tailStaccato:
		gate = measure.MustFraction(1, 2)
	case headMarcato:
		gate = measure.MustFraction(3, 4)
	}
	return articulationProfile{velDelta: velDelta, gate: gate}
}

func (ap articulationProfile) velocityDelta() int           { return ap.velDelta }
func (ap articulationProfile) gateFactor() measure.Fraction { return ap.gate }

func buildExpressionTables(
	s *score.Score, steps []unrolledStep, evTiming map[stepEventKey]eventTiming,
	stepsByEventID map[string][]int, measureByEventID map[string]int,
) expressionTables {
	et := expressionTables{
		dynsByStaff:        make(map[string][]dynPoint),
		hairpinsByStaff:    make(map[string][]hairpinRange),
		accentsByStepEvent: make(map[stepEventKey]score.DynamicLevel),
		accentsByStaff:     make(map[string][]accentPoint),
		techniquesByStaff:  make(map[string][]techniquePoint),
	}
	for _, sp := range s.Spans {
		switch sp.Kind {
		case score.SpanDynamic:
			et.recordDynamicSpan(sp, evTiming, stepsByEventID)
		case score.SpanDirection:
			et.recordDirectionSpan(sp, evTiming, stepsByEventID)
		}
	}
	et.sortTimelines()
	et.buildHairpinRanges(s, steps, evTiming, stepsByEventID, measureByEventID)
	return et
}

func (et *expressionTables) recordDynamicSpan(sp score.Span, evTiming map[stepEventKey]eventTiming, stepsByEventID map[string][]int) {
	startID, staffID := string(sp.StartEventID), string(sp.StaffID)
	for _, k := range stepsByEventID[startID] {
		key := stepEventKey{stepIdx: k, eventID: startID}
		t, ok := evTiming[key]
		if !ok {
			continue
		}
		if sp.Level.IsSustaining() {
			et.dynsByStaff[staffID] = append(et.dynsByStaff[staffID], dynPoint{beat: t.onsetBeat, velocity: sp.Level.Velocity()})
			continue
		}
		if !sp.Level.IsAccent() {
			continue
		}
		et.accentsByStepEvent[key] = sp.Level
		if !t.event.IsGrace() {
			et.accentsByStaff[staffID] = append(et.accentsByStaff[staffID], accentPoint{beat: t.onsetBeat, level: sp.Level})
		}
		if settle, ok := sp.Level.SettleLevel(); ok {
			et.dynsByStaff[staffID] = append(et.dynsByStaff[staffID], dynPoint{beat: t.onsetBeat, velocity: settle.Velocity(), strictAfter: true})
		}
	}
}

func (et *expressionTables) recordDirectionSpan(sp score.Span, evTiming map[stepEventKey]eventTiming, stepsByEventID map[string][]int) {
	if sp.Category != score.DirectionTechnique {
		return
	}
	sw, ok := parseTechniqueSwitch(sp.Text)
	if !ok {
		return
	}
	startID, staffID := string(sp.StartEventID), string(sp.StaffID)
	for _, k := range stepsByEventID[startID] {
		if t, ok := evTiming[stepEventKey{stepIdx: k, eventID: startID}]; ok {
			et.techniquesByStaff[staffID] = append(et.techniquesByStaff[staffID], techniquePoint{beat: t.onsetBeat, sw: sw})
		}
	}
}

func (et *expressionTables) sortTimelines() {
	for k := range et.dynsByStaff {
		list := et.dynsByStaff[k]
		sort.SliceStable(list, func(i, j int) bool {
			if cmp := list[i].beat.Cmp(list[j].beat); cmp != 0 {
				return cmp < 0
			}
			return !list[i].strictAfter && list[j].strictAfter
		})
	}
	for k := range et.accentsByStaff {
		list := et.accentsByStaff[k]
		sort.SliceStable(list, func(i, j int) bool { return list[i].beat.Cmp(list[j].beat) < 0 })
	}
	for k := range et.techniquesByStaff {
		list := et.techniquesByStaff[k]
		sort.SliceStable(list, func(i, j int) bool { return list[i].beat.Cmp(list[j].beat) < 0 })
	}
}

func (et *expressionTables) buildHairpinRanges(
	s *score.Score, steps []unrolledStep, evTiming map[stepEventKey]eventTiming,
	stepsByEventID map[string][]int, measureByEventID map[string]int,
) {
	for _, sp := range s.Spans {
		if sp.Kind != score.SpanHairpin {
			continue
		}
		startID, endID := string(sp.StartEventID), string(sp.EndEventID)
		mEnd, okE := measureByEventID[endID]
		if !okE {
			continue
		}
		staffID := string(sp.StaffID)
		sList := et.dynsByStaff[staffID]
		for _, k := range stepsByEventID[startID] {
			ts, ok1 := evTiming[stepEventKey{stepIdx: k, eventID: startID}]
			if !ok1 {
				continue
			}
			if hp, ok := matchHairpinEnd(sp, steps, k, mEnd, ts.onsetBeat, evTiming, sList); ok {
				et.hairpinsByStaff[staffID] = append(et.hairpinsByStaff[staffID], hp)
			}
		}
	}
	for k := range et.hairpinsByStaff {
		list := et.hairpinsByStaff[k]
		sort.Slice(list, func(i, j int) bool { return list[i].startBeat.Cmp(list[j].startBeat) < 0 })
	}
}

func matchHairpinEnd(
	sp score.Span, steps []unrolledStep, kStart, mEnd int,
	startBeat measure.Fraction, evTiming map[stepEventKey]eventTiming, sList []dynPoint,
) (hairpinRange, bool) {
	endID := string(sp.EndEventID)
	for kEnd := kStart; kEnd < len(steps); kEnd++ {
		if kEnd > kStart && steps[kEnd].writtenMeasureIdx <= steps[kEnd-1].writtenMeasureIdx {
			break
		}
		if steps[kEnd].writtenMeasureIdx != mEnd {
			continue
		}
		te, ok2 := evTiming[stepEventKey{stepIdx: kEnd, eventID: endID}]
		if !ok2 || startBeat.Cmp(te.endBeat) >= 0 {
			continue
		}
		startVel := activeDynamicVel(startBeat, sList, true)
		jumpedAfter := kEnd+1 < len(steps) && steps[kEnd+1].writtenMeasureIdx <= steps[kEnd].writtenMeasureIdx
		targetVel, foundTarget := 0, false
		if !jumpedAfter {
			targetVel, foundTarget = dynamicAtOrNear(te.endBeat, sList)
		}
		if !foundTarget {
			delta := -16
			if sp.Direction == score.HairpinCresc {
				delta = 16
			}
			targetVel = clampDynVelocity(startVel + delta)
		}
		return hairpinRange{startBeat: startBeat, endBeat: te.endBeat, startVel: startVel, endVel: targetVel}, true
	}
	return hairpinRange{}, false
}

func activeDynamicVel(beat measure.Fraction, list []dynPoint, includeStrictAfter bool) int {
	vel := 86
	for _, d := range list {
		matched, past := d.appliesAt(beat, includeStrictAfter)
		if past {
			break
		}
		if matched {
			vel = d.velocity
		}
	}
	return vel
}

func dynamicAtOrNear(beat measure.Fraction, list []dynPoint) (int, bool) {
	for _, d := range list {
		if !d.strictAfter && d.beat.Equal(beat) {
			return d.velocity, true
		}
	}
	return 0, false
}

func accentAtBeat(beat measure.Fraction, list []accentPoint) (score.DynamicLevel, bool) {
	var found score.DynamicLevel
	ok := false
	for _, a := range list {
		cmp := a.beat.Cmp(beat)
		if cmp > 0 {
			break
		}
		if cmp == 0 {
			found, ok = a.level, true
		}
	}
	return found, ok
}

func deterministicHumanize(partID, voiceID, eventID string, startBeat measure.Fraction) (offsetUs, velDelta int) {
	h := fnv.New64a()
	var buf [64]byte
	b := append(buf[:0], partID...)
	b = append(b, '|')
	b = append(b, voiceID...)
	b = append(b, '|')
	b = append(b, eventID...)
	b = append(b, '|')
	b = strconv.AppendInt(b, startBeat.Num, 10)
	b = append(b, '/')
	b = strconv.AppendInt(b, startBeat.Den, 10)
	_, _ = h.Write(b)
	sum := h.Sum64()
	return int(sum%12001) - 6000, int((sum>>16)%9) - 4
}

func clampDynVelocity(v int) int {
	return clampBetween(v, score.DynPPP.Velocity(), score.DynFFF.Velocity())
}
func clampVelocity(v int) int { return clampBetween(v, 1, 127) }

func clampBetween(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}
