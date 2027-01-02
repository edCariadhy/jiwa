# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`pluggable-sound-engine-registry-and-lazy-loader`)

> **Epic:** `pluggable-sound-engine-registry-and-lazy-loader` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 2 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [sound-engine-registry-and-loader]` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Today the playback layer hardcodes two built-in sound modes and cannot lazily fetch remote acoustic sample banks without slowing down startup or bloating the browser bundle. This architecture adds a four-mode sound engine registry, a strict remote manifest validator, and a cache-backed streaming soundbank loader entirely inside the playback package. Musicians keep instant offline startup with zero upfront network requests, see live download progress when switching engines, and fall back smoothly to built-in offline audio whenever remote assets fail.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain** | Single domain `sound-engine-registry-and-loader` (`web/src/playback/**`) across 3 phases |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`220` files, `0` diagnostics); `web_playback` stays isolated |
| **Cold-Boot Budget** | `0` fetches, `0` cache opens, `0 B` entry JS delta (`index-*.js <= 160 KB` raw) |
| **Lazy Engine Seam** | Real `await import("./studioSampleVoice")` loader; zero `*cc0*` or `*soundfont*` filenames |
| **Offline Resilience** | Fault-isolated Cache API (`jiwa-soundbanks-v1`), streaming progress, `fast-offline` fallback |
| **Goal Oracle Exit** | Lift `goal-pluggable-soundbanks-oracle.sh` from `2/8` (`25.00%`) to `4/8` (`50.00%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Sari as she rehearses a four-part hymn online and later reopens it without Wi-Fi:

1. **Instant offline cold boot:** Sari opens the score in `jiwa`. `createLiveWebAudioPlaybackRuntime()` boots in `fast-offline` mode with `0` network fetches, `0` Cache API reads, and `0` added bytes in `index-*.js`.
2. **Switch to a registered remote engine:** Sari calls `setSoundEngine("cc0-acoustic")` on the player. The registry increments its activation generation, keeps current offline audio intact while loading, and invokes the engine's lazy dynamic `import()` factory.
3. **Stream manifest and assets with live progress:** `LazySoundbankLoader` validates the remote manifest against the configured `jiwa-soundbanks` host, streams a `4.2 MB` pack through `ReadableStream`, emits byte-level progress updates from `0.0` to `1.0`, and persists validated `200` responses into browser Cache API (`jiwa-soundbanks-v1`).
4. **Offline reuse on the next session:** Later at rehearsal with Wi-Fi off, Sari selects the same engine again. The loader serves the verified manifest and binary pack straight from Cache API, emitting a cached completion event (`fromCache: true`, `fraction: 1`) with `0` network calls.
5. **Graceful recovery from errors or rapid switches:** If Sari switches engines mid-download or hits an HTTP `503` error, stale promises are fenced out by generation checks, failed responses are never cached, outgoing plugin voices stop cleanly, and playback falls back to `fast-offline` with `0` unhandled rejections.

### Non-Negotiable Architectural Invariants

- **Zero cold-boot I/O:** Constructing `LazySoundbankLoader`, `LazySoundEngineRegistry`, `WebAudioPlayer`, or `createLiveWebAudioPlaybackRuntime()` must invoke `0` `fetch()` calls, `0` `caches.open()` calls, and `0` `AudioContext` allocations.
- **Frozen upstream & editor boundaries:** Never edit `web/src/editor/domain/ports.ts` (stays at `15` interfaces), `web/src/main.ts` (zero eager `cc0` or `soundfont` imports), `web/vite.config.ts`, `web/src/contracts/**`, `pkg/core/**`, or `web/public/audio/**`.
- **Import firewall (`docs/ontology.cue`):** `web/src/playback/**` may import only from `web/src/contracts/**` and itself. `LazySoundbankLoader` owns a self-contained Cache API helper and must never import `web/src/core-client/assetCache.ts`.
- **Core purity ceiling (`purity.test.ts`):** `web/src/playback/core/soundbankManifest.ts` stays `<= 500` LOC with zero forbidden browser, DOM, Web Audio, or network tokens even inside error strings.
- **Epic 3–4 filename reservation:** Create zero non-test files under `web/src/playback/` containing `cc0` or `soundfont` in their filename or path so oracle Checks 4 and 5 stay reserved for Epics 3 and 4.
- **Zero-regression compatibility:** `PlaybackQualityMode`, `PlaybackQualityPort`, and `harness.ts` remain backward-compatible and compile untouched.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2, `jiwa` replaces hardcoded two-mode voice dispatch inside its client-side playback runtime with a consumer-owned four-mode lazy engine registry and cache-backed remote soundbank loader. This unblocks Epic 3 (`cc0-acoustic`), Epic 4 (`soundfont`), and Epic 5 (UI switcher) without touching the Go WASM core or editor shell.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Sari (Choir Director)** | End User | Plays offline immediately, switches engines with progress, recovers on network faults |
| **Raka (Adapter Author)** | Epics 3–4 Consumer | Registers lazy `cc0-acoustic` and `soundfont` plugins via `SoundEngineRegistrar` |
| **Dian (UI Maintainer)** | Epic 5 Consumer | Binds switcher and status UI to `SoundEngineControlPort` without editor port churn |
| **jiwa-soundbanks Host** | External Static Host | Serves CORS manifests and binary packs from `edCariadhy.github.io/jiwa-soundbanks/` |
| **Web Platform & Cache API** | Browser Host | Provides `fetch`, `ReadableStream`, `AbortController`, `CacheStorage`, dynamic `import()` |
| **Go WASM Core & Verovio** | Frozen Upstream | Produces immutable `PlaybackPlan` DTOs; zero modifications in Epic 2 |
| **Vitest, Ontology & Oracle** | Verification Gate | Certifies manifest security, caching, fallback, bundle limits, and `4/8` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domain

All runtime and test changes reside inside **one cohesive bounded domain** (`domains: [sound-engine-registry-and-loader]`) mapped directly onto the `web_playback` ontology domain (`web/src/playback/**`) and executed across three ordered internal phases.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: true`, `1` bounded domain):** Although `state_diagram_needed: true`, every runtime module lives inside one bounded domain (`sound-engine-registry-and-loader`, fewer than `2` bounded domains). User-facing engine switching, cache, and fallback lifecycles are modeled in [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw), while internal adapter state machines belong to Stage 5 TRD-II (`05a`), so `04a-state-handoff.excalidraw` is intentionally omitted.

### Why One Bounded Domain (`sound-engine-registry-and-loader`)

- **Shared contract files:** `ports.ts`, `config.ts`, and `index.ts` are shared directly between manifest validation and the loader/registry adapters inside one TypeScript package (`web/src/playback/`).
- **Zero merge conflict risk:** Splitting into two sibling domains would force multi-wave PR merges over overlapping edits to `ports.ts` and `index.ts` with no real parallelism gain.
- **Ordered internal checkpoints:** Three sequential internal phases let Stage 5 Tech Lead and SWE verify pure contracts, adapters, and player wiring cleanly inside one atomic PR.

### Bounded Domain Ownership & Internal Execution Phases

| Internal Phase | Exclusive Write Paths | Key Deliverable |
| :--- | :--- | :--- |
| **Phase 1: Contracts & Manifest Core** | `web/src/playback/{ports,config}.ts`, `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/__tests__/soundbankManifest.test.ts` | Consumer-owned 4-mode ports, config precedence, pure manifest validator and tests |
| **Phase 2: Loader & Lazy Registry** | `web/src/playback/adapters/{lazySoundbankLoader,soundEngineRegistry}.ts` | Cache-backed streaming loader and generation-fenced dynamic `import()` registry |
| **Phase 3: Player Wiring & Suites** | `web/src/playback/{webAudioPlayer,liveRuntime,index}.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` | Player sync, lazy studio wiring, exports, and full adapter/integration Vitest suite |

**Read-Only Dependencies:** `web/src/contracts/playback.ts`, `web/src/playback/core/{errors,session,studioExpression,studioBankCatalog}.ts`, `web/src/playback/adapters/{studioSampleVoice,studioSampleLoader,hybridVoiceRenderer,synthFallbackVoice,partMixBus,webAudioSession}.ts`, `web/src/playback/__tests__/harness.ts`, `web/src/main.ts`, `web/vite.config.ts`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/vite.config.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is both a Charter Forbidden Path and Protected Path and currently passes cleanly (`220` checked files, `0` diagnostics). Every new and updated module belongs strictly to `web_playback` and imports only from `web_contracts` or sibling files inside `web/src/playback/**`.

| Ontology Domain | Declared `allowed_imports` | Epic 2 Compliance |
| :--- | :--- | :--- |
| **`web_playback`** | `["web_contracts"]` | Hosts `soundbankManifest.ts`, `lazySoundbankLoader.ts`, and `soundEngineRegistry.ts` |
| **`web_core_client`** | `["web_contracts"]` | Untouched — `LazySoundbankLoader` must not import `assetCache.ts` |
| **`web_contracts`** | `[]` | Untouched — `PlaybackPort` and DTO contracts stay frozen |
| **`web_editor`, `web_engraver`** | `["web_contracts"]` | Untouched — `editor/domain/ports.ts` stays at `15` interfaces |
| **`pkg/core/*`** | Pure Go stdlib | Untouched — zero AST, rational-beat, CLI, or WASM changes |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** URL normalization, containment proof, and manifest schema validation live in pure `core/soundbankManifest.ts` with zero browser or network globals. All `fetch()`, `CacheStorage`, `ReadableStream`, `AbortController`, and dynamic `import()` I/O stay inside `adapters/`.
- **Deep modules & cognitive ceilings:** Every new source file stays under `500` LOC (`soundbankManifest.ts` around `300` LOC), keeping functions under `50` LOC with nesting `<= 3` and flat early-return guard clauses.
- **Consumer-owned ports & DIP:** Four new ports (`SoundbankLoaderPort`, `SoundEnginePlugin`, `SoundEngineRegistrar`, `SoundEngineControlPort`) strictly obey `ISP <= 4` methods. `SoundEngineRegistry` exposes the four runtime lifecycle methods plus terminal `dispose()` (`5` total) because registration (`SoundEngineRegistrar`) is already segregated away from runtime consumers.
- **Parse-don't-validate at boundaries (`LEAKY_BOUNDARY`):** Base URLs, relative asset paths, and raw manifest JSON are parsed once into deeply frozen domain values before any network fetch or Cache API write runs.

---

## 5. Frozen Package & Adapter Contracts

### 5.1 Phase 1: Consumer-Owned Ports, Config & Pure Manifest Core

#### A. Four-Mode Sound Engine & Loader Ports (`web/src/playback/ports.ts`)

Keep `ports.ts` 100% type-only and leave `PlaybackQualityMode` and `PlaybackQualityPort` completely unchanged. Reference `SoundbankManifest` via `import type` from `./core/soundbankManifest` (matching the existing `StudioBankCatalog` type import).

```ts
import type { SoundbankManifest } from "./core/soundbankManifest";

export type SoundEngineId = "fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont";

export type SoundEnginePhase = "idle" | "loading" | "ready" | "fallback" | "error";

export type SoundEngineFallbackReason =
  | "force-synth-locked"
  | "not-registered"
  | "load-failed"
  | "activation-failed"
  | "offline"
  | "http-error"
  | "timeout"
  | "invalid-manifest"
  | "cancelled"
  | "disposed";

export interface SoundbankProgressEvent {
  readonly engineId?: SoundEngineId;
  readonly phase: "manifest" | "asset";
  readonly assetPath: string;
  readonly loadedBytes: number;
  readonly totalBytes: number | null;
  readonly fraction: number | null;
  readonly fromCache: boolean;
}

export interface SoundEngineStatus {
  readonly activeEngineId: SoundEngineId;
  readonly requestedEngineId: SoundEngineId;
  readonly phase: SoundEnginePhase;
  readonly progress: SoundbankProgressEvent | null;
  readonly fallbackReason?: SoundEngineFallbackReason;
  readonly detail?: string;
  readonly generation: number;
}

export type SoundbankLoadFailureReason =
  | "invalid-url"
  | "offline"
  | "http-error"
  | "timeout"
  | "invalid-manifest"
  | "size-limit-exceeded"
  | "aborted"
  | "disposed";

export interface SoundbankLoadFailure {
  readonly ok: false;
  readonly reason: SoundbankLoadFailureReason;
  readonly detail: string;
  readonly status?: number;
}

export type SoundbankManifestLoadResult =
  | { readonly ok: true; readonly manifest: SoundbankManifest; readonly url: string; readonly fromCache: boolean }
  | SoundbankLoadFailure;

export type SoundbankAssetLoadResult =
  | { readonly ok: true; readonly buffer: ArrayBuffer; readonly url: string; readonly bytes: number; readonly fromCache: boolean }
  | SoundbankLoadFailure;

export interface SoundbankLoadOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly onProgress?: (event: SoundbankProgressEvent) => void;
  readonly engineId?: SoundEngineId;
  readonly expectedBytes?: number;
  readonly maxBytes?: number;
  readonly versionToken?: string;
  readonly bypassCache?: boolean;
}

export interface SoundbankLoaderPort {
  loadManifest(manifestPath: string, options?: SoundbankLoadOptions): Promise<SoundbankManifestLoadResult>;
  loadAsset(assetPath: string, options?: SoundbankLoadOptions): Promise<SoundbankAssetLoadResult>;
  dispose(): void;
}

export interface SoundEnginePluginActivateOptions {
  readonly signal: AbortSignal;
  readonly onProgress?: (event: SoundbankProgressEvent) => void;
  readonly events?: readonly TimedEvent[];
}

export type SoundEnginePluginActivateResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">;
      readonly detail: string;
    };

export interface SoundEnginePlugin {
  readonly id: SoundEngineId;
  activate(options: SoundEnginePluginActivateOptions): Promise<SoundEnginePluginActivateResult>;
  getVoiceRenderer(): VoiceRendererPort | null;
  deactivate(releaseFadeSec: number): void;
  dispose(): void;
}

export type SoundEngineLoader = () => Promise<SoundEnginePlugin>;

export type SoundEngineActivationResult =
  | { readonly ok: true; readonly activeEngineId: SoundEngineId; readonly status: SoundEngineStatus }
  | {
      readonly ok: false;
      readonly activeEngineId: SoundEngineId;
      readonly reason: SoundEngineFallbackReason;
      readonly detail: string;
      readonly status: SoundEngineStatus;
    };

export interface SoundEngineRegistrar {
  register(id: SoundEngineId, loader: SoundEngineLoader): void;
}

export interface SoundEngineRegistry {
  activate(id: SoundEngineId, events?: readonly TimedEvent[]): Promise<SoundEngineActivationResult>;
  getActiveVoiceRenderer(): VoiceRendererPort | null;
  getStatus(): SoundEngineStatus;
  onStatusChange(cb: (status: SoundEngineStatus) => void): () => void;
  dispose(): void;
}

export interface SoundEngineControlPort {
  getSoundEngine(): SoundEngineId;
  setSoundEngine(id: SoundEngineId): Promise<SoundEngineActivationResult>;
  getSoundEngineStatus(): SoundEngineStatus;
  onSoundEngineStatus(cb: (status: SoundEngineStatus) => void): () => void;
}
```

`SoundEnginePlugin` carries zero Web Audio types so plugins close over audio session, mix bus, and `SoundbankLoaderPort` at factory creation time.

#### B. Soundbank Config Precedence (`web/src/playback/config.ts`)

| Config Field | Default Value | Precedence & Clamping Rule |
| :--- | :---: | :--- |
| **`soundbankBaseUrl`** | `DEFAULT_SOUNDBANK_BASE_URL` | Validated `overrides.soundbankBaseUrl`, then validated `VITE_SOUNDBANK_BASE_URL`, then default |
| **`soundbankFetchTimeoutMs`** | `15000` | Finite positive ms clamped to `[1, 300000]`; invalid values fall back to `15000` |

Guard `import.meta.env?.VITE_SOUNDBANK_BASE_URL` safely for bare Node execution and accept an optional third `env?: Readonly<Record<string, string | undefined>>` argument on `resolvePlaybackConfig(overrides?, querySearch?, env?)` for deterministic tests without mutating globals.

#### C. Pure Manifest Validator & URL Security (`web/src/playback/core/soundbankManifest.ts`)

Export `DEFAULT_SOUNDBANK_BASE_URL = "https://edCariadhy.github.io/jiwa-soundbanks/"`, `normalizeSoundbankBaseUrl`, `tryNormalizeSoundbankBaseUrl`, `resolveSoundbankAssetUrl`, `parseSoundbankManifest`, and `parseSoundbankManifestJson`.

| Security Control | Hard Rule Enforced Before Network or JSON Parse |
| :--- | :--- |
| **Base URL Pre-Checks** | Reject non-strings, empty, `> 2048` chars, control chars, whitespace, `\`, `?`, `#`, `@`, `%2e`/`%2f`/`%5c`/`%00` |
| **Base URL Allowlist** | Allow only `https://`, literal `http://localhost` / `http://127.0.0.1` / `http://[::1]`, or safe `./` paths |
| **Asset Path Containment** | Reject leading `/`, `//`, trailing `/`, `:`, `\`, `?`, `#`, `..`, `> 512` chars, `> 16` segments; prove origin & path prefix |
| **Optional Version Token** | Append `?v=<token>` only when matching `/^[0-9a-f]{8,64}$/` after containment proof succeeds |
| **Manifest Size Ceilings** | Max `512 KiB` raw JSON, `1..512` assets, `256 MiB` single asset, `512 MiB` pack, `totalBytes === sum(assets.bytes)` |
| **Schema & Hygiene** | Reject `__proto__`/`constructor`/`prototype`, enforce permissive license allowlist, require `.sf2`/`.sf3` for `soundfont` |

Throw `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` on any invalid input and return deeply frozen manifest objects. Keep error message strings completely free of `purity.test.ts` forbidden tokens (such as `document`, `window`, `editor`, or `fetch(`).

---

### 5.2 Phase 2: Cache-Backed Streaming Loader & Lazy Registry

#### A. Fault-Isolated Streaming `LazySoundbankLoader` (`web/src/playback/adapters/lazySoundbankLoader.ts`)

- **Zero cold-boot I/O:** The constructor accepts `{ baseUrl?, timeoutMs?, maxManifestBytes?, maxAssetBytes?, cacheName?, fetchFn?, cacheStorage? }` and performs `0` `fetch()` calls, `0` `caches.open()` calls, and `0` `globalThis.caches` reads. Defer invalid `baseUrl` handling to load time so callers always receive `{ ok: false, reason: "invalid-url", detail }`.
- **Self-contained Cache API (`jiwa-soundbanks-v1`):** Resolve `options.cacheStorage ?? globalThis.caches` lazily inside `try/catch`. When `caches` is absent in Node or throws `SecurityError` / `QuotaExceededError`, silently degrade to network-only.
- **Validate-before-put & corrupt-hit eviction:** Cache only validated `200` responses (never non-200, opaque, redirect, oversized, truncated, or schema-invalid payloads). On manifest cache hit, re-parse through `parseSoundbankManifestJson()`; if corrupted, delete the entry inside `try/catch` and refetch from network.
- **Streaming progress & `arrayBuffer()` fallback:** Compute `totalBytes` from uncompressed positive integer `Content-Length`, falling back to `options.expectedBytes` or `null`. Stream `response.body.getReader()` in `try/finally` (`reader.releaseLock()`), aborting immediately with `"size-limit-exceeded"` if bytes exceed `maxBytes`, and wrap every `onProgress` callback in `try/catch`. When `getReader` is absent, fall back to `response.arrayBuffer()` and emit a terminal `fraction: 1` event; cache hits emit one terminal event (`fromCache: true`, `fraction: 1`).
- **Single-flight dedupe, ref-counted abort & buffer copy:** Deduplicate concurrent loads per normalized URL in separate manifest and asset in-flight maps. Each waiter races the shared transfer against its own timeout and optional `AbortSignal`, aborting the shared `AbortController` only when `waiters.size === 0`. Return a fresh `bytes.slice().buffer` per waiter so Web Audio `decodeAudioData` cannot detach another caller's buffer. `dispose()` aborts every active transfer and resolves all pending waiters to `{ ok: false, reason: "disposed" }` with zero unhandled rejections.

#### B. Four-Mode Lazy `SoundEngineRegistry` (`web/src/playback/adapters/soundEngineRegistry.ts`)

- **Real dynamic `import()` seam & zero Epic 3–4 stubs:** Export `LazySoundEngineRegistry` (implementing `SoundEngineRegistry & SoundEngineRegistrar`) and `createLazyStudioEngineLoader(...)`, which dynamically loads `StudioSampleVoiceAdapter` via `await import("./studioSampleVoice")`. Keep `"fast-offline"` built-in (always ready, zero network I/O), register `"studio-samples"` via `createLazyStudioEngineLoader`, and leave `"cc0-acoustic"` and `"soundfont"` unregistered by default (resolving cleanly to `fast-offline` with `reason: "not-registered"` and `phase: "fallback"` until Epics 3 and 4 register them).
- **Monotonic `activationGeneration` fencing:** Each `activate(id, events)` increments `activationGeneration`, aborts any prior activation `AbortController`, emits `phase: "loading"` while keeping current audio safe, and checks `gen !== activationGeneration || disposed` at three checkpoints: progress emission, post-`loader()`, and post-`plugin.activate()`. Stale completions dispose newly loaded plugins when disposed, deactivate superseded plugins, and emit zero status updates.
- **Deterministic fallback & `forceSynth` lock:** When `forceSynth === true`, activating any non-`fast-offline` engine skips `loader()`, increments generation, emits `phase: "fallback"` with `fallbackReason: "force-synth-locked"`, and resolves cleanly to `fast-offline`. On any current-generation load or activation failure, deactivate any outgoing non-`fast-offline` plugin (`deactivate(releaseFadeSec)`), clear the active plugin, emit `phase: "fallback"`, and resolve with zero unhandled rejections. Same-engine reactivation never deactivates self.

---

### 5.3 Phase 3: `WebAudioPlayer`, `liveRuntime.ts` & `index.ts` Integration

#### A. `WebAudioPlayer` (`web/src/playback/webAudioPlayer.ts`)

- **Optional registry & zero harness churn:** Add optional `soundEngineRegistry?: SoundEngineRegistry` to `WebAudioPlayerDeps` so `harness.ts` and existing suites compile untouched. When omitted, construct a default `LazySoundEngineRegistry` matching `config.forceSynth` and `config.qualityMode` (wrapping optional injected `deps.studioVoice` with zero I/O).
- **Bidirectional non-recursive sync (`PlaybackQualityPort` <-> `SoundEngineControlPort`):**
  - Keep `setQualityMode("fast-offline" | "studio-samples")` synchronous for existing editor and runtime consumers. Dispatch to `StudioQualityMachine` and trigger guarded reconciliation to `soundEngineRegistry` whenever the active engine differs from the target built-in mode (including downgrading from `cc0-acoustic` or `soundfont` back to `fast-offline`).
  - `setSoundEngine(id)` awaits `soundEngineRegistry.activate(id, this.getEffectivePlanEvents())`. Ignoring stale `"cancelled"` or post-dispose completions, reconcile `StudioQualityMachine` internally (`studio-samples` enables studio reverb and prefetch; `fast-offline`, `cc0-acoustic`, and `soundfont` switch quality mode to `fast-offline` so studio voices and hall reverb never double-render) and silence built-in voices when crossing external engine boundaries.
  - When booted directly with `qualityMode: "studio-samples"` and a lazy registry (`!deps.studioVoice`), trigger non-blocking `"studio-samples"` registry activation on `play()` / `loadPlan()` / `hotSwapPlan()` without blocking `play()` or cold boot.
- **Voice routing & deduplicated teardown:** `ScheduleVoice` delegates to the active plugin's `VoiceRendererPort` when `cc0-acoustic` or `soundfont` is active (and `!forceSynth`), uses the studio voice (lazy plugin or injected `studioVoice`) when `studio-samples` is active, and falls back to `hybridVoice` / `synthVoice` otherwise. `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` forward to the active plugin voice only when distinct from `studioVoice`, `hybridVoice`, and `synthVoice`, while continuing unconditional forwarding to those three built-in voices so `harness.ts` never double-counts cancellations.
- **Zero listener or lifecycle leaks:** Include `soundEngineStatusListeners.size` in `subscriberCount()`. On `dispose()`, unsubscribe the registry observer, clear `soundEngineStatusListeners`, and invoke `soundEngineRegistry.dispose()` synchronously so the 1,000-cycle contract test stays at zero leaks.

#### B. Composition Roots & Barrel Exports (`web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`)

- Remove the static `StudioSampleVoiceAdapter` import from `liveRuntime.ts`. Inside `createLiveWebAudioPlayerCore(overrides?, options?)`, wire `LazySoundbankLoader` and `LazySoundEngineRegistry` (registering `"studio-samples"` via `createLazyStudioEngineLoader`) with zero constructor fetches or cache reads.
- Add optional `registerSoundEngines?: (deps: { registrar: SoundEngineRegistrar; soundbankLoader: SoundbankLoaderPort; config: PlaybackConfig }) => void` on `LiveRuntimeOptions` so Epics 3 and 4 register lazy plugins cleanly without editing `main.ts` or `WebAudioPlayer`.
- Widen `LiveWebAudioPlaybackRuntime.player`, `WebAudioPlaybackRuntime.player`, and `createWebAudioPlayer()` return types to `PlaybackPort & PlaybackQualityPort & SoundEngineControlPort`. Export all new Phase 1–2 types, pure manifest helpers, `LazySoundbankLoader`, `LazySoundEngineRegistry`, and `createLazyStudioEngineLoader` from `web/src/playback/index.ts`.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 2 |
| :--- | :--- |
| **Config via Environment (12-Factor III)** | `VITE_SOUNDBANK_BASE_URL` and runtime overrides resolve safely with strict URL validation |
| **Backing Assets & Isolation (12-Factor IV)** | Remote CORS host and Cache API stay behind narrow ports; zero boot coupling |
| **Pure Core vs. Impure Shell** | Zero DOM/WebAudio/network tokens in `playback/core/soundbankManifest.ts` (`<= 500` LOC) |
| **Disposability (12-Factor IX)** | Terminal `dispose()` aborts active streams, releases plugins, and zeroes all listeners |
| **Fault-Isolated Degradation** | Missing `caches`, `SecurityError`, HTTP `503`, timeouts, and offline state fall back cleanly |
| **12-Factor Agent Determinism** | Single bounded domain, explicit frozen contracts, machine-checkable Vitest and oracle gates |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Cold Boot I/O** | `0` fetches, `0` cache opens, `0` AudioContext calls | Zero upfront network or cache access |
| **Entry Bundle (`index-*.js`)** | `0 B` delta (`~101.8 KB` raw, `~28 KB` gz) | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Pure Core File Cap** | `soundbankManifest.ts ~300` LOC | `<= 500` LOC and `0` forbidden tokens |
| **Manifest & Asset Ceilings** | `512 KiB` JSON, `512` assets, `256/512 MiB` | Strict rejection above every ceiling |
| **Editor Ports & `main.ts`** | `15` interfaces, untouched `main.ts` | Exact `15` interfaces, `0` eager adapter refs |

### Mandatory Stage 6 Verification Gates

1. **Go Core & TypeScript Gates:** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run typecheck` exit `0`.
2. **Unit & Purity Suites:** `npm --prefix web run test` passes `soundbankManifest.test.ts`, `soundEngineRegistryAndLoader.test.ts`, `purity.test.ts`, and all existing playback/editor suites with zero regressions.
3. **Production Build & Bundle Budget:** `npm --prefix web run build` produces `>= 4` JS chunks with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped.
4. **Ontology & Charter Proof:** `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics), zero edits touch Forbidden or Protected paths, and zero non-test files under `web/src/playback/` match `*cc0*` or `*soundfont*`.
5. **Goal Oracle Lift:** `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` on Checks 1, 2, 3, and 7 (`>= 4/8`, `BIZWF_ORACLE_METRIC >= 50.00`).

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B separation (`AGENTS.md` Section 1):** Pure Go core (`pkg/core`), Verovio engraving, and musical AST semantics stay completely untouched; all sound-engine loading and caching remain inside `web/src/playback/`.
- **Cache-busting rule (`AGENTS.md` Section 1):** `resolveSoundbankAssetUrl` supports validated hex `?v=<token>` query parameters for remote assets while existing local unbundled assets remain cache-busted.
- **Ontology boundaries (`docs/ontology.cue`):** `web_playback` remains strictly within `allowed_imports: ["web_contracts"]` with self-contained Cache API handling and zero ontology schema changes.
- **Clean spec conventions (`AGENTS.md` Section 2):** All specs live under `docs/epics/pluggable-sound-engine-registry-and-lazy-loader/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.
