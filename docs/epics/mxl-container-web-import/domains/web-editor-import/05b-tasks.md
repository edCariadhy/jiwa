# 05b. Implementation Tasks & Verification DAG (`web-editor-import`)

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1, Wave 3)  
> **Bounded Domain:** `web-editor-import` (`web_editor` in `docs/ontology.cue`)  
> **Upstream Contracts:** `05a-trd-ii.md`, `04a-trd-i-c4.md` (Section 5.4), `02b-epic-prd.md` (Decisions 2, 3, 6), `03c-test-fixtures.md` (`FX-8.*`–`FX-12.*`), `docs/ontology.cue`  
> **Exclusive Write Scope:** `web/src/editor/**`, `web/e2e/ac21-mxl-import.spec.ts`  
> **Forbidden Paths:** `web/src/contracts/**`, `web/src/core-client/**`, `web/public/jiwa-core.wasm`, `pkg/core/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`  
> **Wave Prerequisite:** Wave 2 (`wasm-bridge`) landed (`ScoreCorePort.importMusicXml` accepts `string` or `Uint8Array` and rebuilt `web/public/jiwa-core.wasm` is present).

---

## Dependency Overview (Topological Order)

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`WEI-1`** | Pure `ImportFilePolicy`, `IsValidImportFileSpec` & ISP Port Update | `[]` | `AC-8` (`FX-8.1`) |
| **`WEI-2`** | Independent Banner Dismissal & Warning Transitions in `EditorSession` | `["WEI-1"]` | `AC-9` (`FX-9.4`–`FX-9.7`) |
| **`WEI-3`** | Hardened `BrowserFileAdapter`, Split Banner Views & Copy Selectors | `["WEI-1", "WEI-2"]` | `AC-8` (`FX-8.2`–`FX-8.6`), `AC-9` (`FX-9.1`–`FX-9.3`) |
| **`WEI-4`** | `EditorShell` Binary Wiring, Fatal UTF-8 & Render Error Guards | `["WEI-2", "WEI-3"]` | `AC-8` (`FX-8.7`), `AC-9` (`FX-9.8`) |
| **`WEI-5`** | Offline Playwright E2E (`ac21-mxl-import.spec.ts`) & Local Preview Oracle Gate | `["WEI-4"]` | `AC-10`, `AC-11`, `AC-12` (`FX-10.*`–`FX-12.*`) |

---

## Detailed Task Specifications

### `WEI-1` — Pure `ImportFilePolicy`, `IsValidImportFileSpec` & ISP Port Update

- **deps:** `[]` *(requires Wave 2 widened `ScoreCorePort.importMusicXml` in `web/src/contracts/ports.ts`)*
- **blast_radius:**
  - `web/src/editor/domain/importFilePolicy.ts` (new)
  - `web/src/editor/domain/specifications.ts`
  - `web/src/editor/domain/ports.ts`
  - `web/src/editor/domain/__tests__/valueObjects.test.ts`
  - `web/src/editor/__tests__/fakes.ts`
- **Implementation Notes:**
  - Create `web/src/editor/domain/importFilePolicy.ts` with zero DOM/browser imports:
    - Constants: `MAX_MXL_IMPORT_BYTES = 16 * 1024 * 1024`, `MAX_TEXT_IMPORT_BYTES = 32 * 1024 * 1024`, `MUSICXML_FILE_ACCEPT = ".mxl,.musicxml,.xml,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml,application/xml,text/xml"`, `JIWA_JSON_FILE_ACCEPT = ".json,.jiwa.json"`.
    - Rich Value Object `ImportFileDescriptor` with `fromMetadata`, `kind()`, `maxBytes()`, `isEmpty()`, `exceedsLimit()`, and `toRejectionError()`.
    - `ImportFilePolicy` with `validateMetadata` (returning `{ ok: true, descriptor }` or `{ ok: false, error }` with `code: "ErrUnsupportedMusicXML"`) and `toDomainError(err, fallbackCode)`.
    - `ImportFileRejectedError extends Error` holding `readonly domainError: DomainError`.
  - Add `IsValidImportFileSpec extends BaseSpec<ImportFileMetadata>` to `web/src/editor/domain/specifications.ts`.
  - Update `web/src/editor/domain/ports.ts`:
    - Widen `ScoreInteropPort.importMusicXml(rawXml: string | Uint8Array)`.
    - Add `export type PickedBinaryFile = { readonly name: string; readonly size: number; readonly bytes: Uint8Array };` (MUST use `export type`, NOT `export interface`, so the static 15-interface check stays exact).
    - Replace `pickTextFile` with `pickBinaryFile(accept: string): Promise<PickedBinaryFile | null>` on `BrowserFilePort` (stays at 4 methods).
  - Update `web/src/editor/__tests__/fakes.ts` (`FakeScoreCore.importMusicXml` accepts `string | Uint8Array`; `FakeFiles.pickBinaryFile` replaces `pickTextFile`) so `tsc --noEmit` stays green.
  - Extend `web/src/editor/domain/__tests__/valueObjects.test.ts` with pure unit tests for `ImportFileDescriptor`, `ImportFilePolicy`, and `IsValidImportFileSpec` (0 B, exact `16 MiB` vs `16 MiB + 1 B` `.mxl`, exact `32 MiB` vs `32 MiB + 1 B` `.musicxml`/`.xml`, case-insensitive `.MXL`). Keep the existing 15-interface ISP and structural assignability checks intact.
- **oracle:**
  ```bash
  bizwf ontology check && (cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts)
  ```
- **done_when:**
  - `bizwf ontology check` exits `0`.
  - `valueObjects.test.ts` passes with exactly `15` interfaces in `ports.ts`, every interface `<= 4` methods, and structural assignability `const _int: ScoreInteropPort = core` passing.
  - `domainPurity.test.ts` passes with `importFilePolicy.ts` free of DOM/browser globals and `<= 500` LOC.

---

### `WEI-2` — Independent Banner Dismissal & Warning Transitions in `EditorSession`

- **deps:** `["WEI-1"]`
- **blast_radius:**
  - `web/src/editor/domain/actions.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
- **Implementation Notes:**
  - Add `| { readonly type: "DismissWarnings" }` to `EditorAction` in `web/src/editor/domain/actions.ts`.
  - Update `web/src/editor/domain/editorSession.ts` (staying strictly `<= 500` LOC; currently 463 LOC):
    - `case "DismissError":` clear `errorBanner: null` and `overflowActive: false` while leaving `warnings` untouched.
    - `case "DismissWarnings":` clear `warnings: []` while leaving `errorBanner` and `overflowActive` untouched.
    - `handleBootSucceeded`: set `errorBanner: null` and `warnings: []`.
    - `handleDispatchSucceeded`: set `warnings: action.origin === "load" || action.origin === "preset" ? (action.warnings ?? []) : next.warnings`, and clear `errorBanner: null` and `overflowActive: false`.
  - Add unit tests to `web/src/editor/domain/__tests__/editorSession.test.ts` covering `FX-9.4` (`DismissError` preserves `warnings`), `FX-9.5` (`DismissWarnings` preserves `errorBanner`), `FX-9.6` (`DispatchSucceeded` with `origin: "load"` clears `errorBanner` and replaces `warnings`), `FX-9.7` (`BootSucceeded` clears `warnings`), preset reset clearing `warnings`, and edit preserving `warnings`.
- **oracle:**
  ```bash
  (cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/editorSession.test.ts src/editor/domain/__tests__/domainPurity.test.ts)
  ```
- **done_when:**
  - All `editorSession.test.ts` cases (existing + `FX-9.4`–`FX-9.7`) pass.
  - `domainPurity.test.ts` passes with `web/src/editor/domain/editorSession.ts <= 500` LOC.

---

### `WEI-3` — Hardened `BrowserFileAdapter`, Split Banner Views & Copy Selectors

- **deps:** `["WEI-1", "WEI-2"]`
- **blast_radius:**
  - `web/src/editor/adapters/browserFileAdapter.ts`
  - `web/src/editor/adapters/importErrorBannerView.ts`
  - `web/src/editor/adapters/importWarningBannerView.ts` (new)
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/emptyPresetView.ts`
  - `web/src/editor/adapters/__tests__/browserFileAdapter.test.ts` (new)
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- **Implementation Notes:**
  - Update `BrowserFileAdapter.pickBinaryFile(accept)` in `web/src/editor/adapters/browserFileAdapter.ts`:
    - Single `settled` guard + cleanup helper removing `change`, `cancel`, and `window.focus` listeners and clearing any `300ms` timeout.
    - Validate `{ name: file.name, size: file.size }` via `ImportFilePolicy.validateMetadata` **before** calling `file.arrayBuffer()`; reject with `new ImportFileRejectedError(verdict.error)` on failure.
    - Resolve `{ name: file.name, size: file.size, bytes: new Uint8Array(await file.arrayBuffer()) }` on success with zero UTF-8 decoding.
    - Resolve `null` on `cancel` event or `300ms` `window.focus` fallback when no file is selected.
  - Update `web/src/editor/adapters/importErrorBannerView.ts`:
    - Render ONLY `snap.errorBanner` (`this.root.hidden = !snap.errorBanner; this.textEl.textContent = snap.errorBanner ?? "";`). Keep `data-testid="import-error-banner"` and `role="alert"`.
  - Create `web/src/editor/adapters/importWarningBannerView.ts`:
    - `className = "jiwa-warning-banner"`, `data-testid="import-warning-banner"`, `role="status"`, `aria-live="polite"`, amber `tokens.css` variables (`var(--lint-amber-bg)`, `var(--lint-amber)`, `var(--text-primary)`).
    - Render ONLY `snap.warnings`: `hidden = snap.warnings.length === 0`; text `Imported with ${n} MusicXML warning(s): ${firstMessage}`; dismiss button `data-testid="dismiss-warnings-btn"` dispatching `{ type: "DismissWarnings" }`.
  - Update `web/src/editor/adapters/chromeHeaderView.ts`:
    - Label `"Import .musicxml / .mxl…"` with `item.dataset.testid = "import-musicxml-btn"`.
  - Update `web/src/editor/adapters/emptyPresetView.ts`:
    - Label `"Import .musicxml / .mxl"` with `b.dataset.testid = "empty-import-musicxml-btn"`.
  - Create `web/src/editor/adapters/__tests__/browserFileAdapter.test.ts` (jsdom) covering `FX-8.2` (exact binary bytes `[0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]`), `FX-8.3` (`cancel` -> `null`), `FX-8.4` (`window.focus` `300ms` fallback -> `null` with fake timers), `FX-8.5` (`0 B` rejects with `arrayBuffer` spy call count `0`), and `FX-8.6` (`16 MiB + 1 B` `.mxl` and `32 MiB + 1 B` `.musicxml` reject with `arrayBuffer` spy call count `0`).
  - Extend `web/src/editor/adapters/__tests__/chromeViews.test.ts` covering `FX-9.1`–`FX-9.3` (error vs. warning banner visibility, `role="alert"` vs `role="status"`, dismiss button dispatching `DismissWarnings`) and header/empty-state `data-testid`s and labels.
- **oracle:**
  ```bash
  (cd web && npx tsc --noEmit && npx vitest run src/editor/adapters/__tests__/browserFileAdapter.test.ts src/editor/adapters/__tests__/chromeViews.test.ts src/editor/adapters/__tests__/viewportAndFile.test.ts)
  ```
- **done_when:**
  - All `FX-8.2`–`FX-8.6` and `FX-9.1`–`FX-9.3` Vitest assertions pass with zero jsdom warnings or leaked timers.
  - `ChromeHeaderView` still has `<= 6` top-level `.jiwa-header-control` groups.

---

### `WEI-4` — `EditorShell` Binary Wiring, Fatal UTF-8 & Render Error Guards

- **deps:** `["WEI-2", "WEI-3"]`
- **blast_radius:**
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/editor/__tests__/fakes.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **Implementation Notes:**
  - Update `web/src/editor/adapters/editorShell.ts`:
    - Instantiate `this.warningBanner = new ImportWarningBannerView(dispatch)`, mount it immediately after `this.banner.root` in `app.append(...)`, and call `this.warningBanner.render(snap)` in `renderViews(snap)`.
    - Update `PickAndLoadJson`: call `this.deps.files.pickBinaryFile(JIWA_JSON_FILE_ACCEPT)`, guard `if (!f || this.disposed) return;`, decode with `new TextDecoder("utf-8", { fatal: true }).decode(f.bytes)`, pass to `corePersist.loadJson`, and catch decode/picker failures into `DispatchFailed` via `ImportFilePolicy.toDomainError(err, "ErrInvalidScore")`.
    - Update `PickAndImportMusicXml`: call `this.deps.files.pickBinaryFile(MUSICXML_FILE_ACCEPT)`, guard `if (!f || this.disposed) return;`, pass `f.bytes` directly to `this.deps.coreInterop.importMusicXml(f.bytes)`, forward `res.warnings` to `handleCoreResult("load", res, res.warnings)`, and catch picker rejections into `DispatchFailed` via `ImportFilePolicy.toDomainError(err, "ErrUnsupportedMusicXML")`.
    - Wrap `this.deps.engraver.render(...)` in `executeRender` with `try/catch`, dispatching `{ type: "DispatchFailed", error: { code: "ErrInvalidScore", message } }` and returning early on throw (zero uncaught `pageerror`, zero render retry loop).
    - Extract small private helpers (`handlePickedJson`, `handlePickedMusicXml`, `dispatchFileError`) so every method remains flat (`nesting <= 3`, `<= 50` LOC).
  - Enhance `web/src/editor/__tests__/fakes.ts` (`FakeFiles` programmable `nextPick` / `nextPickError`, `FakeScoreCore` capturing last `importMusicXml` raw input + configurable warnings, `FakeEngraver.throwOnRender`).
  - Extend `web/src/editor/__tests__/editorShell.test.ts` covering:
    - Binary `.mxl` upload passing raw `Uint8Array` bytes untouched into `coreInterop.importMusicXml` and rendering `import-warning-banner` while keeping `import-error-banner` hidden.
    - Picker rejection (`ImportFileRejectedError`) surfacing in `import-error-banner` with zero unhandled Promise rejection and active score preserved.
    - Invalid UTF-8 bytes in `PickAndLoadJson` dispatching `DispatchFailed` (`FX-8.7`).
    - `FakeEngraver` throwing during `executeRender` caught cleanly into `import-error-banner` (`FX-9.8`).
- **oracle:**
  ```bash
  (cd web && npx tsc --noEmit && npx vitest run src/editor/)
  ```
- **done_when:**
  - Full `web/src/editor/` Vitest suite passes with zero errors or unhandled rejections.
  - `EditorShell` mounts both `import-error-banner` and `import-warning-banner` and catches both picker and engraver failures cleanly.

---

### `WEI-5` — Offline Playwright E2E (`ac21-mxl-import.spec.ts`) & Local Preview Oracle Gate

- **deps:** `["WEI-4"]` *(requires Wave 2 rebuilt `web/public/jiwa-core.wasm`)*
- **blast_radius:**
  - `web/e2e/ac21-mxl-import.spec.ts` (new)
- **Implementation Notes:**
  - Create `web/e2e/ac21-mxl-import.spec.ts` reusing `attachOfflineGuard` / `bootEditorOffline` from `web/e2e/helpers/offlineHarness.ts` and real corpus files from `testdata/corpus/`:
    - **`FX-10.1` (`bach-bwv1.6.mxl` via menu):** Boot -> `New: Single Melody` -> click `jiwa ▾` -> click `data-testid="import-musicxml-btn"` -> upload `testdata/corpus/choral/bach-bwv1.6.mxl` -> assert `>= 20` `.jiwa-page svg g.note` with positive `boundingBox` (`width > 0 && height > 0`) in `< 4,000 ms`, `import-error-banner` hidden, `import-warning-banner` hidden, `0` console/page errors.
    - **`FX-10.2` (`mozart-k155-mvt1.mxl` via menu):** Reset to `New: Single Melody` -> upload `testdata/corpus/chamber/mozart-k155-mvt1.mxl` -> assert `>= 20` valid `g.note` elements in `< 4,000 ms`, `import-error-banner` hidden, `import-warning-banner` visible, click `data-testid="dismiss-warnings-btn"` -> `import-warning-banner` hidden, `0` console/page errors.
    - **`FX-10.3` (`mozart-k155-mvt1.mxl` via empty-state button):** Boot to empty preset picker (`/?audio=synth`) -> click `data-testid="empty-import-musicxml-btn"` -> upload `testdata/corpus/chamber/mozart-k155-mvt1.mxl` -> assert `>= 20` valid `g.note` elements in `< 4,000 ms`, `import-error-banner` hidden, `import-warning-banner` visible, `0` console/page errors.
    - **`FX-10.4` (negative corrupt, empty, and oversized `.mxl`):** With `bach-bwv1.6.mxl` active, upload (a) `Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00])`, (b) `Buffer.alloc(0)` (`0 B`), and (c) `16 MiB + 1 B` (`Buffer.alloc(16 * 1024 * 1024 + 1)` with `PK\x03\x04` prefix) -> assert `import-error-banner` visible for each, active `bach` `g.note` count remains `>= 20`, and `0` uncaught `pageerror` or console errors.
    - **`FX-10.5` (`accept` attribute):** Inspect `chooser.element().getAttribute("accept")` and assert it includes `.mxl`, `.musicxml`, `.xml`, `application/vnd.recordare.musicxml`, `application/vnd.recordare.musicxml+xml`, `application/xml`, and `text/xml`.
  - Run full Web UI verification, cache-busted Vite build (`FX-11`), regression E2E (`ac12-save-load.spec.ts`), ontology check, frozen-file immutability check, and local `vite preview` verification against `./scripts/goal-verify.sh` and `./scripts/goal-corpus-oracle.sh` (`FX-12`).
- **oracle:**
  ```bash
  bizwf ontology check && \
  test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh pkg/core/score/span.go)" && \
  (cd web && npm run typecheck && npm test && npm run build) && \
  grep -rnE 'jiwa-core\.wasm\?v=[0-9a-f]{8,}' web/dist/ && \
  (cd web && npx playwright test e2e/ac21-mxl-import.spec.ts e2e/ac12-save-load.spec.ts) && \
  bash -c '
    (cd web && npx vite preview --host 127.0.0.1 --port 4173 >/tmp/jiwa-preview-wei5.log 2>&1) &
    PID=$!
    trap "kill $PID 2>/dev/null || true" EXIT
    for i in $(seq 1 20); do curl -sf http://127.0.0.1:4173/ >/dev/null && break; sleep 0.5; done
    JIWA_PAGES_URL=http://127.0.0.1:4173 ./scripts/goal-verify.sh
    OUT="$(JIWA_PAGES_URL=http://127.0.0.1:4173 ./scripts/goal-corpus-oracle.sh || true)"
    echo "$OUT"
    echo "$OUT" | grep -q "BIZWF_ORACLE_METRIC="
    ! echo "$OUT" | grep -q "\[FAIL\] pillar:mxl-web"
  '
  ```
- **done_when:**
  - `web/e2e/ac21-mxl-import.spec.ts` and `web/e2e/ac12-save-load.spec.ts` pass 100% offline with zero console/page errors.
  - `npm run typecheck && npm test && npm run build` passes and `web/dist/` contains `jiwa-core.wasm?v=<sha256>`.
  - Local preview passes `./scripts/goal-verify.sh` (`VERIFY_GH_PAGES_OK`) and `./scripts/goal-corpus-oracle.sh` reports `pillar:mxl-web` passing and `BIZWF_ORACLE_METRIC > 4.17`.
  - Zero frozen files or out-of-domain paths were modified.
