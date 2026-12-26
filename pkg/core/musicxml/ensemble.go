package musicxml

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"strings"
	"unicode"

	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// partPreScan captures bar-1 structural metadata used by role classification and concert-key resolution.
type partPreScan struct {
	xmlStaffCount int
	clefs         []string
	primaryClef   string
	transpose     *score.PartTransposition
}

func (ps partPreScan) fifthsDelta() int {
	if ps.transpose == nil {
		return 0
	}
	return ps.transpose.FifthsDelta()
}

func (ps partPreScan) writtenKey(concert note.KeySignature) note.KeySignature {
	if ps.transpose == nil {
		return concert
	}
	return ps.transpose.WrittenKeySignature(concert)
}

func preScanPart(xp xmlPart) partPreScan {
	scan := partPreScan{
		xmlStaffCount: 1,
		clefs:         []string{"", ""},
	}
	if len(xp.Measures) == 0 {
		return scan
	}
	dec := transposeDecoder{}
	for _, item := range xp.Measures[0].Items {
		if item.XMLName.Local != "attributes" {
			continue
		}
		var attrs xmlAttributes
		if xml.Unmarshal(wrapXML("attributes", item.Inner), &attrs) != nil {
			continue
		}
		if attrs.Staves != nil && *attrs.Staves >= 2 {
			scan.xmlStaffCount = 2
		}
		for _, cl := range attrs.Clefs {
			idx := cl.Number - 1
			if idx < 0 {
				idx = 0
			}
			if idx < len(scan.clefs) {
				scan.clefs[idx] = decodeXMLClef(cl)
			}
		}
		if attrs.Transpose != nil {
			if tr, ok := dec.decode(attrs.Transpose); ok {
				scan.transpose = tr
			}
		}
	}
	scan.primaryClef = scan.clefs[0]
	return scan
}

// partRoleClassifier implements the 4-tier multi-signal instrument role classifier.
type partRoleClassifier struct{}

func (c partRoleClassifier) classify(meta xmlScorePart, scan partPreScan) score.PartRole {
	if role, ok := c.matchTier1Name(meta.PartName, meta.PartAbbrev); ok {
		return role
	}
	if role, ok := c.matchTier2Instrument(meta, scan); ok {
		return role
	}
	if role, ok := c.matchTier3MIDI(meta, scan); ok {
		return role
	}
	if scan.xmlStaffCount == 2 {
		return score.RolePiano
	}
	return score.RoleMelody
}

func (c partRoleClassifier) matchTier1Name(name, abbr string) (score.PartRole, bool) {
	parts := make([]string, 0, 2)
	if !isGenericPartLabel(name) {
		parts = append(parts, name)
	}
	if !isGenericPartLabel(abbr) {
		parts = append(parts, abbr)
	}
	if len(parts) == 0 {
		return "", false
	}
	return matchRoleKeywords(strings.Join(parts, " "), true)
}

func (c partRoleClassifier) matchTier2Instrument(meta xmlScorePart, scan partPreScan) (score.PartRole, bool) {
	allowPiano := scan.xmlStaffCount == 2
	for _, si := range meta.ScoreInstruments {
		if role, ok := matchSoundID(si.InstrumentSound, scan); ok {
			return role, true
		}
	}
	for _, si := range meta.ScoreInstruments {
		if isGenericPartLabel(si.InstrumentName) {
			continue
		}
		lower := strings.ToLower(strings.TrimSpace(si.InstrumentName))
		if strings.Contains(lower, "choir") || strings.Contains(lower, "voice") || strings.Contains(lower, "vocal") {
			return clefDisambiguatedVocal(scan.primaryClef), true
		}
		if strings.Contains(lower, "string ensemble") || strings.Contains(lower, "strings") {
			return clefDisambiguatedString(scan.primaryClef), true
		}
		if role, ok := matchRoleKeywords(si.InstrumentName, allowPiano); ok {
			return role, true
		}
	}
	return "", false
}

func (c partRoleClassifier) matchTier3MIDI(meta xmlScorePart, scan partPreScan) (score.PartRole, bool) {
	prog := 0
	for _, mi := range meta.MidiInstruments {
		if mi.MidiProgram > 0 {
			prog = mi.MidiProgram
			break
		}
	}
	if prog == 0 {
		return "", false
	}
	switch {
	case prog >= 1 && prog <= 8:
		if scan.xmlStaffCount == 2 {
			return score.RolePiano, true
		}
		return "", false
	case prog >= 17 && prog <= 21:
		return score.RoleOrgan, true
	case prog == 41:
		return score.RoleViolin, true
	case prog == 42:
		return score.RoleViola, true
	case prog == 43:
		return score.RoleCello, true
	case prog >= 49 && prog <= 52:
		return clefDisambiguatedString(scan.primaryClef), true
	case prog >= 53 && prog <= 55:
		return clefDisambiguatedVocal(scan.primaryClef), true
	case prog == 61:
		return score.RoleHorn, true
	case prog == 72:
		return score.RoleClarinet, true
	default:
		return "", false
	}
}

func isGenericPartLabel(raw string) bool {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" || s == "musicxml part" || s == "musicxml default" {
		return true
	}
	for _, prefix := range []string{"part ", "instrument "} {
		if strings.HasPrefix(s, prefix) {
			rest := strings.TrimSpace(strings.TrimPrefix(s, prefix))
			if isAllDigits(rest) {
				return true
			}
		}
	}
	return false
}

func isAllDigits(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if !unicode.IsDigit(r) {
			return false
		}
	}
	return true
}

func matchRoleKeywords(text string, allowPiano bool) (score.PartRole, bool) {
	n := strings.ToLower(strings.TrimSpace(text))
	if n == "" {
		return "", false
	}
	switch {
	case strings.Contains(n, "organ") || wordTokenPresent(n, "org"):
		return score.RoleOrgan, true
	case allowPiano && (strings.Contains(n, "piano") || wordTokenPresent(n, "pno")):
		return score.RolePiano, true
	case strings.Contains(n, "clarinet") || wordTokenPresent(n, "cl"):
		return score.RoleClarinet, true
	case strings.Contains(n, "horn") || wordTokenPresent(n, "hn"):
		return score.RoleHorn, true
	case strings.Contains(n, "violoncello") || strings.Contains(n, "cello") || wordTokenPresent(n, "vc"):
		return score.RoleCello, true
	case strings.Contains(n, "viola") || wordTokenPresent(n, "vla"):
		return score.RoleViola, true
	case strings.Contains(n, "violin") || wordTokenPresent(n, "vln"):
		return score.RoleViolin, true
	case strings.Contains(n, "soprano"):
		return score.RoleSoprano, true
	case strings.Contains(n, "alto"):
		return score.RoleAlto, true
	case strings.Contains(n, "tenor"):
		return score.RoleTenor, true
	case strings.Contains(n, "bass"):
		return score.RoleBass, true
	default:
		return "", false
	}
}

func matchSoundID(soundID string, scan partPreScan) (score.PartRole, bool) {
	s := strings.ToLower(strings.TrimSpace(soundID))
	if s == "" {
		return "", false
	}
	switch {
	case strings.HasPrefix(s, "keyboard.organ"):
		return score.RoleOrgan, true
	case strings.HasPrefix(s, "keyboard.piano"):
		if scan.xmlStaffCount == 2 {
			return score.RolePiano, true
		}
		return "", false
	case strings.HasPrefix(s, "wind.reed.clarinet"):
		return score.RoleClarinet, true
	case strings.HasPrefix(s, "brass.french-horn"):
		return score.RoleHorn, true
	case strings.HasPrefix(s, "strings.cello"):
		return score.RoleCello, true
	case strings.HasPrefix(s, "strings.viola"):
		return score.RoleViola, true
	case strings.HasPrefix(s, "strings.violin"):
		return score.RoleViolin, true
	case strings.HasPrefix(s, "strings.group") || strings.HasPrefix(s, "strings.ensemble"):
		return clefDisambiguatedString(scan.primaryClef), true
	case strings.HasPrefix(s, "voice.soprano"):
		return score.RoleSoprano, true
	case strings.HasPrefix(s, "voice.alto"):
		return score.RoleAlto, true
	case strings.HasPrefix(s, "voice.tenor"):
		return score.RoleTenor, true
	case strings.HasPrefix(s, "voice.bass"):
		return score.RoleBass, true
	case strings.HasPrefix(s, "voice."):
		return clefDisambiguatedVocal(scan.primaryClef), true
	default:
		return "", false
	}
}

func clefDisambiguatedString(clef string) score.PartRole {
	switch clef {
	case string(score.ClefAlto):
		return score.RoleViola
	case string(score.ClefBass), string(score.ClefTenor):
		return score.RoleCello
	default:
		return score.RoleViolin
	}
}

func clefDisambiguatedVocal(clef string) score.PartRole {
	switch clef {
	case string(score.ClefBass):
		return score.RoleBass
	case string(score.ClefTreble8vb), string(score.ClefTenor):
		return score.RoleTenor
	case string(score.ClefAlto):
		return score.RoleAlto
	default:
		return score.RoleSoprano
	}
}

func wordTokenPresent(lower, token string) bool {
	tokens := strings.FieldsFunc(lower, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	for _, tok := range tokens {
		if tok == token {
			return true
		}
	}
	return false
}

// transposeDecoder converts MusicXML <transpose> elements into normalized PartTransposition values.
type transposeDecoder struct{}

func (transposeDecoder) decode(xt *xmlTranspose) (*score.PartTransposition, bool) {
	if xt == nil {
		return nil, true
	}
	if xt.Diatonic == nil {
		octOverflow := xt.Chromatic / 12
		remChr := xt.Chromatic - octOverflow*12
		oct := xt.OctaveChange + octOverflow
		tr := score.NewPartTranspositionFromChromatic(remChr)
		if tr == nil {
			tr = &score.PartTransposition{OctaveChange: oct}
		} else {
			tr.OctaveChange += oct
		}
		tr = tr.Normalize()
		if tr != nil && tr.Validate() != nil {
			return nil, false
		}
		return tr, true
	}
	dia, chr, oct := *xt.Diatonic, xt.Chromatic, xt.OctaveChange
	for chr >= 12 {
		dia -= 7
		chr -= 12
		oct++
	}
	for chr <= -12 {
		dia += 7
		chr += 12
		oct--
	}
	tr := (&score.PartTransposition{
		Diatonic:     dia,
		Chromatic:    chr,
		OctaveChange: oct,
	}).Normalize()
	if tr != nil && tr.Validate() != nil {
		return nil, false
	}
	return tr, true
}

// concertKeyResolver populates MeasureMap key signatures using two-priority concert-key selection.
type concertKeyResolver struct{}

func (concertKeyResolver) resolveAll(s *score.Score, parts []xmlPart, scans []partPreScan) {
	barCount := len(s.MeasureMap)
	for mIdx := 0; mIdx < barCount; mIdx++ {
		if ks, ok := findFirstKeyForPriority(parts, scans, mIdx, false); ok {
			s.MeasureMap[mIdx].KeySignature = &ks
			continue
		}
		if ks, ok := findFirstKeyForPriority(parts, scans, mIdx, true); ok {
			s.MeasureMap[mIdx].KeySignature = &ks
		}
	}
}

func findFirstKeyForPriority(parts []xmlPart, scans []partPreScan, mIdx int, wantTransposing bool) (note.KeySignature, bool) {
	for pIdx, xp := range parts {
		isTransposing := scans[pIdx].fifthsDelta() != 0
		if isTransposing != wantTransposing {
			continue
		}
		ks, ok := extractMeasureKey(xp, mIdx)
		if !ok {
			continue
		}
		if wantTransposing {
			ks = scans[pIdx].transpose.ConcertKeySignature(ks)
		}
		return ks, true
	}
	return note.KeySignature{}, false
}

func extractMeasureKey(xp xmlPart, mIdx int) (note.KeySignature, bool) {
	if mIdx >= len(xp.Measures) {
		return note.KeySignature{}, false
	}
	for _, item := range xp.Measures[mIdx].Items {
		if item.XMLName.Local != "attributes" {
			continue
		}
		var attrs xmlAttributes
		if xml.Unmarshal(wrapXML("attributes", item.Inner), &attrs) != nil || len(attrs.Keys) == 0 {
			continue
		}
		mode := strings.ToLower(strings.TrimSpace(attrs.Keys[0].Mode))
		if mode == "" {
			mode = "major"
		}
		ks := note.KeySignature{Fifths: attrs.Keys[0].Fifths, Mode: mode}
		if ks.Validate() == nil {
			return ks, true
		}
	}
	return note.KeySignature{}, false
}

// partInstrumentExporter writes MusicXML <score-instrument>, <midi-instrument>, and <transpose> tags.
type partInstrumentExporter struct{}

type exportInstrumentSpec struct {
	name    string
	sound   string
	program int
}

var exportInstrumentSpecs = map[score.PartRole]exportInstrumentSpec{
	score.RoleSoprano:  {name: "Soprano", sound: "voice.soprano", program: 53},
	score.RoleAlto:     {name: "Alto", sound: "voice.alto", program: 53},
	score.RoleTenor:    {name: "Tenor", sound: "voice.tenor", program: 53},
	score.RoleBass:     {name: "Bass", sound: "voice.bass", program: 53},
	score.RolePiano:    {name: "Piano", sound: "keyboard.piano", program: 1},
	score.RoleViolin:   {name: "Violin", sound: "strings.violin", program: 41},
	score.RoleViola:    {name: "Viola", sound: "strings.viola", program: 42},
	score.RoleCello:    {name: "Violoncello", sound: "strings.cello", program: 43},
	score.RoleClarinet: {name: "Clarinet", sound: "wind.reed.clarinet", program: 72},
	score.RoleHorn:     {name: "Horn", sound: "brass.french-horn", program: 61},
	score.RoleOrgan:    {name: "Organ", sound: "keyboard.organ", program: 20},
}

func (e partInstrumentExporter) writePartInstruments(buf *bytes.Buffer, pid string, p score.Part, customTimbres []score.CustomTimbrePreset) {
	instID := pid + "-I1"
	// Untimbred fast path: preserve legacy role specs verbatim.
	if p.Timbre == nil {
		spec, ok := exportInstrumentSpecs[p.Role]
		if !ok {
			return
		}
		e.writeInstrumentElements(buf, instID, spec.name, spec.sound, spec.program)
		return
	}
	resolved, err := score.ResolvePartTimbre(p, customTimbres)
	if spec, ok := exportInstrumentSpecs[p.Role]; ok {
		program := spec.program
		if err == nil {
			program = resolved.MIDIProgram
		}
		e.writeInstrumentElements(buf, instID, spec.name, spec.sound, program)
		return
	}
	// RoleMelody with explicit timbre omits <instrument-sound> to avoid role clobber.
	if err != nil {
		return
	}
	e.writeInstrumentElements(buf, instID, "Melody", "", resolved.MIDIProgram)
}

func (partInstrumentExporter) writeInstrumentElements(buf *bytes.Buffer, instID, name, sound string, program int) {
	fmt.Fprintf(buf, "      <score-instrument id=\"%s\">\n", instID)
	fmt.Fprintf(buf, "        <instrument-name>%s</instrument-name>\n", name)
	if sound != "" {
		fmt.Fprintf(buf, "        <instrument-sound>%s</instrument-sound>\n", sound)
	}
	buf.WriteString("      </score-instrument>\n")
	fmt.Fprintf(buf, "      <midi-instrument id=\"%s\">\n", instID)
	buf.WriteString("        <midi-channel>1</midi-channel>\n")
	fmt.Fprintf(buf, "        <midi-program>%d</midi-program>\n", program)
	buf.WriteString("      </midi-instrument>\n")
}

func (partInstrumentExporter) writeTranspose(buf *bytes.Buffer, tr *score.PartTransposition) {
	if tr == nil {
		return
	}
	fmt.Fprintf(buf, "        <transpose><diatonic>%d</diatonic><chromatic>%d</chromatic>", tr.Diatonic, tr.Chromatic)
	if tr.OctaveChange != 0 {
		fmt.Fprintf(buf, "<octave-change>%d</octave-change>", tr.OctaveChange)
	}
	buf.WriteString("</transpose>\n")
}
