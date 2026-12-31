# 05a. TRD II — Domain & Essential Complexity Design (`web-studio-sampler-reverb`)

> **Epic:** `studio-sampler-and-hall-reverb` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-studio-sampler-reverb` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:natural-sampled-orchestral-and-choir-playback`), `02b-epic-prd.md` (`approved_by: goal-charter:natural-sampled-orchestral-and-choir-playback`), `04a-trd-i-c4.md` (`approved_by: goal-charter:natural-sampled-orchestral-and-choir-playback`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`web-studio-sampler-reverb`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-web-studio-sampler-reverb-state.excalidraw](../../diagrams/05a-web-studio-sampler-reverb-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_playback` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `web/src/contracts/**`, `web/src/playback/core/session.ts`, or `pkg/core/**`)  
> **Exclusive Write Scope:** `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/core/studioExpression.ts`, `web/src/playback/adapters/studioSampleLoader.ts`, `web/src/playback/adapters/studioSampleVoice.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/index.ts`, `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/core/session.ts`, `web/src/playback/core/studioBankCatalog.ts`, `web/src/playback/core/silenceTrim.ts`, `web/src/playback/core/timbrePresets.ts`, `web/public/audio/**`, `web/src/editor/**`, `web/e2e/**`, `scripts/build-audio-pack.mjs`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

`jiwa` already bundles a CC0-1.0 studio sample bank and stereo concert-hall impulse response, yet live playback still renders orchestral parts with dry two-oscillator synthesis. This domain design separates pure studio expression math, fallback hall impulse synthesis, and quality-mode state transitions into `web/src/playback/core/studioExpression.ts` while isolating network fetching, decoding, six-family voice scheduling, and `ConvolverNode` routing behind segregated `<= 4`-method ports in `web/src/playback/adapters/`. Playback starts in zero milliseconds via instant fallback with zero cold-boot studio fetches, keeps `web/src/playback/core/session.ts` untouched, and advances `./scripts/goal-natural-playback-oracle.sh` from `3/6` to `4/6`.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Domain Core** | `web/src/playback/core/studioExpression.ts` (`<= 320` LOC, zero browser/Web Audio tokens, Epic 3 reuse seam) |
| **Pure Reducer (`SD-1`)** | `StudioQualityMachine`: monotonic `prefetchGen`, `forceSynth` lock, stale-IR rejection, terminal `disposed` |
| **Lazy Loader (`SD-2`)** | `StudioSampleLoader`: zero ctor I/O, strict `?v=<sha256>`, resampled `< 0.005` loop check, ref-counted dedupe |
| **6-Family Voice (`SD-3B`)** | `StudioSampleVoiceAdapter`: `vocal->choir`..`organ`, velocity LPF warmth, chord-safe legato, 0ms fallback |
| **Hall Reverb (`SD-3A`)** | `WebAudioPartMixBusAdapter`: lazy shared stereo `ConvolverNode`, Mulberry32 fallback IR, 15ms IR swap ramp |
| **SOLID & Oracle Gate** | `ISP <= 4` ports, backwards-compatible `WebAudioPlayerDeps`, `typecheck` + `test` + `4/6` (`66.67%`) oracle |

---

## Worked Example (Non-Blocking Studio Promotion & Clean Downgrade)

Trace a four-part choir plus string quartet score through pure domain objects and Web Audio adapters:

1. **Cold Boot (`fast-offline`, `< 300ms`):** `resolvePlaybackConfig()` returns `qualityMode: "fast-offline"`, `reverbWetGain: 0.30`, `studioManifestFile: "studio-bank.json"`, `studioDecodeTimeoutMs: 4000`. `StudioQualityMachine` starts in `FastOffline` (`gen = 0`), `StudioSampleLoader` starts in `Unloaded` (`0` fetches, `0` `AudioContext` calls), and `WebAudioPartMixBusAdapter` stays in `DryOnly` (`0` convolvers, `0` IR buffers).
2. **Enable Studio Samples & Press Play (`0ms` wait):** Calling `setQualityMode("studio-samples")` dispatches `{ type: "SetQualityMode", mode: "studio-samples" }` into `StudioQualityMachine`, advancing `gen: 0 -> 1`, entering `StudioWarming`, and emitting `SetReverbWetGain(0.30)` + `PrefetchStudioBank(gen=1)`. `await player.play()` resolves immediately without awaiting `studioSampleLoader`: `WebAudioPartMixBusAdapter` lazily allocates `1` shared stereo `ConvolverNode` (`normalize = true` set before `.buffer`) loaded with the deterministic `1.1s` Mulberry32 stereo hall IR (`returnGain` initialized to `0`, then ramped to `0.30`), while `StudioSampleVoiceAdapter` delegates synchronously to `HybridSampleVoiceAdapter`/`SynthFallbackVoiceAdapter`.
3. **Background Decode & Hot Promotion:** `StudioSampleLoader` validates `./audio/studio-bank.json`, parses via `StudioBankCatalog.parse()`, checks every resolved `?v=<sha256>` relative URL before calling `fetchFn`, verifies resampled loop continuity (`< 0.005`) on sustained zones, and validates stereo `channels >= 2` on `studio/ir-concert-hall.wav`. Subsequent notes automatically render in `StudioSampleVoiceAdapter` (`Source -> lowpass BiquadFilter -> GainNode(last)`) with velocity warmth and chord-safe legato crossfades. When `PrefetchCompleted(gen=1, hasIR=true)` arrives, `StudioQualityMachine` verifies `gen === 1 && !disposed`, transitions to `StudioWarm`, and emits `SwapReverbImpulseResponse` (masked with a `15ms` `0.0001 -> 0.30` return-gain micro-ramp).
4. **Mid-Playback Downgrade & Teardown:** Calling `setQualityMode("fast-offline")` increments `gen: 1 -> 2`, ramps hall return to `0`, and rejects any late `gen=1` completion. Pause, seek, or stop unconditionally forwards `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` to `studioVoice`, `hybridVoice`, and `synthVoice` with zero `InvalidStateError` throws; `dispose()` aborts pending fetches, frees the convolver, clears all listeners (`subscriberCount() === 0`), and leaves `activeVoiceCount() === 0`.

---

## 1. First-Principles Domain Invariants

Before binding any Web Audio node or `fetch()` call, `web-studio-sampler-reverb` is governed by three coupled state machines (`SD-1`, `SD-2`, `SD-3`) and five irreducible mathematical invariants:

```text
SD-1 (Pure Reducer):   StudioQualityState x StudioQualityCommand -> (StudioQualityState', readonly StudioQualityEffect[])
SD-2 (Cache Loader):   LoaderState x (Prefetch | Settled | Fault | Dispose) -> LoaderState'
SD-3A (Reverb Bus):    ReverbBusState x (SetWet | SetSend | SetIR | Dispose) -> ReverbBusState'
SD-3B (Voice Slot):    VoiceSlotState x (Schedule | LegatoOverlap | Cancel | Fade | StopAll | OnEnded) -> VoiceSlotState'
```

![Layer-3 Pure Reducer & Runtime State Machines](../../diagrams/05a-web-studio-sampler-reverb-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-web-studio-sampler-reverb-state.excalidraw](../../diagrams/05a-web-studio-sampler-reverb-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Zero Cold-Boot Blocking & `forceSynth` Dominance (`AC-2`, `AC-3`, `AC-10`):**
   - `forceSynth === true` (via `overrides.forceSynth` or `?audio=synth`) is a hard override: `resolvePlaybackConfig` locks `qualityMode` to `"fast-offline"`, and `StudioQualityMachine` rejects `SetQualityMode("studio-samples")` as a no-op with zero effects.
   - `StudioSampleLoader` constructor performs `0` `fetch()` calls and `0` `AudioContext` reads.
   - `WebAudioPlayer.prepareBackendAndClock()` never awaits `studioSampleLoader.prefetchForEvents(...)`; `await player.play()` resolves immediately regardless of studio asset network latency.
2. **Strict Relative `?v=<sha256>` Integrity & Resampled Loop Continuity (`AC-3`, `AC-4`):**
   - Manifest path validation rejects empty strings, schemes (`http:`, `https:`, `data:`, `blob:`), protocol-relative (`//`), root-absolute (`/`), path traversal (`..`), backslashes (`\`), and fragments (`#`) before calling `fetchFn`.
   - Every resolved zone and IR asset URL must pass `isValidRelativeCacheBustedUrl(...)` from `StudioBankCatalog` before invoking `fetchFn`, returning `{ ok: false, reason: "invalid-url", detail }` on failure.
   - For looped zones (`zone.loop === true`), loop boundary indices scale by `scale = decoded.sampleRate / zone.sampleRate` (`scaledStart = Math.round(loopStartSample * scale)`, `scaledEnd = Math.min(ch0.length, Math.round(loopEndSample * scale))`) before calling `verifyLoopContinuity(ch0, scaledStart, scaledEnd, maxLoopDiscontinuity)`. One-shots (`zone.loop === false`) skip loop checks. Stereo IR requires `decoded.numberOfChannels >= 2 && decoded.length > 0`.
3. **Monotonic Generation Fencing & Ref-Counted Dedupe (`AC-4`, `AC-10`):**
   - `StudioQualityMachine` increments `prefetchGen` on every quality transition and on `Dispose`. A `PrefetchCompleted` command promotes the decoded IR **iff** `cmd.generation === state.prefetchGen && state.mode === "studio-samples" && !state.disposed && cmd.hasImpulseResponse`.
   - `StudioSampleLoader` deduplicates concurrent loads for manifest, `(family, zoneId)`, and IR via ref-counted in-flight entries (`{ promise, controller, waiters }`). Caller timeouts decrement `waiters` and invoke `controller.abort()` **only when `waiters === 0`**. After every `await`, `if (this.disposed) return` prevents cache resurrection or unhandled rejections.
4. **Expressive Monotonicity, Chord Preservation & Zero Double-Stop (`AC-5`, `AC-6`, `AC-7`):**
   - `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument`. `vocal` routes to `inputs.vocalInput` (+ optional decoded studio piano layer to `inputs.pianoInput` iff `!cmd.timbre`); `strings`, `brass`, `woodwind`, `piano`, and `organ` route strictly to `inputs.pianoInput` (fallback `mixBus.getMasterNode()`), never `inputs.vocalInput`.
   - Signal graph is strictly `AudioBufferSourceNode -> lowpass BiquadFilterNode -> envelope GainNode -> dest`, with the envelope `GainNode` allocated **last** (`createdGains.at(-1)` invariant).
   - Velocity LPF cutoff is strictly monotonically increasing in `velocity` (`cutoff(v1) < cutoff(v2)` for `0 < v1 < v2 <= 127`), with hairpin ramps when `endVelocity !== velocity`.
   - Legato crossfade on `${cmd.partId}:${cmd.voiceSlot}` triggers **iff** `cmd.audioStartSec > prev.audioStartSec + 1e-4 && cmd.audioStartSec <= prev.noteEndSec + 0.025`, preserving simultaneous chord tones (`|deltaStart| <= 1e-4`). Legato ramps `prev`'s gain over `15–40ms` anchored at `fadeStart = Math.max(now, Math.min(cmd.audioStartSec, prev.noteEndSec))` and **never** calls a second `source.stop()`.
   - Every studio voice shares one idempotent `stopped` boolean guard wrapped in `try/catch` around `stop()` and `disconnect()`, guaranteeing zero `InvalidStateError` throws across repeated `fadeOutVoice`, `cancelVoicesFrom`, `stopAll`, and `onended`.
5. **Lazy Stereo `ConvolverNode`, Loudness Calibration & Headless Parity (`AC-8`, `AC-9`):**
   - Zero `ConvolverNode` or IR buffers are allocated while `wetGain === 0`, `ctx === null`, `ctx.state === "closed"`, or `typeof ctx.createConvolver !== "function"`.
   - Whenever a `ConvolverNode` is created or updated, `convolver.normalize = true` MUST be assigned **strictly before** `convolver.buffer = ...` to prevent `+20 dB` clipping.
   - Newly allocated `reverbReturnGain` MUST initialize to `0` before ramping to `wetGain`. Synchronous decoded IR hot-swaps mask clicks via a `15ms` micro-ramp (`0.0001 -> wetGain`) on `reverbReturnGain` without touching unity dry routing (`1.0`).

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core Module Layout & `purity.test.ts` Compliance

All new pure domain logic lives in **`web/src/playback/core/studioExpression.ts`** (`<= 320` LOC, well below `purity.test.ts`'s `500` LOC ceiling), importing **only** from `../../contracts/playback` and `./studioBankCatalog`. `web/src/playback/core/session.ts` (`493/500` LOC) and `web/src/contracts/playback.ts` remain **100% untouched**.

Forbidden tokens (`window`, `document`, `AudioContext`, `BiquadFilterNode`, `StereoPannerNode`, `DynamicsCompressorNode`, `fetch(`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `performance`, `__jiwaCore`, `engraver`, `editor`, `ScoreDTO`, `Rational`) MUST NOT appear anywhere in `studioExpression.ts` (never name a variable `window` — use `legatoSpan` or `crossfadeSpan`).

### 2.2 Pure Types, Value Objects & Deterministic DSP Formulas (`core/studioExpression.ts`)

#### A. Family Envelopes & Reverb Send Tables (Reused by Live Adapters & Epic 3 Stem Exporter)

| `StudioBankFamily` | `attackMs` | `releaseMs` | `lpfMinHz` | `lpfMaxHz` | `lpfQ` | `reverbSendGain` | `sustainRatio` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`choir`** | `45` | `240` | `1100` | `5800` | `0.75` | `0.42` | `0.88` |
| **`strings`** | `65` | `280` | `950` | `6400` | `0.80` | `0.36` | `0.90` |
| **`brass`** | `38` | `200` | `750` | `7600` | `1.10` | `0.32` | `0.86` |
| **`woodwinds`** | `24` | `130` | `1000` | `6800` | `0.90` | `0.28` | `0.84` |
| **`piano`** | `4` | `220` | `900` | `9600` | `0.70` | `0.22` | `0.45` |
| **`organ`** | `12` | `180` | `1200` | `7200` | `0.70` | `0.44` | `0.95` |
| **`percussion`** | `3` | `160` | `1000` | `8800` | `0.85` | `0.26` | `0.30` |

Default master wet return gain: `DEFAULT_HALL_REVERB_WET_GAIN = 0.30` (effective wet-to-dry ratio `0.066..0.132`, keeping RMS lift `< +0.8 dB` into the `-12 dB / 4:1` master compressor).

#### B. Rich Value Object: `StudioExpressionProfile`

Encapsulates family envelope and velocity-warmth behavior (never an anemic struct):

```ts
export class StudioExpressionProfile {
  readonly family: StudioBankFamily;
  readonly attackSec: number;
  readonly releaseSec: number;
  readonly lpfMinHz: number;
  readonly lpfMaxHz: number;
  readonly lpfQ: number;
  readonly reverbSendGain: number;
  readonly sustainRatio: number;

  static forFamily(family: StudioBankFamily): StudioExpressionProfile;
  static forInstrument(instrument: InstrumentKind): StudioExpressionProfile;
  computeVelocityLpfHz(velocity: number, midiPitch: number): number;
  computeAttackSec(durationSec: number, legatoFadeSec?: number): number;
  computeReleaseSec(): number;
  computeLinearGain(velocity: number): number;
}
```

- **Velocity-Sensitive Warmth Formula (`computeVelocityLpfHz`):**
  - Normalize velocity without flat-flooring positive fractional inputs: `velNorm = !Number.isFinite(velocity) || velocity <= 0 ? 0 : Math.min(1, velocity / 127)`.
  - Pitch tracking shift: `pitchBoost = Math.max(0.65, Math.min(1.65, Math.pow(2, (midiPitch - 60) / 36)))`.
  - Smooth perceptual curve (`velCurve = Math.pow(velNorm, 0.85)`):
    `rawHz = (lpfMinHz + (lpfMaxHz - lpfMinHz) * velCurve) * pitchBoost`.
  - Clamp to `[300, 18000]` Hz. Strictly monotonically increasing for any `0 < v1 < v2 <= 127` (preserving monotonicity whether callers pass MIDI `25/76/127` or fractional `0.2/0.6/1.0`).
  - Exported top-level pure helper `computeVelocityLpfHz(family, velocity, midiPitch)` delegates to `StudioExpressionProfile.forFamily(family).computeVelocityLpfHz(velocity, midiPitch)`.
- **Timbre Blending When `cmd.timbre` Is Present:**
  - `TimbreProfileVO.fromDTO(cmd.timbre)` provides `adsr = profile.computeAdsr(cmd.durationSec)`, `lpf = profile.computeBrightnessFilter(freqHz)`, and `vib = profile.computeVibrato()`.
  - Effective LPF cutoff blends timbre brightness (`lpf.cutoffHz`) with velocity warmth scale `(0.55 + 0.65 * velCurve)`, clamped to `[300, 18000]`, so both `brightnessPct` AND velocity monotonicity hold simultaneously.

#### C. Rich Value Object: `LegatoCrossfadePlan` & Pure Function `computeLegatoCrossfade`

```ts
export interface LegatoPreviousVoice {
  readonly audioStartSec: number;
  readonly noteEndSec: number;
  readonly attackEndSec: number;
  readonly startGain: number;
  readonly endGain: number;
  readonly gainFloor: number;
}

export class LegatoCrossfadePlan {
  readonly fadeStartSec: number;
  readonly fadeDurationSec: number;
  readonly fadeEndSec: number;
  readonly prevAnchorGain: number;

  static evaluate(
    prev: LegatoPreviousVoice,
    nextStartSec: number,
    nowSec: number
  ): LegatoCrossfadePlan | null;

  incomingAttackSec(baseAttackSec: number): number;
}
```

- **Exact Chord-Safe Legato Rules:**
  1. Chord protection guard: if `nextStartSec <= prev.audioStartSec + 1e-4`, return `null` (simultaneous chord notes never crossfade each other).
  2. Adjacency/overlap guard: if `nextStartSec > prev.noteEndSec + 0.025`, return `null` (detached notes use normal release).
  3. `fadeStartSec = Math.max(nowSec, Math.min(nextStartSec, prev.noteEndSec))`.
  4. `overlapSec = Math.max(0, prev.noteEndSec - nextStartSec)`; `fadeDurationSec = Math.max(0.015, Math.min(0.040, 0.020 + overlapSec * 0.5))`.
  5. Analytical `prevAnchorGain` at `fadeStartSec`: interpolate linearly along `[prev.audioStartSec..prev.attackEndSec]` (`gainFloor -> startGain`) or `[prev.attackEndSec..prev.noteEndSec]` (`startGain -> endGain`), floored at `0.0001`.
  6. `incomingAttackSec(baseAttackSec)` blends cleanly into `Math.min(baseAttackSec, fadeDurationSec)` (minimum `0.004s`) so crossfades stay smooth without volume dips.

#### D. Deterministic Synthetic Stereo Hall IR (`synthesizeFallbackHallIrSamples`)

Pure function `synthesizeFallbackHallIrSamples(sampleRate: number): { readonly left: Float32Array; readonly right: Float32Array; readonly length: number; readonly sampleRate: number }`:
- Safe sample rate: `sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.round(sampleRate) : 44100`.
- Duration: `1.1s` -> `length = Math.max(2, Math.round(sr * 1.1))`.
- PRNG: Seeded Mulberry32 initialized with `0x4a495749` (deterministic across all runtimes).
- Early reflections: `9` stereo-decorrelated taps between `12ms` and `86ms` with distinct L/R delay offsets and alternating signs (`L !== R`).
- Diffuse tail: exponentially decaying stereo white noise (`decay = Math.exp((-6.907755 * t) / 1.1)` for `RT60 = 1.1s`) smoothed through independent 1-pole low-pass dampers for L and R (`alpha ~ 0.22`).
- Linear tail fade-out over the final `60ms` reaching exact `0` at index `length - 1`.
- Peak normalization: scale both channels uniformly if `maxAbs > 0.82` so `max(|sample|) <= 0.82`, and ensure `left[length - 1] = 0`, `right[length - 1] = 0`.

#### E. Pure Reducer Aggregate: `StudioQualityMachine` (`SD-1`)

Owned by `core/studioExpression.ts` so `WebAudioPlayer` stays a thin effect interpreter (`<= 500` LOC) and `core/session.ts` stays untouched:

```ts
export type StudioQualityPhase = "fast-offline" | "studio-warming" | "studio-warm" | "disposed";

export interface StudioQualitySnapshot {
  readonly phase: StudioQualityPhase;
  readonly mode: PlaybackQualityMode;
  readonly forceSynth: boolean;
  readonly targetWetGain: number;
  readonly prefetchGen: number;
  readonly irReady: boolean;
}

export type StudioQualityCommand =
  | { readonly type: "SetQualityMode"; readonly mode: PlaybackQualityMode; readonly hasPlan: boolean }
  | { readonly type: "PlanChanged"; readonly hasPlan: boolean }
  | { readonly type: "PlayRequested"; readonly hasPlan: boolean }
  | { readonly type: "PrefetchCompleted"; readonly generation: number; readonly hasImpulseResponse: boolean }
  | { readonly type: "Dispose" };

export type StudioQualityEffect =
  | { readonly type: "NotifyQualityMode"; readonly mode: PlaybackQualityMode }
  | { readonly type: "SetReverbWetGain"; readonly wetGain: number; readonly rampSec: number }
  | { readonly type: "SyncPartReverbSends"; readonly rampSec: number }
  | { readonly type: "PrefetchStudioBank"; readonly generation: number }
  | { readonly type: "ApplyDecodedImpulseResponse" }
  | { readonly type: "ClearQualityListeners" }
  | { readonly type: "DisposeStudioLoader" };

export class StudioQualityMachine {
  constructor(initialMode: PlaybackQualityMode, forceSynth: boolean, targetWetGain: number);
  snapshot(): StudioQualitySnapshot;
  mode(): PlaybackQualityMode;
  isStudioActive(): boolean;
  isDisposed(): boolean;
  dispatch(cmd: StudioQualityCommand): readonly StudioQualityEffect[];
}
```

- **Key Transition Invariants:**
  - `SetQualityMode("studio-samples")`: no-op if `disposed || forceSynth || mode === "studio-samples"`; otherwise `prefetchGen++`, `phase = irReady ? "studio-warm" : "studio-warming"`, emit `NotifyQualityMode("studio-samples")`, `SyncPartReverbSends(0.02)`, `SetReverbWetGain(targetWetGain, 0.03)`, and (if `hasPlan`) `PrefetchStudioBank(prefetchGen)`.
  - `SetQualityMode("fast-offline")`: no-op if `disposed || mode === "fast-offline"`; otherwise `prefetchGen++`, `phase = "fast-offline"`, emit `NotifyQualityMode("fast-offline")`, `SetReverbWetGain(0, 0.03)`.
  - `PlanChanged` / `PlayRequested`: if `mode === "studio-samples" && !disposed && hasPlan`, emit `SyncPartReverbSends(0.02)`, `SetReverbWetGain(targetWetGain, 0.03)`, and `PrefetchStudioBank(prefetchGen)`.
  - `PrefetchCompleted`: if `!disposed && mode === "studio-samples" && cmd.generation === prefetchGen && cmd.hasImpulseResponse`, set `irReady = true`, `phase = "studio-warm"`, emit `ApplyDecodedImpulseResponse`; otherwise emit `[]` (strict stale-generation fence).
  - `Dispose`: idempotent terminal transition (`phase = "disposed"`, `prefetchGen++`), emit `SetReverbWetGain(0, 0.01)`, `ClearQualityListeners`, `DisposeStudioLoader`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 `StudioSampleLoader` (`web/src/playback/adapters/studioSampleLoader.ts`)

Implements `StudioSampleLoaderPort` (and owns canonical token `StudioSample` for oracle Check 3):
- **Zero-IO Constructor:** Accepts `(session: WebAudioSessionAdapter, options: StudioSampleLoaderOptions)` where `options` includes `audioBaseUrl`, `studioManifestFile` (default `"studio-bank.json"`), `maxLoopDiscontinuity` (default `0.005`), and optional injectable `fetchFn`. Performs zero `fetch()` calls and zero `session.getAudioContext()` calls.
- **Manifest URL Validation (`resolveManifestUrl`):** Rejects `audioBaseUrl` or `studioManifestFile` containing external schemes, `//`, leading `/`, `\`, `#`, or `..` segments before calling `fetchFn`, returning `{ ok: false, reason: "invalid-url", detail }`.
- **Ref-Counted In-Flight Deduplication (`InFlightLoad<T>`):**
  - Separate dedupe maps/slots for `manifestInFlight`, `zoneInFlight: Map<string, InFlightLoad<DecodedStudioZoneAsset>>` (keyed `${family}:${zoneId}`), and `irInFlight: InFlightLoad<AudioBuffer> | null`.
  - Each caller joining an in-flight entry increments `entry.waiters` and races `entry.promise` against its own `timeoutMs` timer. If a caller times out, its `finally` decrements `entry.waiters`; `entry.controller.abort()` is called **only if `entry.waiters === 0`** (preventing a 25ms caller from killing a concurrent 500ms caller!).
  - Completed or failed in-flight entries remove themselves from the map so degraded failures are cleanly retriable on the next `prefetchForEvents(...)` call.
- **Asset URL, Loop Continuity & Stereo IR Verification:**
  - Before fetching any zone or IR, validate `zone.url` / `ir.url` AND joined path with `isValidRelativeCacheBustedUrl(...)` (rejecting with `reason: "invalid-url"` and `0` `fetchFn` calls).
  - For looped zones (`zone.loop === true`), compute scaled indices against `decoded.sampleRate / zone.sampleRate` and check `verifyLoopContinuity(ch0, scaledStart, scaledEnd, this.maxLoopDiscontinuity)`. If `!check.ok`, reject with `reason: "loop-discontinuity"` and do NOT cache.
  - For one-shots (`zone.loop === false`), bypass `verifyLoopContinuity` and cache with `loop: false`.
  - For stereo IR, require `decoded.numberOfChannels >= 2 && decoded.length > 0`; otherwise reject with `reason: "decode-error"` and keep `impulseResponse = null`.
- **Batch Partial Success & Disposal:**
  - `prefetchForEvents(events, timeoutMs)` computes required zones via `catalog.requiredZonesFor(events)` (also honoring `catalog.mapInstrumentMidi` for all events) and runs zone decodes + stereo IR decode via `Promise.allSettled(...)`. If all requested assets succeed (or are already cached), state becomes `"ready"` and returns `{ ok: true, decodedZones, hasImpulseResponse, elapsedMs }`. If any asset fails while valid ones cache, state becomes `"degraded"` (retriable) and returns `{ ok: false, reason: firstFailureReason, detail }` while preserving all cached assets.
  - `resolveZoneAsset(instrumentOrFamily, midiPitch)` accepts `InstrumentKind | StudioBankFamily`, maps via `catalog.mapInstrumentMidi` / `catalog.mapFamilyMidi`, and returns `{ asset, playbackRate, catalog }` synchronously from cache (`undefined` if disposed, unloaded, or not yet decoded).
  - `getImpulseResponse()` returns the cached stereo `AudioBuffer` or `null` if unloaded/disposed.
  - `dispose()` sets `this.disposed = true`, aborts every active `AbortController`, clears all caches and in-flight maps, and sets `catalog = null`, `impulseResponse = null`. Every async continuation checks `if (this.disposed)` before mutating caches and attaches `.catch(() => {})` so zero unhandled rejections ever escape.

### 3.2 `StudioSampleVoiceAdapter` (`web/src/playback/adapters/studioSampleVoice.ts`)

Implements `VoiceRendererPort`:
- **Constructor:** `(session: WebAudioSessionAdapter, studioLoader: StudioSampleLoaderPort, mixBus: WebAudioPartMixBusAdapter, fallbackVoice: VoiceRendererPort, options?: { releaseFadeSec?: number; isEnabled?: () => boolean })`.
- **Instant Zero-Latency Fallback:** In `scheduleNote(cmd)`, check in order:
  1. `if (this.isEnabled && !this.isEnabled())` -> `this.fallbackVoice.scheduleNote(cmd); return;`
  2. Resolve `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument` and `resolved = this.studioLoader.resolveZoneAsset(effectiveInstrument, cmd.midiPitch)`.
  3. `if (!resolved)` -> `this.fallbackVoice.scheduleNote(cmd); return;` (zero awaits, zero `AudioBufferSourceNode` allocations).
  4. `const ctx = this.session.getAudioContext(); if (!ctx || ctx.state === "closed") return;`
- **Bus Input Routing (Non-Vocal Safety):**
  - `inputs = this.mixBus.getPartInputs(cmd.partId)`; `fallbackMaster = inputs ? null : this.mixBus.getMasterNode()`.
  - `effectiveInstrument === "vocal"` -> `inputs ? inputs.vocalInput : fallbackMaster`. When `!cmd.timbre`, also check `this.studioLoader.resolveZoneAsset("piano", cmd.midiPitch)`: if decoded, schedule synchronized optional studio piano layer onto `inputs ? inputs.pianoInput : fallbackMaster` (Spotlight Lead Blend).
  - `strings`, `brass`, `woodwind`, `piano`, `organ` -> `inputs ? inputs.pianoInput : fallbackMaster` (NEVER `inputs.vocalInput`).
- **Node Graph & Gain Allocation Order:**
  - `source = ctx.createBufferSource()` (`buffer`, `playbackRate`, `loop = asset.loop`, `loopStart`, `loopEnd`).
  - `filter = ctx.createBiquadFilter()` (`type = "lowpass"`, `frequency` initialized at `startCutoffHz` with velocity warmth + optional `cmd.timbre` brightness; if `Math.abs(endCutoffHz - startCutoffHz) > 1`, `linearRampToValueAtTime(endCutoffHz, noteEndSec)`).
  - Optional vibrato LFO (when `cmd.timbre` has vibrato and `"detune" in source && source.detune != null`): sine `OscillatorNode -> lfoGain -> source.detune`.
  - Envelope `voiceGain = ctx.createGain()` allocated **last** (preserves `createdGains.at(-1)` test invariant).
  - Connections: `source -> filter -> voiceGain -> dest`.
- **Chord-Safe Legato Crossfade:**
  - Track active studio entries in `slotVoices: Map<string, ActiveStudioVoice[]>` keyed by `${cmd.partId}:${cmd.voiceSlot}` alongside `activeVoices: Map<string, ActiveStudioVoice>` keyed by `cmd.voiceId`.
  - Before registering the new voice, scan `slotVoices.get(slotKey)` for entries where `!prev.stopped` and `LegatoCrossfadePlan.evaluate(prev, cmd.audioStartSec, ctx.currentTime)` returns a non-null plan:
    - Apply `prev.voiceGain.gain.cancelScheduledValues(plan.fadeStartSec)`, `setValueAtTime(plan.prevAnchorGain, plan.fadeStartSec)`, `linearRampToValueAtTime(0.0001, plan.fadeEndSec)`.
    - Do **NOT** call `prev.source.stop()` a second time (it already has its single scheduled stop; keeping `prev` in `activeVoices` ensures `stopAll()` and `onended` remain double-stop-safe).
    - Shorten incoming note attack via `plan.incomingAttackSec(baseAttackSec)`.
- **Unified Idempotent Termination & Delegate Forwarding:**
  - `activeVoiceCount()` returns `this.activeVoices.size` (plus fallback voice count if inspected via adapter helper; `stopAll` clears both so count is `0`).
  - `stopEntry` / `silenceUnstartedEntry` check `if (entry.stopped) return; entry.stopped = true;` and wrap every `stop()` and `disconnect()` in `try/catch`.
  - `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` ALWAYS forward to `this.fallbackVoice` in addition to managing studio voices, and clean up `slotVoices` arrays.

### 3.3 Stereo `ConvolverNode` Hall Reverb Bus (`web/src/playback/adapters/partMixBus.ts`)

`WebAudioPartMixBusAdapter` implements `PartMixBusPort, TimbreFormantBusPort, HallReverbBusPort`:
- **Optional Constructor Options:** `constructor(session: WebAudioSessionAdapter, options?: { initialReverbWetGain?: number })` — default `initialReverbWetGain = 0` so every existing caller and test double (`loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`) allocates `0` convolvers and `0` reverb gains by default.
- **Lazy Convolver Allocation (`ensureReverbChain(ctx)`):**
  - Guard: `if (typeof ctx.createConvolver !== "function") return null;`
  - Create **one** shared `convolver: ConvolverNode = ctx.createConvolver()` and one `reverbReturnGain: GainNode = ctx.createGain()`.
  - Initialize `reverbReturnGain.gain.setValueAtTime(0, ctx.currentTime)` (prevents startup `1.0` burst!).
  - Assign `convolver.normalize = true` **strictly before** assigning `convolver.buffer = this.decodedIrBuffer ?? this.getOrCreateFallbackIr(ctx)`.
  - Connect `convolver.connect(reverbReturnGain)` and `reverbReturnGain.connect(this.ensureMasterBus(ctx))`.
  - Lazily attach per-part `reverbSendGain` (`stageOut = nodes.panner ?? nodes.depthGain -> reverbSendGain -> convolver`) for every existing `PartBusNodes` entry lacking one.
- **Deterministic Cached Fallback IR (`getOrCreateFallbackIr(ctx)`):**
  - Cached per `AudioContext` (`fallbackIrCtx === ctx`).
  - Calls `synthesizeFallbackHallIrSamples(ctx.sampleRate ?? 44100)` and copies `left`/`right` into `ctx.createBuffer(2, pcm.length, pcm.sampleRate)` (guarding `typeof ctx.createBuffer === "function"`).
- **Port Methods (`HallReverbBusPort` — 4 Methods):**
  1. `setReverbWetGain(wetGain, rampSec)`: clamp finite `[0, 1]` (non-finite -> `0`). Update `this.reverbWetGain`. If `wetGain === 0`, ramp existing `reverbReturnGain` to `0` (allocating nothing if no convolver exists). If `wetGain > 0`, lazily initialize `ensureReverbChain(ctx)` if supported and ramp `reverbReturnGain` to `wetGain`.
  2. `setPartReverbSend(partId, sendGain, rampSec)`: clamp finite `[0, 1]` (non-finite -> `0`). Store in `partReverbSends.set(partId, clamped)`. If `PartBusNodes.reverbSendGain` exists, ramp to `clamped`.
  3. `setReverbImpulseResponse(buffer)`:
     - If `buffer === null`: clear `this.decodedIrBuffer = null`; if `convolver` is active, set `convolver.normalize = true` before reverting `convolver.buffer = this.getOrCreateFallbackIr(ctx)` and run the `15ms` click-mask micro-ramp (`0.0001 -> wetGain`) when `wetGain > 0`.
     - If `buffer !== null`: validate `buffer.numberOfChannels >= 1 && buffer.length >= 2`; ignore invalid buffers safely with `0` throws. Store `this.decodedIrBuffer = buffer`; if `convolver` is active, assign `convolver.normalize = true` before `convolver.buffer = buffer` and schedule the `15ms` return-gain micro-ramp (`cancelScheduledValues(now)`, `setValueAtTime(0.0001, now)`, `linearRampToValueAtTime(this.reverbWetGain, now + 0.015)`) while leaving dry paths completely untouched.
  4. `getReverbTelemetry()`: returns `{ supported, active, wetGain, irSource, partSendCount }` accurately reflecting headless/unsupported (`supported: false, active: false, irSource: "none"`), dry (`active: false`), synthetic fallback (`irSource: "synthetic-fallback"`), and decoded studio IR (`irSource: "decoded-studio"`).
- **Role Rebuild & Idempotent `dispose()`:**
  - `disconnectBusNodes` disconnects `nodes.reverbSendGain?.disconnect()`.
  - `dispose()` disconnects all part buses (and their reverb sends), nulls `convolver.buffer = null` inside `try/catch`, disconnects `convolver` and `reverbReturnGain`, clears `convolver`, `reverbReturnGain`, `fallbackIrBuffer`, `fallbackIrCtx`, `decodedIrBuffer`, and `masterOut`/`masterCtx` idempotently.

### 3.4 `WebAudioPlayer` & Composition Root (`webAudioPlayer.ts`, `index.ts`)

- **Backwards-Compatible `WebAudioPlayerDeps`:**
  - Add optional `readonly studioSampleLoader?: StudioSampleLoaderPort;` and `readonly studioVoice?: VoiceRendererPort;`.
  - Widen `readonly mixBus: PartMixBusPort & Partial<TimbreFormantBusPort> & Partial<HallReverbBusPort>;`.
  - Existing callers (`web/src/playback/__tests__/harness.ts`) compile with zero edits.
- **`WebAudioPlayer implements PlaybackPort, PlaybackQualityPort`:**
  - Instantiates `private readonly qualityMachine = new StudioQualityMachine(deps.config.qualityMode, deps.config.forceSynth, deps.config.reverbWetGain);`.
  - Tracks `private lastLoadedPlan: PlaybackPlan | null = null;` (updated after `LoadPlan`/`HotSwapPlan` succeed; cleared on `dispose()`) and `private readonly qualityModeListeners = new Set<(mode: PlaybackQualityMode) => void>();`.
  - Implements `getQualityMode()`, `setQualityMode(mode)`, `onQualityModeChange(cb)`.
  - `subscriberCount()` adds `this.qualityModeListeners.size`.
  - **Voice Routing:** When `this.qualityMachine.isStudioActive() && this.studioVoice`, route `ScheduleVoice` to `this.studioVoice` whenever `this.session.backendMode === "hybrid-samples"` or `this.studioSampleLoader?.resolveZoneAsset(cmd.timbre?.instrument ?? cmd.instrument, cmd.midiPitch) !== undefined`; otherwise fall back to `this.getActiveVoice()` (`synthVoice`) so fast-boot failures never produce silence.
  - **Unconditional Cancellation Forwarding:** `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` ALWAYS call `this.studioVoice?.(...)` in addition to `this.hybridVoice` and `this.synthVoice`.
  - **Non-Blocking Prefetch & Generation Fence:** `PrefetchStudioBank(generation)` computes effective plan events (honoring `plan.partTimbres` instrument overrides) and invokes `void this.studioSampleLoader.prefetchForEvents(effectiveEvents, this.config.studioDecodeTimeoutMs).then(...)` fire-and-forget. Never awaited in `prepareBackendAndClock()`. On settlement, dispatches `{ type: "PrefetchCompleted", generation, hasImpulseResponse: this.studioSampleLoader.getImpulseResponse() !== null }` into `qualityMachine`.
  - **Per-Part Reverb Send Sync:** `SyncPartReverbSends` sets each part's default reverb send from `StudioExpressionProfile.forInstrument(effectiveInstrument).reverbSendGain` via `this.mixBus.setPartReverbSend?.(partId, send, rampSec)`.
- **`createWebAudioPlayer(overrides?)` (`web/src/playback/index.ts`):**
  - Return type: `PlaybackPort & PlaybackQualityPort`.
  - Wires `synthVoice -> hybridVoice (passing shared synthVoice!) -> studioVoice (wrapping hybridVoice with isEnabled: () => playerRef)` — clean single-instance 3-tier fallback chain with zero constructor fetches.
  - Re-exports `StudioSampleLoader`, `StudioSampleVoiceAdapter`, new port types, and `core/studioExpression.ts` pure helpers.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Ports (`web/src/playback/ports.ts` — Strict `ISP <= 4`)

| Port Interface | Method Count (`<= 4`) | Consumer | Notes |
| :--- | :---: | :--- | :--- |
| `StudioSampleLoaderPort` | `4` (`prefetchForEvents`, `resolveZoneAsset`, `getImpulseResponse`, `dispose`) | `WebAudioPlayer`, `StudioSampleVoiceAdapter` | `resolveZoneAsset` accepts `InstrumentKind \| StudioBankFamily` |
| `HallReverbBusPort` | `4` (`setReverbWetGain`, `setPartReverbSend`, `setReverbImpulseResponse`, `getReverbTelemetry`) | `WebAudioPlayer` | Segregated from `PartMixBusPort` (`4` methods) |
| `PlaybackQualityPort` | `3` (`getQualityMode`, `setQualityMode`, `onQualityModeChange`) | Epic 4 Editor UI | Segregated from frozen `PlaybackPort` |

All existing interfaces (`AudioSessionPort`, `ClockPort`, `FrameSchedulerPort`, `SampleLoaderPort`, `VoiceRendererPort`, `PartMixBusPort`, `TimbreFormantBusPort`, `AuditionVoicePort`, `PlaybackLoggerPort`) remain **bit-for-bit unchanged**.

```ts
export type PlaybackQualityMode = "fast-offline" | "studio-samples";

export interface DecodedStudioZoneAsset {
  readonly family: StudioBankFamily;
  readonly zoneId: number;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly loop: boolean;
  readonly loopStartSec: number;
  readonly loopEndSec: number;
  readonly audioBuffer: AudioBuffer;
}

export type StudioAssetLoadResult =
  | {
      readonly ok: true;
      readonly decodedZones: number;
      readonly hasImpulseResponse: boolean;
      readonly elapsedMs: number;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "invalid-url"
        | "timeout"
        | "fetch-error"
        | "decode-error"
        | "no-context"
        | "loop-discontinuity"
        | "disposed";
      readonly detail: string;
    };

export interface StudioSampleLoaderPort {
  prefetchForEvents(events: readonly TimedEvent[], timeoutMs: number): Promise<StudioAssetLoadResult>;
  resolveZoneAsset(
    instrument: InstrumentKind | StudioBankFamily,
    midiPitch: number
  ):
    | {
        readonly asset: DecodedStudioZoneAsset;
        readonly playbackRate: number;
        readonly catalog: StudioBankCatalog;
      }
    | undefined;
  getImpulseResponse(): AudioBuffer | null;
  dispose(): void;
}

export interface HallReverbTelemetry {
  readonly supported: boolean;
  readonly active: boolean;
  readonly wetGain: number;
  readonly irSource: "none" | "synthetic-fallback" | "decoded-studio";
  readonly partSendCount: number;
}

export interface HallReverbBusPort {
  setReverbWetGain(wetGain: number, rampSec: number): void;
  setPartReverbSend(partId: string, sendGain: number, rampSec: number): void;
  setReverbImpulseResponse(buffer: AudioBuffer | null): void;
  getReverbTelemetry(): HallReverbTelemetry;
}

export interface PlaybackQualityPort {
  getQualityMode(): PlaybackQualityMode;
  setQualityMode(mode: PlaybackQualityMode): void;
  onQualityModeChange(cb: (mode: PlaybackQualityMode) => void): () => void;
}
```

### 4.2 Config Extension (`web/src/playback/config.ts`)

| Field | Type | Default | Precedence & Normalization |
| :--- | :--- | :---: | :--- |
| `qualityMode` | `PlaybackQualityMode` | `"fast-offline"` | `forceSynth === true` locks `"fast-offline"`; else `overrides.qualityMode`, else `?audio=studio` or `?quality=studio-samples\|fast-offline`, else `"fast-offline"` |
| `studioManifestFile` | `string` | `"studio-bank.json"` | Non-empty string override or default |
| `studioDecodeTimeoutMs` | `number` | `4000` | Finite `> 0` ms; fallback `4000` |
| `reverbWetGain` | `number` | `0.30` | Non-finite -> `0`; finite clamped to `[0, 1]` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Domain Enforcement (`web-studio-sampler-reverb`) |
| :--- | :--- |
| **III. Config** | Pure `resolvePlaybackConfig(overrides, querySearch)` resolves defaults, query params, clamping, and `forceSynth` precedence with zero global mutation. |
| **IV. Backing Services / Assets** | Offline studio WAVs and stereo IR load exclusively through `StudioSampleLoaderPort` using relative `?v=<sha256>` paths; zero external origins. |
| **VI. Stateless Pure Core** | `core/studioExpression.ts` holds deterministic pure math and explicit `StudioQualityMachine` transitions with zero hidden singletons or I/O. |
| **IX. Disposability** | Terminal `dispose()` across `WebAudioPlayer`, `StudioSampleLoader`, and `WebAudioPartMixBusAdapter` aborts in-flight fetches, frees convolver/buffers, clears listeners, and is idempotent. |
| **XI. Structured Logs** | `WebAudioPlayer` logs quality switches, studio prefetch failures/promotions, and fallback engagement through `PlaybackLoggerPort` (structured fields, zero `console.log`). |
| **Agent Determinism** | Every task in `05b-tasks.md` has an exact blast radius, deterministic Vitest oracle, and mutant-killing assertions mapped 1:1 to `AC-1`–`AC-12`. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain class owns behavior and enforces invariants internally — zero anemic `0`-method data structs are permitted.

- **Aggregate / Pure Reducer (`StudioQualityMachine` in `core/studioExpression.ts`):** Owns quality-mode lifecycle transitions (`FastOffline <-> StudioWarming -> StudioWarm -> Disposed`), monotonic `prefetchGen` fencing, `forceSynth` dominance, and explicit effect emission (`StudioQualityEffect[]`) so `WebAudioPlayer` never mutates quality/reverb state ad-hoc.
- **Immutable Value Objects (`StudioExpressionProfile` & `LegatoCrossfadePlan` in `core/studioExpression.ts`):** Encapsulate family ADSR, monotonic velocity-to-LPF cutoff curves, per-family hall reverb sends, and chord-safe analytical legato anchor/ramp computation (`evaluate`, `incomingAttackSec`) reused directly by Epic 3 offline WAV export.
- **Ports & Adapters / DIP (`StudioSampleLoaderPort`, `HallReverbBusPort`, `PlaybackQualityPort` in `ports.ts`):** Pure domain and orchestrator own minimal `<= 4`-method capability interfaces; browser `fetch()`, `decodeAudioData`, `AudioBufferSourceNode`, `BiquadFilterNode`, and `ConvolverNode` depend strictly inward inside `web/src/playback/adapters/`.
- **Chain of Responsibility / Fallback Decorator (`StudioSampleVoiceAdapter -> HybridSampleVoiceAdapter -> SynthFallbackVoiceAdapter`):** `StudioSampleVoiceAdapter` implements `VoiceRendererPort`, rendering decoded 6-family studio zones with velocity warmth and legato crossfades and falling back synchronously (`0` awaits) to the shared fallback delegate whenever disabled, unloaded, or warming.
- **Composition Root Factory (`createWebAudioPlayer` in `index.ts`):** Wires the shared single-instance voice chain, lazy studio loader, hall reverb mix bus, and `WebAudioPlayer` returning `PlaybackPort & PlaybackQualityPort` with zero startup network fetches.
