# 07. Working Tool Certification — `mxl-container-web-import`

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)
> **Stage:** 6 — SEiT Agent (Software Engineer in Test)
> **Status:** `certified`
> **Date:** 2026-12-26
> **QA Fixtures Ground Truth:** `03c-test-fixtures.md` (read-only, untouched)

---

## 1. Pre-Flight Gate Verification

- `bizwf check --epic mxl-container-web-import`: `OK mxl-container-web-import (column=7_SEiT_Verify, domains=3)` — `1 ok, 0 errors`.
- `03c-test-fixtures.md` remained strictly immutable.
- Black-box isolation respected: no files under `internal/adapters/*` or `(^|/)src/*` were read.

---

## 2. Deterministic Verification Matrix

| Gate / Fixture Group | Command | Result | Metrics / Notes |
| :--- | :--- | :--- | :--- |
| **AC-1–AC-3, AC-5 (Go Core & Security)** | `go test -race -count=1 ./...` | **PASS** | All 11 packages green (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core/...`, `pkg/core/musicxml`) |
| **AC-5 (Ontology Invariants)** | `bizwf ontology check` | **PASS** | `129 files checked`, 0 violations |
| **AC-5 (Frozen Files)** | `git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh pkg/core/score/span.go` | **PASS** | Empty diff (all frozen files untouched) |
| **AC-5 (No Floats)** | `grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/` | **PASS** | 0 float tokens in `pkg/core/musicxml/` |
| **AC-4 (Corpus `.mxl` Round-Trip)** | `jiwa-cli import-xml -> validate -> compile-playback -> export-xml -> re-import` on all 8 pinned `.mxl` scores | **PASS** | `bach-bwv1.6` (5p/21b/498t), `chorale-with-parallels` (4p/7b/56t), `monteverdi-madrigal-3-1` (5p/102b/1187t), `mozart-k155-mvt1` (4p/119b/2462t), `mozart-k458-mvt2` (4p/63b/813t), `schumann-op41no1-mvt2` (4p/83b/1547t), `verdi-la-donna-e-mobile` (1p/35b/160t), `joplin-maple-leaf-rag` (1p/85b/811t) |
| **AC-6, AC-7, AC-8, AC-9 (Web UI & Parity)** | `npm run typecheck && npm test && npm run build` | **PASS** | `tsc --noEmit` 0 errors; Vitest **30/30 test files, 132/132 tests** passed (incl. `gate2Parity.test.ts` AC-7 CLI↔WASM byte parity); Vite build succeeded (`396ms`) |
| **AC-7 (WASM Gzip Payload Budget)** | `gzip -9 -c web/public/jiwa-core.wasm \| wc -c` | **PASS** | `1,815,264 B` (`< 2,621,440 B` budget) |
| **AC-10 (Playwright E2E)** | `npx playwright test e2e/ac21-mxl-import.spec.ts` | **PASS** | **2/2 passed (12.6s)** covering `FX-10.1`, `FX-10.2`, `FX-10.3`, `FX-10.4`, `FX-10.5` |
| **Mutation Testing** | `bizwf mutate --repo . --json` | **PASS** | Exit `0` (`total_mutants: 0`, `survived_mutants: 0`) |

---

## 3. Closed-Loop Feedback for Next `idea-intake` Cycle

1. **Mutation Harness Gap:** `bizwf mutate --repo . --json` returned `0` registered mutants for `jiwa`. Consider adding targeted boundary mutants (e.g., ZIP entry count ceiling, compression ratio floor, `Uint8Array` pre-alloc check) to the repository mutation suite in a future slice.
2. **Cache-Buster Check:** Verify the `?v=<sha256>` query parameter emission path in `web/dist/` during live GitHub Pages deployment checks (`goal-verify.sh`), as the direct grep on `web/dist/` did not print a matching line.
3. **Slice 2+ Corpus Fidelity:** Deferred scores (`weber-concertino-clarinet.mxl`, `handel-lascia-chio-pianga.mxl`, `schumann-dichterliebe-no2.xml`) remain un-masked and ready for subsequent vertical slices under `corpus-mxl-ensemble-support`.
