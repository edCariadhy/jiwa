package core

import (
	"bytes"
	"encoding/json"
	"strings"
)

// TimedEvent is a single gapless playback item in monotonic score order.
type TimedEvent struct {
	EventID      string   `json:"eventId"`
	MeasureID    string   `json:"measureId"`
	StartBeat    Fraction `json:"startBeat"`
	DurationBeat Fraction `json:"durationBeat"`
	StartSec     float64  `json:"startSec"`
	DurationSec  float64  `json:"durationSec"`
	IsRest       bool     `json:"isRest"`
	MIDIPitch    int      `json:"midiPitch"`
	Velocity     int      `json:"velocity"`
}

// PlaybackPlan is the immutable audio schedule compiled from a Score snapshot.
type PlaybackPlan struct {
	ScoreRevision     int          `json:"scoreRevision"`
	TempoBPM          int          `json:"tempoBpm"`
	TotalDurationBeat Fraction     `json:"totalDurationBeat"`
	TotalDurationSec  float64      `json:"totalDurationSec"`
	Events            []TimedEvent `json:"events"`
}

// DefaultPlaybackCompiler implements PlaybackCompiler with zero float drift.
type DefaultPlaybackCompiler struct{}

// Compile emits all notes and rests with exact rational beats and gapless IEEE-754 seconds.
func (DefaultPlaybackCompiler) Compile(s *Score, revision int) (PlaybackPlan, error) {
	if s == nil || len(s.Parts) == 0 || len(s.Parts[0].Staves) == 0 {
		return PlaybackPlan{}, NewDomainError(ErrInvalidScore, "cannot compile playback for invalid score")
	}

	tempo := s.ActiveTempo(0)
	cursorBeat := Fraction{Num: 0, Den: 1}
	measures := s.Parts[0].Staves[0].Measures
	events := make([]TimedEvent, 0, len(measures))

	for _, m := range measures {
		if len(m.Voices) == 0 {
			continue
		}
		for _, ev := range m.Voices[0].Events {
			startBeat := cursorBeat
			endBeat, err := cursorBeat.Add(ev.Duration)
			if err != nil {
				return PlaybackPlan{}, err
			}
			startSec := tempo.BeatToSeconds(startBeat)
			endSec := tempo.BeatToSeconds(endBeat)
			durationSec := endSec - startSec

			isRest := ev.IsRest()
			midi := -1
			vel := 0
			if !isRest && ev.Pitch != nil {
				midi = ev.Pitch.MIDI()
				vel = 90
			}

			events = append(events, TimedEvent{
				EventID:      string(ev.EventID),
				MeasureID:    string(m.MeasureID),
				StartBeat:    startBeat,
				DurationBeat: ev.Duration,
				StartSec:     startSec,
				DurationSec:  durationSec,
				IsRest:       isRest,
				MIDIPitch:    midi,
				Velocity:     vel,
			})
			cursorBeat = endBeat
		}
	}

	return PlaybackPlan{
		ScoreRevision:     revision,
		TempoBPM:          tempo.BPM,
		TotalDurationBeat: cursorBeat,
		TotalDurationSec:  tempo.BeatToSeconds(cursorBeat),
		Events:            events,
	}, nil
}

// MarshalPlaybackPlan serializes plan deterministically with SetEscapeHTML(false).
func MarshalPlaybackPlan(plan PlaybackPlan) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(plan); err != nil {
		return nil, NewDomainError(ErrInvalidScore, err.Error())
	}
	return []byte(strings.TrimSuffix(buf.String(), "\n")), nil
}
