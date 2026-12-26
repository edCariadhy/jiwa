package musicxml

import (
	"encoding/xml"
	"sort"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// staffVoiceMap projects MusicXML string voice IDs per staff onto dense slots 0..MaxVoicesPerStaff-1.
type staffVoiceMap struct {
	slots []map[string]int
}

func buildStaffVoiceMap(xp xmlPart, staffCount int) staffVoiceMap {
	seen := make([]map[string]struct{}, staffCount)
	for sIdx := 0; sIdx < staffCount; sIdx++ {
		seen[sIdx] = make(map[string]struct{})
	}
	for _, xm := range xp.Measures {
		for _, item := range xm.Items {
			if item.XMLName.Local != "note" {
				continue
			}
			var xn xmlNote
			if err := xml.Unmarshal(wrapXML("note", item.Inner), &xn); err != nil {
				continue
			}
			if xn.Grace == nil && xn.Duration <= 0 {
				continue
			}
			sIdx := clampStaffIndex(xn.Staff, staffCount)
			seen[sIdx][normalizeVoiceID(xn.Voice)] = struct{}{}
		}
	}

	slots := make([]map[string]int, staffCount)
	for sIdx := 0; sIdx < staffCount; sIdx++ {
		ids := make([]string, 0, len(seen[sIdx]))
		for id := range seen[sIdx] {
			ids = append(ids, id)
		}
		sort.Slice(ids, func(i, j int) bool {
			return compareVoiceID(ids[i], ids[j])
		})
		m := make(map[string]int, len(ids))
		for i, id := range ids {
			if i >= score.MaxVoicesPerStaff {
				break
			}
			m[id] = i
		}
		slots[sIdx] = m
	}
	return staffVoiceMap{slots: slots}
}

func (m staffVoiceMap) slot(staffIdx int, rawVoice string) (int, bool) {
	if staffIdx < 0 || staffIdx >= len(m.slots) {
		return -1, false
	}
	vSlot, ok := m.slots[staffIdx][normalizeVoiceID(rawVoice)]
	if !ok {
		return -1, false
	}
	return vSlot, true
}

func (m staffVoiceMap) maxSlot(staffIdx int) int {
	if staffIdx < 0 || staffIdx >= len(m.slots) || len(m.slots[staffIdx]) == 0 {
		return 0
	}
	max := 0
	for _, v := range m.slots[staffIdx] {
		if v > max {
			max = v
		}
	}
	return max
}

func clampStaffIndex(xmlStaff, staffCount int) int {
	sIdx := xmlStaff - 1
	if sIdx < 0 || sIdx >= staffCount {
		return 0
	}
	return sIdx
}

func normalizeVoiceID(raw string) string {
	v := strings.TrimSpace(raw)
	if v == "" {
		return "1"
	}
	return v
}

func compareVoiceID(a, b string) bool {
	aNum, aErr := strconv.Atoi(a)
	bNum, bErr := strconv.Atoi(b)
	switch {
	case aErr == nil && bErr == nil:
		if aNum != bNum {
			return aNum < bNum
		}
		return a < b
	case aErr == nil:
		return true
	case bErr == nil:
		return false
	default:
		return a < b
	}
}

type pendingNote struct {
	offset    measure.Fraction
	ev        note.Event
	tieStarts map[int]note.Pitch
	tieStops  map[int]note.Pitch
	slurStart []int
	slurStop  []int
}

func newPendingNote(offset measure.Fraction, ev note.Event, tStart, tStop bool, sStarts, sStops []int) pendingNote {
	pn := pendingNote{
		offset: offset,
		ev:     ev,
	}
	if ev.IsNote() && ev.Pitch != nil && ev.Grace == nil {
		p := *ev.Pitch
		if tStart {
			pn.tieStarts = map[int]note.Pitch{p.MIDI(): p}
		}
		if tStop {
			pn.tieStops = map[int]note.Pitch{p.MIDI(): p}
		}
	}
	pn.addSlurSpans(sStarts, sStops)
	return pn
}

func (pn *pendingNote) mergeChordTone(p note.Pitch, tStart, tStop bool, sStarts, sStops []int, lyrics []note.Lyric, exprs parsedExpressions) {
	if !pn.ev.IsPitched() {
		return
	}
	canonical := p
	if pn.ev.ContainsMIDI(p.MIDI()) {
		for _, existing := range pn.ev.AllPitches() {
			if existing.MIDI() == p.MIDI() {
				canonical = existing
				break
			}
		}
	} else {
		updated, changed, err := pn.ev.AddPitch(p)
		if err == nil && changed {
			pn.ev = updated
		} else {
			return
		}
	}
	midi := canonical.MIDI()
	if pn.ev.Grace == nil {
		if tStart {
			if pn.tieStarts == nil {
				pn.tieStarts = make(map[int]note.Pitch)
			}
			pn.tieStarts[midi] = canonical
		}
		if tStop {
			if pn.tieStops == nil {
				pn.tieStops = make(map[int]note.Pitch)
			}
			pn.tieStops[midi] = canonical
		}
	}
	pn.addSlurSpans(sStarts, sStops)
	if pn.ev.Grace == nil {
		pn.mergeLyrics(lyrics)
	}
	exprs.mergeIntoEvent(&pn.ev)
}

func (pn *pendingNote) isFullyTiedStop() bool {
	pitches := pn.ev.AllPitches()
	if len(pitches) == 0 || len(pn.tieStops) == 0 {
		return false
	}
	for _, p := range pitches {
		if _, ok := pn.tieStops[p.MIDI()]; !ok {
			return false
		}
	}
	return true
}

func (pn *pendingNote) addSlurSpans(starts, stops []int) {
	for _, num := range starts {
		if !containsInt(pn.slurStart, num) {
			pn.slurStart = append(pn.slurStart, num)
		}
	}
	for _, num := range stops {
		if !containsInt(pn.slurStop, num) {
			pn.slurStop = append(pn.slurStop, num)
		}
	}
}

func (pn *pendingNote) mergeLyrics(incoming []note.Lyric) {
	if len(incoming) == 0 {
		return
	}
	seen := make(map[int]bool, len(pn.ev.Lyrics))
	for _, l := range pn.ev.Lyrics {
		seen[l.Verse] = true
	}
	for _, l := range incoming {
		if l.Verse < 1 || l.Verse > 4 || seen[l.Verse] || l.Text == "" {
			continue
		}
		pn.ev.Lyrics = append(pn.ev.Lyrics, l)
		seen[l.Verse] = true
	}
}

func containsInt(xs []int, target int) bool {
	for _, x := range xs {
		if x == target {
			return true
		}
	}
	return false
}
