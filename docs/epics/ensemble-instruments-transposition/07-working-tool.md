# working-tool

## Overview

`ensemble-instruments-transposition` has passed SEiT black-box verification across all 4 domains (`score-core`, `musicxml-playback`, `engraver-mei-playback`, `web-editor-ensemble`). `03c-test-fixtures.md` was treated as immutable QA ground truth and was never modified.

## Verification Metrics

- **Workflow Gate (`bizwf check --epic ensemble-instruments-transposition`):** `OK` (`column=7_SEiT_Verify`, `domains=4`, `0 errors`).
- **Go Core (`go test -race -count=1 ./...`):** `11/11` packages passed (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `pkg/core/dsl`, `pkg/core/lint`, `pkg/core/measure`, `pkg/core/musicxml`, `pkg/core/note`, `pkg/core/playback`, `pkg/core/score`, `pkg/core/session`).
- **Web Typecheck (`npm --prefix web run typecheck`):** Passed with `0` TypeScript errors.
- **Web Unit & Contract Suite (`npm --prefix web test`):** `35/35` test files passed, `229/229` tests passed (`7.53s`).
- **WASM Payload & Performance (Gate #2):**
  - `jiwa-core.wasm` raw: `7,654,174` bytes; `gzip -9`: `2,037,188` bytes (`< 2,621,440` B budget).
  - Cold boot: `28.58ms` (`< 300ms` budget).
  - `100x` 8-bar SATB+Piano dispatch+compilePlayback+lint p95: `2.822ms` (`< 5ms` budget).
  - `1,000x` dispatch+undo heap delta: `5.23 MB` (`< 15 MB` budget).
- **Mutation Testing (`bizwf mutate --repo . --json`):** `total_mutants=0`, `killed_mutants=0`, `survived_mutants=0`, `mutation_score=0` (no repo-level mutation specs configured).

## Closed-Loop Feedback

- Go core, WASM parity, Web typecheck, and Web unit/contract suites all passed cleanly on the first black-box run.
- Consider adding explicit mutation specs for `bizwf mutate` in future epics so mutation kill rate is measured alongside unit/contract/parity suites.
