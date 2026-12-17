package core

// MeasurePatch represents a single updated measure in ScoreDelta.
type MeasurePatch struct {
	MeasureID string      `json:"measureId"`
	Meta      MeasureMeta `json:"meta"`
	Measure   Measure     `json:"measure"`
}

// ScoreDelta is the O(k) incremental payload sent to the TS client cache.
type ScoreDelta struct {
	NextID              uint64         `json:"nextId"`
	Metadata            *Metadata      `json:"metadata,omitempty"`
	MeasureOrderChanged bool           `json:"measureOrderChanged"`
	MeasureIDs          []string       `json:"measureIds,omitempty"`
	UpdatedMeasures     []MeasurePatch `json:"updatedMeasures"`
}

// MeasureDeltaEntry records before/after state for one in-place modified measure.
type MeasureDeltaEntry struct {
	Index         int
	BeforeMeta    MeasureMeta
	AfterMeta     MeasureMeta
	BeforeMeasure Measure
	AfterMeasure  Measure
}

// ScorePatch is an invertible O(k) memento enabling byte-exact Undo/Redo.
type ScorePatch struct {
	BeforeNextID        uint64
	AfterNextID         uint64
	MetadataChanged     bool
	BeforeMetadata      Metadata
	AfterMetadata       Metadata
	MeasureOrderChanged bool
	BeforeMeasureMap    []MeasureMeta
	AfterMeasureMap     []MeasureMeta
	InsertedIndex       int
	InsertedMeasure     *Measure
	RemovedIndex        int
	RemovedMeasure      *Measure
	Touched             []MeasureDeltaEntry
}

// ApplyForward transitions s forward through this patch without mutating s.
func (p ScorePatch) ApplyForward(s *Score) *Score {
	next := cloneScoreShallow(s)
	next.NextID = p.AfterNextID
	if p.MetadataChanged {
		next.Metadata = p.AfterMetadata
	}

	staffMeasures := next.Parts[0].Staves[0].Measures
	if p.MeasureOrderChanged {
		next.MeasureMap = cloneMeasureMetas(p.AfterMeasureMap)
		if p.InsertedMeasure != nil {
			idx := p.InsertedIndex
			m := p.InsertedMeasure.Clone()
			updated := make([]Measure, 0, len(staffMeasures)+1)
			updated = append(updated, staffMeasures[:idx]...)
			updated = append(updated, m)
			updated = append(updated, staffMeasures[idx:]...)
			staffMeasures = updated
		} else if p.RemovedMeasure != nil {
			idx := p.RemovedIndex
			updated := make([]Measure, 0, len(staffMeasures)-1)
			updated = append(updated, staffMeasures[:idx]...)
			updated = append(updated, staffMeasures[idx+1:]...)
			staffMeasures = updated
		}
		next.Parts[0].Staves[0].Measures = staffMeasures
	}

	for _, entry := range p.Touched {
		if !p.MeasureOrderChanged && entry.Index < len(next.MeasureMap) {
			next.MeasureMap[entry.Index] = entry.AfterMeta.Clone()
		}
		if entry.Index >= 0 && entry.Index < len(next.Parts[0].Staves[0].Measures) {
			next.Parts[0].Staves[0].Measures[entry.Index] = entry.AfterMeasure.Clone()
		}
	}
	return next
}

// ApplyReverse reverts s backward through this patch without mutating s.
func (p ScorePatch) ApplyReverse(s *Score) *Score {
	next := cloneScoreShallow(s)
	next.NextID = p.BeforeNextID
	if p.MetadataChanged {
		next.Metadata = p.BeforeMetadata
	}

	staffMeasures := next.Parts[0].Staves[0].Measures
	if p.MeasureOrderChanged {
		next.MeasureMap = cloneMeasureMetas(p.BeforeMeasureMap)
		if p.InsertedMeasure != nil {
			idx := p.InsertedIndex
			updated := make([]Measure, 0, len(staffMeasures)-1)
			updated = append(updated, staffMeasures[:idx]...)
			updated = append(updated, staffMeasures[idx+1:]...)
			staffMeasures = updated
		} else if p.RemovedMeasure != nil {
			idx := p.RemovedIndex
			m := p.RemovedMeasure.Clone()
			updated := make([]Measure, 0, len(staffMeasures)+1)
			updated = append(updated, staffMeasures[:idx]...)
			updated = append(updated, m)
			updated = append(updated, staffMeasures[idx:]...)
			staffMeasures = updated
		}
		next.Parts[0].Staves[0].Measures = staffMeasures
	}

	for _, entry := range p.Touched {
		if !p.MeasureOrderChanged && entry.Index < len(next.MeasureMap) {
			next.MeasureMap[entry.Index] = entry.BeforeMeta.Clone()
		}
		if entry.Index >= 0 && entry.Index < len(next.Parts[0].Staves[0].Measures) {
			next.Parts[0].Staves[0].Measures[entry.Index] = entry.BeforeMeasure.Clone()
		}
	}
	return next
}

// ToScoreDelta builds the wire ScoreDelta matching s's post-transition state.
func (p ScorePatch) ToScoreDelta(s *Score) ScoreDelta {
	delta := ScoreDelta{
		NextID:              s.NextID,
		MeasureOrderChanged: p.MeasureOrderChanged,
		UpdatedMeasures:     make([]MeasurePatch, 0, len(p.Touched)+1),
	}
	if p.MetadataChanged {
		md := s.Metadata
		delta.Metadata = &md
	}
	if p.MeasureOrderChanged {
		ids := make([]string, len(s.MeasureMap))
		for i, m := range s.MeasureMap {
			ids[i] = string(m.MeasureID)
		}
		delta.MeasureIDs = ids
	}

	seen := make(map[string]bool)
	staffMeasures := s.Parts[0].Staves[0].Measures
	appendMeasurePatch := func(idx int) {
		if idx < 0 || idx >= len(staffMeasures) {
			return
		}
		m := staffMeasures[idx]
		id := string(m.MeasureID)
		if seen[id] {
			return
		}
		seen[id] = true
		delta.UpdatedMeasures = append(delta.UpdatedMeasures, MeasurePatch{
			MeasureID: id,
			Meta:      s.MeasureMap[idx].Clone(),
			Measure:   m.Clone(),
		})
	}

	for _, entry := range p.Touched {
		appendMeasurePatch(entry.Index)
	}
	if p.MeasureOrderChanged && p.InsertedMeasure != nil {
		idx := p.InsertedIndex
		if idx >= 0 && idx < len(staffMeasures) && staffMeasures[idx].MeasureID == p.InsertedMeasure.MeasureID {
			appendMeasurePatch(idx)
		}
	}
	if p.MeasureOrderChanged && p.RemovedMeasure != nil {
		idx := p.RemovedIndex
		if idx >= 0 && idx < len(staffMeasures) && staffMeasures[idx].MeasureID == p.RemovedMeasure.MeasureID {
			// Undo of DeleteMeasure restored the deleted measure at RemovedIndex.
			appendMeasurePatch(idx)
			if idx == 0 && len(staffMeasures) > 1 {
				// Demoted Bar 1 must also sync so migrated header metadata clears in client cache.
				appendMeasurePatch(1)
			}
		} else if idx == 0 && len(staffMeasures) > 0 {
			// Forward/Redo DeleteMeasure(Bar 0): promoted Bar 0 inherited header metadata.
			appendMeasurePatch(0)
		}
	}
	return delta
}

func cloneScoreShallow(s *Score) *Score {
	mm := cloneMeasureMetas(s.MeasureMap)
	parts := make([]Part, len(s.Parts))
	for i, p := range s.Parts {
		staves := make([]Staff, len(p.Staves))
		for j, st := range p.Staves {
			measures := make([]Measure, len(st.Measures))
			copy(measures, st.Measures)
			staves[j] = Staff{
				StaffID:  st.StaffID,
				Clef:     st.Clef,
				Measures: measures,
			}
		}
		parts[i] = Part{
			PartID: p.PartID,
			Name:   p.Name,
			Staves: staves,
		}
	}
	return &Score{
		SchemaVersion: s.SchemaVersion,
		NextID:        s.NextID,
		Metadata:      s.Metadata,
		MeasureMap:    mm,
		Parts:         parts,
	}
}

func cloneMeasureMetas(src []MeasureMeta) []MeasureMeta {
	out := make([]MeasureMeta, len(src))
	for i, m := range src {
		out[i] = m.Clone()
	}
	return out
}
