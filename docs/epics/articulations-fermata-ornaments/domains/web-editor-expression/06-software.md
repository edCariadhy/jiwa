# 06. Software Implementation — `web-editor-expression` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `web-editor-expression` (Wave 3 — built on merged Wave 1 `score-core`/`engraver-mei` and Wave 2 `musicxml-playback`)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)  
> **Branch:** `epic/articulations-fermata-ornaments/05-web-editor-expression-impl`  
> **Status:** Complete — ready for Tech Lead review

---

## Summary

Implemented full interactive editing, command dispatch, playback/WASM verification, and offline Chromium E2E coverage for articulations (`staccato`, `accent`, `marcato`, `tenuto`), fermatas (`normal`, `angled`, `square`, plus rest fermatas), and ornaments (`trill`, `turn`, `mordent`) across all six tasks (`WEE-01`–`WEE-06`). Zero frozen governance, Go core, engraver, port, header, or corpus files were modified, and `editorSession.ts` stays within the 500-LOC ratchet (`499` LOC).

## Changes by Task

| Task | Files | Summary |
| :--- | :--- | :--- |
| **WEE-01** | `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/protocol_test.go`, `web/public/jiwa-core.wasm` *(rebuilt)* | Widened `Command` union with `ToggleArticulation`, `SetFermata`, and `ToggleOrnament` importing kinds from `./score`. Added `TestWasmProtocolExpressionsAndUndoRedo` covering note/chord/rest fermatas, `null` clear, `ErrInvalidTarget` rest rejection, and byte-identical Undo/Redo. Rebuilt cache-busted `jiwa-core.wasm` (`1,918,604 B` gzip-9 `< 2,621,440 B`). |
| **WEE-02** | `web/src/playback/core/__tests__/planAndHotSwap.test.ts`, `web/src/core-client/__tests__/gate2Parity.test.ts` | Verified `ValidatedPlaybackPlan.fromDTO` and `LookaheadWindowPolicy` on fermata-stretched multi-part measures, staccato-shortened gates, and 8-slice diatonic ornaments. Extended Gate #2 parity with Slice 3 expression replay (`BatchCommand`, Undo/Redo) and `choral/bach-bwv10.7.mxl` alongside `ensemble/weber-concertino-clarinet.mxl` (zero expression warnings, byte-identical CLI ↔ WASM outputs, valid playback plans). |
| **WEE-03** | `web/src/editor/domain/expressionPolicy.ts` *(new, 310 LOC)*, `specifications.ts`, `actions.ts`, `keyIntentPolicy.ts`, `editorSession.ts` *(499 LOC)*, `expressionPolicy.test.ts` *(new)*, `keyIntentPolicy.test.ts`, `editorSession.test.ts` | Added `CanApplyPitchedExpressionSpec`, `ExpressionTargetSet`, `ExpressionBadgeSpec`, and `ExpressionPolicy` (strict target precedence: explicit `Selection2D` without rest-only fallback -> `lastEnteredEventId` -> `resolveEventAt` -> `previousEventBeforeSlot`; uniform multi-event `BatchCommand` toggle polarity). Wired 8 collision-free Arrange shortcuts (`Shift+S`, `U`, `Shift+U`, `Shift+T`, `H`, `Shift+R`, `O`, `Shift+O`) and delegated expression actions in `EditorSession` while keeping `ports.ts` untouched. |
| **WEE-04** | `web/src/editor/adapters/commandPaletteView.ts`, `shortcutModalView.ts`, `cursorMicroHudView.ts`, `chromeViews.test.ts`, `editorShell.test.ts` | Added all 8 expression items to `CommandPaletteView` (`Cmd+K`) and `ShortcutModalView` (`?`). Rendered canonical Micro-HUD expression badges (`stacc`, `acc`, `marc`, `ten`, `fermata`, `trill`, `turn`, `mordent`) resolved via `ExpressionPolicy.resolveHudEvent` while keeping `chromeHeaderView.ts` untouched (`<= 6` controls). |
| **WEE-05** | `web/e2e/ac23-articulations-fermata-ornaments.spec.ts` *(new)* | Added 4 offline Chromium E2E tests verifying keyboard entry + `Shift+S`/`U`/`H`/`Shift+R` + Micro-HUD + 4-step Undo (`F-13A`), rest fermata via `H` (`F-13B`), `Cmd+K` Turn/Mordent (`F-13C`), and real `.mxl` corpus uploads for `bach-bwv10.7.mxl` (`>= 16` `g.fermata`) and `weber-concertino-clarinet.mxl` (`g.fermata`, `g.artic`, `g.trill`) with positive SVG bounding boxes and zero errors/expression warnings (`F-13D`). |
| **WEE-06** | Verification only | Full Go race suite, ontology check, Web typecheck/unit/build, WASM budget & `?v=<sha256>` cache-busting, `ac22` + `ac23` Playwright E2E, corpus oracle, `pillar:editor-commands` regex check, and frozen-boundary diff check. |

## Verification Evidence

- **Go Race Suite:** `go test -race -count=1 ./...` — **PASS** (all 11 packages: `cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`).
- **Ontology Check:** `bizwf ontology check` — **PASS** (`144` files checked).
- **WASM Budget & Cache-Busting:** `gzip -9 -c web/public/jiwa-core.wasm | wc -c` = **`1,918,604` bytes** (`< 2,621,440 B`); `dist/assets/*.js` embeds `jiwa-core.wasm?v=<sha256-12>`.
- **Web Typecheck, Unit & Build:** `tsc --noEmit` PASS; `vitest run` **32/32 files, 169/169 tests PASS** (including `domainPurity.test.ts`, `planAndHotSwap.test.ts`, `expressionPolicy.test.ts`, and `gate2Parity.test.ts`: cold boot `27.52ms`, p95 `3.228ms < 5ms`, 1,000x dispatch+undo heap delta `2.44 MB < 15 MB`); `vite build` PASS (`448ms`).
- **Playwright E2E:** `npx playwright test e2e/ac23-articulations-fermata-ornaments.spec.ts e2e/ac22-chords-and-multivoice.spec.ts` — **7/7 passed** (`19.6s`) with positive SVG bounding boxes and zero console/page/HTTP `>= 400` errors.
- **Corpus Oracle (`./scripts/goal-corpus-oracle.sh`):** `BIZWF_ORACLE_METRIC=37.5`, `scores=7/16`, `pillar:articulations-fermata-ornaments` passing, `pillar:editor-commands` detects `artic-ferm-orn` (`3/5` cmd families).
- **Ratchets & Frozen Boundaries:** `editorSession.ts` = `499` LOC (`<= 500`), `expressionPolicy.ts` = `310` LOC (`<= 500`), `ports.ts` & `chromeHeaderView.ts` untouched, zero diff on frozen paths.
