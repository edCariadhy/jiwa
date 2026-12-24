# 06. Software Implementation Summary (`playback`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)
> **Bounded Domain:** `playback`
> **Stage:** Stage 5 (`swe-agent`)
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md)
> **Exclusive Write Scope Respected:** `web/src/playback/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs` (zero edits to `web/src/contracts/*`, `pkg/core/*`, `web/src/engraver/*`, `web/src/core-client/*`, or `web/src/editor/*`).

---

## 1. Delivered Modules & Domain Architecture (`PB-1` – `PB-9`)

### 1.1 Segregated Ports, Errors & Configuration (`PB-1`)
- **`web/src/playback/core/errors.ts`**: Defines all 8 typed `PlaybackErrorCode`s (`ErrInvalidPlaybackPlan`, `ErrPlaybackDisposed`, `ErrInvalidSeekTime`, `ErrInvalidPitchZone`, `ErrInvalidLoopBracket`, `ErrInvalidTempoTrainer`, `ErrInvalidStagePosition`, `ErrInvalidAuditionPitch`).
- **`web/src/playback/ports.ts`**: Defines 8 consumer-owned internal ports strictly `<= 4` methods per interface (`AudioSessionPort` [4], `ClockPort` [3], `FrameSchedulerPort` [4], `SampleLoaderPort` [4], `VoiceRendererPort` [4], `PartMixBusPort` [4], `AuditionVoicePort` [2], `PlaybackLoggerPort` [2]).
- **`web/src/playback/config.ts`**: Configures `minSwapLeadSec` (`0.025`), `maxLoopDiscontinuity` (`0.005`), `releaseFadeSec` (`0.015`), `decodeTimeoutMs` (`250`), `clockProbeMs` (`100`), `lookaheadIntervalMs` (`25`), `lookaheadWindowSec` (`0.100`), and `?audio=synth`.

### 1.2 Pure Domain Core (`web/src/playback/core/`, `PB-2` – `PB-4`)
Every file under `web/src/playback/core/` contains zero Web Audio, DOM, timer, WASM, `ScoreDTO`, `engraver`, `editor`, or duplicate `Rational` references and stays `<= 500` LOC:
- **`audioCatalog.ts`**: `AudioZone` and `AudioZoneCatalog` mapping MIDI `21..108` (`A0..C8`) deterministically to 14 Piano zones (`42, 48, 51, ..., 84`) and 4 Vocal excitation zones (`40, 48, 60, 72`) with downward tie-breaks and exact `2^((m - root)/12)` playback rates. *(Superseded `pitchZones.ts` removed.)*
- **`silenceTrim.ts`**: `TrimWindow` (`-54 dBFS`, `45ms` cap, `2ms` ramp-in) for Piano MP3 priming trim + `verifyLoopContinuity(pcm, loopStart, loopEnd, 0.005)` pure DSP guard for Vocal WAV loops.
- **`mixAndStage.ts`**: `StagePositionVO` (`pan = (2x-1)*0.85`, `depthGainLinear = 10^(-6*y/20)`, `lpfHz = 4200 - 1400*y`, Choral Arc defaults), `PartProfileResolver` (`resolveFromPlan` preserving canonical part order from `playheadSpans` before overlaying `events`), `getFormantBankSpec` (3-band `F1/F2/F3` per `S/A/T/B/melody/piano`), and `PartMixPolicy` (`full`, `spotlight` `1.0` / `0.794` / `0.562` vs. `0.2818`, `hard-solo`, `missing-one`, `mutedPartIds`).
- **`tempoAndLoop.ts`**: `TempoTrainerState` (integer basis points `rateBps ∈ [5000..12500]`, `rampStepBps ∈ {0, 500}`, `+5%/loop` capped strictly at `10000`) and `LoopWindow` (`fromBracket`, `contains`, `reclampTo`).
- **`planValidation.ts` & `validatedPlan.ts`**: `ValidatedPlaybackPlan` enforcing `INV-1` over `MeasureSpan[]`, partitioning per-staff `PlayheadSpan[]` into the primary gapless Voice-1 `[0..totalDurationSec]` timeline while validating overlapping secondary voice spans (`Voice 2`), and validating sorted `TimedEvent[]` (including all-rest scores and coalesced ties), `findNextBeatBoundary`, and `O(1)` amortized / `O(log N)` binary-search multi-staff `PlayheadFrame` resolution.
- **`hotSwap.ts` & `policies.ts`**: `SustainingVoiceLedger`, `HotSwapPending` (`swapSongSec` + beat-mapped `nextSwapSongSec`, `O(1)` burst coalescing), `HotSwapReconciler` (keep unchanged sustaining voices across `(swapSongSec, nextSwapSongSec)`, fade removed/changed/tempo-altered voices in `15ms`), rate-aware `PlayheadCursor`, `BackendSelectionPolicy`, and `LookaheadWindowPolicy`.
- **`commands.ts`, `effects.ts`, `sessionHelpers.ts`, `sessionLoop.ts`, `session.ts`**: `PlaybackSession` Aggregate Root governing the pure reducer state machine (`SD-1` – `SD-3`) with `playGeneration` race cancellation, two-phase beat-boundary hot-swap with `(measureIndex, progressInMeasure)` live BPM continuity, sample-accurate loop wrap + Tempo Trainer ramp, mix/stage updates, chord audition, and idempotent disposal.

### 1.3 Offline 18-Asset Audio Pack (`PB-5`)
- **`scripts/build-audio-pack.mjs`**: Offline generator and `--verify` validator producing:
  - 14 Piano mono `44.1 kHz` `96 kbps` CBR MP3s (`piano-42-gb2.mp3` + preserved `piano-48-c3.mp3`..`piano-84-c6.mp3`).
  - 4 Vocal 16-bit `22.05 kHz` mono PCM WAVs (`vocal-40-e2.wav`, `vocal-48-c3.wav`, `vocal-60-c4.wav`, `vocal-72-c5.wav`) synthesized with half-sample symmetric cosine harmonics over exact integer cycles (`|s[0] - s[N-1]| < 0.005`, zero DC offset).
  - **`web/public/audio/manifest.json`** (`schemaVersion: "2.0"`) and **`web/public/audio/LICENSE.txt`** (`CC0-1.0`).
  - Verified footprint: **`413,218` bytes** total (`<= 460,800` B `450 KB` budget), **`106,016` bytes** Vocal WAV subtotal (`<= 131,072` B `128 KB` budget).

### 1.4 Web Audio Adapters & Facade (`PB-6` – `PB-8`)
- **`web/src/playback/adapters/sampleLoader.ts`**: `FetchWebAudioSampleLoader` fetching strictly relative `./audio/*` assets, trimming Piano MP3 priming silence, validating Vocal WAV `< 0.005` loop continuity, and enforcing `250ms` timeout.
- **`web/src/playback/adapters/partMixBus.ts`**: `WebAudioPartMixBusAdapter` wiring `[Piano Input] + [Vocal Input -> 3-band parallel Formant BiquadFilterNodes] -> PartMixGain (15ms) -> DepthLPF -> DepthGain -> StereoPannerNode -> Master DynamicsCompressorNode -> destination`, with headless CI telemetry safety.
- **`web/src/playback/adapters/hybridVoiceRenderer.ts`**: `HybridSampleVoiceAdapter` scheduling Piano one-shots + looped Vocal WAVs onto `PartMixBusPort` with hairpin envelopes, `15ms` release fades, `cancelVoicesFrom` (immediate `now` zero-gain silence on unstarted future voices `audioStartSec > now` with zero `+7ms` click), `fadeOutVoice`, and per-voice `stopped: boolean` double-stop guard. *(Superseded `pianoSamplerVoice.ts` removed.)*
- **`web/src/playback/adapters/synthFallbackVoice.ts`**: `SynthFallbackVoiceAdapter` routed through the exact same `PartMixBusPort` with identical unstarted-cancel click suppression, hot-swap semantics, and headless CI no-op parity.
- **`web/src/playback/adapters/auditionVoice.ts`**: `HybridAuditionVoiceAdapter` isolated chord-stack (`<= 8` pitches) preview renderer.
- **`web/src/playback/webAudioPlayer.ts` & `web/src/playback/index.ts`**: `WebAudioPlayer` implementing frozen Epic 2 `PlaybackPort` verbatim and `createWebAudioPlayer(config?)` composition root.

---

## 2. Tech Lead Review Revision Fixes Addressed
1. **2-Voice Staff Validation (`planValidation.ts`):** Partitioned per-staff `PlayheadSpan[]` into the primary Voice-1 gapless `[0..totalDurationSec]` timeline while permitting and validating overlapping Voice-2 spans on the same `staffId`. Covered by regression test in `planAndHotSwap.test.ts`.
2. **Unstarted Future Voice Cancel Glitch (`hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`):** Updated `cancelVoicesFrom` and `stopAll` to silence unstarted future voices (`audioStartSec > now`) immediately at `now` (`cancelScheduledValues(now)` + `setValueAtTime(0.0001, now)`) and call `stop(Math.max(now, entry.audioStartSec))` instead of scheduling a `+2..7ms` post-start tail. Covered in `voices.test.ts`.
3. **Live BPM Hot-Swap Beat Continuity (`hotSwap.ts`, `sessionHelpers.ts`, `sessionLoop.ts`):** Mapped `(measureIndex, progressInMeasure)` from `activePlan` at `swapSongSec` onto `nextPlan` (`nextSwapSongSec`) so live BPM changes preserve exact beat/measure continuity without jumps. Covered in `gate3.hotswap.test.ts`.
4. **Canonical Part Role Assignment (`mixAndStage.ts`, `validatedPlan.ts`):** Resolved `partProfiles()` from `playheadSpans` first to preserve canonical score part order before overlaying `events`, preventing Alto/Tenor/Bass misclassification when Soprano rests on Bar 1 Beat 1. Covered in `planAndHotSwap.test.ts`.

---

## 3. Verification Evidence (`PB-10`)

| Check | Command | Observed Result |
| :--- | :--- | :--- |
| **Playback Unit, Purity, Adapter & Gate #3 Contract Suite** | `npm --prefix web exec vitest -- run src/playback/` | **PASS** — `9` test files, `38` tests passed (`0` failed, `0` skipped) including `purity.test.ts` (`<= 500` LOC & zero forbidden refs), `planAndHotSwap.test.ts`, `voices.test.ts`, `gate3.hotswap.test.ts` (`AC-14`, `AC-16`), and 1,000-cycle leak stress (`webAudioPlayer.contract.test.ts`). |
| **Offline 18-Asset Audio Pack & Loop Continuity** | `node scripts/build-audio-pack.mjs --verify` | **PASS** — `18` assets verified against `manifest.json` v2.0 SHA-256 checksums, `LICENSE.txt` (`CC0-1.0`), `total=413218 B (<= 460800 B)`, `vocal=106016 B (<= 131072 B)`, `< 0.005` loop continuity. |
| **Playback TypeScript Strict Check** | `npm --prefix web run typecheck` | **PASS for `playback`** — `0` errors in `web/src/playback/**`. |
| **Static Boundary & Zero-CDN Audit** | `! grep -rnE "(https?://\|__jiwaCore\|verovio\|ScoreDTO\|web/src/editor\|web/src/engraver)" --exclude-dir=__tests__ web/src/playback/` | **PASS** — `0` matches in production source files under `web/src/playback/`. |
| **Workflow Integrity Check** | `bizwf check --epic satb-choir` | **PASS** — `OK satb-choir (column=6_SWE_And_Review, domains=4), 1 ok, 0 errors`. |
