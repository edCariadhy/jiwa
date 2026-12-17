# 05a. TRD II — Domain & Essential Complexity Design (`editor-ui`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `editor-ui`  
> **Upstream Gates:** `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` intentionally omitted), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `AGENTS.md`  
> **Owner:** `tech-lead-domain` (`editor-ui`)  
> **Exclusive Write Scope:** `web/src/contracts/**` (frozen contract bootstrap), `web/src/editor/**`, `web/src/styles/**`, `web/src/main.ts`, `web/index.html`, `web/vite.config.ts`, `web/package.json`, `web/tsconfig.json`, `web/playwright.config.ts`, `web/e2e/**`  
> **State Diagram:** `state_diagram_needed: true` (paired `../../diagrams/05a-editor-ui-state.excalidraw[.svg]`)

---

## 1. First-Principles Domain Invariants

The `editor-ui` domain owns the **interactive session state machine**, **keyboard intent resolution**, **spatial hit-testing and unified-`viewBox` overlay projection**, **chrome accessibility & focus management**, and **end-to-end orchestration across `ScoreCorePort`, `EngraverPort`, and `PlaybackPort`**. It owns **zero musical AST mutation logic**, **zero Western staff layout/engraving math**, and **zero Web Audio scheduling math**.

### Irreducible Domain Truths

1. **Zero Direct AST Mutation (`Option B` Boundary):** `editor-ui` holds strictly read-only snapshots of `ScoreDTO` and `HistoryMeta`. Every musical edit, measure add/delete, metadata edit, undo, redo, or `.jiwa.json` load is expressed as a declarative `EditorEffect` dispatched through consumer-owned ports to `ScoreCorePort`.
2. **Pure Deterministic Session Reducer ($\text{State}_t \times \text{EditorAction} \rightarrow (\text{State}_{t+1}, \text{Effect}^*)$):** Every mode transition, cursor step, target-event resolution, read-only playback guard, stale-playhead cancellation, and feedback trigger is computed by a 100% pure function inside `web/src/editor/domain/` with zero DOM, timer, WASM, or network side effects.
3. **Exact Rational Cursor Arithmetic:** Beat offsets inside `SlotCursor` (`offset: RationalOffset`) use normalized exact integer fractions (`den > 0`, `gcd(|num|, den) == 1`) matching `pkg/core`'s `Fraction` invariants. Floating-point numbers are never used to calculate measure positions, beat advancement, or slot comparison.
4. **Hot-Path 0-WASM & 0-Reflow Guarantee:** Both the `60fps` `requestAnimationFrame` playhead update and pointer hover/click hit-testing execute 100% in JavaScript against the cached `RenderedScore` (`Map<EventId, EventHitBox>`, `Map<MeasureId, MeasureHitBox>`) and `PlaybackPlan`. Zero JS↔WASM boundary crossings and zero DOM layout reads (`getBoundingClientRect` / `offsetWidth`) are permitted inside `rAF` or `pointermove` handlers.
5. **Single-Gesture Autoplay Compliance:** On `Space`, `Shift+Space`, or Play button activation, `PlaybackControlPort.unlock()` MUST execute **synchronously** in the triggering DOM event callstack before any `Promise` / `await` suspension so Chromium, Safari, and Firefox audio policies never require a double-tap.
6. **Ghost-End Target Continuity (`AC-2` *Happy Birthday* Invariant):** When entering a note that fills the final beat of the final measure, `NoteEntry` parks its cursor on `GhostEndCursor` (`+`) while **retaining `lastEnteredEventId`** pointing to the just-inserted note. Consequently, immediately pressing `Shift+ArrowUp/Down`, `ArrowUp/Down`, or `=/-/0` modifies that final note (e.g., `D4 -> D5` at Bar 3 end in *Happy Birthday*), and pressing `A–G` or `R` while on `GhostEndCursor` dispatches one atomic `AppendMeasureAndPutEvent` (1 undo step).
7. **System-Wrap-Safe Playhead Interpolation (`AC-11`):** When interpolating playhead X from `activeEvent` (`ev[i]`) toward `nextEvent` (`ev[i+1]`) by `progressInEvent ∈ [0, 1]`, if `ev[i+1]` lies on a different `systemIndex` or `pageIndex` (or does not exist), the target end X MUST be `measures.get(ev[i].measureId).contentEndX` — never `ev[i+1].anchorX`. The playhead never sweeps backward across a line wrap.
8. **Strict Out-of-Scope & Focus-Return Guardrails (`AC-14`):** Zero UI controls or dead stubs for Epic 2–4 features (SATB, dotted durations, ties, slurs, lyrics, dynamics, MusicXML, AI/MCP, *notasi angka*, accounts/cloud). Every top-bar control commit/click immediately restores focus to the score canvas (`focusCanvas()`) so keyboard entry never stalls.

### Layer 3 — Pure Reducer State Machine (`EditorSession`)

![Editor UI Pure Reducer State Machine](../../diagrams/05a-editor-ui-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-editor-ui-state.excalidraw](../../diagrams/05a-editor-ui-state.excalidraw)*

### Complete State Transition Matrix ($\text{State}_t \times \text{EditorAction} \rightarrow (\text{State}_{t+1}, \text{Effect}^*)$)

| Current Mode | Trigger (`EditorAction`) | Guard Predicate | Next Mode | Emitted `EditorEffect[]` & State Update |
| :--- | :--- | :--- | :--- | :--- |
| **`Booting`** | `BootSucceeded(score, history)` | `score.measureMap.length >= 1` | **`NoteEntry`** | Set `cursor = SlotCursor(m_0, v_0, 0/1)`, `duration = 1/4`, `persistence = NewClean`; emit `[RenderScore, SyncUnloadGuard(false), FocusCanvas]` |
| **`Booting`** | Any edit/play key | Always | **`Booting`** | No-op (`[]`); prevents premature WASM dispatch before `init()` resolves |
| **`NoteEntry`** | `SelectDuration(key 2..7)` | Always | **`NoteEntry`** | Update sticky `durationSelection`; emit `[AnnouncePolite]` |
| **`NoteEntry`** | `EnterPitch(step)` / `EnterRest` | `cursor.kind === "slot"` | **`NoteEntry`** | Emit `[DispatchCommand(PutEvent{measureId, voiceId, offset, duration, pitchInput:{step}})]` |
| **`NoteEntry`** | `EnterPitch(step)` / `EnterRest` | `cursor.kind === "ghost-end"` | **`NoteEntry`** | Emit `[DispatchCommand(AppendMeasureAndPutEvent{kind, duration, pitchInput:{step}})]` (atomic 1-undo step) |
| **`NoteEntry`** | `DispatchSucceeded(res)` | After `PutEvent` / `AppendMeasureAndPutEvent` | **`NoteEntry`** | Update `score`, `history`, `lastEnteredEventId = res.createdEventId`, advance `cursor` to next slot or `GhostEndCursor`; invalidate cached `PlaybackPlan`; emit `[RenderScore, SyncUnloadGuard(isDirty)]` |
| **`NoteEntry`** | `DispatchFailed(ErrBarOverflow)` | Always | **`NoteEntry`** | **Zero AST/cursor/history change**; set `overflowFlash` (`remainingCapacity`, `attemptedDuration`); emit `[TriggerOverflowFlash(600ms), AnnounceAssertive]` |
| **`NoteEntry`** | `TransposePitch` / `SetAccidental` | `lastEnteredEventId !== null` | **`NoteEntry`** | Emit `[DispatchCommand(TransposeEvent | SetEventAccidental)]` targeting `lastEnteredEventId` (works even on `GhostEndCursor`) |
| **`NoteEntry`** | `Backspace` | `cursor` has previous event | **`NoteEntry`** | Step cursor back 1 event and emit `[DispatchCommand(DeleteEvent)]` |
| **`NoteEntry`** | `Escape` | `shortcutModalOpen === false` | **`Navigate`** | Select `lastEnteredEventId` or event at `cursor` (fallback first event); clear `GhostEndCursor`; emit `[RenderOverlay, AnnouncePolite]` |
| **`NoteEntry`** | `PointerClickEvent(eventId)` | `eventId` exists in score | **`Navigate`** | Set `selectedEventId = eventId`; emit `[RenderOverlay, FocusCanvas]` |
| **`Navigate`** | `MoveSelection(Left/Right/Bar/Home/End)` | Score has `>= 1` event | **`Navigate`** | Compute next `selectedEventId` purely from `ScoreDTO`; emit `[RenderOverlay, ScrollEventIntoView]` (`0` WASM calls) |
| **`Navigate`** | `EnterNoteEntry` (`N` / `Enter`) | `selectedEventId !== null` | **`NoteEntry`** | Anchor `SlotCursor` at `(measureId, voiceId, offset)` of `selectedEventId`; set `lastEnteredEventId = selectedEventId` if note; emit `[RenderOverlay, AnnouncePolite]` |
| **`Navigate`** | `TransposePitch` / `SetAccidental` / `Delete` / `ResizeDuration` | `selectedEventId !== null` | **`Navigate`** | Emit `[DispatchCommand(...)]` targeting `selectedEventId` |
| **`NoteEntry` / `Navigate`** | `PlayToggle` (`Space`) / `PlayFromStart` (`Shift+Space`) | Score non-empty | **`Playing`** | Compute `fromSec` (`0` if `Shift+Space` or `GhostEndCursor`, else event start time); emit `[SyncUnlockAudio, CompilePlanIfStale, StartPlayback(fromSec), RenderOverlay]` |
| **`Playing`** | `PlayheadTick(frame)` | Active playback | **`Playing`** | Update `playheadFrame`; emit `[UpdatePlayheadFastPath(frame)]` (**0 WASM calls, 0 DOM reflows**) |
| **`Playing`** | Mutating keys (`A–G`, `R`, `Bksp`, `Del`, `Cmd+Z`, toolbar edit) | Always (**Read-Only Guard**) | **`Playing`** | Reject with **0 `ScoreCorePort` calls**; emit `[AnnouncePolite("Playing — press Space to pause or Esc to stop and edit.")]` |
| **`Playing`** | `PlayToggle` (`Space`) / `VisibilityHidden` | Always | **`Paused`** | Emit `[PausePlayback, RenderOverlay, AnnouncePolite]` (freezes `pausedSec`, dashed amber playhead) |
| **`Playing`** | `Escape` / `PlaybackEnded` | Always | **`Navigate`** | Select `activeEventId` (or first event on end); emit `[StopPlayback, RenderOverlay, AnnouncePolite]` |
| **`Paused`** | `PlayToggle` (`Space`) | Always | **`Playing`** | Emit `[SyncUnlockAudio, StartPlayback(pausedSec), RenderOverlay]` (zero jump) |
| **`Paused`** | `EnterNoteEntry` (`N` / `Enter`) | Always (**Cancel Stale Playhead**) | **`NoteEntry`** | Anchor `SlotCursor` at event matching `pausedSec`; emit `[StopPlayback, RenderOverlay, AnnouncePolite]` |
| **`Paused`** | `Escape` / `MoveSelection` / `PointerClickEvent` / `Undo` / `Redo` | Always (**Cancel Stale Playhead**) | **`Navigate`** | Emit `[StopPlayback, ...targetEffect]` — guarantees paused playhead never desyncs from edits |
| **`Paused`** | Raw `A–G` / `R` | Always | **`Paused`** | Ignored (`0` mutations); emit `[AnnouncePolite("Paused — press Space to resume, or N to edit here.")]` |
| **Any (except `Booting`)** | `SaveRequested` (`Cmd+S`) | Always | *Unchanged* | Emit `[ExportAndDownloadJson, MarkClean]` -> transitions persistence badge to `Saved` |
| **Any (except `Booting`)** | `OpenRequested` (`Cmd+O`) | `isDirty === true` | *Unchanged* | Emit `[ConfirmDiscardAndOpen]` -> if confirmed, stops playback and calls `LoadJson(raw)` |
| **Any (except `Booting`)** | `LoadSucceeded(score, history)` | Valid `.jiwa.json` v1.0 | **`Navigate`** | Select first event of `score`, clear `importError`, set `persistence = Saved`, invalidate `PlaybackPlan`; emit `[StopPlayback, RenderScore, SyncUnloadGuard(false), FocusCanvas]` |
| **Any (except `Booting`)** | `LoadFailed(err)` | Invalid `.jiwa.json` | *Unchanged* | Preserve active `score`/`cursor`/`history` 100% untouched; set `importError = err`; emit `[AnnounceAssertive]` |
| **Any (except `Booting`)** | `ToggleShortcutModal` (`?`) / `Escape` (when modal open) | Always | *Unchanged* | Toggle `shortcutModalOpen`; restore focus to score canvas on close |

---

## 2. Essential Complexity (Pure Domain Core)

All essential business logic lives under `web/src/editor/domain/` as **100% pure TypeScript modules** (`strict: true`, `noUncheckedIndexedAccess: true`) with **zero browser globals** (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `performance`, `requestAnimationFrame`), **zero WASM imports**, and **zero Verovio imports**. A dedicated static architectural test enforces this boundary on every Vitest run.

```text
web/src/editor/domain/
  rational.ts           # RationalOffset Value Object (exact normalized Fraction arithmetic)
  cursor.ts             # CursorPosition Value Object (SlotCursor | GhostEndCursor + score navigation queries)
  durationSelection.ts  # DurationSelection Value Object (sticky 2..6 + adaptive 7: 1/BeatType)
  specifications.ts     # Composable Specification<T> domain predicates
  actions.ts            # Typed EditorAction discriminated union + KeyEventDTO
  effects.ts            # Declarative EditorEffect discriminated union
  keyIntentPolicy.ts    # KeyIntentPolicy Strategy (Sibelius laptop keymap -> EditorAction)
  editorSession.ts      # EditorSession Aggregate Root (pure stateful reducer + rich domain methods)
  overlayProjector.ts   # OverlayProjector Geometry Engine (ViewBox geometry + wrap-safe playhead)
  hitTestIndex.ts       # SpatialHitTestIndex Value Object (pure viewBox point -> EventId lookup)
  ports.ts              # Segregated consumer-owned interfaces (ISP: <= 4 methods each)
```

### Pure Module Responsibilities & Invariants

1. **`RationalOffset` (`rational.ts`):**
   - Immutable Value Object wrapping `{ readonly num: number; readonly den: number }` with private constructor + `RationalOffset.of(num, den)` normalizing via `gcd` and asserting `Number.isInteger(num) && Number.isInteger(den) && den > 0`.
   - Methods: `add(other)`, `sub(other)`, `compare(other)`, `equals(other)`, `isZero()`, `toFractionDTO()`, `toDisplayString()`.
   - Provides `effectiveCapacity(meta: MeasureMetaDTO, rootTimeSig: TimeSignature): RationalOffset` mirroring `score-core`'s exact pickup/meter formula so cursor advancement never guesses bar lengths.

2. **`CursorPosition` (`cursor.ts`):**
   - Discriminated Value Object encapsulating either `SlotCursor` (`measureId`, `voiceId`, `offset: RationalOffset`) or `GhostEndCursor`.
   - Behavioral methods:
     - `isGhostEnd(): boolean`
     - `resolveEventAt(score: ScoreDTO): LocatedEvent | null` (walks events in target voice using exact `RationalOffset.add`, returning event + exact offset + measure index)
     - `advanceAfterInsert(score: ScoreDTO, insertedMeasureId: string, insertedOffset: RationalOffset, insertedDuration: RationalOffset): CursorPosition` — if `offset + duration < EffectiveCapacity(m)`, moves to `SlotCursor(m, v, offset + duration)`; else if `measureIndex + 1 < len(measureMap)`, moves to `SlotCursor(nextMeasure, v, 0/1)`; else returns `CursorPosition.ghostEnd()`.
     - `stepEvent(score: ScoreDTO, delta: -1 | 1): LocatedEvent | null`, `stepMeasure(score: ScoreDTO, delta: -1 | 1): LocatedEvent | null`, `jumpBoundary(score: ScoreDTO, edge: "start" | "end"): LocatedEvent | null` — pure score traversal over read-only `ScoreDTO`.

3. **`DurationSelection` (`durationSelection.ts`):**
   - Immutable Value Object storing `slot: "2" | "3" | "4" | "5" | "6" | "7"`.
   - Behavioral methods:
     - `resolveFraction(activeTimeSig: TimeSignature): RationalOffset` (`"2" -> 1/16`, `"3" -> 1/8`, `"4" -> 1/4`, `"5" -> 1/2`, `"6" -> 1/1`, `"7" -> RationalOffset.of(1, activeTimeSig.beatType)` — producing exact `1/10` in `5/10` and `8/10`!).
     - `label(activeTimeSig: TimeSignature): string` (e.g., `"1/4"`, `"1/10"` for status bar & pill `7`).
     - `isMeterBeatUnit(): boolean`.

4. **`KeyIntentPolicy` (`keyIntentPolicy.ts`):**
   - Pure Strategy translating a browser-agnostic `KeyEventDTO { key, code, shiftKey, ctrlKey, metaKey, altKey, isEditingTextInput }` + current `EditorMode` + `shortcutModalOpen` into `KeyIntentResult { action: EditorAction | null; preventDefault: boolean }`.
   - **Zero-Numpad Laptop Map (Frozen from `02b-epic-prd.md` Decision 4):**
     - `isEditingTextInput === true`: ignores all keys **except `Escape`** (blurs input & returns focus to canvas).
     - `shortcutModalOpen === true`: `Escape` or `?` closes modal; all other score shortcuts are suppressed.
     - Duration pills: top-row digits `2–6` & `7` (plus `Numpad2–Numpad7` mirror via `code`); reserved `1` and `.` emit `ReservedKeyHint` (non-destructive polite status message, zero mutation).
     - Pitches & rest: `a–g`/`A–G` (without `Ctrl/Meta/Alt`) → `EnterPitch(step)`, `r`/`R` → `EnterRest`.
     - Accidentals (zero conflict with `A–G`): `=` / `+` / `#` → `SetAccidental(1)`, `-` / `_` → `SetAccidental(-1)`, `0` → `SetAccidental(0)`.
     - Pitch transposition: `ArrowUp`/`ArrowDown` (unmodified) → `TransposePitch({ diatonicSteps: ±1 })`; `Shift+ArrowUp/Down` or `(Cmd|Ctrl)+ArrowUp/Down` → `TransposePitch({ octaves: ±1 })`.
     - Navigation: `ArrowLeft/Right`, `(Cmd|Ctrl)+ArrowLeft/Right`, `Home`/`End`.
     - Mode & deletion: `n`/`N`/`Enter` → `EnterNoteEntry`; `Escape` → `CancelOrNavigate`; `Backspace` → `BackspaceEvent`; `Delete` → `DeleteEvent`; `(Cmd|Ctrl)+B` → `AppendMeasure`; `(Cmd|Ctrl)+Backspace` → `DeleteMeasure`.
     - Transport, history, file, help: `Space` → `PlayToggle`; `Shift+Space` → `PlayFromStart`; `(Cmd|Ctrl)+Z` → `Undo`; `(Cmd|Ctrl)+Shift+Z` / `Ctrl+Y` → `Redo`; `(Cmd|Ctrl)+S` → `SaveRequested`; `(Cmd|Ctrl)+O` → `OpenRequested`; `?` → `ToggleShortcutModal`.

5. **`EditorSession` Aggregate Root (`editorSession.ts`):**
   - Encapsulates all mutable session fields privately (`mode`, `score`, `history`, `cursor`, `selectedEventId`, `lastEnteredEventId`, `durationSelection`, `audioMode`, `pausedSec`, `activePlayheadFrame`, `overflowFeedback`, `importError`, `shortcutModalOpen`, `hasSavedOrLoaded`, `cachedPlanRevision`).
   - Exposes **no public mutable properties**; exposes read-only `getSnapshot(): EditorSnapshot` and behavioral command methods (`applyAction(action): TransitionOutput`, `handleDispatchResult(origin, res): TransitionOutput`, `resolvePlayStartSec(plan, fromStart): number`, `derivePersistenceBadge(): PersistenceBadge`, `isPlanStale(): boolean`).
   - Guarantees transactional invariants across every transition (e.g., `ErrBarOverflow` never changes `cursor`, `selectedEventId`, or `history`; `Paused -> edit/nav` always prepends `StopPlayback` before any mutation effect; `LoadFailed` never touches `score` or `cursor`).

6. **`OverlayProjector` & `SpatialHitTestIndex` (`overlayProjector.ts`, `hitTestIndex.ts`):**
   - `OverlayProjector.project(snapshot, renderedScore, plan?)` outputs immutable `PageOverlayModel[]` in normalized SVG `viewBox` coordinates:
     - `NoteEntry` caret: vertical line `x = target.anchorX`, `y1 = staffTop - 10`, `y2 = staffBottom + 10`, width `2.5px`, top/bottom `6px` serifs (`#0f766e`).
     - `lastEnteredEventId` halo: `22×22` circle centered at `(hit.anchorX, (hit.staffTop + hit.staffBottom)/2)` or `hit.bbox` center.
     - Ghost `+` caret: `30×32` dashed rounded rect (`rx=6`) placed `10px` right of final `MeasureHitBox.contentEndX`, vertically centered on `[staffTop, staffBottom]`.
     - `Navigate` pill: rounded rect (`rx=6`) expanding `event.bbox` by `6px` on each side.
     - `ErrBarOverflow` preview: thickens caret to `3px` (`#b45309`) + dashed amber box extending rightward from `caretX` to `measureHitBox.contentEndX + 24`.
     - `Playing` / `Paused` playhead (`projectPlayheadFastPath(frame, renderedScore, plan, isPaused)`):
       - Finds `activeHit = renderedScore.events.get(frame.activeEventId)`.
       - Determines `endX`: if `nextEvent` exists AND `nextHit.pageIndex === activeHit.pageIndex && nextHit.systemIndex === activeHit.systemIndex`, `endX = nextHit.anchorX`; **otherwise** `endX = renderedScore.measures.get(activeHit.measureId).contentEndX`.
       - Computes `x = activeHit.anchorX + clamp01(frame.progressInEvent) * Math.max(0, endX - activeHit.anchorX)` — mathematically guaranteeing **monotonic non-backward motion** across system line wraps and page breaks.
   - `SpatialHitTestIndex.hitTest(pageIndex, viewBoxX, viewBoxY, renderedScore)`:
     - Checks exact `EventHitBox.bbox` containment (with `4px` touch-friendly vertical padding on single-line rests/ledger notes) and breaks overlaps by smallest Euclidean distance to `(anchorX, bboxCenterY)`. Runs in pure JS with `0` DOM or WASM calls.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser DOM, SVG manipulation, Vite bundling, file downloads, and composition wiring are isolated under `web/src/editor/adapters/`, `web/src/styles/`, and `web/src/main.ts`.

```text
web/
  index.html                      # Minimal static SPA shell (0 external fonts/CDNs)
  package.json                    # Pinned Vite, TypeScript, Vitest, Playwright deps
  tsconfig.json                   # strict: true, noUncheckedIndexedAccess: true, isolatedModules: true
  vite.config.ts                  # Static asset bundling + bundle-size budget reporting
  playwright.config.ts            # Offline Chromium E2E harness (aborts non-localhost routes)
  src/
    contracts/                    # FROZEN cross-domain types & port interfaces (verbatim from 04a Section 5.3-5.4)
      score.ts
      errors.ts
      commands.ts
      ports.ts
      engraver.ts
      playback.ts
      index.ts
    styles/
      tokens.css                  # Verbatim :root design tokens from 03b-design.md (WCAG AA >= 4.5:1)
      editor.css                  # Calm 3-band layout (48px topbar, 920px sheet, 32px status bar), breakpoints, reduced-motion
    editor/
      domain/                     # Pure Essential Complexity (Section 2 — 0 DOM/WASM imports)
      adapters/
        editorShell.ts            # Effect runner wiring EditorSession <-> Core, Engraver, Playback, UI views
        sheetViewport.ts          # Stacked & virtualized multi-page SVG sheet (supports 300+ bars) + CTM hit-test
        svgOverlayRenderer.ts     # Unified-viewBox sibling <svg class="jiwa-overlay"> with pre-allocated 60fps playhead nodes
        topBarView.ts             # 48px compact toolbar + custom Beats/BeatType popover + Focus-Return Contract
        statusBarView.ts          # 32px quiet footer (role="status", polite + assertive aria-live regions)
        shortcutModalView.ts      # 560px 2-column ? shortcut legend modal with focus trap & canvas focus return
        importErrorBannerView.ts  # Dismissible inline red .jiwa.json error banner
        browserFileAdapter.ts     # Blob download (.jiwa.json), <input type="file">, window.beforeunload guard
        domFocusAdapter.ts        # Canvas focus return (preventScroll: true) & text-input detection
    main.ts                       # Thin composition root (wires WasmScoreCoreClient, VerovioEngraver, WebAudioPlayer)
  e2e/                            # Offline Playwright E2E specs mapped 1-to-1 to 03c-test-fixtures.md
```

### Key Adapter Mechanics

1. **`EditorShell` (`editorShell.ts`):**
   - Subscribes to `keydown` on `window`, `document.visibilitychange`, `PlaybackEventSourcePort.onPlayhead`, `onEnded`, and `onBackendChange`.
   - **Synchronous Audio Unlock Rule:** When `KeyIntentPolicy` returns `PlayToggle` or `PlayFromStart` (or the TopBar Play button is clicked), `EditorShell` invokes `playbackControl.unlock()` **synchronously** before running any async playback start.
   - **PlaybackPlan Revision Cache:** Stores `cachedPlan: PlaybackPlan | null`. Calls `scoreRead.compilePlayback()` only when `!cachedPlan || cachedPlan.scoreRevision !== snapshot.history.revision`.
   - **Fast-Path 60fps Playhead Loop:** Inside `onPlayhead(frame)`, `EditorShell` invokes `OverlayProjector.projectPlayheadFastPath(...)` and `overlayView.updatePlayhead(geometry)` directly — never re-rendering the whole DOM or touching `ScoreCorePort`.
   - **Non-Invasive Telemetry Counters:** Maintains an optional read-only diagnostic counter (`wasmCallsDuringRaf`, `wasmCallsDuringHover`, `lastRenderDurationMs`, `lastKeystrokeToPaintMs`) exposed strictly via a read-only `data-*` / frozen getter hook (`window.__jiwaMetrics`) so Playwright E2E (`AC-9`, `AC-11`) can assert `0` WASM calls in `rAF`/hover without exposing any mutable AST reference.

2. **`SheetViewport` & `SvgOverlayRenderer` (`sheetViewport.ts`, `svgOverlayRenderer.ts`):**
   - Renders each `PageRender` inside a `.jiwa-page` paper card (`max-width: 920px`, `24px` vertical gap) containing:
     1. `.jiwa-notation-layer` hosting Verovio's `<svg viewBox="...">`
     2. `<svg class="jiwa-overlay" viewBox="...">` (`pointer-events: none`) sharing the **exact `viewBox` string** so CSS scaling/zooming keeps notation and overlay pixel-locked with zero ResizeObserver thrashing.
   - **Multi-Page Virtualization (`AC-16`, `>= 300` measures):** For scores with `> 4` pages, `SheetViewport` reserves exact aspect-ratio placeholder heights (`height / width`) for off-screen pages and mounts/unmounts Verovio SVG markup via `IntersectionObserver` (`rootMargin: "600px 0px"`), always keeping the page containing the active cursor/selection/playhead mounted.
   - **Pointer Coordinate Conversion:** On `pointerdown`, transforms `(clientX, clientY)` into page SVG `viewBox` space using `const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const local = pt.matrixTransform(svg.getScreenCTM()!.inverse())`, then queries `SpatialHitTestIndex.hitTest(pageIndex, local.x, local.y, renderedScore)`.
   - **Zero-GC Playhead Nodes:** Each mounted page overlay pre-allocates a `<g class="jiwa-playhead">` (`<line>` + `<polygon>` diamond). `updatePlayhead()` toggles `display` and updates `x1/x2/y1/y2/points/stroke-dasharray` attributes in place (`< 0.3ms`/frame).

3. **`TopBarView` (`topBarView.ts`):**
   - Strictly implements `03a-wireframe.md` and `03b-design.md`:
     - Inline Title/Composer trigger (commits `SetMetadata` on `Enter`/blur, cancels on `Esc`, returns focus to canvas).
     - Key Signature `<select>`: `C, G, D, A, F, Bb, Eb` major (`fifths: 0, 1, 2, 3, -1, -2, -3`).
     - Time Signature presets (`4/4, 3/4, 2/4, 6/8, 5/4, 7/8`) + **Custom `Beats / BeatType` integer popover** (validates `Beats >= 1`, `BeatType >= 1` integers via `IsValidCustomMeterSpec`; dispatches `SetTimeSignature(beats, beatType)` supporting `5/10`, `8/10`; rejects `<= 0` with inline error without mutating AST).
     - Pickup/Anacrusis selector: `None`, `1/16`, `1/8`, `1/4`, `1/2`, plus dynamic `k/BeatType` multiples strictly `< BarDuration`.
     - Tempo input (`40–240` BPM integer, clamped/validated before `SetTempo`).
     - Sticky Duration pills: `2` (`1/16`), `3` (`1/8`), `4` (`1/4`), `5` (`1/2`), `6` (`1/1`), and **adaptive `7` (`1/D` dynamically labeled from `activeTimeSig.beatType`, e.g., `7: 1/10`)**.
     - Transport (`Play/Pause`), History (`Undo`, `Redo` with `disabled` bound to `canUndo`/`canRedo`), `+ Bar` (`AppendMeasure`), `Open`/`Save`, and `?` Shortcut Legend.
   - Enforces the **Focus-Return Contract** on every single button click and control commit (`focusPort.focusCanvas()`).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Frozen Cross-Domain Contracts (`web/src/contracts/*`)

`editor-ui` bootstraps `web/src/contracts/` verbatim from `04a-trd-i-c4.md` Section 5.3–5.4 (`ScoreDTO`, `Fraction`, `Pitch`, `DomainError`, `Command` 14-variant union including `pitchInput?: { readonly step: PitchStep }` on `PutEvent` and `AppendMeasureAndPutEvent`, `DispatchResult`, `ScoreCorePort`, `EngraverPort`, `RenderedScore`, `EventHitBox`, `MeasureHitBox`, `PlaybackPlan`, `PlaybackPort`, `PlayheadFrame`). Zero runtime business logic lives inside `web/src/contracts/`.

### 4.2 Segregated Consumer-Owned Interfaces (`web/src/editor/domain/ports.ts`)

Applying **Interface Segregation (ISP: max 4 methods per interface)** and **Dependency Inversion (DIP: domain owns all ports)**, `editor-ui/domain` and `EditorShell` depend exclusively on narrow role interfaces. Because TypeScript is structurally typed, `ScoreCorePort`, `EngraverPort`, and `PlaybackPort` satisfy these segregated ports automatically without wrapper overhead:

```ts
// web/src/editor/domain/ports.ts — EVERY interface strictly <= 4 methods (ISP + DIP)

import type {
  AudioBackendMode, Command, DispatchResult, EngraverOptions,
  HistoryMeta, PlaybackPlan, PlayheadFrame, RenderedScore, ScoreDTO, TransportState,
} from "../../contracts";
import type { PageOverlayModel, PlayheadGeometry } from "./overlayProjector";

/** Segregated mutation slice of ScoreCorePort (3 methods) */
export interface CommandDispatcherPort {
  dispatch(cmd: Command): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
}

/** Segregated read/compile slice of ScoreCorePort (3 methods) */
export interface ScoreQueryPort {
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  compilePlayback(): PlaybackPlan;
}

/** Segregated persistence slice of ScoreCorePort (3 methods) */
export interface ScorePersistencePort {
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  markClean(): HistoryMeta;
}

/** Lifecycle bootstrap slice for core/engraver startup (2 methods) */
export interface AsyncLifecyclePort {
  init(): Promise<void>;
  dispose(): void;
}

/** Segregated EngraverPort consumer contract (3 methods) */
export interface ScoreEngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}

/** Segregated transport control slice of PlaybackPort (4 methods) */
export interface PlaybackControlPort {
  unlock(): void; // Synchronous inside user gesture handler
  play(fromSec?: number): Promise<void>;
  pause(): number;
  stop(): void;
}

/** Segregated playback plan & state inspection slice (3 methods) */
export interface PlaybackPlanPort {
  loadPlan(plan: PlaybackPlan): void;
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
}

/** Segregated playback event subscription slice (3 methods) */
export interface PlaybackObserverPort {
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
}

/** Sheet & unified-viewBox SVG overlay adapter contract (4 methods) */
export interface SheetOverlayViewPort {
  mountPages(rendered: RenderedScore): void;
  renderOverlays(models: readonly PageOverlayModel[]): void;
  updatePlayhead(geometry: PlayheadGeometry | null): void;
  scrollToPoint(pageIndex: number, viewBoxY: number): void;
}

/** Local browser file I/O & dirty unload guard contract (3 methods) */
export interface BrowserFilePort {
  downloadJson(filename: string, content: string): void;
  pickJsonFile(): Promise<string | null>;
  setDirtyUnloadGuard(isDirty: boolean): void;
}

/** Canvas focus management & discard confirmation contract (3 methods) */
export interface UiInteractionPort {
  focusCanvas(): void;
  isEditingTextInput(target: EventTarget | null): boolean;
  confirmDiscardUnsaved(): boolean;
}
```

### 4.3 `Command` Union Contract Alignment (`web/src/contracts/commands.ts`)

Every one of the 14 frozen commands from `04a-trd-i-c4.md` Section 5.3 is represented as a strict discriminated union:

```ts
export interface PitchInput {
  readonly step: PitchStep; // Nearest-octave & active key-sig alter resolved identically by score-core
}

export type Command =
  | { readonly type: "PutEvent"; readonly measureId: string; readonly voiceId: string; readonly offset: Fraction; readonly kind: "note" | "rest"; readonly duration: Fraction; readonly pitch?: Pitch; readonly pitchInput?: PitchInput }
  | { readonly type: "DeleteEvent"; readonly measureId: string; readonly voiceId: string; readonly eventId: string }
  | { readonly type: "SetEventPitch"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly pitch: Pitch }
  | { readonly type: "TransposeEvent"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly diatonicSteps?: number; readonly octaves?: number }
  | { readonly type: "SetEventAccidental"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly alter: -1 | 0 | 1 }
  | { readonly type: "SetEventDuration"; readonly measureId: string; readonly voiceId: string; readonly eventId: string; readonly duration: Fraction }
  | { readonly type: "AppendMeasure"; readonly afterMeasureId?: string }
  | { readonly type: "AppendMeasureAndPutEvent"; readonly kind: "note" | "rest"; readonly duration: Fraction; readonly pitch?: Pitch; readonly pitchInput?: PitchInput }
  | { readonly type: "DeleteMeasure"; readonly measureId: string }
  | { readonly type: "SetTimeSignature"; readonly beats: number; readonly beatType: number }
  | { readonly type: "SetPickupDuration"; readonly capacityOverride: Fraction | null }
  | { readonly type: "SetKeySignature"; readonly fifths: number; readonly mode: "major" }
  | { readonly type: "SetTempo"; readonly bpm: number }
  | { readonly type: "SetMetadata"; readonly title?: string; readonly composer?: string };
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Dimension | Concrete Enforcement in `editor-ui` |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Pinned dependencies in `web/package.json` + committed `web/package-lock.json`. Zero external runtime UI frameworks (no React/Redux), zero CDN CSS/fonts; `web/src/` JS + CSS gzipped budget **`<= 80 KB`** (target `<= 50 KB`). |
| **III. Config** | Runtime configuration (`pageWidthPx`, `scale`, `audioFallbackMode` from `?audio=synth`, `overflowFlashMs`) is parsed once into an immutable `EditorConfig` object in `web/src/main.ts` and injected into `EditorShell` — zero scattered `location.search` or global env reads inside domain or view modules. |
| **IV & V. Backing Services / Build-Release-Run** | Static Vite bundle (`dist/`) runs identically in local dev, production static hosting, and offline Playwright CI (all non-localhost URLs aborted). |
| **VI. Stateless Processes** | `web/src/editor/domain/` functions and reducers are pure and side-effect-free; transient UI session state lives inside `EditorSession` in memory; durable score state lives exclusively in user-saved `.jiwa.json` v1.0 files. |
| **IX. Disposability** | `EditorShell.dispose()` deterministically detaches all `window`/`document` event listeners (`keydown`, `visibilitychange`, `beforeunload`), cancels any pending overflow timers, disconnects `IntersectionObserver`s, unsubscribes from `PlaybackObserverPort`, and invokes `dispose()` on injected adapters — zero memory or listener leaks across repeated mount/unmount cycles. |
| **XI. Structured Logs & Observability** | Zero noisy `console.log` spam in production; structured, read-only performance counters (`renderDurationMs`, `keystrokeToPaintMs`, `wasmCallsInRaf`, `wasmCallsInHover`) and accessible ARIA status announcements (`role="status"` polite + `aria-live="assertive"`). |
| **12-Factor Agent Alignment** | Explicit state transitions (`EditorAction -> EditorEffect[]`), deterministic stable node IDs (`m_`, `v_`, `e_`) preserved in DOM `data-event-id` / hit-maps, and zero hidden DOM-to-AST mutation — enabling Epic 3 agentic shadow-note overlays to plug directly into `OverlayProjector` without refactoring `EditorSession`. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in `web/src/editor/domain/` encapsulates domain invariants and rich behavioral methods (**zero anemic 0-method structs**):

- **Aggregate Root (`EditorSession`):** Owns the complete transactional consistency of the editing session (`Booting`, `NoteEntry`, `Navigate`, `Playing`, `Paused`, cursor, selection, feedback, dirty state). External callers can never mutate `mode`, `cursor`, or `selectedEventId` directly — every transition executes through `applyAction(action)` or `handleDispatchResult(origin, res)` which enforces read-only playback guards, stale-playhead cancellation, ghost-end target continuity, and zero-mutation `ErrBarOverflow` preservation.
- **Value Objects (`RationalOffset`, `CursorPosition`, `DurationSelection`, `SpatialHitTestIndex`):** Immutable, self-validating domain values carrying exact domain behavior (`RationalOffset.add/compare/effectiveCapacity`, `CursorPosition.advanceAfterInsert/resolveEventAt/stepEvent`, `DurationSelection.resolveFraction/label`, `SpatialHitTestIndex.hitTest`).
- **Specification Pattern (`Specification<T>`):** Composable typed predicates (`interface Specification<T> { isSatisfiedBy(candidate: T): boolean; and(other: Specification<T>): Specification<T>; not(): Specification<T>; }`) encapsulating critical business rules:
  - `CanMutateScoreSpec` (true iff `mode === "NoteEntry" || mode === "Navigate"`)
  - `RequiresStopBeforeEditSpec` (true iff `mode === "Paused"`)
  - `IsGhostEndAppendSpec` (true iff `mode === "NoteEntry" && cursor.isGhostEnd()`)
  - `IsValidCustomMeterSpec` (true iff `Number.isInteger(beats) && beats >= 1 && Number.isInteger(beatType) && beatType >= 1`)
  - `RequiresDirtyDiscardConfirmSpec` (true iff `history.revision !== history.cleanRevision`)
- **Strategy / Policy Pattern (`KeyIntentPolicy` & `PlayheadInterpolationStrategy`):** `KeyIntentPolicy` isolates the Sibelius-style laptop keymap (`2–7`, `A–G`, `R`, `=/-/0`, arrows, modifiers, reserved-key hints) from DOM `KeyboardEvent` plumbing; `PlayheadInterpolationStrategy` inside `OverlayProjector` isolates system-wrap-safe linear `anchorX` interpolation from SVG DOM rendering.
- **Declarative Command / Effect Pattern (`EditorAction` & `EditorEffect`):** Separates *deciding what should happen* (pure `EditorSession` returning `EditorEffect[]`) from *executing side effects* (`EditorShell` invoking `CommandDispatcherPort`, `ScoreEngraverPort`, `PlaybackControlPort`, and `BrowserFilePort`). This allows replaying the entire 39-key *Happy Birthday* sequence through `EditorSession` in pure Node Vitest in `< 10ms`.
- **Factory & Segregated Consumer Ports (`EditorSessionFactory` + `ports.ts`):** `EditorSessionFactory.createBooting(config)` enforces valid initial invariants, while ISP-segregated ports (`<= 4` methods each) enforce clean Dependency Inversion across `score-core`, `engraver`, `playback`, and browser adapters.
