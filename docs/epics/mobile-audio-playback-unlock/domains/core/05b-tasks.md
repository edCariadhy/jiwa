# 05b. Implementation Task DAG — `core` (`mobile-audio-playback-unlock`)

> **Epic:** `mobile-audio-playback-unlock` (`jiwa`, Fast-Track `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:**
> - Playback config & adapters: `web/src/playback/config.ts`, `web/src/playback/adapters/webAudioSession.ts`, `web/src/playback/webAudioPlayer.ts`
> - Playback tests & harness: `web/src/playback/adapters/__tests__/sessionAndClocks.test.ts`, `web/src/playback/__tests__/harness.ts`, `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/engraver/**`, `web/src/playback/ports.ts`, `web/src/playback/core/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`MAPU-01`** | iOS AudioSession Unlock, Silent-Buffer Priming & Polling Clock Probe | `[]` | Set `navigator.audioSession.type = "playback"`, prime 1-sample silent `AudioBufferSourceNode` strictly when `ctx.state !== "running"`, replace fixed probe sleep with 15 ms early-exit polling loop in `WebAudioSessionAdapter`, raise `DEFAULT_PLAYBACK_CONFIG.clockProbeMs` to `350` + unit tests |
| **`MAPU-02`** | PerformanceClock Time-Domain Translation, Auto-Promotion & Resumed/Audition Re-Unlock | `["MAPU-01"]` | Translate `PerformanceClock` timestamps relative to `audioSession.getCurrentTimeSec()` on `ScheduleVoice`/`CancelVoicesFrom`/`FadeOutVoice`, track `stalledAudioTimeSec` and auto-promote back to `"audio-context"` on next `play()`, synchronously call `audioSession.unlockSync()` on resumed `play()` and `auditionChord()` + contract tests |
| **`MAPU-03`** | Full Web Typecheck, Vitest Suite, Build, Ontology & Scope Gate | `["MAPU-02"]` | Verification-only gate proving `typecheck`, full `test`, `build`, `bizwf ontology check`, file LOC ceilings, and strict `web/src/playback/**` diff scope |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Pure Core & Port Preservation (`purity.test.ts`, `docs/ontology.cue`):** Do **not** modify `web/src/playback/ports.ts` (`AudioSessionPort` stays at 4 methods) or `web/src/playback/core/**` (`session.ts` stays untouched, pure, and `<= 500` LOC). All WebKit/iOS unlock, clock polling, and time-domain translation belong in the playback adapter/facade layer (`webAudioSession.ts`, `config.ts`, `webAudioPlayer.ts`).
2. **Preserve `createdSources` Test Invariants (`voices.test.ts`, `timbre.test.ts`):** The 1-sample silent `AudioBufferSourceNode` WebKit priming in `WebAudioSessionAdapter.unlockSync()` MUST run **strictly when `ctx.state !== "running"`** and MUST guard on `typeof ctx.createBuffer === "function" && typeof ctx.createBufferSource === "function" && Boolean(ctx.destination)` inside its own `try/catch` so already-running contexts and minimal test doubles create zero extra buffer sources.
3. **Safe Clock Auto-Promotion Invariant:** Auto-promoting `activeClockKind` from `"performance"` back to `"audio-context"` MUST happen **only** on a warm `play()` call that anchors a fresh cursor (`internalTransportState !== "starting" && (internalTransportState !== "playing" || fromSec !== undefined)`), never mid-playback without a seek (which would desync `PlaybackSession`'s `cursor.anchorClockSec` from `getActiveClock()`).
4. **Disposed Player Fencing:** Calling `play()` or `auditionChord()` after `dispose()` MUST still throw `PlaybackDomainError("ErrPlaybackDisposed")` without invoking `audioSession.unlockSync()`.
5. **Minimal Cohesive Diffs & Flat Guard Clauses (`coding-ontology/v1`):** Keep `webAudioSession.ts` and `config.ts` well below `500` LOC and keep `webAudioPlayer.ts` additions concise and flat (do not refactor unrelated sections of `webAudioPlayer.ts` outside this epic's scope).

---

## 3. Detailed Task Specifications

### `MAPU-01` — iOS AudioSession Unlock, Silent-Buffer Priming & Polling Clock Probe
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/config.ts` *(modify — raise `DEFAULT_PLAYBACK_CONFIG.clockProbeMs` from `100` to `350`)*
  - `web/src/playback/adapters/webAudioSession.ts` *(modify — `unlockSync()` and `probeClockAdvance(probeMs)`)*
  - `web/src/playback/adapters/__tests__/sessionAndClocks.test.ts` *(modify — unit tests for iOS silent-switch bypass, silent-buffer priming, minimal mock safety, polling wakeup, early exit, and default `clockProbeMs`)*
- **Implementation Requirements:**
  - **Raise Default Clock Probe Budget (`web/src/playback/config.ts`):**
    - Change `DEFAULT_PLAYBACK_CONFIG.clockProbeMs` from `100` to `350`.
  - **iOS Silent-Switch Bypass & Gesture Priming (`web/src/playback/adapters/webAudioSession.ts` -> `unlockSync()`):**
    - After confirming `ctx && ctx.state !== "closed"`, feature-detect `navigator.audioSession` via a safe typed access on `globalThis.navigator` and set `audioSession.type = "playback"` inside a `try/catch` block. Run this **before** the `if (ctx.state === "running") return "running";` early return so iOS Safari switches out of `"auto"` (hardware mute-switch muted) even when the context is already `"running"`.
    - When `ctx.state === "running"`, return `"running"` immediately without allocating any audio buffer or source node.
    - When `ctx.state !== "running"` (covers both `"suspended"` and WebKit's `"interrupted"` state):
      1. Invoke `ctx.resume()` synchronously inside the user-gesture callstack (retaining `.catch(() => {})` on the returned promise and returning `"unavailable"` only if `ctx.resume()` throws synchronously).
      2. In an isolated `try/catch` (so priming errors never mask a valid `ctx.resume()`), guard on `typeof ctx.createBuffer === "function" && typeof ctx.createBufferSource === "function" && Boolean(ctx.destination)`, create a 1-sample silent buffer (`const sr = typeof ctx.sampleRate === "number" && ctx.sampleRate > 0 ? ctx.sampleRate : 22050; const buf = ctx.createBuffer(1, 1, sr);`), attach it to `const src = ctx.createBufferSource()`, connect to `ctx.destination`, attach an `onended` cleanup disconnecting `src` inside `try/catch`, and call `src.start(0)` synchronously.
    - Return `(ctx.state as AudioContextState) === "running" ? "running" : "resuming"`.
  - **Early-Exit Polling Clock Probe (`web/src/playback/adapters/webAudioSession.ts` -> `probeClockAdvance(probeMs)`):**
    - Guard `if (!ctx || this.closed || ctx.state === "closed") return false;`.
    - Record `const startSec = ctx.currentTime;`, `const budgetMs = Math.max(0, probeMs);`, `const pollIntervalMs = 15;`, and `const startWallMs = Date.now();`.
    - Poll in `Math.min(pollIntervalMs, remainingMs)` increments until `Date.now() - startWallMs >= budgetMs` (tracking elapsed time cleanly so both real and fake timers terminate predictably):
      - After each `setTimeout` sleep, return `false` immediately if `!this.ctx || this.closed || this.ctx.state === "closed"`.
      - Return `true` immediately as soon as `this.ctx.currentTime - startSec > 0.005`.
      - If `this.ctx.state !== "running"`, safely re-invoke `this.ctx.resume()` (catching sync throws and rejected promises) to nudge slow/interrupted mobile audio HALs.
    - After the loop, return `!this.closed && Boolean(this.ctx) && this.ctx!.state !== "closed" && this.ctx!.currentTime - startSec > 0.005`.
  - **Unit Tests (`web/src/playback/adapters/__tests__/sessionAndClocks.test.ts`):**
    - Assert `DEFAULT_PLAYBACK_CONFIG.clockProbeMs === 350` and `resolvePlaybackConfig().clockProbeMs === 350`.
    - Assert `unlockSync()` sets `navigator.audioSession.type = "playback"` both when `ctx.state === "suspended"` and when `ctx.state === "running"`, and does not throw when `navigator.audioSession` is missing or its `type` setter throws (always restoring `navigator.audioSession` in `finally`).
    - Assert `unlockSync()` resumes `"suspended"` and `"interrupted"` contexts and primes a 1-sample silent `AudioBufferSourceNode` (`createBuffer(1, 1, ...)`, `connect(destination)`, `start(0)`), while creating **0** buffer sources when `ctx.state === "running"`, and gracefully succeeds on minimal test doubles that omit `createBuffer`/`createBufferSource`/`destination`.
    - Assert `probeClockAdvance(350)` returns `true` for a slow mobile wakeup that advances `currentTime` after `~120 ms` (including re-calling `ctx.resume()` while non-running), exits early (`< 200 ms`) when a fast clock advances at `10 ms`, returns `false` for permanently stalled clocks, and exits `false` if `close()` is called mid-probe.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run src/playback/adapters/__tests__/sessionAndClocks.test.ts src/playback/adapters/__tests__/voices.test.ts src/playback/timbre.test.ts
  ```
- **`done_when`:** `DEFAULT_PLAYBACK_CONFIG.clockProbeMs === 350`, `WebAudioSessionAdapter` satisfies all iOS silent-switch, silent-buffer priming, and 15 ms early-exit polling requirements, `webAudioSession.ts` and `config.ts` stay `<= 500` LOC, and all 3 test suites pass.

---

### `MAPU-02` — PerformanceClock Time-Domain Translation, Auto-Promotion & Resumed/Audition Re-Unlock
- **`deps`:** `["MAPU-01"]`
- **`blast_radius`:**
  - `web/src/playback/webAudioPlayer.ts` *(modify — `stalledAudioTimeSec`, `toAudioTimeSec()`, warm-play `unlockSync()` + clock auto-promotion, `PlayAuditionChord` `unlockSync()`)*
  - `web/src/playback/__tests__/harness.ts` *(modify — optional independent `audioTimeSec` vs `performanceTimeSec` controls for testing clock-domain divergence & promotion)*
  - `web/src/playback/__tests__/webAudioPlayer.contract.test.ts` *(modify — contract tests for all time-domain translation, promotion, and re-unlock paths)*
- **Implementation Requirements:**
  - **Track Stalled Audio Time (`web/src/playback/webAudioPlayer.ts`):**
    - Add `private stalledAudioTimeSec: number | null = null;` (cleared to `null` in `dispose()`).
    - In `prepareBackendAndClock()`, immediately after setting `this.activeClockKind = clockKind`, assign `this.stalledAudioTimeSec = clockKind === "performance" ? this.audioSession.getCurrentTimeSec() : null;`.
  - **Translate `PerformanceClock` Timestamps (`web/src/playback/webAudioPlayer.ts`):**
    - Add private helper:
      ```ts
      private toAudioTimeSec(clockSec: number): number {
        if (this.activeClockKind !== "performance") {
          return clockSec;
        }
        const audioNow = this.audioSession.getCurrentTimeSec();
        return Math.max(audioNow, audioNow + (clockSec - this.performanceClock.nowSec()));
      }
      ```
    - Apply `toAudioTimeSec` in `interpretSingleEffect`:
      - `case "ScheduleVoice":`: when `this.activeClockKind === "performance"`, build `{ ...effect.command, audioStartSec: this.toAudioTimeSec(effect.command.audioStartSec) }` before calling `this.selectVoiceForCommand(cmd).scheduleNote(cmd)` (keep `effect.command` immutable).
      - `case "CancelVoicesFrom":`: translate `effect.audioStartSec` via `this.toAudioTimeSec(effect.audioStartSec)` before calling `cancelVoicesFrom` on all voice renderers.
      - `case "FadeOutVoice":`: translate `effect.atAudioSec` via `this.toAudioTimeSec(effect.atAudioSec)` before calling `fadeOutVoice` on all voice renderers.
  - **Resumed `play()` Re-Unlock & Auto-Promotion (`web/src/playback/webAudioPlayer.ts` -> `play()`):**
    - Before computing `clockNowSec = this.getActiveClock().nowSec()` and dispatching `RequestPlay`, check if this is a warm play on a non-disposed session (`this.session.internalTransportState !== "disposed" && this.session.backendMode !== "idle" && this.session.clockKind !== "unprobed"`):
      1. Synchronously call `this.audioSession.unlockSync()`.
      2. If `this.activeClockKind === "performance" && this.stalledAudioTimeSec !== null` AND the transport is ready to anchor a fresh cursor (`this.session.internalTransportState !== "starting" && (this.session.internalTransportState !== "playing" || fromSec !== undefined)`), check `this.audioSession.getCurrentTimeSec() > this.stalledAudioTimeSec + 0.005`; if true, promote `this.activeClockKind = "audio-context"`, clear `this.stalledAudioTimeSec = null`, and emit `this.logEvent("info", "playback.clock_selected", { clock: "audio-context" })`.
  - **Synchronous Unlock on `auditionChord()` (`web/src/playback/webAudioPlayer.ts`):**
    - In `interpretSingleEffect` under `case "PlayAuditionChord":`, call `this.audioSession.unlockSync();` immediately before `this.auditionVoice.playChord(effect.commands);`. (Guarantees synchronous unlock before first `play()`, skips empty-pitch no-ops, and preserves `ErrPlaybackDisposed` fencing after `dispose()`.)
  - **Test Harness & Contract Tests (`harness.ts`, `webAudioPlayer.contract.test.ts`):**
    - Extend `createPlaybackTestHarness` options with optional `initialAudioTimeSec?: number` and `initialPerformanceTimeSec?: number` (both defaulting to `10.0` so every existing test keeps identical behavior), plus `advanceAudioTime(deltaSec)` and `advancePerformanceTime(deltaSec)` helpers while `advanceTime(deltaSec)` continues advancing both clocks together.
    - Add focused contract tests in `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`:
      1. **PerformanceClock -> AudioContext time-domain translation:** With `clockAdvances: false`, `initialAudioTimeSec: 0`, and `initialPerformanceTimeSec: 60`, verify initial `play()` schedules notes near `0.0 s` (within `[0, 0.2 s]`, NOT `~60 s`), live `setTempoTrainer(...)` translates `CancelVoicesFrom` near `audioNow` (NOT `~60 s`), and mid-play `hotSwapPlan(...)` translates `FadeOutVoice` near `audioNow` (NOT `~60 s`).
      2. **Auto-promotion to `"audio-context"`:** Starting in `"performance"` fallback (`stalledAudioTimeSec = 0`), verify next `play()` after `pause()` stays on translated `"performance"` time while `audioTimeSec <= 0.005`, then after `advanceAudioTime(2.5)` (so `audioTimeSec = 2.5 > 0.005`) the next `play()` auto-promotes to `"audio-context"` and schedules notes anchored at `2.5 s` without further offset drift (even if `performanceTimeSec` is `120 s`).
      3. **Resumed `play()` and `auditionChord()` synchronous re-unlock:** Verify `auditionChord(...)` before first `play()` increments `unlockCalls` (and empty `auditionChord([])` does not); verify a cold `play()` -> `pause()` -> resumed `play()` invokes `audioSession.unlockSync()` again synchronously on the resumed `play()`; verify calling `play()` or `auditionChord()` after `dispose()` throws `ErrPlaybackDisposed` without calling `unlockSync()`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run src/playback/__tests__/webAudioPlayer.contract.test.ts src/playback/__tests__/gate3.hotswap.test.ts src/playback/__tests__/naturalStudioPlayback.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** `WebAudioPlayer` translates `PerformanceClock` timestamps across `ScheduleVoice`, `CancelVoicesFrom`, and `FadeOutVoice`, auto-promotes back to `"audio-context"` once `audioSession.getCurrentTimeSec() > stalledAudioTimeSec + 0.005`, re-unlocks synchronously on resumed `play()` and `auditionChord()`, keeps `web/src/playback/core/**` untouched, and all 4 test suites pass.

---

### `MAPU-03` — Full Web Typecheck, Vitest Suite, Build, Ontology & Scope Gate
- **`deps`:** `["MAPU-02"]`
- **`blast_radius`:** Verification-only (zero code edits; proves all acceptance gates in `01-destination-document.md`, `AGENTS.md`, and `docs/ontology.cue`).
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck`, full `npm --prefix web run test`, and `npm --prefix web run build`.
  - Run `bizwf ontology check` and confirm zero diagnostics.
  - Verify `web/src/playback/adapters/webAudioSession.ts` and `web/src/playback/config.ts` remain `<= 500` LOC.
  - Verify `git diff --name-only main` contains zero edits to out-of-scope or protected paths (`pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/engraver/**`, `web/src/playback/ports.ts`, `web/src/playback/core/**`, `docs/ontology.cue`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  test "$(wc -l < web/src/playback/adapters/webAudioSession.ts)" -le 500 && \
  test "$(wc -l < web/src/playback/config.ts)" -le 500 && \
  test -z "$(git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/editor web/src/engraver web/src/playback/ports.ts web/src/playback/core docs/ontology.cue)"
  ```
- **`done_when`:** `typecheck`, full `vitest` suite, `vite build`, `bizwf ontology check`, LOC checks, and strict scope diff check all exit `0`.
