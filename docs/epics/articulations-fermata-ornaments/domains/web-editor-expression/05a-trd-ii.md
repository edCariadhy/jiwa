# 05a. TRD II — Domain & Essential Complexity Design (`web-editor-expression`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `web-editor-expression` (Wave 3 — depends on Wave 1 `score-core` & `engraver-mei` and Wave 2 `musicxml-playback`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`web-editor-expression`)  
> **State Diagram:** `state_diagram_needed: false` *(inherits `04a`/`02b`/`01`: expression toggles are atomic commands dispatched through the existing `EditorSession` pipeline with zero new postures, substates, focus scopes, or lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_contracts` imports `[]`; `web_core_client`, `web_playback`, and `web_editor` import `["web_contracts"]` only; `Rational` is never duplicated)  
> **Exclusive Write Scope:** `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**` *(excluding `web/src/editor/domain/ports.ts`)*, `web/e2e/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,index,engraver,playback,ports,rational}.ts`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `web/src/editor` has no typed commands, collision-free shortcuts, Command Palette actions, or Micro-HUD readouts for articulations, fermatas, or ornaments, and `web/public/jiwa-core.wasm` does not yet bundle Wave 1–2 expression support. This design widens `web/src/contracts/commands.ts` with `ToggleArticulation`, `SetFermata`, and `ToggleOrnament`, rebuilds the cache-busted WASM bridge (`< 2.5 MB` gzip-9) with full CLI-WASM parity and playback plan validation, and extracts a pure `ExpressionPolicy` deep module so `editorSession.ts` stays at or under 500 lines while `ports.ts` and the 36px header remain untouched. Real Chromium E2E tests verify keyboard editing, rest fermatas, Command Palette ornaments, Undo/Redo, and `.mxl` corpus uploads end to end with zero errors.

## At-a-Glance Snapshot

| Dimension | Design Decision |
| :--- | :--- |
| **Exclusive Write Scope** | `commands.ts`, `cmd/jiwa-wasm/**`, `jiwa-core.wasm`, `core-client/**`, `playback/**`, `editor/**`, `e2e/**` |
| **New Pure Domain Module** | `web/src/editor/domain/expressionPolicy.ts` (`ExpressionTargetSet`, `ExpressionBadgeSpec`, `ExpressionPolicy`) |
| **Collision-Free Keymap** | `Shift+S` stacc, `U` acc, `Shift+U` marc, `Shift+T` ten, `H` fermata, `Shift+R` trill, `O` turn, `Shift+O` mordent |
| **UI Surfaces** | 8 `Cmd+K` palette actions, 8 `?` legend entries, Micro-HUD expression badges; header untouched (`<= 6`) |
| **WASM & Playback Gate** | `gzip -9 jiwa-core.wasm < 2,621,440 B`, `?v=<sha256>`, `planValidation.ts` + `gate2Parity.test.ts` green |
| **Hard Ratchets** | `editorSession.ts <= 500` LOC (currently `492`), `ports.ts` untouched (`15` ports, `<= 4` methods), `0` DOM in `domain/` |

---

## 1. First-Principles Domain Invariants

Before referencing DOM listeners, Vite bundles, or Playwright locators, `web-editor-expression` is governed by **eight irreducible domain truths** across the pure `EditorSession` reducer and playback/WASM verification boundaries:

$$\text{ApplyAction}: \text{EditorSnapshot}_t \times \text{EditorAction} \longrightarrow (\text{EditorSnapshot}_{t+1} \times \text{EditorEffect}^*)$$

$$\text{ResolveExpressionTargets}: (\text{ScoreDTO}, \text{CursorPosition}, \text{Selection2D}?, \text{lastEnteredEventId}?, \text{allowRest}) \longrightarrow \text{ExpressionTargetSet}$$

### 1.1 Irreducible Domain Truths (`WEE-INV-1` – `WEE-INV-8`)

1. **Zero Direct AST Mutation — Strict Option B Command Dispatch (`AGENTS.md` §1.2):**
   - `web/src/editor/**` NEVER mutates `EventDTO.articulations`, `EventDTO.fermata`, or `EventDTO.ornaments` in place. Every expression edit emits a typed `Command` (`ToggleArticulation`, `SetFermata`, `ToggleOrnament`, or a single `BatchCommand` wrapping them for multi-event `Selection2D` selections) via `DispatchCommand` effects to `ScoreCorePort`.
   - `Rehearse` posture and read-only `#s=` hash locks reject all expression actions via `CanMutateInPostureSpec`, emitting a polite announcement and zero commands.
   - `Paused` transport stops cleanly before dispatching an expression mutation (`stopIfPaused`), while `Playing` transport in Arrange triggers `CompileAndHotSwapPlan` after `DispatchSucceeded` (`CanHotEditWhilePlayingSpec`).
2. **Deterministic Target Resolution & Event-Kind Partitioning (`AC-12`, `AC-13`, `F-12A`, `F-13A`, `F-13B`):**
   - Pitched-only expressions (`ToggleArticulation`, `ToggleOrnament`) permit only `NoteEventDTO` and `ChordEventDTO` (`CanApplyPitchedExpressionSpec`); `ToggleFermata` permits `NoteEventDTO`, `ChordEventDTO`, **and** `RestEventDTO`.
   - Target resolution follows one strict deterministic precedence across both command construction and Micro-HUD badge display:
     1. **Explicit `Selection2D` (`selection !== null`):** Resolve `selection.resolveLocatedEvents(score)`, filtering to pitched events when `!allowRest`. Never silently fall back to `lastEnteredEventId` when an explicit selection contains only rests — return an empty target set and announce a polite rejection instead.
     2. **Unselected `NoteEntry` / `ChordStack` (`selection === null`):**
        - First check `lastEnteredEventId`: if it resolves to `lastLoc` on the active `cursor.staffId` and `cursor.voiceSlot` (or `cursor.isGhostEnd()`) and satisfies `allowRest || lastLoc.event.kind !== "rest"`, target `[lastLoc]`. This guarantees that entering a note (`C`) in `NoteEntry` mode (which auto-advances the cursor to the trailing gap rest) followed immediately by `Shift+S`, `U`, `H`, `Shift+R` applies **all four** expressions — including `H` (fermata) — to the just-entered note, not the trailing auto-rest (`F-13A`).
        - Second check `cursor.resolveEventAt(score)` (enabling `H` on an unselected bar-1 rest immediately after boot, or after stepping to another staff via `J`/`K`).
        - Third check `CursorPosition.previousEventBeforeSlot(score, cursor.staffId, cursor.voiceSlot, cursor.measureId, cursor.offset)`.
3. **Uniform Multi-Event `BatchCommand` Semantics & 1-Step Atomic Undo (`AC-12`, `F-12A`):**
   - Single-target resolution emits the bare command (`ToggleArticulation`, `SetFermata`, or `ToggleOrnament`) directly.
   - Multi-target resolution (`targets.count() > 1`) emits one `BatchCommand` so 1-step Undo reverts the entire selection atomically:
     - **`ToggleArticulation(a)` / `ToggleOrnament(o)`:** If **every** target already carries `a`/`o`, toggle it off on all targets; otherwise toggle it on only for targets missing `a`/`o` (producing a uniform result without inverting mixed selections).
     - **`ToggleFermata`:** If **every** target already carries any `fermata !== undefined`, emit `SetFermata(null)` for all targets; otherwise emit `SetFermata("normal")` for all targets.
   - Because `score-core` expression commands commit via `replaceSingleEvent` with empty `createdEventId`, `ChordVoicePolicy.reconcileAfterDispatch` preserves both `cursor` and `lastEnteredEventId`, enabling chained `Shift+S -> U -> H -> Shift+R` edits without losing focus.
4. **Layout-Independent, Collision-Free Arrange Keymap (`AC-12`, `F-12A`, `F-12N1`, kills `M-22`):**
   - All 8 expression shortcuts live inside `KeyIntentPolicy.resolveArrange` strictly below the `if (mod)` block and the sacred `A–G` / `Shift+A..G` guard:
     - `Shift+S` (`ToggleArticulation("staccato")`), `U` (`ToggleArticulation("accent")`), `Shift+U` (`ToggleArticulation("marcato")`), `Shift+T` (`ToggleArticulation("tenuto")`), `H` (`ToggleFermata`), `Shift+R` (`ToggleOrnament("trill")`), `O` (`ToggleOrnament("turn")`), `Shift+O` (`ToggleOrnament("mordent")`).
   - Preserves sacred `A–G` pitch entry, bans `Shift+A..G` and `Alt+*`, avoids `"` (UK `Shift+2` collision), preserves `S` (slur), `T` (tie), `R` (rest), `Cmd/Ctrl+S` (save), `Cmd/Ctrl+O` (open), and keeps non-Canvas focus scopes (`MiniDslStrip`, `InlineTokenEditor`, `CommandPalette`) 100% isolated.
5. **Strict Domain Purity, LOC & Chrome Detox Ratchets (`AC-12`, `F-12N2`–`F-12N4`, kills `M-08`, `M-22`):**
   - Every non-test file under `web/src/editor/domain/*.ts` stays `<= 500` LOC with zero DOM, browser global, WASM, Verovio, or `../adapters/` imports (`domainPurity.test.ts`). Specifically, `web/src/editor/domain/editorSession.ts` stays `<= 500` LOC (currently `492` LOC) by delegating all expression target resolution, command construction, and HUD badge formatting to `expressionPolicy.ts`.
   - `web/src/editor/domain/ports.ts` stays **100% untouched** (`15` interfaces, each `<= 4` methods).
   - `web/src/editor/adapters/chromeHeaderView.ts` stays **100% untouched** (`36px` height, `<= 6` top-level control groups).
   - Non-test files under `web/src/editor/` explicitly wire `ToggleArticulation`, `SetFermata`, and `ToggleOrnament` so `scripts/goal-corpus-oracle.sh` (`pillar:editor-commands`) matches `Articulation|Fermata|Ornament`.
6. **WASM Payload Budget & Cache-Busting Integrity (`AC-11`, `F-11A`, `F-11N1`, `F-11N2`):**
   - Rebuilt `web/public/jiwa-core.wasm` (built via `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`) stays strictly `< 2,621,440 B` (`2.5 MB`) under `gzip -9`.
   - Vite production build (`web/dist/`) continues embedding `./jiwa-core.wasm?v=<sha256-12>` and `./wasm_exec.js?v=<sha256-12>` (`vite.config.ts` / `wasmLoader.ts`).
7. **Playback Plan Validation & CLI-WASM Byte Parity (`AC-11`, `F-11B`, `F-11C`, kills `M-21`):**
   - `ValidatedPlaybackPlan.fromDTO` (`web/src/playback/core/planValidation.ts`) validates fermata-stretched plans (`bach-bwv10.7`, `weber-concertino-clarinet`), shortened staccato sounding gates, and multi-slice diatonic ornaments (multiple `TimedEvent`s sharing `eventId` with strictly 1 `PlayheadSpan` per AST `eventId`) with zero errors; `LookaheadWindowPolicy` assigns globally unique `voiceId`s per slice index.
   - `gate2Parity.test.ts` proves byte-identical `.jiwa.json`, `PlaybackPlan` (`humanize: true` and `false`), `LintDiagnostic[]`, exported MusicXML, and JW1 rehearsal hashes between native `jiwa-cli` and browser `jiwa-wasm` on expression command replays and corpus `.mxl` files (`bach-bwv10.7.mxl`, `weber-concertino-clarinet.mxl`).
8. **Zero-Error Real-User E2E & Frozen-Path Law (`AC-13`, `AC-14`, `F-13*`, `F-14*`):**
   - `web/e2e/ac23-articulations-fermata-ornaments.spec.ts` drives the real browser UI (keyboard, `Cmd+K`, Undo, `.mxl` file chooser) and asserts actual rendered Verovio SVG elements (`g.artic`, `g.fermata`, `g.trill`, `g.turn`, `g.mordent`) with positive bounding boxes, updated Micro-HUD badges, zero error banners, zero expression warnings, and zero console/page/HTTP `>= 400` errors.
   - Zero edits to `docs/ontology.cue`, `pkg/core/**`, `web/src/engraver/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, or `Makefile`.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Expression editing reuses the existing `EditorSession` postures (`arrange` / `rehearse`), substates (`NoteEntry` / `Navigate` / `ChordStack`), and focus scopes (`Canvas` / `CommandPalette`) via atomic single-step commands, introducing zero new stateful lifecycles or approval workflows.

---

## 2. Essential Complexity (Pure Domain Core)

All pure expression target resolution, batch command synthesis, HUD badge formatting, keymap routing, and playback plan validation stay strictly free of DOM, browser globals, WASM, or Verovio imports:

```text
web/src/contracts/
  commands.ts                        # UPGRADED (~215 LOC): ToggleArticulation, SetFermata, ToggleOrnament

web/src/editor/domain/               # PURE DOMAIN CORE (0 DOM, 0 WASM, 0 Verovio, <= 500 LOC/file)
  expressionPolicy.ts                # NEW (~175 LOC): ExpressionTargetSet, ExpressionBadgeSpec, ExpressionPolicy
  specifications.ts                  # UPGRADED (~196 LOC): adds CanApplyPitchedExpressionSpec
  actions.ts                         # UPGRADED (~176 LOC): ToggleArticulation, ToggleFermata, ToggleOrnament
  keyIntentPolicy.ts                 # UPGRADED (~245 LOC): 8 collision-free Arrange expression shortcuts
  editorSession.ts                   # UPGRADED (~497 LOC, <= 500 cap): delegates expression actions to ExpressionPolicy
  ports.ts                           # UNTOUCHED (15 interfaces, <= 4 methods each)

web/src/playback/core/               # PURE PLAYBACK CORE (verified unchanged; new expression plan tests)
  planValidation.ts                  # VERIFIED UNCHANGED (validates fermata, staccato & ornament slices)
  validatedPlan.ts | policies.ts | hotSwap.ts  # VERIFIED UNCHANGED
```

### 2.1 Detailed Pure Core Designs

#### A. `ExpressionTargetSet`, `ExpressionBadgeSpec` & `ExpressionPolicy` (`web/src/editor/domain/expressionPolicy.ts`, ~175 LOC)

1. **`ExpressionTargetSet` (Immutable Value Object):**
   - Wraps `readonly LocatedEvent[]` produced by target resolution.
   - Methods:
     - `isEmpty(): boolean`
     - `count(): number`
     - `events(): readonly LocatedEvent[]`
     - `primary(): LocatedEvent | null`
     - `allHaveArticulation(kind: ArticulationKind): boolean`
     - `allHaveFermata(): boolean`
     - `allHaveOrnament(kind: OrnamentKind): boolean`
2. **`ExpressionBadgeSpec` (Immutable Value Object):**
   - Canonical compact HUD labels mirroring MEI/notation conventions:
     - Articulations: `staccato -> "stacc"`, `accent -> "acc"`, `marcato -> "marc"`, `tenuto -> "ten"`.
     - Fermata: `normal -> "fermata"`, `angled -> "fermata (angled)"`, `square -> "fermata (square)"`.
     - Ornaments: `trill -> "trill"`, `turn -> "turn"`, `mordent -> "mordent"`.
   - Static factory `ExpressionBadgeSpec.fromEvent(ev: EventDTO | null): ExpressionBadgeSpec` collects tokens in deterministic order (`articulations`, then `fermata`, then `ornaments`).
   - Methods: `isEmpty(): boolean`, `tokens(): readonly string[]`, `format(): string` (joins with `", "`, e.g., `"stacc, acc, fermata, trill"`).
3. **`ExpressionPolicy` (Pure Strategy / Policy):**
   - Uses `CanApplyPitchedExpressionSpec` from `specifications.ts`.
   - `resolveTargets(score, cursor, selection, lastEnteredEventId, allowRest): ExpressionTargetSet`:
     - Uses flat early-return guard clauses (`nesting <= 3`, `fn <= 40 LOC`):
       - If `selection !== null`: return `ExpressionTargetSet.of(selection.resolveLocatedEvents(score).filter(loc => allowRest || pitchedSpec.isSatisfiedBy(loc.event)))`.
       - Check `lastEnteredEventId` on same `cursor.staffId` & `cursor.voiceSlot` (or `cursor.isGhostEnd()`): if present and `allowRest || pitchedSpec.isSatisfiedBy(lastLoc.event)`, return `ExpressionTargetSet.of([lastLoc])`.
       - Check `cursor.resolveEventAt(score)`: if present and `allowRest || pitchedSpec.isSatisfiedBy(atCursor.event)`, return `ExpressionTargetSet.of([atCursor])`.
       - Check `CursorPosition.previousEventBeforeSlot(...)`: if present and `allowRest || pitchedSpec.isSatisfiedBy(prev.event)`, return `ExpressionTargetSet.of([prev])`.
       - Return `ExpressionTargetSet.empty()`.
   - `resolveHudEvent(score, cursor, selection, lastEnteredEventId): EventDTO | null`:
     - Calls `resolveTargets(score, cursor, selection, lastEnteredEventId, true).primary()?.event ?? null` so the Micro-HUD always reflects the exact event targeted by expression shortcuts (both selected events in `Navigate` and just-entered events in `NoteEntry`).
   - `buildCommand(action: ExpressionAction, score, cursor, selection, lastEnteredEventId): Command | null`:
     - For `ToggleArticulation`: resolve pitched targets (`allowRest = false`). If empty, return `null`. If `count() === 1`, emit single `ToggleArticulation`. If `count() > 1`, select targets to toggle (`allHave ? all : missing`) and wrap in `{ type: "BatchCommand", label: "Toggle " + action.articulation, commands }`.
     - For `ToggleFermata`: resolve any targets (`allowRest = true`). If empty, return `null`. Compute `nextFermata = targets.allHaveFermata() ? null : (action.fermata ?? "normal")`. Emit single `SetFermata` for 1 target, or `{ type: "BatchCommand", label: nextFermata ? "Set fermata" : "Clear fermata", commands }` for multiple targets.
     - For `ToggleOrnament`: mirror `ToggleArticulation` with `allowRest = false` and `ToggleOrnament` commands.
   - `rejectionMessage(action: ExpressionAction): string`:
     - Returns concise polite screen-reader feedback (`"Articulations require a note or chord."`, `"Ornaments require a note or chord."`, or `"No event selected for fermata."`).

#### B. `KeyIntentPolicy` Collision-Free Expression Bindings (`web/src/editor/domain/keyIntentPolicy.ts`)
Add directly inside `resolveArrange(ev, upper, mod)` right beside the existing `R`/`T`/`S` bindings (strictly below `if (mod)` and sacred `A–G` guards):

```ts
if (upper === "S" && ev.shiftKey) return { type: "ToggleArticulation", articulation: "staccato" };
if (upper === "U") {
  return { type: "ToggleArticulation", articulation: ev.shiftKey ? "marcato" : "accent" };
}
if (upper === "T" && ev.shiftKey) return { type: "ToggleArticulation", articulation: "tenuto" };
if (upper === "H" && !ev.shiftKey) return { type: "ToggleFermata" };
if (upper === "R" && ev.shiftKey) return { type: "ToggleOrnament", ornament: "trill" };
if (upper === "O") {
  return { type: "ToggleOrnament", ornament: ev.shiftKey ? "mordent" : "turn" };
}
```

#### C. `EditorSession` Delegation Within 500-LOC Ratchet (`web/src/editor/domain/editorSession.ts`)
`editorSession.ts` currently stands at `492` LOC (ceiling `500` LOC). Adding `import { ExpressionPolicy } from "./expressionPolicy";` (+1 line) and a 5-line delegation case in `handleArrangeAction` brings it to `498` LOC (`<= 500` LOC):

```ts
case "ToggleArticulation": case "ToggleFermata": case "ToggleOrnament": {
  const cmd = score ? ExpressionPolicy.buildCommand(action, score, next.cursor, next.selection, next.lastEnteredEventId) : null;
  if (!cmd) return this.commit(next, [{ type: "AnnouncePolite", message: ExpressionPolicy.rejectionMessage(action) }]);
  next = this.stopIfPaused(next, effects);
  return this.commit(next, [...effects, { type: "DispatchCommand", origin: "edit", command: cmd }]);
}
```

#### D. Playback Core Verification (`web/src/playback/core/`)
Audit of `planValidation.ts`, `validatedPlan.ts`, `policies.ts`, and `hotSwap.ts` confirms zero production code changes are needed:
- `validateMeasureSpans` and `validatePlayheadSpans` enforce gapless `startSec`/`durationSec` alignment ending at `totalDurationSec` within `1e-6 s`, which matches Wave 2's exact `*big.Rat` global `fermataTimeline`.
- `validateEvents` accepts shortened staccato `TimedEvent`s (`durationSec < playheadSpan.durationSec`) and sequential ornament slices sharing one `eventId` (sorted by `startSec`, strictly `1` `PlayheadSpan` per AST `eventId`).
- `LookaheadWindowPolicy.collectDueNotes` embeds array index `idx` into every `voiceId`, keeping rapid trill/turn/mordent slices collision-free during Web Audio scheduling.
- `web/src/playback/core/__tests__/planAndHotSwap.test.ts` adds dedicated tests verifying fermata-stretched measures, staccato gate shortening, and multi-slice diatonic ornaments through `ValidatedPlaybackPlan.fromDTO` and `LookaheadWindowPolicy`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 WASM Bridge & Cache-Busted Build (`cmd/jiwa-wasm/`, `web/public/jiwa-core.wasm`, `web/src/core-client/`)
- **`cmd/jiwa-wasm/protocol.go`:** Already routes `Dispatch` generically via `score.UnmarshalCommand` -> `session.Dispatch`, `ImportMusicXMLBytes`, `ExportMusicXML`, `CompilePlayback`, and `EncodeRehearsalLink`. No production bridge edits are needed; `cmd/jiwa-wasm/protocol_test.go` adds unit tests verifying `ToggleArticulation`, `SetFermata` (note, chord, rest, clear), `ToggleOrnament`, rest rejection (`ErrInvalidTarget`), and 1-step Undo/Redo through `BridgeHandler`.
- **WASM Rebuild & Budget:** Rebuild `web/public/jiwa-core.wasm` with `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm` after Wave 1 and Wave 2 Go changes are merged, asserting `gzip -9 -c web/public/jiwa-core.wasm | wc -c < 2621440` (`F-11A`, `F-11N1`).
- **Cache-Busting (`AGENTS.md` §1.3):** `web/vite.config.ts` hashes `public/jiwa-core.wasm` and `public/wasm_exec.js` into `__JIWA_WASM_HASH__` / `__JIWA_WASM_EXEC_HASH__` (`?v=<sha256-12>`), verified directly against built `web/dist/assets/*.js` (`F-11A`, `F-11N2`).
- **`web/src/core-client/`:** `ImmutableDeltaScoreCache` splices updated `MeasureDTO` objects verbatim (carrying `articulations`, `fermata`, `ornaments` with zero field stripping). `web/src/core-client/__tests__/gate2Parity.test.ts` extends Gate #2 with:
  1. An expression replay script (`ToggleArticulation`, `SetFermata` on note/chord/rest, `ToggleOrnament`, `BatchCommand`, Undo/Redo) proving byte-identical `.jiwa.json`, `PlaybackPlan` (clean + humanized), `LintDiagnostic[]`, MusicXML export, and JW1 link between `jiwa-cli` and `jiwa-wasm` (`F-11C`, kills `M-21`).
  2. Real corpus `.mxl` parity & `ValidatedPlaybackPlan.fromDTO` checks on `choral/bach-bwv10.7.mxl` (16 fermatas) and `ensemble/weber-concertino-clarinet.mxl` (m37 rest fermatas, staccatos, accents, trills, turns), asserting `0` expression `WarnUnsupportedElement` warnings and `0` `planValidation.ts` errors (`F-11B`, `F-11C`).

### 3.2 Thin Web Editor Adapter Views (`web/src/editor/adapters/`)
- **`commandPaletteView.ts`:** Append all 8 expression actions (`Toggle Staccato` `Shift+S`, `Toggle Accent` `U`, `Toggle Marcato` `Shift+U`, `Toggle Tenuto` `Shift+T`, `Toggle Fermata` `H`, `Toggle Trill` `Shift+R`, `Toggle Turn` `O`, `Toggle Mordent` `Shift+O`) to `PALETTE_ITEMS` (`F-12B`, `F-13C`).
- **`shortcutModalView.ts`:** Add grouped expression legend rows documenting all 8 shortcuts (`Shift+S / U / Shift+U / Shift+T`, `H`, `Shift+R / O / Shift+O`) (`F-12B`).
- **`cursorMicroHudView.ts`:** Resolve active event via `ExpressionPolicy.resolveHudEvent(snap.score, snap.cursor, snap.selection, snap.lastEnteredEventId)`, compute `const exprText = ExpressionBadgeSpec.fromEvent(hudEv).format()`, and append ` · ${exprText}` when non-empty inside the existing `role="status"` pill (`F-12C`, `F-13A`).
- **`chromeHeaderView.ts`:** Untouched — remains 36px with strictly `6` control groups (`F-12N4`, kills `M-22`).

### 3.3 Offline Chromium E2E Verification (`web/e2e/ac23-articulations-fermata-ornaments.spec.ts`)
Uses `attachOfflineGuard` (`web/e2e/helpers/offlineHarness.ts`) to guarantee zero console errors, zero uncaught page errors, and zero HTTP `>= 400` responses (`F-13N1`):
- **`F-13A` (Keyboard entry + expressions + Micro-HUD + Undo):** Boot `Single Melody`, enter `c`, press `Shift+S`, `U`, `H`, `Shift+R` -> assert rendered `.jiwa-page svg g.artic`, `g.fermata`, and `g.trill` elements exist with positive bounding boxes, assert `.jiwa-micro-hud` displays `stacc, acc, fermata, trill`, press Undo (`Control+z`) 4 times and assert each SVG group and badge clears cleanly.
- **`F-13B` (Rest fermata via keyboard):** On `Single Melody`, click/select a rendered `g.rest` (or `g.mRest`), press `H` -> assert `g.fermata` renders with positive bounding box and Micro-HUD displays `fermata`; Undo removes `g.fermata`.
- **`F-13C` (`Cmd+K` Turn & Mordent):** Enter a note, open Command Palette (`Control+k`), filter `"Toggle Turn"` + `Enter` -> assert visible `g.turn` with positive bbox; open `Control+k`, filter `"Toggle Mordent"` + `Enter` -> assert visible `g.mordent` with positive bbox.
- **`F-13D` (Real `.mxl` corpus uploads):** Upload `testdata/corpus/choral/bach-bwv10.7.mxl` (asserting `g.fermata` count `>= 16` with positive bboxes) and `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` (asserting `g.fermata`, `g.artic`, and `g.trill` elements with positive bboxes) via the real file menu entry point, asserting hidden error banner, zero expression warnings in the warning banner, and zero console/page errors.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Widened Command Contract (`web/src/contracts/commands.ts`)

Imports `ArticulationKind`, `FermataKind`, and `OrnamentKind` from `./score` (added in Wave 1 `engraver-mei`; `web/src/contracts/index.ts` already re-exports `Command` so `index.ts` is not touched):

```ts
  | {
      readonly type: "ToggleArticulation";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly articulation: ArticulationKind;
    }
  | {
      readonly type: "SetFermata";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly fermata: FermataKind | null;
    }
  | {
      readonly type: "ToggleOrnament";
      readonly measureId: string;
      readonly voiceId: string;
      readonly eventId: string;
      readonly ornament: OrnamentKind;
    };
```

### 4.2 New Editor Actions (`web/src/editor/domain/actions.ts`)

```ts
  | { readonly type: "ToggleArticulation"; readonly articulation: ArticulationKind }
  | { readonly type: "ToggleFermata"; readonly fermata?: FermataKind }
  | { readonly type: "ToggleOrnament"; readonly ornament: OrnamentKind }
```

### 4.3 Consumer-Owned ISP Ports (`web/src/editor/domain/ports.ts` — 100% Untouched)

All 15 segregated consumer ports in `web/src/editor/domain/ports.ts` remain untouched and strictly `<= 4` methods per interface (`CommandDispatcherPort` 4, `ScoreQueryPort` 4, `ScorePersistencePort` 4, `ScoreInteropPort` 4, `AsyncLifecyclePort` 2, `ScoreEngraverPort` 3, `PlaybackControlPort` 4, `PlaybackPlanPort` 4, `PlaybackRehearsePort` 4, `PlaybackAuditionPort` 1, `PlaybackObserverPort` 4, `SheetOverlayViewPort` 4, `ViewportScrollPort` 1, `BrowserFilePort` 4, `UiInteractionPort` 4). `CommandDispatcherPort.dispatch(cmd: Command)` accepts the three new expression commands with zero port expansion.

### 4.4 Pure Expression Policy Contract (`web/src/editor/domain/expressionPolicy.ts`)

```ts
export type ExpressionAction =
  | { readonly type: "ToggleArticulation"; readonly articulation: ArticulationKind }
  | { readonly type: "ToggleFermata"; readonly fermata?: FermataKind }
  | { readonly type: "ToggleOrnament"; readonly ornament: OrnamentKind };

export class ExpressionTargetSet {
  public static empty(): ExpressionTargetSet;
  public static of(events: readonly LocatedEvent[]): ExpressionTargetSet;
  public isEmpty(): boolean;
  public count(): number;
  public events(): readonly LocatedEvent[];
  public primary(): LocatedEvent | null;
  public allHaveArticulation(kind: ArticulationKind): boolean;
  public allHaveFermata(): boolean;
  public allHaveOrnament(kind: OrnamentKind): boolean;
}

export class ExpressionBadgeSpec {
  public static fromEvent(ev: EventDTO | null): ExpressionBadgeSpec;
  public isEmpty(): boolean;
  public tokens(): readonly string[];
  public format(): string;
}

export class ExpressionPolicy {
  public static resolveTargets(
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
    allowRest: boolean,
  ): ExpressionTargetSet;
  public static resolveHudEvent(
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
  ): EventDTO | null;
  public static buildCommand(
    action: ExpressionAction,
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
  ): Command | null;
  public static rejectionMessage(action: ExpressionAction): string;
}
```

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Enforcement in `web-editor-expression` |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Zero new npm packages or Go modules; pinned `web/package-lock.json` and `go.mod`; Shared Kernel `Rational` imported solely from `web/src/contracts`. |
| **III. Config & IV. Backing Services** | Zero external endpoints, API keys, or CDN calls; live Pages verification reads optional `JIWA_PAGES_URL` env var; offline Playwright guard blocks external requests. |
| **V. Build/Release & Cache-Busting** | Reproducible Vite static bundle embedding SHA-256 `?v=<sha256>` query params on `jiwa-core.wasm` and `wasm_exec.js` (`AGENTS.md` §1.3) under the `< 2.5 MB` gzip-9 budget. |
| **VI. Stateless Processes** | `ExpressionPolicy`, `ExpressionTargetSet`, `ExpressionBadgeSpec`, `KeyIntentPolicy`, and `validatePlaybackPlanDTO` are 100% pure, deterministic, and stateless. |
| **X. Dev/Prod Parity** | Native `jiwa-cli` and browser `jiwa-core.wasm` execute identical Go core code, proven byte-identical by `gate2Parity.test.ts` on expression replays and `.mxl` corpus files. |
| **XI. Logs & Diagnostics** | Zero stray `console.log`; rejected rest expressions surface via polite `aria-live` announcements; fatal errors route through structured `DomainError` banners; Playwright enforces `0` console/page/HTTP `>= 400` errors. |

### Stage 5 Code Review Rejection Gates (Enforced by `tech-lead-domain`)
Reject (`request-changes`) any `swe-agent` diff if ANY of the following holds:
1. Any file under `web/src/editor/domain/*.ts` imports DOM/browser globals/WASM/Verovio/`../adapters/`, duplicates `Rational`, or exceeds `500` LOC (especially `editorSession.ts`), or `web/src/editor/domain/ports.ts` is modified or violates `ISP <= 4`.
2. Any core domain class (`ExpressionTargetSet`, `ExpressionBadgeSpec`, `ExpressionPolicy`, `CanApplyPitchedExpressionSpec`) is an anemic `0`-method data struct, or `EditorShell`/views mutate `EventDTO` expression fields directly bypassing `EditorSession` / `CommandDispatcherPort`.
3. `KeyIntentPolicy` violates sacred `A–G`, binds `Shift+A..G`, `Alt+*`, or `"`, collides with any existing Epic 1–3 shortcut, or fails to isolate non-Canvas focus scopes (`M-22`).
4. Pressing `H` immediately after entering a note in `NoteEntry` mode targets the trailing auto-rest instead of `lastEnteredEventId`, or pressing `H` on a selected rest fails to apply a rest fermata.
5. `ChromeHeaderView` adds a 7th top-level control (`M-22`), or `CommandPaletteView` / `ShortcutModalView` / `CursorMicroHudView` omit any of the 8 actions or active expression badges.
6. `gzip -9 web/public/jiwa-core.wasm` reaches `>= 2,621,440 B`, `?v=<sha256>` cache-busting is missing from built `web/dist/`, `planValidation.ts` rejects fermata/staccato/ornament plans, or `gate2Parity.test.ts` shows any CLI ↔ WASM drift (`M-21`).
7. `web/e2e/ac23-articulations-fermata-ornaments.spec.ts` checks only container visibility instead of asserting actual rendered `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent` SVG elements with positive bounding boxes and zero console/page errors (`AGENTS.md` §3).
8. `bizwf ontology check` fails, `./scripts/goal-corpus-oracle.sh` fails expression pillar or `< 7/16` scores, or any frozen/out-of-scope file (`docs/ontology.cue`, `pkg/core/**`, `web/src/engraver/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `Makefile`) is modified (`M-08`).

---

## 6. Domain Design Patterns & Behavioral Richness

Every new and extended domain type encapsulates real invariants and behavior (zero anemic `0`-method structs):

- **Aggregate Root (`EditorSession` — `web/src/editor/domain/editorSession.ts`):** Owns posture guards (`CanMutateInPostureSpec`), transport stop/hot-swap coordination (`stopIfPaused`, `CanHotEditWhilePlayingSpec`), cursor/selection reconciliation, and command effect emission while staying `<= 500` LOC by delegating expression rules to `ExpressionPolicy`.
- **Rich Immutable Value Objects (`ExpressionTargetSet`, `ExpressionBadgeSpec`, `Selection2D`, `CursorPosition`, `ValidatedPlaybackPlan`):**
  - `ExpressionTargetSet` encapsulates uniform multi-event inspection (`allHaveArticulation`, `allHaveFermata`, `allHaveOrnament`, `primary`, `isEmpty`) so batch toggle polarity never scatters across views or reducers.
  - `ExpressionBadgeSpec` encapsulates canonical notation badge ordering and formatting (`fromEvent`, `tokens`, `format`, `isEmpty`) consumed by `CursorMicroHudView`.
- **Strategy / Policy (`ExpressionPolicy`, `KeyIntentPolicy`, `LookaheadWindowPolicy`):**
  - `ExpressionPolicy` isolates event target resolution (`resolveTargets`, `resolveHudEvent`), single-vs-batch command synthesis (`buildCommand`), and polite rejection copy (`rejectionMessage`) as a cohesive Deep Module (`coding-ontology/v1`).
  - `KeyIntentPolicy` enforces 4-scope collision-free keyboard intent routing without leaking DOM event logic into `EditorSession`.
- **Specification Pattern (`CanApplyPitchedExpressionSpec` extending `BaseSpec<EventDTO>` — `web/src/editor/domain/specifications.ts`):** Composes cleanly with `ExpressionPolicy` to enforce the note/chord-only invariant for articulations and ornaments while permitting rests for fermatas.
- **Command Pattern (`ToggleArticulation`, `SetFermata`, `ToggleOrnament`, `BatchCommand`):** Typed, immutable command payloads dispatched across the `CommandDispatcherPort` boundary (`ISP <= 4`) to pure Go core, preserving 1-step atomic Undo/Redo and byte-identical CLI ↔ WASM parity.
