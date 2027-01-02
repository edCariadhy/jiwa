# 06. Software Implementation Report — `core` (`acoustic-choir-dsp-and-cc-by-license`)

> **Epic:** `acoustic-choir-dsp-and-cc-by-license` (`jiwa`, Fast-Track `--type fast`)  
> **Bounded Domain:** `core`  
> **Status:** Complete — Ready for Tier 2 Tech Lead review (`bizwf handoff`)  
> **Upstream Contracts:** [01-destination-document.md](../../01-destination-document.md) | [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)

---

## Summary

Fixed three verified playback-layer issues blocking real human `CC-BY-4.0` choral soundbanks (`jiwa-soundbanks` v2):

1. Permitted `"CC-BY-4.0"` in `ALLOWED_LICENSES` while preserving strict rejection of NC, SA, and unrecognized licenses.
2. Preserved vocal formants (`>= 2400 Hz` default cutoff on Bass C3/E2 `choir-aah`) and removed robotic `t=0` synth-preset LFOs on recorded acoustic/choral samples by anchoring `Cc0NoteExpression` and `SoundFontNoteExpression` on `StudioExpressionProfile` with monotonic `computeAcousticBrightnessScale()` and suppressing baseline preset vibrato via `TimbreProfileVO.computeAcousticVibrato()` (explicitly elevated vibrato ramps smoothly from `0`).
3. Switched `Cc0AcousticEngine` and `SoundfontEngine` manifest fetches to network-first (`bypassCache: true` with `cache: "no-cache"`) with safe offline/timeout cache fallback in `LazySoundbankLoader`, while keeping binary `.ogg`/`.sf2`/`.sf3` assets cached under versioned URLs.

---

## Delivered Files & Line Counts (`<= 500` LOC Ratchet)

| File | LOC | Responsibility |
| :--- | :---: | :--- |
| `web/src/playback/core/soundbankManifest.ts` | `365` | Added `"CC-BY-4.0"` to `ALLOWED_LICENSES`; all URL/bounds/prototype-pollution checks unchanged |
| `web/src/playback/core/timbrePresets.ts` | `379` | Added `computeAcousticBrightnessScale()` and `TimbreProfileVO.computeAcousticVibrato()`; left oscillator synth `computeVibrato()` and `computeBrightnessFilter()` unchanged |
| `web/src/playback/core/cc0AcousticCatalog.ts` | `361` | Anchored `Cc0NoteExpression.forNote` on `StudioExpressionProfile.forFamily(family)` scaled by `computeAcousticBrightnessScale()`, using `profile.lpfQ` and `computeAcousticVibrato()` |
| `web/src/playback/core/soundfontCatalog.ts` | `376` | Aligned `SoundFontNoteExpression.forNote` on `StudioExpressionProfile.forInstrument(instrument)` scaled by `computeAcousticBrightnessScale()`, using `profile.lpfQ` and `computeAcousticVibrato() ?? undefined` |
| `web/src/playback/adapters/lazySoundbankLoader.ts` | `485` | Passed `cache: "no-cache"` on `bypassCache: true`; added manifest offline/timeout cache fallback (`!disposed && !signal.aborted`), zero fallback on `aborted`/`disposed`/`invalid-manifest`/`http-error`/`size-limit-exceeded` |
| `web/src/playback/adapters/cc0AcousticEngine.ts` | `454` | Passed `bypassCache: true` on `loadManifest` (omitted on `loadAsset`); ramped explicitly elevated vibrato `lfoGain` smoothly from `0` while keeping envelope `GainNode` last |
| `web/src/playback/adapters/soundfontEngine.ts` | `453` | Passed `bypassCache: true` on `loadManifest` (omitted on `loadAsset`); ramped explicitly elevated vibrato `lfoGain` smoothly from `0` while keeping envelope `GainNode` last and zero `cc0Acoustic` imports |
| `web/src/playback/core/__tests__/soundbankManifest.test.ts` | — | Added `"CC-BY-4.0"` acceptance (both `cc0-acoustic` and `soundfont`) and expanded NC/SA/unrecognized rejection assertions |
| `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` | — | Added Bass C3/E2 formant cutoff (`>= 2400 Hz`), monotonic `brightnessPct`, velocity hairpin ratio, default preset vibrato suppression (9 presets), and elevated vibrato delta tests |
| `web/src/playback/core/__tests__/soundfontParser.test.ts` | — | Added Bass C3 formant cutoff, monotonic `brightnessPct`, velocity hairpin ratio, default `choir-aah` vibrato suppression, and elevated vibrato delta tests |
| `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` | — | Added `v1 -> v2` manifest refresh (`cache: "no-cache"` + cache update), offline/timeout cache fallback, empty-cache offline, abort/dispose non-fallback, and cache-first binary asset verification |
| `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts` | — | Verified `bypassCache: true` on manifest only, zero LFO + `>= 2400 Hz` cutoff on default `choir-aah`, and smooth `0 -> 18` cent ramp on elevated vibrato |
| `web/src/playback/adapters/__tests__/soundfontEngine.test.ts` | — | Verified `bypassCache: true` on manifest only, zero LFO on default `choir-aah`, and smooth `0 -> 18` cent ramp on elevated vibrato |

---

## Task Checklist (`05b-tasks.md`)

- **`ACDSP-01` (Permit `CC-BY-4.0` in Soundbank Manifest License Allowlist):** Done.
- **`ACDSP-02` (Pure Domain Acoustic Expression: Formant-Safe LPF & Clean Acoustic Vibrato):** Done.
- **`ACDSP-03` (Network-First Manifest Refresh with Offline Cache Fallback & Adapter Vibrato Cleanliness):** Done.
- **`ACDSP-04` (Full Web Typecheck, Vitest Suite, Build, Ontology & Scope Gate):** Done.

---

## TDD Red-Green Evidence

- **Red phase:** Targeted 6-file vitest run failed with `9 failed | 51 passed (60)` confirming each exact gap before production edits (including Bass C3 `choir-aah` choked at `798.34 Hz`, `"CC-BY-4.0"` rejected, default LFO attached, and manifest refresh missing).
- **Green phase (full suite):** All 75 test files (`676` tests) pass with zero edits to production code outside the 7 declared playback files.

---

## Verification Evidence

- **`npm --prefix web run typecheck`:** PASS (`tsc --noEmit`, exit `0`).
- **`npm --prefix web run test`:** PASS (`75 passed (75)`, `676 passed (676)` in `10.24s`).
- **`npm --prefix web run build`:** PASS (`vite build`, `150 modules transformed`, built in `823ms`).
- **`bizwf ontology check`:** PASS (`OK ontology check passed (240 files checked)`).
- **LOC Ceiling (`<= 500`):** All 7 modified runtime files pass (`365`, `379`, `361`, `376`, `485`, `454`, `453`).
- **Protected Path Diff Check:** `git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/editor web/src/engraver web/src/playback/ports.ts docs/ontology.cue` returned empty.
- **Total Diff Scope:** `13 files changed, 322 insertions(+), 39 deletions(-)` strictly within `05b-tasks.md` write scope (plus test-only CI timeout fix below).

---

## CI Self-Heal Revision (Attempt 1/3 — PR #142 `b8b9f92`)

- **Failure:** GitHub Actions `build` job timed out at `5000ms` in `web/src/playback/core/__tests__/stemExporter.test.ts:355` (`FX-01c`).
- **Root Cause:** Unrelated to the playback DSP/license changes (`stemExporter.ts` and `stemExporter.test.ts` were untouched). Vitest's recursive `toEqual` over full stereo `Uint8Array` WAV buffers took `~700ms` per comparison (`FX-01c` did 2 comparisons = `1517ms` solo locally; `FX-02g` did 1 = `699ms`), pushing `FX-01c` over the `5000ms` timeout under parallel CI runner contention.
- **Fix:** Added a strict byte-for-byte `assertSameBytes(actual, expected)` helper in `web/src/playback/core/__tests__/stemExporter.test.ts` (checks exact `byteLength` and every byte with exact first-mismatch reporting — zero weakened assertions) and replaced the 3 `wavBytes` `toEqual` calls in `FX-01c` and `FX-02g`.
- **Verification:** `FX-01c` dropped from `1517ms` to `160ms` (9.5x faster), `FX-02g` from `699ms` to `72ms` (9.7x faster), full file `17/17` passed in `1.46s`; `typecheck`, `bizwf ontology check`, and `bizwf check --epic acoustic-choir-dsp-and-cc-by-license` all passed.
