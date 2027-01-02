# 01. Destination Document — `pluggable-sound-engine-registry-and-lazy-loader`

> **Epic:** `pluggable-sound-engine-registry-and-lazy-loader` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, `.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`, Vertical Epic 2)  
> **Workflow Track:** `--type swe` (bounded multi-module playback architecture across `web/src/playback/ports.ts`, `config.ts`, `core/soundbankManifest.ts`, `adapters/lazySoundbankLoader.ts`, `adapters/soundEngineRegistry.ts`, `webAudioPlayer.ts`, `liveRuntime.ts`, `index.ts`, and Vitest suites; zero edits to `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `pkg/core/**`, or `web/public/audio/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`

- **Goal:** `pluggable-acoustic-soundbanks-and-dynamic-loudness` (`.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`)
- **Rationale:** Establishes the consumer-owned 4-mode `SoundEnginePlugin` / `SoundEngineRegistry` architecture and manifest-driven `LazySoundbankLoader` (Cache API persistence, streaming progress, offline/HTTP-error fallback) entirely inside `web/src/playback/` without modifying `web/src/editor/domain/ports.ts` (kept at `15` interfaces) or `web/src/main.ts`. Advances the goal oracle from `25.00%` (`2/8`) to `50.00%` (`4/8`, `+2` checks) and provides the clean lazy plugin seam for the subsequent `cc0-acoustic` and `soundfont` adapter epics.

## Target Paths

- `web/src/playback/ports.ts`
- `web/src/playback/config.ts`
- `web/src/playback/core/soundbankManifest.ts`
- `web/src/playback/adapters/lazySoundbankLoader.ts`
- `web/src/playback/adapters/soundEngineRegistry.ts`
- `web/src/playback/webAudioPlayer.ts`
- `web/src/playback/liveRuntime.ts`
- `web/src/playback/index.ts`
- `web/src/playback/core/__tests__/soundbankManifest.test.ts`
- `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`
- `docs/epics/pluggable-sound-engine-registry-and-lazy-loader/**`

## Verification Criteria

- `web/src/playback/` defines consumer-owned `SoundEngineId` (`'fast-offline' | 'studio-samples' | 'cc0-acoustic' | 'soundfont'`), `SoundEnginePlugin`, `SoundEngineRegistry`, and `SoundEngineControlPort` contracts while `web/src/editor/domain/ports.ts` remains at `15` `export interface` blocks and `web/src/main.ts` has zero eager `cc0`/`soundfont` imports.
- `web/src/playback/core/soundbankManifest.ts` parses and validates remote soundbank manifests, defaults base URL to `https://edCariadhy.github.io/jiwa-soundbanks/` (overridable via `VITE_SOUNDBANK_BASE_URL` or runtime config), rejects unsafe paths, and passes `playback/core` purity and `<= 500 LOC` gates.
- `web/src/playback/adapters/lazySoundbankLoader.ts` lazily fetches manifests and soundbank assets with streaming download progress (`onProgress`), Cache API (`caches.open`) offline persistence, single-flight deduplication, timeout/abort handling, and clean offline/HTTP-error fallback with zero unhandled rejections.
- `web/src/playback/adapters/soundEngineRegistry.ts` and `WebAudioPlayer` support all 4 engine IDs via lazy dynamic `import()` plugin loaders, emit status/progress updates, trigger zero upfront fetches on cold boot, fall back cleanly to built-in `fast-offline` on unavailable/failed engines, and keep `PlaybackQualityPort` backward-compatible.
- Vitest suites cover manifest validation, Cache API hit/miss, progress reporting, HTTP 503/offline fallback, and 4-mode registry activation; `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass within entry JS budgets (`<= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks); `./scripts/goal-pluggable-soundbanks-oracle.sh` passes `check:pluggable-sound-engine-registry` and `check:lazy-soundbank-loader-and-cache` (`BIZWF_ORACLE_METRIC >= 50.00`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/public/audio/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
`jiwa` already ships audible exponential dynamics (`velocityToMusicalGain` / `velocityToBrightnessScale` + `0.42` headroom trim + `-2 dB / 12:1` safety limiter) and two built-in playback modes (`fast-offline` and `studio-samples`), lifting `./scripts/goal-pluggable-soundbanks-oracle.sh` to `2/8` (`25.00%`). However, the playback layer cannot yet host external curated CC0 acoustic sample banks or SoundFont (`.sf2`/`.sf3`) engines without bloating the cold-boot entry bundle or committing multi-MB binaries into `edCariadhy/jiwa`:
1. **Hardcoded Two-Mode Voice Dispatch:** `WebAudioPlayer` (`web/src/playback/webAudioPlayer.ts`) and `StudioQualityMachine` (`web/src/playback/core/studioExpression.ts`) hardcode only `"fast-offline" | "studio-samples"` with direct references to `studioVoice`, `hybridVoice`, and `synthVoice`. There is no consumer-owned `SoundEnginePlugin` or `SoundEngineRegistry` abstraction to register, lazily `import()`, activate, cancel, or dispose pluggable engines across all 4 canonical IDs (`fast-offline`, `studio-samples`, `cc0-acoustic`, `soundfont`).
2. **No Remote CORS Manifest Validator or Streaming Cache-Backed Loader:** `StudioSampleLoader` (`web/src/playback/adapters/studioSampleLoader.ts`) only accepts local relative URLs (`./audio/studio-bank.json`), lacks browser Cache API (`caches.open`) offline persistence, and emits no byte-level streaming download progress (`onProgress`) for multi-MB remote soundbanks hosted on `https://edCariadhy.github.io/jiwa-soundbanks/`.
3. **Strict Architecture & Bundle Guardrails:** `web/src/editor/domain/ports.ts` is frozen at `15` `export interface` blocks, `web/src/main.ts` must never eagerly reference `cc0-acoustic` or `soundfont`, `web/src/playback/core/**` must pass `purity.test.ts` (`<= 500 LOC`, zero DOM/WebAudio/network tokens), and `web/dist/assets/index-*.js` must stay `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` chunks).

### Target Outcome & Measurable Exit Criteria
Deliver a **consumer-owned 4-mode `SoundEnginePlugin` / `SoundEngineRegistry` and manifest-driven `LazySoundbankLoader`** inside `web/src/playback/` that advances `./scripts/goal-pluggable-soundbanks-oracle.sh` from **`2/8` (`25.00%`)** to **`4/8` (`50.00%`)** (`check:pluggable-sound-engine-registry` + `check:lazy-soundbank-loader-and-cache`) while keeping `PlaybackQualityPort`, `ports.ts`, `main.ts`, cold-boot zero-fetch behavior, bundle budgets, and all existing tests green.

- **Measurable Exit Criteria:**
  1. **Consumer-Owned Sound Engine Contracts (`web/src/playback/ports.ts`, `config.ts`, `index.ts`):**
     - Define `SoundEngineId = "fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont"`, `SoundEngineStatus` (covering `idle` / `loading` / `ready` / `fallback` / `error` with active/requested engine IDs, optional progress snapshot, and structured fallback reason), `SoundbankProgressEvent`, `SoundbankLoaderPort`, `SoundEnginePlugin`, `SoundEngineLoader`, `SoundEngineRegistry`, and `SoundEngineControlPort` in `web/src/playback/ports.ts`.
     - Add `soundbankBaseUrl` (defaulting to `https://edCariadhy.github.io/jiwa-soundbanks/`, overridable via `VITE_SOUNDBANK_BASE_URL` or runtime `PlaybackConfig` override) and `soundbankFetchTimeoutMs` to `web/src/playback/config.ts`.
     - Keep `PlaybackQualityMode = "fast-offline" | "studio-samples"` and `PlaybackQualityPort` 100% backward-compatible, and leave `web/src/editor/domain/ports.ts` untouched at `15` `export interface` blocks.
  2. **Pure Remote Soundbank Manifest Schema & URL Validator (`web/src/playback/core/soundbankManifest.ts`):**
     - Export `DEFAULT_SOUNDBANK_BASE_URL = "https://edCariadhy.github.io/jiwa-soundbanks/"`, `normalizeSoundbankBaseUrl(...)`, `resolveSoundbankAssetUrl(...)`, and `parseSoundbankManifest(...)`.
     - Validate base URLs (permitting `https://`, local `http://localhost` / `http://127.0.0.1`, or safe relative paths; rejecting `javascript:`, `data:`, `file:`, `ftp:`, embedded credentials, and `..` traversal) and strictly reject unsafe manifest asset paths (leading `/`, protocol-relative `//`, schemes, `\`, `#`, `..`).
     - Pass `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, zero forbidden browser/WebAudio/network tokens).
  3. **Cache-Backed Streaming `LazySoundbankLoader` (`web/src/playback/adapters/lazySoundbankLoader.ts`):**
     - Constructor performs zero `fetch()` and zero `caches.open()` calls.
     - Lazily loads manifests and binary assets with Cache API (`caches.open`) offline persistence (gracefully degrading to network-only when `caches` is unavailable or throws `SecurityError`), streaming `ReadableStream` progress reporting (`onProgress`) with fallback to `response.arrayBuffer()`, single-flight deduplication per normalized URL, `AbortController` timeout/abort handling, and structured `{ ok: false, reason, detail }` results on HTTP 503/offline/invalid-manifest with zero unhandled rejections. Never caches non-2xx or invalid responses.
  4. **4-Mode `SoundEngineRegistry` & `WebAudioPlayer` Integration (`soundEngineRegistry.ts`, `webAudioPlayer.ts`, `liveRuntime.ts`):**
     - Supports all 4 `SoundEngineId`s via lazy dynamic `import()` plugin loaders (`SoundEngineLoader`), monotonic generation fencing for concurrent engine switches, outgoing voice teardown on switch, status/progress subscription (`onSoundEngineStatus`), and deterministic fallback to built-in `fast-offline` whenever a requested engine is unavailable or fails to load/activate.
     - `WebAudioPlayer` implements `SoundEngineControlPort` alongside `PlaybackPort` and `PlaybackQualityPort`, keeps `setQualityMode("fast-offline" | "studio-samples")` synchronized with `setSoundEngine(...)`, honors `forceSynth: true` (locking to `fast-offline`), routes `ScheduleVoice` / `CancelVoicesFrom` / `FadeOutVoice` / `SilenceVoices` to the active plugin's `VoiceRendererPort`, and performs zero upfront network/cache fetches on cold boot.
     - `web/src/main.ts` remains untouched with zero eager `cc0`/`soundfont` imports.
  5. **Deterministic Unit Tests & Oracle Gates:**
     - Add comprehensive Vitest suites in `web/src/playback/core/__tests__/soundbankManifest.test.ts` and `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`.
     - `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks), and `./scripts/goal-pluggable-soundbanks-oracle.sh` pass `check:pluggable-sound-engine-registry` and `check:lazy-soundbank-loader-and-cache` (`BIZWF_ORACLE_METRIC >= 50.00`).

### Core Architectural Invariants (Non-Negotiable)
1. **Zero Cold-Boot Network or Cache I/O:** Constructing `LazySoundbankLoader`, `SoundEngineRegistry`, `WebAudioPlayer`, or `createLiveWebAudioPlaybackRuntime()` must trigger zero `fetch()`, zero `caches.open()`, and zero `AudioContext` calls.
2. **Offline-First Fallback Invariant:** `fast-offline` is always available locally with zero network dependency. Any manifest fetch error, HTTP 503, offline state, timeout, invalid schema, or missing plugin loader must resolve cleanly to `fast-offline` with a structured fallback status and zero unhandled promise rejections.
3. **Locked Editor Ports, Zero Eager `main.ts` Imports & Bundle Budget:** `web/src/editor/domain/ports.ts` remains at `15` exported interfaces, `web/src/main.ts` remains untouched with zero `cc0`/`soundfont` references, `web/src/playback/core/**` remains pure (`<= 500 LOC`), and `web/dist/assets/index-*.js` remains `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` split chunks).
4. **Hard Charter Path Guardrails:** Zero edits to `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, or `.bizwf/goals/**`. Do not create stub files matching `*cc0*` or `*soundfont*` that belong to Epics 3–4.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires TypeScript contracts, pure manifest validator, Cache API + streaming loader adapter, 4-mode lazy plugin registry, `WebAudioPlayer` / `liveRuntime` integration, and deterministic Vitest coverage.
- **`fe_needed: false`**: Pure playback architecture and headless Node Vitest suites; UI mode switcher controls (`[data-testid="sound-engine-mode-*"]`), local SoundFont dropzone, and Playwright E2E specs are deferred to subsequent epics in the 5-epic goal budget.
- **`state_diagram_needed: true`**: Justified by genuine stateful async lifecycles: `SoundEngineRegistry` manages multi-state engine activation (`idle` → `loading` → `ready` | `fallback` → `disposed`) with generation-fenced concurrent switches, streaming progress emissions, and `forceSynth` lock-out, which Stage 3 (`04a-trd-i-c4.md`) must model explicitly to prevent race conditions and stuck voices.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/playback/core/studioBankCatalog.ts`, `web/src/playback/core/studioExpression.ts`, `web/src/playback/core/__tests__/purity.test.ts`, `web/src/playback/adapters/studioSampleLoader.ts`, `web/src/playback/__tests__/harness.ts`, `web/src/main.ts`, `web/vite.config.ts`, and `scripts/goal-pluggable-soundbanks-oracle.sh` surfaced **six concrete technical traps** for Stage 2 to freeze before coding:

1. **`PlaybackQualityPort` Backward Compatibility vs. 4-Mode `SoundEngineId` State Sync (`webAudioPlayer.ts`, `timbrePanelView.ts`, `studioSampleAndReverb.test.ts:517`):**
   - *Empirical finding:* `PlaybackQualityPort` (`getQualityMode()`, `setQualityMode()`, `onQualityModeChange()`) is structurally consumed by `EditorShell`, `lazyStudioPanels.ts`, `timbrePanelView.ts`, `liveRuntime.ts` (`loadStemExporter`), and key-asserted by `studioSampleAndReverb.test.ts:517`. `StudioQualityMachine` only models `"fast-offline" | "studio-samples"`.
   - *Challenge:* Widening `PlaybackQualityMode` to 4 modes breaks `EditorPlaybackQualityMode` assignability in `web/src/editor/` (out of scope here) and breaks existing `StudioQualityMachine` tests. Conversely, leaving `SoundEngineId` unsynchronized from `PlaybackQualityMode` causes split-brain audio when `setQualityMode("studio-samples")` and `setSoundEngine("cc0-acoustic")` are interleaved.
   - *Required Stage 2 Decision:* Keep `PlaybackQualityMode` and `PlaybackQualityPort` unchanged; add `SoundEngineControlPort` as a separate consumer-owned interface in `web/src/playback/ports.ts`. Define exact bidirectional sync rules in `WebAudioPlayer`: `setQualityMode("fast-offline" | "studio-samples")` activates that built-in engine, `setSoundEngine("fast-offline" | "studio-samples")` updates `StudioQualityMachine`, activating `"cc0-acoustic"` or `"soundfont"` routes voice scheduling to the active plugin (suppressing `studioVoice`), and `forceSynth: true` locks activation to `"fast-offline"`.

2. **Dynamic `import()` Seam Without Prematurely Creating Epic 3/4 Adapter Modules (`goal-pluggable-soundbanks-oracle.sh`, `web/vite.config.ts`):**
   - *Empirical finding:* `check:pluggable-sound-engine-registry` requires all 4 engine IDs and a dynamic `import(...)` inside non-test `web/src/playback/**`, while `check:cc0-acoustic-engine-adapter` and `check:soundfont-sf2-sf3-and-local-drop` check for dedicated `*cc0*` / `*soundfont*` adapter modules (scoped to Epics 3–4). Additionally, `web/vite.config.ts`'s `classifyManualChunk` currently routes all `/src/playback/` files into the `"playback"` chunk unless matched earlier.
   - *Challenge:* Writing `import("./cc0AcousticAdapter")` to a nonexistent file fails `tsc` and `vite build`; creating fake stub files named `*cc0*` or `*soundfont*` would falsely pollute Epics 3–4 oracle checks.
   - *Required Stage 2 Decision:* Register pluggable `SoundEngineLoader = () => Promise<SoundEnginePlugin>` factories by `SoundEngineId` in `SoundEngineRegistry`. Wire a real dynamic `import(...)` lazy loader seam (e.g., lazy-loading the built-in studio plugin module or injectable plugin factories) while registering clean unavailable/uninstalled default loaders for `"cc0-acoustic"` and `"soundfont"` (which return a typed unavailable result triggering `fast-offline` fallback until Epics 3–4 register their real dynamic `import(...)` modules and add dedicated chunk rules in `web/vite.config.ts`).

3. **`playback/core` Purity Gate & Remote HTTPS vs. Local Relative URL Validation (`purity.test.ts`, `studioBankCatalog.ts`):**
   - *Empirical finding:* `web/src/playback/core/__tests__/purity.test.ts` enforces `<= 500 LOC` and zero forbidden browser/DOM/WebAudio/network tokens (`window`, `document`, `fetch(`, `setTimeout`, `performance`, etc.) across every non-test file in `web/src/playback/core/`. `studioBankCatalog.ts` rejects absolute URLs (`https://...`), whereas remote soundbanks live at `https://edCariadhy.github.io/jiwa-soundbanks/`.
   - *Challenge:* Reusing `isValidRelativeCacheBustedUrl` breaks remote CORS base URLs; accepting unvalidated URLs in manifests opens path-traversal (`../`), protocol-injection (`javascript:`, `data:`, `file:`), and cross-origin redirect bugs.
   - *Required Stage 2 Decision:* Freeze `web/src/playback/core/soundbankManifest.ts` as a pure, zero-DOM, `<= 500 LOC` module that validates base URLs (`https://`, `http://localhost`, `http://127.0.0.1`, or safe relative paths; rejecting unsafe schemes, credentials, and `..`), enforces safe relative asset paths inside manifests, and deterministically resolves asset URLs strictly beneath the normalized base URL.

4. **Streaming Progress, Cache API Unavailability in Node/Private Mode & Error Isolation (`lazySoundbankLoader.ts`):**
   - *Empirical finding:* Vitest runs under `environment: "node"` (`web/vite.config.ts:87`), where `globalThis.caches` is `undefined`, and browsers in private/insecure contexts can throw `SecurityError` on `caches.open()` or `cache.put()`. Mock/compressed `Response` objects may omit `response.body?.getReader` or `Content-Length`.
   - *Challenge:* Unchecked `caches.open()` calls crash tests and private browsing; assuming `response.body.getReader()` always exists crashes partial fetch mocks; caching 503/truncated responses poisons offline storage permanently.
   - *Required Stage 2 Decision:* Inject/feature-detect `CacheStorage` (`options.cacheStorage ?? globalThis.caches`), wrap all Cache API reads/writes in fault-isolated `try/catch` (silently degrading to network-only), stream chunks via `ReadableStreamDefaultReader` when available with `response.arrayBuffer()` fallback, compute `totalBytes` from `Content-Length` or manifest `bytes`, deduplicate concurrent fetches per URL (single-flight), enforce `AbortController` timeout + caller abort, and persist to Cache API strictly on validated `2xx` responses.

5. **Concurrent Engine Switches, Stale-Promise Fencing & Voice Teardown (`soundEngineRegistry.ts`, `webAudioPlayer.ts`):**
   - *Empirical finding:* `WebAudioPlayer` currently cancels/fades/silences `studioVoice`, `hybridVoice`, and `synthVoice` explicitly (`webAudioPlayer.ts:448-464`), and `harness.ts` constructs `WebAudioPlayer` without any registry dependency.
   - *Challenge:* Rapidly switching `cc0-acoustic` → `soundfont` → `fast-offline` while a remote download is in flight can allow a slow earlier promise to hijack the active engine or leave notes hanging on the previous plugin's `VoiceRendererPort`. Making `soundEngineRegistry` required on `WebAudioPlayerDeps` would break existing unit test harnesses.
   - *Required Stage 2 Decision:* Freeze monotonic `activationGeneration` fencing inside `SoundEngineRegistry` (aborting/ignoring superseded activations), silence outgoing plugin voices on switch, forward `CancelVoicesFrom` / `FadeOutVoice` / `SilenceVoices` to the active plugin's `VoiceRendererPort`, and keep `soundEngineRegistry?` optional on `WebAudioPlayerDeps` (defaulting cleanly inside `WebAudioPlayer` or `liveRuntime.ts` so `harness.ts` and all existing playback tests stay 100% green without churn).

6. **Runtime Base URL Override (`VITE_SOUNDBANK_BASE_URL` + Config Override) Without Breaking Node Tests:**
   - *Empirical finding:* `web/src/playback/config.ts` resolves defaults via `resolvePlaybackConfig(overrides, querySearch)` and is imported in Node Vitest without Vite DOM globals.
   - *Challenge:* Reading `import.meta.env.VITE_SOUNDBANK_BASE_URL` naively without safe guarding or validation can break when undefined, empty, or malformed.
   - *Required Stage 2 Decision:* Resolve `soundbankBaseUrl` with precedence `overrides?.soundbankBaseUrl` → validated `import.meta.env?.VITE_SOUNDBANK_BASE_URL` → `DEFAULT_SOUNDBANK_BASE_URL` (`https://edCariadhy.github.io/jiwa-soundbanks/`), falling back to `DEFAULT_SOUNDBANK_BASE_URL` if an env string is blank or invalid.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure Manifest & Registry/Loader Unit Suites (`npm --prefix web run test`):** Vitest passes `soundbankManifest.test.ts`, `soundEngineRegistryAndLoader.test.ts`, `purity.test.ts` (`<= 500 LOC`, zero forbidden tokens), and the entire existing test suite — proving base-URL/path validation, Cache API hit/miss/SecurityError degradation, streaming progress callbacks, single-flight deduplication, timeout/abort, HTTP 503/offline fallback to `fast-offline`, generation-fenced concurrent switches, zero cold-boot fetches, and `PlaybackQualityPort` backward compatibility.
2. **Gate 2 — Typecheck, Build, Bundle Budget & Go Core Regression:** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, and `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks) all pass.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-pluggable-soundbanks-oracle.sh`):** Reports `[PASS] check:musical-dynamic-gain-and-headroom`, `[PASS] check:pluggable-sound-engine-registry`, `[PASS] check:lazy-soundbank-loader-and-cache`, and `[PASS] check:bundle-budget-ontology-and-tests` (`>= 4/8`, `BIZWF_ORACLE_METRIC >= 50.00`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`pluggable-sound-engine-registry-and-lazy-loader` — Vertical Epic 2):**
- Consumer-owned `SoundEngineId`, `SoundEngineStatus`, `SoundEnginePlugin`, `SoundEngineLoader`, `SoundEngineRegistry`, `SoundEngineControlPort`, `SoundbankProgressEvent`, and `SoundbankLoaderPort` in `web/src/playback/ports.ts`.
- `soundbankBaseUrl` (default `https://edCariadhy.github.io/jiwa-soundbanks/`, overridable via `VITE_SOUNDBANK_BASE_URL` or runtime config) and timeout config in `web/src/playback/config.ts`.
- Pure manifest parser, schema validator, and safe URL resolver in `web/src/playback/core/soundbankManifest.ts`.
- Streaming, single-flight, Cache API-backed `LazySoundbankLoader` in `web/src/playback/adapters/lazySoundbankLoader.ts`.
- 4-mode lazy `SoundEngineRegistry` with generation fencing, progress/status emission, and `fast-offline` fallback in `web/src/playback/adapters/soundEngineRegistry.ts`.
- `WebAudioPlayer`, `liveRuntime.ts`, and `index.ts` integration preserving `PlaybackQualityPort` compatibility and zero cold-boot fetches.
- Deterministic Vitest suites in `web/src/playback/core/__tests__/soundbankManifest.test.ts` and `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`.

**Explicitly Out of Scope (Deferred to Vertical Epics 3–5 of this Goal):**
- Dedicated `cc0-acoustic` multi-zone acoustic sample playback adapter and tests (Epic 3).
- Dedicated `soundfont` `.sf2`/`.sf3` remote + local file-drop adapter, IndexedDB persistence, and tests (Epic 4).
- UI mode switcher (`[data-testid="sound-engine-mode-*"]`), local SoundFont file input (`[data-testid="soundfont-local-file-input"]`), status indicator (`[data-testid="soundbank-status"]`), `localStorage` persistence, and Playwright E2E `web/e2e/pluggable-sound-engines.spec.ts` (Epic 5).
- Any edits to `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.

### Planned Domain Fan-Out (Post-Design)
1. `soundbank-manifest-core` (`web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/__tests__/soundbankManifest.test.ts`): Pure consumer-owned contracts, config precedence (`VITE_SOUNDBANK_BASE_URL`), manifest schema validation, and URL safety under `playback/core` purity rules.
2. `sound-engine-registry-and-loader` (`web/src/playback/adapters/lazySoundbankLoader.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`): Cache API + streaming loader, 4-mode lazy plugin registry with generation fencing and fallback, `WebAudioPlayer` / `liveRuntime` wiring, and integration tests.

---

## Nominated Research Council Experts

`nominated_personas: [web-audio-plugin-architect, cache-and-network-resilience-architect, playback-purity-and-regression-auditor]`

1. **`web-audio-plugin-architect`**: Freezes the `SoundEnginePlugin` / `SoundEngineRegistry` / `SoundEngineControlPort` contracts in `web/src/playback/ports.ts`, dynamic `import()` lazy plugin seam for all 4 engine IDs, generation-fenced concurrent engine switching, outgoing voice teardown, `forceSynth` lock-out, and backward-compatible `PlaybackQualityPort` synchronization in `WebAudioPlayer` and `liveRuntime.ts`.
2. **`cache-and-network-resilience-architect`**: Freezes `soundbankManifest.ts` URL/path safety rules (`https://edCariadhy.github.io/jiwa-soundbanks/` default + `VITE_SOUNDBANK_BASE_URL` override), `LazySoundbankLoader` Cache API (`caches.open`) fault-isolated persistence, `ReadableStream` streaming progress (`onProgress`) with `arrayBuffer()` fallback, single-flight deduplication, timeout/abort semantics, and non-2xx/offline fallback with zero unhandled rejections.
3. **`playback-purity-and-regression-auditor`**: Audits `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, zero forbidden tokens), `web/src/editor/domain/ports.ts` (`15` interfaces untouched), `web/src/main.ts` (zero eager `cc0`/`soundfont` imports), Vite entry-bundle budget (`<= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks), `harness.ts` backward compatibility, and charter path guardrails (`Forbidden`/`Protected`).
