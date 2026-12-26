# 05b. Implementation Task DAG — `musicxml-playback` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — requires Wave 1 `score-core` contracts)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan delivers lossless MusicXML barline, repeat, and volta import/export alongside deterministic unrolled playback across seven dependency-ordered tasks. MusicXML codec tasks (`MP-01`–`MP-02`) and playback unrolling tasks (`MP-03`–`MP-05`) execute in parallel once Wave 1 `score-core` merges, converging on the 16-score corpus CLI gate (`MP-06`) and purity/ontology verification (`MP-07`). Every task binds an explicit file blast radius to a deterministic Go test oracle killing mutants `M-10`–`M-18`.

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures / Mutants |
| :--- | :--- | :--- | :--- |
| **MP-01** | Typed Barline/Repeat/Ending Import, Volta Pairing & Orphan-Stop Repair | `[]` | `AC-5`, `AC-6` (`F-05N1`, `F-06A`–`F-06D`, `F-06N1`–`F-06N2`, `M-10`–`M-12`) |
| **MP-02** | Multi-Part Barline/Volta MusicXML Export & `repeat-both` Split Round-Trip | `["MP-01"]` | `AC-5`, `AC-6` (`F-06E`, `F-06N3`, `M-13`) |
| **MP-03** | Deterministic Repeat-Anchor Playback Unroller & Hard Cycle Guard | `[]` | `AC-7` (`F-07A`–`F-07C`, `F-07N1`–`F-07N2`, `M-14`–`M-16`) |
| **MP-04** | Sequential `MeasureSpans`, Unrolled Fermatas & Jump-Safe Tie Graph | `["MP-03"]` | `AC-8` (`F-08A`, `F-08B`, `F-08N1`, `M-17`, `M-18`) |
| **MP-05** | Per-Pass Dynamics, Monotonic Hairpins & Step-Scoped Grace Tail-Trimming | `["MP-04"]` | `AC-8` (`F-08C`, `F-08N2`, `M-18`) |
| **MP-06** | 16/16 Corpus Repeat/Volta Round-Trip, 5 Unblocked Scores & Playback CLI Gate | `["MP-02", "MP-05"]` | `AC-5`–`AC-8` (`F-05A`, `F-06A`–`F-06D`, `F-07A`, `F-08A`, `F-08B`) |
| **MP-07** | Domain Purity, Rational Invariant, LOC Budgets, Ontology & Frozen-Boundary Gate | `["MP-06"]` | `AC-4`, `AC-5`–`AC-8` (Wave 2 release gate) |

---

## 2. Detailed Task Specifications

### `MP-01` — Typed Barline/Repeat/Ending Import, Volta Pairing & Orphan-Stop Repair
- **`deps`:** `[]` *(Wave 2 start; depends on Wave 1 `score-core` merged on branch)*
- **`blast_radius`:**
  - `pkg/core/musicxml/import_types.go`
  - `pkg/core/musicxml/barlines.go` *(new)*
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/codec_test.go`
  - `pkg/core/musicxml/reconcile_test.go`
  - `pkg/core/musicxml/barlines_test.go` *(new)*
- **Implementation Requirements:**
  - Update `pkg/core/musicxml/import_types.go`:
    - Add `xmlBarline` (`Location`, `BarStyle`, `Repeat`, `Endings`), `xmlRepeat` (`Direction`, `Times`), and `xmlEnding` (`Number`, `Type`, `Text`).
  - Author `pkg/core/musicxml/barlines.go` (zero `float32`/`float64` identifiers):
    - Implement `barlineImporter` (`newBarlineImporter`, `importAll`, `collectCanonicalBarlines`, `applyMeasureBarlines`, `normalizeOrphanStops`):
      - Use part 0 as canonical barline authority across `MeasureMap`, falling back to later parts only when a measure has no barline metadata yet; ignore `<barline location="middle">` cleanly (`F-06N1`).
      - Map left forward repeats to `score.BarlineRepeatStart` and left `light-light` to `score.BarlineDouble`; map right backward repeats to `score.BarlineRepeatEnd` (recording `RepeatTimes` when `times` is in `2..16`), right `light-heavy` to `score.BarlineFinal`, and right `light-light` to `score.BarlineDouble`.
      - Pair `<ending type="start">` through `stop` (`OpenRight: false`) or `discontinue` (`OpenRight: true`) under one deterministic `s.MintID(score.PrefixVolta)` group ID across all bars in the span (preserving Schumann m48–51 and open m52; `F-06B`, kills `M-11`).
      - Close any unclosed `<ending type="start">` cleanly at the next backward repeat or final bar with `OpenRight: true` (`F-06N2`, kills `M-12`).
      - In `normalizeOrphanStops`, normalize any orphan `<ending type="stop">` on a backward-repeat bar with `Volta == nil` immediately preceding a volta containing ending `2` (Mozart m38/m62, Haydn m74) into a single-bar first ending (`Numbers: [1]`, `OpenRight: false`) with zero warnings (`F-06D`, kills `M-12`).
      - Keep Joplin m18 (`Volta == nil`) clean without inventing a bracket (`F-06C`, kills `M-11`).
  - Update `pkg/core/musicxml/import.go`:
    - Call `newBarlineImporter().importAll(s, doc.Parts)` after initializing `s.MeasureMap` (before `s.Validate()`).
    - Remove the `WarnUnsupportedElement:repeat` emission in `parseXMLPart`'s `case "barline":` branch so zero repeat or ending warnings fire (kills `M-10`).
  - Update legacy tests asserting old repeat warnings:
    - In `pkg/core/musicxml/codec_test.go` (`"unsupported tag warning matrix"`), trigger `WarnUnsupportedElement` via an actually out-of-scope notation tag (such as `<notations><arpeggiate/></notations>`) while verifying the fixture's `<repeat direction="forward"/>` decodes to `BarlineRepeatStart` with zero `repeat` warnings.
    - In `pkg/core/musicxml/reconcile_test.go` (`FX-3.B3`), assert zero `grace` warnings, zero `repeat` warnings, and `res.Score.MeasureMap[0].BarlineLeft == score.BarlineRepeatStart`.
  - Author unit tests in `pkg/core/musicxml/barlines_test.go` covering `F-05N1`, `F-06A`–`F-06D`, `F-06N1`, and `F-06N2` (including corpus assertions for 23 repeat signs, 52 barline styles, Schumann m48–52, Joplin m18/m68/m85, Mozart m38/m62, Haydn m74, Handel D.S./Segno regression guard, mid-bar barline ignore, and unclosed ending start).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(Barline|Volta|MusicXMLRoundTripAndWarningMatrix|MusicXMLImport)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All barline/volta import tests and updated warning matrix tests pass with `-race`, zero `WarnUnsupportedElement` warnings fire for `repeat` or `ending`, and `import.go` remains `<= 500` LOC.

---

### `MP-02` — Multi-Part Barline/Volta MusicXML Export & `repeat-both` Split Round-Trip
- **`deps`:** `["MP-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/barlines.go`
  - `pkg/core/musicxml/export.go`
  - `pkg/core/musicxml/barlines_test.go`
- **Implementation Requirements:**
  - Extend `pkg/core/musicxml/barlines.go` with `barlineExporter` (`newBarlineExporter`, `writeLeftBarline`, `writeRightBarline`):
    - Precompute per-measure left/right barline styles and volta start/end boundaries across `s.MeasureMap`.
    - Split editor-authored `score.BarlineRepeatBoth` on bar `k` into right backward repeat on bar `k` and (only when `k+1 < len(s.MeasureMap)`) left forward repeat on bar `k+1` without duplicating an existing `BarlineRepeatStart` or panicking on the final bar (`F-06E`, `F-06N3`, kills `M-13`).
    - Follow MusicXML 4.0 child order inside `<barline>`: `<bar-style>`, then `<ending>` (with comma-separated `number`, `type="start|stop|discontinue"`, and XML-escaped text on `start` when non-empty), then `<repeat direction="forward|backward"` (+ `times` when `>= 2`) `/>`.
  - Update `pkg/core/musicxml/export.go` (keep `<= 500` LOC):
    - Instantiate `barExp := newBarlineExporter(s.MeasureMap)` once per export.
    - Inside every `<part>`'s `<measure>` loop, call `barExp.writeLeftBarline(&buf, mIdx)` before `<attributes>` and `barExp.writeRightBarline(&buf, mIdx)` right before `</measure>` (kills `M-13`).
  - Expand `pkg/core/musicxml/barlines_test.go` verifying:
    - Multi-part export writes `<barline>` on every `<part>`'s `<measure>` (`F-06E`).
    - `BarlineRepeatBoth` on bar `k` splits onto bar `k` right + bar `k+1` left and round-trips cleanly; `BarlineRepeatBoth` on the final bar exports with zero panic (`F-06E`, `F-06N3`).
    - `RepeatTimes: 3`, closed multi-bar voltas, open `discontinue` voltas, and implicit second endings (no fabricated bracket on Joplin m18) round-trip losslessly with `>= 98%` tone retention and zero repeat/ending warnings.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/musicxml/...
  ```
- **`done_when`:** All `pkg/core/musicxml` tests pass with `-race`, zero floats exist in non-test files, and `export.go`, `import.go`, and `barlines.go` each stay `<= 500` LOC.

---

### `MP-03` — Deterministic Repeat-Anchor Playback Unroller & Hard Cycle Guard
- **`deps`:** `[]` *(parallelizable with `MP-01`–`MP-02`; depends only on Wave 1 `score-core`)*
- **`blast_radius`:**
  - `pkg/core/playback/repeats.go` *(new)*
  - `pkg/core/playback/repeats_playback_test.go` *(new)*
- **Implementation Requirements:**
  - Author `pkg/core/playback/repeats.go` (stdlib + `measure`/`note`/`score`, **zero `float32`/`float64` struct fields**):
    - Define `unrolledStep` (`stepIdx`, `writtenMeasureIdx`, `pass`, `startBeat`, `durationBeat`, plus `endBeat()` receiver method), `stepEventKey` (`stepIdx`, `eventID`), and `repeatUnroller` (`newRepeatUnroller`, `unroll`).
    - Implement standard Western repeat-anchor scoping:
      - Entering explicit `score.BarlineRepeatStart` at `m != repeatStart` sets `repeatStart = m` and resets `pass = 1`.
      - Entering a measure whose `Volta.Numbers` exclude `pass` skips all contiguous bars sharing `Volta.GroupID`; if skipping lands on a non-volta bar (`Volta == nil`), reset `pass = 1` and update `repeatStart = m` (`F-07C`, kills `M-15`).
      - At `score.BarlineRepeatEnd` or `score.BarlineRepeatBoth`, compute `totalPasses` (`RepeatTimes` if `>= 2`, else max ending number across contiguous voltas touching `m`, else `2`). Jump to `repeatStart` while `pass < totalPasses` and `jumpCounts[m] < min(totalPasses-1, 16)`; otherwise advance `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1` (`F-07A`, `F-07B`, kills `M-14`, `M-15`).
      - After finishing the last bar of a non-repeating volta, advance `m + 1`, reset `pass = 1`, and set `repeatStart = m + 1`.
    - Enforce hard cycle guard: `maxRepeatJumpsPerBarline = 16` and `maxSteps = max(len(MeasureMap)*8, 512)` (`F-07N1`, kills `M-16`).
    - Provide pure `buildStepIndex(s *score.Score, steps []unrolledStep)` helper returning `(evTiming map[stepEventKey]eventTiming, stepsByEventID map[string][]int, measureByEventID map[string]int)` to keep `playback.go` cleanly under `500` LOC.
  - Author unit tests in `pkg/core/playback/repeats_playback_test.go` covering:
    - Exact step sequences for custom `repeatTimes: 3` (`F-07B`), implicit second-ending reset (`F-07C`), multi-section implicit forward repeat anchors matching Verdi/Mozart/Haydn/Schumann/Joplin topologies (`F-07A`), non-repeated identity unrolling (`F-07N2`), and adversarial nested `repeatTimes: 16` cycle-guard termination (`F-07N1`, kills `M-16`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(RepeatUnroller|Unroll)' ./pkg/core/playback/...
  ```
- **`done_when`:** All unroller unit tests pass with `-race`, zero float fields exist on any struct in `repeats.go`, and cycle-guard bounds hold deterministically.

---

### `MP-04` — Sequential `MeasureSpans`, Unrolled Fermatas & Jump-Safe Tie Graph
- **`deps`:** `["MP-03"]`
- **`blast_radius`:**
  - `pkg/core/playback/fermata.go`
  - `pkg/core/playback/tie_graph.go`
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/repeats_playback_test.go`
- **Implementation Requirements:**
  - Update `pkg/core/playback/fermata.go`:
    - Change `newFermataTimeline(s *score.Score, steps []unrolledStep, totalBeat measure.Fraction)` to collect `fermataInterval` per unrolled step (from `step.startBeat` on `st.Measures[step.writtenMeasureIdx]`) and look up `s.ActiveTempo(steps[enclosingStepIndex(steps, segStart)].writtenMeasureIdx)`.
  - Update `pkg/core/playback/tie_graph.go`:
    - Extend `tieNodeKey` to `{stepIdx int, eventID string, midi int}`.
    - Change `newTieGraph(s *score.Score, steps []unrolledStep, evTiming map[stepEventKey]eventTiming, stepsByEventID map[string][]int, measureByEventID map[string]int)` to instantiate written `SpanTie` edges only when `mStart == mEnd` (same step `k`) or when `k+1 < len(steps) && steps[k+1].writtenMeasureIdx == mEnd` (linear continuation), breaking ties cleanly across repeat jumps (`F-08B`, kills `M-18`).
    - Update `isContinuation`, `resolveChain` (returning `(chainIDs, tailStepIdx, totalDur)`), and `playheadTiedFrom` to take `stepIdx`.
  - Update `pkg/core/playback/playback.go` (keep `<= 500` LOC):
    - Replace linear `barStartBeats` construction with `steps, totalBeat, err := newRepeatUnroller().unroll(s)`.
    - Emit `MeasureSpans[k]` with strictly sequential `MeasureIndex = k` (`0..len-1`), exact `StartBeat`/`DurationBeat`, gapless `StartSec`/`DurationSec`, and written `MeasureID`/`MeasureNumber` (`F-08A`, kills `M-17`).
    - Compile `PlayheadSpans` and `TimedEvent`s per `step` in `steps`, recording unexported `tailStepIdx` on `TimedEvent`.
  - Expand `pkg/core/playback/repeats_playback_test.go` covering:
    - Strictly sequential `MeasureSpans` (`MeasureIndex == i`) and gapless per-staff `PlayheadSpans` across `[0, TotalDurationSec]` (`F-08A`, `F-08N1`, kills `M-17`).
    - Jump-safe ties mirroring Schumann m35–36 (breaks on pass-1 jump, sustains on pass-2 linear continuation) and m51–52 (breaks on 1st-ending jump while keeping intra-bar tie in m52 intact) (`F-08B`, kills `M-18`).
    - Per-occurrence fermata time-stretching across repeated passes without pass-2 overwriting pass-1 (`F-08C`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(RepeatUnroller|Unroll|JumpSafeTies|RepeatedFermata|SequentialMeasureSpans)' ./pkg/core/playback/...
  ```
- **`done_when`:** Unrolled compilation passes `-race` for sequential spans, jump-safe ties, and repeated fermatas while keeping existing playback suites green.

---

### `MP-05` — Per-Pass Dynamics, Monotonic Hairpins & Step-Scoped Grace Tail-Trimming
- **`deps`:** `["MP-04"]`
- **`blast_radius`:**
  - `pkg/core/playback/expression.go`
  - `pkg/core/playback/grace.go`
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/repeats_playback_test.go`
- **Implementation Requirements:**
  - Update `pkg/core/playback/expression.go`:
    - Change `buildExpressionTables(s *score.Score, steps []unrolledStep, evTiming map[stepEventKey]eventTiming, stepsByEventID map[string][]int, measureByEventID map[string]int)`:
      - Emit one `dynPoint` per occurrence `k` in `stepsByEventID[startID]` so pass-2 dynamics reset accurately (`F-08C`).
      - Instantiate each `SpanHairpin` only across monotonic non-jumping `(k, kEnd)` step spans where every intermediate step strictly increases `writtenMeasureIdx` and `ts.onsetBeat < te.endBeat` (never emitting backward or cross-jump hairpins; `F-08N2`, kills `M-18`).
  - Update `pkg/core/playback/grace.go` and `pkg/core/playback/playback.go`:
    - Pass `stepIdx` into `graceRunScheduler.planVoice`, `tieContinuationStatus`, and `trimEmittedTail`.
    - Restrict `trimEmittedTail` to `TimedEvent`s with `te.tailStepIdx == stepIdx` so a pass-2 trailing *Nachschlag* never trims pass-1 notes (`F-08C`).
  - Expand `pkg/core/playback/repeats_playback_test.go` covering:
    - Repeated 2-bar score with fermata on `m1`, `p` on `m1`, `f` on `m2`, hairpin across `m1 -> m2`, and trailing grace note on `m2` verifying pass-1 and pass-2 velocities, fermata stretching, hairpin interpolation, and isolated grace tail-trimming (`F-08C`).
    - Hairpin written across a repeat jump verifying zero inverted or cross-pass merged hairpin spans (`F-08N2`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/playback/...
  ```
- **`done_when`:** All `pkg/core/playback` tests (repeat/volta, grace/tuplet, expression, chord, Epic 1–2) pass with `-race`, and every non-test file in `pkg/core/playback/` stays `<= 500` LOC.

---

### `MP-06` — 16/16 Corpus Repeat/Volta Round-Trip, 5 Unblocked Scores & Playback CLI Gate
- **`deps`:** `["MP-02", "MP-05"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/mxl_corpus_test.go`
- **Implementation Requirements:**
  - Update `cmd/jiwa-cli/mxl_corpus_test.go` (preserving all Slice 2–4 assertions):
    - Extend `assertNoChordOrVoiceWarnings` to also fail on `WarnUnsupportedElement` for `"repeat"` or `"ending"` across all 16 corpus scores on both initial import and round-trip re-import (`F-05A`, kills `M-10`).
    - Update `validatePlaybackPlanInvariants` to assert:
      - `MeasureSpans[i].MeasureIndex == i` strictly for `0..len-1` (`F-08A`, kills `M-17`).
      - For the 5 repeated corpus scores, assert exact unrolled step counts (`verdi-la-donna-e-mobile`: `70`, `mozart-k458-mvt2`: `122`, `haydn-op74no1-mvt3`: `208`, `schumann-op41no1-mvt2`: `103`, `joplin-maple-leaf-rag`: `145`) and `plan.TotalDurationBeat.Cmp(writtenTotal) > 0` (`F-07A`, kills `M-14`, `M-15`); for the 11 non-repeated corpus scores, keep `len(plan.MeasureSpans) == len(s.MeasureMap)` and `plan.TotalDurationBeat.Equal(writtenTotal)`.
      - Strict gapless `MeasureSpans` and per-staff `PlayheadSpans` across `[0, plan.TotalDurationSec]` (`<= 1e-6s`), monotonic `StartSec`, and valid velocities (`F-08A`).
    - Add `countCorpusBarlinesAndVoltas(s *score.Score)` asserting lossless preservation across export -> re-import, specifically verifying:
      - All 5 newly unblocked scores (`mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`) pass with 0 disallowed warnings (`F-05A`).
      - Schumann m48–51 4-bar 1st ending + open m52 2nd ending + jump-safe ties at m35–36 and m51–52 (`F-06B`, `F-08B`).
      - Joplin 4 repeated strains, implicit 2nd ending m18 (`Volta == nil`), and double/final barlines on m68/m85 (`F-06C`).
      - Mozart m38/m62 and Haydn m74 normalized to single-bar 1st endings before m39/m63/m75 (`F-06D`).
      - Handel `handel-lascia-chio-pianga` continues passing with 0 disallowed warnings (`F-05N1`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All 16/16 corpus scores pass the 5-stage CLI round-trip with zero `repeat`/`ending` warnings, all 5 newly unblocked scores pass with exact unrolled step counts (`70`, `122`, `208`, `103`, `145`) and `TotalDurationBeat > writtenTotal`, and every corpus playback plan passes gapless validation.

---

### `MP-07` — Domain Purity, Rational Invariant, LOC Budgets, Ontology & Frozen-Boundary Gate
- **`deps`:** `["MP-06"]`
- **`blast_radius`:**
  - `docs/epics/repeats-and-voltas/domains/musicxml-playback/06-software.md` *(Stage 5 SWE report; repo-wide verification gate)*
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...` confirming `TestStaticCorePurity` passes (zero forbidden imports, zero external deps, zero float fields outside `playback`'s 4 allowlisted DTOs, ISP `<= 4` methods, anti-anemic receiver counts).
  - Run `bizwf ontology check` and confirm `status: "ok"`.
  - Verify zero `float32`/`float64` identifiers exist in non-test files under `pkg/core/musicxml/`.
  - Verify `coding-ontology/v1` budgets: every non-DTO domain type (`barlineImporter`, `barlineExporter`, `repeatUnroller`, `unrolledStep`, `tieGraph`, `fermataTimeline`, `graceRunScheduler`, `voiceGracePlan`, `MusicXMLCodec`, `DefaultPlaybackCompiler`) has `>= 1` receiver method, functions `<= 50 LOC`, `nesting <= 3`, and every non-test file under `pkg/core/musicxml/` and `pkg/core/playback/` stays `<= 500 LOC`.
  - Verify `git diff --name-only` stays strictly inside `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`, and `docs/epics/repeats-and-voltas/domains/musicxml-playback/**`, with zero edits to frozen/protected paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && \
    test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
    ! grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/ && \
    find pkg/core/musicxml pkg/core/playback -maxdepth 1 -name '*.go' ! -name '*_test.go' -exec awk 'END{if(NR>500){print FILENAME ": " NR " LOC > 500"; exit 1}}' {} \;
  ```
- **`done_when`:** Full Go race suite passes, `bizwf ontology check` returns `status: "ok"`, zero floats exist in `pkg/core/musicxml/`, non-test files stay `<= 500` LOC, zero frozen paths are touched, and all `AC-5`–`AC-8` (`F-05*`–`F-08*`, `M-10`–`M-18`) oracles are green.
