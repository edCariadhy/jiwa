// Package session manages stateful editorial history, undo/redo stacks,
// revision tracking, and dirty state over pure score.Score transitions.
package session

import "github.com/jiwa/jiwa/pkg/core/score"

// HistoryMeta reports revision, dirty state, and undo/redo availability.
type HistoryMeta struct {
	Revision      int  `json:"revision"`
	CleanRevision int  `json:"cleanRevision"`
	IsDirty       bool `json:"isDirty"`
	CanUndo       bool `json:"canUndo"`
	CanRedo       bool `json:"canRedo"`
}

// DispatchOutcome summarizes a pure Session transition for CLI and WASM adapters.
type DispatchOutcome struct {
	History          HistoryMeta
	AffectedMeasures []string
	CreatedEventID   string
	Patch            score.Patch
	FullScoreReset   bool
	Changed          bool
}

type historyEntry struct {
	beforeRev int
	afterRev  int
	patch     score.Patch
}

// SessionLifecycle defines read/reset lifecycle queries (<= 4 methods).
type SessionLifecycle interface {
	Snapshot() *score.Score
	HistoryMeta() HistoryMeta
	MarkClean() HistoryMeta
}

// CommandDispatcher defines atomic editorial mutations (<= 4 methods).
type CommandDispatcher interface {
	Dispatch(cmd score.Command) (DispatchOutcome, error)
	Undo() (DispatchOutcome, error)
	Redo() (DispatchOutcome, error)
}

// Session manages mutable editorial history, revisions, and clean tracking
// over pure score.Score transitions.
type Session struct {
	score         *score.Score
	undoStack     []historyEntry
	redoStack     []historyEntry
	revision      int
	cleanRevision int
	revisionSeq   int
}

// New initializes a clean Session with the default 4-bar 4/4 score.
func New() *Session {
	return NewFromScore(score.NewDefault())
}

// NewPreset initializes a clean Session for an EnsemblePreset.
func NewPreset(preset score.EnsemblePreset, cfg ...score.Config) (*Session, error) {
	var c score.Config
	if len(cfg) > 0 {
		c = cfg[0]
	}
	s, err := score.NewPreset(preset, c)
	if err != nil {
		return nil, err
	}
	return NewFromScore(s), nil
}

// NewFromScore initializes a clean Session wrapping an existing validated Score.
func NewFromScore(s *score.Score) *Session {
	if s == nil {
		s = score.NewDefault()
	}
	return &Session{
		score: s.Clone(),
	}
}

// ResetPreset replaces the active score with a fresh EnsemblePreset and resets history.
func (s *Session) ResetPreset(preset score.EnsemblePreset, cfg ...score.Config) (DispatchOutcome, error) {
	var c score.Config
	if len(cfg) > 0 {
		c = cfg[0]
	}
	next, err := score.NewPreset(preset, c)
	if err != nil {
		return DispatchOutcome{History: s.HistoryMeta()}, err
	}
	return s.LoadScore(next)
}

// Snapshot returns the current active Score.
func (s *Session) Snapshot() *score.Score {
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
func (s *Session) Dispatch(cmd score.Command) (DispatchOutcome, error) {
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
		FullScoreReset:   patch.StructureChanged,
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
		FullScoreReset:   entry.patch.StructureChanged,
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
		FullScoreReset:   entry.patch.StructureChanged,
		Changed:          true,
	}, nil
}

// LoadScore replaces the active score and resets undo/redo history cleanly.
func (s *Session) LoadScore(loaded *score.Score) (DispatchOutcome, error) {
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
	loaded, err := score.DecodeJSON(raw)
	if err != nil {
		return DispatchOutcome{History: s.HistoryMeta()}, err
	}
	return s.LoadScore(loaded)
}

// ExportJSON encodes the current Score as canonical 2-space indented .jiwa.json v1.0.
func (s *Session) ExportJSON() ([]byte, error) {
	return score.EncodeJSON(s.score)
}
