# 03c. Independent Test Plan & Fixtures — `musical-dynamic-gain-and-headroom`

> **Epic:** `musical-dynamic-gain-and-headroom` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 1 of 5)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Oracle)  
> **Authoritative Upstream Contract:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`)  
> **Bounded Domain:** `playback-dsp` (`web/src/playback/core` and `web/src/playback/adapters`, `dev_needed: true`, `fe_needed: false`)  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md` and `AGENTS.md` without reading any implementation files in `internal/adapters/*`, `src/*`, or `web/src/*`.

---

## 1. Test Baseline & Verification Oracles

### Canonical Verification Oracle Commands (for `SEiT`)

```bash
# Oracle 1: TypeScript typecheck
npm --prefix web run typecheck

# Oracle 2: Full Web Vitest suite (includes loaderAndMixBus, voices, timbre, purity, studioSampleAndReverb)
npm --prefix web run test

# Oracle 3: Pure-Go core verification with race detector
go test -race -count=1 ./pkg/core/...

# Oracle 4: Production Vite build & bundle budget inspection
npm --prefix web run build

# Oracle 5: Frozen goal oracle (>= 2/8 checks, >= 25.00%)
./scripts/goal-pluggable-soundbanks-oracle.sh

# Oracle 6: Static export, LOC ceiling (<= 500), and forbidden-token check
wc -l web/src/playback/core/studioExpression.ts web/src/playback/core/stemExporter.ts
grep -nE '^export function (velocityToMusicalGain|velocityToBrightnessScale)\(' web/src/playback/core/studioExpression.ts
! grep -rnE 'threshold\s*=\s*-12\b' web/src/playback/adapters/partMixBus.ts
```

### Shared Floating-Point & Tolerance Conventions

| Quantity | Default Tolerance | Rationale |
| :--- | :---: | :--- |
| Linear gain (`velocityToMusicalGain`) | `±1e-4` | Deterministic double-precision formula |
| Fractional velocity test (`0.25`, `0.95`) | `±1e-6` | Distinguishes monotonic floor region `[0.027003, 0.027049]` |
| Brightness scale (`velocityToBrightnessScale`) | `±1e-4` | Power curve `Math.pow(norm, 0.9)` |
| Dynamic span in decibels (`20 * log10(g2 / g1)`) | `±0.05 dB` | Guards calibrated targets (`>= 12 dB`, `>= 17 dB`, `>= 22.5 dB`) |
| Filter cutoff Hz (`BiquadFilterNode.frequency`) | `±1.0 Hz` | Matches hairpin ramp guard threshold `Math.abs(end - start) > 1` |

---

## 2. Acceptance Criteria Coverage Matrix (`AC-1` – `AC-10`)

| AC | Story | Primary Fixture Section | Verification Oracle(s) |
| :--- | :---: | :--- | :--- |
| `AC-1` | US-1 | Section 3.1 (Exported Pure Curve & Brightness Functions) | Oracle 1, Oracle 2, Oracle 5 (`check:musical-dynamic-gain-and-headroom`), Oracle 6 |
| `AC-2` | US-1 | Section 3.2 (Calibrated Contrast, Edge Guards & Delegation) | Oracle 2, Oracle 5 (`check:musical-dynamic-gain-and-headroom`) |
| `AC-3` | US-1 | Section 3.3 (Brightness Scale Calibration & Ratio) | Oracle 2, Oracle 5 (`check:musical-dynamic-gain-and-headroom`) |
| `AC-4` | US-2 | Section 3.4 (Master Headroom Trim & Safety Limiter) | Oracle 2, Oracle 5 (`check:musical-dynamic-gain-and-headroom`), Oracle 6 |
| `AC-5` | US-2 | Section 3.5 (Headless Fallback & Idempotent Disposal) | Oracle 2 |
| `AC-6` | US-3 | Section 3.6 (Live Hybrid & Synth Voice Dynamic Parity) | Oracle 2, Oracle 5 (`check:musical-dynamic-gain-and-headroom`) |
| `AC-7` | US-4 | Section 3.7 (Offline Stem Exporter Parity & Purity) | Oracle 2, Oracle 5 (`check:musical-dynamic-gain-and-headroom`), Oracle 6 |
| `AC-8` | US-5 | Section 3.8 (Deterministic Unit Suite & Zero Regressions) | Oracle 1, Oracle 2 |
| `AC-9` | US-5 | Section 3.9 (Bundle Budgets, Go Core & Frozen Oracle) | Oracle 3, Oracle 4, Oracle 5 |
| `AC-10` | US-5 | Section 3.10 (Charter Path & Interface Guardrails) | Oracle 5 (`check:bundle-budget-ontology-and-tests`) |

---

## 3. Detailed Test Fixtures & Mutant-Killing Cases

### 3.1 `AC-1` — Exported Pure Curve & Brightness Functions (`US-1`)

#### Deterministic Static Contract Fixture

| Check ID | Target File | Expected Contract |
| :--- | :--- | :--- |
| `AC1-F1` | `web/src/playback/core/studioExpression.ts` | Contains literal declaration `export function velocityToMusicalGain(velocity: number, maxGain = 0.9): number` |
| `AC1-F2` | `web/src/playback/core/studioExpression.ts` | Contains literal declaration `export function velocityToBrightnessScale(velocity: number): number` |
| `AC1-F3` | `web/src/playback/core/studioExpression.ts` | Total line count `<= 500` LOC (soft target `<= 460` LOC) |
| `AC1-F4` | `web/src/playback/core/studioExpression.ts` | Zero browser/DOM/Web-Audio globals (`window`, `document`, `AudioContext`, `OfflineAudioContext`, `BiquadFilterNode`, `DynamicsCompressorNode`, `GainNode`, `navigator`) |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Violation Scenario | Expected Failure / Kill | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC1-B1` | Arrow-function export (`export const velocityToMusicalGain = ...`) | Oracle 6 & Oracle 5 regex/contract fails | Fails frozen oracle expecting literal `export function` |
| `AC1-B2` | Missing default parameter (`maxGain = 0.9`) | `velocityToMusicalGain(127)` returns `NaN` or wrong value instead of `0.9` | Default `maxGain` changed or omitted |
| `AC1-B3` | Importing Web Audio types/values into `studioExpression.ts` | `purity.test.ts` fails | Breaks 12-Factor pure core isolation |

**Oracle:** Oracle 1, Oracle 2 (`purity.test.ts`), Oracle 5 (`check:musical-dynamic-gain-and-headroom`), Oracle 6.

---

### 3.2 `AC-2` — Calibrated Contrast, Edge Guards & Delegation (`US-1`)

Formula under test:
- If `!Number.isFinite(velocity) || velocity <= 0`: return `0.001`.
- Otherwise: `norm = Math.min(1, velocity / 127)`, return `clamp((0.03 + 0.97 * norm * norm) * maxGain, 0.001, 1)`.
- `StudioExpressionProfile.computeLinearGain(velocity)` returns `velocityToMusicalGain(velocity, 0.9)`.

#### Deterministic Canonical Marking Fixture

| Marking | Input `velocity` | Expected `velocityToMusicalGain(v, 0.9)` | Level (dBFS) | Expected `velocityToMusicalGain(v, 0.85)` | Expected `computeLinearGain(v)` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `ppp` | `26` | `0.063589` | `-23.93` | `0.060057` | `0.063589` |
| `pp` | `38` | `0.105158` | `-19.56` | `0.099316` | `0.105158` |
| `p` | `54` | `0.184832` | `-14.66` | `0.174563` | `0.184832` |
| `mp` | `70` | `0.292218` | `-10.69` | `0.275984` | `0.292218` |
| `mf` | `86` | `0.427317` | `-7.39` | `0.403577` | `0.427317` |
| `f` | `102` | `0.590128` | `-4.58` | `0.557343` | `0.590128` |
| `ff` | `116` | `0.755321` | `-2.44` | `0.713359` | `0.755321` |
| `sfz` | `127` | `0.900000` | `-0.92` | `0.850000` | `0.900000` |

#### Deterministic Dynamic Span Fixture (Invariant for both `maxGain = 0.9` and `maxGain = 0.85`)

| Interval | Expected Span (dB) | PRD Gate |
| :--- | :---: | :---: |
| `p` (`54`) -> `ff` (`116`) | `12.2271 dB` | `>= 12.0 dB` |
| `pp` (`38`) -> `ff` (`116`) | `17.1258 dB` | `>= 17.0 dB` |
| `ppp` (`26`) -> `sfz` (`127`) | `23.0172 dB` | `>= 22.5 dB` |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input `(velocity, maxGain)` | Expected Output | Mutant Killed |
| :--- | :--- | :---: | :--- |
| `AC2-B1` | `(0, 0.9)` | `0.001000` | Returns `0` or `0.027` (forgetting `<= 0` early return) |
| `AC2-B2` | `(-5, 0.9)` | `0.001000` | Squares negative velocity instead of guarding `<= 0` |
| `AC2-B3` | `(NaN, 0.9)`, `(Infinity, 0.9)`, `(-Infinity, 0.9)` | `0.001000` | Missing `Number.isFinite` guard (propagates `NaN` / `Infinity`) |
| `AC2-B4` | `(150, 0.9)`, `(999, 0.9)` | `0.900000` | Missing upper velocity clamp `Math.min(1, velocity / 127)` |
| `AC2-B5` | `(127, 2.0)` | `1.000000` | Missing upper output clamp `1` |
| `AC2-B6` | `(127, 0.0)`, `(127, -1.0)` | `0.001000` | Missing lower output clamp `0.001` |
| `AC2-B7` | `(0.25, 0.9)` vs `(0.95, 0.9)` | `0.027003 < 0.027049` (both `> 0`) | Truncating velocity to integer (`Math.floor(v) === 0`) breaks fractional sampler tests |
| `AC2-B8` | Monotonicity loop `v` in `[26, 38, 54, 70, 86, 102, 116, 127]` | Strictly increasing (`g(v_i) < g(v_{i+1})`) | Linear fallback (`6.64 dB` for `p->ff`) or flat floor |
| `AC2-B9` | `StudioExpressionProfile.computeLinearGain(v)` for `v` in `{38, 54, 86, 116, 127}` | Bit-identical to `velocityToMusicalGain(v, 0.9)` | Leaving `computeLinearGain` on legacy linear formula |

**Oracle:** Oracle 2 (`voices.test.ts`, `studioSampleAndReverb.test.ts`), Oracle 5 (`check:musical-dynamic-gain-and-headroom`).

---

### 3.3 `AC-3` — Brightness Scale Calibration (`US-1`)

Formula under test:
- `0.45 + 0.8 * Math.pow(normalizeVelocity(velocity), 0.9)`, where `normalizeVelocity` returns `0` for `<= 0` or non-finite inputs and clamps to `[0, 1]`.

#### Deterministic Input & Expected Output Fixture

| Input `velocity` | Expected `velocityToBrightnessScale(v)` | Notes |
| :---: | :---: | :--- |
| `0`, `-1`, `-5`, `NaN`, `Infinity`, `-Infinity` | `0.450000` | Minimum warm cutoff floor |
| `0.25` | `0.452936` | Smooth fractional rise |
| `0.95` | `0.459764` | Smooth fractional rise |
| `26` (`ppp`) | `0.641930` | Dark hushed entry |
| `38` (`pp`) | `0.720067` | Soft choir opening |
| `54` (`p`) | `0.820528` | Piano baseline |
| `70` (`mp`) | `0.918010` | Mezzo-piano |
| `86` (`mf`) | `1.013268` | Near-neutral brightness |
| `90` (flute test) | `1.036793` | Used by `timbre.test.ts` |
| `102` (`f`) | `1.106760` | Brighter forte |
| `116` (`ff`) | `1.187359` | Fortissimo bloom |
| `127` (`sfz`), `150`, `999` | `1.250000` | Upper clamped ceiling |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input / Check | Expected Result | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC3-B1` | `velocityToBrightnessScale(116) / velocityToBrightnessScale(54)` | `1.447067` (`> 1.4`) | Flattened brightness slope or constant `1.0` |
| `AC3-B2` | `velocityToBrightnessScale(127) / velocityToBrightnessScale(26)` | `1.947253` | Missing `0.8` span multiplier |
| `AC3-B3` | `v` in `[0, 26, 38, 54, 70, 86, 90, 102, 116, 127]` | Strictly increasing | Inverted exponent or wrong sign |
| `AC3-B4` | `v = -5`, `v = NaN`, `v = Infinity` | Exactly `0.45` (not `NaN`, not `< 0.45`) | Missing `<= 0` / non-finite guard before `Math.pow` |
| `AC3-B5` | `v = 200` | Exactly `1.25` (not `> 1.25`) | Missing upper clamp at `1.0` on normalized velocity |

**Oracle:** Oracle 2 (`voices.test.ts`, `timbre.test.ts`), Oracle 5 (`check:musical-dynamic-gain-and-headroom`).

---

### 3.4 `AC-4` — Master Headroom Trim & Safety Limiter (`US-2`)

Target: `WebAudioPartMixBusAdapter.ensureMasterBus` in `web/src/playback/adapters/partMixBus.ts`.

#### Deterministic Graph & Parameter Fixture

1. **Audio Graph Topology (when `ctx.createDynamicsCompressor` is available):**
   ```text
   dry part bus(es) ──┐
                      ├──> headroomTrim (GainNode, gain = 0.42) ──> masterLimiter (DynamicsCompressorNode) ──> ctx.destination
   hall reverb return ─┘
   ```
2. **Exact Node Parameters:**

| Node | Property | Expected Value | Tolerance | Equivalent Note |
| :--- | :--- | :---: | :---: | :--- |
| `headroomTrim` (`this.masterOut`) | `gain.value` / `setValueAtTime` | `0.42` | `±1e-4` | `-7.535 dB` trim |
| `masterLimiter` (`this.masterLimiter`) | `threshold.value` | `-2` | `±1e-4` | Safety peak threshold (dB) |
| `masterLimiter` (`this.masterLimiter`) | `knee.value` | `4` | `±1e-4` | Smooth transition knee (dB) |
| `masterLimiter` (`this.masterLimiter`) | `ratio.value` | `12` | `±1e-4` | Peak limiting ratio (`12:1`) |
| `masterLimiter` (`this.masterLimiter`) | `attack.value` | `0.003` | `±1e-5` | `3 ms` fast catch |
| `masterLimiter` (`this.masterLimiter`) | `release.value` | `0.08` | `±1e-4` | `80 ms` clean recovery |

3. **Headroom Sanity Math:**
   - Linear threshold at `-2 dB` = `0.794328`.
   - Maximum coherent pre-trim sum before limiter engages = `0.794328 / 0.42 = 1.8913`.
   - Coherent `mf` voices (`g = 0.427317`) before engagement = `4.43` (`>= 4` voices uncompressed).
   - Coherent `ff` voices (`g = 0.755321`) before engagement = `2.50` (`>= 2` voices uncompressed).

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Scenario | Expected Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC4-B1` | Inspect compressor parameters | `threshold !== -12` and `ratio !== 4` | Legacy aggressive `-12 dB` / `4:1` compressor left in place |
| `AC4-B2` | Inspect `headroomTrim` connection target | Connects to `masterLimiter`, NOT directly to `ctx.destination` | Limiter bypassed when compressor exists |
| `AC4-B3` | Connect a dry part bus and hall reverb return via `ensureMasterBus` / `ensureReverbChain` | Both feed into `headroomTrim` (`masterOut`), preserving exact dry/wet ratio | Reverb return wired straight to `ctx.destination` or post-trim |
| `AC4-B4` | Call `ensureMasterBus(ctx)` twice on same `ctx` | Returns identical `headroomTrim` node; does NOT allocate a second limiter | Duplicate master nodes / double `-7.5 dB` attenuation |
| `AC4-B5` | Omit any one of the 5 limiter settings (`threshold`, `knee`, `ratio`, `attack`, `release`) | Explicit assertion on all 5 fields fails | Default Web Audio values (`-24`, `30`, `12`, `0.003`, `0.25`) sneaking in |

**Oracle:** Oracle 2 (`loaderAndMixBus.test.ts`), Oracle 5 (`check:musical-dynamic-gain-and-headroom`), Oracle 6.

---

### 3.5 `AC-5` — Headless Fallback & Idempotent Disposal (`US-2`)

#### Deterministic Input & Expected Output Fixture

| Case ID | Scenario | Expected Behavior |
| :--- | :--- | :--- |
| `AC5-F1` | `ctx` has `createGain` and `destination`, but `createDynamicsCompressor` is `undefined` | `ensureMasterBus(ctx)` does NOT throw; creates `headroomTrim` with `gain = 0.42`; connects `headroomTrim -> ctx.destination`; leaves `masterLimiter === null` |
| `AC5-F2` | `dispose()` called after full master bus creation (trim + limiter) | `masterOut.disconnect()` called once; `masterLimiter.disconnect()` called once; internal refs nulled |
| `AC5-F3` | `dispose()` called twice consecutively | Second call is a safe no-op with zero thrown errors and no extra disconnect calls |
| `AC5-F4` | `dispose()` called when one node's `disconnect()` throws | Guarded separate try/catch blocks ensure the other node is still disconnected and refs are still nulled |
| `AC5-F5` | `dispose()` called in headless fallback mode (`masterLimiter === null`) | `masterOut.disconnect()` succeeds without throwing on null `masterLimiter` |

#### Mutant Killers
- Forgetting to disconnect `masterLimiter` inside `dispose()` (leaks Web Audio node).
- Sharing one try/catch block around `masterOut.disconnect()` and `masterLimiter.disconnect()` so a throw on the first skips the second.
- Crashing with `TypeError: ctx.createDynamicsCompressor is not a function` in minimal test/headless `AudioContext` fakes.

**Oracle:** Oracle 2 (`loaderAndMixBus.test.ts`).

---

### 3.6 `AC-6` — Live Hybrid & Synth Voice Dynamic Parity (`US-3`)

Targets:
- `HybridSampleVoiceAdapter` (`scheduleNote` non-timbre & `scheduleTimbreNote` timbre-configured) in `web/src/playback/adapters/hybridVoiceRenderer.ts`
- `SynthFallbackVoiceAdapter` (`scheduleNote`, both timbre-configured and legacy fallback) in `web/src/playback/adapters/synthFallbackVoice.ts`

#### Deterministic Input & Expected Output Fixture

| Case ID | Adapter & Path | Input `(velocity, endVelocity, durationSec, baseCutoffHz)` | Expected Peak Gain (`start -> end`) | Expected LPF Cutoff (`start -> end`) | Ramp Guard |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `AC6-F1` | `HybridSampleVoiceAdapter.scheduleNote` (non-timbre) | `(54, 54, 1.0, n/a)` | `0.184832` | No `BiquadFilterNode` allocated | Zero filter allocation |
| `AC6-F2` | `HybridSampleVoiceAdapter.scheduleNote` (non-timbre) | `(38, 116, 1.0, n/a)` | `0.105158 -> 0.755321` (`+17.13 dB`) | No `BiquadFilterNode` allocated | Zero filter allocation |
| `AC6-F3` | `HybridSampleVoiceAdapter.scheduleTimbreNote` | `(38, 116, 1.0, 2000)` | `0.105158 -> 0.755321` (`+17.13 dB`) | `1440.13 Hz -> 2374.72 Hz` | `linearRampToValueAtTime(2374.72, noteEnd)` called |
| `AC6-F4` | `SynthFallbackVoiceAdapter.scheduleNote` (timbre) | `(38, 116, 1.0, 2000)` | `0.099316 -> 0.713359` (`+17.13 dB`) | `1440.13 Hz -> 2374.72 Hz` | `linearRampToValueAtTime(2374.72, noteEnd)` called |
| `AC6-F5` | `SynthFallbackVoiceAdapter.scheduleNote` (timbre, flute `v=90`) | `(90, 90, 1.0, expectedLpf.cutoffHz)` | Attack ramp reaches `0.439565` (`velocityToMusicalGain(90, 0.85)`) | `clamp(expectedLpf.cutoffHz * 1.036793, 200, 18000)` | No hairpin ramp |
| `AC6-F6` | `SynthFallbackVoiceAdapter.scheduleNote` (legacy fallback) | `(54, 116, 1.0, baseCutoff)` | `0.174563 -> 0.713359` (`+12.23 dB`) | `clamp(baseCutoff * 0.820528, 200, 18000) -> clamp(baseCutoff * 1.187359, 200, 18000)` | `linearRampToValueAtTime` called |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Scenario | Expected Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC6-B1` | Very low `baseCutoffHz = 200`, `velocity = 26` (`ppp`, scale `0.6419`) | `200 * 0.6419 = 128.39` clamped to **`200 Hz`** | Missing lower clamp `[200, 18000]` |
| `AC6-B2` | Very high `baseCutoffHz = 16000`, `velocity = 127` (`sfz`, scale `1.25`) | `16000 * 1.25 = 20000` clamped to **`18000 Hz`** | Missing upper clamp `[200, 18000]` (risks Nyquist aliasing) |
| `AC6-B3` | Equal velocities (`endVelocity === velocity`, e.g., `86 -> 86`) | `Math.abs(endCutoff - startCutoff) <= 1` -> `linearRampToValueAtTime` NOT called on LPF frequency | Redundant zero-delta ramp scheduled |
| `AC6-B4` | Tiny delta (`|endCutoff - startCutoff| <= 1 Hz`) | `linearRampToValueAtTime` NOT called on LPF frequency | Guard condition wrong (`> 0` instead of `> 1`) |
| `AC6-B5` | Zero duration (`durationSec === 0`, `noteEnd === start`) with `v=38 -> 116` | `linearRampToValueAtTime` NOT called on LPF frequency | Guard missing `noteEnd > start` |
| `AC6-B6` | Node allocation ordering check | `createdGains.at(-1)` is the per-note voice envelope `GainNode` on both adapters | Allocating helper gain after envelope gain breaks existing test contract |
| `AC6-B7` | `HybridSampleVoiceAdapter` using `0.85` instead of `0.9` or `SynthFallbackVoiceAdapter` using `0.9` instead of `0.85` | Peak gain assertions fail at `±1e-4` | Swapped `maxGain` constants between hybrid and synth paths |

**Oracle:** Oracle 2 (`voices.test.ts`, `timbre.test.ts`), Oracle 5 (`check:musical-dynamic-gain-and-headroom`).

---

### 3.7 `AC-7` — Offline Stem Exporter Parity & Purity (`US-4`)

Target: `PureStemExporter` in `web/src/playback/core/stemExporter.ts`.

#### Deterministic Input & Expected Output Fixture

| Case ID | Scenario | Input | Expected Outcome |
| :--- | :--- | :--- | :--- |
| `AC7-F1` | Intra-stem dynamic contrast (two notes in SAME stem to defeat `0.92` peak normalization) | Note A: `p` (`54`) or `pp` (`38`); Note B: `ff` (`116`) at identical pitch, timbre, duration, sampleRate `22050 Hz` | Note B RMS / Note A RMS in decibels: `>= 12 dB` (`p -> ff`) and `>= 17 dB` (`pp -> ff`) (allowing small filter-energy delta to push measured RMS slightly *higher* due to added brightness) |
| `AC7-F2` | Hairpin crescendo in single stem | Single sustained note, `v = 38 -> 116`, `durSec >= 1.0`, `sampleRate = 22050 Hz` | Second-half RMS significantly exceeds first-half RMS (`>= 8 dB` swell), and high-frequency energy ratio increases due to rising cutoff |
| `AC7-F3` | Low sample-rate Nyquist safety | Note with `brightness.cutoffHz = 12000`, `stage.lpfHz = 12000`, `v = 127`, `sampleRate = 8000 Hz` | Effective cutoff clamped to `<= 0.45 * 8000 = 3600.0 Hz`; all output samples `Number.isFinite(s) && Math.abs(s) <= 1.0` |
| `AC7-F4` | Standard sample-rate Nyquist safety | Note with `brightness.cutoffHz = 12000`, `stage.lpfHz = 12000`, `v = 127`, `sampleRate = 22050 Hz` | Effective cutoff clamped to `<= 0.45 * 22050 = 9922.5 Hz`; all output samples finite |
| `AC7-F5` | Lower cutoff floor safety | Note with very low `brightness.cutoffHz = 20`, `v = 26`, `sampleRate = 8000 Hz` | Effective cutoff clamped to `>= 30 Hz`; no blow-up or `NaN` |
| `AC7-F6` | `note.stage.lpfHz` ceiling respected | `brightness.cutoffHz = 4000`, `v = 127` (`scale = 1.25 -> 5000`), `note.stage.lpfHz = 3000` | Effective cutoff bounded by `Math.min(5000, 3000) = 3000 Hz` |
| `AC7-F7` | Static purity & LOC ceiling | `web/src/playback/core/stemExporter.ts` | `<= 500` LOC (expected `~452` LOC), zero DOM / Web Audio imports |

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Scenario | Expected Assertion | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC7-B1` | Comparing two separate single-note exported files | Test MUST NOT compare separate files (peak normalization to `0.92` masks loudness contrast!) | False-positive / vacuous test fixture |
| `AC7-B2` | Static cutoff left unscaled in `synthesizeNoteIntoBuffer` | Hairpin crescendo brightness ratio fails to increase across time windows | Forgetting velocity brightness scale inside offline loop |
| `AC7-B3` | `durSec = 0` or `Math.abs(endCutoffHz - startCutoffHz) <= 1` | No division-by-zero (`t / note.durSec`) or `NaN` samples produced | Missing `note.durSec > 0` guard in interpolation |
| `AC7-B4` | `8000 Hz` export with high cutoff and `sfz` (`127`) | Fails with `NaN`/`Infinity` if `0.45 * sampleRate` clamp missing | Unstable one-pole filter above Nyquist |
| `AC7-B5` | Block-interpolation update (`(i & 31) === 0`) | Output stays continuous and finite across block boundaries and holds `endCutoffHz` during release phase | Extrapolating cutoff past `durSec` during release (`t / durSec > 1`) |

**Oracle:** Oracle 2 (`voices.test.ts`, `purity.test.ts`), Oracle 5 (`check:musical-dynamic-gain-and-headroom`), Oracle 6.

---

### 3.8 `AC-8` — Deterministic Unit Suite & Zero Regressions (`US-5`)

Required test coverage across the three target test files:
1. `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`
   - Asserts `0.42` headroom trim gain.
   - Asserts all five limiter fields (`threshold: -2`, `knee: 4`, `ratio: 12`, `attack: 0.003`, `release: 0.08`).
   - Asserts headless fallback when `createDynamicsCompressor` is absent.
   - Asserts idempotent disposal of both `masterOut` and `masterLimiter`.
2. `web/src/playback/adapters/__tests__/voices.test.ts`
   - Asserts monotonicity across `pp..ff`, edge inputs (`0`, `-5`, `NaN`, `> 127`).
   - Asserts `>= 12 dB` (`p -> ff`) and `>= 17 dB` (`pp -> ff`) spans.
   - Asserts hairpin LPF ramps on both `SynthFallbackVoiceAdapter` and `HybridSampleVoiceAdapter` plus zero-ramp guard (`endVelocity === velocity` or `durationSec === 0`).
   - Asserts offline `PureStemExporter` intra-stem dynamic contrast and hairpin brightness.
3. `web/src/playback/timbre.test.ts`
   - Updated velocity-`90` flute assertion expects `expectedLpf.cutoffHz * velocityToBrightnessScale(90)` and `velocityToMusicalGain(90, 0.85)` on attack ramp.
4. Zero regressions in untouched suites: `studioSampleAndReverb.test.ts` (fractional velocities `0.25..0.95` positive and monotonic), `purity.test.ts`, and all remaining playback tests.

**Oracle:** Oracle 1 (`npm --prefix web run typecheck`) and Oracle 2 (`npm --prefix web run test`).

---

### 3.9 `AC-9` — Bundle Budgets, Go Core & Frozen Oracle (`US-5`)

| Check ID | Command | Pass Criterion |
| :--- | :--- | :--- |
| `AC9-F1` | `go test -race -count=1 ./pkg/core/...` | Exit code `0`, zero data races or failures |
| `AC9-F2` | `npm --prefix web run build` | Exit code `0`, `>= 4` JS chunks in `web/dist/assets/` |
| `AC9-F3` | Entry bundle size check (`web/dist/assets/index-*.js`) | Raw size `<= 160 KB` (`163840` bytes), gzipped size `<= 60 KB` (`61440` bytes) |
| `AC9-F4` | `./scripts/goal-pluggable-soundbanks-oracle.sh` | `PASS` for `check:musical-dynamic-gain-and-headroom` AND `check:bundle-budget-ontology-and-tests`; total score `>= 2/8` (`>= 25.00%`) |

**Oracle:** Oracle 3, Oracle 4, Oracle 5.

---

### 3.10 `AC-10` — Charter Path & Interface Guardrails (`US-5`)

| Check ID | Verification | Pass Criterion |
| :--- | :--- | :--- |
| `AC10-F1` | `git diff --name-only` (relative to baseline) | Every modified file is inside `web/src/playback/**` or `docs/epics/musical-dynamic-gain-and-headroom/**` |
| `AC10-F2` | Untouched modules | `auditionVoice.ts`, `timbrePresets.ts`, `studioSampleVoice.ts`, `naturalStemRenderer.ts` remain unmodified |
| `AC10-F3` | Editor ports lock | `web/src/editor/domain/ports.ts` remains untouched at exactly `15` exported interfaces |
| `AC10-F4` | Forbidden / protected paths untouched | Zero edits to `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |

**Oracle:** Oracle 5 (`check:bundle-budget-ontology-and-tests`) and `git diff --name-only`.

---

## 4. Mutant-Killing Checklist Summary

Before `SEiT` signs off `07-working-tool.md`, verify the suite kills all ten high-risk behavioral mutants:

1. **Linear-curve mutant:** Reverts `velocityToMusicalGain` to `velocity / 127` (`6.64 dB` for `p->ff`) -> killed by `AC2-B8` / `AC-8`.
2. **Legacy-delegation mutant:** Leaves `StudioExpressionProfile.computeLinearGain` on linear math -> killed by `AC2-B9`.
3. **NaN / negative-velocity mutant:** Drops `!Number.isFinite(v) || v <= 0` guard -> killed by `AC2-B1..B3` and `AC3-B4`.
4. **Integer-truncation mutant:** Floors velocity before normalizing -> killed by `AC2-B7` (`0.25 < 0.95` fractional test).
5. **Aggressive-compressor mutant:** Keeps `-12 dB` / `4:1` compressor or omits any of the 5 limiter fields -> killed by `AC4-B1`, `AC4-B5`.
6. **Reverb-bypass mutant:** Wires wet reverb return after headroom trim or straight to `destination` -> killed by `AC4-B3`.
7. **Leak / headless-crash mutant:** Omits `masterLimiter.disconnect()` or assumes `createDynamicsCompressor` exists -> killed by `AC5-F1..F5`.
8. **Static-brightness / missing-clamp mutant:** Skips `velocityToBrightnessScale` or `[200, 18000]` Hz clamp -> killed by `AC6-B1..B2`.
9. **Zero-delta ramp / envelope-order mutant:** Schedules LPF ramp when `endVelocity === velocity` or `durationSec === 0`, or allocates gain after envelope -> killed by `AC6-B3..B6`.
10. **Offline Nyquist-blowup / peak-norm-blindness mutant:** Omits `0.45 * sampleRate` clamp at `8000 Hz` or compares separate peak-normalized WAV files -> killed by `AC7-F1`, `AC7-F3`, `AC7-B1`.
