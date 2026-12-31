# 06. Software Implementation — `web-studio-sampler-reverb` (`studio-sampler-and-hall-reverb`)

> **Epic:** `studio-sampler-and-hall-reverb` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-studio-sampler-reverb` (Single cohesive wave, 3 ordered internal phases)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md)  
> **Status:** Complete — ready for Tech Lead review

---

## Summary

Implemented the lazy CC0-1.0 studio sample bank loader, expressive 6-family studio voice renderer, pure studio expression/quality reducer core (`316` LOC, `<= 320` target), shared stereo `ConvolverNode` concert-hall reverb bus, and backwards-compatible `WebAudioPlayer` wiring across all seven tasks (`SR-01`–`SR-07`). Cold boot performs zero studio network fetches, `play()` resolves immediately without awaiting studio decode, `web/src/playback/core/session.ts` and all frozen/protected upstream files remain untouched, and `./scripts/goal-natural-playback-oracle.sh` advances from `3/6` to `4/6` (`66.67%`).

## Changes by Task

| Task | Files | Summary |
| :--- | :--- | :--- |
| **`SR-01`** | `web/src/playback/ports.ts`, `web/src/playback/config.ts` | Left existing ports bit-for-bit intact; appended segregated `<= 4`-method `StudioSampleLoaderPort` (`4`), `HallReverbBusPort` (`4`), `PlaybackQualityPort` (`3`), and `PlaybackQualityMode`. Extended `PlaybackConfig` / `resolvePlaybackConfig` with `qualityMode`, `studioManifestFile`, `studioDecodeTimeoutMs`, `reverbWetGain` clamping (`[0, 1]`, non-finite -> `0`), and `forceSynth` lock. |
| **`SR-02`** | `web/src/playback/core/studioExpression.ts` *(new, 316 LOC)* | Added pure domain module with zero browser/Web Audio tokens: `STUDIO_FAMILY_ENVELOPES`, `STUDIO_FAMILY_REVERB_SENDS`, `StudioExpressionProfile` (monotonic velocity LPF warmth + pitch tracking), `LegatoCrossfadePlan` (chord-safe crossfades without duplicate stops), deterministic `1.1s` stereo Mulberry32 `synthesizeFallbackHallIrSamples` (`peak <= 0.82`, final sample `0`), and `StudioQualityMachine` (`SD-1` pure reducer with monotonic `prefetchGen` fencing & `forceSynth` lock). |
| **`SR-03`** | `web/src/playback/adapters/studioSampleLoader.ts` *(new)* | Implemented lazy `StudioSampleLoader`: zero constructor I/O, strict relative `?v=<sha256>` validation for manifest/zones/IR (`findInvalidRawAssetUrl` catches malformed raw manifest URLs as `"invalid-url"` with `0` asset fetches), resampled `< 0.005` loop-continuity checks (`decoded.sampleRate / zone.sampleRate`), piano one-shot bypass, stereo IR validation (`>= 2ch`, `length > 0`), ref-counted in-flight deduplication (`waiters` timeout isolation), partial batch resilience (`Promise.allSettled`), retriable degraded state, and terminal `dispose()`. |
| **`SR-04`** | `web/src/playback/adapters/studioSampleVoice.ts` *(new)* | Implemented 6-family `StudioSampleVoiceAdapter`: `vocal -> choir` (`vocalInput` + optional piano lead iff `!cmd.timbre`), non-vocal families (`strings`, `brass`, `woodwind`, `piano`, `organ`) routed strictly to `pianoInput`, `Source -> lowpass BiquadFilter -> GainNode(last)` velocity warmth + hairpin ramp + `TimbreProfileVO` brightness/ADSR/vibrato, chord-safe legato crossfades without second `source.stop()`, synchronous 0-await fallback, and single-boolean double-stop guards with unconditional delegate forwarding. |
| **`SR-05`** | `web/src/playback/adapters/partMixBus.ts` | Implemented `HallReverbBusPort` on `WebAudioPartMixBusAdapter` (backwards-compatible `initialReverbWetGain = 0` default): lazy single shared stereo `ConvolverNode` (`normalize = true` strictly before `.buffer`), return gain initialized at `0` before ramping, cached per-context synthetic fallback IR, per-part post-stage reverb sends with unity dry intact, `15ms` decoded IR hot-swap micro-ramp, invalid buffer no-op, missing `createConvolver` graceful degradation, role-switch send disconnect, and idempotent `dispose()`. |
| **`SR-06`** | `web/src/playback/webAudioPlayer.ts`, `web/src/playback/index.ts` | Wired optional `studioSampleLoader` / `studioVoice` and widened `mixBus` on `WebAudioPlayerDeps`; implemented `PlaybackPort & PlaybackQualityPort` on `WebAudioPlayer` backed by `StudioQualityMachine` with non-blocking prefetch, stale-generation IR rejection, unconditional cancellation forwarding, and leak-free `dispose()`. Updated `createWebAudioPlayer` in `index.ts` to wire shared `synth -> hybrid -> studio` chain and re-export public symbols. |
| **`SR-07`** | `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` *(new)* | Added deterministic 15-test suite covering `AC-1`–`AC-10` and all 16 mutant killers (strict single-stop `StrictAudioBufferSourceNode`, ordered `normalize`-before-`buffer` `MockConvolverNode`, `NoConvolverAudioContext`, all 8 malformed URL attack classes, resampled 44.1 kHz loop continuity, ref-counted timeout isolation, chord vs. legato safety, future unstarted voice silencing, stale-gen IR rejection, and cold-boot zero-fetch verification). |

## Verification Evidence

- **Pure Core LOC Cap (`<= 320` target, `<= 500` hard cap):** `web/src/playback/core/studioExpression.ts` -> **`316` lines**.
- **Focused Suite:** `npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` -> **PASS** (`15/15` tests).
- **TypeScript Typecheck:** `npm --prefix web run typecheck` -> **PASS** (`0` errors).
- **Full Web Unit & Purity Suite:** `npm --prefix web run test` -> **PASS** (`56 passed (56)` test files, `449 passed (449)` tests; `purity.test.ts` `1/1`, `gate2Parity.test.ts` `6/6`, `webAudioPlayer.contract.test.ts` `5/5`, `gate3.hotswap.test.ts` `4/4`, `loaderAndMixBus.test.ts` `4/4`, `voices.test.ts` `4/4`, `timbre.test.ts` `18/18`).
- **Ontology Check:** `bizwf ontology check --json` -> `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":207,"diagnostics":null}`.
- **Goal Oracle:** `./scripts/goal-natural-playback-oracle.sh` -> **`BIZWF_ORACLE_METRIC=66.67`**, **`NATURAL_PLAYBACK_SUMMARY: checks=4/6 threshold_ok=False`** (Checks 1–4 PASS: `check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:orchestral-and-choir-sampler-contracts`, `check:web-typecheck-and-unit-tests`; only deferred Epics 3 & 4 checks fail: `check:offline-wav-stem-natural-render`, `check:e2e-natural-playback-and-mode-switch`). `web/public/jiwa-core.wasm` restored via `git checkout -- web/public/jiwa-core.wasm`.
- **Frozen / Protected Path Guard:** `git diff --name-only -- web/src/contracts/playback.ts web/src/playback/core/session.ts web/src/playback/__tests__/harness.ts pkg/core/ docs/ontology.cue` -> **empty (exit `0`)**.

## Non-Blocking Notes

- `web/src/playback/adapters/partMixBus.ts` is now `573` LOC (adapter layer, outside `purity.test.ts`'s `core/` `<= 500` LOC gate). Can optionally extract a reverb-chain helper class in a follow-up refactor if desired.
- Pre-existing untracked `.bizwf/goals/rule-packs-and-engraved-header/` was left untouched.
