package score

import (
	"encoding/json"
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// SpanKind enumerates score-level musical expression and tie spans.
type SpanKind string

const (
	SpanTie       SpanKind = "tie"
	SpanSlur      SpanKind = "slur"
	SpanDynamic   SpanKind = "dynamic"
	SpanHairpin   SpanKind = "hairpin"
	SpanDirection SpanKind = "direction"
)

// HairpinDirection enumerates crescendo and diminuendo wedges.
type HairpinDirection string

const (
	HairpinCresc HairpinDirection = "cresc"
	HairpinDim   HairpinDirection = "dim"
)

// IsValid reports whether h is cresc or dim.
func (h HairpinDirection) IsValid() bool {
	return h == HairpinCresc || h == HairpinDim
}

// Span represents a score-level tie, slur, dynamic, hairpin, or direction anchored to live event IDs.
type Span struct {
	SpanID       NodeID             `json:"spanId"`
	Kind         SpanKind           `json:"kind"`
	StaffID      NodeID             `json:"staffId"`
	VoiceSlot    int                `json:"voiceSlot"`
	StartEventID NodeID             `json:"startEventId"`
	EndEventID   NodeID             `json:"endEventId,omitempty"`
	TiePitch     *note.Pitch        `json:"tiePitch,omitempty"`
	Level        DynamicLevel       `json:"level,omitempty"`
	Direction    HairpinDirection   `json:"direction,omitempty"`
	Category     DirectionCategory  `json:"category,omitempty"`
	Text         string             `json:"text,omitempty"`
	Placement    DirectionPlacement `json:"placement,omitempty"`
}

// MarshalJSON ensures voiceSlot is emitted for tie/slur (including 0) and omitted for dynamic/hairpin,
// and omits tiePitch whenever nil for byte-compatibility with single-note v2.0 documents.
func (sp Span) MarshalJSON() ([]byte, error) {
	if sp.Kind == SpanTie || sp.Kind == SpanSlur {
		type spanWithVoice struct {
			SpanID       NodeID      `json:"spanId"`
			Kind         SpanKind    `json:"kind"`
			StaffID      NodeID      `json:"staffId"`
			VoiceSlot    int         `json:"voiceSlot"`
			StartEventID NodeID      `json:"startEventId"`
			EndEventID   NodeID      `json:"endEventId,omitempty"`
			TiePitch     *note.Pitch `json:"tiePitch,omitempty"`
		}
		return json.Marshal(spanWithVoice{
			SpanID:       sp.SpanID,
			Kind:         sp.Kind,
			StaffID:      sp.StaffID,
			VoiceSlot:    sp.VoiceSlot,
			StartEventID: sp.StartEventID,
			EndEventID:   sp.EndEventID,
			TiePitch:     sp.TiePitch,
		})
	}
	type spanWithoutVoice struct {
		SpanID       NodeID             `json:"spanId"`
		Kind         SpanKind           `json:"kind"`
		StaffID      NodeID             `json:"staffId"`
		StartEventID NodeID             `json:"startEventId"`
		EndEventID   NodeID             `json:"endEventId,omitempty"`
		TiePitch     *note.Pitch        `json:"tiePitch,omitempty"`
		Level        DynamicLevel       `json:"level,omitempty"`
		Direction    HairpinDirection   `json:"direction,omitempty"`
		Category     DirectionCategory  `json:"category,omitempty"`
		Text         string             `json:"text,omitempty"`
		Placement    DirectionPlacement `json:"placement,omitempty"`
	}
	return json.Marshal(spanWithoutVoice{
		SpanID:       sp.SpanID,
		Kind:         sp.Kind,
		StaffID:      sp.StaffID,
		StartEventID: sp.StartEventID,
		EndEventID:   sp.EndEventID,
		TiePitch:     sp.TiePitch,
		Level:        sp.Level,
		Direction:    sp.Direction,
		Category:     sp.Category,
		Text:         sp.Text,
		Placement:    sp.Placement,
	})
}

// Prefix returns the NodeID prefix corresponding to the span kind.
func (sp Span) Prefix() string {
	switch sp.Kind {
	case SpanTie:
		return PrefixTie
	case SpanSlur:
		return PrefixSlur
	case SpanDynamic:
		return PrefixDynamic
	case SpanHairpin:
		return PrefixHairpin
	case SpanDirection:
		return PrefixDirection
	default:
		return ""
	}
}

func (sp Span) IsTie() bool     { return sp.Kind == SpanTie }
func (sp Span) IsSlur() bool    { return sp.Kind == SpanSlur }
func (sp Span) IsDynamic() bool { return sp.Kind == SpanDynamic }
func (sp Span) IsHairpin() bool { return sp.Kind == SpanHairpin }

// Clone returns a deep copy of Span.
func (sp Span) Clone() Span {
	cp := sp
	if sp.TiePitch != nil {
		p := *sp.TiePitch
		cp.TiePitch = &p
	}
	return cp
}

// Equal reports value equality across all Span fields including optional TiePitch.
func (sp Span) Equal(other Span) bool {
	if sp.SpanID != other.SpanID || sp.Kind != other.Kind || sp.StaffID != other.StaffID ||
		sp.VoiceSlot != other.VoiceSlot || sp.StartEventID != other.StartEventID ||
		sp.EndEventID != other.EndEventID || sp.Level != other.Level || sp.Direction != other.Direction ||
		sp.Category != other.Category || sp.Text != other.Text || sp.Placement != other.Placement {
		return false
	}
	if (sp.TiePitch == nil) != (other.TiePitch == nil) {
		return false
	}
	return sp.TiePitch == nil || *sp.TiePitch == *other.TiePitch
}

// ResolveTieMIDI returns the canonical sounding MIDI pitch connected by a SpanTie.
func (sp Span) ResolveTieMIDI(startEv, endEv note.Event) (int, error) {
	if sp.Kind != SpanTie || !startEv.IsPitched() || !endEv.IsPitched() || startEv.IsGrace() || endEv.IsGrace() {
		return 0, NewDomainError(ErrInvalidSpan, "tie endpoints must be pitched events on SpanTie")
	}
	if sp.TiePitch != nil {
		if err := sp.TiePitch.Validate(); err != nil {
			return 0, NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid tiePitch: %v", err))
		}
		midi := sp.TiePitch.MIDI()
		if !startEv.ContainsMIDI(midi) || !endEv.ContainsMIDI(midi) {
			return 0, NewDomainError(ErrInvalidSpan, fmt.Sprintf("tiePitch MIDI %d missing from tie endpoint", midi))
		}
		return midi, nil
	}
	var midi int
	switch {
	case startEv.IsNote() && endEv.IsNote():
		midi = startEv.Pitch.MIDI()
		if midi != endEv.Pitch.MIDI() {
			return 0, NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie pitch mismatch (%d != %d)", midi, endEv.Pitch.MIDI()))
		}
	case startEv.IsNote() && endEv.IsChord():
		midi = startEv.Pitch.MIDI()
		if !endEv.ContainsMIDI(midi) {
			return 0, NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie pitch MIDI %d missing from end chord", midi))
		}
	case startEv.IsChord() && endEv.IsNote():
		midi = endEv.Pitch.MIDI()
		if !startEv.ContainsMIDI(midi) {
			return 0, NewDomainError(ErrInvalidSpan, fmt.Sprintf("tie pitch MIDI %d missing from start chord", midi))
		}
	default:
		return 0, NewDomainError(ErrInvalidSpan, "chord-to-chord tie requires explicit tiePitch")
	}
	return midi, nil
}

// Validate checks structural fields of Span independent of Score cross-references.
func (sp Span) Validate() error {
	if sp.SpanID != "" {
		if err := sp.SpanID.Validate(); err != nil {
			return NewDomainError(ErrInvalidSpan, err.Error())
		}
		if expected := sp.Prefix(); expected != "" && sp.SpanID.Prefix() != expected {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("span %s prefix %q does not match kind %q", sp.SpanID, sp.SpanID.Prefix(), sp.Kind))
		}
	}
	if err := sp.StaffID.Validate(); err != nil {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid staffId on span: %v", err))
	}
	if err := sp.StartEventID.Validate(); err != nil {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid startEventId on span: %v", err))
	}
	if sp.Kind != SpanTie && sp.TiePitch != nil {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("tiePitch is only valid on tie spans, got %q", sp.Kind))
	}
	if sp.Kind != SpanDirection && (sp.Category != "" || sp.Text != "" || sp.Placement != "") {
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("direction fields are only valid on direction spans, got %q", sp.Kind))
	}
	if sp.TiePitch != nil {
		if err := sp.TiePitch.Validate(); err != nil {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid tiePitch: %v", err))
		}
	}
	switch sp.Kind {
	case SpanTie, SpanSlur:
		if sp.VoiceSlot < 0 || sp.VoiceSlot >= MaxVoicesPerStaff {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("span voiceSlot %d must be in [0..%d]", sp.VoiceSlot, MaxVoicesPerStaff-1))
		}
		if err := sp.EndEventID.Validate(); err != nil {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("%s span requires valid endEventId: %v", sp.Kind, err))
		}
	case SpanDynamic:
		if !sp.Level.IsValid() {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid dynamic level %q", sp.Level))
		}
		if sp.EndEventID != "" {
			return NewDomainError(ErrInvalidSpan, "dynamic span must not set endEventId")
		}
	case SpanHairpin:
		if err := sp.EndEventID.Validate(); err != nil {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("hairpin span requires valid endEventId: %v", err))
		}
		if !sp.Direction.IsValid() {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("invalid hairpin direction %q", sp.Direction))
		}
	case SpanDirection:
		return validateDirectionSpan(sp)
	default:
		return NewDomainError(ErrInvalidSpan, fmt.Sprintf("unknown span kind %q", sp.Kind))
	}
	return nil
}

type eventTimelineSlot struct {
	partIdx    int
	staffIdx   int
	measureIdx int
	voiceSlot  int
	eventIdx   int
	staffID    NodeID
	onsetBeat  measure.Fraction
	endBeat    measure.Fraction
	event      note.Event
}

func buildEventTimelineIndex(s *Score) map[NodeID]eventTimelineSlot {
	idx := make(map[NodeID]eventTimelineSlot)
	if s == nil {
		return idx
	}
	barStarts := make([]measure.Fraction, len(s.MeasureMap))
	cur := measure.Fraction{Num: 0, Den: 1}
	for i := range s.MeasureMap {
		barStarts[i] = cur
		cur, _ = cur.Add(s.EffectiveCapacity(i))
	}
	for pIdx, p := range s.Parts {
		for sIdx, st := range p.Staves {
			for mIdx, m := range st.Measures {
				var barStart measure.Fraction
				if mIdx < len(barStarts) {
					barStart = barStarts[mIdx]
				}
				for vIdx, v := range m.Voices {
					pos := barStart
					for eIdx, ev := range v.Events {
						end, _ := pos.Add(ev.Duration)
						idx[NodeID(ev.EventID)] = eventTimelineSlot{
							partIdx:    pIdx,
							staffIdx:   sIdx,
							measureIdx: mIdx,
							voiceSlot:  vIdx,
							eventIdx:   eIdx,
							staffID:    st.StaffID,
							onsetBeat:  pos,
							endBeat:    end,
							event:      ev,
						}
						pos = end
					}
				}
			}
		}
	}
	return idx
}

type tieMIDIKey struct {
	eventID NodeID
	midi    int
}

type strippedMeasureRef struct {
	partIdx    int
	staffIdx   int
	measureIdx int
}

func isFullyTied(ev note.Event, tiedMIDIs map[int]bool) bool {
	pitches := ev.AllPitches()
	if len(pitches) == 0 || len(tiedMIDIs) == 0 {
		return false
	}
	for _, p := range pitches {
		if !tiedMIDIs[p.MIDI()] {
			return false
		}
	}
	return true
}

// TiedIncomingMIDIs maps each tie-target EventID to its set of resolved incoming tied MIDI pitches.
func (s *Score) TiedIncomingMIDIs() map[string]map[int]bool {
	out := make(map[string]map[int]bool)
	if s == nil || len(s.Spans) == 0 {
		return out
	}
	tl := buildEventTimelineIndex(s)
	for _, sp := range s.Spans {
		if sp.Kind != SpanTie || sp.EndEventID == "" {
			continue
		}
		startSlot, okS := tl[sp.StartEventID]
		endSlot, okE := tl[sp.EndEventID]
		if !okS || !okE {
			continue
		}
		midi, err := sp.ResolveTieMIDI(startSlot.event, endSlot.event)
		if err != nil {
			continue
		}
		endKey := string(sp.EndEventID)
		if out[endKey] == nil {
			out[endKey] = make(map[int]bool)
		}
		out[endKey][midi] = true
	}
	return out
}

// TiedContinuationIDs returns only EventIDs where every sounding pitch has an incoming tie.
func (s *Score) TiedContinuationIDs() map[string]bool {
	out := make(map[string]bool)
	if s == nil || len(s.Spans) == 0 {
		return out
	}
	tl := buildEventTimelineIndex(s)
	incoming := s.TiedIncomingMIDIs()
	for id, midis := range incoming {
		if slot, ok := tl[NodeID(id)]; ok && isFullyTied(slot.event, midis) {
			out[id] = true
		}
	}
	return out
}

type dynKey struct {
	staffID NodeID
	eventID NodeID
}

type hairpinInterval struct {
	start measure.Fraction
	end   measure.Fraction
}

// reconcileSpans runs two-pass span pruning and lyric stripping on fully-tied events,
// cloning any measure before mutating lyrics and returning touched measure coordinates.
func (s *Score) reconcileSpans() []strippedMeasureRef {
	if s == nil {
		return nil
	}
	if len(s.Spans) == 0 {
		s.Spans = []Span{}
		return nil
	}
	tl := buildEventTimelineIndex(s)
	kept := make([]Span, 0, len(s.Spans))
	tieOut := make(map[tieMIDIKey]bool)
	tieIn := make(map[tieMIDIKey]bool)
	tieInByEvent := make(map[NodeID]map[int]bool)
	seenDyn := make(map[dynKey]bool)
	hairpinsByStaff := make(map[NodeID][]hairpinInterval)

	for _, sp := range s.Spans {
		if err := sp.Validate(); err != nil {
			continue
		}
		startSlot, okStart := tl[sp.StartEventID]
		if !okStart || startSlot.staffID != sp.StaffID {
			continue
		}
		switch sp.Kind {
		case SpanTie:
			endSlot, okEnd := tl[sp.EndEventID]
			if !okEnd || endSlot.staffID != sp.StaffID ||
				startSlot.voiceSlot != sp.VoiceSlot || endSlot.voiceSlot != sp.VoiceSlot ||
				!startSlot.endBeat.Equal(endSlot.onsetBeat) {
				continue
			}
			midi, err := sp.ResolveTieMIDI(startSlot.event, endSlot.event)
			if err != nil {
				continue
			}
			outKey := tieMIDIKey{eventID: sp.StartEventID, midi: midi}
			inKey := tieMIDIKey{eventID: sp.EndEventID, midi: midi}
			if tieOut[outKey] || tieIn[inKey] {
				continue
			}
			tieOut[outKey], tieIn[inKey] = true, true
			if tieInByEvent[sp.EndEventID] == nil {
				tieInByEvent[sp.EndEventID] = make(map[int]bool)
			}
			tieInByEvent[sp.EndEventID][midi] = true
			kept = append(kept, sp)

		case SpanSlur:
			endSlot, okEnd := tl[sp.EndEventID]
			if !okEnd || endSlot.staffID != sp.StaffID ||
				startSlot.voiceSlot != sp.VoiceSlot || endSlot.voiceSlot != sp.VoiceSlot ||
				!startSlot.event.IsPitched() || !endSlot.event.IsPitched() ||
				!slotBefore(startSlot, endSlot) {
				continue
			}
			kept = append(kept, sp)

		case SpanDynamic:
			key := dynKey{staffID: sp.StaffID, eventID: sp.StartEventID}
			if seenDyn[key] {
				continue
			}
			seenDyn[key] = true
			kept = append(kept, sp)

		case SpanHairpin:
			endSlot, okEnd := tl[sp.EndEventID]
			if !okEnd || endSlot.staffID != sp.StaffID || startSlot.onsetBeat.Cmp(endSlot.onsetBeat) >= 0 {
				continue
			}
			cand := hairpinInterval{start: startSlot.onsetBeat, end: endSlot.endBeat}
			overlaps := false
			for _, prev := range hairpinsByStaff[sp.StaffID] {
				if cand.start.Cmp(prev.end) < 0 && prev.start.Cmp(cand.end) < 0 {
					overlaps = true
					break
				}
			}
			if overlaps {
				continue
			}
			hairpinsByStaff[sp.StaffID] = append(hairpinsByStaff[sp.StaffID], cand)
			kept = append(kept, sp)

		case SpanDirection:
			kept = append(kept, sp)
		}
	}

	s.Spans = kept
	var stripped []strippedMeasureRef
	seenRef := make(map[strippedMeasureRef]bool)
	for id, tiedMIDIs := range tieInByEvent {
		slot, ok := tl[id]
		if !ok || !isFullyTied(slot.event, tiedMIDIs) || len(slot.event.Lyrics) == 0 {
			continue
		}
		ref := strippedMeasureRef{partIdx: slot.partIdx, staffIdx: slot.staffIdx, measureIdx: slot.measureIdx}
		if !seenRef[ref] {
			seenRef[ref] = true
			m := &s.Parts[ref.partIdx].Staves[ref.staffIdx].Measures[ref.measureIdx]
			*m = m.Clone()
			stripped = append(stripped, ref)
		}
		s.Parts[slot.partIdx].Staves[slot.staffIdx].Measures[slot.measureIdx].Voices[slot.voiceSlot].Events[slot.eventIdx].Lyrics = nil
	}
	return stripped
}
