# 06. Software Implementation — `soundfont-sf2-sf3-engine`

> **Epic:** `soundfont-sf2-sf3-engine-and-local-drop` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `soundfont-sf2-sf3-engine`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** `in_review` (`review_status: ready_for_review`)

## Summary

Implemented the pure RIFF/`sfbk` SF2/SF3 binary parser, one-based GM catalog and expressive hairpin DSP value objects, fault-isolated 3-tier local SoundFont browser store (`IndexedDB -> Cache API -> memory`), lazy `SoundfontEngine` plugin (`SoundEnginePlugin` + `VoiceRendererPort`), generation-fenced `forceReload` hot-swap across `SoundEngineActivationMachine`/`LazySoundEngineRegistry`/`WebAudioPlayer`, shared memoized lazy local store wiring in `liveRuntime.ts`, and an isolated `soundfont-*.js` Rollup chunk with zero cold-boot I/O and zero cross-chunk coupling to `cc0-acoustic`.

## Deliverables & Blast Radius

| File | Action | LOC | Budget | Summary |
| :--- | :--- | :---: | :---: | :--- |
| `web/src/playback/core/soundfontParser.ts` | Created | `470` | `<= 500` | Pure `SoundFontBinarySpecification` & `parseSoundFont`: RIFF/`sfbk` walker, `128 MiB` & DoS bounds (`depth <= 4`, `chunks <= 256`, monotonic indices, exact strides, `0xFFFFFFFF` overflow guard), zero-copy `smplBytes`, SF2 PCM & SF3 Vorbis (`0x10` + `OggS` magic), hybrid bank classification, `bag 0` global-zone inheritance, layer intersection, coarse/fine offsets, ROM sample skip. |
| `web/src/playback/core/soundfontCatalog.ts` | Created | `377` | `<= 500` | Pure `SoundfontCatalog`, `SoundFontLoopBounds`, and `SoundFontNoteExpression`: 1-based GM `midiProgram - 1`, 4-step melodic cascade excluding percussion (`bank === 128`), 6-key deterministic zone ranking, `originalPitch === 255 -> 60`, sample-rate folding with `[0.25, 4.0]` rate clamp, loop enabled only for `sampleModes` `1`/`3`, calibrated loudness & brightness hairpin math importing directly from `studioExpression.ts` and `timbrePresets.ts` (zero `cc0Acoustic` imports). |
| `web/src/playback/core/soundEngineMachine.ts` | Modified | `212` | `<= 500` | Added optional `forceReload?: boolean` on `RequestActivation` to fence and re-run same-engine hot-swap while preserving `forceSynth` lock dominance and skipping self-deactivation. |
| `web/src/playback/core/__tests__/soundfontParser.test.ts` | Created | `787` | test | Deterministic synthetic RIFF/`sfbk` suite covering `AC-1` (`T1.1`–`T1.8`), `AC-2` (`T2.1`–`T2.14`, exact `maxBytes` boundary), and `AC-3` (`T3.1`–`T3.13`, 6-key ranking tie-breaks, loop & hairpin VOs). |
| `web/src/playback/core/__tests__/soundbankManifest.test.ts` | Modified | `535` | test | Updated `SoundEngineControlPort` key count assertion (`4 -> 7` keys) and added `forceReload: true` unit coverage on `SoundEngineActivationMachine`. |
| `web/src/playback/ports.ts` | Modified | `485` | type-only | Added local SoundFont value/result types, `LocalSoundFontStorePort` (`4` methods), `LocalSoundFontControlPort` (`3` methods), composed `SoundEngineControlPort extends LocalSoundFontControlPort` (`7` keys), `SoundEngineActivateOptions`, and optional `partTimbres` on `SoundEnginePluginActivateOptions`. Zero runtime exports. |
| `web/src/playback/adapters/soundfontLocalStore.ts` | Created | `305` | `<= 320` | `SoundfontLocalStore`: zero constructor I/O (zero global `indexedDB`/`caches` reads), filename sanitization (`<= 128` chars, strips path/control/bidi chars), atomic pre-persist `parseSoundFont` validation, 3-tier fallback (`IndexedDB -> isolated Cache API jiwa-local-soundfont-v1 with percent-encoded Unicode metadata header -> memory`), corrupt entry eviction on `load()`, and `0` `fetch()` calls. |
| `web/src/playback/adapters/soundfontEngine.ts` | Created | `450` | `<= 450` | `SoundfontEngine` (`SoundEnginePlugin` + `VoiceRendererPort`): zero constructor I/O, local-over-remote precedence, remote `.sf3`-over-`.sf2` selection, monotonic progress, SF2 sync `ctx.createBuffer` (`0` `decodeAudioData`, offset-safe cache key), SF3 isolated `smplBytes.slice(start, end).buffer` zero-detachment single-flight decode with legacy callback compat, unlock-safe `ctx === null` activation, `source -> lowpass filter -> optional vibrato LFO -> envelope gain (last) -> mix bus`, sync fallback + single fenced background warmup, idempotent stop, cache-retaining `deactivate()`, and non-owning `dispose()`. |
| `web/src/playback/adapters/soundEngineRegistry.ts` | Modified | `478` | `<= 500` | Forwarded `options?.forceReload` in `activate()` and exported `LazySoundfontEngineLoaderDeps` + `createLazySoundfontEngineLoader` via dynamic `import("./soundfontEngine")`. |
| `web/src/playback/webAudioPlayer.ts` | Modified | `931` | — | Added optional `loadLocalSoundFontStore`, synchronous `localSoundFontMeta` snapshot (`null` at boot / after `dispose`), `syncLocalSoundFontMetadata`, `loadLocalSoundFont`, `clearLocalSoundFont`, and `getLocalSoundFont` honoring `disposed`, `forceSynth`, active/loading `forceReload` hot-swap, corrupt drop preservation, and `{ activate: false }`. |
| `web/src/playback/liveRuntime.ts` | Modified | `308` | — | Created one single-flight memoized dynamic `SoundfontLocalStore` loader shared between `WebAudioPlayer` and `createLazySoundfontEngineLoader`, registered `"soundfont"` lazily before `options?.registerSoundEngines`, with zero static `soundfont` imports. |
| `web/src/playback/index.ts` | Modified | `333` | — | Re-exported SoundFont parser, catalog, local store, engine, lazy loader, and new port types. |
| `web/vite.config.ts` | Modified | `97` | — | Added `SOUNDFONT_RE` returning `"soundfont"` strictly before `/src/playback/` in `classifyManualChunk`. |
| `web/src/playback/adapters/__tests__/soundfontEngine.test.ts` | Created | `807` | test | Covered `AC-4`–`AC-9` and mutant killers with injected fake `IDBFactory`, `CacheStorage`, `SoundbankLoaderPort`, `AudioContext`, mix bus, `LazySoundEngineRegistry`, and `WebAudioPlayer`. |
| `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` | Modified | `932` | test | Replaced temporary `*soundfont*` filename ban with zero-static-import guards across `liveRuntime.ts`, `soundEngineRegistry.ts`, `webAudioPlayer.ts`, and `web/src/main.ts`, plus lazy `"soundfont"` registration and override verification. |

## Verification Evidence

- **Go Core (`go test -race -count=1 ./pkg/core/...`):** PASS (all 9 packages green).
- **TypeScript (`npm --prefix web run typecheck`):** PASS (exit `0`).
- **Vitest (`npm --prefix web run test`):** PASS (via `check:bundle-budget-ontology-and-tests`; `soundfontParser.test.ts`: 7/7, `soundfontEngine.test.ts`: 6/6, `soundEngineRegistryAndLoader.test.ts`: 9/9, `purity.test.ts`: 1/1).
- **Vite Build (`npm --prefix web run build`):** PASS — `13` JS chunks emitted, dedicated `web/dist/assets/soundfont-Dh1_GyBv.js` (`28.17 kB │ gzip: 9.97 kB`, zero `cc0Acoustic` coupling), entry `index-lIe-mTJP.js` (`102,209 B` raw `<= 163,840 B`, `28,144 B` gzipped `<= 61,440 B`).
- **Ontology Check (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":231,"diagnostics":null}`.
- **Goal Oracle (`./scripts/goal-pluggable-soundbanks-oracle.sh`):**
  - `[PASS]` `check:musical-dynamic-gain-and-headroom`
  - `[PASS]` `check:pluggable-sound-engine-registry`
  - `[PASS]` `check:lazy-soundbank-loader-and-cache`
  - `[PASS]` `check:cc0-acoustic-engine-adapter`
  - `[PASS]` `check:soundfont-sf2-sf3-and-local-drop`
  - `[PASS]` `check:bundle-budget-ontology-and-tests`
  - `[FAIL]` `check:ui-sound-engine-switcher-and-dropzone` *(out of scope — Epic 5)*
  - `[FAIL]` `check:e2e-pluggable-sound-engines-and-fallback` *(out of scope — Epic 5)*
  - **`BIZWF_ORACLE_METRIC=75.00`** (`6/8`).
- **Charter & Protected Path Audit:** `web/src/editor/domain/ports.ts` untouched at `15` interfaces; zero edits to `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`.
