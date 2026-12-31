# 05b. Implementation Task DAG — `web-studio-sampler-reverb` (`studio-sampler-and-hall-reverb`)

> **Epic:** `studio-sampler-and-hall-reverb` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-studio-sampler-reverb` *(3 ordered internal implementation phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/core/studioExpression.ts`, `web/src/playback/adapters/studioSampleLoader.ts`, `web/src/playback/adapters/studioSampleVoice.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/index.ts`, `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/core/session.ts`, `web/src/playback/core/studioBankCatalog.ts`, `web/src/playback/core/silenceTrim.ts`, `web/src/playback/core/timbrePresets.ts`, `web/src/playback/__tests__/harness.ts`, `web/public/audio/**`, `web/public/jiwa-core.wasm`, `web/src/editor/**`, `web/e2e/**`, `scripts/build-audio-pack.mjs`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Phase | Title | `deps` | Key Deliverables |
| :--- | :---: | :--- | :--- | :--- |
| **`SR-01`** | Phase 1 | Segregated ISP Ports & Backwards-Compatible Config | `[]` | `PlaybackQualityMode`, `StudioSampleLoaderPort` (`4` methods), `HallReverbBusPort` (`4` methods), `PlaybackQualityPort` (`3` methods) in `ports.ts`; `qualityMode`, `studioManifestFile`, `studioDecodeTimeoutMs`, `reverbWetGain` + `forceSynth` lock in `config.ts` |
| **`SR-02`** | Phase 1 | Pure Studio Expression Core, Fallback IR Math & `StudioQualityMachine` Reducer | `["SR-01"]` | Pure `<= 320` LOC `core/studioExpression.ts` (`StudioExpressionProfile`, `LegatoCrossfadePlan`, `StudioQualityMachine`, `computeVelocityLpfHz`, `computeLegatoCrossfade`, `synthesizeFallbackHallIrSamples`) passing `purity.test.ts` |
| **`SR-03`** | Phase 2 | Lazy Cache-Busted `StudioSampleLoader` Adapter | `["SR-01"]` | `adapters/studioSampleLoader.ts` with zero ctor I/O, strict relative `?v=<sha256>` guard, resampled `< 0.005` loop continuity check, stereo IR validation, ref-counted dedupe, partial batch resilience, and mid-fetch `dispose()` safety |
| **`SR-04`** | Phase 2 | Expressive 6-Family `StudioSampleVoiceAdapter` | `["SR-02"]` | `adapters/studioSampleVoice.ts` covering all 6 `InstrumentKind`s (`vocal -> choir`..`organ`), non-vocal `pianoInput` routing, `Source -> LPF -> Gain(last)` warmth + hairpin ramp + `TimbreProfileVO`, chord-safe legato crossfade, 0ms fallback, zero double-stop |
| **`SR-05`** | Phase 2 | Stereo `ConvolverNode` Concert-Hall Reverb Bus on `WebAudioPartMixBusAdapter` | `["SR-02"]` | `adapters/partMixBus.ts` implementing `HallReverbBusPort`: lazy shared `ConvolverNode` (`normalize=true` before `.buffer`), deterministic cached stereo fallback IR, `0 -> wet` init ramp, 15ms decoded IR swap ramp, missing-API graceful degradation, idempotent `dispose()` |
| **`SR-06`** | Phase 3 | Backwards-Compatible `WebAudioPlayer` Wiring & `index.ts` Composition Root | `["SR-03", "SR-04", "SR-05"]` | Optional `WebAudioPlayerDeps`, `PlaybackPort & PlaybackQualityPort` on `WebAudioPlayer`, `StudioQualityMachine` integration, non-blocking prefetch + monotonic gen guard, unconditional voice cancellation forwarding, shared `synth -> hybrid -> studio` chain & exports in `index.ts` |
| **`SR-07`** | Phase 3 | Deterministic Unit Suite (`AC-1`–`AC-12` + 16 Mutant Killers) & Full Gate | `["SR-06"]` | `adapters/__tests__/studioSampleAndReverb.test.ts`, full `typecheck` + `test` + `purity.test.ts` + `gate2Parity.test.ts`, `bizwf ontology check`, `4/6` (`66.67%`) goal oracle, and Charter Path Guardrail check |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Edits to Frozen Upstream Files:** Do NOT touch `web/src/contracts/playback.ts`, `web/src/playback/core/session.ts` (`493/500` LOC), `web/src/playback/__tests__/harness.ts`, `pkg/core/**`, `web/public/audio/**`, `web/src/editor/**`, or `docs/ontology.cue`.
2. **Purity & LOC Ceilings (`coding-ontology/v1`, `purity.test.ts`):**
   - `web/src/playback/core/studioExpression.ts` MUST stay `<= 320` LOC (`<= 500` hard cap) with zero forbidden browser/WebAudio tokens (`window`, `document`, `AudioContext`, `BiquadFilterNode`, `fetch(`, `setTimeout`, `performance`, etc. — never name a variable `window`).
   - Keep every helper function `<= 50` LOC, nesting `<= 3`, flat early-return guard clauses, and zero `any`.
3. **Strict ISP (`<= 4` Methods per Interface):** Never add a 5th method to any interface in `web/src/playback/ports.ts`, and never modify existing `SampleLoaderPort`, `PartMixBusPort`, `VoiceRendererPort`, or `TimbreFormantBusPort`.
4. **Canonical Oracle Tokens (`scripts/goal-natural-playback-oracle.sh`):** Non-test `.ts` files under `web/src/playback/` must naturally contain `StudioSample`, `ConvolverNode`, and `createConvolver` via real implementation (`StudioSampleLoader`, `StudioSampleVoiceAdapter`, typed `ConvolverNode` field, and `ctx.createConvolver()`).
5. **Oracle Side-Effect Guard (`web/public/jiwa-core.wasm`):** Check 1 of `./scripts/goal-natural-playback-oracle.sh` copies a freshly built `jiwa-core.wasm` into `web/public/jiwa-core.wasm`, which is outside Charter Allowed Paths. Always run `git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true` after executing the oracle so it is never committed.

---

## 3. Detailed Task Specifications

### `SR-01` — Segregated ISP Ports & Backwards-Compatible Config
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/ports.ts` *(modify — append segregated studio, hall reverb, and quality interfaces)*
  - `web/src/playback/config.ts` *(modify — extend `PlaybackConfig`, `DEFAULT_PLAYBACK_CONFIG`, and `resolvePlaybackConfig`)*
- **Implementation Requirements:**
  - In `web/src/playback/ports.ts`, leave all existing interfaces bit-for-bit untouched and append:
    - `export type PlaybackQualityMode = "fast-offline" | "studio-samples";`
    - `DecodedStudioZoneAsset`, `StudioAssetLoadResult`, and `StudioSampleLoaderPort` (`4` methods: `prefetchForEvents`, `resolveZoneAsset`, `getImpulseResponse`, `dispose`; `resolveZoneAsset` accepts `InstrumentKind | StudioBankFamily` and returns `{ asset, playbackRate, catalog } | undefined`).
    - `HallReverbTelemetry` and `HallReverbBusPort` (`4` methods: `setReverbWetGain`, `setPartReverbSend`, `setReverbImpulseResponse`, `getReverbTelemetry`).
    - `PlaybackQualityPort` (`3` methods: `getQualityMode`, `setQualityMode`, `onQualityModeChange`).
  - In `web/src/playback/config.ts`, extend `PlaybackConfig` with:
    - `readonly qualityMode: PlaybackQualityMode;` (default `"fast-offline"`)
    - `readonly studioManifestFile: string;` (default `"studio-bank.json"`)
    - `readonly studioDecodeTimeoutMs: number;` (default `4000`)
    - `readonly reverbWetGain: number;` (default `0.30`)
  - In `resolvePlaybackConfig(overrides?, querySearch?)`:
    - Resolve `forceSynth` first (`overrides?.forceSynth ?? readForceSynthFromQuery(querySearch)`).
    - If `forceSynth === true`, force `qualityMode = "fast-offline"` regardless of `overrides.qualityMode` or query params (`T-AC2-06`, `T-AC2-07`).
    - Otherwise check `overrides?.qualityMode`, then `?audio=studio` -> `"studio-samples"`, then `?quality=studio-samples|fast-offline`, else `"fast-offline"`.
    - Clamp `reverbWetGain`: if `!Number.isFinite(raw)`, coerce to `0`; else `Math.max(0, Math.min(1, raw))` (`T-AC2-08..11`).
    - Validate `studioDecodeTimeoutMs`: finite `> 0`, else `4000`; `studioManifestFile`: non-empty trimmed string, else `"studio-bank.json"`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/__tests__/webAudioPlayer.contract.test.ts
  ```
- **`done_when`:** `ports.ts` exports all three `<= 4`-method interfaces without altering existing ports, `config.ts` enforces `forceSynth` precedence and `reverbWetGain` clamping, and `typecheck` + existing contract tests pass unmodified.

---

### `SR-02` — Pure Studio Expression Core, Fallback IR Math & `StudioQualityMachine` Reducer
- **`deps`:** `["SR-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/studioExpression.ts` *(create — pure `<= 320` LOC domain core module)*
- **Implementation Requirements:**
  - Import strictly from `../../contracts/playback`, `./studioBankCatalog`, and `type { PlaybackQualityMode } from "../ports"` (zero browser or Web Audio tokens).
  - Export pure tables & constants:
    - `DEFAULT_HALL_REVERB_WET_GAIN = 0.30`
    - `STUDIO_FAMILY_ENVELOPES` (attack/release ms: `choir 45/240`, `strings 65/280`, `brass 38/200`, `woodwinds 24/130`, `piano 4/220`, `organ 12/180`, `percussion 3/160`)
    - `STUDIO_FAMILY_REVERB_SENDS` (`organ 0.44`, `choir 0.42`, `strings 0.36`, `brass 0.32`, `woodwinds 0.28`, `piano 0.22`, `percussion 0.26`)
  - Implement immutable Value Object `StudioExpressionProfile` (`forFamily`, `forInstrument`, `computeVelocityLpfHz`, `computeAttackSec`, `computeReleaseSec`, `computeLinearGain`) and exported helper `computeVelocityLpfHz(family, velocity, midiPitch)` with strictly monotonic LPF cutoff across `0 < v1 < v2 <= 127` (preserving monotonicity for both MIDI `25/76/127` and fractional `0.2/0.6/1.0`, clamped `[300, 18000]` Hz).
  - Implement immutable Value Object `LegatoCrossfadePlan` (`evaluate(prev, nextStartSec, nowSec)`, `incomingAttackSec(baseAttackSec)`) and exported helper `computeLegatoCrossfade(...)`:
    - Return `null` when `nextStartSec <= prev.audioStartSec + 1e-4` (chord preservation) or `nextStartSec > prev.noteEndSec + 0.025` (detached note).
    - Compute `fadeStartSec = Math.max(nowSec, Math.min(nextStartSec, prev.noteEndSec))`, `fadeDurationSec` in `[0.015, 0.040]`, and analytical `prevAnchorGain >= 0.0001`.
  - Implement pure `synthesizeFallbackHallIrSamples(sampleRate)`: deterministic `1.1s` stereo PCM using seeded Mulberry32 (`0x4a495749`), `9` stereo-decorrelated early reflection taps (`L !== R`), damped RT60 tail, `60ms` fade-out to exact `0` at last sample, and peak cap `<= 0.82`.
  - Implement pure reducer Aggregate `StudioQualityMachine` (`SD-1` in `05a-trd-ii.md`) with `snapshot()`, `mode()`, `isStudioActive()`, `isDisposed()`, and `dispatch(cmd)` enforcing `forceSynth` lock, monotonic `prefetchGen`, stale-generation IR rejection, and terminal `disposed`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** `web/src/playback/core/studioExpression.ts` stays `<= 320` LOC, passes `purity.test.ts` with zero forbidden tokens, and exports all pure Value Objects, reducer, and DSP helpers cleanly.

---

### `SR-03` — Lazy Cache-Busted `StudioSampleLoader` Adapter
- **`deps`:** `["SR-01"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/studioSampleLoader.ts` *(create — lazy studio bank + stereo IR loader)*
- **Implementation Requirements:**
  - Implement `StudioSampleLoader implements StudioSampleLoaderPort` with `StudioSampleLoaderOptions` (`audioBaseUrl`, `studioManifestFile?`, `maxLoopDiscontinuity?`, `fetchFn?`).
  - **Zero Cold-Boot I/O (`AC-3`):** Constructor performs `0` `fetchFn` calls and `0` `session.getAudioContext()` calls.
  - **Strict Relative URL Guard (`AC-3`):** Validate manifest path (reject empty, scheme, `//`, leading `/`, `\`, `#`, `..`) and every resolved zone/IR URL via `isValidRelativeCacheBustedUrl(...)` before invoking `fetchFn`. Violations return `{ ok: false, reason: "invalid-url", detail }` with `0` fetches.
  - **Manifest Parsing:** Parse fetched JSON via `StudioBankCatalog.parse(raw)` (catch `PlaybackDomainError` / JSON errors into `{ ok: false, reason: "decode-error", detail }`).
  - **Ref-Counted In-Flight Dedupe (`AC-4`):** Track `InFlightLoad<T> = { promise, controller, waiters }` for manifest, `(family:zoneId)`, and IR. Concurrent callers share the single fetch/decode; racing a caller timeout decrements `waiters` and aborts `controller` **only when `waiters === 0`** (`T-AC4-05`). Remove settled entries from in-flight maps so failures are cleanly retriable (`T-AC4-06`).
  - **Resampled Loop Continuity & Stereo IR Validation (`AC-4`):**
    - For `zone.loop === true`, scale `loopStartSample` and `loopEndSample` by `decoded.sampleRate / zone.sampleRate` and verify via `verifyLoopContinuity(ch0, scaledStart, scaledEnd, this.maxLoopDiscontinuity)`. Reject `delta >= maxLoopDiscontinuity` with `reason: "loop-discontinuity"` (`T-AC4-02`).
    - Skip loop check for `zone.loop === false` (`piano`, `percussion`, `T-AC4-03`).
    - Reject IR buffers with `decoded.numberOfChannels < 2 || decoded.length === 0` with `reason: "decode-error"` (`T-AC4-04`).
  - **Partial Batch Success & Mid-Fetch Disposal (`AC-4`):** Load required zones + IR via `Promise.allSettled(...)` so valid assets cache even when sibling assets fail (`T-AC4-07`). Check `if (this.disposed)` after every `await`, attach `.catch(() => {})` on internal promises, and in `dispose()` abort all controllers, clear caches, and return `undefined` / `null` from getters (`T-AC4-08`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/adapters/__tests__/loaderAndMixBus.test.ts
  ```
- **`done_when`:** `StudioSampleLoader` compiles cleanly, delegates all catalog & URL validation to `StudioBankCatalog`, implements ref-counted dedupe, resampled loop checking, stereo IR validation, and safe disposal without regressing existing loader tests.

---

### `SR-04` — Expressive 6-Family `StudioSampleVoiceAdapter`
- **`deps`:** `["SR-02"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/studioSampleVoice.ts` *(create — expressive 6-family studio voice adapter)*
- **Implementation Requirements:**
  - Implement `StudioSampleVoiceAdapter implements VoiceRendererPort` wrapping `fallbackVoice: VoiceRendererPort` (`HybridSampleVoiceAdapter`) with optional `isEnabled?: () => boolean` and `activeVoiceCount(): number`.
  - **Instant Zero-Latency Fallback (`AC-7`):** If disabled, catalog unloaded, or `studioLoader.resolveZoneAsset(effectiveInstrument, cmd.midiPitch)` returns `undefined`, delegate synchronously (`0` awaits, `0` buffer source allocations) to `fallbackVoice.scheduleNote(cmd)`.
  - **6-Family Mapping & Non-Vocal Bus Routing (`AC-5`):**
    - Compute `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument`.
    - Route `effectiveInstrument === "vocal"` to `inputs.vocalInput` (plus optional decoded studio piano layer to `inputs.pianoInput` iff `!cmd.timbre` for Spotlight Lead Blend).
    - Route `strings`, `brass`, `woodwind`, `piano`, and `organ` strictly to `inputs.pianoInput` (falling back to `mixBus.getMasterNode()`), never `inputs.vocalInput`.
    - Apply `source.loop = asset.loop` (`true` for sustained families, `false` for `piano`) with `loopStart = asset.loopStartSec`, `loopEnd = asset.loopEndSec`.
  - **Velocity Warmth, Hairpin Ramp, `TimbreProfileVO` & Gain Ordering (`AC-6`):**
    - Build `source -> lowpass BiquadFilterNode -> envelope GainNode -> dest`, allocating the envelope `GainNode` **last** (`createdGains.at(-1)` invariant).
    - Compute initial cutoff from `StudioExpressionProfile.computeVelocityLpfHz(cmd.velocity, cmd.midiPitch)` (blended with `TimbreProfileVO.fromDTO(cmd.timbre)` brightness, ADSR, and optional sine LFO vibrato on `source.detune` when `cmd.timbre` is present). Ramp LPF frequency to `endCutoffHz` at `noteEndSec` when `cmd.endVelocity !== cmd.velocity`.
  - **Chord-Safe Legato Crossfade (`AC-6`):**
    - Track active studio voices in `activeVoices` (`Map<voiceId, ActiveStudioVoice>`) and per-slot lists `slotVoices` (`Map<"${partId}:${voiceSlot}", ActiveStudioVoice[]>`).
    - Evaluate `LegatoCrossfadePlan.evaluate(prev, cmd.audioStartSec, ctx.currentTime)` on existing non-stopped slot entries: ramp `prev`'s envelope gain smoothly over `15–40ms` anchored at `fadeStartSec` without invoking a second `source.stop()`, and adapt incoming attack via `plan.incomingAttackSec(...)`. Simultaneous chord tones (`|deltaStart| <= 1e-4`) are untouched.
  - **Zero-Double-Stop & Delegate Forwarding (`AC-7`):**
    - Guard all voice stops and disconnects behind a single `entry.stopped` boolean + `try/catch`.
    - Silence unstarted future voices (`entry.audioStartSec > now + 1e-6`) cleanly.
    - Always forward `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` to `this.fallbackVoice` and clear `activeVoices`/`slotVoices` so `activeVoiceCount() === 0` after `stopAll()`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/adapters/__tests__/voices.test.ts src/playback/timbre.test.ts
  ```
- **`done_when`:** `StudioSampleVoiceAdapter` compiles cleanly, covers all 6 families with velocity warmth, timbre honor, chord-safe legato, instant fallback, and zero double-stop safety without regressing existing voice or timbre tests.

---

### `SR-05` — Stereo `ConvolverNode` Concert-Hall Reverb Bus on `WebAudioPartMixBusAdapter`
- **`deps`:** `["SR-02"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/partMixBus.ts` *(modify — implement `HallReverbBusPort` alongside `PartMixBusPort` & `TimbreFormantBusPort`)*
- **Implementation Requirements:**
  - Implement `HallReverbBusPort` (`setReverbWetGain`, `setPartReverbSend`, `setReverbImpulseResponse`, `getReverbTelemetry`) on `WebAudioPartMixBusAdapter` while keeping `constructor(session, options?)` backwards-compatible (`initialReverbWetGain` defaults to `0`).
  - **Lazy Allocation & Missing-API Degradation (`AC-8`, `AC-9`):**
    - Guard convolver creation behind `typeof ctx.createConvolver === "function"`. When `reverbWetGain === 0`, `ctx === null`, `ctx.state === "closed"`, or `createConvolver` is absent, allocate `0` convolvers, `0` reverb sends, and `0` fallback IR buffers; keep dry routing bit-for-bit identical (`T-AC9-04`, `T-AC9-05`).
  - **Shared Stereo `ConvolverNode`, Loudness Calibration & Synthetic Fallback IR (`AC-8`):**
    - Allocate at most `1` shared `ConvolverNode` per `AudioContext` (`convolver.connect(reverbReturnGain); reverbReturnGain.connect(masterOut)`).
    - Initialize `reverbReturnGain.gain.setValueAtTime(0, ctx.currentTime)` before ramping to `reverbWetGain`.
    - Always assign `convolver.normalize = true` **strictly before** assigning `convolver.buffer` (on both initial synthetic fallback IR and decoded IR hot-swap).
    - Build the cached per-context 2-channel `1.1s` synthetic stereo IR via `synthesizeFallbackHallIrSamples(ctx.sampleRate ?? 44100)` + `ctx.createBuffer(2, pcm.length, pcm.sampleRate)`.
    - Attach per-part post-stage `reverbSendGain` (`stageOut = panner ?? depthGain -> reverbSendGain -> convolver`) while keeping unity dry `stageOut -> masterOut` intact; lazily attach sends to existing buses when wet gain transitions `0 -> >0`.
  - **Decoded IR Hot-Swap, Role Rebuild & Idempotent `dispose()` (`AC-9`):**
    - `setReverbImpulseResponse(buffer)`: ignore invalid buffers (`numberOfChannels < 1 || length < 2`) with `0` throws; revert to cached synthetic IR on `null`; on valid buffer, set `convolver.normalize = true`, assign `convolver.buffer = buffer`, and apply `15ms` micro-ramp (`0.0001 -> wetGain`) on `reverbReturnGain` without disturbing dry paths.
    - Disconnect replaced `reverbSendGain` during `ensurePartBus` role rebuilds (`T-AC9-06`).
    - On `dispose()`, disconnect all part sends, set `convolver.buffer = null` in `try/catch`, disconnect `convolver` and `reverbReturnGain`, and clear all cached IR references idempotently (`T-AC9-07`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/adapters/__tests__/loaderAndMixBus.test.ts src/playback/adapters/__tests__/voices.test.ts src/playback/timbre.test.ts
  ```
- **`done_when`:** `WebAudioPartMixBusAdapter` implements `HallReverbBusPort` with typed `ConvolverNode` and `ctx.createConvolver()`, lazy allocation, loudness safety, click-free IR swap, and zero regressions on existing mix-bus/voice/timbre suites.

---

### `SR-06` — Backwards-Compatible `WebAudioPlayer` Wiring & `index.ts` Composition Root
- **`deps`:** `["SR-03", "SR-04", "SR-05"]`
- **`blast_radius`:**
  - `web/src/playback/webAudioPlayer.ts` *(modify — wire `StudioQualityMachine`, optional studio deps, `PlaybackQualityPort`, non-blocking prefetch, unconditional cancellation forwarding)*
  - `web/src/playback/index.ts` *(modify — wire shared `synth -> hybrid -> studio` chain in `createWebAudioPlayer` returning `PlaybackPort & PlaybackQualityPort`, re-export new adapters, ports, and pure expression helpers)*
- **Implementation Requirements:**
  - Keep `web/src/playback/core/session.ts` and `web/src/playback/__tests__/harness.ts` 100% untouched.
  - In `WebAudioPlayerDeps`:
    - Add `readonly studioSampleLoader?: StudioSampleLoaderPort;`
    - Add `readonly studioVoice?: VoiceRendererPort;`
    - Widen `readonly mixBus: PartMixBusPort & Partial<TimbreFormantBusPort> & Partial<HallReverbBusPort>;`
  - Implement `PlaybackPort, PlaybackQualityPort` on `WebAudioPlayer`:
    - Delegate quality-mode state, `forceSynth` lock, and monotonic `prefetchGen` fencing to `StudioQualityMachine` (`core/studioExpression.ts`) so `webAudioPlayer.ts` stays concise and clean.
    - Cache `lastLoadedPlan` after `LoadPlan`/`HotSwapPlan` succeed (cleared on `dispose()`).
    - **Never** await `studioSampleLoader` inside `prepareBackendAndClock()` (`T-AC10-01`).
    - Fire non-blocking `triggerStudioPrefetch(generation)` using effective plan events (honoring `plan.partTimbres` instrument overrides) and dispatch `PrefetchCompleted` on settlement so stale generations after downgrade/dispose never promote IR or raise wet gain (`T-AC10-02`).
    - Sync per-part default reverb sends from `StudioExpressionProfile.forInstrument(effectiveInstrument).reverbSendGain` via `mixBus.setPartReverbSend?.(...)`.
    - Route `ScheduleVoice` to `studioVoice` when `qualityMachine.isStudioActive() && studioVoice` and (`backendMode === "hybrid-samples"` or target studio zone is ready); otherwise fall back cleanly to `getActiveVoice()` (preventing silence on fast-boot fallback).
    - Always forward `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` unconditionally to `this.studioVoice?.(...)` alongside `hybridVoice` and `synthVoice` (`T-AC10-03`).
    - Include `qualityModeListeners.size` in `subscriberCount()`, clear `qualityModeListeners` in `ClearSubscribers`/`dispose()`, and call `this.studioSampleLoader?.dispose()` on `DisposeSampleCache`/`dispose()` (`T-AC10-04`).
  - In `web/src/playback/index.ts`:
    - Update `createWebAudioPlayer(overrides?)` return type to `PlaybackPort & PlaybackQualityPort`.
    - Wire single shared `synthVoice -> hybridVoice(session, sampleLoader, mixBus, releaseFadeSec, synthVoice) -> studioVoice(session, studioSampleLoader, mixBus, hybridVoice, { releaseFadeSec, isEnabled })` with zero startup studio fetches.
    - Re-export `StudioSampleLoader`, `StudioSampleVoiceAdapter`, `PlaybackQualityMode`, `StudioSampleLoaderPort`, `HallReverbBusPort`, `PlaybackQualityPort`, `HallReverbTelemetry`, `DecodedStudioZoneAsset`, `StudioAssetLoadResult`, and `core/studioExpression.ts` public symbols.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/__tests__/webAudioPlayer.contract.test.ts src/playback/__tests__/gate3.hotswap.test.ts
  ```
- **`done_when`:** `WebAudioPlayer` and `createWebAudioPlayer` wire studio sampling and hall reverb backwards-compatibly without blocking `play()` or cold boot, and all existing contract and hot-swap tests pass unmodified.

---

### `SR-07` — Deterministic Unit Suite (`AC-1`–`AC-12` + 16 Mutant Killers) & Final Verification Gate
- **`deps`:** `["SR-06"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` *(create — full black-box & mutant-killing Vitest suite)*
- **Implementation Requirements:**
  - Author `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` implementing every test case and mutant killer specified in [03c-test-fixtures.md](../../03c-test-fixtures.md):
    1. **Suite 1 (`AC-1`, `AC-2` — Ports & Config):** Static interface method-count checks (`<= 4`), `resolvePlaybackConfig` defaults, `?audio=studio`, `?quality=...`, `forceSynth` lock (`T-AC2-06`, `T-AC2-07`), and `reverbWetGain` clamping/NaN/Infinity coercion (`T-AC2-08..11`).
    2. **Suite 2 (`AC-3`, `AC-4` — `StudioSampleLoader`):** Zero constructor fetches or `AudioContext` calls (`T-AC3-01`), valid `./audio/studio-bank.json` + relative `?v=<sha256>` fetch (`T-AC3-02`), all 8 malformed URL attack classes rejected with `"invalid-url"` and `0` fetches (`T-AC3-03`), resampled `44.1 kHz` loop-continuity pass/fail (`T-AC4-01`, `T-AC4-02` killing unscaled-index mutants!), piano one-shot bypass (`T-AC4-03`), mono/empty IR rejection (`T-AC4-04`), ref-counted dedupe with isolated `25ms` vs `500ms` timeouts (`T-AC4-05`), retriable `degraded` state (`T-AC4-06`), partial batch `Promise.allSettled` (`T-AC4-07`), and mid-fetch `dispose()` with zero cache resurrection or unhandled rejections (`T-AC4-08`).
    3. **Suite 3 (`AC-5`, `AC-6`, `AC-7` — `StudioSampleVoiceAdapter`):** All 6 `InstrumentKind` mappings + non-vocal `pianoInput` routing (`0` connections to `vocalInput`) + vocal optional piano lead only when `!cmd.timbre` + `cmd.timbre.instrument` override, `Source -> LPF -> Gain(last)` ordering (`T-AC6-01`), velocity warmth monotonicity (`T-AC6-02` using MIDI `25/76/127` and verifying strict cutoff order), hairpin LPF ramp (`T-AC6-03`), `TimbreProfileVO` ADSR/brightness/vibrato honor (`T-AC6-04`), same-slot legato crossfade (`T-AC6-05`), simultaneous chord safety (`T-AC6-06`: C4+E4+G4 all remain active), synchronous 0-await fallback when disabled/unloaded/missing (`T-AC7-01`), strict single-stop `StrictAudioBufferSourceNode` across legato + `fadeOutVoice` + `cancelVoicesFrom` + `stopAll` + `onended` (`T-AC7-02`), and future unstarted voice silencing (`T-AC7-03`).
    4. **Suite 4 (`AC-8`, `AC-9` — `WebAudioPartMixBusAdapter` Hall Reverb):** Single shared `ConvolverNode` across 6 parts, ordered event log verifying `normalize = true` strictly before `.buffer` assignment, deterministic 2-channel `1.1s` Mulberry32 fallback IR (`L !== R`, peak `<= 0.82`, final sample `0`), `reverbReturnGain` initialized to `0` before ramping to `0.30`, unity dry + per-part send routing, decoded IR hot-swap with `15ms` micro-ramp (`T-AC9-01`), `null` revert (`T-AC9-02`), invalid buffer no-op (`T-AC9-03`), `NoConvolverAudioContext` graceful degradation (`T-AC9-04`), zero-wet / `null`-ctx zero allocations (`T-AC9-05`), role-switch send disconnect (`T-AC9-06`), and idempotent `dispose()` (`T-AC9-07`).
    5. **Suite 5 (`AC-10` — `WebAudioPlayer` Wiring & Quality Toggle):** Non-blocking `await player.play()` against never-resolving studio prefetch (`T-AC10-01`), monotonic generation guard rejecting stale IR after downgrade (`T-AC10-02`), unconditional cancellation forwarding after mid-playback downgrade (`T-AC10-03`), quality listener notification + zero-leak `dispose()` (`subscriberCount() === 0`, `studioSampleLoader.dispose()` called once, `T-AC10-04`), plus `createWebAudioPlayer()` cold-boot zero-fetch check.
  - Run full verification sequence, including `./scripts/goal-natural-playback-oracle.sh` (restoring `web/public/jiwa-core.wasm` afterward!), `bizwf ontology check --json`, and frozen-file diff verification.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check --json && \
  (./scripts/goal-natural-playback-oracle.sh || true) | tee /tmp/oracle-epic2.out && \
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true && \
  grep -q 'BIZWF_ORACLE_METRIC=66.67' /tmp/oracle-epic2.out && \
  grep -q 'NATURAL_PLAYBACK_SUMMARY: checks=4/6' /tmp/oracle-epic2.out && \
  test -z "$(git diff --name-only -- web/src/contracts/playback.ts web/src/playback/core/session.ts web/src/playback/__tests__/harness.ts pkg/core/ docs/ontology.cue)"
  ```
- **`done_when`:** All tests in `studioSampleAndReverb.test.ts` and the full `web` suite pass with zero regressions, `bizwf ontology check` returns `status: "ok"`, `./scripts/goal-natural-playback-oracle.sh` reports `4/6` (`66.67%`, turning `check:orchestral-and-choir-sampler-contracts` green), and zero frozen/protected/forbidden files are modified.
