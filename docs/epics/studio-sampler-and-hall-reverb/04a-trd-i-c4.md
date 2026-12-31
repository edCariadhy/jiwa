# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`studio-sampler-and-hall-reverb`)

> **Epic:** `studio-sampler-and-hall-reverb` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 2 of 4)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:natural-sampled-orchestral-and-choir-playback`), `02b-epic-prd.md` (`approved_by: goal-charter:natural-sampled-orchestral-and-choir-playback`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [web-studio-sampler-reverb]` *(single cohesive wave, 3 ordered internal implementation phases)*  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Goal Charter guardrails (see Section 8).

---

## In Three Sentences

`jiwa` already bundles an offline studio sample bank and stereo concert-hall impulse response, yet live orchestral playback still relies on dry oscillators. This architecture adds a lazy cache-busted sample loader, an expressive six-family studio voice renderer, and a shared stereo concert-hall reverb bus behind a runtime quality switch. Playback starts in zero milliseconds with instant fallback while studio assets decode off the critical path, preserving cold boot under 300 milliseconds and exposing clean seams for offline stem export and editor controls.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain** | Single domain `web-studio-sampler-reverb` (`web/src/playback/**`) in 3 internal phases |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`204` files, `0` diagnostics); `web_playback` stays isolated |
| **Default Boot Mode** | `fast-offline` default, zero startup studio fetches, cold boot under `300ms` |
| **Pure Reuse Seam** | Pure `core/studioExpression.ts` (`<= 500` LOC, zero Web Audio) shared with Epic 3 |
| **Port Segregation** | Three narrow `<= 4`-method ports; frozen `web/src/contracts/playback.ts` and `core/session.ts` |
| **Goal Oracle Exit** | Advance `./scripts/goal-natural-playback-oracle.sh` from `3/6` (`50.0%`) to `4/6` (`66.67%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Sari as she auditions a string quartet and four-part choir score completely offline:

1. **Cold boot with zero studio work:** Sari opens the score in `jiwa`. `createWebAudioPlayer()` resolves `qualityMode: "fast-offline"`, creates `StudioSampleLoader` with zero fetches, and allocates zero reverb convolvers, keeping cold boot well under `300ms`.
2. **Switch to Studio Samples and press Play:** Sari enables `studio-samples` via `setQualityMode("studio-samples")` (or `?audio=studio`) and presses Play immediately. `WebAudioPlayer` resolves `play()` without awaiting studio decoding, starting audio immediately through the fallback voice chain while `WebAudioPartMixBusAdapter` warms the mix with a deterministic `1.1s` synthetic stereo hall impulse response.
3. **Background fetch and decode:** Off the critical path, `StudioSampleLoader` fetches `./audio/studio-bank.json`, parses it via `StudioBankCatalog`, validates every relative `?v=<sha256>` URL, checks resampled loop continuity (`< 0.005`) on sustained zones, and decodes the active choir, strings, and stereo IR buffers.
4. **Seamless hot promotion:** As each zone decodes, subsequent scheduled notes promote cleanly into `StudioSampleVoiceAdapter` with velocity-sensitive low-pass warmth and chord-safe legato crossfades. When the decoded stereo hall IR arrives, `WebAudioPlayer` verifies its monotonic `studioPrefetchGen` token and hot-swaps the convolver buffer across a `15ms` click-mask ramp.
5. **Clean downgrade or disposal:** Switching back to `fast-offline` bumps `studioPrefetchGen`, ramps wet return smoothly to `0`, and still routes every pause, seek, or stop unconditionally to ringing studio voices. Calling `dispose()` aborts in-flight studio fetches, disconnects reverb nodes, clears all listeners, and leaves zero double-stop errors.

### Non-Negotiable Architectural Invariants

- **Zero cold-boot regression:** `StudioSampleLoader` performs zero network fetches or `AudioContext` reads in its constructor, and `prepareBackendAndClock()` never awaits studio loading.
- **Strict relative asset integrity (`AGENTS.md`):** Every studio manifest, zone WAV, and stereo IR URL must be a relative local path carrying a verified `?v=<sha256>` cache-bust query parameter. External origins, protocol-relative URLs, root-absolute paths, and traversal segments fail before `fetch()` executes.
- **Frozen upstream & core purity boundaries:** Never edit `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/core/session.ts` (`493/500` LOC), `web/public/audio/**`, `web/src/editor/**`, or any Charter Forbidden or Protected path. Every non-test file under `web/src/playback/core/` must remain `<= 500` LOC with zero browser or Web Audio tokens (`purity.test.ts`).
- **Strict interface segregation (`ports.ts`):** Every new port interface has at most `4` methods. Existing `SampleLoaderPort`, `PartMixBusPort`, `VoiceRendererPort`, `TimbreFormantBusPort`, and existing `WebAudioPlayerDeps` callers (`harness.ts`) must compile and pass unchanged.
- **Headless and single-stop resilience:** Missing `ctx.createConvolver`, missing `ctx.sampleRate`, `null` contexts, and strict single-stop `AudioBufferSourceNode` mocks must never throw uncaught exceptions or `InvalidStateError`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2, `jiwa` upgrades its client-side Web Audio playback runtime to consume Epic 1's offline studio sample bank and stereo hall impulse response while establishing stable, narrow seams for Epic 3 (offline WAV stems) and Epic 4 (editor UI toggle).

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Sari (Choir Director)** | End User | Plays choir and orchestral scores offline; toggles Fast Offline and Studio Samples |
| **Epic 3 Stem Exporter** | Downstream Consumer | Reuses pure `core/studioExpression.ts` curves, sends, fallback IR PCM, and loader port |
| **Epic 4 Editor UI & E2E** | Downstream Consumer | Binds subtle quality switch to `PlaybackQualityPort` without playback internals |
| **Offline Studio Audio Pack** | Local Static Assets | Serves `studio-bank.json`, 26 CC0 WAVs, and stereo hall IR via relative `?v=<sha256>` |
| **Web Audio & Fetch API** | Browser Host | Provides `AudioContext`, `decodeAudioData`, `BiquadFilterNode`, and optional `ConvolverNode` |
| **Go WASM Core & Verovio** | Frozen Upstream | Supplies immutable `PlaybackPlan` DTOs; zero Epic 2 modifications |
| **Vitest & Goal Oracle** | Verification Gate | Certifies purity, cold-boot parity, unit contracts, and `4/6` natural playback oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domain

All runtime changes live inside **one cohesive bounded domain** (`domains: [web-studio-sampler-reverb]`) mapped directly onto the `web_playback` ontology domain (`web/src/playback/**`) and executed in three ordered internal implementation phases.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission (`state_diagram_needed: true`, `1` bounded domain):** Although `state_diagram_needed: true`, all runtime adapters and orchestration reside inside a single bounded domain (`web-studio-sampler-reverb`, fewer than `2` bounded domains). User-facing playback quality, cache, and fallback lifecycles are captured in [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw), while per-adapter internal state machines belong to Stage 5 TRD-II (`05a`), so `04a-state-handoff.excalidraw` is intentionally omitted.

### Why One Bounded Domain (`web-studio-sampler-reverb`)

- **Shared module graph:** `ports.ts`, `config.ts`, `webAudioPlayer.ts`, `index.ts`, and `studioSampleAndReverb.test.ts` bind the loader, voice adapter, and hall reverb bus inside one TypeScript package (`web/src/playback/`).
- **Zero cross-branch merge friction:** Splitting into multiple domains would require multi-wave PR merges for tightly coupled sibling adapters and risk overlapping edits to `ports.ts` and `studioSampleAndReverb.test.ts`.
- **Ordered internal phases for Stage 5:** Keeping one domain with three sequential phases gives the Tech Lead and SWE clear vertical checkpoints while shipping one clean, atomic PR.

### Bounded Domain Ownership & Internal Execution Phases

| Internal Phase | Exclusive Write Paths | Key Deliverable |
| :--- | :--- | :--- |
| **Phase 1: Ports, Config & Pure Math** | `web/src/playback/ports.ts`, `web/src/playback/config.ts`, `web/src/playback/core/studioExpression.ts` | Narrow `<= 4`-method ports, backwards-compatible config defaults, pure expression and IR math |
| **Phase 2: Web Audio Adapters** | `web/src/playback/adapters/{studioSampleLoader,studioSampleVoice,partMixBus}.ts` | Lazy `?v=<sha256>` loader, expressive 6-family sampler, stereo `ConvolverNode` hall reverb bus |
| **Phase 3: Orchestration & Tests** | `web/src/playback/{webAudioPlayer,index}.ts`, `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts` | Non-blocking player wiring, quality toggle hook, exports, 5-suite unit gate, `4/6` oracle |

**Read-Only Dependencies:** `web/src/contracts/playback.ts`, `web/src/playback/core/{studioBankCatalog,silenceTrim,timbrePresets,mixAndStage,session}.ts`, `web/src/playback/adapters/{hybridVoiceRenderer,synthFallbackVoice,sampleLoader,webAudioSession}.ts`, `web/src/playback/__tests__/harness.ts`, `web/public/audio/studio-bank.json`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/core/session.ts`, `web/public/audio/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/build-audio-pack.mjs`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Protected Path and passes cleanly (`204` checked files, `0` diagnostics). Every new and modified file in this epic belongs to `web_playback` and imports solely from `web_contracts` or sibling modules within `web/src/playback/**`.

| Ontology Domain | Declared `allowed_imports` | Epic 2 Compliance |
| :--- | :--- | :--- |
| **`web_playback`** | `["web_contracts"]` | All new files (`studioExpression.ts`, `studioSampleLoader.ts`, `studioSampleVoice.ts`) live here |
| **`web_contracts`** | `[]` | Untouched — `PlaybackPort` and DTOs remain frozen for zero downstream churn |
| **`web_editor`, `web_engraver`** | `["web_contracts"]` | Untouched — Editor UI quality switch is cleanly deferred to Epic 4 |
| **`pkg/core/*`** | Pure Go stdlib | Untouched — zero AST, rational-beat, CLI, or WASM changes |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** Numeric family envelopes, velocity-to-cutoff curves, legato crossfade bounds, family reverb sends, and deterministic synthetic stereo IR PCM live in `web/src/playback/core/studioExpression.ts` (zero Web Audio or browser globals). `fetch()`, `AbortController`, `AudioBufferSourceNode`, `BiquadFilterNode`, and `ConvolverNode` stay strictly in `web/src/playback/adapters/`.
- **Deep modules & cognitive ceilings:** Every new file stays under `500` LOC (`studioExpression.ts <= 220` LOC), with cohesive helpers `<= 50` LOC, nesting `<= 3`, and `<= 4` parameters per function.
- **Consumer-owned ports & DIP (`ISP <= 4`):** `StudioSampleLoaderPort`, `HallReverbBusPort`, and `PlaybackQualityPort` each expose `<= 4` methods so `WebAudioPlayer` depends only on minimal interfaces and existing test harnesses stay intact.
- **Parse-don't-validate at boundaries (`LEAKY_BOUNDARY`):** Manifests and relative `?v=<sha256>` URLs are parsed once through `StudioBankCatalog.parse()` and `isValidRelativeCacheBustedUrl()` before any network request runs.

---

## 5. Frozen Package & Adapter Contracts

### 5.1 Phase 1: Segregated Ports, Config & Pure Expression Core

#### A. Segregated Ports (`web/src/playback/ports.ts`)

```ts
import type { InstrumentKind, PartTimbrePlan, TimedEvent } from "../contracts/playback";
import type { StudioBankCatalog, StudioBankFamily } from "./core/studioBankCatalog";

export type PlaybackQualityMode = "fast-offline" | "studio-samples";

export interface DecodedStudioZoneAsset {
  readonly family: StudioBankFamily;
  readonly zoneId: number;
  readonly sampleRate: number;
  readonly durationSec: number;
  readonly loop: boolean;
  readonly loopStartSec: number;
  readonly loopEndSec: number;
  readonly audioBuffer: AudioBuffer;
}

export type StudioAssetLoadResult =
  | { readonly ok: true; readonly decodedZones: number; readonly hasImpulseResponse: boolean; readonly elapsedMs: number }
  | {
      readonly ok: false;
      readonly reason: "invalid-url" | "timeout" | "fetch-error" | "decode-error" | "no-context" | "loop-discontinuity" | "disposed";
      readonly detail: string;
    };

export interface StudioSampleLoaderPort {
  prefetchForEvents(events: readonly TimedEvent[], timeoutMs: number): Promise<StudioAssetLoadResult>;
  resolveZoneAsset(instrument: InstrumentKind, midiPitch: number): {
    readonly asset: DecodedStudioZoneAsset;
    readonly playbackRate: number;
    readonly catalog: StudioBankCatalog;
  } | undefined;
  getImpulseResponse(): AudioBuffer | null;
  dispose(): void;
}

export interface HallReverbTelemetry {
  readonly supported: boolean;
  readonly active: boolean;
  readonly wetGain: number;
  readonly irSource: "none" | "synthetic-fallback" | "decoded-studio";
  readonly partSendCount: number;
}

export interface HallReverbBusPort {
  setReverbWetGain(wetGain: number, rampSec: number): void;
  setPartReverbSend(partId: string, sendGain: number, rampSec: number): void;
  setReverbImpulseResponse(buffer: AudioBuffer | null): void;
  getReverbTelemetry(): HallReverbTelemetry;
}

export interface PlaybackQualityPort {
  getQualityMode(): PlaybackQualityMode;
  setQualityMode(mode: PlaybackQualityMode): void;
  onQualityModeChange(cb: (mode: PlaybackQualityMode) => void): () => void;
}
```

#### B. Backwards-Compatible Config (`web/src/playback/config.ts`)

| Config Field | Default Value | Normalization & Precedence Rule |
| :--- | :---: | :--- |
| **`qualityMode`** | `"fast-offline"` | `forceSynth === true` locks `"fast-offline"`; else override, `?audio=studio`, `?quality=...` |
| **`studioManifestFile`** | `"studio-bank.json"` | Relative local filename joined with `audioBaseUrl` |
| **`studioDecodeTimeoutMs`** | `4000` | Finite positive ms; fallback to `4000` when invalid |
| **`reverbWetGain`** | `0.30` | Clamped to `[0, 1]`; non-finite values coerced to `0` |

#### C. Pure Studio Expression & Fallback IR Math (`web/src/playback/core/studioExpression.ts`)

Keep all numeric studio expression curves, family sends, and synthetic stereo IR synthesis in one pure module (`<= 220` LOC, zero Web Audio types, passes `purity.test.ts`) so both Phase 2 live adapters and Epic 3 `stemExporter.ts` share identical curves without code duplication.

| Exported Pure Symbol | Purpose & Deterministic Formula |
| :--- | :--- |
| **`STUDIO_FAMILY_ENVELOPES`** | Attack/release ms: `choir 45/240`, `strings 65/280`, `brass 38/200`, `woodwinds 24/130`, `piano 4/220`, `organ 12/180` |
| **`STUDIO_FAMILY_REVERB_SENDS`** | Per-family aux sends: `organ 0.44`, `choir 0.42`, `strings 0.36`, `brass 0.32`, `woodwinds 0.28`, `piano 0.22` |
| **`computeVelocityLpfHz(family, velocity, midiPitch)`** | Monotonically rising LPF cutoff with velocity `[1..127]`, pitch-aware floor/ceiling (`<= 18000 Hz`) |
| **`computeLegatoCrossfade(prev, nextStartSec, nowSec)`** | Strict overlap/adjacent trigger (`deltaStart > 1e-4`, `<= prevEnd + 0.025`), `15–40ms` ramp at `fadeStart` |
| **`synthesizeFallbackHallIrSamples(sampleRate)`** | Deterministic `1.1s` stereo PCM (`Mulberry32 0x4a495749`, 9 decorrelated taps, RT60 tail, `60ms` fade, peak `<= 0.82`, final `0`) |

---

### 5.2 Phase 2: Web Audio Runtime Adapters

#### A. Lazy Cache-Busted `StudioSampleLoader` (`web/src/playback/adapters/studioSampleLoader.ts`)

- **Zero startup work:** Constructor stores options (`audioBaseUrl`, `studioManifestFile`, `maxLoopDiscontinuity`, optional `fetchFn`) with zero network calls and zero `AudioContext` access.
- **Strict URL validation:** Reject manifest paths containing schemes, `//`, leading `/`, `\`, `#`, or `..`, and validate every resolved zone or IR URL through `isValidRelativeCacheBustedUrl(...)` before invoking `fetchFn`. Violations return `{ ok: false, reason: "invalid-url", detail }` with `0` fetches.
- **Resampled loop continuity & stereo IR check:** For looped zones (`zone.loop === true`), scale `loopStartSample` and `loopEndSample` by `decoded.sampleRate / zone.sampleRate` and verify `verifyLoopContinuity(...)` against `maxLoopDiscontinuity` (`0.005`), failing with `"loop-discontinuity"` on violation. Skip loop checks on one-shots (`piano`, `percussion`). Reject IR buffers with `numberOfChannels < 2` or `length === 0` (`"decode-error"`).
- **Ref-counted dedupe, partial success & disposal:** Deduplicate concurrent manifest, `(family, zoneId)`, and IR loads via ref-counted entries (`{ promise, controller, waiters }`) so a short caller timeout only aborts `controller` when `waiters === 0`. Load zone batches with `Promise.allSettled` so partial availability succeeds while entering retriable `degraded` state on partial faults. Re-check `this.disposed` after every `await`; `dispose()` aborts all active controllers, clears caches, and prevents cache resurrection or unhandled rejections.

#### B. Expressive 6-Family `StudioSampleVoiceAdapter` (`web/src/playback/adapters/studioSampleVoice.ts`)

- **Instrument mapping & bus routing:** Resolve `effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument` and query `studioLoader.resolveZoneAsset(effectiveInstrument, cmd.midiPitch)`. Route `effectiveInstrument === "vocal"` to `inputs.vocalInput` (plus an optional decoded studio piano layer to `inputs.pianoInput` when `!cmd.timbre` for Spotlight Lead Blend), and route `strings`, `brass`, `woodwind`, `piano`, and `organ` to `inputs.pianoInput` (falling back to `mixBus.getMasterNode()`).
- **Velocity warmth, timbre honor & gain-order invariant:** Chain `AudioBufferSourceNode -> lowpass BiquadFilterNode -> envelope GainNode -> dest`, allocating the envelope `GainNode` **last** (preserving `createdGains.at(-1)` assertions). Ramp filter cutoff across hairpins (`endVelocity !== velocity`). When `cmd.timbre` is present, apply `TimbreProfileVO.fromDTO(cmd.timbre)` for attack, release, brightness modulation, and optional sine LFO vibrato.
- **Chord-safe legato crossfade:** Track active studio voices in arrays keyed by `${cmd.partId}:${cmd.voiceSlot}`. Only crossfade strictly earlier overlapping or adjacent notes (`cmd.audioStartSec > prev.audioStartSec + 1e-4` and `cmd.audioStartSec <= prev.noteEndSec + 0.025`), preserving simultaneous chord tones. Anchor `prev` analytically at `fadeStart = Math.max(now, Math.min(cmd.audioStartSec, prev.noteEndSec))`, ramp `prev` down over `15–40ms`, and match incoming attack without calling a second `source.stop()`.
- **Instant zero-latency fallback & zero-double-stop safety:** When `enabled === false`, catalog is unloaded, or target zone is undecoded, delegate synchronously (`0` awaits, `0` buffer sources) to `fallbackVoice`. Unify `cancelVoicesFrom`, `fadeOutVoice`, `stopAll`, and `onended` behind one idempotent `stopped` flag with `try/catch` around `stop()` and `disconnect()`, silence unstarted future voices cleanly, and always forward cancellation methods to `fallbackVoice`.

#### C. Stereo `ConvolverNode` Concert-Hall Reverb Bus (`web/src/playback/adapters/partMixBus.ts`)

- **Parallel post-stage aux topology:** Keep every part's dry path (`stageOut = panner ?? depthGain -> masterOut`) at unity gain (`1.0`). When hall reverb is active (`wetGain > 0` and `typeof ctx.createConvolver === "function"`), attach a per-part `reverbSendGain` (`stageOut -> reverbSendGain -> sharedConvolver -> reverbReturnGain -> masterOut`).
- **Lazy allocation & graceful degradation:** Allocate zero convolver or IR buffers when `wetGain === 0`, `ctx` is `null` or closed, or `ctx.createConvolver` is absent (protecting existing `loaderAndMixBus.test.ts` and `voices.test.ts` mocks). Default missing `ctx.sampleRate` to `44100`.
- **Loudness safety & click-free IR hot-swap:** Always assign `convolver.normalize = true` **before** setting `convolver.buffer`, and initialize new `reverbReturnGain` at `0` before ramping to `wetGain`. Populate the initial buffer from `synthesizeFallbackHallIrSamples(sr)` cached per `AudioContext`. On `setReverbImpulseResponse(buffer)`, ignore invalid buffers (`length < 2` or `numberOfChannels < 1`), revert to synthetic fallback on `null`, and mask buffer swaps with a `15ms` micro-ramp (`0.0001 -> wetGain`) on `reverbReturnGain` while leaving dry paths untouched.
- **Role rebuilds & idempotent teardown:** Disconnect replaced `reverbSendGain` nodes when `ensurePartBus` rebuilds a role, lazily attach missing sends when wet gain activates after buses exist, and on `dispose()` disconnect all sends, null `convolver.buffer` in `try/catch`, disconnect convolver and return gain, and clear cached IRs idempotently.

---

### 5.3 Phase 3: Backwards-Compatible Orchestration & Composition Root

#### A. `WebAudioPlayer` (`web/src/playback/webAudioPlayer.ts`)

- **Backwards-compatible deps & dual port:** Add optional `studioSampleLoader?: StudioSampleLoaderPort` and `studioVoice?: VoiceRendererPort` to `WebAudioPlayerDeps`, and widen `mixBus` to `PartMixBusPort & Partial<TimbreFormantBusPort> & Partial<HallReverbBusPort>`. Implement `PlaybackPort & PlaybackQualityPort` (`getQualityMode`, `setQualityMode`, `onQualityModeChange`).
- **Untouched `core/session.ts`:** Cache `lastLoadedPlan` inside `WebAudioPlayer` after `LoadPlan` and `HotSwapPlan` succeed (cleared on `dispose()`) so studio prefetch resolves effective instruments (honoring `partTimbres` overrides) and sets per-part default reverb sends without editing `core/session.ts`.
- **Non-blocking prefetch & generation guard:** Never await `studioSampleLoader` inside `prepareBackendAndClock()`. Trigger fire-and-forget `triggerStudioPrefetch()` on `loadPlan`, `hotSwapPlan`, `play`, and `setQualityMode("studio-samples")`, stamping each run with a monotonic `studioPrefetchGen`. On completion, promote `mixBus.setReverbImpulseResponse?.(ir)` only when `gen === studioPrefetchGen`, mode is still `"studio-samples"`, and transport is not disposed.
- **Zero-silence voice routing & unconditional cancellation:** When `qualityMode === "studio-samples"` and `studioVoice` is present, route `ScheduleVoice` to `studioVoice` whenever `backendMode === "hybrid-samples"` or the target studio zone is ready; if `backendMode === "synth-fallback"` and the studio zone is still warming, route to `synthVoice` so fast-boot failures never produce silence. Always forward `CancelVoicesFrom`, `FadeOutVoice`, and `SilenceVoices` unconditionally to `studioVoice?.(...)`, `hybridVoice`, and `synthVoice`.
- **Zero subscriber & resource leaks:** Include `qualityModeListeners.size` in `subscriberCount()`, clear `qualityModeListeners` in `ClearSubscribers` and `dispose()`, bump `studioPrefetchGen` on downgrade and `dispose()`, and invoke `studioSampleLoader?.dispose()` during `DisposeSampleCache` or `dispose()`.

#### B. Composition Root & Exports (`web/src/playback/index.ts`)

- `createWebAudioPlayer(overrides?)` returns `PlaybackPort & PlaybackQualityPort`, wiring the single-instance fallback chain `synthVoice -> hybridVoice -> studioVoice`, `StudioSampleLoader`, and `WebAudioPartMixBusAdapter` with zero startup studio fetches.
- Export `StudioSampleLoader`, `StudioSampleVoiceAdapter`, `PlaybackQualityMode`, `StudioSampleLoaderPort`, `HallReverbBusPort`, `PlaybackQualityPort`, and pure `core/studioExpression.ts` helpers for Epic 3 and Epic 4.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 2 |
| :--- | :--- |
| **Config & Precedence (12-Factor III)** | `resolvePlaybackConfig` resolves explicit overrides, URL query params, and `forceSynth` deterministically |
| **Backing Assets & Cache-Busting** | Relative local `?v=<sha256>` assets only; zero external CDN fetches or JS-to-WAV version skew |
| **Stateless Pure Core vs. Impure Shell** | Pure numeric math in `core/studioExpression.ts` and `core/studioBankCatalog.ts`; Web Audio in `adapters/` |
| **Disposability (12-Factor IX)** | Terminal `dispose()` aborts pending fetches, clears caches, disconnects convolver, zeroes subscribers |
| **Graceful Degradation (Resilience)** | Missing `createConvolver`, timeouts, HTTP faults, or bad WAVs degrade cleanly to instant fallback |
| **12-Factor Agent Determinism** | Bounded single domain, explicit typed ports, zero ambiguous prose, machine-checkable Vitest + oracle |

---

## 7. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Cold Boot (`gate2Parity.test.ts`)** | `< 300ms`, `0` studio fetches | Zero startup studio fetch or convolver allocation |
| **Pure Core File Cap (`purity.test.ts`)** | `studioExpression.ts <= 220` LOC | Every `playback/core/*.ts <= 500` LOC, `0` forbidden tokens |
| **Loop Seam Continuity** | `< 0.005` at resampled indices | Strict fail (`loop-discontinuity`) at `>= 0.005` |
| **Hall Reverb Gain Staging** | `0.30` wet return, `0.22–0.44` sends | `< +0.8 dB` RMS lift into `-12 dB / 4:1` compressor |
| **Headless & Teardown Safety** | `0` throws, `0` leaked listeners | `subscriberCount() === 0` and `activeVoiceCount() === 0` |

### Mandatory Stage 6 Verification Gates

1. **TypeScript & Full Unit Suite:** `npm --prefix web run typecheck && npm --prefix web run test` exits `0` with zero regressions across `loaderAndMixBus.test.ts`, `voices.test.ts`, `timbre.test.ts`, `webAudioPlayer.contract.test.ts`, `gate3.hotswap.test.ts`, `purity.test.ts`, `studioBankCatalog.test.ts`, `gate2Parity.test.ts`, and the new `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`.
2. **Ontology Conformance:** `bizwf ontology check --json` reports `status: "ok"` and `diagnostics: null` with zero edits to `docs/ontology.cue`.
3. **Natural Playback Goal Oracle:** `./scripts/goal-natural-playback-oracle.sh` advances from `3/6` (`50.0%`) to `4/6` (`66.67%`), passing `check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:orchestral-and-choir-sampler-contracts` (`StudioSample`, `ConvolverNode`, `createConvolver`), and `check:web-typecheck-and-unit-tests`.
4. **Charter Path Guardrails:** `git diff --name-only` contains only files inside Allowed Paths (`web/src/**`, `docs/epics/**`) with zero edits to Forbidden or Protected paths.

---

## 8. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B separation (`AGENTS.md` Section 1):** Pure Go core (`pkg/core`), Verovio engraving, and musical AST semantics remain completely untouched; all Web Audio synthesis and hall spatialization live strictly inside `web/src/playback/`.
- **Cache-busting contract (`AGENTS.md` Section 1):** `StudioSampleLoader` enforces relative `?v=<sha256>` URLs through `StudioBankCatalog` before every fetch.
- **Ontology boundaries (`docs/ontology.cue`):** `web_playback` stays strictly within `allowed_imports: ["web_contracts"]` with zero duplicate canonical types and zero schema edits.
- **Clean spec conventions (`AGENTS.md` Section 2):** All artifacts live under `docs/epics/studio-sampler-and-hall-reverb/` as plain Markdown and paired Excalidraw v2 scenes with zero YAML frontmatter.
