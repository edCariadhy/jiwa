package musicxml

import (
	"bytes"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/note"
)

// parsedExpressions holds normalized MusicXML articulations, fermata, and ornaments
// decoded from one or more <notations> elements on a note or chord tone.
type parsedExpressions struct {
	articulations []note.ArticulationKind
	fermata       *note.FermataKind
	ornaments     []note.OrnamentKind
}

func decodeNotations(nots []xmlNotations) parsedExpressions {
	if len(nots) == 0 {
		return parsedExpressions{}
	}
	var rawArtics []note.ArticulationKind
	var ferm *note.FermataKind
	var rawOrns []note.OrnamentKind

	for _, n := range nots {
		for _, a := range n.Articulations {
			rawArtics = appendArticulations(rawArtics, a)
		}
		for _, f := range n.Fermatas {
			if ferm == nil {
				kind := parseFermataKind(f.Text)
				ferm = &kind
			}
		}
		for _, o := range n.Ornaments {
			rawOrns = appendOrnaments(rawOrns, o)
		}
	}

	artics, _ := note.NormalizeArticulations(rawArtics)
	orns, _ := note.NormalizeOrnaments(rawOrns)
	return parsedExpressions{
		articulations: artics,
		fermata:       ferm,
		ornaments:     orns,
	}
}

func appendArticulations(dst []note.ArticulationKind, a xmlArticulations) []note.ArticulationKind {
	for _, child := range a.Children {
		switch child.XMLName.Local {
		case "staccato", "staccatissimo":
			dst = append(dst, note.ArticStaccato)
		case "accent":
			dst = append(dst, note.ArticAccent)
		case "strong-accent":
			dst = append(dst, note.ArticMarcato)
		case "tenuto":
			dst = append(dst, note.ArticTenuto)
		case "detached-legato":
			dst = append(dst, note.ArticStaccato, note.ArticTenuto)
		}
	}
	return dst
}

func appendOrnaments(dst []note.OrnamentKind, o xmlOrnaments) []note.OrnamentKind {
	for _, child := range o.Children {
		switch child.XMLName.Local {
		case "trill-mark":
			dst = append(dst, note.OrnamentTrill)
		case "turn", "inverted-turn", "delayed-turn", "delayed-inverted-turn", "vertical-turn":
			dst = append(dst, note.OrnamentTurn)
		case "mordent", "inverted-mordent":
			dst = append(dst, note.OrnamentMordent)
		}
	}
	return dst
}

func parseFermataKind(raw string) note.FermataKind {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "angled":
		return note.FermataAngled
	case "square":
		return note.FermataSquare
	default:
		return note.FermataNormal
	}
}

func (pe parsedExpressions) hasAny() bool {
	return len(pe.articulations) > 0 || pe.fermata != nil || len(pe.ornaments) > 0
}

func (pe parsedExpressions) applyToEvent(ev *note.Event) {
	if ev == nil {
		return
	}
	if pe.fermata != nil {
		v := *pe.fermata
		ev.Fermata = &v
	}
	if ev.IsRest() {
		return
	}
	if len(pe.articulations) > 0 {
		ev.Articulations = append([]note.ArticulationKind(nil), pe.articulations...)
	}
	if len(pe.ornaments) > 0 {
		ev.Ornaments = append([]note.OrnamentKind(nil), pe.ornaments...)
	}
}

func (pe parsedExpressions) mergeIntoEvent(ev *note.Event) {
	if ev == nil || !pe.hasAny() {
		return
	}
	if ev.Fermata == nil && pe.fermata != nil {
		v := *pe.fermata
		ev.Fermata = &v
	}
	if ev.IsRest() {
		return
	}
	if len(pe.articulations) > 0 {
		combined := make([]note.ArticulationKind, 0, len(ev.Articulations)+len(pe.articulations))
		combined = append(combined, ev.Articulations...)
		combined = append(combined, pe.articulations...)
		ev.Articulations, _ = note.NormalizeArticulations(combined)
	}
	if len(pe.ornaments) > 0 {
		combined := make([]note.OrnamentKind, 0, len(ev.Ornaments)+len(pe.ornaments))
		combined = append(combined, ev.Ornaments...)
		combined = append(combined, pe.ornaments...)
		ev.Ornaments, _ = note.NormalizeOrnaments(combined)
	}
}

func hasExportExpressions(ev note.Event) bool {
	return ev.HasExpressions()
}

func writeFermataXML(buf *bytes.Buffer, kind note.FermataKind) {
	switch kind {
	case note.FermataAngled:
		buf.WriteString(`<fermata type="upright">angled</fermata>`)
	case note.FermataSquare:
		buf.WriteString(`<fermata type="upright">square</fermata>`)
	default:
		buf.WriteString(`<fermata type="upright"/>`)
	}
}

func writeEventExpressionXML(buf *bytes.Buffer, ev note.Event) {
	if len(ev.Articulations) > 0 {
		buf.WriteString("<articulations>")
		for _, a := range ev.Articulations {
			switch a {
			case note.ArticStaccato:
				buf.WriteString("<staccato/>")
			case note.ArticAccent:
				buf.WriteString("<accent/>")
			case note.ArticMarcato:
				buf.WriteString(`<strong-accent type="up"/>`)
			case note.ArticTenuto:
				buf.WriteString("<tenuto/>")
			}
		}
		buf.WriteString("</articulations>")
	}
	if ev.Fermata != nil {
		writeFermataXML(buf, *ev.Fermata)
	}
	if len(ev.Ornaments) > 0 {
		buf.WriteString("<ornaments>")
		for _, o := range ev.Ornaments {
			switch o {
			case note.OrnamentTrill:
				buf.WriteString("<trill-mark/>")
			case note.OrnamentTurn:
				buf.WriteString("<turn/>")
			case note.OrnamentMordent:
				buf.WriteString("<mordent/>")
			}
		}
		buf.WriteString("</ornaments>")
	}
}
