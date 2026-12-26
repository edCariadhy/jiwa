package musicxml

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/score"
)

type activeVoltaSpan struct {
	groupID  string
	numbers  []int
	text     string
	measures []int
}

func (av *activeVoltaSpan) close(s *score.Score, openRight bool) {
	if av == nil || len(av.measures) == 0 {
		return
	}
	template := &score.VoltaMeta{
		GroupID:   av.groupID,
		Numbers:   av.numbers,
		Text:      av.text,
		OpenRight: openRight,
	}
	for _, mIdx := range av.measures {
		s.MeasureMap[mIdx].Volta = template.Clone()
	}
}

// barlineImporter decodes MusicXML barlines, repeats, and volta endings using
// part 0 as the canonical MeasureMap authority and normalizing orphan stops.
type barlineImporter struct {
	active      *activeVoltaSpan
	orphanStops map[int]bool
}

func newBarlineImporter() *barlineImporter {
	return &barlineImporter{orphanStops: make(map[int]bool)}
}

func (bi *barlineImporter) importAll(s *score.Score, parts []xmlPart) {
	if len(s.MeasureMap) == 0 || len(parts) == 0 {
		return
	}
	for mIdx := range s.MeasureMap {
		bls := bi.collectCanonicalBarlines(mIdx, parts)
		bi.applyMeasureBarlines(s, mIdx, bls)
	}
	if bi.active != nil {
		bi.active.close(s, true)
		bi.active = nil
	}
	bi.normalizeOrphanStops(s)
}

func (bi *barlineImporter) collectCanonicalBarlines(mIdx int, parts []xmlPart) []xmlBarline {
	for _, p := range parts {
		if mIdx >= len(p.Measures) {
			continue
		}
		bls := decodeMeasureBarlines(p.Measures[mIdx])
		if len(bls) > 0 {
			return bls
		}
	}
	return nil
}

func decodeMeasureBarlines(xm xmlMeasure) []xmlBarline {
	var out []xmlBarline
	for _, item := range xm.Items {
		if item.XMLName.Local != "barline" {
			continue
		}
		loc := strings.ToLower(strings.TrimSpace(attrValue(item.Attrs, "location")))
		if loc == "middle" {
			continue
		}
		if loc == "" {
			loc = "right"
		}
		var bl xmlBarline
		_ = xml.Unmarshal(wrapXML("barline", item.Inner), &bl)
		bl.Location = loc
		out = append(out, bl)
	}
	return out
}

func (bi *barlineImporter) applyMeasureBarlines(s *score.Score, mIdx int, bls []xmlBarline) {
	meta := &s.MeasureMap[mIdx]
	var starts, ends []xmlEnding

	for _, bl := range bls {
		applyBarlineStyleAndRepeat(meta, bl)
		for _, e := range bl.Endings {
			switch strings.ToLower(strings.TrimSpace(e.Type)) {
			case "start":
				starts = append(starts, e)
			case "stop", "discontinue":
				ends = append(ends, e)
			}
		}
	}

	for _, e := range starts {
		if bi.active != nil {
			bi.active.close(s, true)
			bi.active = nil
		}
		nums := parseVoltaNumbers(e.Number)
		if len(nums) == 0 {
			continue
		}
		bi.active = &activeVoltaSpan{
			groupID: string(s.MintID(score.PrefixVolta)),
			numbers: nums,
			text:    strings.TrimSpace(e.Text),
		}
	}

	if bi.active != nil {
		bi.active.measures = append(bi.active.measures, mIdx)
	}

	for _, e := range ends {
		if bi.active == nil {
			bi.orphanStops[mIdx] = true
			continue
		}
		openRight := strings.EqualFold(strings.TrimSpace(e.Type), "discontinue")
		bi.active.close(s, openRight)
		bi.active = nil
	}

	if bi.active != nil && (meta.BarlineRight.IsRepeatEnd() || mIdx == len(s.MeasureMap)-1) {
		bi.active.close(s, true)
		bi.active = nil
	}
}

func (bi *barlineImporter) normalizeOrphanStops(s *score.Score) {
	barCount := len(s.MeasureMap)
	for mIdx := 0; mIdx < barCount; mIdx++ {
		if !bi.orphanStops[mIdx] {
			continue
		}
		meta := &s.MeasureMap[mIdx]
		if meta.Volta != nil || !meta.BarlineRight.IsRepeatEnd() || mIdx+1 >= barCount {
			continue
		}
		nextVolta := s.MeasureMap[mIdx+1].Volta
		if nextVolta == nil || !nextVolta.ContainsPass(2) {
			continue
		}
		meta.Volta = &score.VoltaMeta{
			GroupID:   string(s.MintID(score.PrefixVolta)),
			Numbers:   []int{1},
			OpenRight: false,
		}
	}
}

func applyBarlineStyleAndRepeat(meta *score.MeasureMeta, bl xmlBarline) {
	style := strings.ToLower(strings.TrimSpace(bl.BarStyle))
	repDir := ""
	if bl.Repeat != nil {
		repDir = strings.ToLower(strings.TrimSpace(bl.Repeat.Direction))
	}
	if bl.Location == "left" {
		if repDir == "forward" {
			meta.BarlineLeft = score.BarlineRepeatStart
			return
		}
		if style == "light-light" && meta.BarlineLeft == score.BarlineRegular {
			meta.BarlineLeft = score.BarlineDouble
		}
		return
	}
	if repDir == "backward" {
		meta.BarlineRight = score.BarlineRepeatEnd
		if times, err := strconv.Atoi(strings.TrimSpace(bl.Repeat.Times)); err == nil &&
			times >= score.MinRepeatTimes && times <= score.MaxRepeatTimes {
			meta.RepeatTimes = times
		}
		return
	}
	if meta.BarlineRight != score.BarlineRegular {
		return
	}
	switch style {
	case "light-heavy":
		meta.BarlineRight = score.BarlineFinal
	case "light-light":
		meta.BarlineRight = score.BarlineDouble
	}
}

func parseVoltaNumbers(raw string) []int {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	fields := strings.FieldsFunc(raw, func(r rune) bool {
		return r == ',' || r == ' ' || r == '\t' || r == '\n'
	})
	seen := make(map[int]bool, len(fields))
	var nums []int
	for _, f := range fields {
		n, err := strconv.Atoi(f)
		if err != nil || n < score.MinVoltaNumber || n > score.MaxVoltaNumber || seen[n] {
			continue
		}
		seen[n] = true
		nums = append(nums, n)
	}
	sort.Ints(nums)
	return nums
}

type exportMeasureBarline struct {
	leftStyle   score.BarlineStyle
	rightStyle  score.BarlineStyle
	repeatTimes int
	volta       *score.VoltaMeta
	voltaStarts bool
	voltaEnds   bool
}

// barlineExporter precomputes multi-part MusicXML barline and volta boundaries,
// splitting editor-authored BarlineRepeatBoth cleanly across adjacent measures.
type barlineExporter struct {
	bars []exportMeasureBarline
}

func newBarlineExporter(measureMap []score.MeasureMeta) *barlineExporter {
	bars := make([]exportMeasureBarline, len(measureMap))
	last := len(measureMap) - 1
	for i, meta := range measureMap {
		left := meta.BarlineLeft
		if i > 0 && measureMap[i-1].BarlineRight == score.BarlineRepeatBoth {
			left = score.BarlineRepeatStart
		}
		voltaStarts := meta.Volta != nil &&
			(i == 0 || measureMap[i-1].Volta == nil || measureMap[i-1].Volta.GroupID != meta.Volta.GroupID)
		voltaEnds := meta.Volta != nil &&
			(i == last || measureMap[i+1].Volta == nil || measureMap[i+1].Volta.GroupID != meta.Volta.GroupID)
		bars[i] = exportMeasureBarline{
			leftStyle:   left,
			rightStyle:  meta.BarlineRight,
			repeatTimes: meta.RepeatTimes,
			volta:       meta.Volta,
			voltaStarts: voltaStarts,
			voltaEnds:   voltaEnds,
		}
	}
	return &barlineExporter{bars: bars}
}

func (be *barlineExporter) writeLeftBarline(buf *bytes.Buffer, mIdx int) {
	if mIdx < 0 || mIdx >= len(be.bars) {
		return
	}
	b := be.bars[mIdx]
	if b.leftStyle == score.BarlineRegular && !b.voltaStarts {
		return
	}
	buf.WriteString("      <barline location=\"left\">\n")
	switch b.leftStyle {
	case score.BarlineRepeatStart:
		buf.WriteString("        <bar-style>heavy-light</bar-style>\n")
	case score.BarlineDouble:
		buf.WriteString("        <bar-style>light-light</bar-style>\n")
	}
	if b.voltaStarts && b.volta != nil {
		numStr := formatVoltaNumbers(b.volta.Numbers)
		if b.volta.Text != "" {
			fmt.Fprintf(buf, "        <ending number=\"%s\" type=\"start\">", numStr)
			_ = xml.EscapeText(buf, []byte(b.volta.Text))
			buf.WriteString("</ending>\n")
		} else {
			fmt.Fprintf(buf, "        <ending number=\"%s\" type=\"start\"/>\n", numStr)
		}
	}
	if b.leftStyle == score.BarlineRepeatStart {
		buf.WriteString("        <repeat direction=\"forward\"/>\n")
	}
	buf.WriteString("      </barline>\n")
}

func (be *barlineExporter) writeRightBarline(buf *bytes.Buffer, mIdx int) {
	if mIdx < 0 || mIdx >= len(be.bars) {
		return
	}
	b := be.bars[mIdx]
	if b.rightStyle == score.BarlineRegular && !b.voltaEnds {
		return
	}
	buf.WriteString("      <barline location=\"right\">\n")
	switch b.rightStyle {
	case score.BarlineRepeatEnd, score.BarlineRepeatBoth, score.BarlineFinal:
		buf.WriteString("        <bar-style>light-heavy</bar-style>\n")
	case score.BarlineDouble:
		buf.WriteString("        <bar-style>light-light</bar-style>\n")
	}
	if b.voltaEnds && b.volta != nil {
		endType := "stop"
		if b.volta.OpenRight {
			endType = "discontinue"
		}
		fmt.Fprintf(buf, "        <ending number=\"%s\" type=\"%s\"/>\n", formatVoltaNumbers(b.volta.Numbers), endType)
	}
	if b.rightStyle.IsRepeatEnd() {
		if b.repeatTimes >= score.MinRepeatTimes {
			fmt.Fprintf(buf, "        <repeat direction=\"backward\" times=\"%d\"/>\n", b.repeatTimes)
		} else {
			buf.WriteString("        <repeat direction=\"backward\"/>\n")
		}
	}
	buf.WriteString("      </barline>\n")
}

func formatVoltaNumbers(nums []int) string {
	parts := make([]string, len(nums))
	for i, n := range nums {
		parts[i] = strconv.Itoa(n)
	}
	return strings.Join(parts, ",")
}
