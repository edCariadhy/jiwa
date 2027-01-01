# 02b. Epic PRD — `musical-dynamic-gain-and-headroom`

> **Epic:** `musical-dynamic-gain-and-headroom` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 1 of 5)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`  
> **Planned Bounded Domain:** `playback-dsp` (`web/src/playback/core` and `web/src/playback/adapters`, single cohesive slice)  
> **Research Council Roster:** Product Manager, Software Architect, Web Audio DSP Architect, Psychoacoustics & Dynamics Specialist, Playback Regression Auditor

---

## In Three Sentences

Today `jiwa` playback flattens soft and loud musical markings because note volume uses a straight line, filter brightness stays static, and the master bus crushes ensemble dynamics early. This epic introduces one shared exponential loudness curve, velocity-driven low-pass brightness with hairpin sweeps, and a transparent master headroom trim feeding a peak safety limiter across live and offline audio. Normal rehearsal passages stay uncompressed with unmistakable dynamic contrast, while full-ensemble climaxes stay clip-free and ready for upcoming sound engines.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Lift soundbanks oracle from 1/8 (`12.50%`) to at least 2/8 (`25.00%`) |
| **Dynamic Contrast** | `12.23 dB` (`p` to `ff`), `17.13 dB` (`pp` to `ff`), `23.02 dB` (`ppp` to `sfz`) |
| **Master Headroom** | `0.42` (`-7.5 dB`) trim feeding `-2 dB` / `12:1` safety peak limiter |
| **Spectral Brightness** | Velocity-scaled low-pass cutoff with hairpin ramps in live and offline paths |
| **Downstream Inheritance** | Studio sampler and natural stem renderer inherit curve with zero edits |
| **Out of Scope** | Sound engine registry, CC0/SoundFont loaders, UI switcher, E2E (Epics 2–5) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Musicians rehearsing expressive scores in `jiwa` hear nearly uniform volume across soft and loud passages. Three compounding audio flaws cause this flatness across both live playback and exported practice stems:

1. **Flat linear volume scaling:** Every voice renderer and offline stem exporter maps MIDI velocity linearly to gain. Across canonical score dynamics from piano (`54`) to fortissimo (`116`), linear scaling yields only `6.64 dB`, well short of musical contrast.
2. **Aggressive master bus compression:** The mix bus feeds full-scale part sums straight into a `-12 dB`, `4:1` compressor with zero headroom trim. Even a single mezzo-forte voice (`86`) crosses the threshold by `+7.7 dB`, squashing crescendos and ensemble phrasing.
3. **Static timbre brightness:** Live synth voices, timbre-configured hybrid voices, and offline synthetic stems keep low-pass filter cutoff fixed regardless of velocity. Soft notes sound too edgy and crescendo hairpins lack upper-harmonic bloom.

### Concrete Worked Example (Rehearsing a Choir Crescendo from `pp` to `ff`)

1. **Score plays a soft `pp` entry:** Choir director "Sari" presses Play on a four-part hymn opening at pianissimo (velocity `38`) and swelling over one bar to fortissimo (velocity `116`).
2. **Pure expression math shapes loudness and tone:** The shared curve in `studioExpression.ts` maps `pp` (`38`) to gain `0.105` and brightness scale `0.72`, keeping the opening warm and hushed.
3. **Hairpin swells smoothly in gain and brightness:** Across the one-second crescendo to `ff` (`116`), note gain rises to `0.755` (`+17.13 dB`) while the low-pass filter opens by `1.45x` from `p` to `ff` brightness.
4. **Master headroom preserves the swell:** All four choir voices and concert-hall reverb return sum into the `0.42` headroom trim before the `-2 dB` safety limiter, keeping typical four-part `mf`–`ff` swells completely uncompressed.
5. **Climax peaks stay clean and stems match:** When a full ensemble hits a sudden `sfz` chord (`127`), the fast `3 ms` / `12:1` safety limiter catches overshoot cleanly without pumping, and offline exported stems mirror the same loudness and brightness swell.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Sari")** | Live browser rehearsal | Hear clear `pp` to `ff` contrast and smooth hairpins | Audible `17+ dB` dynamic span without master pumping |
| **Singer Practicing ("Budi")** | Offline WAV practice stems | Download stems whose soft and loud bars match live audio | Calibrated musical gain and hairpin filter sweeps offline |
| **Sound Engine Builder ("Raka")** | Epics 2–5 playback work | Plug in CC0 and SoundFont adapters on one shared curve | Single pure math source and transparent master headroom |

### North-Star Measurable Exit Criteria

1. **Calibrated Pure Curve & Brightness Functions:** `studioExpression.ts` exports literal `velocityToMusicalGain` and `velocityToBrightnessScale` functions and delegates `computeLinearGain` to the new curve.
2. **Transparent Master Headroom & Limiter:** `partMixBus.ts` places a `0.42` headroom trim gain ahead of a `-2 dB`, `12:1` safety limiter (with headless fallback and clean disposal).
3. **Live & Offline Renderer Parity:** Hybrid sample voices, fallback synth voices, and offline synthetic stem export all use musical gain, velocity brightness, and hairpin low-pass ramps.
4. **Green Verification & Oracle Lift (`>= 2/8`):** Go core tests, TypeScript check, Vitest suite, Vite bundle budgets, and the frozen goal oracle pass `check:musical-dynamic-gain-and-headroom` and `check:bundle-budget-ontology-and-tests`.

---

## 2. Research Council Decisions (Empirically Audited Against Codebase)

The Research Council audited `web/src/playback/**`, canonical velocities in `pkg/core/score/span.go`, local reference commit `c9f7f64`, all existing playback tests, and `scripts/goal-pluggable-soundbanks-oracle.sh`. Six binding decisions below freeze every technical trap before design and coding.

### Decision 1: Single Pure Curve & Brightness Math (`web/src/playback/core/studioExpression.ts`)

Keep all dynamic curve math inside pure, Web-Audio-free `studioExpression.ts` so live adapters, offline stem exporters, and future pluggable engines share one source of truth. Both helpers must use `export function` declarations to satisfy the frozen oracle contract.

- **Musical gain formula:** `velocityToMusicalGain(velocity: number, maxGain = 0.9): number` returns `0.001` when velocity is non-finite or `<= 0`. Otherwise it computes `clamp((0.03 + 0.97 * norm * norm) * maxGain, 0.001, 1)` where `norm = Math.min(1, velocity / 127)`.
- **Brightness formula:** `velocityToBrightnessScale(velocity: number): number` returns `0.45 + 0.8 * Math.pow(normalizeVelocity(velocity), 0.9)`. This yields `0.45` at zero velocity, `0.642` at `ppp` (`26`), `1.013` near `mf` (`86`), and `1.25` at `sfz` (`127`).
- **Studio delegation:** `StudioExpressionProfile.computeLinearGain(velocity)` delegates straight to `velocityToMusicalGain(velocity, 0.9)`. This upgrades `StudioSampleVoiceAdapter` and `NaturalStemExporter` automatically with zero extra file edits.

#### Canonical Dynamic Calibration Table (`maxGain = 0.9`)

| Marking (MIDI) | Musical Gain | Level (dBFS) | Brightness Scale |
| :--- | :---: | :---: | :---: |
| `ppp` (`26`) | `0.0636` | `-23.93` | `0.642` |
| `pp` (`38`) | `0.1052` | `-19.56` | `0.720` |
| `p` (`54`) | `0.1848` | `-14.66` | `0.821` |
| `mp` (`70`) | `0.2922` | `-10.69` | `0.918` |
| `mf` (`86`) | `0.4273` | `-7.39` | `1.013` |
| `f` (`102`) | `0.5901` | `-4.58` | `1.107` |
| `ff` (`116`) | `0.7553` | `-2.44` | `1.187` |
| `sfz` (`127`) | `0.9000` | `-0.92` | `1.250` |

- **Verified dynamic spans:** `p` to `ff` equals `12.23 dB` (target `>= 12 dB`), `pp` to `ff` equals `17.13 dB` (target `>= 17 dB`), and `ppp` to `sfz` equals `23.02 dB`. Scaling `maxGain` to `0.85` for synth and stem paths preserves identical dB ratios.
- **Brightness crescendo ratio:** `ff / p` brightness scale equals `1.447x`, clearly exceeding the `1.4x` perceptual bloom target while clamping safely in voice filters.

### Decision 2: Master Headroom Trim & Transparent Safety Limiter (`web/src/playback/adapters/partMixBus.ts`)

Replace the dynamics-crushing `-12 dB` (`4:1`) compressor inside `ensureMasterBus` with a two-stage headroom and peak-protection chain:

1. **Headroom trim stage:** Create a `GainNode` initialized to `0.42` (`-7.535 dB`) at `ctx.currentTime` and store it as `this.masterOut`. Because `ensureReverbChain` connects wet reverb returns to `ensureMasterBus(ctx)`, dry parts and hall reverb sum together before trimming and limiting, preserving exact dry-to-wet balance.
2. **Transparent safety limiter stage:** When `ctx.createDynamicsCompressor` exists, connect `headroomTrim` to a limiter configured with `threshold = -2`, `knee = 4`, `ratio = 12`, `attack = 0.003`, and `release = 0.08`, then connect the limiter to `ctx.destination` and track it in `this.masterLimiter`. When compressor creation is unavailable, connect `headroomTrim` straight to `ctx.destination` and set `this.masterLimiter = null`.
3. **Polyphony capacity & clean teardown:** At `0.42` trim, roughly `4` coherent (or `19` RMS) `mf` voices and `2.2` coherent (`6` RMS) `ff` voices with choir hall reverb remain completely below the `-2 dB` threshold, whereas the old `-12 dB` stage compressed even one solo `mf` note. In `dispose()`, disconnect both `this.masterOut` and `this.masterLimiter` in separate guarded blocks and null `masterOut`, `masterLimiter`, and `masterCtx` idempotently.

### Decision 3: Live Voice Renderers & Envelope-Last Invariant (`hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`)

- **`HybridSampleVoiceAdapter.scheduleNote` (non-timbre):** Keep the legacy filter-free node topology intact (zero extra `BiquadFilterNode` allocations) and route `startGain` and `endGain` through `velocityToMusicalGain(velocity, 0.9)`.
- **`HybridSampleVoiceAdapter.scheduleTimbreNote`:** Route gains through `velocityToMusicalGain(velocity, 0.9)`. Compute `startCutoff` and `endCutoff` by multiplying `lpfParams.cutoffHz` by `velocityToBrightnessScale` and clamping to `[200, 18000]` Hz. Schedule `linearRampToValueAtTime(endCutoff, noteEnd)` only when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`.
- **`SynthFallbackVoiceAdapter.scheduleNote`:** Route `startPeak` and `endPeak` through `velocityToMusicalGain(velocity, 0.85)`. Apply the identical `[200, 18000]` Hz velocity brightness scale and guarded hairpin cutoff ramp to both timbre-configured and legacy fallback paths.
- **Node-ordering invariant:** Both voice adapters must continue allocating the voice envelope `GainNode` last per scheduled note so existing `createdGains.at(-1)` test contracts hold unbroken.

### Decision 4: Offline Stem Exporter Spectral Parity & 500-LOC Purity Ceiling (`web/src/playback/core/stemExporter.ts`)

Reference commit `c9f7f64` wired musical gain into `computeAdsrGain`, but left `synthesizeNoteIntoBuffer` with an unscaled static filter cutoff. To fulfill the verification criterion and align exported WAV stems with live audio while staying below the `500` LOC purity ceiling (currently `442` lines):

- **Gain scaling:** Route `startPeak` and `endPeak` in `computeAdsrGain` through `velocityToMusicalGain(velocity, 0.85)`.
- **Velocity brightness & Nyquist safety:** In `synthesizeNoteIntoBuffer`, compute `startCutoffHz` and `endCutoffHz` by clamping `Math.min(note.brightness.cutoffHz * velocityToBrightnessScale(v), note.stage.lpfHz)` into `[MIN_FILTER_HZ, NYQUIST_RATIO * sr]` (keeping `8000 Hz` exports unconditionally stable at `<= 3600 Hz`).
- **Low-overhead hairpin sweep:** When `Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0`, recompute the one-pole filter coefficient every `32` samples (`(i & 31) === 0`) by linearly interpolating cutoff across `Math.min(1, t / note.durSec)` and holding `endCutoffHz` through release. This adds roughly `10` lines (`~452 / 500` LOC) and avoids per-sample `Math.exp` overhead.
- **Stem contrast verification note:** Because `PureStemExporter` peak-normalizes each exported file to `0.92`, offline loudness contrast tests must compare soft and loud notes inside the same stem (or measure hairpin RMS rise) rather than across separate single-note files.

### Decision 5: Out-of-Scope & Downstream Compatibility Boundaries

- **Automatic zero-edit inheritance:** `studioSampleVoice.ts` and `naturalStemRenderer.ts` remain untouched; both inherit `velocityToMusicalGain(v, 0.9)` through `StudioExpressionProfile.computeLinearGain`. Fractional test velocities (`0.25` to `0.95`) in `studioSampleAndReverb.test.ts` remain strictly positive and monotonic (`0.02700` to `0.02705`), and reverb tests locate return gain by graph edges rather than array index.
- **Explicitly untouched modules:** Leave `auditionVoice.ts` (fixed-velocity chord preview), `timbrePresets.ts` (directly unit-tested), and `web/src/editor/domain/ports.ts` (locked at `15` exported interfaces) untouched.

### Decision 6: Existing Test Updates & Regression Contracts

- **`web/src/playback/timbre.test.ts`:** Update the velocity-`90` flute assertion to expect `expectedLpf.cutoffHz * velocityToBrightnessScale(90)` (`~6810.5 Hz`) and `velocityToMusicalGain(90, 0.85)` on the attack ramp.
- **`web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`:** Extend the fake compressor tracking type with `knee`, `attack`, and `release` fields, and verify the `0.42` headroom trim gain, all five limiter settings (`-2`, `4`, `12`, `0.003`, `0.08`), headless fallback without `createDynamicsCompressor`, and idempotent disposal of both master nodes.
- **`web/src/playback/adapters/__tests__/voices.test.ts`:** Add deterministic tests for monotonicity across `pp`–`ff`, edge inputs (`0`, `-5`, `NaN`, `> 127`), `>= 12 dB` (`p` to `ff`) and `>= 17 dB` (`pp` to `ff`) spans, hairpin LPF ramps on both `SynthFallbackVoiceAdapter` and `HybridSampleVoiceAdapter` (plus zero-ramp guard when `endVelocity === velocity` or `durationSec === 0`), and offline `PureStemExporter` intra-stem dynamic contrast and hairpin brightness.

---

## 3. Lifecycle & State Model Opt-Out (`state_diagram_needed: false`)

No Excalidraw lifecycle diagram is authored for this epic. Velocity-to-gain conversion, velocity-to-brightness scaling, and the static two-node master headroom chain (`headroomTrim -> masterLimiter`) are pure stateless arithmetic and fixed Web Audio wiring with zero user-facing workflow states, async transitions, or retry lifecycles.

---

## 4. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Story Summary |
| :--- | :---: | :--- |
| **US-1** | **P0** | Export calibrated exponential gain and brightness curves in pure playback core |
| **US-2** | **P0** | Replace aggressive master compressor with headroom trim and transparent safety limiter |
| **US-3** | **P0** | Apply musical gain, brightness scaling, and hairpin filter sweeps in live voice adapters |
| **US-4** | **P0** | Apply musical gain, brightness scaling, and block-interpolated hairpin sweeps in offline stems |
| **US-5** | **P0** | Lock dynamic contrast, headroom, purity, and bundle gates with deterministic tests |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Exported Pure Curve & Brightness Functions):** `web/src/playback/core/studioExpression.ts` declares `export function velocityToMusicalGain(velocity: number, maxGain = 0.9): number` and `export function velocityToBrightnessScale(velocity: number): number` with zero browser or Web Audio references, staying `<= 500` LOC.
- **AC-2 (US-1 — Calibrated Contrast, Edge Guards & Delegation):** `velocityToMusicalGain` returns `0.001` for `<= 0` or non-finite input, clamps normalized velocity to `[0, 1]` and output to `[0.001, 1]`, yields `>= 12 dB` (`p=54` to `ff=116`), `>= 17 dB` (`pp=38` to `ff=116`), and `>= 22.5 dB` (`ppp=26` to `sfz=127`), increases monotonically across `pp..ff`, and `StudioExpressionProfile.computeLinearGain(v)` returns `velocityToMusicalGain(v, 0.9)`.
- **AC-3 (US-1 — Brightness Scale Calibration):** `velocityToBrightnessScale` returns `0.45` for `<= 0` or non-finite input, `1.25` for `>= 127`, rises monotonically with velocity, and delivers a `ff(116) / p(54)` ratio `> 1.4`.
- **AC-4 (US-2 — Master Headroom Trim & Safety Limiter):** `WebAudioPartMixBusAdapter.ensureMasterBus` creates a `0.42` headroom trim `GainNode` feeding a `DynamicsCompressorNode` configured at `threshold = -2`, `knee = 4`, `ratio = 12`, `attack = 0.003`, and `release = 0.08` (with zero `-12 dB` / `4:1` compressor settings remaining). Both dry part buses and hall reverb return connect ahead of the headroom trim node.
- **AC-5 (US-2 — Headless Fallback & Complete Disposal):** When `ctx.createDynamicsCompressor` is absent, `ensureMasterBus` connects `headroomTrim` directly to `ctx.destination` without throwing. Calling `dispose()` disconnects both `masterOut` and `masterLimiter` cleanly and remains idempotent on repeated calls.
- **AC-6 (US-3 — Live Hybrid & Synth Voice Dynamic Parity):** `HybridSampleVoiceAdapter` routes `scheduleNote` and `scheduleTimbreNote` through `velocityToMusicalGain(v, 0.9)`, and `SynthFallbackVoiceAdapter` routes through `velocityToMusicalGain(v, 0.85)`. Both `scheduleTimbreNote` and `SynthFallbackVoiceAdapter.scheduleNote` scale LPF cutoff by `velocityToBrightnessScale` clamped to `[200, 18000]` Hz, ramp cutoff via `linearRampToValueAtTime(endCutoff, noteEnd)` when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`, skip ramping otherwise, and preserve the envelope-last `createdGains.at(-1)` invariant.
- **AC-7 (US-4 — Offline Stem Exporter Parity & Purity):** `PureStemExporter` routes `computeAdsrGain` through `velocityToMusicalGain(v, 0.85)`, scales start and end low-pass cutoffs by `velocityToBrightnessScale` clamped to `[30, 0.45 * sampleRate]` and bounded by `note.stage.lpfHz`, interpolates hairpin cutoff across `durSec` when `Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0`, produces finite audio at `8000 Hz` and `22050 Hz`, and keeps `stemExporter.ts <= 500` LOC with zero forbidden imports.
- **AC-8 (US-5 — Deterministic Unit Suite & Zero Regressions):** `loaderAndMixBus.test.ts`, `voices.test.ts`, and `timbre.test.ts` assert the `0.42` headroom trim, all five limiter settings, `>= 12 dB` (`p` to `ff`) and `>= 17 dB` (`pp` to `ff`) spans, hairpin LPF ramps, updated velocity-`90` flute assertions, and offline stem intra-stem dynamic contrast. `npm --prefix web run typecheck` and `npm --prefix web run test` pass with zero regressions across all existing playback suites.
- **AC-9 (US-5 — Bundle Budgets, Go Core & Frozen Oracle):** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run build` pass with `>= 4` JS chunks and `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped. `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for `check:musical-dynamic-gain-and-headroom` and `check:bundle-budget-ontology-and-tests` (`>= 2/8`, `>= 25.00%`).
- **AC-10 (US-5 — Charter Path & Interface Guardrails):** All modified files stay inside `web/src/playback/**` and `docs/epics/musical-dynamic-gain-and-headroom/**`. `web/src/editor/domain/ports.ts` remains untouched at `15` exported interfaces, and zero Forbidden or Protected paths are modified.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain (`playback-dsp`)

All five production files and three test files reside inside one cohesive playback DSP slice with zero Go core, engraver, or editor UI changes.

| Group | Owned Paths | Responsibility |
| :--- | :--- | :--- |
| **Pure Playback Core** | `web/src/playback/core/studioExpression.ts`, `web/src/playback/core/stemExporter.ts` | Musical gain, brightness scaling, offline ADSR and hairpin LPF synthesis |
| **Web Audio Adapters** | `web/src/playback/adapters/partMixBus.ts`, `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts` | Headroom trim, safety peak limiter, per-voice gain and brightness ramps |
| **Unit Verification** | `loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts` | Curve dB contrast, hairpin LPF ramps, limiter config, regression lock |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Loudness Span** | `p->ff` / `pp->ff` gain contrast | `12.23 dB` / `17.13 dB` | `>= 12 dB` / `>= 17 dB` |
| **Headroom** | Master trim and limiter threshold | `0.42` (`-7.5 dB`) -> `-2 dB` | Zero `-12 dB` / `4:1` squash |
| **Core Purity** | `playback/core/*.ts` size and imports | `<= 460` LOC, zero DOM/WebAudio | `<= 500` LOC (`purity.test.ts`) |
| **Entry Bundle** | `web/dist/assets/index-*.js` size | Zero added entry bytes | `<= 160 KB` raw, `<= 60 KB` gz |
| **Editor Ports** | `web/src/editor/domain/ports.ts` | Untouched (`15` interfaces) | Exact match `15` interfaces |
| **Goal Oracle** | `goal-pluggable-soundbanks-oracle.sh` | `>= 2/8` (`>= 25.00%`) | Checks 1 and 7 `PASS` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Use pure TypeScript math and native Web Audio primitives (`GainNode`, `BiquadFilterNode`, `DynamicsCompressorNode`) rather than external DSP packages or lookahead WASM limiters. This adds zero third-party dependencies, zero entry-bundle bloat, and deterministic behavior across browsers and offline stem renders.
- **Strict Option B Separation (12-Factor Stateless Core):** Keep dynamic curve math inside `web/src/playback/core/` with zero browser globals, keep Web Audio node wiring strictly inside `web/src/playback/adapters/`, and keep `pkg/core/**` untouched.
- **Charter Path Guardrails:** Never touch `pkg/core/**`, `web/public/audio/**`, `web/src/editor/domain/ports.ts`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
