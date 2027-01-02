---
goal_id: studio-home-product-hero-and-audio-viz
repo_slug: edCariadhy/jiwa
max_epics: 3
metric_direction: higher
---

# Studio Home — Product-First Hero (Figma/Composio Rhythm) & Live Archival Audio Visualizer

Pivot `jiwa`'s Studio Home from a demo-title-first split (*"Ode to Joy"* as `<h1>`) to a **Figma + Composio-inspired product-first hero** with a bold musician-first value proposition, equal-height **`Get Started`** + **`Try Ode to Joy`** CTAs, full-viewport breathing room, and a **live Web Audio `AnalyserNode` Archival Acoustic Visualizer** (fusing Speckyboy's *Liquid Audio / Inkqualizer* chromatic ribbons and *Audio Ring / Songs on the Sun* hub halo with `jiwa`'s existing 1→4 SATB flow stage) — with **+0 B on cold-boot `index-*.js`**, zero WebGL, zero CDN, and full `prefers-reduced-motion` parity.

## Locked Product & Visual Decisions

1. **Product-First Headline & Subtitle (bridges conservative musicians + agent builders):**
   - **`<h1>` (`Newsreader` 400, `clamp(34px, 4.2vw, 52px)`, `-0.02em`, zero `.jiwa-hero-eyebrow`):** *"Choral & ensemble notation, alive in your browser."*
   - **Subtitle (`Plus Jakarta Sans` `15px`, `--text-muted`, max `58ch`):** *"Arrange, spotlight SATB voices, and rehearse offline — built for musicians and local AI agents (MCP)."*
2. **Figma/Composio Full-Viewport Hero + Dual CTA:**
   - Hero section (`[data-testid="studio-home"]` header + centered product copy + dual CTA + full-width Archival Acoustic Stage `[data-testid="hero-preview-card"]`) claims the first desktop viewport cleanly; the 3 Start Cards (`New Templates`, `Import Score`, `AI & MCP Agents`) sit cleanly **below the fold** so the hero breathes like Figma/Composio rather than a crowded dashboard.
   - **Primary solid CTA (`[data-testid="hero-get-started-btn"]`, `>= 44px` tall):** **`Get Started`** — 1-click dispatches `{ type: "SelectPreset", preset: "satb-choir" }` to launch straight into a fresh blank SATB canvas (Figma blank-canvas ethos).
   - **Secondary outlined CTA (`[data-testid="hero-open-score-btn"]`, `>= 44px` tall):** **`Try Ode to Joy`** — 1-click dispatches `{ type: "LoadDemoRequested" }`.
   - Compact outlined **`▶ Audition`** (`[data-testid="hero-play-btn"]`) + inline `.jiwa-hero-preview-title` (`"Ode to Joy"`) + `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`) + `"Ludwig van Beethoven"` + `.jiwa-hero-waveform` + **`S` `A` `T` `B`** spotlight pills sit integrated inside the Acoustic Stage top bar so `▶ Audition` never competes visually with **`Get Started`**.
3. **Alive at `t = 0s` → Live `AnalyserNode` Audio Visualizer Takeover:**
   - **Passive Web Audio Tap (`web/src/playback/`):** Attach a read-only side-branch `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) in `PartMixBus` (`sampleSpectrum(freqOut, waveOut): boolean`, cleanly disconnected in `dispose()`, safely skipped if `createAnalyser` is absent in unit mocks), exposed via `WebAudioPlayer.sampleAudioFrame(...)` and optional `HeroAuditionRuntime.sampleAudioFrame` (keeping `web/src/editor/domain/ports.ts` untouched at `15` interfaces).
   - **Archival Canvas Renderer (`web/src/editor/adapters/heroAudioVisualizer.ts`, lazy-bundled in `modals-*.js`):**
     - Transparent DPR-scaled `<canvas data-testid="hero-audio-viz">` directly behind `hero-voice-flow-svg`, dynamically reading `--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`, and `--ink-primary` so all 3 studio moods (`indigo`, `lilac`, `pop`) stay harmonious.
     - **Idle (`t = 0s`, autoplay-safe, `data-viz-active="ambient"`):** Serene, low-amplitude 4-voice SATB chromatic *Inkqualizer* ink ribbons breathe softly behind the 4 staves (automatically pausing `rAF` when `document.hidden` is true or when `EmptyPresetView` is hidden).
     - **Auditioning (`data-viz-active="live"`):** Hands off smoothly to live `AnalyserNode` 4-band choral FFT energy (**Bass** ~80–260 Hz, **Tenor** ~140–520 Hz, **Alto** ~220–880 Hz, **Soprano** ~330–1800 Hz; with deterministic subtle envelope fallback only when headless browsers output all-zero audio buffers) + a restrained 32-tick polar *Audio Ring* resonance halo pulsing around the `(AST)` tuning-fork hub.
     - **Spotlight (`S/A/T/B`):** Spotlighted voice ribbon boosts to `~0.78` alpha + richer stroke width while dimmed voices soften to `~0.10` alpha.
     - **Reduced Motion (`@media (prefers-reduced-motion: reduce)`, `data-viz-active="reduced"`):** Zero `rAF` animation loop; paints one crisp static harmonic equilibrium contour that updates cleanly on resize and spotlight toggle.

## Scope & Paths

- **Allowed:** `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters/__tests__/**`, `web/src/playback/__tests__/**`, `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/__tests__/**`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`, `docs/epics/**`
- **Forbidden (frozen oracles/verify/ontology/core/ports/deps):** `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`
- **Oracle:** `./scripts/goal-product-hero-audio-viz-oracle.sh` (`metric_direction: higher`, 7/7 checks = 100.0%)
- **Verify (live GitHub Pages):** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 3`

## Pass Bar (7/7 Deterministic Checks)

1. `check:product-first-hero-copy-and-ctas` — `emptyPresetView.ts` renders a product-first `<h1>` (not `"Ode to Joy"`, containing choral/ensemble notation positioning), subtitle mentioning musicians and local MCP agents, `[data-testid="hero-get-started-btn"]` (`"Get Started"`, dispatching `SelectPreset: "satb-choir"`), `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`, dispatching `LoadDemoRequested`), and zero `.jiwa-hero-eyebrow`.
2. `check:web-audio-analyser-tap` — `partMixBus.ts` implements passive `AnalyserNode` (`createAnalyser`, `sampleSpectrum`, `dispose` cleanup), `webAudioPlayer.ts` exposes `sampleAudioFrame`, and `heroAuditionController.ts` / `editorShell.ts` wires optional `sampleAudioFrame` without altering `web/src/editor/domain/ports.ts` (`15` interfaces).
3. `check:archival-audio-visualizer-canvas` — `web/src/editor/adapters/heroAudioVisualizer.ts` exists and mounts `<canvas data-testid="hero-audio-viz">` inside `emptyPresetView.ts` with `data-viz-active` states (`ambient` / `live` / `reduced`), 4-voice SATB ink ribbons + polar hub ring, `document.hidden` pause, `prefers-reduced-motion` static fallback, and unit test coverage.
4. `check:full-viewport-hero-layout-and-css` — `web/src/styles/editor.css` styles the centered full-viewport hero, dual CTA bar (`>= 44px`), acoustic stage canvas underlay, and reduced-motion rules with zero WebGL/Three.js/Lottie/GSAP packages in `web/package.json`.
5. `check:ports-ontology-and-bundle-budget` — `ports.ts` stays at `15` interfaces, `docs/ontology.cue` is untouched & valid, `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks).
6. `check:e2e-product-hero-and-get-started` — `web/e2e/studio-home-landing.spec.ts` asserts product-first `<h1>` (`!== "Ode to Joy"`), `[data-testid="hero-get-started-btn"]` visible (`>= 44px` on `390×844`) opening a fresh SATB score in 1 click, zero horizontal overflow at `1280×800` & `390×844`, and zero eager `arrange-`/`agent-`/Verovio chunks on Studio Home.
7. `check:e2e-audio-viz-live-and-reduced-motion` — `web/e2e/studio-home-landing.spec.ts` verifies `[data-testid="hero-audio-viz"]` non-zero bounding box, `data-viz-active="live"` on Audition click, `data-viz-active="reduced"` under `reducedMotion: "reduce"`, zero console/page/HTTP >= 400 errors, AND both `./scripts/goal-studio-home-oracle.sh` and `./scripts/goal-harmonic-flow-hero-oracle.sh` remain `100%` green.
