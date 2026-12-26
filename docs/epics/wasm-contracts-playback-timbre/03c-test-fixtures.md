# 03c. Independent Test Plan & Fixtures — `wasm-contracts-playback-timbre`

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures Author)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:customizable-playback-timbre`)  
> **Allowed Inputs Used:** `02b-epic-prd.md` (human-approved), `04a-trd-i-c4.md` (stub), `AGENTS.md`  
> **Information Asymmetry:** Authored strictly without reading implementation code (`internal/adapters/*`, `src/*`, or any Go/TypeScript source files). All fixtures are derived solely from the approved PRD contract and serve as an independent verification oracle for `SEiT`.

---

## 1. Test Matrix Summary (`AC-1` – `AC-10`)

| AC | User Story | Domain | Focus | Fixture IDs | Primary Mutant-Kill Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `wasm-contracts` | 1:1 Go-parity TS timbre DTOs, commands, 12 keys | `FIX-AC1-01..03` | Kill missing/misspelled preset ID, dropped key, missing `index.ts` re-export |
| **AC-2** | US-2 | `wasm-contracts` | Delta cache `customTimbres` & `part.timbre` preservation | `FIX-AC2-01..04` | Kill silent preset wipe, `undefined -> []` drift, shared-reference mutation |
| **AC-3** | US-2 | `wasm-contracts` | WASM bridge tests & `< 2.5 MB` gzip payload ceiling | `FIX-AC3-01..05` | Kill missing undo/redo, broken delta round-trip, oversized WASM binary |
| **AC-4** | US-3 | `web-playback-dsp` | Pure 14-preset catalog, curves, formants & purity gate | `FIX-AC4-01..04` | Kill non-monotonic LPF, broken short-note clamp, `> 500` LOC / WebAudio leak |
| **AC-5** | US-4 | `web-playback-dsp` | Synth & hybrid routing + legacy envelope-last invariants | `FIX-AC5-01..04` | Kill ungated LFO, shifted `createdGains.at(-1)`, unshaped sample voice, leak |
| **AC-6** | US-4 | `web-playback-dsp` | 4-vowel formant morphing & live mix-bus switching | `FIX-AC6-01..03` | Kill node realloc on morph, stale vocal filters on flute, lost `partMixGain` |
| **AC-7** | US-5 | `web-playback-dsp` | Optional `partTimbres` validation & 15 ms hot-swap diff | `FIX-AC7-01..03` | Kill broken legacy fixture, accepted bad bounds/dupes, stale ringing voice |
| **AC-8** | US-5 | `web-playback-dsp` | Timbre-aware `auditionChord` & editor isolation | `FIX-AC8-01..03` | Kill broken 1/2-arg caller, ignored timbre param, accidental editor edits |
| **AC-9** | US-5 | `web-playback-dsp` | `timbre.test.ts` coverage, typecheck, offline & headless | `FIX-AC9-01..02` | Kill hidden `fetch`/CDN call, crash on `null` AudioContext, missing preset test |
| **AC-10** | All | Both | Frozen goal oracle (`>= 8/12`) & protected paths | `FIX-AC10-01..02` | Kill regression on prior 6 checks, Check 8 gaming, protected-path mutation |

---

## 2. Detailed Fixtures & Verification Oracles (`AC-1` – `AC-10`)

### AC-1 — TypeScript Wire Contract Parity (`wasm-contracts`)

**Required exports from `web/src/contracts/index.ts`:**
`BuiltinTimbrePresetID`, `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `PartTimbrePlan`, plus updated `PartDTO`, `ScoreDTO`, `PlaybackPlan`, `AddPart`, `SetPartTimbre`, `SaveCustomTimbre`, and `DeleteCustomTimbre`.

**`FIX-AC1-01` — All 14 Built-In IDs & 12-Key `PartTimbrePlan` Wire Payload:**
- **Exact `BuiltinTimbrePresetID` union members (14):**
  ```json
  [
    "choir-aah",
    "choir-ooh",
    "choir-eeh",
    "choir-hum",
    "grand-piano",
    "felt-piano",
    "electric-piano",
    "bowed-strings",
    "pizzicato-strings",
    "clarinet",
    "flute",
    "oboe",
    "french-horn",
    "pipe-organ"
  ]
  ```
- **Valid `PartTimbrePlan` payload (all 12 exact JSON keys):**
  ```json
  {
    "partId": "P1",
    "presetId": "custom:velvet-choir",
    "basePresetId": "choir-aah",
    "instrument": "vocal",
    "midiProgram": 53,
    "brightnessPct": 62,
    "attackMs": 45,
    "releaseMs": 280,
    "vibratoDepthCents": 18,
    "vibratoRateTenthsHz": 55,
    "warmthPct": 70,
    "vowelMorphPct": 67
  }
  ```
- **Expected:** Type-checks cleanly against `PartTimbrePlan` and `PlaybackPlan.partTimbres?: readonly PartTimbrePlan[]`. All 12 keys exist with string/integer types and zero optional omissions.

**`FIX-AC1-02` — Timbre Commands & DTO Extensions:**
- **Input payloads:**
  ```json
  [
    {
      "type": "AddPart",
      "name": "Soprano",
      "role": "soprano",
      "timbre": { "presetId": "choir-aah", "shape": { "vowelMorphPct": 67 } }
    },
    {
      "type": "SetPartTimbre",
      "partId": "P1",
      "timbre": { "presetId": "felt-piano", "shape": { "brightnessPct": 35, "warmthPct": 80 } }
    },
    {
      "type": "SetPartTimbre",
      "partId": "P1",
      "timbre": null
    },
    {
      "type": "SaveCustomTimbre",
      "preset": {
        "id": "custom:velvet-choir",
        "name": "Velvet Choir",
        "basePresetId": "choir-aah",
        "shape": { "attackMs": 60, "warmthPct": 75, "vowelMorphPct": 50 }
      }
    },
    {
      "type": "DeleteCustomTimbre",
      "id": "custom:velvet-choir"
    }
  ]
  ```
- **Expected:** Every payload conforms to `Command` from `web/src/contracts/index.ts`. `TimbrePresetID` accepts both any of the 14 literals and arbitrary custom IDs such as `"custom:velvet-choir"` while preserving IDE autocomplete for the 14 literals (`BuiltinTimbrePresetID | (string & {})`). `ScoreDTO` accepts optional `customTimbres?: readonly CustomTimbrePreset[]` and `PartDTO` accepts optional `timbre?: PartTimbre`.

**`FIX-AC1-03` — Negative Contract Mutant Killers (Type-Level):**
- Assigning `timbre: { presetId: "choir-aah" }` where `SetPartTimbre` expects `PartTimbre | null` succeeds; removing `null` from the union fails compilation.
- Omitting any one of the 12 keys from a `PartTimbrePlan` literal fails `tsc --noEmit`.
- Importing any new symbol solely from `web/src/contracts/index.ts` succeeds (kills missing barrel re-export).

**Oracle Command:**
```bash
npm --prefix web run typecheck
```

---

### AC-2 — Delta Cache `customTimbres` & `PartDTO.timbre` Preservation (`wasm-contracts`)

**`FIX-AC2-01` — Single-Measure `PutEvent` Delta Preserves `customTimbres` & `part.timbre`:**
- **Input `prev` ScoreDTO:**
  ```json
  {
    "id": "score-1",
    "customTimbres": [
      {
        "id": "custom:velvet-choir",
        "name": "Velvet Choir",
        "basePresetId": "choir-aah",
        "shape": { "brightnessPct": 55, "warmthPct": 70, "vowelMorphPct": 67 }
      }
    ],
    "parts": [
      {
        "id": "P1",
        "name": "Soprano",
        "timbre": { "presetId": "custom:velvet-choir" },
        "staves": [{ "id": "S1", "measures": [{ "id": "M1", "events": [] }, { "id": "M2", "events": [] }] }]
      },
      {
        "id": "P2",
        "name": "Bass",
        "timbre": { "presetId": "pizzicato-strings", "shape": { "attackMs": 5 } },
        "staves": [{ "id": "S2", "measures": [{ "id": "M1", "events": [] }, { "id": "M2", "events": [] }] }]
      }
    ]
  }
  ```
- **Input delta:** Measure patch replacing `P1/S1/M2` with a quarter note.
- **Expected `nextScore`:**
  - `nextScore.customTimbres` deep-equals `prev.customTimbres` verbatim.
  - `nextScore.parts[0].timbre` deep-equals `{ "presetId": "custom:velvet-choir" }`.
  - `nextScore.parts[1].timbre` deep-equals `{ "presetId": "pizzicato-strings", "shape": { "attackMs": 5 } }`.

**`FIX-AC2-02` — Omitted `customTimbres` Stays Omitted (Mutant Killer for `?? []`):**
- **Input `prev` ScoreDTO:** Same structure as `FIX-AC2-01` but with `customTimbres` absent (`"customTimbres" in prev === false`).
- **Input delta:** Measure patch on `M1`.
- **Expected `nextScore`:** `"customTimbres" in nextScore === false` and `nextScore.customTimbres === undefined`. `JSON.stringify(nextScore)` must NOT contain `"customTimbres":[]`.

**`FIX-AC2-03` — Explicit Empty `customTimbres: []` & Staff-Level Delta Splice:**
- **Input `prev` ScoreDTO:** `customTimbres: []`, `parts[0].timbre: { presetId: "felt-piano" }`.
- **Input delta:** Staff patch replacing `S1`.
- **Expected `nextScore`:** `nextScore.customTimbres` is `[]` (defined empty array, NOT dropped to `undefined`), and `nextScore.parts[0].timbre` remains `{ presetId: "felt-piano" }`.

**`FIX-AC2-04` — Immutability Guard:**
- **Input:** `FIX-AC2-01` applied; assert `nextScore !== prev` while unchanged part `P2` keeps its `timbre` intact and `prev.parts[0].staves[0].measures[1]` is unmodified.

**Oracle Command:**
```bash
npm --prefix web run test -- core-client/__tests__/deltaCache.test.ts
```

---

### AC-3 — WASM Bridge Tests & `< 2.5 MB` Payload Gate (`wasm-contracts`)

**`FIX-AC3-01` — Full Command Lifecycle (`AddPart`, `SaveCustomTimbre`, `SetPartTimbre`, `DeleteCustomTimbre`, `Undo`/`Redo`):**
- **Input sequence:**
  1. `AddPart` with `timbre: { presetId: "grand-piano" }`.
  2. `SaveCustomTimbre` with `id: "custom:warm-horn"`, `name: "Warm Horn"`, `basePresetId: "french-horn"`, `shape: { brightnessPct: 40, warmthPct: 80, vibratoDepthCents: 0 }`.
  3. `SetPartTimbre` setting part to `presetId: "custom:warm-horn"`.
  4. `Undo` -> asserts part timbre reverts to `"grand-piano"`.
  5. `Redo` -> asserts part timbre returns to `"custom:warm-horn"`.
  6. `SetPartTimbre` with `timbre: null` -> clears part timbre cleanly.
  7. `DeleteCustomTimbre` with `id: "custom:warm-horn"` -> removes custom preset from `customTimbres`.
  8. `Undo` -> restores `"custom:warm-horn"` in `customTimbres`.
- **Expected:** Zero bridge errors; every response matches the expected score state deterministically.

**`FIX-AC3-02` — `CompilePlayback` Returns Resolved `partTimbres` with Explicit Zeros:**
- **Input:** Score with `Soprano` set to `choir-aah` (`vowelMorphPct: 0`, `vibratoDepthCents: 0`) and `Piano` set to `felt-piano`.
- **Expected response from `CompilePlayback`:**
  - `plan.partTimbres` contains an entry for every part in exact `parts` order.
  - Every entry includes all 12 JSON keys; explicit zeros (`"vowelMorphPct":0`, `"vibratoDepthCents":0`) are serialized verbatim (never omitted).

**`FIX-AC3-03` — `SaveCustomTimbre -> PutEvent` Delta Response Preservation:**
- **Input sequence:** Execute `SaveCustomTimbre`, then execute a single-measure `PutEvent` edit that returns a delta payload.
- **Expected:** Applying the delta preserves `customTimbres` and the saved custom preset remains intact for subsequent `CompilePlayback` calls.

**`FIX-AC3-04` — Built-In, Custom & `null` `SetPartTimbre` Boundary Cases:**
- Setting a valid built-in preset ID (`"oboe"`, `"pipe-organ"`), a valid saved custom preset ID, and `null` all succeed.
- Setting an unknown/dangling preset ID returns a structured bridge error without corrupting prior state.

**`FIX-AC3-05` — WASM Binary Payload Ceiling (`< 2,621,440` bytes gzipped):**
- **Command & Expected:**
  - `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` exits `0`.
  - `gzip -9 -c /tmp/jiwa-core.wasm | wc -c` is strictly `< 2621440` bytes (baseline ~`2.05 MB`, ~`568 KB` headroom).

**Oracle Command:**
```bash
go test -race -count=1 ./cmd/jiwa-wasm/... && GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-qa.wasm ./cmd/jiwa-wasm && test "$(gzip -9 -c /tmp/jiwa-core-qa.wasm | wc -c)" -lt 2621440 && rm -f /tmp/jiwa-core-qa.wasm
```

---

### AC-4 — Pure 14-Preset Catalog, Bounds & Purity Gate (`web-playback-dsp`)

**`FIX-AC4-01` — Complete 14-Preset Recipe Parity Table:**

| Preset ID | Osc1 / Osc2 | Base Detune (c) | Blend (`osc2Level`) | LPF Mult / Q | Sustain |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `choir-aah` | `sawtooth` / `triangle` | `9` | `0.45` | `5.0x` / `1.1` | `0.88` |
| `choir-ooh` | `triangle` / `sine` | `8` | `0.50` | `3.6x` / `1.2` | `0.90` |
| `choir-eeh` | `sawtooth` / `sawtooth` | `10` | `0.40` | `7.0x` / `1.4` | `0.86` |
| `choir-hum` | `sine` / `triangle` | `5` | `0.55` | `2.6x` / `0.9` | `0.92` |
| `grand-piano` | `triangle` / `sawtooth` | `4` | `0.35` | `8.0x` / `0.8` | `0.22` |
| `felt-piano` | `sine` / `triangle` | `6` | `0.48` | `3.2x` / `0.7` | `0.18` |
| `electric-piano` | `sine` / `triangle` | `7` | `0.42` | `6.0x` / `1.3` | `0.30` |
| `bowed-strings` | `sawtooth` / `sawtooth` | `14` | `0.65` | `6.0x` / `1.0` | `0.90` |
| `pizzicato-strings` | `triangle` / `sawtooth` | `5` | `0.35` | `7.0x` / `1.2` | `0.08` |
| `clarinet` | `square` / `triangle` | `4` | `0.30` | `4.5x` / `1.1` | `0.85` |
| `flute` | `sine` / `triangle` | `3` | `0.25` | `6.5x` / `0.9` | `0.88` |
| `oboe` | `sawtooth` / `square` | `4` | `0.38` | `7.5x` / `1.8` | `0.86` |
| `french-horn` | `sawtooth` / `triangle` | `6` | `0.45` | `4.2x` / `1.3` | `0.84` |
| `pipe-organ` | `sawtooth` / `square` | `3` | `0.55` | `8.5x` / `0.8` | `0.98` |

- **Expected:** All 14 IDs resolve cleanly with exact waveforms, detune, blend, LPF multiplier/Q, and sustain matching Go Core defaults.

**`FIX-AC4-02` — Orthogonal Parameter Curve Boundary Fixture:**
- **Brightness LPF (`brightnessPct` `0..100`):** At `freq = 440` Hz with `lpfMult = 5.0` (`baseHz = 2200`):
  - `0%` -> `0.25 * baseHz = 550` Hz (clamped to `[120, 18000]`).
  - `100%` -> `4.0 * baseHz = 8800` Hz (clamped to `[120, 18000]`).
  - Strictly monotonic across `0 < 25 < 50 < 75 < 100`.
  - Low-frequency floor test: `freq = 20` Hz (`freq * lpfMult < 180`) uses `baseHz = 180`, so cutoff is clamped `>= 120` Hz. High-frequency ceiling test: `freq = 4000` Hz with `lpfMult = 8.5` clamps `<= 18000` Hz. `lpfQ` stays in `[0.5, 8.0]`.
- **Envelope (`attackMs` `1..500`, `releaseMs` `10..2000`):**
  - Long note (`durationSec = 1.0`, `attackMs = 200`): `effectiveAttack = 0.2` s.
  - Short note (`durationSec = 0.05`, `attackMs = 500`): `effectiveAttack = min(0.5, max(0.001, 0.05 * 0.6)) = 0.03` s (kills time-inversion mutant).
  - Gain floor is `0.0001` (never `0`, preventing exponential-ramp faults).
- **Vibrato LFO (`vibratoDepthCents` `0..50`, `vibratoRateTenthsHz` `0..100`):**
  - `(depth=0, rate=55)` -> disabled.
  - `(depth=20, rate=0)` -> disabled.
  - `(depth=20, rate=55)` -> enabled at `frequency = 5.5` Hz, `depth = 20` cents.
- **Warmth (`warmthPct` `0..100`):**
  - `0%` -> `0.4x * baseDetuneCents`; `100%` -> `1.6x * baseDetuneCents`.
  - `osc2Level` clamped to `[0.05, 1.0]`.
  - Changing `warmthPct` does NOT alter brightness cutoff, and changing `brightnessPct` does NOT alter detune (orthogonality mutant killer).

**`FIX-AC4-03` — 4-Vowel Formant Anchor & Interpolation Fixture:**
- **Anchor outputs (band gains `[1.0, 0.7, 0.45]`, Q `[5.0, 7.0, 9.0]`):**
  - `vowelMorphPct = 0` (`choir-hum`): F1=`280`, F2=`900`, F3=`2200` Hz.
  - `vowelMorphPct = 33` (`choir-ooh`): F1=`325`, F2=`700`, F3=`2530` Hz.
  - `vowelMorphPct = 67` (`choir-aah`): F1=`730`, F2=`1090`, F3=`2440` Hz.
  - `vowelMorphPct = 100` (`choir-eeh`): F1=`270`, F2=`2290`, F3=`3010` Hz.
- **Midpoint interpolation check (`vowelMorphPct = 50`, halfway between `33` and `67`):**
  - F1 = `325 + 0.5 * (730 - 325) = 527.5` Hz.
  - F2 = `700 + 0.5 * (1090 - 700) = 895` Hz.
  - F3 = `2530 + 0.5 * (2440 - 2530) = 2485` Hz.
- **Clamping mutant killer:** Input `< 0` clamps to `0` (`hum`); input `> 100` clamps to `100` (`eeh`).

**`FIX-AC4-04` — Core Purity & `<= 500` LOC Ceiling:**
- Every non-test `.ts` file under `web/src/playback/core/` (including `timbrePresets.ts` and `session.ts`) is `<= 500` lines.
- Zero browser/DOM/WebAudio identifiers (`window`, `document`, `AudioContext`, `OscillatorNode`, `BiquadFilterNode`, `GainNode`, `fetch`).

**Oracle Command:**
```bash
npm --prefix web run test -- playback/core/__tests__/purity.test.ts
```

---

### AC-5 — Synth & Hybrid DSP Realization + Legacy Invariants (`web-playback-dsp`)

**`FIX-AC5-01` — `SynthFallbackVoiceAdapter` With `cmd.timbre` Defined:**
- **Input:** Scheduled note for `flute` (`vibratoDepthCents: 12`, `vibratoRateTenthsHz: 50`, `brightnessPct: 80`, `warmthPct: 40`, `attackMs: 30`, `releaseMs: 250`).
- **Expected Web Audio graph:**
  - 2 carrier oscillators using `sine` and `triangle` waveforms.
  - 1 lowpass `BiquadFilterNode` with cutoff matching `FIX-AC4-02`.
  - 1 LFO oscillator (`5.0` Hz) routed via depth gain (`12` cents) into carrier `detune`.
  - Envelope `GainNode` ramps from `0.0001` with `attack = 0.03` s and `release = 0.25` s.
- **LFO suppression mutant killer:** Repeating with `vibratoDepthCents: 0` OR `vibratoRateTenthsHz: 0` creates **0** LFO oscillators (total oscillators = `2`, never `3`).

**`FIX-AC5-02` — Legacy Path Invariant (`cmd.timbre === undefined`):**
- **Input:** Scheduled note with `timbre: undefined` for each of the 6 legacy `SYNTH_TIMBRES` instrument keys.
- **Expected:**
  - Exact legacy 2-oscillator creation (0 LFO oscillators).
  - Envelope `GainNode` is allocated **last**, so `createdGains.at(-1)` references the voice envelope.
  - All existing tests in `voices.test.ts` pass unmodified.

**`FIX-AC5-03` — `HybridSampleVoiceAdapter` Routing Matrix (All 14 Presets):**
- **`cmd.timbre === undefined`:** Preserves exact legacy raw sample buffer behavior for vocal/piano and delegates non-sampled families to synth.
- **`cmd.timbre !== undefined`:**
  - `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ` -> delegated to `SynthFallbackVoiceAdapter`.
  - `grand-piano`, `choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum` -> shaped sample voice with brightness lowpass filter, ADSR envelope (`GainNode` created last), and LFO vibrato routed to `source.detune` when `source.detune` exists and vibrato is enabled.
  - **Missing-buffer fallback mutant killer:** When sample buffers are absent for `grand-piano` or `choir-aah`, cleanly delegates to `SynthFallbackVoiceAdapter` with zero thrown errors.

**`FIX-AC5-04` — Idempotent Teardown Mutant Killer:**
- Stopping a voice twice (e.g., explicit stop followed by `onended`) invokes `source.stop()` at most once and disconnects every created oscillator, buffer source, filter, and gain node cleanly.

**Oracle Command:**
```bash
npm --prefix web run test -- playback/voices.test.ts playback/timbre.test.ts
```

---

### AC-6 — Multi-Vowel Formant Morphing & Mix Bus Invariants (`web-playback-dsp`)

**`FIX-AC6-01` — Live Vocal-to-Vocal Morph (Zero Node Reallocation):**
- **Input:**
  1. `ensurePartBus("P1", "soprano")` + `applyTimbreFormants("P1", choirHumPlan, 0.02)` (`vowelMorphPct: 0`).
  2. Record the 3 bandpass `BiquadFilterNode` references and `partMixGain` reference.
  3. Call `applyTimbreFormants("P1", choirEehPlan, 0.02)` (`vowelMorphPct: 100`).
- **Expected:**
  - Same 3 bandpass filter instances reused (zero new `BiquadFilterNode` allocations).
  - Filter frequencies smoothly ramped toward `270`, `2290`, `3010` Hz via `rampParam` over `0.02` s.
  - `partMixGain` reference unchanged.

**`FIX-AC6-02` — Vocal <-> Non-Vocal Hot-Switch Preserves `partMixGain`:**
- **Input A (Vocal -> Non-Vocal):** Start `P1` on `choir-aah` (3 bandpass filters), then call `applyTimbreFormants("P1", flutePlan, 0.015)`.
  - **Expected:** Vocal formant filters bypassed/removed (`0` active bandpass filters); `partMixGain` telemetry & stage coordinates preserved.
- **Input B (Non-Vocal -> Vocal):** Start `P2` on `grand-piano` (`0` bandpass filters), then call `applyTimbreFormants("P2", choirOohPlan, 0.015)`.
  - **Expected:** `3` bandpass filters allocated tuned to `ooh` (`325`, `700`, `2530` Hz); `partMixGain` preserved.

**`FIX-AC6-03` — Headless `null` `AudioContext` & Legacy Compatibility:**
- Constructing `WebAudioPartMixBusAdapter` with `null` `AudioContext` and calling `ensurePartBus` + `applyTimbreFormants` is a safe no-op with zero thrown exceptions.
- Existing `loaderAndMixBus.test.ts` passes unmodified.

**Oracle Command:**
```bash
npm --prefix web run test -- playback/loaderAndMixBus.test.ts playback/timbre.test.ts
```

---

### AC-7 — Plan Validation & Hot-Swap Timbre Reconciliation (`web-playback-dsp`)

**`FIX-AC7-01` — Legacy Plan Without `partTimbres` Accepted:**
- **Input:** Valid `PlaybackPlan` fixture omitting `partTimbres`.
- **Expected:** `ValidatedPlaybackPlan` accepts the plan; per-part timbre resolves to `undefined`.

**`FIX-AC7-02` — Exhaustive Invalid `partTimbres` Rejection Table (12 Mutant Cases):**

| Case | Mutated Field | Invalid Value | Expected |
| :--- | :--- | :--- | :--- |
| `V1` | `partId` | `""` (empty) | Rejected |
| `V2` | `partId` | Duplicate `"P1"` entries | Rejected |
| `V3` | `presetId` | `""` (empty) | Rejected |
| `V4` | `instrument` | `"laser-harp"` (invalid) | Rejected |
| `V5` | `midiProgram` | `0` or `129` | Rejected |
| `V6` | `brightnessPct` | `-1`, `101`, or `50.5` | Rejected |
| `V7` | `attackMs` | `0` or `501` | Rejected |
| `V8` | `releaseMs` | `9` or `2001` | Rejected |
| `V9` | `vibratoDepthCents` | `-1` or `51` | Rejected |
| `V10` | `vibratoRateTenthsHz` | `-1` or `101` | Rejected |
| `V11` | `warmthPct` | `-1`, `101`, or `NaN` | Rejected |
| `V12` | `vowelMorphPct` | `-1`, `101`, or `66.7` | Rejected |

**`FIX-AC7-03` — `HotSwapReconciler` `timbreSignature` Diff & 15 ms Fade-Out:**
- **Subcase A (Unchanged timbre):** Active voice has `pitch: 60`, `timbreSignature` matching `choir-aah` defaults, remaining duration sufficient. Next plan keeps identical pitch and timbre.
  - **Expected:** Zero `FadeOutVoice` commands emitted (voice sustains seamlessly).
- **Subcase B (Preset swap mid-bar):** Active voice on `choir-aah`, next plan switches part to `flute`.
  - **Expected:** Emits `FadeOutVoice` with `fadeSec = 0.015` (15 ms) and triggers live mix-bus formant update on commit.
- **Subcase C (Single shaping slider change):** Active voice and next plan share `presetId: "choir-aah"`, only `brightnessPct` changes `50 -> 75` (or `vowelMorphPct` `67 -> 33`, or `midiProgram` changes).
  - **Expected:** `timbreSignature` differs; emits 15 ms `FadeOutVoice` and updates mix-bus formants on commit.

**Oracle Command:**
```bash
npm --prefix web run test -- playback/timbre.test.ts
```

---

### AC-8 — Timbre-Aware Audition & Editor Isolation (`web-playback-dsp`)

**`FIX-AC8-01` — Legacy 1-Arg & 2-Arg `auditionChord` Calls:**
- **Input:** `player.auditionChord([60, 64, 67])` and `player.auditionChord([60, 64, 67], "soprano")`.
- **Expected:** Both compile and execute cleanly using legacy single-oscillator waveform mapping with zero LFOs and zero LPF timbre shaping.

**`FIX-AC8-02` — Timbre-Aware 3-Arg `auditionChord` Call:**
- **Input:** `player.auditionChord([60, 64, 67], "soprano", fluteTimbrePlan)` (with `vibratoDepthCents: 15`, `vibratoRateTenthsHz: 50`).
- **Expected:** Preview renders each chord pitch using `flute` dual waveforms, brightness LPF, ADSR envelope, warmth detune, and vibrato LFO. Repeating with `vibratoDepthCents: 0` suppresses LFO creation.

**`FIX-AC8-03` — Zero `web/src/editor/**` Diff Guard:**
- **Command & Expected:** `git diff --name-only -- web/src/editor/` produces empty output.

**Oracle Command:**
```bash
test -z "$(git diff --name-only -- web/src/editor/)" && npm --prefix web run typecheck && npm --prefix web run test -- playback/timbre.test.ts
```

---

### AC-9 — Dedicated Unit Suite, Typecheck & Headless Safety (`web-playback-dsp`)

**`FIX-AC9-01` — `web/src/playback/timbre.test.ts` Required Assertions:**
- File exists at `web/src/playback/timbre.test.ts` and tests:
  1. All 14 built-in presets resolve and match expected recipes/bounds.
  2. Inclusive integer boundary checks for all 7 shaping fields and `midiProgram`.
  3. Monotonic brightness LPF cutoff and warmth orthogonality.
  4. ADSR attack/release timing and short-note clamp.
  5. Vibrato LFO activation (both `> 0`) and suppression (either `=== 0`).
  6. 4-vowel formant anchor values, midpoint interpolation, and clamping.
  7. `HybridSampleVoiceAdapter` routing (synth-delegated vs shaped sample vs missing-buffer fallback).
  8. `WebAudioPartMixBusAdapter` live vowel morphing (no realloc) and vocal <-> non-vocal switch (`partMixGain` preserved).
  9. `HotSwapReconciler` 15 ms fade-out on timbre signature change.
  10. Backward-compatible 1/2-arg and timbre-aware 3-arg `auditionChord`.
  11. Headless `null` `AudioContext` no-op safety.

**`FIX-AC9-02` — Zero External Network Calls:**
- Spying on `globalThis.fetch` during the entire `timbre.test.ts` suite asserts `0` calls made (100% offline DSP synthesis).

**Oracle Command:**
```bash
test -f web/src/playback/timbre.test.ts && npm --prefix web run typecheck && npm --prefix web run test
```

---

### AC-10 — Frozen Goal Oracle & Protected-Path Proof Gate (Both Domains)

**`FIX-AC10-01` — Frozen Oracle Advancement (`6/12` -> `>= 8/12`):**
- Running `./scripts/goal-timbre-oracle.sh` passes:
  - `check:wasm-build-and-contracts` (Check 7)
  - `check:web-playback-timbre-dsp` (Check 9)
  - All 6 prior checks from Epics 1 & 2 (zero regressions)
  - `BIZWF_ORACLE_METRIC >= 66.67` (`>= 8/12`).
- **Explicit Epic 3 vs. Epic 4 Scope Boundary:** Check 8 (`check:web-typecheck-and-unit-tests`) requires both `web/src/playback/*timbre*.test.ts` AND `web/src/editor/*timbre*.test.ts`. Because `web/src/editor/**` is deferred to Epic 4, Epic 3 must NOT add stub editor tests to game Check 8.

**`FIX-AC10-02` — Protected Paths Zero-Diff Gate:**
- None of the following paths may appear in `git diff --name-only` (relative to branch base):
  - `pkg/core/**`
  - `web/src/editor/**`
  - `web/e2e/**`
  - `scripts/goal-timbre-oracle.sh`
  - `scripts/goal-verify.sh`
  - `testdata/corpus/**`
  - `docs/ontology.cue`
  - `.bizwf/goals/**`
  - `.github/workflows/**`
  - `Makefile`
  - `go.mod`
  - `go.sum`

**Oracle Command:**
```bash
./scripts/goal-timbre-oracle.sh && test -z "$(git diff --name-only -- pkg/core web/src/editor web/e2e scripts/goal-timbre-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
```

---

## 3. SEiT Execution Runbook (Single-Pass Verification)

```bash
# 1. Go WASM bridge tests + gzip payload ceiling (< 2.5 MB)
go test -race -count=1 ./cmd/jiwa-wasm/...
GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-qa.wasm ./cmd/jiwa-wasm \
  && test "$(gzip -9 -c /tmp/jiwa-core-qa.wasm | wc -c)" -lt 2621440 \
  && rm -f /tmp/jiwa-core-qa.wasm

# 2. TypeScript typecheck + full Vitest suite (including deltaCache, purity, voices, loaderAndMixBus, timbre)
npm --prefix web run typecheck && npm --prefix web run test

# 3. Frozen goal oracle (expect >= 8/12, BIZWF_ORACLE_METRIC >= 66.67)
./scripts/goal-timbre-oracle.sh

# 4. Protected-path isolation check (expect empty output)
git diff --name-only -- pkg/core web/src/editor web/e2e scripts/goal-timbre-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum
```
