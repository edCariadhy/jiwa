# 06. Software Delivery — `web-playback-dsp` (`wasm-contracts-playback-timbre`)

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Bounded Domain:** `web-playback-dsp` (Sequential Wave 2 of 2 — consumes Wave 1 `wasm-contracts` on `main`)  
> **Status:** Complete, verified against all Wave 2 and frozen goal oracles, ready for Tech Lead review.  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)

---

## 1. Summary of Changes (Blast Radius Strictly Enforced)

Only files under `web/src/playback/**` declared in `05b-tasks.md` were added or modified; zero forbidden, frozen, Wave 1, or Epic 4 paths were touched.

| Task | File | LOC | Summary |
| :--- | :--- | :---: | :--- |
| `WPD-01` | [timbrePresets.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/timbrePresets.ts) | 357 | Pure 14-preset catalog matching Go Core defaults, dual-osc recipes, `TimbreProfileVO`, orthogonal LPF/ADSR/LFO/warmth curves, 4-vowel formant continuum, `computeTimbreSignature`, `shouldUseSampleLayerForTimbre`, and `validatePartTimbres` |
| `WPD-01` | [index.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/index.ts) | 99 | Re-exported `BUILTIN_TIMBRE_PRESETS`, `TimbreProfileVO`, formant/curve/signature helpers, and types |
| `WPD-02` | [planValidation.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/planValidation.ts) | 242 | Extended `ValidatedSpanIndex` with `timbresByPart` via optional `validatePartTimbres(plan.partTimbres)` |
| `WPD-02` | [validatedPlan.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/validatedPlan.ts) | 272 | Stored validated `timbresByPart`; added `timbreForPart`, `timbreProfileForPart`, `partTimbreEntries`, and passed entries into `partProfiles()` |
| `WPD-02` | [mixAndStage.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/mixAndStage.ts) | 329 | Updated `PartProfileResolver.resolveFromPlan` to accept optional `partTimbres` so rest-only parts retain their resolved instrument family |
| `WPD-03` | [ports.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/ports.ts) | 154 | Added segregated 1-method `TimbreFormantBusPort` (`ISP <= 4`); added optional `timbre?: PartTimbrePlan` to `ScheduledNoteCommand` and `AuditionNoteCommand` |
| `WPD-03` | [commands.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/commands.ts) | 43 | Added optional `timbre?: PartTimbrePlan` to `AuditionChord` command |
| `WPD-03` | [effects.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/effects.ts) | 73 | Added `ApplyTimbreFormants` effect variant |
| `WPD-03` | [policies.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/policies.ts) | 294 | Threaded `timbre` onto `ScheduledNoteCommand` and `timbreSignature` onto `ScheduledVoiceRecord` |
| `WPD-03` | [hotSwap.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/hotSwap.ts) | 231 | Added `timbreSignature?` to `ScheduledVoiceRecord` and required signature equality in `HotSwapReconciler.reconcile` |
| `WPD-03` | [sessionHelpers.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/sessionHelpers.ts) | 366 | Emitted `ApplyTimbreFormants` before `ApplyMix` in `buildBusAndMixEffects` and in `commitSwapAudioPhase`; forwarded optional `timbre` in `buildAuditionCommands` |
| `WPD-03` | [session.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/core/session.ts) | 493 | Forwarded `cmd.timbre` in `handleAuditionChord` (`<= 500` LOC) |
| `WPD-03` | [webAudioPlayer.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/webAudioPlayer.ts) | 481 | Typed `mixBus` as `PartMixBusPort & Partial<TimbreFormantBusPort>`, forwarded optional `timbre` on `auditionChord`, interpreted `ApplyTimbreFormants` (`<= 500` LOC) |
| `WPD-03` | [harness.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/__tests__/harness.ts) | 367 | Recorded `appliedTimbreFormants` calls on fake `mixBus` |
| `WPD-04` | [synthFallbackVoice.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/adapters/synthFallbackVoice.ts) | 298 | Preserved `SYNTH_TIMBRES` and legacy 2-osc path when `timbre === undefined`; added full dual-osc + brightness LPF + ADSR + warmth + gated LFO with envelope-last `GainNode` and clean LFO teardown |
| `WPD-04` | [hybridVoiceRenderer.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/adapters/hybridVoiceRenderer.ts) | 374 | Preserved legacy path; routed `felt-piano`/`electric-piano`/non-samples to synth; shaped `grand-piano`/`choir-*` samples through LPF, ADSR, guarded `source.detune` LFO; fell back to synth when buffer missing |
| `WPD-04` | [auditionVoice.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/adapters/auditionVoice.ts) | 259 | Preserved legacy 1-osc/sample preview; added timbre-aware dual-osc + LPF + ADSR + warmth + gated LFO (+ optional vocal 3-band formants) preview with full node cleanup |
| `WPD-05` | [partMixBus.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/adapters/partMixBus.ts) | 370 | Implemented `TimbreFormantBusPort.applyTimbreFormants` with zero-realloc vocal morphing (preserving Spotlight send gains on `3 -> 3`), dynamic `3 <-> 0` bandpass switching preserving `partMixGain` & stage coords, and headless `null` `AudioContext` safety |
| `WPD-06` | [timbre.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/playback/timbre.test.ts) | 870 | 18 tests covering `FIX-AC4-01..03`, `FIX-AC5-01..04`, `FIX-AC6-01..03` (incl. `FIX-AC6-01b` Spotlight Lead Blend preservation & effect order), `FIX-AC7-01..03`, `FIX-AC8-01..02`, and `FIX-AC9-02` (`globalThis.fetch` zero-call spy) |

---

## 2. TDD Red-Green-Refactor Evidence

- **`WPD-01` Red -> Green:** Authored `timbre.test.ts` (`FIX-AC4-01..03`) first -> failed with missing `./core/timbrePresets`. Implemented `timbrePresets.ts` (initially 526 lines, caught by `purity.test.ts` `<= 500` LOC gate) -> compacted preset table to 357 lines -> `purity.test.ts` + `timbre.test.ts` passed **4/4**.
- **`WPD-02` Red -> Green:** Added `FIX-AC7-01..02` (incl. all 12 mutant cases `V1..V12`) -> failed **3/6** (`timbreForPart is not a function`, invalid plans not rejected). Implemented `planValidation.ts`, `validatedPlan.ts`, and `mixAndStage.ts` -> **20/20** passed.
- **`WPD-03` Red -> Green:** Added `FIX-AC7-03` (A/B/C), hot-swap player test, and `FIX-AC8-01` -> failed **3/9**. Wired segregated `TimbreFormantBusPort`, `ApplyTimbreFormants`, `timbreSignature` diffing, `session.ts`, `webAudioPlayer.ts`, and `harness.ts` -> **48/48** passed.
- **`WPD-04` & `WPD-05` Red -> Green:** Added `FIX-AC5-01..04`, `FIX-AC8-02`, and `FIX-AC6-01..03` -> failed **7/17**. Upgraded all 4 adapters while preserving legacy invariants (`createdGains.at(-1)`, `SYNTH_TIMBRES`, `voices.test.ts`, `loaderAndMixBus.test.ts`) -> **25/25** passed.
- **PR #69 Rework Red -> Green:** Added `FIX-AC6-01b` regression test -> reproduced `vocalSendGain` clobber (`expected 1 to be 0.794`). Updated `partMixBus.ts` (`modeChanged` guard preserving Spotlight send gains on `3 -> 3` in both Web Audio and headless paths) and `sessionHelpers.ts` (`ApplyTimbreFormants` ordered before `ApplyMix` in `buildBusAndMixEffects`) -> **18/18** passed (`timbre.test.ts`).

---

## 3. Verification Oracle Results

| Gate / Command | Result |
| :--- | :--- |
| `npm --prefix web run typecheck` | **PASS** (`tsc --noEmit` exit `0`, zero errors after narrowing `ok: true as const` in `timbre.test.ts` mock loader) |
| `npm --prefix web run test` | **PASS** (`36/36` files, `251/251` tests; incl. `timbre.test.ts` 18/18, `purity.test.ts`, `voices.test.ts`, `loaderAndMixBus.test.ts`, `gate3.hotswap.test.ts`, `webAudioPlayer.contract.test.ts`, and unmodified `web/src/editor/**`) |
| Pure core & player LOC ceilings (`<= 500` LOC) | **PASS** (`session.ts` 493, `webAudioPlayer.ts` 481, `timbrePresets.ts` 357, `sessionHelpers.ts` 366, all `core/*.ts <= 500`) |
| Adapter LOC budgets | **PASS** (`synthFallbackVoice.ts` 298 <= 350, `hybridVoiceRenderer.ts` 374 <= 380, `auditionVoice.ts` 259 <= 280, `partMixBus.ts` 370 <= 390) |
| `bizwf ontology check` | **PASS** (`OK ontology check passed (174 files checked)`) |
| Protected-path `git diff --name-only` check | **PASS** (empty output; `pkg/core`, `cmd`, `web/src/contracts`, `web/src/core-client`, `web/src/editor`, `web/e2e`, `docs/ontology.cue`, scripts, etc. untouched) |
| `./scripts/goal-timbre-oracle.sh` | **8/12 PASS** (`BIZWF_ORACLE_METRIC=66.67`; Checks 1–7 + Check 9 `check:web-playback-timbre-dsp` PASS, zero regressions) |

Remaining oracle failures (4/12) are strictly the deferred Epic 4 `web/src/editor/**` and E2E checks:
- `check:web-typecheck-and-unit-tests`: missing `web/src/editor/*timbre*.test.ts` (Epic 4)
- `check:web-editor-timbre-controls`: missing editor command dispatch (Epic 4)
- `check:web-e2e-timbre-controls-playback`: waiting for `timbre-trigger` (Epic 4)
- `check:web-e2e-timbre-custom-preset-persistence`: waiting for `timbre-trigger` (Epic 4)

---

## 4. Non-Blocking Craft & Follow-Up Notes (`coding-ontology/v1`)

- `scheduleTimbreNote` in `hybridVoiceRenderer.ts`, `scheduleTimbreAudition` in `auditionVoice.ts`, and `scheduleNote` in `synthFallbackVoice.ts` exceed the `50` LOC advisory trigger due to flat sequential Web Audio node wiring; kept flat and un-abstracted here to preserve crystal-clear envelope-last gain ordering and avoid speculative shallow wrappers.
- In `timbre.test.ts` (`FIX-AC5-04`), the strict fake increments `stopCount` unconditionally (including the initial natural-release `source.stop(releaseEnd)` scheduled in `scheduleNote`), so the assertion verifies `stopCount === 2` (1 initial release stop + 1 `fadeOutVoice` stop; second `fadeOutVoice` blocked by `entry.stopped` guard) while asserting `disconnect()` on both `source` and `lfo`.
