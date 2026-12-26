package musicxml

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func exportMusicXML(s *score.Score) ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}

	divisions := computeExportDivisions(s)

	// Precompute event lookup and span lookup maps by (eventId, midi) / eventId.
	eventByID := make(map[score.NodeID]note.Event)
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						eventByID[score.NodeID(ev.EventID)] = ev
					}
				}
			}
		}
	}

	tieStartSet := make(map[tiePitchKey]bool)
	tieStopSet := make(map[tiePitchKey]bool)
	slurStarts := make(map[string][]int)
	slurEnds := make(map[string][]int)
	dynAtEvent := make(map[string]score.DynamicLevel)
	hpStarts := make(map[string]score.HairpinDirection)
	hpEnds := make(map[string]bool)

	nextSlurNum := 1
	for _, sp := range s.Spans {
		switch sp.Kind {
		case score.SpanTie:
			startEv, okS := eventByID[sp.StartEventID]
			endEv, okE := eventByID[sp.EndEventID]
			if !okS || !okE {
				continue
			}
			midi, ok := resolveImportTieMIDI(sp, startEv, endEv)
			if !ok {
				continue
			}
			tieStartSet[tiePitchKey{eventID: sp.StartEventID, midi: midi}] = true
			tieStopSet[tiePitchKey{eventID: sp.EndEventID, midi: midi}] = true
		case score.SpanSlur:
			num := nextSlurNum
			nextSlurNum++
			if nextSlurNum > 6 {
				nextSlurNum = 1
			}
			slurStarts[string(sp.StartEventID)] = append(slurStarts[string(sp.StartEventID)], num)
			slurEnds[string(sp.EndEventID)] = append(slurEnds[string(sp.EndEventID)], num)
		case score.SpanDynamic:
			dynAtEvent[string(sp.StartEventID)] = sp.Level
		case score.SpanHairpin:
			hpStarts[string(sp.StartEventID)] = sp.Direction
			hpEnds[string(sp.EndEventID)] = true
		}
	}

	var buf bytes.Buffer
	buf.WriteString(xml.Header)
	buf.WriteString("<score-partwise version=\"4.0\">\n")
	if s.Metadata.Title != "" {
		buf.WriteString("  <work><work-title>")
		_ = xml.EscapeText(&buf, []byte(s.Metadata.Title))
		buf.WriteString("</work-title></work>\n")
	}
	if s.Metadata.Composer != "" {
		buf.WriteString("  <identification><creator type=\"composer\">")
		_ = xml.EscapeText(&buf, []byte(s.Metadata.Composer))
		buf.WriteString("</creator></identification>\n")
	}

	buf.WriteString("  <part-list>\n")
	for i, p := range s.Parts {
		pid := fmt.Sprintf("P%d", i+1)
		fmt.Fprintf(&buf, "    <score-part id=\"%s\">\n", pid)
		buf.WriteString("      <part-name>")
		_ = xml.EscapeText(&buf, []byte(p.Name))
		buf.WriteString("</part-name>\n")
		if p.ShortName != "" {
			buf.WriteString("      <part-abbreviation>")
			_ = xml.EscapeText(&buf, []byte(p.ShortName))
			buf.WriteString("</part-abbreviation>\n")
		}
		buf.WriteString("    </score-part>\n")
	}
	buf.WriteString("  </part-list>\n")

	hasPickup := s.MeasureMap[0].IsPickup()
	barExp := newBarlineExporter(s.MeasureMap)
	for pIdx, p := range s.Parts {
		pid := fmt.Sprintf("P%d", pIdx+1)
		fmt.Fprintf(&buf, "  <part id=\"%s\">\n", pid)
		for mIdx, meta := range s.MeasureMap {
			mNum := mIdx + 1
			if hasPickup {
				mNum = mIdx
			}
			if meta.IsPickup() {
				fmt.Fprintf(&buf, "    <measure number=\"%d\" implicit=\"yes\">\n", mNum)
			} else {
				fmt.Fprintf(&buf, "    <measure number=\"%d\">\n", mNum)
			}
			barExp.writeLeftBarline(&buf, mIdx)
			if mIdx == 0 || meta.TimeSignature != nil || meta.KeySignature != nil {
				writeAttributes(&buf, s, p, mIdx, divisions)
			}
			if meta.Tempo != nil {
				fmt.Fprintf(&buf, "      <sound tempo=\"%d\"/>\n", meta.Tempo.BPM)
			}

			capUnits := safeDurationUnits(s.EffectiveCapacity(mIdx), divisions)
			for sIdx, st := range p.Staves {
				if sIdx > 0 {
					fmt.Fprintf(&buf, "      <backup><duration>%d</duration></backup>\n", capUnits)
				}
				m := st.Measures[mIdx]
				for vIdx, v := range m.Voices {
					if vIdx > 0 {
						fmt.Fprintf(&buf, "      <backup><duration>%d</duration></backup>\n", capUnits)
					}
					voiceNum := sIdx*score.MaxVoicesPerStaff + vIdx + 1
					multiStaff := len(p.Staves) > 1
					tBounds := computeTupletExportBounds(v.Events)
					for eIdx, ev := range v.Events {
						if lvl, ok := dynAtEvent[ev.EventID]; ok {
							writeDirectionXML(&buf, fmt.Sprintf("<dynamics><%s/></dynamics>", lvl), sIdx+1, multiStaff)
						}
						if dir, ok := hpStarts[ev.EventID]; ok {
							wType := "crescendo"
							if dir == score.HairpinDim {
								wType = "diminuendo"
							}
							writeDirectionXML(&buf, fmt.Sprintf(`<wedge type="%s" number="1"/>`, wType), sIdx+1, multiStaff)
						}

						writeNoteXML(&buf, ev, tBounds.boundsFor(eIdx), sIdx+1, voiceNum, multiStaff, divisions, tieStartSet, tieStopSet, slurStarts, slurEnds)

						if hpEnds[ev.EventID] {
							writeDirectionXML(&buf, `<wedge type="stop" number="1"/>`, sIdx+1, multiStaff)
						}
					}
				}
			}
			barExp.writeRightBarline(&buf, mIdx)
			buf.WriteString("    </measure>\n")
		}
		buf.WriteString("  </part>\n")
	}
	buf.WriteString("</score-partwise>\n")
	return buf.Bytes(), nil
}

func writeAttributes(buf *bytes.Buffer, s *score.Score, p score.Part, mIdx int, divisions int64) {
	buf.WriteString("      <attributes>\n")
	if mIdx == 0 {
		fmt.Fprintf(buf, "        <divisions>%d</divisions>\n", divisions)
	}
	if ks := s.MeasureMap[mIdx].KeySignature; ks != nil {
		fmt.Fprintf(buf, "        <key><fifths>%d</fifths><mode>%s</mode></key>\n", ks.Fifths, ks.Mode)
	}
	if ts := s.MeasureMap[mIdx].TimeSignature; ts != nil {
		fmt.Fprintf(buf, "        <time><beats>%d</beats><beat-type>%d</beat-type></time>\n", ts.Beats, ts.BeatType)
	}
	if mIdx == 0 {
		if len(p.Staves) > 1 {
			fmt.Fprintf(buf, "        <staves>%d</staves>\n", len(p.Staves))
		}
		for i, st := range p.Staves {
			sign, line, octChg := xmlClefAttrs(st.Clef)
			if len(p.Staves) > 1 {
				fmt.Fprintf(buf, "        <clef number=\"%d\"><sign>%s</sign><line>%d</line>", i+1, sign, line)
			} else {
				fmt.Fprintf(buf, "        <clef><sign>%s</sign><line>%d</line>", sign, line)
			}
			if octChg != 0 {
				fmt.Fprintf(buf, "<clef-octave-change>%d</clef-octave-change>", octChg)
			}
			buf.WriteString("</clef>\n")
		}
	}
	buf.WriteString("      </attributes>\n")
}

func writeDirectionXML(buf *bytes.Buffer, dirTypeBody string, staffNum int, multiStaff bool) {
	buf.WriteString("      <direction><direction-type>")
	buf.WriteString(dirTypeBody)
	buf.WriteString("</direction-type>")
	if multiStaff {
		fmt.Fprintf(buf, "<staff>%d</staff>", staffNum)
	}
	buf.WriteString("</direction>\n")
}

func allEventPitchesTied(ev note.Event, tieStops map[tiePitchKey]bool) bool {
	pitches := ev.AllPitches()
	if len(pitches) == 0 {
		return false
	}
	evID := score.NodeID(ev.EventID)
	for _, p := range pitches {
		if !tieStops[tiePitchKey{eventID: evID, midi: p.MIDI()}] {
			return false
		}
	}
	return true
}

func writeNoteXML(
	buf *bytes.Buffer,
	ev note.Event,
	tBound tupletBoundary,
	staffNum, voiceNum int,
	multiStaff bool,
	divisions int64,
	tieStarts, tieStops map[tiePitchKey]bool,
	slurStarts, slurEnds map[string][]int,
) {
	if ev.Grace != nil {
		writeGraceNoteXML(buf, ev, staffNum, voiceNum, multiStaff, slurStarts, slurEnds)
		return
	}
	notatedDur := ev.Duration
	if ev.Tuplet != nil {
		notatedDur = ev.Tuplet.WrittenDuration
	}
	hasTupletNotation := ev.Tuplet != nil && (tBound.isStart || tBound.isStop)
	if ev.IsRest() {
		buf.WriteString("      <note>\n")
		buf.WriteString("        <rest/>\n")
		fmt.Fprintf(buf, "        <duration>%d</duration>\n", safeDurationUnits(ev.Duration, divisions))
		fmt.Fprintf(buf, "        <voice>%d</voice>\n", voiceNum)
		if typeName, dots, ok := xmlDurationTypeWith64(notatedDur); ok {
			fmt.Fprintf(buf, "        <type>%s</type>\n", typeName)
			for d := 0; d < dots; d++ {
				buf.WriteString("        <dot/>\n")
			}
		}
		writeTimeModificationXML(buf, ev.Tuplet)
		if multiStaff {
			fmt.Fprintf(buf, "        <staff>%d</staff>\n", staffNum)
		}
		if ev.Fermata != nil || hasTupletNotation {
			buf.WriteString("        <notations>")
			writeTupletNotationsXML(buf, ev.Tuplet, tBound)
			if ev.Fermata != nil {
				writeFermataXML(buf, *ev.Fermata)
			}
			buf.WriteString("</notations>\n")
		}
		buf.WriteString("      </note>\n")
		return
	}

	evNodeID := score.NodeID(ev.EventID)
	durUnits := safeDurationUnits(ev.Duration, divisions)
	typeName, dots, hasType := xmlDurationTypeWith64(notatedDur)
	sStarts := slurStarts[ev.EventID]
	sEnds := slurEnds[ev.EventID]
	fullyTied := allEventPitchesTied(ev, tieStops)

	for i, p := range ev.AllPitches() {
		buf.WriteString("      <note>\n")
		if i > 0 {
			buf.WriteString("        <chord/>\n")
		}
		buf.WriteString("        <pitch>")
		fmt.Fprintf(buf, "<step>%s</step>", p.Step)
		if p.Alter != 0 {
			fmt.Fprintf(buf, "<alter>%d</alter>", p.Alter)
		}
		fmt.Fprintf(buf, "<octave>%d</octave>", p.Octave)
		buf.WriteString("</pitch>\n")
		fmt.Fprintf(buf, "        <duration>%d</duration>\n", durUnits)
		tKey := tiePitchKey{eventID: evNodeID, midi: p.MIDI()}
		tStart := tieStarts[tKey]
		tStop := tieStops[tKey]
		if tStop {
			buf.WriteString("        <tie type=\"stop\"/>\n")
		}
		if tStart {
			buf.WriteString("        <tie type=\"start\"/>\n")
		}
		fmt.Fprintf(buf, "        <voice>%d</voice>\n", voiceNum)
		if hasType {
			fmt.Fprintf(buf, "        <type>%s</type>\n", typeName)
			for d := 0; d < dots; d++ {
				buf.WriteString("        <dot/>\n")
			}
		}
		writeTimeModificationXML(buf, ev.Tuplet)
		if multiStaff {
			fmt.Fprintf(buf, "        <staff>%d</staff>\n", staffNum)
		}
		hasSlurs := i == 0 && (len(sStarts) > 0 || len(sEnds) > 0)
		hasExpr := i == 0 && hasExportExpressions(ev)
		hasTuplet := i == 0 && hasTupletNotation
		if tStart || tStop || hasSlurs || hasExpr || hasTuplet {
			buf.WriteString("        <notations>")
			if tStop {
				buf.WriteString("<tied type=\"stop\"/>")
			}
			if tStart {
				buf.WriteString("<tied type=\"start\"/>")
			}
			if i == 0 {
				writeTupletNotationsXML(buf, ev.Tuplet, tBound)
				for _, n := range sEnds {
					fmt.Fprintf(buf, "<slur type=\"stop\" number=\"%d\"/>", n)
				}
				for _, n := range sStarts {
					fmt.Fprintf(buf, "<slur type=\"start\" number=\"%d\"/>", n)
				}
				if hasExpr {
					writeEventExpressionXML(buf, ev)
				}
			}
			buf.WriteString("</notations>\n")
		}
		if i == 0 && !fullyTied {
			for _, l := range ev.Lyrics {
				fmt.Fprintf(buf, "        <lyric number=\"%d\"><syllabic>%s</syllabic><text>", l.Verse, l.Syllabic)
				_ = xml.EscapeText(buf, []byte(l.Text))
				buf.WriteString("</text></lyric>\n")
			}
		}
		buf.WriteString("      </note>\n")
	}
}

func xmlClefAttrs(clef string) (sign string, line int, octChg int) {
	switch clef {
	case "treble-8vb":
		return "G", 2, -1
	case "alto":
		return "C", 3, 0
	case "tenor":
		return "C", 4, 0
	case "bass":
		return "F", 4, 0
	default:
		return "G", 2, 0
	}
}

func xmlDurationType(f measure.Fraction) (string, int, bool) {
	den, dots, ok := f.DecomposeWestern()
	if !ok {
		return "", 0, false
	}
	names := map[int64]string{
		1: "whole", 2: "half", 4: "quarter", 8: "eighth", 16: "16th", 32: "32nd",
	}
	n, exists := names[den]
	return n, dots, exists
}

func computeExportDivisions(s *score.Score) int64 {
	div := int64(4)
	for _, p := range s.Parts {
		for _, st := range p.Staves {
			for _, m := range st.Measures {
				for _, v := range m.Voices {
					for _, ev := range v.Events {
						if ev.Grace != nil || ev.Duration.IsZero() || ev.Duration.Den <= 0 {
							continue
						}
						g := gcd64(ev.Duration.Den, 4)
						need := ev.Duration.Den / g
						if next, ok := safeLCM64(div, need, maxExportDivisions); ok {
							div = next
						}
					}
				}
			}
		}
	}
	return div
}

func durationUnits(d measure.Fraction, divisions int64) int64 {
	return (d.Num * 4 * divisions) / d.Den
}

func gcd64(a, b int64) int64 {
	for b != 0 {
		a, b = b, a%b
	}
	if a <= 0 {
		return 1
	}
	return a
}

func lcm64(a, b int64) int64 {
	if a <= 0 || b <= 0 {
		return 1
	}
	return (a / gcd64(a, b)) * b
}

func inferPartRole(name, abbr string) score.PartRole {
	n := strings.ToLower(strings.TrimSpace(name + " " + abbr))
	switch {
	case strings.Contains(n, "soprano"):
		return score.RoleSoprano
	case strings.Contains(n, "alto"):
		return score.RoleAlto
	case strings.Contains(n, "tenor"):
		return score.RoleTenor
	case strings.Contains(n, "bass"):
		return score.RoleBass
	case strings.Contains(n, "piano"):
		return score.RolePiano
	default:
		return score.RoleMelody
	}
}
