# 01. Destination Document — `offline-natural-wav-stem-render`

> **Epic:** `offline-natural-wav-stem-render` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, `.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`, Vertical Epic 3 of 4)  
> **Workflow Track:** `--type fast` (focused single-slice pure offline studio PCM renderer, segregated resolver ports + loader bridge, and end-to-end WAV verification suite under `web/src/playback/`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `natural-sampled-orchestral-and-choir-playback` (`.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`)
- **Rationale:** Vertical Epic 3 of 4 for goal `natural-sampled-orchestral-and-choir-playback`: upgrades offline PCM16 `.wav` stem export (`Full Mix`, `Spotlight`, `Hard Solo`, `Missing-One`) to render with the Studio Sample Bank zones and stereo concert-hall reverb convolution (with deterministic fallback IR and `fast-offline` synthetic fallback), and adds `web/src/playback/__tests__/naturalStudioPlayback.test.ts` to pass `check:offline-wav-stem-natural-render` (`4/6 -> 5/6`, `83.33%`) while staying within purity and `<= 500 LOC` gates and keeping Epic 4 cleanly scoped to the UI quality selector + Playwright E2E.

## Target Paths

- `web/src/playback/ports.ts`
- `web/src/playback/core/stemExporter.ts`
- `web/src/playback/core/naturalStemRenderer.ts`
- `web/src/playback/index.ts`
- `web/src/playback/__tests__/naturalStudioPlayback.test.ts`

## Verification Criteria

- `web/src/playback/core/naturalStemRenderer.ts` stays `<= 500 LOC` with zero browser/WebAudio/DOM/fetch imports (passing `web/src/playback/core/__tests__/purity.test.ts`), provides pure PCM16 WAV decoding for bundled studio zones and concert-hall IR, renders pitch-shifted/looped studio voices with `StudioExpressionProfile` ADSR and velocity-sensitive warmth LPF, applies stereo hall reverb convolution (decoded IR or `synthesizeFallbackHallIrSamples` fallback) with per-family reverb sends, and falls back gracefully to synthetic voice rendering when studio buffers are absent or quality mode is `fast-offline`.
- `web/src/playback/core/stemExporter.ts` stays `<= 500 LOC` and retains 100% backwards compatibility with `PureStemExporter`, `renderStemWav`, `encodeWav16`, and all existing tests in `web/src/playback/core/__tests__/stemExporter.test.ts` without mutating `web/src/contracts/playback.ts`.
- `web/src/playback/ports.ts` and `web/src/playback/index.ts` export segregated offline studio PCM asset resolver ports, `NaturalStudioStemExporter` / `createNaturalStemExporter` / `renderNaturalStemWav`, and a `StudioSampleLoaderPort` bridge adapter ready for Epic 4 UI wiring.
- `web/src/playback/__tests__/naturalStudioPlayback.test.ts` loads the real `web/public/audio/studio-bank.json` manifest, studio WAV zone assets, and `studio/ir-concert-hall.wav` to verify valid stereo PCM16 RIFF/WAVE output with non-silent RMS, peak headroom `<= 0.95`, zero NaN/clipping for both SATB choir and orchestral (`strings`, `brass`, `woodwind`, `piano`, `organ`) plans, distinct mix modes (`full`, `spotlight`, `hard-solo`, `missing-one`), measurable hall reverb tail vs dry output, and fallback behavior when studio samples are unavailable.
- `npm --prefix web run typecheck && npm --prefix web run test` passes with zero regressions, `npx --prefix web vitest run src/playback/__tests__/naturalStudioPlayback.test.ts` passes, and `./scripts/goal-natural-playback-oracle.sh` passes `check:offline-wav-stem-natural-render` (`5/6` checks green, `83.33%`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
Epics 1–2 shipped the CC0-1.0 Studio Sample Bank (`web/public/audio/studio-bank.json`, 26 multi-zone PCM16 WAVs across `choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`, `percussion`, plus stereo `studio/ir-concert-hall.wav`) and the live Web Audio `StudioSampleVoiceAdapter` + `ConvolverNode` concert-hall reverb bus. However, offline `.wav` stem export (`PureStemExporter` / `renderStemWav` in `web/src/playback/core/stemExporter.ts`) still renders exclusively with dry synthetic oscillators:
1. **No Pure Offline Studio Sample Rendering:** `stemExporter.ts` cannot decode or resample the bundled studio zone WAVs (`choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`) with looping, pitch-shifting, `StudioExpressionProfile` ADSR envelopes, or velocity-sensitive low-pass warmth.
2. **No Offline Stereo Concert-Hall Reverb Convolution:** Exported stems have zero concert-hall reverb send or stereo IR convolution (neither decoded `studio/ir-concert-hall.wav` nor `synthesizeFallbackHallIrSamples`), leaving offline stems noticeably drier and more synthetic than live `studio-samples` playback.
3. **No Segregated Offline PCM Asset Port or Loader Bridge:** `StudioSampleLoaderPort` exposes browser `AudioBuffer` objects, which cannot be imported into `web/src/playback/core/` without violating `purity.test.ts`. There is no pure `Float32Array`-based resolver port or `StudioSampleLoaderPort` bridge adapter for Epic 4's UI wiring.
4. **Missing Natural Offline WAV Oracle Suite:** `web/src/playback/__tests__/naturalStudioPlayback.test.ts` does not exist yet, so `check:offline-wav-stem-natural-render` remains red (`4/6`, `66.67%`).

### Target Outcome & Measurable Exit Criteria
Add a pure, `<= 500 LOC` offline natural studio WAV stem renderer (`web/src/playback/core/naturalStemRenderer.ts`) with segregated PCM resolver ports (`ports.ts`), a `StudioSampleLoaderPort` bridge adapter (`index.ts`), and comprehensive real-asset verification (`naturalStudioPlayback.test.ts`), turning `check:offline-wav-stem-natural-render` green (`4/6 -> 5/6`, `83.33%`) with zero regressions.

- **Measurable Exit Criteria:**
  1. **Segregated Offline PCM Ports (`web/src/playback/ports.ts`):**
     - Define narrow, pure TypeScript interfaces (`OfflineStudioZonePcm`, `OfflineStereoIrPcm`, `OfflineStudioAssetResolverPort`) with zero Web Audio or DOM types and zero changes to existing ports or `web/src/contracts/playback.ts`.
  2. **Pure Offline Natural Studio Renderer (`web/src/playback/core/naturalStemRenderer.ts`, `<= 500 LOC`):**
     - Passes `web/src/playback/core/__tests__/purity.test.ts` (zero browser/WebAudio/DOM/fetch/timer imports, `<= 500 LOC`).
     - Implements pure PCM16 RIFF/WAVE decoding (`decodeWav16Pcm` / `decodeStereoIrWav16`) for mono/stereo 16-bit PCM WAVs (handling arbitrary sub-chunks safely and rejecting invalid/non-PCM16 payloads with `PlaybackDomainError`).
     - Renders studio notes via linear-interpolated pitch-shifted resampling (`playbackRate * (zone.sampleRate / outputSampleRate)`) with seamless sample-accurate loop wrapping for looped families (`choir`, `strings`, `brass`, `woodwinds`, `organ`), `StudioExpressionProfile` ADSR envelopes, velocity-sensitive low-pass warmth filtering, stage panning/depth attenuation, and optional piano-lead cue in vocal `spotlight` mode.
     - Accumulates per-family reverb sends (`STUDIO_FAMILY_REVERB_SENDS` scaled by `partMixGain * depthGainLinear`) into a wet bus and applies fast, deterministic stereo concert-hall convolution (using decoded stereo IR resampled to `outputSampleRate` when needed, or `synthesizeFallbackHallIrSamples(outputSampleRate)` when IR is absent), extending the render frame count for a bounded hall reverb tail so the tail decays naturally.
     - Falls back cleanly per-note or globally to `synthesizeNoteIntoBuffer` (dry `fast-offline` path) when `qualityMode === "fast-offline"` or when a zone buffer is unavailable from the resolver, and normalizes final stereo output to `STEM_PEAK_TARGET` (`<= 0.95`) with NaN/clipping safety.
  3. **Backwards-Compatible `stemExporter.ts` (`<= 500 LOC`) & Barrel / Bridge Exports (`web/src/playback/index.ts`):**
     - `web/src/playback/core/stemExporter.ts` stays `<= 500 LOC` and preserves 100% behavioral and API compatibility for `PureStemExporter`, `renderStemWav`, `createPureStemExporter`, `encodeWav16`, and all tests in `stemExporter.test.ts` (only exporting existing internal helpers such as `StemRenderSpec`, `StereoPcmBuffer`, `SlicedRenderNote`, and `synthesizeNoteIntoBuffer` if reused by `naturalStemRenderer.ts`).
     - `web/src/playback/index.ts` exports `NaturalStudioStemExporter`, `createNaturalStemExporter`, `renderNaturalStemWav`, `decodeWav16Pcm`, `createInMemoryStudioPcmResolver` (or catalog-backed resolver helper), the segregated offline PCM port types, and `createStudioLoaderOfflineResolver(loader: StudioSampleLoaderPort): OfflineStudioAssetResolverPort` (bridging decoded browser `AudioBuffer` channel data to pure `Float32Array` slices for Epic 4 UI wiring).
  4. **Real-Asset Natural Offline WAV Test Suite (`web/src/playback/__tests__/naturalStudioPlayback.test.ts`):**
     - Loads the real `web/public/audio/studio-bank.json`, studio WAV zone files, and `web/public/audio/studio/ir-concert-hall.wav` from disk via Node `fs` and parses them with `StudioBankCatalog.parse(...)`.
     - Verifies valid stereo PCM16 RIFF/WAVE headers, non-silent RMS, peak headroom `<= 0.95`, and zero NaN/clipping for both **SATB choir** (`vocal`) and **orchestral** (`strings`, `brass`, `woodwind`, `piano`, `organ`) playback plans.
     - Verifies distinct, deterministic outputs across all four mix modes (`full`, `spotlight`, `hard-solo`, `missing-one`), measurable stereo hall reverb tail energy vs. dry (`reverbWetGain: 0` / `fast-offline`) output, non-default sample rate resampling (e.g., `44100 Hz`), `StudioSampleLoaderPort` bridge adapter resolution, and graceful fallback when studio zones or IR are unavailable.
  5. **Zero-Regression Verification & Oracle Progress:**
     - `npm --prefix web run typecheck && npm --prefix web run test` passes with zero regressions, `npx --prefix web vitest run src/playback/__tests__/naturalStudioPlayback.test.ts` passes, and `./scripts/goal-natural-playback-oracle.sh` reports `5/6` checks green (`83.33%`, adding `check:offline-wav-stem-natural-render`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single cohesive vertical slice confined to `web/src/playback/` (`ports.ts`, `core/stemExporter.ts`, `core/naturalStemRenderer.ts`, `index.ts`, and `__tests__/naturalStudioPlayback.test.ts`). Zero Go core, editor UI, CSS, or Playwright changes.
- **`dev_needed: true` | `fe_needed: false`**: Pure TypeScript offline DSP engine, port/bridge adapters, and Vitest verification; UI quality selector and browser E2E are cleanly deferred to Epic 4.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. Offline WAV stem rendering is a synchronous, stateless pure transformation (`StemExportRequest -> StemExportResult`) with no async lifecycles, status transitions, or approval gates.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/playback/core/stemExporter.ts`, `web/src/playback/core/studioExpression.ts`, `web/src/playback/core/studioBankCatalog.ts`, `web/src/playback/core/__tests__/purity.test.ts`, `web/src/playback/core/__tests__/stemExporter.test.ts`, `web/src/playback/ports.ts`, `web/src/playback/index.ts`, `web/public/audio/studio-bank.json`, and `scripts/goal-natural-playback-oracle.sh` surfaced **six concrete engineering constraints**:

1. **`stemExporter.ts` Has Only 58 Lines of Headroom (`442 / 500 LOC`):**
   - *Empirical finding:* `web/src/playback/core/stemExporter.ts` is currently `442 LOC`, and both `purity.test.ts` and `stemExporter.test.ts` (`FX-01c`) hard-fail if any file under `web/src/playback/core/` exceeds `500 LOC`.
   - *Decision:* Do not add studio decoding or convolution into `stemExporter.ts`. At most export its existing `StemRenderSpec`, `StereoPcmBuffer`, `SlicedRenderNote`, and `synthesizeNoteIntoBuffer` helpers (adding `<= 10 LOC`), and keep all new studio WAV decoding, resampled voice rendering, and stereo hall convolution inside `web/src/playback/core/naturalStemRenderer.ts` (`<= 500 LOC`).
2. **Naive Time-Domain Convolution Would Stall Tests & Browser Exports (`O(N × M)` Trap):**
   - *Empirical finding:* `web/public/audio/studio/ir-concert-hall.wav` is `1.1s` at `22050 Hz` (`24,255` stereo samples). Direct time-domain convolution of a 5-second stem (`110,250` samples) against `24,255` taps requires `~2.67 × 10^9` multiply-adds per channel, taking several seconds per test case in Node and freezing the main thread on export in Epic 4.
   - *Decision:* Implement pure-TypeScript radix-2 Cooley-Tukey **FFT overlap-add (or single-FFT) stereo convolution** (~45 LOC, zero external dependencies, deterministic, `O(N log N)`), convolves a full multi-second stereo stem with the entire `1.1s` hall IR in tens of milliseconds while preserving exact linear convolution math.
3. **`playback/core` Purity Gate Forbids Web Audio Types (`AudioBuffer` Bridge Boundary):**
   - *Empirical finding:* `purity.test.ts` enforces zero browser/WebAudio/DOM/fetch references in `web/src/playback/core/`. Meanwhile, live playback uses `StudioSampleLoaderPort` (which returns `AudioBuffer`).
   - *Decision:* `naturalStemRenderer.ts` depends strictly on pure `Float32Array` PCM data via `OfflineStudioAssetResolverPort` in `ports.ts`. The adapter bridging `StudioSampleLoaderPort` (`AudioBuffer.getChannelData`) to `OfflineStudioAssetResolverPort` is exported from `web/src/playback/index.ts` (outside `playback/core/`), keeping `core/` 100% pure and Node-runnable.
4. **Frozen `web/src/contracts/playback.ts` Contract:**
   - *Empirical finding:* `StemExportPort` (`renderStem(request: StemExportRequest): StemExportResult`) is wired into `editorShell.ts`, `FakeStemExporter`, and `main.ts`. Modifying `web/src/contracts/playback.ts` risks breaking downstream consumers and is explicitly forbidden by the epic criteria.
   - *Decision:* Keep `web/src/contracts/playback.ts` untouched. `NaturalStudioStemExporter` implements `StemExportPort` directly, accepting studio asset resolution, quality mode (`fast-offline` vs `studio-samples`), and reverb wet gain via `NaturalStemExporterOptions`.
5. **Sample-Rate Mismatch Between Studio WAVs (`22050 Hz`) and Arbitrary Export Rates (`[8000..96000]`):**
   - *Empirical finding:* All 26 studio zones and `ir-concert-hall.wav` are encoded at `22050 Hz`, whereas `StemExportRequest.sampleRate` accepts any integer in `[8000..96000]`.
   - *Decision:* Scale each studio zone's read increment by `playbackRate * (zone.sampleRate / outputSampleRate)` with linear interpolation, and resample the stereo IR linearly when `ir.sampleRate !== outputSampleRate`, ensuring exact pitch and reverb decay time across all supported export sample rates.
6. **Bounded Reverb Tail & Spotlight Guide-Piano Parity:**
   - *Empirical finding:* Truncating the output buffer at the dry note release end cuts off the hall reverb tail, making wet vs. dry tail energy unmeasurable and producing abrupt endings; meanwhile, `spotlight` mode on vocal parts sets `mixTarget.pianoSendGain > 0` for rehearsal pitch guidance.
   - *Decision:* Extend the output buffer by a bounded reverb tail (up to `irDurationSec`, capped at `<= 1.25s`) when reverb is active (`wetGain > 0` and notes are non-empty), and blend the studio `piano` zone (falling back to synthetic piano cue if unavailable) whenever `mixTarget.pianoSendGain > 0`.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - Segregated offline PCM resolver ports in `web/src/playback/ports.ts`.
  - Minimal helper exports (if needed, `<= 500 LOC`, 100% backwards-compatible) in `web/src/playback/core/stemExporter.ts`.
  - Pure offline natural studio renderer (`decodeWav16Pcm`, `NaturalStudioStemExporter`, `createNaturalStemExporter`, `renderNaturalStemWav`, FFT stereo hall reverb convolution, fallback to synthetic rendering) in `web/src/playback/core/naturalStemRenderer.ts`.
  - Public exports and `StudioSampleLoaderPort` → `OfflineStudioAssetResolverPort` bridge adapter in `web/src/playback/index.ts`.
  - Real-asset Vitest suite in `web/src/playback/__tests__/naturalStudioPlayback.test.ts`.
- **Explicitly Out of Scope (Non-Goals — Deferred to Epic 4):**
  - Wiring `NaturalStudioStemExporter` into `web/src/main.ts` or `web/src/editor/**` (UI quality selector & export wiring).
  - Playwright E2E tests (`web/e2e/natural-playback.spec.ts`).
  - Any edits to `web/src/contracts/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `pkg/core/**`, or any Forbidden/Protected paths.

---

## Acceptance & Verification

1. **Gate 1 — Purity, `<= 500 LOC`, TypeScript Typecheck & Full Unit Test Suite:**
   - `npm --prefix web run typecheck && npm --prefix web run test` exits `0` with zero regressions across `purity.test.ts`, `stemExporter.test.ts`, `studioBankCatalog.test.ts`, `studioSampleAndReverb.test.ts`, `gate2Parity.test.ts`, and all other existing suites.
2. **Gate 2 — Real-Asset Natural Offline WAV Verification:**
   - `npx --prefix web vitest run src/playback/__tests__/naturalStudioPlayback.test.ts` passes deterministically using the real `web/public/audio/studio-bank.json`, studio zone WAVs, and `studio/ir-concert-hall.wav` (verifying SATB choir + orchestral families, all 4 mix modes, RMS > 0, peak `<= 0.95`, zero NaN/clipping, measurable hall reverb tail vs. dry output, and fallback behavior).
3. **Gate 3 — Goal Oracle Progress & Charter Path Guardrails:**
   - `./scripts/goal-natural-playback-oracle.sh` reports `5/6` checks green (`83.33%`, passing `check:offline-wav-stem-natural-render`), and `git status` confirms all modified/created files are strictly inside Allowed Paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - offline-dsp-and-convolution-architect # Designs pure <= 500 LOC PCM16 WAV decoding, pitch-shifted/looped studio voice resampling, StudioExpressionProfile ADSR + warmth LPF, and fast O(N log N) radix-2 FFT stereo hall reverb convolution with bounded tail and sample-rate resampling
  - playback-ports-and-compatibility-guard # Guards purity.test.ts (zero WebAudio/DOM in playback/core), <= 500 LOC ceiling on stemExporter.ts and naturalStemRenderer.ts, frozen contracts/playback.ts, ISP-compliant OfflineStudioAssetResolverPort, and StudioSampleLoaderPort bridge adapter in index.ts
  - audio-export-verification-engineer     # Designs deterministic real-asset Vitest suite in naturalStudioPlayback.test.ts verifying SATB + orchestral families, mix modes (full/spotlight/hard-solo/missing-one), RMS/peak/NaN/clipping invariants, measurable hall reverb tail vs dry, and fallback paths
```
