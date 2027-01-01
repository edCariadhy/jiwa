# 05b. Implementation Task DAG — `web-code-split-lazy-studio` (`code-split-entry-bundle-and-lazy-studio-chunks`)

> **Epic:** `code-split-entry-bundle-and-lazy-studio-chunks` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-code-split-lazy-studio` *(single cohesive Wave 1 domain, 7 dependency-ordered tasks across 3 internal phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/vite.config.ts`, `web/src/core-client/wasmMcpClient.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/main.ts`, `web/src/editor/adapters/lazyAgentBridgeAdapter.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/src/editor/timbre.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/src/engraver/**`, `web/e2e/**`, `web/public/jiwa-core.wasm`, `web/public/sw.js`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Phase | Title | `deps` | Key Deliverables |
| :--- | :---: | :--- | :--- | :--- |
| **`CSL-01`** | Phase 1 | Deterministic 10-Chunk Vite `manualChunks` & Pure `wasmMcpClient` Init (`AC-1`, `AC-3`) | `[]` | Normalized priority `manualChunks(id)` in `web/vite.config.ts`; lazy `getUtf8Encoder()` in `web/src/core-client/wasmMcpClient.ts` |
| **`CSL-02`** | Phase 1 | Lean Live Playback Runtime & Lazy Single-Flight `loadStemExporter()` (`AC-4`) | `[]` | `web/src/playback/liveRuntime.ts` with zero static stem-exporter imports; backwards-compatible `web/src/playback/index.ts` delegating player core |
| **`CSL-03`** | Phase 2 | Ontology-Safe `LazyAgentBridgeAdapter` (`AC-5`, `AC-10`) | `["CSL-01"]` | `web/src/editor/adapters/lazyAgentBridgeAdapter.ts` implementing `AgentBridgePort` with DIP `loadMcpBridge` (**zero `core-client` imports**), pre-load `AgentErrorVO`, abort guards, and mid-load dispose cleanup |
| **`CSL-04`** | Phase 2 | Decouple `ArrangeRightInspectorView` & Implement `LazyStudioPanels` Coordinator (`AC-6`, `AC-7`, `AC-8`) | `[]` | `DockableTimbrePanel` + `attachTimbrePanel()` in `arrangeRightInspectorView.ts`; `SingleFlightSlot<T>`, `DeferredFocusIntent`, comment anchors, 7 lazy slots, lazy `pbQuality` sync, and `whenSettled()` in `lazyStudioPanels.ts` |
| **`CSL-05`** | Phase 2 | Wire Zero-Eager `main.ts` & Lazy `EditorShell` (`AC-2`, `AC-3`, `AC-5`, `AC-8`, `AC-9`) | `["CSL-02", "CSL-03", "CSL-04"]` | Direct `./core-client/wasmClient` + `./playback/liveRuntime` + DIP `loadMcpBridge` in `main.ts`; strip all 14 lazy view imports from `editorShell.ts`; dual sync/async `StemExportPort`, proactive Agent warming, `whenPanelsSettled()`, and `#s=` zero-lazy-load boot |
| **`CSL-06`** | Phase 3 | Deterministic Lazy-Panel Unit Suite (`T1`–`T8`) & Impacted Shell/Timbre Tests (`AC-2`, `AC-5`–`AC-9`, `AC-11`) | `["CSL-05"]` | New `lazyStudioPanels.test.ts` (`T1`–`T8` via `createDeferred<T>()` spies); `whenPanelsSettled()` & pre-trigger deferral assertions in `editorShell.test.ts` and `timbre.test.ts` |
| **`CSL-07`** | Phase 3 | Full Bundle DAG Audit, Ontology Check, Gate #2, Core Regression & `4/7` Oracle Certification (`AC-1`–`AC-12`) | `["CSL-06"]` | `npm --prefix web run build` (10 chunks, 0 cycles, `index-*.js <= 160 KB` raw / `<= 60 KB` gzip, 0 lazy chunks in cold closure), `typecheck`, `test`, `gate2Parity`, `bizwf ontology check --json`, `go test -race`, `./scripts/goal-fast-boot-secular-demo-oracle.sh` (`4/7`, `57.14`), clean Charter diff |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Ontology Law (`docs/ontology.cue`):** `web_editor` has `allowed_imports: ["web_contracts"]`. **Never** import `wasmMcpClient` or anything from `web/src/core-client/**` inside `web/src/editor/**`. Inject `loadMcpBridge` from `web/src/main.ts` (composition root outside domain boxes).
2. **Frozen Contracts & ISP Ratchets:** Keep `web/src/editor/domain/ports.ts` (exact `15` `export interface` blocks, `<= 4` methods each; `AgentBridgePort` exact `3` methods), `web/src/editor/domain/editorSession.ts`, `web/src/contracts/playback.ts` (`StemExportPort`), and `docs/ontology.cue` **100% untouched** (`git diff --exit-code`).
3. **Craft Ceilings (`coding-ontology/v1`):** Every new function/method `<= 50` LOC, nesting `<= 3`, flat early-return guard clauses, new files `<= 500` LOC, consumer-owned interfaces `<= 4` methods, zero `any`, zero anemic `0`-method classes.
4. **Zero-Flake Test Discipline (`03c-test-fixtures.md`):** Never use `setTimeout` or hardcoded microtask loops to wait for lazy dynamic `import()` in tests. Always use `createDeferred<T>()` loader spies in `lazyStudioPanels.test.ts` and `await shell.whenPanelsSettled()` in `editorShell.test.ts` and `timbre.test.ts`.
5. **Oracle Side-Effect Guard (`web/public/jiwa-core.wasm`):** Check 1 of `./scripts/goal-fast-boot-secular-demo-oracle.sh` overwrites `web/public/jiwa-core.wasm`, which is **outside** Charter Allowed Paths. Always restore it via `git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true` after running the oracle so `git diff` stays strictly inside Allowed Paths.

---

## 3. Detailed Task Specifications

### `CSL-01` — Deterministic 10-Chunk Vite `manualChunks` & Pure `wasmMcpClient` Init (`AC-1`, `AC-3`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/vite.config.ts` *(modify — replace `manualChunks: undefined` with pure 10-chunk priority matcher)*
  - `web/src/core-client/wasmMcpClient.ts` *(modify — make `TextEncoder` lazy via `getUtf8Encoder()`)*
- **Implementation Requirements:**
  - In `web/vite.config.ts`, define a pure `classifyManualChunk(rawId: string): string | undefined` helper normalizing backslashes (`rawId.replace(/\\/g, "/")`) and evaluating rules in strict priority order:
    1. `/src/contracts/` -> `"contracts"`
    2. `/src/playback/core/stemExporter` or `/src/playback/core/naturalStemRenderer` or `/src/editor/adapters/shareSheetView` -> `"share-stem"`
    3. `/src/core-client/wasmMcpClient` or `/src/core-client/mcpTypes` or `/src/editor/adapters/(agentBridgeModalView|browserAgentBridgeAdapter|byokComposeAdapter)` -> `"agent"`
    4. `/src/editor/adapters/(arrangeLeftDockView|arrangeNotationPaletteView|arrangeRightInspectorView|choralLinterRailView|ghostDiffBarView|miniDslStripView|cursorMicroHudView|onCanvasTokenView)` -> `"arrange"`
    5. `/src/editor/adapters/timbrePanelView` -> `"timbre"`
    6. `/src/editor/adapters/(commandPaletteView|shortcutModalView|emptyPresetView)` -> `"modals"`
    7. `/src/engraver/` -> `"engraver"`
    8. `/src/playback/` -> `"playback"`
    9. `/src/editor/domain/` -> `"editor-domain"`
    10. Anything else -> `undefined` (**never** return `"index"`).
  - Preserve `base: "./"`, `outDir: "dist"`, `assetsDir: "assets"`, default `modulePreload: true`, and all three `__JIWA_*_HASH__` `define` entries.
  - In `web/src/core-client/wasmMcpClient.ts`, replace module-scope `const UTF8_ENCODER = new TextEncoder();` with lazy `getUtf8Encoder()` so Rollup treats `wasmMcpClient.ts` as side-effect-free.
- **`oracle`:**
  ```bash
  ! grep -q 'manualChunks: undefined' web/vite.config.ts \
    && ! grep -q 'const UTF8_ENCODER = new TextEncoder' web/src/core-client/wasmMcpClient.ts \
    && npm --prefix web run typecheck \
    && npm --prefix web run test -- src/core-client/__tests__/wasmMcpClient.test.ts
  ```
- **`done_when`:** `web/vite.config.ts` classifies modules using the priority 10-chunk matcher (never returning `"index"`), `wasmMcpClient.ts` initializes `TextEncoder` lazily, and `typecheck` + `wasmMcpClient.test.ts` pass.

---

### `CSL-02` — Lean Live Playback Runtime & Lazy Single-Flight `loadStemExporter()` (`AC-4`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/playback/liveRuntime.ts` *(create — lean live player runtime + lazy `loadStemExporter()` + `createStudioLoaderOfflineResolver`)*
  - `web/src/playback/index.ts` *(modify — delegate core player wiring to `liveRuntime.ts` while keeping 100% backwards-compatible exports)*
- **Implementation Requirements:**
  - Create `web/src/playback/liveRuntime.ts` with **zero** static runtime imports of `./core/stemExporter` or `./core/naturalStemRenderer`:
    - Export `LiveWebAudioPlaybackRuntime` (`{ readonly player: PlaybackPort & PlaybackQualityPort; loadStemExporter(): Promise<StemExportPort> }`).
    - Export `createStudioLoaderOfflineResolver(loader: StudioSampleLoaderPort): OfflineStudioAssetResolverPort`.
    - Export `createLiveWebAudioPlayerCore(overrides?: Partial<PlaybackConfig>)` constructing `config`, `player`, and `studioSampleLoader` with **0** `fetch()` calls and **0** `AudioContext` creations on cold boot.
    - Export `createLiveWebAudioPlaybackRuntime(overrides?: Partial<PlaybackConfig>): LiveWebAudioPlaybackRuntime`:
      - `loadStemExporter()` uses single-flight promise memoization: concurrent calls invoke the dynamic `Promise.all([import("./core/stemExporter"), import("./core/naturalStemRenderer")])` loader exactly once and resolve to the exact same `StemExportPort` instance.
      - On rejection, clears `inFlight = null` in `catch`/`finally` (never caching the failure) so a subsequent call retries cleanly.
      - Resolved `StemExportPort` delegates `renderStem(req)` dynamically using live `player.getQualityMode() === "studio-samples"` (routing between `naturalExporter` sharing `studioSampleLoader` + `config.reverbWetGain` and `fastExporter`).
      - Optional internal/test seam (e.g., `loadStemExporterModules` override in an optional second helper or config) or clean Vitest spy support so transient-error recovery and quality-mode switching are deterministically testable.
  - Update `web/src/playback/index.ts` to re-export `createStudioLoaderOfflineResolver` from `./liveRuntime` and call `createLiveWebAudioPlayerCore(overrides)` inside `createWebAudioPlaybackRuntime()`, preserving **every** existing export (`createWebAudioPlaybackRuntime`, `createWebAudioPlayer`, `QualityAwareStemExporter`, etc.).
- **`oracle`:**
  ```bash
  ! grep -En '^import .*stemExporter|^import .*naturalStemRenderer' web/src/playback/liveRuntime.ts \
    && npm --prefix web run typecheck \
    && npm --prefix web run test -- naturalStudioPlayback stemExporter studioSampleAndReverb \
    && bizwf ontology check --json
  ```
- **`done_when`:** `web/src/playback/liveRuntime.ts` has zero static stem-exporter imports, implements single-flight unpoisoned `loadStemExporter()` with live quality routing, preserves 100% compatibility in `playback/index.ts`, and passes all playback tests + `bizwf ontology check`.

---

### `CSL-03` — Ontology-Safe `LazyAgentBridgeAdapter` (`AC-5`, `AC-10`)
- **`deps`:** `["CSL-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/lazyAgentBridgeAdapter.ts` *(create — `LazyAgentBridgeAdapter`, `DisposableMcpBridge`, `LazyAgentBridgeLoaders`, `WarmableAgentBridge`, `isWarmableAgentBridge`)*
- **Implementation Requirements:**
  - Create `web/src/editor/adapters/lazyAgentBridgeAdapter.ts` importing **only** from `../../contracts` and `../domain/ports` (**zero imports from `../../core-client/**`**!).
  - Implement `LazyAgentBridgeAdapter implements AgentBridgePort`:
    - Constructor takes `loaders: LazyAgentBridgeLoaders` (`loadMcpBridge` + optional `loadBridge` override for deterministic testing).
    - Default `loadInternal()` dynamically imports `./byokComposeAdapter` and `./browserAgentBridgeAdapter` in parallel with `loaders.loadMcpBridge()`, returning `{ bridge: new BrowserAgentBridgeAdapter(mcp, new ByokComposeAdapter()), dispose: () => mcp.dispose?.() }`.
    - `isLoaded(): boolean`: `false` until resolved; `false` after `dispose()`.
    - `ensureLoaded(): Promise<void>`:
      - Returns immediately if already loaded or disposed.
      - Single-flight memoized (`inFlight` shared across concurrent calls).
      - On rejection, records `lastLoadError`, clears `inFlight` in `finally`, and rethrows so callers/retries recover cleanly.
      - If `dispose()` was called mid-flight, immediately invokes `entry.dispose?.()` when `loadInternal()` resolves and does not store `loaded`.
    - `validateReply(req)` and `compileProposedPlayback(proposedScore, options)`:
      - When loaded: delegate synchronously to `this.loaded.bridge`.
      - When unloaded: never throw; if `this.lastLoadError !== null`, return typed `AgentErrorVO.create("bridge", "ErrBridgeLoadFailed", this.lastLoadError).toDTO()`; otherwise kick off `void this.ensureLoaded().catch(() => undefined)` and return typed `AgentErrorVO.create("bridge", "ErrBridgeNotReady", ...).toDTO()`.
    - `composeWithByok(req)`:
      - Check `req.signal?.aborted` **before** `ensureLoaded()` -> return `{ ok: false, error: AgentErrorVO.create("bridge", "ErrByokAborted", ...).toDTO() }`.
      - Await `this.ensureLoaded()` inside `try/catch` -> on error return `{ ok: false, error: AgentErrorVO.create("bridge", "ErrBridgeLoadFailed", ...).toDTO() }`.
      - Check `this.disposed || req.signal?.aborted` **after** `ensureLoaded()` -> return `{ ok: false, error: AgentErrorVO.create("bridge", "ErrByokAborted", ...).toDTO() }` without calling underlying bridge.
      - Delegate to `this.loaded.bridge.composeWithByok(req)`.
    - `dispose(): void`: marks `disposed = true`, invokes `this.loaded?.dispose?.()`, clears `this.loaded = null`.
  - Export `WarmableAgentBridge` type and `isWarmableAgentBridge(bridge)` type guard.
- **`oracle`:**
  ```bash
  ! grep -q 'core-client' web/src/editor/adapters/lazyAgentBridgeAdapter.ts \
    && git diff --exit-code -- web/src/editor/domain/ports.ts \
    && npm --prefix web run typecheck \
    && bizwf ontology check --json
  ```
- **`done_when`:** `lazyAgentBridgeAdapter.ts` has zero `core-client` imports, `ports.ts` is untouched, and `typecheck` + `bizwf ontology check` pass cleanly.

---

### `CSL-04` — Decouple `ArrangeRightInspectorView` & Implement `LazyStudioPanels` Coordinator (`AC-6`, `AC-7`, `AC-8`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/arrangeRightInspectorView.ts` *(modify — add `DockableTimbrePanel`, optional `timbrePanel`, optional `floatingAnchor`, and `attachTimbrePanel()`)*
  - `web/src/editor/adapters/lazyStudioPanels.ts` *(create — `SingleFlightSlot<T>`, `DeferredFocusIntent`, `createLazyPanelAnchors`, `LazyStudioPanels`, structural port types)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/arrangeRightInspectorView.ts`:
    - Remove `import type { TimbrePanelView } from "./timbrePanelView";`.
    - Export `DockableTimbrePanel` (`{ readonly root: HTMLElement; render(snap: EditorSnapshot): void }`).
    - Make `ArrangeRightInspectorDeps.timbrePanel` optional (`readonly timbrePanel?: DockableTimbrePanel | null;`) and add optional `readonly floatingAnchor?: Comment | null;`.
    - Add `public attachTimbrePanel(panel: DockableTimbrePanel | null): void` reconciling host immediately if `currentVm !== null`.
    - Guard `reconcileTimbreHost(vm)` and `render(snap)` when `this.timbrePanel === null`; when undocking to `floatingHost`, insert before `floatingAnchor` if attached to `floatingHost`, else `appendChild`.
  - Create `web/src/editor/adapters/lazyStudioPanels.ts` (`<= 500` LOC, zero static imports of any of the 14 lazy view files):
    - Export `EditorPlaybackQualityMode`, `EditorPlaybackQualityPort`, `ShareSheetStemExportSlot`, `StemExportTargetLike`, `LazyPanelSlotName`, `DeferredFocusScope`, `DeferredFocusIntent`, `SingleFlightSlot<T>`, `LazyPanelAnchors`, `createLazyPanelAnchors()`, `LazyPanelLoaderMap`, and `LazyStudioPanels`.
    - Implement all 7 single-flight slots (`arrange`, `agentModal`, `timbrePanel`, `shareSheet`, `commandPalette`, `shortcutModal`, `emptyPreset`) with:
      - Exact demand predicates from `05a-trd-ii.md` Section 2.4 (`0` slots demanded on `#s=` Rehearse boot).
      - Comment-anchor DOM insertion (`insertBeforeAnchor`, zero wrapper `<div>`s) preserving `.jiwa-main` order `["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]`, `.jiwa-workspace` order `[tokenView, emptyView, viewport]`, and direct `.jiwa-app` parenting for floating panels.
      - Bidirectional `TimbrePanelView` <-> `ArrangeRightInspectorView` docking in both load orders (`T4a` Timbre-first and `T4b` Arrange-first) with zero Arrange chunk fetch when Timbre opens in Rehearse.
      - Lazy `pbQuality.onQualityModeChange` subscription strictly when `TimbrePanelView` loads, immediate initial `syncQualityMode(pbQuality.getQualityMode())`, and unsubscribe on `dispose()`.
      - Co-loaded `HeroAuditionCadence` (owning hero audition timers cleared on `dispose()`) inside `emptyPreset` slot and `StemExportTarget` exposed via `createStemExportTarget(title, partId, slug)` inside `shareSheet` slot.
      - Deferred focus via `DeferredFocusIntent`: `view.render(latestSnap)` strictly before `view.focus(...)`, skipped if `!intent.matchesSnapshot(latestSnap)`.
      - Rising-edge `wasNeeded` anti-retry-storm protection on rejected loads (`0` retries across `PlayheadTick` frames; clean retry on next rising edge) + optional `onLoadError(slot, err)` callback.
      - `whenSettled(): Promise<void>` looping over active `slot.pending()` promises until empty.
      - `dispose(): void` cancelling all mid-flight mounts, clearing timers and `pbQualityUnsub`, and preventing late `render()`/`focus()`.
- **`oracle`:**
  ```bash
  ! grep -En '^\s*import\b[^;]*\./(arrangeLeftDockView|arrangeNotationPaletteView|arrangeRightInspectorView|choralLinterRailView|onCanvasTokenView|cursorMicroHudView|miniDslStripView|ghostDiffBarView|agentBridgeModalView|timbrePanelView|shareSheetView|commandPaletteView|shortcutModalView|emptyPresetView)' web/src/editor/adapters/lazyStudioPanels.ts \
    && ! grep -q 'timbrePanelView' web/src/editor/adapters/arrangeRightInspectorView.ts \
    && npm --prefix web run typecheck \
    && npm --prefix web run test -- arrangeErgonomicsViews
  ```
- **`done_when`:** `arrangeRightInspectorView.ts` is decoupled from `timbrePanelView.ts` while keeping `arrangeErgonomicsViews.test.ts` green, `lazyStudioPanels.ts` has zero static imports of the 14 lazy views, and `typecheck` passes.

---

### `CSL-05` — Wire Zero-Eager `main.ts` & Lazy `EditorShell` (`AC-2`, `AC-3`, `AC-5`, `AC-8`, `AC-9`)
- **`deps`:** `["CSL-02", "CSL-03", "CSL-04"]`
- **`blast_radius`:**
  - `web/src/main.ts` *(modify — direct `wasmClient` + `liveRuntime` imports, DIP `LazyAgentBridgeAdapter`, `loadStemExporter`)*
  - `web/src/editor/adapters/editorShell.ts` *(modify — strip all 14 lazy view imports + unconditional `onCanvasTokenView` await, wire `LazyStudioPanels`, proactive Agent warming, dual sync/async `StemExportPort`, `whenPanelsSettled()`)*
- **Implementation Requirements:**
  - In `web/src/main.ts`:
    - Import `WasmScoreCoreClient` directly from `./core-client/wasmClient` (never `./core-client`).
    - Import `createLiveWebAudioPlaybackRuntime` directly from `./playback/liveRuntime` (never `./playback`).
    - Remove static imports of `WasmMcpClient`, `ByokComposeAdapter`, `BrowserAgentBridgeAdapter`.
    - Instantiate `new LazyAgentBridgeAdapter({ loadMcpBridge: async () => new (await import("./core-client/wasmMcpClient")).WasmMcpClient() })`.
    - Pass `{ player: playback, loadStemExporter }` from `createLiveWebAudioPlaybackRuntime({ forceSynth: config.forceSynth })` into `EditorShell`.
  - In `web/src/editor/adapters/editorShell.ts`:
    - Remove **all** static imports (runtime and type-only) of the 14 lazy view files (`arrangeLeftDockView`..`emptyPresetView`, `StemExportTarget`, `HeroAuditionCadence`, `EditorPlaybackQualityPort` from `./timbrePanelView`).
    - Remove the unconditional `await import("./onCanvasTokenView")` from `mount()`.
    - Add optional `loadStemExporter?: () => Promise<StemExportPort>`, `panelLoaders?: Partial<LazyPanelLoaderMap>`, and `onPanelLoadError?: (slot: LazyPanelSlotName, error: unknown) => void` to `EditorShellDeps`.
    - Mount cold views + comment anchors (`createLazyPanelAnchors()`) in canonical order inside `main`, `workspace`, and `.jiwa-app` (zero wrapper `<div>`s); instantiate `LazyStudioPanels`.
    - Expose `public whenPanelsSettled(): Promise<void>` and await `this.whenPanelsSettled()` at the end of `mount()` (resolving immediately with `0` dynamic imports on `#s=` Rehearse boot).
    - Wire `FocusScopeElement` through `this.lazyPanels.requestFocus(eff.scope, eff.stripMode)`.
    - Wire proactive Agent warming when `snap.agentModalOpen` becomes true (`ensureLoaded()` in parallel with `agentModal` load) and await `ensureLoaded()` inside `ValidateAgentReply` if `!bridge.isLoaded()` (guarding continuation with `!this.disposed && this.session.snapshot().score === eff.currentScore`).
    - Implement dual sync/async `StemExportPort`:
      - Omit both `stemExporter` and `loadStemExporter` -> `resolveStemExportSlot()` returns `null` (`share-audio-slot` hidden with `0` buttons).
      - Resolved exporter present -> synchronous execution path preserving re-entrant `onRender` test semantics.
      - Lazy `loadStemExporter` path -> set `stemBusyTarget` + `aria-busy="true"` immediately, block concurrent clicks, await loader, guard `if (this.disposed) return;` (zero download on dispose), cache resolved exporter, render + download WAV, catch errors into `stemStatusText` with `0` `console.error`, and clear busy state + re-render in `finally`.
    - Call `this.lazyPanels?.dispose()` and `agentBridge.dispose?.()` inside `dispose()`.
- **`oracle`:**
  ```bash
  python3 - <<'EOF'
  import re
  main = open("web/src/main.ts", encoding="utf-8").read()
  assert "./core-client/wasmClient" in main
  assert "./playback/liveRuntime" in main
  for sym in ("WasmMcpClient", "ByokComposeAdapter", "BrowserAgentBridgeAdapter", "stemExporter", "naturalStemRenderer"):
      assert not re.search(rf"\bimport\b[^;]*{sym}", main), f"main.ts statically imports {sym}"
  shell = open("web/src/editor/adapters/editorShell.ts", encoding="utf-8").read()
  for v in (
      "arrangeLeftDockView", "arrangeNotationPaletteView", "arrangeRightInspectorView",
      "choralLinterRailView", "onCanvasTokenView", "cursorMicroHudView",
      "miniDslStripView", "ghostDiffBarView", "agentBridgeModalView",
      "timbrePanelView", "shareSheetView", "commandPaletteView",
      "shortcutModalView", "emptyPresetView",
  ):
      assert not re.findall(rf"^\s*import\b[^;]*\./{v}[\"']", shell, re.M), f"editorShell.ts statically imports {v}"
  print("CSL-05 STATIC IMPORT PURITY OK")
  EOF
  npm --prefix web run typecheck && bizwf ontology check --json
  ```
- **`done_when`:** `main.ts` and `editorShell.ts` pass static import purity, `typecheck`, and `bizwf ontology check --json` (`status: "ok"`, `0` diagnostics).

---

### `CSL-06` — Deterministic Lazy-Panel Unit Suite (`T1`–`T8`) & Impacted Shell/Timbre Tests (`AC-2`, `AC-5`–`AC-9`, `AC-11`)
- **`deps`:** `["CSL-05"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` *(create — deterministic deferred-spy tests `T1`–`T8` + `liveRuntime` lazy stem-exporter tests)*
  - `web/src/editor/__tests__/editorShell.test.ts` *(modify — await `shell.whenPanelsSettled()` on 12 lazy-triggered tests and update 4 eager-presence assertions to assert pre-trigger `null` deferral)*
  - `web/src/editor/timbre.test.ts` *(modify — add `await shell.whenPanelsSettled()` after `ToggleTimbrePanel` in `TU4-04`)*
- **Implementation Requirements:**
  - Create `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` using `createDeferred<T>()` loader spies (zero `setTimeout`, zero fixed microtask hacks) covering every scenario and mutant from `03c-test-fixtures.md`:
    - **`T1` (Single-flight deduplication):** 3 rapid renders (`v1`, `v2`, `v3`) invoke `arrange` loader exact `1` time and render latest snapshot `v3` upon resolve.
    - **`T2` (Mid-flight `dispose()` cancellation):** Disposing mid-import mounts `0` DOM nodes, invokes `0` `render()`/`focus()` callbacks, and emits `0` errors or unhandled rejections.
    - **`T3` (Load failure & anti-retry-storm):** Rejecting a slot invokes `onLoadError` once, emits `0` additional loader invocations across 10 `PlayheadTick` renders while demand stays true, and succeeds on the next rising-edge trigger (`total === 2`).
    - **`T4a` & `T4b` (Independent `TimbrePanelView` & bidirectional `ac27` docking):**
      - `T4a` (Timbre-first in Rehearse): `0` Arrange loader calls, `timbre-panel` mounts floating in `.jiwa-app`, initial & external `pbQuality` syncs; entering Arrange docks inside `arrange-right-inspector`; returning to Rehearse reparents back to `.jiwa-app` (`querySelectorAll('[data-testid="timbre-panel"]').length === 1`).
      - `T4b` (Arrange-first): Arrange mounts with `timbrePanel` omitted; opening Timbre later docks via `attachTimbrePanel()`; returning to Rehearse reparents cleanly; `dispose()` unsubscribes `pbQuality.onQualityModeChange` (`0` post-dispose updates).
    - **`T5` (Comment-anchor DOM order & deferred `FocusScopeElement`):**
      - Verifies `.jiwa-main` children `["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]`, `.jiwa-workspace` order, and direct `.jiwa-app` parenting (zero wrapper `<div>`s).
      - Case 5a: `CommandPalette` / `AgentModal` / `MiniDslStrip` calls `render(latestSnap)` strictly **before** `focus()`.
      - Case 5b: Changing `focusScope` (Escape) before chunk resolves skips `focus()` (`0` calls).
    - **`T6` (`LazyAgentBridgeAdapter` lifecycle & proactive warming):**
      - Pre-load `validateReply()` & `compileProposedPlayback()` return typed `AgentErrorVO` (`ErrBridgeNotReady` / `ErrBridgeLoadFailed`) without throwing.
      - Concurrent `ensureLoaded()` invokes loader once; failed load clears slot and retries cleanly.
      - `composeWithByok` honors pre-aborted AND mid-load-aborted `AbortSignal` (`0` calls to underlying bridge).
      - Mid-load `dispose()` invokes `dispose()` on late-arriving MCP handle (`count === 1`).
      - `EditorShell` starts `ensureLoaded()` proactively on `agentModalOpen` and awaits it inside `ValidateAgentReply` (guarding against disposal/score change).
    - **`T7` (Dual sync/async `StemExportPort` + `liveRuntime.loadStemExporter()`):**
      - Omitting both `stemExporter` and `loadStemExporter` hides `share-audio-slot` (`0` buttons).
      - Lazy `loadStemExporter`: first click sets `aria-busy="true"` immediately, blocks concurrent click (`loader === 1`), clears busy state on error with `0` `console.error` allowing retry, caches exporter once resolved, cancels WAV download if disposed mid-load.
      - `createLiveWebAudioPlaybackRuntime()`: zero cold-boot `fetch()` / `AudioContext`, single-flight `loadStemExporter()`, transient-error recovery, and live quality-mode routing.
    - **`T8` (Mobile `#s=` rehearsal zero-lazy-load invariant):**
      - Mounting `EditorShell` with `#s=1.abc&mode=rehearse&focus=a` + Alto spotlight + Play + 5 `PlayheadTick`s + Stop invokes **0** loaders across all 7 slots (`{ arrange: 0, agentModal: 0, timbrePanel: 0, shareSheet: 0, commandPalette: 0, shortcutModal: 0, emptyPreset: 0 }`) and `whenPanelsSettled()` resolves immediately.
  - Update `web/src/editor/__tests__/editorShell.test.ts`:
    - Add `await shell.whenPanelsSettled()` after lazy triggers (`share-trigger`, `timbre-trigger`, `ToggleTimbrePanel`, `agent-bridge-btn`, `OpenAgentBridge`, `ForkToArrange`, etc.).
    - Update the 4 previously eager-presence assertions to assert pre-trigger deferral (`null` before trigger) and mounted presence after `await shell.whenPanelsSettled()`:
      1. `share-sheet` test (`Wave 2 (RD4/AC-8)`): `null` before clicking `share-trigger`; mounted in `.jiwa-app` after click + `whenPanelsSettled()`.
      2. `timbre-panel` in Arrange 4-zone test (`Wave 2`): `null` before clicking `timbre-trigger`; docked in `inspector` after click + `whenPanelsSettled()`.
      3. `playback-quality-select` (`NPU-02`): `null` before opening Timbre; mounted and synced after `ToggleTimbrePanel` + `whenPanelsSettled()`.
      4. `hero-screen` on successful bare `/` Ode to Joy boot (`ODJ-05 (AC-5)`): `null` (never loaded on successful boot).
  - Update `web/src/editor/timbre.test.ts`:
    - In `TU4-04`, add `await shell.whenPanelsSettled();` after `shell.dispatch({ type: "ToggleTimbrePanel", open: true });` before querying `timbre-save-custom-name` and `timbre-slider-brightness`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck \
    && npm --prefix web run test -- \
      src/editor/adapters/__tests__/lazyStudioPanels.test.ts \
      src/editor/__tests__/editorShell.test.ts \
      src/editor/timbre.test.ts \
      src/editor/domain/__tests__/valueObjects.test.ts \
      src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** All `T1`–`T8` scenarios, updated `editorShell.test.ts` and `timbre.test.ts`, and domain purity/ISP ratchets pass with exit code `0` and zero flake.

---

### `CSL-07` — Full Bundle DAG Audit, Ontology Check, Gate #2, Core Regression & `4/7` Oracle Certification (`AC-1`–`AC-12`)
- **`deps`:** `["CSL-06"]`
- **`blast_radius`:**
  - Read-only full verification across Go core, Vite production build (`web/dist/assets/`), Vitest suite, `bizwf ontology check`, and goal oracle; restores `web/public/jiwa-core.wasm` if touched by oracle Check 1.
- **Implementation Requirements:**
  - Run `npm --prefix web run build` and verify:
    - Zero Rollup circular-chunk warnings.
    - `>= 4` JS chunks in `web/dist/assets/` (verifying all 10 expected chunks: `index`, `contracts`, `engraver`, `playback`, `editor-domain`, `arrange`, `agent`, `share-stem`, `modals`, `timbre`).
    - `index-*.js <= 163,840 B` raw (`<= 160 KB`) and `<= 61,440 B` gzip-9 (`<= 60 KB`).
    - Zero legacy `"Abide With Me"` + `"W. H. Monk"` strings in `web/dist/assets/*.js`.
    - Static ES import closure of `index-*.js` contains **0** references to `arrange-`, `agent-`, `timbre-`, `share-stem-`, or `modals-`.
  - Run `npm --prefix web run typecheck`, full `npm --prefix web run test` (including `gate2Parity.test.ts`), `go test -race -count=1 ./pkg/core/...`, and `bizwf ontology check --json`.
  - Run `./scripts/goal-fast-boot-secular-demo-oracle.sh`, restore `web/public/jiwa-core.wasm`, and verify `checks=4/7` (`BIZWF_ORACLE_METRIC=57.14`) with Checks 1, 2, 3, and 5 passing.
  - Verify `git diff --exit-code` across all frozen and protected paths (`pkg/core`, `web/src/contracts`, `web/src/editor/domain`, `web/e2e`, `web/public/jiwa-core.wasm`, `docs/ontology.cue`, oracle scripts, etc.) and exact `15` `export interface` blocks in `web/src/editor/domain/ports.ts`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... \
    && npm --prefix web run typecheck \
    && npm --prefix web run test \
    && npm --prefix web run build 2>&1 | tee /tmp/jiwa-csl-build.log \
    && ! grep -qi "circular" /tmp/jiwa-csl-build.log \
    && python3 - <<'EOF'
  import gzip, os, re
  d = "web/dist/assets"
  js = sorted(f for f in os.listdir(d) if f.endswith(".js"))
  print("JS_CHUNKS", len(js), js)
  assert len(js) >= 4, f"expected >= 4 chunks, got {len(js)}"
  for expected in ("index-", "contracts-", "engraver-", "playback-", "editor-domain-", "arrange-", "agent-", "share-stem-", "modals-", "timbre-"):
      assert any(f.startswith(expected) for f in js), f"missing expected chunk prefix {expected} in {js}"
  entry = [f for f in js if f.startswith("index-")][0]
  raw = open(os.path.join(d, entry), "rb").read()
  gz = len(gzip.compress(raw, compresslevel=9))
  print(f"ENTRY {entry} raw={len(raw)} gz={gz}")
  assert len(raw) <= 163840, f"raw {len(raw)} > 163840"
  assert gz <= 61440, f"gz {gz} > 61440"
  for fn in js:
      txt = open(os.path.join(d, fn), "rb").read().decode("utf-8", errors="ignore")
      assert not ("Abide With Me" in txt and "W. H. Monk" in txt), f"legacy demo leaked into {fn}"
  visited, stack = set(), [entry]
  while stack:
      cur = stack.pop()
      if cur in visited: continue
      visited.add(cur)
      src = open(os.path.join(d, cur), encoding="utf-8", errors="ignore").read()
      for m in re.findall(r"""from\s*["']\.\/([^"']+\.js)["']|import\s*["']\.\/([^"']+\.js)["']""", src):
          dep = m[0] or m[1]
          if dep in js and dep not in visited:
              stack.append(dep)
  print("COLD_CLOSURE", sorted(visited))
  for bad in ("arrange-", "agent-", "timbre-", "share-stem-", "modals-"):
      hits = [f for f in visited if f.startswith(bad)]
      assert not hits, f"forbidden lazy chunk in static cold closure: {hits}"
  EOF
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 \
    && bizwf ontology check --json
  ORACLE_OUT="$(./scripts/goal-fast-boot-secular-demo-oracle.sh 2>&1 || true)"
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true
  printf '%s\n' "$ORACLE_OUT"
  printf '%s\n' "$ORACLE_OUT" | grep -q 'BIZWF_ORACLE_METRIC=57.14'
  printf '%s\n' "$ORACLE_OUT" | grep -q 'FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=4/7'
  ! printf '%s\n' "$ORACLE_OUT" | grep -qE '^FAIL check:(go-core-zero-regression|secular-ode-to-joy-demo-asset|entry-js-bundle-budget-and-code-splitting|web-typecheck-and-unit-tests):'
  git diff --exit-code -- \
    pkg/core web/src/contracts web/src/editor/domain web/src/engraver \
    web/e2e web/public/jiwa-core.wasm scripts/goal-fast-boot-secular-demo-oracle.sh \
    scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals \
    .github/workflows Makefile go.mod go.sum
  ```
- **`done_when`:** Build emits all 10 acyclic chunks with `index-*.js <= 160 KB` raw / `<= 60 KB` gzip and 0 lazy chunks in cold closure; all Go and Vitest tests pass; `bizwf ontology check` returns `status: "ok"`; goal oracle reports `4/7` (`BIZWF_ORACLE_METRIC=57.14`); and `git diff` stays strictly inside Charter Allowed Paths.
