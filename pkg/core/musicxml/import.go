package musicxml

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func importMusicXML(raw []byte) (ImportResult, error) {
	if len(bytes.TrimSpace(raw)) == 0 {
		return ImportResult{}, score.NewDomainError(score.ErrUnsupportedMusicXML, "empty MusicXML payload")
	}
	if bytes.HasPrefix(raw, []byte("PK\x03\x04")) {
		return ImportResult{}, score.NewDomainError(score.ErrUnsupportedMusicXML, "compressed .mxl ZIP container is not supported")
	}

	dec := xml.NewDecoder(bytes.NewReader(raw))
	var rootName string
	for {
		tok, err := dec.Token()
		if err != nil {
			return ImportResult{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("malformed MusicXML: %v", err))
		}
		if se, ok := tok.(xml.StartElement); ok {
			rootName = se.Name.Local
			break
		}
	}
	if rootName == "score-timewise" {
		return ImportResult{}, score.NewDomainError(score.ErrUnsupportedMusicXML, "score-timewise format is not supported; use score-partwise")
	}
	if rootName != "score-partwise" {
		return ImportResult{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("unsupported MusicXML root <%s>", rootName))
	}

	var doc xmlScorePartwise
	if err := xml.Unmarshal(raw, &doc); err != nil && err != io.EOF {
		return ImportResult{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("failed to decode score-partwise XML: %v", err))
	}
	if len(doc.Parts) == 0 || len(doc.Parts[0].Measures) == 0 {
		return ImportResult{}, score.NewDomainError(score.ErrUnsupportedMusicXML, "MusicXML contains no parts or measures")
	}

	title, composer := "", ""
	if doc.Work != nil {
		title = strings.TrimSpace(doc.Work.WorkTitle)
	}
	if doc.Identification != nil {
		for _, c := range doc.Identification.Creators {
			if c.Type == "composer" || composer == "" {
				composer = strings.TrimSpace(c.Text)
			}
		}
	}

	partInfo := make(map[string]xmlScorePart)
	for _, sp := range doc.PartList.ScoreParts {
		partInfo[sp.ID] = sp
	}

	barCount := len(doc.Parts[0].Measures)
	s := &score.Score{
		SchemaVersion: "2.0",
		NextID:        1,
		Metadata:      score.Metadata{Title: title, Composer: composer},
		MeasureMap:    make([]score.MeasureMeta, barCount),
		Spans:         []score.Span{},
	}
	for i := 0; i < barCount; i++ {
		s.MeasureMap[i] = score.MeasureMeta{MeasureID: s.MintID(score.PrefixMeasure), Index: i}
	}

	var warnings []Warning
	for _, xp := range doc.Parts {
		part, partWarnings, err := parseXMLPart(s, xp, partInfo[xp.ID], barCount)
		if err != nil {
			return ImportResult{}, err
		}
		warnings = append(warnings, partWarnings...)
		s.Parts = append(s.Parts, part)
	}

	if err := s.Validate(); err != nil {
		return ImportResult{}, err
	}
	return ImportResult{
		Ok:       true,
		Score:    s,
		Warnings: sortWarnings(warnings),
	}, nil
}

func parseXMLPart(s *score.Score, xp xmlPart, meta xmlScorePart, barCount int) (score.Part, []Warning, error) {
	var warnings []Warning
	pName := strings.TrimSpace(meta.PartName)
	if pName == "" {
		pName = xp.ID
	}
	role := inferPartRole(pName, meta.PartAbbrev)
	shortName := strings.TrimSpace(meta.PartAbbrev)
	if shortName == "" {
		shortName = defaultShortName(role, pName)
	}

	divisions := int64(1)
	staffCount := 1
	if role == score.RolePiano {
		staffCount = 2
	}
	clefs := []string{defaultClefForRole(role), string(score.ClefBass)}
	transposeChromatic := 0

	if len(xp.Measures) > 0 {
		for _, item := range xp.Measures[0].Items {
			if item.XMLName.Local == "attributes" {
				var attrs xmlAttributes
				_ = xml.Unmarshal(wrapXML("attributes", item.Inner), &attrs)
				if attrs.Staves != nil && *attrs.Staves >= 2 {
					staffCount = 2
				}
				for _, cl := range attrs.Clefs {
					idx := cl.Number - 1
					if idx < 0 {
						idx = 0
					}
					if idx < 2 {
						clefs[idx] = decodeXMLClef(cl)
					}
				}
			}
		}
	}

	p := score.Part{
		PartID: s.MintID(score.PrefixPart), Name: pName, ShortName: shortName, Role: role,
		Staves: make([]score.Staff, staffCount),
	}
	for sIdx := 0; sIdx < staffCount; sIdx++ {
		p.Staves[sIdx] = score.Staff{
			StaffID: s.MintID(score.PrefixStaff), Clef: clefs[sIdx], Measures: make([]score.Measure, barCount),
		}
	}

	openTies := make(map[[2]int]score.NodeID)
	openSlurs := make(map[[3]int]score.NodeID)
	openWedge := make(map[int]openWedgeEntry)

	for mIdx := 0; mIdx < barCount; mIdx++ {
		mNum := mIdx + 1
		if mIdx < len(xp.Measures) && xp.Measures[mIdx].Implicit == "yes" && mIdx == 0 {
			mNum = 0
		}
		var xm xmlMeasure
		if mIdx < len(xp.Measures) {
			xm = xp.Measures[mIdx]
		}

		st := &measureParseState{
			s:                    s,
			p:                    &p,
			pName:                pName,
			mIdx:                 mIdx,
			mNum:                 mNum,
			divisions:            divisions,
			staffCount:           staffCount,
			transposeChromatic:   transposeChromatic,
			cursor:               measure.Fraction{Num: 0, Den: 1},
			voicesByStaff:        make([][2][]pendingNote, staffCount),
			lastEmittedIDByStaff: make([]score.NodeID, staffCount),
			openTies:             openTies,
			openSlurs:            openSlurs,
			openWedge:            openWedge,
			warnings:             &warnings,
		}

		for _, item := range xm.Items {
			switch item.XMLName.Local {
			case "attributes":
				var attrs xmlAttributes
				_ = xml.Unmarshal(wrapXML("attributes", item.Inner), &attrs)
				if attrs.Divisions != nil && *attrs.Divisions > 0 {
					st.divisions = *attrs.Divisions
					divisions = st.divisions
				}
				if len(attrs.Keys) > 0 && s.MeasureMap[mIdx].KeySignature == nil {
					mode := strings.ToLower(strings.TrimSpace(attrs.Keys[0].Mode))
					if mode == "" {
						mode = "major"
					}
					ks := note.KeySignature{Fifths: attrs.Keys[0].Fifths, Mode: mode}
					if ks.Validate() == nil {
						s.MeasureMap[mIdx].KeySignature = &ks
					}
				}
				if len(attrs.Times) > 0 && s.MeasureMap[mIdx].TimeSignature == nil {
					ts := measure.TimeSignature{Beats: attrs.Times[0].Beats, BeatType: attrs.Times[0].BeatType}
					if ts.Validate() == nil {
						s.MeasureMap[mIdx].TimeSignature = &ts
					}
				}
				if attrs.Transpose != nil {
					shift := attrs.Transpose.Chromatic + attrs.Transpose.OctaveChange*12
					if shift != 0 {
						st.transposeChromatic = shift
						transposeChromatic = shift
						warnings = append(warnings, Warning{
							Code: WarnTranspositionApplied, MeasureNumber: mNum, PartName: pName, Element: "transpose",
							Message: fmt.Sprintf("applied sounding transposition of %d semitones", shift),
						})
					}
				}

			case "sound":
				if tempoAttr := attrValue(item.Attrs, "tempo"); tempoAttr != "" && s.MeasureMap[mIdx].Tempo == nil {
					if bpm := parseTempoInt(tempoAttr); bpm >= 40 && bpm <= 240 {
						tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: bpm}
						s.MeasureMap[mIdx].Tempo = &tp
					}
				}

			case "direction":
				var dir xmlDirection
				_ = xml.Unmarshal(wrapXML("direction", item.Inner), &dir)
				dirStaffIdx := dir.Staff - 1
				if dirStaffIdx < 0 || dirStaffIdx >= staffCount {
					dirStaffIdx = 0
				}
				if dir.Sound != nil && dir.Sound.Tempo != "" && s.MeasureMap[mIdx].Tempo == nil {
					if bpm := parseTempoInt(dir.Sound.Tempo); bpm >= 40 && bpm <= 240 {
						tp := score.Tempo{BeatUnit: measure.MustFraction(1, 4), BPM: bpm}
						s.MeasureMap[mIdx].Tempo = &tp
					}
				}
				for _, dt := range dir.DirectionTypes {
					if dt.Dynamics != nil && len(dt.Dynamics.Children) > 0 {
						lvl, coerced := mapXMLDynamic(dt.Dynamics.Children[0].XMLName.Local)
						st.pendingDyn = &lvl
						if coerced {
							warnings = append(warnings, Warning{
								Code: WarnDynamicCoerced, MeasureNumber: mNum, PartName: pName, Element: dt.Dynamics.Children[0].XMLName.Local,
								Message: fmt.Sprintf("coerced dynamic <%s/> to %s", dt.Dynamics.Children[0].XMLName.Local, lvl),
							})
						}
					}
					if dt.Wedge != nil {
						switch dt.Wedge.Type {
						case "crescendo":
							d := score.HairpinCresc
							st.pendingWedgeStart = &d
						case "diminuendo":
							d := score.HairpinDim
							st.pendingWedgeStart = &d
						case "stop":
							if w, ok := openWedge[dirStaffIdx]; ok {
								if endID := st.lastEmittedIDByStaff[dirStaffIdx]; endID != "" && endID != w.startID {
									s.Spans = append(s.Spans, score.Span{
										SpanID: s.MintID(score.PrefixHairpin), Kind: score.SpanHairpin,
										StaffID: p.Staves[dirStaffIdx].StaffID, StartEventID: w.startID, EndEventID: endID, Direction: w.dir,
									})
									delete(openWedge, dirStaffIdx)
								} else {
									st.pendingWedgeStop = true
								}
							} else {
								st.pendingWedgeStop = true
							}
						}
					}
				}

			case "backup":
				var bf xmlBackupForward
				_ = xml.Unmarshal(wrapXML("backup", item.Inner), &bf)
				if delta, err := measure.NewFraction(bf.Duration, 4*st.divisions); err == nil {
					st.cursor, _ = st.cursor.Sub(delta)
					if st.cursor.Num < 0 {
						st.cursor = measure.Fraction{Num: 0, Den: 1}
					}
				}

			case "forward":
				var bf xmlBackupForward
				_ = xml.Unmarshal(wrapXML("forward", item.Inner), &bf)
				if delta, err := measure.NewFraction(bf.Duration, 4*st.divisions); err == nil {
					st.cursor, _ = st.cursor.Add(delta)
				}

			case "note":
				var xn xmlNote
				_ = xml.Unmarshal(wrapXML("note", item.Inner), &xn)
				handleImportedNote(st, xn)

			case "barline":
				if bytes.Contains(item.Inner, []byte("repeat")) {
					warnings = append(warnings, Warning{
						Code: WarnUnsupportedElement, MeasureNumber: mNum, PartName: pName, Element: "repeat",
						Message: "ignored unsupported barline repeat",
					})
				}
			}
		}

		if err := finalizeImportedMeasure(st, xm); err != nil {
			return score.Part{}, nil, err
		}
	}

	for range openSlurs {
		warnings = append(warnings, Warning{Code: WarnUnclosedSpan, PartName: pName, Element: "slur", Message: "ignored unclosed slur span"})
	}
	for range openWedge {
		warnings = append(warnings, Warning{Code: WarnUnclosedSpan, PartName: pName, Element: "wedge", Message: "ignored unclosed hairpin wedge"})
	}
	return p, warnings, nil
}
