# 06. Software Implementation Report — `playback-dsp` (`musical-dynamic-gain-and-headroom`)

> **Epic:** `musical-dynamic-gain-and-headroom` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 1 of 5)  
> **Bounded Domain:** `playback-dsp` (Wave 1 — single cohesive slice)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete — ready for Tier 2 Tech Lead review

---

## Summary

Implemented calibrated exponential loudness, velocity-driven low-pass brightness scaling with guarded hairpin sweeps across live and offline renderers, and a `-7.5 dB` (`0.42`) master headroom trim feeding a transparent `-2 dB / 12:1` safety peak limiter. All edits stayed strictly inside the eight files declared in `05b-tasks.md`, with zero edits to frozen/protected paths, zero new dependencies, and zero interface or ontology regressions.

## Tasks Completed (`PD-01` – `PD-05`)

| Task | Files Changed | Outcome |
| :--- | :--- | :--- |
| **PD-01** | `web/src/playback/core/studioExpression.ts` (330 LOC), `web/src/playback/adapters/__tests__/voices.test.ts` | Exported `velocityToMusicalGain(velocity, maxGain = 0.9)` and `velocityToBrightnessScale(velocity)`; delegated `StudioExpressionProfile.computeLinearGain(velocity)` directly to `velocityToMusicalGain(velocity, 0.9)`. |
| **PD-02** | `web/src/playback/adapters/partMixBus.ts` (580 LOC), `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts` | Replaced legacy `-12 dB / 4:1` master compressor with `headroomTrim` (`0.42`) -> safety peak limiter (`-2 dB`, knee `4`, ratio `12`, attack `0.003`, release `0.08`) -> `destination`, headless fallback when `createDynamicsCompressor` is absent, and separate guarded `try/catch` teardown for both `masterOut` and `masterLimiter`. |
| **PD-03** | `web/src/playback/adapters/hybridVoiceRenderer.ts` (384 LOC), `web/src/playback/adapters/synthFallbackVoice.ts` (308 LOC), `web/src/playback/timbre.test.ts`, `web/src/playback/adapters/__tests__/voices.test.ts` | Routed non-timbre and timbre hybrid notes (`maxGain = 0.9`) and synth fallback notes (`maxGain = 0.85`) through `velocityToMusicalGain`; added `[200, 18000]` Hz clamped velocity brightness and guarded hairpin LPF ramps (`Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`) while preserving legacy filter-free hybrid graph and envelope-last `createdGains.at(-1)` ordering. Updated velocity-`90` flute assertion in `timbre.test.ts`. |
| **PD-04** | `web/src/playback/core/stemExporter.ts` (455 LOC), `web/src/playback/adapters/__tests__/voices.test.ts` | Routed `computeAdsrGain` through `velocityToMusicalGain(v, 0.85)`, added `resolveOfflineCutoffHz` bounded by `note.stage.lpfHz` and `[30, 0.45 * sr]`, and updated `lpAlpha` every `32` samples (`(i & 31) === 0`) across `Math.min(1, t / note.durSec)` during hairpin ramps. Added intra-stem RMS contrast, crescendo brightness swell, and `8000 Hz` Nyquist safety tests. |
| **PD-05** | `docs/epics/musical-dynamic-gain-and-headroom/domains/playback-dsp/06-software.md` | Ran full verification suite, ontology check, guardrail diff check, and frozen goal oracle. |

## Verification Oracle Evidence

All commands executed after the final edit with zero skipped tests or loosened assertions:

| Gate | Command | Result |
| :--- | :--- | :--- |
| **Pure-Go Core** | `go test -race -count=1 ./pkg/core/...` | **PASS** (all 9 packages green, zero data races) |
| **TypeScript Typecheck** | `npm --prefix web run typecheck` | **PASS** (`tsc --noEmit`, 0 errors) |
| **Web Unit Suite** | `npm --prefix web run test` | **PASS** (`65/65` test files, `542/542` tests) |
| **Production Build & Budgets** | `npm --prefix web run build` | **PASS** (`11` JS chunks; `index-Cq9UX5t0.js` `101.81 kB` raw / `28.09 kB` gzip — well within `<= 160 KB` raw / `<= 60 KB` gzip) |
| **Ontology Check** | `bizwf ontology check --json` | **PASS** (`status: "ok"`, `checked_files: 219`, `diagnostics: null`) |
| **Pure Core LOC & Purity** | `purity.test.ts` + `wc -l` | **PASS** (`studioExpression.ts` `330` LOC, `stemExporter.ts` `455` LOC; zero forbidden imports/globals) |
| **Export & Legacy Compressor Checks** | `grep` on `studioExpression.ts` & `partMixBus.ts` | **PASS** (literal `export function` declarations present; zero `-12 dB` threshold in `partMixBus.ts`) |
| **Guardrails & Ports Lock** | `git diff --name-only` + `grep -c '^export interface ' web/src/editor/domain/ports.ts` | **PASS** (0 edits to forbidden/protected/untouched files; `15` exported interfaces in `ports.ts`) |
| **Frozen Goal Oracle** | `./scripts/goal-pluggable-soundbanks-oracle.sh` | **PASS** for Epic 1 (`2/8`, `BIZWF_ORACLE_METRIC=25.00`): `check:musical-dynamic-gain-and-headroom` **PASS**, `check:bundle-budget-ontology-and-tests` **PASS** (remaining 6 checks belong to Epics 2–5) |

## TDD Red-Green-Refactor Notes

- Authored failing tests first in `loaderAndMixBus.test.ts`, `voices.test.ts`, and `timbre.test.ts`, and confirmed all 6 new/updated cases failed before editing production code.
- Implemented minimal domain and adapter changes in `studioExpression.ts`, `partMixBus.ts`, `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`, and `stemExporter.ts`.
- Adjusted the new `voices.test.ts` offline stem test fixture to emit contiguous `playheadSpans` (matching `validatePlayheadSpans` contract), leaving production code untouched.

## Non-Blocking Craft Note (`coding-ontology/v1`)

- `web/src/playback/adapters/partMixBus.ts` is currently `580` LOC (up from `573` LOC before this change). Per the "Bubble, Don't Hijack" rule, this epic stayed scoped to `ensureMasterBus` and `dispose()`; extracting the reverb/formant wiring into focused helper modules can be tracked as a follow-up cleanup.
