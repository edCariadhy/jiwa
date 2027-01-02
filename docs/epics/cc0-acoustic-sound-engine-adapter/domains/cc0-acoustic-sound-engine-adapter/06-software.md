# 06. Software Implementation — `cc0-acoustic-sound-engine-adapter`

> **Epic:** `cc0-acoustic-sound-engine-adapter` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `cc0-acoustic-sound-engine-adapter`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** `in_review` (`review_status: ready_for_review`)

## Summary

Implemented the lazy, multi-velocity `cc0-acoustic` sound engine adapter and its pure zero-I/O catalog and DSP value objects with zero cold-boot overhead and an isolated `cc0-acoustic-*.js` Rollup chunk.

## Deliverables & Blast Radius

| File | Action | LOC | Budget | Summary |
| :--- | :--- | :---: | :---: | :--- |
| `web/src/playback/core/soundbankManifest.ts` | Modified | `365` | `<= 500` | Added optional `minVelocity`, `maxVelocity`, `minMidi`, `maxMidi` via shared `readOptionalInt` with `[0, 127]` bounds and pair-ordering validation; omitted fields stay absent on legacy sparse manifests. |
| `web/src/playback/core/cc0AcousticCatalog.ts` | Created | `364` | `<= 500` | Added pure `Cc0AcousticCatalog` (including `readonly license: string` from `manifest.license`, canonical family normalization, exact family matching, 6-key tie-break resolution, `[0.25, 4.0]` rate clamp, attack-velocity `requiredAssetsFor`), `Cc0LoopBounds`, and `Cc0NoteExpression`. |
| `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts` | Created | `536` | test | Covered `AC-1`–`AC-3`, `catalog.license`, mutants `M1.1`–`M3.3`, `Cc0LoopBounds`, and `Cc0NoteExpression`. |
| `web/src/playback/adapters/cc0AcousticEngine.ts` | Created | `450` | `<= 450` | Implemented `Cc0AcousticEngine` (`SoundEnginePlugin` + `VoiceRendererPort`): zero constructor I/O, 2-stage activation, closed/null `AudioContext` fast-fail, `<= 4` concurrency pool, monotonic `onProgress` (including completed-zone ticks for unknown `Content-Length`), `buffer.slice(0)` + Promise/callback decode, single-flight ref-counted abort, `source -> lowpass filter -> optional vibrato LFO -> envelope gain (last) -> mix bus`, sync fallback + single-flight background warmup with `failedZones`, idempotent stop/disconnect, and non-owning `dispose()`. |
| `web/src/playback/adapters/__tests__/cc0AcousticEngine.test.ts` | Created | `954` | test | Covered `AC-4`–`AC-8`, unknown `Content-Length` per-zone progress advancement, and mutants `M4.1`–`M8.3` with injected fakes and `LazySoundEngineRegistry` integration. |
| `web/src/playback/adapters/soundEngineRegistry.ts` | Modified | `492` | `<= 500` | Exported `LazyCc0AcousticEngineLoaderDeps` and `createLazyCc0AcousticEngineLoader` using dynamic `import("./cc0AcousticEngine")`. |
| `web/src/playback/liveRuntime.ts` | Modified | — | — | Registered `"cc0-acoustic"` lazily in `createLiveWebAudioPlayerCore` before `options?.registerSoundEngines`. |
| `web/src/playback/index.ts` | Modified | — | — | Re-exported catalog, DSP VOs, `Cc0AcousticEngine`, `DEFAULT_CC0_MANIFEST_PATH`, and lazy loader symbols. |
| `web/vite.config.ts` | Modified | — | — | Added `CC0_ACOUSTIC_RE` returning `"cc0-acoustic"` before `/src/playback/` in `classifyManualChunk`. |
| `web/src/playback/adapters/__tests__/soundEngineRegistryAndLoader.test.ts` | Modified | — | test | Narrowed non-test filename guard to `*soundfont*` only, added static checks preventing `cc0Acoustic` imports in `liveRuntime.ts` and `soundEngineRegistry.ts`, and verified lazy default registration + override hook. |

## PR #135 Revision Fixes

1. **Clean branch off `main` (`27e1d08`):** Rebuilt `epic/cc0-acoustic-sound-engine-adapter/05-cc0-acoustic-sound-engine-adapter-impl` directly on `27e1d08` containing only the `26` files under `docs/epics/cc0-acoustic-sound-engine-adapter/**`, `web/src/playback/**`, and `web/vite.config.ts` (zero files from sibling epic commit `66e18a6`, zero edits to `cmd/jiwa-wasm/**` or `web/src/contracts/**`), and force-pushed with `--force-with-lease`.
2. **`Cc0AcousticCatalog.license`:** Added `readonly license: string` populated from `manifest.license` in `Cc0AcousticCatalog` per `04a-trd-i-c4.md` §5.1.B and asserted `catalog.license === "CC0-1.0"` in `cc0AcousticCatalog.test.ts`.
3. **Unknown `Content-Length` completion progress:** Updated `fetchMissingZones` in `cc0AcousticEngine.ts` to record `loadedById.set(asset.id, asset.bytes)` and emit a monotonic progress tick whenever `loadAndDecodeZone` succeeds, plus a dedicated regression test in `cc0AcousticEngine.test.ts`.

## Verification Evidence

- **LOC Budgets:**
  - `soundbankManifest.ts`: `365` (`<= 500`)
  - `cc0AcousticCatalog.ts`: `364` (`<= 500`)
  - `cc0AcousticEngine.ts`: `450` (`<= 450`)
  - `soundEngineRegistry.ts`: `492` (`<= 500`)
- **Go Core (`go test -race -count=1 ./pkg/core/...`):** PASS (all 9 packages green: `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`).
- **TypeScript (`npm --prefix web run typecheck`):** PASS (exit `0`).
- **Vitest (`npm --prefix web run test`):** PASS — `70 passed (70)` test files, `604 passed (604)` tests.
- **Vite Build (`npm --prefix web run build`):** PASS — `12` JS chunks emitted, dedicated `web/dist/assets/cc0-acoustic-i3brtH1e.js` (`14.20 kB │ gzip: 5.05 kB`), entry `index-D5TYQJcQ.js` (`102,024 B` raw `<= 163,840 B`, `28,087 B` gzipped `<= 61,440 B`).
- **Contract & Guardrail Audit:**
  - `web/src/editor/domain/ports.ts`: `15` `export interface` declarations (untouched).
  - Non-test `*soundfont*` files under `web/src/playback/`: `0`.
  - `bizwf ontology check --json`: `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":227,"diagnostics":null}`.
  - `bizwf check --epic cc0-acoustic-sound-engine-adapter`: `OK` (`1 ok, 0 errors`).
