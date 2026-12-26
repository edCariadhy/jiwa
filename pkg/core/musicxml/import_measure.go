package musicxml

import (
	"fmt"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

type openWedgeEntry struct {
	dir     score.HairpinDirection
	startID score.NodeID
}

// staffPendingSpans tracks per-staff dynamic and hairpin deferral so rests never
// anchor spans and directions never leak across staves on grand-staff parts.
type staffPendingSpans struct {
	pendingDyn        []*score.DynamicLevel
	pendingWedgeStart []*score.HairpinDirection
	pendingWedgeStop  []bool
	lastPitchedID     []score.NodeID
	openWedge         map[int]openWedgeEntry
}

func newStaffPendingSpans(staffCount int) *staffPendingSpans {
	return &staffPendingSpans{
		pendingDyn:        make([]*score.DynamicLevel, staffCount),
		pendingWedgeStart: make([]*score.HairpinDirection, staffCount),
		pendingWedgeStop:  make([]bool, staffCount),
		lastPitchedID:     make([]score.NodeID, staffCount),
		openWedge:         make(map[int]openWedgeEntry),
	}
}

func (sp *staffPendingSpans) setDynamic(staffIdx int, lvl score.DynamicLevel) {
	v := lvl
	sp.pendingDyn[staffIdx] = &v
}

func (sp *staffPendingSpans) setWedgeStart(staffIdx int, dir score.HairpinDirection) {
	v := dir
	sp.pendingWedgeStart[staffIdx] = &v
}

func (sp *staffPendingSpans) recordWedgeStop(st *measureParseState, staffIdx int) {
	w, ok := sp.openWedge[staffIdx]
	if !ok {
		sp.pendingWedgeStop[staffIdx] = true
		return
	}
	endID := sp.lastPitchedID[staffIdx]
	if endID != "" && endID != w.startID {
		st.s.Spans = append(st.s.Spans, score.Span{
			SpanID:       st.s.MintID(score.PrefixHairpin),
			Kind:         score.SpanHairpin,
			StaffID:      st.p.Staves[staffIdx].StaffID,
			StartEventID: w.startID,
			EndEventID:   endID,
			Direction:    w.dir,
		})
		delete(sp.openWedge, staffIdx)
		return
	}
	sp.pendingWedgeStop[staffIdx] = true
}

func (sp *staffPendingSpans) attachToPitchedNote(st *measureParseState, staffIdx int, eventID score.NodeID) {
	stID := st.p.Staves[staffIdx].StaffID
	if dyn := sp.pendingDyn[staffIdx]; dyn != nil {
		st.s.Spans = append(st.s.Spans, score.Span{
			SpanID:       st.s.MintID(score.PrefixDynamic),
			Kind:         score.SpanDynamic,
			StaffID:      stID,
			StartEventID: eventID,
			Level:        *dyn,
		})
		sp.pendingDyn[staffIdx] = nil
	}
	if dir := sp.pendingWedgeStart[staffIdx]; dir != nil {
		if _, alreadyOpen := sp.openWedge[staffIdx]; alreadyOpen {
			*st.warnings = append(*st.warnings, Warning{
				Code: WarnUnclosedSpan, MeasureNumber: st.mNum, PartName: st.pName, Element: "wedge",
				Message: "ignored unclosed hairpin wedge replaced by new wedge start",
			})
		}
		sp.openWedge[staffIdx] = openWedgeEntry{dir: *dir, startID: eventID}
		sp.pendingWedgeStart[staffIdx] = nil
	}
	sp.lastPitchedID[staffIdx] = eventID
	if !sp.pendingWedgeStop[staffIdx] {
		return
	}
	if w, ok := sp.openWedge[staffIdx]; ok && w.startID != eventID {
		st.s.Spans = append(st.s.Spans, score.Span{
			SpanID:       st.s.MintID(score.PrefixHairpin),
			Kind:         score.SpanHairpin,
			StaffID:      stID,
			StartEventID: w.startID,
			EndEventID:   eventID,
			Direction:    w.dir,
		})
		delete(sp.openWedge, staffIdx)
	}
	sp.pendingWedgeStop[staffIdx] = false
}

func (sp *staffPendingSpans) flushMeasure(st *measureParseState) {
	for sIdx := 0; sIdx < len(sp.pendingDyn); sIdx++ {
		if sp.pendingWedgeStop[sIdx] {
			sp.closePendingWedge(st, sIdx)
		}
		if sp.pendingDyn[sIdx] != nil {
			*st.warnings = append(*st.warnings, Warning{
				Code: WarnUnclosedSpan, MeasureNumber: st.mNum, PartName: st.pName, Element: "dynamic",
				Message: "ignored dynamic with no following pitched note in measure",
			})
			sp.pendingDyn[sIdx] = nil
		}
	}
}

func (sp *staffPendingSpans) closePendingWedge(st *measureParseState, sIdx int) {
	sp.pendingWedgeStop[sIdx] = false
	w, ok := sp.openWedge[sIdx]
	if !ok {
		return
	}
	endID := sp.lastPitchedID[sIdx]
	if endID == "" || endID == w.startID {
		return
	}
	st.s.Spans = append(st.s.Spans, score.Span{
		SpanID:       st.s.MintID(score.PrefixHairpin),
		Kind:         score.SpanHairpin,
		StaffID:      st.p.Staves[sIdx].StaffID,
		StartEventID: w.startID,
		EndEventID:   endID,
		Direction:    w.dir,
	})
	delete(sp.openWedge, sIdx)
}

func (sp *staffPendingSpans) flushPart(warnings *[]Warning, pName string) {
	for sIdx := 0; sIdx < len(sp.pendingWedgeStart); sIdx++ {
		if sp.pendingWedgeStart[sIdx] != nil {
			*warnings = append(*warnings, Warning{
				Code: WarnUnclosedSpan, PartName: pName, Element: "wedge",
				Message: "ignored unanchored hairpin wedge start",
			})
			sp.pendingWedgeStart[sIdx] = nil
		}
		if _, ok := sp.openWedge[sIdx]; ok {
			*warnings = append(*warnings, Warning{
				Code: WarnUnclosedSpan, PartName: pName, Element: "wedge",
				Message: "ignored unclosed hairpin wedge",
			})
			delete(sp.openWedge, sIdx)
		}
	}
}

type measureParseState struct {
	s                  *score.Score
	p                  *score.Part
	pName              string
	mIdx               int
	mNum               int
	divisions          int64
	staffCount         int
	transposeChromatic int
	cursor             measure.Fraction
	lastNoteOffset     measure.Fraction
	voicesByStaff      [][2][]pendingNote
	spans              *staffPendingSpans
	openTies           map[[2]int]score.NodeID
	openSlurs          map[[3]int]score.NodeID
	warnings           *[]Warning
}

func handleImportedNote(st *measureParseState, xn xmlNote) {
	if xn.Grace != nil {
		*st.warnings = append(*st.warnings, Warning{
			Code: WarnUnsupportedElement, MeasureNumber: st.mNum, PartName: st.pName, Element: "grace",
			Message: "skipped <grace/> ornament note without affecting bar capacity",
		})
		return
	}
	if xn.Notations != nil {
		for _, o := range xn.Notations.Other {
			*st.warnings = append(*st.warnings, Warning{
				Code: WarnUnsupportedElement, MeasureNumber: st.mNum, PartName: st.pName, Element: o.XMLName.Local,
				Message: fmt.Sprintf("ignored unsupported notation <%s>", o.XMLName.Local),
			})
		}
	}

	dur, err := measure.NewFraction(xn.Duration, 4*st.divisions)
	if err != nil || !dur.IsPositive() {
		return
	}

	sIdx := xn.Staff - 1
	if sIdx < 0 || sIdx >= st.staffCount {
		sIdx = 0
	}
	vSlot := 0
	if xn.Chord != nil {
		vSlot = 1
	} else if xn.Voice > 1 {
		if (st.staffCount == 1 && xn.Voice > 2) || (st.staffCount == 2 && xn.Voice > 4) {
			*st.warnings = append(*st.warnings, Warning{
				Code: WarnExtraVoiceDropped, MeasureNumber: st.mNum, PartName: st.pName, Element: "voice",
				Message: fmt.Sprintf("dropped voice %d (max 2 voices per staff)", xn.Voice),
			})
			st.cursor, _ = st.cursor.Add(dur)
			return
		}
		if (st.staffCount == 1 && xn.Voice == 2) || (st.staffCount == 2 && (xn.Voice == 2 || xn.Voice == 4)) {
			vSlot = 1
		}
	}

	noteOffset := st.cursor
	if xn.Chord != nil {
		noteOffset = st.lastNoteOffset
		for _, existing := range st.voicesByStaff[sIdx][1] {
			if existing.offset.Equal(noteOffset) {
				*st.warnings = append(*st.warnings, Warning{
					Code: WarnChordTruncated, MeasureNumber: st.mNum, PartName: st.pName, Element: "chord",
					Message: "truncated 3rd+ chord tone beyond 2-voice staff limit",
				})
				return
			}
		}
	} else {
		st.lastNoteOffset = st.cursor
		st.cursor, _ = st.cursor.Add(dur)
	}

	tStart, tStop, sStarts, sStops := extractNoteArticulationSpans(xn)
	evID := string(st.s.MintID(score.PrefixEvent))
	ev := buildImportedEvent(st, evID, dur, xn, tStop)

	if ev.IsNote() {
		st.spans.attachToPitchedNote(st, sIdx, score.NodeID(evID))
	}

	st.voicesByStaff[sIdx][vSlot] = append(st.voicesByStaff[sIdx][vSlot], pendingNote{
		offset: noteOffset, ev: ev, tieStart: tStart, tieStop: tStop, slurStart: sStarts, slurStop: sStops,
	})
}

func extractNoteArticulationSpans(xn xmlNote) (tStart, tStop bool, sStarts, sStops []int) {
	for _, t := range xn.Ties {
		if t.Type == "start" {
			tStart = true
		} else if t.Type == "stop" {
			tStop = true
		}
	}
	if xn.Notations != nil {
		for _, t := range xn.Notations.Ties {
			if t.Type == "start" {
				tStart = true
			} else if t.Type == "stop" {
				tStop = true
			}
		}
		for _, sl := range xn.Notations.Slurs {
			num := sl.Number
			if num == 0 {
				num = 1
			}
			if sl.Type == "start" {
				sStarts = append(sStarts, num)
			} else if sl.Type == "stop" {
				sStops = append(sStops, num)
			}
		}
	}
	return tStart, tStop, sStarts, sStops
}

func buildImportedEvent(st *measureParseState, evID string, dur measure.Fraction, xn xmlNote, tStop bool) note.Event {
	if xn.Rest != nil || xn.Pitch == nil {
		return note.NewRest(evID, dur)
	}
	pVal := note.Pitch{
		Step:   note.PitchStep(strings.ToUpper(strings.TrimSpace(xn.Pitch.Step))),
		Alter:  xn.Pitch.Alter,
		Octave: xn.Pitch.Octave,
	}
	if st.transposeChromatic != 0 {
		pVal = note.PitchFromMIDI(pVal.MIDI()+st.transposeChromatic, st.s.ActiveKeySignature(st.mIdx))
	}
	if err := pVal.Validate(); err != nil {
		pVal = note.PitchFromMIDI(pVal.MIDI(), st.s.ActiveKeySignature(st.mIdx))
	}
	ev := note.NewNote(evID, dur, pVal)
	if len(xn.Lyrics) > 0 {
		if tStop {
			*st.warnings = append(*st.warnings, Warning{
				Code: WarnLyricOnTiedNote, MeasureNumber: st.mNum, PartName: st.pName, Element: "lyric",
				Message: "stripped lyric on tied continuation note",
			})
			return ev
		}
		var ls []note.Lyric
		for _, xl := range xn.Lyrics {
			vNum := xl.Number
			if vNum < 1 || vNum > 4 {
				vNum = 1
			}
			syl := note.SyllabicKind(strings.ToLower(strings.TrimSpace(xl.Syllabic)))
			switch syl {
			case note.SyllabicSingle, note.SyllabicBegin, note.SyllabicMiddle, note.SyllabicEnd:
			default:
				syl = note.SyllabicSingle
			}
			if xl.Text != "" {
				ls = append(ls, note.Lyric{Verse: vNum, Text: xl.Text, Syllabic: syl})
			}
		}
		ev.Lyrics = ls
	}
	return ev
}

func finalizeImportedMeasure(st *measureParseState, xm xmlMeasure) error {
	st.spans.flushMeasure(st)

	if st.mIdx == 0 {
		if st.s.MeasureMap[0].TimeSignature == nil {
			ts := measure.TimeSignature{Beats: 4, BeatType: 4}
			st.s.MeasureMap[0].TimeSignature = &ts
		}
		if st.s.MeasureMap[0].KeySignature == nil {
			ks := note.KeySignature{Fifths: 0, Mode: "major"}
			st.s.MeasureMap[0].KeySignature = &ks
		}
		if st.s.MeasureMap[0].Tempo == nil {
			tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: 120}
			st.s.MeasureMap[0].Tempo = &tp
		}
		if xm.Implicit == "yes" && len(st.voicesByStaff[0][0]) > 0 {
			var sum measure.Fraction
			for _, pn := range st.voicesByStaff[0][0] {
				sum, _ = sum.Add(pn.ev.Duration)
			}
			barDur := st.s.ActiveTimeSignature(0).BarDuration()
			if sum.IsPositive() && sum.Cmp(barDur) < 0 {
				st.s.MeasureMap[0].CapacityOverride = &sum
			}
		}
	}

	cap := st.s.EffectiveCapacity(st.mIdx)
	ts := st.s.ActiveTimeSignature(st.mIdx)
	origin := st.s.MetricOrigin(st.mIdx)

	for sIdx := 0; sIdx < st.staffCount; sIdx++ {
		stID := st.p.Staves[sIdx].StaffID
		var voices []note.Voice
		for vSlot := 0; vSlot < 2; vSlot++ {
			pns := st.voicesByStaff[sIdx][vSlot]
			if vSlot == 1 && len(pns) == 0 {
				continue
			}
			var pinned []note.PinnedSpan
			var rawSum measure.Fraction
			trimmedOrPadded := false
			for _, pn := range pns {
				rawSum, _ = rawSum.Add(pn.ev.Duration)
				if pn.ev.IsNote() && pn.offset.Cmp(cap) < 0 {
					evCopy := pn.ev.Clone()
					end, _ := pn.offset.Add(evCopy.Duration)
					if end.Cmp(cap) > 0 {
						rem, _ := cap.Sub(pn.offset)
						evCopy.Duration = rem
						trimmedOrPadded = true
					}
					pinned = append(pinned, note.PinnedSpan{Offset: pn.offset, Event: evCopy})
				}
			}
			if len(pns) > 0 && !rawSum.Equal(cap) {
				trimmedOrPadded = true
			}
			if trimmedOrPadded {
				*st.warnings = append(*st.warnings, Warning{
					Code: WarnBarPaddedOrTrimmed, MeasureNumber: st.mNum, PartName: st.pName, Element: "measure",
					Message: fmt.Sprintf("normalized bar %d capacity from %s to %s", st.mNum, rawSum, cap),
				})
			}
			vID := st.s.MintID(score.PrefixVoice)
			normV, err := (note.Voice{VoiceID: string(vID)}).NormalizeGaps(ts, origin, cap, pinned, func() string {
				return string(st.s.MintID(score.PrefixEvent))
			})
			if err != nil {
				return score.ToDomainError(err)
			}
			voices = append(voices, normV)

			for _, pn := range pns {
				eID := score.NodeID(pn.ev.EventID)
				if pn.tieStop {
					if startID, ok := st.openTies[[2]int{sIdx, vSlot}]; ok {
						st.s.Spans = append(st.s.Spans, score.Span{
							SpanID: st.s.MintID(score.PrefixTie), Kind: score.SpanTie, StaffID: stID, VoiceSlot: vSlot,
							StartEventID: startID, EndEventID: eID,
						})
						delete(st.openTies, [2]int{sIdx, vSlot})
					}
				}
				if pn.tieStart {
					st.openTies[[2]int{sIdx, vSlot}] = eID
				}
				for _, num := range pn.slurStop {
					if startID, ok := st.openSlurs[[3]int{sIdx, vSlot, num}]; ok {
						st.s.Spans = append(st.s.Spans, score.Span{
							SpanID: st.s.MintID(score.PrefixSlur), Kind: score.SpanSlur, StaffID: stID, VoiceSlot: vSlot,
							StartEventID: startID, EndEventID: eID,
						})
						delete(st.openSlurs, [3]int{sIdx, vSlot, num})
					}
				}
				for _, num := range pn.slurStart {
					st.openSlurs[[3]int{sIdx, vSlot, num}] = eID
				}
			}
		}
		st.p.Staves[sIdx].Measures[st.mIdx] = score.Measure{MeasureID: st.s.MeasureMap[st.mIdx].MeasureID, Voices: voices}
	}
	return nil
}
