# 01. Destination Document — `web-audio-spectrum-tap-and-hero-hook`

> **Epic:** `web-audio-spectrum-tap-and-hero-hook` (`jiwa` — Goal `studio-home-product-hero-and-audio-viz`, `.bizwf/goals/studio-home-product-hero-and-audio-viz/charter.md`, Vertical Epic 1)  
> **Workflow Track:** `--type swe` (single bounded vertical slice across `web/src/playback/` and `web/src/editor/adapters/` with zero `pkg/core/**`, `web/src/editor/domain/ports.ts`, or `web/src/main.ts` edits)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `studio-home-product-hero-and-audio-viz` (`.bizwf/goals/studio-home-product-hero-and-audio-viz/charter.md`)
- **Rationale:** Establishes the passive Web Audio `AnalyserNode` spectrum tap in `WebAudioPartMixBusAdapter` and exposes `sampleAudioFrame` through `WebAudioPlayer`, `EditorShell`, and `HeroAuditionController` without touching `web/src/editor/domain/ports.ts` (`15` interfaces) or `web/src/main.ts`. Resolves `check:web-audio-analyser-tap` cleanly with deterministic unit tests before mounting the canvas visualizer and product-first hero UI in the subsequent epic(s) within the 3-epic budget.

## Target Paths

- `web/src/playback/ports.ts`
- `web/src/playback/adapters/partMixBus.ts`
- `web/src/playback/webAudioPlayer.ts`
- `web/src/editor/adapters/heroAuditionController.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`
- `web/src/playback/__tests__/webAudioPlayer.contract.test.ts`
- `web/src/editor/adapters/__tests__/heroAuditionController.test.ts`
- `docs/epics/web-audio-spectrum-tap-and-hero-hook/**`

## Verification Criteria

- `web/src/playback/ports.ts` defines an optional spectrum-tap contract (`AudioSpectrumFrame` + `AudioSpectrumTapPort` with `sampleSpectrum`) while `web/src/editor/domain/ports.ts` remains untouched at `15` exported interfaces.
- `WebAudioPartMixBusAdapter` in `web/src/playback/adapters/partMixBus.ts` attaches a passive side-branch `AnalyserNode` via `ctx.createAnalyser()` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) off the master bus without altering the dry/limiter-to-destination audio path, exposes `sampleSpectrum()`, degrades cleanly when `createAnalyser` is unavailable or context is closed, and disconnects the analyser in `dispose()`.
- `WebAudioPlayer` in `web/src/playback/webAudioPlayer.ts` exposes `sampleAudioFrame()` delegating safely to `mixBus.sampleSpectrum?.()` and returning `null` when unavailable or disposed.
- `HeroAuditionRuntime` and `HeroAuditionController` in `web/src/editor/adapters/heroAuditionController.ts` expose an optional `sampleAudioFrame` hook, wired from `EditorShell` (`web/src/editor/adapters/editorShell.ts`) via runtime feature detection on `this.deps.pbCtrl` without modifying `web/src/main.ts` or `web/src/editor/domain/ports.ts`.
- Unit tests in `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, and `heroAuditionController.test.ts` verify passive `AnalyserNode` attachment, live spectrum sampling, headless/missing-`createAnalyser` fallback, closed-context and post-dispose guards, `dispose()` cleanup, and controller passthrough.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, and `go test -race -count=1 ./pkg/core/...` pass, and `./scripts/goal-product-hero-audio-viz-oracle.sh` passes `check:web-audio-analyser-tap` and `check:ports-ontology-and-bundle-budget` with zero bundle-budget regression (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` split chunks).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters/__tests__/**`, `web/src/playback/__tests__/**`, `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/__tests__/**`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`jiwa`'s Studio Home audio visualizer (Epic 2 of `studio-home-product-hero-and-audio-viz`) needs real-time 4-band choral FFT energy and waveform data during live *Ode to Joy* audition playback, but today's playback pipeline is write-only:
1. **No Passive Spectrum Tap on Master Bus:** `WebAudioPartMixBusAdapter.ensureMasterBus` (`web/src/playback/adapters/partMixBus.ts`) routes `headroomTrim (0.42) -> limiter (-2 dB / 12:1) -> ctx.destination` with no `AnalyserNode` tap, leaving downstream UI code with zero access to live audio energy.
2. **No Safe Read Path Through `WebAudioPlayer`:** `WebAudioPlayer` (`web/src/playback/webAudioPlayer.ts`) exposes transport/rehearsal commands but has no `sampleAudioFrame()` read method and no optional `AudioSpectrumTapPort` on `WebAudioPlayerDeps.mixBus`.
3. **Locked Editor Port Boundary:** `web/src/editor/domain/ports.ts` is strictly frozen at `15` exported interfaces (enforced by the goal oracle) and `web/src/main.ts` passes `playback` directly as `pbCtrl`. Without structural runtime feature detection in `EditorShell` (`web/src/editor/adapters/editorShell.ts`) feeding `HeroAuditionRuntime` and `HeroAuditionController` (`web/src/editor/adapters/heroAuditionController.ts`), the lazy Studio Home hero cannot read live audio frames without violating port-count or cold-boot bundle guardrails.

### Target Outcome & Measurable Exit Criteria
Deliver a **zero-allocation, passive Web Audio `AnalyserNode` tap and editor-shell-to-hero passthrough hook** that lifts `./scripts/goal-product-hero-audio-viz-oracle.sh` from **`1/7` (`14.29%`)** to **`2/7` (`28.57%`)** (`check:web-audio-analyser-tap` + `check:ports-ontology-and-bundle-budget`) while keeping audio signal flow, entry-bundle size, `ports.ts`, Go core, and all existing tests green.

- **Measurable Exit Criteria:**
  1. **Playback Spectrum Tap Contract (`web/src/playback/ports.ts`):**
     - Define `AudioSpectrumFrame` (`frequencyData: Uint8Array`, `timeDomainData: Uint8Array`, `sampleRate: number`, `fftSize: number`) and optional `AudioSpectrumTapPort` (`sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null`).
     - Zero changes to `web/src/editor/domain/ports.ts` (remains `15` `export interface` blocks).
  2. **Passive Side-Branch `AnalyserNode` in `PartMixBus` (`web/src/playback/adapters/partMixBus.ts`):**
     - `WebAudioPartMixBusAdapter` implements `AudioSpectrumTapPort`.
     - Inside `ensureMasterBus(ctx)`, when `typeof ctx.createAnalyser === "function"`, create a passive `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) and connect `tapSource.connect(analyser)` where `tapSource = limiter ?? headroomTrim`. Never connect `analyser` to `ctx.destination` and never alter the `headroomTrim -> limiter -> ctx.destination` (or `headroomTrim -> ctx.destination`) audio path.
     - `sampleSpectrum(freqOut?, waveOut?)` returns `null` without creating an `AudioContext` if no analyser exists, context is closed (`ctx.state === "closed"`), or sampling throws; otherwise populates pre-allocated reusable buffers (or caller-provided buffers) via `getByteFrequencyData` and `getByteTimeDomainData` and returns the `AudioSpectrumFrame`.
     - `dispose()` disconnects `this.analyser` idempotently inside `try/catch` and clears analyser and reusable buffer references.
  3. **Safe Facade Delegation in `WebAudioPlayer` (`web/src/playback/webAudioPlayer.ts`):**
     - Extend `WebAudioPlayerDeps.mixBus` with `& Partial<AudioSpectrumTapPort>` (preserving 100% compatibility with existing test harnesses).
     - Expose `sampleAudioFrame(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null` returning `null` when disposed or when `this.mixBus.sampleSpectrum` is absent.
  4. **Zero-Port-Bloat Hero Hook Wiring (`heroAuditionController.ts`, `editorShell.ts`):**
     - Add optional `readonly sampleAudioFrame?: (freqOut?: Uint8Array, waveOut?: Uint8Array) => AudioSpectrumFrame | null` (using a local/structural frame type in `editor/adapters/` so `editorShell.ts` requires zero new runtime imports from `web/src/playback/**`) to `HeroAuditionRuntime`.
     - Expose `sampleAudioFrame(freqOut?, waveOut?)` on `HeroAuditionController` returning `null` when `disposed`, `!playing`, or runtime hook is absent.
     - Wire `sampleAudioFrame` inside `EditorShell`'s `heroAuditionRuntime` literal via runtime feature detection on `this.deps.pbCtrl` without modifying `web/src/main.ts` or `web/src/editor/domain/ports.ts`.
  5. **Deterministic Unit Tests & Oracle Gates:**
     - Add unit tests in `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, and `heroAuditionController.test.ts`.
     - `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks), and `./scripts/goal-product-hero-audio-viz-oracle.sh` pass `check:web-audio-analyser-tap` and `check:ports-ontology-and-bundle-budget`.

### Core Architectural Invariants (Non-Negotiable)
1. **Strictly Passive Audio Graph Side-Branch:** `AnalyserNode` is connected as a dead-end tap (`(limiter ?? headroomTrim).connect(analyser)`) and is **never** inserted in series before `ctx.destination` or connected to `ctx.destination`. Audio output, headroom (`0.42`), and limiter (`-2 dB / 12:1`) behavior remain bit-for-bit unchanged.
2. **Zero Eager `AudioContext` Creation:** Calling `sampleSpectrum()` or `sampleAudioFrame()` before user interaction must never construct or resume an `AudioContext`; it simply returns `null`.
3. **Locked Editor Ports & Zero Entry-Bundle Bloat:** `web/src/editor/domain/ports.ts` stays at `15` exported interfaces, `web/src/main.ts` stays untouched, and `web/dist/assets/index-*.js` remains `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` split chunks).
4. **Hard Charter Path Guardrails:** Zero edits to `pkg/core/**`, `docs/ontology.cue`, `web/package.json`, `web/package-lock.json`, `scripts/goal-product-hero-audio-viz-oracle.sh`, `scripts/goal-verify.sh`, or `.bizwf/goals/**`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires targeted TypeScript playback adapter, facade, controller/shell wiring, and Vitest unit tests.
- **`fe_needed: false`**: Pure Web Audio DSP tap and headless Vitest unit tests; Canvas rendering (`heroAudioVisualizer.ts`), product-first hero copy/CSS (`emptyPresetView.ts`, `editor.css`), and Playwright E2E (`studio-home-landing.spec.ts`) are scoped to subsequent epic(s) in this goal.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. A passive `AnalyserNode` side-branch and synchronous `sampleSpectrum()` / `sampleAudioFrame()` polling add zero new state machines, async transitions, or approval gates; lifecycle follows existing `PartMixBus` master-bus creation/disposal and `HeroAuditionController` playing/disposed flags.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/playback/ports.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/liveRuntime.ts`, `web/src/main.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`, and `web/src/playback/__tests__/harness.ts` surfaced **six concrete technical traps** for Stage 2 to freeze before coding:

1. **Charter vs. Consumer API Shape Tension (`sampleSpectrum(freqOut, waveOut): boolean` vs. `sampleAudioFrame(): AudioSpectrumFrame | null` & `sampleRate`/`fftSize` Metadata):**
   - *Empirical finding:* The charter mentions `sampleSpectrum(freqOut, waveOut): boolean`, while the epic verification criteria specify `WebAudioPlayer.sampleAudioFrame()` returning `null` when unavailable or disposed. Furthermore, Epic 2's 4-band choral FFT visualizer (**Bass** 80–260 Hz, **Tenor** 140–520 Hz, **Alto** 220–880 Hz, **Soprano** 330–1800 Hz) must compute `binHz = i * sampleRate / fftSize` where `sampleRate` varies across devices (44.1 kHz vs. 48 kHz), AND must avoid allocating fresh `Uint8Array`s at 60 fps.
   - *Challenge:* Returning only `boolean` forces Epic 2 to guess `sampleRate = 44100` (introducing ~9% frequency-band drift on 48 kHz hardware) and duplicates buffer-sizing logic; allocating new typed arrays per call causes GC churn in `rAF`.
   - *Required Stage 2 Decision:* Freeze `AudioSpectrumFrame` (`{ readonly frequencyData: Uint8Array; readonly timeDomainData: Uint8Array; readonly sampleRate: number; readonly fftSize: number }`) and `sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null` using lazily pre-allocated reusable `Uint8Array(analyser.frequencyBinCount)` buffers on `WebAudioPartMixBusAdapter` when caller buffers are omitted (and honoring caller-provided buffers when length `>= frequencyBinCount`).

2. **Post-Limiter Side-Branch Tap Point & `loaderAndMixBus.test.ts` AC-4/AC-5 Invariants (`partMixBus.ts:554-572`):**
   - *Empirical finding:* `loaderAndMixBus.test.ts` AC-4 asserts `expect(headroomTrim.connect).toHaveBeenCalledWith(limiter)`, `expect(headroomTrim.connect).not.toHaveBeenCalledWith(env.ctx.destination)`, and `expect(limiter.connect).toHaveBeenCalledWith(env.ctx.destination)`. Meanwhile, `createFakeAudioEnv()` currently has **no** `createAnalyser` mock.
   - *Challenge:* Connecting `analyser` in series between `headroomTrim` and `limiter` (or `limiter` and `destination`) would break AC-4 and alter signal integrity; forgetting to handle missing `createAnalyser` would break all existing `loaderAndMixBus.test.ts` tests.
   - *Required Stage 2 Decision:* Freeze the parallel passive side-branch `tapSource = limiter ?? headroomTrim; tapSource.connect(analyser)` with `analyser.fftSize = 256`, `analyser.smoothingTimeConstant = 0.82`, and zero downstream connection from `analyser`. Verify `dispose()` disconnects `masterOut`, `masterLimiter`, and `analyser` independently inside separate `try/catch` blocks so a throw on one node never skips disconnecting the others.

3. **Autoplay Safety, Closed-Context Guard & Partial-Mock Resilience:**
   - *Empirical finding:* `ensureMasterBus(ctx)` is lazy; `sampleSpectrum()` may be invoked before `ensurePartBus()`/`getMasterNode()`, after `dispose()`, when `ctx.state === "closed"`, or in headless/partial Web Audio mocks where `getByteFrequencyData` or `getByteTimeDomainData` is missing or throws.
   - *Challenge:* Calling `this.session.getAudioContext()` to eagerly create a master bus inside `sampleSpectrum()` would violate browser autoplay policy and cold-boot silence invariants; omitting a `ctx.state === "closed"` guard can leak stale FFT bytes after context close.
   - *Required Stage 2 Decision:* Freeze that `sampleSpectrum()` never constructs an `AudioContext` or master bus; it returns `null` whenever `!this.analyser || !this.masterCtx || this.masterCtx.state === "closed"`, and wraps analyser reads in a defensive guard returning `null` if sampling fails.

4. **Confirmed Live `pbCtrl` Identity & Zero-Import Structural Feature Detection (`main.ts:76`, `editorShell.ts:385`):**
   - *Empirical finding:* `web/src/main.ts:76` passes the live `WebAudioPlayer` instance directly as `pbCtrl: playback` (not a wrapper proxy). `EditorShell` is bundled in the cold-boot entry chunk `index-*.js`, while `web/src/editor/domain/ports.ts` is frozen at `15` interfaces.
   - *Challenge:* Importing runtime code from `web/src/playback/**` into `editorShell.ts` risks architecture-boundary violations or bundle coupling; adding a new interface to `ports.ts` immediately fails `check:ports-ontology-and-bundle-budget`.
   - *Required Stage 2 Decision:* Freeze structural runtime feature detection on `this.deps.pbCtrl` in `editorShell.ts` (checking `typeof (pbCtrl as AudioFrameSamplerLike).sampleAudioFrame === "function"` and binding `() => sampler.sampleAudioFrame!()`) using a local structural interface (`HeroAudioSpectrumFrame` / `AudioFrameSamplerLike`) with zero runtime imports from `web/src/playback/**` and zero edits to `ports.ts` or `main.ts`.

5. **`HeroAuditionController` State Gating & Keeping `emptyPresetView.ts` Untouched in Epic 1:**
   - *Empirical finding:* `HeroAuditionController implements HeroAuditionCallbacks` (defined in `emptyPresetView.ts:11-16`). Adding `public sampleAudioFrame(...)` on `HeroAuditionController` is valid TypeScript without touching `emptyPresetView.ts`, keeping `emptyPresetView.ts` cleanly deferred to Epic 2.
   - *Challenge:* If `HeroAuditionController.sampleAudioFrame()` forwards to `this.runtime.sampleAudioFrame()` even when `this.playing === false` or `this.disposed === true`, an idle or stopped Studio Home could accidentally sample residual tail audio from another playback session.
   - *Required Stage 2 Decision:* Freeze that `HeroAuditionController.sampleAudioFrame()` returns `null` whenever `this.disposed || !this.playing || !this.runtime.sampleAudioFrame`, and keep `emptyPresetView.ts` untouched in Epic 1 (Epic 2 widens `HeroAuditionCallbacks` when wiring `HeroAudioVisualizer`).

6. **Backwards-Compatible Test Harnesses & Complete Unit Verification Matrix:**
   - *Empirical finding:* `web/src/playback/__tests__/harness.ts` creates a fake `mixBus` typed as `PartMixBusPort & TimbreFormantBusPort` without `AudioSpectrumTapPort`, and `heroAuditionController.test.ts` constructs `HeroAuditionRuntime` without `sampleAudioFrame`.
   - *Challenge:* Making `sampleSpectrum` required on `PartMixBusPort` or `sampleAudioFrame` required on `HeroAuditionRuntime` would cause unnecessary churn across unrelated playback and editor tests.
   - *Required Stage 2 Decision:* Keep `AudioSpectrumTapPort` a separate optional interface intersected via `& Partial<AudioSpectrumTapPort>` on `WebAudioPlayerDeps.mixBus` (matching `TimbreFormantBusPort` and `HallReverbBusPort`), keep `sampleAudioFrame?` optional on `HeroAuditionRuntime`, and add focused tests in `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, and `heroAuditionController.test.ts`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Targeted Unit Tests (`npm --prefix web run test`):** Vitest passes across `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, `heroAuditionController.test.ts`, and the full existing suite, proving passive `AnalyserNode` topology (`fftSize = 256`, `smoothingTimeConstant = 0.82`, non-destination connection), live sampling + reusable buffers, missing-`createAnalyser` and closed-context `null` fallback, idempotent `dispose()`, `WebAudioPlayer` delegation & post-dispose `null`, and `HeroAuditionController` passthrough & stopped/disposed gating.
2. **Gate 2 — Typecheck, Build, Bundle Budget & Go Core Regression:** `npm --prefix web run typecheck`, `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks), and `go test -race -count=1 ./pkg/core/...` all pass.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-product-hero-audio-viz-oracle.sh`):** Reports `[PASS] check:web-audio-analyser-tap` and `[PASS] check:ports-ontology-and-bundle-budget` (`>= 2/7`, `BIZWF_ORACLE_METRIC >= 28.57`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`web-audio-spectrum-tap-and-hero-hook` — Vertical Epic 1):**
- `AudioSpectrumFrame` and `AudioSpectrumTapPort` in `web/src/playback/ports.ts`.
- Passive side-branch `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`), `sampleSpectrum()`, closed/headless guards, and `dispose()` cleanup in `web/src/playback/adapters/partMixBus.ts`.
- `sampleAudioFrame()` safe delegation and post-dispose `null` guard in `web/src/playback/webAudioPlayer.ts`.
- Optional `sampleAudioFrame` on `HeroAuditionRuntime` and `HeroAuditionController` (`web/src/editor/adapters/heroAuditionController.ts`), wired via structural runtime feature detection on `this.deps.pbCtrl` in `web/src/editor/adapters/editorShell.ts`.
- Deterministic unit tests in `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, and `heroAuditionController.test.ts`.

**Explicitly Out of Scope (Deferred to Vertical Epics 2–3 of this Goal):**
- Canvas renderer (`web/src/editor/adapters/heroAudioVisualizer.ts`), 4-band SATB FFT ribbon/ring drawing, `rAF` visibility pause, and `prefers-reduced-motion` static equilibrium rendering.
- Product-first Studio Home hero copy, `Get Started` / `Try Ode to Joy` dual CTAs, and `HeroAuditionCallbacks` widening in `web/src/editor/adapters/emptyPresetView.ts`.
- Full-viewport hero and visualizer canvas styling in `web/src/styles/editor.css`.
- Playwright E2E assertions in `web/e2e/studio-home-landing.spec.ts`.
- Any edits to `web/src/main.ts`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, `docs/ontology.cue`, `web/package.json`, `web/package-lock.json`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.

### Planned Domain Fan-Out (Post-Design)
1. `playback-spectrum-hook` (`web/src/playback/ports.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, plus `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, and `heroAuditionController.test.ts`): Single cohesive domain owning the passive `AnalyserNode` tap, safe `WebAudioPlayer` delegation, structural `EditorShell` -> `HeroAuditionController` passthrough, and unit verification suite without cross-domain contract bounce.

---

## Nominated Research Council Experts

`nominated_personas: [web-audio-dsp-architect, typescript-port-boundary-architect, playback-regression-auditor]`

1. **`web-audio-dsp-architect`**: Freezes the passive side-branch `AnalyserNode` topology (`(limiter ?? headroomTrim).connect(analyser)` with zero destination output), FFT parameters (`fftSize = 256`, `smoothingTimeConstant = 0.82`), zero-allocation reusable `Uint8Array` buffer strategy with `sampleRate`/`fftSize` metadata, closed-context/autoplay guards, and idempotent `dispose()` cleanup.
2. **`typescript-port-boundary-architect`**: Audits the `AudioSpectrumTapPort` interface in `web/src/playback/ports.ts`, optional `WebAudioPlayerDeps.mixBus` typing, structural runtime feature detection on `this.deps.pbCtrl` in `editorShell.ts` (zero `web/src/playback/**` runtime imports, zero edits to `web/src/editor/domain/ports.ts` at `15` interfaces or `web/src/main.ts`), and `HeroAuditionController` state gating.
3. **`playback-regression-auditor`**: Audits `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, `heroAuditionController.test.ts`, and `harness.ts` compatibility, verifies AC-4/AC-5 master bus assertions stay green, and enforces entry-bundle size (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks) and charter path guardrails.
