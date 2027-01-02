# 05b. Implementation Task DAG — `sound-engine-registry-and-loader` (`pluggable-sound-engine-registry-and-lazy-loader`)

> **Epic:** `pluggable-sound-engine-registry-and-lazy-loader` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 2 of 5)  
> **Bounded Domain:** `sound-engine-registry-and-loader` *(3 ordered internal implementation phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/soundEngineMachine.ts`, `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/adapters/lazySoundbankLoader.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/playback/core/__tests__/soundbankManifest.test.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/vite.config.ts`, `web/public/audio/**`, `web/src/playback/__tests__/harness.ts`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Phase | Title | `deps` | Key Deliverables |
| :--- | :---: | :--- | :--- | :--- |
| **`SE-01`** | Phase 1 | Pure Manifest Value Objects, Specification & URL Containment Core | `[]` | `core/soundbankManifest.ts` (`SoundbankBaseUrl`, `SoundbankAssetPath`, `SoundbankManifestSpecification`, `DEFAULT_SOUNDBANK_BASE_URL`, `normalizeSoundbankBaseUrl`, `tryNormalizeSoundbankBaseUrl`, `resolveSoundbankAssetUrl`, `parseSoundbankManifest`, `parseSoundbankManifestJson`) |
| **`SE-02`** | Phase 1 | Consumer-Owned Four-Mode Ports & Validated Config Precedence | `["SE-01"]` | Type-only `SoundEngine*` & `Soundbank*` ports in `ports.ts` (keeping `PlaybackQualityPort` untouched); `soundbankBaseUrl` + `soundbankFetchTimeoutMs` + safe `VITE_SOUNDBANK_BASE_URL` precedence in `config.ts` |
| **`SE-03`** | Phase 1 | Pure Reducer `SoundEngineActivationMachine` & Phase 1 Unit Suite | `["SE-02"]` | `core/soundEngineMachine.ts` (Aggregate Root `SD-1` + `mapLoaderFailureToFallbackReason`); `core/__tests__/soundbankManifest.test.ts` covering `AC-1`–`AC-4` + `purity.test.ts` |
| **`SE-04`** | Phase 2 | Fault-Isolated Cache-Backed Streaming `LazySoundbankLoader` | `["SE-02"]` | `adapters/lazySoundbankLoader.ts` (`SD-2`: zero ctor I/O, self-contained `jiwa-soundbanks-v1` Cache API, streaming `onProgress` + `arrayBuffer()` fallback, ref-counted single-flight, isolated `ArrayBuffer` copy, validate-before-put, corrupt-hit eviction, clean `dispose()`) |
| **`SE-05`** | Phase 2 | Four-Mode Lazy `SoundEngineRegistry` & Dynamic `import()` Studio Loader | `["SE-03"]` | `adapters/soundEngineRegistry.ts` (thin effect interpreter over `SoundEngineActivationMachine`, real `await import("./studioSampleVoice")` in `createLazyStudioEngineLoader`, zero `*cc0*`/`*soundfont*` non-test files) |
| **`SE-06`** | Phase 3 | `WebAudioPlayer`, `liveRuntime.ts` & `index.ts` Integration | `["SE-04", "SE-05"]` | `WebAudioPlayer` implements `SoundEngineControlPort` with optional `soundEngineRegistry?`, non-recursive `PlaybackQualityPort` sync, deduplicated voice teardown, `0` leaks; `liveRuntime.ts` removes static `StudioSampleVoiceAdapter` import & wires `registerSoundEngines`; `index.ts` exports |
| **`SE-07`** | Phase 3 | Full Adapter/Lifecycle Vitest Suite & End-to-End Verification Gate | `["SE-06"]` | `adapters/__tests__/soundEngineRegistryAndLoader.test.ts` (`AC-5`–`AC-10` + mutant killers), Go core race suite, TS typecheck, full Vitest, Vite bundle budget, `bizwf ontology check`, Charter path audit, and `goal-pluggable-soundbanks-oracle.sh` (`>= 4/8`, `50.00%`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Edits to Frozen Upstream & Protected Paths:** Never modify `web/src/editor/domain/ports.ts` (`15` interfaces), `web/src/main.ts`, `web/vite.config.ts`, `web/src/contracts/**`, `web/src/playback/__tests__/harness.ts`, `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.
2. **Import Firewall (`docs/ontology.cue`):** Every file under `web/src/playback/**` may import **only** from `web/src/contracts/**` and sibling modules in `web/src/playback/**`. Never import `web/src/core-client/assetCache.ts` or anything from `web/src/editor/**`.
3. **Pure Core Hygiene (`purity.test.ts` & `coding-ontology/v1`):**
   - `core/soundbankManifest.ts` (`<= 360` LOC) and `core/soundEngineMachine.ts` (`<= 200` LOC) MUST stay `<= 500` LOC and contain **zero** forbidden tokens (`window`, `document`, `AudioContext`, `fetch(`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `performance`, `editor`, `engraver`, `ScoreDTO`, `Rational`), even inside error message strings.
   - Keep functions `<= 50` LOC, nesting `<= 3`, flat early-return guard clauses, and zero `any`.
4. **Epic 3–4 Filename Reservation:** Create **zero** non-test `.ts` files under `web/src/playback/` containing `cc0` or `soundfont` (case-insensitive) in their path or filename so oracle Checks 4 and 5 remain reserved for Epics 3 and 4.
5. **No Anemic Core & No Direct Adapter State Mutation:** Adapters (`LazySoundEngineRegistry`) MUST dispatch commands into `SoundEngineActivationMachine` (`core/soundEngineMachine.ts`) and interpret returned effects rather than mutating engine lifecycle status fields directly.

---

## 3. Detailed Task Specifications

### `SE-01` — Pure Manifest Value Objects, Specification & URL Containment Core
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/core/soundbankManifest.ts` *(create — pure `<= 360` LOC domain core module)*
- **Implementation Requirements:**
  - Import only `PlaybackDomainError` from `./errors` (zero browser/DOM/network tokens anywhere in code or error strings).
  - Export constants: `DEFAULT_SOUNDBANK_BASE_URL = "https://edCariadhy.github.io/jiwa-soundbanks/"`, `MAX_MANIFEST_JSON_BYTES = 524_288`, `MAX_MANIFEST_ASSETS = 512`, `MAX_SINGLE_ASSET_BYTES = 268_435_456`, `MAX_PACK_TOTAL_BYTES = 536_870_912`.
  - Export immutable Value Objects `SoundbankBaseUrl` (`parse`, `tryParse`, `asString`, `isRelative`, `resolveAsset`) and `SoundbankAssetPath` (`parse`, `asString`, `extension`, `isSoundFontBinary`):
    - Reject non-strings, empty, length `> 2048` (base) / `> 512` (asset), ASCII control chars (`\u0000`–`\u001f`, `\u007f`), whitespace, `\`, `?`, `#`, `@`, and encoded separators (`%2e`, `%2f`, `%5c`, `%00`, case-insensitive).
    - Base URL allowlist: `https://` with non-empty host; `http://` **only** when both raw authority host and parsed hostname are literally `localhost`, `127.0.0.1`, or `[::1]` (rejecting `http://2130706433/`, `http://0x7f000001/`, `http://127.1/`, `http://localhost.evil.com/`, and non-localhost `http://`); or safe `./` relative paths (`<= 16` segments matching `/^[A-Za-z0-9._-]+$/`, zero `.`/`..`). Always normalize with a single trailing `/`.
    - Asset path allowlist: reject leading `/`, `//`, trailing `/`, `:`, `\`, `?`, `#`, `> 16` segments, empty segments, `.` or `..`. Prove `resolved.origin === base.origin && resolved.pathname.startsWith(base.pathname)` before optionally appending `?v=<hex>` (`/^[0-9a-f]{8,64}$/`).
  - Export `SoundbankManifestSpecification` (`validateRawJsonSize`, `parseAndFreeze`) and types `RemoteSoundbankEngineId`, `SoundbankAssetFormat`, `SoundbankManifestAsset`, `SoundbankManifest`:
    - Enforce `<= 512 KiB` raw UTF-8 JSON size strictly before `JSON.parse`.
    - Reject non-plain objects and own keys `__proto__`, `constructor`, `prototype` at root and asset levels; inspect fields via `Object.prototype.hasOwnProperty.call`.
    - Validate `schemaVersion === "1.0"`, `engineId` in `"studio-samples" | "cc0-acoustic" | "soundfont"`, non-empty `packId`, permissive license allowlist (`CC0-1.0`, `CC0`, `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`), `1..512` assets, unique asset `id` and `path`, integer `bytes` in `[1, 256 MiB]`, `totalBytes <= 512 MiB`, exact `totalBytes === sum(assets.bytes)`, optional `sha256` (64-hex), `format`, `mime`, `family`, `rootMidi`, `sampleRate`, `loop`, `loopStartSample`, `loopEndSample`, and at least one `.sf2`/`.sf3` asset when `engineId === "soundfont"`.
    - Deeply freeze returned manifest, `assets` array, and every asset entry. Throw `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` on any invalid input.
  - Export convenience functions `normalizeSoundbankBaseUrl`, `tryNormalizeSoundbankBaseUrl`, `resolveSoundbankAssetUrl`, `parseSoundbankManifest`, and `parseSoundbankManifestJson`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** `web/src/playback/core/soundbankManifest.ts` compiles cleanly, stays `<= 500` LOC (target `<= 360` LOC), passes `purity.test.ts` with zero forbidden tokens, and implements every `AC-3` and `AC-4` security rule.

---

### `SE-02` — Consumer-Owned Four-Mode Ports & Validated Config Precedence
- **`deps`:** `["SE-01"]`
- **`blast_radius`:**
  - `web/src/playback/ports.ts` *(modify — append pure type-only sound engine & loader contracts)*
  - `web/src/playback/config.ts` *(modify — extend `PlaybackConfig`, `DEFAULT_PLAYBACK_CONFIG`, `resolvePlaybackConfig`)*
- **Implementation Requirements:**
  - In `web/src/playback/ports.ts` (100% type-only, zero runtime statements):
    - Keep `PlaybackQualityMode`, `PlaybackQualityPort`, and all pre-existing interfaces bit-for-bit untouched.
    - Add `import type { SoundbankManifest } from "./core/soundbankManifest";` and export exact contracts from `05a-trd-ii.md` Section 4.1: `SoundEngineId`, `SoundEnginePhase`, `SoundEngineFallbackReason`, `SoundbankProgressEvent`, `SoundEngineStatus`, `SoundbankLoadFailureReason`, `SoundbankLoadFailure`, `SoundbankManifestLoadResult`, `SoundbankAssetLoadResult`, `SoundbankLoadOptions`, `SoundbankLoaderPort` (3 methods), `SoundEnginePluginActivateOptions`, `SoundEnginePluginActivateResult`, `SoundEnginePlugin` (4 methods + `readonly id`, zero Web Audio types), `SoundEngineLoader`, `SoundEngineActivationResult`, `SoundEngineRegistrar` (1 method), `SoundEngineRegistry` (5 methods), and `SoundEngineControlPort` (4 methods).
  - In `web/src/playback/config.ts`:
    - Add `readonly soundbankBaseUrl: string;` (default `DEFAULT_SOUNDBANK_BASE_URL`) and `readonly soundbankFetchTimeoutMs: number;` (default `15000`) to `PlaybackConfig` and `DEFAULT_PLAYBACK_CONFIG`.
    - Update `resolvePlaybackConfig(overrides?: Partial<PlaybackConfig>, querySearch?: string, env?: Readonly<Record<string, string | undefined>>): PlaybackConfig`:
      - Safely guard `import.meta.env` for bare Node execution.
      - Resolve `soundbankBaseUrl` strictly via `tryNormalizeSoundbankBaseUrl(overrides?.soundbankBaseUrl) ?? tryNormalizeSoundbankBaseUrl(env?.VITE_SOUNDBANK_BASE_URL ?? metaEnv?.VITE_SOUNDBANK_BASE_URL) ?? DEFAULT_SOUNDBANK_BASE_URL`.
      - Normalize `soundbankFetchTimeoutMs`: non-finite or `undefined` -> `15000`; finite -> `Math.max(1, Math.min(300_000, Math.round(raw)))`.
      - Preserve all existing defaults, query parameters, and `forceSynth` lock behavior.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts src/playback/__tests__/webAudioPlayer.contract.test.ts
  ```
- **`done_when`:** `ports.ts` exports all required pure types with `PlaybackQualityPort` and `editor/domain/ports.ts` (`15` interfaces) untouched, `config.ts` satisfies `AC-2` precedence/clamping, and existing tests pass unmodified.

---

### `SE-03` — Pure Reducer `SoundEngineActivationMachine` & Phase 1 Unit Suite
- **`deps`:** `["SE-02"]`
- **`blast_radius`:**
  - `web/src/playback/core/soundEngineMachine.ts` *(create — pure `<= 200` LOC Aggregate Root for `SD-1`)*
  - `web/src/playback/core/__tests__/soundbankManifest.test.ts` *(create — deterministic Vitest suite for `AC-1`–`AC-4` + `SD-1`)*
- **Implementation Requirements:**
  - Create `web/src/playback/core/soundEngineMachine.ts` (importing only `type` from `../ports`; zero browser/WebAudio/network tokens, `<= 200` LOC):
    - Implement Aggregate Root `SoundEngineActivationMachine` matching the `SD-1` transition matrix in `05a-trd-ii.md` Section 2.3 (`snapshot()`, `status()`, `activeEngineId()`, `isDisposed()`, `dispatch(cmd): readonly SoundEngineEffect[]`).
    - Enforce `forceSynth` lock (`force-synth-locked`, `0` `InvokeLoader` effects), monotonic `generation` fencing across `ProgressReported` / `PluginLoaded` / `PluginActivated` / `ActivationFailed`, idempotent same-engine `Ready` reactivation (no self-deactivation), unregistered fallback (`not-registered`), outgoing deactivation emission, and terminal `Dispose`.
    - Export `mapLoaderFailureToFallbackReason(reason: SoundbankLoadFailureReason): SoundEngineFallbackReason`.
  - Create `web/src/playback/core/__tests__/soundbankManifest.test.ts` covering:
    - `AC-1`: compile-time & key-count assertions on `SoundEngineId`, `SoundEnginePhase`, `SoundEngineFallbackReason`, all 5 new port interfaces, and frozen `PlaybackQualityPort`.
    - `AC-2`: `resolvePlaybackConfig` defaults, `VITE_SOUNDBANK_BASE_URL` env override, runtime override precedence, invalid override fallback (`javascript:`, `http://evil.com/`, blank), `soundbankFetchTimeoutMs` clamping (`0`, `-500`, `999999`, `25000`, `NaN`, `Infinity`), and Node env safety.
    - `AC-3`: valid HTTPS, localhost/127.0.0.1/`[::1]` HTTP, `./` relative base URLs, `resolveSoundbankAssetUrl` + hex `versionToken`, `tryNormalizeSoundbankBaseUrl` non-throwing, and every security mutant (`M3.1`–`M3.8`: schemes, numeric/hex IP bypasses `2130706433`/`0x7f000001`/`127.1`, `@` userinfo, control chars, `%2e`/`%2f`/`%5c`/`%00`, `..`, `> 2048` / `> 512` / `> 16` segments, bad tokens).
    - `AC-4`: `FX-MANIFEST-CC0-VALID`, `FX-MANIFEST-SF2-VALID`, all 7 permissive licenses, deeply frozen immutability (`M4.10`), `512 KiB + 1` raw JSON ceiling (`M4.1`), `0`/`512`/`513` assets (`M4.2`), `256 MiB + 1` / `512 MiB + 1` ceilings (`M4.3`), `totalBytes` off-by-one (`M4.4`), duplicate `id`/`path` (`M4.5`), disallowed licenses & `schemaVersion` (`M4.6`), `__proto__`/`constructor`/`prototype` pollution defense (`M4.7`), SoundFont missing `.sf2`/`.sf3` (`M4.8`), and `"fast-offline"` rejected in remote manifests.
    - Pure `SoundEngineActivationMachine` (`SD-1`) unit tests: generation fencing, stale progress/load/activate rejection, `forceSynth` lock, same-engine idempotency, and terminal `Dispose`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/core/__tests__/soundbankManifest.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** `soundEngineMachine.ts` and `soundbankManifest.ts` both pass `purity.test.ts` (`<= 500` LOC, `0` forbidden tokens) and every `AC-1`–`AC-4` + `SD-1` test in `soundbankManifest.test.ts` passes with zero skipped tests.

---

### `SE-04` — Fault-Isolated Cache-Backed Streaming `LazySoundbankLoader`
- **`deps`:** `["SE-02"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/lazySoundbankLoader.ts` *(create — Cache API + streaming soundbank loader implementing `SoundbankLoaderPort`)*
- **Implementation Requirements:**
  - Implement `LazySoundbankLoader implements SoundbankLoaderPort` with `LazySoundbankLoaderOptions` (`baseUrl?`, `timeoutMs?`, `maxManifestBytes?`, `maxAssetBytes?`, `cacheName?`, `fetchFn?`, `cacheStorage?`). Import **zero** modules from `web/src/core-client/**`.
  - **Zero Cold-Boot I/O (`AC-5`):** Constructor MUST NOT call `fetchFn`, call `caches.open()`, read `globalThis.caches`, or throw on invalid `baseUrl` (defer invalid URL to `{ ok: false, reason: "invalid-url", detail }` at load time).
  - **Self-Contained Fault-Isolated Cache API (`jiwa-soundbanks-v1`):**
    - Resolve `options.cacheStorage ?? readGlobalCachesSafely()` lazily inside `try/catch`. Missing `caches`, `SecurityError`, or `QuotaExceededError` degrade silently to network-only.
    - Validate-before-put: persist strictly when `response.status === 200`, `!response.redirected`, `response.type !== "opaque" && response.type !== "opaqueredirect"`, size `<= maxBytes`, uncompressed `Content-Length` matches received byte count, and manifest passes `parseSoundbankManifestJson`. Never cache failed, non-200, opaque, truncated, oversized, or schema-invalid responses.
    - On manifest cache hit, re-parse via `parseSoundbankManifestJson`; if corrupt, evict via `cache.delete(url)` inside `try/catch` and refetch from network.
    - Valid cache hits emit one terminal progress event (`fromCache: true`, `fraction: 1`) wrapped in `try/catch` and return `fromCache: true` (with fresh `bytes.slice().buffer` for assets).
  - **Streaming Progress & `arrayBuffer()` Fallback (`AC-6`):**
    - When `response.body?.getReader` is present, read chunks in `try/finally` (`reader.releaseLock()`), aborting immediately with `"size-limit-exceeded"` on overrun, and fan out `SoundbankProgressEvent` callbacks inside per-listener `try/catch`.
    - When `getReader` is absent, fall back to `response.arrayBuffer()` and emit a terminal `fraction: 1, fromCache: false` event.
  - **Single-Flight Dedupe, Ref-Counted Abort & Buffer Isolation (`AC-6`):**
    - Separate in-flight maps for manifests and assets keyed by normalized URL.
    - Per-waiter timeout and caller `AbortSignal` detach only that waiter; abort the shared `AbortController` **iff `entry.waiters.size === 0`**.
    - Deliver a fresh `bytes.slice().buffer` per asset waiter so `decodeAudioData` cannot detach sibling buffers.
    - `dispose()` aborts all in-flight transfers, clears timers/listeners, and resolves every pending waiter to `{ ok: false, reason: "disposed", detail }` with zero unhandled rejections.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/adapters/__tests__/loaderAndMixBus.test.ts
  ```
- **`done_when`:** `LazySoundbankLoader` compiles cleanly, honors `docs/ontology.cue` `web_playback` import rules, and satisfies every `SD-2` invariant from `05a-trd-ii.md` Section 3.1.

---

### `SE-05` — Four-Mode Lazy `SoundEngineRegistry` & Dynamic `import()` Studio Loader
- **`deps`:** `["SE-03"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/soundEngineRegistry.ts` *(create — 4-mode lazy plugin registry & dynamic `import()` studio engine loader)*
- **Implementation Requirements:**
  - Implement `LazySoundEngineRegistry implements SoundEngineRegistry, SoundEngineRegistrar` delegating every state transition to `SoundEngineActivationMachine` (`core/soundEngineMachine.ts`) — zero ad-hoc status mutation!
  - Export `createLazyStudioEngineLoader(deps: LazyStudioEngineLoaderDeps): SoundEngineLoader` using real `const { StudioSampleVoiceAdapter } = await import("./studioSampleVoice");` so `"studio-samples"` loads lazily on demand and satisfies Oracle Check 2 (`\bimport\s*\(` in non-test `web/src/playback/**`).
  - Keep `"fast-offline"` built-in with zero network/cache I/O. Leave `"cc0-acoustic"` and `"soundfont"` unregistered by default so activating them resolves cleanly to `{ ok: false, activeEngineId: "fast-offline", reason: "not-registered", status: { phase: "fallback", ... } }`.
  - **Filename Guardrail:** Do NOT create any non-test file under `web/src/playback/` containing `cc0` or `soundfont` in its path/filename.
  - Enforce monotonic generation fencing via `SoundEngineActivationMachine` across progress callbacks, post-`loader()`, and post-`plugin.activate()`; abort prior `AbortController` and resolve superseded `activate()` promises to `{ ok: false, reason: "cancelled", ... }` with zero hanging promises or unhandled rejections.
  - Deactivate outgoing plugins via `plugin.deactivate(this.releaseFadeSec)` when replaced or falling back; never self-deactivate on idempotent same-engine `Ready` reactivation; dispose orphan stale plugins on late resolution; dispose all cached plugins and clear listeners in `dispose()`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && python3 -c 'import os; bad=[os.path.join(r,f) for r,_,fs in os.walk("web/src/playback") for f in fs if f.endswith(".ts") and ".test." not in f and "__tests__" not in r and ("cc0" in f.lower() or "soundfont" in f.lower())]; assert not bad, bad; print("OK")'
  ```
- **`done_when`:** `LazySoundEngineRegistry` and `createLazyStudioEngineLoader` compile cleanly, drive all transitions through `SoundEngineActivationMachine`, use real `await import("./studioSampleVoice")`, and introduce zero `*cc0*`/`*soundfont*` non-test filenames.

---

### `SE-06` — `WebAudioPlayer`, `liveRuntime.ts` & `index.ts` Integration
- **`deps`:** `["SE-04", "SE-05"]`
- **`blast_radius`:**
  - `web/src/playback/webAudioPlayer.ts` *(modify — implement `SoundEngineControlPort`, bidirectional sync, voice delegation, clean teardown)*
  - `web/src/playback/liveRuntime.ts` *(modify — remove static `StudioSampleVoiceAdapter` import, wire `LazySoundbankLoader` + `LazySoundEngineRegistry` + `registerSoundEngines` hook)*
  - `web/src/playback/index.ts` *(modify — widen player return types & re-export new Phase 1–2 APIs)*
- **Implementation Requirements:**
  - In `web/src/playback/webAudioPlayer.ts`:
    - Add optional `readonly soundEngineRegistry?: SoundEngineRegistry;` to `WebAudioPlayerDeps` so `harness.ts` compiles untouched. Default to `new LazySoundEngineRegistry({ forceSynth: deps.config.forceSynth, initialEngineId: deps.config.qualityMode, releaseFadeSec: deps.config.releaseFadeSec, studioVoice: deps.studioVoice })` with zero I/O.
    - Implement `SoundEngineControlPort` (`getSoundEngine`, `setSoundEngine`, `getSoundEngineStatus`, `onSoundEngineStatus`) alongside `PlaybackPort` and `PlaybackQualityPort`.
    - Keep `setQualityMode` synchronous and implement non-recursive bidirectional sync with `setSoundEngine` via private `applyQualityModeInternal(mode)`:
      - Activating `"cc0-acoustic"` or `"soundfont"` reconciles `StudioQualityMachine` to `"fast-offline"` (preventing studio double-render) and silences built-in voices when crossing external engine boundaries.
      - Activating `"studio-samples"` reconciles `StudioQualityMachine` to `"studio-samples"`.
      - Calling `setQualityMode("fast-offline")` while `"cc0-acoustic"` or `"soundfont"` is active downgrades the registry back to `"fast-offline"`.
      - Booting with `qualityMode: "studio-samples"` and no eager `deps.studioVoice` kicks off non-blocking `"studio-samples"` registry activation on `loadPlan()` / `hotSwapPlan()` / `play()` without delaying `play()`.
    - Route `ScheduleVoice` to active plugin's `VoiceRendererPort` when `"cc0-acoustic"` or `"soundfont"` is active (`!forceSynth`), to studio voice (injected or lazy plugin) when `"studio-samples"` is active, else `hybridVoice` / `synthVoice`.
    - Deduplicate `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices`: call `pluginVoice` **iff** `pluginVoice !== this.studioVoice && pluginVoice !== this.hybridVoice && pluginVoice !== this.synthVoice`, while preserving unconditional calls to `studioVoice?`, `hybridVoice`, and `synthVoice`.
    - Include `soundEngineStatusListeners.size` in `subscriberCount()`; in `dispose()`, unsubscribe registry listener, clear `soundEngineStatusListeners`, and call `soundEngineRegistry.dispose()` synchronously.
  - In `web/src/playback/liveRuntime.ts`:
    - Remove the static `import { StudioSampleVoiceAdapter } from "./adapters/studioSampleVoice";` statement.
    - Wire `LazySoundbankLoader`, `LazySoundEngineRegistry`, `createLazyStudioEngineLoader`, and optional `LiveRuntimeOptions.registerSoundEngines` hook inside `createLiveWebAudioPlayerCore` with zero constructor I/O.
    - Widen `LiveWebAudioPlaybackRuntime.player` to `PlaybackPort & PlaybackQualityPort & SoundEngineControlPort`.
  - In `web/src/playback/index.ts`:
    - Widen `WebAudioPlaybackRuntime.player` and `createWebAudioPlayer()` return type to `PlaybackPort & PlaybackQualityPort & SoundEngineControlPort`.
    - Export all new contracts, pure manifest VOs/parsers, `SoundEngineActivationMachine`, `mapLoaderFailureToFallbackReason`, `LazySoundbankLoader`, `LazySoundEngineRegistry`, and `createLazyStudioEngineLoader`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/__tests__/webAudioPlayer.contract.test.ts src/playback/adapters/__tests__/studioSampleAndReverb.test.ts src/playback/__tests__/naturalStudioPlayback.test.ts
  ```
- **`done_when`:** `WebAudioPlayer`, `liveRuntime.ts`, and `index.ts` compile cleanly with zero `harness.ts` edits, zero static `StudioSampleVoiceAdapter` import in `liveRuntime.ts`, and all existing playback contract/studio/natural tests pass with zero regressions.

---

### `SE-07` — Full Adapter/Lifecycle Vitest Suite & End-to-End Verification Gate
- **`deps`:** `["SE-06"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` *(create — comprehensive Vitest suite covering `AC-5`–`AC-10` and every mutant killer)*
- **Implementation Requirements:**
  - Create `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` using injected fakes (`fetchFn`, `CacheStorage`, fake timers, `AbortController`, fake `VoiceRendererPort`, fake `SoundEnginePlugin`) with zero live network access and zero `.skip`/`.todo`/`.only`:
    - **`AC-5` (Cold Boot & Cache API):** zero constructor `fetch`/`caches.open`/`globalThis.caches` getter reads (`T5.1`), deferred invalid `baseUrl` (`T5.2`), `200` write to `jiwa-soundbanks-v1` + offline cache hit (`fromCache: true`, `fraction: 1`) (`T5.3`), missing `caches` / `SecurityError` / `QuotaExceededError` degradation (`T5.4`), zero cache writes on 503/404/206/opaque/redirect/oversized/truncated/invalid-manifest (`M5.1`), and corrupt cached manifest eviction + refetch (`M5.2`).
    - **`AC-6` (Streaming, Single-Flight & Error Containment):** 4-chunk `ReadableStream` monotonic progress + `reader.releaseLock()` (`T6.1`), unknown `Content-Length` (`T6.2`), `arrayBuffer()` fallback (`T6.3`), single-flight dedupe + detached/mutated `ArrayBuffer` isolation (`T6.4`), HTTP 503 / offline `TypeError` / timeout / caller `AbortSignal` / `dispose()` zero unhandled rejections (`T6.5`), ref-counted abort keeping shared fetch alive until `waiters.size === 0` (`M6.1`), mid-stream `size-limit-exceeded` abort (`M6.2`), and throwing `onProgress` isolation (`M6.3`).
    - **`AC-7` (4-Mode Lazy Registry & Dynamic `import()`):** built-in `fast-offline` (`T7.1`), unregistered `cc0-acoustic`/`soundfont` fallback (`T7.2`), lazy `loader()` called only on `activate()` (`T7.3`/`M7.1`), and real dynamic `import("./studioSampleVoice")` via `createLazyStudioEngineLoader` (`T7.4`).
    - **`AC-8` (Generation Fencing, Teardown & `forceSynth`):** rapid concurrent switch `A -> B` aborting A + fencing late A completion (`T8.1`/`M8.1`), stale progress ignored (`T8.2`/`M8.2`), outgoing plugin `deactivate()` on switch and on failed activation (`T8.3`), same-engine reactivation without self-deactivation (`T8.4`), and `forceSynth: true` lock-out with `0` loader calls (`T8.5`/`M8.3`).
    - **`AC-9` (`WebAudioPlayer` & `liveRuntime` Integration):** zero cold-boot I/O on `createLiveWebAudioPlaybackRuntime()` and `createWebAudioPlayer()` (`T9.1`), bidirectional `setQualityMode` <-> `setSoundEngine` sync with zero recursion and studio double-render suppression (`T9.2`/`M9.3`), voice routing + deduplicated `CancelVoicesFrom`/`FadeOutVoice`/`SilenceVoices` (`T9.3`/`M9.1`), and `subscriberCount() === 0` + synchronous registry `dispose()` (`T9.4`/`M9.2`).
  - Execute the full deterministic verification gate (`AC-10`, `AC-11`, `AC-12`):
    1. `go test -race -count=1 ./pkg/core/...`
    2. `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`
    3. Verify `web/dist/assets/*.js >= 4` chunks and `web/dist/assets/index-*.js <= 163840` raw / `<= 61440` gz
    4. Verify `bizwf ontology check --json` reports `0` diagnostics
    5. Verify `web/src/editor/domain/ports.ts` has `15` interfaces, `web/src/main.ts` untouched, zero `core-client`/`editor` imports in `web/src/playback/**`, zero `*cc0*`/`*soundfont*` non-test files in `web/src/playback/`, and zero Forbidden/Protected path edits
    6. Run `./scripts/goal-pluggable-soundbanks-oracle.sh` and confirm `[PASS]` on Checks 1, 2, 3, and 7 with `BIZWF_ORACLE_METRIC >= 50.00` (and clean any untracked/rebuilt artifacts outside Allowed Paths via `git status --short`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check --json && \
  (./scripts/goal-pluggable-soundbanks-oracle.sh || true)
  ```
- **`done_when`:** All unit/purity/Go/TS/build/bundle/ontology/path checks pass with zero regressions and `./scripts/goal-pluggable-soundbanks-oracle.sh` passes Checks 1, 2, 3, and 7 (`BIZWF_ORACLE_METRIC >= 50.00`).
