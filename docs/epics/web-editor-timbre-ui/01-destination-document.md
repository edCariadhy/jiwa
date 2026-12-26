# 01. Destination Document — `web-editor-timbre-ui`

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, `.bizwf/goals/customizable-playback-timbre/charter.md`, Vertical Epic 4 of 4)  
> **Workflow Track:** `--type swe` (two cleanly partitioned domains: `editor-timbre-domain` in `web/src/editor/domain/`, `timbreStorageAdapter.ts`, `fakes.ts`, and `timbre.test.ts`; `editor-timbre-ui-e2e` in `web/src/editor/adapters/` views/shell, `web/src/styles/editor.css`, `web/src/main.ts`, and `web/e2e/ac27-customizable-playback-timbre.spec.ts`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `customizable-playback-timbre` (`.bizwf/goals/customizable-playback-timbre/charter.md`)
- **Rationale:** Completes the 4th and final vertical epic of `customizable-playback-timbre` by building the Web Editor Timbre UI, pure domain timbre policy, AST + `localStorage` custom preset persistence, live playback hot-swap + timbre-aware audition, unit tests (`web/src/editor/timbre.test.ts`), and Playwright E2E coverage (`web/e2e/ac27-customizable-playback-timbre.spec.ts`). Key repo constraints to honor: (1) `ac06-chrome-detox-focus` enforces `.jiwa-header` height `<= 40px` and `<= 6` `.jiwa-header-control` groups, so `[data-testid="timbre-trigger"]` must be placed inside an existing header control group and visible in both Arrange and Rehearse postures once a score is loaded; (2) `domainPurity.test.ts` enforces zero DOM/browser globals and `<= 500` LOC per file in `web/src/editor/domain/*.ts` (`editorSession.ts` is already 486 LOC), so timbre resolution/validation belongs in `web/src/editor/domain/timbrePolicy.ts` and `localStorage` access behind `TimbreStoragePort` in `web/src/editor/adapters/timbreStorageAdapter.ts`; (3) `domFocusAdapter.ts` currently treats all `INPUT` and `SELECT` elements as text inputs, so range sliders and preset select must allow `Space` play/stop and `Control+z` undo while preserving text-input isolation for `timbre-save-custom-name` and Mini-DSL strip; (4) custom presets saved via `SaveCustomTimbre` must sync to `localStorage` and rehydrate cleanly into newly loaded scores/demos across page reloads, with `DeleteCustomTimbre` also wired end-to-end.

## Target Paths

- `web/src/editor/domain/timbrePolicy.ts`
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/ports.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/adapters/timbreStorageAdapter.ts`
- `web/src/editor/adapters/timbrePanelView.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/domFocusAdapter.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/__tests__/fakes.ts`
- `web/src/editor/timbre.test.ts`
- `web/src/styles/editor.css`
- `web/src/main.ts`
- `web/e2e/ac27-customizable-playback-timbre.spec.ts`
- `docs/epics/web-editor-timbre-ui/**`

## Verification Criteria

- `web/src/editor/` dispatches `SetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre` through `EditorSession`/`coreCmd` with full undo/redo support and triggers `CompileAndHotSwapPlan` when timbre changes during playback.
- All stable UI test hooks exist and function across Arrange and Rehearse postures: `[data-testid="timbre-trigger"]`, `[data-testid="timbre-panel"]`, `[data-testid="timbre-preset-select"]`, `[data-testid="timbre-slider-brightness"]`, `[data-testid="timbre-slider-attack"]`, `[data-testid="timbre-slider-release"]`, `[data-testid="timbre-slider-vibrato-depth"]`, `[data-testid="timbre-slider-warmth"]`, `[data-testid="timbre-slider-vowel-morph"]`, `[data-testid="timbre-reset-btn"]`, `[data-testid="timbre-save-custom-name"]`, `[data-testid="timbre-save-custom-btn"]`, plus a custom preset delete control.
- Custom presets persist to both the score AST (`SaveCustomTimbre` / `DeleteCustomTimbre`) and `localStorage` via `TimbreStoragePort`/`timbreStorageAdapter.ts` and rehydrate into `[data-testid="timbre-preset-select"]` across full page reload and Demo load.
- Dedicated unit test suite exists at `web/src/editor/timbre.test.ts`, `domainPurity.test.ts` (`<= 500` LOC, zero DOM globals in `domain/`) passes, and `npm --prefix web run typecheck && npm --prefix web run test` pass with zero errors.
- Playwright E2E spec `web/e2e/ac27-customizable-playback-timbre.spec.ts` and `ac06-chrome-detox-focus.spec.ts` pass (header height `<= 40px`, `<= 6` header control groups, preset switching, slider adjustment, `Space` play/stop, `Control+z` undo reverting preset, and custom preset persistence across reload with zero console/page/HTTP `>= 400` errors).
- `./scripts/goal-timbre-oracle.sh` passes `12/12` checks (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`) with zero regressions and zero edits to forbidden/protected paths.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently passes **8/12** checks in goal `customizable-playback-timbre` (`BIZWF_ORACLE_METRIC = 66.67%`). Vertical Epics 1–3 completed the pure-Go timbre AST, 14-preset catalog, undoable commands, deterministic playback compilation (`Plan.PartTimbres`), lossless MusicXML round-trip, WASM/TS wire contracts, and the 14-preset Web Audio DSP timbre engine. However, musicians in the browser have **zero UI surface** to inspect, shape, audition, save, or delete part timbres:
- **No Editor Domain Policy or Commands (`web/src/editor/domain/`):** `EditorSession` has no actions, state, or effects for opening the Timbre panel, selecting a target part, dispatching `SetPartTimbre` / `SaveCustomTimbre` / `DeleteCustomTimbre`, resetting part timbre, syncing custom presets to `localStorage`, or passing resolved `PartTimbrePlan` to `PlaybackAuditionPort.auditionChord`.
- **No Persistent Custom Preset Library (`web/src/editor/adapters/`):** Custom presets saved in one score are not persisted to `localStorage` or rehydrated when reloading the page or loading a new score/demo.
- **No Timbre UI Surface or Chrome Header Trigger:** `ChromeHeaderView` has no `[data-testid="timbre-trigger"]`, there is no `TimbrePanelView` drawer with the 14 built-in presets, 6 shaping sliders, reset button, and custom preset save/delete controls, and `CommandPaletteView` has no timbre toggle/preset commands.
- **Focus Isolation & Posture Gaps:** `DomFocusAdapter.isEditingTextInput` blocks `Space` and `Control+z` whenever a `<select>` or `<input type="range">` has focus; `EditorSession.handleArrangeAction` and `CanHotEditWhilePlayingSpec` currently block mutations and hot-swap in `rehearse` posture.
- **Missing Verification Coverage:** Checks 8 (`check:web-typecheck-and-unit-tests` — requires `web/src/editor/*timbre*.test.ts`), 10 (`check:web-editor-timbre-controls`), 11 (`check:web-e2e-timbre-controls-playback`), and 12 (`check:web-e2e-timbre-custom-preset-persistence`) are currently failing.

### Target Outcome & Measurable Exit Criteria
Deliver the **complete Web Editor Timbre UI, pure domain policy, dual AST + `localStorage` custom preset persistence, live playback hot-swap, timbre-aware audition, unit test suite, and Playwright E2E coverage** — advancing `customizable-playback-timbre` from **8/12 (`66.67%`)** to **12/12 (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`)** with zero regressions across existing editor, playback, or Chrome Detox checks.

- **Measurable Exit Criteria:**
  1. **Pure Domain Policy & LOC/Purity Compliance (`web/src/editor/domain/`):**
     - `web/src/editor/domain/timbrePolicy.ts` owns preset metadata/defaults (all 14 built-in presets), custom preset slug/ID normalization (`"Warm Rehearsal"` -> `"warm-rehearsal"`, matching `[a-z0-9][a-z0-9-]{0,39}`), integer shaping bounds validation, consecutive-edit deduplication, and `SetPartTimbre` / `SaveCustomTimbre` / `DeleteCustomTimbre` command builders with zero DOM/browser globals.
     - `web/src/editor/domain/editorSession.ts` stays `<= 500` LOC (currently 486 LOC), and `web/src/editor/domain/__tests__/domainPurity.test.ts` passes 100%.
  2. **Chrome Detox Header & Timbre Panel UI (`web/src/editor/adapters/`, `web/src/styles/editor.css`):**
     - `[data-testid="timbre-trigger"]` lives inside an existing `.jiwa-header-control` group (e.g., `transport`), keeping `.jiwa-header` height `<= 40px` and `.jiwa-header-control` count `<= 6`, and is visible whenever a score is loaded in both `Arrange` and `Rehearse` postures.
     - `TimbrePanelView` (`[data-testid="timbre-panel"]`) exposes per-part selector, `[data-testid="timbre-preset-select"]` (all 14 built-in presets + saved custom presets), all 6 range sliders (`brightness`, `attack`, `release`, `vibrato-depth`, `warmth`, `vowel-morph`), `[data-testid="timbre-reset-btn"]`, `[data-testid="timbre-save-custom-name"]`, `[data-testid="timbre-save-custom-btn"]`, and a custom preset delete button (`[data-testid="timbre-delete-custom-btn"]`).
  3. **Dual AST + `localStorage` Persistence & Rehydration:**
     - `TimbreStoragePort` (`web/src/editor/domain/ports.ts`) + `TimbreStorageAdapter` (`web/src/editor/adapters/timbreStorageAdapter.ts`) persist saved custom presets to `localStorage` with corrupt-JSON resilience and zero direct `localStorage` access in `domain/`.
     - Custom presets saved via `SaveCustomTimbre` survive full page reload and Demo load, appear in `[data-testid="timbre-preset-select"]`, can be selected on a fresh score without dangling-reference AST errors, and are removed cleanly from both AST and `localStorage` via `DeleteCustomTimbre`.
  4. **Keyboard Focus, Live Hot-Swap & Audition:**
     - Adjusting sliders or changing `<select>` allows `Space` play/stop and `Control+z` undo without requiring manual canvas re-focus, while typing inside `[data-testid="timbre-save-custom-name"]` or Mini-DSL strip remains 100% isolated from global shortcuts.
     - Changing timbre during playback triggers `CompileAndHotSwapPlan` without stopping playback; chord audition passes the active part's resolved `PartTimbrePlan` to `PlaybackAuditionPort.auditionChord`.
  5. **Verification Gates (`12/12` Oracle):**
     - `web/src/editor/timbre.test.ts` covers `TimbrePolicy`, `EditorSession` timbre transitions, undo/redo, hot-swap, `TimbreStorageAdapter` persistence/rehydration, and `DomFocusAdapter` text-vs-slider isolation.
     - `npm --prefix web run typecheck && npm --prefix web run test` pass with zero errors.
     - Playwright specs `web/e2e/ac27-customizable-playback-timbre.spec.ts` and `web/e2e/ac06-chrome-detox-focus.spec.ts` pass with zero console, page, or HTTP `>= 400` errors.
     - `./scripts/goal-timbre-oracle.sh` exits `0` with `12/12` checks (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`).

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Command-Only AST Mutation (`AGENTS.md`):** Web UI never mutates `ScoreDTO` directly; every timbre edit dispatches `SetPartTimbre`, `SaveCustomTimbre`, or `DeleteCustomTimbre` through `EditorSession` -> `coreCmd.dispatch`.
2. **Domain Purity & 500-LOC Ratchet (`domainPurity.test.ts`):** Zero DOM/browser globals (`window`, `document`, `HTMLElement`, `localStorage`) and `<= 500` LOC per file in `web/src/editor/domain/*.ts`.
3. **Chrome Detox Ceiling (`ac06-chrome-detox-focus.spec.ts`):** `.jiwa-header` height `<= 40px` and `.jiwa-header-control` count `<= 6`; 4-scope keyboard isolation remains intact.
4. **Protected Paths Zero-Diff:** Never modify `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires production TypeScript domain policy, storage adapter, Timbre drawer view, CSS, shell wiring, unit tests, and Playwright E2E spec.
- **`fe_needed: true`**: Delivers interactive browser UI (`TimbrePanelView`, `ChromeHeaderView` trigger, `CommandPaletteView` entries, `editor.css` styling, keyboard/focus isolation, and Playwright E2E verification).
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. The Timbre drawer is a simple boolean open/closed overlay (`timbrePanelOpen: boolean` + `timbreTargetPartId: string | null`) operating on the existing `EditorSession` postures and transport without introducing new multi-state lifecycles or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/editor/domain/{editorSession,actions,effects,ports,specifications,keyIntentPolicy}.ts`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/{chromeHeaderView,domFocusAdapter,editorShell,commandPaletteView}.ts`, `web/e2e/ac06-chrome-detox-focus.spec.ts`, and `scripts/goal-timbre-oracle.sh` surfaced **seven concrete technical traps** that Stage 2 must freeze before implementation:

1. **`editorSession.ts` Is 14 Lines Below the Hard 500-LOC Ratchet (`web/src/editor/domain/editorSession.ts`: 486 LOC)**
   - *Empirical finding:* `domainPurity.test.ts` fails CI if any file in `web/src/editor/domain/*.ts` exceeds 500 lines or references `window`/`document`/`HTMLElement`/`../adapters/`. `editorSession.ts` is already 486 LOC.
   - *Challenge:* Adding inline timbre state handling, preset resolution, custom preset merging, or validation directly into `editorSession.ts` will immediately break `domainPurity.test.ts`.
   - *Required Stage 2 Decision:* Place all timbre resolution, slugging, validation, deduplication, and command/effect planning in `web/src/editor/domain/timbrePolicy.ts`, and delegate from `editorSession.ts` via a single compact helper call (keeping `editorSession.ts <= 495` LOC or extracting a small helper if needed).

2. **`ChromeHeaderView` Is Already at the 6-Control-Group Ceiling (`web/src/editor/adapters/chromeHeaderView.ts:39-145`, `ac06-chrome-detox-focus.spec.ts:7-9`)**
   - *Empirical finding:* `ChromeHeaderView` renders exactly 6 `.jiwa-header-control` groups (`file`, `posture`, `transport`, `share`, `palette`, `help`), and `ac06` asserts `.jiwa-header-control` count `<= 6` and `.jiwa-header` height `<= 40px`.
   - *Challenge:* Adding a 7th `.jiwa-header-control` group for `[data-testid="timbre-trigger"]` will break `ac06`. Putting the trigger only inside `RehearseDockView` would force Check 11 into `rehearse` posture where `Control+z` undo is disabled by `KeyIntentPolicy.resolveRehearse`.
   - *Required Stage 2 Decision:* Mount `[data-testid="timbre-trigger"]` inside an existing `.jiwa-header-control` group (specifically `transport` alongside Play/Pause and Bar readout), visible whenever `snap.score !== null` in both `Arrange` and `Rehearse` postures, while verifying `.jiwa-header` stays `<= 40px` tall.

3. **Posture Gate & Live Hot-Swap Blind Spot in `Rehearse` Mode (`editorSession.ts:212,477`, `specifications.ts:62-77`)**
   - *Empirical finding:* `CanMutateInPostureSpec` rejects all commands when `posture === "rehearse"`, and `CanHotEditWhilePlayingSpec` only emits `CompileAndHotSwapPlan` when `posture === "arrange" && transport === "Playing"`.
   - *Challenge:* Musicians actively customize playback timbre while rehearsing and listening! If timbre actions go through `handleArrangeAction`, they fail in `Rehearse` posture; and if hot-swap checks `posture === "arrange"`, tweaking timbre mid-playback in `Rehearse` will not update the live Web Audio DSP graph.
   - *Required Stage 2 Decision:* Route timbre panel/command actions in `EditorSession.applyAction` before `handleArrangeAction` (blocking only when `readOnlyHashLock === true` or `score === null`), do **not** call `stopIfPaused` on timbre changes during `Playing`, and emit `CompileAndHotSwapPlan` whenever a timbre dispatch succeeds while `transport === "Playing"` in either posture.

4. **`DomFocusAdapter.isEditingTextInput` Swallows `Space` & `Control+z` on Sliders and `<select>` (`web/src/editor/adapters/domFocusAdapter.ts:16-20`)**
   - *Empirical finding:* `isEditingTextInput` currently returns `tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable`.
   - *Challenge:* After adjusting `<input type="range" data-testid="timbre-slider-brightness">` or `<select data-testid="timbre-preset-select">`, pressing `Space` or `Control+z` will be swallowed unless the user manually refocuses `.jiwa-sheet`. Conversely, typing spaces or text inside `<input type="text" data-testid="timbre-save-custom-name">` or `.jiwa-dsl-strip` MUST remain isolated (preserving AC-6).
   - *Required Stage 2 Decision:* Narrow `isEditingTextInput` so `<input>` is treated as text editing only for text-entry types (`text`, `search`, `email`, `url`, `tel`, `password`, `number`, or omitted type), returning `false` for `range`, `checkbox`, `radio`, `button`, and `<select>`, while ensuring arrow keys on focused sliders/selects still operate natively (not intercepted by canvas navigation when `ev.target` is a range/select control).

5. **Dual Persistence (`localStorage` + AST) & Dangling Custom Reference on Demo Reload (`scripts/goal-timbre-oracle.sh:865-895`)**
   - *Empirical finding:* Check 12 saves `"Warm Rehearsal"` -> selects `"custom:warm-rehearsal"` -> reloads the page -> loads `Abide With Me (Demo)` (static `demoAbideWithMe.json`, which has no `customTimbres`) -> reopens Timbre panel -> verifies `"Warm Rehearsal"` is in `[data-testid="timbre-preset-select"]`.
   - *Challenge:* Merging `localStorage` presets into the `<select>` dropdown alone is not enough: if a user selects a `localStorage`-only preset (`custom:warm-rehearsal`) on a freshly loaded score whose Go AST `score.customTimbres` does not yet contain `warm-rehearsal`, dispatching `SetPartTimbre` alone will fail Go `Validate()` with a dangling custom reference!
   - *Required Stage 2 Decision:* Freeze the exact rehydration & apply contract: (a) `EditorSession` holds `storedCustomTimbres: readonly CustomTimbrePreset[]` loaded from `TimbreStoragePort` on mount; (b) `TimbrePolicy.mergeCustomPresets(score.customTimbres, storedCustomTimbres)` populates the `<select>` deduplicated by `id`; (c) selecting a `custom:<id>` preset not yet present in `score.customTimbres` dispatches `Batch([SaveCustomTimbre, SetPartTimbre])` (atomic single undo step!) so the Go AST stays 100% valid; (d) `SaveCustomTimbre` / `DeleteCustomTimbre` syncs cleanly to `TimbreStoragePort`.

6. **Slider `input` + `change` Event Duplication vs. 4-Step Undo Budget (`scripts/goal-timbre-oracle.sh:835-858`)**
   - *Empirical finding:* Check 11 switches preset to `flute` (step 1), fills brightness slider to `85` firing both `input` and `change`, fills vibrato depth slider to `15` firing both `input` and `change`, plays/stops via `Space`, and then presses `Control+z` at most **4 times** asserting the preset reverts to `beforeVal`.
   - *Challenge:* If both `input` and `change` dispatch separate `SetPartTimbre` commands with identical values, 1 preset + 2×2 slider events = 5 undo steps, breaking Check 11!
   - *Required Stage 2 Decision:* Deduplicate consecutive identical `SetPartTimbre` dispatches in `TimbrePolicy` / `TimbrePanelView` (no-op when the next resolved `PartTimbre` deep-equals the part's current `PartTimbre`), guaranteeing that `fill` + `input` + `change` produces at most 1 undoable command per slider adjustment (3 undo steps total, well within the 4-press budget).

7. **Timbre-Aware Audition Wiring Across `PlaybackAuditionPort` & `EditorShell` (`web/src/editor/domain/ports.ts:107`, `editorShell.ts:457`)**
   - *Empirical finding:* Epic 3 extended `PlaybackPort.auditionChord(pitches, partRole?, timbre?)` with an optional `PartTimbrePlan`, but `editor/domain/ports.ts`, `editor/domain/effects.ts`, `editorShell.ts`, and `editor/__tests__/fakes.ts` still pass only `(pitches, partRole)`.
   - *Challenge:* Without forwarding the active part's resolved `PartTimbrePlan`, note/chord audition ignores the user's selected timbre preset and shaping sliders.
   - *Required Stage 2 Decision:* Extend `PlaybackAuditionPort.auditionChord` and `AuditionChord` effect with optional `timbre?: PartTimbrePlan` (or `partId?: string` resolved via `cachedPlan?.partTimbres` / `TimbrePolicy`), keeping existing callers and fakes clean and type-safe.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Domain Purity & Typecheck Gate (`web/`):** `npm --prefix web run typecheck && npm --prefix web run test` passes with zero errors, including `domainPurity.test.ts` (`<= 500` LOC, zero DOM globals) and `web/src/editor/timbre.test.ts`.
2. **Gate 2 — Targeted Playwright E2E Gate (`web/e2e/`):** `npx --prefix web playwright test web/e2e/ac06-chrome-detox-focus.spec.ts web/e2e/ac27-customizable-playback-timbre.spec.ts` passes with zero console, page, or HTTP `>= 400` errors.
3. **Gate 3 — Frozen Goal Oracle Gate (`./scripts/goal-timbre-oracle.sh`):** Passes `12/12` checks (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`) with zero regressions and zero diffs on protected paths.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`web-editor-timbre-ui` — Vertical Epic 4):**
- Pure domain timbre policy (`web/src/editor/domain/timbrePolicy.ts`), actions, effects, `TimbreStoragePort`, and `EditorSession` wiring (`web/src/editor/domain/`).
- `localStorage` persistence adapter (`web/src/editor/adapters/timbreStorageAdapter.ts`) with corrupt-storage fallback.
- `TimbrePanelView`, `ChromeHeaderView` trigger (inside existing header group, `<= 40px` / `<= 6` groups), `CommandPaletteView` timbre actions, `DomFocusAdapter` text-vs-slider isolation, `EditorShell` wiring, `web/src/styles/editor.css`, and `web/src/main.ts`.
- Unit test suite (`web/src/editor/timbre.test.ts`, `web/src/editor/__tests__/fakes.ts`) and Playwright E2E spec (`web/e2e/ac27-customizable-playback-timbre.spec.ts`).

**Explicitly Out of Scope:**
- Any edits to `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, or `web/src/playback/**` (already frozen and verified in Epics 1–3).
- Any edits to `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
- Custom SoundFont/SF2 file upload or external CDN audio asset loading (all playback remains built-in Web Audio DSP).

### Planned Domain Fan-Out (Post-Design)
1. `editor-timbre-domain` (`web/src/editor/domain/{timbrePolicy,actions,effects,ports,editorSession}.ts`, `web/src/editor/adapters/timbreStorageAdapter.ts`, `web/src/editor/__tests__/fakes.ts`, `web/src/editor/timbre.test.ts`): Pure timbre policy, 14-preset metadata & defaults, slugging/validation/deduplication, `TimbreStoragePort` + `localStorage` adapter, `EditorSession` timbre/hot-swap/rehydration transitions, fakes, and comprehensive unit tests.
2. `editor-timbre-ui-e2e` (`web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`): Timbre drawer UI with all 12+ required `data-testid` hooks + delete control, Chrome Detox header trigger (`<= 40px`, `<= 6` groups), focus isolation for sliders/selects vs text inputs, Command Palette entries, `EditorShell` effect/audition wiring, CSS styling, and Playwright E2E verification.

---

## Nominated Research Council Experts

`nominated_personas: [editor-domain-architect, frontend-ui-a11y-engineer, playwright-e2e-verification-lead]`

1. **`editor-domain-architect`**: Freezes `TimbrePolicy` pure contract, `editorSession.ts` `<= 500` LOC budget & `domainPurity.test.ts` compliance, posture/hot-swap rules across `Arrange` and `Rehearse`, atomic `Batch([SaveCustomTimbre, SetPartTimbre])` rehydration for `localStorage`-only presets, consecutive-dispatch deduplication for undo granularity, and `TimbreStoragePort` / `PlaybackAuditionPort` signatures.
2. **`frontend-ui-a11y-engineer`**: Freezes `TimbrePanelView` DOM structure and all stable `data-testid` hooks, `ChromeHeaderView` trigger placement within the `<= 40px` / `<= 6` `.jiwa-header-control` Chrome Detox budget, `DomFocusAdapter` text-vs-slider/select keyboard isolation (preserving `Space`, `Control+z`, native slider arrows, and AC-6 text isolation), responsive `editor.css` layout, and `CommandPaletteView` discoverability.
3. **`playwright-e2e-verification-lead`**: Freezes deterministic Playwright E2E test contracts in `web/e2e/ac27-customizable-playback-timbre.spec.ts` (preset switching, slider shaping, `Space` play/stop, `Control+z` undo, custom preset save/reload/delete persistence, zero console/page/HTTP `>= 400` errors), AC-6 regression verification, and full `12/12` `./scripts/goal-timbre-oracle.sh` certification plan.
