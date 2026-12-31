# 06. Software Implementation — `core` (`offline-natural-wav-stem-render`)

> **Epic:** `offline-natural-wav-stem-render` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 3 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Status:** Complete & Ready for Review  
> **Task Plan:** [05b-tasks.md](./05b-tasks.md)

---

## 1. Summary of Changes

Implemented `NAT-01` through `NAT-04` strictly within the blast radius declared in `05b-tasks.md`, leaving `web/src/contracts/playback.ts`, `web/src/playback/adapters/**`, `web/src/editor/**`, `web/src/main.ts`, `web/e2e/**`, `web/public/audio/**`, `web/public/jiwa-core.wasm`, `pkg/**`, `cmd/**`, `scripts/**`, `docs/ontology.cue`, and all Forbidden/Protected paths untouched.

| File | Action | Purpose |
| :--- | :--- | :--- |
| `web/src/playback/ports.ts` | Modified | Appended pure browser-free offline PCM value types (`OfflineStudioZonePcm`, `OfflineStudioZoneResolution`, `OfflineStereoIrPcm`) and narrow consumer-owned `OfflineStudioAssetResolverPort` (2 methods, `<= 4` ISP ceiling). |
| `web/src/playback/core/stemExporter.ts` | Modified | Exported existing `SlicedRenderNote` interface and `synthesizeNoteIntoBuffer` helper (`442 LOC <= 500`, zero behavioral changes to `PureStemExporter`, `renderStemWav`, or `encodeWav16`). |
| `web/src/playback/core/naturalStemRenderer.ts` | Created | Pure `468 LOC` (`<= 500 LOC`) renderer implementing RIFF/WAVE PCM16 decoding (`decodeWav16Pcm`, `decodeStereoIrWav16`) with word-aligned sub-chunk skipping, catalog-backed `InMemoryStudioPcmResolver` / `createInMemoryStudioPcmResolver`, resampled/loop-wrapped studio voices with `StudioExpressionProfile` ADSR + velocity warmth LPF + spotlight guide-piano cue + synthetic fallback, unit-energy normalized `O(N log N)` iterative radix-2 FFT overlap-add stereo hall reverb with IR resampling, fallback IR synthesis, and bounded tail (`DEFAULT_MAX_REVERB_TAIL_SEC = 1.25`), and `NaturalStudioStemExporter` (`StemExportPort`) with `fast-offline` delegation to `PureStemExporter`. |
| `web/src/playback/index.ts` | Modified | Re-exported offline PCM port types and `naturalStemRenderer.ts` public API, and added `createStudioLoaderOfflineResolver` adapter bridging `StudioSampleLoaderPort` to `OfflineStudioAssetResolverPort` outside `playback/core/` so Web Audio buffer types never enter pure core. |
| `web/src/playback/__tests__/naturalStudioPlayback.test.ts` | Created | Real-asset Vitest suite (`7` tests, `1.36s`) loading `web/public/audio/studio-bank.json`, studio WAV zones, and `studio/ir-concert-hall.wav` covering `T-WAV-01..T-WAV-07`: WAV16 decoding & JUNK chunk/error checks, SATB choir render & determinism, all 5 orchestral families (combined & isolated), all 4 mix modes (`full`, `spotlight`, `hard-solo`, `missing-one`) + `hard-solo` isolation, measurable stereo hall reverb tail vs. dry & fallback IR, `44100 Hz` / `8000 Hz` resampling, missing/partial resolver fallback, `fast-offline` parity, `StudioSampleLoaderPort` bridge, and ISP checks. |

---

## 2. Verification & Oracle Evidence

| Check | Command | Result |
| :--- | :--- | :--- |
| **`NAT-01` Ports & Exports** | `wc -l stemExporter.ts` + `tsc --noEmit` + `stemExporter.test.ts` / `purity.test.ts` / `studioSampleAndReverb.test.ts` | `442 LOC <= 500`; `tsc` exit `0`; `3/3` test files, `33/33` tests passed |
| **`NAT-02` Purity & Core Size** | `wc -l naturalStemRenderer.ts stemExporter.ts` + `tsc --noEmit` + `purity.test.ts` + `stemExporter.test.ts` | `468 LOC <= 500`, `442 LOC <= 500`; `tsc` exit `0`; `2/2` test files, `18/18` tests passed |
| **`NAT-03` Real-Asset Suite** | `(cd web && npx vitest run src/playback/__tests__/naturalStudioPlayback.test.ts)` | `1/1` test file, `7/7` tests passed in `1.36s` (`< 5s`) |
| **`NAT-04` Full Web Suite & Build** | `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` | `57/57` test files, `456/456` tests passed (including `gate2Parity.test.ts`); Vite built in `683ms` |
| **Ontology Gate** | `bizwf ontology check` | `OK ontology check passed (208 files checked)` |
| **Goal Oracle** | `./scripts/goal-natural-playback-oracle.sh` | `BIZWF_ORACLE_METRIC=83.33`, `NATURAL_PLAYBACK_SUMMARY: checks=5/6 threshold_ok=False` (checks 1–5 including `check:offline-wav-stem-natural-render` green; only Epic 4 `check:e2e-natural-playback-and-mode-switch` missing as expected) |
| **Protected / Out-of-Scope Diff** | `git diff --name-only main -- <protected paths>` (after restoring `web/public/jiwa-core.wasm`) | Empty (0 unauthorized edits) |

---

## 3. Non-Blocking Notes for Downstream Epics

- Epic 4 can wire the UI quality selector and offline export flow directly via `createStudioLoaderOfflineResolver(studioSampleLoader)` and `createNaturalStemExporter({ resolver, qualityMode })` / `renderNaturalStemWav` exported from `web/src/playback/index.ts`.
- `NaturalStudioStemExporter` implements `StemExportPort` without changing `web/src/contracts/playback.ts`, and delegates directly to `PureStemExporter` when `qualityMode === "fast-offline"` for byte-for-byte parity.
- Non-blocking craft note: `web/src/playback/core/naturalStemRenderer.ts` is `468 LOC` (under the `500 LOC` ceiling); if future epics add partitioned real-FFT convolution or additional offline DSP stages, split the RIFF/WAVE decoder and FFT convolver into sibling modules under `web/src/playback/core/`.
