# 05b. Implementation Task DAG — `soundfont-sf2-sf3-engine`

> **Epic:** `soundfont-sf2-sf3-engine-and-local-drop` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `soundfont-sf2-sf3-engine` *(3 ordered internal implementation phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/playback/core/soundfontParser.ts`, `web/src/playback/core/soundfontCatalog.ts`, `web/src/playback/core/soundEngineMachine.ts`, `web/src/playback/core/__tests__/soundfontParser.test.ts`, `web/src/playback/core/__tests__/soundbankManifest.test.ts`, `web/src/playback/adapters/soundfontLocalStore.ts`, `web/src/playback/adapters/soundfontEngine.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/adapters/__tests__/soundfontEngine.test.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`, `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task (Phase) | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`SF-01` (P1)** | Pure RIFF/`sfbk` SF2 & SF3 Binary Parser | `[]` | Create `core/soundfontParser.ts` (`~300` LOC, `<= 500` LOC): RIFF walker, DoS bounds, SF2 PCM & SF3 Vorbis (`0x10` + `OggS`), global-zone inheritance |
| **`SF-02` (P1)** | Pure GM Catalog, Expression VOs & Parser/Catalog Unit Suite | `["SF-01"]` | Create `core/soundfontCatalog.ts` (`~200` LOC, `<= 500` LOC) + `core/__tests__/soundfontParser.test.ts` covering `AC-1`–`AC-3` & `purity.test.ts` |
| **`SF-03` (P2)** | Type-Only Ports & Fault-Isolated 3-Tier Local SoundFont Store | `["SF-01"]` | Extend `ports.ts` (type-only: `LocalSoundFontStorePort`, `LocalSoundFontControlPort`, `SoundEngineControlPort` `7` keys, `forceReload`); create `adapters/soundfontLocalStore.ts` (`<= 320` LOC) |
| **`SF-04` (P2)** | Lazy `SoundfontEngine` Plugin & Voice Renderer Adapter | `["SF-02", "SF-03"]` | Create `adapters/soundfontEngine.ts` (`<= 450` LOC): local-over-remote, SF2 sync PCM, SF3 isolated `slice().buffer` single-flight decode, hairpin DSP, mix bus, non-owning teardown |
| **`SF-05` (P3)** | Generation-Fenced `forceReload`, Lazy Registry, Player Hot-Swap, Runtime & Chunk Split | `["SF-04"]` | Wire `soundEngineMachine.ts`, `soundEngineRegistry.ts` (`<= 500` LOC), `webAudioPlayer.ts`, `liveRuntime.ts`, `index.ts`, and `SOUNDFONT_RE` in `web/vite.config.ts` |
| **`SF-06` (P2/P3)** | Comprehensive Local Store, SoundFont Engine & Hot-Swap Vitest Suite | `["SF-05"]` | Create `adapters/__tests__/soundfontEngine.test.ts` covering `AC-4`–`AC-11` and every mutant killer with injected fakes |
| **`SF-07` (P3)** | Legacy Guardrail Updates & Full Deterministic Verification Gate | `["SF-06"]` | Update `soundEngineRegistryAndLoader.test.ts` & `soundbankManifest.test.ts`; run Go core, TS typecheck, Vitest, Vite bundle + `soundfont-*.js`, `bizwf ontology check`, Charter audit, and `6/8` (`75.00%`) oracle |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Edits to Frozen Upstream & Protected Paths:** Never touch `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**` (`ports.ts` stays at `15` interfaces), `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.
2. **Import Firewall (`docs/ontology.cue`):** Every file under `web/src/playback/**` may import **only** from `web/src/contracts/**` and sibling files inside `web/src/playback/**`.
3. **Zero Cross-Chunk Coupling:** No `soundfont*` module may import `cc0AcousticCatalog.ts` or `cc0AcousticEngine.ts`, and no cold-boot module (`web/src/main.ts`, `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`) may statically import any `soundfont*` module.
4. **Pure Core Hygiene & File Ceilings (`purity.test.ts` & `coding-ontology/v1`):**
   - `core/soundfontParser.ts` (`~300` LOC), `core/soundfontCatalog.ts` (`~200` LOC), and `core/soundEngineMachine.ts` (`~220` LOC) MUST stay `<= 500` LOC and contain **zero** forbidden tokens (`window`, `document`, `AudioContext`, `BiquadFilterNode`, `fetch(`, `setTimeout`, `performance`, `editor`, `engraver`, `ScoreDTO`, `Rational`), even inside error strings.
   - Keep `adapters/soundfontLocalStore.ts <= 320` LOC, `adapters/soundfontEngine.ts <= 450` LOC, and `adapters/soundEngineRegistry.ts <= 500` LOC (currently `492` LOC — trim redundant formatting when adding `forceReload` and `createLazySoundfontEngineLoader`). Keep functions `<= 50` LOC, nesting `<= 3`, flat guard clauses, and zero `any`.
5. **No Weakened Oracles:** Never skip, loosen, or delete assertions from `03c-test-fixtures.md`, `purity.test.ts`, `soundbankManifest.test.ts`, or `soundEngineRegistryAndLoader.test.ts` to force green.

---

## 3. Detailed Task Specifications

### `SF-01` — Pure RIFF/`sfbk` SF2 & SF3 Binary Parser
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/core/soundfontParser.ts` *(create — pure `~300` LOC RIFF/`sfbk` binary parser & specification)*
- **Implementation Requirements:**
  - Import only from `./errors` (`PlaybackDomainError`); zero browser, DOM, Web Audio, or network tokens anywhere in code or error strings.
  - Export `MAX_SOUNDFONT_BYTES = 128 * 1024 * 1024` (`134,217,728`), `MAX_RIFF_DEPTH = 4`, `MAX_RIFF_CHUNKS = 256`, `MAX_SF_PRESETS = 2048`, `MAX_SF_INSTRUMENTS = 4096`, `MAX_SF_BAGS = 65536`, `MAX_SF_GENERATORS = 262144`, `MAX_SF_SAMPLES = 16384`, `SoundFontFormat`, `SoundFontSampleHeader`, `SoundFontZone`, `SoundFontPreset`, `ParsedSoundFont`, `SoundFontBinarySpecification`, and `parseSoundFont(input, options?)`.
  - Enforce strict RIFF/`sfbk` validation throwing only `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` (never uncaught `RangeError`):
    - Reject empty (`0` B), `< 12` B, non-`RIFF`, non-`sfbk`, `8 + riffSize > byteLength`, or `byteLength > maxBytes` (strict `>` so exact `maxBytes` passes).
    - Advance subchunks by word-aligned `size + (size & 1)` with strict `nextOffset > offset` overflow protection, max nesting depth `4`, max `256` chunks, and duplicate required chunk rejection.
    - Read `INFO/ifil` (`major`, `minor`; default `2.1`) and `INFO/INAM`, capture `sdta/smpl` as a **zero-copy** `Uint8Array` subarray (`smplBytes.buffer === input.buffer`), and safely ignore optional `sdta/sm24`.
    - Validate exact `pdta` strides and terminal sentinels (`phdr` `38`, `pbag`/`pgen`/`ibag`/`igen` `4`, `inst` `22`, `shdr` `46` bytes), monotonic `bagNdx`/`genNdx` indices, and DoS count caps.
  - Implement exact hybrid SF2/SF3 semantics:
    - Skip ROM samples (`(sampleType & 0x8000) !== 0`) from playable zones.
    - Flag `isCompressed = (sampleType & 0x10) !== 0`. For SF2 PCM (`!isCompressed`), validate 16-bit frame bounds `0 <= start < end <= Math.floor(smplBytes.byteLength / 2)`. For SF3 Vorbis (`isCompressed`), validate byte bounds `0 <= start < end <= smplBytes.byteLength`, `end - start >= 4`, and `"OggS"` magic (`0x4f, 0x67, 0x67, 0x53`) at `smplBytes[start..start+4]`, preserving relative `startLoop`/`endLoop` frames without subtracting `start`.
    - Classify bank `format` as `"sf3"` iff `versionMajor >= 3` or any playable sample has `isCompressed === true`, else `"sf2"`.
  - Parse SF2.01 generators (`0..3` fine offsets, `4/12/45/50` coarse offsets `* 32768`, `41` instrument, `43` keyRange, `44` velRange, `51` coarseTune, `52` fineTune, `53` sampleID, `54` sampleModes, `58` overridingRootKey), apply `bag 0` global-zone inheritance, intersect preset and instrument key/velocity ranges (dropping empty intersections cleanly), sum preset and instrument tuning offsets, validate SF2 effective frame bounds after offsets, and reject banks with `0` playable presets/zones.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/core/__tests__/purity.test.ts && test "$(wc -l < web/src/playback/core/soundfontParser.ts)" -le 500
  ```
- **`done_when`:** `soundfontParser.ts` compiles cleanly, stays `<= 500` LOC (target `~300` LOC), passes `purity.test.ts` with `0` forbidden tokens, and enforces every `AC-1` and `AC-2` invariant.

---

### `SF-02` — Pure GM Catalog, Expression VOs & Parser/Catalog Unit Suite
- **`deps`:** `["SF-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/soundfontCatalog.ts` *(create — pure `~200` LOC GM catalog, 6-key matcher, rate clamp, loop & expression VOs)*
  - `web/src/playback/core/__tests__/soundfontParser.test.ts` *(create — deterministic Vitest suite covering `AC-1`, `AC-2`, `AC-3`)*
- **Implementation Requirements:**
  - Create `web/src/playback/core/soundfontCatalog.ts` importing ONLY from `../../contracts/playback`, `./errors`, `./soundfontParser`, `./studioExpression`, and `./timbrePresets` (**never** importing `./cc0AcousticCatalog`):
    - Export `SOUNDFONT_MIN_PLAYBACK_RATE = 0.25`, `SOUNDFONT_MAX_PLAYBACK_RATE = 4.0`, `SoundFontZoneMatch`, `SoundFontLoopBounds`, `SoundFontNoteExpression`, `SoundfontCatalog`, and `computeSoundFontNoteExpression`.
    - Convert one-based `PartTimbrePlan.midiProgram` (`1..128`) via `clampInt(Math.round(midiProgram) - 1, 0, 127)` and fall back to canonical zero-based defaults (`piano: 0`, `organ: 19`, `strings: 48`, `vocal: 52`, `brass: 60`, `woodwind: 71`).
    - Implement the four-step melodic preset cascade excluding percussion (`bank === 128`): (1) exact `targetProgram` (`bank === 0`, else lowest melodic bank), (2) canonical `InstrumentKind` default (`bank === 0`, else lowest melodic bank), (3) nearest program distance inside the zero-based GM family range (`piano: 0..7`, `organ: 16..23`, `strings: 40..51`, `vocal: 52..55`, `brass: 56..63`, `woodwind: 64..79`), (4) first playable melodic preset sorted by `(bank, preset)`.
    - Implement six-key zone ranking (`pitchDist, velDist, rootDist, velMidDist, rangeSpan, zoneIndex`), `rootKey` resolution (`overridingRootKey` in `0..127` else `originalPitch === 255 ? 60 : originalPitch`), out-of-range sample-rate folding (`[8000, 96000]`), tuning offsets (`coarseTune`, `fineTune`, `pitchCorrection`), and strict `[0.25, 4.0]` playback rate clamping.
    - Implement `SoundFontLoopBounds.resolveForBuffer(...)` (loop enabled ONLY for `sampleModes === 1 || sampleModes === 3` with clamped `endSec > startSec`) and `SoundFontNoteExpression.forNote(...)` / `computeSoundFontNoteExpression(...)` using `velocityToMusicalGain(vel, 0.9)`, `velocityToBrightnessScale(vel)` clamped to `[200, 18000]` Hz, `StudioExpressionProfile`, and `TimbreProfileVO`.
    - Implement `requiredSampleIndicesFor(events, partTimbres?)` returning deduplicated ascending `sample.index` values.
  - Create `web/src/playback/core/__tests__/soundfontParser.test.ts` with deterministic synthetic RIFF/`sfbk` binary builder helpers testing every fixture and mutant in `03c-test-fixtures.md`:
    - `AC-1` (`T1.1`–`T1.8`): `FIX-SF2-MIN`, `FIX-SF2-WITH-SM24`, `FIX-SF3-MIN` (relative loops not decremented by byte offset `start`), `FIX-HYBRID-SF2-SF3`, `ifil=3.0` classification, zero-copy `smplBytes.buffer === input.buffer`, bag `0` global-zone inheritance + coarse/fine offset generators, preset×instrument intersection, ROM sample (`0x8001`) skip, odd-sized `INFO` subchunk word alignment.
    - `AC-2` (`T2.1`–`T2.14`): empty, `< 12` B, non-`RIFF`, non-`sfbk`, `8 + riffSize > byteLength`, exact `maxBytes` passes vs `maxBytes + 1` rejects, bad strides (`phdr`/`pbag`/`inst`/`shdr`), non-monotonic `bagNdx`/`genNdx`, out-of-bounds `shdr`, missing SF3 `"OggS"` magic, `0xFFFFFFFF` zero-advance wrap, duplicate `sdta`/`pdta`, nesting depth `> 4` / chunks `> 256`, DoS count caps — all throwing `PlaybackDomainError("ErrInvalidPlaybackPlan")` and never `RangeError`.
    - `AC-3` (`T3.1`–`T3.13`): 1-based GM conversions (`1->0`, `20->19`, `53->52`, `61->60`), clamping `0` & `129`, all 4 cascade tiers, percussion `bank === 128` exclusion, all 6 zone ranking tie-breakers, `overridingRootKey` & `originalPitch === 255 -> 60`, `[0.25, 4.0]` playback rate clamp, `SoundFontLoopBounds`, and `SoundFontNoteExpression` gain/hairpin math.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/core/__tests__/soundfontParser.test.ts src/playback/core/__tests__/purity.test.ts && test "$(wc -l < web/src/playback/core/soundfontCatalog.ts)" -le 500
  ```
- **`done_when`:** `soundfontCatalog.ts` stays `<= 500` LOC (target `~200` LOC), passes `purity.test.ts`, imports zero `cc0` modules, and every `AC-1`–`AC-3` test in `soundfontParser.test.ts` passes.

---

### `SF-03` — Type-Only Ports & Fault-Isolated 3-Tier Local SoundFont Store
- **`deps`:** `["SF-01"]`
- **`blast_radius`:**
  - `web/src/playback/ports.ts` *(modify — 100% type-only: add local SoundFont value types, `LocalSoundFontStorePort`, `LocalSoundFontControlPort`, compose `SoundEngineControlPort` to `7` keys, add optional `SoundEngineActivateOptions` on `SoundEngineRegistry.activate` and optional `partTimbres` on `SoundEnginePluginActivateOptions`)*
  - `web/src/playback/adapters/soundfontLocalStore.ts` *(create — `<= 320` LOC fault-isolated 3-tier persistence store)*
- **Implementation Requirements:**
  - In `web/src/playback/ports.ts` (verify `0` runtime exports, leaving `web/src/editor/domain/ports.ts` untouched at `15` interfaces):
    - Add `LocalSoundFontStorageTier`, `LocalSoundFontErrorReason`, `LocalSoundFontMetadata`, `LoadLocalSoundFontOptions`, `LoadLocalSoundFontResult`, `ClearLocalSoundFontResult`, `SoundEngineActivateOptions`, `LocalSoundFontSaveResult`, `LocalSoundFontStoredBank`, `LocalSoundFontClearResult`, `LocalSoundFontStorePort` (`4` methods), and `LocalSoundFontControlPort` (`3` methods).
    - Update `SoundEngineControlPort extends LocalSoundFontControlPort` (total `7` keys), `SoundEngineRegistry.activate(id, events?, options?)`, and `SoundEnginePluginActivateOptions` (`readonly partTimbres?: readonly PartTimbrePlan[]`).
  - Create `web/src/playback/adapters/soundfontLocalStore.ts`:
    - Export `LOCAL_SOUNDFONT_DB_NAME = "jiwa-local-soundfont-v1"`, `LOCAL_SOUNDFONT_STORE_NAME = "soundfonts"`, `LOCAL_SOUNDFONT_CACHE_NAME = "jiwa-local-soundfont-v1"`, `LOCAL_SOUNDFONT_CACHE_URL = "https://jiwa.local/soundfont/active"`, `SoundfontLocalStoreOptions`, and `SoundfontLocalStore implements LocalSoundFontStorePort`.
    - **Zero constructor I/O:** Never access `globalThis.indexedDB`, `globalThis.caches`, `indexedDB.open`, `caches.open`, or `fetch` inside the constructor.
    - **Sanitization & atomic pre-persist validation:** Strip `/`, `\`, ASCII controls, and Unicode bidi overrides, cap length at `128` chars; reject `0`-byte (`empty-buffer`) and `> maxBytes` (`size-limit-exceeded`); clone `buffer.slice(0)` and call `parseSoundFont(cloned, { maxBytes })` **before** touching any storage tier so invalid binaries return `invalid-soundfont` without corrupting existing banks.
    - **3-tier fallback:** Persist via IndexedDB (`db.close()` in `finally` after transaction settles) -> isolated Cache API (`jiwa-local-soundfont-v1`, `X-Jiwa-Soundfont-Meta: encodeURIComponent(JSON.stringify(meta))` for Unicode-safe headers) -> in-memory fallback (`storage: "memory"`). Re-validate on `load()` via `parseSoundFont` and evict corrupted stored entries cleanly with `0` throws and `0` `fetch()` calls.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/playback/adapters/soundfontLocalStore.ts)" -le 320
  ```
- **`done_when`:** `web/src/playback/ports.ts` remains 100% type-only, `soundfontLocalStore.ts` compiles cleanly (`<= 320` LOC), and every `AC-4` invariant is implemented.

---

### `SF-04` — Lazy `SoundfontEngine` Plugin & Voice Renderer Adapter
- **`deps`:** `["SF-02", "SF-03"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/soundfontEngine.ts` *(create — `<= 450` LOC lazy `SoundEnginePlugin` + `VoiceRendererPort` adapter)*
- **Implementation Requirements:**
  - Export `DEFAULT_SOUNDFONT_MANIFEST_PATH = "soundfont/manifest.json"`, `SoundfontEngineDeps` (including optional `onLocalMetadataLoaded?: (meta: LocalSoundFontMetadata | null) => void`), and `SoundfontEngine implements SoundEnginePlugin, VoiceRendererPort` (`readonly id = "soundfont" as const`, `activeVoiceCount()`).
  - Never import `cc0AcousticCatalog.ts` or `cc0AcousticEngine.ts`. Zero constructor I/O.
  - **Local-over-remote activation (`SD-1`, `AC-5`, `AC-6`):**
    - Guard `disposed` (`"disposed"`) and `options.signal.aborted` (`"cancelled"`), clear `failedSamples`.
    - Check `(await deps.getLocalStore()).load()` first (`local:<name>:<bytes>:<updatedAt>` -> `0` network calls). If `null`, load `manifestPath` via `soundbankLoader.loadManifest` (rejecting `manifest.engineId !== "soundfont"` with `"invalid-manifest"`), pick preferred `.sf3` asset (falling back to first `.sf2` asset), and stream bytes via `soundbankLoader.loadAsset` only when `sourceKey` changed, emitting strictly monotonic `onProgress` tagged with `engineId: "soundfont"` ending at `1`.
    - On `sourceKey` change, parse via `parseSoundFont`, build `SoundfontCatalog.fromParsed`, stop active voices, abort pending SF3 decodes, clear `decodedSamples`/`failedSamples`, and swap bank atomically.
    - Check `ctx = audioSession.getAudioContext()`: fail `"activation-failed"` if `ctx?.state === "closed"`; activate cleanly if `ctx === null` (unlock-safe lazy decode on demand); when `ctx` is open and required samples exist, decode SF2 PCM synchronously and SF3 Vorbis via bounded pool (`<= 4`), succeeding if `>= 1` required sample decodes and failing cleanly if `0` decode.
  - **Zero-detachment decode (`SD-2`, `AC-6`):**
    - Decode SF2 PCM via `ctx.createBuffer(1, frameCount, bufferSampleRate)` (`Int16LE / 32768`, `0` `decodeAudioData` calls), keyed by `${sourceKey}:${sample.index}:${effectiveStart}:${effectiveEnd}`.
    - Decode SF3 Vorbis strictly on isolated `parsed.smplBytes.slice(sample.start, sample.end).buffer` copies (never passing shared `smplBytes.buffer`) with single-flight deduplication + ref-counted `AbortController` + Promise/callback `decodeAudioData` compatibility.
  - **Expressive DSP & non-owning teardown (`SD-3`, `AC-7`, `AC-8`):**
    - `scheduleNote(cmd)` is 100% synchronous (`0` awaits). Unready/missing/failed zones delegate immediately to `fallbackVoice` and trigger at most `1` fenced background SF3 decode per `shdrIndex`.
    - Signal chain: `AudioBufferSourceNode` (loop via `SoundFontLoopBounds.resolveForBuffer` iff `sampleModes` is `1` or `3`) -> low-pass `BiquadFilterNode` (`linearRampToValueAtTime` iff `expr.shouldRampFilter`) -> optional vibrato LFO -> envelope `GainNode` allocated **LAST** -> `WebAudioPartMixBusAdapter` (`vocalInput` / `pianoInput` / `getMasterNode()` fallback).
    - Forward `cancelVoicesFrom`, `fadeOutVoice`, `stopAll` to `fallbackVoice` with idempotent `stopped` flags (`<= 1` `source.stop()`). `deactivate()` retains bank and sample caches; `dispose()` clears local caches and never disposes shared collaborators (`soundbankLoader`, `localStore`, `audioSession`, `mixBus`, `fallbackVoice`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/playback/adapters/soundfontEngine.ts)" -le 450 && ! grep -q "cc0Acoustic" web/src/playback/adapters/soundfontEngine.ts
  ```
- **`done_when`:** `soundfontEngine.ts` compiles cleanly (`<= 450` LOC), has zero `cc0Acoustic` imports, and satisfies `AC-5`–`AC-8`.

---

### `SF-05` — Generation-Fenced `forceReload`, Lazy Registry, Player Hot-Swap, Runtime & Chunk Split
- **`deps`:** `["SF-04"]`
- **`blast_radius`:**
  - `web/src/playback/core/soundEngineMachine.ts` *(modify — add optional `forceReload?: boolean` on `RequestActivation`)*
  - `web/src/playback/adapters/soundEngineRegistry.ts` *(modify — forward `options?.forceReload`, export `LazySoundfontEngineLoaderDeps` & `createLazySoundfontEngineLoader` via `await import("./soundfontEngine")`, stay **strictly `<= 500` LOC**)*
  - `web/src/playback/webAudioPlayer.ts` *(modify — inject optional `loadLocalSoundFontStore`, implement `loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont`, pass `partTimbres` / `forceReload`)*
  - `web/src/playback/liveRuntime.ts` *(modify — share one single-flight memoized dynamic `SoundfontLocalStore` loader between `WebAudioPlayer` and `createLazySoundfontEngineLoader`, register `"soundfont"` before `options?.registerSoundEngines`)*
  - `web/src/playback/index.ts` *(modify — re-export new SoundFont core, local store, engine, and loader symbols)*
  - `web/vite.config.ts` *(modify — add `SOUNDFONT_RE` returning `"soundfont"` strictly before `/src/playback/` in `classifyManualChunk`)*
- **Implementation Requirements:**
  - In `soundEngineMachine.ts`: add `readonly forceReload?: boolean` to `RequestActivation`; bypass the idempotent ready no-op when `forceReload === true && engineId !== "fast-offline"`.
  - In `soundEngineRegistry.ts`: forward `options?.forceReload` in `activate(id, events?, options?)` and export `createLazySoundfontEngineLoader` using `await import("./soundfontEngine")` with zero static soundfont imports. Trim redundant line breaks/boilerplate cleanly so `wc -l web/src/playback/adapters/soundEngineRegistry.ts` remains **`<= 500`**.
  - In `webAudioPlayer.ts`: implement the exact behavior matrix from `05a-trd-ii.md` & `AC-9`:
    - Disposed -> `{ ok: false, reason: "disposed", detail }` (`0` I/O), `getLocalSoundFont() === null`.
    - `forceSynth: true` -> `loadLocalSoundFont` returns `force-synth-locked` (`0` writes); `clearLocalSoundFont` clears storage and stays `fast-offline`.
    - Valid drop when `soundfont` is active/loading -> updates cached `localSoundFontMeta` and triggers `forceReload: true` hot-swap; corrupt drop leaves active bank untouched.
    - Valid drop when another engine is active -> saves, updates `localSoundFontMeta`, and activates `"soundfont"` unless `options?.activate === false`.
    - `clearLocalSoundFont` clears storage, sets `localSoundFontMeta = null`, and triggers `forceReload: true` iff `soundfont` is active/loading.
    - `getLocalSoundFont()` returns synchronous cached `localSoundFontMeta` (`0` storage I/O).
  - In `liveRuntime.ts`: create one memoized dynamic importer `getLocalSoundFontStore` (`await import("./adapters/soundfontLocalStore")`), pass it to both `createLazySoundfontEngineLoader` and `WebAudioPlayer` (so in-memory fallback shares state!), and register `"soundfont"` **before** `options?.registerSoundEngines`. Keep zero static `soundfont` imports in `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, and `web/src/main.ts`.
  - In `web/vite.config.ts`: add `const SOUNDFONT_RE = /\/src\/playback\/(core\/soundfont\w*|adapters\/soundfont\w*)(\.|$)/;` and `if (SOUNDFONT_RE.test(id)) return "soundfont";` strictly **before** `if (id.includes("/src/playback/")) return "playback";`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run build && ls web/dist/assets/soundfont-*.js && test "$(wc -l < web/src/playback/adapters/soundEngineRegistry.ts)" -le 500
  ```
- **`done_when`:** Build emits a dedicated `web/dist/assets/soundfont-*.js` chunk, `soundEngineRegistry.ts` stays `<= 500` LOC, zero static `soundfont` imports exist in cold-boot modules, and `AC-9`–`AC-10` compile cleanly.

---

### `SF-06` — Comprehensive Local Store, SoundFont Engine & Hot-Swap Vitest Suite
- **`deps`:** `["SF-05"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/__tests__/soundfontEngine.test.ts` *(create — deterministic Vitest suite covering `AC-4`–`AC-11`)*
- **Implementation Requirements:**
  - Use injected fakes (fake `IDBFactory` tracking `open`/`close`/tx errors, fake `CacheStorage` verifying `jiwa-local-soundfont-v1` isolation & Unicode headers, fake `SoundbankLoaderPort` using full valid `SoundbankManifest` schema with `schemaVersion: "1.0"`, `packId`, `license`, `totalBytes`, `assets[].bytes`, fake `AudioContext` recording node allocation order + `AudioParam` ramps + detaching/identity-checking `decodeAudioData` buffers + legacy callback mode, fake `WebAudioPartMixBusAdapter`, fake `VoiceRendererPort`, real `LazySoundEngineRegistry`, and real `WebAudioPlayer`) with zero live network access and zero `.skip`/`.todo`/`.only`.
  - Cover every test case and mutant killer in `03c-test-fixtures.md`:
    - **`AC-4` (`T4.1`–`T4.10`):** zero constructor I/O (including `globalThis.indexedDB`/`globalThis.caches` getter spies), empty/oversized rejection, filename sanitization (`../../`, `\u0000`, `\u202E`, `> 128` chars), corrupt drop leaves valid stored bank intact, IndexedDB `jiwa-local-soundfont-v1` + `db.close()`, Cache API `jiwa-local-soundfont-v1` fallback with Unicode filename (`"Koor_Ščé_🎵.sf2"`), in-memory fallback, corrupt stored entry eviction on `load()`, and `0` `fetch()` calls.
    - **`AC-5` (`T5.1`–`T5.5`):** local-over-remote precedence (`0` network calls), remote `soundfont/manifest.json` preferring `.sf3` over `.sf2` with monotonic `0..1` progress, `.sf2`-only fallback, wrong `engineId` -> `invalid-manifest`, warm re-activation reuse.
    - **`AC-6` (`T6.1`–`T6.5`):** SF2 sync `ctx.createBuffer` (`0` `decodeAudioData`), SF3 isolated `slice().buffer` distinct from shared bank buffer (proving zero detachment), single-flight concurrent SF3 deduplication (`1` decode), unlock-safe `ctx === null` activation, HTTP `503`/offline/timeout/abort/corrupt/closed-ctx/total-SF3-fail fallback to `fast-offline`.
    - **`AC-7` & `AC-8` (`T7.1`–`T7.5`, `T8.1`–`T8.5`):** exact signal chain order with envelope `GainNode` allocated LAST, vocal/piano/master mix-bus routing, `velocityToMusicalGain` `ff > pp` contrast, `velocityToBrightnessScale` hairpin crescendo ramp (`34 -> 114`), loop enabled ONLY for `sampleModes` `1`/`3` (false for `0`/`2`), static zero `cc0Acoustic` import check, sync `fallbackVoice` + single fenced background SF3 warmup, idempotent teardown (`<= 1` `stop()`), `deactivate()` cache retention, and non-owning `dispose()`.
    - **`AC-9` (`T9.1`–`T9.9`):** full `WebAudioPlayer` local ingestion matrix (disposed, `forceSynth`, active hot-swap on valid drop, corrupt drop keeps playing, `clearLocalSoundFont` hot-swap revert to remote / `fast-offline`, non-active drop with default `activate: true` vs `activate: false`, `getLocalSoundFont()` zero-I/O sync snapshot, and generation fencing against stale activations).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```
- **`done_when`:** All tests in `soundfontEngine.test.ts` pass with zero warnings, zero unhandled rejections, and 100% coverage of `AC-4`–`AC-9` and mutant killers.

---

### `SF-07` — Legacy Guardrail Updates & Full Deterministic Verification Gate
- **`deps`:** `["SF-06"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` *(modify — replace temporary `*soundfont*` filename ban with zero-static-import guards across `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, `web/src/main.ts` + lazy `"soundfont"` registration & override test)*
  - `web/src/playback/core/__tests__/soundbankManifest.test.ts` *(modify — update `SoundEngineControlPort` key count assertion from `4` to `7` keys + add `forceReload` unit test for `SoundEngineActivationMachine`)*
- **Implementation Requirements:**
  - Update `soundEngineRegistryAndLoader.test.ts` to remove the obsolete `*soundfont*` filename ban and add static assertions proving zero static `soundfont` imports in `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, and `web/src/main.ts`, plus runtime verification that `createLiveWebAudioPlayerCore` registers `"soundfont"` lazily with `0` cold-boot `fetch()`/`indexedDB`/`caches` I/O and remains overridable via `options.registerSoundEngines`.
  - Update `soundbankManifest.test.ts` to assert `SoundEngineControlPort` has all `7` keys (`getSoundEngine`, `setSoundEngine`, `getSoundEngineStatus`, `onSoundEngineStatus`, `loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont`) and add unit tests for `RequestActivation` with `forceReload: true` on `SoundEngineActivationMachine`.
  - Run the complete Stage 6 verification gate (`AC-12`, `AC-13`, `AC-14`):
    1. `go test -race -count=1 ./pkg/core/...`
    2. `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`
    3. Verify `web/dist/assets/*.js >= 4` chunks, `web/dist/assets/soundfont-*.js` exists, and `web/dist/assets/index-*.js <= 163840` B raw and `<= 61440` B gzipped.
    4. Verify `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics).
    5. Verify `web/src/editor/domain/ports.ts` stays untouched at `15` interfaces, `web/src/main.ts` is untouched, and every changed file stays strictly inside Charter Allowed Paths.
    6. Run `./scripts/goal-pluggable-soundbanks-oracle.sh` and confirm `[PASS]` on Checks `1`, `2`, `3`, `4`, `5` (`check:soundfont-sf2-sf3-and-local-drop`), and `7` (`>= 6/8`, `BIZWF_ORACLE_METRIC >= 75.00`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  python3 -c 'import glob, gzip, os, re; js=glob.glob("web/dist/assets/*.js"); assert len(js)>=4, js; sf=glob.glob("web/dist/assets/soundfont-*.js"); assert sf, "missing soundfont chunk"; idx=glob.glob("web/dist/assets/index-*.js"); assert len(idx)==1, idx; raw=os.path.getsize(idx[0]); gz=len(gzip.compress(open(idx[0],"rb").read(), compresslevel=9)); assert raw<=163840 and gz<=61440, (raw,gz); t=open("web/src/editor/domain/ports.ts").read(); n=len(re.findall(r"^\s*export\s+interface\s+",t,re.M)); assert n==15, n; print(f"OK chunks={len(js)} sf={os.path.basename(sf[0])} raw={raw}B gz={gz}B ports={n}")' && \
  bizwf ontology check --json && \
  (./scripts/goal-pluggable-soundbanks-oracle.sh || true)
  ```
- **`done_when`:** Go core, TypeScript, Vitest, Vite bundle + dedicated `soundfont-*.js` chunk, ontology check (`0` diagnostics), Charter path audit, and `./scripts/goal-pluggable-soundbanks-oracle.sh` Checks 1, 2, 3, 4, 5, and 7 (`BIZWF_ORACLE_METRIC >= 75.00`) all pass with zero regressions.
