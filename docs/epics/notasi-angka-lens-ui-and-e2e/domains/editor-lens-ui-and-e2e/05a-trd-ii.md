# 05a. TRD II — Domain & Essential Complexity Design (`editor-lens-ui-and-e2e`)

> **Epic:** `notasi-angka-lens-ui-and-e2e` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 2 of 2 — Final)
> **Bounded Domain:** `editor-lens-ui-and-e2e` (single cohesive wave across two ordered internal phases)
> **Upstream Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `03c-test-fixtures.md`, `04a-trd-i-c4.md` (approved by human; `04b-arch-amendment.md` not required)
> **Owner:** `tech-lead-domain` (`editor-lens-ui-and-e2e`)
> **State Diagram:** `state_diagram_needed: true` — paired [05a-editor-lens-ui-and-e2e-state.excalidraw](../../diagrams/05a-editor-lens-ui-and-e2e-state.excalidraw) and `.excalidraw.svg`
> **Ontology Law:** `docs/ontology.cue` (read-only law; `web_editor` imports only `web_contracts`)

---

## In Three Sentences

Choir directors already have a tested numbered-notation engraver, yet musicians cannot enable it in the editor or verify it on desktop and phones. This design adds pure lens state to the editor session, isolates lazy loading behind an injected single-flight controller, and places both lens choices strictly inside the command palette and View menu. Western-staff musicians keep an untouched header and zero boot cost while singers gain responsive numbered notation with spotlight parity, lifting the oracle to one hundred percent.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Domain Delta** | Add lens state, actions, effect; keep session under 500 lines |
| **Ontology Firewall** | Inject dynamic import from app root; zero engraver imports in editor |
| **Locked Port Count** | Reuse existing engraver port; leave `ports.ts` untouched at 15 interfaces |
| **Lazy Lifecycle** | Single-flight deduplication, monotonic epoch fence, atomic rollback, safe disposal |
| **Zero Default Footprint** | 0 visible lens controls in header; 6 groups, 4 menu sections |
| **Oracle & E2E Exit** | Desktop 1440x900 and Mobile 390x844 tests lift oracle to 6/6 |

---

## Worked Example (Desktop Palette Activation, Click Selection, Spotlight & Mobile Menu)

Trace choir director Sari on desktop (`1440x900`) and singer Raka on mobile (`390x844`) rehearsing *Ode to Joy* (`4` SATB voices, key of D major):

1. **Zero-Footprint Cold Boot:** Sari opens the app and clicks `Try Ode to Joy` on Studio Home. The header bar remains `36px` tall with `6` control groups and `0` visible numbered-notation controls, while the Western score renders over `60` clickable notes and runs `0` lazy lens loads.
2. **Single-Flight Lazy Activation:** Sari presses `ControlOrMeta+k`, types `Notasi Angka`, and selects `Notation Lens: Notasi Angka`. The session emits `SwitchNotationLens`, the lazy controller runs one dynamic import plus initialization, and the sheet renders `do = D` while preserving scroll offsets.
3. **Click Selection & Playback Tracking:** In Arrange mode, Sari clicks a bar `2` note on the numbered sheet. The selection rectangle, micro HUD, and bar readout jump to that note, and starting playback displays the moving playhead across the numbered staves.
4. **Zero-Rerender Spotlight & Clean Switch-Back:** Sari switches to Rehearse mode and taps Alto Spotlight (`data-spotlight-staff="2"`). Non-solo voices dim via CSS with `0` extra engraver renders, and selecting `Notation Lens: Western Staff` restores Western staves immediately while keeping the numbered engraver cached.
5. **Mobile Menu & Zero Horizontal Overflow:** Raka opens the same score on a `390x844` phone where the palette button is hidden. He taps `jiwa ▾`, chooses `Notation Lens: Notasi Angka` under `View & History`, views two-bar systems fitting inside `390px` with zero horizontal scroll, clicks a note, tests Alto Spotlight, and switches back cleanly.

---

## 1. First-Principles Domain Invariants

Three deterministic state machines govern this domain before any DOM API or browser framework enters the picture:

```text
SD-1 (EditorSession Lens):   (Snap, SetNotationLens or LoadFailed or ReturnHome) -> (Snap', Effects)
SD-2 (Lazy Lens Controller): (CtrlState, Activate or CancelPending or Dispose)   -> (CtrlState', Outcome)
SD-3 (Shell Render & Sync):  (Lens, ReadyEngraver, ScrollPos, SpotlightStaff)    -> MountedSvg + Overlays
```

![Layer-3 Domain & Adapter State Machines](../../diagrams/05a-editor-lens-ui-and-e2e-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-editor-lens-ui-and-e2e-state.excalidraw](../../diagrams/05a-editor-lens-ui-and-e2e-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Notation-Agnostic Core & Import Firewall (`AC-2`):** The Go core remains completely notation-agnostic, and `web/src/editor/**` imports strictly from `web/src/contracts`. Neither the lazy controller nor the editor shell may import `web/src/engraver/**`; the dynamic import closure lives solely inside `web/src/main.ts`.
2. **Pure Domain Ceiling & Port Lock (`AC-1`, `AC-2`):** Every file under `web/src/editor/domain/*.ts` stays at or below `500` lines with zero DOM, browser, or adapter references. `web/src/editor/domain/ports.ts` remains untouched at exactly `15` exported interfaces by reusing `ScoreEngraverPort`.
3. **Posture-Agnostic Lens Switching with Idempotent No-Op (`AC-1`, `AC-7`):** Switching notation lenses is a pure view projection, never a score mutation. It works in Arrange, Rehearse, and read-only `#s=` links, and selecting the already-active lens emits `0` effects to prevent spurious renders.
4. **Zero Cold-Boot Overhead (`AC-4`):** Default Western boot, background warmup, and Western re-renders invoke the lazy lens loader exactly `0` times. Returning to Studio Home always resets `notationLens` to `"western"` and invalidates any in-flight load.
5. **Single-Flight Concurrency & Monotonic Epoch Fence (`AC-3`):** Overlapping activation requests share one in-flight loader and `init()` call. Switching back to Western staff or Studio Home mid-load increments the epoch so stale resolutions cache silently without flipping the active view, and stale rejections stay silent.
6. **Atomic Rollback Surviving View Render (`AC-3`):** Because `ChromeHeaderView.render()` clears `[data-testid="status-assertive"]` whenever both `overflowActive` and `errorBanner` are falsy, load failure must dispatch `NotationLensLoadFailed` to revert `notationLens` to `"western"`, set `errorBanner`, and emit `AnnounceAssertive` atomically.
7. **Deterministic Disposal & Pending-rAF Safety (`AC-4`):** Disposing the shell disposes both the Western engraver and any cached or late-resolving numbered-notation engraver strictly once with zero post-dispose DOM writes. If a queued render frame fires while the lazy lens is still loading, `executeRender()` falls back cleanly to the Western engraver.
8. **Zero Default Header Footprint & 0ms Spotlight Parity (`AC-5`, `AC-6`, `AC-7`):** The header keeps `0` visible numbered-notation controls, height `<= 40px`, exact `6` control groups, exact `4` dropdown section labels, and exact `6` palette categories. Toggling Spotlight emits only CSS attribute updates so `verovioRendersOnSpotlight` remains strictly `0` in both lenses.

---

## 2. Essential Complexity (Pure Domain Core)

All pure lens state transitions live in `web/src/editor/domain/` with zero I/O, zero promises, and zero browser globals.

### 2.1 Pure Domain Types, Actions & Effects

Add the canonical lens union and snapshot field to `web/src/editor/domain/actions.ts`:

```ts
export type NotationLens = "western" | "notasi-angka";

// Added to EditorSnapshot:
readonly notationLens: NotationLens;

// Added to EditorAction union:
| { readonly type: "SetNotationLens"; readonly lens: NotationLens }
| { readonly type: "NotationLensLoadFailed"; readonly message: string }
```

Add the matching domain effect to `web/src/editor/domain/effects.ts`:

```ts
import type { FocusScope, NotationLens } from "./actions";

// Added to EditorEffect union:
| { readonly type: "SwitchNotationLens"; readonly lens: NotationLens }
```

### 2.2 Pure Session Reducer (`editorSession.ts` `<= 500` LOC Budget)

`web/src/editor/domain/editorSession.ts` is currently `491` lines (`492` split lines under `domainPurity.test.ts`), leaving `8` lines of headroom under the `500`-line ceiling. Keep net line growth to strictly `+2` lines (`494` split lines total):

- **Default initialization (`0` net lines):** Append `notationLens: "western",` inline inside `EditorSessionFactory.createBooting`.
- **Posture-agnostic switch cases (`+2` net lines):** Add both cases directly inside `applyAction` before `default: return this.handleArrangeAction(...)` so Arrange, Rehearse, and read-only `#s=` links all allow lens switching:

```ts
case "SetNotationLens": return action.lens === next.notationLens ? this.commit(next, effects) : this.commit({ ...next, notationLens: action.lens, errorBanner: null }, [{ type: "SwitchNotationLens", lens: action.lens }]);
case "NotationLensLoadFailed": return this.commit({ ...next, notationLens: "western", errorBanner: action.message }, [{ type: "AnnounceAssertive", message: action.message }]);
```

- **Clearing stale banner on retry:** Switching lenses clears any prior `errorBanner` when the target lens differs from `next.notationLens`. Re-selecting the active lens returns immediately with zero effects and zero state churn.

### 2.3 Studio Home Reset & Manual Snapshot Parity

- **`web/src/editor/domain/studioHomePolicy.ts`:** Inside `StudioHomeResetPlan.toTransition`, set `notationLens: "western"` so every score opened from Studio Home starts cleanly in Western staff.
- **`web/src/editor/domain/__tests__/directionNotesPolicy.test.ts`:** Add `notationLens: "western"` to `makeSnap()` (the sole raw `EditorSnapshot` fixture in the test suite) so TypeScript typecheck stays green.

### 2.4 Pure Domain Transition Matrix (`SD-1`)

| Current Lens | Action | Guard | Resulting State & Effects |
| :--- | :--- | :--- | :--- |
| `"western"` | `SetNotationLens("western")` | Unchanged | No-op; `0` effects emitted |
| `"western"` | `SetNotationLens("notasi-angka")` | Any posture | `notationLens: "notasi-angka"`, `SwitchNotationLens` |
| `"notasi-angka"` | `SetNotationLens("notasi-angka")` | Unchanged | No-op; `0` effects emitted |
| `"notasi-angka"` | `SetNotationLens("western")` | Any posture | `notationLens: "western"`, `SwitchNotationLens` |
| `"notasi-angka"` | `NotationLensLoadFailed(msg)` | Load fault | `notationLens: "western"`, `errorBanner`, `AnnounceAssertive` |
| `"notasi-angka"` | `ReturnToStudioHome` | Reset plan | `notationLens: "western"` plus standard reset effects |

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All asynchronous dynamic imports, DOM rendering, event wiring, and browser verification stay isolated outside `web/src/editor/domain/`.

### 3.1 Single-Flight Lazy Lens Controller (`web/src/editor/adapters/lazyNotationLens.ts`)

Create a focused adapter module (`<= 160` lines, flat guard clauses, every method `<= 35` lines) that imports only `ScoreEngraverPort` from `../domain/ports`. It owns the full async lifecycle (`SD-2`) without importing anything from `web/src/engraver/**`.

**Internal State & Single-Flight Ownership:**

- Fields: `loader`, `state` (`"idle"`, `"loading"`, `"ready"`, `"error"`, `"disposed"`), `readyEngraver`, `inFlight`, `epoch`, and `disposed`.
- `loadAndInit()` owns single-flight instance creation, `await engraver.init()`, partial-instance cleanup on `init()` failure, post-await disposal if `disposed` became true mid-flight, silent caching of `readyEngraver` on success, and `inFlight = null` cleanup in `finally`.
- `activate()` owns per-caller monotonic epoch fencing (`const ticket = ++this.epoch`). Multiple concurrent callers join the same `inFlight` promise, guaranteeing at most `1` loader call and `1` `init()` call, while late disposal still calls `engraver.dispose()` strictly once.

| Controller State | Method / Event | Transition & Outcome |
| :--- | :--- | :--- |
| `"disposed"` | `activate()` | Immediate `{ status: "disposed" }` |
| `"ready"` | `activate()` | Increment `epoch`; immediate `{ status: "ready", engraver }` |
| `"idle"` or `"error"` | `activate()` (no loader) | Set `"error"`; return `{ status: "failed", message }` |
| `"idle"` or `"error"` | `activate()` (loader set) | Set `"loading"`, start `inFlight`; await with `ticket` fence |
| `"loading"` | Concurrent `activate()` | Increment `epoch`, join existing `inFlight` promise |
| `"loading"` | `cancelPending()` | Increment `epoch`; resolve caches silently and returns `"stale"` |
| `"loading"` | Loader or `init()` throws | Dispose partial instance, clear `inFlight`; stale returns `"stale"` |
| Any active state | `dispose()` | Mark `"disposed"`, bump `epoch`, dispose cached or late instance once |

### 3.2 EditorShell & Composition Root (`editorShell.ts`, `main.ts`)

- **`EditorShellDeps` (`web/src/editor/adapters/editorShell.ts`):** Add optional `readonly loadNotasiAngkaEngraver?: NotationLensLoader;`. Instantiate `private readonly lazyNotasiLens = new LazyNotationLensController(deps.loadNotasiAngkaEngraver);` in the constructor.
- **Handling `SwitchNotationLens`:**
  - When `eff.lens === "western"`: call `this.lazyNotasiLens.cancelPending()`, schedule render if `snap.score !== null`, and announce `"Notation lens: Western staff."` politely.
  - When `eff.lens === "notasi-angka"`: invoke `void this.activateNotasiAngkaLens()`. Ignore `"disposed"` or `"stale"` outcomes; dispatch `NotationLensLoadFailed` on `"failed"`; on `"ready"`, verify latest `snap.notationLens === "notasi-angka"` and `snap.score !== null`, then schedule render and announce `"Notation lens: Notasi Angka."` politely.
- **Active engraver & scroll continuity in `executeRender()`:**
  - Resolve `activeEngraver = snap.notationLens === "notasi-angka" ? (this.lazyNotasiLens.getReady() ?? this.deps.engraver) : this.deps.engraver`. This guarantees any pending animation frame firing mid-load renders safely through Western staff without throwing `ErrEngraverNotReady`.
  - Capture `.jiwa-workspace` `scrollTop` and `scrollLeft` before `this.viewport.mountPages(rendered)` and restore both immediately afterward.
  - Preserve existing `setSpotlightStaff(staffN)`, `renderOverlays(...)`, `renderBarReviews(snap)`, and `renderDirectorNotes(snap)` calls so selection boxes, playhead sync, and Spotlight dimming stay seamless without interrupting live audio playback.
- **Reset & teardown hooks:** Call `this.lazyNotasiLens.cancelPending()` inside `ConfirmReturnToStudioHome`, and call `this.lazyNotasiLens.dispose()` inside `EditorShell.dispose()`.
- **Composition root (`web/src/main.ts`):** Inject `loadNotasiAngkaEngraver: () => import("./engraver/notasiAngkaEngraver").then((m) => m.createNotasiAngkaEngraver())` into `new EditorShell({ ... })`. Leave `web/src/engraver/index.ts` and `web/vite.config.ts` untouched.

### 3.3 Zero-Footprint Chrome Views (`chromeHeaderView.ts`, `commandPaletteView.ts`)

- **`ChromeHeaderView` (`web/src/editor/adapters/chromeHeaderView.ts`):**
  - Append two buttons inside the existing `View & History` section of `fileMenuSections`:
    - `"Notation Lens: Notasi Angka"` (`data-testid="lens-notasi-angka-menu-btn"`) dispatching `{ type: "SetNotationLens", lens: "notasi-angka" }`.
    - `"Notation Lens: Western Staff"` (`data-testid="lens-western-menu-btn"`) dispatching `{ type: "SetNotationLens", lens: "western" }`.
  - Because `.jiwa-dropdown-menu` starts hidden (`hidden = true`), default boot exposes `0` visible numbered-notation elements in `.jiwa-header`, keeping exact `6` `.jiwa-header-control` groups, exact `4` `.jiwa-dropdown-section-label` headings, and height `<= 40px`.
  - Clicking either menu button closes `.jiwa-dropdown-menu`, dispatches `SetNotationLens`, and restores canvas focus.
- **`CommandPaletteView` (`web/src/editor/adapters/commandPaletteView.ts`):**
  - Append both items inside `PALETTE_ITEMS` under the existing `"score-file"` category without `arrangeOnly: true` so Arrange, Rehearse, and read-only `#s=` users can search and invoke them.
  - Initialize `private activeLens: NotationLens = "western"` and update it inside `render(snap)` so calling `focus()` before `render(snap)` remains completely safe while keeping exact `6` `.jiwa-palette-group-heading` categories.

### 3.4 Dual-Viewport Playwright E2E Architecture (`web/e2e/notasi-angka-lens.spec.ts`)

- **Separate Desktop (`1440x900`) and Mobile (`390x844`) tests:** Configure viewport size before `page.goto("/?audio=synth")` because `main.ts` reads `window.innerWidth` once at boot.
- **Offline & zero-error hygiene:** Wrap both tests with `attachOfflineGuard(page)` plus an HTTP `>= 400` response listener asserting `0` console errors, `0` uncaught page errors, `0` failed network responses, and `0` blocked external requests.
- **Real user entry & musical assertions:** Click `[data-testid="hero-open-score-btn"]`, verify `[data-testid="score-header-title"]` is `"Ode to Joy"`, assert Western `g.note` count `>= 20` with positive bounding boxes, and assert zero default header footprint (`<= 40px` on desktop, `<= 6` `.jiwa-header-control`, `0` visible `/notasi|angka/i` nodes in `.jiwa-header`).
- **Activation, hit-testing, Spotlight & round-trip:**
  - Desktop activates via `ControlOrMeta+k` Command Palette; Mobile activates via `jiwa ▾` `[data-testid="lens-notasi-angka-menu-btn"]` (since `.jiwa-palette-btn` is hidden on mobile).
  - Verify `svg[data-lens="notasi-angka"]` renders `do = D` and `>= 20` positive-bbox `g.note` elements; on Mobile assert both `documentElement.scrollWidth <= innerWidth + 1` and SVG bounding box width `<= 390`.
  - Click a distinct note in Arrange (verifying `rect.jiwa-selection-rect`, `.jiwa-micro-hud`, and desktop `.jiwa-bar-readout` update), verify `line.jiwa-playhead` during desktop Play, enter Rehearse + Alto Spotlight (`data-spotlight-staff="2"`, non-solo opacity `< 0.5` vs `1`, `verovioRendersOnSpotlight === 0`), then return to `Notation Lens: Western Staff` and confirm Western `g.note >= 20`.

---

## 4. SOLID Interface Contracts & API Schemas

All interfaces satisfy ISP (`<= 4` methods per interface) and DIP (domain owns `ScoreEngraverPort`; adapters own narrow lifecycle/query ports; `web/src/editor/domain/ports.ts` remains untouched at `15` exported interfaces).

### 4.1 Segregated Ports (`web/src/editor/adapters/lazyNotationLens.ts`)

```ts
import type { ScoreEngraverPort } from "../domain/ports";

export type LazyNotationLensState = "idle" | "loading" | "ready" | "error" | "disposed";

export type NotationLensLoadOutcome =
  | { readonly status: "ready"; readonly engraver: ScoreEngraverPort }
  | { readonly status: "stale" }
  | { readonly status: "disposed" }
  | { readonly status: "failed"; readonly message: string };

export type NotationLensLoader = () => Promise<ScoreEngraverPort>;

/** Consumer lifecycle contract for activating, cancelling, and disposing the optional lens (3 methods). */
export interface NotationLensLifecyclePort {
  activate(): Promise<NotationLensLoadOutcome>;
  cancelPending(): void;
  dispose(): void;
}

/** Consumer read-only inspection contract for render-time engraver lookup (3 methods). */
export interface NotationLensQueryPort {
  getState(): LazyNotationLensState;
  getReady(): ScoreEngraverPort | null;
  isLoaded(): boolean;
}
```

### 4.2 Interface Method-Count Audit

| Interface | Location | Methods | SOLID Role |
| :--- | :--- | :---: | :--- |
| **`ScoreEngraverPort`** | `web/src/editor/domain/ports.ts` (untouched) | `3` | Domain-owned engraving contract reused via DIP |
| **`NotationLensLifecyclePort`** | `web/src/editor/adapters/lazyNotationLens.ts` | `3` | Segregated async activation, cancel, and disposal port |
| **`NotationLensQueryPort`** | `web/src/editor/adapters/lazyNotationLens.ts` | `3` | Segregated synchronous render-time state lookup port |

### 4.3 `EditorShellDeps` Extension Schema

```ts
// Added to EditorShellDeps in web/src/editor/adapters/editorShell.ts:
readonly loadNotasiAngkaEngraver?: NotationLensLoader;
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Domain & Adapter Implementation |
| :--- | :--- |
| **II. Dependencies** | Zero new npm or Go dependencies; reuses Epic 1 engraver and Vite ESM |
| **III. Config** | Loader injected via `EditorShellDeps` from `main.ts`; zero hardcoded globals |
| **VI. Stateless Processes** | Pure `EditorSession` transitions depend solely on snapshot plus action |
| **IX. Disposability** | `LazyNotationLensController.dispose()` cancels epochs and disposes late instances once |
| **XI. Logs / Telemetry** | Polite and assertive ARIA announcements plus `window.__jiwaMetrics.verovioRendersOnSpotlight` |
| **XII. Admin / Verification** | Deterministic Vitest, Playwright dual-viewport E2E, `bizwf ontology check`, and frozen oracle |

---

## 6. Domain Design Patterns & Behavioral Richness

Every design pattern below satisfies its `coding-ontology/v1` Pull Precondition; zero anemic `0`-method classes are introduced.

- **Aggregate Root (`EditorSession` in `web/src/editor/domain/editorSession.ts`):** Owns transactional invariants across `notationLens`, `errorBanner`, and emitted `EditorEffect` lists. Enforces posture-agnostic lens switching, strict idempotent no-op deduplication, and atomic load-failure rollback so no adapter can mutate `notationLens` directly.
- **Immutable Value Object & Reset Plan (`StudioHomeResetPlan` in `web/src/editor/domain/studioHomePolicy.ts`):** Encapsulates atomic Studio Home transition state, guaranteeing `notationLens` resets to `"western"` alongside posture, rehearsal, and overlay state in one pure transition.
- **Virtual Proxy / Epoch-Fenced State Machine (`LazyNotationLensController` in `web/src/editor/adapters/lazyNotationLens.ts`):** Defers module import and initialization until first user opt-in while enforcing single-flight concurrency, monotonic epoch preemption, partial-failure cleanup, and idempotent disposal behind segregated `<= 3`-method ports.
- **Value Object (`CommandPaletteFilterModel` in `web/src/editor/adapters/commandPaletteView.ts`):** Continues to group and filter all palette items across `6` immutable category buckets with zero DOM dependencies, keeping both lens actions available regardless of posture or `#s=` read-only locks.
- **Dependency Inversion at Composition Root (`web/src/main.ts` -> `EditorShellDeps`):** Preserves the `web_editor` -> `web_contracts` ontology boundary by injecting `loadNotasiAngkaEngraver` from the application entry point rather than importing `web/src/engraver/notasiAngkaEngraver` inside the editor domain or adapters.
