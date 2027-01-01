# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`musical-dynamic-gain-and-headroom`)

> **Epic:** `musical-dynamic-gain-and-headroom` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 1 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [playback-dsp]`  
> **Execution Waves:** `domain_waves: [playback-dsp:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, frozen `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

Playback volume today feels flat across soft and loud passages because note gain scales linearly, filter brightness stays static, and the master bus compresses moderate chords early. This architecture places one shared exponential loudness and brightness curve in the pure playback core, adds hairpin filter sweeps to live and offline renderers, and replaces the master compressor with headroom trim feeding a peak limiter. Rehearsal swells keep wide natural contrast without pumping, while upcoming pluggable sound engines inherit identical gain staging with zero extra setup.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single Wave 1 domain (`playback-dsp`) inside `web/src/playback/` |
| **Ontology & Purity Lock** | Zero edits to `docs/ontology.cue`; pure core files stay `<= 500` LOC |
| **Shared Expression Math** | Exponential gain (`>= 17 dB` `pp` to `ff`) and brightness (`1.45x` `ff` over `p`) |
| **Master Headroom Stage** | `0.42` (`-7.5 dB`) trim feeding `-2 dB` / `12:1` safety peak limiter |
| **Zero-Edit Inheritance** | Studio sampler and natural stems inherit curve via `computeLinearGain` |
| **Goal Oracle Exit** | Lift soundbanks oracle from `1/8` (`12.50%`) to `>= 2/8` (`>= 25.00%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Sari and singer Budi through a four-part hymn opening at pianissimo (velocity `38`) and swelling over one bar to fortissimo (velocity `116`):

1. **Pure core maps soft entry:** `velocityToMusicalGain` converts velocity `38` into gain `0.1052`, while `velocityToBrightnessScale` yields `0.720`. The soft opening sounds hushed and warm rather than thin or harsh.
2. **Live voices sweep gain and brightness:** Across the one-second hairpin to velocity `116`, both the hybrid timbre voice and synth fallback voice ramp gain to `0.7553` (`+17.13 dB`) and ramp low-pass cutoff upward by `1.45x` from piano to fortissimo.
3. **Master bus preserves ensemble swell:** All four vocal part buses and concert-hall reverb return sum ahead of the `0.42` headroom trim gain. Typical ensemble crescendos remain below the `-2 dB` safety limiter threshold with zero compression pumping.
4. **Climax peaks stay clip-free:** When a full choir attacks an accented chord (`127`), the fast `3 ms` safety limiter (`12:1` ratio) catches overshoot cleanly before output reaches the audio destination.
5. **Offline practice stems match live dynamics:** Budi exports a local WAV practice stem. `PureStemExporter` applies the same exponential gain curve and updates its one-pole filter cutoff every `32` samples across the hairpin, delivering matching loudness and harmonic bloom offline.

### Non-Negotiable Architectural Invariants

- **Single pure-math source of truth:** Place `velocityToMusicalGain` and `velocityToBrightnessScale` inside `web/src/playback/core/studioExpression.ts` using literal `export function` declarations with zero browser or Web Audio references.
- **Core purity ceiling:** Keep every non-test file in `web/src/playback/core/` at or below `500` lines with zero forbidden runtime tokens so `purity.test.ts` stays green.
- **Envelope-last node allocation:** Keep the voice envelope `GainNode` allocated last in both live voice adapters so existing test assertions inspecting `createdGains.at(-1)` stay unbroken.
- **Complete master teardown and headless safety:** Connect dry parts and hall reverb ahead of the `0.42` trim node, degrade gracefully when `createDynamicsCompressor` is absent, and disconnect both master nodes idempotently during `dispose()`.
- **Locked boundaries and bundle budgets:** Leave `web/src/editor/domain/ports.ts` untouched at `15` exported interfaces, keep the entry bundle at or below `160 KB` raw (`60 KB` gzipped), and never modify any Charter Forbidden or Protected path.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1 of `pluggable-acoustic-soundbanks-and-dynamic-loudness`, `jiwa` upgrades its client-side playback DSP subsystem so live rehearsal audio, offline WAV stems, and Epics 2–5 pluggable sound engines all share calibrated loudness and headroom.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Director ("Sari")** | End User | Auditions expressive dynamics and hairpins during live browser rehearsals |
| **Singer Practicing ("Budi")** | End User | Exports offline PCM16 WAV practice stems matching live dynamics |
| **Sound Engine Builder ("Raka")** | Future Consumer | Builds Epics 2–5 CC0 and SoundFont adapters on shared math |
| **Go WASM Core (`pkg/core`)** | Frozen Upstream | Supplies immutable playback plans with canonical velocities (`26` to `127`) |
| **Browser Web Audio API** | Browser Host | Executes native gain, biquad filter, compressor, and convolver nodes |
| **Offline PCM16 WAV Export** | Local File Output | Deterministic stereo WAV normalized to `0.92` peak with intra-stem contrast |
| **Verification & Oracle Harness** | Quality Gate | Runs Go core tests, TypeScript, Vitest, Vite budgets, and oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domain

This epic executes as **one cohesive Wave 1 bounded domain** (`domains: [playback-dsp]`, `domain_waves: [playback-dsp:1]`) inside the `web_playback` ontology domain.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission:** Both `state_diagram_needed: false` and single-domain ownership (`playback-dsp`) apply here. Per the Dual-File Excalidraw contract, `04a-state-handoff.excalidraw` is intentionally omitted because velocity-to-gain scaling is stateless pure math and the headroom chain is a fixed two-node topology with zero cross-domain lifecycle.

### Bounded Domain Ownership Matrix (Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`playback-dsp` (Wave 1)** | `studioExpression.ts`, `stemExporter.ts`, `partMixBus.ts`, `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`, plus 3 unit test files | `web/src/contracts/playback.ts`, `web/src/playback/ports.ts`, `studioSampleVoice.ts`, `naturalStemRenderer.ts`, `timbrePresets.ts`, `purity.test.ts` | `pkg/core/**`, `web/public/audio/**`, `web/src/editor/domain/ports.ts`, `web/src/playback/adapters/auditionVoice.ts`, `docs/ontology.cue`, `scripts/goal-*.sh`, `go.mod`, `Makefile` |

### Rationale for Single-Wave Execution

1. **Atomic test compatibility:** Enabling velocity brightness scaling in the synth fallback adapter immediately changes the expected velocity-`90` flute cutoff in `timbre.test.ts`, so production code and test updates must land together.
2. **Cohesive oracle verification:** The frozen oracle check `check:musical-dynamic-gain-and-headroom` verifies all five playback files simultaneously, making a single atomic Wave 1 merge the cleanest path.
3. **Zero cross-domain contract churn:** No shared DTOs, editor ports, or public playback interfaces change in Epic 1, avoiding multi-wave merge sequencing overhead.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Full Boundary Conformance

`docs/ontology.cue` is a Charter Protected Path and currently passes `bizwf ontology check` across `215` checked files with `0` diagnostics. Every modified file already lives inside the declared `web_playback` domain and imports exclusively from `web_contracts` or sibling playback modules, requiring **zero edits** to `docs/ontology.cue`.

| Ontology Domain | Declared `allowed_imports` | Epic 1 Structural Delta |
| :--- | :--- | :--- |
| **`web_playback`** | `["web_contracts"]` | Modifies 5 existing files and 3 existing unit test suites |
| **`web_contracts`** | `[]` | Untouched — zero DTO or port contract changes |
| **`web_editor`, `web_engraver`, `web_core_client`** | `["web_contracts"]` | Untouched — editor `ports.ts` stays locked at `15` interfaces |
| **`pkg/core/*` (8 Go domains)** | Pure Go stdlib DAG | Untouched — certified by full Go race suite |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** Pure curve formulas and offline PCM synthesis stay inside `web/src/playback/core/` with zero browser globals, while Web Audio node graphs stay strictly inside `web/src/playback/adapters/`.
- **LOC budgets and non-blocking craft note:** `studioExpression.ts` grows from `316` to roughly `335` lines and `stemExporter.ts` grows from `442` to roughly `455` lines, both comfortably below the `500`-line purity gate. Pre-existing `partMixBus.ts` sits at `573` lines (`~595` lines after adding the headroom node and disposal); per `coding-ontology/v1`, keep Epic 1 strictly scoped without hijacking the diff for unrelated bus decomposition, and track bus extraction as a non-blocking follow-up.
- **Flat guard clauses and zero premature abstractions:** Use small cohesive pure helpers with flat early returns (`nesting <= 3`, `params <= 4`) and zero new interfaces or external DSP dependencies.

---

## 5. Frozen Module & DSP Contracts

### 5.1 Pure Dynamic Curve & Brightness Math (`web/src/playback/core/studioExpression.ts`)

Both helpers must be declared with literal `export function` syntax so the frozen oracle contract and all downstream adapters resolve them directly.

| Exported Contract | Exact Formula & Edge Guarantees |
| :--- | :--- |
| **`velocityToMusicalGain(velocity, maxGain = 0.9)`** | Returns `0.001` for non-finite or `<= 0` velocity; else `clamp((0.03 + 0.97 * norm * norm) * maxGain, 0.001, 1)` where `norm = Math.min(1, velocity / 127)` |
| **`velocityToBrightnessScale(velocity)`** | Returns `0.45 + 0.8 * Math.pow(normalizeVelocity(velocity), 0.9)`; yields `0.45` at `<= 0` or `NaN`, `1.25` at `>= 127` |
| **`StudioExpressionProfile.computeLinearGain(v)`** | Delegates directly to `velocityToMusicalGain(v, 0.9)` with zero duplicated math |

#### Calibrated Output Targets (`maxGain = 0.9`)

| Marking (MIDI) | Musical Gain | Level (dBFS) | Brightness Scale |
| :--- | :---: | :---: | :---: |
| `ppp` (`26`) | `0.0636` | `-23.93` | `0.642` |
| `pp` (`38`) | `0.1052` | `-19.56` | `0.720` |
| `p` (`54`) | `0.1848` | `-14.66` | `0.821` |
| `mf` (`86`) | `0.4273` | `-7.39` | `1.013` |
| `ff` (`116`) | `0.7553` | `-2.44` | `1.187` |
| `sfz` (`127`) | `0.9000` | `-0.92` | `1.250` |

- **Verified contrast spans:** `p` to `ff` equals `12.23 dB` (hard floor `>= 12 dB`), `pp` to `ff` equals `17.13 dB` (hard floor `>= 17 dB`), and `ppp` to `sfz` equals `23.02 dB`. Brightness rises `1.447x` from `p` to `ff` (hard floor `> 1.4x`).
- **Automatic zero-edit downstream inheritance:** `StudioSampleVoiceAdapter` and `NaturalStudioStemExporter` both invoke `profile.computeLinearGain(...)`, so both upgrade automatically without modifying `studioSampleVoice.ts` or `naturalStemRenderer.ts`.

### 5.2 Master Headroom Trim & Transparent Safety Limiter (`web/src/playback/adapters/partMixBus.ts`)

Replace the `-12 dB` (`4:1`) compressor inside `ensureMasterBus(ctx)` with a two-stage headroom and peak-safety chain tracked by `masterOut` and a new private field `masterLimiter: DynamicsCompressorNode | null`.

| Stage or Behavior | Frozen Contract |
| :--- | :--- |
| **Headroom trim stage (`masterOut`)** | Create `GainNode` set to `0.42` (`-7.535 dB`) at `ctx.currentTime`; both dry part buses and hall reverb return connect here |
| **Safety peak limiter (`masterLimiter`)** | When `ctx.createDynamicsCompressor` exists, wire `headroomTrim -> limiter -> ctx.destination` with `threshold = -2`, `knee = 4`, `ratio = 12`, `attack = 0.003`, `release = 0.08` |
| **Headless fallback** | When `ctx.createDynamicsCompressor` is absent, wire `headroomTrim -> ctx.destination` and set `masterLimiter = null` |
| **Idempotent `dispose()`** | Disconnect `masterOut` and `masterLimiter` in separate `try/catch` blocks, then clear `masterOut`, `masterLimiter`, and `masterCtx` |

- **Zero legacy compressor leftovers:** Remove all `-12 dB`, `knee = 12`, and `ratio = 4` master compressor settings completely so the frozen oracle check and unit tests observe only the headroom trim and safety limiter.

### 5.3 Live Voice Adapters & Envelope-Last Invariant (`hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`)

| Adapter Method | Gain Contract | Brightness & Hairpin LPF Contract |
| :--- | :--- | :--- |
| **`HybridSampleVoiceAdapter.scheduleNote`** | `velocityToMusicalGain(v, 0.9)` for start and end | Keep filter-free legacy graph unchanged (zero extra biquads) |
| **`HybridSampleVoiceAdapter.scheduleTimbreNote`** | `velocityToMusicalGain(v, 0.9)` for start and end | Multiply `lpfParams.cutoffHz` by `velocityToBrightnessScale`, clamp `[200, 18000]` Hz, ramp when delta `> 1` and `noteEnd > start` |
| **`SynthFallbackVoiceAdapter.scheduleNote`** | `velocityToMusicalGain(v, 0.85)` for start and end | Apply identical `[200, 18000]` Hz brightness scale and guarded hairpin ramp to both timbre and legacy paths |

- **Hairpin ramp guard:** Schedule `filter.frequency.linearRampToValueAtTime(endCutoff, noteEnd)` strictly when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`. Skip the ramp on flat velocity or zero-duration notes.
- **Envelope-last invariant:** Both adapters must continue allocating the voice envelope `GainNode` last per note (after `osc2Gain` and optional `lfoGain`) so `createdGains.at(-1)` assertions remain valid.

### 5.4 Offline Stem Exporter Parity (`web/src/playback/core/stemExporter.ts`)

| Function | Frozen Contract |
| :--- | :--- |
| **`computeAdsrGain`** | Route `startPeak` and `endPeak` through `velocityToMusicalGain(v, 0.85)` |
| **`synthesizeNoteIntoBuffer` bounds** | Clamp `Math.min(note.brightness.cutoffHz * velocityToBrightnessScale(v), note.stage.lpfHz)` into `[30, 0.45 * sr]` for `startCutoffHz` and `endCutoffHz` |
| **Block hairpin sweep** | When `Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0`, recompute `lpAlpha` every `32` samples (`(i & 31) === 0`) across `Math.min(1, t / note.durSec)` and hold `endCutoffHz` during release |

- **Nyquist stability and purity budget:** Clamping against `0.45 * sr` keeps `8000 Hz` exports unconditionally stable at `<= 3600 Hz`, while `32`-sample block interpolation avoids per-sample `Math.exp` overhead and keeps `stemExporter.ts` around `455` lines (`<= 500` LOC).

### 5.5 Deterministic Unit Test Contracts (`loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`)

- **`timbre.test.ts`:** Update the velocity-`90` flute check to expect `expectedLpf.cutoffHz * velocityToBrightnessScale(90)` and `velocityToMusicalGain(90, 0.85)` on the attack ramp.
- **`loaderAndMixBus.test.ts`:** Track `knee`, `attack`, and `release` on the fake compressor, and verify the `0.42` headroom trim, all five limiter settings (`-2`, `4`, `12`, `0.003`, `0.08`), headless fallback, and idempotent disposal of both master nodes.
- **`voices.test.ts`:** Verify monotonicity across `pp` through `ff`, edge inputs (`0`, `-5`, `NaN`, `> 127`), `>= 12 dB` (`p` to `ff`) and `>= 17 dB` (`pp` to `ff`) contrast, hairpin LPF ramps plus zero-ramp guards on both live voice adapters, and offline `PureStemExporter` intra-stem dynamic contrast and hairpin brightness (measuring within one stem to account for `0.92` peak normalization).

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Baseline | Target / Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Dynamic Contrast (`p->ff` / `pp->ff`)** | `6.64 dB` / `9.69 dB` | `12.23 dB` / `17.13 dB` (`>= 12` / `>= 17`) | `AC-2` |
| **Master Headroom Trim & Limiter** | `-12 dB` / `4:1` squash | `0.42` trim -> `-2 dB` / `12:1` peak limiter | `AC-4`, `AC-5` |
| **Pure Core LOC & Purity Gate** | `316` / `442` LOC | `~335` / `~455` LOC (`<= 500` LOC, zero DOM) | `AC-1`, `AC-7` |
| **Entry Bundle Budget** | `<= 160 KB` raw / `60 KB` gz | Zero entry-bundle bloat; `>= 4` JS chunks | `AC-9` |
| **Locked Editor Ports & Ontology** | `15` interfaces, `0` diag | `15` interfaces untouched; `0` ontology diag | `AC-10` |
| **Frozen Goal Oracle** | `1/8` (`12.50%`) | `>= 2/8` (`>= 25.00%`), Checks 1 and 7 `PASS` | `AC-9` |

### Mandatory Stage 6 Verification Sequence

1. **TypeScript & Full Unit Suite (`AC-1`–`AC-8`):** Run `npm --prefix web run typecheck && npm --prefix web run test` with zero failures across `loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`, `purity.test.ts`, `studioSampleAndReverb.test.ts`, `naturalStudioPlayback.test.ts`, and `webAudioPlayer.contract.test.ts`.
2. **Go Core & Production Build (`AC-9`):** Run `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run build`, verifying `>= 4` JS chunks and `web/dist/assets/index-*.js` within `<= 160 KB` raw and `<= 60 KB` gzipped.
3. **Ontology, Guardrails & Frozen Oracle (`AC-9`, `AC-10`):** Run `bizwf ontology check --json` (`0` diagnostics), verify `git diff --name-only` touches only allowed paths, and run `./scripts/goal-pluggable-soundbanks-oracle.sh` confirming `PASS` on `check:musical-dynamic-gain-and-headroom` and `check:bundle-budget-ontology-and-tests` (`>= 2/8`, `>= 25.00%`).

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `musical-dynamic-gain-and-headroom` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single repository; zero new npm or Go dependencies; `package.json` and `go.mod` untouched |
| **Stateless Pure Core (VI)** | Pure deterministic gain and brightness functions in `studioExpression.ts` with zero mutable globals |
| **Disposability (IX)** | `WebAudioPartMixBusAdapter.dispose()` disconnects `masterOut` and `masterLimiter` idempotently |
| **Dev/Prod Parity (X)** | Live Web Audio adapters and offline `PureStemExporter` share one pure expression curve |
| **Deterministic Agent Contracts (XI)** | Literal exported function names, exact dB contrast floors, and machine-verified oracle checks |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Completely untouched; certified by `go test -race -count=1 ./pkg/core/...` |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Playback DSP stays inside `web/src/playback/**`; zero direct AST mutation |
| **1.3 Delegated Engraving & Assets** | **PASS** | Engraver and static WASM/audio assets untouched; zero cache-busting changes |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/musical-dynamic-gain-and-headroom/` with Excalidraw pairs and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Enforces Go race suite, TypeScript, Vitest, purity, bundle budgets, ontology, and frozen oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **one Wave 1 bounded domain**:

1. **Wave 1 — `domains/playback-dsp/`:**
   - **Pure Core (`web/src/playback/core/studioExpression.ts`, `stemExporter.ts`):** Add literal `export function velocityToMusicalGain(velocity: number, maxGain = 0.9): number` and `export function velocityToBrightnessScale(velocity: number): number`, and delegate `StudioExpressionProfile.computeLinearGain(velocity)` to `velocityToMusicalGain(velocity, 0.9)`. In `stemExporter.ts`, route `computeAdsrGain` through `velocityToMusicalGain(v, 0.85)`, scale start and end cutoffs in `synthesizeNoteIntoBuffer` by `velocityToBrightnessScale` clamped to `[30, 0.45 * sr]` and bounded by `note.stage.lpfHz`, and update `lpAlpha` every `32` samples across `durSec` when `Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0`. Keep both files `<= 500` LOC with zero forbidden browser imports.
   - **Web Audio Adapters (`web/src/playback/adapters/partMixBus.ts`, `hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`):** In `partMixBus.ts`, add `masterLimiter: DynamicsCompressorNode | null = null`, replace the `-12 dB` / `4:1` compressor with `headroomTrim` (`GainNode` at `0.42`) feeding a `-2 dB` / `knee 4` / `ratio 12` / `attack 0.003` / `release 0.08` safety limiter (with direct `headroomTrim -> ctx.destination` headless fallback), and disconnect both nodes in `dispose()`. In `hybridVoiceRenderer.ts` and `synthFallbackVoice.ts`, route gains through `velocityToMusicalGain` (`0.9` hybrid, `0.85` synth), apply `[200, 18000]` Hz velocity brightness scaling and guarded hairpin LPF ramps on `scheduleTimbreNote` and `SynthFallbackVoiceAdapter.scheduleNote`, leave legacy non-timbre `HybridSampleVoiceAdapter.scheduleNote` filter-free, and preserve the `createdGains.at(-1)` envelope-last invariant.
   - **Tests & Gates (`loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`):** Update the velocity-`90` flute assertions in `timbre.test.ts`, add `0.42` trim, 5-parameter limiter, headless fallback, and disposal tests in `loaderAndMixBus.test.ts`, and add curve monotonicity, edge guards, `>= 12 dB` / `>= 17 dB` contrast, hairpin LPF ramp, zero-ramp guard, and offline intra-stem contrast tests in `voices.test.ts`. Leave `studioSampleVoice.ts`, `naturalStemRenderer.ts`, `auditionVoice.ts`, `timbrePresets.ts`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, and `docs/ontology.cue` untouched, and certify all gates through `./scripts/goal-pluggable-soundbanks-oracle.sh` (`>= 2/8`, `>= 25.00%`).
