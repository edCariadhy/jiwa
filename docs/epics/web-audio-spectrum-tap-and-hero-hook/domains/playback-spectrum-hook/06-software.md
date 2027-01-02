# 06. Software Implementation — `playback-spectrum-hook` (`web-audio-spectrum-tap-and-hero-hook`)

> **Epic:** `web-audio-spectrum-tap-and-hero-hook` (`jiwa` — Goal `studio-home-product-hero-and-audio-viz`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `playback-spectrum-hook` (Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** Complete & Verified — ready for Tech Lead review

---

## 1. Summary of Changes (Exactly 10 Allowlisted Files)

| File | Task | Change Summary | Diff |
| :--- | :--- | :--- | :--- |
| `web/src/playback/ports.ts` | `PSH-01` | Appended `AudioSpectrumFrame` and 1-method `AudioSpectrumTapPort`; `PartMixBusPort` untouched | `+11` |
| `web/src/playback/adapters/partMixBus.ts` | `PSH-01` | Added `resolvePositiveSampleRate`, `resolveSpectrumDimensions`, `isUsableArrayBufferView`, internal `PassiveSpectrumTap` (`attach`, `sample`, `dispose`), `implements AudioSpectrumTapPort`, `sampleSpectrum()`, context-swap cleanup, and fault-isolated `dispose()` | `+136 / -1` |
| `web/src/playback/webAudioPlayer.ts` | `PSH-02` | Widened `mixBus` with `& Partial<AudioSpectrumTapPort>` and added post-dispose-fenced `sampleAudioFrame()` (transport-state agnostic while undisposed) | `+15 / -2` |
| `web/src/editor/adapters/heroAuditionController.ts` | `PSH-03` | Exported local `HeroAudioSpectrumFrame` mirror, optional `HeroAuditionRuntime.sampleAudioFrame`, and `!disposed && playing` + `try/catch`-isolated `sampleAudioFrame()` | `+23` |
| `web/src/editor/adapters/editorShell.ts` | `PSH-04` | Added erased `import type { HeroAudioSpectrumFrame }`, exported `resolvePlaybackAudioFrameSampler(pbCtrl)` (`this`-bound wrapper), and wired `heroAuditionRuntime.sampleAudioFrame` | `+26` |
| `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts` | `PSH-01` | Kept `createFakeAudioEnv()` unchanged; added opt-in `createSpectrumAudioEnv` suite covering `AC2-F1..F3`, `AC2-B5`, `AC3-F1..F8`, and `AC4-F1..F8` | `+417` |
| `web/src/playback/__tests__/harness.ts` | `PSH-02` | Added opt-in `sampleSpectrum?: AudioSpectrumTapPort["sampleSpectrum"]` (omitted by default) | `+4 / -1` |
| `web/src/playback/__tests__/webAudioPlayer.contract.test.ts` | `PSH-02` | Added `AC5-F1..F4` delegation and post-dispose fence contract test | `+45 / -1` |
| `web/src/editor/adapters/__tests__/heroAuditionController.test.ts` | `PSH-03` | Added `AC6-F1..F7` lifecycle gating and error-isolation test | `+73` |
| `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` | `PSH-04` | Added `T10` (`resolvePlaybackAudioFrameSampler` direct check + mounted bare-boot `EditorShell` `T10a` & `T10b` wiring tests) | `+135 / -1` |

Total: `10 files changed, 885 insertions(+), 6 deletions(-)`.

---

## 2. Verification Evidence (`PSH-05`)

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **TDD Red -> Green** | Targeted 4-file Vitest run before production edits | `12 failed \| 26 passed (38)` (exact missing tap/delegation/gating/wiring) |
| **Go Core Race Suite** | `go test -race -count=1 ./pkg/core/...` | PASS (all 9 packages, zero races) |
| **TypeScript Strict** | `npm --prefix web run typecheck` | PASS (`0` errors; TS 5.8 `Uint8Array<ArrayBuffer>` strictness with zero unsafe `as` casts) |
| **Full Vitest Suite** | `npm --prefix web run test` | PASS (`65/65` files, `554/554` tests) |
| **Vite Build & Chunks** | `npm --prefix web run build` | PASS (`11` JS chunks; `heroAuditionController-ChCFgat2.js` stays lazy at `2.99 kB`; entry `index-DV2wap9e.js` = `102,024 B` raw / `28,081 B` gzipped level 9; budgets `<= 163,840 B` raw / `<= 61,440 B` gz) |
| **Ontology Check** | `bizwf ontology check --json` | PASS (`status: "ok"`, `checked_files: 220`, `diagnostics: null`) |
| **Static Guardrails** | Port count, import firewall, protected diff | PASS (`web/src/editor/domain/ports.ts` locked at `15` exported interfaces; zero non-test `web/src/editor/**` imports from `playback/**`; zero runtime import of `heroAuditionController` in `editorShell.ts`; zero diff on all forbidden/deferred/protected paths) |
| **Frozen Goal Oracle** | `./scripts/goal-product-hero-audio-viz-oracle.sh` | `[PASS] check:web-audio-analyser-tap`, `[PASS] check:ports-ontology-and-bundle-budget` (`BIZWF_ORACLE_METRIC=28.57`, `2/7` checks as scoped for Epic 1) |

---

## 3. Non-Blocking Craft Note & Test Fixture Observation

- **TDD Test Fixture Note (`AC2-F3`):** `WebAudioSessionAdapter.getAudioContext()` caches its first resolved context, so `AC2-F3` spies on `session.getAudioContext` to simulate an `AudioContext` replacement across `env1 -> env2 -> env3`.
- **Pre-existing Legacy File Sizes (out of scope, bubbled per `coding-ontology/v1`):** `partMixBus.ts`, `webAudioPlayer.ts`, and `editorShell.ts` exceeded `500` LOC before this epic; edits remained minimal and cohesive (`PassiveSpectrumTap` encapsulates all tap state and invariants inside `partMixBus.ts` with flat guard clauses and methods `<= 40` LOC).
- **Pre-existing Test Import Note:** `web/src/editor/timbre.test.ts:6` (outside blast radius) imports `BUILTIN_TIMBRE_PRESETS` from `../playback/core/timbrePresets`; zero production files under `web/src/editor/**` import from `web/src/playback/**`.
