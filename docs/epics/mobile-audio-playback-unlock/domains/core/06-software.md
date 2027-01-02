# 06. Software Delivery — `core` (`mobile-audio-playback-unlock`)

> **Epic:** `mobile-audio-playback-unlock` (`jiwa`, Fast-Track `--type fast`)  
> **Bounded Domain:** `core`  
> **Upstream Contracts:** [01-destination-document.md](../../01-destination-document.md) | [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue)

## Summary

Implemented all four mobile audio playback unlock fixes across `MAPU-01` and `MAPU-02` strictly within `web/src/playback/**`, following TDD Red-Green-Refactor. Zero edits were made to `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/engraver/**`, `web/src/playback/ports.ts`, `web/src/playback/core/**`, or `docs/ontology.cue`.

## Changed Files (6 files, +520 / -37)

- `web/src/playback/config.ts` *(modified, `137` LOC)* — Raised `DEFAULT_PLAYBACK_CONFIG.clockProbeMs` from `100` to `350` to accommodate slow mobile/Bluetooth audio HAL wakeup.
- `web/src/playback/adapters/webAudioSession.ts` *(modified, `172` LOC)* — Extracted `ensurePlaybackAudioSession()` (`navigator.audioSession.type = "playback"` before the `"running"` early return to bypass the iOS mute switch), `tryResumeContext()`, and `primeSilentBufferSync()` (1-sample silent `AudioBufferSourceNode` strictly when `ctx.state !== "running"`, guarded for minimal test doubles and isolated in `try/catch`). Replaced the single `probeMs` sleep in `probeClockAdvance()` with a `15 ms` early-exit polling loop that re-triggers `ctx.resume()` while non-running and aborts immediately on close.
- `web/src/playback/webAudioPlayer.ts` *(modified)* — Tracked `stalledAudioTimeSec` on `"performance"` fallback (cleared in `dispose()`), added `toAudioTimeSec()` translation across `ScheduleVoice` (immutable command copy), `CancelVoicesFrom`, and `FadeOutVoice`, added `isWarmPlayable()` / `maybePromoteAudioContextClock()` to synchronously re-unlock on warm `play()` and auto-promote back to `"audio-context"` once `audioSession.getCurrentTimeSec() > stalledAudioTimeSec + 0.005` on a fresh cursor anchor, and invoked `audioSession.unlockSync()` synchronously inside `PlayAuditionChord`.
- `web/src/playback/adapters/__tests__/sessionAndClocks.test.ts` *(modified)* — Added unit tests covering `clockProbeMs === 350`, `navigator.audioSession.type = "playback"` (suspended, running, missing, throwing setter), 1-sample silent-buffer priming (`"suspended"`, `"interrupted"`, 0 sources on `"running"`, minimal double safety), and `probeClockAdvance()` slow wakeup (~120 ms with resume retries), early exit (<200 ms), stalled timeout, and mid-probe close.
- `web/src/playback/__tests__/harness.ts` *(modified)* — Added optional `initialAudioTimeSec` / `initialPerformanceTimeSec` (default `10.0`) and `advanceAudioTime()` / `advancePerformanceTime()` helpers while keeping `advanceTime()` advancing both clocks together.
- `web/src/playback/__tests__/webAudioPlayer.contract.test.ts` *(modified)* — Added contract tests 7–9 covering `PerformanceClock` -> `AudioContext` timestamp translation across schedule/cancel/fade, auto-promotion after `stalledAudioTimeSec + 0.005`, synchronous re-unlock on resumed `play()` and non-empty `auditionChord()`, and `ErrPlaybackDisposed` fencing without calling `unlockSync()`.

## Verification Evidence

- **TDD Red phase:** `npm --prefix web run test -- --run src/playback/adapters/__tests__/sessionAndClocks.test.ts src/playback/__tests__/webAudioPlayer.contract.test.ts` — confirmed `7` new assertions failed for the exact expected reasons before production edits.
- **Clean base checkout (`main` at `afd1cf3` + exact 6-file patch):**
  - `npm --prefix web run typecheck` — `0` errors.
  - `npm --prefix web run test` — **`78/78` test files passed (`719/719` tests)**.
  - `npm --prefix web run build` — passed (`1.13s`).
  - `bizwf ontology check` — `OK ontology check passed (250 files checked)`.
  - File LOC ceilings: `web/src/playback/adapters/webAudioSession.ts` = `172` LOC (`<= 500`), `web/src/playback/config.ts` = `137` LOC (`<= 500`).
- **Isolated branch worktree (`/home/edcariadhy/.herdr/worktrees/jiwa/mobile-audio-playback-unlock` on `fix/mobile-audio-playback-unlock`, after removing unrelated swept-up files):**
  - `npm --prefix web run typecheck` — `0` errors.
  - `npm --prefix web run test` — `77/78` files passed (`718/719` tests) during parallel run (`gate2Parity.test.ts` test #6 hit transient Go `runtime: f...` under contention); immediate standalone rerun `npm --prefix web run test -- --run src/core-client/__tests__/gate2Parity.test.ts` passed **`6/6` tests** (total **`78/78` files, `719/719` tests**).
  - `npm --prefix web run build` — passed (`880ms`), zero `byokStudioRender` chunks emitted.
  - `bizwf ontology check` — `OK ontology check passed (248 files checked)`.
  - Scope diff vs `origin/main`: strictly `docs/epics/mobile-audio-playback-unlock/**` + the `6` `web/src/playback/**` files above (`ORIGIN_MAIN_SCOPE_CLEAN`).

## CI Self-Heal Resolution (PR #150, Attempt 1/3)

- **Root Cause:** GitHub Actions `build` on PR #150 (`57256ca`) failed exclusively in `src/editor/adapters/__tests__/byokStudioRender.test.ts` (lines 316 and 511), which was accidentally swept into prior auto-commits `f4eac14` and `57256ca` from a concurrent `byok-studio-audio-render-port-and-ui` agent sharing `/home/edcariadhy/projects/jiwa`.
- **Fix:** Reverted those `7` unrelated files on `fix/mobile-audio-playback-unlock` back to `origin/main` in a clean forward commit (`web/src/editor/adapters/__tests__/byokStudioRender.test.ts`, `byokStudioRenderAdapter.ts`, `studioRenderPanelView.ts` removed; `arrangeRightInspectorView.ts`, `editorShell.ts`, `lazyStudioPanels.ts`, and `web/src/styles/editor.css` restored to `origin/main`), leaving zero out-of-scope files in PR #150's diff against `origin/main`.
