# 05a. TRD II — Domain & Essential Complexity Design (`web-editor-repeats`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Domain:** `web-editor-repeats` (Wave 3 — `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required), Wave 1 (`score-core`, `engraver-mei`) & Wave 2 (`musicxml-playback`) contracts frozen in `04a-trd-i-c4.md` §5.1–§5.3  
> **Classification:** `state_diagram_needed: false` *(inherits `04a` -> `02b` -> `01` -> `false`: barline, repeat, and volta edits dispatch atomic undoable commands through the existing `EditorSession` `Arrange <-> Rehearse` state machine without adding new postures, substates, focus scopes, or transport lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor`, `web_playback`, and `web_core_client` import `web_contracts` only; `cmd/jiwa-wasm` compiles pure `pkg/core/**` with zero external deps)  
> **Owner:** `tech-lead-domain` (`web-editor-repeats`)  
> **Downstream Consumers:** `swe-agent` (`web-editor-repeats`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-11`, `AC-12`, `AC-13`, `AC-14` (`F-11A`–`F-11C`, `F-11N1`–`F-11N2`, `F-12A`–`F-12C`, `F-12N1`–`F-12N3`, `F-13A`–`F-13C`, `F-13N1`, `F-14A`, `F-14N1`; Mutants `M-09`, `M-17`, `M-22`, `M-23`, `M-24`)

---

## In Three Sentences

Wave 3 completes Vertical Slice 5 by wiring Wave 1 (`score-core`, `engraver-mei`) and Wave 2 (`musicxml-playback`) into the browser WASM binary, repeated-plan playback validation, playhead interpolation, and keyboard-first Web editor. Today `web/src/contracts/commands.ts` lacks `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta`, `PlayheadInterpolationStrategy.project` matches only the first occurrence of repeated `eventId`s in `playheadSpans`, and `editorSession.ts` sits at `472/500` LOC with only `28` lines of headroom. This design adds the four command wire contracts, rebuilds cache-busted `jiwa-core.wasm` under `2.5 MB` gzip-9 with CLI-WASM parity and `ValidatedPlaybackPlan` verification across all five unrolled repeated corpus scores, makes playhead interpolation occurrence- and volta-jump-safe, extracts pure `repeatVoltaPolicy.ts` to keep `editorSession.ts <= 485` LOC, wires collision-free `{`, `}`, `;`, `'`, `Shift+L` shortcuts plus `Cmd+K` / `?` / Micro-HUD badges (reaching `5/5` Go and `5/5` Web command families), and locks offline E2E verification in `web/e2e/ac25-repeats-and-voltas.spec.ts`.

### At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**` |
| **Must Never Touch** | `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `Makefile`, `go.{mod,sum}` |
| **New Pure Core Module** | `web/src/editor/domain/repeatVoltaPolicy.ts` (`RepeatVoltaPolicy`, `RepeatVoltaBadgeSpec`) |
| **Repeated Playhead Safety** | Time-matched occurrence lookup & same-measure `endX` clamping in `PlayheadInterpolationStrategy.project` |
| **Arrange Keymap (5 Keys)** | `{` (repeat start), `}` (repeat end), `;` (cycle volta `1.` / `2.` / clear), `'` (cycle barline reg / `||` / `|]`), `Shift+L` (clear volta) |
| **Hard Budgets & Ratchets** | `gzip -9 jiwa-core.wasm < 2,621,440 B`, `editorSession.ts <= 485` LOC (`<= 500` cap), `ports.ts` untouched (`15` ports, `<= 4` methods), `ChromeHeaderView <= 6` controls, `state_diagram_needed: false` |

---

## 1. First-Principles Domain Invariants

Before naming browser DOM nodes, keyboard listeners, or WebAssembly glue, the `web-editor-repeats` bounded domain is governed by **eight irreducible domain truths** over its pure reducer transitions:

$$\text{ApplyAction}: \text{EditorSnapshot}_t \times \text{EditorAction} \longrightarrow (\text{EditorSnapshot}_{t+1} \times \text{EditorEffect}^*) \;\cup\; \text{PoliteRejection}$$

$$\text{KeyResolve}: \text{KeyEventDTO} \times \text{KeyIntentContext} \longrightarrow \text{EditorAction} \;\cup\; \text{RejectedInRehearse} \;\cup\; \varnothing$$

### 1.1 Irreducible Domain Invariants (`WR-1` – `WR-8`)

1. **`WR-1` — Command-Only Mutation & Exact Go Wire Parity (`AGENTS.md` §1.2, `AC-11`, `AC-12`):**
   - `web/src/editor/` MUST NEVER mutate `ScoreDTO.measureMap` in place; every barline, repeat, and volta edit dispatches one of four typed `Command` variants (`SetBarline`, `ToggleRepeat`, `SetVolta`, `ClearVolta`) whose JSON field names match Wave 1 `pkg/core/score/command_repeat_volta.go` byte-for-byte.
   - `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta` live in production TypeScript under `web/src/editor/` (outside `__tests__`), advancing `pillar:editor-commands` to **5/5 Go** and **5/5 Web** command families.
2. **`WR-2` — Side-Preserving Barline Updates & Contiguous Volta Targeting (`AC-12`, `F-12A`, `F-12N2`):**
   - Cycling right barlines via `'` (`regular -> double -> final -> regular`) MUST emit `SetBarline` with `barlineRight` only (omitting `barlineLeft`) so an existing left `repeat-start` (`|:`) on the same measure is never clobbered. Resetting `"final"` back to regular MUST emit `barlineRight: ""` (`BarlineStyle | ""`) to match Go's `*BarlineStyle` clear semantics.
   - Cycling voltas via `;` (`none -> 1. closed -> 2. open -> clear`) MUST resolve contiguous `measureIds` in ascending `measureMap` order from the active selection range (or the single active measure, expanding to the full existing `volta.groupId` when transitioning `1. -> 2.` without an explicit multi-bar selection).
   - Clearing a volta via `Shift+L` on a measure carrying **no** volta MUST NOT crash, emit an error banner, or pollute the undo stack (`F-12N2`): `RepeatVoltaPolicy.buildCommand` returns `null` and `EditorSession` emits a polite announcement (`"No volta ending on the active measure."`).
3. **`WR-3` — Collision-Free 4-Scope Keyboard Ergonomics (`AC-12`, `F-12A`, `F-12N1`, kills `M-23`):**
   - All five new Arrange Canvas bindings (`{`, `}`, `;`, `'`, `Shift+L`) MUST satisfy every existing `KeyIntentPolicy` guardrail:
     - `A–G` stay sacred for pitch entry; `Shift+A..G` stay `null`; `Alt+*` stays globally `null` (`Alt+;`, `Alt+'`, `Alt+{`, `Alt+}` all return `null`).
     - `[` and `]` stay `ApplyVoicing` (`spread-close` / `spread-open`); `Shift+[` (`{`) and `Shift+]` (`}`) map strictly by `ev.key === "{"` and `ev.key === "}"`.
     - `'` checks `ev.key === "'" && !ev.shiftKey` so UK layout `Shift+2` (`"`) stays mapped to `AddChordInterval(2)` with zero collision.
     - `L` without Shift stays `OpenFocusScope("MiniDslStrip", "lyric")` in Arrange and `ToggleLoopBracket` in Rehearse; `Shift+L` (`upper === "L" && ev.shiftKey`) maps strictly in Arrange Canvas.
     - Non-Canvas focus scopes (`MiniDslStrip`, `InlineTokenEditor`, `CommandPalette`) isolate all five keys (`null`); `Rehearse` posture rejects them with `RejectedInRehearse`.
4. **`WR-4` — Occurrence-Safe Unrolled Playhead Interpolation (`AC-11`, `AC-13`, `F-11B`, `F-13C`):**
   - On unrolled repeated plans, the same written `measureId` and `eventId` occur across multiple sequential passes in `PlaybackPlan.playheadSpans` and `PlaybackPlan.measureSpans`.
   - `PlayheadInterpolationStrategy.project` MUST resolve the active `playheadSpans` entry matching BOTH `s.eventId === activeHit.eventId` AND `frame.timeSec ∈ [s.startSec - 1e-6, s.startSec + s.durationSec + 1e-6]` (falling back to first ID match only when `timeSec` falls outside all occurrences), and MUST interpolate `endX` to `nextHit.anchorX` ONLY when `nextSpan.measureId === frame.activeMeasureId` (same measure, same page/system, `nextHit.anchorX > activeHit.anchorX`). Across measure boundaries—including backward repeat jumps and pass-2 skips over 1st-ending voltas—`endX` clamps cleanly to `measureHit.contentEndX` so the playhead never scrubs visually across a skipped 1st ending.
5. **`WR-5` — Strict Sequential `MeasureSpan` Validation on Repeated Plans (`AC-11`, `F-11B`, `F-11N1`, kills `M-17`, `M-22`):**
   - `validatePlaybackPlanDTO` and `ValidatedPlaybackPlan.fromDTO` (`web/src/playback/core/planValidation.ts`) MUST accept valid unrolled repeated plans where `measureId` and `eventId` recur across sequential `measureIndex = 0..len-1` (`verdi: 70`, `mozart-k458: 122`, `haydn-op74no1: 208`, `schumann-op41no1: 103`, `joplin: 145` steps), while continuing to throw `PlaybackDomainError("ErrInvalidPlaybackPlan")` whenever `measureSpans[i].measureIndex !== i` (`F-11N1`).
   - `ValidatedPlaybackPlan.resolveFrameAt`, `LoopWindow.fromBracket` / `reclampTo`, and `HotSwapReconciler.reconcile` MUST operate deterministically with zero exceptions across repeated `measureId`s (`F-11B`).
6. **`WR-6` — Deterministic WASM Payload, Cache-Busting & CLI Parity (`AC-11`, `F-11A`, `F-11C`, `F-11N2`):**
   - Rebuilt `web/public/jiwa-core.wasm` MUST stay strictly **`< 2,621,440` bytes (`2.5 MB`) gzip-9** and preserve Vite's build-time `?v=<sha256>` cache-busting query string (`__JIWA_WASM_HASH__`).
   - Native `jiwa-cli` and browser `jiwa-core.wasm` MUST produce byte-identical `.jiwa.json`, `PlaybackPlan` (humanized & clean), `LintDiagnostic[]`, exported MusicXML, and `jw1` rehearsal hashes on repeat/volta/barline command replays, delta-cache updates (`ImmutableDeltaScoreCache.applyDelta`), and all five repeated corpus `.mxl` scores.
7. **`WR-7` — Real User-Path Offline E2E & Zero Runtime Errors (`AGENTS.md` §3, `AC-13`, `F-13A`–`F-13C`, `F-13N1`, kills `M-24`):**
   - Playwright `web/e2e/ac25-repeats-and-voltas.spec.ts` MUST drive real keyboard shortcuts, real `Cmd+K` palette execution, real `jiwa ▾ -> Import .musicxml / .mxl…` file uploads (`joplin-maple-leaf-rag.mxl`, `schumann-op41no1-mvt2.mxl`), and real playback start/advance, asserting positive SVG bounding boxes on rendered `g.note`, `g.barLine`, and `g.voltaBracket` elements, zero repeat/ending warnings, hidden `import-error-banner`, and zero `console.error` / `pageerror` / HTTP `>= 400` responses.
8. **`WR-8` — Pure Domain Ratchets, ISP Freeze & Protected-Path Law (`AC-12`, `AC-14`, `F-12C`, `F-12N3`, `F-14N1`, kills `M-09`):**
   - Every file under `web/src/editor/domain/*.ts` MUST remain `<= 500` LOC (`editorSession.ts <= 485` LOC via `repeatVoltaPolicy.ts`) with `0` DOM/browser/WASM/Verovio/adapter imports and `0` duplicate `Rational` classes (`domainPurity.test.ts`).
   - `web/src/editor/domain/ports.ts` stays strictly untouched (`15` interfaces, `<= 4` methods each); `ChromeHeaderView` stays strictly untouched (`<= 6` control groups, `36px` height).
   - Zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Barline, repeat, and volta editing operates strictly through atomic undoable commands inside the existing `EditorSession` `Arrange <-> Rehearse` postures, `NoteEntry / Navigate / ChordStack` substates, `Canvas / CommandPalette` focus scopes, and `Stopped / Playing / Paused` transport lifecycle without introducing any new lifecycle states or cross-domain handoff transitions.

---

## 2. Essential Complexity (Pure Domain Core)

All measure-range resolution, barline/volta cycling, Micro-HUD badge formatting, collision-free key mapping, repeated-pass playhead interpolation, and unrolled playback plan validation live in **100% pure TypeScript modules** with zero DOM, browser, WASM, or Verovio imports:

```text
web/src/contracts/
  commands.ts                 # UPGRADED (~278 LOC): add SetBarline, ToggleRepeat, SetVolta, ClearVolta

web/src/playback/core/
  planValidation.ts           # VERIFIED UNCHANGED (221 LOC): validates sequential measureIndex on repeated plans
  validatedPlan.ts            # VERIFIED UNCHANGED (252 LOC): O(1)/O(log N) resolveFrameAt across repeated passes
  tempoAndLoop.ts             # VERIFIED UNCHANGED (167 LOC): LoopWindow resolves sequential MeasureSpan steps
  hotSwap.ts                  # VERIFIED UNCHANGED (223 LOC): HotSwapReconciler matches voices by pitch/staff/remSec
  __tests__/planAndHotSwap.test.ts  # UPGRADED: add F-11B repeated-plan & F-11N1 non-sequential measureIndex tests

web/src/editor/domain/        # PURE DOMAIN CORE (0 DOM/WASM/Verovio/adapter imports, EVERY file <= 500 LOC)
  repeatVoltaPolicy.ts        # NEW (~185 LOC): RepeatVoltaAction, RepeatVoltaBadgeSpec, RepeatVoltaPolicy
  actions.ts                  # UPGRADED (~190 LOC): add 6 repeat/volta/barline EditorAction variants
  keyIntentPolicy.ts          # UPGRADED (~260 LOC): map {, }, ;, ', Shift+L with zero collisions
  overlayProjector.ts         # UPGRADED (~394 LOC, <= 500): time-matched span lookup & same-measure endX clamp
  editorSession.ts            # UPGRADED (~479 LOC, <= 485 < 500): delegate repeat/volta/barline actions to RepeatVoltaPolicy
  ports.ts                    # UNCHANGED (148 LOC, 15 interfaces, <= 4 methods each)
  effects.ts | chordStack.ts | chordVoicePolicy.ts | cursor.ts | durationSelection.ts |
    expressionPolicy.ts | graceTupletPolicy.ts | hitTestIndex.ts | importFilePolicy.ts |
    rehearsalState.ts | selection2d.ts | shadowRhythm.ts | specifications.ts  # UNCHANGED
```

### 2.1 Core Algorithm Designs

#### A. Pure `RepeatVoltaPolicy` & `RepeatVoltaBadgeSpec` Deep Module (`web/src/editor/domain/repeatVoltaPolicy.ts`, ~185 LOC)

Isolating all repeat, volta, and barline target resolution, cycling policies, polite rejection messages, and Micro-HUD badge formatting into one cohesive deep module keeps `editorSession.ts` well under the 500-LOC ratchet (`~479` LOC) and keeps `domainPurity.test.ts` green.

1. **Action Union (`RepeatVoltaAction`):**
   ```ts
   export type RepeatVoltaAction =
     | { readonly type: "ToggleRepeat"; readonly side: "start" | "end"; readonly times?: number }
     | { readonly type: "CycleVolta" }
     | { readonly type: "SetVolta"; readonly numbers: readonly number[]; readonly openRight?: boolean }
     | { readonly type: "CycleBarline" }
     | {
         readonly type: "SetBarline";
         readonly barlineLeft?: BarlineStyle | "";
         readonly barlineRight?: BarlineStyle | "";
       }
     | { readonly type: "ClearVolta"; readonly wholeGroup?: boolean };
   ```
2. **Immutable Value Object — `RepeatVoltaBadgeSpec`:**
   - `static fromMeasureMeta(meta: MeasureMetaDTO | null): RepeatVoltaBadgeSpec`:
     - If `!meta`, returns empty spec.
     - Left barline token:
       - `meta.barlineLeft === "repeat-start"` -> `"|:"`
       - `meta.barlineLeft === "double"` -> `"||"`
     - Right barline token:
       - `meta.barlineRight === "repeat-end"` -> `meta.repeatTimes && meta.repeatTimes > 2 ? `:| ×${meta.repeatTimes}` : ":|"`
       - `meta.barlineRight === "repeat-both"` -> `meta.repeatTimes && meta.repeatTimes > 2 ? `:|: ×${meta.repeatTimes}` : ":|:"`
       - `meta.barlineRight === "double"` -> `"||"` (omitted only if left already pushed identical `"||"`? No, keep orthogonal or deduplicate identical `"||"` when `left === "double" && right === "double"` -> `"||"`)
       - `meta.barlineRight === "final"` -> `"|]"`
     - Volta token:
       - If `meta.volta`: push `meta.volta.text?.trim() || meta.volta.numbers.map((n) => `${n}.`).join(", ")` (producing `"1."`, `"2."`, `"1., 2."`).
   - Behavioral methods: `isEmpty(): boolean`, `tokens(): readonly string[]`, `format(): string` (joins with `" "`).
3. **Pure Strategy — `RepeatVoltaPolicy`:**
   - **`resolveActiveMeasureId(score, cursor, selection): string | null`** (flat early-return precedence):
     1. If `selection !== null`: return `score.measureMap[selection.startMeasureIdx]?.measureId ?? null`.
     2. If `cursor.measureId !== null` and `score.measureMap.some((m) => m.measureId === cursor.measureId)`: return `cursor.measureId`.
     3. If `cursor.isGhostEnd()` and `score.measureMap.length > 0`: return `score.measureMap[score.measureMap.length - 1]!.measureId`.
     4. Return `score.measureMap[0]?.measureId ?? null`.
   - **`resolveActiveMeasureMeta(score, cursor, selection): MeasureMetaDTO | null`:**
     - Looks up the `MeasureMetaDTO` in `score.measureMap` matching `resolveActiveMeasureId(...)`.
   - **`resolveContiguousMeasureIds(score, cursor, selection): readonly string[]`:**
     - If `selection !== null` and `score.measureMap.length > 0`:
       - Compute clamped `[lo, hi]` from `[Math.min(selection.startMeasureIdx, selection.endMeasureIdx), Math.max(selection.startMeasureIdx, selection.endMeasureIdx)]` within `0..score.measureMap.length - 1`.
       - Return `score.measureMap.slice(lo, hi + 1).map((m) => m.measureId)` (guaranteed contiguous in `measureMap` order).
     - Otherwise return `activeId ? [activeId] : []`.
   - **`resolveGroupMeasureIds(score, groupId): readonly string[]`:**
     - Returns all `measureId`s in `score.measureMap` whose `volta?.groupId === groupId` in ascending `measureMap` order.
   - **`buildCommand(action, score, cursor, selection): Command | null`:**
     - **`ToggleRepeat` (`{`, `}`, or `Cmd+K`):**
       - Resolve `measureId = resolveActiveMeasureId(score, cursor, selection)`. If `!measureId`, return `null`.
       - Return `{ type: "ToggleRepeat", measureId, side: action.side, ...(action.times !== undefined ? { times: action.times } : {}) }`.
     - **`CycleVolta` (`;`):**
       - Resolve `measureIds = resolveContiguousMeasureIds(score, cursor, selection)`. If `measureIds.length === 0`, return `null`.
       - Look up `meta = score.measureMap.find((m) => m.measureId === measureIds[0])`.
       - If `!meta?.volta`: return `{ type: "SetVolta", measureIds, numbers: [1], openRight: false }`.
       - If `meta.volta.numbers.length === 1 && meta.volta.numbers[0] === 1`:
         - Use `measureIds.length > 1 ? measureIds : resolveGroupMeasureIds(score, meta.volta.groupId)` (keeping multi-bar volta intact when cycling `1. -> 2.` without a multi-bar selection) and return `{ type: "SetVolta", measureIds: targetIds, numbers: [2], openRight: true }`.
       - Otherwise (`2.` or custom volta): return `{ type: "ClearVolta", measureId: measureIds[0]!, wholeGroup: true }`.
     - **`SetVolta` (`Cmd+K`):**
       - Resolve `measureIds = resolveContiguousMeasureIds(score, cursor, selection)`. If `measureIds.length === 0 || action.numbers.length === 0`, return `null`.
       - Return `{ type: "SetVolta", measureIds, numbers: action.numbers, ...(action.openRight !== undefined ? { openRight: action.openRight } : {}) }`.
     - **`CycleBarline` (`'`):**
       - Resolve `meta = resolveActiveMeasureMeta(score, cursor, selection)`. If `!meta`, return `null`.
       - Transition `barlineRight`: `undefined / "" / "repeat-end" / "repeat-both"` -> `"double"`, `"double"` -> `"final"`, `"final"` -> `""` (regular).
       - Return `{ type: "SetBarline", measureId: meta.measureId, barlineRight: nextRight }`.
     - **`SetBarline` (`Cmd+K`):**
       - Resolve `measureId = resolveActiveMeasureId(score, cursor, selection)`. If `!measureId`, return `null`.
       - Return `{ type: "SetBarline", measureId, ...(action.barlineLeft !== undefined ? { barlineLeft: action.barlineLeft } : {}), ...(action.barlineRight !== undefined ? { barlineRight: action.barlineRight } : {}) }`.
     - **`ClearVolta` (`Shift+L` or `Cmd+K`):**
       - Resolve `meta = resolveActiveMeasureMeta(score, cursor, selection)`.
       - If `!meta || !meta.volta`, return `null` (`F-12N2`: zero mutation and zero undo-stack pollution when no volta is present).
       - Return `{ type: "ClearVolta", measureId: meta.measureId, wholeGroup: action.wholeGroup ?? true }`.
   - **`rejectionMessage(action: RepeatVoltaAction): string`:**
     - `ClearVolta` -> `"No volta ending on the active measure."`
     - All other actions -> `"Select a measure to edit barlines, repeats, or voltas."`

#### B. Collision-Free `KeyIntentPolicy` Additions (`web/src/editor/domain/keyIntentPolicy.ts`, ~260 LOC `<= 500`)
Inside `KeyIntentPolicy.resolveArrange(ev, upper, mod)` (after `if (mod)`, sacred `A–G`, and `Shift+Digit2..8` guards):
```ts
// Repeats, Voltas & Structural Barlines (collision-free Arrange shortcuts: {, }, ;, ', Shift+L)
if (ev.key === "{") return { type: "ToggleRepeat", side: "start" };
if (ev.key === "}") return { type: "ToggleRepeat", side: "end" };
if (ev.key === ";" && !ev.shiftKey) return { type: "CycleVolta" };
if (ev.key === "'" && !ev.shiftKey) return { type: "CycleBarline" };
if (upper === "L" && ev.shiftKey) return { type: "ClearVolta", wholeGroup: true };
```
- Verified zero collisions:
  - `[` / `]` stay `ApplyVoicing` (`spread-close` / `spread-open`); `{` / `}` only match shifted braces.
  - `'` checks `!ev.shiftKey`, so UK `Shift+2` (`"`) stays `AddChordInterval(2)`.
  - `L` without Shift stays `OpenFocusScope("MiniDslStrip", "lyric")` in Arrange and `ToggleLoopBracket` in Rehearse.
  - `Alt+*` returns `null` at top of `resolve()`; non-Canvas focus scopes return `null`; `Rehearse` returns `RejectedInRehearse`.

#### C. Occurrence- & Volta-Safe Playhead Interpolation (`web/src/editor/domain/overlayProjector.ts`, ~394 LOC `<= 500`)
Inside `PlayheadInterpolationStrategy.project(frame, rendered, plan, isPaused)`:
```ts
let endX = measureHit.contentEndX;
if (plan) {
  let spanIdx = plan.playheadSpans.findIndex(
    (s) =>
      s.eventId === activeHit.eventId &&
      frame.timeSec >= s.startSec - 1e-6 &&
      frame.timeSec <= s.startSec + s.durationSec + 1e-6,
  );
  if (spanIdx < 0) {
    spanIdx = plan.playheadSpans.findIndex((s) => s.eventId === activeHit.eventId);
  }
  const nextSpan = spanIdx >= 0 ? plan.playheadSpans[spanIdx + 1] : undefined;
  const nextHit =
    nextSpan && nextSpan.measureId === frame.activeMeasureId
      ? rendered.events.get(nextSpan.eventId)
      : undefined;
  if (
    nextHit &&
    nextHit.pageIndex === activeHit.pageIndex &&
    nextHit.systemIndex === activeHit.systemIndex &&
    nextHit.anchorX > activeHit.anchorX
  ) {
    endX = nextHit.anchorX;
  }
}
```
- Within any bar, playhead smoothly interpolates from `activeHit.anchorX` to the next event's `anchorX` on the same system.
- On the last event of a bar before a repeat jump OR before skipping volta 1 into volta 2, `nextSpan.measureId !== frame.activeMeasureId`, so `endX` clamps cleanly to `measureHit.contentEndX`.

#### D. `EditorSession` LOC Budget Hygiene (`web/src/editor/domain/editorSession.ts`, ~479 LOC `<= 485 < 500`)
- Add 1 import (`RepeatVoltaPolicy`) and 1 compact `case` block (`6` lines) in `handleArrangeAction`:
  ```ts
  case "ToggleRepeat": case "CycleVolta": case "SetVolta": case "CycleBarline": case "SetBarline": case "ClearVolta": {
    const cmd = score ? RepeatVoltaPolicy.buildCommand(action, score, next.cursor, next.selection) : null;
    if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: RepeatVoltaPolicy.rejectionMessage(action) }]);
    next = this.stopIfPaused(next, effects);
    return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
  }
  ```
- Uses existing `origin: "edit"` cleanly (zero changes needed to `effects.ts`, `chordVoicePolicy.ts`, or `editorShell.ts`) because barline/volta commands mutate `MeasureMeta` without creating/deleting events (`createdEventId` is empty, preserving cursor and selection cleanly).
- Keeps `editorSession.ts` at **~479 LOC** (`21` lines under the `500` LOC ratchet in `domainPurity.test.ts`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All WASM compilation, DOM views, and browser Playwright harnesses stay strictly outside `web/src/editor/domain/` and `web/src/playback/core/`:

### 3.1 Go WASM Bridge, Delta Cache & Rebuild (`cmd/jiwa-wasm/`, `web/public/jiwa-core.wasm`, `web/src/core-client/`)
- **`cmd/jiwa-wasm/protocol.go`:** `BridgeHandler.Dispatch` already routes generically through `score.UnmarshalCommand` and `session.Dispatch`, emitting `Delta.UpdatedMeasures` with updated `MeasureMeta`. No protocol changes are required.
- **`web/src/core-client/deltaCache.ts`:** Already replaces `measureMap` entries via `patchByMeasure.get(meta.measureId)?.meta ?? meta`. No code change is required; `gate2Parity.test.ts` explicitly verifies `client.getScore()` deep-equals `JSON.parse(client.exportJson())` after every `SetBarline`, `ToggleRepeat`, `SetVolta`, `ClearVolta`, `Undo`, and `Redo` delta.
- **`cmd/jiwa-wasm/protocol_test.go`:** Add Go unit tests verifying `BridgeHandler.Dispatch` for `SetBarline`, `ToggleRepeat`, `SetVolta`, `ClearVolta`, Undo/Redo, invalid-target rejection, and `ImportMusicXMLBytes` + `CompilePlayback` on `joplin-maple-leaf-rag.mxl` (`145` unrolled steps) and `schumann-op41no1-mvt2.mxl` (`103` unrolled steps) with `0` repeat/ending warnings.
- **WASM Rebuild (`web/public/jiwa-core.wasm`):**
  ```bash
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm
  ```
  - Assert `gzip -9 -c web/public/jiwa-core.wasm | wc -c < 2621440` (`2.5 MB`, `F-11A`, `F-11N2`).
  - `web/vite.config.ts` automatically computes `__JIWA_WASM_HASH__` (SHA-256 first 12 hex chars of `web/public/jiwa-core.wasm`) and appends `?v=<sha256>` in `web/dist/assets/*.js` (`AGENTS.md` §1.3, `F-11A`).

### 3.2 Thin Web UI View Updates (`web/src/editor/adapters/`)
- **`commandPaletteView.ts`:** Append 10 explicit `PALETTE_ITEMS` entries:
  - `"Toggle Repeat Start (|:)"` (`{` -> `{ type: "ToggleRepeat", side: "start" }`)
  - `"Toggle Repeat End (:|)"` (`}` -> `{ type: "ToggleRepeat", side: "end" }`)
  - `"Cycle Volta Ending (1. / 2. / Clear)"` (`;` -> `{ type: "CycleVolta" }`)
  - `"Set 1st Ending (1.)"` (`""` -> `{ type: "SetVolta", numbers: [1], openRight: false }`)
  - `"Set 2nd Ending (2. Open)"` (`""` -> `{ type: "SetVolta", numbers: [2], openRight: true }`)
  - `"Clear Volta Ending"` (`Shift+L` -> `{ type: "ClearVolta", wholeGroup: true }`)
  - `"Cycle Barline (Regular / || / |])"` (`'` -> `{ type: "CycleBarline" }`)
  - `"Set Double Barline (||)"` (`""` -> `{ type: "SetBarline", barlineRight: "double" }`)
  - `"Set Final Barline (|])"` (`""` -> `{ type: "SetBarline", barlineRight: "final" }`)
  - `"Reset Regular Barline"` (`""` -> `{ type: "SetBarline", barlineRight: "" }`)
- **`shortcutModalView.ts`:** Append 2 legend rows:
  - `["{ / }", "Toggle Repeat Start (|:) / Repeat End (:|)"]`
  - `["; / ' / Shift+L", "Cycle Volta (1./2.) / Cycle Barline (||, |]) / Clear Volta"]`
- **`cursorMicroHudView.ts`:** Resolve active measure metadata via `RepeatVoltaPolicy.resolveActiveMeasureMeta(snap.score, snap.cursor, snap.selection)` and append `RepeatVoltaBadgeSpec.fromMeasureMeta(activeMeta).tokens()` alongside expression and grace/tuplet tokens so active bar badges (`|:`, `:|`, `||`, `|]`, `1.`, `2.`) render immediately in `.jiwa-micro-hud` (`F-12B`, `F-13A`).
- **`chromeHeaderView.ts`:** **UNTOUCHED** (`36px` height, `<= 6` control groups preserved, `F-12C`, `F-12N3`).
- **`editorShell.ts`:** **UNTOUCHED** (existing `"edit"` origin handles barline, repeat, and volta dispatch and coalesced re-render with zero extra plumbing).

### 3.3 Verification Harness Adapters (`gate2Parity.test.ts`, `planAndHotSwap.test.ts`, `ac25-repeats-and-voltas.spec.ts`)
- **`web/src/playback/core/__tests__/planAndHotSwap.test.ts`:** Add positive repeated-plan test (`F-11B`: `ValidatedPlaybackPlan.fromDTO`, `resolveFrameAt`, `LoopWindow`, `HotSwapReconciler` across repeated `measureId`s) and negative non-sequential `measureIndex` guard test (`F-11N1`, kills `M-17`, `M-22`).
- **`web/src/core-client/__tests__/gate2Parity.test.ts`:** Add Slice 5 Fixture #8 (repeat/volta/barline command replay + delta-cache deep-equality + Undo/Redo) and expand Test #6 corpus matrix to include all five repeated corpus scores (`verdi-la-donna-e-mobile.mxl`, `mozart-k458-mvt2.mxl`, `haydn-op74no1-mvt3.mxl`, `schumann-op41no1-mvt2.mxl`, `joplin-maple-leaf-rag.mxl`), asserting `0` repeat/ending warnings, exact unrolled `measureSpans.length` (`70`, `122`, `208`, `103`, `145`), `ValidatedPlaybackPlan.fromDTO` + `resolveFrameAt` + `resolveLoopWindow` success (`F-11B`, `F-11C`, kills `M-22`), and `pendingTimeouts() === 0`.
- **`web/e2e/ac25-repeats-and-voltas.spec.ts`:** Offline Playwright Chromium E2E using `attachOfflineGuard(page)` covering `F-13A` (keyboard `{`, `}`, `;`, `'`, `Shift+L` + Verovio `g.barLine`/`g.voltaBracket` + Micro-HUD + Undo/Redo), `F-13B` (`Cmd+K` palette execution), and `F-13C` (real menu upload of `joplin-maple-leaf-rag.mxl` and `schumann-op41no1-mvt2.mxl`, asserting `g.note` + `g.voltaBracket` positive bboxes, hidden `import-error-banner`, `0` repeat/ending warnings, playback advancing cleanly, and `guard.assertZeroErrors()`, `F-13N1`, kills `M-24`).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned ISP Ports (`web/src/editor/domain/ports.ts` — Untouched)

All `15` consumer-owned TypeScript interfaces in `web/src/editor/domain/ports.ts` remain strictly frozen (`<= 4` methods per interface; `DIP`: pure domain owns ports, adapters implement them):

| Port Interface | Methods | ISP Budget | Changes in Slice 5 |
| :--- | :---: | :---: | :--- |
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

Exact 1:1 TypeScript mirror of Wave 1 `pkg/core/score/command_repeat_volta.go` (importing `BarlineStyle` from `./score` written by Wave 1 `engraver-mei`; `web/src/contracts/index.ts` already re-exports `Command`):

```ts
  | {
      readonly type: "SetBarline";
      readonly measureId: string;
      readonly barlineLeft?: BarlineStyle | "";
      readonly barlineRight?: BarlineStyle | "";
      readonly repeatTimes?: number;
    }
  | {
      readonly type: "ToggleRepeat";
      readonly measureId: string;
      readonly side: "start" | "end";
      readonly times?: number;
    }
  | {
      readonly type: "SetVolta";
      readonly measureIds: readonly string[];
      readonly numbers: readonly number[];
      readonly text?: string;
      readonly openRight?: boolean;
    }
  | {
      readonly type: "ClearVolta";
      readonly measureId: string;
      readonly wholeGroup?: boolean;
    }
```

### 4.3 Frozen Editor Action & Shortcut Mapping

| User Trigger | `EditorAction` | Dispatched `Command` | Empty / Invalid Target Behavior |
| :--- | :--- | :--- | :--- |
| `{` (`Shift+[`) or `Cmd+K` Repeat Start | `{ type: "ToggleRepeat", side: "start" }` | `ToggleRepeat(side: "start")` | Polite announcement if no measure |
| `}` (`Shift+]`) or `Cmd+K` Repeat End | `{ type: "ToggleRepeat", side: "end" }` | `ToggleRepeat(side: "end")` | Polite announcement if no measure |
| `;` or `Cmd+K` Cycle Volta | `{ type: "CycleVolta" }` | `SetVolta([1])` -> `SetVolta([2], openRight)` -> `ClearVolta(wholeGroup: true)` | Polite announcement if no measure |
| `'` or `Cmd+K` Cycle Barline | `{ type: "CycleBarline" }` | `SetBarline(barlineRight: "double" \| "final" \| "")` | Polite announcement if no measure |
| `Shift+L` or `Cmd+K` Clear Volta | `{ type: "ClearVolta", wholeGroup: true }` | `ClearVolta(wholeGroup: true)` | Polite no-op when measure has no volta (`F-12N2`) |
| `Cmd+K` Explicit Volta / Barline | `SetVolta` / `SetBarline` | `SetVolta` / `SetBarline` | Polite announcement if no measure |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-editor-repeats` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm or Go dependencies; pinned `go.mod` and `web/package-lock.json` |
| **III. Config & IV. Backing Services** | Zero backend servers, secrets, or external CDNs; `JIWA_PAGES_URL` env var configures live Pages verification |
| **V. Build, Release, Run** | Reproducible `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` + `npm run build` embedding content-hashed `jiwa-core.wasm?v=<sha256>` (`AGENTS.md` §1.3) |
| **VI. Stateless Processes** | `RepeatVoltaPolicy`, `KeyIntentPolicy`, `PlayheadInterpolationStrategy`, and `validatePlaybackPlanDTO` are 100% pure stateless modules; `EditorSession` holds all UI state in immutable `EditorSnapshot` transitions |
| **IX. Disposability** | `EditorShell.dispose()` and `WasmScoreCoreClient.dispose()` cleanly cancel `rAF`, timers, listeners, and Go runtime timeouts (`pendingTimeouts() === 0` in `gate2Parity.test.ts`) |
| **X. Dev/Prod Parity** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile identical `pkg/core/**` source, enforced byte-for-byte in `gate2Parity.test.ts` across all five repeated corpus scores |
| **XI. Logs & 12-Factor Agent** | Zero `console.error` / uncaught page errors (enforced by `attachOfflineGuard`); structured `DomainError` and `MusicXMLWarning` surfaces separate fatal errors (`import-error-banner`) from non-fatal warnings (`import-warning-banner`) |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type in `web-editor-repeats` owns real domain invariants and behavioral methods (zero anemic `0`-method data structs):

- **Aggregate Root (`EditorSession`):** Enforces posture mutability (`CanMutateInPostureSpec`), paused-transport stop discipline (`RequiresStopBeforeEditSpec`), hot-edit plan recompilation (`CanHotEditWhilePlayingSpec`), and single-entry `applyAction(action) -> TransitionResult` across all barline, repeat, and volta commands while delegating policy logic cleanly to stay `<= 485` LOC.
- **Rich Value Objects (`RepeatVoltaBadgeSpec`, `ValidatedPlaybackPlan`, `LoopWindow`):**
  - `RepeatVoltaBadgeSpec` (`fromMeasureMeta`, `isEmpty`, `tokens`, `format`) encapsulates canonical Micro-HUD badge formatting (`|:`, `:|`, `:|:`, `||`, `|]`, `1.`, `2.`) with repeat-count decoration when `repeatTimes > 2`.
  - `ValidatedPlaybackPlan` (`fromDTO`, `resolveFrameAt`, `resolveLoopWindow`, `findScheduleStartIndex`, `findNextBeatBoundary`) enforces sequential `MeasureSpan.measureIndex` and gapless `PlayheadSpan` invariants across unrolled repeated timelines (`F-11B`, `F-11N1`).
  - `LoopWindow` (`fromBracket`, `durationSec`, `contains`, `reclampTo`, `toBracket`) models validated sequential bar-step loop ranges over unrolled `MeasureSpan` arrays.
- **Strategy Pattern (`RepeatVoltaPolicy`, `KeyIntentPolicy`, `PlayheadInterpolationStrategy`, `HotSwapReconciler`):**
  - `RepeatVoltaPolicy` (`resolveActiveMeasureId`, `resolveActiveMeasureMeta`, `resolveContiguousMeasureIds`, `buildCommand`, `rejectionMessage`) encapsulates measure-range resolution, 3-state volta cycling, side-preserving barline cycling, and idempotent empty-volta no-op guarding (`F-12N2`).
  - `KeyIntentPolicy` encapsulates 4-scope collision-free keyboard intent mapping (`{`, `}`, `;`, `'`, `Shift+L`) across Arrange, Rehearse, and modal/input focus scopes (`F-12A`, `F-12N1`).
  - `PlayheadInterpolationStrategy` encapsulates occurrence-matched, volta-jump-safe 60fps playhead interpolation across repeated measures.
  - `HotSwapReconciler` reconciles sustaining voices across beat-boundary edits without relying on unique `measureId` or `eventId` keys.
- **Specification Pattern (`CanMutateInPostureSpec`, `CanHotEditWhilePlayingSpec`, `RequiresStopBeforeEditSpec`):** Composable predicate objects guarding every command mutation boundary without scattering posture or transport checks across adapters.
- **Adapter / Facade Pattern (`EditorShell`, `BridgeHandler`, `ImmutableDeltaScoreCache`):** Isolate DOM views (`CommandPaletteView`, `ShortcutModalView`, `CursorMicroHudView`), keyboard listeners, `rAF` render coalescing, and Go WASM JSON envelopes behind the 15 untouched ISP ports in `ports.ts`.
