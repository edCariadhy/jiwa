// Package dsl compiles pure-Go Note-DSL and L: Lyric Strip strings into atomic BatchCommands.
package dsl

import (
	"fmt"
	"strconv"
	"strings"
	"unicode"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// ParseRequest specifies strip text, mode ("auto"|"note"|"lyric"), and cursor anchor.
type ParseRequest struct {
	Input     string           `json:"input"`
	Mode      string           `json:"mode"`
	StaffID   score.NodeID     `json:"staffId"`
	MeasureID score.NodeID     `json:"measureId"`
	VoiceID   score.NodeID     `json:"voiceId"`
	Offset    measure.Fraction `json:"offset"`
}

// SyntaxError reports exact 1-based column and offending token on DSL parse failure.
type SyntaxError struct {
	Column  int    `json:"column"`
	Token   string `json:"token"`
	Message string `json:"message"`
}

// Error implements the standard error interface.
func (e *SyntaxError) Error() string {
	if e == nil {
		return ""
	}
	return fmt.Sprintf("DSL syntax error at column %d (%q): %s", e.Column, e.Token, e.Message)
}

// Parser defines the 1-method pure DSL compilation port (<= 4 methods).
type Parser interface {
	Parse(s *score.Score, req ParseRequest) (score.BatchCommand, error)
}

// DslParser implements Parser for Note-DSL and L: Lyric Strip inputs.
type DslParser struct{}

type tokenSpan struct {
	col int // 1-based byte/rune column in input
	raw string
}

// Parse compiles req.Input into 1 atomic score.BatchCommand with zero AST mutation on error.
func (DslParser) Parse(s *score.Score, req ParseRequest) (score.BatchCommand, error) {
	if s == nil {
		return score.BatchCommand{}, score.NewDomainError(score.ErrInvalidScore, "score is nil")
	}
	pIdx, sIdx, mIdx, vIdx, ok := s.FindVoiceLocation(req.VoiceID)
	if !ok {
		return score.BatchCommand{}, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("voice %s not found", req.VoiceID))
	}
	if req.StaffID != "" && s.Parts[pIdx].Staves[sIdx].StaffID != req.StaffID {
		return score.BatchCommand{}, score.NewDomainError(score.ErrInvalidTarget, "staffId does not match voiceId")
	}
	if req.MeasureID != "" && s.MeasureMap[mIdx].MeasureID != req.MeasureID {
		return score.BatchCommand{}, score.NewDomainError(score.ErrInvalidTarget, "measureId does not match voiceId")
	}
	if err := req.Offset.Validate(); err != nil || req.Offset.Num < 0 {
		return score.BatchCommand{}, score.NewDomainError(score.ErrInvalidDuration, "invalid DSL cursor offset")
	}

	mode := strings.ToLower(strings.TrimSpace(req.Mode))
	trimmed := strings.TrimSpace(req.Input)
	isLyric := mode == "lyric" || ((mode == "" || mode == "auto") && (strings.HasPrefix(trimmed, "L:") || strings.HasPrefix(trimmed, "l:")))
	if isLyric {
		return parseLyricStrip(s, pIdx, sIdx, mIdx, vIdx, req.Offset, req.Input)
	}
	return parseNoteDSL(s, pIdx, sIdx, mIdx, vIdx, req.Offset, req.Input)
}

func scanTokens(input string) []tokenSpan {
	var out []tokenSpan
	i := 0
	for i < len(input) {
		for i < len(input) && unicode.IsSpace(rune(input[i])) {
			i++
		}
		if i >= len(input) {
			break
		}
		start := i
		for i < len(input) && !unicode.IsSpace(rune(input[i])) {
			i++
		}
		out = append(out, tokenSpan{col: start + 1, raw: input[start:i]})
	}
	return out
}

func parseNoteDSL(s *score.Score, pIdx, sIdx, mIdx, vIdx int, startOffset measure.Fraction, input string) (score.BatchCommand, error) {
	tokens := scanTokens(input)
	if len(tokens) == 0 {
		return score.BatchCommand{}, &SyntaxError{Column: 1, Token: "", Message: "empty DSL input"}
	}

	shadow := s.Clone()
	curMIdx := mIdx
	curOffset := startOffset
	stickyDur := measure.MustFraction(1, 4)
	pendingDyn := score.DynamicLevel("")
	tieFromPrev := false
	var prevNoteID score.NodeID
	var cmds []score.Command

	ensureBarExists := func(targetIdx int) {
		for targetIdx >= len(shadow.MeasureMap) {
			appCmd := score.AppendMeasureCommand{}
			next, _, _, _, _, err := shadow.Apply(appCmd)
			if err != nil {
				break
			}
			shadow = next
			cmds = append(cmds, appCmd)
		}
	}

	ensureVoiceExists := func(barIdx int) score.NodeID {
		m := shadow.Parts[pIdx].Staves[sIdx].Measures[barIdx]
		for len(m.Voices) <= vIdx {
			avCmd := score.AddVoiceCommand{
				StaffID:   shadow.Parts[pIdx].Staves[sIdx].StaffID,
				MeasureID: m.MeasureID,
			}
			next, _, _, _, _, err := shadow.Apply(avCmd)
			if err != nil {
				break
			}
			shadow = next
			cmds = append(cmds, avCmd)
			m = shadow.Parts[pIdx].Staves[sIdx].Measures[barIdx]
		}
		return score.NodeID(m.Voices[vIdx].VoiceID)
	}

	for _, tok := range tokens {
		raw := tok.raw
		if raw == "|" {
			curMIdx++
			curOffset = measure.Fraction{Num: 0, Den: 1}
			tieFromPrev = false
			continue
		}
		if strings.HasPrefix(raw, "@") {
			lvl := score.DynamicLevel(strings.ToLower(raw[1:]))
			if !lvl.IsValid() {
				return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: fmt.Sprintf("unknown dynamic %q", raw)}
			}
			pendingDyn = lvl
			continue
		}

		// Split trailing ~
		tieOut := false
		body := raw
		if strings.HasSuffix(body, "~") {
			tieOut = true
			body = strings.TrimSuffix(body, "~")
			if body == "" {
				return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: "dangling tie marker"}
			}
		}

		// Split pitch/rest and optional :duration
		head := body
		dur := stickyDur
		if colonIdx := strings.IndexByte(body, ':'); colonIdx >= 0 {
			head = body[:colonIdx]
			durStr := body[colonIdx+1:]
			parsedDur, ok := parseDslDuration(durStr)
			if !ok {
				return score.BatchCommand{}, &SyntaxError{Column: tok.col + colonIdx + 1, Token: raw, Message: fmt.Sprintf("invalid duration %q", durStr)}
			}
			dur = parsedDur
			stickyDur = parsedDur
		}

		ensureBarExists(curMIdx)
		if curOffset.Cmp(shadow.EffectiveCapacity(curMIdx)) >= 0 {
			curMIdx++
			curOffset = measure.Fraction{Num: 0, Den: 1}
			ensureBarExists(curMIdx)
		}

		staffID := shadow.Parts[pIdx].Staves[sIdx].StaffID
		mID := shadow.MeasureMap[curMIdx].MeasureID
		vID := ensureVoiceExists(curMIdx)

		if head == "r" || head == "R" {
			if tieOut {
				return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: "cannot tie a rest"}
			}
			putCmd := score.PutEventCommand{
				PartID:    shadow.Parts[pIdx].PartID,
				StaffID:   staffID,
				MeasureID: mID,
				VoiceID:   vID,
				Offset:    curOffset,
				Kind:      note.KindRest,
				Duration:  dur,
			}
			next, _, _, _, _, err := shadow.Apply(putCmd)
			if err != nil {
				return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: err.Error()}
			}
			shadow = next
			cmds = append(cmds, putCmd)
			curOffset, _ = curOffset.Add(dur)
			tieFromPrev = false
			prevNoteID = ""
			continue
		}

		resolvedPitch, ok := resolveDslPitch(shadow, pIdx, sIdx, curMIdx, vIdx, curOffset, head)
		if !ok {
			return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: fmt.Sprintf("invalid pitch token %q", head)}
		}

		putCmd := score.PutEventCommand{
			PartID:    shadow.Parts[pIdx].PartID,
			StaffID:   staffID,
			MeasureID: mID,
			VoiceID:   vID,
			Offset:    curOffset,
			Kind:      note.KindNote,
			Duration:  dur,
			Pitch:     &resolvedPitch,
			AutoTie:   true,
		}
		next, _, _, createdID, _, err := shadow.Apply(putCmd)
		if err != nil {
			return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: err.Error()}
		}
		shadow = next
		cmds = append(cmds, putCmd)

		if pendingDyn != "" {
			dynCmd := score.AddSpanCommand{
				Span: score.Span{Kind: score.SpanDynamic, StaffID: staffID, StartEventID: score.NodeID(createdID), Level: pendingDyn},
			}
			nextDyn, _, _, _, _, err := shadow.Apply(dynCmd)
			if err != nil {
				return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: err.Error()}
			}
			shadow = nextDyn
			cmds = append(cmds, dynCmd)
			pendingDyn = ""
		}

		if tieFromPrev && prevNoteID != "" {
			tieCmd := score.AddSpanCommand{
				Span: score.Span{Kind: score.SpanTie, StaffID: staffID, VoiceSlot: vIdx, StartEventID: prevNoteID, EndEventID: score.NodeID(createdID)},
			}
			nextTie, _, _, _, _, err := shadow.Apply(tieCmd)
			if err != nil {
				return score.BatchCommand{}, &SyntaxError{Column: tok.col, Token: raw, Message: err.Error()}
			}
			shadow = nextTie
			cmds = append(cmds, tieCmd)
		}

		// Advance cursor accurately even across AutoTie bar splits.
		advanceCursor(shadow, pIdx, sIdx, vIdx, &curMIdx, &curOffset, dur)
		tieFromPrev = tieOut
		prevNoteID = score.NodeID(createdID)
		// If AutoTie split across bars, follow tail tie segment for explicit ~ chaining.
		for {
			progressed := false
			for _, sp := range shadow.Spans {
				if sp.Kind == score.SpanTie && sp.StartEventID == prevNoteID {
					prevNoteID = sp.EndEventID
					progressed = true
					break
				}
			}
			if !progressed {
				break
			}
		}
	}

	if len(cmds) == 0 {
		return score.BatchCommand{}, &SyntaxError{Column: 1, Token: "", Message: "no DSL mutations produced"}
	}
	return score.BatchCommand{Commands: cmds, Label: "DSL input"}, nil
}

func advanceCursor(shadow *score.Score, pIdx, sIdx, vIdx int, curMIdx *int, curOffset *measure.Fraction, dur measure.Fraction) {
	rem := dur
	for rem.IsPositive() && *curMIdx < len(shadow.MeasureMap) {
		cap := shadow.EffectiveCapacity(*curMIdx)
		avail, _ := cap.Sub(*curOffset)
		if rem.Cmp(avail) < 0 {
			*curOffset, _ = curOffset.Add(rem)
			return
		}
		rem, _ = rem.Sub(avail)
		*curMIdx++
		*curOffset = measure.Fraction{Num: 0, Den: 1}
	}
}

func parseDslDuration(s string) (measure.Fraction, bool) {
	if s == "" {
		return measure.Fraction{}, false
	}
	dots := 0
	for strings.HasSuffix(s, ".") {
		dots++
		s = strings.TrimSuffix(s, ".")
	}
	if dots > 2 || s == "" {
		return measure.Fraction{}, false
	}
	den, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		return measure.Fraction{}, false
	}
	switch den {
	case 1, 2, 4, 8, 16, 32:
	default:
		return measure.Fraction{}, false
	}
	base := measure.MustFraction(1, den)
	switch dots {
	case 0:
		return base, true
	case 1:
		f, err := base.Mul(measure.MustFraction(3, 2))
		return f, err == nil
	case 2:
		f, err := base.Mul(measure.MustFraction(7, 4))
		return f, err == nil
	}
	return measure.Fraction{}, false
}
