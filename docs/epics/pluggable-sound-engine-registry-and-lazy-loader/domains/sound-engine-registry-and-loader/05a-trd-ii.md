# 05a. TRD II — Domain & Essential Complexity Design (`sound-engine-registry-and-loader`)

> **Epic:** `pluggable-sound-engine-registry-and-lazy-loader` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 2 of 5)  
> **Bounded Domain:** `sound-engine-registry-and-loader` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`sound-engine-registry-and-loader`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-sound-engine-registry-and-loader-state.excalidraw](../../diagrams/05a-sound-engine-registry-and-loader-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_playback` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/vite.config.ts`, `pkg/core/**`, or `web/public/audio/**`)  
> **Exclusive Write Scope:** `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/soundEngineMachine.ts`, `web/src/playback/adapters/lazySoundbankLoader.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/playback/core/__tests__/soundbankManifest.test.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/vite.config.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `jiwa`'s playback layer hardcodes two built-in audio modes (`fast-offline` and `studio-samples`) and has no remote manifest validator, streaming Cache API loader, or lazy four-mode plugin registry. This domain design isolates URL/path containment, manifest schema validation, and generation-fenced engine activation inside pure zero-I/O modules (`core/soundbankManifest.ts`, `core/soundEngineMachine.ts`), while keeping `fetch`, `ReadableStream`, `CacheStorage`, `AbortController`, and dynamic `import()` strictly inside adapters (`adapters/lazySoundbankLoader.ts`, `adapters/soundEngineRegistry.ts`). Musicians keep zero-fetch offline startup and unchanged `PlaybackQualityPort` compatibility, while Epics 3–5 gain a clean lazy plugin seam that lifts `./scripts/goal-pluggable-soundbanks-oracle.sh` from `2/8` (`25.00%`) to `4/8` (`50.00%`).

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Manifest Core** | `core/soundbankManifest.ts` (`<= 360` LOC): `SoundbankBaseUrl` VO, `SoundbankAssetPath` VO, `SoundbankManifestSpecification`, deeply frozen `SoundbankManifest` |
| **Pure Reducer (`SD-1`)** | `core/soundEngineMachine.ts` (`<= 200` LOC): Aggregate Root `SoundEngineActivationMachine` with monotonic `generation`, `forceSynth` lock, stale-completion fencing, terminal `disposed` |
| **Cache Loader (`SD-2`)** | `adapters/lazySoundbankLoader.ts`: `0` ctor I/O, fault-isolated `jiwa-soundbanks-v1` Cache API, streaming `onProgress` + `arrayBuffer()` fallback, ref-counted single-flight, fresh `ArrayBuffer` copy |
| **Lazy Registry** | `adapters/soundEngineRegistry.ts`: thin effect interpreter over `SoundEngineActivationMachine`, real `await import("./studioSampleVoice")` seam, zero `*cc0*` / `*soundfont*` non-test files |
| **Player Sync (`SD-3`)** | `webAudioPlayer.ts` + `liveRuntime.ts`: non-recursive `PlaybackQualityPort` <-> `SoundEngineControlPort` sync, optional `soundEngineRegistry?`, deduplicated voice teardown, `0` listener leaks |
| **Craft & Oracle Gates** | `purity.test.ts`, `bizwf ontology check` (`0` diagnostics), `typecheck`, `test`, `build` (`index-*.js <= 160 KB` raw / `<= 60 KB` gz), `>= 4/8` (`50.00%`) oracle |

---

## Worked Example (Cold Boot, Streaming Cache Persistence, Concurrent Switch & Fallback)

Trace choir director Sari rehearsing a four-part hymn across online and offline sessions:

1. **Cold Boot (`fast-offline`, `0` I/O):** `createLiveWebAudioPlaybackRuntime()` resolves `soundbankBaseUrl` (`"https://edCariadhy.github.io/jiwa-soundbanks/"`) and `soundbankFetchTimeoutMs` (`15000`). `LazySoundbankLoader` enters `Dormant` (`0` `fetch()`, `0` `caches.open()`, `0` `globalThis.caches` reads). `SoundEngineActivationMachine` starts in `Idle` (`activeEngineId: "fast-offline"`, `generation: 0`). `WebAudioPlayer` boots with `0` `AudioContext` calls and `0 B` added to `index-*.js`.
2. **Switch to Registered Remote Engine (`cc0-acoustic`):** Calling `player.setSoundEngine("cc0-acoustic")` dispatches `RequestActivation("cc0-acoustic")` to `SoundEngineActivationMachine`, advancing `generation: 0 -> 1`, emitting `AbortPending` + `NotifyStatus(phase: "loading", activeEngineId: "fast-offline")` (keeping current offline audio intact), and `InvokeLoader("cc0-acoustic", gen: 1)`.
3. **Validated Streaming Download & Cache Write:** The plugin invokes `LazySoundbankLoader.loadManifest("cc0/manifest.json", { signal, onProgress })`. `SoundbankBaseUrl.parse()` and `SoundbankAssetPath.parse()` prove strict origin and path containment before any network call. Cache lookup misses cleanly, a single-flight `fetch()` streams `ReadableStreamDefaultReader` chunks with monotonic `SoundbankProgressEvent` callbacks, validates `status === 200`, `!opaque`, byte ceilings, and `SoundbankManifestSpecification`, persists the verified payload into `caches.open("jiwa-soundbanks-v1")`, and hands back a deeply frozen `SoundbankManifest` and fresh `bytes.slice().buffer` copies per waiter.
4. **Rapid Concurrent Switch & HTTP `503` Recovery:** If Sari triggers `setSoundEngine("soundfont")` while `cc0-acoustic` is still downloading, `SoundEngineActivationMachine` increments `generation: 1 -> 2` and emits `AbortPending`. Late progress or activation completions carrying `gen: 1` are dropped at the reducer boundary (and any late-resolved plugin is cleanly disposed). If `soundfont` is unregistered or returns HTTP `503`, `LazySoundbankLoader` caches nothing and returns `{ ok: false, reason: "http-error" }`, `SoundEngineActivationMachine` emits `DeactivateOutgoing` and transitions to `Fallback` (`activeEngineId: "fast-offline"`, `phase: "fallback"`), and `WebAudioPlayer` reconciles `StudioQualityMachine` back to `fast-offline` with `0` unhandled rejections.

---

## 1. First-Principles Domain Invariants

Before referencing any browser API, `fetch()`, or `CacheStorage`, the `sound-engine-registry-and-loader` domain is governed by three coupled state machines (`SD-1`, `SD-2`, `SD-3`) and six non-negotiable domain invariants:

```text
SD-1 (Pure Reducer):  EngineMachineState x EngineCommand -> (EngineMachineState', readonly SoundEngineEffect[])
SD-2 (Cache Loader):  LoaderState x (LoadManifest | LoadAsset | WaiterCancel | Settled | Dispose) -> LoaderState'
SD-3 (Player Sync):   PlayerVoiceState x (SetQualityMode | SetSoundEngine | ScheduleVoice | Cancel | Dispose) -> PlayerVoiceState'
```

![Layer-3 Pure Reducer & Runtime State Machines](../../diagrams/05a-sound-engine-registry-and-loader-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-sound-engine-registry-and-loader-state.excalidraw](../../diagrams/05a-sound-engine-registry-and-loader-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Zero Cold-Boot I/O & `forceSynth` Dominance (`AC-2`, `AC-5`, `AC-8`, `AC-9`):**
   - Constructing `LazySoundbankLoader`, `LazySoundEngineRegistry`, `WebAudioPlayer`, `createLiveWebAudioPlayerCore()`, or `createLiveWebAudioPlaybackRuntime()` MUST execute `0` `fetch()`, `0` `caches.open()`, `0` `globalThis.caches` property accesses, and `0` `AudioContext` allocations.
   - When `forceSynth === true`, `SoundEngineActivationMachine` rejects every `RequestActivation(id)` where `id !== "fast-offline"` by incrementing `generation`, executing `0` loader invocations, deactivating any outgoing plugin (defensive invariant), and transitioning to `phase: "fallback"` with `fallbackReason: "force-synth-locked"` and `activeEngineId: "fast-offline"`.
2. **Containment-Proven URL & Relative Path Security (`AC-3`):**
   - Every base URL is parsed through `SoundbankBaseUrl` before any network or Cache API key construction. Allowed forms are strictly: (a) `https://` with non-empty host, (b) `http://` whose **raw authority host** and parsed hostname are both literally `localhost`, `127.0.0.1`, or `[::1]` (blocking numeric/hex IP bypasses like `http://2130706433/`, `http://0x7f000001/`, `http://127.1/`), or (c) safe relative `./` paths (`<= 16` segments matching `/^[A-Za-z0-9._-]+$/`, zero `.` or `..`). Reject empty/non-string inputs, length `> 2048`, ASCII control chars (`\u0000`–`\u001f`, `\u007f`), internal whitespace, `\`, `?`, `#`, authority `@`, and percent-encoded separators (`%2e`, `%2f`, `%5c`, `%00`, case-insensitive). Normalize with exactly one trailing `/`.
   - Every manifest asset path is parsed through `SoundbankAssetPath` (`<= 512` chars, `<= 16` segments, rejecting leading `/`, `//`, trailing `/`, `:`, `\`, `?`, `#`, control chars, whitespace, `.` or `..`). Joining base + path MUST verify `resolved.origin === base.origin && resolved.pathname.startsWith(base.pathname)` before optionally appending `?v=<hex>` (`/^[0-9a-f]{8,64}$/`).
3. **Bounded Manifest Schema & Prototype-Pollution Hygiene (`AC-4`):**
   - Enforce raw JSON byte ceiling (`<= 524,288` bytes / `512 KiB`) strictly **before** calling `JSON.parse`.
   - Reject non-plain objects (`null`, arrays, primitives) and own keys `__proto__`, `constructor`, or `prototype` at root and asset levels; read every property via `Object.prototype.hasOwnProperty.call`.
   - Enforce `schemaVersion === "1.0"`, `engineId` in `"studio-samples" | "cc0-acoustic" | "soundfont"` (never `"fast-offline"`), non-empty `packId`, permissive license allowlist (`CC0-1.0`, `CC0`, `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`), `1..512` assets, unique `id` and `path`, each `asset.bytes` integer in `[1, 268_435_456]` (`256 MiB`), `totalBytes <= 536_870_912` (`512 MiB`), exact `totalBytes === sum(assets.bytes)`, and at least one `.sf2`/`.sf3` asset when `engineId === "soundfont"`. Return deeply frozen objects (`Object.freeze` on root, `assets` array, and every asset entry).
4. **Monotonic Generation Fencing & Ref-Counted Single-Flight (`AC-6`, `AC-8`):**
   - `SoundEngineActivationMachine` increments `generation` monotonically on every `RequestActivation` (except idempotent same-engine `Ready` no-op) and on `Dispose`. Every asynchronous callback (`ProgressReported`, `PluginLoaded`, `PluginActivated`, `ActivationFailed`) carries `generation` and is ignored or disposed when `cmd.generation !== state.generation || state.disposed`.
   - `LazySoundbankLoader` deduplicates concurrent transfers per normalized URL across separate manifest and asset single-flight maps. Each waiter tracks its own timeout and caller `AbortSignal`; cancelling one waiter decrements `waiters.size` and aborts the shared `AbortController` **iff `waiters.size === 0`**. Every asset waiter receives an isolated `bytes.slice().buffer` copy so Web Audio `decodeAudioData` cannot detach a sibling waiter's buffer.
5. **Validate-Before-Put & Fault-Isolated Cache API (`AC-5`, `AC-6`):**
   - Cache API (`caches.open("jiwa-soundbanks-v1")`) is resolved lazily inside `try/catch`; missing `globalThis.caches`, `SecurityError`, or `QuotaExceededError` degrades silently to network-only with zero thrown exceptions.
   - Never persist responses with `status !== 200`, `type === "opaque"`, `type === "opaqueredirect"`, `redirected === true`, size `> maxBytes`, truncated uncompressed `Content-Length`, or invalid manifest JSON. On manifest cache hit, always re-validate via `parseSoundbankManifestJson()`; if corrupt, evict via `cache.delete(url)` inside `try/catch` and refetch from network.
6. **Non-Recursive Bidirectional Player Sync & Deduplicated Teardown (`AC-9`):**
   - `WebAudioPlayer` keeps `setQualityMode("fast-offline" | "studio-samples")` synchronous while synchronizing bidirectionally with `setSoundEngine(...)` through an internal reconciliation helper (`reconcileQualityMachineForEngine`) that never loops back into `setQualityMode` / `setSoundEngine`.
   - When an external plugin (`cc0-acoustic` or `soundfont`) is active, `StudioQualityMachine` is reconciled to `"fast-offline"` so built-in studio voices and hall reverb never double-render, and `ScheduleVoice` delegates to `plugin.getVoiceRenderer()`.
   - `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` forward to the active plugin's `VoiceRendererPort` **iff** it is strictly distinct (`!==`) from `studioVoice`, `hybridVoice`, and `synthVoice`, while preserving unconditional forwarding to those three built-in voices so `harness.ts` counts are never doubled.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core Module Layout & `purity.test.ts` Compliance

All essential domain logic lives in two strictly pure modules under `web/src/playback/core/`:

| Pure Core File | Target LOC | Imports Allowed | Responsibility |
| :--- | :---: | :--- | :--- |
| **`web/src/playback/core/soundbankManifest.ts`** | `~320` (`<= 500`) | `./errors`, `type` from `../ports` | `SoundbankBaseUrl` VO, `SoundbankAssetPath` VO, `SoundbankManifestSpecification`, manifest parser & URL containment proof |
| **`web/src/playback/core/soundEngineMachine.ts`** | `~180` (`<= 500`) | `type` from `../ports` | Aggregate Root `SoundEngineActivationMachine` (`SD-1` reducer), pure transition effects, failure-reason mapping |

**Static Purity Rule (`web/src/playback/core/__tests__/purity.test.ts`):** Both files MUST stay `<= 500` LOC and contain **zero** occurrences (even inside error message strings after comment stripping) of forbidden tokens: `window`, `document`, `AudioContext`, `webkitAudioContext`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`, `fetch(`, `requestAnimationFrame`, `setInterval`, `setTimeout`, `performance`, `__jiwaCore`, `engraver`, `editor`, `ScoreDTO`, or duplicate `Rational`.

### 2.2 Pure Manifest Value Objects, Specification & Parsers (`core/soundbankManifest.ts`)

#### Constants & Deeply Frozen Domain Contracts

- `DEFAULT_SOUNDBANK_BASE_URL = "https://edCariadhy.github.io/jiwa-soundbanks/"`
- `MAX_MANIFEST_JSON_BYTES = 524_288` (`512 KiB`)
- `MAX_MANIFEST_ASSETS = 512`
- `MAX_SINGLE_ASSET_BYTES = 268_435_456` (`256 MiB`)
- `MAX_PACK_TOTAL_BYTES = 536_870_912` (`512 MiB`)
- `PERMITTED_SOUNDBANK_LICENSES`: `CC0-1.0`, `CC0`, `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`
- `ALLOWED_MANIFEST_ENGINE_IDS`: `studio-samples`, `cc0-acoustic`, `soundfont`
- `ALLOWED_ASSET_FORMATS`: `ogg`, `wav`, `mp3`, `flac`, `sf2`, `sf3`, `json`
- `ALLOWED_ASSET_MIMES`: `audio/ogg`, `audio/wav`, `audio/x-wav`, `audio/mpeg`, `audio/flac`, `application/octet-stream`, `application/json`, `audio/x-soundfont`

```ts
export type RemoteSoundbankEngineId = "studio-samples" | "cc0-acoustic" | "soundfont";
export type SoundbankAssetFormat = "ogg" | "wav" | "mp3" | "flac" | "sf2" | "sf3" | "json";

export interface SoundbankManifestAsset {
  readonly id: string;
  readonly path: string;
  readonly bytes: number;
  readonly format?: SoundbankAssetFormat;
  readonly mime?: string;
  readonly sha256?: string;
  readonly family?: string;
  readonly rootMidi?: number;
  readonly sampleRate?: number;
  readonly loop?: boolean;
  readonly loopStartSample?: number;
  readonly loopEndSample?: number;
}

export interface SoundbankManifest {
  readonly schemaVersion: "1.0";
  readonly engineId: RemoteSoundbankEngineId;
  readonly packId: string;
  readonly license: string;
  readonly totalBytes: number;
  readonly assets: readonly SoundbankManifestAsset[];
}
```

#### Rich Value Object 1: `SoundbankBaseUrl`

```ts
export class SoundbankBaseUrl {
  private readonly normalized: string;
  private readonly relative: boolean;

  static parse(raw: unknown): SoundbankBaseUrl;        // throws PlaybackDomainError("ErrInvalidPlaybackPlan")
  static tryParse(raw: unknown): SoundbankBaseUrl | null;
  asString(): string;                                   // always ends with "/"
  isRelative(): boolean;
  resolveAsset(assetPath: string | SoundbankAssetPath, versionToken?: string): string;
}
```

- **Pre-URL lexical firewall (before calling `new URL()`):**
  1. Require `typeof raw === "string"`, trimmed non-empty, `raw.length <= 2048`.
  2. Reject ASCII control chars (`/[\u0000-\u001f\u007f]/`), whitespace (`/\s/`), `\`, `?`, `#`, `@`, and encoded separators (`/%2e|%2f|%5c|%00/i`).
  3. Relative branch (`raw.startsWith("./")`): strip leading `./` and optional single trailing `/`; require `<= 16` segments, every segment matching `/^[A-Za-z0-9._-]+$/` and never `"."` or `".."`; normalize to `./<segments>/` (or `"./"`).
  4. Absolute branch: extract raw authority host via `/^(https?):\/\/(\[[0-9a-fA-F:]+\]|[^/:?#]+)(?::(\d{1,5}))?(\/.*)?$/`. Reject any non-`https`/`http` scheme. For `http:`, require the **raw host** (lowercased) to be literally `"localhost"`, `"127.0.0.1"`, or `"[::1]"` AND parsed `url.hostname` to match `"localhost"`, `"127.0.0.1"`, or `"[::1]"` / `"::1"`. Parse with `new URL(raw)`, verify `url.username === "" && url.password === "" && url.search === "" && url.hash === ""`, verify no path segment is `"."` or `".."`, and normalize pathname to end with a single `"/"`.
- **Containment-proven resolution (`resolveAsset`):**
  1. Parse `asset = assetPath instanceof SoundbankAssetPath ? assetPath : SoundbankAssetPath.parse(assetPath)`.
  2. If `versionToken !== undefined`, validate `/^[0-9a-f]{8,64}$/` (throw `ErrInvalidPlaybackPlan` if invalid).
  3. For relative base URLs: resolve both base and joined path against a synthetic origin (`new URL(joined, "https://soundbank.local/")`), verify `resolved.origin === base.origin && resolved.pathname.startsWith(base.pathname)`, then emit `${this.normalized}${asset.asString()}${tokenQuery}`.
  4. For absolute base URLs: construct `base = new URL(this.normalized)` and `resolved = new URL(asset.asString(), base)`, prove `resolved.origin === base.origin && resolved.pathname.startsWith(base.pathname)`, then append `?v=${versionToken}` only if present.

#### Rich Value Object 2: `SoundbankAssetPath`

```ts
export class SoundbankAssetPath {
  private readonly value: string;

  static parse(raw: unknown): SoundbankAssetPath;       // throws PlaybackDomainError("ErrInvalidPlaybackPlan")
  asString(): string;
  extension(): string;                                  // lowercase extension without leading dot, or ""
  isSoundFontBinary(): boolean;                         // extension === "sf2" || extension === "sf3"
}
```

- Rejects non-strings, empty, length `> 512`, leading `/`, `//`, trailing `/`, `:`, `\`, `?`, `#`, control chars, whitespace, encoded separators (`%2e`, `%2f`, `%5c`, `%00`), `> 16` segments, empty segments (`a//b`), and any `"."` or `".."` segment.

#### Specification: `SoundbankManifestSpecification`

```ts
export class SoundbankManifestSpecification {
  validateRawJsonSize(rawJson: string): void;           // UTF-8 byte length <= 524_288 before JSON.parse
  parseAndFreeze(raw: unknown): SoundbankManifest;      // enforces plain-object, prototype hygiene, bounds & deep freeze
}
```

- Prototype-pollution guard walks root and each asset object using `Object.getPrototypeOf(obj) === Object.prototype || Object.getPrototypeOf(obj) === null` and rejects `Object.prototype.hasOwnProperty.call(obj, key)` for `"__proto__"`, `"constructor"`, `"prototype"`.
- Validates optional fields strictly when present:
  - `sha256`: `/^[0-9a-f]{64}$/`
  - `format`: member of `ALLOWED_ASSET_FORMATS`
  - `mime`: member of `ALLOWED_ASSET_MIMES`
  - `family`: non-empty string (`<= 64` chars)
  - `rootMidi`: integer in `[0, 127]`
  - `sampleRate`: finite number in `[8000, 192000]`
  - `loop`: boolean; when `loop === true` and loop points are supplied, `loopStartSample` is non-negative integer and `loopEndSample > loopStartSample`.
- When `engineId === "soundfont"`, verifies at least one asset satisfies `assetPath.isSoundFontBinary() || asset.format === "sf2" || asset.format === "sf3"`.
- Deep-freezes each asset object, the `assets` array, and the root manifest object.

#### Exported Convenience Facades (Required by `04a` & `AC-3`/`AC-4`)

- `normalizeSoundbankBaseUrl(raw: unknown): string` -> `SoundbankBaseUrl.parse(raw).asString()`
- `tryNormalizeSoundbankBaseUrl(raw: unknown): string | null` -> `SoundbankBaseUrl.tryParse(raw)?.asString() ?? null`
- `resolveSoundbankAssetUrl(baseUrl: string, assetPath: string, versionToken?: string): string` -> `SoundbankBaseUrl.parse(baseUrl).resolveAsset(assetPath, versionToken)`
- `parseSoundbankManifest(raw: unknown): SoundbankManifest` -> `DEFAULT_MANIFEST_SPEC.parseAndFreeze(raw)`
- `parseSoundbankManifestJson(rawJson: string): SoundbankManifest` -> validates UTF-8 size `<= 512 KiB`, parses JSON with `JSON.parse` (catching syntax errors into `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`), and delegates to `parseSoundbankManifest`.

### 2.3 Pure Reducer Aggregate Root: `SoundEngineActivationMachine` (`core/soundEngineMachine.ts`)

Encodes **`SD-1`** with zero I/O, zero `AbortController`, zero `Promise`, and zero direct field mutation by adapters:

```ts
export interface SoundEngineMachineConfig {
  readonly initialEngineId?: SoundEngineId;
  readonly forceSynth: boolean;
}

export type SoundEngineCommand =
  | { readonly type: "RequestActivation"; readonly engineId: SoundEngineId; readonly isRegistered: boolean }
  | { readonly type: "ProgressReported"; readonly generation: number; readonly progress: SoundbankProgressEvent }
  | { readonly type: "PluginLoaded"; readonly generation: number; readonly engineId: SoundEngineId }
  | { readonly type: "PluginActivated"; readonly generation: number; readonly engineId: SoundEngineId }
  | {
      readonly type: "ActivationFailed";
      readonly generation: number;
      readonly engineId: SoundEngineId;
      readonly reason: Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">;
      readonly detail: string;
    }
  | { readonly type: "Dispose" };

export type SoundEngineEffect =
  | { readonly type: "AbortPending" }
  | { readonly type: "DeactivateOutgoing"; readonly engineId: SoundEngineId }
  | { readonly type: "InvokeLoader"; readonly engineId: SoundEngineId; readonly generation: number }
  | { readonly type: "ActivatePlugin"; readonly engineId: SoundEngineId; readonly generation: number }
  | { readonly type: "DisposeStalePlugin"; readonly engineId: SoundEngineId }
  | { readonly type: "DisposeAllPlugins" }
  | { readonly type: "NotifyStatus"; readonly status: SoundEngineStatus }
  | { readonly type: "ClearListeners" };
```

#### Exact State Transition Matrix (`SD-1`)

| Current State | Command | Guard | Next State | Emitted Effects |
| :--- | :--- | :--- | :--- | :--- |
| Any non-`disposed` | `RequestActivation(id)` | `forceSynth && id !== "fast-offline"` | `fallback` (`active="fast-offline"`, `req=id`, `gen+1`, `reason="force-synth-locked"`) | `AbortPending`, `DeactivateOutgoing?`, `NotifyStatus` |
| Any non-`disposed` | `RequestActivation("fast-offline")` | `active === "fast-offline" && phase !== "loading"` | `ready` (`active="fast-offline"`, `req="fast-offline"`, `gen+1` if was `fallback`, else unchanged) | `AbortPending`, `NotifyStatus?` |
| Any non-`disposed` | `RequestActivation("fast-offline")` | `active !== "fast-offline"` or `phase === "loading"` | `ready` (`active="fast-offline"`, `req="fast-offline"`, `gen+1`) | `AbortPending`, `DeactivateOutgoing(prior)?`, `NotifyStatus` |
| `ready` | `RequestActivation(id)` | `id === active && phase === "ready"` | `ready` (unchanged — no self-deactivate!) | `[]` *(idempotent)* |
| Any non-`disposed` | `RequestActivation(id)` | `!isRegistered` | `fallback` (`active="fast-offline"`, `req=id`, `gen+1`, `reason="not-registered"`) | `AbortPending`, `DeactivateOutgoing(prior)?`, `NotifyStatus` |
| Any non-`disposed` | `RequestActivation(id)` | `isRegistered && !forceSynth` | `loading` (`active=prior`, `req=id`, `gen+1`, `progress=null`) | `AbortPending`, `NotifyStatus`, `InvokeLoader(id, gen+1)` |
| `loading` | `ProgressReported(g, p)` | `g === gen` | `loading` (`progress=p`) | `NotifyStatus` |
| Any | `ProgressReported(g, p)` | `g !== gen \|\| phase !== "loading" \|\| disposed` | Unchanged *(fenced)* | `[]` |
| `loading` | `PluginLoaded(g, id)` | `g === gen` | `loading` | `ActivatePlugin(id, g)` |
| Any | `PluginLoaded(g, id)` | `g !== gen \|\| disposed` | Unchanged *(fenced)* | `DisposeStalePlugin(id)` |
| `loading` | `PluginActivated(g, id)` | `g === gen` | `ready` (`active=id`, `req=id`, `progress=null`) | `DeactivateOutgoing(prior != id)?`, `NotifyStatus` |
| Any | `PluginActivated(g, id)` | `g !== gen \|\| disposed` | Unchanged *(fenced)* | `DisposeStalePlugin(id)` |
| `loading` | `ActivationFailed(g, id, r, d)` | `g === gen` | `fallback` (`active="fast-offline"`, `req=id`, `reason=r`, `detail=d`) | `DeactivateOutgoing(prior != "fast-offline")?`, `NotifyStatus` |
| Any | `ActivationFailed(g, ...)` | `g !== gen \|\| disposed` | Unchanged *(fenced)* | `[]` |
| Any non-`disposed` | `Dispose` | `!disposed` | `disposed` (`active="fast-offline"`, `gen+1`, `reason="disposed"`) | `AbortPending`, `DisposeAllPlugins`, `ClearListeners` |
| `disposed` | Any | `disposed` | `disposed` | `[]` |

Also export pure mapper `mapLoaderFailureToFallbackReason(reason: SoundbankLoadFailureReason): SoundEngineFallbackReason`:
- `"aborted"` -> `"cancelled"`
- `"offline"` -> `"offline"`
- `"http-error"` -> `"http-error"`
- `"timeout"` -> `"timeout"`
- `"invalid-manifest"` -> `"invalid-manifest"`
- `"invalid-url"` -> `"invalid-manifest"`
- `"size-limit-exceeded"` -> `"load-failed"`
- `"disposed"` -> `"disposed"`

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Cache-Backed Streaming Loader (`web/src/playback/adapters/lazySoundbankLoader.ts` — `SD-2`)

Owns all `fetch`, `ReadableStream`, `CacheStorage`, `AbortController`, and timer infrastructure behind `SoundbankLoaderPort`. Imports **zero** modules from `web/src/core-client/**` (honoring `docs/ontology.cue` `web_playback` import firewall).

#### Constructor & Options (Zero Cold-Boot I/O)

```ts
export interface LazySoundbankLoaderOptions {
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly maxManifestBytes?: number;   // default 524_288 (512 KiB)
  readonly maxAssetBytes?: number;      // default 268_435_456 (256 MiB)
  readonly cacheName?: string;          // default "jiwa-soundbanks-v1"
  readonly fetchFn?: typeof fetch;
  readonly cacheStorage?: CacheStorage;
}
```

- Constructor stores raw option fields only. It MUST NOT call `fetchFn`, call `caches.open()`, read `globalThis.caches`, or throw on invalid `baseUrl` (`T5.1`, `T5.2`).
- On `loadManifest(manifestPath, options?)` or `loadAsset(assetPath, options?)`:
  1. If `this.disposed`, return `{ ok: false, reason: "disposed", detail: "Soundbank loader disposed" }`.
  2. Resolve URL via `resolveSoundbankAssetUrl(this.rawBaseUrl, path, options?.versionToken)` inside `try/catch`; catch `PlaybackDomainError` into `{ ok: false, reason: "invalid-url", detail }`.
  3. If `options?.signal?.aborted`, return `{ ok: false, reason: "aborted", detail: "Request aborted before start" }`.
  4. **Fault-isolated Cache API lookup** (unless `options?.bypassCache === true`):
     - Lazily resolve `this.options.cacheStorage ?? readGlobalCachesSafely()` inside `try/catch`.
     - Open cache `await storage.open(this.cacheName)` and `await cache.match(url)` inside `try/catch`; any `SecurityError` or missing API degrades silently to `null` (network-only).
     - On manifest hit: read `await cached.text()`, re-validate with `parseSoundbankManifestJson(text)`. If corrupt, evict via `await cache.delete(url)` inside `try/catch` and proceed to live network fetch (`M5.2`). If valid, emit one terminal progress event `{ engineId, phase: "manifest", assetPath, loadedBytes, totalBytes: loadedBytes, fraction: 1, fromCache: true }` inside `try/catch` and return `{ ok: true, manifest, url, fromCache: true }`.
     - On asset hit: read `await cached.arrayBuffer()`, enforce `byteLength <= maxBytes` (if invalid, evict and refetch), emit terminal cached progress event (`fromCache: true`, `fraction: 1`), and return `{ ok: true, buffer: bytes.slice().buffer, url, bytes: bytes.byteLength, fromCache: true }`.
  5. **Single-Flight Transfer & Ref-Counted Waiters:**
     - Maintain two maps: `inFlightManifests: Map<string, InFlightEntry<SoundbankManifest>>` and `inFlightAssets: Map<string, InFlightEntry<Uint8Array>>`.
     - When `options?.bypassCache` is false and an entry exists for `url`, attach a new waiter `{ resolve, onProgress, timer, cleanup }` to `entry.waiters`. Otherwise create a new entry with its own `AbortController`, start `runNetworkTransfer(...)`, and remove the entry from the map in `.finally(...)`.
     - Per-waiter timeout (`options?.timeoutMs ?? this.timeoutMs`) and caller `options?.signal`: when triggered, remove waiter from `entry.waiters`, clear its timer/listener, resolve that waiter immediately with `{ ok: false, reason: "timeout" | "aborted", detail }`, and invoke `entry.controller.abort()` **only when `entry.waiters.size === 0`** (`M6.1`).
  6. **Streaming Progress, Fallback & Validate-Before-Put:**
     - Resolve `fetchFn = this.options.fetchFn ?? globalThis.fetch?.bind(globalThis)`. If absent, return `{ ok: false, reason: "offline", detail: "Fetch API unavailable" }`.
     - Invoke `fetchFn(url, { signal: entry.controller.signal })`. Catch `TypeError` / network throws into `"offline"`, `AbortError` into `"aborted"`.
     - Reject `response.type === "opaque" || response.type === "opaqueredirect" || response.redirected === true` or `response.status !== 200` with `{ ok: false, reason: "http-error", status: response.status, detail }` — **never write to Cache API** (`M5.1`).
     - Parse `Content-Length` only when `Content-Encoding` is absent or `"identity"` and value is a strict positive integer (`/^\d+$/`). Resolve `totalBytes = parsedContentLength ?? positiveInt(options?.expectedBytes) ?? null`. If `parsedContentLength !== null && parsedContentLength > maxBytes`, abort and return `"size-limit-exceeded"`.
     - If `response.body && typeof response.body.getReader === "function"`, read chunks via `const reader = response.body.getReader()` inside `try { ... } finally { reader.releaseLock(); }`. Accumulate chunks into `chunks: Uint8Array[]`, enforce `loadedBytes <= maxBytes` on every chunk (aborting immediately with `"size-limit-exceeded"` on overrun — `M6.2`), and fan out monotonic `SoundbankProgressEvent` (`fraction = totalBytes ? Math.min(1, loadedBytes / totalBytes) : null`) to every waiter's `onProgress` wrapped in per-listener `try/catch` (`M6.3`).
     - Else fall back to `new Uint8Array(await response.arrayBuffer())`, enforce `byteLength <= maxBytes`, and emit one terminal progress event (`loadedBytes = bytes.byteLength`, `totalBytes = totalBytes ?? bytes.byteLength`, `fraction: 1`, `fromCache: false`) (`T6.3`).
     - Verify uncompressed `Content-Length` completeness (`parsedContentLength !== null && bytes.byteLength !== parsedContentLength` -> return `{ ok: false, reason: "http-error", detail: "Truncated response body" }`, zero cache write — `M5.1`).
     - For manifests: decode UTF-8 (`new TextDecoder().decode(bytes)`) and validate with `parseSoundbankManifestJson(text)`. On `PlaybackDomainError`, return `{ ok: false, reason: "invalid-manifest", detail }` with zero cache write.
     - Persist validated bytes to Cache API via `cache.put(url, new Response(bytes.slice().buffer, { status: 200, headers: { "Content-Type": contentType } }))` inside `try/catch` (silently ignoring `QuotaExceededError`/`SecurityError` — `T5.4`).
     - Resolve every remaining waiter: manifests receive the frozen `SoundbankManifest`, assets receive an isolated `bytes.slice().buffer` (`T6.4`).
  7. **`dispose()`:** Set `this.disposed = true`, abort every active controller in both maps, clear every waiter's timer/abort listener, resolve every waiter with `{ ok: false, reason: "disposed", detail: "Soundbank loader disposed" }`, and clear both maps (`0` unhandled rejections).

### 3.2 Four-Mode Lazy `SoundEngineRegistry` (`web/src/playback/adapters/soundEngineRegistry.ts`)

Implements `SoundEngineRegistry & SoundEngineRegistrar` as a thin effect interpreter around `SoundEngineActivationMachine`:

```ts
export interface LazySoundEngineRegistryOptions {
  readonly forceSynth?: boolean;
  readonly initialEngineId?: SoundEngineId;
  readonly releaseFadeSec?: number;
  readonly studioVoice?: VoiceRendererPort; // optional pre-wired test/harness studio voice
}

export interface LazyStudioEngineLoaderDeps {
  readonly audioSession: WebAudioSessionAdapter;
  readonly studioSampleLoader: StudioSampleLoaderPort;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly releaseFadeSec: number;
  readonly studioDecodeTimeoutMs: number;
  readonly isEnabled?: () => boolean;
}

export function createLazyStudioEngineLoader(deps: LazyStudioEngineLoaderDeps): SoundEngineLoader;
```

- **Real dynamic `import()` seam (no Epic 3–4 stub files):** `createLazyStudioEngineLoader` executes `const { StudioSampleVoiceAdapter } = await import("./studioSampleVoice");` only when `"studio-samples"` is activated for the first time, instantiates `StudioSampleVoiceAdapter`, and wraps it as a `SoundEnginePlugin` (`id: "studio-samples"`, `activate()` fires non-blocking or awaited prefetch with cancellation check, `getVoiceRenderer()` returns the voice adapter, `deactivate(fadeSec)` calls `voice.stopAll(fadeSec)`, `dispose()` stops voices cleanly).
- **Zero `*cc0*` / `*soundfont*` non-test filenames:** Do NOT create any source file under `web/src/playback/` containing `cc0` or `soundfont` in its path/filename. `"cc0-acoustic"` and `"soundfont"` are valid `SoundEngineId` keys accepted by `register(id, loader)` and `activate(id)`, and stay unregistered by default so activating them returns `{ ok: false, activeEngineId: "fast-offline", reason: "not-registered", status: { phase: "fallback", ... } }`.
- **Single-instance plugin caching & safe disposal:** Once a `SoundEngineLoader` resolves a `SoundEnginePlugin` at the current generation, cache it in `plugins: Map<SoundEngineId, SoundEnginePlugin>` so reactivating the same engine reuses its instance and cached buffers without re-importing. On stale load (`DisposeStalePlugin`), call `plugin.dispose()` on the newly loaded orphan plugin only if it is not the currently cached active plugin. On `DisposeAllPlugins`, call `plugin.dispose()` on every cached plugin inside `try/catch` and clear `plugins`.
- **Pending activation resolution:** When `activate(id, events)` is superseded by a newer `activate(...)` call (or `dispose()`), resolve the superseded caller's promise cleanly to `{ ok: false, activeEngineId: currentStatus.activeEngineId, reason: "cancelled" | "disposed", detail, status: currentStatus }` — never hang and never reject!
- **Throwing listener isolation:** Wrap every `onStatusChange` callback invocation in `try/catch` over a snapshot `Array.from(this.statusListeners)`.

### 3.3 `WebAudioPlayer`, `liveRuntime.ts`, `config.ts` & `index.ts` Integration (`SD-3`)

#### A. `web/src/playback/config.ts`
- Extend `PlaybackConfig` with `readonly soundbankBaseUrl: string;` and `readonly soundbankFetchTimeoutMs: number;`.
- Extend `DEFAULT_PLAYBACK_CONFIG` with `soundbankBaseUrl: DEFAULT_SOUNDBANK_BASE_URL` and `soundbankFetchTimeoutMs: 15000`.
- Update `resolvePlaybackConfig(overrides?: Partial<PlaybackConfig>, querySearch?: string, env?: Readonly<Record<string, string | undefined>>): PlaybackConfig`:
  - Guard `import.meta.env` safely for Node (`const metaEnv = (import.meta as { env?: Readonly<Record<string, string | undefined>> }).env;`).
  - Resolve `soundbankBaseUrl`: `tryNormalizeSoundbankBaseUrl(overrides?.soundbankBaseUrl) ?? tryNormalizeSoundbankBaseUrl(env?.VITE_SOUNDBANK_BASE_URL ?? metaEnv?.VITE_SOUNDBANK_BASE_URL) ?? DEFAULT_SOUNDBANK_BASE_URL`.
  - Resolve `soundbankFetchTimeoutMs`: if `raw === undefined || !Number.isFinite(raw)`, return `15000`; else `Math.max(1, Math.min(300_000, Math.round(raw)))`.

#### B. `web/src/playback/webAudioPlayer.ts`
- Add `readonly soundEngineRegistry?: SoundEngineRegistry;` to `WebAudioPlayerDeps` (optional so `harness.ts` and all existing tests compile untouched).
- Implement `SoundEngineControlPort` (`getSoundEngine()`, `setSoundEngine(id)`, `getSoundEngineStatus()`, `onSoundEngineStatus(cb)`) on `WebAudioPlayer` alongside `PlaybackPort` and `PlaybackQualityPort`.
- When `deps.soundEngineRegistry` is omitted, instantiate a default `LazySoundEngineRegistry({ forceSynth: deps.config.forceSynth, initialEngineId: deps.config.qualityMode, releaseFadeSec: deps.config.releaseFadeSec, studioVoice: deps.studioVoice })` with zero I/O.
- Subscribe once to `this.soundEngineRegistry.onStatusChange(...)` in the constructor, forwarding status updates to `this.soundEngineStatusListeners` (wrapped in `try/catch`).
- **Non-recursive bidirectional sync (`SD-3`):**
  - Extract private `applyQualityModeInternal(mode: PlaybackQualityMode): void` that dispatches `{ type: "SetQualityMode", mode, hasPlan }` to `this.qualityMachine` and calls `this.interpretQualityEffects(...)` — NEVER calls `setSoundEngine`.
  - `setQualityMode(mode)` stays **synchronous**: calls `this.applyQualityModeInternal(mode)`, then if `this.soundEngineRegistry.getStatus().activeEngineId !== this.qualityMachine.mode()` (or a remote engine is loading), fires `void this.soundEngineRegistry.activate(this.qualityMachine.mode(), this.getEffectivePlanEvents())` (attaching `.catch(() => {})` so zero unhandled rejections occur) and silences built-in voices if downgrading from an external engine.
  - `async setSoundEngine(id)`: if disposed, return terminal disposed result; await `const res = await this.soundEngineRegistry.activate(id, this.getEffectivePlanEvents())`; if `this.session.internalTransportState === "disposed"` or `res.reason === "cancelled"`, return `res` without touching `qualityMachine`; otherwise reconcile `this.applyQualityModeInternal(res.activeEngineId === "studio-samples" ? "studio-samples" : "fast-offline")` and silence built-in voices when transitioning into/out of an external engine (`cc0-acoustic` / `soundfont`).
  - When booted directly with `qualityMode: "studio-samples"` and no eager `deps.studioVoice`, kick off non-blocking `void this.soundEngineRegistry.activate("studio-samples", this.getEffectivePlanEvents())` on `loadPlan()` / `hotSwapPlan()` / `play()` if status is still `idle`, without blocking `play()`.
- **Voice dispatch & deduplicated teardown:**
  - `selectVoiceForCommand(cmd)`:
    1. If `!this.config.forceSynth`: check `const activeId = this.soundEngineRegistry.getStatus().activeEngineId` and `const pluginVoice = this.soundEngineRegistry.getActiveVoiceRenderer()`.
    2. When `(activeId === "cc0-acoustic" || activeId === "soundfont") && pluginVoice`: return `pluginVoice`.
    3. When `this.qualityMachine.isStudioActive()`: resolve `const studio = this.studioVoice ?? (activeId === "studio-samples" ? pluginVoice : null)`; if `studio` and (`this.session.backendMode === "hybrid-samples"` or `this.studioSampleLoader?.resolveZoneAsset(effectiveInstrument, cmd.midiPitch)`), return `studio`.
    4. Fallback: `this.getActiveVoice()` (`hybridVoice` or `synthVoice`).
  - Helper `getDistinctPluginVoice(): VoiceRendererPort | null`: returns `pluginVoice` iff `pluginVoice !== null && pluginVoice !== this.studioVoice && pluginVoice !== this.hybridVoice && pluginVoice !== this.synthVoice`.
  - In `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices`: invoke `this.getDistinctPluginVoice()?.<op>(...)` plus the existing unconditional calls on `this.studioVoice?`, `this.hybridVoice`, and `this.synthVoice`.
- **Zero leaks (`dispose()` & `subscriberCount()`):**
  - Add `this.soundEngineStatusListeners.size` to `subscriberCount()`.
  - In `dispose()`: unsubscribe `this.unsubRegistryStatus?.()`, clear `this.soundEngineStatusListeners`, call `this.soundEngineRegistry.dispose()` synchronously, then dispose quality machine and session.

#### C. `web/src/playback/liveRuntime.ts` & `web/src/playback/index.ts`
- Remove the static `import { StudioSampleVoiceAdapter } from "./adapters/studioSampleVoice";` from `liveRuntime.ts`.
- Inside `createLiveWebAudioPlayerCore(overrides?, options?)`:
  - Construct `soundbankLoader = new LazySoundbankLoader({ baseUrl: config.soundbankBaseUrl, timeoutMs: config.soundbankFetchTimeoutMs })` (zero ctor I/O).
  - Construct `soundEngineRegistry = new LazySoundEngineRegistry({ forceSynth: config.forceSynth, releaseFadeSec: config.releaseFadeSec })`.
  - Register `"studio-samples"` via `soundEngineRegistry.register("studio-samples", createLazyStudioEngineLoader({ audioSession, studioSampleLoader, mixBus, fallbackVoice: hybridVoice, releaseFadeSec: config.releaseFadeSec, studioDecodeTimeoutMs: config.studioDecodeTimeoutMs, isEnabled: () => playerRef?.getSoundEngine() === "studio-samples" }))`.
  - Invoke `options?.registerSoundEngines?.({ registrar: soundEngineRegistry, soundbankLoader, config })` so Epics 3–4 register their lazy `import()` factories cleanly without touching `main.ts` or `WebAudioPlayer`.
- Widen `LiveWebAudioPlayerCore` (add `soundbankLoader`, `soundEngineRegistry`), `LiveWebAudioPlaybackRuntime.player`, `WebAudioPlaybackRuntime.player`, and `createWebAudioPlayer()` return types to `PlaybackPort & PlaybackQualityPort & SoundEngineControlPort`.
- Re-export all new types, pure manifest helpers/VOs, `SoundEngineActivationMachine`, `LazySoundbankLoader`, `LazySoundEngineRegistry`, and `createLazyStudioEngineLoader` from `web/src/playback/index.ts`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Segregated Consumer-Owned Ports (`web/src/playback/ports.ts` — 100% Type-Only)

`PlaybackQualityMode` and `PlaybackQualityPort` remain completely untouched (`3` methods, `"fast-offline" | "studio-samples"`). `web/src/editor/domain/ports.ts` remains completely untouched (`15` `export interface` blocks).

| Port Interface | Methods | Count | Consumer & ISP Assessment |
| :--- | :--- | :---: | :--- |
| **`SoundbankLoaderPort`** | `loadManifest`, `loadAsset`, `dispose` | `3` | Engine plugins fetching validated manifests & cached binary assets (`<= 4` ISP) |
| **`SoundEnginePlugin`** | `activate`, `getVoiceRenderer`, `deactivate`, `dispose` (+ `readonly id`) | `4` | Pluggable audio engines with zero Web Audio types in signature (`<= 4` ISP) |
| **`SoundEngineRegistrar`** | `register` | `1` | Composition roots & Epics 3–4 registering lazy `SoundEngineLoader` factories (`<= 4` ISP) |
| **`SoundEngineControlPort`** | `getSoundEngine`, `setSoundEngine`, `getSoundEngineStatus`, `onSoundEngineStatus` | `4` | External UI (Epic 5) & player callers observing/switching sound engines (`<= 4` ISP) |
| **`SoundEngineRegistry`** | `activate`, `getActiveVoiceRenderer`, `getStatus`, `onStatusChange`, `dispose` | `5` | `WebAudioPlayer` runtime (`4` lifecycle methods + terminal `dispose()`; registration segregated to `SoundEngineRegistrar`, frozen in `04a`) |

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

### 4.2 Failure Reason Alignment (`SoundbankLoadFailureReason` -> `SoundEngineFallbackReason`)

| `SoundbankLoadFailureReason` (Loader) | `SoundEngineFallbackReason` (Registry) | Cache Behavior |
| :--- | :--- | :--- |
| `"aborted"` (caller `AbortSignal`) | `"cancelled"` | Zero cache write |
| `"timeout"` | `"timeout"` | Zero cache write |
| `"offline"` (`TypeError` / network failure) | `"offline"` | Zero cache write |
| `"http-error"` (non-200, opaque, redirect, truncated) | `"http-error"` | Zero cache write |
| `"invalid-manifest"` | `"invalid-manifest"` | Evict if cached; zero cache write |
| `"invalid-url"` | `"invalid-manifest"` | Zero network or cache access |
| `"size-limit-exceeded"` | `"load-failed"` | Abort stream; zero cache write |
| `"disposed"` | `"disposed"` | Abort all; zero cache write |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Domain Enforcement |
| :--- | :--- |
| **III. Config** | `soundbankBaseUrl` resolves strictly from validated runtime override -> validated `VITE_SOUNDBANK_BASE_URL` -> `DEFAULT_SOUNDBANK_BASE_URL`; `soundbankFetchTimeoutMs` clamps to `[1, 300000]` with `15000` fallback on non-finite values. |
| **IV. Backing Services** | Remote CORS soundbank host and browser Cache API (`jiwa-soundbanks-v1`) stay behind `SoundbankLoaderPort` and degrade cleanly when offline or restricted (`SecurityError` / `QuotaExceededError`). |
| **VI. Stateless Pure Core** | `core/soundbankManifest.ts` and `core/soundEngineMachine.ts` hold zero I/O, zero timers, and zero global singletons; all runtime state lives in explicit class instances. |
| **IX. Disposability** | Synchronous `dispose()` on `LazySoundbankLoader`, `LazySoundEngineRegistry`, and `WebAudioPlayer` aborts in-flight transfers, clears timers, disposes plugins, and drops `subscriberCount()` to `0`. |
| **XI. Structured Logs** | `WebAudioPlayer` emits structured `PlaybackLoggerPort` events (`playback.sound_engine_changed`, `playback.sound_engine_fallback`) gated by `logger.isEnabled()` with zero `console.log` noise. |
| **12-Factor Agent Gates** | Deterministic unit suites (`soundbankManifest.test.ts`, `soundEngineRegistryAndLoader.test.ts`), `purity.test.ts`, `bizwf ontology check`, Vite bundle budget, and `./scripts/goal-pluggable-soundbanks-oracle.sh` (`>= 4/8`, `50.00%`). |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type encapsulates real invariants and behavior — zero anemic `0`-method structs and zero ad-hoc state mutation inside adapters:

- **Aggregate Root (`SoundEngineActivationMachine` in `core/soundEngineMachine.ts`):** Owns the canonical engine lifecycle state (`activeEngineId`, `requestedEngineId`, `phase`, `progress`, `fallbackReason`, `generation`, `forceSynth`, `disposed`) and exposes `dispatch(cmd)`, `snapshot()`, `status()`, `activeEngineId()`, and `isDisposed()`. `LazySoundEngineRegistry` never mutates status fields directly; it only dispatches commands and interprets emitted `SoundEngineEffect` values, eliminating race-condition drift across rapid concurrent switches.
- **Value Objects (`SoundbankBaseUrl` and `SoundbankAssetPath` in `core/soundbankManifest.ts`):** Immutable parse-don't-validate types constructed via `parse()` / `tryParse()` that encapsulate URL lexical firewalling, localhost-only HTTP guards, origin+prefix containment proof (`resolveAsset()`), and SoundFont extension inspection (`isSoundFontBinary()`).
- **Specification (`SoundbankManifestSpecification` in `core/soundbankManifest.ts`):** Encapsulates pre-parse raw byte ceiling enforcement (`validateRawJsonSize`), prototype-pollution defense, license/format/size/uniqueness invariants, `.sf2`/`.sf3` requirements, and deep freezing (`parseAndFreeze`) as one cohesive reusable domain oracle.
- **Strategy & Lazy Factory (`SoundEnginePlugin` & `SoundEngineLoader` in `ports.ts` / `adapters/soundEngineRegistry.ts`):** Decouples audio rendering engines behind a uniform `4`-method strategy contract loaded on demand via `() => Promise<SoundEnginePlugin>` (`createLazyStudioEngineLoader` using real `await import("./studioSampleVoice")`), allowing Epics 3 and 4 to plug in `cc0-acoustic` and `soundfont` engines with zero changes to `WebAudioPlayer` or `main.ts`.
- **Segregated Port / Adapter (`SoundbankLoaderPort`, `SoundEngineRegistrar`, `SoundEngineRegistry`, `SoundEngineControlPort`):** Separates remote asset fetching/caching (`LazySoundbankLoader`), plugin registration (`SoundEngineRegistrar`), runtime orchestration (`SoundEngineRegistry`), and UI observation/switching (`SoundEngineControlPort`) along consumer boundaries.
