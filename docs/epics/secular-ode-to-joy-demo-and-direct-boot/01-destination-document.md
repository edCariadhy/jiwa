# 01. Destination Document — `secular-ode-to-joy-demo-and-direct-boot`

> **Epic:** `secular-ode-to-joy-demo-and-direct-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, `.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`, Vertical Epic 1 of 4)  
> **Workflow Track:** `--type fast` (focused single-slice epic: 16-bar secular SATB *Ode to Joy* asset, content-hashed `?v=<sha256>` demo loader, parallel direct auto-load on bare `/`, demo label updates, and unit tests)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `fast-boot-dual-viewport-and-secular-demo` (`.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`)
- **Rationale:** Starts the 4-epic goal by landing Pillars 1 and 2 together: authoring the validated, zero-lint 16-bar secular SATB *Ode to Joy* demo asset served via content-hashed `?v=<sha256>` URL, removing the 53 KB statically inlined `demoAbideWithMe.json` from the production entry bundle, and auto-loading *Ode to Joy* on bare `/` in parallel with WASM/Verovio bootstrap. This immediately passes `check:secular-ode-to-joy-demo-asset`, shaves ~54 KB off the entry chunk ahead of Epic 2's code-splitting diet, and establishes the hashed demo asset URL needed by Epic 3's repeat-visit cache and Epic 4's dual-viewport E2E suite.

## Target Paths

- `web/public/demos/ode-to-joy.jiwa.json`
- `web/vite.config.ts`
- `web/src/editor/adapters/demoLoader.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/adapters/__tests__/demoLoader.test.ts`

## Verification Criteria

- `web/public/demos/ode-to-joy.jiwa.json` exists as a complete 16-measure SATB arrangement with `metadata.title` `"Ode to Joy"`, `metadata.composer` `"Ludwig van Beethoven"`, D major (`4/4`), 16 measures, 4 SATB parts, expressive dynamics, and secular lyrics across all 4 parts.
- `go run ./cmd/jiwa-cli validate web/public/demos/ode-to-joy.jiwa.json` passes and `go run ./cmd/jiwa-cli lint --pack choral web/public/demos/ode-to-joy.jiwa.json` reports `0` diagnostics.
- `web/vite.config.ts` exposes content-hashed `__JIWA_DEMO_HASH__` for `public/demos/ode-to-joy.jiwa.json` and `web/src/editor/adapters/demoLoader.ts` fetches `./demos/ode-to-joy.jiwa.json?v=<hash>` with zero static import of `demoAbideWithMe.json` in production source.
- `EditorShell.mount()` on bare `/` (no `#s=` hash and no `?preset=` query) fetches `ode-to-joy.jiwa.json` in parallel with `coreLife.init()` and `engraver.init()` and loads the 16-bar SATB score directly onto `.jiwa-sheet` with graceful fallback to `BootToEmpty` if fetch fails, while keeping New Score presets and file import 1 click away in the top menu and Command Palette.
- Demo labels in `ChromeHeaderView`, `CommandPaletteView`, and `EmptyPresetView` reference *Ode to Joy*, and `web/src/editor/domain/ports.ts` remains untouched at exactly `15` `export interface` blocks (`<= 4` methods each).
- `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass cleanly with zero statically inlined `demoAbideWithMe.json` content in `web/dist/assets/`.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
1. **Statically Inlined Religious Demo (`53 KB` in Entry Bundle):** `web/src/editor/adapters/editorShell.ts` statically imports `demoAbideWithMe.json` (53 KB), bloating the initial JS entry bundle on every visit and presenting a religious hymn (*Abide With Me*) rather than a universal public-domain secular SATB piece.
2. **1-Bar Landing Barrier on Bare `/`:** `EditorShell.mount()` currently dispatches `BootToEmpty` when opened at `/` (with no `#s=` hash and no `?preset=` query), showing `EmptyPresetView` with a 1-bar mockup preview card instead of landing the user directly on a playable, engraved 16-bar SATB score.
3. **No Cache-Busted Runtime Demo Loader:** Unlike `jiwa-core.wasm` and `wasm_exec.js`, there is no content-hashed `__JIWA_DEMO_HASH__` define in `web/vite.config.ts` or async `demoLoader.ts` adapter to fetch the demo asset in parallel with WASM/Verovio bootstrap.

### Target Outcome & Measurable Exit Criteria
Deliver a validated, zero-lint 16-bar secular SATB *Ode to Joy* demo asset served via `?v=<sha256>`, remove the static `demoAbideWithMe.json` import from production code, and auto-load *Ode to Joy* directly on bare `/` in parallel with WASM/Verovio initialization.

- **Measurable Exit Criteria:**
  1. **Validated 16-Bar Secular SATB Asset (`web/public/demos/ode-to-joy.jiwa.json`):**
     - `metadata.title`: `"Ode to Joy"`, `metadata.composer`: `"Ludwig van Beethoven"`.
     - D major (`4/4`), 16 complete measures, 4 SATB parts (Soprano, Alto, Tenor, Bass), expressive dynamics, and secular lyrics across all 4 parts.
     - `go run ./cmd/jiwa-cli validate web/public/demos/ode-to-joy.jiwa.json` exits `0`.
     - `go run ./cmd/jiwa-cli lint --pack choral web/public/demos/ode-to-joy.jiwa.json` reports `0` diagnostics.
  2. **Cache-Busted Demo Loader (`web/vite.config.ts`, `web/src/editor/adapters/demoLoader.ts`):**
     - `web/vite.config.ts` defines `__JIWA_DEMO_HASH__` via `fileContentHash("public/demos/ode-to-joy.jiwa.json")` (matching the existing `__JIWA_WASM_HASH__` / `__JIWA_WASM_EXEC_HASH__` pattern).
     - `demoLoader.ts` fetches `./demos/ode-to-joy.jiwa.json?v=<hash>`, caches the resolved JSON string in memory after first successful fetch so repeat `LoadDemoRequested` actions incur zero network requests, and throws a clean error on non-OK HTTP responses.
     - Zero static imports of `demoAbideWithMe.json` remain in production source (`web/src/` excluding tests), and `web/dist/assets/` contains zero statically inlined `demoAbideWithMe.json` content.
  3. **Parallel Direct Auto-Load on Bare `/` (`web/src/editor/adapters/editorShell.ts`):**
     - When `mount()` runs on bare `/` (no `#s=` hash and no `initialPreset`), it kicks off `demoLoader.load()` *in parallel* with `Promise.all([coreLife.init(), engraver.init()])`, then loads the fetched JSON via `corePersist.loadJson(json)` onto `.jiwa-sheet`.
     - If the demo fetch fails (offline/network error), `mount()` degrades gracefully by dispatching `BootToEmpty` (preserving `EmptyPresetView` as a resilient fallback).
     - Async `LoadDemo` effect checks `this.disposed` before applying results so unmounted shells never mutate state.
     - `web/src/editor/domain/ports.ts` remains untouched (`15` `export interface` blocks, `<= 4` methods each); any optional test-injection hook for `demoLoader` lives on `EditorShellDeps` in `editorShell.ts`.
  4. **Updated UI Labels & Unit Tests:**
     - `ChromeHeaderView`, `CommandPaletteView`, and `EmptyPresetView` reference *Ode to Joy* instead of *Abide With Me*.
     - New Score presets and file import remain 1 click away in the top `jiwa ▾` menu and `Cmd+K` Command Palette.
     - `demoLoader.test.ts`, `editorShell.test.ts`, and `chromeViews.test.ts` cover cache-busted URL construction, in-memory caching, fetch failure fallback, parallel direct boot on bare `/`, and updated *Ode to Joy* labels.
     - `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` all pass cleanly.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single cohesive vertical slice confined to `web/public/demos/ode-to-joy.jiwa.json`, `web/vite.config.ts`, `web/src/editor/adapters/`, and adapter unit tests. Zero Go core, `contracts/`, `ports.ts`, or CSS architecture changes.
- **`dev_needed: true` | `fe_needed: true`**: Authors the validated JSON score asset, adds Vite build-time hash injection + async `demoLoader.ts`, updates `EditorShell.mount()` and UI labels, and updates unit tests.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. `EditorSession` already owns `BootToEmpty`, `BootWithHash`, `SelectPreset`, and `LoadDemo` transitions; this epic only replaces synchronous JSON loading with a parallel async fetch + fallback to `BootToEmpty`.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/vite.config.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/editor/adapters/commandPaletteView.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/core-client/__tests__/wasmMcpClient.test.ts`, and `scripts/goal-fast-boot-secular-demo-oracle.sh` surfaced **four concrete engineering constraints**:

1. **Test-Only Import of `demoAbideWithMe.json` in `wasmMcpClient.test.ts`:**
   - *Empirical finding:* `web/src/core-client/__tests__/wasmMcpClient.test.ts:5` imports `../../editor/adapters/demoAbideWithMe.json` as a test fixture.
   - *Decision:* Remove the static import from `editorShell.ts` (the only production importer) so `web/dist/assets/` has zero inlined `demoAbideWithMe.json` bytes, while keeping `wasmMcpClient.test.ts` passing without unnecessary test-fixture churn.
2. **Async `LoadDemo` Race & `this.disposed` Guard:**
   - *Empirical finding:* `editorShell.ts:640` currently runs `corePersist.loadJson(JSON.stringify(demoAbideWithMe))` synchronously inside `executeEffect`. Switching to `fetch()` makes `LoadDemo` asynchronous.
   - *Decision:* Cache the fetched JSON string in `demoLoader.ts` after the first load, guard async continuations with `if (this.disposed) return;`, and handle fetch rejection gracefully without unhandled promise rejections.
3. **Deterministic Unit Testing Without Network Fetches or `ports.ts` Changes:**
   - *Empirical finding:* `web/src/editor/domain/ports.ts` is locked at exactly `15` `export interface` blocks (`<= 4` methods each), and `editorShell.test.ts` runs in Node (`vitest`) with fake ports.
   - *Decision:* Keep `ports.ts` untouched and accept an optional `demoLoader?: { load(): Promise<string> }` on `EditorShellDeps` (defaulting to the real `createDemoLoader()` in production) so `editorShell.test.ts` tests both parallel auto-load success and fetch-failure fallback deterministically.
4. **Zero-Diagnostic Choral Linter Gate on 16-Bar SATB Arrangement:**
   - *Empirical finding:* `check:secular-ode-to-joy-demo-asset` runs both `jiwa-cli validate` and `jiwa-cli lint --pack choral` and requires `0` diagnostics alongside `>= 16` measures and `>= 4` SATB parts.
   - *Decision:* Treat `jiwa-cli validate` and `jiwa-cli lint --pack choral` as mandatory authoring gates before running web tests/build, ensuring strict voice ranges, zero parallel fifths/octaves, zero voice crossings, and valid syllabic lyrics on all 4 parts.

---

## Nominated Research Council Experts

`nominated_personas: ["choral-musicologist-arranger", "frontend-boot-performance-architect", "qa-verification-engineer"]`

1. **`choral-musicologist-arranger`**: Audits the 16-bar D-major SATB *Ode to Joy* arrangement (`web/public/demos/ode-to-joy.jiwa.json`) for musicality, public-domain secular lyrics across all 4 parts, expressive dynamics, and 0-diagnostic compliance with `jiwa-cli lint --pack choral`.
2. **`frontend-boot-performance-architect`**: Reviews `web/vite.config.ts` `__JIWA_DEMO_HASH__` cache-busting, `demoLoader.ts` caching/error-handling, and `EditorShell.mount()` parallel fetch overlapping `coreLife.init()` + `engraver.init()` while preserving `ports.ts` ISP invariants.
3. **`qa-verification-engineer`**: Reviews `demoLoader.test.ts`, `editorShell.test.ts`, and `chromeViews.test.ts` coverage (including fetch-failure fallback and `this.disposed` safety) and verifies zero `demoAbideWithMe.json` leakage in `web/dist/assets/`.
