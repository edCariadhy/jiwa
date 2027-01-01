# 02b. Epic PRD — `code-split-entry-bundle-and-lazy-studio-chunks`

> **Epic:** `code-split-entry-bundle-and-lazy-studio-chunks` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 2 of 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(sidecar workflow flag; zero visual, CSS, or layout redesign — pure frontend bundle code-splitting and lazy adapter wiring, so no separate Stage 3b UX wireframe artifact is needed)* | `state_diagram_needed: false` *(deliberate opt-out: `EditorSession` owns all posture, modal, and playback transitions; lazy panel loading is single-flight promise memoization guarded by `disposed`, not a business lifecycle)*  
> **Planned Bounded Domain:** `web-code-split-lazy-studio` (one cohesive web build and adapter domain ordered in 3 internal implementation phases)  
> **Research Council Roster:** Product Manager, Software Architect, Frontend Bundle Performance Architect, TypeScript Ports & Adapters Architect, QA Verification Engineer

---

## In Three Sentences

Today `jiwa` ships nearly its entire web app inside one 514-kilobyte entry bundle, forcing mobile rehearsal links to download arranging panels, AI bridges, and offline audio exporters they never open. This epic splits the build into a lean entry chunk, four parallel core modules, and five on-demand lazy studio chunks. The trade-off is async panel hydration inside the editor shell, which stays invisible to users while shrinking the entry chunk below 95 kilobytes raw and keeping mobile boot free of studio code.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance fast-boot oracle from 3/7 (42.86%) to 4/7 (57.14%) |
| **Entry Chunk Budget** | Shrink entry bundle to ~88-94 KB raw (~24-27 KB gzip), cap 160 KB / 60 KB |
| **Chunk Topology** | 10-chunk acyclic graph: 5 cold-boot parallel chunks and 5 on-demand lazy chunks |
| **Mobile Rehearsal Boot** | Zero fetches for Arrange, Agent, Timbre, Share/Stem, or Modal chunks |
| **Contract Safety** | Untouched 15-interface `ports.ts`, untouched `StemExportPort`, backwards-compatible playback barrel |
| **Out of Scope** | Service Worker asset cache (Epic 3), Playwright dual-viewport E2E (Epic 4), Go core |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 1 shipped the 16-bar secular Ode to Joy demo and direct boot, bringing the goal oracle to 3/7 (42.86%). Three architectural bottlenecks still bloat initial load and block the bundle-budget oracle check:

1. **Monolithic entry bundle:** The Vite build disables chunk splitting (`manualChunks: undefined`), collapsing the editor domain, playback engine, engraver, contracts, and every UI view into one 514,517-byte entry file (140,029 bytes gzipped).
2. **Eager studio and agent coupling:** The browser entrypoint eagerly instantiates the MCP client, BYOK compose adapter, browser agent bridge, and offline WAV stem renderers before the editor mounts.
3. **Unconditional view imports during boot:** The editor shell statically imports 13 heavy studio and modal views and unconditionally awaits the on-canvas token view during mount, forcing mobile rehearsal links to download unused arranging code.

### Concrete Worked Example (Mobile Rehearsal vs. Desktop Arranging)

1. **Mobile singer opens a shared link:** Choir singer "Nadia" taps a WhatsApp `#s=` rehearsal link on a 390-pixel phone. The browser downloads only the lean entry file (~90 KB raw) alongside four parallel core chunks (contracts, domain, engraver, live playback), fetching zero arranging, agent, timbre, share, or modal chunks and saving ~118 KB raw (~35 KB gzip).
2. **Instant rehearsal interaction:** Nadia taps Alto spotlight, presses Play, and adjusts the loop bracket with zero extra script fetches and zero layout shift because the header, score viewport, and rehearsal dock are already mounted.
3. **Optional timbre adjustment in Rehearse:** Nadia opens Playback Timbre to switch to Studio Samples. Only the ~11 KB timbre chunk loads on demand, mounts directly inside the app container, syncs quality mode, and pulls zero arranging code.
4. **Desktop arranger forks into Arrange:** Choir director "Bima" opens the score on desktop and switches into Arrange mode. The ~42 KB arrange chunk loads once, slots the left dock before the workspace and the right inspector after it, and docks any open timbre panel cleanly inside the inspector.
5. **On-demand AI compose and WAV stem export:** When Bima opens Agent Studio or clicks Export Full Mix WAV inside Share, the ~25 KB agent chunk or ~21 KB share-stem chunk loads on demand with immediate busy feedback and zero impact on initial boot speed.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Singer ("Nadia")** | Mobile 390px browser | Open rehearsal link fast over cellular data | Lean entry chunk and zero studio downloads on boot |
| **Choir Arranger ("Bima")** | Desktop 1440px browser | Arrange parts, inspect lint, and export stems | Seamless lazy hydration with identical layout and focus |
| **Core Maintainer ("Adi")** | TypeScript web build | Keep ports segregated and tests deterministic | Untouched port contracts and zero-flake lazy panel tests |

### North-Star Measurable Exit Criteria

1. **Bundle Budget & Acyclic Split:** Production build emits 10 JS chunks (`>= 4` required) with `index-*.js` well below 163,840 bytes raw (160 KB) and 61,440 bytes gzipped (60 KB), zero circular chunk warnings, and zero inlined legacy demo JSON.
2. **Zero-Lazy-Fetch Rehearsal Boot:** Opening a `#s=` rehearsal link loads only the five cold-boot chunks and issues zero dynamic imports for Arrange, Agent, Timbre, Share/Stem, or Overlay Modals (including the on-canvas token view).
3. **Clean Adapter Seams & Zero Regressions:** All port and playback contracts remain backwards-compatible, all 15 `export interface` blocks in `ports.ts` stay untouched, and TypeScript typecheck plus the full Vitest suite pass cleanly.
4. **Oracle Advancement (4/7 = 57.14%):** The fast-boot oracle script turns `check:entry-js-bundle-budget-and-code-splitting` green alongside Go core, secular demo, and web unit checks while staying strictly inside Charter Allowed Paths.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council ran an in-memory Vite 6.4.6 / Rollup 4.71.1 / esbuild verification pass and audited `web/vite.config.ts`, `web/src/main.ts`, `web/src/core-client/`, `web/src/playback/`, `web/src/editor/`, and all nine relevant test suites. Five binding engineering decisions below resolve the concrete bundler, port, DOM, and test-determinism traps discovered during the audit.

### Decision 1: Deterministic 10-Chunk Topology & Barrel-Retention Fixes (`vite.config.ts`, `main.ts`)

Dynamic imports alone only remove ~118 KB raw from the 514.5 KB bundle, leaving the entry chunk near 400 KB (2.5x over budget). Pairing true on-demand `import()` boundaries with a deterministic `manualChunks(id)` function in `web/vite.config.ts` splits the runtime into a strict 10-chunk directed acyclic graph (DAG).

#### Cold-Boot Parallel Chunks (Loaded via Native `modulepreload`)

| Chunk | Est. Raw | Est. Gzip | Static Imports |
| :--- | ---: | ---: | :--- |
| **`index-*.js`** | ~88-94 KB | ~24-27 KB | `contracts`, `editor-domain`, `engraver`, `playback` |
| **`contracts-*.js`** | ~4.7 KB | ~1.7 KB | None (explicit leaf chunk) |
| **`engraver-*.js`** | ~61.5 KB | ~19.5 KB | `contracts` |
| **`playback-*.js`** | ~124.5 KB | ~32.7 KB | None (dynamic edge to `share-stem`) |
| **`editor-domain-*.js`** | ~130.3 KB | ~35.1 KB | `contracts` |

#### On-Demand Lazy Chunks (Zero Fetches on Mobile `#s=` Rehearsal Boot)

| Chunk | Est. Raw | Est. Gzip | On-Demand Trigger |
| :--- | ---: | ---: | :--- |
| **`arrange-*.js`** | ~42.0 KB | ~10.6 KB | Entering Arrange posture or Mini DSL strip |
| **`agent-*.js`** | ~25.2 KB | ~8.4 KB | Opening Agent modal or invoking BYOK compose |
| **`share-stem-*.js`** | ~20.7 KB | ~7.3 KB | Opening Share sheet or exporting WAV stem |
| **`modals-*.js`** | ~20.0 KB | ~5.6 KB | Command Palette, Shortcuts modal, or Empty fallback |
| **`timbre-*.js`** | ~10.8 KB | ~3.0 KB | Opening Playback Timbre panel (Rehearse or Arrange) |

```mermaid
flowchart LR
  index["index (~90 KB)"] --> contracts["contracts (~5 KB)"]
  index --> domain["editor-domain (~130 KB)"]
  index --> engraver["engraver (~62 KB)"]
  index --> playback["playback (~125 KB)"]
  domain --> contracts
  engraver --> contracts
  index -. "lazy" .-> arrange["arrange (~42 KB)"]
  index -. "lazy" .-> agent["agent (~25 KB)"]
  index -. "lazy" .-> share["share-stem (~21 KB)"]
  index -. "lazy" .-> modals["modals (~20 KB)"]
  index -. "lazy" .-> timbre["timbre (~11 KB)"]
```

- **Explicit `contracts` leaf chunk (Cycle trap resolved):** Without a dedicated `contracts` chunk, Rollup merges rational arithmetic into `engraver`, creating hidden cross-subsystem edges or circular dependencies with `index`. Isolating `/src/contracts/` guarantees zero cycles.
- **Core-client barrel retention trap (Critical):** Because `wasmMcpClient.ts` constructs a top-level `TextEncoder`, Rollup considers it impure and retains it whenever `main.ts` imports from the `./core-client` barrel, silently injecting a static `agent` import into `index`. Fix by importing `WasmScoreCoreClient` directly from `./core-client/wasmClient` in `main.ts` and dynamically importing `../../core-client/wasmMcpClient` inside the lazy agent adapter.
- **Vite build rules:** Use a `(id: string) => string | undefined` function with normalized `/` slashes, match specific stem-exporter paths before the broader `/src/playback/` rule, and never return `"index"` so the oracle matches `index-*.js` reliably. Preserve `base: "./"`, default flat `assetsDir: "assets"`, and default `modulePreload: true`.

### Decision 2: Lean Live Playback Runtime & Lazy Stem Export (`liveRuntime.ts`, `playback/index.ts`)

Because `web/src/playback/index.ts` statically imports and re-exports both offline WAV renderers and `web/package.json` omits `"sideEffects": false`, calling the barrel from `main.ts` risks re-pinning offline renderers into cold boot.

- **New lean runtime module (`web/src/playback/liveRuntime.ts`):** Export `createLiveWebAudioPlayerCore`, `createStudioLoaderOfflineResolver`, and `createLiveWebAudioPlaybackRuntime` with zero static imports of `stemExporter.ts` or `naturalStemRenderer.ts`. Its `loadStemExporter()` method uses single-flight promise caching with transient-error reset, dynamically imports both offline renderers, and routes renders through a live quality-mode delegate sharing the active studio sample loader.
- **Backwards-compatible barrel (`web/src/playback/index.ts`):** Keep `createWebAudioPlaybackRuntime()` and `createWebAudioPlayer()` intact (delegating player creation to `createLiveWebAudioPlayerCore`) so `naturalStudioPlayback.test.ts` and `stemExporter.test.ts` pass untouched. Update `main.ts` to import directly from `./playback/liveRuntime`.
- **Dual sync/async support in `EditorShellDeps`:** Add optional `loadStemExporter?: () => Promise<StemExportPort>` alongside existing `stemExporter?: StemExportPort`. Keep a fast synchronous execution path when a resolved exporter is already available, and run an async path with immediate `aria-busy="true"`, single-flight re-entry blocking, disposal guard, and `finally` cleanup when lazy-loading on first click.

### Decision 3: `LazyAgentBridgeAdapter` & Zero-Eager Agent Stack (`lazyAgentBridgeAdapter.ts`)

Static contract tests enforce exact 15 `export interface` blocks in `ports.ts` and exact 3 methods on `AgentBridgePort`. Therefore, all lazy-loading lifecycle methods must live on the adapter class rather than the domain port.

- **Zero-eager implementation:** `LazyAgentBridgeAdapter` implements `AgentBridgePort` (`validateReply`, `compileProposedPlayback`, `composeWithByok`) plus adapter-level `ensureLoaded()`, `isLoaded()`, and `dispose()`. Its default loader dynamically imports `wasmMcpClient`, `byokComposeAdapter`, and `browserAgentBridgeAdapter` in parallel via a single-flight slot that clears on failure for clean retries.
- **Safe pre-load, abort, and disposal semantics:** Calling sync methods before load triggers background loading and returns a typed `AgentErrorVO` (`ErrBridgeNotReady` or `ErrBridgeLoadFailed`) without throwing. Calling `composeWithByok` checks `AbortSignal` both before and after `ensureLoaded()`. Disposing mid-load automatically disposes the late-arriving MCP client so zero resources leak.
- **Proactive modal warming:** When `agentModalOpen` becomes true, `EditorShell` kicks off `ensureLoaded()` in parallel with the modal UI chunk. If `ValidateAgentReply` fires before warming completes, `EditorShell` awaits `ensureLoaded()` and guards continuation against disposal or score changes before running validation.

### Decision 4: `LazyStudioPanels`, Comment Anchors & Inspector Decoupling (`lazyStudioPanels.ts`)

All 14 lazy view files must have zero runtime imports inside `editorShell.ts`, including two hidden runtime value classes (`StemExportTarget` from `shareSheetView.ts` and `HeroAuditionCadence` from `emptyPresetView.ts`) and one type-only import (`EditorPlaybackQualityPort` from `timbrePanelView.ts`).

| Lazy Slot | Loaded Views & Value Helpers | Activation Trigger | DOM Host & Anchor |
| :--- | :--- | :--- | :--- |
| **`arrange`** | LeftDock, NotationPalette, RightInspector, LinterRail, TokenView, MicroHud, DslStrip, GhostDiff | Arrange with score, or `MiniDslStrip` focus | `main` (before/after workspace), `workspace`, `.jiwa-app` |
| **`agentModal`** | `AgentBridgeModalView` | `agentModalOpen` or `AgentModal` focus | `.jiwa-app` comment anchor |
| **`timbrePanel`** | `TimbrePanelView` | `timbrePanelOpen` (Rehearse or Arrange) | Docked in inspector or `.jiwa-app` anchor |
| **`shareSheet`** | `ShareSheetView` and `StemExportTarget` | `activePopover === "share-sheet"` with score | `.jiwa-app` comment anchor |
| **`commandPalette`** | `CommandPaletteView` | `focusScope === "CommandPalette"` | `.jiwa-app` comment anchor |
| **`shortcutModal`** | `ShortcutModalView` | `shortcutModalOpen` | `.jiwa-app` comment anchor |
| **`emptyPreset`** | `EmptyPresetView` and `HeroAuditionCadence` | `substate === "EmptyPresetPicker"` | `.jiwa-workspace` comment anchor |

- **Comment anchors (Zero wrapper divs):** Place `document.createComment(...)` markers inside `.jiwa-main`, `.jiwa-workspace`, and `.jiwa-app` so late-mounted views insert in canonical CSS and z-index order while preserving exact `main.children` (`["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]`) and direct `.jiwa-app` parent checks.
- **Independent Timbre & `ac27` decoupling (`arrangeRightInspectorView.ts`):** Introduce a structural `DockableTimbrePanel` interface, keep constructor prop `timbrePanel` optional for backwards compatibility, and add `attachTimbrePanel(panel)`. Opening Timbre in Rehearse mounts it floating in `.jiwa-app` with zero Arrange downloads; loading Arrange docks it seamlessly, and returning to Rehearse reparents it back to `.jiwa-app` regardless of load order.
- **Deferred focus, quality sync & anti-retry-storm safety:** Store pending `FocusScopeElement` intents and apply `.focus()` only after `view.render(latestSnap)` completes and only if `latestSnap.focusScope` still matches (preventing focus theft after Escape). Subscribe to `pbQuality.onQualityModeChange` only when Timbre loads, immediately sync current mode, and unsubscribe on dispose. Track rising-edge slot demand (`wasNeeded`) so a failed offline chunk never triggers a 60fps retry storm during `PlayheadTick`.
- **Deterministic mount & test barrier:** Expose `whenPanelsSettled(): Promise<void>` on `EditorShell` (looping over active in-flight panel promises until empty) and await active boot loads at the end of `mount()`. Rehearsal `#s=` boot activates zero lazy slots and resolves immediately with zero dynamic imports.

### Decision 5: Existing Suite Impact & Deterministic Test Strategy (`lazyStudioPanels.test.ts`)

Auditing all nine web test suites confirmed only two existing files instantiate `EditorShell` and need lazy-settle updates: 12 of 26 tests in `editorShell.test.ts` and 1 test (`TU4-04`) in `timbre.test.ts`. All other suites (`arrangeErgonomicsViews`, `shareSheetView`, `agentBridgeUi`, `chromeViews`, `naturalStudioPlayback`, `valueObjects`, `agentContracts`) have zero timing impact.

- **Zero-flake settle helper:** Cold first-time Vitest dynamic `import()` crosses async transform macrotasks where fixed microtask loops flake. Impacted tests in `editorShell.test.ts` and `timbre.test.ts` will await `shell.whenPanelsSettled()` after triggering lazy panels while adjusting four eager-presence assertions to verify true pre-trigger deferral (`null` before click or open).
- **Dedicated lazy-panel unit suite (`lazyStudioPanels.test.ts`):** Uses injected deferred loader spies to test eight scenarios deterministically: single-flight deduplication (`T1`), mid-flight `dispose()` cancellation (`T2`), chunk-load failure and rising-edge recovery (`T3`), bidirectional Timbre/Inspector `ac27` docking in both load orders (`T4a`/`T4b`), deferred `FocusScopeElement` restoration and Escape cancellation (`T5`), `LazyAgentBridgeAdapter` lifecycle (`T6`), lazy `StemExportPort` busy/error/dispose handling (`T7`), and mobile `#s=` rehearsal zero-lazy-load invariant (`T8`).

---

## 3. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Deterministic 10-chunk Vite split and barrel-retention fixes meeting 160 KB / 60 KB entry budget |
| **US-2** | **P0** | Phase 1 | Lean live playback runtime decoupling offline WAV stem exporters behind lazy single-flight loader |
| **US-3** | **P0** | Phase 2 | Zero-eager `LazyAgentBridgeAdapter` keeping `ports.ts` untouched with proactive modal warming |
| **US-4** | **P0** | Phase 2 | `LazyStudioPanels` coordinator, comment anchors, deferred focus, and independent `TimbrePanelView` docking |
| **US-5** | **P0** | Phase 2 | `EditorShell` lazy integration, `whenPanelsSettled()` barrier, and mobile `#s=` zero-lazy-load boot |
| **US-6** | **P0** | Phase 3 | Deterministic unit verification suite (`T1`-`T8`), existing test updates, and 4/7 oracle advancement |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the independent verification contract for `qa-agent` and `seit-agent`.

- **AC-1 (US-1 — Entry Bundle Budget & Acyclic Chunk Topology):** `npm --prefix web run build` exits `0` with zero Rollup circular-chunk warnings, emits `>= 4` JS chunks in `web/dist/assets/` (targeting 10 chunks including explicit `contracts`, `engraver`, `playback`, `editor-domain`, `arrange`, `agent`, `share-stem`, `modals`, `timbre`), keeps `index-*.js <= 163,840 B` raw (`<= 160 KB`) and `<= 61,440 B` gzipped (`<= 60 KB`), and contains zero statically inlined `demoAbideWithMe.json` strings.
- **AC-2 (US-1, US-5 — Mobile `#s=` Rehearsal Zero-Lazy-Load Invariant):** Static imports of `index-*.js` and its cold-boot closure include only `contracts`, `editor-domain`, `engraver`, and `playback` (zero static edges to `arrange`, `agent`, `timbre`, `share-stem`, or `modals`). Mounting `EditorShell` with a mobile `#s=` rehearsal hash triggers `0` dynamic imports across all seven lazy slots (including `OnCanvasTokenView`) across mount, spotlight switching, playback, and playhead ticks.
- **AC-3 (US-1, US-4 — Barrel & Runtime Value-Import Elimination):** `web/src/main.ts` imports `WasmScoreCoreClient` directly from `./core-client/wasmClient` and live playback directly from `./playback/liveRuntime`, with zero static imports of `WasmMcpClient`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`, `stemExporter`, or `naturalStemRenderer`. `web/src/editor/adapters/editorShell.ts` has zero static runtime imports from any of the 14 lazy view files (including `StemExportTarget`, `HeroAuditionCadence`, and type-only `EditorPlaybackQualityPort`).
- **AC-4 (US-2 — Lean Live Playback Runtime & Barrel Compatibility):** `web/src/playback/liveRuntime.ts` has zero static imports of `stemExporter.ts` or `naturalStemRenderer.ts`, exports `createLiveWebAudioPlaybackRuntime()` returning `{ player, loadStemExporter }`, caches `loadStemExporter()` single-flight with transient-error recovery, and routes renders by live `player.getQualityMode()`. `web/src/playback/index.ts` remains 100% backwards-compatible for `createWebAudioPlaybackRuntime()` and `createWebAudioPlayer()` with zero cold-boot fetches or `AudioContext` creation.
- **AC-5 (US-3 — `LazyAgentBridgeAdapter` Lifecycle & Warming):** `LazyAgentBridgeAdapter` implements `AgentBridgePort` with zero eager imports of MCP/BYOK/Bridge modules. Pre-load `validateReply()` and `compileProposedPlayback()` return typed `AgentErrorVO` without throwing; concurrent `ensureLoaded()` calls invoke the loader once and recover after failure; `composeWithByok()` awaits `ensureLoaded()` and checks `AbortSignal` before and after loading; `dispose()` cleans up late-arriving MCP handles; `EditorShell` warms `ensureLoaded()` when `agentModalOpen` opens and awaits warming inside `ValidateAgentReply` if not yet loaded.
- **AC-6 (US-4 — `LazyStudioPanels` Single-Flight, Disposal & Anti-Retry-Storm):** Rapid consecutive renders or clicks invoke each lazy slot loader once and render the latest snapshot upon resolution. Calling `dispose()` mid-import mounts `0` DOM nodes, invokes `0` `render()`/`focus()` callbacks, and emits `0` errors or unhandled rejections. A chunk load rejection resets the slot cleanly, notifies `onLoadError` without retrying on 60fps `PlayheadTick` renders, and succeeds on the next rising-edge trigger.
- **AC-7 (US-4 — Independent `TimbrePanelView` & `ac27` Docking):** `ArrangeRightInspectorView` accepts optional `timbrePanel?: DockableTimbrePanel | null` and exposes `attachTimbrePanel(panel)`. Opening Timbre in Rehearse invokes `0` Arrange loaders, mounts `timbre-panel` floating in `.jiwa-app`, syncs initial and external `pbQuality` changes, and unsubscribes on dispose. Switching between Arrange and Rehearse docks and reparents `timbre-panel` cleanly in both load orders (Timbre-first and Arrange-first).
- **AC-8 (US-4, US-5 — Comment-Anchor DOM Order & Deferred Focus):** Comment anchors preserve exact `main.children` order (`["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]`) once Arrange loads, workspace order (`[tokenView, emptyView, viewport]`), and direct `.jiwa-app` parenting for floating modals, `share-sheet`, and floating `timbre-panel`. Deferred `FocusScopeElement` (`CommandPalette`, `AgentModal`, `MiniDslStrip`) calls `render(latestSnap)` before `focus()` and skips focusing if `focusScope` changed before resolution.
- **AC-9 (US-2, US-5 — Dual Sync/Async `StemExportPort` Wiring):** `EditorShellDeps` supports both `stemExporter` and `loadStemExporter`; omitting both hides `share-audio-slot` with `0` buttons. With a resolved sync exporter, stem export preserves synchronous behavior; with `loadStemExporter`, first click sets `aria-busy="true"` immediately, blocks concurrent clicks, caches the exporter on resolve, downloads the WAV, clears busy state on load error with `0` `console.error` (allowing retry), and cancels download if disposed mid-load.
- **AC-10 (US-3, US-6 — ISP Invariant, Frozen Contracts & Cold-Boot Gate):** `web/src/editor/domain/ports.ts` remains completely untouched with exact `15` `export interface` blocks (`<= 4` methods each) and exact `3` methods on `AgentBridgePort`. `web/src/contracts/playback.ts` remains completely untouched, and `gate2Parity.test.ts` continues passing the `< 300ms` WASM cold-boot latency budget.
- **AC-11 (US-6 — Deterministic Verification Suite & Zero Regressions):** New `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` covers scenarios `T1` through `T8` via deferred loader spies, and impacted tests in `web/src/editor/__tests__/editorShell.test.ts` and `web/src/editor/timbre.test.ts` use `whenPanelsSettled()` while preserving every behavioral contract. `npm --prefix web run typecheck && npm --prefix web run test` exits `0` with zero regressions.
- **AC-12 (US-6 — Goal Oracle & Charter Path Guardrails):** `./scripts/goal-fast-boot-secular-demo-oracle.sh` reports `4/7` checks passing (`57.14%`: `check:go-core-zero-regression`, `check:secular-ode-to-joy-demo-asset`, `check:entry-js-bundle-budget-and-code-splitting`, `check:web-typecheck-and-unit-tests`). All modified and added files stay strictly within Charter Allowed Paths with zero edits to Forbidden or Protected paths.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain & Internal Implementation Phases

All target files belong to one cohesive frontend build and adapter module graph sharing `vite.config.ts`, `main.ts`, `playback/liveRuntime.ts`, and `editorShell.ts`. Executing as **one bounded domain** (`web-code-split-lazy-studio`) across three ordered phases prevents cross-branch merge conflicts while keeping each layer independently verifiable.

| Phase | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `web/vite.config.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/core-client/wasmMcpClient.ts` | 10-chunk `manualChunks`, lean live runtime with lazy `loadStemExporter`, pure `TextEncoder` init |
| **Phase 2** | `web/src/main.ts`, `web/src/editor/adapters/{lazyAgentBridgeAdapter,lazyStudioPanels,arrangeRightInspectorView,editorShell}.ts` | Zero-eager entrypoint, lazy agent bridge, 7-slot panel coordinator, decoupled inspector docking |
| **Phase 3** | `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/src/editor/timbre.test.ts` | Deterministic `T1`-`T8` lazy suite, `whenPanelsSettled()` updates, 4/7 oracle verification |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Entry Bundle (Raw)** | `web/dist/assets/index-*.js` raw bytes | ~88-94 KB | `<= 163,840 B` (160 KB) |
| **Entry Bundle (Gzip)** | `web/dist/assets/index-*.js` gzip-9 bytes | ~24-27 KB | `<= 61,440 B` (60 KB) |
| **Chunk Topology** | Split JS chunk count and cycles | 10 chunks, 0 cycles | `>= 4` chunks, 0 cycles |
| **Mobile Rehearsal Boot** | Lazy chunk fetches on `#s=` hash | 0 lazy chunks | 0 Arrange/Agent/Modal fetches |
| **Cold Boot Latency** | Gate #2 WASM cold-boot benchmark | `< 300ms` | `< 300ms` (`gate2Parity.test.ts`) |
| **Goal Oracle** | `goal-fast-boot-secular-demo-oracle.sh` | 4/7 checks (57.14%) | Zero regression on Checks 1, 2, 5 |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Use Vite and Rollup's native ES module `manualChunks` plus standard browser dynamic `import()` rather than introducing a third-party module federation layer, custom script loader, or framework router. This adds zero external runtime dependencies, keeps offline builds deterministic, and preserves `base: "./"` subpath portability.
- **Explicit Build-Time Asset Hashing (12-Factor & `AGENTS.md`):** Preserve Vite's content-hashed asset filenames and existing `__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, and `__JIWA_DEMO_HASH__` compile-time defines so JS-to-WASM and JS-to-demo cache coherence holds behind CDNs and upcoming Epic 3 Service Worker caches.
- **Strict Option B Separation:** Keep musical semantics untouched in `pkg/core/**`, domain state transitions untouched in `web/src/editor/domain/**`, and lazy chunk loading isolated strictly inside `web/src/editor/adapters/`, `web/src/playback/liveRuntime.ts`, `web/src/main.ts`, and `web/vite.config.ts`.

### Explicit Out-of-Scope Guardrails (Deferred to Epics 3–4)

- **Epic 3:** Immutable Cache API / Service Worker caching for `jiwa-core.wasm`, `wasm_exec.js`, and Verovio assets (`web/public/sw.js` or `web/src/core-client/assetCache.ts`, Oracle Check 4).
- **Epic 4:** Playwright dual-viewport Desktop (1440x900) and Mobile (390x844) parity and lazy-chunk network E2E (`web/e2e/fast-boot-and-secular-demo.spec.ts`, Oracle Checks 6 and 7).
- **Protected & Forbidden Paths (Zero Edits):** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, and `go.sum`.
