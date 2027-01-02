# 02b. Epic PRD — `web-audio-spectrum-tap-and-hero-hook`

> **Epic:** `web-audio-spectrum-tap-and-hero-hook` (`jiwa` — Goal `studio-home-product-hero-and-audio-viz`, Vertical Epic 1 of 3)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:studio-home-product-hero-and-audio-viz`, human charter approved)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`  
> **Planned Bounded Domain:** `playback-spectrum-hook` (single cohesive slice across playback ports, mix bus, player facade, editor shell, hero audition controller, and unit tests)  
> **Research Council Roster:** Product Manager, Software Architect, Web Audio DSP Architect, TypeScript Port Boundary Architect, Playback Regression Auditor

---

## In Three Sentences

Today's Web Audio playback pipeline in Jiwa is write-only, so the upcoming Studio Home audio visualizer cannot read live frequency or waveform energy during choral playback. This epic adds a strictly passive analyser tap on the master mix bus and exposes a safe, zero-allocation frame reader through the player facade, editor shell, and hero audition controller. We preserve bit-for-bit audio routing, keep the fifteen locked editor ports untouched, and add zero runtime dependencies to the cold-boot bundle.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Lift product-hero oracle from `1/7` (`14.29%`) to `2/7` (`28.57%`) |
| **Audio Topology** | Dead-end side-branch `AnalyserNode` (`fftSize = 256`, smoothing `0.82`) |
| **Buffer Strategy** | Lazy reusable buffers (`128` freq bytes, `256` waveform bytes) |
| **Boundary Safety** | Zero editor-to-playback imports; `ports.ts` stays at `15` interfaces |
| **Bundle Impact** | `<= 250 B` raw on entry chunk (`100 KB` baseline vs `160 KB` limit) |
| **State Diagram** | `state_diagram_needed: false` (no new state machines or async gates) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 2 of the product-hero goal will paint four live choral ribbons and a resonance halo behind the Studio Home stage. Three structural gaps block that renderer today:

1. **Write-only master bus:** The master mix bus (`partMixBus.ts`) trims headroom and limits peaks directly into the audio destination with no passive analyser branch.
2. **No safe player readout:** The playback facade (`webAudioPlayer.ts`) exposes transport and rehearsal controls but provides no safe method to sample spectrum frames or guard against post-dispose reads.
3. **Frozen editor boundary:** The editor domain ports file (`ports.ts`) is locked at fifteen exported interfaces, and ontology rules forbid importing playback modules inside the editor layer.

### Concrete Worked Example (First Visit, Live Audition Sampling & Clean Teardown)

1. **Cold boot stays silent:** Choir director Maya opens `/` on a `1440x900` laptop. Any early poll to `sampleAudioFrame()` returns `null` immediately without constructing an `AudioContext` or triggering autoplay warnings.
2. **Audition creates the passive tap:** Maya clicks **Audition** on Studio Home, unlocking audio and building the master bus (`headroomTrim -> limiter -> destination`). The adapter attaches a dead-end `AnalyserNode` off the limiter output without changing audio gain or routing.
3. **Zero-allocation frame polling:** While auditioning at `60` frames per second, the hero controller forwards `sampleAudioFrame()` to the player and mix bus. The bus fills its reusable `128`-byte frequency and `256`-byte waveform buffers and returns live metadata (`sampleRate`, `fftSize = 256`).
4. **Stop or leave home gates immediately:** Maya clicks **Stop** or opens the full score. The hero controller immediately returns `null` from `sampleAudioFrame()`, preventing residual tail audio from bleeding across sessions.
5. **Dispose releases cleanly:** On session teardown, the mix bus disconnects the analyser in an isolated error boundary, clears cached buffers, and ensures repeated disposal stays idempotent.

### Target Consumers & Personas

| Consumer | Environment | Core Job-to-Be-Done | Epic Value Delivered |
| :--- | :--- | :--- | :--- |
| **Visualizer Renderer (Epic 2)** | Browser `rAF` loop | Read 4-band FFT and waveform at `60` fps | Zero-GC frame reader with true `sampleRate` |
| **First-Time Visitor (Maya)** | Desktop or mobile | Hear clean choral audio with zero glitches | Strictly passive tap with unchanged limiter path |
| **Headless & CI Runners** | Vitest and Playwright | Run deterministic tests without audio hardware | Graceful `null` fallback on missing or closed audio |

### Measurable Exit Criteria

1. **Oracle `2/7` (`28.57%`):** Running `./scripts/goal-product-hero-audio-viz-oracle.sh` passes both `check:web-audio-analyser-tap` and `check:ports-ontology-and-bundle-budget`.
2. **Zero Signal or Regression Drift:** All existing playback, mix-bus, and editor unit suites stay green alongside new deterministic tap, facade, and wiring tests.
3. **Locked Architecture & Bundle Budget:** `ports.ts` stays untouched at `15` exported interfaces, Go core tests pass with race detection, and the entry bundle stays under `160 KB` raw and `60 KB` gzipped across at least `4` chunks.
4. **Strict Charter Path Compliance:** Every modified file remains strictly inside the charter allowlist, with zero edits to forbidden, protected, or deferred Epic 2–3 files.

---

## 2. Research Council Decisions (Resolving All 8 Empirical Traps)

Every decision below is grounded in direct audits by the Web Audio DSP Architect, TypeScript Port Boundary Architect, and Playback Regression Auditor. Zero edits to Go core, editor domain ports, or application bootstrap are required.

### Decision 1: Strictly Passive Side-Branch `AnalyserNode` & Context-Swap Cleanup

- **Dead-end tap point:** Inside `ensureMasterBus(ctx)` in `partMixBus.ts`, preserve the existing dry-to-destination routing bit for bit (`headroomTrim (0.42) -> limiter (-2 dB / 12:1) -> destination`, or `headroomTrim -> destination` when no compressor exists).
- **Parallel attachment:** When `createAnalyser` is a function on the context, create an analyser with `fftSize = 256` and `smoothingTimeConstant = 0.82`, then connect `tapSource = masterLimiter ?? headroomTrim` to the analyser inside a `try/catch` block.
- **Never sum to output:** Never call `analyser.connect(...)` and never place the analyser in series. Because an `AnalyserNode` is an automatic pull node in Web Audio, tapping the limiter output analyzes live audio with zero gain or latency impact.
- **Context-swap teardown:** If `ensureMasterBus(ctx)` rebuilds for a new `AudioContext` (`masterCtx !== ctx`), disconnect any previous analyser in its own `try/catch` and reset the analyser and reusable buffer fields before constructing the new bus.

### Decision 2: Accurate Buffer Lengths, Zero-Allocation Reuse & TypeScript 5.8 Safety

- **Correct waveform length (destination doc correction):** Web Audio writes `frequencyBinCount` (`128`) bytes to `getByteFrequencyData` and `fftSize` (`256`) bytes to `getByteTimeDomainData`. Sizing the waveform buffer to `128` bytes would silently truncate half the window, so internal buffers must be sized to `binCount` (`128`) and `fftSize` (`256`) respectively.
- **Safe dimension and sample-rate fallbacks:** Partial test mocks omit `ctx.sampleRate` or `analyser.frequencyBinCount`. Derive `fftSize` (default `256`), `binCount` (default `Math.max(1, Math.floor(fftSize / 2))`), and `sampleRate` (positive finite `masterCtx.sampleRate`, else `44100`) defensively.
- **TypeScript 5.8 `ArrayBuffer` type guard:** TypeScript `5.8.3` requires `Uint8Array<ArrayBuffer>` for `AnalyserNode` byte methods, rejecting bare `Uint8Array` under strict mode. Keep public port parameters as `Uint8Array` for ergonomic callers, type internal reusable buffers as `Uint8Array<ArrayBuffer> | null`, and narrow caller buffers via an `ArrayBuffer` type guard (`buf.length >= minLen && buf.buffer instanceof ArrayBuffer`) with zero `as` casts and automatic fallback to internal buffers when undersized or backed by `SharedArrayBuffer`.
- **Zero per-frame TypedArray allocation:** Lazily allocate the internal frequency and waveform arrays once per analyser size and reuse them on subsequent `sampleSpectrum()` calls when caller buffers are omitted.

### Decision 3: Autoplay Safety, Defensive Guards & Fault-Isolated `dispose()`

- **Zero eager `AudioContext` creation:** `WebAudioSessionAdapter.getAudioContext()` constructs an `AudioContext` on first call. Therefore `sampleSpectrum()` must never call `session.getAudioContext()` or `ensureMasterBus()`; it inspects only cached `analyser` and `masterCtx` fields and returns `null` when absent.
- **Closed-context and partial-mock guards:** Return `null` whenever `!analyser`, `!masterCtx`, or `masterCtx.state === "closed"`. Verify both `getByteFrequencyData` and `getByteTimeDomainData` are functions and wrap reads in `try/catch`, returning `null` on failure.
- **Fault-isolated idempotent teardown:** Disconnect the analyser in its own separate `try/catch` inside `dispose()`, independent of `masterOut` and `masterLimiter`, so an error disconnecting one node never skips disconnecting the others. Clear `analyser`, `freqBuf`, and `waveBuf` references so repeated disposal and post-dispose reads are safe no-ops.

### Decision 4: Optional `WebAudioPlayer` Delegation & Post-Dispose Guard

- **Backward-compatible dependency typing:** Intersect `WebAudioPlayerDeps.mixBus` with `Partial<AudioSpectrumTapPort>` (matching existing optional formant and reverb bus ports). Do not add `sampleSpectrum` to `PartMixBusPort` so `harness.ts` and unrelated playback tests stay untouched.
- **Facade method behavior:** Add `sampleAudioFrame(freqOut?, waveOut?)` on `WebAudioPlayer` returning `null` when `session.internalTransportState === "disposed"`, otherwise delegating to `mixBus.sampleSpectrum?.(freqOut, waveOut) ?? null`.
- **No transport-state gate on player:** Keep the player method active regardless of transport state so contract tests, chord audition, and reverb tail decay remain observable; Studio Home isolation is enforced in `HeroAuditionController`.

### Decision 5: Ontology-Safe Structural Feature Detection & Hero Controller Gating

- **Zero cross-domain imports:** Repo ontology rules (`docs/ontology.cue`) restrict `web/src/editor/**` imports strictly to `web/src/contracts/**`. Mirror the frame shape locally as `HeroAudioSpectrumFrame` in `heroAuditionController.ts` with zero imports from `web/src/playback/**`.
- **Strict hero playback gating:** Add optional `sampleAudioFrame` on `HeroAuditionRuntime` and a public `sampleAudioFrame(freqOut?, waveOut?)` method on `HeroAuditionController`. Return `null` whenever `disposed`, `!playing`, or the runtime hook is absent, and wrap delegation in `try/catch` so a sampling error never breaks downstream animation frames.
- **Bound runtime feature detection in `EditorShell`:** Inside `editorShell.ts`, import only the erased type `HeroAudioSpectrumFrame` from `heroAuditionController.ts` (preserving lazy chunking) and check `typeof sampler.sampleAudioFrame === "function"` on `this.deps.pbCtrl`. Call `sampler.sampleAudioFrame(freqOut, waveOut)` as a method on the object so `this` remains bound to the live `WebAudioPlayer` instance.
- **Zero edits to locked files:** Keep `ports.ts` (`15` interfaces), `main.ts`, `liveRuntime.ts`, `lazyStudioPanels.ts`, and `emptyPresetView.ts` completely untouched in Epic 1.

### Decision 6: Charter-Compliant Test Placement & Existing Suite Compatibility

- **Critical path-guardrail rule:** `web/src/editor/__tests__/editorShell.test.ts` sits outside the charter allowlist (`web/src/editor/adapters/__tests__/**`). Do **not** edit `editorShell.test.ts`; place the end-to-end `EditorShell` -> `HeroAuditionController` wiring test (`T10`) inside `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, which is allowlisted and already mounts `EditorShell`.
- **Preserve existing mocks and assertions:** Keep `createAnalyser` opt-in inside `loaderAndMixBus.test.ts` so existing AC-4 and AC-5 assertions run unchanged. Keep `sampleSpectrum` opt-in inside `playback/__tests__/harness.ts` so all existing contract and leak tests stay green without churn.

### Decision 7: Downstream Epic 2 DSP Handoff Notes (`fftSize = 256`)

Epic 1 freezes `fftSize = 256` and `smoothingTimeConstant = 0.82` per charter. Epic 2's canvas visualizer (`heroAudioVisualizer.ts`) must account for four physical FFT properties:

1. **Exclude DC bin `0`:** At `44.1 kHz` (`172.3 Hz/bin`) and `48 kHz` (`187.5 Hz/bin`), clamp `loBin >= 1` so DC offset never contaminates Bass (`80–260 Hz`).
2. **Guard high sample rates (`96 kHz`):** Clamp `hiBin = Math.min(binCount - 1, Math.max(loBin, Math.round(hiHz / binHz)))` so every band averages at least one valid bin.
3. **Differentiate overlapping low bands:** Because Bass maps to bin `1` at `fftSize = 256`, compute bins from `frame.sampleRate / frame.fftSize` and combine band weighting with active spotlight state for distinct four-ribbon motion.
4. **Poll at most once per animation frame:** Web Audio applies `smoothingTimeConstant` per `getByteFrequencyData()` call, so Epic 2 must call `sampleAudioFrame()` once per `rAF` tick and share that frame across all ribbons and the hub ring.

---

## 3. Frozen Type & Module Contracts

### Playback Layer Contracts

| Symbol | File | Contract Summary |
| :--- | :--- | :--- |
| `AudioSpectrumFrame` | `playback/ports.ts` | Readonly `frequencyData`, `timeDomainData`, `sampleRate`, `fftSize` |
| `AudioSpectrumTapPort` | `playback/ports.ts` | `sampleSpectrum(freqOut?, waveOut?): AudioSpectrumFrame or null` |
| `WebAudioPartMixBusAdapter` | `playback/adapters/partMixBus.ts` | Passive `AnalyserNode`, lazy buffers, guards, isolated `dispose()` |
| `WebAudioPlayer.sampleAudioFrame` | `playback/webAudioPlayer.ts` | Post-dispose `null` guard plus optional `mixBus.sampleSpectrum` call |

### Editor Adapter Contracts (Zero `playback/**` Imports)

| Symbol | File | Contract Summary |
| :--- | :--- | :--- |
| `HeroAudioSpectrumFrame` | `editor/adapters/heroAuditionController.ts` | Local structural mirror matching `AudioSpectrumFrame` fields |
| `HeroAuditionRuntime.sampleAudioFrame` | `editor/adapters/heroAuditionController.ts` | Optional callback forwarding `(freqOut?, waveOut?)` |
| `HeroAuditionController.sampleAudioFrame` | `editor/adapters/heroAuditionController.ts` | Returns `null` unless playing and undisposed; catch-guarded |
| `EditorShell` `heroAuditionRuntime` | `editor/adapters/editorShell.ts` | Bound feature detection on `this.deps.pbCtrl`; type-only import |

---

## 4. User Stories & Falsifiable Acceptance Criteria

### User Stories

- **US-1 (Passive Audio Analysis):** As a musician auditioning *Ode to Joy*, I want spectrum analysis attached passively off the master limiter so audio quality, gain staging, and offline reliability never degrade.
- **US-2 (Zero-Allocation Visualizer Input):** As the Epic 2 Studio Home visualizer, I want a single `sampleAudioFrame()` hook returning live frequency bins, full-window waveform bytes, `sampleRate`, and `fftSize` without per-frame allocations.
- **US-3 (Autoplay & Lifecycle Isolation):** As a browser user visiting Studio Home before interacting, I want idle polling to return `null` without creating an `AudioContext` and to stop immediately when audition ends or disposes.
- **US-4 (Boundary & Bundle Discipline):** As a maintainer of Jiwa's clean architecture, I want the tap wired without widening `ports.ts`, editing `main.ts`, violating ontology import rules, or bloating the cold-boot JS bundle.

### Acceptance Criteria (`AC-1` – `AC-9`)

1. **`AC-1` (Playback Spectrum Port):** `web/src/playback/ports.ts` exports `AudioSpectrumFrame` (`frequencyData`, `timeDomainData`, `sampleRate`, `fftSize`) and `AudioSpectrumTapPort` (`sampleSpectrum`), leaving `PartMixBusPort` and `web/src/editor/domain/ports.ts` (`15` interfaces) untouched.
2. **`AC-2` (Passive Side-Branch Topology):** `WebAudioPartMixBusAdapter` attaches a passive `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) off `masterLimiter ?? headroomTrim` with zero downstream connections from the analyser, leaving dry and limiter-to-destination routing unchanged.
3. **`AC-3` (Buffer Sizing & Zero-Allocation Reuse):** `sampleSpectrum()` populates `frequencyBinCount` (`128`) frequency bytes and `fftSize` (`256`) waveform bytes, reuses internal `Uint8Array<ArrayBuffer>` instances across calls when caller buffers are omitted, honors valid `ArrayBuffer`-backed caller buffers, and defaults invalid `sampleRate` to `44100`.
4. **`AC-4` (Autoplay, Closed-Context, Mock & Dispose Guards):** `sampleSpectrum()` never creates an `AudioContext`, returns `null` before master-bus creation, when `createAnalyser` is absent, when `ctx.state === "closed"`, when reads throw, or after `dispose()`. `dispose()` disconnects the analyser in an independent `try/catch` and clears cached references idempotently.
5. **`AC-5` (`WebAudioPlayer` Delegation):** `WebAudioPlayerDeps.mixBus` accepts `Partial<AudioSpectrumTapPort>`, and `WebAudioPlayer.sampleAudioFrame(freqOut?, waveOut?)` forwards both arguments when available, returns `null` when absent, and returns `null` without invoking `mixBus.sampleSpectrum` after `dispose()`.
6. **`AC-6` (`HeroAuditionController` Gating):** `HeroAuditionRuntime` defines optional `sampleAudioFrame` using local `HeroAudioSpectrumFrame` (zero `playback/**` imports), and `HeroAuditionController.sampleAudioFrame()` delegates only when `playing && !disposed`, returning `null` while idle, loading, stopped, disposed, unhooked, or if the hook throws.
7. **`AC-7` (`EditorShell` Feature Detection Wiring):** `EditorShell` wires `heroAuditionRuntime.sampleAudioFrame` via bound runtime feature detection on `this.deps.pbCtrl` with zero runtime imports from `playback/**` or `heroAuditionController.ts`, and zero edits to `main.ts`, `liveRuntime.ts`, `lazyStudioPanels.ts`, or `emptyPresetView.ts`.
8. **`AC-8` (Deterministic Unit Coverage):** Vitest passes `100%` with new deterministic tests in `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts`, `heroAuditionController.test.ts`, and `lazyStudioPanels.test.ts` (T10 `EditorShell` wiring test), keeping all existing AC-4, AC-5, contract, and leak tests green.
9. **`AC-9` (Oracle, Build, Core & Guardrail Verification):** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` (`index-*.js <= 160 KB` raw and `<= 60 KB` gzipped, `>= 4` chunks) pass, and `./scripts/goal-product-hero-audio-viz-oracle.sh` passes `check:web-audio-analyser-tap` and `check:ports-ontology-and-bundle-budget` (`>= 2/7`, `BIZWF_ORACLE_METRIC >= 28.57`).

---

## 5. Bounded Domain Plan, Charter Guardrails & Verification Matrix

### Single Bounded Domain (`playback-spectrum-hook`)

- **Domain ID:** `playback-spectrum-hook`
- **Phase 1 (Playback Tap & Facade):** Add `AudioSpectrumFrame` and `AudioSpectrumTapPort` in `web/src/playback/ports.ts`, implement the passive analyser tap and guards in `web/src/playback/adapters/partMixBus.ts`, and add `sampleAudioFrame()` in `web/src/playback/webAudioPlayer.ts`.
- **Phase 2 (Editor Shell & Hero Hook):** Add `HeroAudioSpectrumFrame`, optional `HeroAuditionRuntime.sampleAudioFrame`, and gated `HeroAuditionController.sampleAudioFrame()` in `heroAuditionController.ts`; wire bound feature detection on `pbCtrl` in `editorShell.ts`.
- **Phase 3 (Deterministic Tests & Oracle Gate):** Add unit tests in `loaderAndMixBus.test.ts`, `webAudioPlayer.contract.test.ts` (plus opt-in hook in `harness.ts`), `heroAuditionController.test.ts`, and `lazyStudioPanels.test.ts` (T10), then verify Go core, typecheck, Vitest, bundle budget, and goal oracle.

### Charter Path Guardrails

| Guardrail | Paths |
| :--- | :--- |
| **Epic 1 Write Set** | `playback/ports.ts`, `partMixBus.ts`, `webAudioPlayer.ts`, `heroAuditionController.ts`, `editorShell.ts`, allowlisted tests, `docs/epics/**` |
| **Outside Allowlist** | `editor/__tests__/editorShell.test.ts`, `lazyStudioPanels.ts`, `main.ts`, `liveRuntime.ts`, `contracts/**` |
| **Forbidden & Protected** | `editor/domain/ports.ts`, `pkg/core/**`, `docs/ontology.cue`, `web/package*.json`, `scripts/goal-*.sh`, `.bizwf/goals/**` |
| **Deferred (Epics 2–3)** | `heroAudioVisualizer.ts`, `emptyPresetView.ts`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts` |

### Verification Matrix

| Gate | Command | Pass Criterion |
| :--- | :--- | :--- |
| **Go Core Regression** | `go test -race -count=1 ./pkg/core/...` | Zero failures or data races |
| **Typecheck & Unit** | `npm --prefix web run typecheck && npm --prefix web run test` | `0` TS errors; `100%` Vitest green |
| **Bundle Budget** | `npm --prefix web run build` | `index-*.js <= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Goal Oracle** | `./scripts/goal-product-hero-audio-viz-oracle.sh` | `check:web-audio-analyser-tap` and `check:ports-ontology-and-bundle-budget` pass (`>= 2/7`) |
