package score

// StaffMeasurePatch carries the updated Measure for one (partId, staffId) in a Delta.
type StaffMeasurePatch struct {
	PartID  NodeID  `json:"partId"`
	StaffID NodeID  `json:"staffId"`
	Measure Measure `json:"measure"`
}

// MeasurePatch represents a single updated measure across touched staves in Delta.
type MeasurePatch struct {
	MeasureID     string              `json:"measureId"`
	Meta          MeasureMeta         `json:"meta"`
	StaffMeasures []StaffMeasurePatch `json:"staffMeasures"`
}

// Delta is the O(k) incremental wire payload sent to the client score cache.
type Delta struct {
	NextID              uint64         `json:"nextId"`
	Metadata            *Metadata      `json:"metadata,omitempty"`
	MeasureOrderChanged bool           `json:"measureOrderChanged"`
	MeasureIDs          []string       `json:"measureIds,omitempty"`
	UpdatedMeasures     []MeasurePatch `json:"updatedMeasures"`
	SpansChanged         bool           `json:"spansChanged"`
	Spans                []Span         `json:"spans,omitempty"`
	DirectorNotesChanged bool           `json:"directorNotesChanged,omitempty"`
	DirectorNotes        []DirectorNote `json:"directorNotes,omitempty"`
}

// StaffMeasureDeltaEntry records before/after state for one modified (part, staff, measure).
type StaffMeasureDeltaEntry struct {
	PartIdx       int
	StaffIdx      int
	MeasureIdx    int
	BeforeMeta    MeasureMeta
	AfterMeta     MeasureMeta
	BeforeMeasure Measure
	AfterMeasure  Measure
}

// MeasureInsertOp records a synchronized measure insertion across all parts and staves.
type MeasureInsertOp struct {
	Index         int
	Meta          MeasureMeta
	StaffMeasures []StaffMeasurePatch
}

// MeasureRemoveOp records a synchronized measure deletion across all parts and staves.
type MeasureRemoveOp struct {
	Index         int
	Meta          MeasureMeta
	StaffMeasures []StaffMeasurePatch
}

// Patch is an invertible O(k) state transition produced by Score.Apply,
// enabling byte-exact undo/redo in session and incremental Delta projection.
type Patch struct {
	BeforeNextID        uint64
	AfterNextID         uint64
	MetadataChanged     bool
	BeforeMetadata      Metadata
	AfterMetadata       Metadata
	SpansChanged         bool
	BeforeSpans          []Span
	AfterSpans           []Span
	CustomTimbresChanged bool
	BeforeCustomTimbres  []CustomTimbrePreset
	AfterCustomTimbres   []CustomTimbrePreset
	DirectorNotesChanged bool
	BeforeDirectorNotes  []DirectorNote
	AfterDirectorNotes   []DirectorNote
	StructureChanged     bool
	BeforeParts         []Part
	AfterParts          []Part
	MeasureOrderChanged bool
	BeforeMeasureMap    []MeasureMeta
	AfterMeasureMap     []MeasureMeta
	Inserted            []MeasureInsertOp
	Removed             []MeasureRemoveOp
	Touched             []StaffMeasureDeltaEntry
}

// ApplyForward transitions s forward through this patch without mutating s.
func (p Patch) ApplyForward(s *Score) *Score {
	next := cloneScoreShallow(s)
	next.NextID = p.AfterNextID
	if p.MetadataChanged {
		next.Metadata = p.AfterMetadata
	}
	if p.SpansChanged {
		next.Spans = cloneSpans(p.AfterSpans)
	}
	if p.CustomTimbresChanged {
		next.CustomTimbres = cloneCustomTimbres(p.AfterCustomTimbres)
	}
	if p.DirectorNotesChanged {
		next.DirectorNotes = cloneDirectorNotes(p.AfterDirectorNotes)
	}
	if p.StructureChanged {
		next.Parts = cloneParts(p.AfterParts)
		next.MeasureMap = cloneMeasureMetas(p.AfterMeasureMap)
		return next
	}

	// Apply in-place pre-insert/remove touched measures first when appending, or handle order ops.
	if p.MeasureOrderChanged {
		next.MeasureMap = cloneMeasureMetas(p.AfterMeasureMap)
		for _, ins := range p.Inserted {
			insertStaffMeasuresAt(next, ins.Index, ins.StaffMeasures)
		}
		for _, rem := range p.Removed {
			removeStaffMeasuresAt(next, rem.Index)
		}
	}

	for _, entry := range p.Touched {
		if !p.MeasureOrderChanged && entry.MeasureIdx < len(next.MeasureMap) {
			next.MeasureMap[entry.MeasureIdx] = entry.AfterMeta.Clone()
		}
		if entry.PartIdx < len(next.Parts) && entry.StaffIdx < len(next.Parts[entry.PartIdx].Staves) {
			st := &next.Parts[entry.PartIdx].Staves[entry.StaffIdx]
			if entry.MeasureIdx >= 0 && entry.MeasureIdx < len(st.Measures) {
				st.Measures[entry.MeasureIdx] = entry.AfterMeasure.Clone()
			}
		}
	}
	return next
}

// ApplyReverse reverts s backward through this patch without mutating s.
func (p Patch) ApplyReverse(s *Score) *Score {
	next := cloneScoreShallow(s)
	next.NextID = p.BeforeNextID
	if p.MetadataChanged {
		next.Metadata = p.BeforeMetadata
	}
	if p.SpansChanged {
		next.Spans = cloneSpans(p.BeforeSpans)
	}
	if p.CustomTimbresChanged {
		next.CustomTimbres = cloneCustomTimbres(p.BeforeCustomTimbres)
	}
	if p.DirectorNotesChanged {
		next.DirectorNotes = cloneDirectorNotes(p.BeforeDirectorNotes)
	}
	if p.StructureChanged {
		next.Parts = cloneParts(p.BeforeParts)
		next.MeasureMap = cloneMeasureMetas(p.BeforeMeasureMap)
		return next
	}

	if p.MeasureOrderChanged {
		next.MeasureMap = cloneMeasureMetas(p.BeforeMeasureMap)
		for i := len(p.Removed) - 1; i >= 0; i-- {
			rem := p.Removed[i]
			insertStaffMeasuresAt(next, rem.Index, rem.StaffMeasures)
		}
		for i := len(p.Inserted) - 1; i >= 0; i-- {
			ins := p.Inserted[i]
			removeStaffMeasuresAt(next, ins.Index)
		}
	}

	for _, entry := range p.Touched {
		if !p.MeasureOrderChanged && entry.MeasureIdx < len(next.MeasureMap) {
			next.MeasureMap[entry.MeasureIdx] = entry.BeforeMeta.Clone()
		}
		if entry.PartIdx < len(next.Parts) && entry.StaffIdx < len(next.Parts[entry.PartIdx].Staves) {
			st := &next.Parts[entry.PartIdx].Staves[entry.StaffIdx]
			if entry.MeasureIdx >= 0 && entry.MeasureIdx < len(st.Measures) {
				st.Measures[entry.MeasureIdx] = entry.BeforeMeasure.Clone()
			}
		}
	}
	return next
}

// ToDelta builds the wire Delta matching s's post-transition state.
func (p Patch) ToDelta(s *Score) Delta {
	delta := Delta{
		NextID:              s.NextID,
		MeasureOrderChanged: p.MeasureOrderChanged,
		UpdatedMeasures:      make([]MeasurePatch, 0, len(p.Touched)+len(p.Inserted)),
		SpansChanged:         p.SpansChanged,
		DirectorNotesChanged: p.DirectorNotesChanged,
	}
	if p.MetadataChanged {
		md := s.Metadata
		delta.Metadata = &md
	}
	if p.SpansChanged {
		delta.Spans = cloneSpans(s.Spans)
	}
	if p.DirectorNotesChanged {
		delta.DirectorNotes = cloneDirectorNotes(s.DirectorNotes)
	}
	if p.MeasureOrderChanged {
		ids := make([]string, len(s.MeasureMap))
		for i, m := range s.MeasureMap {
			ids[i] = string(m.MeasureID)
		}
		delta.MeasureIDs = ids
	}

	byMeasure := make(map[string]int)
	addStaffMeasure := func(idx, pIdx, sIdx int) {
		if idx < 0 || idx >= len(s.MeasureMap) {
			return
		}
		if pIdx < 0 || pIdx >= len(s.Parts) || sIdx < 0 || sIdx >= len(s.Parts[pIdx].Staves) {
			return
		}
		part := s.Parts[pIdx]
		staff := part.Staves[sIdx]
		if idx >= len(staff.Measures) {
			return
		}
		m := staff.Measures[idx]
		mID := string(m.MeasureID)
		pos, ok := byMeasure[mID]
		if !ok {
			pos = len(delta.UpdatedMeasures)
			byMeasure[mID] = pos
			delta.UpdatedMeasures = append(delta.UpdatedMeasures, MeasurePatch{
				MeasureID:     mID,
				Meta:          s.MeasureMap[idx].Clone(),
				StaffMeasures: make([]StaffMeasurePatch, 0, 1),
			})
		}
		for _, existing := range delta.UpdatedMeasures[pos].StaffMeasures {
			if existing.PartID == part.PartID && existing.StaffID == staff.StaffID {
				return
			}
		}
		delta.UpdatedMeasures[pos].StaffMeasures = append(delta.UpdatedMeasures[pos].StaffMeasures, StaffMeasurePatch{
			PartID:  part.PartID,
			StaffID: staff.StaffID,
			Measure: m.Clone(),
		})
	}
	addAllStavesForMeasure := func(idx int) {
		for pIdx := range s.Parts {
			for sIdx := range s.Parts[pIdx].Staves {
				addStaffMeasure(idx, pIdx, sIdx)
			}
		}
	}

	for _, entry := range p.Touched {
		addStaffMeasure(entry.MeasureIdx, entry.PartIdx, entry.StaffIdx)
	}
	if p.MeasureOrderChanged {
		for _, ins := range p.Inserted {
			if ins.Index >= 0 && ins.Index < len(s.MeasureMap) && s.MeasureMap[ins.Index].MeasureID == ins.Meta.MeasureID {
				addAllStavesForMeasure(ins.Index)
			}
		}
		for _, rem := range p.Removed {
			if rem.Index >= 0 && rem.Index < len(s.MeasureMap) && s.MeasureMap[rem.Index].MeasureID == rem.Meta.MeasureID {
				addAllStavesForMeasure(rem.Index)
				if rem.Index == 0 && len(s.MeasureMap) > 1 {
					addAllStavesForMeasure(1)
				}
			} else if rem.Index == 0 && len(s.MeasureMap) > 0 {
				addAllStavesForMeasure(0)
			}
		}
	}
	return delta
}

func insertStaffMeasuresAt(s *Score, idx int, sms []StaffMeasurePatch) {
	byStaff := make(map[NodeID]Measure, len(sms))
	for _, sm := range sms {
		byStaff[sm.StaffID] = sm.Measure
	}
	for pIdx := range s.Parts {
		for sIdx := range s.Parts[pIdx].Staves {
			st := &s.Parts[pIdx].Staves[sIdx]
			m, ok := byStaff[st.StaffID]
			if !ok {
				continue
			}
			ms := make([]Measure, 0, len(st.Measures)+1)
			ms = append(ms, st.Measures[:idx]...)
			ms = append(ms, m.Clone())
			ms = append(ms, st.Measures[idx:]...)
			st.Measures = ms
		}
	}
}

func removeStaffMeasuresAt(s *Score, idx int) {
	for pIdx := range s.Parts {
		for sIdx := range s.Parts[pIdx].Staves {
			st := &s.Parts[pIdx].Staves[sIdx]
			if idx >= 0 && idx < len(st.Measures) {
				ms := make([]Measure, 0, len(st.Measures)-1)
				ms = append(ms, st.Measures[:idx]...)
				ms = append(ms, st.Measures[idx+1:]...)
				st.Measures = ms
			}
		}
	}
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
			PartID:    p.PartID,
			Name:      p.Name,
			ShortName: p.ShortName,
			Role:      p.Role,
			Transpose: p.Transpose.Clone(),
			Timbre:    p.Timbre.Clone(),
			Staves:    staves,
		}
	}
	return &Score{
		SchemaVersion: s.SchemaVersion,
		NextID:        s.NextID,
		Metadata:      s.Metadata,
		MeasureMap:    mm,
		Parts:         parts,
		Spans:         cloneSpans(s.Spans),
		CustomTimbres: cloneCustomTimbres(s.CustomTimbres),
		DirectorNotes: cloneDirectorNotes(s.DirectorNotes),
	}
}

func cloneMeasureMetas(src []MeasureMeta) []MeasureMeta {
	out := make([]MeasureMeta, len(src))
	for i, m := range src {
		out[i] = m.Clone()
	}
	return out
}

func cloneSpans(src []Span) []Span {
	if len(src) == 0 {
		return []Span{}
	}
	out := make([]Span, len(src))
	for i, sp := range src {
		out[i] = sp.Clone()
	}
	return out
}

func cloneParts(src []Part) []Part {
	out := make([]Part, len(src))
	for i, p := range src {
		out[i] = p.Clone()
	}
	return out
}

func spansEqual(a, b []Span) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !a[i].Equal(b[i]) {
			return false
		}
	}
	return true
}
