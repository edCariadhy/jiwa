# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`wasm-asset-cache-and-progressive-boot`)

> **Epic:** `wasm-asset-cache-and-progressive-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 3 of 4)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(minimal cold-boot status indicator reusing existing palette tokens, zero layout redesign)*, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [web-wasm-cache-progressive-boot]`  
> **Execution Waves:** `domain_waves: [web-wasm-cache-progressive-boot:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Repeat visits and shared rehearsal links still rely on fragile HTTP heuristics for nearly fourteen megabytes of WebAssembly binaries and show slow mobile visitors a blank white screen during cold boot. This architecture shares one immutable browser cache across both binary loaders and a lightweight offline Service Worker, paired with an immediate HTML boot indicator. The trade-off is duplicating twenty-five lines of cache lookup inside the engraving loader so domain boundaries stay isolated while mobile storage holds one single copy.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single Wave 1 domain: `web-wasm-cache-progressive-boot` (3 phases) |
| **Shared Immutable Bucket** | `jiwa-immutable-assets-v1` (~14 MB single copy across loaders and worker) |
| **Version-Skew Defense** | Network-first HTML in `jiwa-shell-v1`, `?v=<12-hex>` binary keys |
| **Engraver Isolation** | Self-contained Verovio cache helper with zero cross-domain imports |
| **Cold-Boot UX** | HTML-first loader promoted to body, cleared in `finally` after mount |
| **Goal Oracle Exit** | Advance fast-boot oracle from 4/7 (57.14%) to 5/7 (71.43%) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir singer Nadia on a 390-pixel mobile phone and choir arranger Bima on a 1440-pixel desktop through cold boot, repeat visits, and upgrades:

1. **Immediate cold-boot feedback:** Nadia opens a shared `#s=` rehearsal link over cellular data. Before any script arrives, `web/index.html` paints an accessible archival-paper status indicator inside `#app` using inline local styles.
2. **Non-blocking parallel WASM streaming:** When `main.ts` boots, it promotes `.jiwa-boot-loader` to `document.body` so the score container can measure live SVG geometry underneath. The Go core loader and Verovio loader stream their versioned binaries in parallel, cloning each `200 OK` response into the shared immutable cache without stalling compilation.
3. **Clean score reveal and deferred worker:** Once `shell.mount(appRoot)` resolves (or throws), the `finally` block removes the indicator. After the window finishes loading in production or preview builds, `main.ts` quietly registers `./sw.js` with zero boot blocking.
4. **Instant repeat link and offline reload:** Five minutes later, Nadia taps a second rehearsal link while Bima reloads offline during choir practice. The Service Worker serves versioned binaries, scripts, demos, and Vite chunks straight from `jiwa-immutable-assets-v1`, while HTML navigations try the network first and fall back to `jiwa-shell-v1` offline.
5. **Zero-skew upgrade after deploy:** When maintainer Adi ships a new Go core or Verovio binary, network-first HTML loads the new entry script with fresh 12-character hashes. Both loaders and the Service Worker miss on the new query string, store the updated binary, and asynchronously prune the superseded hash for that same pathname.

### Non-Negotiable Architectural Invariants

- **Strict ontology isolation:** `web_engraver` imports only `web_contracts`. `verovioLoader.ts` must never import from `web/src/core-client/` and must preserve `architectureBoundary.test.ts`.
- **Single shared immutable bucket:** `assetCache.ts`, `verovioLoader.ts`, and `sw.js` all target `jiwa-immutable-assets-v1` so mobile devices never store two 13.7-megabyte copies.
- **Zero JS-to-WASM version skew:** HTML navigations always run network-first in `sw.js`, while Go core, runtime shim, Verovio vendor files, and demo JSON require deterministic `?v=<12-hex>` keys.
- **Non-blocking streaming and DOM layout:** Caching clones synchronously before returning the response for `instantiateStreaming()`, and `.jiwa-boot-loader` uses `pointer-events: none` outside `#app` so SVG `getBBox()` never breaks.
- **Charter path and bundle guardrails:** Every edit stays inside Charter Allowed Paths, leaving `pkg/core/**`, `ports.ts`, `editorShell.ts`, `tokens.css`, and `docs/ontology.cue` untouched while keeping `index-*.js <= 160 KB` raw and `<= 60 KB` gzipped.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 3 of the fast-boot goal, `jiwa` layers client-side Cache API persistence, an offline-safe Service Worker, and progressive cold-boot feedback over the split-bundle studio without touching the Go WebAssembly core or domain ports.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Nadia (Choir Singer)** | Mobile User (390px) | Opens `#s=` links; sees immediate boot status and cached repeat boots |
| **Bima (Choir Arranger)** | Desktop User (1440px) | Reloads offline safely; upgrades cleanly on deploy with zero skew |
| **Adi (Core Maintainer)** | Developer & CI | Publishes content hashes, guards boundaries, and runs `5/7` oracle |
| **Same-Origin Static Host** | Runtime Host | Serves relative `./` HTML, `sw.js`, Vite chunks, WASM, and demos |
| **Browser Storage & SW** | Web Platform API | Provides `globalThis.caches` and Service Worker with safe fallbacks |
| **Frozen Engines & Oracle** | Read-Only Boundary | Freezes `pkg/core/**`, `ports.ts`, and `docs/ontology.cue`; checks `5/7` bar |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic runs as **one cohesive Wave 1 bounded domain** (`web-wasm-cache-progressive-boot`). Build-time hashing, client cache helpers, the Service Worker, boot UX, and unit tests all coordinate around one shared cache namespace and URL versioning contract.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** This epic owns one bounded domain and introduces zero cross-domain lifecycles. Cache lookups are stateless read-through operations with asynchronous pruning, the Service Worker follows standard browser lifecycle hooks, and the boot indicator is a single mount-until-ready overlay.

### Bounded Domain Ownership Matrix (Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-wasm-cache-progressive-boot` (Wave 1)** | `web/src/core-client/{assetCache,wasmLoader,index}.ts`, `web/vite.config.ts`, `web/src/engraver/adapters/verovioLoader.ts`, `web/public/sw.js`, `web/src/main.ts`, `web/index.html`, `web/src/styles/editor.css`, new unit tests | `web/src/contracts/**`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/tokens.css`, `web/public/vendor/verovio/*`, `pkg/core/**` | `pkg/core/**`, `web/src/contracts/**`, `ports.ts`, `editorShell.ts`, `tokens.css`, `web/e2e/**`, `docs/ontology.cue`, protected paths |

### Rationale for Single-Wave Execution

1. **Shared cache key contract:** `assetCache.ts`, `verovioLoader.ts`, and `sw.js` must agree on identical normalized `URL.href` keys and the `jiwa-immutable-assets-v1` bucket name to avoid duplicate mobile storage.
2. **Unified build-to-runtime verification:** `__JIWA_VEROVIO_HASH__` in `vite.config.ts`, bundle size budgets, and all three unit test suites certify together in one clean PR.
3. **Clean cross-epic boundaries:** Dual-viewport Playwright E2E and lazy-chunk network assertions stay cleanly isolated in Epic 4 (`web/e2e/fast-boot-and-secular-demo.spec.ts`).

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Preserved Domain Firewall

`docs/ontology.cue` is a **Protected Path** under the goal charter and currently passes `bizwf ontology check` across `212` files with `0` diagnostics. No new ontology domains, entities, or imports are needed:

- **Preserved `web_engraver` firewall:** Importing `assetCache.ts` from `verovioLoader.ts` would violate both `docs/ontology.cue` (`web_engraver` allows only `web_contracts`) and `architectureBoundary.test.ts`. Keeping a self-contained ~25-line Cache API helper inside `verovioLoader.ts` keeps both domains decoupled.
- **Allowlisted local fallback origin:** `architectureBoundary.test.ts` rejects any `https?://` URL in `web/src/engraver/**` except `www.music-encoding.org/ns/mei`, `127.0.0.1`, and `localhost`. `verovioLoader.ts` must keep `"http://127.0.0.1/"` as its fallback URL base and contain zero `TODO`/`FIXME`/`NotImplemented` markers.
- **Clean Service Worker test placement:** Place the new Service Worker routing unit test at `web/src/__tests__/sw.test.ts` (outside all five `docs/ontology.cue` web domain boxes, while included by Vitest `src/**/*.test.ts` and `tsconfig.json`).

| Ontology Domain | Declared `allowed_imports` | Epic 3 Architectural Compliance |
| :--- | :--- | :--- |
| **`web_core_client`** | `["web_contracts"]` | Adds `assetCache.ts` (zero domain imports) and wires `wasmLoader.ts` |
| **`web_engraver`** | `["web_contracts"]` | Adds self-contained cache helper in `verovioLoader.ts`; zero `core-client` imports |
| **`web_contracts`** | `[]` | Untouched; shared kernel remains frozen |
| **`web_editor` & `web_playback`** | `["web_contracts"]` | Untouched; `editorShell.ts` and `ports.ts` stay frozen |
| **Composition Root & Static** | Outside domain boxes | Updates `main.ts`, `vite.config.ts`, `index.html`, `editor.css`, `public/sw.js` |

### `coding-ontology/v1` Craft Alignment (`System` / `Module` Tier)

- **Deep module at I/O boundary:** `assetCache.ts` hides URL normalization, eligibility guards, synchronous response cloning, asynchronous storage, stale pruning, and error swallowing behind one small function (`fetchImmutableCachedAsset`).
- **Injectable ports for deterministic tests:** Both `fetchImmutableCachedAsset` and `VerovioWasmLoader` accept optional `fetchImpl` and `cachesImpl` dependencies so Vitest tests run hermetically in Node with zero network I/O.
- **Flat guard clauses & low complexity:** Every helper uses flat early returns (`nesting <= 3`, functions `<= 50` LOC) for bypass conditions (`!v || v === "dev"`, unavailable `caches`, non-200 responses).
- **Zero Rollup barrel regressions:** `main.ts`, `wasmClient.ts`, and `wasmLoader.ts` keep direct submodule imports rather than importing `core-client/index.ts`, preventing `wasmMcpClient` from entering `index-*.js`.

---

## 5. Frozen Build, Caching, Service Worker & Boot Contracts

### 5.1 Immutable Asset Cache Wrapper (`web/src/core-client/assetCache.ts`, `wasmLoader.ts`, `index.ts`)

```ts
export const IMMUTABLE_ASSET_CACHE_NAME = "jiwa-immutable-assets-v1";

export interface ImmutableAssetCacheOptions {
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
  readonly baseUrl?: string;
  readonly cacheName?: string;
  readonly requestInit?: RequestInit;
}

export async function fetchImmutableCachedAsset(
  url: string,
  options?: ImmutableAssetCacheOptions,
): Promise<Response>;
```

- **Normalized key & version eligibility:** Resolve `parsed = new URL(url, base)` (falling back to `globalThis.location?.href` then `"http://127.0.0.1/"`). Read `v = parsed.searchParams.get("v")?.trim()`; if `!v || v === "dev"`, bypass Cache API entirely and return `fetchFn(url, options?.requestInit)`.
- **Cache hit and miss semantics:** On hit (`cache.match(parsed.href)`), return the cached `Response` immediately with zero network fetches. On miss, fetch `url` once; only if `response.ok && response.status === 200 && response.type !== "opaque" && response.type !== "opaqueredirect"`, synchronously capture `const cacheClone = response.clone()`, return `response` immediately, and asynchronously run `cache.put(parsed.href, cacheClone)` followed by stale-version pruning.
- **Scoped stale pruning & zero-throw fallback:** Prune only keys in the target bucket whose `origin === parsed.origin && pathname === parsed.pathname && href !== parsed.href`, preserving sibling assets. Wrap all `caches` calls (`open`, `match`, `put`, `keys`, `delete`) in swallowed `try/catch` so private mode, `SecurityError`, `QuotaExceededError`, or Node environments fall back cleanly to `fetchFn`.
- **`BrowserWasmLoader` streaming preservation (`wasmLoader.ts`):** Route `this.wasmUrl` through `fetchImmutableCachedAsset(this.wasmUrl)`. Call `WebAssembly.instantiateStreaming(response.clone(), go.importObject)` only when `typeof WebAssembly.instantiateStreaming === "function"` and `response.headers.get("content-type")?.toLowerCase().includes("application/wasm")`, keeping the `arrayBuffer()` fallback intact and leaving `WasmRuntimeLoader`, `WasmCommandBridge`, `appendVersionQuery`, and `clearGoRuntimeTimeouts` signatures unchanged.
- **Barrel export (`core-client/index.ts`):** Re-export `IMMUTABLE_ASSET_CACHE_NAME`, `fetchImmutableCachedAsset`, and `type ImmutableAssetCacheOptions` while keeping direct relative imports in `main.ts`, `wasmClient.ts`, and `wasmLoader.ts`.

### 5.2 Deterministic Verovio Hashing & Self-Contained Loader (`web/vite.config.ts`, `verovioLoader.ts`)

```ts
// web/vite.config.ts
function filesContentHash(relPaths: readonly string[]): string;
// Hash input order: ["public/vendor/verovio/verovio-wasm.wasm",
//                    "public/vendor/verovio/verovio-wasm.js",
//                    "public/vendor/verovio/verovio-toolkit.mjs"]
// Format per file: `${relPath}\0` + rawBytes + `\0` -> 12-char lowercase hex SHA-256 (or "dev" if any missing)
```

```ts
// web/src/engraver/adapters/verovioLoader.ts
export interface VerovioLoaderConfig {
  readonly assetBaseUrl?: string;
  readonly verovioHash?: string;
  readonly fetchImpl?: typeof fetch;
  readonly cachesImpl?: CacheStorage | null;
}

export function resolveVerovioAssetUrl(
  relativePath: string,
  assetBaseUrl?: string,
  versionHash?: string,
): string;
```

- **Build define (`web/vite.config.ts`):** Expose `__JIWA_VEROVIO_HASH__: JSON.stringify(filesContentHash([...]))` alongside existing `__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, and `__JIWA_DEMO_HASH__`. Leave `classifyManualChunk`, `base: "./"`, and `assetsDir: "assets"` completely unchanged.
- **Versioned URLs (`verovioLoader.ts`):** Append `?v=<hash>` (omitted when undefined or `"dev"`) to `vendor/verovio/verovio-wasm.js`, `vendor/verovio/verovio-toolkit.mjs`, and `vendor/verovio/verovio-wasm.wasm` so dynamic ES `import()` caches versioned module records cleanly.
- **Self-contained binary caching (`verovioLoader.ts`):** Fetch `verovio-wasm.wasm` through a local ~25-line Cache API helper targeting `"jiwa-immutable-assets-v1"` with `{ credentials: "same-origin" }`, enforcing identical `200 OK` non-opaque guards, synchronous `response.clone()`, non-blocking `cache.put()`, scoped pathname pruning, and zero-throw fallback — with **zero imports from `core-client`**.

### 5.3 Subpath-Safe Offline Service Worker & Registration (`web/public/sw.js`, `web/src/main.ts`)

| Request Class | Match Rule (Scope-Relative `rel`) | Strategy & Bucket | Pruning Rule |
| :--- | :--- | :--- | :--- |
| **Bypassed Traffic** | Non-`GET`, `Range`, cross-origin, `sw.js`, `audio/*` | Native passthrough | None |
| **HTML Navigation** | `mode === "navigate"` or `Accept` has `text/html` | Network-first, fallback `jiwa-shell-v1` | Overwrite matching URL |
| **Versioned Runtime** | `?v=<hash>` (`v !== "dev"`) on WASM, shim, Verovio, demos | Cache-first in `jiwa-immutable-assets-v1` | Prune old `?v=` same pathname |
| **Vite Hashed Chunks** | `rel.startsWith("assets/")` | Cache-first in `jiwa-immutable-assets-v1` | None (keep older tab chunks) |
| **Other Same-Origin** | Any remaining same-origin `GET` | Native passthrough | None |

- **Subpath derivation:** Compute `scopePath` from `new URL(self.registration.scope).pathname` normalized with a trailing `/` and derive `rel = url.pathname.slice(scopePath.length)`. Never hardcode root-anchored paths like `/jiwa-core.wasm` so GitHub Pages subpaths (`/jiwa/`) work identically to localhost.
- **Safe offline HTML fallback:** On `200 OK` non-opaque navigation responses, cache into `jiwa-shell-v1` via `event.waitUntil()`. On network failure, resolve `match(request)` then `match(scopeUrl)` then `match(new URL("index.html", scopeUrl).href)`.
- **Lifecycle hooks:** `install` runs `self.skipWaiting()` with zero binary precaching. `activate` deletes legacy `jiwa-*` buckets outside `{"jiwa-immutable-assets-v1", "jiwa-shell-v1"}` and runs `self.clients.claim()`.
- **Deferred registration (`web/src/main.ts`):** Register `./sw.js` with `{ updateViaCache: "none" }` only when `!import.meta.env.DEV` and `"serviceWorker" in navigator`. Defer until window `load` (or run asynchronously when `document.readyState === "complete"`), catching all rejections silently with zero `console.error` output.

### 5.4 HTML-First Non-Blocking Cold-Boot Indicator (`web/index.html`, `main.ts`, `editor.css`)

- **Instant HTML paint (`web/index.html`):** Render `<div class="jiwa-boot-loader" role="status" aria-live="polite" data-testid="boot-loader">` inside `#app` alongside minimal inline critical styles (`#FCFCFA` paper background, `#161748` indigo ink, local system sans font stack, subtle spinner, `prefers-reduced-motion`, zero external URLs).
- **Zero-flash body promotion (`web/src/main.ts`):** At the start of `bootstrap()`, locate `.jiwa-boot-loader` inside `appRoot` and call `document.body.append(bootLoader)` before `EditorShell` initialization and `await shell.mount(appRoot)`. Wrap the entire mount sequence in `try { ... } finally { bootLoader?.remove(); }` so the indicator never disappears early and never leaks on failure.
- **Non-blocking CSS (`web/src/styles/editor.css`):** Style `.jiwa-boot-loader` with `position: fixed; inset: 0; pointer-events: none; z-index: var(--z-modal);` reusing existing `tokens.css` variables (`--z-modal: 50`, `--bg-canvas`, `--ink-primary`, `--text-muted`) with `@media (prefers-reduced-motion: reduce)` and zero edits to `tokens.css` or `editorShell.ts`.

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Entry JS Raw Size** | ~95–99 KB | `<= 163,840 B` (160 KB) | `AC-11` |
| **Entry JS Gzip-9 Size** | ~26–29 KB | `<= 61,440 B` (60 KB) | `AC-11` |
| **Repeat-Visit WASM** | `0 B` network | `0` fetches on cache hit | `AC-1`, `AC-5` |
| **Mobile Cache Footprint** | ~14 MB total | Single shared bucket copy | `AC-1`, `AC-6` |
| **Gate #2 Cold Boot** | `< 300ms` | `< 300ms` (`gate2Parity.test.ts`) | `AC-10` |
| **Goal Oracle Progress** | `5/7` (`71.43%`) | Checks 1, 2, 3, 4, and 5 green | `AC-12` |

### Ordered Verification Sequence (Wave 1 -> Stage 7 Certification)

1. **Syntax, Typecheck & Deterministic Unit Tests (`AC-1`–`AC-10`):**
   - Run `node --check web/public/sw.js` to validate standalone Service Worker syntax outside `tsconfig.json`.
   - Run `npm --prefix web run typecheck && npm --prefix web run test`, certifying new `assetCache.test.ts`, `verovioLoader.test.ts`, and `web/src/__tests__/sw.test.ts` alongside existing `architectureBoundary.test.ts`, `wasmClient.test.ts`, `editorShell.test.ts`, `gate2Parity.test.ts`, and the 15-interface `ports.ts` check.
2. **Production Bundle & DAG Gate (`AC-4`, `AC-11`):**
   - Run `npm --prefix web run build` and verify zero circular-chunk warnings, `>= 4` split JS chunks (preserving the 10-chunk DAG), `index-*.js <= 163,840 B` raw and `<= 61,440 B` gzip, and deterministic 12-hex `__JIWA_VEROVIO_HASH__` in the built engraver chunk.
3. **Ontology, Core Regression & 5/7 Oracle Gate (`AC-10`, `AC-12`):**
   - Run `bizwf ontology check --json` (`status: "ok"`, `0` diagnostics) and `go test -race -count=1 ./pkg/core/...`.
   - Run `./scripts/goal-fast-boot-secular-demo-oracle.sh`, confirming `5/7` checks pass (`BIZWF_ORACLE_METRIC=71.43`), then inspect `git status` and restore `web/public/jiwa-core.wasm` if dirtied by Check 1 before handoff.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `wasm-asset-cache-and-progressive-boot` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm packages (native Cache API and vanilla `sw.js`) |
| **Build, Release, Run (V, X)** | Deterministic `?v=<12-hex>` hashes for Go core, shim, Verovio, and demos; network-first HTML |
| **Stateless Core (VI)** | `pkg/core/**`, `contracts/**`, and `editor/domain/**` stay 100% pure and untouched |
| **Disposability (IX)** | `finally` boot-loader cleanup, non-blocking `skipWaiting`/`claim`, and zero-throw storage fallbacks |
| **Deterministic Contracts (XI)** | Injected `fetchImpl`/`cachesImpl`, `node --check`, and `data-testid="boot-loader"` make tests hermetic |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Zero edits to `pkg/core/**`; verified with `go test -race -count=1 ./pkg/core/...` |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutations; `web_engraver` stays isolated; `ports.ts` frozen at 15 interfaces |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Closes the remaining `?v=<sha256>` requirement for Verovio vendor files; zero *notasi angka* footprint |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/.../` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go `-race`, `node --check`, Vitest unit suites, bundle budget check, ontology check, and `5/7` oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **one Wave 1 bounded domain**:

1. **Wave 1 — `domains/web-wasm-cache-progressive-boot/`:**
   - **Phase 1 (Core Cache & Versioned Verovio Loader):** Implement `web/src/core-client/assetCache.ts` (`IMMUTABLE_ASSET_CACHE_NAME`, `fetchImmutableCachedAsset`), wire `BrowserWasmLoader.bootRuntime()` in `wasmLoader.ts` (keeping streaming MIME guard + `arrayBuffer()` fallback), and re-export from `core-client/index.ts` without breaking direct imports. Add `filesContentHash()` and `__JIWA_VEROVIO_HASH__` to `web/vite.config.ts`. Update `web/src/engraver/adapters/verovioLoader.ts` with `?v=<hash>` across all 3 Verovio files and a self-contained ~25-line Cache API helper (**zero `core-client` imports**, keeping `"http://127.0.0.1/"` fallback).
   - **Phase 2 (Subpath-Safe Service Worker & Cold-Boot UX):** Implement `web/public/sw.js` (scope-relative routing, shared `jiwa-immutable-assets-v1`, dedicated network-first `jiwa-shell-v1`, explicit bypasses, `skipWaiting`/`claim` lifecycle). Update `web/index.html` with accessible `.jiwa-boot-loader` + inline offline critical CSS, `web/src/styles/editor.css` with fixed non-blocking `--z-modal` styling and reduced motion, and `web/src/main.ts` with body promotion, `try/finally` removal, and deferred `!DEV` SW registration.
   - **Phase 3 (Unit Suites, Budget & 5/7 Oracle):** Add `web/src/core-client/__tests__/assetCache.test.ts`, `web/src/engraver/__tests__/verovioLoader.test.ts`, and `web/src/__tests__/sw.test.ts`. Certify `node --check web/public/sw.js`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`<= 160 KB` raw / `<= 60 KB` gzip, `>= 4` chunks), `bizwf ontology check --json`, `go test -race -count=1 ./pkg/core/...`, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` (`5/7`, `71.43%`), restoring `web/public/jiwa-core.wasm` if dirtied by Check 1.
