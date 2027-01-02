# 06. Software Implementation — `musicxml-core` (`playback-and-musicxml-expressive-directions`)

> **Epic:** `playback-and-musicxml-expressive-directions` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 2)  
> **Bounded Domain:** `musicxml-core` (Wave 1B — parallel with `playback-core`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete — ready for Tier 2 Tech Lead review (`bizwf handoff`)

---

## Summary

Implemented lossless MusicXML 4.0 round-tripping for all 13 canonical dynamics and all 4 `SpanDirection` categories (`technique`, `expression`, `tempo`, `rehearsal`) strictly within `pkg/core/musicxml/`. Pure direction classification, text sanitization, placement parsing, per-staff multi-direction buffering, and XML-escaped emission are isolated in the new `directions.go` file (`202` LOC), keeping every non-test Go file well below the `500`-LOC ceiling with zero floating-point tokens and zero external dependencies.

---

## Files Changed (Exclusive Write Scope)

| File | Action | LOC | Purpose |
| :--- | :--- | :---: | :--- |
| `pkg/core/musicxml/directions.go` | Created | `202` | `pendingDirection` value object (`ToSpan`), stateless `directionClassifier` (`Sanitize`, `ParsePlacement`, `ClassifyWords`, `DecodeDirection`), `*staffPendingSpans` helpers (`addDirection`, `attachDirections`, `flushMeasureDirections`), and `writeTextDirectionXML` with `xml.EscapeText` |
| `pkg/core/musicxml/import_types.go` | Modified (`+13/-7`) | `352` | Added `Rehearsals []string` and `Words []string` to `xmlDirectionType`; pruned dead dynamic coercion branches and updated `mapXMLDynamic` for `pppp+` -> `ppp`, `ffff+` -> `fff`, `sffz`/`sff` -> `sfz`, `sfpp` -> `sfp`, `rf`/`rfz` -> `f`, unknown -> `mf` |
| `pkg/core/musicxml/import.go` | Modified (`+3`) | `297` | Read `placement` from `item.Attrs` before `wrapXML` strips outer attributes; decoded `<rehearsal>` and `<words>` via `directionClassifier.DecodeDirection` into `partSpans.addDirection` |
| `pkg/core/musicxml/import_measure.go` | Modified (`+4`) | `477` | Added `pendingDirs [][]pendingDirection` on `staffPendingSpans` and initialized in `newStaffPendingSpans`; attached buffered directions in `attachToPitchedNote` and flushed unanchored ones in `flushMeasure` |
| `pkg/core/musicxml/reconcile.go` | Modified (`+2`) | `348` | Added `case score.SpanDirection: ok = true` in `spanReconciler.acceptSpan` while keeping all existing `SpanID`, `Validate()`, and `StartEventID`/`StaffID` guards |
| `pkg/core/musicxml/export.go` | Modified (`+6`) | `422` | Indexed `dirsAtEvent` in `s.Spans` order and emitted `writeTextDirectionXML` per anchored event; left `writeDirectionXML` unchanged for `<dynamics>`/`<wedge>` |
| `pkg/core/musicxml/expression_test.go` | Modified (`+633`) | `1048` | Added TDD tests covering `AC-7`, `AC-8`, `AC-9`, `AC-10`, and `AC-12` |

Protected paths (`pkg/core/score`, `pkg/core/dsl`, `pkg/core/purity_test.go`, `cmd`, `web`, `docs/ontology.cue`, `testdata/corpus`, `scripts/*`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`) and peer domain `pkg/core/playback` were **not modified** by `musicxml-core`.

---

## Task Checklist (`05b-tasks.md`)

- [x] **`MX-01`** — Created `pkg/core/musicxml/directions.go` (`202` LOC <= `250` target, zero floats, stdlib + `score` only).
- [x] **`MX-02`** — Updated `xmlDirectionType` and cleaned up `mapXMLDynamic` in `import_types.go`.
- [x] **`MX-03`** — Preserved `placement` attr before `wrapXML`, buffered per-staff `pendingDirs`, flushed unanchored directions with `WarnUnclosedSpan(Element: "direction")`, and enabled `SpanDirection` in `spanReconciler`.
- [x] **`MX-04`** — Indexed `dirsAtEvent` in deterministic `s.Spans` order and emitted escaped `<direction placement="above|below">` via `writeTextDirectionXML`.
- [x] **`MX-05`** — Wrote failing tests first (TDD Red: 5 top-level test functions failed on coercion matrix, missing XML direction export, dropped imports, missing flush/reconcile, and corpus directions), then implemented minimal code to turn all green.
- [x] **`MX-06`** — Verified race tests, `TestStaticCorePurity`, zero-float scan, `<= 500` LOC ceiling, `bizwf ontology check`, protected-path diff, and frozen goal oracle.

---

## Verification Evidence

### TDD Red -> Green

- **Red:** `go test -count=1 ./pkg/core/musicxml -run 'TestDynamicThirteenTokenRoundTripAndCoercions|TestSpanDirectionExportEscapingAndPlacement|TestCoLocatedMultiDirectionAndClassifier|TestDirectionSanitizationFlushAndReconciler|TestCorpusDirectionsCompatibility'` failed as expected across all 5 suites before production edits (`coerce_pppp..coerce_sfpp`, missing `<rehearsal>`/`<words>` export, empty direction imports, `got 0 direction spans, want 64`, missing flush warning, reconciler drop, and `weber`/`schumann` corpus).
- **Green:** `go test -race -count=1 ./pkg/core/musicxml/...` — **PASS** (`19.411s`, after final `gofmt` and `directions.go` compaction).

### Purity, Ceiling & Ontology Gates (Clean Isolated Worktree rebased onto `origin/main` `cfa2496`)

- **Scope isolation (`git diff --name-only origin/main...HEAD -- pkg/core/playback docs/epics/playback-and-musicxml-expressive-directions/domains/playback-core`):** **EMPTY** (strictly the 7 `pkg/core/musicxml/*` files plus `domains/musicxml-core/{05b-tasks.md,06-software.md}`; `05a-trd-ii.md` is already identical on `origin/main` `cfa2496`).
- **`go test -race -count=1 ./pkg/core/...`:** **PASS** (all 9 packages passed: `core` `1.189s`, `dsl` `1.017s`, `lint` `1.024s`, `measure` `1.010s`, `musicxml` `19.222s`, `note` `1.015s`, `playback` `1.184s`, `score` `1.337s`, `session` `1.261s`).
- **Zero-float scan (`! grep -rnE '\bfloat(32|64)\b' pkg/core/musicxml --include='*.go' --exclude='*_test.go'`):** **PASS** (`ZERO FLOAT OK`).
- **LOC ceiling (`<= 500` per non-test file in `pkg/core/musicxml/*.go`):** **PASS** (max `483` in untouched `ensemble.go`; max edited `477` in `import_measure.go`; new `directions.go` = `202`).
- **`bizwf ontology check --repo . --json`:** **PASS** (`{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":220,"diagnostics":null}`).

### Frozen Goal Oracle (`./scripts/goal-expressive-directions-oracle.sh`)

- **Score:** `5/11` (`BIZWF_ORACLE_METRIC=45.45`) — **all 5 Epic 1 + Epic 2 core checks PASS** (zero `FAIL check:(ast-|musicxml-|corpus-|playback-)`).
- **`check:ast-expanded-dynamics-and-replace`:** **PASS**
- **`check:ast-directions-and-director-notes`:** **PASS**
- **`check:playback-sfz-fp-and-pizz-arco`:** **PASS** (PR #129 merged onto `main` at `cfa2496`)
- **`check:musicxml-and-dsl-roundtrip`:** **PASS**
- **`check:corpus-and-ontology-zero-regression`:** **PASS**

### Review Revision Log

- **PR #128 (`ceb05bd` -> `4024d25` -> rebased onto `origin/main` `cfa2496`):** Addressed `@bizwf-tl-ed[bot]` `CHANGES_REQUESTED` (#6587208400) by removing all 6 out-of-scope `playback-core` files in an isolated worktree, rebasing cleanly onto `cfa2496` (after PR #129 merged), and re-certifying all 9 `pkg/core/...` race suites, ontology checks, and `5/11` (`45.45%`) goal oracle checks.

---

## Non-Blocking Notes for Review

- `xmlDirectionType` uses `Rehearsals []string` and `Words []string` exactly as specified in `05a-trd-ii.md` §4.2, so within a single `<direction-type>` element all `<rehearsal>` children decode before `<words>` children. (Separate `<direction>` or `<direction-type>` siblings preserve full document order.)
