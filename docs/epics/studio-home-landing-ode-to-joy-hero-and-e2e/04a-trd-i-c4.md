# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`studio-home-landing-ode-to-joy-hero-and-e2e`)

> **Epic:** `studio-home-landing-ode-to-joy-hero-and-e2e` (`jiwa` — Goal `studio-home-landing-and-ode-to-joy-hero`, Vertical Epic 1 of 2)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:studio-home-landing-and-ode-to-joy-hero`), `02b-epic-prd.md` (`approved_by: goal-charter:studio-home-landing-and-ode-to-joy-hero`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(Studio Home layout, tokens, copy, selectors, and breakpoints frozen inline in `02b`)*, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [web-studio-home-landing-and-e2e]`  
> **Execution Waves:** `domain_waves: [web-studio-home-landing-and-e2e:1]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Opening Jiwa at home today skips straight to an engraved score, while the hidden empty view plays a fake one-bar cadence and blocks agent setup without a score. This architecture paints Studio Home immediately while warming WebAssembly, Verovio, and the sixteen-bar *Ode to Joy* score in parallel, replacing the stub with real four-part playback and voice spotlights. Returning home protects unsaved edits, agent onboarding works score-free, and shared links keep bypassing Studio Home with zero extra scripts.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain & Wave** | Single Wave 1 domain: `web-studio-home-landing-and-e2e` |
| **Ontology & Core Lock** | Zero edits to `docs/ontology.cue`, `pkg/core/**`, or `ports.ts` |
| **Bare `/` Startup** | Immediate Studio Home paint; parallel WASM, Verovio, and demo warmup |
| **Hero Audition** | Lazy `HeroAuditionController` compiling real 16-bar *Ode to Joy* SATB |
| **Bundle & Chunk Airgap** | Entry `<= 160 KB` raw / `<= 60 KB` gz; `0` lazy studio chunks on `#s=` |
| **Goal Oracle Exit** | Advance `./scripts/goal-studio-home-oracle.sh` from `3/6` to `6/6` (`100.0%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow first-time visitor Maya, arranger Budi, agent user Dina, and singer Rafi through the updated runtime:

1. **Instant Studio Home paint on bare `/`:** Maya opens `/` with no hash and no preset query. `EditorShell.mount()` dispatches `BootToEmpty` immediately so the lazy modals chunk mounts `[data-testid="studio-home"]` with `.jiwa-sheet` hidden, removing the boot loader while Go WASM, Verovio, and `ode-to-joy.jiwa.json` warm in parallel.
2. **Real 16-bar audition and live voice spotlights:** Maya clicks **Audition** (`hero-play-btn`). `HeroAuditionController` awaits the background warmup fence if still in flight, loads `ode-to-joy.jiwa.json` through the persistence port, compiles the full `16`-bar `PlaybackPlan`, and plays four-part audio while letting Maya toggle **S**, **A**, **T**, or **B** spotlights live.
3. **One-click open and dirty-safe return home:** Maya clicks **Open Demo** (`hero-open-score-btn`), stopping audition, hiding Studio Home, and rendering `>= 60` clickable notes on `.jiwa-sheet`. Later, Budi edits a note and clicks **Studio Home** in `jiwa ▾` or `Cmd+K`; `EditorShell` prompts to confirm discarding unsaved edits before clearing the sheet and returning cleanly.
4. **Score-optional MCP onboarding:** Dina clicks **Connect Agent (MCP)** (`hero-connect-agent-btn`) on Studio Home while `score === null`. The lazy agent chunk opens directly on the **Connect Agent (MCP)** tab, and clicking **Run Live MCP Self-Test** waits for engine warmup if needed before listing live WASM MCP tools.
5. **Zero-chunk `#s=` shared-link bypass:** Rafi opens a `#s=1...` link on a `390x844` phone. `EditorShell` hydrates Rehearse mode directly without mounting Studio Home, fetching `0` arrange, `0` agent, and `0` modals chunks with zero horizontal overflow.

### Non-Negotiable Architectural Invariants

- **Strict `web_editor` ontology isolation:** `docs/ontology.cue` permits `web_editor` to import only `web_contracts`. Zero imports from `web_core_client`, `web_engraver`, or `web_playback` may enter `web/src/editor/**`.
- **Locked domain purity and interface ratchets:** Keep `web/src/editor/domain/ports.ts` untouched at strictly `15` exported interfaces (`<= 4` methods each) and keep every file under `web/src/editor/domain/*.ts` DOM-free and `<= 500` lines (`editorSession.ts` stays `<= 490` lines by delegating reset logic to `studioHomePolicy.ts`).
- **Hidden sheet before score load:** `SheetViewport` must initialize with `root.hidden = true` and track `snap.score === null` so bare `/` Studio Home never races `.jiwa-sheet` visibility.
- **Race-free async engine fence:** Guard every post-`await` continuation in `EditorShell` and `HeroAuditionController` with disposal checks and monotonic ticket tokens (`ScoreLoadEpochGuard` and audition generation counter) so rapid clicks or unmounts never apply stale state.
- **Charter path guardrails:** Restrict all tracked changes strictly to `web/src/**`, `web/e2e/**`, and `docs/epics/**`. Never modify `pkg/core/**`, `docs/ontology.cue`, `web/vite.config.ts`, `scripts/goal-studio-home-oracle.sh`, or any protected harness file.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 1 of `studio-home-landing-and-ode-to-joy-hero`, `jiwa` restores a structured Studio Home landing screen backed by real sixteen-bar Beethoven *Ode to Joy* playback, safe return navigation, score-optional MCP setup, and dual-viewport Playwright certification.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Maya (First-Time Visitor)** | End User | Opens bare `/`, auditions real 16-bar *Ode to Joy*, opens score in 1 click |
| **Budi (Choir Arranger)** | End User | Picks grouped templates or imports files; returns home with dirty guard |
| **Dina (MCP / Agent User)** | End User | Launches Agent Studio on MCP tab from Studio Home with zero score loaded |
| **Rafi (Rehearsing Singer)** | End User | Opens `#s=1...` on mobile `390x844` with zero lazy studio chunks fetched |
| **Same-Origin Static Host** | Runtime Host | Serves `index-*.js`, `9` split chunks, hashed demo JSON, WASM, and Verovio |
| **Frozen Local Runtimes** | Read-Only Engine | Pure Go WASM core, `__jiwaMcp`, Verovio, and Web Audio stay untouched |
| **Verification & Oracle Gates** | Quality Harness | Runs Go `-race`, Vitest, ontology check, dual-viewport E2E, and `6/6` oracle |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes as **one cohesive Wave 1 bounded domain** (`domains: [web-studio-home-landing-and-e2e]`, `domain_waves: [web-studio-home-landing-and-e2e:1]`). Keeping the pure domain actions/policies, adapter views, lazy audition controller, CSS tokens, unit tests, and Playwright E2E suite in one wave avoids artificial cross-wave stubs while enforcing strict internal layer boundaries.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 Cross-Domain State Handoff Omission:** Although `state_diagram_needed: true`, this epic owns **one** bounded domain (`web-studio-home-landing-and-e2e`), not `>= 2` domains sharing a cross-domain lifecycle. Per the Dual-File Excalidraw contract, `04a-state-handoff.excalidraw` is intentionally omitted: Layer-1 user lifecycle lives in [`02b-state-lifecycle.excalidraw.svg`](./diagrams/02b-state-lifecycle.excalidraw.svg), and Layer-3 per-domain reducer/controller state transitions belong in Stage 4 (`05a-trd-ii-domain.md`).

### Bounded Domain Ownership Matrix (Wave 1)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-studio-home-landing-and-e2e` (Wave 1)** | `web/src/editor/domain/{actions,effects,agentBridgePolicy,editorSession,studioHomePolicy}.ts`, `web/src/editor/adapters/{emptyPresetView,heroAuditionController,chromeHeaderView,commandPaletteView,agentBridgeModalView,sheetViewport,lazyStudioPanels,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/**/__tests__/*.test.ts`, `web/e2e/studio-home-landing.spec.ts` | `web/src/contracts/**`, `web/src/styles/tokens.css`, `web/public/demos/ode-to-joy.jiwa.json`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/progressiveBoot.ts` | `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-studio-home-oracle.sh`, protected paths |

### Rationale for Single-Wave Execution

1. **Atomic domain-to-adapter contract shift:** Changing bare `/` startup from direct demo boot to non-blocking Studio Home simultaneously updates `editorShell.ts`, `sheetViewport.ts`, `emptyPresetView.ts`, and `editorShell.test.ts`; splitting them across waves would break CI mid-epic.
2. **Cohesive Playwright certification:** Shipping `web/e2e/studio-home-landing.spec.ts` in the same Wave 1 slice certifies Desktop `1440x900`, Mobile `390x844`, `#s=` chunk isolation, and the `6/6` goal oracle before merging to `main`.
3. **Preserved second-epic buffer:** Completing all `6/6` checks in Epic 1 leaves the charter's second epic slot free for any live-deployment follow-up.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits & Strict Boundary Conformance

`docs/ontology.cue` is a **Protected Path** under the goal charter and currently passes `bizwf ontology check --json` across `213` checked files with `0` diagnostics. Adding `studioHomePolicy.ts` under `web/src/editor/domain/` and `heroAuditionController.ts` under `web/src/editor/adapters/` stays strictly inside the existing `web_editor` domain with zero edits required to `docs/ontology.cue`.

| Ontology Domain | Declared `allowed_imports` | Epic Compliance & Structural Delta |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Adds `studioHomePolicy.ts` and `heroAuditionController.ts`; zero imports from `core-client`, `engraver`, or `playback` |
| **`web_contracts`** | `[]` | Untouched; reuses existing `ScoreDTO`, `PlaybackPlan`, `MixState`, and `PartRole` |
| **`web_core_client`** | `["web_contracts"]` | Untouched; `WasmScoreCoreClient` and `__jiwaMcp` accessed only through ports and runtime callbacks |
| **Go `pkg/core/*` (8 pure domains)** | Frozen stdlib-only | Untouched; verified via `go test -race -count=1 ./pkg/core/...` |

### `coding-ontology/v1` Craft Alignment (`System` / `Module` Tier)

- **Pure core vs. impure shell:** Keep `studioHomePolicy.ts` and `agentBridgePolicy.ts` 100% pure with zero DOM, timer, or browser-global references (`domainPurity.test.ts` enforced). Keep `HeroAuditionController`, DOM listeners, and async warmup fences strictly in `web/src/editor/adapters/`.
- **Cognitive complexity & LOC ceilings:** Keep every domain file `<= 500` lines (`editorSession.ts` currently `482` LOC -> stays `<= 488` LOC via `studioHomePolicy.ts` at `<= 70` LOC). Keep helper functions `<= 50` lines with flat guard clauses (`nesting <= 3`) and `<= 4` parameters.
- **Consumer-owned narrow ports (`ISP <= 4`):** Leave `web/src/editor/domain/ports.ts` completely untouched (`15` exported interfaces). Pass narrow callback/runtime records (`HeroAuditionCallbacks`, `HeroAuditionRuntime`) directly between `EditorShell`, `LazyStudioPanels`, and `EmptyPresetView`.
- **Gated patterns (no speculative abstractions):** Use a single `HeroAuditionController` state machine and a single `StudioHomePolicy` reset helper rather than introducing generic router or store frameworks.

---

## 5. Frozen Module, State & Runtime Contracts

### 5.1 Pure Domain Extensions (`web/src/editor/domain/`)

| File | Contract & Exact Invariant |
| :--- | :--- |
| `actions.ts` | Add `ReturnToStudioHomeRequested` and `ReturnToStudioHome`; add optional `initialTab` (`"byok"` or `"mcp"`) on `OpenAgentBridge`; add `agentModalTab` (`"byok"` or `"mcp"`) on `EditorSnapshot` |
| `effects.ts` | Add `{ readonly type: "ConfirmReturnToStudioHome" }` effect |
| `studioHomePolicy.ts` *(new, `<= 70` LOC)* | Export `StudioHomePolicy.buildReturnReset(snap)` resetting to `EmptyPresetPicker`, `score: null`, `posture: "arrange"`, `transport: "Stopped"`, clean overlays, and stop/clear effects |
| `agentBridgePolicy.ts` | Default `agentModalTab: "byok"`; extend `CanOpenAgentBridgeContext` with `initialTab` (`"byok"` or `"mcp"`); allow null score only on MCP in Arrange; keep Rehearse airgap absolute |
| `editorSession.ts` *(`<= 490` LOC)* | Wire `ReturnToStudioHomeRequested -> [{ type: "ConfirmReturnToStudioHome" }]` and `ReturnToStudioHome -> StudioHomePolicy.buildReturnReset(next)` without modifying `BootToEmpty` (so failed `#s=` links keep their `errorBanner`) |

### 5.2 Non-Blocking Bare `/` Boot, Engine Fence & Sheet Visibility (`editorShell.ts`, `sheetViewport.ts`)

1. **Immediate Studio Home paint on bare `/`:** When `EditorShell.mount()` sees neither a `#s=` hash nor `initialPreset`, it dispatches `BootToEmpty` immediately, kicks off `this.engineWarmupPromise = this.warmEnginesInBackground()` alongside `this.demoLoader.load().catch(() => null)`, and awaits `this.whenPanelsSettled()` before returning. `runProgressiveMount` then removes `.jiwa-boot-loader` as soon as `[data-testid="studio-home"]` is mounted.
2. **Synchronous fast path + async warmup fence:** Track `private enginesReady = false`. Background warmup resolves `Promise.all([coreLife.init(), engraver.init()])`, sets `enginesReady = true`, and hydrates `coreRulePacks`, `timbreStorage`, and initial `barReview` if not disposed (catching init errors silently to avoid unhandled rejections). Any engine-requiring effect triggered from Studio Home (`CreateEnsemblePreset`, `LoadDemo`, `PickAndLoadJson`, `PickAndImportMusicXml`, `HydrateRehearsalLink`) runs synchronously when `enginesReady === true`, or awaits `ensureEnginesReady()` under a `loadEpoch` ticket when still warming.
3. **Preserved `#s=` and `?preset=` boot path:** Shared rehearsal links and `?preset=` URLs keep their existing blocking warmup and jump straight to `BootWithHash` or `SelectPreset`, fetching `0` `modals-`, `0` `arrange-`, and `0` `agent-` chunks.
4. **Dirty-guarded `ConfirmReturnToStudioHome` & rAF cancellation:** When handling `ConfirmReturnToStudioHome`, check `RequiresDirtyDiscardConfirmSpec`. If dirty and `ui.confirmDiscardUnsaved()` returns `false`, keep the active score untouched. Otherwise invalidate `loadEpoch`, cancel any pending `renderRafId`, stop playback and hero audition, tear down ghost-diff audio, clear `this.rendered` and cached plan, call `this.viewport.clear()`, and dispatch `ReturnToStudioHome`.
5. **Hidden `.jiwa-sheet` invariant (`sheetViewport.ts`):** Initialize `this.root.hidden = true` in `SheetViewport` constructor, add `renderVisibility(snap)` (`this.root.hidden = snap.score === null`), and add `clear()` (disconnects `IntersectionObserver`, clears overlays/pages/bar-reviews, sets `root.hidden = true`) without modifying `ports.ts`.

### 5.3 Lazy Real 16-Bar Hero Audition (`heroAuditionController.ts`, `emptyPresetView.ts`, `lazyStudioPanels.ts`)

- **Zero entry-chunk bloat:** Dynamically import `./heroAuditionController` inside `LazyStudioPanels.loadEmptyPresetView()` alongside `./emptyPresetView`. Neither module is statically imported by `editorShell.ts`, keeping `0` audition bytes in `index-*.js` and `0` fetched on `#s=`.
- **Real 16-bar *Ode to Joy* compilation:** Delete `HERO_CADENCE_STEPS` and `HeroAuditionCadence` from `emptyPresetView.ts`. `HeroAuditionController` consumes a narrow `HeroAuditionRuntime` from `EditorShell` (`ensureEnginesReady`, `loadDemoJson`, `compileDemoPlayback`, `pbCtrl`, `pbPlan`, `pbRehearse`, `isOnStudioHome`, `onAnnounce`, `invalidatePlaybackPlan`). On first audition click, it awaits warmup + demo JSON under a monotonic audition generation counter, loads `ode-to-joy.jiwa.json` into the idle core session, compiles the `16`-bar `PlaybackPlan`, extracts SATB part IDs by `part.role` (`soprano`, `alto`, `tenor`, `bass`), and caches `{ plan, partIdByRole }`.
- **Live S/A/T/B spotlighting & playback completion:**
  - `togglePlay()` plays full SATB (or the selected spotlight voice) via `pbPlan.loadPlan` + `pbRehearse.setMixState` + `pbCtrl.play(0)` and notifies `EmptyPresetView` state (`playing`, `spotlight`).
  - `toggleVoice(role)` toggles spotlight live during playback via `pbRehearse.setMixState` without restarting; if stopped, selects `role` and starts real 16-bar audition.
  - Natural playback completion (`pbObs.onEnded` in `EditorShell` while `snap.substate === "EmptyPresetPicker" && snap.score === null`) calls `lazyPanels.notifyHeroPlaybackEnded()` so `hero-play-btn` resets to `"▶ Audition"` (`aria-pressed="false"`) and mix resets to full SATB.
  - Leaving Studio Home or disposing `EditorShell` stops playback, cancels any pending async audition compile, resets mix to `{ mode: "full", focusedPartId: null, mutedPartIds: [] }`, and marks `planLoadedInPlayback = false`.

### 5.4 Studio Home UI, Navigation & Score-Optional MCP Modal

| File | Frozen UI & Interaction Contract |
| :--- | :--- |
| `emptyPresetView.ts` | Root `data-testid="studio-home"` (zero legacy hymn copy); *Ode to Joy* hero (`hero-play-btn`, S/A/T/B spotlights, `hero-open-score-btn`) plus 3 grouped start cards (Templates, Import, Connect Agent MCP) |
| `chromeHeaderView.ts` | Prepend `"Studio Home"` (`studio-home-menu-btn`) in `"Open & Import"`, keeping `4` sections, `<= 6` header groups, and contiguous preset order |
| `commandPaletteView.ts` | Add `"Studio Home"` under `"score-file"` dispatching `ReturnToStudioHomeRequested` in both Arrange and Rehearse |
| `agentBridgeModalView.ts` | Allow null score on MCP tab; sync active tab on closed-to-open transition; disable BYOK send with hint when null; await warmup on self-test only if `__jiwaMcp` is absent |
| `web/src/styles/editor.css` | Style 2-column hero + 3-column grid (`max-width: 1180px`) using `tokens.css` variables only; collapse `< 960px` to 1-column mobile (`390x844`, `>= 44px` targets, zero overflow) |

- **Grouped Start Card Selectors (`emptyPresetView.ts`):** `studio-home-templates` (all `6` presets in contiguous order), `studio-home-import` (`empty-import-musicxml-btn` and `empty-import-json-btn`), and `studio-home-agent` (`hero-connect-agent-btn` dispatching `OpenAgentBridge` with `initialTab: "mcp"`).
- **Studio Home Clean Reset Effects (`studioHomePolicy.ts`):** Emit `StopPlayback`, `SyncUnloadGuard(false)`, `SyncSpotlightCssAttr(null)`, plus `TeardownGhostDiffAudio` when a ghost diff was active and `ClearLocationHash` when returning from a hash-locked link.

---

## 6. Performance Envelopes & Ordered Verification Gates

### System Envelopes

| Metric or Gate | Baseline | Hard Ceiling / Target | PRD Link |
| :--- | :---: | :---: | :--- |
| **Entry JS Raw Size** | `98,438 B` | `<= 163,840 B` (`160 KB`) | `AC-8` |
| **Entry JS Gzip Size** | `~27.4 KB` | `<= 61,440 B` (`60 KB`) | `AC-8` |
| **Split JS Chunk Count** | `10` chunks | `>= 4` chunks (`0` arrange/agent/modals on `#s=`) | `AC-7`, `AC-8` |
| **WASM Gzip Size** | `< 2.5 MB` | `<= 2,621,440 B` (`2.5 MB`) | `AC-12` |
| **Domain Purity & ISP** | `15` ports, `482` LOC | `15` interfaces untouched; every domain file `<= 500` LOC | `AC-9` |
| **Dual-Viewport Layout** | Desktop + Mobile | Header `<= 40px` (`<= 6` groups); `0` overflow; `0` errors | `AC-11` |

### Verification Sequence (Wave 1 -> Stage 7 Certification)

1. **Pure Domain, Ontology & Unit Gate (`AC-9`, `AC-10`):**
   - Run `npm --prefix web run typecheck && npm --prefix web run test` (passing reconciled `editorShell.test.ts`, `chromeViews.test.ts`, `agentBridgeUi.test.ts`, `lazyStudioPanels.test.ts`, new `studioHomePolicy.test.ts` / `heroAuditionController.test.ts`, and untouched `domainPurity.test.ts` + `valueObjects.test.ts`).
   - Run `bizwf ontology check --json` and confirm `status: "ok"` with `0` diagnostics.
2. **Core Regression & Production Bundle Gate (`AC-8`, `AC-12`):**
   - Run `go test -race -count=1 ./pkg/core/...`.
   - Run `npm --prefix web run build` and verify `index-*.js <= 160 KB` raw and `<= 60 KB` gzipped across `>= 4` chunks with zero external CDN URLs.
3. **Dual-Viewport Playwright E2E & Goal Oracle Gate (`AC-1`–`AC-7`, `AC-11`, `AC-12`):**
   - Run `npx --prefix web playwright test e2e/studio-home-landing.spec.ts --reporter=list` covering Desktop (`1440x900`) and Mobile (`390x844`).
   - Run `./scripts/goal-studio-home-oracle.sh` and confirm exit `0`, `BIZWF_ORACLE_METRIC=100.0`, and `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `studio-home-landing-ode-to-joy-hero-and-e2e` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single repository; zero new npm or Go dependencies; `tokens.css` local font stacks only |
| **Config & Backing Services (III, IV)** | Zero external CDN assets or remote backends; `ode-to-joy.jiwa.json` fetched same-origin |
| **Build, Release, Run (V)** | Preserves Vite content-hash query parameters (`?v=<12-hex>`) and existing 10-chunk split DAG |
| **Stateless Core & Disposability (VI, IX)** | Pure `pkg/core` and `web/src/editor/domain/` stay stateless; `ScoreLoadEpochGuard`, rAF cancellation, and audition generation tokens ensure leak-free teardown |
| **Dev/Prod Parity (X)** | Playwright tests run against the real built Vite app (`web/dist`) with live WASM, Verovio, and Web Audio |
| **Deterministic Agent Contracts (XI)** | Stable `data-testid` selectors (`studio-home`, `hero-play-btn`, `hero-open-score-btn`, `hero-connect-agent-btn`, `studio-home-menu-btn`), live WASM MCP self-test, and deterministic `6/6` oracle |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Zero edits to `pkg/core/**`; real 16-bar audition compiles strictly through the existing WASM bridge |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all state transitions flow through `EditorSession`, `StudioHomePolicy`, and `AgentBridgePolicy` |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Keeps Verovio behind `ScoreEngraverPort`, preserves `?v=<sha256>` asset hashing, and adds zero *notasi angka* footprint |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/studio-home-landing-ode-to-joy-hero-and-e2e/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Enforces Go `-race`, TS typecheck, Vitest, real user-click Playwright E2E asserting `>= 60` SVG `g.note` elements, and `6/6` goal oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **one Wave 1 bounded domain**:

1. **Wave 1 — `domains/web-studio-home-landing-and-e2e/`:**
   - **Pure domain updates:** Add `ReturnToStudioHomeRequested`, `ReturnToStudioHome`, `ConfirmReturnToStudioHome`, `OpenAgentBridge.initialTab`, `agentModalTab`, and `web/src/editor/domain/studioHomePolicy.ts` (`<= 70` LOC). Update `agentBridgePolicy.ts` (`CanOpenAgentBridgeSpec` allows `score === null` only for `initialTab: "mcp"` in Arrange posture; never in Rehearse) and wire `editorSession.ts` (`<= 490` LOC). Keep `ports.ts` (`15` interfaces) completely untouched.
   - **Non-blocking bare `/` boot, viewport visibility & safe return:** Update `editorShell.ts` to paint Studio Home immediately on bare `/` while warming WASM, Verovio, and `ode-to-joy.jiwa.json` in parallel, with an `enginesReady` fast path + `loadEpoch`-guarded async warmup fence for early clicks. Update `sheetViewport.ts` (`root.hidden = true` on init, `renderVisibility(snap)`, `clear()`) and handle `ConfirmReturnToStudioHome` with dirty-discard confirmation and rAF cancellation.
   - **Lazy real 16-bar audition & Studio Home UI:** Replace the 1-bar stub in `emptyPresetView.ts` with the Figma/MuseScore Studio Home (`data-testid="studio-home"`, zero legacy hymn copy, featured *Ode to Joy* hero + 3 grouped start cards) and add lazy `web/src/editor/adapters/heroAuditionController.ts` loaded dynamically via `lazyStudioPanels.ts` (handling `togglePlay`, live S/A/T/B `toggleVoice`, `pbObs.onEnded` reset, and clean teardown). Add `"Studio Home"` to `chromeHeaderView.ts` and `commandPaletteView.ts`, add score-optional MCP auto-tab & readiness-aware self-test to `agentBridgeModalView.ts`, and style responsive Desktop/Mobile layouts in `web/src/styles/editor.css` using `tokens.css` variables.
   - **Tests & dual-viewport E2E:** Reconcile `editorShell.test.ts`, `chromeViews.test.ts`, `agentBridgeUi.test.ts`, and `lazyStudioPanels.test.ts`; add unit coverage for `StudioHomePolicy`, `CanOpenAgentBridgeSpec`, and `HeroAuditionController`; author `web/e2e/studio-home-landing.spec.ts` covering Desktop (`1440x900`), Mobile (`390x844`), real 16-bar audition + `>= 60` SVG notes open, Return-to-Home dirty guard, score-optional MCP modal + self-test, and `#s=` zero-chunk bypass; certify `6/6` via `./scripts/goal-studio-home-oracle.sh`.
