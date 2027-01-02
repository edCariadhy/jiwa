# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

Audio playback fails silently on mobile browsers (iOS Safari and Android Chrome) across both Studio Home Audition and score playback due to four verified playback-layer issues in `web/src/playback/`:

1. **Permanent `PerformanceClock` time-domain mismatch (`web/src/playback/webAudioPlayer.ts`, `web/src/playback/config.ts`):**
   - On first `play()`, `prepareBackendAndClock()` probes `audioSession.probeClockAdvance(clockProbeMs)` with a fixed `100 ms` wait. On mobile browsers (cold audio HAL or Bluetooth spin-up), `AudioContext.currentTime` frequently takes `> 100 ms` to advance.
   - When `probeClockAdvance` returns `false`, `PlaybackSession` latches `clock = "performance"` permanently (`session.ts` never re-probes once `clock !== "unprobed"`).
   - `PerformanceClockAdapter.nowSec()` returns page uptime (`performance.now() / 1000`, e.g., `20–120 s`), which `LookaheadWindowPolicy` writes straight into `ScheduledNoteCommand.audioStartSec`. All voice renderers pass `audioStartSec` directly to `AudioNode.start(...)` and `AudioParam.setValueAtTime(..., start)` while `AudioContext.currentTime` is near `0 s` — scheduling every note tens of seconds or minutes in the future in complete silence.
   - **Fix:** Whenever `activeClockKind === "performance"`, translate `audioStartSec` (in `ScheduleVoice`, `CancelVoicesFrom`, and `FadeOutVoice`) relative to `audioSession.getCurrentTimeSec()` (`Math.max(audioNow, audioNow + (clockSec - performanceClock.nowSec()))`). Track `stalledAudioTimeSec` on fallback and automatically promote back to `"audio-context"` on the next `play()` once `audioSession.getCurrentTimeSec() > stalledAudioTimeSec + 0.005`.
2. **iOS Safari silent-switch mute & unprimed gesture unlock (`web/src/playback/adapters/webAudioSession.ts`):**
   - `WebAudioSessionAdapter.unlockSync()` only invokes `ctx.resume()`. On iOS Safari (16.4+/17+/18+), Web Audio defaults to `navigator.audioSession.type = "auto"`, silencing all Web Audio whenever the iPhone's physical mute/ringer switch is on.
   - Additionally, on iOS Safari/WebKit, calling `ctx.resume()` without playing a 1-sample silent `AudioBufferSourceNode` synchronously inside the tap gesture can leave the context suspended across async gaps (such as `HeroAuditionController`'s WASM/demo load).
   - **Fix:** In `unlockSync()`, feature-detect and set `navigator.audioSession.type = "playback"` inside a safe `try/catch` (even if `ctx.state === "running"`). When `ctx.state !== "running"` (`"suspended"` or `"interrupted"`), call `ctx.resume()` synchronously and prime WebKit audio with a 1-sample silent `AudioBufferSourceNode` connected to `ctx.destination` (guarded on `createBuffer` / `createBufferSource` / `destination` so minimal test doubles and `voices.test.ts` `createdSources` assertions stay intact).
3. **Missing re-unlock on resumed `play()` and `auditionChord()` (`web/src/playback/webAudioPlayer.ts`):**
   - After initial cold-start probing (`backendMode !== "idle" && clockKind !== "unprobed"`), subsequent `play()` calls do not call `audioSession.unlockSync()`, so returning from mobile backgrounding or interruption (`ctx.state === "interrupted"` or `"suspended"`) remains muted.
   - `auditionChord()` also does not call `audioSession.unlockSync()`, leaving mobile note audition silent before first Play.
   - **Fix:** Call `audioSession.unlockSync()` synchronously on resumed `play()` and inside `auditionChord()`.
4. **Slow mobile audio sink wakeup vs. fixed 100 ms probe (`web/src/playback/adapters/webAudioSession.ts`, `web/src/playback/config.ts`):**
   - `probeClockAdvance(probeMs)` currently sleeps once for `probeMs` (`100 ms`) without polling early exit or re-triggering `ctx.resume()` if still non-running.
   - **Fix:** Poll every `15 ms` up to `probeMs` (issuing `ctx.resume()` if `state !== "running"`), exiting immediately as soon as `ctx.currentTime - startSec > 0.005`, and raise default `DEFAULT_PLAYBACK_CONFIG.clockProbeMs` from `100` to `350` (faster on healthy sinks, resilient to slow mobile/Bluetooth HAL spin-up).

## Acceptance & Verification

- Scope stays strictly within `web/src/playback/**` (zero changes to `pkg/core/**`, `web/src/editor/domain/ports.ts`, `docs/ontology.cue`, or unrelated files).
- `WebAudioSessionAdapter.unlockSync()` sets `navigator.audioSession.type = "playback"` when supported, resumes `"suspended"` and `"interrupted"` contexts, and primes a 1-sample silent `AudioBufferSourceNode` strictly when `ctx.state !== "running"` (preserving `voices.test.ts` `createdSources` invariants).
- `WebAudioSessionAdapter.probeClockAdvance(probeMs)` polls in `15 ms` increments, succeeds for slow mobile wakeups (`~120 ms` within `350 ms` default budget), and exits early (`< 200 ms`) when fast clocks advance.
- `WebAudioPlayer` translates `PerformanceClock` timestamps into `AudioContext.currentTime` on `ScheduleVoice`, `CancelVoicesFrom`, and `FadeOutVoice`, re-unlocks audio on resumed `play()` and `auditionChord()`, and auto-promotes back to `"audio-context"` once `audioSession.getCurrentTimeSec()` advances past `stalledAudioTimeSec + 0.005`.
- Unit tests in `web/src/playback/adapters/__tests__/sessionAndClocks.test.ts` and `web/src/playback/__tests__/webAudioPlayer.contract.test.ts` cover all four fixes.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, and `bizwf ontology check` all pass cleanly.
