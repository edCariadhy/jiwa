# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`cc0-acoustic-sound-engine-adapter`)

> **Epic:** `cc0-acoustic-sound-engine-adapter` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 3 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [cc0-acoustic-sound-engine-adapter]` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Today switching to the acoustic sample engine drops back to built-in audio because no adapter exists to match velocity layers or decode remote recordings. This architecture adds optional zone bounds to manifest validation, introduces a pure multi-velocity catalog, and ships a lazy acoustic adapter in its own download chunk. Musicians keep instant offline startup with zero upfront fetches, hear expressive loudness and warmth hairpins, and fall back smoothly whenever a zone is missing or the network drops.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain** | Single domain `cc0-acoustic-sound-engine-adapter` across 3 ordered phases |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`225` files, `0` diagnostics) |
| **Lazy Chunk Isolation** | Dedicated `cc0-acoustic-*.js` Rollup chunk split before `/src/playback/` |
| **Zone Matching** | Pure 6-key multi-velocity catalog with `0.25x` to `4.0x` rate clamp |
| **Expressive DSP** | Exponential gain, brightness hairpin ramps, and shared part mix bus |
| **Goal Oracle Exit** | Lift `goal-pluggable-soundbanks-oracle.sh` from `4/8` (`50.00%`) to `5/8` (`62.50%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Sari as she rehearses a `16`-bar SATB and piano score online, adds an organ piece mid-session, and later rehearses offline:

1. **Instant offline cold boot:** Sari opens the score. The live playback runtime boots in `fast-offline` mode and registers `cc0-acoustic` lazily with `0` network fetches, `0` Cache API opens, `0` audio context calls, and `0 B` added to `index-*.js`.
2. **Switch to acoustic recordings:** Sari activates `cc0-acoustic`. The registry dynamically loads the isolated `cc0-acoustic-*.js` chunk, verifies `cc0/manifest.json`, and prefetches only the `6` missing score zones with bounded concurrency (`4`) and monotonic progress from `0%` to `100%`.
3. **Play expressive dynamic hairpins:** As a soprano phrase swells from `pp` (`34`) to `ff` (`114`), the catalog selects the matching velocity layer and pitch zone. Each note ramps both exponential gain and low-pass brightness smoothly through the shared part mix bus.
4. **Load an uncached instrument mid-session:** Sari opens a second score containing organ parts. On beat `1`, the note plays synchronously through the built-in fallback voice with `0 ms` stall while the missing organ zone downloads and decodes once in the background.
5. **Rehearse offline or survive HTTP 503:** Without Wi-Fi, cached manifests and zones activate from Cache API with `0` network calls. If an uncached manifest hits HTTP `503`, activation returns a typed failure and degrades cleanly to `fast-offline` with `0` unhandled rejections.

### Non-Negotiable Architectural Invariants

- **Zero cold-boot I/O and isolated chunk:** Constructing the live player invokes `0` network fetches, `0` cache reads, and `0` audio context allocations. Neither `liveRuntime.ts` nor `soundEngineRegistry.ts` may statically import the acoustic catalog or adapter.
- **Frozen upstream and editor boundaries:** Never modify `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**` (`ports.ts` stays at `15` interfaces), `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, or goal scripts.
- **Import firewall (`docs/ontology.cue`):** Every playback file may import only from `web/src/contracts/**` and sibling files inside `web/src/playback/**`.
- **Core purity ceiling (`purity.test.ts`):** Both `soundbankManifest.ts` and `cc0AcousticCatalog.ts` must remain `<= 500` LOC with zero forbidden browser, DOM, Web Audio, or network tokens even inside error strings.
- **Epic 4 filename reservation:** Create zero non-test files containing `soundfont` in their filename or path so oracle Check 5 remains reserved for Epic 4.
- **Audio-thread synchrony and non-owning teardown:** Note scheduling never awaits promises, and engine disposal never disposes shared container collaborators (`soundbankLoader`, `audioSession`, or `mixBus`).

---

## 2. C4 Level 1 — System Context

In Vertical Epic 3, `jiwa` connects its existing four-mode engine registry and cache-backed loader to a dedicated lazy acoustic sample engine split into its own Rollup chunk. This advances the goal oracle to `5/8` (`62.50%`) without touching Go core, engraving, or editor UI.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Sari (Choir Director)** | End User | Boots offline, switches to acoustic samples, recovers cleanly on network faults |
| **Budi (Score Arranger)** | End User | Writes `pp` to `ff` hairpins expecting calibrated gain and warmth ramps |
| **Dian (UI Maintainer)** | Epic 5 Consumer | Binds switcher buttons to pre-registered `cc0-acoustic` via `SoundEngineControlPort` |
| **jiwa-soundbanks Host** | External Static Host | Serves CORS `cc0/manifest.json` and CC0 multi-velocity audio zones on demand |
| **Browser Runtime** | Web Platform | Provides dynamic `import()`, Cache API (`jiwa-soundbanks-v1`), and Web Audio graph |
| **Go WASM Core & Verovio** | Frozen Upstream | Produces immutable playback plans; untouched in Epic 3 |
| **Vitest, Ontology & Oracle** | Verification Gate | Certifies zone matching, DSP hairpins, bundle split, purity, and `5/8` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domain

All runtime, bundler, and test changes live inside **one cohesive bounded domain** (`domains: [cc0-acoustic-sound-engine-adapter]`) mapped onto the `web_playback` ontology domain plus one chunk rule in `web/vite.config.ts`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: true`, `1` bounded domain):** Although `state_diagram_needed: true`, all new runtime code lives in one bounded domain (`cc0-acoustic-sound-engine-adapter`, fewer than `2` domains). User-facing activation, warmup, and fallback lifecycles are captured in [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw), while internal adapter state transitions belong to Stage 5 TRD-II (`05a`), so `04a-state-handoff.excalidraw` is intentionally omitted.

### Why One Bounded Domain (`cc0-acoustic-sound-engine-adapter`)

- **Tight compile-time dependency:** The acoustic adapter depends directly on the new optional manifest zone bounds and pure catalog API introduced in Phase 1.
- **Single Rollup verification boundary:** Confirming lazy chunk isolation, zero static imports, and the narrowed Epic 2 test guard requires verifying all three phases together in one clean build.
- **Ordered internal checkpoints:** Executing three sequential phases inside one domain avoids multi-wave merge friction while giving Stage 5 Tech Lead and SWE crisp unit boundaries.

### Bounded Domain Ownership & Internal Execution Phases

| Internal Phase | Exclusive Write Paths | Key Deliverable |
| :--- | :--- | :--- |
| **Phase 1: Manifest & Catalog Core** | `core/soundbankManifest.ts`, `core/cc0AcousticCatalog.ts`, `core/__tests__/cc0AcousticCatalog.test.ts` | Zone-bounds schema, pure 6-key catalog resolver, purity-compliant unit tests |
| **Phase 2: Acoustic Engine Adapter** | `adapters/cc0AcousticEngine.ts`, `adapters/__tests__/cc0AcousticEngine.test.ts` | Lazy plugin and voice renderer, DSP hairpins, cache, abort, and fallback tests |
| **Phase 3: Lazy Wiring & Chunk Split** | `adapters/soundEngineRegistry.ts`, `liveRuntime.ts`, `index.ts`, `web/vite.config.ts`, `soundEngineRegistryAndLoader.test.ts` | Dynamic import loader, lazy registration, Rollup chunk split, narrowed guard |

All playback paths above are relative to `web/src/playback/`.

**Read-Only Dependencies:** `web/src/contracts/playback.ts`, `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/core/{errors,soundEngineMachine,studioBankCatalog,studioExpression,timbrePresets}.ts`, `web/src/playback/adapters/{lazySoundbankLoader,partMixBus,webAudioSession,hybridVoiceRenderer,studioSampleVoice}.ts`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes cleanly (`225` checked files, `0` diagnostics). Every new playback source file belongs to `web_playback` and imports only from `web_contracts` or sibling files inside `web/src/playback/**`.

| Ontology Domain | Declared `allowed_imports` | Epic 3 Compliance |
| :--- | :--- | :--- |
| **`web_playback`** | `["web_contracts"]` | Hosts `cc0AcousticCatalog.ts`, `cc0AcousticEngine.ts`, and manifest extensions |
| **`web_contracts`** | `[]` | Untouched — `TimedEvent`, `InstrumentKind`, and `PartTimbrePlan` stay frozen |
| **`web_core_client`** | `["web_contracts"]` | Untouched — zero cross-domain asset cache imports |
| **`web_editor`, `web_engraver`** | `["web_contracts"]` | Untouched — `editor/domain/ports.ts` stays at exactly `15` interfaces |
| **`pkg/core/*`** | Pure Go stdlib | Untouched — zero AST, rational-beat, CLI, or WASM changes |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** Zone-bounds validation, family alias normalization, six-key zone ranking, and rate clamping stay pure inside `core/`. All manifest fetching, decoding, `AbortController` fencing, and Web Audio node creation stay inside `adapters/`.
- **Cognitive complexity ceilings:** Keep `soundbankManifest.ts` around `360` LOC, `cc0AcousticCatalog.ts` around `220` LOC, `cc0AcousticEngine.ts` at `<= 450` LOC, and `soundEngineRegistry.ts` at `<= 500` LOC. Prefer flat early-return guard clauses and functions under `50` LOC with nesting `<= 3`.
- **Consumer-owned ports & zero port bloat (`ISP <= 4`):** `Cc0AcousticEngine` implements the existing `SoundEnginePlugin` (`4` methods) and `VoiceRendererPort` (`4` methods) without adding any new interfaces to `web/src/playback/ports.ts` or `web/src/editor/domain/ports.ts`.
- **Parse-don't-validate at boundaries (`LEAKY_BOUNDARY`):** `soundbankManifest.ts` freezes validated bounds once at parse time, and `Cc0AcousticCatalog` indexes playable zones once at construction so note resolution performs zero repeated validation.

---

## 5. Frozen Package & Adapter Contracts

### 5.1 Phase 1: Pure Manifest Zone Bounds & Multi-Velocity Catalog

#### A. Optional Zone Bounds (`web/src/playback/core/soundbankManifest.ts`)

Extend `SoundbankManifestAsset` with four optional readonly bounds while preserving backward compatibility with sparse manifests and SoundFont packs:

```ts
export interface SoundbankManifestAsset {
  readonly id: string;
  readonly path: string;
  readonly bytes: number;
  readonly format?: SoundbankAssetFormat;
  readonly mime?: string;
  readonly sha256?: string;
  readonly family?: string;
  readonly rootMidi?: number;
  readonly minVelocity?: number;
  readonly maxVelocity?: number;
  readonly minMidi?: number;
  readonly maxMidi?: number;
  readonly sampleRate?: number;
  readonly loop?: boolean;
  readonly loopStartSample?: number;
  readonly loopEndSample?: number;
}
```

- **Shared optional integer helper:** Extract `readOptionalInt(obj, key, min, max, label)` and reuse it for `rootMidi`, `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi`, `loopStartSample`, and `loopEndSample` to keep file size near `360` LOC.
- **Validation rules:** Reject floats, negatives, values above `127`, or non-numbers with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`. Reject inverted pairs (`minVelocity > maxVelocity` or `minMidi > maxMidi`). Allow single-sided bounds and preserve only supplied fields on the frozen asset object.
- **Root pitch independence:** Keep `rootMidi` optional and independent of `[minMidi, maxMidi]` in the manifest schema. Keep every error string free of `purity.test.ts` forbidden tokens (`window`, `performance`, `document`, `editor`, `engraver`, `fetch(`).

#### B. Pure Multi-Zone Catalog (`web/src/playback/core/cc0AcousticCatalog.ts`)

```ts
export const CC0_MIN_PLAYBACK_RATE = 0.25;
export const CC0_MAX_PLAYBACK_RATE = 4.0;

export interface Cc0AcousticZone {
  readonly asset: SoundbankManifestAsset;
  readonly family: StudioBankFamily;
  readonly rootMidi: number;
  readonly minMidi: number;
  readonly maxMidi: number;
  readonly minVelocity: number;
  readonly maxVelocity: number;
  readonly manifestIndex: number;
}

export interface Cc0AcousticZoneMatch {
  readonly family: StudioBankFamily;
  readonly zone: Cc0AcousticZone;
  readonly asset: SoundbankManifestAsset;
  readonly playbackRate: number;
}

export function normalizeCc0Family(raw: string): StudioBankFamily | undefined;
export function buildCc0AcousticCatalog(manifest: SoundbankManifest): Cc0AcousticCatalog;

export class Cc0AcousticCatalog {
  readonly packId: string;
  readonly license: string;
  static fromManifest(manifest: SoundbankManifest): Cc0AcousticCatalog;
  families(): readonly StudioBankFamily[];
  hasFamily(family: StudioBankFamily): boolean;
  zonesForFamily(family: StudioBankFamily): readonly Cc0AcousticZone[];
  resolve(
    instrument: InstrumentKind | StudioBankFamily,
    midiPitch: number,
    velocity: number
  ): Cc0AcousticZoneMatch | undefined;
  requiredAssetsFor(events: readonly TimedEvent[]): readonly SoundbankManifestAsset[];
}
```

- **Strict manifest indexing:** Require `manifest.engineId === "cc0-acoustic"` and at least `1` playable zone (`family` maps to a canonical `StudioBankFamily` and `rootMidi` is defined), otherwise throw `ErrInvalidPlaybackPlan`. Ignore unrecognized metadata assets.
- **Canonical family aliases:** Normalize case-insensitively across `choir` (`vocal`, `vocals`, `voice`, `voices`), `strings` (`string`), `brass`, `woodwinds` (`woodwind`), `piano`, `organ`, and `percussion`. Never substitute one family for another when missing; return `undefined` so the adapter falls back synchronously.
- **Pitch, velocity, and rate rules:** Return `undefined` for non-finite or out-of-range MIDI pitches (`< 0` or `> 127`). Clamp velocity to `[0, 127]` (non-finite to `0`), default omitted bounds to `0` and `127`, and clamp `2^((midiPitch - rootMidi) / 12)` strictly to `[0.25, 4.0]`.

| Rank | Tie-Break Key | Selection Rule (Ascending) |
| :---: | :--- | :--- |
| **1** | Pitch-range distance | `0` when inside `[minMidi, maxMidi]`, else distance to nearest bound |
| **2** | Velocity-range distance | `0` when inside `[minVelocity, maxVelocity]`, else distance to nearest bound |
| **3** | Root pitch distance | Absolute semitone distance from target pitch to `rootMidi` |
| **4** | Velocity midpoint distance | Distance from clamped velocity to `(minVelocity + maxVelocity) / 2` |
| **5** | Range specificity | Smaller `(maxMidi - minMidi) + (maxVelocity - minVelocity)` wins |
| **6** | Root pitch, then manifest index | Lower `rootMidi`, then earlier `manifestIndex` guarantees determinism |

- **Deduplicated asset planning:** `requiredAssetsFor(events)` matches each event by attack `velocity`, skips unresolved events without throwing, deduplicates by `asset.id`, and returns assets in ascending `manifestIndex` order.

---

### 5.2 Phase 2: Lazy Acoustic Engine Adapter (`web/src/playback/adapters/cc0AcousticEngine.ts`)

```ts
export const DEFAULT_CC0_MANIFEST_PATH = "cc0/manifest.json";

export interface Cc0AcousticEngineDeps {
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly audioSession: WebAudioSessionAdapter;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly manifestPath?: string;
  readonly releaseFadeSec?: number;
  readonly maxConcurrentLoads?: number;
  readonly decodeAudioData?: (ctx: AudioContext, buffer: ArrayBuffer) => Promise<AudioBuffer>;
}

export class Cc0AcousticEngine implements SoundEnginePlugin, VoiceRendererPort {
  readonly id = "cc0-acoustic" as const;
  constructor(deps: Cc0AcousticEngineDeps);
  activate(options: SoundEnginePluginActivateOptions): Promise<SoundEnginePluginActivateResult>;
  getVoiceRenderer(): VoiceRendererPort;
  deactivate(releaseFadeSec: number): void;
  dispose(): void;
  scheduleNote(cmd: ScheduledNoteCommand): void;
  cancelVoicesFrom(audioStartSec: number): void;
  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void;
  stopAll(fadeOutSec: number): void;
  activeVoiceCount(): number;
}
```

#### A. Two-Stage Activation, Decoding & Failure Semantics

- **Stage 1 (manifest verification):** If no catalog is cached, load `manifestPath` via `soundbankLoader.loadManifest` passing `signal`, `engineId: "cc0-acoustic"`, and `onProgress`. Map loader failures via `mapLoaderFailureToFallbackReason`, returning `cancelled` when `signal.aborted`. Validate through `Cc0AcousticCatalog.fromManifest` and return `invalid-manifest` if schema or engine ID fails.
- **Stage 2 (score-driven zone prefetch):** Clear the session failure set (`failedZones`) on each activation. Resolve missing assets via `catalog.requiredAssetsFor(options.events ?? [])`. If `0` assets are missing, mark the engine active and return `{ ok: true }` with `0` asset fetches and `0` audio context lookups.
- **Missing audio context fast-fail:** When `>= 1` zone requires decoding, inspect `audioSession.getAudioContext()` before fetching any audio. If `null` or `"closed"`, return `{ ok: false, reason: "activation-failed", detail }` immediately.
- **Bounded concurrency, single-flight decode & monotonic progress:** Fetch and decode missing zones with concurrency `<= 4`. Deduplicate concurrent per-asset fetch-and-decode calls using a ref-counted `AbortController` map, always clone `buffer.slice(0)` before `decodeAudioData` (supporting both Promise and legacy callback signatures), and emit monotonic aggregated `onProgress` events carrying `engineId: "cc0-acoustic"`.
- **Partial vs. total failure policy:** Succeed if at least `1` required zone is decoded (isolating failed zones to synchronous per-note fallback). Return a typed failure only when manifest loading fails, `signal` aborts (`cancelled`), the engine is disposed (`disposed`), or `0` required zones decode.

#### B. Per-Note DSP Graph, Hairpins & Lifecycle Teardown

- **Signal chain and mix-bus routing:** Connect `AudioBufferSourceNode` -> low-pass `BiquadFilterNode` -> envelope `GainNode` -> destination bus, allocating the envelope `GainNode` last so existing gain-node ordering invariants hold. Resolve `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument` and route vocal parts to `inputs.vocalInput`, non-vocal parts to `inputs.pianoInput`, or `mixBus.getMasterNode()` when no part bus exists.
- **Calibrated gain and brightness hairpins:** Compute `startGain` and `endGain` using `velocityToMusicalGain(vel, 0.9)`. Compute base filter cutoff from `TimbreProfileVO` (when `cmd.timbre` is present) or the family's `StudioExpressionProfile` midpoint adjusted for pitch, scale start and end cutoffs by `velocityToBrightnessScale` clamped to `[200, 18000]` Hz, and schedule `linearRampToValueAtTime` whenever start and end cutoffs differ by more than `1` Hz. Attach optional vibrato LFO only when timbre metadata enables it.
- **Sample-rate-aware loops:** Convert `loopStartSample` and `loopEndSample` using `asset.sampleRate ?? audioBuffer.sampleRate`, clamp to `[0, audioBuffer.duration]`, and enable looping only when `asset.loop === true` and loop end exceeds loop start.
- **Synchronous fallback and background warmup:** `scheduleNote()` never awaits promises. If inactive, missing from catalog, or not yet decoded, it delegates immediately to `fallbackVoice.scheduleNote(cmd)`. When active with an undecoded zone not in `failedZones`, it triggers one background fetch-and-decode fenced by a deactivation `AbortController`.
- **Idempotent teardown and ownership:** Stop and replace duplicate `voiceId` entries safely, guard every `stop()` and `disconnect()` with boolean flags, and forward `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` to `fallbackVoice`. `deactivate()` stops voices and aborts background warmups while retaining `catalog` and decoded buffers; `dispose()` aborts all work, disconnects voices, clears local caches, and never disposes shared collaborators.

---

### 5.3 Phase 3: Lazy Registration, Rollup Chunk Split & Guardrail Update

#### A. Lazy Dynamic Loader (`web/src/playback/adapters/soundEngineRegistry.ts`)

```ts
export interface LazyCc0AcousticEngineLoaderDeps {
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly audioSession: WebAudioSessionAdapter;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly manifestPath?: string;
  readonly releaseFadeSec?: number;
}

export function createLazyCc0AcousticEngineLoader(
  deps: LazyCc0AcousticEngineLoaderDeps
): SoundEngineLoader;
```

Implement `createLazyCc0AcousticEngineLoader` strictly via dynamic `await import("./cc0AcousticEngine")` with zero static imports of `cc0AcousticEngine` or `cc0AcousticCatalog`. Keep `soundEngineRegistry.ts` at `<= 500` LOC.

#### B. Runtime Wiring, Barrel & Bundler (`liveRuntime.ts`, `index.ts`, `web/vite.config.ts`)

- **Live runtime registration (`liveRuntime.ts`):** Register `"cc0-acoustic"` via `createLazyCc0AcousticEngineLoader({ soundbankLoader, audioSession, mixBus, fallbackVoice: hybridVoice, releaseFadeSec: config.releaseFadeSec })` inside `createLiveWebAudioPlayerCore` **before** `options?.registerSoundEngines?.(...)` so tests and hosts can still override it.
- **Public barrel (`index.ts`):** Re-export `Cc0AcousticCatalog`, `buildCc0AcousticCatalog`, `normalizeCc0Family`, `CC0_MIN_PLAYBACK_RATE`, `CC0_MAX_PLAYBACK_RATE`, `Cc0AcousticEngine`, `DEFAULT_CC0_MANIFEST_PATH`, `createLazyCc0AcousticEngineLoader`, and their types. Verified zero production modules import `web/src/playback/index.ts`.
- **Rollup chunk split (`web/vite.config.ts`):** Add `CC0_ACOUSTIC_RE = /\/src\/playback\/(core\/cc0AcousticCatalog|adapters\/cc0AcousticEngine)(\.|$)/` returning `"cc0-acoustic"` **before** `if (id.includes("/src/playback/")) return "playback";` inside `classifyManualChunk`.
- **Epic 2 guardrail update (`soundEngineRegistryAndLoader.test.ts`):** Narrow the static non-test filename check to forbid only `soundfont` filenames, and add static source assertions proving `liveRuntime.ts` and `soundEngineRegistry.ts` contain zero static imports of `cc0AcousticEngine` or `cc0AcousticCatalog`.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 3 |
| :--- | :--- |
| **Config via Environment (12-Factor III)** | Remote manifest and audio URLs resolve strictly via `SoundbankLoaderPort` and `VITE_SOUNDBANK_BASE_URL` |
| **Backing Assets & Isolation (12-Factor IV)** | Zero binary audio committed; Cache API and remote CDN stay behind narrow ports |
| **Pure Core vs. Impure Shell** | Zero browser, DOM, or Web Audio tokens in `soundbankManifest.ts` and `cc0AcousticCatalog.ts` |
| **Disposability (12-Factor IX)** | Terminal `dispose()` aborts active work, disconnects nodes, and leaves shared collaborators intact |
| **Fault-Isolated Degradation** | Missing zones, decode errors, HTTP `503`, and offline state degrade synchronously to built-in audio |
| **12-Factor Agent Determinism** | Single bounded domain, frozen contracts, and machine-checkable Vitest, build, and oracle gates |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Cold Boot I/O** | `0` fetches, `0` cache opens, `0` AudioContext calls | Zero upfront network or cache access |
| **Entry Bundle (`index-*.js`)** | `0 B` delta | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Lazy Acoustic Chunk** | Dedicated `cc0-acoustic-*.js` emitted by Vite | Zero static acoustic code in `index-*.js` or `playback-*.js` |
| **Pure Core File Cap** | `soundbankManifest ~360`, `cc0AcousticCatalog ~220` | `<= 500` LOC each, `0` forbidden tokens |
| **Editor Ports & `main.ts`** | `15` interfaces, untouched `main.ts` | Exact `15` interfaces, `0` eager adapter refs |

### Mandatory Stage 6 Verification Gates

1. **Go Core & TypeScript Gates:** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run typecheck` exit `0`.
2. **Unit & Purity Suites:** `npm --prefix web run test` passes `cc0AcousticCatalog.test.ts`, `cc0AcousticEngine.test.ts`, `soundbankManifest.test.ts`, `soundEngineRegistryAndLoader.test.ts`, `purity.test.ts`, and all existing suites with zero regressions.
3. **Production Build & Dedicated Chunk:** `npm --prefix web run build` emits `>= 4` JS chunks including `web/dist/assets/cc0-acoustic-*.js`, with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped.
4. **Ontology & Charter Proof:** `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics), zero edits touch Forbidden or Protected paths, and zero non-test files match `*soundfont*`.
5. **Goal Oracle Lift:** `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` on Checks 1, 2, 3, 4 (`check:cc0-acoustic-engine-adapter`), and 7 (`>= 5/8`, `BIZWF_ORACLE_METRIC >= 62.50`).

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B separation (`AGENTS.md` Section 1):** Pure Go core (`pkg/core`), Verovio engraving, and musical AST semantics remain untouched; all acoustic sampling logic lives inside `web/src/playback/`.
- **Cache-busting rule (`AGENTS.md` Section 1):** Vite hashes the isolated `cc0-acoustic-*.js` chunk automatically, while remote audio assets resolve through `SoundbankLoaderPort` and validated `resolveSoundbankAssetUrl` paths.
- **Ontology boundaries (`docs/ontology.cue`):** `web_playback` stays strictly within `allowed_imports: ["web_contracts"]` with zero schema edits required.
- **Clean spec conventions (`AGENTS.md` Section 2):** All specs reside under `docs/epics/cc0-acoustic-sound-engine-adapter/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.
