# 07. Working Tool Certification — `satb-choir`

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Stage:** `7_SEiT_Verify` (`working-tool`)  
> **Certified By:** SEiT Agent  
> **Upstream Gate:** All 4 domain `06-software.md` artifacts (`editor-ui`, `engraver`, `playback`, `score-core`) verified `status: approved` with `review_status: approved_by_tech_lead` (`hitl_required: false`).  
> **Black-Box Ground Truth:** [03c-test-fixtures.md](./03c-test-fixtures.md) (unmodified).

---

## 1. Verification Summary & Release Gate Results

| Verification Oracle | Command | Result | Observed Metrics |
| :--- | :--- | :--- | :--- |
| **Epic & Domain Gates** | `bizwf check --epic satb-choir --json` | **PASS** | `ok: true`, `domains: 4`, `failures: 0` |
| **Ontology Purity** | `bizwf ontology check` | **PASS** | `OK ontology check passed (124 files checked)` |
| **Mutation Testing** | `bizwf mutate --repo . --json` | **PASS** | Exited `0` (`total_mutants: 0`, `survived_mutants: 0`) |
| **Go Core & CLI (`-race`)** | `go test -race -count=1 ./...` | **PASS** | All `11` Go packages passed (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`) |
| **Choral Linter Benchmark** | `go test -race -count=1 -bench=BenchmarkLint ./pkg/core/lint/...` | **PASS** | `BenchmarkLint-12`: `785,538 ns/op` (`~0.79 ms/op` `< 1ms` budget) |
| **TypeScript Typecheck** | `cd web && npx tsc --noEmit` | **PASS** | `0` type errors |
| **Web Unit & Gate #2 Contracts** | `cd web && npx vitest run` | **PASS** | `29` test files, `117` tests passed (`jiwa-core.wasm` `6,576,653 B` raw / `1,767,581 B` gzip-9 `< 2.5 MB`; cold boot `26.98ms`; 100x 8-bar SATB+Piano `dispatch+compilePlayback+lint` `p95 = 3.148ms` `< 5ms`; 1,000x dispatch+undo `heapDelta = 0.96 MB`) |
| **Audio Pack Budget** | `du -sb web/public/audio/` | **PASS** | `417,894 B` (`<= 460,800 B` / `450 KB`); each vocal WAV `26,504 B` (`<= 131,072 B`) |
| **Playwright Offline E2E** | `cd web && npx playwright test` | **PASS** | `22` / `22` tests passed in `15.6s` (offline guard active, `0` console/network errors) |

---

## 2. Acceptance Criteria Coverage (`AC-1` – `AC-20`)

All 20 Acceptance Criteria and 3 Pre-Implementation Falsification Gates (`Gate #1` Verovio multistaff continuous-flow & hit-map, `Gate #2` 8-domain pure-Go ontology & WASM budget, `Gate #3` `< 450 KB` vocal formant pad & hot-swap determinism) defined in [03c-test-fixtures.md](./03c-test-fixtures.md) are verified green across:
- **Go Core & Golden Fixtures:** `TestGoldenAbideWithMeSATB`, `TestV1LegacyCompat`, `TestEnsemblePresets`, `TestFlowAutoTie`, `TestPropertyReconcileSpans`, `TestV2JsonExpressionRoundTrip`, `TestBatchCommandAtomicity`, `TestGoldenVoicingTransforms`, `pkg/core/dsl`, `pkg/core/lint`, `pkg/core/playback`, `pkg/core/musicxml`, `TestRehearsalHashJW1`, and `TestStaticCorePurity`.
- **Web Unit & Browser E2E (`22/22`):** `ac01`–`ac17` covering *Abide With Me* offline render, *Happy Birthday* pickup entry, empty preset picker, Flow Auto-Tie + Undo, `ErrBarOverflow`, Verovio unified-viewBox overlay (`pointer-events: none`), `36px` Chrome Detox header & 4-scope focus isolation, 2D selection algebra, Homophonic Shadow Rhythm, mixed undo/redo, hit-map & warm render latency, Voicing Transforms, Mini-DSL & Lyric Strip, playback sync & hot edit-while-playing, Rehearse linter hiding, `.jiwa.json` save/load + 11 invalid vectors, CLI↔WASM byte parity, Rehearse Spotlight/Hard Solo/Missing-One/2D Stage, flexible meter (`5/10`, `8/10`) & 300-bar editing, Loop & Tempo Trainer, and mobile `390×844` `#s=` rehearsal link hydration & Fork to Arrange.

---

## 3. Closed-Loop Feedback for Next `idea-intake` Cycle

1. **SEiT Rejection & Learning Loop (`editor-ui`):** Initial `7_SEiT_Verify` caught 14 Playwright E2E failures in `editor-ui` (missing `data-testid="mode-badge"` for legacy `bootEditorOffline`, `.jiwa-shadow-stem` visibility, `.jiwa-dsl-input` selector collisions, Spotlight dimmed opacity `0.88251` vs `0.28`, hidden `.jiwa-modal-backdrop` intercepting pointer events, and preset/tempo-trainer timeouts). `bizwf revise` + `bizwf learn` (`fail-1798068821`) routed the fixes back through `swe-agent` and `tech-lead`, resulting in `22/22` Playwright passes on re-verification.
2. **Mutation Testing Coverage (`bizwf mutate`):** `bizwf mutate --repo . --json` currently reports `0` mutants on this repository layout; future epics should configure/register targeted Go & TypeScript mutation targets if automated mutant generation is desired beyond the explicit mutant-killing boundary tests in `03c-test-fixtures.md`.
3. **Readiness for Epic 3 / Epic 4:** The semantic AST (`pkg/core`), `Engraver` port, and `RehearsalLinkCodec` (`JW1`) remain notation-agnostic and clean of deferred Epic 3 (AI/MCP/`TakeGroup`) or Epic 4 (*notasi angka*) stubs.
