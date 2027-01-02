# 06. Software Delivery — `wasm-contracts-and-delta-cache`

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Wave 1 Foundation)  
> **Bounded Domain:** `wasm-contracts-and-delta-cache`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** Complete — ready for Tech Lead review and Wave 2 unlock

## Summary

All four Wave 1 tasks (`WCD-01`–`WCD-04`) are implemented strictly inside the 8 declared exclusive write paths with zero Go production changes, zero editor-port changes, zero new dependencies, and zero ontology diagnostics. The frozen goal oracle advanced from `5/11` to `6/11` (`BIZWF_ORACLE_METRIC=54.55`) with `check:wasm-build-contracts-and-budget` passing.

## Changes by Task

| Task | Files Modified | Outcome |
| :--- | :--- | :--- |
| **`WCD-01`** | [score.ts](../../../../../web/src/contracts/score.ts) (`294` LOC), [commands.ts](../../../../../web/src/contracts/commands.ts) (`348` LOC), [ports.ts](../../../../../web/src/contracts/ports.ts) (`102` LOC), [playback.ts](../../../../../web/src/contracts/playback.ts) (`155` LOC), [index.ts](../../../../../web/src/contracts/index.ts) (`180` LOC) | Exact 1:1 Go-to-TS wire parity: 13 `DynamicLevel` tokens (`ppp..fff`, `sfz`, `sf`, `fz`, `fp`, `sfp`), `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO` (in `SpanDTO`), `DirectorNoteDTO` (optional `ScoreDTO.directorNotes`), `AddSpanPayload` `direction` variant (without `spanId`), exported `SetDynamic` (`startEventId`, required nullable `level: DynamicLevel \| null`), `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, `ScoreDelta` `directorNotesChanged`/`directorNotes`, `TimedEvent.timbrePresetId`, and type-only barrel re-exports. |
| **`WCD-02`** | [deltaCache.ts](../../../../../web/src/core-client/deltaCache.ts) (`130` LOC), [deltaCache.test.ts](../../../../../web/src/core-client/__tests__/deltaCache.test.ts) (`+301` LOC) | Pure `resolveNextDirectorNotes(prev, delta)` helper implementing canonical `omitempty` semantics (`directorNotesChanged === true` sets non-empty array or omits own property on `undefined`/`[]`; falsy preserves `prev.directorNotes` by exact reference without mutating `prev`). Added `AC-3a`–`AC-3f`, `measureOrderChanged` splice tests, `AC-1`/`AC-2` barrel checks, and 6 `@ts-expect-error` compile-time mutant killers. |
| **`WCD-03`** | [protocol_test.go](../../../../../cmd/jiwa-wasm/protocol_test.go) (`+396` LOC) | Added `TestWasmProtocolExpressiveDirectionsDirectorNotesAndTimbre` covering `SetDynamic` (`sfz`/`fp`/`null`/invalid `"rfz"`), `UpsertDirection` (all 4 categories, in-place update, blank-text rejection) + `AddSpan` (`direction`), `UpsertDirectorNote`/`RemoveDirectorNote` raw JSON `omitempty` checks & unrelated `SetTempo` omission, 18-bar `DeleteMeasure` delta pruning, undo/redo byte-exact restoration with empty `affectedMeasureIds`, and `CompilePlayback` `timbrePresetId` switches (`bowed -> pizz -> arco` and `pizz base -> arco`). |
| **`WCD-04`** | Verification-only | Executed full Go race tests, stripped WASM build budget, TS typecheck, Vitest suite, Vite production bundle & chunk budget, locked `ports.ts` check, ontology check, protected-path diff check, and frozen goal oracle. |

## TDD Red-Green Evidence

- **Red (`WCD-02`):** After adding `AC-3` and `@ts-expect-error` tests to `deltaCache.test.ts` (before editing `deltaCache.ts`), `npm --prefix web run typecheck` exited `0` (confirming all 6 `@ts-expect-error` assertions catch invalid shapes) and `npx --prefix web vitest run src/core-client/__tests__/deltaCache.test.ts` failed `4/15` (`AC-3a`, `AC-3b`, `AC-3e`, and `measureOrderChanged` splice) with `expected undefined`.
- **Green (`WCD-02`):** After extracting `resolveNextDirectorNotes` in `deltaCache.ts`, `typecheck` exited `0` and `deltaCache.test.ts` passed `15/15`.
- **Note (`WCD-03`):** First run of `TestWasmProtocolExpressiveDirectionsDirectorNotesAndTimbre` caught non-canonical `offset: {num:0, den:4}` in test helper `putQuarterNote`; reduced offsets to canonical GCD fractions (`0/1`, `1/4`, `1/2`, `3/4`), after which all 5 subtests passed.

## Verification Evidence (Clean Worktree Rework)

| Gate | Command / Metric | Result |
| :--- | :--- | :--- |
| **Go Protocol Subtest** | `go test -race -count=1 -v ./cmd/jiwa-wasm/... -run TestWasmProtocolExpressive` | PASS (`5/5` subtests, `1.051s`) |
| **Go Core + WASM Suite** | `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...` | PASS (`0` failures; `cmd/jiwa-wasm` `9.366s`, `musicxml` `19.514s`) |
| **WASM Size Budget** | `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` + `gzip -9` | `2,163,821` B (`<= 2,621,440` B ceiling) |
| **TypeScript Typecheck** | `npm --prefix web run typecheck` | PASS (`0` errors) |
| **Vitest Suite** | `npm --prefix web run test` | PASS (`68/68` files, `586/586` tests, incl. `soundEngineRegistryAndLoader.test.ts`) |
| **Vite Bundle Budget** | `npm --prefix web run build` | `11` JS chunks (`>= 4`), `index-DulaUo8Q.js` `102,209` B raw (`<= 163,840`) / `28,066` B gz (`<= 61,440`) |
| **Editor Ports Lock** | `grep -c '^export interface ' web/src/editor/domain/ports.ts` | `15` (exact match) |
| **Ontology Check** | `bizwf ontology check --json` | `status: "ok"`, `225` checked files, `0` diagnostics |
| **Branch Scope Check** | `git diff --name-only main...HEAD` | Strictly 8 Wave 1 files + `docs/epics/web-contracts-engraver-and-midpiece-playback/**` (`0` out-of-scope files) |
| **Goal Oracle** | `./scripts/goal-expressive-directions-oracle.sh` | `checks=6/11`, `BIZWF_ORACLE_METRIC=54.55` (`check:wasm-build-contracts-and-budget` PASS; only Wave 2 & Epics 4–5 checks remain) |

## PR #134 Rework Log

- **Review feedback (`PRR_kwDOWWgHmM8AAAABiLCKEg`):** Commit `66e18a6` accidentally swept in 19 unrelated files from concurrent epic `cc0-acoustic-sound-engine-adapter` (`docs/epics/cc0-acoustic-sound-engine-adapter/**`, `web/src/playback/core/cc0AcousticCatalog.ts`, `web/src/playback/core/__tests__/cc0AcousticCatalog.test.ts`, and `web/src/playback/core/soundbankManifest.ts`).
- **Fix (isolated worktree):** Removed all 16 `docs/epics/cc0-acoustic-sound-engine-adapter/**` files and both `cc0AcousticCatalog*` files, and restored `web/src/playback/core/soundbankManifest.ts` to `main` in commit `4204225` without disturbing live concurrent edits in the shared checkout.
- **Re-verification:** All `WCD-04` gates above passed in the clean worktree with zero out-of-scope files in `git diff --name-only main...HEAD`.

## Non-Blocking Notes for Downstream Waves

- **Remaining oracle failures (expected until Wave 2 / Epics 4–5):** `check:engraver-mei-directions-and-hitmap`, `check:web-playback-midpiece-pizzicato`, `check:e2e-dynamics-sfz-pizz-and-text-editing`, `check:e2e-director-notes-arrange-and-rehearse`, and `check:e2e-multi-part-voice-character-editing`.
- **Clean branch diff:** Strictly the 8 exclusive write paths + `docs/epics/web-contracts-engraver-and-midpiece-playback/**`.
