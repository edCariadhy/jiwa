# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`code-split-entry-bundle-and-lazy-studio-chunks`)

> **Epic:** `code-split-entry-bundle-and-lazy-studio-chunks` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 2 of 4)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(zero visual, CSS, or layout redesign)*, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [web-code-split-lazy-studio]`  
> **Execution Waves:** `domain_waves: [web-code-split-lazy-studio:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Today the web app ships nearly its entire TypeScript codebase inside one 514-kilobyte startup file, forcing mobile rehearsal links to download unused arranging panels, AI bridges, and offline audio renderers. This architecture splits the build into a lean startup hub, four preloaded core modules, and five lazy studio chunks fetched only when opened. The trade-off is asynchronous panel hydration inside the editor shell, keeping mobile rehearsal boot free of studio code while shrinking the entry chunk below 95 kilobytes raw.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single Wave 1 domain: `web-code-split-lazy-studio` (3 ordered phases) |
| **Entry Bundle Budget** | Target ~88–94 KB raw (~24–27 KB gzip); hard ceiling 160 KB / 60 KB |
| **Chunk Topology** | Acyclic 10-chunk ES graph: 5 cold-boot chunks and 5 lazy studio chunks |
| **Ontology Compliance** | Zero edits to `docs/ontology.cue`; composition root injects lazy MCP factory |
| **Contract & ISP Safety** | Frozen 15-interface `ports.ts`, frozen `StemExportPort`, compatible playback barrel |
| **Goal Oracle Exit** | Advance fast-boot oracle from 3/7 (42.86%) to 4/7 (57.14%) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir singer Nadia on a 390-pixel mobile browser and choir director Bima on a 1440-pixel desktop browser through the split-bundle runtime:

1. **Lean mobile rehearsal boot:** Nadia taps a shared `#s=` rehearsal link over cellular data. Her browser downloads only the ~90 KB entry chunk plus four parallel core chunks (contracts, domain, engraver, live playback), issuing zero fetches for Arrange, Agent, Timbre, Share, or Modal scripts.
2. **Immediate rehearsal playback:** The header, score viewport, and rehearsal dock mount synchronously during boot. Nadia switches Alto spotlight, plays the score, and steps loops with zero extra script downloads and zero layout shifts.
3. **Independent timbre drawer in Rehearse:** Nadia opens Playback Timbre to select Studio Samples. Only the ~11 KB timbre chunk loads on demand, mounts floating inside the app root, syncs quality mode, and pulls zero arranging code.
4. **Seamless Arrange transition on desktop:** Bima switches into Arrange mode on desktop. The ~42 KB arrange chunk loads once via single-flight memoization, inserts docks at comment anchors in canonical DOM order, and docks any open timbre drawer inside the right inspector.
5. **On-demand AI compose and WAV stem export:** When Bima opens Agent Studio or exports a full-mix WAV inside Share, the ~25 KB agent chunk or ~21 KB share-stem chunk loads on demand with immediate busy state, disposal safety, and zero cold-boot tax.

### Non-Negotiable Architectural Invariants

- **Strict ontology isolation (`docs/ontology.cue`):** The `web_editor` domain imports only `web_contracts`. The lazy agent adapter never imports `core-client` directly; instead, the composition root injects a dynamic MCP loader callback.
- **Zero Rollup chunk cycles:** An explicit `contracts` leaf chunk absorbs shared types and rational math so `engraver` and `editor-domain` never form circular references with `index`.
- **Zero lazy fetches on `#s=` rehearsal boot:** Neither `main.ts` nor `editorShell.ts` may statically import any of the 14 lazy view files, MCP/BYOK adapters, or offline WAV renderers.
- **Frozen ports and domain ratchets:** Leave `ports.ts` (exact 15 `export interface` blocks), `editorSession.ts`, `contracts/playback.ts`, and `pkg/core/**` completely untouched.
- **Charter path guardrails:** Restrict every edit strictly to Charter Allowed Paths (`web/vite.config.ts`, `web/src/**`, `docs/epics/**`) with zero edits to protected or forbidden harness paths.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2 of the fast-boot goal, `jiwa` decomposes its monolithic browser bundle into an acyclic 10-chunk split-bundle single-page application without altering the Go WebAssembly core or domain ports.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Nadia (Choir Singer)** | Mobile User (390px) | Opens `#s=` link; downloads 5 cold chunks only, saving ~118 KB raw |
| **Bima (Choir Director)** | Desktop User (1440px) | Triggers lazy Arrange, Agent, Timbre, and Share/WAV chunks on demand |
| **Adi (Core Maintainer)** | Developer & CI | Audits chunk DAG, 15-interface ISP ratchet, ontology, and Vitest suite |
| **Same-Origin Static Host** | Runtime Host | Serves Vite hashed ES chunks with `modulepreload` and `./` relative paths |
| **Frozen Local Engines** | Read-Only Boundary | Go WASM core, `web_contracts`, `ports.ts`, and `docs/ontology.cue` stay frozen |
| **Verification & Oracle** | Quality Harness | Certifies bundle budget, `>= 4` chunks, Vitest `T1`–`T8`, and `4/7` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic runs as **one cohesive Wave 1 bounded domain** (`web-code-split-lazy-studio`). Build rules, composition-root wiring, playback runtime decoupling, and lazy shell adapters share one tightly coupled module graph that verifies cleanly as one wave.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** This epic owns one bounded domain and introduces zero cross-domain lifecycles. `EditorSession` already governs every posture, modal, and playback transition; lazy panel loading is pure single-flight promise memoization guarded by disposal.

### Bounded Domain Ownership Matrix (Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-code-split-lazy-studio` (Wave 1)** | `web/vite.config.ts`, `web/src/main.ts`, `web/src/core-client/wasmMcpClient.ts`, `web/src/playback/{liveRuntime,index}.ts`, `web/src/editor/adapters/{lazyAgentBridgeAdapter,lazyStudioPanels,arrangeRightInspectorView,editorShell}.ts`, unit tests | `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/engraver/**`, 14 lazy view files, `pkg/core/**` | `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/**`, `web/e2e/**`, `web/public/sw.js`, `docs/ontology.cue`, protected paths |

### Rationale for Single-Wave Execution

1. **Tight build-to-adapter coupling:** Rollup chunk boundaries in `vite.config.ts` depend directly on removing static barrel imports in `main.ts`, `liveRuntime.ts`, and `editorShell.ts`.
2. **Unified verification bar:** The bundle-budget oracle checks the assembled production graph as a whole; splitting into multi-wave PRs would create broken intermediate states.
3. **Clean cross-epic boundaries:** Service Worker WASM caching stays in Epic 3, and dual-viewport Playwright lazy-chunk network tests stay in Epic 4.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Resolved Cross-Domain Trap

`docs/ontology.cue` is a **Protected Path** under the goal charter and currently passes `bizwf ontology check` across `209` files with `0` diagnostics. Auditing `docs/ontology.cue` caught one cross-domain boundary violation in the PRD draft before implementation began:

- **Caught Trap:** PRD Decisions 1 and 3 proposed dynamically importing `wasmMcpClient` from `core-client` inside `lazyAgentBridgeAdapter.ts`. Because `lazyAgentBridgeAdapter.ts` lives under `web_editor`, whose `allowed_imports` list contains only `web_contracts`, importing `web_core_client` violates the ontology.
- **Architectural Resolution (DIP at Composition Root):** Keep `lazyAgentBridgeAdapter.ts` strictly inside `web_editor` with zero imports from `core-client`. Inject a `loadMcpBridge` factory from `main.ts` (the composition root outside all domain boxes), which performs the lazy dynamic import of `wasmMcpClient`.

| Ontology Domain | Declared `allowed_imports` | Epic 2 Architectural Compliance |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Adds lazy panel and agent adapters importing only `web_contracts` and peer editor files |
| **`web_playback`** | `["web_contracts"]` | Adds `liveRuntime.ts` with dynamic imports strictly to peer `playback/core` stem renderers |
| **`web_core_client`** | `["web_contracts"]` | Makes `TextEncoder` lazy in `wasmMcpClient.ts`; zero new imports |
| **`web_contracts`** | `[]` | Untouched; `StemExportPort` and `McpScoreBridgePort` stay frozen |
| **Composition Root (`main.ts`)** | Outside domain boxes | Imports `wasmClient`, `liveRuntime`, and injects dynamic `wasmMcpClient` loader |

### `coding-ontology/v1` Craft Alignment (`System` / `Module` Tier)

- **Dependency Inversion (DIP):** `LazyAgentBridgeAdapter` depends on the structural `McpScoreBridgePort` contract from `web_contracts` and receives its concrete loader from `main.ts`.
- **Interface Segregation (`ISP <= 4`):** `ports.ts` stays frozen at 15 interfaces. The new structural `DockableTimbrePanel` contract exposes only `root` and `render`, and `LazyStudioPanels` stays hidden behind a focused coordinator API.
- **Pure core vs. impure shell:** Dynamic `import()`, DOM comment anchors, focus timers, and disposal guards remain strictly inside adapter modules; domain and Go core stay 100% pure.
- **Flat guard clauses & complexity:** Keep each lazy slot helper under 50 lines with nesting `<= 3`, flat disposal early returns, and zero nested `try`/`if` pyramids.

---

## 5. Frozen Build, Runtime & Adapter Contracts

### 5.1 Deterministic 10-Chunk Vite Split (`web/vite.config.ts`)

Replace `manualChunks: undefined` with a pure `(id: string) => string | undefined` matcher that normalizes Windows slashes (`id.replace(/\\/g, "/")`) and evaluates specific lazy paths **before** broader subsystem paths.

| Priority | Normalized Path Match | Emitted Chunk | Load Class |
| :---: | :--- | :--- | :--- |
| 1 | `/src/contracts/` | `contracts` | Cold parallel leaf |
| 2 | `/src/playback/core/stemExporter` or `naturalStemRenderer` or `/src/editor/adapters/shareSheetView` | `share-stem` | On-demand lazy |
| 3 | `/src/core-client/wasmMcpClient`, `mcpTypes`, `/src/editor/adapters/{agentBridgeModalView,browserAgentBridgeAdapter,byokComposeAdapter}` | `agent` | On-demand lazy |
| 4 | `/src/editor/adapters/{arrangeLeftDockView,arrangeNotationPaletteView,arrangeRightInspectorView,choralLinterRailView,ghostDiffBarView,miniDslStripView,cursorMicroHudView,onCanvasTokenView}` | `arrange` | On-demand lazy |
| 5 | `/src/editor/adapters/timbrePanelView` | `timbre` | On-demand lazy |
| 6 | `/src/editor/adapters/{commandPaletteView,shortcutModalView,emptyPresetView}` | `modals` | On-demand lazy |
| 7 | `/src/engraver/` | `engraver` | Cold parallel |
| 8 | `/src/playback/` | `playback` | Cold parallel |
| 9 | `/src/editor/domain/` | `editor-domain` | Cold parallel |
| 10 | Everything else (`main.ts`, `wasmClient`, cold shell views) | `undefined` (`index-*.js`) | Cold entry hub |

- **Never return `"index"`:** Returning `undefined` for entry modules guarantees Rollup emits `index-*.js` for the fast-boot oracle matcher.
- **Preserve build invariants:** Keep `base: "./"`, `assetsDir: "assets"`, default `modulePreload: true`, and all three content-hash defines (`__JIWA_WASM_HASH__`, `__JIWA_WASM_EXEC_HASH__`, `__JIWA_DEMO_HASH__`).

### 5.2 Core-Client Hygiene & Zero-Eager Entrypoint (`wasmMcpClient.ts`, `main.ts`)

- **Lazy `TextEncoder` (`web/src/core-client/wasmMcpClient.ts`):** Replace module-scope `const UTF8_ENCODER = new TextEncoder()` with a lazy `getUtf8Encoder()` helper so Rollup recognizes `wasmMcpClient.ts` as side-effect-free.
- **Direct submodule imports (`web/src/main.ts`):**
  - Import `WasmScoreCoreClient` directly from `./core-client/wasmClient` (never from `./core-client`).
  - Import `createLiveWebAudioPlaybackRuntime` directly from `./playback/liveRuntime` (never from `./playback`).
  - Delete static imports of `WasmMcpClient`, `ByokComposeAdapter`, and `BrowserAgentBridgeAdapter`.
  - Construct `LazyAgentBridgeAdapter` with an injected `loadMcpBridge` callback that dynamically imports `./core-client/wasmMcpClient` and instantiates `WasmMcpClient`.
  - Pass `{ player: playback, loadStemExporter }` from `createLiveWebAudioPlaybackRuntime` into `EditorShellDeps` instead of an eager `stemExporter`.

### 5.3 Lean Live Playback Runtime (`web/src/playback/liveRuntime.ts`, `index.ts`)

```ts
export interface LiveWebAudioPlaybackRuntime {
  readonly player: PlaybackPort & PlaybackQualityPort;
  loadStemExporter(): Promise<StemExportPort>;
}

export function createLiveWebAudioPlayerCore(
  overrides?: Partial<PlaybackConfig>,
): {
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

- **Zero static stem-exporter imports:** `liveRuntime.ts` must not statically import `stemExporter.ts` or `naturalStemRenderer.ts`.
- **Single-flight unpoisoned cache:** `loadStemExporter()` deduplicates concurrent calls, dynamically imports both offline renderers in parallel, and wraps them in a quality-aware delegate checking live `player.getQualityMode()` and sharing `studioSampleLoader`. If dynamic import rejects, clear the cached promise so the next click retries cleanly.
- **Backwards-compatible barrel (`web/src/playback/index.ts`):** Retain `createWebAudioPlaybackRuntime()`, `createWebAudioPlayer()`, and all existing exports by delegating core player creation to `createLiveWebAudioPlayerCore()`.

### 5.4 Ontology-Safe `LazyAgentBridgeAdapter` (`web/src/editor/adapters/lazyAgentBridgeAdapter.ts`)

```ts
export type DisposableMcpBridge = McpScoreBridgePort & { dispose?(): void };

export interface LazyAgentBridgeLoaders {
  readonly loadMcpBridge: () => Promise<DisposableMcpBridge>;
  readonly loadBridge?: () => Promise<{
    readonly bridge: AgentBridgePort;
    readonly dispose?: () => void;
  }>;
}

export class LazyAgentBridgeAdapter implements AgentBridgePort {
  public constructor(loaders: LazyAgentBridgeLoaders);
  public isLoaded(): boolean;
  public ensureLoaded(): Promise<void>;
  public dispose(): void;
  public validateReply(req: AgentBridgeValidateRequest): AgentValidationResult;
  public compileProposedPlayback(
    proposedScore: ScoreDTO,
    options?: { readonly humanize?: boolean },
  ): AgentCompilePlaybackResult;
  public composeWithByok(req: AgentByokComposeRequest): Promise<ByokComposeResult>;
}
```

- **Zero `core-client` imports:** Default internal composition awaits `loaders.loadMcpBridge()`, `import("./byokComposeAdapter")`, and `import("./browserAgentBridgeAdapter")` in parallel, returning `{ bridge: new BrowserAgentBridgeAdapter(mcp, new ByokComposeAdapter()), dispose: () => mcp.dispose?.() }`.
- **Pre-load and failure safety:** Synchronous `validateReply` and `compileProposedPlayback` kick off `void this.ensureLoaded()` if cold and return a typed `AgentErrorVO` (`ErrBridgeNotReady` or `ErrBridgeLoadFailed`) without throwing. Failed `ensureLoaded()` clears the single-flight slot so retries succeed.
- **Abort and disposal hygiene:** `composeWithByok` checks `req.signal?.aborted` both before and after `await this.ensureLoaded()`. Calling `dispose()` during an in-flight load flags disposal and immediately invokes `dispose?.()` on the late-arriving MCP handle.
- **Proactive shell warming:** `EditorShell` triggers `ensureLoaded()` when `agentModalOpen` becomes true. If `ValidateAgentReply` runs before warming finishes, `EditorShell` awaits `ensureLoaded()` and guards continuation with disposal and score identity checks.

### 5.5 `LazyStudioPanels`, Comment Anchors & Inspector Decoupling

#### Seven Lazy Slots (`web/src/editor/adapters/lazyStudioPanels.ts`)

| Slot Key | Loaded Modules & Value Helpers | Demand Predicate (`isNeeded`) | Anchor & Host |
| :--- | :--- | :--- | :--- |
| **`arrange`** | 8 Arrange views (`LeftDock`..`OnCanvasTokenView`) | Arrange with score, or `MiniDslStrip` focus | `main` & `workspace` & `.jiwa-app` anchors |
| **`agentModal`** | `AgentBridgeModalView` | `agentModalOpen` or `AgentModal` focus | `.jiwa-app` anchor |
| **`timbrePanel`** | `TimbrePanelView` | `timbrePanelOpen` (Rehearse or Arrange) | Inspector slot or `.jiwa-app` anchor |
| **`shareSheet`** | `ShareSheetView` + `StemExportTarget` | `activePopover === "share-sheet"` with score | `.jiwa-app` anchor |
| **`commandPalette`** | `CommandPaletteView` | `focusScope === "CommandPalette"` | `.jiwa-app` anchor |
| **`shortcutModal`** | `ShortcutModalView` | `shortcutModalOpen` | `.jiwa-app` anchor |
| **`emptyPreset`** | `EmptyPresetView` + `HeroAuditionCadence` | `substate === "EmptyPresetPicker"` | `.jiwa-workspace` anchor |

- **Zero static lazy imports in `editorShell.ts`:** Remove all 14 view imports including value classes `StemExportTarget` and `HeroAuditionCadence`. Define or re-export the structural `EditorPlaybackQualityPort` type in `lazyStudioPanels.ts` so `editorShell.ts` has zero imports from `timbrePanelView.ts`.
- **Comment anchors (zero wrapper divs):** Place `document.createComment(...)` markers inside `.jiwa-main`, `.jiwa-workspace`, and `.jiwa-app`. Late inserts use `anchor.parentNode.insertBefore(node, anchor)` so `main.children` stays strictly `["arrange-left-dock", "jiwa-workspace", "arrange-right-inspector"]` and modals remain direct children of `.jiwa-app`.
- **Decoupled `ArrangeRightInspectorView` (`ac27`):** Define structural `DockableTimbrePanel` (`{ readonly root: HTMLElement; render(snap: EditorSnapshot): void }`), make constructor `timbrePanel` optional, and add `attachTimbrePanel(panel: DockableTimbrePanel)`. Both load orders (Timbre-first and Arrange-first) dock cleanly in Arrange and reparent back to `.jiwa-app` in Rehearse.
- **Anti-retry-storm & deferred focus:** Track per-slot rising-edge demand (`wasNeeded`) so a rejected chunk never loops on 60fps `PlayheadTick` renders and retries cleanly on the next rising edge. Queue pending `FocusScopeElement` intents and invoke `.focus()` only after `render(latestSnap)` completes and only if `latestSnap.focusScope` still matches.
- **Lazy quality sync & deterministic barrier:** Subscribe to `pbQuality.onQualityModeChange` only once `TimbrePanelView` loads, sync current quality mode immediately, and unsubscribe on `dispose()`. Expose `whenPanelsSettled(): Promise<void>` on `EditorShell` looping until no lazy slot promises remain in flight.
- **Dual sync/async `StemExportPort`:** Accept optional `loadStemExporter?: () => Promise<StemExportPort>` alongside `stemExporter?: StemExportPort` on `EditorShellDeps`. Hide `share-audio-slot` when both are absent; preserve sync execution when already resolved; otherwise set `aria-busy="true"` immediately, block re-entry, await the lazy loader, guard against disposal, and clear busy state in `finally`.

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Entry JS Raw Size** | ~88–94 KB | `<= 163,840 B` (160 KB) | `AC-1` |
| **Entry JS Gzip-9 Size** | ~24–27 KB | `<= 61,440 B` (60 KB) | `AC-1` |
| **Chunk Count & Cycles** | 10 chunks, 0 cycles | `>= 4` chunks, 0 Rollup cycles | `AC-1` |
| **Mobile `#s=` Lazy Loads** | 0 lazy fetches | 0 Arrange/Agent/Modal fetches | `AC-2` |
| **Gate #2 WASM Cold Boot** | `< 300ms` | `< 300ms` (`gate2Parity.test.ts`) | `AC-10` |
| **Goal Oracle Progress** | `4/7` (`57.14%`) | Checks 1, 2, 3, and 5 green | `AC-12` |

### Ordered Verification Sequence (Wave 1 -> Stage 7 Certification)

1. **Production Bundle & Acyclic DAG Gate (`AC-1`–`AC-3`):**
   - Run `npm --prefix web run build` and verify zero circular-chunk warnings.
   - Verify `web/dist/assets/` contains `>= 4` JS chunks (targeting all 10 named chunks), `index-*.js <= 163,840 B` raw and `<= 61,440 B` gzip, zero statically inlined `demoAbideWithMe` strings, and zero static edges from `index-*.js` to any lazy chunk.
2. **Typecheck, Deterministic Unit & Contract Gate (`AC-4`–`AC-11`):**
   - Run `npm --prefix web run typecheck && npm --prefix web run test`.
   - Verify new `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` passes all eight deterministic deferred-spy scenarios (`T1`–`T8`).
   - Verify updated `editorShell.test.ts` and `timbre.test.ts` pass with `whenPanelsSettled()`, and `valueObjects.test.ts` + `domainPurity.test.ts` + `gate2Parity.test.ts` pass unchanged.
3. **Ontology, Core Regression & Goal Oracle Gate (`AC-10`, `AC-12`):**
   - Run `bizwf ontology check --json` and confirm `status: "ok"` (`0` diagnostics).
   - Run `go test -race -count=1 ./pkg/core/...` and `./scripts/goal-fast-boot-secular-demo-oracle.sh`, confirming `4/7` checks pass (`BIZWF_ORACLE_METRIC=57.14`) and all edits stay strictly inside Charter Allowed Paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `code-split-entry-bundle-and-lazy-studio-chunks` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm or Go dependencies (native Vite/Rollup and ES `import()` only) |
| **Config & Build Parity (III, V, X)** | Deterministic `manualChunks`, content-hashed chunks, and `?v=<12-hex>` asset defines shared with Vitest |
| **Stateless Core (VI)** | Pure `pkg/core` and `web/src/editor/domain` remain untouched and stateless with zero browser coupling |
| **Disposability (IX)** | Mid-flight `dispose()` guards on `LazyStudioPanels`, `LazyAgentBridgeAdapter`, and async stem export prevent leaks |
| **Deterministic Contracts (XI)** | Stable `data-testid` anchors, typed `AgentErrorVO` errors, and `whenPanelsSettled()` remove test timing flakiness |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Zero edits to `pkg/core/**`; verified with `go test -race -count=1 ./pkg/core/...` |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutations; `web_editor` imports `web_contracts` only; `ports.ts` frozen at 15 interfaces |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Preserves `VerovioEngraver` port and `?v=<sha256>` runtime hashes; zero *notasi angka* footprint |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/.../` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go `-race`, Vite bundle-budget DAG audit, Vitest `T1`–`T8`, ontology check, and `4/7` oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **one Wave 1 bounded domain**:

1. **Wave 1 — `domains/web-code-split-lazy-studio/`:**
   - **Phase 1 (Build DAG & Lean Live Playback):** Configure normalized `manualChunks(id)` in `web/vite.config.ts` (matching stem exporters to `share-stem` before `/src/playback/`, isolating `contracts` leaf, never returning `"index"`). Make `TextEncoder` lazy in `web/src/core-client/wasmMcpClient.ts`. Add `web/src/playback/liveRuntime.ts` with zero static stem-exporter imports and single-flight unpoisoned `loadStemExporter()`, while keeping `web/src/playback/index.ts` 100% backwards-compatible.
   - **Phase 2 (Ontology-Safe Lazy Adapters & Shell Wiring):** Implement `web/src/editor/adapters/lazyAgentBridgeAdapter.ts` with DIP-injected `loadMcpBridge` (**zero imports from `core-client`**), pre-load `AgentErrorVO` safety, `AbortSignal` checks, and mid-load disposal cleanup. Implement `web/src/editor/adapters/lazyStudioPanels.ts` (7 slots, comment anchors, rising-edge demand, deferred `FocusScopeElement`, lazy `pbQuality` subscription, disposal cancellation). Decouple `ArrangeRightInspectorView` with optional `DockableTimbrePanel` and `attachTimbrePanel()`. Wire `web/src/main.ts` (direct `wasmClient` + `liveRuntime` + DIP `loadMcpBridge`) and `web/src/editor/adapters/editorShell.ts` (zero static lazy view imports, dual sync/async `StemExportPort`, proactive Agent warming, `whenPanelsSettled()`).
   - **Phase 3 (Deterministic Tests & 4/7 Oracle Certification):** Add `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` covering `T1`–`T8` via deferred loader spies; update impacted tests in `editorShell.test.ts` and `timbre.test.ts` with `whenPanelsSettled()`. Keep `ports.ts`, `editorSession.ts`, `contracts/**`, `pkg/core/**`, `web/e2e/**`, and `docs/ontology.cue` strictly untouched. Certify `npm --prefix web run build` (10 chunks, 0 cycles, `index-*.js <= 160 KB` raw / `<= 60 KB` gzip), `typecheck`, `test`, `bizwf ontology check --json`, `go test -race -count=1 ./pkg/core/...`, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` (`4/7`, `57.14%`).
