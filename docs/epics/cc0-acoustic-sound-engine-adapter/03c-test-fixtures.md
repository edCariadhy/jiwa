# 03c. Independent Test Plan & Fixtures — `cc0-acoustic-sound-engine-adapter`

> **Epic:** `cc0-acoustic-sound-engine-adapter` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 3 of 5)  
> **Stage:** `3B` — QA Agent (`black-box`, independent test oracle)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`)  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md` (human-approved) and repository `AGENTS.md` (plus Epic 2 `03c-test-fixtures.md` for document formatting only). Zero files under `internal/adapters/*` or `(^|/)src/*` were read or modified.  
> **Primary Consumers:** `swe-agent` (red-green harness contract, without weakening oracles) and `seit-agent` (`07-working-tool.md` final verification).

---

## 1. Test Strategy, Independence Rules & Global Fixtures

### Test Pyramid & Scope

| Layer | Target Suite / Gate | Purpose |
| :--- | :--- | :--- |
| **Pure Unit / Contract** | `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` | Optional manifest zone bounds validation, pure multi-zone & multi-velocity resolution, 6-key tie-breaking, `[0.25, 4.0]` rate clamping, `requiredAssetsFor`, and `purity.test.ts` compliance |
| **Adapter / DSP / Lifecycle** | `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts` | Two-stage activation, Cache API reuse, detachment-safe `slice(0)` decoding, concurrency cap (`4`), monotonic progress, abort/HTTP 503/offline/partial-zone fallbacks, DSP gain/brightness hairpins, mix-bus routing, loop conversion, synchronous fallback + background warmup, and idempotent teardown |
| **Registry / Chunk / Guardrail** | `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` | Dynamic `import("./cc0AcousticEngine")` loader, zero static acoustic imports in `liveRuntime.ts` / `soundEngineRegistry.ts`, narrowed `soundfont`-only filename guard, zero cold-boot I/O |
| **Regression / Build / Budget** | `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` | Zero Go/TS/Vitest regressions, `>= 4` JS chunks, dedicated `cc0-acoustic-*.js`, `index-*.js <= 160 KB` raw and `<= 60 KB` gzipped |
| **Goal Oracle & Policy** | `./scripts/goal-pluggable-soundbanks-oracle.sh`, ontology/path checks | `>= 5/8` (`BIZWF_ORACLE_METRIC >= 62.50`), checks 1, 2, 3, 4 (`check:cc0-acoustic-engine-adapter`), and 7 `PASS`, `editor/domain/ports.ts` untouched at `15` interfaces, zero `*soundfont*` source files |

### Global Deterministic Fixtures

All tests MUST use injected fakes (`SoundbankLoaderPort`, `AudioContext`, `AudioBufferSourceNode`, `BiquadFilterNode`, `GainNode`, `AbortController`, `fallbackVoice`, `mixBus`) with zero live network access and zero global state leaks.

#### Fixture `FX-MANIFEST-CC0-MULTIZONE` (Multi-Velocity & Multi-Pitch Acoustic Pack)
```json
{
  "schemaVersion": "1.0",
  "engineId": "cc0-acoustic",
  "packId": "jiwa-cc0-chamber-v1",
  "license": "CC0-1.0",
  "totalBytes": 1200000,
  "assets": [
    {
      "id": "piano-c4-pp",
      "path": "piano/c4-pp.ogg",
      "bytes": 200000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "1111111111111111111111111111111111111111111111111111111111111111",
      "family": "piano",
      "rootMidi": 60,
      "minMidi": 21,
      "maxMidi": 108,
      "minVelocity": 0,
      "maxVelocity": 50,
      "sampleRate": 48000,
      "loop": false
    },
    {
      "id": "piano-c4-mf",
      "path": "piano/c4-mf.ogg",
      "bytes": 200000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "2222222222222222222222222222222222222222222222222222222222222222",
      "family": "piano",
      "rootMidi": 60,
      "minMidi": 21,
      "maxMidi": 108,
      "minVelocity": 51,
      "maxVelocity": 90,
      "sampleRate": 48000,
      "loop": false
    },
    {
      "id": "piano-c4-ff",
      "path": "piano/c4-ff.ogg",
      "bytes": 200000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "3333333333333333333333333333333333333333333333333333333333333333",
      "family": "piano",
      "rootMidi": 60,
      "minMidi": 21,
      "maxMidi": 108,
      "minVelocity": 91,
      "maxVelocity": 127,
      "sampleRate": 48000,
      "loop": false
    },
    {
      "id": "choir-a4-loop",
      "path": "choir/a4-ah.ogg",
      "bytes": 180000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "4444444444444444444444444444444444444444444444444444444444444444",
      "family": "vocals",
      "rootMidi": 69,
      "minMidi": 55,
      "maxMidi": 84,
      "minVelocity": 0,
      "maxVelocity": 127,
      "sampleRate": 48000,
      "loop": true,
      "loopStartSample": 12000,
      "loopEndSample": 108000
    },
    {
      "id": "strings-c4",
      "path": "strings/c4.ogg",
      "bytes": 180000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "5555555555555555555555555555555555555555555555555555555555555555",
      "family": "strings",
      "rootMidi": 60,
      "sampleRate": 44100,
      "loop": false
    },
    {
      "id": "organ-c3",
      "path": "organ/c3.ogg",
      "bytes": 190000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "6666666666666666666666666666666666666666666666666666666666666666",
      "family": "organ",
      "rootMidi": 48,
      "sampleRate": 48000,
      "loop": true,
      "loopStartSample": 4800,
      "loopEndSample": 96000
    },
    {
      "id": "pack-license-note",
      "path": "meta/readme.txt",
      "bytes": 50000,
      "format": "ogg",
      "mime": "audio/ogg",
      "sha256": "7777777777777777777777777777777777777777777777777777777777777777",
      "family": "metadata-readme"
    }
  ]
}
```

#### Fixture `FX-MANIFEST-SPARSE-LEGACY` (Backward Compatibility)
```json
{
  "schemaVersion": "1.0",
  "engineId": "cc0-acoustic",
  "packId": "sparse-legacy-v1",
  "license": "CC0-1.0",
  "totalBytes": 200000,
  "assets": [
    {
      "id": "strings-legacy",
      "path": "strings/legacy.ogg",
      "bytes": 200000,
      "format": "ogg",
      "mime": "audio/ogg",
      "family": "strings",
      "rootMidi": 60
    }
  ]
}
```

#### Fixture `FX-MANIFEST-PARTIAL-BOUNDS` (Single-Sided Zone Bounds)
```json
{
  "schemaVersion": "1.0",
  "engineId": "cc0-acoustic",
  "packId": "partial-bounds-v1",
  "license": "CC0-1.0",
  "totalBytes": 200000,
  "assets": [
    {
      "id": "piano-ff-only",
      "path": "piano/ff.ogg",
      "bytes": 100000,
      "format": "ogg",
      "mime": "audio/ogg",
      "family": "piano",
      "rootMidi": 60,
      "minVelocity": 96
    },
    {
      "id": "piano-low-only",
      "path": "piano/low.ogg",
      "bytes": 100000,
      "format": "ogg",
      "mime": "audio/ogg",
      "family": "piano",
      "rootMidi": 48,
      "maxMidi": 59
    }
  ]
}
```

#### Fixture `FX-MANIFEST-WRONG-ENGINE` (Engine ID Mismatch)
```json
{
  "schemaVersion": "1.0",
  "engineId": "soundfont",
  "packId": "sf2-wrong-for-cc0",
  "license": "MIT",
  "totalBytes": 1024,
  "assets": [
    {
      "id": "choir-sf2",
      "path": "sf2/choir.sf2",
      "bytes": 1024,
      "format": "sf2",
      "mime": "application/octet-stream"
    }
  ]
}
```

#### Fixture `FX-EVENTS-CHORAL-DYNAMIC` (Choral Hairpin + Extreme Pitch + Missing Family)
| Event ID | Part / Instrument | MIDI Pitch | Start Velocity | End Velocity | Duration (s) | Expected Resolution |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `ev-sop-pp` | `soprano` (`vocal`) | `69` (`A4`) | `34` | `34` | `1.0` | `choir-a4-loop`, rate `1.0`, loop enabled |
| `ev-sop-hairpin` | `choir` | `69` (`A4`) | `34` | `114` | `2.0` | `choir-a4-loop`, brightness linear ramp (`|end - start| > 1 Hz`) |
| `ev-piano-sub` | `piano` | `21` (`A0`) | `70` | `70` | `0.5` | `piano-c4-mf`, raw `2^((21-60)/12) = 0.1051` -> clamped `0.25` |
| `ev-piano-top` | `piano` | `108` (`C8`) | `105` | `105` | `0.5` | `piano-c4-ff`, raw `2^((108-60)/12) = 16.0` -> clamped `4.0` |
| `ev-piano-octave-up` | `piano` | `72` (`C5`) | `40` | `40` | `0.5` | `piano-c4-pp`, rate `2.0` (exact) |
| `ev-brass-missing` | `brass` | `60` (`C4`) | `80` | `80` | `0.5` | `undefined` -> synchronous `fallbackVoice` |
| `ev-organ-late` | `organ` | `48` (`C3`) | `72` | `72` | `1.5` | `organ-c3`, rate `1.0`, used for late-score warmup test |

---

## 2. Acceptance Criteria Test Matrix (`AC-1` – `AC-12`)

### AC-1 — Manifest Zone Bounds Validation (`soundbankManifest.ts`)

- **Goal:** Verify optional `minVelocity`, `maxVelocity`, `minMidi`, and `maxMidi` fields validate strictly as integers in `[0, 127]` without breaking sparse/legacy manifests or purity limits.
- **Deterministic Input & Expected Output:**
  - **T1.1 (Valid full bounds):** Parsing `FX-MANIFEST-CC0-MULTIZONE` succeeds; returned asset objects are frozen and retain exact `minVelocity`, `maxVelocity`, `minMidi`, and `maxMidi` values.
  - **T1.2 (Legacy sparse manifest):** Parsing `FX-MANIFEST-SPARSE-LEGACY` succeeds; omitted optional bound fields are NOT synthesized onto the frozen asset object (`"minVelocity" in asset === false`).
  - **T1.3 (Partial single-sided bounds):** Parsing `FX-MANIFEST-PARTIAL-BOUNDS` succeeds; `piano-ff-only` retains `minVelocity: 96` without `maxVelocity`; `piano-low-only` retains `maxMidi: 59` without `minMidi`.
  - **T1.4 (Independent `rootMidi`):** Asset with `rootMidi: 36, minMidi: 48, maxMidi: 72` (extrapolated root outside zone range) parses without error. Non-zone asset with no `rootMidi` parses without error.
  - **T1.5 (Boundary values `0` and `127`):** `minVelocity: 0, maxVelocity: 127, minMidi: 0, maxMidi: 127` and single-point zones (`minMidi: 60, maxMidi: 60`) all succeed.
- **Boundary / Mutant-Killing Cases:**
  - **M1.1 (Float bounds):** `minVelocity: 50.5` or `maxMidi: 60.1` -> MUST throw `ErrInvalidPlaybackPlan`.
  - **M1.2 (Out-of-range bounds):** `minVelocity: -1`, `maxVelocity: 128`, `minMidi: -1`, `maxMidi: 128` -> MUST throw `ErrInvalidPlaybackPlan`.
  - **M1.3 (Non-number / NaN / Infinity):** `minVelocity: "64"`, `maxMidi: NaN`, `minMidi: Infinity` -> MUST throw `ErrInvalidPlaybackPlan`.
  - **M1.4 (Inverted pair):** `minVelocity: 90, maxVelocity: 40` or `minMidi: 72, maxMidi: 48` -> MUST throw `ErrInvalidPlaybackPlan`.
  - **M1.5 (Purity & forbidden-token guard):** `soundbankManifest.ts` MUST be `<= 500` lines and contain zero occurrences of `window` or `performance` (including inside string literals/error messages).
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticCatalog.test.ts soundbankManifest.test.ts purity.test.ts && \
  wc -l web/src/playback/core/soundbankManifest.ts
  ```

---

### AC-2 — Pure Multi-Zone & Multi-Velocity Resolution (`cc0AcousticCatalog.ts`)

- **Goal:** Verify deterministic zone resolution, canonical family aliasing, exact family matching, six-key tie-breaking, and `[0.25, 4.0]` playback rate clamping in a pure module.
- **Deterministic Input & Expected Output:**
  - **T2.1 (Canonical family aliases):** `vocal`, `vocals`, `voice`, `voices` (any case, e.g., `"VOCALS"`) resolve to `"choir"`; `"woodwind"` resolves to `"woodwinds"`; all 7 families (`choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`, `percussion`) are recognized; `"metadata-readme"` is ignored without throwing.
  - **T2.2 (Exact family matching):** Querying `("brass", 60, 80)` against `FX-MANIFEST-CC0-MULTIZONE` returns `undefined` (zero cross-family substitution to `piano` or `strings`).
  - **T2.3 (Velocity layer selection):** Querying `piano` at pitch `60` returns `piano-c4-pp` for velocity `34`, `piano-c4-mf` for velocity `70`, and `piano-c4-ff` for velocity `114`. Velocity `< 0` clamps to `0`; velocity `> 127` clamps to `127`.
  - **T2.4 (Two-octave playback rate clamp):**
    - Pitch `21` vs `rootMidi: 60` -> playback rate `0.25` (clamped from `0.1051`).
    - Pitch `36` vs `rootMidi: 60` -> playback rate `0.25` (exact `-2` octaves).
    - Pitch `72` vs `rootMidi: 60` -> playback rate `2.0` (exact `+1` octave).
    - Pitch `84` vs `rootMidi: 60` -> playback rate `4.0` (exact `+2` octaves).
    - Pitch `108` vs `rootMidi: 60` -> playback rate `4.0` (clamped from `16.0`).
  - **T2.5 (Six-key deterministic tie-break order):** Dedicated fixtures verify each tie-break tier in isolation:
    1. Pitch-range distance wins over velocity-range distance (in-range `[48, 72]` beats out-of-range `[73, 96]` for MIDI `60`).
    2. Velocity-range distance wins over closer `rootMidi` (matching velocity layer `[91, 127]` at `rootMidi: 67` beats wrong layer `[0, 50]` at `rootMidi: 60` for vel `100`).
    3. Root pitch distance wins inside matching pitch+velocity layers.
    4. Velocity midpoint distance breaks overlapping/gapped velocity ties (vel `64` picks layer midpoint `65` over `40`).
    5. Range specificity: narrow `[55, 65]` beats wildcard `[0, 127]` on identical distances.
    6. Lower `rootMidi`, then earlier manifest index breaks identical zones deterministically.
- **Boundary / Mutant-Killing Cases:**
  - **M2.1 (Wrong engine ID):** Passing `FX-MANIFEST-WRONG-ENGINE` (`engineId: "soundfont"`) -> MUST throw `ErrInvalidPlaybackPlan`.
  - **M2.2 (Empty playable zones):** Manifest with only `family: "metadata-readme"` or missing `rootMidi` on playable assets -> MUST throw `ErrInvalidPlaybackPlan`.
  - **M2.3 (Invalid pitch):** Non-finite, `NaN`, or out-of-range pitch -> returns `undefined` (never `NaN` playback rate).
  - **M2.4 (Old 1-octave clamp regression):** If rate were clamped to `[0.5, 2.0]`, pitch `36` (`0.25`) and pitch `84` (`4.0`) would fail immediately.
  - **M2.5 (Purity & LOC):** `cc0AcousticCatalog.ts` MUST be `<= 500` lines and pass `purity.test.ts` with zero DOM/Web Audio/forbidden tokens.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticCatalog.test.ts purity.test.ts && \
  wc -l web/src/playback/core/cc0AcousticCatalog.ts
  ```

---

### AC-3 — Deduplicated Required Assets (`requiredAssetsFor`)

- **Goal:** Verify `Cc0AcousticCatalog.requiredAssetsFor(events)` plans downloads deterministically using attack velocity and manifest declaration order.
- **Deterministic Input & Expected Output:**
  - **T3.1 (Attack velocity drives selection):** Event with `startVelocity: 34, endVelocity: 114` on `piano` pitch `60` selects `piano-c4-pp` (attack velocity `34`), NOT `piano-c4-ff`.
  - **T3.2 (Deduplication & manifest order):** Input events in reverse order `[organ-c3, piano-c4-ff, strings-c4, piano-c4-ff]` return `[piano-c4-ff, strings-c4, organ-c3]` (deduplicated by asset ID, sorted in manifest declaration order).
  - **T3.3 (Unresolved events skipped safely):** Including `ev-brass-missing` (missing family) and an out-of-range pitch event skips them silently without throwing.
  - **T3.4 (Empty event list):** `requiredAssetsFor([])` returns `[]`.
- **Boundary / Mutant-Killing Cases:**
  - **M3.1:** Using `endVelocity` instead of attack velocity -> fails `T3.1`.
  - **M3.2:** Preserving first-seen event order instead of manifest declaration order -> fails `T3.2`.
  - **M3.3:** Returning duplicate asset entries when two notes share a zone -> fails `T3.2`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticCatalog.test.ts
  ```

---

### AC-4 — Two-Stage Activation & Strict Manifest Validation (`Cc0AcousticEngine`)

- **Goal:** Verify `Cc0AcousticEngine` (`id: "cc0-acoustic"`) loads `cc0/manifest.json` (overridable) on first activation, enforces engine ID matching, and avoids unnecessary asset fetches or `AudioContext` lookups.
- **Deterministic Input & Expected Output:**
  - **T4.1 (Default manifest path):** Activating with default options calls `soundbankLoader.loadManifest("cc0/manifest.json", ...)`. Activating with custom `manifestPath: "custom/pack.json"` calls `loadManifest("custom/pack.json", ...)`.
  - **T4.2 (Empty events — Stage 1 only):** Activating with `events: []` fetches/validates manifest, succeeds with `ok: true`, performs `0` `loadAsset` calls, and performs `0` `AudioContext` lookups.
  - **T4.3 (Score-driven prefetch — Stage 2):** Activating with `[ev-piano-sub, ev-piano-top, ev-sop-pp, ev-brass-missing]` calls `loadAsset` for ONLY `piano-c4-mf`, `piano-c4-ff`, and `choir-a4-loop` (skips `piano-c4-pp`, `strings-c4`, `organ-c3`, and missing `brass`).
  - **T4.4 (All required zones already decoded):** Re-activating with the same events after initial activation performs `0` `loadAsset` calls and `0` additional `AudioContext` lookups.
- **Boundary / Mutant-Killing Cases:**
  - **M4.1 (Mismatched `engineId`):** Manifest returned with `engineId: "soundfont"` (`FX-MANIFEST-WRONG-ENGINE`) -> activation returns `{ ok: false, reason: "invalid-manifest" }`.
  - **M4.2 (Skipped manifest check on empty events):** Returning ready on `events: []` without calling `loadManifest` -> fails `T4.2` (must always verify Stage 1 manifest).
  - **M4.3 (Over-fetching all pack assets):** Fetching unused `strings-c4` or `organ-c3` during `T4.3` -> fails exact asset call count assertion.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticEngine.test.ts
  ```

---

### AC-5 — Cache Reuse, Monotonic Progress, Concurrency Cap & Abort Safety

- **Goal:** Verify repeat activations reuse cached manifest and decoded buffers, multi-zone downloads cap concurrency at `4`, emit monotonic progress tagged with `engineId: "cc0-acoustic"`, clone buffers before decode, and handle abort cleanly.
- **Deterministic Input & Expected Output:**
  - **T5.1 (Deactivate + re-activate reuse):** After `deactivate()` and subsequent `activate()`, `loadManifest` is NOT re-fetched for the cached catalog and already-decoded zones make `0` `loadAsset` / `decodeAudioData` calls.
  - **T5.2 (Bounded concurrency `4`):** Activating a score requiring `8` distinct uncached zones tracks `inFlight` peak count `<= 4` throughout download/decode.
  - **T5.3 (Monotonic aggregated progress):** All emitted `onProgress` events carry `engineId: "cc0-acoustic"` and monotonically non-decreasing aggregated `fraction` in `[0, 1]` ending at `1` when complete.
  - **T5.4 (Detachment-safe `buffer.slice(0)`):** Fake `decodeAudioData` asserts the passed `ArrayBuffer` is a distinct cloned copy (`passed !== original`) and handles both Promise-returning and legacy callback-style `decodeAudioData`.
  - **T5.5 (Concurrent deduplication & ref-counted abort):** Two concurrent requests for the same asset issue only `1` `loadAsset` call; aborting one caller keeps the transfer alive for the other; aborting all callers cancels the underlying `AbortController` and resolves to `reason: "cancelled"` with `0` unhandled rejections.
- **Boundary / Mutant-Killing Cases:**
  - **M5.1 (Passing original buffer without `slice(0)`):** Mutating/detaching the buffer inside fake `decodeAudioData` breaks caller assertions -> killed by `T5.4`.
  - **M5.2 (Unbounded concurrency):** Launching all `8` downloads simultaneously -> fails `peakInFlight <= 4`.
  - **M5.3 (Progress regression):** Emitting `fraction: 0.7` then `0.4` across parallel zone completions -> fails monotonic invariant in `T5.3`.
  - **M5.4 (Missing `engineId` on progress event):** Progress event missing `engineId: "cc0-acoustic"` -> fails `T5.3`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticEngine.test.ts
  ```

---

### AC-6 — HTTP 503, Offline, Missing Context & Partial/Total Zone Fallback

- **Goal:** Verify typed failure mapping into `SoundEngineRegistry` fallback to `fast-offline`, partial zone resilience, and fast-fail when `AudioContext` is absent or closed.
- **Deterministic Input & Expected Output:**
  - **T6.1 (Manifest failure modes):** Each loader failure (`http-error` HTTP `503`, `offline`, `timeout`, `invalid-manifest`) returns the corresponding typed failure; when driven through `SoundEngineRegistry`, `activeEngineId` falls back cleanly to `"fast-offline"` with `0` unhandled rejections.
  - **T6.2 (Partial zone failure survives):** Score requires `2` zones (`piano-c4-mf`, `choir-a4-loop`); `piano-c4-mf` decodes while `choir-a4-loop` fails decode. Activation succeeds (`ok: true`); `piano-c4-mf` plays via acoustic sample while `choir-a4-loop` delegates synchronously to `fallbackVoice`.
  - **T6.3 (Total zone failure triggers fallback):** Both required zones fail fetch or decode (`0` decoded zones available) -> activation fails with typed failure, and registry falls back to `"fast-offline"`.
  - **T6.4 (Missing or closed `AudioContext` fails fast):** When `events` require decoding at least one zone and `audioSession` returns `null` or `state: "closed"`, activation returns `reason: "activation-failed"` BEFORE calling `loadAsset` (`0` wasted asset downloads).
- **Boundary / Mutant-Killing Cases:**
  - **M6.1 (Swallowing total decode failure):** Returning `ok: true` when `0` required zones decoded -> fails `T6.3`.
  - **M6.2 (Fetching assets before checking `AudioContext`):** `loadAsset` called when context is `closed` -> fails `T6.4`.
  - **M6.3 (Aborting entire activation on 1 bad zone):** Failing activation when 1 of 2 zones fails decode -> fails `T6.2`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticEngine.test.ts
  ```

---

### AC-7 — Calibrated Gain, Brightness Hairpins, Mix Bus Routing & Loops

- **Goal:** Verify the per-note Web Audio signal graph, dynamic loudness and brightness hairpins, mix-bus routing, and sample-rate-aware loop bounds.
- **Deterministic Input & Expected Output:**
  - **T7.1 (Exact signal chain order):** Scheduling a decoded note constructs `AudioBufferSourceNode` -> low-pass `BiquadFilterNode` (`type: "lowpass"`) -> envelope `GainNode` -> destination bus. The envelope `GainNode` is allocated AFTER the filter node (last node created before connecting to bus).
  - **T7.2 (Part mix-bus routing & master fallback):**
    - Vocal part (`soprano`, `choir`, `vocal`) connects envelope `GainNode` to `mixBus` vocal input.
    - Non-vocal part (`piano`, `strings`, `organ`) connects envelope `GainNode` to `mixBus` piano input.
    - When no part bus exists, connects to master fallback node.
  - **T7.3 (Calibrated gain & brightness hairpin):**
    - Start/end gains match `velocityToMusicalGain` (max gain `0.9`), yielding strictly louder gain for velocity `114` vs `34`.
    - Low-pass cutoff scales base cutoff by `velocityToBrightnessScale` and clamps strictly to `[200, 18000]` Hz.
    - On `ev-sop-hairpin` (`34 -> 114`), `filter.frequency.linearRampToValueAtTime` is scheduled because `|endCutoff - startCutoff| > 1` Hz. On flat velocity (`34 -> 34`), no redundant ramp is scheduled.
  - **T7.4 (Sample-rate-aware loop conversion):**
    - `choir-a4-loop` (`loop: true`, `sampleRate: 48000`, `loopStartSample: 12000`, `loopEndSample: 108000`) on a `3.0s` buffer sets `source.loop = true`, `source.loopStart = 0.25`, `source.loopEnd = 2.25`.
    - On a shorter `2.0s` buffer, `loopEnd` clamps to `2.0`.
    - When `asset.sampleRate` is omitted, falls back to `decodedBuffer.sampleRate`.
    - When `asset.loop !== true` or `loopEnd <= loopStart`, `source.loop` stays `false`.
  - **T7.5 (Optional vibrato LFO):** Vibrato LFO oscillator is created ONLY when timbre metadata enables vibrato; zero extra oscillator nodes otherwise.
- **Boundary / Mutant-Killing Cases:**
  - **M7.1 (Swapped node order):** Allocating envelope `GainNode` before `BiquadFilterNode` or bypassing filter -> fails `T7.1`.
  - **M7.2 (Hard-coding 44100 Hz for loops):** Using `44100` instead of `asset.sampleRate` (`48000`) yields `loopStart = 0.2721` instead of `0.25` -> fails `T7.4`.
  - **M7.3 (Routing vocals to piano bus):** Wrong mix-bus channel -> fails `T7.2`.
  - **M7.4 (Linear velocity gain instead of `velocityToMusicalGain`):** Wrong gain ratio at `pp` vs `ff` -> fails `T7.3`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticEngine.test.ts
  ```

---

### AC-8 — Synchronous Fallback, Background Warmup & Idempotent Teardown

- **Goal:** Verify `scheduleNote()` never stalls playback, warms missing zones once in the background, handles duplicate voice IDs safely, and preserves container ownership boundaries on `deactivate()` / `dispose()`.
- **Deterministic Input & Expected Output:**
  - **T8.1 (Strictly synchronous fallback):** Calling `scheduleNote()` when engine is unloaded/not ready, when family is missing (`brass`), or when matched zone (`organ-c3`) is not yet decoded returns synchronously and immediately delegates to `fallbackVoice.scheduleNote(...)` with `0` awaited promises.
  - **T8.2 (Single-flight background warmup & failure cache):** Triggering 3 back-to-back `scheduleNote()` calls for undecoded `organ-c3` while engine is ready invokes `loadAsset("organ-c3")` exactly `1` time. If that warmup fails with a non-abort error, a 4th note does NOT retry (no retry storm). After `deactivate()` + re-`activate()`, the failure set is cleared so `organ-c3` can be retried.
  - **T8.3 (Voice lifecycle forwarding & duplicate IDs):** Scheduling two notes with the same `voiceId` stops and disconnects the first voice cleanly before tracking the second. `cancelVoicesFrom`, `fadeOutVoice`, and `stopAll` stop tracked acoustic voices AND forward to `fallbackVoice`.
  - **T8.4 (Idempotent stop/disconnect):** Calling `stopAll()`, then `deactivate()`, then `dispose()` calls `source.stop()` at most once per voice and throws zero double-stop errors.
  - **T8.5 (Deactivate vs Dispose ownership):**
    - `deactivate()` stops active/fallback voices and aborts background warmup fetches, while preserving catalog and decoded buffers.
    - `dispose()` aborts all transfers, disconnects remaining nodes, clears local caches, and does **NOT** call `.dispose()` on injected `soundbankLoader`, `audioSession`, or `mixBus`.
- **Boundary / Mutant-Killing Cases:**
  - **M8.1 (Retry storm on failed zone):** Calling `loadAsset` on every repeated note after failure -> fails `T8.2`.
  - **M8.2 (Disposing shared container collaborator):** Calling `soundbankLoader.dispose()` or `mixBus.dispose()` from `engine.dispose()` -> fails `T8.5`.
  - **M8.3 (Double-stop exception):** Calling `source.stop()` twice on voice replacement + `stopAll()` -> fails `T8.4`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- cc0AcousticEngine.test.ts
  ```

---

### AC-9 — Lazy Dynamic Registration & Dedicated Rollup Chunk

- **Goal:** Verify `"cc0-acoustic"` is lazily registered via dynamic import with zero cold-boot overhead and built into an isolated `cc0-acoustic-*.js` Rollup chunk.
- **Deterministic Input & Expected Output:**
  - **T9.1 (Dynamic loader export):** `soundEngineRegistry.ts` exports `createLazyCc0AcousticEngineLoader` using dynamic `import("./cc0AcousticEngine")` and has zero static value imports of `cc0AcousticEngine` or `cc0AcousticCatalog`.
  - **T9.2 (Runtime registration order & cold-boot silence):** `liveRuntime.ts` registers `"cc0-acoustic"` before `options?.registerSoundEngines` (allowing test overrides). Cold boot emits `0` network `fetch` calls, `0` `caches.open` calls, and `0` `AudioContext` instantiations.
  - **T9.3 (Dedicated Rollup chunk):** `web/vite.config.ts` matches `core/cc0AcousticCatalog` and `adapters/cc0AcousticEngine` returning `"cc0-acoustic"` BEFORE the `/src/playback/` rule; `npm --prefix web run build` emits a `web/dist/assets/cc0-acoustic-*.js` file.
- **Boundary / Mutant-Killing Cases:**
  - **M9.1 (Static import leak):** Any static `import ... from "...cc0Acoustic..."` in `liveRuntime.ts` or `soundEngineRegistry.ts` -> fails static check in `soundEngineRegistryAndLoader.test.ts`.
  - **M9.2 (Rule ordering bug in `vite.config.ts`):** Placing `CC0_ACOUSTIC_RE` after `/src/playback/` collapses the engine into the main `playback` chunk -> fails `cc0-acoustic-*.js` existence check.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run build && \
  ls web/dist/assets/cc0-acoustic-*.js && \
  npm --prefix web run test -- soundEngineRegistryAndLoader.test.ts
  ```

---

### AC-10 — Dedicated Vitest Suites & Epic 2 Guardrail Update

- **Goal:** Verify full test coverage, narrowed `soundfont`-only filename guard, clean TypeScript types, and zero Vitest regressions.
- **Deterministic Input & Expected Output:**
  - `cc0AcousticCatalog.test.ts` and `cc0AcousticEngine.test.ts` exist and pass.
  - `soundEngineRegistryAndLoader.test.ts` forbids `*soundfont*` non-test filenames (no longer banning `cc0` filenames) and enforces zero static acoustic imports in `liveRuntime.ts` and `soundEngineRegistry.ts`.
  - `npm --prefix web run typecheck` exits `0`.
  - `npm --prefix web run test` exits `0`.
- **Boundary / Mutant-Killing Cases:**
  - **M10.1:** Introducing a `soundfont*.ts` file inside `web/src/playback/` -> MUST fail `soundEngineRegistryAndLoader.test.ts`.
  - **M10.2:** Weakening or deleting static import assertions -> fails code review / oracle check.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```

---

### AC-11 — Go Core, Bundle Budgets & Goal Oracle Lift (`5/8`, `62.50%`)

- **Goal:** Confirm Go core remains green, bundle stays within budget, and goal oracle advances to `5/8` (`62.50%`).
- **Deterministic Input & Expected Output:**
  - `go test -race -count=1 ./pkg/core/...` passes.
  - `web/dist/assets/*.js` has `>= 4` JS chunks including `cc0-acoustic-*.js`.
  - `web/dist/assets/index-*.js` is `<= 160 KB` (`163840` bytes) raw and `<= 60 KB` (`61440` bytes) gzipped.
  - `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for checks `1`, `2`, `3`, `4` (`check:cc0-acoustic-engine-adapter`), and `7` (`>= 5/8`, `BIZWF_ORACLE_METRIC >= 62.50`).
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run build && \
  python3 -c 'import glob, gzip, os; js=glob.glob("web/dist/assets/*.js"); assert len(js)>=4, js; cc0=glob.glob("web/dist/assets/cc0-acoustic-*.js"); assert cc0, "missing cc0 chunk"; idx=glob.glob("web/dist/assets/index-*.js"); assert len(idx)==1, idx; raw=os.path.getsize(idx[0]); gz=len(gzip.compress(open(idx[0],"rb").read())); assert raw<=163840 and gz<=61440, (raw,gz); print(f"OK chunks={len(js)} cc0={cc0[0]} raw={raw}B gz={gz}B")' && \
  ./scripts/goal-pluggable-soundbanks-oracle.sh
  ```

---

### AC-12 — Ontology & Charter Path Guardrails

- **Goal:** Verify strict architectural boundaries, untouched frozen files, and zero forbidden `soundfont` files.
- **Deterministic Input & Expected Output:**
  - `web/src/editor/domain/ports.ts` remains untouched with exactly `15` `export interface` declarations.
  - `web/src/main.ts` remains untouched.
  - Zero `*soundfont*` source files exist under `web/src/playback/`.
  - `git diff --name-only` contains only files inside `web/src/playback/**`, `web/vite.config.ts`, and epic docs (zero edits to `pkg/core/**`, `web/public/audio/**`, `web/src/editor/**`, `web/src/main.ts`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`).
- **SEiT Verification Oracle:**
  ```bash
  python3 -c 'import re; t=open("web/src/editor/domain/ports.ts").read(); n=len(re.findall(r"^\s*export\s+interface\s+",t,re.M)); assert n==15, f"got {n}"; print("OK: 15 interfaces")' && \
  test -z "$(find web/src/playback -iname '*soundfont*' -not -path '*/__tests__/*')" && \
  git diff --name-only main...HEAD
  ```

---

## 3. Mutant-Killing Summary

| Behavioral Mutant | Killing Test(s) |
| :--- | :--- |
| Inverted / float / out-of-range zone bounds accepted | `M1.1`, `M1.2`, `M1.3`, `M1.4` |
| Forbidden token `window` / `performance` in error text | `M1.5`, `M2.5` |
| Cross-family substitution when family missing | `T2.2` |
| Old `[0.5, 2.0]` playback rate clamp | `T2.4`, `M2.4` |
| Broken 6-key tie-break precedence | `T2.5` |
| `requiredAssetsFor` using `endVelocity` or duplicates | `T3.1`, `T3.2`, `M3.1`–`M3.3` |
| Skipping Stage 1 manifest verification on empty events | `T4.2`, `M4.2` |
| Decoding without `buffer.slice(0)` clone | `T5.4`, `M5.1` |
| Unbounded download concurrency (`> 4`) | `T5.2`, `M5.2` |
| Non-monotonic or untagged progress updates | `T5.3`, `M5.3`, `M5.4` |
| Total decode failure swallowed as ready | `T6.3`, `M6.1` |
| Fetching zones before checking closed/missing `AudioContext` | `T6.4`, `M6.2` |
| Hard-coding `44100` Hz for loop sample conversion | `T7.4`, `M7.2` |
| Wrong mix-bus channel or linear velocity gain | `T7.2`, `T7.3`, `M7.3`, `M7.4` |
| Retry storm on failed background zone warmup | `T8.2`, `M8.1` |
| Double-stop exception or disposing shared container deps | `T8.4`, `T8.5`, `M8.2`, `M8.3` |
| Static import leak or `cc0-acoustic` merged into main chunk | `T9.1`, `T9.3`, `M9.1`, `M9.2` |

---

## 4. SEiT Final Verification Sequence

Run in order when verifying `07-working-tool.md`:

```bash
go test -race -count=1 ./pkg/core/... && \
npm --prefix web run typecheck && \
npm --prefix web run test && \
npm --prefix web run build && \
./scripts/goal-pluggable-soundbanks-oracle.sh
```
