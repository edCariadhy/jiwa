# 01. Destination Document — `natural-playback-ui-toggle-and-e2e`

> **Epic:** `natural-playback-ui-toggle-and-e2e` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, `.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`, Vertical Epic 4 of 4)  
> **Workflow Track:** `--type fast` (focused single-slice UI quality selector in `TimbrePanelView`, `PlaybackQualityPort` + quality-aware `StemExportPort` wiring in `playback/index.ts`, `editorShell.ts`, `main.ts`, and Playwright E2E suite `web/e2e/natural-playback.spec.ts`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `natural-sampled-orchestral-and-choir-playback` (`.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`)
- **Rationale:** Completes Vertical Epic 4 of 4 for goal `natural-sampled-orchestral-and-choir-playback`: adds the subtle **Fast Offline** / **Studio Samples** quality selector inside `TimbrePanelView` (preserving Chrome header detox `<= 40px` and `<= 6` control groups), wires `PlaybackQualityPort` and quality-aware `NaturalStudioStemExporter` into `EditorShell` and `main.ts` via `web/src/playback/index.ts`, and adds `web/e2e/natural-playback.spec.ts` to turn the final oracle check `check:e2e-natural-playback-and-mode-switch` green (`5/6 -> 6/6`, `100.0%`).

## Target Paths

- `web/src/playback/index.ts`
- `web/src/main.ts`
- `web/src/editor/adapters/timbrePanelView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/e2e/natural-playback.spec.ts`

## Verification Criteria

- `web/src/editor/adapters/timbrePanelView.ts` adds a subtle Playback Quality selector (`Fast Offline` vs. `Studio Samples`) inside the existing `TimbrePanelView` using existing `.jiwa-timbre-field`/`.jiwa-timbre-select` classes, keeping `ChromeHeaderView` untouched (`height <= 40px`, `.jiwa-header-control <= 6`), remaining usable across Arrange and Rehearse postures (including read-only rehearsal links), and preserving backwards compatibility when quality callbacks are omitted.
- `web/src/editor/adapters/editorShell.ts` accepts optional `pbQuality` (`PlaybackQualityPort`) in `EditorShellDeps`, subscribes to `onQualityModeChange` with clean disposal in `unsubs`, and wires `TimbrePanelView` quality callbacks so switching `Fast Offline` <-> `Studio Samples` updates live playback without mutating `editor/domain/ports.ts` or breaking existing unit tests.
- `web/src/playback/index.ts` and `web/src/main.ts` wire `pbQuality` into `EditorShell` and connect a quality-aware `StemExportPort` (delegating to `NaturalStudioStemExporter` with `createStudioLoaderOfflineResolver` when `qualityMode` is `studio-samples` and `PureStemExporter` when `fast-offline`) without blocking cold boot or breaking `createWebAudioPlayer` backwards compatibility.
- `web/e2e/natural-playback.spec.ts` passes via `npx --prefix web playwright test e2e/natural-playback.spec.ts --reporter=list`, verifying: `Fast Offline` <-> `Studio Samples` mode switching in the UI (both before and during active playback on choir and orchestral presets), playback start/stop, `?audio=synth` lock and `?audio=studio` boot, local cache-busted (`?v=<sha256>`) `studio-bank.json` and WAV asset loading with zero external CDN requests, Chrome header detox geometry (`<= 40px`, `<= 6` control groups), and zero console/page/network errors.
- `npm --prefix web run typecheck && npm --prefix web run test` passes with zero regressions, and `./scripts/goal-natural-playback-oracle.sh` exits `0` with `6/6` checks green (`BIZWF_ORACLE_METRIC=100.0`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
Epics 1–3 shipped the CC0-1.0 Studio Sample Bank (`web/public/audio/studio-bank.json` + 26 multi-zone PCM16 WAVs + stereo `studio/ir-concert-hall.wav`), the live Web Audio `StudioSampleVoiceAdapter` + `ConvolverNode` hall reverb bus (`PlaybackQualityPort` on `WebAudioPlayer`), and the pure offline `NaturalStudioStemExporter` + `createStudioLoaderOfflineResolver` bridge. However, end-users and browser E2E tests cannot yet exercise or switch Studio Samples playback end-to-end:
1. **No UI Playback Quality Control:** `TimbrePanelView` exposes Part, Preset, 6 shape sliders, and custom preset actions, but has no selector to switch between `Fast Offline` (`fast-offline`) and `Studio Samples` (`studio-samples`).
2. **Unwired `PlaybackQualityPort` & Quality-Aware Stem Exporter:** `web/src/main.ts` still instantiates `createPureStemExporter()` unconditionally, does not pass `pbQuality` into `EditorShell`, and cannot access `StudioSampleLoader` from `createWebAudioPlayer()` to share decoded studio buffers with `createStudioLoaderOfflineResolver`.
3. **Missing Browser E2E Verification (`check:e2e-natural-playback-and-mode-switch`):** `web/e2e/natural-playback.spec.ts` does not exist yet, leaving the goal oracle at `5/6` (`83.33%`) instead of `6/6` (`100.0%`).

### Target Outcome & Measurable Exit Criteria
Wire the subtle **Playback Quality** selector into `TimbrePanelView`, connect `PlaybackQualityPort` and a shared-loader quality-aware `StemExportPort` across `web/src/playback/index.ts`, `web/src/editor/adapters/editorShell.ts`, and `web/src/main.ts`, and add `web/e2e/natural-playback.spec.ts` so all 6 goal oracle checks pass (`BIZWF_ORACLE_METRIC=100.0`) with zero regressions.

- **Measurable Exit Criteria:**
  1. **Subtle Playback Quality Selector (`web/src/editor/adapters/timbrePanelView.ts`):**
     - Extends `TimbrePanelCallbacks` with optional `getQualityMode?: () => PlaybackQualityMode` and `onSelectQualityMode?: (mode: PlaybackQualityMode) => void`, plus a `syncQualityMode(mode: PlaybackQualityMode): void` method on `TimbrePanelView`.
     - Renders a `<select class="jiwa-timbre-select" data-testid="playback-quality-select" aria-label="Playback Quality">` wrapped in `.jiwa-timbre-field` with options `fast-offline` ("Fast Offline") and `studio-samples` ("Studio Samples").
     - Remains hidden/omitted cleanly when quality callbacks are not provided (100% backwards-compatible with existing `TimbrePanelView({ dispatch })` callers and unit tests).
     - Remains **enabled** in Arrange (docked inside `ArrangeRightInspectorView`), Rehearse (floating panel), and read-only `#s=` rehearsal links (`vm.readOnly === true`), since playback quality is a local engine preference rather than a score AST mutation.
     - Re-syncs the `<select>` DOM value to `getQualityMode()` immediately after `onSelectQualityMode(...)` so `?audio=synth` (`forceSynth`) lock never leaves the `<select>` visually out-of-sync with the engine.
     - Keeps `ChromeHeaderView` completely untouched (`height <= 40px`, `.jiwa-header-control <= 6`).
  2. **Clean `EditorShell` Wiring (`web/src/editor/adapters/editorShell.ts`):**
     - Adds optional `readonly pbQuality?: PlaybackQualityPort` to `EditorShellDeps` (imported from `../../playback` without modifying `web/src/editor/domain/ports.ts`).
     - Passes optional `getQualityMode` and `onSelectQualityMode` callbacks into `TimbrePanelView` when `deps.pbQuality` is present, and subscribes to `deps.pbQuality.onQualityModeChange((mode) => this.timbrePanel.syncQualityMode(mode))` with the unsubscribe callback pushed onto `this.unsubs` for deterministic disposal.
     - Syncs initial quality mode on mount so `?audio=studio` or `?audio=synth` boots with the selector accurately reflecting engine state.
  3. **Shared-Loader Quality-Aware Stem Exporter & Bootstrap (`web/src/playback/index.ts`, `web/src/main.ts`):**
     - Preserves 100% backwards compatibility for `createWebAudioPlayer(overrides?)`.
     - Exports a quality-aware `StemExportPort` composition helper (e.g., `createQualityAwareStemExporter(...)` and a shared-loader runtime factory such as `createWebAudioPlaybackRuntime(overrides?)` returning `{ player, stemExporter }`) that shares the live `StudioSampleLoader` instance via `createStudioLoaderOfflineResolver(studioSampleLoader)`, delegating `renderStem(req)` to `NaturalStudioStemExporter` when `player.getQualityMode() === "studio-samples"` and `PureStemExporter` when `"fast-offline"`.
     - `web/src/main.ts` wires `pbQuality: playback` and the quality-aware `stemExporter` into `EditorShell` with zero cold-boot network blocking (retaining `?audio=synth` and `?audio=studio` query support via `resolvePlaybackConfig`).
  4. **Comprehensive Playwright E2E Suite (`web/e2e/natural-playback.spec.ts`):**
     - Verifies via real user entry points (Demo / `satb-choir` choir preset and orchestral presets such as `string-quartet` / `clarinet-piano`, asserting rendered SVG `g.note` counts):
       - Switching `Fast Offline` <-> `Studio Samples` both before playback and during active playback, plus playback start/stop without errors.
       - `?audio=studio` cold boot initializes the selector to `studio-samples` and loads local cache-busted (`?v=<sha256>`) `studio-bank.json` and studio `.wav` assets with HTTP 200 and zero external CDN requests (`attachOfflineGuard`).
       - `?audio=synth` locks playback to `fast-offline` even if the user attempts to select `studio-samples` in the UI, with zero studio sample fetches.
       - Selector works in Rehearse / read-only rehearsal posture without enabling score timbre mutations.
       - Chrome header detox geometry invariant holds (`height <= 40px`, `.jiwa-header-control <= 6`) and zero console/page/network errors occur.
  5. **Full Verification & 100% Oracle Completion:**
     - `npm --prefix web run typecheck && npm --prefix web run test` passes with zero regressions.
     - `npx --prefix web playwright test e2e/natural-playback.spec.ts --reporter=list` passes.
     - `./scripts/goal-natural-playback-oracle.sh` exits `0` with `6/6` checks green (`BIZWF_ORACLE_METRIC=100.0`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single cohesive vertical slice across 5 files (`web/src/playback/index.ts`, `web/src/main.ts`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/editorShell.ts`, `web/e2e/natural-playback.spec.ts`). Zero Go core, `contracts/`, `editor/domain/ports.ts`, or CSS architecture changes.
- **`dev_needed: true` | `fe_needed: true`**: Adds a subtle UI `<select>` inside `TimbrePanelView`, wires playback/stem-export composition in `main.ts` / `editorShell.ts` / `playback/index.ts`, and adds Playwright browser E2E coverage.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. All quality-mode state transitions, generation fencing, and `forceSynth` locking already live in `StudioQualityMachine` (`web/src/playback/core/studioExpression.ts`, shipped in Epic 2). Epic 4 only wires a stateless UI control, a stateless `StemExportPort` strategy delegate, and E2E tests.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/playback/index.ts`, `web/src/playback/config.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/core/studioExpression.ts`, `web/src/main.ts`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/e2e/ac06-chrome-detox-focus.spec.ts`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`, `web/e2e/helpers/offlineHarness.ts`, and `scripts/goal-natural-playback-oracle.sh` surfaced **five concrete engineering constraints**:

1. **`createWebAudioPlayer()` Traps `studioSampleLoader` as a Private Local Variable:**
   - *Empirical finding:* In `web/src/playback/index.ts`, `createWebAudioPlayer()` instantiates `studioSampleLoader = new StudioSampleLoader(...)` locally and returns only `PlaybackPort & PlaybackQualityPort`. If `main.ts` instantiated a second `StudioSampleLoader`, it would have an empty decode cache and fail to resolve decoded studio zones during offline stem export.
   - *Decision:* Keep `createWebAudioPlayer()` 100% backwards-compatible and introduce a composition helper in `web/src/playback/index.ts` (e.g., `createWebAudioPlaybackRuntime(overrides?)` + `createQualityAwareStemExporter(...)`) that constructs the shared `studioSampleLoader` once and wires both `WebAudioPlayer` and the quality-aware `StemExportPort` (via `createStudioLoaderOfflineResolver(studioSampleLoader)`) to the exact same loader instance.
2. **`?audio=synth` Lock Silently Ignores `setQualityMode("studio-samples")` Without Emitting `onQualityModeChange`:**
   - *Empirical finding:* In `StudioQualityMachine.handleSetMode` (`web/src/playback/core/studioExpression.ts:295`), `if (this.forceSynth) return [];` returns zero effects — no `NotifyQualityMode` event fires. If `TimbrePanelView`'s `<select>` change handler does not immediately re-sync `select.value = cb.getQualityMode()`, the UI dropdown would visually display `Studio Samples` while the engine stays locked on `fast-offline`.
   - *Decision:* Immediately re-sync `qualitySelect.value = cb.getQualityMode()` after calling `cb.onSelectQualityMode(next)` inside `TimbrePanelView` so `?audio=synth` lock snaps the UI selector back to `fast-offline` deterministically.
3. **Read-Only Rehearsal Links Disable Timbre Score Mutations, Not Local Playback Quality:**
   - *Empirical finding:* `TimbrePanelView.render(snap)` sets `const disabled = !vm.canMutate` (which is `true` when `snap.rehearsal.readOnlyHashLock === true`) and disables `presetSelect`, sliders, `resetBtn`, and custom preset inputs.
   - *Decision:* Keep `qualitySelect.disabled = false` regardless of `vm.readOnly` so choir members opening read-only `#s=` rehearsal links can still toggle `Fast Offline` <-> `Studio Samples` without unlocking score mutations.
4. **Strict `editor/domain/ports.ts` Freeze & Existing Unit Test Compatibility:**
   - *Empirical finding:* Multiple adapter test suites (`chromeViews.test.ts`, `arrangeErgonomicsViews.test.ts`, etc.) instantiate `TimbrePanelView({ dispatch })` and `EditorShell(deps)` without quality callbacks or `pbQuality`.
   - *Decision:* Keep `web/src/editor/domain/ports.ts` untouched, import `PlaybackQualityMode` / `PlaybackQualityPort` directly from `../../playback` in the adapter layer, make `pbQuality` optional on `EditorShellDeps`, and make quality callbacks optional on `TimbrePanelCallbacks` (hiding the quality field when absent).
5. **Lazy Studio Asset Fetching Triggers Only When a Plan Is Loaded & Quality Is `studio-samples`:**
   - *Empirical finding:* `WebAudioPlayer` intentionally avoids fetching `studio-bank.json` or studio WAVs on cold boot (`fast-offline` default) and only dispatches `PrefetchStudioBank` when `qualityMode === "studio-samples"` and `lastLoadedPlan !== null` (i.e., after a plan is loaded/played).
   - *Decision:* In `web/e2e/natural-playback.spec.ts`, drive real user playback (clicking Demo or loading presets + pressing Play / `Space`), and assert network requests to local `/audio/studio-bank.json` and `/audio/studio/*.wav?v=<64-hex-sha256>` return HTTP 200 during `studio-samples` playback while confirming zero studio asset requests occur under `?audio=synth` and zero external requests occur under `attachOfflineGuard`.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - `TimbrePanelView` subtle Playback Quality `<select>` using existing `.jiwa-timbre-field`/`.jiwa-timbre-select` styles (no CSS redesign or header chrome additions).
  - `EditorShell` optional `pbQuality` wiring, `onQualityModeChange` subscription + `unsubs` cleanup, and `TimbrePanelView` quality callback hookup.
  - `web/src/playback/index.ts` quality-aware `StemExportPort` + shared-loader runtime helper, and `web/src/main.ts` wiring.
  - `web/e2e/natural-playback.spec.ts` Playwright E2E suite (plus targeted unit tests if needed under `web/src/editor/adapters/__tests__/` or `web/src/playback/__tests__/`).
- **Explicitly Out of Scope (Non-Goals):**
  - Any edits to `ChromeHeaderView`, `web/src/editor/domain/ports.ts`, `web/src/contracts/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `pkg/core/**`, or any Forbidden/Protected paths.
  - Adding new toolbar buttons, floating badges, or modal dialogs for playback quality.

---

## Acceptance & Verification

1. **Gate 1 — TypeScript Typecheck & Full Web Unit Test Suite:**
   - `npm --prefix web run typecheck && npm --prefix web run test` exits `0` with zero regressions.
2. **Gate 2 — Playwright Natural Playback E2E Suite:**
   - `npx --prefix web playwright test e2e/natural-playback.spec.ts --reporter=list` exits `0`, verifying mode switching before and during active playback on choir and orchestral presets, `?audio=synth` lock, `?audio=studio` boot, local cache-busted (`?v=<sha256>`) `studio-bank.json` and WAV fetches with zero external requests, read-only/Rehearse usability, Chrome header detox (`<= 40px`, `<= 6` control groups), and zero console/page/network errors.
3. **Gate 3 — Goal Oracle 100% Completion & Charter Path Guardrails:**
   - `./scripts/goal-natural-playback-oracle.sh` exits `0` with `6/6` checks green (`BIZWF_ORACLE_METRIC=100.0`), and `git status` confirms all modified/created files are strictly inside Allowed Paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - editor-ui-and-chrome-detox-architect   # Designs the minimal Playback Quality selector inside TimbrePanelView (.jiwa-timbre-field/.jiwa-timbre-select), ?audio=synth DOM re-sync, read-only rehearsal posture usability, optional callback backwards compatibility, and ChromeHeaderView detox preservation
  - playback-runtime-composition-guard     # Designs shared-loader quality-aware StemExportPort composition in playback/index.ts and main.ts, optional pbQuality wiring + unsubs disposal in EditorShell without mutating editor/domain/ports.ts, and zero cold-boot blocking
  - playwright-audio-e2e-verification-eng  # Designs deterministic web/e2e/natural-playback.spec.ts covering choir + orchestral mode switching before/during playback, ?audio=synth lock, ?audio=studio boot, local ?v=<sha256> studio-bank.json/WAV request verification, header detox geometry, and zero console/page/network errors
```
