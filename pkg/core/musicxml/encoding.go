package musicxml

import (
	"bytes"
	"encoding/binary"
	"encoding/xml"
	"fmt"
	"io"
	"strings"
	"unicode/utf16"
	"unicode/utf8"

	"github.com/jiwa/jiwa/pkg/core/score"
)

var (
	utf8BOM    = []byte{0xEF, 0xBB, 0xBF}
	utf16LEBOM = []byte{0xFF, 0xFE}
	utf16BEBOM = []byte{0xFE, 0xFF}
)

// normalizeXMLPayload strips UTF-8 BOM or transcodes UTF-16 LE/BE BOM payloads to UTF-8.
func normalizeXMLPayload(raw []byte) ([]byte, error) {
	if bytes.HasPrefix(raw, utf8BOM) {
		return raw[len(utf8BOM):], nil
	}
	if bytes.HasPrefix(raw, utf16LEBOM) {
		return decodeUTF16ToUTF8(raw[len(utf16LEBOM):], binary.LittleEndian)
	}
	if bytes.HasPrefix(raw, utf16BEBOM) {
		return decodeUTF16ToUTF8(raw[len(utf16BEBOM):], binary.BigEndian)
	}
	return raw, nil
}

func decodeUTF16ToUTF8(data []byte, order binary.ByteOrder) ([]byte, error) {
	if len(data)%2 != 0 {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "invalid UTF-16 payload with odd byte length")
	}
	units := make([]uint16, len(data)/2)
	for i := range units {
		units[i] = order.Uint16(data[i*2 : i*2+2])
	}
	runes := utf16.Decode(units)
	out := make([]byte, 0, len(runes)*2)
	for _, r := range runes {
		out = utf8.AppendRune(out, r)
	}
	return out, nil
}

// newSafeXMLDecoder configures a strict XML decoder with external entities disabled
// and a bounded charset allowlist.
func newSafeXMLDecoder(r io.Reader) *xml.Decoder {
	dec := xml.NewDecoder(r)
	dec.Strict = true
	dec.Entity = nil
	dec.CharsetReader = mxlCharsetReader
	return dec
}

// hasEntityDirective reports whether an XML directive declares an internal or external DTD ENTITY.
func hasEntityDirective(dir xml.Directive) bool {
	upper := bytes.ToUpper(dir)
	for i := 0; i+1 < len(upper); i++ {
		if upper[i] != '<' || upper[i+1] != '!' {
			continue
		}
		j := i + 2
		for j < len(upper) && (upper[j] == ' ' || upper[j] == '\t' || upper[j] == '\r' || upper[j] == '\n') {
			j++
		}
		if bytes.HasPrefix(upper[j:], []byte("ENTITY")) {
			return true
		}
	}
	return false
}

func mxlCharsetReader(charset string, input io.Reader) (io.Reader, error) {
	switch strings.ToLower(strings.TrimSpace(charset)) {
	case "utf-8", "utf8", "utf-16", "utf-16le", "utf-16be":
		return input, nil
	case "us-ascii", "ascii":
		return &asciiValidatingReader{r: input}, nil
	case "iso-8859-1", "latin1", "latin-1", "iso8859-1":
		return &latin1ToUTF8Reader{r: input}, nil
	default:
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("unsupported XML charset %q", charset))
	}
}

type asciiValidatingReader struct {
	r io.Reader
}

func (a *asciiValidatingReader) Read(p []byte) (int, error) {
	n, err := a.r.Read(p)
	for i := 0; i < n; i++ {
		if p[i] >= 0x80 {
			return i, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("non-ASCII byte 0x%02x in US-ASCII XML payload", p[i]))
		}
	}
	return n, err
}

type latin1ToUTF8Reader struct {
	r       io.Reader
	pending [utf8.UTFMax]byte
	pStart  int
	pEnd    int
}

func (l *latin1ToUTF8Reader) Read(p []byte) (int, error) {
	if len(p) == 0 {
		return 0, nil
	}
	written := 0
	if l.pStart < l.pEnd {
		n := copy(p, l.pending[l.pStart:l.pEnd])
		l.pStart += n
		written += n
		if written == len(p) {
			return written, nil
		}
	}

	maxRaw := (len(p) - written) / 2
	if maxRaw == 0 {
		maxRaw = 1
	}
	raw := make([]byte, maxRaw)
	n, err := l.r.Read(raw)
	for i := 0; i < n; i++ {
		var enc [utf8.UTFMax]byte
		sz := utf8.EncodeRune(enc[:], rune(raw[i]))
		if written+sz <= len(p) {
			copy(p[written:], enc[:sz])
			written += sz
			continue
		}
		fit := copy(p[written:], enc[:sz])
		written += fit
		l.pStart = 0
		l.pEnd = copy(l.pending[:], enc[fit:sz])
	}
	if written > 0 && err == io.EOF {
		return written, nil
	}
	return written, err
}
