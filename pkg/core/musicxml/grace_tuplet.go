package musicxml

import (
	"bytes"
	"fmt"
	"math/big"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

const maxExportDivisions int64 = 1_000_000

var xmlNoteTypeBaseDur = map[string]measure.Fraction{
	"whole":   {Num: 1, Den: 1},
	"half":    {Num: 1, Den: 2},
	"quarter": {Num: 1, Den: 4},
	"eighth":  {Num: 1, Den: 8},
	"16th":    {Num: 1, Den: 16},
	"32nd":    {Num: 1, Den: 32},
	"64th":    {Num: 1, Den: 64},
}

func parseXMLNoteTypeDuration(typeStr string, dotCount int) (measure.Fraction, bool) {
	base, ok := xmlNoteTypeBaseDur[strings.ToLower(strings.TrimSpace(typeStr))]
	if !ok {
		return measure.Fraction{}, false
	}
	if dotCount < 0 {
		dotCount = 0
	}
	if dotCount > 2 {
		dotCount = 2
	}
	mult := measure.Fraction{Num: 1, Den: 1}
	switch dotCount {
	case 1:
		mult = measure.Fraction{Num: 3, Den: 2}
	case 2:
		mult = measure.Fraction{Num: 7, Den: 4}
	}
	dur, err := base.Mul(mult)
	if err != nil || !note.IsValidWrittenDuration(dur) {
		return measure.Fraction{}, false
	}
	return dur, true
}

func decodeGraceMeta(xn xmlNote) *note.GraceMeta {
	kind := note.GraceAppoggiatura
	if xn.Grace != nil && strings.EqualFold(strings.TrimSpace(xn.Grace.Slash), "yes") {
		kind = note.GraceAcciaccatura
	}
	dots := len(xn.Dots)
	if dots > 1 {
		dots = 1
	}
	dispDur, ok := parseXMLNoteTypeDuration(xn.Type, dots)
	if !ok || !note.IsValidGraceDisplayDuration(dispDur) {
		dispDur = measure.MustFraction(1, 8)
	}
	return &note.GraceMeta{
		Kind:            kind,
		DisplayDuration: dispDur,
	}
}

func resolveImportedDuration(xn xmlNote, divisions int64) (dur, writtenDur measure.Fraction, hasTimeMod, ok bool) {
	if xn.TimeMod != nil && xn.TimeMod.ActualNotes >= 2 && xn.TimeMod.NormalNotes >= 1 {
		if wd, wdOK := parseXMLNoteTypeDuration(xn.Type, len(xn.Dots)); wdOK {
			scale, err1 := measure.NewFraction(int64(xn.TimeMod.NormalNotes), int64(xn.TimeMod.ActualNotes))
			if err1 == nil {
				exact, err2 := wd.Mul(scale)
				if err2 == nil && exact.IsPositive() {
					return exact, wd, true, true
				}
			}
		}
	}
	raw, err := measure.NewFraction(xn.Duration, 4*divisions)
	if err != nil || !raw.IsPositive() {
		return measure.Fraction{}, measure.Fraction{}, false, false
	}
	return raw, measure.Fraction{}, false, true
}

type activeTupletGroup struct {
	groupID string
	actual  int
	normal  int
}

// tupletGroupTracker assigns contiguous GroupIDs per (staffIdx, voiceSlot),
// ignoring nested number > 1 tuplet notations and closing active groups on
// stop markers, non-tuplet metric events, or intervening grace notes.
type tupletGroupTracker struct {
	open [][score.MaxVoicesPerStaff]*activeTupletGroup
	seq  int
}

func newTupletGroupTracker(staffCount int) *tupletGroupTracker {
	return &tupletGroupTracker{
		open: make([][score.MaxVoicesPerStaff]*activeTupletGroup, staffCount),
	}
}

func (tr *tupletGroupTracker) assign(
	sIdx, vSlot, mIdx int,
	tm *xmlTimeModification,
	writtenDur measure.Fraction,
	nots []xmlNotations,
) *note.TupletMeta {
	if tr == nil || sIdx < 0 || sIdx >= len(tr.open) || vSlot < 0 || vSlot >= score.MaxVoicesPerStaff {
		return nil
	}
	hasStart, hasStop, bracket, showNum := extractTupletNotation(nots)
	cur := tr.open[sIdx][vSlot]
	if hasStart || cur == nil || cur.actual != tm.ActualNotes || cur.normal != tm.NormalNotes {
		tr.seq++
		cur = &activeTupletGroup{
			groupID: fmt.Sprintf("tup_m%d_s%d_v%d_%d", mIdx+1, sIdx+1, vSlot+1, tr.seq),
			actual:  tm.ActualNotes,
			normal:  tm.NormalNotes,
		}
		tr.open[sIdx][vSlot] = cur
	}
	meta := &note.TupletMeta{
		GroupID:         cur.groupID,
		ActualNotes:     tm.ActualNotes,
		NormalNotes:     tm.NormalNotes,
		WrittenDuration: writtenDur,
		Bracket:         bracket,
		ShowNumber:      showNum,
	}
	if hasStop {
		tr.open[sIdx][vSlot] = nil
	}
	return meta
}

func (tr *tupletGroupTracker) onGrace(sIdx, vSlot int) {
	tr.closeGroup(sIdx, vSlot)
}

func (tr *tupletGroupTracker) onNonTuplet(sIdx, vSlot int) {
	tr.closeGroup(sIdx, vSlot)
}

func (tr *tupletGroupTracker) closeGroup(sIdx, vSlot int) {
	if tr == nil || sIdx < 0 || sIdx >= len(tr.open) || vSlot < 0 || vSlot >= score.MaxVoicesPerStaff {
		return
	}
	tr.open[sIdx][vSlot] = nil
}

func extractTupletNotation(nots []xmlNotations) (hasStart, hasStop bool, bracket *bool, showNum note.TupletShowNumber) {
	for _, n := range nots {
		for _, t := range n.Tuplets {
			if t.Number > 1 {
				continue
			}
			switch strings.ToLower(strings.TrimSpace(t.Type)) {
			case "start":
				hasStart = true
				switch strings.ToLower(strings.TrimSpace(t.Bracket)) {
				case "yes":
					b := true
					bracket = &b
				case "no":
					b := false
					bracket = &b
				}
				switch strings.ToLower(strings.TrimSpace(t.ShowNumber)) {
				case "actual":
					showNum = note.TupletShowActual
				case "both":
					showNum = note.TupletShowBoth
				case "none":
					showNum = note.TupletShowNone
				}
			case "stop":
				hasStop = true
			}
		}
	}
	return hasStart, hasStop, bracket, showNum
}

func handleImportedGraceNote(st *measureParseState, sIdx, vSlot int, xn xmlNote) {
	if xn.Rest != nil || xn.Pitch == nil {
		return
	}
	if xn.Chord != nil {
		idx := st.lastPrimaryIdx[sIdx][vSlot]
		if idx < 0 || idx >= len(st.voicesByStaff[sIdx][vSlot]) {
			return
		}
		if st.voicesByStaff[sIdx][vSlot][idx].ev.Grace == nil {
			return
		}
		pVal := resolveImportedPitch(st, xn.Pitch)
		_, _, sStarts, sStops := extractNoteArticulationSpans(xn)
		exprs := decodeNotations(xn.Notations)
		exprs.fermata = nil
		st.voicesByStaff[sIdx][vSlot][idx].mergeChordTone(pVal, false, false, sStarts, sStops, nil, exprs)
		return
	}

	st.tupletTracker.onGrace(sIdx, vSlot)
	_, _, sStarts, sStops := extractNoteArticulationSpans(xn)
	evID := string(st.s.MintID(score.PrefixEvent))
	pVal := resolveImportedPitch(st, xn.Pitch)
	ev := note.Event{
		EventID:  evID,
		Kind:     note.KindNote,
		Duration: measure.Fraction{Num: 0, Den: 1},
		Pitch:    &pVal,
		Grace:    decodeGraceMeta(xn),
	}
	exprs := decodeNotations(xn.Notations)
	exprs.fermata = nil
	exprs.applyToEvent(&ev)

	list := st.voicesByStaff[sIdx][vSlot]
	list = append(list, newPendingNote(st.cursor, ev, false, false, sStarts, sStops))
	st.voicesByStaff[sIdx][vSlot] = list
	st.lastPrimaryIdx[sIdx][vSlot] = len(list) - 1
}

type tupletBoundary struct {
	isStart bool
	isStop  bool
}

// tupletBoundaryMap tracks explicit MusicXML <tuplet type="start|stop"/>
// boundaries for each event index inside an exported voice.
type tupletBoundaryMap struct {
	bounds []tupletBoundary
}

func computeTupletExportBounds(events []note.Event) tupletBoundaryMap {
	bounds := make([]tupletBoundary, len(events))
	for i, ev := range events {
		if ev.Tuplet == nil {
			continue
		}
		gid := ev.Tuplet.GroupID
		prevSame := i > 0 && events[i-1].Tuplet != nil && events[i-1].Tuplet.GroupID == gid
		nextSame := i+1 < len(events) && events[i+1].Tuplet != nil && events[i+1].Tuplet.GroupID == gid
		bounds[i] = tupletBoundary{
			isStart: !prevSame,
			isStop:  !nextSame,
		}
	}
	return tupletBoundaryMap{bounds: bounds}
}

func (m tupletBoundaryMap) boundsFor(idx int) tupletBoundary {
	if idx < 0 || idx >= len(m.bounds) {
		return tupletBoundary{}
	}
	return m.bounds[idx]
}

func xmlDurationTypeWith64(f measure.Fraction) (string, int, bool) {
	if n, dots, ok := xmlDurationType(f); ok {
		return n, dots, true
	}
	switch {
	case f.Num == 1 && f.Den == 64:
		return "64th", 0, true
	case f.Num == 3 && f.Den == 128:
		return "64th", 1, true
	case f.Num == 7 && f.Den == 128:
		return "32nd", 2, true
	default:
		return "", 0, false
	}
}

func writeGraceNoteXML(
	buf *bytes.Buffer,
	ev note.Event,
	staffNum, voiceNum int,
	multiStaff bool,
	slurStarts, slurEnds map[string][]int,
) {
	graceTag := "<grace/>"
	if ev.Grace.Kind == note.GraceAcciaccatura {
		graceTag = `<grace slash="yes"/>`
	}
	typeName, dots, hasType := xmlDurationTypeWith64(ev.Grace.DisplayDuration)
	sStarts := slurStarts[ev.EventID]
	sEnds := slurEnds[ev.EventID]

	for i, p := range ev.AllPitches() {
		buf.WriteString("      <note>\n")
		fmt.Fprintf(buf, "        %s\n", graceTag)
		if i > 0 {
			buf.WriteString("        <chord/>\n")
		}
		buf.WriteString("        <pitch>")
		fmt.Fprintf(buf, "<step>%s</step>", p.Step)
		if p.Alter != 0 {
			fmt.Fprintf(buf, "<alter>%d</alter>", p.Alter)
		}
		fmt.Fprintf(buf, "<octave>%d</octave>", p.Octave)
		buf.WriteString("</pitch>\n")
		fmt.Fprintf(buf, "        <voice>%d</voice>\n", voiceNum)
		if hasType {
			fmt.Fprintf(buf, "        <type>%s</type>\n", typeName)
			for d := 0; d < dots; d++ {
				buf.WriteString("        <dot/>\n")
			}
		}
		if multiStaff {
			fmt.Fprintf(buf, "        <staff>%d</staff>\n", staffNum)
		}
		hasSlurs := i == 0 && (len(sStarts) > 0 || len(sEnds) > 0)
		hasExpr := i == 0 && hasExportExpressions(ev)
		if hasSlurs || hasExpr {
			buf.WriteString("        <notations>")
			for _, n := range sEnds {
				fmt.Fprintf(buf, "<slur type=\"stop\" number=\"%d\"/>", n)
			}
			for _, n := range sStarts {
				fmt.Fprintf(buf, "<slur type=\"start\" number=\"%d\"/>", n)
			}
			if hasExpr {
				writeEventExpressionXML(buf, ev)
			}
			buf.WriteString("</notations>\n")
		}
		buf.WriteString("      </note>\n")
	}
}

func writeTimeModificationXML(buf *bytes.Buffer, tm *note.TupletMeta) {
	if tm == nil {
		return
	}
	fmt.Fprintf(buf, "        <time-modification><actual-notes>%d</actual-notes><normal-notes>%d</normal-notes></time-modification>\n",
		tm.ActualNotes, tm.NormalNotes)
}

func writeTupletNotationsXML(buf *bytes.Buffer, tm *note.TupletMeta, b tupletBoundary) {
	if tm == nil {
		return
	}
	if b.isStart {
		buf.WriteString(`<tuplet type="start" number="1"`)
		if tm.Bracket != nil {
			if *tm.Bracket {
				buf.WriteString(` bracket="yes"`)
			} else {
				buf.WriteString(` bracket="no"`)
			}
		}
		if tm.ShowNumber != "" {
			fmt.Fprintf(buf, ` show-number="%s"`, tm.ShowNumber)
		}
		buf.WriteString("/>")
	}
	if b.isStop {
		buf.WriteString(`<tuplet type="stop" number="1"/>`)
	}
}

func safeLCM64(a, b, limit int64) (int64, bool) {
	if a <= 0 || b <= 0 {
		return 1, true
	}
	g := gcd64(a, b)
	q := a / g
	if limit > 0 && q > limit/b {
		return a, false
	}
	return q * b, true
}

func safeDurationUnits(d measure.Fraction, divisions int64) int64 {
	if d.Num <= 0 || d.Den <= 0 || divisions <= 0 {
		return 0
	}
	num := new(big.Int).Mul(big.NewInt(d.Num), big.NewInt(4))
	num.Mul(num, big.NewInt(divisions))
	den := big.NewInt(d.Den)
	q, rem := new(big.Int).QuoRem(num, den, new(big.Int))
	if rem.Sign() != 0 {
		twiceRem := new(big.Int).Lsh(rem, 1)
		if twiceRem.Cmp(den) >= 0 {
			q.Add(q, big.NewInt(1))
		}
	}
	if q.Sign() <= 0 {
		return 1
	}
	return q.Int64()
}
