package score

import (
	"fmt"
	"sort"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// VoicingTone describes one sounding vocal note in an SATB VerticalSlice.
type VoicingTone struct {
	PartIdx int
	Role    PartRole
	MIDI    int
	Pitch   note.Pitch
}

// VoicingTransformStrategy decouples SATB voicing transformation algorithms (<= 2 methods).
type VoicingTransformStrategy interface {
	Kind() VoicingTransformKind
	Transform(tones []VoicingTone, pedalLock bool) ([]int, error)
}

var voicingStrategies = map[VoicingTransformKind]VoicingTransformStrategy{
	VoicingSpreadClose: spreadCloseStrategy{},
	VoicingSpreadOpen:  spreadOpenStrategy{},
	VoicingInvertUp:    invertStrategy{dir: 1},
	VoicingInvertDown:  invertStrategy{dir: -1},
}

type spreadCloseStrategy struct{}

func (spreadCloseStrategy) Kind() VoicingTransformKind { return VoicingSpreadClose }
func (spreadCloseStrategy) Transform(tones []VoicingTone, pedalLock bool) ([]int, error) {
	return computeCloseSpread(tones, pedalLock)
}

type spreadOpenStrategy struct{}

func (spreadOpenStrategy) Kind() VoicingTransformKind { return VoicingSpreadOpen }
func (spreadOpenStrategy) Transform(tones []VoicingTone, pedalLock bool) ([]int, error) {
	closeMIDIs, err := computeCloseSpread(tones, pedalLock)
	if err != nil {
		return nil, err
	}
	if len(tones) < 3 {
		return closeMIDIs, nil
	}
	// Drop-2 on upper 3 voices: A_open = T_close, T_open = A_close - 12.
	out := append([]int(nil), closeMIDIs...)
	aOpen := closeMIDIs[2]
	tOpen := closeMIDIs[1] - 12
	if tOpen < note.MinMIDIPitch {
		return nil, NewDomainError(ErrOutOfRange, "drop-2 voicing out of MIDI range")
	}
	out[1] = aOpen
	out[2] = tOpen
	if len(out) == 4 {
		if pedalLock {
			if out[2] < out[3] {
				// Respect pedalLock and non-crossing: skip slice safely if Drop-2 would cross locked Bass.
				res := make([]int, len(tones))
				for i, t := range tones {
					res[i] = t.MIDI
				}
				return res, nil
			}
		} else {
			for out[3] > out[2] && out[3]-12 >= note.MinMIDIPitch {
				out[3] -= 12
			}
			if out[3] > out[2] {
				out[3] = out[2]
			}
		}
	}
	return out, nil
}

type invertStrategy struct{ dir int }

func (s invertStrategy) Kind() VoicingTransformKind {
	if s.dir > 0 {
		return VoicingInvertUp
	}
	return VoicingInvertDown
}

func (s invertStrategy) Transform(tones []VoicingTone, pedalLock bool) ([]int, error) {
	if len(tones) < 3 {
		return nil, NewDomainError(ErrInvalidTarget, "voicing inversion requires >= 3 vocal parts")
	}
	out := make([]int, len(tones))
	for i, t := range tones {
		out[i] = t.MIDI
	}
	endRot := len(tones)
	if pedalLock && len(tones) == 4 {
		endRot = 3 // Keep S (0) and B (3) locked; rotate A, T.
	}
	if endRot <= 2 {
		rotPCs := []int{((tones[1].MIDI % 12) + 12) % 12, ((tones[2].MIDI % 12) + 12) % 12}
		out[1] = highestBelowOrEqual(tones[0].MIDI, rotPCs[1], note.MinMIDIPitch)
		out[2] = highestBelowOrEqual(out[1], rotPCs[0], note.MinMIDIPitch)
		if len(out) == 4 && out[2] < out[3] {
			out[2] = out[3]
		}
		return out, nil
	}

	rotLen := endRot - 1
	pcs := make([]int, rotLen)
	for i := 0; i < rotLen; i++ {
		pcs[i] = ((tones[1+i].MIDI % 12) + 12) % 12
	}
	rotated := make([]int, rotLen)
	for i := 0; i < rotLen; i++ {
		srcIdx := (i + s.dir + rotLen) % rotLen
		rotated[i] = pcs[srcIdx]
	}

	// Assign octaves top-down starting below Soprano while preserving non-crossing.
	ceil := tones[0].MIDI
	for i := 0; i < rotLen; i++ {
		minFloor := note.MinMIDIPitch
		if i == rotLen-1 && len(tones) == 4 && !pedalLock {
			minFloor = 41 // F2 choral bass floor when unconstrained
		}
		placed := highestBelowOrEqual(ceil, rotated[i], minFloor)
		if i == rotLen-1 && len(tones) == 4 && !pedalLock && placed > 62 {
			// Place Bass comfortably in choral bass register [41..62] if possible.
			if cand := highestBelowOrEqual(62, rotated[i], 41); cand <= ceil {
				placed = cand
			}
		}
		out[1+i] = placed
		ceil = placed
	}
	if pedalLock && len(out) == 4 && out[2] < out[3] {
		out[2] = out[3]
	}
	return out, nil
}

func computeCloseSpread(tones []VoicingTone, pedalLock bool) ([]int, error) {
	if len(tones) < 3 {
		return nil, NewDomainError(ErrInvalidTarget, "voicing spread requires >= 3 vocal parts")
	}
	sMIDI := tones[0].MIDI
	inner := make([]int, 2)
	for i := 0; i < 2; i++ {
		pc := ((tones[1+i].MIDI % 12) + 12) % 12
		inner[i] = highestBelowOrEqual(sMIDI, pc, note.MinMIDIPitch)
	}
	// Sort descending so inner[0] (Alto) >= inner[1] (Tenor), guaranteeing Close->Open->Close idempotency.
	if inner[0] < inner[1] {
		inner[0], inner[1] = inner[1], inner[0]
	}
	// If Alto and Tenor have identical pitch class, separate by an octave if Bass doesn't collide.
	out := make([]int, len(tones))
	out[0] = sMIDI
	out[1] = inner[0]
	out[2] = inner[1]
	if len(tones) == 4 {
		bMIDI := tones[3].MIDI
		if !pedalLock && bMIDI > out[2] {
			bPC := ((bMIDI % 12) + 12) % 12
			bMIDI = highestBelowOrEqual(out[2], bPC, note.MinMIDIPitch)
		}
		if pedalLock && out[2] < bMIDI {
			res := make([]int, len(tones))
			for i, t := range tones {
				res[i] = t.MIDI
			}
			return res, nil
		}
		out[3] = bMIDI
	}
	return out, nil
}

func highestBelowOrEqual(ceil, pc, floor int) int {
	for m := ceil; m >= floor; m-- {
		if ((m%12)+12)%12 == pc {
			return m
		}
	}
	return ceil
}

func (s *Score) applyVoicingTransform(c ApplyVoicingTransformCommand) (*Score, Patch, []string, string, bool, error) {
	strat, ok := voicingStrategies[c.Kind]
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("unsupported voicing transform %q", c.Kind))
	}
	startMIdx, ok := s.FindMeasureIndex(c.MeasureID)
	if !ok {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", c.MeasureID))
	}
	startBeat := s.measureStartBeat(startMIdx)
	startBeat, _ = startBeat.Add(c.Offset)
	endBeat := startBeat
	if c.EndMeasureID != "" {
		endMIdx, ok := s.FindMeasureIndex(c.EndMeasureID)
		if !ok {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("endMeasureId %s not found", c.EndMeasureID))
		}
		endBeat = s.measureStartBeat(endMIdx)
		if c.EndOffset != nil {
			endBeat, _ = endBeat.Add(*c.EndOffset)
		}
	} else if c.EndOffset != nil {
		endBeat = s.measureStartBeat(startMIdx)
		endBeat, _ = endBeat.Add(*c.EndOffset)
	}
	if endBeat.Cmp(startBeat) < 0 {
		return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, "voicing range end precedes start")
	}

	roleOrder := map[PartRole]int{RoleSoprano: 0, RoleAlto: 1, RoleTenor: 2, RoleBass: 3}
	type sliceNoteRef struct {
		pIdx   int
		mIdx   int
		eIdx   int
		role   PartRole
		onset  measure.Fraction
		midi   int
		pitch  note.Pitch
	}

	tieStops := s.TiedContinuationIDs()
	slicesByBeat := make(map[string][]sliceNoteRef)
	beatMap := make(map[string]measure.Fraction)
	for pIdx, p := range s.Parts {
		if !p.IsVocal() || len(p.Staves) == 0 {
			continue
		}
		cur := measure.Fraction{Num: 0, Den: 1}
		for mIdx, m := range p.Staves[0].Measures {
			if len(m.Voices) == 0 {
				cur, _ = cur.Add(s.EffectiveCapacity(mIdx))
				continue
			}
			pos := cur
			for eIdx, ev := range m.Voices[0].Events {
				if pos.Cmp(startBeat) >= 0 && pos.Cmp(endBeat) <= 0 && ev.IsNote() && !ev.IsGrace() && ev.Pitch != nil && !tieStops[ev.EventID] {
					k := pos.String()
					beatMap[k] = pos
					slicesByBeat[k] = append(slicesByBeat[k], sliceNoteRef{
						pIdx: pIdx, mIdx: mIdx, eIdx: eIdx, role: p.Role, onset: pos, midi: ev.Pitch.MIDI(), pitch: *ev.Pitch,
					})
				}
				pos, _ = pos.Add(ev.Duration)
			}
			cur, _ = cur.Add(s.EffectiveCapacity(mIdx))
		}
	}

	var keys []string
	for k := range slicesByBeat {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		return beatMap[keys[i]].Cmp(beatMap[keys[j]]) < 0
	})

	next := cloneScoreShallow(s)
	changed := false
	touchedSeen := make(map[[2]int]bool)
	var touched []StaffMeasureDeltaEntry
	var affected []string
	affectedSeen := make(map[string]bool)

	for _, k := range keys {
		refs := slicesByBeat[k]
		sort.Slice(refs, func(i, j int) bool { return roleOrder[refs[i].role] < roleOrder[refs[j].role] })
		if len(refs) < 3 || refs[0].role != RoleSoprano {
			continue
		}
		tones := make([]VoicingTone, len(refs))
		for i, r := range refs {
			tones[i] = VoicingTone{PartIdx: r.pIdx, Role: r.role, MIDI: r.midi, Pitch: r.pitch}
		}
		newMIDIs, err := strat.Transform(tones, c.PedalLock)
		if err != nil {
			return nil, Patch{}, nil, "", false, err
		}
		for i, r := range refs {
			if newMIDIs[i] == r.midi {
				continue
			}
			changed = true
			keyPair := [2]int{r.pIdx, r.mIdx}
			if !touchedSeen[keyPair] {
				touchedSeen[keyPair] = true
				touched = append(touched, StaffMeasureDeltaEntry{
					PartIdx: r.pIdx, StaffIdx: 0, MeasureIdx: r.mIdx,
					BeforeMeta: s.MeasureMap[r.mIdx].Clone(), AfterMeta: next.MeasureMap[r.mIdx].Clone(),
					BeforeMeasure: s.Parts[r.pIdx].Staves[0].Measures[r.mIdx].Clone(),
				})
			}
			newPitch := note.PitchFromMIDI(newMIDIs[i], next.ActiveKeySignature(r.mIdx))
			ev := &next.Parts[r.pIdx].Staves[0].Measures[r.mIdx].Voices[0].Events[r.eIdx]
			ev.Pitch = &newPitch
			mID := string(next.MeasureMap[r.mIdx].MeasureID)
			if !affectedSeen[mID] {
				affectedSeen[mID] = true
				affected = append(affected, mID)
			}
		}
	}

	if !changed {
		return s, Patch{}, []string{}, "", false, nil
	}
	for i := range touched {
		e := &touched[i]
		e.AfterMeasure = next.Parts[e.PartIdx].Staves[0].Measures[e.MeasureIdx].Clone()
	}
	return next, Patch{BeforeNextID: s.NextID, AfterNextID: next.NextID, Touched: touched}, affected, "", true, nil
}

func (s *Score) measureStartBeat(targetIdx int) measure.Fraction {
	cur := measure.Fraction{Num: 0, Den: 1}
	for i := 0; i < targetIdx && i < len(s.MeasureMap); i++ {
		cur, _ = cur.Add(s.EffectiveCapacity(i))
	}
	return cur
}
