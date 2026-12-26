# 06. Software Implementation Report — `editor-timbre-ui-e2e`

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Bounded Domain:** `editor-timbre-ui-e2e` (Wave 2 — merged Wave 1 `editor-timbre-domain` at `e62d2c2`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete & Ready for Tier 2 Tech Lead Review (`TU1`–`TU6` green; `goal-timbre-oracle.sh` at `12/12`, `100.0%`)

---

## 1. Summary of Changes

Implemented the Wave 2 modeless Playback Timbre drawer, Chrome-safe header trigger, native-control keyboard isolation guard, `EditorShell` storage/audition/hotkey wiring, jsdom unit & integration tests, and offline Playwright E2E verification (`ac27-customizable-playback-timbre.spec.ts`) strictly within the declared `05b-tasks.md` write scope.

### Files Created / Modified

| File | Action | Delta | Purpose |
| :--- | :--- | :---: | :--- |
| `web/src/editor/adapters/timbrePanelView.ts` | Created | new | Pure `TimbrePanelViewModel` (`fromSnapshot`, `partOptionsSignature`, `presetOptionsSignature`, `formatVowelMorph`, `canMutate`, `canDeleteCustom`), narrow `TimbrePanelCallbacks` (`1` method), and focus-preserving `TimbrePanelView` exposing all required `data-testid` hooks, synchronous `input`/`change` slider dispatch, inline validation, read-only `#s=` lock, and `Escape` close trap |
| `web/src/styles/editor.css` | Modified | +127 | `.jiwa-timbre-panel` right-side floating drawer (`300px`, `z-index: 32`, `108px` bottom clearance) using `tokens.css` variables, plus `@media (max-width: 767px)` header compaction (hidden `.jiwa-bar-readout`, horizontal scroll, compact buttons, full-width drawer, `>= 44x44px` `.jiwa-mobile-tap`) |
| `web/src/editor/adapters/chromeHeaderView.ts` | Modified | +16/-2 | Mounted `[data-testid="timbre-trigger"]` inside `[data-control-group="palette"]` beside `Cmd+K` (preserving `6` header groups and `1` transport button), synced `aria-expanded`/`aria-pressed`, hidden iff `score === null` |
| `web/src/editor/adapters/commandPaletteView.ts` | Modified | +2 | Appended `"Toggle Timbre Panel"` and `"Reset Active Part Timbre"` entries to `PALETTE_ITEMS` |
| `web/src/editor/adapters/domFocusAdapter.ts` | Modified | +78/-6 | Exported pure `NativeControlKeyGuard` (`isTextEntryDescriptor`, `isTextEntryTarget`, `classifyCanvasTargetKey`) and delegated `DomFocusAdapter.isEditingTextInput` so text inputs stay isolated while range/select/button controls behave natively |
| `web/src/editor/adapters/editorShell.ts` | Modified | +32/-3 | Added optional `timbreStorage?: TimbreStoragePort`, mounted/rendered `TimbrePanelView`, hydrated stored custom presets non-dirtily on mount, enforced `NativeControlKeyGuard.classifyCanvasTargetKey`, executed `DispatchTimbreCommand`/`PersistCustomTimbres`, forwarded `eff.timbre` on `AuditionChord`, and widened `handleCoreResult` origin union with `"timbre"` |
| `web/src/main.ts` | Modified | +2 | Injected `new TimbreStorageAdapter()` into `EditorShell` |
| `web/src/editor/timbre.test.ts` | Modified | +282/-2 | Enabled jsdom environment and appended `TU4-01..04` suites covering `TimbrePanelView`, `TimbrePanelViewModel`, `ChromeHeaderView`, `CommandPaletteView`, `DomFocusAdapter`, `NativeControlKeyGuard`, and `EditorShell` timbre integration |
| `web/e2e/ac27-customizable-playback-timbre.spec.ts` | Created | new | Offline Playwright E2E covering Check 11 (`<= 4` undos), Check 12 (save/reload/rehydrate/delete/reload), dual-posture live hot-swap, reset, focus isolation + `Escape`, and desktop (`1280x800`) + mobile (`390x844`) geometry |

---

## 2. Key Architectural & Invariant Verification

- **Blast Radius & Protected Paths:** Zero edits to `web/src/editor/domain/**`, `timbreStorageAdapter.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum` (`PROTECTED_PATHS_CLEAN=true`).
- **Chrome Detox Header Budget:** `.jiwa-header-control` count stays `<= 6`, `[data-control-group="transport"] button` stays strictly `1`, header height `<= 40px` on both `1280x800` and `390x844`.
- **Focus & Keyboard Isolation:** Text inputs (`timbre-save-custom-name`, Mini-DSL, inline tokens, Command Palette) remain 100% isolated. Sliders and selects keep native arrows/Home/End/PageUp/PageDown/Enter/printable keys while forwarding unmodified `Space` and `Cmd/Ctrl+Z/Y/K`.
- **Focus-Safe In-Place Rendering:** `TimbrePanelView` creates controls once and updates values/attributes in place via `TimbrePanelViewModel` diff signatures so focus never drops while dragging sliders or typing.
- **Note on `openDemo()` in `ac27`:** Loading `Abide With Me (Demo)` enters `Select (event)` (`Navigate` substate) rather than `Note Entry`, so `openDemo()` asserts `.jiwa-micro-hud` visibility plus `>= 20` positive-bbox `.jiwa-page svg g.note` elements.

---

## 3. Verification Evidence

| Check | Result |
| :--- | :--- |
| `go test -race -count=1 ./...` | Pass (`0` errors across all Go packages) |
| `bizwf ontology check --json` | Pass (`status: "ok"`, `checked_files: 177`, `diagnostics: null`) |
| `npm --prefix web run typecheck` | Pass (`0` errors) |
| `npm --prefix web run test` | Pass (`37/37` test files, `274/274` tests — including `timbre.test.ts` `23/23`, `domainPurity.test.ts`, `valueObjects.test.ts`, `chromeViews.test.ts`, `editorShell.test.ts`, `gate2Parity.test.ts` `6/6`) |
| `npm --prefix web run build` | Pass (`dist/` built in `517ms`) |
| `npm --prefix web run test:e2e -- ac06 ac11 ac14 ac15 ac17 ac26 ac27` | Pass (`15/15` tests in `22.1s`, `0` console/page/HTTP errors) |
| `./scripts/goal-timbre-oracle.sh` | Pass (`BIZWF_ORACLE_METRIC=100.0`, `TIMBRE_SUMMARY: checks=12/12 threshold_ok=True`) |
| Protected-path zero-diff audit | Pass (`PROTECTED_PATHS_CLEAN=true`) |
