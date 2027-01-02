# 01. Destination Document — `multi-part-voice-character-timbre-editing`

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, `.bizwf/goals/expressive-directions-and-director-notes/charter.md`, Vertical Epic 5)  
> **Workflow Track:** `--type swe` (two bounded, non-overlapping domains: `editor-timbre-domain` in `web/src/editor/domain/**` and `editor-timbre-ui-and-e2e` in `web/src/editor/adapters/**`, `web/src/styles/editor.css`, and `web/e2e/multi-part-timbre-edit.spec.ts`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `expressive-directions-and-director-notes` (`.bizwf/goals/expressive-directions-and-director-notes/charter.md`)
- **Rationale:** 10 of 11 goal oracle checks already pass (`90.91%`). The sole remaining failure is `check:e2e-multi-part-voice-character-editing` because `TimbrePolicy` and `TimbrePanelView` currently only support single-part timbre targeting and `web/e2e/multi-part-timbre-edit.spec.ts` does not yet exist. Completing this final vertical epic (multi-part voice character targeting, mixed-state detection, atomic `BatchCommand` synthesis for single-step Undo/Redo, UI chips/group controls, unit tests, and Playwright E2E) will drive the oracle to `11/11` (`100.0%`).

## Target Paths

- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/timbrePolicy.ts`
- `web/src/editor/domain/timbreMultiPartPolicy.ts` *(optional pure helper if needed to stay under the 500 LOC domain purity ratchet)*
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/domain/studioHomePolicy.ts`
- `web/src/editor/domain/staffArrangePolicy.ts`
- `web/src/editor/adapters/timbrePanelView.ts`
- `web/src/editor/adapters/arrangeRightInspectorView.ts`
- `web/src/styles/editor.css`
- `web/src/editor/timbre.test.ts`
- `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts`
- `web/src/editor/domain/__tests__/studioHomePolicy.test.ts`
- `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts`
- `web/e2e/multi-part-timbre-edit.spec.ts`
- `docs/epics/multi-part-voice-character-timbre-editing/**`

## Verification Criteria

- `EditorSnapshot` tracks `timbreTargetPartIds: readonly string[]` synced with `timbreTargetPartId` (always non-empty when a score is loaded, reset to `[]` in `studioHomePolicy.ts`, synced on `FocusPart` in `staffArrangePolicy.ts`, reconciled on `RemovePart`/score load, and initialized from 2+ part `Selection2D` when opening the Sound & Timbre panel).
- `web/src/editor/domain/timbrePolicy.ts` supports part-chip toggling (guarding against deselecting the last remaining part), quick section groups (`all`, role-aware `upper`/`lower`), mixed-value detection across targeted parts, and atomic `BatchCommand` synthesis for multi-part preset, slider shape, custom preset, and reset mutations.
- `web/src/editor/adapters/timbrePanelView.ts` exposes `data-testid` hooks `timbre-part-chip` (with `data-part-id` and `aria-pressed`), `timbre-group-all` (plus role-aware `timbre-group-upper`/`timbre-group-lower`), and `timbre-mixed-badge` (with `"Mixed"` slider labels when values differ) while preserving backward-compatible `timbre-part-select`, focus stability, and read-only `#s=` lock behavior.
- `web/e2e/multi-part-timbre-edit.spec.ts` tests SATB multi-part editing offline (selecting Tenor + Bass via `timbre-part-chip`, testing `timbre-group-all`, applying `choir-ooh` and adjusting `timbre-slider-brightness`/`timbre-slider-warmth`, verifying only targeted parts mutate in the score, verifying a single `Control+z` Undo reverts both and Redo restores both, verifying `timbre-mixed-badge` on differing parts, and zero console/page/HTTP >= 400 errors).
- `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (keeping `web/dist/assets/index-*.js <= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks, and `web/src/editor/domain/ports.ts` at `15` `export interface` blocks), `npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts`, and `./scripts/goal-expressive-directions-oracle.sh` all pass with `checks=11/11` and `BIZWF_ORACLE_METRIC=100.0`.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Epics 1–4 completed the pure-Go AST, playback compiler, MusicXML codec, WASM contracts, MEI/Verovio engraving, Web Audio mid-piece timbre override, and Arrange/Rehearse inline directions & Director Notes UI (`10/11` oracle checks passing, `90.91%`). One user-facing workflow remains incomplete:
1. **Single-Part-Only Timbre Targeting (`actions.ts`, `timbrePolicy.ts`, `timbrePanelView.ts`):** `EditorSnapshot` only stores `timbreTargetPartId: string | null`, and `TimbrePolicy` / `TimbrePanelView` only allow editing one part at a time via `timbre-part-select`. Conductors and arrangers shaping an SATB choir (e.g., making Tenor + Bass warmer or unifying all 4 vocal parts onto `choir-ooh`) must repeat every preset and slider edit per part, polluting the undo stack with fragmented single-part commands.
2. **No Multi-Part Atomic `BatchCommand` Synthesis (`timbrePolicy.ts`):** `TimbrePolicy` currently emits a single `SetPartTimbre` command for one `partId`. There is no multi-part `BatchCommand` builder for preset selection, slider shaping, custom preset rehydration/application, or reset-to-role-default — so a single Undo/Redo cannot revert or restore a section-wide voice-character edit.
3. **No Multi-Part Chip Controls, Section Shortcuts, or Mixed-State Feedback (`timbrePanelView.ts`):** `TimbrePanelView` has no `[data-testid="timbre-part-chip"]` toggles, no `[data-testid="timbre-group-all"]` / role-aware upper/lower shortcuts, and no `[data-testid="timbre-mixed-badge"]` or `"Mixed"` slider indicators when targeted parts diverge.
4. **No Offline Playwright E2E Coverage for Check 11:** `web/e2e/multi-part-timbre-edit.spec.ts` does not yet exist to verify SATB multi-part timbre editing, single-step Undo/Redo, mixed-state detection, and zero runtime errors.

### Target Outcome & Measurable Exit Criteria
Deliver multi-part voice-character (timbre) targeting, mixed-state feedback, atomic `BatchCommand` Undo/Redo, and offline Playwright E2E verification — driving `./scripts/goal-expressive-directions-oracle.sh` from **10/11 (`90.91%`)** to **11/11 (`100.0%`)** while preserving 100% backward compatibility with single-part `timbre-part-select` flows and all purity/LOC/port/bundle invariants.

- **Measurable Exit Criteria:**
  1. **Multi-Part Target State & Synchronization (`web/src/editor/domain/**`):**
     - `EditorSnapshot` adds `timbreTargetPartIds: readonly string[]` kept strictly in sync with `timbreTargetPartId` (which mirrors `timbreTargetPartIds[0] ?? null`).
     - Opening the Sound & Timbre panel initializes `timbreTargetPartIds` from a 2+ part `Selection2D` when present; otherwise preserves valid targets or falls back to explicit `partId` / cursor / first part.
     - `SelectTimbrePart` sets `[partId]` (preserving single-part backward compatibility); toggling a part chip adds/removes that part while blocking deselection of the last remaining part; quick group selection (`all`, `upper`, `lower`) sets the matching role/ensemble subset.
     - `FocusPart` (when panel open) syncs both `timbreTargetPartId` and `timbreTargetPartIds`; `StudioHomePolicy.buildReturnReset` resets both to `null` / `[]`; `reconcileAfterDispatch` prunes removed parts and falls back cleanly.
  2. **Atomic `BatchCommand` Synthesis & Mixed-State Detection (`timbrePolicy.ts`):**
     - Multi-part preset change, slider shape adjustment, custom preset rehydration/apply, and reset synthesize **1 flat atomic `BatchCommand`** (containing only changed `SetPartTimbre` commands, plus at most one deduplicated `SaveCustomTimbre` when rehydrating a local custom preset) so a single Undo/Redo reverts/restores all targeted parts together.
     - Pure mixed-state aggregation detects whether targeted parts differ on `presetId` or any individual `TimbreShape` field (`brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `warmthPct`, `vowelMorphPct`), enabling UI mixed indicators while allowing any edit to unify the targeted field across all selected parts.
  3. **Accessible, Focus-Stable Multi-Part Timbre Panel UI (`timbrePanelView.ts`, `editor.css`):**
     - Renders `[data-testid="timbre-part-chip"]` (`data-part-id="<partId>"`, `aria-pressed="true|false"`), `[data-testid="timbre-group-all"]`, role-aware `[data-testid="timbre-group-upper"]` / `[data-testid="timbre-group-lower"]`, and `[data-testid="timbre-mixed-badge"]` (plus `"Mixed"` `<output>` text on differing sliders).
     - Preserves `[data-testid="timbre-part-select"]`, in-place DOM updates without focus loss during slider drags or chip clicks, `Escape` closing, and read-only `#s=` lock inspection (chips inspectable, mutations disabled).
  4. **Unit, Build, Offline Playwright E2E & Frozen Oracle Gates:**
     - `domainPurity.test.ts` (`<= 500 LOC` per domain file, zero DOM/adapter imports), `timbre.test.ts`, `studioHomePolicy.test.ts`, `staffArrangePolicy.test.ts`, and `directionNotesPolicy.test.ts` pass under `npm --prefix web run test`.
     - `web/src/editor/domain/ports.ts` stays at `15` `export interface` blocks; `npm --prefix web run typecheck` and `npm --prefix web run build` pass (`index-*.js <= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks).
     - `npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts` and `./scripts/goal-expressive-directions-oracle.sh` pass `11/11` (`BIZWF_ORACLE_METRIC=100.0`).

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Command-Only Mutation (`AGENTS.md`):** UI adapters and domain policies never mutate `ScoreDTO` directly; all multi-part timbre edits dispatch typed `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, or `BatchCommand` via `DispatchTimbreCommand`.
2. **Domain Purity & 500 LOC Ratchet (`domainPurity.test.ts`):** Every `web/src/editor/domain/*.ts` file must stay `<= 500 LOC` with zero DOM, browser global, WASM, Verovio, or `../adapters/` references.
3. **Locked Ports & Entry JS Budget:** Zero edits to `web/src/editor/domain/ports.ts` (`15` `export interface` blocks); `web/dist/assets/index-*.js` must stay `<= 160 KB` raw / `<= 60 KB` gz (`>= 4` chunks).
4. **Backward Compatibility & Live Hot-Swap:** Existing single-part `timbre-part-select` flows, live playback hot-swap (zero `StopPlayback`, zero `CoalescedRenderScore`), and custom preset localStorage rehydration must remain regression-free.
5. **Protected Paths Untouched:** Never modify `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires pure TypeScript domain state/multi-part `BatchCommand` synthesis, `TimbrePanelView` DOM controls, CSS styling, unit tests, and an offline Playwright E2E spec.
- **`fe_needed: true`**: Primary deliverable is interactive Web UI (multi-part chips, section group shortcuts, mixed-state badge/labels) verified in Chromium via Playwright.
- **`state_diagram_needed: false`**: `TimbrePanelView` is already an existing modeless drawer (`timbrePanelOpen: boolean`) with no new modal focus-scope lifecycle, posture airgap, or async approval state machine. This epic extends target-set selection (`timbreTargetPartIds`) and atomic `BatchCommand` synthesis, so a state diagram would be unnecessary ceremony.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/editor/domain/{actions.ts,timbrePolicy.ts,editorSession.ts,studioHomePolicy.ts,staffArrangePolicy.ts,selection2d.ts}`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/{timbrePanelView.ts,arrangeRightInspectorView.ts,editorShell.ts}`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`, and `scripts/goal-expressive-directions-oracle.sh` surfaced **six concrete technical traps** for Stage 2 to freeze before implementation:

1. **Both `editorSession.ts` (491 LOC) and `timbrePolicy.ts` (457 LOC) Are Near the Hard 500 LOC Purity Ratchet (`domainPurity.test.ts:28`):**
   - *Empirical finding:* `domainPurity.test.ts:28` hard-fails if any file in `web/src/editor/domain/*.ts` exceeds `500` lines. `editorSession.ts` is **491 LOC** (9 lines of headroom) and `timbrePolicy.ts` is **457 LOC** (43 lines of headroom). Meanwhile, `scripts/goal-expressive-directions-oracle.sh:687` statically asserts `"BatchCommand" in policy_src` directly on `web/src/editor/domain/timbrePolicy.ts`.
   - *Challenge:* Adding multi-part targeting, `Selection2D` part extraction, role-aware section groups, mixed-state aggregation, and multi-part `BatchCommand` synthesis directly into `timbrePolicy.ts` or new switch cases into `editorSession.ts` will immediately breach 500 LOC.
   - *Required Stage 2 Decision:* Split pure multi-part target/group/mixed-state helpers into a sibling pure domain module (e.g., `web/src/editor/domain/timbreMultiPartPolicy.ts`) while keeping `BatchCommand` synthesis wired in `timbrePolicy.ts` and keeping `editorSession.ts` delegation compact (via `TimbrePolicy.initialSnapshotFields()` and shared timbre case routing) so every file in `web/src/editor/domain/*.ts` stays `<= 495 LOC`.

2. **Single-Part `action.partId` Override & `ArrangeRightInspectorViewModel.buildSoundTabAction()` Clobber Trap (`timbrePanelView.ts:190-270`, `timbrePolicy.ts:277`, `arrangeRightInspectorView.ts:50-56`):**
   - *Empirical finding:* `TimbrePanelView` currently dispatches `partId: this.activePartId` on every `SetPartTimbrePreset`, `UpdatePartTimbreShape`, `ResetPartTimbre`, and `SaveCustomTimbre`, and `handleMutatingTimbreAction` (`timbrePolicy.ts:277`) resolves a single `action.partId ?? snap.timbreTargetPartId`. Worse, `ArrangeRightInspectorViewModel.buildSoundTabAction()` (`arrangeRightInspectorView.ts:50-56`) always passes `partId: this.activePartId` when opening the Sound & Timbre tab — which would collapse a 2+ part `Selection2D` back to 1 part!
   - *Challenge:* If `TimbrePanelView` continues sending `partId: this.activePartId`, multi-part edits silently mutate only the primary part; if `buildSoundTabAction()` overrides `Selection2D`, multi-staff selection initialization breaks.
   - *Required Stage 2 Decision:* Freeze action target resolution: omit `partId` from `TimbrePanelView` preset/shape/reset dispatches so `TimbrePolicy` resolves `snap.timbreTargetPartIds` (while preserving explicit `action.partId` for backward-compatible unit tests and `timbre-part-select`), and let `ToggleTimbrePanel` initialize `timbreTargetPartIds` from `Selection2D` whenever the selection spans 2+ distinct parts (updating `buildSoundTabAction()` not to force a single `partId` over a multi-part `Selection2D`).

3. **Flat Atomic `BatchCommand` Synthesis & Custom Preset Rehydration Deduplication (`timbrePolicy.ts:346-360`):**
   - *Empirical finding:* `buildSetPresetCommand()` for an unhydrated `custom:<id>` preset already returns a `BatchCommand` wrapping `[SaveCustomTimbre, SetPartTimbre]`. Naively mapping `buildSetPresetCommand` over N targeted parts would create nested `BatchCommand`s and duplicate `SaveCustomTimbre` commands.
   - *Challenge:* Multi-part slider shaping must preserve each part's own `presetId` and untouched shape fields while pruning each part's updated shape against its own base preset; multi-part custom preset application must emit at most **one** `SaveCustomTimbre` followed by only the changed `SetPartTimbre` commands inside a single flat `BatchCommand` (or a single `SetPartTimbre` if only 1 part changes, or `null` if 0 parts change), guaranteeing 1-step Undo/Redo.
   - *Required Stage 2 Decision:* Freeze the exact command-list normalization rules for `buildSetPresetCommandForParts`, `buildUpdateShapeCommandForParts`, and `buildResetCommandForParts`, plus `SaveCustomTimbre` behavior when multiple parts are selected (saves from the primary part `timbreTargetPartIds[0]`).

4. **Mixed-State Projection & In-Place DOM Focus Stability (`timbrePanelView.ts:128-375`):**
   - *Empirical finding:* `TimbrePanelView` creates controls once and updates them in place so dragging a range slider or tabbing through controls never loses focus.
   - *Challenge:* Re-creating `[data-testid="timbre-part-chip"]` buttons on every `render()` drops keyboard focus immediately after clicking a chip. Additionally, when targeted parts have differing presets or slider values, `<select data-testid="timbre-preset-select">` and slider `<output>` elements must clearly surface mixed state (`[data-testid="timbre-mixed-badge"]` visible, differing slider `<output>` showing `"Mixed"`) without breaking `selectOption("choir-ooh")` or range slider drags that unify all targeted parts.
   - *Required Stage 2 Decision:* Freeze chip DOM caching (rebuild chips/groups only when `partOptionsSignature()` changes; toggle `aria-pressed` and active classes in place), exact mixed-state display for `presetSelect` (e.g., mixed option / badge) and sliders (`"Mixed"` label while keeping `<input type="range">` enabled at the primary part's value), and the last-remaining-part guard when clicking the sole active chip.

5. **Role-Aware Quick Groups, Snapshot Fixture Ripple & Read-Only `#s=` Lock:**
   - *Empirical finding:* `ode-to-joy.jiwa.json` has 4 SATB parts (`p_17` Soprano/`soprano`, `p_97` Alto/`alto`, `p_175` Tenor/`tenor`, `p_253` Bass/`bass`). Several unit tests (`directionNotesPolicy.test.ts:173`, `studioHomePolicy.test.ts`, `staffArrangePolicy.test.ts`) construct `EditorSnapshot` literals directly.
   - *Challenge:* Adding a required `timbreTargetPartIds: readonly string[]` field to `EditorSnapshot` will cause TypeScript errors in any test constructing a raw snapshot literal unless updated. Role-aware shortcuts (`timbre-group-upper` = `soprano`/`alto`, `timbre-group-lower` = `tenor`/`bass`) must degrade gracefully for non-SATB ensembles (hiding upper/lower when inapplicable while keeping `timbre-group-all` when `parts.length >= 2`). On read-only `#s=` links, inspecting via chips/groups must stay allowed while mutations stay blocked.
   - *Required Stage 2 Decision:* Freeze role-group predicates (`upper` vs `lower`), list all `EditorSnapshot` test fixture updates, and verify `#s=` read-only behavior.

6. **Playwright E2E Entry Point (`hero-open-score-btn` vs. `ac27`) & Entry JS Budget (`111 KB / 160 KB` Raw):**
   - *Empirical finding:* `web/dist/assets/index-*.js` is currently **111 KB raw** (limit `<= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks), and `TimbrePanelView` is already lazily loaded via `lazyStudioPanels.ts`. The live SATB demo entry point on Studio Home is `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`, matching `web/e2e/expressive-directions-and-director-notes.spec.ts`), and `exportJiwaJsonText` in `web/e2e/helpers/offlineHarness.ts` allows deterministic inspection of `ScoreDTO.parts[].timbre`. (Note: older `web/e2e/ac27-customizable-playback-timbre.spec.ts` still references `"Abide With Me (Demo)"` — Stage 2 should audit whether to keep `ac27` untouched or update its demo opener if run in verification.)
   - *Required Stage 2 Decision:* Freeze the offline Playwright E2E flow in `web/e2e/multi-part-timbre-edit.spec.ts` using `[data-testid="hero-open-score-btn"]` + `timbre-trigger` (or `inspector-tab-sound`) + `timbre-part-chip` (Tenor `p_175` + Bass `p_253`) + `timbre-group-all` + `choir-ooh` + `timbre-slider-brightness` + `timbre-slider-warmth` + `exportJiwaJsonText` verification of Soprano/Alto untouched vs. Tenor/Bass mutated + single `Control+z` Undo & Redo + `timbre-mixed-badge` verification + zero console/page/HTTP >= 400 errors.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Domain Purity, Unit & Build Budgets:** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `domainPurity.test.ts`, `timbre.test.ts`, `studioHomePolicy.test.ts`, `staffArrangePolicy.test.ts`, `directionNotesPolicy.test.ts`), and `npm --prefix web run build` (`index-*.js <= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks, `ports.ts` = `15` export interfaces) pass.
2. **Gate 2 — Offline Playwright E2E Spec:** `npx --prefix web playwright test e2e/multi-part-timbre-edit.spec.ts --reporter=list` passes offline with verified SATB Tenor+Bass multi-part mutation, untouched Soprano+Alto, single-step Undo/Redo, mixed-state badge/slider labels, and zero console/page/HTTP >= 400 errors.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-expressive-directions-oracle.sh`):** Passes `11/11` checks (`BIZWF_ORACLE_METRIC=100.0`), turning `check:e2e-multi-part-voice-character-editing` green with zero regressions on checks 1–10.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`multi-part-voice-character-timbre-editing` — Vertical Epic 5):**
- Pure domain multi-part timbre target state (`timbreTargetPartIds`), actions (`ToggleTimbrePart`, `SelectTimbreGroup`), `Selection2D` multi-part initialization, mixed-state projection, and atomic `BatchCommand` synthesis in `web/src/editor/domain/**` + unit tests.
- `TimbrePanelView` multi-part chips (`timbre-part-chip`), quick section groups (`timbre-group-all`, `timbre-group-upper`, `timbre-group-lower`), mixed-state badge (`timbre-mixed-badge`) and `"Mixed"` slider labels, `ArrangeRightInspectorView` Sound tab handoff, and CSS styling in `web/src/styles/editor.css` + adapter unit tests.
- Offline Playwright E2E test suite `web/e2e/multi-part-timbre-edit.spec.ts`.

**Explicitly Out of Scope (Already Complete or Protected):**
- Changes to `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, or `web/src/playback/**` (`BatchCommand` and `SetPartTimbre` are already supported end-to-end in Go core and WASM).
- Any edits to `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `editor-timbre-domain` (`web/src/editor/domain/{actions.ts,timbrePolicy.ts,timbreMultiPartPolicy.ts,editorSession.ts,studioHomePolicy.ts,staffArrangePolicy.ts}` + domain unit tests in `web/src/editor/timbre.test.ts` and `web/src/editor/domain/__tests__/**`): `timbreTargetPartIds` state/sync, `Selection2D` multi-part initialization, part-chip toggle with last-part guard, role-aware section groups, mixed-state detection, and flat atomic `BatchCommand` synthesis within the `<= 500 LOC` purity ratchet.
2. `editor-timbre-ui-and-e2e` (`web/src/editor/adapters/{timbrePanelView.ts,arrangeRightInspectorView.ts}`, `web/src/styles/editor.css`, adapter tests in `web/src/editor/timbre.test.ts`, and `web/e2e/multi-part-timbre-edit.spec.ts`): Multi-part chip bar, quick group buttons, mixed-state badge & slider labels, focus-stable in-place DOM updates, CSS styling, and offline SATB Playwright E2E covering check 11.

---

## Nominated Research Council Experts

`nominated_personas: [editor-timbre-domain-architect, timbre-panel-ux-accessibility-specialist, playwright-e2e-and-budget-auditor]`

1. **`editor-timbre-domain-architect`**: Freezes the pure domain module split (`timbrePolicy.ts` + optional `timbreMultiPartPolicy.ts`, keeping every `web/src/editor/domain/*.ts` file `<= 500 LOC` while preserving `BatchCommand` in `timbrePolicy.ts`), `timbreTargetPartIds` ↔ `timbreTargetPartId` invariants across `ToggleTimbrePanel` (`Selection2D`), `SelectTimbrePart`, `ToggleTimbrePart`, `SelectTimbreGroup`, `FocusPart`, `StudioHomePolicy`, and `reconcileAfterDispatch`, plus flat deduplicated `BatchCommand` synthesis and mixed-state aggregation.
2. **`timbre-panel-ux-accessibility-specialist`**: Freezes the `TimbrePanelView` DOM contract (`timbre-part-chip` with `data-part-id` and `aria-pressed`, `timbre-group-all`, role-aware `timbre-group-upper`/`timbre-group-lower`, `timbre-mixed-badge`, `"Mixed"` slider `<output>` labels), in-place DOM caching for zero focus drop during slider drags and chip toggles, backward compatibility with `timbre-part-select`, `ArrangeRightInspectorView` Sound tab handoff, and `#s=` read-only lock behavior.
3. **`playwright-e2e-and-budget-auditor`**: Audits `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `web/dist/assets/index-*.js` entry bundle budget (`<= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks), and designs `web/e2e/multi-part-timbre-edit.spec.ts` to deterministically verify SATB Tenor+Bass multi-part editing, `timbre-group-all`, untouched Soprano/Alto via `ScoreDTO` export, single-step `Control+z` Undo and Redo, `timbre-mixed-badge` on differing parts, and zero console/page/HTTP >= 400 errors.
