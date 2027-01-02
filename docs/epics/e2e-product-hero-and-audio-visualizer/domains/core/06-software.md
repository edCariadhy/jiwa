# 06. Software — `core` (`e2e-product-hero-and-audio-visualizer`)

> **Epic:** `e2e-product-hero-and-audio-visualizer` (`jiwa` — Goal: `studio-home-product-hero-and-audio-viz`, `--type fast`, Vertical Epic 3)  
> **Bounded Domain:** `core`  
> **Status:** Complete — ready for Tech Lead review (`7/7` = `BIZWF_ORACLE_METRIC=100.00`)  
> **Resolution Applied:** Option 2 (operator approved) — kept intentional background Verovio WASM warmup in `web/src/editor/adapters/editorShell.ts` untouched; updated `05b-tasks.md` (`E2E-PHAV-01` / Test 8) and `web/e2e/studio-home-landing.spec.ts` to allow background Verovio warmup on bare `/` while strictly blocking eager `arrange-` and `agent-` JS chunks.

## 1. Delivered Changes

| File | Action | Summary |
| :--- | :--- | :--- |
| `web/e2e/studio-home-landing.spec.ts` | Updated (`485 LOC`, `<= 500 LOC`) | Added `assertProductFirstHeroAndDualCtas(page)` (product-first `<h1>` `"Choral & ensemble notation, alive in your browser."` `!== "Ode to Joy"`, musicians + MCP agent subtitle, zero `.jiwa-hero-eyebrow`, equal-height `>= 44px` **`Get Started`** / **`Try Ode to Joy`** CTAs), `waitForBlankSatbEngraved(page)` (verifies `[data-testid="studio-home"]` hides, `[data-testid="score-header-title"]` visible and not `"Ode to Joy"`, `.jiwa-page svg g.measure >= 4`, and `.jiwa-page svg g.mRest, g.rest, g.note >= 16` with positive first/last bounding boxes), and `assertAudioVisualizerCanvas(page, mode)` (positive non-overflowing CSS bbox, positive DPR backing-store buffer via `expect.poll`, and `data-viz-active` state checks). Updated Tests 1 (`1280×800` idle `"ambient"` + product-first hero), 2 (`1440×900` `"ambient"` → `"live"` → `"ambient"` + spotlight), 6 (`390×844` mobile `"ambient"` + `>= 44px` `hero-get-started-btn`), and 7 (`prefers-reduced-motion: reduce` keeps `"reduced"` at rest, during audition, and during spotlight); added Test 8 (1-click **`Get Started`** blank SATB launch). Removed dead `hasRequestMatching`/`requestedUrls` after Option 2 while keeping `hasChunk("arrange-") === false` and `hasChunk("agent-") === false` enforced on bare `/`. |
| `docs/epics/e2e-product-hero-and-audio-visualizer/domains/core/05b-tasks.md` | Updated | Aligned `E2E-PHAV-01` (summary, DAG label, Section 2 Rule 4, Requirements 1 & 4, oracle, and `done_when`) with operator-approved Option 2: background Verovio WASM warmup on bare `/` is allowed and `editorShell.ts` remains zero-touch, while eager `arrange-`/`agent-` JS chunks remain blocked. |

*Zero production source files edited; conditional escape hatches (`heroAudioVisualizer.ts`, `editor.css`) were not needed.*

## 2. Verification Evidence

- **LOC & Triple-Oracle Token Check:**
  - `web/e2e/studio-home-landing.spec.ts`: `485 LOC` (`<= 500 LOC`).
  - All 11 required static tokens present (`hero-get-started-btn`, `Try Ode to Joy`, `hero-audio-viz`, `data-viz-active`, `hero-voice-flow-svg`, `jiwa-flow-conduit`, `jiwa-flow-staff`, `data-playing`, `data-spotlight`, `animationName`, `reducedMotion`).
- **Typecheck & Playwright (`npm --prefix web run typecheck && (cd web && npx playwright test e2e/studio-home-landing.spec.ts --reporter=list)`):**
  - TypeScript: **0 errors**.
  - Playwright: **8 passed (9.8s)** — zero console, page, or HTTP `>= 400` errors.
- **Triple-Oracle Gate (`./scripts/goal-product-hero-audio-viz-oracle.sh`):**
  - Exit code `0`, **`BIZWF_ORACLE_METRIC=100.00` (7/7 PASS)**:
    - `[PASS] check:product-first-hero-copy-and-ctas`
    - `[PASS] check:web-audio-analyser-tap`
    - `[PASS] check:archival-audio-visualizer-canvas`
    - `[PASS] check:full-viewport-hero-layout-and-css`
    - `[PASS] check:ports-ontology-and-bundle-budget` (`ports.ts` = 15, Go core `-race`, TS, Vitest, Vite build)
    - `[PASS] check:e2e-product-hero-and-get-started`
    - `[PASS] check:e2e-audio-viz-live-and-reduced-motion` (includes green regression runs of `goal-studio-home-oracle.sh` and `goal-harmonic-flow-hero-oracle.sh`)
- **Bundle Budget:**
  - `web/dist/assets/index-Ad7uqcV8.js`: **102,024 B raw / 28,087 B gzipped** (`<= 160 KB` raw / `<= 60 KB` gz, `11` split JS chunks).
- **Ontology & Forbidden-Path Audit:**
  - `bizwf ontology check`: **`OK ontology check passed (221 files checked)`**.
  - `git diff --name-only main` contains only `web/e2e/studio-home-landing.spec.ts` (zero edits to `pkg/core/**`, `ports.ts`, `emptyPresetView.ts`, `heroAuditionController.ts`, `editorShell.ts`, `lazyStudioPanels.ts`, `web/src/playback/**`, `web/e2e/helpers/**`, `web/vite.config.ts`, `web/package.json`, `web/package-lock.json`, `docs/ontology.cue`, `.bizwf/**`, `.github/**`, `Makefile`, `go.mod`, `go.sum`, or `scripts/**`).
