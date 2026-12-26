# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-core`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)  
> **Bounded Domain:** `musicxml-core` (Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-core`)  
> **State Diagram:** `state_diagram_needed: false` *(stateless pure request/response transformation `[]byte -> (ImportResult, error)`; zero multi-state lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `musicxml` domain allows `["measure", "note", "score"]`, `pure: true`, `INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/score/span.go`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `cmd/jiwa-wasm/**`, `web/**`

---

## 1. First-Principles Domain Invariants

Before referencing `archive/zip`, `encoding/xml`, or `cmd/jiwa-cli`, `musicxml-core` is governed by **seven irreducible domain truths** enforced across a pure stateless pipeline:

$$\text{Import}: \text{RawBytes} \longrightarrow (\text{Score}_{\text{valid}} \times \text{SortedWarnings}) \;\cup\; \text{DomainError}$$

$$\text{Export}: \text{Score}_{\text{valid}} \longrightarrow \text{PartwiseXMLBytes} \;\cup\; \text{DomainError}$$

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time ($\mathbb{Q}$, Zero Floating-Point Semantics — `INV-RATIONAL-BEATS-MUSICXML`):**
   - Every imported note/rest duration, `<backup>`/`<forward>` cursor delta, measure capacity, and post-import span-reconciliation timeline beat is an exact reduced rational `measure.Fraction` (`Duration / (4 * Divisions)`).
   - Every `.mxl` security limit (compressed size, inflated size, entry count, cumulative total, and compression-ratio guard) is computed with exact **integer arithmetic** (`int64`/`uint64`). Zero `float32` or `float64` identifiers may appear anywhere in non-test files under `pkg/core/musicxml/`.
2. **Stdlib-Only Determinism & Zero Side Effects (`INV-MUSICXML-PURE`):**
   - `pkg/core/musicxml` imports **Go 1.27 standard library only** plus the ontology-permitted pure domains `measure`, `note`, and `score`.
   - Zero `os`, `os/exec`, `net`, `net/http`, `syscall/js`, `time`, or `rand` imports (specifically use `io/fs.ModeSymlink`, never `os.ModeSymlink`). Identical input bytes MUST always yield byte-identical `Score` JSON and deterministically sorted `Warning` slices across native CLI and WASM builds.
3. **Hostile-Input-First Container Containment (Zero Panics, Bounded Memory):**
   - An untrusted byte stream must be classified *before* whitespace trimming or BOM stripping:
     - Empty/whitespace -> `ErrUnsupportedMusicXML`.
     - `PK\x03\x04` -> `.mxl` container extraction.
     - `PK\x05\x06` (empty ZIP), `PK\x07\x08` (spanned ZIP), `PK\x01\x02`, or any other `PK*` prefix -> immediate `ErrUnsupportedMusicXML`.
   - Memory allocated during extraction is hard-bounded regardless of spoofed ZIP headers: `<= 16 MiB` compressed input, `<= 128` entries, `<= 64 KiB` `container.xml`, `<= 32 MiB` rootfile XML, `<= 32 MiB` cumulative decompressed bytes, and integer compression ratio `<= 200x` with a `1 KiB` compressed-size floor (safe for real MusicXML 25x–40x compression ratios such as `mozart-k155-mvt1.mxl` at `38.35x`).
   - Archive headers (`UncompressedSize64`, `CompressedSize64`) are never trusted alone: oversized headers fast-reject, `CompressedSize64` is clamped to `min(CompressedSize64, uint64(len(raw)))` (or `uint64(len(raw))` when zero), and every read is hard-capped with `io.LimitReader(rc, int64(limit)+1)`.
   - Encrypted entries (`f.Flags&0x1 != 0`), symlinks (`f.Mode()&fs.ModeSymlink != 0`), nested ZIP rootfiles (`PK\x03\x04` / `PK\x05\x06` / `PK\x07\x08`), and DTD `<!ENTITY` / XXE expansions always return `ErrUnsupportedMusicXML`.
4. **Zip-Slip-Free Path Canonicalization & Unambiguous Manifest Resolution:**
   - Every archive entry path and every `<rootfile full-path>` in `META-INF/container.xml` is parsed into a validated `mxlPath` **before** calling `path.Clean`: rejecting empty strings, NUL (`\x00`), ASCII control bytes (`< 0x20` or `0x7f`), backslashes (`\`), leading `/`, trailing `/` (permitted only on directory entries skipped from lookup), Windows drive prefixes (`[A-Za-z]:`), empty segments (`//`), and any `".."` segment (e.g., `../escape.xml`, `a/../score.xml`, `sub/../../escape.xml`). Leading `./` prefixes are stripped only after segment validation.
   - Duplicate normalized file paths (e.g., `score.xml` + `./score.xml`) and case-insensitive `meta-inf/container.xml` collisions (`META-INF/container.xml` + `meta-inf/container.xml`) are rejected with `ErrUnsupportedMusicXML`.
   - Unique case-insensitive `meta-inf/container.xml` is accepted when no exact duplicate exists.
   - `<rootfile>` selection obeys a strict 4-tier priority matrix, ignoring nested archive MIME (`application/vnd.recordare.musicxml`) and non-XML MIME types (`application/pdf`, `image/*`, `audio/*`):
     1. `media-type == "application/vnd.recordare.musicxml+xml"`
     2. `media-type == ""` and `full-path` ends in `.musicxml` or `.xml` (case-insensitive)
     3. `media-type == ""` (any validated non-empty `full-path`)
     4. `media-type == "application/xml"` or `"text/xml"`
5. **Character Encoding & XML Safety Normalization:**
   - Both `META-INF/container.xml` and the MusicXML payload (whether extracted from `.mxl` or passed as raw XML) undergo BOM normalization: strip UTF-8 BOM (`\xEF\xBB\xBF`); detect UTF-16 LE (`\xFF\xFE`) or UTF-16 BE (`\xFE\xFF`) BOM, reject odd remaining byte lengths with `ErrUnsupportedMusicXML`, and decode to UTF-8 via stdlib `encoding/binary`, `unicode/utf16`, and `unicode/utf8`.
   - XML decoding uses a single-pass `xml.Decoder` with `Entity == nil` and a strict `CharsetReader` supporting `utf-8`, `utf-16`/`utf-16le`/`utf-16be`, `us-ascii`, and `iso-8859-1`/`latin1`, rejecting unknown charsets (e.g., `Shift_JIS`) and internal `<!ENTITY` DTD directives with `ErrUnsupportedMusicXML`.
6. **Per-Staff, Pitch-Anchored Span Capture (Zero Rest Anchoring, Zero Cross-Staff Leakage):**
   - Pending dynamics (`pendingDynByStaff`), pending wedge starts (`pendingWedgeStartByStaff`), pending wedge stops (`pendingWedgeStopByStaff`), and last emitted pitched event IDs (`lastEmittedIDByStaff`) are strictly indexed by `staffIdx ∈ [0..staffCount-1]`.
   - `pendingWedgeStartByStaff` and `openWedge` persist across measure boundaries within `parseXMLPart`; `pendingDynByStaff` is measure-scoped.
   - Rest events (`ev.IsRest()`) NEVER consume `pendingDynByStaff[sIdx]`, `pendingWedgeStartByStaff[sIdx]`, or `pendingWedgeStopByStaff[sIdx]`, and NEVER overwrite `lastEmittedIDByStaff[sIdx]`.
   - Any dynamic still pending at `finalizeImportedMeasure` emits `Warning{Code: WarnUnclosedSpan, MeasureNumber: st.mNum, PartName: st.pName, Element: "dynamic", ...}` and clears. Any unanchored `pendingWedgeStartByStaff` or unclosed `openWedge` at end of `parseXMLPart` emits `Warning{Code: WarnUnclosedSpan, PartName: pName, Element: "wedge", ...}` in deterministic staff order.
7. **Post-Import Span Reconciliation Guarantee (`Score.Validate() == nil`):**
   - Because `pkg/core/score/span.go` is frozen and `NormalizeGaps` discards rests and trims/omits events beyond bar capacity, `reconcileImportedSpans(s)` runs immediately before `s.Validate()` in `importMusicXML`.
   - It mirrors **every** invariant of `score.SpanIntegritySpec` and `UniqueIDSpec` for `s.Spans`: valid `sp.Validate()`, unique `SpanID`, live `StartEventID` on `sp.StaffID`, contiguous same-pitch non-branching `SpanTie` (stripping lyrics on surviving tie continuations), strictly ordered pitched `SpanSlur`, unique `(StaffID, StartEventID)` `SpanDynamic`, and non-overlapping strictly ordered `SpanHairpin`.
   - Every dropped span appends `Warning{Code: WarnUnclosedSpan, MeasureNumber, PartName, Element: string(sp.Kind), Message}` and all warnings are deterministically sorted via `sortWarnings`.
   - Scope discipline: never mask Slice 2–8 `WarnUnsupportedElement` warnings (`grace`, `repeat`, etc.) and never alter `note.Voice.NormalizeGaps` overlap behavior.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

`musicxml-core` owns zero persistent mutable session state or multi-stage lifecycle transitions. `MusicXMLCodec.Import` is a pure mathematical function over an immutable `[]byte` input producing a freshly constructed `*score.Score` (or `DomainError`) with zero side effects; accordingly `state_diagram_needed: false` is explicitly preserved from `01`, `02b`, and `04a`, and no `05a-musicxml-core-state.excalidraw` diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/musicxml`)

All production logic lives inside `pkg/core/musicxml` and decomposes into cohesive, Deep-Module files adhering to `coding-ontology/v1` ceilings (`fn <= 50 LOC`, `nesting <= 3`, `file <= 500 LOC`, flat guard clauses).

### 2.1 File Layout & Responsibilities

| File | Responsibility | Allowed Imports |
| :--- | :--- | :--- |
| `pkg/core/musicxml/codec.go` *(existing)* | `XMLCodec` (2-method ISP port), `MusicXMLCodec`, `Warning`, `WarningCode`, `ImportResult`, `sortWarnings` | stdlib + `score` |
| `pkg/core/musicxml/encoding.go` *(new)* | `xmlPayload` normalization (UTF-8/UTF-16 LE/BE BOM transcoding, odd-length guard), `mxlCharsetReader` (`utf-8`, `utf-16*`, `us-ascii`, `iso-8859-1`/`latin1`), `newSafeXMLDecoder` (`Entity == nil`), `hasEntityDirective` | stdlib + `score` |
| `pkg/core/musicxml/mxl.go` *(new)* | `mxlBounds` value object, `mxlPath` value object, `rootfileCandidate` 4-tier selector, `mxlExtractor` container unpacker (magic bytes, zip indexing, duplicate/symlink/encrypted checks, `io.LimitReader` bounded inflation, nested-ZIP guard) | stdlib (`archive/zip`, `io/fs`, `path`, etc.) + `score` |
| `pkg/core/musicxml/reconcile.go` *(new)* | `spanReconciler` + `importTimelineSlot` exact rational timeline index (`s.EffectiveCapacity(mIdx)`), mirroring `score.SpanIntegritySpec` and emitting sorted `WarnUnclosedSpan` warnings | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/import.go` *(updated)* | Entry-point dispatch (`extractOrNormalizeXML`), single-pass `newSafeXMLDecoder` + `DecodeElement(&doc, &se)` with `<!ENTITY` guard, part-scoped `staffPendingSpans` initialization, `reconcileImportedSpans` call before `s.Validate()` | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/import_measure.go` *(updated)* | `staffPendingSpans` value/state methods, pitch-anchored rest deferral in `handleImportedNote`, per-staff wedge stop & unconsumed dynamic warning emission in `finalizeImportedMeasure` | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/import_types.go` *(existing)* | Unexported XML wire DTOs & pitch/clef/dynamic helpers (unchanged public surface) | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/export.go` *(existing)* | Unchanged `<score-partwise version="4.0">` serializer (`.mxl` export explicitly out of scope) | stdlib + `measure`, `note`, `score` |

### 2.2 Pure Pipeline Decomposition

#### Step A — Input Classification & `.mxl` Container Extraction (`mxl.go`)
1. **Raw prefix check (before `TrimSpace` / BOM strip):**
   - `len(raw) == 0` -> `ErrUnsupportedMusicXML`.
   - `len(raw) >= 2 && raw[0] == 'P' && raw[1] == 'K'`:
     - If `!bytes.HasPrefix(raw, []byte("PK\x03\x04"))`: reject (`PK\x05\x06`, `PK\x07\x08`, `PK\x01\x02`, truncated `PK*`) with `ErrUnsupportedMusicXML`.
     - Otherwise invoke `newMXLExtractor(defaultMXLBounds()).extractRootXML(raw)`.
   - Non-PK raw XML: enforce `len(raw) <= maxMXLRootfileBytes` (`32 MiB`) and `len(bytes.TrimSpace(raw)) > 0`.
2. **Archive indexing (`mxlExtractor.indexEntries`):**
   - Check `bounds.checkCompressedSize(len(raw))` (`<= 16 MiB`) before `zip.NewReader(bytes.NewReader(raw), int64(len(raw)))`.
   - Check `bounds.checkEntryCount(len(zr.File))` (`<= 128`).
   - For every `f` in `zr.File`:
     - Reject encrypted (`f.Flags&0x1 != 0`) and symlink (`f.Mode()&fs.ModeSymlink != 0`).
     - Validate path via `parseMXLPath(f.Name, f.FileInfo().IsDir())` (rejects `..`, `\`, `/`, drives, NUL, control chars on BOTH files and directories; skips directories from the file map after validating their path).
     - Reject duplicate normalized file paths (`_, exists := files[norm]`).
     - Collect entries matching `norm.isContainerManifest()` (`strings.EqualFold(norm.String(), "META-INF/container.xml")`); reject if `len(containerMatches) != 1` (catches both missing `container.xml` and case-insensitive collisions like `META-INF/container.xml` + `meta-inf/container.xml`).
3. **Bounded entry reader (`mxlExtractor.readBoundedEntry`):**
   - Compute `remaining := bounds.maxTotalUncompressed - totalRead`; `effectiveLimit := min(entryLimit, remaining)`.
   - Fast-reject `f.UncompressedSize64 > effectiveLimit` before calling `f.Open()`.
   - Compute safe compressed basis:
     ```go
     compBasis := f.CompressedSize64
     if compBasis == 0 || compBasis > uint64(len(raw)) {
         compBasis = uint64(len(raw))
     }
     if compBasis < bounds.ratioBasisFloor {
         compBasis = bounds.ratioBasisFloor // 1024 B
     }
     ```
   - Read via `io.ReadAll(io.LimitReader(rc, int64(effectiveLimit)+1))`.
   - Reject if `uint64(len(data)) > effectiveLimit` (catches spoofed small `UncompressedSize64` headers before OOM).
   - Enforce `bounds.checkCompressionRatio(compBasis, uint64(len(data)))` (`inflated > compBasis * 200` — strictly overflow-safe in `uint64` because `compBasis <= 16 MiB`, so `compBasis * 200 <= 3.36e9 << 2^64`).
   - Increment `totalRead += uint64(len(data))` and reject if `totalRead > bounds.maxTotalUncompressed`.
4. **Manifest parsing & rootfile resolution (`mxlExtractor.resolveRootfilePath`):**
   - Inflate `container.xml` with `entryLimit = maxMXLContainerXMLBytes` (`64 KiB`).
   - Normalize BOM/UTF-16 (`normalizeXMLPayload`) and decode `<container><rootfiles><rootfile full-path="..." media-type="..."/>` using `newSafeXMLDecoder` (also checking `hasEntityDirective`).
   - Validate **every** `<rootfile full-path>` with `parseMXLPath(rf.FullPath, false)` so any manifest attempting Zip-Slip fails immediately.
   - Rank valid candidates via `rootfileCandidate.priority() (int, bool)` across Tiers 1–4, picking the lowest tier number (preserving document order on ties). If none match, return `ErrUnsupportedMusicXML`.
   - Look up normalized target path in `files` (exact match); if missing, return `ErrUnsupportedMusicXML`.
5. **Rootfile inflation & nested-ZIP check:**
   - Inflate target entry with `entryLimit = maxMXLRootfileBytes` (`32 MiB`, clamped by remaining total budget).
   - Reject if inflated payload begins with `PK\x03\x04`, `PK\x05\x06`, or `PK\x07\x08` (nested `.mxl` guard).
   - Return normalized UTF-8 XML bytes via `normalizeXMLPayload`.

#### Step B — Single-Pass Safe XML Decoding (`encoding.go` & `import.go`)
1. `normalizeXMLPayload(raw []byte) (xmlBytes []byte, err error)`:
   - Strip `\xEF\xBB\xBF` UTF-8 BOM.
   - If `\xFF\xFE` (UTF-16 LE) or `\xFE\xFF` (UTF-16 BE): require `(len(raw)-2)%2 == 0` (else `ErrUnsupportedMusicXML`), decode `[]uint16` via `encoding/binary` + `unicode/utf16.Decode`, and encode runes via `unicode/utf8.AppendRune` into a UTF-8 buffer.
2. `newSafeXMLDecoder(r io.Reader) *xml.Decoder`:
   - Configures `dec.Strict = true`, `dec.Entity = nil`, and `dec.CharsetReader = mxlCharsetReader`.
   - `mxlCharsetReader(charset string, input io.Reader) (io.Reader, error)`:
     - `utf-8`, `utf8`, `utf-16`, `utf-16le`, `utf-16be` -> `(input, nil)` (BOM-transcoded payloads are already UTF-8).
     - `us-ascii`, `ascii` -> `asciiValidatingReader{r: input}` (rejects bytes `>= 0x80`).
     - `iso-8859-1`, `latin1`, `latin-1`, `iso8859-1` -> `latin1ToUTF8Reader{r: input}` (maps each byte `b` to `utf8.EncodeRune(rune(b))`).
     - Any other charset (e.g. `Shift_JIS`) -> `score.NewDomainError(score.ErrUnsupportedMusicXML, ...)`.
3. Root element & XXE directive check in `importMusicXML`:
   - Loop `dec.Token()`: if `xml.Directive` matches `hasEntityDirective(dir)` (case-insensitive `<!ENTITY`), return `ErrUnsupportedMusicXML`.
   - On first `xml.StartElement`: reject `score-timewise` or any tag `!= "score-partwise"`; otherwise run `dec.DecodeElement(&doc, &se)` directly on the same decoder so `CharsetReader` and `Entity == nil` apply seamlessly in a single pass.

#### Step C — Per-Staff Pitch-Anchored Span Capture (`import.go` & `import_measure.go`)
1. Introduce `staffPendingSpans` owned per part (`staffCount` slots):
   - `pendingDyn []*score.DynamicLevel` (cleared at end of each measure, emitting `WarnUnclosedSpan` for any leftover slot).
   - `pendingWedgeStart []*score.HairpinDirection` (persists across measures; cleared at end of part, emitting `WarnUnclosedSpan` for any leftover slot).
   - `pendingWedgeStop []bool` (measure-scoped; flushed at measure end against `lastPitchedID[sIdx]`).
   - `lastPitchedID []score.NodeID` (tracks the latest pitched note `EventID` on each staff).
   - `openWedge map[int]openWedgeEntry` (persists across measures; remaining entries flushed at end of part in deterministic staff index order `0..staffCount-1`).
2. In `handleImportedNote`:
   - Build `ev := buildImportedEvent(...)`.
   - Guard clause: if `ev.IsNote()` (never on `ev.IsRest()`), call `st.spans.attachToPitchedNote(st.s, sIdx, stID, score.NodeID(evID))`:
     - Consumes `pendingDyn[sIdx]` -> appends `SpanDynamic`.
     - Consumes `pendingWedgeStart[sIdx]` -> opens `openWedge[sIdx]` (if an older `openWedge[sIdx]` was still unclosed, records `WarnUnclosedSpan` before replacing so no wedge silently vanishes).
     - Updates `lastPitchedID[sIdx] = score.NodeID(evID)`.
     - Consumes `pendingWedgeStop[sIdx]` -> if `openWedge[sIdx]` exists and `w.startID != score.NodeID(evID)`, appends `SpanHairpin` and deletes `openWedge[sIdx]`.
3. On `<wedge type="stop"/>` inside `<direction>`:
   - Check `openWedge[dirStaffIdx]`: if `lastPitchedID[dirStaffIdx]` is non-empty and `!= w.startID`, immediately emit `SpanHairpin` and delete `openWedge[dirStaffIdx]`; otherwise set `pendingWedgeStop[dirStaffIdx] = true`.
4. At `finalizeImportedMeasure`:
   - Flush `pendingWedgeStop` per staff (`0..staffCount-1`) against `lastPitchedID[sIdx]`, then flush unconsumed `pendingDyn[sIdx]` into `WarnUnclosedSpan` (`Element: "dynamic"`, `MeasureNumber: st.mNum`, `PartName: st.pName`).
   - Reset `pendingDyn` and `pendingWedgeStop` for the next measure while preserving `pendingWedgeStart` and `openWedge`.

#### Step D — Deterministic Post-Import `spanReconciler` (`reconcile.go`)
- Runs immediately before `s.Validate()` in `importMusicXML`.
- Builds an exact rational timeline map (`map[score.NodeID]importTimelineSlot`) plus `staffPartName map[score.NodeID]string` using `s.EffectiveCapacity(mIdx)` and `measure.Fraction`.
- Iterates `s.Spans` in stable order through focused per-kind methods (`acceptTie`, `acceptSlur`, `acceptDynamic`, `acceptHairpin`), tracking `seenSpanID`, `tieOut`, `tieIn`, `seenDyn`, and `hairpinsByStaff`:
  - Rejects any span failing `sp.SpanID == ""`, duplicate `sp.SpanID`, `sp.Validate()`, missing `StartEventID`, wrong `StaffID`, or kind-specific `SpanIntegritySpec` rule.
  - Every rejected span records `Warning{Code: WarnUnclosedSpan, MeasureNumber: mNum, PartName: pName, Element: string(sp.Kind), Message: reason}`.
  - For every surviving `tieIn` event, strips any remaining `ev.Lyrics` so `SpanIntegritySpec` ("tied continuation event cannot carry lyrics") can never fail.
- Replaces `s.Spans = kept` and merges reconciliation warnings into `warnings` before `sortWarnings(warnings)`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

| Adapter / Layer | Owned By | Boundary Behavior |
| :--- | :--- | :--- |
| **`cmd/jiwa-cli` (`import-xml`)** | `musicxml-core` | Thin shell reading raw bytes via `os.ReadFile(path)` or `io.ReadAll(stdin)` (`target == "-"`), invoking `(musicxml.MusicXMLCodec{}).Import(raw)`, writing `ImportResult` JSON to stdout or `score.DomainError` JSON to stderr with exit code `1`. Zero UTF-8 string conversion on input bytes (`FX-4.B1`). |
| **`archive/zip` & `encoding/xml`** | Go stdlib (inside `pkg/core/musicxml`) | Isolated inside `mxl.go` and `encoding.go` behind `extractOrNormalizeXML`; callers outside `pkg/core/musicxml` only ever see `XMLCodec.Import([]byte)`. |
| **WASM Bridge & Web File Picker** | `wasm-bridge` (Wave 2) & `web-editor-import` (Wave 3) | Out of `musicxml-core` write scope; consume `MusicXMLCodec.Import(raw []byte)` verbatim with zero duplicated ZIP logic. |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contract (ISP: 2 Methods `<= 4`)

The public interface contract in `pkg/core/musicxml/codec.go` remains **100% backward-compatible** with zero added methods:

```go
// XMLCodec defines bounded MusicXML / MXL import and MusicXML export (2 methods <= 4).
type XMLCodec interface {
	Import(raw []byte) (ImportResult, error)
	Export(s *score.Score) ([]byte, error)
}
```

- **Input (`Import(raw []byte)`):** Accepts either uncompressed `<score-partwise>` MusicXML bytes (UTF-8, UTF-8 BOM, UTF-16 LE/BE BOM, US-ASCII, ISO-8859-1) OR compressed `.mxl` ZIP container bytes (`PK\x03\x04`).
- **Success Output (`ImportResult`):** `{ Ok: true, Score: *score.Score, Warnings: []Warning }` where `Score.Validate() == nil` always holds and `Warnings` is non-nil (`[]Warning{}` when empty) and sorted by `Warning.SortKey()`.
- **Error Output:** `*score.DomainError` wrapping `score.ErrUnsupportedMusicXML` for all malformed/unsupported XML, bad encodings, XXE directives, invalid `.mxl` manifests, and all 11 red-team negative ZIP classes (zero panics).

### 4.2 Frozen Integer Security Constants Schema (`pkg/core/musicxml/mxl.go`)

| Constant | Value | Purpose |
| :--- | :---: | :--- |
| `maxMXLCompressedBytes` | `16 << 20` (`16,777,216 B`) | Hard cap on compressed `.mxl` input length before `zip.NewReader` |
| `maxMXLContainerXMLBytes` | `64 << 10` (`65,536 B`) | Hard cap on `META-INF/container.xml` inflated bytes |
| `maxMXLRootfileBytes` | `32 << 20` (`33,554,432 B`) | Hard cap on extracted rootfile XML and raw XML input |
| `maxMXLTotalUncompressedBytes` | `32 << 20` (`33,554,432 B`) | Cumulative decompressed cap across `container.xml` + rootfile |
| `maxMXLEntryCount` | `128` | Maximum entries allowed in `zr.File` |
| `maxMXLCompressionRatio` | `200` | Maximum integer ratio `inflated / max(compBasis, 1024)` |
| `mxlCompressionRatioFloorBytes` | `1 << 10` (`1,024 B`) | Minimum compressed basis floor so tiny valid XML entries do not false-fail |

### 4.3 `Warning` & `DomainError` JSON Wire Schema (Unchanged)

```json
{
  "ok": true,
  "score": { "schemaVersion": "2.0", "nextId": 42, "parts": [], "measureMap": [], "spans": [] },
  "warnings": [
    {
      "code": "WarnUnclosedSpan",
      "measureNumber": 29,
      "partName": "Violoncello",
      "element": "dynamic",
      "message": "ignored dynamic with no following pitched note in measure"
    }
  ]
}
```

---

## 5. 12-Factor App / Agent Compliance

| Factor | `musicxml-core` Enforcement |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Zero external Go dependencies (`go.mod` unchanged); stdlib `archive/zip`, `encoding/xml`, `encoding/binary`, `unicode/utf16`, `unicode/utf8`, `io/fs`, `path` only (`INV-MUSICXML-PURE`). |
| **III. Config** | Security caps encapsulated in immutable `mxlBounds` value object (`defaultMXLBounds()`) with zero environment-variable mutation or hidden globals. |
| **VI. Stateless Processes** | `MusicXMLCodec.Import` holds zero mutable package state; concurrent calls pass `go test -race -count=1 ./...` cleanly. |
| **IX. Disposability** | Every ZIP entry reader (`io.ReadCloser`) is closed deterministically via `defer rc.Close()` inside helper scopes; oversized reads abort at `limit+1` bytes without leaking memory. |
| **X. Dev/Prod Parity** | Identical Go source compiles into native `cmd/jiwa-cli` and `GOOS=js GOARCH=wasm` `cmd/jiwa-wasm`, guaranteeing byte-identical CLI↔WASM output. |
| **XI. Structured Logs & Diagnostics** | Pure `pkg/core/musicxml` performs zero stdout/stderr I/O; every non-fatal coercion returns a structured, deterministically sorted `Warning` (`Warning.SortKey()`), and every failure returns a typed `score.DomainError`. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new domain type in `pkg/core/musicxml` owns explicit behavioral methods (zero anemic `0`-method domain structs; private XML unmarshaling wire DTOs remain strictly internal to `encoding/xml` decoding):

- **Value Object (`mxlBounds` & `mxlPath` in `pkg/core/musicxml/mxl.go`):**
  - *Justification (Pull Precondition):* Multiple call sites validate ZIP sizes, entry limits, cumulative decompressed budgets, and Zip-Slip paths. Encapsulating bounds in `mxlBounds` (`checkCompressedSize`, `checkEntryCount`, `checkCompressionRatio`, `remainingBudget`) and canonical paths in `mxlPath` (`parseMXLPath`, `String`, `isContainerManifest`, `hasXMLExtension`) enforces "parse, don't validate" at the archive boundary and allows deterministic unit testing of off-by-one limits (`128` vs `129`, `64 KiB` vs `64 KiB + 1`, `40x` vs `> 200x`) without global flags.
- **Policy / Strategy (`rootfileCandidate` in `pkg/core/musicxml/mxl.go` & `mxlCharsetReader` in `pkg/core/musicxml/encoding.go`):**
  - *Justification (Pull Precondition):* MusicXML 3.1/4.0 manifests combine 4 priority tiers of `media-type` and extension rules, while XML payloads span 4 distinct character-encoding families. `rootfileCandidate.priority() (int, bool)` isolates MIME/extension ranking from XML scanning, and `asciiValidatingReader` / `latin1ToUTF8Reader` implement `io.Reader` cleanly behind `xml.Decoder.CharsetReader`.
- **Domain Service / Specification Mirror (`spanReconciler` in `pkg/core/musicxml/reconcile.go`):**
  - *Justification (Pull Precondition):* `pkg/core/score/span.go` is frozen, yet imported scores must satisfy all 4 span-kind invariants of `score.SpanIntegritySpec` while producing structured `WarnUnclosedSpan` diagnostics. `spanReconciler` encapsulates the exact rational timeline (`importTimelineSlot`) and per-kind acceptance predicates (`reconcile`, `acceptTie`, `acceptSlur`, `acceptDynamic`, `acceptHairpin`), keeping each method `< 50` LOC and `nesting <= 3`.
- **Stateful Parser Value Object (`staffPendingSpans` in `pkg/core/musicxml/import_measure.go`):**
  - *Justification (Pull Precondition):* Eliminates the scalar cross-staff bug by encapsulating per-staff dynamic/wedge deferral (`setDynamic`, `setWedgeStart`, `recordWedgeStop`, `attachToPitchedNote`, `flushMeasure`, `flushPart`) so `parseXMLPart` and `handleImportedNote` remain flat, readable, and free of cross-staff index mistakes.
- **Facade / Domain Service (`MusicXMLCodec` implementing `XMLCodec` in `pkg/core/musicxml/codec.go`):**
  - *Justification:* Registered in `docs/ontology.cue`; hides `.mxl` extraction, BOM/charset decoding, XML parsing, per-staff span capture, and post-import span reconciliation behind a 2-method Deep Module interface (`Import`, `Export`).
