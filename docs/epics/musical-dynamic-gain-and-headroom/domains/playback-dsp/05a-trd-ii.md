# 05a. TRD II — Domain & Essential Complexity Design (`playback-dsp`)

> **Epic:** `musical-dynamic-gain-and-headroom` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 1 of 5)  
> **Bounded Domain:** `playback-dsp` (Wave 1 — single cohesive slice)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`playback-dsp`)  
> **State Diagram:** `state_diagram_needed: false` *(stateless curve math and static two-node master bus topology; zero persistent lifecycle state machine)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_playback` allows `["web_contracts"]`; zero edits)  
> **Exclusive Write Scope:** `web/src/playback/core/studioExpression.ts`, `web/src/playback/core/stemExporter.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/adapters/hybridVoiceRenderer.ts`, `web/src/playback/adapters/synthFallbackVoice.ts`, `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`, `web/src/playback/adapters/__tests__/voices.test.ts`, `web/src/playback/timbre.test.ts`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `web/src/editor/domain/ports.ts`, `web/src/playback/adapters/auditionVoice.ts`, `web/src/playback/adapters/studioSampleVoice.ts`, `web/src/playback/core/naturalStemRenderer.ts`, `web/src/playback/core/timbrePresets.ts`, `pkg/core/**`, `web/public/audio/**`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `jiwa` playback flattens soft and loud musical markings because note volume scales linearly, filter cutoffs stay fixed, and the master bus compresses moderate chords early. This design places one exponential loudness curve and one velocity-brightness curve in the pure playback core, adds hairpin low-pass sweeps across live and offline renderers, and replaces the master compressor with headroom trim feeding a peak limiter. Musicians hear wide dynamic contrast across rehearsal swells while full-ensemble climaxes stay clip-free and upcoming sound engines inherit identical gain staging.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Playback Core** | Export `velocityToMusicalGain` and `velocityToBrightnessScale` in `studioExpression.ts` |
| **Calibrated Contrast** | `12.23 dB` (`p` to `ff`), `17.13 dB` (`pp` to `ff`), `23.02 dB` (`ppp` to `sfz`) |
| **Master Headroom Bus** | `0.42` (`-7.5 dB`) trim feeding `-2 dB` / `12:1` safety peak limiter |
| **Live & Offline Parity** | Guarded hairpin LPF sweeps in live voices and `32`-sample offline blocks |
| **Zero-Edit Inheritance** | `StudioExpressionProfile.computeLinearGain` upgrades studio samplers and natural stems automatically |
| **Port & Purity Lock** | Zero port changes (`<= 4` methods per port); core files stay `<= 500` LOC |

---

## Worked Example: Four-Part Choir Hairpin (`pp` 38 to `ff` 116)

Trace how choir director Sari (live rehearsal) and singer Budi (offline practice stem) experience one sustained crescendo bar:

1. **Pure core maps the pianissimo entry:** At velocity `38`, `velocityToMusicalGain(38, 0.9)` yields `0.1052` (`-19.56 dBFS`) and `velocityToBrightnessScale(38)` yields `0.720`. The soft opening enters hushed and warm rather than thin.
2. **Pure core maps the fortissimo peak:** At velocity `116`, `velocityToMusicalGain(116, 0.9)` yields `0.7553` (`-2.44 dBFS`, `+17.13 dB` louder) and brightness reaches `1.187`. From piano (`54`) to fortissimo (`116`), brightness rises `1.447x`.
3. **Live adapters ramp gain and filter cutoff:** On timbre-configured hybrid voices and all synth fallback voices, start and end low-pass cutoffs clamp cleanly into `[200, 18000]` Hz. Because the cutoff delta exceeds `1 Hz` and note duration is positive, each voice schedules a smooth linear frequency ramp across the note.
4. **Master bus preserves ensemble dynamics:** All four choir part buses and concert-hall reverb return sum ahead of the `0.42` headroom trim gain. Typical four-part swells remain below the `-2 dB` threshold so the `12:1` safety limiter stays transparent until a sudden climax peaks.
5. **Offline practice stems match live sound:** When Budi exports a WAV stem, `PureStemExporter` computes ADSR envelope peaks through `velocityToMusicalGain(v, 0.85)`. Its synthesis loop recomputes the one-pole filter coefficient every `32` samples across the hairpin and holds the final cutoff through release.

---

## 1. First-Principles Domain Invariants

Before referencing Web Audio nodes or test harnesses, `playback-dsp` is governed by **eight irreducible domain truths** across pure transfer functions and deterministic audio rendering:

```text
MusicalGain      : (Velocity x MaxGain) -> LinearGain in [0.001, 1.0]
BrightnessScale  : Velocity             -> ScaleFactor in [0.45, 1.25]
HeadroomChain    : DryParts + WetReverb -> Trim(0.42) -> PeakLimiter(-2dB, 12:1) -> Destination
OfflineHairpin   : (NoteSpec x SR)      -> FiniteStereoPCM clamped to [30, 0.45*SR]
```

### 1.1 Irreducible Domain Truths

1. **Single Pure Curve Source of Truth (`AC-1`, `AC-2`):**
   - `velocityToMusicalGain(velocity: number, maxGain = 0.9): number` returns `0.001` when velocity is non-finite or `<= 0`.
   - For positive finite velocity, it computes `norm = Math.min(1, velocity / 127)` and returns `clamp((0.03 + 0.97 * norm * norm) * maxGain, 0.001, 1)`.
   - Contrast ratios depend solely on the normalized quadratic curve, delivering `12.23 dB` (`p=54` to `ff=116`), `17.13 dB` (`pp=38` to `ff=116`), and `23.02 dB` (`ppp=26` to `sfz=127`) identically at `maxGain = 0.9` and `maxGain = 0.85`.
   - Fractional velocities in `(0, 1)` stay strictly positive and monotonic (`0.25 -> 0.027003`, `0.95 -> 0.027049`) with zero integer truncation.
2. **Monotonic Velocity-Brightness Transfer Function (`AC-1`, `AC-3`):**
   - `velocityToBrightnessScale(velocity: number): number` computes `0.45 + 0.8 * Math.pow(normalizeVelocity(velocity), 0.9)`.
   - Non-finite or `<= 0` velocities map to `0.45`; velocities `>= 127` clamp to `1.25`; `ff(116) / p(54)` equals `1.447x` (`> 1.4x`).
3. **Zero-Edit Studio & Natural Stem Inheritance (`AC-2`, `AC-10`):**
   - `StudioExpressionProfile.computeLinearGain(velocity)` delegates straight to `velocityToMusicalGain(velocity, 0.9)`.
   - `StudioSampleVoiceAdapter` and `NaturalStudioStemExporter` inherit the exponential curve without touching `studioSampleVoice.ts` or `naturalStemRenderer.ts`.
4. **Master Headroom Preservation & Transparent Peak Safety (`AC-4`, `AC-5`):**
   - Dry part buses and hall reverb return always sum into `headroomTrim` (`0.42`, `-7.535 dB`) before peak limiting, preserving exact dry-to-wet balance.
   - When `ctx.createDynamicsCompressor` exists, `headroomTrim` feeds a peak limiter set to `threshold = -2`, `knee = 4`, `ratio = 12`, `attack = 0.003`, `release = 0.08`, then `ctx.destination`.
   - When `ctx.createDynamicsCompressor` is absent, `headroomTrim` connects directly to `ctx.destination` with `masterLimiter = null`.
   - Zero `-12 dB`, `knee = 12`, or `ratio = 4` master compressor settings remain anywhere in `partMixBus.ts`.
   - `dispose()` disconnects `masterOut` and `masterLimiter` in separate guarded `try/catch` blocks and nulls both references idempotently.
5. **Live Voice Dynamic Parity & Envelope-Last Invariant (`AC-6`):**
   - `HybridSampleVoiceAdapter` routes both non-timbre `scheduleNote` and timbre `scheduleTimbreNote` through `velocityToMusicalGain(v, 0.9)`. Legacy non-timbre `scheduleNote` preserves its filter-free node graph.
   - `SynthFallbackVoiceAdapter.scheduleNote` routes both timbre and legacy fallback paths through `velocityToMusicalGain(v, 0.85)`.
   - `HybridSampleVoiceAdapter.scheduleTimbreNote` and `SynthFallbackVoiceAdapter.scheduleNote` scale start and end low-pass cutoffs by `velocityToBrightnessScale` clamped into `[200, 18000]` Hz.
   - Both schedule `linearRampToValueAtTime(endCutoff, noteEnd)` strictly when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`.
   - Both adapters allocate the voice envelope `GainNode` last per note so existing `createdGains.at(-1)` test contracts hold unbroken.
6. **Offline Stem Spectral Parity & Nyquist Stability (`AC-7`):**
   - `PureStemExporter` routes `computeAdsrGain` through `velocityToMusicalGain(v, 0.85)`.
   - `synthesizeNoteIntoBuffer` bounds velocity-scaled start and end cutoffs by `note.stage.lpfHz` and clamps them into `[30, 0.45 * sr]`, keeping `8000 Hz` exports unconditionally stable at `<= 3600 Hz`.
   - When `Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0`, `lpAlpha` updates every `32` samples (`(i & 31) === 0`) across `Math.min(1, t / note.durSec)` and holds `endCutoffHz` throughout release.
7. **Pure Core Isolation & 500-LOC Purity Gate (`AC-1`, `AC-7`):**
   - Every non-test file under `web/src/playback/core/` contains zero DOM, Web Audio, timer, fetch, WASM, editor, or engraver references and stays `<= 500` LOC (`purity.test.ts`).
8. **Locked Boundaries, Bundle Budgets & Charter Guardrails (`AC-9`, `AC-10`):**
   - `web/src/editor/domain/ports.ts` remains untouched at `15` exported interfaces.
   - Entry bundle `web/dist/assets/index-*.js` stays `<= 160 KB` raw and `<= 60 KB` gzipped with `>= 4` JS chunks.
   - Zero edits touch Forbidden or Protected Charter paths, `auditionVoice.ts`, `timbrePresets.ts`, `studioSampleVoice.ts`, or `naturalStemRenderer.ts`.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Velocity-to-gain conversion, velocity-to-brightness scaling, and the fixed two-node master headroom chain (`headroomTrim -> masterLimiter`) are stateless arithmetic and static Web Audio graph wiring with zero async transitions or lifecycle states. This aligns with `state_diagram_needed: false` in `01`, `02b`, and `04a`, so no Excalidraw state diagram is authored.

---

## 2. Essential Complexity (Pure Domain Core)

All musical dynamics math and offline synthesis live under `web/src/playback/core/` with zero browser or Web Audio dependencies.

### 2.1 Pure Core File Scope & LOC Budgets

| Pure Core File | Current LOC | Target LOC | Essential Responsibility |
| :--- | :---: | :---: | :--- |
| `web/src/playback/core/studioExpression.ts` | `316` | `~336` | `velocityToMusicalGain`, `velocityToBrightnessScale`, `StudioExpressionProfile.computeLinearGain` |
| `web/src/playback/core/stemExporter.ts` | `442` | `~456` | Musical ADSR gain, Nyquist-safe velocity brightness, `32`-sample hairpin LPF |

### 2.2 Pure Expression Curve Design (`web/src/playback/core/studioExpression.ts`)

Both curve helpers must use literal `export function` declarations to satisfy the frozen goal oracle (`check:musical-dynamic-gain-and-headroom`) and keep call sites ergonomic:

```ts
export function velocityToMusicalGain(velocity: number, maxGain = 0.9): number {
  if (!Number.isFinite(velocity) || velocity <= 0) return 0.001;
  const norm = Math.min(1, velocity / 127);
  const curved = 0.03 + 0.97 * norm * norm;
  return clamp(curved * maxGain, 0.001, 1);
}

export function velocityToBrightnessScale(velocity: number): number {
  const norm = normalizeVelocity(velocity);
  return 0.45 + 0.8 * Math.pow(norm, 0.9);
}
```

- **Flat guard clauses:** Early return on `!Number.isFinite(velocity) || velocity <= 0` prevents `NaN`, `-Infinity`, and negative velocities from squaring into positive gains.
- **Output clamping:** Clamping `curved * maxGain` to `[0.001, 1]` guarantees valid Web Audio gain ranges even if a caller supplies `maxGain <= 0` or `maxGain > 1`.
- **Profile delegation:** `StudioExpressionProfile.computeLinearGain(velocity)` becomes `return velocityToMusicalGain(velocity, 0.9);`, removing the legacy linear formula and upgrading `StudioSampleVoiceAdapter` and `NaturalStudioStemExporter` automatically.

### 2.3 Pure Offline Stem Synthesis Design (`web/src/playback/core/stemExporter.ts`)

Import `velocityToBrightnessScale` and `velocityToMusicalGain` from `./studioExpression` (sibling pure core module, zero forbidden imports).

1. **ADSR gain upgrade (`computeAdsrGain`):**
   - Replace linear `(note.velocity / 127) * 0.85` and `(note.endVelocity / 127) * 0.85` with `velocityToMusicalGain(note.velocity, 0.85)` and `velocityToMusicalGain(note.endVelocity, 0.85)`.
   - Keep `sustainEnd`, attack ramp, sustain interpolation, and linear release unchanged.
2. **Nyquist-safe velocity brightness helper (`resolveOfflineCutoffHz`):**
   - Compute `clamp(Math.min(note.brightness.cutoffHz * velocityToBrightnessScale(velocity), note.stage.lpfHz), MIN_FILTER_HZ, NYQUIST_RATIO * sr)` for both `startCutoffHz` (`note.velocity`) and `endCutoffHz` (`note.endVelocity`).
   - Computing `Math.min(..., note.stage.lpfHz)` preserves the Choir Stage rear-row acoustic ceiling even at `sfz` (`1.25x`), while `NYQUIST_RATIO * sr` (`0.45 * sr`) guarantees filter stability at `8000 Hz` (`<= 3600 Hz`) and `22050 Hz` (`<= 9922.5 Hz`).
3. **Low-overhead hairpin filter sweep (`synthesizeNoteIntoBuffer`):**
   - Set `const hasCutoffRamp = Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0;` and initialize `let lpAlpha = 1 - Math.exp((-TWO_PI * startCutoffHz) / sr);`.
   - Inside the sample loop, when `hasCutoffRamp && (i & 31) === 0`, compute `const progress = Math.min(1, t / note.durSec);`, `const cutoffHz = startCutoffHz + (endCutoffHz - startCutoffHz) * progress;`, and update `lpAlpha = 1 - Math.exp((-TWO_PI * cutoffHz) / sr);`.
   - Clamping `progress` at `1` holds `endCutoffHz` smoothly during release without extrapolating past `note.durSec`, and `32`-sample updates (`~1.45 ms` at `22050 Hz`) avoid per-sample `Math.exp` cost while adding only ~14 lines (`~456 / 500` LOC).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Web Audio graph construction, AudioParam scheduling, headless fallback, and node teardown remain strictly isolated inside `web/src/playback/adapters/`.

### 3.1 Master Headroom Trim & Transparent Safety Limiter (`web/src/playback/adapters/partMixBus.ts`)

1. **Private state:** Add `private masterLimiter: DynamicsCompressorNode | null = null;` alongside `masterOut: AudioNode | null = null;` and `masterCtx: AudioContext | null = null;`.
2. **Master bus graph (`ensureMasterBus(ctx)`):**
   - Return `this.masterOut` immediately when `this.masterOut && this.masterCtx === ctx` (idempotent per context).
   - Create `headroomTrim = ctx.createGain()` and set `headroomTrim.gain.setValueAtTime(0.42, ctx.currentTime)` (`-7.535 dB` headroom trim).
   - If `typeof ctx.createDynamicsCompressor === "function"`:
     - Allocate `limiter = ctx.createDynamicsCompressor()` and configure `threshold = -2`, `knee = 4`, `ratio = 12`, `attack = 0.003`, `release = 0.08` via `setValueAtTime(..., ctx.currentTime)`.
     - Wire `headroomTrim.connect(limiter)` and `limiter.connect(ctx.destination)`, storing `this.masterLimiter = limiter`.
   - Else (headless / minimal Web Audio environment):
     - Wire `headroomTrim.connect(ctx.destination)` directly and store `this.masterLimiter = null`.
   - Store `this.masterOut = headroomTrim` and `this.masterCtx = ctx`, and return `headroomTrim`.
   - Because `ensurePartBus` and `ensureReverbChain` both connect into `ensureMasterBus(ctx)`, dry part sums and wet hall reverb return automatically enter `headroomTrim` together before peak limiting.
3. **Complete idempotent disposal (`dispose()`):**
   - Disconnect `this.masterOut` in its own `try/catch` block and null `this.masterOut`.
   - Disconnect `this.masterLimiter` in a separate `try/catch` block and null `this.masterLimiter`, then null `this.masterCtx`. Separate blocks guarantee a throw on one node never leaks the other.
4. **Non-blocking craft critique (`coding-ontology/v1`):**
   - `partMixBus.ts` is already `573` LOC (`~592` LOC after this change). Per the "Bubble, Don't Hijack" rule, keep Epic 1 strictly scoped to `ensureMasterBus` and `dispose()` rather than refactoring unrelated formant/reverb code; track decomposing `partMixBus.ts` into a follow-up cleanup.

### 3.2 Live Voice Adapters (`hybridVoiceRenderer.ts`, `synthFallbackVoice.ts`)

Import `velocityToBrightnessScale` and `velocityToMusicalGain` from `../core/studioExpression` in both files. Use a small module-local clamp helper `clampLiveCutoffHz(baseCutoffHz, velocity)` clamping `baseCutoffHz * velocityToBrightnessScale(velocity)` to `[200, 18000]` Hz.

| Adapter Method | Gain Scaling | LPF Cutoff & Hairpin Scheduling | Node Ordering |
| :--- | :--- | :--- | :--- |
| **`HybridSampleVoiceAdapter.scheduleNote`** | `velocityToMusicalGain(v, 0.9)` | Legacy filter-free graph untouched | `voiceGain` created per layer |
| **`HybridSampleVoiceAdapter.scheduleTimbreNote`** | `velocityToMusicalGain(v, 0.9)` | `startCutoff` / `endCutoff` via `[200, 18000]` Hz clamp; ramp if `delta > 1 && noteEnd > start` | `voiceGain` allocated last |
| **`SynthFallbackVoiceAdapter.scheduleNote`** | `velocityToMusicalGain(v, 0.85)` | Both timbre & legacy paths clamp `[200, 18000]` Hz; ramp if `delta > 1 && noteEnd > start` | `env` allocated last |

- **Zero-delta ramp guard:** On both adapters, schedule `filter.frequency.linearRampToValueAtTime(endCutoff, noteEnd)` strictly when `Math.abs(endCutoff - startCutoff) > 1 && noteEnd > start`. Flat velocity notes (`endVelocity === velocity`), sub-1-Hz deltas, and zero-duration notes skip the ramp cleanly.
- **Envelope-last invariant:** Both `HybridSampleVoiceAdapter.scheduleTimbreNote` and `SynthFallbackVoiceAdapter.scheduleNote` allocate `osc2Gain` and optional `lfoGain` before the voice envelope `GainNode`, keeping `createdGains.at(-1)` assertions in `voices.test.ts` and `timbre.test.ts` green.
- **Explicitly untouched adapters:** Leave `studioSampleVoice.ts` (inherits via `computeLinearGain`) and `auditionVoice.ts` (fixed-velocity keyboard preview) untouched.

### 3.3 Unit Test Harness Updates (`loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`)

1. **`web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`:**
   - Extend the fake compressor tracking array type to record `threshold`, `knee`, `ratio`, `attack`, `release`, `connect`, and `disconnect` (and record `connect`/`disconnect` on `gains`).
   - Add tests verifying `0.42` headroom trim gain, `headroomTrim -> limiter -> destination` wiring, all five limiter settings (`-2`, `4`, `12`, `0.003`, `0.08`), idempotency of repeated `ensureMasterBus` / `getMasterNode`, headless fallback when `createDynamicsCompressor` is undefined, and separate-guarded idempotent `dispose()` disconnecting both `masterOut` and `masterLimiter`.
2. **`web/src/playback/adapters/__tests__/voices.test.ts`:**
   - Track `createdBiquads` in `createVoiceAudioEnv()` so tests can assert `filter.frequency.setValueAtTime` and `linearRampToValueAtTime` directly.
   - Add pure curve tests covering monotonicity across `ppp..sfz`, exact dB contrast (`>= 12 dB` `p->ff`, `>= 17 dB` `pp->ff`, `>= 22.5 dB` `ppp->sfz`), edge inputs (`0`, `-5`, `NaN`, `Infinity`, `150`, fractional `0.25 < 0.95`, `maxGain` clamps), brightness ratio (`ff / p > 1.4`), and `StudioExpressionProfile.computeLinearGain` delegation.
   - Add live adapter tests for `HybridSampleVoiceAdapter` (non-timbre filter-free gain + timbre hairpin LPF ramp + `[200, 18000]` Hz clamps + zero-ramp guards) and `SynthFallbackVoiceAdapter` (timbre + legacy hairpin LPF ramps + clamps + zero-ramp guards + `createdGains.at(-1)` invariant).
   - Add offline `PureStemExporter` tests comparing a soft note (`p`/`pp`) and a loud note (`ff`) inside the **same** stem (defeating `0.92` per-file peak normalization), verifying `>= 12 dB` (`p->ff`) and `>= 17 dB` (`pp->ff`) RMS contrast, crescendo RMS/brightness rise, and finite `8000 Hz` Nyquist stability.
3. **`web/src/playback/timbre.test.ts`:**
   - Update the velocity-`90` flute assertion (`lines 581-583`) to expect `expectedLpf.cutoffHz * velocityToBrightnessScale(90)` on `lpf.frequency.value` and `velocityToMusicalGain(90, 0.85)` on the `5.23` attack ramp.

---

## 4. SOLID Interface Contracts & API Schemas

All consumer-owned interfaces in `web/src/playback/ports.ts` and `web/src/contracts/playback.ts` remain **unchanged** and strictly satisfy ISP (`<= 4` methods per interface) and DIP (domain owns ports; Web Audio adapters depend inward).

### 4.1 Segregated Consumer-Owned Ports (ISP `<= 4` Methods)

| Port Interface | Owner Path | Methods | Epic 1 Delta |
| :--- | :--- | :---: | :--- |
| **`PartMixBusPort`** | `web/src/playback/ports.ts` | `4` | Unchanged (`ensurePartBus`, `applyMixTargets`, `applyStageParams`, `dispose`) |
| **`HallReverbBusPort`** | `web/src/playback/ports.ts` | `4` | Unchanged (`setReverbWetGain`, `setPartReverbSend`, `setReverbImpulseResponse`, `getReverbTelemetry`) |
| **`VoiceRendererPort`** | `web/src/playback/ports.ts` | `4` | Unchanged (`scheduleNote`, `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`) |
| **`TimbreFormantBusPort`** | `web/src/playback/ports.ts` | `1` | Unchanged (`applyTimbreFormants`) |
| **`StemExportPort`** | `web/src/contracts/playback.ts` | `1` | Unchanged (`renderStem`) |

### 4.2 Exported Pure Domain Function Signatures (`studioExpression.ts`)

| Symbol | Exact Signature | Return Invariant |
| :--- | :--- | :--- |
| **`velocityToMusicalGain`** | `export function velocityToMusicalGain(velocity: number, maxGain = 0.9): number` | Finite scalar in `[0.001, 1]`; `0.001` for `<= 0` or non-finite |
| **`velocityToBrightnessScale`** | `export function velocityToBrightnessScale(velocity: number): number` | Finite scalar in `[0.45, 1.25]`; `0.45` for `<= 0` or non-finite |
| **`StudioExpressionProfile.computeLinearGain`** | `computeLinearGain(velocity: number): number` | Identical to `velocityToMusicalGain(velocity, 0.9)` |

### 4.3 Locked Editor Ports Contract

- `web/src/editor/domain/ports.ts` stays completely unmodified at exactly `15` `export interface` declarations (verified by `check:pluggable-sound-engine-registry` and `AC-10`).

---

## 5. 12-Factor App / Agent Compliance

| Factor | Domain Enforcement in `playback-dsp` |
| :--- | :--- |
| **I & II. Codebase & Deps** | Zero new npm or Go dependencies; pure TypeScript math + native Web Audio API |
| **III. Config** | Calibrated constants (`0.03`, `0.97`, `0.45`, `0.8`, `0.42`, `-2`, `4`, `12`, `0.003`, `0.08`) explicit in code; zero hidden env globals |
| **VI. Stateless Pure Core** | `velocityToMusicalGain` and `velocityToBrightnessScale` are referentially transparent with zero mutable state |
| **IX. Disposability** | `WebAudioPartMixBusAdapter.dispose()` disconnects `masterOut` and `masterLimiter` idempotently even if one node throws |
| **X. Dev / Prod Parity** | Live Web Audio adapters and offline `PureStemExporter` share one calibrated expression module |
| **XI. Telemetry & Oracles** | Deterministic Vitest suites, `purity.test.ts`, `bizwf ontology check`, and frozen oracle verify every AC |

---

## 6. Domain Design Patterns & Behavioral Richness

Per `coding-ontology/v1` and Stage 4 invariants, `playback-dsp` selects **three justified concrete patterns** with zero anemic `0`-method domain structs:

- **Rich Immutable Value Objects (`StudioExpressionProfile`, `StemRenderSpec`, `StereoPcmBuffer`, `TimbreProfileVO`):**
  - *Justification:* Musical expression calibration, offline stem slicing, and stereo PCM buffer accumulation carry strict invariants (velocity clamping, Nyquist bounds, peak normalization, finite audio). `StudioExpressionProfile` owns `computeLinearGain`, `computeVelocityLpfHz`, `computeAttackSec`, and `computeReleaseSec`; delegating `computeLinearGain` to `velocityToMusicalGain(velocity, 0.9)` eliminates linear-gain drift across both live studio voices and offline natural stems in one edit.
- **Adapter Pattern behind Consumer-Owned Ports (`WebAudioPartMixBusAdapter`, `HybridSampleVoiceAdapter`, `SynthFallbackVoiceAdapter`, `PureStemExporter`):**
  - *Justification:* Web Audio API nodes (`GainNode`, `BiquadFilterNode`, `DynamicsCompressorNode`) and headless test fakes vary across browser and CI environments. Keeping adapters behind narrow `<= 4`-method ports (`PartMixBusPort`, `VoiceRendererPort`, `StemExportPort`) preserves clean separation and lets Epics 2–4 plug in `cc0-acoustic` and `soundfont` adapters without modifying core contracts.
- **Pure Domain Transfer Functions (`velocityToMusicalGain`, `velocityToBrightnessScale`):**
  - *Justification:* Four callers (`StudioExpressionProfile`, `HybridSampleVoiceAdapter`, `SynthFallbackVoiceAdapter`, `PureStemExporter`) need identical calibrated gain and brightness math. Pure exported functions in `studioExpression.ts` satisfy the frozen oracle and avoid premature class wrappers (`PREMATURE_PATTERN`) while eliminating duplicated inline linear arithmetic (`ANEMIC_OR_BRANCH_SOUP`).
- **Anti-Anemic Verification:** Zero new `0`-method domain classes or data structs are added; every touched core class (`StudioExpressionProfile`, `StereoPcmBuffer`, `StemRenderSpec`, `PureStemExporter`) retains rich domain methods enforcing its own invariants.
