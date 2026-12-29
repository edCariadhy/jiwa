# 05a. TRD II — Domain & Essential Complexity Design (`web-playback-stem-exporter`)

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Bounded Domain:** `web-playback-stem-exporter` (Sequential Wave 1 — merges onto `main` before Wave 2 `web-editor-stem-export-ui`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `04a-trd-i-c4.md` (`approved_by: goal-charter:free-choral-wedge`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`web-playback-stem-exporter`)  
> **State Diagram:** `state_diagram_needed: false` *(Pure functional synthesis pipeline `PlaybackPlan + StemExportRequest -> StemExportResult`; zero multi-stage lifecycle or persistent state machine)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_contracts` has `allowed_imports: []`, `web_playback` has `allowed_imports: ["web_contracts"]`, `web_editor` has `allowed_imports: ["web_contracts"]`; zero duplicate `Rational` or cross-domain ownership drift)  
> **Exclusive Write Scope:** `web/src/contracts/{playback,index}.ts`, `web/src/playback/core/{errors,stemExporter}.ts`, `web/src/playback/index.ts`, `web/src/playback/core/__tests__/stemExporter.test.ts`  
> **Frozen / Forbidden Paths:** `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters/**`, `web/src/playback/core/{validatedPlan,planValidation,mixAndStage,tempoAndLoop,timbrePresets,session,sessionLoop,sessionHelpers,hotSwap,policies,audioCatalog,silenceTrim,commands,effects}.ts`, `web/src/editor/**`, `web/src/main.ts`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

`jiwa` currently synthesizes choral audio only in real time through Web Audio nodes, leaving choir directors and commuting singers unable to export standalone `.wav` practice tracks offline. This Wave 1 domain defines the `StemExportPort` contract in `web_contracts` and implements a pure, deterministic stereo PCM16 RIFF/WAVE encoder and multi-mode DSP synthesizer in `web/src/playback/core/stemExporter.ts` (`<= 500` LOC) reusing every validated playback core Value Object and Policy. Every render executes bit-identically in Node/Vitest and headless Chromium with zero Web Audio or DOM globals, isolating 4-part SATB and 8-part SSAATTBB divisi voices strictly by `partId`.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Ontology-Safe Port** | `StemExportRequest`, `StemExportResult`, `StemExportPort` (`1` method) in `web/src/contracts/playback.ts` |
| **Pure DSP & WAV Engine** | `web/src/playback/core/stemExporter.ts` (~350–410 LOC, hard ceiling `<= 500` LOC, zero browser tokens) |
| **Audio Format & Headroom** | Canonical 44-byte stereo 16-bit LE PCM RIFF/WAVE (`22050 Hz` default), peak-normalized to `0.92` (`<= 0.95`) |
| **Mix & Divisi Isolation** | All `4` modes (`full`, `spotlight`, `hard-solo`, `missing-one`) keyed strictly by `partId` (`S1` vs `S2`, `T1` vs `T2`) |
| **Loop, Tempo & Safety** | `LoopWindow` clipping, `TempoTrainerState` scaling, `<= 0.45s` release cap, Nyquist filter clamp, `>= 64` empty frames |
| **Verification Gate** | Green `typecheck`, `stemExporter.test.ts`, `purity.test.ts`, `bizwf ontology check --json`, `check:stem-exporter-contracts` |

---

## Worked Example (Pure Two-Bar SATB & Eight-Voice Divisi Stem Render)

Trace how pure Wave 1 domain objects synthesize offline WAV stems with zero DOM, Web Audio, or network dependencies:

1. **Validate & parse boundary request (`StemRenderSpec.fromRequest`):** Caller supplies a 4-part SATB `PlaybackPlan` (`96 BPM`, `4/4`, 4 bars = `10.0s`), `mix: { mode: "hard-solo", focusedPartId: "p_soprano", mutedPartIds: [] }`, `loopBracket: { startMeasureIndex: 0, endMeasureIndex: 1 }`, `tempo: { rateBps: 7500, rampStepBps: 0 }`, and `sampleRate: 22050`. `StemRenderSpec.fromRequest` validates the plan via `ValidatedPlaybackPlan.fromDTO`, checks `mix.mode` and `sampleRate`, resolves `LoopWindow` (`[0.0s, 5.0s]`), resolves `TempoTrainerState` (`0.75x` -> `6.667s` scaled window), computes `PartMixTarget` gains via `PartMixPolicy` (`p_soprano: 1.0`, all others `0.0`), and computes `StageAcousticParams` via `StagePositionVO`.
2. **Slice, clip & synthesize notes (`PureStemExporter.renderStem`):** Events are filtered to `partMixGain > 0`, humanized onsets are clamped (`Math.max(0, startSec + timingOffsetUs / 1e6)`), straddling durations are clipped to `[0.0s, 5.0s]`, onset/duration are scaled by `1 / 0.75`, and effective release tails are bounded to `<= 0.45s`. Each note renders through dual detuned oscillators with vibrato LFO, ADSR envelope, Nyquist-clamped 1-pole brightness/stage LPF, 3-band vocal formant biquad bank (clamped to `[30, 0.45 * sampleRate]`), and constant-power stereo panning into `StereoPcmBuffer`.
3. **Normalize & frame RIFF/WAVE bytes (`StereoPcmBuffer` + `encodeWav16`):** `StereoPcmBuffer.normalizePeak(0.92)` scales stereo samples safely when `maxAbs > 1e-6` (`peakLinear = 0.92 <= 0.95`) and skips scaling on silence (`peakLinear = 0`, zero `NaN`). `toWav16Bytes()` writes the 44-byte little-endian `RIFF`/`WAVE`/`fmt `/`data` header and interleaved `int16` PCM frames. Repeating the call yields byte-for-byte identical `Uint8Array` output, and repeating for `p_s1` vs `p_s2` on `ssaattbb-choir` yields isolated waveforms (`diffRms > 0.005`) with zero role collision.

---

## 1. First-Principles Domain Invariants

Before naming any browser API or UI adapter, `web-playback-stem-exporter` is specified as pure algebraic transformations ($\text{Request} \rightarrow \text{Result} \cup \text{PlaybackDomainError}$):

```text
Spec Parsing:       StemExportRequest -> StemRenderSpec U PlaybackDomainError
Note Slicing:       StemRenderSpec -> readonly SlicedRenderNote[]
Buffer Synthesis:   StemRenderSpec x readonly SlicedRenderNote[] -> StereoPcmBuffer
Peak Normalization: StereoPcmBuffer x targetPeak -> (StereoPcmBuffer, peakLinear in [0..0.95])
RIFF/WAVE Framing:  Float32Array(L) x Float32Array(R) x sampleRate -> Uint8Array U PlaybackDomainError
```

### 1.1 Irreducible Domain Truths

1. **Canonical Stereo PCM16 RIFF/WAVE Framing (`AC-1`):**
   - `encodeWav16(left, right, sampleRate)` rejects mismatched channel lengths (`left.length !== right.length`) and invalid sample rates (non-integer or outside `[8000..96000]`) with `PlaybackDomainError("ErrInvalidStemExport", ...)`.
   - Output byte length is strictly `44 + frameCount * 4`.
   - Little-endian header invariants: `ChunkID="RIFF"`, `ChunkSize=36 + dataBytes`, `Format="WAVE"`, `Subchunk1ID="fmt "`, `Subchunk1Size=16`, `AudioFormat=1` (PCM), `NumChannels=2`, `SampleRate=sampleRate`, `ByteRate=sampleRate * 4`, `BlockAlign=4`, `BitsPerSample=16`, `Subchunk2ID="data"`, `Subchunk2Size=frameCount * 4`.
   - Sample quantization maps non-finite floats (`NaN`, `+Infinity`, `-Infinity`) strictly to `0` and clamps finite floats into `[-1, 1]` before scaling to signed `int16` (`-32768..32767`) with zero wraparound.
2. **Purity, Zero Browser Globals & 500-LOC Hard Ceiling (`AC-1`):**
   - `web/src/playback/core/stemExporter.ts` must stay strictly `<= 500` lines (target `350–410` lines) and pass `web/src/playback/core/__tests__/purity.test.ts`.
   - Zero forbidden identifiers or browser/WebAudio references (`window`, `document`, `AudioContext`, `webkitAudioContext`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`, `fetch(`, `requestAnimationFrame`, `setInterval`, `setTimeout`, `performance`, `__jiwaCore`, `engraver`, `editor`, `ScoreDTO`, or duplicate `Rational`). Never name any local variable, parameter, or property `window` (use `loopWin` or `sliceRange`).
   - Output is 100% deterministic: zero `Math.random()`, zero wall-clock reads; identical inputs always produce byte-for-byte identical `wavBytes`.
3. **Strict `partId`-Keyed Multi-Mode Isolation (`AC-2`, `AC-3`):**
   - `mix.mode` MUST be validated as one of `"full"`, `"spotlight"`, `"hard-solo"`, or `"missing-one"` (throwing `PlaybackDomainError("ErrInvalidStemExport", ...)` otherwise).
   - Mix gains (via `PartMixPolicy`), timbre resolution (`ValidatedPlaybackPlan.timbreProfileForPart` with family fallback), and stage overrides (`request.stagePositions`) are keyed strictly by `partId` — never by `role`. Eight-voice divisi parts (`S1`/`S2`, `T1`/`T2`) that share a vocal `role` therefore isolate cleanly without cross-bleed (`diffRms > 0.005`).
   - In `"spotlight"` mode, focused vocal parts honor `PartMixPolicy`'s lead blend (`vocalSendGain: 0.794`, `pianoSendGain: 0.562`) while non-focused parts attenuate to `0.2818` (`-11 dB`), producing waveforms measurably distinct from both `"full"` and `"hard-solo"`.
4. **Loop Slicing, Tempo Scaling & Bounded Release Tail (`AC-3`):**
   - When `loopBracket` is provided, canonical slice bounds come from `ValidatedPlaybackPlan.resolveLoopWindow(loopBracket)` (`[loopWin.startSec, loopWin.endSec]`); otherwise `[0, validated.totalDurationSec]`.
   - Humanized event onsets clamp safely with `Math.max(0, ev.startSec + ev.timingOffsetUs / 1_000_000)` (note: `planValidation.ts` enforces valid `timingOffsetUs in [-6000..6000]`, so negative offsets at `startSec = 0` such as `-5000` produce `-0.005s` and clamp cleanly to `0`).
   - Events straddling `sliceStartSec` or `sliceEndSec` clip cleanly to `[Math.max(rawStart, sliceStartSec), Math.min(rawEnd, sliceEndSec)]`; zero-length or out-of-slice events are omitted.
   - Clipped onset and duration scale inversely with rate via `tempo.scaleDurationSec(...)` (`75%` rate produces `1.333x` scaled slice duration, exceeding `> 20%` growth).
   - Per-note release tails are capped at `MAX_STEM_RELEASE_TAIL_SEC = 0.45` seconds, and total rendered duration never exceeds `scaledSliceSec + MAX_STEM_RELEASE_TAIL_SEC`.
5. **Nyquist Filter Stability, Headroom Cap & Empty/Rest-Only Safety (`AC-2`, `AC-3`):**
   - Every brightness LPF cutoff, stage air-absorption LPF cutoff, and vocal formant band center frequency is clamped to `[30, 0.45 * sampleRate]`. Even at `sampleRate = 8000 Hz` (`0.45 * 8000 = 3600 Hz`), biquad poles stay strictly inside the unit circle with zero `NaN` divergence.
   - Peak normalization scales stereo samples by `0.92 / maxAbs` iff `maxAbs > 1e-6`, guaranteeing `peakLinear <= 0.95` on audible audio and `peakLinear === 0` with zero `NaN` on silent/rest-only slices.
   - Empty or rest-only slices emit at least `MIN_EMPTY_STEM_FRAMES = 64` zero-filled stereo frames (`256` data bytes, exceeding `parseWav16`'s `100`-byte minimum floor).

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Offline stem export is a pure stateless functional render (`StemExportRequest -> StemExportResult`) with no lifecycle state machine, so no `05a-web-playback-stem-exporter-state.excalidraw` diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Wave 1 Exclusive File Layout & LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Current -> Est. LOC | Pure Core Responsibility |
| :--- | :---: | :--- |
| `web/src/contracts/playback.ts` | 132 -> ~158 | Add `StemExportRequest`, `StemExportResult`, and `StemExportPort` (`1` method) |
| `web/src/contracts/index.ts` | 119 -> ~123 | Re-export `StemExportPort`, `StemExportRequest`, `StemExportResult` |
| `web/src/playback/core/errors.ts` | 25 -> 26 | Add `"ErrInvalidStemExport"` to `PlaybackErrorCode` union |
| `web/src/playback/core/stemExporter.ts` | new (~375) | `StemRenderSpec`, `StereoPcmBuffer`, pure DSP note renderer, `encodeWav16`, `renderStemWav`, `PureStemExporter`, `createPureStemExporter` (`<= 500` LOC) |
| `web/src/playback/index.ts` | 99 -> ~108 | Re-export `encodeWav16`, `renderStemWav`, `createPureStemExporter`, `StemExportPort`, `StemExportRequest`, `StemExportResult` |
| `web/src/playback/core/__tests__/stemExporter.test.ts` | new (~340) | Unit & mutant-killing tests covering `FX-01a..c`, `FX-02a..g`, `FX-03a..g` (`AC-1`–`AC-3`) |

Every function in `stemExporter.ts` stays `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and `<= 4` parameters using flat early-return guard clauses (`coding-ontology/v1`).

### 2.2 Detailed Pure Algorithms & Mathematical Formulas

#### A. Boundary Parsing & Validation (`StemRenderSpec`)

1. **`validateSampleRate(sampleRate: number): number`:**
   - Guard: if `!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000`, throw `new PlaybackDomainError("ErrInvalidStemExport", ...)`.
2. **`validateMixState(mix: MixState): MixState`:**
   - `VALID_MIX_MODES = new Set<MixMode>(["full", "spotlight", "hard-solo", "missing-one"])`.
   - Guard: reject non-object `mix`, invalid `mix.mode`, non-array `mix.mutedPartIds`, or `focusedPartId !== null && typeof focusedPartId !== "string"` with `PlaybackDomainError("ErrInvalidStemExport", ...)`.
3. **`StemRenderSpec.fromRequest(request: StemExportRequest): StemRenderSpec`:**
   - Guard: reject null/non-object `request` with `ErrInvalidStemExport`.
   - `sampleRate = validateSampleRate(request.sampleRate ?? DEFAULT_STEM_SAMPLE_RATE)`.
   - `mix = validateMixState(request.mix)`.
   - `plan = ValidatedPlaybackPlan.fromDTO(request.plan)` (preserves existing `ErrInvalidPlaybackPlan` contract).
   - `tempo = request.tempo !== undefined ? TempoTrainerState.fromDTO(request.tempo) : TempoTrainerState.default()`.
   - `loopWin = request.loopBracket != null ? plan.resolveLoopWindow(request.loopBracket) : null`.
   - `profiles = plan.partProfiles()` (uses `DEFAULT_PART_PROFILE_RESOLVER`).
   - `mixTargets = DEFAULT_PART_MIX_POLICY.computeTargets(profiles, mix)` stored in `Map<string, PartMixTarget>` keyed strictly by `partId`.
   - `stageByPart`: for each `profile` in `profiles`, if `request.stagePositions` has an own entry for `profile.partId`, validate via `StagePositionVO.fromDTO(...)`; else use `StagePositionVO.defaultForRole(profile.role)`. Store `toAcousticParams()` keyed strictly by `partId`.
4. **Timbre & Formant Fallback (`resolveNoteVoiceParams(partId, instrument, freqHz, durSec)`):**
   - Look up `const vo = this.plan.timbreProfileForPart(partId)`.
   - If `vo` exists:
     - `recipe = vo.recipe()`, `brightness = vo.computeBrightnessFilter(freqHz)`, `adsr = vo.computeAdsr(durSec)`, `warmth = vo.computeWarmth()`, `vibrato = vo.computeVibrato()`.
     - `formants = vo.dto.instrument === "vocal" ? vo.computeVowelFormants() : null`.
   - If `vo` is absent (`partTimbres` omitted on `PlaybackPlan`):
     - Resolve default `BuiltinTimbrePresetSpec` from `BUILTIN_TIMBRE_PRESETS` by `instrument` (`vocal -> "choir-aah"`, `piano -> "grand-piano"`, `strings -> "bowed-strings"`, `woodwind -> "clarinet"`, `brass -> "french-horn"`, `organ -> "pipe-organ"`).
     - Derive `recipe = resolveSynthTimbreRecipe(spec.id, instrument)`, `brightness = computeBrightnessFilter(freqHz, recipe, spec.brightnessPct)`, `adsr = computeAdsrTimings(spec.attackMs, spec.releaseMs, durSec)`, `warmth = computeWarmthDetune(recipe, spec.warmthPct)`, `vibrato = computeVibratoParams(spec.vibratoDepthCents, spec.vibratoRateTenthsHz)`.
     - For `instrument === "vocal"`, resolve role via `profileByPart.get(partId)?.role ?? "melody"` and use `getFormantBankSpec(role).bands`.

#### B. Event Slicing, Clipping & Frame Allocation

1. Slice bounds: `sliceStartSec = loopWin ? loopWin.startSec : 0`, `sliceEndSec = loopWin ? loopWin.endSec : plan.totalDurationSec`, `scaledSliceSec = tempo.scaleDurationSec(Math.max(0, sliceEndSec - sliceStartSec))`.
2. For each `ev` of `plan.events`:
   - `target = spec.resolveMixTarget(ev.partId)`. Guard: if `!target || target.partMixGain <= 0`, skip.
   - `rawStart = Math.max(0, ev.startSec + ev.timingOffsetUs / 1_000_000)` and `rawEnd = Math.max(rawStart, rawStart + ev.durationSec)`.
   - `clippedStart = Math.max(rawStart, sliceStartSec)` and `clippedEnd = Math.min(rawEnd, sliceEndSec)`.
   - Guard: if `clippedEnd <= clippedStart + 1e-6`, skip.
   - `onsetSec = tempo.scaleDurationSec(clippedStart - sliceStartSec)` and `durSec = tempo.scaleDurationSec(clippedEnd - clippedStart)`.
   - Compute bounded release `releaseSec = Math.min(MAX_STEM_RELEASE_TAIL_SEC, Math.max(0.01, adsr.releaseSec))`.
3. Total rendered duration:
   - `maxEndSec = Math.max(scaledSliceSec, maxNoteEndSec)`.
   - `clampedTotalSec = slicedNotes.length > 0 ? Math.min(scaledSliceSec + MAX_STEM_RELEASE_TAIL_SEC, maxEndSec) : scaledSliceSec`.
   - `frameCount = Math.max(MIN_EMPTY_STEM_FRAMES, Math.ceil(clampedTotalSec * sampleRate))`.

#### C. Pure Deterministic DSP Note Synthesis Kernel

For each `SlicedRenderNote`:
1. **Pitch & Oscillators:**
   - `baseFreqHz = 440 * Math.pow(2, (note.midiPitch - 69) / 12)`.
   - `osc2Ratio = Math.pow(2, note.warmth.detuneCents / 1200)`.
   - Track phases `p1`, `p2` in `[0, 1)`; advance per sample by `instFreq / sampleRate` and `(instFreq * osc2Ratio) / sampleRate`, where `instFreq = vib.enabled ? baseFreqHz * Math.pow(2, (vib.depthCents * Math.sin(TWO_PI * vib.rateHz * t)) / 1200) : baseFreqHz`.
   - `sampleWave(wave, phase)`: `"sine"` -> `Math.sin(TWO_PI * phase)`, `"triangle"` -> `4 * Math.abs(phase - 0.5) - 1`, `"sawtooth"` -> `2 * phase - 1`, `"square"` -> `phase < 0.5 ? 1 : -1`.
   - `raw = (sampleWave(recipe.osc1, p1) + note.warmth.osc2Gain * sampleWave(recipe.osc2, p2)) / (1 + note.warmth.osc2Gain)`.
2. **Nyquist-Clamped 1-Pole Brightness + Stage LPF:**
   - `nyquistCap = 0.45 * sampleRate`.
   - `cutoffHz = clamp(Math.min(note.brightness.cutoffHz, note.stage.lpfHz), 30, nyquistCap)`.
   - `lpAlpha = 1 - Math.exp((-TWO_PI * cutoffHz) / sampleRate)`; `lpState += lpAlpha * (raw - lpState)`.
3. **Nyquist-Clamped 3-Band Vocal Formant Biquad Bank:**
   - When `note.formants !== null`, initialize 3 Direct-Form-II-Transposed bandpass filters (`f = clamp(band.frequencyHz, 30, nyquistCap)`, `q = Math.max(0.5, band.q)`, `w0 = (TWO_PI * f) / sampleRate`, `bAlpha = Math.sin(w0) / (2 * q)`, `a0 = 1 + bAlpha`, `b0 = bAlpha / a0`, `b2 = -bAlpha / a0`, `a1 = (-2 * Math.cos(w0)) / a0`, `a2 = (1 - bAlpha) / a0`).
   - Blend `shaped = 0.35 * lpState + 0.65 * formantSum`.
   - When `note.mixTarget.pianoSendGain > 0 && note.instrument === "vocal"` (Spotlight lead blend), blend a crisp decaying piano harmonic attack (`exp(-t * 14) * note.mixTarget.pianoSendGain * 0.45 * sampleWave("triangle", p1)`) with `shaped * note.mixTarget.vocalSendGain` so Spotlight vocal lead acoustics authentically mirror `PartMixPolicy`.
4. **ADSR Hairpin Envelope & Constant-Power Stereo Panning:**
   - `startPeak = clamp((note.velocity / 127) * 0.85, 0.001, 1)`, `endPeak = clamp((note.endVelocity / 127) * 0.85, 0.001, 1)`, `sustainEnd = Math.max(0.0001, endPeak * recipe.sustainRatio)`.
   - Linear attack `[0..attackSec]`, linear sustain/hairpin `(attackSec..durSec]`, linear release `(durSec..durSec + releaseSec]`.
   - Constant-power pan from `note.stage.pan` (`[-0.85..0.85]`): `panAngle = ((note.stage.pan + 1) * Math.PI) / 4`, `gain = note.mixTarget.partMixGain * note.stage.depthGainLinear * env`, `left += sample * gain * Math.cos(panAngle)`, `right += sample * gain * Math.sin(panAngle)`.

#### D. Peak Normalization & RIFF/WAVE Encoding (`StereoPcmBuffer` + `encodeWav16`)

1. `StereoPcmBuffer.normalizePeak(STEM_PEAK_TARGET = 0.92)`:
   - Computes `maxAbs` across `left` and `right` (ignoring/zeroing non-finite values).
   - If `maxAbs > 1e-6`, multiplies every sample in `left` and `right` by `0.92 / maxAbs` and returns `0.92` (`<= 0.95`).
   - Otherwise returns `0`.
2. `encodeWav16(left, right, sampleRate)`:
   - Validates `left.length === right.length` and integer `sampleRate in [8000..96000]` (throws `ErrInvalidStemExport` on failure).
   - Writes canonical 44-byte RIFF/WAVE PCM16 header and interleaved little-endian `int16` samples using `floatToInt16` (`!Number.isFinite(s) ? 0 : clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767)`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Wave 1 owns **zero** adapters, browser APIs, Web Audio nodes, Blob constructors, or DOM hooks. All impure delivery concerns remain strictly isolated in Wave 2 (`web-editor-stem-export-ui`):

| Impure / Adapter Concern (Deferred to Wave 2) | Isolation Boundary Provided by Wave 1 |
| :--- | :--- |
| Browser `Blob("audio/wav")`, `<a download>`, deferred `URL.revokeObjectURL` | Wave 1 returns pure immutable `Uint8Array` (`StemExportResult.wavBytes`) behind `StemExportPort` |
| Composition root wiring (`web/src/main.ts`) | Wave 1 exports `createPureStemExporter(): StemExportPort` from `web/src/playback/index.ts` and `StemExportPort` from `web/src/contracts/index.ts` |
| Lazy `PlaybackPlan` compilation & Share Sheet busy/status UI | Wave 2 `EditorShell` imports only `StemExportPort` from `../../contracts` (`docs/ontology.cue` compliant) and calls `stemExporter.renderStem(req)` |
| Real-time Web Audio playback (`webAudioPlayer.ts`, `adapters/**`) | Completely untouched in Wave 1; offline rendering shares only pure Value Objects and Policies under `web/src/playback/core/` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 ISP & DIP Compliance

- **ISP (`<= 4` methods):** `StemExportPort` has strictly **`1` method** (`renderStem(request: StemExportRequest): StemExportResult`).
- **DIP & Ontology Compliance (`docs/ontology.cue`):** `StemExportPort`, `StemExportRequest`, and `StemExportResult` live in `web_contracts` (`web/src/contracts/playback.ts`, `allowed_imports: []`). Both `web_playback` (`allowed_imports: ["web_contracts"]`) and Wave 2 `web_editor` (`allowed_imports: ["web_contracts"]`) depend strictly inward on `web_contracts`, with zero `web_editor -> web_playback` import edge.

### 4.2 Exact Exported Wave 1 TypeScript Contracts

```ts
// web/src/contracts/playback.ts (re-exported via web/src/contracts/index.ts & web/src/playback/index.ts)
export interface StemExportRequest {
  readonly plan: PlaybackPlan;
  readonly mix: MixState;
  readonly loopBracket?: LoopBracket | null;
  readonly tempo?: TempoTrainerConfig;
  readonly stagePositions?: Readonly<Record<string, StagePosition>>;
  readonly sampleRate?: number; // integer in [8000..96000], default 22050
}

export interface StemExportResult {
  readonly wavBytes: Uint8Array;
  readonly sampleRate: number;
  readonly channels: 2;
  readonly frameCount: number;
  readonly durationSec: number;
  readonly peakLinear: number;
}

export interface StemExportPort {
  renderStem(request: StemExportRequest): StemExportResult;
}
```

```ts
// web/src/playback/core/errors.ts (added union member):
export type PlaybackErrorCode =
  | "ErrInvalidPlaybackPlan"
  | "ErrPlaybackDisposed"
  | "ErrInvalidSeekTime"
  | "ErrInvalidPitchZone"
  | "ErrInvalidLoopBracket"
  | "ErrInvalidTempoTrainer"
  | "ErrInvalidStagePosition"
  | "ErrInvalidAuditionPitch"
  | "ErrInvalidStemExport";
```

```ts
// web/src/playback/core/stemExporter.ts (re-exported via web/src/playback/index.ts)
export type { StemExportPort, StemExportRequest, StemExportResult } from "../../contracts/playback";

export const DEFAULT_STEM_SAMPLE_RATE = 22050;
export const MIN_STEM_SAMPLE_RATE = 8000;
export const MAX_STEM_SAMPLE_RATE = 96000;
export const MAX_STEM_RELEASE_TAIL_SEC = 0.45;
export const MIN_EMPTY_STEM_FRAMES = 64;
export const STEM_PEAK_TARGET = 0.92;

export function encodeWav16(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array;

export function renderStemWav(request: StemExportRequest): StemExportResult;

export function createPureStemExporter(): StemExportPort;
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `web-playback-stem-exporter` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm or Go dependencies; pure TypeScript stdlib + typed arrays (`Float32Array`, `Uint8Array`, `DataView`) |
| **III–IV. Config & Backing Services** | Explicit validated request parameters (`sampleRate` default `22050`, explicit bounds `8000..96000`); zero network, filesystem, or Web Audio dependencies |
| **VI. Stateless Pure Processes** | `StemRenderSpec`, `StereoPcmBuffer`, `encodeWav16`, `renderStemWav`, and `PureStemExporter` hold zero module-level mutable state; every render is fully isolated and deterministic |
| **IX. Disposability** | Zero timers, workers, audio contexts, or handles to clean up; every render completes synchronously in `< 50ms` for a 2-bar SATB loop |
| **X–XI. Dev/Prod Parity & Structured Errors** | Identical bit-exact output in Node/Vitest and headless Chromium; all invalid inputs fail fast with typed `PlaybackDomainError("ErrInvalidStemExport" | "ErrInvalidPlaybackPlan" | "ErrInvalidLoopBracket" | "ErrInvalidTempoTrainer" | "ErrInvalidStagePosition")` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core concept is modeled with explicit behavioral invariants rather than anemic `0`-method data bags:

- **Value Object (`StemRenderSpec`):** Self-validating immutable Value Object (`StemRenderSpec.fromRequest(request)`) that parses and validates `PlaybackPlan`, `MixState`, `LoopBracket`, `TempoTrainerConfig`, `StagePosition` overrides, and `sampleRate` at the boundary ("parse, don't validate") and provides cohesive domain methods (`sliceBounds()`, `resolveMixTarget(partId)`, `resolveStageParams(partId)`, `collectRenderableNotes()`, `computeFrameCount(notes)`).
- **Value Object (`StereoPcmBuffer`):** Encapsulates equal-length stereo `Float32Array` channel invariants (`StereoPcmBuffer.allocate(frameCount, sampleRate)`) with behavioral methods (`mixAt(frameIdx, leftSample, rightSample)`, `normalizePeak(targetPeak)`, `toWav16Bytes()`), preventing raw buffer-index bugs, channel mismatches, or `NaN` leaks.
- **Port & Factory (`StemExportPort` + `PureStemExporter` + `createPureStemExporter`):** Consumer-owned `1`-method DIP port declared in `web_contracts` and implemented by `PureStemExporter` in `web/src/playback/core/stemExporter.ts`, instantiated via the `createPureStemExporter()` Factory so Wave 2 (`main.ts` / `EditorShell`) can inject the real engine in production and `FakeStemExporter` in unit tests.
- **Reused Domain Policies & Value Objects:** Directly composes existing `ValidatedPlaybackPlan`, `PartProfileResolver`, `PartMixPolicy`, `StagePositionVO`, `LoopWindow`, `TempoTrainerState`, and `TimbreProfileVO` instead of re-implementing mix gains, stage acoustics, loop geometry, or timbre math.
