# 03c. Independent Test Plan & Fixtures — `web-audio-spectrum-tap-and-hero-hook`

> **Epic:** `web-audio-spectrum-tap-and-hero-hook` (`jiwa` — Goal `studio-home-product-hero-and-audio-viz`, Vertical Epic 1 of 3)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Oracle)  
> **Authoritative Upstream Contract:** `02b-epic-prd.md` (upstream gate verified via `bizwf check --epic web-audio-spectrum-tap-and-hero-hook --json` → `column: 4_Arch_UX_QA`, `ok: true`; `01-destination-document.md` charter approved by `goal-charter:studio-home-product-hero-and-audio-viz`)  
> **Bounded Domain:** `playback-spectrum-hook` (`dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`)  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md`, `01-destination-document.md`, `AGENTS.md`, `docs/ontology.cue`, and `scripts/goal-product-hero-audio-viz-oracle.sh` without reading or modifying any implementation file under `internal/adapters/*` or `(^|/)src/*`.

---

## 1. Test Baseline & Canonical Verification Oracles (for `SEiT`)

```bash
# Oracle 1: TypeScript strict typecheck (TS 5.8 ArrayBuffer/Uint8Array contract)
npm --prefix web run typecheck

# Oracle 2: Full Web Vitest suite (includes loaderAndMixBus, webAudioPlayer.contract, heroAuditionController, lazyStudioPanels)
npm --prefix web run test

# Oracle 3: Pure-Go core verification with race detector
go test -race -count=1 ./pkg/core/...

# Oracle 4: Production Vite build & cold-boot bundle budget gate
npm --prefix web run build
# Assert: >= 4 JS chunks in web/dist/assets/*.js
# Assert: web/dist/assets/index-*.js <= 163840 B (160 KB) raw, <= 61440 B (60 KB) gzipped (level 9)

# Oracle 5: Frozen goal oracle (>= 2/7 checks, BIZWF_ORACLE_METRIC >= 28.57)
./scripts/goal-product-hero-audio-viz-oracle.sh

# Oracle 6: Static boundary, ontology & charter path guardrails
# 6a. Locked editor domain ports must stay at exactly 15 exported interfaces
test "$(grep -cE '^\s*export\s+interface\s+' web/src/editor/domain/ports.ts)" -eq 15
# 6b. Zero runtime imports from web/src/playback/** inside web/src/editor/**
! grep -rnE "from\s+['\"][^'\"]*playback" web/src/editor/
# 6c. Zero runtime import of heroAuditionController inside editorShell.ts (type-only allowed)
! grep -nE "^import\s+(?!type\b).*heroAuditionController" web/src/editor/adapters/editorShell.ts || \
  ! grep -nE "import\s+\{[^}]*\}\s+from\s+['\"][^'\"]*heroAuditionController" web/src/editor/adapters/editorShell.ts
# 6d. Charter forbidden/outside-allowlist files untouched vs HEAD/base
git diff --name-only HEAD
```

### Shared Constants & Test Placement Conventions

| Constant / Rule | Value | Rationale |
| :--- | :---: | :--- |
| `fftSize` | `256` | Frozen by PRD Decision 1 / Charter |
| `frequencyBinCount` | `128` | `fftSize / 2` Web Audio spec |
| `timeDomainLength` | `256` | Full `fftSize` window (NOT `128`) |
| `smoothingTimeConstant` | `0.82` | Frozen by PRD Decision 1 / Charter |
| Default `sampleRate` fallback | `44100` | Used when `ctx.sampleRate` is missing, `NaN`, `<= 0`, or non-finite |
| Entry chunk raw ceiling | `163840 B` (`160 KB`) | Enforced by `goal-product-hero-audio-viz-oracle.sh` |
| Entry chunk gzip ceiling | `61440 B` (`60 KB`) | Level-9 gzip enforced by oracle |
| Minimum JS chunk count | `4` | Lazy studio chunking invariant |
| `T10` `EditorShell` wiring test file | `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` | Allowlisted; **never** edit `web/src/editor/__tests__/editorShell.test.ts` |

---

## 2. Acceptance Criteria Coverage Matrix (`AC-1` – `AC-9`)

| AC | Story | Target Test File(s) | Primary Fixture Section | Verification Oracle(s) |
| :--- | :---: | :--- | :--- | :--- |
| `AC-1` | US-4 | Static + TS typecheck | Section 3.1 (Playback Spectrum Port Contract) | Oracle 1, Oracle 5, Oracle 6a |
| `AC-2` | US-1 | `loaderAndMixBus.test.ts` | Section 3.2 (Passive Side-Branch Topology & Context Swap) | Oracle 2, Oracle 5 (`check:web-audio-analyser-tap`) |
| `AC-3` | US-2 | `loaderAndMixBus.test.ts` | Section 3.3 (Buffer Sizing, Zero-GC Reuse & TS 5.8 Guard) | Oracle 1, Oracle 2 |
| `AC-4` | US-3 | `loaderAndMixBus.test.ts` | Section 3.4 (Autoplay, Closed-Context, Mock & Dispose Guards) | Oracle 2 |
| `AC-5` | US-2, US-3 | `webAudioPlayer.contract.test.ts` | Section 3.5 (`WebAudioPlayer` Delegation & Post-Dispose Guard) | Oracle 1, Oracle 2, Oracle 5 |
| `AC-6` | US-3, US-4 | `heroAuditionController.test.ts` | Section 3.6 (`HeroAuditionController` Gating & Fault Isolation) | Oracle 1, Oracle 2, Oracle 5, Oracle 6b |
| `AC-7` | US-4 | `lazyStudioPanels.test.ts` (`T10`) | Section 3.7 (`EditorShell` Bound Feature Detection Wiring) | Oracle 1, Oracle 2, Oracle 6b, Oracle 6c |
| `AC-8` | US-1–US-4 | All 4 allowlisted test suites | Section 3.8 (Deterministic Unit Suite & Regression Compatibility) | Oracle 2 |
| `AC-9` | US-4 | Full repo gates | Section 3.9 (Oracle, Build, Core & Charter Guardrails) | Oracle 1–6 |

---

## 3. Detailed Test Fixtures & Mutant-Killing Cases

### 3.1 `AC-1` — Playback Spectrum Port Contract (`US-4`)

#### Deterministic Static & Type Contract Fixtures

| Fixture ID | Target File | Input / Assertion | Expected Output |
| :--- | :--- | :--- | :--- |
| `AC1-F1` | `web/src/playback/ports.ts` | Inspect exported types | Exports `AudioSpectrumFrame` with readonly fields: `frequencyData: Uint8Array`, `timeDomainData: Uint8Array`, `sampleRate: number`, `fftSize: number` |
| `AC1-F2` | `web/src/playback/ports.ts` | Inspect exported interface | Exports `AudioSpectrumTapPort` with `sampleSpectrum(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame \| null` |
| `AC1-F3` | `web/src/playback/ports.ts` | Check `PartMixBusPort` | Unchanged — does **not** require `sampleSpectrum` (keeps `harness.ts` and unrelated playback tests compatible) |
| `AC1-F4` | `web/src/editor/domain/ports.ts` | Count `^\s*export\s+interface\s+` | Exactly `15` exported interfaces; file has zero diff |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC1-B1` | Adding `sampleSpectrum` onto `PartMixBusPort` | `harness.ts` or consumers omitting `sampleSpectrum` fail Oracle 1 (`typecheck`) | Widening core mix-bus port instead of keeping optional `AudioSpectrumTapPort` |
| `AC1-B2` | Adding `AudioSpectrumTapPort` or any 16th interface to `web/src/editor/domain/ports.ts` | Oracle 5 (`check:ports-ontology-and-bundle-budget`) and Oracle 6a fail (`16 != 15`) | Violating frozen 15-interface editor port boundary |
| `AC1-B3` | Typing `frequencyData`/`timeDomainData` as mutable or omitting `sampleRate`/`fftSize` | Oracle 1 typecheck or Epic 2 contract check fails | Losing `sampleRate`/`fftSize` metadata or breaking readonly frame contract |

**Oracle:** Oracle 1, Oracle 5 (`check:ports-ontology-and-bundle-budget`), Oracle 6a.

---

### 3.2 `AC-2` — Passive Side-Branch Topology & Context Swap (`US-1`)

#### Deterministic Input Payload & Fake `AnalyserNode` Fixture

```ts
// Opt-in fakeAnalyser helper inside loaderAndMixBus.test.ts (do NOT enable unconditionally
// on existing createFakeAudioEnv() so existing AC-4/AC-5 assertions stay untouched).
const fakeAnalyser = {
  fftSize: 0,
  frequencyBinCount: 128,
  smoothingTimeConstant: 0,
  connect: vi.fn(),
  disconnect: vi.fn(),
  getByteFrequencyData: vi.fn((dst: Uint8Array) => {
    for (let i = 0; i < dst.length; i++) dst[i] = (i * 2) & 0xff;
  }),
  getByteTimeDomainData: vi.fn((dst: Uint8Array) => {
    for (let i = 0; i < dst.length; i++) dst[i] = 128 + ((i % 16) - 8);
  }),
};
```

| Fixture ID | Setup / Input | Expected Output / Graph Assertions |
| :--- | :--- | :--- |
| `AC2-F1` | Context with `createDynamicsCompressor` and `createAnalyser` (standard path) | `headroomTrim.connect` called with `limiter` (NOT `destination`); `limiter.connect` called with `destination`; `limiter.connect` called with `fakeAnalyser`; `fakeAnalyser.connect` called `0` times; `fakeAnalyser.fftSize === 256`; `fakeAnalyser.smoothingTimeConstant === 0.82` |
| `AC2-F2` | Context **without** `createDynamicsCompressor`, **with** `createAnalyser` (fallback path) | `headroomTrim.connect` called with `destination`; `headroomTrim.connect` called with `fakeAnalyser`; `fakeAnalyser.connect` called `0` times; `fakeAnalyser.fftSize === 256`; `fakeAnalyser.smoothingTimeConstant === 0.82` |
| `AC2-F3` | `ensureMasterBus(ctx1)` then `ensureMasterBus(ctx2)` where `ctx2 !== ctx1` (context swap) | `analyser1.disconnect` called `1` time; new `analyser2` created on `ctx2` with `fftSize = 256`, `smoothingTimeConstant = 0.82`; subsequent `sampleSpectrum()` reads from `analyser2`, not `analyser1` |
| `AC2-F4` | Existing `loaderAndMixBus.test.ts` AC-4 / AC-5 env (no `createAnalyser`) | Existing assertions pass identically with zero behavioral change |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC2-B1` | Series insertion (`headroomTrim -> analyser -> limiter -> destination` or `limiter -> analyser -> destination`) | `expect(fakeAnalyser.connect).not.toHaveBeenCalled()` fails | Active/series analyser corrupting audio routing or latency |
| `AC2-B2` | Summing tap (`analyser.connect(ctx.destination)`) | `expect(fakeAnalyser.connect).not.toHaveBeenCalled()` fails | Double-gain/feedback summing into destination |
| `AC2-B3` | Wrong FFT params (`fftSize = 512`, `128`, or `smoothingTimeConstant = 0.8`) | Strict assertions `fftSize === 256`, `smoothingTimeConstant === 0.82` fail | Drifted DSP parameters breaking Epic 2 contract |
| `AC2-B4` | Context-swap omits disconnecting previous `analyser1` | `expect(analyser1.disconnect).toHaveBeenCalledTimes(1)` fails | Leaked `AnalyserNode` across `AudioContext` replacement |
| `AC2-B5` | `tapSource.connect(analyser)` throws synchronously | Master bus setup (`headroomTrim -> limiter -> destination`) still completes without throwing | Unisolated side-branch failure breaking audio playback |

**Oracle:** Oracle 2 (`loaderAndMixBus.test.ts`), Oracle 5 (`check:web-audio-analyser-tap`).

---

### 3.3 `AC-3` — Buffer Sizing, Zero-Allocation Reuse & TS 5.8 Guard (`US-2`)

#### Deterministic Input & Expected Output Fixtures

| Fixture ID | Input Payload | Expected Output |
| :--- | :--- | :--- |
| `AC3-F1` | `ctx.sampleRate = 48000`, `analyser.fftSize = 256`, `analyser.frequencyBinCount = 128`, `sampleSpectrum()` (no caller args) | Non-null frame: `frequencyData.length === 128`, `timeDomainData.length === 256`, `sampleRate === 48000`, `fftSize === 256`; deterministic byte values match `fakeAnalyser` fill (`frequencyData[0] === 0`, `frequencyData[1] === 2`, `frequencyData[127] === 254`; `timeDomainData[0] === 120`, `timeDomainData[8] === 128`, `timeDomainData[255] === 135`) |
| `AC3-F2` | Two consecutive calls: `f1 = sampleSpectrum()`, `f2 = sampleSpectrum()` | `f2.frequencyData === f1.frequencyData` and `f2.timeDomainData === f1.timeDomainData` (exact reference equality proving zero per-frame TypedArray allocation) |
| `AC3-F3` | Caller provides `freqOut = new Uint8Array(new ArrayBuffer(128))`, `waveOut = new Uint8Array(new ArrayBuffer(256))` | Returns frame with `frame.frequencyData === freqOut` and `frame.timeDomainData === waveOut`, populated in place |
| `AC3-F4` | Caller provides undersized `freqOut = new Uint8Array(new ArrayBuffer(64))` and/or `waveOut = new Uint8Array(new ArrayBuffer(128))` | Does **not** truncate or throw; falls back to internal reusable `128`-byte / `256`-byte `ArrayBuffer`-backed buffer (`frame.frequencyData.length === 128`, `frame.timeDomainData.length === 256`) |
| `AC3-F5` | Caller provides `SharedArrayBuffer`-backed `Uint8Array` (if `typeof SharedArrayBuffer !== "undefined"`) | Guard rejects `SharedArrayBuffer` backing (`buf.buffer instanceof ArrayBuffer` is `false`) and falls back safely to internal `ArrayBuffer`-backed buffer without throwing or failing TS 5.8 strict checks |
| `AC3-F6` | Partial mock with missing/invalid `ctx.sampleRate`: `undefined`, `0`, `-48000`, `NaN`, `Infinity` | `frame.sampleRate === 44100` for every invalid case |
| `AC3-F7` | Partial mock omitting `analyser.frequencyBinCount` (with `fftSize = 256`) | Derives `binCount = Math.max(1, Math.floor(256 / 2)) = 128`; `frame.frequencyData.length === 128`, `frame.timeDomainData.length === 256` |
| `AC3-F8` | Context swap changes `analyser.fftSize` from `256` to `512` (or `frequencyBinCount` changes) | Reallocates internal buffers once for the new dimensions (`256` / `512`), never reuses undersized buffers |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC3-B1` | Sizing internal waveform buffer to `frequencyBinCount` (`128`) instead of `fftSize` (`256`) | `expect(frame.timeDomainData.length).toBe(256)` fails | Silent half-window waveform truncation bug |
| `AC3-B2` | Allocating `new Uint8Array(...)` on every `sampleSpectrum()` call | `expect(f2.frequencyData).toBe(f1.frequencyData)` fails | Per-frame GC churn at `60 fps` |
| `AC3-B3` | Accepting undersized caller `waveOut` of length `128` without fallback | `expect(frame.timeDomainData.length).toBe(256)` and `!== waveOut` fail | Truncated caller buffer or runtime error |
| `AC3-B4` | Passing `ctx.sampleRate` verbatim when `0`, `NaN`, or `undefined` | `expect(frame.sampleRate).toBe(44100)` fails | Division-by-zero or `NaN` FFT bin frequencies in Epic 2 |

**Oracle:** Oracle 1 (TS 5.8 `ArrayBuffer` strictness), Oracle 2 (`loaderAndMixBus.test.ts`).

---

### 3.4 `AC-4` — Autoplay Safety, Closed-Context, Partial-Mock & `dispose()` Guards (`US-3`)

#### Deterministic Input & Expected Output Fixtures

| Fixture ID | Setup / Input | Expected Output |
| :--- | :--- | :--- |
| `AC4-F1` | Fresh `WebAudioPartMixBusAdapter` before any `ensurePartBus` / `getMasterNode` / `ensureMasterBus` call; invoke `sampleSpectrum()` | Returns `null`; `session.getAudioContext` called **`0`** times (zero eager `AudioContext` creation) |
| `AC4-F2` | `AudioContext` mock has no `createAnalyser` (headless / partial mock); master bus built; invoke `sampleSpectrum()` | Returns `null` without throwing |
| `AC4-F3` | Master bus active, then `ctx.state` transitions to `"closed"`; invoke `sampleSpectrum()` | Returns `null`; neither `getByteFrequencyData` nor `getByteTimeDomainData` is called |
| `AC4-F4` | Partial `AnalyserNode` mock omits `getByteFrequencyData` or `getByteTimeDomainData` (not a function) | Returns `null` without throwing |
| `AC4-F5` | `analyser.getByteFrequencyData` or `analyser.getByteTimeDomainData` throws `new Error("analyser failed")` | Returns `null` without throwing |
| `AC4-F6` | `dispose()` called while `masterOut.disconnect` throws; `masterLimiter` and `analyser` present | `analyser.disconnect` still called `1` time; `masterLimiter.disconnect` still called `1` time; `dispose()` does not throw |
| `AC4-F7` | `dispose()` called while `analyser.disconnect` throws; `masterOut` and `masterLimiter` present | `masterOut.disconnect` and `masterLimiter.disconnect` still called; `dispose()` does not throw |
| `AC4-F8` | Post-dispose idempotency: call `dispose()`, then `dispose()`, then `sampleSpectrum()` | Second `dispose()` does **not** call `analyser.disconnect` again (total `1`); `sampleSpectrum()` returns `null` without touching `analyser` or `session.getAudioContext` |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC4-B1` | `sampleSpectrum()` calls `session.getAudioContext()` or `ensureMasterBus()` lazily | `expect(session.getAudioContext).not.toHaveBeenCalled()` fails | Violates autoplay policy & cold-boot silence |
| `AC4-B2` | Missing `masterCtx.state === "closed"` guard | Returns stale non-null frame on closed context | Leaks stale FFT data after context close |
| `AC4-B3` | Wrapping all three `disconnect()` calls in a single `try/catch` | `AC4-F6` / `AC4-F7` fails because throw on node 1 skips nodes 2–3 | Partial teardown / leaked audio nodes |
| `AC4-B4` | `dispose()` fails to clear `analyser` / `freqBuf` / `waveBuf` references | `AC4-F8` fails (second `disconnect` or non-null post-dispose read) | Non-idempotent teardown / zombie reads |

**Oracle:** Oracle 2 (`loaderAndMixBus.test.ts`).

---

### 3.5 `AC-5` — `WebAudioPlayer` Delegation & Post-Dispose Guard (`US-2`, `US-3`)

#### Deterministic Input & Expected Output Fixtures

| Fixture ID | Setup / Input | Expected Output |
| :--- | :--- | :--- |
| `AC5-F1` | `harness.ts` mixBus **without** opt-in `sampleSpectrum`; call `player.sampleAudioFrame()` | Returns `null` without throwing; existing harnesses and contract tests pass unchanged |
| `AC5-F2` | `harness.ts` mixBus **with** opt-in `sampleSpectrum` returning fixture frame `F`; call `player.sampleAudioFrame(freqOut, waveOut)` | Calls `mixBus.sampleSpectrum` exactly once with `(freqOut, waveOut)` and returns `F` (`toBe(F)`) |
| `AC5-F3` | `player.sampleAudioFrame()` called while transport state is `"idle"`, `"paused"`, or `"stopped"` (undisposed) | Delegates to `mixBus.sampleSpectrum` (no transport-state gate on player; lets reverb tail & chord audition stay observable) |
| `AC5-F4` | Call `player.dispose()`, then `player.sampleAudioFrame(freqOut, waveOut)` | Returns `null`; `mixBus.sampleSpectrum` is **not** called after `dispose()` |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC5-B1` | Dropping `freqOut`/`waveOut` arguments when delegating `mixBus.sampleSpectrum?.()` | `expect(sampleSpectrum).toHaveBeenCalledWith(freqOut, waveOut)` fails | Forces unwanted allocation by ignoring caller buffers |
| `AC5-B2` | Missing `internalTransportState === "disposed"` guard on `sampleAudioFrame` | `AC5-F4` fails (`mixBus.sampleSpectrum` invoked post-dispose) | Post-dispose sampling on torn-down player |
| `AC5-B3` | Gating `WebAudioPlayer.sampleAudioFrame` on `isPlaying` | `AC5-F3` fails | Blocks reverb-tail decay and contract/chord audition sampling |

**Oracle:** Oracle 1, Oracle 2 (`webAudioPlayer.contract.test.ts`), Oracle 5 (`check:web-audio-analyser-tap`).

---

### 3.6 `AC-6` — `HeroAuditionController` Gating & Fault Isolation (`US-3`, `US-4`)

#### Deterministic Input & Expected Output Fixtures

| Fixture ID | Controller State / Runtime Hook | Expected `ctrl.sampleAudioFrame(freqOut, waveOut)` Output |
| :--- | :--- | :--- |
| `AC6-F1` | Idle (before audition starts), hook provided | Returns `null`; runtime `sampleAudioFrame` called `0` times |
| `AC6-F2` | Loading (async audition start pending, not yet playing), hook provided | Returns `null`; runtime `sampleAudioFrame` called `0` times |
| `AC6-F3` | Actively playing (`playing && !disposed`), hook returns frame `F` | Calls runtime `sampleAudioFrame(freqOut, waveOut)` once and returns `F` |
| `AC6-F4` | Stopped (after `stop()`), hook provided | Returns `null`; runtime `sampleAudioFrame` called `0` times after stop |
| `AC6-F5` | Disposed (after `dispose()` while previously playing), hook provided | Returns `null`; runtime `sampleAudioFrame` called `0` times after dispose |
| `AC6-F6` | Actively playing, runtime omits `sampleAudioFrame` | Returns `null` without throwing |
| `AC6-F7` | Actively playing, runtime `sampleAudioFrame` throws `new Error("boom")` | Returns `null` without throwing (protects downstream `rAF` visualizer loop) |
| `AC6-F8` | Static ontology check on `heroAuditionController.ts` | Defines local `HeroAudioSpectrumFrame` structural mirror; zero imports from `web/src/playback/**` |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC6-B1` | Forwarding `runtime.sampleAudioFrame` when `!playing` | `AC6-F1`, `AC6-F2`, `AC6-F4` fail | Residual tail audio bleeding into idle/stopped Studio Home |
| `AC6-B2` | Missing `this.disposed` check | `AC6-F5` fails | Post-dispose polling invoking torn-down runtime |
| `AC6-B3` | No `try/catch` around `runtime.sampleAudioFrame` call | `AC6-F7` throws uncaught error | Single frame error crashing `60 fps` `rAF` loop |
| `AC6-B4` | Importing `AudioSpectrumFrame` from `../../playback/ports` | Oracle 6b fails | Ontology violation (`web/src/editor/**` -> `web/src/playback/**`) |

**Oracle:** Oracle 1, Oracle 2 (`heroAuditionController.test.ts`), Oracle 5 (`check:web-audio-analyser-tap`), Oracle 6b.

---

### 3.7 `AC-7` — `EditorShell` Bound Feature Detection Wiring (`T10`, `US-4`)

> **Charter Placement Constraint:** Place `T10` in **`web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`** (allowlisted). Do **NOT** touch `web/src/editor/__tests__/editorShell.test.ts` (outside allowlist).

#### Deterministic Input & Expected Output Fixtures

| Fixture ID | Setup / Input | Expected Output |
| :--- | :--- | :--- |
| `AC7-F1` (`T10a`) | Mount `EditorShell` with a `pbCtrl` instance that has a `sampleAudioFrame(freqOut?, waveOut?)` method which reads `this.marker` (verifies `this` binding!) and returns frame `F` | During active hero audition, `heroAuditionController.sampleAudioFrame(freqOut, waveOut)` calls `pbCtrl.sampleAudioFrame(freqOut, waveOut)` with `this === pbCtrl` and returns `F` |
| `AC7-F2` (`T10b`) | Mount `EditorShell` with a `pbCtrl` that **omits** `sampleAudioFrame` | Does not throw during mount or audition; `heroAuditionController.sampleAudioFrame()` returns `null` |
| `AC7-F3` (`T10c`) | Static import check on `editorShell.ts` | Zero runtime imports from `web/src/playback/**` and zero runtime import of `heroAuditionController.ts` (only erased `import type { HeroAudioSpectrumFrame }` allowed) |
| `AC7-F4` | Diff check on locked/deferred files | Zero changes to `web/src/main.ts`, `web/src/playback/liveRuntime.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/domain/ports.ts` |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC7-B1` | Assigning unbound function reference (`sampleAudioFrame: sampler.sampleAudioFrame`) | `AC7-F1` throws or fails `this === pbCtrl` assertion (lost `this` inside `WebAudioPlayer`) | Classic JS unbound-method `TypeError` at runtime |
| `AC7-B2` | Missing `typeof sampler.sampleAudioFrame === "function"` check | `AC7-F2` throws on minimal `pbCtrl` mocks | Fragile runtime assumption against existing playback doubles |
| `AC7-B3` | Value import of `heroAuditionController` or `playback/**` in `editorShell.ts` | Oracle 6b / 6c fails (and risks bloating cold-boot entry chunk) | Breaks lazy chunking / ontology isolation |

**Oracle:** Oracle 1, Oracle 2 (`lazyStudioPanels.test.ts`), Oracle 6b, Oracle 6c.

---

### 3.8 `AC-8` — Deterministic Unit Suite & Existing Suite Compatibility

| Check ID | Scope | Expected Result |
| :--- | :--- | :--- |
| `AC8-F1` | `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts` | Existing AC-4/AC-5 tests stay green + new `AC-2`/`AC-3`/`AC-4` tests pass |
| `AC8-F2` | `web/src/playback/__tests__/webAudioPlayer.contract.test.ts` (+ opt-in `harness.ts`) | Existing contract & leak tests stay green + new `AC-5` tests pass |
| `AC8-F3` | `web/src/editor/adapters/__tests__/heroAuditionController.test.ts` | Existing hero audition tests stay green + new `AC-6` tests pass |
| `AC8-F4` | `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` | Existing lazy-panel tests stay green + new `AC-7` (`T10`) wiring tests pass |
| `AC8-F5` | Full `npm --prefix web run test` | `100%` pass, `0` failures, `0` skipped regressions |

**Oracle:** Oracle 2.

---

### 3.9 `AC-9` — Oracle, Build, Core & Charter Guardrail Verification

| Gate ID | Command / Check | Pass Threshold |
| :--- | :--- | :--- |
| `AC9-G1` | `go test -race -count=1 ./pkg/core/...` | Exit `0`, zero data races |
| `AC9-G2` | `npm --prefix web run typecheck` | Exit `0`, zero TS errors |
| `AC9-G3` | `npm --prefix web run test` | Exit `0`, `100%` Vitest green |
| `AC9-G4` | `npm --prefix web run build` | Exit `0`; `>= 4` JS chunks; `web/dist/assets/index-*.js <= 163840 B` raw and `<= 61440 B` gzipped (`<= +250 B` raw impact vs `100 KB` baseline) |
| `AC9-G5` | `./scripts/goal-product-hero-audio-viz-oracle.sh` | `[PASS] check:web-audio-analyser-tap` and `[PASS] check:ports-ontology-and-bundle-budget`; `>= 2/7`, `BIZWF_ORACLE_METRIC >= 28.57` |
| `AC9-G6` | Charter allowlist / forbidden / protected diff audit | Zero edits to `editor/__tests__/editorShell.test.ts`, `lazyStudioPanels.ts`, `main.ts`, `liveRuntime.ts`, `contracts/**`, `editor/domain/ports.ts`, `pkg/core/**`, `docs/ontology.cue`, `web/package*.json`, `scripts/goal-*.sh`, `.bizwf/goals/**`, or deferred Epic 2–3 files (`heroAudioVisualizer.ts`, `emptyPresetView.ts`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`) |

**Oracle:** Oracles 1–6.

---

## 4. Downstream Epic 2 DSP Handoff Checklist (Non-Blocking for Epic 1)

Not executed as Epic 1 pass/fail gates, recorded here from `02b-epic-prd.md` Decision 7 so Epic 2's test author inherits exact `fftSize = 256` constraints:

1. **DC bin exclusion:** Clamp `loBin >= 1` (`172.3 Hz/bin` at `44.1 kHz`, `187.5 Hz/bin` at `48 kHz`) so DC offset never contaminates Bass (`80–260 Hz`).
2. **High sample-rate clamp (`96 kHz`):** Clamp `hiBin = Math.min(binCount - 1, Math.max(loBin, Math.round(hiHz / binHz)))` so every band averages at least one valid bin.
3. **True bin calculation:** Compute bins from `frame.sampleRate / frame.fftSize` (never hard-code `44100`) and pair band energy with spotlight state for distinct 4-ribbon motion.
4. **Single poll per frame:** Call `sampleAudioFrame()` at most once per `requestAnimationFrame` tick and share that frame across all ribbons and the hub ring so `smoothingTimeConstant = 0.82` is applied once per frame.
