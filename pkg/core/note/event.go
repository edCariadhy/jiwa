package note

import (
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

// EventKind distinguishes pitched notes from rests.
type EventKind string

const (
	KindNote EventKind = "note"
	KindRest EventKind = "rest"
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

// Event represents a single note or rest in a Voice.
type Event struct {
	EventID  string           `json:"eventId"`
	Kind     EventKind        `json:"kind"`
	Duration measure.Fraction `json:"duration"`
	Pitch    *Pitch           `json:"pitch,omitempty"`
	Lyrics   []Lyric          `json:"lyrics,omitempty"`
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

// NewRest constructs a rest Event, guaranteeing KindRest with a nil Pitch.
func NewRest(id string, duration measure.Fraction) Event {
	return Event{
		EventID:  id,
		Kind:     KindRest,
		Duration: duration,
	}
}

// IsNote reports whether e is a pitched note.
func (e Event) IsNote() bool {
	return e.Kind == KindNote
}

// IsRest reports whether e is a rest.
func (e Event) IsRest() bool {
	return e.Kind == KindRest
}

// Validate checks event ID presence, positive reduced duration, kind, pitch, and lyrics invariants.
func (e Event) Validate() error {
	if e.EventID == "" {
		return fmt.Errorf("%w: event id cannot be empty", ErrInvalidEvent)
	}
	if err := e.Duration.Validate(); err != nil {
		return err
	}
	if !e.Duration.IsPositive() {
		return fmt.Errorf("%w: event %s duration must be positive", measure.ErrInvalidDuration, e.EventID)
	}
	switch e.Kind {
	case KindNote:
		if e.Pitch == nil {
			return fmt.Errorf("%w: note event %s missing pitch", ErrInvalidEvent, e.EventID)
		}
		if err := e.Pitch.Validate(); err != nil {
			return err
		}
		if err := validateLyricsSlice(e.Lyrics); err != nil {
			return err
		}
	case KindRest:
		if e.Pitch != nil {
			return fmt.Errorf("%w: rest event %s cannot carry pitch", ErrInvalidEvent, e.EventID)
		}
		if len(e.Lyrics) > 0 {
			return fmt.Errorf("%w: rest event %s cannot carry lyrics", ErrInvalidEvent, e.EventID)
		}
	default:
		return fmt.Errorf("%w: unknown event kind %q", ErrInvalidEvent, e.Kind)
	}
	return nil
}

// WithPitch returns a copy of e with pitch p (for notes only).
func (e Event) WithPitch(p Pitch) (Event, error) {
	if !e.IsNote() {
		return Event{}, fmt.Errorf("%w: cannot set pitch on a rest event", ErrInvalidTarget)
	}
	if err := p.Validate(); err != nil {
		return Event{}, err
	}
	cp := e.Clone()
	cp.Pitch = &p
	return cp, nil
}

// WithDuration returns a copy of e with positive reduced duration d.
func (e Event) WithDuration(d measure.Fraction) (Event, error) {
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

// WithLyrics returns a copy of e with validated lyrics (for notes only).
func (e Event) WithLyrics(lyrics []Lyric) (Event, error) {
	if !e.IsNote() {
		return Event{}, fmt.Errorf("%w: cannot attach lyrics to a rest event", ErrInvalidTarget)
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
	if len(e.Lyrics) > 0 {
		cp.Lyrics = append([]Lyric(nil), e.Lyrics...)
	} else {
		cp.Lyrics = nil
	}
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
