# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`soundfont-sf2-sf3-engine-and-local-drop`)

> **Epic:** `soundfont-sf2-sf3-engine-and-local-drop` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 4 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [soundfont-sf2-sf3-engine]` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails (see Section 8).

---

## In Three Sentences

Today selecting the SoundFont engine falls back immediately because no binary parser, browser storage adapter, or SoundFont player exists yet. This architecture introduces a pure binary parser and instrument catalog, a three-tier local file store, and a lazy SoundFont player isolated in its own download chunk. Musicians keep instant offline startup with zero upfront network or storage work, play hosted packs or personal files with full expressive hairpins, and degrade smoothly whenever a file is invalid or the network drops.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain** | Single domain `soundfont-sf2-sf3-engine` across 3 ordered phases |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`227` files, `0` diagnostics) |
| **Lazy Chunk Isolation** | Dedicated `soundfont-*.js` Rollup chunk split before `/src/playback/` |
| **Binary & GM Core** | Pure SF2 PCM and SF3 Vorbis parser plus four-step GM cascade |
| **Local Browser Store** | Pre-persist validation across IndexedDB, isolated Cache API, memory |
| **Goal Oracle Exit** | Lift `goal-pluggable-soundbanks-oracle.sh` from `5/8` (`62.50%`) to `6/8` (`75.00%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choirmaster Raka as he rehearses a `16`-bar SATB and piano score offline, switches to the hosted SoundFont pack, drops a personal `24 MB` choir bank, and recovers cleanly from a corrupt file:

1. **Instant offline cold boot:** Raka opens the score. The live playback runtime boots in `fast-offline` mode with `0` network fetches, `0` IndexedDB or Cache API opens, `0` audio context calls, and `0 B` added to `index-*.js`.
2. **Switch to the hosted SoundFont pack:** Raka activates `soundfont`. The registry dynamically loads the isolated `soundfont-*.js` chunk, checks local storage first, then fetches `soundfont/manifest.json` and the preferred compressed SF3 pack with monotonic progress from `0%` to `100%`.
3. **Drop a personal choir SoundFont:** Raka drops a `24 MB` personal SF2 file onto the player. The local store sanitizes the filename, validates the binary before writing to IndexedDB with zero server upload, stops old notes cleanly, and triggers a generation-fenced hot-swap.
4. **Play expressive hairpins across instruments:** As voices swell from `pp` (velocity `34`) to `ff` (velocity `114`), each note converts its one-based score program to a zero-based bank preset. Exponential gain and low-pass brightness ramp smoothly through the shared part mix bus.
5. **Survive corrupt drops, clearing, and HTTP 503:** A corrupt drop is rejected before storage writes so the working bank keeps playing uninterrupted. Clearing the local file reverts cleanly to the hosted pack, or degrades to `fast-offline` with zero unhandled errors if the host returns HTTP `503`.

### Non-Negotiable Architectural Invariants

- **Zero cold-boot I/O and isolated chunk:** Constructing the live player invokes `0` fetches, `0` IndexedDB or Cache API reads, and `0` audio context allocations. Cold-boot runtime files (`main.ts`, `liveRuntime.ts`, `soundEngineRegistry.ts`, and `webAudioPlayer.ts`) must contain zero static SoundFont imports.
- **Frozen upstream and editor boundaries:** Never modify `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**` (`ports.ts` stays at `15` interfaces), `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, or goal scripts.
- **Import firewall (`docs/ontology.cue`):** Every playback source file may import only from `web/src/contracts/**` and sibling files inside `web/src/playback/**`.
- **Zero cross-chunk coupling:** SoundFont modules must never import `cc0AcousticCatalog.ts` or `cc0AcousticEngine.ts`, keeping the `soundfont` and `cc0-acoustic` chunks strictly independent.
- **Core purity ceiling (`purity.test.ts`):** Both `soundfontParser.ts` and `soundfontCatalog.ts` must remain `<= 500` LOC with zero forbidden browser, DOM, Web Audio, or network tokens even inside error strings.
- **Audio-thread synchrony and non-owning teardown:** Note scheduling never awaits promises or detaches shared buffers, and engine disposal never disposes shared container collaborators (`soundbankLoader`, `localStore`, `audioSession`, `mixBus`, or `fallbackVoice`).

---

## 2. C4 Level 1 — System Context

In Vertical Epic 4, `jiwa` connects its four-mode engine registry and cache-backed loader to a lazy SoundFont engine supporting both hosted packs and private browser-local drops. This advances the goal oracle to `6/8` (`75.00%`) without modifying Go core, engraving, or editor UI.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Raka (Choirmaster)** | End User | Boots offline, plays hosted packs, drops personal banks privately |
| **Budi (Score Arranger)** | End User | Writes `pp` to `ff` hairpins expecting accurate GM mapping |
| **Dian (UI Maintainer)** | Epic 5 Consumer | Binds switcher and dropzone UI to `SoundEngineControlPort` |
| **jiwa-soundbanks Host** | External Static Host | Serves CORS `soundfont/manifest.json` and `.sf3` or `.sf2` packs |
| **Browser Platform** | Web Runtime | Provides IndexedDB, Cache API, dynamic `import()`, Web Audio |
| **Go WASM Core & Verovio** | Frozen Upstream | Emits immutable playback plans and `PartTimbrePlan`; untouched |
| **Vitest, Ontology & Oracle** | Verification Gate | Certifies parser, store, engine, purity, chunk split, `6/8` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domain

All runtime, bundler, and test changes live inside **one cohesive bounded domain** (`domains: [soundfont-sf2-sf3-engine]`) mapped onto the `web_playback` ontology domain plus one manual chunk rule in `web/vite.config.ts`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: true`, `1` bounded domain):** Although `state_diagram_needed: true`, all new runtime code lives in one bounded domain (`soundfont-sf2-sf3-engine`, fewer than `2` domains). User-facing source resolution, local hot-swap, and fallback lifecycles are captured in [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw), while internal reducer and decode transitions belong to Stage 5 TRD-II (`05a`), so `04a-state-handoff.excalidraw` is intentionally omitted.

### Why One Bounded Domain (`soundfont-sf2-sf3-engine`)

- **Guardrail atomicity:** Replacing the temporary SoundFont filename ban in `soundEngineRegistryAndLoader.test.ts` with cold-boot static-import guards requires the parser, local store, engine, and chunk split to ship in one CI-green PR.
- **Tight binary-to-adapter coupling:** Per-sample SF3 byte slicing, generator override inheritance, and zone prefetching couple Phase 1 binary types directly to Phase 2 decoding and Phase 3 hot-swap wiring.
- **Ordered internal checkpoints:** Executing three sequential phases inside one domain avoids multi-wave merge churn while giving Stage 5 Tech Lead and SWE clean unit boundaries.

### Bounded Domain Ownership & Internal Execution Phases

| Internal Phase | Exclusive Write Paths | Key Deliverable |
| :--- | :--- | :--- |
| **Phase 1: Binary Parser & GM Core** | `core/soundfontParser.ts`, `core/soundfontCatalog.ts`, `core/__tests__/soundfontParser.test.ts` | Pure SF2/SF3 RIFF parser, bounds guards, GM catalog |
| **Phase 2: Local Store & SF Engine** | `adapters/soundfontLocalStore.ts`, `adapters/soundfontEngine.ts`, `adapters/__tests__/soundfontEngine.test.ts` | Tiered local store, lazy plugin, DSP hairpins, fallback |
| **Phase 3: Control Port & Chunk Split** | `ports.ts`, `core/soundEngineMachine.ts`, `adapters/soundEngineRegistry.ts`, `webAudioPlayer.ts`, `liveRuntime.ts`, `index.ts`, `web/vite.config.ts`, guardrail test updates | Control port (7 keys), `forceReload`, lazy seam, chunk split |

All playback paths above are relative to `web/src/playback/`.

**Read-Only Dependencies:** `web/src/contracts/playback.ts`, `web/src/playback/config.ts`, `web/src/playback/core/{errors,soundbankManifest,studioBankCatalog,studioExpression,timbrePresets}.ts`, `web/src/playback/adapters/{lazySoundbankLoader,partMixBus,webAudioSession,hybridVoiceRenderer,synthFallbackVoice}.ts`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes cleanly (`227` checked files, `0` diagnostics). Every new playback module belongs to `web_playback` and imports only from `web_contracts` or sibling files inside `web/src/playback/**`.

| Ontology Domain | Declared `allowed_imports` | Epic 4 Compliance |
| :--- | :--- | :--- |
| **`web_playback`** | `["web_contracts"]` | Hosts SoundFont parser, catalog, local store, engine, wiring |
| **`web_contracts`** | `[]` | Untouched — `TimedEvent`, `InstrumentKind`, `PartTimbrePlan` frozen |
| **`web_core_client`** | `["web_contracts"]` | Untouched — zero cross-domain asset cache imports |
| **`web_editor`, `web_engraver`** | `["web_contracts"]` | Untouched — `editor/domain/ports.ts` stays at `15` interfaces |
| **`pkg/core/*`** | Pure Go stdlib | Untouched — zero AST, rational-beat, CLI, or WASM changes |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** RIFF binary parsing, DoS caps, GM program mapping, six-key zone ranking, rate clamping, and expression math stay pure inside `core/`. IndexedDB, Cache API, remote loading, `decodeAudioData`, and Web Audio node creation stay inside `adapters/`.
- **Cognitive complexity ceilings:** Keep `soundfontParser.ts` near `300` LOC and `soundfontCatalog.ts` near `200` LOC (both `<= 500` LOC enforced by `purity.test.ts`). Keep `soundfontLocalStore.ts`, `soundfontEngine.ts`, and `soundEngineRegistry.ts` (currently `492` LOC — trim boilerplate so additions stay `<= 500` LOC) concise with flat guard clauses and functions `<= 50` LOC.
- **Consumer-owned ports (`ISP <= 4`):** Define a narrow 4-method `LocalSoundFontStorePort` inside type-only `web/src/playback/ports.ts` so `WebAudioPlayer` and `liveRuntime.ts` interact with local storage strictly through a lazy port with zero static imports of adapter code.
- **Parse-don't-validate at boundaries (`LEAKY_BOUNDARY`):** `parseSoundFont` validates structure, strides, indices, and SF3 `OggS` magic once into an immutable `ParsedSoundFont` value object, and `SoundfontLocalStore` runs it on a cloned buffer before touching browser storage.

---

## 5. Frozen Package & Adapter Contracts

### 5.1 Phase 1: Pure SF2/SF3 Binary Parser & GM Catalog

#### A. Pure RIFF/sfbk Parser (`web/src/playback/core/soundfontParser.ts`)

```ts
export const MAX_SOUNDFONT_BYTES = 128 * 1024 * 1024; // 134,217,728 B
export const MAX_RIFF_DEPTH = 4;
export const MAX_RIFF_CHUNKS = 256;
export const MAX_SF_PRESETS = 2048;
export const MAX_SF_INSTRUMENTS = 4096;
export const MAX_SF_BAGS = 65536;
export const MAX_SF_GENERATORS = 262144;
export const MAX_SF_SAMPLES = 16384;

export type SoundFontFormat = "sf2" | "sf3";

export interface SoundFontSampleHeader {
  readonly index: number;
  readonly name: string;
  readonly start: number;
  readonly end: number;
  readonly startLoop: number;
  readonly endLoop: number;
  readonly sampleRate: number;
  readonly originalPitch: number;
  readonly pitchCorrection: number;
  readonly sampleType: number;
  readonly isCompressed: boolean; // (sampleType & 0x10) !== 0
}

export interface SoundFontZone {
  readonly zoneIndex: number;
  readonly sampleIndex: number;
  readonly minKey: number;
  readonly maxKey: number;
  readonly minVelocity: number;
  readonly maxVelocity: number;
  readonly rootKey: number;
  readonly coarseTune: number;
  readonly fineTune: number;
  readonly sampleModes: number;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly startLoopOffset: number;
  readonly endLoopOffset: number;
}

export interface SoundFontPreset {
  readonly name: string;
  readonly preset: number; // 0..127
  readonly bank: number;   // 0..128 (128 = percussion)
  readonly zones: readonly SoundFontZone[];
}

export interface ParsedSoundFont {
  readonly format: SoundFontFormat;
  readonly name: string;
  readonly versionMajor: number;
  readonly versionMinor: number;
  readonly byteLength: number;
  readonly smplBytes: Uint8Array; // zero-copy view of sdta/smpl
  readonly samples: readonly SoundFontSampleHeader[];
  readonly presets: readonly SoundFontPreset[];
}

export function parseSoundFont(
  input: ArrayBuffer | Uint8Array,
  options?: { readonly maxBytes?: number }
): ParsedSoundFont;
```

- **Strict RIFF and DoS guards:** Reject empty, `< 12` byte, non-`RIFF`/`sfbk`, oversized (`> maxBytes`, default `128 MiB`), zero-advance, duplicate-chunk, or overly nested containers (`depth > 4`, `chunks > 256`) with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`. Never throw uncaught `RangeError`.
- **Exact table strides and monotonicity:** Enforce terminal sentinels and exact record strides (`phdr` `38`, `pbag`/`pgen`/`ibag`/`igen` `4`, `inst` `22`, `shdr` `46` bytes) plus monotonic bag and generator indices and the count ceilings above. Ignore optional `sm24` safely and skip ROM samples (`(sampleType & 0x8000) !== 0`).
- **Hybrid SF2 and SF3 dispatch:** Classify the bank as `"sf3"` when `versionMajor >= 3` or any playable sample has `(sampleType & 0x10) !== 0`, else `"sf2"`. Validate per-sample bounds according to `isCompressed`:

| Format | Sample Flag | Bounds & Validation Rule | Loop Offset Rule |
| :--- | :--- | :--- | :--- |
| **SF2 (PCM)** | `(type & 0x10) === 0` | 16-bit frame indices (`* 2` bytes) plus offsets | Absolute frames; subtract effective start |
| **SF3 (Vorbis)** | `(type & 0x10) !== 0` | Byte slice inside `smpl` starting with `OggS` | Relative frames from sample start; clamp later |

- **Generators and inheritance:** Support SF2.01 generators `0..3` (fine offsets), `4/12/45/50` (coarse offsets `* 32768`), `41` (instrument), `43` (key range), `44` (velocity range), `51` (coarse tune), `52` (fine tune), `53` (sample ID), `54` (sample modes), and `58` (overriding root key). Apply bag `0` global-zone inheritance, intersect key and velocity ranges across preset and instrument layers, and sum preset plus instrument tuning offsets.

#### B. Pure GM Catalog & Expression Math (`web/src/playback/core/soundfontCatalog.ts`)

```ts
export const SOUNDFONT_MIN_PLAYBACK_RATE = 0.25;
export const SOUNDFONT_MAX_PLAYBACK_RATE = 4.0;

export interface SoundFontZoneMatch {
  readonly preset: SoundFontPreset;
  readonly zone: SoundFontZone;
  readonly sample: SoundFontSampleHeader;
  readonly playbackRate: number;
  readonly effectiveStart: number;
  readonly effectiveEnd: number;
  readonly loopEnabled: boolean;
  readonly loopStartFrame: number;
  readonly loopEndFrame: number;
}

export interface SoundFontNoteExpression {
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly gainFloor: number;
  readonly startGain: number;
  readonly endGain: number;
  readonly lpfQ: number;
  readonly startCutoffHz: number;
  readonly endCutoffHz: number;
  readonly shouldRampFilter: boolean;
  readonly vibrato: { readonly enabled: boolean; readonly rateHz: number; readonly depthCents: number } | null;
}

export class SoundfontCatalog {
  readonly format: SoundFontFormat;
  readonly name: string;
  readonly presetCount: number;
  static fromParsed(parsed: ParsedSoundFont): SoundfontCatalog;
  resolve(
    instrument: InstrumentKind,
    midiPitch: number,
    velocity: number,
    midiProgram?: number
  ): SoundFontZoneMatch | undefined;
  requiredSampleIndicesFor(
    events: readonly TimedEvent[],
    partTimbres?: readonly PartTimbrePlan[]
  ): readonly number[];
}

export function computeSoundFontNoteExpression(
  instrument: InstrumentKind,
  midiPitch: number,
  velocity: number,
  endVelocity: number,
  durationSec: number,
  timbre?: PartTimbrePlan
): SoundFontNoteExpression;
```

- **One-based GM conversion and four-step cascade:** Convert one-based `PartTimbrePlan.midiProgram` (`1..128`) via `clampInt(midiProgram - 1, 0, 127)`. When absent, use canonical zero-based defaults (`piano: 0`, `organ: 19`, `strings: 48`, `vocal: 52`, `brass: 60`, `woodwind: 71`). Resolve melodic presets (excluding percussion `bank === 128`) in four deterministic steps:
  1. Exact `targetProgram` in `bank === 0` (else lowest melodic bank).
  2. Canonical `InstrumentKind` default in `bank === 0` (else lowest melodic bank).
  3. Nearest program distance inside the zero-based GM family range (`piano: 0..7`, `organ: 16..23`, `strings: 40..51`, `vocal: 52..55`, `brass: 56..63`, `woodwind: 64..79`).
  4. First playable melodic preset (`bank !== 128`) sorted by `(bank, preset)`, guaranteeing single-instrument user-dropped files always sound.
- **Six-key zone ranking and rate clamp:** Rank zones ascending by pitch-range distance, velocity-range distance, root-key distance, velocity midpoint distance, range span, and zone index. Resolve `rootKey` from `overridingRootKey` (`0..127`) else `originalPitch` (`255 -> 60`), fold out-of-range sample rates into playback rate, and clamp final rate strictly to `[0.25, 4.0]`.
- **Direct expression parity without `cc0` imports:** Compute gain and filter cutoffs directly from `studioExpression.ts` (`velocityToMusicalGain`, `velocityToBrightnessScale`, `StudioExpressionProfile`) and `timbrePresets.ts` (`TimbreProfileVO`). Never import `cc0AcousticCatalog.ts`.

---

### 5.2 Phase 2: Fault-Isolated Local Store & Lazy SoundFont Engine

#### A. Tiered Local SoundFont Store (`web/src/playback/adapters/soundfontLocalStore.ts`)

```ts
export const LOCAL_SOUNDFONT_DB_NAME = "jiwa-local-soundfont-v1";
export const LOCAL_SOUNDFONT_STORE_NAME = "soundfonts";
export const LOCAL_SOUNDFONT_CACHE_NAME = "jiwa-local-soundfont-v1";
export const LOCAL_SOUNDFONT_CACHE_URL = "https://jiwa.local/soundfont/active";

export interface SoundfontLocalStoreOptions {
  readonly maxBytes?: number;
  readonly indexedDB?: IDBFactory | null;
  readonly cacheStorage?: CacheStorage | null;
  readonly now?: () => number;
}

export class SoundfontLocalStore implements LocalSoundFontStorePort {
  constructor(options?: SoundfontLocalStoreOptions);
  save(buffer: ArrayBuffer, name: string): Promise<LocalSoundFontSaveResult>;
  load(): Promise<LocalSoundFontStoredBank | null>;
  getMetadata(): Promise<LocalSoundFontMetadata | null>;
  clear(): Promise<LocalSoundFontClearResult>;
}
```

- **Zero cold-boot I/O:** The constructor stores options and injected fakes only, performing zero `indexedDB.open()`, `caches.open()`, `fetch()`, or `globalThis` storage property reads until a method is invoked.
- **Filename hygiene and atomic pre-persist validation:** Strip path separators, ASCII control characters, and Unicode bidirectional override characters, capping filename length at `128` characters. Reject empty buffers (`empty-buffer`) and inputs above `128 MiB` (`size-limit-exceeded`), clone via `buffer.slice(0)`, and validate with `parseSoundFont` **before** writing so corrupt drops return `invalid-soundfont` without overwriting any valid stored bank.
- **Three-tier storage resilience:** Persist to IndexedDB first (closing the database connection immediately once each transaction settles), fall back to isolated Cache API (`jiwa-local-soundfont-v1` with percent-encoded metadata header so Unicode filenames never fail header validation), and degrade to in-memory storage (`storage: "memory"`) whenever both are absent or throw `SecurityError` or `QuotaExceededError`. Re-validate on `load()` and evict corrupted stored entries cleanly.

#### B. Lazy SoundFont Engine (`web/src/playback/adapters/soundfontEngine.ts`)

```ts
export const DEFAULT_SOUNDFONT_MANIFEST_PATH = "soundfont/manifest.json";

export interface SoundfontEngineDeps {
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly getLocalStore: () => Promise<LocalSoundFontStorePort>;
  readonly audioSession: WebAudioSessionAdapter;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly manifestPath?: string;
  readonly releaseFadeSec?: number;
  readonly decodeAudioData?: (ctx: AudioContext, buffer: ArrayBuffer) => Promise<AudioBuffer>;
}

export class SoundfontEngine implements SoundEnginePlugin, VoiceRendererPort {
  readonly id = "soundfont" as const;
  constructor(deps: SoundfontEngineDeps);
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

- **Strict local-over-remote precedence:** On `activate(options)`, query `getLocalStore()` and `load()` first (`sourceKey = local:<name>:<bytes>:<updatedAt>`), skipping all network calls when a valid local bank exists. Only when no local bank exists does the engine load `soundfont/manifest.json` (requiring `engineId === "soundfont"`), select the preferred `.sf3` asset (falling back to the first `.sf2` asset), and stream bytes via `SoundbankLoaderPort` with monotonic `0%..100%` progress.
- **Bank hot-swap and zero-detachment decoding:** Whenever `sourceKey` changes, stop active voices, clear the decoded buffer cache keyed by `(sourceKey, shdrIndex)`, and reset failed sample indices. Decode SF2 PCM synchronously via `ctx.createBuffer(1, frames, sampleRate)` (signed 16-bit LE divided by `32768`). Decode SF3 Vorbis strictly from an isolated copy (`smplBytes.slice(byteStart, byteEnd).buffer`) with single-flight per-sample deduplication so the shared bank buffer is never detached.
- **Unlock-safe prefetch and failure policy:** When `AudioContext` is unlocked (`ctx !== null && ctx.state !== "closed"`), prefetch required score zones (succeeding if `>= 1` required zone decodes; failing with a typed reason if `0` decode). When `AudioContext` is still `null`, activate cleanly after bank parse and warm zones in the background during `scheduleNote()` while delegating immediately to `fallbackVoice`. If `ctx.state === "closed"`, return `activation-failed`.
- **Per-note DSP graph and teardown:** Route every note through `AudioBufferSourceNode` -> low-pass `BiquadFilterNode` (linearly ramping cutoff when hairpin delta exceeds `1` Hz) -> envelope `GainNode` (allocated last) -> `WebAudioPartMixBusAdapter` (vocal or piano input, master fallback). Enable looping only for `sampleModes` `1` or `3` with clamped valid bounds. `deactivate()` stops voices and aborts background decodes while retaining parsed bank and buffers; `dispose()` aborts all work, disconnects voices, clears local caches, and leaves shared collaborators intact.

---

### 5.3 Phase 3: Control Port, Generation-Fenced Hot-Swap & Lazy Chunk Split

#### A. Type-Only Ports (`web/src/playback/ports.ts`)

Keep `web/src/playback/ports.ts` 100% type-only and `web/src/editor/domain/ports.ts` untouched at `15` interfaces. Add local SoundFont value types, a 4-method `LocalSoundFontStorePort`, optional `forceReload` on `SoundEngineRegistry.activate`, and three methods on `SoundEngineControlPort` (total `7` methods):

```ts
export type LocalSoundFontStorageTier = "indexeddb" | "cache" | "memory";
export type LocalSoundFontErrorReason =
  | "empty-buffer"
  | "size-limit-exceeded"
  | "invalid-soundfont"
  | "force-synth-locked"
  | "disposed"
  | "storage-error";

export interface LocalSoundFontMetadata {
  readonly name: string;
  readonly bytes: number;
  readonly format: "sf2" | "sf3";
  readonly presetCount: number;
  readonly updatedAt: number;
  readonly storage: LocalSoundFontStorageTier;
}

export interface LoadLocalSoundFontOptions {
  readonly activate?: boolean; // default true
}

export type LoadLocalSoundFontResult =
  | {
      readonly ok: true;
      readonly metadata: LocalSoundFontMetadata;
      readonly activation?: SoundEngineActivationResult;
    }
  | {
      readonly ok: false;
      readonly reason: LocalSoundFontErrorReason;
      readonly detail: string;
    };

export type ClearLocalSoundFontResult =
  | {
      readonly ok: true;
      readonly cleared: boolean;
      readonly activation?: SoundEngineActivationResult;
    }
  | {
      readonly ok: false;
      readonly reason: "disposed" | "storage-error";
      readonly detail: string;
    };

export interface SoundEngineActivateOptions {
  readonly forceReload?: boolean;
}

export type LocalSoundFontSaveResult =
  | { readonly ok: true; readonly metadata: LocalSoundFontMetadata }
  | { readonly ok: false; readonly reason: Exclude<LocalSoundFontErrorReason, "force-synth-locked" | "disposed">; readonly detail: string };

export interface LocalSoundFontStoredBank {
  readonly buffer: ArrayBuffer;
  readonly metadata: LocalSoundFontMetadata;
}

export type LocalSoundFontClearResult =
  | { readonly ok: true; readonly cleared: boolean }
  | { readonly ok: false; readonly reason: "storage-error"; readonly detail: string };

export interface LocalSoundFontStorePort {
  save(buffer: ArrayBuffer, name: string): Promise<LocalSoundFontSaveResult>;
  load(): Promise<LocalSoundFontStoredBank | null>;
  getMetadata(): Promise<LocalSoundFontMetadata | null>;
  clear(): Promise<LocalSoundFontClearResult>;
}

export interface SoundEngineRegistry {
  activate(
    id: SoundEngineId,
    events?: readonly TimedEvent[],
    options?: SoundEngineActivateOptions
  ): Promise<SoundEngineActivationResult>;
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
  loadLocalSoundFont(
    buffer: ArrayBuffer,
    name: string,
    options?: LoadLocalSoundFontOptions
  ): Promise<LoadLocalSoundFontResult>;
  clearLocalSoundFont(): Promise<ClearLocalSoundFontResult>;
  getLocalSoundFont(): LocalSoundFontMetadata | null;
}
```

#### B. Generation-Fenced Reload & Player Coordination

- **Pure state machine (`soundEngineMachine.ts`):** Add optional `readonly forceReload?: boolean` to `RequestActivation`. When `forceReload` is true for an already-ready engine, bypass the idempotent no-op by incrementing `generation`, setting `phase` to `"loading"`, and emitting `AbortPending`, `NotifyStatus`, and `InvokeLoader` so the cached plugin re-runs `activate()`.
- **Lazy registry (`soundEngineRegistry.ts`, `<= 500` LOC):** Forward `options?.forceReload` into `machine.dispatch`, and export `createLazySoundfontEngineLoader(deps)` strictly via dynamic `await import("./soundfontEngine")`.
- **Player behavior matrix (`webAudioPlayer.ts`):** Inject optional `loadLocalSoundFontStore?: () => Promise<LocalSoundFontStorePort>` in `WebAudioPlayerDeps` and cache `LocalSoundFontMetadata | null` synchronously so `getLocalSoundFont()` performs zero storage I/O:

| Player State | `loadLocalSoundFont(...)` | `clearLocalSoundFont()` |
| :--- | :--- | :--- |
| **Disposed** | Rejects `disposed` with zero I/O | Rejects `disposed` with zero I/O |
| **`forceSynth: true`** | Rejects `force-synth-locked`, no write | Clears storage, stays `fast-offline` |
| **`soundfont` active or loading** | Validates, saves, `forceReload: true` | Clears storage, `forceReload: true` |
| **Another engine active** | Validates, saves, activates unless `activate: false` | Clears storage, keeps active engine |

#### C. Runtime Wiring, Rollup Split & Guardrail Updates

- **Live runtime (`liveRuntime.ts`):** Create a single-flight memoized dynamic loader for `SoundfontLocalStore` (`await import("./adapters/soundfontLocalStore")`), pass it to `WebAudioPlayer` and `createLazySoundfontEngineLoader`, and register `"soundfont"` before `options?.registerSoundEngines` so test hooks can override it.
- **Public barrel (`index.ts`):** Re-export the new SoundFont core, local store, engine, and loader symbols cleanly (zero production files import `index.ts`).
- **Rollup chunk split (`web/vite.config.ts`):** Add `SOUNDFONT_RE = /\/src\/playback\/(core\/soundfont\w*|adapters\/soundfont\w*)(\.|$)/` returning `"soundfont"` strictly **before** `if (id.includes("/src/playback/")) return "playback";`.
- **Legacy test guardrail updates:** Update `soundEngineRegistryAndLoader.test.ts` to replace the temporary `*soundfont*` filename ban with cold-boot static-import assertions across `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, and `web/src/main.ts`, plus lazy `"soundfont"` registration tests. Update `soundbankManifest.test.ts` to expect `7` keys on `SoundEngineControlPort`.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 4 |
| :--- | :--- |
| **Config via Environment (12-Factor III)** | Hosted SoundFont URLs resolve strictly via `VITE_SOUNDBANK_BASE_URL` |
| **Backing Stores & Privacy (12-Factor IV)** | Zero audio binaries committed; user drops stay 100% client-side |
| **Pure Core vs. Impure Shell** | Zero browser, DOM, or Web Audio tokens in pure parser and catalog |
| **Disposability (12-Factor IX)** | Terminal `dispose()` aborts work, disconnects voices, preserves shared deps |
| **Fault-Isolated Degradation** | Corrupt files, quota errors, HTTP `503`, and offline degrade safely |
| **12-Factor Agent Determinism** | Single bounded domain, frozen contracts, and machine-checkable gates |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Cold Boot I/O** | `0` fetches, `0` storage opens, `0` AudioContext | Zero upfront network or storage work |
| **Entry Bundle (`index-*.js`)** | `0 B` delta | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Lazy SoundFont Chunk** | Dedicated `soundfont-*.js` emitted by Vite | Zero static SoundFont code in `playback-*.js` |
| **Pure Core File Cap** | `soundfontParser ~300`, `soundfontCatalog ~200` | `<= 500` LOC each, `0` forbidden tokens |
| **Security Size Cap** | `128 MiB` (`134,217,728` B) default limit | Strictly below `256 MiB` manifest ceiling |
| **Editor Ports & `main.ts`** | `15` interfaces, untouched `main.ts` | Exact `15` interfaces, `0` eager SoundFont refs |

### Mandatory Stage 6 Verification Gates

1. **Go Core & TypeScript Gates:** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run typecheck` exit `0`.
2. **Unit & Purity Suites:** `npm --prefix web run test` passes `soundfontParser.test.ts`, `soundfontEngine.test.ts`, `soundbankManifest.test.ts`, `soundEngineRegistryAndLoader.test.ts`, `purity.test.ts`, and all existing suites.
3. **Production Build & Dedicated Chunk:** `npm --prefix web run build` emits `>= 4` JS chunks including `web/dist/assets/soundfont-*.js`, with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped.
4. **Ontology & Charter Proof:** `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics) and zero edits touch Forbidden or Protected paths.
5. **Goal Oracle Lift:** `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` on Checks 1, 2, 3, 4, 5 (`check:soundfont-sf2-sf3-and-local-drop`), and 7 (`>= 6/8`, `BIZWF_ORACLE_METRIC >= 75.00`).

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B separation (`AGENTS.md` Section 1):** Pure Go core (`pkg/core`), Verovio engraving, and musical AST semantics remain untouched; all SoundFont parsing, local persistence, and audio rendering live inside `web/src/playback/`.
- **Cache-busting rule (`AGENTS.md` Section 1):** Vite hashes the isolated `soundfont-*.js` chunk automatically, while hosted packs resolve through `SoundbankLoaderPort` and validated `resolveSoundbankAssetUrl` paths.
- **Ontology boundaries (`docs/ontology.cue`):** `web_playback` stays strictly within `allowed_imports: ["web_contracts"]` with zero schema edits required.
- **Clean spec conventions (`AGENTS.md` Section 2):** All specs reside under `docs/epics/soundfont-sf2-sf3-engine-and-local-drop/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.
