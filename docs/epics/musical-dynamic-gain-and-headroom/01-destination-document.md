# 01. Destination Document — `musical-dynamic-gain-and-headroom`

> **Epic:** `musical-dynamic-gain-and-headroom` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, `.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`, Vertical Epic 1)  
> **Workflow Track:** `--type swe` (single bounded playback DSP domain: `playback-dsp` in `web/src/playback/core` and `web/src/playback/adapters`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `pluggable-acoustic-soundbanks-and-dynamic-loudness` (`.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`)
- **Rationale:** Fixes the root cause of flat perceived loudness across `ppp`–`fff` dynamics and hairpins across all existing voice renderers and stem exporters so subsequent pluggable sound engines (CC0 Acoustic and SoundFont) inherit calibrated musical dynamics and transparent master headroom from day one. Immediately lifts the goal oracle from `1/8` (`12.50%`) to `>= 2/8` (`>= 25.00%`) within the 5-epic budget.

## Target Paths

- `web/src/playback/core/studioExpression.ts`
- `web/src/playback/adapters/partMixBus.ts`
- `web/src/playback/adapters/hybridVoiceRenderer.ts`
- `web/src/playback/adapters/synthFallbackVoice.ts`
- `web/src/playback/core/stemExporter.ts`
- `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`
- `web/src/playback/adapters/__tests__/voices.test.ts`
- `web/src/playback/timbre.test.ts`
- `docs/epics/musical-dynamic-gain-and-headroom/**`

## Verification Criteria

- `web/src/playback/core/studioExpression.ts` exports `velocityToMusicalGain` (`0.03 + 0.97 * (v/127)^2` scaled by `maxGain`, yielding `>= 12 dB` `p`->`ff` and `>= 17 dB` `pp`->`ff`) and `velocityToBrightnessScale`, and `StudioExpressionProfile.computeLinearGain` delegates to `velocityToMusicalGain`.
- `web/src/playback/adapters/partMixBus.ts` replaces the `-12 dB` 4:1 compressor with a `0.42` (`-7.5 dB`) headroom trim `GainNode` feeding a transparent safety peak limiter (`threshold: -2`, `knee: 4`, `ratio: 12`, `attack: 0.003`, `release: 0.08`).
- `web/src/playback/adapters/hybridVoiceRenderer.ts`, `web/src/playback/adapters/synthFallbackVoice.ts`, and `web/src/playback/core/stemExporter.ts` route note gain through `velocityToMusicalGain` and apply `velocityToBrightnessScale` with hairpin LPF cutoff ramps.
- Unit tests in `loaderAndMixBus.test.ts`, `voices.test.ts`, and `timbre.test.ts` verify `>= 12 dB` (`p`->`ff`) and `>= 17 dB` (`pp`->`ff`) dynamic contrast, hairpin LPF cutoff ramps, `0.42` headroom trim, and `-2 dB` / `12:1` limiter configuration.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, and `go test -race -count=1 ./pkg/core/...` pass, and `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for `check:musical-dynamic-gain-and-headroom` and `check:bundle-budget-ontology-and-tests`.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/public/audio/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Perceived dynamic contrast across `ppp`–`fff` markings and crescendo/diminuendo hairpins in `jiwa` playback is audibly flat due to three compounding DSP flaws:
1. **Linear Velocity-to-Gain Scaling:** `StudioExpressionProfile.computeLinearGain` (`studioExpression.ts:110`), `HybridSampleVoiceAdapter` (`hybridVoiceRenderer.ts:68-69, 200-201`), `SynthFallbackVoiceAdapter` (`synthFallbackVoice.ts:158-159`), and `PureStemExporter` (`stemExporter.ts:142-143`) all compute linear `(velocity / 127) * maxGain`. Across canonical velocities (`p=54` to `ff=116`), linear scaling produces only `6.64 dB` of contrast (and only `9.69 dB` from `pp=38` to `ff=116`), well below musical expectation.
2. **Dynamics-Crushing Master Compressor:** `WebAudioPartMixBusAdapter.ensureMasterBus` (`partMixBus.ts:554-563`) places a `DynamicsCompressorNode` directly at `threshold = -12 dB`, `knee = 12`, `ratio = 4:1` with no upstream headroom trim. Polyphonic `mf`/`f`/`ff` passages immediately cross `-12 dB` and get compressed by `4:1`, collapsing remaining dynamic range and flattening hairpins.
3. **Static Timbre Brightness:** Neither `HybridSampleVoiceAdapter.scheduleTimbreNote` (`hybridVoiceRenderer.ts:214`) nor `SynthFallbackVoiceAdapter.scheduleNote` (`synthFallbackVoice.ts:140`) nor `PureStemExporter.synthesizeNoteIntoBuffer` (`stemExporter.ts:397`) modulates low-pass filter cutoff with note velocity or ramps cutoff across hairpin `velocity -> endVelocity`, depriving soft notes of acoustic warmth and loud/accented notes of upper-harmonic brilliance.

### Target Outcome & Measurable Exit Criteria
Establish a **single calibrated musical dynamic curve, velocity-brightness modulation, and transparent master headroom limiter** across all existing Web Audio voice renderers and offline WAV stem exporters — advancing `pluggable-acoustic-soundbanks-and-dynamic-loudness` from **1/8 (`12.50%`)** to **>= 2/8 (`>= 25.00%`)** while keeping bundle budgets, Go core, ontology, and all existing tests green.

- **Measurable Exit Criteria:**
  1. **Calibrated Pure Curve & Brightness Functions (`web/src/playback/core/studioExpression.ts`):**
     - Export `velocityToMusicalGain(velocity: number, maxGain = 0.9): number` implementing `clamp((0.03 + 0.97 * (clamp(v/127, 0, 1))^2) * maxGain, 0.001, 1)` (returning `0.001` for non-finite or `<= 0` velocity), delivering `12.23 dB` (`>= 12 dB`) for `p(54)->ff(116)`, `17.12 dB` (`>= 17 dB`) for `pp(38)->ff(116)`, and `23.02 dB` (`~23 dB`) for `ppp(26)->sfz(127)`.
     - Export `velocityToBrightnessScale(velocity: number): number` implementing `0.45 + 0.8 * Math.pow(normalizeVelocity(velocity), 0.9)` (`0.64` at `ppp`, `~1.01` near `mf`, `1.25` at `sfz`).
     - Delegate `StudioExpressionProfile.computeLinearGain(velocity)` to `velocityToMusicalGain(velocity, 0.9)`, automatically upgrading `StudioSampleVoiceAdapter` and `NaturalStemExporter` without duplicating curve math.
  2. **Master Headroom Trim & Transparent Safety Limiter (`web/src/playback/adapters/partMixBus.ts`):**
     - Replace the `-12 dB` 4:1 compressor with a `0.42` (`-7.5 dB`) `headroomTrim` `GainNode` feeding a transparent `DynamicsCompressorNode` safety peak limiter (`threshold: -2`, `knee: 4`, `ratio: 12`, `attack: 0.003`, `release: 0.08`) -> `ctx.destination` (and `headroomTrim -> ctx.destination` when `createDynamicsCompressor` is unavailable).
     - Track and cleanly disconnect both `masterOut` (`headroomTrim`) and `masterLimiter` in `dispose()`.
  3. **Voice Renderers & Offline Stem Exporter Parity (`hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`, `stemExporter.ts`):**
     - Route `HybridSampleVoiceAdapter` (`scheduleNote` + `scheduleTimbreNote`, `maxGain = 0.9`), `SynthFallbackVoiceAdapter` (`maxGain = 0.85`), and `PureStemExporter.computeAdsrGain` (`maxGain = 0.85`) through `velocityToMusicalGain`.
     - Apply `velocityToBrightnessScale` to LPF cutoff in `HybridSampleVoiceAdapter.scheduleTimbreNote` and `SynthFallbackVoiceAdapter.scheduleNote` (clamped `[200, 18000]` Hz) with `linearRampToValueAtTime(endCutoff, noteEnd)` when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`, and apply `velocityToBrightnessScale` + hairpin LPF interpolation in `PureStemExporter.synthesizeNoteIntoBuffer`.
  4. **Deterministic Unit Tests & Verification Gates:**
     - Add/update tests in `loaderAndMixBus.test.ts`, `voices.test.ts`, and `timbre.test.ts` verifying `>= 12 dB` (`p->ff`), `>= 17 dB` (`pp->ff`), hairpin LPF cutoff ramp, `0.42` headroom trim, `-2 dB` / `12:1` limiter settings, and updated brightness-scaled cutoff expectations.
     - `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (entry JS `<= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks), and `./scripts/goal-pluggable-soundbanks-oracle.sh` pass `check:musical-dynamic-gain-and-headroom` and `check:bundle-budget-ontology-and-tests`.

### Core Architectural Invariants (Non-Negotiable)
1. **Single Source of Truth in Pure Playback Core:** `velocityToMusicalGain` and `velocityToBrightnessScale` live in pure, Web-Audio-free `web/src/playback/core/studioExpression.ts` so live adapters, offline stem renderers, and future Epic 3–4 pluggable engines (`cc0-acoustic`, `soundfont`) share identical math.
2. **Zero Entry-Bundle Bloat & Locked Editor Ports:** Never touch `web/src/editor/domain/ports.ts` (must remain at `15` `export interface` blocks) and keep `web/dist/assets/index-*.js` within `<= 160 KB` raw / `<= 60 KB` gzipped.
3. **Node Allocation & Teardown Invariants:** Preserve the `voices.test.ts` `createdGains.at(-1)` envelope-node ordering invariant in `SynthFallbackVoiceAdapter` and `HybridSampleVoiceAdapter`, and disconnect all master bus nodes (`headroomTrim` and `masterLimiter`) on `dispose()`.
4. **Hard Charter Path Guardrails:** Zero edits to `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires targeted TypeScript DSP implementation and unit test updates in `web/src/playback/**`.
- **`fe_needed: false`**: Pure playback DSP and headless Vitest unit tests; UI sound-engine switcher, local SoundFont dropzone, and Playwright E2E are scoped to later epics in this goal.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Velocity-to-gain, velocity-to-brightness, and master headroom limiter are stateless math and static Web Audio node topology with no lifecycle transitions, async state machines, or approval gates.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/playback/core/studioExpression.ts`, `partMixBus.ts`, `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`, `studioSampleVoice.ts`, `stemExporter.ts`, `naturalStemRenderer.ts`, `auditionVoice.ts`, and `web/src/playback/**/__tests__` (plus local reference commit `c9f7f64`) surfaced **six concrete technical traps** for Stage 2 to freeze before coding:

1. **Offline `stemExporter.ts` Brightness Gap vs. Verification Criterion (`web/src/playback/core/stemExporter.ts:397`)**
   - *Empirical finding:* Reference commit `c9f7f64` wired `velocityToMusicalGain` into `stemExporter.ts:computeAdsrGain`, but left `synthesizeNoteIntoBuffer` using unscaled `Math.min(note.brightness.cutoffHz, note.stage.lpfHz)` without `velocityToBrightnessScale` or hairpin cutoff ramps. Meanwhile, the epic's Verification Criteria explicitly state that `stemExporter.ts` routes note gain through `velocityToMusicalGain` and applies `velocityToBrightnessScale` with hairpin LPF cutoff ramps.
   - *Challenge:* Leaving `stemExporter.ts` without velocity-scaled LPF cutoff and hairpin interpolation creates a spectral mismatch between live Web Audio playback and exported WAV stems, and misses the literal verification criterion.
   - *Required Stage 2 Decision:* Freeze per-note `startCutoffHz` / `endCutoffHz` scaling by `velocityToBrightnessScale(note.velocity)` / `velocityToBrightnessScale(note.endVelocity)` (clamped to `[MIN_FILTER_HZ, NYQUIST_RATIO * sr]` and bounded by `note.stage.lpfHz`) in `synthesizeNoteIntoBuffer`, updating `lpAlpha` across `durSec` when `Math.abs(endCutoffHz - startCutoffHz) > 1` (or block-interpolated every N samples to avoid per-sample `Math.exp` overhead).

2. **Existing `web/src/playback/timbre.test.ts:581` Breaks on Velocity-Scaled Cutoff**
   - *Empirical finding:* `timbre.test.ts:581` asserts `expect(lpf.frequency.value).toBeCloseTo(expectedLpf.cutoffHz, 2)` on a note with `velocity = 90`, where `velocityToBrightnessScale(90) = 1.0365 != 1.0`.
   - *Challenge:* Applying `velocityToBrightnessScale` in `SynthFallbackVoiceAdapter` immediately fails `timbre.test.ts:581` unless updated to expect `expectedLpf.cutoffHz * velocityToBrightnessScale(90)` (and `velocityToMusicalGain(90, 0.85)` on line 583).
   - *Required Stage 2 Decision:* Freeze the exact clamping bounds (`[200, 18000]` Hz in Web Audio voice adapters) and update `timbre.test.ts:581-583` to assert the scaled cutoff and musical gain directly.

3. **Master Bus Two-Node Teardown & `loaderAndMixBus.test.ts` Fake-Context Compatibility (`partMixBus.ts:475-481, 550-571`)**
   - *Empirical finding:* Replacing the single `DynamicsCompressorNode` with `headroomTrim (GainNode, 0.42) -> limiter (DynamicsCompressorNode, -2 dB / 12:1)` introduces a second persistent node on `WebAudioPartMixBusAdapter` (`masterOut` + `masterLimiter`), and shifts the first allocated `GainNode` in `env.gains` when `ensureMasterBus` runs.
   - *Challenge:* Forgetting to disconnect `masterLimiter` in `dispose()` leaks an audio graph node on teardown; failing to handle missing `ctx.createDynamicsCompressor` cleanly would break headless/minimal Web Audio environments; and `loaderAndMixBus.test.ts` must verify both `0.42` trim gain and all 5 limiter params (`threshold: -2`, `knee: 4`, `ratio: 12`, `attack: 0.003`, `release: 0.08`).
   - *Required Stage 2 Decision:* Freeze `masterOut = headroomTrim` and `masterLimiter = limiter | null` lifecycle, `dispose()` cleanup for both nodes, and fallback topology `headroomTrim -> ctx.destination` when `createDynamicsCompressor` is absent.

4. **Automatic Downstream Inheritance (`StudioSampleVoiceAdapter`, `NaturalStemExporter`) vs. `HybridAuditionVoiceAdapter`**
   - *Empirical finding:* `studioSampleVoice.ts:264-265` and `naturalStemRenderer.ts:240-241` both call `profile.computeLinearGain(...)`, so delegating `StudioExpressionProfile.computeLinearGain` to `velocityToMusicalGain(velocity, 0.9)` upgrades them automatically with zero file edits. By contrast, `auditionVoice.ts:78,136` uses linear `(cmd.velocity / 127) * perNoteScale` for keyboard chord previews.
   - *Challenge:* Touching `auditionVoice.ts` is not required by the oracle and could change preview loudness unexpectedly, while `studioSampleAndReverb.test.ts` must be verified to have zero hardcoded linear-gain regressions when `computeLinearGain` changes.
   - *Required Stage 2 Decision:* Confirm `auditionVoice.ts` remains out of scope for Epic 1, and verify all existing `studioSampleAndReverb.test.ts` and `naturalStudioPlayback.test.ts` assertions pass unchanged under the exponential curve.

5. **Legacy Non-Timbre `HybridSampleVoiceAdapter.scheduleNote` Path Has No Per-Voice LPF (`hybridVoiceRenderer.ts:51-162`)**
   - *Empirical finding:* `HybridSampleVoiceAdapter.scheduleNote` connects `source -> voiceGain -> dest` with no `BiquadFilterNode` (only `scheduleTimbreNote` creates a lowpass `BiquadFilterNode`).
   - *Challenge:* Adding a new `BiquadFilterNode` to the legacy non-timbre path is unnecessary if `scheduleTimbreNote` handles timbre-configured playback, or could subtly alter node counts in existing tests; however, `scheduleNote` MUST still route `startGain`/`endGain` through `velocityToMusicalGain(v, 0.9)`.
   - *Required Stage 2 Decision:* Freeze that `HybridSampleVoiceAdapter.scheduleNote` uses `velocityToMusicalGain` only (preserving legacy node topology), while `scheduleTimbreNote` applies both `velocityToMusicalGain` and `velocityToBrightnessScale` + hairpin LPF ramp.

6. **Mathematical Edge-Case & Clamping Parity (`velocity <= 0`, `NaN`, `> 127`, Zero-Duration Hairpins)**
   - *Empirical finding:* `velocityToMusicalGain(velocity, maxGain)` must guard `!Number.isFinite(velocity) || velocity <= 0` -> `0.001` (matching existing floor) and clamp `velocity / 127` to `[0, 1]` and final gain to `[0.001, 1]`. Hairpin LPF ramps must guard `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start` to avoid degenerate zero-span Web Audio ramps.
   - *Required Stage 2 Decision:* Freeze exact edge-case behavior (`velocity <= 0`, `NaN`, `velocity > 127`, `maxGain` default `0.9` vs `0.85` in synth/stem) and verify with unit tests in `voices.test.ts`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Pure Curve & Adapter Unit Tests (`npm --prefix web run test`):** Vitest passes across `loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`, `studioSampleAndReverb.test.ts`, `naturalStudioPlayback.test.ts`, and `webAudioPlayer.contract.test.ts`, explicitly asserting `>= 12 dB` (`p=54 -> ff=116`), `>= 17 dB` (`pp=38 -> ff=116`), hairpin LPF cutoff ramp, `0.42` headroom trim, and `-2 dB / 12:1` limiter settings.
2. **Gate 2 — Typecheck, Build, Bundle Budget & Go Core Regression:** `npm --prefix web run typecheck`, `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks), and `go test -race -count=1 ./pkg/core/...` all pass.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-pluggable-soundbanks-oracle.sh`):** Reports `[PASS] check:musical-dynamic-gain-and-headroom` and `[PASS] check:bundle-budget-ontology-and-tests` (`>= 2/8`, `BIZWF_ORACLE_METRIC >= 25.00`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`musical-dynamic-gain-and-headroom` — Vertical Epic 1):**
- `velocityToMusicalGain`, `velocityToBrightnessScale`, and `StudioExpressionProfile.computeLinearGain` delegation in `web/src/playback/core/studioExpression.ts`.
- `0.42` headroom trim `GainNode` + `-2 dB` / `12:1` transparent safety limiter + clean `dispose()` in `web/src/playback/adapters/partMixBus.ts`.
- Musical gain + velocity brightness + hairpin LPF ramps in `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`, and `stemExporter.ts`.
- Deterministic unit tests in `loaderAndMixBus.test.ts`, `voices.test.ts`, and `timbre.test.ts`.

**Explicitly Out of Scope (Deferred to Vertical Epics 2–5 of this Goal):**
- Pluggable `SoundEnginePlugin` / `SoundEngineRegistry` and dynamic `import(...)` split chunks (Epic 2).
- Manifest-driven lazy CORS soundbank loader, progress callbacks, and Cache API persistence (Epic 2/3).
- `cc0-acoustic` multi-zone sample adapter and `soundfont` `.sf2`/`.sf3` + local file drop adapter (Epics 3–4).
- Editor UI sound-engine switcher, local SoundFont dropzone, `localStorage` persistence, and Playwright E2E `web/e2e/pluggable-sound-engines.spec.ts` (Epic 5).
- Any edits to `web/src/editor/domain/ports.ts`, `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, or `.bizwf/goals/**`.

### Planned Domain Fan-Out (Post-Design)
1. `playback-dsp` (`web/src/playback/core/studioExpression.ts`, `web/src/playback/core/stemExporter.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/adapters/hybridVoiceRenderer.ts`, `web/src/playback/adapters/synthFallbackVoice.ts`, plus `loaderAndMixBus.test.ts`, `voices.test.ts`, and `timbre.test.ts`): Calibrated musical dynamic gain curve, velocity brightness scaling with hairpin LPF ramps, transparent master headroom trim & safety limiter, and deterministic Vitest coverage.

---

## Nominated Research Council Experts

`nominated_personas: [web-audio-dsp-architect, psychoacoustics-dynamics-specialist, playback-regression-auditor]`

1. **`web-audio-dsp-architect`**: Freezes the `PartMixBus` master headroom topology (`0.42` trim `GainNode` -> `-2 dB / 12:1` safety limiter + headless fallback + `dispose()` cleanup), per-voice BiquadFilter hairpin cutoff ramp scheduling in `HybridSampleVoiceAdapter` and `SynthFallbackVoiceAdapter`, and efficient offline LPF cutoff interpolation in `PureStemExporter.synthesizeNoteIntoBuffer`.
2. **`psychoacoustics-dynamics-specialist`**: Validates the exponential gain curve (`0.03 + 0.97 * (v/127)^2`), velocity-brightness curve (`0.45 + 0.8 * (v/127)^0.9`), dB contrast targets (`>= 12 dB` `p->ff`, `>= 17 dB` `pp->ff`, `~23 dB` `ppp->sfz`), and headroom margin (`-7.5 dB` trim) so polyphonic `mf`–`ff` ensembles and hairpins stay uncompressed while `tutti fff/sfz` peaks remain clip-free.
3. **`playback-regression-auditor`**: Audits all existing playback unit tests (`timbre.test.ts`, `voices.test.ts`, `loaderAndMixBus.test.ts`, `studioSampleAndReverb.test.ts`, `naturalStudioPlayback.test.ts`), `createdGains.at(-1)` node ordering, automatic `StudioExpressionProfile.computeLinearGain` inheritance, entry-bundle size budgets, and charter path guardrails.
