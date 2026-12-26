package musicxml

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"io/fs"
	"path"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	maxMXLCompressedBytes         uint64 = 16 << 20
	maxMXLContainerXMLBytes       uint64 = 64 << 10
	maxMXLRootfileBytes           uint64 = 32 << 20
	maxMXLTotalUncompressedBytes  uint64 = 32 << 20
	maxMXLEntryCount              int    = 128
	maxMXLCompressionRatio        uint64 = 200
	mxlCompressionRatioFloorBytes uint64 = 1 << 10

	mxlContainerManifestPath = "META-INF/container.xml"
	mxlPrimaryMediaType      = "application/vnd.recordare.musicxml+xml"
)

var (
	zipLocalMagic   = []byte("PK\x03\x04")
	zipEmptyMagic   = []byte("PK\x05\x06")
	zipSpannedMagic = []byte("PK\x07\x08")
)

type mxlBounds struct {
	maxCompressedBytes   uint64
	maxContainerXMLBytes uint64
	maxRootfileBytes     uint64
	maxTotalUncompressed uint64
	maxEntryCount        int
	maxCompressionRatio  uint64
	ratioBasisFloor      uint64
}

func defaultMXLBounds() mxlBounds {
	return mxlBounds{
		maxCompressedBytes:   maxMXLCompressedBytes,
		maxContainerXMLBytes: maxMXLContainerXMLBytes,
		maxRootfileBytes:     maxMXLRootfileBytes,
		maxTotalUncompressed: maxMXLTotalUncompressedBytes,
		maxEntryCount:        maxMXLEntryCount,
		maxCompressionRatio:  maxMXLCompressionRatio,
		ratioBasisFloor:      mxlCompressionRatioFloorBytes,
	}
}

func (b mxlBounds) checkCompressedSize(size int) error {
	if size <= 0 || uint64(size) > b.maxCompressedBytes {
		return score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf(".mxl archive size %d exceeds limit %d", size, b.maxCompressedBytes))
	}
	return nil
}

func (b mxlBounds) checkEntryCount(count int) error {
	if count <= 0 || count > b.maxEntryCount {
		return score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf(".mxl entry count %d exceeds limit %d", count, b.maxEntryCount))
	}
	return nil
}

func (b mxlBounds) checkCompressionRatio(compBasis, inflated uint64) error {
	if compBasis < b.ratioBasisFloor {
		compBasis = b.ratioBasisFloor
	}
	if inflated > compBasis*b.maxCompressionRatio {
		return score.NewDomainError(score.ErrUnsupportedMusicXML, ".mxl entry exceeds maximum compression ratio")
	}
	return nil
}

func (b mxlBounds) remainingBudget(totalRead uint64) uint64 {
	if totalRead >= b.maxTotalUncompressed {
		return 0
	}
	return b.maxTotalUncompressed - totalRead
}

type mxlPath struct {
	value string
}

func (p mxlPath) String() string { return p.value }

func (p mxlPath) isContainerManifest() bool {
	return strings.EqualFold(p.value, mxlContainerManifestPath)
}

func (p mxlPath) hasXMLExtension() bool {
	lower := strings.ToLower(p.value)
	return strings.HasSuffix(lower, ".musicxml") || strings.HasSuffix(lower, ".xml")
}

func parseMXLPath(raw string, allowDir bool) (mxlPath, error) {
	if err := rejectUnsafePathSyntax(raw, allowDir); err != nil {
		return mxlPath{}, err
	}
	trimmed := raw
	isDir := strings.HasSuffix(raw, "/")
	if isDir {
		trimmed = strings.TrimSuffix(raw, "/")
	}
	segs := strings.Split(trimmed, "/")
	for _, seg := range segs {
		if seg == "" || seg == ".." {
			return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("unsafe .mxl path %q", raw))
		}
	}
	for len(segs) > 0 && segs[0] == "." {
		segs = segs[1:]
	}
	if len(segs) == 0 {
		if allowDir {
			return mxlPath{}, nil
		}
		return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("empty .mxl path %q", raw))
	}
	cleaned := path.Clean(strings.Join(segs, "/"))
	if cleaned == "" || cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") {
		return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("unsafe .mxl path %q", raw))
	}
	return mxlPath{value: cleaned}, nil
}

func rejectUnsafePathSyntax(raw string, allowDir bool) error {
	if raw == "" {
		return score.NewDomainError(score.ErrUnsupportedMusicXML, "empty .mxl entry path")
	}
	for i := 0; i < len(raw); i++ {
		if raw[i] < 0x20 || raw[i] == 0x7f {
			return score.NewDomainError(score.ErrUnsupportedMusicXML, "control byte in .mxl path")
		}
	}
	if strings.ContainsRune(raw, '\\') || strings.HasPrefix(raw, "/") {
		return score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("unsafe .mxl path %q", raw))
	}
	if !allowDir && strings.HasSuffix(raw, "/") {
		return score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("trailing slash in .mxl path %q", raw))
	}
	if len(raw) >= 2 && isASCIIAlpha(raw[0]) && raw[1] == ':' {
		return score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("drive prefix in .mxl path %q", raw))
	}
	return nil
}

func isASCIIAlpha(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z')
}

type xmlMXLContainer struct {
	Rootfiles []xmlMXLRootfile `xml:"rootfiles>rootfile"`
}

type xmlMXLRootfile struct {
	FullPath  string `xml:"full-path,attr"`
	MediaType string `xml:"media-type,attr"`
}

type rootfileCandidate struct {
	path      mxlPath
	mediaType string
}

func (c rootfileCandidate) priority() (int, bool) {
	mt := strings.ToLower(strings.TrimSpace(c.mediaType))
	if semi := strings.IndexByte(mt, ';'); semi >= 0 {
		mt = strings.TrimSpace(mt[:semi])
	}
	switch {
	case mt == mxlPrimaryMediaType:
		return 1, true
	case mt == "" && c.path.hasXMLExtension():
		return 2, true
	case mt == "":
		return 3, true
	case mt == "application/xml" || mt == "text/xml":
		return 4, true
	default:
		return 0, false
	}
}

type mxlExtractor struct {
	bounds mxlBounds
}

func newMXLExtractor(bounds mxlBounds) mxlExtractor {
	return mxlExtractor{bounds: bounds}
}

func extractOrNormalizeXML(raw []byte) ([]byte, error) {
	if len(raw) == 0 {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "empty MusicXML payload")
	}
	if len(raw) >= 2 && raw[0] == 'P' && raw[1] == 'K' {
		if !bytes.HasPrefix(raw, zipLocalMagic) {
			return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "unsupported or corrupt ZIP container header")
		}
		return newMXLExtractor(defaultMXLBounds()).extractRootXML(raw)
	}
	if uint64(len(raw)) > maxMXLRootfileBytes {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "MusicXML payload exceeds 32 MiB limit")
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "empty MusicXML payload")
	}
	normalized, err := normalizeXMLPayload(raw)
	if err != nil {
		return nil, err
	}
	if len(bytes.TrimSpace(normalized)) == 0 {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "empty MusicXML payload")
	}
	return normalized, nil
}

func (e mxlExtractor) extractRootXML(raw []byte) ([]byte, error) {
	if err := e.bounds.checkCompressedSize(len(raw)); err != nil {
		return nil, err
	}
	zr, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("invalid .mxl ZIP archive: %v", err))
	}
	files, containerFile, err := e.indexEntries(zr)
	if err != nil {
		return nil, err
	}

	var totalRead uint64
	containerBytes, err := e.readBoundedEntry(containerFile, uint64(len(raw)), e.bounds.maxContainerXMLBytes, &totalRead)
	if err != nil {
		return nil, err
	}
	rootPath, err := e.resolveRootfilePath(containerBytes)
	if err != nil {
		return nil, err
	}
	rootFile, ok := files[rootPath.String()]
	if !ok {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("missing .mxl rootfile %q", rootPath.String()))
	}

	rootBytes, err := e.readBoundedEntry(rootFile, uint64(len(raw)), e.bounds.maxRootfileBytes, &totalRead)
	if err != nil {
		return nil, err
	}
	if hasZipSignature(rootBytes) {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "nested ZIP archive inside .mxl rootfile is not supported")
	}
	return normalizeXMLPayload(rootBytes)
}

func (e mxlExtractor) indexEntries(zr *zip.Reader) (map[string]*zip.File, *zip.File, error) {
	if err := e.bounds.checkEntryCount(len(zr.File)); err != nil {
		return nil, nil, err
	}
	files := make(map[string]*zip.File, len(zr.File))
	var containerMatches []*zip.File
	for _, f := range zr.File {
		if f.Flags&0x1 != 0 {
			return nil, nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "encrypted .mxl entry is not supported")
		}
		if f.Mode()&fs.ModeSymlink != 0 {
			return nil, nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "symlink .mxl entry is not supported")
		}
		isDir := f.FileInfo().IsDir()
		norm, err := parseMXLPath(f.Name, isDir)
		if err != nil {
			return nil, nil, err
		}
		if isDir {
			continue
		}
		key := norm.String()
		if _, exists := files[key]; exists {
			return nil, nil, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("duplicate .mxl entry %q", key))
		}
		files[key] = f
		if norm.isContainerManifest() {
			containerMatches = append(containerMatches, f)
		}
	}
	if len(containerMatches) != 1 {
		return nil, nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "missing or ambiguous META-INF/container.xml")
	}
	return files, containerMatches[0], nil
}

func (e mxlExtractor) readBoundedEntry(f *zip.File, rawLen uint64, entryLimit uint64, totalRead *uint64) ([]byte, error) {
	remaining := e.bounds.remainingBudget(*totalRead)
	effectiveLimit := entryLimit
	if remaining < effectiveLimit {
		effectiveLimit = remaining
	}
	if f.UncompressedSize64 > effectiveLimit {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, ".mxl entry exceeds decompressed size limit")
	}
	compBasis := f.CompressedSize64
	if compBasis == 0 || compBasis > rawLen {
		compBasis = rawLen
	}

	rc, err := f.Open()
	if err != nil {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("failed to open .mxl entry: %v", err))
	}
	defer func() { _ = rc.Close() }()

	data, err := io.ReadAll(io.LimitReader(rc, int64(effectiveLimit)+1))
	if err != nil {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("failed to read .mxl entry: %v", err))
	}
	if uint64(len(data)) > effectiveLimit {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, ".mxl entry exceeds decompressed size limit")
	}
	if err := e.bounds.checkCompressionRatio(compBasis, uint64(len(data))); err != nil {
		return nil, err
	}
	*totalRead += uint64(len(data))
	if *totalRead > e.bounds.maxTotalUncompressed {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, ".mxl cumulative decompressed size exceeds limit")
	}
	return data, nil
}

func (e mxlExtractor) resolveRootfilePath(containerBytes []byte) (mxlPath, error) {
	normalized, err := normalizeXMLPayload(containerBytes)
	if err != nil {
		return mxlPath{}, err
	}
	dec := newSafeXMLDecoder(bytes.NewReader(normalized))
	var rootSE xml.StartElement
	found := false
	for {
		tok, tokErr := dec.Token()
		if tokErr != nil {
			return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("malformed container.xml: %v", tokErr))
		}
		if dir, ok := tok.(xml.Directive); ok && hasEntityDirective(dir) {
			return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, "DTD ENTITY declarations are forbidden in container.xml")
		}
		if se, ok := tok.(xml.StartElement); ok {
			rootSE = se
			found = true
			break
		}
	}
	if !found || rootSE.Name.Local != "container" {
		return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, "invalid container.xml root element")
	}

	var manifest xmlMXLContainer
	if err := dec.DecodeElement(&manifest, &rootSE); err != nil && err != io.EOF {
		return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("failed to decode container.xml: %v", err))
	}

	var best mxlPath
	bestPriority := 0
	for _, rf := range manifest.Rootfiles {
		p, err := parseMXLPath(rf.FullPath, false)
		if err != nil {
			return mxlPath{}, err
		}
		prio, ok := (rootfileCandidate{path: p, mediaType: rf.MediaType}).priority()
		if !ok {
			continue
		}
		if bestPriority == 0 || prio < bestPriority {
			best = p
			bestPriority = prio
		}
	}
	if bestPriority == 0 {
		return mxlPath{}, score.NewDomainError(score.ErrUnsupportedMusicXML, "no supported MusicXML rootfile in container.xml")
	}
	return best, nil
}

func hasZipSignature(data []byte) bool {
	return bytes.HasPrefix(data, zipLocalMagic) ||
		bytes.HasPrefix(data, zipEmptyMagic) ||
		bytes.HasPrefix(data, zipSpannedMagic)
}
