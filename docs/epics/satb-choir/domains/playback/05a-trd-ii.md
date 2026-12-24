# 05a. TRD II — Domain & Essential Complexity Design (`playback`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `playback`  
> **Owner:** `tech-lead-domain` (`playback`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`, `state_diagram_needed: true`), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required), `docs/ontology.cue` (`web_playback`, read-only law), `AGENTS.md`  
> **Exclusive Write Scope:** `web/src/playback/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`  
> **Read-Only Contract Dependencies:** `web/src/contracts/playback.ts`, `web/src/contracts/score.ts` (frozen verbatim in `04a-trd-i-c4.md` §6.4; never duplicated or modified)  
> **Linked Acceptance Criteria & Gates:** `AC-1` (consumer), `AC-2` (v1 compat), `AC-13` (owner), `AC-14` (owner), `AC-15` (owner), `AC-16` (owner), `AC-17` (consumer), `AC-20` (CI release gate), **Pre-Implementation Falsification Gate #3**

---

## 1. First-Principles Domain Invariants

The `playback` bounded domain transforms an immutable, multi-part `PlaybackPlan` (compiled purely by `score-core` in Go) into expressive SATB + Piano Web Audio playback, two-phase beat-boundary live hot-swap, client-side bar-range looping with basis-point Tempo Trainer, per-part Spotlight/Hard-Solo/Missing-One mixing, 2D Acoustic Choir Stage spatialization, cumulative chord-stack audition, and `60fps` synchronized multi-staff `PlayheadFrame` telemetry — **without ever walking `ScoreDTO`, crossing the JS↔WASM boundary on the hot path, mutating the AST, or issuing external CDN requests**.

### 1.1 Pure Reducer State Machine (`state_diagram_needed: true`)

Every stateful transition in `playback` is governed by a pure, deterministic reducer on the `PlaybackSession` Aggregate Root:

$$\text{State}_t \times \text{Command} \longrightarrow (\text{State}_{t+1}, \text{Effect}[]) \cup \text{PlaybackDomainError}$$

![Playback Domain Pure Reducer State Machine](../../diagrams/05a-playback-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-playback-state.excalidraw](../../diagrams/05a-playback-state.excalidraw)*

#### State Space Definition (`PlaybackState`)
- **`transport`**: `"stopped" | "starting" | "playing" | "paused" | "disposed"`
  *(Public `PlaybackPort.getTransportState()` projects `"starting"` and `"disposed"` cleanly to `"stopped"` to preserve the frozen `TransportState = "stopped" | "playing" | "paused"` contract in `web/src/contracts/playback.ts`.)*
- **`backend`**: `"idle" | "loading" | "hybrid-samples" | "synth-fallback"` (exact `AudioBackendMode`).
- **`clock`**: `"unprobed" | "audio-context" | "performance"`.
- **`activePlan`**: `ValidatedPlaybackPlan | null`.
- **`pendingHotSwap`**: `HotSwapPending | null` (`{ nextPlan, swapSongSec, swapClockSec, audioCommitted, endAtSwap, wrapToLoopStart }`).
- **`cursor`**: `PlayheadCursor` (`pausedSec`, `pendingStartSec`, `anchorSongSec`, `anchorClockSec`, `rateBps`, `nextScheduleIndex`, `lastMeasureIndex`, `lastSpanIndexByStaff`).
- **`loopBracket`**: `LoopBracket | null` (`{ startMeasureIndex, endMeasureIndex }`, 0-based inclusive; persists across `hotSwapPlan` and re-clamps safely if measures are deleted).
- **`pendingLoopWrap`**: `PendingLoopWrap | null` (`{ wrapClockSec, nextLoopStartSec, nextRateBps, rateChanged }`).
- **`tempoTrainer`**: `TempoTrainerState` (`rateBps ∈ [5000..12500]`, default `10000`; `rampStepBps ∈ {0, 500}`, auto-ramp strictly capped at `10000`).
- **`mixState`**: `MixState` (`{ mode: "full" | "spotlight" | "hard-solo" | "missing-one", focusedPartId, mutedPartIds }`).
- **`stagePositions`**: `ReadonlyMap<string, StagePositionVO>` (explicit user stage positions per `partId`, surviving `loadPlan`/`hotSwapPlan`; omitted parts fall back to inferred Choral Arc defaults).
- **`voiceLedger`**: `SustainingVoiceLedger` (pure deterministic ledger tracking active scheduled voices `(voiceId, partId, staffId, voiceSlot, instrument, midiPitch, startSongSec, endSongSec, audioStartSec, audioEndSec)` for exact hot-swap diffing without inspecting Web Audio nodes).
- **`playGeneration`**: strictly monotonic integer (`>= 0`) acting as a race-condition cancellation token across async cold-boot sample decodes and clock probes.

#### Formal Transition & Guard Table (`SD-1` – `SD-3`)

| Current State | Command | Guard / Precondition | Next State | Emitted `Effect[]` / Result |
| :--- | :--- | :--- | :--- | :--- |
| Any `!= disposed` | `UnlockSync` | — | Unchanged | `[UnlockAudioContextSync]` (synchronous inside DOM user gesture) |
| Any `!= disposed` | `LoadPlan(raw)` | `ValidatedPlaybackPlan.fromDTO(raw)` succeeds | `transport: stopped`, `activePlan: valid`, `pendingHotSwap: null`, `pendingLoopWrap: null`, `pausedSec: 0`, `voiceLedger: empty`, `playGen++` | `[StopLoops, SilenceVoices(0.015)]` (if previously active) + `[EnsurePartBuses(profiles), ApplyMix(mixTargets, 0.015), ApplyStageAll(stageTargets, 0.015)]` |
| Any `!= disposed` | `LoadPlan(raw)` / `HotSwapPlan(raw)` | Validation fails | **Unchanged** (zero mutation) | `ErrInvalidPlaybackPlan` |
| `stopped` / `paused` | `HotSwapPlan(raw)` | Validated | Delegates cleanly to `LoadPlan(raw)` (clamping `loopBracket` if needed) | Same as `LoadPlan` |
| `starting` | `HotSwapPlan(raw)` | Validated | Updates `activePlan = valid` in place (`pendingHotSwap: null`) | `[PrefetchMissingZones(diffZones)]` (keeps startup active without race) |
| `playing` | `HotSwapPlan(raw, now)` | `pendingHotSwap == null` (or `audioCommitted`) | `playing`, `pendingHotSwap = HotSwapPending(valid, swapSongSec, swapClockSec)` where `swapClockSec >= now + 0.025` on `activePlan` beat grid (clamped to `loopEndSec` if looped) | `[EnsurePartBuses(newParts), ApplyMix(mixTargets, 0.015), ApplyStageAll(stageTargets, 0.015), PrefetchMissingZones(newZones)?]` |
| `playing` | `HotSwapPlan(raw, now)` | `pendingHotSwap != null && !audioCommitted` | Coalesces in `O(1)`: overwrites `pendingHotSwap.nextPlan = valid` (recomputing `swapClockSec` only if `now + 0.025 > swapClockSec`) | `[EnsurePartBuses(newParts)?, PrefetchMissingZones(newZones)?]` |
| `stopped` / `paused` | `RequestPlay(fromSec?, now)` | `activePlan == null \|\| activePlan.isEmpty()` | `stopped` | `[EmitEnded]` |
| `stopped` / `paused` | `RequestPlay(fromSec?, now)` | Cold (`backend == idle \|\| clock == unprobed`) | `transport: starting`, `backend: forceSynth ? synth-fallback : loading`, `playGen = g+1` | `[EmitBackendChange(...), PrepareBackendAndClock(g+1, pianoZones, vocalZones, forceSynth)]` |
| `stopped` / `paused` | `RequestPlay(fromSec?, now)` | Warm (`backend ∈ {hybrid-samples, synth-fallback} && clock != unprobed`) | `transport: playing`, anchored at `startSec` (loop start if looped and starting from `0`), `rateBps` | `[EnsurePartBuses, ApplyMix, ApplyStageAll, StartLookahead(25), StartPlayheadLoop, ScheduleVoice..., EmitPlayheadFrame]` (`< 50ms`) |
| `starting` | `BackendAndClockReady(g, b, c, now)` | `g === state.playGeneration` | `transport: playing`, `backend: b`, `clock: c` | `[EmitBackendChange(b), EnsurePartBuses, ApplyMix, ApplyStageAll, StartLookahead(25), StartPlayheadLoop, ScheduleVoice..., EmitPlayheadFrame, IdlePrefetchRemainingZones?]` |
| `starting` | `BackendAndClockReady(g, ...)` | `g !== state.playGeneration` (stale async completion) | **Unchanged** (no-op) | `[]` (eliminates ghost playback) |
| `playing` | `LookaheadTick(now)` | No pending hot-swap; horizon `< loopEndSec` | `playing` (`nextScheduleIndex` advances, `voiceLedger` pruned & updated) | `[ScheduleVoice(cmd)...]` for due pitched notes in `[cursor, horizon)` |
| `playing` | `LookaheadTick(now)` | `loopBracket != null` and horizon `>= loopEndSec` | `playing`, `pendingLoopWrap` queued at exact `wrapClockSec` with `nextRateBps = min(10000, rateBps + rampStepBps)` | `[ScheduleVoice(tail)... , ScheduleVoice(nextIterationFromLoopStart at wrapClockSec)...]` |
| `playing` | `LookaheadTick(now)` | `pendingHotSwap != null && !audioCommitted && now + lookahead >= swapClockSec` (**Phase 1 Audio Commit**) | `pendingHotSwap.audioCommitted = true`, `voiceLedger` reconciled, `nextPlan` due notes scheduled from `>= swapSongSec` | `[CancelVoicesFrom(swapClockSec), FadeOutVoice(changedId, swapClockSec, 0.015)..., ScheduleVoice(nextPlanCmd)...]` (or `[SilenceVoicesAt(swapClockSec, 0.015)]` if deleted final bar and unlooped) |
| `playing` | `PlayheadTick(now)` | `pendingHotSwap != null && now >= swapClockSec` (**Phase 2 Visual Commit**) | Runs Phase 1 first if not yet committed; promotes `activePlan = nextPlan`, re-clamps `loopBracket`, clears `pendingHotSwap`, re-anchors `cursor` at `swapClockSec` (or `stopped` if `endAtSwap`) | `[EmitPlayheadFrame(nextFrame)]` (or `[StopLoops, EmitEnded]` if `endAtSwap`) |
| `playing` | `PlayheadTick(now)` | `pendingLoopWrap != null && now >= wrapClockSec` | Promotes visual `cursor` to `(loopStartSec, wrapClockSec, nextRateBps)`, updates `tempoTrainer.rateBps`, clears `pendingLoopWrap` | `[EmitRateChange(nextRateBps)?, EmitPlayheadFrame(wrappedFrame)]` |
| `playing` | `PlayheadTick(now)` | `loopBracket == null && songTime >= activePlan.totalDurationSec` | `transport: stopped`, `pausedSec: 0`, `voiceLedger: empty`, `playGen++` | `[StopLoops, EmitEnded]` |
| `playing` | `PlayheadTick(now)` | Steady (`songTime < end`) | `playing` (`lastMeasureIndex`, `lastSpanIndexByStaff` updated) | `[EmitPlayheadFrame(frame)]` |
| Any `!= disposed` | `SetMixState(mix)` | Valid `MixState` | `mixState = mix` (`0` AST mutation, `0` transport interrupt) | `[ApplyMix(partMixTargets, 0.015)]` |
| Any `!= disposed` | `SetStagePosition(partId, pos)` | `StagePositionVO.fromDTO(pos)` valid | `stagePositions.set(partId, vo)` (`0` AST mutation) | `[ApplyStagePosition(partId, acousticParams, 0.015)]` |
| Any `!= disposed` | `SetLoopBracket(loop \| null)` | Valid (`start <= end`, within bounds when plan loaded) | `loopBracket = loop`, clears stale `pendingLoopWrap` | `[]` (takes effect on next lookahead/playhead tick cleanly) |
| Any `!= disposed` | `SetTempoTrainer(cfg, now)` | `rateBps ∈ [5000..12500]`, `rampStepBps ∈ {0, 500}` | `tempoTrainer = next`; if `playing`, re-anchors `cursor` at `(curSongSec, now, nextRateBps)` and clears `pendingLoopWrap` | If `playing`: `[CancelVoicesFrom(now + 0.005), ScheduleVoice(re-timed due notes)...]`; if rate changed: `[EmitRateChange(nextRateBps)]` |
| Any `!= disposed` | `AuditionChord(pitches, role?)` | Finite MIDI pitches `∈ [21..108]`, `<= 8` unique | **Transport, cursor, loop, plan unchanged** | `[PlayAuditionChord(commands, role)]` |
| `playing` / `starting` | `Pause(now)` | — | `transport: paused`, `pausedSec: frozen`, `pendingHotSwap: null`, `pendingLoopWrap: null`, `voiceLedger: empty`, `playGen++` | `[StopLoops, SilenceVoices(0.015)]` |
| `playing` / `paused` / `starting` | `Stop` | — | `transport: stopped`, `pausedSec: 0`, `pendingHotSwap: null`, `pendingLoopWrap: null`, `voiceLedger: empty`, `playGen++` | `[StopLoops, SilenceVoices(0.015)]` (retains decoded sample buffers for `< 50ms` warm restart) |
| Any `!= disposed` | `Dispose` | — | `transport: disposed`, `playGen++` | `[StopLoops, SilenceVoices(0.015), StopAudition(0.015), ClearSubscribers, DisposePartBuses, DisposeSampleCache, CloseAudioSession]` |
| `disposed` | Any except `Dispose` | — | `disposed` | `ErrPlaybackDisposed` (`Dispose` is idempotent `[]`) |

---

### 1.2 Irreducible Domain Invariants (`INV-1` – `INV-12`)

1. **`INV-1` (Multi-Part Plan Structural Validity):** `ValidatedPlaybackPlan.fromDTO(dto)` validates:
   - `scoreRevision >= 0` integer, `tempoBpm ∈ [40..240]`, `totalDurationSec >= 0` finite.
   - `measureSpans` is gapless and monotonic from `0` to `totalDurationSec` (`|(m[i].startSec + m[i].durationSec) - m[i+1].startSec| <= 1e-6`, `m[i].measureIndex === i`, `durationSec > 0`, `beatDurationSec > 0`).
   - `playheadSpans` partitioned by `staffId` are gapless and monotonic over `[0, totalDurationSec]` per staff (1:1 notes, rests, tied continuations).
   - `events` (coalesced pitched audio notes only; may be empty for all-rest scores) are sorted non-decreasing by `startSec`, with `midiPitch ∈ [21..108]`, `velocity ∈ [1..127]`, `endVelocity ∈ [1..127]`, `durationSec > 0`, `timingOffsetUs ∈ [-6000..+6000]`, and `instrument ∈ {"vocal", "piano"}`.
   - Any violation throws `ErrInvalidPlaybackPlan` with **zero mutation** to existing state.
2. **`INV-2` (Race-Free Async Cold Boot via `playGeneration`):** Every `RequestPlay`, `Pause`, `Stop`, `LoadPlan`, and `Dispose` increments `playGeneration`. A `BackendAndClockReady(gen, ...)` with `gen !== playGeneration` is deterministically dropped (`[]`), guaranteeing zero ghost playback when cancelling mid-load.
3. **`INV-3` (Two-Phase Beat-Boundary Hot-Swap & Zero `InvalidStateError`):**
   - `hotSwapPlan(nextPlan)` while `playing` schedules `swapClockSec >= clockNowSec + 0.025` (`MIN_SWAP_LEAD_SEC = 25ms`) on the earliest beat boundary of `activePlan` (clamped to `loopEndSec` if looped).
   - Rapid bursts before Phase 1 Audio Commit coalesce in `O(1)` by replacing `pendingHotSwap.nextPlan`.
   - **Phase 1 (Audio Commit on `LookaheadTick`):** cancels unstarted voices at `>= swapClockSec`; compares `SustainingVoiceLedger` entries crossing `swapSongSec` against `nextPlan` — unchanged sustaining notes continue ringing uninterrupted, while removed/pitch-changed/shortened voices schedule a `15ms` gain ramp (`linearRampToValueAtTime(0.0001, swapClockSec + 0.015)`). Every Web Audio voice handle guards `stop()` with a per-voice `stopped: boolean` flag so `AudioBufferSourceNode.stop()` is **never called twice (`0` `InvalidStateError`)**.
   - **Phase 2 (Visual Commit on `PlayheadTick`):** promotes `activePlan = nextPlan` at `swapClockSec` (running Phase 1 synchronously first if `PlayheadTick` arrives early) and re-anchors `cursor` cleanly (preserving beat continuity even on live BPM edits, and wrapping to loop start or fading out `15ms` + `EmitEnded` if the currently playing final bar was deleted).
4. **`INV-4` (Exactly-Once Monotonic Lookahead, Hairpins & Deterministic Humanization):** On a `25ms` cadence (`lookaheadWindowSec = 0.100`), `LookaheadWindowPolicy` advances `nextScheduleIndex` monotonically so every pitched `TimedEvent` schedules **at most once**, applying `humanizedStartSec = max(0, ev.startSec + ev.timingOffsetUs / 1_000_000)`, rate-scaled duration `ev.durationSec / rateMultiplier`, and linear hairpin velocity envelope (`velocity -> endVelocity`).
5. **`INV-5` (`O(1)` Amortized Multi-Staff Playhead Resolution & `0`-WASM Hot Path):** `ValidatedPlaybackPlan.resolveFrameAt(...)` checks per-staff `hintIndex` and `hintIndex + 1` first (`O(1)` on `99%+` of `60fps` frames; `O(log N)` binary search fallback on seeks/wraps), producing `activeMeasureId`, `progressInMeasure`, `activeEventIdsByStaff`, `effectiveRateBps`, plus Epic 1 compat `activeEventId` & `progressInEvent`. Zero WASM, `ScoreCorePort`, or DOM layout calls occur in `rAF` or `25ms` ticks.
6. **`INV-6` (Client-Side Loop Bracket & Integer Basis-Point Tempo Trainer):**
   - `TempoTrainerState` stores integer basis points `rateBps ∈ [5000..12500]` (default `10000` = `100%`) and `rampStepBps ∈ {0, 500}`. Auto-ramp on loop wrap strictly caps at `10000` (`min(10000, rateBps + rampStepBps)`).
   - Song time advances as `songTime(t) = anchorSongSec + (t - anchorClockSec) * (rateBps / 10000)`.
   - Live `setTempoTrainer` re-anchors `(curSongSec, clockNowSec)` immediately with zero playhead jump or audio click.
   - Loop wrap pre-schedules Bar `M` Beat 1 onto exact `AudioContext` `wrapClockSec` (`<= 5ms` audio-playhead sync) with **`0` AST mutations** and **`0` WASM calls**.
7. **`INV-7` (Per-Part Spotlight Bus & 2D Acoustic Choir Stage — `0` AST Mutation):**
   - Exact per-part gain presets (`15ms` smoothing ramp):
     - `full`: all parts `partMixGain = 1.0` (`0 dB`).
     - `spotlight(focusedPartId)`: focused vocal part `partMixGain = 1.0` (`0 dB`, Lead Blend: Vocal Pad `-2 dB` `0.794` + Crisp Piano `-5 dB` `0.562`); non-focused parts `partMixGain = 0.2818` (`-11 dB`, Warm Vocal Formant Pad only).
     - `hard-solo(focusedPartId)`: focused part `1.0` (`0 dB`); all others `0.0` (`-∞ dB`).
     - `missing-one(focusedPartId)`: target part `0.0` (`-∞ dB`); all others `1.0` (`0 dB`).
     - `mutedPartIds`: explicit Arrange audition mutes override `partMixGain` to `0.0`.
   - Exact 2D Choir Stage formulas (`(x, y) ∈ [0..1] × [0..1]`):
     - `pan = (2 * x - 1) * 0.85` (`∈ [-0.85..+0.85]`)
     - `depthGainDb = -6.0 * y` → `depthGainLinear = 10^(-6 * y / 20)` (`∈ [0.501..1.0]`)
     - `lpfHz = 4200 - 1400 * y` (`∈ [2800..4200]` Hz)
     - Default Choral Arc: `S(0.22, 0.20)`, `A(0.78, 0.20)`, `T(0.35, 0.65)`, `B(0.65, 0.65)`, `Piano(0.50, 0.85)`, `Melody(0.50, 0.20)`.
8. **`INV-8` (14-Zone Piano MP3 + 4-Zone Vocal WAV Mapping & 12-TET Rate):**
   - Canonical Piano zones: `PIANO_ZONES = [42, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84]` (`Gb2, C3..C6`).
   - Canonical Vocal excitation zones: `VOCAL_ZONES = [40, 48, 60, 72]` (`E2, C3, C4, C5`).
   - Every MIDI pitch `m ∈ [21..108]` maps to the unique nearest `rootMidi` in the corresponding catalog (tie-breaking downward), with exact `playbackRate = Math.pow(2, (m - rootMidi) / 12)`.
9. **`INV-9` (Decode-Time MP3 Silence Trim, Zero-Crossing Vocal Loop Continuity & 3-Band Formant Bank):**
   - Piano MP3s pass through pure `computeLeadingSilenceTrim(pcm, sampleRate, -54, 45)` + `2ms` linear ramp-in once at decode time to strip LAME encoder priming padding.
   - Vocal WAVs are uncompressed 16-bit `22.05 kHz` mono PCM containing an exact integer number of fundamental cycles with verified zero-crossing loop continuity **`|s[loopStart] - s[loopEnd]| < 0.005`** (`0` MP3 loop-boundary clicks) and route through a per-part shared 3-band parallel `BiquadFilterNode` formant bank (`F1/F2/F3` tuned per `S/A/T/B` role) to eliminate chipmunk pitch-shift distortion.
10. **`INV-10` (Single-Gesture Unlock, `<= 450 KB` Offline Pack & Headless CI Parity):**
    - `unlock()` executes synchronously inside the DOM user gesture.
    - Combined local audio pack under `web/public/audio/` is strictly **`<= 460,800` bytes (`450 KB`)** (Vocal WAVs **`<= 131,072` bytes**), verified by SHA-256 `manifest.json`, with **`0` external CDN requests**.
    - `?audio=synth`, absent `AudioContext`, or `250ms` decode failure/timeout degrades cleanly to `"synth-fallback"` routed through the exact same `PartMixBusPort` (preserving Spotlight, Hard Solo, Missing-One, 2D Stage, Hot-Swap, Loop, and Tempo Trainer behavior identically).
    - `100ms` clock probe selects `AudioContextClock` when advancing (`delta > 5ms`) and `PerformanceClock` when stalled in headless Chromium CI.
11. **`INV-11` (Click-Free Release & Master Polyphonic Headroom):** Every voice (Piano, Vocal Pad, Synth Fallback, Audition) applies a mandatory `15ms` (`0.015s`) release fade-out on natural end, hot-swap fade, `pause()`, and `stop()`, summing through a master `DynamicsCompressorNode` (`threshold: -12 dB, knee: 12 dB, ratio: 4, attack: 0.005s, release: 0.12s`) before `ctx.destination` to prevent clipping across 4 choral voices + 2-hand Piano.
12. **`INV-12` (Non-Disruptive Cumulative Chord-Stack Audition):** `auditionChord(pitches, partRole?)` validates finite MIDI pitches `∈ [21..108]` (deduplicated, `<= 8` tones) and plays a crisp `0.65s` preview on an isolated audition lane without modifying `transport`, `cursor`, `loopBracket`, `pendingHotSwap`, or `playGeneration`.

---

### 1.3 Typed Domain Error Taxonomy (`web/src/playback/core/errors.ts`)

| Error Code | Trigger Condition | State Mutation Guarantee |
| :--- | :--- | :--- |
| `ErrInvalidPlaybackPlan` | Non-monotonic or gapped `measureSpans`/`playheadSpans`, invalid `tempoBpm`, out-of-range `midiPitch`/`velocity`/`timingOffsetUs`, or malformed DTO | **Zero mutation**; prior active plan and playback continue undisturbed |
| `ErrPlaybackDisposed` | Calling any mutating/playback command (except idempotent `dispose()`) after `dispose()` | Terminal `disposed` state unchanged |
| `ErrInvalidSeekTime` | Passing `NaN` or `±Infinity` to `play(fromSec)` | State unchanged |
| `ErrInvalidPitchZone` | Mapping a non-integer or out-of-range MIDI pitch (`< 0` or `> 127`) | Pure throw/error return |
| `ErrInvalidLoopBracket` | `startMeasureIndex < 0`, non-integer indices, `startMeasureIndex > endMeasureIndex`, or exceeding `measureSpans.length - 1` | Prior `loopBracket` unchanged |
| `ErrInvalidTempoTrainer` | Non-integer `rateBps`, `rateBps` outside `[5000..12500]`, or `rampStepBps` outside `{0, 500}` | Prior `tempoTrainer` unchanged |
| `ErrInvalidStagePosition` | `NaN` / `±Infinity` coordinates or empty `partId` in `setStagePosition` | Prior `stagePositions` unchanged |
| `ErrInvalidAuditionPitch` | Non-integer or out-of-range (`< 21` or `> 108`) pitch passed to `auditionChord` | Zero state mutation |

---

## 2. Essential Complexity (Pure Domain Core)

All pure business logic lives exclusively under `web/src/playback/core/` with **zero imports** of Web Audio APIs (`AudioContext`, `AudioBuffer`, `GainNode`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`), DOM (`window`, `document`), timers (`setInterval`, `setTimeout`, `requestAnimationFrame`), `fetch`, `performance`, `ScoreDTO`, `pkg/core`, or `web/src/engraver`. Per `docs/ontology.cue` (`web_playback`), external imports are strictly restricted to `web/src/contracts/*`, and no duplicate `Rational` type is ever declared.

### Pure Core Module Layout (`web/src/playback/core/`)

| Module | Primary Types & Behavioral Responsibilities | Zero-I/O Guarantee |
| :--- | :--- | :--- |
| `errors.ts` | `PlaybackErrorCode`, `PlaybackDomainError` with structured `{ code, message, details }`. | Pure TS only |
| `audioCatalog.ts` | `AudioZone`, `AudioZoneCatalog`: owns canonical 14 Piano zones (`42..84`) + 4 Vocal excitation zones (`40, 48, 60, 72`); `mapPianoMidi(midi)`, `mapVocalMidi(midi)`, `requiredZonesFor(events)`, `remainingPianoZones(decoded)`, `remainingVocalZones(decoded)`, `assetPath(baseUrl)`. | Pure math (`Math.pow`, `Math.abs`) |
| `silenceTrim.ts` | `TrimWindow` Value Object (`computeLeadingSilenceTrim`, `applyTrimAndRamp`) + `verifyLoopContinuity(pcm, loopStart, loopEnd, maxDelta = 0.005)` pure DSP verification helper for Vocal WAVs. | Pure typed-array DSP |
| `mixAndStage.ts` | `StagePositionVO` (`pan`, `depthGainLinear`, `lpfHz`, Choral Arc defaults), `PartProfileResolver` (maps `partId` → `PartRole` & default stage position from plan geometry), `FormantBankSpec` (3-band `F1/F2/F3` frequencies/Q/gains per `S/A/T/B`), and `PartMixPolicy` (computes exact `PartMixTarget` gains for `full`, `spotlight`, `hard-solo`, `missing-one`, `mutedPartIds`). | Pure math & policy |
| `tempoAndLoop.ts` | `TempoTrainerState` Value Object (`rateBps`, `rampStepBps`, `rateMultiplier()`, `scaleDurationSec()`, `advanceOnLoopWrap()` strictly capped at `10000`) & `LoopWindow` Value Object (`fromBracket(bracket, measureSpans)`, `contains(songSec)`, `reclampTo(nextMeasureSpans)`). | Pure integer/rational arithmetic |
| `hotSwap.ts` | `HotSwapPending` Value Object, `SustainingVoiceLedger` (tracks scheduled voices by deterministic `voiceId`, prunes expired entries, finds voices crossing `swapSongSec`), and `HotSwapReconciler` (pure diff returning `{ keepIds, fadeOutIds, cancelFromAudioSec, nextPlanStartSongSec, endAtSwap }`). | Pure state diffing |
| `validatedPlan.ts` | `ValidatedPlaybackPlan` Value Object: `static fromDTO(plan)` (full `INV-1`), `isEmpty()`, `resolveFrameAt(songSec, rateBps, hints, focusedPartId)`, `findScheduleStartIndex(fromSec)`, `findNextBeatBoundary(afterSongSec)`, `resolveLoopWindow(bracket)`, `requiredAudioZones(catalog)`, `partProfiles()`, `clampTime(sec)`. | Pure indexing & binary search |
| `policies.ts` | `PlayheadCursor` Value Object (rate-aware `songTimeAt`, `clockTimeForSongSec`, `reanchorRate`, `anchorAt`, `freezeAt`, `reset`), `BackendSelectionPolicy` (`hybrid-samples` vs. `synth-fallback`, clock selection), `LookaheadWindowPolicy` (horizon scheduling with `timingOffsetUs`, `velocity -> endVelocity`, loop-boundary clamping, and `swapSongSec` capping). | Pure Strategy / Specification |
| `commands.ts` | Discriminated union `PlaybackCommand`: `UnlockSync`, `LoadPlan`, `HotSwapPlan`, `RequestPlay`, `BackendAndClockReady`, `LookaheadTick`, `PlayheadTick`, `Pause`, `Stop`, `SetMixState`, `SetStagePosition`, `SetLoopBracket`, `SetTempoTrainer`, `AuditionChord`, `Dispose`. | Pure immutable values |
| `effects.ts` | Discriminated union `PlaybackEffect`: `UnlockAudioContextSync`, `PrepareBackendAndClock`, `PrefetchMissingZones`, `EnsurePartBuses`, `ApplyMix`, `ApplyStageAll`, `ApplyStagePosition`, `StartLookahead`, `StartPlayheadLoop`, `StopLoops`, `ScheduleVoice`, `CancelVoicesFrom`, `FadeOutVoice`, `SilenceVoices`, `PlayAuditionChord`, `StopAudition`, `EmitPlayheadFrame`, `EmitRateChange`, `EmitEnded`, `EmitBackendChange`, `IdlePrefetchZones`, `ClearSubscribers`, `DisposePartBuses`, `DisposeSampleCache`, `CloseAudioSession`. | Pure immutable values |
| `session.ts` | `PlaybackSession` Aggregate Root: owns full `PlaybackState`, enforces `INV-1`–`INV-12` via pure `dispatch(cmd): SessionTransitionResult`, exposes read-only getters (`transportState`, `backendMode`, `clockKind`, `pausedSec`, `effectiveRateBps`, `loadedRevision`, `generation`). | 100% pure reducer |

**Static Purity Verification Gate:** `web/src/playback/core/__tests__/purity.test.ts` scans all non-test `.ts` files under `web/src/playback/core/` and fails if any file references `window`, `document`, `AudioContext`, `webkitAudioContext`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`, `fetch(`, `requestAnimationFrame`, `setInterval`, `setTimeout`, `performance`, `__jiwaCore`, `engraver`, `editor`, or `ScoreDTO`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All Web Audio DSP graphs, browser timers, asset fetches/decodes, and offline audio generation are strictly isolated outside `web/src/playback/core/`:

### 3.1 Browser Runtime Adapters (`web/src/playback/adapters/`)

| Adapter File | Implements Port | Responsibilities & Edge-Case Handling |
| :--- | :--- | :--- |
| `webAudioSession.ts` | `AudioSessionPort` | Lazily creates `AudioContext` (graceful `unavailable` when absent in Node/headless CI). `unlockSync()` invokes `ctx.resume()` synchronously inside the user gesture. `probeClockAdvance(100)` detects advancing hardware clocks (`delta > 0.005s`) vs. stalled Linux Headless Chromium audio sinks (`false`). `close()` closes context idempotently. |
| `clocks.ts` | `ClockPort` | `AudioContextClockAdapter` (`session.getCurrentTimeSec()`) and `PerformanceClockAdapter` (`performance.now() / 1000`), interchangeable behind `ClockPort`. |
| `frameScheduler.ts` | `FrameSchedulerPort` | Owns `setInterval(onTick, 25)` lookahead loop and `requestAnimationFrame` `60fps` playhead loop; guarantees zero leaked timers across stop/pause/dispose cycles. |
| `sampleLoader.ts` | `SampleLoaderPort` | Fetches strictly relative local URLs (`./audio/piano-*.mp3`, `./audio/vocal-*.wav`; refuses any `http(s)://` or protocol-relative URL). Priority-decodes required piano + vocal zones concurrently within `decodeTimeoutMs = 250ms`. Piano MP3 buffers run through pure `computeLeadingSilenceTrim` + `applyTrimAndRamp`. Vocal WAV buffers decode raw PCM with zero trimming, verified via `verifyLoopContinuity` and cached with `{ loopStartSec, loopEndSec }`. Supports non-blocking idle prefetch of remaining zones after playback starts. |
| `partMixBus.ts` | `PartMixBusPort` | Owns master `DynamicsCompressorNode` (`-12 dB`, knee `12`, ratio `4:1`, attack `5ms`, release `120ms`) → `ctx.destination` and per-`partId` channel strips: `[Lead Piano Input Gain] + [Vocal Input -> 3-Band Parallel Formant BiquadFilterNodes (F1/F2/F3 tuned to S/A/T/B) -> Vocal Input Gain] -> PartMixGain (15ms linearRamp) -> DepthLPF (lowpass 4200..2800 Hz, 15ms ramp) -> DepthGain (0..-6 dB, 15ms ramp) -> StereoPannerNode ([-0.85..+0.85], 15ms ramp) -> Master Compressor`. Degrades cleanly to safe no-op handles when `AudioContext` is unavailable, while recording exact last-applied gain/pan/LPF telemetry for deterministic inspection. |
| `hybridVoiceRenderer.ts` | `VoiceRendererPort` | Schedules pitched notes from `SampleLoaderPort` onto `PartMixBusPort`: for `instrument === "piano"`, creates 1 `AudioBufferSourceNode` (`playbackRate = 2^((m-root)/12)`) routed to the part's Piano input; for `instrument === "vocal"`, routes looped Vocal WAV (`source.loop = true`, `loopStart`, `loopEnd`) to the part's 3-band Formant Bank input AND (when `pianoBlendGain > 0`, e.g., Spotlight/Hard-Solo focused part) schedules a synchronized Piano attack layer to the part's Piano input. Shapes dynamic velocity (`velocity -> endVelocity` hairpin `linearRampToValueAtTime`) and `15ms` anti-click release fade. Tracks every voice in a `Map<voiceId, ActiveVoiceHandle>` with a mandatory per-voice **`stopped: boolean`** guard so `cancelVoicesFrom(atSec)`, `fadeOutVoice(voiceId, atSec, fadeSec)`, and `stopAll(fadeOutSec)` **never double-call `source.stop()` (`0` `InvalidStateError`)**. |
| `synthFallbackVoice.ts` | `VoiceRendererPort` | Deterministic headless-CI / `?audio=synth` Web Audio fallback routing vocal (warm detuned sine+triangle pad) and piano (2-oscillator + LPF ADSR) oscillators through the **exact same `PartMixBusPort`**, honoring `velocity -> endVelocity` hairpins, `cancelVoicesFrom`, `fadeOutVoice` (per-voice `stopped: boolean` guard), and `15ms` release fades. Gracefully no-ops Web Audio node writes when `AudioContext` is absent while preserving voice registry and `PerformanceClock` `60fps` playhead continuity. |
| `auditionVoice.ts` | `AuditionVoicePort` | Plays cumulative Chord-Stack (`X`) previews (`<= 8` pitches, `0.65s` sustain + `15ms` release) using decoded Piano/Vocal samples when warm or instant synth fallback when cold/headless, isolated from the transport voice ledger so `stop()`/`pause()` never conflict. |
| `webAudioPlayer.ts` *(parent dir)* | `PlaybackPort` (frozen facade) | Thin effect-interpreter facade (`web/src/playback/webAudioPlayer.ts`) delegating 100% of state transitions to `PlaybackSession`, interpreting `PlaybackEffect[]` against the 8 injected internal ports, managing `Set` subscriber registries (`onPlayhead`, `onRateChange`, `onEnded`, `onBackendChange`), and wired via `createWebAudioPlayer(config)` in `web/src/playback/index.ts`. |

### 3.2 Zero-CDN 18-Asset Local Audio Pack Pipeline (`scripts/build-audio-pack.mjs` + `web/public/audio/`)

- **14 Piano MP3 Zones (`~307.2 KB` total):**
  - **New Epic 2 Bass Zone:** `piano-42-gb2.mp3` (`Gb2`, MIDI `42`, `~21.9 KB`).
  - **Preserved 13 Epic 1 Zones:** `piano-48-c3.mp3`, `piano-51-eb3.mp3`, `piano-54-gb3.mp3`, `piano-57-a3.mp3`, `piano-60-c4.mp3`, `piano-63-eb4.mp3`, `piano-66-gb4.mp3`, `piano-69-a4.mp3`, `piano-72-c5.mp3`, `piano-75-eb5.mp3`, `piano-78-gb5.mp3`, `piano-81-a5.mp3`, `piano-84-c6.mp3` (`285.3 KB`).
  - **Encoding:** Mono (`-ac 1`), `44100 Hz`, `96 kbps` CBR (`libmp3lame`, `-bitexact`, `-write_xing 0`), `1.8s` duration.
- **4 Looped Vocal Excitation WAV Zones (`~107.2 KB <= 131,072 B` vocal budget):**
  - `vocal-40-e2.wav` (MIDI `40`, `E2` — Bass)
  - `vocal-48-c3.wav` (MIDI `48`, `C3` — Tenor)
  - `vocal-60-c4.wav` (MIDI `60`, `C4` — Alto)
  - `vocal-72-c5.wav` (MIDI `72`, `C5` — Soprano)
  - **Encoding:** Uncompressed 16-bit signed mono PCM RIFF/WAVE, `22050 Hz` (`~0.60s` = `~13,230` samples × `2 B` + `44 B` header ≈ `26.5 KB` each).
  - **Deterministic Zero-Crossing Loop Construction:** Synthesized in pure Node.js (CC0-1.0, zero external fetches) as a band-limited warm glottal harmonic pulse train (`sum_{k=1..K} a_k sin(2*pi*k*f_exact*t + phi_k)`) where `N_samples = round(0.60 * 22050)` and `f_exact = round(f0 * N_samples / 22050) * (22050 / N_samples)` (or exact integer-cycle sample length `N_samples = round(N_cycles * 22050 / f0)` with cosine crossfade micro-blend across the seam), guaranteeing **exact mathematical phase wrap** with `|s[0] - s[N-1]| < 0.005` (`~0.0005` typical), `|dcOffset| < 0.001`, and zero audible loop seam over `>= 10s` continuous playback.
- **Total Budget & Verification (`node scripts/build-audio-pack.mjs --verify`):**
  - Checks all **18** files exist under `web/public/audio/`, validates `manifest.json` (`schemaVersion: "2.0"`) SHA-256 checksums and exact byte lengths, checks `LICENSE.txt` (CC0-1.0), enforces **`totalBytes <= 460,800` (`450 KB`)**, enforces **`vocalBytes <= 131,072` (`128 KB`)**, and parses all 4 WAV buffers directly to assert **`|s[loopStart] - s[loopEnd]| < 0.005`**.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Frozen Cross-Domain Facade Contract (`web/src/contracts/playback.ts` — Read-Only Import)

`WebAudioPlayer` implements `PlaybackPort` verbatim as frozen in `04a-trd-i-c4.md` §6.4 (`unlock`, `loadPlan`, `hotSwapPlan`, `play`, `pause`, `stop`, `setMixState`, `setStagePosition`, `setLoopBracket`, `setTempoTrainer`, `auditionChord`, `getBackendMode`, `getTransportState`, `onPlayhead`, `onRateChange`, `onEnded`, `onBackendChange`, `dispose`). `playback` NEVER alters `web/src/contracts/playback.ts` or `web/src/contracts/score.ts`.

### 4.2 Segregated Consumer-Owned Internal Domain Ports (`web/src/playback/ports.ts`)

Every internal domain port is owned by `playback` (`DIP`) and strictly capped at **`<= 4` methods** (`ISP`):

```ts
// 1. AudioSessionPort (4 methods)
export type AudioUnlockStatus = "running" | "resuming" | "unavailable";

export interface AudioSessionPort {
  unlockSync(): AudioUnlockStatus;
  probeClockAdvance(probeMs: number): Promise<boolean>;
  getCurrentTimeSec(): number;
  close(): Promise<void>;
}

// 2. ClockPort (3 methods)
export type ClockKind = "audio-context" | "performance";

export interface ClockPort {
  nowSec(): number;
  isRunning(): boolean;
  kind(): ClockKind;
}

// 3. FrameSchedulerPort (4 methods)
export interface FrameSchedulerPort {
  startLookahead(intervalMs: number, onTick: () => void): void;
  stopLookahead(): void;
  startPlayheadLoop(onFrame: () => void): void;
  stopPlayheadLoop(): void;
}

// 4. SampleLoaderPort (4 methods)
export type PianoZoneId = 42 | 48 | 51 | 54 | 57 | 60 | 63 | 66 | 69 | 72 | 75 | 78 | 81 | 84;
export type VocalZoneId = 40 | 48 | 60 | 72;

export interface DecodedAudioAsset {
  readonly kind: "piano" | "vocal";
  readonly zoneId: PianoZoneId | VocalZoneId;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly trimmedLeadingSamples: number;
  readonly loopStartSec: number; // 0 for piano; verified zero-crossing loop start for vocal WAV
  readonly loopEndSec: number;   // durationSec for vocal WAV
  readonly audioBuffer: AudioBuffer;
}

export type SampleDecodeResult =
  | { readonly ok: true; readonly decodedCount: number; readonly elapsedMs: number }
  | {
      readonly ok: false;
      readonly reason: "timeout" | "fetch-error" | "decode-error" | "no-context" | "loop-discontinuity";
      readonly detail: string;
    };

export interface SampleLoaderPort {
  ensurePianoZonesDecoded(zoneIds: readonly PianoZoneId[], timeoutMs: number): Promise<SampleDecodeResult>;
  ensureVocalZonesDecoded(zoneIds: readonly VocalZoneId[], timeoutMs: number): Promise<SampleDecodeResult>;
  getDecodedAsset(kind: "piano" | "vocal", zoneId: PianoZoneId | VocalZoneId): DecodedAudioAsset | undefined;
  dispose(): void;
}

// 5. VoiceRendererPort (4 methods)
export interface ScheduledNoteCommand {
  readonly voiceId: string;           // Deterministic handle for targeted Hot-Swap fade-out
  readonly eventId: string;
  readonly partId: string;
  readonly staffId: string;
  readonly voiceSlot: 0 | 1;
  readonly instrument: "vocal" | "piano";
  readonly midiPitch: number;         // 21..108
  readonly pianoRootMidi: PianoZoneId;
  readonly pianoPlaybackRate: number;
  readonly vocalRootMidi: VocalZoneId;
  readonly vocalPlaybackRate: number;
  readonly velocity: number;          // 1..127 start velocity
  readonly endVelocity: number;       // 1..127 hairpin end velocity
  readonly audioStartSec: number;     // Target AudioContext timeline timestamp
  readonly durationSec: number;       // Rate-scaled note duration before 15ms release fade
}

export interface VoiceRendererPort {
  scheduleNote(cmd: ScheduledNoteCommand): void;
  cancelVoicesFrom(audioStartSec: number): void;
  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void;
  stopAll(fadeOutSec: number): void;
}

// 6. PartMixBusPort (4 methods)
export interface PartMixTarget {
  readonly partId: string;
  readonly partMixGain: number;       // 1.0 (0 dB), 0.2818 (-11 dB), or 0.0 (-inf dB)
  readonly vocalSendGain: number;     // 1.0, 0.794 (-2 dB), or 0.0
  readonly pianoSendGain: number;     // 1.0, 0.562 (-5 dB), or 0.0
}

export interface StageAcousticParams {
  readonly pan: number;               // [-0.85 .. +0.85]
  readonly depthGainLinear: number;   // [0.501 .. 1.0] (0 .. -6 dB)
  readonly lpfHz: number;             // [2800 .. 4200] Hz
}

export interface PartMixBusPort {
  ensurePartBus(partId: string, role: "soprano" | "alto" | "tenor" | "bass" | "piano" | "melody"): void;
  applyMixTargets(targets: readonly PartMixTarget[], rampSec: number): void;
  applyStageParams(partId: string, params: StageAcousticParams, rampSec: number): void;
  dispose(): void;
}

// 7. AuditionVoicePort (2 methods)
export interface AuditionNoteCommand {
  readonly midiPitch: number;
  readonly pianoRootMidi: PianoZoneId;
  readonly pianoPlaybackRate: number;
  readonly vocalRootMidi: VocalZoneId;
  readonly vocalPlaybackRate: number;
  readonly role: "soprano" | "alto" | "tenor" | "bass" | "piano" | "melody";
  readonly velocity: number;
  readonly durationSec: number;
}

export interface AuditionVoicePort {
  playChord(commands: readonly AuditionNoteCommand[]): void;
  stopAll(fadeOutSec: number): void;
}

// 8. PlaybackLoggerPort (2 methods)
export interface PlaybackLogEvent {
  readonly level: "info" | "warn" | "error";
  readonly event: string;
  readonly fields?: Readonly<Record<string, string | number | boolean>>;
}

export interface PlaybackLoggerPort {
  log(entry: PlaybackLogEvent): void;
  isEnabled(): boolean;
}
```

### 4.3 Configuration & Audio Manifest Schemas

```ts
// web/src/playback/config.ts
export interface PlaybackConfig {
  readonly audioBaseUrl: string;          // Default: "./audio" (relative local assets only)
  readonly forceSynth: boolean;           // Default: read from URLSearchParams("?audio=synth") at composition root
  readonly decodeTimeoutMs: number;       // Default: 250 (cold-start budget < 300ms)
  readonly clockProbeMs: number;          // Default: 100 (stalled-clock detection for headless CI)
  readonly lookaheadIntervalMs: number;   // Default: 25
  readonly lookaheadWindowSec: number;    // Default: 0.100
  readonly minSwapLeadSec: number;        // Default: 0.025 (25ms minimum beat-boundary hot-swap lead)
  readonly releaseFadeSec: number;        // Default: 0.015 (15ms click-free fade & mix/stage ramp)
  readonly silenceThresholdDb: number;    // Default: -54
  readonly maxLeadingTrimMs: number;      // Default: 45
  readonly maxLoopDiscontinuity: number;  // Default: 0.005 (Vocal WAV zero-crossing loop guard)
  readonly logger?: PlaybackLoggerPort;
}
```

```json
// web/public/audio/manifest.json (v2.0)
{
  "schemaVersion": "2.0",
  "license": "CC0-1.0",
  "totalBytes": 424300,
  "maxBudgetBytes": 460800,
  "vocalBytes": 109800,
  "maxVocalBudgetBytes": 131072,
  "pianoEncoding": { "format": "mp3", "channels": 1, "sampleRate": 44100, "bitrateKbps": 96 },
  "vocalEncoding": { "format": "wav", "channels": 1, "sampleRate": 22050, "bitDepth": 16, "maxLoopDiscontinuity": 0.005 },
  "pianoZones": [
    { "zoneId": 42, "note": "Gb2", "file": "piano-42-gb2.mp3", "bytes": 21943, "sha256": "<hex>" }
  ],
  "vocalZones": [
    { "zoneId": 40, "note": "E2", "file": "vocal-40-e2.wav", "bytes": 26504, "loopStartSample": 0, "loopEndSample": 13230, "loopDelta": 0.0004, "sha256": "<hex>" }
  ]
}
```

### 4.4 SOLID Compliance Audit

| Principle | Enforcement in `playback` |
| :--- | :--- |
| **SRP** | Plan validation & multi-staff indexing (`ValidatedPlaybackPlan`), hot-swap diffing (`HotSwapReconciler` + `SustainingVoiceLedger`), tempo/loop math (`TempoTrainerState` + `LoopWindow`), Spotlight/Stage acoustic calculation (`PartMixPolicy` + `StagePositionVO`), audio zone mapping (`AudioZoneCatalog`), DSP silence/loop checks (`silenceTrim`), bus routing (`WebAudioPartMixBusAdapter`), and voice synthesis (`HybridSampleVoiceAdapter` / `SynthFallbackVoiceAdapter`) are isolated in single-purpose modules. |
| **OCP** | Adding a future instrument timbre (e.g., strings/organ or Epic 4 *notasi angka* pitch cue) requires adding a new `VoiceRendererPort` or `FormantBankSpec` entry without modifying `PlaybackSession`, `HotSwapReconciler`, or `LookaheadWindowPolicy`. |
| **LSP** | `HybridSampleVoiceAdapter` and `SynthFallbackVoiceAdapter` are 100% substitutable behind `VoiceRendererPort` (both route through `PartMixBusPort` and implement identical `cancelVoicesFrom`/`fadeOutVoice` semantics); `AudioContextClockAdapter` and `PerformanceClockAdapter` are 100% substitutable behind `ClockPort`. |
| **ISP** | Every internal port strictly obeys `<= 4` methods: `AudioSessionPort` (4), `ClockPort` (3), `FrameSchedulerPort` (4), `SampleLoaderPort` (4), `VoiceRendererPort` (4), `PartMixBusPort` (4), `AuditionVoicePort` (2), `PlaybackLoggerPort` (2). |
| **DIP** | `web/src/playback/core/` and `web/src/playback/webAudioPlayer.ts` depend solely on `web/src/playback/ports.ts` and frozen `web/src/contracts/*`; all Web Audio / DOM adapters under `web/src/playback/adapters/` depend inward on domain ports. |

---

## 5. 12-Factor App / Agent Compliance

| Factor | `playback` Domain Implementation |
| :--- | :--- |
| **I & II (Codebase & Dependencies)** | Zero third-party runtime audio libraries (pure browser Web Audio API + TypeScript stdlib). `scripts/build-audio-pack.mjs` uses Node.js stdlib + local `ffmpeg` only; zero additions to `web/package-lock.json`. |
| **III (Config)** | All runtime knobs (`audioBaseUrl`, `forceSynth`, `decodeTimeoutMs`, `clockProbeMs`, `lookaheadIntervalMs`, `lookaheadWindowSec`, `minSwapLeadSec`, `releaseFadeSec`, `maxLoopDiscontinuity`) inject cleanly via `PlaybackConfig` at `createWebAudioPlayer(config)`. |
| **IV & V (Backing Services & Offline Static Assets)** | **Zero external runtime network requests.** All 18 audio files (14 Piano MP3 + 4 Vocal WAV, `<= 450 KB`) are versioned local static assets under `web/public/audio/`, verified under offline Playwright route-abort suites (`AC-13`, `AC-20`). |
| **VI (Stateless Core & Ephemeral Runtime)** | Pure core (`PlaybackSession.dispatch`, `ValidatedPlaybackPlan`, `HotSwapReconciler`, `LookaheadWindowPolicy`, `PartMixPolicy`) holds zero module-level mutable state. Every `WebAudioPlayer` instance owns isolated session and Web Audio node handles. |
| **IX (Disposability & Fast Shutdown)** | `pause()`, `stop()`, and `dispose()` fade all active voices cleanly within `15ms` (`0` clicks, `0` double-stop `InvalidStateError`), cancel `setInterval`/`rAF`, release sample caches and bus graphs, and close `AudioContext` idempotently (verified across 1,000 create/play/hot-swap/dispose cycles). |
| **X (Dev/Prod/CI Parity)** | Headless Linux Chromium without an audio sink executes the exact same reducer, hot-swap, loop-wrap, Tempo Trainer, Spotlight, and 2D Stage pipelines via `PerformanceClock` + `SynthFallbackVoiceAdapter` + `PartMixBusPort` with zero production mocks. |
| **XI (Structured Logs)** | Optional `PlaybackLoggerPort` logs structured lifecycle telemetry (`playback.cold_boot`, `playback.fallback_engaged`, `playback.clock_selected`, `playback.hot_swap_committed`, `playback.loop_wrapped`, `playback.plan_rejected`) with zero `console.log` spam during `60fps` frames. |
| **12-Factor Agent Determinism** | `PlaybackSession` + `FakeClock` + `RecordingVoiceSpy` executes all **Gate #3** scenarios (hot-edit behind/at playhead, deleted mid/final bar, rapid burst coalescing, Loop Wrap + `+5%/loop` capped at `100%`, live rate change, Spotlight `-11 dB`, 2D Stage) deterministically in Vitest in `< 20ms` without real wall-clock sleeps. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type under `web/src/playback/core/` encapsulates invariants and rich domain behavior — **zero anemic `0`-method data structs** exist in the domain core:

- **Aggregate Root (`PlaybackSession`):** Owns the coupled `(transport, backend, clock, activePlan, pendingHotSwap, cursor, loopBracket, pendingLoopWrap, tempoTrainer, mixState, stagePositions, voiceLedger, playGeneration)` state and enforces all transactional invariants (`INV-1` – `INV-12`). Every external mutation flows strictly through `session.dispatch(cmd)`; adapters and UI can never mutate `cursor`, `voiceLedger`, or `pendingHotSwap` directly.
- **Value Objects (`ValidatedPlaybackPlan`, `AudioZoneCatalog`, `TrimWindow`, `StagePositionVO`, `TempoTrainerState`, `LoopWindow`, `HotSwapPending`, `PlayheadCursor`):**
  - `ValidatedPlaybackPlan`: `fromDTO()`, `isEmpty()`, `resolveFrameAt()`, `findScheduleStartIndex()`, `findNextBeatBoundary()`, `resolveLoopWindow()`, `requiredAudioZones()`, `partProfiles()`, `clampTime()`.
  - `AudioZoneCatalog`: `mapPianoMidi()`, `mapVocalMidi()`, `requiredZonesFor()`, `remainingPianoZones()`, `remainingVocalZones()`, `pianoAssetPath()`, `vocalAssetPath()`.
  - `TrimWindow`: `trimmedSampleCount()`, `trimmedDurationSec()`, `applyToChannel()`.
  - `StagePositionVO`: `fromDTO()`, `toAcousticParams()` (`pan`, `depthGainLinear`, `lpfHz`), `defaultForRole()`.
  - `TempoTrainerState`: `fromDTO()`, `rateMultiplier()`, `scaleDurationSec()`, `advanceOnLoopWrap()` (capped at `10000` bps).
  - `LoopWindow`: `fromBracket()`, `contains()`, `durationSec()`, `reclampTo()`.
  - `HotSwapPending`: `withNextPlan()`, `markAudioCommitted()`, `isReadyForAudioCommit()`, `isReadyForVisualCommit()`.
  - `PlayheadCursor`: `anchorAt()`, `songTimeAt()`, `clockTimeForSongSec()`, `reanchorRate()`, `advanceScheduleIndex()`, `advancePlayheadHints()`, `freezeAt()`, `reset()`.
- **Domain Policies & Specifications (`PartMixPolicy`, `PartProfileResolver`, `HotSwapReconciler`, `SustainingVoiceLedger`, `BackendSelectionPolicy`, `LookaheadWindowPolicy`):**
  - `PartMixPolicy`: computes exact dB-verified `PartMixTarget[]` for `full`, `spotlight`, `hard-solo`, `missing-one`, and `mutedPartIds`.
  - `HotSwapReconciler` + `SustainingVoiceLedger`: computes exact diff between active sustaining voices and `nextPlan` at `swapSongSec` (`keep` vs. `fadeOut` vs. `cancelFrom`), guaranteeing zero double-triggers and zero stuck voices.
  - `LookaheadWindowPolicy`: collects rate-scaled, humanized, hairpin-shaped `ScheduledNoteCommand[]` monotonically within `[cursor, min(horizon, loopEnd, swapSongSec))`.
- **Strategy (`VoiceRendererPort` & `ClockPort`):**
  - `HybridSampleVoiceAdapter` vs. `SynthFallbackVoiceAdapter` behind the 4-method `VoiceRendererPort`.
  - `AudioContextClockAdapter` vs. `PerformanceClockAdapter` behind the 3-method `ClockPort`.
- **Command + Effect Outbox (`PlaybackCommand` / `PlaybackEffect`):** Decouples pure deterministic state transitions inside `PlaybackSession` from side-effectful Web Audio / `rAF` / `fetch` execution in `WebAudioPlayer`.
- **Factory (`createWebAudioPlayer(config)`):** Single composition root in `web/src/playback/index.ts` that resolves browser config (`?audio=synth`, `./audio`), wires concrete adapters to `PlaybackSession`, and returns the narrow `PlaybackPort` facade.
