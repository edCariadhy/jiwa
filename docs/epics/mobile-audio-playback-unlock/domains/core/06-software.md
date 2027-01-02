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
- **Isolated branch worktree (`/home/edcariadhy/.herdr/worktrees/jiwa/mobile-audio-playback-unlock` on `fix/mobile-audio-playback-unlock`):**
  - Targeted playback suites (`sessionAndClocks.test.ts`, `webAudioPlayer.contract.test.ts`) — `2/2` files passed (`17/17` tests).
  - Full `vitest run` — `78/79` files passed (`724/726` tests); the `2` failures are both in the unrelated pre-existing `src/editor/adapters/__tests__/byokStudioRender.test.ts` file (see warning below).

## Pre-Existing Branch Hygiene Warning (Non-Blocking for `core` Patch)

> [!WARNING]
> During this session, a parallel `byok-studio-audio-render-port-and-ui` agent shared `/home/edcariadhy/projects/jiwa`, switched that checkout to `main`, and prior auto-commits `f4eac14` and `57256ca` on `fix/mobile-audio-playback-unlock` swept up unrelated WIP files under `web/src/editor/adapters/*byok*`, `arrangeRightInspectorView.ts`, `editorShell.ts`, `lazyStudioPanels.ts`, and `web/src/styles/editor.css`. This task kept its own commit strictly scoped to the 6 `web/src/playback/**` files + this artifact inside an isolated worktree (`/home/edcariadhy/.herdr/worktrees/jiwa/mobile-audio-playback-unlock`) and restored those 6 playback files from `/home/edcariadhy/projects/jiwa` so the sibling agent is undisturbed. Please strip/rebase those unrelated `byokStudioRender` commits off `fix/mobile-audio-playback-unlock` before opening or merging the PR for `mobile-audio-playback-unlock`.
