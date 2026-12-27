# 01. Destination Document — `rehearsal-dock-mobile-stage-and-share-sheet`

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, `.bizwf/goals/free-choral-wedge/charter.md`, Vertical Epic 3)  
> **Workflow Track:** `--type swe` (multi-domain web rehearsal UX spanning editor domain state/actions/effects, Rehearse Dock polish + Loop Stepper + Loop Rep Counter, Mobile `390x844` 2D Choir Stage popover, Choral Share Sheet with divisi-safe link generation, responsive CSS, and unit/E2E verification)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `free-choral-wedge` (`.bizwf/goals/free-choral-wedge/charter.md`)
- **Rationale:** Epic 1 (`ssaattbb-8voice-divisi-core-and-links`) and Epic 2 (`indigo-theme-hero-beat-click-and-8voice-web`) brought `./scripts/goal-rehearsal-ux-oracle.sh` to `7/11` (63.64%). This slice delivers the remaining tactile rehearsal surfaces in the web editor domain — chromatic Rehearsal Dock (`data-active-voice`, spring voice-pill polish, touch-friendly Loop Range Stepper, and Loop Repetition Counter), Mobile `390x844` interactive 2D Choir Stage popover with zero horizontal overflow, and the Choral Share Sheet with full-mix + per-part Spotlight `#s=` links (scaling across 4-part SATB and 8-part SSAATTBB divisi) — clearing 2 of the 4 remaining oracle checks (`9/11` = 81.82%) and establishing the Loop Stepper and Share Sheet UI entry points required by the final Offline WAV Stem Exporter epic (Epic 4).

## Target Paths

- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/domain/rehearsalState.ts`
- `web/src/editor/adapters/rehearseDockView.ts`
- `web/src/editor/adapters/shareSheetView.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/styles/editor.css`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/src/editor/domain/__tests__/valueObjects.test.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`
- `docs/epics/rehearsal-dock-mobile-stage-and-share-sheet/**`

## Verification Criteria

- Rehearse dock (`.jiwa-rehearse-dock`) exposes `data-active-voice` matching the spotlighted/soloed part role (e.g. `'alto'` on key `'2'`, `'all'` in full mix) with `0` Verovio re-renders (`verovioRendersOnSpotlight === 0`).
- Loop Range Stepper opens via `[data-testid="loop-popover-trigger"]` with `[data-testid="loop-start-dec"]`, `[data-testid="loop-start-inc"]`, `[data-testid="loop-end-dec"]`, `[data-testid="loop-end-inc"]`, `[data-testid="loop-end-val"]`, and `[data-testid="loop-clear-btn"]` updating `LoopBracket` and `.jiwa-loop-bracket`, and `[data-testid="loop-rep-badge"]` increments to `>= 2` across a 1-bar loop wrap during playback (even when tempo ramp is off).
- Mobile `390x844` Rehearse layout has `<= 1px` horizontal overflow (`scrollWidth <= clientWidth`), `>= 4` visible `.jiwa-mobile-tap` buttons in `.jiwa-rehearse-dock` at `>= 44x44px` (preserving AC-17), and `[data-testid="mobile-stage-toggle"]` opens `[data-testid="mobile-stage-popover"]` with `>= 4` interactive `.jiwa-stage-node` bubbles while preserving direct desktop `.jiwa-stage-2d` drag (AC-15).
- Clicking `[data-testid="share-trigger"]` opens `[data-testid="share-sheet"]` with `[data-testid="share-copy-full"]`, per-part buttons (`[data-testid="share-copy-part-<slug>"]`, including `share-copy-part-t2` for SSAATTBB divisi and role slugs `soprano`/`alto`/`tenor`/`bass` for SATB), and `[data-testid="share-last-link"]` exposing the generated `#s=` URL (`data-url` + text, preserving loop, tempo, and `?theme=` mood) so reloading a `T2` link hydrates `data-spotlight-staff="6"` without colliding with `T1`.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, `go test -race -count=1 ./...`, existing E2E specs (`AC-15`, `AC-16`, `AC-17`, `AC-28`) plus `ac29-rehearsal-dock-mobile-stage-share.spec.ts` pass cleanly, and `./scripts/goal-rehearsal-ux-oracle.sh` passes `check:e2e-playful-rehearsal-beat-click-and-8voice` and `check:e2e-mobile-390-stage-and-share-sheet` (raising oracle score from `7/11` to `>= 9/11`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/index.html`, `web/src/**`, `web/public/fonts/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Although Epic 2 landed the Indigo 2026 tokens, beat-clicking playhead, 8-voice web domain contracts, and compact header, four rehearsal workflows still fall short of the Free Choral Wedge pass bar:
1. **Static Rehearse Dock & Missing Loop Controls:** `RehearseDockView` neither exposes `data-active-voice` for chromatic voice tinting nor provides a touch-friendly bar-range stepper (`loop-popover-trigger` / `loop-end-dec` / `loop-end-val` / `loop-clear-btn`) or loop repetition counter (`loop-rep-badge`). Clicking `Loop: Off` currently just dispatches `SetLoopBracket(null)`, and `render()` tears down and recreates the entire pills row on every 60fps `PlayheadTick`.
2. **No Loop-Wrap Repetition Tracking:** `PlaybackSession` (`web/src/playback/core/sessionLoop.ts`) wraps playback back to `loop.startSec` silently when tempo ramp is disabled (`rampStepBps === 0`), so the editor has no repetition counter to reward singers across repeated bar loops.
3. **Hidden 2D Choir Stage on Mobile (`390x844`):** `web/src/styles/editor.css` sets `.jiwa-stage-2d { display: none; }` below `767px`, leaving mobile singers with no interactive 2D Choir Stage popover (`mobile-stage-toggle` -> `mobile-stage-popover`) to spatially position voice bubbles.
4. **One-Shot Share Button Instead of Choral Share Sheet:** Clicking `[data-testid="share-trigger"]` immediately copies a single `#s=` link without opening a Share Sheet (`[data-testid="share-sheet"]`), so choir directors cannot copy individual per-part Spotlight links (`Soprano`, `Alto`, `T2`, etc.) or inspect `[data-testid="share-last-link"]`, and Epic 4 has no Share Sheet host for Practice Audio (`.wav`) export buttons.

### Target Outcome & Measurable Exit Criteria
Deliver the **chromatic Rehearsal Dock with Loop Range Stepper + Loop Rep Counter, Mobile `390x844` 2D Choir Stage Popover, and Choral Share Sheet with divisi-safe per-part `#s=` link generation**, advancing `./scripts/goal-rehearsal-ux-oracle.sh` from `7/11` (63.64%) to **`>= 9/11` (81.82%)** with zero Go core, WASM, or existing E2E regressions.

- **Measurable Exit Criteria:**
  1. **Chromatic Dock & Zero-Teardown Pills (`rehearseDockView.ts`, `editor.css`):** `.jiwa-rehearse-dock` sets `data-active-voice` to the spotlighted/soloed part's `role` (or `"all"` in full mix / missing-one), applies spring micro-bounce (reduced-motion compliant), updates pill/badge state in place on `PlayheadTick` without DOM teardown, and keeps `verovioRendersOnSpotlight === 0`.
  2. **Loop Range Stepper & Rep Counter (`editorSession.ts`, `rehearseDockView.ts`):** Clicking `[data-testid="loop-popover-trigger"]` opens the Loop Range Stepper popover with `[data-testid="loop-start-dec"]`, `[data-testid="loop-start-inc"]`, `[data-testid="loop-end-dec"]`, `[data-testid="loop-end-inc"]`, `[data-testid="loop-start-val"]`, `[data-testid="loop-end-val"]`, and `[data-testid="loop-clear-btn"]`. Adjusting start/end immediately activates/updates `LoopBracket` and `.jiwa-loop-bracket`. `[data-testid="loop-rep-badge"]` displays `×1`, `×2`, `×3`, … and increments reliably on every loop wrap (both with and without `+5%/loop` ramp).
  3. **Mobile `390x844` Stage Popover & Overflow Guard (`rehearseDockView.ts`, `editor.css`):** At `390x844`, `documentElement.scrollWidth - clientWidth <= 1px`, all visible `.jiwa-rehearse-dock .jiwa-mobile-tap` targets are `>= 44x44px`, and `[data-testid="mobile-stage-toggle"]` opens `[data-testid="mobile-stage-popover"]` containing interactive `.jiwa-stage-node` bubbles for all parts. At desktop (`>= 768px`), `.jiwa-stage-2d` remains directly visible and draggable in the dock (`ac15`).
  4. **Choral Share Sheet (`shareSheetView.ts`, `rehearsalState.ts`, `chromeHeaderView.ts`, `editorShell.ts`):** Clicking `[data-testid="share-trigger"]` toggles `[data-testid="share-sheet"]` with `[data-testid="share-copy-full"]`, per-part `[data-testid="share-copy-part-<slug>"]` buttons (role slugs for unique-role SATB; normalized shortNames `s1..b2` for divisi SSAATTBB), and `[data-testid="share-last-link"]` carrying the generated `#s=` URL (including `?theme=<mood>` when non-default or active) so reloading a `T2` link hydrates `data-spotlight-staff="6"` with zero `T1` collision. Provides a clean extension slot for Epic 4's `.wav` export section.
  5. **Deterministic Verification:** Green `go test -race -count=1 ./...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `AC-15`/`AC-16`/`AC-17`/`AC-28`/`AC-29`, and `>= 9/11` checks in `./scripts/goal-rehearsal-ux-oracle.sh`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Spans editor domain state/actions/effects (`editorSession.ts`, `rehearsalState.ts`, `actions.ts`, `effects.ts`), three UI adapters (`rehearseDockView.ts`, `shareSheetView.ts`, `chromeHeaderView.ts`), shell orchestration (`editorShell.ts`), responsive CSS (`editor.css`), and unit/Playwright verification.
- **`dev_needed: true` | `fe_needed: true`**: Production TypeScript and CSS UI implementation plus desktop (`1440x900`) and mobile (`390x844`) Playwright E2E verification.
- **`state_diagram_needed: false`**: Deliberate opt-out. Popover open/close toggles (Loop Stepper, Mobile Stage, Share Sheet) and `loopRepCount` are lightweight UI states on `EditorSession` rather than a multi-stage lifecycle or approval state machine.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/editor/adapters/{rehearseDockView,chromeHeaderView,editorShell}.ts`, `web/src/editor/domain/{rehearsalState,editorSession}.ts`, `web/src/playback/core/sessionLoop.ts`, `web/src/styles/editor.css`, and `web/e2e/ac15..ac17` surfaced **six concrete traps** that must be resolved in design and implementation:

1. **Loop Rep Counter Must Not Depend on `onRateChange` (`sessionLoop.ts` vs `editorSession.ts`):**
   - *Empirical finding:* `stepPlayheadTick` in `web/src/playback/core/sessionLoop.ts` only emits `EmitRateChange` when `wrap.rateChanged` is true (`+5%/loop` enabled). In `check:e2e-playful-rehearsal-beat-click-and-8voice`, playback runs at default `rampStepBps === 0`, so `PlaybackObserverPort` emits no loop-wrap event—only `PlayheadTick` frames whose `songTimeSec` jumps backward to `loop.startSec`.
   - *Decision:* Track `loopRepCount` in `EditorSession` (initialized to `1`, reset to `1` on `SetLoopBracket`, `StartPlayback`, `StopPlayback`, or `PlaybackEnded`) and increment it whenever `transport === "Playing"`, `rehearsal.loopBracket !== null`, and `prevPlayheadFrame.songTimeSec - frame.songTimeSec > 0.05`. Zero breaking changes to `PlaybackObserverPort` or `web/src/playback/`.
2. **Loop Range Stepper Bootstrapping From `Loop: Off` (`rehearseDockView.ts` + Oracle Check 9/11):**
   - *Empirical finding:* Both oracle Check 9 and Check 11 open `Abide With Me` (where `loopBracket === null`), click `[data-testid="loop-popover-trigger"]`, read `[data-testid="loop-end-val"]`, and repeatedly click `[data-testid="loop-end-dec"]` until `loop-end-val` reaches `"1"` or `"2"`.
   - *Decision:* When `loopBracket === null`, the stepper initializes its displayed range to `1..N` (`N = score.measureMap.length`), and the first click on any start/end increment/decrement button dispatches `SetLoopBracket` with the clamped 0-indexed `[startMeasureIndex, endMeasureIndex]`, immediately activating `.jiwa-loop-bracket` and `[data-testid="loop-rep-badge"]`.
3. **Share Trigger Compatibility With `ac17-rehearsal-link-mobile.spec.ts` (`chromeHeaderView.ts` + `shareSheetView.ts`):**
   - *Empirical finding:* `ac17` clicks `[data-testid="share-trigger"]`, then immediately focuses `.jiwa-sheet` and presses `\` to enter Rehearse mode. If opening `[data-testid="share-sheet"]` trapped focus or blocked `.jiwa-sheet` keyboard events, `ac17` would regress.
   - *Decision:* Render `[data-testid="share-sheet"]` as a non-blocking anchored popover/sheet (dismissible via close button, `Escape`, or clicking `share-trigger` again) without blocking `.jiwa-sheet.focus()` or `\` posture switching, while keeping `[data-testid="share-copy-full"]`, `[data-testid="share-copy-part-<slug>"]`, and `[data-testid="share-last-link"]` immediately interactive.
4. **Unified SATB vs SSAATTBB Part Slug Contract (`rehearsalState.ts` + `shareSheetView.ts`):**
   - *Empirical finding:* Oracle Check 10 clicks `[data-testid="share-copy-part-t2"]` on `ssaattbb-choir` and expects `data-spotlight-staff="6"` after reloading the `#s=` hash; Epic 4's Check 11 expects `soprano`/`bass` slugs on SATB `Abide With Me`.
   - *Decision:* Add a single pure helper `resolvePartShareSlug(score, part)` in `rehearsalState.ts` (unique `part.role` -> `part.role`, e.g., `soprano`/`alto`/`tenor`/`bass`; duplicate `part.role` / divisi -> normalized unique `part.shortName.toLowerCase()`, e.g., `s1..b2`, falling back to `part.partId`) and extend `RehearsalState.toRehearsalLinkParams(score, focusPartIdOverride?)` so per-part links reuse the exact collision-free encoder (`t2` -> `focus: "t2"`, never `"t"`).
5. **Mobile `.jiwa-stage-2d` Media Query Collision (`editor.css:700` + `ac15`):**
   - *Empirical finding:* `editor.css:700` sets `.jiwa-stage-2d { display: none; }` at `@media (max-width: 767px)`. Reusing `.jiwa-stage-2d` inside `[data-testid="mobile-stage-popover"]` would hide the popover's stage bubbles unless scoped to the inline desktop dock stage.
   - *Decision:* Scope the mobile hide rule strictly to the inline dock stage (`.jiwa-rehearse-dock > .jiwa-stage-2d`), display `[data-testid="mobile-stage-toggle"]` on mobile (`<= 767px`), render interactive `.jiwa-stage-node` bubbles inside `[data-testid="mobile-stage-popover"]`, and keep the desktop inline `.jiwa-stage-2d` untouched for `ac15`.
6. **60fps DOM Thrashing in `RehearseDockView.render()` (`rehearseDockView.ts:95`):**
   - *Empirical finding:* `RehearseDockView.render(snap)` currently calls `this.pillsRow.replaceChildren()` and `this.stageEl.replaceChildren()` on every `PlayheadTick`. That breaks pointer drags/clicks during playback and kills CSS spring animations.
   - *Decision:* Reconcile voice pills and stage nodes only when the score's part-ID list changes, and update `data-active-voice`, `aria-pressed`, `loop-rep-badge`, and node `left`/`top` positions in place.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:** Chromatic Rehearsal Dock (`data-active-voice`, spring voice pills, zero-teardown updates), touch-friendly Loop Range Stepper popover, Loop Rep Counter (`loop-rep-badge`), Mobile `390x844` overflow-free dock + 2D Choir Stage popover (`mobile-stage-toggle` / `mobile-stage-popover`), Choral Share Sheet (`share-sheet`, `share-copy-full`, `share-copy-part-<slug>`, `share-last-link`, plus clean extension slot for Epic 4), unit tests, and `ac29-rehearsal-dock-mobile-stage-share.spec.ts`.
- **Explicitly Out of Scope (Deferred to Epic 4):**
  - Client-side Offline WAV Stem Exporter (`web/src/playback/core/stemExporter.ts`, `encodeWav16` / `renderStemWav`) and Share Sheet `.wav` download buttons (`export-stem-full`, `export-stem-part-*`, `stem-export-status`).
  - Any changes to `pkg/core/**`, `cmd/**`, `web/src/playback/**`, or protected/forbidden paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - choral-rehearsal-ux-and-mobile-ergonomics   # Mobile 390x844 zero-overflow dock, >=44px tap targets, touch Loop Range Stepper, interactive 2D Stage Popover, reduced-motion spring polish
  - editor-domain-and-share-contract-architect  # EditorSession loop-wrap rep counter, zero-teardown RehearseDockView reconciliation, collision-free SATB/SSAATTBB Share Sheet slugs & Epic 4 extension slot
  - playwright-e2e-and-regression-guardian      # AC-15/AC-16/AC-17/AC-28 zero-regression compatibility, AC-29 coverage, offline oracle Check 9 & Check 10 determinism
```
