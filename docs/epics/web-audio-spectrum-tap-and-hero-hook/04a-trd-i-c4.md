# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`web-audio-spectrum-tap-and-hero-hook`)

> **Epic:** `web-audio-spectrum-tap-and-hero-hook` (`jiwa` — Goal `studio-home-product-hero-and-audio-viz`, Vertical Epic 1 of 3)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:studio-home-product-hero-and-audio-viz`), `02b-epic-prd.md` (`approved_by: goal-charter:studio-home-product-hero-and-audio-viz`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [playback-spectrum-hook]`  
> **Execution Waves:** `domain_waves: [playback-spectrum-hook:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, frozen `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Jiwa's browser audio pipeline currently only pushes sound to speakers, so the upcoming Studio Home visualizer cannot read live frequency or waveform motion during rehearsal playback. This design attaches a dead-end frequency analyser beside the master limiter and passes a safe, reusable frame reader through the player facade, editor shell, and hero audition controller. Audio gain staging stays identical, all fifteen locked editor interfaces stay untouched, and the cold-boot JavaScript bundle adds negligible overhead.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single Wave 1 domain (`playback-spectrum-hook`) across playback and editor adapters |
| **Passive Audio Branch** | Dead-end `AnalyserNode` (`fftSize = 256`, smoothing `0.82`) off limiter or trim |
| **Zero-Allocation Reuse** | Lazy `128`-byte frequency and `256`-byte waveform `Uint8Array<ArrayBuffer>` caches |
| **Boundary Enforcement** | Zero editor-to-playback imports; `ports.ts` stays locked at `15` interfaces |
| **Bundle & Core Lock** | Entry chunk `<= 160 KB` raw (`60 KB` gz); zero `pkg/core` edits |
| **Goal Oracle Exit** | Lift product-hero oracle from `1/7` (`14.29%`) to `2/7` (`28.57%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Maya as she opens Studio Home on a `1440x900` laptop, auditions Beethoven's *Ode to Joy*, and stops playback:

1. **Silent cold boot:** Before Maya clicks anything, an early poll to `sampleAudioFrame()` returns `null` immediately without constructing an `AudioContext` or triggering browser autoplay warnings.
2. **Passive analyser attachment:** Maya clicks **Audition**, unlocking Web Audio and building the master bus (`headroomTrim -> limiter -> destination`). The mix bus attaches a dead-end `AnalyserNode` (`fftSize = 256`, smoothing `0.82`) to the limiter output while leaving output routing bit-for-bit identical.
3. **Zero-allocation live sampling:** At `60` frames per second, the hero controller forwards `sampleAudioFrame()` through the bound editor shell hook into the live player and mix bus. The adapter fills reusable `128`-byte frequency and `256`-byte waveform arrays and returns live `sampleRate` and `fftSize` metadata.
4. **Immediate session gating:** Maya clicks **Stop** or enters the full score editor. The hero controller immediately returns `null` so residual tail audio never leaks into an idle Studio Home view.
5. **Fault-isolated teardown:** When playback disposes, the mix bus disconnects the analyser inside its own error boundary and clears cached buffers so repeated disposal stays safely idempotent.

### Non-Negotiable Architectural Invariants

- **Strictly passive side-branch:** Connect the analyser off `masterLimiter ?? headroomTrim` with zero downstream connections. Never place it in series or connect it to `ctx.destination`.
- **Zero eager audio context creation:** Calling `sampleSpectrum()` or `sampleAudioFrame()` must inspect cached bus fields only and never invoke `session.getAudioContext()` or `ensureMasterBus()`.
- **Strict ontology import firewall:** Keep `web/src/editor/**` completely free of imports from `web/src/playback/**` by mirroring the four-field frame shape locally and using bound structural feature detection on `this.deps.pbCtrl`.
- **Locked ports, bootstrap, and bundle budget:** Leave `web/src/editor/domain/ports.ts` (`15` interfaces), `web/src/main.ts`, `web/src/editor/adapters/emptyPresetView.ts`, and `pkg/core/**` completely untouched, keeping `web/dist/assets/index-*.js` at or below `160 KB` raw and `60 KB` gzipped across `>= 4` chunks.
- **Strict charter allowlist:** Keep every source and test edit strictly inside charter-allowlisted paths, placing the `EditorShell` wiring test inside `lazyStudioPanels.test.ts` rather than non-allowlisted `editorShell.test.ts`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1 of `studio-home-product-hero-and-audio-viz`, `jiwa` adds a strictly passive spectrum tap and safe hero read hook so Epic 2's archival canvas visualizer can read live choral energy without changing audio routing or widening editor ports.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **First-Time Visitor ("Maya")** | End User | Auditions *Ode to Joy* on Studio Home expecting clean audio |
| **Epic 2 Audio Visualizer** | Future Consumer | Polls `sampleAudioFrame()` at `60` fps for live choral ribbons |
| **Verification & Oracle Harness** | Quality Gate | Checks passive tap, `15` ports, ontology, Go core, and bundle |
| **Browser Web Audio API** | Browser Host | Executes master limiter path plus dead-end `AnalyserNode` pull tap |
| **Go WASM Core (`pkg/core`)** | Frozen Upstream | Compiles immutable SATB playback plans with zero epic edits |
| **Ontology & Vite Dist** | Guardrail Host | Enforces `docs/ontology.cue` boundaries and `160 KB` entry budget |

---

## 3. C4 Level 2 — Containers & Bounded Domain

This epic executes as **one cohesive Wave 1 bounded domain** (`domains: [playback-spectrum-hook]`, `domain_waves: [playback-spectrum-hook:1]`) bridging the `web_playback` and `web_editor` ontology domains strictly through structural feature detection.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission:** Both `state_diagram_needed: false` and single-domain ownership (`playback-spectrum-hook`) apply here. Per the Dual-File Excalidraw contract, `04a-state-handoff.excalidraw` is intentionally omitted because passive spectrum polling adds zero new state machines, async transitions, or cross-domain lifecycle handoffs.

### Bounded Domain Ownership Matrix (Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`playback-spectrum-hook` (Wave 1)** | `playback/ports.ts`, `partMixBus.ts`, `webAudioPlayer.ts`, `heroAuditionController.ts`, `editorShell.ts`, plus 4 allowlisted test suites | `web/src/main.ts`, `lazyStudioPanels.ts`, `emptyPresetView.ts`, `liveRuntime.ts`, `web/src/contracts/**` | `editor/domain/ports.ts`, `editor/__tests__/editorShell.test.ts`, `pkg/core/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, `web/package*.json` |

### Rationale for Single-Wave Execution

1. **Single atomic oracle check:** The frozen oracle gate `check:web-audio-analyser-tap` checks `partMixBus.ts`, `webAudioPlayer.ts`, and `heroAuditionController.ts` simultaneously.
2. **End-to-end structural contract parity:** Keeping playback frame production and editor structural mirroring in one Wave 1 merge guarantees exact four-field compatibility verified immediately by the `EditorShell` wiring test (`T10`).
3. **Zero parallelism upside from splitting:** Separating editor wiring into Wave 2 would block on Wave 1 merging anyway while adding unnecessary review latency.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Full Boundary Conformance

`docs/ontology.cue` is a Charter Protected Path and currently passes `bizwf ontology check` across `220` checked files with `0` diagnostics. All modified source files remain inside their declared domains (`web_playback` and `web_editor`), importing strictly from `web_contracts` or sibling intra-domain modules, so **zero edits** to `docs/ontology.cue` are required.

| Ontology Domain | Declared `allowed_imports` | Epic 1 Structural Delta |
| :--- | :--- | :--- |
| **`web_playback`** | `["web_contracts"]` | Adds optional spectrum port, passive tap, facade reader, and unit tests |
| **`web_editor`** | `["web_contracts"]` | Adds local frame mirror, gated controller reader, and bound shell hook |
| **`web_contracts`** | `[]` | Untouched — zero shared DTO churn or cross-layer coupling |
| **`pkg/core/*` (8 Go domains)** | Pure Go stdlib DAG | Untouched — certified by full Go race suite |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Consumer-owned ISP port:** `AudioSpectrumTapPort` defines one narrow method (`<= 4` ceiling) as an optional sibling interface alongside `TimbreFormantBusPort` and `HallReverbBusPort`, preserving 100% compatibility with existing test harnesses.
- **Parse/narrow at boundary (zero unsafe casts):** Validate caller-provided `Uint8Array` buffers with an `ArrayBuffer` type guard helper so TypeScript `5.8.3` accepts `Uint8Array<ArrayBuffer>` cleanly without `as` casts.
- **Flat guard clauses:** Keep `sampleSpectrum()`, `sampleAudioFrame()`, and `HeroAuditionController.sampleAudioFrame()` flat with early `null` returns (`nesting <= 3`, `params <= 4`).
- **LOC budgets and non-blocking craft critique:** `playback/ports.ts` (`253` to `~268` LOC) and `heroAuditionController.ts` (`198` to `~220` LOC) remain well under `500` lines. Pre-existing `partMixBus.ts` (`580` to `~655` LOC), `webAudioPlayer.ts` (`642` to `~655` LOC), and `editorShell.ts` (`1351` to `~1365` LOC) already exceed `500` lines; per `coding-ontology/v1`, keep Epic 1 strictly surgical without hijacking scope for unrelated decomposition, and track extraction as a non-blocking follow-up.

---

## 5. Frozen Module & Port Contracts

### 5.1 Playback Spectrum Port (`web/src/playback/ports.ts`)

Add two exported contracts at the bottom of `web/src/playback/ports.ts` without modifying `PartMixBusPort` or any existing interface.

| Exported Symbol | Frozen Contract |
| :--- | :--- |
| **`AudioSpectrumFrame`** | Readonly fields `frequencyData: Uint8Array`, `timeDomainData: Uint8Array`, `sampleRate: number`, `fftSize: number` |
| **`AudioSpectrumTapPort`** | Single method `sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame or null` |

### 5.2 Passive Side-Branch Analyser (`web/src/playback/adapters/partMixBus.ts`)

`WebAudioPartMixBusAdapter` implements `AudioSpectrumTapPort` and tracks three private fields: `analyser` (`AnalyserNode | null`), `analyserFreqBuf` (`Uint8Array<ArrayBuffer> | null`), and `analyserWaveBuf` (`Uint8Array<ArrayBuffer> | null`).

| Lifecycle Step | Frozen Contract |
| :--- | :--- |
| **Context-swap cleanup** | On new `AudioContext` in `ensureMasterBus`, disconnect prior analyser in `try/catch` and clear buffers |
| **Master bus routing** | Keep `headroomTrim (0.42) -> limiter (-2 dB / 12:1) -> destination` (or direct headless fallback) unchanged |
| **Passive tap attachment** | If `createAnalyser` is a function, set `fftSize = 256` and `smoothingTimeConstant = 0.82`, then connect `tapSource` |
| **Zero-allocation sampling** | Guard `!analyser`, `!masterCtx`, closed state, or missing methods; reuse `binCount` (`128`) and `fftSize` (`256`) buffers |
| **TypeScript 5.8 buffer guard** | Accept caller buffer only if `length >= minLen && buffer instanceof ArrayBuffer`; else fall back internally |
| **Safe dimension fallbacks** | Default invalid `fftSize` to `256`, `binCount` to `Math.max(1, Math.floor(fftSize / 2))`, and `sampleRate` to `44100` |
| **Isolated `dispose()`** | Disconnect `analyser` inside its own `try/catch`, then null `analyser`, `analyserFreqBuf`, and `analyserWaveBuf` |

- **Strictly dead-end pull tap:** Set `tapSource = this.masterLimiter ?? headroomTrim` and call `tapSource.connect(analyser)` inside `try/catch`. Never call `analyser.connect(...)`.
- **Autoplay invariant:** `sampleSpectrum()` must never call `this.session.getAudioContext()` or `ensureMasterBus()`, ensuring cold-boot polling stays silent.

### 5.3 Playback Facade Delegation (`web/src/playback/webAudioPlayer.ts`)

| Symbol | Frozen Contract |
| :--- | :--- |
| **`WebAudioPlayerDeps.mixBus`** | Widen existing type intersection with `& Partial<AudioSpectrumTapPort>` |
| **`WebAudioPlayer.sampleAudioFrame`** | Return `null` when `session.internalTransportState === "disposed"`; else `mixBus.sampleSpectrum?.(freqOut, waveOut) ?? null` |

- **No transport gate on facade:** Allow live sampling during playback, chord audition, and reverb tail decay; Studio Home idle isolation lives exclusively in `HeroAuditionController`.

### 5.4 Ontology-Safe Hero Hook & Shell Wiring (`heroAuditionController.ts`, `editorShell.ts`)

| File & Symbol | Frozen Contract |
| :--- | :--- |
| **`HeroAudioSpectrumFrame`** | Local readonly four-field mirror in `heroAuditionController.ts` (zero imports from `web/src/playback/**`) |
| **`HeroAuditionRuntime.sampleAudioFrame`** | Optional callback `(freqOut?, waveOut?) => HeroAudioSpectrumFrame or null` |
| **`HeroAuditionController.sampleAudioFrame`** | Returns `null` when `disposed`, `!playing`, or unhooked; catches runtime errors cleanly |
| **`EditorShell` type-only import** | Uses erased `import type { HeroAudioSpectrumFrame }` so `HeroAuditionController` stays in its lazy chunk |
| **`EditorShell` bound detection** | Inspects `this.deps.pbCtrl` once via helper; binds `(f, w) => sampler.sampleAudioFrame!(f, w)` when present |

- **Bound `this` safety:** Never pass an unbound method reference like `sampler.sampleAudioFrame` directly, which would detach `this` on `WebAudioPlayer`. Always invoke via arrow closure or return `undefined` when absent.
- **Zero edits to locked files:** Leave `web/src/editor/domain/ports.ts`, `web/src/main.ts`, `web/src/playback/liveRuntime.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, and `web/src/editor/adapters/emptyPresetView.ts` completely untouched.

### 5.5 Downstream Epic 2 DSP Handoff Notes (`fftSize = 256`)

Epic 2's canvas visualizer (`heroAudioVisualizer.ts`) will consume `HeroAuditionController.sampleAudioFrame()` and must observe four FFT realities baked into this `256`-point contract:

1. **Skip DC bin `0`:** Clamp `loBin >= 1` (`172.3 Hz/bin` at `44.1 kHz`, `187.5 Hz/bin` at `48 kHz`) so DC offset never drives the Bass ribbon.
2. **Guard high sample rates (`96 kHz`):** Clamp `hiBin = Math.min(binCount - 1, Math.max(loBin, Math.round(hiHz / binHz)))` so every band reads at least one valid bin.
3. **Derive bins from frame metadata:** Compute bin width from `frame.sampleRate / frame.fftSize` and blend low-band energy with active spotlight state for distinct four-voice motion.
4. **Poll once per animation frame:** Web Audio applies `smoothingTimeConstant` per `getByteFrequencyData()` call, so Epic 2 must poll once per `rAF` tick and reuse that frame across all visuals.

### 5.6 Charter-Allowlisted Verification Suites

| Allowlisted Test File | Required Deterministic Coverage |
| :--- | :--- |
| **`loaderAndMixBus.test.ts`** | Passive tap off limiter or trim, never connected to destination, `128`/`256` reuse, caller buffers, closed/headless/throw `null`, context swap, isolated `dispose()` |
| **`webAudioPlayer.contract.test.ts`** | Opt-in `harness.ts` hook, `sampleAudioFrame()` delegation with caller buffers, missing-method `null`, post-dispose `null` |
| **`heroAuditionController.test.ts`** | `null` while idle/loading/stopped/disposed/unhooked/throwing; forwards live frame and buffers while playing |
| **`lazyStudioPanels.test.ts`** | `T10` integration test mounting `EditorShell` with live/fake `pbCtrl` confirming bound `sampleAudioFrame` wiring |

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Baseline | Target / Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Per-Frame Allocation** | N/A | `0` TypedArray allocations per `rAF` frame | `AC-3` |
| **Signal Path Integrity** | `0.42` trim -> `-2 dB / 12:1` | Bit-for-bit identical; analyser never hits destination | `AC-2` |
| **Entry Bundle (`index-*.js`)** | `~100 KB` raw | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks | `AC-7`, `AC-9` |
| **Locked Editor Ports** | `15` interfaces | `15` interfaces untouched (`ports.ts` clean) | `AC-1`, `AC-9` |
| **Ontology Diagnostics** | `220` files, `0` diag | `0` diagnostics (`bizwf ontology check`) | `AC-6`, `AC-9` |
| **Frozen Goal Oracle** | `1/7` (`14.29%`) | `>= 2/7` (`>= 28.57%`), Checks 2 and 5 `PASS` | `AC-9` |

### Mandatory Stage 6 Verification Sequence

1. **TypeScript & Full Unit Suite (`AC-1`–`AC-8`):** Run `npm --prefix web run typecheck && npm --prefix web run test` with zero errors across all new and existing tests.
2. **Go Core & Production Build (`AC-9`):** Run `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run build`, verifying `>= 4` JS chunks and `web/dist/assets/index-*.js` within `<= 160 KB` raw and `<= 60 KB` gzipped.
3. **Ontology, Guardrails & Frozen Oracle (`AC-9`):** Run `bizwf ontology check --json` (`0` diagnostics), verify `git diff --name-only` touches only charter-allowlisted paths, and run `./scripts/goal-product-hero-audio-viz-oracle.sh` confirming `PASS` on `check:web-audio-analyser-tap` and `check:ports-ontology-and-bundle-budget` (`>= 2/7`, `BIZWF_ORACLE_METRIC >= 28.57`).

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `web-audio-spectrum-tap-and-hero-hook` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single repo; zero new npm or Go packages; `package.json` and `go.mod` untouched |
| **Stateless Processes (VI)** | No module-level audio singletons; analyser and reusable buffers live per adapter instance |
| **Disposability (IX)** | Fault-isolated idempotent `dispose()` disconnects analyser and nulls cached buffers |
| **Dev/Prod Parity (X)** | Headless Vitest mocks and real browsers share identical `null`-safe fallback semantics |
| **Deterministic Agent Contracts (XI)** | Exact exported symbol names, strict path allowlists, and machine-checked oracle gates |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Completely untouched; certified by `go test -race -count=1 ./pkg/core/...` |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Read-only audio tap and UI adapter hook; zero direct AST mutations |
| **1.3 Delegated Engraving & Assets** | **PASS** | Engraver, WASM assets, and cache-busting behavior completely untouched |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/web-audio-spectrum-tap-and-hero-hook/` with Excalidraw pairs and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Enforces Go race suite, TypeScript, Vitest, bundle budget, ontology, and frozen oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **one Wave 1 bounded domain**:

1. **Wave 1 — `domains/playback-spectrum-hook/`:**
   - **Playback Port & Passive Tap (`web/src/playback/ports.ts`, `adapters/partMixBus.ts`, `webAudioPlayer.ts`):** Export `AudioSpectrumFrame` and `AudioSpectrumTapPort` in `ports.ts` without modifying `PartMixBusPort`. Implement `AudioSpectrumTapPort` on `WebAudioPartMixBusAdapter`, attaching a dead-end `AnalyserNode` (`fftSize = 256`, `smoothingTimeConstant = 0.82`) off `this.masterLimiter ?? headroomTrim` inside `ensureMasterBus(ctx)` with context-swap teardown, zero eager `AudioContext` creation, lazy reusable `Uint8Array<ArrayBuffer>` caches (`binCount = 128`, `fftSize = 256`), `ArrayBuffer` type-guard validation for caller buffers, safe dimension and `sampleRate` (`44100`) defaults, closed/missing/throwing `null` guards, and fault-isolated `dispose()` cleanup. Widen `WebAudioPlayerDeps.mixBus` with `& Partial<AudioSpectrumTapPort>` and add `WebAudioPlayer.sampleAudioFrame(freqOut?, waveOut?)` with a post-dispose `null` guard.
   - **Ontology-Safe Editor Hook (`web/src/editor/adapters/heroAuditionController.ts`, `editorShell.ts`):** Export local `HeroAudioSpectrumFrame` with zero imports from `web/src/playback/**`, add optional `sampleAudioFrame` on `HeroAuditionRuntime`, and expose gated `HeroAuditionController.sampleAudioFrame()` returning `null` when `disposed`, `!playing`, unhooked, or throwing. In `editorShell.ts`, add an erased `import type { HeroAudioSpectrumFrame }` and wire `heroAuditionRuntime.sampleAudioFrame` via bound structural feature detection on `this.deps.pbCtrl`.
   - **Allowlisted Tests & Hard Gates (`loaderAndMixBus.test.ts`, `harness.ts`, `webAudioPlayer.contract.test.ts`, `heroAuditionController.test.ts`, `lazyStudioPanels.test.ts`):** Keep existing mocks opt-in so AC-4, AC-5, contract, and leak tests stay green, add comprehensive tap, facade, controller, and `T10` `EditorShell` wiring tests, leave `editorShell.test.ts`, `ports.ts` (`15` interfaces), `main.ts`, `emptyPresetView.ts`, `pkg/core/**`, and `docs/ontology.cue` untouched, and certify all gates including `./scripts/goal-product-hero-audio-viz-oracle.sh` (`>= 2/7`, `>= 28.57%`).
