# 06. Software Delivery Report — `musicxml-core` (`mxl-container-web-import`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)  
> **Bounded Domain:** `musicxml-core` (Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Write Scope Verified:** `pkg/core/musicxml/**`, `cmd/jiwa-cli/**`, `docs/epics/mxl-container-web-import/domains/musicxml-core/06-software.md`  
> **Frozen Paths Untouched:** `docs/ontology.cue`, `pkg/core/score/span.go`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `cmd/jiwa-wasm/**`, `web/**`

---

## 1. Summary of Changes

| Task | Status | Files Added / Modified | Key Capabilities Implemented |
| :--- | :--- | :--- | :--- |
| **MXL-01** | Done | `pkg/core/musicxml/encoding.go`, `pkg/core/musicxml/mxl.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/mxl_test.go` | Stdlib-only `.mxl` ZIP extractor (`mxlBounds`, `mxlPath`, `rootfileCandidate`, `mxlExtractor`), pre-`path.Clean` Zip-Slip checks, 4-tier `<rootfile>` selection, encrypted/symlink/duplicate/case-collision/nested-ZIP guards, `io.LimitReader(rc, limit+1)` bounded inflation with clamped `compBasis`, integer ratio guard (`200x`, `1 KiB` floor), UTF-8/UTF-16 LE/BE BOM normalization, strict `CharsetReader` (`utf-8`, `utf-16*`, `us-ascii`, `iso-8859-1`/`latin1`), single-pass `newSafeXMLDecoder` (`Entity == nil`), and `<!ENTITY` XXE directive rejection. |
| **MXL-02** | Done | `pkg/core/musicxml/import_measure.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/reconcile_test.go` | Replaced scalar pending dynamic/wedge fields with per-staff `staffPendingSpans` (`setDynamic`, `setWedgeStart`, `recordWedgeStop`, `attachToPitchedNote`, `flushMeasure`, `closePendingWedge`, `flushPart`). Rest events defer directions to the next pitched note on the same staff without clobbering `lastPitchedID`; cross-bar wedges stay staff-isolated; unconsumed dynamics and unclosed wedges emit deterministic `WarnUnclosedSpan` warnings in staff index order. |
| **MXL-03** | Done | `pkg/core/musicxml/reconcile.go`, `pkg/core/musicxml/import.go`, `pkg/core/musicxml/reconcile_test.go` | Added `spanReconciler` (`reconcile`, `acceptSpan`, `acceptTie`, `acceptSlur`, `acceptDynamic`, `acceptHairpin`, `stripTiedContinuationLyrics`, `warn`) using exact `measure.Fraction` timelines (`s.EffectiveCapacity(mIdx)`), mirroring `score.SpanIntegritySpec` and `UniqueIDSpec` immediately before `s.Validate()` with zero edits to frozen `pkg/core/score/span.go`. |
| **MXL-04** | Done | `cmd/jiwa-cli/mxl_corpus_test.go` | Added end-to-end 5-stage CLI round-trip suite (`import-xml` -> `validate` -> `compile-playback` -> `export-xml` -> `import-xml`) over all 8 pinned corpus `.mxl` files, binary stdin pipe parity (`FX-4.B1`), and corrupt `.mxl` exit-`1` `ErrUnsupportedMusicXML` check. |
| **MXL-05** | Done | `docs/epics/mxl-container-web-import/domains/musicxml-core/06-software.md` | Verified `go test -race -count=1 ./...`, `go vet ./...`, `bizwf ontology check`, frozen-file immutability, zero `float32`/`float64` tokens in non-test `pkg/core/musicxml/*.go`, `<= 500` LOC per non-test file, and the `FX-4` Python CLI oracle script. |

---

## 2. TDD & Design Fidelity Notes

- **Red-Green-Refactor:**
  - `MXL-01`: Authored `mxl_test.go` covering `FX-1.1`–`FX-1.10`, `FX-1.B1`–`FX-1.B6`, `FX-2.1`–`FX-2.11`, and `FX-2.B1`–`FX-2.B4`; confirmed expected Red failures (`compressed .mxl ZIP container is not supported`), then implemented `encoding.go`, `mxl.go`, and `import.go` updates to turn all subtests Green.
  - `MXL-02`: Authored `reconcile_test.go` covering `FX-3.1`–`FX-3.5`, `FX-3.B1`, `FX-3.B3`; confirmed Red failures (rest-anchored `startEventId not found`, cross-staff leak on 2-staff piano, rest clobbering `lastEmittedID`), then implemented `staffPendingSpans` to turn Green and refactored method signatures to accept `*measureParseState` (`<= 3` positional params).
  - `MXL-03`: Extended `reconcile_test.go` with `FX-3.6`, `FX-3.6b`, and `FX-3.B2`; confirmed Red failure (`tie t_12 pitch mismatch (60 != 62)`), then implemented `reconcile.go` and wired `reconcileImportedSpans(s)` immediately before `s.Validate()`.
- **ISP & Pure Domain Invariants:**
  - `XMLCodec` remains unchanged at 2 methods (`Import`, `Export`).
  - Zero external Go dependencies added; `pkg/core/musicxml` uses Go stdlib plus `measure`, `note`, and `score` only (`INV-MUSICXML-PURE`).
  - Zero `float32` / `float64` identifiers exist in non-test files under `pkg/core/musicxml/` (`INV-RATIONAL-BEATS-MUSICXML`).
  - Non-test file sizes: `codec.go` (73), `encoding.go` (148), `reconcile.go` (259), `import_types.go` (263), `import.go` (306), `export.go` (327), `mxl.go` (393), `import_measure.go` (436) — all `<= 500` LOC.
  - All new non-DTO domain structs carry cohesive receiver methods (`mxlBounds`, `mxlPath`, `rootfileCandidate`, `mxlExtractor`, `staffPendingSpans`, `spanReconciler`, `asciiValidatingReader`, `latin1ToUTF8Reader`).

---

## 3. Oracle Verification Evidence

### 3.1 Go Core, Vet, Ontology & Boundary Checks

```text
$ go test -race -count=1 ./...
ok  	github.com/jiwa/jiwa/cmd/jiwa-cli	6.598s
ok  	github.com/jiwa/jiwa/cmd/jiwa-wasm	1.245s
ok  	github.com/jiwa/jiwa/pkg/core	1.143s
ok  	github.com/jiwa/jiwa/pkg/core/dsl	1.014s
ok  	github.com/jiwa/jiwa/pkg/core/lint	1.014s
ok  	github.com/jiwa/jiwa/pkg/core/measure	1.011s
ok  	github.com/jiwa/jiwa/pkg/core/musicxml	5.642s
ok  	github.com/jiwa/jiwa/pkg/core/note	1.012s
ok  	github.com/jiwa/jiwa/pkg/core/playback	1.144s
ok  	github.com/jiwa/jiwa/pkg/core/score	1.242s
ok  	github.com/jiwa/jiwa/pkg/core/session	1.265s

$ bizwf ontology check --repo /home/edcariadhy/projects/jiwa
OK    ontology check passed (129 files checked)

$ go vet ./...
(exit 0)

$ frozen-file diff check & float grep check
(empty / exit 0 — zero frozen files modified, zero floats in non-test pkg/core/musicxml/*.go)
```

### 3.2 `FX-4` 8-Score Corpus `.mxl` Round-Trip Oracle (Python + `jiwa-cli`)

| Fixture | Corpus Path | Parts | Bars | Orig Tones | Round-Trip Tones | Retention | Import Warnings |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `FX-4.1` | `testdata/corpus/choral/bach-bwv1.6.mxl` | 5 | 21 | 498 | 498 | 100% | 0 |
| `FX-4.2` | `testdata/corpus/choral/chorale-with-parallels.mxl` | 4 | 7 | 56 | 56 | 100% | 0 |
| `FX-4.3` | `testdata/corpus/choral/monteverdi-madrigal-3-1.mxl` | 5 | 102 | 1187 | 1187 | 100% | 0 |
| `FX-4.4` | `testdata/corpus/chamber/mozart-k155-mvt1.mxl` | 4 | 119 | 2462 | 2462 | 100% | 204 |
| `FX-4.5` | `testdata/corpus/chamber/mozart-k458-mvt2.mxl` | 4 | 63 | 813 | 813 | 100% | 321 |
| `FX-4.6` | `testdata/corpus/chamber/schumann-op41no1-mvt2.mxl` | 4 | 83 | 1547 | 1547 | 100% | 306 |
| `FX-4.7` | `testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl` | 1 | 35 | 160 | 160 | 100% | 291 |
| `FX-4.8` | `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` | 1 | 85 | 811 | 811 | 100% | 854 |

- `FX-4.B1` binary stdin pipe parity (`import-xml -` vs `import-xml <path>` on `bach-bwv1.6.mxl`): byte-identical stdout.
- Negative corrupt `.mxl` CLI invocation: exit `1` with `ErrUnsupportedMusicXML` JSON on stderr.

---

## 4. Revision Log — TL Code Review (PR #18 `review_id=6511722528`)

1. **Fixed `latin1ToUTF8Reader.Read` data-corruption bug** in `pkg/core/musicxml/encoding.go`: capped raw read size to `maxRaw := (len(p) - written) / 2` (with `if maxRaw == 0 { maxRaw = 1 }`) so 2-byte UTF-8 expansions can never truncate/drop trailing bytes read into `raw`. Removed the early `break` inside the expansion loop.
   - Repro-first proof in `pkg/core/musicxml/mxl_test.go` (`TestMXLEncodingAndBOM/FX-1.9b`): 9,000 repeated `\xe9` bytes previously failed Red (`got 4946 runes (9892 bytes), want 9000 runes (18000 bytes)`) and now passes Green.
2. **Added white-box `FX-3.6` mutant-killing test** in `pkg/core/musicxml/reconcile_internal_test.go` (`package musicxml`, `TestReconcileImportedSpansWhiteBoxFX36`) calling `reconcileImportedSpans(s)` directly across duplicate `(StaffID, StartEventID)` `SpanDynamic`, overlapping `SpanHairpin` on one staff, reversed and unpitched `SpanSlur`, dangling/non-contiguous/branching `SpanTie`, and lyric stripping on a surviving `SpanTie` continuation note. Verifies `s.Validate() == nil`, `3` surviving spans, stripped continuation lyrics, and exact `WarnUnclosedSpan` counts by `Element == string(sp.Kind)` (`dynamic: 1`, `hairpin: 1`, `slur: 2`, `tie: 3`).

---

## 5. Non-Blocking Craft Critiques (`coding-ontology/v1` Bubble)

- **Existing `parseXMLPart` length (`pkg/core/musicxml/import.go`):** Pre-existing function remains ~180 LOC with the item `switch` loop; kept unsplit here to keep the diff strictly minimal. A follow-up cleanup can extract per-tag measure handlers (`applyAttributes`, `applyDirection`, etc.).
- **Test file size (`pkg/core/musicxml/mxl_test.go`):** 707 LOC due to inline coverage of all 11 red-team attack classes and encoding/bounds fixtures; optional split into `mxl_security_test.go` if more fixtures are added in Slice 2+.
- **Notice on Wave 2/3 handoff:** `cmd/jiwa-wasm/**` and `web/**` were intentionally untouched in `musicxml-core`; `wasm-bridge` (Wave 2) and `web-editor-import` (Wave 3) consume `MusicXMLCodec.Import([]byte)` directly.
