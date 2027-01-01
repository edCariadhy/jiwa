# 01. Destination Document — `wasm-asset-cache-and-progressive-boot`

> **Epic:** `wasm-asset-cache-and-progressive-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, `.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`, Vertical Epic 3 of 4)  
> **Workflow Track:** `--type fast` (focused web caching & progressive-boot slice: immutable Cache API wrapper in `core-client`, Verovio content-hash + self-contained Cache API adapter, lightweight offline-safe Service Worker, non-blocking cold-boot indicator, and unit tests)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `fast-boot-dual-viewport-and-secular-demo` (`.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`)
- **Rationale:** Directly satisfies `check:wasm-cache-and-progressive-boot` and Charter §4 (immutable repeat-visit WASM/Verovio Cache API + lightweight offline-safe Service Worker + non-blocking cold-boot indicator) while preserving engraver architecture boundaries, the 15-interface `ports.ts` ISP invariant, and the `<= 160 KB` raw / `<= 60 KB` gzipped entry bundle budget, leaving the final epic slot cleanly for dual-viewport Playwright E2E verification (checks 6 and 7).

## Target Paths

- `web/src/core-client/assetCache.ts`
- `web/src/core-client/wasmLoader.ts`
- `web/src/core-client/index.ts`
- `web/src/core-client/__tests__/assetCache.test.ts`
- `web/public/sw.js`
- `web/vite.config.ts`
- `web/src/engraver/adapters/verovioLoader.ts`
- `web/src/main.ts`
- `web/index.html`
- `web/src/styles/editor.css`

## Verification Criteria

- `web/src/core-client/assetCache.ts` implements an immutable Cache API wrapper for content-hashed assets (`jiwa-core.wasm?v=<hash>`, `wasm_exec.js?v=<hash>`) with cache-hit reuse, stale-version pruning, and graceful fallback when `globalThis.caches` is unavailable or throws.
- `web/public/sw.js` implements a lightweight offline-safe Service Worker that cache-first serves version-hashed `jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, and `demos/ode-to-joy.jiwa.json` via Cache API while keeping HTML navigation network-first so JS/WASM skew cannot occur.
- `web/vite.config.ts` defines `__JIWA_VEROVIO_HASH__` from `public/vendor/verovio/*` and `web/src/engraver/adapters/verovioLoader.ts` appends `?v=<hash>` and caches `verovio-wasm.wasm` via Cache API without importing from `web/src/core-client/` (preserving `web/src/engraver/__tests__/architectureBoundary.test.ts`).
- `web/src/main.ts` registers `./sw.js` non-blockingly and `web/index.html` + `web/src/styles/editor.css` render a clean, non-blocking cold-boot loading indicator inside `#app` that clears automatically once `EditorShell` mounts the score.
- `npm --prefix web run typecheck`, `npm --prefix web run test` (including new unit tests in `web/src/core-client/__tests__/assetCache.test.ts`), and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped and `>= 4` split JS chunks.
- `./scripts/goal-fast-boot-secular-demo-oracle.sh` passes `check:wasm-cache-and-progressive-boot` alongside the 4 already-passing checks (5/7 passing, `BIZWF_ORACLE_METRIC=71.43`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
1. **13.2 MB of Uncached WASM Binaries Re-Fetched Across Visits & Links:** Even after Epic 2 shrank `index-*.js` to `93 KB` raw across 10 split chunks, every repeat visit or subsequent WhatsApp `#s=` rehearsal link still relies solely on HTTP cache heuristics for `web/public/jiwa-core.wasm` (`7.8 MB` raw / `~2.2 MB` gzip) and `web/public/vendor/verovio/verovio-wasm.wasm` (`5.4 MB` raw), plus `wasm_exec.js` (`17 KB`), `verovio-wasm.js` (`77 KB`), `verovio-toolkit.mjs` (`14 KB`), and `demos/ode-to-joy.jiwa.json`.
2. **Unversioned Verovio Assets:** `web/vite.config.ts` computes content hashes for `jiwa-core.wasm`, `wasm_exec.js`, and `ode-to-joy.jiwa.json`, but `web/src/engraver/adapters/verovioLoader.ts` fetches `vendor/verovio/verovio-wasm.wasm`, `verovio-wasm.js`, and `verovio-toolkit.mjs` with no `?v=<sha256>` cache-buster, violating `AGENTS.md` §1.3 for Verovio runtime upgrades.
3. **Blank White Screen During Cold WASM Bootstrap:** `web/index.html` ships an empty `<div id="app"></div>`, and `EditorShell.mount()` replaces `#app` before `await Promise.all([coreLife.init(), engraver.init()])` finishes — leaving slow mobile connections looking frozen for 1–4 seconds on a cold visit.

### Target Outcome & Measurable Exit Criteria
Make repeat visits and subsequent `#s=` rehearsal links reuse content-hashed WASM, Verovio, and demo assets directly from the browser Cache API (backed by both an explicit immutable Cache API wrapper and a lightweight offline-safe Service Worker), while displaying a crisp, non-blocking cold-boot loading indicator until the score is mounted and ready.

- **Measurable Exit Criteria:**
  1. **Immutable Cache API Wrapper (`web/src/core-client/assetCache.ts`, `wasmLoader.ts`, `index.ts`):**
     - `fetchImmutableCachedAsset(url, options?)` checks a versioned Cache API bucket (`jiwa-immutable-assets-v1`) for exact-URL hits on `?v=<hash>` assets (`jiwa-core.wasm?v=<hash>`, `wasm_exec.js?v=<hash>`), caches only `response.ok` (`status === 200`) responses via `response.clone()`, asynchronously prunes stale `?v=<old>` entries matching the same pathname, and degrades transparently to plain `fetch()` if `globalThis.caches` is unavailable or throws (`SecurityError`, `QuotaExceededError`, private mode, Node/Vitest).
     - `BrowserWasmLoader.bootRuntime()` fetches `this.wasmUrl` through `assetCache.ts`, preserving `WebAssembly.instantiateStreaming(response.clone(), ...)` with `arrayBuffer()` fallback and zero change to `WasmRuntimeLoader` / `WasmCommandBridge` contracts.
  2. **Versioned & Cached Verovio Loader (`web/vite.config.ts`, `web/src/engraver/adapters/verovioLoader.ts`):**
     - `web/vite.config.ts` defines `__JIWA_VEROVIO_HASH__` as a deterministic 12-char SHA-256 over `public/vendor/verovio/*` (`verovio-wasm.wasm`, `verovio-wasm.js`, `verovio-toolkit.mjs`), falling back to `"dev"` if absent.
     - `VerovioWasmLoader` appends `?v=<hash>` to all three Verovio asset URLs and caches `verovio-wasm.wasm` via a self-contained Cache API helper inside `verovioLoader.ts` (zero imports from `web/src/core-client/`, keeping `architectureBoundary.test.ts` green).
  3. **Lightweight Offline-Safe Service Worker (`web/public/sw.js`, `web/src/main.ts`):**
     - `web/public/sw.js` intercepts same-origin `GET` requests:
       - **Cache-first** (with stale-pathname pruning) for version-hashed (`?v=...`) `jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, and `demos/ode-to-joy.jiwa.json`, plus Vite-hashed `/assets/*` bundles.
       - **Network-first** (with offline cache fallback) for HTML navigations (`request.mode === "navigate"` or `Accept: text/html`) so a stale `index.html` can never pair with mismatched JS/WASM hashes.
       - Relative path matching (pathname suffix/pattern, never root-anchored `/jiwa-core.wasm`) so GitHub Pages subpath deployments (`base: "./"`) work identically to localhost.
     - `web/src/main.ts` registers `./sw.js` asynchronously and non-blockingly (guarded by `"serviceWorker" in navigator`, errors swallowed cleanly so registration never blocks boot).
  4. **Non-Blocking Cold-Boot Loading Indicator (`web/index.html`, `web/src/styles/editor.css`, `web/src/main.ts`):**
     - `web/index.html` renders a minimal, accessible (`role="status" aria-live="polite"`) `.jiwa-boot-loader` inside `#app` for immediate first paint before JS downloads.
     - The indicator remains visible across `coreLife.init()` + `engraver.init()` (without breaking `getBBox()` DOM layout on `.jiwa-sheet`) and clears automatically once `EditorShell.mount()` finishes rendering the score.
  5. **Verification & Oracle Gates:**
     - `web/src/core-client/__tests__/assetCache.test.ts` covers cache hit reuse, cache miss + store, stale-version pruning for the same pathname, non-200 rejection (not cached), unversioned (`dev`) bypass, and graceful fallback when `globalThis.caches` is missing or throws.
     - `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw / `<= 60 KB` gzipped and `>= 4` split JS chunks, preserving the 15-interface `ports.ts` ISP invariant and Gate #2 `< 300ms` cold-boot budget.
     - `./scripts/goal-fast-boot-secular-demo-oracle.sh` passes `5/7` checks (`BIZWF_ORACLE_METRIC=71.43`), adding `check:wasm-cache-and-progressive-boot` to the 4 already-passing checks.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single cohesive web caching & progressive-boot slice confined to `web/src/core-client/`, `web/src/engraver/adapters/verovioLoader.ts`, `web/public/sw.js`, `web/vite.config.ts`, `web/src/main.ts`, `web/index.html`, `web/src/styles/editor.css`, and unit tests. Zero Go core (`pkg/core/`), `contracts/`, or `ports.ts` mutations.
- **`dev_needed: true` | `fe_needed: true`**: Requires implementing `assetCache.ts`, `sw.js`, Vite Verovio hashing, `verovioLoader.ts` Cache API integration, cold-boot indicator markup/CSS/lifecycle, and Vitest unit tests.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. Cache lookup is stateless cache-first read-through with async stale-key pruning, SW lifecycle is standard browser `install`/`activate`/`fetch`, and the boot loader is a single mount-until-ready overlay.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/editor/adapters/editorShell.ts`, `web/src/core-client/wasmLoader.ts`, `web/src/engraver/adapters/verovioLoader.ts`, `web/src/engraver/__tests__/architectureBoundary.test.ts`, `web/vite.config.ts`, and `web/dist/assets/` surfaced **five concrete engineering hazards**:

1. **Premature Boot-Indicator Wipe in `EditorShell.mount()` (`editorShell.ts:371` vs `:415`):**
   - *Empirical finding:* `EditorShell.mount(container)` executes `container.replaceChildren(app)` synchronously at line 371 — **before** `await Promise.all([this.deps.coreLife.init(), this.deps.engraver.init()])` at line 415. Putting a static loader only in `web/index.html` inside `#app` would cause it to disappear after ~50ms when JS mounts the empty shell, leaving a blank white canvas during the entire 13.2 MB cold WASM + Verovio download. Conversely, deferring `container.replaceChildren(app)` until after `mount()` would break Verovio's SVG `getBBox()` calls that require the viewport to be attached to the live DOM.
   - *Decision:* Keep `.jiwa-boot-loader` inside `#app` in `web/index.html` for instant HTML first paint, and in `web/src/main.ts` preserve/re-attach (or float) that non-blocking overlay on `#app` across `await shell.mount(appRoot)` — removing it cleanly in `finally` once `shell.mount()` resolves — so the live SVG viewport can measure `getBBox()` underneath while the user sees a continuous, non-blocking loading indicator from byte 0 until the engraved score is ready.
2. **Engraver Domain Firewall (`architectureBoundary.test.ts:73-79`):**
   - *Empirical finding:* `web/src/engraver/__tests__/architectureBoundary.test.ts` explicitly fails if any production file under `web/src/engraver/**` imports from `/core-client/`, `/editor/`, `/playback/`, or `pkg/core`.
   - *Decision:* Do **not** import `web/src/core-client/assetCache.ts` from `web/src/engraver/adapters/verovioLoader.ts`. Keep `verovioLoader.ts` self-contained (~25 lines of Cache API lookup/put/prune with `try/catch` fallback) using the same `jiwa-immutable-assets-v1` cache namespace and `?v=<__JIWA_VEROVIO_HASH__>` key convention.
3. **Subpath Deployment (`base: "./"`) & JS↔WASM Skew Prevention in `sw.js`:**
   - *Empirical finding:* `web/vite.config.ts` builds with `base: "./"` for GitHub Pages subpath hosting (`/jiwa/`), and `wasmLoader.ts` / `verovioLoader.ts` resolve assets relative to the document base. A Service Worker matching `/jiwa-core.wasm` from root would miss every subpath request, while caching `index.html` cache-first would reintroduce JS↔WASM version skew.
   - *Decision:* Match cacheable immutable assets in `web/public/sw.js` by pathname suffix + presence of `?v=` (plus Vite-hashed `/assets/` chunks), prune older `?v=` entries for the same pathname asynchronously, and enforce strict **network-first** handling for HTML navigation requests.
4. **Streaming WASM Instantiation & Cache API `Response` Cloning:**
   - *Empirical finding:* `wasmLoader.ts:137-146` calls `WebAssembly.instantiateStreaming(response.clone(), go.importObject)` and falls back to `response.arrayBuffer()`. Storing a consumed `Response` in Cache API throws `TypeError: Response body is already used`, and caching a non-200 error page would brick offline/repeat boots permanently.
   - *Decision:* In `assetCache.ts`, only cache `response.ok && response.status === 200` responses, always pass `response.clone()` to `cache.put()`, never block returning the response on async stale-key pruning, and keep `instantiateStreaming` + `arrayBuffer()` fallback intact.
5. **Node/Vitest Safety & Entry Bundle Budget Headroom:**
   - *Empirical finding:* Vitest runs in `environment: "node"` where `globalThis.caches` and `navigator.serviceWorker` are undefined, and `web/dist/assets/index-D89s36SC.js` is currently `93 KB` raw (`<= 160 KB` raw / `<= 60 KB` gzipped budget).
   - *Decision:* Guard all `globalThis.caches` and `navigator.serviceWorker` accesses cleanly with zero-throw fallbacks, and keep `assetCache.ts` + SW registration minimal (`< 4 KB` raw) so `index-*.js` remains `< 100 KB` raw with wide budget margin.

---

## Nominated Research Council Experts

`nominated_personas: ["web-caching-and-service-worker-architect", "wasm-runtime-and-engraver-boundary-architect", "qa-verification-engineer"]`

1. **`web-caching-and-service-worker-architect`**: Audits `web/public/sw.js` and `web/src/core-client/assetCache.ts` for subpath-safe (`base: "./"`) cache routing, zero JS↔WASM version skew (network-first HTML navigation vs cache-first `?v=<hash>` immutable assets), stale-version pruning, and offline/private-mode resilience.
2. **`wasm-runtime-and-engraver-boundary-architect`**: Reviews `wasmLoader.ts` streaming instantiation with cached `Response` clones, `__JIWA_VEROVIO_HASH__` computation in `vite.config.ts`, self-contained Cache API integration in `verovioLoader.ts` preserving `architectureBoundary.test.ts`, and non-blocking cold-boot overlay compatibility with `EditorShell.mount()` / SVG `getBBox()`.
3. **`qa-verification-engineer`**: Reviews `web/src/core-client/__tests__/assetCache.test.ts` coverage (hit/miss/prune/non-200/fallback), entry bundle budget (`<= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks), and the 5/7 oracle pass bar (`check:wasm-cache-and-progressive-boot` + existing 4 checks).
