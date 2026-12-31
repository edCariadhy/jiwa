# 02b. Epic PRD — `secular-ode-to-joy-demo-and-direct-boot`

> **Epic:** `secular-ode-to-joy-demo-and-direct-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 1 of 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`, human charter approved)  
> **Classification:** `dev_needed: true`, `fe_needed: false` (sidecar workflow flag; complete UI label, fallback hero, and direct-boot specifications are frozen inline below), `state_diagram_needed: false` (replaces synchronous demo loading with a parallel async fetch and fallback to existing `BootToEmpty`, introducing no new lifecycle states)  
> **Planned Bounded Domain:** `web-secular-demo-and-direct-boot` (single cohesive web slice)  
> **Research Council Roster:** Product Manager, Software Architect, Choral Musicologist & Arranger, Frontend Boot & Performance Architect, QA Verification Engineer

---

## In Three Sentences

Opening Jiwa today lands every visitor on an empty preset picker with a fake one-bar preview while embedding a fifty-three-kilobyte religious hymn inside the startup script. This epic replaces that default demo with a validated sixteen-bar secular four-part arrangement of Beethoven's *Ode to Joy*, served with a content hash and fetched while the engine boots. Visitors land directly on a playable engraved score, while offline visits fall back cleanly to the preset picker.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance the fast-boot oracle from `2/7` to `3/7` (`42.86%`) |
| **Demo Score Asset** | 16-bar D-major SATB *Ode to Joy*, `4/4`, `120 BPM`, `0` choral lint warnings |
| **Delivery & Caching** | External `./demos/ode-to-joy.jiwa.json?v=<hash>` with single-flight memory cache |
| **Direct Boot Flow** | Bare `/` fetches demo in parallel with WASM and Verovio, fallback to empty picker |
| **Architecture Guardrails** | Zero edits to `pkg/core`, `editorSession.ts`, or `ports.ts` (`15` interfaces locked) |
| **Out of Scope** | Lazy chunk splitting (Epic 2), WASM cache worker (Epic 3), dual-viewport E2E (Epic 4) |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Three concrete gaps block the fast-boot and secular-demo goal on every bare visit to Jiwa:

1. **Statically inlined religious demo:** The editor shell statically imports `demoAbideWithMe.json` (`53 KB` on disk, `14.9 KB` minified inside `index-*.js`). Every visitor downloads and parses that hymn even when opening a shared rehearsal link or blank preset.
2. **One-bar landing barrier on bare `/`:** Mounting the shell without a rehearsal hash or preset query always dispatches `BootToEmpty`. First-time visitors see a static one-bar preview card instead of a real playable score.
3. **No cache-busted async demo loader:** Unlike the core WebAssembly binaries, the demo score has no build-time content hash define or async fetch adapter. Without a hashed URL, Epic 3 cannot safely cache the demo alongside the engine.

### Concrete Worked Example (First Visit vs. Offline Fallback)

1. **Open the home page:** Choir director Maya opens `/` on desktop or mobile with no rehearsal hash and no preset query parameter.
2. **Overlap engine boot and demo download:** The editor shell starts core initialization, engraver initialization, and the cache-busted demo fetch at the exact same time (`./demos/ode-to-joy.jiwa.json?v=<12-hex>`).
3. **Land directly on a playable score:** As soon as all three resolve, Jiwa loads the 16-bar D-major *Ode to Joy* SATB score, focuses the canvas, and renders roughly `242` clickable SVG notes onto `.jiwa-sheet` ready for instant `Space` playback.
4. **Reload the demo with zero network traffic:** Maya opens the `jiwa ▾` menu, tries `New: Single Melody`, and later picks **Load Demo: Ode to Joy** or opens `Cmd+K`. The cached JSON string loads synchronously with zero second HTTP request.
5. **Degrade safely when offline:** On a cold offline visit where the demo fetch fails, the shell catches the error silently and dispatches `BootToEmpty`. Maya still sees the offline preset picker with **Ode to Joy (Demo)** and blank ensemble presets intact.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 1 Value Delivered |
| :--- | :--- | :--- | :--- |
| **First-Time Visitor (Maya)** | Desktop or mobile browser | Hear and explore a real choral score immediately | Instant 16-bar secular SATB score on `/` |
| **Choir Arranger (Budi)** | Desktop browser, offline | Start a blank score or import MusicXML quickly | Presets and file import stay one click away |
| **Rehearsing Singer (Rafi)** | Mobile browser via `#s=` link | Open shared rehearsal links without wasted bytes | Shared links skip demo fetch and inlined hymn |

### North-Star Measurable Exit Criteria

1. **Zero-Lint Secular Demo Asset:** `web/public/demos/ode-to-joy.jiwa.json` passes `jiwa-cli validate`, emits `0` diagnostics on `jiwa-cli lint --pack choral`, and encodes cleanly under the `4096`-character rehearsal-link ceiling.
2. **Zero Static Demo Leakage:** Production builds contain zero *Abide With Me* or *W. H. Monk* bytes in `web/dist/assets/`, while preserving `demoAbideWithMe.json` on disk for legacy test fixtures.
3. **Clean Verification & Oracle Progress (`3/7`):** TypeScript typecheck, Vitest unit suites (including new `demoLoader.test.ts` and updated shell/chrome tests), production Vite build, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` Checks 1, 2, and 5 all pass cleanly.

---

## 2. Research Council Decisions (Resolving All 9 Empirical Traps)

Every decision below comes from a direct code audit of the Go core schema, choral rule pack, Vite configuration, editor shell, domain purity gates, and unit test suite. Zero Go core or domain-layer edits are required.

### Decision 1: Canonical 16-Bar D-Major SATB Schema (`ode-to-joy.jiwa.json`)

- **Score metadata and timing:** Author `web/public/demos/ode-to-joy.jiwa.json` using schema version `"2.0"`, title `"Ode to Joy"`, composer `"Ludwig van Beethoven"`, D major (`fifths: 2`, `mode: "major"`), `4/4` time, and `120 BPM` quarter-note tempo (exact `32.000s` total duration for deterministic playback checks). Mark measure `16` with `"barlineRight": "final"`.
- **Canonical four-part SATB layout:** Emit four parts matching the standard choir template: Soprano (`treble`), Alto (`treble`), Tenor (`treble-8vb`), and Bass (`bass`). Omit `transpose` (concert pitch; zero-struct transpose fails engraving validation) and omit `timbre` so all four parts inherit default `"choir-aah"`.
- **Strict node ID and sounding-pitch invariants:** Every identifier must match `^[a-z]+_[1-9][0-9]*$` with strictly monotonic suffixes below `nextId` and exact span prefixes (`dyn_`, `hp_`, `sl_`, `t_`). Every `Fraction` must be reduced (`1/4`, `3/8`, `1/8`, `1/2`), every bar must sum to `1/1`, and every note must carry explicit sounding `alter` (`+1` on `F#` and `C#`).

### Decision 2: Resolving the Two D-Major Choral Linter Traps (`0` Diagnostics)

- **Trap 1 — Soprano Bar 12 low `A3` violation:** The choral rule pack enforces soprano range `60..79` (`C4..G5`). Beethoven's literal Bar 12 beat-three `A3` (`MIDI 57`) triggers `TESSITURA_LOW`. Resolve this musically by lifting Bar 12 Soprano to `D4(1/4) E4(1/4) A4(1/2)` (`MIDI 62 -> 64 -> 69`) over an A-major dominant chord (`A:C#4`, `T:E3`, `B:A2`), stepping down cleanly to `F#4` at Bar 13.
- **Trap 2 — Bass low `D2`/`E2` and Tenor sounding octave:** Bass range is `41..62` (`F2..D4`), so keep the bass tonic at `D3` (`MIDI 50`) and use legal roots `F#2` through `E3` (`MIDI 42..52`). Encode Tenor at sounding octaves `3..4` (`MIDI 48..67`), never written octave-up.
- **Zero voice crossings and zero parallel fifths or octaves:** Use contrary or oblique motion across all six voice pairs at every onset boundary. On the dotted-quarter plus eighth cadences (Bars 4, 8, and 16) and the slurred eighth-note melismas in Bars 10 and 11, hold inner or lower voices oblique where needed so `jiwa-cli lint --pack choral` returns strictly `[]`.

### Decision 3: Public-Domain Secular Lyrics, Per-Staff Dynamics & Link Budget

- **Original secular English verse across all four parts:** Attach a 60-syllable, 100% public-domain secular joyful text in Schiller's 8-7-8-7 trochaic meter to verse `1` of Soprano, Alto, Tenor, and Bass. Exercise all four syllabic kinds (`single`, `begin`, `middle`, `end`), placing `"soar!"` on the Bar 12 `A4` arrival and leaving the second slurred eighth note of Bars 10 and 11 lyric-less on Soprano.
- **Per-staff expressive dynamics for real playback contrast:** Both MEI engraving and playback read dynamics per staff. Emit matching `SpanDynamic` and `SpanHairpin` spans across all four staves (`mf` Bar 1, `f` Bar 5, `mp` Bar 9, `cresc` Bars 11–12, `f` Bar 13) so Alto, Tenor, and Bass shape expressively instead of playing flat at default velocity.
- **Deterministic Verovio and link-length gate:** Sixteen homophonic SATB bars yield roughly `242` pitched notes (well above the `>= 60` note E2E threshold). Verify with `jiwa-cli encode-link` that the encoded rehearsal hash stays strictly below the `4096`-character ceiling.

### Decision 4: Cache-Busted `__JIWA_DEMO_HASH__` & `demoLoader.ts` Adapter

- **Build-time SHA-256 hash define:** Add `__JIWA_DEMO_HASH__: JSON.stringify(fileContentHash("public/demos/ode-to-joy.jiwa.json"))` to `web/vite.config.ts`, mirroring `__JIWA_WASM_HASH__`. Because Vitest loads `vite.config.ts`, unit tests receive the real 12-character hex hash automatically.
- **Relative subpath URL with safe fallback:** Create `web/src/editor/adapters/demoLoader.ts` exporting `DemoLoaderPort`, `resolveDemoAssetUrl`, and `createDemoLoader`. Reuse `appendVersionQuery` from `wasmLoader.ts` with a `typeof __JIWA_DEMO_HASH__ === "string"` guard so production resolves `./demos/ode-to-joy.jiwa.json?v=<12-hex>` (safe on GitHub Pages subpaths) and strips `"dev"` or `undefined`.
- **Single-flight caching without error poisoning:** Cache the raw JSON string in memory only after a successful non-empty HTTP `200` response, and deduplicate concurrent calls via a shared in-flight promise. Always clear the in-flight slot in `finally` on HTTP non-OK or network rejection so subsequent retries hit the network cleanly.

### Decision 5: Parallel Bare `/` Boot Without Domain or `ports.ts` Churn

- **Zero domain-layer or ISP-gate edits:** Keep `web/src/editor/domain/ports.ts` untouched at strictly `15` `export interface` blocks (`<= 4` methods each) and keep `editorSession.ts` (`482/500` LOC) untouched. Accept an optional `demoLoader?: DemoLoaderPort` on `EditorShellDeps` in `editorShell.ts`, defaulting to `createDemoLoader()`.
- **Strict boot precedence with parallel overlap:** Keep boot precedence strictly `#s=` rehearsal hash first, `?preset=` query second, and bare `/` direct demo third. When neither hash nor preset is present, launch `demoLoader.load().catch(() => null)` before `Promise.all` so the JSON download overlaps `coreLife.init()` and `engraver.init()` without ever rejecting the promise group.
- **Zero hero flash and clean offline fallback:** `EmptyPresetView` already stays hidden during `"Booting"`. When `demoJson` resolves and `corePersist.loadJson(demoJson)` succeeds, apply `handleCoreResult("load", res)` (landing cleanly in `Navigate` with synced rehearsal controls) and call `this.ui.focusCanvas()` so `Space` playback works immediately. On null fetch or invalid JSON, fall back silently to `BootToEmpty`.

### Decision 6: Async `LoadDemo` Race Guards, Teardown Safety & Playback Stop

- **Epoch guard against stale overwrites:** Add a monotonic `scoreLoadEpoch` counter on `EditorShell`, incremented on every score-replacing flow (`HydrateRehearsalLink`, `CreateEnsemblePreset`, `LoadDemo`, `PickAndLoadJson`, `PickAndImportMusicXml`, `BootToEmpty`). After any `await` in `mount()` or `handleLoadDemo()`, bail immediately if `this.disposed` is true or the epoch no longer matches.
- **Warm-cache sync fast path and playback hygiene:** Before applying `LoadDemo`, stop active playback via `pbCtrl.stop()` (matching `PickAndLoadJson`) so loading a new score never leaves transport stuck in `"Playing"`. If the demo loader exposes a warm synchronous value or resolves on microtask, handle both cleanly without duplicate renders.
- **Distinct failure UX for boot vs. user click:** Bare-boot fetch failures fall back silently to `BootToEmpty` with zero error banner or console noise. Explicit `LoadDemoRequested` failures dispatch `DispatchFailed` (`ErrInvalidScore`) and preserve the currently loaded score intact.

### Decision 7: Stripping Static Production Import Without Breaking Fixtures

- **Remove only the production importer:** Delete `import demoAbideWithMe from "./demoAbideWithMe.json"` from `web/src/editor/adapters/editorShell.ts`. This removes `14,867 B` raw (`2,167 B` gzip) of statically inlined JSON from `web/dist/assets/index-*.js` and eliminates synchronous `JSON.stringify` serialization on every demo load.
- **Keep legacy fixture file on disk:** Do not delete `web/src/editor/adapters/demoAbideWithMe.json` in this epic. Six existing Go and TypeScript test suites (including `wasmMcpClient.test.ts`) and three historical goal oracle scripts still read it as a test fixture.

### Decision 8: Consistent *Ode to Joy* UI Copy & One-Click Creation

- **Update all three adapter views:**
  - `chromeHeaderView.ts`: rename the File menu item to `"Load Demo: Ode to Joy"`.
  - `commandPaletteView.ts`: rename the palette entry to `"Load Demo: Ode to Joy (SATB)"`.
  - `emptyPresetView.ts`: rename the fallback CTA to `"Ode to Joy (Demo)"`, update the preview card title to `"Ode to Joy"`, update the metadata subtitle to `"SATB · D Major"`, and align the hero audition cadence pitches to D major.
- **Preserve one-click creation and import:** Keep all blank ensemble presets (`New: SATB Choir`, `New: Single Melody`, etc.) and `.jiwa.json`/`.musicxml`/`.mxl` import actions one click away inside the top `jiwa ▾` menu and `Cmd+K` Command Palette.

### Decision 9: Surgical Unit-Test Scope & Epic 1 Oracle Progress (`3/7`)

- **Minimal unit-test updates plus dedicated loader suite:** Add `web/src/editor/adapters/__tests__/demoLoader.test.ts` covering URL hashing, caching, single-flight deduplication, and non-poisoned error retries. Update `editorShell.test.ts` (Tests 2 and 11 for async demo load plus new parallel-boot, fallback, and `disposed` tests) and `chromeViews.test.ts` (Test 10 plus header, palette, and empty-view label assertions). Keep `fakes.ts` `makeSatbScore()` untouched to avoid churn in stem-export filename tests.
- **Clear epic boundary on E2E specs:** Sixteen legacy E2E specs expect `EmptyPresetView` or `"Abide With Me"` on bare `/`. Per Charter and Destination Document, E2E suite reconciliation and the new `fast-boot-and-secular-demo.spec.ts` belong to Epic 4; Epic 1 does not modify `web/e2e/`.
- **Expected oracle score after Epic 1:** `./scripts/goal-fast-boot-secular-demo-oracle.sh` rises from `2/7` (`28.57%`) to **`3/7` (`42.86%`)** (Checks 1, 2, and 5 passing; Checks 3, 4, 6, and 7 owned by Epics 2–4).

---

## 3. Frozen Asset, Module & UI Contracts

### Demo Loader Module (`web/src/editor/adapters/demoLoader.ts`)

| Symbol | Kind | Contract Summary |
| :--- | :--- | :--- |
| `DemoLoaderPort` | Interface | `{ load(): Promise<string> }` minimal async text loader |
| `resolveDemoAssetUrl` | Function | Returns `./demos/ode-to-joy.jiwa.json?v=<hash>` or bare path on dev |
| `createDemoLoader` | Factory | Single-flight `fetch`, memory cache on 200 OK, no error caching |

### Build Defines & Shell Injection

| Symbol | File | Contract Summary |
| :--- | :--- | :--- |
| `__JIWA_DEMO_HASH__` | `web/vite.config.ts` | 12-char SHA-256 hex of `public/demos/ode-to-joy.jiwa.json` |
| `EditorShellDeps.demoLoader` | `web/src/editor/adapters/editorShell.ts` | Optional `DemoLoaderPort`; defaults to `createDemoLoader()` |

### UI Demo Labels (`web/src/editor/adapters/`)

| View File | Selector / Surface | Frozen *Ode to Joy* Copy |
| :--- | :--- | :--- |
| `chromeHeaderView.ts` | Top `jiwa ▾` File menu | `"Load Demo: Ode to Joy"` |
| `commandPaletteView.ts` | `Cmd+K` Score & File section | `"Load Demo: Ode to Joy (SATB)"` |
| `emptyPresetView.ts` | `hero-open-score-btn` CTA | `"Ode to Joy (Demo)"` |
| `emptyPresetView.ts` | Fallback preview card header | Title `"Ode to Joy"`, meta `"SATB · D Major"` |

---

## 4. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `web-secular-demo-and-direct-boot` | Author validated, zero-lint 16-bar secular D-major SATB *Ode to Joy* asset |
| **US-2** | **P0** | `web-secular-demo-and-direct-boot` | Serve *Ode to Joy* via content-hashed URL with single-flight cached loader |
| **US-3** | **P0** | `web-secular-demo-and-direct-boot` | Auto-load *Ode to Joy* on bare `/` in parallel with WASM and Verovio boot |
| **US-4** | **P0** | `web-secular-demo-and-direct-boot` | Update menu, palette, and fallback hero labels to *Ode to Joy* |
| **US-5** | **P0** | `web-secular-demo-and-direct-boot` | Verify loader caching, parallel boot, fallback, build hygiene, and `3/7` oracle |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass or fail and governs `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Validated 16-Bar Secular SATB Asset):** `web/public/demos/ode-to-joy.jiwa.json` exists with `schemaVersion: "2.0"`, `metadata.title: "Ode to Joy"`, `metadata.composer: "Ludwig van Beethoven"`, D major (`fifths: 2`), `4/4` time, `120 BPM`, `16` complete measures, `4` canonical SATB parts, per-staff expressive dynamics across all four staves, and secular English lyrics across all four parts. `go run ./cmd/jiwa-cli validate web/public/demos/ode-to-joy.jiwa.json` exits `0`.
- **AC-2 (US-1 — Zero-Diagnostic Choral Lint & Link Ceiling):** `go run ./cmd/jiwa-cli lint --pack choral web/public/demos/ode-to-joy.jiwa.json` prints `[]` (`0` diagnostics) with exit `0`, and `go run ./cmd/jiwa-cli encode-link web/public/demos/ode-to-joy.jiwa.json` produces a valid rehearsal hash strictly shorter than `4096` characters.
- **AC-3 (US-2 — Vite Content-Hash Define & Cache-Busted Loader):** `web/vite.config.ts` defines `__JIWA_DEMO_HASH__` via `fileContentHash("public/demos/ode-to-joy.jiwa.json")`. `web/src/editor/adapters/demoLoader.ts` builds `./demos/ode-to-joy.jiwa.json?v=<12-hex>` (omitting `?v=` for `"dev"` or `undefined`), caches the JSON string in memory after first `200 OK`, deduplicates concurrent in-flight requests, throws cleanly on non-OK or empty responses, and never caches failed fetches.
- **AC-4 (US-2 — Zero Inlined Legacy Demo in Production Bundle):** `web/src/editor/adapters/editorShell.ts` contains zero import of `demoAbideWithMe.json`, `npm --prefix web run build` succeeds, and no file under `web/dist/assets/` contains `"Abide With Me"` together with `"W. H. Monk"`. `web/src/editor/adapters/demoAbideWithMe.json` remains on disk so existing test fixtures stay green.
- **AC-5 (US-3 — Parallel Direct Auto-Load on Bare `/`):** On bare `/` (neither `#s=` hash nor `?preset=` query), `EditorShell.mount()` starts `demoLoader.load()` before awaiting `Promise.all([coreLife.init(), engraver.init()])`, loads the fetched score via `corePersist.loadJson(json)`, lands in `Navigate` with focused canvas and `EmptyPresetView` hidden, and skips demo fetching whenever `#s=` or `?preset=` is present.
- **AC-6 (US-3 — Graceful Offline Fallback & Async Safety):** When `demoLoader.load()` rejects or returns invalid JSON on bare `/`, `EditorShell.mount()` degrades silently to `BootToEmpty` (`EmptyPresetPicker`) with zero uncaught rejections. `EditorShell` guards async `mount()` and `LoadDemo` continuations with `this.disposed` and `scoreLoadEpoch`, stops active playback before `LoadDemo`, and preserves the active score with `DispatchFailed` if an explicit `LoadDemoRequested` fetch fails.
- **AC-7 (US-4 — Updated UI Labels & One-Click Creation):** `ChromeHeaderView` shows `"Load Demo: Ode to Joy"`, `CommandPaletteView` shows `"Load Demo: Ode to Joy (SATB)"`, and `EmptyPresetView` shows `"Ode to Joy (Demo)"`, preview title `"Ode to Joy"`, and metadata `"SATB · D Major"` with zero `"Abide With Me"` strings in production UI views. Blank New Score presets and file import remain one click away in the top menu and Command Palette.
- **AC-8 (US-5 — Locked Domain Purity & ISP Contracts):** `web/src/editor/domain/ports.ts` remains untouched at strictly `15` `export interface` blocks (`<= 4` methods each), `web/src/editor/domain/editorSession.ts` stays untouched (`<= 500` LOC), and both `valueObjects.test.ts` and `domainPurity.test.ts` pass cleanly.
- **AC-9 (US-5 — Comprehensive Unit Test Coverage):** `demoLoader.test.ts` tests hashed URL construction, in-memory caching, concurrent deduplication, HTTP error handling, and unpoisoned retry. `editorShell.test.ts` tests parallel bare-`/` boot, fetch-failure fallback, async `LoadDemo` failure preservation, and `this.disposed` safety. `chromeViews.test.ts` asserts updated *Ode to Joy* labels across all three views. `npm --prefix web run typecheck` and `npm --prefix web run test` both exit `0`.
- **AC-10 (Goal Progress & Charter Proof Gate):** `go test -race -count=1 ./pkg/core/...` passes, `./scripts/goal-fast-boot-secular-demo-oracle.sh` passes Checks 1, 2, and 5 (`3/7`, `BIZWF_ORACLE_METRIC=42.86`, including `check:secular-ode-to-joy-demo-asset`), and every modified tracked file stays strictly inside Charter Allowed Paths with zero edits to Forbidden or Protected Paths.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership (Single Cohesive Web Slice)

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`web-secular-demo-and-direct-boot`** | `web/public/demos/ode-to-joy.jiwa.json`, `web/vite.config.ts`, `web/src/editor/adapters/{demoLoader,editorShell,chromeHeaderView,commandPaletteView,emptyPresetView}.ts`, `web/src/editor/**/__tests__/**` | Validated 16-bar *Ode to Joy* JSON, `__JIWA_DEMO_HASH__`, `demoLoader.ts`, parallel direct boot, UI labels, unit tests |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | Fast-boot oracle progress | `3/7` (`42.86%`) | Checks 1, 2, 5 green; zero core regression |
| **Choral Lint** | `jiwa-cli lint --pack choral` | `0` diagnostics | Strict `[]` output |
| **Entry Bundle** | Static `demoAbideWithMe` bytes | `0 B` inlined | Zero `"Abide With Me"` + `"W. H. Monk"` in `dist/assets` |
| **Purity & ISP** | `ports.ts` & `editorSession.ts` | `15` interfaces, `482` LOC | `15` interfaces (`<= 4` methods), `<= 500` LOC |
| **Offline Safety** | Bare `/` offline fetch error | Silent `BootToEmpty` | Zero unhandled rejections or external CDN URLs |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Author `demoLoader.ts` in ~`55` lines of zero-dependency TypeScript using native `fetch` and `appendVersionQuery` from `wasmLoader.ts`. Avoid external HTTP or caching libraries to keep the entry bundle lean ahead of Epic 2's `<= 160 KB` budget.
- **Pure Core Isolation (12-Factor):** Keep all network fetching, caching, and browser lifecycle guards strictly inside `web/src/editor/adapters/`. Zero network logic enters `web/src/editor/domain/` or `pkg/core/`, and zero external CDN URLs appear anywhere in HTML, CSS, or TypeScript.

### Explicit Out-of-Scope Guardrails

- **Deferred to Epics 2–4:** Dynamic-`import()` code-splitting and `<= 160 KB` raw entry bundle budget (Epic 2), Service Worker / Cache API WASM repeat-visit cache and progressive loading indicator (Epic 3), and `web/e2e/fast-boot-and-secular-demo.spec.ts` plus legacy E2E updates (Epic 4).
- **Strictly Untouched (Charter Forbidden & Protected Paths):** `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.
