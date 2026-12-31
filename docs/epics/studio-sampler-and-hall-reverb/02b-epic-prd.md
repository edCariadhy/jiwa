# 02b. Epic PRD — `studio-sampler-and-hall-reverb`

> **Epic:** `studio-sampler-and-hall-reverb` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 2 of 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:natural-sampled-orchestral-and-choir-playback`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`  
> **Planned Bounded Domain:** `web-studio-sampler-reverb` (`web/src/playback/**`, ordered in 3 internal implementation phases)  
> **Research Council Roster:** Product Manager, Software Architect, Web Audio Sampler & DSP Architect, Reverb Routing & Mix Bus Engineer, Playback Contracts & Fallback Tester

---

## In Three Sentences

Today `jiwa` ships an offline studio sample bank and stereo concert-hall impulse response, yet live playback still renders orchestral parts with dry oscillators. This epic adds a lazy cache-busted studio sample loader, an expressive six-family voice renderer with velocity warmth and legato crossfades, and a shared stereo hall reverb bus behind a runtime quality switch. Playback starts immediately with instant fallback, keeping cold boot under 300 milliseconds while leaving clean seams for offline stem export and editor controls.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance natural playback oracle from `3/6` (`50.0%`) to `4/6` (`66.67%`) |
| **Default Boot Mode** | `fast-offline` default, zero startup studio fetches, cold boot `< 300ms` |
| **Studio Sampler** | Lazy 6-family sample loader and voice adapter with instant fallback |
| **Hall Reverb Bus** | Shared stereo `ConvolverNode` aux send, synthetic fallback IR, decoded hot-swap |
| **Contract Safety** | Segregated `<= 4`-method ports, frozen `PlaybackPort`, zero `core/session.ts` edits |
| **Out of Scope** | Offline WAV stem export (Epic 3), editor UI toggle and E2E (Epic 4), Go core |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 1 (`studio-sample-bank-and-manifest`) shipped the offline CC0-1.0 studio sample bank (`web/public/audio/studio-bank.json`, 26 zone WAVs, and stereo `studio/ir-concert-hall.wav` totaling 775,162 bytes) plus the pure catalog parser (`StudioBankCatalog`), moving the goal oracle to `3/6` (`50.0%`). Four live runtime gaps keep orchestral and choral playback synthetic and dry:

1. **No lazy studio loader:** The existing sample loader fetches only the 18-asset fast-boot pack (`manifest.json`). Nothing fetches `studio-bank.json`, decodes studio zone WAVs on demand, or decodes the stereo concert-hall impulse response in the background.
2. **Orchestral families remain oscillator-only:** The hybrid voice renderer plays samples only for vocal and piano layers, delegating strings, brass, woodwind, and organ straight to two-oscillator synthesis without family-tailored envelopes, velocity warmth, or smooth legato crossfades.
3. **Dry mix bus with no concert hall:** The part mix bus routes every channel directly from depth and panning into the master compressor with zero convolution reverb send, leaving choir and strings flat.
4. **No runtime quality seam:** The web audio player and playback configuration expose no quality-mode switch or non-blocking studio prefetch lifecycle for downstream stem export (Epic 3) and editor controls (Epic 4).

### Concrete Worked Example (Switching a String Quartet + Choir Score to Studio Mode)

1. **Cold boot with zero studio fetch:** Choir director "Sari" opens a four-part choir and string quartet score in `jiwa`. The playback engine starts in `fast-offline` mode with zero studio network fetches and zero convolver allocation, preserving `< 300ms` cold boot.
2. **Activate studio quality and press Play immediately:** Studio mode is enabled via `setQualityMode("studio-samples")` (or `?audio=studio`) and Sari presses Play. Transport begins immediately with zero wait: the first notes render cleanly via the instant fallback chain while a deterministic 1.1-second synthetic stereo hall impulse response warms the mix bus.
3. **Background decode promotes seamlessly:** Without pausing transport, the lazy loader fetches `./audio/studio-bank.json`, validates relative `?v=<sha256>` paths, verifies loop continuity (`< 0.005`) on sustained zones, and decodes the active choir, strings, and concert-hall IR buffers.
4. **Hear expressive six-family playback in the hall:** As zones finish decoding, subsequent notes promote automatically to expressive studio voices with velocity-sensitive low-pass warmth, smooth same-slot legato crossfades, and decoded stereo hall reverb (`0.30` master wet return with family sends from `0.22` piano to `0.44` organ).
5. **Toggle back to Fast Offline or dispose cleanly:** When Sari switches back to `fast-offline`, stale background fetches are invalidated, hall reverb ramps smoothly to `0`, and every still-ringing studio voice responds cleanly to pause, seek, or stop with zero double-stop errors or leaked subscribers.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir & Ensemble Director ("Sari")** | Desktop or mobile browser | Hear warm, realistic choir and orchestral playback offline with instant start | Expressive 6-family studio sampler, hall reverb, 0ms startup fallback |
| **Audio & Stem Engineer ("Raka")** | TypeScript playback layer | Reuse studio expression and reverb defaults in Epic 3 offline WAV export | Pure numeric expression/reverb seams and `StudioSampleLoaderPort` |
| **Editor UI Maintainer ("Dian")** | Editor settings (Epic 4) | Bind a subtle quality mode toggle without rewriting player internals | Typed `PlaybackQualityPort` (`get`, `set`, `onChange`) on `WebAudioPlayer` |

### North-Star Measurable Exit Criteria

1. **Segregated Ports & Backwards-Compatible Config:** `ports.ts` adds narrow `<= 4`-method interfaces (`StudioSampleLoaderPort`, `HallReverbBusPort`, `PlaybackQualityPort`) with zero mutations to existing port interfaces or `web/src/contracts/playback.ts`, while `config.ts` defaults to `fast-offline` and respects `forceSynth` precedence.
2. **Lazy Studio Loader & Expressive 6-Family Voice Renderer:** `studioSampleLoader.ts` and `studioSampleVoice.ts` deliver strict relative `?v=<sha256>` loading, resampled loop-continuity checks, velocity warmth, chord-safe legato crossfades, instant fallback, and zero-double-stop safety.
3. **Stereo Concert-Hall Reverb & Graceful Degradation:** `partMixBus.ts` wires a lazy shared `ConvolverNode` aux send with deterministic synthetic stereo fallback IR, decoded IR hot-swap, clean teardown, and zero exceptions when `createConvolver` is absent.
4. **Green Tests & Oracle Advancement (`4/6` = `66.67%`):** `npm --prefix web run typecheck && npm --prefix web run test` passes with new `studioSampleAndReverb.test.ts` and zero regressions, and `./scripts/goal-natural-playback-oracle.sh` turns `check:orchestral-and-choir-sampler-contracts` green (`4/6`).

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `web/src/playback/**`, `web/src/contracts/playback.ts`, `web/public/audio/studio-bank.json`, existing Vitest harnesses (`loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`, `harness.ts`, `purity.test.ts`, `webAudioPlayer.contract.test.ts`), and `scripts/goal-natural-playback-oracle.sh`. Six binding decisions below resolve **ten concrete engineering traps** surfaced by the audit.

### Decision 1: Segregated ISP Ports & Backwards-Compatible Config (`ports.ts`, `config.ts`)

Every existing interface in `web/src/playback/ports.ts` has `<= 4` methods, and `web/src/contracts/playback.ts` is frozen. Adding required fields to `SampleLoaderPort`, `PartMixBusPort`, `VoiceRendererPort`, or `WebAudioPlayerDeps` would break `harness.ts` and existing contract suites.

| New Port Interface (`ports.ts`) | Methods (`<= 4`) | Responsibility |
| :--- | :---: | :--- |
| **`StudioSampleLoaderPort`** | `prefetchForEvents`, `resolveZoneAsset`, `getImpulseResponse`, `dispose` | Lazy background bank prefetch, sync zone lookup, stereo IR getter, teardown |
| **`HallReverbBusPort`** | `setReverbWetGain`, `setPartReverbSend`, `setReverbImpulseResponse`, `getReverbTelemetry` | Master wet gain (0 disables), per-part send, IR hot-swap, telemetry |
| **`PlaybackQualityPort`** | `getQualityMode`, `setQualityMode`, `onQualityModeChange` | Runtime quality toggle (`fast-offline` or `studio-samples`) for Epic 4 |

- **Config defaults & query precedence (`config.ts`):** Extend `PlaybackConfig` and `resolvePlaybackConfig` with `qualityMode: "fast-offline"`, `studioManifestFile: "studio-bank.json"`, `studioDecodeTimeoutMs: 4000`, and `reverbWetGain: 0.30` (clamped `[0, 1]`, non-finite coerced to `0`).
- **Precedence rule:** Resolve `forceSynth` first (`overrides.forceSynth` or `?audio=synth`). Whenever `forceSynth === true`, lock `qualityMode` to `"fast-offline"` with zero studio fetches; otherwise honor `overrides.qualityMode`, then `?audio=studio` or `?quality=studio-samples|fast-offline`, then default `"fast-offline"`.

### Decision 2: Lazy, Non-Blocking `StudioSampleLoader` (`adapters/studioSampleLoader.ts`)

Constructing `StudioSampleLoader` must perform zero `fetch()` calls and zero `AudioContext` accesses so cold boot stays `< 300ms`. All manifest parsing and pitch-to-zone planning delegate directly to Epic 1's `StudioBankCatalog`.

- **Strict relative `?v=<sha256>` security:** Validate both the manifest path (no scheme, `//`, leading `/`, `\`, `#`, or `..`) and every resolved zone or IR path via `isValidRelativeCacheBustedUrl(...)` before invoking `fetchFn`. Reject violations with `{ ok: false, reason: "invalid-url", detail }` and zero network calls.
- **Resampled loop-continuity verification (Trap resolved):** Browsers resample 22,050 Hz WAVs to hardware rates (44.1 or 48 kHz) inside `decodeAudioData`. Run `verifyLoopContinuity` strictly on looped zones (`zone.loop === true`: choir, strings, brass, woodwinds, organ), scaling `loopStartSample` and `loopEndSample` by `decoded.sampleRate / zone.sampleRate` and rejecting `delta >= maxLoopDiscontinuity` (`0.005`) with `reason: "loop-discontinuity"`. Skip loop checks on one-shots (`piano`, `percussion`), and require `decoded.numberOfChannels >= 2` and `length > 0` for the stereo IR (`reason: "decode-error"` otherwise).
- **Ref-counted in-flight dedupe & mid-fetch disposal (Trap resolved):** Deduplicate concurrent loads for manifest, `(family, zoneId)`, and IR via ref-counted entries (`{ promise, controller, waiters }`). Racing a caller timeout decrements `waiters` and aborts `controller` only when `waiters === 0`, preventing a short-timeout caller from aborting a concurrent longer-timeout caller. Use `Promise.allSettled` across zone batches so partial availability succeeds incrementally, recover cleanly from `degraded` on subsequent retries, and re-check `this.disposed` after every `await` so late decode completions never resurrect cleared caches or emit unhandled rejections.

### Decision 3: Expressive 6-Family `StudioSampleVoiceAdapter` (`adapters/studioSampleVoice.ts`)

`StudioSampleVoiceAdapter` implements `VoiceRendererPort` across all six `InstrumentKind`s via `catalog.mapInstrumentMidi(effectiveInstrument, cmd.midiPitch)` where `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument`.

| Instrument -> Studio Family | Bus Input | Loop | Base Attack / Release |
| :--- | :--- | :---: | :--- |
| **`vocal` -> `choir`** | `vocalInput` (+ optional piano lead) | Yes | `45 ms` / `240 ms` |
| **`strings` -> `strings`** | `pianoInput` | Yes | `65 ms` / `280 ms` |
| **`brass` -> `brass`** | `pianoInput` | Yes | `38 ms` / `200 ms` |
| **`woodwind` -> `woodwinds`** | `pianoInput` | Yes | `24 ms` / `130 ms` |
| **`piano` -> `piano`** | `pianoInput` | No | `4 ms` / `220 ms` |
| **`organ` -> `organ`** | `pianoInput` | Yes | `12 ms` / `180 ms` |

- **Non-vocal bus routing (Trap resolved):** `WebAudioPartMixBusAdapter` wires `vocalInput` through the 3-band formant bank solely for vocal roles; routing non-vocal instruments to `vocalInput` produces silence. Route `effectiveInstrument === "vocal"` to `inputs.vocalInput` (plus an optional decoded studio piano layer to `inputs.pianoInput` when `!cmd.timbre` so Spotlight Lead Blend continues working), and route all five non-vocal families to `inputs.pianoInput` (falling back to `mixBus.getMasterNode()`).
- **Velocity-sensitive low-pass warmth & timbre honor:** Insert a per-voice low-pass `BiquadFilterNode` between `AudioBufferSourceNode` and the envelope `GainNode` (allocated **last** to preserve the `createdGains.at(-1)` invariant). High-velocity notes schedule strictly higher cutoff frequencies than soft notes, hairpins (`endVelocity !== velocity`) ramp filter frequency to `endCutoffHz` at `noteEndSec`, and when `cmd.timbre` is present, attack/release, brightness, warmth, and optional sine LFO vibrato honor `TimbreProfileVO.fromDTO(cmd.timbre)`.
- **Lookahead-safe, chord-preserving legato crossfade (Traps resolved):** Track active studio voices per `${cmd.partId}:${cmd.voiceSlot}` array. Trigger legato crossfade only on strictly earlier overlapping or adjacent voices (`cmd.audioStartSec > prev.audioStartSec + 1e-4` and `cmd.audioStartSec <= prev.noteEndSec + 0.025`), preserving simultaneous chord tones (e.g., piano C4+E4+G4). Compute `fadeStart = Math.max(now, Math.min(cmd.audioStartSec, prev.noteEndSec))`, anchor `prev` at its analytical gain at `fadeStart`, ramp `prev` down over `15–40ms` while matching incoming attack, and keep `prev` registered in `activeVoices` without invoking a second `source.stop()` so `stopAll()` and `onended` remain double-stop-safe.
- **Instant zero-latency fallback & delegate forwarding:** When studio mode is disabled, catalog is unloaded, or the target zone is not yet decoded, delegate synchronously (zero `await`s) to `fallbackVoice`. Unify every studio voice termination behind one idempotent `stopped` guard (`try/catch` around `stop()` and `disconnect()`), silence unstarted future voices cleanly, and always forward `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` to `fallbackVoice`.

### Decision 4: Stereo `ConvolverNode` Concert-Hall Reverb Bus (`adapters/partMixBus.ts`)

`WebAudioPartMixBusAdapter` implements `HallReverbBusPort` alongside `PartMixBusPort` and `TimbreFormantBusPort` using a parallel post-stage aux send/return topology. Each part's `stageOut` (`panner ?? depthGain`) feeds `masterOut` directly at unity dry gain (`1.0`) and, when hall reverb is active, branches through a per-part `reverbSendGain` into one shared stereo `ConvolverNode` (`ctx.createConvolver()`) and `reverbReturnGain` into `masterOut`.

- **Graceful degradation & lazy allocation (Traps resolved):** Existing unit test doubles (`loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`) omit `ctx.createConvolver`, `ctx.sampleRate`, or `ctx.createBuffer`. Guard convolver creation behind `typeof ctx.createConvolver === "function"`, default missing sample rate to `44100`, and allocate the convolver and fallback IR lazily only when `reverbWetGain > 0`. When `reverbWetGain === 0`, `ctx` is `null`/closed, or `createConvolver` is absent, allocate zero convolver or IR nodes and keep dry routing bit-for-bit identical.
- **Deterministic synthetic stereo fallback IR & click-free hot-swap:** When reverb activates before `studio/ir-concert-hall.wav` finishes decoding, synthesize a deterministic 2-channel 1.1-second stereo concert-hall IR via `ctx.createBuffer(2, Math.round(sr * 1.1), sr)` using seeded Mulberry32 (`0x4a495749`), 9 stereo-decorrelated early reflection taps, damped RT60 tail, 60ms fade-out to zero, and `0.82` peak cap, cached per `AudioContext`.
- **Safe loudness calibration & zero startup spike (Traps resolved):** Always set `convolver.normalize = true` **before** assigning `convolver.buffer` (avoiding +20 dB clipping), initialize newly allocated `reverbReturnGain` to `0` before ramping up to target wet gain (avoiding a 1.0 transient burst), and mask synchronous decoded IR hot-swaps (`setReverbImpulseResponse(decodedIr)`) with a 15ms return-gain micro-ramp (`0.0001 -> wetGain`) while leaving dry paths untouched. Passing `null` reverts to synthetic fallback IR; invalid buffers (`length < 2` or `channels < 1`) are ignored safely.
- **Gain staging, role rebuilds & complete `dispose()` cleanup:** Use master studio wet gain `0.30` and per-family default sends (`organ: 0.44`, `vocal/choir: 0.42`, `strings: 0.36`, `brass: 0.32`, `woodwind: 0.28`, `piano: 0.22`), yielding 6.6%–13.2% effective wet-to-dry ratio (`< +0.8 dB` RMS into the `-12 dB / 4:1` master compressor). Disconnect `reverbSendGain` during `ensurePartBus` role rebuilds, attach missing sends on late wet activation, and on `dispose()` disconnect all sends, null `convolver.buffer` in `try/catch`, disconnect convolver and return gain, and clear all cached IRs idempotently.

### Decision 5: Backwards-Compatible `WebAudioPlayer` Wiring & Pure-Core Protection (`webAudioPlayer.ts`, `index.ts`)

`web/src/playback/core/session.ts` sits at `493/500` lines against the hard `purity.test.ts` ceiling. Keep quality-mode state and non-blocking studio prefetch strictly inside `WebAudioPlayer` (`webAudioPlayer.ts`) with **zero edits** to `web/src/playback/core/session.ts` or `web/src/contracts/playback.ts`.

- **Optional deps & shared 3-tier fallback chain:** Add optional `studioSampleLoader?: StudioSampleLoaderPort` and `studioVoice?: VoiceRendererPort` to `WebAudioPlayerDeps`, and widen `mixBus` to `PartMixBusPort & Partial<TimbreFormantBusPort> & Partial<HallReverbBusPort>` so `harness.ts` compiles untouched. In `createWebAudioPlayer()` (`index.ts`), return `PlaybackPort & PlaybackQualityPort` and wire the shared single-instance chain `synthVoice -> hybridVoice -> studioVoice` with zero constructor fetches.
- **Non-blocking prefetch & stale-generation guard (Traps resolved):** Never `await` `studioSampleLoader` inside `prepareBackendAndClock()`. Trigger fire-and-forget `triggerStudioPrefetch()` when `qualityMode === "studio-samples"` (on `loadPlan`, `hotSwapPlan`, `play`, or `setQualityMode`), guarded by a monotonic `studioPrefetchGen` counter and disposed check so stale async completions after a downgrade to `fast-offline` or `dispose()` never promote an IR or re-enable reverb.
- **Unconditional cancellation forwarding & zero subscriber leaks (Traps resolved):** Forward `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` unconditionally to `studioVoice?.(...)`, `hybridVoice`, and `synthVoice` so mid-playback quality downgrades never orphan ringing studio notes. Include `qualityModeListeners` in `subscriberCount()` and clear them in `ClearSubscribers`/`dispose()`, plus call `studioSampleLoader?.dispose()` on `dispose()`.

### Decision 6: Deterministic Verification & Downstream Epic 3/4 Seams

- **Pure numeric reuse seams for Epic 3:** Export pure numeric studio expression constants and helper functions (family ADSR, velocity-to-LPF curve, legato window, per-family reverb send defaults) with zero Web Audio API types so Epic 3's offline WAV stem renderer can match live studio playback without duplicating DSP math or violating `purity.test.ts`.
- **Canonical oracle tokens:** Keep canonical identifiers (`StudioSampleLoader`, `StudioSampleVoiceAdapter`, typed `ConvolverNode`, and `ctx.createConvolver()`) in non-test files under `web/src/playback/` so `check:orchestral-and-choir-sampler-contracts` passes organically via real runtime code.

---

## 3. Business & User Lifecycle (State Model)

Three coupled lifecycles govern this epic's user-facing playback experience: **Playback Quality Mode & Concert-Hall Reverb Promotion**, **Lazy Studio Sample Bank Cache**, and **Per-Note Expressive Voice & Instant Fallback**. Low-level adapter handoffs and class internals belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Zero Cold-Boot Blocking:** Every session boots in `Fast Offline` with `0` studio network fetches and `0` convolver allocations. Enabling `Studio Samples` enters `Warming` immediately with synchronous fallback voices and synthetic stereo hall reverb while decoding runs off the critical path.
2. **Hot Promotion & Safe Downgrade:** As required studio zones and the stereo concert-hall IR finish decoding, playback promotes smoothly to `Warm` without pausing transport. Switching back to `Fast Offline` increments the prefetch generation guard, ramps hall return smoothly to `0`, and keeps all active voices cancellable.
3. **Retriable Degradation & Terminal Disposal:** Any manifest, URL, timeout, loop-continuity, or decode fault moves the loader into non-fatal `Degraded` (keeping valid cached zones usable and instant fallback active) with clean retry on subsequent prefetches. Calling `dispose()` is terminal, aborting in-flight fetches, clearing caches and subscribers, and stopping all voices.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Segregated studio, reverb, and quality ports plus backwards-compatible config defaults |
| **US-2** | **P0** | Phase 2 | Lazy cache-busted studio sample and stereo IR loader with timeout and dispose safety |
| **US-3** | **P0** | Phase 2 | Expressive 6-family studio voice renderer with velocity warmth, legato, and fallback |
| **US-4** | **P0** | Phase 2 | Shared stereo `ConvolverNode` hall reverb bus with synthetic fallback and decoded swap |
| **US-5** | **P0** | Phase 3 | Non-blocking `WebAudioPlayer` wiring, quality toggle hook, and zero-leak disposal |
| **US-6** | **P0** | Phase 3 | Deterministic unit verification suite and `4/6` natural playback oracle advancement |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the independent verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — ISP Port Segregation & Frozen Contracts):** `web/src/playback/ports.ts` exports `PlaybackQualityMode`, `StudioSampleLoaderPort` (`<= 4` methods), `HallReverbBusPort` (`<= 4` methods), and `PlaybackQualityPort` (`<= 4` methods) without modifying existing port interfaces (`SampleLoaderPort`, `PartMixBusPort`, `VoiceRendererPort`, `TimbreFormantBusPort`), `web/src/contracts/playback.ts`, or `web/src/playback/core/session.ts`.
- **AC-2 (US-1 — Backwards-Compatible Config & `forceSynth` Precedence):** `resolvePlaybackConfig()` defaults to `qualityMode: "fast-offline"`, `studioManifestFile: "studio-bank.json"`, `studioDecodeTimeoutMs: 4000`, and `reverbWetGain: 0.30` (clamped `[0, 1]`, non-finite coerced to `0`), supports `?audio=studio` and `?quality=studio-samples|fast-offline`, and forces `qualityMode: "fast-offline"` whenever `forceSynth === true`.
- **AC-3 (US-2 — Zero Cold-Boot Fetch & Relative `?v=<sha256>` Guard):** Constructing `StudioSampleLoader` performs `0` `fetch()` calls and `0` `AudioContext` accesses. Loading fetches `./audio/studio-bank.json`, parses via `StudioBankCatalog.parse()`, and rejects any external, protocol-relative, root-absolute, traversal, or un-busted URL (`?v=<hex>` missing) with `{ ok: false, reason: "invalid-url" }` before calling `fetch()`.
- **AC-4 (US-2 — Resampled Loop Continuity, Stereo IR Validation & Dedupe):** Looped studio zones (`choir`, `strings`, `brass`, `woodwinds`, `organ`) validate `verifyLoopContinuity` with `decoded.sampleRate / zone.sampleRate` index scaling (`< 0.005`), non-looped zones (`piano`, `percussion`) bypass loop checks, and stereo IR requires `numberOfChannels >= 2`. Concurrent calls for the same asset issue exactly `1` fetch/decode, ref-counted timeouts abort only when waiters reach `0`, failures contain cleanly into retriable `degraded` state, and `dispose()` aborts pending fetches with `0` cache resurrection or unhandled rejections.
- **AC-5 (US-3 — 6-Family Studio Mapping & Bus Input Routing):** `StudioSampleVoiceAdapter` maps all six `InstrumentKind`s (`vocal -> choir`, `strings`, `brass`, `woodwind -> woodwinds`, `piano`, `organ`) via `StudioBankCatalog.mapInstrumentMidi`, enables looping on sustained families and disables it on `piano`, routes vocal to `inputs.vocalInput` (plus optional decoded studio piano layer for Spotlight Lead Blend when `!cmd.timbre`), and routes all five non-vocal families to `inputs.pianoInput`.
- **AC-6 (US-3 — Expressive Envelopes, Velocity Warmth & Chord-Safe Legato):** Each studio voice places a low-pass `BiquadFilterNode` before the envelope `GainNode` (allocated last), raises LPF cutoff monotonically with `velocity` (ramping on hairpins), and honors `cmd.timbre` via `TimbreProfileVO`. On the same `(partId, voiceSlot)`, strictly later overlapping/adjacent notes crossfade smoothly at `fadeStart = Math.max(now, Math.min(cmd.audioStartSec, prev.noteEndSec))` while simultaneous chord tones (`|deltaStart| <= 1e-4`) never silence each other.
- **AC-7 (US-3 — Instant Zero-Latency Fallback & Zero-Double-Stop):** When disabled, catalog unloaded, or target zone undecoded, `StudioSampleVoiceAdapter.scheduleNote()` delegates synchronously (`0` awaits, `0` buffer sources) to `fallbackVoice`. Repeated `fadeOutVoice`, `cancelVoicesFrom`, `stopAll`, legato crossfade followed by `stopAll`, and `onended` produce `0` `InvalidStateError` exceptions against strict single-stop mocks, forward cancellations to `fallbackVoice`, and leave `activeVoiceCount() === 0` after `stopAll()`.
- **AC-8 (US-4 — Shared Stereo `ConvolverNode` & Synthetic Fallback IR):** With `ctx.createConvolver` present and `reverbWetGain > 0`, `WebAudioPartMixBusAdapter` allocates `1` shared `ConvolverNode` (`normalize === true` set before `.buffer`), generates a deterministic 2-channel 1.1s stereo fallback IR (`L !== R`, peak `<= 0.82`, final sample `0`), initializes `reverbReturnGain` at `0` before ramping to target, and routes each part post-stage (`panner ?? depthGain`) to both unity dry `masterOut` and per-part `reverbSendGain -> convolver`.
- **AC-9 (US-4 — Decoded IR Hot-Swap, Graceful Degradation & Teardown):** `setReverbImpulseResponse(decodedIr)` swaps `convolver.buffer` synchronously with `normalize = true` and a 15ms click-mask return ramp while leaving dry paths intact (`null` reverts to synthetic IR; invalid buffers ignored). Missing `ctx.createConvolver`, `null`/closed `ctx`, or `reverbWetGain === 0` allocates `0` convolver/IR nodes with `0` throws. Role-switch rebuilds disconnect replaced sends, and `dispose()` disconnects all reverb nodes and clears `convolver.buffer` idempotently.
- **AC-10 (US-5 — Non-Blocking `WebAudioPlayer` Wiring & Quality Toggle):** `WebAudioPlayerDeps` keeps all new fields optional so `harness.ts` compiles unmodified, and `createWebAudioPlayer()` returns `PlaybackPort & PlaybackQualityPort` with shared `synth -> hybrid -> studio` fallback. `await player.play()` in `studio-samples` mode resolves immediately without awaiting unresolved studio prefetch, promotes decoded IR on completion only when `gen === studioPrefetchGen` and not downgraded/disposed, forwards all cancellations unconditionally to `studioVoice?.(...)`, and clears `qualityModeListeners` on `dispose()` (`subscriberCount() === 0`).
- **AC-11 (US-6 — Deterministic Unit Suite & Zero Regressions):** `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` covers config precedence, lazy loader security/loop/dedupe/timeout/dispose, 6-family expressive voice + velocity warmth + legato + instant fallback + double-stop safety, `ConvolverNode` + synthetic/decoded IR + missing-API degradation + teardown, and `WebAudioPlayer` non-blocking prefetch + quality toggle + ISP + leak checks. `npm --prefix web run typecheck && npm --prefix web run test` exits `0` with zero regressions (including `gate2Parity.test.ts` `< 300ms` cold boot and `purity.test.ts`).
- **AC-12 (US-6 — Goal Oracle & Charter Path Guardrails):** `./scripts/goal-natural-playback-oracle.sh` reports `4/6` checks green (`66.67%`: `check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:orchestral-and-choir-sampler-contracts`, `check:web-typecheck-and-unit-tests`), with all touched files strictly inside Charter Allowed Paths and zero edits to `pkg/core/**`, `web/src/contracts/**`, `web/public/audio/**`, `web/src/editor/**`, `web/e2e/**`, or any Forbidden/Protected paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain & Internal Implementation Phases

All eight target files belong to one tightly coupled playback runtime module graph sharing `ports.ts`, `webAudioPlayer.ts`, and `index.ts`. Executing as **one cohesive bounded domain** (`web-studio-sampler-reverb`) across three ordered phases eliminates cross-branch merge conflicts while keeping every step independently verifiable.

| Phase | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `web/src/playback/ports.ts`, `web/src/playback/config.ts` | Segregated `<= 4`-method ports (`StudioSampleLoaderPort`, `HallReverbBusPort`, `PlaybackQualityPort`) and config defaults |
| **Phase 2** | `web/src/playback/adapters/{studioSampleLoader,studioSampleVoice,partMixBus}.ts` | Lazy studio bank loader, expressive 6-family voice adapter, stereo `ConvolverNode` hall reverb bus |
| **Phase 3** | `web/src/playback/{webAudioPlayer,index}.ts`, `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` | Non-blocking player wiring, quality toggle hook, exports, 5-suite Vitest verification, `4/6` oracle |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-natural-playback-oracle.sh` | `4/6` checks (`66.67%`) | Zero regression on Checks 1, 2, 4 |
| **Cold Boot** | App & playback startup latency | `< 300ms`, `0` studio fetches | Zero startup studio fetch or convolver |
| **Core Purity** | `playback/core` LOC & imports | `0` edits to `core/session.ts` | Every `playback/core/*.ts <= 500` LOC |
| **Port ISP** | Methods per `playback/ports.ts` interface | `<= 4` methods | Frozen `web/src/contracts/playback.ts` |
| **Loop Quality** | Looped studio WAV boundary delta | `< 0.005` (scaled sample rate) | Strict fail on `>= 0.005` |
| **Headless CI** | Missing `createConvolver` or `null` ctx | Deterministic dry no-op | `0` uncaught errors, `0` leaked nodes |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Use built-in Web Audio APIs (`AudioBufferSourceNode`, `BiquadFilterNode`, `ConvolverNode`, `GainNode`, `DynamicsCompressorNode`) paired with Epic 1's offline CC0 WAV bank (`StudioBankCatalog`) rather than third-party SoundFont/SF2 WASM libraries or external CDN audio packs. This preserves `< 2.5 MB` WASM payload, `< 300ms` cold boot, zero external network leaks, and full offline operation.
- **Explicit Asset Integrity (12-Factor & `AGENTS.md`):** Every studio WAV and impulse response asset loads strictly from relative local paths with build-time `?v=<sha256>` cache-busting verified by `StudioBankCatalog`, preventing JS-to-asset cache skew behind CDNs while forbidding external origins.
- **Strict Option B Separation:** Keep all Web Audio graph mutations inside `web/src/playback/adapters/`, keep musical AST semantics untouched in `pkg/core/**`, and keep UI quality controls decoupled behind `PlaybackQualityPort`.

### Explicit Out-of-Scope Guardrails (Deferred to Epics 3–4)

- **Epic 3:** Offline PCM16 `.wav` stem export integration (`stemExporter.ts`, `web/src/playback/__tests__/naturalStudioPlayback.test.ts`, Check 5).
- **Epic 4:** Editor UI quality selector (`web/src/editor/**`, `web/src/styles/**`) and Playwright E2E (`web/e2e/natural-playback.spec.ts`, Check 6).
- **Protected & Forbidden Paths (Zero Edits):** `pkg/core/**`, `web/src/contracts/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.
