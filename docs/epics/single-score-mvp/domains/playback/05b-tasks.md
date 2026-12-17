# 05b. Implementation Task DAG (`playback`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `playback`  
> **Owner:** `tech-lead-domain` (`playback`)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/playback/**`, `web/public/audio/**`, `scripts/build-piano-samples.mjs`  
> **Workspace Note:** `editor-ui` owns bootstrapping `web/package.json`, `web/tsconfig.json`, and frozen `web/src/contracts/*.ts` (`04a-trd-i-c4.md` §3). Never modify `web/src/contracts/*`, `pkg/core/*`, `web/src/engraver/*`, or `web/src/editor/*`.

---

## Task Execution Order (Dependency DAG)

### `PB-1` — Pre-Flight Contract Verification & Core Error/Config Scaffolding
- **`deps`**: `[]`
- **`blast_radius`**:
  - `web/src/playback/core/errors.ts`
  - `web/src/playback/config.ts`
  - `web/src/playback/ports/clock.ts`
  - `web/src/playback/ports/voiceRenderer.ts`
  - `web/src/playback/ports/sampleLoader.ts`
  - `web/src/playback/ports/frameScheduler.ts`
  - `web/src/playback/ports/audioSession.ts`
  - `web/src/playback/ports/logger.ts`
- **`oracle`**:
  ```bash
  test -f web/src/contracts/playback.ts && npm --prefix web exec tsc -- --noEmit
  ```
- **`done_when`**:
  - Confirmed read-only `web/src/contracts/playback.ts` matches `04a-trd-i-c4.md` §5.4 verbatim (if missing in an isolated branch, escalate via `bizwf block` rather than duplicating or altering contracts).
  - All 6 internal consumer-owned port interfaces exist under `web/src/playback/ports/`, every interface strictly satisfies ISP (`<= 4` methods), and `PlaybackDomainError` + `PlaybackConfig` compile cleanly under `strict: true` and `noUncheckedIndexedAccess: true`.

---

### `PB-2` — Pure Value Objects: `PitchZoneCatalog`, `ValidatedPlaybackPlan` & `TrimWindow`
- **`deps`**: `[PB-1]`
- **`blast_radius`**:
  - `web/src/playback/core/pitchZones.ts`
  - `web/src/playback/core/validatedPlan.ts`
  - `web/src/playback/core/silenceTrim.ts`
  - `web/src/playback/core/__tests__/valueObjects.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/core/__tests__/valueObjects.test.ts
  ```
- **`done_when`**:
  - `PitchZoneCatalog` maps all MIDI pitches `48..96` deterministically to the 13 minor-third zones (`48, 51, ..., 84`), tie-breaking downward, with exact `2^((midi - root)/12)` rate; verifies *Happy Birthday* requires exactly 5 distinct zones (`66, 69, 72, 75, 78`).
  - `ValidatedPlaybackPlan.fromDTO()` accepts valid gapless plans (including Golden Fixtures #1 `C-Major Scale`, #2 `Happy Birthday` `12.50s` with `1/4` pickup, and non-dyadic `5/10` `1.00s` / `8/10` `1.60s`), rejects malformed/gapped/non-monotonic plans with `ErrInvalidPlaybackPlan`, and resolves `PlayheadFrame` in `O(1)` amortized / `O(log N)` fallback across 300+ measure synthetic plans.
  - `computeLeadingSilenceTrim` + `TrimWindow.applyToChannel` trims simulated 25ms `-80 dBFS` MP3 encoder priming padding at `-54 dBFS`, caps at `45ms`, and applies a click-free `2ms` linear ramp-in when `trimSamples > 0`.

---

### `PB-3` — Pure Policies & `PlaybackSession` Aggregate Root Reducer
- **`deps`**: `[PB-2]`
- **`blast_radius`**:
  - `web/src/playback/core/commands.ts`
  - `web/src/playback/core/effects.ts`
  - `web/src/playback/core/policies.ts`
  - `web/src/playback/core/session.ts`
  - `web/src/playback/core/__tests__/session.test.ts`
  - `web/src/playback/core/__tests__/purity.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/core/__tests__/session.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`**:
  - Every state transition in `05a-playback-state.excalidraw` is covered by deterministic unit tests: cold single-gesture boot (`Idle -> Loading -> Piano | SynthFallback`), warm fast-path restart (`Stopped -> Playing`), `LookaheadTick` exactly-once scheduling (`25ms` cadence / `100ms` horizon, rests emit `0` voices), `PlayheadTick` continuous interpolation + natural EOF (`EmitEnded`), `Pause`/`Resume` exact `pausedSec` preservation, `LoadPlan` invalidation of active/paused playhead, stale `BackendAndClockReady(gen != playGen)` race-guard no-op, invalid `LoadPlan` zero-mutation error, and idempotent `Dispose`.
  - `purity.test.ts` statically verifies **0** forbidden browser/WebAudio/DOM/timer/WASM/`ScoreDTO`/`engraver` imports or references across all non-test files in `web/src/playback/core/`.

---

### `PB-4` — Offline Local 13-Sample Piano Asset Generator & Verification Pack
- **`deps`**: `[PB-1]`
- **`blast_radius`**:
  - `scripts/build-piano-samples.mjs`
  - `web/public/audio/piano-48-c3.mp3`
  - `web/public/audio/piano-51-eb3.mp3`
  - `web/public/audio/piano-54-gb3.mp3`
  - `web/public/audio/piano-57-a3.mp3`
  - `web/public/audio/piano-60-c4.mp3`
  - `web/public/audio/piano-63-eb4.mp3`
  - `web/public/audio/piano-66-gb4.mp3`
  - `web/public/audio/piano-69-a4.mp3`
  - `web/public/audio/piano-72-c5.mp3`
  - `web/public/audio/piano-75-eb5.mp3`
  - `web/public/audio/piano-78-gb5.mp3`
  - `web/public/audio/piano-81-a5.mp3`
  - `web/public/audio/piano-84-c6.mp3`
  - `web/public/audio/manifest.json`
  - `web/public/audio/LICENSE.txt`
- **`oracle`**:
  ```bash
  node scripts/build-piano-samples.mjs && node scripts/build-piano-samples.mjs --verify
  ```
- **`done_when`**:
  - All 13 mono `44.1 kHz` `96 kbps` CBR MP3 files are generated deterministically offline via local `ffmpeg` (with `--source-dir` hook documented for optional external CC0 acoustic WAVs), `LICENSE.txt` records CC0-1.0 attribution, `manifest.json` SHA-256 checksums verify 100%, and total size of all 13 MP3s is **`<= 409,600` bytes (`<= 400 KB`)** (target `~280–330 KB`).

---

### `PB-5` — Browser Session, Clock & Frame Scheduler Adapters
- **`deps`**: `[PB-1]`
- **`blast_radius`**:
  - `web/src/playback/adapters/webAudioSession.ts`
  - `web/src/playback/adapters/clocks.ts`
  - `web/src/playback/adapters/frameScheduler.ts`
  - `web/src/playback/adapters/__tests__/sessionAndClocks.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/adapters/__tests__/sessionAndClocks.test.ts
  ```
- **`done_when`**:
  - `WebAudioSessionAdapter.unlockSync()` calls `AudioContext.resume()` synchronously without awaiting, safely handles missing `AudioContext`, and `probeClockAdvance(100)` distinguishes advancing hardware clocks (`true`) from stalled Linux Headless Chromium clocks (`false`).
  - `AudioContextClockAdapter` and `PerformanceClockAdapter` satisfy `ClockPort` identically.
  - `BrowserFrameSchedulerAdapter` starts/stops `setInterval(25)` and `requestAnimationFrame` cleanly with zero leaked timers on repeated start/stop cycles.

---

### `PB-6` — Sample Loader, Piano Sampler Voice & `SynthFallback` Voice Adapters
- **`deps`**: `[PB-2, PB-4, PB-5]`
- **`blast_radius`**:
  - `web/src/playback/adapters/sampleLoader.ts`
  - `web/src/playback/adapters/pianoSamplerVoice.ts`
  - `web/src/playback/adapters/synthFallbackVoice.ts`
  - `web/src/playback/adapters/__tests__/voicesAndLoader.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/adapters/__tests__/voicesAndLoader.test.ts
  ```
- **`done_when`**:
  - `FetchWebAudioSampleLoader` fetches strictly relative local `./audio/piano-*.mp3` URLs (`0` external origins), decodes only `requiredZones` with `250ms` timeout protection, trims leading silence via pure `computeLeadingSilenceTrim` + `applyTrimAndRamp`, and caches trimmed `AudioBuffer`s.
  - `PianoSamplerVoiceAdapter` schedules `AudioBufferSourceNode` at exact `playbackRate` and `audioStartSec`, applies `15ms` release fade-out on natural note-end and `stopAll(0.015)`, and removes ended voices from its active registry (`0` voice leaks).
  - `SynthFallbackVoiceAdapter` schedules 2-oscillator (`triangle` + `+3c` detuned `sine`) + low-pass filter + ADSR envelope (`release = 15ms`), fades cleanly on `stopAll(0.015)`, and no-ops audio graph writes gracefully when `AudioContext` is absent while preserving playback continuity.

---

### `PB-7` — `WebAudioPlayer` Composition Facade (`PlaybackPort`) & Public Barrel
- **`deps`**: `[PB-3, PB-5, PB-6]`
- **`blast_radius`**:
  - `web/src/playback/webAudioPlayer.ts`
  - `web/src/playback/index.ts`
  - `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`
- **`oracle`**:
  ```bash
  npm --prefix web exec vitest -- run src/playback/__tests__/webAudioPlayer.contract.test.ts
  ```
- **`done_when`**:
  - `WebAudioPlayer` implements frozen `PlaybackPort` verbatim and exports `createWebAudioPlayer(config?)` from `web/src/playback/index.ts`.
  - Contract tests prove:
    1. Single-gesture `unlock()` + `play()` transitions `idle -> loading -> piano` (and `idle -> synth-fallback` under `forceSynth: true` or decode timeout/failure) and starts playback without requiring a second gesture.
    2. Stalled `AudioContext.currentTime` automatically switches to `PerformanceClock` and drives `onPlayhead` frames through Golden Fixture #2 (*Happy Birthday*, `26` events, `12.50s`) and non-dyadic `5/10` (`1.00s`) / `8/10` (`1.60s`) with `<= 5ms` virtual clock error and fires `onEnded` cleanly at EOF.
    3. `pause()` freezes exact `pausedSec`, stops voices with `15ms` fade-out, and `play()` resumes from exact `pausedSec` without jump; `loadPlan()` while `playing` or `paused` cancels playback and resets to `stopped`.
    4. Mid-decode `stop()` / `Esc` cancellation prevents ghost playback (`playGeneration` guard).
    5. 1,000 `create -> loadPlan -> play -> pause -> stop -> dispose` cycles leave `0` active timers, `0` retained subscribers, and `0` active voices.

---

### `PB-8` — Domain Verification Gate: Typecheck, Full Unit/Contract Suite & Asset/Boundary Audit
- **`deps`**: `[PB-4, PB-7]`
- **`blast_radius`**:
  - `web/src/playback/**` (verification only; no new production scope)
- **`oracle`**:
  ```bash
  npm --prefix web exec tsc -- --noEmit && npm --prefix web exec vitest -- run src/playback/ && node scripts/build-piano-samples.mjs --verify && ! rg -n "(https?://|__jiwaCore|verovio|ScoreDTO)" web/src/playback/
  ```
- **`done_when`**:
  - `tsc --noEmit` exits `0` with zero errors under `strict: true` and `noUncheckedIndexedAccess: true`.
  - All `playback` unit, purity, adapter, and `PlaybackPort` contract tests pass (`0` failures, `0` skipped).
  - Local audio pack verifies `13` MP3 files, valid SHA-256 manifest, `LICENSE.txt`, and `<= 400 KB` total.
  - Static boundary grep confirms `0` external `http(s)://` URLs, `0` `__jiwaCore` / WASM references, `0` `verovio` references, and `0` `ScoreDTO` references anywhere under `web/src/playback/`.
  - SWE updates `docs/epics/single-score-mvp/domains/playback/06-software.md` with full verification evidence and hands off to `tech-lead-domain` (`playback`) for Stage 5 review.
