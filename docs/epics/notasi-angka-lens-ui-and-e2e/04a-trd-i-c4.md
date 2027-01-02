# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`notasi-angka-lens-ui-and-e2e`)

> **Epic:** `notasi-angka-lens-ui-and-e2e` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 2 of 2 — Final)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:optional-notasi-angka-lens`), `02b-epic-prd.md` (`approved_by: goal-charter:optional-notasi-angka-lens`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [editor-lens-ui-and-e2e]` *(single cohesive wave across two ordered internal implementation phases)*  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails (see Section 8).

---

## In Three Sentences

The numbered-notation engraver already works in isolation, yet musicians cannot switch to it inside the editor or verify it on desktop and phones. This architecture wires lazy lens activation into the editor session through an injected loader, places both lens choices strictly inside the command palette and View menu, and adds dual-viewport browser tests. Western-staff users keep an untouched header and zero boot overhead, while singers gain instant numbered notation with click selection and spotlight, lifting the oracle to one hundred percent.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domain** | Single domain `editor-lens-ui-and-e2e` in two ordered phases |
| **Ontology Delta** | Zero edits to `docs/ontology.cue` (`245` files, `0` diagnostics) |
| **Import Firewall** | Composition root injects dynamic loader; zero engraver imports in editor |
| **Structural Locks** | `ports.ts` untouched at `15` interfaces; `editorSession.ts <= 500` lines |
| **Default Footprint** | Zero visible lens controls in `.jiwa-header` (`<= 40px`, `6` groups) |
| **Goal Oracle Exit** | Lift frozen goal oracle from `4/6` (`66.67%`) to `6/6` (`100.0%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director Sari on desktop (`1440x900`) and singer Raka on a phone (`390x844`) rehearsing *Ode to Joy* (`4` parts, key of D major):

1. **Cold boot cleanly into Western staff:** Sari opens the app and clicks `Try Ode to Joy` on Studio Home. The header bar stays `36px` tall with `6` control groups and `0` visible numbered-notation controls, while the Western score renders over `60` clickable notes and triggers `0` lazy lens loads.
2. **Activate numbered notation via Command Palette:** Sari presses `ControlOrMeta+k`, filters for `Notasi Angka`, and selects `Notation Lens: Notasi Angka`. The editor session transitions to the numbered lens, the lazy controller runs one deduplicated dynamic import and initialization, and the sheet displays `do = D` (`4/4 · ♩ = 120`) while keeping scroll position intact.
3. **Select notes and rehearse with zero-rerender Spotlight:** In Arrange mode, Sari clicks a bar `2` note on the numbered sheet, moving the selection box, cursor readout, and bar badge to that note. She starts playback to confirm playhead tracking, switches to Rehearse mode, and activates Alto Spotlight; non-solo voices dim via CSS with `0` extra engraver renders.
4. **Recover or switch back cleanly:** Switching back to `Notation Lens: Western Staff` cancels any pending load, restores Western staves immediately, and keeps the numbered engraver cached for instant re-entry. Returning to Studio Home resets the session back to Western staff, and closing the editor disposes both engravers without leaks.
5. **Rehearse on mobile with zero overflow:** Raka opens the score on a `390x844` phone where the palette button is hidden. He opens `jiwa ▾`, selects `Notation Lens: Notasi Angka` under `View & History`, views two-bar wrapped systems fitting inside `390px` with zero horizontal scroll, clicks a note, tests Alto Spotlight, and returns to Western staff with zero runtime errors.

### Non-Negotiable Architectural Invariants

- **Strict ontology import firewall:** Files under `web/src/editor/**` may import only from `web/src/contracts`. Never import `web/src/engraver/**` anywhere inside the editor package.
- **Locked domain port count:** Keep `web/src/editor/domain/ports.ts` untouched at exactly `15` exported interfaces by reusing `ScoreEngraverPort` on `EditorShellDeps`.
- **Pure domain line ratchet:** Keep every file in `web/src/editor/domain/*.ts` at `<= 500` lines with zero browser globals, keeping `editorSession.ts` at `495` lines (`+4` net lines over `491`).
- **Zero default header footprint:** Keep `0` visible numbered-notation buttons or labels inside `.jiwa-header`, preserving `<= 40px` height, `6` control groups, `4` dropdown section labels, and `6` palette categories.
- **Zero-rerender Spotlight parity:** Never trigger a score re-render on Spotlight changes or no-op lens clicks, keeping `verovioRendersOnSpotlight === 0` in both lenses.
- **Charter path isolation:** Keep all edits inside `web/src/**`, `web/e2e/**`, and `docs/epics/**`. Never modify `web/vite.config.ts`, `pkg/core/**`, `web/src/engraver/index.ts`, `docs/ontology.cue`, or frozen verification scripts.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2, the editor shell bridges user actions from the command palette and View menu to the already-shipped numbered-notation engraver without altering Go core, Western engraving, or playback internals.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Role | Interaction Boundary |
| :--- | :--- | :--- |
| **Sari (Choir Director)** | Desktop User | Activates lens via Command Palette, clicks notes, runs Spotlight |
| **Raka (Choir Singer)** | Mobile User | Activates lens via `jiwa ▾` View menu on `390x844` screen |
| **Adi (Western Musician)** | Default User | Boots Western staff with zero toolbar clutter and zero lazy loads |
| **Web Editor Shell** | Owned System | Tracks lens state, orchestrates lazy loading, syncs viewport overlays |
| **VerovioEngraver** | Frozen Default | Renders Western staff SVG on cold boot and after switch-back |
| **NotasiAngkaEngraver** | Frozen Optional | Epic 1 pure lens loaded lazily via dynamic import on demand |
| **Go Core & Web Audio** | Frozen Upstream | Supplies canonical score AST and unchanged audio transport |
| **Vitest & Playwright** | Verification | Proves purity, lazy races, dual-viewport parity, and `6/6` oracle |

---

## 3. C4 Level 2 — Containers, Bounded Domain & Internal Phases

This epic executes as **one cohesive bounded domain** (`domains: [editor-lens-ui-and-e2e]`) organized into **two ordered internal phases**. Phase 1 lands pure domain lens state, the epoch-fenced lazy controller, and composition-root wiring; Phase 2 lands zero-footprint chrome controls, Vitest coverage, and dual-viewport Playwright E2E.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Why One Cohesive Bounded Domain

- **Tight vertical coupling:** Every file modified in Epic 2 belongs to the editor shell surface (`web_editor`), its composition root (`web/src/main.ts`), and its browser test (`web/e2e/notasi-angka-lens.spec.ts`).
- **Atomic oracle completion:** Shipping both internal phases in one CI-green pull request avoids cross-wave branch drift and lifts the goal oracle cleanly from `4/6` to `6/6` in a single verifiable step.
- **Clear internal ordering:** Stage 5 (`05a-trd-ii.md`) and Stage 6 (`SWE`) implement and unit-test Phase 1 before wiring Phase 2 chrome views and Playwright E2E.

### Bounded Domain Ownership Matrix (`editor-lens-ui-and-e2e`)

| Internal Phase | Exclusive Write Paths | Core Deliverable |
| :--- | :--- | :--- |
| **Phase 1: Domain & Lazy Runtime** | `web/src/editor/domain/actions.ts`, `effects.ts`, `editorSession.ts`, `studioHomePolicy.ts` | Pure `NotationLens` state, no-op guard, rollback, Studio Home reset |
| **Phase 1: Fixture & Adapters** | `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts`, `web/src/editor/adapters/lazyNotationLens.ts`, `editorShell.ts`, `web/src/main.ts` | Snapshot fix, single-flight epoch controller, DIP loader, disposal |
| **Phase 2: Zero-Footprint Chrome** | `web/src/editor/adapters/chromeHeaderView.ts`, `commandPaletteView.ts` | View menu and Command Palette lens entries with zero header footprint |
| **Phase 2: Unit & Dual-Viewport E2E** | `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/e2e/notasi-angka-lens.spec.ts` | Footprint, race, Spotlight, disposal tests plus `1440x900` and `390x844` E2E |

**Read-Only References:** `web/src/editor/domain/ports.ts`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/engraver/notasiAngkaEngraver.ts`, `web/src/editor/adapters/sheetViewport.ts`, `web/src/styles/editor.css`, `web/e2e/helpers/offlineHarness.ts`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/src/engraver/index.ts`, `web/src/engraver/verovioEngraver.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 4. Layer-2 Async Lifecycle & Cross-Boundary State Handoff

Lazy activation crosses an asynchronous boundary between synchronous `EditorSession` state transitions, `EditorShell` animation-frame rendering, and the dynamic import plus `init()` lifecycle of `NotasiAngkaEngraver`. The state handoff diagram below freezes every race, preemption, rollback, and disposal path.

![Layer-2 State Handoff: LazyNotationLensController & EditorSession](./diagrams/04a-state-handoff.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-state-handoff.excalidraw](./diagrams/04a-state-handoff.excalidraw)*

### State Transition & Race-Fencing Matrix

| Current State | Trigger | Guard & Action | Next State |
| :--- | :--- | :--- | :--- |
| **WesternActive** | `SetNotationLens("notasi-angka")` | Cached engraver absent; `epoch++`, start single `inFlight` | **LoadingNotasiAngka** |
| **WesternActive** | `SetNotationLens("notasi-angka")` | Cached engraver ready; `epoch++`, schedule render immediately | **NotasiAngkaActive** |
| **LoadingNotasiAngka** | Concurrent `activate()` | Reuse existing `inFlight`; `epoch++` supersedes older ticket | **LoadingNotasiAngka** |
| **LoadingNotasiAngka** | `loader()` + `init()` ok | `ticket === epoch` and not disposed; cache and schedule render | **NotasiAngkaActive** |
| **LoadingNotasiAngka** | Switch to Western or Home | `cancelPending()` increments `epoch`; cache silently if ok | **StaleEpochPreempted** |
| **LoadingNotasiAngka** | `loader()` or `init()` fails | Dispose partial instance, clear `inFlight`, dispatch rollback | **LoadFailedRollback** |
| **LoadFailedRollback** | `NotationLensLoadFailed` | Revert lens to `"western"`, set `errorBanner`, announce assertive | **WesternActive** |
| **NotasiAngkaActive** | `SetNotationLens("western")` | `cancelPending()`, keep cache, schedule Western render | **WesternActive** |
| **NotasiAngkaActive** | `ReturnToStudioHome` | Reset `notationLens` to `"western"`, call `cancelPending()` | **WesternActive** |
| **Any Active State** | `EditorShell.dispose()` | `disposed = true`, `epoch++`, dispose cached or late instance | **Disposed** |

### Critical Lifecycle Guarantees

- **Pending animation-frame safety:** If a coalesced render fires while `LoadingNotasiAngka` is in flight, `executeRender()` falls back safely to the Western engraver rather than throwing on an uninitialized lens.
- **Persistent error announcement:** `ChromeHeaderView.render()` clears `[data-testid="status-assertive"]` whenever both `overflowActive` and `errorBanner` are falsy. Dispatching `NotationLensLoadFailed` sets `errorBanner` atomically alongside `AnnounceAssertive` so the live announcement survives the immediately following view render.
- **Retry after failure:** Clearing `inFlight` inside `finally` and setting state to `"error"` ensures a subsequent activation click attempts a fresh load and succeeds once the transient fault clears.

---

## 5. Ontology Delta & Craft Alignment

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a protected path and already passes `bizwf ontology check --json` cleanly (`245` checked files, `0` diagnostics). Epic 2 introduces zero new domains, zero new cross-domain edges, and zero edits to `docs/ontology.cue`.

| Ontology Domain | Declared `allowed_imports` | Epic 2 Compliance |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Adds `lazyNotationLens.ts` and lens wiring using only `web_contracts` |
| **`web_engraver`** | `["web_contracts"]` | Frozen; dynamically imported only from composition root `web/src/main.ts` |
| **`web_contracts`** | `[]` | Read-only shared kernel (`EngraverOptions`, `RenderedScore`, `ScoreDTO`) |
| **`pkg/core/*`** | Pure Go boundaries | Untouched; zero *notasi* identifiers anywhere in Go core |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Dependency inversion at the composition root (`LEAKY_BOUNDARY`):** `web/src/main.ts` supplies `loadNotasiAngkaEngraver` to `EditorShellDeps`, mirroring `LazyAgentBridgeAdapter` and `loadStemExporter` so `web_editor` never imports `web_engraver`.
- **Narrow existing port reuse (`FAT_INTERFACE`):** Reusing `ScoreEngraverPort` keeps `ports.ts` locked at `15` interfaces and avoids redundant adapter wrappers.
- **Pure domain under hard LOC ceiling (`IO_IN_PURE_CORE`, `COMPLEXITY_OVERLOAD`):** Keeping lens transition logic to `4` lines inside `editorSession.ts` preserves the `<= 500` LOC ratchet (`495/500`) and isolates all async promises inside `lazyNotationLens.ts` (`<= 140` lines).
- **Charter-safe chunking:** Do not touch `web/vite.config.ts`. Dynamic `import("./engraver/notasiAngkaEngraver")` inside `main.ts` guarantees zero cold-boot invocation and zero growth to the `index-*.js` entry bundle while respecting Charter Allowed Paths.

---

## 6. Frozen Cross-Boundary Contracts

### 6.1 Pure Domain Contracts (`web/src/editor/domain/`)

#### A. Types, Actions & Effects (`actions.ts`, `effects.ts`)

```ts
// web/src/editor/domain/actions.ts
export type NotationLens = "western" | "notasi-angka";

// Added to EditorSnapshot:
readonly notationLens: NotationLens;

// Added to EditorAction union:
| { readonly type: "SetNotationLens"; readonly lens: NotationLens }
| { readonly type: "NotationLensLoadFailed"; readonly message: string }

// web/src/editor/domain/effects.ts
// Added to EditorEffect union:
| { readonly type: "SwitchNotationLens"; readonly lens: NotationLens }
```

#### B. Session Transitions & Studio Home Reset (`editorSession.ts`, `studioHomePolicy.ts`)

- **`EditorSessionFactory.createBooting`:** Initialize `notationLens: "western"` inline without inflating line count.
- **Posture-agnostic routing in `applyAction` (before `handleArrangeAction`):**
  - `SetNotationLens`: If `action.lens === next.notationLens`, return strict no-op (`this.commit(next, effects)`). Otherwise commit `{ ...next, notationLens: action.lens }` with `[{ type: "SwitchNotationLens", lens: action.lens }]`. Works identically in Arrange, Rehearse, and read-only `#s=` links.
  - `NotationLensLoadFailed`: Commit `{ ...next, notationLens: "western", errorBanner: action.message }` with `[{ type: "AnnounceAssertive", message: action.message }]`.
- **`StudioHomeResetPlan.toTransition` (`studioHomePolicy.ts`):** Reset `notationLens: "western"` on return to Studio Home.
- **Manual snapshot fixture (`directionNotesPolicy.test.ts`):** Add `notationLens: "western"` to `makeSnap()` so `npm --prefix web run typecheck` stays green.

### 6.2 Lazy Lens Controller Contract (`web/src/editor/adapters/lazyNotationLens.ts`)

```ts
import type { ScoreEngraverPort } from "../domain/ports";

export type LazyNotationLensState = "idle" | "loading" | "ready" | "error" | "disposed";

export type NotationLensLoadOutcome =
  | { readonly status: "ready"; readonly engraver: ScoreEngraverPort }
  | { readonly status: "stale" }
  | { readonly status: "disposed" }
  | { readonly status: "failed"; readonly message: string };

export type NotationLensLoader = () => Promise<ScoreEngraverPort>;

export class LazyNotationLensController {
  public constructor(loader?: NotationLensLoader);
  public getState(): LazyNotationLensState;
  public getReady(): ScoreEngraverPort | null;
  public isLoaded(): boolean;
  public activate(): Promise<NotationLensLoadOutcome>;
  public cancelPending(): void;
  public dispose(): void;
}
```

**Behavioral Invariants:**

1. `activate()` increments the monotonic epoch, returns cached `engraver` immediately if ready, or joins the existing `inFlight` promise if loading (at most `1` `loader()` call and `1` `init()` call across concurrent requests).
2. If `loader` is undefined, rejects, or `init()` rejects, dispose any instantiated engraver, clear `inFlight`, transition to `"error"` (unless disposed), and return `{ status: "failed", message }` if the ticket is still current (or `{ status: "stale" }` if superseded).
3. If `cancelPending()` ran mid-load, a successful load caches the initialized engraver silently for instant later use while returning `{ status: "stale" }` without rendering; a failed load returns `{ status: "stale" }` without surfacing a stale banner.
4. `dispose()` marks `disposed = true`, increments epoch, clears `inFlight`, and disposes any cached engraver immediately plus any late-resolving in-flight engraver upon promise settlement with zero unhandled rejections.

### 6.3 EditorShell & Composition Root Wiring (`editorShell.ts`, `main.ts`)

- **`EditorShellDeps` (`editorShell.ts`):** Add optional `readonly loadNotasiAngkaEngraver?: () => Promise<ScoreEngraverPort>;`.
- **`web/src/main.ts`:** Pass `loadNotasiAngkaEngraver: () => import("./engraver/notasiAngkaEngraver").then((m) => m.createNotasiAngkaEngraver())` into `new EditorShell(...)`. Leave `web/src/engraver/index.ts` untouched.
- **Effect handling (`SwitchNotationLens`):**
  - When `lens === "western"`: call `this.lazyNotasiLens.cancelPending()`, schedule render if `snap.score` exists, and announce `"Notation lens: Western staff."` politely.
  - When `lens === "notasi-angka"`: invoke `activate()`; ignore `"stale"` or `"disposed"`; on `"failed"` dispatch `NotationLensLoadFailed`; on `"ready"`, verify latest `snap.notationLens === "notasi-angka"` and `snap.score !== null`, then schedule render and announce `"Notation lens: Notasi Angka."` politely.
- **Active engraver selection (`executeRender`):**
  - Choose `snap.notationLens === "notasi-angka" ? (this.lazyNotasiLens.getReady() ?? this.deps.engraver) : this.deps.engraver`.
  - Capture and restore `.jiwa-workspace` `scrollTop` and `scrollLeft` across `this.viewport.mountPages(rendered)`.
  - Preserve existing `setSpotlightStaff(staffN)`, `renderOverlays(...)` (which re-projects cursor, selection, and active playhead onto the new hit-map), `renderBarReviews(snap)`, and `renderDirectorNotes(snap)`.
- **Studio Home & teardown hooks:** Call `this.lazyNotasiLens.cancelPending()` inside `ConfirmReturnToStudioHome`, and call `this.lazyNotasiLens.dispose()` inside `EditorShell.dispose()`.

### 6.4 Zero-Footprint Chrome Views (`chromeHeaderView.ts`, `commandPaletteView.ts`)

| View | Placement & Contract | Hard Structural Invariants |
| :--- | :--- | :--- |
| **`ChromeHeaderView`** | Add `Notation Lens: Notasi Angka` (`lens-notasi-angka-menu-btn`) and `Notation Lens: Western Staff` (`lens-western-menu-btn`) inside existing `View & History` section | Exact `6` `.jiwa-header-control` groups; exact `4` `.jiwa-dropdown-section-label` headings; `0` visible lens controls in `.jiwa-header`; height `<= 40px` |
| **`CommandPaletteView`** | Add both items to existing `score-file` (`Score & File`) category without `arrangeOnly: true`; track `activeLens` defaulting to `"western"` before first `render(snap)` | Exact `6` `.jiwa-palette-group-heading` categories; accessible in Arrange, Rehearse, and read-only `#s=` links |

### 6.5 Verification Contracts (Unit & Dual-Viewport Playwright E2E)

- **Unit Suites (`chromeViews.test.ts`, `editorShell.test.ts`):** Verify zero visible default header lens controls, exact `6` header groups / `4` dropdown sections / `6` palette categories, menu and palette dispatch, `0` lazy-loader calls on cold boot, bidirectional switching, single-flight concurrency, stale switch-back cancellation, load-failure rollback (including surviving `[data-testid="status-assertive"]` text) and retry, Spotlight `verovioRendersOnSpotlight === 0` parity, and `dispose()` teardown (including mid-flight disposal).
- **Playwright E2E (`web/e2e/notasi-angka-lens.spec.ts`):**
  - Run **Desktop (`1440x900`)** and **Mobile (`390x844`)** as separate tests configuring viewport **before** `page.goto("/?audio=synth")`.
  - Wrap both tests with `attachOfflineGuard(page)` plus an HTTP `>= 400` response listener asserting `0` console errors, `0` uncaught page errors, and `0` failed responses.
  - Enter the demo via `[data-testid="hero-open-score-btn"]`, verify `[data-testid="score-header-title"]` is `Ode to Joy`, Western `g.note >= 20` with positive bounding boxes, and zero default header footprint (`height <= 40px` on desktop, `.jiwa-header-control <= 6`, `0` visible `/notasi|angka/i` controls inside `.jiwa-header`).
  - Activate `Notation Lens: Notasi Angka` via `ControlOrMeta+k` Command Palette on Desktop and via `jiwa ▾` `[data-testid="lens-notasi-angka-menu-btn"]` on Mobile; assert `svg[data-lens="notasi-angka"]` shows `do = D`, positive-bbox `g.note` elements, and on Mobile `documentElement.scrollWidth <= innerWidth + 1` plus `svg[data-lens="notasi-angka"]` width `<= 390`.
  - In Arrange mode, click a distinct note to verify `rect.jiwa-selection-rect`, `.jiwa-micro-hud`, and (on desktop) `.jiwa-bar-readout` update, and start playback on desktop to assert `line.jiwa-playhead`.
  - Switch to Rehearse posture, activate Alto Spotlight, assert `data-spotlight-staff="2"`, dimmed non-solo opacity (`< 0.5` vs `1`), and `window.__jiwaMetrics.verovioRendersOnSpotlight === 0`.
  - Switch back to `Notation Lens: Western Staff` and assert `svg[data-lens="notasi-angka"]` disappears while Western `g.note >= 20` returns cleanly.

---

## 7. Acceptance Criteria Traceability & Verification Gates

| AC | Phase | Primary Files | Verification Gate |
| :--- | :---: | :--- | :--- |
| **AC-1** | P1 | `actions.ts`, `effects.ts`, `editorSession.ts`, `studioHomePolicy.ts` | `domainPurity.test.ts` (`<= 500` LOC) + `typecheck` |
| **AC-2** | P1 | `editorShell.ts`, `main.ts` (`ports.ts` untouched) | `bizwf ontology check` + `architectureBoundary.test.ts` |
| **AC-3** | P1 | `lazyNotationLens.ts`, `editorShell.ts` | `editorShell.test.ts` (races, cancel, rollback, retry) |
| **AC-4** | P1 | `lazyNotationLens.ts`, `editorShell.ts` | `editorShell.test.ts` (`0` boot calls, mid-flight dispose) |
| **AC-5** | P2 | `chromeHeaderView.ts` | `chromeViews.test.ts` (`6` groups, `4` sections, `0` visible) |
| **AC-6** | P2 | `commandPaletteView.ts` | `chromeViews.test.ts` (`6` categories, all postures) |
| **AC-7** | P1–P2 | `editorShell.ts`, `notasi-angka-lens.spec.ts` | `verovioRendersOnSpotlight === 0`, overlay & playhead sync |
| **AC-8** | P2 | `chromeViews.test.ts`, `editorShell.test.ts` | `npm --prefix web run test` |
| **AC-9** | P2 | `web/e2e/notasi-angka-lens.spec.ts` | Playwright Desktop `1440x900` spec |
| **AC-10** | P2 | `web/e2e/notasi-angka-lens.spec.ts` | Playwright Mobile `390x844` spec (`width <= 390`) |
| **AC-11** | P2 | `web/e2e/notasi-angka-lens.spec.ts` | `attachOfflineGuard` + HTTP `>= 400` collector (`0` errors) |
| **AC-12** | P2 | All owned files | `./scripts/goal-notasi-angka-oracle.sh` (`6/6`, `100.0%`) |

### Mandatory Gate Commands

```bash
npm --prefix web run typecheck
npm --prefix web run test
npx --prefix web playwright test e2e/notasi-angka-lens.spec.ts --reporter=list
bizwf ontology check --json
./scripts/goal-notasi-angka-oracle.sh
```

---

## 8. Architecture Standard Amendment (`04b`) Determination & Charter Compliance

- **Architecture Standard Amendment (`04b-arch-amendment.md`): Not Required.**
  - **Option B alignment (`AGENTS.md §1`):** Go core stays 100% notation-agnostic and untouched; optional *notasi angka* remains a zero-footprint pluggable lens behind `ScoreEngraverPort`.
  - **Ontology compliance (`docs/ontology.cue`):** Zero edits required; `web_editor` imports exclusively from `web_contracts`, and the dynamic import stays in composition root `web/src/main.ts`.
  - **Existing structural locks:** `ports.ts` stays untouched at `15` interfaces; `editorSession.ts` stays `<= 500` lines; `web/vite.config.ts` and `web/src/engraver/index.ts` remain untouched.
- **Charter Path Guardrails:** Every write target in Section 3 falls strictly inside Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`), with zero touches to Forbidden or Protected Paths.
