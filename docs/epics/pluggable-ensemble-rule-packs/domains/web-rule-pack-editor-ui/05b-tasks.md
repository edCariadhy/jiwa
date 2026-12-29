# 05b. Implementation Task DAG — `web-rule-pack-editor-ui` (`pluggable-ensemble-rule-packs`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `web-rule-pack-editor-ui` (Sequential Wave 3 — begins after Wave 1 `lint-rule-pack-core` and Wave 2 `cli-wasm-rule-pack-bridge` merge onto `main`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/contracts/{lint,ports,index}.ts`, `web/src/core-client/{types,wasmClient}.ts`, `web/src/core-client/__tests__/wasmClient.test.ts`, `web/src/editor/domain/{actions,effects,ports,rulePackPolicy,editorSession}.ts`, `web/src/editor/domain/__tests__/valueObjects.test.ts`, `web/src/editor/adapters/{choralLinterRailView,editorShell}.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/{fakes,editorShell.test}.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/e2e/rule-packs-and-header.spec.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/index.html`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This Wave 3 task DAG breaks the web rule-pack editor integration into six ordered steps, each gated by a deterministic compiler, unit, or browser oracle. First we extend shared TypeScript contracts and `WasmScoreCoreClient`, then build the ISP-safe `RulePackPort`, pure `RulePackPolicy`, and `EditorSession` delegation under the 500-line purity ceiling, and next wire the persistent Arrange-only `ChoralLinterRailView`, `EditorShell`, `main.ts`, and CSS styles with full unit and integration coverage. Finally we rebuild `web/public/jiwa-core.wasm` and `web/dist`, certify offline Playwright E2E in `web/e2e/rule-packs-and-header.spec.ts`, and prove `6/7` (`85.71%`) on `./scripts/goal-rule-packs-oracle.sh` with zero edits outside charter paths.

---

## 1. Execution Order & Dependency DAG Summary

Execution order: `WRP-01 -> WRP-02 -> WRP-03 -> WRP-04 -> WRP-05 -> WRP-06`.

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`WRP-01`** | Shared Rule-Pack Contracts, `WasmScoreCoreClient` & Client Tests | `[]` | `AC-7`, `AC-10` (`F-AC7-CONTRACTS`) |
| **`WRP-02`** | `RulePackPort`, Pure `RulePackPolicy`, `EditorSession` Wiring & Fakes | `["WRP-01"]` | `AC-7`, `AC-8` (`F-AC7-ISP`, `F-AC7-LOC`, `F-AC8-*`) |
| **`WRP-03`** | Persistent Arrange-Only `ChoralLinterRailView`, `EditorShell`, `main.ts` & CSS | `["WRP-02"]` | `AC-8`, `AC-9` (`F-AC9-DOM`, `F-AC9-FOCUS`, `F-AC9-REHEARSE`) |
| **`WRP-04`** | Unit & Shell Integration Tests (`chromeViews.test.ts`, `editorShell.test.ts`) | `["WRP-03"]` | `AC-8`, `AC-9`, `AC-10` (`F-AC8-*`, `F-AC9-*`) |
| **`WRP-05`** | Rebuild WASM/Vite Dist & Author Offline Playwright E2E (`rule-packs-and-header.spec.ts`) | `["WRP-04"]` | `AC-11` (`F-AC11-E2E-FLOW`) |
| **`WRP-06`** | Full Epic 1 Certification: Go Race, Ontology, Parity, E2E, `6/7` Oracle & Path Audit | `["WRP-05"]` | `AC-6`, `AC-10`, `AC-11`, `AC-12` (`F-AC6-PARITY`, `F-AC12-*`) |

---

## 2. Detailed Task Specifications

### `WRP-01` — Shared Rule-Pack Contracts, `WasmScoreCoreClient` & Client Tests (`F-AC7-CONTRACTS`)

- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/lint.ts` *(modify)*
  - `web/src/contracts/ports.ts` *(modify)*
  - `web/src/contracts/index.ts` *(modify)*
  - `web/src/core-client/types.ts` *(modify)*
  - `web/src/core-client/wasmClient.ts` *(modify)*
  - `web/src/core-client/__tests__/wasmClient.test.ts` *(modify)*
  - `web/src/editor/__tests__/fakes.ts` *(modify — add stub `listRulePacks` & `setRulePack` on `FakeScoreCore` so `ScoreCorePort` stays green immediately)*
- **Implementation Requirements:**
  - In `web/src/contracts/lint.ts`: add `readonly rulePackId?: string;` to `LintDiagnostic`; export camelCase `RulePackSummary` (`id`, `name`, `description?`, `builtIn`), `SetRulePackRequest` (`{ readonly packId: string } | { readonly customJson: string }`), and discriminated `SetRulePackResult` (`ok: true` with `activePack`, `diagnostics`; `ok: false` with `activePack`, `diagnostics`, `error: DomainError`).
  - In `web/src/contracts/ports.ts`: add `listRulePacks(): readonly RulePackSummary[];` and `setRulePack(req: SetRulePackRequest): SetRulePackResult;` to `ScoreCorePort`.
  - In `web/src/contracts/index.ts`: re-export `RulePackSummary`, `SetRulePackRequest`, and `SetRulePackResult`.
  - In `web/src/core-client/types.ts`: append `"listRulePacks" | "setRulePack"` to `WasmMethod`.
  - In `web/src/core-client/wasmClient.ts`: implement `listRulePacks()` and `setRulePack(req)` on `WasmScoreCoreClient` calling `this.requireBridge().call(...)` and parsing JSON without mutating `cache` or `historyMeta`.
  - In `web/src/editor/__tests__/fakes.ts`: implement stateful `listRulePacks()` and `setRulePack(req)` on `FakeScoreCore` (tracking `activePack`, `setRulePackCalls`, optional error injection / per-pack fake diagnostics) so `ScoreCorePort` compiles cleanly across the workspace.
  - In `web/src/core-client/__tests__/wasmClient.test.ts`: add unit tests covering `listRulePacks()` returning the 4 camelCase built-in summaries, `setRulePack({ packId })` success, and fail-closed `setRulePack({ customJson })` error response preserving cached score and history.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- src/core-client/__tests__/wasmClient.test.ts
  ```
- **`done_when`:** `typecheck` passes across all workspace files with zero errors, and `wasmClient.test.ts` passes verifying both `listRulePacks` and `setRulePack` (success + fail-closed error).

---

### `WRP-02` — `RulePackPort`, Pure `RulePackPolicy`, `EditorSession` Wiring & ISP/Purity Guard (`F-AC7-ISP`, `F-AC7-LOC`, `F-AC8-*`)

- **`deps`:** `["WRP-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/ports.ts` *(modify — strictly `15` `export interface` blocks)*
  - `web/src/editor/domain/actions.ts` *(modify)*
  - `web/src/editor/domain/effects.ts` *(modify)*
  - `web/src/editor/domain/rulePackPolicy.ts` *(new — pure domain module, `<= 180` LOC, zero DOM/browser/WASM refs)*
  - `web/src/editor/domain/editorSession.ts` *(modify — strictly `<= 490` LOC, hard ceiling `<= 500` LOC)*
  - `web/src/editor/domain/__tests__/valueObjects.test.ts` *(modify — add `ScoreCorePort -> RulePackPort` assignability check + `RulePackCatalogVO` & `RulePackPolicy` unit tests)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/ports.ts`: declare `export type RulePackPort = { listRulePacks(): readonly RulePackSummary[]; setRulePack(req: SetRulePackRequest): SetRulePackResult; };` (MUST be `export type`, never `export interface`, keeping strictly `15` `export interface` blocks).
  - In `web/src/editor/domain/actions.ts`: add `availableRulePacks`, `activeRulePack`, `rulePackCustomOpen`, `rulePackCustomDraft`, `rulePackError` to `EditorSnapshot`, and add the 9 rule-pack actions (`HydrateRulePacks`, `SelectRulePack`, `OpenCustomRulePackDrawer`, `UpdateCustomRulePackDraft`, `ApplyCustomRulePackJson`, `CancelCustomRulePack`, `RulePackApplied`, `RulePackFailed`, `JumpToDiagnostic`) to `EditorAction`.
  - In `web/src/editor/domain/effects.ts`: add `{ readonly type: "ApplyRulePack"; readonly request: SetRulePackRequest }` to `EditorEffect`.
  - In `web/src/editor/domain/rulePackPolicy.ts`:
    - Implement `RulePackCatalogVO` (immutable value object with built-in default fallback `["choral", "strings", "keyboard", "none"]`, `fromPacks`, `packs`, `findById`, `resolveActive`, `defaultActive`).
    - Implement `CanInteractWithLinterRailSpec` extending `BaseSpec<Pick<EditorSnapshot, "posture" | "score">>`.
    - Implement `RulePackPolicy` (`initialSnapshotFields()`, `applyAction(action, snap)` handling all 9 actions with flat guard clauses, `JumpToDiagnostic` locating `eventId` via `CursorPosition.findEventById`, using `GraceTupletPolicy.slotForEvent(loc)` + `Selection2D.single(score, eventId)` and emitting `RenderOverlay`, `ScrollEventIntoView`, `FocusCanvas`).
    - Ensure `RulePackApplied` emits only `RenderOverlay` + `AnnouncePolite` (zero `CoalescedRenderScore`) and `RulePackFailed` preserves `rulePackCustomDraft`, `rulePackCustomOpen`, and `activeRulePack`.
  - In `web/src/editor/domain/editorSession.ts`: initialize rule-pack snapshot fields via `...RulePackPolicy.initialSnapshotFields()` in `EditorSessionFactory.createBooting()` and route all 9 rule-pack actions in `applyAction()` via one grouped `case` delegating to `RulePackPolicy.applyAction(action, next)`, keeping `editorSession.ts <= 490` LOC.
  - In `web/src/editor/domain/__tests__/valueObjects.test.ts`: assert `ScoreCorePort` assignability to `RulePackPort` inside the existing port-check helper (keeping `expect(ifaceBlocks.length).toBe(15)` intact) and add focused unit tests for `RulePackCatalogVO`, `CanInteractWithLinterRailSpec`, `RulePackPolicy` fail-closed error preservation, zero-reflow `RulePackApplied`, and `JumpToDiagnostic`.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 490 && \
  test "$(wc -l < web/src/editor/domain/rulePackPolicy.ts)" -le 200 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test -- src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/editorSession.test.ts
  ```
- **`done_when`:** `editorSession.ts <= 490` LOC, `rulePackPolicy.ts <= 200` LOC, `domainPurity.test.ts` passes (`<= 500` LOC and zero forbidden browser/DOM/WASM tokens), `valueObjects.test.ts` passes (`15` `export interface` blocks + `RulePackPort` assignability + policy unit tests), and `editorSession.test.ts` passes with zero regressions.

---

### `WRP-03` — Persistent Arrange-Only `ChoralLinterRailView`, `EditorShell`, `main.ts` & CSS (`F-AC9-DOM`, `F-AC9-FOCUS`, `F-AC9-REHEARSE`)

- **`deps`:** `["WRP-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/choralLinterRailView.ts` *(modify)*
  - `web/src/editor/adapters/editorShell.ts` *(modify)*
  - `web/src/main.ts` *(modify)*
  - `web/src/styles/editor.css` *(modify)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/choralLinterRailView.ts`:
    - Export `ChoralLinterRailDeps` (`readonly dispatch?: (action: EditorAction) => void`) and pure `LinterRailViewModel` (`fromSnapshot`, `isVisible`, `headingText`, `selectValue`, `showEditCustomButton`, `packOptionsSignature`, `diagnosticsSignature`).
    - Keep zero-arg constructor compatibility: `public constructor(deps: ChoralLinterRailDeps = {})`.
    - Pre-create persistent controls: heading, `<select data-testid="rule-pack-select">` (built-in pack options + `"custom"` / `"Custom JSON…"`), `<button data-testid="rule-pack-edit-custom-btn">`, `<div data-testid="rule-pack-custom-drawer">` containing `<textarea data-testid="rule-pack-custom-json">` (monospace placeholder aligned with merged Wave 1 `pkg/core/lint/rulepack.go` JSON keys), `<button data-testid="rule-pack-apply-btn">`, `<button data-testid="rule-pack-cancel-btn">`, `<div data-testid="rule-pack-error" role="alert">`, and diagnostic list container.
    - When `snap.posture !== "arrange" || !snap.score`: set `this.root.hidden = true`, call `this.root.replaceChildren()`, reset mount/signature cache (`0` child nodes in Rehearse).
    - While visible in Arrange posture: mount persistent skeleton once, update `<select>` options and `<button type="button" class="jiwa-linter-item" data-testid="linter-item">` rows only when their respective signatures change, and update `textarea.value` only when it differs from `snap.rulePackCustomDraft` so hover and playhead `renderViews` ticks never destroy textarea focus.
    - Wire events: `<select>` `"change"` (`"custom"` -> `OpenCustomRulePackDrawer`, built-in -> `SelectRulePack`), `editCustomBtn` click -> `OpenCustomRulePackDrawer`, `textarea` `"input"` -> `UpdateCustomRulePackDraft`, `applyBtn` click -> `ApplyCustomRulePackJson` (with `draft: textarea.value`), `cancelBtn` click -> `CancelCustomRulePack`, diagnostic `<button>` click -> `JumpToDiagnostic` (`eventId: diag.eventIds[0]`).
  - In `web/src/editor/adapters/editorShell.ts`:
    - Add optional `readonly coreRulePacks?: RulePackPort;` to `EditorShellDeps` (preserving `timbre.test.ts` compatibility).
    - Instantiate `this.linterRail = new ChoralLinterRailView({ dispatch })`.
    - In `mount()` right after `Promise.all([coreLife.init(), engraver.init()])`, call `this.deps.coreRulePacks.listRulePacks()` when provided and dispatch `HydrateRulePacks`.
    - Handle `case "ApplyRulePack":` in `runEffects()`: invoke `this.deps.coreRulePacks.setRulePack(eff.request)` and dispatch `RulePackApplied` or `RulePackFailed`.
  - In `web/src/main.ts`: pass `coreRulePacks: core` into `new EditorShell({ ... })`.
  - In `web/src/styles/editor.css`: style the rule-pack selector, custom JSON drawer/textarea, error alert, and clickable `<button class="jiwa-linter-item">` (`.is-selected`, hover, focus-visible) using existing `tokens.css` variables without breaking the `@media (max-width: 1023px)` rail hiding rule.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- src/editor/adapters/__tests__/chromeViews.test.ts src/editor/__tests__/editorShell.test.ts src/editor/timbre.test.ts
  ```
- **`done_when`:** `typecheck` passes and all existing `chromeViews.test.ts`, `editorShell.test.ts`, and `timbre.test.ts` suites pass without regressions.

---

### `WRP-04` — Unit & Shell Integration Tests (`F-AC8-HYDRATE..JUMP`, `F-AC9-DOM..REHEARSE`)

- **`deps`:** `["WRP-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts` *(modify)*
  - `web/src/editor/__tests__/editorShell.test.ts` *(modify)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/__tests__/chromeViews.test.ts`:
    - Preserve existing zero-arg `new ChoralLinterRailView()` and Rehearse `0`-node assertions.
    - Add jsdom tests verifying:
      - `F-AC9-DOM`: Arrange rail renders `[data-testid="rule-pack-select"]` (`choral`, `strings`, `keyboard`, `none`, `custom`), custom drawer controls (`rule-pack-custom-drawer`, `rule-pack-custom-json`, `rule-pack-apply-btn`, `rule-pack-cancel-btn`, `rule-pack-error`), `rule-pack-edit-custom-btn` when a custom pack is active and drawer is collapsed, and `<button type="button" class="jiwa-linter-item" data-testid="linter-item">` rows with `data-lint-code`, `data-event-id`, and `.is-selected`.
      - `F-AC9-FOCUS`: Mount rail in `document.body`, open custom drawer, focus `[data-testid="rule-pack-custom-json"]`, invoke repeated `rail.render(...)` calls simulating pointer hover (`PointerHoverEvent`) and playhead ticks (`PlayheadTick`), and assert `document.activeElement === textarea` and textarea value remain intact.
      - Clicking a diagnostic button dispatches `{ type: "JumpToDiagnostic", eventId: diag.eventIds[0] }`.
      - `F-AC9-REHEARSE`: Toggling to `"rehearse"` sets `root.hidden === true` and `root.children.length === 0`, and returning to `"arrange"` cleanly re-mounts controls.
  - In `web/src/editor/__tests__/editorShell.test.ts`:
    - Wire `coreRulePacks: core` in `createShell()`.
    - Add integration tests verifying:
      - `F-AC8-HYDRATE`: `shell.mount()` calls `listRulePacks()` once after `init()` and hydrates `availableRulePacks` with `activeRulePack.id === "choral"`.
      - `F-AC8-SWITCH`: Switching through `"strings"`, `"keyboard"`, `"none"` updates `activeRulePack` and `diagnostics`, refreshes overlay, and executes `0` additional `engraver.render` calls.
      - `F-AC8-FAIL`: Invalid custom JSON populates `rulePackError`, preserves `rulePackCustomDraft`, keeps custom drawer open, and leaves `activeRulePack` and `diagnostics` unchanged.
      - `F-AC8-JUMP`: Clicking `[data-testid="linter-item"]` dispatches `JumpToDiagnostic`, selects `diag.eventIds[0]` (`.is-selected` applied), illuminates voice-leading hairlines on overlay, scrolls event into view, and calls `ui.focusCanvas()`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- src/editor/adapters/__tests__/chromeViews.test.ts src/editor/__tests__/editorShell.test.ts src/editor/domain/__tests__/
  ```
- **`done_when`:** Typecheck and all unit/integration tests for `ChoralLinterRailView`, `EditorShell`, `RulePackPolicy`, `valueObjects.test.ts`, and `domainPurity.test.ts` exit `0` with zero skipped tests.

---

### `WRP-05` — Rebuild WASM/Vite Dist & Author Offline Playwright E2E (`F-AC11-E2E-FLOW`)

- **`deps`:** `["WRP-04"]`
- **`blast_radius`:**
  - `web/public/jiwa-core.wasm` *(gitignored runtime artifact — rebuilt from merged Wave 2 `cmd/jiwa-wasm`)*
  - `web/dist/**` *(gitignored production build artifact)*
  - `web/e2e/rule-packs-and-header.spec.ts` *(new — Epic 1 suite wrapped in `test.describe("Rule Packs & Linter Rail", ...)` so Epic 2 can append its sibling header suite cleanly)*
- **Implementation Requirements:**
  - Check merged `pkg/core/lint/rulepack.go` JSON struct tags for `VoiceLeadingConfig` before finalizing the tight-soprano custom JSON fixture in `web/e2e/rule-packs-and-header.spec.ts` (aligning with `04a` frozen `parallelFifths`/`parallelOctaves`/`voiceCrossing` or omitting `voiceLeading` when all voice-leading flags are false).
  - Rebuild `web/public/jiwa-core.wasm` via `GOOS=js GOARCH=wasm go build -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` and run `npm --prefix web run build` so Vite embeds the fresh `?v=<sha256>` hash into `web/dist`.
  - Author `web/e2e/rule-packs-and-header.spec.ts` with `test.describe("Rule Packs & Linter Rail", ...)` at `1440x900` offline (`bootSatbEditorOffline(page, "?audio=synth")`):
    1. Click the real `Abide With Me (Demo)` button; assert `.jiwa-sheet` visible and `.jiwa-page svg g.note` count `> 20`.
    2. Assert `[data-testid="rule-pack-select"]` defaults to `"choral"` with `0` `[data-testid="linter-item"]` rows and `0` `.jiwa-tessitura-halo` overlays.
    3. Switch through `"strings"`, `"keyboard"`, `"none"`; assert zero errors and `0` diagnostic rows on `"none"`.
    4. Select `"custom"`, fill `[data-testid="rule-pack-custom-json"]` with `{"id":"","ranges":{}}`, click `[data-testid="rule-pack-apply-btn"]`; assert `[data-testid="rule-pack-error"]` is visible and textarea value still equals `{"id":"","ranges":{}}`.
    5. Replace textarea with the valid tight-soprano custom JSON (`soprano` `60..64`), click `[data-testid="rule-pack-apply-btn"]`; assert `[data-testid="linter-item"]` count `> 0` and `.jiwa-tessitura-halo` count `> 0`.
    6. Click the first `[data-testid="linter-item"]`; assert it gains `.is-selected` and canvas selection highlight (`.jiwa-selection-rect` / selected overlay) is rendered.
    7. Focus `.jiwa-sheet` and press `\`; assert `.jiwa-linter-rail` is hidden with `0` child nodes (`evaluate((el) => el.children.length) === 0`), `0` `.jiwa-tessitura-halo`, and `0` `.jiwa-lint-hairline`.
    8. Assert `guard.assertZeroErrors()` (`0` `console.error`, `0` `pageerror`, `0` external/failed network requests).
- **`oracle`:**
  ```bash
  GOOS=js GOARCH=wasm go build -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm && \
  npm --prefix web run build && \
  npm --prefix web run test:e2e -- e2e/rule-packs-and-header.spec.ts
  ```
- **`done_when`:** Fresh WASM and Vite production bundle build cleanly, and `web/e2e/rule-packs-and-header.spec.ts` passes offline at `1440x900` with `0` console, page, or network errors.

---

### `WRP-06` — Full Epic 1 Certification: Go Race, Ontology, Parity, E2E, `6/7` Oracle & Charter Path Audit (`F-AC6-PARITY`, `F-AC12-ORACLE`, `F-AC12-PATHS`)

- **`deps`:** `["WRP-05"]`
- **`blast_radius`:**
  - Verification-only gate (zero source edits outside bug fixes discovered by the oracles).
- **Implementation Requirements:**
  - Run full Go core + CLI + WASM race test suite (`go test -race -count=1 ./pkg/core/... ./cmd/...`).
  - Run `bizwf ontology check --json` and confirm `status: "ok"` (`0` diagnostics).
  - Run `npm --prefix web run typecheck && npm --prefix web run test` (certifying `gate2Parity.test.ts` byte-identical CLI↔WASM JSON, `valueObjects.test.ts` `15` interfaces, `domainPurity.test.ts <= 500` LOC, `wasmClient.test.ts`, `chromeViews.test.ts`, `editorShell.test.ts`, and `timbre.test.ts`).
  - Run regression Playwright specs (`ac01-abide-with-me.spec.ts`, `ac12-linter-overlay.spec.ts`, `rule-packs-and-header.spec.ts`).
  - Run `./scripts/goal-rule-packs-oracle.sh` and confirm Checks 1–6 pass (`6/7`, `BIZWF_ORACLE_METRIC=85.71`; only Check 7 `check:e2e-musescore-score-header-and-tempo` remaining for Epic 2).
  - Audit `git diff --name-only main...HEAD` (or staged/modified tracked files) to prove zero edits to `pkg/core/score/**`, `cmd/**` (in Wave 3 PR), `web/src/engraver/**`, `web/src/playback/**`, `web/index.html`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./cmd/... && \
  bizwf ontology check --json && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run test:e2e -- e2e/ac01-abide-with-me.spec.ts e2e/ac12-linter-overlay.spec.ts e2e/rule-packs-and-header.spec.ts && \
  (./scripts/goal-rule-packs-oracle.sh | tee /tmp/rule-packs-oracle-wrp.out || true) && \
  grep -q 'BIZWF_ORACLE_METRIC=85.71' /tmp/rule-packs-oracle-wrp.out && \
  grep -q 'RULE_PACKS_HEADER_SUMMARY: checks=6/7' /tmp/rule-packs-oracle-wrp.out && \
  ! grep -q '^FAIL check:go-core-zero-regression:' /tmp/rule-packs-oracle-wrp.out && \
  ! grep -q '^FAIL check:rule-pack-engine-and-json-validation:' /tmp/rule-packs-oracle-wrp.out && \
  ! grep -q '^FAIL check:cli-lint-pack-flags:' /tmp/rule-packs-oracle-wrp.out && \
  ! grep -q '^FAIL check:wasm-rule-pack-bridge:' /tmp/rule-packs-oracle-wrp.out && \
  ! grep -q '^FAIL check:web-typecheck-and-unit-tests:' /tmp/rule-packs-oracle-wrp.out && \
  ! grep -q '^FAIL check:e2e-rule-pack-selector-and-rehearse-airgap:' /tmp/rule-packs-oracle-wrp.out && \
  test -z "$(git diff --name-only main...HEAD -- pkg/core/score web/src/engraver web/src/playback web/index.html docs/ontology.cue testdata/corpus scripts/goal-rule-packs-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All Go race tests, `bizwf ontology check --json`, TypeScript typecheck, full Vitest suite (including `gate2Parity.test.ts`), all 3 Playwright E2E specs, `./scripts/goal-rule-packs-oracle.sh` (`6/7`, `85.71%`, Checks 1–6 passing), and protected-path zero-diff check exit `0`.
