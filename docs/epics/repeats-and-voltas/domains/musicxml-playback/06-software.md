# 06. Software Delivery Record — `musicxml-playback` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — depends on Wave 1 `score-core`)  
> **Upstream Specs:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Write Scope Verified:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` only (zero edits to `docs/ontology.cue`, `pkg/core/score/**`, `web/**`, or any frozen/forbidden path)

---

## 1. Summary of Changes

Implemented lossless MusicXML barline, repeat, and volta import/export alongside deterministic exact-rational repeat-anchor playback unrolling and step-indexed expression/tie/grace compilation:

- **`MP-01` (Typed Barline/Repeat/Ending Import, Volta Pairing & Orphan-Stop Repair):**
  - Added typed `xmlBarline`, `xmlRepeat`, and `xmlEnding` wire structs in `pkg/core/musicxml/import_types.go`.
  - Created `pkg/core/musicxml/barlines.go` with `barlineImporter` (`newBarlineImporter`, `importAll`, `collectCanonicalBarlines`, `applyMeasureBarlines`, `normalizeOrphanStops`): part-0 canonical authority with fallback to later parts, mid-bar `<barline location="middle">` ignored cleanly, left/right style & repeat mapping (including `times` in `2..16`), multi-bar `<ending>` span pairing under deterministic `PrefixVolta` group IDs, unclosed-start closure with `OpenRight: true`, and orphan-stop normalization (Mozart m38/m62, Haydn m74) while preserving implicit second endings without fabricated brackets (Joplin idx=17).
  - Wired `newBarlineImporter().importAll(s, doc.Parts)` into `pkg/core/musicxml/import.go` and removed the legacy `WarnUnsupportedElement:repeat` warning branch.
  - Updated `pkg/core/musicxml/codec_test.go` (`<notations><arpeggiate/></notations>` triggers `WarnUnsupportedElement`; asserts `BarlineRepeatStart` with zero `repeat` warnings) and `pkg/core/musicxml/reconcile_test.go` (`FX-3.B3` asserts zero `grace` and zero `repeat` warnings and `BarlineRepeatStart`).
- **`MP-02` (Multi-Part Barline/Volta Export & `repeat-both` Split):**
  - Added `barlineExporter` (`newBarlineExporter`, `writeLeftBarline`, `writeRightBarline`) in `pkg/core/musicxml/barlines.go`, precomputing volta start/end boundaries, emitting MusicXML 4.0 child order (`<bar-style>`, `<ending>`, `<repeat>`), XML-escaping ending text, and splitting editor-authored `BarlineRepeatBoth` across adjacent bars without panicking on the final bar.
  - Wired `barlineExporter` into `pkg/core/musicxml/export.go` inside every `<part>`'s `<measure>`.
- **`MP-03` (Deterministic Repeat-Anchor Playback Unroller & Cycle Guard):**
  - Created `pkg/core/playback/repeats.go` with `unrolledStep`, `stepEventKey`, `repeatUnroller` (`maxRepeatJumpsPerBarline = 16`, `minUnrolledStepsCap = 512`, `unrolledStepsMultiplier = 8`), and `buildStepIndex` (zero floating-point fields).
  - Handles explicit `BarlineRepeatStart` anchor scoping, volta skipping, implicit 2nd-ending reset (`pass = 1`, `repeatStart = m`), custom `RepeatTimes`, multi-ending pass counts, and non-repeating volta resets.
- **`MP-04` (Sequential `MeasureSpans`, Unrolled Fermatas & Jump-Safe Tie Graph):**
  - Updated `pkg/core/playback/fermata.go` to map exact `*big.Rat` seconds across `[]unrolledStep` with per-step `ActiveTempo(writtenMeasureIdx)`.
  - Updated `pkg/core/playback/tie_graph.go` to key nodes by `(stepIdx, eventID, midi)`, connecting cross-bar `SpanTie` edges only on linear continuations (`steps[k+1].writtenMeasureIdx == mEnd`), breaking ties across repeat jumps while keeping intra-bar and linear ties unbroken, and returning `tailStepIdx` from `resolveChain`.
  - Updated `pkg/core/playback/playback.go` to emit strictly sequential `MeasureSpans[k]` (`MeasureIndex = k`) pointing to written `MeasureID`/`MeasureNumber` and recording unexported `tailStepIdx` on `TimedEvent`.
- **`MP-05` (Per-Pass Dynamics, Monotonic Hairpins & Step-Scoped Grace Tail-Trimming):**
  - Updated `pkg/core/playback/expression.go` to project `SpanDynamic` per unrolled step, instantiate `SpanHairpin` only across strictly monotonic non-jumping `(k, kEnd)` spans, and avoid snapping a hairpin's `targetVel` to the next pass's dynamic right after a backward repeat jump (`jumpedAfter` guard caught by `F-08C`).
  - Updated `pkg/core/playback/grace.go` and `pkg/core/playback/playback.go` to pass `stepIdx` into `planVoice`, `tieContinuationStatus`, and `trimEmittedTail` (`te.tailStepIdx == stepIdx`).
- **`MP-06` (16/16 Corpus CLI Gate):**
  - Updated `cmd/jiwa-cli/mxl_corpus_test.go` to forbid `repeat`/`ending` warnings, fix zero-value `writtenTotal` initialization (`Fraction{Num: 0, Den: 1}`), assert sequential `MeasureIndex`, assert exact unrolled step counts (`verdi`: `70`, `mozart-k458`: `122`, `haydn-op74no1`: `208`, `schumann-op41no1`: `103`, `joplin`: `145`) and `TotalDurationBeat > writtenTotal`, verify lossless barline/volta round-trips, and verify Schumann jump-safe ties (`m35–36`, `m51–52`).

### Files Created / Modified

| File | Action | LOC |
| :--- | :---: | :---: |
| `pkg/core/musicxml/import_types.go` | Modified | 307 |
| `pkg/core/musicxml/barlines.go` | Created | 334 |
| `pkg/core/musicxml/import.go` | Modified | 312 |
| `pkg/core/musicxml/export.go` | Modified | 433 |
| `pkg/core/musicxml/codec_test.go` | Modified | — |
| `pkg/core/musicxml/reconcile_test.go` | Modified | — |
| `pkg/core/musicxml/barlines_test.go` | Created | — |
| `pkg/core/playback/repeats.go` | Created | 171 |
| `pkg/core/playback/fermata.go` | Modified | 210 |
| `pkg/core/playback/tie_graph.go` | Modified | 131 |
| `pkg/core/playback/expression.go` | Modified | 274 |
| `pkg/core/playback/grace.go` | Modified | 275 |
| `pkg/core/playback/playback.go` | Modified | 429 |
| `pkg/core/playback/repeats_playback_test.go` | Created | — |
| `cmd/jiwa-cli/mxl_corpus_test.go` | Modified | — |

All non-test files under `pkg/core/musicxml/` and `pkg/core/playback/` remain strictly `<= 500` LOC (`coding-ontology/v1`).

---

## 2. Verification Evidence

- **`MP-01` & `MP-02` Oracle:** `go test -race -count=1 -v ./pkg/core/musicxml/...` — **PASS** (`14.250s`).
  - Recovered exact `23` repeat signs across the 5 repeated corpus scores (`verdi`: 1, `mozart`: 5, `haydn`: 6, `schumann`: 3, `joplin`: 8) with 0 `repeat`/`ending` warnings.
  - Verified multi-part export, `repeat-both` split across adjacent bars and final-bar safety, `RepeatTimes: 3`, closed/open voltas, and zero fabricated bracket on Joplin idx=17.
- **`MP-03`–`MP-05` Oracle:** `go test -race -count=1 -v ./pkg/core/playback/...` — **PASS** (`1.168s`).
  - Verified `repeatTimes=3`, implicit 2nd-ending reset, 3-ending volta, non-repeated identity, corpus topologies (`70`, `122`, `208`, `103`, `145`), adversarial cycle guard, sequential `MeasureSpans`, jump-safe ties, repeated fermatas (`10.0s`), per-pass dynamics/hairpins, and isolated grace tail-trimming.
- **`MP-06` Oracle:** `go test -race -count=1 -v ./cmd/jiwa-cli/...` — **PASS** (`13.820s`).
  - **16/16** corpus scores pass 5-stage round-trip with 0 `repeat`/`ending` warnings and 100% tone retention.
  - Exact unrolled steps: `verdi-la-donna-e-mobile=70`, `mozart-k458-mvt2=122`, `haydn-op74no1-mvt3=208`, `schumann-op41no1-mvt2=103`, `joplin-maple-leaf-rag=145`; total barline styles across all 16 scores = `52`.
  - Schumann jump-safe tie verification passed (pass-1 m35 broken, pass-2 m35→m36 sustained, m51→m52 broken).
- **`MP-07` Full Gate:**
  - `go test -race -count=1 ./...` — **PASS** (all 11 Go packages green, including `TestStaticCorePurity`).
  - `bizwf ontology check` — **PASS** (`159 files checked`).
  - Frozen path check (`docs/ontology.cue`, `pkg/core/note`, `pkg/core/score`, `pkg/core/lint`, `pkg/core/dsl`, `testdata/corpus`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals`, `.github/workflows`, `cmd/jiwa-wasm`, `web`, `Makefile`, `go.mod`, `go.sum`) — **PASS** (`FROZEN_OK`).
  - Zero `float32`/`float64` in non-test `pkg/core/musicxml/` — **PASS** (`NO_FLOATS_OK`).
  - File-size ratchet `<= 500` LOC across all non-test files in `pkg/core/musicxml/` and `pkg/core/playback/` — **PASS** (`LOC_OK`).
