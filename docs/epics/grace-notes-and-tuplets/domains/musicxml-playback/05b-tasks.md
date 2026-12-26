# 05b. Implementation Task DAG — `musicxml-playback` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — requires Wave 1 `score-core` contracts)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan delivers lossless MusicXML grace-note and exact-rational tuplet import/export alongside deterministic grace-stealing and zero-drift tuplet playback across seven dependency-ordered tasks. MusicXML codec tasks (`MP-01`–`MP-03`) and playback compiler tasks (`MP-04`–`MP-05`) execute in parallel once Wave 1 `score-core` merges, converging on the 16-score corpus CLI gate (`MP-06`) and purity/ontology verification (`MP-07`). Every task binds an explicit file blast radius to a deterministic Go test oracle killing mutants `M-11`–`M-18`.

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures / Mutants |
| :--- | :--- | :--- | :--- |
| **MP-01** | Typed Grace & Tuplet XML Decoding, Exact Rational Derivation, Group Tracking & Pinning | `[]` | `AC-5`, `AC-6` (`F-05N1`, `F-06A`, `F-06N1`–`F-06N3`, `M-11`, `M-12`) |
| **MP-02** | Chronological Grace-Anchored Slur Reconciliation & Grace-Tie Ban | `["MP-01"]` | `AC-6` (`F-06A`, `F-06B`, `M-07`) |
| **MP-03** | Lossless Grace & Tuplet MusicXML Export + Overflow-Safe Divisions | `["MP-02"]` | `AC-5`, `AC-6` (`F-06C`, `F-06D`, `F-06N4`, `M-13`, `M-14`) |
| **MP-04** | Exact-Rational Grace-Note Playback Realization & Gapless Metric Playhead | `[]` | `AC-7` (`F-07A`–`F-07D`, `F-07N1`–`F-07N3`, `M-15`–`M-17`) |
| **MP-05** | Exact-Rational Tuplet Playback Compilation, Tie/Articulation Composition & Drift Stress | `["MP-04"]` | `AC-8` (`F-08A`–`F-08C`, `F-08N1`–`F-08N2`, `M-18`) |
| **MP-06** | 16/16 Corpus Grace & Tuplet Round-Trip, 4 Unblocked Scores & Playback CLI Gate | `["MP-03", "MP-05"]` | `AC-5`, `AC-6`, `AC-7`, `AC-8` (`F-05A`, `F-06A`–`F-06D`) |
| **MP-07** | Domain Purity, Rational Invariant, LOC Budgets, Ontology & Frozen-Boundary Gate | `["MP-06"]` | `AC-4`, `AC-5`–`AC-8` (Wave 2 release gate) |

---

## 2. Detailed Task Specifications

### `MP-01` — Typed Grace & Tuplet XML Decoding, Exact Rational Derivation, Group Tracking & Pinning
- **`deps`:** `[]` *(Wave 2 start; depends on Wave 1 `score-core` merged on branch)*
- **`blast_radius`:**
  - `pkg/core/musicxml/import_types.go`
  - `pkg/core/musicxml/grace_tuplet.go` *(new)*
  - `pkg/core/musicxml/voice_map.go`
  - `pkg/core/musicxml/import.go`
  - `pkg/core/musicxml/import_measure.go`
  - `pkg/core/musicxml/grace_tuplet_test.go` *(new)*
- **Implementation Requirements:**
  - Update `pkg/core/musicxml/import_types.go`:
    - Add `xmlGrace` (`Slash string`), `xmlTimeModification` (`ActualNotes int`, `NormalNotes int`, `NormalType string`), and `xmlTuplet` (`Type string`, `Number int`, `Bracket string`, `ShowNumber string`).
    - Update `xmlNote` with `Grace *xmlGrace`, `Type string`, `Dots []struct{}`, and `TimeMod *xmlTimeModification`.
    - Add `Tuplets []xmlTuplet` on `xmlNotations` **ahead** of `Other []xmlAnyItem` so `<tuplet>` never emits `WarnUnsupportedElement:tuplet` (kills `M-11`).
  - Author `pkg/core/musicxml/grace_tuplet.go` (zero `float32`/`float64` identifiers):
    - Implement `parseXMLNoteTypeDuration(typeStr string, dotCount int) (measure.Fraction, bool)` covering `"whole"` through `"64th"` and 0–2 dots.
    - Implement `decodeGraceMeta(xn xmlNote) *note.GraceMeta`: `slash="yes"` maps to `note.GraceAcciaccatura`, otherwise `note.GraceAppoggiatura`; missing/invalid `<type>` defaults `DisplayDuration` to `1/8` (`F-06N1`).
    - Implement `resolveImportedDuration(xn xmlNote, divisions int64) (dur, writtenDur measure.Fraction, hasTimeMod, ok bool)`: computes exact `writtenDur * NormalNotes / ActualNotes` when `<time-modification>` and `<type>` are valid (recovering exact `1/12`, `1/24`, `3/88`, `3/104` on quantized Weber divisions `341/342/118/119`; kills `M-12`), falling back cleanly to raw `<duration>` when `<type>` is missing (`F-06N3`).
    - Implement `tupletGroupTracker` (`newTupletGroupTracker`, `assign`, `onGrace`, `onNonTuplet`): assigns deterministic `GroupID`s per `(staffIdx, voiceSlot)`, ignores nested `<tuplet number="2">` (`Number > 1`) cleanly (`F-06N2`), preserves optional `Bracket` and `ShowNumber`, and closes active groups on `<tuplet type="stop"/>`, non-tuplet metric events, or intervening grace notes (Weber P1 m86 contiguity safety).
  - Update `pkg/core/musicxml/voice_map.go`:
    - In `buildStaffVoiceMap`, change `if xn.Grace != nil || xn.Duration <= 0` to `if xn.Grace == nil && xn.Duration <= 0` so voices opening with a grace note are preserved (`F-05N1`).
    - Guard grace chord tone merging so lyrics/fermata are never merged onto grace events.
  - Update `pkg/core/musicxml/import.go` and `pkg/core/musicxml/import_measure.go` (keep `import_measure.go <= 500` LOC):
    - Initialize `tupletTracker: newTupletGroupTracker(staffCount)` on `measureParseState`.
    - Replace the `<grace/>` skip block in `handleImportedNote` with `handleImportedGraceNote` (zero cursor advance, no `attachToPitchedNote` so preceding dynamics attach to the metric host note as in Haydn m3/m32/m49, slur extraction retained, defensive grace-chord merge, `tupletTracker.onGrace`).
    - Use `resolveImportedDuration` and `tupletTracker.assign` / `onNonTuplet` for metric notes, chords, and rests.
    - In `finalizeImportedMeasure`, pin grace notes with `pn.offset.Cmp(cap) <= 0` (preserving trailing *Nachschlag* at bar end) and metric events with `(pn.ev.IsPitched() || pn.ev.Fermata != nil || pn.ev.Tuplet != nil) && pn.offset.Cmp(cap) < 0` (preserving tuplet rests in Weber m81/m83). Clear `evCopy.Tuplet = nil` if bar-end trimming modifies `evCopy.Duration`.
  - Author unit tests in `pkg/core/musicxml/grace_tuplet_test.go` covering `F-05N1`, `F-06N1`–`F-06N3`, Weber m81/m83 tuplet rests, Weber m86 grace-inside-tuplet, Weber m48/m84/m107/m237 trailing grace notes, Haydn m3 dynamic-before-grace, and exact `1/12`, `1/24`, `3/88`, `3/104` rational derivation.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(GraceImport|TupletImport|VoiceOpensWithGrace|NestedTupletIgnored|WeberGraceAndTuplet)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All grace/tuplet import tests pass with `-race`, zero `WarnUnsupportedElement` warnings fire for `grace`/`tuplet`/`time-modification`, and `import_measure.go` remains `<= 500` LOC.

---

### `MP-02` — Chronological Grace-Anchored Slur Reconciliation & Grace-Tie Ban
- **`deps`:** `["MP-01"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/reconcile.go`
  - `pkg/core/musicxml/import_measure.go`
  - `pkg/core/musicxml/grace_tuplet_test.go`
- **Implementation Requirements:**
  - Update `pkg/core/musicxml/reconcile.go`:
    - Add `slotBefore(a, b importTimelineSlot) bool` ordering by `(onsetBeat, measureIdx, eventIdx)`.
    - In `acceptSlur`, replace `start.onsetBeat.Cmp(end.onsetBeat) >= 0` with `!slotBefore(start, end)` so grace-to-main (`haydn` P1 m1, `weber` m86), grace-to-grace (`weber` m69, m82), and main-to-trailing-grace (`weber` m26, m27) slurs all reconcile cleanly.
    - In `acceptTie`, reject any `SpanTie` where `start.event.Grace != nil || end.event.Grace != nil` with `WarnUnclosedSpan`.
  - Update `recordVoicePendingSpans` in `pkg/core/musicxml/import_measure.go`:
    - Guard tie open/close matching with `if pn.ev.Grace == nil` while keeping slur stop/start matching active for grace notes.
  - Expand `pkg/core/musicxml/grace_tuplet_test.go` with tests verifying all 3 grace-slur shapes (`F-06A`, `F-06B`), zero unclosed grace slurs on `haydn-op74no1-mvt3` and `weber-concertino-clarinet`, and explicit rejection of grace-note ties.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(GraceSlur|GraceTieRejected|Reconcile)' ./pkg/core/musicxml/...
  ```
- **`done_when`:** All 30 grace-anchored slurs across Haydn and Weber validate with zero `WarnUnclosedSpan` warnings, grace ties are rejected cleanly, and existing `reconcile_test.go` passes with `-race`.

---

### `MP-03` — Lossless Grace & Tuplet MusicXML Export + Overflow-Safe Divisions
- **`deps`:** `["MP-02"]`
- **`blast_radius`:**
  - `pkg/core/musicxml/grace_tuplet.go`
  - `pkg/core/musicxml/export.go`
  - `pkg/core/musicxml/grace_tuplet_test.go`
- **Implementation Requirements:**
  - Extend `pkg/core/musicxml/grace_tuplet.go` with pure export helpers:
    - `tupletBoundaryMap` (`computeTupletExportBounds`, `boundsFor`): flags `isStart` and `isStop` per event index in a voice.
    - `xmlDurationTypeWith64(f measure.Fraction)` supporting `"whole"`..`"64th"` (0–2 dots).
    - `writeGraceNoteXML`: emits `<grace slash="yes"/>` or `<grace/>`, optional `<chord/>`, `<pitch>`, `<voice>`, `<type>`/`<dot/>` from `DisplayDuration`, optional `<staff>`, and `<notations>` (slurs + expressions on `i == 0` only); **strictly omits `<duration>`** (`F-06C`, kills `M-13`).
    - `writeTimeModificationXML` and `writeTupletNotationsXML`: emits `<time-modification><actual-notes>...</actual-notes><normal-notes>...</normal-notes></time-modification>` and `<tuplet type="start|stop" number="1" .../>` (preserving `bracket` and `show-number` when set) on notes, primary chord tones (`i == 0`), and tuplet rests.
    - `safeLCM64(a, b, limit int64) (int64, bool)` (`maxExportDivisions = 1_000_000`) and `safeDurationUnits(d measure.Fraction, divisions int64) int64` using `*big.Int` overflow protection (`F-06N4`, kills `M-14`).
  - Update `pkg/core/musicxml/export.go` (keep `<= 500` LOC):
    - In `computeExportDivisions`, skip `ev.Grace != nil || ev.Duration.IsZero()` and use `safeLCM64` so Weber computes exact `3432` while pathological coprime denominators never overflow to negative or zero.
    - In `exportMusicXML` / `writeNoteXML`, precompute `tupletBoundaryMap` per voice, dispatch `ev.Grace != nil` to `writeGraceNoteXML`, and use `ev.Tuplet.WrittenDuration` + `writeTimeModificationXML` + `writeTupletNotationsXML` on tuplet rests, notes, and chords.
  - Expand `pkg/core/musicxml/grace_tuplet_test.go` verifying:
    - Exported `<grace/>` XML omits `<duration>` (`F-06C`, kills `M-13`).
    - Exported tuplet notes/chords/rests emit exact `<duration>`, written `<type>`, `<time-modification>`, and `<tuplet type="start|stop"/>` (`F-06C`).
    - `computeExportDivisions` returns exact `3432` on Weber and clamps safely without overflow on synthetic coprime tuplets (`F-06N4`, kills `M-14`).
    - Lossless export -> re-import round-trip on `weber-concertino-clarinet` and `haydn-op74no1-mvt3` (`>= 98%` tone retention, exact grace/tuplet/rest counts, 0 unclosed grace slurs; `F-06D`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/musicxml/...
  ```
- **`done_when`:** All `pkg/core/musicxml` tests pass with `-race`, zero floats exist in non-test files, and both `export.go` and `import_measure.go` stay `<= 500` LOC.

---

### `MP-04` — Exact-Rational Grace-Note Playback Realization & Gapless Metric Playhead
- **`deps`:** `[]` *(parallelizable with `MP-01`–`MP-03`; depends only on Wave 1 `score-core`)*
- **`blast_radius`:**
  - `pkg/core/playback/grace.go` *(new)*
  - `pkg/core/playback/playback.go`
  - `pkg/core/playback/grace_tuplet_playback_test.go` *(new)*
- **Implementation Requirements:**
  - Author `pkg/core/playback/grace.go` (stdlib + `measure`/`note`, **zero `float32`/`float64` struct fields**):
    - Implement `graceSlice`, `trailingTrim`, `voiceGracePlan` (`hostShift`, `hostTrim`, `slicesFor`, `tiedTrimFor`), and `graceRunScheduler` (`planVoice`):
      - **Leading acciaccatura (`k` notes before pitched host `H` of written `D`):** `S = min(k * 1/32, D / 4)` across `[pos, pos + S)`; host shifts start by `S` (`F-07A`, kills `M-15`, `M-16`).
      - **Leading appoggiatura (`k` notes before pitched host `H` of written `D`):** `S = D / 3` when `isDottedBaseDuration(H)` else `S = D / 2`, divided equally across `k` notes in `[pos, pos + S)`; host shifts start by `S` (`F-07B`, kills `M-15`).
      - **Trailing *Nachschlag* (no following pitched metric event in voice/measure):** steals `S = min(k * 1/32, D_prev / 4)` from the tail of preceding pitched event `prev` (`[prevEnd - S, prevEnd)`), setting `hostEndTrim` for local notes (Weber m48/m84/m107 trills) and `tiedTailTrims` for tie continuations (Weber m237) (`F-07C`, kills `M-16`). When no preceding pitched note exists (`F-07N2`), steals `min(k * 1/32, R_next / 4)` forward into a following rest (or `min(k * 1/32, R_prev / 4)` backward into a preceding rest) clamped to `[0, TotalDurationBeat]`.
    - Implement `trimEmittedTail(events *[]TimedEvent, prevEventID string, cutoffBeat measure.Fraction, beatToSec func(measure.Fraction) float64)` for cross-measure tied continuations.
  - Update `compilePlan` in `pkg/core/playback/playback.go` (keep `<= 500` LOC):
    - Precompute `gp := newGraceRunScheduler().planVoice(v.Events, barStartBeats[mIdx], curBeat, tg)` for each voice.
    - When `ev.Grace != nil`: skip `PlayheadSpan` emission (`F-07D`, kills `M-17`), emit `TimedEvent`s for `gp.slicesFor(eIdx)` (handling grace chords, dynamics, velocity deltas, humanization), and apply `trimEmittedTail` when `gp.tiedTrimFor(eIdx)` is present.
    - For metric pitched events: apply `startShift` (from `H.Duration`, not `totalDur`, preserving tie tail; `F-07N3`) and `endTrim` before `ornRealizer.subdivide`, keeping `TotalDurationBeat`, `MeasureSpans`, `TotalDurationSec`, and metric `PlayheadSpans` invariant and gapless (`F-07D`).
  - Author unit tests in `pkg/core/playback/grace_tuplet_playback_test.go` covering `F-07A`–`F-07D` and `F-07N1`–`F-07N3` (including bar 0 beat 0 non-negative clamping, multi-note `D/4` clamp, dotted vs undotted appoggiatura, trailing *Nachschlag* after trill and after tied continuation, rest-only fallback, gapless metric-only `PlayheadSpans`, and monotonic `StartSec`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(GracePlayback|Acciaccatura|Appoggiatura|Nachschlag|PlaybackCompiler)' ./pkg/core/playback/...
  ```
- **`done_when`:** All grace playback tests and existing playback suites pass with `-race`, zero float fields exist on internal structs, and `PlayheadSpans` remain strictly metric and gapless.

---

### `MP-05` — Exact-Rational Tuplet Playback Compilation, Tie/Articulation Composition & Drift Stress
- **`deps`:** `["MP-04"]`
- **`blast_radius`:**
  - `pkg/core/playback/grace_tuplet_playback_test.go`
  - `pkg/core/playback/playback.go` *(only if a tuplet edge case surfaces during verification)*
- **Implementation Requirements:**
  - Verify and expand `pkg/core/playback/grace_tuplet_playback_test.go` covering all `AC-8` fixtures:
    - `F-08A`: Complete 4/4 bars of `3:2` (12 notes), `9:6` (24 notes), `11:12` (11 notes + rest fill), and `13:12` (13 notes + rest fill) asserting exact rational `StartBeat`/`EndBeat`, bar sum equality, and `|eventEnd - TotalDurationSec| <= 1e-6` (kills `M-18`).
    - `F-08B`: `3:2` triplet with embedded rest `[C5(1/12), Rest(1/12), E5(1/12)]` at `120 BPM` asserting exact `E5.StartBeat == 1/6` (`0.333333 s`) and silent `1/12` gap.
    - `F-08C`: Two tied `1/12` tuplet notes with tail `staccato` compiling into one tied `TimedEvent` of `1/6` nominal beat duration with `1/2` release gate (`1/12` sounding).
    - `F-08N1`: 100 consecutive `13:12` groups stress test asserting final `StartSec` matches exact `*big.Rat` `beatToSecRat` within `<= 1e-6` seconds (kills `M-18`).
    - `F-08N2`: All-rest tuplet group emitting `0` `TimedEvent`s while keeping `PlayheadSpans` strictly gapless across `[0, TotalDurationSec]`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/core/playback/...
  ```
- **`done_when`:** All `F-07*`, `F-08*`, expression, chord, and Epic 1–2 playback tests pass with `-race`, and every file under `pkg/core/playback/` stays `<= 500` LOC.

---

### `MP-06` — 16/16 Corpus Grace & Tuplet Round-Trip, 4 Unblocked Scores & Playback CLI Gate
- **`deps`:** `["MP-03", "MP-05"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/mxl_corpus_test.go`
- **Implementation Requirements:**
  - Extend `TestCorpusMXLRoundTripCLI` in `cmd/jiwa-cli/mxl_corpus_test.go` (preserving all existing Slice 2–3 checks):
    - Extend `assertNoChordOrVoiceWarnings` to also fail on `WarnUnsupportedElement` with `grace`, `tuplet`, or `time-modification` across all 16 corpus scores on both initial import and round-trip re-import (`F-05A`, kills `M-11`).
    - Extend `validatePlaybackPlanInvariants` to also assert `ev.StartSec >= 0`, `ev.DurationSec > 0`, `ev.StartSec + ev.DurationSec <= plan.TotalDurationSec + eps`, and per-staff gapless `PlayheadSpans` covering `[0, plan.TotalDurationSec]` with zero overlaps (`F-07D`, `F-11B`, kills `M-17`).
    - Add `countCorpusGraceAndTuplets(s *score.Score)` asserting exact round-trip preservation across export -> re-import, specifically verifying:
      - `weber-concertino-clarinet`: `34` grace notes (including trailing *Nachschlag* at `offset == cap` in m48/m84/m107/m237), `3` tuplet rests (m81, m83), exact `3:2`/`9:6`/`11:12`/`13:12` durations (`1/12`, `1/24`, `3/88`, `3/104`), `0` disallowed warnings, `0` unclosed grace slurs (`F-06A`, `F-06D`).
      - `haydn-op74no1-mvt3`: `30` grace notes, `0` unclosed grace slurs, `>= 98%` round-trip tone retention (`F-06B`, `F-06D`).
      - `mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, `weber-concertino-clarinet`: all 4 newly unblocked scores pass Part A with `0` disallowed warnings (`F-05A`, raising total passing scores to `>= 11/16`).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All 16/16 corpus scores pass the 5-stage CLI round-trip with 0 grace/tuplet/time-modification warnings, all 4 newly unblocked scores pass with 0 disallowed warnings, Weber and Haydn grace/tuplet/slur invariants hold across round-trip, and all 16 playback plans pass gapless validation.

---

### `MP-07` — Domain Purity, Rational Invariant, LOC Budgets, Ontology & Frozen-Boundary Gate
- **`deps`:** `["MP-06"]`
- **`blast_radius`:**
  - `docs/epics/grace-notes-and-tuplets/domains/musicxml-playback/06-software.md` *(Stage 5 SWE report; repo-wide verification gate)*
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./...` confirming `TestStaticCorePurity` passes (zero forbidden imports, zero external deps, zero float fields outside `playback`'s 4 allowlisted DTOs, ISP `<= 4` methods, anti-anemic receiver counts).
  - Run `bizwf ontology check` and confirm `status: "ok"`.
  - Verify zero `float32`/`float64` identifiers exist in non-test files under `pkg/core/musicxml/`.
  - Verify `coding-ontology/v1` budgets: every non-DTO domain type (`tupletGroupTracker`, `tupletBoundaryMap`, `voiceGracePlan`, `graceRunScheduler`, `parsedExpressions`, `fermataTimeline`, `articulationProfile`, `ornamentRealizer`, `staffVoiceMap`, `pendingNote`, `spanReconciler`, `tieGraph`, `MusicXMLCodec`, `DefaultPlaybackCompiler`) has `>= 1` receiver method, functions `<= 50 LOC`, `nesting <= 3`, and every non-test file under `pkg/core/musicxml/` and `pkg/core/playback/` stays `<= 500 LOC`.
  - Verify `git diff --name-only` stays strictly inside `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`, and `docs/epics/grace-notes-and-tuplets/domains/musicxml-playback/**`, with zero edits to frozen/protected paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && \
    test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
    ! grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/ && \
    find pkg/core/musicxml pkg/core/playback -maxdepth 1 -name '*.go' ! -name '*_test.go' -exec awk 'END{if(NR>500){print FILENAME ": " NR " LOC > 500"; exit 1}}' {} \;
  ```
- **`done_when`:** Full Go race suite passes, `bizwf ontology check` returns `status: "ok"`, zero floats exist in `pkg/core/musicxml/`, non-test files stay `<= 500` LOC, zero frozen paths are touched, and all `AC-5`–`AC-8` (`F-05*`–`F-08*`, `M-11`–`M-18`) oracles are green.
