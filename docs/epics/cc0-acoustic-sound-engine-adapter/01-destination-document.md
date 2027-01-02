# 01. Destination Document — `cc0-acoustic-sound-engine-adapter`

> **Epic:** `cc0-acoustic-sound-engine-adapter` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, `.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`, Vertical Epic 3)  
> **Workflow Track:** `--type swe` (bounded multi-module playback architecture across `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/cc0AcousticCatalog.ts`, `web/src/playback/adapters/cc0AcousticEngine.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`, and Vitest suites; zero edits to `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `pkg/core/**`, or `web/public/audio/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`

- **Goal:** `pluggable-acoustic-soundbanks-and-dynamic-loudness` (`.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`)
- **Rationale:** Builds directly on the completed pluggable `SoundEngineRegistry` and `LazySoundbankLoader` to deliver the dedicated lazy-loaded `cc0-acoustic` multi-zone/multi-velocity sample playback engine adapter in an isolated Rollup chunk, advancing the goal oracle from `50.00%` (`4/8`) to `62.50%` (`5/8`) while keeping the `soundfont` adapter and UI/E2E cleanly separated into the remaining epic budget.

## Target Paths

- `web/src/playback/core/soundbankManifest.ts`
- `web/src/playback/core/cc0AcousticCatalog.ts`
- `web/src/playback/adapters/cc0AcousticEngine.ts`
- `web/src/playback/adapters/soundEngineRegistry.ts`
- `web/src/playback/liveRuntime.ts`
- `web/src/playback/index.ts`
- `web/vite.config.ts`
- `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts`
- `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts`
- `docs/epics/cc0-acoustic-sound-engine-adapter/**`

## Verification Criteria

- `web/src/playback/core/soundbankManifest.ts` accepts optional multi-velocity and pitch-range zone metadata (`minVelocity`, `maxVelocity`, `minMidi`, `maxMidi`) with strict bounds validation while remaining pure and `<= 500 LOC` (passes `web/src/playback/core/__tests__/purity.test.ts`).
- `web/src/playback/core/cc0AcousticCatalog.ts` purely resolves the closest instrument family, velocity layer, root MIDI zone, and clamped playback rate from validated `cc0-acoustic` `SoundbankManifest` entries with zero browser/WebAudio dependencies.
- `web/src/playback/adapters/cc0AcousticEngine.ts` implements `SoundEnginePlugin` and `VoiceRendererPort` using `LazySoundbankLoader` (manifest + Cache API + streaming progress), decodes needed audio zones via `WebAudioSessionAdapter`, routes every scheduled note through `velocityToMusicalGain`, `velocityToBrightnessScale` (including hairpin cutoff ramps), and the shared `WebAudioPartMixBusAdapter`, and falls back synchronously to built-in audio if a zone is missing or decode fails.
- `web/src/playback/adapters/soundEngineRegistry.ts` and `web/src/playback/liveRuntime.ts` register the `cc0-acoustic` engine via dynamic `import('./cc0AcousticEngine')` with zero cold-boot fetches, zero edits to `web/src/main.ts` or `web/src/editor/domain/ports.ts` (kept at `15` interfaces), and `web/vite.config.ts` splits the cc0 acoustic modules into a dedicated lazy Rollup chunk.
- Vitest suites in `cc0AcousticCatalog.test.ts` and `cc0AcousticEngine.test.ts` verify multi-velocity/multi-pitch zone selection, exponential dynamic loudness and LPF hairpin ramps, Cache API reuse, progress callbacks, HTTP 503/offline fallback to `fast-offline`, and voice cancellation/teardown; `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (entry JS `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks), and `./scripts/goal-pluggable-soundbanks-oracle.sh` pass `check:cc0-acoustic-engine-adapter` (`BIZWF_ORACLE_METRIC >= 62.50`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/public/audio/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
Epic 2 (`pluggable-sound-engine-registry-and-lazy-loader`) delivered the consumer-owned 4-mode `SoundEngineRegistry`, `SoundEngineActivationMachine`, `soundbankManifest.ts`, and `LazySoundbankLoader` (Cache API + streaming progress), lifting `./scripts/goal-pluggable-soundbanks-oracle.sh` to `4/8` (`50.00%`). However, requesting `"cc0-acoustic"` currently falls back with `not-registered` because no dedicated CC0 acoustic sample adapter exists yet:
1. **No Multi-Velocity / Pitch-Range Zone Schema or Pure Resolver:** `SoundbankManifestAsset` (`web/src/playback/core/soundbankManifest.ts`, currently `340 LOC`) only carries `family`, `rootMidi`, `sampleRate`, and loop bounds; it lacks optional velocity-layer (`minVelocity`, `maxVelocity`) and pitch-range (`minMidi`, `maxMidi`) metadata, and there is no pure catalog resolver in `web/src/playback/core/` to map `(instrument, midiPitch, velocity)` to the closest CC0 acoustic zone and clamped playback rate.
2. **No Lazy CC0 Acoustic `SoundEnginePlugin` / `VoiceRendererPort` Adapter:** There is no `cc0AcousticEngine.ts` adapter wired to `SoundbankLoaderPort` (`LazySoundbankLoader`), `WebAudioSessionAdapter`, and `WebAudioPartMixBusAdapter` to lazily fetch a remote `cc0-acoustic` manifest, decode only required zones with Cache API reuse and streaming progress, apply `velocityToMusicalGain` and `velocityToBrightnessScale` (with hairpin ramps), and fall back synchronously when a zone is missing or fails to decode.
3. **No Isolated Rollup Chunk & Lazy Registration Seam:** `web/vite.config.ts`'s `classifyManualChunk` currently routes all `/src/playback/` files into the single `"playback"` chunk, and `liveRuntime.ts` does not yet register `"cc0-acoustic"` via dynamic `import("./cc0AcousticEngine")`. Without an explicit chunk rule placed before `/src/playback/`, CC0 acoustic code would bloat the cold-boot/playback bundle rather than splitting into a dedicated lazy chunk.

### Target Outcome & Measurable Exit Criteria
Deliver a **lazy-loaded `cc0-acoustic` multi-zone/multi-velocity acoustic sample engine adapter** in an isolated Rollup chunk that advances `./scripts/goal-pluggable-soundbanks-oracle.sh` from **`4/8` (`50.00%`)** to **`5/8` (`62.50%`)** (`check:cc0-acoustic-engine-adapter`) with zero cold-boot network/cache I/O, zero entry-bundle regression, and full backward compatibility across all existing playback and Go core tests.

- **Measurable Exit Criteria:**
  1. **Extended Pure Manifest Zone Metadata (`web/src/playback/core/soundbankManifest.ts`):**
     - Add optional `minVelocity`, `maxVelocity`, `minMidi`, and `maxMidi` fields to `SoundbankManifestAsset` with strict integer range validation (`[0, 127]` for MIDI/velocity, `minVelocity <= maxVelocity`, `minMidi <= maxMidi`).
     - Keep `soundbankManifest.ts` pure, backward-compatible with all existing manifests, and `<= 500 LOC` (passing `web/src/playback/core/__tests__/purity.test.ts`).
  2. **Pure Multi-Zone / Multi-Velocity Catalog (`web/src/playback/core/cc0AcousticCatalog.ts`):**
     - Pure, zero-DOM/WebAudio/network module (`<= 500 LOC`) built from a validated `cc0-acoustic` `SoundbankManifest`.
     - Resolves `(instrument, midiPitch, velocity)` to the closest instrument family, velocity layer, root MIDI zone, and clamped playback rate (preventing extreme pitch-shift artifacts), and computes the deduplicated set of required manifest assets for a `TimedEvent[]` list.
  3. **Lazy CC0 Acoustic Engine Adapter (`web/src/playback/adapters/cc0AcousticEngine.ts`):**
     - Implements `SoundEnginePlugin` (`id: "cc0-acoustic"`) and `VoiceRendererPort` using `SoundbankLoaderPort` (`LazySoundbankLoader`) for manifest + asset fetching (Cache API reuse, streaming `onProgress`, `AbortSignal` cancellation).
     - Decodes needed audio zones via `WebAudioSessionAdapter` using detached-safe `ArrayBuffer.slice(0)` copies, deduplicates concurrent zone decodes, and routes every scheduled note through `velocityToMusicalGain`, `velocityToBrightnessScale` (including hairpin cutoff ramps from `cmd.velocity` to `cmd.endVelocity`), and `WebAudioPartMixBusAdapter` (`getPartInputs` / `getMasterNode`).
     - Falls back synchronously to the built-in `fallbackVoice` if a zone is not yet decoded, missing from the manifest, or fails to decode — never blocking the audio lookahead loop — and cleanly cancels/fades/disconnects active voices on `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, `deactivate`, and `dispose`.
  4. **Lazy Dynamic Registration & Dedicated Rollup Chunk (`soundEngineRegistry.ts`, `liveRuntime.ts`, `index.ts`, `web/vite.config.ts`):**
     - Export `createLazyCc0AcousticEngineLoader(...)` from `web/src/playback/adapters/soundEngineRegistry.ts` using dynamic `import("./cc0AcousticEngine")`.
     - Register `"cc0-acoustic"` in `createLiveWebAudioPlayerCore` (`web/src/playback/liveRuntime.ts`) with zero cold-boot fetches or `AudioContext` creation.
     - Add a dedicated Rollup chunk classifier in `web/vite.config.ts` (before `/src/playback/`) splitting `cc0AcousticCatalog` and `cc0AcousticEngine` into a dedicated lazy chunk, while keeping `web/src/main.ts` and `web/src/editor/domain/ports.ts` (`15` interfaces) untouched.
  5. **Deterministic Unit Tests & Oracle Gates:**
     - Add comprehensive Vitest suites in `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` and `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts` covering multi-velocity/multi-pitch selection, clamped playback rate, exponential gain & LPF hairpin ramps, Cache API reuse, progress callbacks, HTTP 503/offline fallback to `fast-offline`, and voice cancellation/teardown.
     - `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks), and `./scripts/goal-pluggable-soundbanks-oracle.sh` pass `check:cc0-acoustic-engine-adapter` (`BIZWF_ORACLE_METRIC >= 62.50`).

### Core Architectural Invariants (Non-Negotiable)
1. **Zero Cold-Boot I/O & Isolated Lazy Chunk:** Cold boot (`createLiveWebAudioPlayerCore` / `createLiveWebAudioPlaybackRuntime`) performs zero `fetch()`, zero `caches.open()`, zero `AudioContext` creation, and zero static imports of `cc0AcousticEngine.ts`. Rollup emits a separate lazy `cc0-acoustic` chunk without inflating `index-*.js` or `playback-*.js`.
2. **Synchronous Audio-Thread Safety & Offline Fallback:** `scheduleNote()` is strictly synchronous and never awaits network or decode promises; missing/failed zones fall back synchronously to built-in `fallbackVoice`. Any manifest HTTP 503, offline failure, timeout, abort, or invalid schema during `activate()` returns a typed failure so `SoundEngineRegistry` falls back cleanly to `fast-offline` with zero unhandled rejections.
3. **Musical Headroom & Brightness Parity:** Every CC0 acoustic note routes through `velocityToMusicalGain`, `velocityToBrightnessScale` (with start→end hairpin ramps), and `WebAudioPartMixBusAdapter` (preserving the `0.42` headroom trim, `-2 dB / 12:1` safety limiter, 2D stage spatializer, and hall reverb sends).
4. **Hard Charter & Purity Guardrails:** `web/src/playback/core/**` passes `purity.test.ts` (`<= 500 LOC`, zero browser/WebAudio/network tokens); `web/src/editor/domain/ports.ts` stays at `15` interfaces; `web/src/main.ts` stays untouched; zero edits to `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`; no premature `*soundfont*` adapter modules (deferred to Epic 4).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires manifest schema extensions, a pure multi-zone/multi-velocity catalog, a Web Audio + `LazySoundbankLoader` plugin adapter, lazy registry/runtime wiring, Vite chunk isolation, and deterministic Vitest coverage.
- **`fe_needed: false`**: Pure playback core/adapter and headless Node Vitest suites; UI switcher controls (`[data-testid="sound-engine-mode-*"]`) and Playwright E2E specs are scoped to Epic 5.
- **`state_diagram_needed: true`**: Justified by genuine stateful async lifecycles inside `Cc0AcousticEngine`: plugin activation (`unloaded` → `loading-manifest` → `loading-zones` → `ready` | `fallback` → `deactivated` → `disposed`), abort-signal cancellation during manifest/zone download and `decodeAudioData`, per-zone decode state (`missing` → `decoding` → `decoded` | `failed`), and active voice tracking/teardown.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/studioBankCatalog.ts`, `web/src/playback/core/studioExpression.ts`, `web/src/playback/core/__tests__/purity.test.ts`, `web/src/playback/adapters/studioSampleVoice.ts`, `web/src/playback/adapters/lazySoundbankLoader.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/adapters/webAudioSession.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/main.ts`, `web/vite.config.ts`, and `scripts/goal-pluggable-soundbanks-oracle.sh` surfaced **six concrete technical traps** for Stage 2 to freeze before coding:

1. **Manifest Zone Bounds Semantics & `500 LOC` Purity Cap (`web/src/playback/core/soundbankManifest.ts`):**
   - *Empirical finding:* `soundbankManifest.ts` is already `340 LOC` (`160 LOC` below the `purity.test.ts` `500 LOC` hard ceiling). Optional `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi` fields can be paired or partially omitted in real CC0 manifests, and a sparse sample bank may declare `rootMidi` inside or near `[minMidi, maxMidi]`.
   - *Challenge:* Over-strict validation (e.g., rejecting manifests that omit `minMidi`/`maxMidi` or specify only `rootMidi`) breaks backward compatibility and real sparse packs; under-strict validation allows inverted bounds (`minVelocity > maxVelocity`, `minMidi > maxMidi`), out-of-range integers (`< 0` or `> 127`), or non-integer floats.
   - *Required Stage 2 Decision:* Freeze exact validation rules for `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi` (integer `[0, 127]`, `min <= max` when both present, behavior when only one side of a pair is specified, and whether `rootMidi` is required for `cc0-acoustic` zone assets or optional with fallback), while keeping `soundbankManifest.ts` comfortably under `430 LOC`.

2. **Multi-Velocity / Multi-Pitch Tie-Breaking, Family Fallback & Playback-Rate Clamping (`cc0AcousticCatalog.ts`):**
   - *Empirical finding:* `InstrumentKind` has 6 values (`vocal`, `woodwind`, `piano`, `strings`, `brass`, `organ`), whereas a remote CC0 acoustic pack may only provide a subset of families (e.g., `piano`, `strings`, `choir`) and non-contiguous velocity layers (e.g., `pp`: `1..50`, `mf`: `51..95`, `ff`: `96..127`) or gaps between pitch ranges.
   - *Challenge:* Unclamped `Math.pow(2, (midi - rootMidi) / 12)` produces extreme pitch-shift artifacts if a manifest has a single zone far from the target note; ambiguous family fallback (e.g., mapping `brass` to `piano` vs. returning `undefined` to trigger synchronous built-in fallback) can silently degrade timbre or break determinism.
   - *Required Stage 2 Decision:* Freeze deterministic resolution priority: (a) exact family match (using canonical `InstrumentKind -> family` mapping, plus explicit policy on whether missing families fall back to a nearest acoustic family or return `undefined` for built-in fallback), (b) pitch-range `[minMidi, maxMidi]` containment then nearest `rootMidi` (tie-breaking deterministically on lower `rootMidi` / asset index), (c) velocity-range `[minVelocity, maxVelocity]` containment then nearest layer midpoint, and (d) explicit playback-rate clamp bounds (e.g., `[0.5, 2.0]` or `[0.25, 4.0]`).

3. **`activate()` With Empty `events` vs. Late `loadPlan()` / Zone Prefetching (`cc0AcousticEngine.ts`, `soundEngineRegistry.ts`):**
   - *Empirical finding:* When a user calls `setSoundEngine("cc0-acoustic")` before loading a score, `SoundEngineRegistry.activate("cc0-acoustic", events)` passes `events = []` or `undefined`. When a score is already loaded, `events` is non-empty.
   - *Challenge:* If `activate()` skips manifest loading when `events` is empty, HTTP 503 / offline failures won't be detected on switch (failing the fallback contract). Conversely, if `activate()` eagerly downloads every asset in a 50-zone manifest when `events` is empty, switching engines triggers unnecessary multi-MB downloads. Furthermore, if a new score is loaded *after* `cc0-acoustic` is already `ready`, newly needed zones must be lazily fetched/decoded without blocking `scheduleNote()`.
   - *Required Stage 2 Decision:* Freeze the two-stage loading policy: `activate()` always loads & validates the `cc0-acoustic` manifest via `SoundbankLoaderPort` (propagating `onProgress` and `signal`, and returning `{ ok: false, reason }` on HTTP 503/offline/timeout/invalid manifest) and prefetches/decodes the deduplicated zones required by `options.events` (if non-empty). For zones encountered later during `scheduleNote()`, fall back synchronously to `fallbackVoice` while optionally triggering single-flight background fetch+decode (fenced by disposal/deactivation).

4. **`decodeAudioData` Buffer Detachment, Missing `AudioContext` & Partial Zone Failures (`cc0AcousticEngine.ts`, `webAudioSession.ts`):**
   - *Empirical finding:* `WebAudioSessionAdapter.getAudioContext()` returns `null` if no `AudioContext` exists in the environment (e.g. Node Vitest without a fake factory) or if closed. In browsers, `ctx.decodeAudioData(buffer)` detaches the passed `ArrayBuffer`.
   - *Challenge:* Passing a cached/reused `ArrayBuffer` directly to `decodeAudioData` corrupts subsequent decodes; failing the entire engine activation because 1 of 12 zones had a transient decode error is harsher than falling back per-zone, whereas failing when `manifest` fails or *all* requested zones fail must fall back to `fast-offline`.
   - *Required Stage 2 Decision:* Freeze `buffer.slice(0)` cloning before `decodeAudioData`, single-flight per-asset decode deduplication, and exact failure semantics: manifest load/parse failure → `activate()` returns `{ ok: false, reason: mapLoaderFailureToFallbackReason(...) }` (triggering `fast-offline` fallback); single zone decode/fetch failure → logged/isolated with synchronous per-note fallback to `fallbackVoice` (or `{ ok: false }` if all requested score zones fail and zero zones decoded).

5. **Dynamic Gain, `velocityToBrightnessScale` Hairpin Ramps & `WebAudioPartMixBusAdapter` Routing (`cc0AcousticEngine.ts`, `studioExpression.ts`, `studioSampleVoice.ts`):**
   - *Empirical finding:* `StudioSampleVoiceAdapter` currently uses a local `velocityCurve()` helper for timbre LPF instead of `velocityToBrightnessScale`. The verification criteria explicitly require `cc0AcousticEngine.ts` to route every scheduled note through `velocityToMusicalGain`, `velocityToBrightnessScale` (including hairpin cutoff ramps from `cmd.velocity` to `cmd.endVelocity`), and `WebAudioPartMixBusAdapter`.
   - *Challenge:* Computing LPF cutoff without `velocityToBrightnessScale` or omitting the `linearRampToValueAtTime` ramp when `cmd.endVelocity !== cmd.velocity` breaks hairpin expression and fails verification. Double-stopping already-ended `AudioBufferSourceNode`s or leaving nodes connected leaks Web Audio graph resources.
   - *Required Stage 2 Decision:* Freeze the per-note audio graph (`AudioBufferSourceNode` → lowpass `BiquadFilterNode` with `velocityToBrightnessScale(velocity)` → `velocityToBrightnessScale(endVelocity)` ramp → envelope `GainNode` with `velocityToMusicalGain(velocity)` → `velocityToMusicalGain(endVelocity)` ramp → `WebAudioPartMixBusAdapter` part input / master node), loop-point application (`asset.loop`, `loopStartSample / sampleRate`, `loopEndSample / sampleRate`), and idempotent `onended` / `cancelVoicesFrom` / `fadeOutVoice` / `stopAll` teardown.

6. **Rollup Chunk Isolation & `index.ts` Barrel Hygiene (`web/vite.config.ts`, `web/src/playback/index.ts`, `liveRuntime.ts`):**
   - *Empirical finding:* `web/vite.config.ts` maps all `/src/playback/` modules to `"playback"` unless matched earlier in `classifyManualChunk`. Meanwhile, `web/src/playback/index.ts` is the public barrel for tests and consumers, while `web/src/main.ts` imports `./playback/liveRuntime`.
   - *Challenge:* Putting `cc0AcousticEngine.ts` in `/src/playback/adapters/` without an earlier `classifyManualChunk` rule merges it into `"playback"`, failing chunk isolation; statically re-exporting `Cc0AcousticEngine` from `liveRuntime.ts` or `soundEngineRegistry.ts` breaks Rollup's lazy dynamic-import split.
   - *Required Stage 2 Decision:* Place `CC0_ACOUSTIC_RE = /\/src\/playback\/(core\/cc0AcousticCatalog|adapters\/cc0AcousticEngine)(\.|$)/` returning `"cc0-acoustic"` **before** `if (id.includes("/src/playback/")) return "playback";` in `web/vite.config.ts`; wire `liveRuntime.ts` strictly through `createLazyCc0AcousticEngineLoader(...)` (`await import("./cc0AcousticEngine")`); keep `index.ts` exports clean without pulling `cc0AcousticEngine` into `liveRuntime.ts`'s static import graph.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure Manifest, Catalog & Engine Vitest Suites (`npm --prefix web run test`):** Vitest passes `cc0AcousticCatalog.test.ts`, `cc0AcousticEngine.test.ts`, `soundbankManifest.test.ts`, `purity.test.ts` (`<= 500 LOC`, zero forbidden tokens), and all existing tests — proving multi-velocity/multi-pitch resolution, clamped playback rate, exponential dynamic gain + `velocityToBrightnessScale` hairpin ramps, Cache API reuse, progress callbacks, HTTP 503/offline fallback to `fast-offline`, voice cancellation/teardown, and zero cold-boot fetches.
2. **Gate 2 — Typecheck, Build, Dedicated Chunk & Go Core Regression:** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks, and a dedicated lazy `cc0-acoustic-*.js` chunk emitted in `web/dist/assets/`.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-pluggable-soundbanks-oracle.sh`):** Reports `[PASS]` on `check:musical-dynamic-gain-and-headroom`, `check:pluggable-sound-engine-registry`, `check:lazy-soundbank-loader-and-cache`, `check:cc0-acoustic-engine-adapter`, and `check:bundle-budget-ontology-and-tests` (`>= 5/8`, `BIZWF_ORACLE_METRIC >= 62.50`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`cc0-acoustic-sound-engine-adapter` — Vertical Epic 3):**
- Optional multi-velocity (`minVelocity`, `maxVelocity`) and pitch-range (`minMidi`, `maxMidi`) validation in `web/src/playback/core/soundbankManifest.ts`.
- Pure multi-zone/multi-velocity catalog resolver in `web/src/playback/core/cc0AcousticCatalog.ts`.
- Lazy `cc0-acoustic` `SoundEnginePlugin` & `VoiceRendererPort` adapter in `web/src/playback/adapters/cc0AcousticEngine.ts` (manifest + Cache API + progress via `LazySoundbankLoader`, Web Audio decode, `velocityToMusicalGain` & `velocityToBrightnessScale` hairpin ramps, `WebAudioPartMixBusAdapter` routing, synchronous fallback, teardown).
- `createLazyCc0AcousticEngineLoader` in `web/src/playback/adapters/soundEngineRegistry.ts` and lazy registration in `web/src/playback/liveRuntime.ts` + exports in `web/src/playback/index.ts`.
- Dedicated lazy Rollup chunk rule in `web/vite.config.ts`.
- Deterministic Vitest suites in `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` and `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts`.

**Explicitly Out of Scope (Deferred to Vertical Epics 4–5 of this Goal):**
- Dedicated `soundfont` `.sf2`/`.sf3` remote + local file-drop adapter, IndexedDB persistence, and tests (Epic 4).
- UI mode switcher (`[data-testid="sound-engine-mode-*"]`), local SoundFont file input (`[data-testid="soundfont-local-file-input"]`), status indicator (`[data-testid="soundbank-status"]`), `localStorage` persistence, and Playwright E2E `web/e2e/pluggable-sound-engines.spec.ts` (Epic 5).
- Any edits to `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.

### Planned Domain Fan-Out (Post-Design)
1. `cc0-acoustic-catalog-core` (`web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/cc0AcousticCatalog.ts`, `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts`): Pure manifest zone-bounds validation, multi-velocity/multi-pitch zone selection, clamped playback rate, and purity/LOC gate compliance.
2. `cc0-acoustic-engine-adapter` (`web/src/playback/adapters/cc0AcousticEngine.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`, `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts`): Lazy `SoundEnginePlugin` + `VoiceRendererPort` adapter, Web Audio decoding, dynamic loudness + LPF hairpin ramps, Cache API/progress/offline fallback, dynamic `import()` registration, Rollup chunk split, and adapter/integration tests.

---

## Nominated Research Council Experts

`nominated_personas: [acoustic-sampler-dsp-architect, web-audio-loader-and-lifecycle-architect, bundle-and-purity-auditor]`

1. **`acoustic-sampler-dsp-architect`**: Freezes the manifest multi-velocity (`minVelocity`, `maxVelocity`) and pitch-range (`minMidi`, `maxMidi`) schema rules, pure `cc0AcousticCatalog.ts` resolution & tie-breaking policy (family mapping, velocity layer selection, root MIDI proximity, clamped playback rate), and per-note DSP routing (`velocityToMusicalGain`, `velocityToBrightnessScale` hairpin LPF ramps, loop points, and `WebAudioPartMixBusAdapter` integration).
2. **`web-audio-loader-and-lifecycle-architect`**: Freezes `Cc0AcousticEngine`'s async activation & decode state machine (empty-events vs. score-events prefetch, `ArrayBuffer.slice(0)` detachment safety, single-flight zone decode deduplication, `AbortSignal` cancellation, per-zone synchronous fallback vs. manifest-level `fast-offline` fallback, and leak-free voice cancellation/deactivation/disposal).
3. **`bundle-and-purity-auditor`**: Audits `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, zero forbidden browser/WebAudio/network tokens across `soundbankManifest.ts` and `cc0AcousticCatalog.ts`), `web/vite.config.ts` manual chunk isolation (`cc0-acoustic` chunk before `/src/playback/`), zero cold-boot fetches, `web/src/editor/domain/ports.ts` (`15` interfaces untouched), `web/src/main.ts` untouched, entry JS bundle budgets (`<= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks), and charter path guardrails.
