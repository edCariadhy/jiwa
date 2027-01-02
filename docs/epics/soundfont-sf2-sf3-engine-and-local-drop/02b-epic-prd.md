# 02b. Epic PRD — `soundfont-sf2-sf3-engine-and-local-drop`

> **Epic:** `soundfont-sf2-sf3-engine-and-local-drop` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 4 of 5)
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`, human-approved goal charter)
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`
> **Planned Bounded Domain:** `soundfont-sf2-sf3-engine` (single cohesive playback domain across 3 ordered internal phases)
> **Research Council Roster:** Product Manager, Software Architect, SoundFont Binary & DSP Architect, Browser Storage & Plugin Lifecycle Architect, Bundle, Purity & Security Red-Team Auditor

---

## In Three Sentences

Today selecting the SoundFont engine falls back immediately because no parser, browser storage adapter, or SoundFont player exists yet. This epic adds a lazy-loaded SoundFont engine in its own download chunk that plays both hosted packs and personal SoundFont files saved right inside the browser with zero server uploads. Musicians keep instant offline startup, hear full dynamic hairpins on their favorite instruments, and fall back smoothly to built-in sound whenever a file is invalid or the network drops.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance soundbanks oracle from `5/8` (`62.50%`) to `6/8` (`75.00%`) |
| **Lazy Bundle Split** | Isolated `soundfont` Rollup chunk loaded on demand via dynamic import |
| **SoundFont Formats** | Pure binary parser for uncompressed SF2 and compressed SF3 banks |
| **Local File Drop** | Client-side validation with IndexedDB, Cache API, and memory fallback |
| **Expressive Audio** | Calibrated dynamic gain, brightness hairpins, and shared part mix bus |
| **Out of Scope** | Switcher buttons, file-drop UI, and Playwright browser tests (Epic 5) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epics 1 through 3 lifted the goal oracle to `5/8` (`62.50%`), leaving SoundFont playback as the final unimplemented engine before the user interface epic. Requesting the SoundFont engine still drops back immediately because three components are missing:

1. **No pure SoundFont parser or instrument mapper:** The playback core lacks a pure binary parser for SF2 and SF3 containers, strict bounds guards against hostile files, and a deterministic instrument mapper bridging score timbre programs to bank presets.
2. **No local file storage or player ingestion contract:** The sound engine control port does not expose local SoundFont load, clear, or inspection methods, and no fault-isolated browser store exists to validate and retain user files locally without server uploads.
3. **No lazy SoundFont adapter or bundle split:** Neither the engine registry nor live runtime registers the SoundFont engine via dynamic import, and the Vite bundler has no chunk rule isolating SoundFont code away from the core playback bundle.

### Concrete Worked Example (Rehearsing With Hosted and Personal SoundFonts)

1. **Instant offline startup:** Choirmaster "Raka" opens a four-part vocal and piano score. The app boots in fast offline mode with `0` network fetches, `0` storage reads, and `0` bytes added to the entry bundle.
2. **Switch to the hosted SoundFont pack:** Raka selects the SoundFont engine on a `16`-bar rehearsal score. The runtime downloads the isolated SoundFont chunk, fetches `soundfont/manifest.json` plus a `14`-instrument compressed SF3 pack with monotonic progress from `0%` to `100%`, and caches them for offline reuse.
3. **Drop a personal choir SoundFont:** Raka drops a `24 MB` personal SF2 file onto the player. The store validates the binary header and tables before saving locally in IndexedDB with zero server upload, stops old notes cleanly, and swaps immediately to the personal bank.
4. **Play expressive hairpins across instruments:** As voices swell from `pp` (velocity `34`) to `ff` (velocity `114`), each note maps cleanly from one-based score program numbers to zero-based bank presets. Gain and low-pass brightness ramp smoothly through the shared part mix bus while protecting master headroom.
5. **Handle corrupt files, clearing, and offline failures:** If Raka accidentally drops a corrupted file, validation rejects it before touching storage so the working bank keeps playing. Clearing the personal file reverts cleanly to the hosted pack, or falls back to fast offline mode with zero unhandled errors if the host returns HTTP `503`.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choirmaster ("Raka")** | Rehearsing with custom SoundFonts | Use personal SF2/SF3 banks privately without uploads | Client-side validation, IndexedDB persistence, instant hot-swap |
| **Score Arranger ("Budi")** | Writing nuanced multi-part scores | Accurate instrument mapping and audible hairpins | Exact GM mapping, exponential gain, and brightness ramps |
| **UI Maintainer ("Dian")** | Building Epic 5 switcher and dropzone | Simple zero-throw API for file drops and status | Typed control methods with automatic engine reload |

### North-Star Measurable Exit Criteria

1. **Pure SF2/SF3 Parser & GM Catalog:** Parse SF2 PCM and SF3 Vorbis containers safely, enforce security bounds against malformed files, and map General MIDI programs plus instrument families deterministically while staying under `500` lines per pure module.
2. **Fault-Isolated Local Store & Control Contract:** Validate user files before writing, persist via IndexedDB with Cache API and in-memory fallback, and expose zero-throw local ingestion methods on `SoundEngineControlPort` with zero cold-boot storage reads.
3. **Lazy SoundFont Engine & Chunk Isolation:** Register `"soundfont"` via dynamic import in an isolated `soundfont` Rollup chunk with zero cross-chunk coupling to `cc0-acoustic`, keeping the entry bundle within `160 KB` raw and `60 KB` gzipped.
4. **Deterministic Verification & Oracle Lift:** Pass dedicated parser and engine unit suites, replace the legacy SoundFont filename ban with cold-boot import guards, keep Go core green, and lift the goal oracle to `6/8` (`75.00%`).

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited the playback core, adapters, runtime wiring, bundler rules, static purity checks, existing test suites, and frozen goal oracle. Seven binding decisions resolve every technical and security trap before design and implementation.

### Decision 1: Pure RIFF/sfbk SF2 & SF3 Parser with Strict Security Bounds (`soundfontParser.ts`)

Untrusted user-dropped binaries are parsed directly in the browser, and every file in `web/src/playback/core/` must pass `purity.test.ts` (`<= 500` lines and zero forbidden browser or DOM tokens, even inside error strings).

- **Pure module split (`<= 500` lines each):** Split parsing into `web/src/playback/core/soundfontParser.ts` (container, bounds, and tables, ~300 lines) and zone selection plus expression math into `web/src/playback/core/soundfontCatalog.ts` (~200 lines). Neither file may contain forbidden tokens such as `window`, `document`, `performance`, or `editor` in code or error messages.
- **Strict RIFF container checks:** Require `RIFF` and `sfbk` signatures, minimum `12` bytes, and `8 + riffSize <= byteLength`. Advance every chunk by word-aligned `size + (size & 1)` with strict `nextOffset > offset` guards, max nesting depth `4`, max `256` chunks, and duplicate-chunk rejection.
- **Hard size and table caps:** Enforce a `128 MiB` default maximum size (`134,217,728` bytes, strictly below the `256 MiB` manifest ceiling) before copying or persisting. Require exact record strides with terminal sentinels (`phdr` `38`, `pbag`/`pgen`/`ibag`/`igen` `4`, `inst` `22`, `shdr` `46` bytes), monotonic bag and generator indices, and DoS caps (`2048` presets, `4096` instruments, `65,536` bags, `262,144` generators, `16,384` samples).
- **Exact SF2 vs. SF3 sample semantics:** Keep `sdta/smpl` as a zero-copy byte view and ignore optional `sm24` safely. Classify bank format as `"sf3"` when `ifil.major >= 3` or any sample has `(sfSampleType & 0x10) !== 0`, otherwise `"sf2"`, and dispatch decode per sample so hybrid banks work:

| Format | Sample Flag | Start & End Semantics | Loop Bound Semantics |
| :--- | :--- | :--- | :--- |
| **SF2 (PCM)** | `(type & 0x10) === 0` | 16-bit frame indices (`* 2` bytes) plus offset generators | Absolute frames; subtract effective start |
| **SF3 (Vorbis)** | `(type & 0x10) !== 0` | Byte offsets into `smpl` with `OggS` magic check | Relative frames from sample start; clamp to decoded length |

- **Generator subset and inheritance:** Parse standard SF2.01 generators (`0..3` fine offsets, `4/12/45/50` coarse offsets times `32768`, `41` instrument, `43` key range, `44` velocity range, `51` coarse tune, `52` fine tune, `53` sample ID, `54` sample modes, `58` overriding root key). Apply global-zone inheritance on bag `0`, skip ROM samples (`0x8000`), intersect key and velocity ranges across preset and instrument layers, and add preset plus instrument tuning offsets.

### Decision 2: One-Based GM Program Conversion, Family Cascade & Tuning (`soundfontCatalog.ts`)

Codebase inspection revealed a critical indexing mismatch: `PartTimbrePlan.midiProgram` in `jiwa` is **one-based (`1..128`)** (for example Grand Piano `1`, Pipe Organ `20`, Choir Aah `53`, French Horn `61`), whereas SF2 preset headers store **zero-based (`0..127`)** program numbers.

- **Exact program conversion:** Compute `targetProgram = clampInt(timbre.midiProgram - 1, 0, 127)` whenever timbre metadata is present; otherwise use the canonical zero-based default (`piano: 0`, `organ: 19`, `strings: 48`, `vocal: 52`, `brass: 60`, `woodwind: 71`).
- **Four-step preset cascade (excluding percussion `bank === 128`):**
  1. Exact match for `targetProgram` in `bank === 0` (else lowest melodic bank).
  2. Canonical `InstrumentKind` default program in `bank === 0` (else lowest melodic bank).
  3. Nearest program distance inside the zero-based GM family range (`piano: 0..7`, `organ: 16..23`, `strings: 40..51`, `vocal: 52..55`, `brass: 56..63`, `woodwind: 64..79`).
  4. First playable melodic preset (`bank !== 128`) sorted by bank then preset, ensuring single-instrument user-dropped files always sound.
- **Deterministic zone ranking and rate clamp:** Rank zones by pitch distance, velocity distance, root distance, velocity midpoint distance, range span, and zone index. Compute `rootKey` from `overridingRootKey` (`0..127`) falling back to `originalPitch` (mapping `255` to `60`), apply `coarseTune`, `fineTune`, and `pitchCorrection`, fold out-of-range sample rates into playback rate, and clamp final rate to `[0.25, 4.0]`.

### Decision 3: Fault-Isolated Local Persistence (`soundfontLocalStore.ts`)

Local SoundFont storage must never perform I/O on app startup, never upload user data, and never break in Node tests or quota-restricted browsers.

- **Zero cold-boot I/O:** The `SoundfontLocalStore` constructor stores configuration and optional test fakes only, with zero `indexedDB.open()`, `caches.open()`, `fetch()`, or global storage property reads until a method is invoked.
- **Atomic pre-persist validation:** Reject empty inputs (`empty-buffer`) and buffers over `128 MiB` (`size-limit-exceeded`). Sanitize filenames by stripping path separators, control characters, and bidirectional overrides, capping length at `128` characters. Clone the buffer defensively and run `parseSoundFont` **before** writing so invalid files return `invalid-soundfont` without corrupting any previously saved bank.
- **Three-tier storage fallback:**
  1. **IndexedDB primary:** Database `jiwa-local-soundfont-v1`, object store `soundfonts`, key `active`; close the connection immediately after each transaction settles.
  2. **Cache API secondary:** Dedicated cache `jiwa-local-soundfont-v1` (isolated from remote `jiwa-soundbanks-v1`) under synthetic URL `https://jiwa.local/soundfont/active`, storing percent-encoded JSON metadata in a response header so Unicode filenames never fail header encoding.
  3. **In-memory fallback:** Retain validated binary and metadata with `storage: "memory"` whenever IndexedDB and Cache API are absent or throw `SecurityError` or `QuotaExceededError`. Re-validate on load and evict corrupted stored entries cleanly.

### Decision 4: Local Ingestion Control Contract & Live Hot-Swap (`ports.ts`, `soundEngineMachine.ts`, `webAudioPlayer.ts`)

Auditing `SoundEngineActivationMachine` exposed a key lifecycle trap: activating an already-ready `"soundfont"` engine is currently an idempotent no-op, which would silently ignore newly dropped or cleared local files.

- **Extended control port (`web/src/playback/ports.ts`):** Keep `web/src/playback/ports.ts` strictly type-only and `web/src/editor/domain/ports.ts` untouched at `15` interfaces. Add three methods to `SoundEngineControlPort`:
  - `loadLocalSoundFont(buffer, name, options?)` returning a zero-throw discriminated result with `metadata` and optional `activation`.
  - `clearLocalSoundFont()` returning a zero-throw discriminated result with `cleared` and optional `activation`.
  - `getLocalSoundFont()` returning a synchronous cached `LocalSoundFontMetadata | null` snapshot so UI mounting triggers zero storage I/O.
- **Generation-fenced reload (`soundEngineMachine.ts` & `soundEngineRegistry.ts`):** Add an optional `forceReload?: boolean` flag on `RequestActivation` and an optional third `options` parameter on `SoundEngineRegistry.activate(id, events?, options?)` (preserving all existing 5 methods). When `forceReload` is true, the state machine increments `generation`, aborts pending work, and re-invokes `plugin.activate()` on the cached plugin instance.
- **Deterministic player behavior matrix:**
  - **Disposed player:** Reject cleanly with `disposed` and zero I/O; `getLocalSoundFont()` returns `null`.
  - **Force-synth lock (`forceSynth: true`):** `loadLocalSoundFont` returns `force-synth-locked` without writing storage or bypassing the lock; `clearLocalSoundFont` clears storage while remaining in `fast-offline`.
  - **SoundFont already active or loading:** Validated `loadLocalSoundFont` updates cached metadata and triggers a `forceReload: true` hot-swap (corrupt drops leave the playing bank untouched). `clearLocalSoundFont` clears storage and triggers `forceReload: true` to revert to the remote pack or fall back to `fast-offline`.
  - **Another engine active:** Validated `loadLocalSoundFont` saves locally, updates metadata, and activates `"soundfont"` by default (unless `activate: false` is passed). `clearLocalSoundFont` clears storage without changing the active engine.

### Decision 5: Lazy SoundFont Engine, Zero-Detachment Decode & Expressive DSP (`soundfontEngine.ts`)

The SoundFont engine must support both local and remote banks, decode SF2 and SF3 safely without detaching shared buffers, and match the dynamic loudness and brightness parity established in Epics 1 and 3.

- **Strict local-over-remote precedence:** On `activate(options)`, check the local store first (`local:<name>:<bytes>:<updatedAt>`). Only when no local bank exists does the engine fetch `soundfont/manifest.json` (overridable, validated as `engineId === "soundfont"`) and download the preferred `.sf3` asset (falling back to the first `.sf2` asset) via `SoundbankLoaderPort` with monotonic `0%..100%` progress.
- **Zero-detachment per-sample decoding:** Key decoded `AudioBuffer` entries by `(sourceKey, shdrIndex)`.
  - **SF2 PCM:** Convert signed 16-bit samples directly via `ctx.createBuffer(1, frames, sampleRate)` on demand (no `decodeAudioData`).
  - **SF3 Vorbis:** Never pass the shared SoundFont `ArrayBuffer` to `decodeAudioData`. Always extract an isolated slice (`smpl.slice(byteStart, byteEnd).buffer`) and deduplicate concurrent decodes single-flight per `shdrIndex`. Prefetch required score zones on an open `AudioContext` during activation; if `AudioContext` is not yet unlocked (`null`), activate cleanly and warm zones in the background during `scheduleNote()` while delegating immediately to `fallbackVoice`.
- **Dynamic gain, brightness hairpins & zero cross-chunk coupling:** Compute expression directly from `studioExpression.ts` (`velocityToMusicalGain`, `velocityToBrightnessScale`, `StudioExpressionProfile`) and `timbrePresets.ts` (`TimbreProfileVO`) — **never** importing `cc0AcousticCatalog.ts` so the `soundfont` chunk stays completely decoupled from `cc0-acoustic`.
- **Audio graph & teardown invariants:** Route every note through `AudioBufferSourceNode` -> low-pass `BiquadFilterNode` (ramping frequency on hairpins) -> envelope `GainNode` (allocated last) -> `WebAudioPartMixBusAdapter` (vocal or piano part input, master fallback). Apply SF2/SF3 looping only when `sampleModes` is `1` or `3` with valid bounds. `deactivate()` stops voices and background decodes while keeping parsed bank and buffers cached; `dispose()` aborts all work, disconnects voices, clears local caches, and leaves shared collaborators intact.

### Decision 6: Rollup Chunk Isolation, Lazy Injection & Test Guardrail Updates (`vite.config.ts`, `liveRuntime.ts`, Tests)

Codebase inspection confirmed zero production files import `web/src/playback/index.ts`, while two existing test files encode temporary pre-Epic-4 guards that must be updated cleanly.

- **Dedicated Rollup chunk (`web/vite.config.ts`):** Add `SOUNDFONT_RE` matching `core/soundfont*` and `adapters/soundfont*` returning `"soundfont"` strictly **before** the `/src/playback/` rule, keeping the parser, local store, and engine in one isolated lazy chunk.
- **Zero static cold-boot imports:** `liveRuntime.ts` creates a single-flight memoized dynamic importer for `SoundfontLocalStore` and registers `"soundfont"` via `createLazySoundfontEngineLoader` (`await import("./soundfontEngine")`) before `options?.registerSoundEngines` so test hooks can override it. Zero static `soundfont` imports appear in `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, or `web/src/main.ts`.
- **Existing test guardrail updates:**
  - In `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`, replace the temporary `*soundfont*` filename ban with static assertions proving zero static SoundFont imports in `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, and `web/src/main.ts`, and verify lazy `"soundfont"` registration and override behavior.
  - In `web/src/playback/core/__tests__/soundbankManifest.test.ts`, update `SoundEngineControlPort` key assertions from `4` to `7` keys (`loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont`).

### Decision 7: Single Cohesive Bounded Domain Across Three Ordered Phases

Although the destination document sketched two domains, the Research Council recommends executing Epic 4 as **one cohesive bounded domain** (`soundfont-sf2-sf3-engine`, matching Epic 3) across three ordered internal phases. Splitting parser and engine across parallel domains would prematurely break the existing filename guard in `soundEngineRegistryAndLoader.test.ts` and risk schema churn around SF3 byte slicing and generator overrides, whereas a single domain ships one atomic, CI-green PR advancing the oracle from `62.50%` to `75.00%`.

---

## 3. Business & User Lifecycle (State Model)

Two user-facing lifecycles govern this epic's behavior: **SoundFont Engine Source Resolution, Local Hot-Swap & Fallback** and **Local SoundFont Validation, Persistence & Per-Note Decoding**. Internal Web Audio node graphs, RIFF table offsets, and single-flight waiter maps belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Zero-I/O Cold Boot & Local-Over-Remote Precedence:** The engine starts `Unloaded` with `0` network, IndexedDB, Cache API, or `AudioContext` work. On activation, any valid local SoundFont takes precedence over remote manifest fetching; when absent, the hosted manifest and `.sf3`/`.sf2` pack load with monotonic progress and Cache API reuse.
2. **Atomic Validation & Stutter-Free Hot-Swap:** Invalid or oversized local file drops are rejected before writing storage, keeping any active bank playing untouched. Valid drops and clears trigger a generation-fenced hot-swap when SoundFont is active, while respecting `forceSynth` locks and degrading cleanly to `Fallback (Fast Offline)` on remote errors.
3. **Synchronous Note Playback & Clean Disposal:** Decoded SF2 and SF3 zones play immediately with musical gain and brightness hairpins; unready SF3 zones fall back synchronously to built-in audio while decoding once in the background. Deactivation preserves cached data for instant re-entry, while disposal clears local state and leaves shared audio infrastructure intact.

---

## 4. Prioritized User Stories (`US-1` – `US-7`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Parse SF2 PCM and SF3 Vorbis RIFF binaries purely with strict security guards |
| **US-2** | **P0** | Phase 1 | Map one-based GM programs and instrument families to clamped playback zones |
| **US-3** | **P0** | Phase 2 | Validate and persist local SoundFont files across IndexedDB, Cache, and memory |
| **US-4** | **P0** | Phase 2 | Load local or remote SoundFonts lazily and decode SF2/SF3 without detachment |
| **US-5** | **P0** | Phase 2 | Route SoundFont notes through calibrated gain, brightness hairpins, and mix bus |
| **US-6** | **P0** | Phase 3 | Expose local ingestion controls, hot-swap reload, dynamic registration, and chunk split |
| **US-7** | **P0** | Phase 3 | Verify parser, storage, engine, guardrails, bundle budgets, and oracle lift |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-14`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Pure SF2 & SF3 RIFF Binary Parser):** `web/src/playback/core/soundfontParser.ts` parses valid RIFF/`sfbk` containers (`INFO`, `sdta/smpl`, and `pdta` `phdr` through `shdr`) for both SF2 16-bit PCM (`(sampleType & 0x10) === 0`) and SF3 Ogg/Vorbis (`(sampleType & 0x10) !== 0` byte offsets and relative loops), supports global-zone inheritance and generator overrides (`0..4`, `12`, `41`, `43`, `44`, `45`, `50..54`, `58`), classifies bank format as `"sf2"` or `"sf3"`, and passes `purity.test.ts` (`<= 500` lines, zero forbidden tokens).
- **AC-2 (US-1 — Hostile & Malformed Binary Rejection):** `soundfontParser.ts` rejects empty, truncated, non-RIFF/non-`sfbk`, oversized (`> 128 MiB`), bad-stride, non-monotonic bag/gen index, out-of-bounds `shdr` offset, invalid SF3 `OggS` magic, zero-advance chunk, and DoS-cap-exceeding binaries with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` and never throws uncaught `RangeError`.
- **AC-3 (US-2 — One-Based GM Mapping, Family Cascade & Rate Clamp):** `web/src/playback/core/soundfontCatalog.ts` converts one-based `PartTimbrePlan.midiProgram` (`1..128`) to zero-based SF2 presets (`0..127`), applies the four-step melodic preset cascade (exact program -> canonical instrument default -> GM family range -> first melodic preset, excluding `bank === 128`), ranks zones deterministically across pitch and velocity, applies root key and tuning offsets with `[0.25, 4.0]` playback rate clamping, and passes `purity.test.ts` (`<= 500` lines, zero forbidden tokens).
- **AC-4 (US-3 — Fault-Isolated Local Store & Zero Cold-Boot I/O):** `web/src/playback/adapters/soundfontLocalStore.ts` performs zero `indexedDB.open()`, `caches.open()`, `fetch()`, or global storage reads in its constructor; sanitizes filenames; validates size and parses a defensive copy via `parseSoundFont` before writing (leaving valid stored banks intact on corrupt drops); persists across IndexedDB -> isolated Cache API -> in-memory fallback with zero server uploads and zero unhandled rejections.
- **AC-5 (US-4 — Local-Over-Remote Precedence & Remote Manifest Load):** `SoundfontEngine` (`id: "soundfont"`) in `web/src/playback/adapters/soundfontEngine.ts` activates any valid local bank first without network calls; when no local bank exists, it loads `soundfont/manifest.json` (rejecting non-`soundfont` manifests with `invalid-manifest`) and fetches the preferred `.sf3` or `.sf2` asset via `SoundbankLoaderPort` with monotonic `0%..100%` progress and Cache API offline reuse.
- **AC-6 (US-4 — Zero-Detachment SF2/SF3 Decoding & Offline Fallback):** SF2 PCM samples decode synchronously via `ctx.createBuffer`; SF3 Ogg/Vorbis samples decode via isolated `smpl.slice(byteStart, byteEnd).buffer` copies with single-flight per-sample deduplication so the shared SoundFont `ArrayBuffer` is never detached. Remote HTTP `503`, offline, timeout, abort, invalid binary, closed `AudioContext`, or total SF3 decode failures return typed failures so `SoundEngineRegistry` falls back cleanly to `fast-offline`.
- **AC-7 (US-5 — Expressive Dynamic Gain, Brightness Hairpins & Mix Bus):** Every SoundFont note routes through `AudioBufferSourceNode` -> low-pass `BiquadFilterNode` (linearly ramping cutoff across `cmd.velocity` to `cmd.endVelocity` hairpins) -> envelope `GainNode` (allocated last) -> `WebAudioPartMixBusAdapter` (vocal or piano input, master fallback), uses `velocityToMusicalGain` and `velocityToBrightnessScale` directly from `studioExpression.ts` (zero imports from `cc0AcousticCatalog.ts`), and enables looping only for `sampleModes` `1` or `3` with clamped valid loop bounds.
- **AC-8 (US-5 — Synchronous Per-Note Fallback & Clean Teardown):** `scheduleNote()` is strictly synchronous and delegates unready, missing, or failed zones immediately to `fallbackVoice` while triggering at most one fenced background SF3 decode per sample index. `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, `deactivate`, and `dispose` stop and disconnect voices idempotently, retain parsed bank and buffers on `deactivate`, clear local caches on `dispose`, and never dispose shared collaborators.
- **AC-9 (US-6 — Control Port Contract & Generation-Fenced Hot-Swap):** `web/src/playback/ports.ts` stays 100% type-only and adds `loadLocalSoundFont`, `clearLocalSoundFont`, and `getLocalSoundFont` to `SoundEngineControlPort`; `soundEngineMachine.ts` and `LazySoundEngineRegistry` support optional `forceReload` so `WebAudioPlayer` hot-swaps active SoundFont banks on valid drops or clears, switches to `"soundfont"` on valid drops when another engine is active (unless `activate: false`), enforces `forceSynth` locks, and rejects safely when disposed.
- **AC-10 (US-6 — Lazy Dynamic Registration & Dedicated Rollup Chunk):** `soundEngineRegistry.ts` exports `createLazySoundfontEngineLoader` via dynamic `import("./soundfontEngine")`; `liveRuntime.ts` registers `"soundfont"` and lazily loads `SoundfontLocalStore` with zero cold-boot network, storage, or `AudioContext` calls; `web/vite.config.ts` splits `core/soundfont*` and `adapters/soundfont*` into a dedicated `soundfont-*.js` chunk emitted by `npm --prefix web run build` with zero static `soundfont` imports in `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, or `web/src/main.ts`.
- **AC-11 (US-7 — Dedicated Vitest Suites):** New Vitest suites in `web/src/playback/core/__tests__/soundfontParser.test.ts` and `web/src/playback/adapters/__tests__/soundfontEngine.test.ts` verify SF2 and SF3 parsing, malformed/oversized rejection, GM program and family zone resolution, local drop validation and tiered storage persistence, live hot-swap, dynamic gain and hairpin ramps, HTTP `503`/offline fallback, zero-detachment decoding, and voice teardown.
- **AC-12 (US-7 — Legacy Guardrail Test Updates & Typecheck):** `soundEngineRegistryAndLoader.test.ts` replaces the temporary `*soundfont*` filename ban with cold-boot static-import assertions and lazy `"soundfont"` registration tests; `soundbankManifest.test.ts` updates `SoundEngineControlPort` assertions from `4` to `7` keys; `npm --prefix web run typecheck` and `npm --prefix web run test` pass with zero errors.
- **AC-13 (US-7 — Go Core, Bundle Budgets & Goal Oracle Lift):** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run build` pass with `>= 4` JS chunks, a dedicated `soundfont-*.js` chunk, and `web/dist/assets/index-*.js` within `160 KB` raw and `60 KB` gzipped. `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for checks 1, 2, 3, 4, 5 (`check:soundfont-sf2-sf3-and-local-drop`), and 7 (`>= 6/8`, `BIZWF_ORACLE_METRIC >= 75.00`).
- **AC-14 (US-7 — Ontology & Charter Path Guardrails):** `web/src/playback/**` imports only `web/src/contracts/**` and itself, `web/src/editor/domain/ports.ts` stays untouched at `15` interfaces, `web/src/main.ts` stays untouched, zero UI `data-testid` changes are introduced, and every changed file stays strictly inside Charter Allowed Paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain (`soundfont-sf2-sf3-engine`)

All changes stay inside `web/src/playback/` and `web/vite.config.ts` across three ordered internal phases, leaving Go core, engraving, editor UI, and entry boot untouched.

| Phase | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `core/soundfontParser.ts`, `core/soundfontCatalog.ts`, `core/__tests__/soundfontParser.test.ts` | Pure SF2/SF3 RIFF parser, DoS bounds, GM mapper, purity tests |
| **Phase 2** | `adapters/soundfontLocalStore.ts`, `adapters/soundfontEngine.ts`, `adapters/__tests__/soundfontEngine.test.ts` | Tiered local store, lazy SoundFont plugin, DSP hairpins, fallback tests |
| **Phase 3** | `ports.ts`, `core/soundEngineMachine.ts`, `adapters/soundEngineRegistry.ts`, `webAudioPlayer.ts`, `liveRuntime.ts`, `index.ts`, `web/vite.config.ts`, guardrail test updates | Control port, `forceReload` hot-swap, dynamic loaders, chunk split, oracle verification |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-pluggable-soundbanks-oracle.sh` | `6/8` checks (`75.00%`) | Checks 1, 2, 3, 4, 5, 7 `PASS` |
| **Cold Boot** | Boot fetches, storage opens, entry delta | `0` fetches, `0` storage, `0 B` delta | `index-*.js <= 160 KB` raw, `<= 60 KB` gz |
| **Chunk Split** | Lazy SoundFont bundle artifact | Dedicated `soundfont-*.js` | `>= 4` total JS chunks, zero `cc0` coupling |
| **Core Purity** | `soundfontParser.ts` & `soundfontCatalog.ts` | `~300` and `~200` LOC | `<= 500` LOC each (`purity.test.ts`) |
| **File Security** | Max local/parsed SoundFont binary | `<= 128 MiB` (`134,217,728` B) | Strictly `<= 256 MiB` manifest limit |
| **Editor Ports** | `web/src/editor/domain/ports.ts` | Untouched (`15` interfaces) | Exact match `15` interfaces |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Implement the pure RIFF/`sfbk` parser, GM zone catalog, local persistence store, and Web Audio SoundFont engine directly on zero-dependency TypeScript and Web Platform primitives (`DataView`, `IndexedDB`, `CacheStorage`, `AudioBufferSourceNode`, `BiquadFilterNode`, `GainNode`, `decodeAudioData`, dynamic `import()`). This preserves `jiwa-web`'s zero runtime dependency footprint, keeps the lazy `soundfont` chunk compact, and guarantees strict purity and security bounds control.
- **Externalized Asset Configuration (`12-Factor III`) & Privacy:** Remote SoundFont manifests and `.sf3`/`.sf2` packs resolve strictly through `SoundbankLoaderPort` (`VITE_SOUNDBANK_BASE_URL`, defaulting to `https://edCariadhy.github.io/jiwa-soundbanks/`), committing zero audio binaries to the repository. Local user drops remain 100% client-side with zero network exfiltration.
- **Strict Charter & Option B Guardrails:** Zero edits to `pkg/core/**`, `web/public/audio/**`, `web/src/editor/**`, `web/src/main.ts`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
