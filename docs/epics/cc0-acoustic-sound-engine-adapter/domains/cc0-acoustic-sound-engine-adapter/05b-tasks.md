# 05b. Implementation Task DAG — `cc0-acoustic-sound-engine-adapter`

> **Epic:** `cc0-acoustic-sound-engine-adapter` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `cc0-acoustic-sound-engine-adapter` *(3 ordered internal implementation phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/cc0AcousticCatalog.ts`, `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts`, `web/src/playback/adapters/cc0AcousticEngine.ts`, `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/vite.config.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task (Phase) | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`CC0-01` (P1)** | Optional Manifest Zone Bounds Validation | `[]` | Extend `core/soundbankManifest.ts` with `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi` via `readOptionalInt` (`~360` LOC) |
| **`CC0-02` (P1)** | Pure Multi-Zone Catalog, DSP VOs & Core Unit Suite | `["CC0-01"]` | Create `core/cc0AcousticCatalog.ts` (`Cc0AcousticCatalog`, `Cc0LoopBounds`, `Cc0NoteExpression`) + `cc0AcousticCatalog.test.ts` (`AC-1`–`AC-3`) |
| **`CC0-03` (P2)** | Lazy `Cc0AcousticEngine` Plugin & Voice Renderer Adapter | `["CC0-02"]` | Create `adapters/cc0AcousticEngine.ts` (2-stage activate, `<= 4` concurrency, `slice(0)` decode, DSP hairpins, sync fallback, non-owning teardown) |
| **`CC0-04` (P2)** | Comprehensive Adapter, DSP & Lifecycle Vitest Suite | `["CC0-03"]` | Create `adapters/__tests__/cc0AcousticEngine.test.ts` covering `AC-4`–`AC-8` and mutants `M4.1`–`M8.3` with injected fakes |
| **`CC0-05` (P3)** | Dynamic Loader Wiring, Barrel Exports & Rollup Chunk Split | `["CC0-03"]` | Wire `createLazyCc0AcousticEngineLoader` in `soundEngineRegistry.ts` (`<= 500` LOC), register in `liveRuntime.ts`, export in `index.ts`, add `CC0_ACOUSTIC_RE` in `vite.config.ts` |
| **`CC0-06` (P3)** | Guardrail Update & Full Deterministic Verification Gate | `["CC0-04", "CC0-05"]` | Narrow `soundEngineRegistryAndLoader.test.ts` to `*soundfont*` + zero static acoustic imports; run Go, TS, Vitest, Vite chunk/budget, ontology, and `5/8` (`62.50%`) oracle |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Edits to Frozen Upstream & Protected Paths:** Never touch `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**` (`ports.ts` stays at `15` interfaces), `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.
2. **Import Firewall (`docs/ontology.cue`):** Every file under `web/src/playback/**` may import **only** from `web/src/contracts/**` and sibling files inside `web/src/playback/**`.
3. **Pure Core Hygiene (`purity.test.ts` & `coding-ontology/v1`):**
   - `core/soundbankManifest.ts` (`~360` LOC) and `core/cc0AcousticCatalog.ts` (`~270` LOC) MUST remain `<= 500` LOC and contain **zero** forbidden tokens (`window`, `document`, `AudioContext`, `BiquadFilterNode`, `fetch(`, `setTimeout`, `performance`, `editor`, `engraver`, `ScoreDTO`, `Rational`), even inside error strings.
   - Keep `adapters/cc0AcousticEngine.ts <= 450` LOC and `adapters/soundEngineRegistry.ts <= 500` LOC (currently `472` LOC — keep Phase 3 additions compact!). Keep functions `<= 50` LOC, nesting `<= 3`, flat guard clauses, and zero `any`.
4. **Epic 4 Filename Reservation:** Create **zero** non-test files containing `soundfont` (case-insensitive) in their path or filename so Oracle Check 5 remains reserved for Epic 4.
5. **No Weakened Oracles:** Never skip, loosen, or delete assertions from `03c-test-fixtures.md`, `purity.test.ts`, or `soundEngineRegistryAndLoader.test.ts` to force green.

---

## 3. Detailed Task Specifications

### `CC0-01` — Optional Manifest Zone Bounds Validation
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/core/soundbankManifest.ts` *(modify — extend `SoundbankManifestAsset` & `parseManifestAsset`, keep `~360` LOC)*
- **Implementation Requirements:**
  - Extend `SoundbankManifestAsset` with four optional readonly integer bounds: `minVelocity?: number`, `maxVelocity?: number`, `minMidi?: number`, `maxMidi?: number`.
  - Extract a shared helper `readOptionalInt(obj, key, min, max, label): number | undefined` and reuse it for `rootMidi`, `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi`, `loopStartSample`, and `loopEndSample`.
  - Enforce `[0, 127]` integer validation on all four bounds (rejecting floats, negatives, values `> 127`, `NaN`, `Infinity`, and non-numbers with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`).
  - Enforce pair ordering when both ends are provided (`minVelocity > maxVelocity` or `minMidi > maxMidi` throws `ErrInvalidPlaybackPlan`).
  - Allow single-sided bounds (e.g., `minVelocity: 96` alone or `maxMidi: 59` alone), keep `rootMidi` optional and independent of `[minMidi, maxMidi]`, and preserve **only** supplied fields on the frozen asset object (`"minVelocity" in asset === false` on sparse legacy manifests).
  - Ensure zero forbidden `purity.test.ts` tokens appear anywhere in code or error messages (avoid `window`, `performance`, etc.).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/core/__tests__/soundbankManifest.test.ts src/playback/core/__tests__/purity.test.ts && test "$(wc -l < web/src/playback/core/soundbankManifest.ts)" -le 500
  ```
- **`done_when`:** `soundbankManifest.ts` validates optional zone bounds per `AC-1`, preserves 100% backward compatibility with `soundbankManifest.test.ts`, stays `<= 500` LOC (target `~360` LOC), and passes `purity.test.ts`.

---

### `CC0-02` — Pure Multi-Zone Catalog, DSP VOs & Core Unit Suite
- **`deps`:** `["CC0-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/cc0AcousticCatalog.ts` *(create — pure `~270` LOC multi-velocity catalog + DSP calculation VOs)*
  - `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` *(create — deterministic Vitest suite for `AC-1`, `AC-2`, `AC-3`)*
- **Implementation Requirements:**
  - Create `web/src/playback/core/cc0AcousticCatalog.ts` importing only from `../../contracts/playback`, `./errors`, `./soundbankManifest`, `./studioBankCatalog`, `./studioExpression`, and `./timbrePresets` (zero browser/WebAudio/network tokens, `<= 500` LOC):
    - Export `CC0_MIN_PLAYBACK_RATE = 0.25`, `CC0_MAX_PLAYBACK_RATE = 4.0`, `Cc0AcousticZone`, `Cc0AcousticZoneMatch`, `normalizeCc0Family(raw: string): StudioBankFamily | undefined`, `buildCc0AcousticCatalog(manifest: SoundbankManifest): Cc0AcousticCatalog`, and `Cc0AcousticCatalog`.
    - Normalize canonical families case-insensitively (`choir` / `vocal` / `vocals` / `voice` / `voices`, `strings` / `string`, `brass`, `woodwinds` / `woodwind`, `piano`, `organ`, `percussion`); return `undefined` for unrecognized metadata labels.
    - In `Cc0AcousticCatalog.fromManifest(manifest)`: require `manifest.engineId === "cc0-acoustic"` and `>= 1` playable zone (recognized family + integer `rootMidi` in `[0, 127]`), otherwise throw `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`. Default omitted zone bounds to `0` and `127`.
    - Implement `families()`, `hasFamily(family)`, `zonesForFamily(family)`, `resolve(instrument, midiPitch, velocity)` (returning `undefined` on non-finite/out-of-range pitch or missing family with zero cross-family substitution; clamping velocity to `[0, 127]`; applying exact 6-key tie-break order from `05a-trd-ii.md` Section 2.3.C; clamping `2^((midiPitch - rootMidi) / 12)` strictly to `[0.25, 4.0]`), and `requiredAssetsFor(events)` (selecting by attack `velocity`, skipping unresolved events, deduplicating by `asset.id`, returning in ascending `manifestIndex` order).
    - Implement pure Value Objects `Cc0LoopBounds` (`fromAsset(asset, decodedSampleRate, bufferDurationSec)`) and `Cc0NoteExpression` (`forNote(family, midiPitch, velocity, endVelocity, durationSec, timbre?)` using `velocityToMusicalGain(vel, 0.9)` and `velocityToBrightnessScale(vel)` clamped to `[200, 18000]` Hz, with `shouldRampFilter()` checking `|endCutoffHz - startCutoffHz| > 1`).
  - Create `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` testing `AC-1`, `AC-2`, `AC-3` and every mutant `M1.1`–`M3.3` from `03c-test-fixtures.md` (`FX-MANIFEST-CC0-MULTIZONE`, `FX-MANIFEST-SPARSE-LEGACY`, `FX-MANIFEST-PARTIAL-BOUNDS`, `FX-MANIFEST-WRONG-ENGINE`, all 6 tie-break tiers in isolation, `[0.25, 4.0]` bounds vs. `[0.5, 2.0]` mutant, `requiredAssetsFor` attack velocity & manifest ordering, `Cc0LoopBounds`, and `Cc0NoteExpression`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/core/__tests__/cc0AcousticCatalog.test.ts src/playback/core/__tests__/soundbankManifest.test.ts src/playback/core/__tests__/purity.test.ts && test "$(wc -l < web/src/playback/core/cc0AcousticCatalog.ts)" -le 500
  ```
- **`done_when`:** `cc0AcousticCatalog.ts` passes `purity.test.ts` (`<= 500` LOC, `0` forbidden tokens) and every `AC-1`–`AC-3` test in `cc0AcousticCatalog.test.ts` passes with zero skipped tests.

---

### `CC0-03` — Lazy `Cc0AcousticEngine` Plugin & Voice Renderer Adapter
- **`deps`:** `["CC0-02"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/cc0AcousticEngine.ts` *(create — `<= 450` LOC lazy `SoundEnginePlugin` + `VoiceRendererPort` adapter)*
- **Implementation Requirements:**
  - Export `DEFAULT_CC0_MANIFEST_PATH = "cc0/manifest.json"`, `Cc0AcousticEngineDeps`, and `Cc0AcousticEngine implements SoundEnginePlugin, VoiceRendererPort` (`readonly id = "cc0-acoustic" as const`, `activeVoiceCount()`).
  - **Zero cold-boot I/O:** Constructor only stores deps/defaults (`manifestPath ?? "cc0/manifest.json"`, `releaseFadeSec ?? 0.015`, `maxConcurrentLoads` clamped `>= 1` default `4`) with `0` fetches, `0` cache opens, and `0` `AudioContext` calls.
  - **Two-Stage Activation (`SD-1`):**
    - Guard `disposed` (`"disposed"`) and pre-aborted `options.signal` (`"cancelled"`), clear `failedZones` on every `activate()`.
    - Stage 1: if `catalog === null`, call `soundbankLoader.loadManifest(manifestPath, { signal, engineId: "cc0-acoustic", onProgress })`, map loader failures via `mapLoaderFailureToFallbackReason`, and validate via `Cc0AcousticCatalog.fromManifest` (returning `"invalid-manifest"` on `PlaybackDomainError`).
    - Stage 2: resolve `required = catalog.requiredAssetsFor(options.events ?? [])` and `missing = required.filter((a) => !decodedBuffers.has(a.id))`.
    - When `missing.length === 0`, return `{ ok: true }` with `0` `loadAsset` calls and `0` `audioSession.getAudioContext()` calls.
    - When `missing.length >= 1`, check `audioSession.getAudioContext()` **before** any `loadAsset` call; fast-fail with `{ ok: false, reason: "activation-failed", detail }` if `null` or `"closed"`.
    - Run bounded concurrency worker pool (`<= maxConcurrentLoads`, default `4`), emitting strictly monotonic aggregated `onProgress` events in `[0, 1]` tagged with `engineId: "cc0-acoustic"` (scaling Stage 1 into `[0, 0.05]` when `events.length > 0` so Stage 1 -> Stage 2 never regresses, ending at `1` on completion).
    - Partial failure succeeds if `>= 1` required zone is decoded; `0` decoded required zones returns typed failure (`firstFailureReason ?? "activation-failed"`).
  - **Single-Flight Detachment-Safe Decode (`SD-2`):**
    - Deduplicate concurrent per-`asset.id` transfers in `inFlightDecodes` with ref-counted `AbortController` (abort shared controller **iff `waiters.size === 0`**).
    - Always clone `buffer.slice(0)` before calling `deps.decodeAudioData` or `ctx.decodeAudioData` (supporting both Promise and legacy callback forms with a single `settled` guard).
    - Record non-abort errors in `failedZones` (never record aborted/cancelled transfers).
  - **Synchronous Note DSP & Idempotent Teardown (`SD-3`):**
    - `scheduleNote(cmd)` never awaits promises; delegates synchronously to `fallbackVoice` when inactive, unmatched, or undecoded (triggering at most `1` fenced background warmup when active & undecoded & `!failedZones.has(id)`).
    - Replace duplicate `voiceId` entries cleanly by stopping/disconnecting prior voice first.
    - Construct `AudioBufferSourceNode` (using `Cc0LoopBounds`) -> low-pass `BiquadFilterNode` (using `Cc0NoteExpression` + `linearRampToValueAtTime` iff `shouldRampFilter()`) -> optional vibrato LFO (only when `timbre` enables it) -> envelope `GainNode` allocated **LAST** -> `WebAudioPartMixBusAdapter` (`vocalInput` for `"vocal"`, `pianoInput` otherwise, or `getMasterNode()` fallback).
    - Forward `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` to `fallbackVoice`; guard every `stop()` and `disconnect()` with `stopped` boolean flags (`<= 1` `source.stop()` call per voice).
    - `deactivate(releaseFadeSec)` stops voices and aborts background warmups while retaining `catalog` and `decodedBuffers`. `dispose()` aborts all work, disconnects active voices, clears local caches, and **never** calls `.dispose()` / `.close()` on `soundbankLoader`, `audioSession`, or `mixBus`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/playback/adapters/cc0AcousticEngine.ts)" -le 450
  ```
- **`done_when`:** `cc0AcousticEngine.ts` compiles cleanly, stays `<= 450` LOC, implements every `SD-1`–`SD-3` invariant and `AC-4`–`AC-8` contract, and uses zero forbidden cross-domain imports.

---

### `CC0-04` — Comprehensive Adapter, DSP & Lifecycle Vitest Suite
- **`deps`:** `["CC0-03"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts` *(create — deterministic Vitest suite covering `AC-4`–`AC-8` and mutants `M4.1`–`M8.3`)*
- **Implementation Requirements:**
  - Use injected fakes (`SoundbankLoaderPort`, fake `AudioContext` recording node allocation order + `AudioParam` calls + `decodeAudioData` buffer identity + legacy callback mode, fake `WebAudioPartMixBusAdapter`, fake `VoiceRendererPort`, `AbortController`, and real `LazySoundEngineRegistry` for end-to-end fallback integration) with zero live network access and zero `.skip`/`.todo`/`.only`.
  - Cover every test case and mutant killer in `03c-test-fixtures.md`:
    - **`AC-4` (`T4.1`–`T4.4`, `M4.1`–`M4.3`):** default `"cc0/manifest.json"` & custom `manifestPath`, `events: []` Stage-1-only (`0` asset fetches & `0` `AudioContext` lookups), score-driven selective prefetch, cached re-activation (`0` fetches & `0` context lookups), mismatched `engineId` -> `"invalid-manifest"`.
    - **`AC-5` (`T5.1`–`T5.5`, `M5.1`–`M5.4`):** `deactivate()` + `activate()` cache reuse (`0` network calls), `8`-zone download peaking `<= 4` in-flight, strictly monotonic `onProgress` tagged with `engineId: "cc0-acoustic"` ending at `1`, `buffer.slice(0)` distinct copy assertion + both Promise & legacy callback `decodeAudioData`, concurrent dedupe + ref-counted abort keeping shared fetch alive until last waiter aborts (`0` unhandled rejections).
    - **`AC-6` (`T6.1`–`T6.4`, `M6.1`–`M6.3`):** HTTP `503` / `offline` / `timeout` / `invalid-manifest` falling back via `LazySoundEngineRegistry` to `"fast-offline"`, partial zone decode failure surviving with per-note fallback, total `0`-decoded failure falling back to `"fast-offline"`, missing/closed `AudioContext` fast-failing with `"activation-failed"` BEFORE `loadAsset` (`0` wasted downloads).
    - **`AC-7` (`T7.1`–`T7.5`, `M7.1`–`M7.4`):** exact signal chain order with envelope `GainNode` allocated LAST, vocal -> `vocalInput`, non-vocal -> `pianoInput`, missing part bus -> `getMasterNode()`, `velocityToMusicalGain(vel, 0.9)` ratios, `velocityToBrightnessScale` clamped `[200, 18000]` Hz with `linearRampToValueAtTime` on `34 -> 114` hairpin and no redundant ramp on flat `34 -> 34`, sample-rate loop bounds (`48000` Hz, buffer-duration clamp, fallback to `audioBuffer.sampleRate`, disabled when `loop !== true` or `end <= start`), optional vibrato LFO created only when enabled by `timbre`.
    - **`AC-8` (`T8.1`–`T8.5`, `M8.1`–`M8.3`):** strictly synchronous fallback on unloaded/missing family/undecoded zone, single-flight background warmup (`3` rapid notes -> `1` `loadAsset`) + `failedZones` retry-storm suppression + reset on re-`activate()`, duplicate `voiceId` stop+disconnect replacement, forwarding `cancelVoicesFrom`/`fadeOutVoice`/`stopAll` to `fallbackVoice`, idempotent `stopAll -> deactivate -> dispose` (`<= 1` `source.stop()`), and non-owning `dispose()` leaving `soundbankLoader.dispose`, `audioSession.close`, and `mixBus.dispose` uncalled.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/adapters/__tests__/cc0AcousticEngine.test.ts
  ```
- **`done_when`:** All tests in `cc0AcousticEngine.test.ts` pass with zero warnings, zero unhandled rejections, and 100% coverage of `AC-4`–`AC-8` and `M4.1`–`M8.3`.

---

### `CC0-05` — Dynamic Loader Wiring, Barrel Exports & Rollup Chunk Split
- **`deps`:** `["CC0-03"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/soundEngineRegistry.ts` *(modify — export `LazyCc0AcousticEngineLoaderDeps` & `createLazyCc0AcousticEngineLoader` via dynamic `import("./cc0AcousticEngine")`, strictly `<= 500` LOC)*
  - `web/src/playback/liveRuntime.ts` *(modify — register `"cc0-acoustic"` before `options?.registerSoundEngines` with zero static acoustic imports)*
  - `web/src/playback/index.ts` *(modify — re-export Phase 1–3 catalog, engine, and lazy loader symbols)*
  - `web/vite.config.ts` *(modify — add `CC0_ACOUSTIC_RE` returning `"cc0-acoustic"` before `/src/playback/` in `classifyManualChunk`)*
- **Implementation Requirements:**
  - In `web/src/playback/adapters/soundEngineRegistry.ts`:
    - Add `SoundbankLoaderPort` to the existing type-only import from `../ports`.
    - Export `LazyCc0AcousticEngineLoaderDeps` and `createLazyCc0AcousticEngineLoader(deps)` using strictly `const { Cc0AcousticEngine } = await import("./cc0AcousticEngine"); return new Cc0AcousticEngine(deps);` with zero static value imports of `cc0AcousticEngine` or `cc0AcousticCatalog`.
    - Verify line count stays strictly `<= 500` LOC (file is currently `472` LOC; keep new declarations concise without degrading readability).
  - In `web/src/playback/liveRuntime.ts`:
    - Import `createLazyCc0AcousticEngineLoader` from `./adapters/soundEngineRegistry`.
    - Register `"cc0-acoustic"` on `soundEngineRegistry` inside `createLiveWebAudioPlayerCore` **before** `options?.registerSoundEngines?.(...)` so hosts and tests can override it, passing `{ soundbankLoader, audioSession, mixBus, fallbackVoice: hybridVoice, releaseFadeSec: config.releaseFadeSec }`.
    - Confirm zero cold-boot `fetch()`, `caches.open()`, or `AudioContext` calls and zero static imports of `cc0AcousticEngine` or `cc0AcousticCatalog`.
  - In `web/src/playback/index.ts`:
    - Export `CC0_MIN_PLAYBACK_RATE`, `CC0_MAX_PLAYBACK_RATE`, `Cc0AcousticCatalog`, `Cc0LoopBounds`, `Cc0NoteExpression`, `buildCc0AcousticCatalog`, `normalizeCc0Family`, `type Cc0AcousticZone`, `type Cc0AcousticZoneMatch` from `./core/cc0AcousticCatalog`.
    - Export `DEFAULT_CC0_MANIFEST_PATH`, `Cc0AcousticEngine`, `type Cc0AcousticEngineDeps` from `./adapters/cc0AcousticEngine`.
    - Export `createLazyCc0AcousticEngineLoader`, `type LazyCc0AcousticEngineLoaderDeps` from `./adapters/soundEngineRegistry`.
  - In `web/vite.config.ts`:
    - Define `const CC0_ACOUSTIC_RE = /\/src\/playback\/(core\/cc0AcousticCatalog|adapters\/cc0AcousticEngine)(\.|$)/;`
    - Place `if (CC0_ACOUSTIC_RE.test(id)) return "cc0-acoustic";` **before** `if (id.includes("/src/playback/")) return "playback";` inside `classifyManualChunk`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run build && ls web/dist/assets/cc0-acoustic-*.js && test "$(wc -l < web/src/playback/adapters/soundEngineRegistry.ts)" -le 500
  ```
- **`done_when`:** `npm --prefix web run build` emits a dedicated `web/dist/assets/cc0-acoustic-*.js` chunk, `soundEngineRegistry.ts` stays `<= 500` LOC, and zero static acoustic imports exist in `liveRuntime.ts` or `soundEngineRegistry.ts`.

---

### `CC0-06` — Guardrail Update & Full Deterministic Verification Gate
- **`deps`:** `["CC0-04", "CC0-05"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` *(modify — narrow non-test filename check to `*soundfont*` only & add static acoustic import leak checks)*
- **Implementation Requirements:**
  - Update `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`:
    - Narrow the static non-test filename check to forbid `low.includes("soundfont")` only (removing the Epic 2 `low.includes("cc0")` ban now that Epic 3 delivers `cc0AcousticCatalog.ts` and `cc0AcousticEngine.ts`).
    - Add explicit static source assertions verifying `liveRuntime.ts` and `soundEngineRegistry.ts` contain zero static imports (`import ... from "...cc0Acoustic..."`) of `cc0AcousticEngine` or `cc0AcousticCatalog`.
    - Add a check confirming `createLiveWebAudioPlayerCore` registers `"cc0-acoustic"` lazily (still `0` cold-boot fetches, `0` `caches.open`, `0` `AudioContext` calls) and still allows `options.registerSoundEngines` to override `"cc0-acoustic"`.
  - Execute the full Stage 6 verification sequence (`AC-10`, `AC-11`, `AC-12`):
    1. `go test -race -count=1 ./pkg/core/...`
    2. `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`
    3. Verify `web/dist/assets/*.js >= 4` chunks, `web/dist/assets/cc0-acoustic-*.js` exists, and `web/dist/assets/index-*.js <= 163840` B raw and `<= 61440` B gzipped.
    4. Verify `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics).
    5. Verify `web/src/editor/domain/ports.ts` has exactly `15` `export interface` declarations, `web/src/main.ts` is untouched, zero `*soundfont*` non-test files exist under `web/src/playback/`, and every changed file stays strictly inside Charter Allowed Paths.
    6. Run `./scripts/goal-pluggable-soundbanks-oracle.sh` and confirm `[PASS]` on Checks `1`, `2`, `3`, `4` (`check:cc0-acoustic-engine-adapter`), and `7` (`>= 5/8`, `BIZWF_ORACLE_METRIC >= 62.50`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  python3 -c 'import glob, gzip, os, re; js=glob.glob("web/dist/assets/*.js"); assert len(js)>=4, js; cc0=glob.glob("web/dist/assets/cc0-acoustic-*.js"); assert cc0, "missing cc0 chunk"; idx=glob.glob("web/dist/assets/index-*.js"); assert len(idx)==1, idx; raw=os.path.getsize(idx[0]); gz=len(gzip.compress(open(idx[0],"rb").read(), compresslevel=9)); assert raw<=163840 and gz<=61440, (raw,gz); t=open("web/src/editor/domain/ports.ts").read(); n=len(re.findall(r"^\s*export\s+interface\s+",t,re.M)); assert n==15, n; print(f"OK chunks={len(js)} cc0={os.path.basename(cc0[0])} raw={raw}B gz={gz}B ports={n}")' && \
  bizwf ontology check --json && \
  (./scripts/goal-pluggable-soundbanks-oracle.sh || true)
  ```
- **`done_when`:** Go core, TypeScript, Vitest, Vite bundle + dedicated `cc0-acoustic-*.js` chunk, ontology check (`0` diagnostics), Charter path audit, and `./scripts/goal-pluggable-soundbanks-oracle.sh` Checks 1, 2, 3, 4, and 7 (`BIZWF_ORACLE_METRIC >= 62.50`) all pass with zero regressions.
