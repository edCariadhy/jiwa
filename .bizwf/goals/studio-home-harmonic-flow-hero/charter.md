---
goal_id: studio-home-harmonic-flow-hero
repo_slug: edCariadhy/jiwa
max_epics: 3
metric_direction: higher
---

# Studio Home — Animated "Harmonic Voice-Flow Stage" Landing Experience

Transform `jiwa`'s Studio Home landing hero from triple-nested static cards into an **unboxed, living architectural choral stage** inspired by the motion discipline of `openrouter.ai` — translating its floating typography, hairline geometry, 1→4 cubic Bezier signal fan, traveling chromatic pulses, and node burst ripples authentically into a choral & ensemble notation studio using **pure inline SVG + GPU CSS** (`+0 B` on cold-boot `index-*.js`, zero WebGL, zero CDN, full `prefers-reduced-motion`).

## Design & Architectural Direction (Concept A — Harmonic Voice-Flow Stage)

1. **De-Boxed Archival Hero Composition:**
   - Remove the triple-nested card chrome (outer hero border box → inner grey audition box → duplicated right preview box) and the ALL-CAPS eyebrow pill.
   - Float crisp `Newsreader` display typography (`clamp(36px, 4vw, 52px)`) and an integrated borderless audition bar (`▶ Audition` + `S A T B` + `"Open Demo: Ode to Joy"` CTA) directly on the archival `#FCFCFA` studio ground across all 3 moods (`indigo`, `lilac`, `pop`).
   - Keep `.jiwa-hero-preview-title` (`"Ode to Joy"`), `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `"Ludwig van Beethoven"`, and all existing Studio Home cards and `data-testid`s 100% backward compatible.
2. **Unified Pure-SVG 1→4 SATB Voice-Flow Stage (`[data-testid="hero-voice-flow-svg"]`):**
   - **Left Convergence Hub:** Central Score AST Hub node (clef / tuning-fork emblem) with a subtle dotted secondary **MCP / Agent** feeder arc curving up from below — visually communicating in under 3 seconds that human engraving and local BYO-Agent MCP flow through one deterministic offline core.
   - **4 Chromatic Cubic Bezier Conduits (`.jiwa-flow-conduit`):** Four `vector-effect="non-scaling-stroke"` hairline cubic Bezier curves (`C ...`) fanning cleanly from the hub directly into 4 aligned SATB staves (`.jiwa-flow-staff`) colored with `--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`.
   - **Authentic *Ode to Joy* SATB Contour:** Replace frozen arbitrary placeholder ovals with the recognizable 2-bar *Ode to Joy* D-Major SATB pitch contour (`F#4-F#4-G4-A4 | A4-G4-F#4-E4` in Soprano with harmonized Alto/Tenor/Bass) and interactive SVG voice lanes clicking through to `toggleVoice(role)`.
3. **Pure-CSS Dual-Layer Motion & Live Playback/Spotlight Coupling:**
   - **Idle:** Calm staggered chromatic pulses (`.jiwa-flow-pulse`, `stroke-dasharray` animated via GPU CSS `@keyframes`) drifting along the 4 Bezier conduits — zero idle `requestAnimationFrame` CPU burn.
   - **Auditioning (`data-playing="true"`):** Conduit pulses lock to 120 BPM (optionally synced with `PlaybackObserverPort.onPlayhead` from `HeroAuditionRuntime` while keeping `ports.ts` locked at `15` interfaces), a translucent playhead beam (`.jiwa-flow-playhead`) glides smoothly across the 4 staves, and crossed noteheads trigger subtle chromatic halo ripples (`.jiwa-flow-ripple`).
   - **Voice Spotlight (`data-spotlight="soprano|alto|tenor|bass"`):** Clicking `S/A/T/B` (or clicking a voice conduit/staff directly in the SVG) illuminates that voice's conduit & staff (`opacity: 1`) while dimming the other 3 conduits/staves smoothly (`--spotlight-dim: 0.28`).
   - **Reduced Motion (`@media (prefers-reduced-motion: reduce)`):** Sets all `.jiwa-flow-pulse`, `.jiwa-flow-ripple`, and `.jiwa-flow-playhead` animations to `none`, while preserving crisp static spotlight contrast (`1` vs `<= 0.35`) and playhead positioning.

## Scope & Paths

- **Allowed:** `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/__tests__/**`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`, `docs/epics/**`
- **Forbidden (frozen oracle/verify/ontology/core/ports/deps):** `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`
- **Oracle:** `./scripts/goal-harmonic-flow-hero-oracle.sh` (`metric_direction: higher`, 6/6 checks = 100.0%)
- **Verify (live GitHub Pages):** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 3`

## Pass Bar (6/6 Deterministic Checks)

1. `check:deboxed-hero-and-voice-flow-svg` — `emptyPresetView.ts` renders `[data-testid="hero-voice-flow-svg"]` containing 4 cubic Bezier `.jiwa-flow-conduit` paths and 4 `.jiwa-flow-staff` voice groups (`soprano`/`alto`/`tenor`/`bass`) wired to `data-playing`, `data-spotlight`, and clickable voice lanes (`toggleVoice`), while preserving 1-arg `EmptyPresetView(dispatch)` compatibility and all existing Studio Home `data-testid`s.
2. `check:pure-css-flow-animation-and-reduced-motion` — `web/src/styles/editor.css` defines pure-CSS `@keyframes` for `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, and `.jiwa-flow-ripple`, de-boxes the hero chrome, implements spotlight dimming (`--spotlight-dim` / `data-spotlight`), disables `.jiwa-flow-*` animations inside `@media (prefers-reduced-motion: reduce)`, and adds zero WebGL/Three.js dependencies.
3. `check:ports-ontology-and-bundle-budget` — `web/src/editor/domain/ports.ts` stays at `15` `export interface` blocks, `docs/ontology.cue` is untouched & valid, `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks).
4. `check:e2e-harmonic-voice-flow-desktop-and-mobile` — `web/e2e/studio-home-landing.spec.ts` asserts `[data-testid="hero-voice-flow-svg"]`, 4 `.jiwa-flow-conduit` paths, and 4 `.jiwa-flow-staff` voice groups have positive bounding boxes with zero horizontal overflow at `1280x800` and `390x844` (plus `>= 44px` mobile touch targets and zero eager `arrange-`/`agent-`/Verovio chunks on Studio Home).
5. `check:e2e-live-audition-and-spotlight-interaction` — `web/e2e/studio-home-landing.spec.ts` asserts clicking `hero-play-btn` sets `data-playing="true"` and activates non-`"none"` CSS `animationName` on `.jiwa-flow-pulse`, and clicking `hero-audition-soprano` sets `data-spotlight="soprano"` with opacity `1` on Soprano and `<= 0.35` on Alto/Tenor/Bass.
6. `check:e2e-reduced-motion-and-existing-studio-home-oracle` — `web/e2e/studio-home-landing.spec.ts` asserts under `reducedMotion: "reduce"` that `.jiwa-flow-pulse` has `animationName === "none"` while spotlight contrast remains intact, and both `web/e2e/studio-home-landing.spec.ts` and `./scripts/goal-studio-home-oracle.sh` pass cleanly with zero console/page/HTTP >= 400 errors.

## Preserved Contracts & TestIDs

- `[data-testid="studio-home"]`, `.jiwa-empty-picker`, 1-arg `new EmptyPresetView(dispatch)`
- `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, `[data-testid="hero-audition-soprano|alto|tenor|bass"]`, `[data-testid="hero-open-score-btn"]`
- `[data-testid="hero-preview-card"]`, `.jiwa-hero-preview-title` (`"Ode to Joy"`), `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `"Ludwig van Beethoven"`
- `[data-testid="hero-voice-flow-svg"]`, `.jiwa-flow-conduit`, `.jiwa-flow-pulse`, `.jiwa-flow-staff`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`
- `[data-testid="studio-home-templates"]`, `[data-testid="studio-home-import"]`, `[data-testid="studio-home-agent"]`, `[data-testid="hero-connect-agent-btn"]`
