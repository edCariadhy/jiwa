# 05b. Implementation Task DAG — `editor-timbre-ui-e2e` (`web-editor-timbre-ui`)

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Domain:** `editor-timbre-ui-e2e` (Wave 2 — begins after Wave 1 `editor-timbre-domain` merges onto `main`)  
> **Exclusive Write Scope:** `web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, UI/focus tests appended to `web/src/editor/timbre.test.ts`, `web/e2e/ac27-customizable-playback-timbre.spec.ts`  
> **Must Never Touch:** `web/src/editor/domain/**`, `web/src/editor/adapters/timbreStorageAdapter.ts`, `web/src/editor/__tests__/fakes.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `[TU1, TU2] -> TU3 -> TU4 -> TU5 -> TU6`.

- `TU1` builds `TimbrePanelView` + pure `TimbrePanelViewModel` and adds floating drawer plus mobile `390x844` header compaction styles to `web/src/styles/editor.css` (`FIX-AC5-03`, `FIX-AC6-01`, `FIX-AC6-02`).
- `TU2` mounts `[data-testid="timbre-trigger"]` inside `[data-control-group="palette"]` in `ChromeHeaderView` (protecting `transport` count `1` and `<= 6` header groups) and appends Timbre commands to `CommandPaletteView` (`FIX-AC5-01`, `FIX-AC5-02`, `FIX-AC6-03`).
- `TU3` implements `NativeControlKeyGuard` + narrowed `DomFocusAdapter.isEditingTextInput`, wires `TimbrePanelView`, `TimbreStoragePort` hydration/persistence, `AuditionChord.timbre` forwarding, and native-control keyboard guards in `EditorShell`, and injects `TimbreStorageAdapter` in `web/src/main.ts` (`FIX-AC3-03`, `FIX-AC4-02`, `FIX-AC7-01..03`).
- `TU4` appends jsdom unit and integration tests for `TimbrePanelView`, `ChromeHeaderView`, `CommandPaletteView`, `DomFocusAdapter`, `NativeControlKeyGuard`, and `EditorShell` timbre wiring to `web/src/editor/timbre.test.ts` (`FIX-AC8-01`, `FIX-AC8-02`).
- `TU5` authors offline Playwright E2E `web/e2e/ac27-customizable-playback-timbre.spec.ts` covering Check 11, Check 12 reload/rehydration/delete, Arrange & Rehearse live hot-swap, reset, focus isolation, and desktop/mobile geometry (`FIX-AC9-01`, `FIX-AC9-03`).
- `TU6` runs the complete Wave 2 and goal certification gate (`go test -race`, `bizwf ontology check`, typecheck, full Vitest suite, Vite build, `ac27` + six regression E2E specs, `12/12` `./scripts/goal-timbre-oracle.sh`, and protected-path zero-diff audit, `FIX-AC9-02`, `FIX-AC10-01`, `FIX-AC10-02`).

---

### `TU1` — Build `TimbrePanelView`, `TimbrePanelViewModel` & Drawer/Mobile CSS (`FIX-AC5-03`, `FIX-AC6-01`, `FIX-AC6-02`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/timbrePanelView.ts`
  - `web/src/styles/editor.css`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/domain/__tests__/domainPurity.test.ts editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `web/src/editor/adapters/timbrePanelView.ts` exports pure `TimbrePanelViewModel` (`fromSnapshot`, `partOptionsSignature`, `presetOptionsSignature`, `formatVowelMorph`, `canMutate`, `canDeleteCustom`) and `TimbrePanelView` implementing `TimbrePanelCallbacks` (`1` method: `dispatch`).
  - `TimbrePanelView` renders `<aside id="jiwa-timbre-panel" class="jiwa-timbre-panel" data-testid="timbre-panel" role="region" aria-label="Playback Timbre" tabindex="-1">` with all required `data-testid` hooks (`timbre-part-select`, `timbre-preset-select`, all 6 `timbre-slider-*` range inputs with exact Go bounds and live `<output>` readouts, `timbre-reset-btn`, `timbre-save-custom-name`, `timbre-save-custom-btn`, `timbre-delete-custom-btn`, `timbre-close-btn`, `timbre-validation-feedback`).
  - Sliders bind synchronous `input` and `change` listeners with zero debounce timers; `timbre-slider-vowel-morph` stays enabled across all presets; `Escape` on `timbre-panel` calls `preventDefault()` + `stopPropagation()` and dispatches `CloseTimbrePanel`; `Enter` on `timbre-save-custom-name` validates via Wave 1 `TimbrePolicy` and saves or populates `timbre-validation-feedback`.
  - `render(snap)` updates persistent controls in place (only rebuilding `<option>` lists when option signatures change) so focus is preserved while dragging sliders or typing, and disables mutating controls with polite read-only guidance when `readOnlyHashLock === true`.
  - `web/src/styles/editor.css` styles `.jiwa-timbre-panel` (`300px` desktop right drawer, `z-index: 32`, `108px` bottom clearance) using `tokens.css` variables and adds `@media (max-width: 767px)` header compaction (hiding `.jiwa-bar-readout`, compact `.jiwa-btn`, horizontal scroll, `.jiwa-header <= 40px`, full-width `.jiwa-timbre-panel`, `.jiwa-mobile-tap >= 44x44px`).

---

### `TU2` — Mount `palette`-Group Trigger & Command Palette Entries (`FIX-AC5-01`, `FIX-AC5-02`, `FIX-AC6-03`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/commandPaletteView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/chromeViews.test.ts
  ```
- **done_when:**
  - `ChromeHeaderView` mounts `[data-testid="timbre-trigger"]` inside `[data-control-group="palette"]` right beside `Cmd+K` (to the right of `Share #s=`), leaving `.jiwa-header-control` at strictly `6` groups and `[data-control-group="transport"] button` at strictly `1`.
  - `timbre-trigger` is hidden iff `snap.score === null`, visible in both `Arrange` and `Rehearse`, syncs `aria-expanded` and `aria-pressed` to `snap.timbrePanelOpen`, and dispatches `{ type: "ToggleTimbrePanel" }` on click.
  - `CommandPaletteView` appends `"Toggle Timbre Panel"` (`{ type: "ToggleTimbrePanel" }`) and `"Reset Active Part Timbre"` (`{ type: "ResetPartTimbre" }`) to `PALETTE_ITEMS`.
  - Existing `chromeViews.test.ts` assertions pass unmodified.

---

### `TU3` — Narrow `DomFocusAdapter`, Wire `EditorShell` Key Guard, Storage & Audition (`FIX-AC3-03`, `FIX-AC4-02`, `FIX-AC7-01..03`)

- **deps:** `["TU1", "TU2"]`
- **blast_radius:**
  - `web/src/editor/adapters/domFocusAdapter.ts`
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/main.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/__tests__/editorShell.test.ts editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `domFocusAdapter.ts` exports pure `NativeControlKeyGuard` (`isTextEntryDescriptor`, `isTextEntryTarget`, `classifyCanvasTargetKey`) and updates `DomFocusAdapter.isEditingTextInput(target)` to return `true` for `contentEditable`, `TEXTAREA`, and text-entry `<input>` types (`""`, `text`, `search`, `email`, `url`, `tel`, `password`, `number`) and `false` for `range`, `checkbox`, `radio`, `button`, and `SELECT`.
  - `EditorShellDeps` adds optional `readonly timbreStorage?: TimbreStoragePort`, keeping every existing `editorShell.test.ts` caller compiling and passing unchanged.
  - `EditorShell.mount()` mounts `TimbrePanelView` in `.jiwa-app`, hydrates `timbreStorage.loadCustomTimbres()` via `HydrateStoredCustomTimbres` without dirtying the score, and renders `timbrePanel` in `renderViews(snap)`.
  - `EditorShell.handleKeyDown(ev)` enforces `NativeControlKeyGuard.classifyCanvasTargetKey` in `Canvas` scope (forwarding only unmodified `Space` and `Cmd/Ctrl+Z/Y/K` from `<input type="range">` and `<select>`, passing arrows/`Home`/`End`/`PageUp`/`PageDown`/`Enter`/printable keys natively, and letting unmodified `Enter` click focused `<button>` elements).
  - `EditorShell.runEffects` executes `PersistCustomTimbres`, forwards `eff.timbre` to `pbAudition.auditionChord(eff.pitches, eff.partRole, eff.timbre)`, and `handleCoreResult` accepts `"timbre"` in its `origin` union.
  - `web/src/main.ts` passes `timbreStorage: new TimbreStorageAdapter()` into `new EditorShell({ ... })`.

---

### `TU4` — Append UI, Focus Isolation & Shell Integration Tests to `timbre.test.ts` (`FIX-AC8-01`, `FIX-AC8-02`)

- **deps:** `["TU3"]`
- **blast_radius:**
  - `web/src/editor/timbre.test.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```
- **done_when:**
  - Appends jsdom test suites to `web/src/editor/timbre.test.ts` (preserving all Wave 1 domain/session/storage/parity tests) covering:
    1. `TimbrePanelView` & `TimbrePanelViewModel`: all 16 `data-testid` hooks, 14 built-in + custom options, `<output>` readouts (`%`, `ms`, `ct`, vowel cues), `timbre-slider-vowel-morph` always enabled, focus-preserving re-render, `Escape` closing, read-only `#s=` disabling + hint, inline invalid-name feedback, and valid save clearing input.
    2. `ChromeHeaderView` & `CommandPaletteView`: `timbre-trigger` inside `palette` group, `transport` count `1`, `.jiwa-header-control <= 6`, visibility in Arrange/Rehearse vs hidden when `score === null`, and Command Palette toggle/reset dispatch.
    3. `DomFocusAdapter` & `NativeControlKeyGuard`: full text-input (`true`) vs `range`/`select`/`button` (`false`) table and `Canvas` shortcut forwarding vs passthrough matrix.
    4. `EditorShell` timbre integration: non-dirty mount hydration from `FakeTimbreStorage`, `PersistCustomTimbres` write-through, `FakePlayback.lastAuditionTimbre` forwarding on chord audition, and live `handleKeyDown` isolation on text input vs range slider.
  - `npm --prefix web run typecheck && npm --prefix web run test` pass with `0` failures and `0` skipped tests.

---

### `TU5` — Author Playwright E2E `ac27-customizable-playback-timbre.spec.ts` (`FIX-AC9-01`, `FIX-AC9-03`)

- **deps:** `["TU4"]`
- **blast_radius:**
  - `web/e2e/ac27-customizable-playback-timbre.spec.ts`
- **oracle:**
  ```bash
  npm --prefix web run test:e2e -- ac27-customizable-playback-timbre.spec.ts
  ```
- **done_when:**
  - Uses `attachOfflineGuard(page)` and real user clicks (`Abide With Me (Demo)` button, verifying `>= 20` positive-bbox `.jiwa-page svg g.note` elements) to certify all six scenarios in `FIX-AC9-01`:
    1. **Check 11 flow (Arrange):** Open drawer -> assert initial `"choir-aah"` -> select `"flute"` -> set `brightness` to `85` (`input` + `change`) -> set `vibrato-depth` to `15` (`input` + `change`) -> focus `.jiwa-sheet` -> `Space`, wait `250ms`, `Space` -> press `Control+z` at most `4` times -> assert preset reverts to `"choir-aah"`.
    2. **Check 12 flow (Reload + Rehydrate + Delete):** Save `"Warm Rehearsal"` -> verify `"custom:warm-rehearsal"` option -> select it -> reload & reopen Demo -> verify `"Warm Rehearsal"` persists -> select `"custom:warm-rehearsal"` on clean reloaded Demo -> click `timbre-delete-custom-btn` -> reload & reopen Demo -> verify `"Warm Rehearsal"` is removed.
    3. **Dual-posture live hot-swap:** Play in `Arrange` and `Rehearse`, adjust preset/slider mid-playback, assert transport stays `"true"` (`aria-pressed`) with zero errors.
    4. **Reset button:** Click `timbre-reset-btn` and verify part returns to role default `"choir-aah"`.
    5. **Focus isolation & `Escape`:** Type `Space` and `Control+z` in `timbre-save-custom-name` (assert zero transport/undo change); focus a slider and press `Space` (assert playback toggles); press `Escape` inside drawer (assert drawer hides and `.jiwa-sheet` is focused).
    6. **Desktop & mobile geometry:** Assert `.jiwa-header` height `<= 40px`, `.jiwa-header-control <= 6`, `[data-control-group="transport"] button === 1`, and `390x844` layout keeps `Share #s=` reachable and `.jiwa-mobile-tap >= 44x44px`.
  - Records `0` `pageerror`, `0` `console.error`, and `0` HTTP `>= 400` responses (`guard.assertZeroErrors()`).

---

### `TU6` — Full Wave 2 Regression, Build, Protected-Path Audit & `12/12` Goal Oracle (`FIX-AC9-02`, `FIX-AC10-01`, `FIX-AC10-02`)

- **deps:** `["TU5"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && npm --prefix web run test:e2e -- ac06-chrome-detox-focus.spec.ts ac11-playback-sync.spec.ts ac14-hot-edit-playing.spec.ts ac15-rehearse-spotlight-stage.spec.ts ac17-rehearsal-link-mobile.spec.ts ac26-ensemble-instruments-transposition.spec.ts ac27-customizable-playback-timbre.spec.ts && ./scripts/goal-timbre-oracle.sh && test -z "$(git diff --name-only main...HEAD -- web/src/editor/domain pkg/core cmd web/src/contracts web/src/playback scripts/goal-timbre-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check --json` exit `0` with `0` diagnostics.
  - `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` exit `0` with `domainPurity.test.ts` and `valueObjects.test.ts` (`15` interfaces in `ports.ts`) green.
  - All seven Playwright E2E specs (`ac06`, `ac11`, `ac14`, `ac15`, `ac17`, `ac26`, `ac27`) pass offline with `0` console, page, or HTTP `>= 400` errors.
  - `./scripts/goal-timbre-oracle.sh` exits `0` emitting `BIZWF_ORACLE_METRIC=100.0` (or `100.00`) and `TIMBRE_SUMMARY: checks=12/12 threshold_ok=True` (`FIX-AC10-01`).
  - Zero diff on `web/src/editor/domain/**`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, and all goal-protected paths (`FIX-AC10-02`).
