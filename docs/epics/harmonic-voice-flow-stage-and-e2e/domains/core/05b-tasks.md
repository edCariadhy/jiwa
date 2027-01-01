# 05b. Implementation Task DAG — `core` (`harmonic-voice-flow-stage-and-e2e`)

> **Epic:** `harmonic-voice-flow-stage-and-e2e` (`jiwa` — Goal: `studio-home-harmonic-flow-hero`, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope (4 files):** `web/src/editor/adapters/emptyPresetView.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/e2e/studio-home-landing.spec.ts`  
> **Forbidden & Protected Paths (Zero-Touch Proof Gate):** `pkg/core/**`, `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/package.json`, `web/package-lock.json`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`HVFS-01`** | De-Boxed Studio Home Hero & Interactive 1→4 SATB Voice-Flow SVG | `[]` | Refactor `emptyPresetView.ts` (`<= 500 LOC`) to remove `.jiwa-hero-eyebrow` and triple-nested chrome, render `[data-testid="hero-voice-flow-svg"]` (Score AST hub + dotted MCP/Agent feeder arc, 4 `non-scaling-stroke` cubic Bezier `.jiwa-flow-conduit` paths, 4 `pathLength="100"` `.jiwa-flow-pulse` overlays, 4 `.jiwa-flow-staff` SATB groups with authentic 2-bar D-Major *Ode to Joy* pitch contours, `.jiwa-flow-ripple` halos, `.jiwa-flow-playhead` beam), wire `data-playing`, `data-spotlight`, and pointer/keyboard `toggleVoice(role)` clicks, preserve 1-arg constructor and all Studio Home `data-testid`s, and add unit coverage in `chromeViews.test.ts`. |
| **`HVFS-02`** | Unboxed Archival Hero Styling, Pure-CSS GPU Motion & Reduced-Motion Guard | `["HVFS-01"]` | Update `web/src/styles/editor.css` to de-box `.jiwa-hero`, `.jiwa-hero-audition-card`, and `.jiwa-hero-preview-card` onto the studio ground across `indigo`/`lilac`/`pop` moods with `Newsreader` `clamp(36px, 4vw, 52px)` display type, define distinct pure-CSS `@keyframes` for idle staggered `.jiwa-flow-pulse` drift vs. 120 BPM auditioning (`data-playing="true"` on `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`), add `[data-spotlight="..."]` dimming (`1` vs `var(--spotlight-dim)` `0.28 <= 0.35`), preserve `>= 44px` mobile touch targets, and append `.jiwa-flow-*` selectors inside the **existing** `@media (prefers-reduced-motion: reduce)` block. |
| **`HVFS-03`** | Dual-Viewport, Live Audition, Spotlight & Reduced-Motion E2E Suite | `["HVFS-02"]` | Extend `web/e2e/studio-home-landing.spec.ts` (`<= 500 LOC`) to assert positive bounding boxes and zero horizontal overflow for `hero-voice-flow-svg`, 4 `.jiwa-flow-conduit` paths, and 4 `.jiwa-flow-staff` groups at `1280×800` and `390×844` (with `>= 44px` mobile targets and zero eager `arrange-`/`agent-` chunks), live audition (`data-playing="true"` + distinct non-`"none"` `animationName` on `.jiwa-flow-pulse`), settled spotlight opacity polling (`1` on Soprano, `<= 0.35` on Alto/Tenor/Bass) from both button and SVG voice lane click, and `reducedMotion: "reduce"` (`animationName === "none"` with static spotlight contrast preserved). |
| **`HVFS-04`** | Full Oracle, Regression, Bundle Budget & Guardrail Gate | `["HVFS-03"]` | Pass `./scripts/goal-harmonic-flow-hero-oracle.sh` (`6/6`, `BIZWF_ORACLE_METRIC=100.00`), `./scripts/goal-studio-home-oracle.sh` (`6/6`, zero regression), `bizwf ontology check`, and strict allowed/forbidden path diff audit (`ports.ts` at `15` interfaces, `index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` split chunks). |

```mermaid
flowchart LR
  HVFS01["HVFS-01: De-Boxed Hero & 1->4 SATB Voice-Flow SVG + Unit Tests"]
  HVFS02["HVFS-02: Unboxed CSS, Pure-CSS Keyframes, Spotlight & Reduced Motion"]
  HVFS03["HVFS-03: Desktop 1280x800, Mobile 390x844, Audition & Reduced-Motion E2E"]
  HVFS04["HVFS-04: Dual Goal Oracles, Bundle Budget & Guardrail Gate"]

  HVFS01 --> HVFS02 --> HVFS03 --> HVFS04
```

---

## 2. Architectural & Coding-Ontology Invariants (Hard Constraints)

1. **Zero Core, Port, Controller, or Dependency Drift (`docs/ontology.cue` + Charter Proof Gate):**
   - Do NOT edit `pkg/core/**`, `web/src/editor/domain/ports.ts` (must remain at exactly `15` `export interface` declarations), `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/package.json`, `web/package-lock.json`, or `docs/ontology.cue`.
   - `EmptyPresetView` is already dynamically imported by `LazyStudioPanels`, so keeping all changes inside `emptyPresetView.ts` and `editor.css` guarantees `+0 B` added to `web/dist/assets/index-*.js` (`<= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` split chunks).
2. **Existing `@media (prefers-reduced-motion: reduce)` Single-Block Anchor (Oracle Guard):**
   - `scripts/goal-harmonic-flow-hero-oracle.sh` matches the **first** `@media (prefers-reduced-motion: reduce) { ... \n}` block in `web/src/styles/editor.css` via non-global regex and asserts `"jiwa-flow-"` appears inside it.
   - Append `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`, `.jiwa-flow-conduit`, and `.jiwa-flow-staff` directly inside the existing reduced-motion block at the bottom of `web/src/styles/editor.css`. Never add a duplicate `@media (prefers-reduced-motion: reduce)` block earlier in the file.
3. **Pure-CSS Motion & Distinct Idle vs. 120 BPM Playing Keyframes:**
   - Zero `requestAnimationFrame` loops, zero WebGL/Three.js/Lottie/GSAP, and zero inline opacity mutations in JS.
   - Use distinct `@keyframes` names for idle pulse drift (e.g. `jiwa-flow-pulse-idle`) and 120 BPM playing motion (e.g. `jiwa-flow-pulse-play`, `jiwa-flow-playhead-sweep`, `jiwa-flow-ripple-burst`) so E2E verifies actual playback acceleration rather than vacuously matching idle animation.
4. **Full Studio Home Backward Compatibility:**
   - Preserve 1-arg `new EmptyPresetView(dispatch)` safety (initialize `data-playing="false"` at construction, never require `audition`).
   - Preserve every contract selector and string asserted by `./scripts/goal-studio-home-oracle.sh` and `chromeViews.test.ts`: `[data-testid="studio-home"]`, `.jiwa-empty-picker`, `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, `[data-testid="hero-audition-soprano|alto|tenor|bass"]`, `[data-testid="hero-open-score-btn"]`, `[data-testid="hero-preview-card"]`, `.jiwa-hero-preview-title` (`"Ode to Joy"`), `.jiwa-hero-preview-meta` (`"16 bars · SATB · D Major"`), `"Ludwig van Beethoven"`, zero `"Abide With Me"` / `"W. H. Monk"`, and the 3 bottom cards (`studio-home-templates` with its exact 6 labels, `studio-home-import`, `studio-home-agent` with `hero-connect-agent-btn`).
5. **Craft & Verification Discipline (`coding-ontology/v1`):**
   - Keep `emptyPresetView.ts <= 500 LOC`, `studio-home-landing.spec.ts <= 500 LOC`, every helper `<= 50 LOC`, `nesting <= 3`, `params <= 4`, and data-driven SVG definitions (`VOICE_FLOW_LANES`) instead of duplicated imperative DOM loops.
   - Always run `npm --prefix web run build` before Playwright runs (`vite preview` serves `web/dist/`). Use `expect.poll(...)` when checking transitioned spotlight opacity to eliminate transition-interpolation flakes without weakening assertions.

---

## 3. Detailed Vertical Tasks

### `HVFS-01` — De-Boxed Studio Home Hero & Interactive 1→4 SATB Voice-Flow SVG
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/emptyPresetView.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- **Implementation Requirements:**
  1. **De-Boxed Hero Markup (`web/src/editor/adapters/emptyPresetView.ts`):**
     - Remove the `.jiwa-hero-eyebrow` (`"Offline Choral Studio"`) ALL-CAPS pill from the hero left column.
     - Keep `h1.jiwa-hero-title` (`"Ode to Joy"`), `p.jiwa-hero-subtitle` (`"Ludwig van Beethoven · 16 bars · SATB · D Major"`), the integrated audition bar (`.jiwa-hero-audition-card` housing `hero-play-btn`, `hero-waveform`, and `hero-audition-soprano|alto|tenor|bass`), and primary CTA (`hero-open-score-btn` `"Open Demo: Ode to Joy"`).
     - Keep `[data-testid="hero-preview-card"]` as the unboxed stage container holding `.jiwa-hero-preview-header` (`.jiwa-hero-preview-title` `"Ode to Joy"`, `.jiwa-hero-preview-meta` `"16 bars · SATB · D Major"`), the new `[data-testid="hero-voice-flow-svg"]` SVG stage, and `.jiwa-hero-legend`.
     - Leave the 3 bottom Studio Home cards (`studio-home-templates`, `studio-home-import`, `studio-home-agent`) and their exact labels and `data-testid`s untouched.
  2. **Unified 1→4 SATB Harmonic Voice-Flow SVG (`buildVoiceFlowSvg` + small helpers `<= 50 LOC`):**
     - Create `<svg class="jiwa-hero-preview-svg jiwa-hero-voice-flow" data-testid="hero-voice-flow-svg" data-playing="false" viewBox="0 0 600 264" role="img" aria-label="Interactive 1-to-4 SATB harmonic voice-flow stage for Ode to Joy">`.
     - **Left Convergence Hub:**
       - Render the central Score AST hub node (`<g class="jiwa-flow-hub">`) around `(52, 128)` with a hairline outer ring, subtle tuning-fork/clef emblem path, and micro-label `AST`.
       - Render the subtle dotted secondary **MCP / Agent** feeder arc curving up from below (`M 44 228 C 28 200, 32 172, 46 150`, `stroke-dasharray="2 4"`, `vector-effect="non-scaling-stroke"`) with a small feeder dot and micro-label `MCP`.
     - **4 Chromatic Cubic Bezier Conduits & Traveling Pulses:**
       - Define declarative `VOICE_FLOW_LANES` for `soprano` (`y=36`), `alto` (`y=96`), `tenor` (`y=156`), `bass` (`y=216`) using `--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`.
       - For each lane, compute cubic Bezier path `M 74 128 C 134 128, 148 ${lane.centerY}, 212 ${lane.centerY}` and render:
         - Base conduit: `<path class="jiwa-flow-conduit" data-voice="${role}" d="..." vector-effect="non-scaling-stroke" fill="none" stroke="${colorVar}" />` (clicking also invokes `onSelectVoice(role)`).
         - Traveling pulse overlay: `<path class="jiwa-flow-pulse jiwa-flow-pulse--${role}" data-voice="${role}" d="..." pathLength="100" vector-effect="non-scaling-stroke" fill="none" stroke="${colorVar}" />` with staggered `--pulse-delay` (`0s`, `0.55s`, `1.1s`, `1.65s`).
     - **4 Interactive SATB Staves with Authentic 2-Bar *Ode to Joy* D-Major Contour:**
       - Source pitches directly from `web/public/demos/ode-to-joy.jiwa.json` bars 1–2 (120 BPM, 4/4, D Major):
         - **Soprano (treble):** `F#4, F#4, G4, A4 | A4, G4, F#4, E4`
         - **Alto (treble):** `D4, D4, D4, D4 | D4, D4, D4, C#4`
         - **Tenor (treble-8vb):** `A3, A3, B3, A3 | A3, B3, A3, A3`
         - **Bass (bass):** `D3, D3, B2, F#2 | F#2, G2, A2, A2`
       - For each lane, render `<g class="jiwa-flow-staff" data-voice="${role}" role="button" tabindex="0" aria-label="Spotlight ${label} voice">` containing:
         - Transparent hit target `<rect class="jiwa-flow-staff-hit" x="208" y="${topY - 8}" width="376" height="44" fill="transparent" />`.
         - Voice role monogram (`S`/`A`/`T`/`B`), 5 hairline staff lines (`x1="226" x2="574"`, `5px` line spacing), and barlines at `x=226`, `x=396` (mid-bar), and `x=574`.
         - 8 positioned chromatic noteheads (`<ellipse class="jiwa-flow-note" ...>`) across 2 bars (`noteXs`: `[250, 290, 330, 370, 422, 462, 502, 542]`) mapped faithfully to the vertical pitch offsets above, each paired with a subtle halo ring `<circle class="jiwa-flow-ripple" ...>` carrying staggered `--beat-delay: ${(idx * 0.5).toFixed(2)}s` (120 BPM = `0.5s` per quarter note).
       - Bind pointer `click` and keyboard `keydown` (`Enter` / `" "` with `event.preventDefault()`) on each `.jiwa-flow-staff` (and click on `.jiwa-flow-conduit`) to `this.audition?.toggleVoice(role)`.
     - **Playhead Beam:**
       - Render `<rect class="jiwa-flow-playhead" x="242" y="16" width="16" height="224" rx="4" aria-hidden="true" />` spanning all 4 staves.
  3. **Live State Synchronization (`syncAuditionUi`):**
     - Store `private readonly flowSvg: SVGSVGElement;` on `EmptyPresetView`.
     - In `syncAuditionUi(state)`, set `this.flowSvg.setAttribute("data-playing", String(state.playing))`; when `state.spotlight` is non-null set `this.flowSvg.setAttribute("data-spotlight", state.spotlight)`, otherwise `this.flowSvg.removeAttribute("data-spotlight")`.
     - Update `aria-pressed` on each `.jiwa-flow-staff` group to match `String(state.spotlight === role)`.
     - Keep 1-arg `new EmptyPresetView(dispatch)` completely safe (`data-playing="false"`, no `data-spotlight`, clicking lanes is a safe no-op).
  4. **Unit Tests (`web/src/editor/adapters/__tests__/chromeViews.test.ts`):**
     - Add focused unit test assertions verifying:
       - `.jiwa-hero-eyebrow` is removed.
       - `[data-testid="hero-voice-flow-svg"]` exists with `data-playing="false"` by default (including 1-arg `new EmptyPresetView(dispatch)`).
       - Exactly 4 `.jiwa-flow-conduit` paths (all using cubic Bezier `C` commands and `vector-effect="non-scaling-stroke"`), 4 `.jiwa-flow-pulse` overlays, 4 `.jiwa-flow-staff` groups (`soprano`, `alto`, `tenor`, `bass`), `.jiwa-flow-playhead`, and `.jiwa-flow-ripple` halos exist.
       - Emitting `{ playing: true, loading: false, spotlight: "soprano" }` updates `data-playing="true"` and `data-spotlight="soprano"`; emitting `{ playing: false, loading: false, spotlight: null }` resets `data-playing="false"` and removes `data-spotlight`.
       - Clicking `.jiwa-flow-staff[data-voice="tenor"]` and pressing `Enter` on `.jiwa-flow-staff[data-voice="bass"]` invoke `toggleVoice("tenor")` and `toggleVoice("bass")`.
       - All existing Studio Home assertions in `chromeViews.test.ts` remain green.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/adapters/emptyPresetView.ts)" -le 500 && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts
  ```
- **`done_when`:** `emptyPresetView.ts <= 500 LOC`, `hero-voice-flow-svg` renders the complete 1→4 SATB topology with authentic *Ode to Joy* contours and interactive voice-lane bindings, 1-arg constructor works safely, and typecheck + `chromeViews.test.ts` pass cleanly.

---

### `HVFS-02` — Unboxed Archival Hero Styling, Pure-CSS GPU Motion & Reduced-Motion Guard
- **`deps`:** `["HVFS-01"]`
- **`blast_radius`:** `web/src/styles/editor.css`
- **Implementation Requirements:**
  1. **De-Boxed Archival Hero Layout Across All 3 Moods (`indigo`, `lilac`, `pop`):**
     - Remove the outer box chrome on `.jiwa-hero` (`background: transparent; border: 0; border-radius: 0; box-shadow: none; padding: var(--space-4) 0 var(--space-2);`) and set grid proportion (`grid-template-columns: minmax(0, 0.84fr) minmax(0, 1.16fr)` with generous `gap: var(--space-7)`) so the SVG stage breathes cleanly beside the typography.
     - Remove the dead `.jiwa-hero-eyebrow` rule.
     - Upgrade `.jiwa-hero-title` to `font-family: var(--font-display); font-size: clamp(36px, 4vw, 52px); line-height: 1.04; letter-spacing: -0.02em; font-optical-sizing: auto; color: var(--ink-primary);`.
     - De-box `.jiwa-hero-audition-card` into an integrated borderless audition bar (`background: transparent; border: 0; border-top: 1px solid var(--border-hairline); border-bottom: 1px solid var(--border-hairline); border-radius: 0; padding: var(--space-3) 0;`).
     - De-box `.jiwa-hero-preview-card` into a frameless architectural stage (`background: transparent; border: 0; border-radius: 0; box-shadow: none; padding: 0;`) with hairline `.jiwa-hero-preview-header` (`border-bottom: 1px solid var(--border-hairline);`) using existing mood tokens so `indigo`, `lilac`, and `pop` all render with crisp contrast.
  2. **Pure-CSS SVG Geometry & Dual-Layer GPU Motion (`@keyframes`):**
     - Style `.jiwa-flow-hub`, `.jiwa-flow-conduit` (`stroke-width: 1.5; opacity: 0.42; transition: opacity 180ms ease, stroke-width 180ms ease; cursor: pointer;`), `.jiwa-flow-staff` (`opacity: 1; transition: opacity 180ms ease; cursor: pointer;`), and `:focus-visible` outline on `.jiwa-flow-staff` for keyboard accessibility.
     - **Idle Motion (Zero `rAF`):**
       - `.jiwa-flow-pulse`: `stroke-width: 2.5; stroke-linecap: round; stroke-dasharray: 16 84; stroke-dashoffset: 100; opacity: 0.85; animation: jiwa-flow-pulse-idle 3.6s linear infinite; animation-delay: var(--pulse-delay, 0s);`
       - `@keyframes jiwa-flow-pulse-idle { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }`
       - `.jiwa-flow-playhead`: `fill: var(--accent-spark); fill-opacity: 0.14; opacity: 0; will-change: transform;`
       - `.jiwa-flow-ripple`: `fill: none; stroke-width: 1.4; opacity: 0; transform-box: fill-box; transform-origin: center;`
     - **120 BPM Audition Motion (`[data-playing="true"]`):**
       - `.jiwa-hero-voice-flow[data-playing="true"] .jiwa-flow-pulse`: switches to `animation: jiwa-flow-pulse-play 1s cubic-bezier(0.35, 0, 0.25, 1) infinite; animation-delay: var(--pulse-delay, 0s); opacity: 1;` (`@keyframes jiwa-flow-pulse-play { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }`).
       - `.jiwa-hero-voice-flow[data-playing="true"] .jiwa-flow-playhead`: `opacity: 1; animation: jiwa-flow-playhead-sweep 4s linear infinite;` (`@keyframes jiwa-flow-playhead-sweep { from { transform: translateX(0px); } to { transform: translateX(300px); } }` sweeping across 8 quarter notes at 120 BPM = 4.0s).
       - `.jiwa-hero-voice-flow[data-playing="true"] .jiwa-flow-ripple`: `animation: jiwa-flow-ripple-burst 4s ease-out infinite; animation-delay: var(--beat-delay, 0s);` (`@keyframes jiwa-flow-ripple-burst` peaking around beat onset with GPU `transform: scale(1)` → `scale(2.1)` and `opacity: 0.75` → `0`).
  3. **Voice Spotlight Dimming (`[data-spotlight]`):**
     - When `.jiwa-hero-voice-flow[data-spotlight="<role>"]` is active:
       - Active voice conduit, pulse, and staff (`[data-voice="<role>"]`) hold `opacity: 1` (and active conduit `stroke-width: 2.2`).
       - Inactive voices (`[data-voice]:not([data-voice="<role>"])`) dim cleanly to `opacity: var(--spotlight-dim)` (`0.28 <= 0.35`).
  4. **Responsive Mobile (`<= 959px`) & Existing Reduced-Motion Guard:**
     - Preserve single-column stacking at `@media (max-width: 959px)`, zero horizontal overflow (`min-width: 0; max-width: 100%`), and `>= 44px` (`var(--touch-target-min)`) on `.jiwa-hero-play-btn`, `.jiwa-hero-voice-btn`, `.jiwa-hero-cta`, and `.jiwa-studio-home-action-btn`.
     - Append `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`, `.jiwa-flow-conduit`, and `.jiwa-flow-staff` directly inside the **existing** `@media (prefers-reduced-motion: reduce)` block at the bottom of `web/src/styles/editor.css` (`animation: none !important; transition: none !important;`), keeping static `[data-spotlight]` opacity (`1` vs `var(--spotlight-dim)`) completely intact.
- **`oracle`:**
  ```bash
  python3 - <<'EOF'
import re
css = open("web/src/styles/editor.css", encoding="utf-8").read()
for tok in [".jiwa-flow-conduit", ".jiwa-flow-pulse", ".jiwa-flow-playhead", ".jiwa-flow-ripple", "@keyframes", "data-spotlight"]:
    assert tok in css, f"missing {tok}"
m = re.search(r"@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*?)\n\}", css)
assert m and "jiwa-flow-" in m.group(1), "missing jiwa-flow-* in first reduced-motion block"
assert len(re.findall(r"@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)", css)) == 1, "duplicate reduced-motion block"
print("CSS oracle checks passed")
EOF
  npm --prefix web run build
  ```
- **`done_when`:** All pure-CSS flow tokens, distinct idle/playing `@keyframes`, `[data-spotlight]` dimming, and single `@media (prefers-reduced-motion: reduce)` block pass validation and `npm --prefix web run build` succeeds cleanly.

---

### `HVFS-03` — Dual-Viewport, Live Audition, Spotlight & Reduced-Motion E2E Suite
- **`deps`:** `["HVFS-02"]`
- **`blast_radius`:** `web/e2e/studio-home-landing.spec.ts`
- **Implementation Requirements:**
  1. **Reusable Geometry & Opacity Helpers (at top of `web/e2e/studio-home-landing.spec.ts`, each `<= 50 LOC`, total file `<= 500 LOC`):**
     - Add `assertVoiceFlowStageGeometry(page)` verifying:
       - `[data-testid="hero-voice-flow-svg"]` is visible with `box.width > 0` and `box.height > 0`, and its right edge fits within `window.innerWidth + 1`.
       - Exactly 4 `.jiwa-flow-conduit` paths and 4 `.jiwa-flow-staff` groups (`soprano`, `alto`, `tenor`, `bass`) exist and every single one has a non-null bounding box with `width > 0` and `height > 0`.
     - Add `assertSpotlightContrast(page, activeRole)` using `expect.poll(...)` over `getComputedStyle(el).opacity` on all 4 `.jiwa-flow-staff[data-voice]` elements to assert `activeRole` settles at `1` (`>= 0.99`) and each of the other 3 voices settles at `<= 0.35`.
  2. **Desktop `1280×800` & Mobile `390×844` Voice-Flow Geometry + Lazy Isolation:**
     - In Test 1 (set viewport to `1280×800`), run `assertVoiceFlowStageGeometry(page)` alongside all existing Studio Home assertions (no eyebrow pill, 6 template labels, zero hymn copy, zero `arrange-`/`agent-` eager chunks, zero errors).
     - In Test 6 (`390×844`), run `assertVoiceFlowStageGeometry(page)` alongside `assertHeaderAndNoOverflow(page)`, `>= 44px` touch target assertions (including `hero-play-btn`, `hero-audition-soprano`, `hero-open-score-btn`, `hero-connect-agent-btn`), and shared-link parity checks.
  3. **Live Audition Animation & Button + SVG Voice-Lane Spotlight (Test 2):**
     - Verify `[data-testid="hero-voice-flow-svg"]` starts with `data-playing="false"`.
     - Click `[data-testid="hero-play-btn"]`, wait for `data-playing="true"` on `[data-testid="hero-voice-flow-svg"]`, and verify computed `animationName` on `.jiwa-flow-pulse` is non-`"none"` (specifically matching the playing keyframe) and `.jiwa-flow-playhead` has non-`"none"` `animationName`.
     - Click `[data-testid="hero-audition-soprano"]`, assert `data-spotlight="soprano"` on `[data-testid="hero-voice-flow-svg"]`, and run `assertSpotlightContrast(page, "soprano")` (`1` on Soprano, `<= 0.35` on Alto/Tenor/Bass).
     - Click interactive SVG voice lane `.jiwa-flow-staff[data-voice="bass"]` (or `[data-testid="hero-audition-bass"]`), assert `data-spotlight="bass"`, and run `assertSpotlightContrast(page, "bass")`.
     - Keep the 1-click `[data-testid="hero-open-score-btn"]` → `waitForOdeToJoyEngraved(page)` flow intact.
  4. **Reduced Motion Emulation Test (New Test 7):**
     - Launch a page with `reducedMotion: "reduce"` (`await page.emulateMedia({ reducedMotion: "reduce" })`), navigate to `/` at `1280×800`, wait for Studio Home and `assertVoiceFlowStageGeometry(page)`.
     - Verify `.jiwa-flow-pulse` computed `animationName === "none"` while idle.
     - Click `[data-testid="hero-play-btn"]`, wait for `data-playing="true"`, and verify `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, and `.jiwa-flow-ripple` all still report `animationName === "none"`.
     - Click `[data-testid="hero-audition-soprano"]`, assert `data-spotlight="soprano"`, and run `assertSpotlightContrast(page, "soprano")` proving static spotlight contrast (`1` vs `<= 0.35`) remains crisp without animations.
     - Assert zero console/page/HTTP `>= 400` errors.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/e2e/studio-home-landing.spec.ts)" -le 500 && \
  npm --prefix web run build && \
  npx --prefix web playwright test e2e/studio-home-landing.spec.ts --reporter=list
  ```
- **`done_when`:** `web/e2e/studio-home-landing.spec.ts` (`<= 500 LOC`) passes all 7 tests deterministically against the freshly built `vite preview` bundle with zero console/page/HTTP errors.

---

### `HVFS-04` — Full Oracle, Regression, Bundle Budget & Guardrail Gate
- **`deps`:** `["HVFS-03"]`
- **`blast_radius`:** Verification-only (zero source edits; proves all 6 checks of both goal oracles, `docs/ontology.cue`, `AGENTS.md`, and Charter Path Guardrails).
- **Implementation Requirements:**
  1. Run `./scripts/goal-harmonic-flow-hero-oracle.sh` and confirm exit `0` with `6/6` checks (`BIZWF_ORACLE_METRIC=100.00`).
  2. Run `./scripts/goal-studio-home-oracle.sh` and confirm exit `0` with `6/6` checks (`BIZWF_ORACLE_METRIC=100.0`).
  3. Run `bizwf ontology check` and confirm `0` violations.
  4. Verify `git diff --name-only main` contains ONLY allowed files (`emptyPresetView.ts`, `editor.css`, `chromeViews.test.ts`, `studio-home-landing.spec.ts`, and `docs/epics/harmonic-voice-flow-stage-and-e2e/**`), with zero changes to forbidden/protected paths (`pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/package.json`, `web/package-lock.json`, `docs/ontology.cue`, `.bizwf/goals/**`, `scripts/**`).
- **`oracle`:**
  ```bash
  ./scripts/goal-harmonic-flow-hero-oracle.sh && \
  ./scripts/goal-studio-home-oracle.sh && \
  bizwf ontology check && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  test -z "$(git diff --name-only main -- pkg/core web/src/editor/domain/ports.ts web/src/editor/adapters/editorShell.ts web/src/editor/adapters/heroAuditionController.ts web/package.json web/package-lock.json docs/ontology.cue .bizwf scripts)"
  ```
- **`done_when`:** Both goal oracles report `100%` (`6/6`), `bizwf ontology check` exits `0`, `ports.ts` remains at `15` interfaces, and zero forbidden/protected paths are modified.
