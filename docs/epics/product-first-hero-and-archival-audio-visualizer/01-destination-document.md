# 01. Destination Document — `product-first-hero-and-archival-audio-visualizer`

> **Epic:** `product-first-hero-and-archival-audio-visualizer` (`jiwa` — Goal: `studio-home-product-hero-and-audio-viz`, `.bizwf/goals/studio-home-product-hero-and-audio-viz/charter.md`, Vertical Epic 2)  
> **Workflow Track:** `--type fast` (single cohesive 5-file frontend vertical slice across `heroAudioVisualizer.ts`, `emptyPresetView.ts`, `editor.css`, `heroAudioVisualizer.test.ts`, and `chromeViews.test.ts`; zero edits to `pkg/core/**`, `ports.ts`, `editorShell.ts`, `heroAuditionController.ts`, `main.ts`, `vite.config.ts`, or `web/package.json`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `studio-home-product-hero-and-audio-viz` (`.bizwf/goals/studio-home-product-hero-and-audio-viz/charter.md`)
- **Rationale:** With the passive Web Audio `AnalyserNode` tap and optional `HeroAuditionController.sampleAudioFrame` hook already landed in Epic 1 (`web-audio-spectrum-tap-and-hero-hook`), implementing `HeroAudioVisualizer`, the product-first `EmptyPresetView` hero & dual CTAs, full-viewport archival CSS, and their Vitest unit tests in one cohesive 5-file fast epic lifts `./scripts/goal-product-hero-audio-viz-oracle.sh` from `2/7` (`28.57%`) to `5/7` (`71.43%`) with `+0 B` impact on cold-boot `index-*.js`, leaving Epic 3 cleanly dedicated to Playwright E2E coverage and full `7/7` + prior-oracle verification.

## In Three Sentences

`jiwa`'s Studio Home currently leads with a demo-title-first split (*"Ode to Joy"* as `<h1>`) and a single `"Open Demo: Ode to Joy"` button, with no live audio-reactive visualization behind the 1→4 SATB harmonic stage. This epic pivots Studio Home to a centered, full-viewport Figma/Composio-rhythm **product-first hero** (*"Choral & ensemble notation, alive in your browser."*) with equal-height **`Get Started`** (fresh blank SATB canvas) and **`Try Ode to Joy`** CTAs, pushes the 3 Start Cards cleanly below the desktop fold, and mounts a DPR-scaled transparent `<canvas data-testid="hero-audio-viz">` (`HeroAudioVisualizer`) behind `hero-voice-flow-svg` driven by Epic 1's passive `AnalyserNode` 4-band SATB FFT tap. All 5 non-E2E checks in `./scripts/goal-product-hero-audio-viz-oracle.sh` pass (`71.43%`) with `+0 B` added to `index-*.js`, zero heavy animation dependencies, and strict `prefers-reduced-motion` and prior-oracle compatibility.

## At-a-Glance Snapshot

| Dimension | Target |
| --- | --- |
| Workflow Track | `--type fast` (`dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`) |
| Target Files (5) | `heroAudioVisualizer.ts`, `emptyPresetView.ts`, `editor.css`, `heroAudioVisualizer.test.ts`, `chromeViews.test.ts` |
| Product Hero Copy | `<h1>` *"Choral & ensemble notation, alive in your browser."* + musician & local MCP agent subtitle; zero `.jiwa-hero-eyebrow` |
| Primary & Secondary CTAs | Equal-height `>= 44px`: **`Get Started`** (`hero-get-started-btn` → `SelectPreset: "satb-choir"`) + **`Try Ode to Joy`** (`hero-open-score-btn` → `LoadDemoRequested`) |
| Acoustic Stage & Canvas | Transparent DPR `<canvas data-testid="hero-audio-viz">` behind `hero-voice-flow-svg`; 4 SATB Inkqualizer ribbons + 32-tick polar `(AST)` hub ring; `data-viz-active="ambient"\|"live"\|"reduced"` |
| Audio & A11y Guardrails | Dynamic `sampleRate / fftSize` 4-band FFT + headless zero-buffer fallback; `rAF` paused on `document.hidden` / view hidden; zero `rAF` under `prefers-reduced-motion: reduce` |
| Core, Ports & Bundle | Zero edits to `pkg/core/**`, `ports.ts` (`15` interfaces), `docs/ontology.cue`, `web/package.json`; `index-*.js <= 160 KB` raw / `<= 60 KB` gz (`>= 4` chunks) |

## Concrete Worked Example

1. **First paint (`t = 0s`, autoplay-safe):** A choir director or agent builder opens `jiwa` on `1280×800`. The centered product-first hero claims the first desktop viewport cleanly (pushing the 3 Start Cards below the fold): `Newsreader` `<h1>` (*"Choral & ensemble notation, alive in your browser."*), musician + local MCP agent subtitle, equal-height **`Get Started`** and **`Try Ode to Joy`** CTAs, and the full-width Archival Acoustic Stage with `▶ Audition`, `"Ode to Joy"`, `"Ludwig van Beethoven"`, `"16 bars · SATB · D Major"`, `.jiwa-hero-waveform`, and `S/A/T/B` spotlight pills integrated into the stage top bar. Behind `hero-voice-flow-svg`, `<canvas data-testid="hero-audio-viz" data-viz-active="ambient">` breathes softly with 4 chromatic SATB ink ribbons using live CSS mood tokens (`indigo`, `lilac`, `pop`).
2. **One-click blank canvas (`Get Started`):** Clicking **`Get Started`** (`[data-testid="hero-get-started-btn"]`) dispatches `{ type: "SelectPreset", preset: "satb-choir" }`, hides Studio Home, pauses the visualizer `rAF` loop, and opens a fresh SATB score.
3. **Live `AnalyserNode` takeover (`▶ Audition`):** Clicking **`▶ Audition`** switches the canvas to `data-viz-active="live"`. Each frame polls `HeroAuditionCallbacks.sampleAudioFrame?.()` (zero per-frame allocations) to extract 4 choral FFT bands (**Bass** 80–260 Hz, **Tenor** 140–520 Hz, **Alto** 220–880 Hz, **Soprano** 330–1800 Hz; falling back to a subtle deterministic envelope only if a headless browser outputs all-zero audio buffers), driving the 4 SATB Inkqualizer ribbons and a restrained 32-tick polar Audio Ring halo around the `(AST)` tuning-fork hub.
4. **Spotlight & reduced motion:** Clicking `S` boosts Soprano's ribbon to `~0.78` alpha + richer stroke width while dimming Alto/Tenor/Bass to `~0.10` alpha. Under `prefers-reduced-motion: reduce`, `data-viz-active="reduced"` runs zero `rAF` loop and renders a single crisp static harmonic equilibrium contour that refreshes cleanly on resize and spotlight changes.

---

## Target Paths

- `web/src/editor/adapters/heroAudioVisualizer.ts`
- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`

---

## Essential Problem & Outcome

### The Problem
Epic 1 (`web-audio-spectrum-tap-and-hero-hook`) landed the passive Web Audio `AnalyserNode` tap and `HeroAuditionController.sampleAudioFrame()`, but `jiwa`'s Studio Home still presents:
1. **Demo-First Positioning Instead of Product Value:** `emptyPresetView.ts` renders `"Ode to Joy"` as the page `<h1>` with a single `"Open Demo: Ode to Joy"` button and no 1-click blank-canvas `Get Started` CTA, burying `jiwa`'s core identity (offline choral & ensemble notation for musicians and local MCP agents).
2. **Cramped Above-the-Fold Rhythm:** The current 2-column split crowds the hero and 3 Start Cards into the same initial viewport rather than giving the hero and Acoustic Stage Figma/Composio-style full-viewport breathing room.
3. **Static Stage Underlay:** `hero-voice-flow-svg` has no live `AnalyserNode`-driven acoustic canvas behind it, leaving Epic 1's spectrum tap unconsumed.

### Target Outcome & Measurable Exit Criteria
Deliver the **product-first Studio Home hero, full-viewport archival CSS, and live `HeroAudioVisualizer` canvas** in one 5-file fast-track vertical slice, lifting `./scripts/goal-product-hero-audio-viz-oracle.sh` from **`2/7` (`28.57%`)** to **`5/7` (`71.43%`)** (checks 1–5 green) while keeping all existing unit tests, Go core, `ports.ts` (`15` interfaces), and cold-boot `index-*.js` budgets green.

1. **Archival Audio Visualizer Canvas (`web/src/editor/adapters/heroAudioVisualizer.ts`):**
   - Implements `HeroAudioVisualizer` owning a DPR-scaled transparent `<canvas class="jiwa-hero-viz" data-testid="hero-audio-viz" aria-hidden="true">` with `data-viz-active` state attribute (`"ambient"` | `"live"` | `"reduced"`).
   - Dynamically reads CSS custom properties (`--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`, `--ink-primary`) from `getComputedStyle(document.documentElement)` so all 3 studio moods (`indigo`, `lilac`, `pop`) render harmoniously without hardcoded hex palettes.
   - Maps live `HeroAudioSpectrumFrame` (`frequencyData`, `timeDomainData`, `sampleRate`, `fftSize`) into 4 choral frequency bands (**Bass** 80–260 Hz, **Tenor** 140–520 Hz, **Alto** 220–880 Hz, **Soprano** 330–1800 Hz) using `bin = Math.round(hz * fftSize / sampleRate)`, with deterministic subtle envelope fallback **only** when `playing === true` and sampled FFT bins are all-zero (or `sampleAudioFrame` returns `null`).
   - Draws 4 chromatic *Inkqualizer* ribbons aligned to the 4 SATB SVG lane Y centers (`36/264`, `96/264`, `156/264`, `216/264`) plus a restrained 32-tick polar *Audio Ring* resonance halo centered on the `(AST)` tuning-fork hub (`52/600`, `128/264`).
   - Applies spotlight alpha weighting (`~0.78` alpha + richer stroke width for active voice; `~0.10` alpha for dimmed voices).
   - Automatically pauses `requestAnimationFrame` when `document.hidden` is `true` or when `EmptyPresetView` is hidden (`setVisible(false)` / `pause()`), and runs **zero `rAF` loop** under `prefers-reduced-motion: reduce` (painting one crisp static harmonic equilibrium contour refreshed on resize and spotlight changes).
   - Degrades gracefully in jsdom/headless environments where `getContext("2d")`, `matchMedia`, or `ResizeObserver` may be unavailable, and cleans up all listeners/observers/timers in `dispose()`.
2. **Product-First Studio Home Hero (`web/src/editor/adapters/emptyPresetView.ts`):**
   - Renders centered product-first `<h1>` (`"Choral & ensemble notation, alive in your browser."`) and subtitle (`"Arrange, spotlight SATB voices, and rehearse offline — built for musicians and local AI agents (MCP)."`), with **zero** `.jiwa-hero-eyebrow` element or token in the file.
   - Renders equal-height primary **`Get Started`** (`[data-testid="hero-get-started-btn"]` → `{ type: "SelectPreset", preset: "satb-choir" }`) and secondary **`Try Ode to Joy`** (`[data-testid="hero-open-score-btn"]` → `{ type: "LoadDemoRequested" }`) CTAs.
   - Integrates compact outlined **`▶ Audition`** (`[data-testid="hero-play-btn"]`), `.jiwa-hero-preview-title` (`"Ode to Joy"`), `"Ludwig van Beethoven"`, `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `.jiwa-hero-waveform` (`[data-testid="hero-waveform"]`), and `S`/`A`/`T`/`B` spotlight buttons (`[data-testid="hero-audition-soprano|alto|tenor|bass"]`) into the Acoustic Stage top bar inside `[data-testid="hero-preview-card"]`.
   - Wraps `[visualizer.canvas, this.flowSvg]` in a dedicated `position: relative` stage container (`.jiwa-hero-stage-canvas`) so the canvas aligns 1:1 with `hero-voice-flow-svg` (`600×264`) behind the SVG without blocking voice-lane clicks.
   - Extends `HeroAuditionCallbacks` with optional `sampleAudioFrame?: (freqOut?: Uint8Array, waveOut?: Uint8Array) => HeroAudioSpectrumFrame | null` (preserving 1-arg `new EmptyPresetView(dispatch)` compatibility), syncs visualizer state on `syncAuditionUi`, and pauses/resumes the visualizer on `render(snap)` visibility transitions.
   - Preserves all 3 Start Cards (`studio-home-templates` with 6 exact preset labels, `studio-home-import`, `studio-home-agent` with `hero-connect-agent-btn`), all `.jiwa-flow-*` SVG markup, and zero legacy hymn copy.
3. **Full-Viewport Archival Hero & Canvas CSS (`web/src/styles/editor.css`):**
   - Styles the centered full-viewport hero (`.jiwa-hero` with `min-height` claiming the initial desktop viewport so `.jiwa-studio-home-grid` sits cleanly below the desktop fold), `Newsreader` 400 `clamp(34px, 4.2vw, 52px)` `<h1>`, `Plus Jakarta Sans` `15px` `max-width: 58ch` subtitle, equal-height `>= 44px` dual CTA bar (`.jiwa-hero-cta` primary solid + secondary outlined variant), and compact Acoustic Stage top bar.
   - Styles `.jiwa-hero-stage-canvas` (`position: relative; width: 100%`) and `.jiwa-hero-viz` / `[data-testid="hero-audio-viz"]` (`position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0`) behind `.jiwa-hero-preview-svg` (`position: relative; z-index: 1`).
   - Preserves zero horizontal overflow at `1280×800` and `390×844`, `>= 44px` mobile touch targets (`hero-get-started-btn`, `hero-open-score-btn`, `hero-play-btn`, `hero-audition-*`, `hero-connect-agent-btn`), all `.jiwa-flow-*` keyframes and spotlight dimming rules, and the single existing `@media (prefers-reduced-motion: reduce)` block containing `.jiwa-flow-*`.
4. **Deterministic Unit Tests (`heroAudioVisualizer.test.ts` & `chromeViews.test.ts`):**
   - New `web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts` covering `ambient` / `live` / `reduced` states, 4-band FFT extraction (including dynamic `sampleRate`/`fftSize` bin math and zero-buffer headless fallback), spotlight alpha contrast (`~0.78` vs `~0.10`), `document.hidden` and view-hidden `rAF` pause/resume, `prefers-reduced-motion: reduce` zero-`rAF` static redraw on resize/spotlight, and clean `dispose()`.
   - Updated `web/src/editor/adapters/__tests__/chromeViews.test.ts` verifying the product-first `<h1>`, musician + MCP agent subtitle, zero `.jiwa-hero-eyebrow`, **`Get Started`** (`SelectPreset: "satb-choir"`) and **`Try Ode to Joy`** (`LoadDemoRequested`) dispatches, Acoustic Stage metadata (`Ode to Joy`, `Ludwig van Beethoven`, `16 bars · SATB · D Major`), mounted `<canvas data-testid="hero-audio-viz">`, and 1-arg constructor safety.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: All 3 newly targeted oracle checks (`check:product-first-hero-copy-and-ctas`, `check:archival-audio-visualizer-canvas`, `check:full-viewport-hero-layout-and-css`) form one tightly coupled 5-file UI/canvas/CSS/unit-test slice with product & visual decisions already locked in the goal charter.
- **`dev_needed: true` | `fe_needed: false`**: Direct fast-track implementation + Vitest verification; no separate wireframe/design stage needed because the goal charter freezes exact copy, layout, palette tokens, and canvas behavior.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. `data-viz-active` (`ambient` | `live` | `reduced`) is a pure stateless projection of `(playing, prefersReducedMotion)`, and `rAF` pausing is a boolean gate on `visible && !document.hidden && !reducedMotion` — no multi-step workflow or approval state machine.

### Anti-Agreement Challenges & Zero-Code Falsification Findings

Direct inspection of `emptyPresetView.ts`, `heroAuditionController.ts`, `lazyStudioPanels.ts`, `editor.css`, `tokens.css`, `vite.config.ts`, `chromeViews.test.ts`, `studio-home-landing.spec.ts`, and all three frozen goal oracles surfaced **six concrete technical traps** to enforce during implementation:

1. **Canvas-to-SVG Geometry Lock & Pointer-Event Safety:**
   - *Finding:* `.jiwa-hero-preview-card` currently holds `[previewHeader, flowSvg, legend]`. Mounting `<canvas>` directly inside `.jiwa-hero-preview-card` would cover the header/legend or distort the `600:264` coordinate mapping.
   - *Guard:* Wrap `[canvas, flowSvg]` inside `.jiwa-hero-stage-canvas` (`position: relative; width: 100%`) with `.jiwa-hero-viz` (`position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0`) and `.jiwa-hero-preview-svg` (`position: relative; z-index: 1`). Normalize ribbon Y positions to `36/264`, `96/264`, `156/264`, `216/264` and polar ring hub to `(52/600, 128/264)`.
2. **Existing `chromeViews.test.ts` & Prior-Oracle Contract Preservation:**
   - *Finding:* `chromeViews.test.ts:604` currently asserts `hero-open-score-btn` text `"Open Demo: Ode to Joy"` (must be updated to `"Try Ode to Joy"`), while both `chromeViews.test.ts` and prior oracles (`goal-studio-home-oracle.sh`, `goal-harmonic-flow-hero-oracle.sh`) require `.jiwa-hero-preview-title` (`"Ode to Joy"`), `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `"Ludwig van Beethoven"`, `[data-testid="hero-waveform"]`, `[data-testid="hero-play-btn"]`, `[data-testid="hero-connect-agent-btn"]`, all 4 SVG conduits/staves, and **zero** occurrence of the string `"jiwa-hero-eyebrow"` anywhere in `emptyPresetView.ts` (including comments, because the oracle uses substring check `"jiwa-hero-eyebrow" in empty_view`).
   - *Guard:* Preserve all required testids/classes/metadata inside the Acoustic Stage top bar, update `chromeViews.test.ts:604`, and never mention `jiwa-hero-eyebrow` anywhere in `emptyPresetView.ts`.
3. **Chunk Isolation Without Editing `vite.config.ts` (`+0 B` on `index-*.js`):**
   - *Finding:* `web/vite.config.ts` is outside Allowed Paths and `MODALS_RE` only matches `emptyPresetView`. Because `emptyPresetView.ts` is imported exclusively via dynamic `import("./emptyPresetView")` in `lazyStudioPanels.ts`, importing `HeroAudioVisualizer` *only* from `emptyPresetView.ts` keeps it out of `index-*.js`.
   - *Guard:* Never import `heroAudioVisualizer.ts` from `editorShell.ts`, `lazyStudioPanels.ts`, or `main.ts`; verify `web/dist/assets/index-*.js` stays `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` chunks) after `npm --prefix web run build`.
4. **jsdom Null-Canvas/API Guards + Headless Chromium Zero-FFT Fallback:**
   - *Finding:* `chromeViews.test.ts` runs in `jsdom` where `canvas.getContext("2d")`, `window.matchMedia`, and `ResizeObserver` may be missing/null and `getBoundingClientRect()` returns `0×0`. In headless Chromium, `AnalyserNode` can return all-zero FFT bins even while `playing === true`.
   - *Guard:* Guard `getContext("2d")`, `matchMedia`, and `ResizeObserver` defensively without throwing; when `playing === true`, always set `data-viz-active="live"` and fall back to a deterministic subtle live-envelope only if sampled FFT energy is `0` (or `sampleAudioFrame` returns `null`).
5. **Dynamic `sampleRate / fftSize` 4-Band Choral FFT Math & Zero Per-Frame Allocations:**
   - *Finding:* Epic 1's `HeroAudioSpectrumFrame` returns `{ frequencyData, timeDomainData, sampleRate, fftSize }`. Hardcoding 44.1 kHz bin indices drifts ~9% on 48 kHz devices, and allocating `Uint8Array`s inside `rAF` causes GC churn.
   - *Guard:* Compute band bin ranges from `frame.sampleRate` and `frame.fftSize` (`Math.round(hz * fftSize / sampleRate)` clamped to `[0, frequencyData.length - 1]`) and reuse pre-allocated buffers (or read the frame's pre-allocated buffers) with zero per-frame allocations.
6. **Visibility Pause/Resume & Oracle Reduced-Motion Regex Anchoring:**
   - *Finding:* `EmptyPresetView` initializes with `this.root.hidden = true` and toggles visibility in `render(snap)`. Also, `goal-harmonic-flow-hero-oracle.sh` uses a non-global `re.search` on the **first** `@media (prefers-reduced-motion: reduce) { ... \n}` block in `editor.css` to check for `jiwa-flow-`.
   - *Guard:* Start `HeroAudioVisualizer` paused while hidden, call `setVisible(visible)` in `EmptyPresetView.render(snap)`, pause on `document.hidden` via `visibilitychange`, and keep all reduced-motion CSS rules inside the single existing `@media (prefers-reduced-motion: reduce)` block in `editor.css`.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (Vertical Epic 2):**
- `web/src/editor/adapters/heroAudioVisualizer.ts`
- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`

**Explicitly Out of Scope (Deferred to Vertical Epic 3 or Forbidden):**
- Updating `web/e2e/studio-home-landing.spec.ts` for new `hero-get-started-btn` and `hero-audio-viz` Playwright assertions (Epic 3).
- Any edits to `web/src/playback/**`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `web/vite.config.ts`, `pkg/core/**`, `docs/ontology.cue`, `web/package.json`, `web/package-lock.json`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.

---

## Acceptance & Verification

- **AC-1 (Archival Audio Visualizer Canvas):** `web/src/editor/adapters/heroAudioVisualizer.ts` implements `HeroAudioVisualizer` with a DPR-scaled transparent `<canvas data-testid="hero-audio-viz">`, `data-viz-active` states (`"ambient"`, `"live"`, `"reduced"`), live 4-band SATB FFT extraction using dynamic `sampleRate`/`fftSize` (with deterministic zero-buffer headless fallback) driving 4 chromatic Inkqualizer ribbons plus a 32-tick polar Audio Ring halo around the `(AST)` hub, spotlight alpha weighting (`~0.78` active / `~0.10` dimmed), dynamic CSS token reading across all 3 studio moods (`indigo`, `lilac`, `pop`), `rAF` pause when `document.hidden` or view is hidden, and zero `rAF` loop under `prefers-reduced-motion: reduce` (single crisp static contour refreshed on resize/spotlight).
- **AC-2 (Product-First Hero & Acoustic Stage Integration):** `web/src/editor/adapters/emptyPresetView.ts` renders the product-first `<h1>` (`"Choral & ensemble notation, alive in your browser."`) and musician + local MCP agent subtitle, removes `.jiwa-hero-eyebrow` completely, renders equal-height primary `[data-testid="hero-get-started-btn"]` (`"Get Started"` → `SelectPreset: "satb-choir"`) and secondary `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"` → `LoadDemoRequested`) CTAs, integrates `▶ Audition` + `"Ode to Joy"` + `"Ludwig van Beethoven"` + `"16 bars · SATB · D Major"` + `.jiwa-hero-waveform` + `S/A/T/B` spotlight buttons into the Acoustic Stage top bar, mounts `HeroAudioVisualizer` behind `hero-voice-flow-svg`, adds optional `sampleAudioFrame` to `HeroAuditionCallbacks` while preserving 1-arg constructor compatibility, and pauses/resumes the visualizer on `render(snap)` visibility changes.
- **AC-3 (Full-Viewport Hero & Canvas CSS):** `web/src/styles/editor.css` styles the centered full-viewport hero layout pushing the 3 Start Cards below the initial desktop fold, `>= 44px` dual CTAs and mobile touch targets, canvas underlay positioning for `[data-testid="hero-audio-viz"]` / `.jiwa-hero-viz`, zero horizontal overflow at `1280×800` and `390×844`, and preserves all `.jiwa-flow-*` keyframes, spotlight dimming, and `@media (prefers-reduced-motion: reduce)` guards.
- **AC-4 (Unit Test Coverage):** `web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts` and updated `web/src/editor/adapters/__tests__/chromeViews.test.ts` cover `ambient`/`live`/`reduced` states, 4-band FFT + zero-buffer fallback, spotlight contrast, `document.hidden` and view-hidden `rAF` pausing, product-first headline/subtitle, `Get Started` & `Try Ode to Joy` dispatches, and zero `.jiwa-hero-eyebrow`.
- **AC-5 (Deterministic Gates & Oracle Progress):** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass with `web/src/editor/domain/ports.ts` unchanged (`15` interfaces), `>= 4` JS chunks, `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped, and `./scripts/goal-product-hero-audio-viz-oracle.sh` passes checks 1–5 (`BIZWF_ORACLE_METRIC=71.43`).

---

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters/__tests__/**`, `web/src/playback/__tests__/**`, `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/__tests__/**`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Nominated Research Council Experts

`nominated_personas: [canvas-dsp-visualizer-architect, archival-hero-css-and-a11y-engineer, studio-home-regression-auditor]`

1. **`canvas-dsp-visualizer-architect`**: Audits `HeroAudioVisualizer` DPR scaling, 4-band choral FFT frequency mapping (`sampleRate / fftSize`), headless zero-buffer fallback, 32-tick polar `(AST)` hub ring + 4 SATB Inkqualizer ribbon geometry, spotlight alpha weighting (`~0.78` / `~0.10`), zero per-frame allocations, and `rAF` lifecycle cleanup.
2. **`archival-hero-css-and-a11y-engineer`**: Audits full-viewport Figma/Composio hero rhythm, `Newsreader` + `Plus Jakarta Sans` hierarchy, `>= 44px` dual CTAs and mobile touch targets, `.jiwa-hero-stage-canvas` underlay stacking across `indigo`/`lilac`/`pop` moods, and `prefers-reduced-motion: reduce` parity.
3. **`studio-home-regression-auditor`**: Audits `emptyPresetView.ts`, `chromeViews.test.ts`, and `heroAudioVisualizer.test.ts` against all three frozen goal oracles (`goal-product-hero-audio-viz-oracle.sh`, `goal-studio-home-oracle.sh`, `goal-harmonic-flow-hero-oracle.sh`), `ports.ts` (`15` interfaces), and cold-boot `index-*.js` bundle budgets.
