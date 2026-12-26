# 05a. TRD II — Domain & Essential Complexity Design (`web-editor-rhythm`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Domain:** `web-editor-rhythm` (Wave 3 — `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required), Wave 1 `score-core` & `engraver-mei` TRD IIs (`approved`), Wave 2 `musicxml-playback` TRD II (`approved`)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a` -> `02b` -> `01` -> `false`: grace-note and tuplet editing dispatches atomic commands through the existing `EditorSession` `Arrange <-> Rehearse` state machine without adding new postures, substates, focus scopes, or transport lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` imports `web_contracts` only; `web_playback` and `web_core_client` import `web_contracts` only; `jiwa-wasm` compiles pure `pkg/core/**` with zero external deps)  
> **Owner:** `tech-lead-domain` (`web-editor-rhythm`)  
> **Downstream Consumers:** `swe-agent` (`web-editor-rhythm`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-11`, `AC-12`, `AC-13`, `AC-14` (`F-11A`–`F-11C`, `F-11N1`–`F-11N2`, `F-12A`–`F-12C`, `F-12N1`–`F-12N4`, `F-13A`–`F-13D`, `F-13N1`, `F-14A`, `F-14N1`; Mutants `M-10`, `M-22`, `M-23`, `M-24`)

---

## In Three Sentences

Wave 3 completes the vertical slice by wiring Wave 1 (`score-core`, `engraver-mei`) and Wave 2 (`musicxml-playback`) into the browser WASM bundle, playback plan validator, and keyboard-first Web editor. Today `web/src/contracts/commands.ts` lacks the four grace/tuplet commands, `CursorPosition`, `Selection2D`, `ShadowRhythmPolicy`, and `OverlayProjector` misbehave on zero-duration grace events, and `editorSession.ts` sits at `499/500` LOC with only `1` line of headroom. This design adds the four command contracts, rebuilds cache-busted `jiwa-core.wasm` under `2.5 MB` gzip-9 with byte-identical CLI parity and `planValidation.ts` checks across five showcase scores, fixes every zero-duration editor path, extracts pure `graceTupletPolicy.ts` to keep `editorSession.ts <= 485` LOC, wires collision-free `/`, `P`, `Shift+N`, `Y`, `Shift+Y` shortcuts plus `Cmd+K` / `?` / Micro-HUD badges (turning `pillar:editor-commands` green), and locks end-to-end verification in Playwright `ac24-grace-notes-and-tuplets.spec.ts`.

### At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**` |
| **Must Never Touch** | `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `Makefile`, `go.{mod,sum}` |
| **New Pure Core Module** | `web/src/editor/domain/graceTupletPolicy.ts` (`GraceTupletPolicy`, `GraceTupletBadgeSpec`) |
| **Zero-Duration Hygiene** | `CursorPosition.eventId` + metric-first fallback, `Selection2D` single/range grace inclusion, `ShadowRhythmPolicy` + `OverlayProjector` grace skip |
| **Arrange Keymap (5 Keys)** | `/` (acciaccatura), `P` (appoggiatura), `Shift+N` (toggle slash), `Y` (3:2 triplet), `Shift+Y` (remove tuplet) |
| **Hard Budgets & Ratchets** | `gzip -9 jiwa-core.wasm < 2,621,440 B`, `editorSession.ts <= 485` LOC (`<= 500` cap), `ports.ts` untouched (`15` ports, `<= 4` methods), `ChromeHeaderView <= 6` controls, `state_diagram_needed: false` |

---

## 1. First-Principles Domain Invariants

Before naming DOM elements, keyboard event adapters, or WebAssembly glue, the `web-editor-rhythm` bounded domain is governed by **eight irreducible domain truths** across the pure interactive session reducer:

$$\text{ApplyAction}: \text{EditorSnapshot}_t \times \text{EditorAction} \longrightarrow (\text{EditorSnapshot}_{t+1} \times \text{EditorEffect}^*) \;\cup\; \text{PoliteRejection}$$

$$\text{KeyResolve}: \text{KeyEventDTO} \times \text{KeyIntentContext} \longrightarrow \text{EditorAction} \;\cup\; \text{RejectedInRehearse} \;\cup\; \varnothing$$

### 1.1 Irreducible Domain Invariants (`WER-1` – `WER-8`)

1. **`WER-1` — Command-Only Mutation & Exact Go Wire Parity (`AGENTS.md` §1.2, `AC-11`, `AC-12`):**
   - `web/src/editor/` MUST NEVER mutate `ScoreDTO` in place; every grace-note and tuplet edit emits one of the four typed `Command` variants (`InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet`) whose JSON field names match `pkg/core/score/command_grace_tuplet.go` byte-for-byte.
   - `InsertGraceNote` and `ToggleGraceSlash` live in production TypeScript under `web/src/editor/` (outside `__tests__`), advancing `pillar:editor-commands` from `3/5` to `4/5` Web families (pairing with Wave 1's `4/5` Go families to flip `pillar:editor-commands` green).
2. **`WER-2` — Zero-Duration Cursor & Selection Correctness (`AC-12`, `F-12B`, `F-12N2`, kills `M-23`):**
   - **Cursor identity (`CursorPosition`):** A zero-duration grace note shares its metric `offset` with its following host note (or sits at `offset === capacity` for trailing bar-end *Nachschlag*). `CursorPosition` tracks an optional `eventId: string | null`:
     - When `eventId !== null`, `resolveEventAt(score)` resolves that exact `eventId` first.
     - When `eventId === null`, `resolveEventAt(score)` prefers the **metric (non-grace) event** at `(measureId, offset)`, falling back to a grace event only when no metric event exists at that offset (e.g., trailing bar-end *Nachschlag*).
     - `advanceAfterInsert(score, measureId, offset, duration)` with `duration.isZero()` MUST stay anchored in `measureId` at `offset` (never advancing across a barline or jumping to `ghost-end`, even for trailing bar-end *Nachschlag* at `offset === capacity`).
   - **Selection algebra (`Selection2D`):**
     - `Selection2D.single(score, graceEventId)` MUST resolve to `[graceLoc]` via `primaryEventId` rather than failing the half-open `evEnd <= startOffset` check on `duration = 0/1`.
     - Contiguous range selections (`voice-phrase`, `region-block`, `extendHorizontal`) spanning a leading grace note and its following main note MUST include **both** the grace `eventId` and the main `eventId` (`F-12N2`, kills `M-23`), and `extendHorizontal` across consecutive grace runs steps one event at a time using `(startEventId, endEventId)`.
     - `Selection2D.verticalSlice` and `resolveVocalSliceInfo` MUST exclude zero-duration grace events so SATB vertical voicing transforms only operate on metric choral notes.
3. **`WER-3` — Zero-Duration Shadow Rhythm Isolation (`AC-12`, `F-12B`, `F-12N1`, kills `M-23`):**
   - `ShadowRhythmPolicy.findSopranoNoteAt`, `ShadowRhythmPolicy.projectBarStems`, and `OverlayProjector.projectShadowRhythm` MUST skip grace events (`ev.kind !== "rest" && ev.grace !== undefined` or `ev.duration.num === 0`).
   - Inner choir voices (`alto`, `tenor`, `bass`) MUST NEVER adopt `0/1` duration from a soprano grace note, and `OverlayProjector` MUST NEVER paint duplicate shadow stems on grace note `anchorX` coordinates (`F-12N1`, kills `M-23`).
4. **`WER-4` — Collision-Free 4-Scope Keyboard Ergonomics (`AC-12`, `F-12A`, `F-12N4`):**
   - All five new Arrange Canvas bindings (`/`, `P`, `Shift+N`, `Y`, `Shift+Y`) MUST obey all existing `KeyIntentPolicy` laws:
     - `A–G` remain sacred for pitch entry; `Shift+A..G` remain `null`.
     - `Alt+*` remains globally rejected (`null`).
     - `?` (`Shift+/`) remains global `ToggleShortcutModal`; `Shift+P` remains `TogglePedalLock`; `N` remains `EnterNoteEntry`; `Cmd/Ctrl+Y` remains `Redo`.
     - Non-Canvas focus scopes (`MiniDslStrip`, `InlineTokenEditor`, `CommandPalette`) isolate all five keys (`null`); `Rehearse` posture rejects them with `RejectedInRehearse`.
5. **`WER-5` — Polite Target Validation & Non-Crashing Rejections (`AC-12`, `F-12N3`):**
   - `ToggleGraceSlash` (`Shift+N`) on a non-grace note or rest MUST NOT dispatch an invalid command or corrupt state; `GraceTupletPolicy` emits a polite `AnnouncePolite` hint (`"Select a grace note to toggle its slash."`).
   - `ApplyTuplet` (`Y`) rejects grace notes and existing tuplet members (no nested tuplets) politely; `RemoveTuplet` (`Shift+Y`) rejects non-tuplet targets politely.
   - `ChordVoicePolicy.buildChordTieCommands` rejects grace-note endpoints (defense-in-depth with Go core's grace tie ban), and `ExpressionPolicy` excludes grace notes from `ToggleFermata` (since grace events cannot carry fermatas).
6. **`WER-6` — Deterministic WASM Payload, Cache-Busting & CLI Parity (`AC-11`, `F-11A`, `F-11C`):**
   - Rebuilt `web/public/jiwa-core.wasm` MUST stay strictly **`< 2,621,440` bytes (`2.5 MB`) gzip-9** and carry Vite's build-time `?v=<sha256>` cache-busting query string (`__JIWA_WASM_HASH__`).
   - Native `jiwa-cli` and browser `jiwa-core.wasm` MUST produce byte-identical `.jiwa.json`, `PlaybackPlan` (humanized & clean), `LintDiagnostic[]`, exported MusicXML, and `jw1` rehearsal hashes on grace/tuplet command replays and all five showcase corpus scores (`weber-concertino-clarinet.mxl`, `mozart-k155-mvt1.mxl`, `handel-lascia-chio-pianga.mxl`, `schumann-dichterliebe-no2.xml`, `haydn-op74no1-mvt3.mxl`).
7. **`WER-7` — Strict Gapless Playback Plan Validation (`AC-11`, `F-11B`, `F-11N1`, `F-11N2`, kills `M-22`):**
   - `ValidatedPlaybackPlan.fromDTO` (`web/src/playback/core/planValidation.ts`) MUST validate compiled plans for all five showcase corpus scores with `0` errors (`startSec >= 0`, `durationSec > 0`, `endSec <= totalDurationSec`, globally non-decreasing `startSec`, and strictly gapless per-staff metric `PlayheadSpan` coverage) while continuing to throw `ErrInvalidPlaybackPlan` on simulated `PlayheadSpan` gaps/overlaps (`F-11N1`) or unsorted `startSec` (`F-11N2`).
8. **`WER-8` — Pure Domain Ratchets, ISP Freeze & Protected-Path Law (`AC-12`, `AC-14`, `F-12C`, `F-14N1`, kills `M-10`):**
   - Every file under `web/src/editor/domain/*.ts` MUST remain `<= 500` LOC (`editorSession.ts <= 485` LOC via `graceTupletPolicy.ts`) with `0` DOM/browser/WASM/Verovio/adapter imports and `0` duplicate `Rational` classes (`domainPurity.test.ts`).
   - `web/src/editor/domain/ports.ts` stays strictly untouched (`15` interfaces, `<= 4` methods each); `ChromeHeaderView` stays strictly untouched (`<= 6` control groups, `36px` height).
   - Zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Grace-note and tuplet editing reuses the existing `EditorSession` `Arrange <-> Rehearse` postures, `NoteEntry / Navigate / ChordStack` substates, `Canvas / CommandPalette` focus scopes, and `Stopped / Playing / Paused` transport lifecycle. All four new commands flow through the existing `DispatchCommand -> DispatchSucceeded | DispatchFailed` loop with zero new lifecycle states.

---

## 2. Essential Complexity (Pure Domain Core)

All target resolution, default grace-pitch calculation, zero-duration cursor/selection algebra, shadow-rhythm filtering, collision-free key intent mapping, HUD badge formatting, and playback plan validation live in **100% pure TypeScript modules** with zero DOM, browser, WASM, or Verovio imports:

```text
web/src/contracts/
  commands.ts                 # UPGRADED (~260 LOC): add InsertGraceNote, ToggleGraceSlash, ApplyTuplet, RemoveTuplet

web/src/playback/core/
  planValidation.ts           # VERIFIED UNCHANGED (221 LOC): enforces F-11B, F-11N1, F-11N2
  __tests__/planAndHotSwap.test.ts  # UPGRADED: add F-11N1 (gap) & F-11N2 (unsorted grace startSec) tests

web/src/editor/domain/        # PURE DOMAIN CORE (0 DOM/WASM/Verovio/adapter imports, EVERY file <= 500 LOC)
  graceTupletPolicy.ts        # NEW (~235 LOC): GraceTupletAction, GraceTupletBadgeSpec, GraceTupletPolicy
  actions.ts                  # UPGRADED (~185 LOC): add 4 grace/tuplet actions + "grace-tuplet" dispatch origin
  effects.ts                  # UPGRADED (~51 LOC): add "grace-tuplet" origin to DispatchCommand effect
  cursor.ts                   # UPGRADED (~492 LOC, <= 500): optional eventId, metric-first resolveEventAt, 0-dur advanceAfterInsert
  selection2d.ts              # UPGRADED (~395 LOC, <= 500): grace-safe single/range/extendHorizontal + vocal-slice filter
  shadowRhythm.ts             # UPGRADED (~140 LOC): filter out grace events (duration === 0 / ev.grace !== undefined)
  overlayProjector.ts         # UPGRADED (~388 LOC): skip grace events in projectShadowRhythm
  keyIntentPolicy.ts          # UPGRADED (~249 LOC): map /, P, Shift+N, Y, Shift+Y with zero collisions
  chordVoicePolicy.ts         # UPGRADED (~452 LOC): ban grace ties in buildChordTieCommands; pass-through "grace-tuplet" origin
  expressionPolicy.ts         # UPGRADED (~318 LOC): skip grace events on ToggleFermata; prefer cursor.eventId in resolveHudEvent
  editorSession.ts            # UPGRADED (~482 LOC, <= 500): delegate grace/tuplet actions & reconcile to GraceTupletPolicy
  ports.ts                    # UNCHANGED (148 LOC, 15 interfaces, <= 4 methods each)
  chordStack.ts | durationSelection.ts | hitTestIndex.ts | importFilePolicy.ts |
    rehearsalState.ts | specifications.ts  # UNCHANGED
```

### 2.1 Core Algorithm Designs

#### A. Pure `GraceTupletPolicy` & `GraceTupletBadgeSpec` Deep Module (`web/src/editor/domain/graceTupletPolicy.ts`, ~235 LOC)

Isolating all grace/tuplet command synthesis, HUD badge formatting, and post-dispatch cursor/selection reconciliation into one cohesive deep module keeps `editorSession.ts` well below the 500-LOC ratchet (`~482` LOC) and keeps `domainPurity.test.ts` green.

1. **Action Union (`GraceTupletAction`):**
   ```ts
   export type GraceTupletAction =
     | { readonly type: "InsertGraceNote"; readonly kind: GraceKind }
     | { readonly type: "ToggleGraceSlash" }
     | { readonly type: "ApplyTuplet"; readonly actualNotes: number; readonly normalNotes: number }
     | { readonly type: "RemoveTuplet" };
   ```
2. **Immutable Value Object — `GraceTupletBadgeSpec`:**
   - `static fromEvent(ev: EventDTO | null): GraceTupletBadgeSpec`:
     - If `ev` is pitched and `ev.grace` is defined: pushes `ev.grace.kind === "acciaccatura" ? "grace:acc" : "grace:unacc"`.
     - If `ev.tuplet` is defined: pushes `` `tuplet ${ev.tuplet.actualNotes}:${ev.tuplet.normalNotes}` `` (e.g., `"tuplet 3:2"`).
   - Behavioral methods: `isEmpty(): boolean`, `tokens(): readonly string[]`, `format(): string` (joins with `", "`).
3. **Pure Strategy — `GraceTupletPolicy`:**
   - **`resolveActiveTarget(score, cursor, selection, lastEnteredEventId): LocatedEvent | null`** (flat early-return precedence):
     1. If `selection?.primaryEventId`: return `CursorPosition.findEventById(score, selection.primaryEventId)`.
     2. If `cursor.eventId`: return `CursorPosition.findEventById(score, cursor.eventId)`.
     3. If `lastEnteredEventId`: return `CursorPosition.findEventById(score, lastEnteredEventId)` when on the active `(staffId, voiceSlot)` (or when `cursor.isGhostEnd()`).
     4. Return `cursor.resolveEventAt(score)` (or `CursorPosition.previousEventBeforeSlot(...)` as last resort).
   - **`buildCommand(action, score, cursor, selection, lastEnteredEventId): Command | null`:**
     - **`InsertGraceNote` (`/` or `P`):**
       - Resolve `target = resolveActiveTarget(...)`. If `!target`, return `null`.
       - Compute default pitch (`resolveDefaultGracePitch(target, key)`):
         - If `target.event.kind === "note"` or `"chord"`: compute 1 diatonic step above top pitch via `ChordPitchStack.fromEvent(target.event).resolveDiatonicIntervalAbove(2, key)`, falling back to `ChordPitchStack.fromEvent(target.event).top()` (if at MIDI 108 ceiling). Emit `pitch`.
         - If `target.event.kind === "rest"`: emit `pitchInput: { step: "C" }` so pure-Go core assigns the clef-idiomatic octave cleanly.
       - Return:
         ```ts
         {
           type: "InsertGraceNote",
           partId: target.partId,
           staffId: target.staffId,
           measureId: target.measureId,
           voiceId: target.voiceId,
           targetEventId: target.event.eventId,
           kind: action.kind,
           displayDuration: { num: 1, den: 8 },
           ...(pitch ? { pitch } : { pitchInput: { step: "C" } }),
         }
         ```
     - **`ToggleGraceSlash` (`Shift+N`):**
       - Resolve `target = resolveActiveTarget(...)`.
       - Guard: if `!target || target.event.kind === "rest" || target.event.grace === undefined`, return `null` (`F-12N3`).
       - Return `{ type: "ToggleGraceSlash", measureId: target.measureId, voiceId: target.voiceId, eventId: target.event.eventId }`.
     - **`ApplyTuplet` (`Y`):**
       - Guard: if `action.actualNotes < 2 || action.normalNotes < 1`, return `null`.
       - Resolve `target = resolveActiveTarget(...)`.
       - Guard: if `!target` or `(target.event.kind !== "rest" && target.event.grace !== undefined)` or `target.event.tuplet !== undefined`, return `null` (rejects grace notes and nested tuplets).
       - If multi-event single-voice selection exists with `selected.length === action.actualNotes`, every event non-grace and non-tuplet in the same `(measureId, voiceId)` with equal durations, emit `eventIds: selected.map(e => e.event.eventId)`; otherwise emit single-slot subdivision `eventId: target.event.eventId` (default `3:2` triplet converting active metric note/rest into 3 exact `1/12` slots with slot 0 preserving original pitch and slots 1–2 as tuplet rests).
     - **`RemoveTuplet` (`Shift+Y`):**
       - Resolve `target = resolveActiveTarget(...)` (or first event in `selection.resolveLocatedEvents(score)` carrying `tuplet`).
       - Guard: if `!target || !target.event.tuplet`, return `null`.
       - Return `{ type: "RemoveTuplet", measureId: target.measureId, voiceId: target.voiceId, groupId: target.event.tuplet.groupId }`.
   - **`rejectionMessage(action: GraceTupletAction): string`:**
     - `InsertGraceNote` -> `"Select a note, chord, or rest to insert a grace note."`
     - `ToggleGraceSlash` -> `"Select a grace note to toggle its slash."`
     - `ApplyTuplet` -> `"Select a metric note, chord, or rest (not a grace note or existing tuplet)."`
     - `RemoveTuplet` -> `"Select an event inside a tuplet to remove it."`
   - **`reconcileAfterDispatch(nextScore, cursor, selection, createdEventId, lastEnteredEventId)`:**
     - If `createdEventId` resolves to `loc` in `nextScore`:
       - Build `nextCursor = CursorPosition.slot(loc.partId, loc.staffId, loc.voiceSlot, loc.voiceId, loc.measureId, loc.offset, isGrace(loc.event) ? loc.event.eventId : null)`.
       - Refresh `nextSelection = selection !== null ? Selection2D.single(nextScore, loc.event.eventId) : null`.
       - Return `{ cursor: nextCursor, selection: nextSelection, lastEnteredEventId: loc.event.eventId }`.
     - Otherwise (e.g., `ToggleGraceSlash` or `RemoveTuplet` where `createdEventId` may be empty or a tuplet rest was dissolved):
       - Re-locate `selection?.primaryEventId ?? cursor.eventId ?? lastEnteredEventId` in `nextScore`; if gone, fall back to metric event at `(cursor.measureId, cursor.offset)` via `cursor.resolveEventAt(nextScore)`.
       - Keep `cursor` reconciled to valid `voiceId` and refresh `selection` cleanly without dangling event IDs.

#### B. Zero-Duration `CursorPosition` Hygiene (`web/src/editor/domain/cursor.ts`, ~492 LOC `<= 500`)
- Add `public readonly eventId: string | null;` to `CursorPosition`, optional 7th parameter `eventId: string | null = null` on `CursorPosition.slot(...)` (100% backward-compatible with all existing call sites).
- Update `resolveEventAt(score: ScoreDTO): LocatedEvent | null`:
  ```ts
  if (this.kind !== "slot" || !this.measureId || !this.staffId || !this.offset) return null;
  const all = CursorPosition.flattenEvents(score, this.staffId, this.voiceSlot);
  if (this.eventId !== null) {
    const exact = all.find((e) => e.event.eventId === this.eventId);
    if (exact) return exact;
  }
  const atOffset = all.filter((e) => e.measureId === this.measureId && e.offset.equals(this.offset!));
  return atOffset.find((e) => e.event.kind === "rest" || e.event.grace === undefined) ?? atOffset[0] ?? null;
  ```
- Update `advanceAfterInsert(score, measureId, offset, duration)`:
  - When `duration.isZero()`: locate `targetStaff` and `measure` matching `measureId`; return `CursorPosition.slot(targetStaff.partId, targetStaff.staffId, useSlot, voice.voiceId, measure.measureId, offset)` immediately (prevents trailing *Nachschlag* at `offset === capacity` from overflowing into the next measure or `ghostEnd`).
- Update `equals(other)`: include `this.eventId === other.eventId` for `kind === "slot"`.
- In `editorSession.ts` (`PointerClickEvent`, `MoveSelection`, `EnterNoteEntry`): when clicking or stepping onto a grace event (`loc.event.kind !== "rest" && loc.event.grace !== undefined`), pass `loc.event.eventId` to `CursorPosition.slot(...)` so clicking or arrow-navigating to a grace note focuses that exact grace note cleanly!

#### C. Zero-Duration `Selection2D` Hygiene (`web/src/editor/domain/selection2d.ts`, ~395 LOC `<= 500`)
- Add optional `readonly startEventId: string | null` and `readonly endEventId: string | null` fields (populated by `single`, `voicePhrase`, `regionBlock`, and `extendHorizontal`).
- Update `Selection2D.single(score, eventId)`: sets `startEventId: eventId, endEventId: eventId`.
- Update `Selection2D.verticalSlice(score, measureId, offset)`: skips grace events (`e.event.kind === "rest" || e.event.grace === undefined`) when locating `firstEv` so `endOffset` is never `offset + 0/1`.
- Update `Selection2D.extendHorizontal(score, delta)`: locate `startIdx` via `this.startEventId` first (fallback to offset match) and `endIdx` via `this.endEventId` first (fallback to offset match), updating `startEventId` / `endEventId` cleanly so `Shift+ArrowRight` / `Shift+ArrowLeft` steps across leading grace notes, consecutive grace runs, and trailing *Nachschlag* notes without getting stuck at equal offsets.
- Update `Selection2D.resolveLocatedEvents(score)`:
  1. **Single-event fast path:** If `this.kind === "event" && this.primaryEventId !== null`, resolve `const loc = CursorPosition.findEventById(score, this.primaryEventId); return loc ? [loc] : [];` — guarantees single-event selection of any zero-duration grace note resolves to `[loc]` without leaking equal-offset neighbors.
  2. **Same-staff exact event-index range:** When `minS === maxS && this.startEventId && this.endEventId` and both indices exist in `evs`, return `evs.slice(Math.min(i0, i1), Math.max(i0, i1) + 1)` — guarantees exact inclusion of `[grace, main]` (`F-12N2`), `[grace1, grace2]`, and `[main, trailingGrace]`!
  3. **Multi-staff / fallback rational overlap:**
     - Metric events (`item.event.duration.num > 0`): preserve existing strict half-open check (`evEnd.lte(startOffset)` or `offset.gte(endOffset)` -> skip).
     - Grace events (`item.event.duration.num === 0`): skip in `"vertical-slice"`; in `"voice-phrase"` / `"region-block"`, include iff `(item.measureIndex > startMeasureIdx || item.offset.gte(startOffset))` AND `(item.measureIndex < endMeasureIdx || item.offset.lt(endOffset) || (item.offset.equals(endOffset) && item.offset.equals(getMeasureCapacity(score, item.measureIndex))))`.
- Update `Selection2D.resolveVocalSliceInfo`: add `(e.event.kind === "note" && e.event.grace === undefined)` guard so grace notes never enter SATB voicing transforms.

#### D. Zero-Duration `ShadowRhythmPolicy` & `OverlayProjector` Isolation (`shadowRhythm.ts`, `overlayProjector.ts`)
- Define pure predicate `isMetricPitchedEvent(ev: EventDTO): boolean`:
  `(ev.kind === "note" || ev.kind === "chord") && ev.grace === undefined && ev.duration.num > 0`.
- Apply `isMetricPitchedEvent` in both `ShadowRhythmPolicy.findSopranoNoteAt` and `ShadowRhythmPolicy.projectBarStems` (`F-12N1`, kills `M-23`).
- In `OverlayProjector.projectShadowRhythm`, add `if (ev.kind !== "rest" && ev.grace !== undefined) continue;` at the top of the `sopEvents` loop so shadow stems anchor strictly to metric soprano noteheads and never duplicate onto grace noteheads (`F-12B`, kills `M-23`).

#### E. Collision-Free `KeyIntentPolicy` Additions (`web/src/editor/domain/keyIntentPolicy.ts`, ~249 LOC `<= 500`)
Inside `KeyIntentPolicy.resolveArrange(ev, upper, mod)` (after `if (mod)` and sacred `A–G` guards):
```ts
// Grace Notes & Tuplets (collision-free Arrange shortcuts: /, P, Shift+N, Y, Shift+Y)
if (ev.key === "/" && !ev.shiftKey) return { type: "InsertGraceNote", kind: "acciaccatura" };
if (upper === "P" && !ev.shiftKey) return { type: "InsertGraceNote", kind: "appoggiatura" };
if (upper === "N" && ev.shiftKey) return { type: "ToggleGraceSlash" };
if (upper === "Y") {
  return ev.shiftKey
    ? { type: "RemoveTuplet" }
    : { type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 };
}
```
- Global `?` (`Shift+/`) is matched in `resolve()` BEFORE `resolveArrange()`, so `/` and `?` never collide.
- `Shift+P` (`TogglePedalLock`) and `N` (`EnterNoteEntry`) stay intact; `Cmd/Ctrl+Y` (`Redo`) is handled inside `if (mod)` before reaching `Y`.

#### F. `EditorSession` LOC Budget Hygiene (`web/src/editor/domain/editorSession.ts`, target `<= 485` LOC `< 500`)
- Add a single compact dispatch branch in `handleArrangeAction`:
  ```ts
  case "InsertGraceNote": case "ToggleGraceSlash": case "ApplyTuplet": case "RemoveTuplet": {
    const cmd = score ? GraceTupletPolicy.buildCommand(action, score, next.cursor, next.selection, next.lastEnteredEventId) : null;
    if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: GraceTupletPolicy.rejectionMessage(action) }]);
    next = this.stopIfPaused(next, effects);
    return this.commit(next, [...effects, { type: "DispatchCommand", origin: "grace-tuplet", command: cmd }]);
  }
  ```
- In `handleDispatchSucceeded`: when `action.origin === "grace-tuplet"`, delegate cursor, selection, and `lastEnteredEventId` updates to `GraceTupletPolicy.reconcileAfterDispatch(...)` (and in `PointerClickEvent` / `MoveSelection`, preserve `loc.event.eventId` on `CursorPosition.slot` when `loc.event` is a grace note).
- Trim redundant local variables in `handleRehearsalAction` / `handleArrangeAction` (preserving 100% existing behavior) so `editorSession.ts` stays comfortably `<= 485` LOC (at least 15 lines of headroom under the `500` LOC ratchet in `domainPurity.test.ts`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All WASM compilation, browser DOM rendering, view templates, and Playwright browser harnesses remain strictly outside `web/src/editor/domain/` and `web/src/playback/core/`:

### 3.1 Go WASM Bridge & Rebuild (`cmd/jiwa-wasm/`, `web/public/jiwa-core.wasm`)
- `cmd/jiwa-wasm/protocol.go`: `BridgeHandler.Dispatch` already routes generically through `score.UnmarshalCommand` and `session.Dispatch`, returning `DispatchResponse` with `Delta` / `FullScore` and `CreatedEventID`. No protocol breaking changes are required.
- Add Go unit tests in `cmd/jiwa-wasm/protocol_test.go` covering `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet`, Undo/Redo, and `ImportMusicXMLBytes` on Weber/Mozart `.mxl` with `0` grace/tuplet warnings.
- Rebuild `web/public/jiwa-core.wasm` via:
  ```bash
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm
  ```
  - Assert `gzip -9 -c web/public/jiwa-core.wasm | wc -c < 2621440` (`2.5 MB`, `F-11A`).
  - `web/vite.config.ts` automatically computes `__JIWA_WASM_HASH__` (SHA-256 first 12 hex chars of `web/public/jiwa-core.wasm`) and embeds `?v=<sha256>` on `npm run build` (`AGENTS.md` §1.3, `F-11A`).

### 3.2 Thin Web UI View Updates (`web/src/editor/adapters/`)
- **`commandPaletteView.ts`:** Append 5 `PALETTE_ITEMS` entries:
  - `"Insert Acciaccatura (Slashed Grace)"` (`/` -> `{ type: "InsertGraceNote", kind: "acciaccatura" }`)
  - `"Insert Appoggiatura (Unslashed Grace)"` (`P` -> `{ type: "InsertGraceNote", kind: "appoggiatura" }`)
  - `"Toggle Grace Slash"` (`Shift+N` -> `{ type: "ToggleGraceSlash" }`)
  - `"Apply Triplet (3:2)"` (`Y` -> `{ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 }`)
  - `"Remove Tuplet"` (`Shift+Y` -> `{ type: "RemoveTuplet" }`)
- **`shortcutModalView.ts`:** Append 2 legend rows:
  - `["/ / P / Shift+N", "Insert Acciaccatura / Appoggiatura / Toggle Grace Slash"]`
  - `["Y / Shift+Y", "Apply Triplet (3:2) / Remove Tuplet"]`
- **`cursorMicroHudView.ts`:** Resolve `hudEv` via `ExpressionPolicy.resolveHudEvent` (which honors `selection.primaryEventId` -> `cursor.eventId` -> `lastEnteredEventId` -> `cursor.resolveEventAt`) and format combined badges from `ExpressionBadgeSpec.fromEvent(hudEv)` and `GraceTupletBadgeSpec.fromEvent(hudEv)` so `grace:acc`, `grace:unacc`, and `tuplet 3:2` render inside `.jiwa-micro-hud` (`F-12A`, `F-13A`, `F-13B`).
- **`editorShell.ts`:** Add `"grace-tuplet"` to the `handleCoreResult` `origin` parameter union (`1` line change; zero extra DOM/WASM overhead).
- **`chromeHeaderView.ts`:** **UNTOUCHED** (`36px` height, `<= 6` control groups preserved).

### 3.3 Verification Harness Adapters (`web/src/core-client/__tests__/gate2Parity.test.ts`, `web/e2e/ac24-grace-notes-and-tuplets.spec.ts`)
- **`gate2Parity.test.ts`:** Add Slice 4 Fixture #7 (grace/tuplet command replay + Undo/Redo) and expand corpus `.mxl`/`.xml` parity + `ValidatedPlaybackPlan.fromDTO` verification across all 5 showcase scores (`weber-concertino-clarinet.mxl`, `mozart-k155-mvt1.mxl`, `handel-lascia-chio-pianga.mxl`, `schumann-dichterliebe-no2.xml`, `haydn-op74no1-mvt3.mxl`), asserting `0` grace/tuplet/time-modification warnings (`F-11B`, `F-11C`, kills `M-22`).
- **`web/e2e/ac24-grace-notes-and-tuplets.spec.ts`:** Offline Playwright Chromium E2E using `attachOfflineGuard(page)` covering `F-13A` (keyboard `/` `Shift+N` `P` + Micro-HUD + Undo), `F-13B` (keyboard `Y` `Shift+Y` + `g.tuplet`/`g.tupletNum` + Undo), `F-13C` (`Cmd+K` palette execution), and `F-13D` (real menu upload of `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl`, asserting `g.note` + `g.tuplet` positive bboxes, hidden `import-error-banner`, `0` grace/tuplet warnings, and `0` console/page errors, `F-13N1`, kills `M-24`).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned ISP Ports (`web/src/editor/domain/ports.ts` — Untouched)

All `15` consumer-owned TypeScript interfaces in `web/src/editor/domain/ports.ts` stay strictly frozen (`<= 4` methods per interface, `DIP`: pure domain owns ports, adapters implement them):

| Port Interface | Methods | ISP Budget | Changes in Slice 4 |
| :--- | :---: | :---: | :---: |
| `CommandDispatcherPort` (`dispatch`, `parseDslAndApply`, `undo`, `redo`) | `4` | `4 / 4` | None (generic `Command` union) |
| `ScoreQueryPort` (`getScore`, `getHistoryMeta`, `lint`, `compilePlayback`) | `4` | `4 / 4` | None |
| `ScorePersistencePort` (`newPreset`, `exportJson`, `loadJson`, `markClean`) | `4` | `4 / 4` | None |
| `ScoreInteropPort` (`importMusicXml`, `exportMusicXml`, `encodeRehearsalLink`, `decodeRehearsalLink`) | `4` | `4 / 4` | None |
| `AsyncLifecyclePort` (`init`, `dispose`) | `2` | `2 / 4` | None |
| `ScoreEngraverPort` (`init`, `render`, `dispose`) | `3` | `3 / 4` | None |
| `PlaybackControlPort`, `PlaybackPlanPort`, `PlaybackRehearsePort`, `PlaybackObserverPort` | `4` each | `4 / 4` | None |
| `PlaybackAuditionPort`, `ViewportScrollPort` | `1` each | `1 / 4` | None |
| `SheetOverlayViewPort`, `BrowserFilePort`, `UiInteractionPort` | `4` each | `4 / 4` | None |

### 4.2 Frozen Command Wire Schema (`web/src/contracts/commands.ts`)

Exact 1:1 TypeScript mirror of `pkg/core/score/command_grace_tuplet.go` (importing `GraceKind`, `TupletShowNumber` from `./score` written by Wave 1 `engraver-mei`; `web/src/contracts/index.ts` already re-exports `Command`):

```ts
  | {
      readonly type: "InsertGraceNote";
      readonly partId?: string;
      readonly staffId?: string;
      readonly measureId: string;
      readonly voiceId: string;
      readonly targetEventId?: string;
      readonly kind: GraceKind;
      readonly displayDuration?: Fraction;
      readonly pitch?: Pitch;
      readonly pitchInput?: PitchInput;
    }
  | {
      readonly type: "ToggleGraceSlash";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
    }
  | {
      readonly type: "ApplyTuplet";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId?: string;
      readonly eventIds?: readonly string[];
      readonly actualNotes: number;
      readonly normalNotes: number;
      readonly bracket?: boolean;
      readonly showNumber?: TupletShowNumber;
    }
  | {
      readonly type: "RemoveTuplet";
      readonly measureId: string;
      readonly voiceId: string;
      readonly groupId: string;
    }
```

### 4.3 Frozen Editor Action & Rejection Mapping

| User Trigger | `EditorAction` | Dispatched `Command` | Invalid-Target Behavior |
| :--- | :--- | :--- | :--- |
| `/` or `Cmd+K` Acciaccatura | `{ type: "InsertGraceNote", kind: "acciaccatura" }` | `InsertGraceNote` (`kind: "acciaccatura"`) | Polite announcement; zero mutation |
| `P` or `Cmd+K` Appoggiatura | `{ type: "InsertGraceNote", kind: "appoggiatura" }` | `InsertGraceNote` (`kind: "appoggiatura"`) | Polite announcement; zero mutation |
| `Shift+N` or `Cmd+K` Toggle Slash | `{ type: "ToggleGraceSlash" }` | `ToggleGraceSlash` | Polite announcement on non-grace (`F-12N3`) |
| `Y` or `Cmd+K` Apply Triplet | `{ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 }` | `ApplyTuplet` (`3:2`) | Polite announcement on grace/tuplet target |
| `Shift+Y` or `Cmd+K` Remove Tuplet | `{ type: "RemoveTuplet" }` | `RemoveTuplet` (`groupId`) | Polite announcement on non-tuplet target |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-editor-rhythm` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm or Go dependencies; pinned `go.mod` and `web/package-lock.json` |
| **III. Config & IV. Backing Services** | Zero backend servers, secrets, or external CDNs; `JIWA_PAGES_URL` env var configures live smoke verification |
| **V. Build, Release, Run** | Reproducible `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` + `npm run build` embedding content-hashed `jiwa-core.wasm?v=<sha256>` (`AGENTS.md` §1.3) |
| **VI. Stateless Processes** | `GraceTupletPolicy`, `KeyIntentPolicy`, `ShadowRhythmPolicy`, `OverlayProjector`, and `validatePlaybackPlanDTO` are 100% pure stateless modules; `EditorSession` holds all UI state in immutable `EditorSnapshot` transitions |
| **IX. Disposability** | `EditorShell.dispose()` and `WasmScoreCoreClient.dispose()` cleanly cancel `rAF`, timers, listeners, and Go runtime timeouts (`pendingTimeouts() === 0` in `gate2Parity.test.ts`) |
| **X. Dev/Prod Parity** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/**` source, enforced byte-for-byte in `gate2Parity.test.ts` |
| **XI. Logs & 12-Factor Agent** | Zero `console.error` / uncaught page errors (enforced by `attachOfflineGuard`); structured `DomainError` and `MusicXMLWarning` surfaces separate fatal errors (`import-error-banner`) from non-fatal warnings (`import-warning-banner`) |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type in `web-editor-rhythm` owns real domain invariants and behavioral methods (zero anemic `0`-method data structs):

- **Aggregate Root (`EditorSession`):** Enforces posture mutability (`CanMutateInPostureSpec`), paused-transport stop discipline (`RequiresStopBeforeEditSpec`), hot-edit recompilation (`CanHotEditWhilePlayingSpec`), and single-entry `applyAction(action) -> TransitionResult` across all grace and tuplet commands while delegating domain rules cleanly to stay `<= 485` LOC.
- **Rich Value Objects (`CursorPosition`, `Selection2D`, `GraceTupletBadgeSpec`, `ValidatedPlaybackPlan`):**
  - `CursorPosition` encapsulates multistaff slot/ghost-end addressing, grace-aware `eventId` resolution (`resolveEventAt`), zero-duration `advanceAfterInsert`, and value equality (`equals`).
  - `Selection2D` enforces contiguous 2D selection algebra (`single`, `verticalSlice`, `voicePhrase`, `regionBlock`, `extendHorizontal`, `extendVertical`, `resolveLocatedEvents`, `resolveVocalSliceInfo`, `build*Batch`) including zero-duration grace single-selection and range inclusion (`F-12N2`).
  - `GraceTupletBadgeSpec` (`fromEvent`, `isEmpty`, `tokens`, `format`) encapsulates canonical Micro-HUD badge formatting (`grace:acc`, `grace:unacc`, `tuplet 3:2`).
  - `ValidatedPlaybackPlan` (`fromDTO`) enforces gapless `PlayheadSpan` and monotonic `TimedEvent` invariants at the playback domain boundary (`F-11B`, `F-11N1`, `F-11N2`).
- **Strategy Pattern (`GraceTupletPolicy`, `KeyIntentPolicy`, `ShadowRhythmPolicy`, `ExpressionPolicy`):**
  - `GraceTupletPolicy` encapsulates target precedence, key-diatonic default grace pitch selection, single-vs-multi-event tuplet synthesis, polite rejection copy, and post-dispatch cursor/selection reconciliation.
  - `KeyIntentPolicy` encapsulates 4-scope collision-free key resolution across Arrange, Rehearse, and modal/input focus scopes.
  - `ShadowRhythmPolicy` encapsulates grace-filtered homophonic duration adoption and stem projection (`F-12N1`).
- **Specification Pattern (`CanMutateInPostureSpec`, `CanHotEditWhilePlayingSpec`, `RequiresStopBeforeEditSpec`, `CanApplyPitchedExpressionSpec`):** Composable predicate objects guarding every mutation boundary without scattering posture or kind checks across views.
- **Adapter / Facade Pattern (`EditorShell` & `BridgeHandler`):** Isolate browser DOM views (`CommandPaletteView`, `ShortcutModalView`, `CursorMicroHudView`), keyboard listeners, `rAF` coalescing, and Go WASM JS bindings behind the 15 untouched ISP ports in `ports.ts`.
