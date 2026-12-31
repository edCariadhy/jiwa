# 05b. Implementation Task DAG — `core` (`studio-sample-bank-and-manifest`)

> **Epic:** `studio-sample-bank-and-manifest` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 1 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `scripts/build-audio-pack.mjs`, `web/public/audio/studio/**`, `web/public/audio/studio-bank.json`, `web/public/audio/LICENSE.txt`, `web/src/playback/core/studioBankCatalog.ts`, `web/src/playback/core/__tests__/studioBankCatalog.test.ts`, `web/src/playback/index.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/engraver/**`, `web/src/playback/adapters/**`, `web/src/playback/ports.ts`, `web/src/playback/core/audioCatalog.ts`, `web/src/playback/core/errors.ts`, `web/public/audio/manifest.json`, `web/public/audio/piano-*.mp3`, `web/public/audio/vocal-*.wav`, `web/public/jiwa-core.wasm`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`BANK-01`** | Pure-Node.js Studio Bank & Concert-Hall IR Synthesizer + Verifier in `scripts/build-audio-pack.mjs` | `[]` | Extend `scripts/build-audio-pack.mjs` (zero `ffmpeg` dependency for studio WAVs) to deterministically synthesize 7 instrument families (`choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`, `percussion`) + stereo concert-hall IR WAV, write `studio-bank.json` (`v1.0`, `CC0-1.0`, `?v=<sha256>`) and updated `LICENSE.txt`, and verify both fast-boot `manifest.json` v2.0 and `studio-bank.json` in `--verify` |
| **`BANK-02`** | Generate & Verify Deterministic CC0-1.0 Studio Assets, `studio-bank.json` & `LICENSE.txt` | `["BANK-01"]` | Run `node scripts/build-audio-pack.mjs` and `--verify` to produce byte-deterministic `web/public/audio/studio/*.wav`, `web/public/audio/studio/ir-concert-hall.wav`, `web/public/audio/studio-bank.json`, and updated `web/public/audio/LICENSE.txt` while keeping fast-boot `manifest.json` (`413,218 B <= 460,800 B`) completely untouched |
| **`BANK-03`** | Pure TypeScript `StudioBankCatalog` Value Objects, Barrel Export & Unit Tests | `["BANK-02"]` | Create pure `<= 350 LOC` `web/src/playback/core/studioBankCatalog.ts` (`StudioBankZone`, `StudioImpulseResponse`, `StudioBankCatalog`, `instrumentToStudioFamily`, relative `?v=<sha256>` validator), export from `web/src/playback/index.ts`, and add `web/src/playback/core/__tests__/studioBankCatalog.test.ts` covering real disk manifest validation, MIDI mapping, tie-breaking, and negative rejection |
| **`BANK-04`** | Full Regression, Purity, Ontology, Charter Path Guardrail & Goal Oracle Gate (`2/6 -> 3/6`) | `["BANK-03"]` | Verify `node scripts/build-audio-pack.mjs --verify`, `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`, `bizwf ontology check`, `./scripts/goal-natural-playback-oracle.sh` (`3/6` checks passing including `check:offline-audio-pack-and-studio-manifest`), and restore `web/public/jiwa-core.wasm` if dirtied by oracle Check 1 |

---

## 2. Shared Architectural & Verification Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero `ffmpeg` Dependency for Studio Bank Generation:** `ffmpeg` is not installed in the host environment. Default `node scripts/build-audio-pack.mjs` must skip rebuilding existing `piano-*.mp3` files and synthesize all `web/public/audio/studio/*.wav` + `ir-concert-hall.wav` assets in pure Node.js (`encodeWav16Mono` / `encodeWav16Stereo`). Running `node scripts/build-audio-pack.mjs` twice in a row must produce byte-identical files and SHA-256 digests.
2. **Zero Regression on Fast-Boot Pack (`450 KB` Ceiling & `< 300ms` Cold Boot):**
   - Never alter `web/public/audio/manifest.json` (v2.0: `14` Piano MP3s + `4` Vocal WAVs, `totalBytes = 413,218 <= 460,800`, `vocalBytes = 106,016 <= 131,072`) or its 18 existing audio files.
   - Store all studio WAV assets strictly inside `web/public/audio/studio/`.
   - Do **not** wire any startup fetch of `studio-bank.json` in this epic (lazy loading and Web Audio playback adapters belong to Epic 2).
3. **Exact Family Keys & `InstrumentKind` Bridge:**
   - `scripts/goal-natural-playback-oracle.sh` hard-checks `families` keys `{"choir", "strings", "brass", "woodwinds", "piano"}` on `studio-bank.json`, while `web/src/contracts/playback.ts` defines `InstrumentKind = "vocal" | "piano" | "strings" | "woodwind" | "brass" | "organ"`.
   - `studio-bank.json` MUST define `families` keys `"choir"`, `"strings"`, `"brass"`, `"woodwinds"`, `"piano"`, `"organ"`, and `"percussion"`, each mapping to a non-empty ascending-`zoneId` array of zone entries.
   - `studioBankCatalog.ts` MUST export `instrumentToStudioFamily(instrument: InstrumentKind): StudioBankFamily` (`"vocal" -> "choir"`, `"woodwind" -> "woodwinds"`, `"piano" -> "piano"`, `"strings" -> "strings"`, `"brass" -> "brass"`, `"organ" -> "organ"`).
4. **Build-Time `?v=<sha256>` Cache-Busting & Relative-Only Local URLs (`AGENTS.md` §1):**
   - Every zone entry and `impulseResponse` in `studio-bank.json` MUST use a relative local `file` (`studio/<name>.wav`) and a cache-busted relative local `url` (`studio/<name>.wav?v=<sha256>`), with zero `http://`, `https://`, `//`, leading `/`, `data:`, `blob:`, or `..` segments.
   - Both `scripts/build-audio-pack.mjs --verify` and `StudioBankCatalog.parse(...)` MUST reject missing/mismatched `?v=` hashes or external URLs.
5. **Pure Domain Core & `coding-ontology/v1` Craft:**
   - `web/src/playback/core/studioBankCatalog.ts` MUST pass `web/src/playback/core/__tests__/purity.test.ts` (`<= 500 LOC`, target `<= 350 LOC`; zero `window`, `document`, `AudioContext`, `fetch(`, `setTimeout`, `performance`, `engraver`, `editor`, `ScoreDTO`, or `Rational` tokens; zero `any`).
   - Only import from `../../contracts/playback` and `./errors` (matching `docs/ontology.cue` `web_playback.allowed_imports: ["web_contracts"]`).
   - Reuse existing `PlaybackDomainError` codes (`"ErrInvalidPlaybackPlan"` for invalid manifest/schema/URLs/IR/license; `"ErrInvalidPitchZone"` for invalid MIDI or unknown family) — do **not** modify `web/src/playback/core/errors.ts` or `web/src/playback/ports.ts`.
   - Use rich immutable Value Objects (`StudioBankZone`, `StudioImpulseResponse`, `StudioBankCatalog`) with flat guard clauses (`nesting <= 3`, helpers `<= 50 LOC`). Avoid prematurely introducing `ConvolverNode` / `createConvolver` tokens (deferred to Epic 2).
6. **Oracle Side-Effect Guard (`web/public/jiwa-core.wasm`):**
   - `scripts/goal-natural-playback-oracle.sh` Check 1 compiles `jiwa-core.wasm` and copies it into `web/public/jiwa-core.wasm`. Because `web/public/jiwa-core.wasm` is outside Charter Allowed Paths (`web/public/audio/**`), always run `git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true` after running the oracle so it is never committed.

---

## 3. Detailed Task Specifications

### `BANK-01` — Pure-Node.js Studio Bank & Concert-Hall IR Synthesizer + Verifier in `scripts/build-audio-pack.mjs`
- **`deps`:** `[]`
- **`blast_radius`:**
  - `scripts/build-audio-pack.mjs` *(modify — add pure-Node.js studio bank synthesis, stereo WAV encoder/parser, `studio-bank.json` writer, `LICENSE.txt` update, and extended `--verify` checks)*
- **Implementation Requirements:**
  - Preserve all existing fast-boot pack constants, synthesis functions, `manifest.json` (v2.0) generation, and fast-boot verification logic unchanged (`totalBytes <= 460800`, `vocalBytes <= 131072`, `loopDelta < 0.005`, zero `ffmpeg` calls when existing 14 `piano-*.mp3` files are present).
  - Add clean, modular pure-Node.js helpers (keeping each helper `<= 50 LOC` and flat guard clauses) for the Studio Sample Bank:
    - **Paths & Constants:**
      - `STUDIO_DIR = path.join(AUDIO_DIR, "studio")`
      - `STUDIO_MANIFEST_PATH = path.join(AUDIO_DIR, "studio-bank.json")`
      - `STUDIO_SAMPLE_RATE = 22050`, `STUDIO_MAX_BUDGET_BYTES = 1572864` (1.5 MB total disk budget; target `~750 KB – 1.0 MB`).
      - `STUDIO_REQUIRED_FAMILIES = ["choir", "strings", "brass", "woodwinds", "piano"]`
      - `STUDIO_ALL_FAMILIES = ["choir", "strings", "brass", "woodwinds", "piano", "organ", "percussion"]`
    - **Zone Plan (26 instrument zones + 1 stereo IR = 27 studio WAVs):**
      - Sustained looped families (`loop: true`, `durationSec: 0.55`, exact integer-cycle half-sample symmetric cosine/sine harmonic synthesis guaranteeing `|s[0] - s[N-1]| < 0.005`, ideally `0`):
        - `choir`: `40 (E2)`, `48 (C3)`, `60 (C4)`, `72 (C5)` — warm choral formant-shaped harmonic profile (gentle F1/F2/F3 resonance weighting)
        - `strings`: `36 (C2)`, `55 (G3)`, `62 (D4)`, `81 (A5)` — bowed-string rich harmonic series with body-resonance tilt
        - `brass`: `41 (F2)`, `48 (C3)`, `67 (G4)`, `72 (C5)` — bright brass mid-harmonic bloom (stronger 2nd–6th partials, warm high rolloff)
        - `woodwinds`: `48 (C3)`, `67 (G4)`, `72 (C5)`, `79 (G5)` — odd-harmonic-leaning clarinet/flute woodwind profile
        - `organ`: `36 (C2)`, `60 (C4)`, `84 (C6)` — pipe-organ principal/octave/fifteenth drawbar partials (`h ∈ {1, 2, 3, 4, 6, 8}`)
      - Decaying one-shot families (`loop: false`, `durationSec: 0.70`, clean attack ramp + exponential harmonic decay + smooth tail fade to zero):
        - `piano`: `36 (C2)`, `48 (C3)`, `60 (C4)`, `72 (C5)` — struck inharmonic string partials + short deterministic felt-hammer transient
        - `percussion`: `36 (C2)`, `43 (G2)`, `60 (C4)` — resonant pitched timpani/mallet modal partials (`[1, 1.50, 1.98, 2.44]`) with crisp deterministic strike & exponential decay
      - Stereo Concert-Hall Impulse Response (`studio/ir-concert-hall.wav`):
        - 16-bit stereo (`channels: 2`), `22050 Hz`, `durationSec: 1.1` (`24255` stereo frames = `97,064 B`).
        - Deterministic seeded PRNG (`createRng(0x4a495749)`) generating stereo-decorrelated early reflections (`12ms..85ms`) + exponentially decaying low-pass-damped diffuse stereo tail (`RT60 ~ 1.1s`), linear fade-out over final `60ms` to exact `0`, normalized peak `<= 0.85`, with non-zero RMS on both L and R channels.
    - **Stereo WAV Codec & Validator:**
      - Add `encodeWav16Stereo(leftInt16, rightInt16, sampleRate)` (interleaved L/R 16-bit PCM) and `parseWav16(buf)` supporting both `1ch` and `2ch` 16-bit PCM WAVs for `--verify`.
    - **`studio-bank.json` Schema (`schemaVersion: "1.0"`):**
      - Top-level fields:
        - `schemaVersion: "1.0"`
        - `license: "CC0-1.0"`
        - `totalBytes` (exact sum of all studio WAV bytes including `impulseResponse`)
        - `maxBudgetBytes: STUDIO_MAX_BUDGET_BYTES`
        - `encoding: { format: "wav", sampleRate: 22050, bitDepth: 16, maxLoopDiscontinuity: 0.005 }`
        - `impulseResponse: { id: "concert-hall", file: "studio/ir-concert-hall.wav", url: "studio/ir-concert-hall.wav?v=<sha256>", channels: 2, sampleRate: 22050, bitDepth: 16, durationSec: 1.1, bytes, sha256 }`
        - `families`: object keyed by `choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`, `percussion`, each containing an ascending-`zoneId` array of zone entries:
          `{ zoneId, note, file: "studio/<family>-<zoneId>-<slug>.wav", url: "studio/<family>-<zoneId>-<slug>.wav?v=<sha256>", bytes, sha256, sampleRate: 22050, loop, ...(loop ? { loopStartSample: 0, loopEndSample, loopDelta } : {}) }`
    - **`LICENSE.txt` Update:**
      - Update `writeLicense()` so `web/public/audio/LICENSE.txt` explicitly documents `CC0-1.0` public domain dedication for BOTH the 18-asset fast-boot pack (`manifest.json` v2.0) AND the lazy-loaded Studio Sample Bank (`studio-bank.json`, `studio/*.wav`, and `studio/ir-concert-hall.wav`).
    - **Extended `--verify` Gate (`verifyStudioBank()` called from `verifyAudioPack()`):**
      - Verifies `LICENSE.txt` mentions both `CC0-1.0` and Studio Sample Bank.
      - Verifies `studio-bank.json` exists, `schemaVersion === "1.0"`, `license === "CC0-1.0"`, all 7 expected families exist with expected zone counts, `impulseResponse` exists on disk with exact `channels === 2`, `sampleRate === 22050`, `bytes`, `sha256`, and relative `url === "${file}?v=${sha256}"` (rejecting any `http://`, `https://`, `//`, leading `/`, or `..`).
      - For every family zone: verifies file exists, exact `bytes` and `sha256`, exact `url === "${file}?v=${sha256}"`, valid 16-bit mono `22050 Hz` WAV, non-silent signal (`peak > 0.05`), and when `loop === true`, `|s[loopStartSample] - s[endIdx]| < 0.005`.
      - Verifies `totalBytes` equals exact sum of all studio WAVs + IR and `totalBytes <= STUDIO_MAX_BUDGET_BYTES`.
- **`oracle`:**
  ```bash
  node --check scripts/build-audio-pack.mjs
  ```
- **`done_when`:** `scripts/build-audio-pack.mjs` passes syntax check, contains pure-Node.js synthesis + verification for all 7 studio families + stereo concert-hall IR, and preserves all fast-boot pack logic.

---

### `BANK-02` — Generate & Verify Deterministic CC0-1.0 Studio Assets, `studio-bank.json` & `LICENSE.txt`
- **`deps`:** `["BANK-01"]`
- **`blast_radius`:**
  - `web/public/audio/studio/*.wav` *(create — 26 mono family zone WAVs + `ir-concert-hall.wav` stereo IR)*
  - `web/public/audio/studio-bank.json` *(create — `schemaVersion: "1.0"`, `license: "CC0-1.0"`, `?v=<sha256>` relative local URLs)*
  - `web/public/audio/LICENSE.txt` *(modify — add Studio Sample Bank + Concert Hall IR CC0-1.0 section)*
- **Implementation Requirements:**
  - Run `node scripts/build-audio-pack.mjs` to generate all studio WAVs, `studio-bank.json`, and updated `LICENSE.txt` without invoking `ffmpeg`.
  - Confirm determinism: capture SHA-256 of `web/public/audio/studio-bank.json`, re-run `node scripts/build-audio-pack.mjs`, and verify the digest is byte-identical.
  - Confirm zero mutation on the 18-asset fast-boot pack (`git diff -- web/public/audio/manifest.json web/public/audio/piano-*.mp3 web/public/audio/vocal-*.wav` is empty).
  - Run `node scripts/build-audio-pack.mjs --verify` and confirm exit `0` with both fast-boot and studio-bank verification summaries printed.
- **`oracle`:**
  ```bash
  node scripts/build-audio-pack.mjs && \
  H1="$(sha256sum web/public/audio/studio-bank.json | awk '{print $1}')" && \
  node scripts/build-audio-pack.mjs && \
  H2="$(sha256sum web/public/audio/studio-bank.json | awk '{print $1}')" && \
  test "$H1" = "$H2" && \
  node scripts/build-audio-pack.mjs --verify && \
  test -z "$(git diff --name-only -- web/public/audio/manifest.json 'web/public/audio/piano-*.mp3' 'web/public/audio/vocal-*.wav')"
  ```
- **`done_when`:** Studio WAV assets, `studio-bank.json`, and `LICENSE.txt` are generated deterministically, `node scripts/build-audio-pack.mjs --verify` exits `0`, and zero fast-boot pack files changed.

---

### `BANK-03` — Pure TypeScript `StudioBankCatalog` Value Objects, Barrel Export & Unit Tests
- **`deps`:** `["BANK-02"]`
- **`blast_radius`:**
  - `web/src/playback/core/studioBankCatalog.ts` *(create — pure `<= 350 LOC` manifest parser, Value Objects, `InstrumentKind` bridge, and pitch-to-zone resolver)*
  - `web/src/playback/index.ts` *(modify — re-export `StudioBankCatalog` API from `./core/studioBankCatalog`)*
  - `web/src/playback/core/__tests__/studioBankCatalog.test.ts` *(create — comprehensive Vitest suite covering real disk `studio-bank.json`, MIDI mapping, tie-breaking, and invalid-input rejections)*
- **Implementation Requirements:**
  - Create `web/src/playback/core/studioBankCatalog.ts` importing ONLY `type { InstrumentKind, TimedEvent } from "../../contracts/playback"` and `{ PlaybackDomainError } from "./errors"`:
    - **Types & Constants:**
      - `export type StudioBankFamily = "choir" | "strings" | "brass" | "woodwinds" | "piano" | "organ" | "percussion";`
      - `export const CORE_STUDIO_FAMILIES: readonly StudioBankFamily[] = ["choir", "strings", "brass", "woodwinds", "piano"];`
      - `export const ALL_STUDIO_FAMILIES: readonly StudioBankFamily[] = ["choir", "strings", "brass", "woodwinds", "piano", "organ", "percussion"];`
      - Raw manifest interfaces (`StudioBankZoneRaw`, `StudioImpulseResponseRaw`, `StudioBankManifestRaw`) and `StudioZoneMapping` (`{ readonly family: StudioBankFamily; readonly zone: StudioBankZone; readonly zoneId: number; readonly rootMidi: number; readonly playbackRate: number }`).
    - **Pure Boundary Validators & Mapper:**
      - `export function instrumentToStudioFamily(instrument: InstrumentKind): StudioBankFamily` — exhaustive mapping (`vocal -> choir`, `woodwind -> woodwinds`, `piano -> piano`, `strings -> strings`, `brass -> brass`, `organ -> organ`).
      - `export function isValidRelativeCacheBustedUrl(url: string): boolean` — returns `true` iff `url` is a non-empty relative path with zero scheme/origin (`!/^(?:[a-z][a-z0-9+.-]*:)?\/\//i`), no leading `/`, no `..` path segment, no protocol prefix (`!/^[a-z][a-z0-9+.-]*:/i`), and a valid `?v=[0-9a-f]{8,64}` query string.
      - Internal helper `joinRelativeAssetUrl(baseUrl: string, relativeUrl: string): string` preserving `?v=<sha256>` without double slashes.
    - **Immutable Value Objects (Behavioral Richness — No Anemic Structs):**
      - `export class StudioBankZone` — validates `zoneId` integer in `[0..127]`, non-empty `note`, relative local `file`, valid cache-busted `url` whose path matches `file` and whose `?v=` hash matches `sha256` prefix, positive `bytes`, `sampleRate > 0`, and when `loop === true`, valid `loopStartSample >= 0`, `loopEndSample > loopStartSample`, and `loopDelta < 0.005`; exposes `assetPath(baseUrl: string): string`, `loopStartSec(): number | null`, `loopEndSec(): number | null`.
      - `export class StudioImpulseResponse` — validates non-empty `id`, `channels === 2`, `sampleRate > 0`, `durationSec > 0`, positive `bytes`, valid 64-hex `sha256`, relative `file`, and matching cache-busted `url`; exposes `assetPath(baseUrl: string): string`.
      - `export class StudioBankCatalog` — immutable manifest root with `readonly schemaVersion`, `readonly license`, `readonly totalBytes`, `readonly impulseResponse: StudioImpulseResponse`:
        - `static parse(raw: unknown): StudioBankCatalog` — validates `schemaVersion === "1.0"`, non-empty permissive `license` (`CC0-1.0` / `CC0` / `MIT`), `impulseResponse`, all 5 `CORE_STUDIO_FAMILIES` present with non-empty zone arrays (and validates optional `organ`/`percussion` when present), unique ascending `zoneId` per family, throwing `PlaybackDomainError("ErrInvalidPlaybackPlan", ...)` on any violation.
        - `families(): readonly StudioBankFamily[]`
        - `hasFamily(family: StudioBankFamily): boolean`
        - `zonesForFamily(family: StudioBankFamily): readonly StudioBankZone[]` (throws `ErrInvalidPitchZone` if family is absent)
        - `mapFamilyMidi(family: StudioBankFamily, midi: number): StudioZoneMapping` (validates integer `[0..127]` -> `ErrInvalidPitchZone`, selects nearest `zoneId` with strict `<` tie-break toward lower `rootMidi`, computes exact `playbackRate = Math.pow(2, (midi - rootMidi) / 12)`)
        - `mapInstrumentMidi(instrument: InstrumentKind, midi: number): StudioZoneMapping`
        - `requiredZonesFor(events: readonly TimedEvent[]): ReadonlyMap<StudioBankFamily, readonly StudioBankZone[]>` (deduplicated ascending-`zoneId` zones per required family in canonical `ALL_STUDIO_FAMILIES` order)
        - `impulseResponseAssetPath(baseUrl: string): string`
      - `export function parseStudioBankManifest(raw: unknown): StudioBankCatalog`
  - Update `web/src/playback/index.ts` to re-export all public symbols and types from `./core/studioBankCatalog`.
  - Create `web/src/playback/core/__tests__/studioBankCatalog.test.ts` testing:
    1. Real disk `web/public/audio/studio-bank.json` parses cleanly via `parseStudioBankManifest(...)`: checks `schemaVersion === "1.0"`, `license === "CC0-1.0"`, all 5 core families + `organ` + `percussion`, stereo `impulseResponse`, zero external URLs, valid `?v=<sha256>` on every zone and IR, every referenced `file` exists under `web/public/audio/`, and `assetPath("./audio")` / `assetPath("/audio/")` formatting.
    2. Sweeps MIDI `21..108` across all 7 families verifying nearest-zone selection, exact-distance downward tie-breaking toward lower `rootMidi`, and `playbackRate` accuracy (`toBeCloseTo(..., 12)`).
    3. Exhaustive `instrumentToStudioFamily` mapping (`vocal -> choir`, `woodwind -> woodwinds`, `piano -> piano`, `strings -> strings`, `brass -> brass`, `organ -> organ`), `mapInstrumentMidi`, and `requiredZonesFor` deduplication & ordering across mixed SATB + orchestral `TimedEvent[]`.
    4. Negative-case rejections (`PlaybackDomainError` + exact `code`):
       - Missing/blank `license` or non-permissive license (`ErrInvalidPlaybackPlan`)
       - Missing each required core family or empty zone array (`ErrInvalidPlaybackPlan`)
       - External CDN URL (`https://...`, `http://...`, `//cdn...`), root-absolute URL (`/audio/...`), path traversal (`../...`), missing `?v=`, or `?v=` mismatching `sha256` (`ErrInvalidPlaybackPlan`)
       - Invalid `impulseResponse` (`channels !== 2`, missing `?v=`, external URL) (`ErrInvalidPlaybackPlan`)
       - Looped zone with `loopDelta >= 0.005` (`ErrInvalidPlaybackPlan`)
       - Invalid MIDI pitches (`-1`, `128`, `60.5`, `NaN`) and unknown family (`ErrInvalidPitchZone`)
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/playback/core/studioBankCatalog.ts)" -le 350 && \
  npm --prefix web run typecheck && \
  (cd web && npx vitest run src/playback/core/__tests__/studioBankCatalog.test.ts src/playback/core/__tests__/purity.test.ts src/playback/core/__tests__/valueObjects.test.ts)
  ```
- **`done_when`:** `studioBankCatalog.ts` is `<= 350 LOC`, exported via `web/src/playback/index.ts`, passes TypeScript typecheck, `purity.test.ts`, `studioBankCatalog.test.ts`, and `valueObjects.test.ts` with zero errors.

---

### `BANK-04` — Full Regression, Purity, Ontology, Charter Path Guardrail & Goal Oracle Gate (`2/6 -> 3/6`)
- **`deps`:** `["BANK-03"]`
- **`blast_radius`:** Verification-only (zero source edits; validates Gates 1–3 of `01-destination-document.md`, `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails).
- **Implementation Requirements:**
  - Run `node scripts/build-audio-pack.mjs --verify` (`0` exit).
  - Run full web verification: `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` (ensuring `purity.test.ts`, `studioBankCatalog.test.ts`, and `gate2Parity.test.ts` cold boot `< 300ms` all pass).
  - Run `bizwf ontology check` (`0` errors).
  - Run `./scripts/goal-natural-playback-oracle.sh` (expected non-zero exit because Epics 2–4 checks 3, 5, 6 are not implemented yet) and assert that output reports:
    - `NATURAL_PLAYBACK_SUMMARY: checks=3/6 threshold_ok=False`
    - `BIZWF_ORACLE_METRIC=50.0`
    - Zero `FAIL check:go-core-zero-regression`, zero `FAIL check:offline-audio-pack-and-studio-manifest`, and zero `FAIL check:web-typecheck-and-unit-tests` lines.
  - Restore `web/public/jiwa-core.wasm` if dirtied by oracle Check 1 (`git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true`).
  - Confirm `git diff --name-only main` contains zero edits to any Forbidden, Protected, or out-of-scope path (including `web/public/jiwa-core.wasm`, `web/public/audio/manifest.json`, `pkg/core/**`, `web/src/editor/**`, `web/src/contracts/**`, `web/src/playback/adapters/**`, `web/src/playback/ports.ts`).
- **`oracle`:**
  ```bash
  node scripts/build-audio-pack.mjs --verify && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  (./scripts/goal-natural-playback-oracle.sh > /tmp/studio-bank-oracle.out 2>&1 || true) && \
  cat /tmp/studio-bank-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=50\.0$' /tmp/studio-bank-oracle.out && \
  grep -q '^NATURAL_PLAYBACK_SUMMARY: checks=3/6 threshold_ok=False$' /tmp/studio-bank-oracle.out && \
  ! grep -q '^FAIL check:go-core-zero-regression:' /tmp/studio-bank-oracle.out && \
  ! grep -q '^FAIL check:offline-audio-pack-and-studio-manifest:' /tmp/studio-bank-oracle.out && \
  ! grep -q '^FAIL check:web-typecheck-and-unit-tests:' /tmp/studio-bank-oracle.out && \
  rm -f /tmp/studio-bank-oracle.out && \
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true && \
  test -z "$(git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/editor web/src/engraver web/src/playback/adapters web/src/playback/ports.ts web/src/playback/core/audioCatalog.ts web/src/playback/core/errors.ts web/public/jiwa-core.wasm web/public/audio/manifest.json docs/ontology.cue testdata/corpus scripts/goal-natural-playback-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All verification gates pass cleanly, `check:offline-audio-pack-and-studio-manifest` is green (`3/6` checks = `50.0%`), `bizwf ontology check` exits `0`, and zero Forbidden/Protected/out-of-scope files are modified or dirty.
