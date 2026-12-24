// Package playback compiles a read-only score.Score snapshot into a gapless,
// float-drift-free timed event schedule for Web Audio or headless playback.
package playback

import (
	"bytes"
	"encoding/json"
	"math/big"
	"sort"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// InstrumentKind identifies the playback synthesizer/sample bank for a part.
type InstrumentKind string

const (
	InstrumentVocal InstrumentKind = "vocal"
	InstrumentPiano InstrumentKind = "piano"
)

// CompileOptions configures optional deterministic playback humanization.
type CompileOptions struct {
	Humanize bool `json:"humanize"`
}

// Compiler defines the 1-method playback compilation port (<= 4 methods).
type Compiler interface {
	Compile(s *score.Score, revision int, opts CompileOptions) (Plan, error)
}

// DefaultPlaybackCompiler implements Compiler for multi-part expressive SATB + Piano playback.
type DefaultPlaybackCompiler struct{}

// Compile projects s into an immutable, deterministic Plan.
func (DefaultPlaybackCompiler) Compile(s *score.Score, revision int, opts CompileOptions) (Plan, error) {
	return compilePlan(s, revision, opts)
}

// BeatToSeconds converts an exact whole-note beat offset to seconds via GCD-reduced math/big.Rat.
func BeatToSeconds(tempo score.Tempo, beat measure.Fraction) float64 {
	if beat.IsZero() || tempo.BPM <= 0 || tempo.BeatUnit.Num <= 0 {
		return 0
	}
	var beatRat, unitFactor, sec big.Rat
	beatRat.SetFrac64(beat.Num, beat.Den)
	unitFactor.SetFrac64(60*tempo.BeatUnit.Den, int64(tempo.BPM)*tempo.BeatUnit.Num)
	sec.Mul(&beatRat, &unitFactor)
	f, _ := sec.Float64()
	return f
}

// TimedEvent is a single coalesced pitched audio note event in canonical playback order.
type TimedEvent struct {
	EventID        string           `json:"eventId"`
	TiedEventIDs   []string         `json:"tiedEventIds,omitempty"`
	PartID         string           `json:"partId"`
	StaffID        string           `json:"staffId"`
	VoiceSlot      int              `json:"voiceSlot"`
	MeasureID      string           `json:"measureId"`
	Instrument     InstrumentKind   `json:"instrument"`
	StartBeat      measure.Fraction `json:"startBeat"`
	DurationBeat   measure.Fraction `json:"durationBeat"`
	StartSec       float64          `json:"startSec"`
	DurationSec    float64          `json:"durationSec"`
	TimingOffsetUs int              `json:"timingOffsetUs"`
	MIDIPitch      int              `json:"midiPitch"`
	Velocity       int              `json:"velocity"`
	EndVelocity    int              `json:"endVelocity"`
	partIdx        int
	staffIdx       int
}

// IsTiedChain reports whether this event merges 2 or more tied AST notes.
func (te TimedEvent) IsTiedChain() bool { return len(te.TiedEventIDs) > 1 }

// PlayheadSpan provides 1:1 visual tracking for every AST event (notes, rests, tied continuations).
type PlayheadSpan struct {
	EventID      string           `json:"eventId"`
	TiedFromID   string           `json:"tiedFromId,omitempty"`
	PartID       string           `json:"partId"`
	StaffID      string           `json:"staffId"`
	MeasureID    string           `json:"measureId"`
	StartBeat    measure.Fraction `json:"startBeat"`
	DurationBeat measure.Fraction `json:"durationBeat"`
	StartSec     float64          `json:"startSec"`
	DurationSec  float64          `json:"durationSec"`
}

// IsContinuation reports whether this span tracks a tied continuation note.
func (ps PlayheadSpan) IsContinuation() bool { return ps.TiedFromID != "" }

// MeasureSpan provides gapless measure & beat-boundary geometry for hot-swap scheduling.
type MeasureSpan struct {
	MeasureID       string           `json:"measureId"`
	MeasureIndex    int              `json:"measureIndex"`
	MeasureNumber   int              `json:"measureNumber"`
	StartBeat       measure.Fraction `json:"startBeat"`
	DurationBeat    measure.Fraction `json:"durationBeat"`
	StartSec        float64          `json:"startSec"`
	DurationSec     float64          `json:"durationSec"`
	BeatDurationSec float64          `json:"beatDurationSec"`
}

// ContainsBeat reports whether beat lies in [StartBeat, StartBeat+DurationBeat).
func (ms MeasureSpan) ContainsBeat(beat measure.Fraction) bool {
	end, err := ms.StartBeat.Add(ms.DurationBeat)
	if err != nil {
		return false
	}
	return beat.Cmp(ms.StartBeat) >= 0 && beat.Cmp(end) < 0
}

// Plan is the immutable audio schedule compiled from a Score snapshot.
type Plan struct {
	ScoreRevision     int              `json:"scoreRevision"`
	TempoBPM          int              `json:"tempoBpm"`
	TotalDurationBeat measure.Fraction `json:"totalDurationBeat"`
	TotalDurationSec  float64          `json:"totalDurationSec"`
	Events            []TimedEvent     `json:"events"`
	PlayheadSpans     []PlayheadSpan   `json:"playheadSpans"`
	MeasureSpans      []MeasureSpan    `json:"measureSpans"`
}

// Validate checks basic plan consistency.
func (p Plan) Validate() error {
	if p.TempoBPM < 40 || p.TempoBPM > 240 {
		return score.NewDomainError(score.ErrInvalidTempo, "invalid plan tempo")
	}
	return p.TotalDurationBeat.Validate()
}

// Compile compiles s into a gapless expressive Plan (defaults to Humanize=false when opts omitted).
func Compile(s *score.Score, revision int, opts ...CompileOptions) (Plan, error) {
	var o CompileOptions
	if len(opts) > 0 {
		o = opts[0]
	}
	return compilePlan(s, revision, o)
}

func compilePlan(s *score.Score, revision int, opts CompileOptions) (Plan, error) {
	if err := s.Validate(); err != nil {
		return Plan{}, err
	}

	barCount := len(s.MeasureMap)
	barStartBeats := make([]measure.Fraction, barCount)
	barStartSecs := make([]float64, barCount+1)
	measureSpans := make([]MeasureSpan, barCount)
	hasPickup := s.MeasureMap[0].IsPickup()

	curBeat := measure.Fraction{Num: 0, Den: 1}
	curSec := 0.0
	for i := 0; i < barCount; i++ {
		barStartBeats[i] = curBeat
		barStartSecs[i] = curSec
		dur := s.EffectiveCapacity(i)
		tempo := s.ActiveTempo(i)
		ts := s.ActiveTimeSignature(i)
		durSec := BeatToSeconds(tempo, dur)
		nextBeat, err := curBeat.Add(dur)
		if err != nil {
			return Plan{}, score.ToDomainError(err)
		}
		mNum := i + 1
		if hasPickup {
			mNum = i
		}
		measureSpans[i] = MeasureSpan{
			MeasureID:       string(s.MeasureMap[i].MeasureID),
			MeasureIndex:    i,
			MeasureNumber:   mNum,
			StartBeat:       curBeat,
			DurationBeat:    dur,
			StartSec:        curSec,
			DurationSec:     durSec,
			BeatDurationSec: BeatToSeconds(tempo, ts.BeatUnit()),
		}
		curBeat = nextBeat
		curSec += durSec
	}
	barStartSecs[barCount] = curSec

	beatToSec := func(b measure.Fraction) float64 {
		for i := barCount - 1; i >= 0; i-- {
			if b.Cmp(barStartBeats[i]) >= 0 {
				delta, _ := b.Sub(barStartBeats[i])
				return barStartSecs[i] + BeatToSeconds(s.ActiveTempo(i), delta)
			}
		}
		return 0
	}

	// Build tie forward/backward maps and event beat lookup.
	tieNext := make(map[string]string)
	tiePrev := make(map[string]string)
	for _, sp := range s.Spans {
		if sp.Kind == score.SpanTie {
			tieNext[string(sp.StartEventID)] = string(sp.EndEventID)
			tiePrev[string(sp.EndEventID)] = string(sp.StartEventID)
		}
	}
	tieHead := make(map[string]string)
	for endID := range tiePrev {
		cur := endID
		for p, ok := tiePrev[cur]; ok; p, ok = tiePrev[cur] {
			cur = p
		}
		tieHead[endID] = cur
	}

	evTiming := make(map[string]eventTiming)
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for mIdx, m := range st.Measures {
				for _, v := range m.Voices {
					pos := barStartBeats[mIdx]
					for _, ev := range v.Events {
						end, _ := pos.Add(ev.Duration)
						evTiming[ev.EventID] = eventTiming{onsetBeat: pos, endBeat: end, staffID: st.StaffID, event: ev}
						pos = end
					}
				}
			}
		}
	}

	dynsByStaff, hairpinsByStaff := buildExpressionTables(s, evTiming)

	var playheadSpans []PlayheadSpan
	var timedEvents []TimedEvent

	for pIdx, p := range s.Parts {
		inst := InstrumentVocal
		if p.Role == score.RolePiano {
			inst = InstrumentPiano
		}
		for sIdx, st := range p.Staves {
			staffDyns := dynsByStaff[string(st.StaffID)]
			staffHps := hairpinsByStaff[string(st.StaffID)]
			for mIdx, m := range st.Measures {
				for vIdx, v := range m.Voices {
					pos := barStartBeats[mIdx]
					for _, ev := range v.Events {
						endBeat, _ := pos.Add(ev.Duration)
						startSec := beatToSec(pos)
						endSec := beatToSec(endBeat)
						playheadSpans = append(playheadSpans, PlayheadSpan{
							EventID:      ev.EventID,
							TiedFromID:   tieHead[ev.EventID],
							PartID:       string(p.PartID),
							StaffID:      string(st.StaffID),
							MeasureID:    string(m.MeasureID),
							StartBeat:    pos,
							DurationBeat: ev.Duration,
							StartSec:     startSec,
							DurationSec:  endSec - startSec,
						})

						if ev.IsNote() && ev.Pitch != nil && tieHead[ev.EventID] == "" {
							chainIDs := []string{ev.EventID}
							totalDur := ev.Duration
							curID := ev.EventID
							for nxt, ok := tieNext[curID]; ok; nxt, ok = tieNext[curID] {
								chainIDs = append(chainIDs, nxt)
								if nt, exists := evTiming[nxt]; exists {
									totalDur, _ = totalDur.Add(nt.event.Duration)
								}
								curID = nxt
							}
							totalEnd, _ := pos.Add(totalDur)
							totalEndSec := beatToSec(totalEnd)
							startVel := resolveVelocityAt(pos, staffDyns, staffHps, false)
							endVel := resolveVelocityAt(totalEnd, staffDyns, staffHps, true)
							if !isInsideHairpin(pos, staffHps) && !isInsideHairpin(totalEnd, staffHps) {
								endVel = startVel
							}
							offsetUs := 0
							if opts.Humanize {
								var velDelta int
								offsetUs, velDelta = deterministicHumanize(string(p.PartID), v.VoiceID, ev.EventID, pos)
								startVel = clampVelocity(startVel + velDelta)
								endVel = clampVelocity(endVel + velDelta)
							}
							var tiedSlice []string
							if len(chainIDs) > 1 {
								tiedSlice = chainIDs
							}
							timedEvents = append(timedEvents, TimedEvent{
								EventID:        ev.EventID,
								TiedEventIDs:   tiedSlice,
								PartID:         string(p.PartID),
								StaffID:        string(st.StaffID),
								VoiceSlot:      vIdx,
								MeasureID:      string(m.MeasureID),
								Instrument:     inst,
								StartBeat:      pos,
								DurationBeat:   totalDur,
								StartSec:       startSec,
								DurationSec:    totalEndSec - startSec,
								TimingOffsetUs: offsetUs,
								MIDIPitch:      ev.Pitch.MIDI(),
								Velocity:       startVel,
								EndVelocity:    endVel,
								partIdx:        pIdx,
								staffIdx:       sIdx,
							})
						}
						pos = endBeat
					}
				}
			}
		}
	}

	sort.Slice(timedEvents, func(i, j int) bool {
		a, b := timedEvents[i], timedEvents[j]
		if cmp := a.StartBeat.Cmp(b.StartBeat); cmp != 0 {
			return cmp < 0
		}
		if a.partIdx != b.partIdx {
			return a.partIdx < b.partIdx
		}
		if a.staffIdx != b.staffIdx {
			return a.staffIdx < b.staffIdx
		}
		if a.VoiceSlot != b.VoiceSlot {
			return a.VoiceSlot < b.VoiceSlot
		}
		if a.MIDIPitch != b.MIDIPitch {
			return a.MIDIPitch < b.MIDIPitch
		}
		return a.EventID < b.EventID
	})

	if timedEvents == nil {
		timedEvents = []TimedEvent{}
	}
	if playheadSpans == nil {
		playheadSpans = []PlayheadSpan{}
	}

	return Plan{
		ScoreRevision:     revision,
		TempoBPM:          s.ActiveTempo(0).BPM,
		TotalDurationBeat: curBeat,
		TotalDurationSec:  curSec,
		Events:            timedEvents,
		PlayheadSpans:     playheadSpans,
		MeasureSpans:      measureSpans,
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
