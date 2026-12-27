# 01. Destination Document — `indigo-theme-hero-beat-click-and-8voice-web`

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, `.bizwf/goals/free-choral-wedge/charter.md`, Vertical Epic 2)  
> **Workflow Track:** `--type swe` (multi-domain web foundation spanning design tokens, 8-voice contracts/domain state, beat-click SVG overlay projection, asymmetric first-run hero, compact chrome, and test stabilization)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `free-choral-wedge` (`.bizwf/goals/free-choral-wedge/charter.md`)
- **Rationale:** Core Go 8-voice SSAATTBB divisi and rehearsal link codecs are complete (2/11 oracle checks passing). The highest-leverage next slice lands the foundational web layer that unlocks 5 additional oracle checks (bringing the metric from 18.18% to 63.64%) while cleanly decoupling the Rehearse Dock/Mobile Stage/Share Sheet (Epic 3) and Offline WAV Stem Exporter (Epic 4): (1) locked Indigo 2026 + Lilac + Pop offline design tokens, chromatic voice tokens, reduced-motion rules, and 1..12 CSS spotlight support; (2) 8-voice SSAATTBB web contracts, collision-free divisi link resolution/encoding, 1..9 Rehearse shortcuts, and non-overlapping 8-voice stage coordinates; (3) beat-clicking (non-sliding) PlayheadInterpolationStrategy with active-bar glow; (4) Asymmetric 60/40 First-Run Audition Hero; (5) compact Studio Mood A/B switcher and jargon-free Rehearse header chrome; and (6) stabilizing web unit tests including gate2Parity parallel-load flakiness.

## Target Paths

- `web/index.html`
- `web/src/main.ts`
- `web/src/contracts/score.ts`
- `web/src/contracts/interop.ts`
- `web/src/styles/tokens.css`
- `web/src/styles/editor.css`
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/rehearsalState.ts`
- `web/src/editor/domain/keyIntentPolicy.ts`
- `web/src/editor/domain/overlayProjector.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/adapters/svgOverlayRenderer.ts`
- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/domain/__tests__/overlayProjector.test.ts`
- `web/src/editor/domain/__tests__/valueObjects.test.ts`
- `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/core-client/__tests__/gate2Parity.test.ts`
- `web/e2e/ac17-rehearsal-link-mobile.spec.ts`

## Verification Criteria

- `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly with zero failures, including dedicated unit tests for beat-clicking playhead snapping (identical `x` at `progressInEvent=0.05` and `0.85`), collision-free 8-voice divisi focus encode/decode (`s1..b2` and `part:<id>`), Rehearse `1..9` digit shortcuts, Studio Mood hydration/persistence, and reliable non-flaky `gate2Parity` execution under full Vitest runs.
- `web/src/styles/tokens.css`, `web/src/styles/editor.css`, and `web/index.html` define locked Indigo 2026 tokens (`#161748`, `#EEF2F7`, `#FCFCFA`), chromatic S/A/T/B voice tokens (`--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`), all 3 themes (`data-theme="indigo"`, `"lilac"`, `"pop"`), CSS spotlight dimming rules for staves `1..12` (covering 7 and 8), `@media (prefers-reduced-motion: reduce)`, zero CSS X-slide transition on `.jiwa-playhead`, and zero external CDN font/stylesheet URLs.
- `PlayheadInterpolationStrategy` in `web/src/editor/domain/overlayProjector.ts` snaps strictly to active event `anchorX` (zero linear interpolation by `progressInEvent`), prefers the spotlighted part when active, quantizes measure fallback to discrete beat steps, emits beat onset metadata, and `SvgOverlayRenderer` renders `.jiwa-active-bar-glow` (`data-testid="active-bar-glow"`).
- Offline Playwright check at `1440x900` passes `check:e2e-asymmetric-first-run-hero`: `/?audio=synth` renders `[data-testid="hero-screen"]` in a 2-column asymmetric split above the 900px fold (`hero-play-btn.x < hero-preview-card.x`, preview bottom `<= 900`) with `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, S/A/T/B quick audition buttons, and `"Abide With Me (Demo)"` opening `>= 80` SVG `g.note` elements with zero console/page/HTTP errors.
- Offline Playwright check at `1440x900` passes `check:e2e-studio-moods-and-rehearse-copy`: defaults to `data-theme="indigo"`, keeps `.jiwa-header` height `<= 40px` and `.jiwa-header-control` count `<= 6`, switches and persists `mood-btn-lilac`/`mood-btn-pop` across reload via `localStorage("jiwa:studio-mood")`, hydrates `?theme=pop`, removes visible `"Share #s="`, `"Cmd+K"`, and `"Fork to Arrange"` text in Rehearse view, and keeps `"jiwa ▾"` file menu with `"New: Single Melody"` and `"New: SSAATTBB Divisi (8-Part)"`.
- `./scripts/goal-rehearsal-ux-oracle.sh` passes at least 7/11 checks (`go-core-zero-regression`, `ssaattbb-8voice-divisi-core-and-links`, `web-typecheck-and-unit-tests`, `design-tokens-and-offline-fonts`, `beat-click-playhead-contract`, `e2e-asymmetric-first-run-hero`, `e2e-studio-moods-and-rehearse-copy`) with zero Go core or WASM regressions.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/index.html`, `web/src/**`, `web/public/fonts/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Although Epic 1 (`ssaattbb-8voice-divisi-core-and-links`) landed 8-voice `ssaattbb-choir` and divisi rehearsal link tokens in `pkg/core/score`, the `web/` application still reflects the legacy 4-part SaaS-blue editor:
1. **Legacy Visual System & Missing Studio Moods:** `web/src/styles/tokens.css` uses generic SaaS blue (`#2563EB`) with no chromatic S/A/T/B voice tokens, no `data-theme="indigo" | "lilac" | "pop"` switcher, no `@media (prefers-reduced-motion: reduce)` guards, and CSS spotlight dimming only covers staves `1..6` (leaving staves 7–8 undimmed).
2. **8-Voice Divisi Collisions in Web Domain:** `web/src/contracts/` lacks `"ssaattbb-choir"` and divisi focus types; `RehearsalState.fromRehearsalLinkParams` resolves focus only by `PartRole` (collapsing `S2` into `S1` and `T2` into `T1`); `CHORAL_ARC_DEFAULTS` places sibling divisi parts on identical `(x, y)` coordinates; and `KeyIntentPolicy` only binds digits `1–5`.
3. **Sliding Playhead Instead of Beat-Clicking Caret:** `PlayheadInterpolationStrategy.project` linearly interpolates `x` using `progressInEvent` / `progressInMeasure` and picks `Object.values(frame.activeEventIdsByStaff)[0]` rather than preferring the spotlighted part, producing a floaty sliding bar with no active-bar glow.
4. **Generic First-Run Picker & Developer Jargon in Rehearse Mode:** `EmptyPresetView` renders a centered button list rather than an asymmetric 60/40 Audition Hero, and `ChromeHeaderView` exposes `"Share #s="`, `"Fork to Arrange"`, and `"Cmd+K"` in Rehearse mode.
5. **Parallel Vitest Flakiness:** `gate2Parity.test.ts` boots real `jiwa-core.wasm` and invokes `execFileSync` under parallel Vitest workers, causing intermittent failures in full test runs.

### Target Outcome & Measurable Exit Criteria
Deliver the **Indigo 2026 visual foundation, 8-voice web domain contracts, beat-clicking playhead + active-bar glow, Asymmetric 60/40 First-Run Audition Hero, jargon-free Rehearse header with Studio Mood A/B switcher, and stabilized web test suite**, advancing `./scripts/goal-rehearsal-ux-oracle.sh` from `2/11` (18.18%) to **`>= 7/11` (63.64%)** with zero Go core or WASM regressions.

- **Measurable Exit Criteria:**
  1. **Offline Design Tokens & 1..12 Spotlight (`tokens.css`, `editor.css`, `index.html`):** Locked Indigo 2026 (`#161748`, `#EEF2F7`, `#FCFCFA`), Lilac (`#2D1F4F`, `#E5EAF5`), and Pop (`#00358A`, `#F3F6FF`) themes; chromatic `--v-soprano`, `--v-alto`, `--v-tenor`, `--v-bass`; spotlight dimming for staves `1..12`; `@media (prefers-reduced-motion: reduce)`; zero CSS X-slide transition on `.jiwa-playhead`; zero external CDN URLs.
  2. **8-Voice Web Domain & Shortcuts (`contracts/score.ts`, `contracts/interop.ts`, `rehearsalState.ts`, `keyIntentPolicy.ts`):** Add `"ssaattbb-choir"` preset and `s1..b2` / `part:<id>` focus types; resolve focus in strict order (`part:<id>` -> case-insensitive `shortName` -> role alias) and encode collision-free tokens; offset sibling divisi stage arc coordinates; expand Rehearse shortcuts to `1..9` (`0` = Full Mix).
  3. **Beat-Clicking Playhead & Active-Bar Glow (`overlayProjector.ts`, `svgOverlayRenderer.ts`):** Snap `x` strictly to active event `anchorX` (preferring spotlighted part's active event when Spotlight/Solo is active); quantize measure fallback to discrete beat steps; emit beat onset metadata (`onsetKey`); render `.jiwa-active-bar-glow` (`data-testid="active-bar-glow"`).
  4. **Asymmetric 60/40 First-Run Hero (`emptyPresetView.ts`, `editor.css`):** Above-the-fold 2-column split at `1440x900` (`[data-testid="hero-screen"]`, `[data-testid="hero-play-btn"]`, `[data-testid="hero-waveform"]`, S/A/T/B quick audition buttons, `[data-testid="hero-open-score-btn"]` with accessible name `"Abide With Me (Demo)"`, plus `New SATB Choir`, `New SSAATTBB (8-Part)`, and `.mxl` import).
  5. **Compact Chrome & Studio Mood Switcher (`chromeHeaderView.ts`, `main.ts`, `editorShell.ts`):** Default `data-theme="indigo"`, resolve `?theme=` -> `localStorage("jiwa:studio-mood")` -> `"indigo"`, mount 3-dot switcher (`mood-btn-indigo|lilac|pop`) inside an existing `.jiwa-header-control` group (`<= 6` controls, height `<= 40px`); replace `"Share #s="` with `"Share"` (`data-testid="share-trigger"`), `"Fork to Arrange"` with `"Edit copy"`, hide `"Cmd+K"` in Rehearse mode; add `"New: SSAATTBB Divisi (8-Part)"` to `"jiwa ▾"` file menu.
  6. **Unit & E2E Stabilization:** Green `typecheck`, `test` (including non-flaky `gate2Parity.test.ts`), updated `ac17-rehearsal-link-mobile.spec.ts`, and `>= 7/11` checks in `./scripts/goal-rehearsal-ux-oracle.sh`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Spans multiple web architectural layers (CSS design system, TS contracts, domain state/projector/policy, SVG & DOM view adapters, and Vitest/Playwright suites) that must cohere under strict layout, offline, and regression invariants.
- **`dev_needed: true` | `fe_needed: true`**: Production TypeScript, HTML, and CSS implementation plus visual/interactive Playwright E2E verification.
- **`state_diagram_needed: false`**: Deliberate opt-out. Theme switching, 8-voice focus resolution, beat-click projection, and hero layout do not introduce a new multi-stage lifecycle or approval state machine; `EditorSession` substates remain unchanged.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/styles/tokens.css`, `web/src/editor/domain/{overlayProjector,rehearsalState}.ts`, `web/src/editor/adapters/{emptyPresetView,chromeHeaderView}.ts`, and `web/src/core-client/__tests__/gate2Parity.test.ts` surfaced **five concrete traps** to resolve in design and implementation:

1. **Header Control Budget (`chromeHeaderView.ts`):**
   - *Empirical finding:* `ChromeHeaderView` already has 6 `.jiwa-header-control` groups (`file`, `posture`, `transport`, `share`, `palette`, `help`). Adding a 7th `.jiwa-header-control` group for the Studio Mood switcher will fail `check:e2e-studio-moods-and-rehearse-copy` (`count <= 6`).
   - *Decision:* Mount the 3-dot Studio Mood switcher (`mood-btn-indigo`, `mood-btn-lilac`, `mood-btn-pop`) inside an existing `.jiwa-header-control` group (e.g., alongside `help` or `file`), and keep `.jiwa-header` height `<= 40px`.
2. **Existing E2E & Live Verify Selector Compatibility (`emptyPresetView.ts`, `chromeHeaderView.ts`, `ac17-rehearsal-link-mobile.spec.ts`):**
   - *Empirical finding:* `ac01` and `goal-verify.sh` locate `"Abide With Me (Demo)"` and the `"jiwa ▾"` file menu; `ac17-rehearsal-link-mobile.spec.ts` currently clicks `"Share #s="`.
   - *Decision:* Keep `[data-testid="hero-open-score-btn"]` accessible name `"Abide With Me (Demo)"` and preserve `"jiwa ▾"` menu items; update `ac17-rehearsal-link-mobile.spec.ts` and `chromeViews.test.ts` to use `"Share"` (`[data-testid="share-trigger"]`).
3. **Spotlight-Aware Beat-Click Anchor Selection (`overlayProjector.ts:86-120`):**
   - *Empirical finding:* `PlayheadInterpolationStrategy.project` currently reads `Object.values(frame.activeEventIdsByStaff)[0]` and interpolates `x` linearly by `progressInEvent`. When Alto or Bass is spotlighted with different rhythm from Soprano, clicking only on staff 0's onset would feel off-beat for the singer.
   - *Decision:* Pass active spotlight staff/part context into `project(...)` so it prefers the spotlighted staff's active event `anchorX` when available, snaps strictly with zero `progressInEvent` interpolation, and quantizes measure fallback to discrete beat steps.
4. **Collision-Free 8-Voice Divisi Link & Stage Coordinates (`rehearsalState.ts:11-24, 108-120`):**
   - *Empirical finding:* `CHORAL_ARC_DEFAULTS` is keyed by `PartRole`, so `S1` and `S2` (both `role: "soprano"`) receive identical `{ x: 0.22, y: 0.20 }`, overlapping on the 2D Choir Stage. `fromRehearsalLinkParams` also resolves by `role` first, collapsing `s2` into `s1`.
   - *Decision:* Offset sibling divisi parts horizontally/vertically when multiple parts share a `PartRole` (e.g., `S1`/`S2`, `A1`/`A2`, `T1`/`T2`, `B1`/`B2`), and resolve focus in strict precedence: `part:<partId>` -> exact case-insensitive `shortName` -> classic role alias.
5. **Strict Offline Font & Asset Guard (`web/index.html`, `tokens.css`):**
   - *Empirical finding:* `offlineHarness.ts` blocks and fails on any external network request during Playwright runs.
   - *Decision:* Zero `https://fonts.googleapis.com` or external CDN `<link>`/`@import` URLs; use local system/self-hosted font stacks only.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:** Design tokens & 3 Studio Moods, 1..12 CSS spotlight, 8-voice web contracts/link codec/stage coordinates/`1..9` shortcuts, beat-clicking playhead + active-bar glow, Asymmetric 60/40 First-Run Audition Hero, jargon-free Rehearse header chrome, `gate2Parity` test stabilization, and `ac17` selector update.
- **Explicitly Out of Scope (Deferred to Epic 3 & Epic 4):**
  - Rehearse Dock voice-pill spring polish, Loop Range Stepper popover, Loop Rep Counter badge, Mobile `390x844` 2D Choir Stage popover, and WhatsApp Share Sheet UI (Epic 3).
  - Client-side Offline WAV Stem Exporter (`web/src/playback/core/stemExporter.ts`) and Share Sheet `.wav` download buttons (Epic 4).
  - Any changes to `pkg/core/**`, `cmd/**`, or protected/forbidden paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - frontend-design-systems-architect   # Indigo 2026 / Lilac / Pop offline token architecture, reduced-motion, <=40px Chrome Detox, 60/40 above-the-fold hero layout
  - music-notation-ux-engineer          # Beat-clicking PlayheadInterpolationStrategy, spotlight-aware onset anchoring, active-bar glow, 8-voice SSAATTBB divisi shortcuts & stage geometry
  - web-testing-and-wasm-reliability    # Offline Playwright harness contracts, gate2Parity WASM parallel-load stabilization, zero-regression selector compatibility
```
