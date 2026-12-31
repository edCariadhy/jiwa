# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`secular-ode-to-joy-demo-and-direct-boot`)

> **Epic:** `secular-ode-to-joy-demo-and-direct-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 1 of 4)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`), `02b-epic-prd.md` (`approved_by: human`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(UI copy, fallback hero, and direct-boot contracts frozen in `02b`)*, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [web-secular-demo-and-direct-boot]`  
> **Execution Waves:** `domain_waves: [web-secular-demo-and-direct-boot:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Opening Jiwa on the home route currently forces visitors past a fake one-bar hero card while bundling a fifty-three-kilobyte religious hymn inside the startup script. This architecture serves a validated sixteen-bar secular four-part arrangement of Beethoven's *Ode to Joy* from a content-hashed public file and fetches it while WebAssembly and Verovio initialize. Visitors land directly on a playable score, shared links skip the download, and offline visits fall back silently to the preset picker without altering the Go core or domain layer.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single cohesive Wave 1 domain: `web-secular-demo-and-direct-boot` |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue` (`208` files, `0` diagnostics); self-contained URL helper |
| **Secular Demo Asset** | 16-bar D-major SATB *Ode to Joy*, `4/4`, `120 BPM`, `0` choral lint diagnostics |
| **Cache-Busted Delivery** | Vite `__JIWA_DEMO_HASH__` with single-flight `demoLoader.ts` and unpoisoned retry |
| **Direct Boot & Safety** | Bare `/` overlaps demo fetch with engine init; silent `BootToEmpty` fallback offline |
| **Goal Oracle Exit** | Advance `./scripts/goal-fast-boot-secular-demo-oracle.sh` from `2/7` to `3/7` (`42.86%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow first-time visitor Maya, offline arranger Budi, and rehearsing singer Rafi through the updated startup path:

1. **Overlap engine boot and demo fetch:** Maya opens the bare home route with no rehearsal hash and no preset query. `EditorShell.mount()` starts the cache-busted demo download before awaiting parallel core and engraver initialization.
2. **Land directly on a playable score:** Once all three finish, the shell validates and loads the sixteen-bar D-major *Ode to Joy* arrangement through the persistence port. Jiwa focuses the score canvas and renders roughly `242` clickable notes ready for immediate `Space` playback.
3. **Reuse warm cache with zero network traffic:** Maya opens the top menu to try a blank melody and later chooses **Load Demo: Ode to Joy**. Because the loader holds the fetched score in memory, the demo reloads immediately without issuing a second HTTP request.
4. **Skip demo fetch on shared links:** Rafi opens a shared rehearsal link containing `#s=` or a `?preset=` link. The shell bypasses the demo loader completely and pays zero bundle cost because the legacy hymn is no longer statically imported.
5. **Degrade silently when offline:** Budi opens the home route offline on a cold cache and the demo fetch rejects. The shell catches the failure quietly and dispatches `BootToEmpty`, presenting the offline preset picker with **Ode to Joy (Demo)** and one-click blank ensembles.

### Non-Negotiable Architectural Invariants

- **Strict `web_editor` ontology isolation (`docs/ontology.cue`):** The `web_editor` domain may import only `web_contracts`. The new demo loader adapter must not import `wasmLoader.ts` from `web_core_client`; it implements its six-line query-hash helper locally.
- **Locked domain purity and ISP ratchets:** Keep `web/src/editor/domain/ports.ts` untouched at strictly `15` `export interface` blocks (`<= 4` methods each) and keep `editorSession.ts` untouched (`482/500` LOC). Inject the optional demo loader only through `EditorShellDeps`.
- **Zero statically inlined legacy demo in production:** Delete the static import of `demoAbideWithMe.json` from `editorShell.ts` so `web/dist/assets/` contains zero *Abide With Me* and *W. H. Monk* bytes, while keeping the JSON file on disk for existing test fixtures.
- **Race-free async lifecycle guards:** Guard every post-`await` continuation in `EditorShell` with `this.disposed` and a monotonic `scoreLoadEpoch` counter so mid-boot unmounts or rapid score switches never overwrite newer user state.
- **Charter path guardrails (hard proof gate):** Restrict tracked edits strictly to `web/public/demos/**`, `web/vite.config.ts`, `web/src/editor/**`, and `docs/epics/**`. Never modify `pkg/core/**`, `docs/ontology.cue`, `testdata/corpus/**`, `web/e2e/**`, or protected harness files.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1 of `fast-boot-dual-viewport-and-secular-demo`, `jiwa` replaces its statically bundled religious demo with an external content-hashed secular SATB score and removes the empty landing barrier on the bare home route.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Maya (First-Time Visitor)** | End User | Opens bare `/`, sees engraved 16-bar *Ode to Joy*, presses `Space` to play |
| **Budi (Choir Arranger)** | End User | Uses 1-click presets and import; falls back to `EmptyPresetView` offline |
| **Rafi (Rehearsing Singer)** | End User | Opens `#s=` or `?preset=` URLs with zero demo fetch or inlined hymn |
| **Same-Origin Static Host** | Runtime Host | Serves `index-*.js` and hashed `./demos/ode-to-joy.jiwa.json?v=<12-hex>` |
| **Frozen Local Engines** | Read-Only Upstream | `pkg/core`, `core-client`, Verovio, WebAudio, and `editor/domain` stay untouched |
| **Verification & Oracle Gates** | Quality Harness | Certifies `jiwa-cli` validate and lint, Vitest, ontology check, and `3/7` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes as **one cohesive Wave 1 bounded domain** (`domains: [web-secular-demo-and-direct-boot]`, `domain_waves: [web-secular-demo-and-direct-boot:1]`). Keeping the static score asset, Vite hash define, loader adapter, shell boot wiring, view copy, and adapter tests inside one wave avoids artificial cross-wave mocking while preserving clean container boundaries.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** This epic introduces zero new domain states or cross-domain lifecycles. `EditorSession` already owns `Booting`, `EmptyPresetPicker`, and `Navigate` transitions; the shell simply replaces synchronous JSON loading with a parallel fetch and fallback to `BootToEmpty`.

### Bounded Domain Ownership Matrix (Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-secular-demo-and-direct-boot` (Wave 1)** | `web/public/demos/ode-to-joy.jiwa.json`, `web/vite.config.ts`, `web/src/editor/adapters/demoLoader.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/editor/adapters/commandPaletteView.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/__tests__/demoLoader.test.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts` | `cmd/jiwa-cli`, `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/editor/adapters/demoAbideWithMe.json`, `web/src/editor/__tests__/fakes.ts` | `pkg/core/**`, `web/src/core-client/**`, `web/src/editor/domain/{ports,editorSession}.ts`, `web/src/main.ts`, `web/e2e/**`, `docs/ontology.cue`, protected paths |

### Rationale for Single-Wave Execution

1. **Tight hash coupling between asset and build config:** `web/vite.config.ts` hashes `public/demos/ode-to-joy.jiwa.json` directly at config load time, and Vitest inherits that exact define for `demoLoader.test.ts`.
2. **Cohesive adapter blast radius:** Every TypeScript edit lives inside `web/src/editor/adapters/` and its unit tests with zero Go, contract, domain, CSS, or E2E file changes.
3. **Clear multi-epic roadmap boundary:** Dynamic chunk splitting (Epic 2), Service Worker WASM caching (Epic 3), and dual-viewport E2E migration (Epic 4) remain strictly outside Epic 1.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Resolved Boundary Trap

`docs/ontology.cue` is a **Protected Path** under the goal charter and currently validates cleanly across `208` files with `0` diagnostics. Auditing `docs/ontology.cue` caught one concrete boundary trap from `02b` Decision 4 before any code was written:

- **Caught Trap:** `02b` Decision 4 suggested importing `appendVersionQuery` from `web/src/core-client/wasmLoader.ts` into `web/src/editor/adapters/demoLoader.ts`. However, `docs/ontology.cue` restricts `web_editor` strictly to `allowed_imports: ["web_contracts"]`; importing from `web_core_client` would fail `bizwf ontology check`.
- **Architectural Resolution:** Keep `resolveDemoAssetUrl` self-contained inside `web/src/editor/adapters/demoLoader.ts` (~6 lines of pure string logic, zero imports from `core-client`). This preserves identical `?v=<12-hex>` behavior while keeping `web_editor` 100% ontology-compliant.

| Ontology Domain | Declared `allowed_imports` | Epic 1 Architectural Compliance |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Adds `demoLoader.ts` with zero `core-client` imports; keeps `domain/*.ts` untouched |
| **`web_contracts`** | `[]` | Untouched; zero DTO or port changes required |
| **`web_core_client`** | `["web_contracts"]` | Untouched; zero cross-domain coupling from `web_editor` |
| **Go `pkg/core/*` (8 pure domains)** | Frozen pure stdlib | Untouched; invoked read-only via `jiwa-cli` validation and lint gates |

### `coding-ontology/v1` Craft Alignment (`Module` / `System` Tier)

- **Pure core vs. impure shell:** Network `fetch`, in-memory caching, Vite build globals, and DOM lifecycle guards stay strictly inside `web/src/editor/adapters/`. Zero browser or network code enters `web/src/editor/domain/` or `pkg/core/`.
- **Flat guard clauses & shallow complexity:** Structure `demoLoader.ts` (~55 LOC) and `EditorShell.handleLoadDemo()` with flat early returns (`<= 3` nesting depth, `<= 50` LOC per helper, zero nested `try`/`if` pyramids).
- **Consumer-owned narrow port (`ISP <= 4`):** `DemoLoaderPort` exposes one required method (`load()`) and one optional synchronous cache probe (`peekCached?()`), injectable on `EditorShellDeps` without touching the locked `15`-interface `ports.ts`.
- **Boundary validation:** `createDemoLoader` rejects non-OK HTTP responses and empty response bodies before caching, and never caches rejected promises so transient offline errors recover cleanly on retry.

---

## 5. Frozen Package, Asset & UI Contracts

### 5.1 Secular SATB Demo Score Asset (`web/public/demos/ode-to-joy.jiwa.json`)

- **Canonical header & meter:** Schema `"2.0"`, title `"Ode to Joy"`, composer `"Ludwig van Beethoven"`, D major (`fifths: 2`, `mode: "major"`), `4/4` time, `120 BPM` quarter-note tempo (`32.000s` total playback duration), `16` complete measures, and `"barlineRight": "final"` on measure `16`.
- **Four-part SATB structure:** Four concert-pitch parts matching the canonical choir template — Soprano (`treble`), Alto (`treble`), Tenor (`treble-8vb`, sounding octaves `3..4`), and Bass (`bass`, range `F2..D4` with `D3` tonic). Omit `transpose` and `timbre` so parts inherit concert pitch and default `"choir-aah"`.
- **Node ID & beat invariants:** Every node ID matches `^[a-z]+_[1-9][0-9]*$` with strictly ascending suffixes below `nextId` and canonical span prefixes (`dyn_`, `hp_`, `sl_`, `t_`). All `Fraction` values are reduced (`1/4`, `3/8`, `1/8`, `1/2`), every bar sums to `1/1`, and all `F#`/`C#` pitches carry explicit `alter: 1`.
- **Zero-diagnostic choral writing:** Lift Bar 12 Soprano to `D4(1/4) E4(1/4) A4(1/2)` (avoiding `A3` `TESSITURA_LOW`) over an A-major dominant chord (`A:C#4`, `T:E3`, `B:A2`), keep Bass within `MIDI 42..52`, and avoid all parallel fifths, parallel octaves, and voice crossings across all six pairs.
- **Secular lyrics, dynamics & link ceiling:** Attach a 60-syllable public-domain secular English verse across all four parts exercising `single`, `begin`, `middle`, and `end` syllabics (leaving the second slurred eighth in Soprano Bars 10 and 11 lyric-less). Emit matched per-staff `SpanDynamic` and `SpanHairpin` spans (`mf` Bar 1, `f` Bar 5, `mp` Bar 9, `cresc` Bars 11–12, `f` Bar 13). Verify `jiwa-cli validate` exits `0`, `jiwa-cli lint --pack choral` prints `[]`, and `jiwa-cli encode-link` stays strictly `< 4096` chars.

### 5.2 Vite Hash Define (`web/vite.config.ts`)

Add one build-time content hash define alongside the existing WASM defines using the existing `fileContentHash` helper:

```ts
define: {
  __JIWA_WASM_HASH__: JSON.stringify(fileContentHash("public/jiwa-core.wasm")),
  __JIWA_WASM_EXEC_HASH__: JSON.stringify(fileContentHash("public/wasm_exec.js")),
  __JIWA_DEMO_HASH__: JSON.stringify(fileContentHash("public/demos/ode-to-joy.jiwa.json")),
},
```

- Resolves to a 12-character lowercase SHA-256 hex string when `web/public/demos/ode-to-joy.jiwa.json` exists, and `"dev"` otherwise.
- Automatically inherited by Vitest (`vitest/config`) so `demoLoader.test.ts` can verify real hash injection cleanly.

### 5.3 Self-Contained Cache-Busted Loader (`web/src/editor/adapters/demoLoader.ts`)

```ts
declare const __JIWA_DEMO_HASH__: string | undefined;

export const DEFAULT_DEMO_ASSET_PATH = "./demos/ode-to-joy.jiwa.json";

export interface DemoLoaderPort {
  load(): Promise<string>;
  peekCached?(): string | null;
}

export interface DemoLoaderConfig {
  readonly url?: string;
  readonly hash?: string;
  readonly fetchImpl?: typeof fetch;
}

export function resolveDemoAssetUrl(
  basePath: string = DEFAULT_DEMO_ASSET_PATH,
  hash: string | undefined = typeof __JIWA_DEMO_HASH__ === "string" ? __JIWA_DEMO_HASH__ : undefined,
): string;

export function createDemoLoader(config?: DemoLoaderConfig): DemoLoaderPort;
```

- **Zero cross-domain imports:** Implement query-param appending locally (`if (!hash || hash === "dev") return basePath;`) using `?` or `&` with `encodeURIComponent(hash)` so `web_editor` has zero dependency on `web_core_client`.
- **Single-flight deduplication & unpoisoned retry:**
  1. If `cachedJson !== null`, `peekCached()` returns `cachedJson` and `load()` returns `Promise.resolve(cachedJson)` with zero `fetch` calls.
  2. If `inFlight !== null`, concurrent `load()` calls return the same promise.
  3. On `fetch(url)` resolution: fail fast if `!res.ok` (`HTTP <status>`) or if `text.trim().length === 0`. Cache `cachedJson = text` only after both checks pass.
  4. Always clear `inFlight = null` in `finally` so failed or offline requests never poison subsequent retries.

### 5.4 Parallel Direct Boot & Async `LoadDemo` (`web/src/editor/adapters/editorShell.ts`)

- **Constructor & deps (`EditorShellDeps`):** Add optional `readonly demoLoader?: DemoLoaderPort;` and initialize `this.demoLoader = deps.demoLoader ?? createDemoLoader();`. Delete `import demoAbideWithMe from "./demoAbideWithMe.json";`. Keep `web/src/editor/adapters/demoAbideWithMe.json` on disk for legacy test fixtures.
- **Boot precedence & parallel overlap in `mount()`:**
  1. Guard `if (this.disposed) return;` after `await import("./onCanvasTokenView")`.
  2. Resolve `hash` (`this.config.initialHash ?? window.location.hash`) and `isBareBoot = !(hash && hash.startsWith("#s=")) && !this.config.initialPreset`.
  3. When `isBareBoot`, launch `const demoPromise = this.demoLoader.load().catch(() => null);` **before** `await Promise.all([this.deps.coreLife.init(), this.deps.engraver.init()])`.
  4. Guard `if (this.disposed) return;` immediately after `Promise.all`, then hydrate `coreRulePacks` and `timbreStorage`.
  5. Branch strictly: `#s=` -> `BootWithHash`; `?preset=` -> `SelectPreset`; bare `/` -> capture `const epoch = ++this.scoreLoadEpoch`, await `demoPromise`, bail if `this.disposed || this.scoreLoadEpoch !== epoch`, and if `demoJson` is non-empty call `corePersist.loadJson(demoJson)`. When `res.ok`, call `this.handleCoreResult("load", res)` and `this.ui.focusCanvas()`; when `demoJson === null` or `!res.ok`, silently dispatch `BootToEmpty` with zero error banner.
- **Async `LoadDemo` effect & monotonic `scoreLoadEpoch`:**
  - Increment `this.scoreLoadEpoch` on every score-replacing flow (`HydrateRehearsalLink`, `CreateEnsemblePreset`, `LoadDemo`, `PickAndLoadJson`, `PickAndImportMusicXml`, `BootToEmpty`, `CommitGhostFullScore`, and bare `/` boot).
  - On `LoadDemo`: stop active playback (`this.deps.pbCtrl.stop()`), run `this.teardownGhostDiffAudio()`, and capture `const epoch = ++this.scoreLoadEpoch`.
  - If `this.demoLoader.peekCached?.()` returns a non-empty cached string, apply `corePersist.loadJson(cached)` synchronously without extra microtask hops.
  - Otherwise call `void this.handleLoadDemo(epoch)`. After `await this.demoLoader.load()`, bail if `this.disposed || this.scoreLoadEpoch !== epoch`; on success apply `handleCoreResult("load", corePersist.loadJson(json))`; on fetch rejection dispatch `DispatchFailed` with `{ code: "ErrInvalidScore", message }` while preserving the active score intact.

### 5.5 Adapter UI Copy & Test Harness Contracts

| File | Frozen Change Contract |
| :--- | :--- |
| `chromeHeaderView.ts` | Rename File menu item to `"Load Demo: Ode to Joy"` (keep all blank presets and import items 1 click away) |
| `commandPaletteView.ts` | Rename palette item to `"Load Demo: Ode to Joy (SATB)"` in `score-file` category |
| `emptyPresetView.ts` | Rename CTA to `"Ode to Joy (Demo)"`, preview title to `"Ode to Joy"`, meta to `"SATB · D Major"`; update `HeroAuditionCadence` pitches to D major (`S:66, A:62, T:57, B:50` and D-major progression) |
| `demoLoader.test.ts` | New suite testing hashed URL, `"dev"`/`undefined` omission, memory cache, single-flight dedupe, non-OK/empty errors, and unpoisoned retry |
| `editorShell.test.ts` | Inject fake `demoLoader` (reading `web/public/demos/ode-to-joy.jiwa.json`) in `createShell()`; update async `LoadDemoRequested` assertions in Tests 2 and 11; add bare-`/` parallel boot, `#s=`/`?preset=` skip, offline fallback, `LoadDemo` failure preservation, and `disposed`/epoch race tests |
| `chromeViews.test.ts` | Update `hero-open-score-btn` expectation to `"Ode to Joy (Demo)"` and assert *Ode to Joy* labels across header, palette, and preview card |

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Goal Oracle Progress** | `3/7` (`42.86%`) | Checks 1, 2, and 5 strictly green | `AC-10` |
| **Choral Lint Diagnostics** | `0` diagnostics | Strict `[]` from `jiwa-cli lint --pack choral` | `AC-2` |
| **Rehearsal Link Length** | `< 4096` chars | Strict ceiling via `jiwa-cli encode-link` | `AC-2` |
| **Inlined Legacy Demo** | `0 B` in entry JS | Zero `"Abide With Me"` + `"W. H. Monk"` in `dist/assets` | `AC-4` |
| **Purity & ISP Ratchets** | `15` ports, `482` LOC | `15` interfaces (`<= 4` methods), `<= 500` LOC, `0` ontology errors | `AC-8` |

### Verification Sequence (Wave 1 -> Stage 7 Certification)

1. **Asset Gate (`AC-1`, `AC-2`):**
   - Run `go run ./cmd/jiwa-cli validate web/public/demos/ode-to-joy.jiwa.json` (exit `0`).
   - Run `go run ./cmd/jiwa-cli lint --pack choral web/public/demos/ode-to-joy.jiwa.json` (exact `[]`, exit `0`).
   - Run `go run ./cmd/jiwa-cli encode-link web/public/demos/ode-to-joy.jiwa.json` and confirm hash length `< 4096`.
2. **Typecheck, Unit, Purity & Ontology Gate (`AC-3`, `AC-5`–`AC-9`):**
   - Run `npm --prefix web run typecheck && npm --prefix web run test` (passing `demoLoader.test.ts`, `editorShell.test.ts`, `chromeViews.test.ts`, `valueObjects.test.ts`, `domainPurity.test.ts`, and `wasmMcpClient.test.ts`).
   - Run `bizwf ontology check --json` and confirm `status: "ok"` (`0` diagnostics).
3. **Production Build Hygiene & Core Regression Gate (`AC-4`, `AC-10`):**
   - Run `npm --prefix web run build` and verify zero files under `web/dist/assets/` contain both `"Abide With Me"` and `"W. H. Monk"`.
   - Run `go test -race -count=1 ./pkg/core/...` and `./scripts/goal-fast-boot-secular-demo-oracle.sh`, confirming Checks 1, 2, and 5 pass (`3/7`, `BIZWF_ORACLE_METRIC=42.86`) with all tracked edits inside Charter Allowed Paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `secular-ode-to-joy-demo-and-direct-boot` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm or Go dependencies (`demoLoader.ts` uses native `fetch` only) |
| **Config & Backing Services (III, IV)** | Zero external CDNs or backend services; demo served same-origin via relative `./demos/...` |
| **Build, Release, Run (V)** | Content hash `__JIWA_DEMO_HASH__` baked at Vite build time (`?v=<12-hex>`) preventing cache skew |
| **Stateless Core & Disposability (VI, IX)** | Pure `pkg/core` and `editor/domain` remain stateless; `this.disposed` and `scoreLoadEpoch` guarantee clean teardown |
| **Dev/Prod Parity (X)** | Vitest shares `vite.config.ts` defines; production and tests exercise identical URL resolution logic |
| **Deterministic Agent Contracts (XI)** | Stable `data-testid` hooks (`hero-open-score-btn`), typed `DomainError` failures, deterministic `jiwa-cli` oracles |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Zero edits to `pkg/core/**`; `ode-to-joy.jiwa.json` validated via native `jiwa-cli` exact rational engine |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; demo score enters strictly via `corePersist.loadJson`; `web_editor` imports only `web_contracts` |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Extends `?v=<sha256>` cache-busting standard to `ode-to-joy.jiwa.json`; zero custom engraving or *notasi angka* footprint |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/secular-ode-to-joy-demo-and-direct-boot/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go `-race` tests, `jiwa-cli` validate/lint/encode-link, Vitest, ontology check, build hygiene, and `3/7` oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **one Wave 1 bounded domain**:

1. **Wave 1 — `domains/web-secular-demo-and-direct-boot/`:**
   - **Author `web/public/demos/ode-to-joy.jiwa.json`:** 16-bar D-major SATB Beethoven *Ode to Joy* (`schemaVersion: "2.0"`, `4/4`, `120 BPM`, final barline on bar 16, concert pitch, default `choir-aah`, Bar 12 Soprano lifted to `D4-E4-A4`, Bass in `F2..D4`, per-staff dynamics across all 4 staves, 60-syllable secular lyrics across all 4 parts). Gate with `jiwa-cli validate`, `jiwa-cli lint --pack choral` (`[]`), and `jiwa-cli encode-link` (`< 4096` chars).
   - **Add build-time hash & self-contained loader:** Expose `__JIWA_DEMO_HASH__` in `web/vite.config.ts` and implement `web/src/editor/adapters/demoLoader.ts` (`DemoLoaderPort` with `load()` and optional `peekCached?()`, `resolveDemoAssetUrl`, `createDemoLoader`) with **zero imports from `web/src/core-client/`** so `bizwf ontology check` stays strictly green.
   - **Wire parallel direct boot & async `LoadDemo` in `editorShell.ts`:** Remove the static `demoAbideWithMe.json` import (keep file on disk), add optional `demoLoader?: DemoLoaderPort` on `EditorShellDeps`, overlap `demoLoader.load().catch(() => null)` with `Promise.all([coreLife.init(), engraver.init()])` on bare `/` only, guard async continuations with `this.disposed` and monotonic `scoreLoadEpoch`, stop playback before `LoadDemo`, fall back silently to `BootToEmpty` on bare boot failures, dispatch `DispatchFailed` on explicit user `LoadDemoRequested` errors, and focus canvas on direct boot.
   - **Update UI labels & unit tests:** Update `chromeHeaderView.ts`, `commandPaletteView.ts`, and `emptyPresetView.ts` (including D-major `HeroAuditionCadence`) to reference *Ode to Joy*; add `demoLoader.test.ts` and update `editorShell.test.ts` + `chromeViews.test.ts`; keep `ports.ts` (`15` interfaces), `editorSession.ts` (`482` LOC), `web/e2e/**`, `pkg/core/**`, and `docs/ontology.cue` untouched.
   - **Certify all gates:** Pass `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (zero inlined legacy demo in `web/dist/assets/`), `bizwf ontology check --json`, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` (`3/7`, `BIZWF_ORACLE_METRIC=42.86`).
