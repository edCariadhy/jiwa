# 06. Software Implementation — `web-editor-repeats` (`repeats-and-voltas`)

> **Epic:** `repeats-and-voltas` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 5)  
> **Domain:** `web-editor-repeats` (Wave 3)  
> **Status:** `ready_for_review`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Task DAG:** [05b-tasks.md](./05b-tasks.md)

## Summary

All tasks `WR1`–`WR6` are complete and verified cleanly within the exclusive write scope after rebasing onto `main` `e34f2f9` (PR #57 `engraver-mei-impl-r2`).

## Completed Tasks

- **`WR1` — Command Contracts, WASM Bridge Tests & Rebuild (`DONE`):**
  - Added `SetBarline`, `ToggleRepeat`, `SetVolta`, and `ClearVolta` to `web/src/contracts/commands.ts` mirroring `pkg/core/score/command_repeat_volta.go`.
  - Added `TestWasmProtocolRepeatsVoltasBarlinesAndMxlCorpus` in `cmd/jiwa-wasm/protocol_test.go` covering invalid-target rejection, set/toggle/clear/undo/redo, and `joplin-maple-leaf-rag.mxl` (`145` steps) / `schumann-op41no1-mvt2.mxl` (`103` steps) with `0` repeat/ending warnings.
  - Rebuilt `web/public/jiwa-core.wasm` (`gzip -9`: `1,997,889` bytes, `< 2,621,440` B; cache-busted hash `?v=a5cae40406d5` verified in `web/dist/assets/index-DwFrrNI7.js`).
- **`WR2` — Repeated-Plan Validation & CLI-WASM Parity (`DONE`):**
  - Added repeated-plan validation and non-sequential `measureIndex` rejection (`ErrInvalidPlaybackPlan`) in `web/src/playback/core/__tests__/planAndHotSwap.test.ts`.
  - Extended `web/src/core-client/__tests__/gate2Parity.test.ts` with Slice 5 Fixture #8 replay + delta-cache deep-equality parity and all 5 repeated corpus scores (`verdi`: 70, `mozart-k458`: 122, `haydn-op74no1`: 208, `schumann-op41no1`: 103, `joplin`: 145) with `0` repeat/ending warnings.
- **`WR3` — Pure `repeatVoltaPolicy.ts`, Keymap, Occurrence-Safe Playhead & `EditorSession` (`DONE`):**
  - Created `web/src/editor/domain/repeatVoltaPolicy.ts` (`206` LOC, pure domain, zero DOM/WASM/Verovio imports) exporting `RepeatVoltaAction`, `RepeatVoltaBadgeSpec`, and `RepeatVoltaPolicy`.
  - Added 6 repeat/volta/barline actions to `web/src/editor/domain/actions.ts`.
  - Updated `web/src/editor/domain/keyIntentPolicy.ts` (`256` LOC) with collision-free `{`, `}`, `;`, `'`, `Shift+L` bindings and restricted Rehearse `ToggleLoopBracket` to `!ev.shiftKey` so `Shift+L` returns `RejectedInRehearse`.
  - Updated `PlayheadInterpolationStrategy.project` in `web/src/editor/domain/overlayProjector.ts` (`397` LOC) to match repeated `playheadSpans` by `frame.timeSec` and clamp `endX` to `measureHit.contentEndX` across measure/volta boundaries.
  - Wired `RepeatVoltaPolicy` into `web/src/editor/domain/editorSession.ts` (`479` LOC, `<= 485 < 500` ratchet).
  - Added unit tests in `repeatVoltaPolicy.test.ts`, `keyIntentPolicy.test.ts`, `overlayProjector.test.ts`, and `editorSession.test.ts`.
- **`WR4` — Thin Adapter Views (`DONE`):**
  - Added 10 repeat/volta/barline items to `web/src/editor/adapters/commandPaletteView.ts`.
  - Added `{ / }` and `; / ' / Shift+L` legend rows to `web/src/editor/adapters/shortcutModalView.ts`.
  - Wired `RepeatVoltaBadgeSpec` badges (`|:`, `:|`, `||`, `|]`, `1.`, `2.`) into `web/src/editor/adapters/cursorMicroHudView.ts`.
  - Kept `chromeHeaderView.ts`, `editorShell.ts`, and `ports.ts` untouched.
  - Added coverage in `chromeViews.test.ts` and `editorShell.test.ts`.
- **`WR5` — Offline Playwright E2E `web/e2e/ac25-repeats-and-voltas.spec.ts` (`DONE`):**
  - `F-13A` (keyboard `{`, `}`, `;`, `'`, `Shift+L`, Verovio `g.barLine`/`g.voltaBracket`, Micro-HUD, Undo/Redo): **PASS**.
  - `F-13B` (`Cmd+K` Command Palette actions): **PASS**.
  - `F-13C` (real `.mxl` upload of `joplin-maple-leaf-rag.mxl` & `schumann-op41no1-mvt2.mxl`, positive `g.note`/`g.voltaBracket` bboxes, zero repeat/ending warnings, playback start/stop, zero runtime errors): **PASS**.
- **`WR6` — Full Epic Verification Gate (`DONE`):**
  - All Go tests, ontology checks, WASM payload & hash checks, TypeScript checks, Vitest suites, Playwright regression specs, corpus oracle, and protected-path audit passed.

## Verification Results

- `go test -race -count=1 ./...` -> **PASS** (all packages green).
- `bizwf ontology check` -> **PASS** (`160 files checked`).
- `gzip -9 -c web/public/jiwa-core.wasm | wc -c` -> **`1,997,889` bytes** (`< 2,621,440` B).
- WASM cache-bust hash -> **`jiwa-core.wasm?v=a5cae40406d5`** in `web/dist/assets/index-DwFrrNI7.js`.
- `cd web && npm run typecheck && npm test && npm run build` -> **PASS** (`34/34` test files, `210/210` tests).
- `cd web && npx playwright test e2e/ac25-repeats-and-voltas.spec.ts e2e/ac24-grace-notes-and-tuplets.spec.ts e2e/ac23-articulations-fermata-ornaments.spec.ts` -> **PASS** (`11/11` tests, `28.5s`).
- `./scripts/goal-corpus-oracle.sh` -> **`BIZWF_ORACLE_METRIC=95.83`**, **`scores=16/16`**, **`pillars=7/8`** (only `pillar:ensemble-instruments-transposition` remains for a future epic).
- Protected-path diff audit -> **`PROTECTED_PATHS_CLEAN`**.
