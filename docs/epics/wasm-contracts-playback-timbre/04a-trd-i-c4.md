# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`wasm-contracts-playback-timbre`)

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: goal-charter:customizable-playback-timbre`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [wasm-contracts, web-playback-dsp]`  
> **Execution Waves:** `domain_waves: [wasm-contracts:1, web-playback-dsp:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today the Go engine stores and compiles rich instrument sounds for every part, yet the browser lacks typed contracts for them and its synthesizer ignores all fourteen curated presets. This architecture delivers exact TypeScript wire contracts and a delta-cache preservation fix in Wave 1, followed by a complete offline browser synthesizer and click-free formant mix bus in Wave 2. All audio shaping runs on built-in browser audio nodes with zero network fetches, while editor sliders and browser end-to-end tests stay deferred to Epic 4.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Ordered waves: `wasm-contracts` (Wave 1) then `web-playback-dsp` (Wave 2) |
| **Ontology Delta** | Zero changes — frozen `docs/ontology.cue` passes cleanly (173 files, 0 diagnostics) |
| **Wire & Cache Contract** | Exact Go-to-TypeScript timbre types, three commands, and `customTimbres` cache fix |
| **WASM Payload Ceiling** | Unmodified Go bridge compiled under `2.5 MB` gzipped (`~2.05 MB` baseline) |
| **Offline DSP Engine** | All 14 presets, ADSR, brightness filter, vibrato LFO, warmth, 4-vowel formants |
| **Amendment (`04b`)** | None required — full Option B, purity, cache-busting, and boundary compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow how choir director "Budi" and web engineer "Nadia" move a custom instrument choice from Go through the WASM bridge into offline browser synthesis before editor sliders arrive in Epic 4:

1. **Save and assign a custom sound:** Budi saves custom preset `"Velvet Choir"` based on `choir-aah` and assigns it to Soprano, while setting Piano to `felt-piano` and Bass to `pizzicato-strings`.
2. **Edit a note without losing custom presets:** Budi fixes a quarter note in bar 2. The delta cache splices the single-measure update while keeping `customTimbres` and every part's timbre intact.
3. **Compile and validate the playback plan:** Nadia invokes `compilePlayback` over the WASM bridge, receiving a typed playback plan whose `partTimbres` entries pass strict integer range validation.
4. **Synthesize all fourteen presets offline:** During playback, the browser audio engine renders each voice with its own attack and release envelope, brightness lowpass filter, warmth detune, pitch vibrato LFO, and 4-vowel formant bank using zero external downloads.
5. **Hot-swap timbres mid-bar seamlessly:** Halfway through a held Soprano note, Budi switches Soprano from `choir-aah` to `flute`. At the next beat boundary, the hot-swap reconciler fades the old vocal voice over 15 ms, bypasses the vocal formant bank, and continues seamlessly with the flute tone.

### Non-Negotiable Architectural Invariants

- **Strict Option B and wire parity:** TypeScript contracts mirror Go JSON tags and integer bounds verbatim, and the browser never mutates the musical AST directly. Every score edit dispatches typed commands across the WASM JSON bridge.
- **Zero external network dependencies:** All 14 preset recipes, ADSR envelopes, brightness filters, vibrato LFOs, warmth detune, and 4-vowel formant filters run exclusively on built-in Web Audio APIs plus existing local sample buffers. Headless CI with a `null` audio context degrades cleanly to deterministic no-ops.
- **Pure playback core and LOC ceilings:** Every non-test file under `web/src/playback/core/` must remain at or under 500 lines and contain zero browser, DOM, timer, or Web Audio type tokens. Because `session.ts` sits at 492 lines today, new timbre catalog, curve, signature, and bus helpers live in `timbrePresets.ts` and `sessionHelpers.ts`.
- **Backward compatibility for Epic 4 isolation:** Legacy playback plans without `partTimbres` stay valid, and `auditionChord` preserves its existing two-argument call sites by adding only an optional trailing timbre parameter. Zero files under `web/src/editor/**` may be touched in Epic 3.
- **Protected and frozen paths:** Never modify `pkg/core/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 3, `jiwa` bridges the frozen pure-Go musical core into the TypeScript client and offline Web Audio synthesizer, locking the typed contracts that Epic 4's editor controls will consume.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Director ("Budi")** | End User | Hears all 14 offline presets, vowel morphing, and 15 ms hot-swap |
| **Web & Audio Engineer ("Nadia")** | Primary Operator | Verifies WASM budget, typed contracts, Vitest DSP suite, and oracle |
| **Browser Web Audio & Samples** | Runtime Host | Executes built-in audio nodes and local buffers with zero CDN fetches |
| **Pure Go Core (`pkg/core/**`)** | Frozen Upstream | Compiles unmodified into `jiwa-core.wasm` as single source of truth |
| **Web Editor & E2E (Epic 4)** | Deferred Scope | Untouched in Epic 3; consumes locked contracts and optional audition timbre |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes across **two sequentially ordered bounded domains** (`domains: [wasm-contracts, web-playback-dsp]`, `domain_waves: [wasm-contracts:1, web-playback-dsp:2]`) aligned with the dependency graph in `docs/ontology.cue`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** `PlaybackSession` already owns transport and two-phase hot-swap state transitions; Epic 3 adds pure timbre contracts, DSP synthesis parameters, and timbre-signature reconciliation without introducing new cross-domain lifecycle states, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Ordered Wave 1 -> Wave 2)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`wasm-contracts` (Wave 1)** | `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/**`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts` | Frozen `pkg/core/**`, `cmd/jiwa-wasm/protocol.go` | `web/src/playback/**`, `web/src/editor/**`, `pkg/core/**`, frozen paths |
| **`web-playback-dsp` (Wave 2)** | `web/src/playback/**` | Wave 1 `web/src/contracts/**` merged on `main` | `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, frozen paths |

### Architectural Rationale for Ordered Waves (`wasm-contracts:1` -> `web-playback-dsp:2`)

1. **Compile-time contract dependency (`docs/ontology.cue`):** `web_playback` explicitly declares `allowed_imports: ["web_contracts"]`. Wave 2 cannot typecheck or test `PartTimbrePlan`, `BuiltinTimbrePresetID`, `PlaybackPlan.partTimbres`, or `PlaybackPort.auditionChord(..., timbre?)` until Wave 1 merges those exported types onto `main`.
2. **Zero merge-conflict surface:** Keeping `web/src/contracts/**` and `web/src/core-client/**` strictly in Wave 1 and `web/src/playback/**` strictly in Wave 2 guarantees clean, disjoint pull requests with independent verification gates.
3. **Zero Go production churn:** `cmd/jiwa-wasm/protocol.go` already delegates command decoding to `score.UnmarshalCommand` and plan encoding to `playback.MarshalPlan`. Wave 1 adds deterministic bridge tests without changing production Go code, preserving the `~2.05 MB` gzipped WASM footprint with ~`568 KB` of headroom under the `2.5 MB` ceiling.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Verified Compliant)

`docs/ontology.cue` is protected by the goal charter and already models every TypeScript domain touched by Epic 3 (`web_contracts`, `web_core_client`, and `web_playback`) with exact allowed imports. Running `bizwf ontology check --json` reports `status: "ok"` across 173 checked files with zero diagnostics.

| Ontology Layer | Status | Verification Against Existing `docs/ontology.cue` |
| :--- | :---: | :--- |
| **Web Domains** | Unchanged | `web_contracts` imports none; `web_core_client` and `web_playback` import `web_contracts` |
| **Go Domains** | Unchanged | `pkg/core/**` stays read-only; bridge tests live in `cmd/jiwa-wasm/` |
| **Entities** | Unchanged | `WasmScoreCoreClient` and `WebAudioPlayer` stay in their canonical paths |
| **Invariants & Actions** | Unchanged | Zero Go AST mutations added; all rational-beat and purity checks hold |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** All 14 preset defaults, synthesis recipes, brightness/ADSR/LFO/warmth curves, 4-vowel formant interpolation, and `timbreSignature` computation live in pure TypeScript under `web/src/playback/core/timbrePresets.ts`. Impure Web Audio node construction stays isolated inside `web/src/playback/adapters/`.
- **Parse-don't-validate at boundaries:** `validatePlaybackPlanDTO` parses and validates optional `partTimbres` entries once at `ValidatedPlaybackPlan.fromDTO`, exposing O(1) lookup via `timbreForPart(partId)` so downstream schedulers and adapters never re-validate bounds.
- **LOC and cognitive complexity ceilings:** Keep every pure core file at or under 500 lines and functions at or under 50 lines with flat guard clauses (`nesting <= 3`). Keep `session.ts` (currently 492 lines) under 500 lines by placing new timbre helpers in `sessionHelpers.ts` and `timbrePresets.ts`, and keep `webAudioPlayer.ts` (currently 474 lines) under 500 lines.
- **Pragmatic ISP on `PartMixBusPort`:** Adding an optional `applyTimbreFormants?` method keeps existing `PartMixBusPort` test fakes backward-compatible while avoiding speculative single-method port proliferation (four behavioral methods plus `dispose()`).

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `wasm-contracts` (`cmd/jiwa-wasm`, `web/src/contracts`, `web/src/core-client`)

#### Canonical TypeScript Wire Contracts (`web/src/contracts/`)

Every new TypeScript symbol mirrors `pkg/core/score/timbre.go`, `pkg/core/score/command_timbre.go`, and `pkg/core/playback/instrument.go` 1:1 and is re-exported from `web/src/contracts/index.ts`:

```ts
// web/src/contracts/score.ts
export type BuiltinTimbrePresetID =
  | "choir-aah" | "choir-ooh" | "choir-eeh" | "choir-hum"
  | "grand-piano" | "felt-piano" | "electric-piano"
  | "bowed-strings" | "pizzicato-strings"
  | "clarinet" | "flute" | "oboe"
  | "french-horn" | "pipe-organ";

export type TimbrePresetID = BuiltinTimbrePresetID | (string & {});

export interface TimbreShape {
  readonly brightnessPct?: number;
  readonly attackMs?: number;
  readonly releaseMs?: number;
  readonly vibratoDepthCents?: number;
  readonly vibratoRateTenthsHz?: number;
  readonly warmthPct?: number;
  readonly vowelMorphPct?: number;
}

export interface PartTimbre {
  readonly presetId: TimbrePresetID;
  readonly shape?: TimbreShape;
}

export interface CustomTimbrePreset {
  readonly id: string;
  readonly name: string;
  readonly basePresetId: TimbrePresetID;
  readonly shape?: TimbreShape;
}
```

| File | Contract Additions & Parity Rules |
| :--- | :--- |
| **`contracts/score.ts`** | Add `timbre?: PartTimbre` on `PartDTO` and `customTimbres?: readonly CustomTimbrePreset[]` on `ScoreDTO` |
| **`contracts/commands.ts`** | Add `SetPartTimbre` (`timbre: PartTimbre or null`), `SaveCustomTimbre`, `DeleteCustomTimbre`, and `AddPart.timbre?` |
| **`contracts/playback.ts`** | Export 12-key `PartTimbrePlan`, add `partTimbres?: readonly PartTimbrePlan[]` on `PlaybackPlan`, extend `auditionChord` |
| **`contracts/index.ts`** | Re-export all new timbre types alongside existing contracts |

The 12 exact JSON keys on `PartTimbrePlan` in `web/src/contracts/playback.ts` match Go's `playback.PartTimbrePlan` verbatim: `partId`, `presetId`, `basePresetId`, `instrument`, `midiProgram`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, and `vowelMorphPct`.

#### Delta Cache Preservation & WASM Bridge Verification

- **`ImmutableDeltaScoreCache.applyDelta` (`web/src/core-client/deltaCache.ts`):** Spread `prev.customTimbres` onto `nextScore` only when `prev.customTimbres !== undefined` so defined custom presets survive measure and staff delta splices verbatim while absent arrays remain `undefined` (never drifting to `[]`). Keep the existing part object spread so `part.timbre` survives untouched.
- **Delta cache unit tests (`web/src/core-client/__tests__/deltaCache.test.ts`):** Verify that `applyDelta` retains both `ScoreDTO.customTimbres` and `PartDTO.timbre` across measure edits and measure reorder splices, and leaves `customTimbres` omitted when absent on `prev`.
- **WASM bridge matrix (`cmd/jiwa-wasm/protocol_test.go`):** Test `SetPartTimbre` (built-in, custom, and `null` clear), `SaveCustomTimbre`, `DeleteCustomTimbre`, `AddPart` with timbre, `Undo`/`Redo` symmetry, `CompilePlayback` returning resolved `partTimbres`, and `SaveCustomTimbre` followed by a single-measure `PutEvent` delta response.

---

### 5.2 Wave 2 Domain: `web-playback-dsp` (`web/src/playback/**`)

#### Pure 14-Preset DSP Catalog & Parameter Curves (`web/src/playback/core/timbrePresets.ts`)

Keep `timbrePresets.ts` strictly pure TypeScript (under 500 lines, zero Web Audio or DOM types) using a local `OscWaveform` union (`"sine" | "triangle" | "sawtooth" | "square"`). Mirror all 14 built-in presets from `pkg/core/score/timbre_catalog.go` alongside their distinct dual-oscillator synthesis recipes and pure orthogonal curve functions:

| Pure Function | Deterministic Mapping Formula & Guardrails |
| :--- | :--- |
| **`computeBrightnessFilter`** | Scales `max(180, freqHz * lpfMult)` by `0.25x..4.0x` over `0..100`, clamped to `120..18000` Hz; `Q` clamped `0.5..8.0` |
| **`computeAdsrTimings`** | Converts ms to seconds; caps `effectiveAttack` at `min(attackSec, max(0.001, durationSec * 0.6))`; floor `0.0001` |
| **`computeVibratoParams`** | Enabled strictly when `vibratoDepthCents > 0` and `vibratoRateTenthsHz > 0`; `rateHz = vibratoRateTenthsHz / 10` |
| **`computeWarmthDetune`** | Scales `baseDetuneCents` by `0.4x..1.6x` and harmonic blend `osc2Gain` in `0.05..1.0` orthogonally to brightness |
| **`interpolateVowelFormants`** | Piecewise-linear F1/F2/F3 over `hum` (`0`), `ooh` (`33`), `aah` (`67`), `eeh` (`100`) with Q `5/7/9` and gains `1.0/0.7/0.45` |
| **`computeTimbreSignature`** | Canonical string over `presetId`, `instrument`, `midiProgram`, and all 7 integer shaping fields for O(1) hot-swap diffs |

#### Vocal Formant Anchors (4-Vowel Continuum)

| Vowel Anchor | `vowelMorphPct` | F1 / F2 / F3 (Hz) | Built-In Preset |
| :--- | :---: | :--- | :--- |
| **Hum** | `0` | `280` / `900` / `2200` | `choir-hum` |
| **Ooh** | `33` | `325` / `700` / `2530` | `choir-ooh` |
| **Aah** | `67` | `730` / `1090` / `2440` | `choir-aah` |
| **Eeh** | `100` | `270` / `2290` / `3010` | `choir-eeh` |

#### Optional Plan Validation, Session Effects & Hot-Swap Diffing

- **Optional `partTimbres` validation (`planValidation.ts`, `validatedPlan.ts`):** Accept plans omitting `partTimbres` so legacy fixtures remain valid (returning `undefined` from `timbreForPart(partId)`). When `partTimbres` is present, strictly reject empty IDs, duplicate `partId`, invalid `instrument`, non-integer fields, or out-of-range values (`midiProgram` `1..128` and all seven Go Core bounds).
- **Voice command & ledger threading (`ports.ts`, `policies.ts`, `hotSwap.ts`):** Add optional `timbre?: PartTimbrePlan` to `ScheduledNoteCommand` and `AuditionNoteCommand`, and optional `timbreSignature?: string` to `ScheduledVoiceRecord`. Extend `HotSwapReconciler.reconcile` to require `voice.timbreSignature === nextSignature` alongside pitch and remaining duration, emitting 15 ms `FadeOutVoice` commands whenever any preset or slider changes mid-playback.
- **Live mix-bus effect (`effects.ts`, `sessionHelpers.ts`, `session.ts`, `webAudioPlayer.ts`):** Add an `ApplyTimbreFormants` effect emitted inside `buildBusAndMixEffects` on plan load, playback start, and hot-swap so `session.ts` stays at or under 495 lines. Forward optional `timbre?: PartTimbrePlan` through `AuditionChord` commands cleanly without altering existing two-argument callers.

#### Web Audio Adapters & Legacy Test Invariants

| Adapter File | Timbre-Aware Behavior & Preserved Legacy Invariants |
| :--- | :--- |
| **`synthFallbackVoice.ts`** | Keep `SYNTH_TIMBRES` exported; legacy `timbre === undefined` uses exact 2-osc path; allocate envelope `GainNode` last |
| **`hybridVoiceRenderer.ts`** | Legacy `timbre === undefined` unchanged; delegate `felt-piano`, `electric-piano`, and non-sample families; shape `grand-piano` and `choir-*` |
| **`partMixBus.ts`** | Add optional `applyTimbreFormants(partId, timbre, rampSec)`; ramp vocal formants smoothly; switch 3 vs 0 bandpass filters cleanly |
| **`auditionVoice.ts`** | Legacy `timbre === undefined` unchanged; when `timbre` provided, synthesize with preset waveforms, LPF, ADSR, warmth, and LFO |

- **Deterministic voice teardown:** Every adapter tracks all allocated oscillators, buffer sources, filters, and gains per voice, stops audio sources at most once via an idempotent guard, and disconnects every node on `onended`, `cancelVoicesFrom`, `fadeOutVoice`, or `stopAll`.
- **Sample vibrato guard:** When shaping sample voices in `HybridSampleVoiceAdapter`, route LFO vibrato to `source.detune` only when `source.detune` is present on the host `AudioBufferSourceNode`, ensuring mock and browser compatibility.

---

## 6. Performance, Size & Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Frozen Timbre Oracle** | `>= 8/12` checks (`>= 66.67%`) | 0 regressions on all 6 prior checks | `AC-10` |
| **WASM Gzipped Payload** | `~2.05 MB` (`0 B` Go delta) | `< 2.5 MB` (`2,621,440` bytes) | `AC-3` |
| **Playback Core Purity** | 0 DOM/WebAudio refs | Every `playback/core/*.ts` `<= 500` LOC | `AC-4` |
| **Offline Audio Guarantee** | 0 external network fetches | Zero CDN or SoundFont requests | `AC-9` |
| **Headless CI Safety** | `AudioContext === null` no-op | Zero uncaught errors or leaks | `AC-6`, `AC-9` |

### Ordered Verification Sequence (Wave 1 -> Wave 2 -> Integration Gate)

1. **Wave 1 Gate (`wasm-contracts`, `AC-1`–`AC-3`):** Run `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` (asserting `gzip -9 < 2,621,440` bytes), `go test -race -count=1 ./cmd/jiwa-wasm/...`, and `npm --prefix web run typecheck && npm --prefix web run test` verifying `deltaCache.test.ts` and all contract exports.
2. **Wave 2 Gate (`web-playback-dsp`, `AC-4`–`AC-9`):** Run `npm --prefix web run typecheck && npm --prefix web run test` verifying `web/src/playback/timbre.test.ts` alongside unmodified `purity.test.ts`, `voices.test.ts`, `loaderAndMixBus.test.ts`, and `web/src/editor/**` unit suites.
3. **Final Epic Integration & Frozen Oracle Gate (Stage 7, `AC-10`):** Run `go test -race -count=1 ./...`, `bizwf ontology check --json` (`status: "ok"`, 0 diagnostics), and `./scripts/goal-timbre-oracle.sh`, confirming `check:wasm-build-and-contracts` (Check 7) and `check:web-playback-timbre-dsp` (Check 9) pass alongside all six prior checks (`>= 8/12`, `BIZWF_ORACLE_METRIC >= 66.67`). Check 8 (`check:web-typecheck-and-unit-tests`) remains cleanly deferred to Epic 4 because it requires `web/src/editor/*timbre*.test.ts`.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `wasm-contracts-playback-timbre` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new Go or npm dependencies; built-in Web Audio APIs only |
| **Config & Backing Services (III, IV)** | Zero runtime secrets, external servers, or SoundFont CDNs; relative local assets only |
| **Build/Release Parity (V, X)** | Build-time `?v=<sha256>` cache-busting prevents JS-to-WASM skew; native and WASM share Go core |
| **Stateless Pure Core (VI)** | Preset catalog, DSP curves, formant interpolation, and hot-swap diffs are pure stateless functions |
| **Diagnostics & Agentic Tools (XI, 12-Factor)** | Deterministic `partId`, `timbreSignature`, typed `PlaybackDomainError`, and headless-safe no-ops |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Unmodified in Epic 3; compiled unmodified into WASM under `2.5 MB` gzipped |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; typed commands cross WASM bridge; editor untouched |
| **1.3 Delegated Engraving & Asset Hashing** | **PASS** | Zero engraver or *notasi angka* coupling; `?v=<sha256>` WASM asset contract preserved |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/wasm-contracts-playback-timbre/` with paired Excalidraw scenes |
| **3. Deterministic Verification Gates** | **PASS** | `go test -race`, Vitest purity/adapter/DSP suites, `typecheck`, ontology check, oracle `>= 8/12` |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two ordered waves** with strictly disjoint write paths:

1. **Wave 1 — `domains/wasm-contracts/` (`cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/**`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts`):**
   - Export `BuiltinTimbrePresetID` (all 14 IDs), `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `PartDTO.timbre?`, and `ScoreDTO.customTimbres?` in `web/src/contracts/score.ts`.
   - Add `SetPartTimbre` (`timbre: PartTimbre | null`), `SaveCustomTimbre`, `DeleteCustomTimbre`, and `AddPart.timbre?` in `web/src/contracts/commands.ts`.
   - Export 12-key `PartTimbrePlan`, add `PlaybackPlan.partTimbres?`, and extend `PlaybackPort.auditionChord(pitches, partRole?, timbre?)` in `web/src/contracts/playback.ts`, re-exporting all new symbols from `web/src/contracts/index.ts`.
   - Fix `ImmutableDeltaScoreCache.applyDelta` in `web/src/core-client/deltaCache.ts` to preserve `prev.customTimbres` when defined (omitting when `undefined`) and prove retention in `web/src/core-client/__tests__/deltaCache.test.ts`.
   - Add bridge tests in `cmd/jiwa-wasm/protocol_test.go` covering all three timbre commands, `AddPart` with timbre, `Undo`/`Redo`, `CompilePlayback` `partTimbres`, and `SaveCustomTimbre -> PutEvent` delta responses, plus verify `GOOS=js GOARCH=wasm` gzip size `< 2,621,440` bytes.
2. **Wave 2 — `domains/web-playback-dsp/` (`web/src/playback/**`, begins after Wave 1 merges onto `main`):**
   - Author pure `web/src/playback/core/timbrePresets.ts` (`<= 500` LOC, zero browser/WebAudio tokens) encoding all 14 built-in presets, orthogonal LPF/ADSR/LFO/warmth curves, 4-vowel formant interpolation, `computeTimbreSignature`, and `PartTimbrePlan` validation.
   - Extend `planValidation.ts` and `validatedPlan.ts` for optional strict `partTimbres` validation and `timbreForPart(partId)` lookup.
   - Thread optional `timbre` and `timbreSignature` through `ports.ts`, `commands.ts`, `effects.ts`, `policies.ts`, `hotSwap.ts`, `sessionHelpers.ts`, `session.ts` (staying `<= 500` LOC), and `webAudioPlayer.ts` (staying `<= 500` LOC), triggering 15 ms `FadeOutVoice` and live `ApplyTimbreFormants` updates on timbre changes.
   - Upgrade `SynthFallbackVoiceAdapter`, `HybridSampleVoiceAdapter`, `WebAudioPartMixBusAdapter` (`applyTimbreFormants`), and `HybridAuditionVoiceAdapter` while preserving legacy `voices.test.ts` (`createdGains.at(-1)` envelope-last, 2-oscillator legacy path) and `loaderAndMixBus.test.ts` invariants.
   - Author `web/src/playback/timbre.test.ts` and update `web/src/playback/__tests__/harness.ts`, keeping `web/src/editor/**` completely unmodified.
