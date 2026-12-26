# 06. Software Implementation Report — `web-editor-rhythm` (`grace-notes-and-tuplets`)

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Vertical Slice 4)  
> **Domain:** `web-editor-rhythm` (Wave 3)  
> **Branch:** `epic/grace-notes-and-tuplets/05-web-editor-rhythm-impl`  
> **Status:** Complete — ready for Tech Lead review

---

## Summary

Completed Wave 3 (`WER1`–`WER7`), wiring Wave 1 (`score-core`, `engraver-mei`) and Wave 2 (`musicxml-playback`) into the browser WASM bundle, playback plan validator, keyboard-first Web editor, and offline Playwright E2E suite.

### Key Deliverables

- **`WER1` — Command Contracts & WASM Bundle:** Added `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, and `RemoveTuplet` to `web/src/contracts/commands.ts` mirroring `pkg/core/score/command_grace_tuplet.go` 1:1. Added Go WASM bridge tests in `cmd/jiwa-wasm/protocol_test.go` (command dispatch, Undo/Redo, `ErrInvalidTarget` rejection on non-grace `ToggleGraceSlash`, and zero grace/tuplet warnings on Weber/Mozart `.mxl`). Rebuilt `web/public/jiwa-core.wasm` (`1,968,717` B gzip-9, `< 2,621,440` B, SHA-256 prefix `b8c8a6642ee7`).
- **`WER2` — Playback Guards & CLI-WASM Parity:** Added `F-11B`/`F-11N1`/`F-11N2` tests in `web/src/playback/core/__tests__/planAndHotSwap.test.ts` verifying gapless `PlayheadSpan` and monotonic `startSec` checks. Extended `web/src/core-client/__tests__/gate2Parity.test.ts` with Slice 4 Fixture #7 (grace/tuplet replay + Undo/Redo) and byte-identical CLI↔WASM parity across all 8 corpus scores (`weber-concertino-clarinet.mxl`, `mozart-k155-mvt1.mxl`, `handel-lascia-chio-pianga.mxl`, `schumann-dichterliebe-no2.xml`, `haydn-op74no1-mvt3.mxl`, etc.).
- **`WER3` — Zero-Duration Editor Hygiene:**
  - `CursorPosition` (`476` LOC): optional `eventId`, metric-first `resolveEventAt` fallback, zero-duration `advanceAfterInsert` anchor (including trailing *Nachschlag*), and `eventId` in `equals`.
  - `Selection2D` (`398` LOC): grace-safe `single`, `startEventId`/`endEventId` range inclusion in `extendHorizontal`/`resolveLocatedEvents`, and grace exclusion in `verticalSlice`/`resolveVocalSliceInfo`.
  - `ShadowRhythmPolicy` (`137` LOC) & `OverlayProjector` (`386` LOC): ignore zero-duration grace events so inner choir parts never inherit `0/1` durations or duplicate shadow stems.
  - `ChordVoicePolicy` (`452` LOC): reject grace-note endpoints in `buildChordTieCommands`; accept `"grace-tuplet"` origin.
  - `ExpressionPolicy` (`324` LOC): reject grace events in `ToggleFermata` and honor `cursor.eventId`.
- **`WER4` — `GraceTupletPolicy`, Collision-Free Keymap & `EditorSession`:** Created pure `web/src/editor/domain/graceTupletPolicy.ts` (`260` LOC, zero DOM/WASM/Verovio/adapter imports) exporting `GraceTupletAction`, `GraceTupletBadgeSpec`, and `GraceTupletPolicy`. Added actions/effects and mapped `/`, `P`, `Shift+N`, `Y`, `Shift+Y` in `keyIntentPolicy.ts` with zero collisions against `A–G`, `Alt+*`, `?`, `Shift+P`, `N`, `Cmd/Ctrl+Y`, non-Canvas focus scopes, or Rehearse. Compacted `editorSession.ts` to **`472` LOC** (`<= 485` target, `<= 500` ratchet); `ports.ts` untouched.
- **`WER5` — Thin Adapter Views & `EditorShell`:** Added 5 `CommandPaletteView` entries, 2 `ShortcutModalView` rows, `GraceTupletBadgeSpec` rendering in `CursorMicroHudView` (`grace:acc`, `grace:unacc`, `tuplet 3:2`), and `"grace-tuplet"` origin forwarding in `EditorShell.handleCoreResult`. `chromeHeaderView.ts` untouched.
- **`WER6` — Offline Playwright E2E:** Authored `web/e2e/ac24-grace-notes-and-tuplets.spec.ts` covering `F-13A` (keyboard `/` `Shift+N` `P` + Micro-HUD + Undo), `F-13B` (keyboard `Y` `Shift+Y` + `g.tuplet`/`g.tupletNum` + Undo), `F-13C` (`Cmd+K` Command Palette), and `F-13D` (real menu upload of Weber and Mozart K.155 with zero grace/tuplet warnings and zero console/page errors; note Mozart K.155 contains 18 grace notes and 0 tuplets, while Weber contains tuplets).

---

## Verification Gate Results (`WER7`)

| Gate | Result |
| :--- | :--- |
| `go test -race -count=1 ./...` | PASS (11/11 packages) |
| `bizwf ontology check` | PASS (`152` files checked) |
| `jiwa-core.wasm` gzip-9 & `?v=<sha256>` | PASS (`1,968,717` B `< 2,621,440` B, `v=b8c8a6642ee7`) |
| `cd web && npm run typecheck && npm test && npm run build` | PASS (33/33 files, 190/190 tests, 512ms build) |
| Playwright E2E (`ac24`, `ac23`, `ac22`) | PASS (`11/11` passed in `34.4s`) |
| Protected-path diff audit | PASS (empty) |
| `./scripts/goal-corpus-oracle.sh` | `BIZWF_ORACLE_METRIC=58.33`, `scores=11/16`, `pillars=3/8`, `0` grace/tuplet/time-modification warnings (expected `threshold_ok=False` exit 1 solely for future epics: `repeats-voltas` and `ensemble-instruments-transposition`) |

## Domain File Line Counts

- `web/src/editor/domain/editorSession.ts`: `472` LOC (`<= 485` target, `<= 500` ratchet)
- `web/src/editor/domain/cursor.ts`: `476` LOC (`<= 500` ratchet)
- `web/src/editor/domain/chordVoicePolicy.ts`: `452` LOC (`<= 500` ratchet)
- `web/src/editor/domain/selection2d.ts`: `398` LOC (`<= 500` ratchet)
- `web/src/editor/domain/overlayProjector.ts`: `386` LOC (`<= 500` ratchet)
- `web/src/editor/domain/expressionPolicy.ts`: `324` LOC (`<= 500` ratchet)
- `web/src/editor/domain/graceTupletPolicy.ts`: `260` LOC (`<= 280` target)
- `web/src/editor/domain/keyIntentPolicy.ts`: `249` LOC (`<= 500` ratchet)
- `web/src/editor/domain/shadowRhythm.ts`: `137` LOC (`<= 500` ratchet)
- `web/src/editor/domain/ports.ts`: `148` LOC (untouched)
