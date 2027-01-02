# 05b. Implementation Task DAG — `playback-dsp` (`musical-dynamic-gain-and-headroom`)

> **Epic:** `musical-dynamic-gain-and-headroom` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 1 of 5)  
> **Bounded Domain:** `playback-dsp` (Wave 1 — single cohesive slice)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/playback/core/studioExpression.ts`, `web/src/playback/core/stemExporter.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/adapters/hybridVoiceRenderer.ts`, `web/src/playback/adapters/synthFallbackVoice.ts`, `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`, `web/src/playback/adapters/__tests__/voices.test.ts`, `web/src/playback/timbre.test.ts`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `web/src/editor/domain/ports.ts`, `web/src/playback/adapters/auditionVoice.ts`, `web/src/playback/adapters/studioSampleVoice.ts`, `web/src/playback/core/naturalStemRenderer.ts`, `web/src/playback/core/timbrePresets.ts`, `pkg/core/**`, `web/public/audio/**`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan delivers calibrated exponential loudness, velocity-driven low-pass brightness with hairpin sweeps, and a transparent master headroom limiter across five dependency-ordered tasks. Pure expression math (`PD-01`) and master headroom bus upgrades (`PD-02`) run first, unlocking live voice adapters (`PD-03`) and offline stem parity (`PD-04`) before converging on the full verification and goal oracle gate (`PD-05`). Every task binds an explicit file blast radius to a deterministic verification command killing all ten behavioral mutants in `03c-test-fixtures.md`.

## At-a-Glance Snapshot

| Task ID | Summary | `deps` | Linked ACs |
| :--- | :--- | :--- | :--- |
| **PD-01** | Pure musical gain, brightness scale & `computeLinearGain` delegation | `[]` | `AC-1`, `AC-2`, `AC-3` |
| **PD-02** | Master `0.42` headroom trim, `-2 dB / 12:1` limiter, fallback & disposal | `[]` | `AC-4`, `AC-5` |
| **PD-03** | Live hybrid & synth voice gain, brightness scaling & hairpin LPF ramps | `["PD-01"]` | `AC-6`, `AC-8` |
| **PD-04** | Offline stem exporter musical gain, brightness & `32`-sample hairpin LPF | `["PD-01"]` | `AC-7`, `AC-8` |
| **PD-05** | Full regression, purity, bundle budget, ontology, guardrails & oracle gate | `["PD-02", "PD-03", "PD-04"]` | `AC-8`, `AC-9`, `AC-10` |

---

## Worked Task Flow

1. **Start pure math and master bus in parallel:** Implement `PD-01` in `studioExpression.ts` and `PD-02` in `partMixBus.ts`, locking down pure contrast curves and master headroom tests first.
2. **Wire live and offline consumers:** Implement `PD-03` across `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`, and `timbre.test.ts` alongside `PD-04` in `stemExporter.ts`, extending `voices.test.ts` with live and intra-stem offline assertions.
3. **Certify every release gate:** Execute `PD-05` to confirm zero regressions across Go core, TypeScript, Vitest, Vite bundle budgets, `bizwf ontology check`, Charter path guardrails, and the frozen goal oracle (`>= 2/8`, `>= 25.00%`).

---

## Detailed Task Specifications

### `PD-01` — Pure Musical Gain, Brightness Scale & `StudioExpressionProfile` Delegation
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/core/studioExpression.ts`
  - `web/src/playback/adapters/__tests__/voices.test.ts`
- **Implementation Requirements:**
  - Add literal `export function velocityToMusicalGain(velocity: number, maxGain = 0.9): number` in `web/src/playback/core/studioExpression.ts`:
    - Return `0.001` when `!Number.isFinite(velocity) || velocity <= 0`.
    - Compute `const norm = Math.min(1, velocity / 127)` and return `clamp((0.03 + 0.97 * norm * norm) * maxGain, 0.001, 1)`.
  - Add literal `export function velocityToBrightnessScale(velocity: number): number`:
    - Return `0.45 + 0.8 * Math.pow(normalizeVelocity(velocity), 0.9)` (`0.45` at `<= 0` or non-finite, `1.25` at `>= 127`).
  - Update `StudioExpressionProfile.computeLinearGain(velocity)` to return `velocityToMusicalGain(velocity, 0.9)` (zero edits to `studioSampleVoice.ts` or `naturalStemRenderer.ts`).
  - Add unit tests in `web/src/playback/adapters/__tests__/voices.test.ts` verifying:
    - Canonical values and strict monotonicity across `ppp(26)` through `sfz(127)`.
    - Calibrated spans: `>= 12 dB` (`p=54` to `ff=116`), `>= 17 dB` (`pp=38` to `ff=116`), and `>= 22.5 dB` (`ppp=26` to `sfz=127`) at both `maxGain = 0.9` and `maxGain = 0.85`.
    - Edge guards (`0`, `-5`, `NaN`, `Infinity`, `-Infinity`, `150`, `maxGain = 2.0`, `maxGain = 0`, fractional `0.25 < 0.95` positive monotonic).
    - Brightness calibration (`0.45` floor, `1.25` ceiling, monotonic rise, `ff(116) / p(54) > 1.4`).
    - Bit-identical delegation of `StudioExpressionProfile.forFamily("choir").computeLinearGain(v)` to `velocityToMusicalGain(v, 0.9)`.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/playback/core/__tests__/purity.test.ts src/playback/adapters/__tests__/voices.test.ts src/playback/adapters/__tests__/studioSampleAndReverb.test.ts && grep -nE '^export function (velocityToMusicalGain|velocityToBrightnessScale)\(' web/src/playback/core/studioExpression.ts
  ```
- **`done_when`:** Both literal `export function` helpers exist in `studioExpression.ts` (`<= 500` LOC, zero forbidden imports), all curve/edge/delegation tests and `studioSampleAndReverb.test.ts` pass, and mutants `AC1-B1..B3`, `AC2-B1..B9`, and `AC3-B1..B5` are killed.

---

### `PD-02` — Master Headroom Trim (`0.42`), Transparent Safety Limiter (`-2 dB / 12:1`), Fallback & Disposal
- **`deps`:** `[]` *(parallelizable with `PD-01`)*
- **`blast_radius`:**
  - `web/src/playback/adapters/partMixBus.ts`
  - `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`
- **Implementation Requirements:**
  - In `web/src/playback/adapters/partMixBus.ts`:
    - Add private field `private masterLimiter: DynamicsCompressorNode | null = null;`.
    - Update `ensureMasterBus(ctx)` to allocate `headroomTrim = ctx.createGain()` set to `0.42` at `ctx.currentTime` and remove all legacy `-12 dB`, `knee = 12`, `ratio = 4` compressor settings.
    - When `typeof ctx.createDynamicsCompressor === "function"`, allocate `limiter = ctx.createDynamicsCompressor()`, set `threshold = -2`, `knee = 4`, `ratio = 12`, `attack = 0.003`, `release = 0.08` at `ctx.currentTime`, connect `headroomTrim -> limiter -> ctx.destination`, and set `this.masterLimiter = limiter`.
    - When `ctx.createDynamicsCompressor` is absent, connect `headroomTrim -> ctx.destination` and set `this.masterLimiter = null`.
    - Store `this.masterOut = headroomTrim` and `this.masterCtx = ctx`, returning `headroomTrim` so both dry part buses and hall reverb return sum ahead of headroom trim.
    - Update `dispose()` to disconnect `this.masterOut` and `this.masterLimiter` in separate guarded `try/catch` blocks, then clear `this.masterOut = null`, `this.masterLimiter = null`, and `this.masterCtx = null`.
  - In `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`:
    - Extend `createFakeAudioEnv` compressor and gain records to expose `knee`, `attack`, `release`, `connect`, and `disconnect`.
    - Add tests verifying `0.42` headroom trim gain, `headroomTrim -> limiter -> destination` connection, all 5 limiter params (`-2`, `4`, `12`, `0.003`, `0.08`), idempotency of repeated `ensureMasterBus` calls, headless fallback without `createDynamicsCompressor`, and idempotent disposal of both master nodes (including when one node's `disconnect()` throws).
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/loaderAndMixBus.test.ts src/playback/adapters/__tests__/studioSampleAndReverb.test.ts && ! grep -rnE 'threshold\.(value\s*=|setValueAtTime\()\s*-12\b' web/src/playback/adapters/partMixBus.ts
  ```
- **`done_when`:** `loaderAndMixBus.test.ts` and `studioSampleAndReverb.test.ts` pass, zero `-12 dB` / `4:1` compressor settings remain, and mutants `AC4-B1..B5` and `AC5-F1..F5` are killed.

---

### `PD-03` — Live Hybrid & Synth Voice Musical Gain, Velocity Brightness & Hairpin LPF Ramps
- **`deps`:** `["PD-01"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/hybridVoiceRenderer.ts`
  - `web/src/playback/adapters/synthFallbackVoice.ts`
  - `web/src/playback/timbre.test.ts`
  - `web/src/playback/adapters/__tests__/voices.test.ts`
- **Implementation Requirements:**
  - Update `web/src/playback/adapters/hybridVoiceRenderer.ts`:
    - Import `velocityToBrightnessScale` and `velocityToMusicalGain` from `../core/studioExpression`.
    - In non-timbre `scheduleNote`, compute `startGain = velocityToMusicalGain(cmd.velocity, 0.9)` and `endGain = velocityToMusicalGain(cmd.endVelocity, 0.9)` while keeping the legacy filter-free node topology unchanged.
    - In `scheduleTimbreNote`, compute `startGain = velocityToMusicalGain(cmd.velocity, 0.9)` and `endGain = velocityToMusicalGain(cmd.endVelocity, 0.9)`.
    - Compute `startCutoff` and `endCutoff` by clamping `lpfParams.cutoffHz * velocityToBrightnessScale(v)` to `[200, 18000]` Hz, set `filter.frequency.setValueAtTime(startCutoff, start)`, and call `filter.frequency.linearRampToValueAtTime(endCutoff, noteEnd)` strictly when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`.
    - Keep `voiceGain` allocated last (`createdGains.at(-1)` invariant).
  - Update `web/src/playback/adapters/synthFallbackVoice.ts`:
    - Import `velocityToBrightnessScale` and `velocityToMusicalGain` from `../core/studioExpression`.
    - Compute `startCutoff` and `endCutoff` from the resolved `cutoffHz` (both timbre and legacy paths) multiplied by `velocityToBrightnessScale(v)` and clamped to `[200, 18000]` Hz, applying the identical guarded `linearRampToValueAtTime(endCutoff, noteEnd)` when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`.
    - Compute `startPeak = velocityToMusicalGain(cmd.velocity, 0.85)` and `endPeak = velocityToMusicalGain(cmd.endVelocity, 0.85)`.
    - Keep `env` allocated last (`createdGains.at(-1)` invariant).
  - Update `web/src/playback/timbre.test.ts`:
    - Update the velocity-`90` flute assertions (`lines 581-583`) to expect `expectedLpf.cutoffHz * velocityToBrightnessScale(90)` on `lpf.frequency.value` and `velocityToMusicalGain(90, 0.85)` on the `5.23` attack ramp.
  - Extend `web/src/playback/adapters/__tests__/voices.test.ts`:
    - Track `createdBiquads` in `createVoiceAudioEnv()`.
    - Assert musical gain (`0.9` hybrid, `0.85` synth), `>= 12 dB` (`p->ff`) and `>= 17 dB` (`pp->ff`) peak gain ratios, hairpin LPF cutoff ramps on both `HybridSampleVoiceAdapter.scheduleTimbreNote` and `SynthFallbackVoiceAdapter.scheduleNote` (timbre + legacy), `[200, 18000]` Hz clamping, zero-ramp guards (`endVelocity === velocity`, sub-1-Hz delta, `durationSec === 0`), non-timbre zero-biquad preservation, and `createdGains.at(-1)` envelope-last ordering.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/voices.test.ts src/playback/timbre.test.ts
  ```
- **`done_when`:** `voices.test.ts` and `timbre.test.ts` pass with zero regressions, `auditionVoice.ts` and `timbrePresets.ts` remain untouched, and mutants `AC6-B1..B7` are killed.

---

### `PD-04` — Offline Stem Exporter Musical Gain, Velocity Brightness & 32-Sample Block Hairpin LPF
- **`deps`:** `["PD-01"]` *(parallelizable with `PD-03`)*
- **`blast_radius`:**
  - `web/src/playback/core/stemExporter.ts`
  - `web/src/playback/adapters/__tests__/voices.test.ts`
- **Implementation Requirements:**
  - Update `web/src/playback/core/stemExporter.ts` (keep `<= 500` LOC and zero forbidden imports):
    - Import `velocityToBrightnessScale` and `velocityToMusicalGain` from `./studioExpression`.
    - In `computeAdsrGain`, compute `startPeak = velocityToMusicalGain(note.velocity, 0.85)` and `endPeak = velocityToMusicalGain(note.endVelocity, 0.85)`.
    - In `synthesizeNoteIntoBuffer`, compute `startCutoffHz` and `endCutoffHz` by clamping `Math.min(note.brightness.cutoffHz * velocityToBrightnessScale(v), note.stage.lpfHz)` into `[MIN_FILTER_HZ, NYQUIST_RATIO * sr]`.
    - Initialize `let lpAlpha = 1 - Math.exp((-TWO_PI * startCutoffHz) / sr)` and `const hasCutoffRamp = Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0`.
    - Inside the sample loop, when `hasCutoffRamp && (i & 31) === 0`, linearly interpolate cutoff across `Math.min(1, t / note.durSec)` and update `lpAlpha` (holding `endCutoffHz` through release).
  - Add offline `PureStemExporter` tests in `web/src/playback/adapters/__tests__/voices.test.ts`:
    - Render two notes (`p=54` vs `ff=116`, and `pp=38` vs `ff=116`) inside the **same** stem at `22050 Hz` (avoiding cross-file `0.92` peak normalization masking) and verify `>= 12 dB` (`p->ff`) and `>= 17 dB` (`pp->ff`) RMS contrast.
    - Render a sustained crescendo hairpin (`38 -> 116`, `>= 1.0 s`) and verify strong second-half RMS swell (`>= 8 dB`) plus increased high-frequency spectral energy ratio.
    - Verify finite, bounded PCM output at `8000 Hz` (`<= 3600 Hz` Nyquist safety) and `22050 Hz` with high base cutoff and `sfz` (`127`), plus low cutoff (`20 Hz` at `ppp`) clamping safely above `30 Hz`.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/playback/core/__tests__/purity.test.ts src/playback/core/__tests__/stemExporter.test.ts src/playback/adapters/__tests__/voices.test.ts && awk 'END{if(NR>500){print FILENAME ": " NR " LOC > 500"; exit 1}}' web/src/playback/core/stemExporter.ts
  ```
- **`done_when`:** `purity.test.ts`, `stemExporter.test.ts`, and `voices.test.ts` pass, `stemExporter.ts` stays `<= 500` LOC with zero forbidden imports, and mutants `AC7-B1..B5` are killed.

---

### `PD-05` — Full Verification, Purity, Bundle Budget, Ontology, Guardrails & Frozen Oracle Gate
- **`deps`:** `["PD-02", "PD-03", "PD-04"]`
- **`blast_radius`:**
  - `docs/epics/musical-dynamic-gain-and-headroom/domains/playback-dsp/06-software.md` *(Stage 5 SWE report; zero additional production files)*
- **Implementation Requirements:**
  - Run TypeScript typecheck (`npm --prefix web run typecheck`), full Vitest suite (`npm --prefix web run test`), pure-Go core race suite (`go test -race -count=1 ./pkg/core/...`), and Vite production build (`npm --prefix web run build`).
  - Run `bizwf ontology check --json` and confirm `status: "ok"` with `0` diagnostics.
  - Verify `git diff --name-only` touches only allowed paths under `web/src/playback/**` and `docs/epics/musical-dynamic-gain-and-headroom/**`, confirming `auditionVoice.ts`, `studioSampleVoice.ts`, `naturalStemRenderer.ts`, `timbrePresets.ts`, `web/src/editor/domain/ports.ts` (`15` interfaces), `pkg/core/**`, `docs/ontology.cue`, and all Charter Forbidden/Protected paths are untouched.
  - Run `./scripts/goal-pluggable-soundbanks-oracle.sh` and confirm `[PASS] check:musical-dynamic-gain-and-headroom` and `[PASS] check:bundle-budget-ontology-and-tests` (`>= 2/8`, `BIZWF_ORACLE_METRIC >= 25.00`).
  - Document all oracle results and non-blocking `partMixBus.ts` LOC craft note in `domains/playback-dsp/06-software.md`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
    npm --prefix web run typecheck && \
    npm --prefix web run test && \
    npm --prefix web run build && \
    bizwf ontology check --json && \
    test -z "$(git diff --name-only -- docs/ontology.cue web/src/editor/domain/ports.ts web/src/playback/adapters/auditionVoice.ts web/src/playback/adapters/studioSampleVoice.ts web/src/playback/core/naturalStemRenderer.ts web/src/playback/core/timbrePresets.ts pkg/core web/public/audio scripts/goal-pluggable-soundbanks-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
    ./scripts/goal-pluggable-soundbanks-oracle.sh | grep -E '\[PASS\] check:(musical-dynamic-gain-and-headroom|bundle-budget-ontology-and-tests)|BIZWF_ORACLE_METRIC='
  ```
- **`done_when`:** All commands succeed, Go core + TS + Vitest + Vite bundle budgets (`<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks) + `bizwf ontology check` are green, zero forbidden or untouched files were modified, and the frozen goal oracle reports `PASS` for both Epic 1 checks (`>= 2/8`, `>= 25.00%`).
