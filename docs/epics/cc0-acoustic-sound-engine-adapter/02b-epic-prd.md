# 02b. Epic PRD — `cc0-acoustic-sound-engine-adapter`

> **Epic:** `cc0-acoustic-sound-engine-adapter` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 3 of 5)
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`, human-approved goal charter)
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`
> **Planned Bounded Domain:** `cc0-acoustic-sound-engine-adapter` (single cohesive playback domain across 3 ordered internal phases)
> **Research Council Roster:** Product Manager, Software Architect, Acoustic Sampler DSP Architect, Web Audio Loader & Lifecycle Architect, Bundle & Purity Auditor

---

## In Three Sentences

Today switching to the acoustic sample engine falls back immediately because no adapter exists to pick velocity layers or play remote recordings. This epic delivers a lazy-loaded acoustic sample engine in its own download chunk that matches each note to the closest pitch and dynamic layer and shapes loudness and warmth naturally. Musicians keep instant offline startup with zero upfront downloads, hear full dynamic hairpins on real recordings, and fall back seamlessly to built-in sound whenever a recording is missing or the network drops.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance soundbanks oracle from `4/8` (`50.00%`) to `5/8` (`62.50%`) |
| **Lazy Bundle Split** | Dedicated `cc0-acoustic` Rollup chunk loaded on demand via dynamic import |
| **Zone Matching** | Multi-velocity and pitch-range catalog with `0.25x` to `4.0x` rate clamp |
| **Expressive Audio** | Exponential gain, velocity brightness hairpins, and shared part mix bus |
| **Offline Safety** | Manifest check on switch, Cache API reuse, synchronous per-note fallback |
| **Out of Scope** | SoundFont engine (Epic 4), switcher UI and browser E2E suite (Epic 5) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 2 built the four-mode sound engine registry and the cache-backed streaming loader, reaching `4/8` (`50.00%`) on the goal oracle. Requesting the acoustic sample mode still drops back with an unregistered status because three pieces are missing:

1. **No multi-velocity or pitch-range zone model:** The pure manifest schema (`soundbankManifest.ts`) does not yet validate optional velocity or pitch range bounds, and no pure catalog resolver exists to match a note's instrument, pitch, and velocity to a recording zone.
2. **No lazy acoustic sample engine adapter:** Nothing connects the remote loader, Web Audio buffer decoding, exponential dynamic loudness, brightness hairpin ramps, and synchronous fallback into a registered engine plugin.
3. **No isolated bundle chunk:** The Vite bundler currently routes every playback file into one shared chunk, so adding an acoustic engine without an earlier chunk rule would bloat standard playback downloads.

### Concrete Worked Example (Rehearsing a Dynamic Choral Score Online, Offline, and Under Failure)

1. **Instant offline startup:** Choir director "Sari" opens a four-part piece with a piano accompaniment. The app boots in fast offline mode with `0` network calls, `0` cache reads, and `0` bytes added to the entry bundle.
2. **Switch to acoustic recordings:** Sari activates the acoustic engine while a `16`-bar score is loaded. The registry dynamically imports the isolated `cc0-acoustic` chunk, fetches and validates `cc0/manifest.json`, and downloads only the `6` needed recording zones with monotonic progress from `0%` to `100%`.
3. **Play with expressive hairpins:** As a soprano phrase swells from `pp` (velocity `34`) to `ff` (velocity `114`), the catalog picks the matching velocity layer and pitch zone. Each note ramps both gain and low-pass brightness smoothly through the shared part mix bus while keeping master headroom clean.
4. **Add a new instrument mid-session:** Sari opens a second score containing an organ part not yet decoded. On the first beat, the note plays immediately via the built-in fallback voice with zero audio stutter while the missing organ zone downloads and decodes once in the background.
5. **Rehearse offline or survive HTTP 503:** On the next rehearsal without Wi-Fi, cached manifest and recordings activate from browser Cache API with `0` network calls. If an uncached manifest request returns HTTP `503`, activation returns a typed error and drops cleanly back to fast offline mode with `0` unhandled rejections.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Sari")** | Rehearsal on variable Wi-Fi | Realistic multi-velocity acoustic sound without slow boot | Lazy chunk load, Cache API reuse, stutter-free fallback |
| **Score Arranger ("Budi")** | Writing expressive hairpins | Audible contrast from `ppp` to `fff` across voices | Exponential gain and brightness ramps through shared mix bus |
| **UI Maintainer ("Dian")** | Epic 5 engine switcher UI | Wire buttons without extra engine setup or regressions | Pre-registered lazy engine with monotonic status progress |

### North-Star Measurable Exit Criteria

1. **Pure Manifest & Multi-Zone Catalog:** Validate optional velocity and pitch bounds in `soundbankManifest.ts` and resolve `(instrument, midiPitch, velocity)` deterministically in `cc0AcousticCatalog.ts`, keeping both pure modules at `<= 500` lines under the static purity gate.
2. **Lazy Acoustic Engine Adapter:** Deliver `Cc0AcousticEngine` implementing both the engine plugin and voice renderer ports with detachment-safe decoding, dynamic loudness and brightness hairpins, shared mix-bus routing, and synchronous per-note fallback.
3. **Isolated Lazy Chunk & Registration:** Register the acoustic engine via dynamic import inside `liveRuntime.ts`, split its catalog and adapter into a dedicated Rollup chunk in `vite.config.ts`, and preserve zero cold-boot network or cache activity.
4. **Deterministic Verification & Oracle Lift:** Add full unit suites for the catalog and adapter, narrow the legacy Epic 2 filename guard to SoundFont only, keep Go core and bundle budgets green, and reach `5/8` (`62.50%`) on the goal oracle.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited the playback core, adapters, runtime wiring, Vite bundler configuration, static purity checks, existing test suites, and frozen goal oracle. Seven binding decisions resolve every technical trap before design and implementation.

### Decision 1: Optional Manifest Zone Bounds & Purity Budget (`soundbankManifest.ts`)

The manifest validator is currently `340` lines (`160` lines below the `500`-line purity ceiling). Adding optional zone bounds must preserve full backward compatibility with sparse manifests and SoundFont packs.

- **Four optional asset fields:** Extend `SoundbankManifestAsset` with optional readonly `minVelocity`, `maxVelocity`, `minMidi`, and `maxMidi` fields.
- **Strict integer validation:** When present and defined, each field must be a finite integer in `[0, 127]`; floats, negatives, values above `127`, or non-numbers throw `ErrInvalidPlaybackPlan`.
- **Pair ordering and partial bounds:** Reject inverted pairs (`minVelocity > maxVelocity` or `minMidi > maxMidi`). Allow single-sided bounds (for example, `minVelocity: 96` without an upper bound) and preserve only supplied fields on the frozen asset object.
- **Independent root pitch:** Keep `rootMidi` optional and independent of `[minMidi, maxMidi]` in the manifest schema so extreme extrapolated zones and non-zone assets remain valid. Require `rootMidi` inside the acoustic catalog only for playable acoustic family assets.
- **LOC and forbidden-token safety:** Refactor optional integer parsing into a shared helper (`~360` lines total). Never use the words `window` or `performance` inside error text or identifiers because the static purity test checks unstripped string literals.

### Decision 2: Pure Multi-Zone & Multi-Velocity Catalog (`cc0AcousticCatalog.ts`)

Real acoustic sample banks vary in family coverage, velocity split counts, and note spacing. The pure catalog must resolve every note deterministically with zero browser or audio dependencies.

- **Canonical family normalization:** Reuse the seven studio bank families (`choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`, `percussion`). Normalize asset family labels case-insensitively across singular, plural, and score-instrument aliases (`vocal`, `vocals`, `voice`, `voices` map to `choir`; `woodwind` maps to `woodwinds`), ignoring unrecognized metadata assets.
- **Strict manifest engine check:** Require `manifest.engineId === "cc0-acoustic"` and at least one indexed playable zone, otherwise throw `ErrInvalidPlaybackPlan`.
- **Exact family matching (no cross-family substitution):** If the pack lacks a requested family, return `undefined` instead of substituting another instrument. This prevents timbre distortion and delegates cleanly to the synchronous built-in fallback voice.
- **Deterministic six-key zone selection:** Default omitted bounds to `0` and `127`, clamp velocity to `[0, 127]`, and return `undefined` for out-of-range pitches. Rank candidate zones in the target family by strict lexicographic ascending order:

| Priority | Tie-Break Key | Behavioral Guarantee |
| :---: | :--- | :--- |
| **1** | Pitch-range distance | Prefers zones whose `[minMidi, maxMidi]` contains the target pitch |
| **2** | Velocity-range distance | Prefers the matching dynamic layer before nearest root pitch |
| **3** | Root pitch distance | Minimizes pitch-shifting inside the matched pitch and dynamic layer |
| **4** | Velocity midpoint distance | Breaks overlapping or gapped velocity ties by nearest layer center |
| **5** | Range specificity | Narrow explicit bounds win over wildcard `[0, 127]` zones |
| **6** | Root pitch, then manifest index | Guarantees 100% deterministic resolution on identical zones |

- **Two-octave playback rate clamp (`[0.25, 4.0]`):** Compute `2^((midi - rootMidi) / 12)` and clamp to `[0.25, 4.0]` instead of `[0.5, 2.0]`. A narrower one-octave clamp plays wrong pitches on extreme 88-key piano notes in sparse packs, while two octaves preserves true musical pitch and still blocks extreme resampling artifacts.
- **Deduplicated asset planning:** Provide `requiredAssetsFor(events)` using each note's attack velocity, skipping unresolved notes, deduplicating by asset ID, and returning assets in manifest declaration order.

### Decision 3: Per-Note DSP Graph, Dynamic Hairpins & Mix Bus Routing (`cc0AcousticEngine.ts`)

Every decoded acoustic note must preserve full perceptual dynamic contrast and master headroom while preventing Web Audio resource leaks.

- **Audio signal chain:** Route each note through `AudioBufferSourceNode` -> low-pass `BiquadFilterNode` -> envelope `GainNode` -> destination bus. Allocate the envelope gain node last so existing voice gain assertions remain stable; attach optional vibrato LFO only when timbre metadata enables it.
- **Part mix bus routing:** Resolve the effective instrument from timbre override or note instrument. Route vocal parts to the part's vocal input, non-vocal parts to the part's piano input, and fall back to the master node when no part bus exists — preserving the `0.42` headroom trim, safety limiter, stereo staging, and reverb sends.
- **Calibrated gain and brightness ramps:** Compute start and end gains via `velocityToMusicalGain` (max gain `0.9`) across both timbre and default note paths. Compute start and end low-pass cutoffs by scaling the base cutoff with `velocityToBrightnessScale` (clamped to `[200, 18000]` Hz) and apply a linear frequency ramp whenever start and end cutoffs differ by more than `1` Hz.
- **Sample-rate-aware loop bounds:** Convert manifest loop sample offsets using `asset.sampleRate` (falling back to decoded buffer rate), clamp to buffer duration, and enable looping only when `asset.loop === true` and loop end exceeds loop start.
- **Idempotent voice teardown:** Track active voices by voice ID, stop and replace duplicate IDs safely, guard every stop and disconnect with boolean flags (zero double-stop errors), forward `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` to the fallback voice, and force-disconnect remaining nodes on disposal.

### Decision 4: Two-Stage Activation, Decoding & Failure Semantics (`cc0AcousticEngine.ts`)

Switching to the acoustic engine must detect unreachable remote hosts immediately without downloading unneeded audio zones or detaching cached buffers.

- **Default manifest path:** Use `cc0/manifest.json` by default, overridable via engine and loader factory options without altering global playback config.
- **Stage 1 (manifest always verified):** Load and validate the manifest on first activation (reusing the cached catalog after deactivation). Reject mismatched engine IDs with `invalid-manifest` so the registry degrades cleanly to `fast-offline`.
- **Stage 2 (score-driven zone prefetch):** When `events` is empty or all required zones are already decoded, return ready immediately with `0` asset fetches and `0` audio context lookups. When zones are missing, fetch and decode only missing assets with bounded concurrency (`4`) and monotonic aggregated progress.
- **Detachment-safe decoding & missing context:** Clone every buffer via `buffer.slice(0)` before calling `decodeAudioData` (supporting both Promise and legacy callback forms). If zones require decoding while the audio context is unavailable or closed, fail fast with `activation-failed` before fetching assets.
- **Partial vs. total zone failures:** Deduplicate concurrent per-asset fetch-and-decode work with reference-counted `AbortController` cancellation. Succeed if at least one required zone is available (isolating failed zones for per-note fallback); return a typed failure only when manifest loading fails or zero required zones decode.

### Decision 5: Late Score Loads, Synchronous Fallback & Non-Owning Teardown (`cc0AcousticEngine.ts`)

The player does not re-activate an already-ready external engine when a musician loads a new score later in the session.

- **Strictly synchronous note scheduling:** `scheduleNote()` never awaits network or decode promises. If the engine is not ready, the family is missing, or the matched zone is not yet decoded, it delegates synchronously to `fallbackVoice` so playback timing never stalls.
- **Background single-flight warmup:** When an active, ready engine hits a missing zone during scheduling, it triggers one background fetch-and-decode fenced by a deactivation controller. Non-abort failures enter a session failure set (preventing retry storms and cleared on re-activation); successes populate the decoded cache for later notes.
- **Deactivate vs. dispose ownership:** `deactivate()` stops active and fallback voices and cancels background fetches while retaining the validated catalog and decoded buffers for instant re-activation. `dispose()` aborts all transfers, disconnects voices, clears caches, and never disposes shared container collaborators (`soundbankLoader`, `audioSession`, or `mixBus`).

### Decision 6: Lazy Registration, Rollup Chunk Split & Epic 2 Guard Update (`vite.config.ts`, `soundEngineRegistry.ts`, `liveRuntime.ts`)

Empirical inspection showed that `studioSampleVoice.ts` merged into the main `playback` chunk because the broad `/src/playback/` rule matched first in `vite.config.ts`, and Epic 2's test suite currently forbids any non-test file containing `cc0` in its name.

- **Explicit Rollup chunk isolation:** Add `CC0_ACOUSTIC_RE` matching `core/cc0AcousticCatalog` and `adapters/cc0AcousticEngine` returning `"cc0-acoustic"` **before** the `/src/playback/` rule in `web/vite.config.ts`.
- **Zero static runtime coupling:** Export `createLazyCc0AcousticEngineLoader` from `soundEngineRegistry.ts` using dynamic `import("./cc0AcousticEngine")` with zero static value imports of the acoustic catalog or engine. Register `"cc0-acoustic"` in `createLiveWebAudioPlayerCore` before `options?.registerSoundEngines` so test hooks can still override it.
- **Barrel safety:** Verified that `web/src/main.ts` imports only `liveRuntime.ts` and zero production modules import `web/src/playback/index.ts`. Re-exporting acoustic symbols from `index.ts` keeps the production entry bundle flat while supporting test consumers.
- **Epic 2 guardrail update:** Narrow the static filename test in `soundEngineRegistryAndLoader.test.ts` to forbid only `soundfont` filenames (still deferred to Epic 4), while adding static checks proving `liveRuntime.ts` and `soundEngineRegistry.ts` never statically import `cc0AcousticEngine` or `cc0AcousticCatalog`.

### Decision 7: Cohesive Single-Domain Execution Across Three Ordered Phases

Although the catalog and adapter touch separate files, the adapter has a hard compile-time and test-time dependency on the new manifest fields and catalog API. Executing this epic as **one cohesive bounded domain** (`cc0-acoustic-sound-engine-adapter`) across three ordered internal phases eliminates parallel build deadlocks and cross-branch merge friction while keeping verification crisp.

---

## 3. Business & User Lifecycle (State Model)

Two user-facing lifecycles govern this epic's behavior: **Acoustic Engine Activation, Fallback & Re-Activation** and **Per-Note Zone Warmup & Synchronous Fallback**. Internal Web Audio node wiring, single-flight maps, and buffer clones belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Zero-Fetch Cold Boot & Manifest-First Switch:** The acoustic engine starts `Unloaded` with `0` network, cache, or audio-context work. Switching always validates the remote or cached manifest first so HTTP `503`, offline errors, or wrong engine IDs degrade immediately to `Fallback (Fast Offline)`.
2. **Stutter-Free Note Playback & Cache Reuse:** Notes whose recording zone is already decoded play immediately through calibrated gain and brightness hairpins; missing or late-score zones fall back synchronously to built-in audio while warming once in the background. Deactivating preserves decoded zones so switching back is instantaneous.
3. **Clean Cancellation & Terminal Disposal:** Switching away or aborting mid-download cancels in-flight fetches without mutating active audio. Disposing terminates active voices, clears local caches, and leaves shared audio infrastructure intact.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Validate optional velocity and pitch range bounds in remote soundbank manifests |
| **US-2** | **P0** | Phase 1 | Resolve acoustic instrument, velocity layer, pitch zone, and clamped playback rate purely |
| **US-3** | **P0** | Phase 2 | Load, cache, decode, and fall back gracefully in the lazy acoustic engine plugin |
| **US-4** | **P0** | Phase 2 | Shape every acoustic note with musical gain, brightness hairpins, and shared mix bus |
| **US-5** | **P0** | Phase 3 | Register the acoustic engine via dynamic import and isolate its Rollup bundle chunk |
| **US-6** | **P0** | Phase 3 | Verify catalog, DSP, caching, fallback, purity, bundle budget, and oracle gates |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Manifest Zone Bounds Validation):** `SoundbankManifestAsset` in `web/src/playback/core/soundbankManifest.ts` accepts optional `minVelocity`, `maxVelocity`, `minMidi`, and `maxMidi` integers in `[0, 127]`, rejects floats, out-of-range values, and inverted pairs (`min > max`) with `ErrInvalidPlaybackPlan`, allows partial pairs, preserves backward compatibility with existing manifests, and remains `<= 500` lines under `purity.test.ts`.
- **AC-2 (US-2 — Pure Multi-Zone & Multi-Velocity Resolution):** `web/src/playback/core/cc0AcousticCatalog.ts` builds from a validated `cc0-acoustic` manifest (rejecting other engine IDs or empty playable zone sets), normalizes canonical family aliases, returns `undefined` for missing families or invalid pitches, applies the deterministic six-key selection order, clamps playback rate to `[0.25, 4.0]`, and passes `purity.test.ts` (`<= 500` lines, zero forbidden tokens).
- **AC-3 (US-2 — Deduplicated Required Assets):** `Cc0AcousticCatalog.requiredAssetsFor(events)` selects zones by attack velocity, skips unresolved notes without throwing, deduplicates by asset ID, and returns assets in manifest declaration order.
- **AC-4 (US-3 — Two-Stage Activation & Strict Manifest Validation):** `Cc0AcousticEngine` (`id: "cc0-acoustic"`) loads `cc0/manifest.json` (overridable) via `SoundbankLoaderPort` on first activation, rejects non-`cc0-acoustic` manifests with `invalid-manifest`, succeeds with `0` asset fetches and `0` audio-context calls when `events` is empty or cached, and prefetches only missing required zones when `events` is non-empty.
- **AC-5 (US-3 — Cache Reuse, Monotonic Progress & Abort Safety):** Repeated activation after deactivation or offline reload reuses cached manifest and decoded buffers with zero network calls. Streaming multi-zone downloads emit monotonic `onProgress` updates carrying `engineId: "cc0-acoustic"`, deduplicate concurrent per-asset fetches/decodes, clone buffers via `slice(0)` before `decodeAudioData`, and resolve aborted signals to `cancelled` without unhandled rejections.
- **AC-6 (US-3 — HTTP 503, Offline & Partial/Total Zone Fallback):** Manifest HTTP `503`, offline, timeout, or schema failures return typed failures so `SoundEngineRegistry` falls back cleanly to `fast-offline`. Partial zone decode failures still activate when `>= 1` required zone is available (falling back per note), whereas `0` decoded zones or a missing/closed `AudioContext` for needed zones returns a typed failure triggering `fast-offline` fallback.
- **AC-7 (US-4 — Calibrated Gain, Brightness Hairpins & Mix Bus Routing):** Every scheduled acoustic note routes through `AudioBufferSourceNode` -> low-pass `BiquadFilterNode` -> envelope `GainNode` -> `WebAudioPartMixBusAdapter` (part vocal/piano input or master fallback), uses `velocityToMusicalGain` and `velocityToBrightnessScale` (including linear cutoff ramps from start to end velocity), and converts manifest loop sample bounds using `asset.sampleRate` clamped to buffer duration.
- **AC-8 (US-4 — Synchronous Fallback, Background Warmup & Clean Teardown):** `scheduleNote()` is strictly synchronous and delegates missing or undecoded zones immediately to `fallbackVoice` while triggering at most one fenced background decode per asset ID. `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, `deactivate`, and `dispose` stop and disconnect active voices idempotently (zero double-stops), preserve decoded cache on `deactivate`, clear local caches on `dispose`, and never dispose shared container collaborators.
- **AC-9 (US-5 — Lazy Dynamic Registration & Dedicated Rollup Chunk):** `soundEngineRegistry.ts` exports `createLazyCc0AcousticEngineLoader` using dynamic `import("./cc0AcousticEngine")` with zero static acoustic imports. `liveRuntime.ts` registers `"cc0-acoustic"` before `options?.registerSoundEngines` with zero cold-boot network, cache, or `AudioContext` calls, and `web/vite.config.ts` splits `cc0AcousticCatalog` and `cc0AcousticEngine` into a dedicated `cc0-acoustic-*.js` chunk emitted by `npm --prefix web run build`.
- **AC-10 (US-6 — Dedicated Vitest Suites & Guardrail Update):** New Vitest suites in `cc0AcousticCatalog.test.ts` and `cc0AcousticEngine.test.ts` cover AC-1 through AC-9 end-to-end. `soundEngineRegistryAndLoader.test.ts` narrows its static filename guard to `soundfont` only while verifying zero static acoustic imports in `liveRuntime.ts` and `soundEngineRegistry.ts`. `npm --prefix web run typecheck` and `npm --prefix web run test` pass with zero regressions.
- **AC-11 (US-6 — Go Core, Bundle Budgets & Goal Oracle Lift):** `go test -race -count=1 ./pkg/core/...` and `npm --prefix web run build` pass with `>= 4` JS chunks, a dedicated `cc0-acoustic-*.js` chunk, and `web/dist/assets/index-*.js` within `160 KB` raw and `60 KB` gzipped. `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for checks 1, 2, 3, 4 (`check:cc0-acoustic-engine-adapter`), and 7 (`>= 5/8`, `BIZWF_ORACLE_METRIC >= 62.50`).
- **AC-12 (US-6 — Ontology & Charter Path Guardrails):** `web/src/playback/**` imports only `web/src/contracts/**` and itself, `web/src/editor/domain/ports.ts` remains untouched at `15` interfaces, `web/src/main.ts` remains untouched, zero `*soundfont*` source files are introduced, and every changed file stays strictly inside Charter Allowed Paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain (`cc0-acoustic-sound-engine-adapter`)

All changes stay inside `web/src/playback/` and `web/vite.config.ts` across three ordered internal phases, leaving Go core, engraving, editor UI, and entry boot untouched.

| Phase | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `core/soundbankManifest.ts`, `core/cc0AcousticCatalog.ts`, `core/__tests__/cc0AcousticCatalog.test.ts` | Zone-bounds schema, pure multi-velocity catalog, purity-compliant unit tests |
| **Phase 2** | `adapters/cc0AcousticEngine.ts`, `adapters/__tests__/cc0AcousticEngine.test.ts` | Lazy engine plugin, DSP hairpins, Cache API/abort/fallback tests |
| **Phase 3** | `adapters/soundEngineRegistry.ts`, `liveRuntime.ts`, `index.ts`, `web/vite.config.ts`, `soundEngineRegistryAndLoader.test.ts` | Dynamic import loader, lazy registration, chunk split, guardrail update |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-pluggable-soundbanks-oracle.sh` | `5/8` checks (`62.50%`) | Checks 1, 2, 3, 4, 7 `PASS` |
| **Cold Boot** | Boot fetches, cache opens, entry delta | `0` fetches, `0` cache, `0 B` delta | `index-*.js <= 160 KB` raw, `<= 60 KB` gz |
| **Chunk Split** | Lazy acoustic bundle artifact | Dedicated `cc0-acoustic-*.js` | `>= 4` total JS chunks |
| **Core Purity** | `soundbankManifest.ts` & `cc0AcousticCatalog.ts` | `~360` and `~220` LOC | `<= 500` LOC each (`purity.test.ts`) |
| **Pitch Shift** | Clamped sample playback rate | Exact pitch within `±2` octaves | Clamped strictly to `[0.25, 4.0]` |
| **Editor Ports** | `web/src/editor/domain/ports.ts` | Untouched (`15` interfaces) | Exact match `15` interfaces |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Implement the pure multi-zone catalog and Web Audio sampler adapter directly on Web Platform primitives (`AudioBufferSourceNode`, `BiquadFilterNode`, `GainNode`, `decodeAudioData`, `AbortController`, dynamic `import()`) plus `jiwa`'s existing `LazySoundbankLoader` and `WebAudioPartMixBusAdapter`. Zero new npm dependencies are required, keeping bundle size minimal while reserving SoundFont parsing libraries for Epic 4.
- **Externalized Asset Configuration (`12-Factor III`):** Remote manifest and sample assets resolve strictly through `SoundbankLoaderPort` (configured via `VITE_SOUNDBANK_BASE_URL` or runtime override, defaulting to `https://edCariadhy.github.io/jiwa-soundbanks/`), committing zero binary audio assets to the repository.
- **Strict Charter & Option B Guardrails:** Zero edits to `pkg/core/**`, `web/public/audio/**`, `web/src/editor/**`, `web/src/main.ts`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
