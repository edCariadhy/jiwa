# 06. Software Implementation — `web-editor-import`

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1, Wave 3)  
> **Bounded Domain:** `web-editor-import` (`web_editor` in `docs/ontology.cue`)  
> **Upstream Contracts:** `05a-trd-ii.md`, `05b-tasks.md`, `03c-test-fixtures.md` (`FX-8.*`–`FX-12.*`), `docs/ontology.cue`  
> **Status:** Complete — ready for Tier 2 Tech Lead review

---

## Summary of Changes

Implemented `WEI-1` through `WEI-5` strictly within the declared exclusive write scope (`web/src/editor/**` and `web/e2e/ac21-mxl-import.spec.ts`), following TDD Red-Green-Refactor:

1. **`WEI-1` — Pure `ImportFilePolicy`, `IsValidImportFileSpec` & ISP Port Updates**
   - Added [importFilePolicy.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/domain/importFilePolicy.ts) (`95` LOC, zero DOM/browser imports) with `MAX_MXL_IMPORT_BYTES` (`16 MiB`), `MAX_TEXT_IMPORT_BYTES` (`32 MiB`), `MUSICXML_FILE_ACCEPT`, `JIWA_JSON_FILE_ACCEPT`, `ImportFileRejectedError`, rich Value Object `ImportFileDescriptor`, and policy `ImportFilePolicy`.
   - Added `IsValidImportFileSpec` extending `BaseSpec<ImportFileMetadata>` in [specifications.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/domain/specifications.ts) (`147` LOC).
   - Updated [ports.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/domain/ports.ts) (`148` LOC): exported `type PickedBinaryFile`, widened `ScoreInteropPort.importMusicXml(rawXml: string | Uint8Array)`, and replaced `pickTextFile` with `pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>`. Exact count remains **`15` `export interface` declarations**, each **`<= 4` methods**.
   - Extended [valueObjects.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/domain/__tests__/valueObjects.test.ts) with `FX-8.1` boundary tests.

2. **`WEI-2` — Independent Banner Dismissal & Warning Transitions**
   - Added `{ readonly type: "DismissWarnings" }` to `EditorAction` in [actions.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/domain/actions.ts) (`163` LOC).
   - Updated [editorSession.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/domain/editorSession.ts) (`466` LOC, strictly `<= 500`): `DismissError` preserves `warnings`, `DismissWarnings` preserves `errorBanner`/`overflowActive`, `handleBootSucceeded` resets `warnings: []`, and `handleDispatchSucceeded` replaces `warnings` only on `"load"` or `"preset"` origins (preserving unread import warnings across edits).
   - Extended [editorSession.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/domain/__tests__/editorSession.test.ts) covering `FX-9.4`–`FX-9.7`, preset reset, and edit preservation.

3. **`WEI-3` — Hardened `BrowserFileAdapter`, Split Banners & Selectors**
   - Updated [browserFileAdapter.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/browserFileAdapter.ts) with single-settlement `pickBinaryFile`, listener/timer cleanup, `cancel` + `300ms` `window.focus` cancel fallback, pre-read metadata validation before `file.arrayBuffer()`, and raw `Uint8Array` resolution.
   - Simplified [importErrorBannerView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/importErrorBannerView.ts) to render only `snap.errorBanner` (`role="alert"`, `data-testid="import-error-banner"`).
   - Added [importWarningBannerView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/importWarningBannerView.ts) rendering only `snap.warnings` (`role="status"`, `aria-live="polite"`, `data-testid="import-warning-banner"`, amber `tokens.css` variables, `data-testid="dismiss-warnings-btn"`).
   - Updated [chromeHeaderView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/chromeHeaderView.ts) (`"Import .musicxml / .mxl…"`, `data-testid="import-musicxml-btn"`) and [emptyPresetView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/emptyPresetView.ts) (`"Import .musicxml / .mxl"`, `data-testid="empty-import-musicxml-btn"`).
   - Added [browserFileAdapter.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/__tests__/browserFileAdapter.test.ts) (`FX-8.2`–`FX-8.6`) and extended [chromeViews.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/__tests__/chromeViews.test.ts) (`FX-9.1`–`FX-9.3`, copy/selectors).

4. **`WEI-4` — `EditorShell` Binary Wiring, Fatal UTF-8 & Render Guards**
   - Updated [editorShell.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/editorShell.ts): mounted `ImportWarningBannerView` immediately after `ImportErrorBannerView`, extracted flat helpers (`handlePickedJson`, `handlePickedMusicXml`, `dispatchFileError`), decoded `.jiwa.json` via `new TextDecoder("utf-8", { fatal: true })`, passed raw `Uint8Array` directly into `coreInterop.importMusicXml(f.bytes)`, guarded async callbacks with `this.disposed`, and wrapped `engraver.render(...)` in `try/catch` routing exceptions to `DispatchFailed`.
   - Enhanced [fakes.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/__tests__/fakes.ts) and extended [editorShell.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/__tests__/editorShell.test.ts) covering raw binary `.mxl` wiring, picker rejection, invalid UTF-8 JSON (`FX-8.7`), and engraver throws (`FX-9.8`).

5. **`WEI-5` — Offline Playwright E2E (`ac21-mxl-import.spec.ts`)**
   - Added [ac21-mxl-import.spec.ts](file:///home/edcariadhy/projects/jiwa/web/e2e/ac21-mxl-import.spec.ts) verifying `FX-10.1` (`bach-bwv1.6.mxl` via menu), `FX-10.2` (`mozart-k155-mvt1.mxl` via menu + warning dismissal), `FX-10.3` (`mozart-k155-mvt1.mxl` via empty-state button), `FX-10.4` (corrupt, `0 B`, and `16 MiB + 1 B` `.mxl` preserving active score), and `FX-10.5` (`accept` attribute tokens).

---

## Verification Evidence

| Gate / Oracle | Result |
| :--- | :--- |
| `bizwf ontology check` | `OK ontology check passed (128 files checked)` |
| Frozen-file diff check | Clean (0 changes to `docs/ontology.cue`, `testdata/corpus`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `pkg/core/score/span.go`) |
| `cd web && npm run typecheck` | Pass (`0` errors) |
| `cd web && npx vitest run src/editor/` | Pass (`10` test files, `40` tests, `0` errors) |
| `cd web && npm test` | Pass (`30/30` test files, `132/132` tests, `0` unhandled errors, exit `0`) after `clearGoRuntimeTimeouts` teardown fix in `wasm-bridge` |
| `cd web && npm run build` | Pass (`509ms`); `web/dist/assets/index-DgbbBQua.js` embeds runtime versioned WASM/exec hashes matching `sha256sum` |
| `cd web && npx playwright test e2e/ac21-mxl-import.spec.ts e2e/ac12-save-load.spec.ts` | Pass (`3/3` tests in `13.8s`: `ac12` `1.8s`, `ac21` menu/negatives `7.1s`, `ac21` empty-state `4.0s`, zero console/page errors) |
| Local preview `JIWA_PAGES_URL=http://127.0.0.1:4173 ./scripts/goal-verify.sh` | `VERIFY_GH_PAGES_OK url=http://127.0.0.1:4173 notes=83 smoke_notes=83` |
| Local preview `JIWA_PAGES_URL=http://127.0.0.1:4173 ./scripts/goal-corpus-oracle.sh` | `BIZWF_ORACLE_METRIC=20.83` (`scores=4/16`, `pillars=1/8`), `pillar:mxl-web` **PASS** (absent from `[FAIL]` lines) |
| Pure domain LOC & ISP checks | `importFilePolicy.ts` `95`, `editorSession.ts` `466`, `ports.ts` `148` (`15` interfaces, `<= 4` methods each), `specifications.ts` `147`, `actions.ts` `163` |

---

## Non-Blocking Notes for Tech Lead Review

1. **Shared-working-tree commit (`b56fba9`):** All three domain SWE agents were launched concurrently in `/home/edcariadhy/projects/jiwa` rather than isolated git worktrees; when `wasm-bridge` executed `bizwf handoff`, commit `b56fba9` (`epic/mxl-container-web-import/05-wasm-bridge-impl`) already captured our `web/src/editor/**` and `web/e2e/ac21-mxl-import.spec.ts` changes. All `web-editor-import` files are intact and verified.
2. **CI self-heal attempt 1/3 (PR #17, run `51880217496`):** The `build` job failed with exit code `1` solely due to 3 uncaught `Error: Go program has already exited` timer callbacks in `web/src/core-client/__tests__/gate2Parity.test.ts` (Go's `wasm_exec.js` does not clear `_scheduledTimeouts` when `runtime.wasmExit` sets `exited = true`). The fix (`clearGoRuntimeTimeouts` in `web/src/core-client/wasmLoader.ts`, unit-tested in `wasmClient.test.ts`, and wired in `gate2Parity.test.ts` with `pendingTimeouts() === 0` assertions) is now in place; `cd web && npm run typecheck && npm test && npm run build` exits `0` (`30/30` files, `132/132` tests, `0` errors).
3. **Cache-busting grep shape:** `vite build` minifies `appendVersionQuery("./jiwa-core.wasm", hash)` to `rt("./jiwa-core.wasm","8c1f89edf9b7")` rather than a literal `jiwa-core.wasm?v=8c1f89edf9b7` substring, so the literal regex in `05b-tasks.md` does not match the minified bundle even though the runtime URL resolves to `./jiwa-core.wasm?v=8c1f89edf9b7` (verified matching `sha256sum web/public/jiwa-core.wasm`).
