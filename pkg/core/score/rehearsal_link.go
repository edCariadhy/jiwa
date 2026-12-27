package score

import (
	"bytes"
	"compress/flate"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"strconv"
	"strings"
)

const (
	// MaxRehearsalHashChars caps the full #s=... URL hash length.
	MaxRehearsalHashChars = 4096
	// MaxDecompressBytes enforces the 256 KB zip-bomb inflation ceiling.
	MaxDecompressBytes = 262144
)

// LinkCodec defines pure rehearsal-link encoding/decoding (<= 2 methods).
type LinkCodec interface {
	Encode(s *Score, params RehearsalLinkParams) (RehearsalLinkEncodeResult, error)
	Decode(hash string) (RehearsalLinkDecodeResult, error)
}

// RehearsalLoop specifies an inclusive 1-based measure loop range.
type RehearsalLoop struct {
	StartBar int `json:"startBar"`
	EndBar   int `json:"endBar"`
}

// RehearsalLinkParams configures rehearsal hydration mode, focus, loop, and integer rateBps.
type RehearsalLinkParams struct {
	Mode    string         `json:"mode"`
	Focus   string         `json:"focus"`
	Loop    *RehearsalLoop `json:"loop,omitempty"`
	RateBps int            `json:"-"` // Basis points [5000..12500] representing rate [0.5..1.25] without float64
}

// MarshalJSON emits rate as a JSON number (e.g. 0.8) when RateBps > 0.
func (p RehearsalLinkParams) MarshalJSON() ([]byte, error) {
	type alias struct {
		Mode  string          `json:"mode"`
		Focus string          `json:"focus"`
		Loop  *RehearsalLoop  `json:"loop,omitempty"`
		Rate  json.RawMessage `json:"rate,omitempty"`
	}
	a := alias{Mode: p.Mode, Focus: p.Focus, Loop: p.Loop}
	if p.RateBps > 0 {
		a.Rate = json.RawMessage(formatBpsDecimal(p.RateBps))
	}
	return json.Marshal(a)
}

// UnmarshalJSON parses rate JSON number cleanly into integer RateBps without float64.
func (p *RehearsalLinkParams) UnmarshalJSON(data []byte) error {
	var raw struct {
		Mode  string          `json:"mode"`
		Focus string          `json:"focus"`
		Loop  *RehearsalLoop  `json:"loop,omitempty"`
		Rate  json.RawMessage `json:"rate,omitempty"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	p.Mode = raw.Mode
	p.Focus = raw.Focus
	p.Loop = raw.Loop
	p.RateBps = 0
	if len(raw.Rate) > 0 && string(raw.Rate) != "null" {
		bps, err := parseDecimalToBps(string(raw.Rate))
		if err != nil {
			return err
		}
		p.RateBps = bps
	}
	return nil
}

// Validate checks mode, focus, loop range against barCount, and rate bounds [5000..12500].
func (p RehearsalLinkParams) Validate(barCount int) error {
	if p.Mode != "" && p.Mode != "rehearse" {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("unsupported rehearsal mode %q", p.Mode))
	}
	if err := validateRehearsalFocus(p.Focus); err != nil {
		return err
	}
	if p.Loop != nil {
		if p.Loop.StartBar < 1 || p.Loop.EndBar < p.Loop.StartBar || (barCount > 0 && p.Loop.EndBar > barCount) {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid loop range %d-%d", p.Loop.StartBar, p.Loop.EndBar))
		}
	}
	if p.RateBps != 0 && (p.RateBps < 5000 || p.RateBps > 12500) {
		return NewDomainError(ErrInvalidTempo, fmt.Sprintf("rehearsal rateBps %d out of range [5000..12500]", p.RateBps))
	}
	return nil
}

func validateRehearsalFocus(focus string) error {
	switch focus {
	case "", "s", "a", "t", "b", "pno", "all",
		"s1", "s2", "a1", "a2", "t1", "t2", "b1", "b2":
		return nil
	}
	if strings.HasPrefix(focus, "part:") {
		target := NodeID(strings.TrimPrefix(focus, "part:"))
		if target.Prefix() == PrefixPart && target.Validate() == nil {
			return nil
		}
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid focus %q", focus))
	}
	if PartRole(focus).IsValid() {
		return nil
	}
	return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid focus %q", focus))
}

// RehearsalLinkEncodeResult captures encode output and char budget metrics.
type RehearsalLinkEncodeResult struct {
	Ok         bool         `json:"ok"`
	Hash       string       `json:"hash,omitempty"`
	CharLength int          `json:"charLength"`
	Error      *DomainError `json:"error,omitempty"`
}

// RehearsalLinkDecodeResult captures decoded score and rehearsal params.
type RehearsalLinkDecodeResult struct {
	Ok     bool                `json:"ok"`
	Score  *Score              `json:"score,omitempty"`
	Params RehearsalLinkParams `json:"params,omitempty"`
	Error  *DomainError        `json:"error,omitempty"`
}

// RehearsalLinkCodec implements LinkCodec for compact JW1 rehearsal URLs.
type RehearsalLinkCodec struct{}

// Encode serializes s into a compact flate-compressed #s=1.<b64>&... hash within 4096 chars.
func (RehearsalLinkCodec) Encode(s *Score, params RehearsalLinkParams) (RehearsalLinkEncodeResult, error) {
	if err := s.Validate(); err != nil {
		domErr := ToDomainError(err)
		return RehearsalLinkEncodeResult{Ok: false, Error: domErr}, domErr
	}
	if params.Mode == "" {
		params.Mode = "rehearse"
	}
	if params.Focus == "" {
		params.Focus = "all"
	}
	if err := params.Validate(len(s.MeasureMap)); err != nil {
		domErr := ToDomainError(err)
		return RehearsalLinkEncodeResult{Ok: false, Error: domErr}, domErr
	}

	jw1 := serializeJW1(s)
	var buf bytes.Buffer
	w, err := flate.NewWriter(&buf, flate.BestCompression)
	if err != nil {
		domErr := NewDomainError(ErrInvalidScore, err.Error())
		return RehearsalLinkEncodeResult{Ok: false, Error: domErr}, domErr
	}
	if _, err := w.Write([]byte(jw1)); err != nil {
		domErr := NewDomainError(ErrInvalidScore, err.Error())
		return RehearsalLinkEncodeResult{Ok: false, Error: domErr}, domErr
	}
	if err := w.Close(); err != nil {
		domErr := NewDomainError(ErrInvalidScore, err.Error())
		return RehearsalLinkEncodeResult{Ok: false, Error: domErr}, domErr
	}

	b64 := base64.RawURLEncoding.EncodeToString(buf.Bytes())
	var hb strings.Builder
	hb.WriteString("#s=1.")
	hb.WriteString(b64)
	hb.WriteString("&mode=")
	hb.WriteString(params.Mode)
	hb.WriteString("&focus=")
	hb.WriteString(params.Focus)
	if params.Loop != nil {
		fmt.Fprintf(&hb, "&loop=%d-%d", params.Loop.StartBar, params.Loop.EndBar)
	}
	if params.RateBps > 0 {
		hb.WriteString("&rate=")
		hb.WriteString(formatBpsDecimal(params.RateBps))
	}
	hash := hb.String()
	if len(hash) > MaxRehearsalHashChars {
		domErr := NewDomainError(ErrPayloadTooLarge, fmt.Sprintf("rehearsal link length %d exceeds %d chars", len(hash), MaxRehearsalHashChars))
		return RehearsalLinkEncodeResult{Ok: false, CharLength: len(hash), Error: domErr}, domErr
	}
	return RehearsalLinkEncodeResult{Ok: true, Hash: hash, CharLength: len(hash)}, nil
}

// Decode parses #s=1.<b64>&... enforcing the 256 KB inflate ceiling and full Score validation.
func (RehearsalLinkCodec) Decode(hash string) (RehearsalLinkDecodeResult, error) {
	trimmed := strings.TrimPrefix(strings.TrimSpace(hash), "#")
	if trimmed == "" {
		domErr := NewDomainError(ErrInvalidScore, "empty rehearsal link hash")
		return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
	}
	vals := parseHashQuery(trimmed)
	rawS := vals["s"]
	if !strings.HasPrefix(rawS, "1.") {
		domErr := NewDomainError(ErrSchemaVersion, "unsupported rehearsal link version prefix")
		return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
	}
	payloadB64 := strings.TrimPrefix(rawS, "1.")
	compressed, err := base64.RawURLEncoding.DecodeString(payloadB64)
	if err != nil {
		domErr := NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid rehearsal base64url payload: %v", err))
		return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
	}

	fr := flate.NewReader(bytes.NewReader(compressed))
	defer fr.Close()
	limited := io.LimitReader(fr, MaxDecompressBytes+1)
	plain, err := io.ReadAll(limited)
	if err != nil {
		domErr := NewDomainError(ErrInvalidScore, fmt.Sprintf("failed to inflate rehearsal payload: %v", err))
		return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
	}
	if len(plain) > MaxDecompressBytes {
		domErr := NewDomainError(ErrPayloadTooLarge, fmt.Sprintf("decompressed rehearsal payload exceeds %d bytes", MaxDecompressBytes))
		return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
	}

	s, err := parseJW1(string(plain))
	if err != nil {
		domErr := ToDomainError(err)
		return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
	}

	params := RehearsalLinkParams{
		Mode:  vals["mode"],
		Focus: vals["focus"],
	}
	if params.Mode == "" {
		params.Mode = "rehearse"
	}
	if params.Focus == "" {
		params.Focus = "all"
	}
	if lp := vals["loop"]; lp != "" {
		parts := strings.Split(lp, "-")
		if len(parts) != 2 {
			domErr := NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid loop parameter %q", lp))
			return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
		}
		sb, err1 := strconv.Atoi(parts[0])
		eb, err2 := strconv.Atoi(parts[1])
		if err1 != nil || err2 != nil {
			domErr := NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid loop parameter %q", lp))
			return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
		}
		params.Loop = &RehearsalLoop{StartBar: sb, EndBar: eb}
	}
	if rt := vals["rate"]; rt != "" {
		bps, err := parseDecimalToBps(rt)
		if err != nil {
			domErr := NewDomainError(ErrInvalidTempo, err.Error())
			return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
		}
		params.RateBps = bps
	}
	if err := params.Validate(len(s.MeasureMap)); err != nil {
		domErr := ToDomainError(err)
		return RehearsalLinkDecodeResult{Ok: false, Error: domErr}, domErr
	}
	return RehearsalLinkDecodeResult{Ok: true, Score: s, Params: params}, nil
}

func parseDecimalToBps(s string) (int, error) {
	s = strings.TrimSpace(s)
	if s == "" || s[0] == '-' {
		return 0, fmt.Errorf("invalid rate %q", s)
	}
	whole, frac, hasDot := strings.Cut(s, ".")
	w, err := strconv.Atoi(whole)
	if err != nil {
		return 0, fmt.Errorf("invalid rate %q", s)
	}
	bps := w * 10000
	if hasDot {
		for len(frac) < 4 {
			frac += "0"
		}
		if len(frac) > 4 {
			frac = frac[:4]
		}
		f, err := strconv.Atoi(frac)
		if err != nil {
			return 0, fmt.Errorf("invalid rate %q", s)
		}
		bps += f
	}
	return bps, nil
}

func formatBpsDecimal(bps int) string {
	whole := bps / 10000
	rem := bps % 10000
	if rem == 0 {
		return strconv.Itoa(whole)
	}
	frac := fmt.Sprintf("%04d", rem)
	frac = strings.TrimRight(frac, "0")
	return fmt.Sprintf("%d.%s", whole, frac)
}

func parseHashQuery(q string) map[string]string {
	out := make(map[string]string)
	for _, seg := range strings.Split(q, "&") {
		if seg == "" {
			continue
		}
		k, v, ok := strings.Cut(seg, "=")
		if !ok {
			continue
		}
		out[percentUnescape(k)] = percentUnescape(v)
	}
	return out
}

func percentEscape(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		isSafe := (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~'
		if isSafe {
			b.WriteByte(c)
		} else {
			fmt.Fprintf(&b, "%%%02X", c)
		}
	}
	return b.String()
}

func percentUnescape(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '+':
			b.WriteByte(' ')
		case '%':
			if i+2 < len(s) {
				if v, err := strconv.ParseUint(s[i+1:i+3], 16, 8); err == nil {
					b.WriteByte(byte(v))
					i += 2
					continue
				}
			}
			b.WriteByte('%')
		default:
			b.WriteByte(s[i])
		}
	}
	return b.String()
}
