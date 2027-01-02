# 05b. Implementation Task DAG — `core` (`product-first-hero-and-archival-audio-visualizer`)

> **Epic:** `product-first-hero-and-archival-audio-visualizer` (`jiwa` — Goal: `studio-home-product-hero-and-audio-viz`, `--type fast`, Vertical Epic 2)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope (5 files):** `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`  
> **Forbidden & Protected Paths (Zero-Touch Proof Gate):** `pkg/core/**`, `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/main.ts`, `web/vite.config.ts`, `web/src/playback/**`, `web/e2e/studio-home-landing.spec.ts` (deferred to Epic 3), `web/package.json`, `web/package-lock.json`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-*.sh`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`PHAV-01`** | `HeroAudioVisualizer` Archival Canvas Adapter & DSP Unit Suite | `[]` | Create `web/src/editor/adapters/heroAudioVisualizer.ts` (`<= 500 LOC`) implementing DPR-scaled `<canvas class="jiwa-hero-viz" data-testid="hero-audio-viz" aria-hidden="true">` with `data-viz-active="ambient"\|"live"\|"reduced"`, dynamic `sampleRate / fftSize` 4-band SATB FFT extraction + headless zero-buffer fallback, 4 SATB *Inkqualizer* ribbons aligned to `hero-voice-flow-svg` (`36/264..216/264`) + 32-tick polar `(AST)` hub ring (`52/600, 128/264`), spotlight alpha weighting (`~0.78` vs `~0.10`), live CSS mood token resolution (`indigo`/`lilac`/`pop`), zero per-frame allocations, `document.hidden` / view-hidden `rAF` gating, zero `rAF` under `prefers-reduced-motion: reduce`, and comprehensive Vitest coverage in `heroAudioVisualizer.test.ts`. |
| **`PHAV-02`** | Product-First Studio Home Hero, Dual CTAs & Visualizer Integration | `["PHAV-01"]` | Refactor `web/src/editor/adapters/emptyPresetView.ts` (`<= 500 LOC`) to lead with product-first `<h1>` (*"Choral & ensemble notation, alive in your browser."*) + musician/local MCP agent subtitle, equal-height primary **`Get Started`** (`hero-get-started-btn` → `SelectPreset: "satb-choir"`) and secondary **`Try Ode to Joy`** (`hero-open-score-btn` → `LoadDemoRequested`) CTAs, integrated Acoustic Stage top bar (`▶ Audition`, `"Ode to Joy"`, `"Ludwig van Beethoven"`, `"16 bars · SATB · D Major"`, `.jiwa-hero-waveform`, `S/A/T/B` pills), `.jiwa-hero-stage-canvas` wrapping `[visualizer.canvas, flowSvg]`, optional `sampleAudioFrame` on `HeroAuditionCallbacks` (1-arg constructor preserved), visibility pause/resume in `render(snap)`, zero `"jiwa-hero-eyebrow"` string anywhere in file, and updated unit tests in `chromeViews.test.ts`. |
| **`PHAV-03`** | Full-Viewport Archival Hero Rhythm, Dual-CTA & Canvas Underlay CSS | `["PHAV-02"]` | Update `web/src/styles/editor.css` to center `.jiwa-hero` with full-viewport desktop `min-height` pushing `.jiwa-studio-home-grid` cleanly below the desktop fold, style `Newsreader` `clamp(34px, 4.2vw, 52px)` `<h1>`, `15px` `max-width: 58ch` subtitle, equal-height `>= 44px` primary/secondary `.jiwa-hero-cta` buttons, compact Acoustic Stage top bar, `.jiwa-hero-stage-canvas` + `.jiwa-hero-viz` (`[data-testid="hero-audio-viz"]`) underlay behind `.jiwa-hero-preview-svg`, zero horizontal overflow at `1280×800` and `390×844`, `>= 44px` mobile touch targets, and preserve all `.jiwa-flow-*` keyframes, spotlight rules, and the single existing `@media (prefers-reduced-motion: reduce)` block. |
| **`PHAV-04`** | Deterministic Gates, Bundle Budget, E2E Non-Regression & Oracle Check | `["PHAV-03"]` | Verify `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`ports.ts` at `15` interfaces, `>= 4` JS chunks, `index-*.js <= 160 KB` raw / `<= 60 KB` gz), `bizwf ontology check`, `./scripts/goal-product-hero-audio-viz-oracle.sh` passing checks 1–5 (`BIZWF_ORACLE_METRIC=71.43`), existing `e2e/studio-home-landing.spec.ts` passing with zero regression, and strict Charter Path Guardrail diff audit. |

```mermaid
flowchart LR
  PHAV01["PHAV-01: HeroAudioVisualizer Canvas + DSP Unit Tests"]
  PHAV02["PHAV-02: Product-First EmptyPresetView + Dual CTAs + chromeViews Tests"]
  PHAV03["PHAV-03: Full-Viewport Hero, Dual CTA & Canvas Underlay CSS"]
  PHAV04["PHAV-04: Build, Bundle Budget, E2E Non-Regression & 5/7 Oracle Gate"]

  PHAV01 --> PHAV02 --> PHAV03 --> PHAV04
```

---

## 2. Architectural & Coding-Ontology Invariants (Hard Constraints)

1. **Zero Core, Port, Playback, Shell, or Dependency Drift (`docs/ontology.cue` + Charter Proof Gate):**
   - Do NOT edit `pkg/core/**`, `web/src/editor/domain/ports.ts` (must remain at exactly `15` `export interface` declarations), `web/src/playback/**`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/main.ts`, `web/vite.config.ts`, `web/e2e/studio-home-landing.spec.ts`, `web/package.json`, `web/package-lock.json`, or `docs/ontology.cue`.
   - `web_editor` must NEVER import from `web_playback` (`docs/ontology.cue` boundary: `web_editor.allowed_imports: ["web_contracts"]`). Use `import type { HeroAudioSpectrumFrame } from "./heroAuditionController"` (type-only import, zero runtime cycle).
   - Import `HeroAudioVisualizer` **only** from `emptyPresetView.ts` (which is already dynamically loaded via `lazyStudioPanels.ts` into the lazy `modals` chunk), guaranteeing **`+0 B`** added to `web/dist/assets/index-*.js` (`<= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` split chunks) and zero `modals-` chunk load on `#s=1...` shared rehearsal links.
2. **Oracle Substring & Single Reduced-Motion Block Anchors:**
   - `scripts/goal-product-hero-audio-viz-oracle.sh` runs raw substring checks:
     - `emptyPresetView.ts`: MUST contain `"hero-get-started-btn"`, `"Get Started"`, `"Try Ode to Joy"`, `"MCP"`, `"agent"` (case-insensitive), `"HeroAudioVisualizer"`, and `"Choral & ensemble notation, alive in your browser."`; MUST NOT contain `"jiwa-hero-eyebrow"` anywhere (not even in a comment!).
     - `heroAudioVisualizer.ts`: MUST contain `"data-viz-active"`, `"prefers-reduced-motion"`, `"requestAnimationFrame"`, `"hidden"`, and `"hero-audio-viz"`.
     - `editor.css`: MUST contain `"jiwa-hero-viz"` (or `"hero-audio-viz"`), `"jiwa-hero-cta"`, and `"min-height"`.
   - `scripts/goal-harmonic-flow-hero-oracle.sh` matches the **first** `@media (prefers-reduced-motion: reduce) { ... \n}` block in `web/src/styles/editor.css` and asserts `"jiwa-flow-"` is inside it. Keep a **single** `@media (prefers-reduced-motion: reduce)` block at the bottom of `editor.css`.
3. **Prior Studio Home & Harmonic Voice-Flow Contract Preservation:**
   - Preserve 1-arg `new EmptyPresetView(dispatch)` compatibility (safe no-op when `audition` or `audition.sampleAudioFrame` is omitted).
   - Preserve every selector and copy contract asserted by `goal-studio-home-oracle.sh`, `goal-harmonic-flow-hero-oracle.sh`, and existing `web/e2e/studio-home-landing.spec.ts`: `[data-testid="studio-home"]`, `.jiwa-empty-picker`, `[data-testid="hero-preview-card"]`, `[data-testid="hero-voice-flow-svg"]` (`data-playing`, `data-spotlight`, 4 `.jiwa-flow-conduit`, 4 `.jiwa-flow-pulse`, 4 `.jiwa-flow-staff`, `.jiwa-flow-playhead`, 32 `.jiwa-flow-ripple`, `.jiwa-flow-hub`), `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, `[data-testid="hero-audition-soprano|alto|tenor|bass"]`, `[data-testid="hero-open-score-btn"]`, `.jiwa-hero-preview-title` (`"Ode to Joy"`), `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `"Ludwig van Beethoven"`, zero `"Abide With Me"` / `"W. H. Monk"`, and all 3 bottom cards (`studio-home-templates` with exact 6 labels, `studio-home-import`, `studio-home-agent` with `hero-connect-agent-btn`).
4. **Craft & Complexity Guardrails (`coding-ontology/v1`):**
   - Keep both `heroAudioVisualizer.ts <= 500 LOC` and `emptyPresetView.ts <= 500 LOC` (currently 489 LOC — extract focused helpers so `emptyPresetView.ts` stays comfortably under 500 LOC!).
   - Keep every function/method `<= 50 LOC`, `nesting <= 3`, `params <= 4`, flat early returns, and zero per-frame heap allocations inside the canvas `rAF` draw loop.
   - Guard browser APIs defensively (`getContext("2d")`, `window.matchMedia`, `ResizeObserver`, `MutationObserver`) so jsdom unit tests and headless browsers never throw.

---

## 3. Detailed Vertical Tasks

### `PHAV-01` — `HeroAudioVisualizer` Archival Canvas Adapter & DSP Unit Suite
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/heroAudioVisualizer.ts` (new)
  - `web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts` (new)
- **Implementation Requirements:**
  1. **Public Types & Pure DSP Helpers (`web/src/editor/adapters/heroAudioVisualizer.ts`):**
     - Import `type { HeroAudioSpectrumFrame } from "./heroAuditionController"` and `type { HeroVoiceRole } from "./emptyPresetView"` (type-only imports).
     - Export `type HeroVizActiveMode = "ambient" | "live" | "reduced"`.
     - Export `interface HeroVisualizerPalette { readonly soprano: string; readonly alto: string; readonly tenor: string; readonly bass: string; readonly ink: string }`.
     - Export `interface HeroAudioVisualizerOptions`:
       ```ts
       export interface HeroAudioVisualizerOptions {
         readonly sampleAudioFrame?: (
           freqOut?: Uint8Array,
           waveOut?: Uint8Array,
         ) => HeroAudioSpectrumFrame | null;
       }
       ```
     - Define declarative `CHORAL_BANDS` in `[soprano, alto, tenor, bass]` lane order matching `hero-voice-flow-svg` Y centers (`36/264`, `96/264`, `156/264`, `216/264`):
       - `soprano`: `330–1800 Hz`, `yRatio: 36 / 264`, `phase: 0.0`
       - `alto`: `220–880 Hz`, `yRatio: 96 / 264`, `phase: 1.45`
       - `tenor`: `140–520 Hz`, `yRatio: 156 / 264`, `phase: 2.9`
       - `bass`: `80–260 Hz`, `yRatio: 216 / 264`, `phase: 4.35`
     - Export pure helper `extractChoralBandEnergies(frame: HeroAudioSpectrumFrame, out: Float32Array): boolean`:
       - Computes `startBin = clamp(Math.round((minHz * fftSize) / sampleRate), 0, maxBin)` and `endBin = clamp(Math.round((maxHz * fftSize) / sampleRate), startBin, maxBin)` using `frame.sampleRate` and `frame.fftSize` (fallback safe guards if invalid/empty).
       - Averages `frame.frequencyData[b] / 255` over `[startBin, endBin]` for each of the 4 bands, writes `[soprano, alto, tenor, bass]` clamped to `[0, 1]` into `out`, and returns `true` iff any sampled bin in `frequencyData` was `> 0` (so headless zero-buffer Chromium sessions cleanly detect silence).
     - Export pure helper `computeSyntheticBandEnergies(timeSec: number, liveFallback: boolean, out: Float32Array): void`:
       - Produces gentle low-amplitude breathing waves (`~0.08–0.18`) in `"ambient"` mode or a subtle deterministic 120 BPM musical envelope (`~0.24–0.58`) when `liveFallback === true` (headless zero-buffer fallback only).
     - Export pure helper `resolveSpotlightStyle(role: HeroVoiceRole, spotlight: HeroVoiceRole | null, playing: boolean): { readonly alpha: number; readonly lineWidth: number }`:
       - When `spotlight === role`: `{ alpha: 0.78, lineWidth: playing ? 2.6 : 2.2 }`.
       - When `spotlight !== null && spotlight !== role`: `{ alpha: 0.1, lineWidth: 1.1 }`.
       - When `spotlight === null`: `{ alpha: playing ? 0.52 : 0.34, lineWidth: playing ? 1.9 : 1.4 }`.
  2. **`HeroAudioVisualizer` Class (Zero-Alloc Render Loop & Lifecycle):**
     - Owns `public readonly canvas: HTMLCanvasElement` configured with `className = "jiwa-hero-viz"`, `dataset.testid = "hero-audio-viz"`, `aria-hidden = "true"`, and initial `data-viz-active` set to `"reduced"` if `prefers-reduced-motion: reduce` else `"ambient"`.
     - Pre-allocates reusable typed buffers on construction (`freqBuf = new Uint8Array(new ArrayBuffer(128))`, `waveBuf = new Uint8Array(new ArrayBuffer(256))`, `rawBands = new Float32Array(4)`, `smoothBands = new Float32Array(4)`), guaranteeing zero per-frame allocations in the draw loop.
     - Dynamically resolves palette tokens (`--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`, `--ink-primary`) from `getComputedStyle(document.documentElement)` (with archival fallback values if empty in jsdom), refreshing whenever `document.documentElement`'s `data-theme` attribute mutates (`MutationObserver` guarded if unavailable) or on `setVisible(true)` / `updateState(...)`.
     - **Public Surface (`<= 4` methods + `canvas`):**
       - `setVisible(visible: boolean): void` — starts/pauses `rAF` (or paints single static frame when reduced-motion is active).
       - `updateState(playing: boolean, spotlight: HeroVoiceRole | null): void` — updates `data-viz-active` (`"reduced"` | `"live"` | `"ambient"`), refreshes static contour in reduced-motion mode, and syncs `rAF` gate.
       - `resize(): void` — measures canvas CSS box (fallback `600×264` when `0×0`), scales backing store by `dpr = Math.min(window.devicePixelRatio || 1, 2)`, applies `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`, and repaints static contour if reduced-motion.
       - `dispose(): void` — cancels `rAF`, disconnects `ResizeObserver` / `MutationObserver`, removes `visibilitychange` and `matchMedia` listeners, marks disposed.
     - **Canvas Drawing (`drawFrame` split into focused helpers `<= 50 LOC`):**
       - Clears transparent backing rect (`ctx.clearRect(0, 0, cssW, cssH)` — never fills opaque background).
       - Draws **32-tick polar Audio Ring** centered on `(AST)` hub `(cx = (52 / 600) * cssW, cy = (128 / 264) * cssH)` with inner radius `(24 / 264) * cssH` and subtle radial ticks extending proportionally to overall / harmonic band energy (`--ink-primary` + active spotlight voice tint, restrained opacity).
       - Draws **4 SATB Inkqualizer ribbons** at `y = band.yRatio * cssH` spanning `x ∈ [(208 / 600) * cssW, (582 / 600) * cssW]` using smooth cubic/quadratic harmonic waveforms modulated by `smoothBands[i]` (and subtle `timeDomainData` micro-contour when live signal is non-zero), colored by live mood token and alpha/width from `resolveSpotlightStyle(...)`.
     - **Strict Power & Reduced-Motion Invariants:**
       - Starts with `visible = false` (zero `rAF` scheduled at construction before Studio Home is shown).
       - `shouldRunLoop()` returns `this.visible && !this.disposed && !this.reducedMotion && !isDocumentHidden()`.
       - Listens to `document.addEventListener("visibilitychange", ...)` so switching tabs (`document.hidden === true`) cancels `rAF` immediately and returning resumes `rAF` only when `visible && !reducedMotion`.
       - When `prefers-reduced-motion: reduce` matches: sets `data-viz-active="reduced"`, NEVER schedules `requestAnimationFrame`, and paints one crisp static harmonic equilibrium contour refreshed on `resize()` and `updateState(...)`.
  3. **Comprehensive Unit Tests (`web/src/editor/adapters/__tests__/heroAudioVisualizer.test.ts` with `// @vitest-environment jsdom`):**
     - `extractChoralBandEnergies`: verifies dynamic `sampleRate / fftSize` mapping at both `44100 Hz` (`fftSize=256`) and `48000 Hz` (`fftSize=512`) isolating Bass vs. Soprano energy accurately, and verifies all-zero `Uint8Array` returns `false` (triggering headless fallback).
     - `data-viz-active` state transitions: `"ambient"` idle → `"live"` playing → `"ambient"` stopped; `"reduced"` locked under `prefers-reduced-motion: reduce` even when playing.
     - Zero-buffer headless fallback: when `playing === true` and `sampleAudioFrame` returns all-zero buffers (or `null`), visualizer stays `data-viz-active="live"` and still strokes canvas paths without throwing.
     - Spotlight contrast: verifies `resolveSpotlightStyle` and mocked 2D context `globalAlpha` / `lineWidth` apply `~0.78` on active voice and `~0.10` on dimmed voices.
     - Mood token resolution: verifies setting CSS custom properties on `document.documentElement` updates ribbon stroke styles across `indigo`, `lilac`, and `pop`.
     - Power & lifecycle: verifies `setVisible(false)` and `document.hidden = true` (`visibilitychange`) cancel `rAF`, `setVisible(true)` / `document.hidden = false` resume `rAF`, `prefers-reduced-motion: reduce` invokes `requestAnimationFrame` `0` times while still drawing a static contour on resize/spotlight, and `dispose()` removes all listeners and stops scheduling.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/adapters/heroAudioVisualizer.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/adapters/__tests__/heroAudioVisualizer.test.ts
  ```
- **`done_when`:** `heroAudioVisualizer.ts <= 500 LOC`, all DSP/lifecycle/reduced-motion/spotlight/mood unit tests in `heroAudioVisualizer.test.ts` pass, and TypeScript typecheck passes cleanly.

---

### `PHAV-02` — Product-First Studio Home Hero, Dual CTAs & Visualizer Integration
- **`deps`:** `["PHAV-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/emptyPresetView.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- **Implementation Requirements:**
  1. **Extend `HeroAuditionCallbacks` (Backward-Compatible):**
     - Add `import type { HeroAudioSpectrumFrame } from "./heroAuditionController";` and `import { HeroAudioVisualizer } from "./heroAudioVisualizer";`.
     - Add optional method to `HeroAuditionCallbacks`:
       ```ts
       sampleAudioFrame?(
         freqOut?: Uint8Array,
         waveOut?: Uint8Array,
       ): HeroAudioSpectrumFrame | null;
       ```
     - Note: `HeroAuditionController` already implements `sampleAudioFrame(freqOut?, waveOut?)`, so `lazyStudioPanels.ts` and `heroAuditionController.ts` require **zero edits**!
     - Keep 1-arg `new EmptyPresetView(dispatch)` completely safe (pass no sampler to `HeroAudioVisualizer`, leaving it in `"ambient"` / `"reduced"` mode cleanly).
  2. **Centered Product-First Hero & Dual Equal-Height CTAs (`web/src/editor/adapters/emptyPresetView.ts`):**
     - Structure `.jiwa-hero` as a centered vertical composition:
       - **Hero Header Block (`.jiwa-hero-header`):**
         - `h1.jiwa-hero-title`: `"Choral & ensemble notation, alive in your browser."`
         - `p.jiwa-hero-subtitle`: `"Arrange, spotlight SATB voices, and rehearse offline — built for musicians and local AI agents (MCP)."`
         - **Dual CTA Row (`.jiwa-hero-primary-actions`):**
           - Primary CTA: `<button type="button" class="jiwa-btn jiwa-hero-cta jiwa-hero-cta--primary" data-testid="hero-get-started-btn">Get Started</button>` → dispatches `{ type: "SelectPreset", preset: "satb-choir" }`.
           - Secondary CTA: `<button type="button" class="jiwa-btn jiwa-hero-cta jiwa-hero-cta--secondary" data-testid="hero-open-score-btn">Try Ode to Joy</button>` → dispatches `{ type: "LoadDemoRequested" }`.
       - **CRITICAL ORACLE GUARD:** Do NOT include the substring `"jiwa-hero-eyebrow"` anywhere in `emptyPresetView.ts` (code or comments), and never include `"Abide With Me"` or `"W. H. Monk"`.
  3. **Integrated Archival Acoustic Stage (`[data-testid="hero-preview-card"]`):**
     - Top bar (`.jiwa-hero-preview-header` / `.jiwa-hero-stage-bar`) integrates all audition controls & piece metadata cleanly in one cohesive horizontal bar (wrapping gracefully on mobile):
       - Left cluster: compact outlined `▶ Audition` button (`[data-testid="hero-play-btn"]`) + piece title stack containing `.jiwa-hero-preview-title` (`"Ode to Joy"`) and `.jiwa-hero-preview-meta` (`"Ludwig van Beethoven · 16 bars · SATB · D Major"` — contains `"Ludwig van Beethoven"` AND `"16 bars · SATB · D Major"`!).
       - Right cluster: `.jiwa-hero-waveform` (`[data-testid="hero-waveform"]`, 12 `.jiwa-hero-wave-bar` spans) + `.jiwa-hero-voice-row` (`S`, `A`, `T`, `B` buttons `[data-testid="hero-audition-soprano|alto|tenor|bass"]`).
     - Stage Canvas Wrapper (`.jiwa-hero-stage-canvas`):
       - Contains `[this.visualizer.canvas, this.flowSvg]` so `<canvas data-testid="hero-audio-viz">` sits directly behind `[data-testid="hero-voice-flow-svg"]` with exact `600:264` coordinate alignment and zero interference with `.jiwa-flow-staff` / `.jiwa-flow-conduit` clicks.
     - Keep `.jiwa-hero-legend` and the 3 bottom Start Cards (`studio-home-templates` with exact 6 labels, `studio-home-import`, `studio-home-agent` with `hero-connect-agent-btn`) intact below `.jiwa-hero`.
  4. **Visualizer Lifecycle & LOC Budget (`<= 500 LOC`):**
     - Instantiate `this.visualizer = new HeroAudioVisualizer({ sampleAudioFrame: audition?.sampleAudioFrame ? (f, w) => audition.sampleAudioFrame!(f, w) : undefined })`.
     - In `render(snap)`: compute `visible = snap.substate === "EmptyPresetPicker"`, set `this.root.hidden = !visible`, call `this.visualizer.setVisible(visible)`, and when `!visible` call `this.audition?.stop()`.
     - In `syncAuditionUi(state)`: sync `this.visualizer.updateState(state.playing, state.spotlight)` alongside `this.flowSvg` attributes, wave bars, and voice buttons.
     - Add `public dispose(): void { this.visualizer.dispose(); }` for clean teardown.
     - Extract compact helpers (`buildStartCardsGrid(dispatch)`, `buildStageBar(...)`) so `web/src/editor/adapters/emptyPresetView.ts` stays **`<= 500 LOC`** and every function stays `<= 50 LOC`.
  5. **Update `web/src/editor/adapters/__tests__/chromeViews.test.ts`:**
     - Update the existing `Wave 2` assertion on `[data-testid="hero-open-score-btn"]` text from `"Open Demo: Ode to Joy"` to `"Try Ode to Joy"`, and check `.jiwa-hero-preview-meta` contains `"16 bars · SATB · D Major"` (and `"Ludwig van Beethoven"`).
     - Add focused test assertions (e.g., `PHAV-02`) verifying:
       - `h1.jiwa-hero-title` renders `"Choral & ensemble notation, alive in your browser."` and `.jiwa-hero-subtitle` mentions musicians and local MCP agents.
       - Zero `.jiwa-hero-eyebrow` element exists.
       - Clicking `[data-testid="hero-get-started-btn"]` (`"Get Started"`) dispatches `{ type: "SelectPreset", preset: "satb-choir" }`.
       - Clicking `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`) dispatches `{ type: "LoadDemoRequested" }`.
       - `<canvas data-testid="hero-audio-viz">` is mounted inside `.jiwa-hero-stage-canvas` before `hero-voice-flow-svg`, switches `data-viz-active` from `"ambient"` to `"live"` on audition play and back to `"ambient"` on stop, and preserves 1-arg `new EmptyPresetView(dispatch)` safety.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/adapters/emptyPresetView.ts)" -le 500 && \
  test "$(grep -c 'jiwa-hero-eyebrow' web/src/editor/adapters/emptyPresetView.ts)" -eq 0 && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts src/editor/adapters/__tests__/heroAudioVisualizer.test.ts
  ```
- **`done_when`:** `emptyPresetView.ts <= 500 LOC`, zero `"jiwa-hero-eyebrow"` occurrences, product-first copy + dual CTAs + `HeroAudioVisualizer` mount wired, and typecheck + both Vitest suites pass cleanly.

---

### `PHAV-03` — Full-Viewport Archival Hero Rhythm, Dual-CTA & Canvas Underlay CSS
- **`deps`:** `["PHAV-02"]`
- **`blast_radius`:** `web/src/styles/editor.css`
- **Implementation Requirements:**
  1. **Centered Full-Viewport Product-First Hero Layout (Desktop):**
     - Reshape `.jiwa-hero` from a 2-column split into a centered vertical showcase column (`display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-5); min-height: calc(100vh - var(--header-height) - var(--space-8)); text-align: center; background: transparent; border: 0; border-radius: 0; box-shadow: none;`) so the hero + Archival Acoustic Stage claim the initial desktop viewport (`1280×800` / `1440×900`) cleanly and push `.jiwa-studio-home-grid` (the 3 Start Cards) below the desktop fold.
     - Style `.jiwa-hero-header` (`display: flex; flex-direction: column; align-items: center; gap: var(--space-3); max-width: 780px; width: 100%;`).
     - Style `.jiwa-hero-title` with `font-family: var(--font-display); font-size: clamp(34px, 4.2vw, 52px); line-height: 1.06; letter-spacing: -0.02em; font-weight: 400; color: var(--ink-primary);`.
     - Style `.jiwa-hero-subtitle` with `font-family: var(--font-sans); font-size: var(--text-lg); line-height: 1.5; max-width: 58ch; color: var(--text-muted);`.
  2. **Equal-Height Dual CTAs (`>= 44px`):**
     - Center `.jiwa-hero-primary-actions` (`display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: var(--space-3);`).
     - Style `.jiwa-hero-cta` with `min-height: var(--touch-target-min); padding: var(--space-0) var(--space-5); border-radius: var(--radius-lg); font-weight: 600; display: inline-flex; align-items: center; justify-content: center;`.
     - Primary `.jiwa-hero-cta--primary`: solid `background: var(--accent-cta); color: #FFFFFF; border: 1px solid var(--accent-cta);`.
     - Secondary `.jiwa-hero-cta--secondary`: outlined `background: transparent; color: var(--ink-primary); border: 1px solid var(--border-subtle);` with subtle hover border/tint (`var(--ink-primary)` / `var(--surface-tile)`), identical height (`>= 44px`) to primary.
  3. **Acoustic Stage Top Bar & Canvas Underlay Stacking:**
     - Style `.jiwa-hero-preview-card` to span full centered stage width (`width: 100%; max-width: 960px; text-align: left; background: transparent; border: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-3);`).
     - Style `.jiwa-hero-preview-header` as a crisp hairline-bounded Acoustic Stage top bar (`display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); border-top: 1px solid var(--border-hairline); border-bottom: 1px solid var(--border-hairline); padding: var(--space-2) var(--space-0);`).
     - Style `.jiwa-hero-play-btn` as a compact outlined button (`min-height: var(--control-height-md); padding: var(--space-0) var(--space-3); background: transparent; color: var(--ink-primary); border: 1px solid var(--ink-primary); font-weight: 600;`) with active `[aria-pressed="true"]` fill (`background: var(--accent-cta); color: #FFFFFF; border-color: var(--accent-cta);`).
     - Style `.jiwa-hero-stage-canvas` (`position: relative; width: 100%; overflow: hidden;`):
       - `.jiwa-hero-viz`, `[data-testid="hero-audio-viz"]`: `position: absolute; inset: 0; width: 100%; height: 100%; display: block; pointer-events: none; z-index: 0;`
       - `.jiwa-hero-preview-svg`: `position: relative; z-index: 1; width: 100%; height: auto; display: block; max-width: 100%;`
     - Preserve all `.jiwa-flow-*` rules, `@keyframes` (`jiwa-flow-pulse-idle`, `jiwa-flow-pulse-play`, `jiwa-flow-playhead-sweep`, `jiwa-flow-ripple-burst`), `[data-playing="true"]`, and `[data-spotlight]` dimming (`var(--spotlight-dim)`).
  4. **Responsive Mobile (`<= 959px`) & Single Reduced-Motion Block:**
     - Inside `@media (max-width: 959px)`: release full-viewport `min-height` (`min-height: auto;`) so mobile (`390×844`) flows naturally without awkward vertical voids, preserve zero horizontal overflow (`min-width: 0; max-width: 100%;`), and ensure `min-height: var(--touch-target-min)` (`>= 44px`) on `.jiwa-hero-play-btn`, `.jiwa-hero-voice-btn`, `.jiwa-hero-cta`, and `.jiwa-studio-home-action-btn`.
     - Keep the **single existing** `@media (prefers-reduced-motion: reduce)` block at the bottom of `web/src/styles/editor.css` with all `.jiwa-flow-*` selectors intact; do NOT introduce any second `@media (prefers-reduced-motion: reduce)` block earlier in the file.
- **`oracle`:**
  ```bash
  python3 - <<'EOF'
import re
css = open("web/src/styles/editor.css", encoding="utf-8").read()
for tok in ["jiwa-hero-viz", "jiwa-hero-cta", "min-height", ".jiwa-flow-conduit", ".jiwa-flow-pulse", ".jiwa-flow-playhead", ".jiwa-flow-ripple", "@keyframes", "data-spotlight"]:
    assert tok in css, f"missing {tok}"
m = re.search(r"@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*?)\n\}", css)
assert m and "jiwa-flow-" in m.group(1), "missing jiwa-flow-* in first reduced-motion block"
assert len(re.findall(r"@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)", css)) == 1, "duplicate reduced-motion block"
print("CSS oracle checks passed")
EOF
  npm --prefix web run build
  ```
- **`done_when`:** All required CSS tokens, full-viewport hero `min-height`, dual-CTA layout, `.jiwa-hero-stage-canvas` underlay stacking, mobile touch targets, and single reduced-motion block pass validation and `npm --prefix web run build` succeeds.

---

### `PHAV-04` — Deterministic Gates, Bundle Budget, E2E Non-Regression & Oracle Check
- **`deps`:** `["PHAV-03"]`
- **`blast_radius`:** Verification-only (zero source edits; proves all 5 non-E2E checks of `goal-product-hero-audio-viz-oracle.sh`, zero regression on existing `studio-home-landing.spec.ts`, `docs/ontology.cue`, `AGENTS.md`, and Charter Path Guardrails).
- **Implementation Requirements:**
  1. Run Go Core tests (`go test -race -count=1 ./pkg/core/...`), Web typecheck (`npm --prefix web run typecheck`), full Vitest suite (`npm --prefix web run test`), and production Vite build (`npm --prefix web run build`).
  2. Run `./scripts/goal-product-hero-audio-viz-oracle.sh` (expected exit `1` until Epic 3 adds E2E assertions) and verify checks 1–5 all report `[PASS]` with **`BIZWF_ORACLE_METRIC=71.43`** (only checks 6 & 7 deferred to Epic 3 report `[FAIL]`).
  3. Run existing Playwright suite (`npx --prefix web playwright test e2e/studio-home-landing.spec.ts --reporter=list`) against the fresh build to prove zero regression across all 7 existing desktop/mobile/audition/shared-link/reduced-motion tests.
  4. Run `bizwf ontology check` and confirm `0` violations, `web/src/editor/domain/ports.ts` has exactly `15` `export interface` declarations, `web/dist/assets/*.js >= 4` chunks, and `web/dist/assets/index-*.js <= 160 KB` raw / `<= 60 KB` gzipped.
  5. Audit `git diff --name-only main` to confirm ONLY allowed files (the 5 target files + `docs/epics/product-first-hero-and-archival-audio-visualizer/**`) were modified and zero forbidden/protected files were touched.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  out="$(./scripts/goal-product-hero-audio-viz-oracle.sh || true)" && \
  echo "$out" && \
  echo "$out" | grep -q '^\[PASS\] check:product-first-hero-copy-and-ctas:' && \
  echo "$out" | grep -q '^\[PASS\] check:web-audio-analyser-tap:' && \
  echo "$out" | grep -q '^\[PASS\] check:archival-audio-visualizer-canvas:' && \
  echo "$out" | grep -q '^\[PASS\] check:full-viewport-hero-layout-and-css:' && \
  echo "$out" | grep -q '^\[PASS\] check:ports-ontology-and-bundle-budget:' && \
  echo "$out" | grep -q '^BIZWF_ORACLE_METRIC=71\.43$' && \
  npx --prefix web playwright test e2e/studio-home-landing.spec.ts --reporter=list && \
  test -z "$(git diff --name-only main -- pkg/core web/src/editor/domain/ports.ts web/src/editor/adapters/heroAuditionController.ts web/src/editor/adapters/editorShell.ts web/src/editor/adapters/lazyStudioPanels.ts web/src/playback web/e2e/studio-home-landing.spec.ts web/vite.config.ts web/package.json web/package-lock.json docs/ontology.cue .bizwf scripts)"
  ```
- **`done_when`:** Checks 1–5 of `./scripts/goal-product-hero-audio-viz-oracle.sh` pass (`BIZWF_ORACLE_METRIC=71.43`), all 7 existing tests in `e2e/studio-home-landing.spec.ts` pass with zero regression, `bizwf ontology check` exits `0`, bundle budgets hold, and zero forbidden/protected paths are modified.
