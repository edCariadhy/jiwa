# 06. Software Implementation — `sound-engine-registry-and-loader`

> **Epic:** `pluggable-sound-engine-registry-and-lazy-loader` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 2 of 5)  
> **Bounded Domain:** `sound-engine-registry-and-loader`  
> **Upstream Contracts:** `05a-trd-ii.md`, `05b-tasks.md`, `03c-test-fixtures.md`, `docs/ontology.cue`, `AGENTS.md`  
> **Status:** Complete — ready for Tier 2 Tech Lead review (`BIZWF_ORACLE_METRIC=50.00`)

---

## Summary of Changes

All 7 tasks (`SE-01` through `SE-07`) were implemented strictly within the declared blast radius (`11` source/test files, zero frozen or protected paths touched):

### Phase 1 — Pure Domain Core, Ports & Config
- **`web/src/playback/core/soundbankManifest.ts`** *(created, `340` LOC)*: Pure zero-I/O manifest validator and URL/path containment core with `SoundbankBaseUrl` VO (HTTPS, literal-localhost HTTP only, safe `./` relative paths, origin+prefix containment proof, hex `?v=` token check, host-case preservation), `SoundbankAssetPath` VO, `SoundbankManifestSpecification` (pre-parse `512 KiB` UTF-8 ceiling, prototype-pollution key rejection, license/format/MIME/size/uniqueness/sum/SoundFont `.sf2`/`.sf3` checks, deep freeze), and exported convenience helpers.
- **`web/src/playback/ports.ts`** *(modified, type-only)*: Added `SoundEngineId`, `SoundEnginePhase`, `SoundEngineFallbackReason`, `SoundbankProgressEvent`, `SoundEngineStatus`, `SoundbankLoadFailureReason`, `SoundbankLoadFailure`, `SoundbankManifestLoadResult`, `SoundbankAssetLoadResult`, `SoundbankLoadOptions`, `SoundbankLoaderPort` (3 methods), `SoundEnginePlugin` (4 methods + `readonly id`, zero Web Audio types), `SoundEngineLoader`, `SoundEngineActivationResult`, `SoundEngineRegistrar` (1 method), `SoundEngineRegistry` (5 methods), and `SoundEngineControlPort` (4 methods). `PlaybackQualityMode` and `PlaybackQualityPort` remain untouched.
- **`web/src/playback/config.ts`** *(modified)*: Extended `PlaybackConfig`, `DEFAULT_PLAYBACK_CONFIG`, and `resolvePlaybackConfig()` with validated `soundbankBaseUrl` (`override -> env -> DEFAULT_SOUNDBANK_BASE_URL`), clamped `soundbankFetchTimeoutMs` (`[1, 300000]`, fallback `15000`), and Node-safe `import.meta.env` access.
- **`web/src/playback/core/soundEngineMachine.ts`** *(created, `212` LOC)*: Pure reducer Aggregate Root `SoundEngineActivationMachine` implementing `SD-1` (monotonic `generation` fencing, `forceSynth` lock dominance, idempotent same-engine `ready` reactivation, unregistered fallback, outgoing deactivation emission, terminal `Dispose`) and `mapLoaderFailureToFallbackReason()`.
- **`web/src/playback/core/__tests__/soundbankManifest.test.ts`** *(created, `9` tests)*: Covers `AC-1`–`AC-4` security/schema/immutability/config/purity mutants and `SD-1` reducer invariants.

### Phase 2 — Adapters (Cache Loader & Lazy Registry)
- **`web/src/playback/adapters/lazySoundbankLoader.ts`** *(created, `477` LOC, all functions `<= 40` LOC)*: `LazySoundbankLoader` implementing `SoundbankLoaderPort` (`SD-2`) with zero constructor I/O/cache access, deferred invalid `baseUrl` handling, fault-isolated `jiwa-soundbanks-v1` Cache API persistence (validate-before-put, corrupt-hit eviction, silent `SecurityError`/`QuotaExceededError` degradation), streaming `ReadableStreamDefaultReader` progress + `arrayBuffer()` fallback, ref-counted single-flight dedupe, `bypassEntries` tracking so `dispose()` aborts/resolves in-flight `bypassCache: true` transfers, isolated `ArrayBuffer` copies per waiter, throwing listener isolation, and clean `dispose()`.
- **`web/src/playback/adapters/soundEngineRegistry.ts`** *(created, `472` LOC, all functions `<= 45` LOC)*: `LazySoundEngineRegistry` (thin effect interpreter over `SoundEngineActivationMachine`, registering a zero-I/O `SoundEnginePlugin` wrapper when `options.studioVoice` is injected) and `createLazyStudioEngineLoader()` using real dynamic `await import("./studioSampleVoice")` (redundant dead branch removed). Keeps `"fast-offline"` built-in and `"cc0-acoustic"` / `"soundfont"` unregistered by default with zero `*cc0*` / `*soundfont*` non-test filenames.

### Phase 3 — Player Integration & Verification
- **`web/src/playback/webAudioPlayer.ts`** *(modified)*: Implements `SoundEngineControlPort` with optional `soundEngineRegistry?` (keeping `harness.ts` untouched), non-recursive bidirectional `setQualityMode` <-> `setSoundEngine` sync via `applyQualityModeInternal()`, external-engine voice delegation, deduplicated `CancelVoicesFrom`/`FadeOutVoice`/`SilenceVoices`, non-blocking lazy `"studio-samples"` activation, `soundEngineStatusListeners.size` in `subscriberCount()`, and synchronous registry `dispose()`.
- **`web/src/playback/liveRuntime.ts`** *(modified)*: Removed static `StudioSampleVoiceAdapter` import, wired `LazySoundbankLoader`, `LazySoundEngineRegistry`, `createLazyStudioEngineLoader`, and optional `LiveRuntimeOptions.registerSoundEngines` hook, and widened runtime player return type.
- **`web/src/playback/index.ts`** *(modified)*: Widened `WebAudioPlaybackRuntime.player` / `createWebAudioPlayer()` return types and re-exported all new contracts, pure manifest VOs/helpers, reducer, loader, and registry APIs.
- **`web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`** *(created, `9` tests)*: Covers `AC-5`–`AC-9` including cold-boot zero-I/O, cache persistence/fault-isolation/eviction, streaming progress, ref-counted abort, mid-stream size ceiling, rapid concurrent switch fencing, stale progress isolation, outgoing teardown, `forceSynth` lock, bidirectional player sync, deduplicated shared-studio teardown, and listener-leak-free `dispose()`.

---

## Verification Gate Results

| Check | Result | Detail |
| :--- | :---: | :--- |
| `go test -race -count=1 ./pkg/core/...` | PASS | All 9 Go core packages green with `-race` |
| `npm --prefix web run typecheck` | PASS | `tsc --noEmit` exited `0` |
| `npm --prefix web run test` | PASS | `68/68` files passed (`578/578` tests; `purity.test.ts`, `soundbankManifest.test.ts` `9/9`, `soundEngineRegistryAndLoader.test.ts` `9/9`) |
| `npm --prefix web run build` | PASS | `11` JS chunks; entry `index-*.js` = `102,024 B` raw / `28,090 B` gz (budget `163,840 B` / `61,440 B`) |
| `bizwf ontology check --json` | PASS | `{"status":"ok","checked_files":225,"diagnostics":null}` |
| Import firewall & filename audit | PASS | `0` `core-client`/`editor` imports in `web/src/playback/**`, `0` `*cc0*`/`*soundfont*` non-test files, `15` interfaces in `editor/domain/ports.ts` |
| `./scripts/goal-pluggable-soundbanks-oracle.sh` | PASS (4/8) | Checks 1, 2, 3, 7 `[PASS]`, `BIZWF_ORACLE_METRIC=50.00` (Checks 4, 5, 6, 8 belong to Epics 3–5) |

---

## Blast Radius Confirmation (`git status --short`)

Modified (5):
- `web/src/playback/config.ts`
- `web/src/playback/index.ts`
- `web/src/playback/liveRuntime.ts`
- `web/src/playback/ports.ts`
- `web/src/playback/webAudioPlayer.ts`

Created (6):
- `web/src/playback/core/soundbankManifest.ts`
- `web/src/playback/core/soundEngineMachine.ts`
- `web/src/playback/core/__tests__/soundbankManifest.test.ts`
- `web/src/playback/adapters/lazySoundbankLoader.ts`
- `web/src/playback/adapters/soundEngineRegistry.ts`
- `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`

Zero edits to `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/vite.config.ts`, `web/public/audio/**`, `web/src/playback/__tests__/harness.ts`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.

---

## Review Rework Log (PR #133 `CHANGES_REQUESTED`)

1. **Injected `studioVoice` registration (`soundEngineRegistry.ts`):** When `options?.studioVoice` is supplied to `LazySoundEngineRegistry`, a zero-I/O `SoundEnginePlugin` wrapper is now registered under `"studio-samples"` (and set active when `initialEngineId === "studio-samples"`), eliminating the `not-registered` split-brain fallback. Removed the redundant `if (!res.ok) return { ok: true }` branch in `createLazyStudioEngineLoader`. Added regression assertions in `soundEngineRegistryAndLoader.test.ts` covering omitted `soundEngineRegistry` + injected `studioVoice`.
2. **`bypassCache: true` disposal leak (`lazySoundbankLoader.ts`):** Tracked active `bypassCache: true` entries in `bypassEntries`, cleaning up in `.finally()` and aborting/resolving them to `{ ok: false, reason: "disposed" }` in `dispose()`. Added a regression test verifying immediate abort and disposal resolution.
3. **`coding-ontology/v1` file & function ceilings (`lazySoundbankLoader.ts`):** Consolidated shared `loadManifest`/`loadAsset` execution (`executeLoad`), cache reads (`readCacheEntry`), and split `readStreamBody` vs `readBufferedBody`. Reduced file length from `675` LOC to `477` LOC (`<= 500`) with every method `<= 40` LOC (`<= 50`).
