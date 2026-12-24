# 05b. Implementation Task DAG (`playback`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `playback`  
> **Owner:** `tech-lead-domain` (`playback`)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md)  
> **Exclusive Write Scope:** `web/src/playback/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`  
> **Contract Freeze Rule:** `editor-ui` owns updating frozen `web/src/contracts/*.ts` verbatim from `04a-trd-i-c4.md` §6.4 (`docs/ontology.cue` enforces `web_playback -> allowed_imports: ["web_contracts"]`). Never modify `web/src/contracts/*`, `pkg/core/*`, `web/src/engraver/*`, `web/src/core-client/*`, or `web/src/editor/*`.

---

## Task Execution Order (Dependency DAG)

### `PB-1` — Pre-Flight Contract Verification, Domain Errors, Config & Segregated Internal Ports
- **`deps`**: `[]`
- **`blast_radius`**:
  - `web/src/playback/core/errors.ts`
  - `web/src/playback/config.ts`
  - `web/src/playback/ports.ts`
- **`oracle`**:
  ```bash
  rg -q "hotSwapPlan" web/src/contracts/playback.ts && rg -q "PlayheadSpan" web/src/contracts/playback.ts && npm --prefix web exec tsc -- --noEmit
  ```
- **`done_when`**:
  - Confirmed read-only `web/src/contracts/playback.ts` and `web/src/contracts/score.ts` match `04a-trd-i-c4.md` §6.4 verbatim (including `TimedEvent`, `PlayheadSpan`, `MeasureSpan`, `PlaybackPlan`, `AudioBackendMode = "idle" | "loading" | "hybrid-samples" | "synth-fallback"`, `MixState`, `StagePosition`, `LoopBracket`, `TempoTrainerConfig`, `PlayheadFrame`, and `PlaybackPort`). If running in an isolated worktree before `editor-ui` lands the frozen contract update, escalate via `bizwf block --epic satb-choir --artifact software --domain playback --reason "Awaiting frozen Epic 2 web/src/contracts/playback.ts"` rather than editing `web/src/contracts/*`.
  - `web/src/playback/core/errors.ts` defines all 8 typed `PlaybackErrorCode`s (`ErrInvalidPlaybackPlan`, `ErrPlaybackDisposed`, `ErrInvalidSeekTime`, `ErrInvalidPitchZone`, `ErrInvalidLoopBracket`, `ErrInvalidTempoTrainer`, `ErrInvalidStagePosition`, `ErrInvalidAuditionPitch`).
  - `web/src/playback/ports.ts` defines all 8 consumer-owned internal ports with strictly **`<= 4` methods per interface** (`AudioSessionPort`: 4, `ClockPort`: 3, `FrameSchedulerPort`: 4, `SampleLoaderPort`: 4, `VoiceRendererPort`: 4, `PartMixBusPort`: 4, `AuditionVoicePort`: 2, `PlaybackLoggerPort`: 2).
  - `web/src/playback/config.ts` adds `minSwapLeadSec` (`0.025`) and `maxLoopDiscontinuity` (`0.005`) and compiles cleanly under `strict: true` and `noUncheckedIndexedAccess: true`.

---

### `PB-2` — Pure Value Objects: `AudioZoneCatalog`, `TrimWindow`, `StagePositionVO`, `PartMixPolicy`, `TempoTrainerState` & `LoopWindow`
- **`deps`**: `[PB-1]`
- **`blast_radius`**:
  - `web/src/playback/core/audioCatalog.ts`
  - `web/src/playback/core/silenceTrim.ts`
  - `web/src/playback/core/mixAndStage.ts`
  - `web/src/playback/core/tempoAndLoop.ts`
  - `web/src/playback/core/__tests__/valueObjects.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/core/__tests__/valueObjects.test.ts
  ```
- **`done_when`**:
  - `AudioZoneCatalog` maps all MIDI pitches `21..108` (`A0..C8`) deterministically to the 14 Piano zones (`42, 48, 51, ..., 84`) and 4 Vocal excitation zones (`40, 48, 60, 72`), tie-breaking downward, with exact `2^((m - root)/12)` rate.
  - `silenceTrim.ts` preserves `-54 dBFS` / `45ms` / `2ms`-ramp MP3 priming trim and adds pure `verifyLoopContinuity(pcm, start, end, 0.005)` verifying both passing seamless buffers and failing discontinuous seams.
  - `StagePositionVO` computes exact `pan = (2x-1)*0.85`, `depthGainLinear = 10^(-6*y/20)`, `lpfHz = 4200 - 1400*y`, and Choral Arc defaults (`S(0.22,0.20)`, `A(0.78,0.20)`, `T(0.35,0.65)`, `B(0.65,0.65)`, `Piano(0.50,0.85)`).
  - `PartMixPolicy` produces exact verified gains: `full` (`1.0`), `spotlight` focused (`partMixGain = 1.0`, `vocalSend = 0.794`, `pianoSend = 0.562`) vs. non-focused (`partMixGain = 0.2818`, `vocalSend = 1.0`, `pianoSend = 0.0`), `hard-solo` (`1.0` vs. `0.0`), `missing-one` (`0.0` vs. `1.0`), and `mutedPartIds` (`0.0`).
  - `TempoTrainerState` enforces integer `rateBps ∈ [5000..12500]`, `rampStepBps ∈ {0, 500}`, and proves `advanceOnLoopWrap()` caps strictly at `10000` (e.g., `9700 + 500 -> 10000`, `10000 + 500 -> 10000`, `AC-16` Mutant 1).

---

### `PB-3` — Multi-Part `ValidatedPlaybackPlan`, `HotSwapReconciler` & Pure `LookaheadWindowPolicy`
- **`deps`**: `[PB-2]`
- **`blast_radius`**:
  - `web/src/playback/core/validatedPlan.ts`
  - `web/src/playback/core/hotSwap.ts`
  - `web/src/playback/core/policies.ts`
  - `web/src/playback/core/__tests__/planAndHotSwap.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/core/__tests__/planAndHotSwap.test.ts
  ```
- **`done_when`**:
  - `ValidatedPlaybackPlan.fromDTO()` validates multi-part v2.0 plans (including 4-bar `10.000s` & 8-bar `20.000s` *Abide With Me* SATB with coalesced Tenor Bar 4 `1.875s` tie + `2` `PlayheadSpan`s, all-rest scores with `events: []`, and Epic 1 single-melody upgraded plans), rejects gapped/non-monotonic/out-of-range plans with `ErrInvalidPlaybackPlan`, and resolves multi-staff `PlayheadFrame` (`activeEventIdsByStaff`, `activeMeasureId`, `progressInMeasure`, `activeEventId`, `progressInEvent`) in `O(1)` amortized / `O(log N)` fallback.
  - `findNextBeatBoundary(afterSongSec)` returns exact beat-grid boundaries across `4/4`, `3/4`, `6/8`, pickup bars, and mid-score tempo changes.
  - `HotSwapReconciler` + `SustainingVoiceLedger` correctly classify sustaining voices crossing `swapSongSec` into `keep` (unchanged pitch & remaining duration) vs. `fadeOut` (removed, pitch-changed, or shortened), and handle deleted mid-bar and deleted final-bar edge cases.
  - `LookaheadWindowPolicy` applies `timingOffsetUs` humanization (clamped `>= 0s`), rate scaling (`rateBps / 10000`), sustained `velocity -> endVelocity` hairpins, and strict horizon capping at `min(horizon, loopEndSec, swapSongSec)`.

---

### `PB-4` — `PlaybackSession` Aggregate Root Reducer & Static Purity Gate (Gate #3 Core)
- **`deps`**: `[PB-3]`
- **`blast_radius`**:
  - `web/src/playback/core/commands.ts`
  - `web/src/playback/core/effects.ts`
  - `web/src/playback/core/session.ts`
  - `web/src/playback/core/__tests__/session.test.ts`
  - `web/src/playback/core/__tests__/purity.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/core/__tests__/session.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`**:
  - Every state transition and guard in `docs/epics/satb-choir/diagrams/05a-playback-state.excalidraw` (`SD-1` – `SD-3`) is proven by deterministic Vitest reducer tests:
    1. Cold boot (`idle -> loading -> hybrid-samples | synth-fallback`), warm fast-path restart (`< 50ms`), and stale `BackendAndClockReady(gen != playGen)` race drop (`[]`).
    2. **Two-Phase Hot-Swap (`AC-14`, Gate #3):** edit behind playhead, edit at/ahead of playhead, rapid 10-edit burst coalescing in `O(1)`, live BPM change re-anchoring without playhead jump, unchanged sustaining voice preserved, changed/shortened voice faded (`15ms`), deleted currently playing mid-bar & final-bar (looped wrap + unlooped `15ms` fade + `EmitEnded`).
    3. **Loop Bracket & Tempo Trainer (`AC-16`, Gate #3):** sample-accurate loop wrap pre-scheduling Bar `M` Beat 1 at `wrapClockSec`, `+5%/loop` auto-ramp emitting `EmitRateChange` capped at `10000`, live `SetTempoTrainer` re-anchoring cleanly with zero playhead discontinuity.
    4. **Rehearsal Mix, 2D Stage & Audition (`AC-15`):** `SetMixState`, `SetStagePosition`, and `AuditionChord` emit exact effects with zero disruption to active transport/cursor/loop.
    5. Zero-mutation error tests for all 8 `PlaybackErrorCode`s + idempotent `Dispose`.
  - `purity.test.ts` statically verifies **0** forbidden browser, Web Audio, DOM, timer, WASM, `ScoreDTO`, `engraver`, `editor`, or duplicate `Rational` references across all non-test files in `web/src/playback/core/`.

---

### `PB-5` — Offline 18-Asset Audio Pack Builder & Zero-Crossing Loop Verifier (Gate #3 Assets)
- **`deps`**: `[PB-1]`
- **`blast_radius`**:
  - `scripts/build-audio-pack.mjs`
  - `web/public/audio/piano-42-gb2.mp3`
  - `web/public/audio/piano-48-c3.mp3` *(verified/preserved)*
  - `web/public/audio/piano-51-eb3.mp3` *(verified/preserved)*
  - `web/public/audio/piano-54-gb3.mp3` *(verified/preserved)*
  - `web/public/audio/piano-57-a3.mp3` *(verified/preserved)*
  - `web/public/audio/piano-60-c4.mp3` *(verified/preserved)*
  - `web/public/audio/piano-63-eb4.mp3` *(verified/preserved)*
  - `web/public/audio/piano-66-gb4.mp3` *(verified/preserved)*
  - `web/public/audio/piano-69-a4.mp3` *(verified/preserved)*
  - `web/public/audio/piano-72-c5.mp3` *(verified/preserved)*
  - `web/public/audio/piano-75-eb5.mp3` *(verified/preserved)*
  - `web/public/audio/piano-78-gb5.mp3` *(verified/preserved)*
  - `web/public/audio/piano-81-a5.mp3` *(verified/preserved)*
  - `web/public/audio/piano-84-c6.mp3` *(verified/preserved)*
  - `web/public/audio/vocal-40-e2.wav`
  - `web/public/audio/vocal-48-c3.wav`
  - `web/public/audio/vocal-60-c4.wav`
  - `web/public/audio/vocal-72-c5.wav`
  - `web/public/audio/manifest.json`
  - `web/public/audio/LICENSE.txt`
- **`oracle`**:
  ```bash
  node scripts/build-audio-pack.mjs && node scripts/build-audio-pack.mjs --verify
  ```
- **`done_when`**:
  - Generates 14 Piano mono `44.1 kHz` `96 kbps` CBR MP3s (`Gb2` + `C3..C6`) and 4 uncompressed 16-bit `22.05 kHz` mono PCM Vocal excitation WAVs (`E2, C3, C4, C5`) deterministically offline (zero network calls, CC0-1.0 in `LICENSE.txt`).
  - `--verify` confirms all 18 files match `manifest.json` v2.0 SHA-256 checksums, combined size **`<= 460,800` bytes (`450 KB`)** (target `~414 KB`), Vocal WAV subtotal **`<= 131,072` bytes (`128 KB`)**, and PCM loop continuity **`|s[loopStart] - s[loopEnd]| < 0.005`** on all 4 Vocal WAVs (`AC-13`, Gate #3).

---

### `PB-6` — Dual-Asset Sample Loader & Per-Part Spotlight / 3-Band Formant / 2D Stage Bus Adapter
- **`deps`**: `[PB-2, PB-5]`
- **`blast_radius`**:
  - `web/src/playback/adapters/sampleLoader.ts`
  - `web/src/playback/adapters/partMixBus.ts`
  - `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/adapters/__tests__/loaderAndMixBus.test.ts
  ```
- **`done_when`**:
  - `FetchWebAudioSampleLoader` implements the 4-method `SampleLoaderPort`, loads only relative local `./audio/*` URLs (rejects `http(s)://`), trims Piano MP3 priming silence, validates Vocal WAV loop continuity (`< 0.005`), and honors `250ms` priority decode timeout + idle prefetch.
  - `WebAudioPartMixBusAdapter` builds `[Piano Input] + [Vocal Input -> 3-Band Parallel Formant BiquadFilterNodes (S/A/T/B)] -> PartMixGain (15ms) -> DepthLPF (4200..2800 Hz) -> DepthGain (0..-6 dB) -> StereoPannerNode ([-0.85..+0.85]) -> Master DynamicsCompressorNode -> destination`.
  - Unit tests verify exact Spotlight `-11 dB` (`0.2818`), Hard Solo (`0.0`), Missing-One (`0.0`), 2D Stage pan/depth/LPF `linearRampToValueAtTime(..., now + 0.015)`, and graceful headless no-op behavior when `AudioContext` is absent.

---

### `PB-7` — Hybrid Sample Voice Renderer, `SynthFallback` Voice Renderer & Audition Voice Adapters
- **`deps`**: `[PB-6]`
- **`blast_radius`**:
  - `web/src/playback/adapters/hybridVoiceRenderer.ts`
  - `web/src/playback/adapters/synthFallbackVoice.ts`
  - `web/src/playback/adapters/auditionVoice.ts`
  - `web/src/playback/adapters/__tests__/voices.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/adapters/__tests__/voices.test.ts
  ```
- **`done_when`**:
  - `HybridSampleVoiceAdapter` schedules Piano one-shot buffers and looped Vocal WAV buffers (`loop = true`) onto `PartMixBusPort`, ramps hairpin envelopes (`velocity -> endVelocity`), applies `15ms` anti-click release fade, and implements targeted `cancelVoicesFrom(audioStartSec)` and `fadeOutVoice(voiceId, atAudioSec, fadeSec)`.
  - Per-voice `stopped: boolean` guard is proven under double-cancel / rapid hot-swap / `stopAll()` stress tests with **`0` `InvalidStateError`** and **`0` leaked active voice handles**.
  - `SynthFallbackVoiceAdapter` routes through the exact same `PartMixBusPort` with identical `cancelVoicesFrom` / `fadeOutVoice` / hairpin / `stopped` guards and safe headless no-op when `AudioContext` is unavailable.
  - `HybridAuditionVoiceAdapter` plays cumulative chord-stack previews (`<= 8` pitches) without interfering with transport voices.

---

### `PB-8` — `WebAudioPlayer` Composition Facade (`PlaybackPort`) & Public Barrel
- **`deps`**: `[PB-4, PB-7]`
- **`blast_radius`**:
  - `web/src/playback/webAudioPlayer.ts`
  - `web/src/playback/index.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec tsc -- --noEmit
  ```
- **`done_when`**:
  - `WebAudioPlayer` implements frozen Epic 2 `PlaybackPort` verbatim (`unlock`, `loadPlan`, `hotSwapPlan`, `play`, `pause`, `stop`, `setMixState`, `setStagePosition`, `setLoopBracket`, `setTempoTrainer`, `auditionChord`, `getBackendMode`, `getTransportState`, `onPlayhead`, `onRateChange`, `onEnded`, `onBackendChange`, `dispose`).
  - `createWebAudioPlayer(config?)` in `web/src/playback/index.ts` wires `WebAudioSessionAdapter`, `AudioContextClockAdapter`, `PerformanceClockAdapter`, `BrowserFrameSchedulerAdapter`, `FetchWebAudioSampleLoader`, `WebAudioPartMixBusAdapter`, `HybridSampleVoiceAdapter`, `SynthFallbackVoiceAdapter`, and `HybridAuditionVoiceAdapter` into `WebAudioPlayer`.
  - Cleanly removes superseded Epic 1 `pianoSamplerVoice.ts` if replaced by `hybridVoiceRenderer.ts` (zero dead files).

---

### `PB-9` — Gate #3 Contract Suite: Hot-Swap Determinism, Loop/Tempo-Trainer, Spotlight/Stage & Leak Stress
- **`deps`**: `[PB-8]`
- **`blast_radius`**:
  - `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`
  - `web/src/playback/__tests__/gate3.hotswap.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/__tests__/
  ```
- **`done_when`**:
  - Deterministic `FakeClock` + `RecordingVoiceSpy` + `RecordingMixBusSpy` contract tests prove all **Gate #3** and `AC-13`–`AC-16` requirements:
    1. **Cold & Warm Boot:** single-gesture `unlock()` + `play()` transitions `idle -> loading -> hybrid-samples` (and `idle -> synth-fallback` under `forceSynth: true` or timeout/error); stalled `AudioContext` automatically engages `PerformanceClock` and drives `60fps` `PlayheadFrame`s across 8-bar *Abide With Me* (`20.000s`, 4 staves, coalesced Tenor Bar 4 tie) with `<= 5ms` virtual clock error.
    2. **Hot Edit-While-Playing (`AC-14`):** editing behind/at playhead, rapid 10-edit burst coalescing, deleted currently playing mid-bar & final-bar, live BPM change — **`0` stuck voices, `0` double-triggers, `0` `InvalidStateError`, `0` transport stops**.
    3. **Spotlight, Hard Solo, Missing-One & 2D Stage (`AC-15`):** Spotlight sets Alto `1.0` (`0 dB`) and `S, T, B` to `0.2818` (`-11 dB`); Hard Solo mutes others (`0.0`); Missing-One mutes target (`0.0`); 2D Stage updates pan `[-0.85..+0.85]`, depth `-6*y dB`, LPF `4200..2800 Hz` smoothly over `15ms`.
    4. **Loop Bracket & Tempo Trainer (`AC-16`):** sample-accurate loop wrap across `[Bar 1..4]` with `+5%/loop` ramping `7500 -> 8000 -> ... -> 10000` (capped strictly at `10000`, emitting `onRateChange`), live rate change with zero jump, `<= 5ms` sync.
    5. **Audition & Leak Resilience:** `auditionChord([67, 63, 58, 51], "soprano")` plays cleanly without disturbing transport; 1,000 `create -> loadPlan -> play -> hotSwapPlan -> pause -> stop -> dispose` cycles leave **`0` active timers, `0` retained subscribers, `0` active voices**.

---

### `PB-10` — Final Domain Verification Gate: Typecheck, Full Vitest Suite, Audio Pack, Ontology & Boundary Audit
- **`deps`**: `[PB-5, PB-9]`
- **`blast_radius`**:
  - `web/src/playback/**` (verification only; no new production scope)
- **`oracle`**:
  ```bash
  npm --prefix web exec tsc -- --noEmit && npm --prefix web exec vitest -- run src/playback/ && node scripts/build-audio-pack.mjs --verify && bizwf ontology check && ! rg -n "(https?://|__jiwaCore|verovio|ScoreDTO|web/src/editor|web/src/engraver)" web/src/playback/
  ```
- **`done_when`**:
  - `tsc --noEmit` exits `0` with zero errors under `strict: true` and `noUncheckedIndexedAccess: true`.
  - All `playback` unit, purity, adapter, and Gate #3 contract tests pass (`0` failures, `0` skipped).
  - `node scripts/build-audio-pack.mjs --verify` confirms all 18 audio files, valid SHA-256 `manifest.json`, `LICENSE.txt`, combined size `<= 460,800 B`, vocal WAV subtotal `<= 131,072 B`, and loop continuity `< 0.005`.
  - `bizwf ontology check` exits `0` with zero violations on `web_playback`.
  - Static boundary grep confirms `0` external `http(s)://` URLs, `0` `__jiwaCore` / WASM references, `0` `verovio` references, `0` `ScoreDTO` references, and `0` cross-domain imports anywhere under `web/src/playback/`.
  - SWE updates `docs/epics/satb-choir/domains/playback/06-software.md` with complete verification evidence and hands off to `tech-lead-domain` (`playback`) for Stage 5 review.
