package core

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
	Patch            ScorePatch
	FullScoreReset   bool
	Changed          bool
}

// HistoryEntry stores an invertible state transition between revisions.
type HistoryEntry struct {
	BeforeRev int
	AfterRev  int
	Patch     ScorePatch
}

// CommandDispatcher defines the 3-method command/undo/redo port on Session.
type CommandDispatcher interface {
	Dispatch(cmd Command) (DispatchOutcome, error)
	Undo() (DispatchOutcome, error)
	Redo() (DispatchOutcome, error)
}

// SessionLifecycle defines the 3-method inspection and clean-tracking port on Session.
type SessionLifecycle interface {
	Snapshot() *Score
	HistoryMeta() HistoryMeta
	MarkClean() HistoryMeta
}

// ScoreCodec serializes and validates canonical .jiwa.json v1.0 documents.
type ScoreCodec interface {
	EncodeScore(s *Score) ([]byte, error)
	DecodeScore(raw []byte) (*Score, error)
}

// PlaybackCompiler compiles a pure Score into a gapless timed PlaybackPlan.
type PlaybackCompiler interface {
	Compile(s *Score, revision int) (PlaybackPlan, error)
}

// Session manages mutable editorial history, revisions, and clean tracking over pure Score transitions.
type Session struct {
	score         *Score
	undoStack     []HistoryEntry
	redoStack     []HistoryEntry
	revision      int
	cleanRevision int
	revisionSeq   int
	codec         ScoreCodec
	compiler      PlaybackCompiler
}

// NewSession initializes a clean Session with the default 4-bar 4/4 score.
func NewSession() *Session {
	return NewSessionFromScore(ScoreFactory{}.NewDefaultScore())
}

// NewSessionFromScore initializes a clean Session wrapping an existing validated Score.
func NewSessionFromScore(s *Score) *Session {
	if s == nil {
		s = ScoreFactory{}.NewDefaultScore()
	}
	return &Session{
		score:    s.Clone(),
		codec:    CanonicalJSONCodec{},
		compiler: DefaultPlaybackCompiler{},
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
	s.undoStack = append(s.undoStack, HistoryEntry{
		BeforeRev: prevRev,
		AfterRev:  s.revision,
		Patch:     patch,
	})

	return DispatchOutcome{
		History:          s.HistoryMeta(),
		AffectedMeasures: affected,
		CreatedEventID:   createdID,
		Patch:            patch,
		Changed:          true,
	}, nil
}

// Undo reverts the latest ScorePatch onto the redoStack.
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
	s.score = entry.Patch.ApplyReverse(s.score)
	s.revision = entry.BeforeRev
	s.redoStack = append(s.redoStack, entry)

	delta := entry.Patch.ToScoreDelta(s.score)
	affected := make([]string, len(delta.UpdatedMeasures))
	for i, um := range delta.UpdatedMeasures {
		affected[i] = um.MeasureID
	}
	return DispatchOutcome{
		History:          s.HistoryMeta(),
		AffectedMeasures: affected,
		Patch:            entry.Patch,
		Changed:          true,
	}, nil
}

// Redo reapplies the latest undone ScorePatch onto the undoStack.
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
	s.score = entry.Patch.ApplyForward(s.score)
	s.revision = entry.AfterRev
	s.undoStack = append(s.undoStack, entry)

	delta := entry.Patch.ToScoreDelta(s.score)
	affected := make([]string, len(delta.UpdatedMeasures))
	for i, um := range delta.UpdatedMeasures {
		affected[i] = um.MeasureID
	}
	return DispatchOutcome{
		History:          s.HistoryMeta(),
		AffectedMeasures: affected,
		Patch:            entry.Patch,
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
	loaded, err := s.codec.DecodeScore(raw)
	if err != nil {
		return DispatchOutcome{History: s.HistoryMeta()}, err
	}
	return s.LoadScore(loaded)
}

// ExportJSON encodes the current Score as canonical 2-space indented .jiwa.json v1.0.
func (s *Session) ExportJSON() ([]byte, error) {
	return s.codec.EncodeScore(s.score)
}

// CompilePlayback compiles the active Score at the current revision into a gapless PlaybackPlan.
func (s *Session) CompilePlayback() (PlaybackPlan, error) {
	return s.compiler.Compile(s.score, s.revision)
}
