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
	InstrumentVocal    InstrumentKind = "vocal"
	InstrumentPiano    InstrumentKind = "piano"
	InstrumentStrings  InstrumentKind = "strings"
	InstrumentWoodwind InstrumentKind = "woodwind"
	InstrumentBrass    InstrumentKind = "brass"
	InstrumentOrgan    InstrumentKind = "organ"
)

// IsValid reports whether k is one of the six canonical playback instrument families.
func (k InstrumentKind) IsValid() bool {
	switch k {
	case InstrumentVocal, InstrumentPiano, InstrumentStrings, InstrumentWoodwind, InstrumentBrass, InstrumentOrgan:
		return true
	default:
		return false
	}
}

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
	EventID        string               `json:"eventId"`
	TiedEventIDs   []string             `json:"tiedEventIds,omitempty"`
	PartID         string               `json:"partId"`
	StaffID        string               `json:"staffId"`
	VoiceSlot      int                  `json:"voiceSlot"`
	MeasureID      string               `json:"measureId"`
	Instrument     InstrumentKind       `json:"instrument"`
	TimbrePresetID score.TimbrePresetID `json:"timbrePresetId,omitempty"`
	StartBeat      measure.Fraction     `json:"startBeat"`
	DurationBeat   measure.Fraction     `json:"durationBeat"`
	StartSec       float64              `json:"startSec"`
	DurationSec    float64              `json:"durationSec"`
	TimingOffsetUs int                  `json:"timingOffsetUs"`
	MIDIPitch      int                  `json:"midiPitch"`
	Velocity       int                  `json:"velocity"`
	EndVelocity    int                  `json:"endVelocity"`
	partIdx        int
	staffIdx       int
	tailStepIdx    int
}

// IsTiedChain reports whether this event merges 2 or more tied AST notes.
func (te TimedEvent) IsTiedChain() bool { return len(te.TiedEventIDs) > 1 }

// HasTimbreOverride reports whether this event overrides its part's default timbre preset.
func (te TimedEvent) HasTimbreOverride() bool { return te.TimbrePresetID != "" }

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
	PartTimbres       []PartTimbrePlan `json:"partTimbres,omitempty"`
	Events            []TimedEvent     `json:"events"`
	PlayheadSpans     []PlayheadSpan   `json:"playheadSpans"`
	MeasureSpans      []MeasureSpan    `json:"measureSpans"`
}

// Validate checks basic plan consistency.
func (p Plan) Validate() error {
	if p.TempoBPM < 40 || p.TempoBPM > 240 {
		return score.NewDomainError(score.ErrInvalidTempo, "invalid plan tempo")
	}
	if err := p.TotalDurationBeat.Validate(); err != nil {
		return err
	}
	seenParts := make(map[string]struct{}, len(p.PartTimbres))
	for _, pt := range p.PartTimbres {
		if err := pt.Validate(); err != nil {
			return err
		}
		if _, dup := seenParts[pt.PartID]; dup {
			return score.NewDomainError(score.ErrInvalidScore, "duplicate partTimbre partId: "+pt.PartID)
		}
		seenParts[pt.PartID] = struct{}{}
	}
	return nil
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

	steps, curBeat, err := newRepeatUnroller().unroll(s)
	if err != nil {
		return Plan{}, err
	}
	partProfiles, partTimbres, err := buildPartTimbreProfiles(s.Parts, s.CustomTimbres)
	if err != nil {
		return Plan{}, err
	}
	hasPickup := s.MeasureMap[0].IsPickup()
	measureSpans := make([]MeasureSpan, len(steps))
	ft := newFermataTimeline(s, steps, curBeat)
	for _, stp := range steps {
		mIdx := stp.writtenMeasureIdx
		tempo := s.ActiveTempo(mIdx)
		ts := s.ActiveTimeSignature(mIdx)
		startSec := ft.beatToSec(stp.startBeat)
		endSec := ft.beatToSec(stp.endBeat())
		mNum := mIdx + 1
		if hasPickup {
			mNum = mIdx
		}
		measureSpans[stp.stepIdx] = MeasureSpan{
			MeasureID:       string(s.MeasureMap[mIdx].MeasureID),
			MeasureIndex:    stp.stepIdx,
			MeasureNumber:   mNum,
			StartBeat:       stp.startBeat,
			DurationBeat:    stp.durationBeat,
			StartSec:        startSec,
			DurationSec:     endSec - startSec,
			BeatDurationSec: BeatToSeconds(tempo, ts.BeatUnit()),
		}
	}
	beatToSec := ft.beatToSec

	evTiming, stepsByEventID, measureByEventID := buildStepIndex(s, steps)
	tg := newTieGraph(s, steps, evTiming, stepsByEventID, measureByEventID)
	expr := buildExpressionTables(s, steps, evTiming, stepsByEventID, measureByEventID)

	var playheadSpans []PlayheadSpan
	var timedEvents []TimedEvent

	for _, stp := range steps {
		mIdx := stp.writtenMeasureIdx
		for pIdx, p := range s.Parts {
			sound := partProfiles[pIdx]
			inst := sound.instrument
			basePreset := partTimbres[pIdx].BasePresetID
			for sIdx, st := range p.Staves {
				staffID := string(st.StaffID)
				m := st.Measures[mIdx]
				for vIdx, v := range m.Voices {
					pos := stp.startBeat
					gp := newGraceRunScheduler().planVoice(stp.stepIdx, v.Events, stp.startBeat, curBeat, tg)
					ornRealizer := newOrnamentRealizer(s.ActivePartKeySignature(pIdx, mIdx))
					for eIdx, ev := range v.Events {
						if ev.Grace != nil {
							if tt, hasTrim := gp.tiedTrimFor(eIdx); hasTrim {
								trimEmittedTail(&timedEvents, stp.stepIdx, tt.prevEventID, tt.cutoffBeat, beatToSec)
							}
							for _, sl := range gp.slicesFor(eIdx) {
								gEv := v.Events[sl.eventIdx]
								slEnd, _ := sl.start.Add(sl.duration)
								slStartSec := beatToSec(sl.start)
								slEndSec := beatToSec(slEnd)
								prof := resolveArticulationProfile(gEv, gEv)
								offsetUs, velDelta := 0, 0
								if opts.Humanize {
									offsetUs, velDelta = deterministicHumanize(string(p.PartID), v.VoiceID, gEv.EventID, sl.start)
								}
								gVel, gEndVel := expr.resolveGraceVelocity(graceVelocityQuery{
									staffID: staffID, key: stepEventKey{stepIdx: stp.stepIdx, eventID: gEv.EventID},
									sliceStart: sl.start, sliceEnd: slEnd, articDelta: prof.velocityDelta(), humanizeDelta: velDelta,
								})
								gTimbre := expr.resolveTimbreOverride(staffID, sl.start, basePreset)
								for _, pitch := range gEv.AllPitches() {
									timedEvents = append(timedEvents, TimedEvent{
										EventID:        gEv.EventID,
										PartID:         string(p.PartID),
										StaffID:        staffID,
										VoiceSlot:      vIdx,
										MeasureID:      string(m.MeasureID),
										Instrument:     inst,
										TimbrePresetID: gTimbre,
										StartBeat:      sl.start,
										DurationBeat:   sl.duration,
										StartSec:       slStartSec,
										DurationSec:    slEndSec - slStartSec,
										TimingOffsetUs: offsetUs,
										MIDIPitch:      sound.soundingMIDI(pitch.MIDI()),
										Velocity:       gVel,
										EndVelocity:    gEndVel,
										partIdx:        pIdx,
										staffIdx:       sIdx,
										tailStepIdx:    stp.stepIdx,
									})
								}
							}
							continue
						}

						endBeat, _ := pos.Add(ev.Duration)
						startSec := beatToSec(pos)
						endSec := beatToSec(endBeat)
						playheadSpans = append(playheadSpans, PlayheadSpan{
							EventID:      ev.EventID,
							TiedFromID:   tg.playheadTiedFrom(stp.stepIdx, ev),
							PartID:       string(p.PartID),
							StaffID:      string(st.StaffID),
							MeasureID:    string(m.MeasureID),
							StartBeat:    pos,
							DurationBeat: ev.Duration,
							StartSec:     startSec,
							DurationSec:  endSec - startSec,
						})

						if !ev.IsPitched() {
							pos = endBeat
							continue
						}

						offsetUs, velDelta := 0, 0
						if opts.Humanize {
							offsetUs, velDelta = deterministicHumanize(string(p.PartID), v.VoiceID, ev.EventID, pos)
						}
						topPitch, hasTop := ev.TopPitch()
						primaryOrn, hasOrn := ornRealizer.primaryOrnament(ev)
						startShift := gp.hostShift(eIdx)
						endTrim := gp.hostTrim(eIdx)
						noteStart, _ := pos.Add(startShift)
						noteStartSec := beatToSec(noteStart)

						for _, pitch := range ev.AllPitches() {
							midi := pitch.MIDI()
							if tg.isContinuation(stp.stepIdx, ev.EventID, midi) {
								continue
							}
							chainIDs, tailStepIdx, totalDur := tg.resolveChain(stp.stepIdx, ev.EventID, midi, ev.Duration, evTiming)
							remTotalDur, _ := totalDur.Sub(startShift)
							if !remTotalDur.IsPositive() {
								remTotalDur = totalDur
							}
							tailEv := ev
							if len(chainIDs) > 0 {
								if tailTiming, ok := evTiming[stepEventKey{stepIdx: tailStepIdx, eventID: chainIDs[len(chainIDs)-1]}]; ok {
									tailEv = tailTiming.event
								}
							}
							prof := resolveArticulationProfile(ev, tailEv)
							soundingDur, err := remTotalDur.Mul(prof.gateFactor())
							if err != nil || !soundingDur.IsPositive() {
								soundingDur = remTotalDur
							}
							if endTrim.IsPositive() {
								maxEnd, _ := endBeat.Sub(endTrim)
								curEnd, _ := noteStart.Add(soundingDur)
								if curEnd.Cmp(maxEnd) > 0 {
									if trimmed, err := maxEnd.Sub(noteStart); err == nil && trimmed.IsPositive() {
										soundingDur = trimmed
									}
								}
							}
							totalEnd, _ := pos.Add(totalDur)
							startVel, endVel, hasAccent := expr.resolveNoteVelocity(noteVelocityQuery{
								staffID: staffID, key: stepEventKey{stepIdx: stp.stepIdx, eventID: ev.EventID},
								onsetBeat: pos, totalEndBeat: totalEnd, articDelta: prof.velocityDelta(), humanizeDelta: velDelta,
							})
							noteTimbre := expr.resolveTimbreOverride(staffID, pos, basePreset)
							var tiedSlice []string
							if len(chainIDs) > 1 {
								tiedSlice = chainIDs
							}

							if hasOrn && hasTop && pitch == topPitch {
								slices := ornRealizer.subdivide(primaryOrn, pitch, soundingDur)
								for si, sl := range slices {
									slStart, _ := noteStart.Add(sl.offset)
									slEnd, _ := slStart.Add(sl.duration)
									slStartSec := beatToSec(slStart)
									slEndSec := beatToSec(slEnd)
									slVel, slEndVel := expr.resolveOrnamentSliceVelocity(ornamentSliceQuery{
										staffID: staffID, sliceIdx: si, sliceStart: slStart, sliceEnd: slEnd,
										hostStartVel: startVel, hostEndVel: endVel, hasAccent: hasAccent,
										articDelta: prof.velocityDelta(), humanizeDelta: velDelta,
									})
									timedEvents = append(timedEvents, TimedEvent{
										EventID:        ev.EventID,
										TiedEventIDs:   tiedSlice,
										PartID:         string(p.PartID),
										StaffID:        staffID,
										VoiceSlot:      vIdx,
										MeasureID:      string(m.MeasureID),
										Instrument:     inst,
										TimbrePresetID: expr.resolveTimbreOverride(staffID, slStart, basePreset),
										StartBeat:      slStart,
										DurationBeat:   sl.duration,
										StartSec:       slStartSec,
										DurationSec:    slEndSec - slStartSec,
										TimingOffsetUs: offsetUs,
										MIDIPitch:      sound.soundingMIDI(sl.pitch.MIDI()),
										Velocity:       slVel,
										EndVelocity:    slEndVel,
										partIdx:        pIdx,
										staffIdx:       sIdx,
										tailStepIdx:    tailStepIdx,
									})
								}
								continue
							}

							soundEnd, _ := noteStart.Add(soundingDur)
							soundEndSec := beatToSec(soundEnd)
							timedEvents = append(timedEvents, TimedEvent{
								EventID:        ev.EventID,
								TiedEventIDs:   tiedSlice,
								PartID:         string(p.PartID),
								StaffID:        staffID,
								VoiceSlot:      vIdx,
								MeasureID:      string(m.MeasureID),
								Instrument:     inst,
								TimbrePresetID: noteTimbre,
								StartBeat:      noteStart,
								DurationBeat:   soundingDur,
								StartSec:       noteStartSec,
								DurationSec:    soundEndSec - noteStartSec,
								TimingOffsetUs: offsetUs,
								MIDIPitch:      sound.soundingMIDI(midi),
								Velocity:       startVel,
								EndVelocity:    endVel,
								partIdx:        pIdx,
								staffIdx:       sIdx,
								tailStepIdx:    tailStepIdx,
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
		TotalDurationSec:  ft.totalDurationSec(),
		PartTimbres:       partTimbres,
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
