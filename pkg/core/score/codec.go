package score

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
)

// ScoreCodec defines canonical .jiwa.json serialization (<= 2 methods).
type ScoreCodec interface {
	EncodeScore(s *Score) ([]byte, error)
	DecodeScore(raw []byte) (*Score, error)
}

// JSONCodec implements ScoreCodec for canonical .jiwa.json v1.0->v2.0 documents.
type JSONCodec struct{}

// EncodeScore validates s and encodes canonical v2.0 JSON.
func (JSONCodec) EncodeScore(s *Score) ([]byte, error) { return EncodeJSON(s) }

// DecodeScore decodes v1.0 or v2.0 JSON, upgrading v1.0 losslessly to v2.0.
func (JSONCodec) DecodeScore(raw []byte) (*Score, error) { return DecodeJSON(raw) }

// EncodeJSON validates s and returns deterministic 2-space indented canonical .jiwa.json v2.0.
func EncodeJSON(s *Score) ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	normalized := s
	if s.Spans == nil {
		cp := s.Clone()
		cp.Spans = []Span{}
		normalized = cp
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(normalized); err != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("failed to encode score: %v", err))
	}
	return buf.Bytes(), nil
}

// DecodeJSON parses raw .jiwa.json v1.0 or v2.0 bytes, transparently upgrading v1.0 to v2.0
// while preserving 100% of original NodeIDs, NextID, pitches, and rational durations.
func DecodeJSON(raw []byte) (*Score, error) {
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil, NewDomainError(ErrInvalidScore, "empty score JSON input")
	}
	var s Score
	if err := json.Unmarshal(raw, &s); err != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("malformed score JSON: %v", err))
	}
	switch s.SchemaVersion {
	case "1.0":
		s.SchemaVersion = "2.0"
		for i := range s.Parts {
			if s.Parts[i].Role == "" {
				s.Parts[i].Role = RoleMelody
			}
			if s.Parts[i].ShortName == "" {
				s.Parts[i].ShortName = "Mel"
			}
		}
		if s.Spans == nil {
			s.Spans = []Span{}
		}
	case "2.0":
		if s.Spans == nil {
			s.Spans = []Span{}
		}
	default:
		return nil, NewDomainError(ErrSchemaVersion, fmt.Sprintf("unsupported schemaVersion %q; expected \"1.0\" or \"2.0\"", s.SchemaVersion))
	}
	if err := s.Validate(); err != nil {
		return nil, err
	}
	return &s, nil
}
