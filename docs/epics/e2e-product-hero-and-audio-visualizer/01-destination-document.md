# 01. Destination Document — `e2e-product-hero-and-audio-visualizer`

> **Epic:** `e2e-product-hero-and-audio-visualizer` (`jiwa` — Goal: `studio-home-product-hero-and-audio-viz`, `.bizwf/goals/studio-home-product-hero-and-audio-viz/charter.md`, Vertical Epic 3)  
> **Workflow Track:** `--type fast` (focused E2E verification slice primarily in `web/e2e/studio-home-landing.spec.ts`, with `heroAudioVisualizer.ts` and `editor.css` permitted strictly as conditional escape hatches if real browser tests expose a layout or canvas sizing defect; zero edits to `pkg/core/**`, `ports.ts`, `emptyPresetView.ts`, `web/package.json`, or frozen oracle scripts)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `studio-home-product-hero-and-audio-viz` (`.bizwf/goals/studio-home-product-hero-and-audio-viz/charter.md`)
- **Rationale:** All 5 implementation checks (`71.43%`) in `./scripts/goal-product-hero-audio-viz-oracle.sh` already pass across Epics 1–2 (`web-audio-spectrum-tap-and-hero-hook` and `product-first-hero-and-archival-audio-visualizer`), and the existing 7 Playwright tests in `web/e2e/studio-home-landing.spec.ts` pass in ~8s. Only the two E2E oracle checks (`check:e2e-product-hero-and-get-started` and `check:e2e-audio-viz-live-and-reduced-motion`) remain because `studio-home-landing.spec.ts` has not yet been updated to assert the product-first hero headline/subtitle, equal-height **`Get Started`** / **`Try Ode to Joy`** CTAs, 1-click SATB blank-score launch, Verovio lazy-load isolation, and `[data-testid="hero-audio-viz"]` canvas dimensions and `data-viz-active` transitions (`ambient` → `live` / `reduced`). A focused fast epic closes the final 2 checks and verifies `100.00%` across all three Studio Home goal oracles.

## In Three Sentences

Epics 1 and 2 shipped the passive Web Audio `AnalyserNode` tap, product-first Studio Home hero (`Get Started` + `Try Ode to Joy`), full-viewport archival CSS, and `HeroAudioVisualizer` canvas, but `web/e2e/studio-home-landing.spec.ts` still lacks assertions for those new contracts. This final fast-track epic extends `studio-home-landing.spec.ts` to verify the product-first headline/subtitle, equal-height `>= 44px` dual CTAs and 1-click blank SATB launch via `hero-get-started-btn`, Verovio/arrange/agent lazy-chunk isolation on Studio Home, and `hero-audio-viz` canvas geometry + `data-viz-active` transitions (`ambient` at rest, `live` during Audition, `reduced` under `prefers-reduced-motion: reduce`) across desktop (`1280×800`) and mobile (`390×844`) viewports. Passing `./scripts/goal-product-hero-audio-viz-oracle.sh` at `7/7` (`100.00%`)—including green regression runs of `./scripts/goal-studio-home-oracle.sh` and `./scripts/goal-harmonic-flow-hero-oracle.sh`—completes the goal with zero production bloat.

## At-a-Glance Snapshot

| Dimension | Target |
| --- | --- |
| Workflow Track | `--type fast` (`dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`) |
| Primary Target File | `web/e2e/studio-home-landing.spec.ts` |
| Conditional Escape Hatches | `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/styles/editor.css` (touch **only** if real Playwright E2E exposes a defect) |
| Product Hero & CTA Checks | `<h1>` (`!== "Ode to Joy"`, choral/ensemble notation), musician + MCP subtitle, zero `.jiwa-hero-eyebrow`, equal-height `>= 44px` **`Get Started`** (`hero-get-started-btn` → fresh engraved SATB score) & **`Try Ode to Joy`** (`hero-open-score-btn`) |
| Audio Visualizer Checks | `[data-testid="hero-audio-viz"]` positive CSS bbox + backing buffer (`width > 0 && height > 0`) on `1280×800` & `390×844`; `data-viz-active` `"ambient"` at rest → `"live"` on Audition → `"ambient"` on Stop; `"reduced"` under `reducedMotion: "reduce"` |
| Isolation & Mobile Parity | Zero eager `arrange-`, `agent-`, or Verovio requests on bare `/`; `>= 44px` mobile touch targets (`hero-get-started-btn`, `hero-open-score-btn`, `hero-play-btn`, `hero-audition-soprano`, `hero-connect-agent-btn`); zero horizontal overflow & zero console/page/HTTP `>= 400` errors |
| Triple-Oracle Exit Bar | `./scripts/goal-product-hero-audio-viz-oracle.sh` = `7/7` (`BIZWF_ORACLE_METRIC=100.00`), including green `./scripts/goal-studio-home-oracle.sh` & `./scripts/goal-harmonic-flow-hero-oracle.sh` |

## Concrete Worked Example

1. **Desktop product-first hero & lazy isolation (`1280×800`):** Playwright loads bare `/`. The test asserts `.jiwa-hero-title` (`<h1>`) matches *"Choral & ensemble notation, alive in your browser."* (`!== "Ode to Joy"`), `.jiwa-hero-subtitle` mentions musicians and MCP agents, `.jiwa-hero-eyebrow` count is `0`, `[data-testid="hero-get-started-btn"]` (`"Get Started"`) and `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`) are both visible with equal heights (`|h1 - h2| <= 1px`, both `>= 44px`), `[data-testid="hero-audio-viz"]` has positive bounding-box and backing-buffer dimensions aligned to `hero-voice-flow-svg` with `data-viz-active="ambient"`, and zero `arrange-`, `agent-`, or `/vendor/verovio/` assets were requested.
2. **One-click `Get Started` blank SATB launch:** Clicking `[data-testid="hero-get-started-btn"]` hides `[data-testid="studio-home"]`, opens `.jiwa-sheet`, and renders an engraved SATB Choir score (asserting actual SVG musical content — `.jiwa-page svg g.measure` and engraved rests/notes with positive bounding boxes — not just `.jiwa-sheet` visibility).
3. **Live Audition & Reduced-Motion visualizer state transitions:** Clicking `[data-testid="hero-play-btn"]` transitions `[data-testid="hero-audio-viz"]` from `data-viz-active="ambient"` to `data-viz-active="live"` alongside `hero-voice-flow-svg[data-playing="true"]`, and stopping playback returns it to `"ambient"`. Under `page.emulateMedia({ reducedMotion: "reduce" })`, `hero-audio-viz` has positive dimensions and remains `data-viz-active="reduced"` both at rest and after clicking `▶ Audition`, while flow CSS animations remain `"none"`.
4. **Mobile `390×844` parity:** At `390×844`, `hero-audio-viz` has positive non-overflowing bounding box, `hero-get-started-btn`, `hero-open-score-btn`, `hero-play-btn`, `hero-audition-soprano`, and `hero-connect-agent-btn` are all `>= 44px` tall, `scrollWidth <= innerWidth + 1`, and zero console, page, or HTTP `>= 400` errors occur.

---

## Target Paths

- `web/e2e/studio-home-landing.spec.ts`
- `web/src/editor/adapters/heroAudioVisualizer.ts` *(conditional: only if E2E exposes a real canvas sizing/state bug)*
- `web/src/styles/editor.css` *(conditional: only if E2E exposes a real viewport overflow or touch-target bug)*

---

## Essential Problem & Outcome

### The Problem
Although all product-first hero, passive `AnalyserNode` tap, and `HeroAudioVisualizer` canvas code has already landed on `main` (and all 7 existing tests in `web/e2e/studio-home-landing.spec.ts` pass), the E2E suite still reflects Epic 0 / Harmonic Flow assumptions:
1. **Unverified Product-First Hero & `Get Started` Flow:** `studio-home-landing.spec.ts` does not assert the new product-first `<h1>` / MCP subtitle, does not assert equal-height **`Get Started`** (`hero-get-started-btn`) and **`Try Ode to Joy`** (`hero-open-score-btn`) CTAs, does not click `hero-get-started-btn` to verify 1-click engraved SATB score creation, and does not assert zero eager Verovio requests on Studio Home.
2. **Unverified Live & Reduced-Motion Audio Visualizer:** `studio-home-landing.spec.ts` never checks `[data-testid="hero-audio-viz"]` visibility, positive CSS/backing-buffer dimensions on desktop and mobile (`390×844`), or `data-viz-active` state transitions (`"ambient"` → `"live"` → `"ambient"`, and `"reduced"` under `prefers-reduced-motion: reduce`).
3. **Incomplete Mobile Touch-Target Coverage:** Test 6 checks `>= 44px` height on `hero-play-btn`, `hero-audition-soprano`, `hero-open-score-btn`, and `hero-connect-agent-btn`, but omits the new primary `[data-testid="hero-get-started-btn"]`.

### Target Outcome & Measurable Exit Criteria
Extend `web/e2e/studio-home-landing.spec.ts` (touching `heroAudioVisualizer.ts` or `editor.css` **only** if a real browser defect is surfaced) to lift `./scripts/goal-product-hero-audio-viz-oracle.sh` from **`5/7` (`71.43%`)** to **`7/7` (`100.00%`)** with all prior Studio Home and Harmonic Flow E2E & oracle checks 100% green.

1. **Product-First Hero, Dual CTAs & Lazy Isolation (Desktop `1280×800`):**
   - Assert `.jiwa-hero-title` (`<h1>`) is visible, `!== "Ode to Joy"`, and matches the choral & ensemble notation positioning (`"Choral & ensemble notation, alive in your browser."`).
   - Assert `.jiwa-hero-subtitle` is visible and mentions musicians and local AI agents (`MCP`), and `.jiwa-hero-eyebrow` count is `0`.
   - Assert `[data-testid="hero-get-started-btn"]` (`"Get Started"`) and `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`) are visible, both `>= 44px` tall, and equal height (`Math.abs(h1 - h2) <= 1`).
   - Assert clicking `[data-testid="hero-get-started-btn"]` hides `[data-testid="studio-home"]`, opens `.jiwa-sheet`, and renders actual engraved SATB musical content (`.jiwa-page svg g.measure` count `>= 4` and rendered SVG musical elements `g.rest` or `g.note` with positive bounding boxes), with zero console/page/HTTP `>= 400` errors.
   - Assert bare `/` loads zero eager `arrange-`, `agent-`, or Verovio (`/vendor/verovio/`) assets.
2. **Audio Visualizer Canvas Geometry & `data-viz-active` Transitions:**
   - Assert `[data-testid="hero-audio-viz"]` is visible with positive bounding-box dimensions (`width > 0`, `height > 0`, non-overflowing `x + width <= innerWidth + 1`) and positive backing buffer (`canvas.width > 0`, `canvas.height > 0`) on both desktop (`1280×800`) and mobile (`390×844`).
   - Assert `data-viz-active="ambient"` at rest on bare `/`.
   - Assert clicking `[data-testid="hero-play-btn"]` transitions `hero-audio-viz` to `data-viz-active="live"`, and stopping Audition transitions it back to `data-viz-active="ambient"`.
   - Under `page.emulateMedia({ reducedMotion: "reduce" })`, assert `hero-audio-viz` has positive dimensions and stays `data-viz-active="reduced"` both at rest and during live Audition.
3. **Mobile `390×844` Parity:**
   - Verify `[data-testid="hero-get-started-btn"]` and `[data-testid="hero-open-score-btn"]` alongside existing mobile touch targets are `>= 44px` tall with zero horizontal overflow (`scrollWidth <= innerWidth + 1`), `hero-audio-viz` positive non-overflowing dimensions, and zero console/page/HTTP `>= 400` errors.
4. **Full Playwright & Triple-Oracle Green Gate:**
   - `npx playwright test e2e/studio-home-landing.spec.ts` (in `web/`) passes with zero regressions to existing Studio Home, Ode to Joy audition/spotlight, File Menu / `Cmd+K` dirty-discard, MCP onboarding, and `#s=1...` shared-link bypass tests.
   - `./scripts/goal-product-hero-audio-viz-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.00` (which also executes and passes `./scripts/goal-studio-home-oracle.sh` and `./scripts/goal-harmonic-flow-hero-oracle.sh`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single-slice E2E verification epic (`1` primary spec file + `2` conditional bug-fix files) closing the final `2/7` oracle checks of a completed implementation.
- **`dev_needed: true` | `fe_needed: false`**: Pure Playwright E2E test authoring and verification; no new UI design or wireframe phase.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. There are no new stateful lifecycles, workflows, or approval gates—only deterministic Playwright assertions over already-implemented states.

### Anti-Agreement Challenges & Zero-Code Falsification Findings

Direct inspection of `web/e2e/studio-home-landing.spec.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/styles/editor.css`, `web/dist/assets/`, and all three frozen goal oracles surfaced **five concrete traps** to enforce during implementation:

1. **Default to Zero Production-File Edits (`heroAudioVisualizer.ts` & `editor.css` Are Conditional Only):**
   - *Finding:* Baseline `npx playwright test e2e/studio-home-landing.spec.ts` already passes `7/7` in `8.1s`, and checks 1–5 of `goal-product-hero-audio-viz-oracle.sh` are already green (`index-*.js` is `102,024 B` raw vs `163,840 B` budget).
   - *Challenge:* Speculatively tweaking `heroAudioVisualizer.ts` or `editor.css` risks introducing regressions to checks 3–5 or prior oracles.
   - *Guard:* Write the E2E assertions in `web/e2e/studio-home-landing.spec.ts` first and run Playwright; touch `heroAudioVisualizer.ts` or `editor.css` **only** if a real browser assertion fails (e.g., canvas backing buffer `0×0` before `ResizeObserver`, or a `>= 1px` overflow on `390×844`).
2. **`Get Started` Must Assert Real Engraved Musical Content (`AGENTS.md` §3):**
   - *Finding:* `hero-get-started-btn` dispatches `{ type: "SelectPreset", preset: "satb-choir" }`, which opens a fresh blank SATB score (containing engraved measures and whole rests rather than `Ode to Joy`'s 60+ notes).
   - *Challenge:* Checking only `.jiwa-sheet` visibility violates `AGENTS.md` §3; conversely, asserting `g.note >= 60` on a blank SATB score would falsely fail.
   - *Guard:* Assert `[data-testid="studio-home"]` becomes hidden, `.jiwa-sheet` becomes visible, `[data-testid="score-header-title"]` is non-empty, `.jiwa-page svg g.measure` has `>= 4` measures, and engraved musical glyphs (`.jiwa-page svg g.rest, .jiwa-page svg g.note`) are visible with positive bounding boxes.
3. **Verovio Lazy-Load Isolation Must Track Vendor Asset URLs, Not Just `/assets/*.js` Chunks:**
   - *Finding:* `attachTrackedSession` currently matches only `/\/assets\/([^/?]+\.js)(?:\?|$)/`. However, `web/vite.config.ts` serves Verovio from `public/vendor/verovio/verovio-wasm.wasm`, `verovio-wasm.js`, and `verovio-toolkit.mjs` (outside `/assets/`), alongside `engraver-*.js`.
   - *Challenge:* Calling `session.hasChunk("verovio")` alone would silently pass even if `/vendor/verovio/verovio-wasm.wasm` were eagerly fetched on bare `/`.
   - *Guard:* Track full request URLs in `attachTrackedSession` (e.g., `hasRequestMatching(/verovio/i)`) and assert `false` on bare `/` alongside `hasChunk("arrange-") === false` and `hasChunk("agent-") === false`.
4. **Triple-Oracle Static Token Preservation in `studio-home-landing.spec.ts`:**
   - *Finding:* All three frozen oracles scan `web/e2e/studio-home-landing.spec.ts` for literal tokens before running Playwright:
     - `goal-product-hero-audio-viz-oracle.sh`: `"hero-get-started-btn"`, `"Try Ode to Joy"`, `"hero-audio-viz"`, `"data-viz-active"`.
     - `goal-harmonic-flow-hero-oracle.sh`: `"hero-voice-flow-svg"`, `"jiwa-flow-conduit"`, `"jiwa-flow-staff"`, `"data-playing"`, `"data-spotlight"`, `"animationName"`, `"reducedMotion"`.
   - *Guard:* Keep all existing 7 tests and their assertions intact while layering the new product-first hero, `Get Started`, and `hero-audio-viz` assertions cleanly (and adding a focused test or sub-flow for clicking `hero-get-started-btn` without disrupting tests 1–7).
5. **Canvas Backing-Buffer & `Stop` Transition Verification:**
   - *Finding:* `HeroAudioVisualizer` initializes `width = 0, height = 0` while `EmptyPresetView` is hidden, then measures on `setVisible(true)` and `ResizeObserver`. Stopping Audition via `hero-play-btn` must return `data-viz-active` from `"live"` to `"ambient"`.
   - *Guard:* Assert both CSS `boundingBox()` (`width > 0 && height > 0`) and DOM `canvas.width > 0 && canvas.height > 0` (using `expect.poll` if needed for the first layout tick), and verify `"ambient"` → `"live"` → `"ambient"` as well as `"reduced"` persistence under `reducedMotion: "reduce"`.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`e2e-product-hero-and-audio-visualizer` — Vertical Epic 3):**
- Updating `web/e2e/studio-home-landing.spec.ts` with full desktop, mobile (`390×844`), live audition, `Get Started` SATB launch, lazy-isolation, and reduced-motion assertions.
- Conditional minimal bug fixes in `web/src/editor/adapters/heroAudioVisualizer.ts` or `web/src/styles/editor.css` **only** if Playwright E2E uncovers a real defect.
- Running full Playwright verification and `./scripts/goal-product-hero-audio-viz-oracle.sh` (including prior oracles).

**Explicitly Out of Scope (Forbidden / Protected):**
- Any edits to `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`, `Makefile`, `go.mod`, or `go.sum`.
- Refactoring `emptyPresetView.ts`, `partMixBus.ts`, `webAudioPlayer.ts`, `heroAuditionController.ts`, or `editorShell.ts` (already verified green in checks 1–5).

---

## Acceptance & Verification

- **AC-1 (Product-First Hero & Dual CTA E2E):** `web/e2e/studio-home-landing.spec.ts` asserts product-first `<h1>` (`"Choral & ensemble notation, alive in your browser."`, `!== "Ode to Joy"`), musician + local MCP agent subtitle, zero `.jiwa-hero-eyebrow`, visible equal-height (`>= 44px`, `|Δh| <= 1px`) `[data-testid="hero-get-started-btn"]` (`"Get Started"`) and `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`), zero eager `arrange-` / `agent-` / Verovio requests on bare `/`, and verifies clicking `hero-get-started-btn` hides Studio Home and renders an engraved SATB Choir score with verified SVG musical content.
- **AC-2 (Audio Visualizer Canvas & State Transitions E2E):** `web/e2e/studio-home-landing.spec.ts` asserts `[data-testid="hero-audio-viz"]` presence, positive non-overflowing bounding box and backing buffer (`width > 0 && height > 0`) on desktop (`1280×800`) and mobile (`390×844`), `data-viz-active="ambient"` at rest, transition to `data-viz-active="live"` during Ode to Joy audition (and back to `"ambient"` on stop), and `data-viz-active="reduced"` both at rest and during audition under `prefers-reduced-motion: reduce`.
- **AC-3 (Mobile `390×844` Touch Targets & Zero Errors):** Mobile `390×844` E2E verifies `>= 44px` touch targets including `hero-get-started-btn` and `hero-open-score-btn` (plus `hero-play-btn`, `hero-audition-soprano`, `hero-connect-agent-btn`), zero horizontal overflow, and zero console, page, or HTTP `>= 400` errors.
- **AC-4 (Zero-Regression Playwright & Triple-Oracle Gate):** `npx playwright test e2e/studio-home-landing.spec.ts` (in `web/`) passes completely with zero regressions to existing Studio Home, Ode to Joy, File Menu/`Cmd+K`, MCP, shared-link, and voice-flow assertions, and `./scripts/goal-product-hero-audio-viz-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.00` (including green `./scripts/goal-studio-home-oracle.sh` and `./scripts/goal-harmonic-flow-hero-oracle.sh`).

---

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters/__tests__/**`, `web/src/playback/__tests__/**`, `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/__tests__/**`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Nominated Research Council Experts

`nominated_personas: [playwright-e2e-and-a11y-architect, studio-home-visual-layout-auditor, multi-oracle-regression-verifier]`

1. **`playwright-e2e-and-a11y-architect`**: Audits Playwright determinism, `hero-audio-viz` canvas backing-buffer & `data-viz-active` state-transition assertions (`ambient` / `live` / `reduced`), real engraved SATB SVG content assertions on `Get Started`, Verovio/chunk URL tracking, and `prefers-reduced-motion: reduce` fidelity without flaky timing.
2. **`studio-home-visual-layout-auditor`**: Audits desktop (`1280×800`) and mobile (`390×844`) equal-height dual CTA assertions, `>= 44px` touch targets, canvas-to-SVG alignment, zero horizontal overflow, and ensures `heroAudioVisualizer.ts` / `editor.css` remain untouched unless a real browser defect is proven.
3. **`multi-oracle-regression-verifier`**: Audits strict preservation of all static token checks and behavioral contracts across `./scripts/goal-product-hero-audio-viz-oracle.sh`, `./scripts/goal-studio-home-oracle.sh`, and `./scripts/goal-harmonic-flow-hero-oracle.sh`, plus `ports.ts` (`15` interfaces) and cold-boot bundle budgets.
