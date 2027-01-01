# 06. Software Implementation — `web-code-split-lazy-studio`

> **Epic:** `code-split-entry-bundle-and-lazy-studio-chunks` (`jiwa` — Vertical Epic 2 of 4)  
> **Domain:** `web-code-split-lazy-studio`  
> **Status:** Complete & verified (ready for Tech Lead review)

## Summary

Split the monolithic `jiwa` frontend entry bundle into an acyclic 10-chunk DAG, keeping cold boot strictly limited to `{index, contracts, editor-domain, engraver, playback}` with zero static imports to studio/agent/timbre/share-stem/modals chunks. Shrunk entry chunk `index-Dov6OrLi.js` from ~514 KB to **95,033 B raw (~92.8 KiB) / 26,276 B gzip-9 (~25.7 KiB)** — well inside the 160 KB raw / 60 KB gzip budget — and advanced `./scripts/goal-fast-boot-secular-demo-oracle.sh` to **`4/7` (`BIZWF_ORACLE_METRIC=57.14`)**.

## Changed Files (Strict Blast Radius — 12 Files)

| Task | File | Change |
| :--- | :--- | :--- |
| `CSL-01` | `web/vite.config.ts` | Replaced `manualChunks: undefined` with priority 10-chunk `classifyManualChunk(rawId)` (normalizes `\`, never returns `"index"`). |
| `CSL-01` | `web/src/core-client/wasmMcpClient.ts` | Replaced module-scope `const UTF8_ENCODER = new TextEncoder()` with lazy `getUtf8Encoder()` for tree-shaking purity. |
| `CSL-02` | `web/src/playback/liveRuntime.ts` *(new)* | Lean live playback runtime with zero static `stemExporter`/`naturalStemRenderer` imports, `createStudioLoaderOfflineResolver`, `createLiveWebAudioPlayerCore`, and single-flight unpoisoned `loadStemExporter()` routing dynamically on live `player.getQualityMode()`. |
| `CSL-02` | `web/src/playback/index.ts` | Re-exports `createStudioLoaderOfflineResolver` and delegates player core wiring to `liveRuntime.ts` while keeping all existing barrel exports intact. |
| `CSL-03` | `web/src/editor/adapters/lazyAgentBridgeAdapter.ts` *(new)* | Ontology-safe `LazyAgentBridgeAdapter` (zero `core-client` imports; 193 LOC) implementing `AgentBridgePort` with DIP-injected `loadMcpBridge`, typed pre-load `AgentErrorVO` (`ErrBridgeNotReady`, `ErrBridgeLoadFailed`), dual `AbortSignal` checks (`ErrByokAborted`), and mid-flight `dispose()` cleanup. |
| `CSL-04` | `web/src/editor/adapters/arrangeRightInspectorView.ts` | Decoupled from `timbrePanelView.ts` via structural `DockableTimbrePanel`, optional `timbrePanel` & `floatingAnchor`, and `attachTimbrePanel()` for bidirectional `ac27` docking. |
| `CSL-04` | `web/src/editor/adapters/lazyStudioPanels.ts` *(new)* | 7-slot coordinator (482 LOC, `<= 500` LOC ceiling, zero static imports of the 14 lazy views) with `SingleFlightSlot<T>` (rising-edge anti-retry-storm), frozen `DeferredFocusIntent`, comment anchors (zero wrapper `<div>`s), lazy `pbQuality` sync/unsubscribe, co-loaded `HeroAuditionCadence` & `StemExportTarget`, and `whenSettled()`. |
| `CSL-05` | `web/src/main.ts` | Switched to direct `./core-client/wasmClient` + `./playback/liveRuntime` imports and DIP-injected `LazyAgentBridgeAdapter`. |
| `CSL-05` | `web/src/editor/adapters/editorShell.ts` | Stripped all 14 lazy view imports and unconditional `onCanvasTokenView` await; wired `LazyStudioPanels`, comment anchors, proactive Agent warming, async `ValidateAgentReply` guard, dual sync/async `StemExportPort`, and `whenPanelsSettled()`. |
| `CSL-06` | `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` *(new)* | Deterministic `createDeferred<T>()` test suite covering `T1`–`T8` (single-flight, mid-flight dispose, anti-retry-storm, bidirectional `ac27` docking, anchor order + deferred focus, `LazyAgentBridgeAdapter` + proactive warming, lazy `StemExportPort` + `liveRuntime` routing, and `#s=` zero-lazy-load invariant). |
| `CSL-06` | `web/src/editor/__tests__/editorShell.test.ts` | Added `await shell.whenPanelsSettled()` after lazy triggers and updated pre-trigger assertions for deferred `share-sheet`, `timbre-panel`, `playback-quality-select`, and `hero-screen`. |
| `CSL-06` | `web/src/editor/timbre.test.ts` | Added `await shell.whenPanelsSettled()` after `ToggleTimbrePanel` in `TU4-04`. |

## Bundle & Cold-Closure Metrics (`vite build`)

- **Total JS chunks:** `10` (0 Rollup circular warnings, built in `664ms`)
- **Entry chunk:** `index-Dov6OrLi.js` — **`95,033 B` raw / `26,276 B` gzip-9** (`<= 163,840 B` raw / `<= 61,440 B` gzip-9)
- **Cold static closure:** `contracts-Dxs0WMDF.js`, `editor-domain-DRnx5RRg.js`, `engraver-CEKafu4g.js`, `index-Dov6OrLi.js`, `playback-BkQml_ZD.js` (**0** lazy chunks)
- **Lazy chunks:**
  - `timbre-xe3G-dff.js` (`10.77 kB` / `2.97 kB` gzip)
  - `modals-kYTNxH5e.js` (`20.13 kB` / `5.74 kB` gzip)
  - `share-stem-BCTFb7cF.js` (`23.82 kB` / `8.46 kB` gzip)
  - `agent-CDi8NZ95.js` (`25.49 kB` / `8.50 kB` gzip)
  - `arrange-DzpB58cW.js` (`42.66 kB` / `10.73 kB` gzip)
- **Legacy demo leak check:** 0 `"Abide With Me"` + `"W. H. Monk"` pairs in `web/dist/assets/*.js`.

## Verification Evidence

- **Go Core (`go test -race -count=1 ./pkg/core/...`):** PASS (all 9 packages)
- **TypeScript (`npm --prefix web run typecheck`):** PASS (0 errors)
- **Unit & Parity Tests (`npm --prefix web run test`):** PASS (`59 / 59` test files, `481 / 481` tests including `gate2Parity.test.ts` and `lazyStudioPanels.test.ts`)
- **Ontology Check (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":212,"diagnostics":null}`
- **ISP Ratchet (`web/src/editor/domain/ports.ts`):** Exact `15` `export interface` blocks; `git diff --exit-code` clean across all frozen/protected paths (including restored `web/public/jiwa-core.wasm`)
- **Goal Oracle (`./scripts/goal-fast-boot-secular-demo-oracle.sh`):** `BIZWF_ORACLE_METRIC=57.14`, `checks=4/7` — all Epic 1 & 2 checks PASS (`go-core-zero-regression`, `secular-ode-to-joy-demo-asset`, `entry-js-bundle-budget-and-code-splitting`, `web-typecheck-and-unit-tests`); remaining 3 failures belong to Epics 3 & 4 (`wasm-cache-and-progressive-boot`, `e2e-auto-loaded-secular-demo-and-lazy-chunks`, `e2e-dual-viewport-desktop-and-mobile-parity`).

## Non-Blocking Notes

- `lazyStudioPanels.ts` is `482` LOC (under the `500` LOC ceiling). Future additions to lazy slots should extract `createDefaultLoaders` into a separate helper file to retain headroom.
- Oracle Check 1 regenerates `web/public/jiwa-core.wasm` during verification; restored cleanly via `git checkout -- web/public/jiwa-core.wasm`.
