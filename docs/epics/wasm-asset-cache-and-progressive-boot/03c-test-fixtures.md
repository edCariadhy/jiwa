# 03c. Independent Test Plan & Fixtures — `wasm-asset-cache-and-progressive-boot`

> **Epic:** `wasm-asset-cache-and-progressive-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 3 of 4)  
> **Stage:** 3B — QA Agent (Independent Black-Box Test Plan & Fixtures)  
> **Upstream Gate Verification:**
> - `01-destination-document.md`: `status: approved`, `approved_by: human`
> - `02b-epic-prd.md`: `status: approved`, `approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md`, `01-destination-document.md`, `web/package.json`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, and `AGENTS.md`. Zero files matching `internal/adapters/*` or `(^|/)src/*` were read or modified.  
> **Target Test Files (for SWE/SEiT):**
> - `web/src/core-client/__tests__/assetCache.test.ts` (AC-1, AC-2, AC-3)
> - `web/src/engraver/__tests__/verovioLoader.test.ts` (AC-4, AC-5)
> - `web/src/core-client/__tests__/sw.test.ts` (or equivalent Node Vitest harness for `web/public/sw.js`) (AC-6, AC-7)
> - `web/src/__tests__/progressiveBoot.test.ts` (or equivalent DOM/jsdom test for AC-8, AC-9)
> - Existing regression & boundary gates (AC-10, AC-11, AC-12)

---

## 1. Acceptance Criteria Coverage & Traceability Matrix

| AC | User Story | Requirement Summary | Fixture / Test IDs | Primary Oracle |
| :--- | :---: | :--- | :--- | :--- |
| **AC-1** | US-1 | `assetCache.ts` exports, cache hit (0 fetches), miss + non-blocking `clone()` put, unconsumed `Response` | `T1.1` – `T1.5` | `npm --prefix web run test -- assetCache` |
| **AC-2** | US-1 | Strict `200`/non-opaque guards, async scoped stale-version pruning, missing/`dev` `?v=` bypass, zero-throw fallback | `T2.1` – `T2.9` | `npm --prefix web run test -- assetCache` |
| **AC-3** | US-1 | `BrowserWasmLoader` routes `wasmUrl` via `assetCache`, streaming MIME check + `arrayBuffer()` fallback, barrel safety | `T3.1` – `T3.5` | `npm --prefix web run test -- wasmClient assetCache` + `build` |
| **AC-4** | US-2 | Deterministic 12-char hex `__JIWA_VEROVIO_HASH__` define in `vite.config.ts`, `"dev"` fallback, existing defines/10 chunks preserved | `T4.1` – `T4.4` | `npm --prefix web run test -- verovioLoader` + `build` |
| **AC-5** | US-2 | `?v=<hash>` on all 3 Verovio URLs, self-contained Cache API helper in `verovioLoader.ts`, `architectureBoundary.test.ts` & `ports.ts` intact | `T5.1` – `T5.7` | `npm --prefix web run test -- verovioLoader architectureBoundary` |
| **AC-6** | US-3 | `sw.js` syntax valid, subpath-safe `scopePath` routing, bypass rules, cache-first versioned + `assets/*` (no prune on `assets/*`) | `T6.1` – `T6.10` | `node --check web/public/sw.js` + `sw` Vitest suite |
| **AC-7** | US-3 | `sw.js` network-first HTML navigation (`jiwa-shell-v1`), offline fallback, `install` (`skipWaiting`, no WASM precache), `activate` legacy purge + `clients.claim()` | `T7.1` – `T7.6` | `sw` Vitest suite |
| **AC-8** | US-3 | `main.ts` deferred `./sw.js` registration (`updateViaCache: "none"`), skipped in `DEV`, guarded, silent rejection handling | `T8.1` – `T8.5` | `progressiveBoot` / `main` Vitest suite |
| **AC-9** | US-4 | HTML-first `.jiwa-boot-loader` (`role="status" aria-live="polite"`), inline CSS (0 external URLs), promoted to `body`, removed in `finally`, `pointer-events: none`, `prefers-reduced-motion` | `T9.1` – `T9.7` | `progressiveBoot` Vitest suite + HTML/CSS check |
| **AC-10** | US-5 | All unit suites + `typecheck` pass, 0 regressions on `editorShell`, `wasmClient`, `gate2Parity` (`< 300ms`), `architectureBoundary`, 15 `export interface` in `ports.ts` | `T10.1` – `T10.3` | `npm --prefix web run typecheck && npm --prefix web run test` |
| **AC-11** | US-5 | `npm --prefix web run build` exits 0, 0 circular-chunk warnings, `>= 4` JS chunks (10-chunk DAG), `index-*.js <= 163,840 B` raw & `<= 61,440 B` gzip, 0 inlined legacy demo JSON | `T11.1` – `T11.4` | `npm --prefix web run build` + Python budget assertion |
| **AC-12** | US-5 | `./scripts/goal-fast-boot-secular-demo-oracle.sh` reports `5/7` (`BIZWF_ORACLE_METRIC=71.43`), Charter Allowed Paths only, clean `web/public/jiwa-core.wasm` | `T12.1` – `T12.3` | Oracle script + `git status --short` |

---

## 2. Shared Deterministic Mock & Fixture Harness

Because Vitest runs in `environment: "node"` (where `globalThis.caches`, `navigator.serviceWorker`, and real browser SW globals are absent), tests must use deterministic in-memory doubles rather than network or browser APIs.

### 2.1 In-Memory `Cache` & `CacheStorage` Double

```ts
export interface FakeCacheRecord {
  cacheName: string;
  store: Map<string, Response>;
  putCalls: Array<{ key: string; contentType: string | null }>;
  deleteCalls: string[];
  matchCalls: string[];
}

export function createFakeCaches(options?: {
  throwOnOpen?: Error;
  throwOnMatch?: Error;
  throwOnPut?: Error;
  throwOnKeys?: Error;
  throwOnDelete?: Error;
  deferPutPromise?: () => Promise<void>;
}) {
  const buckets = new Map<string, FakeCacheRecord>();
  const openCalls: string[] = [];
  const deletedBuckets: string[] = [];

  const getOrCreate = (name: string): FakeCacheRecord => {
    let rec = buckets.get(name);
    if (!rec) {
      rec = { cacheName: name, store: new Map(), putCalls: [], deleteCalls: [], matchCalls: [] };
      buckets.set(name, rec);
    }
    return rec;
  };

  const cachesImpl = {
    async open(name: string) {
      openCalls.push(name);
      if (options?.throwOnOpen) throw options.throwOnOpen;
      const rec = getOrCreate(name);
      return {
        async match(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.matchCalls.push(key);
          if (options?.throwOnMatch) throw options.throwOnMatch;
          const hit = rec.store.get(key);
          return hit ? hit.clone() : undefined;
        },
        async put(req: RequestInfo | URL, res: Response) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.putCalls.push({ key, contentType: res.headers.get("content-type") });
          if (options?.deferPutPromise) await options.deferPutPromise();
          if (options?.throwOnPut) throw options.throwOnPut;
          // Mirror real Cache API invariant: reading an already-consumed body throws.
          if (res.bodyUsed) throw new TypeError("Body already used");
          rec.store.set(key, res.clone());
        },
        async keys() {
          if (options?.throwOnKeys) throw options.throwOnKeys;
          return Array.from(rec.store.keys()).map((url) => new Request(url));
        },
        async delete(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.deleteCalls.push(key);
          if (options?.throwOnDelete) throw options.throwOnDelete;
          return rec.store.delete(key);
        },
      };
    },
    async keys() {
      return Array.from(buckets.keys());
    },
    async delete(name: string) {
      deletedBuckets.push(name);
      return buckets.delete(name);
    },
  };

  return { cachesImpl, buckets, openCalls, deletedBuckets, seed: getOrCreate };
}
```

### 2.2 Canonical URL & Payload Fixtures

| Fixture Key | Value |
| :--- | :--- |
| `BASE_ROOT` | `"https://ed.example/"` |
| `BASE_SUBPATH` | `"https://edcariadhy.github.io/jiwa/"` |
| `IMMUTABLE_BUCKET` | `"jiwa-immutable-assets-v1"` |
| `SHELL_BUCKET` | `"jiwa-shell-v1"` |
| `LEGACY_BUCKET_1` | `"jiwa-old-assets-v0"` |
| `LEGACY_BUCKET_2` | `"jiwa-shell-v0"` |
| `OTHER_APP_BUCKET` | `"third-party-cache-v1"` |
| `HASH_OLD` | `"aaaaaaaaaaaa"` (12 lowercase hex chars) |
| `HASH_NEW` | `"bbbbbbbbbbbb"` (12 lowercase hex chars) |
| `WASM_MAGIC_BYTES` | `new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])` |
| `WASM_REL_OLD` | `"./jiwa-core.wasm?v=aaaaaaaaaaaa"` |
| `WASM_REL_NEW` | `"./jiwa-core.wasm?v=bbbbbbbbbbbb"` |
| `VEROVIO_WASM_NEW` | `"./vendor/verovio/verovio-wasm.wasm?v=bbbbbbbbbbbb"` |
| `VEROVIO_JS_NEW` | `"./vendor/verovio/verovio-wasm.js?v=bbbbbbbbbbbb"` |
| `VEROVIO_TOOLKIT_NEW` | `"./vendor/verovio/verovio-toolkit.mjs?v=bbbbbbbbbbbb"` |
| `DEMO_JSON_NEW` | `"./demos/ode-to-joy.jiwa.json?v=bbbbbbbbbbbb"` |
| `VITE_CHUNK_A` | `"./assets/studio-11111111.js"` |
| `VITE_CHUNK_B` | `"./assets/studio-22222222.js"` |

---

## 3. Detailed Test Cases, Fixtures & Mutant Killers (`AC-1` – `AC-12`)

### AC-1 (US-1): Immutable Cache Hit, Miss & Streaming Clone Integrity

| Test ID | Input Payload / Setup | Expected Output / Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T1.1** | `IMMUTABLE_ASSET_CACHE_NAME` import from `web/src/core-client/assetCache.ts` | Exact value `"jiwa-immutable-assets-v1"` | Wrong/drifted bucket name causing duplicate 13.7 MB storage |
| **T1.2** | Cache seeded with `https://edcariadhy.github.io/jiwa/jiwa-core.wasm?v=aaaaaaaaaaaa` (`200`, `Content-Type: application/wasm`, `WASM_MAGIC_BYTES`). Call `fetchImmutableCachedAsset("./jiwa-core.wasm?v=aaaaaaaaaaaa", { baseUrl: BASE_SUBPATH, fetchImpl, cachesImpl })`. | `fetchImpl` called `0` times. Returned `Response` has `status === 200`, `headers.get("content-type") === "application/wasm"`, `bodyUsed === false`, bytes equal `WASM_MAGIC_BYTES`. | Always calling `fetch()` before cache check or failing subpath URL normalization |
| **T1.3** | Empty cache. `fetchImpl` returns `new Response(WASM_MAGIC_BYTES, { status: 200, headers: { "content-type": "application/wasm" } })`. | `fetchImpl` called `1` time. Returned `Response` has `bodyUsed === false`, bytes equal `WASM_MAGIC_BYTES`, `Content-Type: application/wasm`. After microtask flush, `jiwa-immutable-assets-v1` contains normalized key `https://edcariadhy.github.io/jiwa/jiwa-core.wasm?v=aaaaaaaaaaaa` with identical bytes and `Content-Type`. | Storing uncloned `response` (throws `Body already used` or leaves caller stream locked) |
| **T1.4** | Empty cache. `cachesImpl` uses `deferPutPromise` returning a **never-resolving** (or manually resolved) promise. Call `await fetchImmutableCachedAsset(WASM_REL_NEW, ...)`. | `fetchImmutableCachedAsset()` **resolves immediately** before `deferPutPromise` settles, returning unconsumed `Response` with `WASM_MAGIC_BYTES`. | `await cache.put(...)` blocking streaming `WebAssembly.instantiateStreaming` compilation |
| **T1.5** | Cache miss with custom `cacheName: "custom-test-v1"`. | `cachesImpl.open` called with `"custom-test-v1"`, entry stored only in `"custom-test-v1"`. | Ignoring `options.cacheName` |

**Oracle Command:**
```bash
npm --prefix web run test -- src/core-client/__tests__/assetCache.test.ts
```

---

### AC-2 (US-1): Stale-Version Pruning, Response Guards & Zero-Throw Fallback

| Test ID | Input Payload / Setup | Expected Output / Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T2.1** | Cache seeded with `jiwa-core.wasm?v=aaaaaaaaaaaa` AND sibling `wasm_exec.js?v=aaaaaaaaaaaa` AND `https://other.origin/jiwa/jiwa-core.wasm?v=aaaaaaaaaaaa`. Fetch `jiwa-core.wasm?v=bbbbbbbbbbbb` (`200 OK`). Flush async tasks. | New key `jiwa-core.wasm?v=bbbbbbbbbbbb` is present; old `jiwa-core.wasm?v=aaaaaaaaaaaa` is **deleted**; `wasm_exec.js?v=aaaaaaaaaaaa` and different-origin `jiwa-core.wasm?v=aaaaaaaaaaaa` are **preserved**. | Over-broad pruning (deleting all entries in bucket, or matching only filename/pathname without origin check) |
| **T2.2** | Cache miss, `fetchImpl` returns `status: 206` (`Partial Content`). | Caller receives `206` response untouched; `putCalls.length === 0`. | Caching `206` responses (throws in real Cache API or caches truncated bytes) |
| **T2.3** | Cache miss, `fetchImpl` returns `status: 404` and separately `status: 500`. | Caller receives `404`/`500` response; `putCalls.length === 0`. | Caching error responses (permanently bricks repeat/offline boots) |
| **T2.4** | Cache miss, `fetchImpl` returns mock response with `{ ok: true, status: 200, type: "opaque" }` and `{ ok: true, status: 200, type: "opaqueredirect" }`. | Caller receives response; `putCalls.length === 0`. | Omitting `type !== "opaque" && type !== "opaqueredirect"` guard |
| **T2.5** | URL has no `v` param: `"./jiwa-core.wasm"`. | `cachesImpl.open` called `0` times; `fetchImpl` called `1` time; response returned directly. | Caching unversioned URLs (reintroduces stale-binary skew) |
| **T2.6** | URL has `v=dev` or whitespace-only `v=%20%20`: `"./jiwa-core.wasm?v=dev"`, `"./jiwa-core.wasm?v=%20%20"`. | `cachesImpl.open` called `0` times; `fetchImpl` called `1` time each. | Not trimming `v` or failing to bypass `"dev"` |
| **T2.7** | `cachesImpl` is `undefined` (and `globalThis.caches` undefined). | Zero throw; `fetchImpl` called `1` time; valid `Response` returned. | Unconditional `globalThis.caches.open()` throwing `ReferenceError` in Node/private contexts |
| **T2.8** | `cachesImpl` throws `DOMException("denied", "SecurityError")` on `open()` and `match()`. | Zero throw; degrades cleanly to `fetchImpl`; caller receives `200` `Response`. | Missing `try/catch` around `caches.open` / `cache.match` |
| **T2.9** | `cachesImpl` throws `DOMException("quota", "QuotaExceededError")` on `put()`, `keys()`, or `delete()`. | Zero throw; caller still receives unconsumed `200` `Response` without unhandled rejection. | Uncaught promise rejection during background `cache.put()` or stale pruning |

**Oracle Command:**
```bash
npm --prefix web run test -- src/core-client/__tests__/assetCache.test.ts
```

---

### AC-3 (US-1): `BrowserWasmLoader` Integration & Barrel Safety

| Test ID | Input Payload / Setup | Expected Output / Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T3.1** | `BrowserWasmLoader` invoked with `wasmUrl: "./jiwa-core.wasm?v=bbbbbbbbbbbb"` and `fetchImpl` returning `200` with `Content-Type: application/wasm`. | Fetches via Cache API (`jiwa-immutable-assets-v1` populated). `WebAssembly.instantiateStreaming` is called (not bypassed). | Bypassing `assetCache.ts` or breaking streaming compilation |
| **T3.2** | Same setup, except response has `Content-Type: application/octet-stream` (missing `application/wasm`). | Skips `instantiateStreaming`, falls back cleanly to `response.arrayBuffer()` + `WebAssembly.instantiate`. | Calling `instantiateStreaming` unconditionally on non-WASM MIME types |
| **T3.3** | Same setup, `Content-Type: application/wasm`, `instantiateStreaming` rejects with `TypeError`. | Falls back cleanly to `response.clone()` / `arrayBuffer()` + `WebAssembly.instantiate`. | Consuming original body before fallback |
| **T3.4** | Contract check on exports from `web/src/core-client/wasmLoader.ts` and `web/src/core-client/index.ts`. | `WasmRuntimeLoader`, `WasmCommandBridge`, `appendVersionQuery`, `clearGoRuntimeTimeouts` remain exported with unchanged signatures; `index.ts` re-exports `fetchImmutableCachedAsset`. | Breaking existing loader contract or forgetting barrel re-export |
| **T3.5** | Entry bundle static inspection after `npm --prefix web run build` (`web/dist/assets/index-*.js`). | Zero `WasmMcpClient` / `wasmMcpClient` symbols retained in entry chunk (confirming `main.ts`, `wasmClient.ts`, `wasmLoader.ts` kept direct relative imports). | Importing from `core-client/index.ts` barrel and blowing up entry chunk |

**Oracle Command:**
```bash
npm --prefix web run test -- src/core-client/__tests__/wasmClient.test.ts src/core-client/__tests__/assetCache.test.ts
```

---

### AC-4 (US-2): Deterministic `__JIWA_VEROVIO_HASH__` Build Define

| Test ID | Input Payload / Setup | Expected Output / Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T4.1** | Inspect `web/vite.config.ts` define block and compute expected hash over `["public/vendor/verovio/verovio-wasm.wasm", "public/vendor/verovio/verovio-wasm.js", "public/vendor/verovio/verovio-toolkit.mjs"]` using `sha256(join(relPath + "\0" + bytes + "\0")).slice(0, 12)`. | Matches `/^[0-9a-f]{12}$/` and is deterministic across two consecutive runs. | Random/timestamp hash or uppercase/wrong-length hash |
| **T4.2** | Mutation sensitivity check: change 1 byte in any of the 3 input buffers (simulated in unit test or helper check). | Resulting 12-char digest changes when `verovio-wasm.wasm`, `verovio-wasm.js`, **or** `verovio-toolkit.mjs` changes. | Hashing only `.wasm` and missing `.js`/`.mjs` updates |
| **T4.3** | Missing file fixture: one of the 3 paths does not exist. | Returns `"dev"` (does not throw during Vite config evaluation). | Throwing `ENOENT` in partial checkouts |
| **T4.4** | Existing build defines & chunking check (`web/dist/assets/`). | `__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, `__JIWA_DEMO_HASH__` remain defined; 10-chunk `classifyManualChunk` topology preserved (`>= 4` JS chunks). | Accidentally deleting or breaking existing defines or manualChunks |

**Oracle Command:**
```bash
npm --prefix web run test -- src/engraver/__tests__/verovioLoader.test.ts && npm --prefix web run build
```

---

### AC-5 (US-2): Versioned Self-Contained `VerovioWasmLoader` & Boundary Gate

| Test ID | Input Payload / Setup | Expected Output / Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T5.1** | Construct loader with `verovioHash: "bbbbbbbbbbbb"` and resolve asset URLs. | All 3 URLs end with `?v=bbbbbbbbbbbb`: `verovio-wasm.wasm?v=bbbbbbbbbbbb`, `verovio-wasm.js?v=bbbbbbbbbbbb`, `verovio-toolkit.mjs?v=bbbbbbbbbbbb`. | Leaving any of the 3 Verovio vendor files unversioned |
| **T5.2** | Construct loader with `verovioHash: "dev"` and separately `undefined`. | Query param `?v=` is **omitted** for all 3 asset URLs. | Appending `?v=dev` or `?v=undefined` |
| **T5.3** | Cache hit for `verovio-wasm.wasm?v=bbbbbbbbbbbb` in `jiwa-immutable-assets-v1`. | Returns cached WASM bytes with `0` network `fetch()` calls for the `.wasm` asset. | Using a separate cache bucket name from `jiwa-immutable-assets-v1` |
| **T5.4** | Cache miss (`200 OK`) for `verovio-wasm.wasm?v=bbbbbbbbbbbb` with stale `verovio-wasm.wasm?v=aaaaaaaaaaaa` in bucket. | Stores new cloned response without blocking return; asynchronously deletes old `.wasm` entry for same origin+pathname; preserves `jiwa-core.wasm` and other assets. | Blocking on `cache.put()`, uncloned body consumption, or wiping sibling assets |
| **T5.5** | Cache miss returning `404`/`500`/`206`/`opaque` or `caches` throwing `SecurityError`/`QuotaExceededError`. | Non-200/opaque not cached; throwing/missing `caches` falls back cleanly to `fetch()`. | Poisoning cache on error or crashing in private mode |
| **T5.6** | Run `web/src/engraver/__tests__/architectureBoundary.test.ts`. | Passes with `0` failures (`0` imports from `/core-client/`, `/editor/`, `/playback/`, `pkg/core`; `0` external `https?://` URLs; `0` `TODO`/`FIXME`). | Importing `core-client/assetCache.ts` into `engraver/` |
| **T5.7** | Check `git diff -- web/src/engraver/core/ports.ts`. | Empty diff (`0` edits) and exact `15` `export interface` blocks. | Mutating immutable engraver port contracts |

**Oracle Command:**
```bash
npm --prefix web run test -- src/engraver/__tests__/verovioLoader.test.ts src/engraver/__tests__/architectureBoundary.test.ts
```

---

### AC-6 (US-3): Subpath-Safe `sw.js` Cache-First & Bypass Rules

Execute `web/public/sw.js` inside a Node `vm` sandbox providing `self` (`registration.scope`, `addEventListener`, `skipWaiting`, `clients.claim`), `caches`, `fetch`, `URL`, `Request`, `Response`, and `Headers` — testing both `scope = "https://ed.example/"` and `scope = "https://edcariadhy.github.io/jiwa/"`.

| Test ID | Request Input (Method, URL, Headers, Mode) | Expected Behavior | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T6.1** | `node --check web/public/sw.js` | Exits `0` (valid JS syntax). | Syntax error in un-typechecked `public/sw.js` |
| **T6.2** | Static scan of `web/public/sw.js` source | Zero root-anchored `"/jiwa-core.wasm"`, `"/wasm_exec.js"`, `"/vendor/verovio/"`, `"/demos/"`, or `"/assets/"` string literals. | Hardcoding root paths that break GitHub Pages `/jiwa/` subpaths |
| **T6.3** | `POST https://edcariadhy.github.io/jiwa/jiwa-core.wasm?v=bbbbbbbbbbbb` | **Bypassed** (`event.respondWith` not called). | Intercepting non-`GET` requests |
| **T6.4** | `GET https://edcariadhy.github.io/jiwa/audio/soprano.mp3` with header `Range: bytes=0-1023` | **Bypassed** (`event.respondWith` not called). | Intercepting `Range` requests (causes `206` cache failures) |
| **T6.5** | `GET https://cdn.other.example/jiwa/jiwa-core.wasm?v=bbbbbbbbbbbb` | **Bypassed** (cross-origin ignored). | Caching or hijacking cross-origin traffic |
| **T6.6** | `GET https://edcariadhy.github.io/jiwa/sw.js` | **Bypassed** (never self-cached). | Self-caching `sw.js` (prevents SW updates forever) |
| **T6.7** | `GET https://edcariadhy.github.io/jiwa/audio/sample-piano.ogg` (unversioned `audio/*`) | **Bypassed** (`event.respondWith` not called). | Caching unversioned audio samples |
| **T6.8** | `GET https://edcariadhy.github.io/jiwa/jiwa-core.wasm?v=bbbbbbbbbbbb` (also repeat for `wasm_exec.js?v=...`, `vendor/verovio/verovio-wasm.wasm?v=...`, `demos/ode-to-joy.jiwa.json?v=...`) | **Cache-first** from `jiwa-immutable-assets-v1`: hit returns cached with `0` `fetch()`; miss stores `200` non-opaque clone, does not store `404`/`500`/`206`/`opaque`, and asynchronously prunes stale `?v=aaaaaaaaaaaa` for same origin+pathname via `event.waitUntil()`. | Wrong cache bucket, missing stale pruning, or caching non-200 |
| **T6.9** | `GET https://edcariadhy.github.io/jiwa/jiwa-core.wasm` (missing `?v=`) or `?v=dev` | **Not** served cache-first from immutable bucket (bypasses immutable cache). | Caching unversioned or `dev` binaries in SW |
| **T6.10** | `GET https://edcariadhy.github.io/jiwa/assets/studio-22222222.js` with `assets/studio-11111111.js` already cached | **Cache-first** from `jiwa-immutable-assets-v1`; `assets/studio-11111111.js` is **NOT pruned** (different filename hash, open tabs may lazy-load it). | Pruning Vite `assets/*` chunks by directory prefix |

**Oracle Command:**
```bash
node --check web/public/sw.js && npm --prefix web run test -- src/core-client/__tests__/sw.test.ts
```

---

### AC-7 (US-3): Network-First HTML Navigation & SW Lifecycle

| Test ID | Event / Request Input | Expected Behavior | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T7.1** | `GET https://edcariadhy.github.io/jiwa/` (`mode: "navigate"`), network returns fresh `200 OK` HTML `"<html>v2</html>"`, while `jiwa-shell-v1` holds `"<html>v1</html>"`. | Returns `"<html>v2</html>"` (network-first, **not** stale `"v1"`). Updates `jiwa-shell-v1` with `"<html>v2</html>"`. | Cache-first HTML (causes JS-to-WASM skew after deploy) |
| **T7.2** | `GET https://edcariadhy.github.io/jiwa/index.html` with header `Accept: text/html` (`mode: "cors"`), network returns fresh `200 OK`. | Treated as HTML navigation: network-first, updates `jiwa-shell-v1`. | Checking only `request.mode === "navigate"` and missing `Accept: text/html` |
| **T7.3** | Same navigation request as T7.1, network **rejects** (offline `TypeError: Failed to fetch`). | Falls back to cached entry in `jiwa-shell-v1` (exact URL or scope root fallback). | Unhandled rejection / white screen offline |
| **T7.4** | Navigation request returns `500` or `404` HTML from network. | Does **not** overwrite `jiwa-shell-v1` with error page. | Poisoning offline shell cache with error HTML |
| **T7.5** | Dispatch `install` event. | Calls `self.skipWaiting()`; does **NOT** call `fetch()` or precache `jiwa-core.wasm` / `verovio-wasm.wasm` (0 MB precache). | Precaching 13.7 MB of WASM during `install` |
| **T7.6** | Seed buckets: `jiwa-immutable-assets-v1`, `jiwa-shell-v1`, `jiwa-old-assets-v0`, `jiwa-shell-v0`, `third-party-cache-v1`. Dispatch `activate` event. | Deletes `jiwa-old-assets-v0` and `jiwa-shell-v0`; **keeps** `jiwa-immutable-assets-v1`, `jiwa-shell-v1`, and `third-party-cache-v1`; calls `self.clients.claim()`. | Deleting active buckets or deleting non-`jiwa-*` buckets |

**Oracle Command:**
```bash
npm --prefix web run test -- src/core-client/__tests__/sw.test.ts
```

---

### AC-8 (US-3): Deferred Non-Blocking SW Registration

| Test ID | Input Payload / Setup | Expected Output / Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T8.1** | `import.meta.env.DEV = true`, `"serviceWorker" in navigator`. | `navigator.serviceWorker.register` called `0` times (protects Vite HMR). | Registering SW in dev mode and breaking HMR |
| **T8.2** | `import.meta.env.DEV = false`, `document.readyState = "loading"`. | `register` NOT called synchronously before `window` `load` event. After dispatching `load`, called once with `("./sw.js", { updateViaCache: "none" })`. | Calling `register()` during cold boot before `load` |
| **T8.3** | `import.meta.env.DEV = false`, `document.readyState = "complete"`. | Calls `register("./sw.js", { updateViaCache: "none" })` immediately without waiting forever for an already-fired `load` event. | Missing `document.readyState === "complete"` branch |
| **T8.4** | `navigator.serviceWorker` is `undefined`. | Zero throw; `shell.mount()` completes normally. | Unchecked `navigator.serviceWorker.register` crash |
| **T8.5** | `navigator.serviceWorker.register()` returns rejected Promise (`SecurityError`). | Rejection swallowed cleanly; `console.error` called `0` times; `shell.mount()` unblocked. | Unhandled rejection or tripping Playwright strict `console.error` gate |

**Oracle Command:**
```bash
npm --prefix web run test -- src/__tests__/progressiveBoot.test.ts
```

---

### AC-9 (US-4): Continuous Non-Blocking Cold-Boot Indicator

| Test ID | Input Payload / Setup | Expected Output / Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| **T9.1** | Read `web/index.html`. | Inside `<div id="app">`, contains element matching `.jiwa-boot-loader` with `role="status"` and `aria-live="polite"`. | Missing indicator or missing screen-reader semantics |
| **T9.2** | Scan inline `<style>` and markup in `web/index.html` and `.jiwa-boot-loader` rules in `web/src/styles/editor.css`. | `0` external `https?://` URLs (zero CDN/Google Fonts). | Introducing external font/CDN dependency into offline-first boot |
| **T9.3** | Bootstrap DOM test with mock `shell.mount(appRoot)` that calls `appRoot.replaceChildren(el)` synchronously and then awaits a deferred promise. | Before deferred promise resolves, `.jiwa-boot-loader` is attached to `document.body` (outside `#app`) and remains connected/visible. | Leaving loader inside `#app` where `replaceChildren()` wipes it after ~50ms |
| **T9.4** | Resolve deferred `shell.mount()` promise. | `.jiwa-boot-loader` is **removed** from the DOM (`document.querySelector(".jiwa-boot-loader") === null`). | Forgetting to remove loader after mount |
| **T9.5** | Reject deferred `shell.mount()` promise with `new Error("boom")`. | `.jiwa-boot-loader` is **still removed** from the DOM (`finally` block executes). | Removing loader only on happy path (leaves stuck overlay on error) |
| **T9.6** | Inspect `.jiwa-boot-loader` CSS in `web/src/styles/editor.css`. | Contains `position: fixed`, `inset: 0`, `pointer-events: none`, `z-index: var(--z-modal)`, and `@media (prefers-reduced-motion: reduce)`. | Blocking pointer clicks or ignoring reduced motion |
| **T9.7** | Check `git diff -- web/src/styles/tokens.css`. | Empty diff (`0` edits to `tokens.css`). | Unnecessary token churn |

**Oracle Command:**
```bash
npm --prefix web run test -- src/__tests__/progressiveBoot.test.ts
```

---

### AC-10 (US-5): Unit Test Suites & Existing Regression Gate

| Test ID | Check | Expected Result |
| :--- | :--- | :--- |
| **T10.1** | `npm --prefix web run typecheck && npm --prefix web run test` | Exit `0`, zero TypeScript errors, zero failing Vitest suites (`assetCache`, `verovioLoader`, `sw`, `progressiveBoot`, `editorShell`, `wasmClient`, `gate2Parity`, `architectureBoundary`). |
| **T10.2** | Gate #2 cold-boot benchmark inside `gate2Parity.test.ts` | Cold boot latency `< 300ms`. |
| **T10.3** | Count `export interface ` blocks in `web/src/engraver/core/ports.ts` | Exact count `15` (and zero diff on `ports.ts`). |

**Oracle Command:**
```bash
npm --prefix web run typecheck && npm --prefix web run test
```

---

### AC-11 (US-5): Entry Bundle Budget & Code-Splitting Gate

| Test ID | Check | Expected Result |
| :--- | :--- | :--- |
| **T11.1** | `npm --prefix web run build` | Exit `0`, `0` circular-chunk warnings. |
| **T11.2** | Count `.js` files in `web/dist/assets/` | `>= 4` split JS chunks (preserving 10-chunk DAG). |
| **T11.3** | Measure `web/dist/assets/index-*.js` raw and gzip-9 bytes | Raw `<= 163,840 B` (160 KB); gzip-9 `<= 61,440 B` (60 KB). |
| **T11.4** | Scan `web/dist/assets/index-*.js` for `"Abide With Me"` AND `"W. H. Monk"` | Not present together (legacy demo JSON not statically inlined). |

**Oracle Command:**
```bash
npm --prefix web run build && python3 - <<'EOF'
import gzip, os, sys
assets = "web/dist/assets"
js = sorted(f for f in os.listdir(assets) if f.endswith(".js"))
entries = [f for f in js if f.startswith("index-")]
assert len(js) >= 4, f"expected >=4 chunks, got {len(js)}: {js}"
assert entries, f"missing index-*.js in {js}"
raw = open(os.path.join(assets, entries[0]), "rb").read()
gz = gzip.compress(raw, compresslevel=9)
assert len(raw) <= 163_840, f"raw={len(raw)} > 163840"
assert len(gz) <= 61_440, f"gz={len(gz)} > 61440"
txt = raw.decode("utf-8", errors="ignore")
assert not ("Abide With Me" in txt and "W. H. Monk" in txt), "legacy demo inlined"
assert "WasmMcpClient" not in txt, "WasmMcpClient leaked into entry chunk"
print(f"OK chunks={len(js)} entry={entries[0]} raw={len(raw)}B gz={len(gz)}B")
EOF
```

---

### AC-12 (US-5): Goal Oracle 5/7 & Charter Path Guardrails

| Test ID | Check | Expected Result |
| :--- | :--- | :--- |
| **T12.1** | `./scripts/goal-fast-boot-secular-demo-oracle.sh` | Reports `BIZWF_ORACLE_METRIC=71.43` and `FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=5/7` (passing Checks 1, 2, 3, 4 `check:wasm-cache-and-progressive-boot`, and 5; only deferred Epic 4 E2E Checks 6 and 7 fail). |
| **T12.2** | `git status --short` after oracle run | Revert `web/public/jiwa-core.wasm` if dirtied by Check 1 copy (`git checkout -- web/public/jiwa-core.wasm`), since it is outside Charter Allowed Paths. |
| **T12.3** | Charter path audit (`git diff --name-only`) | Every changed file is inside Allowed Paths (`web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**`), with `0` edits to Forbidden/Protected Paths (`pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/src/engraver/core/ports.ts`, `scripts/goal-*.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`). |

**Oracle Command:**
```bash
./scripts/goal-fast-boot-secular-demo-oracle.sh; echo "---"; git status --short
```

---

## 4. Behavioral Mutant Summary (Killed by Suite)

1. **Uncloned `Response` stored in Cache API** → Killed by `T1.3`, `T5.4`, `T6.8` (`bodyUsed` guard).
2. **Blocking `await cache.put()` before return** → Killed by `T1.4` (never-resolving `deferPutPromise`).
3. **Caching `206`/`404`/`500`/`opaque`/`opaqueredirect`** → Killed by `T2.2`, `T2.3`, `T2.4`, `T5.5`, `T6.8`, `T7.4`.
4. **Over-broad stale pruning (wrong origin, sibling asset, or Vite `assets/*`)** → Killed by `T2.1`, `T5.4`, `T6.10`.
5. **Caching unversioned or `v=dev` assets** → Killed by `T2.5`, `T2.6`, `T5.2`, `T6.9`.
6. **Uncaught `caches` errors (`SecurityError`, `QuotaExceededError`, undefined)** → Killed by `T2.7`, `T2.8`, `T2.9`, `T5.5`.
7. **Root-anchored paths breaking GitHub Pages `base: "./"` subpath** → Killed by `T1.2`, `T6.2`, `T6.8`.
8. **Cache-first HTML navigation causing JS↔WASM skew** → Killed by `T7.1`, `T7.2`.
9. **Self-caching `sw.js` or intercepting `Range`/non-`GET`/cross-origin** → Killed by `T6.3`–`T6.7`.
10. **Precaching 13.7 MB WASM on `install` or deleting active/foreign buckets on `activate`** → Killed by `T7.5`, `T7.6`.
11. **Registering SW in `DEV` or blocking cold boot / emitting `console.error`** → Killed by `T8.1`, `T8.2`, `T8.5`.
12. **Leaving `.jiwa-boot-loader` inside `#app` (wiped on mount) or not removing in `finally`** → Killed by `T9.3`, `T9.5`.
13. **Cross-domain import from `core-client` into `engraver/`** → Killed by `T5.6`.
14. **Barrel import leaking `WasmMcpClient` into entry chunk** → Killed by `T3.5`, `T11.3`.

---

## 5. SEiT End-to-End Verification Runbook

Run in order from repo root after SWE completes Phases 1–3:

```bash
# 1. Service Worker syntax check
node --check web/public/sw.js

# 2. Typecheck + all Vitest suites (including new AC-1..AC-9 tests & boundary gates)
npm --prefix web run typecheck && npm --prefix web run test

# 3. Build + entry bundle budget + chunk count + no inlined demo / barrel leak
npm --prefix web run build

# 4. Goal oracle (expect 5/7 passing, BIZWF_ORACLE_METRIC=71.43)
./scripts/goal-fast-boot-secular-demo-oracle.sh || true

# 5. Clean up oracle Check 1 side-effect if dirty
git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true

# 6. Verify immutable ports & tokens untouched + Charter path guardrails
git diff -- web/src/engraver/core/ports.ts web/src/styles/tokens.css
git status --short
```
