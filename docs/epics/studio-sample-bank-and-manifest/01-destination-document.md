# 01. Destination Document — `studio-sample-bank-and-manifest`

> **Epic:** `studio-sample-bank-and-manifest` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, `.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`, Vertical Epic 1 of 4)  
> **Workflow Track:** `--type fast` (focused single-slice asset generator, offline CC0 studio bank + manifest, and pure TypeScript catalog + unit tests)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `natural-sampled-orchestral-and-choir-playback` (`.bizwf/goals/natural-sampled-orchestral-and-choir-playback/charter.md`)
- **Rationale:** Establishes the offline, CC0-licensed lazy-loaded Studio Sample Bank assets, `studio-bank.json` manifest, build/verify script extensions, and pure TypeScript catalog needed by the subsequent `StudioSample` + `ConvolverNode` reverb, offline WAV stem, and editor UI/E2E epics, turning `check:offline-audio-pack-and-studio-manifest` green (`2/6 -> 3/6`) while preserving the 450 KB fast-boot pack and `< 300ms` cold boot.

## Target Paths

- `scripts/build-audio-pack.mjs`
- `web/public/audio/**`
- `web/src/playback/core/studioBankCatalog.ts`
- `web/src/playback/core/__tests__/studioBankCatalog.test.ts`
- `web/src/playback/index.ts`

## Verification Criteria

- `node scripts/build-audio-pack.mjs --verify` passes with zero regression on the existing 18-asset fast-boot pack (`manifest.json` v2.0, `totalBytes <= 460800`, `vocalBytes <= 131072`, WAV loop discontinuity `< 0.005`) and validates `web/public/audio/studio-bank.json` plus all referenced local studio assets and SHA-256 checksums.
- `web/public/audio/studio-bank.json` exists with explicit `CC0-1.0` license metadata (documented in `web/public/audio/LICENSE.txt`), build-time `?v=<sha256>` cache-busted relative local paths (zero external/CDN URLs), and zone entries covering all five core families (`choir`, `strings`, `brass`, `woodwinds`, `piano`) plus `organ`/`percussion` mappings and concert-hall impulse response metadata.
- `web/src/playback/core/studioBankCatalog.ts` implements a pure, `<= 500 LOC` manifest parser and pitch-to-zone catalog (passing `web/src/playback/core/__tests__/purity.test.ts`) that enforces relative local `?v=<sha256>` URLs and is exported via `web/src/playback/index.ts`.
- `web/src/playback/core/__tests__/studioBankCatalog.test.ts` verifies the generated `web/public/audio/studio-bank.json` schema, license metadata, all five core families plus `organ`/`percussion` mappings, zero external URLs, and deterministic MIDI-to-zone `playbackRate` mapping.
- `npm --prefix web run typecheck && npm --prefix web run test` passes with zero regressions (including `gate2Parity.test.ts` cold boot `< 300ms` and `playback/core` purity checks).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/audio/**`, `scripts/build-audio-pack.mjs`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-natural-playback-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
`jiwa`'s current playback engine ships only an 18-asset fast-boot pack (`14` Piano MP3s + `4` Vocal excitation WAVs in `web/public/audio/manifest.json`, totaling `413,218 B <= 460,800 B`), while orchestral families (`strings`, `brass`, `woodwind`, `organ`) fall back to pure Web Audio oscillator synthesis and there is no concert-hall impulse response for spatial realism. Before Epics 2–4 can wire `StudioSample` voice rendering, `ConvolverNode` reverb, natural offline `.wav` stem export, and UI quality switching, the repository lacks:
1. **Offline, CC0-Licensed Studio Sample Assets & Stereo Concert-Hall IR:** There are no lazy-loaded multi-zone studio audio assets covering `choir`, `strings`, `brass`, `woodwinds`, `piano`, `organ`, and `percussion`, nor a deterministic stereo concert-hall impulse response WAV under `web/public/audio/studio/`.
2. **Cache-Busted, Integrity-Verified `studio-bank.json` Manifest:** `scripts/build-audio-pack.mjs` only builds and verifies the 18-asset fast-boot pack (`manifest.json` v2.0). Without `studio-bank.json` carrying explicit `CC0-1.0` license metadata, SHA-256 checksums, loop-continuity metrics, and `?v=<sha256>` relative local URLs, `check:offline-audio-pack-and-studio-manifest` fails and downstream adapters have no canonical contract.
3. **Pure TypeScript Studio Bank Catalog (`web/src/playback/core/studioBankCatalog.ts`):** `web/src/playback/core/audioCatalog.ts` only models the 14 Piano + 4 Vocal fast-boot zones. Downstream adapters and offline stem renderers need a pure, zero-DOM manifest parser and deterministic pitch-to-zone resolver that bridges `InstrumentKind` (`vocal`, `woodwind`, `piano`, `strings`, `brass`, `organ`) plus `percussion` to `studio-bank.json` families and rejects any non-local or un-busted URLs.

### Target Outcome & Measurable Exit Criteria
Extend `scripts/build-audio-pack.mjs` to deterministically synthesize and verify a self-contained, CC0-1.0 offline Studio Sample Bank (`web/public/audio/studio/*.wav` + `web/public/audio/studio-bank.json` + updated `web/public/audio/LICENSE.txt`) and add the pure TypeScript `studioBankCatalog.ts` + unit tests, turning `check:offline-audio-pack-and-studio-manifest` green (`2/6 -> 3/6`) with zero regression on cold boot or existing tests.

- **Measurable Exit Criteria:**
  1. **Zero-Regression Fast-Boot Pack + Studio Bank Build/Verify (`scripts/build-audio-pack.mjs`):**
     - `node scripts/build-audio-pack.mjs` deterministically generates the Studio Sample Bank under `web/public/audio/studio/` and writes `web/public/audio/studio-bank.json` + updated `web/public/audio/LICENSE.txt` using **pure Node.js** (zero `ffmpeg` or external binary requirement for studio WAV generation), without mutating or bloating the 18-asset fast-boot pack (`manifest.json` v2.0 remains `413,218 B <= 460,800 B`, `vocalBytes = 106,016 B <= 131,072 B`).
     - `node scripts/build-audio-pack.mjs --verify` exits `0`, verifying both the 18-asset fast-boot pack AND `web/public/audio/studio-bank.json` (schema version, `CC0-1.0` license, all required families + `organ`/`percussion`, `impulseResponse` stereo WAV, exact byte sizes, SHA-256 checksums, relative `?v=<sha256>` URLs with zero external/CDN prefixes, and `< 0.005` loop discontinuity on all looped studio zones).
  2. **Canonical Studio Bank Manifest & Assets (`web/public/audio/studio-bank.json`, `web/public/audio/studio/*.wav`, `web/public/audio/LICENSE.txt`):**
     - `studio-bank.json` includes `"schemaVersion": "1.0"`, `"license": "CC0-1.0"`, `totalBytes`, `impulseResponse` (stereo 16-bit PCM WAV concert-hall IR `studio/ir-concert-hall.wav` with `?v=<sha256>`, `channels: 2`, `sampleRate`, `durationSec`, `bytes`, `sha256`), and `families` containing all five oracle-required core families (`choir`, `strings`, `brass`, `woodwinds`, `piano`) plus `organ` and `percussion`.
     - Every zone entry carries `zoneId` (MIDI integer `[0..127]`), `note`, `file` (relative local path `studio/<name>.wav`), `url` (cache-busted relative local path `studio/<name>.wav?v=<sha256>`), `bytes`, `sha256`, `sampleRate`, `loop` boolean, and (when `loop: true`) `loopStartSample`, `loopEndSample`, and `loopDelta < 0.005`.
     - `web/public/audio/LICENSE.txt` explicitly documents `CC0-1.0` public domain dedication for both the 18-asset fast-boot pack and the lazy-loaded Studio Sample Bank + Concert Hall IR.
  3. **Pure TypeScript Studio Bank Catalog (`web/src/playback/core/studioBankCatalog.ts`, exported via `web/src/playback/index.ts`):**
     - Strictly pure and `<= 500 LOC`, passing `web/src/playback/core/__tests__/purity.test.ts` with zero DOM, Web Audio, `fetch(`, timer, or `ScoreDTO` references.
     - Parses and validates a raw `studio-bank.json` object into an immutable `StudioBankCatalog` Value Object, rejecting missing `license`, missing core families (`choir`, `strings`, `brass`, `woodwinds`, `piano`), invalid `impulseResponse`, empty/duplicate zones, non-relative/external URLs (`http://`, `https://`, `//`, `data:`, `file:`), or missing `?v=<sha256>` cache-busting query tokens.
     - Provides deterministic MIDI-to-zone resolution (`mapMidi(family, midi)` and `mapInstrumentMidi(instrument, midi)`) using equal-temperament `playbackRate = 2^((midi - rootMidi) / 12)` with strict lower-`rootMidi` tie-breaking (matching `AudioZoneCatalog`), plus `resolveAssetUrl(baseUrl, entry)` and `resolveImpulseResponseUrl(baseUrl)` that preserve `?v=<sha256>` cache-busting.
     - Explicitly maps `InstrumentKind` (`"vocal" -> "choir"`, `"woodwind" -> "woodwinds"`, `"piano" -> "piano"`, `"strings" -> "strings"`, `"brass" -> "brass"`, `"organ" -> "organ"`) and supports `"percussion"` directly.
  4. **Comprehensive Unit Tests (`web/src/playback/core/__tests__/studioBankCatalog.test.ts`):**
     - Loads and validates the real generated `web/public/audio/studio-bank.json` from disk: asserts `CC0-1.0` license, all 5 core families + `organ`/`percussion` + `impulseResponse`, zero external URLs, `?v=<sha256>` presence on every zone and IR URL, and valid non-empty zone arrays.
     - Verifies deterministic MIDI-to-zone `playbackRate` calculation, exact-distance tie-breaking toward lower `rootMidi`, `InstrumentKind` → `StudioBankFamily` mapping, and negative-case rejection (external CDN URL, missing `?v=`, missing license, missing core family, out-of-range MIDI pitch).
  5. **Zero-Regression Verification & Oracle Progress:**
     - `npm --prefix web run typecheck && npm --prefix web run test` passes cleanly (including `purity.test.ts` and `gate2Parity.test.ts` cold boot `< 300ms`).
     - `./scripts/goal-natural-playback-oracle.sh` reports `check:offline-audio-pack-and-studio-manifest` passing (moving from `2/6` to `3/6`, alongside `check:go-core-zero-regression` and `check:web-typecheck-and-unit-tests`).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single cohesive vertical slice confined to `scripts/build-audio-pack.mjs`, `web/public/audio/**`, `web/src/playback/core/studioBankCatalog.ts`, its unit test, and its barrel export in `web/src/playback/index.ts`. Zero Go core, UI, or Web Audio runtime graph mutations.
- **`dev_needed: true` | `fe_needed: false`**: Delivers executable Node.js asset synthesis/verification, static WAV/JSON audio assets, and a pure TypeScript domain catalog; no browser UI or CSS changes.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. No stateful lifecycles, async loading state machines, or approval gates are introduced in this epic (lazy-load state transitions belong to Epic 2's `StudioSample` adapter).

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `scripts/build-audio-pack.mjs`, `scripts/goal-natural-playback-oracle.sh`, `web/public/audio/manifest.json`, `web/src/contracts/playback.ts`, `web/src/playback/core/audioCatalog.ts`, `web/src/playback/core/errors.ts`, `web/src/playback/core/__tests__/purity.test.ts`, and the host environment surfaced **six concrete engineering constraints**:

1. **Zero `ffmpeg` Binary on Host (`command -v ffmpeg` → not found):**
   - *Empirical finding:* `ffmpeg` is not installed in the host environment. `scripts/build-audio-pack.mjs` currently skips rebuilding the 14 existing Piano MP3s unless `--rebuild-piano` is passed, and synthesizes the 4 Vocal PCM16 WAVs in pure Node.js (`encodeWav16`).
   - *Decision:* All new Studio Sample Bank assets (`web/public/audio/studio/*.wav` and `studio/ir-concert-hall.wav`) MUST be synthesized in **pure Node.js** as 16-bit PCM WAVs with zero `ffmpeg` or external codec dependency, and default invocation of `node scripts/build-audio-pack.mjs` must never require `ffmpeg` when the 14 existing Piano MP3s are already present.
2. **Oracle Plural Family Keys vs. `InstrumentKind` Singular Keys:**
   - *Empirical finding:* `scripts/goal-natural-playback-oracle.sh:91` hard-checks `required = {"choir", "strings", "brass", "woodwinds", "piano"}` on `studio-bank.json`'s `families` object, whereas `InstrumentKind` in `web/src/contracts/playback.ts` uses singular `"vocal"` and `"woodwind"` (plus `"piano"`, `"strings"`, `"brass"`, `"organ"`).
   - *Decision:* `studio-bank.json` MUST use the exact keys `"choir"`, `"strings"`, `"brass"`, `"woodwinds"`, `"piano"`, `"organ"`, `"percussion"`, and `studioBankCatalog.ts` MUST expose an explicit `instrumentToStudioFamily(instrument: InstrumentKind): StudioBankFamily` mapper (`"vocal" -> "choir"`, `"woodwind" -> "woodwinds"`, etc.) so Epic 2 adapters never hit a key mismatch.
3. **`playback/core` Static Purity & `<= 500 LOC` Ratchet (`purity.test.ts`):**
   - *Empirical finding:* `web/src/playback/core/__tests__/purity.test.ts` enforces `<= 500 LOC` per file and fails on any code occurrence of `window`, `document`, `AudioContext`, `fetch(`, `setTimeout`, `performance`, `engraver`, `editor`, `ScoreDTO`, or `Rational`.
   - *Decision:* Keep `studioBankCatalog.ts` strictly pure, concise (`~220–320 LOC`, well under `500 LOC`), and throw existing `PlaybackDomainError` codes (`"ErrInvalidPlaybackPlan"` for invalid manifest schema/URLs, `"ErrInvalidPitchZone"` for invalid MIDI/family) so `web/src/playback/core/errors.ts` needs zero modifications.
4. **Build-Time `?v=<sha256>` Cache-Busting & Relative-Only URL Guard (`AGENTS.md` §1):**
   - *Empirical finding:* Both `AGENTS.md` §1 and the goal charter lock build-time `?v=<sha256>` cache-busting and zero external/CDN URLs (`isRelativeLocalUrl` in `sampleLoader.ts:24`).
   - *Decision:* `build-audio-pack.mjs` computes each studio WAV's SHA-256 and writes `"url": "studio/<filename>?v=<sha256-16hex-or-full>"` into `studio-bank.json`, verifies that every entry's `?v=` matches its file SHA-256 in `--verify`, and `studioBankCatalog.ts` enforces the same relative-only + `?v=<hex>` invariant at parse time.
5. **Fast-Boot Budget & `< 300ms` Cold Boot Isolation:**
   - *Empirical finding:* `web/public/audio/manifest.json` (v2.0) is currently `413,218 B <= 460,800 B` (`vocalBytes = 106,016 B <= 131,072 B`). Mixing studio assets into `manifest.json` or fetching `studio-bank.json` on startup would immediately regress the fast-boot budget and `gate2Parity.test.ts`.
   - *Decision:* Store all studio WAVs exclusively under `web/public/audio/studio/`, keep `manifest.json` v2.0 completely unchanged, and do not wire any automatic startup fetch of `studio-bank.json` in this epic.
6. **Lean Deterministic Studio WAV Footprint & Seamless Loop Continuity:**
   - *Empirical finding:* Uncompressed WAVs can bloat git repo size if durations or sample rates are excessive, while poor loop endpoints cause audible clicks in sustained choir/strings/brass/woodwinds/organ playback.
   - *Decision:* Synthesize compact 16-bit 22,050 Hz mono PCM WAVs (`~0.5–0.6s`, `~22–26 KB` per zone) for sustained families (`choir`, `strings`, `brass`, `woodwinds`, `organ`) using integer-cycle half-sample symmetric harmonic synthesis guaranteeing exact `< 0.005` loop continuity, decaying 16-bit 22,050 Hz mono WAVs (`~0.6–0.8s`, `~26–35 KB` per zone) for `piano` and `percussion`, and a compact stereo 16-bit 22,050 Hz concert-hall IR (`studio/ir-concert-hall.wav`, `~1.0–1.2s`, `~88–106 KB`, exponentially decaying early reflections + diffuse stereo tail). With ~3–4 zones per family (~24–28 WAVs total), the entire studio bank stays compact (`~700 KB – 1.1 MB` total on disk), 100% deterministic across runs, and fast to decode offline.

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - Extending `scripts/build-audio-pack.mjs` to deterministically synthesize and verify `web/public/audio/studio/*.wav`, `web/public/audio/studio/ir-concert-hall.wav`, `web/public/audio/studio-bank.json`, and `web/public/audio/LICENSE.txt`.
  - Generating and committing the deterministic CC0-1.0 studio WAV assets and `studio-bank.json`.
  - Implementing `web/src/playback/core/studioBankCatalog.ts`, exporting it from `web/src/playback/index.ts`, and verifying it with `web/src/playback/core/__tests__/studioBankCatalog.test.ts`.
- **Explicitly Out of Scope (Non-Goals — Deferred to Epics 2–4):**
  - `StudioSample` Web Audio voice adapter, `ConvolverNode` (`createConvolver`) reverb send, and lazy-load background decoding (`web/src/playback/adapters/**`) — Epic 2.
  - Natural offline `.wav` stem export integration (`naturalStudioPlayback.test.ts`) — Epic 3.
  - Editor UI quality selector (`Fast Offline` vs. `Studio Samples`) and Playwright E2E (`web/e2e/natural-playback.spec.ts`) — Epic 4.
  - Any edits to `pkg/core/**`, `web/src/editor/**`, `web/src/contracts/**`, or any Forbidden/Protected paths.

---

## Acceptance & Verification

1. **Gate 1 — Audio Pack & Studio Bank Integrity:**
   - `node scripts/build-audio-pack.mjs --verify` exits `0`, confirming zero regression on the 18-asset fast-boot pack (`manifest.json` v2.0, `totalBytes <= 460800`, `vocalBytes <= 131072`, loop continuity `< 0.005`) AND full SHA-256, schema, license, loop-continuity, and `?v=<sha256>` verification of `web/public/audio/studio-bank.json` and all `web/public/audio/studio/*.wav` files.
2. **Gate 2 — TypeScript Typecheck, Purity & Unit Tests:**
   - `npm --prefix web run typecheck && npm --prefix web run test` passes with zero errors, including `web/src/playback/core/__tests__/studioBankCatalog.test.ts`, `web/src/playback/core/__tests__/purity.test.ts`, and `web/src/core-client/__tests__/gate2Parity.test.ts`.
3. **Gate 3 — Goal Oracle Progress & Path Guardrails:**
   - `./scripts/goal-natural-playback-oracle.sh` reports `check:offline-audio-pack-and-studio-manifest` passing (3/6 checks green: `check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:web-typecheck-and-unit-tests`), and `git status` confirms all touched files fall strictly inside Allowed Paths.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - offline-dsp-and-audio-pack-engineer   # Designs pure-Node.js deterministic PCM16 WAV synthesis for choir/strings/brass/woodwinds/piano/organ/percussion zones + stereo concert-hall IR, zero-crossing loop continuity (< 0.005), CC0-1.0 manifest schema, ?v=<sha256> cache-busting, and build-audio-pack.mjs --verify integrity checks without requiring ffmpeg or regressing the 450 KB fast-boot pack
  - pure-playback-domain-architect        # Designs <= 500 LOC zero-DOM StudioBankCatalog Value Object in web/src/playback/core/studioBankCatalog.ts passing purity.test.ts, bridging InstrumentKind <-> StudioBankFamily, enforcing relative local ?v=<sha256> URLs, deterministic equal-temperament MIDI-to-zone playbackRate mapping, and thorough Vitest coverage
```
