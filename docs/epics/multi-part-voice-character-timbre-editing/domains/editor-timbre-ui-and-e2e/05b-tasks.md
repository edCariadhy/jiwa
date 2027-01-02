# 05b. Implementation Task DAG — `editor-timbre-ui-and-e2e`

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Bounded Domain:** `editor-timbre-ui-and-e2e` *(Wave 2 of 2 — requires Wave 1 `editor-timbre-domain` merged on `main`)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/editor/adapters/timbrePanelViewModel.ts`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/styles/editor.css`, `web/src/editor/timbre.test.ts` *(adapter test blocks only)*, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`, `web/e2e/multi-part-timbre-edit.spec.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`

---

## 1. Execution Order & Dependency DAG Summary

| Task | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`ETUI-01`** | Pure Zero-DOM `TimbrePanelViewModel` Extraction & Multi-Part Projection | `[]` | Create `web/src/editor/adapters/timbrePanelViewModel.ts` (`<= 160` LOC) projecting `targetPartIds`, `summary`, `canShowGroups`, `hasUpperGroup`, `hasLowerGroup`, `activeGroup`, mixed predicates, `partOptionsSignature` (`partId:name:role`), and `canDeleteCustom` |
| **`ETUI-02`** | `TimbrePanelView` Cached Part Chips, Section Shortcuts, Mixed-State UI & Backward-Compatible Dispatch | `["ETUI-01"]` | Update `web/src/editor/adapters/timbrePanelView.ts` (`<= 495` LOC) re-exporting `TimbrePanelViewModel`, rendering cached `timbre-part-chip` buttons, `timbre-group-all`/`upper`/`lower`, `timbre-mixed-badge`, `"Mixed presets…"` option (outside `Built-In` `<optgroup>`), `"Mixed"` slider outputs, and single/multi-part dispatch |
| **`ETUI-03`** | `ArrangeRightInspectorView` Multi-Part `Selection2D` Handoff & Responsive Timbre CSS | `["ETUI-02"]` | Update `web/src/editor/adapters/arrangeRightInspectorView.ts` (`<= 210` LOC) to omit `partId` iff `Selection2D` spans `>= 2` parts; style flex-wrap chips, section shortcuts, and amber mixed indicators in `web/src/styles/editor.css` |
| **`ETUI-04`** | Comprehensive Vitest Adapter Suites (`AC-5`, `AC-6`, `AC-7`, `AC-8`) | `["ETUI-03"]` | Extend adapter test blocks in `web/src/editor/timbre.test.ts` and `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` covering solo/SATB/SA-only/String Quartet chips & groups, sole-chip focus guard, mixed badge/select/sliders, DOM focus stability, role cache invalidation, XSS safety, dispatch payloads, `#s=` lock, and live hot-swap |
| **`ETUI-05`** | Offline Chromium Playwright E2E Suite (`multi-part-timbre-edit.spec.ts`) | `["ETUI-04"]` | Create `web/e2e/multi-part-timbre-edit.spec.ts` certifying `AC-9`, `AC-10`, `AC-11`, and Goal Oracle Check 11 on the real Ode to Joy SATB demo |
| **`ETUI-06`** | Full Deterministic Verification, Regression Suite, Bundle/Ontology Audit & `11/11` Oracle Gate | `["ETUI-05"]` | Run Go core, TS typecheck, full Vitest, Vite build + bundle/chunk budget check, Playwright new + regression specs, `bizwf ontology check`, Charter diff audit, and `./scripts/goal-expressive-directions-oracle.sh` (`11/11`, `100.0%`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Wave 1 Merge Prerequisite:** Before editing, confirm Wave 1 (`editor-timbre-domain`) symbols (`web/src/editor/domain/timbreMultiPartPolicy.ts`, `EditorSnapshot.timbreTargetPartIds`, `ToggleTimbrePart`, `SelectTimbreGroup`, and flat `BatchCommand` synthesis in `timbrePolicy.ts`) exist on `main`. If Wave 1 has not yet merged to `main`, stop and run `bizwf block --epic multi-part-voice-character-timbre-editing --artifact software --domain editor-timbre-ui-and-e2e --reason "Waiting for Wave 1 editor-timbre-domain merge to main"`.
2. **Zero Edits to Frozen / Forbidden Paths:** Never touch `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts` (locked at `15` exported interfaces), `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, or `web/e2e/ac27-customizable-playback-timbre.spec.ts`.
3. **Strict Command-Only Mutation & Ontology Firewall:** Adapters MUST dispatch Wave 1 `EditorAction` values and NEVER mutate `ScoreDTO` directly. Files under `web/src/editor/**` may import only from `web/src/contracts/**` and sibling `web/src/editor/**`.
4. **Oracle Static Token & XSS Hard Law:** `web/src/editor/adapters/timbrePanelView.ts` MUST directly contain `"timbre-part-chip"`, `"timbre-group-all"`, and `"timbre-mixed-badge"`. Zero occurrences of `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in `timbrePanelViewModel.ts`, `timbrePanelView.ts`, or `arrangeRightInspectorView.ts`.
5. **SOLID & File Ceilings (`coding-ontology/v1`):** Keep `timbrePanelViewModel.ts <= 160` LOC, `timbrePanelView.ts <= 495` LOC, `arrangeRightInspectorView.ts <= 210` LOC; functions `<= 50` LOC, nesting `<= 3`, flat guard clauses, zero `any`, and zero anemic `0`-method classes.
6. **No Weakened Oracles:** Never loosen existing assertions in `web/src/editor/timbre.test.ts` (including `TU4-01` `Built-In` count `= 14`, single-part `partId: "p_s"` dispatches, and `NPU-02`), `arrangeErgonomicsViews.test.ts:390`, or `ac27-customizable-playback-timbre.spec.ts`.

---

## 3. Detailed Task Specifications

### `ETUI-01` — Pure Zero-DOM `TimbrePanelViewModel` Extraction & Multi-Part Projection
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/timbrePanelViewModel.ts` *(create — pure zero-DOM Value Object, `<= 160` LOC)*
- **Implementation Requirements:**
  - Create `web/src/editor/adapters/timbrePanelViewModel.ts` with zero DOM globals (`document`, `window`, `HTMLElement`) and zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`.
  - Consume Wave 1 `TimbreMultiPartPolicy`, `MultiPartTimbreSummary`, and `TimbreSectionGroup` from `../domain/timbreMultiPartPolicy` alongside `TimbrePolicy` and `TimbreShapeKey` from `../domain/timbrePolicy`.
  - Expose frozen readonly fields: `visible`, `parts`, `targetPartIds`, `activePartId`, `summary`, `plan`, `customPresets`, `readOnly`, `isCustomSelected`, `canShowGroups` (`parts.length >= 2`), `hasUpperGroup` (`TimbreMultiPartPolicy.hasDistinctGroup(score, "upper")`), `hasLowerGroup` (`TimbreMultiPartPolicy.hasDistinctGroup(score, "lower")`), and `activeGroup: TimbreSectionGroup | null` (exact ordered match against `"all"`, `"upper"` when `hasUpperGroup`, or `"lower"` when `hasLowerGroup`, else `null`).
  - Implement behavioral methods:
    - `canMutate` (`plan !== null && !readOnly`)
    - `canDeleteCustom` (`!summary.presetMixed && isCustomSelected && !readOnly`)
    - `hasMixedValues` (`summary.hasMixedValues`) and `presetMixed` (`summary.presetMixed`)
    - `isPartTargeted(partId)`, `isSoleSelected(partId)`, `isFieldMixed(field)`
    - `mixedBadgeText()` returning `""` when not mixed or `"Mixed values across N parts — editing unifies all selected."` when mixed
    - `partOptionsSignature()` returning `${p.partId}:${p.name}:${p.role}` joined by `"|"`
    - `presetOptionsSignature()` returning `${p.id}:${p.name}` joined by `"|"`
    - `static fromSnapshot(snap)` and `static formatVowelMorph(pct)`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/timbrePanelViewModel.ts)" -le 160 && ! grep -nE "window|document|HTMLElement|innerHTML|outerHTML|insertAdjacentHTML" web/src/editor/adapters/timbrePanelViewModel.ts
  ```
- **`done_when`:** `timbrePanelViewModel.ts` compiles cleanly (`<= 160` LOC) with zero DOM globals or HTML sinks and implements all multi-part targeting, role-group, mixed-state, and cache-signature methods.

---

### `ETUI-02` — `TimbrePanelView` Cached Part Chips, Section Shortcuts, Mixed-State UI & Backward-Compatible Dispatch
- **`deps`:** `["ETUI-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/timbrePanelView.ts` *(modify — keep `<= 495` LOC)*
- **Implementation Requirements:**
  - Import and re-export `TimbrePanelViewModel` from `./timbrePanelViewModel` (`export { TimbrePanelViewModel } from "./timbrePanelViewModel";`) so all existing callers and tests keep importing from `./adapters/timbrePanelView`.
  - Add multi-part targeting controls above `partSelect`:
    - `groupsRow` (`class="jiwa-timbre-groups"`, `role="group"`, `aria-label="Part section shortcuts"`) containing:
      - `[data-testid="timbre-group-all"]` (`"All"`, dispatches `{ type: "SelectTimbreGroup", group: "all" }`)
      - `[data-testid="timbre-group-upper"]` (`"Upper"`, dispatches `{ type: "SelectTimbreGroup", group: "upper" }`)
      - `[data-testid="timbre-group-lower"]` (`"Lower"`, dispatches `{ type: "SelectTimbreGroup", group: "lower" }`)
    - `chipsRow` (`class="jiwa-timbre-part-chips"`, `role="group"`, `aria-label="Target parts"`) backed by `private readonly chipButtons = new Map<string, HTMLButtonElement>()`.
  - Add `[data-testid="timbre-mixed-badge"]` (`<p class="jiwa-timbre-mixed-badge" role="status" aria-live="polite" hidden>`).
  - Add persistent `this.mixedPresetOption` (`<option value="" disabled hidden>Mixed presets…</option>`) placed directly inside `presetSelect` **before** `optgroup[label="Built-In"]` in `rebuildPresetOptions()` so `optgroup[label="Built-In"] option` count remains strictly `14`.
  - In `rebuildPartControls(parts)` (called **only** when `partSig !== this.lastPartSig`): rebuild `<option>` elements on `partSelect` and cached `<button type="button" class="jiwa-btn jiwa-timbre-chip" data-testid="timbre-part-chip" data-part-id="..." data-role="...">` elements (text set strictly via `.textContent`), clicking each dispatches `{ type: "ToggleTimbrePart", partId }`.
  - In `render(snap)`:
    - Store `this.activePartIds = vm.targetPartIds` and `this.activePartId = vm.activePartId`.
    - Hide `groupsRow` and `chipsRow` when `!vm.canShowGroups`; hide `groupUpperBtn` / `groupLowerBtn` unless `vm.hasUpperGroup` / `vm.hasLowerGroup`; sync `aria-pressed` and `.is-active` on group buttons; keep group buttons and chips enabled (`disabled = false`) even on `#s=` read-only links.
    - Update cached chip buttons in place (`aria-pressed`, `.is-active`, `dataset.soleSelected = "true"` iff `vm.isSoleSelected(partId)`, never setting `chip.disabled = true`).
    - Sync `mixedBadge.hidden = !vm.hasMixedValues` and update `.textContent` only when changed.
    - Sync `mixedPresetOption.hidden = !vm.presetMixed`; when `vm.presetMixed` is `true`, set `presetSelect.dataset.mixed = "true"` and `presetSelect.value = ""`; otherwise delete `dataset.mixed` and sync `presetSelect.value = vm.plan.presetId`.
    - Sync `deleteCustomBtn.disabled = !vm.canDeleteCustom`.
    - For each slider in `SLIDER_SPECS`: sync `input.disabled = !vm.canMutate` and `input.value`; when `vm.isFieldMixed(spec.field)` is `true`, set `output.textContent = "Mixed"`, `output.dataset.mixed = "true"`, and `input.setAttribute("aria-valuetext", "Mixed")`; otherwise format numeric value and clear `dataset.mixed` / `aria-valuetext`.
  - Backward-compatible dispatch: include `partId: this.activePartIds[0]` on `SetPartTimbrePreset`, `UpdatePartTimbreShape`, and `ResetPartTimbre` iff `this.activePartIds.length === 1` and omit `partId` when `this.activePartIds.length > 1`. Keep `partId: this.activePartId` on `SaveCustomTimbre` and `{ type: "SelectTimbrePart", partId }` on `timbre-part-select`.
  - Zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML`; ensure `"timbre-part-chip"`, `"timbre-group-all"`, and `"timbre-mixed-badge"` appear directly in `timbrePanelView.ts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/timbrePanelView.ts)" -le 495 && ! grep -nE "innerHTML|outerHTML|insertAdjacentHTML" web/src/editor/adapters/timbrePanelView.ts && grep -q "timbre-part-chip" web/src/editor/adapters/timbrePanelView.ts && grep -q "timbre-group-all" web/src/editor/adapters/timbrePanelView.ts && grep -q "timbre-mixed-badge" web/src/editor/adapters/timbrePanelView.ts && npm --prefix web run test -- timbre.test.ts
  ```
- **`done_when`:** `timbrePanelView.ts` compiles cleanly (`<= 495` LOC), holds all three oracle tokens with zero HTML sinks, passes all existing `timbre.test.ts` assertions without regressions, and updates cached controls in place.

---

### `ETUI-03` — `ArrangeRightInspectorView` Multi-Part `Selection2D` Handoff & Responsive Timbre CSS
- **`deps`:** `["ETUI-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/arrangeRightInspectorView.ts` *(modify — keep `<= 210` LOC)*
  - `web/src/styles/editor.css` *(modify — add multi-part timbre chip/group/mixed CSS)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/arrangeRightInspectorView.ts`:
    - Import `TimbreMultiPartPolicy` from `../domain/timbreMultiPartPolicy`.
    - Compute `public readonly hasMultiPartSelection: boolean` inside `ArrangeRightInspectorViewModel` via `TimbreMultiPartPolicy.resolveSelectionPartIds(snap.score, snap.selection).length >= 2`.
    - Update `buildSoundTabAction()` to return `{ type: "ToggleTimbrePanel", open: true }` when `this.hasMultiPartSelection` is `true`, and `{ type: "ToggleTimbrePanel", open: true, ...(this.activePartId ? { partId: this.activePartId } : {}) }` otherwise.
    - Keep zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML`.
  - In `web/src/styles/editor.css`:
    - Add flex-wrap, `min-width: 0` styles for `.jiwa-timbre-target-stack`, `.jiwa-timbre-groups`, `.jiwa-timbre-part-chips`, `.jiwa-timbre-group-btn`, `.jiwa-timbre-chip` (including `[aria-pressed="true"]` and `[data-sole-selected="true"]`), `.jiwa-timbre-mixed-badge` (amber `--lint-amber` / `--lint-amber-bg`), `.jiwa-timbre-output[data-mixed="true"]`, and `.jiwa-timbre-select[data-mixed="true"]`.
    - Ensure docked (`276px`), floating (`300px`), desktop (`1440x900`), and mobile (`390x844`) layouts render cleanly with zero horizontal overflow.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/arrangeRightInspectorView.ts)" -le 210 && ! grep -nE "innerHTML|outerHTML|insertAdjacentHTML" web/src/editor/adapters/arrangeRightInspectorView.ts && npm --prefix web run test -- arrangeErgonomicsViews.test.ts timbre.test.ts
  ```
- **`done_when`:** `ArrangeRightInspectorView` compiles cleanly (`<= 210` LOC), passes `arrangeErgonomicsViews.test.ts` and `timbre.test.ts`, and `editor.css` styles all new multi-part controls cleanly across desktop and mobile.

---

### `ETUI-04` — Comprehensive Vitest Adapter Suites (`AC-5`, `AC-6`, `AC-7`, `AC-8`)
- **`deps`:** `["ETUI-03"]`
- **`blast_radius`:**
  - `web/src/editor/timbre.test.ts` *(modify — adapter test section only)*
  - `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` *(modify)*
- **Implementation Requirements:**
  - Extend adapter tests in `web/src/editor/timbre.test.ts` covering every `AC-5`–`AC-8` fixture and mutant killer:
    - **`AC-5` (Topologies & Sole-Chip Guard):**
      - Solo 1-part score (`F-1.soloScoreParts`): chips & groups containers hidden; `timbre-part-select` synced.
      - SATB 4-part score (`F-1.satbParts`): 4 `timbre-part-chip` buttons (`data-part-id`, `data-role`, `.textContent === part.name`), `all`/`upper`/`lower` visible with exact `aria-pressed` sync; sole active chip has `data-sole-selected="true"` and `disabled === false`.
      - SA-only choir (`F-1.upperOnlyChoirParts`): `all` visible; `upper` and `lower` hidden.
      - String Quartet (`F-1.stringQuartetParts`): 4 chips + `all` visible; `upper` and `lower` hidden.
    - **`AC-6` (Mixed-State UI):**
      - Non-mixed targets: `timbre-mixed-badge` hidden; preset select shows active preset; sliders show numeric values.
      - `presetMixed: true` + `mixedFields`: `timbre-mixed-badge` visible (`role="status"`, `aria-live="polite"`, `"Mixed values across N parts"`), `timbre-preset-select` has `value === ""`, `dataset.mixed === "true"`, persistent `<option value="" disabled hidden>` outside both `<optgroup>`s (`Built-In` count strictly `14`), `timbre-delete-custom-btn` disabled even when primary part is custom, selecting primary part's own preset fires `change`, differing slider `<output>` displays `"Mixed"` (`dataset.mixed === "true"`, `aria-valuetext="Mixed"`) while `<input type="range">` stays enabled at primary part value.
    - **`AC-7` (Focus Stability, Role Cache Invalidation & XSS Safety):**
      - Focus a `timbre-part-chip`, click it, re-render with updated snapshot -> `document.activeElement` is the **exact same DOM node** (`===`).
      - Focus `timbre-slider-brightness`, emit `input`, re-render -> `document.activeElement` is the **exact same slider node** (`===`).
      - Mutate a part's `role` (keeping `partId` and `name` identical) -> `partOptionsSignature()` changes and chips rebuild with updated `data-role`.
      - XSS test: render part named `<img src=x onerror="window.__xss=1">` -> literal `.textContent`, `window.__xss === undefined`, `0` `<img>` children, plus static source check across `timbrePanelViewModel.ts`, `timbrePanelView.ts`, and `arrangeRightInspectorView.ts` verifying zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`.
    - **`AC-8` (Backward-Compatible Payloads, `#s=` Lock & Live Hot-Swap):**
      - `activePartIds.length === 1`: preset, slider, and reset dispatch **include** `partId`.
      - `activePartIds.length === 2`: preset, slider, and reset dispatch **omit** `partId`; `SaveCustomTimbre` passes primary `partId`.
      - Read-only `#s=` lock: chips, group buttons, `timbre-part-select`, and mixed-state badge stay enabled while preset select, all 6 sliders, reset, save/delete custom are disabled.
      - Active playback (`playing: true`): multi-part timbre edit produces zero `StopPlayback` and zero `CoalescedRenderScore` effects.
  - Extend `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` (`AC-8`):
    - Assert clicking `inspector-tab-sound` when `Selection2D` spans `>= 2` parts (e.g., Tenor + Bass staves) dispatches `{ type: "ToggleTimbrePanel", open: true }` (omitting `partId`), while existing null / 1-part selection keeps `{ type: "ToggleTimbrePanel", open: true, partId: "p_s" }`.
- **`oracle`:**
  ```bash
  npm --prefix web run test -- timbre.test.ts arrangeErgonomicsViews.test.ts domainPurity.test.ts
  ```
- **`done_when`:** All new and existing assertions in `timbre.test.ts`, `arrangeErgonomicsViews.test.ts`, and `domainPurity.test.ts` pass with zero failures.

---

### `ETUI-05` — Offline Chromium Playwright E2E Suite (`multi-part-timbre-edit.spec.ts`)
- **`deps`:** `["ETUI-04"]`
- **`blast_radius`:**
  - `web/e2e/multi-part-timbre-edit.spec.ts` *(create — offline Chromium Playwright E2E suite)*
- **Implementation Requirements:**
  - Attach `attachOfflineGuard(page)` plus an HTTP `>= 400` response tracker (`expect(httpErrors).toEqual([])`).
  - Include all four static hooks required by `scripts/goal-expressive-directions-oracle.sh:698`: `"timbre-part-chip"`, `"timbre-group-all"`, `"timbre-preset-select"`, `"timbre-slider-brightness"`.
  - Implement deterministic SATB E2E verification (`1440x900`, `/?audio=synth` -> click `[data-testid="hero-open-score-btn"]`):
    1. Assert `.jiwa-page svg g.note` count `>= 60` on Ode to Joy; click `[data-testid="inspector-tab-sound"]` and wait for `[data-testid="timbre-panel"]` visible.
    2. Assert 4 `[data-testid="timbre-part-chip"]` controls (`p_17`, `p_97`, `p_175`, `p_253`) and visible `[data-testid="timbre-group-all"]`, `[data-testid="timbre-group-upper"]`, `[data-testid="timbre-group-lower"]`.
    3. Verify last-part guard: click sole active chip `p_17` -> stays `aria-pressed="true"`, `data-sole-selected="true"`, and enabled.
    4. Exercise `timbre-group-all` (all 4 pressed), `timbre-group-upper` (`p_17` + `p_97` pressed), `timbre-group-lower` (`p_175` + `p_253` pressed), and direct chip toggling leaving only Tenor (`p_175`) + Bass (`p_253`) pressed.
    5. Select `"choir-ooh"` on `[data-testid="timbre-preset-select"]`, set `[data-testid="timbre-slider-brightness"]` to `"80"`, and set `[data-testid="timbre-slider-warmth"]` to `"45"` (dispatching `input` and `change`). Export `.jiwa.json` via `exportJiwaJsonText(page)` and assert `p_175` and `p_253` both equal `{ presetId: "choir-ooh", shape: { brightnessPct: 80, warmthPct: 45 } }` while `p_17` and `p_97` have `timbre === undefined`.
    6. Click `[data-testid="timbre-group-all"]` -> assert `[data-testid="timbre-mixed-badge"]` is visible, `timbre-preset-select` has value `""`, and brightness/warmth `<output>` elements read `"Mixed"`. Click `[data-testid="timbre-group-lower"]` -> assert `[data-testid="timbre-mixed-badge"]` is hidden and outputs read `"80%"` / `"45%"`.
    7. Press `${MOD_KEY}+z` once -> export `.jiwa.json` and assert warmth reverted on **both** `p_175` and `p_253` (`{ presetId: "choir-ooh", shape: { brightnessPct: 80 } }`, `p_17` & `p_97` still `undefined`). Press `${MOD_KEY}+Shift+z` once -> assert warmth `45` restored on both. Press `${MOD_KEY}+z` three times -> assert `p_175` and `p_253` both revert cleanly to `timbre === undefined`. Press `${MOD_KEY}+Shift+z` once -> assert `"choir-ooh"` restored on both.
    8. Assert desktop (`1440x900`) zero page/panel horizontal overflow (`scrollWidth <= innerWidth + 1`). Resize to mobile (`390x844`), switch to Rehearse (`\` or Rehearse button), open/verify floating `[data-testid="timbre-panel"]` visible with chips & groups intact, and assert mobile zero horizontal overflow (`scrollWidth <= innerWidth + 1`), zero `httpErrors`, and `guard.assertZeroErrors()`.
- **`oracle`:**
  ```bash
  (cd web && npx playwright test e2e/multi-part-timbre-edit.spec.ts --reporter=list)
  ```
- **`done_when`:** `web/e2e/multi-part-timbre-edit.spec.ts` passes offline in headless Chromium verifying multi-part SATB edits, untouched non-targeted parts, mixed-state detection, single-step atomic Undo/Redo, responsive fit, and zero runtime/network errors.

---

### `ETUI-06` — Full Deterministic Verification, Regression Suite, Bundle/Ontology Audit & `11/11` Oracle Gate
- **`deps`:** `["ETUI-05"]`
- **`blast_radius`:**
  - Verification-only gate (`0` product code changes unless fixing a failing check within allowed paths).
- **Implementation Requirements:**
  - Run Go core tests (`go test -race -count=1 ./pkg/core/...`), TS typecheck, full Vitest suite (including `domainPurity.test.ts`), production Vite build + bundle/chunk budget audit (`web/dist/assets/index-*.js <= 163,840 B` raw and `<= 61,440 B` gz, `>= 4` JS chunks), Playwright new spec + regressions (`ac27-customizable-playback-timbre.spec.ts`, `expressive-directions-and-director-notes.spec.ts`, `fast-boot-and-secular-demo.spec.ts`), `bizwf ontology check`, Charter Allowed/Forbidden path diff verification (`git diff --name-only`), and `./scripts/goal-expressive-directions-oracle.sh`.
  - Confirm `./scripts/goal-expressive-directions-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` and `EXPRESSIVE_DIRECTIONS_SUMMARY: checks=11/11 threshold_ok=True`.
  - Record exact command outputs, bundle byte measurements, test counts, and oracle summary in `domains/editor-timbre-ui-and-e2e/06-software.md`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  git diff --exit-code web/src/editor/domain/ports.ts web/vite.config.ts docs/ontology.cue web/e2e/ac27-customizable-playback-timbre.spec.ts && \
  (cd web && npx playwright test e2e/multi-part-timbre-edit.spec.ts e2e/ac27-customizable-playback-timbre.spec.ts e2e/expressive-directions-and-director-notes.spec.ts --reporter=list) && \
  bizwf ontology check --repo . && \
  ./scripts/goal-expressive-directions-oracle.sh
  ```
- **`done_when`:** All unit, typecheck, build, bundle, ontology, Playwright regression, and `11/11` (`100.0%`) goal oracle gates pass with every changed file strictly inside Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`).
