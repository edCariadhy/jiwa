# 05a. TRD II — Domain & Essential Complexity Design (`editor-timbre-ui-and-e2e`)

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Bounded Domain:** `editor-timbre-ui-and-e2e` *(Wave 2 of 2 — executes strictly after Wave 1 `editor-timbre-domain` merges to `main`)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`editor-timbre-ui-and-e2e`)  
> **State Diagram:** `state_diagram_needed: false` *(extends existing modeless `TimbrePanelView` drawer with synchronous pure presentation projection and in-place DOM updates; no new modal focus-scope lifecycle or async approval state machine)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, or `pkg/core/**`)  
> **Exclusive Write Scope:** `web/src/editor/adapters/timbrePanelViewModel.ts`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/styles/editor.css`, `web/src/editor/timbre.test.ts` *(adapter test section only, after Wave 1 merge)*, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`, `web/e2e/multi-part-timbre-edit.spec.ts`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`

---

## In Three Sentences

Wave 1 supplies synchronized `timbreTargetPartIds`, pure role-group matching, mixed-state aggregation, and flat atomic `BatchCommand` synthesis, leaving Wave 2 to surface focus-stable multi-part voice-character controls and certify the full workflow offline. This design extracts a pure zero-DOM `TimbrePanelViewModel` Value Object alongside in-place cached part chips, role-aware section shortcuts, mixed-state badge/select/slider indicators, and multi-staff `Selection2D` handoff in `ArrangeRightInspectorView` while keeping every adapter file at or below `500` lines and adding `0 B` to `index-*.js`. Pairing adapter Vitest suites with an offline Chromium Playwright E2E spec on the real SATB Ode to Joy demo lifts `./scripts/goal-expressive-directions-oracle.sh` from `10/11` (`90.91%`) to `11/11` (`100.0%`).

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Presentation Core** | Extract zero-DOM `TimbrePanelViewModel` into `timbrePanelViewModel.ts` (`~145` LOC), re-exported from `timbrePanelView.ts` (`<= 495` LOC) for 100% import compatibility |
| **Cached Multi-Part Controls** | `[data-testid="timbre-part-chip"]` (`Map<string, HTMLButtonElement>`), `[data-testid="timbre-group-all"]`, conditional `timbre-group-upper` / `timbre-group-lower`, zero focus drop |
| **Mixed-State UI** | `[data-testid="timbre-mixed-badge"]` (`role="status"`), persistent disabled hidden `"Mixed presets…"` option before `Built-In` `<optgroup>` (keeps `14` built-ins), `"Mixed"` slider outputs |
| **Backward-Compatible Dispatch** | Include `partId` iff `activePartIds.length === 1`; omit `partId` on preset/shape/reset when `activePartIds.length > 1`; omit `partId` in `ArrangeRightInspectorViewModel` iff `Selection2D` spans `>= 2` parts |
| **Bundle & Oracle Lock** | `0 B` added to `index-*.js` (`<= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks); `timbrePanelView.ts` directly holds `timbre-part-chip`, `timbre-group-all`, `timbre-mixed-badge`; `ports.ts` locked at `15` |
| **Offline E2E & Exit Gate** | `web/e2e/multi-part-timbre-edit.spec.ts` proves Tenor+Bass atomic edits, untouched Soprano+Alto, mixed-state detection, 1-step Undo/Redo, responsive fit, and `11/11` (`100.0%`) oracle |

---

## Worked Example (Shaping Tenor + Bass, Mixed-State Inspection & Single-Step Atomic Undo)

Trace arranger Nadia, choir director Bima, and singer Sinta working offline on the 16-bar Ode to Joy SATB demo (`p_17` Soprano, `p_97` Alto, `p_175` Tenor, `p_253` Bass):

1. **Boot & Open Sound & Timbre:** Nadia opens `/?audio=synth`, clicks `[data-testid="hero-open-score-btn"]` (`>= 60` rendered `.jiwa-page svg g.note` elements), and clicks `[data-testid="inspector-tab-sound"]`. Because `Selection2D` is empty, `ArrangeRightInspectorViewModel.buildSoundTabAction()` dispatches `{ type: "ToggleTimbrePanel", open: true, partId: "p_17" }`. `TimbrePanelView` renders 4 cached `[data-testid="timbre-part-chip"]` buttons (`Soprano` pressed with `data-sole-selected="true"` and `disabled === false`) and all 3 section shortcuts (`All`, `Upper`, `Lower`).
2. **Last-Part Guard & Lower-Voices Targeting:** Bima clicks the sole active `Soprano` chip; focus stays on the exact same DOM `<button>` while `TimbrePolicy` blocks deselection with a polite announcement. Bima clicks `[data-testid="timbre-group-lower"]` (or toggles Tenor and Bass chips directly) so only `Tenor` (`p_175`) and `Bass` (`p_253`) have `aria-pressed="true"` and `timbre-group-lower` shows `aria-pressed="true"`.
3. **Unified Voice-Character Edit (2 Parts, 1 Atomic Command Each):** Because `activePartIds.length === 2`, `TimbrePanelView` omits `partId` when Bima selects `"choir-ooh"`, raises `timbre-slider-brightness` to `"80"`, and lowers `timbre-slider-warmth` to `"45"`. Each edit synthesizes 1 flat `BatchCommand` updating `p_175` and `p_253` identically while leaving `p_17` and `p_97` at `timbre === undefined`, with zero playback stop and zero score re-engraving.
4. **Mixed-State Inspection Across All 4 Parts:** Nadia clicks `[data-testid="timbre-group-all"]`. `TimbrePanelViewModel` projects `presetMixed: true` and `mixedFields: { brightnessPct, warmthPct, ... }`. `[data-testid="timbre-mixed-badge"]` becomes visible (`"Mixed values across 4 parts — editing unifies all selected."`), `timbre-preset-select` switches to `value = ""` showing `"Mixed presets…"` (disabling `timbre-delete-custom-btn`), and differing slider `<output>` elements read `"Mixed"` (`aria-valuetext="Mixed"`) while staying interactive. Clicking `timbre-group-lower` hides the badge and restores `"80%"` / `"45%"`.
5. **Single-Step Undo/Redo & `#s=` Read-Only Safety:** Pressing `${MOD_KEY}+z` once reverts Warmth on **both** Tenor and Bass together in exported `.jiwa.json`; `${MOD_KEY}+Shift+z` restores both; three Undos revert both parts cleanly to `timbre === undefined`. On a shared `#s=` rehearsal link, Sinta clicks chips and section shortcuts to inspect mixed values across sections while preset select, all 6 sliders, reset, and custom preset actions remain disabled.

---

## 1. First-Principles Domain Invariants

Before naming any concrete DOM class or Playwright selector, `editor-timbre-ui-and-e2e` is governed by a pure presentation transition function and nine irreducible domain invariants:

```text
ViewRender:   EditorSnapshot -> TimbrePanelViewModel   (pure, deterministic, zero DOM)
PanelEvent:   (TargetState x UserInput) -> EditorAction | ValidationError
InspectorTab: EditorSnapshot -> ToggleTimbrePanelAction (omits partId iff Selection2D spans >= 2 parts)
```

### 1.1 Irreducible Domain Truths

1. **Strict Command-Only Mutation & Wave 1/Wave 2 Boundary (`AGENTS.md`, `docs/ontology.cue`):**
   - Adapter modules in `web/src/editor/adapters/**` MUST NEVER mutate `ScoreDTO`, `PartDTO.timbre`, or `EditorSnapshot` directly. Every state change dispatches typed Wave 1 `EditorAction` values (`ToggleTimbrePart`, `SelectTimbreGroup`, `SelectTimbrePart`, `SetPartTimbrePreset`, `UpdatePartTimbreShape`, `ResetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `ToggleTimbrePanel`, `CloseTimbrePanel`).
   - Zero edits to `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts` (locked at `15` exported interfaces), `web/vite.config.ts`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, or `pkg/core/**`.
2. **Oracle Static Token Lock (`scripts/goal-expressive-directions-oracle.sh:683`):**
   - `web/src/editor/adapters/timbrePanelView.ts` MUST directly contain the literal tokens `"timbre-part-chip"`, `"timbre-group-all"`, and `"timbre-mixed-badge"`.
   - `web/e2e/multi-part-timbre-edit.spec.ts` MUST directly contain `"timbre-part-chip"`, `"timbre-group-all"`, `"timbre-preset-select"`, and `"timbre-slider-brightness"`.
3. **Focus-Stable In-Place DOM Caching (`AC-5`, `AC-7`):**
   - `TimbrePanelViewModel.partOptionsSignature()` MUST encode `${p.partId}:${p.name}:${p.role}` (including `part.role` so role edits invalidate the cache).
   - `TimbrePanelView` MUST cache chip buttons in `Map<string, HTMLButtonElement>` and rebuild `<option>` and chip nodes **strictly** when `partSig !== this.lastPartSig`. Normal renders mutate `aria-pressed`, `dataset`, `classList`, `.hidden`, `.value`, and `.textContent` in place so `document.activeElement` NEVER detaches on chip clicks, group clicks, or slider drags.
   - The sole remaining active chip MUST NEVER set `disabled = true` (which drops keyboard focus); instead set `data-sole-selected="true"` and let Wave 1 `TimbrePolicy` enforce the last-part guard cleanly.
4. **Role-Aware Section Group Visibility & Proper-Subset Invariant (`AC-5`):**
   - Both `.jiwa-timbre-groups` and `.jiwa-timbre-part-chips` MUST be hidden when `score.parts.length < 2` (solo scores keep only `timbre-part-select`).
   - `[data-testid="timbre-group-all"]` is visible iff `parts.length >= 2`, with `aria-pressed="true"` iff `targetPartIds` matches all parts.
   - `[data-testid="timbre-group-upper"]` and `[data-testid="timbre-group-lower"]` are visible **strictly** when `TimbreMultiPartPolicy.hasDistinctGroup(score, group)` is `true` (`0 < groupIds.length < parts.length`), hiding automatically on String Quartets (empty choral groups) and SA-only choirs (`upper === all`).
5. **Mixed-State Clarity Without Breaking `Built-In` Option Count (`AC-6`):**
   - `[data-testid="timbre-mixed-badge"]` (`<p role="status" aria-live="polite">`) is visible iff `vm.hasMixedValues` is `true` and updates `.textContent` only on value change to avoid noisy screen-reader re-announcements.
   - `timbre-preset-select` creates one persistent `<option value="" disabled hidden>Mixed presets…</option>` directly under `<select>` **before** `optgroup[label="Built-In"]`, keeping `optgroup[label="Built-In"] option` count strictly equal to `14` (`timbre.test.ts:606`). When `vm.presetMixed` is `true`, unhide the option, set `presetSelect.value = ""` and `dataset.mixed = "true"` (so picking **any** preset, including the primary part's own preset, fires `change`), and disable `timbre-delete-custom-btn`.
   - For every slider in `SLIDER_SPECS`, when `vm.isFieldMixed(spec.field)` is `true`, set `<output>` text to `"Mixed"` (`dataset.mixed = "true"`) and `input.setAttribute("aria-valuetext", "Mixed")` while keeping `<input type="range">` interactive at the primary part's numeric value (`vm.plan[spec.field]`).
6. **Backward-Compatible Payload Contract (`AC-8`):**
   - In `TimbrePanelView`, track `activePartIds: readonly string[]` (`activePartId = activePartIds[0] ?? null`). For `SetPartTimbrePreset`, `UpdatePartTimbreShape`, and `ResetPartTimbre`, include `partId: activePartIds[0]` iff `activePartIds.length === 1` and **omit `partId`** when `activePartIds.length > 1` so `TimbrePolicy` targets `snap.timbreTargetPartIds`. Keep `partId: this.activePartId` on `SaveCustomTimbre` and `{ type: "SelectTimbrePart", partId }` on `timbre-part-select`.
   - In `ArrangeRightInspectorViewModel.buildSoundTabAction()`, omit `partId` (`{ type: "ToggleTimbrePanel", open: true }`) iff `TimbreMultiPartPolicy.resolveSelectionPartIds(snap.score, snap.selection).length >= 2`; otherwise keep `{ type: "ToggleTimbrePanel", open: true, ...(this.activePartId ? { partId: this.activePartId } : {}) }` so `arrangeErgonomicsViews.test.ts:390` stays green.
7. **Read-Only `#s=` Rehearsal Link Lock & Live Playback Hot-Swap (`AC-8`):**
   - When `vm.readOnly` (`snap.rehearsal.readOnlyHashLock`) is `true`, chips, group buttons, `timbre-part-select`, and mixed-state readouts MUST stay enabled (`disabled = false`) for safe inspection while `timbre-preset-select`, all 6 sliders, `timbre-reset-btn`, `timbre-save-custom-name`, `timbre-save-custom-btn`, and `timbre-delete-custom-btn` remain disabled.
   - Multi-part timbre edits during playback MUST NOT stop playback or trigger score re-engraving (live hot-swap via `DispatchTimbreCommand`).
8. **Zero-HTML-Injection XSS Invariant (`AC-7`):**
   - `timbrePanelViewModel.ts`, `timbrePanelView.ts`, and `arrangeRightInspectorView.ts` MUST contain zero occurrences of `innerHTML`, `outerHTML`, or `insertAdjacentHTML`. All part names, preset names, and mixed badges render strictly through `.textContent` and attributes.
9. **Zero Entry-Bundle Growth, Responsive Fit & Craft File Ceilings (`AC-11`, `AC-12`):**
   - `timbrePanelViewModel.ts` is imported exclusively by lazy `timbrePanelView.ts` (never by `editorShell.ts` or `main.ts`), keeping `index-*.js` growth at `+0 B` (`<= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks) with zero `vite.config.ts` edits.
   - Every new/modified TypeScript file in Wave 2 stays `<= 500` LOC (`timbrePanelViewModel.ts <= 160` LOC, `timbrePanelView.ts <= 495` LOC, `arrangeRightInspectorView.ts <= 210` LOC).
   - Responsive flex-wrap layout guarantees `document.documentElement.scrollWidth <= window.innerWidth + 1` on desktop (`1440x900`, docked `276px` right inspector) and mobile (`390x844`, Rehearse floating drawer).

---

## 2. Essential Complexity (Pure Domain Core)

All presentation projection, role-group matching, active-group derivation, mixed-state query predicates, and `Selection2D` multi-part tab dispatch logic live in **pure, zero-DOM Value Object classes** with rich domain methods (zero anemic `0`-method structs, zero DOM globals):

| Pure Unit | Module | Pattern | Behavioral Responsibility |
| :--- | :--- | :--- | :--- |
| **`TimbrePanelViewModel`** | `web/src/editor/adapters/timbrePanelViewModel.ts` *(re-exported by `timbrePanelView.ts`)* | Immutable Value Object | Pure projection from `EditorSnapshot` owning `targetPartIds`, `summary: MultiPartTimbreSummary`, `canShowGroups`, `hasUpperGroup`, `hasLowerGroup`, `activeGroup`, `canMutate`, `canDeleteCustom`, `isPartTargeted()`, `isSoleSelected()`, `isFieldMixed()`, `mixedBadgeText()`, `partOptionsSignature()`, `presetOptionsSignature()`, and `formatVowelMorph()` |
| **`ArrangeRightInspectorViewModel`** *(extended)* | `web/src/editor/adapters/arrangeRightInspectorView.ts` | Immutable Value Object | Pure projection adding `hasMultiPartSelection` via `TimbreMultiPartPolicy.resolveSelectionPartIds()` and branching `buildSoundTabAction()` cleanly between multi-part `Selection2D` handoff and single-part `activePartId` |

### 2.1 Pure `TimbrePanelViewModel` Specification (`timbrePanelViewModel.ts`)

```ts
export class TimbrePanelViewModel {
  public readonly visible: boolean;
  public readonly parts: readonly PartDTO[];
  public readonly targetPartIds: readonly string[];
  public readonly activePartId: string | null;
  public readonly summary: MultiPartTimbreSummary;
  public readonly plan: PartTimbrePlan | null;
  public readonly customPresets: readonly CustomTimbrePreset[];
  public readonly readOnly: boolean;
  public readonly isCustomSelected: boolean;
  public readonly canShowGroups: boolean;
  public readonly hasUpperGroup: boolean;
  public readonly hasLowerGroup: boolean;
  public readonly activeGroup: TimbreSectionGroup | null;

  public get canMutate(): boolean { return this.plan !== null && !this.readOnly; }
  public get canDeleteCustom(): boolean { return !this.summary.presetMixed && this.isCustomSelected && !this.readOnly; }
  public get hasMixedValues(): boolean { return this.summary.hasMixedValues; }
  public get presetMixed(): boolean { return this.summary.presetMixed; }

  public isPartTargeted(partId: string): boolean { return this.targetPartIds.includes(partId); }
  public isSoleSelected(partId: string): boolean { return this.targetPartIds.length === 1 && this.targetPartIds[0] === partId; }
  public isFieldMixed(field: TimbreShapeKey): boolean { return this.summary.mixedFields.has(field); }

  public mixedBadgeText(): string {
    if (!this.summary.hasMixedValues) return "";
    return `Mixed values across ${this.targetPartIds.length} parts — editing unifies all selected.`;
  }

  public partOptionsSignature(): string {
    return this.parts.map((p) => `${p.partId}:${p.name}:${p.role}`).join("|");
  }

  public presetOptionsSignature(): string {
    return this.customPresets.map((p) => `${p.id}:${p.name}`).join("|");
  }
}
```

- **Pure `fromSnapshot(snap)` projection algorithm:**
  1. When `snap.score === null`, return an empty frozen `TimbrePanelViewModel` (`targetPartIds: []`, `activePartId: null`, empty `MultiPartTimbreSummary` with `presetMixed: false`, `mixedFields: new Set()`, `hasMixedValues: false`, `canShowGroups: false`, `hasUpperGroup: false`, `hasLowerGroup: false`, `activeGroup: null`).
  2. When `snap.score !== null`:
     - `targetPartIds = TimbreMultiPartPolicy.resolveTargetPartIds(score, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor)`
     - `activePartId = targetPartIds[0] ?? null`
     - `customPresets = TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], snap.storedCustomTimbres)`
     - `plan = TimbrePolicy.resolvePartTimbrePlan(score, activePartId, snap.storedCustomTimbres) ?? null`
     - `summary = TimbreMultiPartPolicy.summarizeMultiPartTimbre(score, targetPartIds, customPresets)`
     - `canShowGroups = score.parts.length >= 2`
     - `hasUpperGroup = TimbreMultiPartPolicy.hasDistinctGroup(score, "upper")`
     - `hasLowerGroup = TimbreMultiPartPolicy.hasDistinctGroup(score, "lower")`
     - `activeGroup = resolveActiveGroup(score, targetPartIds, canShowGroups, hasUpperGroup, hasLowerGroup)` comparing score-ordered `targetPartIds` for exact equality against `"all"`, `"upper"` (when `hasUpperGroup`), and `"lower"` (when `hasLowerGroup`), returning `null` on custom chip subsets.

### 2.2 Pure `ArrangeRightInspectorViewModel` Extension (`arrangeRightInspectorView.ts`)

- Compute `this.hasMultiPartSelection = snap.score ? TimbreMultiPartPolicy.resolveSelectionPartIds(snap.score, snap.selection).length >= 2 : false`.
- Update `buildSoundTabAction()`:
  ```ts
  public buildSoundTabAction(): EditorAction {
    if (this.hasMultiPartSelection) {
      return { type: "ToggleTimbrePanel", open: true };
    }
    return {
      type: "ToggleTimbrePanel",
      open: true,
      ...(this.activePartId ? { partId: this.activePartId } : {}),
    };
  }
  ```

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Adapter Module Map & File-Size Budgets (`coding-ontology/v1`)

| File | Action | Target LOC | Responsibility & Architectural Role |
| :--- | :---: | :---: | :--- |
| `web/src/editor/adapters/timbrePanelViewModel.ts` | Create | `~145` (`<= 160`) | Pure zero-DOM `TimbrePanelViewModel` Value Object projecting `EditorSnapshot` into multi-part targets, section group flags, `activeGroup`, mixed-state predicates, and cache signatures |
| `web/src/editor/adapters/timbrePanelView.ts` | Modify | `~475` (`<= 495`) | Modeless Playback Timbre drawer re-exporting `TimbrePanelViewModel`; adds cached `[data-testid="timbre-part-chip"]`, `timbre-group-all`/`upper`/`lower`, `timbre-mixed-badge`, `"Mixed presets…"` option, `"Mixed"` slider outputs, and backward-compatible single/multi-part dispatch |
| `web/src/editor/adapters/arrangeRightInspectorView.ts` | Modify | `~195` (`<= 210`) | Imports `TimbreMultiPartPolicy` to omit `partId` in `buildSoundTabAction()` iff `Selection2D` spans `>= 2` parts |
| `web/src/styles/editor.css` | Modify | *(+~70 LOC CSS)* | Flex-wrap chip/group controls, pressed states, high-contrast amber `.jiwa-timbre-mixed-badge`, `[data-mixed="true"]` output/select styling, and mobile/docked `min-width: 0` fit |
| `web/src/editor/timbre.test.ts` | Modify *(adapter section only)* | *(+~180 LOC)* | Adapter unit tests for `AC-5`, `AC-6`, `AC-7`, `AC-8` (solo/SATB/SA-only/String Quartet visibility, sole-chip focus guard, mixed badge/select/sliders, focus stability across re-renders, role-change cache invalidation, XSS safety, single vs. multi-part dispatch, `#s=` lock, live hot-swap) |
| `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` | Modify | *(+~35 LOC)* | Unit tests asserting `inspector-tab-sound` omits `partId` when `Selection2D` spans `>= 2` parts while preserving `{ type: "ToggleTimbrePanel", open: true, partId: "p_s" }` for single-part / null selection |
| `web/e2e/multi-part-timbre-edit.spec.ts` | Create | `~210` | Offline Chromium Playwright E2E spec certifying `AC-9`, `AC-10`, `AC-11`, and Goal Oracle Check 11 on the real Ode to Joy SATB demo |

### 3.2 Concrete Adapter Wiring Details

#### A. `TimbrePanelView` (`timbrePanelView.ts`)
- **Re-export compatibility:** `export { TimbrePanelViewModel } from "./timbrePanelViewModel";` keeps `import { TimbrePanelView, TimbrePanelViewModel } from "./adapters/timbrePanelView"` 100% intact.
- **Target controls block (inside `"Target Parts"` / `"Part"` section, right above `partSelect`):**
  - `this.groupsRow`: `<div class="jiwa-timbre-groups" role="group" aria-label="Part section shortcuts">` containing:
    - `this.groupAllBtn` (`data-testid="timbre-group-all"`, text `"All"`, click -> `{ type: "SelectTimbreGroup", group: "all" }`)
    - `this.groupUpperBtn` (`data-testid="timbre-group-upper"`, text `"Upper"`, click -> `{ type: "SelectTimbreGroup", group: "upper" }`)
    - `this.groupLowerBtn` (`data-testid="timbre-group-lower"`, text `"Lower"`, click -> `{ type: "SelectTimbreGroup", group: "lower" }`)
  - `this.chipsRow`: `<div class="jiwa-timbre-part-chips" role="group" aria-label="Target parts">` populated from `this.chipButtons: Map<string, HTMLButtonElement>`.
  - `this.partSelect`: preserved intact with `data-testid="timbre-part-select"` dispatching `{ type: "SelectTimbrePart", partId: this.partSelect.value }`.
- **Mixed-state badge (`this.mixedBadge`):**
  - `<p class="jiwa-timbre-mixed-badge" data-testid="timbre-mixed-badge" role="status" aria-live="polite" hidden></p>` placed directly between the target section and the Preset field.
- **Mixed preset option (`this.mixedPresetOption`):**
  - Created once in constructor: `option.value = ""`, `option.disabled = true`, `option.hidden = true`, `option.textContent = "Mixed presets…"`.
  - In `rebuildPresetOptions(customPresets)`: call `this.presetSelect.replaceChildren(this.mixedPresetOption, builtinGroup)` (plus `customGroup` when `customPresets.length > 0`). Because `mixedPresetOption` sits outside `optgroup[label="Built-In"]`, `presetSelect.querySelectorAll('optgroup[label="Built-In"] option').length` remains strictly `14`.
- **Cached in-place `rebuildPartControls(parts)`:**
  - Invoked strictly when `partSig !== this.lastPartSig`.
  - Rebuilds `this.partSelect` `<option>` elements and `this.chipsRow` `<button type="button" class="jiwa-btn jiwa-timbre-chip" data-testid="timbre-part-chip" data-part-id="..." data-role="..." aria-pressed="false">` elements (setting `.textContent = part.name`, zero HTML injection), storing each button in `this.chipButtons.set(part.partId, chip)`.
- **In-place `render(snap)` sync:**
  - Tracks `this.activePartIds = vm.targetPartIds` and `this.activePartId = vm.activePartId`.
  - Updates `groupsRow`/`chipsRow` visibility, `groupAllBtn`/`groupUpperBtn`/`groupLowerBtn` visibility + `aria-pressed` + `.is-active`, each cached chip's `aria-pressed` + `.is-active` + `dataset.soleSelected` (never disabling chips), `mixedBadge` visibility + guarded `.textContent`, `mixedPresetOption.hidden` + `presetSelect.value` / `dataset.mixed`, `deleteCustomBtn.disabled = !vm.canDeleteCustom`, and each slider's `input.value`, `output.textContent` (`"Mixed"` vs `spec.format(val)`), `output.dataset.mixed`, and `input` `aria-valuetext`.
- **Single-part vs. multi-part dispatch helper:**
  - `private singleTargetScope(): { readonly partId?: string } { return this.activePartIds.length === 1 ? { partId: this.activePartIds[0] } : {}; }`
  - Used by `presetSelect` (`SetPartTimbrePreset`), `sliders` (`UpdatePartTimbreShape`), and `resetBtn` (`ResetPartTimbre`). `handleSaveCustom()` continues to pass `partId: this.activePartId`.
  - Note on `emitShape` in slider listener: clears `delete output.dataset.mixed` and `input.removeAttribute("aria-valuetext")` immediately as the user drags a previously mixed slider so feedback feels instant before `render(snap)` reconciles.

#### B. Responsive CSS (`web/src/styles/editor.css`)
- Place directly alongside existing `.jiwa-timbre-*` rules (around line 1740):
  - `.jiwa-timbre-target-stack { display: flex; flex-direction: column; gap: 6px; min-width: 0; }`
  - `.jiwa-timbre-groups, .jiwa-timbre-part-chips { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }`
  - `.jiwa-timbre-group-btn, .jiwa-timbre-chip { flex: 0 1 auto; max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 3px 8px; font-size: var(--text-xs); line-height: 1.3; border-radius: var(--radius-pill); }`
  - `.jiwa-timbre-group-btn[aria-pressed="true"], .jiwa-timbre-chip[aria-pressed="true"] { background: var(--accent-primary); border-color: var(--accent-primary); color: var(--bg-canvas); font-weight: 600; }`
  - `.jiwa-timbre-chip[data-sole-selected="true"] { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35); }`
  - `.jiwa-timbre-mixed-badge { margin: var(--space-0); padding: 6px var(--space-2); border-radius: var(--radius-md); border: 1px solid var(--lint-amber); background: var(--lint-amber-bg); color: var(--text-primary); font-size: var(--text-xs); font-weight: 600; line-height: 1.35; }`
  - `.jiwa-timbre-output[data-mixed="true"] { color: var(--lint-amber); font-weight: 600; }`
  - `.jiwa-timbre-select[data-mixed="true"] { border-color: var(--lint-amber); }`
  - Ensure `.jiwa-timbre-panel` and `.jiwa-timbre-panel--docked` maintain `min-width: 0; box-sizing: border-box;` so docked (`276px`), floating (`300px`), and mobile (`390x844`) viewports never overflow horizontally.

#### C. Offline Playwright E2E Suite (`web/e2e/multi-part-timbre-edit.spec.ts`)
- Reuses `attachOfflineGuard` and `exportJiwaJsonText` from `./helpers/offlineHarness` plus an HTTP `>= 400` response tracker (`expect(httpErrors).toEqual([])`).
- Uses `const MOD_KEY = process.platform === "darwin" ? "Meta" : "Control";`.
- Boots `/?audio=synth` at `1440x900`, clicks `[data-testid="hero-open-score-btn"]`, asserts `.jiwa-page svg g.note` count `>= 60`, clicks `[data-testid="inspector-tab-sound"]`, waits for `[data-testid="timbre-panel"]` visible.
- Executes the full `AC-9`, `AC-10`, and `AC-11` sequence:
  1. Verifies 4 SATB chips (`p_17`, `p_97`, `p_175`, `p_253`) and visible `timbre-group-all`/`upper`/`lower`.
  2. Verifies last-part guard on sole active `p_17` chip (`aria-pressed="true"`, `data-sole-selected="true"`, enabled).
  3. Verifies `timbre-group-all`, `timbre-group-upper`, `timbre-group-lower`, and direct `timbre-part-chip` toggling leaving only Tenor (`p_175`) + Bass (`p_253`) pressed.
  4. Selects `"choir-ooh"` in `timbre-preset-select`, sets `timbre-slider-brightness` to `"80"`, and sets `timbre-slider-warmth` to `"45"` (via `input` + `change` events matching real user drag). Exports `.jiwa.json` and verifies `p_175` and `p_253` both equal `{ presetId: "choir-ooh", shape: { brightnessPct: 80, warmthPct: 45 } }` while `p_17` and `p_97` have `timbre === undefined`.
  5. Clicks `timbre-group-all` -> asserts `[data-testid="timbre-mixed-badge"]` visible, `timbre-preset-select` has value `""`, and brightness/warmth `<output>` elements read `"Mixed"`; clicks `timbre-group-lower` -> asserts mixed badge hidden and outputs read `"80%"` / `"45%"`.
  6. Presses `${MOD_KEY}+z` once -> asserts warmth reverted on **both** `p_175` and `p_253` (`{ presetId: "choir-ooh", shape: { brightnessPct: 80 } }`, `p_17`/`p_97` still `undefined`); presses `${MOD_KEY}+Shift+z` once -> asserts warmth `45` restored on both; presses `${MOD_KEY}+z` three times -> asserts `p_175` and `p_253` both revert to `timbre === undefined`; presses `${MOD_KEY}+Shift+z` once -> asserts `"choir-ooh"` restored on both.
  7. Verifies desktop (`1440x900`) zero page/panel overflow (`scrollWidth <= innerWidth + 1`), then switches to mobile (`390x844`), switches to Rehearse (`\` or Rehearse button) so the timbre panel floats in `.jiwa-app`, opens/verifies `[data-testid="timbre-panel"]` visible with chips & groups intact, and asserts zero mobile horizontal overflow (`scrollWidth <= innerWidth + 1`), zero `httpErrors`, and `guard.assertZeroErrors()`.

---

## 4. SOLID Interface Contracts & API Schemas

Every interface introduced or consumed in `editor-timbre-ui-and-e2e` strictly obeys **ISP (`<= 4` methods per interface)** and **DIP** (`web/src/editor/domain/ports.ts` remains completely untouched at `15` exported interfaces):

### 4.1 Segregated Consumer-Owned Interfaces & Re-Exports

```ts
// web/src/editor/adapters/timbrePanelView.ts (unchanged public callback & port signatures)
export interface TimbrePanelCallbacks extends Partial<TimbreSoundEngineCallbacks> {
  readonly dispatch: (action: EditorAction) => void;
  readonly getQualityMode?: () => EditorPlaybackQualityMode;
  readonly onSelectQualityMode?: (mode: EditorPlaybackQualityMode) => void;
  readonly preferenceStore?: SoundEnginePreferenceStorePort;
}

// web/src/editor/adapters/arrangeRightInspectorView.ts (existing 2-member port — ISP compliant)
export interface DockableTimbrePanel {
  readonly root: HTMLElement;
  render(snap: EditorSnapshot): void;
}
```

### 4.2 Frozen Wave 1 Contracts Consumed (Read-Only)

| Contract | Source (Wave 1 — Read-Only) | Exact Shape / Guarantee |
| :--- | :--- | :--- |
| **`EditorSnapshot.timbreTargetPartIds`** | `web/src/editor/domain/actions.ts` | `readonly string[]`; synced with `timbreTargetPartId === (timbreTargetPartIds[0] ?? null)` |
| **`ToggleTimbrePart` & `SelectTimbreGroup`** | `web/src/editor/domain/actions.ts` | `{ type: "ToggleTimbrePart"; partId: string }` and `{ type: "SelectTimbreGroup"; group: TimbreSectionGroup }` |
| **`TimbreSectionGroup`** | `web/src/editor/domain/timbreMultiPartPolicy.ts` | `"all" \| "upper" \| "lower"` |
| **`MultiPartTimbreSummary`** | `web/src/editor/domain/timbreMultiPartPolicy.ts` | `{ targetPartIds, primaryPartId, presetMixed, mixedFields: ReadonlySet<TimbreShapeKey>, hasMixedValues }` |
| **`TimbreMultiPartPolicy`** | `web/src/editor/domain/timbreMultiPartPolicy.ts` | `resolveSelectionPartIds`, `resolveTargetPartIds`, `resolveGroupPartIds`, `hasDistinctGroup`, `summarizeMultiPartTimbre` |

### 4.3 Frozen DOM & Test-Hook Contract Table (`AC-5` – `AC-10`)

| Surface | Selector | Accessibility & Behavior Contract |
| :--- | :--- | :--- |
| **Part Chips Group** | `.jiwa-timbre-part-chips[role="group"]` | Hidden when `parts.length < 2`; flex-wrap layout |
| **Part Chip** | `[data-testid="timbre-part-chip"]` | `<button type="button">`, `data-part-id`, `data-role`, `aria-pressed="true\|false"`, `data-sole-selected="true"` when sole active, never `disabled`, cached in place |
| **Section Shortcuts** | `[data-testid="timbre-group-all"]`, `timbre-group-upper`, `timbre-group-lower` | `all` visible iff `parts.length >= 2`; `upper`/`lower` visible iff `hasDistinctGroup`; `aria-pressed` reflects exact match; enabled on `#s=` |
| **Mixed-State Badge** | `[data-testid="timbre-mixed-badge"]` | `<p role="status" aria-live="polite">`; hidden unless `summary.hasMixedValues` |
| **Mixed Preset Select** | `[data-testid="timbre-preset-select"]` | Persistent `<option value="" disabled hidden>Mixed presets…</option>` before `Built-In` `<optgroup>` (`14` options); `value === ""` & `data-mixed="true"` when `presetMixed`; disables `timbre-delete-custom-btn` |
| **Mixed Slider Readout** | `[data-testid="timbre-slider-*"]` + `<output>` | When `mixedFields.has(field)`: `<output>` shows `"Mixed"` (`data-mixed="true"`), `<input>` sets `aria-valuetext="Mixed"` while staying interactive at primary part value |
| **Single-Part Select** | `[data-testid="timbre-part-select"]` | Always synced to `activePartId`; dispatches `SelectTimbrePart` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Compliance in `editor-timbre-ui-and-e2e` |
| :--- | :--- |
| **II. Explicit Dependencies** | Zero new npm or Go dependencies; pure native DOM `<button>`, `<select>`, `<option>`, `<output>`, and ARIA semantics |
| **III. Config & Zero Build Coupling** | Zero edits to `web/vite.config.ts` or runtime flags; lazy chunk isolation holds automatically via dynamic import graph |
| **VI. Stateless Processes** | `TimbrePanelViewModel` and `ArrangeRightInspectorViewModel` are stateless pure projections; DOM caches hold only ephemeral element references |
| **IX. Disposability & Focus Hygiene** | In-place DOM patching prevents element churn, focus drops, and listener leaks across renders and posture transitions |
| **XII. Explicit Wave Contracts & Oracles** | Consumes frozen Wave 1 exports strictly by type; verifies every requirement through deterministic Vitest, Vite budget, Playwright E2E, ontology, and frozen `11/11` goal oracle |

---

## 6. Domain Design Patterns & Behavioral Richness

No anemic `0`-method data structs are permitted in Wave 2. Three concrete patterns carry the essential presentation behavior:

- **Immutable Value Object (`TimbrePanelViewModel`):** Encapsulates snapshot-to-view projection (`fromSnapshot`), mutation/deletion gating (`canMutate`, `canDeleteCustom`), mixed-state predicates (`hasMixedValues`, `presetMixed`, `isFieldMixed`, `mixedBadgeText`), targeting predicates (`isPartTargeted`, `isSoleSelected`), and deterministic DOM cache invalidation signatures (`partOptionsSignature`, `presetOptionsSignature`).
- **Immutable Value Object (`ArrangeRightInspectorViewModel`):** Encapsulates Arrange-posture inspector tab state (`shouldDockTimbre`, `rulesTabLabel`) and command-action synthesis (`buildSoundTabAction`, `buildRulesTabAction`), delegating multi-staff `Selection2D` detection to `TimbreMultiPartPolicy.resolveSelectionPartIds` so `ArrangeRightInspectorView` remains a thin DOM shell.
- **Adapter with In-Place Flyweight DOM Cache (`TimbrePanelView`):** Maintains a `Map<string, HTMLButtonElement>` keyed by `partId` and a persistent `mixedPresetOption` element rebuilt solely on signature change (`partOptionsSignature` / `presetOptionsSignature`), guaranteeing focus stability across chip toggles, section clicks, and slider drags while isolating all mutations behind typed `EditorAction` dispatch callbacks.
