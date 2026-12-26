# 05b. Implementation Task DAG — `web-editor-expression` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `web-editor-expression` (Wave 3 — depends on Wave 1 `score-core` & `engraver-mei` and Wave 2 `musicxml-playback`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**` *(excluding `web/src/editor/domain/ports.ts` and `web/src/editor/adapters/chromeHeaderView.ts`)*, `web/e2e/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,index,engraver,playback,ports,rational}.ts`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures / Mutants |
| :--- | :--- | :--- | :--- |
| **`WEE-01`** | Widen `commands.ts`, Test WASM Bridge Expressions & Rebuild Cache-Busted `jiwa-core.wasm` | `[]` | `AC-11` (`F-11A`, `F-11N1`, `F-11N2`) |
| **`WEE-02`** | Verify `planValidation.ts` Expression Plans & CLI-WASM Gate #2 Parity | `["WEE-01"]` | `AC-11` (`F-11B`, `F-11C`; `M-21`) |
| **`WEE-03`** | Pure Editor Domain `ExpressionPolicy`, Keymap, `EditorSession` Wiring & Purity Tests | `["WEE-01"]` | `AC-12` (`F-12A`, `F-12N1`–`F-12N3`; `M-08`, `M-22`) |
| **`WEE-04`** | Wire `CommandPaletteView`, `ShortcutModalView` & `CursorMicroHudView` Expression Badges | `["WEE-03"]` | `AC-12` (`F-12B`, `F-12C`, `F-12N4`; `M-22`) |
| **`WEE-05`** | Author Offline Playwright E2E `ac23-articulations-fermata-ornaments.spec.ts` | `["WEE-02", "WEE-04"]` | `AC-13` (`F-13A`–`F-13D`, `F-13N1`; `M-20`, `M-22`) |
| **`WEE-06`** | Full Build, Ontology, Corpus Oracle & Frozen-Boundary Release Gate | `["WEE-05"]` | `AC-11`–`AC-14` (`F-14A`, `F-14N1`; `M-08`, `M-20`–`M-22`) |

---

## 2. Detailed Task Specifications

### `WEE-01` — Widen `commands.ts`, Test WASM Bridge Expressions & Rebuild Cache-Busted `jiwa-core.wasm`
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/commands.ts`
  - `cmd/jiwa-wasm/protocol_test.go`
  - `web/public/jiwa-core.wasm` *(rebuilt from merged Wave 1 + Wave 2 Go core)*
- **Implementation Requirements:**
  - In `web/src/contracts/commands.ts`:
    - Import `ArticulationKind`, `FermataKind`, and `OrnamentKind` from `./score` (zero edits to `score.ts` or `index.ts`).
    - Add `ToggleArticulation` (`measureId`, `voiceId`, `eventId`, `articulation`), `SetFermata` (`measureId`, `voiceId`, `eventId`, `fermata: FermataKind | null`), and `ToggleOrnament` (`measureId`, `voiceId`, `eventId`, `ornament`) to the `Command` union matching `05a` §4.1.
  - In `cmd/jiwa-wasm/protocol_test.go`:
    - Add unit tests verifying `BridgeHandler.Dispatch` executes `ToggleArticulation`, `SetFermata` (on note, chord, rest, and `null` clear), and `ToggleOrnament`, returns `ErrInvalidTarget` on rest articulation/ornament attempts without mutating state, and unwinds byte-identically via `Undo()` / `Redo()`.
  - Rebuild `web/public/jiwa-core.wasm` with:
    `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`
  - Verify `gzip -9 -c web/public/jiwa-core.wasm | wc -c` is strictly `< 2621440` (`2.5 MB`) (`F-11A`, `F-11N1`) and `cd web && npm run build` embeds `jiwa-core.wasm?v=<sha256>` in `web/dist/assets/*.js` (`F-11A`, `F-11N2`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && cd web && npm run typecheck && npm run build && grep -Eq 'jiwa-core\.wasm\?v=[0-9a-f]{12}' dist/assets/*.js
  ```
- **`done_when`:** `cmd/jiwa-wasm` tests pass with `-race`, `web/public/jiwa-core.wasm` is rebuilt and strictly `< 2,621,440 B` gzip-9, TypeScript typecheck passes, and `web/dist/assets/*.js` contains the `?v=<sha256>` cache-busted WASM URL.

---

### `WEE-02` — Verify `planValidation.ts` Expression Plans & CLI-WASM Gate #2 Parity
- **`deps`:** `["WEE-01"]`
- **`blast_radius`:**
  - `web/src/playback/core/__tests__/planAndHotSwap.test.ts`
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **Implementation Requirements:**
  - In `web/src/playback/core/__tests__/planAndHotSwap.test.ts`:
    - Add `F-11B` test cases passing synthetic fermata-stretched multi-part plans (`3/2` / `2/1` hold segments with written `durationBeat` preserved and gapless `measureSpans`/`playheadSpans` ending at `totalDurationSec`), staccato-shortened `TimedEvent`s (`durationSec < playheadSpan.durationSec`), and multi-slice diatonic ornament `TimedEvent`s (8–32 slices sharing one `eventId`, strictly 1 `PlayheadSpan` per AST `eventId`) through `ValidatedPlaybackPlan.fromDTO` and `LookaheadWindowPolicy.collectDueNotes` (confirming unique `voiceId`s and `0` validation errors).
  - In `web/src/core-client/__tests__/gate2Parity.test.ts`:
    - Add Slice 3 expression replay fixture executing `ToggleArticulation` (`staccato`, `accent`, `marcato`, `tenuto`), `SetFermata` (`normal`, `angled`, `square`, `null` on note, chord, and rest), `ToggleOrnament` (`trill`, `turn`, `mordent`), `BatchCommand`, `undo`, and `redo`, asserting byte-identical `.jiwa.json`, `PlaybackPlan` (humanized and clean), `LintDiagnostic[]`, exported MusicXML, and JW1 rehearsal hash between `jiwa-cli` and `jiwa-wasm` (`F-11C`, kills `M-21`).
    - Extend the corpus `.mxl` parity test with `choral/bach-bwv10.7.mxl` (alongside `ensemble/weber-concertino-clarinet.mxl`), asserting `0` `WarnUnsupportedElement` warnings for `articulations`/`fermata`/`ornaments`, byte-identical CLI ↔ WASM outputs, and `ValidatedPlaybackPlan.fromDTO(JSON.parse(playbackClean))` passing with `0` errors (`F-11B`, `F-11C`).
- **`oracle`:**
  ```bash
  cd web && npm test -- --run src/playback/ src/core-client/
  ```
- **`done_when`:** All Vitest suites in `src/playback/` and `src/core-client/` (including `gate2Parity.test.ts` payload budget, latency, expression replay parity, and `bach-bwv10.7.mxl` / `weber-concertino-clarinet.mxl` parity + `ValidatedPlaybackPlan` checks) pass with `0` failures, killing mutant `M-21`.

---

### `WEE-03` — Pure Editor Domain `ExpressionPolicy`, Keymap, `EditorSession` Wiring & Purity Tests
- **`deps`:** `["WEE-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/expressionPolicy.ts` *(new — pure, `<= 220` LOC)*
  - `web/src/editor/domain/specifications.ts` *(add `CanApplyPitchedExpressionSpec`)*
  - `web/src/editor/domain/actions.ts` *(add `ToggleArticulation`, `ToggleFermata`, `ToggleOrnament`)*
  - `web/src/editor/domain/keyIntentPolicy.ts` *(add 8 collision-free Arrange shortcuts)*
  - `web/src/editor/domain/editorSession.ts` *(delegate expression actions to `ExpressionPolicy`, strictly `<= 500` LOC)*
  - `web/src/editor/domain/__tests__/expressionPolicy.test.ts` *(new)*
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
- **Implementation Requirements:**
  - In `web/src/editor/domain/specifications.ts`, add `CanApplyPitchedExpressionSpec` extending `BaseSpec<EventDTO>` (`event.kind === "note" || event.kind === "chord"`).
  - In `web/src/editor/domain/actions.ts`, add `ToggleArticulation`, `ToggleFermata`, and `ToggleOrnament` actions (importing `ArticulationKind`, `FermataKind`, `OrnamentKind` from `../../contracts`).
  - Author `web/src/editor/domain/expressionPolicy.ts` implementing `ExpressionTargetSet`, `ExpressionBadgeSpec`, and `ExpressionPolicy` per `05a` §2.1 & §4.4:
    - Target precedence: explicit `Selection2D` (never falling back to `lastEnteredEventId` when rest-only on pitched commands) -> `lastEnteredEventId` on matching `staffId`/`voiceSlot` (or ghost-end) -> `cursor.resolveEventAt(score)` -> `previousEventBeforeSlot`.
    - Single target emits bare `ToggleArticulation`/`SetFermata`/`ToggleOrnament`; multi-event `Selection2D` emits one uniform `BatchCommand` for 1-step Undo (`F-12A`).
    - `ExpressionBadgeSpec.fromEvent(ev)` formats canonical badges (`stacc`, `acc`, `marc`, `ten`, `fermata` / `fermata (angled)` / `fermata (square)`, `trill`, `turn`, `mordent`).
  - In `web/src/editor/domain/keyIntentPolicy.ts`, wire the 8 collision-free Arrange shortcuts (`Shift+S`, `U`, `Shift+U`, `Shift+T`, `H`, `Shift+R`, `O`, `Shift+O`) below `if (mod)` and sacred `A–G`/`Shift+A..G` guards (`F-12A`, `F-12N1`, kills `M-22`).
  - In `web/src/editor/domain/editorSession.ts`, delegate `ToggleArticulation`/`ToggleFermata`/`ToggleOrnament` to `ExpressionPolicy.buildCommand` inside `handleArrangeAction`, preserving `CanMutateInPostureSpec`, `stopIfPaused`, `CanHotEditWhilePlayingSpec`, and keeping `editorSession.ts <= 500` LOC (`F-12N3`). Do NOT touch `web/src/editor/domain/ports.ts`.
  - Add unit tests in `expressionPolicy.test.ts`, `keyIntentPolicy.test.ts`, and `editorSession.test.ts` covering:
    - All 8 shortcuts, sacred `A–G`, `Shift+A..G` ban, `Alt+*` ban, non-Canvas focus isolation, Rehearse rejection, and zero collisions with `S`/`T`/`R`/`Cmd+S`/`Cmd+O` (`F-12A`, `F-12N1`).
    - `NoteEntry` chained `EnterPitch -> Shift+S -> U -> H -> Shift+R` targeting `lastEnteredEventId` (never the trailing auto-rest), selected-rest `H` applying rest fermata, selected-rest `Shift+S`/`Shift+R` politely rejecting without command emission, and multi-event `Selection2D` producing one `BatchCommand` (`F-12A`).
- **`oracle`:**
  ```bash
  cd web && npm run typecheck && npm test -- --run src/editor/domain/ && test "$(wc -l < src/editor/domain/editorSession.ts)" -le 500 && git diff --quiet -- src/editor/domain/ports.ts
  ```
- **`done_when`:** All unit and `domainPurity.test.ts` tests under `web/src/editor/domain/` pass, `editorSession.ts` is strictly `<= 500` LOC, `ports.ts` has zero diff, and `web/src/editor/` non-test source references `ToggleArticulation`, `SetFermata`, and `ToggleOrnament` (`F-12N2`, `F-12N3`).

---

### `WEE-04` — Wire `CommandPaletteView`, `ShortcutModalView` & `CursorMicroHudView` Expression Badges
- **`deps`:** `["WEE-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/cursorMicroHudView.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **Implementation Requirements:**
  - In `web/src/editor/adapters/commandPaletteView.ts`, add all 8 expression items (`Toggle Staccato` `Shift+S`, `Toggle Accent` `U`, `Toggle Marcato` `Shift+U`, `Toggle Tenuto` `Shift+T`, `Toggle Fermata` `H`, `Toggle Trill` `Shift+R`, `Toggle Turn` `O`, `Toggle Mordent` `Shift+O`) (`F-12B`).
  - In `web/src/editor/adapters/shortcutModalView.ts`, document all 8 expression shortcuts in `SHORTCUTS` (`F-12B`).
  - In `web/src/editor/adapters/cursorMicroHudView.ts`, resolve the active event via `ExpressionPolicy.resolveHudEvent(snap.score, snap.cursor, snap.selection, snap.lastEnteredEventId)` and append ` · ${badges}` when `ExpressionBadgeSpec.fromEvent(hudEv).format()` is non-empty (`F-12C`).
  - Do NOT touch `web/src/editor/adapters/chromeHeaderView.ts` (remains strictly `<= 6` control groups, `F-12N4`, kills `M-22`).
  - Extend `chromeViews.test.ts` and `editorShell.test.ts` to assert:
    - All 8 expression actions exist in `CommandPaletteView` and dispatch their matching `EditorAction` (`F-12B`).
    - All 8 shortcuts render in `ShortcutModalView` (`F-12B`).
    - `CursorMicroHudView` (`role="status"`) renders active badges (e.g., `stacc, fermata, trill`) for both selected events and `lastEnteredEventId` in `NoteEntry` mode, and clears badges after undo (`F-12C`).
    - `ChromeHeaderView` still has `<= 6` `.jiwa-header-control` groups (`F-12N4`).
- **`oracle`:**
  ```bash
  cd web && npm run typecheck && npm test -- --run src/editor/ && git diff --quiet -- src/editor/adapters/chromeHeaderView.ts
  ```
- **`done_when`:** All Vitest suites in `web/src/editor/` pass with `0` failures, all 8 palette/shortcut entries and Micro-HUD expression badges are verified, and `chromeHeaderView.ts` is untouched (`F-12B`, `F-12C`, `F-12N4`).

---

### `WEE-05` — Author Offline Playwright E2E `ac23-articulations-fermata-ornaments.spec.ts`
- **`deps`:** `["WEE-02", "WEE-04"]`
- **`blast_radius`:**
  - `web/e2e/ac23-articulations-fermata-ornaments.spec.ts` *(new)*
- **Implementation Requirements:**
  - Author `web/e2e/ac23-articulations-fermata-ornaments.spec.ts` using `attachOfflineGuard` (`web/e2e/helpers/offlineHarness.ts`) with four real-user tests:
    1. **`F-13A` (Keyboard entry + `Shift+S`, `U`, `H`, `Shift+R` + Micro-HUD + Undo):** Boot `Single Melody`, enter `c`, press `Shift+S`, `U`, `H`, and `Shift+R`; assert rendered `.jiwa-page svg g.artic`, `g.fermata`, and `g.trill` elements exist with positive bounding boxes (`width > 0 && height > 0`), assert `.jiwa-micro-hud` displays `stacc, acc, fermata, trill`, press `Control+z` 4 times and assert SVG expression groups and HUD badges clear cleanly.
    2. **`F-13B` (Rest fermata via `H` + Undo):** On `Single Melody`, select a rendered rest (`g.rest` or `g.mRest`), press `H`; assert `.jiwa-page svg g.fermata` renders with positive bbox and Micro-HUD contains `fermata`; press `Control+z` and assert `g.fermata` count returns to `0`.
    3. **`F-13C` (`Cmd+K` Turn & Mordent):** Enter a note, open Command Palette (`Control+k`), run `"Toggle Turn"` -> assert visible `.jiwa-page svg g.turn` with positive bbox; open `Control+k`, run `"Toggle Mordent"` -> assert visible `.jiwa-page svg g.mordent` with positive bbox.
    4. **`F-13D` (Real `.mxl` corpus upload — `bach-bwv10.7.mxl` & `weber-concertino-clarinet.mxl`):** Upload both corpus files via the real `jiwa ▾` -> `import-musicxml-btn` file chooser; assert hidden `import-error-banner`, positive-bbox `g.fermata` (`>= 16` on `bach-bwv10.7.mxl`), and positive-bbox `g.fermata`, `g.artic`, and `g.trill` on `weber-concertino-clarinet.mxl`, with zero `articulations`/`fermata`/`ornaments` warnings in `import-warning-banner` and `guard.assertZeroErrors()` (`F-13N1`, kills `M-20`, `M-22`).
- **`oracle`:**
  ```bash
  cd web && npx playwright test e2e/ac23-articulations-fermata-ornaments.spec.ts
  ```
- **`done_when`:** All 4 Playwright tests in `e2e/ac23-articulations-fermata-ornaments.spec.ts` pass in headless Chromium with positive SVG bounding boxes for `g.artic`, `g.fermata`, `g.trill`, `g.turn`, and `g.mordent`, zero console errors, zero page errors, and zero HTTP `>= 400` responses.

---

### `WEE-06` — Full Build, Ontology, Corpus Oracle & Frozen-Boundary Release Gate
- **`deps`:** `["WEE-05"]`
- **`blast_radius`:** Verification-only (zero file edits; proves `AC-11`–`AC-14`, `F-14A`, `F-14N1`, kills `M-08`, `M-20`–`M-22`).
- **Implementation Requirements:**
  - Run the complete Go test suite (`go test -race -count=1 ./...`) and `bizwf ontology check`.
  - Run full Web typecheck, Vitest suite, production build, and WASM gzip-9 + `?v=<sha256>` checks.
  - Run Playwright E2E regression across `ac23-articulations-fermata-ornaments.spec.ts` and `ac22-chords-and-multivoice.spec.ts`.
  - Run `./scripts/goal-corpus-oracle.sh` (checking `scores >= 7/16`, `pillar:articulations-fermata-ornaments` green, `BIZWF_ORACLE_METRIC >= 37.5`; note live GitHub Pages `pillar:mxl-web` / `./scripts/goal-verify.sh` finalizes post-deploy in Stage 7 SEiT).
  - Verify `pillar:editor-commands` Web regex matches `Articulation|Fermata|Ornament` in non-test `web/src/editor/**/*.ts`.
  - Confirm `git diff --name-only` touches zero frozen or out-of-scope paths (`docs/ontology.cue`, `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,index,engraver,playback,ports,rational}.ts`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && (cd web && npm run typecheck && npm test && npm run build && test "$(gzip -9 -c public/jiwa-core.wasm | wc -c)" -lt 2621440 && grep -Eq 'jiwa-core\.wasm\?v=[0-9a-f]{12}' dist/assets/*.js && npx playwright test e2e/ac23-articulations-fermata-ornaments.spec.ts e2e/ac22-chords-and-multivoice.spec.ts) && grep -REq --exclude-dir=__tests__ --exclude='*.test.ts' 'Articulation|Fermata|Ornament' web/src/editor/ && test -z "$(git diff --name-only -- docs/ontology.cue pkg/core cmd/jiwa-cli web/src/contracts/score.ts web/src/contracts/index.ts web/src/contracts/engraver.ts web/src/contracts/playback.ts web/src/contracts/ports.ts web/src/contracts/rational.ts web/src/engraver web/src/editor/domain/ports.ts web/src/editor/adapters/chromeHeaderView.ts testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All Go tests, ontology check, TypeScript typecheck, full Vitest suite, production build, `< 2.5 MB` gzip-9 WASM budget, `?v=<sha256>` cache-busting, Playwright E2E specs, Web `pillar:editor-commands` check, and frozen-boundary diff check exit `0` with zero warnings or regressions.
