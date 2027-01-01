---
goal_id: studio-home-landing-and-ode-to-joy-hero
repo_slug: edCariadhy/jiwa
max_epics: 2
metric_direction: higher
---

# Figma-Style Studio Home Landing, Real 16-Bar Ode to Joy Hero & Shared-Link Rehearse Bypass

Restore a crisp Figma/MuseScore-style **Studio Home** landing screen on bare `/` while keeping shared `#s=` rehearsal links instant and zero-click, upgrading the hero audition from a 1-bar stub to the real 16-bar secular **Beethoven — *Ode to Joy*** SATB score, and preserving the fast code-split entry JS budget (`<= 160 KB` raw / `<= 60 KB` gzipped).

1. **Figma-Style Studio Home on Bare `/` (`web/src/editor/adapters/emptyPresetView.ts`, `editorShell.ts`):**
   - Opening bare `/` (no `#s=` hash and no `?preset=` query) lands cleanly on `[data-testid="studio-home"]` using the formal 4px spacing system (`tokens.css` `--space-*`), allowing instant first paint while WASM and Verovio warm cleanly.
   - **Featured Secular Demo Card:** Replaces all legacy hymn copy (`Abide With Me` / `W. H. Monk`) and the fake 1-bar preview stub with **Ludwig van Beethoven — *Ode to Joy* (16-bar SATB · D Major)**:
     - **`[data-testid="hero-play-btn"]`:** Auditions the real 16-bar *Ode to Joy* SATB arrangement (using the lazily fetched `web/public/demos/ode-to-joy.jiwa.json` compiled through `pkg/core`, not a 1-bar 4-chord stub) with per-voice S/A/T/B preview controls.
     - **`[data-testid="hero-open-score-btn"]`:** Opens the full 16-bar *Ode to Joy* score directly in the editor in 1 click.
   - **Grouped Start Cards:** Cleanly grouped *New Templates* (`SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano`), *Import Score* (`.musicxml`/`.mxl` and `.jiwa.json`), and a quick **`[data-testid="hero-connect-agent-btn"]`** card that opens the Agent Studio directly on the MCP onboarding tab.
2. **Return-to-Home Navigation (`web/src/editor/adapters/chromeHeaderView.ts`, `commandPaletteView.ts`):**
   - Add a **`Studio Home`** item inside the `jiwa ▾` File Menu (and `Cmd+K` Command Palette) that cleanly returns to `[data-testid="studio-home"]` (respecting dirty-discard confirmation when unsaved edits exist).
3. **Instant Shared-Link Rehearse Bypass (`#s=1...`):**
   - Opening any `#s=1...` rehearsal link continues to bypass Studio Home completely and renders straight into Rehearse mode with **0** Arrange/Agent lazy chunks fetched.
4. **Budget & Dual-Viewport Parity Preserved:**
   - Keep `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks), keep `ports.ts` at exactly `15` `export interface` blocks, and verify both Desktop (`1440×900`) and Mobile (`390×844`) with zero horizontal overflow (`scrollWidth <= innerWidth`), header `<= 40px`, and zero console/page errors.

## Scope & Paths

- **Allowed:** `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden:** `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Oracle:** `./scripts/goal-studio-home-oracle.sh` (`metric_direction: higher`, 6/6 checks = 100.0%)
- **Verify:** `./scripts/goal-verify.sh` (Desktop `1440×900` + Mobile `390×844` live on GitHub Pages)
- **Budget:** `max_epics: 2`

## Pass Bar (6/6 Deterministic Checks)

1. `check:go-core-zero-regression` — `go test -race -count=1 ./pkg/core/...` passes and `jiwa-core.wasm` stays `< 2.5 MB` gzipped.
2. `check:entry-js-bundle-budget-preserved` — `npm --prefix web run build` preserves `index-*.js <= 160 KB` raw and `<= 60 KB` gzipped with `>= 4` split chunks.
3. `check:studio-home-contracts-and-navigation` — `emptyPresetView.ts` contains `studio-home`, `hero-open-score-btn`, `hero-play-btn`, `hero-connect-agent-btn`, and `Ode to Joy` (with zero `Abide With Me` copy), and `chromeHeaderView.ts` exposes `Studio Home` navigation.
4. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly (updating any legacy tests that assumed bare `/` bypassed Studio Home).
5. `check:e2e-studio-home-and-real-ode-to-joy-demo` — Playwright `web/e2e/studio-home-landing.spec.ts` opens bare `/`, verifies Studio Home renders with *Ode to Joy* (no legacy hymn text), tests `▶ Audition` and 1-click `Open Demo` (`>= 60` SVG notes, title `"Ode to Joy"`), verifies returning via `jiwa ▾ -> Studio Home`, and verifies `hero-connect-agent-btn` opens the MCP onboarding tab.
6. `check:e2e-shared-link-bypass-and-dual-viewport-parity` — Same Playwright E2E verifies `#s=` shared links bypass Studio Home straight into Rehearse with 0 Arrange/Agent lazy chunks, and verifies Desktop (`1440×900`) + Mobile (`390×844`) zero horizontal overflow and zero console/page errors.

## Locked Contracts

- **ISP Gate (`web/src/editor/domain/ports.ts`):** Keep exactly `15` `export interface` blocks (`<= 4` methods each).
- **Offline-First & Spacing System:** Use `web/src/styles/tokens.css` `--space-*` tokens with zero external CDN fonts or scripts.
