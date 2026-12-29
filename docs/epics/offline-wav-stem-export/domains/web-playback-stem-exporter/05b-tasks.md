# 05b. Implementation Task DAG — `web-playback-stem-exporter` (`offline-wav-stem-export`)

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Bounded Domain:** `web-playback-stem-exporter` (Sequential Wave 1 — merges onto `main` before Wave 2 `web-editor-stem-export-ui`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/contracts/{playback,index}.ts`, `web/src/playback/core/{errors,stemExporter}.ts`, `web/src/playback/index.ts`, `web/src/playback/core/__tests__/stemExporter.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters/**`, `web/src/playback/core/{validatedPlan,planValidation,mixAndStage,tempoAndLoop,timbrePresets,session,sessionLoop,sessionHelpers,hotSwap,policies,audioCatalog,silenceTrim,commands,effects}.ts`, `web/src/editor/**`, `web/src/main.ts`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `web/index.html`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`W1-01`** | Shared `StemExportPort` Contracts & `ErrInvalidStemExport` Error Code | `[]` | `StemExportRequest`, `StemExportResult`, `StemExportPort` in `web/src/contracts/{playback,index}.ts`; `"ErrInvalidStemExport"` in `web/src/playback/core/errors.ts` |
| **`W1-02`** | Pure RIFF/WAVE PCM16 Encoder & Multi-Mode Stem Synthesizer (`stemExporter.ts`) | `["W1-01"]` | `web/src/playback/core/stemExporter.ts` (`<= 500` LOC: `StemRenderSpec`, `StereoPcmBuffer`, `encodeWav16`, `renderStemWav`, `PureStemExporter`, `createPureStemExporter`) + `web/src/playback/index.ts` re-exports |
| **`W1-03`** | Comprehensive `stemExporter.test.ts` Unit & Mutant-Killing Suite (`AC-1`–`AC-3`) | `["W1-02"]` | `web/src/playback/core/__tests__/stemExporter.test.ts` covering `FX-01a..c`, `FX-02a..g`, `FX-03a..g` and killing mutants `M1.1–M1.5`, `M2.1–M2.5`, `M3.1–M3.6` |
| **`W1-04`** | Wave 1 Purity, LOC Cap, Ontology, Oracle Contract & Scope Verification Gate | `["W1-03"]` | Green `typecheck`, full `vitest`, `purity.test.ts`, `<= 500` LOC check, `bizwf ontology check --json`, `check:stem-exporter-contracts` static parity, and zero-diff protected/out-of-scope audit |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Playback Purity & 500-LOC Hard Gate (`purity.test.ts`):** `web/src/playback/core/stemExporter.ts` MUST stay strictly `<= 500` lines (target `350–410` lines) and contain zero forbidden tokens (`window`, `document`, `AudioContext`, `webkitAudioContext`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`, `fetch(`, `requestAnimationFrame`, `setInterval`, `setTimeout`, `performance`, `__jiwaCore`, `engraver`, `editor`, `ScoreDTO`, or duplicate `Rational`). **Never name any variable `window`** (use `loopWin` / `sliceRange`).
2. **Strict `docs/ontology.cue` Boundaries:** `web/src/contracts/playback.ts` (`web_contracts`) has `allowed_imports: []`; `web/src/playback/core/stemExporter.ts` (`web_playback`) has `allowed_imports: ["web_contracts"]`. Zero imports from `web_editor`, `web_engraver`, or `web_core_client`.
3. **Behavioral Richness & Complexity Ceilings (`coding-ontology/v1`):** Model `StemRenderSpec` and `StereoPcmBuffer` as behaviorally rich Value Objects (zero anemic `0`-method structs for core state), keep every helper `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and `<= 4` parameters using flat early-return guard clauses.
4. **Empirical `planValidation.ts` Humanization Bound (`FX-03b`):** `validatePlaybackPlanDTO` in frozen `web/src/playback/core/planValidation.ts` enforces `timingOffsetUs in [-6000..6000]`. Keep `planValidation.ts` untouched; in `stemExporter.ts` clamp onset with `Math.max(0, ev.startSec + ev.timingOffsetUs / 1_000_000)`, and in `FX-03b` tests use valid negative humanization (e.g., `startSec: 0, timingOffsetUs: -5000`, giving `-0.005s` clamped to `0`) alongside straddling loop-boundary events.
5. **Oracle Substring Contract (`check:stem-exporter-contracts`):** `stemExporter.ts` MUST explicitly contain `"RIFF"`, `"WAVE"`, `"full"`, `"spotlight"`, `"hard-solo"`, `"missing-one"`, `encodeWav16`, and `renderStemWav`, and unit tests MUST live in `web/src/playback/core/__tests__/stemExporter.test.ts` (matching `*stem*.test.ts`).

---

## 3. Detailed Task Specifications

### `W1-01` — Shared `StemExportPort` Contracts & `ErrInvalidStemExport` Error Code
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/playback.ts` *(modify — add `StemExportRequest`, `StemExportResult`, `StemExportPort`)*
  - `web/src/contracts/index.ts` *(modify — re-export `StemExportPort`, `StemExportRequest`, `StemExportResult`)*
  - `web/src/playback/core/errors.ts` *(modify — add `"ErrInvalidStemExport"` to `PlaybackErrorCode`)*
- **Implementation Requirements:**
  - Append `StemExportRequest`, `StemExportResult`, and `StemExportPort` (`1` method: `renderStem(request: StemExportRequest): StemExportResult`) verbatim from `05a-trd-ii.md` Section 4.2 to `web/src/contracts/playback.ts` without introducing any new external imports.
  - Export `StemExportPort`, `StemExportRequest`, and `StemExportResult` from `web/src/contracts/index.ts` under the `./playback` type re-export block.
  - Add `| "ErrInvalidStemExport"` to `PlaybackErrorCode` in `web/src/playback/core/errors.ts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/playback/core/__tests__/purity.test.ts && \
  bizwf ontology check --json
  ```
- **`done_when`:** TypeScript typecheck passes, `purity.test.ts` passes, `bizwf ontology check --json` reports `status: "ok"` with `0` diagnostics, and all 3 contract types plus `"ErrInvalidStemExport"` are exported cleanly.

---

### `W1-02` — Pure RIFF/WAVE PCM16 Encoder & Multi-Mode Stem Synthesizer (`stemExporter.ts`)
- **`deps`:** `["W1-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/stemExporter.ts` *(new — `<= 500` LOC pure stereo PCM16 RIFF/WAVE encoder & multi-mode DSP synthesizer)*
  - `web/src/playback/index.ts` *(modify — re-export `encodeWav16`, `renderStemWav`, `createPureStemExporter`, `StemExportPort`, `StemExportRequest`, `StemExportResult`)*
- **Implementation Requirements:**
  - Implement `web/src/playback/core/stemExporter.ts` strictly `<= 500` LOC (target `350–410` LOC) with zero browser/WebAudio globals and zero `window` identifiers:
    - Export constants `DEFAULT_STEM_SAMPLE_RATE = 22050`, `MIN_STEM_SAMPLE_RATE = 8000`, `MAX_STEM_SAMPLE_RATE = 96000`, `MAX_STEM_RELEASE_TAIL_SEC = 0.45`, `MIN_EMPTY_STEM_FRAMES = 64`, `STEM_PEAK_TARGET = 0.92`, plus type re-exports `StemExportPort`, `StemExportRequest`, `StemExportResult`.
    - Implement `encodeWav16(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array`:
      - Validate `left.length === right.length` and integer `sampleRate in [8000..96000]` (throw `PlaybackDomainError("ErrInvalidStemExport", ...)` otherwise).
      - Write canonical 44-byte little-endian `RIFF`/`WAVE`/`fmt `/`data` PCM16 stereo header (`audioFormat = 1`, `channels = 2`, `bitsPerSample = 16`, `byteRate = sampleRate * 4`, `blockAlign = 4`) and interleaved `int16` samples clamping non-finite inputs to `0` and finite values to `[-1, 1]` before int16 scaling (`-32768..32767`).
    - Implement `StereoPcmBuffer` Value Object (`allocate(frameCount, sampleRate)`, `mixAt(frameIdx, leftVal, rightVal)`, `normalizePeak(targetPeak = STEM_PEAK_TARGET)`, `toWav16Bytes()`):
      - `normalizePeak` scans stereo channels (defensively ignoring non-finite samples), scales by `targetPeak / maxAbs` iff `maxAbs > 1e-6` (returning `targetPeak <= 0.95`), and leaves silence untouched (returning `0`).
    - Implement `StemRenderSpec` Value Object (`fromRequest(request)`, `sliceBounds()`, `resolveMixTarget(partId)`, `resolveStageParams(partId)`, `collectRenderableNotes()`, `computeFrameCount(notes)`):
      - Validate `request`, `sampleRate`, and `mix` (`mode` strictly in `["full", "spotlight", "hard-solo", "missing-one"]`, `mutedPartIds` array, valid `focusedPartId`), throwing `ErrInvalidStemExport` on violation.
      - Parse `plan` via `ValidatedPlaybackPlan.fromDTO`, `tempo` via `TempoTrainerState.fromDTO` (or `TempoTrainerState.default()`), `loopWin` via `plan.resolveLoopWindow(loopBracket)`, `profiles` via `plan.partProfiles()`, mix targets via `DEFAULT_PART_MIX_POLICY.computeTargets(profiles, mix)`, and stage acoustics via `StagePositionVO.fromDTO` (override keyed by `partId`) or `StagePositionVO.defaultForRole(profile.role)`.
      - Resolve timbre strictly by `partId` via `plan.timbreProfileForPart(partId)` (`TimbreProfileVO`), falling back cleanly to `BUILTIN_TIMBRE_PRESETS` family defaults + `getFormantBankSpec(role).bands` when `partTimbres` is omitted.
      - Clip humanized event onsets (`Math.max(0, ev.startSec + ev.timingOffsetUs / 1_000_000)`) and straddling durations cleanly to `[sliceStartSec, sliceEndSec]`, scale via `tempo.scaleDurationSec`, cap release tails to `<= 0.45s`, cap total duration to `scaledSliceSec + 0.45s`, and guarantee `frameCount >= 64` for empty/rest-only slices.
    - Implement pure deterministic DSP note synthesis helper (`synthesizeNoteIntoBuffer`):
      - Dual detuned oscillators (`osc1`/`osc2`, `sine`/`triangle`/`sawtooth`/`square`) + vibrato LFO (`computeVibratoParams`),
      - Nyquist-clamped (`[30, 0.45 * sampleRate]`) 1-pole brightness + stage air-absorption LPF,
      - Nyquist-clamped (`[30, 0.45 * sampleRate]`) 3-band Direct-Form-II-Transposed bandpass formant resonator for vocal notes (plus Spotlight vocal `pianoSendGain` attack blend when `pianoSendGain > 0`),
      - Linear ADSR envelope with hairpin velocity interpolation (`velocity` -> `endVelocity`),
      - Constant-power stereo panning from `StagePositionVO.toAcousticParams().pan` and `depthGainLinear`.
    - Implement `PureStemExporter implements StemExportPort`, `renderStemWav(request)`, and `createPureStemExporter(): StemExportPort`.
  - Re-export `encodeWav16`, `renderStemWav`, `createPureStemExporter`, and `type { StemExportPort, StemExportRequest, StemExportResult }` from `web/src/playback/index.ts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/playback/core/__tests__/purity.test.ts && \
  test "$(wc -l < web/src/playback/core/stemExporter.ts)" -le 500
  ```
- **`done_when`:** TypeScript typecheck passes, `purity.test.ts` passes with zero forbidden tokens, `stemExporter.ts` is `<= 500` lines, and `web/src/playback/index.ts` exports all 6 contract symbols.

---

### `W1-03` — Comprehensive `stemExporter.test.ts` Unit & Mutant-Killing Suite (`AC-1`–`AC-3`)
- **`deps`:** `["W1-02"]`
- **`blast_radius`:**
  - `web/src/playback/core/__tests__/stemExporter.test.ts` *(new — complete black-box & boundary unit suite covering `FX-01a..c`, `FX-02a..g`, `FX-03a..g`)*
- **Implementation Requirements:**
  - Author a clean RIFF/WAVE binary test parser helper inside `stemExporter.test.ts` (matching `parseWav16` in the goal oracle) computing `audioFormat`, `channels`, `sampleRate`, `byteRate`, `blockAlign`, `bitsPerSample`, `dataBytes`, `durationSec`, `rms`, left/right channel RMS, and cross-buffer `diffRms`.
  - Cover **AC-1 (`FX-01a..c`, killing `M1.1–M1.5`):**
    - `FX-01a`: `left=[0, 0.5, -0.5, 1]`, `right=[0, -0.5, 0.5, -1]` at `22050 Hz` -> exact `60`-byte output, every little-endian header offset (`0..43`), exact PCM16 sample values, and mismatched channel length rejection (`ErrInvalidStemExport`).
    - `FX-01b`: `left=[NaN, Infinity, 2.5]`, `right=[-Infinity, -2.5, 0]` -> non-finite mapped to `0`, `2.5 -> 32767`, `-2.5 -> -32768` with zero wraparound.
    - `FX-01c`: Verify `createPureStemExporter().renderStem(...)` implements `StemExportPort` and matches `renderStemWav(...)` byte-for-byte; verify public barrel imports from `../../index`.
  - Cover **AC-2 (`FX-02a..g`, killing `M2.1–M2.5`):**
    - Deterministic 4-part SATB `PlaybackPlan` (`2` bars, `96 BPM`, `4/4`, Soprano `C5`, Alto `G4`, Tenor `E4`, Bass `C3`):
    - `FX-02a`: `mode: "full"` -> valid stereo PCM16 WAV, `rms > 0.003`, `peakLinear <= 0.95`.
    - `FX-02b`: `mode: "hard-solo"` for Soprano vs Bass -> both `rms > 0.003`, `diffRms > 0.005`.
    - `FX-02c`: `mode: "spotlight"` for Soprano -> valid stereo WAV measurably different from both `full` and `hard-solo` (`diffRms > 0.003`).
    - `FX-02d`: `mode: "missing-one"` for Soprano -> valid stereo WAV measurably different from both `full` and `hard-solo` (`diffRms > 0.003`).
    - `FX-02e`: Omitted `partTimbres` falls back to `BUILTIN_TIMBRE_PRESETS` and `getFormantBankSpec` without throwing and emits audible stereo audio (`rms > 0.003`).
    - `FX-02f`: Asymmetric `stagePositions` (e.g., hard left `x: 0.05` vs hard right `x: 0.95`) produce measurably different left vs right channel RMS.
    - `FX-02g`: Repeated identical `renderStemWav` calls produce byte-for-byte identical `wavBytes`.
    - Also assert invalid `mix.mode` throws `PlaybackDomainError` with `code === "ErrInvalidStemExport"`.
  - Cover **AC-3 (`FX-03a..g`, killing `M3.1–M3.6`):**
    - `FX-03a`: 4-bar score (`96 BPM`), loop bars `1–2` (`startMeasureIndex: 0, endMeasureIndex: 1`) -> `durationSec` in `[5.0, 5.45]` (proving loop slicing + `<= 0.45s` release tail cap).
    - `FX-03b`: Beat-0 note with negative humanization (`startSec: 0, timingOffsetUs: -5000`, valid under `planValidation.ts`) plus straddling notes crossing loop start/end boundaries -> onset clamps safely to `>= 0`, straddling notes clip cleanly without buffer overrun or `NaN`.
    - `FX-03c`: Loop bars `1–2` at `100%` (`10000 bps`) vs `75%` (`7500 bps`) -> `durationAt75 > durationAt100 * 1.20` and both remain valid & non-silent.
    - `FX-03d`: 8-voice `ssaattbb-choir` fixture (`p_s1`, `p_s2`, `p_a1`, `p_a2`, `p_t1`, `p_t2`, `p_b1`, `p_b2`) with distinct pitches in `S1`/`S2` and `T1`/`T2` -> `hard-solo` `S1` vs `S2` and `T1` vs `T2` both yield `diffRms > 0.005` (proving strict `partId` keying with zero role collision).
    - `FX-03e`: Empty score (`events: [], measureSpans: [], totalDurationSec: 0`) AND rest-only 2-bar slice (`events: []`, `totalDurationSec: 5.0`) -> `frameCount >= 64` (`dataBytes >= 256`), `peakLinear === 0`, zero `NaN` samples, valid RIFF/WAVE header.
    - `FX-03f`: `sampleRate: 8000` with bright vocal high formants (`vowelMorphPct: 100`, `brightnessPct: 100`) -> valid non-silent output with zero `NaN` (proving Nyquist filter clamping below `3600 Hz`).
    - `FX-03g`: Invalid `sampleRate` values (`4000`, `192000`, `22050.5`, `NaN`) -> each throws `PlaybackDomainError` with `code === "ErrInvalidStemExport"`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/playback/core/__tests__/stemExporter.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** Typecheck passes, every `FX-01a..c`, `FX-02a..g`, and `FX-03a..g` test passes deterministically with zero skipped tests, and all mutants `M1.1–M3.6` are killed.

---

### `W1-04` — Wave 1 Purity, LOC Cap, Ontology, Oracle Contract & Scope Verification Gate
- **`deps`:** `["W1-03"]`
- **`blast_radius`:**
  - *Verification-only gate (zero new production edits unless fixing a verification failure strictly within Wave 1 exclusive write scope)*
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck` and full `npm --prefix web run test` (`-- --run`) to certify zero regressions across all playback, editor, engraver, and contract suites.
  - Run `bizwf ontology check --json` and confirm `"status": "ok"` with `0` diagnostics.
  - Verify `wc -l web/src/playback/core/stemExporter.ts <= 500` and confirm `check:stem-exporter-contracts` requirements (`RIFF`, `WAVE`, `hard-solo`/`spotlight`, `encodeWav`/`renderStem` in `web/src/playback/core/stemExporter.ts`, plus `stemExporter.test.ts`).
  - Run `git diff --exit-code` across all out-of-scope, Wave 2, Go core, and protected paths to prove strict scope isolation.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run && \
  bizwf ontology check --json && \
  test "$(wc -l < web/src/playback/core/stemExporter.ts)" -le 500 && \
  git diff --exit-code -- \
    web/src/playback/webAudioPlayer.ts \
    web/src/playback/adapters \
    web/src/editor \
    web/src/main.ts \
    web/e2e \
    pkg/core \
    cmd \
    web/index.html \
    docs/ontology.cue \
    scripts/goal-rehearsal-ux-oracle.sh \
    scripts/goal-verify.sh
  ```
- **`done_when`:** All commands exit `0`, Vitest passes with `0` failures, `bizwf ontology check --json` reports `0` diagnostics, `stemExporter.ts <= 500` LOC, and zero out-of-scope or protected paths are modified.
