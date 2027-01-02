# 02b. Epic PRD — `multi-part-voice-character-timbre-editing`

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `editor-timbre-domain` (Wave 1, `web/src/editor/domain/**`) and `editor-timbre-ui-and-e2e` (Wave 2, `web/src/editor/adapters/**`, `web/src/styles/editor.css`, `web/e2e/multi-part-timbre-edit.spec.ts`)  
> **Research Council Roster:** Product Manager, Software Architect, Editor Timbre Domain Architect, Timbre Panel UX & Accessibility Specialist, Playwright E2E & Budget Auditor

---

## In Three Sentences

Conductors and arrangers can shape a single part's timbre in `jiwa`, yet unifying voice character across multiple staves (such as Tenor + Bass or an entire SATB choir) forces repetitive per-part edits that fragment undo history. This epic introduces multi-part timbre targeting (`timbreTargetPartIds`) with part chips, role-aware section shortcuts, `Selection2D` multi-staff initialization, mixed-state detection, and flat atomic `BatchCommand` synthesis for single-step Undo and Redo. Keeping pure multi-part logic in a dedicated domain helper preserves the 500-line purity ratchet, adds zero bytes to the entry JS bundle, and drives the goal oracle from 10 of 11 checks to 11 of 11 (`100.0%`).

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance oracle from `10/11` (`90.91%`) to `11/11` (`100.0%`) |
| **Multi-Part Targeting** | Part chips (`timbre-part-chip`), section groups (`all`/`upper`/`lower`), `Selection2D` init |
| **Atomic History** | 1 flat `BatchCommand` per multi-part preset, slider, custom rehydration, or reset edit |
| **Mixed-State UX** | `timbre-mixed-badge`, `"Mixed presets…"` select state, `"Mixed"` slider outputs |
| **Domain & Bundle** | New `timbreMultiPartPolicy.ts` (`<= 500` LOC); `0 B` added to `index-*.js`; `ports.ts` locked at `15` |
| **Out of Scope** | Go core, WASM contracts, engraver, playback engine, `ac27`, `vite.config.ts`, frozen scripts |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Vertical Epics 1 through 4 delivered expanded dynamics, score text directions, persistent Director Notes, and Arrange/Rehearse inline editing (`10/11` goal oracle checks passing, `90.91%`). The sole remaining failure (`check:e2e-multi-part-voice-character-editing`) reflects four gaps in the Playback Timbre workflow:

1. **Single-part-only targeting (`actions.ts`, `timbrePolicy.ts`, `timbrePanelView.ts`):** `EditorSnapshot` tracks only a single `timbreTargetPartId: string | null`, and `TimbrePanelView` exposes only a single-select dropdown (`timbre-part-select`). Arrangers cannot select Tenor + Bass or an entire vocal section together, nor does opening the Sound & Timbre panel honor a multi-staff `Selection2D`.
2. **Fragmented undo history with no multi-part `BatchCommand` synthesis (`timbrePolicy.ts`):** Editing two or four parts requires repeating every preset and slider change per part, pushing separate `SetPartTimbre` commands onto the undo stack so one `Ctrl+Z` / `Cmd+Z` cannot revert a section-wide voice-character edit.
3. **No section shortcuts or mixed-state feedback (`timbrePanelView.ts`):** There are no toggleable part chips (`timbre-part-chip`), no quick section group buttons (`timbre-group-all`, `timbre-group-upper`, `timbre-group-lower`), and no mixed-value badge (`timbre-mixed-badge`) or `"Mixed"` slider labels when targeted parts diverge.
4. **No offline Playwright E2E suite for Check 11:** `web/e2e/multi-part-timbre-edit.spec.ts` does not yet exist to verify multi-part SATB editing, untouched non-targeted parts, single-step atomic Undo/Redo, mixed-state feedback, and zero runtime errors.

### Concrete Worked Example (Shaping Tenor + Bass on Ode to Joy)

1. **Boot the SATB demo offline:** Arranger "Nadia" opens `jiwa`, clicks `Try Ode to Joy`, and opens the Sound & Timbre panel (`inspector-tab-sound` or `timbre-trigger`). All four SATB parts (`Soprano`, `Alto`, `Tenor`, `Bass`) appear as toggleable chips above the existing single-part dropdown, alongside `All`, `Upper`, and `Lower` quick group shortcuts.
2. **Target Tenor + Bass safely:** Nadia clicks `Lower` (or toggles the Tenor and Bass chips directly). Only `Tenor` (`p_175`) and `Bass` (`p_253`) show `aria-pressed="true"`; attempting to deselect the sole remaining active chip is blocked so the target set is never empty.
3. **Unify preset and character in one pass:** Nadia selects `Choir Ooh` (`choir-ooh`), raises `Brightness` to `80%`, and softens `Warmth` to `45%`. Both Tenor and Bass update atomically while Soprano (`p_17`) and Alto (`p_97`) remain untouched at their default `choir-aah` timbre.
4. **Inspect mixed values across the whole choir:** Nadia clicks `All` (`timbre-group-all`). Because Soprano/Alto (`choir-aah`) and Tenor/Bass (`choir-ooh`, brightness `80%`, warmth `45%`) now differ, the amber mixed-state badge (`timbre-mixed-badge`) appears, the preset selector displays `"Mixed presets…"`, and differing slider outputs display `"Mixed"`.
5. **Revert and restore atomically:** Nadia switches back to `Lower` and presses `Ctrl+Z` (`Cmd+Z`) once. Both Tenor and Bass revert their warmth override together in a single undo step; two more single undo steps revert brightness and preset back to default, and Redo restores both parts together.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Bima")** | Voicing SATB/SSAATTBB rehearsals | Warm up Lower or Upper voices together in seconds | One-click `Lower`/`Upper`/`All` shortcuts and part chips |
| **Arranger ("Nadia")** | Shaping multi-staff sound character | Experiment freely and undo section edits cleanly | Flat atomic `BatchCommand` single-step Undo/Redo |
| **Singer ("Sinta")** | Inspecting a `#s=` rehearsal link | Compare part voices without altering the shared score | Inspectable chips/groups and mixed readout; mutations locked |

### North-Star Measurable Exit Criteria

1. **Synchronized Multi-Part Targets (`web/src/editor/domain/**`):** `EditorSnapshot` maintains `timbreTargetPartIds: readonly string[]` strictly synced with `timbreTargetPartId` (always non-empty while a score with parts is loaded, initialized from 2+ part `Selection2D` on panel open, reset to `[]` on Studio Home return, synced on `FocusPart`, and reconciled on `RemovePart` and score load/preset).
2. **Flat Atomic `BatchCommand` Synthesis & Mixed-State Projection:** Multi-part preset, slider shape, custom preset rehydration, and reset mutations each emit at most **1 flat atomic `BatchCommand`** (zero nested batches, at most one deduplicated `SaveCustomTimbre`, no-ops collapsed to `null`), and mixed-state aggregation accurately reports `presetMixed` and per-slider `mixedFields`.
3. **Focus-Stable Accessible Multi-Part UI:** `TimbrePanelView` renders in-place cached `[data-testid="timbre-part-chip"]`, `[data-testid="timbre-group-all"]`, role-aware `timbre-group-upper`/`timbre-group-lower`, and `[data-testid="timbre-mixed-badge"]` + `"Mixed"` slider outputs while preserving 100% compatibility with `timbre-part-select`, live playback hot-swap, `Escape`, and `#s=` read-only lock.
4. **Green Unit, Purity, Bundle & `11/11` Oracle Gates:** TypeScript typecheck, Vitest (`<= 500` LOC domain purity, zero `localStorage`/DOM imports), Vite build (`index-*.js <= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks, `ports.ts` locked at `15`), `web/e2e/multi-part-timbre-edit.spec.ts`, and `./scripts/goal-expressive-directions-oracle.sh` (`11/11`, `BIZWF_ORACLE_METRIC=100.0`) all pass.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `web/src/editor/domain/{actions.ts,timbrePolicy.ts,editorSession.ts,selection2d.ts,studioHomePolicy.ts,staffArrangePolicy.ts,ports.ts}`, `web/src/editor/adapters/{timbrePanelView.ts,arrangeRightInspectorView.ts,editorShell.ts,lazyStudioPanels.ts}`, `web/src/styles/editor.css`, `web/vite.config.ts`, `web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`, and `scripts/goal-expressive-directions-oracle.sh`. Seven binding decisions resolve every technical and regression trap before Stage 4 design.

### Decision 1: Dedicated `timbreMultiPartPolicy.ts`, `500`-Line Ratchet & Oracle Token Lock

`domainPurity.test.ts:28` hard-fails if any file in `web/src/editor/domain/*.ts` exceeds `500` lines, and currently `editorSession.ts` sits at `491` lines (`9` lines headroom) while `timbrePolicy.ts` sits at `457` lines (`43` lines headroom). Simultaneously, `scripts/goal-expressive-directions-oracle.sh:687` statically asserts `"BatchCommand" in policy_src` directly on `web/src/editor/domain/timbrePolicy.ts`.

- **New pure sibling module:** Create `web/src/editor/domain/timbreMultiPartPolicy.ts` (~150–210 lines, zero DOM/browser/WASM/adapter/`localStorage` references) owning `TimbreSectionGroup` (`"all" | "upper" | "lower"`), `Selection2D` part-ID extraction (`resolveSelectionPartIds`), target-list normalization (`resolveTargetPartIds`), chip toggling with last-part guard (`togglePartId`), role-aware section group resolution (`resolveGroupPartIds`, `hasDistinctGroup`), score/removal reconciliation (`reconcileTargetPartIds`), and mixed-state aggregation (`summarizeMultiPartTimbre`).
- **Keep `BatchCommand` in `timbrePolicy.ts`:** Implement `buildSetPresetCommandForParts`, `buildUpdateShapeCommandForParts`, and `buildResetCommandForParts` directly in `timbrePolicy.ts` (keeping the `"BatchCommand"` literal present there) while delegating target/group/mixed-state helpers to `timbreMultiPartPolicy.ts`, keeping `timbrePolicy.ts <= 495` lines.
- **Keep `editorSession.ts <= 495` lines:** Add `TimbrePolicy.initialSnapshotFields()` for `EditorSessionFactory.createBooting()`, add `"ToggleTimbrePart"` and `"SelectTimbreGroup"` to the existing timbre `case` line, initialize targets via `TimbrePolicy.targetsForScore(action.score)` in `handleBootSucceeded`, and sync `timbreTargetPartIds: tSync.timbreTargetPartIds` in `handleDispatchSucceeded` (~`+1` net line, keeping `editorSession.ts <= 493` lines).

### Decision 2: `timbreTargetPartIds` State Invariants, Actions & Fixture Ripple

`EditorSnapshot` adds `readonly timbreTargetPartIds: readonly string[]`, kept strictly synchronized with `timbreTargetPartId`: whenever `score !== null && score.parts.length > 0`, `timbreTargetPartIds` contains `>= 1` valid live `partId`s in score order and `timbreTargetPartId === (timbreTargetPartIds[0] ?? null)`; when `score === null`, `timbreTargetPartIds === []` and `timbreTargetPartId === null`.

- **New domain actions (`actions.ts`):**
  - `{ readonly type: "ToggleTimbrePart"; readonly partId: string }`
  - `{ readonly type: "SelectTimbreGroup"; readonly group: "all" | "upper" | "lower" }`
- **Exact transition rules:**
  - `BootSucceeded` / `DispatchSucceeded` (`origin: "load" | "preset"`): initialize `timbreTargetPartIds` to `[score.parts[0].partId]` (or `[]` if empty) and `timbreTargetPartId` to `score.parts[0]?.partId ?? null`.
  - `ToggleTimbrePanel` (opening): (1) if `action.partId` is omitted and `snap.selection` spans `>= 2` distinct parts (computed from `anchorStaffIdx..extentStaffIdx` via `CursorPosition.listStaves(score)`), set `timbreTargetPartIds` to those distinct part IDs in score order; (2) else if `action.partId` is provided and exists in `score.parts`, set `[action.partId]`; (3) else preserve existing valid `snap.timbreTargetPartIds` when non-empty, or fall back to `[resolveTargetPartId(score, snap.timbreTargetPartId, snap.cursor)]`.
  - `SelectTimbrePart`: validates `partId` exists and sets `timbreTargetPartIds = [partId]`, `timbreTargetPartId = partId` (backward compatible with `timbre-part-select`).
  - `ToggleTimbrePart`: validates `partId` exists; adds or removes `partId` (maintaining score order). Attempting to deselect the sole remaining active part is rejected with `{ type: "AnnouncePolite", message: "At least one part must remain selected." }` and zero state change.
  - `SelectTimbreGroup`: `"all"` -> all parts; `"upper"` -> roles `soprano | alto`; `"lower"` -> roles `tenor | bass`. If the group matches `>= 1` parts, sets `timbreTargetPartIds` to those IDs in score order (`timbreTargetPartId = ids[0]`); if empty (e.g., `"lower"` on a String Quartet), no-op.
  - `FocusPart` (`staffArrangePolicy.ts`): when `snap.timbrePanelOpen` is `true`, updates both `timbreTargetPartId = targetPart.partId` and `timbreTargetPartIds = [targetPart.partId]`.
  - `StudioHomePolicy.buildReturnReset` (`studioHomePolicy.ts`): resets `timbrePanelOpen: false`, `timbreTargetPartId: null`, `timbreTargetPartIds: []`.
  - `reconcileAfterDispatch` (`RemovePart` / `edit`): prunes deleted `partId`s from `timbreTargetPartIds`; if empty and `nextScore.parts.length > 0`, falls back to `[nextScore.parts[0].partId]`.
- **Snapshot test fixture ripple:** Update raw/spread `EditorSnapshot` fixtures in `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` (raw literal at line 173), `studioHomePolicy.test.ts` (line 84 + assertion for `timbreTargetPartIds: []`), and `staffArrangePolicy.test.ts` (line 311 + assertion for `timbreTargetPartIds: ["p_b"]`).

### Decision 3: Flat Atomic `BatchCommand` Synthesis & Deduplication Rules

`buildSetPresetCommand()` currently returns a `BatchCommand` wrapping `[SaveCustomTimbre, SetPartTimbre]` when rehydrating a localStorage-only custom preset. Mapping it naively across `N` parts would nest `BatchCommand`s and duplicate `SaveCustomTimbre`.

- **Target resolution in `handleMutatingTimbreAction`:** If explicit `action.partId` is supplied, target `[action.partId]` (preserving 100% compatibility with all existing single-part tests). Otherwise resolve `TimbreMultiPartPolicy.resolveTargetPartIds(score, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor)`.
- **Preset change (`buildSetPresetCommandForParts`):**
  - Validate built-in preset or resolve `custom:<id>` from `score.customTimbres` / `storedCustomTimbres`.
  - If `custom:<id>` is not yet in `score.customTimbres`, prepend **at most one** `{ type: "SaveCustomTimbre", preset: found }` command.
  - Append `{ type: "SetPartTimbre", partId, timbre: { presetId } }` only for targeted parts where `!equalPartTimbre(part.timbre, candidate)` (or when rehydrating an unhydrated custom preset).
  - Collapse: `0` commands -> `null`; `1` command -> that single command; `>= 2` commands -> **1 flat `BatchCommand`** (retaining `label: "rehydrate-timbre"` for single-part custom rehydration so `FIX-AC4-03` in `timbre.test.ts:449` stays green, and `label: "multi-part-timbre"` for multi-part batches).
- **Shape slider update (`buildUpdateShapeCommandForParts`):**
  - For each targeted part independently, resolve that part's own base layer (`presetId` + `baseShape`), apply `patch` onto that part's existing `part.timbre?.shape`, prune against that part's own `baseShape` (preserving explicit `0`s), and append `{ type: "SetPartTimbre", partId, timbre: candidate }` only when changed.
  - Preserves each part's own `presetId` and untouched shape parameters when unifying one slider across mixed parts.
  - Collapse: `0` -> `null`; `1` -> single `SetPartTimbre`; `>= 2` -> **1 flat `BatchCommand`** (`label: "multi-part-timbre-shape"`).
  - Because `EditorShell` dispatches `DispatchTimbreCommand` synchronously, the duplicate `change` event following `input` on a slider evaluates `equalPartTimbre === true` on all targeted parts and returns `null`, guaranteeing **1 undo step per slider edit**.
- **Reset (`buildResetCommandForParts`):** Emit `{ type: "SetPartTimbre", partId, timbre: null }` only for targeted parts with `part.timbre !== undefined`; collapse `0 -> null`, `1 -> single command`, `>= 2 -> 1 flat BatchCommand` (`label: "multi-part-timbre-reset"`).
- **Save Custom Preset (`SaveCustomTimbre`):** Derives the saved preset from the primary targeted part (`action.partId ?? targetPartIds[0]`) via existing single-command `SaveCustomTimbre`.

### Decision 4: Backward-Compatible Dispatch Rules in `TimbrePanelView` & `ArrangeRightInspectorView`

Auditing existing unit tests uncovered two exact payload assertions that would fail if `partId` were blindly removed from view dispatches:
- `web/src/editor/timbre.test.ts:644, 665` asserts `{ type: "UpdatePartTimbreShape", partId: "p_s", patch: { brightnessPct: 85 } }` and `{ type: "SaveCustomTimbre", partId: "p_s", name: "Warm Choir" }` when a single part is targeted.
- `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts:390` asserts clicking `inspector-tab-sound` with no multi-part selection dispatches `{ type: "ToggleTimbrePanel", open: true, partId: "p_s" }`.

- **`TimbrePanelView` dispatch rule:** Track `activePartIds: readonly string[]` (primary `activePartId = activePartIds[0] ?? null`). For `SetPartTimbrePreset`, `UpdatePartTimbreShape`, and `ResetPartTimbre`, include `partId: activePartIds[0]` when `activePartIds.length === 1` and **omit `partId`** when `activePartIds.length > 1` so `TimbrePolicy` resolves `snap.timbreTargetPartIds`. Keep `partId: this.activePartId` on `SaveCustomTimbre`, and keep `{ type: "SelectTimbrePart", partId }` on `timbre-part-select`.
- **`ArrangeRightInspectorViewModel.buildSoundTabAction()` rule:** Compute `hasMultiPartSelection = TimbreMultiPartPolicy.resolveSelectionPartIds(snap.score, snap.selection).length >= 2`. When `hasMultiPartSelection` is `true`, return `{ type: "ToggleTimbrePanel", open: true }` (omitting `partId` so `ToggleTimbrePanel` initializes `timbreTargetPartIds` from `Selection2D`); otherwise return `{ type: "ToggleTimbrePanel", open: true, ...(this.activePartId ? { partId: this.activePartId } : {}) }`.

### Decision 5: Mixed-State UI Contract, In-Place Focus Stability & Accessibility

- **Part chips (`[data-testid="timbre-part-chip"]`):** Container `<div class="jiwa-timbre-part-chips" role="group" aria-label="Target parts">` (hidden when `parts.length < 2`). Each `<button type="button" class="jiwa-btn jiwa-timbre-chip" data-testid="timbre-part-chip" data-part-id="<partId>" data-role="<role>" aria-pressed="true|false">` shows `.textContent = part.name`. Never disable the sole active chip (disabling drops keyboard focus); set `data-sole-selected="true"` when `active && targetPartIds.length === 1` and let `TimbrePolicy` enforce the guard cleanly.
- **Quick section groups:** Container `<div class="jiwa-timbre-groups" role="group" aria-label="Part section shortcuts">` (hidden when `parts.length < 2`) containing:
  - `[data-testid="timbre-group-all"]` (`"All"`, visible when `parts.length >= 2`, `aria-pressed="true"` iff all parts targeted).
  - `[data-testid="timbre-group-upper"]` (`"Upper"`, visible iff `upperIds.length > 0 && upperIds.length < parts.length`, `aria-pressed="true"` iff exact set match).
  - `[data-testid="timbre-group-lower"]` (`"Lower"`, visible iff `lowerIds.length > 0 && lowerIds.length < parts.length`, `aria-pressed="true"` iff exact set match).
- **Mixed-state indicators:**
  - `[data-testid="timbre-mixed-badge"]`: `<p class="jiwa-timbre-mixed-badge" data-testid="timbre-mixed-badge" role="status" aria-live="polite">`, `hidden = !vm.hasMixedValues`; displays `"Mixed values across N parts — editing unifies all selected."` (updating `.textContent` only on change).
  - `timbre-preset-select`: Create one persistent `<option value="" disabled hidden>Mixed presets…</option>` directly under `presetSelect` **before** `optgroup[label="Built-In"]` (keeping `Built-In` option count at `14` and `Custom` count intact for `timbre.test.ts:606-615`). When `vm.presetMixed` is `true`, unhide the option, set `presetSelect.value = ""` and `dataset.mixed = "true"` (ensuring selecting **any** preset, including the primary part's own preset, fires `change`), and disable `timbre-delete-custom-btn` (`canDeleteCustom = !vm.presetMixed && vm.isCustomSelected && !vm.readOnly`).
  - Sliders (`SLIDER_SPECS`): When `vm.mixedFields.has(spec.field)`, set `<output>` text to `"Mixed"` (`output.dataset.mixed = "true"`) and `input.setAttribute("aria-valuetext", "Mixed")` while keeping `<input type="range">` enabled at the primary part's numeric value (`vm.plan[spec.field]`).
- **In-place DOM caching (zero focus drop):** Include `part.role` in `partOptionsSignature()` (`partId:name:role`). Cache chip buttons in a `Map<string, HTMLButtonElement>` and rebuild `<option>`s/chips **only** when `partSig !== this.lastPartSig`. On normal renders, mutate `aria-pressed`, `classList`, `.hidden`, `.value`, and `.textContent` in place so `document.activeElement` never detaches on chip clicks or slider drags.
- **Keyboard, read-only `#s=` lock, XSS & responsive CSS:**
  - Keep `NativeControlKeyGuard` untouched: on chip/group `<button>`s, `Enter` clicks natively, `Space` forwards to `PlayToggle` for live audition, `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` forward to Undo/Redo, and `Escape` closes the drawer to `.jiwa-sheet`.
  - On read-only `#s=` links, keep chips, section groups, `timbre-part-select`, and mixed-state inspection enabled while disabling `timbre-preset-select`, all 6 sliders, reset, and custom preset save/delete controls.
  - Zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`; wrap chip/group rows via `flex-wrap: wrap` with `min-width: 0` so docked (`276px` inspector), floating (`300px` drawer), and mobile (`390x844` floating full-width) render with zero horizontal overflow.

### Decision 6: Zero Entry-Bundle Growth (`0 B` in `index-*.js`) & Locked Ports

Auditing `web/vite.config.ts:46-59` and `web/dist/assets/` confirms `index-*.js` currently measures `113,454 B` (`110.79 KB`) raw / `30,637 B` (`29.92 KB`) gz across `14` JS chunks (headroom `+49.21 KB` raw / `+30.08 KB` gz), and `web/src/editor/domain/ports.ts` has exactly `15` `export interface ` blocks.

- `timbrePolicy.ts` and `timbreMultiPartPolicy.ts` route automatically into `editor-domain-*.js` (`0 B` added to `index-*.js`).
- `timbrePanelView.ts` routes automatically into lazy `timbre-*.js` (`0 B` added to `index-*.js`).
- `arrangeRightInspectorView.ts` routes automatically into lazy `arrange-*.js` (`0 B` added to `index-*.js`).
- Zero edits to `web/vite.config.ts` or `web/src/editor/domain/ports.ts`.

### Decision 7: Deterministic Offline Playwright E2E Spec (`web/e2e/multi-part-timbre-edit.spec.ts`) & Two-Wave Fan-Out

- **Oracle static tokens satisfied:** `timbrePanelView.ts` contains `"timbre-part-chip"`, `"timbre-group-all"`, and `"timbre-mixed-badge"`; `timbrePolicy.ts` contains `"BatchCommand"`; `web/e2e/multi-part-timbre-edit.spec.ts` contains `"timbre-part-chip"`, `"timbre-group-all"`, `"timbre-preset-select"`, and `"timbre-slider-brightness"`.
- **Deterministic SATB E2E sequence (`1440x900`, `/?audio=synth` -> `[data-testid="hero-open-score-btn"]`):**
  1. Verify `>= 60` rendered `.jiwa-page svg g.note` elements on Ode to Joy (`p_17` Soprano, `p_97` Alto, `p_175` Tenor, `p_253` Bass).
  2. Open Sound & Timbre (`inspector-tab-sound`), wait for lazy `[data-testid="timbre-panel"]` visible, verify 4 `timbre-part-chip` buttons and `timbre-group-all`/`timbre-group-upper`/`timbre-group-lower`.
  3. Verify last-part guard on sole active chip `p_17`; verify `timbre-group-all`, `timbre-group-upper`, `timbre-group-lower`, and direct `timbre-part-chip` toggling leaving only Tenor (`p_175`) + Bass (`p_253`) pressed.
  4. Apply preset `"choir-ooh"` (defaults: brightness `38`, warmth `78`), set `timbre-slider-brightness` to `"80"`, and set `timbre-slider-warmth` to `"45"` (explicitly non-default values to avoid no-op edge cases). Export `.jiwa.json` via `exportJiwaJsonText(page)` and assert `p_175` and `p_253` both equal `{ presetId: "choir-ooh", shape: { brightnessPct: 80, warmthPct: 45 } }` while `p_17` and `p_97` remain `timbre === undefined`.
  5. Click `timbre-group-all` -> assert `[data-testid="timbre-mixed-badge"]` is visible and brightness/warmth `<output>` elements show `"Mixed"`; click `timbre-group-lower` -> assert mixed badge hides and outputs show `"80%"` / `"45%"`.
  6. Press `${MOD_KEY}+z` once -> assert warmth reverts on **both** `p_175` and `p_253` in exported `.jiwa.json` (`{ presetId: "choir-ooh", shape: { brightnessPct: 80 } }`) while `p_17` & `p_97` stay `undefined`; press `${MOD_KEY}+Shift+z` once -> assert warmth `"45"` restored on both; press `${MOD_KEY}+z` three times -> assert both `p_175` and `p_253` revert cleanly to `timbre === undefined`; press `${MOD_KEY}+Shift+z` once -> assert `"choir-ooh"` restores on both.
  7. Verify desktop (`1440x900`) and mobile (`390x844`, Rehearse floating drawer) zero horizontal overflow (`scrollWidth <= innerWidth + 1`), zero `httpErrors` (`>= 400`), and `guard.assertZeroErrors()`.
- **Two ordered bounded domains:** Wave 1 (`editor-timbre-domain`) lands pure domain state/policy + unit tests; Wave 2 (`editor-timbre-ui-and-e2e`) lands `TimbrePanelView`, `ArrangeRightInspectorView`, CSS, adapter tests, and `web/e2e/multi-part-timbre-edit.spec.ts` with zero file overlap. Leave legacy `web/e2e/ac27-customizable-playback-timbre.spec.ts` untouched.

---

## 3. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Domain | User Story |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `editor-timbre-domain` | Target multiple parts via chips, section groups, and `Selection2D` safely |
| **US-2** | **P0** | `editor-timbre-domain` | Apply preset, slider, custom, and reset edits as 1 atomic `BatchCommand` |
| **US-3** | **P0** | `editor-timbre-domain` | Detect mixed presets and slider fields accurately across targeted parts |
| **US-4** | **P0** | `editor-timbre-ui-and-e2e` | Render focus-stable part chips, section shortcuts, and mixed-state UI |
| **US-5** | **P0** | `editor-timbre-ui-and-e2e` | Preserve single-part select, `#s=` lock, live hot-swap, and responsive fit |
| **US-6** | **P0** | `editor-timbre-ui-and-e2e` | Prove SATB multi-part edit, atomic Undo/Redo, and mixed state in E2E |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Synchronized `timbreTargetPartIds` State & Lifecycle):** `EditorSnapshot` tracks `timbreTargetPartIds: readonly string[]` strictly synced with `timbreTargetPartId` (`timbreTargetPartIds[0] ?? null`). Loading/booting a score initializes `[score.parts[0].partId]`; `StudioHomePolicy.buildReturnReset` resets to `[]` / `null`; `FocusPart` syncs `[partId]` when `timbrePanelOpen` is `true` (leaving targets unchanged when closed); `reconcileAfterDispatch` prunes removed parts on `RemovePart` with clean fallback to the first surviving part and resets cleanly on `load`/`preset`.
- **AC-2 (US-1 — Chip Toggle Guard, Role-Aware Groups & `Selection2D` Init):** `ToggleTimbrePart` adds/removes valid part IDs in score order and blocks deselecting the last remaining active part with `AnnouncePolite`. `SelectTimbreGroup` maps `"all"` -> all parts, `"upper"` -> `soprano | alto`, `"lower"` -> `tenor | bass` (safe no-op if empty). `SelectTimbrePart` sets `[partId]`. Opening `ToggleTimbrePanel` (with no explicit `partId`) when `Selection2D` spans `>= 2` distinct parts initializes `timbreTargetPartIds` to those parts in score order.
- **AC-3 (US-2 — Flat Atomic `BatchCommand` Synthesis & Deduplication):** `TimbrePolicy` synthesizes multi-part preset, slider shape, custom preset rehydration, and reset mutations into **0 commands (`null`)**, **1 single command**, or **1 flat `BatchCommand`** directly inside `web/src/editor/domain/timbrePolicy.ts`. Rehydrating an unhydrated `custom:<id>` preset across `N >= 2` parts emits at most **one** `SaveCustomTimbre` followed by only changed `SetPartTimbre` commands (zero nested `BatchCommand`s). Multi-part slider shaping preserves each part's own `presetId` and untouched fields, prunes against each part's own base shape (preserving explicit `0`s), and deduplicates identical repeat dispatches to `null`. Explicit `action.partId` continues to target `[action.partId]` for single-part compatibility.
- **AC-4 (US-3 — Pure Mixed-State Aggregation & `500`-Line Purity Ratchet):** `TimbreMultiPartPolicy.summarizeMultiPartTimbre` accurately computes `presetMixed: boolean`, `mixedFields: ReadonlySet<TimbreShapeKey>`, and `hasMixedValues: boolean` across targeted parts (resolving `part.timbre === undefined` against role defaults and custom chains). Every file under `web/src/editor/domain/*.ts` stays `<= 500` lines with zero DOM/browser/WASM/`../adapters/`/`localStorage` references (`domainPurity.test.ts` and `timbre.test.ts` `ETD-04` pass), and `web/src/editor/domain/ports.ts` remains untouched at exactly `15` `export interface` blocks.
- **AC-5 (US-4 — Accessible Part Chips & Role-Aware Group Controls):** `TimbrePanelView` renders `[data-testid="timbre-part-chip"]` (`data-part-id="<partId>"`, `aria-pressed="true|false"`, `data-sole-selected="true"` on sole active chip without disabling it) and `[data-testid="timbre-group-all"]` whenever `parts.length >= 2`, plus `[data-testid="timbre-group-upper"]` and `[data-testid="timbre-group-lower"]` strictly when each role group is a non-empty proper subset of `score.parts`. Both containers hide on 1-part scores while `[data-testid="timbre-part-select"]` stays synced to the primary part.
- **AC-6 (US-4 — Mixed-State Badge, Preset Select & `"Mixed"` Slider Readouts):** When targeted parts differ on preset or any slider field, `[data-testid="timbre-mixed-badge"]` is visible (`role="status"`, `aria-live="polite"`); otherwise hidden. When `presetMixed` is `true`, `timbre-preset-select` displays a persistent disabled hidden `"Mixed presets…"` option (outside both `<optgroup>`s, keeping `Built-In` count = `14`) with `value === ""` so selecting any preset unifies all targeted parts, and disables `timbre-delete-custom-btn`. Each differing slider `<output>` displays `"Mixed"` (`aria-valuetext="Mixed"`) while keeping `<input type="range">` interactive at the primary part's value.
- **AC-7 (US-4 — In-Place DOM Focus Stability & XSS Safety):** `TimbrePanelView` caches chip elements by `partId` and rebuilds `<option>`/`chip` nodes only when `partOptionsSignature()` (`partId:name:role`) changes, preserving `document.activeElement` across chip clicks, group clicks, and slider drags. Both `TimbrePanelView` and `ArrangeRightInspectorView` use zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`.
- **AC-8 (US-5 — Backward-Compatible Payloads, `#s=` Lock & Live Hot-Swap):** `TimbrePanelView` includes `partId` when `activePartIds.length === 1` and omits `partId` on preset/shape/reset when `activePartIds.length > 1` (keeping `timbre.test.ts` single-part assertions green while `SaveCustomTimbre` targets the primary part). `ArrangeRightInspectorViewModel.buildSoundTabAction()` omits `partId` iff `Selection2D` spans `>= 2` parts (preserving `arrangeErgonomicsViews.test.ts:390`). Read-only `#s=` links keep chips, groups, and mixed-state inspection enabled while disabling all mutating controls; live playback hot-swap remains regression-free (zero `StopPlayback`, zero `CoalescedRenderScore`).
- **AC-9 (US-6 — Playwright E2E: SATB Multi-Part Edit & Untouched Parts Isolation):** `web/e2e/multi-part-timbre-edit.spec.ts` boots `/?audio=synth` offline, clicks `[data-testid="hero-open-score-btn"]`, asserts `>= 60` rendered notes, opens Sound & Timbre, verifies all 4 SATB `timbre-part-chip` controls, last-part guard, `timbre-group-all`/`upper`/`lower`, selects Tenor (`p_175`) + Bass (`p_253`), applies `"choir-ooh"` + `brightnessPct: 80` + `warmthPct: 45`, and verifies via exported `.jiwa.json` that both Tenor and Bass updated identically while Soprano (`p_17`) and Alto (`p_97`) remain `timbre === undefined`.
- **AC-10 (US-6 — Playwright E2E: Mixed-State Detection & Atomic Single-Step Undo/Redo):** In the same E2E spec, clicking `timbre-group-all` exposes `[data-testid="timbre-mixed-badge"]` and `"Mixed"` brightness/warmth outputs; switching back to Tenor + Bass hides the badge. A single `${MOD_KEY}+z` Undo reverts warmth on **both** Tenor and Bass together in exported `.jiwa.json`; `${MOD_KEY}+Shift+z` Redo restores both; three consecutive single Undos revert warmth, brightness, and preset back to `timbre === undefined` on both parts, and Redo restores `"choir-ooh"` on both.
- **AC-11 (US-6 — Unit, Typecheck, Build, Responsive & Zero-Error Gates):** `npm --prefix web run typecheck`, `npm --prefix web run test` (including updated `directionNotesPolicy.test.ts`, `studioHomePolicy.test.ts`, `staffArrangePolicy.test.ts`, `arrangeErgonomicsViews.test.ts`, `timbre.test.ts`, and `domainPurity.test.ts`), and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gz (`>= 4` chunks). E2E verifies zero horizontal overflow (`scrollWidth <= innerWidth + 1`) on desktop (`1440x900`) and mobile (`390x844` Rehearse floating drawer), zero console errors, zero `pageerror`, zero external network requests, and zero HTTP `>= 400` responses.
- **AC-12 (US-6 — Goal Oracle `11/11` & Charter Path Guardrails):** `./scripts/goal-expressive-directions-oracle.sh` reports `checks=11/11` and `BIZWF_ORACLE_METRIC=100.0`, turning `check:e2e-multi-part-voice-character-editing` green with zero regressions on checks 1 through 10. Every modified file stays strictly within Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`), with zero edits to forbidden/protected paths (`web/vite.config.ts`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `.bizwf/goals/**`).

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domains

All changes stay strictly inside the TypeScript Web UI (`web/src/editor/**`, `web/src/styles/editor.css`) and Playwright E2E suite (`web/e2e/multi-part-timbre-edit.spec.ts`). Go core (`pkg/core/**`), WASM contracts (`web/src/contracts/**`), MEI engraver (`web/src/engraver/**`), and Web Audio playback (`web/src/playback/**`) already support `BatchCommand` and `SetPartTimbre` end-to-end and remain untouched.

| Wave | Bounded Domain | Owned Paths | Key Deliverables |
| :---: | :--- | :--- | :--- |
| **1** | `editor-timbre-domain` | `web/src/editor/domain/{actions.ts,timbrePolicy.ts,timbreMultiPartPolicy.ts,editorSession.ts,studioHomePolicy.ts,staffArrangePolicy.ts}`, domain tests in `web/src/editor/timbre.test.ts` & `web/src/editor/domain/__tests__/**` | `timbreTargetPartIds` state/sync, `Selection2D` init, chip toggle + last-part guard, role-aware groups, mixed-state summary, flat atomic `BatchCommand` synthesis, Vitest |
| **2** | `editor-timbre-ui-and-e2e` | `web/src/editor/adapters/{timbrePanelView.ts,arrangeRightInspectorView.ts}`, `web/src/styles/editor.css`, adapter tests in `web/src/editor/timbre.test.ts` & `arrangeErgonomicsViews.test.ts`, `web/e2e/multi-part-timbre-edit.spec.ts` | Cached part chips, quick section shortcuts, mixed-state badge/select/slider UI, `Selection2D` Sound tab handoff, responsive CSS, Vitest, Playwright E2E |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-expressive-directions-oracle.sh` | `11/11` (`100.0%`) | All 11 checks `PASS` |
| **Domain Purity** | Lines per `web/src/editor/domain/*.ts` | `<= 495` lines | Hard fail `> 500` lines; `0` DOM/`localStorage` refs |
| **Entry Bundle** | `web/dist/assets/index-*.js` | `~111 KB` raw / `~30 KB` gz (`+0 B` delta) | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Editor Ports** | `web/src/editor/domain/ports.ts` | Untouched (`15` interfaces) | Exact match `15` exported interfaces |
| **Undo Atomicity** | Undo presses per multi-part edit | `1` press reverts all targeted parts | Zero nested `BatchCommand`s; `<= 1` `SaveCustomTimbre` |
| **Responsive Fit** | Viewport fit (`1440x900`, `390x844`) | `0 px` horizontal overflow | `scrollWidth <= innerWidth + 1` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Build part chips, section group buttons, and mixed-state indicators using zero-dependency native DOM primitives (`button`, `aria-pressed`, `role="group"`, `role="status"`, `<option>`). Third-party multi-select or chip libraries would add bundle weight, break in-place focus stability, and conflict with `NativeControlKeyGuard`.
- **Stateless Client & Clean Command Boundary (`12-Factor`):** All score mutations flow exclusively through typed `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, and flat `BatchCommand` payloads dispatched to `pkg/core` via `DispatchTimbreCommand`. Multi-part target selection (`timbreTargetPartIds`) is pure ephemeral UI state that never pollutes `.jiwa.json` or MusicXML exports, and all E2E tests execute 100% offline.
- **Strict Charter Guardrails:** Zero edits to `web/vite.config.ts`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
