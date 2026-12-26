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

func resolveDslPitch(s *score.Score, pIdx, sIdx, mIdx, vIdx int, offset measure.Fraction, tok string) (note.Pitch, bool) {
	if tok == "" {
		return note.Pitch{}, false
	}
	key := s.ActivePartKeySignature(pIdx, mIdx)
	if tok[0] >= '1' && tok[0] <= '7' {
		deg := int(tok[0] - '1')
		rest := tok[1:]
		alter := 0
		for len(rest) > 0 && (rest[0] == '#' || rest[0] == 'b') {
			if rest[0] == '#' {
				alter++
			} else {
				alter--
			}
			rest = rest[1:]
		}
		octShift := 0
		for len(rest) > 0 {
			switch rest[0] {
			case '\'':
				octShift++
			case ',':
				octShift--
			default:
				return note.Pitch{}, false
			}
			rest = rest[1:]
		}
		tonicStep := tonicStepForFifths(key.Fifths, key.Mode)
		steps := []note.PitchStep{note.StepC, note.StepD, note.StepE, note.StepF, note.StepG, note.StepA, note.StepB}
		tonicIdx := 0
		for i, st := range steps {
			if st == tonicStep {
				tonicIdx = i
				break
			}
		}
		targetStep := steps[(tonicIdx+deg)%7]
		baseOct := s.Parts[pIdx].Staves[sIdx].DefaultOctave() + octShift
		diatonicAlter := key.DiatonicAlter(targetStep) + alter
		if diatonicAlter < -2 || diatonicAlter > 2 {
			return note.Pitch{}, false
		}
		p := note.Pitch{Step: targetStep, Alter: diatonicAlter, Octave: baseOct}
		if p.Validate() != nil {
			return note.Pitch{}, false
		}
		return p, true
	}

	upper := unicode.ToUpper(rune(tok[0]))
	step := note.PitchStep(upper)
	if upper < 'A' || upper > 'G' {
		return note.Pitch{}, false
	}
	rest := tok[1:]
	hasExplicitAlter := false
	explicitAlter := 0
	if len(rest) > 0 {
		switch rest[0] {
		case '#':
			explicitAlter = 1
			hasExplicitAlter = true
			rest = rest[1:]
		case 'b':
			explicitAlter = -1
			hasExplicitAlter = true
			rest = rest[1:]
		case 'n':
			explicitAlter = 0
			hasExplicitAlter = true
			rest = rest[1:]
		}
	}
	if len(rest) > 0 {
		oct, err := strconv.Atoi(rest)
		if err != nil {
			return note.Pitch{}, false
		}
		alter := key.DiatonicAlter(step)
		if hasExplicitAlter {
			alter = explicitAlter
		}
		p := note.Pitch{Step: step, Alter: alter, Octave: oct}
		if p.Validate() != nil {
			return note.Pitch{}, false
		}
		return p, true
	}

	p := s.ResolveNearestOctaveForVoice(pIdx, sIdx, mIdx, vIdx, offset, step)
	if hasExplicitAlter {
		p.Alter = explicitAlter
	}
	if p.Validate() != nil {
		return note.Pitch{}, false
	}
	return p, true
}

func tonicStepForFifths(fifths int, mode string) note.PitchStep {
	majorSteps := map[int]note.PitchStep{
		-7: note.StepC, -6: note.StepG, -5: note.StepD, -4: note.StepA, -3: note.StepE, -2: note.StepB, -1: note.StepF,
		0: note.StepC, 1: note.StepG, 2: note.StepD, 3: note.StepA, 4: note.StepE, 5: note.StepB, 6: note.StepF, 7: note.StepC,
	}
	minorSteps := map[int]note.PitchStep{
		-7: note.StepA, -6: note.StepE, -5: note.StepB, -4: note.StepF, -3: note.StepC, -2: note.StepG, -1: note.StepD,
		0: note.StepA, 1: note.StepE, 2: note.StepB, 3: note.StepF, 4: note.StepC, 5: note.StepG, 6: note.StepD, 7: note.StepA,
	}
	if mode == "minor" {
		return minorSteps[fifths]
	}
	return majorSteps[fifths]
}

func parseLyricStrip(s *score.Score, pIdx, sIdx, mIdx, vIdx int, startOffset measure.Fraction, input string) (score.BatchCommand, error) {
	colOffset := 1
	trimmed := strings.TrimLeftFunc(input, unicode.IsSpace)
	colOffset += len(input) - len(trimmed)
	if strings.HasPrefix(trimmed, "L:") || strings.HasPrefix(trimmed, "l:") {
		trimmed = trimmed[2:]
		colOffset += 2
	}
	words := scanTokens(trimmed)
	if len(words) == 0 {
		return score.BatchCommand{}, &SyntaxError{Column: colOffset, Token: "", Message: "empty lyric strip"}
	}

	tieStops := s.TiedContinuationIDs()
	var targets []note.Event
	for mi := mIdx; mi < len(s.Parts[pIdx].Staves[sIdx].Measures); mi++ {
		m := s.Parts[pIdx].Staves[sIdx].Measures[mi]
		if vIdx >= len(m.Voices) {
			continue
		}
		pos := measure.Fraction{Num: 0, Den: 1}
		for _, ev := range m.Voices[vIdx].Events {
			if (mi > mIdx || pos.Cmp(startOffset) >= 0) && ev.IsPitched() && !ev.IsGrace() && !tieStops[ev.EventID] {
				targets = append(targets, ev)
			}
			pos, _ = pos.Add(ev.Duration)
		}
	}

	type lyricAssign struct {
		skip bool
		txt  string
		syl  note.SyllabicKind
	}
	var seq []lyricAssign
	for _, w := range words {
		if w.raw == "." || w.raw == "_" {
			seq = append(seq, lyricAssign{skip: true})
			continue
		}
		parts := strings.Split(w.raw, "-")
		if len(parts) == 1 {
			seq = append(seq, lyricAssign{txt: parts[0], syl: note.SyllabicSingle})
			continue
		}
		for idx, part := range parts {
			if part == "" {
				continue
			}
			var syl note.SyllabicKind
			switch {
			case idx == 0:
				syl = note.SyllabicBegin
			case idx == len(parts)-1:
				syl = note.SyllabicEnd
			default:
				syl = note.SyllabicMiddle
			}
			seq = append(seq, lyricAssign{txt: part, syl: syl})
		}
	}

	if len(seq) > len(targets) {
		return score.BatchCommand{}, &SyntaxError{Column: colOffset, Token: trimmed, Message: fmt.Sprintf("lyric syllables (%d) exceed available notes (%d)", len(seq), len(targets))}
	}

	var cmds []score.Command
	for i, item := range seq {
		if item.skip {
			continue
		}
		ev := targets[i]
		var nextLyrics []note.Lyric
		for _, existing := range ev.Lyrics {
			if existing.Verse != 1 {
				nextLyrics = append(nextLyrics, existing)
			}
		}
		nextLyrics = append(nextLyrics, note.Lyric{Verse: 1, Text: item.txt, Syllabic: item.syl})
		cmds = append(cmds, score.SetEventLyricsCommand{
			EventID: score.NodeID(ev.EventID),
			Lyrics:  nextLyrics,
		})
	}
	if len(cmds) == 0 {
		return score.BatchCommand{}, &SyntaxError{Column: colOffset, Token: trimmed, Message: "no lyric assignments produced"}
	}
	return score.BatchCommand{Commands: cmds, Label: "Lyric strip"}, nil
}
