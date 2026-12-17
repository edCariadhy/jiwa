package core

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
)

// CanonicalJSONCodec encodes and strictly validates .jiwa.json v1.0 documents.
type CanonicalJSONCodec struct{}

// EncodeScore validates s and returns deterministic 2-space indented canonical UTF-8 JSON.
func (CanonicalJSONCodec) EncodeScore(s *Score) ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(s); err != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("failed to encode score: %v", err))
	}
	return buf.Bytes(), nil
}

// DecodeScore parses raw .jiwa.json v1.0 bytes and enforces full ScoreInvariantSpec validation.
func (CanonicalJSONCodec) DecodeScore(raw []byte) (*Score, error) {
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil, NewDomainError(ErrInvalidScore, "empty score JSON input")
	}
	var score Score
	if err := json.Unmarshal(raw, &score); err != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("malformed score JSON: %v", err))
	}
	if err := score.Validate(); err != nil {
		return nil, err
	}
	return &score, nil
}

// MarshalCanonicalJSON is the shared canonical .jiwa.json encoder used by CLI and WASM.
func MarshalCanonicalJSON(s *Score) ([]byte, error) {
	return CanonicalJSONCodec{}.EncodeScore(s)
}
