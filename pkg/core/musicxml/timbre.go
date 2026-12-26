package musicxml

import (
	"bytes"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	timbreFieldCustom     = "jiwa:timbre:custom"
	timbreFieldPartPrefix = "jiwa:timbre:part:"
)

// timbreMetadataCodec serializes and decodes score- and part-level timbre metadata
// inside MusicXML 4.0 <identification><miscellaneous>.
type timbreMetadataCodec struct{}

func (timbreMetadataCodec) hasTimbreMetadata(s *score.Score) bool {
	if s == nil {
		return false
	}
	if len(s.CustomTimbres) > 0 {
		return true
	}
	for _, p := range s.Parts {
		if p.Timbre != nil {
			return true
		}
	}
	return false
}

func (c timbreMetadataCodec) writeIdentification(buf *bytes.Buffer, s *score.Score) error {
	hasComposer := s.Metadata.Composer != ""
	hasTimbre := c.hasTimbreMetadata(s)
	if !hasComposer && !hasTimbre {
		return nil
	}
	if hasComposer && !hasTimbre {
		buf.WriteString("  <identification><creator type=\"composer\">")
		_ = xml.EscapeText(buf, []byte(s.Metadata.Composer))
		buf.WriteString("</creator></identification>\n")
		return nil
	}

	buf.WriteString("  <identification>\n")
	if hasComposer {
		buf.WriteString("    <creator type=\"composer\">")
		_ = xml.EscapeText(buf, []byte(s.Metadata.Composer))
		buf.WriteString("</creator>\n")
	}
	buf.WriteString("    <miscellaneous>\n")
	if len(s.CustomTimbres) > 0 {
		norm := make([]score.CustomTimbrePreset, len(s.CustomTimbres))
		for i, cp := range s.CustomTimbres {
			norm[i] = cp.Normalize()
		}
		raw, err := encodeCompactJSON(norm)
		if err != nil {
			return err
		}
		writeMiscField(buf, timbreFieldCustom, raw)
	}
	for i, p := range s.Parts {
		if p.Timbre == nil {
			continue
		}
		raw, err := encodeCompactJSON(p.Timbre.Normalize())
		if err != nil {
			return err
		}
		writeMiscField(buf, fmt.Sprintf("%sP%d", timbreFieldPartPrefix, i+1), raw)
	}
	buf.WriteString("    </miscellaneous>\n")
	buf.WriteString("  </identification>\n")
	return nil
}

func writeMiscField(buf *bytes.Buffer, name string, raw []byte) {
	fmt.Fprintf(buf, "      <miscellaneous-field name=\"%s\">", name)
	_ = xml.EscapeText(buf, raw)
	buf.WriteString("</miscellaneous-field>\n")
}

func encodeCompactJSON(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(buf.Bytes(), []byte("\n")), nil
}

// importedTimbreTable holds pre-normalized, pre-validated custom presets and
// part timbre bindings decoded from MusicXML <identification><miscellaneous>.
type importedTimbreTable struct {
	customTimbres  []score.CustomTimbrePreset
	validCustomIDs map[string]bool
	partTimbres    map[string]*score.PartTimbre
}

func (timbreMetadataCodec) parseIdentification(ident *xmlIdentification) importedTimbreTable {
	if ident == nil || ident.Miscellaneous == nil {
		return importedTimbreTable{}
	}
	tbl := importedTimbreTable{
		validCustomIDs: make(map[string]bool),
		partTimbres:    make(map[string]*score.PartTimbre),
	}
	// Pass 1: parse custom presets first so part bindings work in any field order.
	for _, f := range ident.Miscellaneous.Fields {
		if f.Name == timbreFieldCustom {
			tbl.ingestCustomPresets(f.Text)
		}
	}
	// Pass 2: parse per-part bindings against the validated custom preset ID set.
	for _, f := range ident.Miscellaneous.Fields {
		xmlPartID, ok := strings.CutPrefix(f.Name, timbreFieldPartPrefix)
		if !ok || xmlPartID == "" || tbl.partTimbres[xmlPartID] != nil {
			continue
		}
		tbl.ingestPartTimbre(xmlPartID, f.Text)
	}
	return tbl
}

func (t *importedTimbreTable) ingestCustomPresets(rawText string) {
	var rawList []score.CustomTimbrePreset
	if err := json.Unmarshal([]byte(strings.TrimSpace(rawText)), &rawList); err != nil {
		return
	}
	for _, raw := range rawList {
		norm := raw.Normalize()
		if norm.Validate() != nil || t.validCustomIDs[norm.ID] {
			continue
		}
		t.customTimbres = append(t.customTimbres, norm)
		t.validCustomIDs[norm.ID] = true
	}
}

func (t *importedTimbreTable) ingestPartTimbre(xmlPartID, rawText string) {
	var pt score.PartTimbre
	if err := json.Unmarshal([]byte(strings.TrimSpace(rawText)), &pt); err != nil {
		return
	}
	norm := (&pt).Normalize()
	if norm.Validate() != nil {
		return
	}
	if cid, isCustom := norm.PresetID.CustomID(); isCustom && !t.validCustomIDs[cid] {
		return
	}
	t.partTimbres[xmlPartID] = norm
}

func (t importedTimbreTable) CustomTimbres() []score.CustomTimbrePreset {
	if len(t.customTimbres) == 0 {
		return nil
	}
	out := make([]score.CustomTimbrePreset, len(t.customTimbres))
	for i, cp := range t.customTimbres {
		out[i] = cp.Clone()
	}
	return out
}

func (t importedTimbreTable) ResolvePart(xmlPartID string, meta xmlScorePart) *score.PartTimbre {
	// Tier 1: exact validated jiwa:timbre:part:<xmlPartID> metadata.
	if pt, ok := t.partTimbres[xmlPartID]; ok && pt != nil {
		return pt.Clone()
	}
	// Tier 2: first positive GM <midi-program>, guarded against DAW default prog=1.
	for _, mi := range meta.MidiInstruments {
		if mi.MidiProgram <= 0 {
			continue
		}
		if presetID, ok := mapMIDIProgramToTimbre(mi.MidiProgram); ok {
			return &score.PartTimbre{PresetID: presetID}
		}
		break
	}
	// Tier 3: role default (represented by nil Part.Timbre).
	return nil
}

func mapMIDIProgramToTimbre(prog int) (score.TimbrePresetID, bool) {
	switch {
	case prog == 1:
		return "", false // mandatory DAW placeholder guard
	case prog >= 2 && prog <= 4:
		return "grand-piano", true
	case prog == 5 || prog == 6:
		return "electric-piano", true
	case prog >= 17 && prog <= 21:
		return "pipe-organ", true
	case (prog >= 41 && prog <= 44) || (prog >= 49 && prog <= 52):
		return "bowed-strings", true
	case prog == 46:
		return "pizzicato-strings", true
	case prog == 53 || prog == 55:
		return "choir-aah", true
	case prog == 54:
		return "choir-ooh", true
	case prog == 61:
		return "french-horn", true
	case prog == 69 || prog == 70:
		return "oboe", true
	case prog == 72:
		return "clarinet", true
	case prog >= 73 && prog <= 76:
		return "flute", true
	default:
		return "", false
	}
}
