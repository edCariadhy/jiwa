# 06. Software Implementation — `musicxml-playback` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — built on merged Wave 1 `score-core`)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)  
> **Branch:** `epic/articulations-fermata-ornaments/05-musicxml-playback-impl`  
> **Status:** Complete — ready for Tech Lead review

---

## Summary

Implemented lossless MusicXML expression import/export (`pkg/core/musicxml`) and deterministic exact-rational expressive playback (`pkg/core/playback`) across all six tasks (`MP-01`–`MP-06`), with zero edits to frozen governance or corpus files. All 16/16 classical corpus scores round-trip with 0 expression warnings and exact expression preservation (1,272 articulations, 52 fermatas including 2 rest fermatas on `weber-concertino-clarinet`, 64 ornaments — 1,388 total markings).

## Changes by Task

| Task | Files | Summary |
| :--- | :--- | :--- |
| **MP-01** | `pkg/core/musicxml/expressions.go` *(new)*, `import_types.go`, `voice_map.go`, `import_measure.go`, `expression_test.go` *(new)* | Added typed `<articulations>`, `<fermata>`, and `<ornaments>` decoding ahead of `Other`; accumulated multiple `<notations>` blocks per note; added `parsedExpressions` value object with canonical normalization (`note.NormalizeArticulations`, `note.NormalizeOrnaments`), chord-tone expression merging, and rest-fermata pinning through `NormalizeGaps`. |
| **MP-02** | `pkg/core/musicxml/expressions.go`, `export.go`, `expression_test.go` | Added `hasExportExpressions`, `writeFermataXML`, and `writeEventExpressionXML` exporting rest fermatas and primary chord tone (`i == 0`) articulations, fermatas, and ornaments with round-trip tests. |
| **MP-03** | `pkg/core/playback/fermata.go` *(new)*, `playback.go`, `expression_playback_test.go` *(new)* | Added exact `*big.Rat` `fermataTimeline` (zero float struct fields) partitioning measure boundaries and fermata intervals across notes, chords, rests, and tie continuations with max-factor scaling (`normal=3/2`, `angled=5/4`, `square=2/1`) and zero written-beat drift. |
| **MP-04** | `pkg/core/playback/expression.go`, `ornament.go` *(new)*, `playback.go`, `expression_playback_test.go` | Added `articulationProfile` (head attack velocity delta clamped `[1..127]`, tail staccato release gate `1/2` or `3/4` with tenuto, marcato `3/4`) and `ornamentRealizer` (priority `trill > turn > mordent`, key-aware `Pitch.TransposeDiatonic`, capped 32-slice trills, 4-slice turns, 3-slice mordents with short-note thirds, top-pitch-only on chords, 1:1 `PlayheadSpan`). |
| **MP-05** | `cmd/jiwa-cli/mxl_corpus_test.go` | Extended `TestCorpusMXLRoundTripCLI` to assert 0 expression warnings across all 16 scores on import and re-import, exact expression round-trip counts, unblocked score assertions (`bach-bwv10.7`, `bach-bwv101.7`, `mozart-k545-mvt1-expo`), `weber-concertino-clarinet` rest fermatas, and gapless playback plan invariants. |
| **MP-06** | `docs/epics/articulations-fermata-ornaments/domains/musicxml-playback/06-software.md` | Full race test suite, ontology check, zero-float check, file-size check (`<= 500` LOC), and frozen-boundary verification. |

## Verification Evidence

- **Go Race Suite:** `go test -race -count=1 ./...` — **PASS** (all packages: `cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`).
- **Corpus Round-Trip (`cmd/jiwa-cli`):**
  - `bach-bwv10.7`: `parts=4 bars=22 tones=212/212 expr=(a=0,f=16,rf=0,o=0)`
  - `bach-bwv101.7`: `parts=4 bars=15 tones=208/208 expr=(a=0,f=24,rf=0,o=0)` (0 warnings total)
  - `mozart-k545-mvt1-expo`: `parts=1 bars=12 tones=191/191 expr=(a=0,f=0,rf=0,o=1)` (0 warnings total)
  - `haydn-op74no1-mvt3`: `parts=4 bars=113 tones=926/926 expr=(a=381,f=0,rf=0,o=0)`
  - `weber-concertino-clarinet`: `parts=2 bars=241 tones=4748/4748 staff2Dirs=6 expr=(a=271,f=3,rf=2,o=9)`
  - `mozart-k155-mvt1`: `expr=(a=126,f=0,rf=0,o=45)`
  - `mozart-k458-mvt2`: `expr=(a=245,f=0,rf=0,o=9)`
  - `schumann-op41no1-mvt2`: `expr=(a=188,f=0,rf=0,o=0)`
  - `handel-lascia-chio-pianga`: `expr=(a=9,f=2,rf=0,o=0)`
  - `verdi-la-donna-e-mobile`: `expr=(a=29,f=0,rf=0,o=0)`
  - `schumann-dichterliebe-no2`: `expr=(a=23,f=7,rf=0,o=0)`
- **Ontology Check:** `bizwf ontology check` — `OK ontology check passed (143 files checked)`.
- **Zero-Float Check (`pkg/core/musicxml/`):** 0 occurrences of `float32`/`float64` in non-test Go files.
- **File-Size Ceiling (`<= 500` LOC):** Largest non-test file is `pkg/core/musicxml/import_measure.go` at 495 lines; all other touched/new files are `<= 408` lines.
- **Frozen Boundary Check:** Zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, or `go.sum`.
