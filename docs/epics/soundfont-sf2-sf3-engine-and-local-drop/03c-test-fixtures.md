# 03c. Test Plan & Independent Fixtures — `soundfont-sf2-sf3-engine-and-local-drop`

> **Epic:** `soundfont-sf2-sf3-engine-and-local-drop` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 4 of 5)
> **Author Role:** QA Agent (Stage 3B — Independent Black-Box Test Oracle)
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`)
> **Information Asymmetry:** Authored strictly from `02b-epic-prd.md` and `AGENTS.md`. Zero files under `internal/adapters/*` or `(^|/)src/*` were read or written.
> **Coverage:** Complete `AC-1` – `AC-14` matrix with deterministic input/output fixtures, mutant-killing boundary cases, and exact `SEiT` oracle commands.

---

## 1. Pre-Flight & Shared Fixture Specifications

### 1.1 Upstream Gate Check

| Artifact | Status | Approved By | Notes |
| :--- | :--- | :--- | :--- |
| `01-destination-document.md` | `approved` | `goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness` | Charter verified |
| `02b-epic-prd.md` | `approved` | `goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness` | Primary oracle input |
| `04a-trd-i-c4.md` | `draft` | — | Running in parallel (not yet published) |
| `03c-test-fixtures.md` | `draft` -> handoff | `qa-agent` | This document |

### 1.2 Synthetic Deterministic Binary Fixtures (Spec Only)

Because no binary audio files are committed to the repository, Vitest suites construct deterministic in-memory `Uint8Array` / `ArrayBuffer` payloads using the following exact specifications:

#### `FIX-SF2-MIN` (Minimal Valid SF2 2.01 PCM Bank)
- **Container:** `RIFF` + `<riffSize:u32le>` + `sfbk`
  - `LIST` `INFO`: `ifil` = `{ major: 2, minor: 1 }`, `INAM` = `"Jiwa Test SF2\0"`
  - `LIST` `sdta`: `smpl` = 16-bit signed LE PCM buffer (e.g., `256` frames = `512` bytes of deterministic non-zero sine/ramp samples; optional `sm24` of `256` bytes in `FIX-SF2-WITH-SM24` variant)
  - `LIST` `pdta`: exact record strides with terminal sentinel records:
    - `phdr` (`38` bytes × 4 records):
      1. Preset `Grand Piano`: `bank=0, preset=0, bagNdx=0`
      2. Preset `Choir Aah`: `bank=0, preset=52, bagNdx=1`
      3. Preset `Standard Kit`: `bank=128, preset=0, bagNdx=2` (percussion — must be excluded by melodic cascade)
      4. Sentinel `EOP`: `bagNdx=3`
    - `pbag` (`4` bytes × 4 records): `genNdx = [0, 2, 4, 5]`
    - `pgen` (`4` bytes × 5 records): preset-level `instrument` (`41`), `keyRange` (`43`), `coarseTune` (`51`)
    - `inst` (`22` bytes × 3 records): `PianoInst` (`bagNdx=0`), `ChoirInst` (`bagNdx=1`), Sentinel `EOI` (`bagNdx=2`)
    - `ibag` (`4` bytes × 3 records): `genNdx = [0, 3, 6]`
    - `igen` (`4` bytes × 6 records): `keyRange` (`43`), `velRange` (`44`), `sampleID` (`53`), `sampleModes` (`54`), `overridingRootKey` (`58`), `fineTune` (`52`)
    - `shdr` (`46` bytes × 3 records):
      1. Sample `PianoC4`: `start=0, end=128, startLoop=16, endLoop=112, sampleRate=44100, originalPitch=60, pitchCorrection=0, sampleType=0x0001` (mono PCM, `(type & 0x10) === 0`)
      2. Sample `ChoirA4`: `start=128, end=256, startLoop=144, endLoop=240, sampleRate=44100, originalPitch=69, pitchCorrection=-10, sampleType=0x0001`
      3. Sentinel `EOS`
- **Expected classification:** `format: "sf2"`

#### `FIX-SF3-MIN` (Minimal Valid SF3 Ogg/Vorbis Bank)
- **Container:** Same RIFF/`sfbk` structure as `FIX-SF2-MIN`, except:
  - `ifil` = `{ major: 3, minor: 0 }`
  - `sdta/smpl` contains two concatenated byte slices each starting with ASCII magic `"OggS"` (`[0x4f, 0x67, 0x67, 0x53, ...]`), e.g.:
    - Sample 0: byte range `[0, 64)`, `startLoop=100, endLoop=900` (relative frames from sample start)
    - Sample 1: byte range `[64, 140)`, `startLoop=50, endLoop=800`
  - `shdr` `sampleType = 0x0011` (`(type & 0x10) !== 0`)
- **Expected classification:** `format: "sf3"`

#### `FIX-HYBRID-SF2-SF3` (Mixed PCM + Vorbis Bank)
- `ifil = { major: 2, minor: 1 }`, Sample 0 has `sampleType = 0x0001` (PCM), Sample 1 has `sampleType = 0x0011` (Vorbis with `OggS` magic).
- **Expected classification:** `format: "sf3"` (because at least one sample has `(sampleType & 0x10) !== 0`), with per-sample decode dispatch (Sample 0 decoded via `ctx.createBuffer`, Sample 1 decoded via `decodeAudioData` on isolated slice).

#### `FIX-MANIFEST-SF` (Valid Remote SoundFont Manifest)
```json
{
  "engineId": "soundfont",
  "version": "1.0.0",
  "assets": [
    { "id": "pack-sf3", "path": "general.sf3", "format": "sf3", "sizeBytes": 140 },
    { "id": "pack-sf2", "path": "general.sf2", "format": "sf2", "sizeBytes": 512 }
  ]
}
```
- **Preferred asset selection:** `general.sf3` when both `.sf3` and `.sf2` are present; falls back to first `.sf2` when no `.sf3` asset exists.

#### `FIX-MANIFEST-WRONG-ENGINE` (Negative Manifest Fixture)
```json
{
  "engineId": "cc0-acoustic",
  "version": "1.0.0",
  "assets": [{ "id": "bad", "path": "general.sf3", "format": "sf3", "sizeBytes": 140 }]
}
```
- **Expected failure:** typed error `invalid-manifest`.

#### `FIX-VEL-HAIRPIN` (Expressive Dynamic Hairpin Command)
- `pp` note: `velocity = 34`, `endVelocity = 34`
- `ff` note: `velocity = 114`, `endVelocity = 114`
- Crescendo hairpin: `velocity = 34`, `endVelocity = 114`, `durationSec = 1.5`
- Decrescendo hairpin: `velocity = 114`, `endVelocity = 34`, `durationSec = 1.5`

---

## 2. Complete Acceptance Criteria Test Matrix (`AC-1` – `AC-14`)

### AC-1 — Pure SF2 & SF3 RIFF Binary Parser (`US-1`)

- **Target module:** `web/src/playback/core/soundfontParser.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Input Payload | Expected Output |
  | :--- | :--- | :--- |
  | `T1.1` | `FIX-SF2-MIN` | `format === "sf2"`; 3 non-sentinel presets (`bank=0/preset=0`, `bank=0/preset=52`, `bank=128/preset=0`); `smpl` is a zero-copy view into input; SF2 loop bounds equal `startLoop - effectiveStart` and `endLoop - effectiveStart` |
  | `T1.2` | `FIX-SF2-WITH-SM24` | Parses identically to `T1.1`; optional `sm24` chunk ignored safely without error |
  | `T1.3` | `FIX-SF3-MIN` | `format === "sf3"`; byte offsets preserved (`[0, 64)`, `[64, 140)`); loop bounds remain relative frames (`startLoop`, `endLoop`) without subtracting byte offset |
  | `T1.4` | `FIX-HYBRID-SF2-SF3` | `format === "sf3"`; Sample 0 flagged PCM, Sample 1 flagged Vorbis |
  | `T1.5` | Generator inheritance fixture: bag `0` sets global `keyRange=[36,84]`, `coarseTune=-2`; bag `1` overrides `keyRange=[60,72]`, `velRange=[64,127]`, `overridingRootKey=64`, `sampleModes=1`, `fineTune=15`, plus coarse offset generators `4/12/45/50` (`* 32768`) and fine offsets `0..3` | Child zone inherits `coarseTune=-2`, intersects `keyRange` to `[60,72]`, applies `fineTune=15`, `overridingRootKey=64`, `sampleModes=1`, and computes exact `fine + coarse * 32768` offsets |
  | `T1.6` | Preset & instrument layer intersection: preset `keyRange=[48,72]`, `velRange=[40,100]`, `coarseTune=+1`; inst `keyRange=[52,84]`, `velRange=[60,127]`, `coarseTune=+2`, `fineTune=-5` | Effective zone has `keyRange=[52,72]`, `velRange=[60,100]`, combined `coarseTune=+3`, `fineTune=-5` |
  | `T1.7` | Sample header with `sampleType = 0x8001` (ROM sample bit `0x8000` set) | Zone skipped cleanly; no ROM sample enters playable zone list |
  | `T1.8` | Odd-sized `INFO` subchunk (e.g., `INAM` length `5`) | Parser advances by word-aligned `5 + (5 & 1) = 6` bytes and parses subsequent `sdta`/`pdta` cleanly |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: forgetting `ifil.major >= 3` check when all samples lack `0x10` flag* -> SF3 bank with `ifil=3.0` must still classify as `"sf3"`.
  - *Mutant: subtracting `start` from SF3 relative loops* -> Assert SF3 loop bounds are NOT decremented by byte offset `start`.
  - *Mutant: copying `smpl` buffer instead of zero-copy view* -> Assert `parsed.smpl.buffer === input.buffer` (when passed uncloned).
  - *Mutant: forbidden DOM/browser token in code or error string (`window`, `document`, `performance`, `editor`)* -> Verified by `purity.test.ts` + line count `<= 500`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/core/__tests__/soundfontParser.test.ts src/playback/core/__tests__/purity.test.ts
  ```

---

### AC-2 — Hostile & Malformed Binary Rejection (`US-1`)

- **Target module:** `web/src/playback/core/soundfontParser.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  Every case below MUST throw `PlaybackDomainError` with code `"ErrInvalidPlaybackPlan"` and NEVER an uncaught `RangeError` or `TypeError`.
  | Case ID | Hostile Input Payload | Expected Rejection |
  | :--- | :--- | :--- |
  | `T2.1` | Empty `Uint8Array(0)` | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.2` | Truncated `< 12` bytes (e.g., `11` bytes) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.3` | Non-RIFF header (`"RIFX"` or `"MIDI"`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.4` | Valid `RIFF` with non-`sfbk` form type (e.g., `"WAVE"`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.5` | `8 + riffSize > byteLength` (declared size exceeds buffer) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.6` | Oversized input (`134_217_729` bytes = `128 MiB + 1`) — test via size option or boundary metadata | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.7` | Bad record stride: `phdr` length `39` (not `% 38`), `pbag` `5` (not `% 4`), `inst` `23` (not `% 22`), `shdr` `47` (not `% 46`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.8` | Non-monotonic `bagNdx` (e.g., `[0, 3, 2, 3]`) or `genNdx` | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.9` | Out-of-bounds `shdr` `start`/`end` exceeding `smpl.byteLength` (or `start >= end`) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.10` | SF3 sample (`sampleType & 0x10 !== 0`) missing `"OggS"` magic bytes at `smpl[start..start+4]` | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.11` | Crafted chunk producing zero advance (`nextOffset <= offset`, e.g., `size = 0xFFFFFFFF` wraparound) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.12` | Duplicate required chunk (e.g., two `pdta` or two `sdta` `LIST` chunks) | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.13` | Nesting depth `> 4` or total chunk count `> 256` | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
  | `T2.14` | DoS caps exceeded: `> 2048` presets, `> 4096` instruments, `> 65536` bags, `> 262144` generators, or `> 16384` samples | `PlaybackDomainError("ErrInvalidPlaybackPlan")` |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: off-by-one `>=` instead of `>` on `128 MiB` check* -> A valid bank of exactly `maxBytes` MUST pass; `maxBytes + 1` MUST reject.
  - *Mutant: unchecked `uint32` addition causing overflow to small offset* -> `size = 0xFFFFFFF8` MUST be rejected before loop wrap.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/core/__tests__/soundfontParser.test.ts
  ```

---

### AC-3 — One-Based GM Mapping, Family Cascade & Rate Clamp (`US-2`)

- **Target module:** `web/src/playback/core/soundfontCatalog.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Input (`PartTimbrePlan` / Note) | Expected Output |
  | :--- | :--- | :--- |
  | `T3.1` | `midiProgram: 1` (Grand Piano) | `targetProgram = 0`; selects `bank=0, preset=0` |
  | `T3.2` | `midiProgram: 20` (Pipe Organ) | `targetProgram = 19`; selects `bank=0, preset=19` |
  | `T3.3` | `midiProgram: 53` (Choir Aah) | `targetProgram = 52`; selects `bank=0, preset=52` |
  | `T3.4` | `midiProgram: 61` (French Horn) | `targetProgram = 60`; selects `bank=0, preset=60` |
  | `T3.5` | Missing timbre metadata with `kind: "vocal"` | Uses canonical default zero-based `52` (`piano: 0, organ: 19, strings: 48, vocal: 52, brass: 60, woodwind: 71`) |
  | `T3.6` | Cascade step 1: `bank=0, preset=52` and `bank=1, preset=52` both present | Picks `bank=0` over `bank=1`; if only `bank=2` and `bank=1` exist, picks lowest melodic bank `bank=1` |
  | `T3.7` | Cascade step 2: exact `targetProgram=53` absent, canonical `vocal` default `52` present | Picks `preset=52` |
  | `T3.8` | Cascade step 3: neither exact nor default present; `bank=0, preset=54` in `vocal` family (`52..55`) exists alongside `preset=0` | Picks `preset=54` (nearest program distance in family range) |
  | `T3.9` | Cascade step 4: single-preset user bank with `bank=128, preset=0` (percussion) and `bank=0, preset=7` | Excludes `bank=128`; falls back to first melodic preset `bank=0, preset=7` |
  | `T3.10` | Zone ranking tie-breaker | Ranked strictly by `(pitchDist, velDist, rootDist, velMidDist, rangeSpan, zoneIndex)` |
  | `T3.11` | `rootKey` resolution: `overridingRootKey=64` overrides `originalPitch=60`; when `overridingRootKey` unset and `originalPitch=255`, `rootKey` maps to `60` | Exact `rootKey` values `64` and `60` |
  | `T3.12` | Playback rate tuning + clamp: extreme pitch +24/+48 semitones and -48 semitones with `coarseTune`, `fineTune`, `pitchCorrection` | Clamped strictly to `[0.25, 4.0]` |
  | `T3.13` | `midiProgram: 0` or `midiProgram: 129` | Clamped to `[0, 127]` (`0` and `127`) without throwing |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: forgetting `- 1` conversion (`midiProgram: 53` matched to `preset=53` instead of `52`)* -> Caught by `T3.1`–`T3.4`.
  - *Mutant: including percussion `bank === 128` in cascade step 4* -> Caught by `T3.9`.
  - *Mutant: leaving `originalPitch === 255` unmapped* -> Caught by `T3.11`.
  - *Mutant: `soundfontCatalog.ts` > 500 lines or containing forbidden tokens* -> Caught by `purity.test.ts`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/core/__tests__/soundfontParser.test.ts src/playback/core/__tests__/purity.test.ts
  ```

---

### AC-4 — Fault-Isolated Local Store & Zero Cold-Boot I/O (`US-3`)

- **Target module:** `web/src/playback/adapters/soundfontLocalStore.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Scenario | Expected Output |
  | :--- | :--- | :--- |
  | `T4.1` | Instantiate `new SoundfontLocalStore(...)` with spy fakes | `0` calls to `indexedDB.open()`, `caches.open()`, `fetch()`, or global storage getters |
  | `T4.2` | Save empty buffer (`byteLength === 0`) | Returns `{ ok: false, reason: "empty-buffer" }`; storage untouched |
  | `T4.3` | Save oversized buffer (`> 128 MiB`) | Returns `{ ok: false, reason: "size-limit-exceeded" }`; storage untouched |
  | `T4.4` | Save valid `FIX-SF2-MIN` with hostile filename `"../../ch\u0000oir\u202E.sf2"` + >128-char name | Sanitizes path separators, control chars, bidi overrides (`\u202E`); caps name length at `128` chars; returns `ok: true` with sanitized metadata |
  | `T4.5` | Save valid `FIX-SF2-MIN`, then save corrupted bytes | Corrupted drop returns `{ ok: false, reason: "invalid-soundfont" }`; reloading still returns original valid `FIX-SF2-MIN` intact |
  | `T4.6` | IndexedDB available | Persists in DB `jiwa-local-soundfont-v1`, store `soundfonts`, key `active`; closes IDB connection after transaction settles; returns `storage: "indexeddb"` |
  | `T4.7` | IndexedDB absent or throws `SecurityError`/`QuotaExceededError`; Cache API available | Falls back to Cache API `jiwa-local-soundfont-v1` (NOT `jiwa-soundbanks-v1`), URL `https://jiwa.local/soundfont/active`, Unicode filename percent-encoded in response header; returns `storage: "cache"` |
  | `T4.8` | Both IndexedDB and Cache API absent or throw | Falls back to in-memory storage; returns `storage: "memory"` with zero unhandled rejections |
  | `T4.9` | Stored entry corrupted externally on disk/cache | `load()` re-validates via `parseSoundFont`, evicts corrupted entry cleanly, and returns `null` (zero throws) |
  | `T4.10` | `save()` network spy | `0` calls to `fetch()` (zero server uploads) |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: writing to storage BEFORE calling `parseSoundFont`* -> Caught by `T4.5`.
  - *Mutant: reusing remote cache `jiwa-soundbanks-v1` for local files* -> Caught by `T4.7`.
  - *Mutant: raw Unicode filename in HTTP `Headers` causing `TypeError`* -> Caught by `T4.7` with e.g. `"Koor_Ščé_🎵.sf2"`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```

---

### AC-5 — Local-Over-Remote Precedence & Remote Manifest Load (`US-4`)

- **Target module:** `web/src/playback/adapters/soundfontEngine.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Scenario | Expected Output |
  | :--- | :--- | :--- |
  | `T5.1` | Local store holds valid `FIX-SF2-MIN` | `activate()` loads `local:<name>:<bytes>:<updatedAt>` and performs `0` manifest/asset fetches |
  | `T5.2` | Local store empty; remote serves `FIX-MANIFEST-SF` + `general.sf3` + `general.sf2` | Fetches `soundfont/manifest.json`, chooses `.sf3` asset over `.sf2`, emits monotonic progress (`0 <= p[i] <= p[i+1] <= 100`, ending at `100`) |
  | `T5.3` | Local store empty; remote manifest has only `.sf2` asset | Falls back to first `.sf2` asset |
  | `T5.4` | Remote serves `FIX-MANIFEST-WRONG-ENGINE` | Fails cleanly with typed `invalid-manifest` error |
  | `T5.5` | Second `activate()` with same cached bank | Reuses Cache API / parsed bank without redundant network download |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: fetching remote manifest even when valid local bank exists* -> Caught by `T5.1`.
  - *Mutant: non-monotonic progress callbacks (e.g., jumping backward)* -> Caught by `T5.2`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```

---

### AC-6 — Zero-Detachment SF2/SF3 Decoding & Offline Fallback (`US-4`)

- **Target module:** `web/src/playback/adapters/soundfontEngine.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Scenario | Expected Output |
  | :--- | :--- | :--- |
  | `T6.1` | Decode SF2 PCM sample | Calls `ctx.createBuffer(1, frames, sampleRate)` synchronously; `0` calls to `ctx.decodeAudioData` |
  | `T6.2` | Decode SF3 Vorbis sample | Passes isolated slice (`slice.byteLength === byteEnd - byteStart` AND `slice !== sharedBuffer`) to `decodeAudioData`; shared `ArrayBuffer.byteLength` remains non-zero (never detached) |
  | `T6.3` | Two concurrent notes trigger decode for same SF3 `shdrIndex` | Exactly `1` call to `decodeAudioData` (single-flight deduplication keyed by `(sourceKey, shdrIndex)`) |
  | `T6.4` | `AudioContext` is `null` (not yet unlocked) during `activate()` | Activates cleanly without throwing; warms zones lazily once `AudioContext` becomes available |
  | `T6.5` | Remote HTTP `503`, offline error, timeout, abort, invalid binary, closed `AudioContext`, or total SF3 decode failure | Returns typed failure result; `SoundEngineRegistry` falls back cleanly to `"fast-offline"` with zero unhandled rejections |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: passing `smpl.buffer` directly to `decodeAudioData` (detaching shared buffer)* -> Caught by `T6.2` (fake `decodeAudioData` checks `buf !== sharedBuf` and detaches passed buffer via `structuredClone(..., { transfer: [buf] })` or tracking Set).
  - *Mutant: calling `decodeAudioData` twice for same `shdrIndex` concurrently* -> Caught by `T6.3`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```

---

### AC-7 — Expressive Dynamic Gain, Brightness Hairpins & Mix Bus (`US-5`)

- **Target module:** `web/src/playback/adapters/soundfontEngine.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Scenario | Expected Output |
  | :--- | :--- | :--- |
  | `T7.1` | Schedule note with `FIX-VEL-HAIRPIN` (`pp=34` vs `ff=114`) | Signal chain is strictly `AudioBufferSourceNode -> BiquadFilterNode (type: "lowpass") -> GainNode (envelope, allocated last) -> WebAudioPartMixBusAdapter` (vocal/piano input, master fallback) |
  | `T7.2` | Dynamic gain ratio (`ff=114` vs `pp=34`) | Envelope gain matches `velocityToMusicalGain` from `studioExpression.ts` (`gain(114) > gain(34)`) |
  | `T7.3` | Hairpin crescendo (`velocity=34 -> endVelocity=114`) | Low-pass filter `frequency` linearly ramps upward from `velocityToBrightnessScale(34)` to `velocityToBrightnessScale(114)` across note duration |
  | `T7.4` | Looping modes: `sampleModes = 0, 1, 2, 3` | `source.loop === true` ONLY for `sampleModes === 1` or `3` with valid clamped bounds (`loopEnd > loopStart`); `false` for `0` and `2` |
  | `T7.5` | Static import check on `soundfontEngine.ts` | Zero imports from `cc0AcousticCatalog.ts` |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: enabling loop on `sampleModes === 0` or `2`* -> Caught by `T7.4`.
  - *Mutant: flat filter cutoff ignoring `endVelocity`* -> Caught by `T7.3`.
  - *Mutant: allocating `GainNode` before `BiquadFilterNode` or importing `cc0AcousticCatalog.ts`* -> Caught by `T7.1` / `T7.5`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```

---

### AC-8 — Synchronous Per-Note Fallback & Clean Teardown (`US-5`)

- **Target module:** `web/src/playback/adapters/soundfontEngine.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Scenario | Expected Output |
  | :--- | :--- | :--- |
  | `T8.1` | `scheduleNote()` called while SF3 zone is still decoding | Returns synchronously; delegates immediately to `fallbackVoice`; triggers at most `1` fenced background decode |
  | `T8.2` | `scheduleNote()` called for missing/failed zone | Delegates immediately to `fallbackVoice` with zero throws |
  | `T8.3` | `cancelVoicesFrom`, `fadeOutVoice`, `stopAll` | Stops and disconnects active voices idempotently (calling twice throws `0` errors) |
  | `T8.4` | `deactivate()` followed by re-`activate()` | Stops voices & cancels background decodes, keeps parsed bank and decoded buffers cached |
  | `T8.5` | `dispose()` | Aborts all work, disconnects voices, clears local caches, and does NOT dispose shared collaborators (`AudioContext`, mix bus, loader) |
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```

---

### AC-9 — Control Port Contract & Generation-Fenced Hot-Swap (`US-6`)

- **Target modules:** `web/src/playback/ports.ts`, `web/src/playback/core/soundEngineMachine.ts`, `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/adapters/webAudioPlayer.ts`
- **Deterministic Input -> Expected Output Fixtures:**
  | Case ID | Scenario | Expected Output |
  | :--- | :--- | :--- |
  | `T9.1` | `web/src/playback/ports.ts` type-only check | Zero runtime JS statements/exports; `SoundEngineControlPort` exposes `7` methods including `loadLocalSoundFont`, `clearLocalSoundFont`, `getLocalSoundFont` |
  | `T9.2` | Player disposed | `loadLocalSoundFont` & `clearLocalSoundFont` reject cleanly with `reason: "disposed"` and `0` storage I/O; `getLocalSoundFont()` returns `null` |
  | `T9.3` | `forceSynth: true` lock | `loadLocalSoundFont` returns `reason: "force-synth-locked"` without writing storage; `clearLocalSoundFont` clears storage while remaining in `"fast-offline"` |
  | `T9.4` | SoundFont already active; valid local file dropped | Updates cached metadata and triggers `forceReload: true` generation-fenced hot-swap (re-invoking `plugin.activate()`) |
  | `T9.5` | SoundFont already active; corrupt local file dropped | Rejects with `invalid-soundfont`; active bank continues playing uninterrupted (no reload) |
  | `T9.6` | SoundFont already active; `clearLocalSoundFont()` called | Clears storage and triggers `forceReload: true` to revert to remote pack (or fall back to `"fast-offline"` on remote error) |
  | `T9.7` | Another engine active; valid local drop | Saves locally, updates metadata, activates `"soundfont"` by default; with `{ activate: false }`, keeps current engine active |
  | `T9.8` | Another engine active; `clearLocalSoundFont()` called | Clears storage without changing the active engine |
  | `T9.9` | `getLocalSoundFont()` called before any write | Returns synchronous cached snapshot (`null`) with `0` storage I/O |
- **Boundary / Mutant-Killing Cases:**
  - *Mutant: idempotent no-op when `activate("soundfont")` is called with `forceReload: true` while already `"ready"`* -> Caught by `T9.4` & `T9.6`.
  - *Mutant: stale generation decode resolving after `forceReload` overwriting newer bank* -> Generation counter must fence stale completions.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/adapters/__tests__/soundfontEngine.test.ts src/playback/core/__tests__/soundbankManifest.test.ts
  ```

---

### AC-10 — Lazy Dynamic Registration & Dedicated Rollup Chunk (`US-6`)

- **Target modules:** `web/src/playback/adapters/soundEngineRegistry.ts`, `web/src/playback/adapters/liveRuntime.ts`, `web/vite.config.ts`
- **Deterministic Assertions:**
  - `soundEngineRegistry.ts` exports `createLazySoundfontEngineLoader` using dynamic `import("./soundfontEngine")`.
  - `liveRuntime.ts` registers `"soundfont"` via `createLazySoundfontEngineLoader` BEFORE `options?.registerSoundEngines` override hook, and lazily loads `SoundfontLocalStore` with zero cold-boot network, storage, or `AudioContext` calls.
  - Zero static `soundfont` imports in `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, or `web/src/main.ts`.
  - `web/vite.config.ts` matches `SOUNDFONT_RE` (`core/soundfont*`, `adapters/soundfont*`) returning `"soundfont"` strictly BEFORE the `/src/playback/` rule.
  - `npm --prefix web run build` emits a dedicated `web/dist/assets/soundfont-*.js` chunk with zero cross-chunk coupling to `cc0-acoustic`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run build && ls -la web/dist/assets/soundfont-*.js
  ```

---

### AC-11 — Dedicated Vitest Suites (`US-7`)

- **Target test files:**
  - `web/src/playback/core/__tests__/soundfontParser.test.ts`
  - `web/src/playback/adapters/__tests__/soundfontEngine.test.ts`
- **Deterministic Requirement:** Both files exist and pass covering SF2/SF3 parsing, hostile/oversized rejection, GM mapping & family cascade, tiered local storage, local-over-remote precedence, hot-swap, expressive gain & hairpin ramps, HTTP `503`/offline fallback, zero-detachment decoding, and voice teardown.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/playback/core/__tests__/soundfontParser.test.ts src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```

---

### AC-12 — Legacy Guardrail Test Updates & Typecheck (`US-7`)

- **Target test files:**
  - `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`: temporary `*soundfont*` filename ban replaced with cold-boot static-import assertions + lazy `"soundfont"` registration and override tests.
  - `web/src/playback/core/__tests__/soundbankManifest.test.ts`: `SoundEngineControlPort` key assertions updated from `4` to `7` keys.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```

---

### AC-13 — Go Core, Bundle Budgets & Goal Oracle Lift (`US-7`)

- **Hard Thresholds:**
  - `go test -race -count=1 ./pkg/core/...` exits `0`.
  - `web/dist/assets/*.js` count `>= 4`, with dedicated `soundfont-*.js`.
  - `web/dist/assets/index-*.js` raw size `<= 160 KB` (`163,840` B), gzipped `<= 60 KB` (`61,440` B).
  - `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `PASS` for checks `1, 2, 3, 4, 5` (`check:soundfont-sf2-sf3-and-local-drop`), and `7`, with score `>= 6/8` (`BIZWF_ORACLE_METRIC >= 75.00`).
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./pkg/core/... && npm --prefix web run build && ./scripts/goal-pluggable-soundbanks-oracle.sh
  ```

---

### AC-14 — Ontology & Charter Path Guardrails (`US-7`)

- **Hard Invariants:**
  - `web/src/playback/**` imports only `web/src/contracts/**` and itself.
  - `web/src/editor/domain/ports.ts` untouched at exactly `15` interfaces.
  - `web/src/main.ts` untouched.
  - Zero edits to `pkg/core/**`, `web/public/audio/**`, `web/src/editor/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
  - Zero UI `data-testid` changes.
- **SEiT Verification Oracle:**
  ```bash
  git diff --name-only origin/main...HEAD
  ```

---

## 3. Mutant-Killing Summary

| Likely Implementation Mutant | Killed By |
| :--- | :--- |
| Using `midiProgram` directly instead of `midiProgram - 1` | `T3.1` – `T3.4` |
| Subtracting `start` from SF3 relative loop bounds | `T1.3` |
| Passing shared `smpl.buffer` to `decodeAudioData` (detachment) | `T6.2` |
| Writing corrupt file to IndexedDB/Cache before `parseSoundFont` | `T4.5` |
| Treating `activate("soundfont", { forceReload: true })` as no-op | `T9.4`, `T9.6` |
| Letting percussion `bank === 128` win melodic fallback cascade | `T3.9` |
| Looping samples when `sampleModes` is `0` or `2` | `T7.4` |
| Leaving `SOUNDFONT_RE` after `/src/playback/` in `vite.config.ts` | `AC-10` build check |
| Importing `cc0AcousticCatalog.ts` from `soundfontEngine.ts` | `T7.5`, `AC-10` |
| Reading `indexedDB`/`caches` inside `SoundfontLocalStore` constructor | `T4.1` |

---

## 4. SEiT Verification Execution Checklist

Run in order at Stage 7 (`07-working-tool.md`):

```bash
# 1. Go core (unchanged baseline)
go test -race -count=1 ./pkg/core/...

# 2. Web typecheck + full Vitest suite (includes purity, parser, engine, registry, manifest tests)
npm --prefix web run typecheck && npm --prefix web run test

# 3. Production build + lazy chunk verification
npm --prefix web run build && ls -la web/dist/assets/*.js

# 4. Goal oracle lift (>= 6/8, >= 75.00%)
./scripts/goal-pluggable-soundbanks-oracle.sh

# 5. Charter path guardrails
git diff --name-only origin/main...HEAD
```
