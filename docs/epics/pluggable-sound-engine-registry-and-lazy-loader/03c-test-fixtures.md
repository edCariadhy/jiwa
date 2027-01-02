# 03c. Independent Test Plan & Fixtures — `pluggable-sound-engine-registry-and-lazy-loader`

> **Epic:** `pluggable-sound-engine-registry-and-lazy-loader` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 2 of 5)  
> **Stage:** `3B` — QA Agent (`black-box`, independent test oracle)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`)  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md`, `scripts/goal-pluggable-soundbanks-oracle.sh`, and repository `AGENTS.md`. Zero files under `internal/adapters/*` or `(^|/)src/*` were read or modified.  
> **Primary Consumers:** `swe-agent` (red-green test harness guidance, without weakening oracles) and `seit-agent` (`07-working-tool.md` final verification).

---

## 1. Test Strategy, Independence Rules & Oracle Summary

### Test Pyramid & Scope

| Layer | Target Suite / Gate | Purpose |
| :--- | :--- | :--- |
| **Pure Unit / Contract** | `web/src/playback/core/__tests__/soundbankManifest.test.ts` | Deterministic URL/path security, manifest schema ceilings, prototype-pollution guards, config precedence, and `purity.test.ts` compliance |
| **Adapter / Lifecycle** | `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` | Zero cold-boot I/O, Cache API persistence/fault-isolation, streaming progress, single-flight dedupe, ref-counted abort, generation fencing, `forceSynth` lock, `WebAudioPlayer` bidirectional sync, and teardown |
| **Regression / Build** | `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` | Zero Go/TS/Vitest regressions, `>= 4` JS chunks, entry JS `<= 160 KB` raw and `<= 60 KB` gzipped |
| **Goal Oracle & Policy** | `./scripts/goal-pluggable-soundbanks-oracle.sh`, ontology/path checks | `>= 4/8` (`BIZWF_ORACLE_METRIC >= 50.00`), checks 1/2/3/7 `PASS`, `editor/domain/ports.ts` at `15` interfaces, zero `cc0`/`soundfont` non-test filenames in `web/src/playback/` |

### Global Deterministic Fixtures

All tests MUST use injected fakes (`fetch`, `caches`, timers, `AbortController`, `VoiceRendererPort`, `SoundEnginePlugin`) with zero live network access and zero global state mutation leaks.

#### Fixture `FX-MANIFEST-CC0-VALID` (Valid CC0 Multi-Zone Manifest)
```json
{
  "schemaVersion": "1.0",
  "engineId": "cc0-acoustic",
  "packId": "chamber-strings-v1",
  "license": "CC0-1.0",
  "totalBytes": 4200000,
  "assets": [
    {
      "id": "violin-c4",
      "path": "strings/violin-c4.ogg",
      "bytes": 2000000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "family": "strings",
      "rootMidi": 60,
      "sampleRate": 48000,
      "loop": true,
      "loopStartSample": 12000,
      "loopEndSample": 96000
    },
    {
      "id": "cello-c3",
      "path": "strings/cello-c3.ogg",
      "bytes": 2200000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
      "family": "strings",
      "rootMidi": 48,
      "sampleRate": 48000,
      "loop": false
    }
  ]
}
```

#### Fixture `FX-MANIFEST-SF2-VALID` (Valid SoundFont Manifest)
```json
{
  "schemaVersion": "1.0",
  "engineId": "soundfont",
  "packId": "general-choir-v1",
  "license": "MIT",
  "totalBytes": 1048576,
  "assets": [
    {
      "id": "choir-sf2",
      "path": "sf2/general-choir.sf2",
      "bytes": 1048576,
      "format": "sf2",
      "mime": "application/octet-stream"
    }
  ]
}
```

#### Fixture `FX-BASE-URLS`
- Default: `"https://edCariadhy.github.io/jiwa-soundbanks/"`
- Valid HTTPS without trailing slash: `"https://cdn.example.org/banks"` -> `"https://cdn.example.org/banks/"`
- Valid local HTTP: `"http://localhost:8080/banks"`, `"http://127.0.0.1:4173/audio"`, `"http://[::1]:4173/audio"`
- Valid relative: `"./audio/soundbanks"`, `"./banks/"`

---

## 2. Acceptance Criteria Test Matrix (`AC-1` – `AC-12`)

### AC-1 — Consumer-Owned Ports & Frozen Editor/Quality Interfaces

- **Goal:** Confirm `web/src/playback/ports.ts` exports all required four-mode types/interfaces as pure types while `PlaybackQualityMode`, `PlaybackQualityPort`, and `web/src/editor/domain/ports.ts` (`15` interfaces) remain untouched.
- **Deterministic Input & Expected Output:**
  - **T1.1 (Canonical exports present):** Compile-time type test importing from `web/src/playback/ports.ts`:
    - Union values of `SoundEngineId`: exactly `"fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont"`.
    - Union values of `SoundEnginePhase`: `"idle" | "loading" | "ready" | "fallback" | "error"`.
    - Union values of `SoundEngineFallbackReason`: `"force-synth-locked" | "not-registered" | "load-failed" | "activation-failed" | "offline" | "http-error" | "timeout" | "invalid-manifest" | "cancelled" | "disposed"`.
    - Required interfaces & method counts: `SoundbankLoaderPort` (3: `loadManifest`, `loadAsset`, `dispose`), `SoundEnginePlugin` (4: `activate`, `getVoiceRenderer`, `deactivate`, `dispose` + `readonly id: SoundEngineId`), `SoundEngineRegistrar` (1: `register`), `SoundEngineRegistry` (5: `activate`, `getActiveVoiceRenderer`, `getStatus`, `onStatusChange`, `dispose`), `SoundEngineControlPort` (4: `getSoundEngine`, `setSoundEngine`, `getSoundEngineStatus`, `onSoundEngineStatus`).
    - `SoundEngineLoader` type signature: `() => Promise<SoundEnginePlugin>` (zero Web Audio/DOM parameters).
    - `SoundbankProgressEvent` fields: `engineId?`, `phase: "manifest" | "asset"`, `assetPath`, `loadedBytes`, `totalBytes: number | null`, `fraction: number | null`, `fromCache`.
    - `SoundEngineStatus` fields: `activeEngineId`, `requestedEngineId`, `phase`, `progress: SoundbankProgressEvent | null`, `fallbackReason?`, `detail?`, `generation`.
  - **T1.2 (Type-only purity):** Verify `web/src/playback/ports.ts` emits zero runtime JS statements (no classes, functions, `const` values, or side effects).
  - **T1.3 (Backward compatibility):** `PlaybackQualityPort` still has `<= 4` methods and `getQualityMode(): "fast-offline" | "studio-samples"`. `web/src/editor/domain/ports.ts` has exactly `15` `export interface` declarations.
- **Boundary / Mutant-Killing Cases:**
  - **M1.1:** Widening `PlaybackQualityMode` to include `"cc0-acoustic"` or `"soundfont"` -> must fail `npm --prefix web run typecheck` (or contract assertion).
  - **M1.2:** Adding a 16th `export interface` to `web/src/editor/domain/ports.ts` -> must fail oracle Check 2 (`expected 15`).
  - **M1.3:** Adding a `WebAudio` / `AudioContext` parameter to `SoundEnginePlugin.activate` -> must fail type contract check.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck && \
  python3 -c 'import re; t=open("web/src/editor/domain/ports.ts").read(); n=len(re.findall(r"^\s*export\s+interface\s+",t,re.M)); assert n==15, f"got {n}"; print("OK: 15 interfaces")'
  ```

---

### AC-2 — Soundbank Config Precedence & Validation

- **Goal:** Verify `resolvePlaybackConfig()` adds `soundbankBaseUrl` and `soundbankFetchTimeoutMs` with exact precedence, clamping, and safe fallback.
- **Deterministic Input & Expected Output:**
  - **T2.1 (Defaults):** `resolvePlaybackConfig({}, {})` -> `soundbankBaseUrl === "https://edCariadhy.github.io/jiwa-soundbanks/"`, `soundbankFetchTimeoutMs === 15000`.
  - **T2.2 (Env override):** `resolvePlaybackConfig({}, { VITE_SOUNDBANK_BASE_URL: "https://cdn.example.org/banks" })` -> `soundbankBaseUrl === "https://cdn.example.org/banks/"`.
  - **T2.3 (Runtime override beats env):** `resolvePlaybackConfig({ soundbankBaseUrl: "https://override.example.org/audio/" }, { VITE_SOUNDBANK_BASE_URL: "https://env.example.org/banks/" })` -> `"https://override.example.org/audio/"`.
  - **T2.4 (Timeout clamping):**
    - `soundbankFetchTimeoutMs: 0` or `-500` -> clamped to `1`.
    - `soundbankFetchTimeoutMs: 999999` -> clamped to `300000`.
    - `soundbankFetchTimeoutMs: 25000` -> `25000`.
  - **T2.5 (Existing fields preserved):** `forceSynth: true` and all pre-existing defaults remain identical when soundbank options are omitted.
- **Boundary / Mutant-Killing Cases:**
  - **M2.1 (Invalid runtime override falls back to default, NOT unvalidated pass-through):** `overrides.soundbankBaseUrl = "javascript:alert(1)"` with valid env URL `https://env.example.org/banks/` -> check fallback resolves to validated default or env per spec; specifically blank `""`, `"   "`, `"http://evil.example.com/"`, or `"ftp://host/x"` MUST NOT be returned raw (must equal `DEFAULT_SOUNDBANK_BASE_URL` when env is also absent/invalid).
  - **M2.2 (Node env safety):** Calling `resolvePlaybackConfig()` with no `import.meta.env` / bare Node environment must not throw `ReferenceError`.
  - **M2.3 (NaN / Infinity timeout):** Passing `NaN` or `Infinity` must not leave `NaN`/`Infinity` in config (must fall back to `15000` or clamp to `[1, 300000]`).
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/core/__tests__/soundbankManifest.test.ts
  ```

---

### AC-3 — Pure Manifest URL & Path Security

- **Goal:** Prove `normalizeSoundbankBaseUrl`, `tryNormalizeSoundbankBaseUrl`, and `resolveSoundbankAssetUrl` enforce strict scheme, host, encoding, and path-containment invariants.
- **Deterministic Input & Expected Output:**
  - **T3.1 (Valid base URLs normalized with single trailing `/`):**
    - `"https://edCariadhy.github.io/jiwa-soundbanks"` -> `"https://edCariadhy.github.io/jiwa-soundbanks/"`
    - `"https://edCariadhy.github.io/jiwa-soundbanks/"` -> `"https://edCariadhy.github.io/jiwa-soundbanks/"`
    - `"http://localhost:8080/banks"` -> `"http://localhost:8080/banks/"`
    - `"http://127.0.0.1:4173/audio"` -> `"http://127.0.0.1:4173/audio/"`
    - `"http://[::1]:4173/audio"` -> `"http://[::1]:4173/audio/"`
    - `"./audio/soundbanks"` -> `"./audio/soundbanks/"`
  - **T3.2 (Valid asset resolution):**
    - `resolveSoundbankAssetUrl("https://edCariadhy.github.io/jiwa-soundbanks/", "strings/violin-c4.ogg")` -> `"https://edCariadhy.github.io/jiwa-soundbanks/strings/violin-c4.ogg"`
    - With optional `versionToken: "abcdef01"`: appends `?v=abcdef01` (or equivalent version query param) only after proving `resolved.origin === base.origin && resolved.pathname.startsWith(base.pathname)`.
  - **T3.3 (`tryNormalizeSoundbankBaseUrl` non-throwing):** Returns `null` (or failure sentinel) on invalid input while `normalizeSoundbankBaseUrl` throws `PlaybackDomainError` with code `"ErrInvalidPlaybackPlan"`.
- **Boundary / Mutant-Killing Cases (Security Red-Team Matrix):**
  - **M3.1 (Rejected schemes):** `"javascript:alert(1)"`, `"data:text/plain,hi"`, `"file:///etc/passwd"`, `"ftp://example.com/bank/"` -> rejected.
  - **M3.2 (Non-localhost HTTP & numeric/hex IP bypasses):** `"http://example.com/bank/"`, `"http://2130706433/bank/"`, `"http://0x7f000001/bank/"`, `"http://127.1/bank/"`, `"http://localhost.evil.com/bank/"` -> rejected.
  - **M3.3 (Authority `@` / empty userinfo bypass):** `"https://@evil.com/bank/"`, `"https://user:pass@edCariadhy.github.io/jiwa-soundbanks/"`, `"http://localhost@evil.com/"` -> rejected.
  - **M3.4 (Control chars, whitespace, query, fragment, backslash):** Strings containing `\u0000`, `\n`, `\r`, `\t`, internal spaces, `\`, `?`, `#` -> rejected.
  - **M3.5 (Percent-encoded separator bypasses):** `"https://example.com/a%2f..%2fb/"`, `"./audio/%2e%2e/secret"`, `"./audio/a%5cb"`, `"./audio/a%00b"` -> rejected.
  - **M3.6 (Relative base depth & dot segments):** `""`, non-string (`null`, `123`), length `2049`, `"././a"`, `"./../a"`, `"./a/b/c/d/e/f/g/h/i/j/k/l/m/n/o/p/q"` (17 segments) -> rejected.
  - **M3.7 (Asset path traversal & containment escape):** `"/abs/path.ogg"`, `"//evil.com/x.ogg"`, `"strings/sub/"`, `"https://evil.com/x.ogg"`, `"strings\\x.ogg"`, `"strings/x.ogg?a=1"`, `"strings/x.ogg#frag"`, `"../escape.ogg"`, `"./x.ogg"`, `"strings/../other.ogg"`, path length `513`, `17` segments, `"strings/x.ogg\u0000"` -> all rejected.
  - **M3.8 (Invalid `versionToken`):** `"xyz"` (non-hex), `"abc1234"` (length 7 < 8), `"a".repeat(65)` (length 65 > 64) -> rejected.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/core/__tests__/soundbankManifest.test.ts
  ```

---

### AC-4 — Manifest Schema Bounds & Core Purity

- **Goal:** Verify `parseSoundbankManifest` / `parseSoundbankManifestJson` enforce every size, count, uniqueness, license, prototype-pollution, and `.sf2`/`.sf3` invariant, and `core/soundbankManifest.ts` passes `purity.test.ts` (`<= 500` LOC, zero forbidden tokens).
- **Deterministic Input & Expected Output:**
  - **T4.1 (Valid CC0 manifest):** Parsing `FX-MANIFEST-CC0-VALID` returns a deeply frozen object (`Object.isFrozen(m) === true`, `Object.isFrozen(m.assets) === true`, `Object.isFrozen(m.assets[0]) === true`) with exact matching fields.
  - **T4.2 (Valid SoundFont manifest):** Parsing `FX-MANIFEST-SF2-VALID` succeeds and preserves `.sf2` asset metadata.
  - **T4.3 (Permissive license allowlist):** All 7 allowed licenses pass: `"CC0-1.0"`, `"CC0"`, `"MIT"`, `"ISC"`, `"BSD-2-Clause"`, `"BSD-3-Clause"`, `"Apache-2.0"`.
  - **T4.4 (Allowed `engineId` values):** `"studio-samples"`, `"cc0-acoustic"`, `"soundfont"` accepted; `"fast-offline"` rejected in a remote manifest.
  - **T4.5 (Static purity & LOC):** `web/src/playback/core/soundbankManifest.ts` is `<= 500` LOC and contains zero forbidden tokens (`window`, `document`, `AudioContext`, `fetch(`, `setTimeout`, `performance`, `editor`, `engraver`, `ScoreDTO`, `Rational`), including inside string literals after comment stripping.
- **Boundary / Mutant-Killing Cases:**
  - **M4.1 (Raw JSON ceiling):** JSON string of `524289` bytes (`512 KiB + 1`) -> rejected *before* `JSON.parse` with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`.
  - **M4.2 (Asset count bounds):** `0` assets -> rejected; `513` assets -> rejected; `512` assets (within totalBytes) -> accepted.
  - **M4.3 (Single asset & pack byte ceilings):** Single asset `268435457` bytes (`256 MiB + 1`) -> rejected; 3 assets totaling `536870913` bytes (`512 MiB + 1`) -> rejected; exact `256 MiB` single asset -> accepted.
  - **M4.4 (Total-bytes mismatch):** `totalBytes: 4199999` when `sum(assets.bytes) === 4200000` -> rejected; off-by-one `+1` -> rejected.
  - **M4.5 (Duplicate ID / path):** Two assets sharing `id: "violin-c4"` OR sharing `path: "strings/violin-c4.ogg"` -> rejected.
  - **M4.6 (Disallowed license / unknown schemaVersion):** `license: "GPL-3.0"`, `"CC-BY-NC-4.0"`, `"Proprietary"`, `""`, or `schemaVersion: "2.0"` -> rejected.
  - **M4.7 (Prototype pollution):** JSON string containing `'{"__proto__":{"polluted":true},...}'`, own key `"constructor"`, or own key `"prototype"` at root or asset level -> rejected AND `({}).polluted` remains `undefined`.
  - **M4.8 (SoundFont missing `.sf2`/`.sf3`):** Manifest with `engineId: "soundfont"` containing only `.ogg` or `.wav` assets -> rejected.
  - **M4.9 (Invalid optional fields):** Bad `sha256` (63 hex chars or non-hex), unsupported `format: "exe"`, non-plain root (`[]`, `null`, `"str"`), or negative/non-integer `bytes` -> rejected.
  - **M4.10 (Immutability):** Attempting to mutate returned manifest or nested asset array/object throws in strict mode.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/core/__tests__/soundbankManifest.test.ts src/playback/core/__tests__/purity.test.ts && \
  wc -l web/src/playback/core/soundbankManifest.ts
  ```
  (Pass condition: both Vitest files pass and line count `<= 500`.)

---

### AC-5 — Zero Cold-Boot I/O & Fault-Isolated Cache API

- **Goal:** Verify `LazySoundbankLoader` performs zero I/O at construction, persists only validated `200` responses in `jiwa-soundbanks-v1`, serves repeat loads offline from Cache API, degrades silently when Cache API fails, and evicts corrupt cached manifests.
- **Deterministic Input & Expected Output:**
  - **T5.1 (Zero cold-boot I/O):** Construct `LazySoundbankLoader` with spies on `fetch`, `caches.open`, and a getter spy on `globalThis.caches`. Assert call counts are `0`, `0`, `0`.
  - **T5.2 (Invalid `baseUrl` deferred to load time):** Construct with `baseUrl: "javascript:alert(1)"`. Assert constructor does NOT throw; calling `loadManifest(...)` resolves to `{ ok: false, reason: "invalid-url", detail: ... }`.
  - **T5.3 (Cache write + offline hit):**
    - First call with mocked `200` response (`FX-MANIFEST-CC0-VALID`) -> fetches once, opens `"jiwa-soundbanks-v1"`, calls `cache.put(...)`, returns `{ ok: true, ..., fromCache: false }`.
    - Second call with `fetch` replaced by a spy throwing `TypeError("Failed to fetch")` -> `fetch` called `0` times, returns `{ ok: true, ..., fromCache: true }`, emits single terminal progress event `{ fromCache: true, fraction: 1 }`.
  - **T5.4 (Fault-isolated Cache API):**
    - `caches === undefined` -> succeeds via network-only, zero errors thrown.
    - `caches.open` rejects with `SecurityError` -> degrades silently to network-only, returns `{ ok: true }`.
    - `cache.put` rejects with `QuotaExceededError` -> degrades silently, still returns `{ ok: true }` with loaded bytes/manifest.
- **Boundary / Mutant-Killing Cases:**
  - **M5.1 (Never cache bad responses):** Verify `cache.put` is called `0` times for:
    - HTTP `503` / `404` / `206` (any `status !== 200`)
    - `response.type === "opaque"` or redirected response
    - Body exceeding `maxBytes`
    - Truncated body where received bytes `< uncompressed Content-Length`
    - `200 OK` manifest JSON failing `parseSoundbankManifestJson`
  - **M5.2 (Corrupt cached manifest eviction):** Seed `jiwa-soundbanks-v1` with invalid JSON `"{corrupt"` (or schema-invalid manifest). Call `loadManifest(...)`: assert `cache.delete(key)` is called, network refetch runs, and valid network response replaces the corrupt entry.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts -t "cache|cold-boot|invalid-url"
  ```

---

### AC-6 — Streaming Progress, Single-Flight Dedupe & Error Containment

- **Goal:** Verify streaming `ReadableStreamDefaultReader` progress, `arrayBuffer()` fallback, single-flight dedupe with isolated buffers, ref-counted abort, timeout/caller `AbortSignal`, and zero unhandled rejections.
- **Deterministic Input & Expected Output:**
  - **T6.1 (Streaming progress):** Mock `200` response with `Content-Length: 1000` and 4-chunk `ReadableStream` (`250, 250, 250, 250`). Assert emitted `SoundbankProgressEvent` updates have monotonic `loadedBytes` (`250 -> 500 -> 750 -> 1000`), `totalBytes === 1000`, `fraction` (`0.25 -> 0.5 -> 0.75 -> 1`), `fromCache: false`, and `reader.releaseLock()` is called.
  - **T6.2 (Unknown `Content-Length` fallback):** Response with no `Content-Length` and no `expectedBytes` emits `totalBytes: null`, `fraction: null` during chunks (and final completion without NaN).
  - **T6.3 (`arrayBuffer()` fallback):** Response with `body: undefined` (no `getReader`) falls back to `response.arrayBuffer()` and emits terminal event with `fraction: 1, fromCache: false`.
  - **T6.4 (Single-flight dedupe + buffer isolation):** Fire two concurrent `loadAsset(url)` calls for the same normalized URL. Assert underlying `fetch` is called **once**. Detach/neuter caller A's returned `ArrayBuffer` (or mutate its `Uint8Array` view byte 0 to `0xFF`) -> caller B's `ArrayBuffer` remains intact and unmutated.
  - **T6.5 (Error containment):** Simulate:
    - HTTP `503` -> `{ ok: false, reason: "http-error", ... }`
    - Network `TypeError("Failed to fetch")` -> `{ ok: false, reason: "offline", ... }`
    - Exceeding `soundbankFetchTimeoutMs` -> `{ ok: false, reason: "timeout", ... }`
    - Caller `AbortSignal` aborted -> `{ ok: false, reason: "cancelled", ... }`
    - `loader.dispose()` during active fetch -> pending callers resolve to `{ ok: false, reason: "disposed", ... }` with `0` unhandled rejections.
- **Boundary / Mutant-Killing Cases:**
  - **M6.1 (Ref-counted abort safety):** Two waiters share one in-flight `loadAsset`. Caller A has a `20 ms` timeout (or aborts early); caller B has a `5000 ms` timeout. Caller A resolves to `{ ok: false, reason: "timeout" | "cancelled" }`, while the shared `AbortController` MUST remain un-aborted and caller B succeeds with `{ ok: true }`. Only when **both** A and B cancel (`waiters.size === 0`) does the underlying `fetch` signal abort.
  - **M6.2 (Mid-stream size-limit abort):** Response claims `Content-Length: 100` (or omits it) but streams `maxBytes + 1` bytes. Reader aborts immediately, `releaseLock()` runs, nothing is cached, and caller receives `{ ok: false, reason: "size-limit-exceeded", ... }`.
  - **M6.3 (Throwing progress listener isolation):** If an `onProgress` callback throws `new Error("boom")`, remaining listeners still fire and the load still succeeds.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts -t "stream|progress|dedupe|abort|timeout|503|offline|dispose"
  ```

---

### AC-7 — Four-Mode Lazy Registry & Dynamic `import()` Seam

- **Goal:** Verify `LazySoundEngineRegistry` supports all four `SoundEngineId`s, lazily imports `"studio-samples"` via real dynamic `import("./studioSampleVoice")`, keeps `"fast-offline"` built-in, resolves unregistered `"cc0-acoustic"`/`"soundfont"` to clean fallback, and introduces zero `cc0`/`soundfont` non-test filenames.
- **Deterministic Input & Expected Output:**
  - **T7.1 (Built-in `fast-offline`):** Activating `"fast-offline"` succeeds with `0` network calls, `0` cache opens, `activeEngineId: "fast-offline"`, `phase: "ready"` (or `"idle"` initially).
  - **T7.2 (Unregistered `cc0-acoustic` and `soundfont`):** Calling `activate("cc0-acoustic")` or `activate("soundfont")` when unregistered resolves to `{ ok: false, activeEngineId: "fast-offline", reason: "not-registered", status: { phase: "fallback", fallbackReason: "not-registered", activeEngineId: "fast-offline", requestedEngineId: "cc0-acoustic" | "soundfont", ... } }`.
  - **T7.3 (Registered plugin lazy load):** Registering a mock factory via `registrar.register("cc0-acoustic", loader)` invokes `loader()` only when `activate("cc0-acoustic")` is called (zero calls on registration or boot), calls `plugin.activate({ signal, onProgress, events })`, and transitions `status.phase` from `"loading"` to `"ready"`.
  - **T7.4 (Real dynamic `import()` seam):** `createLazyStudioEngineLoader` uses `await import("./studioSampleVoice")`, and `web/src/playback/liveRuntime.ts` does NOT statically import `StudioSampleVoiceAdapter`.
  - **T7.5 (Filename guardrail):** Zero non-test files under `web/src/playback/` match `*cc0*` or `*soundfont*` (case-insensitive).
- **Boundary / Mutant-Killing Cases:**
  - **M7.1 (Eager registration loader):** Calling `loader()` inside `register()` instead of `activate()` -> fails T7.3 call-count assertion (`0`).
  - **M7.2 (Premature Epic 3–4 stub files):** Adding `web/src/playback/adapters/cc0AcousticVoice.ts` or `soundfontVoice.ts` during Epic 2 -> fails T7.5 filename check.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts -t "registry|unregistered|studio" && \
  python3 -c 'import os; bad=[os.path.join(r,f) for r,_,fs in os.walk("web/src/playback") for f in fs if f.endswith(".ts") and ".test." not in f and "__tests__" not in r and ("cc0" in f.lower() or "soundfont" in f.lower())]; assert not bad, f"forbidden filenames: {bad}"; print("OK: no cc0/soundfont non-test files")'
  ```

---

### AC-8 — Generation Fencing, Outgoing Teardown & `forceSynth` Lock

- **Goal:** Verify monotonic `activationGeneration` fencing across rapid concurrent switches, outgoing plugin deactivation, same-engine reactivation safety, and `forceSynth: true` lock-out.
- **Deterministic Input & Expected Output:**
  - **T8.1 (Rapid concurrent switch `A -> B`):** Start `activate("cc0-acoustic")` (deferred slow loader/activate). Before it resolves, call `activate("soundfont")` (fast resolving). Assert:
    - Engine A's `AbortSignal.aborted === true`.
    - Engine B becomes active (`activeEngineId: "soundfont"`, `phase: "ready"`, `generation` strictly greater than A's).
    - When Engine A's deferred loader/activate resolves afterwards, it emits `0` status updates, does NOT replace Engine B, and its stale plugin is disposed (or deactivated) cleanly.
  - **T8.2 (Stale progress fenced):** Progress callback invoked by superseded Engine A after Engine B started emits `0` updates to `onStatusChange`.
  - **T8.3 (Outgoing teardown on switch and failure):**
    - Active Engine A -> switch to Engine B (succeeds) -> `engineA.deactivate(releaseFadeSec)` called once.
    - Active Engine A -> switch to Engine B (throws / rejects during `activate`) -> `engineA.deactivate(releaseFadeSec)` called, active plugin cleared, status transitions to `{ activeEngineId: "fast-offline", phase: "fallback", fallbackReason: "activation-failed" | "load-failed" }` with `0` unhandled rejections.
  - **T8.4 (Same-engine reactivate):** Calling `activate("cc0-acoustic")` when `"cc0-acoustic"` is already active does NOT self-deactivate the active plugin or destroy cached assets.
  - **T8.5 (`forceSynth: true` lock-out):** With `forceSynth: true`, calling `activate("studio-samples")`, `activate("cc0-acoustic")`, or `activate("soundfont")` invokes `loader()` `0` times, increments `generation`, emits `phase: "fallback"` with `fallbackReason: "force-synth-locked"`, and resolves `{ ok: false, activeEngineId: "fast-offline", reason: "force-synth-locked" }`.
- **Boundary / Mutant-Killing Cases:**
  - **M8.1 (Last-to-resolve wins bug):** Removing `activationGeneration` guard lets slow Engine A overwrite fast Engine B -> killed by T8.1.
  - **M8.2 (Zombie progress leak):** Forgetting generation check inside `onProgress` lets A overwrite B's progress UI -> killed by T8.2.
  - **M8.3 (Force-synth bypass):** Checking `forceSynth` *after* calling `loader()` -> killed by T8.5 asserting `loader` call count `=== 0`.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts -t "generation|fence|forceSynth|deactivate|concurrent"
  ```

---

### AC-9 — `WebAudioPlayer` & `liveRuntime` Integration

- **Goal:** Verify `WebAudioPlayer` implements `SoundEngineControlPort` with optional `soundEngineRegistry?`, keeps `setQualityMode` synchronous and bidirectionally synced without recursion, routes voices cleanly without double-cancelling, clears listeners on `dispose()`, and performs zero cold-boot I/O.
- **Deterministic Input & Expected Output:**
  - **T9.1 (Backward-compatible constructor & cold boot):** `createWebAudioPlayer()` without `soundEngineRegistry` succeeds and compiles with existing `harness.ts`. `createLiveWebAudioPlaybackRuntime()` and `createWebAudioPlayer()` execute `0` `fetch()`, `0` `caches.open()`, and `0` `AudioContext` constructions.
  - **T9.2 (Bidirectional sync without mutual recursion):**
    - `setQualityMode("studio-samples")` returns synchronously, updates `getQualityMode() === "studio-samples"`, and reconciles `soundEngineRegistry`.
    - `await setSoundEngine("cc0-acoustic")` (with fake active plugin) activates `cc0-acoustic` and reconciles `getQualityMode() === "fast-offline"` so built-in studio voices/hall reverb do not double-render.
    - Calling `setQualityMode("fast-offline")` while `cc0-acoustic` is active downgrades the registry back to `"fast-offline"`.
    - Zero stack overflow / infinite recursion between `setQualityMode` and `setSoundEngine`.
  - **T9.3 (Voice routing & deduplicated teardown):**
    - With distinct mock plugin voice renderer active (`cc0-acoustic`), `ScheduleVoice` dispatches to the plugin voice renderer (not `synthVoice`/`hybridVoice`).
    - `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` forward to the plugin voice renderer **once** when it is distinct from `studioVoice`/`hybridVoice`/`synthVoice`, and still forward to built-in voices so `harness.ts` counts are never doubled and downgraded notes stop cleanly.
  - **T9.4 (Zero listener / lifecycle leaks):** Subscribe via `onSoundEngineStatus`, verify `subscriberCount()` increases by `1`, call `dispose()`, verify `subscriberCount() === 0`, registry `dispose()` was invoked synchronously, and no post-dispose notifications fire.
- **Boundary / Mutant-Killing Cases:**
  - **M9.1 (Double-cancellation when plugin === `studioVoice`):** If `getActiveVoiceRenderer()` returns the same instance as `studioVoice`, failing to deduplicate causes `CancelVoicesFrom` count to jump from `1` to `2` -> killed by T9.3.
  - **M9.2 (Listener leak on dispose):** Omitting `soundEngineStatusListeners.clear()` leaves `subscriberCount() > 0` after `dispose()` -> killed by T9.4 and the 1,000-cycle contract test.
  - **M9.3 (Double-render on external engine):** Leaving `StudioQualityMachine` in `"studio-samples"` while `cc0-acoustic` is active -> killed by T9.2.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts src/playback/__tests__/webAudioPlayer.contract.test.ts src/playback/__tests__/studioSampleAndReverb.test.ts src/playback/__tests__/naturalStudioPlayback.test.ts
  ```

---

### AC-10 — Dedicated Vitest Suites & Zero Regressions

- **Goal:** Confirm both required new test files exist, cover all scenarios in `AC-1`–`AC-9`, and `typecheck` + full Vitest suite pass with zero regressions.
- **Deterministic Input & Expected Output:**
  - `web/src/playback/core/__tests__/soundbankManifest.test.ts` exists and passes.
  - `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` exists and passes.
  - Zero skipped/disabled tests (`.skip`, `.todo`, `.only`) inside either new file.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```

---

### AC-11 — Go Core, Vite Bundle Budget & Frozen Goal Oracle

- **Goal:** Verify full Go core race suite, Vite production build bundle budget, and frozen goal oracle score `>= 4/8` (`50.00%`).
- **Deterministic Input & Expected Output:**
  - `go test -race -count=1 ./pkg/core/...` exits `0`.
  - `npm --prefix web run build` exits `0` with `>= 4` JS chunks in `web/dist/assets/*.js` and `web/dist/assets/index-*.js <= 163840` bytes raw and `<= 61440` bytes gzipped (level 9).
  - `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for:
    1. `check:musical-dynamic-gain-and-headroom`
    2. `check:pluggable-sound-engine-registry`
    3. `check:lazy-soundbank-loader-and-cache`
    4. `check:bundle-budget-ontology-and-tests`
  - Output contains `BIZWF_ORACLE_METRIC=50.00` (or higher).
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run build && \
  ./scripts/goal-pluggable-soundbanks-oracle.sh || true
  ```
  (Note: the oracle script exits `1` until all 8/8 checks pass across Epics 3–5; `SEiT` parses its stdout lines and asserts checks 1, 2, 3, 7 are `[PASS]` and `BIZWF_ORACLE_METRIC >= 50.00`.)

---

### AC-12 — Ontology & Charter Path Guardrails

- **Goal:** Verify `web/src/playback/**` respects the `web_playback` import firewall (`docs/ontology.cue`), `main.ts` and `editor/domain/ports.ts` remain untouched, and no forbidden/protected paths were modified.
- **Deterministic Input & Expected Output:**
  - Zero imports in `web/src/playback/**` referencing `core-client` or `editor`.
  - `git diff --name-only main...HEAD` (or working tree vs base) contains zero edits to:
    - `pkg/core/**`
    - `web/public/audio/**`
    - `web/src/editor/**`
    - `web/src/main.ts`
    - `web/vite.config.ts`
    - `docs/ontology.cue`
    - `scripts/goal-pluggable-soundbanks-oracle.sh`
    - `scripts/goal-verify.sh`
    - `.bizwf/goals/**`
    - `.github/workflows/**`
    - `Makefile`, `go.mod`, `go.sum`
- **SEiT Verification Oracle:**
  ```bash
  python3 -c '
  import os, re
  bad = []
  for r, _, fs in os.walk("web/src/playback"):
      for fn in fs:
          if not fn.endswith(".ts"): continue
          p = os.path.join(r, fn)
          t = open(p, encoding="utf-8").read()
          for m in re.finditer(r"from\s+[\"'\'']([^\"'\'']+)[\"'\'']", t):
              spec = m.group(1)
              if "core-client" in spec or "/editor" in spec or spec.startswith("../editor"):
                  bad.append((p, spec))
  assert not bad, f"ontology import violation: {bad}"
  print("OK: web_playback import firewall clean")
  ' && \
  git status --short
  ```

---

## 3. Traceability Summary (`AC-1` – `AC-12`)

| AC | User Story | Primary Oracle / Suite | Mutant-Killing Coverage |
| :--- | :---: | :--- | :--- |
| **AC-1** | US-1 | `typecheck` + `ports.ts` 15-interface check | Widened `PlaybackQualityMode`, 16th editor interface, AudioContext leak |
| **AC-2** | US-1 | `soundbankManifest.test.ts` | Invalid override pass-through, missing Node env, `NaN`/`Infinity` timeout |
| **AC-3** | US-2 | `soundbankManifest.test.ts` | Schemes, numeric/hex IPs, `@` userinfo, `%2e/%2f/%5c/%00`, traversal, bad token |
| **AC-4** | US-2 | `soundbankManifest.test.ts` + `purity.test.ts` | `512 KiB+1`, `0`/`513` assets, `256/512 MiB+1`, sum mismatch, `__proto__`, missing `.sf2`/`.sf3` |
| **AC-5** | US-3 | `soundEngineRegistryAndLoader.test.ts` | Boot I/O, non-200/opaque/truncated cache write, `SecurityError`/`QuotaExceededError`, corrupt cache |
| **AC-6** | US-3 | `soundEngineRegistryAndLoader.test.ts` | Buffer detachment, premature shared abort, size-limit overrun, throwing listener |
| **AC-7** | US-4 | `soundEngineRegistryAndLoader.test.ts` + filename check | Eager `loader()` on register, static `StudioSampleVoiceAdapter`, `cc0`/`soundfont` filenames |
| **AC-8** | US-4 | `soundEngineRegistryAndLoader.test.ts` | Late A overriding B, zombie progress, `forceSynth` calling `loader()`, self-deactivate |
| **AC-9** | US-5 | `soundEngineRegistryAndLoader.test.ts` + player contracts | Double-cancel, listener leak on `dispose()`, sync recursion, studio double-render |
| **AC-10** | US-6 | `npm --prefix web run typecheck && npm --prefix web run test` | Regressions, missing/skipped suites |
| **AC-11** | US-6 | `go test -race`, `vite build`, `goal-pluggable-soundbanks-oracle.sh` | Bundle bloat (`>160KB` raw / `>60KB` gz), oracle `< 50.00%` |
| **AC-12** | US-6 | Import firewall script + `git status --short` | Forbidden imports (`core-client`/`editor`), protected/charter path edits |
