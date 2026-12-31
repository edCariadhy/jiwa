# 01. Destination Document — `studio-sampler-and-hall-reverb`

> **Epic:** `studio-sampler-and-hall-reverb` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, `.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`, Vertical Epic 2 of 4)  
> **Workflow Track:** `--type swe` (multi-adapter Web Audio runtime architecture spanning lazy studio sample loading, expressive multi-family voice rendering, stereo `ConvolverNode` hall reverb mix-bus routing, and backwards-compatible `WebAudioPlayer` wiring)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`

- **Goal:** `natural-sampled-orchestral-and-choir-playback` (`.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`)
- **Rationale:** Implements Vertical Epic 2 of 4 for goal `natural-sampled-orchestral-and-choir-playback`: adds the lazy-loaded, cache-busted `StudioSample` bank loader, expressive `StudioSampleVoiceAdapter` (attack/release shaping, velocity-sensitive low-pass warmth, smooth legato/crossfade transitions, and zero-latency fallback to `HybridSampleVoiceAdapter`/`SynthFallbackVoiceAdapter`), and a real Web Audio `ConvolverNode` (`createConvolver`) stereo concert-hall reverb send bus on `WebAudioPartMixBusAdapter`. Turns `check:orchestral-and-choir-sampler-contracts` green (`3/6 -> 4/6`) without blocking `< 300ms` cold boot or breaking existing `PlaybackPort` contracts, setting up clean runtime seams for Epic 3 (offline natural WAV stem export) and Epic 4 (UI mode toggle + Playwright E2E).

## Target Paths

- `web/src/playback/ports.ts`
- `web/src/playback/config.ts`
- `web/src/playback/adapters/partMixBus.ts`
- `web/src/playback/adapters/studioSampleLoader.ts`
- `web/src/playback/adapters/studioSampleVoice.ts`
- `web/src/playback/webAudioPlayer.ts`
- `web/src/playback/index.ts`
- `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`

## Verification Criteria

- `web/src/playback/adapters/studioSampleLoader.ts` implements lazy, non-blocking loading and decoding of `web/public/audio/studio-bank.json` (via `StudioBankCatalog`), cache-busted relative local studio zone WAVs (`?v=<sha256>`, zero external/CDN URLs), and the stereo concert-hall impulse response buffer with loop-continuity verification and safe timeout/error handling.
- `web/src/playback/adapters/studioSampleVoice.ts` implements `StudioSampleVoiceAdapter` covering choir (`vocal`), `strings`, `brass`, `woodwind`, `piano`, and `organ` with expressive attack/release shaping, velocity-sensitive low-pass warmth, smooth legato/crossfade voice transitions, and instantaneous zero-latency fallback to `HybridSampleVoiceAdapter`/`SynthFallbackVoiceAdapter` before studio assets finish loading or when studio mode is disabled.
- `web/src/playback/adapters/partMixBus.ts` wires a Web Audio `ConvolverNode` (via `ctx.createConvolver()`) stereo concert-hall reverb bus with configurable per-part dry/wet reverb sends, deterministic fallback IR generation when the decoded IR buffer is not yet loaded, clean teardown on `dispose()`, and graceful degradation when `AudioContext` lacks `createConvolver`.
- `web/src/playback/webAudioPlayer.ts`, `web/src/playback/config.ts`, `web/src/playback/ports.ts`, and `web/src/playback/index.ts` wire the `StudioSample` loader, voice adapter, and hall reverb cleanly with optional/backwards-compatible `WebAudioPlayerDeps` and a quality mode toggle hook without blocking startup or regressing cold boot (`< 300ms`).
- `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` verifies `StudioSample` lazy loading, relative-URL enforcement, instant fallback prior to decode completion, velocity-sensitive warmth + legato crossfade scheduling, `ConvolverNode` creation/dry-wet routing/teardown, and zero-double-stop safety.
- `npm --prefix web run typecheck && npm --prefix web run test` passes with zero regressions, and `./scripts/goal-natural-playback-oracle.sh` reports `check:orchestral-and-choir-sampler-contracts` passing (`4/6` checks green, `66.67%`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
Epic 1 (`studio-sample-bank-and-manifest`) shipped the offline CC0-1.0 Studio Sample Bank (`web/public/audio/studio-bank.json`, 26 multi-zone WAVs across `choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`, `percussion`, plus stereo `studio/ir-concert-hall.wav` = `775,162 B`) and the pure `StudioBankCatalog` parser. However, the live Web Audio playback runtime still cannot use any of it:
1. **No Lazy Studio Bank Loader:** `FetchWebAudioSampleLoader` only loads the 18-asset fast-boot pack (`manifest.json` v2.0). Nothing fetches `studio-bank.json`, decodes studio zone WAVs on demand, or decodes `studio/ir-concert-hall.wav` without blocking cold boot.
2. **Orchestral Families Fall Back to Oscillators & Lack Expressive Shaping:** `HybridSampleVoiceAdapter` only renders `vocal` and `piano` sample layers and delegates `strings`, `brass`, `woodwind`, and `organ` directly to `SynthFallbackVoiceAdapter`. There is no multi-family `StudioSampleVoiceAdapter` with family-tailored attack/release envelopes, velocity-sensitive low-pass warmth, smooth legato/crossfade transitions, or seamless zero-latency fallback while studio buffers decode.
3. **Dry Mix Bus with No Concert-Hall Spatialization:** `WebAudioPartMixBusAdapter` routes every part directly from `depthGain`/`panner` into the master `DynamicsCompressorNode` with zero `ConvolverNode` reverb send, leaving choir and orchestral playback flat and dry.
4. **No Quality Mode Seam for Downstream Epics:** `WebAudioPlayer` and `PlaybackConfig` expose no runtime quality-mode hook (`fast-offline` vs. `studio-samples`) or non-blocking background studio prefetch, blocking Epic 3 (natural offline WAV stem export) and Epic 4 (editor mode selector + Playwright E2E).

### Target Outcome & Measurable Exit Criteria
Wire the end-to-end runtime `StudioSample` loader, expressive `StudioSampleVoiceAdapter`, and stereo `ConvolverNode` concert-hall reverb bus into `web/src/playback/`, turning `check:orchestral-and-choir-sampler-contracts` green (`3/6 -> 4/6`) with zero cold-boot or contract regressions.

- **Measurable Exit Criteria:**
  1. **Segregated Ports & Config (`web/src/playback/ports.ts`, `web/src/playback/config.ts`):**
     - Add narrow, ISP-compliant port interfaces (`StudioSampleLoaderPort`, `HallReverbBusPort`, and `PlaybackQualityMode = "fast-offline" | "studio-samples"`) without mutating existing `SampleLoaderPort`, `PartMixBusPort`, `VoiceRendererPort`, or `web/src/contracts/playback.ts`.
     - Extend `PlaybackConfig` / `resolvePlaybackConfig` with backwards-compatible studio & reverb defaults (e.g., `qualityMode`, `studioManifestFile`, `studioDecodeTimeoutMs`, `reverbWetGain`) while keeping startup zero-fetch by default unless/until studio mode is activated.
  2. **Lazy, Cache-Busted Studio Loader (`web/src/playback/adapters/studioSampleLoader.ts`):**
     - Lazily fetches `studio-bank.json` from `audioBaseUrl` (never in constructor or app boot), parses and validates it with `StudioBankCatalog.parse(...)`, and decodes requested family zones + `impulseResponse` on demand using cache-busted relative local URLs (`?v=<sha256>`).
     - Rejects any non-relative/external URL, validates `< 0.005` loop continuity on looped zones (`choir`, `strings`, `brass`, `woodwinds`, `organ`), enforces `AbortController` timeout + error containment, deduplicates in-flight decodes, and clears caches safely on `dispose()`.
  3. **Expressive Multi-Family Sampler with Instant Fallback (`web/src/playback/adapters/studioSampleVoice.ts`):**
     - Implements `StudioSampleVoiceAdapter` (`VoiceRendererPort`) covering all six `InstrumentKind`s (`vocal -> choir`, `strings`, `brass`, `woodwind -> woodwinds`, `piano`, `organ`) via `StudioBankCatalog.mapInstrumentMidi(...)`.
     - Shapes each studio voice with family-appropriate attack/release envelopes (honoring `cmd.timbre` when present), velocity-sensitive low-pass warmth (`BiquadFilterNode`), and smooth legato/crossfade release of overlapping or immediately adjacent notes on the same `(partId, voiceSlot)`.
     - Falls back instantaneously (zero async wait) to `HybridSampleVoiceAdapter` / `SynthFallbackVoiceAdapter` when studio mode is disabled, the catalog is not yet loaded, or the target zone buffer is not yet decoded; guarantees zero double-stop exceptions across `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, and `onended`.
  4. **Stereo `ConvolverNode` Concert-Hall Reverb Bus (`web/src/playback/adapters/partMixBus.ts`):**
     - Implements `HallReverbBusPort` on `WebAudioPartMixBusAdapter`, allocating a shared stereo `ConvolverNode` (`ctx.createConvolver()`) + wet return gain feeding the master bus, with configurable per-part dry/wet reverb send gains (post-panner/depth).
     - Generates a deterministic synthetic stereo concert-hall IR fallback when reverb is enabled before `studio/ir-concert-hall.wav` finishes decoding, seamlessly swaps in the decoded IR buffer when `setReverbImpulseResponse(buffer)` is called, disconnects/cleans all reverb nodes on `dispose()`, and degrades cleanly without throwing when `ctx.createConvolver` is unavailable.
  5. **Backwards-Compatible Wiring & Quality Toggle (`web/src/playback/webAudioPlayer.ts`, `web/src/playback/index.ts`):**
     - `WebAudioPlayerDeps` accepts optional `studioSampleLoader`, `studioVoice`, and `mixBus: PartMixBusPort & Partial<TimbreFormantBusPort> & Partial<HallReverbBusPort>` so all existing harnesses (`harness.ts`, `webAudioPlayer.contract.test.ts`) compile and pass unchanged.
     - `WebAudioPlayer` exposes `getQualityMode()`, `setQualityMode(mode)`, and `onQualityModeChange(cb)` (and `createWebAudioPlayer` wires the studio loader, studio voice adapter, and hall reverb bus), triggering non-blocking background prefetch of required studio zones + concert-hall IR when `studio-samples` mode is active without blocking `play()` or cold boot (`< 300ms`).
  6. **Unit Tests & Oracle Gate (`web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`):**
     - Covers lazy studio bank loading, relative `?v=<sha256>` URL enforcement, timeout/decode-error containment, instant fallback prior to decode completion, expressive velocity-sensitive warmth + legato crossfade scheduling, `ConvolverNode` creation / dry-wet routing / fallback IR / decoded IR swap / graceful missing-`createConvolver` degradation / `dispose()` teardown, and zero-double-stop safety.
     - `npm --prefix web run typecheck && npm --prefix web run test` passes with zero regressions, and `./scripts/goal-natural-playback-oracle.sh` reports `4/6` checks green (`66.67%`, adding `check:orchestral-and-choir-sampler-contracts`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Spans four tightly coupled runtime components (`ports.ts`/`config.ts`, `studioSampleLoader.ts`, `studioSampleVoice.ts`, `partMixBus.ts` + `webAudioPlayer.ts`) with real Web Audio graph invariants, async loading races, and backwards-compatibility contracts that benefit from structured PRD, test-fixture, and TRD-I/C4 design before implementation.
- **`dev_needed: true` | `fe_needed: false`**: Pure TypeScript Web Audio runtime adapters and unit tests; zero DOM, CSS, or editor UI changes (UI quality selector is deferred to Epic 4).
- **`state_diagram_needed: true`**: Justified by genuine stateful lifecycles and async transition boundaries:
  1. `StudioSampleLoader` lifecycle: `unloaded -> loading -> ready | degraded -> disposed` (handling concurrent `ensureLoaded` calls, partial zone availability, timeout/error fallback, and disposal mid-fetch).
  2. `WebAudioPlayer` quality-mode & reverb IR promotion lifecycle: `fast-offline <-> studio-samples` (instant fallback playback while studio assets decode in background -> seamless hot promotion of decoded voice zones and decoded stereo IR over synthetic fallback IR).

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/playback/webAudioPlayer.ts`, `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/index.ts`, `web/src/playback/adapters/{partMixBus,sampleLoader,hybridVoiceRenderer,webAudioSession}.ts`, `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts`, `web/src/playback/__tests__/harness.ts`, and `scripts/goal-natural-playback-oracle.sh` surfaced **six concrete engineering constraints**:

1. **Existing `AudioContext` Test Doubles Lack `createConvolver` (`loaderAndMixBus.test.ts:40-84`):**
   - *Empirical finding:* `createFakeAudioEnv()` in `web/src/playback/adapters/__tests__/loaderAndMixBus.test.ts` mocks `createGain`, `createBiquadFilter`, `createStereoPanner`, and `createDynamicsCompressor`, but does **not** define `createConvolver`. Unconditionally calling `ctx.createConvolver()` in `WebAudioPartMixBusAdapter` will immediately break existing unit tests.
   - *Decision:* Guard convolver creation behind `typeof ctx.createConvolver === "function"`. When absent (or when reverb wet gain is `0`), `WebAudioPartMixBusAdapter` routes dry signal identically to today and reports reverb status cleanly in telemetry with zero exceptions.
2. **Strict Interface Segregation (`ports.ts`) & Frozen `PlaybackPort` (`web/src/contracts/playback.ts`):**
   - *Empirical finding:* `web/src/playback/__tests__/harness.ts` implements `SampleLoaderPort` and `PartMixBusPort & TimbreFormantBusPort` directly and constructs `WebAudioPlayer` with the current 10-field `WebAudioPlayerDeps`. Adding required methods to `SampleLoaderPort`, `PartMixBusPort`, or `WebAudioPlayerDeps` would break existing harnesses and violate ISP.
   - *Decision:* Define segregated `StudioSampleLoaderPort` and `HallReverbBusPort` interfaces in `ports.ts`, keep new `WebAudioPlayerDeps` fields optional (`studioSampleLoader?`, `studioVoice?`, `mixBus: PartMixBusPort & Partial<TimbreFormantBusPort> & Partial<HallReverbBusPort>`), and leave `web/src/contracts/playback.ts` untouched.
3. **Cold Boot `< 300ms` & Zero Startup Studio Fetch (`gate2Parity.test.ts` & Charter):**
   - *Empirical finding:* `studio-bank.json` + 27 WAVs total `775,162 B`. Fetching or awaiting them during `createWebAudioPlayer()` or `prepareBackendAndClock()` inside `play()` would violate the `< 300ms` cold-boot budget and stall first-note playback on slow devices.
   - *Decision:* `studioSampleLoader` MUST NEVER be awaited in `prepareBackendAndClock()`. First `play()` starts immediately via `HybridSampleVoiceAdapter`/`SynthFallbackVoiceAdapter` and fires a non-blocking background prefetch for the active plan's required studio zones + concert-hall IR. As each zone and IR finishes decoding, subsequent scheduled notes and the reverb bus promote seamlessly.
4. **Canonical Reuse of Epic 1's `StudioBankCatalog` & Relative `?v=<sha256>` Guard:**
   - *Empirical finding:* `web/src/playback/core/studioBankCatalog.ts` already implements `StudioBankCatalog.parse()`, `mapInstrumentMidi()`, `requiredZonesFor()`, `isValidRelativeCacheBustedUrl()`, and `impulseResponseAssetPath(baseUrl)`. Duplicating manifest parsing or MIDI-to-zone mapping inside `studioSampleLoader.ts` or `studioSampleVoice.ts` would risk drift and bloat.
   - *Decision:* Both `studioSampleLoader.ts` and `studioSampleVoice.ts` MUST delegate all manifest validation, URL resolution, and pitch-to-zone math to `StudioBankCatalog` (and reuse `verifyLoopContinuity` from `web/src/playback/core/silenceTrim.ts` for looped studio zones).
5. **Zero-Double-Stop & Voice-Ownership Invariants (`hybridVoiceRenderer.ts`, `voices.test.ts`):**
   - *Empirical finding:* `WebAudioPlayer` calls `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` during hot-swaps, seeks, and loop wraps. Adding legato crossfade between consecutive notes on the same `(partId, voiceSlot)` introduces a second path that stops a still-active voice, creating double-stop risk if `stopped` guards are not unified.
   - *Decision:* Track every active studio voice in `StudioSampleVoiceAdapter` with a single idempotent `stopped` flag and `try/catch` around `source.stop()` and `node.disconnect()`, and forward `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` cleanly to the fallback delegate (`HybridSampleVoiceAdapter` / `SynthFallbackVoiceAdapter`) so no orphaned voices ever leak.
6. **Oracle Contract Token Check (`scripts/goal-natural-playback-oracle.sh:104-121`):**
   - *Empirical finding:* `check:orchestral-and-choir-sampler-contracts` scans all non-test `.ts` files under `web/src/playback/` for the exact tokens `StudioSample`, `ConvolverNode`, and `createConvolver`.
   - *Decision:* Keep canonical naming (`StudioSampleLoader`, `StudioSampleVoiceAdapter`, typed `ConvolverNode` field, and `ctx.createConvolver()` call) in the non-test adapter files so the oracle contract passes naturally via real implementation.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - Segregated ports (`StudioSampleLoaderPort`, `HallReverbBusPort`, `PlaybackQualityMode`) in `web/src/playback/ports.ts` and config extensions in `web/src/playback/config.ts`.
  - `web/src/playback/adapters/studioSampleLoader.ts` (lazy manifest + zone + IR fetcher/decoder with relative `?v=<sha256>` enforcement, loop-continuity check, timeout/error containment, and disposal).
  - `web/src/playback/adapters/studioSampleVoice.ts` (`StudioSampleVoiceAdapter` with all 6 `InstrumentKind`s, attack/release shaping, velocity-sensitive low-pass warmth, legato/crossfade transitions, instant fallback, and zero-double-stop safety).
  - `web/src/playback/adapters/partMixBus.ts` (stereo `ConvolverNode` concert-hall reverb send bus, per-part dry/wet sends, deterministic fallback stereo IR, decoded IR hot-swap, graceful missing-`createConvolver` degradation, and `dispose()` teardown).
  - Backwards-compatible wiring and quality-mode toggle hook in `web/src/playback/webAudioPlayer.ts` and exports in `web/src/playback/index.ts`.
  - Comprehensive Vitest unit test suite in `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`.
- **Explicitly Out of Scope (Non-Goals — Deferred to Epics 3–4):**
  - Offline PCM16 `.wav` stem export integration (`stemExporter.ts` / `naturalStudioPlayback.test.ts`) — Epic 3.
  - Editor UI quality mode selector (`web/src/editor/**`, `web/src/styles/**`) and Playwright E2E (`web/e2e/natural-playback.spec.ts`) — Epic 4.
  - Any edits to `pkg/core/**`, `web/src/contracts/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, or any Forbidden/Protected paths.

---

## Acceptance & Verification

1. **Gate 1 — TypeScript Typecheck & Full Unit Test Suite:**
   - `npm --prefix web run typecheck && npm --prefix web run test` exits `0` with zero regressions across existing suites (`loaderAndMixBus.test.ts`, `voices.test.ts`, `webAudioPlayer.contract.test.ts`, `gate3.hotswap.test.ts`, `purity.test.ts`, `studioBankCatalog.test.ts`, `gate2Parity.test.ts`) and the new `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`.
2. **Gate 2 — Studio Sampler & Reverb Behavioral Verification:**
   - `studioSampleAndReverb.test.ts` deterministically verifies: lazy non-blocking studio load + relative `?v=<sha256>` enforcement + timeout/error containment, instantaneous fallback before decode completion and when studio mode is disabled, all 6 `InstrumentKind` families + velocity-sensitive low-pass warmth + legato crossfade, `ConvolverNode` stereo hall reverb creation + dry/wet routing + fallback IR + decoded IR promotion + missing-`createConvolver` degradation + `dispose()` teardown, and zero-double-stop safety.
3. **Gate 3 — Goal Oracle Progress & Charter Path Guardrails:**
   - `./scripts/goal-natural-playback-oracle.sh` reports `4/6` checks green (`66.67%`: `check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:orchestral-and-choir-sampler-contracts`, `check:web-typecheck-and-unit-tests`), and `git status` confirms all modified/created files are strictly inside Allowed Paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - web-audio-sampler-and-dsp-architect   # Designs lazy non-blocking StudioSampleLoader (StudioBankCatalog integration, relative ?v=<sha256> enforcement, loop continuity, timeout/dispose safety) and expressive StudioSampleVoiceAdapter (6-family envelopes, velocity-sensitive low-pass warmth, legato/crossfade transitions, zero-double-stop safety, instant fallback)
  - reverb-routing-and-mix-bus-engineer   # Designs stereo ConvolverNode (createConvolver) concert-hall reverb send bus on WebAudioPartMixBusAdapter, per-part dry/wet send topology, deterministic fallback stereo IR generation, seamless decoded IR swap, clean dispose() teardown, and graceful degradation when createConvolver is absent
  - playback-contracts-and-fallback-tester # Guards ISP in ports.ts, backwards-compatible WebAudioPlayerDeps and frozen PlaybackPort contracts, < 300ms cold-boot non-blocking prefetch lifecycle, state transition invariants, and deterministic Vitest coverage in studioSampleAndReverb.test.ts
```
