# 07. Working Tool Certification — `chords-and-multi-voice`

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Owner:** SEiT Agent (Stage 6 — Black-Box Verification & Certification)  
> **Status:** `CERTIFIED`  
> **Upstream Gate:** `bizwf check --epic chords-and-multi-voice` (`OK`, `column=7_SEiT_Verify`, `domains=4`, `1 ok, 0 errors`)  
> **Immutable Oracle:** [`03c-test-fixtures.md`](./03c-test-fixtures.md) (unmodified)  
> **Black-Box Discipline:** Zero reads/writes to `internal/adapters/*`, `src/*`, or `03c-test-fixtures.md`.

---

## 1. Verification Summary

All black-box verification gates passed with zero errors and zero regressions across Go Core, MusicXML/Playback, Verovio/MEI Engraving, WASM parity/budget, Web Editor, and Playwright E2E.

| Gate / Oracle Command | Result | Key Metrics |
| :--- | :--- | :--- |
| `bizwf check --epic chords-and-multi-voice` | **PASS** | `column=7_SEiT_Verify`, `domains=4`, `1 ok, 0 errors` |
| `bizwf ontology check` | **PASS** | `135 files checked`, 0 violations |
| Protected-path `git diff --name-only` | **PASS** | `0` modified files under `docs/ontology.cue`, `testdata/corpus`, `scripts/`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum` |
| `go test -race -count=1 ./...` | **PASS** | `11/11` Go packages green (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`) |
| `bizwf mutate --repo . --json` | **PASS** | `exit 0` (`total_mutants: 0`, no repo-level mutants registered) |
| `cd web && npm run typecheck` | **PASS** | `tsc --noEmit` — `0` errors |
| `cd web && npm test -- --run` | **PASS** | `31/31` test files, `153/153` tests green |
| WASM Payload & Latency (`gate2Parity.test.ts`) | **PASS** | `raw=7,087,638 B`, `gzip-9=1,895,204 B` (`< 2,621,440 B` budget), cold boot `46.66ms`, `p95=3.216ms` (`< 5ms`), `heapDelta=-1.28 MB` |
| CLI ↔ WASM Byte Parity | **PASS** | Byte-identical across `bach`, `mozart`, `joplin`, and `weber` `.mxl` corpus scores |
| `cd web && npx playwright test e2e/ac22-chords-and-multivoice.spec.ts` | **PASS** | `3/3` E2E specs green (`9.5s`): `F-13A` (`788ms`), `F-13B` (`649ms`), `F-13C` Joplin & Weber `.mxl` upload (`7.3s`) |

---

## 2. Acceptance Criteria Coverage (`AC-1` – `AC-14`)

- **Score Core (`AC-1`–`AC-5`):** Canonical `KindChord` AST, backward-compatible JSON/`jw1` serialization, typed `*Chord*Command` family with atomic undo/redo, 4-voice cap lift & `RemoveVoiceCommand` slot remapping, partial chord ties and partially-tied lyrics rules, core purity, and ontology check all **PASS**.
- **MusicXML & Playback (`AC-6`–`AC-8`):** 16/16 corpus round-trip tests, sparse-voice/partial-tie synthetic MusicXML fixtures, polyphonic playback per-pitch tie coalescing, and deterministic sorting/humanization all **PASS**.
- **Engraver MEI (`AC-9`–`AC-10`):** MEI `<chord>`, child-note partial `<tie>`, per-tone accidentals, 4-layer stems, 1:1 `EventHitBox` bijection, and Verovio rendering tests all **PASS**.
- **Web Editor & E2E (`AC-11`–`AC-14`):** 4-voice playback plan validation, WASM size/latency budget, CLI↔WASM parity, collision-free chord/4-voice keymap & `Cmd+K` actions, and Playwright E2E (`ac22-chords-and-multivoice.spec.ts`) all **PASS**.

---

## 3. Closed-Loop Feedback for Next `idea-intake` Cycle

1. **Register Repo-Level Mutation Targets:** `bizwf mutate --repo . --json` currently reports `total_mutants: 0`. Adding declarative mutant definitions for `KindChord.Validate()`, `RemoveVoiceCommand` slot remapping, and `MaxVoicesPerStaff` will enable automated mutant-kill gating in future epics.
2. **Corpus Post-Deploy Verification:** After merge and GitHub Pages deployment, run `./scripts/goal-verify.sh` and `./scripts/goal-corpus-oracle.sh` against the live site to confirm `pillar:mxl-web` remains green.
3. **Next Vertical Slice Opportunities:** With chords, partial chord ties, and 4 voices per staff certified across the full stack, the next `corpus-mxl-ensemble-support` slice can target remaining ensemble notation features (e.g., tuplets, grace notes, or advanced articulations/ornaments) without altering the canonical chord/voice AST contract.
