// Package playback compiles a read-only score.Score snapshot into a gapless,
// float-drift-free timed event schedule for Web Audio or headless playback.
package playback

import (
	"bytes"
	"encoding/json"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// TimedEvent is a single gapless playback item in monotonic score order.
type TimedEvent struct {
	EventID      string           `json:"eventId"`
	MeasureID    string           `json:"measureId"`
	StartBeat    measure.Fraction `json:"startBeat"`
	DurationBeat measure.Fraction `json:"durationBeat"`
	StartSec     float64          `json:"startSec"`
	DurationSec  float64          `json:"durationSec"`
	IsRest       bool             `json:"isRest"`
	MIDIPitch    int              `json:"midiPitch"`
	Velocity     int              `json:"velocity"`
}

// Plan is the immutable audio schedule compiled from a Score snapshot.
type Plan struct {
	ScoreRevision     int              `json:"scoreRevision"`
	TempoBPM          int              `json:"tempoBpm"`
	TotalDurationBeat measure.Fraction `json:"totalDurationBeat"`
	TotalDurationSec  float64          `json:"totalDurationSec"`
	Events            []TimedEvent     `json:"events"`
}

// Compile emits all notes and rests with exact rational beats and gapless IEEE-754 seconds.
func Compile(s *score.Score, revision int) (Plan, error) {
	if s == nil || len(s.Parts) == 0 || len(s.Parts[0].Staves) == 0 {
		return Plan{}, score.NewDomainError(score.ErrInvalidScore, "cannot compile playback for invalid score")
	}

	tempo := s.ActiveTempo(0)
	cursorBeat := measure.Fraction{Num: 0, Den: 1}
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
				return Plan{}, score.ToDomainError(err)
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
				EventID:      ev.EventID,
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

	return Plan{
		ScoreRevision:     revision,
		TempoBPM:          tempo.BPM,
		TotalDurationBeat: cursorBeat,
		TotalDurationSec:  tempo.BeatToSeconds(cursorBeat),
		Events:            events,
	}, nil
}

// MarshalPlan serializes plan deterministically with SetEscapeHTML(false).
func MarshalPlan(plan Plan) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(plan); err != nil {
		return nil, score.NewDomainError(score.ErrInvalidScore, err.Error())
	}
	return []byte(strings.TrimSuffix(buf.String(), "\n")), nil
}
