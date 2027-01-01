# 02b. Epic PRD — `wasm-asset-cache-and-progressive-boot`

> **Epic:** `wasm-asset-cache-and-progressive-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 3 of 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(sidecar workflow flag — minimal non-blocking cold-boot status indicator using existing `tokens.css` variables, zero chrome or layout redesign, so no separate Stage 3b UX wireframe artifact is needed)* | `state_diagram_needed: false` *(deliberate opt-out: cache lookup is stateless read-through with async stale pruning, Service Worker lifecycle is standard browser install/activate/fetch, and the boot loader is a mount-until-ready overlay)*  
> **Planned Bounded Domain:** `web-wasm-cache-progressive-boot` (one cohesive web caching, loader, Service Worker, and progressive-boot domain ordered in 3 internal implementation phases)  
> **Research Council Roster:** Product Manager, Software Architect, Web Caching & Service Worker Architect, WASM Runtime & Engraver Boundary Architect, QA Verification Engineer

---

## In Three Sentences

Repeat visits and shared rehearsal links still depend on fragile HTTP cache heuristics for 13.7 megabytes of WebAssembly binaries and show slow mobile visitors a blank white screen during cold boot. This epic adds an immutable Cache API layer for Go core and Verovio assets, a lightweight offline-safe Service Worker with network-first HTML navigation, and a non-blocking cold-boot status indicator. Sharing one versioned cache bucket keeps mobile storage compact and delivers instant repeat boots with zero version skew.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance fast-boot oracle from 4/7 (57.14%) to 5/7 (71.43%) |
| **Immutable Cache Bucket** | Shared `jiwa-immutable-assets-v1` across loaders and Service Worker |
| **Skew Prevention** | Network-first HTML navigation in `jiwa-shell-v1`, `?v=<sha256>` binary keys |
| **Engraver Isolation** | Self-contained Cache API helper in Verovio loader (zero cross-domain imports) |
| **Cold-Boot UX** | HTML-first indicator promoted to body, non-blocking, removed in `finally` |
| **Out of Scope** | Playwright dual-viewport E2E (Epic 4), Go core, `ports.ts`, external CDNs |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epics 1 and 2 shipped the 16-bar secular Ode to Joy demo and shrank the entry JavaScript chunk to 93 kilobytes across 10 split chunks, bringing the goal oracle to 4/7 (57.14%). Three runtime gaps still hurt repeat-visit speed and first-visit perceived responsiveness:

1. **Uncached 13.7-megabyte WebAssembly binaries:** Repeat visits and subsequent rehearsal links re-validate or re-download the 8.09-megabyte Go core binary (`jiwa-core.wasm`), the 5.64-megabyte Verovio engraver binary (`verovio-wasm.wasm`), runtime scripts, and the 178-kilobyte demo score whenever HTTP cache headers expire or vary across mobile browsers.
2. **Unversioned Verovio runtime assets:** Build hashing covers the Go core binary, its runtime shim, and the demo JSON, but the Verovio loader fetches its three local vendor files with zero content-hash query parameters, risking silent version skew after an engraver upgrade.
3. **Blank white screen during cold boot:** The HTML entry file ships an empty root container, and the editor shell synchronously clears that container before waiting on parallel Go core and Verovio initialization, leaving slow cellular connections looking frozen for 1 to 4 seconds.

### Concrete Worked Example (Cold Visit, Repeat Link & New Deploy)

1. **First visit on cellular data:** Choir singer "Nadia" taps a WhatsApp `#s=` rehearsal link on a 390-pixel phone. At byte 0, the browser paints the lightweight archival-paper boot status indicator inside the page before any script finishes downloading.
2. **Streaming cold bootstrap:** When the app script boots, it promotes the non-blocking boot indicator above the page so the live score container can measure layout geometry underneath. In parallel, the core loader and Verovio loader stream the 8.09-megabyte and 5.64-megabyte versioned binaries, cloning each 200 OK response into the shared immutable cache bucket without stalling compilation.
3. **Clean reveal and deferred Service Worker:** As soon as the engraved 16-bar score finishes mounting, the `finally` handler removes the boot indicator. After window load, the app quietly registers the Service Worker so it never competes with cold boot bandwidth.
4. **Instant second rehearsal link:** Five minutes later, Nadia taps a second `#s=` link for another anthem. The Service Worker fetches fresh HTML network-first, while the versioned Go core binary, Verovio assets, runtime scripts, and Vite chunks serve directly from Cache API with near-zero network bytes.
5. **Zero-skew upgrade after deploy:** Next week, the maintainer ships an updated Go core binary with a new 12-character content hash. Network-first HTML loads the new entry script, both loaders miss on the new hash, fetch and store the updated binary, and asynchronously prune the old hash entry for that same pathname.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 3 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Singer ("Nadia")** | Mobile 390px browser | Open repeated rehearsal links fast on spotty data | Near-zero repeat download and clear cold-boot feedback |
| **Choir Arranger ("Bima")** | Desktop 1440px browser | Reload scores and work offline during rehearsal | Instant offline-safe reload with zero stale-binary crashes |
| **Core Maintainer ("Adi")** | Vite & Vitest build | Ship WASM or Verovio upgrades safely on subpaths | Deterministic content hashes, clean boundaries, high test coverage |

### North-Star Measurable Exit Criteria

1. **Immutable Repeat-Visit Caching:** Version-hashed Go core, Verovio, runtime script, demo JSON, and Vite build chunks serve from Cache API on repeat visits with automatic stale-version pruning per pathname and zero JS-to-WASM skew.
2. **Engraver & Bundle Preservation:** Verovio caching remains completely self-contained with zero cross-domain imports, entry bundle size stays well under 160 KB raw and 60 KB gzipped across 10 chunks, and `ports.ts` stays untouched.
3. **Continuous Non-Blocking Cold-Boot UX:** Cold boot paints a status indicator immediately from HTML, keeps it visible across parallel WASM initialization without breaking SVG geometry measurement, and always clears it on completion or failure.
4. **Oracle Advancement (5/7 = 71.43%):** The fast-boot oracle turns `check:wasm-cache-and-progressive-boot` green while preserving all four previously passing checks and staying strictly inside Charter Allowed Paths.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `web/vite.config.ts`, `web/index.html`, `web/src/main.ts`, `web/src/core-client/wasmLoader.ts`, `web/src/core-client/index.ts`, `web/src/engraver/adapters/verovioLoader.ts`, `web/src/engraver/__tests__/architectureBoundary.test.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/tokens.css`, `web/src/styles/editor.css`, `web/tsconfig.json`, and the Playwright offline harness. Five binding architecture decisions resolve the concrete runtime, streaming, subpath, boundary, and E2E traps discovered during the audit.

### Decision 1: Immutable Cache API Wrapper & Non-Blocking Streaming (`assetCache.ts`, `wasmLoader.ts`)

`BrowserWasmLoader.bootRuntime()` calls `WebAssembly.instantiateStreaming(response.clone(), go.importObject)` so compilation overlaps the 8.09-megabyte network download. Awaiting `cache.put()` before returning the response would buffer the entire file first and silently defeat streaming compilation.

- **Cache bucket and normalized keys (`web/src/core-client/assetCache.ts`):** Export `IMMUTABLE_ASSET_CACHE_NAME = "jiwa-immutable-assets-v1"` and `fetchImmutableCachedAsset(url, options?)` (supporting optional injected `fetchImpl`, `cachesImpl`, `baseUrl`, and `cacheName` for isolated unit tests). Normalize relative paths (`./jiwa-core.wasm?v=...`) through `new URL(url, base)` so cache keys match identically across GitHub Pages subpaths (`base: "./"`), the Service Worker, and Node tests.
- **Strict eligibility and response guards:** Read query parameter `v` and trim whitespace; bypass Cache API entirely whenever `v` is absent or equals `"dev"`. On cache miss, store only responses satisfying `response.ok && response.status === 200 && response.type !== "opaque" && response.type !== "opaqueredirect"` (rejecting `206`, `404`, `500`, and opaque responses).
- **Non-blocking clone, store, and scoped prune:** Synchronously capture `const cacheClone = response.clone()` before returning `response`, then execute `cache.put(cacheKey, cacheClone)` followed by stale-version pruning asynchronously inside a swallowed `try/catch`. Stale pruning deletes only entries with matching `origin` and `pathname` whose full `href` differs from the newly cached key, leaving sibling assets intact.
- **Zero-throw fallback and streaming MIME check:** Wrap all `caches` access (`open`, `match`, `put`, `keys`, `delete`) in `try/catch` so missing `globalThis.caches`, private browsing `SecurityError`, or `QuotaExceededError` transparently falls back to plain `fetch()`. In `wasmLoader.ts`, route `this.wasmUrl` through `fetchImmutableCachedAsset()` and check `response.headers.get("content-type")?.includes("application/wasm")` before `instantiateStreaming`, keeping the `arrayBuffer()` fallback intact.
- **Script loading realism & Rollup barrel rule:** Because `wasmLoader.ts` injects `wasm_exec.js?v=<hash>` via a `<script>` tag rather than `fetch()`, the Service Worker caches `wasm_exec.js` without hacking `eval()` into the loader. Re-exporting `fetchImmutableCachedAsset` from `core-client/index.ts` is safe only because `main.ts`, `wasmClient.ts`, and `wasmLoader.ts` keep direct relative imports and never import the `core-client` barrel (which re-exports `WasmMcpClient`).

### Decision 2: Deterministic Verovio Hashing & Self-Contained Cache (`vite.config.ts`, `verovioLoader.ts`)

`web/src/engraver/__tests__/architectureBoundary.test.ts` fails if any production file under `web/src/engraver/**` imports from `/core-client/`, `/editor/`, `/playback/`, or `pkg/core`, contains external `https?://` URLs, or includes `TODO`/`FIXME` markers. Inspecting `verovio-wasm.js` confirmed that passing `{ wasmBinary }` short-circuits Emscripten's loader with zero secondary network requests, and `verovio-toolkit.mjs` is a pure proxy wrapper.

- **Multi-file deterministic hash (`web/vite.config.ts`):** Add a pure `filesContentHash(relPaths)` helper hashing `["public/vendor/verovio/verovio-wasm.wasm", "public/vendor/verovio/verovio-wasm.js", "public/vendor/verovio/verovio-toolkit.mjs"]` as `relPath + "\0" + bytes + "\0"` into a 12-character lowercase SHA-256 hex digest (returning `"dev"` if any file is absent), exposed via `define.__JIWA_VEROVIO_HASH__`.
- **Versioned URLs & self-contained cache (`web/src/engraver/adapters/verovioLoader.ts`):** Append `?v=<hash>` inside `resolveAssetUrl()` (skipping when undefined or `"dev"`) for all three Verovio assets so dynamic `import()` caches ESM module records by versioned URL. Add a compact self-contained Cache API helper (~25 lines) inside `verovioLoader.ts` targeting the same `jiwa-immutable-assets-v1` bucket with identical `status === 200`, non-opaque, non-blocking clone, stale pathname pruning, and zero-throw fallback semantics — preserving `architectureBoundary.test.ts` and `engraver/core/ports.ts` untouched.

### Decision 3: Subpath-Safe Offline Service Worker & Shared Bucket (`sw.js`, `main.ts`)

```mermaid
flowchart LR
  req["Same-origin GET"] --> nav{"HTML navigation?"}
  nav -- "Yes" --> netfirst["Network-first"]
  netfirst --> shell["jiwa-shell-v1 fallback"]
  nav -- "No" --> imm{"Versioned ?v= or assets/?"}
  imm -- "Yes" --> cachefirst["Cache-first"]
  cachefirst --> immbucket["jiwa-immutable-assets-v1"]
  imm -- "No" --> bypass["Direct network passthrough"]
```

- **Shared immutable bucket vs. dedicated shell bucket:** Share `jiwa-immutable-assets-v1` across `sw.js`, `assetCache.ts`, and `verovioLoader.ts` so mobile devices do not store two 13.7-megabyte copies (~27.5 megabytes total) and the very first reload after an un-controlled cold visit hits cache immediately. Isolate HTML navigations in a separate `jiwa-shell-v1` bucket.
- **Subpath-safe routing (`base: "./"`):** Derive `scopePath` from `self.registration.scope` (normalized with a trailing slash) and slice `rel = url.pathname.slice(scopePath.length)` for same-origin requests inside scope. Never root-anchor paths like `/jiwa-core.wasm` so GitHub Pages subpath hosting (`/jiwa/`) behaves identically to localhost.
- **Explicit bypass rules:** Immediately ignore `request.method !== "GET"`, `request.headers.has("range")` (prevents `206 Partial Content` `cache.put` failures on audio), cross-origin URLs, `rel === "sw.js"` (never self-cache), and unversioned `audio/*` assets.
- **Cache-first immutable vs. network-first HTML:**
  - Serve versioned (`v && v !== "dev"`) `jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, and `demos/*` cache-first from `jiwa-immutable-assets-v1`, storing `status === 200` non-opaque clones and pruning stale `?v=` entries for the same pathname via `event.waitUntil()`.
  - Serve Vite-hashed `assets/*` bundles cache-first from `jiwa-immutable-assets-v1` without pathname pruning because filenames carry unique content hashes and older tabs may lazy-load prior chunks.
  - Serve `request.mode === "navigate"` or `Accept: text/html` strictly **network-first** (updating `jiwa-shell-v1` on `status === 200`), falling back to cached navigation or scope root only on network error so stale HTML can never pair with mismatched binary hashes.
- **Lifecycle & deferred registration:** `install` calls `self.skipWaiting()` without precaching 13.7 megabytes of WASM; `activate` deletes legacy `jiwa-*` buckets outside the two active names and calls `self.clients.claim()`. In `web/src/main.ts`, skip registration during `import.meta.env.DEV` (protecting Vite HMR while staying active on `vite preview` and production), guard `"serviceWorker" in navigator`, register `./sw.js` with `{ updateViaCache: "none" }` after window `load`, and swallow all errors silently so Playwright's strict `console.error` check never trips.

### Decision 4: HTML-First Cold-Boot Indicator Promoted to Body (`index.html`, `main.ts`, `editor.css`)

`EditorShell.mount(appRoot)` synchronously calls `container.replaceChildren(app)` before `await Promise.all([coreLife.init(), engraver.init()])` and before Verovio measures SVG bounding boxes (`getBBox()`). Keeping the loader only inside `#app` would wipe it after ~50 milliseconds, whereas delaying `replaceChildren` would break live DOM layout measurement.

- **Instant HTML paint (`web/index.html`):** Render `<div class="jiwa-boot-loader" role="status" aria-live="polite">` inside `#app` with minimal inline critical styles using local system fonts and the archival-paper/indigo palette (zero external URLs, fonts, or CDNs).
- **Zero-flash body promotion (`web/src/main.ts`):** At the start of `bootstrap()`, select `.jiwa-boot-loader` from `appRoot` and call `document.body.append(bootLoader)` before invoking `await shell.mount(appRoot)`. Wrap `shell.mount(appRoot)` in `try { ... } finally { bootLoader?.remove(); }` so the indicator remains continuously visible until the engraved score mounts and always clears even if initialization throws.
- **Non-blocking CSS & reduced motion (`web/src/styles/editor.css`):** Style `.jiwa-boot-loader` as `position: fixed; inset: 0; pointer-events: none; z-index: var(--z-modal);` using the existing `tokens.css` z-index token (`50`, requiring zero edits to `tokens.css`) plus `@media (prefers-reduced-motion: reduce)` for the subtle spinner. Because `pointer-events: none` is enforced and `EditorShell.mount()` stays unmodified, zero clicks are blocked and zero existing shell tests break.

### Decision 5: Comprehensive Verification Beyond Minimal Oracle Regex

`scripts/goal-fast-boot-secular-demo-oracle.sh` Check 4 only verifies that `sw.js` or `assetCache.ts` exists and contains `"caches"` and `"jiwa-core.wasm"`. Additionally, `web/tsconfig.json` excludes `web/public/sw.js`. To eliminate silent production or Epic 4 E2E bugs, Epic 3 mandates three verification layers:

| Verification Layer | File / Command | Core Invariants Tested |
| :--- | :--- | :--- |
| **Core Asset Cache** | `web/src/core-client/__tests__/assetCache.test.ts` | Hit reuse, miss + clone integrity, scoped prune, non-200/opaque rejection, unversioned/`dev` bypass, throwing/missing `caches` fallback, `BrowserWasmLoader` streaming & fallback |
| **Verovio Loader** | `web/src/engraver/__tests__/verovioLoader.test.ts` | 12-char hex `__JIWA_VEROVIO_HASH__`, `?v=` on all 3 URLs, `verovio-wasm.wasm` cache hit/miss/prune/fallback, zero cross-domain imports |
| **Service Worker** | `node --check web/public/sw.js` + `sw.test.ts` | JS syntax validity, subpath `base: "./"` routing, cache-first immutable + stale prune, network-first HTML + offline fallback, Range/non-GET/cross-origin/self-SW bypass |

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Immutable Cache API wrapper in `core-client` integrated with streaming Go WASM bootstrap |
| **US-2** | **P0** | Phase 1 | Build-time `__JIWA_VEROVIO_HASH__` and self-contained Verovio Cache API loader preserving engraver boundaries |
| **US-3** | **P0** | Phase 2 | Subpath-safe offline Service Worker (`sw.js`) with network-first HTML and deferred non-blocking registration |
| **US-4** | **P0** | Phase 2 | HTML-first, non-blocking cold-boot status indicator promoted across `EditorShell.mount()` and cleared in `finally` |
| **US-5** | **P0** | Phase 3 | Deterministic unit tests (core cache, Verovio loader, SW routing), bundle budget check, and 5/7 oracle verification |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the independent verification contract for `qa-agent` and `seit-agent`.

- **AC-1 (US-1 — Immutable Cache Hit, Miss & Streaming Clone Integrity):** `web/src/core-client/assetCache.ts` exports `IMMUTABLE_ASSET_CACHE_NAME = "jiwa-immutable-assets-v1"` and `fetchImmutableCachedAsset()`. On a cache hit for a `?v=<hash>` URL, it returns the cached `Response` with `0` `fetch()` calls. On a cache miss, it fetches once, synchronously passes `response.clone()` to non-blocking `cache.put()` (without awaiting `cache.put()` before returning), and returns an unconsumed `Response` preserving headers (`Content-Type: application/wasm`).
- **AC-2 (US-1 — Stale-Version Pruning, Response Guards & Fallback):** `fetchImmutableCachedAsset()` caches only responses with `response.ok && response.status === 200 && response.type !== "opaque" && response.type !== "opaqueredirect"`, rejecting `206`, `404`, `500`, and opaque responses. Caching a new `?v=<new>` entry asynchronously deletes prior entries with matching `origin` and `pathname` while preserving unrelated asset keys. URLs without `?v=` or with `v=dev` skip `caches.open()` completely, and missing or throwing `globalThis.caches` (`SecurityError`, `QuotaExceededError`) degrades silently to plain `fetch()`.
- **AC-3 (US-1 — `BrowserWasmLoader` Integration & Barrel Safety):** `web/src/core-client/wasmLoader.ts` routes `this.wasmUrl` through `fetchImmutableCachedAsset()`, preserves `WebAssembly.instantiateStreaming()` when `Content-Type` includes `application/wasm` with `arrayBuffer()` fallback, and keeps `WasmRuntimeLoader`, `WasmCommandBridge`, `appendVersionQuery`, and `clearGoRuntimeTimeouts` signatures unchanged. `web/src/core-client/index.ts` exports `fetchImmutableCachedAsset` while `main.ts`, `wasmClient.ts`, and `wasmLoader.ts` keep direct imports so zero `wasmMcpClient` barrel retention occurs.
- **AC-4 (US-2 — Deterministic `__JIWA_VEROVIO_HASH__` Build Define):** `web/vite.config.ts` defines `__JIWA_VEROVIO_HASH__` as a deterministic 12-character lowercase hex SHA-256 digest over `public/vendor/verovio/verovio-wasm.wasm`, `verovio-wasm.js`, and `verovio-toolkit.mjs` (falling back to `"dev"` if any file is absent), while preserving existing `__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, `__JIWA_DEMO_HASH__`, and the 10-chunk `classifyManualChunk` topology.
- **AC-5 (US-2 — Versioned Self-Contained `VerovioWasmLoader` & Boundary Gate):** `web/src/engraver/adapters/verovioLoader.ts` appends `?v=<hash>` (omitted for `dev`/undefined) to `verovio-wasm.wasm`, `verovio-wasm.js`, and `verovio-toolkit.mjs`, and caches `verovio-wasm.wasm` in `jiwa-immutable-assets-v1` via a self-contained Cache API helper (hit reuse, non-blocking `clone()` put, scoped stale pruning, `status === 200` guard, zero-throw fallback). `web/src/engraver/__tests__/architectureBoundary.test.ts` passes with `0` cross-domain imports and `0` edits to `web/src/engraver/core/ports.ts`.
- **AC-6 (US-3 — Subpath-Safe `sw.js` Cache-First & Bypass Rules):** `web/public/sw.js` passes `node --check web/public/sw.js` and derives scope-relative paths from `self.registration.scope` (zero root-anchored `/jiwa-core.wasm` paths). It immediately bypasses non-`GET`, `Range`, cross-origin, `sw.js`, and unversioned `audio/*` requests. It serves versioned (`?v=<hash>`, `v !== "dev"`) `jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, and `demos/*` cache-first from `jiwa-immutable-assets-v1` with scoped stale-version pruning, and serves Vite-hashed `assets/*` cache-first without pathname pruning.
- **AC-7 (US-3 — Network-First HTML Navigation & Zero JS-to-WASM Skew):** `web/public/sw.js` handles HTML navigation requests (`request.mode === "navigate"` or `Accept: text/html`) strictly network-first, updating `jiwa-shell-v1` on `200 OK` responses and falling back to cached navigation or scope root only when offline or network fails. `install` invokes `self.skipWaiting()` without precaching WASM, and `activate` purges legacy `jiwa-*` buckets outside `jiwa-immutable-assets-v1` and `jiwa-shell-v1` before calling `self.clients.claim()`.
- **AC-8 (US-3 — Deferred Non-Blocking SW Registration):** `web/src/main.ts` registers `./sw.js` with `{ updateViaCache: "none" }` only when `!import.meta.env.DEV` and `"serviceWorker" in navigator`, deferred until `window` `load` (or immediately if `document.readyState === "complete"`), catching and swallowing rejections with `0` `console.error` calls and `0ms` blocking delay on `shell.mount()`.
- **AC-9 (US-4 — Continuous Non-Blocking Cold-Boot Indicator):** `web/index.html` renders an accessible `.jiwa-boot-loader` (`role="status" aria-live="polite"`) inside `#app` with minimal offline-safe inline critical CSS (`0` external URLs). `web/src/main.ts` promotes `.jiwa-boot-loader` to `document.body` before `await shell.mount(appRoot)` and removes it in `finally` on both success and failure. `web/src/styles/editor.css` styles `.jiwa-boot-loader` with `position: fixed`, `pointer-events: none`, `z-index: var(--z-modal)`, and `prefers-reduced-motion` support without touching `tokens.css` or breaking SVG `getBBox()`.
- **AC-10 (US-5 — Unit Test Suites & Existing Regression Gate):** New `web/src/core-client/__tests__/assetCache.test.ts` (plus Verovio loader hash/cache tests and `sw.js` routing tests) pass deterministically in Node Vitest. `npm --prefix web run typecheck && npm --prefix web run test` exits `0` with `0` regressions across `editorShell.test.ts`, `wasmClient.test.ts`, `gate2Parity.test.ts` (`< 300ms` cold boot), `architectureBoundary.test.ts`, and `ports.ts` (exact 15 `export interface` blocks).
- **AC-11 (US-5 — Entry Bundle Budget & Code-Splitting Gate):** `npm --prefix web run build` exits `0` with `0` circular-chunk warnings, `>= 4` split JS chunks (preserving the 10-chunk DAG), `web/dist/assets/index-*.js <= 163,840 B` raw (`<= 160 KB`) and `<= 61,440 B` gzipped (`<= 60 KB`), and `0` inlined legacy demo JSON.
- **AC-12 (US-5 — Goal Oracle 5/7 & Charter Path Guardrails):** `./scripts/goal-fast-boot-secular-demo-oracle.sh` reports `5/7` passing checks (`BIZWF_ORACLE_METRIC=71.43`, adding `check:wasm-cache-and-progressive-boot` to Checks 1, 2, 3, and 5). All committed/modified files stay strictly inside Charter Allowed Paths with zero edits to Forbidden/Protected paths (including ensuring `web/public/jiwa-core.wasm` is clean in `git status` after running the oracle).

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain & Internal Implementation Phases

All target files belong to one cohesive frontend runtime-caching and progressive-boot slice. Executing as **one bounded domain** (`web-wasm-cache-progressive-boot`) in three sequential phases prevents merge conflicts across `vite.config.ts`, `main.ts`, and tests while keeping each layer independently testable.

| Phase | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `web/src/core-client/{assetCache,wasmLoader,index}.ts`, `web/vite.config.ts`, `web/src/engraver/adapters/verovioLoader.ts` | Immutable Cache API wrapper, streaming WASM wiring, `__JIWA_VEROVIO_HASH__`, self-contained Verovio cache |
| **Phase 2** | `web/public/sw.js`, `web/src/main.ts`, `web/index.html`, `web/src/styles/editor.css` | Subpath-safe offline Service Worker, deferred SW registration, HTML-first promoted cold-boot loader |
| **Phase 3** | `web/src/core-client/__tests__/assetCache.test.ts`, Verovio & SW unit tests | Full unit coverage, `node --check web/public/sw.js`, build budget check, 5/7 oracle pass |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Entry Bundle (Raw)** | `web/dist/assets/index-*.js` raw bytes | ~95-99 KB | `<= 163,840 B` (160 KB) |
| **Entry Bundle (Gzip)** | `web/dist/assets/index-*.js` gzip-9 bytes | ~26-29 KB | `<= 61,440 B` (60 KB) |
| **Repeat-Visit WASM** | Network bytes for cached `?v=<hash>` WASM | `0 B` (Cache API hit) | Zero re-fetch on matching hash |
| **Mobile Cache Footprint** | Shared `jiwa-immutable-assets-v1` size | ~14 MB (single copy) | Zero duplicate copies or stale hashes |
| **Cold Boot Latency** | Gate #2 WASM cold-boot benchmark | `< 300ms` | `< 300ms` (`gate2Parity.test.ts`) |
| **Goal Oracle** | `goal-fast-boot-secular-demo-oracle.sh` | 5/7 checks (71.43%) | Zero regression on Checks 1, 2, 3, 5 |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Use the browser's native Cache API (`globalThis.caches`) and a compact hand-written vanilla Service Worker (~110 lines) rather than Workbox or `vite-plugin-pwa`. This adds zero npm dependencies, avoids build-time precache manifest bloat across the 13.7-megabyte binaries, preserves `base: "./"` GitHub Pages subpath safety, and keeps offline behavior transparent and auditable.
- **Strict Build-Release-Run Parity (12-Factor & `AGENTS.md` §1.3):** Every unbundled runtime asset (`jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, `demos/ode-to-joy.jiwa.json`) is addressed by its deterministic build-time SHA-256 content hash (`?v=<sha256>`). HTML navigation stays strictly network-first so a deployed release can never mix old HTML/JS with new WASM or vice versa.
- **Strict Option B & Offline-First Separation:** Zero external CDN URLs in HTML, inline CSS, TypeScript, or `sw.js`. Zero mutations to Go core (`pkg/core/**`), `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, or `web/src/engraver/core/ports.ts`.

### Operational Guardrails & Explicit Out-of-Scope Boundary

- **Oracle Side-Effect Warning (Charter Proof Gate):** Running `./scripts/goal-fast-boot-secular-demo-oracle.sh` copies a freshly compiled binary into `web/public/jiwa-core.wasm` during Check 1, which lies **outside** Charter Allowed Paths. Downstream SWE and SEiT stages must check `git status` after oracle runs and revert `web/public/jiwa-core.wasm` if dirty before handing off.
- **Deferred to Epic 4:** Playwright dual-viewport Desktop (1440x900) and Mobile (390x844) parity and lazy-chunk network verification (`web/e2e/fast-boot-and-secular-demo.spec.ts`, Oracle Checks 6 and 7).
- **Forbidden & Protected Paths (Zero Edits):** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/src/engraver/core/ports.ts`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.
