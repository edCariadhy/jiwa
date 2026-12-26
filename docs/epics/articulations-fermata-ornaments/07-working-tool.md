# 07. Working Tool Certification — `articulations-fermata-ornaments`

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Owner:** SEiT Agent (Stage 6 — Black-Box Verification & Certification)  
> **Status:** `CERTIFIED`  
> **Upstream Gate:** `bizwf check --epic articulations-fermata-ornaments` (`OK`, `column=7_SEiT_Verify`, `domains=4`, `1 ok, 0 errors`; all 4 domains `status=approved`, `review_status=approved_by_tech_lead`, `approved_by=human`)  
> **Immutable Oracle:** [`03c-test-fixtures.md`](./03c-test-fixtures.md) (unmodified)  
> **Black-Box Discipline:** Zero reads/writes to `internal/adapters/*`, `src/*`, or `03c-test-fixtures.md`.

---

## 1. Verification Summary

All black-box verification gates passed with zero errors and zero regressions across Go Core, MusicXML/Playback, Verovio/MEI Engraving, WASM parity/budget, Web Editor, Playwright E2E, and the corpus oracle metrics for Slice 3.

| Gate / Oracle Command | Result | Key Metrics |
| :--- | :--- | :--- |
| `bizwf check --epic articulations-fermata-ornaments` | **PASS** | `column=7_SEiT_Verify`, `domains=4`, `1 ok, 0 errors` |
| `bizwf ontology check` | **PASS** | `144 files checked`, 0 violations |
| Protected-path `git diff --name-only main` | **PASS** | `0` modified files under `docs/ontology.cue`, `testdata/corpus/`, `scripts/goal-*`, `.bizwf/goals/`, `.github/workflows/`, `Makefile`, `go.mod`, `go.sum` |
| `go test -race -count=1 ./...` | **PASS** | `11/11` Go packages green (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`) |
| `bizwf mutate --repo . --json` | **PASS** | `exit 0` (`total_mutants: 0`, no repo-level mutants registered) |
| `cd web && npm run typecheck` | **PASS** | `tsc --noEmit` — `0` errors |
| `cd web && npm test -- --run` | **PASS** | `32/32` test files, `169/169` tests green (note: `gate2Parity.test.ts` initially reported `p95=5.558ms` under CPU contention with `go test -race`; uncontended rerun passed `6/6` at `p95=1.997ms`) |
| `cd web && npm run build` | **PASS** | `vite build` succeeded in `519ms`; cache-bust verified `jiwa-core.wasm?v=77fa185933cd` |
| WASM Payload & Latency (`gate2Parity.test.ts`) | **PASS** | `raw=7,231,438 B`, `gzip-9=1,918,604 B` CLI / `1,929,293 B` node zlib (`< 2,621,440 B` budget), cold boot `23.75ms`, `p95=1.997ms` (`< 5ms`), `heapDelta=5.02 MB` (`< 15 MB`) |
| CLI ↔ WASM Byte Parity | **PASS** | Byte-identical across `bach`, `mozart`, `joplin`, and `weber` `.mxl` corpus scores |
| LOC Ratchets | **PASS** | `web/src/editor/domain/editorSession.ts=499` (`<= 500`), `web/src/engraver/core/validate.ts=374` (`< 420`), `web/src/engraver/core/meiSerializer.ts=399` (`<= 500`) |
| `cd web && npx playwright test e2e/ac23-articulations-fermata-ornaments.spec.ts` | **PASS** | `4/4` E2E specs green (`10.6s`): keyboard expressions + Undo (`906ms`), rest fermata (`471ms`), `Cmd+K` Turn/Mordent (`618ms`), `bach-bwv10.7` & `weber-concertino-clarinet` `.mxl` upload (`7.7s`) |
| `./scripts/goal-corpus-oracle.sh` (Slice 3 scope) | **PASS** | `BIZWF_ORACLE_METRIC=37.5` (`>= 37.5`), `scores=7/16` (`>= 7/16`), `pillar:articulations-fermata-ornaments` green, `pillar:mxl-web` green, `pillar:editor-commands` `3/5` (`chord,artic-ferm-orn,ensemble-inst-transp`). Whole-goal `threshold_ok=False` (`2/8` pillars) solely due to deferred Slice 4–7 tags (`grace`, `repeat`, `tuplet`). |

---

## 2. Acceptance Criteria Coverage (`AC-1` – `AC-14`)

- **Score Core (`AC-1`–`AC-4`):** Canonical `Articulations`, `Fermata` (note/chord/rest), and `Ornaments` AST with `omitempty` JSON/`jw1` backward compatibility, rest-fermata pinning across normalization/edits, typed `ToggleArticulationCommand` / `SetFermataCommand` / `ToggleOrnamentCommand` with atomic undo/redo, core purity, protected-path guardrails, and ontology check all **PASS**.
- **MusicXML & Playback (`AC-5`–`AC-8`):** Zero `articulations`/`fermata`/`ornaments` `WarnUnsupportedElement` warnings across all 16 corpus scores, 3 newly unblocked scores (`bach-bwv10.7`, `bach-bwv101.7`, `mozart-k545-mvt1-expo`) bringing corpus passes to `7/16`, duplicate `<staccato/>` deduplication, rest-fermata export round-trip, exact `big.Rat` globally synchronized fermata holds, tied-chain articulation shaping, and key-aware diatonic ornament subdivision all **PASS**.
- **Engraver MEI (`AC-9`–`AC-10`):** MEI 5.0 child `<artic>` and measure-level `<fermata>` (including `<mRest>`), `<trill>`, `<turn>`, `<mordent>` control events after `</staff>`, Verovio 4.5.1 rendering with zero warnings, and 100% 1:1 `EventHitBox` bijection all **PASS**.
- **WASM, Web Editor & E2E (`AC-11`–`AC-14`):** WASM payload `< 2.5 MB` gzip-9 with `?v=77fa185933cd` cache-busting, CLI↔WASM byte parity, collision-free expression shortcuts (`Shift+S`, `U`, `Shift+U`, `Shift+T`, `H`, `Shift+R`, `O`, `Shift+O`), `Cmd+K` Command Palette actions, Micro-HUD badges, LOC ratchets, Playwright E2E (`ac23-articulations-fermata-ornaments.spec.ts`), and Slice 3 corpus oracle thresholds all **PASS**.

---

## 3. Closed-Loop Feedback for Next `idea-intake` Cycle

1. **Remaining Corpus Blockers (9/16 scores):** All remaining corpus fidelity failures in `./scripts/goal-corpus-oracle.sh` are strictly deferred Slice 4–7 features: `grace` (5 scores: `mozart-k155-mvt1`, `mozart-k458-mvt2`, `haydn-op74no1-mvt3`, `weber-concertino-clarinet`, `verdi-la-donna-e-mobile`), `repeat` (2 scores: `schumann-op41no1-mvt2`, `joplin-maple-leaf-rag`), and `tuplet` (2 scores: `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`).
2. **Next Vertical Slice Priority:** Tackling **grace notes** (Slice 4) immediately unblocks 5 more corpus scores and advances `pillar:grace-notes` toward the full 16/16 goal threshold.
3. **Mutation Testing Coverage:** `bizwf mutate --repo . --json` continues to report `total_mutants: 0`. Registering declarative mutants for expression validation (`KindRest` rejection, canonical ordering), `measureEqual`, and fermata `max` scaling will strengthen automated mutant-kill gating in future epics.
4. **Post-Deploy Live Verification:** After merge and GitHub Pages deployment, run `./scripts/goal-verify.sh` against live `https://edcariadhy.github.io/jiwa/` to complete the post-deploy check in `AC-14`.
