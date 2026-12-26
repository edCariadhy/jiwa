# 05b. Implementation Task DAG — `musicxml-playback` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — requires Wave 1 `score-core` contracts)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan delivers lossless MusicXML expression import/export and deterministic expressive playback across six dependency-ordered tasks. MusicXML decoding/export (`MP-01`–`MP-02`) and playback fermatas/articulations/ornaments (`MP-03`–`MP-04`) execute in parallel once Wave 1 `score-core` merges, converging on the 16-score corpus CLI gate (`MP-05`) and purity/ontology verification (`MP-06`). Every task binds an explicit file blast radius to a deterministic Go test oracle.

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **MP-01** | Typed MusicXML Expression Decoding, Dedup, Chord Merge & Rest Pinning | `[]` | `AC-5`, `AC-6` (`F-06A`, `F-06C`, `F-06D`, `F-06N1`, `M-09`–`M-11`) |
| **MP-02** | Lossless MusicXML Expression Export (Notes, Primary Chords & Rests) | `["MP-01"]` | `AC-5`, `AC-6` (`F-05N1`, `F-06B`, `F-06C`, `F-06N2`–`F-06N3`, `M-11`) |
| **MP-03** | Global Exact-Rational `fermataTimeline` Playback Synchronization (`big.Rat`) | `[]` | `AC-7` (`F-07A`–`F-07C`, `F-07N1`–`F-07N3`, `M-12`–`M-14`) |
| **MP-04** | Tied-Chain Articulation Shaping & Key-Aware Diatonic Ornament Realizer | `["MP-03"]` | `AC-8` (`F-08A`–`F-08D`, `F-08N1`–`F-08N4`, `M-15`–`M-17`) |
| **MP-05** | 16/16 Corpus Expression Round-Trip, Unblocked Scores & Playback CLI Suite | `["MP-02", "MP-04"]` | `AC-5`, `AC-6`, `AC-7`, `AC-8` (`F-05A`, `F-05N1`, `F-06A`, `F-06B`) |
| **MP-06** | Domain Purity, Rational Invariant, Ontology & Frozen-Boundary Gate | `["MP-05"]` | `AC-4`, `AC-5`–`AC-8` (Wave 2 release gate) |

---

## 2. Detailed Task Specifications

### `MP-01` — Typed MusicXML Expression Decoding, Dedup, Chord Merge & Rest Pinning
- **`deps`:** `[]` *(Wave 2 start; depends on Wave 1 `score-core` merged on branch)*
- **`blast_radius`:**
  - `pkg/core/musicxml/import_types.go`
  - `pkg/core/musicxml/expressions.go` *(new)*
  - `pkg/core/musicxml/voice_map.go`
  - `pkg/core/musicxml/import_measure.go`
  - `pkg/core/musicxml/expression_test.go` *(new)*
- **Implementation Requirements:**
  - Update `pkg/core/musicxml/import_types.go`:
    - Change `xmlNote.Notations` from `*xmlNotations` to `[]xmlNotations` so multiple `<notations>` blocks on one `<note>` accumulate without overwrite.
    - Add `Articulations []xmlArticulations`, `Fermatas []xmlFermata`, and `Ornaments []xmlOrnaments` on `xmlNotations` ahead of `Other []xmlAnyItem`, plus struct definitions for `xmlArticulations`, `xmlFermata`, and `xmlOrnaments`.
  - Author `pkg/core/musicxml/expressions.go` with `parsedExpressions` value object (`decodeNotations`, `hasAny`, `applyToEvent`, `mergeIntoEvent`):
    - Map `<staccato/>` and `<staccatissimo/>` to `note.ArticStaccato`, `<accent/>` to `note.ArticAccent`, `<strong-accent/>` to `note.ArticMarcato`, `<tenuto/>` to `note.ArticTenuto`, and `<detached-legato/>` to both `ArticStaccato` and `ArticTenuto`.
    - Map `<fermata>` trimmed lowercase text `"angled"` to `note.FermataAngled`, `"square"` to `note.FermataSquare`, and empty/`"normal"`/other to `note.FermataNormal`.
    - Map `<trill-mark/>` to `note.OrnamentTrill`, `<turn/>` (plus `inverted-turn`, `delayed-turn`, `delayed-inverted-turn`, `vertical-turn`) to `note.OrnamentTurn`, and `<mordent/>` / `<inverted-mordent/>` to `note.OrnamentMordent`.
    - Ignore non-corpus sub-tags (`breath-mark`, `caesura`, `wavy-line`, `accidental-mark`, etc.) with zero warnings (`F-06N1`).
    - Normalize via `note.NormalizeArticulations` and `note.NormalizeOrnaments` to deduplicate repeated tags (e.g. `haydn-op74no1-mvt3`; kills `M-09`).
  - Update `pkg/core/musicxml/import_measure.go` and `voice_map.go`:
    - Iterate `xn.Notations` in `handleImportedNote` and `extractNoteArticulationSpans` while keeping `Other` warnings intact for unrelated unsupported elements.
    - In `buildImportedEvent`, apply `Fermata` only on `KindRest` and apply all three expression fields on pitched notes.
    - In `mergeImportedChordTone` and `pendingNote.mergeChordTone`, decode and defensively merge secondary `<chord/>` expressions onto the primary chord event (`F-06D`, kills `M-10`).
    - In `finalizeImportedMeasure`, widen the pin predicate to `(pn.ev.IsPitched() || pn.ev.Fermata != nil) && pn.offset.Cmp(cap) < 0` so fermata-bearing rests survive `NormalizeGaps` (`F-06B`, kills `M-11`).
    - Keep `import_measure.go <= 500` LOC.
  - Author unit tests in `pkg/core/musicxml/expression_test.go` covering `F-06A` (`haydn-op74no1-mvt3` duplicate `<staccato/>` dedup), `F-06C` (all tag mappings), `F-06D` (secondary `<chord/>` expression merge), `F-06N1` (non-corpus sub-tags ignored with 0 warnings), and rest-fermata pinning.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(ExpressionImport|DuplicateStaccato|ChordExpressionMerge|RestFermataPin|NonCorpusNotationSubtags)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All expression import tests pass with `-race`, existing `pkg/core/musicxml` suites stay green, and `import_measure.go` remains `<= 500` LOC.

---

### `MP-02` — Lossless MusicXML Expression Export (Notes, Primary Chords & Rests)
- **`deps`:** `["MP-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/expressions.go`
  - `pkg/core/musicxml/export.go`
  - `pkg/core/musicxml/expression_test.go`
- **Implementation Requirements:**
  - Add pure XML serialization helpers (`hasExportExpressions`, `writeFermataXML`, `writeEventExpressionXML`) in `pkg/core/musicxml/expressions.go`:
    - Articulations: `<articulations>` with `<staccato/>`, `<accent/>`, `<strong-accent type="up"/>` (for `marcato`), and `<tenuto/>`.
    - Fermatas: `<fermata type="upright"/>` for `normal`, `<fermata type="upright">angled</fermata>` for `angled`, and `<fermata type="upright">square</fermata>` for `square`.
    - Ornaments: `<ornaments>` with `<trill-mark/>`, `<turn/>`, and `<mordent/>`.
  - Update `writeNoteXML` in `pkg/core/musicxml/export.go`:
    - On `ev.IsRest()`: when `ev.Fermata != nil`, emit `<notations>` wrapping `writeFermataXML` before `</note>` (`F-06N3`, kills `M-11`).
    - On pitched notes and chords (`i, p := range ev.AllPitches()`): include `hasExpr := i == 0 && hasExportExpressions(ev)` in the `<notations>` condition and invoke `writeEventExpressionXML` strictly on `i == 0` (`F-06N2`).
  - Expand `pkg/core/musicxml/expression_test.go` with lossless export -> re-import round-trip fixtures covering:
    - All 4 articulations, stacked articulations, all 3 fermata shapes on note/chord/rest, and all 3 ornaments (`F-06C`).
    - Primary-tone-only export on 3-tone chords (`F-06N2`).
    - Rest fermata export (`F-06N3`) and `weber-concertino-clarinet` m37 rest-fermata round-trip (`F-06B`).
    - Re-import of exported `bach-bwv10.7`, `bach-bwv101.7`, and `mozart-k545-mvt1-expo` with identical counts and 0 expression warnings (`F-05N1`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/musicxml/...
  ```
- **`done_when`:** All `pkg/core/musicxml` tests pass with `-race`, zero warnings on clean expression round-trips, and `export.go <= 500` LOC.

---

### `MP-03` — Global Exact-Rational `fermataTimeline` Playback Synchronization (`big.Rat`)
- **`deps`:** `[]` *(parallelizable with `MP-01`–`MP-02`; depends only on Wave 1 `score-core`)*
- **`blast_radius`:**
  - `pkg/core/playback/fermata.go` *(new)*
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/expression_playback_test.go` *(new)*
- **Implementation Requirements:**
  - Author `pkg/core/playback/fermata.go` (stdlib + `measure`/`note`/`score`, **zero `float32`/`float64` struct fields** so `TestStaticCorePurity` stays green):
    - Implement `fermataHoldFactor(kind note.FermataKind) measure.Fraction`: `normal -> 3/2`, `angled -> 5/4`, `square -> 2/1`.
    - Implement `fermataTimeline` value object (`newFermataTimeline`, `beatToSecRat`, `beatToSec`, `totalDurationSec`):
      - Collect fermata intervals `[onsetBeat, endBeat)` across every event (note, chord, rest, tie head or continuation) in all parts, staves, measures, and voices.
      - Partition `[0, totalBeat]` at all measure boundaries and fermata endpoints.
      - Scale each elementary segment's exact `*big.Rat` seconds by the **maximum** covering fermata factor (never compounding simultaneous fermatas; kills `M-12`).
      - Build exact prefix-summed `cumSec []*big.Rat` and binary-search lookup `beatToSecRat`.
  - Update `compilePlan` in `pkg/core/playback/playback.go`:
    - Replace per-measure float accumulation with `fermataTimeline` driving `MeasureSpan.StartSec`/`DurationSec`, `PlayheadSpan.StartSec`/`DurationSec`, `TimedEvent.StartSec`/`DurationSec`, and `TotalDurationSec` (kills `M-13`).
    - Keep `TotalDurationBeat`, `MeasureSpan.DurationBeat`, and `PlayheadSpan.DurationBeat` strictly at written rational beats (kills `M-14`).
    - Keep `MeasureSpan.BeatDurationSec` at nominal `BeatToSeconds(tempo, ts.BeatUnit())`.
  - Author unit tests in `pkg/core/playback/expression_playback_test.go` covering `F-07A` (`normal=2.25s`, `angled=2.125s`, `square=2.5s` on 4/4 120 BPM), `F-07B` (SATB simultaneous `max=3/2`, mixed `normal`+`square=2/1`, post-fermata part alignment), `F-07C` (gapless `MeasureSpans`/`PlayheadSpans` ending at `TotalDurationSec`, tied-continuation fermata matching `bach-bwv10.7` m22, rest+note fermata matching `weber` m37), and `F-07N1`–`F-07N3` (zero written-beat drift, partial cross-voice fermata overlap).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(Fermata|PlaybackCompiler)' ./pkg/core/playback/...
  ```
- **`done_when`:** All fermata timing tests and existing `TestPlaybackCompiler` golden tests pass with `-race`, zero float fields exist on internal structs, and zero written-beat drift occurs.

---

### `MP-04` — Tied-Chain Articulation Shaping & Key-Aware Diatonic Ornament Realizer
- **`deps`:** `["MP-03"]`
- **`blast_radius`:**
  - `pkg/core/playback/expression.go`
  - `pkg/core/playback/ornament.go` *(new)*
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/expression_playback_test.go`
- **Implementation Requirements:**
  - Update `pkg/core/playback/expression.go` with `articulationProfile` value object (`resolveArticulationProfile(headEv, tailEv note.Event)`, `velocityDelta() int`, `gateFactor() measure.Fraction`):
    - Attack velocity deltas from `headEv`: `accent` (`+18`), `marcato` (`+26`), `tenuto` (`+6`), additive, clamped to `[1..127]` (`F-08N1`).
    - Release gate from `tailEv` (`evTiming[chainIDs[len(chainIDs)-1]].event`; kills `M-15`): `staccato` + `tenuto` -> `3/4`; `staccato` -> `1/2`; `marcato` -> `3/4`; else `1/1`.
  - Author `pkg/core/playback/ornament.go` (stdlib + `measure`/`note`, zero float fields):
    - Implement `ornamentSlice` and `ornamentRealizer` (`primaryOrnament`, `subdivide`):
      - Priority `trill > turn > mordent` (`F-08N2`).
      - Key-aware diatonic neighbors via `main.TransposeDiatonic(+1, key)` and `main.TransposeDiatonic(-1, key)` (kills `M-16`).
      - **Trill:** Alternating `[main, upper]`, `step = min(1/32, dur/2)`, capped at 32 slices, final slice absorbs exact remainder, exact sum `== dur`.
      - **Turn:** 4 equal slices of `dur/4`: `[upper, main, lower, main]`.
      - **Mordent:** `[main, lower, main]` with `[1/32, 1/32, dur - 2/32]` when `dur/8 >= 1/32` (`dur >= 1/4`), falling back to equal thirds `[dur/3, dur/3, dur/3]` when `dur/8 < 1/32` (`F-08N3`).
  - Update `compilePlan` in `pkg/core/playback/playback.go`:
    - Keep `PlayheadSpan` strictly 1 per AST `EventID` with full written `ev.Duration` (`F-08N4`, kills `M-17`).
    - Resolve `tailEv` from `chainIDs`, apply `articulationProfile` velocity delta (clamped `[1..127]`) and `soundingDurBeat = totalDur * prof.gateFactor()`.
    - When `headEv` carries an ornament and `pitch` is `topPitch` (lower chord tones sustain cleanly; `F-08D`), emit one `TimedEvent` per `ornamentSlice` mapped through `fermataTimeline`, sharing `ev.EventID`, `TiedEventIDs`, and `TimingOffsetUs`; otherwise emit one `TimedEvent` over `[pos, pos + soundingDurBeat)`.
  - Expand `pkg/core/playback/expression_playback_test.go` covering `F-08A` (all 5 articulation profiles + full written `PlayheadSpan`), `F-08B` (tied head `accent` + tail `staccato`), `F-08C` (G-major B4 trill `[B4, C5]`, D-major E4 turn `[F#4, E4, D4, E4]`, F-major F4 mordent `[F4, E4, F4]`), `F-08D` (chord top-pitch trill + tied-start trill), and `F-08N1`–`F-08N4` (velocity clamp, ornament priority, short-note mordent thirds, 1 `PlayheadSpan` per `EventID`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/playback/...
  ```
- **`done_when`:** All `F-07*`, `F-08*`, chord, and Epic 1–2 playback tests pass with `-race`, and every file under `pkg/core/playback/` stays `<= 500` LOC.

---

### `MP-05` — 16/16 Corpus Expression Round-Trip, Unblocked Scores & Playback CLI Suite
- **`deps`:** `["MP-02", "MP-04"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/mxl_corpus_test.go`
- **Implementation Requirements:**
  - Extend `TestCorpusMXLRoundTripCLI` in `cmd/jiwa-cli/mxl_corpus_test.go` (preserving all existing Slice 2 checks):
    - Assert **0 `WarnUnsupportedElement`** with element `articulations`, `fermata`, or `ornaments` on both initial import and round-trip re-import across all 16 corpus scores (`F-05A`, `F-05N1`).
    - Verify gapless `MeasureSpans` and `PlayheadSpans` ending at `TotalDurationSec` (`eps <= 1e-6`), monotonic `TimedEvent.StartSec`, velocities in `[1..127]`, and `TotalDurationBeat` matching written bar sum across all 16 scores.
    - Assert `bach-bwv10.7` (16 fermatas), `bach-bwv101.7` (24 fermatas), and `mozart-k545-mvt1-expo` (1 ornament) emit **0 disallowed warnings** of any kind, preserve exact expression counts across export -> re-import, and reflect fermata hold stretching / ornament subdivision in `compile-playback`.
    - Assert `haydn-op74no1-mvt3` validates cleanly with deduplicated staccatos (`F-06A`), and `weber-concertino-clarinet` preserves both rest fermatas in m37 across import, export, and re-import (`F-06B`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All 16/16 corpus scores pass the 5-stage CLI round-trip with 0 expression warnings, 3 newly unblocked scores pass with 0 disallowed warnings, rest fermatas and deduplicated articulations round-trip losslessly, and all playback plans validate gaplessly.

---

### `MP-06` — Domain Purity, Rational Invariant, Ontology & Frozen-Boundary Gate
- **`deps`:** `["MP-05"]`
- **`blast_radius`:**
  - `docs/epics/articulations-fermata-ornaments/domains/musicxml-playback/06-software.md` *(Stage 5 SWE report; repo-wide verification gate)*
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...` confirming `TestStaticCorePurity` passes (zero forbidden imports, zero external deps, zero float fields outside `playback`'s 4 allowlisted DTOs, ISP `<= 4` methods, anti-anemic receiver counts).
  - Run `bizwf ontology check` and confirm `status: "ok"`.
  - Verify zero `float32`/`float64` identifiers exist in non-test files under `pkg/core/musicxml/`.
  - Verify `coding-ontology/v1` budgets: every non-DTO domain type (`parsedExpressions`, `fermataTimeline`, `articulationProfile`, `ornamentRealizer`, `staffVoiceMap`, `pendingNote`, `spanReconciler`, `tieGraph`, `MusicXMLCodec`, `DefaultPlaybackCompiler`) has `>= 1` receiver method, functions `<= 50 LOC`, `nesting <= 3`, and non-test files `<= 500 LOC`.
  - Verify `git diff --name-only` stays strictly inside `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`, and `docs/epics/articulations-fermata-ornaments/domains/musicxml-playback/**`, with zero edits to frozen/protected paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && \
    test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
    ! grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/
  ```
- **`done_when`:** Full Go race suite passes, `bizwf ontology check` returns `status: "ok"`, zero floats exist in `pkg/core/musicxml/`, zero frozen paths are touched, and all `AC-5`–`AC-8` (`F-05*`–`F-08*`, `M-09`–`M-17`) oracles are green.
