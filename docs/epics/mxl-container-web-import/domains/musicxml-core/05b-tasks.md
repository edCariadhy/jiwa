# 05b. Implementation Task DAG — `musicxml-core` (`mxl-container-web-import`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)  
> **Bounded Domain:** `musicxml-core` (Wave 1)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/score/span.go`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `cmd/jiwa-wasm/**`, `web/**`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **MXL-01** | Hardened `.mxl` ZIP Extractor, Path Guard & BOM/Charset Decoder | `[]` | `AC-1`, `AC-2` (`FX-1.*`, `FX-2.*`) |
| **MXL-02** | Per-Staff Pitch-Anchored Span Capture & Rest Deferral | `["MXL-01"]` | `AC-3` (`FX-3.1`–`FX-3.5`, `FX-3.B1`, `FX-3.B3`) |
| **MXL-03** | Deterministic Post-Import `spanReconciler` Before `Score.Validate()` | `["MXL-02"]` | `AC-3` (`FX-3.6`, `FX-3.B2`) |
| **MXL-04** | 8-Score Corpus `.mxl` End-to-End & Binary Stdin CLI Suite | `["MXL-03"]` | `AC-4` (`FX-4.1`–`FX-4.8`, `FX-4.B1`, `FX-4.B2`) |
| **MXL-05** | Domain Purity, Rational Invariant, Ontology & Frozen-Boundary Gate | `["MXL-04"]` | `AC-5` (`FX-5.1`–`FX-5.4`) |

---

## 2. Detailed Task Specifications

### `MXL-01` — Hardened `.mxl` ZIP Extractor, Path Guard & BOM/Charset Decoder
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/musicxml/encoding.go` *(new)*
  - `pkg/core/musicxml/mxl.go` *(new)*
  - `pkg/core/musicxml/import.go` *(entry-point dispatch + single-pass `newSafeXMLDecoder` + `<!ENTITY` guard + 32 MiB raw cap)*
  - `pkg/core/musicxml/mxl_test.go` *(new — unit, boundary & all 11 red-team negative ZIP classes)*
- **Implementation Requirements:**
  - Author `pkg/core/musicxml/encoding.go`:
    - `normalizeXMLPayload(raw []byte) ([]byte, error)`: strips UTF-8 BOM (`\xEF\xBB\xBF`), detects UTF-16 LE (`\xFF\xFE`) and UTF-16 BE (`\xFE\xFF`) BOMs, rejects odd remaining byte length with `score.ErrUnsupportedMusicXML` (`FX-1.B1`), and decodes to UTF-8 via stdlib `encoding/binary`, `unicode/utf16`, and `unicode/utf8`.
    - `newSafeXMLDecoder(r io.Reader) *xml.Decoder` (`Strict = true`, `Entity = nil`, `CharsetReader = mxlCharsetReader`) supporting `utf-8`, `utf-16`/`utf-16le`/`utf-16be`, `us-ascii` (`asciiValidatingReader`), and `iso-8859-1`/`latin1` (`latin1ToUTF8Reader`), rejecting unknown encodings (e.g. `Shift_JIS`, `FX-1.B2`) with `score.ErrUnsupportedMusicXML`.
    - `hasEntityDirective(dir xml.Directive) bool` rejecting internal DTD `<!ENTITY` declarations (case-insensitive) while preserving standard MusicXML `<!DOCTYPE score-partwise PUBLIC ...>` headers (`FX-2.10`).
  - Author `pkg/core/musicxml/mxl.go` using Go stdlib only (`archive/zip`, `bytes`, `encoding/xml`, `fmt`, `io`, `io/fs`, `path`, `strings`) and **zero** `float32`/`float64` or `os` imports:
    - `mxlBounds` value object with constants `16 MiB` compressed, `64 KiB` `container.xml`, `32 MiB` rootfile & cumulative total, `128` entries, `200x` ratio, `1 KiB` basis floor, and methods `checkCompressedSize`, `checkEntryCount`, `checkCompressionRatio`, `remainingBudget`.
    - `mxlPath` value object (`parseMXLPath(raw string, allowDir bool) (mxlPath, error)`) enforcing pre-`path.Clean` Zip-Slip checks: reject empty, NUL, control bytes `< 0x20` or `0x7f`, `\`, leading `/`, trailing `/` (on files and `full-path`), Windows drive prefixes (`[A-Za-z]:`), empty segments, and any `".."` segment; strip leading `./` only afterward.
    - `rootfileCandidate` with `priority() (int, bool)` implementing the 4-tier `<rootfile>` selection matrix and skipping `application/vnd.recordare.musicxml`, `application/pdf`, `image/*`, `audio/*`.
    - `mxlExtractor` handling magic-byte routing (`PK\x03\x04` vs `PK\x05\x06`/`PK\x07\x08`/`PK*`), `f.Flags&0x1 != 0` encrypted guard, `f.Mode()&fs.ModeSymlink != 0` symlink guard, duplicate normalized paths & case-insensitive `meta-inf/container.xml` collision rejection, header fast-reject + `io.LimitReader(rc, int64(limit)+1)` bounded inflation with clamped `compBasis`, cumulative decompressed cap (`FX-2.B3`), and nested-ZIP rootfile guard (`PK\x03\x04`/`PK\x05\x06`/`PK\x07\x08`).
  - Update `importMusicXML` in `pkg/core/musicxml/import.go` to classify raw bytes before `TrimSpace`/BOM strip, enforce `32 MiB` cap on raw XML, extract `.mxl` root XML, normalize BOM/UTF-16, check `hasEntityDirective`, and decode `<score-partwise>` in a single pass via `dec.DecodeElement(&doc, &se)`.
  - Author `pkg/core/musicxml/mxl_test.go` covering every fixture in `FX-1.1`–`FX-1.10`, `FX-1.B1`–`FX-1.B6`, `FX-2.1`–`FX-2.11`, and `FX-2.B1`–`FX-2.B4` (including `128` pass vs `129` fail, `64 KiB` pass vs `64 KiB + 1 B` fail, `40x` pass vs `> 200x` fail, and bogus small/large `UncompressedSize64`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestMXL(Container|Rootfile|Encoding|BOM|Security|Negative|Bounds)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All 10 positive container/encoding fixtures, all 6 encoding/manifest boundary cases, all 11 red-team negative ZIP classes, and all 4 bounds mutant killers pass with `-race`, zero panics, and zero regressions in `TestMusicXMLRoundTripAndWarningMatrix`.

---

### `MXL-02` — Per-Staff Pitch-Anchored Span Capture & Rest Deferral
- **`deps`:** `["MXL-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/import_measure.go`
  - `pkg/core/musicxml/reconcile_test.go` *(new — `FX-3.1`–`FX-3.5`, `FX-3.B1`, `FX-3.B3`)*
- **Implementation Requirements:**
  - Introduce `staffPendingSpans` in `pkg/core/musicxml/import_measure.go` sized to `staffCount` with methods `setDynamic`, `setWedgeStart`, `recordWedgeStop`, `attachToPitchedNote`, `flushMeasure`, and `flushPart`, replacing scalar `pendingDyn`, `pendingWedgeStart`, and `pendingWedgeStop` on `measureParseState`.
  - Scope `pendingWedgeStart` and `openWedge` per staff across measure boundaries inside `parseXMLPart`; scope `pendingDyn` and `pendingWedgeStop` per staff per measure.
  - In `handleImportedNote`, guard dynamic/wedge attachment and `lastPitchedID` update behind `ev.IsNote()`: rest events (`ev.IsRest()`) MUST leave `pendingDyn[sIdx]`, `pendingWedgeStart[sIdx]`, `pendingWedgeStop[sIdx]`, and `lastPitchedID[sIdx]` untouched so directions defer to the next pitched note on the same staff.
  - In `finalizeImportedMeasure`, call `st.spans.flushMeasure(...)` to close any pending wedge stop against `lastPitchedID[sIdx]` (`endID != "" && endID != w.startID`), clear unconsumed `pendingDyn[sIdx]`, and append `Warning{Code: WarnUnclosedSpan, MeasureNumber: st.mNum, PartName: st.pName, Element: "dynamic", ...}`.
  - At end of `parseXMLPart`, call `partSpans.flushPart(...)` iterating staffs `0..staffCount-1` deterministically to emit `Warning{Code: WarnUnclosedSpan, PartName: pName, Element: "wedge", ...}` for any unanchored `pendingWedgeStart` or unclosed `openWedge`.
  - Do NOT alter `note.Voice.NormalizeGaps` overlap behavior or suppress Slice 2–8 `WarnUnsupportedElement` warnings (`grace`, `repeat`, etc.).
  - Author unit tests in `pkg/core/musicxml/reconcile_test.go` covering `FX-3.1` (dynamic before rest -> next pitched C4), `FX-3.2` (2-staff piano isolation — zero cross-staff leakage), `FX-3.3` (trailing-rest dynamic -> `WarnUnclosedSpan`), `FX-3.4` (cross-bar wedge on staff 1 with rest & staff 2 notes), `FX-3.5` (unclosed wedge at end-of-part), `FX-3.B1` (rest does not clobber `lastPitchedID` or consume wedge stop), and `FX-3.B3` (`<grace/>`/`<repeat/>` still emit `WarnUnsupportedElement`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestDynamicBeforeRest|TestCrossStaff|TestUnclosedWedge|TestSpanCapture' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All per-staff pitch-anchored span capture tests pass with `-race`, zero cross-staff leaks, and zero regressions in existing MusicXML tests.

---

### `MXL-03` — Deterministic Post-Import `spanReconciler` Before `Score.Validate()`
- **`deps`:** `["MXL-02"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/reconcile.go` *(new)*
  - `pkg/core/musicxml/import.go` *(invoke `reconcileImportedSpans(s)` immediately before `s.Validate()`)*
  - `pkg/core/musicxml/reconcile_test.go` *(extend with `FX-3.6`, `FX-3.B2`)*
- **Implementation Requirements:**
  - Author `pkg/core/musicxml/reconcile.go` with `spanReconciler` (`reconcile(s *score.Score) []Warning`) and focused per-kind methods (`acceptTie`, `acceptSlur`, `acceptDynamic`, `acceptHairpin`), using exact `measure.Fraction` arithmetic (`s.EffectiveCapacity(mIdx)`) and zero edits to frozen `pkg/core/score/span.go`.
  - Mirror every `score.SpanIntegritySpec` and `UniqueIDSpec` rule for `s.Spans`:
    - Drop spans with empty/duplicate `SpanID`, failing `sp.Validate()`, missing `StartEventID`, or mismatched `StaffID`.
    - `SpanTie`: require live `EndEventID` on same `StaffID` and `VoiceSlot`, pitched notes with identical `Pitch.MIDI()`, exact rational contiguity (`start.endBeat.Equal(end.onsetBeat)`), and non-branching degree (`!tieOut[start] && !tieIn[end]`); strip any remaining `ev.Lyrics` on surviving `tieIn` notes.
    - `SpanSlur`: require live `EndEventID` on same `StaffID` and `VoiceSlot`, both pitched notes, and `start.onsetBeat.Cmp(end.onsetBeat) < 0`.
    - `SpanDynamic`: deduplicate by `(StaffID, StartEventID)`.
    - `SpanHairpin`: require live `EndEventID` on same `StaffID`, `start.onsetBeat.Cmp(end.onsetBeat) < 0`, and non-overlapping intervals per `StaffID`.
  - Every dropped span appends `Warning{Code: WarnUnclosedSpan, MeasureNumber: mNum, PartName: pName, Element: string(sp.Kind), Message: reason}`.
  - Wire `warnings = append(warnings, reconcileImportedSpans(s)...)` immediately before `s.Validate()` in `pkg/core/musicxml/import.go`, keeping `sortWarnings(warnings)` at return.
  - Extend `pkg/core/musicxml/reconcile_test.go` with `FX-3.6` (duplicate dynamic, overlapping hairpins, reversed/unpitched slur, dangling/non-contiguous tie, lyric stripping on surviving tie continuation) and `FX-3.B2` (byte-identical deterministic warning ordering across repeated runs).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test.*Span|TestReconcile|TestDynamicBeforeRest|TestCrossStaff' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All `FX-3.*` tests pass with `-race`, `reconcileImportedSpans` guarantees `s.Validate() == nil` for every span-invalid input, and every pruned span emits a deterministically sorted `WarnUnclosedSpan` warning with `Element == string(sp.Kind)`.

---

### `MXL-04` — 8-Score Corpus `.mxl` End-to-End & Binary Stdin CLI Suite
- **`deps`:** `["MXL-03"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/mxl_corpus_test.go` *(new)*
- **Implementation Requirements:**
  - Author `cmd/jiwa-cli/mxl_corpus_test.go` exercising `run(...)` across all 8 pinned corpus `.mxl` files (`FX-4.1`–`FX-4.8`):
    1. `testdata/corpus/choral/bach-bwv1.6.mxl`
    2. `testdata/corpus/choral/chorale-with-parallels.mxl`
    3. `testdata/corpus/choral/monteverdi-madrigal-3-1.mxl`
    4. `testdata/corpus/chamber/mozart-k155-mvt1.mxl`
    5. `testdata/corpus/chamber/mozart-k458-mvt2.mxl`
    6. `testdata/corpus/chamber/schumann-op41no1-mvt2.mxl`
    7. `testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl`
    8. `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl`
  - For each score, assert the full 5-stage pipeline: `import-xml <path>` (`ok == true`, `len(parts) >= 1`, `len(measureMap) >= 1`, `tones >= 1`) -> `validate -` (`ok == true`) -> `compile-playback -` (`len(events) >= 1`) -> `export-xml -` (contains `<score-partwise`) -> `import-xml -` (`ok == true`, exact part & bar counts, `rt_tones * 100 >= orig_tones * 98`).
  - Add binary stdin pipe parity test (`FX-4.B1`): `run([]string{"import-xml", "-"}, bytes.NewReader(rawMXL), ...)` produces byte-identical stdout to file-path invocation on `bach-bwv1.6.mxl`.
  - Add negative CLI test verifying corrupt `.mxl` bytes exit `1` with `score.ErrUnsupportedMusicXML` JSON on stderr.
  - Confirm Slice 2 deferred scores (`weber-concertino-clarinet.mxl`, `handel-lascia-chio-pianga.mxl`, `schumann-dichterliebe-no2.xml`) are NOT masked via `NormalizeGaps` hacks (`FX-4.B2`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All 8 corpus `.mxl` files pass the 5-stage CLI round-trip pipeline, binary stdin parity passes byte-for-byte, and corrupt `.mxl` exits `1` with `ErrUnsupportedMusicXML`.

---

### `MXL-05` — Domain Purity, Rational Invariant, Ontology & Frozen-Boundary Gate
- **`deps`:** `["MXL-04"]`
- **`blast_radius`:**
  - `docs/epics/mxl-container-web-import/domains/musicxml-core/06-software.md` *(Stage 5 SWE report; verification gate across repo)*
- **Implementation Requirements:**
  - Run full race-enabled Go test suite (`go test -race -count=1 ./...`), confirming `pkg/core/purity_test.go` (`TestStaticCorePurity`) passes with zero forbidden imports, zero `float32`/`float64`, ISP `<= 4` methods, and anti-anemic receiver counts.
  - Run `bizwf ontology check` and confirm zero invariant or ownership violations.
  - Verify `git diff --name-only` contains zero changes to frozen files (`docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `pkg/core/score/span.go`) and stays strictly inside `pkg/core/musicxml/**` and `cmd/jiwa-cli/**`.
  - Verify `coding-ontology/v1` craft budgets: every non-DTO domain struct in `pkg/core/musicxml/` has `>= 1` receiver method, functions `<= 50 LOC`, `nesting <= 3`, files `<= 500 LOC`, and `XMLCodec` remains `<= 2` methods.
  - Execute the `FX-4` Python/CLI round-trip oracle script from `03c-test-fixtures.md` against the compiled `jiwa-cli` binary.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && \
    test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh pkg/core/score/span.go)" && \
    ! grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/
  ```
- **`done_when`:** Full Go suite passes with `-race`, `bizwf ontology check` returns `status: "ok"`, zero floats exist in `pkg/core/musicxml/`, zero frozen files are modified, and all `AC-1`–`AC-5` (`FX-1.*`–`FX-5.*`) oracles are green.
