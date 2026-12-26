# 06. Software Delivery — `score-core` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Status:** Complete — ready for Tech Lead review  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Upstream Specs:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## 1. Summary of Changes

All six tasks (`SC-01` through `SC-06`) were implemented via TDD Red-Green-Refactor strictly inside `score-core`'s pure stdlib-only write scope:

- **`SC-01` — Pure `note` Grace & Tuplet Value Model + Stable `Voice` Normalization**
  - Added [`pkg/core/note/grace_tuplet.go`](../../../../../pkg/core/note/grace_tuplet.go) defining `GraceKind`, `GraceMeta`, `TupletShowNumber`, `TupletMeta`, `IsValidGraceDisplayDuration`, `IsValidWrittenDuration`, `NewGraceNote`, and `Event` methods (`IsGrace`, `IsTuplet`, `ToggleGraceSlash`, `EqualGraceTuplet`, `validateGraceAndTuplet`).
  - Updated [`pkg/core/note/event.go`](../../../../../pkg/core/note/event.go) with `Grace`/`Tuplet` (`omitempty`), `validateGraceAndTuplet()` in `Validate()`, immutability guards in `WithDuration`/`WithLyrics`, and deep copies in `Clone()`.
  - Updated [`pkg/core/note/expression.go`](../../../../../pkg/core/note/expression.go) to reject non-nil fermatas on grace events.
  - Updated [`pkg/core/note/voice.go`](../../../../../pkg/core/note/voice.go) to switch `NormalizeGaps` to `sort.SliceStable` (grace spans ahead of non-grace at equal offset), add `HasMetricNotesPast`, and skip grace notes in `LastNoteBefore`.
  - Added [`pkg/core/note/grace_tuplet_test.go`](../../../../../pkg/core/note/grace_tuplet_test.go).

- **`SC-02` — Measure Tuplet Contiguity, Grace-Slur Ordering, Tie Ban, Tuplet-Rest Pinning & Bar-Shrinkage Clipping**
  - Updated [`pkg/core/score/part.go`](../../../../../pkg/core/score/part.go) with `validateVoiceTupletGroups` inside `Measure.Validate` enforcing grace-transparent contiguous same-ratio `GroupID` runs.
  - Updated [`pkg/core/score/validate.go`](../../../../../pkg/core/score/validate.go) with `slotBefore(a, b)` strict total order `(onsetBeat, measureIdx, eventIdx)` for `SpanSlur`.
  - Updated [`pkg/core/score/span.go`](../../../../../pkg/core/score/span.go) (0 net LOC added; `496` LOC) to ban grace endpoints in `ResolveTieMIDI` and use `!slotBefore(startSlot, endSlot)` in `reconcileSpans`.
  - Updated [`pkg/core/score/apply_event.go`](../../../../../pkg/core/score/apply_event.go) to pin `ev.Tuplet != nil` in `collectSurvivingNotes` and clip grace notes with `Offset > cap` in `collectSurvivingWithinCapacity`.
  - Updated [`pkg/core/score/apply_score.go`](../../../../../pkg/core/score/apply_score.go) to use `HasMetricNotesPast` during time-signature and pickup shrinkage.
  - Updated [`pkg/core/score/apply_helpers.go`](../../../../../pkg/core/score/apply_helpers.go) to compare `ea.EqualGraceTuplet(eb)` in `measureEqual`.
  - Added [`pkg/core/score/grace_tuplet_core_test.go`](../../../../../pkg/core/score/grace_tuplet_core_test.go).

- **`SC-03` — Typed Grace & Tuplet Commands, Tuplet-Rest Delete & Atomic Undo/Redo**
  - Added `PrefixTuplet = "tup"` in [`pkg/core/score/id.go`](../../../../../pkg/core/score/id.go).
  - Added [`pkg/core/score/command_grace_tuplet.go`](../../../../../pkg/core/score/command_grace_tuplet.go) (`CmdInsertGraceNote`, `CmdToggleGraceSlash`, `CmdApplyTuplet`, `CmdRemoveTuplet` + validated Command structs).
  - Added [`pkg/core/score/apply_grace_tuplet.go`](../../../../../pkg/core/score/apply_grace_tuplet.go) (leading/trailing grace insertion, slash toggle, single- and multi-event tuplet application, tuplet dissolution, grace delete, and tuplet-note rest substitution).
  - Registered decoders in [`pkg/core/score/command.go`](../../../../../pkg/core/score/command.go), dispatched in [`pkg/core/score/command_v2.go`](../../../../../pkg/core/score/command_v2.go), and delegated grace/tuplet deletion from [`pkg/core/score/apply_event.go`](../../../../../pkg/core/score/apply_event.go).
  - Added [`pkg/core/score/command_grace_tuplet_test.go`](../../../../../pkg/core/score/command_grace_tuplet_test.go).

- **`SC-04` — Grace-Note Non-Interference Across Voicing, Linting & Lyric Strip DSL**
  - Added `!ev.IsGrace()` skip guards in [`pkg/core/score/apply_voicing.go`](../../../../../pkg/core/score/apply_voicing.go), [`pkg/core/lint/lint.go`](../../../../../pkg/core/lint/lint.go), and [`pkg/core/dsl/lyric.go`](../../../../../pkg/core/dsl/lyric.go).
  - Added `TestVoicingTransformSkipsGrace`, `TestChoralLinterSkipsGraceNotes_F02D`, and `lyric strip skips grace notes_F02D` in the corresponding test files.

- **`SC-05` — Lossless `jw1` Grace/Tuplet Records & Legacy Byte-Compatibility**
  - Added [`pkg/core/score/jw1_grace_tuplet.go`](../../../../../pkg/core/score/jw1_grace_tuplet.go) emitting optional `G\t...` and `T\t...` lines only when present and parsing them with strict bounds/column validation.
  - Updated [`pkg/core/score/jw1.go`](../../../../../pkg/core/score/jw1.go) to call `encodeJW1GraceTuplet`, dispatch `case "G":` / `case "T":`, and allow `0/1` chord decode prior to `s.Validate()`.
  - Added [`pkg/core/score/jw1_grace_tuplet_test.go`](../../../../../pkg/core/score/jw1_grace_tuplet_test.go).

---

## 2. File Inventory & LOC Budget (`<= 500` LOC)

| File | LOC | Status |
| :--- | :---: | :--- |
| `pkg/core/note/grace_tuplet.go` | 266 | New |
| `pkg/core/note/event.go` | 439 | Modified |
| `pkg/core/note/expression.go` | 301 | Modified |
| `pkg/core/note/voice.go` | 204 | Modified |
| `pkg/core/score/id.go` | 99 | Modified |
| `pkg/core/score/part.go` | 274 | Modified |
| `pkg/core/score/validate.go` | 329 | Modified |
| `pkg/core/score/span.go` | 496 | Modified (0 net lines added) |
| `pkg/core/score/apply_event.go` | 476 | Modified |
| `pkg/core/score/apply_score.go` | 339 | Modified |
| `pkg/core/score/apply_helpers.go` | 218 | Modified |
| `pkg/core/score/apply_voicing.go` | 330 | Modified |
| `pkg/core/score/command_grace_tuplet.go` | 140 | New |
| `pkg/core/score/apply_grace_tuplet.go` | 336 | New |
| `pkg/core/score/command.go` | 442 | Modified |
| `pkg/core/score/command_v2.go` | 474 | Modified |
| `pkg/core/score/jw1.go` | 480 | Modified |
| `pkg/core/score/jw1_grace_tuplet.go` | 108 | New |
| `pkg/core/lint/lint.go` | 399 | Modified |
| `pkg/core/dsl/lyric.go` | 218 | Modified |

---

## 3. Verification Oracle Evidence

All task and repository verification gates exited `0`:

- `go test -race -count=1 ./...` — **PASS** (11/11 packages):
  - `cmd/jiwa-cli` (17.624s), `cmd/jiwa-wasm` (4.464s)
  - `pkg/core` (1.252s), `pkg/core/dsl` (1.026s), `pkg/core/lint` (1.021s), `pkg/core/measure` (1.029s), `pkg/core/musicxml` (11.906s), `pkg/core/note` (1.035s), `pkg/core/playback` (1.262s), `pkg/core/score` (1.526s), `pkg/core/session` (1.612s)
- `GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm` — **PASS**
- `bizwf ontology check` — **PASS** (`OK ontology check passed (149 files checked)`)
- `grep -Eq 'type [A-Za-z0-9_]*Grace[A-Za-z0-9_]*Command struct' pkg/core/score/command*.go` — **PASS**
- Float check across `pkg/core/{note,score,lint,dsl}/*.go` (non-test) — **0 code uses** (only two pre-existing comments in untouched `pkg/core/score/rehearsal_link.go`).
- Frozen-path diff check (`docs/ontology.cue`, `pkg/core/measure`, `pkg/core/musicxml`, `pkg/core/playback`, `pkg/core/session`, `pkg/core/purity_test.go`, `cmd`, `testdata/corpus`, `scripts/*`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`) — **0 diffs**.

---

## 4. Mutant Coverage & Workspace Notes

- **Mutants Killed (`M-01`–`M-10`):**
  - `M-01`: `TestGraceEventNegativeInvariants` (`F-01N1`, `F-01N2`) + mutator guards.
  - `M-02`: `TestTupletValidationCorpusRatiosAndClone` (`F-01N4`).
  - `M-03`: `TestTupletContiguity` (`F-01N6`, split group & ratio mismatch, plus valid grace-inside-tuplet).
  - `M-04`: `TestEventJSONOmitsGraceAndTupletWhenNil` & `TestJW1GraceTupletRoundTripAndLegacyCompat` (`F-01C`).
  - `M-05`: `TestVoiceNormalizeGapsGraceRunTrailingAndTupletRest` (`F-02A`).
  - `M-06`: `TestVoiceNormalizeGapsGraceRunTrailingAndTupletRest` & `TestTrailingGraceAndBarShrinkage` (`F-02B`).
  - `M-07`: `TestGraceSlurOrdering` & `TestGraceTieBan` (`F-02C`, `F-02N3`).
  - `M-08`: `TestToggleGraceSlashAndNegatives` (`F-03B`, `F-03N1`).
  - `M-09`: `TestMeasureEqualGraceTuplet`, `TestApplyRemoveTupletAndNegatives`, `TestBatchGraceTupletUndoRedo` (`F-03C`).
  - `M-10`: `TestStaticCorePurity`, `bizwf ontology check`, and frozen-boundary check (`F-04A`, `F-04N1`).
- **Workspace Note:** Pre-existing dirty `docs/epics/articulations-fermata-ornaments/07-working-tool.md` and concurrent Wave 1 `engraver-mei` files under `web/` were observed in `git status` and left completely untouched.
- **CI Self-Heal (PR #48, `ddf7872`):** Fixed `TS2542` in `web/src/engraver/__tests__/verovioEngraver.test.ts` (`const evs = [...fullEvents(s)];`) so the `readonly RawEventGeometry[]` array is copied before assigning index `0`. Verified `npm run typecheck`, `npm test` (32/32 files, 179/179 tests), and `npm run build` all pass.
