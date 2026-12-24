# 05a. TRD II — Domain & Essential Complexity Design (`editor-ui`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `editor-ui` (`web_editor` in `docs/ontology.cue`)  
> **Upstream Gates:** `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required), `02b-epic-prd.md` (`approved_by: human`), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `tech-lead-domain` (`editor-ui`)  
> **Exclusive Write Scope:** `web/src/contracts/**` (frozen contract bootstrap), `web/src/editor/**`, `web/src/styles/**`, `web/src/main.ts`, `web/index.html`, `web/vite.config.ts`, `web/package.json`, `web/tsconfig.json`, `web/playwright.config.ts`, `web/e2e/**`  
> **State Diagram:** `state_diagram_needed: true` (paired `../../diagrams/05a-editor-ui-state.excalidraw[.svg]`)

---

## 1. First-Principles Domain Invariants

The `editor-ui` domain owns the **interactive multi-posture session state machine** (`Arrange` ↔ `Rehearse`), **4-scope collision-free keyboard intent resolution**, **2D Selection Algebra**, **Homophonic Shadow Rhythm projection**, **unified-`viewBox` SVG overlay & Choral Linter projection**, **Chrome Detox (`36px` header) & Mobile `390×844` Rehearsal Dock UI**, and **unidirectional orchestration across `ScoreCorePort`, `EngraverPort`, and `PlaybackPort`**. It owns **zero musical AST mutation logic**, **zero Western staff layout/engraving math**, and **zero Web Audio DSP/scheduling math**.

### Irreducible Domain Truths

1. **Zero Direct AST Mutation (`Option B` Boundary):** `editor-ui` holds strictly read-only snapshots of `ScoreDTO`, `HistoryMeta`, and `LintDiagnostic[]`. Every musical edit — including Flow Auto-Tie, 2D Selection batch edits, Voicing Transforms, Mini-DSL/Lyric commits, clefs, presets, undo/redo, `.jiwa.json`, and `.musicxml` loads — is emitted as a declarative `EditorEffect` dispatched through consumer-owned ports to `ScoreCorePort`.
2. **Pure Deterministic Session Reducer ($\text{State}_t \times \text{EditorAction} \rightarrow (\text{State}_{t+1}, \text{EditorEffect}^*)$):** Every posture switch, 4-scope focus transition, 2D selection expansion, Shadow Rhythm resolution, Chord-Stack step, Hot-Edit dispatch, stale-playhead cancellation, and error guard is computed by pure TypeScript modules inside `web/src/editor/domain/` with **zero DOM, browser global, timer, WASM, Verovio, or Web Audio imports**, and a strict **`<= 500` LOC ceiling per domain file** (enforced by `domainPurity.test.ts`).
3. **Shared-Kernel Exact Rational Arithmetic (`docs/ontology.cue` Law):** All beat offsets, measure capacities, durations (including dotted `3/2, 3/4, 3/8, 3/16, 3/32`), Shadow Rhythm alignment checks, and 2D Selection time spans reuse the single shared-kernel `Rational` value object from `web/src/contracts/rational.ts` (`forbid_duplicate_names: true`). Floating-point numbers are never used for beat/slot arithmetic, and `editor-ui` never re-declares a duplicate `Rational` class.
4. **Hot-Path `0`-WASM, `0`-Engraver & `0`-Reflow Boundaries:**
   - `60fps` `rAF` playhead interpolation (`< 2ms`/frame) and pointer hover hit-testing execute **100% in JS/SVG** against cached `RenderedScore` and `PlaybackPlan` (`0` WASM calls, `0` DOM layout reads).
   - Switching `S/A/T/B` Part Spotlight in `Rehearse` updates a single container attribute (`data-spotlight-staff`) applying CSS `opacity: 0.28` in **`< 1ms`** with **`0` Verovio WASM re-renders** (`AC-15`).
   - Rapid editing bursts coalesce `EngraverPort.render()` to at most **`1` render per `rAF`**.
   - Rehearsal controls (Spotlight, Hard Solo, Missing-One, 2D Choir Stage, Loop Bracket, Tempo Trainer) perform **`0` `ScoreCorePort` calls**, **`0` AST mutations**, and **`0` `isDirty` changes** (`AC-15`, `AC-16`).
5. **Posture Mutability, Hot Edit-While-Playing & Stale-Playhead Invariants:**
   - **Canonical Posture Naming (`04a` §1.6):** Internal `EditorPosture = "arrange" | "rehearse"` maps directly to `"Arrange"` / `"Rehearse"` header controls (and `"Rehearse (Read-Only)"` + `"Fork to Arrange"` when hydrated from `#s=...`).
   - **Hot Edit-While-Playing (`Arrange` · `Playing`):** Mutating actions in `Arrange` while `Playing` dispatch to `score-core`, recompile `PlaybackPlan` (`< 2ms`), and emit `HotSwapPlaybackPlan(nextPlan)` (beat-boundary swap `>= 25ms` lead) without stopping transport (`AC-14`).
   - **Strict Rehearse Read-Only Guard (`Rehearse`):** Every mutating action is rejected inside `EditorSession` with **`0` `ScoreCorePort` calls** and a polite ARIA status hint. When `readOnlyHashLock === true`, `\` posture toggle is also locked until explicit `ForkToArrange` (`AC-17`).
   - **Stale-Playhead Cancellation (`Paused`):** Any Arrange edit, navigation, undo/redo, or file load while `Paused` MUST prepend `StopPlayback` (`Paused -> Stopped`) before dispatching so a stale paused playhead never survives an AST change.
   - **Posture Overlay Separation (`AC-12`):** Entering `Rehearse` hides 100% of Arrange-only overlays (`2D Selection`, `Shadow Rhythm`, `Choral Linter` amber halos/hairlines & right rail) with `0` visible nodes in DOM.
6. **Strict 4-Scope Focus Isolation & Collision-Free Keymap (`AC-6`):**
   - Exactly 4 mutually exclusive focus scopes exist: `Canvas`, `MiniDslStrip`, `InlineTokenEditor`, and `CommandPalette` (covering `Cmd+K` and `?` Legend).
   - Single-key score shortcuts execute **exclusively** in `Canvas`. Inside `MiniDslStrip`, `InlineTokenEditor`, or `CommandPalette`, native text inputs own 100% of printable keys and `Space` (`0` Canvas/Transport leaks); `Esc` unconditionally cancels/closes and returns focus to `Canvas`.
   - `A–G` are sacred for pitch entry in `Arrange`; **zero** commands bind to `Shift+A..G` or `Alt+*`. `X` toggles Vertical Chord-Stack; `I`/`Shift+I` invert voicing; `[`/`]` set Close/Open Drop-2 spread; `Shift+P` toggles Bass Pedal Lock; `K`/`J` navigate staves; `M` (Missing-One mute) fires only in `Rehearse` (`Shift+M` toggles staff audition mute in `Arrange`); `\` toggles `Arrange ↔ Rehearse`.
   - **Canonical Duration Key Alignment (Fixture Typo Note):** `02b` Decision 1 and Epic 1 freeze **`1=1/32, 2=1/16, 3=1/8, 4=1/4, 5=1/2, 6=1/1, 7=1/BeatType, .=×3/2`**. Note that `docs/epics/satb-choir/fixtures/shadow-rhythm-and-auto-tie.fixture.json` (`shadowRhythm.steps[2].keys`) contains a minor QA authoring typo listing `"4"` where `1/8` is expected (`3` is `1/8` in `jiwa`). `editor-ui` MUST uphold the canonical `02b` / Epic 1 mapping (`3 = 1/8`, `4 = 1/4`) so Epic 1 *Happy Birthday* compatibility (`AC-2`) never regresses, and Stage 5/7 E2E tests for `AC-8` use key `"3"` for `1/8` passing tones while flagging the fixture key note explicitly.
7. **Single-Gesture Autoplay & System-Wrap-Safe Playhead:** `PlaybackControlPort.unlock()` executes **synchronously** inside the triggering DOM event (`Space`, `Shift+Space`, Play click, or mobile first tap `< 300ms`) before any `await`. `PlayheadInterpolationStrategy` clamps interpolation strictly to `measures.get(activeHit.measureId).contentEndX` whenever the next event lies on another `systemIndex` or `pageIndex`, preventing backward playhead sweeps across system wraps.
8. **Zero-Mutation Error Preservation & Out-of-Scope Guardrail (`AC-20`):** `ErrBarOverflow`, `DslSyntaxError`, `LoadFailed`, `ErrUnsupportedMusicXML`, and `ErrPayloadTooLarge` leave the active `ScoreDTO`, cursor, selection, and history 100% untouched. Zero UI controls or dead stubs are added for deferred Epic 3 (AI/MCP/`TakeGroup`) or Epic 4 (*notasi angka*).

### Layer 3 — Pure Reducer State Machine (`EditorSession`)

![05a editor-ui State Machine](../../diagrams/05a-editor-ui-state.excalidraw.svg)

> **Editable Source:** [`../../diagrams/05a-editor-ui-state.excalidraw`](../../diagrams/05a-editor-ui-state.excalidraw)

### Complete State Transition Matrix ($\text{State}_t \times \text{EditorAction} \rightarrow (\text{State}_{t+1}, \text{EditorEffect}^*)$)

| Current State (`Posture / Substate / Transport`) | Trigger (`EditorAction`) | Guard Predicate | Next State | Emitted `EditorEffect[]` & State Update |
| :--- | :--- | :--- | :--- | :--- |
| **`Booting`** | `BootWithHash(hash)` | `hash` starts with `#s=` | **`Rehearse::ReadOnlyHashLock`** | Emit `[HydrateRehearsalLink(hash)]`; on success set `readOnlyHashLock=true`, configure `RehearsalState` (`focus`, `loop`, `rate`), `CoalescedRenderScore`, `SyncSpotlightCssAttr`, `SyncMixState`, `SyncLoopBracket`, `SyncTempoTrainer`, `FocusCanvas` |
| **`Booting`** | `BootSucceeded(score, history, diagnostics)` | `score !== null` | **`Arrange::NoteEntry`** | Set `cursor = startOfScore`, `duration = 1/4`, `diagnostics`; emit `[CoalescedRenderScore, SyncUnloadGuard(false), FocusCanvas]` |
| **`Booting`** | `BootToEmpty` | No hash & no initial score | **`EmptyPresetPicker`** | Render Empty State picker (`SATB Choir`, `SATB + Piano`, `Single Melody`, Import, *Abide With Me* demo) |
| **`EmptyPresetPicker`** | `SelectPreset(preset)` / `LoadDemoRequested` / `OpenRequested` | Always | **`Arrange::NoteEntry`** (preset) or **`Arrange::Navigate`** (load) | Emit `[CreateEnsemblePreset(preset)]` or `[PickAndLoadFile]` -> on success render score & focus `Canvas` |
| **`Arrange::NoteEntry`** | `SelectDuration(1..7)` / `ToggleDotted` (`.`) | Always | **`Arrange::NoteEntry`** | Update sticky `DurationSelection`; mark manual duration override for Shadow Rhythm until next Soprano onset; emit `[RenderOverlay, AnnouncePolite]` |
| **`Arrange::NoteEntry`** | `EnterPitch(step)` / `EnterRest` | `cursor.kind === "slot"` | **`Arrange::NoteEntry`** | Resolve duration (adopting Soprano Shadow Rhythm duration if active & un-overridden); emit `[StopPlaybackIfPaused, DispatchCommand(PutEvent{..., autoTie: kind === "note" && autoTieEnabled})]` |
| **`Arrange::NoteEntry`** | `EnterPitch(step)` / `EnterRest` | `cursor.kind === "ghost-end"` | **`Arrange::NoteEntry`** | Emit `[StopPlaybackIfPaused, DispatchCommand(AppendMeasureAndPutEvent{partId, staffId, voiceSlot, kind, duration, pitchInput})]` (1 atomic undo step) |
| **`Arrange::NoteEntry`** | `ToggleChordStack` (`X`) | Score has `>= 2` vocal staves | **`Arrange::ChordStack`** | Anchor `ChordStackSession` at current `(measureId, offset)` starting at Soprano (or active staff); emit `[RenderOverlay, AnnouncePolite]` |
| **`Arrange::ChordStack`** | `EnterPitch(step)` | Active staff in `S..B` | **`Arrange::ChordStack`** | Emit `[StopPlaybackIfPaused, DispatchCommand(PutEvent{...}), AuditionChord(accumulatedMidiPitches)]`; advance staff `S->A->T->B`; after Bass advance beat & reset stack to Soprano |
| **`Arrange::ChordStack`** | `ToggleChordStack` (`X`) / `CancelOrNavigate` (`Esc`) | Always | **`Arrange::NoteEntry`** | Clear `ChordStackSession`; emit `[RenderOverlay, AnnouncePolite]` |
| **`Arrange::NoteEntry`** | `DispatchSucceeded(res)` | `transport === "Stopped"` | **`Arrange::NoteEntry`** | Update `score`, `history`, `diagnostics`, `lastEnteredEventId`, advance `cursor` (handling cross-barline Auto-Tie end slot or `GhostEndCursor`); invalidate cached plan; emit `[CoalescedRenderScore, SyncUnloadGuard(isDirty)]` |
| **`Arrange::*`** | `DispatchSucceeded(res)` | `transport === "Playing"` (**Hot-Edit**) | **`Arrange::*` · `Playing`** | Update `score`, `history`, `diagnostics`; emit `[CompileAndHotSwapPlan, CoalescedRenderScore, SyncUnloadGuard(isDirty)]` (**transport never stops**) |
| **`Arrange::*`** | `DispatchFailed(ErrBarOverflow \| DslSyntaxError)` | Always (**SD-3 Error Guard**) | *Unchanged* | **`0` AST, cursor, or history mutation**; set `overflowFeedback` or `dslError`; emit `[TriggerOverflowFlash(600ms) \| RenderStripError, AnnounceAssertive]` |
| **`Arrange::NoteEntry`** | `CancelOrNavigate` (`Esc`) / `PointerClickEvent` / `MoveSelection` | `focusScope === "Canvas"` | **`Arrange::Navigate`** | Form `Selection2D.single(targetEventId)`; emit `[RenderOverlay, ScrollEventIntoView, FocusCanvas]` |
| **`Arrange::Navigate`** | `ExtendSelection` (`Shift+Arrows`, `Shift+K/J`, `W`, `Shift+W`, drag) | Always | **`Arrange::Navigate`** | Normalize single contiguous `Selection2D` (`Event \| VerticalSlice \| VoicePhrase \| RegionBlock`); emit `[RenderOverlay, AnnouncePolite]` (`0` WASM calls) |
| **`Arrange::Navigate`** | `ApplyVoicing` (`I`/`Shift+I`, `[`/`]`) | `CanApplyVoicingTransformSpec` (`>= 3` SATB pitched voices) | **`Arrange::Navigate`** | Emit `[StopPlaybackIfPaused, DispatchCommand(ApplyVoicingTransform{kind, ..., pedalLock})]` (1 atomic `Patch`) |
| **`Arrange::Navigate`** | `TogglePedalLock` (`Shift+P`) | Always | **`Arrange::Navigate`** | Flip session `pedalLock` flag (no AST mutation); emit `[AnnouncePolite]` |
| **`Arrange::Navigate`** | `BatchMutate` (Transpose, Delete, Dynamic, Slur `S`, Tie `T`, Hairpin `<`/`>`) | `selection.eventIds.length >= 1` | **`Arrange::Navigate`** | Emit `[StopPlaybackIfPaused, DispatchCommand(BatchCommand{commands})]` (1 atomic undo step) |
| **`Arrange::*`** | `OpenFocusScope(MiniDslStrip \| InlineTokenEditor \| CommandPalette)` | Always | *Substate preserved* | Set `focusScope`; trap/isolate keyboard; emit `[FocusScopeElement]` |
| **`FocusScope !== Canvas`** | `SubmitDslStrip(input, mode)` | `focusScope === "MiniDslStrip"` | `focusScope = "Canvas"` (on `ok`) | Emit `[StopPlaybackIfPaused, DispatchDslStrip(req)]`; on `ok: true` close strip (or advance bar on `Shift+Enter`) & `FocusCanvas`; on `DslSyntaxError` keep strip open with inline `{column, token, message}` & `0` AST mutation |
| **`FocusScope !== Canvas`** | `Escape` (`CancelFocusScope`) | Always (**Universal Esc**) | `focusScope = "Canvas"` | Discard uncommitted strip/token/modal input (`0` AST mutation); emit `[FocusCanvas]` |
| **`Arrange::*`** | `TogglePosture` (`\`) | Always | **`Rehearse::Unlocked`** | Hide Arrange overlays & Choral Linter; apply current `RehearsalState` CSS Spotlight; emit `[SyncSpotlightCssAttr, SyncMixState, RenderOverlay, AnnouncePolite]` |
| **`Rehearse::Unlocked`** | `TogglePosture` (`\`) | `readOnlyHashLock === false` | **`Arrange::Navigate`** | Clear CSS Spotlight dim (`null`); restore Arrange overlays & Linter; emit `[SyncSpotlightCssAttr(null), RenderOverlay, AnnouncePolite]` |
| **`Rehearse::ReadOnlyHashLock`** | `TogglePosture` (`\`) | `readOnlyHashLock === true` | **`Rehearse::ReadOnlyHashLock`** | Rejected; emit `[AnnouncePolite("Read-only rehearsal link — click Fork to Arrange to edit.")]` |
| **`Rehearse::ReadOnlyHashLock`** | `ForkToArrange` | User clicks `Fork to Arrange` | **`Arrange::Navigate`** | Set `readOnlyHashLock = false`, `posture = "arrange"`, clear URL hash; emit `[ClearLocationHash, SyncSpotlightCssAttr(null), RenderOverlay, FocusCanvas]` |
| **`Rehearse::*`** | `SetSpotlight` (`1..5`/`0`), `SetHardSolo` (`Shift+1..5`), `ToggleMissingOne` (`M`), `SetLoopBracket`, `SetTempoTrainer`, `SetStagePosition` | Always (**0 AST, 0 WASM**) | **`Rehearse::*`** | Update `RehearsalState`; emit `[SyncSpotlightCssAttr, SyncMixState \| SyncLoopBracket \| SyncTempoTrainer \| SyncStagePosition, RenderOverlay]` (`0` `ScoreCorePort` & `0` `EngraverPort` calls) |
| **`Rehearse::*`** | Any mutating action (`A–G`, `R`, `Del`, `Undo`, `Cmd+B`, etc.) | Always | **`Rehearse::*`** | Blocked (`0` `ScoreCorePort` calls); emit `[AnnouncePolite("Rehearse mode is read-only.")]` |
| **Transport: `Stopped` / `Paused`** | `PlayToggle` (`Space`) / `PlayFromStart` (`Shift+Space`) | Score non-empty | **`Playing`** | Emit `[SyncUnlockAudio, CompilePlanIfStale, StartPlayback(target), RenderOverlay]` |
| **Transport: `Playing`** | `PlayheadTick(frame)` | `transport === "Playing"` | **`Playing`** | Emit `[UpdatePlayheadFastPath(frame)]` (**`0` WASM calls, `0` DOM reflows**) |
| **Transport: `Playing`** | `PlayToggle` (`Space`) / `VisibilityHidden` | Always | **`Paused`** | Emit `[PausePlayback, RenderOverlay]` |
| **Transport: `Playing` / `Paused`** | `PlaybackEnded` / `StopRequested` / `Esc` (when playing) | Always | **`Stopped`** | Clear `pausedSec` & `activePlayheadFrame`; emit `[StopPlayback, RenderOverlay]` |
| **Any (except `Booting`)** | `ShareRehearsalLink` | Always | *Unchanged* | Emit `[EncodeAndCopyRehearsalLink(rehearsalParams)]`; on `ErrPayloadTooLarge` surface `.jiwa.json` 1-click download prompt |
| **Any (except `Booting`)** | `ImportMusicXml` / `LoadJson` | `isDirty` checked first | **`Arrange::Navigate`** (on `ok`) | Emit `[StopPlayback, ImportMusicXml \| LoadJson]`; on `ok` surface non-fatal `MusicXMLWarning[]` toast & open `Arrange::Navigate`; on fatal error preserve active score 100% untouched |

---

## 2. Essential Complexity (Pure Domain Core)

All essential business logic resides in `web/src/editor/domain/` as pure TypeScript modules (`strict: true`, `noUncheckedIndexedAccess: true`) importing **only** `../../contracts` and sibling domain modules (`0` browser globals, `0` WASM/Verovio/WebAudio imports, `<= 500` LOC per file).

```text
web/src/editor/domain/
  cursor.ts             # Multistaff CursorPosition VO (partId, staffId, voiceSlot, measureId, offset: Rational | GhostEnd)
  selection2d.ts        # Selection2D VO (Event | VerticalSlice | VoicePhrase | RegionBlock + BatchCommand builders)
  durationSelection.ts  # DurationSelection VO (slots 1..7 + dotted ×3/2 exact Rational)
  shadowRhythm.ts       # ShadowRhythmPolicy Strategy (Soprano Voice 1 skeleton + override/auto-resume)
  chordStack.ts         # ChordStackSession VO (S->A->T->B vertical chord-stack progression + cumulative pitches)
  rehearsalState.ts     # RehearsalState VO (Spotlight, HardSolo, MissingOne, 2D Stage, Loop, TempoTrainer, URL hash params)
  specifications.ts     # Composable Specification<T> predicates (posture, hot-edit, voicing, custom meter, dirty guard)
  actions.ts            # Typed EditorAction union, FocusScope, EditorPosture, TransportLifecycle, EditorSnapshot
  effects.ts            # Declarative EditorEffect union (Core, Engraver, Playback, Spotlight CSS, File/Hash, UI)
  keyIntentPolicy.ts    # Pure 4-Scope Collision-Free KeyIntentPolicy Strategy
  editorSession.ts      # EditorSession Aggregate Root (canonical_path in docs/ontology.cue, < 450 LOC)
  overlayProjector.ts   # OverlayProjector & PlayheadInterpolationStrategy (Arrange + Rehearse + Linter + Loop + Playhead)
  hitTestIndex.ts       # SpatialHitTestIndex VO (EventHitBox, mNumBBox, StaffHitBox, 2D drag-select rect)
  ports.ts              # Segregated consumer-owned interfaces (ISP: strictly <= 4 methods each; DIP)
```

### Pure Module Responsibilities & Invariants

1. **`CursorPosition` (`cursor.ts`):**
   - Evolves Epic 1's single-staff cursor to full multistaff coordinates: `{ kind: "slot", partId, staffId, voiceSlot: 0 | 1, voiceId, measureId, offset: Rational }` or `{ kind: "ghost-end", partId, staffId, voiceSlot: 0 | 1 }`.
   - Uses shared-kernel `Rational` from `../../contracts` exclusively.
   - Behavioral methods: `isGhostEnd()`, `resolveEventAt(score)`, `advanceAfterInsert(score, measureId, offset, duration)` (supports multi-bar advancement after Flow Auto-Tie!), `stepEvent(score, eventId, delta)`, `stepMeasure(score, eventId, delta)`, `stepStaff(score, staffId, measureIndex, offset, delta: -1 | 1)` (`K`/`J` staff traversal landing on the event overlapping `offset`), `toggleVoiceSlot(score)` (`V`), `findEventById(score, eventId)` (searches all parts/staves/voices), `findTiedContinuationIds(score)` (returns `ReadonlySet<string>` of `Tie.EndEventID`s).

2. **`Selection2D` (`selection2d.ts`):**
   - Immutable Value Object enforcing a **single contiguous 2D rectangle** (never disjoint multi-cursors, `AC-7`):
     - `kind: "event" | "vertical-slice" | "voice-phrase" | "region-block"`
     - Coordinates: `{ anchorStaffIdx, extentStaffIdx, startMeasureIdx, startOffset: Rational, endMeasureIdx, endOffset: Rational, voiceSlot: 0 | 1 }`.
   - Behavioral methods:
     - `static single(score, eventId)`, `static verticalSlice(score, measureId, offset)` (`W` — selects SATB vocal staves at `(measureId, offset)`), `static voicePhrase(score, staffId, measureId, voiceSlot)` (`Shift+W`).
     - `extendHorizontal(score, delta)` (`Shift+Left/Right`), `extendVertical(score, delta)` (`Shift+K/J`), `expandToRect(score, staffIds, startEvent, endEvent)` (pointer drag).
     - `resolveEventIds(score): readonly string[]`, `resolveVocalSliceInfo(score): { measureId, offset, pitchedVocalCount, eventIds } | null` (excludes Piano, rests, and tied continuations for Voicing Transforms).
     - `buildTransposeBatch(score, mod): Command`, `buildDeleteBatch(score): Command`, `buildDynamicBatch(score, level): Command`, `buildSlurOrHairpinCommand(score, kind): Command | null`.

3. **`DurationSelection` (`durationSelection.ts`):**
   - Immutable Value Object `{ slot: "1" | "2" | "3" | "4" | "5" | "6" | "7", dotted: boolean }`.
   - `resolveFraction(activeTimeSig)` computes exact `Rational`: `"1" -> 1/32`, `"2" -> 1/16`, `"3" -> 1/8`, `"4" -> 1/4`, `"5" -> 1/2`, `"6" -> 1/1`, `"7" -> Rational.of(1, activeTimeSig.beatType)`; when `dotted === true`, multiplies by `Rational.of(3, 2)` (e.g., `1/4` dotted = `3/8`, `1/2` dotted = `3/4`).
   - `withSlot(slot)`, `withDottedToggled()`, `label(activeTimeSig)`.

4. **`ShadowRhythmPolicy` (`shadowRhythm.ts`):**
   - Pure Strategy computing Homophonic Shadow Rhythm (`AC-8`):
     - `isEligible(score, posture, arrangeMode, cursor)`: true iff `posture === "arrange"`, `arrangeMode === "NoteEntry"`, `cursor.kind === "slot"`, `cursor.voiceSlot === 0`, cursor's part role `∈ {"alto", "tenor", "bass"}`, target event at cursor is `kind === "rest"`, and Soprano (`role === "soprano"`, `voiceSlot === 0`) has a pitched `note` starting at the exact same `(measureId, offset)`.
     - `projectBarStems(score, cursor, manualOverrideOffset)`: returns `ShadowStemSpec[]` for every Soprano note in `cursor.measureId` at `>= cursor.offset` with `opacity: 0.55` on the active slot and `opacity: 0.30` on remaining slots.
     - `resolveEntryDuration(score, cursor, stickyDuration, manualOverride)`: adopts Soprano's exact `Rational` duration when eligible and no manual duration override is active at the current slot; automatically clears `manualOverride` once the cursor reaches the next aligned Soprano onset (`AC-8` Mutant 1 protection).

5. **`ChordStackSession` (`chordStack.ts`):**
   - Immutable Value Object managing `X` Vertical Chord-Stack (`S -> A -> T -> B`):
     - Tracks `{ measureId, offset: Rational, staffOrder: readonly string[], currentIndex: number, accumulatedMidi: readonly number[] }`.
     - `advanceWithPitch(score, enteredMidi)` appends `enteredMidi` for cumulative `AuditionChord`, steps `currentIndex + 1`, and signals `completedVerticalColumn` when the final vocal staff is filled so `EditorSession` advances the beat and resets to Soprano.

6. **`RehearsalState` (`rehearsalState.ts`):**
   - Immutable Value Object encapsulating all zero-AST-mutation rehearsal state:
     - `mixState: MixState` (`full | spotlight | hard-solo | missing-one`, `focusedPartId`, `mutedPartIds`).
     - `stagePositions: ReadonlyMap<string, StagePosition>` initialized to exact Choral Arc defaults (`soprano: {0.22, 0.20}`, `alto: {0.78, 0.20}`, `tenor: {0.35, 0.65}`, `bass: {0.65, 0.65}`, `piano: {0.50, 0.85}`).
     - `loopBracket: LoopBracket | null`, `tempoTrainer: TempoTrainerConfig` (default `{ rateBps: 10000, rampStepBps: 0 }`, clamped `[5000..12500]`, ramp cap `10000`), `readOnlyHashLock: boolean`.
   - Behavioral methods:
     - `withSpotlight(partId)`, `withHardSolo(partId)`, `withToggleMissingOne(partId)`, `withFullMix()`, `withToggleArrangeMute(partId)`.
     - `withLoopBracket(loop)`, `withTempoRate(rateBps)`, `withRampToggle(enabled)`, `withStagePosition(partId, pos)` (clamps `x, y ∈ [0, 1]`).
     - `resolveSpotlightStaffN(score, staffNByStaffId): number | null` — returns `staffN` when `mode === "spotlight" || mode === "hard-solo"`; returns **`null`** for `full` AND **`missing-one`** (because Missing-One keeps the muted target part `100%` visually visible, `AC-15`!).
     - `toRehearsalLinkParams(score): RehearsalLinkParams` and `static fromRehearsalLinkParams(score, params): RehearsalState` (normalizes both shorthand `"s"|"a"|"t"|"b"|"pno"|"all"` and full role names `"soprano"|"alto"|"tenor"|"bass"|"piano"|"all"` so `#s=...&focus=alto` and `focus=a` hydrate identically).

7. **`KeyIntentPolicy` (`keyIntentPolicy.ts`):**
   - Pure Strategy implementing the **4-Scope Collision-Free Keymap** (`02b` Decision 1, `AC-6`):
     - Signature: `resolve(ev: KeyEventDTO, ctx: { posture: EditorPosture; arrangeMode: ArrangeInputMode; focusScope: FocusScope; readOnlyHashLock: boolean }): KeyIntentResult`.
     - **Scope Isolation Rules:**
       - `MiniDslStrip` / `InlineTokenEditor` / `CommandPalette`: ignores **all** keys (including `Space` and `A–G`) except `Escape` (`CancelFocusScope`) — plus `Cmd/Ctrl+K` toggling `CommandPalette` closed.
       - Rejects **all `ev.altKey` bindings** (`0` `Alt+*` shortcuts anywhere in Epic 2).
       - Rejects **`Shift+A..G`** from triggering tools (note: `Shift+M`, `Shift+P`, `Shift+W`, `Shift+I` are outside `A..G`, so `A..G` pitch keys never collide even with sticky Shift/CapsLock!).
     - **`Canvas` · `Arrange` Bindings:** `A–G` (`EnterPitch`), `R` (`EnterRest`), `1..7` + `Numpad1..7` (`SelectDuration`), `.` (`ToggleDotted`), `=`/`+`/`-`/`0` (`SetAccidental`), `Arrows` & `Shift+Arrows` & `Cmd/Ctrl+Left/Right` & `Home`/`End`, `K`/`J` & `Shift+K/J` (staff nav/extend), `W`/`Shift+W` (`VerticalSlice`/`VoicePhrase`), `N`/`Enter` (`NoteEntry`), `X` (`ToggleChordStack`), `V` (`CycleVoiceSlot`), `T` (`ToggleTie`), `S` (`ToggleSlur`), `<`/`>` (`AddHairpin`), `I`/`Shift+I` (`CycleVoicingInversion`), `[`/`]` (`SetVoicingSpread`), `Shift+P` (`TogglePedalLock`), `Shift+M` (`ToggleArrangeStaffMute`), `` ` `` (`OpenMiniDslStrip("note")`), `L` (`OpenMiniDslStrip("lyric")`), `\` (`TogglePosture`), `Space`/`Shift+Space`, `Cmd/Ctrl+K`, `Cmd/Ctrl+Z`/`Shift+Z`/`Y`, `Cmd/Ctrl+B`/`Backspace`, `Cmd/Ctrl+S`/`O`, `?`, `Esc`.
     - **`Canvas` · `Rehearse` Bindings:** `1..5` (`SetSpotlightByIndex`), `0` (`SetFullMix`), `Shift+1..5` (`SetHardSoloByIndex`), `M` (`ToggleMissingOne`), `L` (`ToggleLoopBracket`), `Space`/`Shift+Space`/`Esc` (Transport), `\` (`TogglePosture`), `Cmd/Ctrl+K`, `?`. All Arrange editing keys emit `RejectedInRehearse` (`0` mutations).

8. **`OverlayProjector` & `PlayheadInterpolationStrategy` (`overlayProjector.ts`):**
   - Computes immutable `PageOverlayModel[]` in normalized SVG `viewBox` space:
     - **Arrange-Only Elements** (strictly `[]`/`null` when `posture === "rehearse"` — `AC-12`):
       - `NoteEntry`/`ChordStack` caret (`#2563EB`), Ghost `+` slot, `ErrBarOverflow` amber preview.
       - `Selection2D` bounding pill(s) (`#2563EB` tint) covering `Event`, `VerticalSlice`, `VoicePhrase`, or `RegionBlock`.
       - `ShadowRhythmOverlay[]`: faint guide stems (`opacity: 0.55` active slot, `0.30` remaining bar slots) anchored at Soprano onset X positions projected onto the target `StaffHitBox`.
       - `TessituraHalo[]`: amber halos (`#F59E0B` / `#FFFBEB`) centered at `(hit.anchorX, hit.noteheadCenterY)` for every `TESSITURA_*` diagnostic (`pointer-events: none`).
       - `VoiceLeadingHairline[]`: dashed `#DC2626` polylines connecting `[u1, l1, u2, l2]` or `[u, l]` noteheads for `PARALLEL_FIFTH`, `PARALLEL_OCTAVE`, `VOICE_CROSSING` — emitted **only** when the diagnostic's `eventIds` intersect `hoveredEventId` or active `Selection2D` (`AC-12`).
     - **Shared / Rehearse Elements:**
       - `LoopBracketOverlay`: horizontal bracket spanning `[startMeasure.bbox.x .. endMeasure.contentEndX]` above `staffTop` aligned with `mNumBBox` (`AC-16`).
       - `PlayheadGeometry` (`projectPlayheadFastPath`): reads `frame.activeEventIdsByStaff` (fallback `frame.activeEventId`) and `MeasureHitBox` to span `system.bbox.y` (`topmost staffTop - 12 .. bottommost staffBottom + 12`), interpolating strictly within the active system (`endX = nextHit.anchorX` if same page & system, else `measureHit.contentEndX`).

9. **`SpatialHitTestIndex` (`hitTestIndex.ts`):**
   - Pure Value Object providing `hitTestEvent(pageIndex, x, y, rendered)`, `hitTestMeasureNumber(pageIndex, x, y, rendered)` (for Loop Bracket drag on `mNumBBox`), `hitTestStaff(pageIndex, x, y, rendered)`, and `selectEventsInRect(pageIndex, rect, rendered)` (for pointer 2D drag selection). Executes 100% in pure JS with `0` DOM or WASM calls.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser DOM, SVG rendering, CSS styling, clipboard/file I/O, hash listeners, and composition wiring live under `web/src/editor/adapters/`, `web/src/styles/`, and `web/src/main.ts`.

```text
web/
  index.html                           # Minimal static SPA shell (0 external fonts/CDNs)
  src/
    contracts/                         # FROZEN cross-domain types & ports (verbatim from 04a Section 6.4)
      rational.ts                      # Shared Kernel Rational VO (docs/ontology.cue)
      score.ts                         # v2.0 ScoreDTO, PartRole, ClefKind, LyricDTO, SpanDTO
      errors.ts                        # 16 DomainErrorCode variants
      commands.ts                      # 25 Command variants (BatchCommand, ApplyVoicingTransform, etc.)
      lint.ts                          # LintCode, LintSeverity, LintDiagnostic
      interop.ts                       # DslStripRequest, DslSyntaxError, MusicXMLWarning, RehearsalLinkParams
      ports.ts                         # ScoreCorePort, ScoreDelta, MeasurePatch, DispatchResult
      engraver.ts                      # EngraverPort, RenderedScore, EventHitBox(+noteheadCenterY), MeasureHitBox(+mNumBBox), StaffHitBox, SystemHitBox
      playback.ts                      # PlaybackPort, PlaybackPlan, PlayheadSpan, MeasureSpan, MixState, StagePosition, LoopBracket, TempoTrainerConfig
      index.ts                         # Barrel export
    styles/
      tokens.css                       # 03b-design.md tokens (--header-height: 36px, --spotlight-dim: 0.28, --lint-amber, etc.)
      editor.css                       # Chrome Detox 36px header, Continuous Flow viewport, Micro-HUD, Strip, Linter rail, Rehearse Dock, Mobile 390x844
    editor/
      domain/                          # Pure Essential Complexity (Section 2 — 0 DOM/WASM, <= 500 LOC/file)
      adapters/
        editorShell.ts                 # Effect runner, rAF render coalescing, hot-swap wiring, #s=... hydration, read-only metrics
        chromeHeaderView.ts            # 36px header (<= 6 controls): File menu, Arrange|Rehearse pill, Transport, Share, Cmd+K, ?
        onCanvasTokenView.ts           # Clickable score header/inline tokens (Title, Composer, Key, Time/Pickup, BPM, Clef badge)
        cursorMicroHudView.ts          # ~28px contextual cursor Micro-HUD pill (NoteEntry/ChordStack/Selection/Voicing)
        miniDslStripView.ts            # 1-line ` / L Mini-DSL & Lyric Strip with inline syntax error highlight
        rehearseDockView.ts            # Desktop + Mobile 390x844 Rehearsal Dock (S/A/T/B pills, Loop, Tempo Trainer, 140x80px 2D Stage)
        choralLinterRailView.ts        # Non-blocking Arrange Linter rail/counter (0 visible nodes in Rehearse)
        commandPaletteView.ts          # Cmd+K searchable command palette modal (focus-trapped, Esc -> Canvas)
        shortcutModalView.ts           # ? 2-column collision-free shortcut legend modal (focus-trapped, Esc -> Canvas)
        emptyPresetView.ts             # Clean Empty State launcher (SATB Choir, SATB+Piano, Single Melody, Import, Abide With Me)
        importErrorBannerView.ts       # Dismissible inline error & MusicXML warning toast/banner
        sheetViewport.ts               # Continuous Flow / Paginated SVG viewport, CTM hit-test, 2D drag, mNum loop drag, CSS Spotlight attr
        svgOverlayRenderer.ts          # Unified-viewBox <svg class="jiwa-overlay"> (pre-allocated 60fps playhead, Shadow Rhythm, Linter, Loop)
        browserFileAdapter.ts          # .jiwa.json & .musicxml download/upload, clipboard #s=... copy, beforeunload dirty guard
        domFocusAdapter.ts             # 4-scope focus controller, Canvas focus-return (preventScroll: true), hash clearing
    main.ts                            # Thin composition root wiring WasmScoreCoreClient, VerovioEngraver, WebAudioPlayer
  e2e/                                 # Offline Playwright E2E specs mapped 1-to-1 to 03c-test-fixtures.md (AC-1..AC-20)
```

### Key Adapter Mechanics

1. **`EditorShell` (`editorShell.ts`):**
   - **Boot Hydration (`Flow D`):** After `Promise.all([coreLife.init(), engraverPort.init()])`, inspects `window.location.hash`. If `#s=` is present, dispatches `BootWithHash(hash)` -> calls `ScoreInteropPort.decodeRehearsalLink(hash)` -> hydrates `Rehearse::ReadOnlyHashLock`, applies `focus`/`loop`/`rate` to `PlaybackRehearsePort` + CSS Spotlight, compiles `PlaybackPlan`, and renders once. Otherwise boots into `EmptyPresetPicker` or active score (`?demo=...` / `?preset=...`).
   - **Coalesced `rAF` Engraving:** Marks `renderScheduled = true` and runs at most **1** `EngraverPort.render(score, opts)` per `requestAnimationFrame` on rapid edit bursts (or synchronously when flushed in deterministic unit tests), respecting `layoutMode: "continuous" | "paginated"` and mobile `390px` auto-fit scale.
   - **Hot Edit-While-Playing (`Flow B`):** When `CompileAndHotSwapPlan` executes, invokes `queryPort.compilePlayback()` (recording `lastHotEditCompileMs`), caches `nextPlan`, and calls `pbPlan.hotSwapPlan(nextPlan)` without calling `stop()` or `pause()`.
   - **`0ms` CSS Spotlight (`Flow C`):** `SyncSpotlightCssAttr(staffN)` calls `viewport.setSpotlightStaff(staffN)` which toggles `data-spotlight-staff="${staffN}"` on the score container (`< 1ms`, **`0` calls to `EngraverPort.render()`**).
   - **Synchronous Audio Unlock:** Inside `keydown` (`Space`/`Shift+Space`) and Play/mobile tap pointer handlers, executes `pbCtrl.unlock()` synchronously before any `await`.
   - **Read-Only Telemetry (`window.__jiwaMetrics`):** Exposes frozen numeric counters (`wasmCallsInRaf`, `wasmCallsInHover`, `verovioRendersOnSpotlight`, `lastRenderDurationMs`, `lastHotEditCompileMs`, `lastKeystrokeToPaintMs`) for Playwright E2E assertions (`AC-5`, `AC-14`, `AC-15`, `AC-16`) with zero mutable AST exposure.

2. **`ChromeHeaderView` (`chromeHeaderView.ts`, `36px` Chrome Detox):**
   - Fixed height `36px` (`<= 40px` ceiling, `AC-6`), strictly **`<= 6` top-level controls**:
     1. `jiwa` brand + File menu dropdown (New `SATB Choir` / `SATB + Piano` / `Single Melody`, Open `.jiwa.json`, Save `.jiwa.json`, Import `.musicxml`, Export `.musicxml`, Print/PDF `paginated` toggle, Undo/Redo) + Dirty indicator dot.
     2. Posture segmented toggle (`Arrange | Rehearse`, or `Rehearse (Read-Only)` badge + `Fork to Arrange` CTA when `readOnlyHashLock === true`).
     3. Compact Transport (`Play/Pause` button + `Bar M.B` readout).
     4. `Share #s=` button (`EncodeAndCopyRehearsalLink` with `.jiwa.json` download fallback on `ErrPayloadTooLarge`).
     5. `Cmd+K` Command Palette chip.
     6. `?` Shortcut Legend button.
   - Enforces the **Focus-Return Contract** (`uiPort.focusCanvas()`) on every menu action and button click.

3. **`RehearseDockView` (`rehearseDockView.ts`) & Mobile `390×844` Responsive Layout:**
   - Desktop: centered floating bottom Rehearse Dock when `posture === "rehearse"` containing `S / A / T / B (/ Pno)` Part Pills (`Click` Spotlight, `Shift+Click` Hard Solo, `M` Missing-One mute badge, `aria-pressed` & `aria-label="Mute <Part>"`), Loop Bracket pill (`Bars M..N` / clear), Tempo Trainer (`75% | 90% | 100% | +5%/loop`), and `140×80px` interactive **2D Acoustic Choir Stage** (pointer-draggable `S/A/T/B` tokens mapping `(x, y) ∈ [0..1]²` to `PlaybackRehearsePort.setStagePosition`).
   - Mobile (`<= 767px`, verified at `390×844`, `AC-17`): compact top bar (`Title | Focus | Loop`), auto-zoomed score viewport, and pinned bottom **Rehearsal Dock** where every transport, tempo, loop, and `S/A/T/B` button has minimum **`44×44px`** tap targets.

4. **`SheetViewport` & `SvgOverlayRenderer` (`sheetViewport.ts`, `svgOverlayRenderer.ts`):**
   - CSS Spotlight rule in `editor.css`:
     ```css
     .jiwa-sheet[data-spotlight-staff] g.staff[data-n],
     .jiwa-sheet[data-spotlight-staff] [data-staff] { opacity: var(--spotlight-dim); transition: opacity 120ms ease; }
     .jiwa-sheet[data-spotlight-staff="1"] g.staff[data-n="1"],
     .jiwa-sheet[data-spotlight-staff="1"] [data-staff="1"],
     /* ...repeated deterministically for staffN 1..6 */ { opacity: 1; }
     ```
   - Unified-`viewBox` `<svg class="jiwa-overlay">` has `pointer-events: none` globally so Amber Tessitura Halos, Voice-Leading Hairlines, Shadow Rhythm stems, and Selection pills **never** intercept clicks on underlying noteheads (`AC-12` Mutant 1 protection).
   - Pointer gestures on `.jiwa-page`:
     - `pointerdown` on `mNumBBox` initiates Bar-Range Loop Bracket drag `[startBar..endBar]`.
     - `pointerdown` + drag on score staff forms a contiguous `Selection2D` (`RegionBlock` / `VoicePhrase`).
     - `pointermove` updates `hoveredEventId` purely from `SpatialHitTestIndex` (`0` WASM calls) to reveal voice-leading hairlines on hover.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Frozen Cross-Domain Contracts (`web/src/contracts/*`)

`editor-ui` updates `web/src/contracts/` verbatim from `04a-trd-i-c4.md` Section 6.4 (`score.ts`, `errors.ts`, `commands.ts`, `lint.ts`, `interop.ts`, `ports.ts`, `engraver.ts`, `playback.ts`, `index.ts`) while keeping `web/src/contracts/rational.ts` as the single ontology-registered Shared Kernel `Rational` value object (extending `Rational` with zero breaking changes).

### 4.2 Segregated Consumer-Owned Interfaces (`web/src/editor/domain/ports.ts`)

Every interface strictly obeys **ISP (`<= 4` methods per interface)** and **DIP (`editor-ui/domain` owns all ports)**. Full cross-domain contracts (`ScoreCorePort`, `EngraverPort`, `PlaybackPort`) structurally satisfy these segregated slices with zero wrapper boilerplate:

```ts
// web/src/editor/domain/ports.ts — EVERY interface strictly <= 4 methods (ISP + DIP)

import type {
  AudioBackendMode, Command, DispatchResult, DslStripRequest, EngraverOptions,
  EnsemblePreset, HistoryMeta, LintDiagnostic, LoopBracket, MixState,
  MusicXMLWarning, PlaybackPlan, PlayheadFrame, RehearsalLinkDecodeResult,
  RehearsalLinkEncodeResult, RehearsalLinkParams, RenderedScore, ScoreDTO,
  StagePosition, TempoTrainerConfig, TransportState, PartRole,
} from "../../contracts";
import type { PageOverlayModel, PlayheadGeometry } from "./overlayProjector";

/** 1. Command & DSL mutation slice of ScoreCorePort (4 methods) */
export interface CommandDispatcherPort {
  dispatch(cmd: Command): DispatchResult;
  parseDslAndApply(req: DslStripRequest): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
}

/** 2. Read, lint & playback compilation slice of ScoreCorePort (4 methods) */
export interface ScoreQueryPort {
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  lint(): readonly LintDiagnostic[];
  compilePlayback(options?: { readonly humanize?: boolean }): PlaybackPlan;
}

/** 3. Preset & JSON persistence slice of ScoreCorePort (4 methods) */
export interface ScorePersistencePort {
  newPreset(preset: EnsemblePreset): DispatchResult;
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  markClean(): HistoryMeta;
}

/** 4. MusicXML & JW1 Rehearsal Link interop slice of ScoreCorePort (4 methods) */
export interface ScoreInteropPort {
  importMusicXml(rawXml: string): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };
  exportMusicXml(): string;
  encodeRehearsalLink(params: RehearsalLinkParams): RehearsalLinkEncodeResult;
  decodeRehearsalLink(hash: string): RehearsalLinkDecodeResult & {
    readonly history?: HistoryMeta;
    readonly diagnostics?: readonly LintDiagnostic[];
  };
}

/** 5. Lifecycle bootstrap slice (2 methods) */
export interface AsyncLifecyclePort {
  init(): Promise<void>;
  dispose(): void;
}

/** 6. EngraverPort consumer contract (3 methods) */
export interface ScoreEngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}

/** 7. Transport control slice of PlaybackPort (4 methods) */
export interface PlaybackControlPort {
  unlock(): void; // MUST run synchronously inside DOM user gesture
  play(fromSec?: number): Promise<void>;
  pause(): number;
  stop(): void;
}

/** 8. Playback plan & hot-swap slice (4 methods) */
export interface PlaybackPlanPort {
  loadPlan(plan: PlaybackPlan): void;
  hotSwapPlan(plan: PlaybackPlan): void;
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
}

/** 9. Rehearse mixer, stage, loop & tempo-trainer slice (4 methods) */
export interface PlaybackRehearsePort {
  setMixState(mix: MixState): void;
  setStagePosition(partId: string, pos: StagePosition): void;
  setLoopBracket(loop: LoopBracket | null): void;
  setTempoTrainer(config: TempoTrainerConfig): void;
}

/** 10. Cumulative chord-stack audition slice (1 method) */
export interface PlaybackAuditionPort {
  auditionChord(pitches: readonly number[], partRole?: PartRole): void;
}

/** 11. Playback observer subscription slice (4 methods) */
export interface PlaybackObserverPort {
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onRateChange(cb: (rateBps: number) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
}

/** 12. Sheet & unified-viewBox SVG overlay adapter contract (4 methods) */
export interface SheetOverlayViewPort {
  mountPages(rendered: RenderedScore): void;
  renderOverlays(models: readonly PageOverlayModel[]): void;
  updatePlayhead(geometry: PlayheadGeometry | null): void;
  setSpotlightStaff(staffN: number | null): void;
}

/** 13. Viewport scroll coordination slice (1 method) */
export interface ViewportScrollPort {
  scrollToPoint(pageIndex: number, viewBoxY: number): void;
}

/** 14. Local file I/O, clipboard & dirty unload guard contract (4 methods) */
export interface BrowserFilePort {
  downloadTextFile(filename: string, content: string, mimeType: string): void;
  pickTextFile(accept: string): Promise<{ readonly name: string; readonly content: string } | null>;
  copyToClipboard(text: string): Promise<boolean>;
  setDirtyUnloadGuard(isDirty: boolean): void;
}

/** 15. Focus isolation, confirmation & hash control contract (4 methods) */
export interface UiInteractionPort {
  focusCanvas(): void;
  isEditingTextInput(target: EventTarget | null): boolean;
  confirmDiscardUnsaved(): boolean;
  clearLocationHash(): void;
}
```

### 4.3 Frozen 25-Command Union Alignment (`web/src/contracts/commands.ts`)

`web/src/contracts/commands.ts` freezes all 14 Epic 1 commands (with optional `partId?`, `staffId?`, `voiceSlot?`, `autoTie?: boolean` extensions preserving Epic 1 backward compatibility) plus all 11 Epic 2 commands from `04a-trd-i-c4.md` Section 6.3 (`BatchCommand`, `InitEnsemblePreset`, `AddPart`, `RemovePart`, `SetStaffClef`, `AddVoice`, `RemoveVoice`, `SetEventLyrics`, `AddSpan`, `RemoveSpan`, `ApplyVoicingTransform`).

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Concrete Enforcement in `editor-ui` |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Pinned Vite 6, TypeScript 5.8, Vitest 3, and Playwright in `web/package.json` + `web/package-lock.json`. Zero runtime UI frameworks (no React/Redux), zero CDN fonts/CSS; gzipped `web/src/` JS + CSS budget **`<= 100 KB`** (excluding vendor WASM/audio). |
| **III. Config** | All runtime configuration (`pageWidthPx`, `scale`, `layoutMode`, `overflowFlashMs`, `audioMode` from `?audio=synth`, `initialHash` from `window.location.hash`, `viewportWidth`) is parsed once into an immutable `EditorConfig` in `web/src/main.ts` and injected into `EditorShell` — zero scattered `location` or global reads inside domain/view modules. |
| **IV & V. Backing Services / Build-Release-Run** | Static Vite bundle (`dist/`) runs identically in local dev, static production hosting, and offline Playwright CI (all non-localhost URLs aborted via `page.route`, `AC-20`). |
| **VI. Stateless Processes** | `web/src/editor/domain/` contains 100% pure, deterministic reducers and value objects; transient UI state lives in `EditorSession` memory; durable score state lives solely in `.jiwa.json` v2.0, `.musicxml`, or `#s=1.<JW1>` fragments. |
| **IX. Disposability** | `EditorShell.dispose()` deterministically detaches `keydown`, `visibilitychange`, `hashchange`, `resize`, and `beforeunload` listeners, cancels `rAF` coalescing & overflow timers, disconnects `IntersectionObserver`s, unsubscribes all `PlaybackObserverPort` hooks, and calls `dispose()` on core/engraver/playback adapters (`0` leaks across repeated mount/unmount cycles). |
| **XI. Structured Logs & Observability** | Zero `console.log` spam; deterministic read-only telemetry counters (`window.__jiwaMetrics`) + structured ARIA `role="status"` (`aria-live="polite"`) and `aria-live="assertive"` announcements. |
| **12-Factor Agent Alignment** | Explicit pure state transitions (`EditorAction -> EditorEffect[]`), stable `NodeID`s (`p_`, `s_`, `m_`, `v_`, `e_`, `t_`, `sl_`, `dyn_`, `hp_`) mirrored in hit-maps and DOM attributes, and clean `OverlayProjector` seam ready for Epic 3 ghost-note diffs and Epic 4 *notasi angka* lens without modifying `EditorSession`. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in `web/src/editor/domain/` encapsulates rich domain behavior and enforces invariants internally (**zero anemic 0-method data structs**):

- **Aggregate Root (`EditorSession` in `web/src/editor/domain/editorSession.ts`):** Owns the complete transactional consistency of posture (`arrange | rehearse`), substate (`Booting | EmptyPresetPicker | NoteEntry | ChordStack | Navigate`), transport (`Stopped | Playing | Paused`), 4-scope `focusScope`, cursor, 2D selection, Shadow Rhythm override state, Chord-Stack session, RehearsalState, diagnostics, and error banners. Exposes zero public mutable fields; all transitions pass through `applyAction(action)` or `handleDispatchResult(origin, res, score)` preserving read-only Rehearse locks, hot-edit vs. paused-stop guards, and zero-mutation error preservation.
- **Value Objects (`Rational`, `CursorPosition`, `Selection2D`, `DurationSelection`, `ChordStackSession`, `RehearsalState`, `SpatialHitTestIndex`):** Immutable, self-validating domain values encapsulating exact operations (`Rational.add/mul/effectiveCapacity`, `CursorPosition.advanceAfterInsert/stepStaff`, `Selection2D.extendHorizontal/extendVertical/buildTransposeBatch`, `DurationSelection.resolveFraction/withDottedToggled`, `RehearsalState.resolveSpotlightStaffN/fromRehearsalLinkParams`, `SpatialHitTestIndex.hitTestEvent/hitTestMeasureNumber/selectEventsInRect`).
- **Specification Pattern (`Specification<T>` in `web/src/editor/domain/specifications.ts`):** Composable typed predicates (`interface Specification<T> { isSatisfiedBy(candidate: T): boolean; and(other: Specification<T>): Specification<T>; or(other: Specification<T>): Specification<T>; not(): Specification<T>; }`) governing critical domain rules:
  - `CanMutateInPostureSpec` (`posture === "arrange" && !readOnlyHashLock`)
  - `CanHotEditWhilePlayingSpec` (`posture === "arrange" && transport === "Playing"`)
  - `RequiresStopBeforeEditSpec` (`transport === "Paused"`)
  - `IsGhostEndAppendSpec` (`posture === "arrange" && arrangeMode === "NoteEntry" && cursor.isGhostEnd()`)
  - `CanApplyVoicingTransformSpec` (`posture === "arrange" && pitchedVocalCount >= 3`)
  - `IsArrangeOnlyOverlayVisibleSpec` (`posture === "arrange"`)
  - `IsValidCustomMeterSpec` (`Integer(beats) >= 1 && Integer(beatType) >= 1`)
  - `RequiresDirtyDiscardConfirmSpec` (`history.revision !== history.cleanRevision`)
- **Strategy / Policy Pattern (`KeyIntentPolicy`, `ShadowRhythmPolicy`, `PlayheadInterpolationStrategy`):** Isolates the 4-scope collision-free keymap, Homophonic Shadow Rhythm adoption/override/auto-resume logic, and system-wrap-safe multi-staff playhead interpolation from DOM event handlers and SVG rendering.
- **Declarative Command / Effect Pattern (`EditorAction` & `EditorEffect`):** Decouples pure state-transition decisions (`EditorSession`) from side-effect execution (`EditorShell`), enabling full replay of *Abide With Me*, *Homophonic Shadow Rhythm*, *Voicing Transforms*, *Hot-Edit*, and *Rehearsal Link* lifecycles in pure Node Vitest in `< 15ms`.
- **Factory & Segregated Consumer Ports (`EditorSessionFactory` + `ports.ts`):** `EditorSessionFactory.createBooting(config)` constructs valid initial aggregates; 15 ISP-segregated ports (`<= 4` methods each) enforce strict Dependency Inversion across `score-core`, `engraver`, `playback`, and browser UI adapters.
