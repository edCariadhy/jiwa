# 06. Software Implementation Report (`playback`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `playback`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md), [05b-tasks.md](./05b-tasks.md), [04a-trd-i-c4.md](../../04a-trd-i-c4.md)  
> **Status:** Implemented & verified against `PB-1` through `PB-8`; ready for Stage 5 Tech Lead review.

---

## 1. Implemented Files (Strictly Within `playback` Blast Radius)

### Pure Domain Core (`web/src/playback/core/`, zero browser/WebAudio/WASM/DOM/ScoreDTO dependencies, all `<= 500` LOC)
- `web/src/playback/core/errors.ts` (`21` LOC) — `PlaybackErrorCode` (`ErrInvalidPlaybackPlan`, `ErrPlaybackDisposed`, `ErrInvalidSeekTime`, `ErrInvalidPitchZone`) and `PlaybackDomainError`.
- `web/src/playback/core/pitchZones.ts` (`152` LOC) — `PITCH_ZONES` (`48..84`), `PitchZone`, and `PitchZoneCatalog` (`mapMidi` with downward tie-breaking and 12-TET `playbackRate`, `requiredZonesFor`, `remainingZones`).
- `web/src/playback/core/validatedPlan.ts` (`303` LOC) — `ValidatedPlaybackPlan` (`fromDTO` enforcing `INV-1`, `O(1)` hint + `O(log N)` binary-search `resolveFrameAt`, `findScheduleStartIndex`, `requiredZoneIds`, `clampTime`).
- `web/src/playback/core/silenceTrim.ts` (`101` LOC) — `TrimWindow` and `computeLeadingSilenceTrim` (`-54 dBFS` threshold, `45ms` cap, `2ms` linear ramp-in) + `applyTrimAndRamp`.
- `web/src/playback/core/commands.ts` (`21` LOC) — `PlaybackCommand` discriminated union.
- `web/src/playback/core/effects.ts` (`24` LOC) — `PlaybackEffect` outbox union.
- `web/src/playback/core/policies.ts` (`183` LOC) — `PlayheadCursor` Value Object, `BackendSelectionPolicy`, and `LookaheadWindowPolicy` (`25ms` cadence / `100ms` window, rests emit `0` voices).
- `web/src/playback/core/session.ts` (`411` LOC) — `PlaybackSession` Aggregate Root reducer enforcing `SD-1`–`SD-3` transitions and `playGeneration` async cancellation guard.

### Segregated Internal Ports (`web/src/playback/ports/`, `<= 4` methods each)
- `web/src/playback/ports/clock.ts` — `ClockPort` (`3` methods)
- `web/src/playback/ports/voiceRenderer.ts` — `VoiceRendererPort` (`3` methods)
- `web/src/playback/ports/sampleLoader.ts` — `SampleLoaderPort` (`3` methods)
- `web/src/playback/ports/frameScheduler.ts` — `FrameSchedulerPort` (`4` methods)
- `web/src/playback/ports/audioSession.ts` — `AudioSessionPort` (`4` methods)
- `web/src/playback/ports/logger.ts` — `PlaybackLoggerPort` (`2` methods)

### Config, Composition Facade & Browser Adapters (`web/src/playback/`)
- `web/src/playback/config.ts` — `PlaybackConfig`, `DEFAULT_PLAYBACK_CONFIG`, `resolvePlaybackConfig` (`?audio=synth`, `./audio`, `250ms` decode timeout, `100ms` clock probe, `15ms` release fade).
- `web/src/playback/adapters/webAudioSession.ts` — `WebAudioSessionAdapter` (lazy `AudioContext`, synchronous `unlockSync()`, `probeClockAdvance()`, idempotent `close()`).
- `web/src/playback/adapters/clocks.ts` — `AudioContextClockAdapter` & `PerformanceClockAdapter`.
- `web/src/playback/adapters/frameScheduler.ts` — `BrowserFrameSchedulerAdapter` (`setInterval` lookahead + `requestAnimationFrame` playhead loop with zero leaked timers).
- `web/src/playback/adapters/sampleLoader.ts` — `FetchWebAudioSampleLoader` (strictly relative `./audio/piano-*.mp3` fetch, `250ms` timeout abort, decode-time silence trim + cache).
- `web/src/playback/adapters/pianoSamplerVoice.ts` — `PianoSamplerVoiceAdapter` (`AudioBufferSourceNode` + `0.85` master gain + `15ms` release ramp + active voice cleanup).
- `web/src/playback/adapters/synthFallbackVoice.ts` — `SynthFallbackVoiceAdapter` (triangle + `+3c` sine + low-pass `BiquadFilterNode` + ADSR with `15ms` release; safe no-op when `AudioContext` absent).
- `web/src/playback/webAudioPlayer.ts` — `WebAudioPlayer` implementing frozen `PlaybackPort` verbatim as effect interpreter over `PlaybackSession`.
- `web/src/playback/index.ts` — `createWebAudioPlayer(config?)` composition root & public exports.

### Offline Local Audio Pack (`scripts/build-piano-samples.mjs` & `web/public/audio/`)
- `scripts/build-piano-samples.mjs` — Deterministic Node.js physical/additive piano WAV synthesizer + `ffmpeg` `96 kbps` CBR mono `44.1 kHz` MP3 transcoder (`--source-dir` external WAV hook + `--verify` SHA-256/budget checker).
- `web/public/audio/piano-{48..84}-{note}.mp3` — All 13 minor-third zones (`C3`–`C6`), **`285,259` bytes total** (`<= 409,600` byte budget).
- `web/public/audio/manifest.json` & `web/public/audio/LICENSE.txt` — `CC0-1.0` license and verified SHA-256 checksums.

### Test Suites
- `web/src/playback/core/__tests__/valueObjects.test.ts` (`9` tests)
- `web/src/playback/core/__tests__/session.test.ts` (`8` tests)
- `web/src/playback/core/__tests__/purity.test.ts` (`1` static AST/purity + `<= 500` LOC gate test)
- `web/src/playback/adapters/__tests__/sessionAndClocks.test.ts` (`4` tests)
- `web/src/playback/adapters/__tests__/voicesAndLoader.test.ts` (`4` tests)
- `web/src/playback/__tests__/webAudioPlayer.contract.test.ts` (`5` tests, including 1,000-cycle lifecycle leak check)

---

## 2. Verification Oracle Results (Post-Final-Edit)

| Check | Command | Result |
| :--- | :--- | :--- |
| TypeScript Strict Check | `cd web && npx tsc --noEmit` | **PASS** (`0` errors, `strict: true`, `noUncheckedIndexedAccess: true`) |
| Playback Unit & Contract Suite | `cd web && npx vitest run src/playback/` | **PASS** (`6` test files, `31` tests passed, `0` failed, `0` skipped) |
| Local Audio Asset Verification | `node scripts/build-piano-samples.mjs --verify` | **PASS** (`13` MP3s, SHA-256 verified, `LICENSE.txt` present, `285,259` bytes `<= 409,600`) |
| Boundary & Purity Audit | `! grep -rnE --exclude-dir=__tests__ "(https?://\|__jiwaCore\|verovio\|ScoreDTO)" web/src/playback/ && ! grep -rnE "(https?://\|verovio)" web/src/playback/` | **PASS** (`0` matches) |
