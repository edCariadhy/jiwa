# 06. Software Implementation — `core` (`harmonic-voice-flow-stage-and-e2e`)

> **Epic:** `harmonic-voice-flow-stage-and-e2e` (`jiwa` — Goal: `studio-home-harmonic-flow-hero`, `--type fast`)  
> **Bounded Domain:** `core`  
> **Upstream Contracts:** [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)

## 1. Summary of Changes

Implemented all four vertical tasks (`HVFS-01` through `HVFS-04`) strictly within the 4 declared write-scope files, keeping all forbidden/protected paths untouched (`pkg/core/**`, `web/src/editor/domain/ports.ts` locked at `15` interfaces, `editorShell.ts`, `heroAuditionController.ts`, `web/package.json`, `web/package-lock.json`, `docs/ontology.cue`, `.bizwf/goals/**`, `scripts/**`).

### Modified Files (4)

| File | LOC | Change Summary |
| --- | ---: | --- |
| `web/src/editor/adapters/emptyPresetView.ts` | 489 (`<= 500`) | Removed `.jiwa-hero-eyebrow` pill; replaced static placeholder preview SVG with interactive `[data-testid="hero-voice-flow-svg"]` featuring the Score AST hub + dotted MCP/Agent feeder arc, 4 `non-scaling-stroke` cubic Bezier `.jiwa-flow-conduit` paths, 4 `pathLength="100"` `.jiwa-flow-pulse` overlays, 4 `.jiwa-flow-staff` SATB groups with authentic 2-bar D-Major *Ode to Joy* noteheads sourced from `web/public/demos/ode-to-joy.jiwa.json`, 32 `.jiwa-flow-ripple` halos, and `.jiwa-flow-playhead` beam. Synced `data-playing`, `data-spotlight`, and `aria-pressed` in `syncAuditionUi`; wired pointer clicks on conduits/staves and `Enter`/`Space` keys on staves to `toggleVoice(role)`. Preserved 1-arg constructor safety and all Studio Home `data-testid`s and labels. |
| `web/src/styles/editor.css` | 2163 | De-boxed `.jiwa-hero`, `.jiwa-hero-audition-card`, and `.jiwa-hero-preview-card` onto the studio ground across `indigo`/`lilac`/`pop` moods with `Newsreader` `clamp(36px, 4vw, 52px)` display type and hairline borders; removed dead `.jiwa-hero-eyebrow` rule; added pure-CSS GPU `@keyframes` with distinct names for idle pulse drift (`jiwa-flow-pulse-idle`) vs. 120 BPM auditioning (`jiwa-flow-pulse-play`, `jiwa-flow-playhead-sweep`, `jiwa-flow-ripple-burst`); added `[data-spotlight]` dimming (`1` vs `var(--spotlight-dim)` `0.28 <= 0.35`); appended `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, `.jiwa-flow-ripple`, `.jiwa-flow-conduit`, and `.jiwa-flow-staff` inside the **single existing** `@media (prefers-reduced-motion: reduce)` block. Preserved `>= 44px` mobile touch targets. |
| `web/src/editor/adapters/__tests__/chromeViews.test.ts` | +65 | Added TDD unit test (`HVFS-01`) asserting eyebrow removal, 1-arg constructor safety, exact SVG topology (4 cubic Bezier `non-scaling-stroke` conduits, 4 pulses, 4 SATB staves, hub, playhead, 32 ripples), `data-playing`/`data-spotlight`/`aria-pressed` state sync, and pointer/keyboard lane toggles (`tenor` click, `bass` Enter, `alto` conduit click). |
| `web/e2e/studio-home-landing.spec.ts` | 395 (`<= 500`) | Added `assertVoiceFlowStageGeometry` and `assertSpotlightContrast` (`expect.poll` over settled computed opacity); updated Test 1 to `1280×800` asserting voice-flow geometry and eyebrow removal; extended Test 2 to assert `data-playing="false" -> "true"`, distinct playing `animationName` (`jiwa-flow-pulse-play`, `jiwa-flow-playhead-sweep`), button spotlight (`soprano`), and SVG lane click spotlight (`bass`); extended Test 6 (`390×844`) with voice-flow geometry and `>= 44px` `hero-audition-soprano` touch target; added Test 7 verifying `reducedMotion: "reduce"` forces `animationName === "none"` on idle pulse and playing pulse/playhead/ripple while preserving static spotlight contrast (`1` vs `<= 0.35`). |

## 2. Verification & Oracle Evidence

| Check | Result |
| --- | --- |
| `HVFS-01` TDD Red (`vitest` before implementation) | Failed as expected (`.jiwa-hero-eyebrow` present) |
| `HVFS-01` Oracle (`emptyPresetView.ts <= 500`, `ports.ts == 15`, `tsc --noEmit`, `chromeViews.test.ts`) | PASS (`15/15` unit tests, 0 type errors) |
| `HVFS-02` Oracle (CSS tokens, single reduced-motion block, `vite build`) | PASS (`index-CU93363h.js`: `101,811 B` raw / `27,922 B` gzipped, `11` split JS chunks) |
| `HVFS-03` Oracle (`studio-home-landing.spec.ts <= 500`, `playwright test`) | PASS (`7/7` tests passed in `7.9s`) |
| `./scripts/goal-harmonic-flow-hero-oracle.sh` | PASS (`6/6`, `BIZWF_ORACLE_METRIC=100.00`) |
| `./scripts/goal-studio-home-oracle.sh` | PASS (`6/6`, `BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) |
| `bizwf ontology check --repo /home/edcariadhy/projects/jiwa` | PASS (`215` files checked, `0` violations) |
| Forbidden/Protected path diff audit (`pkg/core`, `ports.ts`, `editorShell.ts`, `heroAuditionController.ts`, `package*.json`, `docs/ontology.cue`, `.bizwf`, `scripts`) | PASS (zero changes) |
