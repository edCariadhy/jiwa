# 05b. Implementation Task DAG — `core` (`offline-natural-wav-stem-render`)

> **Epic:** `offline-natural-wav-stem-render` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 3 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/playback/ports.ts`, `web/src/playback/core/stemExporter.ts`, `web/src/playback/core/naturalStemRenderer.ts`, `web/src/playback/index.ts`, `web/src/playback/__tests__/naturalStudioPlayback.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/engraver/**`, `web/src/main.ts`, `web/src/playback/adapters/**`, `web/src/playback/webAudioPlayer.ts`, `web/src/playback/config.ts`, `web/src/playback/core/studioBankCatalog.ts`, `web/src/playback/core/studioExpression.ts`, `web/src/playback/core/errors.ts`, `web/e2e/**`, `web/public/audio/**`, `web/public/jiwa-core.wasm`, `scripts/build-audio-pack.mjs`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`NAT-01`** | Segregated Offline PCM Ports & Minimal `stemExporter.ts` Helper Exports | `[]` | Define pure `Float32Array` offline PCM contracts (`OfflineStudioZonePcm`, `OfflineStudioZoneResolution`, `OfflineStereoIrPcm`, `OfflineStudioAssetResolverPort` with 2 methods `<= 4` ISP ceiling) in `web/src/playback/ports.ts`; export `SlicedRenderNote` and `synthesizeNoteIntoBuffer` from `web/src/playback/core/stemExporter.ts` (`<= 500 LOC`, zero breaking changes). |
| **`NAT-02`** | Pure Offline Natural Studio WAV Renderer (`naturalStemRenderer.ts`) + Barrel & Bridge (`index.ts`) | `["NAT-01"]` | Implement `web/src/playback/core/naturalStemRenderer.ts` (`<= 500 LOC`, 100% pure): RIFF/WAVE PCM16 decoder (`decodeWav16Pcm`, `decodeStereoIrWav16`), `InMemoryStudioPcmResolver`, resampled/loop-wrapped studio voice renderer with `StudioExpressionProfile` ADSR + velocity warmth LPF + spotlight guide-piano cue + synthetic fallback, unit-energy normalized `O(N log N)` radix-2 FFT overlap-add stereo hall reverb with IR resampling & bounded tail, and `NaturalStudioStemExporter` (`StemExportPort`). Export public API and `createStudioLoaderOfflineResolver` bridge from `web/src/playback/index.ts`. |
| **`NAT-03`** | Real-Asset Natural Offline WAV Verification Suite (`naturalStudioPlayback.test.ts`) | `["NAT-02"]` | Author `web/src/playback/__tests__/naturalStudioPlayback.test.ts` exercising real `web/public/audio/studio-bank.json`, studio WAV zones, and `studio/ir-concert-hall.wav` for WAV16 decoding, SATB choir, all 5 orchestral families (`strings`, `brass`, `woodwind`, `piano`, `organ`), all 4 mix modes (`full`, `spotlight`, `hard-solo`, `missing-one`), measurable hall reverb tail vs. dry + fallback IR, non-default sample-rate resampling (`44100 Hz` / `8000 Hz`), fallback & `fast-offline` parity, `StudioSampleLoaderPort` bridge, and ISP checks. |
| **`NAT-04`** | Full Regression, Purity, Ontology, Charter Path Guardrail & Goal Oracle Gate (`4/6 -> 5/6`) | `["NAT-03"]` | Verify `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, `bizwf ontology check`, and `./scripts/goal-natural-playback-oracle.sh` (`checks=5/6`, `BIZWF_ORACLE_METRIC=83.33`, passing `check:offline-wav-stem-natural-render`); restore `web/public/jiwa-core.wasm` if dirtied and confirm zero edits outside Allowed Paths. |

```mermaid
flowchart LR
  NAT01["NAT-01: Offline PCM Ports & stemExporter Helper Exports"]
  NAT02["NAT-02: Pure NaturalStudioStemExporter + FFT Hall Reverb + Bridge"]
  NAT03["NAT-03: Real-Asset naturalStudioPlayback.test.ts Suite"]
  NAT04["NAT-04: Regression, Purity, Ontology & Oracle Gate (5/6)"]

  NAT01 --> NAT02 --> NAT03 --> NAT04
```

---

## 2. Architectural & Coding-Ontology Invariants (Hard Constraints)

1. **Pure Core & Ontology Law (`docs/ontology.cue` + `purity.test.ts`):**
   - `web/src/playback` (`web_playback`) may import ONLY from `web/src/contracts` (`web_contracts`) and internal `./` modules.
   - Every `.ts` file under `web/src/playback/core/` MUST stay `<= 500 LOC` and contain **zero** browser/WebAudio/DOM/fetch/timer/WASM/editor/engraver references (`AudioBuffer` MUST NOT appear in `web/src/playback/core/`).
2. **Frozen Contracts (`web/src/contracts/playback.ts`):**
   - Do **not** modify `web/src/contracts/playback.ts`. `NaturalStudioStemExporter` implements `StemExportPort` directly (`renderStem(request: StemExportRequest): StemExportResult`), receiving studio resolver/mode/reverb settings via `NaturalStemExporterOptions`.
3. **Behavioral Richness & SOLID (`coding-ontology/v1`):**
   - Apply concrete domain patterns: Value Object (`StemRenderSpec`, `StereoPcmBuffer`, `StudioExpressionProfile`), Consumer-Owned Port (`OfflineStudioAssetResolverPort`, `2 <= 4` methods), Adapter (`createStudioLoaderOfflineResolver`), Strategy (`NaturalStudioStemExporter` vs. `PureStemExporter` implementing `StemExportPort`), and Repository/Resolver (`InMemoryStudioPcmResolver`).
   - Prefer flat guard clauses and early returns (`nesting <= 3`, cohesive helpers `<= 50 LOC`).
4. **Deterministic & Fast DSP:**
   - Zero `Math.random()`, zero wall-clock timestamps, zero network calls.
   - Stereo hall reverb MUST use `O(N log N)` radix-2 FFT overlap-add convolution with unit-energy IR normalization (`normScale = 1 / sqrt(0.5 * (sum(L^2) + sum(R^2)))`), never naive `O(N * M)` time-domain loops.

---

## 3. Detailed Vertical Tasks

### `NAT-01` — Segregated Offline PCM Ports & Minimal `stemExporter.ts` Helper Exports
- **`deps`:** `[]`
- **`blast_radius`:** `web/src/playback/ports.ts`, `web/src/playback/core/stemExporter.ts` (zero changes to `web/src/contracts/playback.ts`, existing port signatures, or `PureStemExporter` behavior).
- **Implementation Requirements:**
  1. **`web/src/playback/ports.ts`:** Append pure, browser-free offline PCM contracts (zero `AudioBuffer` or DOM types) preserving every existing interface unchanged:
     - `OfflineStudioZonePcm`: `{ readonly family: StudioBankFamily; readonly zoneId: number; readonly sampleRate: number; readonly samples: Float32Array; readonly loop: boolean; readonly loopStartSample: number; readonly loopEndSample: number }`
     - `OfflineStudioZoneResolution`: `{ readonly zone: OfflineStudioZonePcm; readonly playbackRate: number }`
     - `OfflineStereoIrPcm`: `{ readonly sampleRate: number; readonly left: Float32Array; readonly right: Float32Array }`
     - `OfflineStudioAssetResolverPort` (narrow consumer-owned port, **2 methods `<= 4` ISP ceiling**):
       - `resolveZonePcm(instrument: InstrumentKind | StudioBankFamily, midiPitch: number): OfflineStudioZoneResolution | undefined`
       - `getImpulseResponsePcm(): OfflineStereoIrPcm | null`
  2. **`web/src/playback/core/stemExporter.ts` (`<= 500 LOC`, currently `442 LOC`):**
     - Export the existing `SlicedRenderNote` interface (`export interface SlicedRenderNote`) and `synthesizeNoteIntoBuffer` helper (`export function synthesizeNoteIntoBuffer`) so `naturalStemRenderer.ts` reuses `StemRenderSpec`, `StereoPcmBuffer`, `SlicedRenderNote`, `synthesizeNoteIntoBuffer`, `encodeWav16`, `STEM_PEAK_TARGET`, and `MAX_STEM_RELEASE_TAIL_SEC` without duplicating validation or synthetic synthesis.
     - Keep `PureStemExporter`, `renderStemWav`, `createPureStemExporter`, `encodeWav16`, and all `FX-01a..FX-03g` behaviors 100% unchanged and keep file length `<= 460 LOC` (well under the `500 LOC` gate).
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/playback/core/stemExporter.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  (cd web && npx vitest run src/playback/core/__tests__/stemExporter.test.ts src/playback/core/__tests__/purity.test.ts src/playback/adapters/__tests__/studioSampleAndReverb.test.ts)
  ```
- **`done_when`:** `OfflineStudioAssetResolverPort` and its PCM value types are exported from `web/src/playback/ports.ts` (zero Web Audio types, `<= 4` methods), `SlicedRenderNote` and `synthesizeNoteIntoBuffer` are exported from `web/src/playback/core/stemExporter.ts` (`<= 500 LOC`), and typecheck + `stemExporter.test.ts` + `purity.test.ts` + `studioSampleAndReverb.test.ts` pass with zero errors.

---

### `NAT-02` — Pure Offline Natural Studio WAV Renderer (`naturalStemRenderer.ts`) + Barrel & Bridge (`index.ts`)
- **`deps`:** `["NAT-01"]`
- **`blast_radius`:** `web/src/playback/core/naturalStemRenderer.ts` (new file, `<= 500 LOC`), `web/src/playback/index.ts`.
- **Implementation Requirements:**
  1. **Create `web/src/playback/core/naturalStemRenderer.ts` (`<= 500 LOC`, zero browser/WebAudio/DOM/fetch imports):**
     - **Pure PCM16 RIFF/WAVE Decoding:**
       - `DecodedWav16Pcm`: `{ readonly sampleRate: number; readonly channels: 1 | 2; readonly frameCount: number; readonly left: Float32Array; readonly right: Float32Array }`
       - `decodeWav16Pcm(bytes: Uint8Array): DecodedWav16Pcm`: validates `bytes.byteLength >= 44`, `"RIFF"` and `"WAVE"` markers, walks word-aligned sub-chunks safely (skipping non-`fmt `/`data` chunks such as `JUNK`/`LIST`/`fact`), enforces `audioFormat === 1` (PCM), `channels === 1 || channels === 2`, `bitsPerSample === 16`, `sampleRate` in `[8000..96000]`, non-empty in-bounds `data` chunk, and converts signed little-endian `Int16` samples (`sample / 32768`) into `Float32Array` channels. Throws `PlaybackDomainError("ErrInvalidStemExport", ...)` on any invalid input.
       - `decodeStereoIrWav16(bytes: Uint8Array): OfflineStereoIrPcm`: wraps `decodeWav16Pcm`, enforces `channels === 2` (throwing `PlaybackDomainError("ErrInvalidStemExport", ...)` otherwise), and returns `{ sampleRate, left, right }`.
     - **Catalog-Backed In-Memory Resolver (`InMemoryStudioPcmResolver` & `createInMemoryStudioPcmResolver`):**
       - Implements `OfflineStudioAssetResolverPort`.
       - Accepts `catalog: StudioBankCatalog`, `zoneWavBytesByFile: ReadonlyMap<string, Uint8Array> | Readonly<Record<string, Uint8Array>>`, and optional `irWavBytes?: Uint8Array | null`.
       - Decodes and caches zone PCM16 buffers using `StudioBankZone` loop metadata (`loop`, `loopStartSample`, `loopEndSample`) and resolves nearest zone + `playbackRate` via `catalog.mapInstrumentMidi` / `catalog.mapFamilyMidi`. Returns `undefined` when a zone's WAV bytes are absent from the map (enabling partial/missing-zone fallback testing).
     - **Studio Voice Resampling, Looping, ADSR, Velocity Warmth LPF & Spotlight Piano Cue:**
       - Uses `StudioExpressionProfile.forInstrument(note.instrument)` for attack/release shaping, linear velocity gain (`startGain -> endGain`), velocity-sensitive low-pass warmth (`computeVelocityLpfHz` capped by `note.stage.lpfHz` and clamped to `[30, 0.45 * outputSampleRate]` for `8000 Hz` stability), and per-family reverb sends (`STUDIO_FAMILY_REVERB_SENDS[family]`).
       - Reads mono zone PCM with linear interpolation at rate increment `playbackRate * (zone.sampleRate / outputSampleRate)` (with optional vibrato modulation when `note.vibrato.enabled`).
       - Wraps looped zones seamlessly within `[loopStartSample, loopEndSample)` (wrapping `idx1` at `loopEndSample -> loopStartSample`) and outputs `0` past end for one-shot zones (`piano`, `percussion`).
       - Preserves `spotlight` guide-piano parity: when `note.instrument === "vocal" && note.mixTarget.pianoSendGain > 0`, blends vocal sample scaled by `note.mixTarget.vocalSendGain` with studio `piano` zone (or decaying synthetic piano cue if piano zone is unavailable) scaled by `note.mixTarget.pianoSendGain`.
       - Applies constant-power stereo stage panning (`leftPan = cos(panAngle)`, `rightPan = sin(panAngle)`) and `baseGain = note.mixTarget.partMixGain * note.stage.depthGainLinear`, mixing dry signal into `dryBuffer` and `reverbSend`-scaled signal into `wetSendBuffer`.
       - Per-note fallback: whenever `resolver` is absent or returns `undefined` for a note, renders that note via `synthesizeNoteIntoBuffer` (also feeding `wetSendBuffer` with the family's reverb send when reverb is active so mixed fallback/studio scores stay acoustically cohesive).
     - **Fast Deterministic `O(N log N)` Stereo Hall Reverb Convolution:**
       - Linearly resamples stereo IR channels when `ir.sampleRate !== outputSampleRate` so decay time is invariant across `[8000..96000]` Hz.
       - Falls back to `synthesizeFallbackHallIrSamples(outputSampleRate)` whenever `reverbWetGain > 0` and `resolver?.getImpulseResponsePcm()` returns `null`.
       - Normalizes stereo IR energy (`normScale = 1 / Math.sqrt(0.5 * (sumL2 + sumR2))`, guarded for silent IR `<= 1e-12`) so wet reverb levels stay balanced with dry voices regardless of IR length.
       - Implements pure-TypeScript iterative radix-2 Cooley-Tukey FFT/IFFT and overlap-add stereo convolution (`fftSize = nextPow2(irLen * 2)`, `blockSize = fftSize - irLen + 1`), precomputing `FFT(irLeft)` and `FFT(irRight)` once per render.
       - Extends `totalFrames` by a bounded reverb tail (`Math.min(maxReverbTailSec, irLen / outputSampleRate)`, default `DEFAULT_MAX_REVERB_TAIL_SEC = 1.25`) when reverb is active (`wetGain > 0` and `notes.length > 0`).
     - **Public Renderer API:**
       - `DEFAULT_MAX_REVERB_TAIL_SEC = 1.25`
       - `NaturalStemExporterOptions`: `{ readonly resolver?: OfflineStudioAssetResolverPort | null; readonly qualityMode?: PlaybackQualityMode; readonly reverbWetGain?: number; readonly maxReverbTailSec?: number }`
       - `NaturalStudioStemExporter implements StemExportPort`:
         - When `qualityMode === "fast-offline"`, delegates directly to `PureStemExporter` (byte-for-byte parity with `renderStemWav`).
         - When `qualityMode === "studio-samples"` (default), renders dry + wet buffers, blends `dry + wet * clampedWetGain`, normalizes via `normalizePeak(STEM_PEAK_TARGET)` (`<= 0.95`, NaN/Inf-safe), and returns canonical `StemExportResult` via `toWav16Bytes()`.
       - `createNaturalStemExporter(options?: NaturalStemExporterOptions): StemExportPort`
       - `renderNaturalStemWav(request: StemExportRequest, options?: NaturalStemExporterOptions): StemExportResult`
  2. **Update `web/src/playback/index.ts`:**
     - Re-export offline PCM port types (`OfflineStudioZonePcm`, `OfflineStudioZoneResolution`, `OfflineStereoIrPcm`, `OfflineStudioAssetResolverPort`) from `./ports`.
     - Re-export `DEFAULT_MAX_REVERB_TAIL_SEC`, `InMemoryStudioPcmResolver`, `NaturalStudioStemExporter`, `createInMemoryStudioPcmResolver`, `createNaturalStemExporter`, `decodeStereoIrWav16`, `decodeWav16Pcm`, `renderNaturalStemWav`, and option/result types (`DecodedWav16Pcm`, `NaturalStemExporterOptions`) from `./core/naturalStemRenderer`.
     - Export `createStudioLoaderOfflineResolver(loader: StudioSampleLoaderPort): OfflineStudioAssetResolverPort` (outside `core/` so `AudioBuffer` never enters `web/src/playback/core/`):
       - Maps `loader.resolveZoneAsset(instrument, midiPitch)` -> `OfflineStudioZoneResolution` using `audioBuffer.getChannelData(0)` and clamped integer loop sample bounds from `loopStartSec * sampleRate` / `loopEndSec * sampleRate`.
       - Maps `loader.getImpulseResponse()` -> `OfflineStereoIrPcm` using `getChannelData(0)` and `numberOfChannels >= 2 ? getChannelData(1) : getChannelData(0)`.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/playback/core/naturalStemRenderer.ts)" -le 500 && \
  test "$(wc -l < web/src/playback/core/stemExporter.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  (cd web && npx vitest run src/playback/core/__tests__/purity.test.ts src/playback/core/__tests__/stemExporter.test.ts)
  ```
- **`done_when`:** `naturalStemRenderer.ts` is `<= 500 LOC`, passes `purity.test.ts`, exports all required decoding/rendering/resolver APIs and `createStudioLoaderOfflineResolver` via `web/src/playback/index.ts`, and passes `npm --prefix web run typecheck` and `stemExporter.test.ts` with zero regressions.

---

### `NAT-03` — Real-Asset Natural Offline WAV Verification Suite (`naturalStudioPlayback.test.ts`)
- **`deps`:** `["NAT-02"]`
- **`blast_radius`:** `web/src/playback/__tests__/naturalStudioPlayback.test.ts` (new file).
- **Implementation Requirements:**
  - Load real assets from `web/public/audio/studio-bank.json`, `web/public/audio/studio/*.wav`, and `web/public/audio/studio/ir-concert-hall.wav` via `node:fs` + `StudioBankCatalog.parse(...)` + `createInMemoryStudioPcmResolver(...)` (zero mocked WAVs for primary suite).
  - Cover all seven verification groups deterministically:
    1. **Pure PCM16 WAV Decoding (`T-WAV-01`):**
       - Decodes real mono studio zone WAV (`studio/choir-60-c4.wav`) and stereo `studio/ir-concert-hall.wav` (`channels === 2`, `sampleRate === 22050`, non-silent RMS, finite samples in `[-1..1]`).
       - Parses a WAV containing an extra word-aligned `JUNK` sub-chunk before `data`.
       - Rejects truncated, non-RIFF/WAVE, unsupported audioFormat, and mono-as-stereo-IR payloads with `PlaybackDomainError` (`code === "ErrInvalidStemExport"`).
    2. **Real-Asset SATB Choir Render (`T-WAV-02`):**
       - Renders multi-bar SATB choir plan (`p_soprano`, `p_alto`, `p_tenor`, `p_bass`, `instrument: "vocal"`) via `renderNaturalStemWav` / `createNaturalStemExporter`.
       - Asserts canonical 44-byte stereo PCM16 RIFF/WAVE header, non-silent RMS (`> 0.005`), peak headroom `<= 0.95`, zero NaN/Inf/wraparound, byte-for-byte determinism across repeated calls, and measurable divergence from `fast-offline` synthetic render (`diffRms > 0.01`).
    3. **Real-Asset Orchestral Ensemble & Per-Family Renders (`T-WAV-03`):**
       - Renders an orchestral playback plan covering all five non-vocal core/extended families (`strings`, `brass`, `woodwind`, `piano`, `organ`) both as a combined ensemble and isolated per family.
       - Asserts valid stereo PCM16 RIFF/WAVE headers, non-silent RMS (`> 0.005`), peak `<= 0.95`, and zero NaN/clipping for every case.
    4. **All Four Mix Modes (`T-WAV-04`):**
       - Renders SATB plan in `full`, `spotlight`, `hard-solo`, and `missing-one` (`focusedPartId: "p_soprano"`).
       - Asserts valid WAV headers, non-silent RMS, peak `<= 0.95`, pairwise distinct outputs (`diffRms > 0.003` across `full`, `spotlight`, `hard-solo`, `missing-one`), and `hard-solo` Soprano vs. Bass isolation (`diffRms > 0.005`).
    5. **Measurable Stereo Hall Reverb Tail vs. Dry & Fallback IR (`T-WAV-05`):**
       - Renders a short-note plan with `reverbWetGain: 0.3` (real `ir-concert-hall.wav`) vs. dry (`reverbWetGain: 0`):
         - Wet `frameCount` / `durationSec` extends beyond dry release end (bounded by `<= 1.25s`).
         - Post-release tail window exhibits measurable non-zero RMS (`> 0.001`) in wet output vs. silence (`< 1e-5`) in dry output, plus stereo channel decorrelation (`L !== R`).
       - Verifies `getImpulseResponsePcm() => null` with `reverbWetGain: 0.3` falls back to `synthesizeFallbackHallIrSamples` and still produces a measurable stereo hall reverb tail.
    6. **Arbitrary Sample-Rate Resampling (`T-WAV-06`):**
       - Renders natural studio SATB WAV at `44100 Hz` and `8000 Hz` from `22050 Hz` studio zones + IR; verifies RIFF `sampleRate`, preserved musical duration, non-silent RMS, peak `<= 0.95`, and zero NaN/Inf.
    7. **Graceful Fallback, `fast-offline` Parity, `StudioSampleLoaderPort` Bridge & Port ISP (`T-WAV-07`):**
       - Missing resolver (`resolver: null`) and partial resolver (only some zones present) render valid non-silent stereo PCM16 WAV with peak `<= 0.95` and zero thrown errors.
       - `qualityMode: "fast-offline"` returns byte-for-byte identical `wavBytes` to `renderStemWav`.
       - `createStudioLoaderOfflineResolver` accurately bridges a fake `StudioSampleLoaderPort` (including stereo IR and mono-IR fallback) to `OfflineStudioAssetResolverPort`, and static key check confirms `OfflineStudioAssetResolverPort` has `<= 4` methods.
- **`oracle`:**
  ```bash
  (cd web && npx vitest run src/playback/__tests__/naturalStudioPlayback.test.ts)
  ```
- **`done_when`:** All tests in `web/src/playback/__tests__/naturalStudioPlayback.test.ts` pass deterministically using the real Studio Sample Bank assets in `< 5s`.

---

### `NAT-04` — Full Regression, Purity, Ontology, Charter Path Guardrail & Goal Oracle Gate (`4/6 -> 5/6`)
- **`deps`:** `["NAT-03"]`
- **`blast_radius`:** Verification-only (zero source edits; validates Gates 1–3 of `01-destination-document.md`, `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails).
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` (ensuring `purity.test.ts`, `stemExporter.test.ts`, `studioBankCatalog.test.ts`, `studioSampleAndReverb.test.ts`, `naturalStudioPlayback.test.ts`, and `gate2Parity.test.ts` cold boot `< 300ms` all pass).
  - Run `bizwf ontology check` (`0` errors).
  - Run `./scripts/goal-natural-playback-oracle.sh` (expected non-zero exit because Epic 4 check 6 `check:e2e-natural-playback-and-mode-switch` is out of scope) and assert output reports:
    - `NATURAL_PLAYBACK_SUMMARY: checks=5/6 threshold_ok=False`
    - `BIZWF_ORACLE_METRIC=83.33`
    - Zero failures for checks 1–5 (`check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:orchestral-and-choir-sampler-contracts`, `check:web-typecheck-and-unit-tests`, `check:offline-wav-stem-natural-render`).
  - Restore `web/public/jiwa-core.wasm` if dirtied by oracle Check 1 (`git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true`).
  - Verify `git diff --name-only main` contains zero edits to any Forbidden, Protected, or out-of-scope path (`web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/src/playback/adapters/**`, `web/e2e/**`, `web/public/audio/**`, `web/public/jiwa-core.wasm`, `scripts/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  (./scripts/goal-natural-playback-oracle.sh > /tmp/natural-wav-oracle.out 2>&1 || true) && \
  cat /tmp/natural-wav-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=83\.33$' /tmp/natural-wav-oracle.out && \
  grep -q '^NATURAL_PLAYBACK_SUMMARY: checks=5/6 threshold_ok=False$' /tmp/natural-wav-oracle.out && \
  ! grep -q '^FAIL check:go-core-zero-regression:' /tmp/natural-wav-oracle.out && \
  ! grep -q '^FAIL check:offline-audio-pack-and-studio-manifest:' /tmp/natural-wav-oracle.out && \
  ! grep -q '^FAIL check:orchestral-and-choir-sampler-contracts:' /tmp/natural-wav-oracle.out && \
  ! grep -q '^FAIL check:web-typecheck-and-unit-tests:' /tmp/natural-wav-oracle.out && \
  ! grep -q '^FAIL check:offline-wav-stem-natural-render:' /tmp/natural-wav-oracle.out && \
  rm -f /tmp/natural-wav-oracle.out && \
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true && \
  test -z "$(git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/editor web/src/engraver web/src/main.ts web/src/playback/adapters web/e2e web/public/audio web/public/jiwa-core.wasm scripts docs/ontology.cue testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All verification gates pass cleanly, `check:offline-wav-stem-natural-render` is green (`5/6` checks = `83.33%`), `bizwf ontology check` exits `0`, and zero Forbidden/Protected/out-of-scope files are modified or dirty.
