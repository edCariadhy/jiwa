# 01. Destination Document — `soundfont-sf2-sf3-engine-and-local-drop`

> **Epic:** `soundfont-sf2-sf3-engine-and-local-drop` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, `.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`, Vertical Epic 4)  
> **Workflow Track:** `--type swe` (bounded multi-module playback architecture across `web/src/playback/core/soundfontParser.ts`, `web/src/playback/adapters/soundfontLocalStore.ts`, `web/src/playback/adapters/soundfontEngine.ts`, `web/src/playback/ports.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`, and Vitest suites; zero edits to `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `pkg/core/**`, or `web/public/audio/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`

- **Goal:** `pluggable-acoustic-soundbanks-and-dynamic-loudness` (`.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`)
- **Rationale:** Delivers the lazy-loaded SoundFont (`.sf2`/`.sf3`) engine adapter, pure RIFF SF2/SF3 parser, and local client-side SoundFont file ingestion with IndexedDB/Cache persistence in an isolated Rollup chunk, turning `check:soundfont-sf2-sf3-and-local-drop` green (advancing `BIZWF_ORACLE_METRIC` from `62.50%` to `75.00%`) while providing the exact `loadLocalSoundFont`/`clearLocalSoundFont`/`getLocalSoundFont` contract on `SoundEngineControlPort` needed for the final UI switcher + Playwright E2E epic.

## Target Paths

- `web/src/playback/core/soundfontParser.ts`
- `web/src/playback/adapters/soundfontLocalStore.ts`
- `web/src/playback/adapters/soundfontEngine.ts`
- `web/src/playback/ports.ts`
- `web/src/playback/adapters/soundEngineRegistry.ts`
- `web/src/playback/webAudioPlayer.ts`
- `web/src/playback/liveRuntime.ts`
- `web/src/playback/index.ts`
- `web/vite.config.ts`
- `web/src/playback/core/__tests__/soundfontParser.test.ts`
- `web/src/playback/adapters/__tests__/soundfontEngine.test.ts`
- `docs/epics/soundfont-sf2-sf3-engine-and-local-drop/**`

## Verification Criteria

- `web/src/playback/core/soundfontParser.ts` purely parses RIFF/`sfbk` SoundFont 2 (`.sf2` 16-bit PCM) and SoundFont 3 (`.sf3` Ogg/Vorbis sample chunks) binaries, maps General MIDI programs and `InstrumentKind` families to preset/instrument zones with pitch/velocity ranges, loop points, and clamped playback rates, rejects malformed/oversized inputs cleanly, and passes `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, zero browser/WebAudio/network imports).
- `web/src/playback/adapters/soundfontLocalStore.ts` validates local `.sf2`/`.sf3` `ArrayBuffer` uploads (size and RIFF/`sfbk` header checks) and persists/restores them locally via IndexedDB (with safe Cache API / in-memory fallback when IndexedDB is unavailable) with zero server upload and zero cold-boot I/O.
- `web/src/playback/adapters/soundfontEngine.ts` implements `SoundEnginePlugin` (`id: 'soundfont'`) and `VoiceRendererPort` supporting both lazy remote manifest + `.sf2`/`.sf3` fetching via `SoundbankLoaderPort` (Cache API + progress + `AbortSignal`) and local SoundFont ingestion, decodes SF2 PCM and SF3 Vorbis buffers via `WebAudioSessionAdapter`, routes every scheduled note through `velocityToMusicalGain`, `velocityToBrightnessScale` (with hairpin ramps), and `WebAudioPartMixBusAdapter`, and falls back synchronously to `fallbackVoice` on missing/unready zones or decode failures.
- `web/src/playback/ports.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/webAudioPlayer.ts`, and `web/src/playback/liveRuntime.ts` expose local SoundFont ingestion (`loadLocalSoundFont` / `clearLocalSoundFont` / `getLocalSoundFont`) on `SoundEngineControlPort` and register `'soundfont'` via dynamic `import('./soundfontEngine')` with zero cold-boot fetches, zero edits to `web/src/main.ts` or `web/src/editor/domain/ports.ts` (kept at `15` interfaces), and `web/vite.config.ts` splits soundfont modules into a dedicated lazy Rollup chunk.
- Vitest suites in `soundfontParser.test.ts` and `soundfontEngine.test.ts` verify SF2/SF3 parsing, GM instrument/velocity/pitch zone selection, local file drop ingestion & IndexedDB persistence, exponential dynamic gain & LPF hairpin ramps, HTTP 503/offline fallback to `fast-offline`, and voice teardown; `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (entry JS `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks), and `./scripts/goal-pluggable-soundbanks-oracle.sh` pass `check:soundfont-sf2-sf3-and-local-drop` (`BIZWF_ORACLE_METRIC >= 75.00`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/public/audio/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
Epics 1–3 (`musical-dynamic-gain-and-headroom`, `pluggable-sound-engine-registry-and-lazy-loader`, and `cc0-acoustic-sound-engine-adapter`) lifted `./scripts/goal-pluggable-soundbanks-oracle.sh` to `5/8` (`62.50%`), leaving `soundfont` as the last unimplemented playback engine before the final UI + E2E epic. Currently, requesting `"soundfont"` falls back with `not-registered` and there is no client-side SoundFont ingestion path:
1. **No Pure SF2/SF3 RIFF Parser or GM Zone Resolver:** `web/src/playback/core/` has no pure binary parser for RIFF/`sfbk` SoundFont 2 (`.sf2` 16-bit PCM) or SoundFont 3 (`.sf3` Ogg/Vorbis sample chunks) containers, nor any deterministic General MIDI program + `InstrumentKind` preset/instrument zone resolver with pitch/velocity ranges, loop bounds, and clamped playback rates.
2. **No Local Client-Side SoundFont Persistence or Control Contract:** `SoundEngineControlPort` (`web/src/playback/ports.ts`) does not yet expose `loadLocalSoundFont`, `clearLocalSoundFont`, or `getLocalSoundFont`, and there is no fault-isolated `SoundfontLocalStore` to validate user-dropped `.sf2`/`.sf3` buffers and persist/restore them locally in IndexedDB (with Cache API / in-memory fallback) with zero server upload and zero cold-boot I/O.
3. **No Lazy `SoundfontEngine` Adapter or Isolated Rollup Chunk:** Neither `soundEngineRegistry.ts` nor `liveRuntime.ts` registers `"soundfont"` via dynamic `import("./soundfontEngine")`, and `web/vite.config.ts` has no `SOUNDFONT_RE` chunk classifier before `/src/playback/` to isolate the SoundFont parser, local store, and engine into a dedicated lazy Rollup chunk.

### Target Outcome & Measurable Exit Criteria
Deliver a **lazy-loaded SoundFont (`.sf2`/`.sf3`) engine adapter, pure RIFF SF2/SF3 parser, and local client-side SoundFont file-drop store** in an isolated Rollup chunk that advances `./scripts/goal-pluggable-soundbanks-oracle.sh` from **`5/8` (`62.50%`)** to **`6/8` (`75.00%`)** (`check:soundfont-sf2-sf3-and-local-drop`) while keeping cold-boot zero-fetch/zero-storage-I/O behavior, entry-bundle budgets, `web/src/editor/domain/ports.ts` (`15` interfaces), `web/src/main.ts`, and all existing tests green.

- **Measurable Exit Criteria:**
  1. **Pure RIFF/`sfbk` SF2/SF3 Parser & GM Zone Resolver (`web/src/playback/core/soundfontParser.ts`):**
     - Parses RIFF/`sfbk` (`INFO`, `sdta/smpl`, `pdta` `phdr`/`pbag`/`pgen`/`inst`/`ibag`/`igen`/`shdr`) for both SoundFont 2 (16-bit signed little-endian PCM) and SoundFont 3 (`sampleType & 0x10` Ogg/Vorbis sample chunks with byte-offset and relative-loop semantics).
     - Resolves `(midiProgram, instrument, midiPitch, velocity)` to a deterministic preset/instrument zone with key/velocity ranges, loop bounds, tuning/root MIDI, and clamped playback rate (`[0.25, 4.0]`), falling back gracefully to an available non-percussion preset for single-instrument user-dropped SoundFonts.
     - Rejects malformed, truncated, non-`sfbk`, or oversized inputs with typed errors (never throwing uncaught `RangeError`), and passes `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, zero forbidden browser/WebAudio/network tokens).
  2. **Fault-Isolated Local SoundFont Persistence (`web/src/playback/adapters/soundfontLocalStore.ts`):**
     - Constructor performs zero `indexedDB.open()`, zero `caches.open()`, and zero `fetch()` calls.
     - Validates local `.sf2`/`.sf3` `ArrayBuffer` inputs (non-empty, size cap, RIFF/`sfbk` header & parser validation) before persisting locally via IndexedDB, gracefully degrading to Cache API or in-memory storage when IndexedDB is unavailable or throws `SecurityError`/`QuotaExceededError`, with zero server upload.
     - Supports `save(buffer, name)`, `load()`, `getMetadata()`, and `clear()` returning structured results without unhandled promise rejections.
  3. **Lazy SoundFont Engine Adapter (`web/src/playback/adapters/soundfontEngine.ts`):**
     - Implements `SoundEnginePlugin` (`id: "soundfont"`) and `VoiceRendererPort` supporting both local SoundFont banks (in-memory / lazily restored from `SoundfontLocalStore`) and remote manifest + `.sf2`/`.sf3` packs via `SoundbankLoaderPort` (Cache API + streaming `onProgress` + `AbortSignal`).
     - Decodes SF2 16-bit PCM directly into `AudioBuffer` via `ctx.createBuffer(...)` and decodes SF3 Ogg/Vorbis slices lazily on demand via `ctx.decodeAudioData(slice.slice(0))` with single-flight per-sample deduplication (never detaching the shared SoundFont `ArrayBuffer`).
     - Routes every scheduled note through `velocityToMusicalGain`, `velocityToBrightnessScale` (including hairpin cutoff ramps from `cmd.velocity` to `cmd.endVelocity`), and `WebAudioPartMixBusAdapter`, falls back synchronously to `fallbackVoice` if a zone is missing/unready/failed, and cleanly tears down voices on `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, `deactivate`, and `dispose`.
  4. **Local Ingestion Contract, Lazy Registration & Dedicated Rollup Chunk (`ports.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, `liveRuntime.ts`, `index.ts`, `web/vite.config.ts`):**
     - Extends `SoundEngineControlPort` in `web/src/playback/ports.ts` with `loadLocalSoundFont`, `clearLocalSoundFont`, and `getLocalSoundFont` (plus structured metadata/result types) while leaving `web/src/editor/domain/ports.ts` untouched at `15` interfaces and `web/src/main.ts` untouched with zero eager `soundfont` references.
     - Exports `createLazySoundfontEngineLoader(...)` from `web/src/playback/adapters/soundEngineRegistry.ts` using dynamic `import("./soundfontEngine")`, registers `"soundfont"` in `web/src/playback/liveRuntime.ts` with zero cold-boot I/O, and wires `WebAudioPlayer` to coordinate local SoundFont ingestion/clearing with the active engine.
     - Adds a dedicated `SOUNDFONT_RE` chunk classifier in `web/vite.config.ts` (before `/src/playback/`) so Rollup emits a separate lazy `soundfont-*.js` chunk without inflating `index-*.js` or `playback-*.js`.
  5. **Deterministic Unit Tests & Oracle Gates:**
     - Add comprehensive Vitest suites in `web/src/playback/core/__tests__/soundfontParser.test.ts` and `web/src/playback/adapters/__tests__/soundfontEngine.test.ts` covering SF2 PCM and SF3 Vorbis parsing, malformed/oversized rejection, GM program/velocity/pitch zone selection, local file drop ingestion & IndexedDB/fallback persistence, exponential dynamic gain + LPF hairpin ramps, HTTP 503/offline fallback to `fast-offline`, and voice cancellation/teardown.
     - `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks), and `./scripts/goal-pluggable-soundbanks-oracle.sh` pass `check:soundfont-sf2-sf3-and-local-drop` (`BIZWF_ORACLE_METRIC >= 75.00`).

### Core Architectural Invariants (Non-Negotiable)
1. **Zero Cold-Boot Network, Cache, IndexedDB, or `AudioContext` I/O:** Constructing `SoundfontLocalStore`, `LazySoundEngineRegistry`, `WebAudioPlayer`, or `createLiveWebAudioPlaybackRuntime()` must trigger zero `fetch()`, zero `caches.open()`, zero `indexedDB.open()`, zero `AudioContext` creation, and zero static imports of `soundfontEngine.ts` or `soundfontParser.ts`.
2. **Synchronous Audio-Thread Safety & Offline Fallback:** `scheduleNote()` is strictly synchronous and never awaits network, IndexedDB, or `decodeAudioData` promises; unready/failed SF3 samples fall back synchronously to `fallbackVoice`. Any remote manifest/asset HTTP 503, offline failure, timeout, abort, or invalid `.sf2`/`.sf3` binary during `activate()` returns a typed failure so `SoundEngineRegistry` falls back cleanly to `fast-offline` with zero unhandled rejections.
3. **Musical Headroom & Brightness Parity:** Every SoundFont note routes through `velocityToMusicalGain`, `velocityToBrightnessScale` (with start→end hairpin cutoff ramps), and `WebAudioPartMixBusAdapter` (preserving the `0.42` headroom trim, `-2 dB / 12:1` safety limiter, 2D stage spatializer, and hall reverb sends).
4. **Hard Charter & Purity Guardrails:** `web/src/playback/core/**` passes `purity.test.ts` (`<= 500 LOC`, zero browser/WebAudio/network tokens); `web/src/editor/domain/ports.ts` stays at `15` interfaces; `web/src/main.ts` stays untouched; zero edits to `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`; zero UI `data-testid` changes (deferred to Epic 5).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires a pure RIFF SF2/SF3 binary parser, a fault-isolated local IndexedDB/Cache persistence store, a lazy Web Audio SoundFont engine plugin, `SoundEngineControlPort` local-drop wiring, Rollup chunk isolation, and deterministic Vitest suites.
- **`fe_needed: false`**: Pure playback core/adapter architecture and headless Node Vitest suites; UI mode switcher (`[data-testid="sound-engine-mode-*"]`), local SoundFont file input (`[data-testid="soundfont-local-file-input"]`), status indicator (`[data-testid="soundbank-status"]`), `localStorage` persistence, and Playwright E2E `web/e2e/pluggable-sound-engines.spec.ts` are deferred to Vertical Epic 5.
- **`state_diagram_needed: true`**: Justified by genuine stateful async lifecycles inside `SoundfontEngine` and `WebAudioPlayer`: source resolution (`unloaded` → `restoring-local` | `loading-remote-manifest` → `loading-remote-sf` → `parsing` → `ready` | `fallback` → `deactivated` → `disposed`), live hot-swap when `loadLocalSoundFont()` or `clearLocalSoundFont()` is called while `"soundfont"` is already active vs. inactive, per-sample SF2/SF3 decode deduplication, and active voice lifecycle/teardown.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/playback/ports.ts`, `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/soundEngineMachine.ts`, `web/src/playback/core/cc0AcousticCatalog.ts`, `web/src/playback/core/__tests__/purity.test.ts`, `web/src/playback/adapters/lazySoundbankLoader.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/adapters/cc0AcousticEngine.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/contracts/playback.ts`, `web/vite.config.ts`, and `scripts/goal-pluggable-soundbanks-oracle.sh` surfaced **six concrete technical traps** for Stage 2 to freeze before coding:

1. **RIFF/`sfbk` SF2 vs. SF3 Binary Semantics & the `purity.test.ts` `500 LOC` Ceiling (`web/src/playback/core/soundfontParser.ts`):**
   - *Empirical finding:* `web/src/playback/core/__tests__/purity.test.ts` enforces `<= 500 LOC` and zero forbidden browser/DOM/WebAudio/network tokens on every non-test `.ts` file in `web/src/playback/core/`. SoundFont 2.04 packs `INFO`, `sdta` (`smpl`), and `pdta` (`phdr`, `pbag`, `pgen`, `inst`, `ibag`, `igen`, `shdr`) subchunks with global-zone inheritance and generator overrides (`keyRange`, `velRange`, `overridingRootKey`, `coarseTune`, `fineTune`, `sampleModes`, `sampleID`, `instrument`). Crucially, SoundFont 3 (`.sf3`, `sampleType & 0x10`) stores Ogg/Vorbis payloads where `shdr.start`/`shdr.end` are **byte offsets** into `sdta/smpl` (not 16-bit sample-frame indices) and `shdr.startLoop`/`shdr.endLoop` are **relative to sample start** (not absolute `smpl` offsets).
   - *Challenge:* Treating SF3 offsets identically to SF2 corrupts every `.sf3` decode; omitting bounds checks on chunk sizes, bag/gen ranges, or `shdr` slices causes uncaught `RangeError` or OOM on malformed user drops; cramming parser + zone resolver + expression math into one bloated file risks exceeding `500 LOC`.
   - *Required Stage 2 Decision:* Freeze the exact RIFF/`sfbk` binary subset, explicit SF2 (`sampleType & 0x10 === 0`) vs. SF3 (`sampleType & 0x10 !== 0`) offset and loop-bound math, strict bounds/size/count caps (e.g., max SoundFont bytes, max presets/zones/samples), and clean module budget (keeping `soundfontParser.ts` — or a tightly focused pair if needed — comfortably `<= 430 LOC` and 100% pure).

2. **SF2 16-bit PCM vs. SF3 Ogg/Vorbis Decoding & Zero-Detachment Lazy Sample Caching (`soundfontEngine.ts`, `webAudioSession.ts`):**
   - *Empirical finding:* `WebAudioSessionAdapter.getAudioContext()` returns `AudioContext | null` (`null` in Node Vitest without a fake factory). SF2 samples are raw signed 16-bit little-endian PCM (requiring direct `ctx.createBuffer(1, frameCount, sampleRate)` + `/ 32768` Float32 conversion), whereas SF3 samples are Ogg/Vorbis streams requiring `ctx.decodeAudioData(buffer)`. Calling `ctx.decodeAudioData` on a view's underlying `ArrayBuffer` detaches the entire SoundFont binary!
   - *Challenge:* Eagerly decoding every sample in a 128-program GM SoundFont during `activate()` stalls the UI thread and spikes RAM; passing the shared SoundFont `ArrayBuffer` to `decodeAudioData` destroys all other samples in the bank; failing the whole engine if a single SF3 sample fails Vorbis decode (e.g., unsupported codec in a test/browser) breaks graceful per-zone degradation.
   - *Required Stage 2 Decision:* Freeze on-demand per-`shdr`-index decoding with single-flight deduplication: SF2 PCM builds `AudioBuffer` synchronously (or lazily on first access/prefetch) via `ctx.createBuffer`, while SF3 extracts an isolated copy (`smplBytes.slice(byteStart, byteEnd).buffer`) before `decodeAudioData`. Freeze prefetch behavior for `options.events` during `activate()` vs. synchronous `fallbackVoice` + background warmup for late-encountered SF3 zones during `scheduleNote()`.

3. **Local SoundFont Persistence (`IndexedDB` → `Cache API` → In-Memory) & Zero Cold-Boot I/O (`soundfontLocalStore.ts`):**
   - *Empirical finding:* Vitest runs under `environment: "node"` (`web/vite.config.ts:87`) where both `globalThis.indexedDB` and `globalThis.caches` are `undefined`, and browsers in private mode or quota-constrained origins throw `SecurityError` or `QuotaExceededError`. Cold boot (`createLiveWebAudioPlayerCore` / `createLiveWebAudioPlaybackRuntime`) must execute zero `fetch()`, zero `caches.open()`, and zero `indexedDB.open()` calls.
   - *Challenge:* Opening IndexedDB in a constructor violates zero cold-boot I/O and crashes Node tests; persisting unvalidated bytes allows corrupt drops to poison future `"soundfont"` activations; letting `IndexedDB` errors reject unhandled violates the resilience invariant.
   - *Required Stage 2 Decision:* Freeze `SoundfontLocalStore` with lazy-only I/O, strict pre-persist validation (non-empty `ArrayBuffer`, hard byte limit, RIFF/`sfbk` header + parser check before writing), tiered fault-isolated persistence (`IndexedDB` primary → `Cache API` secondary → in-memory fallback), and structured `LocalSoundFontMetadata` (`name`, `bytes`, `format: "sf2" | "sf3"`, `presetCount`, `updatedAt`, `storage: "indexeddb" | "cache" | "memory"`).

4. **Local vs. Remote Precedence & Live Hot-Swap Through `SoundEngineActivationMachine` (`ports.ts`, `soundEngineRegistry.ts`, `soundEngineMachine.ts`, `webAudioPlayer.ts`):**
   - *Empirical finding:* `SoundEngineActivationMachine.handleRequest` (`web/src/playback/core/soundEngineMachine.ts`) treats activating an already-`ready` engine (`activeEngineId === "soundfont" && phase === "ready"`) as an idempotent no-op (`effects = []`), skipping `plugin.activate()`. Meanwhile, Epic 5's dropzone UI will call `loadLocalSoundFont(buffer, name)` and `clearLocalSoundFont()` on `SoundEngineControlPort` both when `"soundfont"` is already active and when another engine is active.
   - *Challenge:* If `"soundfont"` is already active and the user drops a new `.sf2` file (or clears the local file to revert to the remote pack), simply calling `registry.activate("soundfont")` would silently no-op and keep playing the stale bank! Conversely, calling `loadLocalSoundFont()` while `forceSynth: true` is locked must not bypass the `fast-offline` lock.
   - *Required Stage 2 Decision:* Freeze exact `SoundEngineControlPort` signatures (`loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont`), strict local-over-remote precedence inside `SoundfontEngine` (1. explicit in-memory local bank → 2. persisted local bank lazily restored from `SoundfontLocalStore` → 3. remote `soundfont/manifest.json` + `.sf2`/`.sf3` asset via `SoundbankLoaderPort`), and deterministic live-reload semantics when a local bank is loaded or cleared while `"soundfont"` is active (stopping active voices, clearing decoded sample cache, and swapping the parsed bank cleanly without breaking `SoundEngineActivationMachine` generation fencing).

5. **GM Program (`midiProgram`) + `InstrumentKind` Fallback & Audible Dynamics Parity (`soundfontParser.ts`, `soundfontEngine.ts`):**
   - *Empirical finding:* `ScheduledNoteCommand` (`web/src/playback/ports.ts:68-85`) provides `instrument: InstrumentKind` (`vocal | piano | strings | woodwind | brass | organ`) and optional `timbre?.midiProgram`. Full GM SoundFonts map presets by `(bank: 0, preset: 0..127)`, whereas single-instrument user-dropped `.sf2` files (e.g., a piano-only or choir-only SoundFont) or minimal test fixtures may only define 1–4 presets.
   - *Challenge:* Requiring an exact `(bank 0, midiProgram)` match causes single-instrument user-dropped `.sf2` files to fall back silently on non-matching parts; omitting `velocityToMusicalGain`, `velocityToBrightnessScale` (including `cmd.velocity` → `cmd.endVelocity` hairpin LPF ramps), or `WebAudioPartMixBusAdapter` routing breaks dynamic loudness parity with Epics 1 & 3.
   - *Required Stage 2 Decision:* Freeze deterministic preset selection priority: (a) exact `(bank 0, cmd.timbre?.midiProgram)` match → (b) canonical `InstrumentKind -> GM program` default (`piano: 0`, `organ: 19`, `strings: 48`, `vocal: 52`, `brass: 61`, `woodwind: 73`) → (c) same GM instrument family range match → (d) first non-percussion preset (`bank !== 128`) so single-instrument user drops always sound; plus per-note DSP routing (`velocityToMusicalGain`, `velocityToBrightnessScale` hairpin LPF ramps, SF2/SF3 loop mode `1`/`3`, `WebAudioPartMixBusAdapter`).

6. **Rollup Chunk Isolation & Zero Eager Imports (`web/vite.config.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/index.ts`):**
   - *Empirical finding:* `web/vite.config.ts` currently isolates `CC0_ACOUSTIC_RE` into `"cc0-acoustic"` immediately before `if (id.includes("/src/playback/")) return "playback";`. `goal-pluggable-soundbanks-oracle.sh` enforces zero `soundfont|cc0Acoustic|cc0-acoustic` references in `web/src/main.ts`, `15` interfaces in `web/src/editor/domain/ports.ts`, and `web/dist/assets/index-*.js <= 160 KB` raw / `<= 60 KB` gz.
   - *Challenge:* Any static import of `soundfontParser.ts` or `soundfontEngine.ts` from `liveRuntime.ts`, `soundEngineRegistry.ts`, or `webAudioPlayer.ts` pulls the entire SF2/SF3 parser into the `"playback"` chunk instead of a lazy `"soundfont"` chunk.
   - *Required Stage 2 Decision:* Add `SOUNDFONT_RE = /\/src\/playback\/(core\/soundfont\w*|adapters\/soundfont\w*)(\.|$)/` returning `"soundfont"` **before** `if (id.includes("/src/playback/")) return "playback";` in `web/vite.config.ts`; register `"soundfont"` in `liveRuntime.ts` strictly via `createLazySoundfontEngineLoader(...)` (`await import("./soundfontEngine")`), and keep local-drop delegation in `WebAudioPlayer` / `liveRuntime.ts` lazily loaded so cold boot imports zero SoundFont implementation code.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure Parser & Engine Vitest Suites (`npm --prefix web run test`):** Vitest passes `soundfontParser.test.ts`, `soundfontEngine.test.ts`, `purity.test.ts` (`<= 500 LOC`, zero forbidden tokens), and all existing tests — proving SF2 16-bit PCM & SF3 Ogg/Vorbis parsing, malformed/oversized rejection, GM program/velocity/pitch zone selection, clamped playback rate, local file drop validation & IndexedDB/Cache/in-memory persistence, exponential dynamic gain + `velocityToBrightnessScale` hairpin ramps, HTTP 503/offline fallback to `fast-offline`, voice cancellation/teardown, and zero cold-boot I/O.
2. **Gate 2 — Typecheck, Build, Dedicated Chunk & Go Core Regression:** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks, and a dedicated lazy `soundfont-*.js` chunk emitted in `web/dist/assets/`.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-pluggable-soundbanks-oracle.sh`):** Reports `[PASS]` on `check:musical-dynamic-gain-and-headroom`, `check:pluggable-sound-engine-registry`, `check:lazy-soundbank-loader-and-cache`, `check:cc0-acoustic-engine-adapter`, `check:soundfont-sf2-sf3-and-local-drop`, and `check:bundle-budget-ontology-and-tests` (`>= 6/8`, `BIZWF_ORACLE_METRIC >= 75.00`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`soundfont-sf2-sf3-engine-and-local-drop` — Vertical Epic 4):**
- Pure RIFF/`sfbk` SF2 (16-bit PCM) & SF3 (Ogg/Vorbis) binary parser and GM program/instrument/velocity/pitch zone resolver in `web/src/playback/core/soundfontParser.ts`.
- Fault-isolated local SoundFont validator & IndexedDB (with Cache API / in-memory fallback) persistence adapter in `web/src/playback/adapters/soundfontLocalStore.ts`.
- Lazy `soundfont` `SoundEnginePlugin` & `VoiceRendererPort` adapter in `web/src/playback/adapters/soundfontEngine.ts` (remote manifest + `.sf2`/`.sf3` via `SoundbankLoaderPort` and local SoundFont banks, SF2 PCM + SF3 Vorbis decoding, `velocityToMusicalGain` & `velocityToBrightnessScale` hairpin ramps, `WebAudioPartMixBusAdapter` routing, synchronous fallback, teardown).
- `SoundEngineControlPort` local SoundFont ingestion methods (`loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont`) in `web/src/playback/ports.ts`, `createLazySoundfontEngineLoader` in `web/src/playback/adapters/soundEngineRegistry.ts`, and lazy wiring in `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, and `web/src/playback/index.ts`.
- Dedicated lazy `"soundfont"` Rollup chunk rule in `web/vite.config.ts`.
- Deterministic Vitest suites in `web/src/playback/core/__tests__/soundfontParser.test.ts` and `web/src/playback/adapters/__tests__/soundfontEngine.test.ts`.

**Explicitly Out of Scope (Deferred to Vertical Epic 5 of this Goal):**
- UI mode switcher (`[data-testid="sound-engine-mode-*"]`), local SoundFont file input (`[data-testid="soundfont-local-file-input"]`), status indicator (`[data-testid="soundbank-status"]`), and `localStorage` preference persistence in `web/src/editor/**`.
- Playwright E2E `web/e2e/pluggable-sound-engines.spec.ts`.
- Any edits to `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.

### Planned Domain Fan-Out (Post-Design)
1. `soundfont-parser-core` (`web/src/playback/core/soundfontParser.ts`, `web/src/playback/core/__tests__/soundfontParser.test.ts`): Pure RIFF/`sfbk` SF2/SF3 binary parser, malformed/oversized guards, GM program & `InstrumentKind` zone resolver, loop/tuning/clamped playback-rate math, and `playback/core` purity (`<= 500 LOC`).
2. `soundfont-engine-and-local-store` (`web/src/playback/ports.ts`, `web/src/playback/adapters/soundfontLocalStore.ts`, `web/src/playback/adapters/soundfontEngine.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`, `web/src/playback/adapters/__tests__/soundfontEngine.test.ts`): Local IndexedDB/Cache/memory persistence, lazy `SoundfontEngine` plugin + `VoiceRendererPort`, SF2 PCM & SF3 Vorbis decoding, dynamic gain + LPF hairpin ramps, `SoundEngineControlPort` local ingestion wiring, dynamic `import()` registration, Rollup chunk isolation, and adapter/integration tests.

---

## Nominated Research Council Experts

`nominated_personas: [soundfont-binary-and-dsp-architect, browser-storage-and-plugin-lifecycle-architect, bundle-and-purity-auditor]`

1. **`soundfont-binary-and-dsp-architect`**: Freezes the pure RIFF/`sfbk` SF2 (16-bit PCM) and SF3 (`sampleType & 0x10` Ogg/Vorbis byte-offset + relative-loop) parser subset, malformed/oversized binary guards, General MIDI program (`midiProgram`) + `InstrumentKind` fallback resolution, clamped playback rate (`[0.25, 4.0]`), and per-note DSP routing (`velocityToMusicalGain`, `velocityToBrightnessScale` hairpin LPF ramps, loop modes, and `WebAudioPartMixBusAdapter`).
2. **`browser-storage-and-plugin-lifecycle-architect`**: Freezes `SoundfontLocalStore` (zero cold-boot I/O, pre-persist RIFF/`sfbk` validation, IndexedDB → Cache API → in-memory degradation), `SoundEngineControlPort` local ingestion methods (`loadLocalSoundFont` / `clearLocalSoundFont` / `getLocalSoundFont`), local-over-remote precedence, live hot-swap behavior when `"soundfont"` is active vs. inactive, SF3 zero-detachment `ArrayBuffer` slicing + single-flight decode, and leak-free voice/abort/disposal teardown.
3. **`bundle-and-purity-auditor`**: Audits `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, zero forbidden browser/WebAudio/network tokens in `soundfontParser.ts`), `web/vite.config.ts` manual chunk isolation (`soundfont` chunk before `/src/playback/`), zero cold-boot network/storage/AudioContext I/O, `web/src/editor/domain/ports.ts` (`15` interfaces untouched), `web/src/main.ts` untouched, entry JS bundle budgets (`<= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks), and charter path guardrails.
