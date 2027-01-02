# 05a. TRD II — Domain & Essential Complexity Design (`soundfont-sf2-sf3-engine`)

> **Epic:** `soundfont-sf2-sf3-engine-and-local-drop` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `soundfont-sf2-sf3-engine` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`soundfont-sf2-sf3-engine`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-soundfont-sf2-sf3-engine-state.excalidraw](../../diagrams/05a-soundfont-sf2-sf3-engine-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_playback` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `pkg/core/**`, or `web/public/audio/**`)  
> **Exclusive Write Scope:** `web/src/playback/core/soundfontParser.ts`, `web/src/playback/core/soundfontCatalog.ts`, `web/src/playback/core/soundEngineMachine.ts`, `web/src/playback/core/__tests__/soundfontParser.test.ts`, `web/src/playback/core/__tests__/soundbankManifest.test.ts`, `web/src/playback/adapters/soundfontLocalStore.ts`, `web/src/playback/adapters/soundfontEngine.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/adapters/__tests__/soundfontEngine.test.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`, `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today selecting the SoundFont engine falls back immediately because no RIFF SF2/SF3 binary parser, local browser persistence adapter, or SoundFont player exists yet. This design isolates RIFF binary parsing, DoS bounds, one-based GM program mapping, six-key zone selection, and hairpin expression math in pure zero-I/O modules while keeping IndexedDB/Cache persistence, zero-detachment SF2/SF3 decoding, and Web Audio teardown inside lazy adapters in a dedicated `soundfont` chunk. Musicians keep instant zero-I/O offline startup, play hosted packs or personal files privately with calibrated dynamics, and recover cleanly on corrupt files or network outages.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure SF2/SF3 Parser** | `core/soundfontParser.ts` (`~300` LOC, `<= 500` LOC): RIFF/`sfbk`, SF2 PCM & SF3 Vorbis (`0x10`), `128 MiB` & DoS caps |
| **Pure GM Catalog & DSP** | `core/soundfontCatalog.ts` (`~200` LOC, `<= 500` LOC): 1-based GM `- 1`, 4-step cascade, 6-key rank, `[0.25, 4.0]` rate, zero `cc0` imports |
| **Fault-Isolated Local Store** | `adapters/soundfontLocalStore.ts` (`<= 320` LOC): zero constructor I/O, atomic pre-persist validation, IndexedDB -> Cache API -> Memory |
| **Lazy SoundFont Engine** | `adapters/soundfontEngine.ts` (`<= 450` LOC): local-over-remote, SF2 sync PCM, SF3 isolated `slice().buffer` single-flight decode, mix-bus DSP |
| **Control Port & Hot-Swap** | Segregated `LocalSoundFontControlPort` (`3` methods) composed into `SoundEngineControlPort` (`7` keys), `forceReload` fencing, shared lazy store |
| **Lazy Chunk & Oracle** | `SOUNDFONT_RE` before `/src/playback/` -> `soundfont-*.js`, `0` static cold-boot imports, `goal-pluggable-soundbanks-oracle.sh >= 6/8` (`75.00%`) |

---

## Worked Example (Offline Cold Boot, Hosted SF3 Pack, Personal SF2 Drop, Corrupt Drop & HTTP 503 Recovery)

Trace choirmaster Raka rehearsing a `16`-bar SATB and piano score:

1. **Instant Offline Cold Boot (`0` I/O):** `createLiveWebAudioPlayerCore()` creates one memoized dynamic loader for `SoundfontLocalStore` and registers `"soundfont"` via `createLazySoundfontEngineLoader(...)` before `options?.registerSoundEngines`. Startup runs `0` `fetch()`, `0` `indexedDB.open()`, `0` `caches.open()`, `0` `AudioContext` calls, and adds `0 B` to `index-*.js`.
2. **Hosted SF3 Activation:** Raka selects `"soundfont"`. `LazySoundEngineRegistry` dynamically imports the isolated `soundfont-*.js` chunk. `SoundfontEngine.activate()` checks `localStore.load()` first (`null`), then fetches `soundfont/manifest.json` (`engineId === "soundfont"`) and streams the preferred `.sf3` asset via `SoundbankLoaderPort` with monotonic progress from `0.0` to `1.0`.
3. **Personal SF2 File Drop & Live Hot-Swap:** Raka drops a `24 MB` choir `.sf2` file via `player.loadLocalSoundFont(buf, "Choir.sf2")`. `SoundfontLocalStore` sanitizes the filename, clones the buffer, validates it via `parseSoundFont`, and persists it to IndexedDB (`jiwa-local-soundfont-v1`) with `0` server uploads. Because `"soundfont"` is already active, `WebAudioPlayer` dispatches `activate("soundfont", events, { forceReload: true })`; `SoundEngineActivationMachine` bumps `generation`, aborts pending work, and `SoundfontEngine` detects the new `sourceKey`, clears old voices and decoded samples, and activates the local bank.
4. **Expressive Hairpin Playback:** A soprano note with `PartTimbrePlan.midiProgram = 53` (one-based Choir Aah) swells from `pp` (`34`) to `ff` (`114`). `SoundfontCatalog` converts `53 -> 52` (zero-based preset `52`), selects the best melodic zone (skipping percussion `bank === 128`), computes a clamped playback rate, and `SoundFontNoteExpression` drives `velocityToMusicalGain` and `velocityToBrightnessScale` hairpin ramps through `WebAudioPartMixBusAdapter`.
5. **Corrupt Drop, Clear & HTTP `503` Recovery:** Dropping corrupted bytes returns `{ ok: false, reason: "invalid-soundfont" }` before touching IndexedDB, leaving the working choir bank playing untouched. Calling `clearLocalSoundFont()` wipes storage and triggers `forceReload: true`, reverting cleanly to the hosted pack—or falling back to `fast-offline` with `0` unhandled rejections if the host returns HTTP `503`.

---

## 1. First-Principles Domain Invariants

Before naming any Web Audio node, IndexedDB transaction, or Rollup chunk rule, the `soundfont-sf2-sf3-engine` domain is governed by three formal state machines (`SD-1`, `SD-2`, `SD-3`) and seven irreducible domain invariants:

```text
SD-1 (Activation & Hot-Swap): EngineState x (Activate | ForceReload | LocalResolved | RemoteResolved | Parsed | Deactivate | Dispose) -> EngineState' U Error
SD-2 (Decode & Local Store):  SampleState x (DecodeSF2 | RequestSF3 | JoinWaiter | DecodeOk | DecodeErr | WaiterAbort)                 -> SampleState'
                              StoreState  x (ValidateDrop | PersistIDB | FallbackCache | FallbackMemory | LoadVerify | Clear)          -> StoreState' U Error
SD-3 (Note & Teardown):       VoiceState  x (ScheduleNote | DuplicateId | Ended | Cancel | FadeOut | StopAll)                          -> VoiceState'
```

![Layer-3 Domain & Adapter State Machines](../../diagrams/05a-soundfont-sf2-sf3-engine-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-soundfont-sf2-sf3-engine-state.excalidraw](../../diagrams/05a-soundfont-sf2-sf3-engine-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Zero Cold-Boot I/O & Strict Chunk Isolation (`AC-4`, `AC-10`, `AC-13`):**
   - Constructing `SoundfontLocalStore`, `SoundfontEngine`, `LazySoundEngineRegistry`, `WebAudioPlayer`, or `createLiveWebAudioPlaybackRuntime()` MUST perform `0` `fetch()`, `0` `indexedDB.open()`, `0` `caches.open()`, `0` `globalThis.indexedDB`/`globalThis.caches` reads, and `0` `AudioContext` allocations.
   - `web/src/main.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, and `web/src/playback/webAudioPlayer.ts` MUST contain zero static imports of any `soundfont*` module. Rollup MUST emit a dedicated `soundfont-*.js` chunk with zero cross-chunk coupling to `cc0-acoustic`.
2. **Parse-Don't-Validate Hostile Binary Defense (`AC-1`, `AC-2`):**
   - Every untrusted `.sf2`/`.sf3` binary passes through `parseSoundFont()` once before persistence or playback. All container sizes, chunk strides, nesting depth (`<= 4`), chunk counts (`<= 256`), monotonic bag/generator indices, byte/frame ranges, `OggS` SF3 headers, and DoS ceilings (`<= 128 MiB`, `2048` presets, `4096` instruments, `65,536` bags, `262,144` generators, `16,384` samples) are verified deterministically, throwing only `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` and never an uncaught `RangeError`.
3. **Exact SF2 PCM vs. SF3 Vorbis Semantics & Zero Buffer Detachment (`AC-1`, `AC-6`):**
   - Bank format is `"sf3"` when `ifil.major >= 3` or any playable sample sets `(sampleType & 0x10) !== 0`, else `"sf2"`; per-sample decode dispatches on `sample.isCompressed` so hybrid banks work seamlessly.
   - SF2 samples use 16-bit frame indices (`* 2` bytes) and absolute loop frames minus effective start, decoded synchronously via `ctx.createBuffer(...)` (`0` `decodeAudioData` calls). SF3 samples use byte offsets into `smpl` validated for `"OggS"` magic and already-relative loop frames, decoded lazily via `decodeAudioData` on an **isolated copy** (`smplBytes.slice(start, end).buffer`) with single-flight per-sample deduplication so the shared bank `ArrayBuffer` is never detached.
4. **One-Based GM Conversion, Melodic Cascade & Rate Clamp (`AC-3`):**
   - `PartTimbrePlan.midiProgram` (`1..128`) converts to zero-based SF2 presets via `clampInt(midiProgram - 1, 0, 127)`. Preset resolution excludes percussion (`bank === 128`) across all four cascade tiers so single-instrument user-dropped banks always sound. Playback rate folds sample-rate mismatches and clamps strictly to `[0.25, 4.0]`.
5. **Atomic Pre-Persist Local Storage & Local-Over-Remote Precedence (`AC-4`, `AC-5`):**
   - Local drops validate size, sanitize filenames (`<= 128` chars), clone defensively, and parse via `parseSoundFont` **before** writing storage; corrupt drops return `invalid-soundfont` without disturbing any working bank. Storage degrades cleanly across `IndexedDB -> isolated Cache API (jiwa-local-soundfont-v1) -> in-memory` with `0` server uploads.
   - On activation, any valid local SoundFont always takes precedence over remote manifest fetching (`0` network calls).
6. **Generation-Fenced Hot-Swap & Lock Dominance (`AC-9`):**
   - `SoundEngineActivationMachine` supports optional `forceReload?: boolean` on `RequestActivation` so dropping or clearing a local bank while `"soundfont"` is already `ready` increments `generation`, aborts superseded work, and re-runs `plugin.activate()`. `forceSynth: true` always dominates: `loadLocalSoundFont` rejects with `force-synth-locked` without writing storage, while `clearLocalSoundFont` clears storage and stays in `fast-offline`.
7. **Audio-Thread Synchrony, Expressive Parity & Non-Owning Teardown (`AC-7`, `AC-8`):**
   - `scheduleNote()` is strictly synchronous (`0` awaits); unready/missing/failed zones delegate immediately to `fallbackVoice` while triggering at most `1` fenced background SF3 decode per `shdrIndex`. Every decoded note routes through `AudioBufferSourceNode -> Lowpass BiquadFilterNode (velocityToBrightnessScale hairpin ramp) -> Envelope GainNode (allocated last, velocityToMusicalGain) -> WebAudioPartMixBusAdapter`. `deactivate()` retains bank and sample cache; `dispose()` clears only local caches and never disposes shared collaborators.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core Module Layout & `purity.test.ts` Compliance

All essential domain logic lives in three strictly pure modules under `web/src/playback/core/`:

| Pure Core File | Target LOC | Allowed Imports | Responsibility |
| :--- | :---: | :--- | :--- |
| **`core/soundfontParser.ts`** | `~300` (`<= 500`) | `./errors` | `SoundFontBinarySpecification`, RIFF/`sfbk` container parser, SF2/SF3 table & bounds validator, `ParsedSoundFont` VO |
| **`core/soundfontCatalog.ts`** | `~200` (`<= 500`) | `../../contracts/playback`, `./errors`, `./soundfontParser`, `./studioExpression`, `./timbrePresets` | `SoundfontCatalog`, 1-based GM `- 1`, 4-step melodic cascade, 6-key rank, `[0.25, 4.0]` rate, `SoundFontLoopBounds` & `SoundFontNoteExpression` VOs |
| **`core/soundEngineMachine.ts`** | `~220` (`<= 500`) | `../ports` | `SoundEngineActivationMachine` with optional `forceReload?: boolean` generation-fenced hot-swap |

**Static Purity Gate (`web/src/playback/core/__tests__/purity.test.ts`):** Every non-test `.ts` file under `web/src/playback/core/` MUST stay `<= 500` LOC and contain **zero** occurrences (including inside error strings after comment stripping) of forbidden tokens: `window`, `document`, `AudioContext`, `webkitAudioContext`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`, `fetch(`, `requestAnimationFrame`, `setInterval`, `setTimeout`, `performance`, `__jiwaCore`, `engraver`, `editor`, `ScoreDTO`, or duplicate `Rational`.

### 2.2 Pure RIFF/`sfbk` SF2 & SF3 Parser (`core/soundfontParser.ts`)

#### A. Container Walk & Security Bounds (`SoundFontBinarySpecification`)

1. **Input normalization & size cap:** Accept `ArrayBuffer | Uint8Array` and optional `{ maxBytes?: number }` (default `MAX_SOUNDFONT_BYTES = 134_217_728` = `128 MiB`). View input as zero-copy `Uint8Array` (respecting `byteOffset` and `byteLength`). Reject `byteLength === 0`, `byteLength < 12`, or `byteLength > maxBytes` (`>` not `>=`, so exact `maxBytes` passes).
2. **RIFF header:** Require ASCII `"RIFF"` at `[0..4]`, `riffSize = view.getUint32(4, true)`, `"sfbk"` at `[8..12]`, and `8 + riffSize <= byteLength` (guarding against uint32 overflow by comparing in JS safe numbers and requiring `riffSize >= 4`).
3. **Bounded recursive chunk traversal (`depth <= 4`, `totalChunks <= 256`):**
   - Walk `[12, 8 + riffSize)`. For each subchunk: require `offset + 8 <= end`, read 4-byte `fourcc` and `size = view.getUint32(offset + 4, true)`, require `offset + 8 + size <= end`.
   - Advance by word-aligned `padded = size + (size & 1)` and compute `nextOffset = offset + 8 + padded`; assert `nextOffset > offset && nextOffset <= end + 1` (rejecting zero-advance or overflowed chunk sizes).
   - Reject duplicate `INFO`, `sdta`, or `pdta` `LIST` chunks and duplicate required subchunks (`smpl`, `phdr`, `pbag`, `pgen`, `inst`, `ibag`, `igen`, `shdr`).
   - Inside `INFO`: read optional `ifil` (`4` bytes: `u16le major`, `u16le minor`, defaulting to `2.1` when absent) and optional `INAM` (null-terminated ASCII/Latin-1 trimmed string).
   - Inside `sdta`: capture `smplBytes = bytes.subarray(dataStart, dataStart + size)` (**zero-copy view** — `smplBytes.buffer === bytes.buffer`); ignore optional `sm24` safely.
   - Inside `pdta`: require all seven tables (`phdr`, `pbag`, `pgen`, `inst`, `ibag`, `igen`, `shdr`) with exact strides and `>= 1` terminal sentinel record:

| Table | Record Stride | Minimum Bytes | Count Cap (non-sentinel) | Key Monotonicity / Integrity Rule |
| :--- | :---: | :---: | :---: | :--- |
| **`phdr`** | `38` B | `76` B (`>= 2` recs) | `<= 2048` | `bagNdx` monotonic `0 <= b[i] <= b[i+1] <= pbagCount` |
| **`pbag`** | `4` B | `4` B (`>= 1` rec) | `<= 65,536` | `genNdx` monotonic `0 <= g[i] <= g[i+1] <= pgenCount` |
| **`pgen`** | `4` B | `0` B | `<= 262,144` | `(u16le oper, u16le/i16le amount)` |
| **`inst`** | `22` B | `44` B (`>= 2` recs) | `<= 4096` | `bagNdx` monotonic `0 <= b[i] <= b[i+1] <= ibagCount` |
| **`ibag`** | `4` B | `4` B (`>= 1` rec) | `<= 65,536` | `genNdx` monotonic `0 <= g[i] <= g[i+1] <= igenCount` |
| **`igen`** | `4` B | `0` B | `<= 262,144` | `(u16le oper, u16le/i16le amount)` |
| **`shdr`** | `46` B | `92` B (`>= 2` recs) | `<= 16,384` | Validated per-sample against `smplBytes.byteLength` |

#### B. Sample Header Validation & Hybrid SF2/SF3 Classification

Parse `shdr` records `0 .. shdrCount - 2` (excluding terminal `EOS` sentinel):
- `isRom = (sampleType & 0x8000) !== 0`: record metadata (`isRom` / skip during zone assembly; never validate or emit into playable zones).
- `isCompressed = (sampleType & 0x10) !== 0`:
  - **SF2 PCM (`!isCompressed && !isRom`):** `smplFrameCount = Math.floor(smplBytes.byteLength / 2)`. Require `start < end && end <= smplFrameCount`. Loop bounds in `shdr` are absolute sample-frame indices (`startLoop`, `endLoop`).
  - **SF3 Vorbis (`isCompressed && !isRom`):** `start` and `end` are **byte offsets** into `smplBytes`. Require `start < end && end <= smplBytes.byteLength && (end - start) >= 4` and exact 4-byte `"OggS"` magic (`0x4f, 0x67, 0x67, 0x53`) at `smplBytes[start..start+4]`. `startLoop` and `endLoop` are **already relative frames** from sample start (never decrement by `start`).
- **Bank format classification:** `format = versionMajor >= 3 || samples.some((s) => !isRom(s) && s.isCompressed) ? "sf3" : "sf2"`.

#### C. Generator Subset, Bag `0` Global Inheritance & Layer Intersection

Supported SF2.01 generators:
- `0`: `startAddrsOffset` (i16), `1`: `endAddrsOffset` (i16), `2`: `startloopAddrsOffset` (i16), `3`: `endloopAddrsOffset` (i16)
- `4`: `startAddrsCoarseOffset` (`i16 * 32768`), `12`: `endAddrsCoarseOffset` (`i16 * 32768`), `45`: `startloopAddrsCoarseOffset` (`i16 * 32768`), `50`: `endloopAddrsCoarseOffset` (`i16 * 32768`)
- `41`: `instrument` (u16, terminating preset bag), `43`: `keyRange` (`lo = u8, hi = u8`), `44`: `velRange` (`lo = u8, hi = u8`)
- `51`: `coarseTune` (i16 semitones), `52`: `fineTune` (i16 cents), `53`: `sampleID` (u16, terminating instrument bag), `54`: `sampleModes` (u16), `58`: `overridingRootKey` (i16; active iff `0 <= v <= 127`)

Inheritance & assembly rules:
- For each preset (or instrument), if `bag 0` lacks terminating generator `41` (or `53`), treat `bag 0` as the **global zone** whose generators inherit into bags `1..k-1`; child bag generators override global generators.
- When combining a preset zone with an instrument zone:
  - Intersect key range `[max(pMinKey, iMinKey), min(pMaxKey, iMaxKey)]` and velocity range `[max(pMinVel, iMinVel), min(pMaxVel, iMaxVel)]`; skip the combined zone cleanly if either intersection is empty (`min > max`).
  - Sum tuning offsets: `coarseTune = pCoarse + iCoarse`, `fineTune = pFine + iFine`.
  - Keep instrument-layer `sampleModes`, `overridingRootKey`, and fine+coarse sample offsets (`startOffset = fine0 + coarse4`, `endOffset = fine1 + coarse12`, `startLoopOffset = fine2 + coarse45`, `endLoopOffset = fine3 + coarse50`).
  - Validate `instrument` index `< instCount` and `sampleID` index `< sampleCount`; skip ROM samples (`(sampleType & 0x8000) !== 0`).
  - For SF2 PCM zones, validate `effectiveStart = sample.start + startOffset` and `effectiveEnd = sample.end + endOffset` satisfy `0 <= effectiveStart < effectiveEnd <= smplFrameCount`.
- Freeze the resulting `ParsedSoundFont` (presets, zones, and samples). Reject SoundFonts with `0` playable presets/zones with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`.

### 2.3 Pure GM Catalog, Zone Ranking & DSP Value Objects (`core/soundfontCatalog.ts`)

#### A. One-Based GM Program Conversion & Four-Step Melodic Cascade

`PartTimbrePlan.midiProgram` in `jiwa` is **one-based (`1..128`)** while SF2 presets are **zero-based (`0..127`)**:

- Target program when `midiProgram !== undefined && Number.isFinite(midiProgram)`: `targetProgram = clampInt(Math.round(midiProgram) - 1, 0, 127)`.
- Canonical zero-based defaults and GM family ranges (zero-based):

| `InstrumentKind` | Canonical Zero-Based Default | Zero-Based GM Family Range |
| :--- | :---: | :---: |
| **`piano`** | `0` (Acoustic Grand Piano) | `0..7` |
| **`organ`** | `19` (Church / Pipe Organ) | `16..23` |
| **`strings`** | `48` (String Ensemble 1) | `40..51` |
| **`vocal`** | `52` (Choir Aahs) | `52..55` |
| **`brass`** | `60` (French Horn) | `56..63` |
| **`woodwind`** | `71` (Clarinet) | `64..79` |

- Filter playable melodic presets to `preset.bank !== 128 && preset.zones.length > 0`, sorted ascending by `(bank, preset)`.
- **Four-step cascade (`selectPreset`):**
  1. Exact match for `targetProgram`: prefer `bank === 0`, else lowest melodic `bank`.
  2. Canonical `InstrumentKind` default program: prefer `bank === 0`, else lowest melodic `bank`.
  3. Nearest `Math.abs(p.preset - targetProgram)` inside the instrument's zero-based GM family range (tie-break by `bank === 0` / lowest `bank`, then lowest `preset`).
  4. First playable melodic preset (`bank !== 128`) sorted by `(bank, preset)` — guarantees single-instrument user-dropped `.sf2`/`.sf3` files always sound.

#### B. Six-Key Deterministic Zone Ranking & Rate/Loop Value Objects

Given `(preset, midiPitch, velocity)`:
- Return `undefined` if `!Number.isFinite(midiPitch) || midiPitch < 0 || midiPitch > 127`.
- Clamp velocity to `[0, 127]`. Resolve effective `rootKey = zone.rootKey >= 0 && zone.rootKey <= 127 ? zone.rootKey : (sample.originalPitch === 255 ? 60 : clampInt(sample.originalPitch, 0, 127))`.
- Rank candidate zones ascending by the exact 6-key tuple:
  1. `rangeDist(midiPitch, z.minKey, z.maxKey)`
  2. `rangeDist(clampedVel, z.minVelocity, z.maxVelocity)`
  3. `Math.abs(midiPitch - effectiveRootKey)`
  4. `Math.abs(clampedVel - (z.minVelocity + z.maxVelocity) / 2)`
  5. `(z.maxKey - z.minKey) + (z.maxVelocity - z.minVelocity)`
  6. `z.zoneIndex`
- **Sample-rate folding & playback-rate clamp:**
  - Web Audio `createBuffer` supports sample rates in `[8000, 96000]`. Define `SAFE_MIN_SR = 8000`, `SAFE_MAX_SR = 96000`.
  - `rawSr = sample.sampleRate > 0 ? sample.sampleRate : 44100`; `bufferSampleRate = clamp(rawSr, SAFE_MIN_SR, SAFE_MAX_SR)`; `srRatio = rawSr / bufferSampleRate`.
  - `totalCents = (midiPitch - effectiveRootKey) * 100 + zone.coarseTune * 100 + zone.fineTune + sample.pitchCorrection`.
  - `playbackRate = clamp(srRatio * Math.pow(2, totalCents / 1200), 0.25, 4.0)`.
- **Loop bounds (`SoundFontLoopBounds` VO):**
  - Loop enabled **only** when `zone.sampleModes === 1 || zone.sampleModes === 3`.
  - For SF2 PCM: `effectiveStart = sample.start + zone.startOffset`, `effectiveEnd = sample.end + zone.endOffset`, `loopStartFrame = sample.startLoop + zone.startLoopOffset - effectiveStart`, `loopEndFrame = sample.endLoop + zone.endLoopOffset - effectiveStart`.
  - For SF3 Vorbis: `effectiveStart = sample.start`, `effectiveEnd = sample.end` (byte offsets), `loopStartFrame = sample.startLoop`, `loopEndFrame = sample.endLoop` (already relative frames).
  - `SoundFontLoopBounds.resolveForBuffer(match, decodedSampleRate, bufferLength, bufferDurationSec)` clamps `[loopStartFrame, loopEndFrame]` into `[0, bufferLength]`, converts to seconds via `frame / decodedSampleRate`, clamps to `[0, bufferDurationSec]`, and sets `enabled: true` **iff** `match.loopEnabled && endSec > startSec`.
- **Expressive DSP (`SoundFontNoteExpression` VO + `computeSoundFontNoteExpression`):**
  - Imports **directly** from `./studioExpression` (`velocityToMusicalGain`, `velocityToBrightnessScale`, `StudioExpressionProfile`) and `./timbrePresets` (`TimbreProfileVO`) — **zero imports from `./cc0AcousticCatalog`**.
  - Computes `startGain = velocityToMusicalGain(velocity, 0.9)`, `endGain = velocityToMusicalGain(endVelocity, 0.9)`, `startCutoffHz` / `endCutoffHz` scaled by `velocityToBrightnessScale` clamped to `[200, 18000]` Hz, `shouldRampFilter = Math.abs(endCutoffHz - startCutoffHz) > 1`, `lpfQ`, `attackSec`, `releaseSec`, `gainFloor = 0.0001`, and optional `vibrato` from `TimbreProfileVO`.
- **Score sample planning (`requiredSampleIndicesFor(events, partTimbres?)`):**
  - Maps `partId -> PartTimbrePlan` from `partTimbres`, resolves each event via `this.resolve(timbre?.instrument ?? ev.instrument, ev.midiPitch, ev.velocity, timbre?.midiProgram)`, deduplicates `match.sample.index`, and returns indices sorted ascending.

### 2.4 Generation-Fenced `forceReload` in `core/soundEngineMachine.ts`

Extend `RequestActivation` command with `readonly forceReload?: boolean`:
- In `handleRequest(engineId, isRegistered, forceReload = false)`:
  - `forceSynth` lock still dominates first (`forceSynth && engineId !== "fast-offline"` -> fallback `force-synth-locked`).
  - Only short-circuit as idempotent no-op when `!forceReload && this.phase === "ready" && engineId === prior`.
  - When `forceReload === true` and `engineId === prior && this.phase === "ready"` (for any non-`fast-offline` registered engine): increment `this.generation += 1`, set `this.setFields(prior, engineId, "loading")`, and return `[{ type: "AbortPending" }, { type: "NotifyStatus", status: this.status() }, { type: "InvokeLoader", engineId, generation: this.generation }]`.
  - When `PluginActivated` completes for the same `engineId`, `prior === engineId` so `DeactivateOutgoing` is skipped (avoiding self-deactivation after hot-swap).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Fault-Isolated Local Persistence (`adapters/soundfontLocalStore.ts`, `<= 320` LOC)

`SoundfontLocalStore` implements `LocalSoundFontStorePort` (`4` methods: `save`, `load`, `getMetadata`, `clear`):

- **Zero constructor I/O (`T4.1`):** Constructor stores `{ maxBytes, indexedDB, cacheStorage, now }` only — zero calls to `indexedDB.open`, `caches.open`, `fetch`, and zero reads of `globalThis.indexedDB` or `globalThis.caches` until a method is invoked.
- **Filename sanitization (`T4.4`):** Strip `/` and `\`, remove ASCII control characters (`[\u0000-\u001f\u007f]`) and Unicode bidirectional overrides (`[\u202a-\u202e\u2066-\u2069\u200e\u200f]`), collapse/trim whitespace, default to `"local-soundfont.sf2"` if empty, and truncate to `<= 128` characters.
- **Atomic pre-persist validation (`T4.2`, `T4.3`, `T4.5`):**
  1. Reject `buffer.byteLength === 0` -> `{ ok: false, reason: "empty-buffer", detail }`.
  2. Reject `buffer.byteLength > maxBytes` (default `128 MiB`) -> `{ ok: false, reason: "size-limit-exceeded", detail }`.
  3. Clone via `const cloned = buffer.slice(0)` and run `const parsed = parseSoundFont(cloned, { maxBytes })`. Catch `PlaybackDomainError` (or any parse error) -> return `{ ok: false, reason: "invalid-soundfont", detail }` **without touching IndexedDB, Cache API, or in-memory state**.
- **Three-tier fault-isolated storage (`T4.6`–`T4.9`):**
  1. **Tier 1 — IndexedDB:** DB `jiwa-local-soundfont-v1` (version `1`), object store `soundfonts`, key `"active"`. Always call `db.close()` in a `finally` block once each transaction (`oncomplete`/`onerror`/`onabort`) settles.
  2. **Tier 2 — Isolated Cache API:** Cache `jiwa-local-soundfont-v1` (strictly separate from remote `jiwa-soundbanks-v1`), key `https://jiwa.local/soundfont/active`, storing binary body with `Content-Type: application/octet-stream` and `X-Jiwa-Soundfont-Meta: encodeURIComponent(JSON.stringify(meta))` so arbitrary Unicode filenames never throw `TypeError` in `Headers`.
  3. **Tier 3 — In-Memory Fallback:** Always mirror the validated record in memory during `save()` when lower tiers fail, setting `storage: "memory"`, and never reject unhandled on `SecurityError`, `QuotaExceededError`, or missing globals.
- **Re-validation & corrupt eviction on `load()`:** Verify loaded bytes through `parseSoundFont`. If a stored record from IndexedDB or Cache API is corrupted externally, delete it cleanly across tiers and return `null` without throwing.

### 3.2 Lazy SoundFont Engine (`adapters/soundfontEngine.ts`, `<= 450` LOC)

`SoundfontEngine` implements `SoundEnginePlugin` (`id = "soundfont"`) and `VoiceRendererPort`:

- **Activation & local-over-remote precedence (`SD-1`, `AC-5`, `AC-6`):**
  1. Guard `disposed` (`"disposed"`) and `options.signal.aborted` (`"cancelled"`). Reset `failedSamples.clear()`.
  2. **Step 1 (Local first):** Call `const store = await deps.getLocalStore()` and `const localBank = await store.load()`.
     - If `localBank !== null`: set `candidateSourceKey = local:${meta.name}:${meta.bytes}:${meta.updatedAt}` and `0` remote fetches! Notify optional `deps.onLocalMetadataLoaded?.(localBank.metadata)`.
     - If `localBank === null`: notify `deps.onLocalMetadataLoaded?.(null)`, fetch `manifestPath` (default `"soundfont/manifest.json"`) via `soundbankLoader.loadManifest` (map failure via `mapLoaderFailureToFallbackReason`, reject `manifest.engineId !== "soundfont"` with `"invalid-manifest"`), select preferred `.sf3` asset (`asset.format === "sf3"` or `.sf3` extension) else first `.sf2` asset, compute `candidateSourceKey = remote:${manifest.packId}:${asset.id}:${asset.bytes}`, and fetch bytes via `soundbankLoader.loadAsset` only when `candidateSourceKey !== this.sourceKey` (reusing parsed bank & decoded buffers on warm re-activation!).
  3. **Step 2 (Parse & hot-swap):** If `candidateSourceKey !== this.sourceKey || this.catalog === null`:
     - Parse bytes via `parseSoundFont(buffer)` and build `SoundfontCatalog.fromParsed(parsed)` (catching `PlaybackDomainError` -> `{ ok: false, reason: "load-failed", detail }`).
     - Stop active voices, abort in-flight SF3 decodes, clear `decodedSamples` and `failedSamples`, and atomically swap `{ sourceKey, parsed, catalog }`.
  4. **Step 3 (Unlock-safe prefetch):**
     - Check `ctx = audioSession.getAudioContext()`. If `ctx && ctx.state === "closed"`, return `{ ok: false, reason: "activation-failed", detail: "AudioContext closed" }`.
     - If `ctx === null`: bank is parsed & ready; emit monotonic `fraction: 1`, arm `activeAbortController`, mark `active = true`, return `{ ok: true }` (samples decode lazily once `ctx` unlocks).
     - When `ctx` is open: compute `requiredIndices = catalog.requiredSampleIndicesFor(options.events ?? [], options.partTimbres)`. If `requiredIndices.length === 0`, emit `fraction: 1`, mark `active = true`, return `{ ok: true }`.
     - Decode missing required samples (SF2 PCM synchronously via `decodeSf2Pcm`; SF3 Vorbis via single-flight `decodeSf3Sample` pool `<= 4`). Succeed (`{ ok: true }`) if `>= 1` required sample is cached; fail (`{ ok: false, reason: firstReason ?? "activation-failed", detail }`) if `0` required samples decoded.
- **Zero-detachment per-sample decoding (`SD-2`, `AC-6`):**
  - Cache key: `${this.sourceKey}:${sample.index}` (note: when SF2 zones have different generator `startOffset`/`endOffset` on the same `shdr`, key SF2 PCM by `${this.sourceKey}:${sample.index}:${effectiveStart}:${effectiveEnd}` so offset overrides never alias!).
  - **SF2 PCM:** Allocate `ctx.createBuffer(1, frameCount, bufferSampleRate)`, read signed 16-bit LE samples via `DataView.getInt16(byteOffset, true) / 32768`, write to channel `0`. `0` calls to `decodeAudioData`.
  - **SF3 Vorbis:** Slice isolated copy `const isolated = this.parsed.smplBytes.slice(sample.start, sample.end).buffer` (guaranteed `isolated !== this.parsed.smplBytes.buffer`). Deduplicate concurrent decodes in `inFlightDecodes` with ref-counted `AbortController` (abort iff `waiters.size === 0`), supporting both Promise and legacy callback `ctx.decodeAudioData` with a single `settled` guard.
- **Per-note DSP graph & non-owning teardown (`SD-3`, `AC-7`, `AC-8`):**
  - `scheduleNote(cmd)` is 100% synchronous (`0` awaits). Resolve `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument` and `match = catalog.resolve(effectiveInstrument, cmd.midiPitch, cmd.velocity, cmd.timbre?.midiProgram)`.
  - If `!match`, delegate immediately to `fallbackVoice`. If SF2 PCM is uncached and `ctx` is open, decode synchronously via `ctx.createBuffer`; if SF3 is uncached, delegate synchronously to `fallbackVoice` and trigger at most `1` fenced background decode (`activeAbortController`) when `!failedSamples.has(cacheKey)`.
  - Signal chain (identical node allocation order): `AudioBufferSourceNode` (loop via `SoundFontLoopBounds.resolveForBuffer` iff `sampleModes` is `1` or `3`) -> low-pass `BiquadFilterNode` (`frequency.linearRampToValueAtTime` iff `expr.shouldRampFilter`) -> optional vibrato LFO -> envelope `GainNode` allocated **LAST** -> `WebAudioPartMixBusAdapter` (`vocalInput` / `pianoInput` / `getMasterNode()` fallback).
  - Forward `cancelVoicesFrom`, `fadeOutVoice`, `stopAll` to `fallbackVoice` and stop tracked voices idempotently (`<= 1` `source.stop()`). `deactivate()` retains bank and sample caches; `dispose()` clears local caches and **never** disposes `soundbankLoader`, `localStore`, `audioSession`, `mixBus`, or `fallbackVoice`.

### 3.3 Phase 3 Wiring, Shared Lazy Local Store & Rollup Chunk Isolation

| File | Exact Change | Guardrail |
| :--- | :--- | :--- |
| **`ports.ts`** | Add `LocalSoundFontStorageTier`, `LocalSoundFontErrorReason`, `LocalSoundFontMetadata`, `LoadLocalSoundFontOptions`, `LoadLocalSoundFontResult`, `ClearLocalSoundFontResult`, `SoundEngineActivateOptions`, `LocalSoundFontSaveResult`, `LocalSoundFontStoredBank`, `LocalSoundFontClearResult`, `LocalSoundFontStorePort` (`4` methods), `LocalSoundFontControlPort` (`3` methods), compose `SoundEngineControlPort extends LocalSoundFontControlPort` (`7` keys), add optional `options?: SoundEngineActivateOptions` on `SoundEngineRegistry.activate` | 100% type-only (`0` runtime exports); `web/src/editor/domain/ports.ts` untouched at `15` interfaces |
| **`core/soundEngineMachine.ts`** | Add `forceReload?: boolean` on `RequestActivation` | Stays `<= 230` LOC (`purity.test.ts` clean) |
| **`adapters/soundEngineRegistry.ts`** | Forward `options?.forceReload` in `activate()`; export `LazySoundfontEngineLoaderDeps` and `createLazySoundfontEngineLoader` via `await import("./soundfontEngine")` | Currently `492` LOC -> trim verbose formatting so total stays **strictly `<= 500` LOC**; zero static soundfont imports |
| **`webAudioPlayer.ts`** | Inject optional `loadLocalSoundFontStore?: () => Promise<LocalSoundFontStorePort>`, maintain synchronous `localSoundFontMeta` snapshot (`null` at boot / after `dispose`), implement `loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont` per the behavior matrix | Zero static soundfont imports; `0` cold-boot I/O; respects `disposed` & `forceSynth` locks |
| **`liveRuntime.ts`** | Create one single-flight memoized `getLocalSoundFontStore` (`await import("./adapters/soundfontLocalStore")`), share it between `WebAudioPlayer` and `createLazySoundfontEngineLoader`, register `"soundfont"` before `options?.registerSoundEngines` | Guarantees in-memory fallback sharing between player & engine; `0` cold-boot I/O |
| **`index.ts`** | Re-export SoundFont parser, catalog, local store, engine, and lazy loader symbols | Zero production files import `index.ts` |
| **`web/vite.config.ts`** | Add `const SOUNDFONT_RE = /\/src\/playback\/(core\/soundfont\w*|adapters\/soundfont\w*)(\.|$)/;` returning `"soundfont"` strictly **before** `if (id.includes("/src/playback/")) return "playback";` | Emits dedicated `soundfont-*.js`; `index-*.js <= 160 KB` raw / `<= 60 KB` gz |
| **Guardrail Tests** | Update `soundEngineRegistryAndLoader.test.ts` (replace `*soundfont*` filename ban with zero-static-import guards across `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, `web/src/main.ts` + lazy `"soundfont"` registration/override check); update `soundbankManifest.test.ts` (`SoundEngineControlPort` `4 -> 7` keys) | All existing & new Vitest suites green |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 ISP & DIP Compliance (`<= 4` Methods per Interface)

Every newly added or touched consumer-owned interface in `web/src/playback/ports.ts` honors `ISP <= 4` and `DIP` (pure playback domain owns every port; adapters implement them):

| Consumer-Owned Port (`web/src/playback/ports.ts`) | Declared Own Methods | Total Keys | Role in Epic 4 |
| :--- | :---: | :---: | :--- |
| **`LocalSoundFontStorePort`** | `4` | `4` | Lazy browser persistence port (`save`, `load`, `getMetadata`, `clear`) |
| **`LocalSoundFontControlPort`** | `3` | `3` | Segregated local SoundFont control port (`loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont`) |
| **`SoundEngineControlPort`** *(extends `LocalSoundFontControlPort`)* | `4` | `7` | Unified player control contract for Epic 5 UI (`AC-9`, `AC-12`) |
| **`SoundEnginePlugin`** | `4` (`+ readonly id`) | `5` | Implemented by `SoundfontEngine` |
| **`VoiceRendererPort`** | `4` | `4` | Implemented by `SoundfontEngine` and `fallbackVoice` |
| **`SoundbankLoaderPort`** | `3` | `3` | Consumed by `SoundfontEngine` for hosted packs |

### 4.2 Frozen TypeScript Schemas (`web/src/playback/ports.ts` & Core/Adapter Boundaries)

```ts
// web/src/playback/ports.ts (strictly type-only)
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
  readonly activate?: boolean;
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
  | {
      readonly ok: false;
      readonly reason: Exclude<LocalSoundFontErrorReason, "force-synth-locked" | "disposed">;
      readonly detail: string;
    };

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

export interface LocalSoundFontControlPort {
  loadLocalSoundFont(
    buffer: ArrayBuffer,
    name: string,
    options?: LoadLocalSoundFontOptions
  ): Promise<LoadLocalSoundFontResult>;
  clearLocalSoundFont(): Promise<ClearLocalSoundFontResult>;
  getLocalSoundFont(): LocalSoundFontMetadata | null;
}

export interface SoundEngineControlPort extends LocalSoundFontControlPort {
  getSoundEngine(): SoundEngineId;
  setSoundEngine(id: SoundEngineId): Promise<SoundEngineActivationResult>;
  getSoundEngineStatus(): SoundEngineStatus;
  onSoundEngineStatus(cb: (status: SoundEngineStatus) => void): () => void;
}
```

*(Also extend `SoundEnginePluginActivateOptions` with optional `readonly partTimbres?: readonly PartTimbrePlan[]` so `WebAudioPlayer` can pass score timbre programs for accurate SF3 zone prefetching when available, defaulting cleanly to `undefined`.)*

### 4.3 Activation & Local Ingestion Failure Mapping Table

| Condition | Result Returned | Active Engine / Storage Outcome |
| :--- | :--- | :--- |
| Player disposed on `loadLocalSoundFont` / `clearLocalSoundFont` | `{ ok: false, reason: "disposed", detail }` | `0` storage I/O; `getLocalSoundFont() === null` |
| `forceSynth: true` on `loadLocalSoundFont` | `{ ok: false, reason: "force-synth-locked", detail }` | `0` storage writes; stays `fast-offline` |
| `forceSynth: true` on `clearLocalSoundFont` | `{ ok: true, cleared }` | Storage cleared; stays `fast-offline` |
| Empty, `> 128 MiB`, or corrupt `.sf2`/`.sf3` drop | `empty-buffer` / `size-limit-exceeded` / `invalid-soundfont` | Storage untouched; active bank keeps playing |
| Remote manifest wrong `engineId` or no `.sf2`/`.sf3` asset | `{ ok: false, reason: "invalid-manifest", detail }` | Registry falls back to `fast-offline` |
| Remote HTTP `503` / offline / timeout / abort | Mapped via `mapLoaderFailureToFallbackReason` | Registry falls back to `fast-offline` |
| `AudioContext` `null` (not yet unlocked) | `{ ok: true }` after bank parse | Bank ready; zones decode on unlock / `scheduleNote` |
| `AudioContext.state === "closed"` | `{ ok: false, reason: "activation-failed", detail }` | Registry falls back to `fast-offline` |
| Total SF3 decode failure (`0` required zones decoded) | `{ ok: false, reason: firstReason or "activation-failed", detail }` | Registry falls back to `fast-offline` |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Domain Enforcement |
| :--- | :--- |
| **III. Config** | Remote SoundFont packs resolve strictly through `SoundbankLoaderPort` (`VITE_SOUNDBANK_BASE_URL` or override); `manifestPath` defaults to `"soundfont/manifest.json"` and `maxBytes` defaults to `128 MiB`, both injectable for testing. |
| **IV. Backing Services & Privacy** | Hosted packs live behind `SoundbankLoaderPort`; user-dropped `.sf2`/`.sf3` banks persist strictly client-side in `jiwa-local-soundfont-v1` (IndexedDB / isolated Cache API / memory) with `0` server uploads and `0` audio binaries committed to the repo. |
| **VI. Stateless Pure Core** | `core/soundfontParser.ts` and `core/soundfontCatalog.ts` hold zero I/O, zero timers, and zero mutable module state; `SoundEngineActivationMachine` is a pure deterministic reducer. |
| **IX. Disposability** | Synchronous, idempotent `dispose()` aborts in-flight SF3 decodes, stops and disconnects active audio nodes, clears local caches, and leaves shared collaborators (`soundbankLoader`, `localStore`, `audioSession`, `mixBus`, `fallbackVoice`) intact. |
| **XI. Fault Isolation** | Hostile binaries, `SecurityError`/`QuotaExceededError`, corrupt cached entries, throwing `onProgress` callbacks, HTTP `503`/offline errors, and closed `AudioParam`s degrade with `0` unhandled rejections. |
| **12-Factor Agent Oracles** | Deterministic Vitest suites (`soundfontParser.test.ts`, `soundfontEngine.test.ts`), `purity.test.ts`, `bizwf ontology check`, Vite `soundfont-*.js` chunk & budget gate, and `goal-pluggable-soundbanks-oracle.sh` (`>= 6/8`, `75.00%`). |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type encapsulates real musical, binary-security, and lifecycle invariants — zero anemic `0`-method structs and zero domain rules leaked into adapters:

- **Aggregate Root (`SoundEngineActivationMachine` in `core/soundEngineMachine.ts`):** Enforces monotonic generation fencing, `forceSynth` lock dominance, generation-fenced `forceReload` hot-swap transitions, outgoing teardown planning, and terminal disposal through `dispatch(cmd): readonly SoundEngineEffect[]` (`activeEngineId()`, `isDisposed()`, `status()`, `snapshot()`).
- **Indexed Domain Catalog Aggregate (`SoundfontCatalog` in `core/soundfontCatalog.ts`):** Constructed solely via `SoundfontCatalog.fromParsed(parsed)`. Encapsulates one-based GM program conversion (`midiProgram - 1`), four-step melodic preset cascade (excluding `bank === 128`), six-key deterministic zone ranking (`resolve()`), sample-rate folding with `[0.25, 4.0]` rate clamping, and score sample planning (`requiredSampleIndicesFor()`), plus `hasPlayablePresets()` and `melodicPresets()`.
- **Specification (`SoundFontBinarySpecification` in `core/soundfontParser.ts`):** Encapsulates RIFF/`sfbk` container validation, word-alignment overflow guards, nesting/chunk/DoS caps, exact table stride and sentinel verification, SF2 frame vs. SF3 byte-offset + `OggS` magic validation, and global-zone inheritance assembly (`parse(input)`).
- **Immutable Value Objects (`SoundFontLoopBounds`, `SoundFontNoteExpression` in `core/soundfontCatalog.ts`):** Pure domain VOs encapsulating SF2-vs-SF3 loop-frame conversion and duration clamping (`SoundFontLoopBounds.resolveForBuffer(...)`) and calibrated dynamic loudness + brightness hairpin cutoff math (`SoundFontNoteExpression.forNote(...)`, `shouldRampFilter()`, `releaseEndSec(...)`) using `studioExpression.ts` and `timbrePresets.ts` directly.
- **Adapter & Strategy (`SoundfontEngine` and `SoundfontLocalStore` in `adapters/`):** Implement consumer-owned `SoundEnginePlugin` (`4` methods), `VoiceRendererPort` (`4` methods), and `LocalSoundFontStorePort` (`4` methods), isolating IndexedDB, Cache API, `decodeAudioData`, and Web Audio nodes behind pure ports.
- **Lazy Dynamic Factory (`createLazySoundfontEngineLoader` in `adapters/soundEngineRegistry.ts`):** Encapsulates code-split `await import("./soundfontEngine")` instantiation behind `SoundEngineLoader`, isolating `soundfont-*.js` from cold boot and `cc0-acoustic-*.js`.
