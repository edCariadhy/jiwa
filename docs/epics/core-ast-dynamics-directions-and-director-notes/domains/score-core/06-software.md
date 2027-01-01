# 06. Software Implementation — `score-core` (`core-ast-dynamics-directions-and-director-notes`)

> **Epic:** `core-ast-dynamics-directions-and-director-notes` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 1)  
> **Bounded Domain:** `score-core` (Wave 1 of 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)

## Summary

Implemented the pure-Go core AST expansion for 13 canonical dynamics (8 sustaining + 5 sudden accents), co-located score directions (`SpanDirection`, `dir_*`), persistent director notes (`Score.DirectorNotes`, `dn_*`), four atomic undoable commands (`SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`), central post-apply reconciliation with stale-batch patch reset guards, and Mini-DSL `SetDynamicCommand` emission. Zero production edits were made outside `pkg/core/score` and `pkg/core/dsl`.

## Tasks Completed (`SC-01` – `SC-06`)

| Task | Status | Key Deliverables |
| :--- | :---: | :--- |
| **`SC-01`** | Done | Added `PrefixDirection` (`dir`) and `PrefixDirectorNote` (`dn`) in `id.go`; created `direction.go` (13-token `DynamicLevel`, integer velocity/accent/settle helpers, `DirectionCategory`, `DirectionPlacement`, `Span.Normalize`/`EffectivePlacement`, `validateDirectionSpan`); updated `span.go` (487 LOC), `apply_structure.go`, and `validate.go`. |
| **`SC-02`** | Done | Created `director_note.go` (`DirectorNote` entity, `cloneDirectorNotes`, `directorNotesEqual`, `reconcileDirectorNotes`, `DirectorNotesSpec`); added `Score.DirectorNotes` (`omitempty`) and clone wiring in `score.go`; extended `UniqueIDSpec` and registered `DirectorNotesSpec` in `validate.go`. |
| **`SC-03`** | Done | Created `command_direction.go` and `apply_direction.go` (flat guard clauses, explicit `"level":null` pointer on `SetDynamicCommand.Level`); registered 4 commands in `command.go`; ordered `DirectorNotesChanged` before `StructureChanged` in `delta.go` (forward/reverse) and added `Delta` projection; extracted `syncReconciledPatch` with stale-batch reset guard in `apply_helpers.go` and wired `command_v2.go` (478 LOC). |
| **`SC-04`** | Done | Created `pkg/core/score/direction_test.go` covering `AC-1` through `AC-9` (13-token math, `SetDynamic` replace/clear/no-op/undo/redo, `SpanDirection` JSON without `voiceSlot`, co-location, rune bounds, cross-kind guards, `DirectorNote` CRUD/validation, `DeleteMeasure`/`RemovePart` pruning + undo/redo, deep-copy isolation, `Delta` omission, and `BatchCommand` add-then-prune reset guards). |
| **`SC-05`** | Done | Updated `pkg/core/dsl/dsl.go` to emit `SetDynamicCommand` with loop-safe `&lvl` copy; updated `pkg/core/dsl/dsl_test.go` (`@ultra`, `@rfz` negative cases + expanded positive & multi-note pointer-isolation tests); updated `pkg/core/musicxml/codec_test.go:86` from `<sfz/>` to `<rfz/>` without modifying production `pkg/core/musicxml/*.go`. |
| **`SC-06`** | Done | Added `TestCLIDynamicsDirectionsAndDirectorNotes` to `cmd/jiwa-cli/main_test.go` covering all 13 dynamics, directions, director notes, pruning, byte-exact undo/redo, and negative `DomainError` exits. |

## Verification Evidence

- **Go core & CLI race tests:** `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...` — **PASS** (`pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`, `cmd/jiwa-cli`).
- **Purity & zero-float check:** `TestStaticCorePurity` — **PASS**; zero occurrences of `float32`/`float64` in all 14 created/modified non-test Go files. (Pre-existing `// ... without float64` comments remain untouched in `pkg/core/score/rehearsal_link.go` lines 38 and 56.)
- **File-size craft ceiling (`<= 500` LOC):** `span.go` (487), `command_v2.go` (478), `command.go` (455), `delta.go` (380), `validate.go` (378), `dsl.go` (348), `score.go` (323), `apply_helpers.go` (294), `apply_structure.go` (290), `direction.go` (198), `apply_direction.go` (187), `director_note.go` (142), `command_direction.go` (113), `id.go` (102).
- **Ontology check:** `bizwf ontology check --json` — `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":219,"diagnostics":null}`.
- **Protected paths:** Clean (`git diff --name-only` across all frozen/forbidden paths is empty).
- **Frozen goal oracle:** `./scripts/goal-expressive-directions-oracle.sh` — `BIZWF_ORACLE_METRIC=27.27`, `EXPRESSIVE_DIRECTIONS_SUMMARY: checks=3/11 threshold_ok=False` (passes all 3 Epic 1 checks: `check:ast-expanded-dynamics-and-replace`, `check:ast-directions-and-director-notes`, `check:corpus-and-ontology-zero-regression`).

## Non-Blocking Craft Bubble-Up

- `pkg/core/score/rehearsal_link.go` lines 38 and 56 mention `float64` inside `//` comments (out of scope for this epic; ignored by the oracle's comment-stripping check, noted so a strict raw `grep` knows they are pre-existing comments).
