# 06. Software Implementation — `web-editor-chords` (`chords-and-multi-voice`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Domain:** `web-editor-chords` (Wave 3 — `web/src/contracts/{commands,playback}.ts`, `cmd/jiwa-wasm`, `web/src/core-client`, `web/src/playback`, `web/src/editor`, `web/e2e`)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Task DAG:** [05b-tasks.md](./05b-tasks.md) | **Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete & Oracle-Verified (`ready_for_review`)

---

## 1. Summary of Changes (`WEC-1`–`WEC-6`)

| Task | Status | Summary |
| :--- | :---: | :--- |
| **`WEC-1`** | Done | Widened `voiceSlot` to `VoiceSlot` (`0 \| 1 \| 2 \| 3`) in `commands.ts` (`tie`/`slur`/`AppendMeasureAndPutEvent`), `playback.ts` (`TimedEvent`), `playback/ports.ts` (`ScheduledNoteCommand`), and `hotSwap.ts` (`ScheduledVoiceRecord`). Added optional `tiePitch?: Pitch` on tie spans plus `AddChordTone`, `RemoveChordTone`, `SetChordPitches`, and `PutChord` command variants. Updated `planValidation.ts` to enforce integer `0..3` bounds. Added `F-11A`, `F-11B`, and `F-11N1` tests in `planAndHotSwap.test.ts` and `gate3.hotswap.test.ts`. |
| **`WEC-2`** | Done | Rebuilt `web/public/jiwa-core.wasm` (`gzip -9 = 1,884,522 B < 2,621,440 B`, SHA-256 prefix `7e3c42206797`). Updated `wasmLoader.ts` to emit literal `./jiwa-core.wasm?v=<sha256>` in the Vite bundle. Added chord/4-voice/Undo/Redo + Joplin/Weber `.mxl` tests in `cmd/jiwa-wasm/protocol_test.go`, `deltaCache.test.ts`, `wasmClient.test.ts`, and `gate2Parity.test.ts` (`F-11C`, `F-11N2`). |
| **`WEC-3`** | Done | Added pure `web/src/editor/domain/chordVoicePolicy.ts` (`445` LOC) with immutable `ChordPitchStack` Value Object and `ChordVoicePolicy` Strategy (circle-of-fifths key-diatonic math, MIDI `[21..108]`, chord command builders, partial-tie batching, post-dispatch cursor reconciliation). Added `CanAddVoiceSpec`, `CanRemoveVoiceSpec`, and `CanPopChordToneSpec` in `specifications.ts`. Updated `cursor.ts` (exact `0..3` slots, modulo cycling, `switchToVoiceSlot`, partial-tie `findTiedContinuationIds`), `selection2d.ts` (chord-aware transpose/delete batches; `resolveVocalSliceInfo` kept single-note), and `shadowRhythm.ts`. Added `chordVoicePolicy.test.ts`. |
| **`WEC-4`** | Done | Added `chordInputMode`, 6 chord/voice actions, and `"chord-entry" \| "voice"` origins in `actions.ts` and `effects.ts`. Wired `Q`, `Shift+Digit2..8` (physical `ev.code` first, US/UK symbol fallback), `Shift+Backspace`/`Shift+Delete`, `V`, and `Shift+V` in `keyIntentPolicy.ts` while preserving `Alt+*`, `Shift+A..G`, `A–G`, and `X` rules. Updated `editorSession.ts` (`492` LOC `<= 500`), `cursorMicroHudView.ts` (`V2/4`, `Chord Entry (Q)`, `Select (chord · N)`), `commandPaletteView.ts`, `shortcutModalView.ts`, and `editorShell.ts`. Added tests across `keyIntentPolicy.test.ts`, `editorSession.test.ts`, `chromeViews.test.ts`, and `editorShell.test.ts`. |
| **`WEC-5`** | Done | Authored offline Playwright E2E suite `web/e2e/ac22-chords-and-multivoice.spec.ts` verifying interactive chord entry/pop/undo/export (`F-13A`), 4-voice add/cycle/Cmd+K remove/undo (`F-13B`), real `joplin-maple-leaf-rag.mxl` & `weber-concertino-clarinet.mxl` uploads (`F-13C`), and zero console/page/network errors (`F-13N1`). |
| **`WEC-6`** | Done | Full verification gate passed: Go `-race` (11/11 packages), `bizwf ontology check` (135 files), WASM `gzip -9` budget, `tsc --noEmit`, Vitest (31 files / 153 tests), `vite build` with `?v=7e3c42206797`, Playwright E2E (27/27 tests), and empty diff across all protected/out-of-scope paths. |

---

## 2. Blast Radius & Modified Files

### Production Code
- `web/src/contracts/commands.ts`
- `web/src/contracts/playback.ts`
- `web/src/core-client/wasmLoader.ts`
- `web/src/playback/ports.ts`
- `web/src/playback/core/hotSwap.ts`
- `web/src/playback/core/planValidation.ts`
- `web/src/editor/domain/chordVoicePolicy.ts` *(new)*
- `web/src/editor/domain/specifications.ts`
- `web/src/editor/domain/cursor.ts`
- `web/src/editor/domain/selection2d.ts`
- `web/src/editor/domain/shadowRhythm.ts`
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/keyIntentPolicy.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/adapters/cursorMicroHudView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/shortcutModalView.ts`
- `web/src/editor/adapters/editorShell.ts`

### Tests & E2E
- `cmd/jiwa-wasm/protocol_test.go`
- `web/src/playback/core/__tests__/planAndHotSwap.test.ts`
- `web/src/playback/__tests__/gate3.hotswap.test.ts`
- `web/src/core-client/__tests__/deltaCache.test.ts`
- `web/src/core-client/__tests__/wasmClient.test.ts`
- `web/src/core-client/__tests__/gate2Parity.test.ts`
- `web/src/editor/domain/__tests__/chordVoicePolicy.test.ts` *(new)*
- `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
- `web/src/editor/domain/__tests__/editorSession.test.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/e2e/ac22-chords-and-multivoice.spec.ts` *(new)*

### Rebuilt Untracked Runtime Artifact
- `web/public/jiwa-core.wasm` (gitignored; `gzip -9 = 1,884,522 B`, `?v=7e3c42206797`)

### Frozen / Untouched Paths Verified Clean
- `web/src/editor/domain/ports.ts` (`15` interfaces, `<= 4` methods each)
- `web/src/editor/adapters/chromeHeaderView.ts` (`36px`, `<= 6` controls)
- `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `pkg/core/**`, `web/src/engraver/**`

---

## 3. Verification Evidence

- **`go test -race -count=1 ./...`:** PASS (all 11 packages, `0` failures)
- **`bizwf ontology check`:** PASS (`135 files checked`)
- **WASM Payload Budget:** `1,884,522` bytes `gzip -9` (`< 2,621,440` bytes); Vite dist embeds `jiwa-core.wasm?v=7e3c42206797`
- **Web Typecheck & Unit Suite:** `npm run typecheck` PASS; `npm test` PASS (`31` files, `153` tests, `0` failures)
- **Domain Purity & LOC Ratchet:** `domainPurity.test.ts` PASS (`editorSession.ts` = `492` LOC, `chordVoicePolicy.ts` = `445` LOC, `0` forbidden imports)
- **Playwright Offline E2E:** `npx playwright test` PASS (`27/27` tests, including `ac22-chords-and-multivoice.spec.ts` `3/3`, `0` console/page/network errors)
- **Non-test Chord Command Wiring:** Verified `AddChordTone`, `RemoveChordTone`, `SetChordPitches`, and `PutChord` referenced in `web/src/editor/domain/{chordVoicePolicy,editorSession}.ts` (`F-12N4`)
