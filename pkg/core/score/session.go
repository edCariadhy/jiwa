package score

// HistoryMeta reports revision, dirty state, and undo/redo availability.
type HistoryMeta struct {
	Revision      int  `json:"revision"`
	CleanRevision int  `json:"cleanRevision"`
	IsDirty       bool `json:"isDirty"`
	CanUndo       bool `json:"canUndo"`
	CanRedo       bool `json:"canRedo"`
}

// MeasurePatch represents a single updated measure in Delta.
type MeasurePatch struct {
	MeasureID string      `json:"measureId"`
	Meta      MeasureMeta `json:"meta"`
	Measure   Measure     `json:"measure"`
}

// Delta is the O(k) incremental wire payload sent to the client score cache.
type Delta struct {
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

// Patch is an invertible O(k) state transition enabling byte-exact Undo/Redo
// and incremental Delta projection for clients.
type Patch struct {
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
func (p Patch) ApplyForward(s *Score) *Score {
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
func (p Patch) ApplyReverse(s *Score) *Score {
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

// ToDelta builds the wire Delta matching s's post-transition state.
func (p Patch) ToDelta(s *Score) Delta {
	delta := Delta{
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
			appendMeasurePatch(idx)
			if idx == 0 && len(staffMeasures) > 1 {
				appendMeasurePatch(1)
			}
		} else if idx == 0 && len(staffMeasures) > 0 {
			appendMeasurePatch(0)
		}
	}
	return delta
}

// DispatchOutcome summarizes a pure Session transition for CLI and WASM adapters.
type DispatchOutcome struct {
	History          HistoryMeta
	AffectedMeasures []string
	CreatedEventID   string
	Patch            Patch
	FullScoreReset   bool
	Changed          bool
}

type historyEntry struct {
	beforeRev int
	afterRev  int
	patch     Patch
}

// Session manages mutable editorial history, revisions, and clean tracking over pure Score transitions.
type Session struct {
	score         *Score
	undoStack     []historyEntry
	redoStack     []historyEntry
	revision      int
	cleanRevision int
	revisionSeq   int
}

// NewSession initializes a clean Session with the default 4-bar 4/4 score.
func NewSession() *Session {
	return NewSessionFromScore(NewDefault())
}

// NewSessionFromScore initializes a clean Session wrapping an existing validated Score.
func NewSessionFromScore(s *Score) *Session {
	if s == nil {
		s = NewDefault()
	}
	return &Session{
		score: s.Clone(),
	}
}

// Snapshot returns the current active Score.
func (s *Session) Snapshot() *Score {
	return s.score
}

// HistoryMeta returns the current immutable history metadata.
func (s *Session) HistoryMeta() HistoryMeta {
	return HistoryMeta{
		Revision:      s.revision,
		CleanRevision: s.cleanRevision,
		IsDirty:       s.revision != s.cleanRevision,
		CanUndo:       len(s.undoStack) > 0,
		CanRedo:       len(s.redoStack) > 0,
	}
}

// MarkClean records the current revision as saved (IsDirty = false).
func (s *Session) MarkClean() HistoryMeta {
	s.cleanRevision = s.revision
	return s.HistoryMeta()
}

// Dispatch executes cmd atomically, truncating redoStack on new mutating edits.
func (s *Session) Dispatch(cmd Command) (DispatchOutcome, error) {
	next, patch, affected, createdID, changed, err := s.score.Apply(cmd)
	if err != nil {
		return DispatchOutcome{History: s.HistoryMeta()}, err
	}
	if !changed {
		return DispatchOutcome{
			History:          s.HistoryMeta(),
			AffectedMeasures: []string{},
			Changed:          false,
		}, nil
	}

	s.revisionSeq++
	prevRev := s.revision
	s.revision = s.revisionSeq
	s.score = next
	s.redoStack = nil
	s.undoStack = append(s.undoStack, historyEntry{
		beforeRev: prevRev,
		afterRev:  s.revision,
		patch:     patch,
	})

	return DispatchOutcome{
		History:          s.HistoryMeta(),
		AffectedMeasures: affected,
		CreatedEventID:   createdID,
		Patch:            patch,
		Changed:          true,
	}, nil
}

// Undo reverts the latest Patch onto the redoStack.
func (s *Session) Undo() (DispatchOutcome, error) {
	if len(s.undoStack) == 0 {
		return DispatchOutcome{
			History:          s.HistoryMeta(),
			AffectedMeasures: []string{},
			Changed:          false,
		}, nil
	}
	lastIdx := len(s.undoStack) - 1
	entry := s.undoStack[lastIdx]
	s.undoStack = s.undoStack[:lastIdx]
	s.score = entry.patch.ApplyReverse(s.score)
	s.revision = entry.beforeRev
	s.redoStack = append(s.redoStack, entry)

	delta := entry.patch.ToDelta(s.score)
	affected := make([]string, len(delta.UpdatedMeasures))
	for i, um := range delta.UpdatedMeasures {
		affected[i] = um.MeasureID
	}
	return DispatchOutcome{
		History:          s.HistoryMeta(),
		AffectedMeasures: affected,
		Patch:            entry.patch,
		Changed:          true,
	}, nil
}

// Redo reapplies the latest undone Patch onto the undoStack.
func (s *Session) Redo() (DispatchOutcome, error) {
	if len(s.redoStack) == 0 {
		return DispatchOutcome{
			History:          s.HistoryMeta(),
			AffectedMeasures: []string{},
			Changed:          false,
		}, nil
	}
	lastIdx := len(s.redoStack) - 1
	entry := s.redoStack[lastIdx]
	s.redoStack = s.redoStack[:lastIdx]
	s.score = entry.patch.ApplyForward(s.score)
	s.revision = entry.afterRev
	s.undoStack = append(s.undoStack, entry)

	delta := entry.patch.ToDelta(s.score)
	affected := make([]string, len(delta.UpdatedMeasures))
	for i, um := range delta.UpdatedMeasures {
		affected[i] = um.MeasureID
	}
	return DispatchOutcome{
		History:          s.HistoryMeta(),
		AffectedMeasures: affected,
		Patch:            entry.patch,
		Changed:          true,
	}, nil
}

// LoadScore replaces the active score and resets undo/redo history cleanly.
func (s *Session) LoadScore(loaded *Score) (DispatchOutcome, error) {
	if err := loaded.Validate(); err != nil {
		return DispatchOutcome{History: s.HistoryMeta()}, err
	}
	s.score = loaded.Clone()
	s.undoStack = nil
	s.redoStack = nil
	s.revision = 0
	s.cleanRevision = 0
	s.revisionSeq = 0
	affected := make([]string, len(s.score.MeasureMap))
	for i, m := range s.score.MeasureMap {
		affected[i] = string(m.MeasureID)
	}
	return DispatchOutcome{
		History:          s.HistoryMeta(),
		AffectedMeasures: affected,
		FullScoreReset:   true,
		Changed:          true,
	}, nil
}

// LoadJSON decodes and validates raw .jiwa.json; on any error the active Session is untouched.
func (s *Session) LoadJSON(raw []byte) (DispatchOutcome, error) {
	loaded, err := DecodeJSON(raw)
	if err != nil {
		return DispatchOutcome{History: s.HistoryMeta()}, err
	}
	return s.LoadScore(loaded)
}

// ExportJSON encodes the current Score as canonical 2-space indented .jiwa.json v1.0.
func (s *Session) ExportJSON() ([]byte, error) {
	return EncodeJSON(s.score)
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
