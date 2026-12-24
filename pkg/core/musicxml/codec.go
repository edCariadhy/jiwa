// Package musicxml provides a bounded, stdlib-only MusicXML v1 <score-partwise> codec.
package musicxml

import (
	"fmt"
	"sort"

	"github.com/jiwa/jiwa/pkg/core/score"
)

// WarningCode enumerates the 8 deterministic non-fatal MusicXML import warnings.
type WarningCode string

const (
	WarnUnsupportedElement   WarningCode = "WarnUnsupportedElement"
	WarnDynamicCoerced       WarningCode = "WarnDynamicCoerced"
	WarnChordTruncated       WarningCode = "WarnChordTruncated"
	WarnExtraVoiceDropped    WarningCode = "WarnExtraVoiceDropped"
	WarnUnclosedSpan         WarningCode = "WarnUnclosedSpan"
	WarnLyricOnTiedNote      WarningCode = "WarnLyricOnTiedNote"
	WarnBarPaddedOrTrimmed   WarningCode = "WarnBarPaddedOrTrimmed"
	WarnTranspositionApplied WarningCode = "WarnTranspositionApplied"
)

// Warning describes a non-fatal MusicXML import coercion or unsupported element.
type Warning struct {
	Code          WarningCode `json:"code"`
	MeasureNumber int         `json:"measureNumber,omitempty"`
	PartName      string      `json:"partName,omitempty"`
	Element       string      `json:"element,omitempty"`
	Message       string      `json:"message"`
}

// SortKey returns a deterministic lexicographic ordering key for Warning.
func (w Warning) SortKey() string {
	return fmt.Sprintf("%06d|%s|%s|%s|%s", w.MeasureNumber, w.PartName, w.Code, w.Element, w.Message)
}

// ImportResult summarizes a successful MusicXML import with sorted warnings.
type ImportResult struct {
	Ok       bool         `json:"ok"`
	Score    *score.Score `json:"score"`
	Warnings []Warning    `json:"warnings"`
}

// XMLCodec defines bounded MusicXML v1 import/export (<= 2 methods).
type XMLCodec interface {
	Import(raw []byte) (ImportResult, error)
	Export(s *score.Score) ([]byte, error)
}

// MusicXMLCodec implements XMLCodec using Go stdlib encoding/xml only.
type MusicXMLCodec struct{}

// Import parses bounded <score-partwise> XML into a validated v2.0 Score.
func (MusicXMLCodec) Import(raw []byte) (ImportResult, error) {
	return importMusicXML(raw)
}

// Export serializes a validated v2.0 Score as canonical <score-partwise version="4.0">.
func (MusicXMLCodec) Export(s *score.Score) ([]byte, error) {
	return exportMusicXML(s)
}

func sortWarnings(ws []Warning) []Warning {
	if len(ws) == 0 {
		return []Warning{}
	}
	sort.Slice(ws, func(i, j int) bool {
		return ws[i].SortKey() < ws[j].SortKey()
	})
	return ws
}
