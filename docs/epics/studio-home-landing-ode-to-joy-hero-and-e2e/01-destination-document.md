# 01. Destination Document — `studio-home-landing-ode-to-joy-hero-and-e2e`

> **Epic:** `studio-home-landing-ode-to-joy-hero-and-e2e` (`jiwa` — Goal `studio-home-landing-and-ode-to-joy-hero`, `.bizwf/goals/studio-home-landing-and-ode-to-joy-hero/charter.md`, Vertical Epic 1 of 2)  
> **Workflow Track:** `--type swe` (multi-domain UI/session/playback/E2E slice across `web/src/editor/domain/`, `web/src/editor/adapters/`, `web/src/styles/editor.css`, unit tests, and Playwright dual-viewport E2E)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`

- **Goal:** `studio-home-landing-and-ode-to-joy-hero` (`.bizwf/goals/studio-home-landing-and-ode-to-joy-hero/charter.md`)
- **Rationale:** Deliver the complete Figma/MuseScore-style Studio Home landing, real 16-bar Beethoven *Ode to Joy* SATB hero audition (compiled via `pkg/core` from `web/public/demos/ode-to-joy.jiwa.json` rather than a 1-bar stub), Return-to-Home navigation in File Menu and Command Palette, direct MCP onboarding entry from Studio Home, preserved `#s=` shared-link Rehearse bypass with zero Arrange/Agent lazy chunks, unit tests, and the Playwright dual-viewport E2E suite (`web/e2e/studio-home-landing.spec.ts`). Shipping the full implementation together with its Playwright verification in one cohesive SWE epic moves the oracle directly from 3/6 (50.0%) to 6/6 (100.0%), validates Desktop 1440×900 and Mobile 390×844 layout/chunk invariants before merge, and preserves the second epic slot as a safety buffer for any live-deployment follow-up.

## Target Paths

- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/agentBridgePolicy.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/agentBridgeModalView.ts`
- `web/src/editor/adapters/sheetViewport.ts`
- `web/src/editor/adapters/lazyStudioPanels.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts`
- `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/e2e/studio-home-landing.spec.ts`

## Verification Criteria

- Opening bare `/` (no `#s=` hash and no `?preset=` query) renders `[data-testid="studio-home"]` cleanly with `.jiwa-sheet` hidden while warming WASM/Verovio and prefetching `web/public/demos/ode-to-joy.jiwa.json`; zero legacy `'Abide With Me'` or `'W. H. Monk'` copy remains in `web/src/editor/adapters/emptyPresetView.ts`.
- `[data-testid="hero-play-btn"]` auditions the real 16-bar Beethoven *Ode to Joy* SATB score compiled through `pkg/core` (from lazily fetched `ode-to-joy.jiwa.json`, replacing the 1-bar 4-chord stub) with per-voice S/A/T/B preview/spotlight controls, and `[data-testid="hero-open-score-btn"]` opens the full 16-bar score (`>= 60` SVG notes, title `'Ode to Joy'`) in 1 click.
- Studio Home groups New Templates (`SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano`), Import Score (`.musicxml`/`.mxl` and `.jiwa.json`), and `[data-testid="hero-connect-agent-btn"]` which opens Agent Studio directly on the Connect Agent (MCP) onboarding tab even when no score is loaded.
- `ChromeHeaderView` (`jiwa ▾` File Menu) and `CommandPaletteView` (`Cmd+K`) expose `'Studio Home'` navigation that returns cleanly to `[data-testid="studio-home"]` while respecting dirty-discard confirmation when unsaved edits exist.
- Opening any `#s=1...` shared rehearsal link bypasses Studio Home straight into Rehearse mode with 0 `arrange-` and 0 `agent-` lazy JS chunks fetched.
- `web/src/editor/domain/ports.ts` remains untouched, all `web/src/editor/domain/*.ts` files stay `<= 500` LOC and DOM-free, `web/src/styles/editor.css` uses `tokens.css` `--space-*` tokens with zero external CDN assets, and `web/dist/assets/index-*.js` remains `<= 160 KB` raw and `<= 60 KB` gzipped with `>= 4` split chunks.
- `./scripts/goal-studio-home-oracle.sh` exits 0 with `BIZWF_ORACLE_METRIC=100.0` and `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True` (covering Go core tests + WASM size, bundle budget, Studio Home contracts & navigation, `npm` typecheck + Vitest unit tests, and Playwright `web/e2e/studio-home-landing.spec.ts` across Desktop 1440×900 and Mobile 390×844 with zero horizontal overflow, header `<= 40px`, and zero console/page/HTTP errors).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
The previous goal replaced the bare `/` landing experience with direct auto-loading of *Ode to Joy* onto `.jiwa-sheet` (`bootBareWithDemo` in `editorShell.ts`). While fast, it removed the Figma/MuseScore-style entry point where users can:
1. Audition the featured 16-bar secular SATB arrangement (*Beethoven — Ode to Joy*) with per-voice S/A/T/B controls before opening the editor (`emptyPresetView.ts` still contains a 1-bar 4-chord `HERO_CADENCE_STEPS` stub and `data-testid="hero-screen"` instead of `studio-home`).
2. Choose between grouped New Templates, Import Score (`.musicxml`/`.mxl` and `.jiwa.json`), or direct **Connect Agent (MCP)** onboarding (`hero-connect-agent-btn`) without first loading a score.
3. Return to Studio Home from an open score via `jiwa ▾` File Menu or `Cmd+K` Command Palette with dirty-discard protection.

### Target Outcome & Measurable Exit Criteria
Deliver a single cohesive SWE epic that moves `./scripts/goal-studio-home-oracle.sh` to **6/6 (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`)**:

1. **Studio Home Landing on Bare `/`:**
   - Bare `/` (no `#s=` hash, no `?preset=`) renders `[data-testid="studio-home"]` with `.jiwa-sheet` hidden, while warming WASM/Verovio and prefetching `ode-to-joy.jiwa.json` in the background.
   - Styled strictly with `tokens.css` `--space-*` tokens, zero external CDN assets, and zero legacy `'Abide With Me'` / `'W. H. Monk'` copy.
2. **Real 16-Bar *Ode to Joy* Hero Audition & 1-Click Open:**
   - `[data-testid="hero-play-btn"]` auditions the real 16-bar Beethoven *Ode to Joy* SATB score compiled via `pkg/core` from the prefetched `ode-to-joy.jiwa.json` (replacing the 1-bar 4-chord stub), with S/A/T/B voice preview/spotlight controls.
   - `[data-testid="hero-open-score-btn"]` opens the full 16-bar *Ode to Joy* score in 1 click (`>= 60` SVG `g.note` elements, title `"Ode to Joy"`).
3. **Grouped Start Cards & Score-Optional MCP Onboarding:**
   - Grouped *New Templates* (`SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano`), *Import Score* (`.musicxml`/`.mxl`, `.jiwa.json`), and `[data-testid="hero-connect-agent-btn"]` opening Agent Studio directly on the MCP onboarding tab even when `score === null`.
4. **Return-to-Home Navigation:**
   - `ChromeHeaderView` (`jiwa ▾` File Menu) and `CommandPaletteView` (`Cmd+K`) expose `'Studio Home'`, returning cleanly to `[data-testid="studio-home"]` (stopping playback and prompting dirty-discard confirmation when unsaved edits exist).
5. **Preserved `#s=` Rehearse Bypass, Bundle Budget & Dual-Viewport Parity:**
   - `#s=1...` shared links bypass Studio Home straight into Rehearse mode with **0** `arrange-` and **0** `agent-` lazy JS chunks fetched.
   - `index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks); `ports.ts` untouched; all `web/src/editor/domain/*.ts <= 500` LOC.
   - `web/e2e/studio-home-landing.spec.ts` passes across Desktop (`1440×900`) and Mobile (`390×844`) with header `<= 40px`, zero horizontal overflow, and zero console/page/HTTP `>= 400` errors.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Spans domain state/policies (`actions.ts`, `effects.ts`, `agentBridgePolicy.ts`, `editorSession.ts`), UI adapters (`emptyPresetView.ts`, `chromeHeaderView.ts`, `commandPaletteView.ts`, `agentBridgeModalView.ts`, `editorShell.ts`, `lazyStudioPanels.ts`), CSS (`editor.css`), unit tests, and a new dual-viewport Playwright E2E suite (`studio-home-landing.spec.ts`).
- **`dev_needed: true` | `fe_needed: true`**: Full frontend domain/adapter/CSS + E2E implementation required; `pkg/core/**` is forbidden and untouched.
- **`state_diagram_needed: true`**: Explicit state transitions exist between bare `/` boot (`EmptyPresetPicker`), active score editing (`ScoreLoaded`), dirty-discard Return-to-Home confirmation, score-optional Agent Studio MCP modal, and `#s=` Rehearse bypass/airgap.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A direct audit of `web/src/editor/` and `scripts/goal-studio-home-oracle.sh` surfaced **five concrete architectural hazards** to design around up front:

1. **`editorSession.ts` LOC Ceiling Hazard (`482 / 500` LOC):**
   - *Empirical finding:* `web/src/editor/domain/editorSession.ts` is already at **482 LOC** (only 18 lines below the 500 LOC domain-file cap).
   - *Decision:* Keep Return-to-Home and score-optional MCP modal logic out of `editorSession.ts` beyond minimal action dispatch wiring; place Agent Studio tab/open-without-score rules in `agentBridgePolicy.ts` (`401 LOC`) and keep `editorSession.ts <= 500 LOC`.
2. **Agent Studio Score-Null Guard vs. Rehearse Airgap (`agentBridgePolicy.ts`):**
   - *Empirical finding:* `CanOpenAgentBridgeSpec` currently gates opening Agent Studio; opening `[data-testid="hero-connect-agent-btn"]` from Studio Home happens while `substate === "EmptyPresetPicker"` and `score === null`.
   - *Decision:* Allow `OpenAgentBridge` with an optional `initialTab: "mcp"` when `substate === "EmptyPresetPicker"` (non-Rehearse), while keeping `applyRehearseAirgap` strictly enforced on `#s=` Rehearse mode so 0 `agent-` chunks ever load on shared links.
3. **Real 16-Bar Audition Before WASM/Demo Finishes Warming (`editorShell.ts` & `emptyPresetView.ts`):**
   - *Empirical finding:* `emptyPresetView.ts` currently uses a synchronous 4-chord `HERO_CADENCE_STEPS` stub (`2150ms`) and `data-testid="hero-screen"`. Compiling the real 16-bar `ode-to-joy.jiwa.json` through `pkg/core` is async on cold boot.
   - *Decision:* Prefetch `ode-to-joy.jiwa.json` and warm WASM in parallel while Studio Home is painted; `hero-play-btn` awaits the shared warm/prefetch promise if clicked during the first few hundred ms, compiles the real 16-bar score via `pkg/core`, and plays it with S/A/T/B voice spotlighting (stopping cleanly when leaving Studio Home).
4. **Bare `/` Boot Change vs. Existing Unit Tests (`editorShell.test.ts`, `chromeViews.test.ts`):**
   - *Empirical finding:* `editorShell.ts` currently calls `bootBareWithDemo(demoPromise)` on bare `/`, and unit tests from the prior goal may assert that bare `/` auto-loads the demo onto `.jiwa-sheet`.
   - *Decision:* Update bare `/` boot in `editorShell.ts` to stay on `EmptyPresetPicker` (`[data-testid="studio-home"]`) with `.jiwa-sheet` hidden while warming WASM + prefetching `ode-to-joy.jiwa.json`, and update affected unit tests cleanly (`check:web-typecheck-and-unit-tests`).
5. **Entry Bundle Budget & `ports.ts` Immutability:**
   - *Empirical finding:* `index-*.js` must remain `<= 160 KB` raw and `<= 60 KB` gzipped with `>= 4` split chunks, and `ports.ts` must remain completely untouched.
   - *Decision:* Keep `AgentBridgeModalView` and other studio panels behind `LazyStudioPanels` dynamic imports so `[data-testid="hero-connect-agent-btn"]` lazy-loads `agent-*.js` only on click, never bloating `index-*.js`.

---

## Nominated Research Council Experts

`nominated_personas: ["frontend-domain-state-architect", "web-audio-and-wasm-boot-engineer", "ui-ux-and-responsive-css-architect", "playwright-e2e-and-qa-verification-engineer"]`

1. **`frontend-domain-state-architect`**: Reviews `actions.ts`, `effects.ts`, `agentBridgePolicy.ts`, and `editorSession.ts` for clean state transitions (bare `/` Studio Home, Return-to-Home dirty-discard guard, score-optional MCP tab opening, `#s=` Rehearse airgap), strict `<= 500 LOC` domain discipline, and zero `ports.ts` changes.
2. **`web-audio-and-wasm-boot-engineer`**: Reviews background WASM/Verovio warming, `ode-to-joy.jiwa.json` prefetching, real 16-bar `pkg/core` hero audition + S/A/T/B voice spotlighting, and clean audio teardown when opening a score or leaving Studio Home.
3. **`ui-ux-and-responsive-css-architect`**: Reviews the Figma/MuseScore-style Studio Home layout in `emptyPresetView.ts` and `editor.css` (`tokens.css` `--space-*` tokens, grouped Templates/Import/MCP cards, `ChromeHeaderView` + `CommandPaletteView` Return-to-Home, Desktop `1440×900` & Mobile `390×844` parity with header `<= 40px` and zero horizontal overflow).
4. **`playwright-e2e-and-qa-verification-engineer`**: Reviews `web/e2e/studio-home-landing.spec.ts`, updated Vitest suites, lazy-chunk isolation (`0` `arrange-`/`agent-` chunks on `#s=`), entry JS bundle budget (`<= 160 KB` raw / `<= 60 KB` gzipped), and full `6/6` oracle pass (`./scripts/goal-studio-home-oracle.sh`).
