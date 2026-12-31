# 05a. TRD II — Domain & Essential Complexity Design (`web-secular-demo-and-direct-boot`)

> **Epic:** `secular-ode-to-joy-demo-and-direct-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 1 of 4)  
> **Bounded Domain:** `web-secular-demo-and-direct-boot` *(single cohesive Wave 1 domain)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`), `02b-epic-prd.md` (`approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`web-secular-demo-and-direct-boot`)  
> **State Diagram:** `state_diagram_needed: false` *(replaces synchronous demo loading with a parallel async fetch and fallback to existing `BootToEmpty`, introducing zero new `EditorSession` lifecycle states)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero imports from `web_core_client`, zero edits to `docs/ontology.cue`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, or `pkg/core/**`)  
> **Exclusive Write Scope:** `web/public/demos/ode-to-joy.jiwa.json`, `web/vite.config.ts`, `web/src/editor/adapters/demoLoader.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/editor/adapters/commandPaletteView.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/__tests__/demoLoader.test.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/domain/**`, `web/src/editor/adapters/demoAbideWithMe.json`, `web/src/editor/__tests__/fakes.ts`, `web/src/main.ts`, `web/e2e/**`, `web/public/jiwa-core.wasm`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Opening Jiwa on bare `/` currently forces visitors onto an empty one-bar hero card while statically bundling a fifty-three-kilobyte religious hymn inside `index-*.js`. This domain design separates pure URL cache-busting, monotonic score-load epoch fencing, D-major audition cadence math, and canonical sixteen-bar secular SATB invariants from the network `fetch`, Vite build define, and DOM lifecycle adapters inside `web/src/editor/adapters/`. Bare `/` overlaps the cache-busted *Ode to Joy* fetch with WASM and Verovio initialization, falls back silently to `BootToEmpty` offline, keeps `ports.ts` (`15` interfaces) and `editorSession.ts` (`482` LOC) untouched, and advances the fast-boot oracle from `2/7` to `3/7`.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Secular Score Asset** | `web/public/demos/ode-to-joy.jiwa.json` — 16-bar D-major SATB, `4/4`, `120 BPM`, `0` choral lint diagnostics, `< 4096` link chars |
| **Build Hash Define** | `__JIWA_DEMO_HASH__` in `web/vite.config.ts` via `fileContentHash("public/demos/ode-to-joy.jiwa.json")` |
| **Pure Value & Epoch Guards** | `DemoAssetUrl` (`./demos/...` + `?v=<12-hex>`), `ScoreLoadEpochGuard` (stale-async fence), D-major `HeroAuditionCadence` |
| **Single-Flight Adapter** | `CachedDemoLoader` (`DemoLoaderPort`, `2` methods `<= 4` ISP) with zero `web_core_client` imports and unpoisoned retry |
| **Direct Boot & Fallback** | Bare `/` overlaps `demoLoader.load().catch(() => null)` with engine `init()`; offline/corrupt silently dispatches `BootToEmpty` |
| **Zero Domain / Core Churn** | `pkg/core/**`, `docs/ontology.cue`, `ports.ts` (`15` interfaces), `editorSession.ts` (`482/500` LOC), and `web/e2e/**` stay untouched |

---

## Worked Example (First Visit, Warm Cache Reload, Shared Link & Offline Fallback)

1. **Bare `/` direct boot (online, cold cache):** Maya opens `/`. `EditorShell.mount()` resolves `hash = ""` and `initialPreset = undefined`, confirms `isBareBoot === true`, and calls `this.demoLoader.load().catch(() => null)` **before** awaiting `Promise.all([coreLife.init(), engraver.init()])`. `CachedDemoLoader` builds `./demos/ode-to-joy.jiwa.json?v=<12-hex>` via `DemoAssetUrl`, issues one same-origin `fetch()`, validates HTTP `200` and non-empty body, and caches the JSON string. Once `Promise.all` finishes, `mount()` hydrates rule packs and timbres, advances `epoch = this.loadEpoch.next()`, awaits `demoPromise`, verifies `!this.disposed && this.loadEpoch.isCurrent(epoch)`, calls `corePersist.loadJson(demoJson)`, applies `handleCoreResult("load", res)` (landing in `Navigate` with `EmptyPresetView` hidden), and calls `this.ui.focusCanvas()` so `Space` plays immediately.
2. **Warm-cache repeat `LoadDemoRequested`:** Maya clicks `New: Single Melody`, then selects **Load Demo: Ode to Joy** from `jiwa ▾` or `Cmd+K`. `LoadDemo` stops active playback (`pbCtrl.stop()`), tears down ghost-diff audio, increments `loadEpoch`, reads the cached JSON synchronously via `demoLoader.peekCached?.()`, and loads *Ode to Joy* with zero second HTTP request.
3. **Shared rehearsal link (`#s=`) or `?preset=`:** Rafi opens `/#s=1.abc&mode=rehearse&focus=a`. `isBareBoot` evaluates to `false`; `demoLoader.load()` is never called (`0` requests), and `BootWithHash` hydrates directly into read-only Rehearse with zero legacy hymn bytes in the JS bundle.
4. **Offline cold boot vs. explicit click failure:** Budi opens bare `/` offline. `demoLoader.load()` rejects, `.catch(() => null)` swallows the rejection with zero unhandled promise noise, `CachedDemoLoader` clears `inFlight = null` in `finally` (never caching the failure), and `mount()` silently dispatches `BootToEmpty` showing `EmptyPresetView` with **Ode to Joy (Demo)** and D-major audition cadence. Later, if Budi is viewing a score and clicks **Load Demo: Ode to Joy** while offline, `handleLoadDemo(epoch)` catches the rejection, verifies epoch and disposal, and dispatches `DispatchFailed` (`ErrInvalidScore`) while preserving the active score intact.

---

## 1. First-Principles Domain Invariants

Before naming Vite, DOM, or `fetch()`, this bounded domain is governed by three pure transition models and six irreducible invariants:

```text
BootRoute:    (initialHash, initialPreset) -> "hash" | "preset" | "bare-demo"
LoaderState:  (cachedJson | null, inFlight | null) x (Load | ResolveOk(text) | ResolveFail) -> LoaderState' U Error
EpochFence:   (epoch: nat, disposed: bool) x (NextEpoch | Dispose | Check(ticket)) -> (EpochFence', bool)
```

### 1.1 Irreducible Domain Truths

1. **Canonical Secular 16-Bar SATB Musical Validity (`AC-1`, `AC-2`):**
   - `web/public/demos/ode-to-joy.jiwa.json` MUST satisfy Go core structural validation (`schemaVersion: "2.0"`, strictly monotonic `^[a-z]+_[1-9][0-9]*$` IDs `< nextId`, reduced rational durations summing to exact `1/1` per `4/4` bar, explicit sounding `alter: 1` on every `F#` and `C#`, `"barlineRight": "final"` on measure `16`, omitted `transpose` and `timbre` on all 4 SATB parts).
   - Every pitched event MUST satisfy `builtinChoralPack` (`pkg/core/lint/rulepack.go`) with **strictly `0` diagnostics (`[]`)**:
     - Soprano: `MIDI 60..79` (`C4..G5`), no sustained `>= 3/4` at `MIDI >= 79`. Bar 12 lifts Beethoven's low `A3` (`MIDI 57`) to `D4(1/4) E4(1/4) A4(1/2)` (`MIDI 62 -> 64 -> 69`) over A-major dominant (`A:C#4`, `T:E3`, `B:A2`), resolving to `F#4` at Bar 13.
     - Alto: `MIDI 55..74` (`G3..D5`).
     - Tenor: `MIDI 48..67` (`C3..G4`, encoded at sounding octave under `treble-8vb`), no sustained `>= 3/4` at `MIDI >= 67`.
     - Bass: `MIDI 41..62` (`F2..D4`), tonic `D3` (`MIDI 50`) and roots in `F#2..E3` (`MIDI 42..52`).
     - Zero voice crossings (`S >= A >= T >= B` at every onset) and zero parallel fifths or octaves across all 6 voice pairs (`S-A`, `S-T`, `S-B`, `A-T`, `A-B`, `T-B`).
   - All 4 staves MUST carry matched expressive dynamics (`mf` Bar 1, `f` Bar 5, `mp` Bar 9, `cresc` Bars 11–12, `f` Bar 13), and all 4 parts MUST carry the 60-syllable public-domain secular English verse exercising `single`, `begin`, `middle`, and `end` syllabics (leaving the second slurred eighth note of Soprano Bars 10 and 11 lyric-less). Rehearsal-link encoding MUST stay strictly `< 4096` characters.
2. **Subpath-Safe Cache-Busted URL Resolution (`AC-3`):**
   - `DemoAssetUrl` MUST preserve relative subpath URLs (`./demos/ode-to-joy.jiwa.json`, never root-absolute `/demos/...`) so GitHub Pages subpath hosting works identically to root hosting.
   - A non-empty build hash other than `"dev"` appends `?v=<encodeURIComponent(hash)>` (or `&v=...` if `?` is already present); `"dev"`, `""`, or `undefined` omits `v`.
3. **Single-Flight Caching Without Error Poisoning (`AC-3`):**
   - Once an HTTP `200` (`res.ok`) response yields a non-empty trimmed body, `cachedJson` becomes immutable for the lifetime of the loader instance (`0` subsequent `fetch` calls).
   - Concurrent `load()` calls while `inFlight !== null` MUST return the exact same promise (`fetch` count === `1`).
   - Non-OK HTTP status, empty/whitespace response body, or network rejection MUST throw an `Error`, MUST NOT write `cachedJson`, and MUST clear `inFlight = null` in `finally` so the next `load()` retries cleanly.
4. **Strict Boot Precedence & Parallel Overlap (`AC-5`):**
   - Boot precedence is strictly ordered: `#s=` rehearsal hash > `?preset=` query > bare `/` direct demo.
   - On bare `/` (`!hasRehearsalHash && !initialPreset`), `demoLoader.load().catch(() => null)` MUST be invoked **before** awaiting `Promise.all([coreLife.init(), engraver.init()])` so the JSON download overlaps WASM/Verovio startup with zero unhandled rejection risk.
   - On `#s=` or `?preset=`, `demoLoader.load()` MUST NOT be called (`0` calls).
5. **Monotonic Epoch Fencing, Teardown Safety & Error Isolation (`AC-6`):**
   - Every score-replacing flow (`bare-demo` boot, `HydrateRehearsalLink`, `CreateEnsemblePreset`, `LoadDemo`, `PickAndLoadJson`, `PickAndImportMusicXml`, `CommitGhostFullScore`, `BootToEmpty`) advances `ScoreLoadEpochGuard`.
   - Every post-`await` continuation in `mount()` and `handleLoadDemo()` MUST bail immediately if `!this.loadEpoch.isCurrent(ticket)` (which checks `this.disposed || ticket !== this.current`).
   - Bare `/` boot fetch rejection or invalid JSON (`!res.ok`) MUST degrade silently to `BootToEmpty` (`errorBanner === null`). Explicit `LoadDemoRequested` stops active playback (`pbCtrl.stop()`) first and, on failure, dispatches `DispatchFailed` (`ErrInvalidScore`) while preserving the active score.
6. **Zero Legacy Production Bundle Leakage & Locked Domain Purity (`AC-4`, `AC-8`, `AC-10`):**
   - Production code (`web/src/` excluding tests) MUST contain zero imports of `demoAbideWithMe.json`, and `web/dist/assets/*` MUST contain zero chunks holding both `"Abide With Me"` and `"W. H. Monk"`.
   - `web/src/editor/adapters/demoAbideWithMe.json` MUST remain on disk untouched for legacy tests.
   - `web/src/editor/domain/ports.ts` (`15` `export interface` blocks, `<= 4` methods each), `web/src/editor/domain/editorSession.ts` (`482/500` LOC), `web/src/editor/domain/**`, `pkg/core/**`, and `docs/ontology.cue` MUST remain 100% untouched.

---

## 2. Essential Complexity (Pure Domain Core)

Because `web/src/editor/domain/**` and `pkg/core/**` are locked read-only by the PRD and Charter, all new essential complexity for this vertical slice consists of small, pure, zero-I/O value objects and guards co-located in the adapter modules (never importing browser globals inside their pure methods) plus the canonical score data invariants:

### 2.1 Pure Value Object: `DemoAssetUrl` (`web/src/editor/adapters/demoLoader.ts`)

Encapsulates subpath-safe cache-busted URL construction with **zero cross-domain imports** (preventing any `web_editor -> web_core_client` ontology violation):

```ts
export const DEFAULT_DEMO_ASSET_PATH = "./demos/ode-to-joy.jiwa.json";

export class DemoAssetUrl {
  private readonly basePath: string;
  private readonly hash: string | undefined;

  private constructor(basePath: string, hash: string | undefined) {
    this.basePath = basePath;
    this.hash = hash;
  }

  public static from(basePath: string = DEFAULT_DEMO_ASSET_PATH, hash?: string): DemoAssetUrl {
    const cleanBase = basePath.trim() || DEFAULT_DEMO_ASSET_PATH;
    const normalizedHash = hash?.trim();
    const validHash = normalizedHash && normalizedHash !== "dev" ? normalizedHash : undefined;
    return new DemoAssetUrl(cleanBase, validHash);
  }

  public isCacheBusted(): boolean {
    return this.hash !== undefined;
  }

  public toUrl(): string {
    if (!this.hash) return this.basePath;
    const sep = this.basePath.includes("?") ? "&" : "?";
    return `${this.basePath}${sep}v=${encodeURIComponent(this.hash)}`;
  }
}
```

- Top-level convenience function `resolveDemoAssetUrl(basePath?, hash?)` delegates directly to `DemoAssetUrl.from(basePath, resolvedHash).toUrl()`, where omitted `hash` reads `typeof __JIWA_DEMO_HASH__ === "string" ? __JIWA_DEMO_HASH__ : undefined`.
- Zero `fetch`, `window`, or `core-client` references; pure string semantics only.

### 2.2 Pure Monotonic Fence: `ScoreLoadEpochGuard` (`web/src/editor/adapters/editorShell.ts`)

Replaces raw ad-hoc integer mutation with a behavioral guard preventing stale async continuations from overwriting newer scores or mutating disposed shells:

```ts
class ScoreLoadEpochGuard {
  private epoch = 0;
  private disposed = false;

  public next(): number {
    this.epoch += 1;
    return this.epoch;
  }

  public invalidate(): void {
    this.epoch += 1;
  }

  public markDisposed(): void {
    this.disposed = true;
    this.epoch += 1;
  }

  public isCurrent(ticket: number): boolean {
    return !this.disposed && ticket === this.epoch;
  }
}
```

- Every score-replacing flow invokes `next()` (when async) or `invalidate()` (when sync).
- `dispose()` invokes `markDisposed()`, atomically invalidating every pending `mount()` or `handleLoadDemo()` continuation.

### 2.3 Pure D-Major Audition Value Object: `HeroAuditionCadence` (`web/src/editor/adapters/emptyPresetView.ts`)

Updates the existing immutable Value Object from Eb major to D major so the offline fallback audition matches *Ode to Joy* (`SATB · D Major`) while staying strictly inside SATB choral ranges:

| Role / Step | Previous (Eb Major) | Updated (D Major) | Choral Range Check |
| :--- | :--- | :--- | :---: |
| `voicePreview("soprano")` | `[67]` (`G4`) | `[66]` (`F#4`) | `60..79` OK |
| `voicePreview("alto")` | `[63]` (`Eb4`) | `[62]` (`D4`) | `55..74` OK |
| `voicePreview("tenor")` | `[58]` (`Bb3`) | `[57]` (`A3`) | `48..67` OK |
| `voicePreview("bass")` | `[51]` (`Eb3`) | `[50]` (`D3`) | `41..62` OK |
| Step 0 (`0ms`, I — D) | `[51, 58, 63, 67]` | `[50, 57, 62, 66]` | `D3-A3-D4-F#4` OK |
| Step 1 (`520ms`, V6 — A/C#) | `[50, 58, 65, 67]` | `[49, 57, 64, 67]` | `C#3-A3-E4-G4` OK |
| Step 2 (`1040ms`, vi — Bm) | `[48, 55, 63, 67]` | `[47, 54, 62, 66]` | `B2-F#3-D4-F#4` OK |
| Step 3 (`1560ms`, V — A) | `[46, 58, 62, 65]` | `[45, 57, 61, 64]` | `A2-A3-C#4-E4` OK |

### 2.4 Canonical 16-Bar D-Major SATB *Ode to Joy* Score Specification

| Measure(s) | Soprano Melody (`treble`, MIDI `60..79`) | Harmonic Function | Dynamics (All 4 Staves) | Secular Verse (15 syl / 4 bars = 60 syl total) |
| :--- | :--- | :--- | :---: | :--- |
| **Bars 1–4** | `F#4 F#4 G4 A4 \| A4 G4 F#4 E4 \| D4 D4 E4 F#4 \| F#4(3/8) E4(1/8) E4(1/2)` | `I -> V -> I -> V` (HC) | `mf` (Bar 1) | *Joy-ful, joy-ful, bright to-mor-row, / Ev-er-last-ing song of light!* |
| **Bars 5–8** | `F#4 F#4 G4 A4 \| A4 G4 F#4 E4 \| D4 D4 E4 F#4 \| E4(3/8) D4(1/8) D4(1/2)` | `I -> V -> I -> V-I` (PAC) | `f` (Bar 5) | *O-pen skies drive out all sor-row, / Day is dawn-ing, warm and bright!* |
| **Bars 9–12** | `E4 E4 F#4 D4 \| E4 F#4(1/8)~G4(1/8) F#4 D4 \| E4 F#4(1/8)~G4(1/8) F#4 E4 \| D4 E4 A4(1/2)` | `V -> I/V -> V7 -> V` (lifted `A4`) | `mp` (Bar 9), `cresc` (Bars 11–12) | *Sing to-geth-er, hearts u-nit-ing, / Lift your voi-ces, let them soar!* |
| **Bars 13–16** | `F#4 F#4 G4 A4 \| A4 G4 F#4 E4 \| D4 D4 E4 F#4 \| E4(3/8) D4(1/8) D4(1/2)` (`final`) | `I -> V -> I -> V-I` (PAC) | `f` (Bar 13) | *Mu-sic rings in har-mo-ny now, / Free and joy-ful ev-er-more!* |

- **Voice-leading discipline:** Keep Alto (`G3..D5`), Tenor (`C3..G4`, sounding under `treble-8vb`), and Bass (`F#2..E3`, tonic `D3`) moving predominantly in contrary or oblique motion against Soprano and each other. On Bars 10 and 11 slurred Soprano eighth-note melismas (`F#4-G4`), hold A/T/B steady (`1/4` notes) on beat 2 so zero hidden/direct parallel fifths or octaves arise and the second slurred Soprano eighth carries no lyric. On Bar 12 beat 3, land Soprano `A4` (`MIDI 69`), Alto `C#4` (`MIDI 61`), Tenor `E3` (`MIDI 52`), Bass `A2` (`MIDI 45`) — full A-major triad with `"soar!"`, zero crossings, and clean resolution to Bar 13 `D-F#-A-D`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All I/O, build tooling, browser fetch, and DOM wiring are isolated strictly to `web/vite.config.ts` and `web/src/editor/adapters/`:

### 3.1 Build-Time Hash Injection (`web/vite.config.ts`)

Add one line inside `define` using the existing `fileContentHash` helper:

```ts
__JIWA_DEMO_HASH__: JSON.stringify(fileContentHash("public/demos/ode-to-joy.jiwa.json")),
```

- Computes the 12-character lowercase SHA-256 hex prefix of `web/public/demos/ode-to-joy.jiwa.json` (or `"dev"` if absent).
- Automatically shared by Vite production builds (`vite build`) and Vitest (`vitest/config`).

### 3.2 Single-Flight Network Adapter: `CachedDemoLoader` (`web/src/editor/adapters/demoLoader.ts`)

Implements `DemoLoaderPort` (~60 LOC total file, zero external dependencies):

- **State:** `private cachedJson: string | null = null;` and `private inFlight: Promise<string> | null = null;`
- **`peekCached(): string | null`:** Returns `this.cachedJson` synchronously (`null` before first `200 OK`).
- **`load(): Promise<string>` (flat guard clauses, nesting `<= 2`):**
  1. If `this.cachedJson !== null`, return `Promise.resolve(this.cachedJson)`.
  2. If `this.inFlight !== null`, return `this.inFlight`.
  3. Resolve `fetchImpl = this.fetchImpl ?? globalThis.fetch`. If `typeof fetchImpl !== "function"`, return `Promise.reject(new Error("Fetch API is unavailable for loading the demo score."))`.
  4. Assign `this.inFlight = this.fetchAndCache(fetchImpl)` where `fetchAndCache` awaits `fetchImpl(this.url)`, checks `if (!res.ok) throw new Error(\`Failed to load demo score (HTTP ${res.status}).\`)`, awaits `res.text()`, checks `if (text.trim().length === 0) throw new Error("Demo score payload was empty.")`, assigns `this.cachedJson = text`, and returns `text`.
  5. Clear `this.inFlight = null` unconditionally inside `finally` so failed/offline loads never poison retries.

### 3.3 Shell Boot & Async `LoadDemo` Coordination (`web/src/editor/adapters/editorShell.ts`)

- **Remove legacy static import:** Delete `import demoAbideWithMe from "./demoAbideWithMe.json";`. Keep `web/src/editor/adapters/demoAbideWithMe.json` on disk untouched.
- **Dependency injection:** Add optional `readonly demoLoader?: DemoLoaderPort;` to `EditorShellDeps`, defaulting to `createDemoLoader()` in the constructor.
- **Parallel bare `/` boot in `mount()`:**
  1. After `await import("./onCanvasTokenView")`, bail early if `this.disposed`.
  2. Compute `hash = this.config.initialHash ?? (typeof window !== "undefined" ? window.location.hash : "")` and `isBareBoot = !(hash && hash.startsWith("#s=")) && !this.config.initialPreset`.
  3. If `isBareBoot`, immediately start `const demoPromise = this.demoLoader.load().catch(() => null);` **before** `await Promise.all([this.deps.coreLife.init(), this.deps.engraver.init()])`.
  4. After `Promise.all`, bail early if `this.disposed`.
  5. Hydrate `coreRulePacks` and `timbreStorage`.
  6. Branch by precedence:
     - `#s=` -> `this.dispatch({ type: "BootWithHash", hash })`
     - `?preset=` -> `this.dispatch({ type: "SelectPreset", preset: this.config.initialPreset })`
     - bare `/` -> `await this.bootBareWithDemo(demoPromise)`
  7. After boot completes (guarding `if (this.disposed) return;`), hydrate initial `barReview` items if present.
- **Helper `bootBareWithDemo(demoPromise: Promise<string | null> | null)` (`<= 25` LOC, flat guards):**
  1. Capture `const ticket = this.loadEpoch.next();`.
  2. `const demoJson = demoPromise ? await demoPromise : null;`.
  3. `if (!this.loadEpoch.isCurrent(ticket)) return;`.
  4. If `!demoJson || demoJson.trim().length === 0`, dispatch `{ type: "BootToEmpty" }` and return.
  5. Call `this.recordCoreCall(); const res = this.deps.corePersist.loadJson(demoJson);`.
  6. If `!res.ok`, dispatch `{ type: "BootToEmpty" }` and return (zero error banner on boot).
  7. Call `this.handleCoreResult("load", res); this.ui.focusCanvas();`.
- **Effect `LoadDemo` & helper `handleLoadDemo(ticket: number)`:**
  - In `runEffects`:
    - Call `this.loadEpoch.invalidate()` at the start of `HydrateRehearsalLink`, `CreateEnsemblePreset`, `PickAndLoadJson`, `PickAndImportMusicXml`, `CommitGhostFullScore` (and in `dispatch()` when `action.type === "BootToEmpty"`).
    - In `case "LoadDemo"`:
      1. `this.teardownGhostDiffAudio();`
      2. `this.deps.pbCtrl.stop();`
      3. `const ticket = this.loadEpoch.next();`
      4. `const cached = this.demoLoader.peekCached?.();`
      5. If `cached && cached.trim().length > 0`, apply synchronously: `this.recordCoreCall(); this.handleCoreResult("load", this.deps.corePersist.loadJson(cached));` and break.
      6. Otherwise `void this.handleLoadDemo(ticket);`.
  - In `handleLoadDemo(ticket: number)` (`<= 25` LOC, flat guards):
    1. Inside `try`: `const json = await this.demoLoader.load();`, `if (!this.loadEpoch.isCurrent(ticket)) return;`, `this.recordCoreCall();`, `this.handleCoreResult("load", this.deps.corePersist.loadJson(json));`.
    2. Inside `catch (err: unknown)`: `if (!this.loadEpoch.isCurrent(ticket)) return;`, derive `message = err instanceof Error && err.message ? err.message : "Failed to load demo score.";`, and dispatch `{ type: "DispatchFailed", error: { code: "ErrInvalidScore", message } }` (preserving the active score intact).
- **Teardown (`dispose()`):** Call `this.loadEpoch.markDisposed();` alongside `this.disposed = true;`.

### 3.4 UI Copy Adapters (`chromeHeaderView.ts`, `commandPaletteView.ts`, `emptyPresetView.ts`)

| Adapter File | Exact Frozen Change | Preserved Invariants |
| :--- | :--- | :--- |
| `chromeHeaderView.ts` | `"Load Demo: Abide With Me"` -> `"Load Demo: Ode to Joy"` | Strictly `<= 6` header control groups; all New Score presets and import items remain 1 click away |
| `commandPaletteView.ts` | `"Load Demo: Abide With Me (SATB)"` -> `"Load Demo: Ode to Joy (SATB)"` | Remains in `"score-file"` category; 6 palette headings intact |
| `emptyPresetView.ts` | CTA `hero-open-score-btn`: `"Ode to Joy (Demo)"`; preview title: `"Ode to Joy"`; preview meta: `"SATB · D Major"`; `HeroAuditionCadence` pitches -> D major | `.jiwa-empty-picker` class, `hero-screen` testid, 1-arg constructor compatibility, contiguous secondary preset order intact |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Segregated Consumer-Owned Port (`ISP <= 4`, `DIP`)

Owned by `web/src/editor/adapters/demoLoader.ts` so `web/src/editor/domain/ports.ts` remains locked at strictly `15` `export interface` blocks (`<= 4` methods each):

```ts
export interface DemoLoaderPort {
  load(): Promise<string>;
  peekCached?(): string | null;
}

export interface DemoLoaderConfig {
  readonly url?: string;
  readonly hash?: string;
  readonly fetchImpl?: typeof fetch;
}

export function resolveDemoAssetUrl(basePath?: string, hash?: string): string;
export function createDemoLoader(config?: DemoLoaderConfig): DemoLoaderPort;
```

- **ISP Compliance:** `DemoLoaderPort` has `2` methods (`1` required + `1` optional), strictly `<= 4`.
- **DIP Compliance:** `EditorShell` depends solely on `DemoLoaderPort` via optional `EditorShellDeps.demoLoader?: DemoLoaderPort` — never directly on `fetch` or Vite globals — enabling deterministic Vitest injection without global monkey-patching.
- **LSP Compliance:** Any fake or production `DemoLoaderPort` satisfies the exact contract: `load()` resolves a non-empty JSON string or rejects with an `Error`; `peekCached?.()` returns the exact last successfully loaded JSON string or `null`.
- **SRP Compliance:** `DemoAssetUrl` owns URL/query formatting; `CachedDemoLoader` owns single-flight fetch/cache; `ScoreLoadEpochGuard` owns stale-continuation fencing; `EditorShell` coordinates lifecycle and port wiring.

### 4.2 External Asset & Test Harness Schemas

- **Public Asset Path:** `web/public/demos/ode-to-joy.jiwa.json` -> served by Vite as `./demos/ode-to-joy.jiwa.json?v=<12-hex>` and copied verbatim to `web/dist/demos/ode-to-joy.jiwa.json`.
- **Score JSON Schema (`schemaVersion: "2.0"`):** Standard `pkg/core/score.Score` JSON DTO (`schemaVersion`, `nextId`, `metadata`, `measureMap[16]`, `parts[4]`, `spans[22]`), validated deterministically by `go run ./cmd/jiwa-cli validate` and `go run ./cmd/jiwa-cli lint --pack choral`.
- **Test Harness (`editorShell.test.ts`):** `createShell(opts)` accepts optional `demoLoader?: DemoLoaderPort`, defaulting to a deterministic in-memory fake loader backed by `web/public/demos/ode-to-joy.jiwa.json` (read via `node:fs` once in the test file) so all existing tests stay network-free while new tests inject deferred/failing `DemoLoaderPort` fakes.

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Domain Enforcement in `web-secular-demo-and-direct-boot` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm or Go packages; `demoLoader.ts` uses native `fetch` and `encodeURIComponent` only |
| **III–IV. Config & Backing Services** | Zero external CDNs or remote APIs; demo asset is a same-origin static resource (`./demos/...`) |
| **V. Build, Release, Run** | `__JIWA_DEMO_HASH__` binds each build artifact to the exact SHA-256 of `ode-to-joy.jiwa.json` (`?v=<12-hex>`) |
| **VI. Stateless Processes** | `pkg/core/**` and `web/src/editor/domain/**` stay pure and stateless; cache lives strictly inside the adapter instance |
| **IX. Disposability** | `ScoreLoadEpochGuard.markDisposed()` ensures mid-boot or mid-fetch `dispose()` exits cleanly with zero zombie mutations or unhandled rejections |
| **X. Dev/Prod Parity** | Vitest inherits `web/vite.config.ts` `define.__JIWA_DEMO_HASH__`, exercising identical URL resolution in test and production |
| **XI. Deterministic Agent/Test Contracts** | Stable `data-testid` selectors (`hero-open-score-btn`, `hero-preview-card`), typed `ErrInvalidScore` errors, and reproducible `jiwa-cli` / Vitest / oracle exit codes |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new type in this domain encapsulates real behavioral invariants — zero anemic `0`-method structs:

1. **Value Object — `DemoAssetUrl` (`web/src/editor/adapters/demoLoader.ts`):** Immutable value object encapsulating relative subpath normalization, `"dev"`/`undefined` hash stripping, query delimiter selection (`?` vs. `&`), and `isCacheBusted()` / `toUrl()` behavior. Prevents URL-construction drift and eliminates any forbidden import from `web_core_client`.
2. **Value Object — `HeroAuditionCadence` (`web/src/editor/adapters/emptyPresetView.ts`):** Immutable musical value object encapsulating D-major SATB voice preview pitches (`voicePreview(role)`), timed chord progression (`steps()`), and total duration (`totalDurationMs()`) aligned with *Ode to Joy*.
3. **Behavioral Guard / Coordinator — `ScoreLoadEpochGuard` (`web/src/editor/adapters/editorShell.ts`):** Stateful monotonic ticket fence (`next()`, `invalidate()`, `markDisposed()`, `isCurrent(ticket)`) that centralizes stale-async and post-dispose protection across `mount()` and all score-replacing flows without bloating `EditorShell` with scattered boolean/counter checks.
4. **Consumer-Owned Port + Factory — `DemoLoaderPort` & `createDemoLoader` (`web/src/editor/adapters/demoLoader.ts`):** Narrow `2`-method port (`load()`, `peekCached?()`) backed by `CachedDemoLoader`, encapsulating single-flight deduplication, response boundary validation, and unpoisoned error retry behind a clean factory seam injected via `EditorShellDeps`.
5. **Existing Aggregate Root Preserved — `EditorSession` (`web/src/editor/domain/editorSession.ts`):** All UI state transitions (`BootToEmpty`, `BootWithHash`, `SelectPreset`, `LoadDemoRequested`, `DispatchSucceeded`, `DispatchFailed`) continue to flow exclusively through `EditorSession.applyAction(...)`; adapters never mutate session snapshot fields directly.
