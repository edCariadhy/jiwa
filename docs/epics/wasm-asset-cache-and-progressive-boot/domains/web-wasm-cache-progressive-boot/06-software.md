# 06. Software Implementation — `web-wasm-cache-progressive-boot`

> **Epic:** `wasm-asset-cache-and-progressive-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 3 of 4)  
> **Domain:** `web-wasm-cache-progressive-boot`  
> **Status:** Complete & verified (ready for Tech Lead review)

## Summary

Implemented the shared immutable asset cache (`jiwa-immutable-assets-v1`), streaming `BrowserWasmLoader` integration with `application/wasm` MIME guard, deterministic `__JIWA_VEROVIO_HASH__` build define with self-contained Verovio caching (zero cross-domain imports), subpath-safe offline Service Worker (`web/public/sw.js`, 134 LOC), and HTML-first non-blocking cold-boot overlay with deferred `!DEV` SW registration. Advanced `./scripts/goal-fast-boot-secular-demo-oracle.sh` from `4/7` to **`5/7` (`BIZWF_ORACLE_METRIC=71.43`)** while keeping the entry bundle at **`98,438 B` raw / `27,404 B` gzip-9** across the acyclic 10-chunk DAG.

## Changed Files (Strict Blast Radius — 14 Files)

| Task | File | Change |
| :--- | :--- | :--- |
| `WCB-01` | `web/src/core-client/assetCache.ts` *(new, 175 LOC)* | Added `IMMUTABLE_ASSET_CACHE_NAME` (`jiwa-immutable-assets-v1`), `VersionedAssetKey` value object, `CacheableResponsePolicy` specification, `ImmutableAssetCache` coordinator, and `fetchImmutableCachedAsset()`. Bypasses missing/`dev`/blank `?v=`, clones synchronously before non-blocking `cache.put()`, prunes only same-origin/same-pathname stale variants, and swallows storage errors. |
| `WCB-01` | `web/src/core-client/wasmLoader.ts` | Added `BrowserWasmLoaderConfig` test seams, routed `this.wasmUrl` through `fetchImmutableCachedAsset()`, and gated `WebAssembly.instantiateStreaming()` on `application/wasm` MIME with clean `arrayBuffer()` fallback. |
| `WCB-01` | `web/src/core-client/index.ts` | Re-exported `IMMUTABLE_ASSET_CACHE_NAME`, `fetchImmutableCachedAsset`, and `type ImmutableAssetCacheOptions` without adding barrel imports in entry modules. |
| `WCB-02` | `web/vite.config.ts` | Exported `VEROVIO_VENDOR_FILES` and `filesContentHash()` (`sha256` 12-hex prefix with `"dev"` missing-file fallback) and added `__JIWA_VEROVIO_HASH__` define; left existing defines and 10-chunk `classifyManualChunk` intact. |
| `WCB-02` | `web/src/engraver/adapters/verovioLoader.ts` *(138 LOC)* | Exported `resolveVerovioAssetUrl()` appending `?v=<hash>` to all 3 Verovio vendor URLs, added optional config test seams, and added a self-contained Cache API helper targeting `jiwa-immutable-assets-v1` with zero imports from `core-client`. |
| `WCB-03` | `web/public/sw.js` *(new, 134 LOC)* | Added subpath-safe ES2022 Service Worker (zero root-anchored literals): bypasses non-`GET`, `Range`, cross-origin, out-of-scope, `sw.js`, and `audio/*`; network-first HTML in `jiwa-shell-v1`; cache-first versioned runtime assets in `jiwa-immutable-assets-v1` with scoped stale pruning; cache-first `assets/*` without pruning; `install` `skipWaiting()` (0 precache); `activate` legacy `jiwa-*` cleanup + `clients.claim()`. |
| `WCB-04` | `web/index.html` | Added accessible `.jiwa-boot-loader` (`role="status"`, `aria-live="polite"`, `data-testid="boot-loader"`) inside `#app` with minimal offline-safe inline styles and 0 external URLs. |
| `WCB-04` | `web/src/styles/editor.css` | Styled `.jiwa-boot-loader` as fixed non-blocking overlay (`position: fixed`, `inset: 0`, `pointer-events: none`, `z-index: var(--z-modal)`) using `tokens.css` variables and `prefers-reduced-motion`. |
| `WCB-04` | `web/src/progressiveBoot.ts` *(new, 121 LOC)* | Added `BootLoaderOverlay`, `ServiceWorkerRegistrar` (`!isDev`, `load` deferral vs `readyState === "complete"`, `updateViaCache: "none"`, silent rejection handling), and `runProgressiveMount()` guaranteeing removal in `finally`. |
| `WCB-04` | `web/src/main.ts` | Wrapped `shell.mount(appRoot)` in `runProgressiveMount()` and scheduled `new ServiceWorkerRegistrar({ isDev: import.meta.env.DEV }).schedule()`. |
| `WCB-05` | `web/src/core-client/__tests__/assetCache.test.ts` *(new)* | 15 unit tests covering `T1.1`–`T1.5`, `T2.1`–`T2.9`, and `T3.1`–`T3.4`. |
| `WCB-05` | `web/src/engraver/__tests__/verovioLoader.test.ts` *(new)* | 7 unit tests covering `T4.1`–`T4.3` and `T5.1`–`T5.5`. |
| `WCB-06` | `web/src/__tests__/sw.test.ts` *(new)* | 9 Node `vm` tests covering root & subpath scopes across `T6.2`–`T6.10` and `T7.1`–`T7.6`. |
| `WCB-06` | `web/src/__tests__/progressiveBoot.test.ts` *(new)* | 9 JSDOM + static HTML/CSS tests covering `T8.1`–`T8.5` and `T9.1`–`T9.6`. |

## Bundle & Runtime Metrics (`vite build`)

- **Total JS chunks:** `10` (0 Rollup circular warnings, built in `643ms`)
- **Entry chunk:** `index-Oj9ke1eZ.js` — **`98,438 B` raw / `27,404 B` gzip-9** (`<= 163,840 B` raw / `<= 61,440 B` gzip-9)
- **Engraver chunk:** `engraver-DR-KHc0h.js` (`62.64 kB` / `19.97 kB` gzip) embeds deterministic 12-hex Verovio hash `687b59d842a1`
- **Lazy chunk safety:** `WasmMcpClient` class implementation remains strictly inside `agent-CDi8NZ95.js` (`25.49 kB`); only the pre-existing `main.ts` dynamic `import("./agent-CDi8NZ95.js")` destructuring identifier appears in `index-Oj9ke1eZ.js`.
- **Legacy demo leak check:** 0 `"Abide With Me"` + `"W. H. Monk"` pairs in `index-Oj9ke1eZ.js`.

## Verification Evidence

- **SW Syntax (`node --check web/public/sw.js`):** PASS (`134` LOC, `<= 140` LOC target)
- **Go Core (`go test -race -count=1 ./pkg/core/...`):** PASS (all 9 packages)
- **TypeScript (`npm --prefix web run typecheck`):** PASS (0 errors)
- **Unit & Parity Tests (`npm --prefix web run test`):** PASS (`63 / 63` test files, `521 / 521` tests, including `assetCache`, `verovioLoader`, `sw`, `progressiveBoot`, `architectureBoundary`, `wasmClient`, `editorShell`, and `gate2Parity`)
- **Ontology Check (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":213,"diagnostics":null}`
- **ISP Ratchet:** Exact `15` `export interface` blocks in `web/src/editor/domain/ports.ts` and `6` in `web/src/engraver/core/ports.ts`; `git diff --exit-code` clean across all frozen/protected paths (including restored `web/public/jiwa-core.wasm`)
- **Goal Oracle (`./scripts/goal-fast-boot-secular-demo-oracle.sh`):** `BIZWF_ORACLE_METRIC=71.43`, `FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=5/7` — Checks 1–5 PASS (including `check:wasm-cache-and-progressive-boot`); remaining 2 failures belong to Epic 4 E2E (`e2e-auto-loaded-secular-demo-and-lazy-chunks`, `e2e-dual-viewport-desktop-and-mobile-parity`).

## Non-Blocking Notes

- `index-Oj9ke1eZ.js` retains the pre-existing dynamic `import()` destructuring identifier `WasmMcpClient` from `main.ts`, while the class body (`"WasmMcpClient has been disposed"`, `GlobalMcpTransport`, etc.) stays isolated in `agent-CDi8NZ95.js`.
- Oracle Check 1 copies a freshly built binary into `web/public/jiwa-core.wasm`; restored cleanly via `git checkout -- web/public/jiwa-core.wasm`.
