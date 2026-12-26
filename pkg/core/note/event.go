package note

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

// EventKind distinguishes pitched notes, chords, and rests.
type EventKind string

const (
	KindNote  EventKind = "note"
	KindChord EventKind = "chord"
	KindRest  EventKind = "rest"
)

// SyllabicKind identifies lyric syllable hyphenation position.
type SyllabicKind string

const (
	SyllabicSingle SyllabicKind = "single"
	SyllabicBegin  SyllabicKind = "begin"
	SyllabicMiddle SyllabicKind = "middle"
	SyllabicEnd    SyllabicKind = "end"
)

// Lyric represents a single verse syllable attached to a pitched note Event.
type Lyric struct {
	Verse    int          `json:"verse"`
	Text     string       `json:"text"`
	Syllabic SyllabicKind `json:"syllabic"`
}

// Validate enforces verse in [1..4], non-empty text, and valid syllabic position.
func (l Lyric) Validate() error {
	if l.Verse < 1 || l.Verse > 4 {
		return fmt.Errorf("%w: lyric verse %d out of range [1..4]", ErrInvalidEvent, l.Verse)
	}
	if l.Text == "" {
		return fmt.Errorf("%w: lyric text cannot be empty", ErrInvalidEvent)
	}
	switch l.Syllabic {
	case SyllabicSingle, SyllabicBegin, SyllabicMiddle, SyllabicEnd:
		return nil
	default:
		return fmt.Errorf("%w: invalid lyric syllabic kind %q", ErrInvalidEvent, l.Syllabic)
	}
}

// Event represents a single note, chord, or rest in a Voice.
type Event struct {
	EventID       string             `json:"eventId"`
	Kind          EventKind          `json:"kind"`
	Duration      measure.Fraction   `json:"duration"`
	Pitch         *Pitch             `json:"pitch,omitempty"`
	Pitches       []Pitch            `json:"pitches,omitempty"`
	Lyrics        []Lyric            `json:"lyrics,omitempty"`
	Articulations []ArticulationKind `json:"articulations,omitempty"`
	Fermata       *FermataKind       `json:"fermata,omitempty"`
	Ornaments     []OrnamentKind     `json:"ornaments,omitempty"`
	Grace         *GraceMeta         `json:"grace,omitempty"`
	Tuplet        *TupletMeta        `json:"tuplet,omitempty"`
}

// NewNote constructs a pitched note Event, guaranteeing KindNote with a non-nil Pitch.
func NewNote(id string, duration measure.Fraction, pitch Pitch) Event {
	p := pitch
	return Event{
		EventID:  id,
		Kind:     KindNote,
		Duration: duration,
		Pitch:    &p,
	}
}

// NewChord constructs a pitched chord Event with >= 2 strictly ascending unique-MIDI pitches.
func NewChord(id string, duration measure.Fraction, pitches []Pitch) (Event, error) {
	if len(pitches) < 2 {
		return Event{}, fmt.Errorf("%w: chord event %s requires at least 2 pitches", ErrInvalidEvent, id)
	}
	norm, err := NormalizeChordPitches(pitches)
	if err != nil {
		return Event{}, err
	}
	ev := Event{
		EventID:  id,
		Kind:     KindChord,
		Duration: duration,
		Pitches:  norm,
	}
	if err := ev.Validate(); err != nil {
		return Event{}, err
	}
	return ev, nil
}

// NewRest constructs a rest Event, guaranteeing KindRest with a nil Pitch.
func NewRest(id string, duration measure.Fraction) Event {
	return Event{
		EventID:  id,
		Kind:     KindRest,
		Duration: duration,
	}
}

// IsNote reports whether e is a single pitched note.
func (e Event) IsNote() bool {
	return e.Kind == KindNote
}

// IsChord reports whether e is a multi-pitch chord.
func (e Event) IsChord() bool {
	return e.Kind == KindChord
}

// IsPitched reports whether e is either a single note or a chord.
func (e Event) IsPitched() bool {
	return e.Kind == KindNote || e.Kind == KindChord
}

// IsRest reports whether e is a rest.
func (e Event) IsRest() bool {
	return e.Kind == KindRest
}

// AllPitches returns a defensive copy of all sounding pitches in ascending MIDI order.
func (e Event) AllPitches() []Pitch {
	if e.Kind == KindNote && e.Pitch != nil {
		return []Pitch{*e.Pitch}
	}
	if e.Kind == KindChord && len(e.Pitches) > 0 {
		return append([]Pitch(nil), e.Pitches...)
	}
	return nil
}

// ContainsMIDI reports whether any sounding pitch in e matches midi.
func (e Event) ContainsMIDI(midi int) bool {
	if e.Kind == KindNote && e.Pitch != nil {
		return e.Pitch.MIDI() == midi
	}
	if e.Kind == KindChord {
		for _, p := range e.Pitches {
			if p.MIDI() == midi {
				return true
			}
		}
	}
	return false
}

// TopPitch returns the highest sounding pitch of e.
func (e Event) TopPitch() (Pitch, bool) {
	if e.Kind == KindNote && e.Pitch != nil {
		return *e.Pitch, true
	}
	if e.Kind == KindChord && len(e.Pitches) > 0 {
		return e.Pitches[len(e.Pitches)-1], true
	}
	return Pitch{}, false
}

// BottomPitch returns the lowest sounding pitch of e.
func (e Event) BottomPitch() (Pitch, bool) {
	if e.Kind == KindNote && e.Pitch != nil {
		return *e.Pitch, true
	}
	if e.Kind == KindChord && len(e.Pitches) > 0 {
		return e.Pitches[0], true
	}
	return Pitch{}, false
}

// EqualPitches reports whether e and other carry identical event kinds and pitches.
func (e Event) EqualPitches(other Event) bool {
	if e.Kind != other.Kind {
		return false
	}
	switch e.Kind {
	case KindRest:
		return true
	case KindNote:
		if e.Pitch == nil || other.Pitch == nil {
			return e.Pitch == other.Pitch
		}
		return *e.Pitch == *other.Pitch
	case KindChord:
		if len(e.Pitches) != len(other.Pitches) {
			return false
		}
		for i := range e.Pitches {
			if e.Pitches[i] != other.Pitches[i] {
				return false
			}
		}
		return true
	default:
		return false
	}
}

// Validate checks event ID presence, positive reduced duration, kind, pitch, and lyrics invariants.
func (e Event) Validate() error {
	if e.EventID == "" {
		return fmt.Errorf("%w: event id cannot be empty", ErrInvalidEvent)
	}
	if err := e.Duration.Validate(); err != nil {
		return err
	}
	if err := e.validateGraceAndTuplet(); err != nil {
		return err
	}
	switch e.Kind {
	case KindNote:
		if e.Pitch == nil {
			return fmt.Errorf("%w: note event %s missing pitch", ErrInvalidEvent, e.EventID)
		}
		if len(e.Pitches) > 0 {
			return fmt.Errorf("%w: note event %s cannot carry pitches slice", ErrInvalidEvent, e.EventID)
		}
		if err := e.Pitch.Validate(); err != nil {
			return err
		}
		if err := validateLyricsSlice(e.Lyrics); err != nil {
			return err
		}
		return e.validateExpressions()
	case KindChord:
		if err := e.validateChord(); err != nil {
			return err
		}
		if err := validateLyricsSlice(e.Lyrics); err != nil {
			return err
		}
		return e.validateExpressions()
	case KindRest:
		if e.Pitch != nil || len(e.Pitches) > 0 {
			return fmt.Errorf("%w: rest event %s cannot carry pitch", ErrInvalidEvent, e.EventID)
		}
		if len(e.Lyrics) > 0 {
			return fmt.Errorf("%w: rest event %s cannot carry lyrics", ErrInvalidEvent, e.EventID)
		}
		return e.validateExpressions()
	default:
		return fmt.Errorf("%w: unknown event kind %q", ErrInvalidEvent, e.Kind)
	}
}

func (e Event) validateChord() error {
	if e.Pitch != nil {
		return fmt.Errorf("%w: chord event %s cannot carry singular pitch", ErrInvalidEvent, e.EventID)
	}
	if len(e.Pitches) < 2 {
		return fmt.Errorf("%w: chord event %s requires at least 2 pitches", ErrInvalidEvent, e.EventID)
	}
	for i, p := range e.Pitches {
		if err := p.Validate(); err != nil {
			return err
		}
		if i > 0 && e.Pitches[i-1].MIDI() >= p.MIDI() {
			return fmt.Errorf("%w: chord event %s pitches must be strictly ascending MIDI", ErrInvalidEvent, e.EventID)
		}
	}
	return nil
}

// WithPitch returns a copy of e with pitch p (for notes only).
func (e Event) WithPitch(p Pitch) (Event, error) {
	if !e.IsNote() {
		return Event{}, fmt.Errorf("%w: cannot set pitch on a non-note event", ErrInvalidTarget)
	}
	if err := p.Validate(); err != nil {
		return Event{}, err
	}
	cp := e.Clone()
	cp.Pitch = &p
	return cp, nil
}

// WithPitches replaces a pitched event's pitches with normalized ascending MIDI pitches,
// switching between KindNote (len == 1) and KindChord (len >= 2) while preserving ID, duration, and lyrics.
func (e Event) WithPitches(pitches []Pitch) (Event, error) {
	if !e.IsPitched() {
		return Event{}, fmt.Errorf("%w: cannot set pitches on a rest event", ErrInvalidTarget)
	}
	norm, err := NormalizeChordPitches(pitches)
	if err != nil {
		return Event{}, err
	}
	cp := e.Clone()
	if len(norm) == 1 {
		p := norm[0]
		cp.Kind = KindNote
		cp.Pitch = &p
		cp.Pitches = nil
		return cp, nil
	}
	cp.Kind = KindChord
	cp.Pitch = nil
	cp.Pitches = norm
	return cp, nil
}

// AddPitch adds p to a pitched event, returning changed=false on exact duplicate
// and ErrInvalidTarget on enharmonic MIDI collision.
func (e Event) AddPitch(p Pitch) (Event, bool, error) {
	if !e.IsPitched() {
		return Event{}, false, fmt.Errorf("%w: cannot add pitch to a rest event", ErrInvalidTarget)
	}
	if err := p.Validate(); err != nil {
		return Event{}, false, err
	}
	existing := e.AllPitches()
	midi := p.MIDI()
	for _, ex := range existing {
		if ex == p {
			return e, false, nil
		}
		if ex.MIDI() == midi {
			return Event{}, false, fmt.Errorf("%w: enharmonic MIDI collision at %d", ErrInvalidTarget, midi)
		}
	}
	next, err := e.WithPitches(append(existing, p))
	if err != nil {
		return Event{}, false, err
	}
	return next, true, nil
}

// RemovePitch removes exact pitch p from a KindChord event, downgrading a 2-note chord to KindNote.
func (e Event) RemovePitch(p Pitch) (Event, error) {
	if !e.IsChord() {
		return Event{}, fmt.Errorf("%w: cannot remove pitch from non-chord event", ErrInvalidTarget)
	}
	idx := -1
	for i, ex := range e.Pitches {
		if ex == p {
			idx = i
			break
		}
	}
	if idx < 0 {
		return Event{}, fmt.Errorf("%w: pitch not present in chord", ErrInvalidTarget)
	}
	rem := make([]Pitch, 0, len(e.Pitches)-1)
	rem = append(rem, e.Pitches[:idx]...)
	rem = append(rem, e.Pitches[idx+1:]...)
	return e.WithPitches(rem)
}

// WithDuration returns a copy of e with positive reduced duration d.
func (e Event) WithDuration(d measure.Fraction) (Event, error) {
	if e.IsGrace() {
		return Event{}, fmt.Errorf("%w: cannot set duration on a grace event", ErrInvalidTarget)
	}
	if err := d.Validate(); err != nil {
		return Event{}, err
	}
	if !d.IsPositive() {
		return Event{}, fmt.Errorf("%w: event duration must be positive", measure.ErrInvalidDuration)
	}
	cp := e.Clone()
	cp.Duration = d
	return cp, nil
}

// WithLyrics returns a copy of e with validated lyrics (for pitched events only).
func (e Event) WithLyrics(lyrics []Lyric) (Event, error) {
	if !e.IsPitched() {
		return Event{}, fmt.Errorf("%w: cannot attach lyrics to a rest event", ErrInvalidTarget)
	}
	if e.IsGrace() {
		return Event{}, fmt.Errorf("%w: cannot attach lyrics to a grace event", ErrInvalidTarget)
	}
	if err := validateLyricsSlice(lyrics); err != nil {
		return Event{}, err
	}
	cp := e.Clone()
	if len(lyrics) == 0 {
		cp.Lyrics = nil
	} else {
		cp.Lyrics = append([]Lyric(nil), lyrics...)
	}
	return cp, nil
}

// Clone returns a deep copy of Event.
func (e Event) Clone() Event {
	cp := e
	if e.Pitch != nil {
		p := *e.Pitch
		cp.Pitch = &p
	}
	if len(e.Pitches) > 0 {
		cp.Pitches = append([]Pitch(nil), e.Pitches...)
	} else {
		cp.Pitches = nil
	}
	if len(e.Lyrics) > 0 {
		cp.Lyrics = append([]Lyric(nil), e.Lyrics...)
	} else {
		cp.Lyrics = nil
	}
	if len(e.Articulations) > 0 {
		cp.Articulations = append([]ArticulationKind(nil), e.Articulations...)
	} else {
		cp.Articulations = nil
	}
	if e.Fermata != nil {
		f := *e.Fermata
		cp.Fermata = &f
	}
	if len(e.Ornaments) > 0 {
		cp.Ornaments = append([]OrnamentKind(nil), e.Ornaments...)
	} else {
		cp.Ornaments = nil
	}
	cp.Grace = e.Grace.Clone()
	cp.Tuplet = e.Tuplet.Clone()
	return cp
}

func validateLyricsSlice(lyrics []Lyric) error {
	if len(lyrics) == 0 {
		return nil
	}
	seenVerses := make(map[int]struct{}, len(lyrics))
	for _, l := range lyrics {
		if err := l.Validate(); err != nil {
			return err
		}
		if _, dup := seenVerses[l.Verse]; dup {
			return fmt.Errorf("%w: duplicate lyric verse %d on event", ErrInvalidEvent, l.Verse)
		}
		seenVerses[l.Verse] = struct{}{}
	}
	return nil
}
