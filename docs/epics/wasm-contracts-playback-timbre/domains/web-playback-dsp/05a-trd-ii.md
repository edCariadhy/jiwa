# 05a. TRD II — Domain & Essential Complexity Design (`web-playback-dsp`)

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Bounded Domain:** `web-playback-dsp` (Sequential Wave 2 — consumes Wave 1 `wasm-contracts` merged on `main`)  
> **Upstream Human Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `04a-trd-i-c4.md` (`approved_by: goal-charter:customizable-playback-timbre`; `04b-arch-amendment.md` not required) and `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`web-playback-dsp`)  
> **State Diagram:** `state_diagram_needed: false` *(PlaybackSession already owns transport and two-phase hot-swap lifecycles; this domain adds pure timbre value objects, DSP shaping curves, timbre-signature diffing, and click-free formant bus updates without adding new transport states)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `web_playback` at `web/src/playback`, `allowed_imports: ["web_contracts"]`, entity `WebAudioPlayer` at `web/src/playback/webAudioPlayer.ts`; zero duplicate `Rational` or cross-domain ownership drift)  
> **Exclusive Write Scope:** `web/src/playback/**`  
> **Read-Only Dependencies:** Wave 1 `web/src/contracts/**` (`BuiltinTimbrePresetID`, `TimbrePresetID`, `PartTimbrePlan`, `PlaybackPlan.partTimbres?`, `PlaybackPort.auditionChord(..., timbre?)`)  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today the browser playback engine maps only six rough instrument families, ignores all fourteen curated presets and integer shaping controls, and leaves old timbres sustaining across live hot-swaps. This design introduces a pure TypeScript 14-preset synthesis catalog, orthogonal ADSR/brightness/vibrato/warmth/4-vowel formant math, timbre-signature hot-swap reconciliation, and timbre-aware Web Audio voice, mix-bus, and audition adapters. Every synthesis recipe runs offline on built-in Web Audio nodes with zero external network fetches while keeping all existing purity, legacy adapter, and editor tests untouched and green.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Module** | `web/src/playback/core/timbrePresets.ts` (`<= 500` LOC, zero DOM/WebAudio refs) |
| **14-Preset Parity** | Exact 1:1 defaults matching `pkg/core/score/timbre_catalog.go` + 14 recipes |
| **DSP Parameter Math** | Orthogonal brightness LPF, clamped ADSR, gated LFO, warmth detune, 4-vowel formants |
| **Hybrid Routing** | `felt-piano`, `electric-piano`, non-samples -> synth; `grand-piano`/`choir-*` -> shaped sample |
| **Segregated ISP Ports** | `PartMixBusPort` (4 methods) + new `TimbreFormantBusPort` (1 method, `<= 4` ISP) |
| **Legacy Preservation** | `timbre === undefined` preserves exact 2-osc path, envelope-last gain, 1/2-arg audition |
| **State Diagram** | `state_diagram_needed: false` (extends existing `PlaybackSession` reducer cleanly) |

---

## Worked Example (Offline 14-Preset Playback & Live Timbre Hot-Swap)

Follow choir director Budi rehearsing *Abide With Me* offline in the browser:

1. **Validate optional timbre plan:** `ValidatedPlaybackPlan.fromDTO(plan)` validates all 12 keys of each `PartTimbrePlan` once at ingestion, storing immutable `TimbreProfileVO` instances keyed by `partId` (`p_s` -> `choir-aah`, `p_pno` -> `felt-piano`, `p_b` -> `pizzicato-strings`).
2. **Configure mix buses & vocal formants:** On plan load and playback start, `buildBusAndMixEffects` emits `EnsurePartBuses`, `ApplyMix`, `ApplyStageAll`, and `ApplyTimbreFormants`, tuning `p_s`'s 3-band parallel formant bank to `aah` (`730/1090/2440 Hz`) while keeping `0` formant filters on non-vocal parts.
3. **Synthesize voices offline:** `HybridSampleVoiceAdapter` delegates `felt-piano` and `pizzicato-strings` to `SynthFallbackVoiceAdapter` (dual oscillators, brightness LPF, ADSR, warmth detune, gated LFO) and shapes `choir-aah` sample voices through per-voice LPF, ADSR, and guarded `source.detune` LFO vibrato.
4. **Hot-swap Soprano mid-note to `flute`:** At the next beat boundary, `HotSwapReconciler` detects the changed `timbreSignature`, emits a 15 ms `FadeOutVoice` for the sustaining vocal voice, triggers `ApplyTimbreFormants` to remove `p_s`'s 3 vocal bandpass filters while preserving `partMixGain`, and schedules subsequent Soprano notes on `flute`.
5. **Audition a chord with active timbre:** Calling `auditionChord([60, 64, 67], "soprano", fluteTimbre)` renders a dual-oscillator flute preview with LPF, ADSR, warmth, and vibrato LFO, while legacy 2-argument editor callers continue working unchanged.

---

## 1. First-Principles Domain Invariants

Before referencing any Web Audio API node, `web-playback-dsp` is governed by pure mathematical projections and reducer transitions:

```text
Session Transition:   State_t x PlaybackCommand  ->  (State_{t+1}, PlaybackEffect[]) | PlaybackDomainError
Plan Ingestion:       PlaybackPlan               ->  ValidatedPlaybackPlan | PlaybackDomainError("ErrInvalidPlaybackPlan")
DSP Voice Projection: PartTimbrePlan x freqHz x durationSec -> { lpf, adsr, vibrato, warmth, formants }
Hot-Swap Match:       keep(v, ev, nextPlan) <=> sameIdentity(v, ev) && samePitchAndRemaining(v, ev) && v.timbreSignature === nextSig
```

### 1.1 Irreducible Domain Truths

1. **Exact Go-Core Catalog & Integer Bounds Parity (`AC-4`, `AC-7`):**
   - All 14 built-in preset IDs (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`) and their default integer parameters mirror `pkg/core/score/timbre_catalog.go` verbatim.
   - Validation enforces exact inclusive integer bounds: `midiProgram` `1..128`, `brightnessPct` `0..100`, `attackMs` `1..500`, `releaseMs` `10..2000`, `vibratoDepthCents` `0..50`, `vibratoRateTenthsHz` `0..100`, `warmthPct` `0..100`, `vowelMorphPct` `0..100` (`FIX-AC7-02`).
2. **Orthogonal, Bounded, Monotonic DSP Parameter Curves (`AC-4`):**
   - **Brightness (`brightnessPct` `0..100`):** `baseHz = max(180, freqHz * recipe.lpfMult)`; cutoff scales exponentially `baseHz * 2^((brightnessPct - 50) / 25)` (`0.25x` at `0%`, `1.0x` at `50%`, `4.0x` at `100%`), clamped to `[120, 18000]` Hz; `Q = clamp(recipe.lpfQ * (0.85 + 0.3 * brightnessPct / 100), 0.5, 8.0)`.
   - **Envelope (`attackMs`, `releaseMs`):** `attackSec = min(attackMs / 1000, max(0.001, durationSec * 0.6))`; `releaseSec = releaseMs / 1000`; gain ramps never reach `0` (strict floor `0.0001`). Prevents time-inversion on short notes (`FIX-AC4-02`).
   - **Vibrato LFO (`vibratoDepthCents`, `vibratoRateTenthsHz`):** Enabled strictly when `vibratoDepthCents > 0 && vibratoRateTenthsHz > 0`; `rateHz = vibratoRateTenthsHz / 10`, `depthCents = vibratoDepthCents`. Either field at `0` creates **0** LFO nodes (`FIX-AC4-02`, `FIX-AC5-01`).
   - **Warmth (`warmthPct` `0..100`):** `detuneCents = recipe.baseDetuneCents * (0.4 + 1.2 * warmthPct / 100)` (`0.4x..1.6x`) and `osc2Gain = clamp(recipe.osc2Gain * (0.6 + 0.8 * warmthPct / 100), 0.05, 1.0)`. Strictly orthogonal to brightness (`FIX-AC4-02`).
   - **4-Vowel Formant Continuum (`vowelMorphPct` `0..100`):** Clamped to `[0, 100]` and piecewise-linearly interpolated across `hum` (`0`: `280/900/2200`), `ooh` (`33`: `325/700/2530`), `aah` (`67`: `730/1090/2440`), `eeh` (`100`: `270/2290/3010`) with fixed Q `[5.0, 7.0, 9.0]` and relative gains `[1.0, 0.7, 0.45]` (`FIX-AC4-03`).
3. **Backward-Compatible Legacy Paths & Unmodified Test Suites (`AC-5`, `AC-6`, `AC-7`, `AC-8`):**
   - `PlaybackPlan.partTimbres` is optional: omitting it keeps all existing fixtures valid with `timbreForPart(partId) === undefined` (`FIX-AC7-01`).
   - When `cmd.timbre === undefined`, `SynthFallbackVoiceAdapter` executes the exact legacy 2-oscillator path (0 LFOs), `HybridSampleVoiceAdapter` preserves raw sample routing, and `HybridAuditionVoiceAdapter` preserves single-oscillator/sample fallback.
   - **Envelope-last allocation invariant:** Both legacy and timbre-aware voice adapters allocate the voice envelope `GainNode` **last** so `createdGains.at(-1)` always points to the voice envelope (`voices.test.ts` invariant).
   - `PlaybackPort.auditionChord(pitches, partRole?, timbre?)` keeps all 1-arg and 2-arg call sites in `web/src/editor/**` compiling with zero edits (`FIX-AC8-01`, `FIX-AC8-03`).
4. **Timbre-Aware Hot-Swap Reconciliation (`AC-7`):**
   - `HotSwapReconciler.reconcile` compares canonical `timbreSignature` (`undefined === undefined` for legacy plans; full 11-field signature when present). Any change to `presetId`, `basePresetId`, `instrument`, `midiProgram`, or any of the 7 shaping integers emits a 15 ms `FadeOutVoice` and updates mix-bus formants on commit (`FIX-AC7-03`).
5. **Click-Free Mix-Bus Formant Updates & Zero-Leak Teardown (`AC-5`, `AC-6`, `AC-9`):**
   - Vocal-to-vocal morphing reuses the existing 3 bandpass `BiquadFilterNode` instances in place via smooth `rampParam` with **0** new filter allocations (`FIX-AC6-01`).
   - Vocal <-> non-vocal switching dynamically attaches `3` or detaches to `0` bandpass filters while preserving `partMixGain` reference, telemetry gain, and stage coordinates (`FIX-AC6-02`).
   - Every audio source (`OscillatorNode`, `AudioBufferSourceNode`) is stopped at most once via a per-voice idempotent `stopped` guard, and every allocated node is disconnected on `onended` or teardown (`FIX-AC5-04`).
   - Zero external network requests (`fetch` calls = `0`), and `AudioContext === null` degrades cleanly to deterministic no-ops (`AC-9`).
6. **Core Purity & LOC Ceilings (`AC-4`):**
   - Every non-test `.ts` file under `web/src/playback/core/` must stay `<= 500` LOC (including `session.ts` and `timbrePresets.ts`) and contain zero browser, DOM, timer, or Web Audio tokens (`purity.test.ts`).
   - `web/src/playback/webAudioPlayer.ts` stays `<= 500` LOC (`coding-ontology/v1`).

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. `PlaybackSession` already implements the complete transport and two-phase hot-swap state machine; Epic 3 threads immutable timbre data and a single additive `ApplyTimbreFormants` effect without adding new states or transitions.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Current -> Est. LOC | Pure Core Responsibility |
| :--- | :---: | :--- |
| `web/src/playback/core/timbrePresets.ts` | new (~310) | 14-preset catalog, `TimbreProfileVO`, DSP curves, 4-vowel formants, validation |
| `web/src/playback/core/planValidation.ts` | 236 -> ~255 | Delegate optional `partTimbres` validation to `validatePartTimbres` |
| `web/src/playback/core/validatedPlan.ts` | 252 -> ~285 | Store `timbresByPart`, expose `timbreForPart(partId)` & `partTimbreEntries()` |
| `web/src/playback/core/mixAndStage.ts` | 310 -> ~325 | Honor optional `partTimbres` instrument family in `PartProfileResolver` |
| `web/src/playback/core/commands.ts` | 41 -> ~45 | Add optional `timbre?: PartTimbrePlan` to `AuditionChord` command |
| `web/src/playback/core/effects.ts` | 65 -> ~75 | Add `ApplyTimbreFormants` effect union variant |
| `web/src/playback/core/policies.ts` | 289 -> ~300 | Thread `timbre` & `timbreSignature` in `LookaheadWindowPolicy.collectDueNotes` |
| `web/src/playback/core/hotSwap.ts` | 225 -> ~238 | Add `timbreSignature?` to `ScheduledVoiceRecord`; compare in `HotSwapReconciler` |
| `web/src/playback/core/sessionHelpers.ts` | 354 -> ~390 | Emit `ApplyTimbreFormants` in `buildBusAndMixEffects` & `commitSwapAudioPhase`; pass `timbre` in `buildAuditionCommands` |
| `web/src/playback/core/session.ts` | 492 -> ~494 | Forward `cmd.timbre` in `handleAuditionChord` (strictly `<= 500` LOC) |

Every function stays `<= 50` LOC with flat guard clauses (`nesting <= 3`) and zero `purity.test.ts` forbidden tokens (local `export type OscWaveform = "sine" | "triangle" | "sawtooth" | "square"` avoids Web Audio `OscillatorType`).

### 2.2 Pure 14-Preset Catalog & DSP Recipes (`web/src/playback/core/timbrePresets.ts`)

Mirror all 14 Go Core defaults from `pkg/core/score/timbre_catalog.go` paired with their exact synthesis recipes from `02b-epic-prd.md` and `03c-test-fixtures.md`:

| Preset ID | Family / GM | Go Defaults (`bri/atk/rel/vibD/vibR/wrm/vwl`) | Osc1 / Osc2 | Base Detune / Blend | LPF Mult / Q / Sustain |
| :--- | :--- | :---: | :--- | :---: | :---: |
| `choir-aah` | `vocal` / `53` | `58 / 45 / 260 / 12 / 52 / 62 / 67` | `sawtooth` / `triangle` | `9 c` / `0.45` | `5.0x` / `1.1` / `0.88` |
| `choir-ooh` | `vocal` / `54` | `38 / 65 / 320 / 10 / 48 / 78 / 33` | `triangle` / `sine` | `8 c` / `0.50` | `3.6x` / `1.2` / `0.90` |
| `choir-eeh` | `vocal` / `53` | `76 / 35 / 220 / 14 / 55 / 42 / 100` | `sawtooth` / `sawtooth` | `10 c` / `0.40` | `7.0x` / `1.4` / `0.86` |
| `choir-hum` | `vocal` / `53` | `24 / 85 / 340 / 6 / 45 / 86 / 0` | `sine` / `triangle` | `5 c` / `0.55` | `2.6x` / `0.9` / `0.92` |
| `grand-piano` | `piano` / `1` | `68 / 4 / 380 / 0 / 50 / 48 / 0` | `triangle` / `sawtooth` | `4 c` / `0.35` | `8.0x` / `0.8` / `0.22` |
| `felt-piano` | `piano` / `1` | `32 / 18 / 520 / 0 / 50 / 82 / 0` | `sine` / `triangle` | `6 c` / `0.48` | `3.2x` / `0.7` / `0.18` |
| `electric-piano` | `piano` / `5` | `55 / 6 / 420 / 0 / 48 / 66 / 0` | `sine` / `triangle` | `7 c` / `0.42` | `6.0x` / `1.3` / `0.30` |
| `bowed-strings` | `strings` / `49` | `56 / 75 / 360 / 14 / 54 / 72 / 0` | `sawtooth` / `sawtooth` | `14 c` / `0.65` | `6.0x` / `1.0` / `0.90` |
| `pizzicato-strings` | `strings` / `46` | `64 / 3 / 140 / 0 / 50 / 50 / 0` | `triangle` / `sawtooth` | `5 c` / `0.35` | `7.0x` / `1.2` / `0.08` |
| `clarinet` | `woodwind` / `72` | `48 / 22 / 130 / 5 / 48 / 68 / 0` | `square` / `triangle` | `4 c` / `0.30` | `4.5x` / `1.1` / `0.85` |
| `flute` | `woodwind` / `74` | `74 / 28 / 160 / 12 / 52 / 38 / 0` | `sine` / `triangle` | `3 c` / `0.25` | `6.5x` / `0.9` / `0.88` |
| `oboe` | `woodwind` / `69` | `78 / 18 / 120 / 10 / 56 / 36 / 0` | `sawtooth` / `square` | `4 c` / `0.38` | `7.5x` / `1.8` / `0.86` |
| `french-horn` | `brass` / `61` | `46 / 42 / 240 / 4 / 46 / 76 / 0` | `sawtooth` / `triangle` | `6 c` / `0.45` | `4.2x` / `1.3` / `0.84` |
| `pipe-organ` | `organ` / `20` | `72 / 12 / 280 / 0 / 50 / 58 / 0` | `sawtooth` / `square` | `3 c` / `0.55` | `8.5x` / `0.8` / `0.98` |

### 2.3 Detailed Core Algorithms & Edge Cases

- **Sample-Layer Routing Predicate (`shouldUseSampleLayerForTimbre(timbre)`):**
  - Returns `true` strictly when `timbre.basePresetId === "grand-piano"` (and `instrument === "piano"`) or `timbre.basePresetId` is in `{"choir-aah", "choir-ooh", "choir-eeh", "choir-hum"}` (and `instrument === "vocal"`).
  - Returns `false` for `felt-piano`, `electric-piano`, and all non-sample families (`strings`, `woodwind`, `brass`, `organ`), ensuring every non-sample-backed preset delegates cleanly to `SynthFallbackVoiceAdapter`.
- **Recipe Resolution Fallback (`resolveSynthTimbreRecipe(basePresetId, instrument)`):**
  - Looks up `BUILTIN_TIMBRE_RECIPES[basePresetId]`; if unrecognized (e.g., defensive fallback), maps `instrument` (`vocal -> choir-aah`, `piano -> grand-piano`, `strings -> bowed-strings`, `woodwind -> clarinet`, `brass -> french-horn`, `organ -> pipe-organ`).
- **Canonical Timbre Signature (`computeTimbreSignature(timbre)`):**
  - Returns `undefined` when `timbre === undefined`; otherwise formats `` `${t.presetId}|${t.basePresetId}|${t.instrument}|${t.midiProgram}|${t.brightnessPct}|${t.attackMs}|${t.releaseMs}|${t.vibratoDepthCents}|${t.vibratoRateTenthsHz}|${t.warmthPct}|${t.vowelMorphPct}` ``.
- **Strict Optional `partTimbres` Validation (`validatePartTimbres(partTimbres)`):**
  - If `partTimbres === undefined`, returns an empty `ReadonlyMap<string, TimbreProfileVO>()` (legacy fixtures pass untouched).
  - If defined, verifies `Array.isArray(partTimbres)` and validates each entry via `TimbreProfileVO.fromDTO(entry)`, rejecting duplicates (`seenPartIds.has(entry.partId)`), empty `partId`/`presetId`/`basePresetId`, invalid `instrument`, non-integer (`!Number.isInteger`) or out-of-range fields with `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)`.
- **Hot-Swap Reconciliation (`HotSwapReconciler.reconcile`):**
  - For each sustaining voice in `ledger.activeAt(swapSongSec)`, computes `nextSig = computeTimbreSignature(nextPlan.timbreForPart(voice.partId))` and requires `voice.timbreSignature === nextSig` in addition to `(partId, staffId, voiceSlot, instrument, midiPitch, remainingSec <= 0.005)`.
  - Inside `commitSwapAudioPhase` (in `sessionHelpers.ts`), emits `ApplyTimbreFormants` for `swap.nextPlan` alongside `FadeOutVoice` so mix-bus formants always converge on commit without adding lines to `session.ts`.
- **`PartProfileResolver` Integration (`mixAndStage.ts`):**
  - Accepts optional `partTimbres?: readonly PartTimbrePlan[]` on `resolveFromPlan`. When present, seeds each part's `instrument` from its `PartTimbrePlan` so even rest-only parts receive accurate vocal vs non-vocal bus allocation.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All Web Audio API nodes (`AudioContext`, `OscillatorNode`, `AudioBufferSourceNode`, `BiquadFilterNode`, `GainNode`, `StereoPannerNode`) remain strictly isolated under `web/src/playback/adapters/` and `web/src/playback/webAudioPlayer.ts`.

### 3.1 Adapter File Layout & Responsibilities

| Adapter File | Current -> Est. LOC | Timbre-Aware Upgrades & Preserved Invariants |
| :--- | :---: | :--- |
| `adapters/synthFallbackVoice.ts` | 230 -> ~310 | Dual-osc DSP recipes, LPF, ADSR, warmth detune, gated LFO, envelope-last `GainNode` |
| `adapters/hybridVoiceRenderer.ts` | 242 -> ~340 | Delegate `felt-piano`/`electric-piano`/non-samples; shape `grand-piano`/`choir-*` samples; fallback if buffer missing |
| `adapters/partMixBus.ts` | 276 -> ~355 | Implement `TimbreFormantBusPort.applyTimbreFormants`; zero-realloc vocal morphing; dynamic 3<->0 bandpass switch |
| `adapters/auditionVoice.ts` | 147 -> ~250 | Legacy path when `timbre === undefined`; full dual-osc + LPF + ADSR + warmth + LFO (+ vocal formants) when `timbre` set |
| `webAudioPlayer.ts` | 474 -> ~482 | Forward optional `timbre` on `auditionChord`; interpret `ApplyTimbreFormants` via `mixBus.applyTimbreFormants?.(...)` |
| `__tests__/harness.ts` | 355 -> ~375 | Record `appliedTimbreFormants` in fake `mixBus` for deterministic session/player tests |

### 3.2 Critical Adapter Invariants & Teardown Safety

1. **`SynthFallbackVoiceAdapter` (`synthFallbackVoice.ts`):**
   - Keep `SYNTH_TIMBRES` exported with all 6 instrument keys (`voices.test.ts` invariant).
   - **Legacy branch (`cmd.timbre === undefined`):** Exact existing 2-oscillator + LPF + envelope graph (`0` LFOs, `env` created last).
   - **Timbre branch (`cmd.timbre !== undefined`):** Resolve `TimbreProfileVO.fromDTO(cmd.timbre)` (or pure helper) -> `osc1`, `osc2` (detuned by `warmth.detuneCents`), `osc2Gain` (`warmth.osc2Gain`), `filter` (`lowpass`, `lpf.cutoffHz`, `lpf.q`), optional `lfo` + `lfoGain` connected to `osc1.detune` and `osc2.detune` **only** when `vibrato.enabled`, and `env` allocated **last** (`createdGains.at(-1)`).
   - Track `lfo?: OscillatorNode` and `lfoGain?: GainNode` in `ActiveSynthVoice`; stop `osc1`, `osc2`, and `lfo` once under `entry.stopped` guard and disconnect every node in `osc1.onended`.
2. **`HybridSampleVoiceAdapter` (`hybridVoiceRenderer.ts`):**
   - **Legacy branch (`cmd.timbre === undefined`):** Unchanged raw vocal+piano / piano sample path (`voices.test.ts` invariant).
   - **Timbre branch (`cmd.timbre !== undefined`):**
     - If `!shouldUseSampleLayerForTimbre(cmd.timbre)` -> delegate to `this.synthDelegate.scheduleNote(cmd)`.
     - Check primary sample buffer (`vocal` for choir presets, `piano` for `grand-piano`). If missing -> delegate to `this.synthDelegate.scheduleNote(cmd)` (`FIX-AC5-03` missing-buffer fallback).
     - Otherwise build shaped sample layer: `source -> filter (LPF) -> voiceGain (ADSR, created last) -> dest`, plus optional `lfo -> lfoGain -> source.detune` **only** when `vibrato.enabled && "detune" in source && source.detune != null`.
     - Track `sources`, `lfos`, `filters`, `extraGains`, and `gains` on `ActiveSampleVoice`; stop all `sources` and `lfos` at most once via `entry.stopped` guard and disconnect every node on `onended`.
3. **`WebAudioPartMixBusAdapter` (`partMixBus.ts`):**
   - Store typed `formantBands: FormantBandNodes[]` (`{ filter: BiquadFilterNode; gain: GainNode }`) on `PartBusNodes` and `activeFormantCount` / `vowelMorphPct?` on `PartBusTelemetry`.
   - `applyTimbreFormants(partId, timbre, rampSec)`:
     - Headless safety: if `!ctx || ctx.state === "closed"`, update telemetry only and return (`FIX-AC6-03`).
     - If `timbre?.instrument === "vocal"`: compute 3 target bands via `interpolateVowelFormants(timbre.vowelMorphPct)`.
       - If `nodes.formantBands.length === 3`: ramp existing `filter.frequency`, `filter.Q`, and `gain.gain` via `rampParam` (**0** new filter allocations, `FIX-AC6-01`).
       - If `nodes.formantBands.length === 0`: allocate 3 bandpass filters + band gains wired `vocalInput -> bp -> bandGain -> partMixGain`, ramping sends to `vocal=1, piano=0` while preserving `partMixGain` reference & gain (`FIX-AC6-02`).
     - If `timbre !== undefined && timbre.instrument !== "vocal"`:
       - Disconnect and clear `nodes.formantBands` (`0` active bandpass filters), ramping sends to `vocal=0, piano=1` while preserving `partMixGain` reference, telemetry gain, and stage coordinates (`FIX-AC6-02`).
4. **`HybridAuditionVoiceAdapter` (`auditionVoice.ts`):**
   - **Legacy branch (`cmd.timbre === undefined`):** Exact existing behavior (`voices.test.ts` invariant).
   - **Timbre branch (`cmd.timbre !== undefined`):** Synthesize offline per chord pitch using preset dual waveforms, `osc2Gain`, brightness LPF, warmth detune, optional LFO (`vibrato.enabled`), optional 3-band formant bank for vocal timbres, and ADSR envelope `GainNode` (created last). Track all stoppable oscillators and disconnectable nodes in `ActiveAuditionNode` with idempotent `stopped` guard (`FIX-AC8-02`).

---

## 4. SOLID Interface Contracts & API Schemas

Every port in `web/src/playback/ports.ts` is owned by the playback domain (DIP) and strictly obeys ISP (`<= 4` methods per interface):

| Interface (`web/src/playback/ports.ts`) | Method Count | Methods |
| :--- | :---: | :--- |
| **`PartMixBusPort`** *(unchanged)* | **4** (`<= 4`) | `ensurePartBus`, `applyMixTargets`, `applyStageParams`, `dispose` |
| **`TimbreFormantBusPort`** *(new, ISP)* | **1** (`<= 4`) | `applyTimbreFormants(partId, timbre, rampSec)` |
| **`VoiceRendererPort`** *(unchanged)* | **4** (`<= 4`) | `scheduleNote`, `cancelVoicesFrom`, `fadeOutVoice`, `stopAll` |
| **`AuditionVoicePort`** *(unchanged)* | **2** (`<= 4`) | `playChord`, `stopAll` |

### 4.1 Segregated Port & Command Schema Additions

```ts
// web/src/playback/ports.ts (DIP consumer-owned, ISP <= 4 methods)
export interface TimbreFormantBusPort {
  applyTimbreFormants(
    partId: string,
    timbre: PartTimbrePlan | undefined,
    rampSec: number
  ): void;
}

export interface ScheduledNoteCommand {
  // ... existing fields preserved verbatim ...
  readonly timbre?: PartTimbrePlan;
}

export interface AuditionNoteCommand {
  // ... existing fields preserved verbatim ...
  readonly timbre?: PartTimbrePlan;
}
```

```ts
// web/src/playback/core/commands.ts & effects.ts
// Command addition:
| {
    readonly type: "AuditionChord";
    readonly pitches: readonly number[];
    readonly partRole?: PlaybackPartRole;
    readonly timbre?: PartTimbrePlan;
  }

// Effect addition:
| {
    readonly type: "ApplyTimbreFormants";
    readonly updates: ReadonlyArray<{
      readonly partId: string;
      readonly timbre: PartTimbrePlan | undefined;
    }>;
    readonly rampSec: number;
  }
```

- `WebAudioPartMixBusAdapter` implements both `PartMixBusPort` and `TimbreFormantBusPort`.
- `WebAudioPlayerDeps.mixBus` is typed as `PartMixBusPort & Partial<TimbreFormantBusPort>`, preserving 100% backward compatibility for existing test doubles implementing only `PartMixBusPort` while giving `WebAudioPlayer` typed access to `this.mixBus.applyTimbreFormants?.(...)`.

### 4.2 Typed Validation Error Contract (`ErrInvalidPlaybackPlan`)

| Invalid Input (`FIX-AC7-02`) | Thrown Error | Guard Location |
| :--- | :--- | :--- |
| `partTimbres` non-array when defined | `PlaybackDomainError("ErrInvalidPlaybackPlan")` | `validatePartTimbres` |
| Empty `partId`, `presetId`, or `basePresetId` (`V1`, `V3`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` | `TimbreProfileVO.fromDTO` |
| Duplicate `partId` in `partTimbres` (`V2`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` | `validatePartTimbres` |
| Invalid `instrument` (`V4`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` | `TimbreProfileVO.fromDTO` |
| Non-integer or out-of-range `midiProgram` (`1..128`, `V5`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` | `TimbreProfileVO.fromDTO` |
| Non-integer or out-of-range shaping field (`V6`–`V12`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` | `TimbreProfileVO.fromDTO` |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `web-playback-dsp` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Single monorepo; zero new npm packages or external DSP libraries; built-in Web Audio APIs only |
| **III–IV. Config & Backing Services** | Zero secrets, external URLs, or SoundFont CDNs; `globalThis.fetch` calls = `0` in DSP synthesis |
| **VI. Stateless Pure Core** | `timbrePresets.ts`, `planValidation.ts`, `hotSwap.ts`, and `sessionHelpers.ts` are pure stateless functions |
| **IX. Disposability & Cleanup** | Idempotent `stopped` flags, full node `disconnect()` on `onended`/teardown, zero leaked oscillators/timers |
| **X. Dev/Prod & CI Parity** | Deterministic headless `null` `AudioContext` no-op safety matches browser behavior without crashes |
| **XI. Structured Logs & Errors** | Typed `PlaybackDomainError` codes and structured `PlaybackLoggerPort` events; zero raw `console.log` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new and updated core domain type carries cohesive domain methods (zero anemic `0`-method data structs), applying only precondition-gated patterns from `coding-ontology/v1`:

- **Rich Value Object (`TimbreProfileVO`, `ValidatedPlaybackPlan`):**
  - `TimbreProfileVO` wraps a validated `PartTimbrePlan` with immutable behavioral methods: `signature()`, `hasVibrato()`, `usesSampleLayer()`, `recipe()`, `computeBrightnessFilter(freqHz)`, `computeAdsr(durationSec)`, `computeVibrato()`, `computeWarmth()`, `computeVowelFormants()`, and `toDTO()`. Pull precondition met: 12-field integer contract with strict bounds and 5 orthogonal acoustic projections consumed identically across synth, hybrid, mix-bus, audition, and hot-swap paths.
  - `ValidatedPlaybackPlan` adds `timbreForPart(partId)` and `partTimbreEntries()` to expose O(1) validated timbre lookup without re-parsing DTOs.
- **Aggregate Root (`PlaybackSession`):**
  - Governs all playback transitions (`LoadPlan`, `HotSwapPlan`, `AuditionChord(..., timbre?)`) strictly through typed `PlaybackCommand` inputs and `PlaybackEffect` outputs, preventing adapters from mutating session or voice-ledger state directly. Pull precondition met: multi-invariant transport, lookahead, and two-phase hot-swap coordination.
- **Policy / Strategy (`HotSwapReconciler`, `LookaheadWindowPolicy`, `PartProfileResolver`):**
  - Encapsulate pure timbre-signature diffing, lookahead timbre command enrichment, and timbre-informed part profile inference without coupling to Web Audio nodes. Pull precondition met: multiple orthogonal scheduling and reconciliation policies over immutable plans.
- **Factory / Parse-Don't-Validate (`TimbreProfileVO.fromDTO`, `validatePartTimbres`):**
  - Enforce all 12 wire-contract bounds and `partId` uniqueness once at `ValidatedPlaybackPlan.fromDTO`, guaranteeing downstream DSP adapters never encounter `NaN`, non-integer, or out-of-range parameters. Pull precondition met: untrusted JSON DTO boundary crossing WASM -> TypeScript.
- **Segregated Port / Adapter (`TimbreFormantBusPort`, `PartMixBusPort`, `VoiceRendererPort`, `AuditionVoicePort`):**
  - Pure domain owns narrow `<= 4`-method interfaces while Web Audio adapters isolate impure audio-graph wiring, ramping, and idempotent node disposal. Pull precondition met: I/O boundary (browser Web Audio API) with fake test doubles and headless CI no-op mode.
