package musicxml_test

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io/fs"
	"strings"
	"testing"
	"unicode/utf16"

	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/score"
)

const minScoreXML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Soprano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>4</duration>
        <type>whole</type>
      </note>
    </measure>
  </part>
</score-partwise>`

type zipSpec struct {
	name      string
	body      []byte
	method    uint16
	encrypted bool
	symlink   bool
}

func buildTestMXL(t *testing.T, entries []zipSpec) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, e := range entries {
		hdr := &zip.FileHeader{
			Name:   e.name,
			Method: e.method,
		}
		if hdr.Method == 0 {
			hdr.Method = zip.Deflate
		}
		if e.encrypted {
			hdr.Flags |= 0x1
		}
		if e.symlink {
			hdr.SetMode(fs.ModeSymlink | 0o777)
		}
		w, err := zw.CreateHeader(hdr)
		if err != nil {
			t.Fatalf("CreateHeader(%q): %v", e.name, err)
		}
		if len(e.body) > 0 {
			if _, err := w.Write(e.body); err != nil {
				t.Fatalf("Write(%q): %v", e.name, err)
			}
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("zip Close: %v", err)
	}
	return buf.Bytes()
}

func containerXML(rootfiles string) []byte {
	return []byte(`<?xml version="1.0" encoding="UTF-8"?>
<container>
  <rootfiles>` + rootfiles + `</rootfiles>
</container>`)
}

func encodeUTF16(s string, le bool) []byte {
	u16 := utf16.Encode([]rune(s))
	var out bytes.Buffer
	if le {
		out.Write([]byte{0xFF, 0xFE})
		for _, v := range u16 {
			var b [2]byte
			binary.LittleEndian.PutUint16(b[:], v)
			out.Write(b[:])
		}
		return out.Bytes()
	}
	out.Write([]byte{0xFE, 0xFF})
	for _, v := range u16 {
		var b [2]byte
		binary.BigEndian.PutUint16(b[:], v)
		out.Write(b[:])
	}
	return out.Bytes()
}

func assertUnsupportedMusicXML(t *testing.T, err error, label string) {
	t.Helper()
	if err == nil {
		t.Fatalf("%s: expected ErrUnsupportedMusicXML, got nil", label)
	}
	var domErr *score.DomainError
	if !errors.As(err, &domErr) || domErr.Code != score.ErrUnsupportedMusicXML {
		t.Fatalf("%s: expected ErrUnsupportedMusicXML, got %v", label, err)
	}
}

func assertMinScore(t *testing.T, res musicxml.ImportResult, label string) {
	t.Helper()
	if !res.Ok || res.Score == nil {
		t.Fatalf("%s: expected ok result with score", label)
	}
	if err := res.Score.Validate(); err != nil {
		t.Fatalf("%s: score invalid: %v", label, err)
	}
	if len(res.Score.Parts) != 1 {
		t.Fatalf("%s: expected 1 part, got %d", label, len(res.Score.Parts))
	}
	if len(res.Score.MeasureMap) != 1 {
		t.Fatalf("%s: expected 1 bar, got %d", label, len(res.Score.MeasureMap))
	}
	evs := res.Score.Parts[0].Staves[0].Measures[0].Voices[0].Events
	if len(evs) != 1 || !evs[0].IsNote() || evs[0].Pitch == nil || evs[0].Pitch.MIDI() != 60 {
		t.Fatalf("%s: expected single C4 note, got %+v", label, evs)
	}
}

func TestMXLContainerAndRootfile(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FX-1.1 omitted media-type", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.1")
		if len(res.Warnings) != 0 {
			t.Fatalf("expected 0 warnings, got %+v", res.Warnings)
		}
	})

	t.Run("FX-1.2 dot-slash prefix", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="./score.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.2")
	})

	t.Run("FX-1.3 multi-rootfile skips pdf and nested archive", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`
				<rootfile full-path="score.pdf" media-type="application/pdf"/>
				<rootfile full-path="nested.mxl" media-type="application/vnd.recordare.musicxml"/>
				<rootfile full-path="real.xml" media-type="application/vnd.recordare.musicxml+xml"/>
			`)},
			{name: "score.pdf", body: []byte("%PDF-1.4")},
			{name: "nested.mxl", body: []byte("PK\x03\x04nested")},
			{name: "real.xml", body: []byte(minScoreXML)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.3")
	})

	t.Run("FX-1.4 priority 2 beats priority 4", func(t *testing.T) {
		altXML := strings.Replace(minScoreXML, "Soprano", "Alt", 1)
		mainXML := strings.Replace(minScoreXML, "Soprano", "Main", 1)
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`
				<rootfile full-path="alt.xml" media-type="application/xml"/>
				<rootfile full-path="main.musicxml"/>
			`)},
			{name: "alt.xml", body: []byte(altXML)},
			{name: "main.musicxml", body: []byte(mainXML)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if res.Score.Parts[0].Name != "Main" {
			t.Fatalf("FX-1.B4: expected part Main (priority 2), got %q", res.Score.Parts[0].Name)
		}
	})

	t.Run("FX-1.5 unique lowercase meta-inf container", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "meta-inf/container.xml", body: containerXML(`<rootfile full-path="Music/Score.XML"/>`)},
			{name: "Music/Score.XML", body: []byte(minScoreXML)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.5")
	})

	t.Run("FX-1.B3 non-XML only manifest rejected", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`
				<rootfile full-path="score.pdf" media-type="application/pdf"/>
				<rootfile full-path="cover.png" media-type="image/png"/>
			`)},
			{name: "score.pdf", body: []byte("%PDF-1.4")},
			{name: "cover.png", body: []byte{0x89, 'P', 'N', 'G'}},
		})
		_, err := codec.Import(raw)
		assertUnsupportedMusicXML(t, err, "FX-1.B3")
	})

	t.Run("FX-1.B5 empty media-type non-standard extension", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.dat"/>`)},
			{name: "score.dat", body: []byte(minScoreXML)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.B5")
	})
}

func TestMXLEncodingAndBOM(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}
	utf8BOM := []byte{0xEF, 0xBB, 0xBF}

	t.Run("FX-1.6 UTF-8 BOM stripped on container and rootfile", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: append(append([]byte{}, utf8BOM...), containerXML(`<rootfile full-path="score.xml"/>`)...)},
			{name: "score.xml", body: append(append([]byte{}, utf8BOM...), []byte(minScoreXML)...)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.6")
	})

	t.Run("FX-1.7 UTF-16 LE BOM", func(t *testing.T) {
		xml16 := strings.Replace(minScoreXML, `encoding="UTF-8"`, `encoding="UTF-16"`, 1)
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: encodeUTF16(xml16, true)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.7")
	})

	t.Run("FX-1.8 UTF-16 BE BOM", func(t *testing.T) {
		xml16 := strings.Replace(minScoreXML, `encoding="UTF-8"`, `encoding="UTF-16"`, 1)
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: encodeUTF16(xml16, false)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.8")
	})

	t.Run("FX-1.9 ISO-8859-1 Latin-1 decoding", func(t *testing.T) {
		latin1 := strings.Replace(minScoreXML, `encoding="UTF-8"`, `encoding="ISO-8859-1"`, 1)
		latin1 = strings.Replace(latin1, "Soprano", "Caf\xe9", 1)
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(latin1)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if res.Score.Parts[0].Name != "Café" {
			t.Fatalf("expected part name %q, got %q", "Café", res.Score.Parts[0].Name)
		}
	})

	t.Run("FX-1.9b ISO-8859-1 large >8KiB repeated multi-byte expansion preserves all bytes", func(t *testing.T) {
		const repeatCount = 9000
		latin1Name := strings.Repeat("\xe9", repeatCount)
		wantUTF8 := strings.Repeat("é", repeatCount)
		latin1 := strings.Replace(minScoreXML, `encoding="UTF-8"`, `encoding="ISO-8859-1"`, 1)
		latin1 = strings.Replace(latin1, "Soprano", latin1Name, 1)
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(latin1)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		got := res.Score.Parts[0].Name
		if got != wantUTF8 {
			t.Fatalf("ISO-8859-1 >8KiB round-trip mismatch: got %d runes (%d bytes), want %d runes (%d bytes)",
				len([]rune(got)), len(got), repeatCount, len(wantUTF8))
		}
	})

	t.Run("FX-1.10 US-ASCII encoding", func(t *testing.T) {
		ascii := strings.Replace(minScoreXML, `encoding="UTF-8"`, `encoding="US-ASCII"`, 1)
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(ascii)},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		assertMinScore(t, res, "FX-1.10")
	})

	t.Run("FX-1.B1 odd-length UTF-16 BOM rejected", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte{0xFF, 0xFE, '<', 0x00, 'x'}},
		})
		_, err := codec.Import(raw)
		assertUnsupportedMusicXML(t, err, "FX-1.B1")
	})

	t.Run("FX-1.B2 unknown charset rejected", func(t *testing.T) {
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(`<?xml version="1.0" encoding="Shift_JIS"?><score-partwise/>`)},
		})
		_, err := codec.Import(raw)
		assertUnsupportedMusicXML(t, err, "FX-1.B2")
	})

	t.Run("US-ASCII rejects non-ASCII byte", func(t *testing.T) {
		badASCII := strings.Replace(minScoreXML, `encoding="UTF-8"`, `encoding="US-ASCII"`, 1)
		badASCII = strings.Replace(badASCII, "Soprano", "Caf\xe9", 1)
		_, err := codec.Import([]byte(badASCII))
		assertUnsupportedMusicXML(t, err, "US-ASCII non-ASCII")
	})
}

func TestMXLBounds(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FX-1.B6 container.xml exact 64KiB vs 64KiB+1", func(t *testing.T) {
		base := string(containerXML(`<rootfile full-path="score.xml"/>`))
		prefix := "<!--"
		suffix := "-->"
		padLen := 65536 - len(base) - len(prefix) - len(suffix)
		exact := []byte(base + prefix + strings.Repeat("a", padLen) + suffix)
		if len(exact) != 65536 {
			t.Fatalf("expected 65536, got %d", len(exact))
		}
		rawOK := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: exact},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		res, err := codec.Import(rawOK)
		if err != nil {
			t.Fatalf("64KiB exact should pass, got: %v", err)
		}
		assertMinScore(t, res, "FX-1.B6 exact")

		over := []byte(base + prefix + strings.Repeat("a", padLen+1) + suffix)
		rawFail := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: over},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		_, err = codec.Import(rawFail)
		assertUnsupportedMusicXML(t, err, "FX-1.B6 over")
	})

	t.Run("FX-2.6 and FX-2.B1 entry count 128 pass vs 129 fail", func(t *testing.T) {
		makeEntries := func(n int) []zipSpec {
			es := make([]zipSpec, 0, n)
			es = append(es,
				zipSpec{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
				zipSpec{name: "score.xml", body: []byte(minScoreXML)},
			)
			for i := len(es); i < n; i++ {
				es = append(es, zipSpec{name: fmt.Sprintf("d/%d.txt", i), body: nil})
			}
			return es
		}
		res, err := codec.Import(buildTestMXL(t, makeEntries(128)))
		if err != nil {
			t.Fatalf("128 entries should pass, got: %v", err)
		}
		assertMinScore(t, res, "FX-2.B1")

		_, err = codec.Import(buildTestMXL(t, makeEntries(129)))
		assertUnsupportedMusicXML(t, err, "FX-2.6")
	})

	t.Run("FX-2.B2 real-world ~40x compression ratio succeeds", func(t *testing.T) {
		// Pad with varied XML comments so deflate produces ~18KB compressed for ~736KB uncompressed (~40x).
		var comment strings.Builder
		comment.WriteString("\n<!-- ")
		for i := 0; i < 730000/12; i++ {
			fmt.Fprintf(&comment, "%04x%04x ", i, (i*2654435761)&0xffff)
		}
		comment.WriteString("-->\n")
		padded := minScoreXML + comment.String()
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(padded), method: zip.Deflate},
		})
		res, err := codec.Import(raw)
		if err != nil {
			t.Fatalf("FX-2.B2 40x compression should pass, got: %v", err)
		}
		assertMinScore(t, res, "FX-2.B2")
	})

	t.Run("FX-2.B3 cumulative total decompressed cap", func(t *testing.T) {
		base := string(containerXML(`<rootfile full-path="score.xml"/>`))
		cPad := 65536 - len(base) - 7
		exactContainer := []byte(base + "<!--" + strings.Repeat("c", cPad) + "-->")
		// Build incompressible-ish rootfile just over 32MiB - 64KiB using stored method to avoid ratio limit.
		//Wait: compressed size > 16MiB if stored! Use deflate of pattern that keeps compressed < 16MiB and ratio < 200x.
		targetLen := (32 << 20) - 65536 + 1
		body := make([]byte, targetLen)
		copy(body, minScoreXML)
		// Fill with deterministic pseudo-random bytes inside XML comment? No, ratio 200x allows compressed >= 164KB.
		// Use a simple repeating 500KB block? No, gzip compresses repeated blocks. Fill with LCG mod 26 letters so ratio ~ 2x (wait: ~16MiB!).
		// Better: test with container=64KiB (stored) and rootfile=32MiB-64KiB+1 with a modest 4x compression (~8MiB compressed).
		// Construct comment using 4 bytes repeating? Use 1-byte per 4 bytes deterministic mix -> compressed ~4-10 MiB.
		var state uint32 = 0x12345678
		prefix := "<!--"
		copy(body[len(minScoreXML):], prefix)
		for i := len(minScoreXML) + len(prefix); i < targetLen-3; i++ {
			state = state*1664525 + 1013904223
			if i%3 == 0 {
				body[i] = 'a' + byte((state>>24)%26)
			} else {
				body[i] = '0'
			}
		}
		copy(body[targetLen-3:], "-->")
		// Fast sanity: compress ratio must be <= 200x and archive <= 16MiB.
		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: exactContainer, method: zip.Store},
			{name: "score.xml", body: body, method: zip.Deflate},
		})
		if len(raw) > 16<<20 {
			t.Fatalf("test setup error: archive %d > 16MiB", len(raw))
		}
		_, err := codec.Import(raw)
		assertUnsupportedMusicXML(t, err, "FX-2.B3")
	})
}

func TestMXLSecurityNegative(t *testing.T) {
	codec := musicxml.MusicXMLCodec{}

	t.Run("FX-2.1 zip bomb > 200x and > 32MiB", func(t *testing.T) {
		bomb33 := bytes.Repeat([]byte(" "), 33<<20)
		raw33 := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: bomb33, method: zip.Deflate},
		})
		_, err := codec.Import(raw33)
		assertUnsupportedMusicXML(t, err, "FX-2.1a 33MiB")

		bombRatio := bytes.Repeat([]byte(" "), 400<<10)
		rawRatio := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: bombRatio, method: zip.Deflate},
		})
		_, err = codec.Import(rawRatio)
		assertUnsupportedMusicXML(t, err, "FX-2.1b >200x")
	})

	t.Run("FX-2.2 bogus UncompressedSize64", func(t *testing.T) {
		// (a) Patch UncompressedSize32 in local & central headers to 0xFFFFFFFF.
		rawLarge := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		patchZipUncompressedSize(t, rawLarge, "score.xml", 0xFFFFFFFF)
		_, err := codec.Import(rawLarge)
		assertUnsupportedMusicXML(t, err, "FX-2.2a bogus huge header")

		// (b) Container exceeds 64KiB while header lies and claims 100 bytes.
		bigContainer := append(containerXML(`<rootfile full-path="score.xml"/>`), bytes.Repeat([]byte(" "), 70000)...)
		rawSmallLie := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: bigContainer, method: zip.Deflate},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		patchZipUncompressedSize(t, rawSmallLie, "META-INF/container.xml", 100)
		_, err = codec.Import(rawSmallLie)
		assertUnsupportedMusicXML(t, err, "FX-2.2b bogus small header")
	})

	t.Run("FX-2.3 and FX-2.B4 Zip-Slip", func(t *testing.T) {
		cases := []struct {
			name     string
			entries  []zipSpec
		}{
			{
				name: "entry ../escape.xml",
				entries: []zipSpec{
					{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
					{name: "../escape.xml", body: []byte(minScoreXML)},
					{name: "score.xml", body: []byte(minScoreXML)},
				},
			},
			{
				name: "rootfile ../escape.xml",
				entries: []zipSpec{
					{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="../escape.xml"/>`)},
					{name: "score.xml", body: []byte(minScoreXML)},
				},
			},
			{
				name: "entry sub/../../escape.xml",
				entries: []zipSpec{
					{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
					{name: "sub/../../escape.xml", body: []byte(minScoreXML)},
					{name: "score.xml", body: []byte(minScoreXML)},
				},
			},
			{
				name: "entry a/../score.xml",
				entries: []zipSpec{
					{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
					{name: "a/../score.xml", body: []byte(minScoreXML)},
				},
			},
		}
		for _, tc := range cases {
			_, err := codec.Import(buildTestMXL(t, tc.entries))
			assertUnsupportedMusicXML(t, err, tc.name)
		}
	})

	t.Run("FX-2.4 absolute, backslash, drive, NUL, control char", func(t *testing.T) {
		badPaths := []string{
			"/etc/passwd",
			`META-INF\container.xml`,
			"C:score.xml",
			"score\x00.xml",
			"score\x07.xml",
			"dir//score.xml",
		}
		for _, bp := range badPaths {
			rawEntry := buildTestMXL(t, []zipSpec{
				{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
				{name: "score.xml", body: []byte(minScoreXML)},
				{name: bp, body: []byte("x")},
			})
			_, err := codec.Import(rawEntry)
			assertUnsupportedMusicXML(t, err, "entry:"+bp)

			rawRoot := buildTestMXL(t, []zipSpec{
				{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="` + bp + `"/>`)},
				{name: "score.xml", body: []byte(minScoreXML)},
			})
			_, err = codec.Import(rawRoot)
			assertUnsupportedMusicXML(t, err, "rootfile:"+bp)
		}
		rawTrailingRoot := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml/"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		_, err := codec.Import(rawTrailingRoot)
		assertUnsupportedMusicXML(t, err, "rootfile:score.xml/")
	})

	t.Run("FX-2.5 duplicate and shadowed paths", func(t *testing.T) {
		rawDup := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
			{name: "./score.xml", body: []byte(minScoreXML)},
		})
		_, err := codec.Import(rawDup)
		assertUnsupportedMusicXML(t, err, "FX-2.5a dup score.xml")

		rawCase := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "meta-inf/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		_, err = codec.Import(rawCase)
		assertUnsupportedMusicXML(t, err, "FX-2.5b case container.xml")
	})

	t.Run("FX-2.7 corrupt, truncated, empty, spanned ZIP", func(t *testing.T) {
		cases := []struct {
			label string
			raw   []byte
		}{
			{"empty", []byte{}},
			{"whitespace", []byte("   \n\t")},
			{"truncated PK0304", []byte("PK\x03\x0412345678")},
			{"empty zip PK0506", append([]byte("PK\x05\x06"), make([]byte, 18)...)},
			{"spanned zip PK0708", append([]byte("PK\x07\x08"), make([]byte, 12)...)},
			{"unrecognized PK0102", []byte("PK\x01\x02dummy")},
			{"short PK", []byte("PK")},
		}
		for _, tc := range cases {
			_, err := codec.Import(tc.raw)
			assertUnsupportedMusicXML(t, err, tc.label)
		}
	})

	t.Run("FX-2.8 missing container.xml or missing rootfile", func(t *testing.T) {
		noContainer := buildTestMXL(t, []zipSpec{
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		_, err := codec.Import(noContainer)
		assertUnsupportedMusicXML(t, err, "FX-2.8a missing container")

		missingTarget := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="missing.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		_, err = codec.Import(missingTarget)
		assertUnsupportedMusicXML(t, err, "FX-2.8b missing target")
	})

	t.Run("FX-2.9 nested .mxl payload", func(t *testing.T) {
		inner := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML)},
		})
		outer := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: inner},
		})
		_, err := codec.Import(outer)
		assertUnsupportedMusicXML(t, err, "FX-2.9a nested PK0304")

		outerEmpty := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: append([]byte("PK\x05\x06"), make([]byte, 18)...)},
		})
		_, err = codec.Import(outerEmpty)
		assertUnsupportedMusicXML(t, err, "FX-2.9b nested PK0506")
	})

	t.Run("FX-2.10 XXE DTD entity expansion", func(t *testing.T) {
		xxe := `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<score-partwise>&xxe;</score-partwise>`
		_, err := codec.Import([]byte(xxe))
		assertUnsupportedMusicXML(t, err, "FX-2.10 raw")

		raw := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(xxe)},
		})
		_, err = codec.Import(raw)
		assertUnsupportedMusicXML(t, err, "FX-2.10 mxl")
	})

	t.Run("FX-2.11 oversized zip, encrypted, symlink", func(t *testing.T) {
		huge := make([]byte, (16<<20)+1)
		copy(huge, "PK\x03\x04")
		_, err := codec.Import(huge)
		assertUnsupportedMusicXML(t, err, "FX-2.11a oversized zip")

		enc := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte(minScoreXML), encrypted: true},
		})
		_, err = codec.Import(enc)
		assertUnsupportedMusicXML(t, err, "FX-2.11b encrypted")

		sym := buildTestMXL(t, []zipSpec{
			{name: "META-INF/container.xml", body: containerXML(`<rootfile full-path="score.xml"/>`)},
			{name: "score.xml", body: []byte("target"), symlink: true},
		})
		_, err = codec.Import(sym)
		assertUnsupportedMusicXML(t, err, "FX-2.11c symlink")
	})
}

func patchZipUncompressedSize(t *testing.T, raw []byte, targetName string, newSize uint32) {
	t.Helper()
	nameBytes := []byte(targetName)
	patchedLocal, patchedCentral := false, false
	// Local file header signature: PK\x03\x04 (uncompressed size at +22, name len at +26, name at +30).
	for i := 0; i+30+len(nameBytes) <= len(raw); i++ {
		if raw[i] == 'P' && raw[i+1] == 'K' && raw[i+2] == 3 && raw[i+3] == 4 {
			nLen := int(binary.LittleEndian.Uint16(raw[i+26 : i+28]))
			if i+30+nLen <= len(raw) && bytes.Equal(raw[i+30:i+30+nLen], nameBytes) {
				binary.LittleEndian.PutUint32(raw[i+22:i+26], newSize)
				patchedLocal = true
			}
		}
		// Central dir header signature: PK\x01\x02 (uncompressed size at +24, name len at +28, name at +46).
		if raw[i] == 'P' && raw[i+1] == 'K' && raw[i+2] == 1 && raw[i+3] == 2 {
			if i+46+len(nameBytes) <= len(raw) {
				nLen := int(binary.LittleEndian.Uint16(raw[i+28 : i+30]))
				if i+46+nLen <= len(raw) && bytes.Equal(raw[i+46:i+46+nLen], nameBytes) {
					binary.LittleEndian.PutUint32(raw[i+24:i+28], newSize)
					patchedCentral = true
				}
			}
		}
	}
	if !patchedLocal || !patchedCentral {
		t.Fatalf("failed to patch zip header for %q (local=%v central=%v)", targetName, patchedLocal, patchedCentral)
	}
}
