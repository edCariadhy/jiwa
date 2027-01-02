package musicxml

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/jiwa/jiwa/pkg/core/score"
)

// pendingDirection holds a sanitized, classified direction awaiting attachment
// to the next pitched note on its staff.
type pendingDirection struct {
	Category  score.DirectionCategory
	Text      string
	Placement score.DirectionPlacement
}

// ToSpan mints a canonical normalized SpanDirection anchored to (staffID, eventID).
func (d pendingDirection) ToSpan(s *score.Score, staffID, eventID score.NodeID) score.Span {
	return (score.Span{
		SpanID:       s.MintID(score.PrefixDirection),
		Kind:         score.SpanDirection,
		StaffID:      staffID,
		StartEventID: eventID,
		Category:     d.Category,
		Text:         d.Text,
		Placement:    d.Placement,
	}).Normalize()
}

// directionClassifier sanitizes MusicXML direction text, parses placement
// attributes, and deterministically classifies <words> into DirectionCategory.
type directionClassifier struct{}

var techniqueExact = map[string]bool{
	"pizz": true, "pizzicato": true, "arco": true, "coll'arco": true, "col arco": true,
	"con sord": true, "con sordino": true, "con sordini": true,
	"senza sord": true, "senza sordino": true, "senza sordini": true,
	"sul pont": true, "sul ponticello": true, "sul tasto": true, "col legno": true,
	"trem": true, "tremolo": true, "div": true, "divisi": true, "unis": true, "unisono": true,
	"ord": true, "ordinario": true, "nat": true, "naturale": true,
	"mute": true, "muted": true, "open": true, "solo": true, "tutti": true,
	"a2": true, "a 2": true, "harm": true, "harmonic": true, "harmonics": true,
	"flageolet": true, "spicc": true, "spiccato": true,
	"una corda": true, "tre corde": true,
	"l.h": true, "r.h": true, "m.g": true, "m.d": true, "ped": true,
}

var techniquePrefixes = []string{
	"con sord", "senza sord", "sul pont", "sul tasto", "col legno", "una corda", "tre corde",
}

var tempoExact = map[string]bool{
	"rit": true, "ritard": true, "ritardando": true, "riten": true, "ritenuto": true,
	"rall": true, "rallentando": true, "accel": true, "accelerando": true,
	"stringendo": true, "allarg": true, "allargando": true, "rubato": true,
	"a tempo": true, "tempo i": true, "tempo primo": true, "in tempo": true,
	"l'istesso tempo": true,
	"piu mosso":       true, "più mosso": true, "meno mosso": true,
	"piu lento": true, "più lento": true, "meno lento": true,
	"poco rit": true, "molto rit": true, "poco accel": true, "molto accel": true,
	"poco rall": true, "molto rall": true, "poco piu lento": true, "poco più lento": true,
}

var tempoLeadingWords = map[string]bool{
	"grave": true, "largo": true, "larghetto": true, "lento": true,
	"adagio": true, "adagietto": true, "andante": true, "andantino": true,
	"moderato": true, "allegretto": true, "allegro": true, "vivace": true,
	"vivo": true, "presto": true, "prestissimo": true, "maestoso": true,
}

// Sanitize trims surrounding whitespace, skips blank text silently, and
// truncates values exceeding score.MaxDirectionTextRunes on UTF-8 rune boundaries.
func (directionClassifier) Sanitize(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", false
	}
	if utf8.RuneCountInString(trimmed) > score.MaxDirectionTextRunes {
		runes := []rune(trimmed)
		trimmed = strings.TrimSpace(string(runes[:score.MaxDirectionTextRunes]))
		if trimmed == "" {
			return "", false
		}
	}
	return trimmed, true
}

// ParsePlacement accepts trimmed case-insensitive "above" or "below" only.
func (directionClassifier) ParsePlacement(raw string) score.DirectionPlacement {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "above":
		return score.DirectionAbove
	case "below":
		return score.DirectionBelow
	default:
		return ""
	}
}

// ClassifyWords deterministically maps MusicXML <words> text to technique,
// tempo, or fallback expression.
func (directionClassifier) ClassifyWords(text string) score.DirectionCategory {
	fields := strings.Fields(strings.ToLower(text))
	if len(fields) == 0 {
		return score.DirectionExpression
	}
	norm := strings.TrimRight(strings.Join(fields, " "), ".,;:!")
	if techniqueExact[norm] {
		return score.DirectionTechnique
	}
	for _, prefix := range techniquePrefixes {
		if strings.HasPrefix(norm, prefix) {
			return score.DirectionTechnique
		}
	}
	if tempoExact[norm] || strings.HasPrefix(norm, "tempo ") {
		return score.DirectionTempo
	}
	first := strings.TrimRight(fields[0], ".,;:!")
	if tempoLeadingWords[first] {
		return score.DirectionTempo
	}
	return score.DirectionExpression
}

// DecodeDirection extracts sanitized <rehearsal> and <words> entries from dir
// in document order, preserving the parsed placement attribute.
func (c directionClassifier) DecodeDirection(dir xmlDirection, placementAttr string) []pendingDirection {
	placement := c.ParsePlacement(placementAttr)
	var out []pendingDirection
	for _, dt := range dir.DirectionTypes {
		for _, rawReh := range dt.Rehearsals {
			if txt, ok := c.Sanitize(rawReh); ok {
				out = append(out, pendingDirection{
					Category:  score.DirectionRehearsal,
					Text:      txt,
					Placement: placement,
				})
			}
		}
		for _, rawWords := range dt.Words {
			if txt, ok := c.Sanitize(rawWords); ok {
				out = append(out, pendingDirection{
					Category:  c.ClassifyWords(txt),
					Text:      txt,
					Placement: placement,
				})
			}
		}
	}
	return out
}

func (sp *staffPendingSpans) addDirection(staffIdx int, pd pendingDirection) {
	sp.pendingDirs[staffIdx] = append(sp.pendingDirs[staffIdx], pd)
}

func (sp *staffPendingSpans) attachDirections(st *measureParseState, staffIdx int, stID, eventID score.NodeID) {
	dirs := sp.pendingDirs[staffIdx]
	if len(dirs) == 0 {
		return
	}
	for _, d := range dirs {
		st.s.Spans = append(st.s.Spans, d.ToSpan(st.s, stID, eventID))
	}
	sp.pendingDirs[staffIdx] = nil
}

func (sp *staffPendingSpans) flushMeasureDirections(st *measureParseState, staffIdx int) {
	dirs := sp.pendingDirs[staffIdx]
	if len(dirs) == 0 {
		return
	}
	for range dirs {
		*st.warnings = append(*st.warnings, Warning{
			Code:          WarnUnclosedSpan,
			MeasureNumber: st.mNum,
			PartName:      st.pName,
			Element:       "direction",
			Message:       "ignored direction with no following pitched note in measure",
		})
	}
	sp.pendingDirs[staffIdx] = nil
}

func writeTextDirectionXML(buf *bytes.Buffer, sp score.Span, staffNum int, multiStaff bool) {
	tag := "words"
	if sp.Category == score.DirectionRehearsal {
		tag = "rehearsal"
	}
	fmt.Fprintf(buf, "      <direction placement=\"%s\"><direction-type><%s>", sp.EffectivePlacement(), tag)
	_ = xml.EscapeText(buf, []byte(sp.Text))
	fmt.Fprintf(buf, "</%s></direction-type>", tag)
	if multiStaff {
		fmt.Fprintf(buf, "<staff>%d</staff>", staffNum)
	}
	buf.WriteString("</direction>\n")
}
