# 05b. Implementation Task DAG — `core` (`acoustic-choir-dsp-and-cc-by-license`)

> **Epic:** `acoustic-choir-dsp-and-cc-by-license` (`jiwa`, Fast-Track `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:**
> - Pure playback core: `web/src/playback/core/soundbankManifest.ts`, `web/src/playback/core/timbrePresets.ts`, `web/src/playback/core/cc0AcousticCatalog.ts`, `web/src/playback/core/soundfontCatalog.ts`
> - Playback adapters: `web/src/playback/adapters/lazySoundbankLoader.ts`, `web/src/playback/adapters/cc0AcousticEngine.ts`, `web/src/playback/adapters/soundfontEngine.ts`
> - Playback unit tests: `web/src/playback/core/__tests__/soundbankManifest.test.ts`, `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts`, `web/src/playback/core/__tests__/soundfontParser.test.ts`, `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts`, `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts`, `web/src/playback/adapters/__tests__/soundfontEngine.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/**`, `web/src/engraver/**`, `web/src/playback/ports.ts`, `web/src/playback/adapters/partMixBus.ts`, `web/src/playback/adapters/synthFallbackVoice.ts`, `web/src/playback/adapters/hybridVoiceRenderer.ts`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`ACDSP-01`** | Permit `CC-BY-4.0` in Soundbank Manifest License Allowlist | `[]` | Add `"CC-BY-4.0"` to `ALLOWED_LICENSES` in `soundbankManifest.ts` while preserving strict NC/SA/unrecognized license rejection + unit tests |
| **`ACDSP-02`** | Pure Domain Acoustic Expression: Formant-Safe LPF & Clean Acoustic Vibrato | `[]` | Add `TimbreProfileVO.computeAcousticVibrato()`, anchor `Cc0NoteExpression.forNote` & `SoundFontNoteExpression.forNote` on `StudioExpressionProfile` with monotonic `brightnessPct` scaling (zero synth `freq * lpfMult` choking, zero default-preset LFO) + unit tests |
| **`ACDSP-03`** | Network-First Manifest Refresh with Offline Cache Fallback & Adapter Vibrato Cleanliness | `["ACDSP-01", "ACDSP-02"]` | Add manifest offline cache fallback & `cache: "no-cache"` for `bypassCache: true` in `LazySoundbankLoader`; pass `bypassCache: true` on manifest fetches in `Cc0AcousticEngine` and `SoundfontEngine` (keeping binary `.ogg`/`.sf3` assets cache-first); ramp elevated vibrato smoothly from `0` + adapter unit tests |
| **`ACDSP-04`** | Full Web Typecheck, Vitest Suite, Build, Ontology & Scope Gate | `["ACDSP-03"]` | Verification-only gate proving `typecheck`, full `test`, `build`, `bizwf ontology check`, `<= 500` LOC per file, and strict playback-layer diff scope |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Pure Core vs. Impure Adapter Separation (`purity.test.ts`, `docs/ontology.cue`):** `web/src/playback/core/**` MUST remain 100% pure (zero Web Audio, DOM, `fetch`, timers, `caches`, `editor`, `engraver`, `ScoreDTO`, or duplicate `Rational`). All acoustic brightness and vibrato rules live in pure Value Objects (`TimbreProfileVO`, `Cc0NoteExpression`, `SoundFontNoteExpression`), never ad-hoc adapter conditionals.
2. **Preserve Consumer-Owned Ports & Synth Renderers:** Do **not** modify `web/src/playback/ports.ts` (keep 100% type-only and `SoundbankLoaderPort` at 3 methods) or `web/src/editor/domain/ports.ts` (15 interfaces). Keep `TimbreProfileVO.computeVibrato()` and `TimbreProfileVO.computeBrightnessFilter(freqHz)` unchanged for oscillator synth renderers (`synthFallbackVoice.ts`, `hybridVoiceRenderer.ts`, `timbre.test.ts`).
3. **Engine Isolation & GainNode-Last Invariant:** `soundfontEngine.ts` MUST NOT import `cc0Acoustic*`. Both `cc0AcousticEngine.ts` and `soundfontEngine.ts` MUST allocate the envelope `GainNode` last in `buildVoiceGraph` (`createdGains.at(-1)` invariant).
4. **File Size & Complexity Ceiling (`coding-ontology/v1`):** Every modified runtime file under `web/src/playback/` MUST stay `<= 500` LOC (pay special attention to `lazySoundbankLoader.ts`, currently 477 LOC — keep additions concise and flat with early returns).
5. **Zero Cold-Boot I/O & Safe Offline Cache Behavior:** `LazySoundbankLoader` MUST perform zero `fetch` or `globalThis.caches` access at construction, preserve default cache-first behavior when `bypassCache` is omitted/false, keep binary audio assets (`.ogg`, `.sf2`, `.sf3`) cached under versioned paths, and abort/resolve in-flight `bypassCache: true` transfers cleanly on `dispose()`.

---

## 3. Detailed Task Specifications

### `ACDSP-01` — Permit `CC-BY-4.0` in Soundbank Manifest License Allowlist
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/core/soundbankManifest.ts` *(modify — `ALLOWED_LICENSES`)*
  - `web/src/playback/core/__tests__/soundbankManifest.test.ts` *(modify — AC-4 license acceptance & rejection tests)*
- **Implementation Requirements:**
  - In `web/src/playback/core/soundbankManifest.ts`, add `"CC-BY-4.0"` to `ALLOWED_LICENSES`:
    - `["CC0-1.0", "CC0", "CC-BY-4.0", "MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0"]`.
  - Do **not** loosen any other manifest security checks (URL sanitization, size bounds, `assets` count, `totalBytes` sum, prototype-pollution guards, `.sf2`/`.sf3` requirement).
  - In `web/src/playback/core/__tests__/soundbankManifest.test.ts`:
    - Add `"CC-BY-4.0"` to the accepted permissive license list tested against `parseSoundbankManifest` (and verify `"CC-BY-4.0"` parses and deeply freezes on both `cc0-acoustic` and `soundfont` manifests).
    - Expand rejected license assertions to explicitly cover share-alike, non-commercial, and unrecognized strings: `"CC-BY-SA-4.0"`, `"CC-BY-NC-4.0"`, `"CC-BY-NC-SA-4.0"`, `"CC-BY"`, `"GPL-3.0"`, `"Proprietary"`, and `""`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run src/playback/core/__tests__/soundbankManifest.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** `parseSoundbankManifest` accepts `"CC-BY-4.0"`, rejects NC/SA/unrecognized licenses with `PlaybackDomainError("ErrInvalidPlaybackPlan")`, `soundbankManifest.ts` stays `<= 500` LOC and pure, and both test suites pass.

---

### `ACDSP-02` — Pure Domain Acoustic Expression: Formant-Safe LPF & Clean Acoustic Vibrato
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/core/timbrePresets.ts` *(modify — add `TimbreProfileVO.computeAcousticVibrato()`)*
  - `web/src/playback/core/cc0AcousticCatalog.ts` *(modify — `Cc0NoteExpression.forNote`)*
  - `web/src/playback/core/soundfontCatalog.ts` *(modify — `SoundFontNoteExpression.forNote`)*
  - `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` *(modify — formant LPF, monotonic brightness, and clean acoustic vibrato tests)*
  - `web/src/playback/core/__tests__/soundfontParser.test.ts` *(modify — clean acoustic vibrato and monotonic brightness tests)*
- **Implementation Requirements:**
  - **Pure Acoustic Vibrato Policy (`web/src/playback/core/timbrePresets.ts`):**
    - Add `computeAcousticVibrato(): VibratoParams | null` on `TimbreProfileVO` (leaving `computeVibrato()` untouched for oscillator synth voices):
      - Resolve preset baseline depth: `const baseDefaultDepth = (BUILTIN_TIMBRE_PRESETS as Readonly<Record<string, BuiltinTimbrePresetSpec>>)[this.dto.basePresetId]?.vibratoDepthCents ?? 0;`.
      - If `this.dto.vibratoRateTenthsHz <= 0` or `this.dto.vibratoDepthCents <= baseDefaultDepth`, return `null` (default synth-preset vibrato such as `choir-aah` `12`, `choir-ooh` `10`, `choir-eeh` `14`, `choir-hum` `6`, `bowed-strings` `14`, `flute` `12`, `oboe` `10`, `clarinet` `5`, `french-horn` `4` MUST NOT be layered onto recorded acoustic/choral samples).
      - When explicitly elevated above `baseDefaultDepth` (`excessDepth = this.dto.vibratoDepthCents - baseDefaultDepth > 0`), return `{ enabled: true, depthCents: excessDepth, rateHz: this.dto.vibratoRateTenthsHz / 10 }`.
    - Add pure helper `computeAcousticBrightnessScale(brightnessPct: number): number` (or method `TimbreProfileVO.computeAcousticBrightnessScale(): number`) returning `Math.pow(2, (brightnessPct - 50) / 50)` (`0.5x` at `0%`, `1.0x` at `50%`, `2.0x` at `100%` — strictly monotonic over `[0..100]`, zero `freq * recipe.lpfMult` choking).
  - **Formant-Safe `Cc0NoteExpression.forNote` (`web/src/playback/core/cc0AcousticCatalog.ts`):**
    - Anchor cutoff on `StudioExpressionProfile.forFamily(family)`:
      - `const profile = StudioExpressionProfile.forFamily(family);`
      - `const baseHz = Math.max(MIN_LPF_HZ, profile.computeVelocityLpfHz(100, midiPitch));`
      - When `timbre` is present: compute `timbreVo = TimbreProfileVO.fromDTO(timbre)`, `anchorHz = clamp(baseHz * timbreVo.computeAcousticBrightnessScale(), MIN_LPF_HZ, MAX_LPF_HZ)`, `startCutoffHz = clamp(anchorHz * startScale, MIN_LPF_HZ, MAX_LPF_HZ)`, `endCutoffHz = clamp(anchorHz * endScale, MIN_LPF_HZ, MAX_LPF_HZ)`, `lpfQ: profile.lpfQ`, `adsr = timbreVo.computeAdsr(durationSec)`, and `vibrato: timbreVo.computeAcousticVibrato()`.
      - When `timbre` is absent: use `anchorHz = baseHz` with `profile.lpfQ`, `profile.computeAttackSec(durationSec)`, `profile.computeReleaseSec()`, `gainFloor: GAIN_FLOOR`, `vibrato: null`.
      - Verify math invariant: for default `choir-aah` (`brightnessPct = 58`) at Bass C3 (`midi = 48`, `vel = 80`), `startCutoffHz ≈ 4282 Hz` (`>= 2400 Hz`, preserving vocal formants `1100–3200 Hz` even down to Bass E2 `midi = 40`).
  - **Aligned `SoundFontNoteExpression.forNote` (`web/src/playback/core/soundfontCatalog.ts`):**
    - Anchor brightness identically on `StudioExpressionProfile.forInstrument(instrument)` scaled by `timbreVo.computeAcousticBrightnessScale()` (replacing the synth `timbreVo.computeBrightnessFilter(freqHz)` clamp), use `profile.lpfQ`, and replace `timbreVo?.computeVibrato()` with `timbreVo?.computeAcousticVibrato() ?? undefined`.
  - **Unit Tests:**
    - In `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts`:
      - Assert default `choir-aah` at Bass C3 (`midi = 48`, `vel = 80`) and Bass E2 (`midi = 40`, `vel = 80`) yields `startCutoffHz >= 2400`.
      - Assert strictly monotonic `brightnessPct` response (`cutoff(10) < cutoff(35) < cutoff(58) < cutoff(80) < cutoff(100)`) at Bass C3 (`midi = 48`, `vel = 80`).
      - Assert monotonic velocity hairpin ratio (`endCutoffHz / startCutoffHz === velocityToBrightnessScale(114) / velocityToBrightnessScale(34)`).
      - Assert default acoustic/choral presets (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `bowed-strings`, `flute`, `oboe`, `clarinet`, `french-horn`) return `vibrato === null`, while explicitly elevated vibrato (`vibratoDepthCents: 28` on `choir-aah` -> `depthCents: 16`, or `vibratoDepthCents: 15` on `grand-piano` -> `depthCents: 15`) returns `{ enabled: true, ... }`.
    - In `web/src/playback/core/__tests__/soundfontParser.test.ts`:
      - Assert default `choir-aah` timbre produces `vibrato === undefined` and `startCutoffHz >= 2400` at Bass C3 (`midi = 48`, `vel = 80`), monotonic `brightnessPct`, preserved hairpin ramp, and enabled vibrato only when elevated above preset baseline.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run src/playback/core/__tests__/cc0AcousticCatalog.test.ts src/playback/core/__tests__/soundfontParser.test.ts src/playback/timbre.test.ts src/playback/core/__tests__/purity.test.ts
  ```
- **`done_when`:** All 3 core files stay pure and `<= 500` LOC, `Cc0NoteExpression.forNote` and `SoundFontNoteExpression.forNote` preserve Bass/Tenor vocal formants (`>= 2400 Hz`), respond monotonically to `brightnessPct` and velocity hairpins, return no vibrato on default acoustic/choir presets, and all 4 test suites pass.

---

### `ACDSP-03` — Network-First Manifest Refresh with Offline Cache Fallback & Adapter Vibrato Cleanliness
- **`deps`:** `["ACDSP-01", "ACDSP-02"]`
- **`blast_radius`:**
  - `web/src/playback/adapters/lazySoundbankLoader.ts` *(modify — network-first manifest refresh with offline/timeout cache fallback & `cache: "no-cache"` on bypass)*
  - `web/src/playback/adapters/cc0AcousticEngine.ts` *(modify — pass `bypassCache: true` on `loadManifest`, smooth vibrato onset when explicitly elevated)*
  - `web/src/playback/adapters/soundfontEngine.ts` *(modify — pass `bypassCache: true` on `loadManifest`, smooth vibrato onset when explicitly elevated)*
  - `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` *(modify — manifest refresh v1->v2, offline/timeout cache fallback, empty-cache offline, abort/dispose non-fallback)*
  - `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts` *(modify — `bypassCache: true` on manifest / omitted on asset, zero LFO on default `choir-aah`, formant cutoff `>= 2400 Hz`, smooth ramp on elevated vibrato)*
  - `web/src/playback/adapters/__tests__/soundfontEngine.test.ts` *(modify — `bypassCache: true` on manifest / omitted on asset, zero LFO on default `choir-aah`, smooth ramp on elevated vibrato)*
- **Implementation Requirements:**
  - **Network-First Manifest Refresh (`web/src/playback/adapters/lazySoundbankLoader.ts`):**
    - Preserve cache-first behavior when `spec.options?.bypassCache` is omitted or `false` (all binary `.ogg`/`.sf2`/`.sf3` assets and existing default `loadManifest` callers remain cache-first).
    - In `fetchValidatedBytes`: when `spec.options?.bypassCache` is `true`, pass `cache: "no-cache"` alongside `signal: entry.controller.signal` to `fetchFn(url, init)` so HTTP caches revalidate `manifest.json` on pack upgrades (`v1 -> v2`).
    - In `executeLoad`: when `bypass` is `true`, `spec.phase === "manifest"`, the network transfer returns `!result.ok` with `reason === "offline" || reason === "timeout"`, and `!this.disposed && !spec.options?.signal?.aborted`, attempt `this.readCacheEntry(pre.value, maxBytes, spec.fromCache)` and return the cached manifest (`fromCache: true`) if present; otherwise return the original network failure with zero duplicate fetches.
    - Never fall back to cache on `"aborted"`, `"disposed"`, `"invalid-manifest"`, `"http-error"`, or `"size-limit-exceeded"`.
    - Keep `lazySoundbankLoader.ts <= 500` LOC (flat guard clauses, zero extra abstractions).
  - **Remote Engine Manifest Refresh & Clean Vibrato (`cc0AcousticEngine.ts`, `soundfontEngine.ts`):**
    - In `Cc0AcousticEngine.ensureCatalog`: pass `bypassCache: true` in `loadManifest(this.manifestPath, { signal, engineId: "cc0-acoustic", bypassCache: true, onProgress })`. Do **not** pass `bypassCache: true` on `loadAsset(...)`.
    - In `SoundfontEngine.resolveAndSwapBank`: pass `bypassCache: true` in `loadManifest(this.manifestPath, { signal, engineId: "soundfont", bypassCache: true, onProgress })`. Do **not** pass `bypassCache: true` on `loadAsset(...)`.
    - In both engines' `buildVoiceGraph`:
      - Because `Cc0NoteExpression.forNote` and `SoundFontNoteExpression.forNote` suppress default-preset vibrato, default `choir-aah` / `choir-ooh` / `bowed-strings` notes create zero `OscillatorNode` LFOs (`allocOrder === ["source", "filter", "gain"]`).
      - When `expr.vibrato?.enabled` is true (explicitly elevated vibrato), ramp `lfoGain.gain` smoothly from `0` at `startSec` to `expr.vibrato.depthCents` at `startSec + Math.min(0.25, Math.max(0.01, cmd.durationSec * 0.4))` so even user-boosted vibrato avoids an abrupt `t=0` pitch warble. Keep the envelope `GainNode` allocated last (`createdGains.at(-1)` invariant).
    - Keep both files `<= 500` LOC and keep `soundfontEngine.ts` free of any `cc0Acoustic` import.
  - **Adapter Unit Tests:**
    - `soundEngineRegistryAndLoader.test.ts`:
      - Seed `jiwa-soundbanks-v1` cache with a `v1` manifest (`CC0-1.0`), call `loadManifest("cc0/manifest.json", { bypassCache: true })` against an online `v2` (`CC-BY-4.0`) fetch -> verify fresh `v2` returned (`fromCache: false`), `fetch` received `cache: "no-cache"`, and Cache API was updated to `v2`.
      - Next call `loadManifest("cc0/manifest.json", { bypassCache: true })` while offline (network throws `TypeError`) and on timeout -> verify safe fallback returns cached `v2` (`fromCache: true`) with only 1 network attempt.
      - Call `loadManifest("cc0/manifest.json", { bypassCache: true })` offline with empty cache -> returns `{ ok: false, reason: "offline" }` with only 1 network attempt.
      - Verify caller abort (`signal.abort()`) and `dispose()` do NOT return cached manifest.
      - Verify `loadAsset("v2/choir/c4.ogg")` without `bypassCache` stays cached in Cache API (`fromCache: true` on second load with 0 fetches).
    - `cc0AcousticEngine.test.ts`:
      - Assert `loadManifest` receives `expect.objectContaining({ bypassCache: true })` while `loadAsset` options do NOT set `bypassCache: true`.
      - Update T7 vibrato test: default `choir-aah` (`vibratoDepthCents: 12, vibratoRateTenthsHz: 52`) at Bass C3 (`midi = 48`, `vel = 80`) allocates `["source", "filter", "gain"]` (zero LFO oscillator) with `filter.frequency >= 2400 Hz`; explicitly elevated vibrato (`vibratoDepthCents: 30`) allocates `["source", "filter", "osc", "gain", "gain"]` with `lfoGain` ramping from `0` to `18` cents.
    - `soundfontEngine.test.ts`:
      - Assert `loadManifest` receives `expect.objectContaining({ bypassCache: true })` while `loadAsset` options do NOT set `bypassCache: true`.
      - Assert default `choir-aah` (`vibratoDepthCents: 12, vibratoRateTenthsHz: 52`) allocates `["source", "filter", "gain"]` (zero LFO oscillator); explicitly elevated vibrato (`vibratoDepthCents: 30`) allocates `["source", "filter", "osc", "gain", "gain"]`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- --run src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts src/playback/adapters/__tests__/cc0AcousticEngine.test.ts src/playback/adapters/__tests__/soundfontEngine.test.ts
  ```
- **`done_when`:** `LazySoundbankLoader`, `Cc0AcousticEngine`, and `SoundfontEngine` stay `<= 500` LOC each, refresh manifests network-first with safe offline fallback while caching binary assets, attach zero LFOs on default presets, and all 3 adapter test suites pass.

---

### `ACDSP-04` — Full Web Typecheck, Vitest Suite, Build, Ontology & Scope Gate
- **`deps`:** `["ACDSP-03"]`
- **`blast_radius`:** Verification-only (zero code edits; proves all acceptance gates in `01-destination-document.md`, `AGENTS.md`, and `docs/ontology.cue`).
- **Implementation Requirements:**
  - Run full `npm --prefix web run typecheck`, full `npm --prefix web run test`, and `npm --prefix web run build`.
  - Run `bizwf ontology check` and confirm zero diagnostics.
  - Verify every modified runtime file under `web/src/playback/` is `<= 500` LOC.
  - Verify `git diff --name-only main` contains zero edits to out-of-scope or protected paths (`pkg/`, `cmd/`, `web/src/contracts/`, `web/src/core-client/`, `web/src/editor/`, `web/src/engraver/`, `web/src/playback/ports.ts`, `docs/ontology.cue`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  for f in \
    web/src/playback/core/soundbankManifest.ts \
    web/src/playback/core/timbrePresets.ts \
    web/src/playback/core/cc0AcousticCatalog.ts \
    web/src/playback/core/soundfontCatalog.ts \
    web/src/playback/adapters/lazySoundbankLoader.ts \
    web/src/playback/adapters/cc0AcousticEngine.ts \
    web/src/playback/adapters/soundfontEngine.ts; do
    test "$(wc -l < "$f")" -le 500 || { echo "LOC_OVER_500: $f"; exit 1; }
  done && \
  test -z "$(git diff --name-only main -- pkg cmd web/src/contracts web/src/core-client web/src/editor web/src/engraver web/src/playback/ports.ts docs/ontology.cue)"
  ```
- **`done_when`:** `typecheck`, full `vitest` suite, `vite build`, `bizwf ontology check`, all `<= 500` LOC checks, and strict diff scope check all exit `0`.
