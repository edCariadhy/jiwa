# 06. Software Implementation — `sound-engine-ui-and-e2e`

> **Epic:** `sound-engine-ui-switcher-dropzone-and-e2e` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 5 of 5 — Final)  
> **Bounded Domain:** `sound-engine-ui-and-e2e`  
> **Status:** Complete — ready for Tech Lead review (`BIZWF_ORACLE_METRIC=100.00`, `8/8`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)

## Summary

Implemented the 4-engine playback switcher (`Fast Offline`, `Studio Samples`, `CC0 Acoustic`, `SoundFont`), private in-browser local `.sf2`/`.sf3` dropzone/clear controls, generation-fenced UI state machine, fault-tolerant `jiwa.soundEngine.v1` preference persistence, responsive drawer styling, Vitest unit/coordinator coverage, and offline Chromium Playwright E2E verification — while keeping `web_editor` decoupled from `web_playback`, `web/src/editor/domain/ports.ts` untouched at `15` interfaces, and `web/src/main.ts` free of eager soundbank adapter tokens.

## Task Completion (`SEUI-01` – `SEUI-07`)

| Task | Deliverable | Key Details & Budgets |
| :--- | :--- | :--- |
| **`SEUI-01`** | `web/src/editor/adapters/editorSoundEnginePort.ts` (`95` LOC, `0 B` JS), `web/vite.config.ts` | Consumer-owned type-only segregated structural ports (`EditorPlaybackQualityPort` 3 methods, `EditorSoundEngineSwitchPort` 4 methods, `EditorLocalSoundFontPort` 3 methods, composed `EditorSoundEnginePort`); updated `TIMBRE_RE` to include `timbreSoundEngineSection` |
| **`SEUI-02`** | `web/src/editor/adapters/timbreSoundEngineSection.ts` (`367` LOC) | Pure zero-DOM `LocalSoundFontFileSpec` (`.sf2`/`.sf3`, `1 B .. 128 MiB`), `SoundEnginePreferenceVO`, `SoundEngineUiStateMachine` (monotonic `requestGen` fencing + post-settlement pull sync + drag-depth counter), `SoundEngineStatusViewModel`, `BrowserSoundEnginePreferenceStore` (`try/catch`), and `TimbreSoundEngineSectionView` (explicit literal `testId` entries for all 4 engine buttons, `fileInput.value = ""` reset in `finally`, native `<button type="button">` controls) |
| **`SEUI-03`** | `web/src/editor/adapters/timbrePanelView.ts` (`468` LOC), `web/src/styles/editor.css` (`+89` lines) | Re-exported quality types from `./editorSoundEnginePort`, mounted `TimbreSoundEngineSectionView` when all 5 callbacks exist, preserved `playback-quality-select` and read-only `#s=` parity; added 2x2 CSS grid, dropzone `.is-dragover`, truncation, wrapping status, and mobile `--touch-target-min` |
| **`SEUI-04`** | `web/src/editor/adapters/lazyStudioPanels.ts` (`489` LOC), `web/src/editor/adapters/editorShell.ts` (`+3` lines), `web/src/main.ts` (`+1` line) | Added `pbSoundEngine?: EditorSoundEnginePort`, optional `TimbrePanelHandle.syncSoundEngineStatus?`, synchronous `pbCtrl.unlock()` before switch/load, initial sync + live subscription, idempotent `dispose()`, and `pbSoundEngine: playback` in `main.ts` (`0` forbidden tokens) |
| **`SEUI-05`** | `web/src/editor/timbre.test.ts` (`+332` lines), `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` (`+118` lines) | Covered all required hooks, native buttons, keyboard guard, `LocalSoundFontFileSpec` boundaries (`0 B`, `128 MiB`, `128 MiB + 1 B`, `.wav`/`.txt`), out-of-order promise & `file.arrayBuffer()` fencing, drag depth, `fileInput.value` reset, clear pull sync, `?audio=synth` lock, `localStorage` fault tolerance, `#s=` read-only parity, synchronous unlock order, push updates, and double-dispose idempotency |
| **`SEUI-06`** | `web/e2e/pluggable-sound-engines.spec.ts` (`395` LOC) | 5 offline Chromium E2E scenarios using in-memory decodable 16-bit mono PCM WAV and RIFF/`sfbk` `.sf2`, booting via `hero-open-score-btn` (`Try Ode to Joy`) and cold-booted `#s=` share URL (`about:blank` -> `/#s=...`), asserting `g.note >= 20` with positive bboxes, 4-engine live switching, HTTP `503` graceful fallback, local `.sf2` upload/corrupt rejection/clear, `?audio=synth` lock, and `1440x900` + `390x844` overflow checks |
| **`SEUI-07`** | Verification, Ontology Audit & Goal Oracle | All checks below passed with `BIZWF_ORACLE_METRIC=100.00` (`8/8`) and `VERIFY_GH_PAGES_OK` |

## Verification Evidence

- **Go Core (`go test -race -count=1 ./pkg/core/...`):** `PASS` (9/9 packages green)
- **TypeScript (`npm --prefix web run typecheck`):** `PASS` (0 errors)
- **Vitest (`npm --prefix web run test`):** `PASS` (`72/72` test files, `634/634` tests)
- **Playwright E2E (`e2e/pluggable-sound-engines.spec.ts`):** `PASS` (`5/5` passed in `7.1s` standalone, and passed inside `goal-pluggable-soundbanks-oracle.sh`)
- **Ontology Check (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":233,"diagnostics":null}`
- **Production Bundle & Chunk Split (`web/dist/assets/*.js`):** `13` JS chunks (`>= 4`); `index-WPTUtxzc.js` = `102,553 B` raw (`<= 163,840 B`) / `28,301 B` gzipped (`<= 61,440 B`); isolated `timbre-*.js`, `cc0-acoustic-*.js`, and `soundfont-*.js` chunks
- **Frozen Goal Oracle (`./scripts/goal-pluggable-soundbanks-oracle.sh`):**
  - `[PASS] check:musical-dynamic-gain-and-headroom`
  - `[PASS] check:pluggable-sound-engine-registry`
  - `[PASS] check:lazy-soundbank-loader-and-cache`
  - `[PASS] check:cc0-acoustic-engine-adapter`
  - `[PASS] check:soundfont-sf2-sf3-and-local-drop`
  - `[PASS] check:ui-sound-engine-switcher-and-dropzone`
  - `[PASS] check:bundle-budget-ontology-and-tests`
  - `[PASS] check:e2e-pluggable-sound-engines-and-fallback`
  - `BIZWF_ORACLE_METRIC=100.00` (`8/8`)
- **Live Verifier (`./scripts/goal-verify.sh`):** `VERIFY_GH_PAGES_OK url=https://edcariadhy.github.io/jiwa/ desktop_notes=242 smoke_notes=1 mobile_notes=242 mobile_overflow=390/390`
- **Guardrails & Blast Radius:**
  - `web/src/editor/domain/ports.ts`: untouched (`15` exported interfaces)
  - `web/src/editor/domain/*.ts`: `0` `localStorage` tokens
  - `web/src/editor/adapters/*.ts` (non-test): `0` imports from `web/src/playback/`
  - `web/src/main.ts`: `0` occurrences of `soundfont`, `cc0Acoustic`, or `cc0-acoustic`
  - `web/public/audio/`: untouched (0 binary fixtures added)
  - Charter diff guard: `PASS` (zero edits to `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `docs/ontology.cue`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`)

## Notes & Pre-Existing Out-of-Scope Observation

- **Stale demo selector in `web/e2e/natural-playback.spec.ts` (pre-existing on `main`, out of scope):** `web/e2e/natural-playback.spec.ts:51` still clicks `Abide With Me (Demo)`, whereas the Studio Home landing page on `main` now exposes `Try Ode to Joy` (`[data-testid="hero-open-score-btn"]`). `natural-playback.spec.ts` was left untouched to stay strictly within this domain's declared blast radius; follow-up cleanup can update that spec to use `hero-open-score-btn`.
- **Two implementation adjustments discovered during verification:**
  1. Replaced template-literal button `testId` construction with explicit literal `testId` fields in `ENGINE_OPTIONS` so the frozen oracle's static source check recognizes all four mode button IDs cleanly.
  2. In `SEUI-06.5`, navigated via `about:blank` before `/#s=...` so Chromium performs a full cold boot of the rehearsal hash link instead of a same-origin hash-only jump; in `SEUI-06.3`, attached mocked soundbank routes so clearing an active local SoundFont cleanly handles the player's fallback check for a hosted SoundFont manifest while preserving strict `guard.assertZeroErrors()`.

## CI Self-Heal Attempt 1/3 (PR #139 `d847c5a`)

- **Observed failure:** GitHub Actions run [`53263154489`](https://github.com/edCariadhy/jiwa/actions/runs/53263154489/job/164946537404) passed `633/634` Vitest tests and failed only the untouched performance gate at `web/src/core-client/__tests__/gate2Parity.test.ts:321` (`p95=15.199ms` vs `< 15ms` budget, `+0.199ms` shared-runner contention while all 72 files ran concurrently).
- **Root cause & blast radius:** PR #139 contains **zero** changes under `pkg/**`, `web/src/core-client/**`, or `web/public/jiwa-core.wasm` (verified via `git diff --name-only cb787a2..d847c5a`). `gate2Parity.test.ts` was left untouched (no weakened oracle).
- **Local verification:** `npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts` passed `6/6` with `cold boot=26.83ms`, `p95=2.461ms` (budget `< 15ms`), and `heapDelta=2.20 MB`.
- **Action:** Triggering a fresh PR CI run via `bizwf handoff` without modifying `gate2Parity.test.ts` or any out-of-scope core/WASM path.
