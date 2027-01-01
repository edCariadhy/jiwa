# 05a. TRD II — Domain & Essential Complexity Design (`web-wasm-cache-progressive-boot`)

> **Epic:** `wasm-asset-cache-and-progressive-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `web-wasm-cache-progressive-boot` *(single cohesive Wave 1 domain ordered across 3 internal phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`web-wasm-cache-progressive-boot`)  
> **State Diagram:** `state_diagram_needed: false` *(deliberate opt-out matching `01`, `02b`, and `04a`: cache lookup is stateless read-through with async stale pruning, the Service Worker uses standard browser install/activate/fetch hooks, and the boot loader is a single mount-until-ready overlay)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_core_client` and `web_engraver` each allow only `web_contracts`; `verovioLoader.ts` must never import from `web/src/core-client/`)  
> **Exclusive Write Scope:** `web/src/core-client/assetCache.ts`, `web/src/core-client/wasmLoader.ts`, `web/src/core-client/index.ts`, `web/vite.config.ts`, `web/src/engraver/adapters/verovioLoader.ts`, `web/public/sw.js`, `web/src/progressiveBoot.ts`, `web/src/main.ts`, `web/index.html`, `web/src/styles/editor.css`, `web/src/core-client/__tests__/assetCache.test.ts`, `web/src/engraver/__tests__/verovioLoader.test.ts`, `web/src/__tests__/sw.test.ts`, `web/src/__tests__/progressiveBoot.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/editor/adapters/editorShell.ts`, `web/src/engraver/core/**`, `web/src/styles/tokens.css`, `web/e2e/**`, `web/public/jiwa-core.wasm`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Repeat visits and shared rehearsal links still depend on fragile browser cache heuristics for nearly fourteen megabytes of WebAssembly binaries and leave slow mobile visitors staring at a blank screen during cold boot. This design separates pure cache-key normalization, response eligibility, route classification, and boot-overlay lifecycle logic from browser storage, worker events, and build hashing. The trade-off is duplicating twenty-five lines of cache lookup inside the Verovio loader so engraving boundaries stay airtight while sharing one compact cache bucket.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Shared Immutable Bucket** | `jiwa-immutable-assets-v1` across core loader, Verovio loader, and worker |
| **Zero-Skew Strategy** | Network-first HTML in `jiwa-shell-v1`, `?v=<12-hex>` binary keys |
| **Engraver Boundary** | Self-contained Cache API helper in `verovioLoader.ts` (zero cross-domain imports) |
| **Streaming Preservation** | Synchronous `response.clone()` before async `cache.put()` and MIME guard |
| **Cold-Boot UX** | HTML-first overlay promoted to `body` and removed in `finally` |
| **Oracle & Bundle Bar** | Advance oracle to 5/7 (71.43%); entry chunk under 160 KB raw |

---

## Worked Example (Cold Cellular Visit, Repeat Link & Binary Upgrade)

1. **Byte-zero mobile first paint:** Choir singer Nadia opens a shared rehearsal link on a 390-pixel phone over cellular data. Before any JavaScript downloads, `web/index.html` paints the archival-paper boot status indicator inside `#app` using minimal local inline styles.
2. **Non-blocking streaming bootstrap:** `main.ts` promotes `.jiwa-boot-loader` onto `document.body` so the editor shell can mount and measure SVG layout underneath. In parallel, `BrowserWasmLoader` streams the 8.09-megabyte Go core binary and `VerovioWasmLoader` loads the 5.64-megabyte Verovio binary, cloning each `200 OK` response into `jiwa-immutable-assets-v1` without blocking compilation.
3. **Clean score reveal and deferred worker:** When `shell.mount(appRoot)` finishes (or throws), the `finally` handler removes the boot overlay. Once the window finishes loading in production or preview builds, `ServiceWorkerRegistrar` quietly registers `./sw.js` with zero boot delay.
4. **Instant repeat rehearsal link:** Five minutes later, Nadia taps a second rehearsal link. The Service Worker fetches fresh HTML network-first, while Go core, Verovio assets, `wasm_exec.js`, demo JSON, and Vite chunks serve directly from `jiwa-immutable-assets-v1` with zero network downloads.
5. **Safe binary upgrade:** When maintainer Adi ships an updated binary with a new 12-character hash, network-first HTML loads the new entry bundle, both loaders miss on the new query string, store the updated binary, and asynchronously prune the superseded hash for that exact origin and pathname.

---

## 1. First-Principles Domain Invariants

Before naming Vite, Cache API, or DOM elements, this bounded domain is governed by four pure transitions and seven irreducible invariants:

```text
KeyParse:       (RawUrl, BaseUrl) -> VersionedAssetKey | Bypass
CacheLookup:    (BucketState, VersionedAssetKey) x FetchResult -> (BucketState', Response)
SwRoute:        (Method, Headers, ScopeUrl, RequestUrl) -> Bypass | NetworkFirstHtml | CacheFirstPrune | CacheFirstKeep
BootOverlay:    (OverlayState: InApp | Promoted | Removed) x (Promote | MountSettled) -> OverlayState'
```

### 1.1 Irreducible Domain Truths

1. **Single Shared Immutable Bucket (`AC-1`, `AC-5`, `AC-6`):**
   - `assetCache.ts`, `verovioLoader.ts`, and `sw.js` MUST all write versioned binaries to `jiwa-immutable-assets-v1` using exact normalized `URL.href` keys.
   - Sharing one bucket prevents mobile browsers from duplicating 13.7 megabytes of WebAssembly binaries and makes the very first reload after an un-controlled cold visit a guaranteed cache hit.
2. **Strict Version Eligibility & Zero-Skew HTML (`AC-2`, `AC-6`, `AC-7`):**
   - Only URLs carrying a trimmed non-empty query parameter `v` with `v !== "dev"` are eligible for immutable caching.
   - Unversioned URLs and `v=dev` MUST bypass Cache API completely (zero `caches.open()` calls).
   - HTML navigations (`mode === "navigate"` or `Accept` containing `text/html`) MUST always run network-first against `jiwa-shell-v1` so a stale `index.html` can never pair with mismatched JS or WASM hashes.
3. **Response Integrity & Non-Blocking Streaming (`AC-1`, `AC-2`, `AC-3`):**
   - Only responses satisfying `response.ok && response.status === 200 && response.type !== "opaque" && response.type !== "opaqueredirect"` may be cached (`206`, `404`, `500`, and opaque responses are never stored).
   - Every cache write MUST synchronously capture `response.clone()` **before** returning `response` and run `cache.put()` asynchronously so `WebAssembly.instantiateStreaming()` overlaps network download without buffering.
   - `BrowserWasmLoader` MUST invoke `instantiateStreaming(response.clone(), ...)` only when `Content-Type` includes `application/wasm`, preserving the `arrayBuffer()` fallback if MIME checks or streaming fail.
4. **Origin-and-Pathname Scoped Pruning (`AC-2`, `AC-5`, `AC-6`):**
   - Storing a new versioned asset MUST asynchronously prune only prior entries in `jiwa-immutable-assets-v1` matching identical `origin` and `pathname` with a different `href`.
   - Sibling assets (`wasm_exec.js`, other origins) and Vite-hashed `assets/*` chunks MUST never be pruned by stale-version cleanup.
5. **Zero-Throw Storage & Registration Degradation (`AC-2`, `AC-5`, `AC-8`):**
   - Missing `globalThis.caches`, private-mode `SecurityError`, `QuotaExceededError`, missing `navigator.serviceWorker`, or rejected SW registration MUST degrade silently with zero uncaught errors and zero `console.error` calls.
6. **Subpath & Domain-Boundary Integrity (`AC-3`, `AC-4`, `AC-5`, `AC-6`):**
   - All URL resolution and Service Worker route matching MUST stay relative to document base or `self.registration.scope` (zero root-anchored `/jiwa-core.wasm` literals) so GitHub Pages subpath hosting (`base: "./"`) matches localhost.
   - `web/src/engraver/adapters/verovioLoader.ts` MUST contain zero imports from `web/src/core-client/`, zero external URLs outside `127.0.0.1`, and zero edits to `web/src/engraver/core/ports.ts`.
   - `main.ts`, `wasmClient.ts`, and `wasmLoader.ts` MUST keep direct relative imports rather than importing `core-client/index.ts`, preventing `WasmMcpClient` from entering `index-*.js`.
7. **Continuous Non-Blocking Cold-Boot Lifecycle (`AC-9`):**
   - `.jiwa-boot-loader` MUST paint from `web/index.html` with zero external URLs, promote to `document.body` before `EditorShell.mount()` clears `#app`, enforce `pointer-events: none` so clicks and SVG `getBBox()` stay unblocked, and always remove inside `finally` on both success and failure.

---

## 2. Essential Complexity (Pure Domain Core)

`pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/**`, and `web/src/engraver/core/**` remain 100% frozen. All new essential complexity consists of small, pure, zero-I/O value objects and decision policies (every method `<= 50` LOC, nesting `<= 3`, flat early returns):

### 2.1 `VersionedAssetKey` Value Object (`web/src/core-client/assetCache.ts`)

Immutable value object normalizing relative URLs across root, subpath, and Node environments and enforcing origin-and-pathname scoped stale matching:

```ts
export class VersionedAssetKey {
  public readonly href: string;
  public readonly origin: string;
  public readonly pathname: string;
  public readonly version: string;

  private constructor(url: URL, version: string) {
    this.href = url.href;
    this.origin = url.origin;
    this.pathname = url.pathname;
    this.version = version;
    Object.freeze(this);
  }

  public static parse(rawUrl: string, baseUrl?: string): VersionedAssetKey | null {
    const resolvedBase = resolveBaseUrl(baseUrl);
    let parsed: URL;
    try {
      parsed = new URL(rawUrl, resolvedBase);
    } catch {
      return null;
    }
    const version = parsed.searchParams.get("v")?.trim() ?? "";
    if (!version || version === "dev") {
      return null;
    }
    return new VersionedAssetKey(parsed, version);
  }

  public isStaleVariantOf(candidateUrl: string): boolean {
    let candidate: URL;
    try {
      candidate = new URL(candidateUrl);
    } catch {
      return false;
    }
    return (
      candidate.origin === this.origin &&
      candidate.pathname === this.pathname &&
      candidate.href !== this.href
    );
  }
}
```

### 2.2 `CacheableResponsePolicy` Specification (`web/src/core-client/assetCache.ts`)

Pure predicate class encapsulating response storage eligibility and streaming MIME safety:

```ts
export class CacheableResponsePolicy {
  public isCacheable(response: Response): boolean {
    if (!response.ok || response.status !== 200) {
      return false;
    }
    return response.type !== "opaque" && response.type !== "opaqueredirect";
  }

  public supportsStreamingWasm(response: Response): boolean {
    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    return contentType.includes("application/wasm");
  }
}
```

### 2.3 Pure Multi-File Hash Policy (`filesContentHash` in `web/vite.config.ts`)

Pure deterministic digest over the ordered Verovio vendor file list `["public/vendor/verovio/verovio-wasm.wasm", "public/vendor/verovio/verovio-wasm.js", "public/vendor/verovio/verovio-toolkit.mjs"]`:
- Streams `${relPath}\0` + file bytes + `\0` into SHA-256 and returns the 12-character lowercase hex prefix.
- Returns `"dev"` cleanly if any listed path is absent, avoiding `ENOENT` failures in partial checkouts.
- Exported alongside `VEROVIO_VENDOR_FILES` so `verovioLoader.test.ts` can verify determinism, 1-byte sensitivity across all 3 files, and missing-file fallback directly.

### 2.4 Pure Service Worker Route Classifier (`web/public/sw.js`)

Pure decision table taking `(method, headers, scopeUrl, requestUrl)` and returning one of four deterministic routes with zero root-anchored paths:

| Route Class | Pure Predicate (Scope-Relative `rel`) | Cache Bucket | Stale Prune |
| :--- | :--- | :--- | :---: |
| **Bypass** | Non-`GET`, `Range`, cross-origin, `sw.js`, `audio/*` | None | No |
| **Network-First HTML** | `mode === "navigate"` or `Accept` has `text/html` | `jiwa-shell-v1` | Overwrite URL |
| **Versioned Immutable** | Valid `?v=` (`!== "dev"`) on WASM, shim, Verovio, demos | `jiwa-immutable-assets-v1` | Same pathname |
| **Vite Hashed Chunks** | `rel.startsWith("assets/")` | `jiwa-immutable-assets-v1` | No |

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser Cache API I/O, `fetch()`, dynamic ES `import()`, Service Worker event listeners, Vite build defines, and DOM overlay manipulation stay isolated inside thin adapter modules:

### 3.1 Core Client Cache & Streaming WASM Loader (`web/src/core-client/`)

- **`web/src/core-client/assetCache.ts`:**
  - Exports `IMMUTABLE_ASSET_CACHE_NAME = "jiwa-immutable-assets-v1"`, `VersionedAssetKey`, `CacheableResponsePolicy`, `ImmutableAssetCache`, `ImmutableAssetCacheOptions`, and `fetchImmutableCachedAsset(url, options?)`.
  - `ImmutableAssetCache.fetch(url)` resolves `VersionedAssetKey.parse(url, baseUrl)`. When `null` or `cachesImpl` is unavailable, calls `fetchImpl(url, requestInit)` directly (`0` calls to `caches.open`).
  - On eligible keys, opens `cacheName` and queries `cache.match(key.href)` inside `try/catch`; on hit returns the cached `Response` (`0` fetches).
  - On miss, executes `fetchImpl(url, requestInit)`. When `policy.isCacheable(response)` is true, synchronously captures `const cacheClone = response.clone()`, schedules `void this.storeAndPrune(cache, key, cacheClone)` without awaiting it, and returns `response` immediately.
  - `storeAndPrune` runs `cache.put(key.href, cacheClone)` followed by `cache.keys()` and deletes every key where `key.isStaleVariantOf(entry.url)`, swallowing any `QuotaExceededError` or `SecurityError`.
- **`web/src/core-client/wasmLoader.ts`:**
  - Extends `WasmRuntimeConfig` locally via `BrowserWasmLoaderConfig` (adding optional `fetchImpl`, `cachesImpl`, `baseUrl`) so `web/src/core-client/types.ts` stays untouched and `BrowserWasmLoader` is hermetically testable in Node.
  - Routes `this.wasmUrl` through `fetchImmutableCachedAsset(this.wasmUrl, { fetchImpl, cachesImpl, baseUrl })`.
  - Checks `typeof WebAssembly.instantiateStreaming === "function"` and `CacheableResponsePolicy.supportsStreamingWasm(response)` before calling `WebAssembly.instantiateStreaming(response.clone(), go.importObject)`, falling back cleanly to `response.arrayBuffer()` + `WebAssembly.instantiate`.
  - Preserves exact signatures for `WasmRuntimeLoader`, `WasmCommandBridge`, `appendVersionQuery`, and `clearGoRuntimeTimeouts`.
- **`web/src/core-client/index.ts`:**
  - Re-exports `IMMUTABLE_ASSET_CACHE_NAME`, `fetchImmutableCachedAsset`, and `type ImmutableAssetCacheOptions`.
  - `main.ts`, `wasmClient.ts`, and `wasmLoader.ts` keep direct relative imports so `WasmMcpClient` is never pulled into `index-*.js`.

### 3.2 Vite Hashing & Self-Contained Verovio Adapter (`web/vite.config.ts`, `verovioLoader.ts`)

- **`web/vite.config.ts`:**
  - Adds `VEROVIO_VENDOR_FILES` and `filesContentHash(relPaths, rootDir)` and exposes `__JIWA_VEROVIO_HASH__: JSON.stringify(filesContentHash(VEROVIO_VENDOR_FILES))` in `define`.
  - Leaves `__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, `__JIWA_DEMO_HASH__`, `base: "./"`, `assetsDir: "assets"`, and `classifyManualChunk` 100% intact.
- **`web/src/engraver/adapters/verovioLoader.ts`:**
  - Zero imports from `web/src/core-client/`, `/editor/`, `/playback/`, or `pkg/core`; zero external URLs outside `"http://127.0.0.1/"`; zero `TODO`/`FIXME` markers.
  - Exports `resolveVerovioAssetUrl(relativePath, assetBaseUrl?, versionHash?)`, appending `?v=<trimmed>` to `verovio-wasm.js`, `verovio-toolkit.mjs`, and `verovio-wasm.wasm` (omitted when undefined or `"dev"`).
  - Extends `VerovioLoaderConfig` with optional `verovioHash`, `fetchImpl`, `cachesImpl`, and `importModule` (defaulting to native dynamic `import(/* @vite-ignore */ url)`).
  - Includes a self-contained ~25-line Cache API helper targeting `"jiwa-immutable-assets-v1"` with identical `200 OK` non-opaque guards, synchronous `response.clone()`, non-blocking `cache.put()`, origin-and-pathname stale pruning, `{ credentials: "same-origin" }`, and swallowed `try/catch` fallback.

### 3.3 Subpath-Safe Offline Service Worker (`web/public/sw.js`)

- Standalone vanilla ES2022 JS (`<= 140` LOC, verified via `node --check web/public/sw.js`).
- Derives `scopeUrl` from `self.registration.scope` with trailing slash and slices `rel = url.pathname.slice(scopeUrl.pathname.length)` (zero root-anchored asset strings).
- `install`: invokes `event.waitUntil(self.skipWaiting())` with zero binary precaching.
- `activate`: purges only legacy `jiwa-*` buckets outside `{"jiwa-immutable-assets-v1", "jiwa-shell-v1"}` (leaving unrelated third-party caches untouched) and calls `self.clients.claim()`.
- `fetch`:
  - Immediately returns (bypass) for non-`GET`, `Range`, cross-origin, out-of-scope, `sw.js`, and `audio/*` requests.
  - Serves HTML navigations strictly network-first, updating `jiwa-shell-v1` on `200 OK` non-opaque clones via `event.waitUntil()`, and falling back on network error to `match(request.url)` -> `match(scopeUrl.href)` -> `match(new URL("index.html", scopeUrl).href)`.
  - Serves versioned runtime assets (`jiwa-core.wasm`, `wasm_exec.js`, `vendor/verovio/*`, `demos/*` with valid `?v=`) cache-first from `jiwa-immutable-assets-v1` with `event.waitUntil()` same-pathname stale pruning.
  - Serves Vite `assets/*` cache-first from `jiwa-immutable-assets-v1` with pruning disabled so concurrent tabs can still lazy-load prior chunks.

### 3.4 Progressive Cold-Boot Adapter & Entry Wiring (`web/index.html`, `editor.css`, `progressiveBoot.ts`, `main.ts`)

- **`web/index.html`:**
  - Renders `<div class="jiwa-boot-loader" role="status" aria-live="polite" data-testid="boot-loader">` inside `#app` with minimal offline-safe inline critical styles (`#FCFCFA` paper, `#161748` indigo ink, local system sans stack, subtle spinner, `prefers-reduced-motion`, zero external URLs).
- **`web/src/styles/editor.css`:**
  - Styles `.jiwa-boot-loader` using `position: fixed; inset: 0; pointer-events: none; z-index: var(--z-modal);`, existing `tokens.css` variables (`--bg-canvas`, `--ink-primary`, `--text-muted`, `--border-subtle`), and `@media (prefers-reduced-motion: reduce)` with zero edits to `tokens.css`.
- **`web/src/progressiveBoot.ts`:**
  - `BootLoaderOverlay` promotes `.jiwa-boot-loader` from `#app` onto `document.body` before `EditorShell.mount(appRoot)` runs `container.replaceChildren(app)` and removes it idempotently in `finally` (on both resolution and rejection).
  - `ServiceWorkerRegistrar` skips when `isDev === true` or `"serviceWorker" in nav` is false, defers registration until window `load` (or immediately if `document.readyState === "complete"`), calls `register("./sw.js", { updateViaCache: "none" })`, and swallows rejections with zero `console.error` calls.
  - `runProgressiveMount(appRoot, mountFn, doc)` coordinates `promote()` -> `try { await mountFn(appRoot); } finally { overlay.remove(); }`.
- **`web/src/main.ts`:**
  - Wraps `shell.mount(appRoot)` in `runProgressiveMount(...)`, schedules `new ServiceWorkerRegistrar({ isDev: import.meta.env.DEV }).schedule()`, and guards top-level bootstrap cleanly with zero changes to `editorShell.ts`.

---

## 4. SOLID Interface Contracts & API Schemas

All new interfaces strictly obey **ISP (`<= 4` methods per interface)** and **DIP (policies own narrow ports)** while leaving `web/src/editor/domain/ports.ts` (15 interfaces) and `web/src/engraver/core/ports.ts` (6 interfaces) completely frozen:

### 4.1 Immutable Asset Cache Ports (`web/src/core-client/assetCache.ts` — `<= 4` members)

```ts
export const IMMUTABLE_ASSET_CACHE_NAME = "jiwa-immutable-assets-v1";

export interface ImmutableAssetCacheOptions {
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
  readonly baseUrl?: string;
  readonly cacheName?: string;
  readonly requestInit?: RequestInit;
}

export interface AssetCacheFetcherPort {
  fetch(url: string): Promise<Response>;
}

export async function fetchImmutableCachedAsset(
  url: string,
  options?: ImmutableAssetCacheOptions,
): Promise<Response>;
```

### 4.2 Loader & Progressive Boot Ports (`wasmLoader.ts`, `verovioLoader.ts`, `progressiveBoot.ts` — `<= 4` methods each)

```ts
/** Backwards-compatible loader config in web/src/core-client/wasmLoader.ts */
export interface BrowserWasmLoaderConfig extends WasmRuntimeConfig {
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
  readonly baseUrl?: string;
}

/** Backwards-compatible config in web/src/engraver/adapters/verovioLoader.ts */
export interface VerovioLoaderConfig {
  readonly assetBaseUrl?: string;
  readonly verovioHash?: string;
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
  readonly importModule?: (url: string) => Promise<unknown>;
}

export function resolveVerovioAssetUrl(
  relativePath: string,
  assetBaseUrl?: string,
  versionHash?: string,
): string;

/** Narrow SW registration port in web/src/progressiveBoot.ts (1 method <= 4 ISP) */
export interface ServiceWorkerContainerLike {
  register(
    scriptURL: string,
    options?: { readonly updateViaCache?: "imports" | "all" | "none" },
  ): Promise<unknown>;
}

/** Narrow boot overlay contract in web/src/progressiveBoot.ts (3 methods <= 4 ISP) */
export interface BootOverlayHandle {
  promote(): boolean;
  remove(): void;
  isConnected(): boolean;
}
```

- **ISP Audit:** Every new interface (`AssetCacheFetcherPort` = 1, `ServiceWorkerContainerLike` = 1, `BootOverlayHandle` = 3) stays strictly `<= 4` methods.
- **Frozen Contracts Audit:** `web/src/editor/domain/ports.ts` (15 interfaces), `web/src/engraver/core/ports.ts` (6 interfaces), and `web/src/core-client/types.ts` stay 100% untouched.

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Domain Enforcement in `web-wasm-cache-progressive-boot` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm or Go dependencies; native Cache API and vanilla `sw.js` |
| **III–IV. Config & Backing Services** | Zero external CDNs; relative `./` base works offline and on subpaths |
| **V. Build, Release, Run** | Deterministic 12-hex SHA-256 hashes for Go core, shim, Verovio, demos |
| **VI. Stateless Processes** | `pkg/core/**` and domain cores stay pure; cache state is disposable |
| **IX. Disposability** | `finally` overlay removal, `skipWaiting`/`claim`, zero-throw storage fallback |
| **X. Dev/Prod Parity** | SW skipped only in Vite HMR `DEV`; active in `preview` and production |
| **XI. Deterministic Test Contracts** | Injected `fetchImpl`/`cachesImpl`, `node --check`, `data-testid="boot-loader"` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new class owns explicit invariants and behavioral methods — zero anemic `0`-method data structs:

1. **Value Object — `VersionedAssetKey` (`web/src/core-client/assetCache.ts`):** Frozen immutable value object encapsulating relative URL resolution, trimmed `?v=` eligibility (`dev` rejection), and `isStaleVariantOf(candidateUrl)` same-origin/same-pathname comparison so pruning never deletes sibling assets or foreign origins.
2. **Specification / Policy — `CacheableResponsePolicy` (`web/src/core-client/assetCache.ts`):** Encapsulates `isCacheable(response)` (strict `200 OK` non-opaque guard) and `supportsStreamingWasm(response)` (`application/wasm` MIME guard), eliminating scattered ad-hoc status checks across cache and loader paths.
3. **Cache-Aside Coordinator — `ImmutableAssetCache` (`web/src/core-client/assetCache.ts`):** Coordinates read-through lookup, synchronous response cloning before non-blocking `cache.put()`, scoped stale pruning, and swallowed storage fallback behind a single `fetch(url)` method.
4. **Lifecycle Coordinator — `BootLoaderOverlay` (`web/src/progressiveBoot.ts`):** Owns `.jiwa-boot-loader` capture from `#app`, promotion to `document.body` across `EditorShell.mount()`, connection queries, and idempotent removal inside `finally`.
5. **Deferred Registration Adapter — `ServiceWorkerRegistrar` (`web/src/progressiveBoot.ts`):** Encapsulates `!isDev` gating, capability detection, `document.readyState === "complete"` vs one-shot `load` deferral, `updateViaCache: "none"` registration, and silent rejection handling.
6. **Existing Aggregate & Service Boundaries Preserved:** `WasmScoreCoreClient`, `VerovioEngraver`, `EditorSession`, and `EditorShell` remain unchanged in their core domain roles; caching and boot feedback wrap only infrastructure boundaries.
