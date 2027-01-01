# 05a. TRD II — Domain & Essential Complexity Design (`web-code-split-lazy-studio`)

> **Epic:** `code-split-entry-bundle-and-lazy-studio-chunks` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-code-split-lazy-studio` *(single cohesive Wave 1 domain ordered across 3 internal phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`web-code-split-lazy-studio`)  
> **State Diagram:** `state_diagram_needed: false` *(deliberate opt-out matching `01`, `02b`, and `04a`: `EditorSession` already owns all posture, modal, and playback transitions; lazy panel and bridge loading are pure single-flight promise memoization guarded by disposal and rising-edge demand)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_editor` has `allowed_imports: ["web_contracts"]`; `web_playback` has `allowed_imports: ["web_contracts"]`; `web_core_client` has `allowed_imports: ["web_contracts"]`; zero imports from `web_core_client` inside `web_editor` — `main.ts` injects `loadMcpBridge` via DIP)  
> **Exclusive Write Scope:** `web/vite.config.ts`, `web/src/core-client/wasmMcpClient.ts`, `web/src/playback/liveRuntime.ts`, `web/src/playback/index.ts`, `web/src/main.ts`, `web/src/editor/adapters/lazyAgentBridgeAdapter.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/src/editor/timbre.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/src/engraver/**`, `web/e2e/**`, `web/public/jiwa-core.wasm`, `web/public/sw.js`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `jiwa` compiles nearly its entire frontend into a single 514-kilobyte `index-*.js` entry bundle, forcing mobile `#s=` rehearsal links to download unused arranging docks, AI/MCP bridges, and offline WAV stem renderers. This domain design separates pure single-flight slot coordination, rising-edge anti-retry-storm gating, deferred focus intent matching, chunk classification, and lazy bridge readiness from browser dynamic `import()`, Vite `manualChunks`, and DOM comment-anchor insertion. The split shrinks `index-*.js` below 95 kilobytes raw (~25 KB gzip) across an acyclic 10-chunk graph, downloads zero studio code on mobile `#s=` rehearsal boot, keeps `ports.ts` (15 interfaces) and `docs/ontology.cue` untouched, and advances the fast-boot oracle from `3/7` to `4/7`.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Bundle DAG (`vite.config.ts`)** | Acyclic 10-chunk graph: 5 cold chunks (`index` ~90 KB, `contracts`, `editor-domain`, `engraver`, `playback`) + 5 lazy chunks (`arrange`, `agent`, `share-stem`, `modals`, `timbre`) |
| **Lean Live Playback (`liveRuntime.ts`)** | Zero static imports of `stemExporter`/`naturalStemRenderer`; single-flight unpoisoned `loadStemExporter()`; `playback/index.ts` stays 100% compatible |
| **Ontology-Safe Agent Proxy** | `LazyAgentBridgeAdapter` implements `AgentBridgePort` (`ports.ts` untouched) with DIP-injected `loadMcpBridge` from `main.ts` (zero `core-client` imports in `web_editor`) |
| **7-Slot Panel Coordinator** | `LazyStudioPanels` uses `SingleFlightSlot<T>`, `DeferredFocusIntent`, comment anchors (zero wrapper `<div>`s), lazy `pbQuality` subscription, and `whenSettled()` |
| **Independent Timbre (`ac27`)** | `ArrangeRightInspectorView` accepts optional `DockableTimbrePanel` and `attachTimbrePanel()`, docking/reparenting cleanly in both load orders |
| **Zero-Flake Test Strategy** | `lazyStudioPanels.test.ts` (`T1`–`T8`) via `createDeferred<T>()` loader spies; `editorShell.test.ts` & `timbre.test.ts` use `await shell.whenPanelsSettled()` |

---

## Worked Example (Mobile Rehearsal Boot, Independent Timbre, Desktop Arrange & On-Demand Export)

1. **Mobile singer opens `#s=` rehearsal link:** Nadia taps `/#s=1.abc&mode=rehearse&focus=a` on a 390px phone. `main.ts` imports only `./core-client/wasmClient` and `./playback/liveRuntime`, builds `LazyAgentBridgeAdapter` (holding only a closure over `() => import("./core-client/wasmMcpClient")`), and mounts `EditorShell`. `EditorShell.mount()` places comment anchors in `.jiwa-main`, `.jiwa-workspace`, and `.jiwa-app`, mounts only cold views (`ChromeHeaderView`, `ImportErrorBannerView`, `ImportWarningBannerView`, `SheetViewport`, `RehearseDockView`, `BarReviewOverlayView`), runs `BootWithHash`, and awaits `this.whenPanelsSettled()`. Because none of the seven lazy slots are demanded in Rehearse mode, `whenPanelsSettled()` resolves immediately with **0** dynamic imports (including **0** `OnCanvasTokenView` imports).
2. **Singer opens Timbre in Rehearse (`T4a`):** Nadia taps `timbre-trigger`. `LazyStudioPanels.render(snap)` sees `timbrePanel` demand transition `false -> true`, invokes the `timbrePanel` single-flight loader once (`0` Arrange loaders invoked), inserts `TimbrePanelView.root` before `timbrePanelAnchor` directly inside `.jiwa-app`, subscribes to `pbQuality.onQualityModeChange` (syncing current mode immediately), and renders the latest snapshot.
3. **Arranger forks into Arrange (`T4a`/`T5`):** Bima switches to Arrange. `arrange` demand rises `false -> true`, loads the 8 Arrange views once, inserts `leftDock` and `rightInspector` at comment anchors in `.jiwa-main` preserving exact child order `["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]`, attaches any already-loaded `TimbrePanelView` into `rightInspector`, and renders the latest snapshot. Switching back to Rehearse reparents `TimbrePanelView` back to `.jiwa-app`.
4. **On-demand AI compose & WAV export (`T6`/`T7`):** Opening Agent Studio starts `agentModal` and `LazyAgentBridgeAdapter.ensureLoaded()` in parallel; clicking `Validate` before warmup finishes awaits `ensureLoaded()` and checks disposal + score identity before validating. Opening Share loads `ShareSheetView` alongside `StemExportTarget`; clicking Download Full Mix WAV sets `aria-busy="true"` immediately, blocks re-entrant clicks, lazily loads `stemExporter` + `naturalStemRenderer` once via `liveRuntime.loadStemExporter()`, downloads the WAV, and clears busy state in `finally`.

---

## 1. First-Principles Domain Invariants

Before naming Vite, Rollup, DOM APIs, or dynamic `import()`, this bounded domain is governed by four pure state machines and seven irreducible invariants:

```text
ChunkClassify:  NormalizedModulePath -> ChunkName | EntryChunk (undefined)
SlotLifecycle:  (SlotState, Demand: bool, Disposed: bool) x (Render | Resolve(T) | Reject(E) | Dispose) -> SlotState' x SlotEffect*
FocusIntent:    (PendingIntent | null) x (RequestFocus | SlotResolved(slot, snap) | Clear) -> (PendingIntent' | null, ShouldFocus: bool)
BridgeLifecycle:(BridgeState, Disposed: bool) x (EnsureLoad | SyncCall | ByokCall(signal) | Resolve | Reject | Dispose) -> BridgeState' x Result
```

### 1.1 Irreducible Domain Truths

1. **Acyclic 10-Chunk Partitioning & Entry Budget (`AC-1`, `AC-2`):**
   - Every module in `web/src/**` maps deterministically to at most one named chunk or `undefined` (entry chunk `index-*.js`).
   - Leaf contract modules (`/src/contracts/`) MUST sit in their own chunk (`contracts`) with zero outbound runtime imports so `engraver`, `editor-domain`, and `index` form a strict DAG with zero circular chunk dependencies.
   - Specific lazy paths (`stemExporter`, `naturalStemRenderer`, `shareSheetView`, `wasmMcpClient`, `mcpTypes`, Agent/Arrange/Timbre/Modal views) MUST match **before** broader subsystem paths (`/src/playback/`, `/src/core-client/`).
   - The cold-boot static import closure of `index-*.js` MUST contain only `{index, contracts, editor-domain, engraver, playback}` and **0** static edges to `{arrange, agent, timbre, share-stem, modals}`.
   - Entry chunk `index-*.js` MUST stay `<= 163,840 B` raw (`<= 160 KB`) and `<= 61,440 B` gzip-9 (`<= 60 KB`), with `>= 4` emitted JS chunks (target `10`) and zero inlined legacy `demoAbideWithMe` strings.
2. **Zero-Eager-Import Purity & Ontology Compliance (`AC-3`, `AC-10`):**
   - `web/src/main.ts` MUST NOT import from barrels (`./core-client` or `./playback`) that retain impure or offline modules; it imports `./core-client/wasmClient` and `./playback/liveRuntime` directly.
   - `web/src/editor/adapters/editorShell.ts` MUST contain **0** static imports (runtime or type-only) referencing any of the 14 lazy view files (`arrangeLeftDockView`, `arrangeNotationPaletteView`, `arrangeRightInspectorView`, `choralLinterRailView`, `onCanvasTokenView`, `cursorMicroHudView`, `miniDslStripView`, `ghostDiffBarView`, `agentBridgeModalView`, `timbrePanelView`, `shareSheetView`, `commandPaletteView`, `shortcutModalView`, `emptyPresetView`).
   - `web/src/editor/**` MUST contain **0** imports from `web/src/core-client/**` (`docs/ontology.cue`: `web_editor.allowed_imports == ["web_contracts"]`).
   - `web/src/editor/domain/ports.ts` (`15` `export interface` blocks, `<= 4` methods each; `AgentBridgePort` `3` methods) and `web/src/contracts/playback.ts` (`StemExportPort` synchronous `renderStem`) MUST remain 100% untouched.
3. **Single-Flight Memoization & Latest-Snapshot Hydration (`AC-6`):**
   - Concurrent or rapid consecutive demands on any unloaded slot MUST invoke that slot's loader at most **once** (`inFlight !== null` coalesces all callers).
   - Upon loader resolution, the newly hydrated view MUST render the **latest** `EditorSnapshot` from `getLatestSnapshot()`, never a stale snapshot captured when the load began.
4. **Rising-Edge Anti-Retry-Storm & Unpoisoned Recovery (`AC-4`, `AC-6`):**
   - When a lazy slot loader rejects, `inFlight` MUST clear in `finally` (never caching the failed promise) AND `failedOnCurrentDemand` MUST latch `true` while demand remains continuously `true`.
   - Subsequent 60fps `PlayheadTick` renders while demand stays `true` MUST trigger **0** retry loads.
   - When demand drops to `false` and later rises to `true` again (rising edge), `failedOnCurrentDemand` resets to `false` so the next user action retries cleanly.
   - For explicit user-initiated async loaders (`liveRuntime.loadStemExporter()` and `LazyAgentBridgeAdapter.ensureLoaded()`), rejection clears `inFlight = null` so the next explicit click or retry immediately re-invokes the loader.
5. **Post-Dispose Cancellation & Leak-Free Cleanup (`AC-5`, `AC-6`, `AC-9`):**
   - Calling `dispose()` while any lazy slot, lazy agent bridge, or lazy stem exporter is in flight MUST prevent **all** late DOM mounts, `render()` calls, `focus()` calls, WAV file downloads, or unhandled promise rejections.
   - If `LazyAgentBridgeAdapter` is disposed while `loadMcpBridge()` is in flight, the late-arriving `DisposableMcpBridge` MUST have its `dispose?.()` invoked immediately upon resolution (`0` leaked handles).
   - `pbQuality.onQualityModeChange` subscription attaches strictly when `TimbrePanelView` loads and unsubscribes deterministically on `dispose()`.
6. **Canonical DOM Order & Bidirectional `ac27` Docking (`AC-7`, `AC-8`):**
   - Comment anchors (`document.createComment(...)`) inside `.jiwa-main`, `.jiwa-workspace`, and `.jiwa-app` preserve exact element children with **0** extra wrapper `<div>`s:
     - `.jiwa-main` children (once Arrange loads): `["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]`.
     - `.jiwa-workspace` order (for mounted nodes): `[tokenView, emptyView, viewport]`.
     - Floating panels (`agentModal`, `shareSheet`, `commandPalette`, `shortcutModal`, `ghostDiffBar`, `microHud`, `dslStrip`, floating `timbrePanel`): direct children of `.jiwa-app`.
   - Opening `TimbrePanelView` in Rehearse MUST load **0** Arrange modules. Transitioning between Rehearse and Arrange MUST dock/reparent `timbre-panel` seamlessly with exactly `1` `[data-testid="timbre-panel"]` DOM node regardless of whether Timbre or Arrange loaded first.
7. **Deferred Focus Integrity (`AC-8`):**
   - When `FocusScopeElement` targets an unloaded panel (`CommandPalette`, `AgentModal`, `MiniDslStrip`), the intent is stored in `DeferredFocusIntent`.
   - When the owning slot resolves, `view.render(latestSnap)` MUST execute strictly **before** `view.focus(...)`, and `focus()` MUST be skipped (`0` calls) if `latestSnap.focusScope` no longer matches the pending intent (e.g., user pressed Escape while the chunk was loading).

---

## 2. Essential Complexity (Pure Domain Core)

`pkg/core/**`, `web/src/contracts/**`, and `web/src/editor/domain/**` are locked read-only by the PRD and Charter. All new essential complexity consists of small, pure, zero-DOM/zero-I/O behavioral units co-located cleanly inside the build config and adapter boundary modules (strictly respecting `<= 50` LOC per method and `<= 3` nesting):

### 2.1 Pure Chunk Classification Policy (`classifyChunk(rawId)` in `web/vite.config.ts`)

Encapsulates the strict priority order as a pure path-classification rule (`rawId: string -> string | undefined`), normalizing `\` to `/` first and never returning `"index"`:

| Priority | Normalized Substring / Regex Rule | Returned Chunk | Why Priority Order Matters |
| :---: | :--- | :--- | :--- |
| 1 | `/src/contracts/` | `"contracts"` | Pure leaf chunk; eliminates all Rollup cycles between `engraver`, `editor-domain`, and `index` |
| 2 | `/src/playback/core/stemExporter` or `/src/playback/core/naturalStemRenderer` or `/src/editor/adapters/shareSheetView` | `"share-stem"` | MUST precede Rule 8 (`/src/playback/`) so offline WAV renderers never fold into cold `playback-*.js` |
| 3 | `/src/core-client/wasmMcpClient` or `/src/core-client/mcpTypes` or `/src/editor/adapters/(agentBridgeModalView\|browserAgentBridgeAdapter\|byokComposeAdapter)` | `"agent"` | Isolates MCP + BYOK + Agent UI behind lazy boundary |
| 4 | `/src/editor/adapters/(arrangeLeftDockView\|arrangeNotationPaletteView\|arrangeRightInspectorView\|choralLinterRailView\|ghostDiffBarView\|miniDslStripView\|cursorMicroHudView\|onCanvasTokenView)` | `"arrange"` | Isolates all 8 Arrange-only views so mobile `#s=` rehearsal downloads `0` bytes of Arrange code |
| 5 | `/src/editor/adapters/timbrePanelView` | `"timbre"` | Independent chunk so Rehearse Timbre pulls `0` Arrange code |
| 6 | `/src/editor/adapters/(commandPaletteView\|shortcutModalView\|emptyPresetView)` | `"modals"` | Isolates rare overlay modals & offline hero fallback |
| 7 | `/src/engraver/` | `"engraver"` | Parallel cold-boot Verovio MEI/SVG subsystem |
| 8 | `/src/playback/` | `"playback"` | Parallel cold-boot live audio subsystem (stem renderers already claimed by Rule 2) |
| 9 | `/src/editor/domain/` | `"editor-domain"` | Parallel cold-boot pure editor reducer & policies |
| 10 | All remaining modules (`main.ts`, `wasmClient`, `wasmLoader`, `deltaCache`, cold views, `editorShell`, `lazyStudioPanels`, `lazyAgentBridgeAdapter`) | `undefined` | Emitted as `index-*.js` (~88–94 KB raw / ~24–27 KB gzip) |

### 2.2 Pure Single-Flight Slot Coordinator: `SingleFlightSlot<T>` (`web/src/editor/adapters/lazyStudioPanels.ts`)

Pure stateful coordinator (zero DOM references) managing one lazy panel slot's exact transition table:

```ts
export type LazyPanelSlotName =
  | "arrange"
  | "agentModal"
  | "timbrePanel"
  | "shareSheet"
  | "commandPalette"
  | "shortcutModal"
  | "emptyPreset";

export class SingleFlightSlot<T> {
  private value: T | null = null;
  private inFlight: Promise<void> | null = null;
  private wasNeeded = false;
  private failedOnCurrentDemand = false;
  private disposed = false;

  public constructor(public readonly name: LazyPanelSlotName) {}

  public isLoaded(): boolean {
    return this.value !== null;
  }

  public get(): T | null {
    return this.value;
  }

  public pending(): Promise<void> | null {
    return this.inFlight;
  }

  public markDisposed(): void {
    this.disposed = true;
    this.inFlight = null;
  }

  public evaluateDemand(needed: boolean): boolean {
    if (this.disposed) return false;
    if (!needed) {
      this.wasNeeded = false;
      this.failedOnCurrentDemand = false;
      return false;
    }
    if (this.value !== null || this.inFlight !== null) {
      this.wasNeeded = true;
      return false;
    }
    if (this.failedOnCurrentDemand && this.wasNeeded) {
      return false;
    }
    this.wasNeeded = true;
    return true;
  }

  public startLoad(
    load: () => Promise<T>,
    onResolved: (loaded: T) => void,
    onRejected: (slot: LazyPanelSlotName, error: unknown) => void,
  ): Promise<void> {
    if (this.inFlight !== null) return this.inFlight;
    const run = load()
      .then((loaded) => {
        if (this.disposed) return;
        this.value = loaded;
        this.failedOnCurrentDemand = false;
        onResolved(loaded);
      })
      .catch((error: unknown) => {
        if (this.disposed) return;
        this.failedOnCurrentDemand = true;
        onRejected(this.name, error);
      })
      .finally(() => {
        if (this.inFlight === run) {
          this.inFlight = null;
        }
      });
    this.inFlight = run;
    return run;
  }
}
```

- **State invariants verified:**
  - `T1` (single-flight): 3 rapid calls to `evaluateDemand(true)` while `inFlight !== null` return `true, false, false` -> `load()` called exactly `1` time.
  - `T2` (mid-flight dispose): `markDisposed()` causes `.then()` to bail before writing `this.value` or calling `onResolved`.
  - `T3` (anti-retry-storm): `.catch()` sets `failedOnCurrentDemand = true`; 10 consecutive `evaluateDemand(true)` calls during `PlayheadTick` all return `false`; `evaluateDemand(false)` resets both flags so the next `evaluateDemand(true)` returns `true` and retries cleanly.

### 2.3 Pure Value Object: `DeferredFocusIntent` (`web/src/editor/adapters/lazyStudioPanels.ts`)

Immutable value object representing a pending focus request waiting for a lazy panel chunk to resolve:

```ts
export type DeferredFocusScope = "CommandPalette" | "AgentModal" | "MiniDslStrip";

export class DeferredFocusIntent {
  public readonly scope: DeferredFocusScope;
  public readonly stripMode: "note" | "lyric";

  private constructor(scope: DeferredFocusScope, stripMode: "note" | "lyric") {
    this.scope = scope;
    this.stripMode = stripMode;
    Object.freeze(this);
  }

  public static create(
    scope: DeferredFocusScope,
    stripMode: "note" | "lyric" = "note",
  ): DeferredFocusIntent {
    return new DeferredFocusIntent(scope, stripMode);
  }

  public ownerSlot(): LazyPanelSlotName {
    if (this.scope === "CommandPalette") return "commandPalette";
    if (this.scope === "AgentModal") return "agentModal";
    return "arrange";
  }

  public matchesSnapshot(snap: EditorSnapshot): boolean {
    return snap.focusScope === this.scope;
  }
}
```

- Guarantees zero focus theft after Escape (`matchesSnapshot(latestSnap)` returns `false`) and deterministic mapping from focus scope to owning lazy slot.

### 2.4 Pure Demand Specification Table (`SlotDemandPolicy`)

Pure predicates mapping `EditorSnapshot` -> `boolean` per lazy slot, guaranteeing **0** slots activate on mobile `#s=` rehearsal boot (`posture === "rehearse"`, `substate === "Navigate"`, `score !== null`, `activePopover === "none"`, `focusScope === "Canvas"`, `timbrePanelOpen === false`, `agentModalOpen === false`, `shortcutModalOpen === false`):

| Slot | Pure Demand Predicate (`isNeeded(snap)`) | Mobile `#s=` Rehearse Value |
| :--- | :--- | :---: |
| **`arrange`** | `(snap.posture === "arrange" && snap.score !== null) \|\| snap.focusScope === "MiniDslStrip"` | `false` |
| **`agentModal`** | `snap.agentModalOpen \|\| snap.focusScope === "AgentModal"` | `false` |
| **`timbrePanel`** | `snap.timbrePanelOpen` | `false` |
| **`shareSheet`** | `snap.activePopover === "share-sheet" && snap.score !== null` | `false` |
| **`commandPalette`** | `snap.focusScope === "CommandPalette"` | `false` |
| **`shortcutModal`** | `snap.shortcutModalOpen` | `false` |
| **`emptyPreset`** | `snap.substate === "EmptyPresetPicker"` | `false` |

### 2.5 Pure Bridge Readiness & Error Semantics (`LazyAgentBridgeAdapter`)

Encapsulates synchronous fallback and async abort guards with zero throwing on pre-load sync calls:
- **Pre-load sync error factory:**
  - If `lastLoadError !== null`: returns `AgentErrorVO.create("bridge", "ErrBridgeLoadFailed", lastLoadError).toDTO()`.
  - Otherwise: triggers `void this.ensureLoaded().catch(() => undefined)` and returns `AgentErrorVO.create("bridge", "ErrBridgeNotReady", "Agent bridge is loading; retry validation in a moment.").toDTO()`.
- **Pre/post-load `AbortSignal` guard in `composeWithByok(req)`:**
  - Checks `req.signal?.aborted` **before** calling `ensureLoaded()` AND **after** `await this.ensureLoaded()` (plus `this.disposed`), returning `{ ok: false, error: AgentErrorVO.create("bridge", "ErrByokAborted", "BYOK request was aborted.").toDTO() }` without ever invoking the underlying bridge.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All Vite bundler rules, browser dynamic `import()`, DOM comment-anchor insertion, and event listener wiring stay strictly inside adapter/infrastructure files:

### 3.1 `web/vite.config.ts` — Deterministic 10-Chunk Split

- Replace `manualChunks: undefined` with `manualChunks(id: string): string | undefined` calling the pure priority classifier from Section 2.1.
- Preserve `base: "./"`, `outDir: "dist"`, `assetsDir: "assets"`, `sourcemap: false`, `target: "es2022"`, default `modulePreload: true`, and all three `define` hashes (`__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, `__JIWA_DEMO_HASH__`).

### 3.2 `web/src/core-client/wasmMcpClient.ts` — Pure Module Initialization

- Replace top-level `const UTF8_ENCODER = new TextEncoder();` (line 18) with a lazy singleton helper:
  ```ts
  let cachedUtf8Encoder: TextEncoder | null = null;
  function getUtf8Encoder(): TextEncoder {
    cachedUtf8Encoder ??= new TextEncoder();
    return cachedUtf8Encoder;
  }
  ```
- Update `McpPayloadPolicy.measureUtf8Bytes(raw)` to call `getUtf8Encoder().encode(raw).byteLength`.
- Zero behavioral change; removes module-scope side effect so Rollup cleanly tree-shakes `wasmMcpClient.ts` from cold boot.

### 3.3 `web/src/playback/liveRuntime.ts` & `web/src/playback/index.ts` — Lean Live Runtime

- **Create `web/src/playback/liveRuntime.ts`:**
  - Zero static imports of `./core/stemExporter` or `./core/naturalStemRenderer` (only `import type` from `../contracts/playback` if needed).
  - Export `createStudioLoaderOfflineResolver(loader)` (moved cleanly here and re-exported from `playback/index.ts` to avoid duplication).
  - Export `createLiveWebAudioPlayerCore(overrides?)` returning `{ config, player, studioSampleLoader }` with zero `fetch()` calls and zero `AudioContext` creation on cold boot.
  - Export `createLiveWebAudioPlaybackRuntime(overrides?)` returning `{ player, loadStemExporter }`:
    - `loadStemExporter()` uses single-flight promise caching with transient-error reset (`catch` clears `inFlight = null`; `loaded` caches only on success).
    - Dynamically imports `Promise.all([import("./core/stemExporter"), import("./core/naturalStemRenderer")])`, builds `fastExporter = createPureStemExporter()` and `naturalExporter = createNaturalStemExporter({ resolver: createStudioLoaderOfflineResolver(studioSampleLoader), qualityMode: "studio-samples", reverbWetGain: config.reverbWetGain })`, and returns a live quality-aware `StemExportPort` delegate (`renderStem(req) => player.getQualityMode() === "studio-samples" ? naturalExporter.renderStem(req) : fastExporter.renderStem(req)`).
- **Update `web/src/playback/index.ts`:**
  - Re-export `createStudioLoaderOfflineResolver` from `./liveRuntime` and delegate player creation inside `createWebAudioPlaybackRuntime()` to `createLiveWebAudioPlayerCore(overrides)`.
  - Preserve **every** existing export (`createWebAudioPlaybackRuntime`, `createWebAudioPlayer`, `QualityAwareStemExporter`, `createQualityAwareStemExporter`, `createPureStemExporter`, `createNaturalStemExporter`, etc.) so `naturalStudioPlayback.test.ts` and `stemExporter.test.ts` pass untouched.

### 3.4 `web/src/editor/adapters/lazyAgentBridgeAdapter.ts` — Ontology-Safe Proxy Adapter

- Imports strictly from `../../contracts` (`AgentErrorVO` and types) and `../domain/ports` (`AgentBridgePort`). **Zero** static or dynamic imports from `../../core-client/**`!
- Default `loadBridge` composition (when caller supplies `loadMcpBridge` without custom `loadBridge`):
  ```ts
  const [mcp, { ByokComposeAdapter }, { BrowserAgentBridgeAdapter }] = await Promise.all([
    this.loaders.loadMcpBridge(),
    import("./byokComposeAdapter"),
    import("./browserAgentBridgeAdapter"),
  ]);
  return {
    bridge: new BrowserAgentBridgeAdapter(mcp, new ByokComposeAdapter()),
    dispose: () => mcp.dispose?.(),
  };
  ```
- Exposes `isLoaded()`, `ensureLoaded()`, `dispose()`, plus all 3 `AgentBridgePort` methods (`validateReply`, `compileProposedPlayback`, `composeWithByok`).
- Mid-load `dispose()` guard: when `loadInternal()` resolves after `this.disposed === true`, immediately invokes `entry.dispose?.()` and discards the handle.
- Export structural helper type `WarmableAgentBridge` + type guard `isWarmableAgentBridge(bridge)` so `EditorShell` warms/disposes `LazyAgentBridgeAdapter` cleanly without modifying `ports.ts`.

### 3.5 `web/src/editor/adapters/arrangeRightInspectorView.ts` — Decoupled Optional Timbre Docking

- Remove `import type { TimbrePanelView } from "./timbrePanelView";`.
- Export structural `DockableTimbrePanel`:
  ```ts
  export interface DockableTimbrePanel {
    readonly root: HTMLElement;
    render(snap: EditorSnapshot): void;
  }
  ```
- Update `ArrangeRightInspectorDeps`:
  - `readonly timbrePanel?: DockableTimbrePanel | null;` (optional; 100% backwards-compatible with existing tests).
  - `readonly floatingAnchor?: Comment | null;` (optional comment anchor inside `floatingHost` for canonical sibling order when reparenting back to `.jiwa-app`).
- Store `private timbrePanel: DockableTimbrePanel | null;` initialized from `deps.timbrePanel ?? null`.
- Add `public attachTimbrePanel(panel: DockableTimbrePanel | null): void`: sets `this.timbrePanel = panel`; if `this.currentVm !== null`, immediately calls `this.reconcileTimbreHost(this.currentVm)`.
- Update `reconcileTimbreHost(vm)` and `render(snap)` to guard `if (!this.timbrePanel) return;`. When undocking to `floatingHost`, insert before `this.deps.floatingAnchor` if `this.deps.floatingAnchor?.parentNode === this.deps.floatingHost`, else `this.deps.floatingHost.appendChild(timbreRoot)`.

### 3.6 `web/src/editor/adapters/lazyStudioPanels.ts` — 7-Slot Coordinator, Anchors & Co-Loaded Helpers

- **Zero static imports of any of the 14 lazy view files!** Uses only structural view interfaces (`RenderableView`, `FocusableView`, `MiniDslFocusableView`, `RightInspectorHandle`, `TimbrePanelHandle`, `ShareSheetHandle`, `StemExportTargetLike`, `ShareSheetStemExportSlot`, `EditorPlaybackQualityMode`, `EditorPlaybackQualityPort`).
- **7 dynamic loader slots** (with optional `loaders?: Partial<LazyPanelLoaderMap>` override for deterministic unit testing in `T1`–`T8`):
  1. **`arrange`:** `Promise.all([import("./arrangeLeftDockView"), import("./arrangeRightInspectorView"), import("./choralLinterRailView"), import("./onCanvasTokenView"), import("./cursorMicroHudView"), import("./miniDslStripView"), import("./ghostDiffBarView")])` (note: `arrangeNotationPaletteView` is imported inside `arrangeLeftDockView` and grouped in the `arrange` chunk).
     - Mounts `leftDock.root` before `anchors.leftDock`, `rightInspector.root` before `anchors.rightInspector`, `tokenView.root` before `anchors.tokenView`, `microHud.root` before `anchors.microHud`, `dslStrip.root` before `anchors.dslStrip`, `ghostDiffBar.root` before `anchors.ghostDiffBar`.
     - Passes any already-loaded `timbrePanel` (plus `anchors.timbrePanel`) into `ArrangeRightInspectorView` so Timbre-first (`T4a`) docks immediately!
  2. **`agentModal`:** `import("./agentBridgeModalView")` -> inserts before `anchors.agentModal`.
  3. **`timbrePanel`:** `import("./timbrePanelView")` -> builds `TimbrePanelView` with optional `pbQuality` callbacks, attaches to `arrange.rightInspector.attachTimbrePanel(view)` if Arrange is already loaded (`T4b`) else inserts before `anchors.timbrePanel` in `.jiwa-app` (`T4a`), calls `view.syncQualityMode(pbQuality.getQualityMode())`, and subscribes `this.pbQualityUnsub = pbQuality.onQualityModeChange((m) => view.syncQualityMode(m))` (cleaned up on `dispose()`).
  4. **`shareSheet`:** `import("./shareSheetView")` -> destructures `{ ShareSheetView, StemExportTarget }`, constructs `ShareSheetView` passing `getStemExportSlot`, inserts before `anchors.shareSheet`, and exposes `createStemExportTarget(title, partId, slug)` backed by the loaded `StemExportTarget` class so `editorShell.ts` never imports `StemExportTarget` statically!
  5. **`commandPalette`:** `import("./commandPaletteView")` -> inserts before `anchors.commandPalette`.
  6. **`shortcutModal`:** `import("./shortcutModalView")` -> inserts before `anchors.shortcutModal`.
  7. **`emptyPreset`:** `import("./emptyPresetView")` -> destructures `{ EmptyPresetView, HeroAuditionCadence }`, builds the `HeroAuditionCallbacks` controller using injected `pbCtrl.unlock()` + `pbAudition.auditionChord(...)` + `HeroAuditionCadence` (with timers tracked inside `LazyStudioPanels` and cleared on `dispose()`), and inserts before `anchors.emptyPreset` in `.jiwa-workspace`.
- **Render & deferred focus sequence on every slot resolution:**
  1. Check `if (this.disposed) return;` (already guaranteed by `SingleFlightSlot`).
  2. Insert DOM node(s) via `insertBeforeAnchor(node, anchor)` (zero wrapper `<div>`s).
  3. Read `const latestSnap = this.deps.getLatestSnapshot();`.
  4. Call `view.render(latestSnap)` strictly **before** any focus action.
  5. If `this.pendingFocus !== null && this.pendingFocus.ownerSlot() === slot`:
     - Capture `const intent = this.pendingFocus; this.pendingFocus = null;`.
     - If `intent.matchesSnapshot(latestSnap)`, invoke target `focus(...)` (passing `intent.stripMode` for `MiniDslStrip`).
     - Otherwise skip `focus()` (`0` calls).
- **Render on steady-state `render(snap)`:**
  - Evaluates all 7 `SingleFlightSlot` demands against `snap` (starting loads only when `slot.evaluateDemand(needed)` is `true`).
  - Renders every already-loaded slot (skipping standalone `timbrePanel.render(snap)` when `arrange.rightInspector` is loaded because `rightInspector.render(snap)` delegates to `timbrePanel.render(snap)`).
- **`whenSettled(): Promise<void>`:**
  - Loops `while (true)` collecting non-null `slot.pending()` promises across all 7 slots; returns immediately when `pending.length === 0`, otherwise awaits `Promise.allSettled(pending)`.
- **`dispose(): void`:**
  - Sets `this.disposed = true`, marks all 7 `SingleFlightSlot`s disposed, clears `this.pendingFocus = null`, clears hero audition timers, and invokes `this.pbQualityUnsub?.()` setting it to `null`.

### 3.7 `web/src/main.ts` & `web/src/editor/adapters/editorShell.ts` — Lean Composition Root & Lazy Shell

- **`web/src/main.ts`:**
  - Replace `import { WasmMcpClient, WasmScoreCoreClient } from "./core-client";` with `import { WasmScoreCoreClient } from "./core-client/wasmClient";`.
  - Replace `import { createWebAudioPlaybackRuntime } from "./playback";` with `import { createLiveWebAudioPlaybackRuntime } from "./playback/liveRuntime";`.
  - Remove `BrowserAgentBridgeAdapter` and `ByokComposeAdapter` imports; import `LazyAgentBridgeAdapter` from `./editor/adapters/lazyAgentBridgeAdapter`.
  - Construct:
    ```ts
    const agentBridge = new LazyAgentBridgeAdapter({
      loadMcpBridge: async () => {
        const { WasmMcpClient } = await import("./core-client/wasmMcpClient");
        return new WasmMcpClient();
      },
    });
    const { player: playback, loadStemExporter } = createLiveWebAudioPlaybackRuntime({
      forceSynth: config.forceSynth,
    });
    ```
  - Pass `loadStemExporter` and `agentBridge` into `new EditorShell({ ... })`.
- **`web/src/editor/adapters/editorShell.ts`:**
  - Delete all 14 lazy view imports (including `StemExportTarget`, `HeroAuditionCadence`, and `EditorPlaybackQualityPort` from `./timbrePanelView`).
  - Import `LazyStudioPanels`, `createLazyPanelAnchors`, `type EditorPlaybackQualityPort`, `type LazyPanelLoaderMap`, `type ShareSheetStemExportSlot`, `type StemExportTargetLike` from `./lazyStudioPanels`, and `isWarmableAgentBridge` from `./lazyAgentBridgeAdapter`.
  - Extend `EditorShellDeps` (backwards-compatible optional fields):
    - `readonly loadStemExporter?: () => Promise<StemExportPort>;`
    - `readonly panelLoaders?: Partial<LazyPanelLoaderMap>;`
    - `readonly onPanelLoadError?: (slot: LazyPanelSlotName, error: unknown) => void;`
  - Expose `public whenPanelsSettled(): Promise<void>` delegating to `this.lazyPanels.whenSettled()`.
  - Remove unconditional `await import("./onCanvasTokenView")` from `mount()`.
  - Inside `mount(container)`:
    1. Create only cold views (`BarReviewOverlayView`, `SheetViewport`, `ChromeHeaderView`, `ImportErrorBannerView`, `ImportWarningBannerView`, `RehearseDockView`) and `const anchors = createLazyPanelAnchors()`.
    2. Assemble `workspace`, `main`, and `app` with comment anchors in canonical sibling order (exact match to existing DOM order, zero wrapper `<div>`s).
    3. Instantiate `this.lazyPanels = new LazyStudioPanels({ ... })`.
    4. Run existing engine init, rule pack & timbre hydration, and `#s=` / `?preset=` / bare `/` demo boot.
    5. At end of `mount()` (guarded by `if (this.disposed) return;`), call `await this.whenPanelsSettled();` so Arrange or `EmptyPresetPicker` boot finishes hydrating active panels deterministically while `#s=` Rehearse boot resolves immediately with `0` lazy imports.
  - **Proactive Agent warming & `ValidateAgentReply`:**
    - In `renderViews(snap)`: if `snap.agentModalOpen && isWarmableAgentBridge(this.deps.agentBridge) && !this.deps.agentBridge.isLoaded()`, kick off `void this.deps.agentBridge.ensureLoaded().catch(() => undefined);`.
    - In `case "ValidateAgentReply"`: if `isWarmableAgentBridge(this.deps.agentBridge) && !this.deps.agentBridge.isLoaded()`, invoke async helper `void this.validateAgentReplyWhenReady(eff)` which awaits `ensureLoaded()` (catching failure cleanly), verifies `!this.disposed && this.session.snapshot().score === eff.currentScore`, and then calls `validateReply(...)` + dispatches `AgentValidationSucceeded` / `AgentValidationFailed`. Otherwise execute synchronously as before.
  - **Dual sync/async `StemExportPort` (`handleStemExport`):**
    - Maintain `private resolvedStemExporter: StemExportPort | null` initialized from `deps.stemExporter ?? null`.
    - `resolveStemExportSlot()` returns `null` when `!this.resolvedStemExporter && !this.deps.loadStemExporter` (hiding `share-audio-slot` with `0` buttons).
    - Obtain `target = this.lazyPanels.createStemExportTarget(snap.score.metadata.title, partId, slug)` (bail if null).
    - Set `this.stemBusyTarget = target.busyKey()`, `this.stemStatusText = \`Rendering ${target.filename()}...\``, re-render ShareSheet synchronously (`aria-busy="true"` immediately, blocking concurrent clicks!).
    - **Sync fast path** (when `this.resolvedStemExporter !== null`): execute `renderStem` + `downloadTextFile` + `finally` cleanup synchronously — 100% preserving existing synchronous tests (`editorShell.test.ts` Test 12 re-entrant click inside `onRender`!).
    - **Async lazy path** (when `this.resolvedStemExporter === null` and `this.deps.loadStemExporter` is provided): call `void this.runAsyncStemExport(target, snap)` which awaits `this.deps.loadStemExporter()`, checks `if (this.disposed) return;` (cancelling download cleanly), caches `this.resolvedStemExporter = exporter`, renders + downloads WAV, sets `stemStatusText` on error with `0` `console.error` calls, and clears `this.stemBusyTarget = null` + re-renders ShareSheet inside `finally`.
  - **Teardown (`dispose()`):**
    - Call `this.lazyPanels?.dispose()` and `isWarmableAgentBridge(this.deps.agentBridge) && this.deps.agentBridge.dispose?.()` alongside existing cleanup.

---

## 4. SOLID Interface Contracts & API Schemas

All new interfaces strictly satisfy **ISP (`<= 4` methods per interface)** and **DIP (consumers own narrow structural contracts)** while keeping `web/src/editor/domain/ports.ts` (exact `15` `export interface` blocks) and `web/src/contracts/playback.ts` completely untouched:

### 4.1 Playback Runtime Port (`web/src/playback/liveRuntime.ts` — `2` members `<= 4`)

```ts
export interface LiveWebAudioPlaybackRuntime {
  readonly player: PlaybackPort & PlaybackQualityPort;
  loadStemExporter(): Promise<StemExportPort>;
}

export function createLiveWebAudioPlayerCore(overrides?: Partial<PlaybackConfig>): {
  readonly config: PlaybackConfig;
  readonly player: WebAudioPlayer;
  readonly studioSampleLoader: StudioSampleLoader;
};

export function createStudioLoaderOfflineResolver(
  loader: StudioSampleLoaderPort,
): OfflineStudioAssetResolverPort;

export function createLiveWebAudioPlaybackRuntime(
  overrides?: Partial<PlaybackConfig>,
): LiveWebAudioPlaybackRuntime;
```

### 4.2 Lazy Agent Bridge Ports (`web/src/editor/adapters/lazyAgentBridgeAdapter.ts` — `<= 3` methods each)

```ts
export type DisposableMcpBridge = McpScoreBridgePort & { dispose?(): void };

export interface LoadedAgentBridgeHandle {
  readonly bridge: AgentBridgePort;
  readonly dispose?: () => void;
}

export interface LazyAgentBridgeLoaders {
  readonly loadMcpBridge: () => Promise<DisposableMcpBridge>;
  readonly loadBridge?: () => Promise<LoadedAgentBridgeHandle>;
}

export type WarmableAgentBridge = AgentBridgePort & {
  isLoaded(): boolean;
  ensureLoaded(): Promise<void>;
  dispose?(): void;
};
```

### 4.3 Inspector & Lazy Panel Ports (`arrangeRightInspectorView.ts`, `lazyStudioPanels.ts` — `<= 4` methods each)

```ts
/** Structural port in arrangeRightInspectorView.ts (2 members <= 4 ISP) */
export interface DockableTimbrePanel {
  readonly root: HTMLElement;
  render(snap: EditorSnapshot): void;
}

/** Structural port in lazyStudioPanels.ts (3 methods <= 4 ISP, mirrors timbrePanelView.ts) */
export type EditorPlaybackQualityMode = "fast-offline" | "studio-samples";

export interface EditorPlaybackQualityPort {
  getQualityMode(): EditorPlaybackQualityMode;
  setQualityMode(mode: EditorPlaybackQualityMode): void;
  onQualityModeChange(cb: (mode: EditorPlaybackQualityMode) => void): () => void;
}

/** Structural target contract avoiding static StemExportTarget import in editorShell.ts (4 methods <= 4 ISP) */
export interface StemExportTargetLike {
  busyKey(): string;
  filename(): string;
  toExportRequest(plan: PlaybackPlan, rehearsal: RehearsalState): StemExportRequest;
  downloadedStatus(): string;
}

/** Structural coordinator surface consumed by EditorShell (4 methods <= 4 ISP) */
export interface LazyStudioPanelsCoordinator {
  render(snap: EditorSnapshot): void;
  requestFocus(scope: DeferredFocusScope, stripMode?: "note" | "lyric"): void;
  whenSettled(): Promise<void>;
  dispose(): void;
}
```

- **ISP Verification:** Every new interface (`LiveWebAudioPlaybackRuntime`, `LazyAgentBridgeLoaders`, `DockableTimbrePanel`, `EditorPlaybackQualityPort`, `StemExportTargetLike`, `LazyStudioPanelsCoordinator`) has `2`–`4` methods/members (`<= 4`).
- **Frozen Contracts Verification:** `web/src/editor/domain/ports.ts` stays at exact `15` `export interface` blocks (`AgentBridgePort` stays `3` methods), and `web/src/contracts/playback.ts` (`StemExportPort`) stays untouched.

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Domain Enforcement in `web-code-split-lazy-studio` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm or Go dependencies; strictly native Vite/Rollup `manualChunks` + standard ES dynamic `import()` |
| **III–IV. Config & Backing Services** | Zero external network endpoints; relative `./` base path and static same-origin chunk imports work offline and on subpaths |
| **V. Build, Release, Run** | Deterministic content-hashed filenames across all 10 chunks plus preserved `__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, `__JIWA_DEMO_HASH__` |
| **VI. Stateless Processes** | `pkg/core/**` and `web/src/editor/domain/**` stay 100% pure and stateless; single-flight slot state lives strictly inside disposable adapter instances |
| **IX. Disposability** | Mid-flight `dispose()` guards across `SingleFlightSlot<T>`, `LazyStudioPanels`, `LazyAgentBridgeAdapter`, and async stem export guarantee zero DOM/timer/MCP leaks |
| **X. Dev/Prod Parity** | Production `vite build` and Vitest share `web/vite.config.ts`; test suites exercise real dynamic imports via `whenPanelsSettled()` plus deterministic deferred spies |
| **XI. Deterministic Agent/Test Contracts** | Typed `AgentErrorVO` (`ErrBridgeNotReady`, `ErrBridgeLoadFailed`, `ErrByokAborted`), preserved `data-testid` anchors, `aria-busy` transitions, and zero `console.error` on handled failures |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new class in this domain owns non-trivial state transitions or invariants — zero anemic `0`-method data structs:

1. **Behavioral Coordinator — `SingleFlightSlot<T>` (`web/src/editor/adapters/lazyStudioPanels.ts`):** Encapsulates the full lazy-slot transition table (`evaluateDemand`, `startLoad`, `isLoaded`, `get`, `pending`, `markDisposed`), enforcing single-flight promise deduplication, rising-edge anti-retry-storm gating across 60fps `PlayheadTick` frames, and post-dispose cancellation in one cohesive unit.
2. **Value Object — `DeferredFocusIntent` (`web/src/editor/adapters/lazyStudioPanels.ts`):** Frozen immutable value object encapsulating deferred focus scope, `stripMode`, owning slot resolution (`ownerSlot()`), and snapshot validation (`matchesSnapshot(snap)`) to prevent post-Escape focus theft.
3. **Virtual Proxy — `LazyAgentBridgeAdapter` (`web/src/editor/adapters/lazyAgentBridgeAdapter.ts`):** Implements `AgentBridgePort` transparently with lazy dynamic loading, DIP-injected `loadMcpBridge` (preserving `docs/ontology.cue` boundaries), pre-load `AgentErrorVO` fallback, dual `AbortSignal` checks, and mid-flight MCP handle disposal.
4. **Facade / Coordinator — `LazyStudioPanels` (`web/src/editor/adapters/lazyStudioPanels.ts`):** Orchestrates all 7 lazy slots, comment-anchor DOM insertion, bidirectional `TimbrePanelView` <-> `ArrangeRightInspectorView` docking (`ac27`), co-loaded `HeroAuditionCadence` / `StemExportTarget` lifecycle, lazy `pbQuality` subscription, and the `whenSettled()` convergence barrier.
5. **Strategy Delegate — Live Quality-Aware `StemExportPort` (`web/src/playback/liveRuntime.ts`):** Lazily loads `PureStemExporter` and `NaturalStudioStemExporter` on first export and delegates `renderStem(req)` dynamically using the live `player.getQualityMode()` and shared `StudioSampleLoader` without pinning offline DSP code into cold boot.
6. **Existing Aggregate Root Preserved — `EditorSession` (`web/src/editor/domain/editorSession.ts`):** Remains the sole owner of posture, modal, popover, focus-scope, and rehearsal state transitions; all lazy adapters react strictly to `EditorSnapshot` projections and dispatch `EditorAction`s without mutating session state directly.
