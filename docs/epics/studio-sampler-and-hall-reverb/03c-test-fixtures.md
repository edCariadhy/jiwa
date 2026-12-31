# 03c. Independent Test Plan & Deterministic Fixtures — `studio-sampler-and-hall-reverb`

> **Epic:** `studio-sampler-and-hall-reverb` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 2 of 4)  
> **Stage:** 3B — QA Agent (Independent Black-Box Test Plan & Fixtures Author)  
> **Upstream Gate:** `02b-epic-prd.md` (verified at workflow column `4_Arch_UX_QA`, `bizwf check`: `ok: 1, failures: 0`)  
> **Canonical Artifact Path:** `docs/epics/studio-sampler-and-hall-reverb/03c-test-fixtures.md` (repo `AGENTS.md` convention; `thoughts/workflows/` does not exist in this workspace)  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md`, `01-destination-document.md`, `web/public/audio/studio-bank.json`, `web/package.json`, and `scripts/goal-natural-playback-oracle.sh`. Zero files matching `internal/adapters/*` or `(^|/)src/*` were read or modified.

---

## 1. Test Harness & Shared Deterministic Fixtures

### 1.1 Recommended Test Location & Environment
- **Primary Vitest suite:** `web/src/playback/adapters/__tests__/studioSampleAndReverb.test.ts`
- **Test runner:** Vitest (`^3.2.4`) in Node/jsdom (`npm --prefix web run test`)
- **Zero-network invariant:** All `fetch()` calls are stubbed with an injectable spy/deferred controller returning controlled `Response` payloads. No real network or CDN requests are permitted.
- **Strict Web Audio test doubles:**
  - `StrictAudioBufferSourceNode`: tracks `started: boolean`, `stopped: boolean`, `disconnected: boolean`. Calling `stop()` more than once throws `DOMException("InvalidStateError", "InvalidStateError")`, guaranteeing mutant detection for double-stop bugs.
  - `MockAudioParam`: records exact scheduled automation calls (`setValueAtTime`, `linearRampToValueAtTime`, `exponentialRampToValueAtTime`, `cancelScheduledValues`) as `{ method, value, time }` tuples for deterministic envelope, LPF cutoff, and click-mask ramp assertions.
  - `MockConvolverNode`: records `normalize` assignment order relative to `buffer` assignment (`events.push(["normalize", val])` vs `events.push(["buffer", buf])`), `buffer` reference, and `disconnected` state.
  - `NoConvolverAudioContext`: omits `createConvolver` (and optionally `sampleRate` / `createBuffer`) to verify graceful degradation on legacy/test doubles (`loaderAndMixBus.test.ts` parity).
  - `SeededAudioBuffer`: deterministic float buffers with controllable `sampleRate`, `numberOfChannels`, `length`, and sample values at `loopStartSample` / `loopEndSample`.

### 1.2 Real Asset Fixture Constants (from `web/public/audio/studio-bank.json`)

| Alias | `family` | `zoneId` | `note` | `url` (valid relative `?v=<sha256>`) | `sampleRate` | `loop` | Loop Bounds |
| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :--- |
| `FIXTURE_IR` | *(IR)* | `concert-hall` | — | `studio/ir-concert-hall.wav?v=a3efb6c5359d531a9a6e09fb13ef781d01dc0bf19a34c5e51bccf9607f5eaed4` | `22050` | — | `2ch, 1.1s, 97064B` |
| `FIXTURE_CHOIR_C4` | `choir` | `60` | `C4` | `studio/choir-60-c4.wav?v=63e7107b8f071b27b9bdd4f4f38181d938641e3720cf092ffca96f9bea78cb8c` | `22050` | `true` | `0..12128` |
| `FIXTURE_STRINGS_D4` | `strings` | `62` | `D4` | `studio/strings-62-d4.wav?v=5775bbd068d30fdba93516000a85ca7691b248de293dc3c66a786aa84e0fb71e` | `22050` | `true` | `0..12128` |
| `FIXTURE_BRASS_G4` | `brass` | `67` | `G4` | `studio/brass-67-g4.wav?v=dc2cc66cfd17a0bb5694d040355fc3111ff559f6cc2ffe8bddc4057ed6315444` | `22050` | `true` | `0..12128` |
| `FIXTURE_WOODWINDS_G4` | `woodwinds` | `67` | `G4` | `studio/woodwinds-67-g4.wav?v=b3a50d4558abe1ef541f5f51dae671ea129fa1a20d8dc2937d514e0cfa53795d` | `22050` | `true` | `0..12128` |
| `FIXTURE_PIANO_C4` | `piano` | `60` | `C4` | `studio/piano-60-c4.wav?v=0459f7fe97a146c4359661cbca683780ddc0fe521bbb769bcd66d5b771200503` | `22050` | `false` | *(one-shot)* |
| `FIXTURE_ORGAN_C4` | `organ` | `60` | `C4` | `studio/organ-60-c4.wav?v=c07d308841859afd8354a4e4397eba58f681be9d85a53ba3464de810450a0791` | `22050` | `true` | `0..12128` |

### 1.3 Canonical Reverb Send & Family Timing Fixtures (from `02b-epic-prd.md`)

| `InstrumentKind` | Studio Family | Target Bus Input | Loop | Base Attack | Base Release | Default Reverb Send |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `vocal` | `choir` | `vocalInput` (+ optional piano lead if `!cmd.timbre`) | `true` | `45 ms` | `240 ms` | `0.42` |
| `strings` | `strings` | `pianoInput` | `true` | `65 ms` | `280 ms` | `0.36` |
| `brass` | `brass` | `pianoInput` | `true` | `38 ms` | `200 ms` | `0.32` |
| `woodwind` | `woodwinds` | `pianoInput` | `true` | `24 ms` | `130 ms` | `0.28` |
| `piano` | `piano` | `pianoInput` | `false` | `4 ms` | `220 ms` | `0.22` |
| `organ` | `organ` | `pianoInput` | `true` | `12 ms` | `180 ms` | `0.44` |

Master studio wet return gain default: `0.30` (effective wet-to-dry ratio range: `0.066`–`0.132`).

---

## 2. Acceptance Criteria Test Matrix (`AC-1` – `AC-12`)

### AC-1 (US-1): ISP Port Segregation & Frozen Contracts
- **Deterministic Input:** Inspect exported TypeScript interfaces in `web/src/playback/ports.ts` and check `git diff --name-only` for frozen files.
- **Expected Output / Fixture:**
  - `PlaybackQualityMode` equals `"fast-offline" | "studio-samples"`.
  - `StudioSampleLoaderPort` has `<= 4` methods: `prefetchForEvents`, `resolveZoneAsset`, `getImpulseResponse`, `dispose`.
  - `HallReverbBusPort` has `<= 4` methods: `setReverbWetGain`, `setPartReverbSend`, `setReverbImpulseResponse`, `getReverbTelemetry`.
  - `PlaybackQualityPort` has `<= 4` methods: `getQualityMode`, `setQualityMode`, `onQualityModeChange`.
  - Zero diff on existing `SampleLoaderPort`, `PartMixBusPort`, `VoiceRendererPort`, `TimbreFormantBusPort`, `web/src/contracts/playback.ts`, and `web/src/playback/core/session.ts`.
- **Boundary / Mutant-Killing Cases:**
  - `T-AC1-01`: Static method-count assertion on each new interface (fails if a 5th method is added).
  - `T-AC1-02`: Existing `web/src/playback/__tests__/harness.ts` and `webAudioPlayer.contract.test.ts` compile unmodified without adding stubs for studio/reverb methods.
  - `T-AC1-03`: `git diff --stat -- web/src/contracts/playback.ts web/src/playback/core/session.ts` returns empty output.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/playback/__tests__/webAudioPlayer.contract.test.ts src/playback/__tests__/purity.test.ts
  git diff --stat -- web/src/contracts/playback.ts web/src/playback/core/session.ts
  ```

### AC-2 (US-1): Backwards-Compatible Config & `forceSynth` Precedence
- **Deterministic Input Matrix (`resolvePlaybackConfig(overrides, search)`):**

| Case | `overrides` | `search` | Expected `qualityMode` | Expected `reverbWetGain` | Expected `studioManifestFile` | Expected `studioDecodeTimeoutMs` |
| :--- | :--- | :--- | :--- | :---: | :--- | :---: |
| `T-AC2-01` | `{}` | `""` | `"fast-offline"` | `0.30` | `"studio-bank.json"` | `4000` |
| `T-AC2-02` | `{}` | `"?audio=studio"` | `"studio-samples"` | `0.30` | `"studio-bank.json"` | `4000` |
| `T-AC2-03` | `{}` | `"?quality=studio-samples"` | `"studio-samples"` | `0.30` | `"studio-bank.json"` | `4000` |
| `T-AC2-04` | `{}` | `"?quality=fast-offline"` | `"fast-offline"` | `0.30` | `"studio-bank.json"` | `4000` |
| `T-AC2-05` | `{ qualityMode: "studio-samples" }` | `"?quality=fast-offline"` | `"studio-samples"` | `0.30` | `"studio-bank.json"` | `4000` |
| `T-AC2-06` | `{ qualityMode: "studio-samples", forceSynth: true }` | `"?audio=studio"` | `"fast-offline"` | `0.30` | `"studio-bank.json"` | `4000` |
| `T-AC2-07` | `{}` | `"?audio=synth&quality=studio-samples"` | `"fast-offline"` | `0.30` | `"studio-bank.json"` | `4000` |
| `T-AC2-08` | `{ reverbWetGain: 1.5 }` | `""` | `"fast-offline"` | `1` | `"studio-bank.json"` | `4000` |
| `T-AC2-09` | `{ reverbWetGain: -0.25 }` | `""` | `"fast-offline"` | `0` | `"studio-bank.json"` | `4000` |
| `T-AC2-10` | `{ reverbWetGain: Number.NaN }` | `""` | `"fast-offline"` | `0` | `"studio-bank.json"` | `4000` |
| `T-AC2-11` | `{ reverbWetGain: Number.POSITIVE_INFINITY }` | `""` | `"fast-offline"` | `0` | `"studio-bank.json"` | `4000` |

- **Boundary / Mutant-Killing Cases:** `T-AC2-06` and `T-AC2-07` kill any mutant that evaluates `qualityMode` before `forceSynth`; `T-AC2-08..11` kill unclamped or NaN-leaking `reverbWetGain`.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-2|config"
  ```

### AC-3 (US-2): Zero Cold-Boot Fetch & Relative `?v=<sha256>` Guard
- **Deterministic Input:**
  - Instantiate `StudioSampleLoader` with spy `fetchFn` and throwing `getAudioContext` getter.
  - Trigger loads against valid `./audio/studio-bank.json` and against malformed URL payloads:
    - External HTTPS: `"https://cdn.example.com/studio/choir-60-c4.wav?v=63e7107b"`
    - Protocol-relative: `"//cdn.example.com/studio/choir-60-c4.wav?v=63e7107b"`
    - Root-absolute: `"/audio/studio/choir-60-c4.wav?v=63e7107b"`
    - Path traversal: `"../secret/choir-60-c4.wav?v=63e7107b"`
    - Backslash: `"studio\\choir-60-c4.wav?v=63e7107b"`
    - Fragment: `"studio/choir-60-c4.wav?v=63e7107b#frag"`
    - Missing cache-bust hash: `"studio/choir-60-c4.wav"`
    - Non-hex cache-bust: `"studio/choir-60-c4.wav?v=not-hex"`
- **Expected Output / Fixture:**
  - `T-AC3-01`: On construction, `fetchFn.mock.calls.length === 0` and `getAudioContext.mock.calls.length === 0`.
  - `T-AC3-02`: Valid load fetches `./audio/studio-bank.json`, parses via `StudioBankCatalog.parse()`, and fetches `FIXTURE_CHOIR_C4` / `FIXTURE_IR` using relative `?v=<sha256>` URLs.
  - `T-AC3-03`: Every malformed manifest/zone/IR URL returns `{ ok: false, reason: "invalid-url", detail: expect.any(String) }` with `fetchFn` call count unchanged (`0` calls for that URL).
- **Boundary / Mutant-Killing Cases:** Testing all 8 URL attack classes kills regexes that forget `//`, `\`, `#`, `..`, leading `/`, or strict hex `?v=<sha256>`.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-3|invalid-url|cold-boot"
  ```

### AC-4 (US-2): Resampled Loop Continuity, Stereo IR Validation, Dedupe, Timeout & Dispose
- **Deterministic Input:**
  - `T-AC4-01` (**Resampled loop continuity PASS**): `FIXTURE_CHOIR_C4` (`sampleRate: 22050`, `loopStartSample: 0`, `loopEndSample: 12128`) decoded into a buffer at `sampleRate: 44100` (scale factor `2.0`, checked indices `0` and `24256`) where `|buf[0] - buf[24256]| === 0.002 < 0.005`.
  - `T-AC4-02` (**Resampled loop continuity FAIL**): Same zone decoded at `44100 Hz` where unscaled index `12128` has delta `0.000` (looks clean if buggy!) while scaled index `24256` has delta `0.010 >= 0.005`.
  - `T-AC4-03` (**One-shot bypass**): `FIXTURE_PIANO_C4` (`loop: false`) with large boundary delta `0.50` between first and last sample.
  - `T-AC4-04` (**Stereo IR check**): `FIXTURE_IR` decoded as mono (`numberOfChannels: 1, length: 24255`) and as empty stereo (`numberOfChannels: 2, length: 0`).
  - `T-AC4-05` (**Ref-counted dedupe & timeout isolation**): Launch two concurrent `prefetchForEvents` calls for `FIXTURE_STRINGS_D4` against a deferred `fetchFn`: Caller A timeout `25ms`, Caller B timeout `500ms`. Advance fake timers by `30ms`, then resolve deferred `fetchFn` at `100ms`.
  - `T-AC4-06` (**Retriable `degraded` state**): First fetch rejects with HTTP `503`; second retry succeeds `200`.
  - `T-AC4-07` (**Partial batch success**): Batch requests `[FIXTURE_CHOIR_C4, FIXTURE_BRASS_G4]`; choir resolves `200`, brass rejects `500`.
  - `T-AC4-08` (**Mid-fetch `dispose()`**): Start prefetch, call `loader.dispose()`, then resolve deferred fetch & decode promises.
- **Expected Output / Fixture:**
  - `T-AC4-01`: Zone resolves and `resolveZoneAsset("choir", 60)` returns the decoded buffer.
  - `T-AC4-02`: Rejected with `reason: "loop-discontinuity"`; zone NOT cached. (Directly kills any mutant that skips `decoded.sampleRate / zone.sampleRate` scaling!)
  - `T-AC4-03`: Succeeds; loop check bypassed for `loop: false`.
  - `T-AC4-04`: Both mono and zero-length IR rejected with `reason: "decode-error"`; `getImpulseResponse()` returns `null`.
  - `T-AC4-05`: `fetchFn` called **exactly `1` time**; at `30ms`, `AbortController.signal.aborted === false` (waiters decremented `2 -> 1`, NOT aborted!); Caller B resolves successfully with decoded buffer.
  - `T-AC4-06`: First call leaves loader degraded safely; retry clears fault and caches asset.
  - `T-AC4-07`: `Promise.allSettled` behavior preserves choir buffer while brass falls back.
  - `T-AC4-08`: Pending fetch aborted (`signal.aborted === true`); after late resolution, `resolveZoneAsset(...) === null`, `getImpulseResponse() === null`, and `0` unhandled rejections.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-4|loop-continuity|dedupe|dispose"
  ```

### AC-5 (US-3): 6-Family Studio Mapping & Bus Input Routing
- **Deterministic Input:** Schedule one note per `InstrumentKind` with all six studio zone buffers decoded:
  - `vocal` (MIDI `60`, no `cmd.timbre`), `strings` (MIDI `62`), `brass` (MIDI `67`), `woodwind` (MIDI `67`), `piano` (MIDI `60`), `organ` (MIDI `60`).
  - Also schedule `vocal` (MIDI `60`) WITH an explicit `cmd.timbre` profile, and a `strings` note whose `cmd.timbre.instrument` overrides to `"brass"`.
- **Expected Output / Fixture:**
  - `vocal` -> `choir` (`loop === true`), connected to `inputs.vocalInput`; when `!cmd.timbre` and studio piano buffer is decoded, an optional piano lead layer connects to `inputs.pianoInput`; when `cmd.timbre` is present, no extra unrequested piano lead layer is added.
  - `strings` -> `strings` (`loop === true`), connected to `inputs.pianoInput` (NEVER `vocalInput`).
  - `brass` -> `brass` (`loop === true`), connected to `inputs.pianoInput`.
  - `woodwind` -> `woodwinds` (`loop === true`), connected to `inputs.pianoInput`.
  - `piano` -> `piano` (`loop === false`), connected to `inputs.pianoInput`.
  - `organ` -> `organ` (`loop === true`), connected to `inputs.pianoInput`.
  - `cmd.timbre.instrument = "brass"` overrides `cmd.instrument = "strings"` and selects the `brass` zone.
  - When `inputs.pianoInput` is unavailable, non-vocal families fall back to `mixBus.getMasterNode()`.
- **Boundary / Mutant-Killing Cases:** Asserting `vocalInput` receives **0** connections from all five non-vocal families kills the silent-formant routing trap.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-5|routing|family"
  ```

### AC-6 (US-3): Expressive Envelopes, Velocity Warmth & Chord-Safe Legato
- **Deterministic Input:**
  - `T-AC6-01` (**Graph ordering**): Schedule a `strings` note; inspect node creation order and connection chain.
  - `T-AC6-02` (**Velocity warmth monotonicity**): Schedule identical `brass` notes at `velocity: 0.2`, `0.6`, and `1.0`.
  - `T-AC6-03` (**Hairpin filter ramp**): Schedule a `strings` note with `velocity: 0.25`, `endVelocity: 0.95`, `audioStartSec: 1.0`, `durationSec: 1.0`.
  - `T-AC6-04` (**Timbre honor**): Schedule a note with `cmd.timbre` specifying custom attack/release/brightness/warmth and vibrato.
  - `T-AC6-05` (**Legato crossfade**): On `partId: "p1", voiceSlot: 0`, schedule Note 1 (`start: 1.0, dur: 0.5`) followed by Note 2 (`start: 1.48, dur: 0.5`, overlapping by `20ms` / within `+0.025` adjacency window).
  - `T-AC6-06` (**Chord safety**): On `partId: "piano", voiceSlot: 0`, schedule C4 (`60`), E4 (`64`), G4 (`67`) all at `audioStartSec: 2.0` (and within `<= 1e-4` jitter: `2.00005`).
- **Expected Output / Fixture:**
  - `T-AC6-01`: Signal chain is `AudioBufferSourceNode -> BiquadFilterNode (type: "lowpass") -> GainNode` and envelope `GainNode` is the last gain allocated (`createdGains.at(-1)` invariant).
  - `T-AC6-02`: Scheduled initial LPF cutoff obeys `cutoff(0.2) < cutoff(0.6) < cutoff(1.0)`.
  - `T-AC6-03`: LPF `frequency` schedules a ramp ending at `endCutoffHz > startCutoffHz` at `noteEndSec = 2.0`.
  - `T-AC6-04`: Envelope attack/release reflect `TimbreProfileVO.fromDTO(cmd.timbre)` rather than bare family defaults; optional sine LFO connects when vibrato is enabled.
  - `T-AC6-05`: Note 1 ramps down smoothly over `15–40ms` anchored at `fadeStart = Math.max(now, Math.min(1.48, 1.50))`, remains tracked for `stopAll()`/`onended`, and does **not** invoke a second `source.stop()`.
  - `T-AC6-06`: None of C4, E4, or G4 crossfade/silence each other; all 3 remain active concurrently (`activeVoiceCount() === 3`).
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-6|velocity|hairpin|legato|chord"
  ```

### AC-7 (US-3): Instant Zero-Latency Fallback & Zero-Double-Stop Safety
- **Deterministic Input:**
  - `T-AC7-01`: Schedule notes when (a) studio mode is disabled, (b) catalog is unloaded, and (c) target zone buffer is not yet decoded.
  - `T-AC7-02`: Against `StrictAudioBufferSourceNode`, schedule overlapping legato notes, then execute in sequence: `fadeOutVoice()`, `cancelVoicesFrom(0)`, `stopAll()`, `source.onended()`, and a second `stopAll()`.
  - `T-AC7-03`: Schedule a future unstarted studio voice (`audioStartSec: now + 5.0`), then call `cancelVoicesFrom(now + 1.0)`.
- **Expected Output / Fixture:**
  - `T-AC7-01`: `fallbackVoice.scheduleNote` called synchronously (`0` microtask awaits, `0` studio `AudioBufferSourceNode` allocations).
  - `T-AC7-02`: `0` `InvalidStateError` throws; `fallbackVoice.fadeOutVoice`, `fallbackVoice.cancelVoicesFrom`, and `fallbackVoice.stopAll` are each invoked; `activeVoiceCount() === 0` after `stopAll()`.
  - `T-AC7-03`: Unstarted future voice is silenced and cleaned up with `0` throws.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-7|fallback|double-stop"
  ```

### AC-8 (US-4): Shared Stereo `ConvolverNode` & Synthetic Fallback IR
- **Deterministic Input:**
  - Construct `WebAudioPartMixBusAdapter` with `MockConvolverNode` support and `reverbWetGain = 0.30`.
  - Ensure bus channels for `vocal`, `strings`, `brass`, `woodwind`, `piano`, and `organ`.
- **Expected Output / Fixture:**
  - Exactly `1` shared `ConvolverNode` created via `ctx.createConvolver()` regardless of part count (`6` parts -> `1` convolver).
  - `normalize` is set to `true` **strictly before** `convolver.buffer` is assigned (verified via ordered event log).
  - Synthetic fallback IR buffer has: `numberOfChannels === 2`, `length === Math.round(sampleRate * 1.1)`, left channel `!==` right channel (stereo decorrelated), max `|sample| <= 0.82`, and final sample equals `0` (60ms fade-out to zero).
  - Calling fallback IR generation twice for the same `AudioContext` is deterministic (identical channel arrays via seeded Mulberry32 `0x4a495749`).
  - Newly allocated `reverbReturnGain` initializes at `0` before ramping to `0.30` (kills startup spike mutant).
  - Each part's post-stage node (`panner ?? depthGain`) connects both to `masterOut` (unity dry `1.0`) AND to its per-part `reverbSendGain -> convolver -> reverbReturnGain -> masterOut`.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-8|ConvolverNode|synthetic"
  ```

### AC-9 (US-4): Decoded IR Hot-Swap, Graceful Degradation & Teardown
- **Deterministic Input:**
  - `T-AC9-01` (**Decoded IR swap**): With active synthetic IR and `reverbWetGain = 0.30`, call `setReverbImpulseResponse(decodedStereoIr)`.
  - `T-AC9-02` (**Revert to fallback**): Call `setReverbImpulseResponse(null)`.
  - `T-AC9-03` (**Invalid buffers ignored**): Pass `{ numberOfChannels: 0, length: 100 }` and `{ numberOfChannels: 2, length: 1 }`.
  - `T-AC9-04` (**Missing `createConvolver`**): Construct bus with `NoConvolverAudioContext` and `reverbWetGain = 0.30`.
  - `T-AC9-05` (**Zero wet / null ctx**): Construct bus with `reverbWetGain = 0`, and separately with `ctx = null`.
  - `T-AC9-06` (**Role-switch rebuild**): Rebuild a part bus (`ensurePartBus`) across role change while reverb is active.
  - `T-AC9-07` (**Idempotent `dispose()`**): Call `dispose()` twice on an active reverb mix bus.
- **Expected Output / Fixture:**
  - `T-AC9-01`: `convolver.normalize === true`, `convolver.buffer === decodedStereoIr`, `reverbReturnGain` schedules 15ms click-mask ramp (`0.0001 -> 0.30`), dry path untouched.
  - `T-AC9-02`: Reverts `convolver.buffer` to cached synthetic stereo IR.
  - `T-AC9-03`: Previous valid `convolver.buffer` remains intact; `0` throws.
  - `T-AC9-04`: `0` throws; `0` convolver/IR allocations; dry routing works; telemetry reports reverb inactive/unavailable.
  - `T-AC9-05`: `0` `createConvolver()` calls; `0` synthetic IR buffer allocations.
  - `T-AC9-06`: Previous `reverbSendGain` is disconnected (no duplicate parallel send leak); new send connects cleanly.
  - `T-AC9-07`: All sends disconnected, `convolver.buffer` set to `null`, convolver and return gain disconnected, caches cleared; second `dispose()` is a no-op with `0` throws.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-9|hot-swap|degradation|teardown"
  ```

### AC-10 (US-5): Non-Blocking `WebAudioPlayer` Wiring & Quality Toggle
- **Deterministic Input:**
  - `T-AC10-01` (**Non-blocking `play()`**): Construct player in `studio-samples` mode with a `studioSampleLoader.prefetchForEvents` that returns a **never-resolving** deferred promise. Call `await player.play()`.
  - `T-AC10-02` (**Stale-generation guard**): Start playback in `studio-samples` mode (gen `1`), switch to `fast-offline` via `setQualityMode("fast-offline")` (gen `2`), then resolve gen `1`'s deferred IR promise.
  - `T-AC10-03` (**Unconditional cancellation forwarding**): Schedule active voice in `studio-samples`, downgrade to `fast-offline`, then invoke seek/stop/pause.
  - `T-AC10-04` (**Quality toggle & leak-free `dispose()`**): Register two listeners via `onQualityModeChange(cb)`. Verify callback fires on mode change; call `dispose()`, verify `subscriberCount() === 0` and `studioSampleLoader.dispose()` called once.
- **Expected Output / Fixture:**
  - `T-AC10-01`: `await player.play()` resolves immediately while prefetch promise is still pending; transport plays via fallback chain.
  - `T-AC10-02`: Stale gen `1` completion does **NOT** call `setReverbImpulseResponse` or raise `reverbWetGain` above `0`.
  - `T-AC10-03`: `studioVoice.cancelVoicesFrom` / `fadeOutVoice` / `stopAll` still forwarded alongside `hybridVoice` and `synthVoice`.
  - `T-AC10-04`: `getQualityMode()` reflects transitions; after `dispose()`, `subscriberCount() === 0` and no listener fires on subsequent checks.
- **SEiT Verification Oracle:**
  ```bash
  npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts -t "AC-10|WebAudioPlayer|stale|quality"
  ```

### AC-11 (US-6): Deterministic Unit Suite & Zero Regressions
- **Deterministic Input:** Full TypeScript typecheck and full Vitest suite across `web/`.
- **Expected Output / Fixture:** Exit code `0`, `0` test failures, `gate2Parity.test.ts` cold boot `< 300ms` passes, `purity.test.ts` passes (`playback/core/*.ts <= 500` LOC), and `loaderAndMixBus.test.ts` / `voices.test.ts` / `timbre.test.ts` pass unchanged.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```

### AC-12 (US-6): Goal Oracle Advancement (`4/6`) & Charter Path Guardrails
- **Deterministic Input:** Run the canonical natural playback oracle and inspect `git status --porcelain`.
- **Expected Output / Fixture:**
  - `./scripts/goal-natural-playback-oracle.sh` prints:
    - `BIZWF_ORACLE_METRIC=66.67`
    - `NATURAL_PLAYBACK_SUMMARY: checks=4/6 threshold_ok=False` (expected since Checks 5 & 6 belong to Epics 3 & 4)
    - Passing checks: `check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:orchestral-and-choir-sampler-contracts`, `check:web-typecheck-and-unit-tests`.
    - Only failing checks: `check:offline-wav-stem-natural-render` (Epic 3) and `check:e2e-natural-playback-and-mode-switch` (Epic 4).
  - All modified/added files are strictly within Charter Allowed Paths (`web/src/**`, `docs/epics/**`), with `0` edits to `pkg/core/**`, `web/src/contracts/**`, `web/public/audio/**`, `web/src/editor/**`, `web/e2e/**`, `scripts/build-audio-pack.mjs`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
- **SEiT Verification Oracle:**
  ```bash
  ./scripts/goal-natural-playback-oracle.sh || true
  git status --porcelain
  ```

---

## 3. Mutant-Killing Matrix

| Potential Behavioral Mutant | Test Case(s) That Kill It |
| :--- | :--- |
| Evaluating `qualityMode` before `forceSynth` in `resolvePlaybackConfig` | `T-AC2-06`, `T-AC2-07` |
| Leaving `reverbWetGain` unclamped or allowing `NaN`/`Infinity` | `T-AC2-08`..`T-AC2-11` |
| Fetching `studio-bank.json` or touching `AudioContext` in loader constructor | `T-AC3-01` |
| Allowing `//`, `/`, `..`, `\`, `#`, external origin, or missing `?v=<hex>` | `T-AC3-03` |
| Running `verifyLoopContinuity` on raw 22.05 kHz indices after 44.1 kHz resample | `T-AC4-02` |
| Aborting shared in-flight fetch when only 1 of 2 callers times out | `T-AC4-05` |
| Caching late-resolving buffers after `loader.dispose()` | `T-AC4-08` |
| Routing non-vocal instruments (`strings`, `brass`, `woodwind`, `piano`, `organ`) to `vocalInput` | `AC-5` bus-input assertions |
| Treating simultaneous chord tones (`|deltaStart| <= 1e-4`) as legato cutoffs | `T-AC6-06` |
| Calling `source.stop()` twice (legato fade + `stopAll()` / `onended`) | `T-AC7-02` |
| Setting `convolver.buffer` before `convolver.normalize = true` (+20 dB clip) | `AC-8` ordered event log |
| Initializing `reverbReturnGain` at `1.0` instead of `0` on allocation | `AC-8` gain-init assertion |
| Calling `ctx.createConvolver()` unconditionally when absent or `reverbWetGain === 0` | `T-AC9-04`, `T-AC9-05` |
| Awaiting `studioSampleLoader` inside `WebAudioPlayer.prepareBackendAndClock()` | `T-AC10-01` |
| Promoting decoded IR from a superseded prefetch generation after downgrade | `T-AC10-02` |
| Forgetting to clear `qualityModeListeners` in `dispose()` | `T-AC10-04` |

---

## 4. One-Shot `SEiT` Gate Sequence

```bash
# 1. Focused independent fixture suite
npx --prefix web vitest run src/playback/adapters/__tests__/studioSampleAndReverb.test.ts

# 2. Full web typecheck + regression suite (incl. purity.test.ts & gate2Parity.test.ts)
npm --prefix web run typecheck && npm --prefix web run test

# 3. Goal oracle check (expect 4/6 = 66.67%, Checks 1-4 green, Checks 5-6 deferred to Epics 3-4)
./scripts/goal-natural-playback-oracle.sh || true

# 4. Frozen contract & charter path guardrail check
git diff --stat -- web/src/contracts/playback.ts web/src/playback/core/session.ts pkg/core/
```
