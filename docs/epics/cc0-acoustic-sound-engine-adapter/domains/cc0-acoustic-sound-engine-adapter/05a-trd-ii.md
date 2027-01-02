# 05a. TRD II — Domain & Essential Complexity Design (`cc0-acoustic-sound-engine-adapter`)

> **Epic:** `cc0-acoustic-sound-engine-adapter` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `cc0-acoustic-sound-engine-adapter` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`cc0-acoustic-sound-engine-adapter`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-cc0-acoustic-sound-engine-adapter-state.excalidraw](../../diagrams/05a-cc0-acoustic-sound-engine-adapter-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_playback` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `pkg/core/**`, or `web/public/audio/**`)  
> **Exclusive Write Scope:** `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/cc0AcousticCatalog.ts`, `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts`, `web/src/playback/adapters/cc0AcousticEngine.ts`, `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today switching to the acoustic sample engine drops back to built-in sound because no catalog matches velocity layers and no adapter plays remote recordings. This design isolates zone-bound validation, six-key zone matching, loop math, and hairpin envelope math in pure zero-I/O modules while keeping remote fetches, decoding, and voice teardown inside a lazy adapter. Musicians keep instant offline startup with zero upfront downloads, hear natural dynamic swells on real recordings, and fall back smoothly when a zone is missing or offline.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Manifest Bounds** | Optional `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi` via shared `readOptionalInt` (`~360` LOC) |
| **Pure Zone Catalog** | `core/cc0AcousticCatalog.ts` (`~270` LOC): 6-key matcher, `[0.25, 4.0]` rate clamp, expression & loop VOs |
| **Lazy Engine Adapter** | `adapters/cc0AcousticEngine.ts` (`<= 450` LOC): 2-stage activate, `<= 4` concurrency, `slice(0)` decode, sync fallback |
| **Expressive DSP** | `BufferSource -> Lowpass Filter (brightness hairpin) -> Envelope Gain (last) -> Part Mix Bus` |
| **Lazy Chunk & Wiring** | Dynamic `import("./cc0AcousticEngine")`, `cc0-acoustic-*.js` Rollup chunk, `0` cold-boot I/O |
| **Verification & Oracle** | `purity.test.ts`, `bizwf ontology check`, Vitest, Vite bundle budget, `>= 5/8` (`62.50%`) oracle |

---

## Worked Example (Online Activation, Dynamic Hairpins, Mid-Session Organ Warmup & Offline Recovery)

Trace choir director Sari rehearsing a `16`-bar SATB and piano score online, adding an organ piece mid-session, and returning offline:

1. **Instant Cold Boot (`0` I/O):** `createLiveWebAudioPlayerCore()` registers `"cc0-acoustic"` via `createLazyCc0AcousticEngineLoader(...)` before `options?.registerSoundEngines`. Startup performs `0` network calls, `0` cache reads, `0` `AudioContext` allocations, and adds `0 B` to `index-*.js`.
2. **Two-Stage Activation:** Sari activates `"cc0-acoustic"` with her score loaded. The registry dynamically loads `cc0-acoustic-*.js`, Stage 1 verifies `cc0/manifest.json` via `Cc0AcousticCatalog.fromManifest()`, and Stage 2 fetches and decodes only the `6` missing zones at concurrency `<= 4` while emitting monotonic progress from `0.0` to `1.0`.
3. **Expressive Hairpin Playback:** A soprano note swells from `pp` (`34`) to `ff` (`114`) at `A4` (`69`). `Cc0AcousticCatalog` selects `choir-a4-loop` at rate `1.0` with sample-rate loop bounds; `Cc0NoteExpression` computes calibrated musical gain and brightness cutoffs (`2849 Hz -> 4825 Hz`), driving `linearRampToValueAtTime` into the vocal mix bus.
4. **Synchronous Fallback & Background Warmup:** Sari loads a second score adding an uncached `organ` part. Beat `1` plays immediately through `fallbackVoice` with `0` awaits while `Cc0AcousticEngine` triggers `1` single-flight background fetch-and-decode fenced by `activeAbortController`.
5. **Offline Reuse & HTTP `503` Recovery:** After `deactivate()`, `catalog` and `decodedBuffers` remain warm so switching back takes `0` fetches. On an uncached cold session hitting HTTP `503`, Stage 1 returns `{ ok: false, reason: "http-error" }` and `SoundEngineRegistry` degrades cleanly to `fast-offline` with `0` unhandled rejections.

---

## 1. First-Principles Domain Invariants

Before naming any Web Audio node, Rollup rule, or cache backend, the `cc0-acoustic-sound-engine-adapter` domain is governed by three formal state machines (`SD-1`, `SD-2`, `SD-3`) and six irreducible domain invariants:

```text
SD-1 (Engine Lifecycle): EngineState x (Activate | ManifestSettled | ZonesSettled | Deactivate | Dispose) -> EngineState' U Error
SD-2 (Zone Decode):      ZoneState   x (RequestZone | JoinWaiter | DecodeOk | DecodeErr | WaiterAbort)     -> ZoneState'
SD-3 (Note & Teardown):  VoiceState  x (ScheduleNote | DuplicateId | Ended | Cancel | FadeOut | StopAll)   -> VoiceState'
```

![Layer-3 Domain & Adapter State Machines](../../diagrams/05a-cc0-acoustic-sound-engine-adapter-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-cc0-acoustic-sound-engine-adapter-state.excalidraw](../../diagrams/05a-cc0-acoustic-sound-engine-adapter-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Zero Cold-Boot I/O & Chunk Isolation (`AC-9`, `AC-11`, `AC-12`):**
   - Constructing `Cc0AcousticEngine`, registering `"cc0-acoustic"` in `liveRuntime.ts`, or booting `createLiveWebAudioPlaybackRuntime()` MUST execute `0` network fetches, `0` `caches.open()` calls, and `0` `AudioContext` allocations.
   - Neither `liveRuntime.ts` nor `soundEngineRegistry.ts` may statically import `cc0AcousticEngine.ts` or `cc0AcousticCatalog.ts`; Rollup MUST emit a dedicated `cc0-acoustic-*.js` chunk without inflating `index-*.js` or `playback-*.js`.
2. **Parse-Don't-Validate Manifest Zone Bounds (`AC-1`):**
   - Optional `minVelocity`, `maxVelocity`, `minMidi`, and `maxMidi` fields MUST be integers in `[0, 127]` when supplied, MUST reject inverted pairs (`minVelocity > maxVelocity` or `minMidi > maxMidi`) with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`, MUST allow single-sided bounds without synthesizing missing peers, and MUST keep `rootMidi` independent of `[minMidi, maxMidi]`.
3. **Deterministic Six-Key Zone Selection & Two-Octave Rate Clamp (`AC-2`, `AC-3`):**
   - `Cc0AcousticCatalog` requires `manifest.engineId === "cc0-acoustic"` and `>= 1` playable zone (recognized canonical family + integer `rootMidi`). It never substitutes a missing family with another instrument; it returns `undefined` so the adapter falls back synchronously.
   - Matching evaluates candidate zones by strict six-key ascending lexicographic rank, clamps `2^((midiPitch - rootMidi) / 12)` strictly to `[0.25, 4.0]`, and plans score assets via attack `velocity` deduplicated by `asset.id` in ascending `manifestIndex` order.
4. **Two-Stage Activation, Detachment Safety & Monotonic Progress (`AC-4`, `AC-5`, `AC-6`):**
   - Stage 1 always verifies the manifest before any asset fetch. Stage 2 checks `audioSession.getAudioContext()` **before** fetching any missing zone (`0` wasted fetches when context is `null` or `"closed"`), skips audio-context lookup entirely when `0` zones need decoding, caps concurrent fetches/decodes at `<= 4`, clones every buffer via `buffer.slice(0)` before `decodeAudioData`, and guarantees monotonically non-decreasing `onProgress` fractions in `[0, 1]` tagged with `engineId: "cc0-acoustic"`.
   - Partial zone failures still activate when `>= 1` required zone is available; `0` decoded required zones or any Stage 1 failure returns a typed failure triggering `SoundEngineRegistry` fallback to `fast-offline`.
5. **Calibrated Loudness, Brightness Hairpins & Shared Mix Bus (`AC-7`):**
   - Every decoded note routes through `AudioBufferSourceNode -> Lowpass BiquadFilterNode -> Envelope GainNode (allocated last) -> WebAudioPartMixBusAdapter` (vocal parts to `vocalInput`, non-vocal parts to `pianoInput`, fallback to `getMasterNode()`).
   - Start and end gains come strictly from `velocityToMusicalGain(vel, 0.9)`; start and end cutoffs scale base cutoff by `velocityToBrightnessScale(vel)` clamped to `[200, 18000]` Hz with `linearRampToValueAtTime` whenever `|endCutoffHz - startCutoffHz| > 1` Hz. Loop offsets divide by `asset.sampleRate ?? audioBuffer.sampleRate` and clamp to `[0, audioBuffer.duration]`.
6. **Synchronous Audio Thread, Bounded Warmup & Non-Owning Teardown (`AC-8`):**
   - `scheduleNote()` is strictly synchronous (`0` awaits). Undecoded zones delegate immediately to `fallbackVoice` and trigger at most `1` single-flight background decode fenced by `activeAbortController`; non-abort failures enter session `failedZones` (preventing retry storms and cleared on next `activate()`).
   - Voice teardown uses idempotent `stopped` flags (`<= 1` `source.stop()` call per voice). `deactivate()` retains `catalog` and `decodedBuffers`; `dispose()` clears only local state and **never** disposes shared collaborators (`soundbankLoader`, `audioSession`, or `mixBus`).

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core Module Layout & `purity.test.ts` Compliance

All essential domain logic lives in two strictly pure modules under `web/src/playback/core/`:

| Pure Core File | Target LOC | Allowed Imports | Responsibility |
| :--- | :---: | :--- | :--- |
| **`core/soundbankManifest.ts`** | `~360` (`<= 500`) | `./errors` | Optional zone-bounds validation (`readOptionalInt`), VOs, deeply frozen manifest |
| **`core/cc0AcousticCatalog.ts`** | `~270` (`<= 500`) | `../../contracts/playback`, `./errors`, `./soundbankManifest`, `./studioBankCatalog`, `./studioExpression`, `./timbrePresets` | `Cc0AcousticCatalog`, 6-key matcher, `[0.25, 4.0]` rate clamp, `Cc0LoopBounds` VO, `Cc0NoteExpression` VO |

**Static Purity Gate (`web/src/playback/core/__tests__/purity.test.ts`):** Both files MUST stay `<= 500` LOC and contain **zero** occurrences (including inside error strings after comment stripping) of forbidden tokens: `window`, `document`, `AudioContext`, `webkitAudioContext`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`, `fetch(`, `requestAnimationFrame`, `setInterval`, `setTimeout`, `performance`, `__jiwaCore`, `engraver`, `editor`, `ScoreDTO`, or duplicate `Rational`.

### 2.2 Optional Zone Bounds in `core/soundbankManifest.ts`

Extract one shared helper `readOptionalInt(obj, key, min, max, label): number | undefined` and reuse it across `rootMidi`, `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi`, `loopStartSample`, and `loopEndSample`:

```ts
function readOptionalInt(
  obj: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  label: string
): number | undefined {
  if (!hasOwn(obj, key) || obj[key] === undefined) return undefined;
  return readInt(obj, key, min, max, label);
}
```

- **Pair ordering invariants:**
  - If `minVelocity !== undefined && maxVelocity !== undefined && minVelocity > maxVelocity`, throw `PlaybackDomainError("ErrInvalidPlaybackPlan", `${label}.minVelocity (${minVelocity}) must not exceed maxVelocity (${maxVelocity})`)`.
  - If `minMidi !== undefined && maxMidi !== undefined && minMidi > maxMidi`, throw `PlaybackDomainError("ErrInvalidPlaybackPlan", `${label}.minMidi (${minMidi}) must not exceed maxMidi (${maxMidi})`)`.
- **Sparse & partial compatibility:** Only spread `minVelocity`, `maxVelocity`, `minMidi`, and `maxMidi` onto the frozen `SoundbankManifestAsset` when supplied (`"minVelocity" in asset === false` for legacy sparse manifests). Keep `rootMidi` optional and independent of `[minMidi, maxMidi]`.

### 2.3 Pure Multi-Zone Catalog & DSP Value Objects (`core/cc0AcousticCatalog.ts`)

#### A. Canonical Family Normalization

Normalize `raw.trim().toLowerCase()` through a read-only alias table (returning `undefined` for unrecognized metadata labels like `"metadata-readme"`):

| Canonical `StudioBankFamily` | Accepted Raw Aliases (Case-Insensitive) |
| :--- | :--- |
| **`choir`** | `choir`, `vocal`, `vocals`, `voice`, `voices` |
| **`strings`** | `strings`, `string` |
| **`brass`** | `brass` |
| **`woodwinds`** | `woodwinds`, `woodwind` |
| **`piano`** | `piano` |
| **`organ`** | `organ` |
| **`percussion`** | `percussion` |

#### B. Strict Manifest Indexing (`Cc0AcousticCatalog.fromManifest`)

1. Reject `manifest.engineId !== "cc0-acoustic"` with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`.
2. Iterate `manifest.assets` with `manifestIndex = 0..N-1`:
   - Skip assets lacking `asset.family`, unrecognized by `normalizeCc0Family(asset.family)`, or lacking a finite integer `rootMidi` in `[0, 127]`.
   - Default omitted bounds to `minMidi = asset.minMidi ?? 0`, `maxMidi = asset.maxMidi ?? 127`, `minVelocity = asset.minVelocity ?? 0`, `maxVelocity = asset.maxVelocity ?? 127`.
   - Freeze each `Cc0AcousticZone` and bucket by canonical `StudioBankFamily`.
3. Reject catalogs with `0` indexed playable zones with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`.
4. Preserve deterministic `orderedFamilies` following `ALL_STUDIO_FAMILIES` order.

#### C. Deterministic Six-Key Resolution & Rate Clamping

`resolve(instrument, midiPitch, velocity)` executes in `O(|zones_family|)` with zero allocations beyond the frozen match object:

1. Return `undefined` if `!Number.isFinite(midiPitch) || midiPitch < 0 || midiPitch > 127`.
2. Map `instrument` via `normalizeCc0Family(instrument)` (covers all `InstrumentKind` and `StudioBankFamily` values). Look up `zones = zonesByFamily.get(family)`; if absent, return `undefined` (zero cross-family substitution).
3. Clamp velocity: `clampedVel = !Number.isFinite(velocity) ? 0 : Math.max(0, Math.min(127, velocity))`.
4. Score each candidate zone with range-distance helper `rangeDist(v, lo, hi) = v < lo ? lo - v : v > hi ? v - hi : 0` and pick the unique minimum across the six-key tuple:

| Rank | Key Formula | Tie-Break Guarantee |
| :---: | :--- | :--- |
| **1** | `rangeDist(midiPitch, z.minMidi, z.maxMidi)` | In-range pitch zones win over extrapolated zones |
| **2** | `rangeDist(clampedVel, z.minVelocity, z.maxVelocity)` | Matching dynamic layer beats closer root in wrong layer |
| **3** | `Math.abs(midiPitch - z.rootMidi)` | Minimizes pitch-shift inside matched range |
| **4** | `Math.abs(clampedVel - (z.minVelocity + z.maxVelocity) / 2)` | Picks closest velocity center on gaps or overlaps |
| **5** | `(z.maxMidi - z.minMidi) + (z.maxVelocity - z.minVelocity)` | Explicit narrow zone beats wildcard `[0, 127]` |
| **6** | `z.rootMidi`, then `z.manifestIndex` | 100% deterministic ordering on identical zones |

5. Compute clamped playback rate:
   `playbackRate = Math.max(0.25, Math.min(4.0, Math.pow(2, (midiPitch - best.rootMidi) / 12)))`.

#### D. Deduplicated Score Asset Planning (`requiredAssetsFor`)

For each `event` in `events`: call `this.resolve(event.instrument, event.midiPitch, event.velocity)` (strictly attack `velocity`, never `endVelocity`). Skip `undefined` matches without throwing, deduplicate by `match.asset.id` recording `match.zone.manifestIndex`, and return assets sorted by ascending `manifestIndex`.

#### E. Pure DSP Calculation Value Objects (`Cc0LoopBounds` & `Cc0NoteExpression`)

Keeping loop-offset and hairpin-envelope math inside immutable pure Value Objects in `core/cc0AcousticCatalog.ts` eliminates anemic DTOs and keeps `Cc0AcousticEngine` focused solely on Web Audio orchestration:

- **`Cc0LoopBounds.fromAsset(asset, decodedSampleRate, bufferDurationSec)`:**
  - Uses `rate = asset.sampleRate ?? decodedSampleRate`.
  - Returns `{ enabled: false, startSec: 0, endSec: 0 }` when `asset.loop !== true`, `rate <= 0`, `bufferDurationSec <= 0`, or either `loopStartSample` / `loopEndSample` is missing.
  - Converts `startSec = clamp(loopStartSample / rate, 0, bufferDurationSec)` and `endSec = clamp(loopEndSample / rate, 0, bufferDurationSec)`.
  - Enables looping (`enabled: true`) **iff** `endSec > startSec`.
- **`Cc0NoteExpression.forNote(family, midiPitch, velocity, endVelocity, durationSec, timbre?)`:**
  - Computes `startGain = velocityToMusicalGain(velocity, 0.9)` and `endGain = velocityToMusicalGain(endVelocity, 0.9)`.
  - When `timbre` is provided: uses `TimbreProfileVO.fromDTO(timbre)` for `freq = 440 * 2^((midiPitch - 69)/12)`, `lpf = timbreVo.computeBrightnessFilter(freq)`, `adsr = timbreVo.computeAdsr(durationSec)`, `vibrato = timbreVo.computeVibrato()`, and scales `lpf.cutoffHz` by `velocityToBrightnessScale(velocity)` and `velocityToBrightnessScale(endVelocity)` clamped to `[200, 18000]` Hz.
  - When `timbre` is absent: uses `StudioExpressionProfile.forFamily(family)` with `baseMidHz = (lpfMinHz + lpfMaxHz) * 0.5`, `pitchBoost = clamp(2^((midiPitch - 60) / 36), 0.65, 1.65)`, `baseCutoffHz = baseMidHz * pitchBoost`, scales by `velocityToBrightnessScale(velocity)` / `velocityToBrightnessScale(endVelocity)` clamped to `[200, 18000]` Hz, `lpfQ = profile.lpfQ`, `attackSec = profile.computeAttackSec(durationSec)`, `releaseSec = profile.computeReleaseSec()`, `gainFloor = 0.0001`, `vibrato = null`.
  - Exposes `shouldRampFilter(): boolean` (`Math.abs(this.endCutoffHz - this.startCutoffHz) > 1`) and `releaseEndSec(startSec, durationSec): number`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Lazy Acoustic Engine Adapter (`adapters/cc0AcousticEngine.ts`, `<= 450` LOC)

`Cc0AcousticEngine` implements both `SoundEnginePlugin` (`id = "cc0-acoustic"`) and `VoiceRendererPort` with zero constructor I/O:

#### A. Stage 1 & Stage 2 Activation Protocol (`SD-1`)

1. **Guards:** If `this.disposed`, return `{ ok: false, reason: "disposed", detail }`. If `options.signal.aborted`, return `{ ok: false, reason: "cancelled", detail }`.
2. **Reset session failure isolation:** Clear `this.failedZones.clear()` at the beginning of every `activate()` call so previously failed background warmups can retry cleanly on re-activation (`AC-8`).
3. **Unified monotonic progress tracker:**
   - Maintain `highWaterFraction = 0` across the entire `activate()` call.
   - Determine `hasEvents = (options.events?.length ?? 0) > 0`.
   - When `hasEvents` is `true`, Stage 1 manifest progress maps into `[0, 0.05]`; when `hasEvents` is `false`, Stage 1 maps into `[0, 1.0]`.
   - Every emitted `SoundbankProgressEvent` is forced to carry `engineId: "cc0-acoustic"` and `fraction = Math.max(highWaterFraction, rawFraction)` (clamped to `[0, 1]`), updating `highWaterFraction` and wrapping `options.onProgress` in `try/catch`.
4. **Stage 1 (Manifest verification):**
   - If `this.catalog === null`, invoke `soundbankLoader.loadManifest(this.manifestPath, { signal: options.signal, engineId: "cc0-acoustic", onProgress })`.
   - Check `this.disposed` and `options.signal.aborted` immediately on return.
   - On `!res.ok`: map `res.reason` through `toPluginFailureReason(res.reason)` (narrowing `mapLoaderFailureToFallbackReason` cleanly) and return `{ ok: false, reason, detail: res.detail }`.
   - Validate via `Cc0AcousticCatalog.fromManifest(res.manifest)`; catch `PlaybackDomainError` and return `{ ok: false, reason: "invalid-manifest", detail: err.message }`.
5. **Stage 2 (Score-driven zone prefetch):**
   - Compute `required = this.catalog.requiredAssetsFor(options.events ?? [])` and `missing = required.filter((a) => !this.decodedBuffers.has(a.id))`.
   - **Zero-missing shortcut (`T4.2`, `T4.4`):** If `missing.length === 0`, emit completion `fraction: 1` (only if Stage 1 emitted `< 1`), arm a fresh `activeAbortController`, set `this.active = true`, and return `{ ok: true }` with **`0` `loadAsset` calls and `0` `audioSession.getAudioContext()` calls**.
   - **Closed/missing AudioContext fast-fail (`T6.4`):** When `missing.length >= 1`, inspect `const ctx = this.audioSession.getAudioContext()` **before** issuing any `loadAsset` call. If `!ctx || ctx.state === "closed"`, return `{ ok: false, reason: "activation-failed", detail: "AudioContext unavailable or closed" }`.
   - **Bounded concurrency pool (`<= maxConcurrentLoads`, default `4`):** Track per-asset `loadedBytes` across `missing` (`totalMissingBytes = sum(a.bytes)`), scaling Stage 2 progress monotonically from `stage2Base = highWaterFraction` to `1.0`. Run up to `Math.min(maxConcurrentLoads, missing.length)` async workers pulling from a shared index cursor, each calling `loadAndDecodeZone(asset, ctx, options.signal, onAssetProgress)`.
   - **Post-pool settlement:**
     - If `this.disposed`, return `{ ok: false, reason: "disposed", detail }`.
     - If `options.signal.aborted`, return `{ ok: false, reason: "cancelled", detail }`.
     - Count `available = required.filter((a) => this.decodedBuffers.has(a.id)).length`.
     - If `available >= 1`: emit final `fraction: 1` if `missing.every((a) => this.decodedBuffers.has(a.id))` (or final monotonic tick), arm fresh `activeAbortController`, set `this.active = true`, and return `{ ok: true }` (partial failure survives!).
     - If `available === 0`: return `{ ok: false, reason: firstFailureReason ?? "activation-failed", detail: firstFailureDetail }`.

#### B. Per-Zone Single-Flight & Detachment-Safe Decode (`SD-2`)

Each in-flight zone in `this.inFlightDecodes: Map<string, InFlightZoneDecode>` owns one shared `AbortController` and a `Set<ZoneWaiter>`:

- Concurrent callers for the same `asset.id` join `entry.waiters` (`1` `loadAsset` call total).
- When a caller's `AbortSignal` fires, detach only that waiter, resolve it to `{ ok: false, reason: "cancelled" }`, and call `entry.controller.abort()` **iff `entry.waiters.size === 0`**.
- Always clone `assetRes.buffer.slice(0)` before invoking `deps.decodeAudioData` or `ctx.decodeAudioData` so the caller's or cache's `ArrayBuffer` is never detached (`T5.4`).
- Support both modern Promise-returning `ctx.decodeAudioData(buf)` and legacy callback `ctx.decodeAudioData(buf, onSuccess, onError)` using a single `settled` guard flag so browsers implementing both cannot resolve twice.
- On decode success (when not disposed): store `AudioBuffer` in `this.decodedBuffers.set(asset.id, buffer)` and delete from `this.failedZones`.
- On non-abort fetch or decode error (when not disposed and `!entry.controller.signal.aborted`): add `asset.id` to `this.failedZones` so background warmups do not cause retry storms. Never add aborted/cancelled transfers to `this.failedZones`.

#### C. Synchronous Note Scheduling, DSP Graph & Idempotent Teardown (`SD-3`)

1. **Synchronous gate (`0` awaits):** If `this.disposed || !this.active || !this.catalog`, call `this.fallbackVoice.scheduleNote(cmd)` and return.
2. **Zone match & warmup:** Resolve `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument` and `match = this.catalog.resolve(effectiveInstrument, cmd.midiPitch, cmd.velocity)`. If `!match`, delegate synchronously to `this.fallbackVoice.scheduleNote(cmd)` and return.
3. **Cache check:** Look up `audioBuffer = this.decodedBuffers.get(match.asset.id)`. If absent:
   - Delegate immediately to `this.fallbackVoice.scheduleNote(cmd)`.
   - If `!this.failedZones.has(match.asset.id)`, call `this.startBackgroundWarmup(match.asset)` (checks open `AudioContext`, reuses `inFlightDecodes`, fenced by `this.activeAbortController?.signal`, swallows errors cleanly with `.catch(() => {})`).
   - Return synchronously.
4. **Audio graph & mix-bus routing (`T7.1`–`T7.5`):**
   - Look up `ctx = this.audioSession.getAudioContext()`; if `!ctx || ctx.state === "closed"`, return.
   - Look up `inputs = this.mixBus.getPartInputs(cmd.partId)` and `dest = inputs ? (effectiveInstrument === "vocal" ? inputs.vocalInput : inputs.pianoInput) : this.mixBus.getMasterNode()`; if `!dest`, return.
   - If `this.activeVoices.has(cmd.voiceId)`, stop and disconnect the previous voice cleanly (`T8.3`).
   - Build `expr = Cc0NoteExpression.forNote(match.family, cmd.midiPitch, cmd.velocity, cmd.endVelocity, cmd.durationSec, cmd.timbre)` and `loopBounds = Cc0LoopBounds.fromAsset(match.asset, audioBuffer.sampleRate, audioBuffer.duration)`.
   - Allocate nodes in exact order:
     1. `source = ctx.createBufferSource()` (`buffer`, `playbackRate.setValueAtTime(match.playbackRate, startSec)`, `loop`/`loopStart`/`loopEnd` when `loopBounds.enabled`).
     2. `filter = ctx.createBiquadFilter()` (`type = "lowpass"`, `Q.setValueAtTime(expr.lpfQ, startSec)`, `frequency.setValueAtTime(expr.startCutoffHz, startSec)`, and `frequency.linearRampToValueAtTime(expr.endCutoffHz, noteEndSec)` **iff `expr.shouldRampFilter()`**).
     3. Optional vibrato `lfo` + `lfoGain` **ONLY** when `expr.vibrato?.enabled && "detune" in source && source.detune != null`.
     4. Envelope `gain = ctx.createGain()` allocated **LAST** (ramp `gainFloor -> startGain` over `attackSec`, `startGain -> endGain` to `noteEndSec`, release ramp to `0.0001` at `releaseEndSec`).
   - Wire `source -> filter -> gain -> dest`, start `source` (and `lfo`) at `startSec`, stop at `releaseEndSec + 0.005`, register `activeVoices.set(cmd.voiceId, entry)`, and attach idempotent `source.onended` cleanup.
5. **Lifecycle teardown & ownership (`T8.3`–`T8.5`):**
   - `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` always forward to `this.fallbackVoice` and stop matching tracked voices via idempotent `stopped` flags (`<= 1` `source.stop()` call per voice).
   - `deactivate(releaseFadeSec)` sets `this.active = false`, aborts and clears `this.activeAbortController`, calls `this.stopAll(releaseFadeSec)`, and **retains** `this.catalog` and `this.decodedBuffers`.
   - `dispose()` sets `this.disposed = true`, `this.active = false`, aborts `this.activeAbortController` and every entry in `this.inFlightDecodes`, stops and force-disconnects all tracked voices, forwards `this.fallbackVoice.stopAll(this.releaseFadeSec)`, clears `activeVoices`, `decodedBuffers`, `inFlightDecodes`, `failedZones`, and `catalog = null`, and **NEVER** invokes `.dispose()` or `.close()` on `soundbankLoader`, `audioSession`, or `mixBus`.

### 3.2 Lazy Wiring, Barrel Hygiene & Rollup Chunk Split (Phase 3)

| File | Exact Change | Guardrail |
| :--- | :--- | :--- |
| **`adapters/soundEngineRegistry.ts`** | Export `LazyCc0AcousticEngineLoaderDeps` and `createLazyCc0AcousticEngineLoader` using `await import("./cc0AcousticEngine")` | Currently `472` LOC -> keep total strictly `<= 500` LOC; zero static acoustic imports |
| **`liveRuntime.ts`** | Register `"cc0-acoustic"` in `createLiveWebAudioPlayerCore` **before** `options?.registerSoundEngines?.(...)` | Allows test/host overrides; `0` cold-boot fetches or `AudioContext` calls |
| **`index.ts`** | Re-export `Cc0AcousticCatalog`, `buildCc0AcousticCatalog`, `normalizeCc0Family`, `CC0_MIN_PLAYBACK_RATE`, `CC0_MAX_PLAYBACK_RATE`, `Cc0LoopBounds`, `Cc0NoteExpression`, `Cc0AcousticEngine`, `DEFAULT_CC0_MANIFEST_PATH`, `createLazyCc0AcousticEngineLoader`, and types | Verified `0` production modules import `web/src/playback/index.ts`; entry chunk stays flat |
| **`web/vite.config.ts`** | Add `CC0_ACOUSTIC_RE = /\/src\/playback\/(core\/cc0AcousticCatalog|adapters\/cc0AcousticEngine)(\.|$)/` returning `"cc0-acoustic"` **before** `if (id.includes("/src/playback/")) return "playback";` | Emits dedicated `web/dist/assets/cc0-acoustic-*.js` chunk |
| **`soundEngineRegistryAndLoader.test.ts`** | Narrow non-test filename check to forbid `*soundfont*` only; add static checks verifying `liveRuntime.ts` & `soundEngineRegistry.ts` never statically import `cc0AcousticEngine` or `cc0AcousticCatalog` | Keeps Oracle Check 5 reserved for Epic 4 while guarding chunk split |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 ISP & DIP Verification (`<= 4` Methods, Zero New Port Bloat)

Zero interfaces are added to `web/src/playback/ports.ts` or `web/src/editor/domain/ports.ts` (remains strictly at `15` interfaces). Every consumer-owned port exercised by `Cc0AcousticEngine` honors `ISP <= 4` and `DIP`:

| Consumer-Owned Port (`web/src/playback/ports.ts`) | Method Count | Role in Epic 3 |
| :--- | :---: | :--- |
| **`SoundEnginePlugin`** | `4` (`+ readonly id`) | Implemented by `Cc0AcousticEngine` (`activate`, `getVoiceRenderer`, `deactivate`, `dispose`) |
| **`VoiceRendererPort`** | `4` | Implemented by `Cc0AcousticEngine` and injected `fallbackVoice` |
| **`SoundbankLoaderPort`** | `3` | Consumed by `Cc0AcousticEngine` for manifest + Cache API asset fetching |
| **`SoundEngineRegistrar`** | `1` | Used by `liveRuntime.ts` to register `"cc0-acoustic"` lazily |

### 4.2 Frozen Domain & Adapter Schemas

```ts
// web/src/playback/core/soundbankManifest.ts (extended optional fields)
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

// web/src/playback/core/cc0AcousticCatalog.ts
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

// web/src/playback/adapters/cc0AcousticEngine.ts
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

// web/src/playback/adapters/soundEngineRegistry.ts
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

### 4.3 Activation Failure Mapping Table

| Failure Condition | Returned `SoundEnginePluginActivateResult` | Registry Outcome |
| :--- | :--- | :--- |
| Engine already disposed | `{ ok: false, reason: "disposed", detail }` | Fallback to `fast-offline` |
| Caller `options.signal.aborted` | `{ ok: false, reason: "cancelled", detail }` | Superseded / `fast-offline` |
| Manifest loader HTTP `503` / `404` / `offline` / `timeout` | Mapped via `mapLoaderFailureToFallbackReason` | Fallback to `fast-offline` |
| Wrong `engineId` or `0` playable zones in manifest | `{ ok: false, reason: "invalid-manifest", detail }` | Fallback to `fast-offline` |
| Missing/closed `AudioContext` with `>= 1` missing zone | `{ ok: false, reason: "activation-failed", detail }` | Fast-fail (`0` asset fetches) |
| Partial zone decode failure (`>= 1` required zone ready) | `{ ok: true }` | Active; failed zones use sync fallback |
| Total zone decode failure (`0` required zones decoded) | `{ ok: false, reason: firstReason or "activation-failed", detail }` | Fallback to `fast-offline` |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Domain Enforcement |
| :--- | :--- |
| **III. Config** | Remote URLs resolve strictly via `SoundbankLoaderPort` (`VITE_SOUNDBANK_BASE_URL` or override); `manifestPath` defaults to `"cc0/manifest.json"` and is injectable via `Cc0AcousticEngineDeps`. |
| **IV. Backing Services** | Remote CC0 audio host and Cache API (`jiwa-soundbanks-v1`) remain behind `SoundbankLoaderPort`; zero binary audio is committed to `web/public/audio/**`. |
| **VI. Stateless Pure Core** | `core/soundbankManifest.ts` and `core/cc0AcousticCatalog.ts` hold zero I/O, zero timers, and zero mutable module state; all caches live on explicit `Cc0AcousticEngine` instances. |
| **IX. Disposability** | Synchronous, idempotent `dispose()` aborts in-flight decodes, stops and disconnects active audio nodes, clears local caches, and leaves shared container collaborators untouched. |
| **XI. Fault Isolation** | Throwing `onProgress` callbacks, closed `AudioParam`s, already-stopped sources, partial decode errors, and offline/503 responses are contained with `0` unhandled rejections. |
| **12-Factor Agent Oracles** | Deterministic Vitest suites (`cc0AcousticCatalog.test.ts`, `cc0AcousticEngine.test.ts`), `purity.test.ts`, `bizwf ontology check`, Vite chunk/budget gate, and `goal-pluggable-soundbanks-oracle.sh` (`>= 5/8`, `62.50%`). |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type encapsulates real musical and security invariants with rich behavior — zero anemic `0`-method data structs and zero leaky adapter-owned domain logic:

- **Aggregate / Indexed Domain Catalog (`Cc0AcousticCatalog` in `core/cc0AcousticCatalog.ts`):** Constructed solely through the validating factory `Cc0AcousticCatalog.fromManifest(manifest)` (rejecting wrong engine IDs and empty zone sets). Owns the indexed family-to-zone map and encapsulates canonical alias normalization, six-key deterministic zone matching (`resolve()`), two-octave rate clamping, and manifest-ordered score planning (`requiredAssetsFor()`), plus `families()`, `hasFamily()`, and `zonesForFamily()`.
- **Value Objects (`SoundbankBaseUrl`, `SoundbankAssetPath`, `Cc0NoteExpression`, `Cc0LoopBounds`):** Immutable parse-don't-validate and DSP calculation types. `Cc0NoteExpression.forNote(...)` computes calibrated musical gain, brightness-scaled filter cutoffs, ADSR timings, vibrato metadata, and hairpin ramp eligibility (`shouldRampFilter()`); `Cc0LoopBounds.fromAsset(...)` computes sample-rate-aware clamped loop seconds (`enabled`, `startSec`, `endSec`).
- **Specification (`SoundbankManifestSpecification` in `core/soundbankManifest.ts`):** Centralizes pre-parse JSON byte ceilings, prototype-pollution guards, optional zone-bounds ordering (`minVelocity <= maxVelocity`, `minMidi <= maxMidi`), and deep freezing (`parseAndFreeze()`).
- **Adapter & Strategy (`Cc0AcousticEngine` in `adapters/cc0AcousticEngine.ts`):** Adapts remote CC0 multi-velocity sample packs to the consumer-owned `SoundEnginePlugin` (`4` methods) and `VoiceRendererPort` (`4` methods) strategy ports without leaking Web Audio types into `core/` or `ports.ts`.
- **Lazy Dynamic Factory (`createLazyCc0AcousticEngineLoader` in `adapters/soundEngineRegistry.ts`):** Encapsulates code-split `await import("./cc0AcousticEngine")` instantiation behind `SoundEngineLoader`, isolating the `cc0-acoustic-*.js` Rollup chunk from cold boot.
