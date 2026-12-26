# 05b. Implementation Task DAG — `web-editor-rhythm` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Domain:** `web-editor-rhythm` (Wave 3 — executes after Wave 1 `score-core` & `engraver-mei` and Wave 2 `musicxml-playback`)  
> **Exclusive Write Scope:** `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**`  
> **Must Never Touch:** `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `WER1 -> WER2 -> WER3 -> WER4 -> WER5 -> WER6 -> WER7`.

- `WER1` adds the four grace/tuplet command variants (`InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet`) to `web/src/contracts/commands.ts`, adds Go WASM bridge unit tests in `cmd/jiwa-wasm/protocol_test.go`, and rebuilds `web/public/jiwa-core.wasm` under the `2.5 MB` gzip-9 budget.
- `WER2` locks in `planValidation.ts` negative guards (`F-11N1`, `F-11N2`, kills `M-22`) and extends `gate2Parity.test.ts` with Slice 4 grace/tuplet command replay parity plus all five showcase corpus `.mxl`/`.xml` scores (`F-11A`, `F-11B`, `F-11C`).
- `WER3` implements zero-duration editor hygiene across `CursorPosition` (`eventId`, metric-first fallback, zero-duration `advanceAfterInsert`), `Selection2D` (grace-safe single/range/extendHorizontal & vocal-slice filter), `ShadowRhythmPolicy` (grace filtering, kills `M-23`), `OverlayProjector` (grace skip in `projectShadowRhythm`), `ChordVoicePolicy` (grace tie ban), and `ExpressionPolicy` (grace fermata guard + `cursor.eventId` HUD lookup).
- `WER4` creates pure `web/src/editor/domain/graceTupletPolicy.ts` (`GraceTupletPolicy`, `GraceTupletBadgeSpec`), extends `actions.ts`, `effects.ts`, `keyIntentPolicy.ts` (`/`, `P`, `Shift+N`, `Y`, `Shift+Y`), and wires `editorSession.ts` cleanly while keeping `editorSession.ts <= 485` LOC (`<= 500` ratchet, `ports.ts` untouched) and passing `domainPurity.test.ts`.
- `WER5` wires thin adapter views (`commandPaletteView.ts`, `shortcutModalView.ts`, `cursorMicroHudView.ts`, `editorShell.ts`) without touching `chromeHeaderView.ts`, and adds comprehensive adapter/shell Vitest coverage (`F-12A`, `F-12C`).
- `WER6` authors offline Playwright Chromium E2E `web/e2e/ac24-grace-notes-and-tuplets.spec.ts` covering `F-13A` (keyboard `/` `Shift+N` `P` + Micro-HUD + Undo), `F-13B` (keyboard `Y` `Shift+Y` + `g.tuplet`/`g.tupletNum` + Undo), `F-13C` (`Cmd+K` palette execution), and `F-13D` (real menu upload of `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl` with zero errors/warnings, kills `M-24`).
- `WER7` runs the full Wave 3 & epic release verification gate (`go test -race`, `bizwf ontology check`, `npm run typecheck && npm test && npm run build`, WASM gzip & `?v=<sha256>` check, Playwright E2E, protected-path diff check, and `./scripts/goal-corpus-oracle.sh`).

---

### `WER1` — Add Grace/Tuplet Command Contracts, WASM Bridge Tests & Rebuild `jiwa-core.wasm` (`F-11A`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/contracts/commands.ts`
  - `cmd/jiwa-wasm/protocol_test.go`
  - `web/public/jiwa-core.wasm`
- **oracle:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm && test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && cd web && npm run typecheck
  ```
- **done_when:**
  - `web/src/contracts/commands.ts` imports `GraceKind` and `TupletShowNumber` from `./score` and adds `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, and `RemoveTuplet` to `Command` with field names matching `pkg/core/score/command_grace_tuplet.go` 1:1.
  - `web/src/contracts/score.ts` and `web/src/contracts/index.ts` remain untouched.
  - `cmd/jiwa-wasm/protocol_test.go` tests `BridgeHandler.Dispatch` for all four new commands + Undo/Redo + `ErrInvalidTarget` on `ToggleGraceSlash` for a non-grace note, and tests `ImportMusicXMLBytes` on `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl` with `0` grace/tuplet/time-modification warnings.
  - Rebuilt `web/public/jiwa-core.wasm` compresses strictly below `2,621,440` bytes (`2.5 MB`) with `gzip -9` (`F-11A`), and `cd web && npm run typecheck` exits `0`.

---

### `WER2` — Verify Playback Plan Guards & Extend CLI-WASM Parity Across Grace/Tuplet Replays and 5 Corpus Scores (`F-11B`, `F-11C`, `F-11N1`, `F-11N2`, `M-22`)

- **deps:** `["WER1"]`
- **blast_radius:**
  - `web/src/playback/core/__tests__/planAndHotSwap.test.ts`
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/playback/core/__tests__/planAndHotSwap.test.ts src/core-client/__tests__/gate2Parity.test.ts
  ```
- **done_when:**
  - `planAndHotSwap.test.ts` adds explicit unit tests proving `ValidatedPlaybackPlan.fromDTO` throws `ErrInvalidPlaybackPlan` on a simulated grace `PlayheadSpan` gap (`F-11N1`, kills `M-22`) and on unsorted grace `TimedEvent.startSec` (`F-11N2`), while accepting valid leading acciaccatura, appoggiatura, trailing *Nachschlag*, and exact-rational tuplet plans.
  - `gate2Parity.test.ts` adds Slice 4 Fixture #7 replaying `InsertGraceNote` (acciaccatura, appoggiatura, trailing *Nachschlag*), `ToggleGraceSlash`, `ApplyTuplet` (`3:2`), `DeleteEvent` inside a tuplet (tuplet-rest substitution), `RemoveTuplet`, `Undo`, and `Redo`, asserting byte-identical CLI <-> WASM `.jiwa.json`, `PlaybackPlan` (humanized & clean), `LintDiagnostic[]`, exported MusicXML, and `jw1` rehearsal hash (`F-11C`).
  - `gate2Parity.test.ts` corpus test covers all five grace/tuplet showcase scores (`weber-concertino-clarinet.mxl`, `mozart-k155-mvt1.mxl`, `handel-lascia-chio-pianga.mxl`, `schumann-dichterliebe-no2.xml`, `haydn-op74no1-mvt3.mxl`), asserting `0` grace/tuplet/time-modification warnings, byte-identical CLI <-> WASM outputs, `ValidatedPlaybackPlan.fromDTO` passing with `0` errors (`F-11B`, kills `M-22`), and `pendingTimeouts() === 0` after dispose.

---

### `WER3` — Implement Zero-Duration Editor Hygiene (`CursorPosition`, `Selection2D`, `ShadowRhythmPolicy`, `OverlayProjector`, `ChordVoicePolicy`, `ExpressionPolicy`) (`F-12B`, `F-12N1`, `F-12N2`, `M-23`)

- **deps:** `["WER1"]`
- **blast_radius:**
  - `web/src/editor/domain/cursor.ts`
  - `web/src/editor/domain/selection2d.ts`
  - `web/src/editor/domain/shadowRhythm.ts`
  - `web/src/editor/domain/overlayProjector.ts`
  - `web/src/editor/domain/chordVoicePolicy.ts`
  - `web/src/editor/domain/expressionPolicy.ts`
  - `web/src/editor/domain/__tests__/valueObjects.test.ts`
  - `web/src/editor/domain/__tests__/overlayProjector.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/overlayProjector.test.ts src/editor/domain/__tests__/expressionPolicy.test.ts src/editor/domain/__tests__/chordVoicePolicy.test.ts
  ```
- **done_when:**
  - `CursorPosition` (`<= 500` LOC) carries optional `eventId: string | null`, resolves exact `eventId` when set, prefers metric non-grace events at equal offset when `eventId === null`, keeps `advanceAfterInsert` anchored in `measureId` at `offset` when `duration.isZero()` (including trailing *Nachschlag* at `offset === capacity`), and compares `eventId` in `equals`.
  - `Selection2D` (`<= 500` LOC) resolves `Selection2D.single(score, graceEventId)` to `[graceLoc]`, resolves range selections (`voice-phrase`, `region-block`, `extendHorizontal`) spanning `[leadingGrace, mainNote]` to include **both** event IDs (`F-12N2`, kills `M-23`), steps across consecutive grace runs cleanly, and excludes grace notes from `verticalSlice` and `resolveVocalSliceInfo`.
  - `ShadowRhythmPolicy` (`findSopranoNoteAt`, `projectBarStems`) and `OverlayProjector.projectShadowRhythm` skip grace events (`ev.grace !== undefined` / `duration.num === 0`) so inner choir parts never inherit `0/1` duration or duplicate shadow stems (`F-12N1`, kills `M-23`).
  - `ChordVoicePolicy.buildChordTieCommands` rejects grace-note endpoints; `ExpressionPolicy` rejects grace events on `ToggleFermata` and honors `cursor.eventId` in `resolveHudEvent`.
  - Unit tests in `valueObjects.test.ts` and `overlayProjector.test.ts` cover every zero-duration edge case with `0` failures.

---

### `WER4` — Create `graceTupletPolicy.ts`, Wire Collision-Free Keymap (`/`, `P`, `Shift+N`, `Y`, `Shift+Y`) & Integrate `EditorSession` (`<= 485` LOC) (`F-12A`, `F-12C`, `F-12N3`, `F-12N4`)

- **deps:** `["WER3"]`
- **blast_radius:**
  - `web/src/editor/domain/graceTupletPolicy.ts`
  - `web/src/editor/domain/actions.ts`
  - `web/src/editor/domain/effects.ts`
  - `web/src/editor/domain/keyIntentPolicy.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `web/src/editor/domain/__tests__/graceTupletPolicy.test.ts`
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/editor/domain/__tests__/
  ```
- **done_when:**
  - `web/src/editor/domain/graceTupletPolicy.ts` (`<= 280` LOC, zero DOM/WASM/Verovio/adapter imports) exports `GraceTupletAction`, `GraceTupletBadgeSpec` (`grace:acc`, `grace:unacc`, `tuplet M:N`), and `GraceTupletPolicy` (`buildCommand`, `rejectionMessage`, `reconcileAfterDispatch`).
  - `actions.ts` and `effects.ts` add `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, `RemoveTuplet`, and the `"grace-tuplet"` dispatch origin.
  - `KeyIntentPolicy` maps `/` -> `InsertGraceNote("acciaccatura")`, `P` -> `InsertGraceNote("appoggiatura")`, `Shift+N` -> `ToggleGraceSlash`, `Y` -> `ApplyTuplet(3, 2)`, and `Shift+Y` -> `RemoveTuplet` with zero collisions against `A–G`, `Shift+A..G`, `Alt+*`, `?`, `Shift+P`, `N`, `Cmd/Ctrl+Y`, non-Canvas focus scopes, or Rehearse rejection (`F-12A`, `F-12N4`).
  - `editorSession.ts` delegates grace/tuplet actions and `"grace-tuplet"` reconciliation to `GraceTupletPolicy`, preserves `cursor.eventId` when clicking or stepping onto grace notes, handles `Shift+N` on non-grace notes via polite announcement without mutating state (`F-12N3`), and stays **`<= 485` LOC** (`<= 500` ratchet).
  - `web/src/editor/domain/ports.ts` remains completely untouched (`15` interfaces, `<= 4` methods), and `domainPurity.test.ts` + all domain Vitest suites pass with `0` failures.

---

### `WER5` — Wire `CommandPaletteView`, `ShortcutModalView`, `CursorMicroHudView` & `EditorShell` (`F-12A`, `F-12C`)

- **deps:** `["WER4"]`
- **blast_radius:**
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/cursorMicroHudView.ts`
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **oracle:**
  ```bash
  cd web && npm run typecheck && npx vitest run src/editor/
  ```
- **done_when:**
  - `CommandPaletteView` exposes all 5 grace/tuplet actions (`Insert Acciaccatura (Slashed Grace)`, `Insert Appoggiatura (Unslashed Grace)`, `Toggle Grace Slash`, `Apply Triplet (3:2)`, `Remove Tuplet`) with matching shortcuts and actions.
  - `ShortcutModalView` documents `/ / P / Shift+N` and `Y / Shift+Y`.
  - `CursorMicroHudView` renders `grace:acc`, `grace:unacc`, and `tuplet 3:2` badges via `GraceTupletBadgeSpec.fromEvent(hudEv)` alongside existing expression badges (`F-12A`).
  - `EditorShell.handleCoreResult` accepts `"grace-tuplet"` origin; `ChromeHeaderView` remains completely untouched (`<= 6` control groups, `36px` height, `F-12C`).
  - `chromeViews.test.ts` and `editorShell.test.ts` verify all 5 palette items, shortcut modal entries, Micro-HUD badges (`grace:acc`, `grace:unacc`, `tuplet 3:2`), polite `Shift+N` rejection on non-grace targets, and `EditorShell` dispatch wiring.

---

### `WER6` — Author Offline Playwright E2E `ac24-grace-notes-and-tuplets.spec.ts` (`F-13A`–`F-13D`, `F-13N1`, `M-24`)

- **deps:** `["WER2", "WER5"]`
- **blast_radius:**
  - `web/e2e/ac24-grace-notes-and-tuplets.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test e2e/ac24-grace-notes-and-tuplets.spec.ts
  ```
- **done_when:**
  - `F-13A` test: boots Single Melody via real button click, enters `c`, presses `/` (asserts grace note rendered with positive SVG bbox + `.jiwa-micro-hud` contains `grace:acc`), presses `Shift+N` (asserts `.jiwa-micro-hud` contains `grace:unacc`), presses `P` (asserts additional grace note rendered with positive bbox), and presses `Control+z` undo steps proving clean rollback.
  - `F-13B` test: enters `c`, presses `y` (asserts rendered `g.tuplet` and `g.tupletNum` with positive bboxes + `.jiwa-micro-hud` contains `tuplet 3:2`), presses `Shift+Y` (asserts `g.tuplet` count returns to `0`), and presses `Control+z` (asserts `g.tuplet` restored cleanly).
  - `F-13C` test: opens Command Palette (`Control+k`), executes grace-note and tuplet actions via palette search + `Enter`, and asserts rendered SVG and Micro-HUD updates match keyboard shortcuts.
  - `F-13D` test: uploads `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` and `testdata/corpus/chamber/mozart-k155-mvt1.mxl` via the real `jiwa ▾ -> Import .musicxml / .mxl…` file chooser, asserting `import-error-banner` stays hidden, rendered `g.note` and `g.tuplet` elements have positive bounding boxes, `import-warning-banner` contains **0 grace/tuplet/time-modification warnings**, and `guard.assertZeroErrors()` passes (`F-13N1`, kills `M-24`).

---

### `WER7` — Full Epic Build, Cache-Busted WASM, Protected-Path Audit & Corpus Oracle Gate (`F-11A`, `F-14A`, `F-14N1`, `M-10`)

- **deps:** `["WER6"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && (cd web && npm run typecheck && npm test && npm run build && npx playwright test e2e/ac24-grace-notes-and-tuplets.spec.ts e2e/ac23-articulations-fermata-ornaments.spec.ts e2e/ac22-chords-and-multivoice.spec.ts) && ./scripts/goal-corpus-oracle.sh
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check` exit `0` with `0` diagnostics.
  - `gzip -9 -c web/public/jiwa-core.wasm | wc -c < 2621440` and built `web/dist/assets/*.js` references `jiwa-core.wasm?v=<sha256>` matching the SHA-256 prefix of `web/public/jiwa-core.wasm` (`F-11A`).
  - `cd web && npm run typecheck && npm test && npm run build` exits `0` with zero skipped tests and zero regressions.
  - Playwright `ac24-grace-notes-and-tuplets.spec.ts` plus Slice 2/3 regression specs pass offline with `0` console/page errors.
  - `./scripts/goal-corpus-oracle.sh` exits `0` with `scores >= 11/16` (`mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, `weber-concertino-clarinet` all passing), `0` grace/tuplet/time-modification warnings across all 16 scores, `pillars >= 3/8` (`mxl-web`, `articulations-fermata-ornaments`, and `editor-commands` green), and `BIZWF_ORACLE_METRIC >= 58.33` (`F-14A`).
  - Protected-path diff check (`git diff --name-only main...HEAD | grep -E '^(docs/ontology\.cue|testdata/corpus/|scripts/goal-(corpus-oracle|verify)\.sh|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.(mod|sum)$)'`) returns empty (`F-14N1`, kills `M-10`).
