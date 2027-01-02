package musicxml

import (
	"bytes"
	"encoding/xml"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/score"
)

type xmlScorePartwise struct {
	XMLName        xml.Name           `xml:"score-partwise"`
	Work           *xmlWork           `xml:"work"`
	Identification *xmlIdentification `xml:"identification"`
	PartList       xmlPartList        `xml:"part-list"`
	Parts          []xmlPart          `xml:"part"`
}

type xmlWork struct {
	WorkTitle string `xml:"work-title"`
}

type xmlIdentification struct {
	Creators      []xmlCreator      `xml:"creator"`
	Miscellaneous *xmlMiscellaneous `xml:"miscellaneous"`
}

type xmlMiscellaneous struct {
	Fields []xmlMiscellaneousField `xml:"miscellaneous-field"`
}

type xmlMiscellaneousField struct {
	Name string `xml:"name,attr"`
	Text string `xml:",chardata"`
}

type xmlCreator struct {
	Type string `xml:"type,attr"`
	Text string `xml:",chardata"`
}

type xmlPartList struct {
	ScoreParts []xmlScorePart `xml:"score-part"`
}

type xmlScorePart struct {
	ID               string               `xml:"id,attr"`
	PartName         string               `xml:"part-name"`
	PartAbbrev       string               `xml:"part-abbreviation"`
	ScoreInstruments []xmlScoreInstrument `xml:"score-instrument"`
	MidiInstruments  []xmlMidiInstrument  `xml:"midi-instrument"`
}

type xmlScoreInstrument struct {
	ID              string `xml:"id,attr"`
	InstrumentName  string `xml:"instrument-name"`
	InstrumentSound string `xml:"instrument-sound"`
}

type xmlMidiInstrument struct {
	ID          string `xml:"id,attr"`
	MidiChannel int    `xml:"midi-channel"`
	MidiProgram int    `xml:"midi-program"`
}

type xmlPart struct {
	ID       string       `xml:"id,attr"`
	Measures []xmlMeasure `xml:"measure"`
}

type xmlMeasure struct {
	Number   string       `xml:"number,attr"`
	Implicit string       `xml:"implicit,attr"`
	Items    []xmlAnyItem `xml:",any"`
}

type xmlAnyItem struct {
	XMLName xml.Name
	Attrs   []xml.Attr `xml:",any,attr"`
	Inner   []byte     `xml:",innerxml"`
}

type xmlAttributes struct {
	Divisions *int64        `xml:"divisions"`
	Keys      []xmlKey      `xml:"key"`
	Times     []xmlTime     `xml:"time"`
	Staves    *int          `xml:"staves"`
	Clefs     []xmlClef     `xml:"clef"`
	Transpose *xmlTranspose `xml:"transpose"`
}

type xmlKey struct {
	Fifths int    `xml:"fifths"`
	Mode   string `xml:"mode"`
}

type xmlTime struct {
	Beats    int `xml:"beats"`
	BeatType int `xml:"beat-type"`
}

type xmlClef struct {
	Number        int    `xml:"number,attr"`
	Sign          string `xml:"sign"`
	Line          int    `xml:"line"`
	ClefOctaveChg int    `xml:"clef-octave-change"`
}

type xmlTranspose struct {
	Diatonic     *int `xml:"diatonic"`
	Chromatic    int  `xml:"chromatic"`
	OctaveChange int  `xml:"octave-change"`
}

type xmlDirection struct {
	DirectionTypes []xmlDirectionType `xml:"direction-type"`
	Sound          *xmlSound          `xml:"sound"`
	Staff          int                `xml:"staff"`
}

type xmlDirectionType struct {
	Dynamics   *xmlDynamics `xml:"dynamics"`
	Wedge      *xmlWedge    `xml:"wedge"`
	Rehearsals []string     `xml:"rehearsal"`
	Words      []string     `xml:"words"`
}

type xmlDynamics struct {
	Children []xmlAnyItem `xml:",any"`
}

type xmlWedge struct {
	Type   string `xml:"type,attr"`
	Number int    `xml:"number,attr"`
}

type xmlSound struct {
	Tempo string `xml:"tempo,attr"`
}

type xmlBackupForward struct {
	Duration int64 `xml:"duration"`
}

type xmlGrace struct {
	Slash string `xml:"slash,attr"`
}

type xmlTimeModification struct {
	ActualNotes int    `xml:"actual-notes"`
	NormalNotes int    `xml:"normal-notes"`
	NormalType  string `xml:"normal-type"`
}

type xmlTuplet struct {
	Type       string `xml:"type,attr"`
	Number     int    `xml:"number,attr"`
	Bracket    string `xml:"bracket,attr"`
	ShowNumber string `xml:"show-number,attr"`
}

type xmlNote struct {
	Grace     *xmlGrace            `xml:"grace"`
	Chord     *struct{}            `xml:"chord"`
	Rest      *struct{}            `xml:"rest"`
	Pitch     *xmlPitch            `xml:"pitch"`
	Duration  int64                `xml:"duration"`
	Voice     string               `xml:"voice"`
	Type      string               `xml:"type"`
	Dots      []struct{}           `xml:"dot"`
	TimeMod   *xmlTimeModification `xml:"time-modification"`
	Staff     int                  `xml:"staff"`
	Ties      []xmlTie             `xml:"tie"`
	Notations []xmlNotations       `xml:"notations"`
	Lyrics    []xmlLyric           `xml:"lyric"`
}

type xmlPitch struct {
	Step   string `xml:"step"`
	Alter  int    `xml:"alter"`
	Octave int    `xml:"octave"`
}

type xmlTie struct {
	Type string `xml:"type,attr"`
}

type xmlNotations struct {
	Ties          []xmlTie           `xml:"tied"`
	Slurs         []xmlSlur          `xml:"slur"`
	Tuplets       []xmlTuplet        `xml:"tuplet"`
	Articulations []xmlArticulations `xml:"articulations"`
	Fermatas      []xmlFermata       `xml:"fermata"`
	Ornaments     []xmlOrnaments     `xml:"ornaments"`
	Other         []xmlAnyItem       `xml:",any"`
}

type xmlArticulations struct {
	Children []xmlAnyItem `xml:",any"`
}

type xmlFermata struct {
	Type string `xml:"type,attr"`
	Text string `xml:",chardata"`
}

type xmlOrnaments struct {
	Children []xmlAnyItem `xml:",any"`
}

type xmlSlur struct {
	Type   string `xml:"type,attr"`
	Number int    `xml:"number,attr"`
}

type xmlLyric struct {
	Number   int    `xml:"number,attr"`
	Syllabic string `xml:"syllabic"`
	Text     string `xml:"text"`
}

type xmlBarline struct {
	Location string      `xml:"location,attr"`
	BarStyle string      `xml:"bar-style"`
	Repeat   *xmlRepeat  `xml:"repeat"`
	Endings  []xmlEnding `xml:"ending"`
}

type xmlRepeat struct {
	Direction string `xml:"direction,attr"`
	Times     string `xml:"times,attr"`
}

type xmlEnding struct {
	Number string `xml:"number,attr"`
	Type   string `xml:"type,attr"`
	Text   string `xml:",chardata"`
}

func defaultShortName(role score.PartRole, name string) string {
	switch role {
	case score.RoleSoprano:
		return "S"
	case score.RoleAlto:
		return "A"
	case score.RoleTenor:
		return "T"
	case score.RoleBass:
		return "B"
	case score.RolePiano:
		return "Pno"
	case score.RoleViolin:
		return "Vln"
	case score.RoleViola:
		return "Vla"
	case score.RoleCello:
		return "Vc"
	case score.RoleClarinet:
		return "Cl"
	case score.RoleHorn:
		return "Hn"
	case score.RoleOrgan:
		return "Org"
	default:
		if len(name) >= 3 {
			return name[:3]
		}
		return "Mel"
	}
}

func defaultClefForRole(role score.PartRole) string {
	switch role {
	case score.RoleTenor:
		return string(score.ClefTreble8vb)
	case score.RoleViola:
		return string(score.ClefAlto)
	case score.RoleCello, score.RoleBass:
		return string(score.ClefBass)
	default:
		return string(score.ClefTreble)
	}
}

func decodeXMLClef(cl xmlClef) string {
	sign := strings.ToUpper(strings.TrimSpace(cl.Sign))
	switch {
	case sign == "G" && cl.ClefOctaveChg == -1:
		return string(score.ClefTreble8vb)
	case sign == "C" && cl.Line == 3:
		return string(score.ClefAlto)
	case sign == "C" && cl.Line == 4:
		return string(score.ClefTenor)
	case sign == "F" && cl.Line == 4:
		return string(score.ClefBass)
	default:
		return string(score.ClefTreble)
	}
}

func mapXMLDynamic(tag string) (score.DynamicLevel, bool) {
	t := strings.ToLower(strings.TrimSpace(tag))
	lvl := score.DynamicLevel(t)
	if lvl.IsValid() {
		return lvl, false
	}
	switch t {
	case "pppp", "ppppp", "pppppp":
		return score.DynPPP, true
	case "ffff", "fffff", "ffffff":
		return score.DynFFF, true
	case "sffz", "sff":
		return score.DynSFZ, true
	case "sfpp":
		return score.DynSFP, true
	case "rf", "rfz":
		return score.DynF, true
	default:
		return score.DynMF, true
	}
}

func parseTempoInt(s string) int {
	s = strings.TrimSpace(s)
	if dot := strings.IndexByte(s, '.'); dot >= 0 {
		s = s[:dot]
	}
	v, _ := strconv.Atoi(s)
	return v
}

func attrValue(attrs []xml.Attr, name string) string {
	for _, a := range attrs {
		if a.Name.Local == name {
			return a.Value
		}
	}
	return ""
}

func wrapXML(tag string, inner []byte) []byte {
	var buf bytes.Buffer
	buf.WriteByte('<')
	buf.WriteString(tag)
	buf.WriteByte('>')
	buf.Write(inner)
	buf.WriteString("</")
	buf.WriteString(tag)
	buf.WriteByte('>')
	return buf.Bytes()
}
