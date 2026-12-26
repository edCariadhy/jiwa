# 07. Working Tool Certification — `grace-notes-and-tuplets`

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Owner:** SEiT Agent (Stage 6 — Black-Box Verification & Certification)  
> **Status:** `certified`  
> **Date:** 2026-12-26  
> **Information Asymmetry:** Certified strictly via black-box oracles against immutable `03c-test-fixtures.md`. Zero edits to `03c-test-fixtures.md`; zero reads of `internal/adapters/*` or `(^|/)src/*`.

---

## 1. Pre-Flight & Governance Gate Results

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **Tech Lead Review Gate** | `bizwf check --epic grace-notes-and-tuplets` | **PASS** (`column=7_SEiT_Verify, domains=4`, 1 ok, 0 errors) |
| **Ontology Conformance** | `bizwf ontology check` | **PASS** (152 files checked, 0 drift) |
| **Protected Paths (`F-04N1`)** | `git diff --name-only main...HEAD \| grep ...` | **PASS** (0 protected paths touched) |
| **Mutation Testing** | `bizwf mutate --repo . --json` | **PASS** (0 survived mutants; `total_mutants: 0` configured in repo) |

---

## 2. Black-Box Verification Summary

| Suite / Oracle | Result | Key Metrics |
| :--- | :--- | :--- |
| **Go Core & CLI (`go test -race -count=1 ./...`)** | **PASS** | 11/11 packages green, 0 races |
| **Web Typecheck (`cd web && npm run typecheck`)** | **PASS** | `tsc --noEmit` exit 0 |
| **Web Unit & Gate #2 Parity (`cd web && npm test -- --run`)** | **PASS** | 33/33 test files, 190/190 tests passed |
| **WASM Payload Budget (`F-11A`)** | **PASS** | `1,968,717` bytes gzipped (budget `< 2,621,440` B) |
| **WASM Cold Boot & Latency (Gate #2)** | **PASS** | cold boot `34.33ms`; 100x 8-bar SATB+Piano p95 `3.280ms` (`< 5ms`); 1,000x undo heapDelta `-1.20 MB` |
| **Playwright E2E (`ac24-grace-notes-and-tuplets.spec.ts`)** | **PASS** | 4/4 tests passed in `14.2s` (grace shortcuts, triplet shortcuts, `Cmd+K` palette, real `.mxl` upload for Weber & Mozart) |
| **Corpus Oracle (`./scripts/goal-corpus-oracle.sh`)** | **TARGET MET** | `BIZWF_ORACLE_METRIC=58.33`, `scores=11/16`, `pillars=3/8` (meets Slice 4 targets) |

---

## 3. Corpus Oracle Progress & Deferred Items

- **Epic Target Achieved:** `scores=11/16`, `pillars=3/8`, `BIZWF_ORACLE_METRIC=58.33`.
- **Remaining Goal Gaps (Out of Scope for Slice 4):**
  - `pillar:repeats-voltas`: 5 scores (`mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`) emit `WarnUnsupportedElement:repeat` and require unrolled repeat playback + MEI `rptstart`/`rptend`/`<ending>`.
  - `pillar:ensemble-instruments-transposition`: `PartRole` count is `6` (`< 9`) and `InstrumentKind` count is `2` (`< 4`).
  - `pillar:chords`, `pillar:multi-voice`, `pillar:grace-notes`: all remaining unpassed scores are blocked solely by repeats/voltas (`schumann-op41no1-mvt2`, `verdi-la-donna-e-mobile`, `joplin-maple-leaf-rag`).

---

## 4. Closed-Loop Feedback for Next `idea-intake` Cycle

1. **Prioritize `repeats-voltas` next:** Resolving `WarnUnsupportedElement:repeat`, repeat unrolling in playback, and MEI repeat barlines/endings will simultaneously unblock the remaining 5/16 corpus scores and clear `pillar:chords`, `pillar:multi-voice`, `pillar:grace-notes`, and `pillar:repeats-voltas`.
2. **Follow with `ensemble-instruments-transposition`:** Expand `PartRole` (`6 -> >= 9`) and `InstrumentKind` (`2 -> >= 4`) to reach full ensemble pillar coverage.
3. **Mutation test coverage note:** `bizwf mutate` currently reports `total_mutants: 0` in this workspace; consider registering explicit Go/TS mutation targets in future slices if automated mutant injection is desired beyond the 24 behavioral fixtures in `03c-test-fixtures.md`.
