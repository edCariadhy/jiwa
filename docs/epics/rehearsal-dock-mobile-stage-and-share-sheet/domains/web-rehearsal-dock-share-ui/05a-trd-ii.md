# 05a. TRD II — Domain & Essential Complexity Design (`web-rehearsal-dock-share-ui`)

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Domain:** `web-rehearsal-dock-share-ui` (Wave 2 — executes after Wave 1 `web-rehearsal-share-domain` merges onto `main`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:free-choral-wedge`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `04a-trd-i-c4.md` (`approved_by: goal-charter:free-choral-wedge`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a -> 02b -> 01 -> false`: chromatic dock projection, popover visibility toggles, touch loop steppers, and share link display are stateless projections of Wave 1's `EditorSnapshot` with zero new cross-domain lifecycle or approval state machines)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` imports `web_contracts` only)  
> **Owner:** `tech-lead-domain` (`web-rehearsal-dock-share-ui`)  
> **Downstream Consumers:** `swe-agent` (`web-rehearsal-dock-share-ui`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-5`, `AC-6`, `AC-7`, `AC-8`, `AC-9`, `AC-10` (`M5.1`–`M9.1`)

---

## In Three Sentences

Wave 1 establishes pure loop-wrap repetition tracking, mutually exclusive modeless popovers, collision-free divisi share slugs, and theme-preserving URL assembly, yet the browser UI still tears down dock pills at `60fps`, lacks a touch bar-loop picker and repetition badge, hides the choir stage on `390×844` phones, and fires a one-shot share button with no per-part sheet. Wave 2 upgrades `RehearseDockView` with chromatic voice tinting, in-place `partSig` reconciliation, a clamped Loop Range Stepper, a persistent repetition badge, and a mobile 2D Stage Popover, while adding a modeless `ShareSheetView` (with an Epic 4 `.wav` stem slot) wired through `ChromeHeaderView` and `EditorShell`. Every change stays strictly within Wave 2's adapter, stylesheet, unit test, and `ac29` E2E write scope with zero edits to the domain core, Go engine, playback engine, `ports.ts`, or existing sibling E2E specs.

## At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/editor/adapters/{rehearseDockView,shareSheetView,chromeHeaderView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/{rehearseDock,shareSheetView,chromeViews}.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` |
| **Must Never Touch** | `web/src/editor/domain/**` (`ports.ts` stays at `15` interfaces; `editorSession.ts` stays `<= 480` LOC), `web/src/contracts/**`, `web/src/playback/**`, `web/src/core-client/**`, `pkg/core/**`, `cmd/**`, existing `ac15`–`ac17`/`ac27`–`ac28` specs, `docs/ontology.cue`, `scripts/goal-*.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |
| **Dock & Loop Engine** | `data-active-voice`, WCAG-safe Tenor `#14151A` (Indigo/Pop) vs `#FFFFFF` (Lilac), `partSig` zero-teardown pills/nodes, Loop Stepper (`1..N` bootstrap), dock-level `loop-rep-badge` (`×1`, `×2`, …) |
| **Mobile `390×844` Stage** | `<= 1px` overflow (SATB & SSAATTBB), `.jiwa-mobile-tap` strictly on always-visible dock buttons (`>= 44×44px`), `.jiwa-popover-tap` inside popovers, scoped `.jiwa-rehearse-dock > .jiwa-stage-2d` hide, `mobile-stage-popover` mounted after desktop stage |
| **Choral Share Sheet** | Modeless `.jiwa-app` sibling (`340px` desktop; `left/right: 8px` mobile), `share-copy-full`, `share-copy-part-<slug>`, synchronous `share-last-link` resilient to clipboard errors, hidden Epic 4 `ShareSheetStemExportSlot` |
| **Certification Bar** | Go race + ontology check + typecheck + Vitest + `ac15`/`ac16`/`ac17`/`ac27`/`ac28`/`ac29` offline E2E + `>= 9/11` (`81.82%`) `./scripts/goal-rehearsal-ux-oracle.sh` |

---

## 1. First-Principles Domain Invariants

Before naming DOM elements, CSS selectors, or browser APIs, Wave 2 is governed by four pure presentation laws over Wave 1's `EditorSnapshot`, `PartShareSlugEntry`, and `StudioMood` values:

```text
ProjectDock:       (EditorSnapshot)                              -> RehearseDockViewModel
StepLoopBounds:    (LoopBoundsState, Edge, Delta, MeasureCount)  -> LoopBracket | null
NormalizeStagePos: (PointerXY, StageRect)                        -> StagePosition ([0..1] x [0..1])
ProjectShareSheet: (EditorSnapshot, StemExportSlot | null)       -> ShareSheetViewModel
```

### 1.1 Irreducible Domain Invariants (`RD-1` – `RD-9`)

1. **`RD-1` — Zero Direct AST Mutation & Zero Domain Core Drift (`AGENTS.md` §1.2):**
   - Wave 2 adapters never mutate `ScoreDTO`, never touch `web/src/editor/domain/**` or `web/src/contracts/**`, and never re-implement Wave 1's wrap detection (`RehearsalPolicy`), share slugging (`resolvePartShareSlugs`), or share URL formatting (`buildRehearsalShareUrl`).
   - All user interactions dispatch strictly as typed `EditorAction` values (`ToggleActivePopover`, `CloseActivePopover`, `SetLoopBracket`, `SetStagePosition`, `ShareRehearsalLink`, `RecordShareLink`) through `EditorSession`.
2. **`RD-2` — Chromatic Active Voice & WCAG Tenor Contrast with `0` Verovio Re-Renders (`AC-5`, `M5.2`–`M5.4`):**
   - `.jiwa-rehearse-dock` exposes `data-active-voice` set to the focused part's `role` (`"soprano"`, `"alto"`, `"tenor"`, `"bass"`, etc.) strictly when `mixState.mode === "spotlight" || mixState.mode === "hard-solo"` and `focusedPartId !== null`; otherwise (`"full"` or `"missing-one"`), `data-active-voice` MUST be `"all"` (`M5.2`).
   - CSS binds `--voice-active` from `--v-soprano`, `--v-alto`, `--v-tenor`, and `--v-bass`, and pairs `--voice-active-fg: #14151A` for Tenor in `indigo` (`#E59500`) and `pop` (`#E0A800`), overriding to `--voice-active-fg: #FFFFFF` under `:root[data-theme="lilac"]` (`#9B6BDB`) to guarantee WCAG AA contrast (`M5.3`).
   - Spotlight voice switches trigger strictly `0` Verovio re-renders (`verovioRendersOnSpotlight === 0`).
   - `@media (prefers-reduced-motion: reduce)` disables all dock, voice-pill, stage-node, popover, and Share Sheet transitions/animations (`M5.4`).
3. **`RD-3` — Zero-Teardown `partSig` Reconciliation at `60fps` (`AC-5`, `M5.1`):**
   - `RehearseDockView` rebuilds `.jiwa-rehearse-pills`, inline desktop `.jiwa-stage-2d` nodes, and popover `.jiwa-stage-2d--mobile` nodes **only** when the score's part signature (`partId:shortName:role` joined by `|`) changes.
   - `ShareSheetView` rebuilds per-part `share-copy-part-<slug>` buttons (and Epic 4 `export-stem-part-<slug>` buttons when enabled) **only** when the resolved `PartShareSlugEntry` signature changes.
   - Across `60fps` `PlayheadTick` renders with unchanged `partSig`, zero `replaceChildren()` calls occur on pills, stage nodes, or share buttons; all DOM identity (`===`), ARIA attributes, badges, and bubble positions patch in place (`M5.1`).
4. **`RD-4` — Clamped Touch Loop Stepper, 1-Bar Bootstrap & Persistent Dock Rep Badge (`AC-6`, `M6.1`–`M6.5`):**
   - `[data-testid="loop-popover-trigger"]` (always-visible `.jiwa-mobile-tap`) displays `"Loop: Off"` when `loopBracket === null` or `"Loop <start>..<end>"` when active, and dispatches `{ type: "ToggleActivePopover", popover: "loop-stepper" }`.
   - `[data-testid="loop-rep-badge"]` mounts directly inside `.jiwa-rehearse-dock` (never inside `#jiwa-loop-popover` — `M6.3`), stays hidden when `loopBracket === null`, and displays `×1`, `×2`, … (`×${Math.max(1, snap.loopRepCount)}`) when active so it remains visible during playback after the stepper closes.
   - Inside `#jiwa-loop-popover` (`[data-testid="loop-popover"]`), `[data-testid="loop-start-val"]` and `[data-testid="loop-end-val"]` display **bare 1-based integers** (`"1"`, `"8"`, never `"Bar 1"` — `M6.4`), bootstrapping to `1` and `N` (`measureMap.length`) when `loopBracket === null`.
   - While `loopBracket === null` (and `N >= 1`), all four stepper buttons (`loop-start-dec/inc`, `loop-end-dec/inc`) remain **enabled** so even a 1-bar score can activate `1..1` from Off (`M6.1`); `[data-testid="loop-clear-btn"]` is disabled when `loopBracket === null` and dispatches `{ type: "SetLoopBracket", loop: null }` when active.
   - Once `loopBracket !== null`, every step clamps strictly to `1 <= start <= end <= N` (`M6.2`) and disables limit buttons (`start <= 1`, `start >= end`, `end <= start`, `end >= N`).
5. **`RD-5` — Mobile `390×844` Zero-Overflow, `.jiwa-mobile-tap` Purity & `ac15` Stage DOM Order (`AC-7`, `M7.1`–`M7.4`):**
   - At `390×844` in Rehearse mode (both 4-part SATB and 8-part SSAATTBB), `document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1` and `.jiwa-rehearse-dock` has zero horizontal overflow; `.jiwa-workspace` reserves `180px` bottom padding on `<= 767px`.
   - `.jiwa-mobile-tap` is reserved **exclusively** for always-visible mobile dock buttons (`All`, voice pills, `M` buttons, `loop-popover-trigger`, `75%`/`90%`/`100%`, `+5%/loop`, `mobile-stage-toggle`), guaranteeing `ac17`'s non-`:visible` selector `.jiwa-rehearse-dock .jiwa-mobile-tap` sees every matched button visible and `>= 44×44px` (`M7.1`).
   - Buttons inside collapsible popovers (`loop-start-dec/inc`, `loop-end-dec/inc`, `loop-clear-btn`, optional popover close button) use `.jiwa-popover-tap` (`min-width: 44px; min-height: 44px` on `<= 767px`, compact on desktop) and MUST NEVER carry `.jiwa-mobile-tap`.
   - The mobile hide rule is strictly scoped to `.jiwa-rehearse-dock > .jiwa-stage-2d { display: none; }` so the stage inside `[data-testid="mobile-stage-popover"]` stays visible (`M7.2`).
   - `[data-testid="mobile-stage-popover"]` MUST be appended in `.jiwa-rehearse-dock` **after** the inline desktop `.jiwa-stage-2d` so desktop `.first()` / `querySelector(".jiwa-stage-2d")` and `.jiwa-stage-node` calls in `ac15` and `rehearseDock.test.ts` always target the visible inline desktop stage (`M7.3`).
   - `.jiwa-rehearse-dock` MUST NEVER set `overflow: hidden` so anchored popovers (`bottom: calc(100% + 8px)`) are never clipped (`M7.4`), and drags inside `mobile-stage-popover` normalize coordinates against the mobile stage's own `getBoundingClientRect()` with `touch-action: none`.
6. **`RD-6` — Modeless Choral Share Sheet, Header Preservation & Epic 4 `.wav` Slot (`AC-8`, `M8.1`–`M8.4`):**
   - `ChromeHeaderView` keeps `[data-control-group="share"]` at strictly `1` `<button>` (`data-testid="share-trigger"`, text `"Share"`, `aria-controls="jiwa-share-sheet"`, `aria-expanded` & `aria-pressed` synced to `snap.activePopover === "share-sheet"`), preserving `.jiwa-header <= 40px`, `<= 6` control groups, and zero `"Share #s="` copy.
   - `ShareSheetView` (`#jiwa-share-sheet`, `[data-testid="share-sheet"]`, `role="region"`) mounts directly inside `.jiwa-app` after `TimbrePanelView` — never inside `.jiwa-header` (`overflow-x: auto` on mobile clips positioned descendants — `M8.2`).
   - `ShareSheetView` renders `[data-testid="share-close-btn"]`, `[data-testid="share-copy-full"]`, per-part `[data-testid="share-copy-part-<slug>"]` buttons from Wave 1's `resolvePartShareSlugs(score)` (guaranteeing `share-copy-part-alto` on SATB and `share-copy-part-t2` on SSAATTBB — `M8.3`), and single-line ellipsized `[data-testid="share-last-link"]` (`data-url` + text).
   - `[data-testid="share-audio-slot"]` renders at the bottom of `ShareSheetView`, stays strictly hidden with `0` export buttons when `stemExportSlot` is absent or `enabled === false` (`M8.4`), and renders `export-stem-full`, `export-stem-part-<slug>`, and `stem-export-status` when Epic 4 enables the typed `ShareSheetStemExportSlot`.
7. **`RD-7` — Synchronous Link Recording & Clipboard Failure Resilience (`AC-8`, `M8.1`):**
   - In `EditorShell`, handling `EncodeAndCopyRehearsalLink` encodes `eff.params`, constructs the theme-preserving URL via Wave 1's `buildRehearsalShareUrl(baseOriginPath, enc.hash, this.studioMood.current())`, and dispatches `{ type: "RecordShareLink", url, label }` **synchronously** before invoking `void this.deps.files.copyToClipboard(url).catch(() => false)`.
   - Even if `navigator.clipboard.writeText` rejects in headless/restricted contexts, `[data-testid="share-last-link"]` updates synchronously with zero console or page errors (`M8.1`), while `ErrPayloadTooLarge` preserves the exact `.jiwa.json` download fallback (`editorShell.test.ts`).
8. **`RD-8` — Modeless `Escape` Dismissal Without Stopping Playback (`AC-6`, `AC-7`, `AC-8`, `M6.5`):**
   - Local `keydown` listeners on `#jiwa-loop-popover`, `[data-testid="mobile-stage-popover"]`, and `#jiwa-share-sheet` intercept `Escape` with `ev.preventDefault(); ev.stopPropagation();` and dispatch `{ type: "CloseActivePopover" }`.
   - `EditorShell.handleKeyDown` checks `ev.key === "Escape" && snap.focusScope === "Canvas" && !snap.shortcutModalOpen && snap.activePopover !== "none"` **before** calling `KeyIntentPolicy.resolve`, calling `ev.preventDefault()` and dispatching `{ type: "CloseActivePopover" }` so `Escape` dismisses any open popover without dispatching `StopRequested` (`M6.5`) and without modifying `keyIntentPolicy.ts`.
9. **`RD-9` — Zero-Regression Certification & `>= 9/11` Goal Oracle Gate (`AC-9`, `AC-10`, `M9.1`):**
   - Zero edits or weakened assertions in `ac15`, `ac16`, `ac17`, `ac27`, `ac28`, or existing `editorShell.test.ts` cases (`M9.1`).
   - New `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`, all sibling E2E specs, Go race tests, ontology check, Vitest, and `./scripts/goal-rehearsal-ux-oracle.sh` (`>= 9/11`, `81.82%`) pass offline with zero errors.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. All popover mutual exclusion (`activePopover`), `loopRepCount` transitions, and `lastShareLink` state live inside Wave 1's pure `RehearsalPolicy` on `EditorSession`; Wave 2 only projects `EditorSnapshot` into DOM controls and dispatches typed `EditorAction` commands.

---

## 2. Essential Complexity (Pure Domain Core)

Wave 2 never modifies `web/src/editor/domain/**` or `web/src/contracts/**`. It consumes Wave 1's pure exports strictly through their public contracts and isolates Wave 2's own pure presentation projection and clamping math inside two zero-DOM Value Objects co-located with its adapters (mirroring `TimbrePanelViewModel` in `timbrePanelView.ts`):

```text
Read-Only Wave 1 Pure Core (web/src/contracts/ & web/src/editor/domain/):
  domain/actions.ts         # ActiveEditorPopover, RecordedShareLink, EditorSnapshot (loopRepCount, activePopover, lastShareLink), ToggleActivePopover, CloseActivePopover, RecordShareLink, ShareRehearsalLink
  domain/effects.ts         # EncodeAndCopyRehearsalLink (params, label?)
  domain/rehearsalState.ts  # PartShareSlugEntry, resolvePartShareSlugs, resolvePartShareSlug, buildRehearsalShareUrl, RehearsalState.toRehearsalLinkParams
  domain/rehearsalPolicy.ts # RehearsalPolicy (loop wrap rep tracking, popover mutual exclusion, load/preset reset)
  domain/ports.ts           # 15 frozen interfaces (0 edits)
  domain/editorSession.ts   # Aggregate Root (<= 480 LOC, 0 edits in Wave 2)

Wave 2 Adapter-Scoped Pure Presentation Models (web/src/editor/adapters/):
  rehearseDockView.ts       # RehearseDockViewModel (immutable Value Object) + normalizeStagePointer (pure coordinate clamping)
  shareSheetView.ts         # ShareSheetViewModel (immutable Value Object projecting snapshot + optional Epic 4 slot)
```

### 2.1 `RehearseDockViewModel` & `normalizeStagePointer` (`rehearseDockView.ts`)

Pure, zero-DOM Value Object projecting `EditorSnapshot` into deterministic dock, chromatic accent, loop stepper, and popover state:

- **Immutable State Fields:**
  - `visible: boolean` (`snap.posture === "rehearse" && snap.score !== null`)
  - `activeVoice: string` (focused part's `role` when `mixState.mode === "spotlight" || mixState.mode === "hard-solo"`, else `"all"`)
  - `parts: readonly PartDTO[]`, `measureCount: number`
  - `loopActive: boolean`, `startBar: number`, `endBar: number` (1-based: `1..N` when `loopBracket === null`, else `startMeasureIndex + 1..endMeasureIndex + 1`)
  - `loopTriggerText: string` (`loopActive ? "Loop ${startBar}..${endBar}" : "Loop: Off"`)
  - `repBadgeText: string` (`×${Math.max(1, snap.loopRepCount)}`)
  - `loopPopoverOpen: boolean` (`snap.activePopover === "loop-stepper"`)
  - `mobileStageOpen: boolean` (`snap.activePopover === "mobile-stage"`)
- **Behavioral Methods:**
  - `static fromSnapshot(snap: EditorSnapshot): RehearseDockViewModel`
  - `partSignature(): string` — returns `this.parts.map((p) => `${p.partId}:${p.shortName}:${p.role}`).join("|")` for zero-teardown DOM reconciliation.
  - `stepLoopBounds(edge: "start" | "end", delta: -1 | 1): LoopBracket | null` — returns `null` when `measureCount === 0`; otherwise computes clamped 1-based `[nextStart, nextEnd]` (`1 <= nextStart <= nextEnd <= measureCount`) from current `(startBar, endBar)` and converts to 0-indexed `{ startMeasureIndex: nextStart - 1, endMeasureIndex: nextEnd - 1 }`. On a 1-bar score (`measureCount === 1`) when `loopActive === false`, any click clamps to `{ startMeasureIndex: 0, endMeasureIndex: 0 }`, activating `1..1` cleanly (`M6.1`, `M6.2`).
  - `boundButtonState(): LoopStepperButtonState` — returns `{ startDecDisabled, startIncDisabled, endDecDisabled, endIncDisabled, clearDisabled }`. When `measureCount === 0`, all are `true`. When `!loopActive`, all four bound buttons are `false` (enabled) and `clearDisabled` is `true`. When `loopActive`, disables only at active range limits (`startBar <= 1`, `startBar >= endBar`, `endBar <= startBar`, `endBar >= measureCount`) and sets `clearDisabled = false`.
- **Pure Coordinate Helper (`normalizeStagePointer`):**
  - `normalizeStagePointer(clientX: number, clientY: number, rect: StageRectLike): StagePosition` — clamps `(clientX - rect.left) / (rect.width || 140)` and `(clientY - rect.top) / (rect.height || 80)` into `[0, 1]`, shared by both inline desktop stage and mobile stage popover drags.

### 2.2 `ShareSheetViewModel` (`shareSheetView.ts`)

Pure, zero-DOM Value Object projecting `EditorSnapshot` and optional `ShareSheetStemExportSlot | null`:

- **Immutable State Fields:**
  - `visible: boolean` (`snap.activePopover === "share-sheet" && snap.score !== null`)
  - `partSlugs: readonly PartShareSlugEntry[]` (strictly delegated to Wave 1's `resolvePartShareSlugs(snap.score)`)
  - `lastLink: RecordedShareLink | null` (`snap.lastShareLink`)
  - `audioSlot: ShareSheetStemExportSlot | null`
- **Behavioral Methods:**
  - `static fromSnapshot(snap: EditorSnapshot, audioSlot?: ShareSheetStemExportSlot | null): ShareSheetViewModel`
  - `partSignature(): string` — returns `this.partSlugs.map((e) => `${e.partId}:${e.slug}:${e.label}`).join("|")` for zero-teardown per-part share & stem-slot reconciliation.
  - `isAudioSlotVisible(): boolean` — returns `this.audioSlot !== null && this.audioSlot.enabled`.
  - `isAudioBusy(): boolean` — returns `this.audioSlot !== null && this.audioSlot.busyTarget !== null`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Chromatic Zero-Teardown `RehearseDockView` (`web/src/editor/adapters/rehearseDockView.ts`)

- **DOM Structure & Strict `ac15` / `ac17` Child Order:**
  1. `this.pillsRow` (`.jiwa-rehearse-pills`): `allBtn` (`.jiwa-btn.jiwa-mobile-tap`) + per-part `pill` (`.jiwa-btn.jiwa-mobile-tap.jiwa-voice-pill`, `data-part-id`, `data-voice-role`) & `muteBtn` (`.jiwa-btn.jiwa-mobile-tap`, `aria-label="Mute <name>"`).
  2. `this.loopGroup` (`.jiwa-rehearse-loop`):
     - `this.loopBtn` (`data-testid="loop-popover-trigger"`, `.jiwa-btn.jiwa-mobile-tap`, `aria-controls="jiwa-loop-popover"`, `aria-expanded`, `aria-pressed`) dispatching `{ type: "ToggleActivePopover", popover: "loop-stepper" }`.
     - `this.loopRepBadge` (`<span>`, `data-testid="loop-rep-badge"`, `.jiwa-loop-rep-badge`, `aria-live="polite"`, `hidden` when loop is off) mounted directly on the dock so it remains visible during playback after `#jiwa-loop-popover` closes (`M6.3`).
  3. `this.tempoRow` (`.jiwa-rehearse-tempo` — replaces inline nowrap styles): `75%`, `90%`, `100%`, `+5%/loop` (all `.jiwa-btn.jiwa-mobile-tap`), and `this.rateBadge` (`.jiwa-rate-badge`).
  4. `this.mobileStageToggle` (`data-testid="mobile-stage-toggle"`, `.jiwa-btn.jiwa-mobile-tap.jiwa-mobile-stage-toggle`, text `"Stage"`, `aria-controls="jiwa-mobile-stage-popover"`, `aria-expanded`, `aria-pressed`) — CSS hides it at `>= 768px` and displays it at `<= 767px`, dispatching `{ type: "ToggleActivePopover", popover: "mobile-stage" }`.
  5. `this.stageEl` (`.jiwa-stage-2d` — inline desktop `140×80px` stage) mounted **strictly before** `this.mobileStagePopover` (`M7.3`).
  6. `this.loopPopover` (`#jiwa-loop-popover`, `data-testid="loop-popover"`, `.jiwa-loop-popover`, `role="region"`, `aria-label="Loop Range"`, `tabindex="-1"`, `hidden`) — direct child of `.jiwa-rehearse-dock`:
     - Start bar row: `loop-start-dec` (`−`), `loop-start-val` (bare integer string), `loop-start-inc` (`+`).
     - End bar row: `loop-end-dec` (`−`), `loop-end-val` (bare integer string), `loop-end-inc` (`+`).
     - Footer row: `loop-clear-btn` (`"Clear Loop"`).
     - All buttons inside `#jiwa-loop-popover` carry `.jiwa-btn.jiwa-popover-tap` (NEVER `.jiwa-mobile-tap` — `M7.1`).
     - Local `Escape` `keydown` listener calls `ev.preventDefault(); ev.stopPropagation();` and dispatches `{ type: "CloseActivePopover" }` (`M6.5`).
  7. `this.mobileStagePopover` (`#jiwa-mobile-stage-popover`, `data-testid="mobile-stage-popover"`, `.jiwa-mobile-stage-popover`, `role="region"`, `aria-label="2D Choir Stage"`, `tabindex="-1"`, `hidden`) — mounted **after** `this.stageEl` (`M7.3`):
     - Header with title `"Choir Stage"` and `.jiwa-btn.jiwa-popover-tap` close button (`aria-label="Close Stage"`).
     - `this.mobileStageEl` (`.jiwa-stage-2d.jiwa-stage-2d--mobile`) holding synced draggable `.jiwa-stage-node` bubbles.
     - Local `Escape` `keydown` listener dispatches `{ type: "CloseActivePopover" }`.
- **In-Place Reconciliation (`partSig`):**
  - Store `lastPartSig`, `allBtn`, `partControls: Map<string, { pill: HTMLButtonElement; muteBtn: HTMLButtonElement }>`, `desktopStageNodes: Map<string, HTMLDivElement>`, and `mobileStageNodes: Map<string, HTMLDivElement>`.
  - Rebuild pills and stage node sets ONLY when `vm.partSignature() !== this.lastPartSig`.
  - On every `render(snap)`, patch `this.root.dataset.activeVoice`, `aria-pressed`, `.is-active`, `loopBtn`, `loopRepBadge`, stepper values/disabled flags, tempo buttons, popover `.hidden` flags, and `left`/`top` percentages on both desktop and mobile stage nodes in place with zero `replaceChildren()`.
- **Dual-Stage Pointer Drag Isolation:**
  - Track `draggingTarget: { partId: string; stageEl: HTMLDivElement } | null`.
  - Attach `pointermove`, `pointerup`, and `pointercancel` handlers to both `this.stageEl` and `this.mobileStageEl` using the active `draggingTarget.stageEl.getBoundingClientRect()` via `normalizeStagePointer(...)`.
  - On `pointerdown` of any `.jiwa-stage-node`, call `ev.preventDefault()`, optionally call `stageEl.setPointerCapture?.(ev.pointerId)` (guarded for jsdom), and emit `{ type: "SetStagePosition", partId, position }`.

### 3.2 Modeless `ShareSheetView` & Epic 4 Slot (`web/src/editor/adapters/shareSheetView.ts`)

- **DOM Structure & `.jiwa-app` Mounting:**
  - Root: `<aside id="jiwa-share-sheet" class="jiwa-share-sheet" data-testid="share-sheet" role="region" aria-label="Share Rehearsal Links" tabindex="-1" hidden>`.
  - Mounted directly inside `.jiwa-app` after `this.timbrePanel.root` (never inside `.jiwa-header` — `M8.2`).
  - Local `Escape` `keydown` listener intercepts `Escape` (`ev.preventDefault(); ev.stopPropagation()`) and dispatches `{ type: "CloseActivePopover" }`.
  - Sections:
    1. Header: `"Share Rehearsal Links"` heading + `<button data-testid="share-close-btn" class="jiwa-btn jiwa-popover-tap" aria-label="Close Share Sheet">×</button>`.
    2. Full Mix action: `<button data-testid="share-copy-full" class="jiwa-btn jiwa-share-full-btn">Copy Full Mix Link</button>` dispatching `{ type: "ShareRehearsalLink", focusPartId: null, label: "Full Mix link" }`.
    3. Per-Part grid (`.jiwa-share-parts`): reconciled in place via `vm.partSignature()`. Each button renders `data-testid="share-copy-part-${entry.slug}"`, `data-part-id="${entry.partId}"`, text `entry.label`, and dispatches `{ type: "ShareRehearsalLink", focusPartId: entry.partId, label: `${entry.label} link` }`.
    4. Synchronous link readout: `<div class="jiwa-share-last-link" data-testid="share-last-link" role="status" aria-live="polite" hidden>`. Populated immediately from `vm.lastLink` with `dataset.url = vm.lastLink.url`, `title = vm.lastLink.url`, and single-line ellipsized text `vm.lastLink.url`.
    5. Epic 4 Audio Extension Slot: `<div class="jiwa-share-audio-slot" data-testid="share-audio-slot" hidden>`. Stays hidden with zero children when `!vm.isAudioSlotVisible()` (`M8.4`). When enabled by Epic 4, renders `"Offline Audio Stems (.wav)"` heading, `export-stem-full` button, reconciled per-part `export-stem-part-${entry.slug}` buttons, and `stem-export-status` live region, disabling export triggers while `slot.busyTarget !== null`.

### 3.3 `ChromeHeaderView` & `EditorShell` Wiring (`chromeHeaderView.ts`, `editorShell.ts`)

- **`ChromeHeaderView` (`web/src/editor/adapters/chromeHeaderView.ts`):**
  - Change `shareBtn` click handler from `{ type: "ShareRehearsalLink" }` to `{ type: "ToggleActivePopover", popover: "share-sheet" }` (mirroring `timbreBtn`, keeping `[data-control-group="share"]` at strictly `1` button with `data-testid="share-trigger"` and text `"Share"`).
  - Add `aria-controls="jiwa-share-sheet"`, `aria-expanded`, and `aria-pressed` on `shareBtn`; in `render(snap)`, sync `aria-expanded`, `aria-pressed`, and `.is-active` to `snap.activePopover === "share-sheet"`.
- **`EditorShell` (`web/src/editor/adapters/editorShell.ts`):**
  - Instantiate `this.shareSheet = new ShareSheetView({ dispatch })` in `mount()`, append `this.shareSheet.root` inside `.jiwa-app` immediately after `this.timbrePanel.root`, and call `this.shareSheet.render(snap)` in `renderViews(snap)`.
  - Update `EncodeAndCopyRehearsalLink` effect handler:
    - Call `const enc = this.deps.coreInterop.encodeRehearsalLink(eff.params);`
    - When `enc.ok`: compute `baseOriginPath` (`typeof window !== "undefined" && window.location.origin && window.location.origin !== "null" ? `${window.location.origin}${window.location.pathname}` : ""`), format `url = buildRehearsalShareUrl(baseOriginPath, enc.hash, this.studioMood.current())`, dispatch `{ type: "RecordShareLink", url, label: eff.label ?? "Rehearsal link" }` **synchronously**, invoke `void this.deps.files.copyToClipboard(url).catch(() => false)`, and announce `${eff.label ?? "Rehearsal link"} copied.` politely.
    - When `!enc.ok && enc.error.code === "ErrPayloadTooLarge"`: keep the exact `.jiwa.json` download and polite announcement (`editorShell.test.ts`).
  - Update `handleKeyDown(ev)`: after the text-input and `NativeControlKeyGuard` guards, if `ev.key === "Escape" && snap.focusScope === "Canvas" && !snap.shortcutModalOpen && snap.activePopover !== "none"`, call `ev.preventDefault()`, dispatch `{ type: "CloseActivePopover" }`, and return before invoking `KeyIntentPolicy.resolve`.

### 3.4 Chromatic, Popover & Mobile `390×844` Responsive Styles (`web/src/styles/editor.css`)

- **Chromatic Dock Variables & Contrast:**
  - `.jiwa-rehearse-dock`: default `--voice-active: var(--accent-primary); --voice-active-fg: #FFFFFF;`, NO `overflow: hidden` (`M7.4`).
  - `.jiwa-rehearse-dock[data-active-voice="soprano"]`: `--voice-active: var(--v-soprano); --voice-active-fg: #FFFFFF;`
  - `.jiwa-rehearse-dock[data-active-voice="alto"]`: `--voice-active: var(--v-alto); --voice-active-fg: #FFFFFF;`
  - `.jiwa-rehearse-dock[data-active-voice="tenor"]`: `--voice-active: var(--v-tenor); --voice-active-fg: #14151A;`
  - `:root[data-theme="lilac"] .jiwa-rehearse-dock[data-active-voice="tenor"]`: `--voice-active-fg: #FFFFFF;` (`M5.3`)
  - `.jiwa-rehearse-dock[data-active-voice="bass"]`: `--voice-active: var(--v-bass); --voice-active-fg: #FFFFFF;`
  - `.jiwa-rehearse-dock[data-active-voice]:not([data-active-voice="all"])`: subtle chromatic border/accent tint (`border-color: var(--voice-active); box-shadow: 0 8px 28px rgba(22, 23, 72, 0.16), 0 0 0 1px var(--voice-active);`).
  - `.jiwa-voice-pill`: spring transition (`transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 140ms ease, color 140ms ease;`). Active `.jiwa-voice-pill[aria-pressed="true"]`: `background: var(--voice-active); color: var(--voice-active-fg); border-color: var(--voice-active); transform: scale(1.04);`.
- **Loop Group, Rep Badge, Tempo Row & Popovers:**
  - `.jiwa-rehearse-loop` & `.jiwa-rehearse-tempo`: wrapping flex rows (`display: flex; flex-wrap: wrap; align-items: center; gap: 4px; max-width: 100%;`).
  - `.jiwa-loop-rep-badge`: compact high-contrast pill (`font-family: var(--font-mono); font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--bg-hud); border: 1px solid var(--border-subtle); color: var(--ink-primary);`).
  - `.jiwa-mobile-stage-toggle`: `display: none;` by default on desktop (`>= 768px`).
  - `.jiwa-loop-popover` & `.jiwa-mobile-stage-popover`: `position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); background: var(--bg-canvas); border: 1px solid var(--border-subtle); border-radius: 10px; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.18); padding: 10px 12px; z-index: 34;`.
  - `.jiwa-stage-2d--mobile`: `width: 100%; max-width: 280px; height: 140px; margin: 0 auto; touch-action: none;`.
- **Share Sheet:**
  - `.jiwa-share-sheet`: `position: fixed; top: calc(var(--header-height) + 8px); right: 12px; width: 340px; max-width: calc(100vw - 24px); max-height: calc(100vh - var(--header-height) - 24px); overflow-y: auto; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: 10px; box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16); padding: 12px; display: flex; flex-direction: column; gap: 10px; z-index: 33;`.
  - `.jiwa-share-last-link`: `font-family: var(--font-mono); font-size: 11px; padding: 6px 8px; border-radius: 6px; background: var(--bg-canvas); border: 1px solid var(--border-subtle); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;`.
- **Mobile `@media (max-width: 767px)` Guardrails:**
  - `.jiwa-workspace { padding-bottom: 180px; }`
  - `.jiwa-rehearse-pills { max-width: 100%; justify-content: center; }`
  - `.jiwa-mobile-stage-toggle { display: inline-flex; align-items: center; justify-content: center; }`
  - Replace bare `.jiwa-stage-2d { display: none; }` with `.jiwa-rehearse-dock > .jiwa-stage-2d { display: none; }` (`M7.2`).
  - `.jiwa-popover-tap { min-width: 44px; min-height: 44px; }`
  - `.jiwa-loop-popover, .jiwa-mobile-stage-popover { left: 0; right: 0; transform: none; max-width: 100%; }`
  - `.jiwa-share-sheet { left: 8px; right: 8px; width: auto; max-width: none; }`
- **Reduced Motion (`@media (prefers-reduced-motion: reduce)`):**
  - Add `.jiwa-rehearse-dock`, `.jiwa-voice-pill`, `.jiwa-stage-node`, `.jiwa-loop-popover`, `.jiwa-mobile-stage-popover`, `.jiwa-share-sheet` with `animation: none !important; transition: none !important;` (`M5.4`).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Contracts (ISP `<= 4` Methods; Zero Edits to `ports.ts`)

`web/src/editor/domain/ports.ts` remains **strictly untouched** at `15` exported interfaces (`valueObjects.test.ts` verified). All Wave 2 interfaces are adapter-local and stay well within `<= 4` methods:

| Contract | Location | Methods / Shape | ISP Budget |
| :--- | :--- | :--- | :---: |
| `RehearseDockCallbacks` | `web/src/editor/adapters/rehearseDockView.ts` | `2` (`dispatch`, optional `onUnlockAudio`) | `2 / 4` |
| `ShareSheetCallbacks` | `web/src/editor/adapters/shareSheetView.ts` | `2` (`dispatch`, optional `stemExportSlot`) | `2 / 4` |
| `ShareSheetStemExportSlot` | `web/src/editor/adapters/shareSheetView.ts` | `2` callbacks (`onExportFull`, `onExportPart`) + `3` readonly state props (`enabled`, `busyTarget`, `statusText`) | `2 / 4` |
| `ChromeHeaderCallbacks` | `web/src/editor/adapters/chromeHeaderView.ts` | `3` (`dispatch`, `focusCanvas`, optional `onSelectMood` + `initialMood`) | `3 / 4` |
| `BrowserFilePort` / `ScoreInteropPort` *(frozen)* | `web/src/editor/domain/ports.ts` | Reused untouched (`copyToClipboard`, `downloadTextFile`, `encodeRehearsalLink`) | `4 / 4` |

### 4.2 Frozen `data-testid` & Selector Matrix

| Selector / `data-testid` | Owner View | Frozen Contract & Regression Guard |
| :--- | :--- | :--- |
| `.jiwa-rehearse-dock[data-active-voice]` | `RehearseDockView` | `"all"` in Full Mix / Missing-One; part `role` in Spotlight / Hard Solo (`0` Verovio renders) |
| `[data-testid="loop-popover-trigger"]` | `RehearseDockView` | Always-visible `.jiwa-mobile-tap`; `"Loop: Off"` or `"Loop <start>..<end>"` |
| `[data-testid="loop-popover"]` (`#jiwa-loop-popover`) | `RehearseDockView` | Dock child panel; Escape closes without stopping audio |
| `[data-testid="loop-start-dec\|inc"]`, `[data-testid="loop-end-dec\|inc"]` | `RehearseDockView` | `.jiwa-popover-tap` (NOT `.jiwa-mobile-tap`); clamped `1 <= start <= end <= N` |
| `[data-testid="loop-start-val\|end-val"]` | `RehearseDockView` | Bare 1-based integer string (`"1"`, `"8"`) |
| `[data-testid="loop-clear-btn"]` | `RehearseDockView` | `.jiwa-popover-tap`; disabled when loop off; dispatches `SetLoopBracket(null)` |
| `[data-testid="loop-rep-badge"]` | `RehearseDockView` | Dock child (visible when popover closed); hidden when off; `×1`, `×2`, … |
| `[data-testid="mobile-stage-toggle"]` | `RehearseDockView` | Always-visible `.jiwa-mobile-tap` on `<= 767px`; hidden on desktop |
| `[data-testid="mobile-stage-popover"]` | `RehearseDockView` | Mounted **after** inline desktop `.jiwa-stage-2d` (`ac15` safe); holds draggable `.jiwa-stage-node` |
| `[data-testid="share-trigger"]` | `ChromeHeaderView` | Sole button in `[data-control-group="share"]`; `"Share"`; `aria-expanded` synced |
| `[data-testid="share-sheet"]` (`#jiwa-share-sheet`) | `ShareSheetView` | Direct sibling inside `.jiwa-app`; opens in Arrange & Rehearse; modeless |
| `[data-testid="share-close-btn"]` | `ShareSheetView` | Closes `share-sheet` cleanly without trapping canvas focus |
| `[data-testid="share-copy-full"]` | `ShareSheetView` | Encodes full-mix link (`focusPartId: null`) |
| `[data-testid="share-copy-part-<slug>"]` | `ShareSheetView` | Collision-free per-part link (`alto` on SATB; `t2` on SSAATTBB) |
| `[data-testid="share-last-link"]` | `ShareSheetView` | Synchronously exposes full URL in `data-url` + single-line ellipsized text |
| `[data-testid="share-audio-slot"]` | `ShareSheetView` | Hidden Epic 4 container (`0` buttons until `stemExportSlot.enabled === true`) |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-rehearsal-dock-share-ui` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm or Go dependencies; vanilla TypeScript adapters + CSS custom properties |
| **III. Config & IV. Backing Services** | Zero external network requests, servers, or secrets; `navigator.clipboard` and `window.location` isolated in `EditorShell` / `BrowserFilePort` with resilient `.catch(() => false)` fallback |
| **V. Build, Release, Run** | Existing Vite bundle and `?v=<sha256>` WASM cache-busting untouched; production `vite build` output certified offline |
| **VI. Stateless Pure Logic** | `RehearseDockViewModel`, `normalizeStagePointer`, and `ShareSheetViewModel` are pure deterministic projections with zero DOM or browser global coupling |
| **IX. Disposability** | Zero unmanaged timers or global listeners introduced; popover listeners live on owned DOM nodes disposed with the view tree |
| **X. Dev/Prod Parity** | `ac29-rehearsal-dock-mobile-stage-share.spec.ts` and `./scripts/goal-rehearsal-ux-oracle.sh` verify identical offline `1440×900` and `390×844` flows |
| **XI. Diagnostics & 12-Factor Agent** | Stable `data-testid`, `data-active-voice`, `data-url`, synchronous readout, and `window.__jiwaMetrics.verovioRendersOnSpotlight === 0` |

---

## 6. Domain Design Patterns & Behavioral Richness

Wave 2 pairs cohesive, zero-DOM presentation Value Objects with thin DOM adapters and strictly delegates core rehearsal/link semantics to Wave 1 (zero anemic `0`-method structs or DOM god-functions):

- **Immutable Presentation Value Objects (`RehearseDockViewModel`, `ShareSheetViewModel`):** Encapsulate snapshot projection, part-signature change detection (`partSignature()`), clamped loop bound stepping (`stepLoopBounds`), bound-button enablement rules (`boundButtonState`), and Epic 4 slot visibility (`isAudioSlotVisible()`, `isAudioBusy()`), keeping adapter `render()` methods flat (`<= 3` nesting depth) and directly unit-testable.
- **Pure Geometry Helper (`normalizeStagePointer`):** Centralizes clamped `[0..1] × [0..1]` pointer normalization across both desktop inline `.jiwa-stage-2d` and mobile popover `.jiwa-stage-2d--mobile`, eliminating duplicated rect math and preventing hidden-element `0×0` rect bugs.
- **Reconciling Adapter Views (`RehearseDockView`, `ShareSheetView`, `ChromeHeaderView`):** Own DOM construction, `partSig`-gated element pooling (zero `replaceChildren()` on `60fps` ticks), ARIA state sync, and local `Escape` containment behind narrow callback interfaces (`<= 3` methods).
- **Extension Slot Strategy (`ShareSheetStemExportSlot`):** Provides a typed, hidden-by-default composition hook on `ShareSheetView` so Vertical Epic 4 mounts `.wav` stem export controls (`export-stem-full`, `export-stem-part-<slug>`, `stem-export-status`) without refactoring `ShareSheetView` or violating Open/Closed.
- **Facade / Coordinator (`EditorShell`):** Connects Wave 1's `EditorSession` (Aggregate Root), `buildRehearsalShareUrl`, and `StudioMoodController` to `ShareSheetView`, `RehearseDockView`, `ChromeHeaderView`, and `BrowserFilePort`, guaranteeing synchronous `RecordShareLink` updates, `.jiwa.json` fallback compatibility, and modeless window `Escape` dismissal.
