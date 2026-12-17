# 05a. TRD II — Domain & Essential Complexity Design (`playback`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `playback`  
> **Owner:** `tech-lead-domain` (`playback`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`, `state_diagram_needed: true`), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not active)  
> **Exclusive Write Scope:** `web/src/playback/**`, `web/public/audio/**`, `scripts/build-piano-samples.mjs`  
> **Read-Only Contract Dependencies:** `web/src/contracts/playback.ts`, `web/src/contracts/score.ts` (frozen in `04a-trd-i-c4.md` §5.4)  
> **Linked Acceptance Criteria:** `AC-1`, `AC-2`, `AC-6`, `AC-10` (consumer), `AC-11` (owner), `AC-14`, `AC-15`, `AC-16`

---

## 1. First-Principles Domain Invariants

The `playback` domain transforms an immutable, gapless `PlaybackPlan` (compiled purely by `score-core`) into click-free acoustic piano audio (with deterministic headless-CI synth fallback) and `60fps` synchronized `PlayheadFrame` telemetry—**without ever walking the musical AST, crossing the JS↔WASM boundary, or making external network requests**.

### 1.1 Pure Reducer State Machine (`state_diagram_needed: true`)

Every stateful decision in `playback` is governed by a pure, deterministic reducer on the `PlaybackSession` Aggregate Root:

$$\text{State}_t \times \text{Command} \longrightarrow (\text{State}_{t+1}, \text{Effect}[]) \cup \text{PlaybackDomainError}$$

![Playback Domain Pure Reducer State Machine](../../diagrams/05a-playback-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-playback-state.excalidraw](../../diagrams/05a-playback-state.excalidraw)*

#### State Space Definition (`PlaybackState`)
- **`transport`**: `"stopped" | "starting" | "playing" | "paused" | "disposed"`
  *(Public `PlaybackPort.getTransportState()` projects `"starting"` and `"disposed"` cleanly to `"stopped"` so the frozen `TransportState = "stopped" | "playing" | "paused"` contract in `web/src/contracts/playback.ts` is preserved verbatim.)*
- **`backend`**: `"idle" | "loading" | "piano" | "synth-fallback"` (exact `AudioBackendMode`).
- **`clock`**: `"unprobed" | "audio-context" | "performance"`.
- **`plan`**: `ValidatedPlaybackPlan | null`.
- **`cursor`**: `PlayheadCursor` (`pausedSec`, `pendingStartSec`, `anchorSongSec`, `anchorClockSec`, `nextScheduleIndex`, `lastPlayheadIndex`).
- **`playGeneration`**: strictly monotonic integer (`>= 0`) acting as a race-condition cancellation token for asynchronous cold-boot sample decoding and clock probing.

#### Formal Transition & Guard Table (`SD-1` – `SD-3`)

| Current State | Command | Guard / Precondition | Next State | Emitted `Effect[]` / Result |
| :--- | :--- | :--- | :--- | :--- |
| Any `!= disposed` | `UnlockSync` | — | Unchanged | `[UnlockAudioContextSync]` (synchronous inside user-gesture stack) |
| Any `!= disposed` | `LoadPlan(raw)` | `ValidatedPlaybackPlan.fromDTO(raw)` succeeds | `transport: stopped`, `plan: valid`, `pausedSec: 0`, `playGen++` | `[StopLoops, SilenceVoices(0.015)]` (if previously active) |
| Any `!= disposed` | `LoadPlan(raw)` | Validation fails | **Unchanged** (zero mutation) | `ErrInvalidPlaybackPlan` |
| `stopped` / `paused` | `RequestPlay(fromSec?)` | `plan == null \|\| plan.isEmpty()` | `stopped` | `[EmitEnded]` |
| `stopped` / `paused` | `RequestPlay(fromSec?)` | Cold (`backend == idle \|\| clock == unprobed`) | `transport: starting`, `backend: forceSynth ? synth-fallback : loading`, `playGen = g+1` | `[EmitBackendChange(...), PrepareBackendAndClock(g+1, requiredZones, forceSynth)]` |
| `stopped` / `paused` | `RequestPlay(fromSec?)` | Warm (`backend ∈ {piano, synth-fallback} && clock != unprobed`) | `transport: playing`, anchored at `startSec` | `[StartLookahead(25), StartPlayheadLoop, ScheduleWindowNow, EmitPlayheadFrame]` (`< 50ms`) |
| `starting` | `BackendAndClockReady(g, b, c, now)` | `g === state.playGeneration` | `transport: playing`, `backend: b`, `clock: c` | `[EmitBackendChange(b), StartLookahead(25), StartPlayheadLoop, ScheduleWindowNow, EmitPlayheadFrame, IdlePrefetchRemainingZones?]` |
| `starting` | `BackendAndClockReady(g, ...)` | `g !== state.playGeneration` (stale async completion) | **Unchanged** (no-op) | `[]` (prevents ghost playback after `Stop`/`Pause`/`LoadPlan`) |
| `starting` | `Pause` | — | `transport: paused`, `pausedSec: pendingStartSec`, `playGen++` | `[StopLoops]` |
| `starting` | `Stop` | — | `transport: stopped`, `pausedSec: 0`, `playGen++` | `[StopLoops]` |
| `playing` | `LookaheadTick(clockNow)` | `plan != null` | `playing` (`nextScheduleIndex` advances) | `[ScheduleVoice(ev, audioStartSec, durSec)...]` for each non-rest `ev` in `[horizon, songTime + 0.100)` |
| `playing` | `PlayheadTick(clockNow)` | `songTime < plan.totalDurationSec` | `playing` (`lastPlayheadIndex` updated) | `[EmitPlayheadFrame(frame)]` |
| `playing` | `PlayheadTick(clockNow)` | `songTime >= plan.totalDurationSec` | `transport: stopped`, `pausedSec: 0`, `playGen++` | `[StopLoops, EmitEnded]` |
| `playing` | `Pause(clockNow)` | — | `transport: paused`, `pausedSec: clamp(songTime)`, `playGen++` | `[StopLoops, SilenceVoices(0.015)]` |
| `playing` / `paused` | `Stop` | — | `transport: stopped`, `pausedSec: 0`, `playGen++` | `[StopLoops, SilenceVoices(0.015)]` (retains decoded buffers for warm restart) |
| Any `!= disposed` | `Dispose` | — | `transport: disposed`, `playGen++` | `[StopLoops, SilenceVoices(0.015), ClearSubscribers, DisposeSampleCache, CloseAudioSession]` |
| `disposed` | Any except `Dispose` | — | `disposed` | `ErrPlaybackDisposed` (`Dispose` is idempotent no-op) |

### 1.2 Irreducible Domain Invariants (`INV-1` – `INV-9`)

1. **`INV-1` (Gapless Monotonic Plan Validity):** `ValidatedPlaybackPlan` rejects any `PlaybackPlan` whose `totalDurationSec` is non-finite or `< 0`, whose `tempoBpm` is outside `[40..240]`, whose events have `durationSec <= 0` or negative/non-monotonic `startSec`, whose adjacent events break gapless continuity (`|(ev[i].startSec + ev[i].durationSec) - ev[i+1].startSec| > 1e-6`), or whose note/rest invariants fail (`isRest => midiPitch === -1 && velocity === 0`; `!isRest => midiPitch ∈ [0..127] && velocity ∈ [1..127]`).
2. **`INV-2` (Race-Free Async Cold Start via `playGeneration`):** Because sample decoding and clock probing are asynchronous (`~45–150ms`), every `RequestPlay`, `Pause`, `Stop`, `LoadPlan`, and `Dispose` increments `playGeneration`. A `BackendAndClockReady(gen, ...)` completion with `gen !== playGeneration` is dropped deterministically, guaranteeing zero "ghost playback" if the user presses `Esc` or edits mid-load.
3. **`INV-3` (Exactly-Once Monotonic Lookahead Scheduling):** For any active playback segment, the pure lookahead policy schedules notes in `[anchorSongSec, songTimeSec + 0.100)` on a `25ms` cadence (`lookaheadSec = 0.100`, `intervalMs = 25`), advancing `nextScheduleIndex` monotonically so every non-rest `TimedEvent` fires **at most once** and rests emit **zero** audio voices while advancing playhead time smoothly. Scheduled `audioStartSec = max(clockNowSec, anchorClockSec + (ev.startSec - anchorSongSec))`.
4. **`INV-4` (`O(1)` Amortized Playhead Frame Resolution & `0`-WASM Hot Path):** `ValidatedPlaybackPlan.resolveFrameAt(songTimeSec, hintIndex)` checks `hintIndex` and `hintIndex + 1` first (`O(1)` on `99%+` of `60fps` frames) and falls back to binary search (`O(log N)` for seeks or 300+ measure scores), returning `progressInEvent = clamp((songTimeSec - ev.startSec) / ev.durationSec, 0, 1)`. Zero WASM, `ScoreCorePort`, or DOM layout calls execute on `rAF` or `25ms` scheduler ticks.
5. **`INV-5` (13-Zone Minor-Third Pitch Mapping & Exact Equal-Temperament Rate):** Canonical piano sample zones are fixed at `PITCH_ZONES = [48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84]` (`C3, Eb3, Gb3, A3, C4, Eb4, Gb4, A4, C5, Eb5, Gb5, A5, C6`). Every MIDI pitch `m ∈ [48..96]` maps to the unique nearest `rootMidi` minimizing `|m - rootMidi|` (tie-breaking downward to lower `rootMidi`), with exact rate `playbackRate = Math.pow(2, (m - rootMidi) / 12)`. Priority decode computes the exact deduplicated subset of zones required by `plan.events` (e.g., *Happy Birthday* requires only `5` of `13` zones: `66, 69, 72, 75, 78`).
6. **`INV-6` (Deterministic Decode-Time Silence Trimming):** Pure PCM scan `computeLeadingSilenceTrim(pcm, sampleRate, thresholdDb = -54, maxTrimMs = 45)` locates the first sample where `|pcm[i]| >= 10^(-54/20)` (`~0.001995`), clamped to `[0, floor(sampleRate * 0.045)]`, stripping ~20–26ms MP3 encoder priming padding once at decode time and applying a `2ms` linear fade-in ramp when `trimSamples > 0` to eliminate zero-crossing clicks.
7. **`INV-7` (Single-Gesture Unlock & Deterministic Fallback Policy):** `unlock()` runs synchronously inside the DOM gesture callstack. On cold `play()`, `BackendSelectionPolicy` chooses `"synth-fallback"` immediately with `0` fetches when `forceSynth === true` (`?audio=synth`) or `AudioContext` is absent; otherwise priority-decodes required zones within `decodeTimeoutMs = 250ms`, degrading cleanly to `"synth-fallback"` on fetch/decode failure or timeout. Clock selection probes `AudioContext.currentTime` advancement (`probeMs = 100ms`): advancing selects `AudioContextClock`; stalled (Linux Headless Chromium without audio sink) selects `PerformanceClock` (`performance.now() / 1000`).
8. **`INV-8` (Plan Replacement Invalidates Stale Playhead):** Calling `loadPlan(newPlan)` while `starting`, `playing`, or `paused` atomically stops loops, fades out voices (`15ms`), resets `pausedSec = 0`, and transitions to `stopped` before installing `newPlan`.
9. **`INV-9` (Click-Free Release & Polyphonic Headroom):** Every scheduled voice (piano sample or synth oscillator) applies a mandatory `15ms` (`0.015s`) release fade-out on natural note-end, `pause()`, and `stop()`, routed through a master gain stage (`0.85`) preventing digital clipping on rapid repeated notes (e.g., *Happy Birthday* `G4(1/8), G4(1/8)`).

### 1.3 Typed Domain Error Taxonomy (`web/src/playback/core/errors.ts`)

| Error Code | Trigger Condition | State Mutation Guarantee |
| :--- | :--- | :--- |
| `ErrInvalidPlaybackPlan` | Non-monotonic `startSec`, gap `> 1e-6s`, `durationSec <= 0`, invalid `tempoBpm`, or rest/note invariant mismatch | **Zero mutation**; prior loaded plan and state remain intact |
| `ErrPlaybackDisposed` | Calling `loadPlan`, `play`, `pause`, `stop`, or `unlock` after `dispose()` | Terminal `disposed` state unchanged |
| `ErrInvalidSeekTime` | Passing `NaN` or `±Infinity` to `play(fromSec)` | State unchanged |
| `ErrInvalidPitchZone` | Mapping a non-integer or out-of-MIDI-bounds (`< 0` or `> 127`) pitch | Pure throw/error return |

---

## 2. Essential Complexity (Pure Domain Core)

All pure business logic lives exclusively under `web/src/playback/core/` with **zero imports** of Web Audio APIs (`AudioContext`, `AudioBuffer`, `GainNode`), DOM (`window`, `document`), timers (`setInterval`, `requestAnimationFrame`), `fetch`, `performance`, `ScoreDTO`, `pkg/core`, or `web/src/engraver`.

### Pure Core Module Layout (`web/src/playback/core/`)

| Module | Primary Types & Behavioral Responsibilities | Zero-I/O Guarantee |
| :--- | :--- | :--- |
| `errors.ts` | `PlaybackErrorCode`, `PlaybackDomainError` class with structured context (`code`, `message`, `details`). | Pure TypeScript only |
| `pitchZones.ts` | `PitchZone` Value Object & `PitchZoneCatalog` (13 canonical zones `48..84`): `mapMidi(midi): PitchZoneMapping`, `requiredZonesFor(events): readonly PitchZoneId[]`, `remainingZones(decoded): readonly PitchZoneId[]`, `assetPath(baseUrl): string`. | Pure math (`Math.pow`, `Math.abs`) |
| `validatedPlan.ts` | `ValidatedPlaybackPlan` Value Object: `static fromDTO(plan)` (full `INV-1` verification), `isEmpty()`, `resolveFrameAt(songTimeSec, hintIndex)`, `findScheduleStartIndex(fromSec)`, `requiredZoneIds()`, `clampTime(sec)`. | Pure array/binary-search logic |
| `silenceTrim.ts` | `TrimWindow` Value Object & `computeLeadingSilenceTrim(samples, sampleRate, cfg)`: exact `-54 dBFS` threshold scan, `maxTrimMs` cap, `2ms` ramp-in sample count, pure `applyTrimAndRamp(source, window): Float32Array`. | Pure typed-array DSP |
| `policies.ts` | `BackendSelectionPolicy` (`resolveInitialBackend`, `resolveClockKind`) & `LookaheadWindowPolicy` (`collectDueNotes(plan, cursor, clockNowSec)` returning `{ commands, nextIndex }`). | Pure Strategy / Specification |
| `commands.ts` | Discriminated union `PlaybackCommand`: `UnlockSync`, `LoadPlan`, `RequestPlay`, `BackendAndClockReady`, `LookaheadTick`, `PlayheadTick`, `Pause`, `Stop`, `Dispose`. | Pure immutable values |
| `effects.ts` | Discriminated union `PlaybackEffect`: `UnlockAudioContextSync`, `PrepareBackendAndClock`, `StartLookahead`, `StartPlayheadLoop`, `StopLoops`, `ScheduleVoice`, `SilenceVoices`, `EmitPlayheadFrame`, `EmitEnded`, `EmitBackendChange`, `IdlePrefetchZones`, `ClearSubscribers`, `DisposeSampleCache`, `CloseAudioSession`. | Pure immutable values |
| `session.ts` | `PlaybackSession` Aggregate Root: encapsulates `PlaybackState`, `PlayheadCursor` Value Object, `playGeneration`, and pure `dispatch(cmd): SessionTransitionResult`. Exposes read-only getters (`transportState`, `backendMode`, `clockKind`, `pausedSec`, `loadedRevision`). | 100% pure reducer |

**Static Purity Verification Gate:** `web/src/playback/core/__tests__/purity.test.ts` scans all `.ts` source files under `web/src/playback/core/` (excluding `__tests__`) and fails if any file references `window`, `document`, `AudioContext`, `webkitAudioContext`, `fetch(`, `requestAnimationFrame`, `setInterval`, `performance`, `__jiwaCore`, `engraver`, or `ScoreDTO`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser APIs, Web Audio DSP graph construction, asset fetching/decoding, timer scheduling, and offline sample generation are strictly isolated outside `web/src/playback/core/`:

### 3.1 Browser Runtime Adapters (`web/src/playback/adapters/`)

| Adapter File | Implements Port | Responsibilities & Edge-Case Handling |
| :--- | :--- | :--- |
| `webAudioSession.ts` | `AudioSessionPort` | Lazily instantiates `AudioContext` (with safe fallback when `typeof AudioContext === "undefined"`). `unlockSync()` invokes `ctx.resume()` **synchronously** inside the user gesture callstack. `probeClockAdvance(100)` reads `ctx.currentTime`, waits `100ms`, and returns `true` iff `delta > 0.005s` (detecting headless Chromium stalled audio sinks). `close()` cleanly closes context once. |
| `clocks.ts` | `ClockPort` | `AudioContextClockAdapter` reads `session.getCurrentTimeSec()`; `PerformanceClockAdapter` reads `performance.now() / 1000`. Both expose identical monotonic seconds so `PlaybackSession` and `WebAudioPlayer` are clock-agnostic. |
| `sampleLoader.ts` | `SampleLoaderPort` | Fetches local static MP3 assets from `${audioBaseUrl}/piano-<midi>-<name>.mp3` (`0` external CDN URLs). Decodes `requiredZones` concurrently via `Promise.all` raced against `decodeTimeoutMs` (`250ms`). On each decoded `AudioBuffer`, calls pure `computeLeadingSilenceTrim()` + `applyTrimAndRamp()` to produce a tightly aligned cached `AudioBuffer`. Supports non-blocking idle prefetch of remaining zones after playback starts. |
| `pianoSamplerVoice.ts` | `VoiceRendererPort` | Renders notes via `AudioBufferSourceNode` connected to a per-voice `GainNode` → master `GainNode(0.85)` → `ctx.destination`. Applies `source.playbackRate.setValueAtTime(cmd.playbackRate, cmd.audioStartSec)`, velocity gain `(cmd.velocity / 127) * 0.9`, natural note-end `15ms` release ramp (`linearRampToValueAtTime(0.0001, endSec + 0.015)`), and tracks active voices in a `Set` cleared via `onended`. `stopAll(fadeOutSec)` ramps every active voice to `0.0001` over `15ms` and stops sources cleanly. |
| `synthFallbackVoice.ts` | `VoiceRendererPort` | Deterministic 2-oscillator piano-voiced Web Audio fallback: `triangle` fundamental (`freq = 440 * 2^((midi-69)/12)`) + `sine` overtone (`+3 cents` detune, `0.35` gain) → low-pass `BiquadFilterNode` (`cutoff = min(8000, freq * 5)`, `Q = 1.2`) → ADSR `GainNode` (`attack: 5ms`, `decay: 350ms`, `sustain: 0.28`, `release: 15ms`) → master `GainNode(0.75)`. When no `AudioContext` exists or audio sink is completely disabled in headless CI, `scheduleNote` and `stopAll` degrade to safe no-ops while `PerformanceClock` continues driving `60fps` `PlayheadFrame` emissions. |
| `frameScheduler.ts` | `FrameSchedulerPort` | Manages `setInterval(onTick, 25)` for lookahead audio scheduling and `requestAnimationFrame` for `60fps` playhead telemetry. Guarantees idempotent `stopLookahead()` / `stopPlayheadLoop()` with zero dangling timers after `pause`/`stop`/`dispose`. |
| `webAudioPlayer.ts` *(parent dir)* | `PlaybackPort` (frozen cross-domain facade) | Thin effect-interpreter shell (`web/src/playback/webAudioPlayer.ts`) delegating 100% of state transitions to `PlaybackSession`, executing `PlaybackEffect[]` against the injected internal ports, managing `Set` subscriber registries (`onPlayhead`, `onEnded`, `onBackendChange`) with safe unsubscribe functions, and exported via `createWebAudioPlayer(config)`. |

### 3.2 Zero-CDN Local Piano Sample Asset Pipeline (`scripts/build-piano-samples.mjs` + `web/public/audio/`)

- **13 Canonical Mono MP3 Files (`web/public/audio/`):**
  `piano-48-c3.mp3`, `piano-51-eb3.mp3`, `piano-54-gb3.mp3`, `piano-57-a3.mp3`, `piano-60-c4.mp3`, `piano-63-eb4.mp3`, `piano-66-gb4.mp3`, `piano-69-a4.mp3`, `piano-72-c5.mp3`, `piano-75-eb5.mp3`, `piano-78-gb5.mp3`, `piano-81-a5.mp3`, `piano-84-c6.mp3`.
- **Encoding Spec:** Mono (`-ac 1`), `44100 Hz` (`-ar 44100`), `96 kbps` CBR (`-b:a 96k`), duration `~1.8s` per sample (`~22 KB` each × `13` = **`~285 KB` total**, comfortably below the **`<= 400 KB`** hard ceiling).
- **Deterministic Offline Build Script (`scripts/build-piano-samples.mjs`):**
  - Default mode (`node scripts/build-piano-samples.mjs`): Synthesizes 13 deterministic acoustic-piano-modeled WAV masters (stiff-string inharmonic partials `f_n = n * f_0 * sqrt(1 + B * n^2)`, hammer-strike attack transient, dual-stage exponential string decay, soundboard resonance filter) in pure Node.js (zero external network fetches, 100% CC0 authored in-repo) and transcodes to CBR MP3 via local `ffmpeg`.
  - Optional external-source mode (`--source-dir <wav-dir>`): Transcodes locally supplied CC0/CC-BY acoustic piano WAVs (e.g., Salamander Grand Piano / University of Iowa MIS) through the identical `ffmpeg` normalization/fade pipeline.
  - Verification mode (`--verify`): Checks all 13 MP3 files exist, validates `web/public/audio/manifest.json` SHA-256 checksums, verifies total byte size **`<= 409,600` bytes (`400 KB`)**, and verifies `web/public/audio/LICENSE.txt` is present.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Frozen Cross-Domain Facade Contract (`web/src/contracts/playback.ts` — Read-Only Import)

`WebAudioPlayer` implements `PlaybackPort` verbatim as frozen in `04a-trd-i-c4.md` §5.4 (`unlock`, `loadPlan`, `play`, `pause`, `stop`, `getBackendMode`, `getTransportState`, `onPlayhead`, `onEnded`, `onBackendChange`, `dispose`). `playback` NEVER modifies `web/src/contracts/playback.ts`.

### 4.2 Segregated Consumer-Owned Internal Domain Ports (`web/src/playback/ports/`)

Every internal domain port is owned by `playback` (`DIP`) and strictly capped at **`<= 4` methods** (`ISP`):

```ts
// web/src/playback/ports/clock.ts (3 methods)
export type ClockKind = "audio-context" | "performance";

export interface ClockPort {
  nowSec(): number;
  isRunning(): boolean;
  kind(): ClockKind;
}
```

```ts
// web/src/playback/ports/voiceRenderer.ts (3 methods)
export interface ScheduledNoteCommand {
  readonly eventId: string;
  readonly midiPitch: number;       // 48..96 (general 0..127)
  readonly rootMidi: number;        // Nearest canonical zone (48..84)
  readonly playbackRate: number;    // 2^((midiPitch - rootMidi) / 12)
  readonly velocity: number;        // 1..127
  readonly audioStartSec: number;   // Target AudioContext timeline timestamp
  readonly durationSec: number;     // Note duration before 15ms release fade
}

export interface VoiceRendererPort {
  scheduleNote(cmd: ScheduledNoteCommand): void;
  stopAll(fadeOutSec: number): void;
  mode(): "piano" | "synth-fallback";
}
```

```ts
// web/src/playback/ports/sampleLoader.ts (3 methods)
export type PitchZoneId = 48 | 51 | 54 | 57 | 60 | 63 | 66 | 69 | 72 | 75 | 78 | 81 | 84;

export interface DecodedZoneBuffer {
  readonly zoneId: PitchZoneId;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly trimmedLeadingSamples: number;
  readonly audioBuffer: AudioBuffer; // Opaque handle consumed strictly by PianoSamplerVoiceAdapter
}

export type SampleDecodeResult =
  | { readonly ok: true; readonly decodedCount: number; readonly elapsedMs: number }
  | { readonly ok: false; readonly reason: "timeout" | "fetch-error" | "decode-error" | "no-context"; readonly detail: string };

export interface SampleLoaderPort {
  ensureZonesDecoded(zoneIds: readonly PitchZoneId[], timeoutMs: number): Promise<SampleDecodeResult>;
  getDecodedBuffer(zoneId: PitchZoneId): DecodedZoneBuffer | undefined;
  dispose(): void;
}
```

```ts
// web/src/playback/ports/frameScheduler.ts (4 methods)
export interface FrameSchedulerPort {
  startLookahead(intervalMs: number, onTick: () => void): void;
  stopLookahead(): void;
  startPlayheadLoop(onFrame: () => void): void;
  stopPlayheadLoop(): void;
}
```

```ts
// web/src/playback/ports/audioSession.ts (4 methods)
export type AudioUnlockStatus = "running" | "resuming" | "unavailable";

export interface AudioSessionPort {
  unlockSync(): AudioUnlockStatus;
  probeClockAdvance(probeMs: number): Promise<boolean>;
  getCurrentTimeSec(): number;
  close(): Promise<void>;
}
```

```ts
// web/src/playback/ports/logger.ts (2 methods — optional structured telemetry sink)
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
  readonly audioBaseUrl: string;          // Default: "./audio" (local static assets only)
  readonly forceSynth: boolean;           // Default: read from URLSearchParams("?audio=synth") at composition root
  readonly decodeTimeoutMs: number;       // Default: 250 (hard cold-start budget < 300ms)
  readonly clockProbeMs: number;          // Default: 100 (stalled-clock detection for headless CI)
  readonly lookaheadIntervalMs: number;   // Default: 25
  readonly lookaheadWindowSec: number;    // Default: 0.100
  readonly releaseFadeSec: number;        // Default: 0.015 (15ms click-free fade-out)
  readonly silenceThresholdDb: number;    // Default: -54
  readonly maxLeadingTrimMs: number;      // Default: 45
  readonly logger?: PlaybackLoggerPort;
}
```

```json
// web/public/audio/manifest.json
{
  "schemaVersion": "1.0",
  "license": "CC0-1.0",
  "encoding": { "format": "mp3", "channels": 1, "sampleRate": 44100, "bitrateKbps": 96 },
  "totalBytes": 286720,
  "maxBudgetBytes": 409600,
  "zones": [
    { "zoneId": 48, "note": "C3", "file": "piano-48-c3.mp3", "bytes": 22050, "sha256": "<hex>" }
  ]
}
```

### 4.4 SOLID Compliance Audit

| Principle | Enforcement in `playback` |
| :--- | :--- |
| **SRP** | Pure reducer (`PlaybackSession`), plan validation/indexing (`ValidatedPlaybackPlan`), pitch mapping (`PitchZoneCatalog`), DSP silence trim (`silenceTrim`), sample loading, voice synthesis, clock reading, and timer scheduling are isolated in distinct single-purpose modules. |
| **OCP** | Adding a new instrument sampler (e.g., Epic 2 SATB choir/strings) or alternative clock requires implementing `VoiceRendererPort` or `ClockPort` without modifying `PlaybackSession` or `LookaheadWindowPolicy`. |
| **LSP** | `PianoSamplerVoiceAdapter` and `SynthFallbackVoiceAdapter` are 100% substitutable behind `VoiceRendererPort`; `AudioContextClockAdapter` and `PerformanceClockAdapter` are 100% substitutable behind `ClockPort`. |
| **ISP** | Every internal port (`ClockPort`: 3, `VoiceRendererPort`: 3, `SampleLoaderPort`: 3, `FrameSchedulerPort`: 4, `AudioSessionPort`: 4, `PlaybackLoggerPort`: 2) has `<= 4` methods. |
| **DIP** | `web/src/playback/core/` and `web/src/playback/webAudioPlayer.ts` depend strictly on `web/src/playback/ports/*` abstractions; concrete Web Audio / DOM adapters under `web/src/playback/adapters/` depend inward on ports. |

---

## 5. 12-Factor App / Agent Compliance

| Factor | `playback` Domain Implementation |
| :--- | :--- |
| **I & II (Codebase & Dependencies)** | Zero third-party runtime audio libraries (pure browser Web Audio API + TypeScript stdlib). Asset generator uses local `ffmpeg` + Node.js stdlib only; `web/package-lock.json` remains clean. |
| **III (Config)** | All runtime knobs (`forceSynth`, `audioBaseUrl`, `decodeTimeoutMs`, `clockProbeMs`, `lookaheadWindowSec`, `releaseFadeSec`) injected via `PlaybackConfig` at `createWebAudioPlayer(config)` composition root. Zero hardcoded origin URLs or magic globals inside `core/`. |
| **IV & V (Backing Services & Offline Static Assets)** | **Zero external runtime network calls.** All 13 piano MP3 files are versioned static assets under `web/public/audio/` (`<= 400 KB`), served from the same origin as the SPA and verified under Playwright offline route-abort tests (`AC-11`, `AC-15`). |
| **VI (Stateless Core & Ephemeral Runtime)** | Pure core (`PlaybackSession.dispatch`, `ValidatedPlaybackPlan`, `LookaheadWindowPolicy`) has zero global mutable state. Each `WebAudioPlayer` instance owns its isolated `PlaybackSession` and adapter handles. |
| **IX (Disposability & Fast Shutdown)** | `stop()` and `pause()` silence every active voice smoothly within `15ms` (`0` clicks/pops) and cancel `setInterval`/`rAF` immediately. `dispose()` is idempotent, clears all listener `Set`s, releases decoded `AudioBuffer` references, and closes `AudioContext` cleanly (verified under 1,000 create/play/stop/dispose leak cycles). |
| **X (Dev/Prod/CI Parity)** | Linux Headless Chromium without an audio sink is treated as a first-class execution path via automatic stalled-clock detection (`AudioContextClock` → `PerformanceClock`) + `SynthFallback`, ensuring Playwright E2E playhead assertions (`±50ms`, line-wrap handling) run deterministically with zero mocks injected into production logic. |
| **XI (Structured Logs)** | Optional `PlaybackLoggerPort` emits structured JSON-ready events (`playback.cold_boot`, `playback.fallback_engaged`, `playback.clock_selected`, `playback.plan_rejected`) with zero noisy `console.log` spam during `60fps` frames. |
| **12-Factor Agent Determinism** | Because `PlaybackSession` emits pure `PlaybackEffect[]` against injected `ClockPort` and `FrameSchedulerPort`, every timing scenario (including `5/10`, `8/10`, `40–240 BPM`, *Happy Birthday* `12.50s` pickup timeline, stalled clock, and mid-load `Esc` cancellation) executes deterministically in Vitest in `< 10ms` without wall-clock sleeps. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in `web/src/playback/core/` encapsulates domain invariants and rich behavior—**zero anemic `0`-method structs** exist in the domain core:

- **Aggregate Root (`PlaybackSession`):** Owns the coupled `(transport, backend, clock, plan, cursor, playGeneration)` state and enforces all transactional invariants (`INV-1` – `INV-9`). All external operations (`unlock`, `loadPlan`, `play`, `pause`, `stop`, `lookaheadTick`, `playheadTick`, `dispose`) flow strictly through `session.dispatch(cmd)`, preventing adapters or UI code from mutating `pausedSec`, `backendMode`, or `nextScheduleIndex` directly.
- **Value Objects (`ValidatedPlaybackPlan`, `PitchZone`, `PitchZoneCatalog`, `PlayheadCursor`, `TrimWindow`):**
  - `ValidatedPlaybackPlan`: self-validating factory `fromDTO(dto)`, `resolveFrameAt(songTimeSec, hintIndex)`, `findScheduleStartIndex(fromSec)`, `requiredZoneIds()`, `isEmpty()`, `clampTime(sec)`.
  - `PitchZone` / `PitchZoneCatalog`: `mapMidi(midi)` returning `{ zoneId, rootMidi, playbackRate }`, `requiredZonesFor(events)`, `remainingZones(decodedIds)`, `assetUrl(baseUrl)`.
  - `PlayheadCursor`: immutable cursor with `anchorAt(songTimeSec, clockNowSec, startIndex)`, `songTimeAt(clockNowSec)`, `advanceScheduleIndex(nextIndex)`, `advancePlayheadIndex(nextIndex)`, `freezeAt(sec)`, `reset()`.
  - `TrimWindow`: self-validating PCM trim specification with `applyToChannel(pcm: Float32Array): Float32Array` and `trimmedDurationSec()`.
- **Strategy (`VoiceRendererPort` & `ClockPort`):**
  - `PianoSamplerVoiceAdapter` vs. `SynthFallbackVoiceAdapter` encapsulate interchangeable Web Audio synthesis algorithms behind the 3-method `VoiceRendererPort`.
  - `AudioContextClockAdapter` vs. `PerformanceClockAdapter` encapsulate interchangeable monotonic time sources behind the 3-method `ClockPort`.
- **Policy / Specification (`BackendSelectionPolicy` & `LookaheadWindowPolicy`):**
  - `BackendSelectionPolicy`: encapsulates `shouldBypassSampleFetch(cfg, audioStatus)`, `resolveBackendAfterDecode(decodeResult)`, and `resolveClockAfterProbe(clockAdvances)`.
  - `LookaheadWindowPolicy`: encapsulates `collectDueNotes(plan, cursor, clockNowSec, catalog)` returning exact `ScheduledNoteCommand[]` and updated `nextScheduleIndex`.
- **Command + Effect Outbox (`PlaybackCommand` / `PlaybackEffect`):** Decouples pure domain state transitions in `PlaybackSession` from side-effectful Web Audio / `rAF` / `fetch` execution in `WebAudioPlayer`, enabling 100% deterministic reducer testing without mocking browser globals.
- **Factory (`createWebAudioPlayer(config)`):** Single composition root in `web/src/playback/index.ts` that resolves default browser configuration (`?audio=synth`, `./audio`), wires concrete adapters to `PlaybackSession`, and returns a narrow `PlaybackPort` facade.
