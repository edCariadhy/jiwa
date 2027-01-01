# 01. Destination Document — `code-split-entry-bundle-and-lazy-studio-chunks`

> **Epic:** `code-split-entry-bundle-and-lazy-studio-chunks` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, `.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`, Vertical Epic 2 of 4)  
> **Workflow Track:** `--type fast` (focused web build & adapter code-splitting slice: Vite `manualChunks` + on-demand dynamic `import()` for Arrange/Agent/Studio/Modal/StemExport modules, lazy `AgentBridgePort` & `StemExportPort` wiring, and unit tests)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `fast-boot-dual-viewport-and-secular-demo` (`.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`)
- **Rationale:** Entry chunk `index-*.js` is currently `514,517 B` raw (`502.5 KB`) / `140,029 B` gzip (`136.7 KB`) — more than 3× over the `<= 163,840 B` raw (`<= 160 KB`) / `<= 61,440 B` gzip (`<= 60 KB`) budget — with only `2` JS chunks (`index-*.js` + `onCanvasTokenView-*.js`). Both `main.ts` and `EditorShell` statically import all Arrange/Agent/Studio/Modal views, `WasmMcpClient`/`ByokComposeAdapter`, offline WAV stem exporters, and full `playback`/`engraver`/`editor-domain` subsystems into one monolithic entry chunk. Combining true on-demand dynamic `import()` boundaries for Arrange/Agent/Studio/Modal/StemExport modules with deterministic Vite `manualChunks` for core runtime subsystems unblocks `check:entry-js-bundle-budget-and-code-splitting` (`42.86% -> 57.14%`), ensures mobile `#s=` rehearsal boot downloads `0` Arrange/Agent chunks, and establishes clean chunk boundaries ahead of Epic 3's Service Worker cache and Epic 4's Playwright lazy-chunk E2E suite.

## Target Paths

- `web/vite.config.ts`
- `web/src/main.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/lazyStudioPanels.ts`
- `web/src/editor/adapters/lazyAgentBridgeAdapter.ts`
- `web/src/playback/index.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`

## Verification Criteria

- `npm --prefix web run build` succeeds and emits `>= 4` split JS chunks in `web/dist/assets/` with entry chunk `index-*.js <= 163,840 B` raw (`<= 160 KB`) and `<= 61,440 B` gzipped (`<= 60 KB`), with zero statically inlined `demoAbideWithMe.json`.
- Heavy Arrange, Agent, and Studio modules (`AgentBridgeModalView` + `ByokComposeAdapter` + `BrowserAgentBridgeAdapter` + `WasmMcpClient`, `ArrangeLeftDockView` + `ArrangeNotationPaletteView`, `ArrangeRightInspectorView`, `ChoralLinterRailView`, `GhostDiffBarView`, `MiniDslStripView`, `CursorMicroHudView`, `OnCanvasTokenView`, `TimbrePanelView`, `ShareSheetView` + `PureStemExporter`/`NaturalStudioStemExporter`, `CommandPaletteView`, `ShortcutModalView`, `EmptyPresetView`) are dynamically imported strictly on demand so mobile `#s=` rehearsal boot downloads `0` Arrange/Agent chunks.
- `npm --prefix web run typecheck` and `npm --prefix web run test` pass with zero regressions, preserving the 15-interface ISP invariant in `web/src/editor/domain/ports.ts` and Gate #2 `< 300ms` cold-boot latency budget.
- `./scripts/goal-fast-boot-secular-demo-oracle.sh` passes `check:entry-js-bundle-budget-and-code-splitting` in addition to `check:go-core-zero-regression`, `check:secular-ode-to-joy-demo-asset`, and `check:web-typecheck-and-unit-tests` (4/7 checks, metric `>= 57.14%`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
1. **Monolithic Entry Bundle (`514.5 KB` raw / `140.0 KB` gzip):** `web/vite.config.ts` sets `manualChunks: undefined`, and `web/src/main.ts` + `web/src/editor/adapters/editorShell.ts` statically import every Arrange panel, Agent Studio / BYOK / MCP bridge, offline WAV stem exporter (`stemExporter.ts`, `naturalStemRenderer.ts`), modal view, and core runtime engine into a single `index-*.js` entry bundle.
2. **Wasted Download & Parse on Mobile `#s=` Rehearsal Links:** Opening a WhatsApp `#s=` rehearsal link on mobile only needs the Rehearse viewport, header, and Rehearse dock, yet today the browser must download and parse Arrange docks/inspectors, `AgentBridgeModalView`, `ByokComposeAdapter`, `WasmMcpClient`, `TimbrePanelView`, `ShareSheetView`, WAV stem renderers, `CommandPaletteView`, `ShortcutModalView`, and even an unconditional `await import("./onCanvasTokenView")` during `EditorShell.mount()`.
3. **Eager Composition Root Coupling:** `main.ts` constructs `WasmMcpClient`, `ByokComposeAdapter`, and `BrowserAgentBridgeAdapter` before `shell.mount()`, and `createWebAudioPlaybackRuntime()` in `web/src/playback/index.ts` eagerly constructs `createPureStemExporter()` and `createNaturalStemExporter()`, pinning both stacks into the initial entry graph.

### Target Outcome & Measurable Exit Criteria
Split the web production bundle into a lean entry chunk (`<= 160 KB` raw / `<= 60 KB` gzip) plus cleanly bounded parallel subsystem chunks and true on-demand lazy Studio/Arrange/Agent/Modal/StemExport chunks, without breaking any port contracts, synchronous UI interactions, or cold-boot latency gates.

- **Measurable Exit Criteria:**
  1. **Bundle Budget & Chunk Topology (`web/vite.config.ts`, `web/dist/assets/`):**
     - `npm --prefix web run build` emits `>= 4` JS chunks in `web/dist/assets/`.
     - Entry chunk `index-*.js` is `<= 163,840 B` raw (`<= 160 KB`) and `<= 61,440 B` gzipped (`<= 60 KB`) — targeting `~80–120 KB` raw (`~25–40 KB` gzip) to leave headroom for Epic 3's Service Worker / asset cache registration.
     - Zero statically inlined `demoAbideWithMe.json` content in `web/dist/assets/`.
     - Deterministic `manualChunks` in `web/vite.config.ts` isolate always-needed runtime subsystems (`engraver`, `playback` excluding lazy stem exporters, and `editor-domain` / `contracts`) into independently cacheable ES module chunks while letting dynamic `import()` boundaries emit dedicated lazy chunks for Arrange, Agent, Timbre, Share/StemExport, and Overlay Modals.
  2. **Zero-Eager-Import Lazy Studio & Agent Adapters (`lazyStudioPanels.ts`, `lazyAgentBridgeAdapter.ts`, `editorShell.ts`, `main.ts`, `playback/index.ts`):**
     - `web/src/main.ts` has zero static imports of `WasmMcpClient`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`, `stemExporter`, or `naturalStemRenderer`.
     - `LazyAgentBridgeAdapter` (`web/src/editor/adapters/lazyAgentBridgeAdapter.ts`) implements `AgentBridgePort` with zero eager imports, preloading `WasmMcpClient` + `ByokComposeAdapter` + `BrowserAgentBridgeAdapter` on demand when Agent Studio opens or `composeWithByok` is invoked.
     - `LazyStudioPanels` (`web/src/editor/adapters/lazyStudioPanels.ts`) coordinates single-flight, idempotent dynamic `import()` + DOM mounting for:
       - **Arrange cluster** (`ArrangeLeftDockView`, `ArrangeRightInspectorView`, `ChoralLinterRailView`, `GhostDiffBarView`, `MiniDslStripView`, `CursorMicroHudView`, `OnCanvasTokenView`) — loaded only when entering Arrange posture.
       - **Agent modal** (`AgentBridgeModalView`) — loaded only when `agentModalOpen` becomes true (coordinating `LazyAgentBridgeAdapter.ensureLoaded()`).
       - **Timbre panel** (`TimbrePanelView`) — loaded independently when `timbrePanelOpen` becomes true in either Rehearse or Arrange posture (and attached to `ArrangeRightInspectorView` if both are present).
       - **Share & WAV Stem Export** (`ShareSheetView` + lazy `StemExportPort` backed by `stemExporter.ts` / `naturalStemRenderer.ts`) — loaded only when `shareSheetOpen` becomes true or WAV stem export is triggered.
       - **Overlay modals & fallback** (`CommandPaletteView`, `ShortcutModalView`, `EmptyPresetView`) — loaded only when their respective modal/fallback state activates.
     - Mobile `#s=` rehearsal boot triggers `0` dynamic imports for Arrange, Agent, Timbre, Share/StemExport, or Overlay Modal chunks.
  3. **Contract & Verification Gates:**
     - `web/src/editor/domain/ports.ts` remains untouched at exact `15` `export interface` blocks (`<= 4` methods each), and `web/src/contracts/playback.ts` (`StemExportPort`) remains backwards-compatible.
     - `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` and updated `web/src/editor/__tests__/editorShell.test.ts` cover single-flight deduplication, `this.disposed` cancellation safety, chunk-load error recovery, `LazyAgentBridgeAdapter` pre-load/post-load behavior, and zero eager Arrange/Agent loads on `#s=` rehearsal boot.
     - `npm --prefix web run typecheck`, `npm --prefix web run test`, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` pass `4/7` checks (`>= 57.14%`): `check:go-core-zero-regression`, `check:secular-ode-to-joy-demo-asset`, `check:entry-js-bundle-budget-and-code-splitting`, and `check:web-typecheck-and-unit-tests`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single cohesive web build and adapter code-splitting slice confined to `web/vite.config.ts`, `web/src/main.ts`, `web/src/playback/index.ts`, `web/src/editor/adapters/`, and unit tests. Zero Go core (`pkg/core/`), `contracts/`, `ports.ts`, or CSS visual changes.
- **`dev_needed: true` | `fe_needed: true`**: Requires Vite `manualChunks` configuration, `LazyStudioPanels` and `LazyAgentBridgeAdapter` modules, `playback/index.ts` lazy stem-exporter decoupling, `EditorShell` lazy mount/render integration, and Vitest coverage.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. `EditorSession` already owns all posture, modal, and playback state transitions; lazy panel loading is pure single-flight promise memoization guarded by `this.disposed`, not a domain lifecycle or approval workflow.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code quantitative audit of `web/dist/assets/`, `web/src/` module byte budgets, `web/src/main.ts`, `web/src/playback/index.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/domain/ports.ts`, and `web/src/contracts/playback.ts` surfaced **five concrete engineering constraints**:

1. **Bundle Math Falsification — Dynamic Imports Alone Cannot Hit `<= 160 KB` Raw:**
   - *Empirical finding:* Total non-test TS source in `web/src/` is `1,237 KB` producing `514.5 KB` minified JS (`~0.42×` ratio): `editor/adapters` (`300.5 KB` TS / `~126 KB` min), `editor/domain` (`301.3 KB` TS / `~127 KB` min), `playback` (`325.6 KB` TS / `~137 KB` min), `engraver` (`147.6 KB` TS / `~62 KB` min), `contracts` (`48.4 KB` TS / `~20 KB` min), `core-client` (`29.7 KB` TS / `~12.5 KB` min). Dynamically importing only the on-demand Arrange/Agent/Modal/StemExport modules removes `~85–95 KB` minified JS, leaving `index-*.js` at `~420 KB` raw (`~115 KB` gzip) — still `2.6×` over the `160 KB` raw / `60 KB` gzip budget.
   - *Decision:* Pair **true on-demand `import()`** (for Arrange, Agent, Timbre, Share/StemExport, and Overlay Modals so mobile `#s=` rehearsal downloads `0` of them) with **deterministic `vite.config.ts` `manualChunks`** isolating `engraver`, live `playback` (excluding lazy stem exporters), and `editor-domain`/`contracts` into parallel-loaded, independently cacheable chunks. That brings `index-*.js` down to `~80–120 KB` raw (`~25–40 KB` gzip) with safe headroom.
2. **Synchronous `AgentBridgePort` & `StemExportPort` Signatures:**
   - *Empirical finding:* `AgentBridgePort.validateReply()` and `compileProposedPlayback()` in `web/src/editor/domain/ports.ts:138-145` are synchronous, and `StemExportPort.renderStem()` in `web/src/contracts/playback.ts:152-154` is synchronous. Naively making them async would break `ports.ts`, `contracts/playback.ts`, and existing tests.
   - *Decision:* Keep both contracts unchanged. `LazyAgentBridgeAdapter` exposes `ensureLoaded(): Promise<void>` triggered when `AgentBridgeModalView` opens (and awaited inside `composeWithByok()`), while `validateReply`/`compileProposedPlayback` delegate to the warmed instance (returning a typed `AgentErrorVO` if ever invoked before load). For WAV stem export, `playback/index.ts` keeps `createWebAudioPlaybackRuntime()` backwards-compatible for existing tests while exposing a lean live-player runtime + lazy `loadStemExporter()` factory for `main.ts` / `EditorShellDeps`, so `handleStemExport` awaits the lazy exporter while displaying the existing busy state.
3. **`ArrangeRightInspectorView` ↔ `TimbrePanelView` DOM Coupling:**
   - *Empirical finding:* `editorShell.ts:367-373` passes `this.timbrePanel` into `new ArrangeRightInspectorView(...)`, yet `TimbrePanelView` is also opened directly in Rehearse mode (`timbrePanelOpen`) when Arrange mode is never entered.
   - *Decision:* Load `TimbrePanelView` independently from the Arrange cluster. When `ArrangeRightInspectorView` loads later, it attaches to the timbre panel slot if/when `TimbrePanelView` is loaded, ensuring opening Timbre in Rehearse never pulls the Arrange chunk.
4. **Unconditional `await import("./onCanvasTokenView")` During `EditorShell.mount()`:**
   - *Empirical finding:* `editorShell.ts:326` currently awaits `import("./onCanvasTokenView")` unconditionally inside `mount()`, forcing an extra chunk fetch on mobile `#s=` rehearsal links where on-canvas token editing is unused.
   - *Decision:* Defer `OnCanvasTokenView` loading into the Arrange cluster so `#s=` rehearsal boot never downloads it.
5. **Async Panel Hydration, `this.disposed` Safety & Unit Test Determinism:**
   - *Empirical finding:* Existing `editorShell.test.ts` cases dispatch modal/posture actions and assert rendered DOM state; async `import()` calls could cause race conditions, duplicate DOM mounts on rapid re-renders, or post-dispose mutations if unmanaged.
   - *Decision:* Implement single-flight promise memoization per panel in `LazyStudioPanels`, check `this.disposed` before every DOM attachment or re-render, re-render the panel with the latest `this.session.snapshot()` immediately upon load resolution, and support clean async flush / optional loader overrides in unit tests.

---

## Nominated Research Council Experts

`nominated_personas: ["frontend-bundle-performance-architect", "typescript-ports-and-adapters-architect", "qa-verification-engineer"]`

1. **`frontend-bundle-performance-architect`**: Audits the Vite/Rollup `manualChunks` topology and dynamic `import()` chunk boundaries to guarantee `index-*.js <= 160 KB` raw / `<= 60 KB` gzip, zero circular chunk dependencies, and `0` Arrange/Agent/StemExport chunk fetches on mobile `#s=` rehearsal boot.
2. **`typescript-ports-and-adapters-architect`**: Reviews `LazyStudioPanels`, `LazyAgentBridgeAdapter`, `playback/index.ts` lazy stem-exporter decoupling, and `EditorShell` wiring to ensure `web/src/editor/domain/ports.ts` stays at exact `15` `export interface` blocks (`<= 4` methods each) and synchronous `AgentBridgePort`/`StemExportPort` contracts remain unbroken.
3. **`qa-verification-engineer`**: Reviews `lazyStudioPanels.test.ts` and `editorShell.test.ts` coverage (single-flight deduplication, `this.disposed` cancellation, load-error fallback, and zero-Arrange rehearsal boot) and validates the 4/7 oracle pass bar (`check:entry-js-bundle-budget-and-code-splitting` + existing 3 checks).
