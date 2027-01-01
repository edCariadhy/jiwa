# 05a. TRD II — Domain & Essential Complexity Design (`web-studio-home-landing-and-e2e`)

> **Epic:** `studio-home-landing-ode-to-joy-hero-and-e2e` (`jiwa` — Goal `studio-home-landing-and-ode-to-joy-hero`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `web-studio-home-landing-and-e2e` *(Wave 1 — 3 ordered internal implementation phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:studio-home-landing-and-ode-to-joy-hero`), `02b-epic-prd.md` (`approved_by: goal-charter:studio-home-landing-and-ode-to-joy-hero`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`web-studio-home-landing-and-e2e`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-web-studio-home-landing-and-e2e-state.excalidraw](../../diagrams/05a-web-studio-home-landing-and-e2e-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `pkg/core/**`, or `web/src/editor/domain/ports.ts`)  
> **Exclusive Write Scope:** `web/src/editor/domain/{actions,effects,agentBridgePolicy,editorSession,studioHomePolicy}.ts`, `web/src/editor/adapters/{emptyPresetView,heroAuditionController,chromeHeaderView,commandPaletteView,agentBridgeModalView,sheetViewport,lazyStudioPanels,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/**/__tests__/*.test.ts`, `web/e2e/studio-home-landing.spec.ts`  
> **Forbidden / Protected Paths:** `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/public/jiwa-core.wasm`

---

## In Three Sentences

Bare visits to Jiwa currently bypass the landing screen and auto-load *Ode to Joy* directly onto `.jiwa-sheet`, while the hidden empty view still contains a one-bar cadence stub and blocks MCP onboarding when no score is loaded. This domain design isolates pure Studio Home return-reset and score-optional MCP opening rules inside `web/src/editor/domain/` (`studioHomePolicy.ts` + `agentBridgePolicy.ts`, keeping `editorSession.ts <= 490` LOC and `ports.ts` untouched) while placing non-blocking background warmup, real sixteen-bar Beethoven *Ode to Joy* audition (`HeroAuditionController`), Figma-style responsive Studio Home UI, and dual-viewport Playwright certification strictly in adapters and E2E tests. Shared `#s=1...` links bypass Studio Home with zero `arrange-`, `agent-`, or `modals-` chunks fetched, moving `./scripts/goal-studio-home-oracle.sh` from `3/6` to `6/6` (`100.0%`).

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Domain Core** | New `studioHomePolicy.ts` (`<= 70` LOC) + `agentBridgePolicy.ts` update; `editorSession.ts <= 490` LOC; zero DOM globals |
| **Locked Interfaces** | `web/src/editor/domain/ports.ts` untouched (`15` exported interfaces, each `<= 4` methods) |
| **Bare `/` Boot (`SD-1`)** | Immediate `BootToEmpty` (`studio-home`, `.jiwa-sheet` hidden) while WASM, Verovio, and demo JSON warm in parallel |
| **16-Bar Audition (`SD-2`)** | Lazy `HeroAuditionController` compiles real `ode-to-joy.jiwa.json` via Go core with live S/A/T/B spotlights and clean teardown |
| **Score-Null MCP (`SD-3`)** | `OpenAgentBridge(initialTab: "mcp")` allowed on Studio Home in Arrange; Rehearse & hash-lock airgap stays absolute |
| **Bundle & E2E Gate** | `index-*.js <= 160 KB` raw / `<= 60 KB` gz (`>= 4` chunks); Desktop `1440x900` + Mobile `390x844` E2E; `6/6` oracle |

---

## 1. First-Principles Domain Invariants

Before binding any DOM element, CSS class, or Web Audio adapter, `web-studio-home-landing-and-e2e` is governed by three coupled state machines (`SD-1`, `SD-2`, `SD-3`) and six irreducible domain invariants:

```text
SD-1 (Session Reducer):  EditorSnapshot x (BootToEmpty | ReturnToStudioHomeRequested | ReturnToStudioHome) -> (EditorSnapshot', readonly EditorEffect[])
SD-2 (Hero Audition):    HeroAuditionState x (TogglePlay | ToggleVoice | Stop | PlaybackEnded | LeaveHome | Dispose) -> HeroAuditionState'
SD-3 (Agent Modal Gate): (Posture, ReadOnlyHashLock, Score | null, initialTab?) -> CanOpenAgentBridgeSpec -> boolean
```

![Layer-3 Domain & Controller State Machines](../../diagrams/05a-web-studio-home-landing-and-e2e-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-web-studio-home-landing-and-e2e-state.excalidraw](../../diagrams/05a-web-studio-home-landing-and-e2e-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Single-Owner Entry & Sheet Visibility Invariant (`AC-1`, `AC-7`):**
   - On bare `/` (`!hash.startsWith("#s=") && !initialPreset`), the session enters `EmptyPresetPicker` (`score === null`, `.jiwa-sheet` `hidden === true`) immediately while WASM, Verovio, and `ode-to-joy.jiwa.json` warm concurrently.
   - `.jiwa-sheet` MUST initialize with `root.hidden = true` and MUST remain `hidden === (snap.score === null)` on every render, preventing any race between `[data-testid="hero-open-score-btn"]` and `.jiwa-sheet` visibility.
   - `#s=1...` shared links and `?preset=` URLs retain blocking engine initialization and jump straight to `BootWithHash` or `SelectPreset`, fetching `0` `modals-`, `0` `arrange-`, and `0` `agent-` chunks on `#s=`.
2. **Return-to-Home Purity vs. Malformed-Link Error Preservation (`AC-6`):**
   - `BootToEmpty` MUST remain unchanged (`{ ...next, substate: "EmptyPresetPicker" }`) so malformed `#s=` links that dispatch `BootFailed` followed by `BootToEmpty` preserve `errorBanner`.
   - Returning home from an active score uses a dedicated two-step transition: `ReturnToStudioHomeRequested` (no-op if already on Studio Home with `score === null`, otherwise emits `ConfirmReturnToStudioHome`) followed by `ReturnToStudioHome` (invokes `StudioHomePolicy.buildReturnReset(snap)` after dirty confirmation passes and shell resources are torn down).
   - If `RequiresDirtyDiscardConfirmSpec.isSatisfiedBy(snap.history)` is `true` and `ui.confirmDiscardUnsaved()` returns `false`, zero state is mutated and the active score remains intact.
3. **Real 16-Bar Audition Isolation & Zero-Core-Overwrite Guard (`AC-2`, `AC-3`):**
   - The legacy 1-bar `HERO_CADENCE_STEPS` stub is deleted permanently. Hero audition compiles the real 16-bar Beethoven *Ode to Joy* SATB score (`ode-to-joy.jiwa.json`, `16` bars, `32.0s`, part IDs by role: Soprano `p_17`, Alto `p_97`, Tenor `p_175`, Bass `p_253`) through the Go WASM core once and caches `{ plan, partIdByRole }`.
   - Before invoking `corePersist.loadJson(demoJson)` on the singleton WASM session, `HeroAuditionController` MUST verify `isOnStudioHome()` (`snap.substate === "EmptyPresetPicker" && snap.score === null`) under a monotonic `auditionGen` token so background audition can never clobber an active user score.
   - Leaving Studio Home (via Open Demo, Template, Import, or `dispose()`) or receiving `pbObs.onEnded` MUST stop playback, reset `pbRehearse.setMixState` to full SATB (`{ mode: "full", focusedPartId: null, mutedPartIds: [] }`), and invalidate `planLoadedInPlayback` so voice spotlights never leak into the editor.
4. **Score-Optional MCP Onboarding with Absolute Rehearse Airgap (`AC-5`, `AC-7`):**
   - `CanOpenAgentBridgeSpec` evaluates:
     - `posture === "rehearse" || readOnlyHashLock === true` -> **ALWAYS `false`**, regardless of `initialTab` or `score`.
     - `posture === "arrange" && !readOnlyHashLock && initialTab === "mcp"` -> **`true`** even when `score === null`.
     - `posture === "arrange" && !readOnlyHashLock && (initialTab === "byok" || initialTab === undefined)` -> **`score !== null`** (100% backward compatible with all existing tests).
   - Opening Agent Studio transitions `agentModalTab` to `action.initialTab ?? "byok"`. `AgentBridgeModalView` synchronizes its visible tab on every `closed -> open` edge so clicking `hero-connect-agent-btn` always lands on `agent-tab-mcp` (`aria-selected="true"`, `agent-panel-mcp` visible) rather than a stale prior tab.
5. **Race-Free Async Engine Warmup Fence (`AC-1`, `AC-2`, `AC-3`, `AC-5`):**
   - Background warmup catches initialization errors silently during bare `/` boot so no `unhandledRejection` ever fires.
   - Clicking any engine-requiring action on Studio Home before warmup resolves (`LoadDemo`, `SelectPreset`, `PickAndLoadJson`, `PickAndImportMusicXml`, `HydrateRehearsalLink`, `hero-play-btn`, or `agent-mcp-selftest-btn`) awaits `ensureEnginesReady()` under a disposal check and monotonic ticket (`ScoreLoadEpochGuard` / `auditionGen`). When `enginesReady === true`, synchronous effects continue to execute synchronously.
6. **Locked Ontology, Purity, ISP & Bundle Ratchets (`AC-8`, `AC-9`):**
   - `web_editor` imports only `web_contracts` (`docs/ontology.cue`).
   - `web/src/editor/domain/ports.ts` remains untouched at exactly `15` exported interfaces (`<= 4` methods each).
   - Every `web/src/editor/domain/*.ts` file stays `<= 500` LOC and 100% free of DOM/browser globals (`domainPurity.test.ts`).
   - `web/dist/assets/index-*.js` stays `<= 163,840 B` (`160 KB`) raw and `<= 61,440 B` (`60 KB`) gzipped across `>= 4` JS chunks; `emptyPresetView.ts` + `heroAuditionController.ts` stay dynamically imported in `modals-*.js` and `agentBridgeModalView.ts` stays in `agent-*.js`.

---

## 2. Essential Complexity (Pure Domain Core)

All pure domain additions reside strictly under `web/src/editor/domain/` with zero DOM, timer, `window`, `document`, `AudioContext`, `requestAnimationFrame`, or adapter imports.

### 2.1 `web/src/editor/domain/actions.ts` & `effects.ts`

1. **`actions.ts` additions:**
   - Export `export type AgentModalTab = "byok" | "mcp";`.
   - Add `readonly agentModalTab: AgentModalTab;` to `EditorSnapshot`.
   - Add two actions to `EditorAction`:
     - `{ readonly type: "ReturnToStudioHomeRequested" }`
     - `{ readonly type: "ReturnToStudioHome" }`
   - Extend `OpenAgentBridge` on `EditorAction`:
     - `{ readonly type: "OpenAgentBridge"; readonly initialTab?: AgentModalTab }`
2. **`effects.ts` additions:**
   - Add `{ readonly type: "ConfirmReturnToStudioHome" }` to `EditorEffect`.

### 2.2 New Pure Module: `web/src/editor/domain/studioHomePolicy.ts` (`<= 70` LOC)

Keeps `editorSession.ts` well below the `500`-LOC hard cap (`482 -> 485` LOC) while encapsulating Studio Home return-reset behavior in rich, non-anemic domain types:

- **Specification `CanReturnToStudioHomeSpec extends BaseSpec<EditorSnapshot>`:**
  - `isSatisfiedBy(snap)`: returns `snap.score !== null || snap.substate !== "EmptyPresetPicker"` (prevents redundant reset cycles when already clean on Studio Home).
- **Immutable Value Object `StudioHomeResetPlan`:**
  - Private constructor + `Object.freeze(this)`.
  - `static forSnapshot(snap: EditorSnapshot): StudioHomeResetPlan` computes whether `ClearLocationHash` (`snap.rehearsal.readOnlyHashLock`) and `TeardownGhostDiffAudio` (`snap.ghostDiff !== null`) are required.
  - Domain methods: `requiresHashClear(): boolean`, `requiresGhostTeardown(): boolean`, `toTransition(snap: EditorSnapshot): StudioHomeTransition`.
- **Domain Policy `StudioHomePolicy`:**
  - `static requestReturn(snap: EditorSnapshot): StudioHomeTransition`: checks `CAN_RETURN_SPEC.isSatisfiedBy(snap)`; if `false`, returns `{ state: snap, effects: [] }`; otherwise emits `[{ type: "ConfirmReturnToStudioHome" }]`.
  - `static buildReturnReset(snap: EditorSnapshot): StudioHomeTransition`: delegates to `StudioHomeResetPlan.forSnapshot(snap).toTransition(snap)` to produce a clean `EmptyPresetPicker` snapshot:
    - `posture: "arrange"`, `substate: "EmptyPresetPicker"`, `transport: "Stopped"`, `focusScope: "Canvas"`, `shortcutModalOpen: false`
    - `score: null`, `history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false }`, `diagnostics: []`
    - `cursor: CursorPosition.ghostEnd()`, `selection: null`, `shadowManualOverrideOffset: null`, `chordStack: null`, `chordInputMode: false`
    - `rehearsal: RehearsalState.createDefault(EMPTY_SCORE_SEED, false)` (sets `readOnlyHashLock: false`, full SATB mix, null loop bracket, default tempo trainer)
    - `loopRepCount: 1`, `activePopover: "none"`, `lastShareLink: null`, `hoveredEventId: null`, `lastEnteredEventId: null`, `activePlayheadFrame: null`, `pausedSec: 0`
    - `overflowActive: false`, `errorBanner: null`, `dslError: null`, `warnings: []`, `timbrePanelOpen: false`, `timbreTargetPartId: null`
    - `agentModalOpen: false`, `agentModalTab: "byok"`, `agentBusy: false`, `agentValidationError: null`, `ghostDiff: null`, `ghostFullScoreRollback: null`, `activeBarReviewMeasureId: null`
    - Preserves user session preferences/stores: `layoutMode`, `storedCustomTimbres`, `hydratedCustomTimbreIds`, `availableRulePacks`, `activeRulePack`, `barReviews` (cleared to `{}` or preserved clean — clear `activeBarReviewMeasureId: null`).
  - Emits deterministic ordered effects:
    - `{ type: "StopPlayback" }`
    - `{ type: "SyncUnloadGuard", isDirty: false }`
    - `{ type: "SyncSpotlightCssAttr", staffN: null }`
    - `{ type: "SyncMixState", mixState: resetRehearsal.mixState }`
    - Conditionally `{ type: "TeardownGhostDiffAudio" }` (if `plan.requiresGhostTeardown()`)
    - Conditionally `{ type: "ClearLocationHash" }` (if `plan.requiresHashClear()`)

### 2.3 Pure Policy Extension: `web/src/editor/domain/agentBridgePolicy.ts`

1. **`CanOpenAgentBridgeContext` & `CanOpenAgentBridgeSpec`:**
   ```ts
   export interface CanOpenAgentBridgeContext {
     readonly posture: EditorPosture;
     readonly readOnlyHashLock: boolean;
     readonly score: ScoreDTO | null;
     readonly initialTab?: AgentModalTab;
   }

   export class CanOpenAgentBridgeSpec extends BaseSpec<CanOpenAgentBridgeContext> {
     public isSatisfiedBy(ctx: CanOpenAgentBridgeContext): boolean {
       if (ctx.posture !== "arrange" || ctx.readOnlyHashLock) return false;
       if (ctx.initialTab === "mcp") return true;
       return ctx.score !== null;
     }
   }
   ```
   | `posture` | `readOnlyHashLock` | `score` | `initialTab` | Result |
   | :--- | :---: | :---: | :---: | :---: |
   | `"arrange"` | `false` | `null` | `"mcp"` | **`true`** |
   | `"arrange"` | `false` | `null` | `"byok"` / `undefined` | **`false`** |
   | `"arrange"` | `false` | `ScoreDTO` | any | **`true`** |
   | `"rehearse"` | `false` | any | any (incl. `"mcp"`) | **`false`** |
   | `"arrange"` | `true` | any | any (incl. `"mcp"`) | **`false`** |

2. **`AgentBridgePolicy` updates:**
   - `initialSnapshotFields()` adds `agentModalTab: "byok"`.
   - `applyRehearseAirgap(snap)` resets `agentModalTab: "byok"` alongside `agentModalOpen: false`, `focusScope: "Canvas"`, `ghostDiff: null`, `activeBarReviewMeasureId: null`.
   - `OpenAgentBridge` passes `initialTab: action.initialTab` to `CAN_OPEN_SPEC`, sets `agentModalTab: action.initialTab ?? "byok"` on success, and emits `FocusScopeElement("AgentModal")`.
   - `CloseAgentBridge` resets `agentModalOpen: false`, `agentBusy: false`, `focusScope: "Canvas"`.

### 2.4 Minimal Wiring in `web/src/editor/domain/editorSession.ts` (`<= 490` LOC)

Add exactly 3 concise lines inside `EditorSession`:
- Import `StudioHomePolicy` from `./studioHomePolicy`.
- `case "ReturnToStudioHomeRequested": { const res = StudioHomePolicy.requestReturn(next); return this.commit(res.state, res.effects); }`
- `case "ReturnToStudioHome": { const res = StudioHomePolicy.buildReturnReset(next); return this.commit(res.state, res.effects); }`
- Leave `case "BootToEmpty"` untouched (`485 / 500` LOC total).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All DOM rendering, async warmup orchestration, Web Audio playback calls, and CSS styling stay strictly inside `web/src/editor/adapters/` and `web/src/styles/editor.css`.

### 3.1 Lazy Real 16-Bar Audition Controller (`web/src/editor/adapters/heroAuditionController.ts`)

Dynamically imported inside `LazyStudioPanels.loadEmptyPresetView()` alongside `emptyPresetView.ts` (zero bytes added to `index-*.js`, zero chunks loaded on `#s=`).

- **Internal State (`SD-2`):**
  - `playing: boolean`, `loading: boolean`, `spotlight: HeroVoiceRole | null`, `auditionGen: number`, `disposed: boolean`, `planLoadedForHero: boolean`.
  - `cached: { readonly plan: PlaybackPlan; readonly partIdByRole: Readonly<Record<HeroVoiceRole, string>> } | null`.
  - `listeners: Set<(state: HeroAuditionState) => void>`.
- **Part Role Extraction (`extractSatbPartIds(score)`):**
  - Scans `score.parts` for `role` in `["soprano", "alto", "tenor", "bass"]` (resolving `p_17`, `p_97`, `p_175`, `p_253` on `ode-to-joy.jiwa.json`, with safe fallback if any role is missing).
- **Play & Spotlight Semantics:**
  - `togglePlay()`:
    - If `playing || loading`, calls `stop()`.
    - Otherwise starts `startAudition(this.spotlight)` (calling `pbCtrl.unlock()` synchronously on user click before any `await` so browser autoplay policy stays unlocked!).
  - `toggleVoice(role)`:
    - If `playing && cached`:
      - Computes `nextSpotlight = this.spotlight === role ? null : role`.
      - Calls `pbRehearse.setMixState(buildMixState(nextSpotlight, cached.partIdByRole))` live with zero restart, updates `this.spotlight = nextSpotlight`, and notifies listeners.
    - If `!playing`:
      - Calls `pbCtrl.unlock()` synchronously and calls `startAudition(role)`.
  - `startAudition(targetSpotlight)`:
    - Increments `gen = ++this.auditionGen`.
    - If `this.cached` is already present and `runtime.isOnStudioHome()`: immediately loads plan (`pbPlan.loadPlan`), applies `pbRehearse.setMixState`, calls `void pbCtrl.play(0)`, sets `{ playing: true, loading: false, spotlight: targetSpotlight }`, notifies listeners.
    - Otherwise sets `{ playing: false, loading: true, spotlight: targetSpotlight }`, notifies listeners, awaits `Promise.all([runtime.ensureEnginesReady(), runtime.loadDemoJson()])`.
    - Guard after `await`: `if (this.disposed || gen !== this.auditionGen || !this.runtime.isOnStudioHome()) return;`.
    - Calls `runtime.compileDemoPlayback(rawJson)` (which invokes `corePersist.loadJson(rawJson)` + `coreQuery.compilePlayback()` only while `score === null`), caches `{ plan, partIdByRole }`, calls `pbPlan.loadPlan(plan)`, `pbRehearse.setMixState(...)`, `void pbCtrl.play(0)`, sets `planLoadedForHero = true`, `{ playing: true, loading: false, spotlight: targetSpotlight }`, and notifies listeners.
    - On rejection or compilation failure: checks `gen === this.auditionGen && !this.disposed`, resets `{ playing: false, loading: false, spotlight: null }`, notifies listeners, and invokes `runtime.onAnnounce("Demo audio is unavailable offline.")`.
  - `stop()` / `onPlaybackEnded()` / `dispose()`:
    - Increments `auditionGen` (cancels any in-flight warmup/load).
    - If `playing || planLoadedForHero`, calls `pbCtrl.stop()`, `pbRehearse.setMixState({ mode: "full", focusedPartId: null, mutedPartIds: [] })`, and `runtime.onInvalidatePlaybackPlan()`.
    - Resets `{ playing: false, loading: false, spotlight: null }`, `planLoadedForHero = false`, notifies listeners (`dispose()` also clears listeners and marks `disposed = true`).

### 3.2 Figma/MuseScore Studio Home View (`web/src/editor/adapters/emptyPresetView.ts`)

- **Deletes** `HeroCadenceStep`, `HERO_VOICE_PITCHES`, `HERO_CADENCE_STEPS`, `HERO_CADENCE_TOTAL_MS`, and `HeroAuditionCadence`.
- **Root Element:** `root.className = "jiwa-empty-picker jiwa-studio-home"`, `root.dataset.testid = "studio-home"`, `root.hidden = true`.
- **Zero legacy copy:** Zero occurrences of `"Abide With Me"` or `"W. H. Monk"`.
- **Two Balanced Visual Zones:**
  1. **Featured Hero Card (`.jiwa-hero`):**
     - Left column: Eyebrow (`"Offline Choral Studio"`), Display Headline (`"Ode to Joy"`), Metadata subtitle (`"Ludwig van Beethoven · 16 bars · SATB · D Major"`), Interactive Audition Strip (`.jiwa-hero-audition-card` with `[data-testid="hero-play-btn"]` `"▶ Audition"` / `"■ Stop"`, animated `[data-testid="hero-waveform"]`, and 4 voice spotlight pills `[data-testid="hero-audition-soprano..bass"]` each tracking `aria-pressed`), and primary CTA `[data-testid="hero-open-score-btn"]` (`"Open Demo: Ode to Joy"` -> `LoadDemoRequested`).
     - Right column: Archival four-staff SVG preview card (`[data-testid="hero-preview-card"]`) with title `"Ode to Joy"`, meta `"16 bars · SATB · D Major"`, SVG staff artwork, and S/A/T/B color legend.
  2. **Three Grouped Start Cards (`.jiwa-studio-home-grid`):**
     - **New Templates (`[data-testid="studio-home-templates"]`):** Contiguous 6 ensemble buttons in exact order:
       1. `SATB Choir` (`satb-choir`)
       2. `SSAATTBB 8-Part` (`ssaattbb-choir`)
       3. `SATB + Piano` (`satb-piano`)
       4. `Single Melody` (`single-melody`)
       5. `String Quartet` (`string-quartet`)
       6. `Clarinet + Piano` (`clarinet-piano`)
     - **Import Score (`[data-testid="studio-home-import"]`):**
       - `[data-testid="empty-import-musicxml-btn"]` (`"Import .musicxml / .mxl"` -> `ImportMusicXmlRequested`)
       - `[data-testid="empty-import-json-btn"]` (`"Import .jiwa.json"` -> `OpenJsonRequested`)
     - **AI & MCP Agents (`[data-testid="studio-home-agent"]`):**
       - Concise offline-safe pitch for Antigravity, Claude, and Cursor MCP integration
       - `[data-testid="hero-connect-agent-btn"]` (`"Connect Agent (MCP)"` -> `{ type: "OpenAgentBridge", initialTab: "mcp" }`)
- **State Sync & Disposal:** Subscribes to `audition?.subscribe(state => this.syncAuditionUi(state))` in constructor; `render(snap)` sets `root.hidden = snap.substate !== "EmptyPresetPicker"` and calls `audition?.stop()` whenever hidden. Preserves 1-arg constructor `new EmptyPresetView(dispatch)` compatibility.

### 3.3 Navigation, Sheet Visibility & Score-Optional Agent Modal

1. **`chromeHeaderView.ts`:**
   - Prepend `["Studio Home", { type: "ReturnToStudioHomeRequested" }]` as the first button inside `"Open & Import"` with `item.dataset.testid = "studio-home-menu-btn"`.
   - Keep exact `6` `.jiwa-header-control` groups, `4` `.jiwa-dropdown-section-label` headings, and contiguous preset ordering.
   - Skip `this.cb.focusCanvas()` when clicking `ReturnToStudioHomeRequested` so focus is not forced onto the hidden `.jiwa-sheet`.
2. **`commandPaletteView.ts`:**
   - Add `{ label: "Studio Home", shortcut: "", category: "score-file", action: { type: "ReturnToStudioHomeRequested" } }` (not `arrangeOnly`, available in both Arrange and Rehearse).
3. **`agentBridgeModalView.ts`:**
   - Update `AgentModalViewModel`:
     - `isOpen()`: `snap.posture === "arrange" && !snap.rehearsal.readOnlyHashLock && snap.agentModalOpen && (snap.score !== null || snap.agentModalTab === "mcp")`.
     - Add `hasScoreLoaded(): boolean` and `requestedTab(): StudioTabId`.
   - Track `private wasOpen = false`; on closed-to-open transition in `render(snap)`, call `this.switchMode(vm.requestedTab())`.
   - When `!vm.hasScoreLoaded()`, disable `this.byokSendBtn` and set `this.studioStatus.textContent = "Open or create a score first to use BYOK Compose."` (clearing that hint when a score loads).
   - Add optional `readonly ensureMcpReady?: () => Promise<void>` on `AgentModalCallbacks`. In `runSelfTest()`: if `__jiwaMcp.handleMcpRequest` is already present, execute synchronously (preserving all existing synchronous unit tests); if absent and `ensureMcpReady` is provided, show `"Warming WASM MCP engine..."`, `await ensureMcpReady()`, and re-run `McpOnboardingGuide.runBrowserSelfTest()` guarded against unmounted/closed races.
4. **`sheetViewport.ts`:**
   - Initialize `this.root.hidden = true` in constructor.
   - Add `renderVisibility(snap: EditorSnapshot): void { this.root.hidden = snap.score === null; }`.
   - Add `clear(): void` disconnecting `this.observer`, resetting `this.rendered = null`, `this.hitIndex = null`, `this.lastOverlayModels = []`, `this.lastBarReviewState = null`, `this.dragStart = null`, calling `this.overlayRenderer.clearAll()`, `this.cb.barReviewView?.clearAll()`, `this.setSpotlightStaff(null)`, `this.root.replaceChildren()`, and setting `this.root.hidden = true`.
5. **`lazyStudioPanels.ts` & `editorShell.ts`:**
   - Remove `heroAuditionTimers` and `HeroAuditionCadence` from `lazyStudioPanels.ts`.
   - Pass narrow `heroAuditionRuntime?: HeroAuditionRuntime` and `ensureMcpReady?: () => Promise<void>` into `LazyStudioPanelsDeps`.
   - Expose `stopHeroAudition(): void` and `notifyHeroPlaybackEnded(): void` on `LazyStudioPanels` (forwarded to the lazily created `HeroAuditionController` when loaded, no-op otherwise) and call `heroAudition?.dispose()` in `LazyStudioPanels.dispose()`.
   - In `EditorShell.mount()`:
     - On bare `/` (`isBareBoot`): kick off `void this.demoLoader.load().catch(() => null)`, dispatch `{ type: "BootToEmpty" }` immediately, start `this.engineWarmupPromise = this.warmEnginesInBackground()` (non-blocking), `await this.whenPanelsSettled()`, and return.
     - On `#s=` or `?preset=`: keep blocking `await Promise.all([coreLife.init(), engraver.init()])`, set `enginesReady = true`, run `hydratePostInitStores()`, dispatch `BootWithHash` or `SelectPreset`, `await this.whenPanelsSettled()`.
   - In `EditorShell`:
     - Add `ensureEnginesReady()` awaiting `engineWarmupPromise` (with safe retry if background init failed), used by early Studio Home clicks (`CreateEnsemblePreset`, `LoadDemo`, `PickAndLoadJson`, `PickAndImportMusicXml`, `HydrateRehearsalLink`), `HeroAuditionRuntime`, and `AgentModalCallbacks.ensureMcpReady`.
     - Guard `pbObs.onEnded`: when `snap.substate === "EmptyPresetPicker" && snap.score === null`, call `this.lazyPanels.notifyHeroPlaybackEnded()`; otherwise dispatch `{ type: "PlaybackEnded" }`.
     - Handle `ConfirmReturnToStudioHome`: enforce `RequiresDirtyDiscardConfirmSpec` + `ui.confirmDiscardUnsaved()`; on confirm/clean, invalidate `loadEpoch`, cancel `renderRafId` + `pendingRenderLayout = null`, tear down ghost diff audio, call `lazyPanels.stopHeroAudition()`, `pbCtrl.stop()`, `this.rendered = null`, `resetCachedPlanAndStemStatus()`, `viewport.clear()`, and dispatch `{ type: "ReturnToStudioHome" }`.
     - Call `this.viewport.renderVisibility(snap)` in `renderViews(snap)`.
6. **`web/src/styles/editor.css`:**
   - Style `.jiwa-studio-home`, `.jiwa-hero`, `.jiwa-studio-home-grid`, `.jiwa-studio-home-card`, and voice pill `[aria-pressed="true"]` strictly with `tokens.css` variables (`--space-*`, `--radius-*`, `--text-*`, `--touch-target-min`) and zero external CDN URLs.
   - Desktop (`>= 960px`): 2-column hero above 3-column start-card grid (`max-width: 1180px`, `min-width: 0` on all grid children).
   - Mobile (`<= 959px` / `390x844`): 1-column stack, `min-height: var(--touch-target-min)` (`44px`) on key CTA/voice/import buttons, `scrollWidth <= innerWidth`, header `<= 40px` without wrapping.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Locked Core Ports (`web/src/editor/domain/ports.ts` — Untouched)

`ports.ts` MUST NOT be edited. All `15` exported interfaces (`CommandDispatcherPort`, `ScoreQueryPort`, `ScorePersistencePort`, `ScoreInteropPort`, `AsyncLifecyclePort`, `ScoreEngraverPort`, `PlaybackControlPort`, `PlaybackPlanPort`, `PlaybackRehearsePort`, `PlaybackAuditionPort`, `PlaybackObserverPort`, `SheetOverlayViewPort`, `ViewportScrollPort`, `BrowserFilePort`, `UiInteractionPort`) remain locked at `<= 4` methods each (`valueObjects.test.ts` verified).

### 4.2 Narrow Consumer-Owned Adapter Contracts (`ISP <= 4` Methods)

```ts
// web/src/editor/adapters/emptyPresetView.ts (consumer-owned, 4 methods)
export type HeroVoiceRole = "soprano" | "alto" | "tenor" | "bass";

export interface HeroAuditionState {
  readonly playing: boolean;
  readonly loading: boolean;
  readonly spotlight: HeroVoiceRole | null;
}

export interface HeroAuditionCallbacks {
  togglePlay(): void;
  toggleVoice(role: HeroVoiceRole): void;
  stop(): void;
  subscribe(listener: (state: HeroAuditionState) => void): () => void;
}
```

```ts
// web/src/editor/adapters/heroAuditionController.ts (runtime record injected by EditorShell)
export interface HeroAuditionRuntime {
  readonly ensureEnginesReady: () => Promise<void>;
  readonly loadDemoJson: () => Promise<string>;
  readonly compileDemoPlayback: (
    rawJson: string,
  ) => { readonly ok: true; readonly score: ScoreDTO; readonly plan: PlaybackPlan } | { readonly ok: false; readonly message: string };
  readonly pbCtrl: PlaybackControlPort;
  readonly pbPlan: PlaybackPlanPort;
  readonly pbRehearse: PlaybackRehearsePort;
  readonly isOnStudioHome: () => boolean;
  readonly onAnnounce: (message: string) => void;
  readonly onInvalidatePlaybackPlan: () => void;
}
```

### 4.3 Frozen DOM & Test-ID Schema

| `data-testid` | Owner Module | Role / Interaction Contract |
| :--- | :--- | :--- |
| `studio-home` | `emptyPresetView.ts` | Root container (`.jiwa-empty-picker.jiwa-studio-home`), hidden when score loaded |
| `hero-preview-card` | `emptyPresetView.ts` | Archival four-staff SVG preview card for Beethoven *Ode to Joy* |
| `hero-play-btn` | `emptyPresetView.ts` | Real 16-bar audition toggle (`aria-pressed="true\|false"`, `"▶ Audition"` / `"■ Stop"`) |
| `hero-waveform` | `emptyPresetView.ts` | 12-bar chromatic waveform animation synced to `state.playing` |
| `hero-audition-{soprano,alto,tenor,bass}` | `emptyPresetView.ts` | Live SATB voice spotlight pills (`aria-pressed="true\|false"`) |
| `hero-open-score-btn` | `emptyPresetView.ts` | 1-click opens 16-bar *Ode to Joy* (`LoadDemoRequested`) |
| `studio-home-templates` | `emptyPresetView.ts` | Grouped card housing all 6 contiguous ensemble template buttons |
| `studio-home-import` | `emptyPresetView.ts` | Grouped card housing `empty-import-musicxml-btn` & `empty-import-json-btn` |
| `studio-home-agent` | `emptyPresetView.ts` | Grouped AI & MCP card housing `hero-connect-agent-btn` |
| `hero-connect-agent-btn` | `emptyPresetView.ts` | Dispatches `{ type: "OpenAgentBridge", initialTab: "mcp" }` |
| `studio-home-menu-btn` | `chromeHeaderView.ts` | First item in `"Open & Import"`, dispatches `ReturnToStudioHomeRequested` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Compliance in `web-studio-home-landing-and-e2e` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm or Go packages; relies strictly on existing Vite, Vitest, Playwright, and `tokens.css` system font stacks. |
| **III–IV. Config & Backing Services** | Zero external CDN URLs or remote servers; `ode-to-joy.jiwa.json` is fetched same-origin via `DemoAssetUrl` with `?v=<sha256>`. |
| **V. Build, Release, Run** | Preserves Vite's 10-chunk manual split (`modals-*.js` and `agent-*.js` remain lazy) and `?v=<12-hex>` cache-busting query params. |
| **VI. Stateless Processes** | `StudioHomePolicy` and `AgentBridgePolicy` are pure deterministic state reducers with zero hidden global state. |
| **IX. Disposability** | `ScoreLoadEpochGuard`, `auditionGen`, `SingleFlightSlot.markDisposed()`, `cancelAnimationFrame`, and `SheetViewport.clear()` prevent post-dispose leaks and stale writes. |
| **X. Dev/Prod Parity** | Playwright E2E executes against the real production Vite bundle (`web/dist`) with live Go WASM, Verovio, and Web Audio. |
| **XI. Logs & Structured Signals** | All user/agent status updates flow through polite/assertive ARIA live regions (`ChromeHeaderView.announce`) with zero `console.error` / `pageerror` / HTTP `>= 400`. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new or extended domain construct encapsulates explicit business invariants and methods (zero anemic `0`-method structs):

- **Aggregate Root (`EditorSession`):** Owns the single authoritative `EditorSnapshot` transition boundary. All UI interactions (`ChromeHeaderView`, `CommandPaletteView`, `EmptyPresetView`, `AgentBridgeModalView`) dispatch typed `EditorAction`s into `EditorSession.applyAction`; no adapter mutates snapshot state directly.
- **Immutable Value Objects (`StudioHomeResetPlan`, `AgentModalViewModel`, `FullScoreRollbackVO`, `DeferredFocusIntent`):**
  - `StudioHomeResetPlan` encapsulates return-reset preconditions (`requiresHashClear()`, `requiresGhostTeardown()`, `toTransition(snap)`), freezing its fields on construction.
  - `AgentModalViewModel` projects `EditorSnapshot` into immutable modal readiness predicates (`isOpen()`, `hasScoreLoaded()`, `requestedTab()`, `isBusy()`, `hasValidationError()`).
- **`Specification<T>` (`CanOpenAgentBridgeSpec`, `CanReturnToStudioHomeSpec`, `RequiresDirtyDiscardConfirmSpec`):**
  - Composable `BaseSpec<T>` predicates isolate the exact Rehearse airgap / score-optional MCP matrix, already-home idempotency check, and dirty-discard guard without sprawling inline boolean chains.
- **Domain Policies (`StudioHomePolicy`, `AgentBridgePolicy`):**
  - Pure stateless policy modules keep `EditorSession` compact (`<= 490` LOC) while preserving single-responsibility boundaries and deterministic effect emission.
- **Stateful Adapter Coordinator (`HeroAuditionController` + `SingleFlightSlot<T>`):**
  - Isolates lazy 16-bar *Ode to Joy* compilation caching, live S/A/T/B mix spotlighting, monotonic `auditionGen` race fencing, and clean teardown strictly on the adapter side of the pure/impure boundary.
