# 06. Software Implementation — `web-playback-stem-exporter` (`offline-wav-stem-export`)

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Bounded Domain:** `web-playback-stem-exporter` (Sequential Wave 1 — merges onto `main` before Wave 2 `web-editor-stem-export-ui`)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete — ready for Tech Lead review

---

## Summary

Implemented the ontology-safe `StemExportPort` contract in `web_contracts` and the pure, deterministic stereo PCM16 RIFF/WAVE encoder and multi-mode DSP synthesizer in `web/src/playback/core/stemExporter.ts` (`442` LOC, `<= 500` ceiling) across all four tasks (`W1-01`–`W1-04`). Zero browser, DOM, Web Audio, or protected/out-of-scope files were modified.

## Changes by Task

| Task | Files | Summary |
| :--- | :--- | :--- |
| **`W1-01`** | `web/src/contracts/playback.ts`, `web/src/contracts/index.ts`, `web/src/playback/core/errors.ts` | Added `StemExportRequest`, `StemExportResult`, and 1-method `StemExportPort` in `web_contracts` (re-exported via `contracts/index.ts`); added `"ErrInvalidStemExport"` to `PlaybackErrorCode`. |
| **`W1-02`** | `web/src/playback/core/stemExporter.ts` *(new, 442 LOC)*, `web/src/playback/index.ts` | Implemented `StemRenderSpec` (boundary validation, `partId`-keyed mix/stage/timbre resolution with built-in preset & formant fallback, loop clipping, tempo scaling, `<= 0.45s` release cap, `>= 64` empty frames), `StereoPcmBuffer` (allocation, bounds-safe mixing, `NaN`-safe `0.92` peak normalization), pure deterministic DSP synthesizer (dual detuned oscillators, vibrato LFO, ADSR hairpin envelope, Nyquist-clamped 1-pole LPF and 3-band DF2T vocal formant bank, Spotlight piano-lead blend, constant-power stereo pan), `encodeWav16`, `PureStemExporter`, `renderStemWav`, and `createPureStemExporter`. Re-exported public symbols via `web/src/playback/index.ts`. |
| **`W1-03`** | `web/src/playback/core/__tests__/stemExporter.test.ts` *(new)* | Added 17 unit & boundary tests (TDD Red-Green-Refactor) covering `FX-01a..c`, `FX-02a..g`, and `FX-03a..g`: canonical 44-byte LE RIFF/WAVE header and sample values, `NaN`/`Infinity`/overflow clamping, barrel exports and static contract tokens, all 4 mix modes (`full`, `spotlight`, `hard-solo`, `missing-one`), omitted `partTimbres` fallback, asymmetric `stagePositions` panning, determinism, loop slicing & `<= 0.45s` tail cap, negative beat-0 humanization (`-5000 us`) & straddling note clipping, `75%` vs `100%` tempo scaling, `SSAATTBB` divisi `partId` isolation, empty/rest-only `>= 64`-frame safety, `8000 Hz` Nyquist stability, and invalid `sampleRate`/`mix` rejection. |
| **`W1-04`** | *Verification gate* | Confirmed `<= 500` LOC, `typecheck`, full Vitest suite (`44/44` files, `341/341` tests), static purity gate, `bizwf ontology check --json`, and zero-diff protected/out-of-scope audit. |

## Verification Evidence

- **LOC Cap (`<= 500`):** `wc -l web/src/playback/core/stemExporter.ts` -> `442` lines.
- **TypeScript Typecheck:** `npm --prefix web run typecheck` -> **PASS** (`0` errors).
- **Full Web Unit & Purity Suite:** `npm --prefix web run test -- --run` -> **PASS** (`44 passed (44)` test files, `341 passed (341)` tests; `stemExporter.test.ts` `17/17`, `purity.test.ts` `1/1`, `gate2Parity.test.ts` `6/6`).
- **Ontology Check:** `bizwf ontology check --json` -> `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":183,"diagnostics":null}`.
- **Protected & Out-of-Scope Diff Check:** `git diff --exit-code` across `web/src/playback/webAudioPlayer.ts`, `web/src/playback/adapters`, `web/src/editor`, `web/src/main.ts`, `web/e2e`, `pkg/core`, `cmd`, `web/index.html`, `docs/ontology.cue`, `scripts/goal-rehearsal-ux-oracle.sh`, and `scripts/goal-verify.sh` -> **PASS** (exit `0`).
