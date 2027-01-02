# 05a. TRD II — Domain & Essential Complexity Design (`playback-spectrum-hook`)

> **Epic:** `web-audio-spectrum-tap-and-hero-hook` (`jiwa` — Goal `studio-home-product-hero-and-audio-viz`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `playback-spectrum-hook` (Single Wave 1 bounded slice across `web_playback` and `web_editor`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:studio-home-product-hero-and-audio-viz`), `02b-epic-prd.md` (`approved_by: goal-charter:studio-home-product-hero-and-audio-viz`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`playback-spectrum-hook`)  
> **State Diagram:** `state_diagram_needed: false` *(Passive read-only analyser side-branch and synchronous polling over existing `WebAudioPartMixBusAdapter` and `HeroAuditionController` lifecycles; zero new state machines or async transitions)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `web_playback` and `web_editor`, both importing strictly `["web_contracts"]`; zero cross-domain `web_editor -> web_playback` imports or Shared Kernel duplication)  
> **Exclusive Write Scope:** `web/src/playback/ports.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`, `web/src/playback/__tests__/harness.ts`, `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`, `web/src/editor/adapters/__tests__/heroAuditionController.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`  
> **Frozen / Forbidden & Out-of-Scope Paths:** `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `web/src/editor/__tests__/editorShell.test.ts` (outside allowlist), `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/main.ts`, `web/src/playback/liveRuntime.ts`, `web/src/styles/**`, `web/e2e/**`, `pkg/core/**`, `docs/ontology.cue`, `web/package.json`, `web/package-lock.json`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Jiwa's browser playback pipeline currently routes audio one-way into the speakers, blocking Epic 2's Studio Home archival audio visualizer from reading live choral frequency and waveform energy. This design encapsulates a dead-end `AnalyserNode` side-branch with zero-allocation buffer reuse inside `WebAudioPartMixBusAdapter`, delegates safely through `WebAudioPlayer`, and bridges it into `HeroAuditionController` via bound structural feature detection in `EditorShell`. Dry/limiter signal routing stays bit-for-bit identical, `web/src/editor/domain/ports.ts` stays locked at `15` interfaces, zero `web_editor -> web_playback` imports are introduced, and cold-boot entry JS grows by `<= 250 B` raw.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Passive Tap Topology** | Dead-end `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) off `masterLimiter ?? headroomTrim` |
| **Buffer Allocation Policy** | Lazy reusable `Uint8Array<ArrayBuffer>` caches (`128` freq bytes, `256` waveform bytes); `0` allocs/frame |
| **TS 5.8 Boundary Safety** | Pure `ArrayBuffer` type guard narrows caller buffers (`length >= minLen && buffer instanceof ArrayBuffer`) |
| **Autoplay & Teardown** | `sampleSpectrum()` never constructs an `AudioContext`; fault-isolated idempotent `dispose()` |
| **Ontology & Port Firewall** | Local `HeroAudioSpectrumFrame` mirror + bound `resolvePlaybackAudioFrameSampler(pbCtrl)`; `15` ports frozen |
| **Charter Test Placement** | `T10` `EditorShell` wiring test lives in allowlisted `lazyStudioPanels.test.ts` (never `editorShell.test.ts`) |

---

## Worked Example (Cold Boot, Live Audition Sampling & Fault-Isolated Teardown)

Follow choir director Maya opening Studio Home on a `1440x900` laptop, auditioning *Ode to Joy*, and stopping playback:

1. **Silent cold boot:** Before any gesture, `HeroAuditionController.sampleAudioFrame()` checks `this.disposed || !this.playing` and returns `null`. Even if `WebAudioPlayer.sampleAudioFrame()` or `WebAudioPartMixBusAdapter.sampleSpectrum()` is polled directly, `PassiveSpectrumTap` sees `this.analyser === null` and returns `null` without calling `session.getAudioContext()`.
2. **Passive side-branch attach on audition:** Maya clicks **Audition**, unlocking Web Audio and invoking `ensureMasterBus(ctx)`. Existing `headroomTrim (0.42) -> limiter (-2 dB / 12:1) -> ctx.destination` runs unchanged, then `PassiveSpectrumTap.attach(ctx, masterLimiter ?? headroomTrim)` creates a dead-end `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) and connects `tapSource.connect(analyser)` with zero downstream connection from `analyser`.
3. **Zero-allocation `60 fps` sampling:** While `HeroAuditionController` is playing, `ctrl.sampleAudioFrame(freqOut, waveOut)` forwards through the bound `EditorShell` closure into `WebAudioPlayer.sampleAudioFrame` and `WebAudioPartMixBusAdapter.sampleSpectrum`. `PassiveSpectrumTap` validates caller buffers (or lazily allocates and reuses its internal `128`-byte frequency and `256`-byte waveform `Uint8Array<ArrayBuffer>` caches), populates both views, and returns `{ frequencyData, timeDomainData, sampleRate, fftSize }`.
4. **Immediate session isolation on stop:** Maya clicks **Stop** or opens a score. `HeroAuditionController` sets `playing = false` and immediately returns `null` from `sampleAudioFrame()`, preventing residual reverb tail audio from leaking across Studio Home sessions.
5. **Fault-isolated idempotent teardown:** On `dispose()`, `WebAudioPartMixBusAdapter` disconnects `masterOut`, `masterLimiter`, and `PassiveSpectrumTap` in independent `try/catch` blocks, clearing analyser and buffer references so a throw on one node never skips disconnecting the others and repeated disposal is a no-op.

---

## 1. First-Principles Domain Invariants

Before naming Web Audio nodes or DOM event hooks, `playback-spectrum-hook` is governed by pure algebraic state/readout transitions:

```text
Dimension Normalization:  (rawFftSize?, rawBinCount?, rawSampleRate?) -> { fftSize >= 2, binCount >= 1, sampleRate > 0 }
Buffer Selection Policy:  (callerBuf?, minLen, cachedBuf?) -> (Uint8Array<ArrayBuffer>, nextCachedBuf)
Tap State Transition:     TapState_t x { Attach(ctx, src), Sample(freqOut?, waveOut?), Dispose } -> TapState_{t+1} x (AudioSpectrumFrame | null)
Player Readout:           PlayerState_t x SampleAudioFrame(freqOut?, waveOut?) -> AudioSpectrumFrame | null
Hero Gate Projection:     HeroState_t x SampleAudioFrame(freqOut?, waveOut?) -> HeroAudioSpectrumFrame | null
Structural Feature Probe: PlaybackControlPort -> ((freqOut?, waveOut?) => HeroAudioSpectrumFrame | null) | undefined
```

### 1.1 Irreducible Domain Truths

1. **Strictly Passive Side-Branch Invariant (`AC-2`):**
   - Master audio routing (`headroomTrim (0.42) -> limiter (-2 dB, knee 4, ratio 12:1, attack 0.003, release 0.08) -> ctx.destination`, or `headroomTrim -> ctx.destination` when `createDynamicsCompressor` is absent) MUST remain bit-for-bit identical.
   - `AnalyserNode` is attached exclusively as a dead-end pull tap: `(this.masterLimiter ?? headroomTrim).connect(analyser)`. `analyser.connect(...)` is NEVER invoked.
   - Frozen DSP parameters: `analyser.fftSize = 256` and `analyser.smoothingTimeConstant = 0.82`.
   - Any synchronous error thrown while creating, configuring, or connecting the analyser MUST be caught and cleaned up without interrupting master-bus creation.
2. **Full-Window Buffer Sizing & Zero Per-Frame Allocation (`AC-3`):**
   - Web Audio writes `frequencyBinCount` (`128` at `fftSize = 256`) bytes into `getByteFrequencyData` and `fftSize` (`256`) bytes into `getByteTimeDomainData`. Waveform buffers MUST be sized to `fftSize` (`256`), never `frequencyBinCount` (`128`).
   - Calling `sampleSpectrum()` with omitted caller buffers allocates internal `Uint8Array<ArrayBuffer>` arrays lazily once per `(binCount, fftSize)` dimension pair and reuses the exact same typed-array instances across subsequent frames (`f2.frequencyData === f1.frequencyData` and `f2.timeDomainData === f1.timeDomainData`).
   - Caller-provided buffers are accepted ONLY when `buf.length >= minLen && buf.buffer instanceof ArrayBuffer` (TypeScript 5.8 strictness without unsafe `as` casts); undersized or `SharedArrayBuffer`-backed inputs fall back transparently to internal `ArrayBuffer`-backed caches without throwing.
   - Invalid or missing `ctx.sampleRate` (`undefined`, `<= 0`, `NaN`, `Infinity`) normalizes to `44100`; missing `analyser.frequencyBinCount` normalizes to `Math.max(1, Math.floor(fftSize / 2))`.
3. **Autoplay Silence, Closed-Context & Fault-Isolated Teardown (`AC-4`):**
   - `sampleSpectrum()` MUST NEVER invoke `this.session.getAudioContext()` or `ensureMasterBus()`. Before audio is unlocked/constructed, polling returns `null` with `0` context creations.
   - `sampleSpectrum()` returns `null` whenever `!analyser`, `!ctx`, `ctx.state === "closed"`, `getByteFrequencyData` or `getByteTimeDomainData` is not a function, or either Web Audio read throws.
   - Context replacement (`ensureMasterBus(ctx2)` where `ctx2 !== this.masterCtx`) disconnects the prior analyser and clears cached buffers before attaching to `ctx2`.
   - `dispose()` disconnects `masterOut`, `masterLimiter`, and `analyser` in separate `try/catch` blocks, nulls references, and remains idempotent across repeated calls.
4. **Optional Facade Delegation & Post-Dispose Fence (`AC-1`, `AC-5`):**
   - `AudioSpectrumTapPort` is an optional 1-method sibling interface in `web/src/playback/ports.ts`, leaving `PartMixBusPort` untouched so existing harnesses stay 100% compatible.
   - `WebAudioPlayer.sampleAudioFrame(freqOut?, waveOut?)` returns `null` without calling `mixBus.sampleSpectrum` once `this.session.internalTransportState === "disposed"`. While undisposed, it delegates regardless of transport state (`"idle"`, `"playing"`, `"paused"`, `"stopped"`) so chord audition, reverb tails, and contract tests remain observable.
5. **Hero Session Isolation & Ontology Import Firewall (`AC-6`, `AC-7`):**
   - `web/src/editor/**` MUST contain zero imports from `web/src/playback/**` (`docs/ontology.cue` enforces `web_editor.allowed_imports = ["web_contracts"]`).
   - `HeroAuditionController.sampleAudioFrame(freqOut?, waveOut?)` delegates ONLY when `!this.disposed && this.playing && this.runtime.sampleAudioFrame !== undefined`, catching any synchronous runtime error and returning `null`.
   - `EditorShell` uses an erased `import type { HeroAudioSpectrumFrame } from "./heroAuditionController"` (preserving lazy chunking) and wraps `this.deps.pbCtrl.sampleAudioFrame` in a `this`-bound arrow closure via `resolvePlaybackAudioFrameSampler(this.deps.pbCtrl)` — never passing an unbound method reference.
6. **Hard Boundary, Bundle & Charter Invariants (`AC-1`, `AC-8`, `AC-9`):**
   - `web/src/editor/domain/ports.ts` remains untouched at exactly `15` exported interfaces.
   - `web/src/main.ts`, `web/src/playback/liveRuntime.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `pkg/core/**`, and `docs/ontology.cue` have zero diff.
   - `web/dist/assets/index-*.js` remains `<= 160 KB` (`163840 B`) raw and `<= 60 KB` (`61440 B`) gzipped across `>= 4` split JS chunks.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Attaching a passive `AnalyserNode` during existing `ensureMasterBus` and polling synchronously via `sampleSpectrum()` / `sampleAudioFrame()` introduces zero new state machines, async handoffs, or multi-stage approval transitions.

---

## 2. Essential Complexity (Pure Domain Core)

Because Charter Path Guardrails restrict production edits strictly to the 5 allowlisted files (`playback/ports.ts`, `partMixBus.ts`, `webAudioPlayer.ts`, `heroAuditionController.ts`, `editorShell.ts`) with zero new non-allowlisted files under `playback/core/` or `editor/domain/`, the pure essential logic is isolated into **zero-I/O pure helper functions and cohesive internal invariants** within those modules:

### 2.1 Pure Normalization & Validation Functions (`partMixBus.ts`)

1. **`resolvePositiveSampleRate(raw: unknown): number`**
   - Pure guard returning `raw` when `typeof raw === "number" && Number.isFinite(raw) && raw > 0`, else `44100`.
2. **`resolveSpectrumDimensions(rawFftSize: unknown, rawBinCount: unknown): { readonly fftSize: number; readonly binCount: number }`**
   - Pure normalization computing:
     - `fftSize = typeof rawFftSize === "number" && Number.isFinite(rawFftSize) && rawFftSize >= 2 ? Math.floor(rawFftSize) : 256`
     - `binCount = typeof rawBinCount === "number" && Number.isFinite(rawBinCount) && rawBinCount >= 1 ? Math.floor(rawBinCount) : Math.max(1, Math.floor(fftSize / 2))`
3. **`isUsableArrayBufferView(buf: Uint8Array | undefined, minLen: number): buf is Uint8Array<ArrayBuffer>`**
   - Pure TypeScript 5.8 type predicate (`buf !== undefined && buf.length >= minLen && buf.buffer instanceof ArrayBuffer`) eliminating unsafe `as` casts and rejecting undersized or `SharedArrayBuffer`-backed views.

### 2.2 Pure Polling Gate & Structural Feature Guard (`heroAuditionController.ts`, `editorShell.ts`)

1. **`HeroAuditionController.canSampleAudio()` (implicit guard predicate):**
   - Pure predicate `!this.disposed && this.playing && this.runtime.sampleAudioFrame !== undefined` isolating Studio Home from idle, loading, stopped, or disposed sessions.
2. **`hasAudioFrameSampler(value: unknown): value is AudioFrameSamplerLike` & `resolvePlaybackAudioFrameSampler(pbCtrl)` (`editorShell.ts`):**
   - Pure structural type guard checking `typeof value === "object" && value !== null && "sampleAudioFrame" in value && typeof ... === "function"`, returning either a `this`-bound wrapper `(freqOut?, waveOut?) => pbCtrl.sampleAudioFrame(freqOut, waveOut)` or `undefined`.

### 2.3 Downstream Epic 2 Pure DSP Contract Notes (`fftSize = 256`)

Frozen here for Epic 2's canvas visualizer (`heroAudioVisualizer.ts`), non-blocking for Epic 1:
- Exclude DC bin `0` (`loBin >= 1`) when averaging Bass (`80–260 Hz`) at `44.1 kHz` (`172.3 Hz/bin`) and `48 kHz` (`187.5 Hz/bin`).
- Clamp `hiBin = Math.min(binCount - 1, Math.max(loBin, Math.round(hiHz / binHz)))` for `96 kHz` hardware.
- Compute `binHz = frame.sampleRate / frame.fftSize` directly from frame metadata (never hard-code `44100`).
- Poll `sampleAudioFrame()` at most once per `requestAnimationFrame` tick so `smoothingTimeConstant = 0.82` applies once per frame across all ribbons and the hub ring.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All Web Audio graph mutation, error containment, and browser lifecycle wiring is isolated inside four surgical adapter touchpoints:

| Adapter Module | Current -> Est. LOC | Accidental Complexity Isolated |
| :--- | :---: | :--- |
| **`web/src/playback/ports.ts`** | 253 -> ~268 | Appends `AudioSpectrumFrame` and 1-method `AudioSpectrumTapPort` |
| **`web/src/playback/adapters/partMixBus.ts`** | 580 -> ~670 | Internal `PassiveSpectrumTap` helper (`attach`, `sample`, `dispose`), `implements AudioSpectrumTapPort`, `sampleSpectrum()` delegation, isolated `dispose()` |
| **`web/src/playback/webAudioPlayer.ts`** | 642 -> ~655 | Widens `mixBus` with `& Partial<AudioSpectrumTapPort>`; adds post-dispose-guarded `sampleAudioFrame()` |
| **`web/src/editor/adapters/heroAuditionController.ts`** | 198 -> ~222 | Local `HeroAudioSpectrumFrame`, optional `HeroAuditionRuntime.sampleAudioFrame`, gated + `try/catch`-isolated `HeroAuditionController.sampleAudioFrame()` |
| **`web/src/editor/adapters/editorShell.ts`** | 1351 -> ~1370 | Erased `import type { HeroAudioSpectrumFrame }`, exported `resolvePlaybackAudioFrameSampler`, wires `heroAuditionRuntime.sampleAudioFrame` |

> **Non-Blocking Craft Critique (`coding-ontology/v1`):** Pre-existing `partMixBus.ts` (`580` LOC), `webAudioPlayer.ts` (`642` LOC), and `editorShell.ts` (`1351` LOC) already exceed the `500`-LOC soft ceiling. Per `coding-ontology/v1` ("Bubble, Don't Hijack") and the Charter Path Allowlist (which forbids adding new helper files in `playback/adapters/` or `editor/adapters/`), Epic 1 keeps edits strictly surgical and cohesive (`PassiveSpectrumTap` as an internal helper class inside `partMixBus.ts` with every method `<= 40` LOC and `nesting <= 3`), tracking broader decomposition of those three legacy files as a non-blocking follow-up.

### 3.1 `PassiveSpectrumTap` Lifecycle Detail (`partMixBus.ts`)

1. **`attach(ctx: AudioContext, tapSource: AudioNode): void`**
   - Calls `this.dispose()` unconditionally first so context swaps (`ctx2 !== ctx1`) always disconnect any prior `analyser1` and clear cached buffers even if `ctx2` lacks `createAnalyser`.
   - Early return if `typeof ctx.createAnalyser !== "function"`.
   - Wraps `ctx.createAnalyser()`, setting `fftSize = 256` and `smoothingTimeConstant = 0.82`, and `tapSource.connect(analyser)` in `try { ... } catch { this.dispose(); }` so side-branch errors never fail master bus setup (`AC2-B5`).
2. **`sample(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null`**
   - Early returns `null` when `!this.analyser || !this.ctx || this.ctx.state === "closed"`, or when `getByteFrequencyData` / `getByteTimeDomainData` are not functions.
   - Computes `{ fftSize, binCount }` via `resolveSpectrumDimensions` and `sampleRate` via `resolvePositiveSampleRate`.
   - Selects `freq`: valid `freqOut` (`isUsableArrayBufferView(freqOut, binCount)`) else lazily allocates/reuses `this.freqBuf` of exact length `binCount` (`new Uint8Array(new ArrayBuffer(binCount))`).
   - Selects `wave`: valid `waveOut` (`isUsableArrayBufferView(waveOut, fftSize)`) else lazily allocates/reuses `this.waveBuf` of exact length `fftSize` (`new Uint8Array(new ArrayBuffer(fftSize))`).
   - Calls `analyser.getByteFrequencyData(freq)` and `analyser.getByteTimeDomainData(wave)` inside `try/catch`, returning `{ frequencyData: freq, timeDomainData: wave, sampleRate, fftSize }` or `null` on throw.
3. **`dispose(): void`**
   - Captures `const analyser = this.analyser`, immediately sets `this.analyser = null; this.ctx = null; this.freqBuf = null; this.waveBuf = null;`, then disconnects `analyser` inside its own `try/catch`.
   - Called from `WebAudioPartMixBusAdapter.dispose()` independently of `this.masterOut?.disconnect()` and `this.masterLimiter?.disconnect()`.

### 3.2 `T10` End-to-End `EditorShell` Wiring Verification Strategy (`lazyStudioPanels.test.ts`)

Because `web/src/editor/__tests__/editorShell.test.ts` and `web/src/editor/adapters/lazyStudioPanels.ts` are outside the Charter Allowlist, `T10` lives in allowlisted `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` and verifies wiring at two layers with zero private-field casts:
1. **Direct helper verification:** Tests `resolvePlaybackAudioFrameSampler(pbCtrl)` for exact `this === pbCtrl` binding (`marker` read), `(freqOut, waveOut)` forwarding, and `undefined` when `sampleAudioFrame` is absent.
2. **Mounted `EditorShell` integration (`T10a` / `T10b`):** Spies on `HeroAuditionController.prototype.subscribe` (invoked by `EmptyPresetView`'s constructor with `this === liveHeroAuditionController`) during a real bare-boot `EditorShell.mount(root)`, clicks `[data-testid="hero-play-btn"]`, asserts `mountedHeroCtrl.sampleAudioFrame(freqOut, waveOut)` invokes `pbCtrl.sampleAudioFrame(freqOut, waveOut)` with `this === pbCtrl` and returns the fixture frame while playing, returns `null` when idle or stopped, and returns `null` without throwing when `pbCtrl` omits `sampleAudioFrame`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 SOLID Compliance Summary

- **SRP:** `PassiveSpectrumTap` owns only passive analyser attachment, buffer reuse, and safe sampling; `WebAudioPlayer` owns playback facade delegation/disposal gating; `HeroAuditionController` owns Studio Home audition lifecycle gating; `resolvePlaybackAudioFrameSampler` owns structural feature detection at the `EditorShell` boundary.
- **OCP & LSP:** Adding `AudioSpectrumTapPort` as an optional sibling interface (`& Partial<AudioSpectrumTapPort>`) extends `WebAudioPlayer` without modifying `PartMixBusPort` or breaking any existing test double.
- **ISP (`<= 4` methods):** `AudioSpectrumTapPort` defines `1` method (`sampleSpectrum`); `PassiveSpectrumTap` defines `3` methods (`attach`, `sample`, `dispose`); locked `web/src/editor/domain/ports.ts` remains untouched at `15` interfaces (`<= 4` methods each).
- **DIP & Ontology Firewall:** `web/src/playback/ports.ts` owns `AudioSpectrumTapPort` consumed by `WebAudioPlayer` and implemented by `WebAudioPartMixBusAdapter`; `web/src/editor/adapters/heroAuditionController.ts` owns its local `HeroAudioSpectrumFrame` mirror so `web_editor` has zero dependency on `web_playback`.

### 4.2 Frozen TypeScript Interface & Method Schemas

```ts
// 1. web/src/playback/ports.ts (appended; PartMixBusPort unchanged)
export interface AudioSpectrumFrame {
  readonly frequencyData: Uint8Array;
  readonly timeDomainData: Uint8Array;
  readonly sampleRate: number;
  readonly fftSize: number;
}

export interface AudioSpectrumTapPort {
  sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null;
}

// 2. web/src/playback/adapters/partMixBus.ts
export class WebAudioPartMixBusAdapter
  implements PartMixBusPort, TimbreFormantBusPort, HallReverbBusPort, AudioSpectrumTapPort
{
  sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null;
}

// 3. web/src/playback/webAudioPlayer.ts
export interface WebAudioPlayerDeps {
  // ...existing deps unchanged...
  readonly mixBus: PartMixBusPort &
    Partial<TimbreFormantBusPort> &
    Partial<HallReverbBusPort> &
    Partial<AudioSpectrumTapPort>;
}

export class WebAudioPlayer implements PlaybackPort, PlaybackQualityPort {
  sampleAudioFrame(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null;
}

// 4. web/src/editor/adapters/heroAuditionController.ts (zero imports from web/src/playback/**)
export interface HeroAudioSpectrumFrame {
  readonly frequencyData: Uint8Array;
  readonly timeDomainData: Uint8Array;
  readonly sampleRate: number;
  readonly fftSize: number;
}

export interface HeroAuditionRuntime {
  // ...existing callbacks unchanged...
  readonly sampleAudioFrame?: (
    freqOut?: Uint8Array,
    waveOut?: Uint8Array,
  ) => HeroAudioSpectrumFrame | null;
}

export class HeroAuditionController implements HeroAuditionCallbacks {
  public sampleAudioFrame(
    freqOut?: Uint8Array,
    waveOut?: Uint8Array,
  ): HeroAudioSpectrumFrame | null;
}

// 5. web/src/editor/adapters/editorShell.ts (erased type-only import of HeroAudioSpectrumFrame)
export function resolvePlaybackAudioFrameSampler(
  pbCtrl: PlaybackControlPort,
): ((freqOut?: Uint8Array, waveOut?: Uint8Array) => HeroAudioSpectrumFrame | null) | undefined;
```

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `playback-spectrum-hook` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single repository; zero new npm or Go dependencies (`package.json`, `package-lock.json`, `go.mod` untouched) |
| **Config (III)** | Frozen DSP constants (`DEFAULT_FFT_SIZE = 256`, `DEFAULT_SMOOTHING_TIME_CONSTANT = 0.82`, `DEFAULT_SAMPLE_RATE = 44100`) declared as named constants with zero ambient global config mutation |
| **Stateless Processes (VI)** | Zero module-level audio or buffer singletons; `PassiveSpectrumTap` and its reusable `Uint8Array<ArrayBuffer>` caches live per `WebAudioPartMixBusAdapter` instance |
| **Disposability (IX)** | Fault-isolated idempotent `dispose()` disconnects `masterOut`, `masterLimiter`, and `analyser` independently and clears all references; `WebAudioPlayer` and `HeroAuditionController` fence post-dispose reads |
| **Dev/Prod Parity (X)** | Headless Vitest mocks (missing `createAnalyser`, partial `AnalyserNode`, missing `sampleRate`) and live browsers share identical `null`-safe fallback behavior |
| **Deterministic Agent Contracts (XI)** | Exact exported symbol names, strict Charter Path Allowlist, ontology check (`0` diagnostics), and frozen `./scripts/goal-product-hero-audio-viz-oracle.sh` verification |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new or extended unit encapsulates concrete invariants and behavioral transitions — zero anemic `0`-method data structs are introduced (`AudioSpectrumFrame` and `HeroAudioSpectrumFrame` are readonly wire DTO projections at port boundaries, while all stateful and policy logic lives on behavioral objects):

- **Deep Module / Reusable Buffer Tap (`PassiveSpectrumTap` in `partMixBus.ts`):** Encapsulates five real invariants — dead-end passive `AnalyserNode` attachment (`fftSize = 256`, smoothing `0.82`), context-swap disconnect, zero-allocation `Uint8Array<ArrayBuffer>` cache reuse (`128` freq / `256` waveform), TS 5.8 `ArrayBuffer` caller-buffer validation with safe `sampleRate` defaults, and fault-isolated idempotent `dispose()` — behind a narrow 3-method interface (`attach`, `sample`, `dispose`).
- **Consumer-Owned Optional Port (`AudioSpectrumTapPort` in `playback/ports.ts`):** Narrow 1-method ISP port intersected optionally (`& Partial<AudioSpectrumTapPort>`) on `WebAudioPlayerDeps.mixBus`, following the established `TimbreFormantBusPort` / `HallReverbBusPort` pattern so core `PartMixBusPort` and legacy test doubles stay unchanged.
- **Session-Gated Coordinator (`HeroAuditionController` in `heroAuditionController.ts`):** Coordinates Ode to Joy audition compilation, monotonic `auditionGen` fencing, SATB spotlights, and live `sampleAudioFrame()` polling strictly gated by `!this.disposed && this.playing` with error containment.
- **Structural Anti-Corruption Adapter (`resolvePlaybackAudioFrameSampler` in `editorShell.ts`):** Translates a `PlaybackControlPort` dependency into a `this`-bound optional `HeroAuditionRuntime.sampleAudioFrame` callback via runtime structural feature detection, enforcing the `web_editor` -> `web_playback` ontology firewall and keeping `web/src/editor/domain/ports.ts` frozen at `15` interfaces.
- **Playback Facade (`WebAudioPlayer` in `webAudioPlayer.ts`):** Exposes `sampleAudioFrame(freqOut?, waveOut?)` with post-dispose lifecycle fencing while preserving transport-agnostic observability for chord audition and reverb decay.
