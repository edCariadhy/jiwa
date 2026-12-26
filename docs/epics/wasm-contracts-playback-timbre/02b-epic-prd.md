# 02b. Epic PRD — `wasm-contracts-playback-timbre`

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:customizable-playback-timbre`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(WASM bridge tests, TypeScript wire contracts, delta cache fix, and Web Audio DSP timbre engine; Web Editor timbre panel, sliders, local preset storage, and browser E2E checks are scoped to Epic 4)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `wasm-contracts` (`cmd/jiwa-wasm`, `web/src/contracts`, `web/src/core-client`) and `web-playback-dsp` (`web/src/playback`)  
> **Research Council Roster:** Product Manager, Software Architect, WASM Contracts Architect, Web Audio DSP Specialist, Playback Session Engineer

---

## In Three Sentences

Today the Go engine stores and compiles rich instrument sounds per part, yet the browser lacks typed contracts for them and its synthesizer ignores all fourteen curated presets. This third epic wires exact TypeScript contracts, fixes a delta-cache bug that wipes custom presets after note edits, and upgrades the browser audio engine to synthesize every preset and shaping control offline. Synthesis uses built-in browser audio nodes with zero network fetches, while editor sliders and browser tests wait for Epic 4.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Epic** | Vertical Epic 3 of `customizable-playback-timbre` (6/12 to 8/12+ checks, 66.67%+) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false` |
| **Wire Contracts** | Exact Go-to-TypeScript timbre types, three commands, and `deltaCache` fix |
| **WASM Payload** | Verified `< 2.5 MB` gzipped (current baseline `2.05 MB`, ~`568 KB` headroom) |
| **DSP Engine** | All 14 presets, ADSR, brightness LPF, LFO vibrato, warmth, 4-vowel formants |
| **Out of Scope** | `pkg/core/**`, `web/src/editor/**`, `web/e2e/**`, protected files |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

In goal `customizable-playback-timbre`, `jiwa` currently passes **6 of 12** checks (`50.00%`). Epics 1 and 2 completed the Go score schema, playback plan compiler, and MusicXML codec, yet four concrete gaps block browser playback:

1. **Missing TypeScript contracts:** Files in `web/src/contracts/` omit timbre preset types, custom presets, per-part playback plans, and the three timbre commands.
2. **Silent custom-preset loss:** `ImmutableDeltaScoreCache.applyDelta` rebuilds the score snapshot without copying saved custom presets, erasing them after any normal note edit.
3. **Unverified WASM bridge:** `cmd/jiwa-wasm/protocol_test.go` has no bridge tests covering timbre commands, undo/redo, or resolved playback timbre plans.
4. **Coarse browser synthesis:** The Web Audio engine maps only six rough families, lacks pitch vibrato and multi-vowel formant morphing, ignores shaping parameters on sample voices, and leaves old timbres ringing across live hot-swaps.

### Concrete Worked Example (Live Rehearsal Timbre Switch)

1. **Save and assign a custom sound:** Choir director "Budi" saves a custom preset `"Velvet Choir"` based on `choir-aah` and assigns it to Soprano, while setting Piano to `felt-piano` and Bass to `pizzicato-strings`.
2. **Edit a note without losing presets:** Budi fixes a quarter note in bar 2. The delta cache applies the measure patch while preserving `customTimbres` and every part's timbre untouched.
3. **Compile and load the playback plan:** The WASM bridge returns a validated playback plan carrying resolved integer shaping parameters for all four parts.
4. **Hear all fourteen presets offline:** During playback, the browser synthesizer shapes each voice with its own attack/release envelope, brightness filter, warmth detune, pitch vibrato LFO, and vocal vowel formant bank using zero external downloads.
5. **Switch timbres mid-bar seamlessly:** Halfway through a held Soprano note, Budi switches Soprano from `choir-aah` to `flute`. At the next beat boundary, the hot-swap reconciler fades the old vocal voice over 15 ms, bypasses the vocal formant bank, and continues seamlessly with the flute tone.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 3 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Budi")** | Browser playback (via Epic 4 UI) | Hear realistic, distinct part timbres and switch voices smoothly mid-rehearsal | Full 14-preset offline DSP, live vowel morphing, click-free hot-swap |
| **Web & Audio Engineer ("Nadia")** | TypeScript contracts & Vitest | Build Epic 4 timbre controls on locked contracts and tested audio engines | Exact Go-to-TS wire types, preserved cache state, deterministic DSP suite |

### North-Star Measurable Exit Criteria

1. **Verified WASM Bridge & Wire Contracts (`wasm-contracts`):** `jiwa-core.wasm` builds cleanly under `2,621,440` bytes gzipped, `cmd/jiwa-wasm/protocol_test.go` passes timbre bridge tests, `web/src/contracts/` exports 1:1 Go-parity types, and `deltaCache.ts` preserves `customTimbres`.
2. **Complete 14-Preset Offline Web Audio DSP (`web-playback-dsp`):** `web/src/playback/` synthesizes all 14 built-in presets with ADSR, brightness LPF, LFO vibrato, warmth detune, 4-vowel formant morphing, timbre-aware hot-swap, and backward-compatible audition while passing purity and legacy adapter tests.
3. **Frozen Goal Oracle Progress (`./scripts/goal-timbre-oracle.sh`):** Local `npm --prefix web run typecheck && npm --prefix web run test` pass with new `web/src/playback/timbre.test.ts`, and the frozen oracle turns `check:wasm-build-and-contracts` and `check:web-playback-timbre-dsp` green alongside all six prior checks (`>= 8/12`, `BIZWF_ORACLE_METRIC >= 66.67`).

---

## 2. Research Council Decisions (Resolving All 6 Destination Challenges)

Every decision below was verified against `pkg/core/score/timbre*.go`, `pkg/core/playback/instrument.go`, `cmd/jiwa-wasm/protocol.go`, `web/src/contracts/*.ts`, `web/src/core-client/deltaCache.ts`, `web/src/playback/**`, existing Vitest suites, and `scripts/goal-timbre-oracle.sh`.

### Decision 1 (Challenge #1): Go-to-TypeScript Wire Parity & Delta Cache Preservation

- **Canonical TypeScript score and command contracts (`web/src/contracts/`):**
  - Export `BuiltinTimbrePresetID` (literal union of all 14 exact built-in IDs) and `TimbrePresetID` (`BuiltinTimbrePresetID | (string & {})`) in `score.ts`.
  - Export `TimbreShape`, `PartTimbre`, and `CustomTimbrePreset` in `score.ts`, adding optional `timbre?: PartTimbre` to `PartDTO` and optional `customTimbres?: readonly CustomTimbrePreset[]` to `ScoreDTO`.
  - Add `SetPartTimbre` (`timbre: PartTimbre | null`), `SaveCustomTimbre`, and `DeleteCustomTimbre` to `Command` in `commands.ts`, plus optional `timbre?: PartTimbre` on `AddPart`.
  - Export `PartTimbrePlan` (all 12 exact JSON keys) and optional `partTimbres?: readonly PartTimbrePlan[]` on `PlaybackPlan` in `playback.ts`, and re-export every new symbol from `index.ts`.
- **Delta cache preservation (`web/src/core-client/deltaCache.ts`):** In `ImmutableDeltaScoreCache.applyDelta`, propagate `prev.customTimbres` onto `nextScore` only when defined (leaving `undefined` omitted so JSON equality never drifts to `[]`). Keep the existing part-object spread so `part.timbre` survives every measure splice intact.
- **WASM bridge test matrix (`cmd/jiwa-wasm/protocol_test.go`):** Add bridge tests covering `SetPartTimbre` (built-in, custom, and `null` clear), `SaveCustomTimbre`, `DeleteCustomTimbre`, `AddPart` with timbre, `Undo`/`Redo`, `CompilePlayback` returning resolved `partTimbres`, and `SaveCustomTimbre` followed by a single-measure `PutEvent` delta response.

| Wire Symbol | Owning File | Exact JSON Contract |
| :--- | :--- | :--- |
| `TimbreShape` | `contracts/score.ts` | Optional integer overrides for all 7 shaping fields |
| `PartTimbre` | `contracts/score.ts` | `presetId` plus optional `shape` |
| `CustomTimbrePreset` | `contracts/score.ts` | `id`, `name`, `basePresetId`, optional `shape` |
| `PartTimbrePlan` | `contracts/playback.ts` | 12 resolved integer/string keys matching Go `Plan` |
| Timbre Commands | `contracts/commands.ts` | `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre` |

### Decision 2 (Challenge #2 & Purity): Pure 14-Preset DSP Catalog & Parameter Curves

- **Strict purity module (`web/src/playback/core/timbrePresets.ts`):** Keep the catalog and math 100% pure TypeScript (`<= 500` lines, zero browser or Web Audio type names) so `web/src/playback/core/__tests__/purity.test.ts` passes with wide margin. Use a local string union (`"sine" | "triangle" | "sawtooth" | "square"`) for waveform kinds.
- **Exact Go-Core catalog parity:** Mirror all 14 built-in presets, their instrument families, GM programs, and integer defaults verbatim from `pkg/core/score/timbre_catalog.go`, paired with distinct dual-oscillator synthesis recipes.
- **Orthogonal parameter mapping formulas:**
  - **Brightness (`brightnessPct` `0..100`):** Drives lowpass filter cutoff monotonically from `0.25x` to `4.0x` of the preset base cutoff (`baseHz = max(180, freq * lpfMult)`), clamped to `120..18000` Hz, plus gentle resonance tilt (`lpfQ` clamped to `0.5..8.0`).
  - **Envelope (`attackMs` `1..500`, `releaseMs` `10..2000`):** Scales attack and release directly in seconds. Guard short notes by capping `effectiveAttack` at `min(attackSec, max(0.001, durationSec * 0.6))` and floor gain ramps at `0.0001` to prevent time-inversion or zero-gain audio faults.
  - **Vibrato LFO (`vibratoDepthCents` `0..50`, `vibratoRateTenthsHz` `0..100`):** Create an LFO oscillator (`frequency = vibratoRateTenthsHz / 10` Hz) routed through a depth gain (`vibratoDepthCents` cents) into oscillator detune **only** when `cmd.timbre` is defined and both depth and rate exceed zero.
  - **Warmth (`warmthPct` `0..100`):** Scales secondary oscillator detune (`0.4x..1.6x` of `baseDetuneCents`) and harmonic blend (`osc2Level` clamped to `0.05..1.0`) orthogonally to brightness.
- **Legacy `voices.test.ts` invariants preserved:** Keep `SYNTH_TIMBRES` exported with its six instrument keys. When `cmd.timbre` is `undefined`, emit the exact legacy two-oscillator path with zero LFO oscillators and allocate the envelope `GainNode` **last** so `createdGains.at(-1)` always references the voice envelope.

#### Vocal & Keyboard Synthesis Recipes (7)

| Preset ID | Waveforms (Osc1 / Osc2) | Base Detune & Blend | LPF Mult / Q & Sustain |
| :--- | :--- | :--- | :--- |
| `choir-aah` | `sawtooth` / `triangle` | `9 c`, `0.45` | `5.0x` / `1.1`, `0.88` |
| `choir-ooh` | `triangle` / `sine` | `8 c`, `0.50` | `3.6x` / `1.2`, `0.90` |
| `choir-eeh` | `sawtooth` / `sawtooth` | `10 c`, `0.40` | `7.0x` / `1.4`, `0.86` |
| `choir-hum` | `sine` / `triangle` | `5 c`, `0.55` | `2.6x` / `0.9`, `0.92` |
| `grand-piano` | `triangle` / `sawtooth` | `4 c`, `0.35` | `8.0x` / `0.8`, `0.22` |
| `felt-piano` | `sine` / `triangle` | `6 c`, `0.48` | `3.2x` / `0.7`, `0.18` |
| `electric-piano` | `sine` / `triangle` | `7 c`, `0.42` | `6.0x` / `1.3`, `0.30` |

#### Strings, Woodwind, Brass & Organ Synthesis Recipes (7)

| Preset ID | Waveforms (Osc1 / Osc2) | Base Detune & Blend | LPF Mult / Q & Sustain |
| :--- | :--- | :--- | :--- |
| `bowed-strings` | `sawtooth` / `sawtooth` | `14 c`, `0.65` | `6.0x` / `1.0`, `0.90` |
| `pizzicato-strings` | `triangle` / `sawtooth` | `5 c`, `0.35` | `7.0x` / `1.2`, `0.08` |
| `clarinet` | `square` / `triangle` | `4 c`, `0.30` | `4.5x` / `1.1`, `0.85` |
| `flute` | `sine` / `triangle` | `3 c`, `0.25` | `6.5x` / `0.9`, `0.88` |
| `oboe` | `sawtooth` / `square` | `4 c`, `0.38` | `7.5x` / `1.8`, `0.86` |
| `french-horn` | `sawtooth` / `triangle` | `6 c`, `0.45` | `4.2x` / `1.3`, `0.84` |
| `pipe-organ` | `sawtooth` / `square` | `3 c`, `0.55` | `8.5x` / `0.8`, `0.98` |

### Decision 3 (Challenge #2): Hybrid Sample vs. Synth Routing Policy

- **Legacy path (`cmd.timbre === undefined`):** Preserve exact existing behavior in `HybridSampleVoiceAdapter` (raw vocal/piano sample buffers, non-sampled instruments delegated to `SynthFallbackVoiceAdapter`) so all existing tests in `voices.test.ts` stay untouched and green.
- **Timbre-aware path (`cmd.timbre !== undefined`):**
  - Delegate `felt-piano`, `electric-piano`, and all non-sample families (`strings`, `woodwind`, `brass`, `organ`) to `SynthFallbackVoiceAdapter` so every preset and slider change is immediately audible.
  - Shape `grand-piano` and `choir-*` sample voices through a per-voice brightness lowpass filter, ADSR attack/release envelope (`GainNode` created last), and optional LFO vibrato routed to `source.detune` (guarded when `source.detune` is present on the host audio node), falling back cleanly to `SynthFallbackVoiceAdapter` when sample buffers are unavailable.
- **Deterministic node teardown:** Track every created oscillator, buffer source, filter, and gain node per voice; stop sources once via an idempotent guard and disconnect all nodes on `onended` or explicit stop/cancel.

### Decision 4 (Challenge #3): Multi-Vowel Formant Morphing & Live Mix-Bus Updates

- **4-vowel formant continuum (`web/src/playback/core/timbrePresets.ts`):** Define pure piecewise-linear interpolation over `vowelMorphPct` (`0..100`) across four vowel anchors, outputting three parallel bandpass frequencies, Q factors (`5.0`, `7.0`, `9.0`), and relative band gains (`1.0`, `0.7`, `0.45`).

| Vowel Anchor | `vowelMorphPct` | F1 / F2 / F3 (Hz) | Built-In Preset |
| :--- | :---: | :--- | :--- |
| **Hum** | `0` | `280` / `900` / `2200` | `choir-hum` |
| **Ooh** | `33` | `325` / `700` / `2530` | `choir-ooh` |
| **Aah** | `67` | `730` / `1090` / `2440` | `choir-aah` |
| **Eeh** | `100` | `270` / `2290` / `3010` | `choir-eeh` |

- **Click-free bus updates (`PartMixBusPort`, `WebAudioPartMixBusAdapter`):** Add an additive `applyTimbreFormants(partId, timbre, rampSec)` method while keeping `ensurePartBus(partId, role)` backward-compatible.
  - When a part remains vocal and only `vowelMorphPct` changes, smoothly ramp existing bandpass filter frequencies and gains over `rampSec` via `rampParam` with zero node reallocation.
  - When a part switches between vocal and non-vocal timbre families (for example Soprano switched to `flute` or Piano switched to `choir-ooh`), allocate 3 bandpass filters for vocal or 0 for non-vocal while preserving `partMixGain` telemetry and stage coordinates, keeping `loaderAndMixBus.test.ts` 100% green.

### Decision 5 (Challenge #4 & #5): Optional Plan Validation, Hot-Swap Timbre Diffing & Backward-Compatible Audition

- **Backward-compatible `partTimbres` validation (`planValidation.ts`, `validatedPlan.ts`):** Keep `PlaybackPlan.partTimbres` optional so legacy test fixtures without `partTimbres` remain valid (resolving per-part timbre to `undefined`). When `partTimbres` is present, strictly reject missing IDs, duplicate `partId` entries, invalid `instrument`, non-integer numbers, or out-of-range fields (`midiProgram` `1..128` and all seven Go Core shaping ranges).
- **Timbre signature in hot-swap reconciliation (`policies.ts`, `hotSwap.ts`, `sessionHelpers.ts`):**
  - Thread optional `timbre?: PartTimbrePlan` onto `ScheduledNoteCommand` and compute a deterministic pure `timbreSignature` string on `ScheduledVoiceRecord`.
  - Extend `HotSwapReconciler.reconcile` to require `active.timbreSignature === nextSignature` alongside pitch and remaining duration. Any change to `presetId`, `instrument`, `midiProgram`, or any shaping slider triggers a 15 ms fade-out on sustaining voices and applies live mix-bus formant updates on commit.
  - Keep `web/src/playback/core/session.ts` (`492/500` lines today) under the 500-line purity ceiling by placing new timbre bus and signature helpers in `sessionHelpers.ts` and `timbrePresets.ts`.
- **Backward-compatible timbre-aware audition (`ports.ts`, `webAudioPlayer.ts`, `auditionVoice.ts`):**
  - Extend `PlaybackPort.auditionChord` with a trailing optional parameter: `auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void`. All existing 1-argument and 2-argument callers in `web/src/editor/` compile untouched.
  - Carry optional `timbre?: PartTimbrePlan` on `AuditionNoteCommand`. When omitted, `HybridAuditionVoiceAdapter` preserves its exact legacy single-oscillator waveform mapping; when provided, it renders the preview using the preset's waveforms, brightness LPF, ADSR envelope, warmth detune, and optional vibrato LFO.

### Decision 6 (Challenge #6): Test Suite Boundary & Epic 3 vs. Epic 4 Oracle Split

- **Dedicated playback DSP test suite (`web/src/playback/timbre.test.ts`):** Test all 14 built-in presets, inclusive integer bounds, monotonic brightness LPF cutoff, ADSR timing and short-note clamping, vibrato LFO activation and suppression, warmth detune/blend orthogonality, 4-vowel formant anchor interpolation, `HybridSampleVoiceAdapter` routing, `WebAudioPartMixBusAdapter` live vowel morphing and vocal/non-vocal switches, `HotSwapReconciler` 15 ms timbre-change fade-out, timbre-aware `auditionChord`, and headless `null` context no-op safety.
- **Explicit Epic 3 boundary on Oracle Check 8:** `check:web-typecheck-and-unit-tests` (Check 8) requires both `web/src/playback/*timbre*.test.ts` and `web/src/editor/*timbre*.test.ts`. Because `web/src/editor/**` is strictly deferred to Epic 4, Epic 3 never adds stub editor tests to game Check 8; instead Epic 3 proves `npm --prefix web run typecheck && npm --prefix web run test` locally and advances the frozen oracle from 6/12 to **8/12 (`66.67%`)** via Checks 7 and 9.

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `wasm-contracts` | Expose 1:1 Go-parity TypeScript timbre DTOs, commands, and playback plan types |
| **US-2** | **P0** | `wasm-contracts` | Preserve `ScoreDTO.customTimbres` across delta cache splices and verify WASM bridge |
| **US-3** | **P0** | `web-playback-dsp` | Implement pure 14-preset DSP catalog, shaping curves, and 4-vowel formant math |
| **US-4** | **P0** | `web-playback-dsp` | Wire Web Audio voice synthesis, hybrid routing, and click-free formant mix bus |
| **US-5** | **P0** | `web-playback-dsp` | Add timbre-aware hot-swap, backward-compatible audition, and full DSP test suite |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass/fail and defines the black-box contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — TypeScript Wire Contract Parity):** `web/src/contracts/` exports `BuiltinTimbrePresetID` (all 14 exact IDs), `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `PartTimbrePlan` (all 12 exact JSON keys), `PartDTO.timbre?`, `ScoreDTO.customTimbres?`, `PlaybackPlan.partTimbres?`, `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, and `AddPart.timbre?`, all re-exported from `web/src/contracts/index.ts`.
- **AC-2 (US-2 — Delta Cache `customTimbres` & `PartDTO.timbre` Preservation):** `ImmutableDeltaScoreCache.applyDelta` preserves `prev.customTimbres` verbatim when defined (and keeps it omitted when `undefined`) as well as `part.timbre` across measure and staff delta splices, proven by unit tests in `web/src/core-client/__tests__/deltaCache.test.ts`.
- **AC-3 (US-2 — WASM Bridge Tests & `< 2.5 MB` Payload Gate):** `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` for `./cmd/jiwa-wasm` succeeds with `gzip -9` size `< 2,621,440` bytes, and `go test -race -count=1 ./cmd/jiwa-wasm/...` verifies `SetPartTimbre` (preset + `null`), `SaveCustomTimbre`, `DeleteCustomTimbre`, `AddPart` with timbre, `Undo`/`Redo`, `CompilePlayback` returning resolved `partTimbres`, and `SaveCustomTimbre -> PutEvent` delta preservation.
- **AC-4 (US-3 — Pure 14-Preset Catalog, Bounds & Purity Gate):** `web/src/playback/core/timbrePresets.ts` encodes all 14 built-in presets matching Go Core defaults and pure mapping functions for brightness LPF, ADSR envelope, vibrato LFO, warmth detune/blend, and 4-vowel formant interpolation. `web/src/playback/core/__tests__/purity.test.ts` passes with every non-test file under `web/src/playback/core/` at `<= 500` lines (including `session.ts`) and zero forbidden browser/DOM/WebAudio tokens.
- **AC-5 (US-4 — Synth & Hybrid DSP Realization + Legacy Invariants):** `SynthFallbackVoiceAdapter` applies preset waveforms, brightness LPF, attack/release ADSR, warmth detune, and gated LFO vibrato (`vibratoDepthCents > 0 && vibratoRateTenthsHz > 0`) when `cmd.timbre` is present, while preserving legacy 2-oscillator creation and envelope-last (`createdGains.at(-1)`) ordering when `cmd.timbre` is `undefined`. `HybridSampleVoiceAdapter` delegates `felt-piano`, `electric-piano`, and non-sample families to synth, shapes `grand-piano` and `choir-*` samples when `cmd.timbre` is present, and keeps `voices.test.ts` passing unmodified.
- **AC-6 (US-4 — Multi-Vowel Formant Morphing & Mix Bus Invariants):** `WebAudioPartMixBusAdapter` interpolates F1/F2/F3 across `hum` (`0`), `ooh` (`33`), `aah` (`67`), and `eeh` (`100`) using smooth `AudioParam` ramps on `applyTimbreFormants`, allocates 3 bandpass filters for vocal timbres and 0 for non-vocal timbres, preserves `partMixGain` across switches, degrades safely with `null` `AudioContext`, and keeps `loaderAndMixBus.test.ts` passing unmodified.
- **AC-7 (US-5 — Plan Validation & Hot-Swap Timbre Reconciliation):** `ValidatedPlaybackPlan` accepts plans omitting `partTimbres` and strictly rejects duplicate `partId`, invalid `instrument`, non-integer values, or out-of-range bounds when `partTimbres` is present. `HotSwapReconciler` compares canonical `timbreSignature` and emits 15 ms `FadeOutVoice` commands plus live mix-bus formant updates whenever any preset or shaping parameter changes mid-playback.
- **AC-8 (US-5 — Timbre-Aware Audition & Editor Isolation):** `PlaybackPort.auditionChord(pitches, partRole?, timbre?)` previews timbre-shaped chords when `timbre` is provided, retains legacy single-oscillator fallback when omitted, and leaves `web/src/editor/**` completely unmodified with zero typecheck or unit test regressions.
- **AC-9 (US-5 — Dedicated Unit Suite, Typecheck & Headless Safety):** `web/src/playback/timbre.test.ts` exists and verifies all 14 presets, DSP parameter curves, LFO wiring, 4-vowel formant morphing, hybrid routing, hot-swap reconciliation, audition, and headless safety. `npm --prefix web run typecheck && npm --prefix web run test` pass with zero errors and zero external network calls.
- **AC-10 (Goal Oracle & Protected-Path Proof Gate):** Running `./scripts/goal-timbre-oracle.sh` passes `check:wasm-build-and-contracts` (Check 7) and `check:web-playback-timbre-dsp` (Check 9) alongside all six prior checks (`>= 8/12` checks, `BIZWF_ORACLE_METRIC >= 66.67`), with zero edits to `pkg/core/**`, `web/src/editor/**`, `web/e2e/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`wasm-contracts`** | `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/**`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts` | Go-parity TS timbre DTOs and commands, `deltaCache` `customTimbres` fix, WASM bridge & gzip budget tests |
| **`web-playback-dsp`** | `web/src/playback/**` | Pure 14-preset `timbrePresets.ts`, optional `partTimbres` validation, DSP synth/hybrid/mix-bus/audition adapters, hot-swap timbre diffing, `timbre.test.ts` |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `scripts/goal-timbre-oracle.sh` | `>= 8/12` checks (`>= 66.67%`) | Zero regression on all 6 prior checks |
| **WASM Payload** | `gzip -9 jiwa-core.wasm` | `~2.05 MB` (`0 B` Go delta) | `< 2.5 MB` (`2,621,440` bytes) |
| **Core Purity** | `playback/core/__tests__/purity.test.ts` | Zero DOM/WebAudio refs | Every `playback/core/*.ts` `<= 500` LOC |
| **Offline DSP** | External network requests | `0` runtime fetches | Zero CDN or SoundFont downloads |
| **Headless CI** | `AudioContext == null` | Deterministic no-op | Zero uncaught exceptions or leaked nodes |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Use built-in Web Audio synthesis (`OscillatorNode`, `BiquadFilterNode`, `GainNode`, `StereoPannerNode`) combined with existing local vocal/piano sample buffers rather than external SoundFont/SF2 WASM libraries. This guarantees zero external network dependencies, zero WASM binary bloat against the `2.5 MB` ceiling, and continuous control over all seven shaping parameters.
- **Stateless & Reproducible (12-Factor):** All preset resolution, parameter curves, formant interpolation, and hot-swap diffs live in pure, stateless functions under `web/src/playback/core/`. Unbundled runtime assets (`jiwa-core.wasm` and `wasm_exec.js`) continue to rely on build-time content-hash cache-busting (`?v=<sha256>`) to prevent JS/WASM version skew.

### Explicit Out-of-Scope Guardrails (Deferred to Vertical Epic 4)

- Web Editor Timbre panel UI, sliders, preset selector, `localStorage` custom preset persistence, and `web/src/editor/*timbre*.test.ts` (completes Oracle Check 8 and Check 10 in Epic 4).
- Playwright E2E timbre control and persistence tests (`web/e2e/**`, Oracle Checks 11 and 12).
- Any edits to frozen or protected paths: `pkg/core/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
