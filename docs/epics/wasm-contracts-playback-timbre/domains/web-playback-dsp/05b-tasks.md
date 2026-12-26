# 05b. Implementation Task DAG — `web-playback-dsp` (`wasm-contracts-playback-timbre`)

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Bounded Domain:** `web-playback-dsp` (Sequential Wave 2 — starts after Wave 1 `wasm-contracts` merges onto `main`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/playback/**`  
> **Read-Only Dependencies:** Wave 1 `web/src/contracts/**` (`BuiltinTimbrePresetID`, `TimbrePresetID`, `PartTimbrePlan`, `PlaybackPlan.partTimbres?`, `PlaybackPort.auditionChord(..., timbre?)`)  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan breaks the offline 14-preset Web Audio DSP engine into six small, dependency-ordered steps strictly scoped to `web/src/playback/**`. First we build the pure preset catalog, parameter curves, and optional plan validation, then wire timbre-signature hot-swap reconciliation and segregated ports through the session and facade, and finally upgrade the voice, audition, and multi-vowel formant mix-bus adapters with full unit verification. Every task defines exact file boundaries, LOC ceilings, and deterministic verification oracles so existing purity, adapter, and editor suites remain green throughout.

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`WPD-01`** | Pure 14-Preset DSP Catalog, `TimbreProfileVO`, Curves & 4-Vowel Formants | `[]` | `AC-4` (`FIX-AC4-01..04`) |
| **`WPD-02`** | Optional `partTimbres` Plan Validation & `ValidatedPlaybackPlan` Integration | `["WPD-01"]` | `AC-7` (`FIX-AC7-01..02`) |
| **`WPD-03`** | Segregated `TimbreFormantBusPort`, Session Hot-Swap Diffing & Player Wiring | `["WPD-02"]` | `AC-7`, `AC-8` (`FIX-AC7-03`, `FIX-AC8-01`) |
| **`WPD-04`** | Synth, Hybrid Sample & Audition DSP Adapters (Preserving Legacy Invariants) | `["WPD-03"]` | `AC-5`, `AC-8` (`FIX-AC5-01..04`, `FIX-AC8-01..02`) |
| **`WPD-05`** | Live Multi-Vowel Formant Morphing & Dynamic Mix-Bus Switching | `["WPD-03"]` | `AC-6` (`FIX-AC6-01..03`) |
| **`WPD-06`** | Full `timbre.test.ts`, Purity/LOC Ceilings, Ontology Check & Frozen Oracle | `["WPD-04", "WPD-05"]` | `AC-4`–`AC-10` (`FIX-AC9-01..02`, `FIX-AC10-01..02`) |

---

## 2. Detailed Task Specifications

### `WPD-01` — Pure 14-Preset DSP Catalog, `TimbreProfileVO`, Curves & 4-Vowel Formants
- **`deps`:** `[]` *(Wave 2 precondition: Wave 1 `wasm-contracts` types are present in `web/src/contracts/`)*
- **`blast_radius`:**
  - `web/src/playback/core/timbrePresets.ts` *(new — strictly `<= 400` LOC, zero browser/DOM/WebAudio tokens)*
  - `web/src/playback/index.ts` *(modify — re-export `BUILTIN_TIMBRE_PRESETS`, `TimbreProfileVO`, `interpolateVowelFormants`, `computeTimbreSignature`, and curve helpers)*
  - `web/src/playback/timbre.test.ts` *(new — initial pure unit tests covering `FIX-AC4-01..03`)*
- **Implementation Requirements:**
  - Define local `export type OscWaveform = "sine" | "triangle" | "sawtooth" | "square"` (zero Web Audio type names in `core/`).
  - Encode all 14 built-in presets matching `pkg/core/score/timbre_catalog.go` defaults and the exact dual-oscillator recipes (`osc1`, `osc2`, `baseDetuneCents`, `osc2Gain`, `lpfMult`, `lpfQ`, `sustainRatio`) from `05a-trd-ii.md` Section 2.2.
  - Implement pure functions (`<= 50` LOC each, `nesting <= 3`):
    - `computeBrightnessFilter(freqHz, recipe, brightnessPct)` (`baseHz = max(180, freqHz * lpfMult)`, scale `2^((brightnessPct - 50) / 25)` -> `0.25x..4.0x`, clamped `[120, 18000]`, `Q` clamped `[0.5, 8.0]`).
    - `computeAdsrTimings(attackMs, releaseMs, durationSec)` (`effectiveAttack = min(attackMs/1000, max(0.001, durationSec * 0.6))`, `releaseSec = releaseMs / 1000`, gain floor `0.0001`).
    - `computeVibratoParams(depthCents, rateTenthsHz)` (`enabled = depthCents > 0 && rateTenthsHz > 0`, `rateHz = rateTenthsHz / 10`).
    - `computeWarmthDetune(recipe, warmthPct)` (`detuneCents = baseDetuneCents * (0.4 + 1.2 * t)`, `osc2Gain = clamp(osc2Gain * (0.6 + 0.8 * t), 0.05, 1.0)`).
    - `interpolateVowelFormants(vowelMorphPct)` (clamped `[0, 100]`, piecewise-linear across `hum:0`, `ooh:33`, `aah:67`, `eeh:100`, Q `[5.0, 7.0, 9.0]`, gains `[1.0, 0.7, 0.45]`).
    - `computeTimbreSignature(timbre)` and `shouldUseSampleLayerForTimbre(timbre)` (`grand-piano` + 4 `choir-*` presets only).
  - Implement rich Value Object `TimbreProfileVO` (`TimbreProfileVO.fromDTO(dto)` validating all 12 keys and Go Core inclusive integer bounds, throwing `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`) plus `validatePartTimbres(partTimbres)` rejecting duplicates.
  - Add initial unit tests in `web/src/playback/timbre.test.ts` verifying all 14 presets (`FIX-AC4-01`), orthogonal parameter bounds/curves (`FIX-AC4-02`), and 4-vowel anchor + midpoint (`50` -> `527.5 / 895 / 2485 Hz`) + clamp interpolation (`FIX-AC4-03`).
- **`oracle`:**
  ```bash
  npm --prefix web run test -- playback/core/__tests__/purity.test.ts playback/timbre.test.ts
  ```
- **`done_when`:** All 14 preset recipes, orthogonal DSP curves, 4-vowel formant math, and `TimbreProfileVO` validation tests pass, and `purity.test.ts` passes with `timbrePresets.ts <= 500` LOC and zero forbidden tokens.

---

### `WPD-02` — Optional `partTimbres` Plan Validation & `ValidatedPlaybackPlan` Integration
- **`deps`:** `["WPD-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/planValidation.ts` *(modify — keep `<= 300` LOC)*
  - `web/src/playback/core/validatedPlan.ts` *(modify — keep `<= 320` LOC)*
  - `web/src/playback/core/mixAndStage.ts` *(modify — keep `<= 350` LOC)*
  - `web/src/playback/timbre.test.ts` *(expand — add `FIX-AC7-01` and all 12 `FIX-AC7-02` mutant cases)*
- **Implementation Requirements:**
  - Extend `ValidatedSpanIndex` in `planValidation.ts` to include `readonly timbresByPart: ReadonlyMap<string, TimbreProfileVO>`, populated by calling `validatePartTimbres(plan.partTimbres)`. Plans omitting `partTimbres` return an empty map (`FIX-AC7-01`).
  - Store `timbresByPart` on `ValidatedPlaybackPlan` and expose `timbreForPart(partId: string): PartTimbrePlan | undefined`, `timbreProfileForPart(partId: string): TimbreProfileVO | undefined`, and `partTimbreEntries(): readonly PartTimbrePlan[]`.
  - Update `PartProfileResolver.resolveFromPlan` in `mixAndStage.ts` to accept optional `partTimbres?: readonly PartTimbrePlan[]` and seed part instruments from `partTimbres` when present so rest-only parts retain their resolved instrument family, passing `this.partTimbreEntries()` from `ValidatedPlaybackPlan.partProfiles`.
  - Add unit tests in `web/src/playback/timbre.test.ts` covering `FIX-AC7-01` (legacy plan without `partTimbres`) and all 12 invalid `partTimbres` cases (`V1`–`V12` in `FIX-AC7-02`: empty `partId`/`presetId`, duplicate `partId`, invalid `instrument`, out-of-range or non-integer `midiProgram`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`).
- **`oracle`:**
  ```bash
  npm --prefix web run test -- playback/core/__tests__/planAndHotSwap.test.ts playback/core/__tests__/purity.test.ts playback/timbre.test.ts
  ```
- **`done_when`:** All 12 invalid `partTimbres` cases throw `PlaybackDomainError("ErrInvalidPlaybackPlan")`, legacy plans without `partTimbres` pass unchanged, and all existing `planAndHotSwap.test.ts` and `purity.test.ts` tests pass.

---

### `WPD-03` — Segregated `TimbreFormantBusPort`, Session Hot-Swap Diffing & Player Wiring
- **`deps`:** `["WPD-02"]`
- **`blast_radius`:**
  - `web/src/playback/ports.ts` *(modify — keep every interface `<= 4` methods)*
  - `web/src/playback/core/commands.ts` *(modify)*
  - `web/src/playback/core/effects.ts` *(modify)*
  - `web/src/playback/core/policies.ts` *(modify — keep `<= 320` LOC)*
  - `web/src/playback/core/hotSwap.ts` *(modify — keep `<= 260` LOC)*
  - `web/src/playback/core/sessionHelpers.ts` *(modify — keep `<= 420` LOC)*
  - `web/src/playback/core/session.ts` *(modify — **strictly `<= 500` LOC**)*
  - `web/src/playback/webAudioPlayer.ts` *(modify — **strictly `<= 500` LOC**)*
  - `web/src/playback/__tests__/harness.ts` *(modify — record `appliedTimbreFormants` on fake `mixBus`)*
  - `web/src/playback/timbre.test.ts` *(expand — add `FIX-AC7-03` hot-swap reconciliation & `FIX-AC8-01` audition command tests)*
- **Implementation Requirements:**
  - Add segregated 1-method `TimbreFormantBusPort` (`applyTimbreFormants(partId, timbre, rampSec)`) in `ports.ts` while leaving `PartMixBusPort` at 4 methods (strict `ISP <= 4`). Add optional `readonly timbre?: PartTimbrePlan` to `ScheduledNoteCommand` and `AuditionNoteCommand`.
  - Add optional `readonly timbre?: PartTimbrePlan` to `AuditionChord` in `commands.ts` and `{ type: "ApplyTimbreFormants", updates, rampSec }` to `effects.ts`.
  - In `LookaheadWindowPolicy.collectDueNotes` (`policies.ts`), resolve `const timbre = plan.timbreForPart(ev.partId)` and attach `timbre` on `ScheduledNoteCommand` and `timbreSignature: computeTimbreSignature(timbre)` on `ScheduledVoiceRecord`.
  - In `HotSwapReconciler.reconcile` (`hotSwap.ts`), compute `nextSig = computeTimbreSignature(nextPlan.timbreForPart(voice.partId))` and require `voice.timbreSignature === nextSig` so any preset, instrument, `midiProgram`, or shaping slider change triggers 15 ms `FadeOutVoice`.
  - In `sessionHelpers.ts`:
    - Emit `ApplyTimbreFormants` inside `buildBusAndMixEffects` when `plan.partTimbreEntries().length > 0` AND inside `commitSwapAudioPhase` when `swap.nextPlan.partTimbreEntries().length > 0`.
    - Accept optional `timbre?: PartTimbrePlan` in `buildAuditionCommands` and attach it onto each emitted `AuditionNoteCommand`.
  - In `session.ts`, forward `cmd.timbre` in `handleAuditionChord` (keeping `session.ts <= 500` LOC).
  - In `webAudioPlayer.ts`, type `WebAudioPlayerDeps.mixBus` as `PartMixBusPort & Partial<TimbreFormantBusPort>`, accept optional `timbre?: PartTimbrePlan` on `auditionChord`, and handle `case "ApplyTimbreFormants"` by calling `this.mixBus.applyTimbreFormants?.(u.partId, u.timbre, effect.rampSec)` (keeping `webAudioPlayer.ts <= 500` LOC).
  - Update `harness.ts` to capture `appliedTimbreFormants` calls and add tests in `timbre.test.ts` verifying `FIX-AC7-03` (Subcases A, B, C) and backward-compatible 1/2/3-arg `auditionChord` dispatch.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- playback/core/__tests__/ playback/__tests__/ playback/timbre.test.ts
  ```
- **`done_when`:** `typecheck` passes with zero errors, `session.ts <= 500` LOC, `webAudioPlayer.ts <= 500` LOC, every interface in `ports.ts` has `<= 4` methods, `gate3.hotswap.test.ts` / `webAudioPlayer.contract.test.ts` / `purity.test.ts` pass unmodified, and `FIX-AC7-03` subcases A/B/C pass.

---

### `WPD-04` — Synth, Hybrid Sample & Audition DSP Adapters (Preserving Legacy Invariants)
- **`deps`:** `["WPD-03"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/synthFallbackVoice.ts` *(modify — keep `<= 350` LOC)*
  - `web/src/playback/adapters/hybridVoiceRenderer.ts` *(modify — keep `<= 380` LOC)*
  - `web/src/playback/adapters/auditionVoice.ts` *(modify — keep `<= 280` LOC)*
  - `web/src/playback/timbre.test.ts` *(expand — add `FIX-AC5-01..04` and `FIX-AC8-02` adapter tests)*
- **Implementation Requirements:**
  - **`SynthFallbackVoiceAdapter` (`synthFallbackVoice.ts`):**
    - Keep `SYNTH_TIMBRES` exported verbatim; when `cmd.timbre === undefined`, preserve the exact legacy 2-oscillator graph with `0` LFOs and `env` allocated last (`FIX-AC5-02`).
    - When `cmd.timbre !== undefined`, apply `TimbreProfileVO` DSP curves: dual carrier waveforms (`osc1`, `osc2`), warmth detune & `osc2Gain`, brightness lowpass `BiquadFilterNode`, gated LFO (`vibrato.enabled` -> `lfo -> lfoGain -> osc1.detune & osc2.detune`; `0` LFOs if depth or rate is `0`), and ADSR envelope `GainNode` allocated **last** (`createdGains.at(-1)`).
    - Track all nodes (including optional `lfo`/`lfoGain`) in `ActiveSynthVoice`; enforce idempotent single-stop teardown (`entry.stopped`) and disconnect all nodes on `onended` (`FIX-AC5-04`).
  - **`HybridSampleVoiceAdapter` (`hybridVoiceRenderer.ts`):**
    - When `cmd.timbre === undefined`, preserve exact legacy raw sample + non-sample delegation (`voices.test.ts` unchanged).
    - When `cmd.timbre !== undefined`:
      - Delegate `felt-piano`, `electric-piano`, and all non-sample families (`!shouldUseSampleLayerForTimbre`) to `this.synthDelegate.scheduleNote(cmd)`.
      - For `grand-piano` and `choir-*`, if the primary decoded sample buffer is absent, delegate cleanly to `this.synthDelegate.scheduleNote(cmd)` (`FIX-AC5-03` fallback).
      - When the sample buffer is present, route `source -> filter (brightness LPF) -> voiceGain (ADSR, created last) -> dest`, attaching LFO vibrato to `source.detune` only when `vibrato.enabled && "detune" in source && source.detune != null`.
      - Track and cleanly stop/disconnect all sources, LFOs, filters, and gains with idempotent `entry.stopped` guard (`FIX-AC5-04`).
  - **`HybridAuditionVoiceAdapter` (`auditionVoice.ts`):**
    - When `cmd.timbre === undefined`, preserve exact legacy 1-osc / warm-piano behavior (`FIX-AC8-01`).
    - When `cmd.timbre !== undefined`, synthesize offline per note using preset dual waveforms, warmth detune & `osc2Gain`, brightness LPF, optional gated LFO, optional 3-band formant bank for vocal timbres, and ADSR envelope `GainNode` (created last), tracking all stop targets and disconnectable nodes cleanly (`FIX-AC8-02`).
  - Expand `timbre.test.ts` with `FIX-AC5-01..04` and `FIX-AC8-02` unit tests (including LFO suppression when depth or rate is `0`, all 14 presets in hybrid routing, missing-buffer fallback, double-stop idempotency, and zero-leak disconnect checks).
- **`oracle`:**
  ```bash
  npm --prefix web run test -- playback/adapters/__tests__/voices.test.ts playback/timbre.test.ts
  ```
- **`done_when`:** Unmodified `voices.test.ts` passes 100%, and all `FIX-AC5-01..04` and `FIX-AC8-01..02` tests in `timbre.test.ts` pass with zero double-stop errors or leaked nodes.

---

### `WPD-05` — Live Multi-Vowel Formant Morphing & Dynamic Mix-Bus Switching
- **`deps`:** `["WPD-03"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/partMixBus.ts` *(modify — keep `<= 390` LOC)*
  - `web/src/playback/timbre.test.ts` *(expand — add `FIX-AC6-01..03` mix-bus tests)*
- **Implementation Requirements:**
  - Implement `TimbreFormantBusPort` (`applyTimbreFormants(partId, timbre, rampSec)`) on `WebAudioPartMixBusAdapter` alongside existing `PartMixBusPort`.
  - Refactor `formantNodes` into typed `formantBands: FormantBandNodes[]` (`{ filter: BiquadFilterNode; gain: GainNode }`) and track `activeFormantCount` / `vowelMorphPct?` on `PartBusTelemetry` without breaking any existing telemetry fields.
  - **Vocal -> Vocal morph (`FIX-AC6-01`):** Reuse the exact 3 existing bandpass `BiquadFilterNode` instances (zero new `createBiquadFilter` calls), ramping `frequency`, `Q`, and `gain` smoothly via `rampParam` toward `interpolateVowelFormants(timbre.vowelMorphPct)` over `rampSec`, keeping `partMixGain` reference unchanged.
  - **Vocal <-> Non-Vocal switch (`FIX-AC6-02`):**
    - Vocal -> Non-Vocal: disconnect and remove the 3 formant bands (`0` active bandpass filters), ramp `vocalInput.gain -> 0` and `pianoInput.gain -> 1`, preserving `partMixGain` reference, gain value, and stage coordinates.
    - Non-Vocal -> Vocal: allocate 3 bandpass filters tuned to `interpolateVowelFormants(timbre.vowelMorphPct)` wired `vocalInput -> bp -> bandGain -> partMixGain`, ramp `vocalInput.gain -> 1` and `pianoInput.gain -> 0`, preserving `partMixGain` and stage coordinates.
  - **Headless safety (`FIX-AC6-03`):** `null` or closed `AudioContext` updates telemetry cleanly and never throws.
  - Keep `ensurePartBus(partId, role)` 100% compatible with unmodified `loaderAndMixBus.test.ts`.
  - Expand `timbre.test.ts` with `FIX-AC6-01..03` unit tests.
- **`oracle`:**
  ```bash
  npm --prefix web run test -- playback/adapters/__tests__/loaderAndMixBus.test.ts playback/timbre.test.ts
  ```
- **`done_when`:** Unmodified `loaderAndMixBus.test.ts` passes 100%, and `FIX-AC6-01` (0 new filter allocations on morph), `FIX-AC6-02` (3<->0 dynamic switch preserving `partMixGain`), and `FIX-AC6-03` (headless safety) all pass.

---

### `WPD-06` — Full `timbre.test.ts`, Purity/LOC Ceilings, Ontology Check & Frozen Oracle
- **`deps`:** `["WPD-04", "WPD-05"]`
- **`blast_radius`:**
  - `web/src/playback/timbre.test.ts` *(verify & finalize — offline `globalThis.fetch` zero-call spy & headless full-player check for `FIX-AC9-01..02`)*
- **Implementation Requirements:**
  - Confirm `web/src/playback/timbre.test.ts` covers every single item in `FIX-AC9-01` (all 14 presets, integer bounds, monotonic LPF & warmth orthogonality, ADSR & short-note clamp, LFO activation/suppression, 4-vowel anchors + midpoint + clamp, hybrid routing + missing-buffer fallback, mix-bus zero-realloc morph + vocal/non-vocal switch, hot-swap 15 ms fade-out, 1/2/3-arg `auditionChord`, headless `null` `AudioContext` no-op safety) and `FIX-AC9-02` (`globalThis.fetch` spy asserts `0` calls).
  - Run full Web typecheck and full Vitest suite (`npm --prefix web run typecheck && npm --prefix web run test`).
  - Verify `web/src/playback/webAudioPlayer.ts <= 500` LOC and every non-test file in `web/src/playback/core/` `<= 500` LOC.
  - Verify `bizwf ontology check` passes (`status: ok`, 0 diagnostics).
  - Confirm zero edits to forbidden/protected paths (`pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).
  - Run `./scripts/goal-timbre-oracle.sh` and confirm `check:wasm-build-and-contracts` (Check 7) and `check:web-playback-timbre-dsp` (Check 9) PASS alongside all 6 prior checks (`>= 8/12` checks, `BIZWF_ORACLE_METRIC >= 66.67`) without adding stub editor tests to game Check 8.
- **`oracle`:**
  ```bash
  test -f web/src/playback/timbre.test.ts && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' web/src/playback/webAudioPlayer.ts $(ls web/src/playback/core/*.ts | grep -v '\.test\.ts$') && \
  bizwf ontology check && \
  test -z "$(git diff --name-only -- pkg/core cmd web/src/contracts web/src/core-client web/src/editor web/e2e scripts/goal-timbre-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  ./scripts/goal-timbre-oracle.sh | tee /tmp/timbre-oracle-wpd.out && \
  ! grep -q '^\[FAIL\] check:wasm-build-and-contracts:' /tmp/timbre-oracle-wpd.out && \
  ! grep -q '^\[FAIL\] check:web-playback-timbre-dsp:' /tmp/timbre-oracle-wpd.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 66.67)}' /tmp/timbre-oracle-wpd.out
  ```
- **`done_when`:** Typecheck, entire Vitest suite (including `timbre.test.ts`, `purity.test.ts`, `voices.test.ts`, `loaderAndMixBus.test.ts`, `gate3.hotswap.test.ts`, and `web/src/editor/**`), LOC ceilings, `bizwf ontology check`, protected-path isolation check, and `./scripts/goal-timbre-oracle.sh` (`>= 8/12`, `BIZWF_ORACLE_METRIC >= 66.67`, zero regressions) all exit `0`.
