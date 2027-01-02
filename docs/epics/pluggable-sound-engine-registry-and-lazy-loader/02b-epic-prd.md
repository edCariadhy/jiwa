# 02b. Epic PRD — `pluggable-sound-engine-registry-and-lazy-loader`

> **Epic:** `pluggable-sound-engine-registry-and-lazy-loader` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 2 of 5)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`  
> **Planned Bounded Domain:** `sound-engine-registry-and-loader` (`web/src/playback/**`, single cohesive domain across 3 ordered internal phases)  
> **Research Council Roster:** Product Manager, Software Architect, Web Audio Plugin Architect, Cache & Network Resilience Architect (Security Red-Team), Playback Purity & Regression Auditor

---

## In Three Sentences

Today `jiwa` hardcodes two local playback modes and cannot lazily load remote acoustic sample banks or SoundFonts without bloating startup downloads. This epic introduces a consumer-owned four-mode sound engine registry and a streaming, cache-backed remote soundbank loader entirely inside the playback layer. Musicians keep instant offline startup with zero upfront fetches, see live progress when switching engines, and fall back cleanly to built-in offline audio whenever a remote bank is unavailable.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance soundbanks oracle from `2/8` (`25.00%`) to `4/8` (`50.00%`) |
| **Engine Modes** | `fast-offline`, `studio-samples`, `cc0-acoustic`, `soundfont` via lazy `import()` |
| **Remote Asset Host** | Default `jiwa-soundbanks` GitHub Pages host, overridable via `VITE_SOUNDBANK_BASE_URL` |
| **Offline Resilience** | Fault-isolated Cache API persistence, streaming progress, instant `fast-offline` fallback |
| **Architecture Guardrails** | Zero edits to `editor/domain/ports.ts` (`15` interfaces), `main.ts`, `vite.config.ts`, `pkg/core` |
| **Out of Scope** | Real CC0 adapter (Epic 3), SoundFont adapter (Epic 4), UI switcher and E2E (Epic 5) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 1 (`musical-dynamic-gain-and-headroom`) established calibrated exponential dynamics and transparent master headroom, advancing the goal oracle to `2/8` (`25.00%`). Three playback architecture gaps block external acoustic soundbanks and SoundFont engines from landing safely:

1. **Hardcoded two-mode dispatch:** `WebAudioPlayer` and `StudioQualityMachine` only understand `fast-offline` and `studio-samples` with direct references to built-in voice adapters. There is no lazy plugin registry to register, dynamically `import()`, activate, cancel, or dispose four canonical sound engines.
2. **No remote manifest validator or cache-backed streaming loader:** `StudioSampleLoader` only accepts local relative paths (`./audio/studio-bank.json`), lacks browser Cache API offline storage, and emits no byte-level streaming download progress for multi-megabyte remote packs.
3. **Strict cold-boot and contract guardrails:** `web/src/editor/domain/ports.ts` is frozen at `15` exported interfaces, `web/src/main.ts` must never eagerly reference `cc0-acoustic` or `soundfont`, `web/src/playback/core/` must pass static purity (`<= 500` LOC), and the entry JS bundle must stay within `160 KB` raw and `60 KB` gzipped.

### Concrete Worked Example (Switching Engines Online, Reloading Offline, and Handling HTTP 503)

1. **Cold boot with zero remote fetches:** Choir director "Sari" opens a four-part hymn in `jiwa`. The playback runtime boots in `fast-offline` mode with `0` network calls, `0` Cache API accesses, and `0` added bytes in `index-*.js`, allowing immediate offline playback.
2. **Request a remote acoustic engine:** Sari switches to a registered remote engine (`cc0-acoustic`) via `setSoundEngine("cc0-acoustic")`. The registry advances its activation generation, keeps current audio safe until activation finishes, and triggers the engine's lazy dynamic `import()` factory.
3. **Stream manifest and assets with live progress:** `LazySoundbankLoader` validates the remote manifest against the configured `jiwa-soundbanks` base URL, streams a `4.2 MB` pack via `ReadableStream`, emits `SoundbankProgressEvent` updates (`0.0` to `1.0`), verifies byte limits and schema, and saves validated `200` responses into Cache API (`jiwa-soundbanks-v1`).
4. **Instant offline reload from Cache API:** On Sari's next rehearsal with Wi-Fi turned off, activating the same engine hits Cache API immediately, emits a single cached progress event (`fraction: 1`, `fromCache: true`), and activates with `0` network requests.
5. **Graceful fallback on HTTP 503 or rapid switch:** If a newly requested remote engine returns HTTP `503`, times out, or is not yet registered, the loader returns a typed failure (caching nothing), the registry deactivates any superseded plugin, and `WebAudioPlayer` falls back cleanly to `fast-offline` with `0` unhandled rejections.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Sari")** | Rehearsal on spotty Wi-Fi | Instant offline playback plus reliable remote bank switching | Zero-fetch boot, cached offline reuse, clean fallback on errors |
| **Adapter Author ("Raka")** | Epics 3–4 (CC0 & SoundFont) | Plug lazy multi-zone and SoundFont engines into one registry | Typed `SoundEnginePlugin`, lazy `import()` hook, cache-backed loader |
| **UI Maintainer ("Dian")** | Epic 5 switcher and status UI | Observe loading progress and fallback state without coupling internals | Narrow `SoundEngineControlPort` with structured status stream |

### North-Star Measurable Exit Criteria

1. **Consumer-Owned Four-Mode Contracts (`ports.ts`, `config.ts`, `index.ts`):** Export all four `SoundEngineId` values, plugin/registry/loader/control ports, and validated `soundbankBaseUrl` / timeout config while leaving `PlaybackQualityPort`, `editor/domain/ports.ts` (`15` interfaces), and `main.ts` untouched.
2. **Pure Remote Manifest Validator (`core/soundbankManifest.ts`):** Enforce strict base-URL, path-containment, license, size, and prototype-pollution rules under `purity.test.ts` (`<= 500` LOC, zero forbidden browser/DOM/network tokens).
3. **Cache-Backed Streaming Loader (`adapters/lazySoundbankLoader.ts`):** Deliver zero-boot-I/O construction, fault-isolated Cache API persistence, streaming byte progress, single-flight dedupe, timeout/abort handling, and structured offline/HTTP-503 fallback with zero unhandled rejections.
4. **Four-Mode Registry, Player Integration & Oracle Lift (`>= 4/8`):** Wire generation-fenced engine switching with a real dynamic `import()` seam, backward-compatible `PlaybackQualityPort` sync, deterministic Vitest suites, green Go/TS/Vite gates, and `BIZWF_ORACLE_METRIC >= 50.00`.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `web/vite.config.ts`, `docs/ontology.cue`, existing Vitest harnesses (`harness.ts`, `purity.test.ts`, `studioSampleAndReverb.test.ts`, `webAudioPlayer.contract.test.ts`, `naturalStudioPlayback.test.ts`), and `scripts/goal-pluggable-soundbanks-oracle.sh`. Six binding decisions freeze every contract and trap before design and coding.

### Decision 1: Consumer-Owned Four-Mode Contracts & Frozen `PlaybackQualityPort` (`web/src/playback/ports.ts`)

`web/src/main.ts` wires `playback` straight into `EditorShell` (`EditorPlaybackQualityPort`), which requires `getQualityMode(): "fast-offline" | "studio-samples"`, and `studioSampleAndReverb.test.ts` asserts `PlaybackQualityPort` has `<= 4` methods. Widening `PlaybackQualityMode` breaks `tsc` in `main.ts`; modifying `web/src/editor/domain/ports.ts` breaks the `15`-interface oracle and contract test.

- **Keep `ports.ts` 100% type-only and `PlaybackQualityPort` untouched:** Add narrow consumer-owned sound-engine and soundbank-loader contracts strictly inside `web/src/playback/ports.ts`.
- **Canonical engine & status types:**
  - `SoundEngineId = "fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont"`
  - `SoundEnginePhase = "idle" | "loading" | "ready" | "fallback" | "error"` (normal activation faults degrade to `fast-offline` with `phase: "fallback"`; `"error"` is reserved for unrecoverable custom engine errors).
  - `SoundEngineFallbackReason = "force-synth-locked" | "not-registered" | "load-failed" | "activation-failed" | "offline" | "http-error" | "timeout" | "invalid-manifest" | "cancelled" | "disposed"`
  - `SoundbankProgressEvent`: `{ engineId?, phase: "manifest" | "asset", assetPath, loadedBytes, totalBytes: number | null, fraction: number | null, fromCache }`
  - `SoundEngineStatus`: `{ activeEngineId, requestedEngineId, phase, progress: SoundbankProgressEvent | null, fallbackReason?, detail?, generation }`

| New Port Interface (`web/src/playback/ports.ts`) | Methods | Consumer / Responsibility |
| :--- | :---: | :--- |
| **`SoundbankLoaderPort`** | `loadManifest`, `loadAsset`, `dispose` (3) | Engine plugins fetching validated manifests and cached binary assets |
| **`SoundEnginePlugin`** | `activate`, `getVoiceRenderer`, `deactivate`, `dispose` (4) | Lazy audio engine implementations (`readonly id: SoundEngineId`) |
| **`SoundEngineRegistrar`** | `register` (1) | Composition roots and Epics 3–4 registering lazy `SoundEngineLoader` factories |
| **`SoundEngineRegistry`** | `activate`, `getActiveVoiceRenderer`, `getStatus`, `onStatusChange`, `dispose` (5) | `WebAudioPlayer` runtime engine lifecycle and voice delegation |
| **`SoundEngineControlPort`** | `getSoundEngine`, `setSoundEngine`, `getSoundEngineStatus`, `onSoundEngineStatus` (4) | External UI (Epic 5) and callers controlling active sound engine |

- **Zero Web Audio leakage in `SoundEnginePlugin`:** `SoundEngineLoader = () => Promise<SoundEnginePlugin>` closes over audio session, mix bus, and `SoundbankLoaderPort` at factory creation time; `plugin.activate(options)` accepts only `{ signal, onProgress?, events? }` and returns `Promise<SoundEnginePluginActivateResult>`.

### Decision 2: Pure Manifest Schema, URL Security & Config Precedence (`core/soundbankManifest.ts`, `config.ts`)

`web/src/playback/core/__tests__/purity.test.ts` scans every non-test file under `web/src/playback/core/` (including string literals after comment stripping) for `<= 500` LOC and zero forbidden tokens (`window`, `document`, `AudioContext`, `fetch(`, `setTimeout`, `performance`, `editor`, `engraver`, `ScoreDTO`, `Rational`). Keep `soundbankManifest.ts` strictly pure (`~300` LOC) and free of those tokens even inside error messages.

- **Default host & strict URL normalization (`normalizeSoundbankBaseUrl`, `tryNormalizeSoundbankBaseUrl`):**
  - Export `DEFAULT_SOUNDBANK_BASE_URL = "https://edCariadhy.github.io/jiwa-soundbanks/"`.
  - Before calling `new URL()`, reject non-strings, empty strings, length `> 2048`, ASCII control chars (`\u0000`–`\u001f`, `\u007f`), internal whitespace, backslashes (`\`), `?`, `#`, authority `@` (blocks empty-userinfo bypasses), and percent-encoded separators (`%2e`, `%2f`, `%5c`, `%00`).
  - Permit only: (a) safe relative `./` paths (`<= 16` segments matching `[A-Za-z0-9._-]+`, zero `.` or `..`), (b) `https://` URLs with non-empty host, or (c) local `http://` whose **raw authority host** and parsed hostname are both literally `localhost`, `127.0.0.1`, or `[::1]` (blocks numeric/hex IP bypasses like `http://2130706433/`). Always normalize with a single trailing `/`.
- **Containment-proven asset resolution (`resolveSoundbankAssetUrl`):**
  - Reject leading `/`, `//`, trailing `/`, any `:`, `\`, `?`, `#`, control chars, whitespace, `.` or `..`, and paths `> 512` chars or `> 16` segments.
  - Accept an optional hex `versionToken` (`/^[0-9a-f]{8,64}$/`) appended only after proving `resolved.origin === base.origin` and `resolved.pathname.startsWith(base.pathname)`.
- **Red-team manifest parsing (`parseSoundbankManifest`, `parseSoundbankManifestJson`):**
  - Enforce hard ceilings: `512 KiB` raw JSON before `JSON.parse`, `1..512` assets, `256 MiB` single asset, `512 MiB` pack total, and strict equality `totalBytes === sum(assets.bytes)`.
  - Reject non-plain objects and own keys `__proto__`, `constructor`, or `prototype`; read all fields via `Object.prototype.hasOwnProperty.call`.
  - Validate `schemaVersion === "1.0"`, `engineId` in `studio-samples | cc0-acoustic | soundfont`, unique safe asset `id` and `path`, permissive license allowlist (`CC0-1.0`, `CC0`, `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`), optional `sha256` (64-hex), optional `format` (`ogg`, `wav`, `mp3`, `flac`, `sf2`, `sf3`, `json`), optional allowlisted `mime`, optional CC0 multi-zone fields (`family`, `rootMidi`, `sampleRate`, `loop`, `loopStartSample`, `loopEndSample`), and at least one `.sf2`/`.sf3` asset when `engineId === "soundfont"`. Return deeply frozen objects and throw `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` on invalid input.
- **Safe `config.ts` precedence:**
  - Add `soundbankBaseUrl` and `soundbankFetchTimeoutMs` (default `15000` ms, clamped to `[1, 300000]`) to `PlaybackConfig` and `DEFAULT_PLAYBACK_CONFIG`.
  - Resolve `soundbankBaseUrl` in order: validated `overrides?.soundbankBaseUrl` -> validated `import.meta.env?.VITE_SOUNDBANK_BASE_URL` (guarded for bare Node) -> `DEFAULT_SOUNDBANK_BASE_URL`. Preserve optional `env` override parameter on `resolvePlaybackConfig` for deterministic unit tests without mutating globals.

### Decision 3: Fault-Isolated Cache-Backed Streaming `LazySoundbankLoader` (`adapters/lazySoundbankLoader.ts`)

`docs/ontology.cue` restricts `web_playback` (`web/src/playback`) to `allowed_imports: ["web_contracts"]` only. Therefore `LazySoundbankLoader` MUST NOT import `web/src/core-client/assetCache.ts` and instead owns a self-contained Cache API helper using cache name `jiwa-soundbanks-v1`.

- **Zero cold-boot I/O:** The constructor stores options only and performs zero `fetch()`, zero `caches.open()`, and zero `globalThis.caches` reads. Invalid `baseUrl` config is deferred to load time so callers always receive structured `{ ok: false, reason: "invalid-url", detail }` results instead of constructor throws.
- **Fault-isolated Cache API & validate-before-put:** Resolve `options.cacheStorage ?? globalThis.caches` lazily inside `try/catch`. When `caches` is `undefined` (Node Vitest) or throws `SecurityError` or `QuotaExceededError`, silently degrade to network-only. Never store non-200 (`status !== 200`), opaque/redirect, oversized (`> maxBytes`), truncated (uncompressed `Content-Length` mismatch), or schema-invalid manifests into Cache API. On cache hit for manifests, re-parse via `parseSoundbankManifestJson`, evicting corrupt entries and falling back to network fetch.
- **Streaming progress & fallback:** Resolve `totalBytes` from uncompressed positive integer `Content-Length`, else `options.expectedBytes`, else `null`. When `response.body?.getReader` exists, read chunks in `try/finally` (`reader.releaseLock()`), aborting immediately with `"size-limit-exceeded"` if bytes exceed `maxBytes`, and fan out `SoundbankProgressEvent` callbacks inside per-listener `try/catch`. When `getReader` is absent, fall back to `response.arrayBuffer()` and emit a terminal `fraction: 1` progress event. Cache hits emit one terminal event (`fromCache: true`, `fraction: 1`).
- **Single-flight dedupe, ref-counted abort & buffer isolation:** Deduplicate concurrent loads per normalized URL across separate manifest and asset in-flight maps. Each waiter races the shared promise against its own timeout (`soundbankFetchTimeoutMs`) and optional `AbortSignal`, aborting the shared `AbortController` only when `waiters.size === 0` so one short-timeout caller cannot kill another caller's transfer. Return a fresh `bytes.slice().buffer` per caller to prevent Web Audio `decodeAudioData` buffer detachment across shared waiters. Calling `dispose()` aborts all in-flight transfers and resolves pending callers to `{ ok: false, reason: "disposed" }` with zero unhandled rejections.

### Decision 4: Four-Mode Lazy `SoundEngineRegistry` & Dynamic `import()` Seam (`adapters/soundEngineRegistry.ts`)

Oracle Check 2 (`check:pluggable-sound-engine-registry`) requires all four engine IDs, `SoundEngine*` contracts, and a dynamic `import(...)` inside non-test `web/src/playback/**`, while Checks 4–5 gate on dedicated `*cc0*` and `*soundfont*` source filenames scoped to Epics 3–4.

- **Real dynamic `import()` without premature Epic 3–4 stubs:** Export `createLazyStudioEngineLoader(...)` using real `await import("./studioSampleVoice")` and remove the static `StudioSampleVoiceAdapter` import from `liveRuntime.ts`. Keep `"fast-offline"` built-in (always ready with zero network dependency), wire `"studio-samples"` via `createLazyStudioEngineLoader`, and leave `"cc0-acoustic"` and `"soundfont"` unregistered by default (resolving cleanly to `{ ok: false, activeEngineId: "fast-offline", reason: "not-registered", status: { phase: "fallback", ... } }` until Epics 3–4 register them via `SoundEngineRegistrar.register(...)`).
- **Hard filename guardrail:** Create zero non-test files under `web/src/playback/` containing `cc0` or `soundfont` in their filename or path during Epic 2 so Checks 4 and 5 remain cleanly reserved for Epics 3–4.
- **Monotonic `activationGeneration` fencing & safe teardown:** Each `activate(id, events)` increments `activationGeneration`, aborts any prior in-flight `AbortController`, emits `phase: "loading"` while keeping the current engine live, and fences stale async completions at three checkpoints (progress callback, post-`loader()`, post-`plugin.activate()`). Stale completions dispose newly loaded plugins if disposed, deactivate superseded plugins, and emit zero status updates. On any activation failure at the current generation, deactivate any outgoing non-`fast-offline` plugin (`deactivate(releaseFadeSec)`), clear the active plugin, emit `phase: "fallback"` targeting `fast-offline`, and resolve cleanly with zero unhandled rejections.
- **`forceSynth: true` lock-out:** Activating any engine other than `"fast-offline"` when `forceSynth` is true skips `loader()`, increments generation, emits `phase: "fallback"` with `fallbackReason: "force-synth-locked"`, and resolves `{ ok: false, activeEngineId: "fast-offline", reason: "force-synth-locked" }`.

### Decision 5: `WebAudioPlayer`, `liveRuntime.ts` & `index.ts` Wiring (Zero Regressions)

- **Optional dependency & zero-churn harness:** Add optional `soundEngineRegistry?: SoundEngineRegistry` to `WebAudioPlayerDeps` so `harness.ts` and `studioSampleAndReverb.test.ts` compile untouched. When omitted, `WebAudioPlayer` builds a default `LazySoundEngineRegistry` reflecting `config.forceSynth` and `config.qualityMode` (wrapping optional `deps.studioVoice` with zero I/O).
- **Bidirectional `PlaybackQualityPort` <-> `SoundEngineControlPort` sync (zero recursion):**
  - Keep `setQualityMode("fast-offline" | "studio-samples")` synchronous for existing panel and runtime contracts, dispatching directly to `StudioQualityMachine` and reconciling `soundEngineRegistry` whenever `activeEngineId !== targetEngine` (including downgrading from `cc0-acoustic` or `soundfont` back to `fast-offline`).
  - `setSoundEngine(id)` awaits `soundEngineRegistry.activate(id, this.getEffectivePlanEvents())`. Ignoring stale `"cancelled"` or post-dispose results, it reconciles `StudioQualityMachine` internally (`studio-samples` activates studio reverb and prefetch; `fast-offline`, `cc0-acoustic`, and `soundfont` set quality mode to `fast-offline` so built-in studio voices and hall reverb never double-render) and silences built-in voices when crossing external engine boundaries.
- **Voice dispatch & deduplicated teardown:** `ScheduleVoice` routes to the active plugin's `VoiceRendererPort` when `cc0-acoustic` or `soundfont` is active (and `!forceSynth`), uses the lazy studio plugin (or injected `studioVoice`) when `studio-samples` is active, and falls back to `hybridVoice` or `synthVoice` otherwise. `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` forward to the active plugin voice only if distinct from `studioVoice`, `hybridVoice`, and `synthVoice`, while continuing unconditional forwarding to those three built-in voices so `harness.ts` never double-counts cancellations and post-downgrade notes stop cleanly.
- **Zero subscriber or lifecycle leaks:** Include `soundEngineStatusListeners.size` in `subscriberCount()`. In `dispose()`, unsubscribe the registry listener, clear `soundEngineStatusListeners`, and invoke `soundEngineRegistry.dispose()` synchronously so the 1,000-cycle contract test stays at zero leaks.
- **Composition roots & bundle budget:** `createLiveWebAudioPlayerCore` wires `LazySoundbankLoader` and `LazySoundEngineRegistry` (with zero constructor fetches/caches) and supports an optional `registerSoundEngines` hook on `LiveRuntimeOptions` for Epics 3–4. Widen `LiveWebAudioPlaybackRuntime.player` and `createWebAudioPlayer()` return types to `PlaybackPort & PlaybackQualityPort & SoundEngineControlPort`. Zero edits to `web/src/main.ts` or `web/vite.config.ts` (`index-*.js` gains `0` bytes; stays `~101.8 KB` raw and `~28 KB` gzipped across `11` chunks).

### Decision 6: Cohesive Single-Domain Execution & Deterministic Verification

Auditing file ownership showed `ports.ts`, `config.ts`, and `index.ts` are shared across manifest contracts and registry/loader adapters. Executing Epic 2 as **one cohesive bounded domain** (`sound-engine-registry-and-loader`) across three ordered internal phases eliminates cross-branch merge conflicts while keeping Stage 5 verification cleanly staged.

---

## 3. Business & User Lifecycle (State Model)

Three user-facing lifecycles govern this epic's runtime behavior: **Active Sound Engine Switching & Fallback**, **Remote Soundbank Fetch & Offline Cache Persistence**, and **Force-Synth Lock-Out & Quality Compatibility**. Internal adapter classes, AbortController wiring, and buffer copies belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Instant Offline Cold Boot:** Every session starts in `Fast Offline (Idle)` with `0` network fetches and `0` Cache API calls. Switching to another engine enters `Loading Engine` while keeping current audio safe until validation succeeds.
2. **Generation-Fenced Switching & Deterministic Fallback:** Rapid engine switches cancel superseded downloads so late responses never hijack active audio. Any unregistered engine, HTTP `503`, offline error, timeout, or corrupt manifest degrades cleanly to `Fallback (Fast Offline)` without poisoning Cache API or throwing unhandled rejections.
3. **Offline Reuse & Terminal Disposal:** Validated `200` soundbank downloads persist in browser Cache API (`jiwa-soundbanks-v1`) so repeat sessions activate offline with a cached progress completion. `forceSynth` locks the lifecycle strictly to `Fast Offline`, and `dispose()` terminates all pending transfers, voices, and subscribers cleanly.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Define consumer-owned four-mode sound engine and loader ports plus validated config defaults |
| **US-2** | **P0** | Phase 1 | Parse and validate remote soundbank manifests with strict URL, path, and size security bounds |
| **US-3** | **P0** | Phase 2 | Load manifests and assets lazily with streaming progress, Cache API persistence, and fault isolation |
| **US-4** | **P0** | Phase 2 | Manage all four sound engines in a generation-fenced lazy `import()` registry with clean fallback |
| **US-5** | **P0** | Phase 3 | Integrate registry and loader into `WebAudioPlayer` and `liveRuntime` with zero boot fetches |
| **US-6** | **P0** | Phase 3 | Prove manifest, cache, progress, fallback, purity, bundle, and oracle gates with unit suites |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the independent verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Consumer-Owned Ports & Frozen Editor/Quality Interfaces):** `web/src/playback/ports.ts` exports `SoundEngineId` (`fast-offline`, `studio-samples`, `cc0-acoustic`, `soundfont`), `SoundEnginePhase`, `SoundEngineStatus`, `SoundEngineFallbackReason`, `SoundbankProgressEvent`, `SoundbankLoaderPort`, `SoundEnginePlugin`, `SoundEngineLoader`, `SoundEngineRegistrar`, `SoundEngineRegistry`, and `SoundEngineControlPort` as pure types while `PlaybackQualityMode`, `PlaybackQualityPort`, and `web/src/editor/domain/ports.ts` (`15` exported interfaces) remain unchanged.
- **AC-2 (US-1 — Soundbank Config Precedence & Validation):** `resolvePlaybackConfig()` adds `soundbankBaseUrl` (defaulting to `https://edCariadhy.github.io/jiwa-soundbanks/`) and `soundbankFetchTimeoutMs` (default `15000`, clamped to `[1, 300000]`). Base URL precedence follows validated `overrides.soundbankBaseUrl`, then validated `VITE_SOUNDBANK_BASE_URL`, then default, falling back to default on blank or invalid strings while preserving all existing config defaults and `forceSynth` lock.
- **AC-3 (US-2 — Pure Manifest URL & Path Security):** `web/src/playback/core/soundbankManifest.ts` exports `DEFAULT_SOUNDBANK_BASE_URL`, `normalizeSoundbankBaseUrl`, `tryNormalizeSoundbankBaseUrl`, `resolveSoundbankAssetUrl`, `parseSoundbankManifest`, and `parseSoundbankManifestJson`. Base-URL validation allows only `https://`, literal `http://localhost` / `http://127.0.0.1` / `http://[::1]`, or safe `./` relative paths, rejecting `javascript:`, `data:`, `file:`, `ftp:`, non-localhost `http://`, numeric/hex IP bypasses, embedded `@` userinfo, backslashes, `?`, `#`, control chars, and `..`. Asset resolution proves strict origin and base-path containment.
- **AC-4 (US-2 — Manifest Schema Bounds & Core Purity):** `parseSoundbankManifest` / `parseSoundbankManifestJson` enforce `512 KiB` raw JSON ceiling, `1..512` assets, `256 MiB` single-asset ceiling, `512 MiB` pack ceiling, `totalBytes === sum(assets.bytes)`, unique asset IDs/paths, permissive license allowlist, prototype-pollution rejection (`__proto__`, `constructor`, `prototype`), and `.sf2`/`.sf3` presence for `soundfont` packs. `soundbankManifest.ts` stays `<= 500` LOC and passes `purity.test.ts` with zero forbidden tokens.
- **AC-5 (US-3 — Zero Cold-Boot I/O & Fault-Isolated Cache API):** Constructing `LazySoundbankLoader` invokes `0` `fetch()`, `0` `caches.open()`, and `0` `globalThis.caches` reads. On validated `200` loads, it persists responses via `caches.open("jiwa-soundbanks-v1")` and serves subsequent hits offline from cache (`fromCache: true`). When `caches` is `undefined` or throws `SecurityError` / `QuotaExceededError`, it degrades silently to network-only. Non-200, opaque, oversized, truncated, and schema-invalid responses are never written to Cache API, and corrupt cached manifests are evicted and refetched.
- **AC-6 (US-3 — Streaming Progress, Single-Flight Dedupe & Error Containment):** `LazySoundbankLoader` streams `ReadableStreamDefaultReader` chunks emitting monotonic `SoundbankProgressEvent` updates (`loadedBytes`, `totalBytes`, `fraction`, `fromCache: false`), falls back to `response.arrayBuffer()` when `getReader` is absent, deduplicates concurrent fetches per normalized URL (returning fresh `ArrayBuffer` copies per waiter), aborts the underlying fetch only when waiters reach `0`, honors timeout and caller `AbortSignal`, and resolves HTTP `503`, offline `TypeError`, timeout, and `dispose()` to typed `{ ok: false, reason, detail }` results with `0` unhandled rejections.
- **AC-7 (US-4 — Four-Mode Lazy Registry & Dynamic `import()` Seam):** `LazySoundEngineRegistry` supports all four `SoundEngineId`s, wires `"studio-samples"` via real `await import("./studioSampleVoice")` in `createLazyStudioEngineLoader` (removing the static import from `liveRuntime.ts`), keeps `"fast-offline"` built-in with zero network I/O, and resolves unregistered `"cc0-acoustic"` / `"soundfont"` requests to `{ ok: false, activeEngineId: "fast-offline", reason: "not-registered", status: { phase: "fallback", ... } }`. Zero non-test filenames under `web/src/playback/` contain `cc0` or `soundfont`.
- **AC-8 (US-4 — Generation Fencing, Outgoing Teardown & `forceSynth` Lock):** Rapid concurrent `activate()` calls increment `activationGeneration`, abort superseded signals, ignore stale progress/load/activate completions without mutating state, and deactivate replaced plugins (`deactivate(releaseFadeSec)`) without destroying cached assets or deactivating self on same-engine reactivate. `forceSynth: true` rejects non-`fast-offline` activations with `reason: "force-synth-locked"` and zero loader calls.
- **AC-9 (US-5 — `WebAudioPlayer` & `liveRuntime` Integration):** `WebAudioPlayer` implements `SoundEngineControlPort` with optional `soundEngineRegistry?` on `WebAudioPlayerDeps` (leaving `harness.ts` compiling untouched), keeps `setQualityMode` synchronous and bidirectionally synchronized with `setSoundEngine` without mutual recursion, routes `ScheduleVoice` and deduplicated `CancelVoicesFrom` / `FadeOutVoice` / `SilenceVoices` to the active plugin, clears `soundEngineStatusListeners` and disposes the registry in `dispose()` (`subscriberCount() === 0`), and performs `0` cold-boot network/cache/AudioContext calls in `createLiveWebAudioPlaybackRuntime()` and `createWebAudioPlayer()`.
- **AC-10 (US-6 — Dedicated Vitest Suites & Zero Regressions):** `web/src/playback/core/__tests__/soundbankManifest.test.ts` and `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` cover URL/path security, manifest bounds, Cache API hit/miss/SecurityError/corruption, streaming progress + `arrayBuffer` fallback, single-flight dedupe, timeout/abort, HTTP 503/offline fallback, generation-fenced concurrent switches, `forceSynth` lock, `PlaybackQualityPort` sync, and zero cold-boot fetches. `npm --prefix web run typecheck` and `npm --prefix web run test` pass with zero regressions.
- **AC-11 (US-6 — Go Core, Vite Bundle Budget & Frozen Goal Oracle):** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run build` pass with `>= 4` JS chunks and `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped. `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for `check:musical-dynamic-gain-and-headroom`, `check:pluggable-sound-engine-registry`, `check:lazy-soundbank-loader-and-cache`, and `check:bundle-budget-ontology-and-tests` (`>= 4/8`, `BIZWF_ORACLE_METRIC >= 50.00`).
- **AC-12 (US-6 — Ontology & Charter Path Guardrails):** `web/src/playback/**` imports only from `web/src/contracts/**` and itself (zero imports from `web/src/core-client/**` or `web/src/editor/**`), `web/src/main.ts` and `web/src/editor/domain/ports.ts` remain untouched, and all modified files remain strictly inside Charter Allowed Paths with zero Forbidden or Protected path edits.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain (`sound-engine-registry-and-loader`)

All production and test files live inside `web/src/playback/` across three ordered internal implementation phases, keeping Go core, engraver, editor UI, and entry bundle untouched.

| Phase | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `ports.ts`, `config.ts`, `core/soundbankManifest.ts`, `core/__tests__/soundbankManifest.test.ts` | Pure four-mode contracts, config precedence, hardened manifest validator and tests |
| **Phase 2** | `adapters/lazySoundbankLoader.ts`, `adapters/soundEngineRegistry.ts` | Cache-backed streaming loader and generation-fenced lazy plugin registry |
| **Phase 3** | `webAudioPlayer.ts`, `liveRuntime.ts`, `index.ts`, `adapters/__tests__/soundEngineRegistryAndLoader.test.ts` | Player integration, `PlaybackQualityPort` sync, exports, full adapter test suite |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-pluggable-soundbanks-oracle.sh` | `4/8` checks (`50.00%`) | Checks 1, 2, 3, 7 `PASS` |
| **Cold Boot** | Boot network, cache, and entry JS | `0` fetches, `0` cache opens, `0 B` entry delta | `index-*.js <= 160 KB` raw, `<= 60 KB` gz |
| **Core Purity** | `playback/core/soundbankManifest.ts` | `~300` LOC, zero forbidden tokens | `<= 500` LOC (`purity.test.ts`) |
| **Manifest Bounds** | JSON, asset count, single & pack bytes | `512 KiB`, `512`, `256 MiB`, `512 MiB` | Strict fail above ceilings |
| **Import Firewall** | `docs/ontology.cue` `web_playback` | Imports only `web_contracts` + self | Zero `core-client` or `editor` imports |
| **Editor Ports** | `web/src/editor/domain/ports.ts` | Untouched (`15` interfaces) | Exact match `15` interfaces |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Build the narrow manifest validator, Cache API streaming loader, and lazy plugin registry with native Web Platform primitives (`URL`, `fetch`, `ReadableStream`, `AbortController`, `CacheStorage`, dynamic `import()`) instead of adding third-party asset-loader or SoundFont runtime libraries in Epic 2. This adds zero npm dependencies and zero entry-bundle bloat while keeping the plugin seam open for Epic 4's SoundFont runtime.
- **Config via Environment (`12-Factor III`):** Externalize the remote soundbank host via `VITE_SOUNDBANK_BASE_URL` (and runtime `PlaybackConfig` override) with safe fallback to `https://edCariadhy.github.io/jiwa-soundbanks/`, never hardcoding credentials or unvalidated origins.
- **Strict Option B & Charter Guardrails:** Zero edits to `pkg/core/**`, `web/public/audio/**`, `web/src/editor/**`, `web/src/main.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
