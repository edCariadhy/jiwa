# 01. Destination Document — `wasm-contracts-playback-timbre`

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, `.bizwf/goals/customizable-playback-timbre/charter.md`, Vertical Epic 3)  
> **Workflow Track:** `--type swe` (two cross-boundary domains: `wasm-contracts` in `cmd/jiwa-wasm`, `web/src/contracts`, and `web/src/core-client`; `web-playback-dsp` in `web/src/playback`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `customizable-playback-timbre` (`.bizwf/goals/customizable-playback-timbre/charter.md`)
- **Rationale:** Vertical Epics 1 and 2 completed the pure-Go timbre AST, 14-preset catalog, undoable commands, deterministic playback timbre compilation (`Plan.PartTimbres`), and lossless MusicXML timbre round-trip (`6/12` oracle checks, `50.0%`). Before building the Web Editor Timbre UI and Playwright E2E tests in Epic 4, we must cross the WASM/TypeScript boundary: expose the timbre DTOs and commands in `web/src/contracts/`, preserve `ScoreDTO.customTimbres` in `web/src/core-client/deltaCache.ts`, verify the WASM bridge + `< 2.5 MB` gzip budget in `cmd/jiwa-wasm/`, and implement the full 14-preset Web Audio DSP timbre engine (ADSR, brightness LPF, LFO vibrato, warmth detune, multi-vowel formant morphing, live hot-swap, and timbre-aware audition) with dedicated unit tests in `web/src/playback/timbre.test.ts`. This turns `check:wasm-build-and-contracts` and `check:web-playback-timbre-dsp` green (`>= 8/12` checks, `>= 66.67%`) and provides the typed contracts and playback presets required by Epic 4.

## Target Paths

- `cmd/jiwa-wasm/protocol.go`
- `cmd/jiwa-wasm/protocol_test.go`
- `web/src/contracts/score.ts`
- `web/src/contracts/commands.ts`
- `web/src/contracts/playback.ts`
- `web/src/contracts/index.ts`
- `web/src/core-client/deltaCache.ts`
- `web/src/playback/ports.ts`
- `web/src/playback/index.ts`
- `web/src/playback/webAudioPlayer.ts`
- `web/src/playback/core/timbrePresets.ts`
- `web/src/playback/core/mixAndStage.ts`
- `web/src/playback/core/planValidation.ts`
- `web/src/playback/core/validatedPlan.ts`
- `web/src/playback/core/effects.ts`
- `web/src/playback/core/commands.ts`
- `web/src/playback/core/hotSwap.ts`
- `web/src/playback/core/session.ts`
- `web/src/playback/core/sessionHelpers.ts`
- `web/src/playback/core/sessionLoop.ts`
- `web/src/playback/adapters/partMixBus.ts`
- `web/src/playback/adapters/synthFallbackVoice.ts`
- `web/src/playback/adapters/hybridVoiceRenderer.ts`
- `web/src/playback/adapters/auditionVoice.ts`
- `web/src/playback/timbre.test.ts`
- `web/src/playback/__tests__/harness.ts`
- `docs/epics/wasm-contracts-playback-timbre/**`

## Verification Criteria

- `GOOS=js GOARCH=wasm go build` succeeds for `./cmd/jiwa-wasm` with `gzip -9` size `< 2.5 MB` (2,621,440 bytes), and `go test -race -count=1 ./cmd/jiwa-wasm/...` verifies `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `Undo`/`Redo`, and `CompilePlayback` returning resolved `partTimbres` over the WASM JSON bridge.
- `web/src/contracts/` defines and re-exports `TimbrePresetID`, `PartTimbre`, `TimbreShape`, `CustomTimbrePreset`, `PartTimbrePlan`, `PartDTO.timbre`, `ScoreDTO.customTimbres`, `PlaybackPlan.partTimbres`, and commands `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`; `web/src/core-client/deltaCache.ts` preserves `customTimbres` across delta splices.
- `web/src/playback/` wires all 14 mandatory built-in preset IDs (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`), DSP shaping parameters (`brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`), LFO vibrato modulation, multi-vowel formant profiles, hot-swap timbre updates, and timbre-aware audition using built-in Web Audio APIs with zero external network dependencies.
- Dedicated unit test suite exists at `web/src/playback/timbre.test.ts` and `npm --prefix web run typecheck && npm --prefix web run test` pass with zero errors.
- `./scripts/goal-timbre-oracle.sh` passes `check:wasm-build-and-contracts` and `check:web-playback-timbre-dsp` alongside all 6 previously passing checks (`>= 8/12` checks, `BIZWF_ORACLE_METRIC >= 66.67`) with zero regressions and zero edits to forbidden paths.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently passes **6/12** checks in goal `customizable-playback-timbre` (`BIZWF_ORACLE_METRIC = 50.00%`). While the pure-Go core (`pkg/core/score`, `pkg/core/playback`, `pkg/core/musicxml`) now models, compiles, and round-trips all 14 built-in presets, custom presets, and integer shaping parameters, the WASM/TypeScript boundary and Web Audio engine have zero awareness of timbre:
- **TypeScript Contracts (`web/src/contracts/`):** `score.ts`, `commands.ts`, `playback.ts`, and `index.ts` do not define `TimbrePresetID`, `PartTimbre`, `TimbreShape`, `CustomTimbrePreset`, `PartTimbrePlan`, `PartDTO.timbre`, `ScoreDTO.customTimbres`, `PlaybackPlan.partTimbres`, or the `SetPartTimbre` / `SaveCustomTimbre` / `DeleteCustomTimbre` commands.
- **Core Client Delta Cache (`web/src/core-client/deltaCache.ts`):** `ImmutableDeltaScoreCache.applyDelta` rebuilds `ScoreDTO` without copying `prev.customTimbres`, silently wiping custom timbre presets after any normal measure-level delta edit.
- **WASM Bridge Verification (`cmd/jiwa-wasm/`):** `protocol_test.go` has no end-to-end JSON bridge tests verifying `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `Undo`/`Redo`, or `CompilePlayback` returning resolved `partTimbres`, and the WASM gzip budget (`< 2.5 MB`) must be verified after Epics 1–2 additions.
- **Web Audio Playback Engine (`web/src/playback/`):**
  - `SynthFallbackVoiceAdapter` maps only 6 coarse `InstrumentKind` families (`SYNTH_TIMBRES`), ignoring all 14 curated presets, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, and `vowelMorphPct`, and lacks LFO vibrato modulation.
  - `WebAudioPartMixBusAdapter` allocates a static single-vowel 3-band formant bank strictly by `PartRole` (`FORMANT_SPECS`), with no multi-vowel formant morphing (`hum`/`ooh`/`aah`/`eeh`) or live bus update on timbre hot-swap.
  - `HybridSampleVoiceAdapter` routes `vocal` and `piano` directly to raw sample buffers with fixed 15 ms release and zero DSP shaping, ignoring `felt-piano`, `electric-piano`, vocal vowel presets, and slider overrides.
  - `HotSwapReconciler` reconciles sustaining voices without comparing resolved timbre, and `HybridAuditionVoiceAdapter` ignores part timbre.

### Target Outcome & Measurable Exit Criteria
Deliver **typed WASM/TypeScript timbre contracts**, **lossless delta-cache `customTimbres` preservation**, **verified `< 2.5 MB` WASM bridge**, and a **full 14-preset built-in Web Audio DSP timbre engine** (with ADSR, brightness LPF, LFO vibrato, warmth detune, multi-vowel formant morphing, live hot-swap, and timbre-aware audition) — advancing `customizable-playback-timbre` from **6/12 (`50.00%`)** to **>= 8/12 (`>= 66.67%`)** with zero editor or corpus regressions.

- **Measurable Exit Criteria:**
  1. **WASM Bridge & Payload Budget (`cmd/jiwa-wasm`):**
     - `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` succeeds for `./cmd/jiwa-wasm` with `gzip -9` size `< 2.5 MB` (`2,621,440` bytes).
     - `go test -race -count=1 ./cmd/jiwa-wasm/...` verifies `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `Undo`/`Redo`, and `CompilePlayback` returning deterministic `partTimbres` over the JSON bridge.
  2. **TypeScript Wire Contracts & Delta Cache (`web/src/contracts`, `web/src/core-client`):**
     - `web/src/contracts/` defines and re-exports `TimbrePresetID`, `BuiltinTimbrePresetID`, `PartTimbre`, `TimbreShape`, `CustomTimbrePreset`, `PartTimbrePlan`, `PartDTO.timbre`, `ScoreDTO.customTimbres`, `PlaybackPlan.partTimbres`, and commands `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre` matching Go JSON wire tags 1:1.
     - `web/src/core-client/deltaCache.ts` preserves `ScoreDTO.customTimbres` (and `PartDTO.timbre`) across `applyDelta` splices.
  3. **14-Preset Web Audio DSP Timbre Engine (`web/src/playback`):**
     - `web/src/playback/core/timbrePresets.ts` encodes all 14 mandatory built-in presets (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`), their default DSP recipes, and pure parameter mapping functions (`brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`).
     - `SynthFallbackVoiceAdapter` synthesizes each preset with per-voice ADSR envelope (`attackMs`, `releaseMs`), brightness lowpass filter (`brightnessPct`), LFO pitch vibrato (`vibratoDepthCents`, `vibratoRateTenthsHz`), warmth detune/harmonic shaping (`warmthPct`), and multi-vowel vocal formant filtering (`vowelMorphPct`) using only built-in Web Audio APIs with zero external network dependencies and headless CI no-op safety.
     - `WebAudioPartMixBusAdapter` supports multi-vowel formant morphing and live timbre/formant updates on `loadPlan` and `hotSwapPlan`.
     - `HybridSampleVoiceAdapter` honors resolved `PartTimbrePlan` shaping and non-default presets (e.g., `felt-piano`, `electric-piano`, shaped vocal/piano presets) rather than silently bypassing DSP shaping.
     - `HotSwapReconciler` reconciles sustaining voices on timbre changes, and `auditionChord` supports timbre-aware previews while remaining 100% backward-compatible with existing 2-argument callers in `web/src/editor/`.
  4. **Verification Gates:**
     - Dedicated unit test suite at `web/src/playback/timbre.test.ts` exercises all 14 presets, DSP parameter bounds/curves, LFO vibrato node wiring, multi-vowel formant interpolation, hot-swap timbre updates, and timbre-aware audition.
     - `npm --prefix web run typecheck && npm --prefix web run test` pass with zero errors.
     - `./scripts/goal-timbre-oracle.sh` passes `check:wasm-build-and-contracts` and `check:web-playback-timbre-dsp` alongside all 6 previously passing checks (`>= 8/12` checks, `BIZWF_ORACLE_METRIC >= 66.67`).

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Go↔TS Wire Parity (`AGENTS.md`):** TypeScript contracts in `web/src/contracts/` must match `pkg/core/score/timbre.go` and `pkg/core/playback/instrument.go` JSON tags and integer bounds 1:1; Web UI never mutates AST directly.
2. **Zero External Network Dependencies:** All 14 preset recipes, ADSR envelopes, brightness LPF, LFO vibrato, warmth detune, and multi-vowel formant banks run strictly on built-in Web Audio APIs (`AudioContext`, `OscillatorNode`, `BiquadFilterNode`, `GainNode`, `StereoPannerNode`) and degrade cleanly in headless CI without `AudioContext`.
3. **Backward Compatibility Across `web/src/editor/`:** `PlaybackPlan.partTimbres` is optional on legacy fixture plans, and `PlaybackPort.auditionChord` preserves its existing `(pitches, partRole?)` signature with an optional trailing timbre parameter so `web/src/editor/` requires zero edits in Epic 3.
4. **WASM Budget & Protected Paths:** `gzip -9 jiwa-core.wasm < 2.5 MB` (`2,621,440` bytes). Never modify `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires production TypeScript contracts, delta-cache fix, WASM bridge tests, and Web Audio DSP synthesis engine implementation.
- **`fe_needed: false`**: Vertical Epic 3 has zero UI components, CSS, or DOM interactions; the Rehearse/Arrange Timbre panel, sliders, `localStorage` preset persistence, and Playwright E2E checks are scoped to Vertical Epic 4 (`web/src/editor`, `web/e2e`).
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. `PlaybackSession` already owns its transport and two-phase hot-swap state machine; Epic 3 adds pure timbre preset resolution, DSP voice parameters, and timbre-aware hot-swap reconciliation without introducing new transport states or approval lifecycles.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `cmd/jiwa-wasm/protocol.go`, `web/src/contracts/*.ts`, `web/src/core-client/deltaCache.ts`, `web/src/playback/{ports,webAudioPlayer}.ts`, `web/src/playback/core/{mixAndStage,validatedPlan,hotSwap,sessionHelpers}.ts`, `web/src/playback/adapters/{partMixBus,synthFallbackVoice,hybridVoiceRenderer,auditionVoice}.ts`, and `scripts/goal-timbre-oracle.sh` surfaced **six concrete technical traps** that Stage 2 must freeze before implementation:

1. **`ImmutableDeltaScoreCache.applyDelta` Silently Drops `ScoreDTO.customTimbres` (`web/src/core-client/deltaCache.ts:97-104`)**
   - *Empirical finding:* `SetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre` trigger `FullScore` responses over the WASM bridge, which `replace()` caches intact. However, any subsequent measure-level edit (e.g., `PutEvent`) returns a `ScoreDelta`, and `applyDelta()` constructs `nextScore` with only `{ schemaVersion, nextId, metadata, measureMap, parts, spans }`, silently dropping `prev.customTimbres`.
   - *Challenge:* Without explicitly preserving `customTimbres` in `applyDelta()`, any score edit after saving a custom timbre would wipe `score.customTimbres` in the client cache until a full reload.
   - *Required Stage 2 Decision:* Freeze `applyDelta` preservation of `prev.customTimbres` (preserving `undefined` vs non-empty array cleanly) and verify the full `SaveCustomTimbre -> PutEvent -> Undo` sequence in bridge + unit tests.

2. **`HybridSampleVoiceAdapter` Bypasses DSP Shaping on Vocal & Piano Presets (`web/src/playback/adapters/hybridVoiceRenderer.ts:46-140`)**
   - *Empirical finding:* `HybridSampleVoiceAdapter.scheduleNote` only delegates non-`vocal`/non-`piano` instruments to `SynthFallbackVoiceAdapter`. For `vocal` and `piano`, it plays raw `AudioBufferSourceNode -> voiceGain -> dest` with hardcoded `releaseFadeSec = 0.015` and zero brightness LPF, attack envelope, LFO vibrato, warmth detune, or preset-specific character.
   - *Challenge:* In default `hybrid-samples` mode, switching from `grand-piano` to `felt-piano` or `electric-piano`, or moving `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `warmthPct`, or `vowelMorphPct` sliders on a vocal/piano part would produce no audible DSP change unless the hybrid path honors `PartTimbrePlan`.
   - *Required Stage 2 Decision:* Freeze the exact hybrid-vs-synth routing policy: e.g., delegate non-sample-backed presets (`felt-piano`, `electric-piano`, or any preset with active DSP shaping/vibrato) to `SynthFallbackVoiceAdapter`, or insert per-voice ADSR/LPF/LFO shaping on sample voices, ensuring deterministic node cleanup and zero double-stop hazards.

3. **Static Role-Based Formant Bank vs. Multi-Vowel Formant Morphing (`web/src/playback/adapters/partMixBus.ts:116-135`, `core/mixAndStage.ts:57-105`)**
   - *Empirical finding:* `WebAudioPartMixBusAdapter.ensurePartBus` allocates a static 3-band parallel bandpass formant bank *only* when `isVocalRole(role)` is true, using one fixed vowel per SATB role, and never updates formant frequencies when a part's timbre changes or when a non-vocal role selects a vocal preset (`choir-aah`/`ooh`/`eeh`/`hum`).
   - *Challenge:* `choir-hum` (`vowelMorphPct: 0`), `choir-ooh` (`33`), `choir-aah` (`67`), and `choir-eeh` (`100`) require continuous multi-vowel F1/F2/F3 morphing across `[0..100]`, and vocal parts switched to `flute` or `grand-piano` must bypass vocal formants cleanly.
   - *Required Stage 2 Decision:* Freeze the exact 4-vowel formant table (`hum`, `ooh`, `aah`, `eeh`) with piecewise-linear interpolation over `vowelMorphPct ∈ [0..100]`, the formant-routing boundary (bus-level `applyTimbreFormants` with smooth `rampParam` vs per-voice formant bank in `SynthFallbackVoiceAdapter`), and clean routing when a part switches between `vocal` and non-`vocal` timbre families.

4. **Hot-Swap Timbre Reconciliation & Legacy Plan Backward Compatibility (`web/src/playback/core/hotSwap.ts:183-220`, `validatedPlan.ts`)**
   - *Empirical finding:* `HotSwapReconciler.reconcile` matches sustaining voices on `(partId, staffId, voiceSlot, instrument, midiPitch, remainingSec)` — it does not check whether the part's resolved `PartTimbrePlan` (`presetId` or shaping parameters) changed. Meanwhile, existing unit tests construct `PlaybackPlan` fixtures without `partTimbres`.
   - *Challenge:* Changing `grand-piano` -> `electric-piano` or `choir-aah` -> `choir-ooh` mid-playback keeps the same `InstrumentKind`, so `reconcile` would leave the old timbre sustaining instead of crossfading cleanly; conversely, making `partTimbres` strictly required in `planValidation.ts` would break existing playback unit tests.
   - *Required Stage 2 Decision:* Freeze optional `partTimbres?: readonly PartTimbrePlan[]` validation in `planValidation.ts` (strictly validating entries when present, synthesizing role-default fallback when omitted), carry resolved timbre signature into `ScheduledVoiceRecord` / `ScheduledNoteCommand`, and reconcile sustaining voices + bus formants on `hotSwapPlan`.

5. **Backward-Compatible Timbre-Aware Audition (`web/src/contracts/playback.ts:107`, `web/src/editor/adapters/editorShell.ts:457`)**
   - *Empirical finding:* `editorShell.ts` calls `auditionChord(eff.pitches, eff.partRole)` and `editor/__tests__/fakes.ts` implements that exact 2-argument signature.
   - *Challenge:* Epic 3 must support timbre-aware audition (previewing a chord with a part's active `PartTimbrePlan` including preset, ADSR, LPF, vibrato, warmth, and vowel formants) without breaking `web/src/editor/` typecheck or unit tests.
   - *Required Stage 2 Decision:* Freeze the backward-compatible extension `auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void` (plus optional `partId` fallback from active plan if desired) and route `HybridAuditionVoiceAdapter` through the shared DSP timbre voice builder when `timbre` is provided or in synth mode.

6. **Oracle Gate Split Between Epic 3 (`8/12`) and Epic 4 (`12/12`) (`scripts/goal-timbre-oracle.sh`)**
   - *Empirical finding:* `check:web-typecheck-and-unit-tests` (Check 8) checks for *both* `web/src/playback/*timbre*.test.ts` AND `web/src/editor/*timbre*.test.ts`. Because `web/src/editor/*` is intentionally deferred to Epic 4, Check 8 will flip green in Epic 4, while Epic 3 turns `check:wasm-build-and-contracts` (Check 7) and `check:web-playback-timbre-dsp` (Check 9) green (`8/12`, `66.67%`).
   - *Challenge:* Avoid prematurely adding stub editor test files just to game Check 8; keep Epic 3 strictly within its clean architectural boundary while ensuring `npm --prefix web run typecheck && npm --prefix web run test` pass 100% locally.
   - *Required Stage 2 Decision:* Confirm `web/src/playback/timbre.test.ts` covers all DSP, preset, formant, LFO vibrato, hot-swap, and audition behaviors without touching `web/src/editor/`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — WASM Bridge & Payload Size Gate (`cmd/jiwa-wasm`):** `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` succeeds with `gzip -9 < 2,621,440` bytes, and `go test -race -count=1 ./cmd/jiwa-wasm/...` passes timbre command, undo/redo, and `CompilePlayback` bridge tests.
2. **Gate 2 — Web Typecheck & Unit Test Gate (`web/`):** `npm --prefix web run typecheck && npm --prefix web run test` passes with zero errors, including `web/src/playback/timbre.test.ts` and `deltaCache` `customTimbres` preservation tests.
3. **Gate 3 — Frozen Goal Oracle Gate (`./scripts/goal-timbre-oracle.sh`):** Passes `check:wasm-build-and-contracts` and `check:web-playback-timbre-dsp` alongside all 6 previously passing checks (`>= 8/12` checks, `BIZWF_ORACLE_METRIC >= 66.67`) with zero regressions.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`wasm-contracts-playback-timbre` — Vertical Epic 3):**
- WASM bridge verification tests (`SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, `Undo`/`Redo`, `CompilePlayback` `partTimbres`) and `< 2.5 MB` gzip budget check in `cmd/jiwa-wasm/`.
- TypeScript timbre contracts in `web/src/contracts/{score,commands,playback,index}.ts` and `customTimbres` preservation in `web/src/core-client/deltaCache.ts`.
- Complete 14-preset Web Audio DSP timbre engine in `web/src/playback/` (preset catalog & DSP recipes, ADSR envelope, brightness LPF, LFO pitch vibrato, warmth detune, multi-vowel formant morphing, live hot-swap reconciliation, hybrid/synth routing, and timbre-aware audition).
- Comprehensive unit test suite in `web/src/playback/timbre.test.ts` and harness updates in `web/src/playback/__tests__/harness.ts`.

**Explicitly Out of Scope (Deferred to Vertical Epic 4):**
- Web Editor Timbre panel UI, sliders, preset selector, `localStorage` custom preset persistence, and editor tests (`web/src/editor/**`).
- Playwright E2E timbre tests (`web/e2e/**`).
- Any edits to `pkg/core/**` (already frozen in Epics 1–2), `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `wasm-contracts` (`cmd/jiwa-wasm/`, `web/src/contracts/`, `web/src/core-client/deltaCache.ts`): TypeScript timbre DTO/command/plan contracts, `deltaCache.ts` `customTimbres` preservation, and `cmd/jiwa-wasm/protocol_test.go` bridge + WASM gzip budget verification.
2. `web-playback-dsp` (`web/src/playback/`): 14-preset DSP catalog (`timbrePresets.ts`), `ValidatedPlaybackPlan` `partTimbres` support, `SynthFallbackVoiceAdapter` (ADSR, LPF, LFO vibrato, warmth, formants), `WebAudioPartMixBusAdapter` multi-vowel formant morphing, `HybridSampleVoiceAdapter` timbre routing, `HotSwapReconciler` timbre reconciliation, timbre-aware `HybridAuditionVoiceAdapter`, and `web/src/playback/timbre.test.ts`.

---

## Nominated Research Council Experts

`nominated_personas: [wasm-contracts-architect, web-audio-dsp-specialist, playback-session-engineer]`

1. **`wasm-contracts-architect`**: Freezes Go↔TS wire schema parity (`TimbrePresetID`, `PartTimbre`, `TimbreShape`, `CustomTimbrePreset`, `PartTimbrePlan`, `SetPartTimbre`/`SaveCustomTimbre`/`DeleteCustomTimbre`), `ImmutableDeltaScoreCache` `customTimbres` preservation across delta splices, `cmd/jiwa-wasm/protocol_test.go` bridge test coverage, and `< 2.5 MB` gzip WASM budget verification.
2. **`web-audio-dsp-specialist`**: Freezes the 14 curated preset synthesis recipes, mathematical parameter curves (`brightnessPct` -> LPF Hz, `attackMs`/`releaseMs` -> ADSR, `vibratoDepthCents`/`vibratoRateTenthsHz` -> LFO oscillator, `warmthPct` -> detune/harmonic warmth, `vowelMorphPct` -> 4-vowel F1/F2/F3 formant morphing), `HybridSampleVoiceAdapter` vs `SynthFallbackVoiceAdapter` routing, and zero-network-dependency headless safety.
3. **`playback-session-engineer`**: Freezes `ValidatedPlaybackPlan.partTimbres` backward-compatible validation, `HotSwapReconciler` timbre-change reconciliation, live `PartMixBusPort` formant/bus updates without clicks, backward-compatible timbre-aware `PlaybackPort.auditionChord`, and deterministic unit testing in `web/src/playback/timbre.test.ts`.
