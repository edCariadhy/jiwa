# 06. Software Implementation — `web-secular-demo-and-direct-boot`

> **Epic:** `secular-ode-to-joy-demo-and-direct-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 1 of 4)  
> **Bounded Domain:** `web-secular-demo-and-direct-boot`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** `in_review` (`ready_for_review` via `bizwf handoff`)

---

## Summary

Replaced the statically bundled *Abide With Me* demo import in `EditorShell` with a build-hashed, single-flight, same-origin fetch of a newly authored 16-bar D-major secular SATB *Ode to Joy* score (`web/public/demos/ode-to-joy.jiwa.json`). Bare `/` now starts the demo fetch in parallel with dynamic UI import and WASM/Verovio initialization, lands directly in `Navigate` with focused canvas when online, and degrades silently to `BootToEmpty` (`EmptyPresetPicker`) offline or on invalid payloads. All locked domain files (`pkg/core/**`, `web/src/editor/domain/**`, `docs/ontology.cue`, `web/e2e/**`, `web/src/editor/adapters/demoAbideWithMe.json`, `web/src/editor/__tests__/fakes.ts`, `web/public/jiwa-core.wasm`) remain untouched.

---

## Changes by Task (`ODJ-01` – `ODJ-06`)

### `ODJ-01` — Secular 16-Bar SATB *Ode to Joy* Asset
- Created `web/public/demos/ode-to-joy.jiwa.json` (`schemaVersion: "2.0"`, `nextId: 353`, `title: "Ode to Joy"`, `composer: "Ludwig van Beethoven"`).
- 16 full `4/4` D-major bars at `120 BPM`, final barline on `m_16`, 4 concert-pitch SATB parts (`treble`, `treble`, `treble-8vb`, `bass`) with `transpose` and `timbre` omitted, `242` pitched notes, `22` spans (`mf`/`f`/`mp`/`f` dynamics and `cresc` hairpins on Bars 11–12 across all 4 staves, plus Soprano melisma slurs on Bars 10 and 11).
- 60-syllable secular English verse exercising `single`, `begin`, `middle`, and `end`, with second slurred eighth notes of Soprano Bars 10–11 lyric-less and Bar 12 Soprano lifted to `D4-E4-A4` (`"soar!"`).
- Voice leading verified clean with zero choral lint diagnostics (`[]`).

### `ODJ-02` — Vite Build Hash & `demoLoader.ts`
- Modified `web/vite.config.ts` (`+1` line): added `__JIWA_DEMO_HASH__` via `fileContentHash("public/demos/ode-to-joy.jiwa.json")`.
- Created `web/src/editor/adapters/demoLoader.ts` (`110` LOC, zero `core-client` imports):
  - `DEFAULT_DEMO_ASSET_PATH = "./demos/ode-to-joy.jiwa.json"`
  - Immutable `DemoAssetUrl` value object (`from`, `isCacheBusted`, `toUrl`) preserving relative subpath `./demos/...` and stripping `"dev"`, blank, or `undefined` hashes.
  - `resolveDemoAssetUrl(basePath?, hash?)` defaulting to build-injected `__JIWA_DEMO_HASH__`.
  - `DemoLoaderPort` (`load()`, `peekCached?()` — `2` methods, `<= 4` ISP), `CachedDemoLoader`, and `createDemoLoader(config?)` providing single-flight promise deduplication, HTTP/body boundary validation, and unpoisoned retry (`inFlight = null` in `finally`).

### `ODJ-03` — Parallel Bare `/` Boot & `ScoreLoadEpochGuard` in `EditorShell`
- Modified `web/src/editor/adapters/editorShell.ts` (`+93/-7` lines):
  - Removed static `import demoAbideWithMe from "./demoAbideWithMe.json"` while keeping `demoAbideWithMe.json` on disk.
  - Added optional `EditorShellDeps.demoLoader?: DemoLoaderPort` (defaulting to `createDemoLoader()`).
  - Added `ScoreLoadEpochGuard` (`next()`, `invalidate()`, `markDisposed()`, `isCurrent(ticket)`) fencing all score-replacing flows and `dispose()`.
  - Started `demoPromise = isBareBoot ? this.demoLoader.load().catch(() => null) : null` at the very start of `mount()` so the fetch overlaps dynamic `./onCanvasTokenView` import as well as `Promise.all([coreLife.init(), engraver.init()])`.
  - Added `bootBareWithDemo(demoPromise)` (silent `BootToEmpty` fallback on null/empty or `!res.ok`, otherwise `handleCoreResult("load", res)` + `ui.focusCanvas()`).
  - Updated `case "LoadDemo"` to stop active playback (`pbCtrl.stop()`), advance `loadEpoch`, serve warm cache synchronously via `peekCached?.()`, and delegate cold loads to `handleLoadDemo(ticket)` (which emits `DispatchFailed` / `ErrInvalidScore` on rejection while preserving the active score).

### `ODJ-04` — *Ode to Joy* UI Copy & D-Major Hero Cadence
- `web/src/editor/adapters/chromeHeaderView.ts`: `"Load Demo: Abide With Me"` -> `"Load Demo: Ode to Joy"`.
- `web/src/editor/adapters/commandPaletteView.ts`: `"Load Demo: Abide With Me (SATB)"` -> `"Load Demo: Ode to Joy (SATB)"`.
- `web/src/editor/adapters/emptyPresetView.ts`: CTA `"Ode to Joy (Demo)"`, preview title `"Ode to Joy"`, preview meta `"SATB · D Major"`, and `HeroAuditionCadence` updated to D-major pitches (`S: 66`, `A: 62`, `T: 57`, `B: 50`; progression `[50,57,62,66]`, `[49,57,64,67]`, `[47,54,62,66]`, `[45,57,61,64]`).

### `ODJ-05` — Deterministic Unit Tests
- Created `web/src/editor/adapters/__tests__/demoLoader.test.ts` (`7` tests): relative URL hashing, query delimiter handling, `"dev"`/`undefined` omission, build-injected 12-hex `__JIWA_DEMO_HASH__`, warm cache hit, single-flight dedupe, HTTP `404`/`503` retry, empty body, and network error recovery.
- Modified `web/src/editor/__tests__/editorShell.test.ts` (`+202/-5` lines, `26` tests total): injected fake `demoLoader` backed by `ode-to-joy.jiwa.json`, updated Tests 2 and 11 for async 16-bar *Ode to Joy*, and added 5 tests covering parallel bare `/` boot, `#s=`/`?preset=` skip & precedence, offline & corrupt bare `/` silent fallback, mid-boot `dispose()` cancellation, and playback stop + `ScoreLoadEpochGuard` race + explicit `LoadDemo` failure preservation.
- Modified `web/src/editor/adapters/__tests__/chromeViews.test.ts` (`+23/-2` lines, `14` tests total): verified *Ode to Joy* labels across `EmptyPresetView`, `ChromeHeaderView`, and `CommandPaletteView`, zero `"Abide With Me"` copy, and D-major `HeroAuditionCadence` pitches.

### `ODJ-06` — Build Hygiene, Ontology & Oracle Verification

| Check | Command / Gate | Result |
| :--- | :--- | :--- |
| **`ODJ-01` Score Validate** | `go run ./cmd/jiwa-cli validate web/public/demos/ode-to-joy.jiwa.json` | PASS (`{"ok":true}`) |
| **`ODJ-01` Choral Lint** | `go run ./cmd/jiwa-cli lint --pack choral web/public/demos/ode-to-joy.jiwa.json` | PASS (`[]`, `0` diagnostics) |
| **`ODJ-01` Rehearsal Link** | `go run ./cmd/jiwa-cli encode-link web/public/demos/ode-to-joy.jiwa.json` | PASS (`1877` chars `< 4096`) |
| **Go Core Race Tests** | `go test -race -count=1 ./pkg/core/...` | PASS (`9/9` packages) |
| **Web Typecheck** | `npm --prefix web run typecheck` | PASS (`0` errors) |
| **Web Unit Tests** | `npm --prefix web run test` | PASS (`58/58` files, `473/473` tests) |
| **Production Build & Hygiene** | `npm --prefix web run build` + `web/dist/assets/*` legacy demo scan | PASS (`dist/demos/ode-to-joy.jiwa.json` present; `0` legacy hymn leaks in `index-BjDYtdAG.js`, `index-DYtc4QMv.css`, `onCanvasTokenView-CeAlk45G.js`) |
| **Ontology Check** | `bizwf ontology check --json` | PASS (`status: "ok"`, `209` files, `null` diagnostics) |
| **Locked File Ratchets** | `ports.ts` interfaces & `editorSession.ts` LOC | PASS (`15` interfaces, `482/500` LOC, untouched) |
| **Fast-Boot Oracle** | `./scripts/goal-fast-boot-secular-demo-oracle.sh` | PASS target `3/7` (`BIZWF_ORACLE_METRIC=42.86`; Checks 1, 2, 5 pass; Checks 3, 4, 6, 7 deferred to Epics 2–4) |
| **Protected Path Diff** | `git diff --name-only` on all forbidden/protected paths (`web/public/jiwa-core.wasm` restored) | PASS (empty) |

---

## Modified & Created Files

- Created: `web/public/demos/ode-to-joy.jiwa.json`
- Created: `web/src/editor/adapters/demoLoader.ts`
- Created: `web/src/editor/adapters/__tests__/demoLoader.test.ts`
- Modified: `web/vite.config.ts`
- Modified: `web/src/editor/adapters/editorShell.ts`
- Modified: `web/src/editor/adapters/chromeHeaderView.ts`
- Modified: `web/src/editor/adapters/commandPaletteView.ts`
- Modified: `web/src/editor/adapters/emptyPresetView.ts`
- Modified: `web/src/editor/__tests__/editorShell.test.ts`
- Modified: `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- Updated: `docs/epics/secular-ode-to-joy-demo-and-direct-boot/domains/web-secular-demo-and-direct-boot/06-software.md`

---

## Notes & Deferred Items

- Entry JS chunk (`index-BjDYtdAG.js`, `514.52 kB` raw / `140.63 kB` gzip) no longer embeds *Abide With Me*, and Check 3 (`<= 160 KB` raw / `>= 4` split chunks), Check 4 (`sw.js` / `assetCache.ts`), and Checks 6–7 (dual-viewport Playwright E2E) remain intentionally deferred to Epics 2–4 per `04a-trd-i-c4.md`.
- Note for future epics: `editorShell.ts` was already above `500` LOC prior to this epic (`1159` -> `1245` LOC); this slice stayed strictly scoped to the task DAG without unrelated refactoring.
