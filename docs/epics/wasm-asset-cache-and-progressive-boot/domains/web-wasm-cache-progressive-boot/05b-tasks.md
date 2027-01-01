# 05b. Implementation Task DAG — `web-wasm-cache-progressive-boot` (`wasm-asset-cache-and-progressive-boot`)

> **Epic:** `wasm-asset-cache-and-progressive-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `web-wasm-cache-progressive-boot` *(single cohesive Wave 1 domain, 7 dependency-ordered tasks across 3 internal phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/core-client/assetCache.ts`, `web/src/core-client/wasmLoader.ts`, `web/src/core-client/index.ts`, `web/vite.config.ts`, `web/src/engraver/adapters/verovioLoader.ts`, `web/public/sw.js`, `web/src/progressiveBoot.ts`, `web/src/main.ts`, `web/index.html`, `web/src/styles/editor.css`, `web/src/core-client/__tests__/assetCache.test.ts`, `web/src/engraver/__tests__/verovioLoader.test.ts`, `web/src/__tests__/sw.test.ts`, `web/src/__tests__/progressiveBoot.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/editor/adapters/editorShell.ts`, `web/src/engraver/core/**`, `web/src/styles/tokens.css`, `web/e2e/**`, `web/public/jiwa-core.wasm`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Phase | Title | `deps` |
| :--- | :---: | :--- | :--- |
| **`WCB-01`** | Phase 1 | Immutable Cache API Wrapper & Streaming `BrowserWasmLoader` (`AC-1`, `AC-2`, `AC-3`) | `[]` |
| **`WCB-02`** | Phase 1 | Deterministic `__JIWA_VEROVIO_HASH__` & Self-Contained `VerovioWasmLoader` (`AC-4`, `AC-5`) | `[]` |
| **`WCB-03`** | Phase 2 | Subpath-Safe Offline Service Worker `web/public/sw.js` (`AC-6`, `AC-7`) | `[]` |
| **`WCB-04`** | Phase 2 | HTML-First Cold-Boot Indicator & Deferred SW Registration (`AC-8`, `AC-9`) | `["WCB-03"]` |
| **`WCB-05`** | Phase 3 | Core Asset Cache & Verovio Loader Unit Suites (`AC-1`–`AC-5`) | `["WCB-01", "WCB-02"]` |
| **`WCB-06`** | Phase 3 | Service Worker & Progressive Boot Unit Suites (`AC-6`–`AC-9`) | `["WCB-03", "WCB-04"]` |
| **`WCB-07`** | Phase 3 | Full Build Budget, Boundary, Ontology, Core Regression & `5/7` Oracle Gate (`AC-10`–`AC-12`) | `["WCB-05", "WCB-06"]` |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Ontology Law (`docs/ontology.cue`):** `web_engraver` allows only `web_contracts`. **Never** import `assetCache.ts` or anything from `web/src/core-client/**` inside `web/src/engraver/**`. Keep `verovioLoader.ts` self-contained and verify `architectureBoundary.test.ts` + `bizwf ontology check --json`.
2. **Frozen Contracts & Ratchets:** Keep `web/src/editor/domain/ports.ts` (15 interfaces), `web/src/engraver/core/ports.ts` (6 interfaces), `web/src/editor/adapters/editorShell.ts`, `web/src/styles/tokens.css`, `web/src/core-client/types.ts`, and `docs/ontology.cue` **100% untouched** (`git diff --exit-code`).
3. **Craft Ceilings (`coding-ontology/v1`):** Every new function/method `<= 50` LOC, nesting `<= 3`, flat early-return guards, new files `<= 500` LOC, consumer-owned interfaces `<= 4` methods, zero `any`, zero anemic `0`-method classes.
4. **Rollup Barrel Safety:** Never import `web/src/core-client/index.ts` from `main.ts`, `wasmClient.ts`, or `wasmLoader.ts` — keep direct relative imports so `WasmMcpClient` never leaks into `index-*.js`.
5. **Oracle Side-Effect Guard (`web/public/jiwa-core.wasm`):** Check 1 of `./scripts/goal-fast-boot-secular-demo-oracle.sh` copies a compiled binary into `web/public/jiwa-core.wasm`, which is **outside** Charter Allowed Paths. Always run `git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true` after oracle runs so `git status` stays strictly inside Allowed Paths.

---

## 3. Detailed Task Specifications

### `WCB-01` — Immutable Cache API Wrapper & Streaming `BrowserWasmLoader` (`AC-1`, `AC-2`, `AC-3`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/core-client/assetCache.ts` *(create — `IMMUTABLE_ASSET_CACHE_NAME`, `VersionedAssetKey`, `CacheableResponsePolicy`, `ImmutableAssetCache`, `fetchImmutableCachedAsset`)*
  - `web/src/core-client/wasmLoader.ts` *(modify — route `this.wasmUrl` through `fetchImmutableCachedAsset()`, add `application/wasm` MIME guard before `instantiateStreaming`, add optional `BrowserWasmLoaderConfig` test seams)*
  - `web/src/core-client/index.ts` *(modify — re-export `IMMUTABLE_ASSET_CACHE_NAME`, `fetchImmutableCachedAsset`, `type ImmutableAssetCacheOptions`)*
- **Implementation Requirements:**
  - In `web/src/core-client/assetCache.ts`:
    - Export `IMMUTABLE_ASSET_CACHE_NAME = "jiwa-immutable-assets-v1"`.
    - Implement `VersionedAssetKey` (`parse(rawUrl, baseUrl?)`, `isStaleVariantOf(candidateUrl)`) resolving relative URLs against `baseUrl ?? globalThis.location?.href ?? "http://127.0.0.1/"`, trimming `v`, and returning `null` when `!v || v === "dev"`.
    - Implement `CacheableResponsePolicy` (`isCacheable(response)` checking `ok && status === 200 && type !== "opaque" && type !== "opaqueredirect"`; `supportsStreamingWasm(response)` checking `content-type` includes `application/wasm`).
    - Implement `ImmutableAssetCache` and `fetchImmutableCachedAsset(url, options?)`:
      - Bypass Cache API completely (`0` calls to `caches.open()`) when `VersionedAssetKey.parse()` returns `null` or `cachesImpl` is absent.
      - On hit (`cache.match(key.href)`), return cached `Response` with `0` `fetch()` calls.
      - On miss, fetch once; when `isCacheable(response)`, synchronously call `const cacheClone = response.clone()`, schedule `void storeAndPrune(...)` WITHOUT awaiting it, and return `response` immediately.
      - `storeAndPrune` writes `cache.put(key.href, cacheClone)` then prunes only keys matching `key.isStaleVariantOf(entry.url)` (same origin + same pathname, different `href`).
      - Wrap all `caches` calls (`open`, `match`, `put`, `keys`, `delete`) in `try/catch` for silent degradation on `SecurityError`, `QuotaExceededError`, or missing `globalThis.caches`.
  - In `web/src/core-client/wasmLoader.ts`:
    - Define `BrowserWasmLoaderConfig extends WasmRuntimeConfig` with optional `fetchImpl`, `cachesImpl`, and `baseUrl` (zero edits to `web/src/core-client/types.ts`).
    - Route `this.wasmUrl` through `fetchImmutableCachedAsset(this.wasmUrl, { fetchImpl, cachesImpl, baseUrl })`.
    - Guard `WebAssembly.instantiateStreaming(response.clone(), go.importObject)` with `CacheableResponsePolicy.supportsStreamingWasm(response)`, falling back cleanly to `response.arrayBuffer()` + `WebAssembly.instantiate`.
    - Keep `WasmRuntimeLoader`, `WasmCommandBridge`, `appendVersionQuery`, and `clearGoRuntimeTimeouts` signatures unchanged.
  - In `web/src/core-client/index.ts`:
    - Re-export `IMMUTABLE_ASSET_CACHE_NAME`, `fetchImmutableCachedAsset`, and `type ImmutableAssetCacheOptions` without adding barrel imports in `main.ts`, `wasmClient.ts`, or `wasmLoader.ts`.
- **`oracle`:**
  ```bash
  grep -q 'jiwa-immutable-assets-v1' web/src/core-client/assetCache.ts \
    && grep -q 'fetchImmutableCachedAsset' web/src/core-client/wasmLoader.ts \
    && grep -q 'fetchImmutableCachedAsset' web/src/core-client/index.ts \
    && git diff --exit-code -- web/src/core-client/types.ts \
    && npm --prefix web run typecheck \
    && npm --prefix web run test -- src/core-client/__tests__/wasmClient.test.ts \
    && bizwf ontology check --json
  ```
- **`done_when`:** `assetCache.ts`, `wasmLoader.ts`, and `index.ts` compile cleanly with `types.ts` untouched, `wasmClient.test.ts` passes, and `bizwf ontology check` returns `status: "ok"`.

---

### `WCB-02` — Deterministic `__JIWA_VEROVIO_HASH__` & Self-Contained `VerovioWasmLoader` (`AC-4`, `AC-5`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/vite.config.ts` *(modify — add `VEROVIO_VENDOR_FILES`, exported `filesContentHash()`, and `__JIWA_VEROVIO_HASH__` define)*
  - `web/src/engraver/adapters/verovioLoader.ts` *(modify — append `?v=<hash>` to all 3 Verovio URLs via exported `resolveVerovioAssetUrl()`, add self-contained ~25-line Cache API helper targeting `jiwa-immutable-assets-v1`)*
- **Implementation Requirements:**
  - In `web/vite.config.ts`:
    - Export `VEROVIO_VENDOR_FILES = ["public/vendor/verovio/verovio-wasm.wasm", "public/vendor/verovio/verovio-wasm.js", "public/vendor/verovio/verovio-toolkit.mjs"] as const`.
    - Export `filesContentHash(relPaths: readonly string[], rootDir: string = __dirname): string` updating SHA-256 with `${relPath}\0`, file bytes, and `\0` for each path, returning 12-char lowercase hex (or `"dev"` if any file is absent).
    - Add `__JIWA_VEROVIO_HASH__: JSON.stringify(filesContentHash(VEROVIO_VENDOR_FILES))` to `define`, leaving existing defines and `classifyManualChunk` untouched.
  - In `web/src/engraver/adapters/verovioLoader.ts`:
    - Declare `declare const __JIWA_VEROVIO_HASH__: string | undefined;`.
    - Extend `VerovioLoaderConfig` with optional `verovioHash`, `fetchImpl`, `cachesImpl`, and `importModule`.
    - Export `resolveVerovioAssetUrl(relativePath, assetBaseUrl?, versionHash?)` keeping `"http://127.0.0.1/"` as fallback origin and appending `?v=<hash>` only when trimmed hash is non-empty and `!== "dev"`.
    - Apply `resolveVerovioAssetUrl` to `verovio-wasm.js`, `verovio-toolkit.mjs`, and `verovio-wasm.wasm`.
    - Add a self-contained Cache API helper (~25 lines) targeting `"jiwa-immutable-assets-v1"` with `{ credentials: "same-origin" }`, `200 OK` non-opaque guard, synchronous `response.clone()`, non-blocking `cache.put()`, scoped same-origin/same-pathname stale pruning, and swallowed `try/catch` fallback.
    - Keep **zero** imports from `web/src/core-client/`, `/editor/`, `/playback/`, or `pkg/core`, **zero** external URLs outside `127.0.0.1`, and **zero** edits to `web/src/engraver/core/ports.ts`.
- **`oracle`:**
  ```bash
  grep -q '__JIWA_VEROVIO_HASH__' web/vite.config.ts \
    && grep -q 'jiwa-immutable-assets-v1' web/src/engraver/adapters/verovioLoader.ts \
    && ! grep -q 'core-client' web/src/engraver/adapters/verovioLoader.ts \
    && git diff --exit-code -- web/src/engraver/core/ports.ts \
    && npm --prefix web run typecheck \
    && npm --prefix web run test -- src/engraver/__tests__/architectureBoundary.test.ts src/engraver/__tests__/verovioEngraver.test.ts \
    && bizwf ontology check --json
  ```
- **`done_when`:** `__JIWA_VEROVIO_HASH__` is defined in `vite.config.ts`, `verovioLoader.ts` versions all 3 assets and caches `verovio-wasm.wasm` self-containedly, `architectureBoundary.test.ts` + `verovioEngraver.test.ts` pass, and `ports.ts` is untouched.

---

### `WCB-03` — Subpath-Safe Offline Service Worker `web/public/sw.js` (`AC-6`, `AC-7`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/public/sw.js` *(create — lightweight offline-safe Service Worker)*
- **Implementation Requirements:**
  - Use plain ES2022 JS (`<= 140` LOC) passing `node --check web/public/sw.js`.
  - Define `IMMUTABLE_CACHE = "jiwa-immutable-assets-v1"` and `SHELL_CACHE = "jiwa-shell-v1"`.
  - Derive scope-relative path `rel` from normalized `self.registration.scope` (`new URL(self.registration.scope)` with trailing `/`); include **zero** root-anchored `"/jiwa-core.wasm"`, `"/wasm_exec.js"`, `"/vendor/verovio/"`, `"/demos/"`, or `"/assets/"` string literals.
  - Immediately bypass (no `event.respondWith`) non-`GET`, `Range`, cross-origin, out-of-scope, `sw.js`, and `audio/*` requests.
  - Route `mode === "navigate"` or `Accept` containing `text/html` strictly **network-first**: store `200 OK` non-opaque clones into `jiwa-shell-v1` via `event.waitUntil()`, falling back on network error to `match(request.url)` -> `match(scopeUrl.href)` -> `match(new URL("index.html", scopeUrl).href)`.
  - Route versioned (`?v=<hash>`, trimmed non-empty `!== "dev"`) `jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, and `demos/*` **cache-first** in `jiwa-immutable-assets-v1` (normalized `url.href` key), storing `200 OK` non-opaque clones and asynchronously pruning older `?v=` entries for the same origin + pathname via `event.waitUntil()`.
  - Route Vite-hashed `assets/*` **cache-first** in `jiwa-immutable-assets-v1` with pruning disabled so open tabs can still lazy-load prior chunks.
  - `install`: call `event.waitUntil(self.skipWaiting())` with **0** WASM precaching.
  - `activate`: delete only legacy `jiwa-*` buckets outside `{"jiwa-immutable-assets-v1", "jiwa-shell-v1"}` (preserving third-party caches) and call `self.clients.claim()`.
- **`oracle`:**
  ```bash
  node --check web/public/sw.js \
    && grep -q 'jiwa-immutable-assets-v1' web/public/sw.js \
    && grep -q 'jiwa-shell-v1' web/public/sw.js \
    && grep -q 'jiwa-core.wasm' web/public/sw.js \
    && ! grep -qE '["'\'']/(jiwa-core\.wasm|wasm_exec\.js|vendor/verovio/|demos/|assets/)' web/public/sw.js
  ```
- **`done_when`:** `web/public/sw.js` passes `node --check`, contains zero root-anchored asset literals, and implements all bypass, cache-first, network-first HTML, and lifecycle rules.

---

### `WCB-04` — HTML-First Cold-Boot Indicator & Deferred SW Registration (`AC-8`, `AC-9`)
- **`deps`:** `["WCB-03"]`
- **`blast_radius`:**
  - `web/index.html` *(modify — add accessible `.jiwa-boot-loader` inside `#app` + minimal offline-safe inline critical CSS)*
  - `web/src/styles/editor.css` *(modify — add fixed non-blocking `.jiwa-boot-loader` styling using existing `tokens.css` variables + `prefers-reduced-motion`)*
  - `web/src/progressiveBoot.ts` *(create — `BootLoaderOverlay`, `ServiceWorkerRegistrar`, `runProgressiveMount`)*
  - `web/src/main.ts` *(modify — wrap `shell.mount(appRoot)` in `runProgressiveMount()` and schedule deferred `!DEV` SW registration)*
- **Implementation Requirements:**
  - In `web/index.html`:
    - Render `<div class="jiwa-boot-loader" role="status" aria-live="polite" data-testid="boot-loader">` inside `<div id="app">`.
    - Add minimal offline-safe inline `<style>` in `<head>` matching archival paper (`#FCFCFA`) and indigo ink (`#161748`) with local system font stack, `pointer-events: none`, subtle spinner, `prefers-reduced-motion`, and **0** external `https?://` URLs.
  - In `web/src/styles/editor.css`:
    - Add `.jiwa-boot-loader` rules with `position: fixed`, `inset: 0`, `pointer-events: none`, `z-index: var(--z-modal)`, existing `tokens.css` color/spacing variables, and `@media (prefers-reduced-motion: reduce)` with **0** edits to `web/src/styles/tokens.css` and **0** external URLs.
  - In `web/src/progressiveBoot.ts`:
    - Implement `BootLoaderOverlay` (`captureFrom(appRoot, doc)`, `promote()`, `remove()`, `isConnected()`) to move `.jiwa-boot-loader` onto `document.body` before `EditorShell.mount(appRoot)` wipes `#app`.
    - Implement `runProgressiveMount(appRoot, mountFn, doc)` guaranteeing `overlay.remove()` runs inside `finally` on both mount success and rejection.
    - Implement `ServiceWorkerRegistrar` skipping when `isDev === true` or `"serviceWorker" in nav` is false, deferring `./sw.js` (`{ updateViaCache: "none" }`) until window `load` (or calling immediately when `document.readyState === "complete"`), and swallowing rejections silently with `0` `console.error` calls.
  - In `web/src/main.ts`:
    - Wrap `shell.mount(appRoot)` in `runProgressiveMount(appRoot, (root) => shell.mount(root), document)`.
    - Invoke `new ServiceWorkerRegistrar({ isDev: import.meta.env.DEV }).schedule()` non-blockingly.
    - Keep direct imports (`./core-client/wasmClient`, `./playback/liveRuntime`) and leave `web/src/editor/adapters/editorShell.ts` untouched.
- **`oracle`:**
  ```bash
  grep -q 'class="jiwa-boot-loader"' web/index.html \
    && grep -q 'role="status"' web/index.html \
    && grep -q 'aria-live="polite"' web/index.html \
    && ! grep -qE 'https?://' web/index.html \
    && grep -q 'pointer-events: none' web/src/styles/editor.css \
    && grep -q 'z-index: var(--z-modal)' web/src/styles/editor.css \
    && git diff --exit-code -- web/src/styles/tokens.css web/src/editor/adapters/editorShell.ts \
    && npm --prefix web run typecheck \
    && bizwf ontology check --json
  ```
- **`done_when`:** `index.html`, `editor.css`, `progressiveBoot.ts`, and `main.ts` satisfy all accessibility, zero-CDN, non-blocking overlay, and deferred SW rules with `tokens.css` and `editorShell.ts` untouched.

---

### `WCB-05` — Core Asset Cache & Verovio Loader Unit Suites (`AC-1`–`AC-5`)
- **`deps`:** `["WCB-01", "WCB-02"]`
- **`blast_radius`:**
  - `web/src/core-client/__tests__/assetCache.test.ts` *(create — covers `T1.1`–`T1.5`, `T2.1`–`T2.9`, `T3.1`–`T3.4`)*
  - `web/src/engraver/__tests__/verovioLoader.test.ts` *(create — covers `T4.1`–`T4.3`, `T5.1`–`T5.5`)*
- **Implementation Requirements:**
  - Create `web/src/core-client/__tests__/assetCache.test.ts` using deterministic in-memory `CacheStorage` doubles mirroring real `bodyUsed` semantics:
    - `T1.1`–`T1.5`: exact `jiwa-immutable-assets-v1` name, subpath cache hit (`0` fetches, unconsumed `Response`), cache miss + synchronous clone storage preserving `Content-Type: application/wasm`, non-blocking return with never-resolving `deferPutPromise`, and custom `cacheName`.
    - `T2.1`–`T2.9`: scoped stale-version pruning (deletes old version for same origin+pathname while preserving sibling `wasm_exec.js` and other origins), rejects `206`/`404`/`500`/`opaque`/`opaqueredirect`, bypasses missing `?v=` / `v=dev` / whitespace `v` (`0` `caches.open` calls), and degrades silently on missing `caches`, `SecurityError` (`open`/`match`), and `QuotaExceededError` (`put`/`keys`/`delete`).
    - `T3.1`–`T3.4`: `BrowserWasmLoader` populates `jiwa-immutable-assets-v1`, calls `instantiateStreaming` on `application/wasm`, skips `instantiateStreaming` on `application/octet-stream`, falls back to `arrayBuffer()` when `instantiateStreaming` rejects, and preserves `appendVersionQuery`, `clearGoRuntimeTimeouts`, and barrel exports.
  - Create `web/src/engraver/__tests__/verovioLoader.test.ts`:
    - `T4.1`–`T4.3`: verifies `filesContentHash(VEROVIO_VENDOR_FILES)` produces deterministic 12-char lowercase hex, changes on 1-byte edits to each of the 3 vendor files in a temp directory, and returns `"dev"` when any file is absent.
    - `T5.1`–`T5.5`: verifies `?v=<hash>` on all 3 Verovio URLs (omitted for `"dev"` / `undefined`), cache hit (`0` fetches) from `jiwa-immutable-assets-v1`, cache miss + non-blocking clone + scoped stale pruning preserving `jiwa-core.wasm`, non-200/opaque rejection, and zero-throw `SecurityError`/`QuotaExceededError`/missing-`caches` fallback.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck \
    && npm --prefix web run test -- \
      src/core-client/__tests__/assetCache.test.ts \
      src/core-client/__tests__/wasmClient.test.ts \
      src/engraver/__tests__/verovioLoader.test.ts \
      src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** All `T1`–`T5` unit tests and `architectureBoundary.test.ts` pass deterministically in Node Vitest with exit code `0`.

---

### `WCB-06` — Service Worker & Progressive Boot Unit Suites (`AC-6`–`AC-9`)
- **`deps`:** `["WCB-03", "WCB-04"]`
- **`blast_radius`:**
  - `web/src/__tests__/sw.test.ts` *(create — Node `vm` harness executing real `web/public/sw.js`, covering `T6.1`–`T6.10` and `T7.1`–`T7.6`)*
  - `web/src/__tests__/progressiveBoot.test.ts` *(create — JSDOM + static HTML/CSS tests covering `T8.1`–`T8.5` and `T9.1`–`T9.7`)*
- **Implementation Requirements:**
  - Create `web/src/__tests__/sw.test.ts` evaluating `web/public/sw.js` inside Node `vm` under both root (`https://ed.example/`) and subpath (`https://edcariadhy.github.io/jiwa/`) scopes:
    - `T6.2`–`T6.10`: zero root-anchored literals; bypasses `POST`, `Range`, cross-origin, `sw.js`, and `audio/*`; cache-first for versioned `jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, and `demos/ode-to-joy.jiwa.json` with `200` non-opaque guard and scoped stale pruning via `event.waitUntil()`; bypasses missing `?v=` and `v=dev`; cache-first for `assets/*` WITHOUT pruning older `assets/*` chunks.
    - `T7.1`–`T7.6`: network-first HTML for both `mode: "navigate"` and `Accept: text/html` updating `jiwa-shell-v1`, offline fallback to cached navigation or scope root, non-200 HTML does not poison `jiwa-shell-v1`, `install` calls `skipWaiting()` with `0` `fetch()` calls, `activate` deletes legacy `jiwa-*` buckets while preserving `jiwa-immutable-assets-v1`, `jiwa-shell-v1`, and foreign buckets, then calls `clients.claim()`.
  - Create `web/src/__tests__/progressiveBoot.test.ts` using `jsdom` (already in `web/package.json`):
    - `T8.1`–`T8.5`: skips SW registration when `isDev: true`; defers until `window` `load` when `readyState === "loading"` calling `register("./sw.js", { updateViaCache: "none" })`; registers immediately when `readyState === "complete"`; zero throw when `navigator.serviceWorker` missing; swallows rejected `register()` with `0` `console.error` calls.
    - `T9.1`–`T9.7`: verifies `web/index.html` `.jiwa-boot-loader` (`role="status"`, `aria-live="polite"`, `0` external URLs), JSDOM promotion to `document.body` surviving `appRoot.replaceChildren()`, removal after mount resolves, removal in `finally` when mount rejects, `.jiwa-boot-loader` CSS (`position: fixed`, `inset: 0`, `pointer-events: none`, `z-index: var(--z-modal)`, `prefers-reduced-motion`, `0` external URLs).
- **`oracle`:**
  ```bash
  node --check web/public/sw.js \
    && npm --prefix web run typecheck \
    && npm --prefix web run test -- src/__tests__/sw.test.ts src/__tests__/progressiveBoot.test.ts
  ```
- **`done_when`:** All `T6`–`T9` tests pass deterministically in Node Vitest with exit code `0`.

---

### `WCB-07` — Full Build Budget, Boundary, Ontology, Core Regression & `5/7` Oracle Gate (`AC-10`–`AC-12`)
- **`deps`:** `["WCB-05", "WCB-06"]`
- **`blast_radius`:**
  - Read-only full certification across Go core, Vite build (`web/dist/assets/`), Vitest suite, `bizwf ontology check`, and goal oracle; restores `web/public/jiwa-core.wasm` if dirtied by oracle Check 1.
- **Implementation Requirements:**
  - Run `node --check web/public/sw.js`, `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test` (including `gate2Parity.test.ts < 300ms`, `architectureBoundary.test.ts`, `editorShell.test.ts`, `wasmClient.test.ts`), and `bizwf ontology check --json`.
  - Run `npm --prefix web run build` and verify:
    - Zero circular-chunk warnings.
    - `>= 4` split JS chunks (preserving the 10-chunk DAG).
    - `web/dist/assets/index-*.js <= 163,840 B` raw (`<= 160 KB`) and `<= 61,440 B` gzip-9 (`<= 60 KB`).
    - Zero inlined legacy `"Abide With Me"` + `"W. H. Monk"` strings and zero `WasmMcpClient` leak in `index-*.js`.
    - Built engraver chunk contains a deterministic 12-char hex Verovio hash (not `"dev"`).
  - Run `./scripts/goal-fast-boot-secular-demo-oracle.sh`, restore `web/public/jiwa-core.wasm`, and verify `BIZWF_ORACLE_METRIC=71.43` and `FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=5/7` (passing Checks 1, 2, 3, 4 `check:wasm-cache-and-progressive-boot`, and 5).
  - Verify `git diff --exit-code` across all frozen/protected paths and exact interface counts (`15` in `web/src/editor/domain/ports.ts`, `6` in `web/src/engraver/core/ports.ts`).
- **`oracle`:**
  ```bash
  node --check web/public/sw.js \
    && go test -race -count=1 ./pkg/core/... \
    && npm --prefix web run typecheck \
    && npm --prefix web run test \
    && npm --prefix web run build 2>&1 | tee /tmp/jiwa-wcb-build.log \
    && ! grep -qi "circular" /tmp/jiwa-wcb-build.log \
    && python3 - <<'EOF'
  import gzip, os, re
  d = "web/dist/assets"
  js = sorted(f for f in os.listdir(d) if f.endswith(".js"))
  assert len(js) >= 4, f"expected >= 4 chunks, got {len(js)}: {js}"
  entry = [f for f in js if f.startswith("index-")][0]
  raw = open(os.path.join(d, entry), "rb").read()
  gz = len(gzip.compress(raw, compresslevel=9))
  assert len(raw) <= 163840, f"raw {len(raw)} > 163840"
  assert gz <= 61440, f"gz {gz} > 61440"
  txt = raw.decode("utf-8", errors="ignore")
  assert not ("Abide With Me" in txt and "W. H. Monk" in txt), "legacy demo inlined"
  assert "WasmMcpClient" not in txt, "WasmMcpClient leaked into entry chunk"
  eng = [f for f in js if f.startswith("engraver-")][0]
  eng_txt = open(os.path.join(d, eng), encoding="utf-8", errors="ignore").read()
  assert re.search(r'[0-9a-f]{12}', eng_txt), "missing 12-hex Verovio hash in engraver chunk"
  print(f"WCB-07 BUILD OK chunks={len(js)} entry={entry} raw={len(raw)}B gz={gz}B")
  EOF
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 \
    && test "$(grep -c '^export interface ' web/src/engraver/core/ports.ts)" -eq 6 \
    && bizwf ontology check --json
  ORACLE_OUT="$(./scripts/goal-fast-boot-secular-demo-oracle.sh 2>&1 || true)"
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true
  printf '%s\n' "$ORACLE_OUT"
  printf '%s\n' "$ORACLE_OUT" | grep -q 'BIZWF_ORACLE_METRIC=71.43'
  printf '%s\n' "$ORACLE_OUT" | grep -q 'FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=5/7'
  ! printf '%s\n' "$ORACLE_OUT" | grep -qE '^FAIL check:(go-core-zero-regression|secular-ode-to-joy-demo-asset|entry-js-bundle-budget-and-code-splitting|wasm-cache-and-progressive-boot|web-typecheck-and-unit-tests):'
  git diff --exit-code -- \
    pkg/core cmd web/src/contracts web/src/editor/domain \
    web/src/editor/adapters/editorShell.ts web/src/engraver/core \
    web/src/styles/tokens.css web/e2e web/public/jiwa-core.wasm \
    scripts/goal-fast-boot-secular-demo-oracle.sh scripts/goal-verify.sh \
    testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows \
    Makefile go.mod go.sum
  ```
- **`done_when`:** Build stays inside `<= 160 KB` raw / `<= 60 KB` gzip across `>= 4` chunks with zero circular warnings or barrel leaks; all Go and Vitest suites pass; `bizwf ontology check` returns `status: "ok"`; goal oracle reports `5/7` (`BIZWF_ORACLE_METRIC=71.43`); and `git diff` stays strictly inside Charter Allowed Paths.
