# 06. Software Summary — `core` (`product-first-hero-and-archival-audio-visualizer`)

> **Epic:** `product-first-hero-and-archival-audio-visualizer` (`jiwa` — Goal: `studio-home-product-hero-and-audio-viz`, `--type fast`, Vertical Epic 2)  
> **Bounded Domain:** `core`  
> **Status:** `in_review` (`ready_for_review`)

## 1. Delivered Scope (5 Files)

| File | Action | Notes |
| :--- | :--- | :--- |
| `web/src/editor/adapters/heroAudioVisualizer.ts` | Added (`<= 500 LOC`) | DPR-scaled transparent `<canvas class="jiwa-hero-viz" data-testid="hero-audio-viz" aria-hidden="true">` with `data-viz-active="ambient"\|"live"\|"reduced"`, dynamic `sampleRate / fftSize` 4-band SATB FFT extraction (`extractChoralBandEnergies`), headless zero-buffer fallback (`computeSyntheticBandEnergies`), spotlight alpha/weight helper (`resolveSpotlightStyle`: `0.78` active / `0.10` dimmed), 4 SATB *Inkqualizer* ribbons aligned to `hero-voice-flow-svg` (`36/264..216/264`, `x: 208/600..582/600`), 32-tick polar `(AST)` hub ring (`52/600, 128/264`), live CSS mood token resolution via `MutationObserver` on `data-theme`, zero per-frame allocations, `document.hidden`/view-hidden `rAF` gating, and zero `rAF` static equilibrium contour under `prefers-reduced-motion: reduce`. |
| `web/src/editor/adapters/emptyPresetView.ts` | Updated (`450 LOC`) | Centered product-first `<h1>` (*"Choral & ensemble notation, alive in your browser."*), musician + local MCP agent subtitle, equal-height primary **`Get Started`** (`hero-get-started-btn` → `SelectPreset: "satb-choir"`) and secondary **`Try Ode to Joy`** (`hero-open-score-btn` → `LoadDemoRequested`) CTAs, integrated Acoustic Stage top bar (`▶ Audition`, `"Ode to Joy"`, `"Ludwig van Beethoven"`, `"16 bars · SATB · D Major"`, `.jiwa-hero-waveform`, `S/A/T/B` pills), `.jiwa-hero-stage-canvas` wrapping `[visualizer.canvas, flowSvg]`, optional `sampleAudioFrame` on `HeroAuditionCallbacks` (1-arg constructor preserved), visibility/state sync + `dispose()`, and zero occurrences of `jiwa-hero-eyebrow`. |
| `web/src/styles/editor.css` | Updated | Full-viewport centered `.jiwa-hero` pushing `.jiwa-studio-home-grid` below the desktop fold, `Newsreader` `clamp(34px, 4.2vw, 52px)` `<h1>`, `15px` `max-width: 58ch` subtitle, equal-height `>= 44px` `.jiwa-hero-cta` / `--primary` / `--secondary`, compact outlined `.jiwa-hero-play-btn`, `.jiwa-hero-stage-canvas` + `.jiwa-hero-viz` (`z-index: 0`, `pointer-events: none`) under `.jiwa-hero-preview-svg` (`z-index: 1`), responsive `<= 959px` rules with `>= 44px` touch targets, and single existing `@media (prefers-reduced-motion: reduce)` block preserved with `.jiwa-flow-*` + `.jiwa-hero-viz`. |
| `web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts` | Added | Covers dynamic `48 kHz` bin math, silent zero-buffer fallback, `ambient`/`live`/`reduced` transitions, spotlight contrast (`0.78` vs `0.10`), `indigo`/`lilac`/`pop` mood token updates, `document.hidden` & view-hidden `rAF` pause/resume, zero `rAF` under `prefers-reduced-motion: reduce`, `dispose()` cleanup, and null 2D context safety. |
| `web/src/editor/adapters/__tests__/chromeViews.test.ts` | Updated | Updates `hero-open-score-btn` expectation to `"Try Ode to Joy"` and asserts product-first `<h1>`, musician + MCP subtitle, zero `.jiwa-hero-eyebrow`, **`Get Started`** (`SelectPreset: "satb-choir"`) + **`Try Ode to Joy`** (`LoadDemoRequested`) dispatches, and `<canvas data-testid="hero-audio-viz">` mounted inside `.jiwa-hero-stage-canvas`. |

## 2. Verification Evidence

- **LOC & Static Checks:**
  - `heroAudioVisualizer.ts` `<= 500 LOC`, `emptyPresetView.ts` = `450 LOC`.
  - Zero occurrences of `jiwa-hero-eyebrow` in `emptyPresetView.ts`.
  - `web/src/editor/domain/ports.ts` untouched at `15` `export interface` declarations.
  - Single `@media (prefers-reduced-motion: reduce)` block containing `.jiwa-flow-*` in `web/src/styles/editor.css`.
  - `bizwf ontology check`: `OK ontology check passed (221 files checked)`.
- **Goal Oracle (`./scripts/goal-product-hero-audio-viz-oracle.sh`):**
  - `BIZWF_ORACLE_METRIC=71.43` (**5/7 PASS** — target exit criterion for Vertical Epic 2):
    - `[PASS] check:product-first-hero-copy-and-ctas`
    - `[PASS] check:web-audio-analyser-tap`
    - `[PASS] check:archival-audio-visualizer-canvas`
    - `[PASS] check:full-viewport-hero-layout-and-css`
    - `[PASS] check:ports-ontology-and-bundle-budget` (Go core `-race`, TS `typecheck`, 66 Vitest suites / 560 tests, Vite build)
    - `[FAIL] check:e2e-product-hero-and-get-started` *(deferred to Epic 3)*
    - `[FAIL] check:e2e-audio-viz-live-and-reduced-motion` *(deferred to Epic 3)*
- **Cold-Boot Bundle Budget:**
  - `web/dist/assets/index-B2xxrhK7.js`: **102,024 B raw / 28,087 B gzipped** (`<= 160 KB` raw / `<= 60 KB` gz, `11` split JS chunks, `+0 B` cold-boot impact).
- **Existing Playwright Non-Regression (`cd web && npx playwright test e2e/studio-home-landing.spec.ts --reporter=list`):**
  - **7 passed (8.4s)** — zero regressions across desktop/mobile layout, live audition, spotlight contrast, return to Studio Home, MCP onboarding, shared-link bypass, and `prefers-reduced-motion`.
- **Path Guardrails:**
  - Zero edits to `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/playback/**`, `web/e2e/studio-home-landing.spec.ts`, `web/vite.config.ts`, `web/package.json`, `web/package-lock.json`, `docs/ontology.cue`, `.bizwf/**`, or `scripts/**`.
