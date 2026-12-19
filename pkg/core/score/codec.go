package score

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
)

// EncodeJSON validates s and returns deterministic 2-space indented canonical .jiwa.json v1.0.
func EncodeJSON(s *Score) ([]byte, error) {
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

// DecodeJSON parses raw .jiwa.json v1.0 bytes and enforces full Score.Validate invariants.
func DecodeJSON(raw []byte) (*Score, error) {
	if len(strings.TrimSpace(string(raw))) == 0 {
		return nil, NewDomainError(ErrInvalidScore, "empty score JSON input")
	}
	var s Score
	if err := json.Unmarshal(raw, &s); err != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("malformed score JSON: %v", err))
	}
	if err := s.Validate(); err != nil {
		return nil, err
	}
	return &s, nil
}
