# 05b. Implementation Task DAG — `web-arrange-dock-inspector-chrome` (`spacing-tokens-and-arrange-dock-inspector`)

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 2 of 4)  
> **Domain:** `web-arrange-dock-inspector-chrome` (Wave 2 — begins after Wave 1 `web-tokens-and-arrange-domain` merges onto `main`)  
> **Exclusive Write Scope:** `web/src/editor/adapters/{arrangeLeftDockView,arrangeNotationPaletteView,arrangeRightInspectorView,chromeHeaderView,commandPaletteView,shortcutModalView,editorShell}.ts`, `web/src/editor/adapters/__tests__/{arrangeErgonomicsViews,chromeViews}.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`  
> **Must Never Touch:** `web/src/editor/domain/**` (`ports.ts`, `editorSession.ts`, `staffArrangePolicy.ts`, `actions.ts`, `rehearsalState.ts`, `rehearsalPolicy.ts`, `timbrePolicy.ts`, etc.), `web/src/styles/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/adapters/onCanvasTokenView.ts`, `web/src/editor/adapters/agentBridgeModalView.ts`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/**`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `[AD1, AD3] -> AD2 -> AD4 -> AD5 -> AD6`.

- `AD1` implements `ArrangeNotationPaletteView` and pure `NotationPaletteViewModel` in `web/src/editor/adapters/arrangeNotationPaletteView.ts` (`4` `<details open>` accordions with `<kbd>` badges matching `keyIntentPolicy.ts`, reactive `aria-pressed`, and focus-safe dispatch preserving `Lyrics`/`Mini-DSL` focus) (`AC-7`, `M-7.1`–`M-7.3`).
- `AD3` implements `ArrangeRightInspectorView` and pure `ArrangeRightInspectorViewModel` in `web/src/editor/adapters/arrangeRightInspectorView.ts` (unified Arrange-only `Rules & Lint` / `Sound & Timbre` tabs synced to `snap.timbrePanelOpen`, in-flow `.jiwa-timbre-panel--docked`, host-change-only reparenting back to `.jiwa-app` in Rehearse/Hero, and standalone compatibility for `ChoralLinterRailView` and `TimbrePanelView`) (`AC-8`, `AC-9`, `M-8.1`–`M-8.3`, `M-9.2`–`M-9.3`).
- `AD2` implements `ArrangeLeftDockView` and pure `ArrangeLeftDockViewModel` in `web/src/editor/adapters/arrangeLeftDockView.ts` (collapsible `arrange-left-dock`, `dock-tab-parts` & `dock-tab-notation`, `structuralSignature` row reconciliation preserving `<select>` focus, vocal-only `part-split-divisi-btn`, sole-part-disabled `part-remove-btn`, 3-group `add-part-picker`, and Rehearse/Hero `0`-node airgap) (`AC-6`, `AC-7`, `AC-9`, `M-6.1`–`M-6.4`, `M-9.1`).
- `AD4` groups `ChromeHeaderView` File Menu (`4` non-`<button>` section labels, exact `6` header groups, `<= 40px`), `CommandPaletteView` (`6` categories via pure `CommandPaletteFilterModel` hiding empty headings), and `ShortcutModalView` (`4` sections preserving all `25` rows verbatim), and mounts `[leftDock.root, workspace, rightInspector.root]` in `EditorShell` with `.jiwa-app` as the Rehearse floating host while leaving `OnCanvasTokenView` untouched (`AC-8`, `AC-9`, `AC-10`, `M-10.1`–`M-10.5`).
- `AD5` authors `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` and expands `chromeViews.test.ts` and `editorShell.test.ts` covering all Wave 2 acceptance criteria and mutant-killing cases (`AC-6`–`AC-11`, `M-6.1`–`M-10.5`).
- `AD6` runs the full Wave 2 certification gate: `go test -race`, `bizwf ontology check --json`, `typecheck`, two consecutive `vitest` runs, `vite build`, `./scripts/goal-arrange-ergonomics-oracle.sh` asserting `4/8` (`50.0%`, Checks 1, 2, 4, 5 green), and zero-diff audit across Wave 1 and protected paths (`AC-11`, `AC-12`, `M-12.1`–`M-12.2`).

---

### `AD1` — `ArrangeNotationPaletteView` & Pure `NotationPaletteViewModel` (`AC-7`, `M-7.1`–`M-7.3`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/arrangeNotationPaletteView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/domain/__tests__/domainPurity.test.ts editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `web/src/editor/adapters/arrangeNotationPaletteView.ts` (`<= 350` LOC) exports `ArrangeNotationPaletteCallbacks` (`2` methods: `dispatch`, `focusCanvas`), pure zero-DOM Value Object `NotationPaletteViewModel` (`fromSnapshot`, `isPressed`, `isDisabled`), declarative `NOTATION_ACCORDION_GROUPS`, and `ArrangeNotationPaletteView`.
  - Renders `4` collapsible `<details class="jiwa-notation-group" open>` accordions: *Notes & Rhythm*, *Voices & Chords*, *Expression & Lyrics*, and *Bars & Repeats*.
  - Every shortcut-bearing tool renders an inline `<kbd>` badge matching `keyIntentPolicy.ts` (`6`..`1`, `7`, `.`, `R`, `Y`, `Shift+Y`, `/`, `P`, `Shift+N`, `V`, `Shift+V`, `Q`, `Shift+3`, `Shift+5`, `Shift+8`, `X`, `I`, `Shift+I`, `[`, `]`, `Shift+P`, `Shift+S`, `U`, `Shift+U`, `Shift+T`, `H`, `Shift+R`, `O`, `Shift+O`, `T`, `S`, `<`, `>`, `L`, `` ` ``, `Cmd+B`, `Cmd+⌫`, `{`, `}`, `;`, `Shift+L`, `'`) (`M-7.2`).
  - Toggleable buttons update `aria-pressed` and `.is-active` reactively in place from `NotationPaletteViewModel.isPressed(id)` without rebuilding DOM nodes (`M-7.3`).
  - Clicking any tool dispatches its exact `EditorAction` and calls `focusCanvas()`, **except** `Lyrics` (`stripMode: "lyric"`) and `Mini-DSL` (`stripMode: "note"`), which MUST NOT call `focusCanvas()` (`M-7.1`).
  - `typecheck`, `domainPurity.test.ts`, and `valueObjects.test.ts` pass cleanly.

---

### `AD3` — Unified `ArrangeRightInspectorView` & Dual-Posture Timbre Hosting (`AC-8`, `AC-9`, `M-8.1`–`M-8.3`, `M-9.2`–`M-9.3`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/arrangeRightInspectorView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/chromeViews.test.ts editor/timbre.test.ts
  ```
- **done_when:**
  - `web/src/editor/adapters/arrangeRightInspectorView.ts` (`<= 250` LOC) exports `ArrangeRightInspectorDeps` (`2` methods + `3` injected readonly refs), pure zero-DOM Value Object `ArrangeRightInspectorViewModel` (`fromSnapshot`, `rulesTabLabel`, `shouldDockTimbre`, `buildSoundTabAction`, `buildRulesTabAction`), and `ArrangeRightInspectorView`.
  - Root element is `<aside class="jiwa-right-inspector" data-testid="arrange-right-inspector" aria-label="Arrange Inspector" hidden>` exposing `[data-testid="inspector-tab-rules"]` and `[data-testid="inspector-tab-sound"]` synced strictly to `snap.timbrePanelOpen`.
  - Clicking `inspector-tab-sound` dispatches `{ type: "ToggleTimbrePanel", open: true, partId: activePartId }` (`M-8.2`); clicking `inspector-tab-rules` dispatches `{ type: "CloseTimbrePanel" }` and calls `focusCanvas()`.
  - In Arrange (`posture === "arrange" && score !== null`): inspector and tab bar are visible, `linterRail.root` receives `.jiwa-linter-rail--embedded` inside `rulesSlot`, and `timbrePanel.root` receives `.jiwa-timbre-panel--docked` and mounts inside `soundSlot` (`M-8.1`).
  - In Rehearse or Hero (`posture !== "arrange" || score === null`): inspector and tab bar are hidden, `linterRail.root` stays attached inside `rulesSlot` where `linterRail.render(snap)` sets `hidden = true` and `children.length === 0` (`M-9.2`), and `timbrePanel.root` removes `.jiwa-timbre-panel--docked` and reparents back to `floatingHost` (`.jiwa-app`) so closed Timbre has `0` visible nodes and open Timbre floats cleanly (`ac27`, `M-9.3`).
  - Reparenting runs strictly when `timbrePanel.root.parentElement !== targetHost` (zero DOM thrash on ticks or unchanged posture — `M-8.3`).
  - Standalone `ChoralLinterRailView` (`chromeViews.test.ts`) and `TimbrePanelView` (`timbre.test.ts`) tests pass unmodified.

---

### `AD2` — Collapsible `ArrangeLeftDockView` (`Parts & Staves` + `Notation` Tabs) (`AC-6`, `AC-7`, `AC-9`, `M-6.1`–`M-6.4`, `M-9.1`)

- **deps:** `["AD1"]`
- **blast_radius:**
  - `web/src/editor/adapters/arrangeLeftDockView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/domain/__tests__/domainPurity.test.ts editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `web/src/editor/adapters/arrangeLeftDockView.ts` (`<= 400` LOC) exports `ArrangeLeftDockCallbacks` (`2` methods: `dispatch`, `focusCanvas`), pure zero-DOM Value Object `ArrangeLeftDockViewModel` (`fromSnapshot`, `structuralSignature`, `isActivePart`, `isVocalDivisiEligible`, `transpositionModelFor`), and `ArrangeLeftDockView`.
  - Root element is `<aside class="jiwa-left-dock" data-testid="arrange-left-dock" aria-label="Arrange Studio Dock" hidden>`.
  - In Rehearse or Hero (`posture !== "arrange" || score === null`): `root.hidden = true` and `root.replaceChildren()` (`children.length === 0`, `M-9.1`).
  - Collapse toggle `[data-testid="arrange-left-dock-toggle"]` starts at `aria-expanded="true"`, toggles `.is-collapsed` (`248px <-> 36px`), updates `aria-expanded`, and calls `focusCanvas()`.
  - Tab buttons `[data-testid="dock-tab-parts"]` (default active) and `[data-testid="dock-tab-notation"]` toggle between the live `Parts & Staves` panel and the embedded `ArrangeNotationPaletteView`.
  - `Parts & Staves` reconciles `[data-testid="part-row"][data-part-id]` strictly on `vm.structuralSignature()` change so playhead ticks and hover events never rebuild `<select>` controls or drop keyboard focus (`M-6.4`).
  - Each row renders collision-free testids (`M-6.1`): `part-select-btn` (`FocusPart`), one `part-row-clef[data-staff-id]` per staff (`2` for Piano/Organ -> `SetStaffClef`), `part-row-instrument` (`12` roles -> `SetPartInstrument`), `part-row-transposition` (`6` presets + custom fallback via `TranspositionSelectModel` -> `SetPartTransposition`), vocal-only `part-split-divisi-btn` (`StaffArrangePolicy.isVocalDivisiEligible` -> `StaffArrangePolicy.buildSplitDivisiAction` with `insertAfterPartId` — `M-6.2`), and `part-remove-btn` disabled when `!vm.canRemovePart` (`parts.length <= 1` — `M-6.3`).
  - Grouped `[data-testid="add-part-picker"]` renders *Choir*, *Keyboard*, and *Strings & Winds* directly from Wave 1's `STAFF_ADD_CATALOG`; clicking an item dispatches `StaffArrangePolicy.buildCatalogAddPartAction`, closes the picker, and calls `focusCanvas()`.
  - `typecheck` and purity/ISP tests pass cleanly.

---

### `AD4` — Grouped File Menu, `Cmd+K` Palette, `?` Shortcuts Modal & `EditorShell` 4-Zone Mounting (`AC-8`, `AC-9`, `AC-10`, `M-10.1`–`M-10.5`)

- **deps:** `["AD2", "AD3"]`
- **blast_radius:**
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/editorShell.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/chromeViews.test.ts editor/__tests__/editorShell.test.ts editor/timbre.test.ts
  ```
- **done_when:**
  - `ChromeHeaderView` preserves exact `6` `.jiwa-header-control` groups (`<= 40px` height — `M-10.1`) and inserts `<div class="jiwa-dropdown-section-label" role="presentation">` headings (*New Score*, *Open & Import*, *Export*, *View & History* — `M-10.2`) while keeping every existing button label, `data-testid` (`open-btn`, `save-btn`, `import-musicxml-btn`), and contiguous preset order (`SSAATTBB` after `SATB`; `String Quartet` and `Clarinet + Piano` after `Single Melody`).
  - `CommandPaletteView` exports pure `CommandPaletteFilterModel` and groups all `73` existing `PaletteItem`s under `6` categories (*Score & File*, *Parts & Instruments*, *Voices & Chords*, *Expression & Rhythm*, *Bars & Repeats*, *Sound & AI*), rendering `<div class="jiwa-palette-group-heading" role="presentation">` strictly for non-empty filtered groups (`M-10.3`), preserving verbatim labels and `Enter` activating the first visible `<button>`.
  - `ShortcutModalView` groups all `25` existing shortcut rows verbatim under `4` `<section class="jiwa-shortcut-section">` headings (*Notes & Rhythm*, *Voices, Chords & Voicing*, *Expression, Lyrics & Bars*, *Navigation, Rehearse & Transport* — `M-10.4`).
  - `EditorShell` mounts `[this.leftDock.root, workspace, this.rightInspector.root]` in `.jiwa-main`, injects `app` as `floatingHost` into `ArrangeRightInspectorView`, renders `leftDock` and `rightInspector` inside `renderViews(snap)` without double-rendering `linterRail`/`timbrePanel`, and leaves `OnCanvasTokenView` (`.jiwa-token-bar`) strictly untouched (`M-10.5`).
  - All existing `chromeViews.test.ts`, `editorShell.test.ts`, and `timbre.test.ts` assertions pass cleanly.

---

### `AD5` — Wave 2 Adapter, Chrome & Shell Unit Tests (`AC-6`–`AC-11`, `M-6.1`–`M-10.5`)

- **deps:** `["AD4"]`
- **blast_radius:**
  - `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```
- **done_when:**
  - `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` tests:
    1. `ArrangeLeftDockView` & `ArrangeLeftDockViewModel`: collapse toggle (`aria-expanded`, `.is-collapsed`, `focusCanvas`), `FX-SCORE-SATB` / `FX-SCORE-MIXED` / `FX-SCORE-SOLO` row ordering, active highlight, `FocusPart`, `2` clef selects on Piano (`part-row-clef[data-staff-id]`), `12` roles on `part-row-instrument`, `6` presets + custom option on `part-row-transposition`, zero testid collision with `.jiwa-token-bar` (`M-6.1`), vocal-only `part-split-divisi-btn` dispatching adjacent `AddPart` with `insertAfterPartId` (`M-6.2`), sole-part disabled `part-remove-btn` (`M-6.3`), grouped `add-part-picker` (*Choir*, *Keyboard*, *Strings & Winds*), `<select>` DOM identity & focus surviving playhead ticks and hovers (`M-6.4`), and `0` DOM children in Rehearse/Hero (`M-9.1`).
    2. `ArrangeNotationPaletteView` & `NotationPaletteViewModel`: `4` `<details open>` groups, `<kbd>` shortcut badge parity (`M-7.2`), reactive `aria-pressed` updates across duration/dot/voice/chord/expression/repeat snapshot changes (`M-7.3`), `focusCanvas()` called for regular notation actions and **NOT** called for `Lyrics` or `Mini-DSL` (`M-7.1`).
    3. `ArrangeRightInspectorView` & `ArrangeRightInspectorViewModel`: `inspector-tab-rules` default with `.jiwa-linter-rail--embedded`, clicking `inspector-tab-sound` dispatching `ToggleTimbrePanel` with `activePartId` (`M-8.2`), `timbrePanel.root` hosted inside `soundSlot` with `.jiwa-timbre-panel--docked` in Arrange (`M-8.1`), clicking `inspector-tab-rules` dispatching `CloseTimbrePanel` + `focusCanvas()`, zero redundant `appendChild` reparenting across ticks (`M-8.3`), and Rehearse/Hero hiding inspector while keeping `.jiwa-linter-rail` attached with `0` children (`M-9.2`) and reparenting `timbrePanel.root` back to `floatingHost` without docked class (`ac27`, `M-9.3`).
  - `chromeViews.test.ts` adds assertions for the `4` non-`<button>` File Menu section headings (`M-10.2`), exact `6` header groups (`M-10.1`), `Cmd+K` `6` categories hiding empty headings on `"fermata"` query while `Enter` triggers the first button (`M-10.3`), `?` modal `4` headings preserving exact `25` rows (`M-10.4`), and untouched `.jiwa-token-bar` (`6` buttons, `3` selects — `M-10.5`).
  - `editorShell.test.ts` adds integration coverage verifying `.jiwa-main` child order (`[arrange-left-dock, .jiwa-workspace, arrange-right-inspector]`), Arrange `timbre-trigger` switching inspector to `Sound & Timbre` in-flow, Rehearse `0`-node airgap (`arrange-left-dock` empty, `.jiwa-linter-rail` attached + empty, closed `timbre-panel` hidden in `.jiwa-app`), and `ac27` Rehearse mid-playback open `timbre-panel` floating in `.jiwa-app`.
  - Full `npm --prefix web run typecheck && npm --prefix web run test` exits `0`.

---

### `AD6` — Full Wave 2 Certification, `4/8` (`50.0%`) Goal Oracle & Protected-Path Audit (`AC-11`, `AC-12`, `M-12.1`–`M-12.2`)

- **deps:** `["AD5"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run test && npm --prefix web run build && python3 - <<'PY'
import subprocess, sys
p = subprocess.run(["./scripts/goal-arrange-ergonomics-oracle.sh"], text=True, capture_output=True)
out = p.stdout + p.stderr
print(out)
assert "BIZWF_ORACLE_METRIC=50.0" in out, "Expected BIZWF_ORACLE_METRIC=50.0"
assert "checks=4/8" in out, "Expected checks=4/8"
for cid in (
    "check:go-core-adjacent-add-part-and-zero-regression",
    "check:spacing-and-layout-token-system",
    "check:parts-divisi-and-grouped-palettes-contracts",
    "check:web-typecheck-and-unit-tests",
):
    assert f"FAIL {cid}" not in out, f"Required Epic 1-2 check failed: {cid}"
print("AD6 ORACLE PASS (4/8 = 50.0%)")
PY
  test -z "$(git diff --name-only origin/main...HEAD -- web/src/editor/domain web/src/styles web/src/contracts web/src/core-client web/src/engraver web/src/playback web/src/editor/adapters/onCanvasTokenView.ts web/src/editor/adapters/agentBridgeModalView.ts web/e2e pkg/core cmd scripts testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check --json` exit `0` with `0` diagnostics.
  - `npm --prefix web run typecheck`, two consecutive full `npm --prefix web run test` runs (including `domainPurity.test.ts`, `valueObjects.test.ts`, `timbre.test.ts`, `chromeViews.test.ts`, `arrangeErgonomicsViews.test.ts`, `editorShell.test.ts`), and `npm --prefix web run build` exit `0`.
  - `./scripts/goal-arrange-ergonomics-oracle.sh` reports `BIZWF_ORACLE_METRIC=50.0` and `ARRANGE_ERGONOMICS_SUMMARY: checks=4/8` with zero failures on Checks 1, 2, 4, and 5 (`AC-12`).
  - Zero diff on `web/src/editor/domain/**`, `web/src/styles/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `onCanvasTokenView.ts`, `agentBridgeModalView.ts`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, and all protected/forbidden paths (`M-12.1`).
