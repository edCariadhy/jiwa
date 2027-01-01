# 02b. Epic PRD — `studio-home-landing-ode-to-joy-hero-and-e2e`

> **Epic:** `studio-home-landing-ode-to-joy-hero-and-e2e` (`jiwa` — Goal `studio-home-landing-and-ode-to-joy-hero`, Vertical Epic 1 of 2)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:studio-home-landing-and-ode-to-joy-hero`, human charter approved)  
> **Classification:** `dev_needed: true` | `fe_needed: false` (sidecar workflow flag; complete Figma/MuseScore Studio Home layout, spacing tokens, copy, selectors, and responsive breakpoints are frozen inline below) | `state_diagram_needed: true`  
> **Planned Bounded Domain:** `web-studio-home-landing-and-e2e` (single cohesive web slice spanning `web/src/editor/`, `web/src/styles/editor.css`, unit tests, and `web/e2e/studio-home-landing.spec.ts`)  
> **Research Council Roster:** Product Manager, Software Architect, Frontend Domain State Architect, Web Audio & WASM Boot Engineer, UI/UX & Responsive CSS Architect, Playwright E2E & QA Verification Engineer

---

## In Three Sentences

Opening Jiwa on the home page today jumps straight into an engraved score instead of a calm studio launcher, while the hidden hero view still uses a one-bar stub and blocks agent onboarding without a score. This epic restores a Figma-style Studio Home on bare visits with real sixteen-bar Beethoven *Ode to Joy* audition, voice spotlights, Return-to-Home navigation, and direct agent setup. Shared rehearsal links keep bypassing Studio Home with zero extra scripts downloaded, preserving our fast bundle budget and mobile parity.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Move Studio Home oracle from `3/6` (`50.0%`) to `6/6` (`100.0%`) |
| **Bare `/` Landing** | Render `[data-testid="studio-home"]` with `.jiwa-sheet` hidden during background warmup |
| **Hero Audition** | Real 16-bar *Ode to Joy* SATB compiled via Go core with S/A/T/B spotlights |
| **Navigation & MCP** | Add Studio Home to File Menu and Command Palette; allow score-optional MCP tab |
| **Hard Guardrails** | Zero edits to Go core or `ports.ts`; entry chunk stays `<= 160 KB` raw |
| **E2E Verification** | New `studio-home-landing.spec.ts` covering Desktop `1440x900` and Mobile `390x844` |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Direct bare-URL auto-loading solved startup speed, yet it created four user-experience gaps that block a true studio landing:

1. **No structured studio launcher:** Opening `/` jumps straight into the score canvas, hiding ensemble templates, file import options, and agent onboarding behind dropdown menus.
2. **One-bar audition stub:** The existing empty-state view still holds a four-chord, two-second preview stub and legacy `hero-screen` selector instead of playing the real sixteen-bar secular *Ode to Joy* score.
3. **No path back to home:** Once a score opens, neither the top file menu nor the command palette offers a way to return to Studio Home with unsaved-edit protection.
4. **Score-locked agent onboarding:** Opening Agent Studio currently requires a loaded score, preventing first-time visitors from connecting an external MCP client straight from the landing screen.

### Concrete Worked Example (First Visit, Real Audition, Return Home & Mobile Shared Link)

1. **Land on Studio Home:** Choir director Maya opens `/` on a `1440x900` laptop with no rehearsal hash or preset query. Studio Home paints immediately while the Go engine, engraver, and *Ode to Joy* JSON warm in parallel, with the score sheet hidden.
2. **Audition real 16-bar SATB audio:** Maya clicks **Audition** on the featured *Ode to Joy* card. Jiwa compiles the prefetched sixteen-bar score through the core engine and plays real four-part audio; Maya taps **S** to spotlight Soprano live, then clicks **Stop**.
3. **Open the full score in one click:** Maya clicks **Open Demo** (`hero-open-score-btn`). Studio Home hides, the score sheet appears, and Beethoven's sixteen-bar *Ode to Joy* renders with over `60` clickable notes.
4. **Edit and return home safely:** Maya inserts a note (marking the score dirty), opens the `jiwa ▾` File Menu, and clicks **Studio Home**. Jiwa asks to confirm discarding unsaved changes; after confirmation, playback stops, the sheet hides, and Studio Home returns cleanly.
5. **Connect an agent or open a shared link:** From Studio Home, Maya clicks **Connect Agent (MCP)** and lands directly on the MCP onboarding tab with zero score loaded. Meanwhile, singer Rafi opens a `#s=1...` rehearsal link on a `390x844` phone and bypasses Studio Home completely with zero arrange or agent chunks downloaded.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic Value Delivered |
| :--- | :--- | :--- | :--- |
| **First-Time Visitor (Maya)** | Desktop or mobile | Hear real choral playback before opening the editor | Real 16-bar *Ode to Joy* audition + 1-click open |
| **Choir Arranger (Budi)** | Desktop browser | Pick a template, import MusicXML, or return home safely | Grouped start cards + dirty-guarded Studio Home nav |
| **AI Tool User (Dina)** | Desktop browser | Connect Antigravity, Claude, or Cursor via MCP quickly | Direct MCP onboarding card without loading a score |
| **Rehearsing Singer (Rafi)** | Mobile `390x844` via `#s=` | Rehearse immediately on slow mobile networks | Zero-click Rehearse bypass with 0 lazy studio chunks |

### Measurable Exit Criteria

1. **Oracle `6/6` (`100.0%`):** Running `./scripts/goal-studio-home-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` and `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`.
2. **Zero Legacy Hymn Copy:** Zero occurrences of `"Abide With Me"` or `"W. H. Monk"` remain in `emptyPresetView.ts` or rendered Studio Home markup.
3. **Locked Architecture & Bundle Budget:** `ports.ts` remains untouched at `15` exported interfaces, every file under `web/src/editor/domain/` stays `<= 500` lines and DOM-free, and the entry bundle stays `<= 160 KB` raw and `<= 60 KB` gzipped across `>= 4` chunks.
4. **Dual-Viewport & Live-Deploy Parity:** Both `1440x900` desktop and `390x844` mobile pass with header height `<= 40px`, zero horizontal overflow, zero console or network errors, and full compatibility with live deployment verification.

---

## 2. Business & User Lifecycle

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### State Diagram Invariants (`SD-1` – `SD-3`)

- **`SD-1` (Single-Owner Entry & Return Lifecycle):** Bare `/` visits enter **Studio Home** (`EmptyPresetPicker`, score `null`, sheet hidden), `?preset=` enters **Active Score (Arrange)** directly, and `#s=1...` enters **Shared Rehearse (Read-Only Airgap)** directly. Returning via **Studio Home** routes dirty scores through a single discard confirmation before resetting session state.
- **`SD-2` (Audition Isolation & Clean Teardown):** Hero audition runs strictly while on **Studio Home**. Leaving Studio Home via demo open, template creation, file import, or disposal stops playback immediately and resets mix state to full SATB so no spotlight bleeds into the editor.
- **`SD-3` (Score-Optional MCP & Airgap Boundary):** Agent Studio may open with a null score **only** when explicitly targeting the MCP onboarding tab from Arrange posture. Read-only `#s=` Rehearse links strictly block Agent Studio and fetch zero arrange, agent, or modal chunks.

---

## 3. Research Council Decisions (Resolving All 8 Empirical Traps)

Every decision below is grounded in a direct audit of the codebase, unit tests, bundle topology, and live verification scripts. Zero edits to `pkg/core/**` or `ports.ts` are required.

### Decision 1: Non-Blocking Bare `/` Studio Home Boot & Hidden Sheet Contract

- **Instant first paint on bare `/`:** When `EditorShell.mount()` detects neither a `#s=` hash nor a `?preset=` query, it dispatches `BootToEmpty` immediately so Studio Home paints while core initialization, engraver initialization, and demo JSON fetching warm in parallel.
- **Hidden `.jiwa-sheet` invariant (prevents live-deploy race):** Live verification races `[data-testid="hero-open-score-btn"]` against `.jiwa-sheet` visibility. `SheetViewport` must initialize with `root.hidden = true` and stay hidden whenever `snap.score === null` (both `Booting` and `EmptyPresetPicker`), becoming visible only once a score is loaded.
- **Engine readiness fence:** Any Studio Home action that requires the Go engine (audition, Open Demo, template creation, or file import) awaits the shared background warmup promise under the existing load-epoch guard. Clicking an action during the first few hundred milliseconds never throws an uninitialized-core error, and background init failures never emit unhandled rejections.

### Decision 2: Real 16-Bar *Ode to Joy* Hero Audition Compiled via Go Core

- **Remove the 1-bar stub completely:** Delete the four-chord `HERO_CADENCE_STEPS` stub from `emptyPresetView.ts`.
- **Compile real 16-bar SATB via `corePersist` and `coreQuery`:** Introduce a focused `HeroAuditionController` adapter helper wired by `EditorShell`. On first click of `hero-play-btn` or a voice button while `snap.score === null`, it awaits warmup and `demoLoader.load()`, loads `ode-to-joy.jiwa.json` into the idle core session, compiles the full `PlaybackPlan` (`16` bars, `32.0s`), extracts the four SATB part IDs by role (`p_17`, `p_97`, `p_175`, `p_253`), and caches both the plan and part-ID map for instant replay.
- **Live S/A/T/B voice spotlighting:** Clicking **Audition** plays full SATB (or the currently chosen voice spotlight) through the real playback engine (`pbPlan.loadPlan` + `pbRehearse.setMixState` + `pbCtrl.play(0)`). Clicking **S**, **A**, **T**, or **B** while playing toggles spotlight live with zero interruption; clicking a voice while stopped spotlights that voice and starts real audition.
- **Teardown & offline degradation:** Natural playback completion resets the button to `"▶ Audition"`. Leaving Studio Home or disposing the shell stops playback, resets mix state to full SATB, and clears `planLoadedInPlayback`. If the demo JSON fails to load offline, audition degrades politely via status announcement with zero crashes.

### Decision 3: Return-to-Home Navigation, Dirty Guard & `editorSession.ts` LOC Ceiling

- **Respect the `500`-line domain cap:** `editorSession.ts` currently stands at `482 / 500` lines. Add a small pure zero-DOM policy module (`web/src/editor/domain/studioHomePolicy.ts`) that owns the complete Studio Home state reset so `editorSession.ts` stays at `<= 490` lines.
- **Two distinct actions preserve failed-link errors:** Add `ReturnToStudioHomeRequested` (emitting `ConfirmReturnToStudioHome`) and `ReturnToStudioHome` to `actions.ts` and `effects.ts`. Keeping `BootToEmpty` untouched ensures malformed `#s=` links that emit `BootFailed` followed by `BootToEmpty` still keep their error banner visible, whereas `ReturnToStudioHome` performs a clean reset (`score: null`, `substate: "EmptyPresetPicker"`, `posture: "arrange"`, `transport: "Stopped"`, `history` clean, overlays/popovers/errors cleared, `readOnlyHashLock: false`, plus `StopPlayback`, `SyncUnloadGuard`, `SyncSpotlightCssAttr`, and `ClearLocationHash` when needed).
- **Dirty-discard confirmation:** Handling `ConfirmReturnToStudioHome` in `EditorShell` checks `RequiresDirtyDiscardConfirmSpec`. If unsaved edits exist and `ui.confirmDiscardUnsaved()` returns `false`, the active score stays intact; if confirmed or clean, playback stops, cached plans reset, viewport clears/hides, and `ReturnToStudioHome` dispatches cleanly.
- **Preserve File Menu & Command Palette contracts:** Add `"Studio Home"` (`data-testid="studio-home-menu-btn"`) as the first item inside the existing `"Open & Import"` section of `ChromeHeaderView` (preserving all four section headings and contiguous preset ordering). Add `"Studio Home"` under the `"score-file"` category of `CommandPaletteView` (available in both Arrange and Rehearse).

### Decision 4: Score-Optional Agent Studio MCP Onboarding & Rehearse Airgap

- **Backward-compatible specification:** Extend `OpenAgentBridge` with optional `initialTab?: "byok" | "mcp"` and add `agentModalTab: "byok" | "mcp"` to `EditorSnapshot`. Update `CanOpenAgentBridgeSpec` to accept optional `initialTab`: omitting it (or passing `"byok"`) still requires `score !== null` so existing tests stay green, while `initialTab: "mcp"` allows opening from Arrange posture even when `score === null`.
- **Rehearse airgap stays absolute:** Whenever `posture === "rehearse"` or `readOnlyHashLock === true`, `CanOpenAgentBridgeSpec` always returns `false`, regardless of `initialTab`.
- **Auto-tab selection & score-null UX in `AgentBridgeModalView`:** Update `AgentModalViewModel` so `isOpen()` allows `score === null` when `agentModalTab === "mcp"`. Whenever the modal transitions from closed to open, switch its active tab to `snap.agentModalTab` so clicking `hero-connect-agent-btn` lands straight on **Connect Agent (MCP)** (`agent-tab-mcp` selected, `agent-panel-mcp` visible). If the user switches to the BYOK tab while `score === null`, disable **Compose & Preview Diff** and display a concise hint to open or create a score first.
- **Live MCP Self-Test from Studio Home:** Because Go core warmup registers `__jiwaMcp` and opening the modal warms `LazyAgentBridgeAdapter` on demand, clicking **Run Live MCP Self-Test** works from Studio Home without opening any score.

### Decision 5: Figma/MuseScore Studio Home Layout, Visual Tokens & Responsive Parity

- **Clean Studio Home information architecture (`emptyPresetView.ts`):** Set `root.dataset.testid = "studio-home"` while preserving the `.jiwa-empty-picker` class. Organize the screen into two balanced visual zones built strictly with `--space-*`, `--radius-*`, and `--text-*` tokens from `tokens.css` and zero external CDN assets:
  1. **Featured Secular Hero Card (Top / Primary):** Headline and metadata for **Ludwig van Beethoven — *Ode to Joy*** (`16 bars · SATB · D Major`), archival miniature four-staff SVG preview with voice legend, interactive audition strip (`hero-play-btn`, animated waveform, `S / A / T / B` spotlight pills with `aria-pressed`), and primary one-click **`hero-open-score-btn`** (`"Open Demo: Ode to Joy"`).
  2. **Three Grouped Start Cards (Bottom / Grid):**
     - **New Templates (`studio-home-templates`):** All six presets in clean contiguous order (`SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano`).
     - **Import Score (`studio-home-import`):** `.musicxml / .mxl` (`empty-import-musicxml-btn`) and `.jiwa.json` (`empty-import-json-btn`).
     - **AI & MCP Agents (`studio-home-agent`):** Short offline-safe pitch and **`hero-connect-agent-btn`** dispatching `{ type: "OpenAgentBridge", initialTab: "mcp" }`.
- **Dual-viewport responsive discipline (`editor.css`):** Desktop (`1440x900`) renders a balanced two-column hero above a three-column start-card grid within `max-width: 1180px`, fitting cleanly with zero horizontal overflow. Mobile (`390x844`) collapses cleanly into a single-column stack with `>= 44px` touch targets on key actions, header height `<= 40px` (`<= 6` control groups), and `scrollWidth <= innerWidth`.

### Decision 6: Preserved Bundle Budget & Lazy Chunk Isolation

- **Zero entry-chunk bloat:** `emptyPresetView.ts` remains inside the lazy `modals-*.js` chunk (`~20 KB` raw) and `agentBridgeModalView.ts` remains inside `agent-*.js` (`~25 KB` raw). `index-*.js` currently sits at `98.4 KB` raw (`27.4 KB` gzip) across `10` chunks, leaving over `60 KB` raw and `32 KB` gzip headroom under the `160 KB` raw / `60 KB` gzip ceiling.
- **Zero wasted chunks on `#s=` links:** Shared rehearsal links transition straight from `Booting` to `Navigate` in Rehearse posture. `SLOT_DEMAND` never triggers `emptyPreset`, `arrange`, `agentModal`, `shareSheet`, or `timbrePanel`, guaranteeing `0` `arrange-`, `0` `agent-`, and `0` `modals-` chunks on `#s=`.
- **Lazy Agent chunk on Studio Home:** Bare `/` loads `modals-*.js` for Studio Home while keeping `arrange-`, `agent-`, `share-stem-`, and `timbre-` unloaded until explicitly triggered (such as clicking `hero-connect-agent-btn`, which fetches `agent-*.js` on demand).

### Decision 7: Surgical Unit-Test Reconciliation & Architecture Gates

- **Update prior direct-boot unit tests cleanly:** Update `editorShell.test.ts` (bare `/` tests now assert Studio Home landing with parallel warmup and hidden `.jiwa-sheet`, while adding Return-to-Home dirty-discard, real 16-bar hero audition + S/A/T/B spotlight, and score-optional MCP opening tests), `chromeViews.test.ts` (new `studio-home` testid, grouped cards, `Studio Home` File Menu & Command Palette entries, removed 1-bar stub assertions), `agentBridgeUi.test.ts` (score-null MCP open & tab selection), and `lazyStudioPanels.test.ts` (hero audition callback wiring).
- **Add pure domain unit coverage:** Add unit tests covering `StudioHomePolicy` and `CanOpenAgentBridgeSpec` (`initialTab: "mcp"` with `score: null` allowed in Arrange, blocked in Rehearse).
- **Preserve all locked architecture gates:** `valueObjects.test.ts` (`15` exported interfaces in `ports.ts`) and `domainPurity.test.ts` (`<= 500` LOC and zero DOM imports across `web/src/editor/domain/*.ts`) must pass untouched.

### Decision 8: New Dual-Viewport Playwright E2E Suite (`studio-home-landing.spec.ts`)

- **Dedicated oracle-verified E2E suite:** Author `web/e2e/studio-home-landing.spec.ts` covering both Checks 5 and 6 of `./scripts/goal-studio-home-oracle.sh`:
  1. Bare `/` on Desktop (`1440x900`) renders `[data-testid="studio-home"]`, hides `.jiwa-sheet`, removes `.jiwa-boot-loader`, shows *Ode to Joy* with zero `"Abide With Me"` / `"W. H. Monk"` copy, and keeps `arrange-` and `agent-` chunks unloaded.
  2. Clicking `hero-play-btn` auditions real 16-bar *Ode to Joy* (toggles `aria-pressed="true"`), clicking S/A/T/B voice buttons toggles spotlight cleanly, and clicking `hero-open-score-btn` opens the full 16-bar score (`>= 60` SVG `g.note` elements, title `"Ode to Joy"`, positive bounding boxes).
  3. Clicking `jiwa ▾` -> **Studio Home** returns cleanly to `[data-testid="studio-home"]` with `.jiwa-sheet` hidden (and verifies `Cmd+K` **Studio Home** plus dirty-discard cancel/confirm behavior).
  4. Clicking `hero-connect-agent-btn` from Studio Home (with no score loaded) lazy-loads `agent-` chunk and opens Agent Studio directly on the active **Connect Agent (MCP)** tab (`agent-tab-mcp` selected, `agent-panel-mcp` visible), where Live MCP Self-Test succeeds.
  5. Opening a `#s=1...` shared rehearsal link bypasses Studio Home completely straight into Rehearse mode with `0` `arrange-` and `0` `agent-` lazy JS chunks fetched.
  6. Both Desktop (`1440x900`) and Mobile (`390x844`) pass header height `<= 40px`, `<= 6` control groups, zero horizontal overflow (`scrollWidth <= innerWidth + 1`), and zero console, page, or HTTP `>= 400` errors.

---

## 4. Frozen UI, State & Module Contracts

### Domain Actions, Effects & Policy Additions

| Symbol | File | Contract Summary |
| :--- | :--- | :--- |
| `ReturnToStudioHomeRequested` | `domain/actions.ts` | Dispatched by File Menu and Command Palette |
| `ReturnToStudioHome` | `domain/actions.ts` | Pure full reset to `EmptyPresetPicker` with `score: null` |
| `OpenAgentBridge.initialTab` | `domain/actions.ts` | Optional `"byok"` or `"mcp"` opening tab override |
| `EditorSnapshot.agentModalTab` | `domain/actions.ts` | Active opening tab (`"byok"` or `"mcp"`) for modal |
| `ConfirmReturnToStudioHome` | `domain/effects.ts` | Shell effect checking dirty guard before resetting home |
| `StudioHomePolicy` | `domain/studioHomePolicy.ts` | Pure `<= 60` LOC reset helper keeping session `<= 500` LOC |

### Studio Home & Navigation DOM Selectors

| Selector (`data-testid`) | File | Contract Summary |
| :--- | :--- | :--- |
| `studio-home` | `emptyPresetView.ts` | Root Studio Home container (keeps `.jiwa-empty-picker`) |
| `hero-play-btn` | `emptyPresetView.ts` | Plays/stops real 16-bar *Ode to Joy* SATB audition |
| `hero-audition-soprano..bass` | `emptyPresetView.ts` | Per-voice S/A/T/B live spotlight buttons (`aria-pressed`) |
| `hero-open-score-btn` | `emptyPresetView.ts` | 1-click opens full 16-bar *Ode to Joy* in editor |
| `studio-home-templates` | `emptyPresetView.ts` | Grouped card containing all 6 ensemble template buttons |
| `studio-home-import` | `emptyPresetView.ts` | Grouped card for `.musicxml/.mxl` and `.jiwa.json` |
| `hero-connect-agent-btn` | `emptyPresetView.ts` | Opens Agent Studio directly on MCP tab (score optional) |
| `studio-home-menu-btn` | `chromeHeaderView.ts` | `"Studio Home"` item inside `jiwa ▾` Open & Import section |

### Hero Audition Adapter Contract

| Method / Symbol | File | Contract Summary |
| :--- | :--- | :--- |
| `HeroAuditionCallbacks` | `emptyPresetView.ts` | `togglePlay`, `toggleVoice(role)`, `stop`, status listener |
| `HeroAuditionController` | `editorShell.ts` / helper | Compiles `ode-to-joy.jiwa.json` via core, caches plan & parts |
| `SheetViewport.renderVisibility` | `sheetViewport.ts` | Sets `root.hidden = snap.score === null` without touching `ports.ts` |

---

## 5. User Stories & Falsifiable Acceptance Criteria

### User Stories

- **US-1 (Studio Home First Paint):** As a first-time visitor opening `/`, I want a crisp Figma-style Studio Home screen while the score engine warms in the background so I can orient myself immediately.
- **US-2 (Real 16-Bar Hero Audition):** As a choir director evaluating Jiwa, I want to audition the real sixteen-bar Beethoven *Ode to Joy* SATB arrangement with S/A/T/B voice spotlights and open the full engraved score in one click.
- **US-3 (Grouped Start Cards):** As an arranger, I want clearly grouped New Templates and Import Score cards on Studio Home so I can start any ensemble or open local files without hunting through menus.
- **US-4 (Score-Optional MCP Onboarding):** As an AI-assisted musician, I want a direct **Connect Agent (MCP)** button on Studio Home that opens Agent Studio on the MCP setup tab without forcing me to load a score first.
- **US-5 (Safe Return to Studio Home):** As an editor user, I want a **Studio Home** command in the `jiwa ▾` File Menu and `Cmd+K` Command Palette that warns me before discarding unsaved edits.
- **US-6 (Instant Shared-Link Bypass & Mobile Parity):** As a rehearsing singer opening a `#s=` link on mobile, I want to bypass Studio Home straight into Rehearse mode with zero extra studio scripts and zero horizontal overflow.

### Acceptance Criteria (`AC-1` – `AC-12`)

1. **`AC-1` (Bare `/` Studio Home Landing):** Opening bare `/` (no `#s=` hash, no `?preset=` query) renders `[data-testid="studio-home"]`, hides `.jiwa-sheet`, removes `.jiwa-boot-loader`, and warms WASM, Verovio, and `ode-to-joy.jiwa.json` in parallel with zero `"Abide With Me"` or `"W. H. Monk"` text anywhere on the page.
2. **`AC-2` (Real 16-Bar *Ode to Joy* Audition & Voice Spotlights):** Clicking `[data-testid="hero-play-btn"]` compiles and plays the real sixteen-bar `ode-to-joy.jiwa.json` score via Go core (with zero 1-bar cadence stub remaining in `emptyPresetView.ts`). Clicking `S`, `A`, `T`, or `B` toggles per-voice spotlight cleanly (`aria-pressed`), and clicking `■ Stop` or leaving Studio Home stops playback and resets full mix.
3. **`AC-3` (1-Click Open Demo):** Clicking `[data-testid="hero-open-score-btn"]` hides `[data-testid="studio-home"]`, reveals `.jiwa-sheet`, and renders Beethoven's sixteen-bar *Ode to Joy* with title `"Ode to Joy"`, composer `"Ludwig van Beethoven"`, `>= 16` measures, and `>= 60` SVG `g.note` elements with positive bounding boxes.
4. **`AC-4` (Grouped Templates & Import Cards):** Studio Home displays grouped *New Templates* (`SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano`) and *Import Score* (`.musicxml / .mxl` with `empty-import-musicxml-btn`, `.jiwa.json` with `empty-import-json-btn`), each dispatching its typed editor action cleanly.
5. **`AC-5` (Score-Optional MCP Onboarding Entry):** Clicking `[data-testid="hero-connect-agent-btn"]` on Studio Home (when `score === null`) lazy-loads `agent-*.js` and opens `[data-testid="agent-modal"]` directly on `[data-testid="agent-tab-mcp"]` (`aria-selected="true"`, `[data-testid="agent-panel-mcp"]` visible), where client tabs and Live MCP Self-Test work with zero errors.
6. **`AC-6` (Return-to-Home Navigation & Dirty Guard):** Clicking **Studio Home** in `jiwa ▾` (`studio-home-menu-btn`) or `Cmd+K` returns cleanly to `[data-testid="studio-home"]` with `.jiwa-sheet` hidden and playback stopped when clean. When unsaved edits exist, cancelling the discard confirmation keeps the active score intact; confirming discards edits and returns to Studio Home.
7. **`AC-7` (`#s=` Shared-Link Bypass & Zero-Chunk Airgap):** Opening any `#s=1...` shared link bypasses Studio Home completely, lands straight in Rehearse mode with engraved notes visible, and fetches `0` `arrange-*.js`, `0` `agent-*.js`, and `0` `modals-*.js` chunks.
8. **`AC-8` (Bundle Budget & Offline Spacing Tokens):** `npm --prefix web run build` emits `index-*.js <= 160 KB` (`163,840 B`) raw and `<= 60 KB` (`61,440 B`) gzipped across `>= 4` JS chunks. All Studio Home CSS uses `tokens.css` `--space-*` variables with zero external CDN URLs.
9. **`AC-9` (Locked Architecture Invariants):** `pkg/core/**` and `web/src/editor/domain/ports.ts` (`15` exported interfaces) remain completely untouched, and every file in `web/src/editor/domain/*.ts` stays `<= 500` LOC with zero DOM or browser global imports.
10. **`AC-10` (Typecheck & Unit Tests Green):** `npm --prefix web run typecheck` and `npm --prefix web run test` pass `100%` with updated assertions across `chromeViews.test.ts`, `agentBridgeUi.test.ts`, `lazyStudioPanels.test.ts`, `editorShell.test.ts`, and new pure domain tests.
11. **`AC-11` (Dual-Viewport E2E Parity):** `npx playwright test e2e/studio-home-landing.spec.ts` passes across Desktop (`1440x900`) and Mobile (`390x844`) with header height `<= 40px`, `<= 6` header control groups, zero horizontal overflow (`scrollWidth <= innerWidth + 1`), and zero console, page, or HTTP `>= 400` errors.
12. **`AC-12` (Full `6/6` Goal Oracle Pass):** `./scripts/goal-studio-home-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` and `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`.

---

## 6. Bounded Domain Plan, Charter Guardrails & Verification Matrix

### Single Bounded Domain (3 Ordered Internal Implementation Phases)

- **Domain ID:** `web-studio-home-landing-and-e2e`
- **Phase 1 (Domain State & Policies):** Add `ReturnToStudioHomeRequested`, `ReturnToStudioHome`, `ConfirmReturnToStudioHome`, `OpenAgentBridge.initialTab`, `agentModalTab`, `studioHomePolicy.ts`, and score-optional MCP support in `agentBridgePolicy.ts` (keeping `editorSession.ts <= 500` LOC and `ports.ts` untouched).
- **Phase 2 (Adapters, Real Audition & CSS):** Upgrade `emptyPresetView.ts` to Figma/MuseScore Studio Home (`studio-home`), wire `HeroAuditionController` + non-blocking bare `/` warmup in `editorShell.ts` and `lazyStudioPanels.ts`, hide `.jiwa-sheet` on `score === null` in `sheetViewport.ts`, add `Studio Home` to `chromeHeaderView.ts` and `commandPaletteView.ts`, add auto-tab selection to `agentBridgeModalView.ts`, and style responsive Studio Home in `editor.css`.
- **Phase 3 (Unit Tests & Dual-Viewport Playwright E2E):** Reconcile unit tests (`chromeViews.test.ts`, `agentBridgeUi.test.ts`, `lazyStudioPanels.test.ts`, `editorShell.test.ts`), add domain tests, author `web/e2e/studio-home-landing.spec.ts`, and prove `6/6` via `./scripts/goal-studio-home-oracle.sh`.

### Charter Path Guardrails

| Guardrail | Paths |
| :--- | :--- |
| **Allowed Paths** | `web/src/**`, `web/e2e/**`, `docs/epics/**` |
| **Forbidden Paths** | `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**` |
| **Protected Paths** | `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |

### Verification Matrix

| Gate | Command | Pass Criterion |
| :--- | :--- | :--- |
| **Go Core & WASM** | `go test -race -count=1 ./pkg/core/...` | Zero regressions; `jiwa-core.wasm < 2.5 MB` gz |
| **Web Build & Budget** | `npm --prefix web run build` | `index-*.js <= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks |
| **Typecheck & Unit** | `npm --prefix web run typecheck && npm --prefix web run test` | `0` TS errors; `100%` Vitest suites green |
| **Playwright E2E** | `npx --prefix web playwright test e2e/studio-home-landing.spec.ts` | Desktop + Mobile pass; `0` errors; `0` overflow |
| **Goal Oracle** | `./scripts/goal-studio-home-oracle.sh` | Exit `0`, `BIZWF_ORACLE_METRIC=100.0`, `6/6` |
