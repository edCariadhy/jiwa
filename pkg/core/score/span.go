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
	SpanTie     SpanKind = "tie"
	SpanSlur    SpanKind = "slur"
	SpanDynamic SpanKind = "dynamic"
	SpanHairpin SpanKind = "hairpin"
)

// DynamicLevel enumerates the supported dynamic markings.
type DynamicLevel string

const (
	DynPP DynamicLevel = "pp"
	DynP  DynamicLevel = "p"
	DynMP DynamicLevel = "mp"
	DynMF DynamicLevel = "mf"
	DynF  DynamicLevel = "f"
	DynFF DynamicLevel = "ff"
)

// Velocity returns the canonical MIDI velocity for a dynamic level (default mf=86).
func (d DynamicLevel) Velocity() int {
	switch d {
	case DynPP:
		return 38
	case DynP:
		return 54
	case DynMP:
		return 70
	case DynMF:
		return 86
	case DynF:
		return 102
	case DynFF:
		return 116
	default:
		return 86
	}
}

// IsValid reports whether d is one of pp..ff.
func (d DynamicLevel) IsValid() bool {
	switch d {
	case DynPP, DynP, DynMP, DynMF, DynF, DynFF:
		return true
	default:
		return false
	}
}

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

// Span represents a score-level tie, slur, dynamic, or hairpin anchored to live event IDs.
type Span struct {
	SpanID       NodeID           `json:"spanId"`
	Kind         SpanKind         `json:"kind"`
	StaffID      NodeID           `json:"staffId"`
	VoiceSlot    int              `json:"voiceSlot"`
	StartEventID NodeID           `json:"startEventId"`
	EndEventID   NodeID           `json:"endEventId,omitempty"`
	Level        DynamicLevel     `json:"level,omitempty"`
	Direction    HairpinDirection `json:"direction,omitempty"`
}

// MarshalJSON ensures voiceSlot is emitted for tie/slur (including 0) and omitted for dynamic/hairpin.
func (sp Span) MarshalJSON() ([]byte, error) {
	if sp.Kind == SpanTie || sp.Kind == SpanSlur {
		type spanWithVoice struct {
			SpanID       NodeID   `json:"spanId"`
			Kind         SpanKind `json:"kind"`
			StaffID      NodeID   `json:"staffId"`
			VoiceSlot    int      `json:"voiceSlot"`
			StartEventID NodeID   `json:"startEventId"`
			EndEventID   NodeID   `json:"endEventId,omitempty"`
		}
		return json.Marshal(spanWithVoice{
			SpanID:       sp.SpanID,
			Kind:         sp.Kind,
			StaffID:      sp.StaffID,
			VoiceSlot:    sp.VoiceSlot,
			StartEventID: sp.StartEventID,
			EndEventID:   sp.EndEventID,
		})
	}
	type spanWithoutVoice struct {
		SpanID       NodeID           `json:"spanId"`
		Kind         SpanKind         `json:"kind"`
		StaffID      NodeID           `json:"staffId"`
		StartEventID NodeID           `json:"startEventId"`
		EndEventID   NodeID           `json:"endEventId,omitempty"`
		Level        DynamicLevel     `json:"level,omitempty"`
		Direction    HairpinDirection `json:"direction,omitempty"`
	}
	return json.Marshal(spanWithoutVoice{
		SpanID:       sp.SpanID,
		Kind:         sp.Kind,
		StaffID:      sp.StaffID,
		StartEventID: sp.StartEventID,
		EndEventID:   sp.EndEventID,
		Level:        sp.Level,
		Direction:    sp.Direction,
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
	default:
		return ""
	}
}

func (sp Span) IsTie() bool     { return sp.Kind == SpanTie }
func (sp Span) IsSlur() bool    { return sp.Kind == SpanSlur }
func (sp Span) IsDynamic() bool { return sp.Kind == SpanDynamic }
func (sp Span) IsHairpin() bool { return sp.Kind == SpanHairpin }

// Clone returns a copy of Span.
func (sp Span) Clone() Span { return sp }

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
	switch sp.Kind {
	case SpanTie, SpanSlur:
		if sp.VoiceSlot != 0 && sp.VoiceSlot != 1 {
			return NewDomainError(ErrInvalidSpan, fmt.Sprintf("span voiceSlot %d must be 0 or 1", sp.VoiceSlot))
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

// TiedContinuationIDs returns the set of all EventIDs targeted as EndEventID of a tie span.
func (s *Score) TiedContinuationIDs() map[string]bool {
	out := make(map[string]bool)
	if s == nil {
		return out
	}
	for _, sp := range s.Spans {
		if sp.Kind == SpanTie && sp.EndEventID != "" {
			out[string(sp.EndEventID)] = true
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

// reconcileSpans prunes broken/non-contiguous/mismatched/overlapping spans in stable order
// and strips any lyrics on surviving tied continuation notes.
func (s *Score) reconcileSpans() {
	if s == nil {
		return
	}
	if len(s.Spans) == 0 {
		s.Spans = []Span{}
		return
	}
	tl := buildEventTimelineIndex(s)
	kept := make([]Span, 0, len(s.Spans))
	tieOut := make(map[NodeID]bool)
	tieIn := make(map[NodeID]bool)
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
			if !okEnd || endSlot.staffID != sp.StaffID {
				continue
			}
			if startSlot.voiceSlot != sp.VoiceSlot || endSlot.voiceSlot != sp.VoiceSlot {
				continue
			}
			if !startSlot.event.IsNote() || !endSlot.event.IsNote() ||
				startSlot.event.Pitch == nil || endSlot.event.Pitch == nil {
				continue
			}
			if startSlot.event.Pitch.MIDI() != endSlot.event.Pitch.MIDI() {
				continue
			}
			if !startSlot.endBeat.Equal(endSlot.onsetBeat) {
				continue
			}
			if tieOut[sp.StartEventID] || tieIn[sp.EndEventID] {
				continue
			}
			tieOut[sp.StartEventID] = true
			tieIn[sp.EndEventID] = true
			kept = append(kept, sp)

		case SpanSlur:
			endSlot, okEnd := tl[sp.EndEventID]
			if !okEnd || endSlot.staffID != sp.StaffID {
				continue
			}
			if startSlot.voiceSlot != sp.VoiceSlot || endSlot.voiceSlot != sp.VoiceSlot {
				continue
			}
			if !startSlot.event.IsNote() || !endSlot.event.IsNote() {
				continue
			}
			if startSlot.onsetBeat.Cmp(endSlot.onsetBeat) >= 0 {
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
			if !okEnd || endSlot.staffID != sp.StaffID {
				continue
			}
			if startSlot.onsetBeat.Cmp(endSlot.onsetBeat) >= 0 {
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
		}
	}

	s.Spans = kept
	// Strip lyrics on any surviving tied continuation note.
	for id := range tieIn {
		slot, ok := tl[id]
		if !ok {
			continue
		}
		ev := &s.Parts[slot.partIdx].Staves[slot.staffIdx].Measures[slot.measureIdx].Voices[slot.voiceSlot].Events[slot.eventIdx]
		if len(ev.Lyrics) > 0 {
			ev.Lyrics = nil
		}
	}
}
