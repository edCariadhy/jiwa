# 01. Destination Document — `harmonic-voice-flow-stage-and-e2e`

> **Epic:** `harmonic-voice-flow-stage-and-e2e` (`jiwa` — Goal: `studio-home-harmonic-flow-hero`, `.bizwf/goals/studio-home-harmonic-flow-hero/charter.md`)
> **Workflow Track:** `--type fast` (single tightly coupled vertical slice across 4 allowed files: `emptyPresetView.ts`, `editor.css`, `chromeViews.test.ts`, and `studio-home-landing.spec.ts`; zero `pkg/core/**`, `ports.ts`, `editorShell.ts`, `heroAuditionController.ts`, or `package.json` edits)
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

## In Three Sentences

`jiwa`'s Studio Home hero currently wraps *Ode to Joy* in triple-nested static cards (outer hero card → grey audition box → right preview card) with an ALL-CAPS eyebrow pill and frozen arbitrary oval placeholders. This epic de-boxes the hero onto the archival studio ground and replaces the static preview with an interactive, pure-SVG 1→4 SATB **Harmonic Voice-Flow Stage** (`[data-testid="hero-voice-flow-svg"]`) driven by pure-CSS GPU `@keyframes`, live `HeroAuditionCallbacks` (`data-playing` / `data-spotlight` / `toggleVoice`), and strict `prefers-reduced-motion` compliance. All 6 checks in `./scripts/goal-harmonic-flow-hero-oracle.sh` and `./scripts/goal-studio-home-oracle.sh` pass with `+0 B` added to the cold-boot `index-*.js` entry bundle.

## At-a-Glance Snapshot

| Dimension | Target |
| --- | --- |
| Workflow Track | `--type fast` (`dev_needed: true`, `fe_needed: true`, `state_diagram_needed: false`) |
| Target Files (4) | `emptyPresetView.ts`, `editor.css`, `chromeViews.test.ts`, `studio-home-landing.spec.ts` |
| Motion & Runtime | Pure inline SVG + GPU CSS `@keyframes` (zero WebGL, zero `rAF` idle loop, zero CDN) |
| Voice-Flow Topology | Score AST hub + dotted MCP/Agent feeder arc → 4 cubic Bezier conduits → 4 SATB *Ode to Joy* staves |
| Core & Port Guardrails | Zero edits to `pkg/core/**`, `web/src/editor/domain/ports.ts` (`15` interfaces), `docs/ontology.cue`, or `web/package.json` |
| Bundle & A11y Gates | `index-*.js` `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` chunks); `>= 44px` mobile targets; `prefers-reduced-motion: reduce` disables `.jiwa-flow-*` animations while preserving static spotlight contrast (`1` vs `<= 0.35`) |

## Concrete Worked Example

1. **Maya (choir director)** opens `jiwa` on a `1280x800` laptop (or `390x844` phone) with Wi-Fi off.
2. **Unboxed architectural stage loads cleanly:** The ALL-CAPS eyebrow pill and triple-nested card chrome are gone; `Newsreader` display typography (`clamp(36px, 4vw, 52px)`) and a borderless audition bar float over the studio ground beside `[data-testid="hero-voice-flow-svg"]`, where calm staggered chromatic pulses (`.jiwa-flow-pulse`) drift from the Score AST hub (with its dotted MCP/Agent feeder arc) along 4 `non-scaling-stroke` cubic Bezier conduits (`.jiwa-flow-conduit`) into 4 aligned SATB staves (`.jiwa-flow-staff`) tracing the recognizable 2-bar D-Major *Ode to Joy* contour.
3. **Live audition locks to 120 BPM:** Maya clicks `▶ Audition` (`hero-play-btn`); the SVG stage switches to `data-playing="true"`, `.jiwa-flow-pulse` shifts to 120 BPM tempo motion, the translucent `.jiwa-flow-playhead` beam glides across the 4 staves, and `.jiwa-flow-ripple` halos fire around noteheads.
4. **Voice spotlight from button or SVG lane:** Maya clicks `S` (`hero-audition-soprano`) or directly clicks the Soprano conduit/staff in the SVG; `toggleVoice("soprano")` activates `data-spotlight="soprano"`, illuminating Soprano at `opacity: 1` while dimming Alto/Tenor/Bass smoothly to `var(--spotlight-dim)` (`0.28 <= 0.35`).
5. **Reduced motion respects accessibility:** Under `prefers-reduced-motion: reduce`, all `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, and `.jiwa-flow-ripple` animations resolve to `animationName === "none"`, while static spotlight contrast (`1` vs `<= 0.35`) and interactive voice switching remain crisp and intact.

---

## Essential Problem & Outcome

### Target Outcome

1. **De-Boxed Archival Hero & Unified 1→4 SATB SVG (`web/src/editor/adapters/emptyPresetView.ts`):**
   - Remove the `.jiwa-hero-eyebrow` ALL-CAPS pill and de-box the hero chrome while preserving `[data-testid="studio-home"]`, `.jiwa-empty-picker`, 1-arg `new EmptyPresetView(dispatch)` compatibility, `[data-testid="hero-preview-card"]`, `.jiwa-hero-preview-title` (`"Ode to Joy"`), `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `"Ludwig van Beethoven"`, `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, `[data-testid="hero-audition-soprano|alto|tenor|bass"]`, `[data-testid="hero-open-score-btn"]`, and all three Studio Home cards (`studio-home-templates`, `studio-home-import`, `studio-home-agent`).
   - Replace the placeholder preview SVG with `[data-testid="hero-voice-flow-svg"]` featuring:
     - **Left Convergence Hub:** Central Score AST hub node + subtle dotted secondary **MCP / Agent** feeder arc curving up from below.
     - **4 Cubic Bezier Conduits (`.jiwa-flow-conduit`):** Four `vector-effect="non-scaling-stroke"` cubic Bezier paths (`M ... C ...`) fanning from the hub into the 4 SATB staves colored with `--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`.
     - **4 Traveling Pulse Overlays (`.jiwa-flow-pulse`):** Aligned along the 4 conduits for pure-CSS `stroke-dashoffset` drift.
     - **4 Interactive SATB Staves (`.jiwa-flow-staff`):** Carrying `data-voice="soprano|alto|tenor|bass"`, rendering the 2-bar D-Major *Ode to Joy* pitch contour (`F#4-F#4-G4-A4 | A4-G4-F#4-E4` in Soprano with harmonized Alto/Tenor/Bass), `.jiwa-flow-ripple` notehead halos, and `.jiwa-flow-playhead` beam.
     - **Live State & Lane Interaction:** Sync `data-playing="true|false"` and `data-spotlight="soprano|alto|tenor|bass"` (removed when `null`) from `HeroAuditionCallbacks.subscribe`, and bind SVG voice-lane clicks (plus keyboard `Enter`/`Space` with `role="button"` and `tabindex="0"`) to `this.audition?.toggleVoice(role)`.
2. **Unboxed Styling, Pure-CSS Motion & Reduced-Motion Guard (`web/src/styles/editor.css`):**
   - Style the unboxed `Newsreader` display hero (`clamp(36px, 4vw, 52px)`) and borderless audition bar across all 3 moods (`indigo`, `lilac`, `pop`) without heavy outer/inner/preview card borders or shadows.
   - Define pure-CSS GPU `@keyframes` for idle staggered `.jiwa-flow-pulse` drift and 120 BPM audition motion under `[data-playing="true"]` (`.jiwa-flow-pulse`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`).
   - Implement voice spotlight dimming via `[data-spotlight]` CSS selectors: active voice conduit/staff/pulse at `opacity: 1`, inactive voices at `var(--spotlight-dim)` (`0.28 <= 0.35`).
   - Add `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, and `.jiwa-flow-ripple` directly inside the existing `@media (prefers-reduced-motion: reduce)` block in `web/src/styles/editor.css` (`animation: none !important; transition: none !important;`) while keeping static spotlight `opacity` intact and preserving `>= 44px` mobile touch targets at `<= 959px`.
3. **Unit & Dual-Viewport E2E Coverage (`chromeViews.test.ts` & `studio-home-landing.spec.ts`):**
   - Extend `web/src/editor/adapters/__tests__/chromeViews.test.ts` to verify `[data-testid="hero-voice-flow-svg"]` structure (4 `.jiwa-flow-conduit` cubic Bezier paths, 4 `.jiwa-flow-staff` groups, `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`), `data-playing` and `data-spotlight` state sync, interactive SVG voice-lane `toggleVoice` clicks, and 1-arg `EmptyPresetView(dispatch)` safety.
   - Extend `web/e2e/studio-home-landing.spec.ts` to verify desktop (`1280x800`) and mobile (`390x844`) positive bounding boxes and zero horizontal overflow for `hero-voice-flow-svg`, 4 `.jiwa-flow-conduit` paths, and 4 `.jiwa-flow-staff` groups (plus `>= 44px` mobile touch targets and zero eager `arrange-`/`agent-` chunks), live audition (`data-playing="true"` + non-`"none"` `animationName` on `.jiwa-flow-pulse`), spotlight contrast (`data-spotlight="soprano"`, Soprano `opacity === 1`, Alto/Tenor/Bass `opacity <= 0.35`), and `reducedMotion: "reduce"` (`animationName === "none"` on `.jiwa-flow-pulse` with spotlight contrast preserved).

### Target Paths

- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/e2e/studio-home-landing.spec.ts`

---

## Falsification & Scope (`dev_needed`)

### Track & Classification Rationale

- **`--type fast`**: All 5 failing oracle checks form one tightly coupled UI/CSS/E2E vertical slice across 4 allowed files (`<= 5`). Because `EmptyPresetView` is already dynamically imported by `LazyStudioPanels` and `HeroAuditionController` already exposes `togglePlay`/`toggleVoice`/`stop`/`subscribe`, `editorShell.ts`, `heroAuditionController.ts`, `ports.ts`, `pkg/core/**`, and `index-*.js` entry bundle size remain completely untouched.
- **`dev_needed: true` | `fe_needed: true`**: Requires frontend adapter, CSS animation/layout, unit test, and Playwright E2E implementation.
- **`state_diagram_needed: false`**: Pure presentation/SVG/CSS/E2E layer consuming existing `HeroAuditionState` (`playing`, `loading`, `spotlight`); introduces zero new state machines, lifecycle transitions, or approval gates.

### Anti-Agreement Challenges & Zero-Code Falsification Findings

Direct inspection of `emptyPresetView.ts`, `heroAuditionController.ts`, `editor.css`, `tokens.css`, `chromeViews.test.ts`, `studio-home-landing.spec.ts`, and `scripts/goal-harmonic-flow-hero-oracle.sh` surfaced five concrete failure modes to guard against up front:

1. **Oracle Regex Anchoring on `@media (prefers-reduced-motion: reduce)`:** `scripts/goal-harmonic-flow-hero-oracle.sh` inspects `editor.css` with a non-global `re.search` that captures only the **first** `@media (prefers-reduced-motion: reduce) { ... \n}` block. Adding a second reduced-motion block elsewhere in `editor.css` would fail the oracle or create split precedence. *Guard:* Append `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, and `.jiwa-flow-ripple` directly inside the existing `@media (prefers-reduced-motion: reduce)` block at the bottom of `web/src/styles/editor.css`.
2. **Idle vs. Playing Keyframe Distinction:** Both idle and playing states animate `.jiwa-flow-pulse`, so testing only `animationName !== "none"` after clicking `hero-play-btn` could pass vacuously if playing failed to accelerate to 120 BPM. *Guard:* Use distinct `@keyframes` names (e.g., `jiwa-flow-pulse-idle` vs `jiwa-flow-pulse-play`) and verify `data-playing="true"`, `.jiwa-flow-pulse` `animationName`, and `.jiwa-flow-playhead` activation in E2E.
3. **Zero Need to Touch `heroAuditionController.ts` or `editorShell.ts`:** `HeroAuditionController.toggleVoice(role)` already handles both idle-start spotlight and live-playback toggle, and `subscribe` already emits `{ playing, loading, spotlight }` immediately on registration. *Guard:* Keep all runtime changes strictly inside `emptyPresetView.ts` and `editor.css`, avoiding unnecessary blast radius in `heroAuditionController.ts` or `editorShell.ts`, and initialize `data-playing="false"` at construction so 1-arg `new EmptyPresetView(dispatch)` stays safe.
4. **Playwright Opacity Transition Race:** If `.jiwa-flow-staff` / `.jiwa-flow-conduit` use a smooth `transition: opacity 200ms ease`, reading `getComputedStyle(el).opacity` immediately after clicking `hero-audition-soprano` can observe an intermediate interpolated value (`> 0.35`) and flake. *Guard:* Assert settled spotlight opacity via Playwright `expect.poll(...)` for Soprano (`=== 1`) and Alto/Tenor/Bass (`<= 0.35`), and verify static contrast holds identically under `reducedMotion: "reduce"` (where transitions are disabled).
5. **Backward Compatibility with Existing Studio Home Oracle:** `./scripts/goal-studio-home-oracle.sh` and `chromeViews.test.ts` assert `[data-testid="hero-preview-card"]`, `.jiwa-hero-preview-title` (`"Ode to Joy"`), `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `[data-testid="hero-waveform"]`, 6 exact template labels, and zero hymn copy. *Guard:* De-box `.jiwa-hero-preview-card` visually via CSS rather than deleting the wrapper or metadata nodes, and run both `./scripts/goal-harmonic-flow-hero-oracle.sh` and `./scripts/goal-studio-home-oracle.sh` before handoff.

---

## Acceptance & Verification

- **AC-1 (De-Boxed Hero & Unified 1→4 SATB Voice-Flow SVG):** `web/src/editor/adapters/emptyPresetView.ts` removes the ALL-CAPS eyebrow pill and triple-nested card chrome, renders `[data-testid="hero-voice-flow-svg"]` with a Score AST hub + dotted MCP/Agent feeder arc, 4 cubic Bezier `.jiwa-flow-conduit` paths (`non-scaling-stroke`), 4 `.jiwa-flow-pulse` overlays, 4 `.jiwa-flow-staff` SATB groups with the 2-bar D-Major *Ode to Joy* pitch contour, `.jiwa-flow-playhead` beam, and `.jiwa-flow-ripple` halos, wired to `data-playing`, `data-spotlight`, and interactive SVG voice-lane `toggleVoice` clicks while preserving 1-arg `EmptyPresetView(dispatch)` compatibility and all existing Studio Home `data-testid`s and copy.
- **AC-2 (Pure-CSS Motion, Moods & Reduced-Motion Guard):** `web/src/styles/editor.css` styles the unboxed `Newsreader` display hero (`clamp(36px, 4vw, 52px)`) across `indigo`/`lilac`/`pop` moods, adds pure-CSS `@keyframes` for idle staggered `.jiwa-flow-pulse` drift and 120 BPM auditioning under `[data-playing="true"]` (`.jiwa-flow-pulse`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`), implements voice spotlight dimming under `[data-spotlight="..."]` (active `opacity: 1`, inactive `var(--spotlight-dim) <= 0.35`), and disables `.jiwa-flow-*` animations inside the existing `@media (prefers-reduced-motion: reduce)` block while preserving static spotlight contrast and `>= 44px` mobile touch targets.
- **AC-3 (Unit Test Coverage):** `web/src/editor/adapters/__tests__/chromeViews.test.ts` passes unit tests verifying `hero-voice-flow-svg` structure (4 conduits, 4 staves), `data-playing` and `data-spotlight` state sync, clickable SVG voice lanes invoking `toggleVoice`, and all existing Studio Home assertions.
- **AC-4 (Dual-Viewport, Live Audition, Spotlight & Reduced-Motion E2E):** `web/e2e/studio-home-landing.spec.ts` verifies positive bounding boxes and zero horizontal overflow for `hero-voice-flow-svg`, 4 `.jiwa-flow-conduit` paths, and 4 `.jiwa-flow-staff` groups at `1280x800` and `390x844` (with `>= 44px` mobile touch targets and zero eager `arrange-`/`agent-` chunks), verifies `hero-play-btn` sets `data-playing="true"` with non-`"none"` computed `animationName` on `.jiwa-flow-pulse`, verifies `hero-audition-soprano` sets `data-spotlight="soprano"` with opacity `1` on Soprano and `<= 0.35` on Alto/Tenor/Bass, and verifies under `reducedMotion: "reduce"` that `.jiwa-flow-pulse` has `animationName === "none"` while spotlight contrast remains intact.
- **AC-5 (Full Deterministic Oracles & Guardrails):** `./scripts/goal-harmonic-flow-hero-oracle.sh` exits `0` with `6/6` checks (`BIZWF_ORACLE_METRIC=100.00`), `./scripts/goal-studio-home-oracle.sh` exits `0` with zero regression, and all forbidden/protected paths (`ports.ts` at `15` interfaces, `docs/ontology.cue`, `pkg/core/**`, `web/package.json`) remain untouched with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks).

---

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/__tests__/**`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Nominated Research Council Experts

`nominated_personas: ["svg-motion-and-css-architecture-engineer", "choral-notation-and-ux-interaction-designer", "playwright-a11y-and-visual-regression-qa-engineer"]`

1. **`svg-motion-and-css-architecture-engineer`**: Audits cubic Bezier `non-scaling-stroke` conduit geometry, pure-CSS GPU `@keyframes` (idle vs 120 BPM playing), `indigo`/`lilac`/`pop` mood token contrast, and `@media (prefers-reduced-motion: reduce)` placement in `web/src/styles/editor.css`.
2. **`choral-notation-and-ux-interaction-designer`**: Audits de-boxed Studio Home hierarchy, 2-bar D-Major *Ode to Joy* SATB pitch contour authenticity, Score AST hub + MCP/Agent feeder visual storytelling, and keyboard/pointer ergonomics on interactive SVG voice lanes.
3. **`playwright-a11y-and-visual-regression-qa-engineer`**: Audits `studio-home-landing.spec.ts` and `chromeViews.test.ts` to verify deterministic `1280x800` / `390x844` geometry, settled spotlight opacity polling (`1` vs `<= 0.35`), `reducedMotion: "reduce"` emulation, `>= 44px` mobile touch targets, and zero regression on `./scripts/goal-studio-home-oracle.sh`.
