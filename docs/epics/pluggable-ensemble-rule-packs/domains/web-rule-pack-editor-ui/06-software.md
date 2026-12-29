# 06. Software Implementation — `web-rule-pack-editor-ui` (`pluggable-ensemble-rule-packs`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `web-rule-pack-editor-ui` (Sequential Wave 3)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)  
> **Branch:** `epic/pluggable-ensemble-rule-packs/05-web-rule-pack-editor-ui-impl` (based on `origin/main` `8836fb5`)  
> **Status:** Complete & Verified — ready for Tier 2 Tech Lead review

---

## Summary of Changes

All six tasks in `05b-tasks.md` (`WRP-01` through `WRP-06`) were implemented strictly within the declared exclusive write scope:

1. **`WRP-01` — Shared Contracts & `WasmScoreCoreClient`:**
   - Added `rulePackId?` on `LintDiagnostic` and exported `RulePackSummary`, `SetRulePackRequest`, and discriminated `SetRulePackResult` in `web/src/contracts/lint.ts` and `web/src/contracts/index.ts`.
   - Extended `ScoreCorePort` (`web/src/contracts/ports.ts`), `WasmMethod` (`web/src/core-client/types.ts`), `WasmScoreCoreClient` (`web/src/core-client/wasmClient.ts`), and `FakeScoreCore` (`web/src/editor/__tests__/fakes.ts`) with `listRulePacks()` and `setRulePack(req)`.
   - Added client unit tests in `web/src/core-client/__tests__/wasmClient.test.ts` covering list, switch, and fail-closed error handling without mutating cached score or history.
2. **`WRP-02` — ISP-Safe `RulePackPort`, Pure `RulePackPolicy` & `EditorSession` Wiring:**
   - Added `export type RulePackPort` (2 methods) to `web/src/editor/domain/ports.ts`, keeping strictly `15` `export interface` blocks.
   - Added the 5 rule-pack `EditorSnapshot` fields and 9 `EditorAction` variants in `web/src/editor/domain/actions.ts`, plus `ApplyRulePack` in `web/src/editor/domain/effects.ts`.
   - Created pure `web/src/editor/domain/rulePackPolicy.ts` (**158 LOC**) implementing `RulePackCatalogVO`, `CanInteractWithLinterRailSpec`, and `RulePackPolicy` (`<= 180` LOC, zero DOM/browser/WASM refs).
   - Wired `EditorSession` (`web/src/editor/domain/editorSession.ts`, **481 LOC**, under `<= 490` LOC cap) to initialize via `RulePackPolicy.initialSnapshotFields()` and delegate all 9 rule-pack actions.
   - Added `ScoreCorePort -> RulePackPort` assignability and `RulePackPolicy` unit tests in `web/src/editor/domain/__tests__/valueObjects.test.ts`.
3. **`WRP-03` — Persistent Arrange-Only `ChoralLinterRailView`, `EditorShell`, `main.ts` & CSS:**
   - Upgraded `web/src/editor/adapters/choralLinterRailView.ts` with `LinterRailViewModel`, zero-arg backward-compatible constructor, persistent Arrange-only controls (`rule-pack-select`, `rule-pack-edit-custom-btn`, `rule-pack-custom-drawer`, `rule-pack-custom-json`, `rule-pack-apply-btn`, `rule-pack-cancel-btn`, `rule-pack-error`, clickable `<button data-testid="linter-item">`), incremental signature-based reconciliation preserving textarea focus, and `0`-child Rehearse airgap (`root.replaceChildren()`).
   - Aligned custom JSON placeholder with merged Wave 1 `pkg/core/lint/rulepack.go` struct tags (`parallelFifths`, `parallelOctaves`, `voiceCrossing`).
   - Added optional `coreRulePacks?: RulePackPort` on `EditorShellDeps` (`web/src/editor/adapters/editorShell.ts`), hydrated built-in packs after `init()`, handled `ApplyRulePack`, and passed `coreRulePacks: core` from `web/src/main.ts`.
   - Styled the rule-pack selector, custom JSON drawer, inline error alert, and clickable diagnostic rows in `web/src/styles/editor.css` using existing `tokens.css` variables.
4. **`WRP-04` — Unit & Shell Integration Tests:**
   - Extended `web/src/editor/adapters/__tests__/chromeViews.test.ts` with jsdom tests for `F-AC9-DOM`, `F-AC9-FOCUS`, click-to-jump dispatch, and `F-AC9-REHEARSE` (`0` DOM nodes in Rehearse, clean remount in Arrange).
   - Extended `web/src/editor/__tests__/editorShell.test.ts` with integration tests for `F-AC8-HYDRATE`, `F-AC8-SWITCH` (`0` extra `engraver.render` calls), `F-AC8-FAIL` (fail-closed draft/drawer preservation), and `F-AC8-JUMP` (`.is-selected` + canvas focus).
5. **`WRP-05` — Rebuilt WASM/Vite Bundle & Offline Playwright E2E:**
   - Rebuilt `web/public/jiwa-core.wasm` from merged Wave 2 `cmd/jiwa-wasm` and built `web/dist` via `npm --prefix web run build`.
   - Created `web/e2e/rule-packs-and-header.spec.ts` wrapped in `test.describe("Rule Packs & Linter Rail", ...)` certifying offline `1440x900` pack switching, fail-closed custom JSON, tight-soprano tessitura halos, click-to-jump selection, Rehearse airgap (`0` children, `0` halos, `0` hairlines), and zero console/page/network errors.

---

## Verification Matrix (`WRP-06`)

| Gate | Command | Result |
| :--- | :--- | :--- |
| Domain LOC Ratchet | `wc -l web/src/editor/domain/{editorSession,rulePackPolicy}.ts` | `editorSession.ts`: **481** (`<= 490`), `rulePackPolicy.ts`: **158** (`<= 180`) |
| Go Core + CLI + WASM Race | `go test -race -count=1 ./pkg/core/... ./cmd/...` | **PASS** (11/11 packages) |
| Ontology Conformance | `bizwf ontology check --json` | **PASS** (`status: "ok"`, `checked_files: 185`, `diagnostics: null`) |
| Web Typecheck | `npm --prefix web run typecheck` | **PASS** (0 errors) |
| Web Unit, Purity & Parity | `npm --prefix web run test` | **PASS** (44/44 files, 351/351 tests, incl. `gate2Parity.test.ts`, `valueObjects.test.ts`, `domainPurity.test.ts`) |
| Offline Playwright E2E | `npm --prefix web run test:e2e -- e2e/ac01-abide-with-me.spec.ts e2e/ac12-linter-overlay.spec.ts e2e/rule-packs-and-header.spec.ts` | **PASS** (3/3 passed in 2.4s) |
| Goal Oracle | `./scripts/goal-rule-packs-oracle.sh` | **6/7** (`BIZWF_ORACLE_METRIC=85.71`; only Check 7 `check:e2e-musescore-score-header-and-tempo` pending Epic 2) |
| Protected Paths Audit | `git diff --name-only main...HEAD -- pkg/core/score web/src/engraver ...` | **PASS** (0 edits outside exclusive write scope) |

---

## Files Modified / Created

- `web/src/contracts/lint.ts`
- `web/src/contracts/ports.ts`
- `web/src/contracts/index.ts`
- `web/src/core-client/types.ts`
- `web/src/core-client/wasmClient.ts`
- `web/src/core-client/__tests__/wasmClient.test.ts`
- `web/src/editor/domain/ports.ts`
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/rulePackPolicy.ts` *(new)*
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/domain/__tests__/valueObjects.test.ts`
- `web/src/editor/adapters/choralLinterRailView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/__tests__/fakes.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/src/main.ts`
- `web/src/styles/editor.css`
- `web/e2e/rule-packs-and-header.spec.ts` *(new)*
- `docs/epics/pluggable-ensemble-rule-packs/domains/web-rule-pack-editor-ui/06-software.md` *(updated)*
