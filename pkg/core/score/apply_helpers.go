package score

import (
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

func buildEmptyRests(next *Score, ts measure.TimeSignature, origin, cap measure.Fraction) []note.Event {
	durs := note.DecomposeRests(ts, origin, cap, measure.Fraction{Num: 0, Den: 1}, cap)
	events := make([]note.Event, len(durs))
	for i, d := range durs {
		events[i] = note.NewRest(string(next.MintID(PrefixEvent)), d)
	}
	return events
}

func appendSynchronizedMeasure(next *Score, ts measure.TimeSignature) MeasureInsertOp {
	return insertSynchronizedMeasure(next, ts, len(next.MeasureMap))
}

func insertSynchronizedMeasure(next *Score, ts measure.TimeSignature, idx int) MeasureInsertOp {
	mID := next.MintID(PrefixMeasure)
	meta := MeasureMeta{MeasureID: mID, Index: idx}
	if idx > 0 && idx < len(next.MeasureMap) {
		left := next.MeasureMap[idx-1].Volta
		right := next.MeasureMap[idx].Volta
		if left != nil && right != nil && left.GroupID == right.GroupID {
			meta.Volta = left.Clone()
		}
	}

	mm := make([]MeasureMeta, 0, len(next.MeasureMap)+1)
	mm = append(mm, next.MeasureMap[:idx]...)
	mm = append(mm, meta)
	mm = append(mm, next.MeasureMap[idx:]...)
	for i := range mm {
		mm[i].Index = i
	}
	next.MeasureMap = mm

	barDur := ts.BarDuration()
	origin := measure.Fraction{Num: 0, Den: 1}
	op := MeasureInsertOp{Index: idx, Meta: meta}
	for pIdx := range next.Parts {
		for sIdx := range next.Parts[pIdx].Staves {
			st := &next.Parts[pIdx].Staves[sIdx]
			vID := next.MintID(PrefixVoice)
			events := buildEmptyRests(next, ts, origin, barDur)
			m := Measure{MeasureID: mID, Voices: []note.Voice{{VoiceID: string(vID), Events: events}}}
			ms := make([]Measure, 0, len(st.Measures)+1)
			ms = append(ms, st.Measures[:idx]...)
			ms = append(ms, m)
			ms = append(ms, st.Measures[idx:]...)
			st.Measures = ms
			op.StaffMeasures = append(op.StaffMeasures, StaffMeasurePatch{
				PartID:  next.Parts[pIdx].PartID,
				StaffID: st.StaffID,
				Measure: m.Clone(),
			})
		}
	}
	return op
}

func buildBar0MetaPatch(before, after *Score) Patch {
	origM := before.Parts[0].Staves[0].Measures[0]
	return Patch{
		BeforeNextID: before.NextID,
		AfterNextID:  after.NextID,
		Touched: []StaffMeasureDeltaEntry{{
			PartIdx: 0, StaffIdx: 0, MeasureIdx: 0,
			BeforeMeta: before.MeasureMap[0].Clone(), AfterMeta: after.MeasureMap[0].Clone(),
			BeforeMeasure: origM.Clone(), AfterMeasure: origM.Clone(),
		}},
	}
}

func buildMeasureMetaPatch(before, after *Score, indices []int) Patch {
	touched := make([]StaffMeasureDeltaEntry, 0, len(indices))
	for _, mIdx := range indices {
		origM := before.Parts[0].Staves[0].Measures[mIdx]
		touched = append(touched, StaffMeasureDeltaEntry{
			PartIdx:       0,
			StaffIdx:      0,
			MeasureIdx:    mIdx,
			BeforeMeta:    before.MeasureMap[mIdx].Clone(),
			AfterMeta:     after.MeasureMap[mIdx].Clone(),
			BeforeMeasure: origM.Clone(),
			AfterMeasure:  origM.Clone(),
		})
	}
	return Patch{
		BeforeNextID: before.NextID,
		AfterNextID:  after.NextID,
		Touched:      touched,
	}
}

func buildStructuralPatch(before, after *Score) Patch {
	return Patch{
		BeforeNextID:         before.NextID,
		AfterNextID:          after.NextID,
		MetadataChanged:      !before.Metadata.Equal(after.Metadata),
		BeforeMetadata:       before.Metadata,
		AfterMetadata:        after.Metadata,
		SpansChanged:         !spansEqual(before.Spans, after.Spans),
		BeforeSpans:          cloneSpans(before.Spans),
		AfterSpans:           cloneSpans(after.Spans),
		CustomTimbresChanged: !customTimbresEqual(before.CustomTimbres, after.CustomTimbres),
		BeforeCustomTimbres:  cloneCustomTimbres(before.CustomTimbres),
		AfterCustomTimbres:   cloneCustomTimbres(after.CustomTimbres),
		DirectorNotesChanged: !directorNotesEqual(before.DirectorNotes, after.DirectorNotes),
		BeforeDirectorNotes:  cloneDirectorNotes(before.DirectorNotes),
		AfterDirectorNotes:   cloneDirectorNotes(after.DirectorNotes),
		StructureChanged:     true,
		BeforeParts:          cloneParts(before.Parts),
		AfterParts:           cloneParts(after.Parts),
		BeforeMeasureMap:     cloneMeasureMetas(before.MeasureMap),
		AfterMeasureMap:      cloneMeasureMetas(after.MeasureMap),
	}
}

func buildDiffPatch(before, after *Score) Patch {
	if !customTimbresEqual(before.CustomTimbres, after.CustomTimbres) ||
		!partsStructureEqual(before.Parts, after.Parts) ||
		!measureOrderEqual(before.MeasureMap, after.MeasureMap) {
		return buildStructuralPatch(before, after)
	}
	p := Patch{
		BeforeNextID:         before.NextID,
		AfterNextID:          after.NextID,
		MetadataChanged:      !before.Metadata.Equal(after.Metadata),
		BeforeMetadata:       before.Metadata,
		AfterMetadata:        after.Metadata,
		SpansChanged:         !spansEqual(before.Spans, after.Spans),
		BeforeSpans:          cloneSpans(before.Spans),
		AfterSpans:           cloneSpans(after.Spans),
		DirectorNotesChanged: !directorNotesEqual(before.DirectorNotes, after.DirectorNotes),
		BeforeDirectorNotes:  cloneDirectorNotes(before.DirectorNotes),
		AfterDirectorNotes:   cloneDirectorNotes(after.DirectorNotes),
	}
	for mIdx := range after.MeasureMap {
		metaChanged := !measureMetaEqual(before.MeasureMap[mIdx], after.MeasureMap[mIdx])
		for pIdx := range after.Parts {
			for sIdx := range after.Parts[pIdx].Staves {
				bm := before.Parts[pIdx].Staves[sIdx].Measures[mIdx]
				am := after.Parts[pIdx].Staves[sIdx].Measures[mIdx]
				if metaChanged || !measureEqual(bm, am) {
					p.Touched = append(p.Touched, StaffMeasureDeltaEntry{
						PartIdx: pIdx, StaffIdx: sIdx, MeasureIdx: mIdx,
						BeforeMeta: before.MeasureMap[mIdx].Clone(), AfterMeta: after.MeasureMap[mIdx].Clone(),
						BeforeMeasure: bm.Clone(), AfterMeasure: am.Clone(),
					})
				}
			}
		}
	}
	return p
}

func partsStructureEqual(a, b []Part) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].PartID != b[i].PartID || a[i].Role != b[i].Role ||
			a[i].Name != b[i].Name || a[i].ShortName != b[i].ShortName ||
			!a[i].Transpose.Equal(b[i].Transpose) ||
			!a[i].Timbre.Equal(b[i].Timbre) ||
			len(a[i].Staves) != len(b[i].Staves) {
			return false
		}
		for j := range a[i].Staves {
			if a[i].Staves[j].StaffID != b[i].Staves[j].StaffID || a[i].Staves[j].Clef != b[i].Staves[j].Clef {
				return false
			}
		}
	}
	return true
}

func measureOrderEqual(a, b []MeasureMeta) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].MeasureID != b[i].MeasureID {
			return false
		}
	}
	return true
}

func measureMetaEqual(a, b MeasureMeta) bool {
	if a.MeasureID != b.MeasureID || a.Index != b.Index {
		return false
	}
	if (a.TimeSignature == nil) != (b.TimeSignature == nil) ||
		(a.TimeSignature != nil && *a.TimeSignature != *b.TimeSignature) {
		return false
	}
	if (a.CapacityOverride == nil) != (b.CapacityOverride == nil) ||
		(a.CapacityOverride != nil && !a.CapacityOverride.Equal(*b.CapacityOverride)) {
		return false
	}
	if (a.KeySignature == nil) != (b.KeySignature == nil) ||
		(a.KeySignature != nil && *a.KeySignature != *b.KeySignature) {
		return false
	}
	if (a.Tempo == nil) != (b.Tempo == nil) ||
		(a.Tempo != nil && (a.Tempo.BPM != b.Tempo.BPM || !a.Tempo.BeatUnit.Equal(b.Tempo.BeatUnit))) {
		return false
	}
	if a.BarlineLeft != b.BarlineLeft || a.BarlineRight != b.BarlineRight || a.RepeatTimes != b.RepeatTimes {
		return false
	}
	if !a.Volta.Equal(b.Volta) {
		return false
	}
	return true
}

func measureEqual(a, b Measure) bool {
	if a.MeasureID != b.MeasureID || len(a.Voices) != len(b.Voices) {
		return false
	}
	for i := range a.Voices {
		va, vb := a.Voices[i], b.Voices[i]
		if va.VoiceID != vb.VoiceID || len(va.Events) != len(vb.Events) {
			return false
		}
		for j := range va.Events {
			ea, eb := va.Events[j], vb.Events[j]
			if ea.EventID != eb.EventID || ea.Kind != eb.Kind || !ea.Duration.Equal(eb.Duration) {
				return false
			}
			if !ea.EqualPitches(eb) {
				return false
			}
			if !ea.EqualExpressions(eb) {
				return false
			}
			if !ea.EqualGraceTuplet(eb) {
				return false
			}
			if len(ea.Lyrics) != len(eb.Lyrics) {
				return false
			}
			for k := range ea.Lyrics {
				if ea.Lyrics[k] != eb.Lyrics[k] {
					return false
				}
			}
		}
	}
	return true
}

func allMeasureIDs(s *Score) []string {
	out := make([]string, len(s.MeasureMap))
	for i, m := range s.MeasureMap {
		out[i] = string(m.MeasureID)
	}
	return out
}

func syncReconciledPatch(before, next *Score, patch *Patch, affected []string) []string {
	beforeSpans := cloneSpans(before.Spans)
	strippedRefs := next.reconcileSpans()
	if !spansEqual(beforeSpans, next.Spans) {
		patch.SpansChanged = true
		patch.BeforeSpans = beforeSpans
		patch.AfterSpans = cloneSpans(next.Spans)
	} else if patch.SpansChanged {
		patch.SpansChanged = false
		patch.BeforeSpans = nil
		patch.AfterSpans = nil
	}
	if len(strippedRefs) > 0 {
		affected = mergeStrippedMeasuresIntoPatch(before, next, patch, affected, strippedRefs)
	}
	beforeNotes := cloneDirectorNotes(before.DirectorNotes)
	next.reconcileDirectorNotes()
	if !directorNotesEqual(beforeNotes, next.DirectorNotes) {
		patch.DirectorNotesChanged = true
		patch.BeforeDirectorNotes = beforeNotes
		patch.AfterDirectorNotes = cloneDirectorNotes(next.DirectorNotes)
	} else if patch.DirectorNotesChanged {
		patch.DirectorNotesChanged = false
		patch.BeforeDirectorNotes = nil
		patch.AfterDirectorNotes = nil
	}
	return affected
}
