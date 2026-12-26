# 07. Working Tool Certification — `repeats-and-voltas`

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Owner:** SEiT Agent (Stage 6 — Black-Box Verification & Certification)  
> **Status:** `certified`  
> **Date:** 2026-12-26  
> **Information Asymmetry:** Certified strictly via black-box oracles against immutable `03c-test-fixtures.md`. Zero edits to `03c-test-fixtures.md`; zero reads of `internal/adapters/*` or `(^|/)src/*`.

---

## 1. Pre-Flight & Governance Gate Results

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **Tech Lead Review Gate** | `bizwf check --epic repeats-and-voltas` + `bizwf board --json` | **PASS** (`column=7_SEiT_Verify, domains=4`, 1 ok, 0 errors; all 4 domains `approved` / `approved_by_tech_lead`: `engraver-mei`, `musicxml-playback`, `score-core`, `web-editor-repeats`) |
| **Ontology Conformance** | `bizwf ontology check` | **PASS** (160 files checked, 0 drift) |
| **Protected Paths (`F-04N1`)** | `git diff --name-only` | **PASS** (clean working tree, 0 protected paths touched) |
| **Mutation Testing** | `bizwf mutate --repo . --json` | **PASS** (0 survived mutants; `total_mutants: 0` configured in repo) |

---

## 2. Black-Box Verification Summary

| Suite / Oracle | Result | Key Metrics |
| :--- | :--- | :--- |
| **Go Core & CLI (`go test -race -count=1 ./...`)** | **PASS** | 11/11 packages green, 0 races (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`) |
| **Web Typecheck (`cd web && npm run typecheck`)** | **PASS** | `tsc --noEmit` exit 0 |
| **Web Unit & Gate #2 Parity (`cd web && npm test -- --run`)** | **PASS** | 34/34 test files, 210/210 tests passed |
| **Web Production Build (`cd web && npm run build`)** | **PASS** | `vite build` exit 0 (538ms, 89 modules) |
| **WASM Payload Budget (`F-11A`)** | **PASS** | `1,997,889` bytes gzipped (budget `< 2,621,440` B) |
| **WASM Cold Boot & Latency (Gate #2)** | **PASS** | cold boot `67.04ms` (`< 300ms`); 100x 8-bar SATB+Piano p95 `3.653ms` (`< 5ms`); 1,000x dispatch+undo heapDelta `5.19 MB` (`< 15 MB`) |
| **Playwright E2E (`e2e/ac25-repeats-and-voltas.spec.ts`)** | **PASS** | 3/3 tests passed in `7.8s` (keyboard repeat/volta/barline edits + Micro-HUD + undo/redo, `Cmd+K` Command Palette actions, real `.mxl` upload for Joplin & Schumann with zero repeat/ending warnings) |
| **Corpus Oracle (`./scripts/goal-corpus-oracle.sh`)** | **TARGET MET** | `BIZWF_ORACLE_METRIC=95.83`, `scores=16/16`, `pillars=7/8` (meets Slice 5 `AC-14` targets: `scores=16/16`, `pillars >= 7/8`, `>= 95.83`) |

---

## 3. Corpus Oracle Progress & Deferred Items

- **Epic Target Achieved:** `scores=16/16` (up from `11/16`), `pillars=7/8` (up from `3/8`), `BIZWF_ORACLE_METRIC=95.83` (up from `58.33`).
- **Remaining Goal Gap (Out of Scope for Slice 5):**
  - `pillar:ensemble-instruments-transposition`: `PartRole` count is `6` (`< 9`) and `InstrumentKind` count is `2` (`< 4`).
- **Post-Deploy Check:** `./scripts/goal-verify.sh` applies post-deploy against live `https://edcariadhy.github.io/jiwa/` once Pages updates from `main`.

---

## 4. Closed-Loop Feedback for Next `idea-intake` Cycle

1. **Prioritize `ensemble-instruments-transposition` next:** Expand `PartRole` (`6 -> >= 9`) and `InstrumentKind` (`2 -> >= 4`) to clear the final remaining pillar (`8/8`) and reach `BIZWF_ORACLE_METRIC=100.00`.
2. **Mutation test coverage note:** `bizwf mutate --repo . --json` reports `total_mutants: 0` in this workspace; consider registering explicit Go/TS mutation targets if automated mutant injection is desired beyond the 24 behavioral fixtures in `03c-test-fixtures.md`.
3. **Preserve upstream geometry invariants:** During Slice 5, `web-editor-repeats` E2E uncovered a `MeasureHitBox` edge case when a following measure has `left="rptstart"`; keep Corpus `.mxl` upload E2E checks (like `joplin-maple-leaf-rag.mxl` and `schumann-op41no1-mvt2.mxl`) in the regression suite for future slices.
