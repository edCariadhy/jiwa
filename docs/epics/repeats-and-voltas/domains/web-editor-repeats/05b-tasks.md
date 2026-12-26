# 05b. Implementation Task DAG — `web-editor-repeats` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Domain:** `web-editor-repeats` (Wave 3 — executes after Wave 1 `score-core` & `engraver-mei` and Wave 2 `musicxml-playback`)  
> **Exclusive Write Scope:** `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**`  
> **Must Never Touch:** `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,index}.ts`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `WR1 -> WR2 -> WR3 -> WR4 -> WR5 -> WR6`.

- `WR1` adds `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta` to `web/src/contracts/commands.ts`, adds Go WASM bridge tests in `cmd/jiwa-wasm/protocol_test.go`, and rebuilds `web/public/jiwa-core.wasm` strictly under the `2.5 MB` gzip-9 budget (`F-11A`, `F-11N2`).
- `WR2` locks in repeated-plan validation (`F-11B`) and non-sequential `measureIndex` rejection (`F-11N1`, kills `M-17`, `M-22`) in `planAndHotSwap.test.ts`, and extends `gate2Parity.test.ts` with Slice 5 repeat/volta/barline command replay + delta-cache parity plus all five unrolled repeated corpus `.mxl` scores (`F-11B`, `F-11C`).
- `WR3` creates pure `web/src/editor/domain/repeatVoltaPolicy.ts` (`RepeatVoltaPolicy`, `RepeatVoltaBadgeSpec`), upgrades `actions.ts`, `keyIntentPolicy.ts` (`{`, `}`, `;`, `'`, `Shift+L`), `overlayProjector.ts` (occurrence- and volta-jump-safe playhead interpolation), and `editorSession.ts` (`<= 485` LOC `< 500` ratchet, `ports.ts` untouched) with full domain unit tests (`F-12A`, `F-12C`, `F-12N1`–`F-12N3`, kills `M-23`).
- `WR4` wires thin adapter views (`commandPaletteView.ts`, `shortcutModalView.ts`, `cursorMicroHudView.ts`) without touching `chromeHeaderView.ts` or `editorShell.ts`, adding adapter and shell Vitest coverage (`F-12A`, `F-12B`, `F-12C`).
- `WR5` authors offline Playwright Chromium E2E `web/e2e/ac25-repeats-and-voltas.spec.ts` covering `F-13A` (keyboard `{` `}` `;` `'` `Shift+L` + Verovio `g.barLine`/`g.voltaBracket` + Micro-HUD + Undo/Redo), `F-13B` (`Cmd+K` palette execution), and `F-13C` (real menu upload of `joplin-maple-leaf-rag.mxl` and `schumann-op41no1-mvt2.mxl` with unrolled playback verification and zero runtime errors, `F-13N1`, kills `M-24`).
- `WR6` executes the full Wave 3 and epic release verification gate (`go test -race`, `bizwf ontology check`, WASM gzip & `?v=<sha256>` cache-bust check, `npm run typecheck && npm test && npm run build`, Playwright E2E regression suite, protected-path diff audit, and `./scripts/goal-corpus-oracle.sh` reaching `16/16` scores, `>= 7/8` pillars, and `BIZWF_ORACLE_METRIC >= 95.83`, `F-14A`, `F-14N1`, kills `M-09`).

---

### `WR1` — Add Repeat/Volta/Barline Command Contracts, WASM Bridge Tests & Rebuild `jiwa-core.wasm` (`F-11A`, `F-11N2`)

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
  - `web/src/contracts/commands.ts` imports `BarlineStyle` from `./score` and adds `SetBarline` (`barlineLeft?: BarlineStyle | ""`, `barlineRight?: BarlineStyle | ""`, `repeatTimes?: number`), `ToggleRepeat` (`side: "start" | "end"`, `times?: number`), `SetVolta` (`measureIds`, `numbers`, `text?`, `openRight?`), and `ClearVolta` (`measureId`, `wholeGroup?`) matching `pkg/core/score/command_repeat_volta.go` 1:1.
  - `web/src/contracts/score.ts` and `web/src/contracts/index.ts` remain untouched.
  - `cmd/jiwa-wasm/protocol_test.go` tests `BridgeHandler.Dispatch` for `SetBarline`, `ToggleRepeat`, `SetVolta`, `ClearVolta`, Undo/Redo, and invalid-target rejection, plus `ImportMusicXMLBytes` and `CompilePlayback` on `joplin-maple-leaf-rag.mxl` (`145` steps) and `schumann-op41no1-mvt2.mxl` (`103` steps) with `0` repeat/ending warnings.
  - Rebuilt `web/public/jiwa-core.wasm` compresses strictly below `2,621,440` bytes (`2.5 MB`) with `gzip -9` (`F-11A`, `F-11N2`), and `cd web && npm run typecheck` exits `0`.

---

### `WR2` — Verify Repeated-Plan Guards & Extend CLI-WASM Parity Across Repeat/Volta Replays and All 5 Repeated Corpus Scores (`F-11B`, `F-11C`, `F-11N1`, `M-17`, `M-22`)

- **deps:** `["WR1"]`
- **blast_radius:**
  - `web/src/playback/core/__tests__/planAndHotSwap.test.ts`
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/playback/core/__tests__/planAndHotSwap.test.ts src/core-client/__tests__/gate2Parity.test.ts
  ```
- **done_when:**
  - `planAndHotSwap.test.ts` adds explicit tests proving:
    - `ValidatedPlaybackPlan.fromDTO`, `resolveFrameAt`, `resolveLoopWindow`, and `HotSwapReconciler.reconcile` handle repeated `measureId`s and repeated `eventId`s cleanly across pass 1 and pass 2 (`F-11B`).
    - A synthetic plan with `measureSpans[1].measureIndex = 0` throws `PlaybackDomainError("ErrInvalidPlaybackPlan")` (`F-11N1`, kills `M-17`, `M-22`).
  - `gate2Parity.test.ts` adds Slice 5 Fixture #8 replaying `SetBarline`, `ToggleRepeat` (`start`, `end` with `times: 3`, toggle off), `SetVolta` (multi-bar closed 1st ending + open 2nd ending), `ClearVolta` (`wholeGroup: false` and `true`), `AppendMeasure` inside a multi-bar volta, `Undo`, and `Redo`, asserting byte-identical CLI <-> WASM `.jiwa.json`, `PlaybackPlan` (humanized & clean), `LintDiagnostic[]`, exported MusicXML, `JW1` rehearsal hash, and `WasmScoreCoreClient` delta-cache deep-equality (`F-11C`).
  - `gate2Parity.test.ts` Test #6 covers all five repeated corpus scores (`ensemble/verdi-la-donna-e-mobile.mxl`, `chamber/mozart-k458-mvt2.mxl`, `chamber/haydn-op74no1-mvt3.mxl`, `chamber/schumann-op41no1-mvt2.mxl`, `keyboard-vocal/joplin-maple-leaf-rag.mxl`), asserting `0` repeat/ending warnings, byte-identical CLI <-> WASM outputs, exact unrolled `measureSpans.length` (`70`, `122`, `208`, `103`, `145`), `ValidatedPlaybackPlan.fromDTO` + `resolveFrameAt` + `resolveLoopWindow` succeeding with `0` errors (`F-11B`, kills `M-22`), and `pendingTimeouts() === 0` after dispose.

---

### `WR3` — Create `repeatVoltaPolicy.ts`, Wire Collision-Free Keymap (`{`, `}`, `;`, `'`, `Shift+L`), Occurrence-Safe Playhead & Integrate `EditorSession` (`<= 485` LOC) (`F-12A`, `F-12C`, `F-12N1`–`F-12N3`, `M-23`)

- **deps:** `["WR1"]`
- **blast_radius:**
  - `web/src/editor/domain/repeatVoltaPolicy.ts`
  - `web/src/editor/domain/actions.ts`
  - `web/src/editor/domain/keyIntentPolicy.ts`
  - `web/src/editor/domain/overlayProjector.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `web/src/editor/domain/__tests__/repeatVoltaPolicy.test.ts`
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
  - `web/src/editor/domain/__tests__/overlayProjector.test.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/editor/domain/__tests__/
  ```
- **done_when:**
  - `web/src/editor/domain/repeatVoltaPolicy.ts` (`<= 240` LOC, zero DOM/WASM/Verovio/adapter imports) exports `RepeatVoltaAction`, `RepeatVoltaBadgeSpec` (`|:`, `:|`, `:|:`, `||`, `|]`, `1.`, `2.`), and `RepeatVoltaPolicy` (`resolveActiveMeasureId`, `resolveActiveMeasureMeta`, `resolveContiguousMeasureIds`, `buildCommand`, `rejectionMessage`).
  - `actions.ts` adds `ToggleRepeat`, `CycleVolta`, `SetVolta`, `CycleBarline`, `SetBarline`, and `ClearVolta` to `EditorAction`.
  - `KeyIntentPolicy` maps `{` -> `ToggleRepeat("start")`, `}` -> `ToggleRepeat("end")`, `;` -> `CycleVolta`, `'` -> `CycleBarline`, and `Shift+L` -> `ClearVolta(wholeGroup: true)` with zero collisions against `A–G`, `Shift+A..G`, `Alt+*`, `[` / `]`, UK `Shift+2` (`"`), Arrange `L` (Lyric strip), Rehearse `L` (Loop bracket), non-Canvas focus scopes, or Rehearse rejection (`F-12A`, `F-12N1`, kills `M-23`).
  - `PlayheadInterpolationStrategy.project` in `overlayProjector.ts` (`<= 500` LOC) matches repeated `playheadSpans` occurrences by `frame.timeSec` and clamps `endX` to `measureHit.contentEndX` across measure/volta boundaries; unit tests in `overlayProjector.test.ts` prove pass-1 jump-back and pass-2 volta-skip interpolation never scrub across skipped 1st endings.
  - `editorSession.ts` delegates all six repeat/volta/barline actions to `RepeatVoltaPolicy`, handles `Shift+L` on a measure without a volta via polite announcement with zero mutation or undo-stack pollution (`F-12N2`), and stays **`<= 485` LOC** (`<= 500` ratchet, `F-12C`).
  - `web/src/editor/domain/ports.ts` remains completely untouched (`15` interfaces, `<= 4` methods, `F-12N3`), and `domainPurity.test.ts` + all domain Vitest suites pass with `0` failures.

---

### `WR4` — Wire `CommandPaletteView`, `ShortcutModalView` & `CursorMicroHudView` (`F-12A`, `F-12B`, `F-12C`)

- **deps:** `["WR3"]`
- **blast_radius:**
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/cursorMicroHudView.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **oracle:**
  ```bash
  cd web && npm run typecheck && npx vitest run src/editor/
  ```
- **done_when:**
  - `CommandPaletteView` exposes explicit repeat, volta, and barline actions (`Toggle Repeat Start (|:)`, `Toggle Repeat End (:|)`, `Cycle Volta Ending (1. / 2. / Clear)`, `Set 1st Ending (1.)`, `Set 2nd Ending (2. Open)`, `Clear Volta Ending`, `Cycle Barline (Regular / || / |])`, `Set Double Barline (||)`, `Set Final Barline (|])`, `Reset Regular Barline`).
  - `ShortcutModalView` documents `{ / }` and `; / ' / Shift+L`.
  - `CursorMicroHudView` renders active measure repeat, barline, and volta badges (`|:`, `:|`, `||`, `|]`, `1.`, `2.`) via `RepeatVoltaPolicy.resolveActiveMeasureMeta` + `RepeatVoltaBadgeSpec.fromMeasureMeta` (`F-12B`).
  - `ChromeHeaderView` remains completely untouched (`<= 6` control groups, `36px` height, `F-12C`, `F-12N3`).
  - `chromeViews.test.ts` and `editorShell.test.ts` verify all palette items, shortcut modal entries, Micro-HUD badges, polite empty-volta `Shift+L` handling, and end-to-end command dispatch wiring.

---

### `WR5` — Author Offline Playwright E2E `ac25-repeats-and-voltas.spec.ts` (`F-13A`–`F-13C`, `F-13N1`, `M-24`)

- **deps:** `["WR2", "WR4"]`
- **blast_radius:**
  - `web/e2e/ac25-repeats-and-voltas.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test e2e/ac25-repeats-and-voltas.spec.ts
  ```
- **done_when:**
  - `F-13A` test: boots Single Melody via real button click, enters `c`, presses `{` and `}` (asserts Verovio `g.barLine` rendered with positive bbox and `.jiwa-micro-hud` displays `|:` and `:|`), presses `;` twice (asserts `g.voltaBracket` rendered with positive bbox and `.jiwa-micro-hud` cycles `1.` -> `2.`), presses `'` twice (asserts `.jiwa-micro-hud` cycles `||` -> `|]`), presses `Shift+L` (asserts `g.voltaBracket` count returns to `0`), and runs `Control+z` / `Control+Shift+z` verifying atomic Undo/Redo restoration.
  - `F-13B` test: opens Command Palette (`Control+k`), invokes repeat, volta, and barline actions (`Toggle Repeat Start`, `Set 1st Ending`, `Set Final Barline`, `Clear Volta Ending`), asserting rendered SVG and Micro-HUD match keyboard behavior.
  - `F-13C` test: uploads `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` and `testdata/corpus/chamber/schumann-op41no1-mvt2.mxl` via the real `jiwa ▾ -> Import .musicxml / .mxl…` file chooser, asserting `import-error-banner` stays hidden, `g.note` count `>= 20` and `g.voltaBracket` count `>= 1` with positive bounding boxes, `import-warning-banner` contains **0** `repeat` or `ending` warnings, starting playback (`Space`) advances playback cleanly before stopping (`Escape`), and `guard.assertZeroErrors()` passes (`F-13N1`, kills `M-24`).

---

### `WR6` — Full Epic Build, Cache-Busted WASM, Protected-Path Audit & 16/16 Corpus Oracle Gate (`F-11A`, `F-14A`, `F-14N1`, `M-09`)

- **deps:** `["WR5"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && (cd web && npm run typecheck && npm test && npm run build && npx playwright test e2e/ac25-repeats-and-voltas.spec.ts e2e/ac24-grace-notes-and-tuplets.spec.ts e2e/ac23-articulations-fermata-ornaments.spec.ts) && ./scripts/goal-corpus-oracle.sh
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check` exit `0` with `0` diagnostics.
  - `gzip -9 -c web/public/jiwa-core.wasm | wc -c < 2621440` and built `web/dist/assets/*.js` references `jiwa-core.wasm?v=<sha256>` matching the SHA-256 prefix of `web/public/jiwa-core.wasm` (`F-11A`).
  - `cd web && npm run typecheck && npm test && npm run build` exits `0` with zero skipped tests and zero regressions.
  - Playwright `ac25-repeats-and-voltas.spec.ts` plus Slice 3/4 regression specs pass offline with `0` console/page errors.
  - `./scripts/goal-corpus-oracle.sh` reports `scores = 16/16`, `0` repeat/ending warnings across all 16 scores, `pillars >= 7/8` (`mxl-web`, `chords`, `multi-voice`, `articulations-fermata-ornaments`, `grace-notes`, `repeats-voltas`, and `editor-commands` green — 5/5 Go and 5/5 Web command families), and `BIZWF_ORACLE_METRIC >= 95.83` (`F-14A`).
  - Protected-path diff check (`git diff --name-only main...HEAD | grep -E '^(docs/ontology\.cue|testdata/corpus/|scripts/goal-(corpus-oracle|verify)\.sh|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.(mod|sum)$)'`) returns empty (`F-14N1`, kills `M-09`).
