# 05b. Implementation Tasks & Verification DAG (`web-editor-chords`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Bounded Domain:** `web-editor-chords` (Wave 3)  
> **Upstream Contracts:** `05a-trd-ii.md`, `04a-trd-i-c4.md` (§5.4), `03c-test-fixtures.md` (`AC-11`–`AC-14`), `docs/ontology.cue`, `AGENTS.md`  
> **Upstream Wave Prerequisite:** Requires Wave 1 (`score-core`, `engraver-mei`) and Wave 2 (`musicxml-playback`) merged on `main` before starting `WEC-1`–`WEC-6`.  
> **Exclusive Write Scope:** `web/src/contracts/commands.ts`, `web/src/contracts/playback.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/playback/**`, `web/src/editor/**` *(excluding `ports.ts` and `chromeHeaderView.ts`)*, `web/e2e/**`

---

## Dependency Overview (Topological Order)

| Task ID | Title | `deps` | Linked ACs / Mutants |
| :--- | :--- | :--- | :--- |
| **`WEC-1`** | Widen `commands.ts` & `playback.ts` Contracts + 4-Voice Playback Validation & Chord Hot-Swap | `[]` | `AC-11` (`F-11A`, `F-11B`, `F-11N1`, `M-20`) |
| **`WEC-2`** | Rebuild `jiwa-core.wasm`, Verify Payload & Cache-Buster + CLI-WASM Chord/4-Voice/`.mxl` Parity | `["WEC-1"]` | `AC-11` (`F-11C`, `F-11N2`) |
| **`WEC-3`** | Implement Pure `ChordVoicePolicy`, `ChordPitchStack`, 4-Voice `CursorPosition` & Chord-Aware `Selection2D`/`ShadowRhythm` | `["WEC-1"]` | `AC-12` (`F-12A`–`F-12C`, `M-11`, `M-20`) |
| **`WEC-4`** | Wire `KeyIntentPolicy`, `EditorSession` & Adapter Views (`Micro-HUD`, `Cmd+K`, `Shortcuts`, `EditorShell`) | `["WEC-3"]` | `AC-12` (`F-12A`–`F-12N4`, `M-11`) |
| **`WEC-5`** | Author Offline Playwright E2E Suite (`ac22-chords-and-multivoice.spec.ts`) | `["WEC-2", "WEC-4"]` | `AC-13` (`F-13A`–`F-13N1`, `M-19`, `M-20`) |
| **`WEC-6`** | Full Verification Gate (Go Race, Ontology, Typecheck, Vitest, Build, E2E & Protected-Path Audit) | `["WEC-5"]` | `AC-14` (`F-14A`, `F-14N1`, `M-11`) |

---

## Detailed Task Specifications

### `WEC-1` — Widen `commands.ts` & `playback.ts` Contracts + 4-Voice Playback Validation & Chord Hot-Swap

- **deps:** `[]` *(Wave 1 `score-core`/`engraver-mei` and Wave 2 `musicxml-playback` merged on `main`)*
- **blast_radius:**
  - `web/src/contracts/commands.ts`
  - `web/src/contracts/playback.ts`
  - `web/src/playback/ports.ts`
  - `web/src/playback/core/planValidation.ts`
  - `web/src/playback/core/hotSwap.ts`
  - `web/src/playback/core/__tests__/planAndHotSwap.test.ts`
  - `web/src/playback/__tests__/gate3.hotswap.test.ts`
- **Implementation Notes:**
  - In `web/src/contracts/commands.ts`: import `VoiceSlot` from `./score`; widen `AddSpanPayload` (`tie` and `slur`) and `AppendMeasureAndPutEvent` `voiceSlot` to `VoiceSlot`; add `readonly tiePitch?: Pitch` to `AddSpanPayload` (`kind: "tie"`); add `AddChordTone`, `RemoveChordTone`, `SetChordPitches`, and `PutChord` variants matching `05a-trd-ii.md` §4 verbatim.
  - In `web/src/contracts/playback.ts`: import `VoiceSlot` from `./score` and widen `TimedEvent.voiceSlot` to `VoiceSlot`.
  - In `web/src/playback/ports.ts` and `web/src/playback/core/hotSwap.ts`: widen `ScheduledNoteCommand.voiceSlot` and `ScheduledVoiceRecord.voiceSlot` to `VoiceSlot` (keep all playback port interfaces `<= 4` methods).
  - In `web/src/playback/core/planValidation.ts`: replace `ev.voiceSlot !== 0 && ev.voiceSlot !== 1` with `!Number.isInteger(ev.voiceSlot) || ev.voiceSlot < 0 || ev.voiceSlot > 3` throwing `ErrInvalidPlaybackPlan`.
  - Add unit tests in `planAndHotSwap.test.ts` and `gate3.hotswap.test.ts` covering `F-11A` (voices `0..3` + 4 simultaneous chord `TimedEvent`s sharing `eventId`/`startSec`), `F-11N1` (`voiceSlot: -1` and `voiceSlot: 4` rejected), and `F-11B` (hot-swap adding `G4` to sustaining `[C4, E4]` keeps `C4` and `E4` in `keepIds` without re-triggering while starting `G4`).
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npm run typecheck && npx vitest run src/playback/
  ```
- **done_when:**
  - `bizwf ontology check` exits `0` with zero diagnostics.
  - `npm run typecheck` and 100% of `src/playback/` Vitest suites (including `purity.test.ts`, `planAndHotSwap.test.ts`, `gate3.hotswap.test.ts`) pass with zero failures.
  - `F-11A`, `F-11B`, and `F-11N1` assertions explicitly pass (killing `M-20` in playback).

---

### `WEC-2` — Rebuild `jiwa-core.wasm`, Verify Payload & Cache-Buster + CLI-WASM Chord/4-Voice/`.mxl` Parity

- **deps:** `["WEC-1"]`
- **blast_radius:**
  - `cmd/jiwa-wasm/protocol_test.go`
  - `web/public/jiwa-core.wasm`
  - `web/src/core-client/__tests__/deltaCache.test.ts`
  - `web/src/core-client/__tests__/wasmClient.test.ts`
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **Implementation Notes:**
  - Add native Go tests in `cmd/jiwa-wasm/protocol_test.go` exercising `BridgeHandler.Dispatch` on `AddChordTone`, `RemoveChordTone`, `SetChordPitches`, `PutChord`, `AddVoice` (up to 4), `RemoveVoice` (voices `1..3`), Undo/Redo, and `ImportMusicXMLBytes` on `joplin-maple-leaf-rag.mxl` and `weber-concertino-clarinet.mxl`.
  - Rebuild `web/public/jiwa-core.wasm` using `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`.
  - Add delta-cache tests in `deltaCache.test.ts` confirming `ImmutableDeltaScoreCache.applyDelta` applies chord events, 4-voice measures, and `TieSpanDTO.tiePitch` updates identically to full snapshots.
  - Add cache-buster test in `wasmClient.test.ts` confirming non-empty `?v=<sha256>` query parameter generation (`F-11N2`).
  - Extend `gate2Parity.test.ts` (`F-11C`) with: (a) a `*Chord*Command` + 4-voice + `RemoveVoice` + partial-tie + Undo/Redo replay parity script; (b) `keyboard-vocal/joplin-maple-leaf-rag.mxl` and `ensemble/weber-concertino-clarinet.mxl` CLI-vs-WASM byte parity asserting `0` `WarnChordTruncated` and `0` `WarnExtraVoiceDropped`.
- **oracle:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && cd web && npx vitest run src/core-client/
  ```
- **done_when:**
  - `go test -race -count=1 ./cmd/jiwa-wasm/...` passes with 0 failures.
  - `gzip -9 web/public/jiwa-core.wasm` is strictly `< 2,621,440` bytes (`2.5 MB`).
  - `src/core-client/` tests pass 100%, including byte-identical CLI-WASM parity on chord/4-voice replays, Joplin, and Weber `.mxl` imports.

---

### `WEC-3` — Implement Pure `ChordVoicePolicy`, `ChordPitchStack`, 4-Voice `CursorPosition` & Chord-Aware `Selection2D`/`ShadowRhythm`

- **deps:** `["WEC-1"]`
- **blast_radius:**
  - `web/src/editor/domain/chordVoicePolicy.ts` *(new)*
  - `web/src/editor/domain/cursor.ts`
  - `web/src/editor/domain/selection2d.ts`
  - `web/src/editor/domain/shadowRhythm.ts`
  - `web/src/editor/domain/specifications.ts`
  - `web/src/editor/domain/__tests__/valueObjects.test.ts`
  - `web/src/editor/domain/__tests__/chordVoicePolicy.test.ts` *(new)*
- **Implementation Notes:**
  - Create `web/src/editor/domain/chordVoicePolicy.ts` (~180 LOC, zero DOM/adapter imports) implementing:
    - `ChordPitchStack` immutable Value Object (`fromEvent`, `midiValues`, `top`, `count`, `resolveNextPitchAbove`, `resolveDiatonicIntervalAbove`, `withAppendedMidi`) using circle-of-fifths key-diatonic accidentals and MIDI `[21..108]` bounds.
    - `ChordVoicePolicy` Strategy (`buildAddChordToneByStep`, `buildAddChordToneByInterval`, `buildRemoveTopChordTone`, `buildPutChordCommand`, `buildSetChordPitchesCommand`, `buildAddVoiceCommand`, `buildRemoveActiveVoiceCommand`, `buildChordTieCommands`, `reconcileCursorAfterVoiceMutation`).
  - Add `CanAddVoiceSpec`, `CanRemoveVoiceSpec`, and `CanPopChordToneSpec` to `specifications.ts`.
  - Update `cursor.ts`: widen every `0 | 1` to `VoiceSlot`; fix `flattenEvents` (`vSlotIdx === 1 ? 1 : 0` -> exact `0..3` slot); update `toggleVoiceSlot` to modulo `measure.voices.length`; add `switchToVoiceSlot(score, targetSlot)`; update `findTiedContinuationIds` so a `KindChord` counts as a tied continuation only when every pitch has an incoming matching-MIDI tie.
  - Update `selection2d.ts`: widen `voiceSlot` to `VoiceSlot`; accept `"note" | "chord"` in `buildTransposeBatch` and `buildDeleteBatch` (keep `resolveVocalSliceInfo` strictly `"note"`).
  - Update `shadowRhythm.ts`: accept `"note" | "chord"` for Soprano reference events.
  - Do NOT edit `web/src/editor/domain/ports.ts`.
  - Add thorough unit tests in `chordVoicePolicy.test.ts` and `valueObjects.test.ts` covering 4-voice cycling, partial-tie continuations, key-diatonic interval stacking (sharp & flat keys), chord top-tone pop, chord transpose/delete batches, and all 3 new `Specification<T>` predicates.
- **oracle:**
  ```bash
  cd web && npm run typecheck && npx vitest run src/editor/domain/__tests__/chordVoicePolicy.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **done_when:**
  - All three Vitest suites pass with zero failures.
  - `domainPurity.test.ts` confirms zero forbidden browser/DOM/adapter imports and every file in `web/src/editor/domain/*.ts` is `<= 500` LOC.
  - `valueObjects.test.ts` confirms `ports.ts` stays untouched at `15` interfaces with `<= 4` methods each.

---

### `WEC-4` — Wire `KeyIntentPolicy`, `EditorSession` & Adapter Views (`Micro-HUD`, `Cmd+K`, `Shortcuts`, `EditorShell`)

- **deps:** `["WEC-3"]`
- **blast_radius:**
  - `web/src/editor/domain/actions.ts`
  - `web/src/editor/domain/effects.ts`
  - `web/src/editor/domain/keyIntentPolicy.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `web/src/editor/adapters/cursorMicroHudView.ts`
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **Implementation Notes:**
  - In `actions.ts` & `effects.ts`: add `chordInputMode: boolean` to `EditorSnapshot`, add `ToggleSameStaffChordMode`, `AddChordInterval`, `RemoveTopChordTone`, `AddVoice`, `RemoveActiveVoice`, `SwitchVoiceSlot` to `EditorAction`, and widen dispatch `origin` to support `"chord-entry"` and `"voice"`.
  - In `keyIntentPolicy.ts`: bind `Q` -> `ToggleSameStaffChordMode`, `Shift+Digit2..8` (via `ev.code` `/^Digit([2-8])$/` first, shift-symbol fallback second) -> `AddChordInterval`, `Shift+Backspace`/`Shift+Delete` (`!mod`) -> `RemoveTopChordTone`, `Shift+V` -> `AddVoice`, `V` -> `CycleVoiceSlot`. Keep `Alt+*` globally rejected, `Shift+A..G` banned in Arrange, and `A–G` / `X` untouched.
  - In `editorSession.ts` (MUST stay `<= 500` LOC): handle all 6 new actions via `ChordVoicePolicy`, anchor cursor during `"chord-entry"`, audition chord via `AuditionChord`, handle `ToggleTie` and `SetAccidental` on chords (exercising `SetChordPitches`), clear `chordInputMode` on `Esc`/`Q`/`ArrowRight`/posture switch, and reconcile cursor voice slots on `DispatchSucceeded`.
  - In `cursorMicroHudView.ts`: show `V2/4` when `voices.length > 1`, `Chord Entry (Q)` when `chordInputMode` is true, and `Select (chord · N)` when a chord is selected.
  - In `commandPaletteView.ts` & `shortcutModalView.ts`: add `Remove Active Voice (V2–V4)`, `Switch to Voice 1..4`, `Toggle Chord Mode (Same-Staff)`, `Add Chord Tone: +3rd/+5th/+Octave`, `Remove Top Chord Tone`, and `Add Voice to Staff (up to 4)`; update shortcut legend. Do NOT modify `chromeHeaderView.ts`.
  - In `editorShell.ts`: forward `"chord-entry"` and `"voice"` dispatch origins cleanly to `DispatchSucceeded`.
  - Add unit & integration tests across `keyIntentPolicy.test.ts`, `editorSession.test.ts`, `chromeViews.test.ts`, and `editorShell.test.ts` proving `F-12A`–`F-12N4`.
- **oracle:**
  ```bash
  cd web && npm run typecheck && npx vitest run src/editor/ && grep -rnE 'AddChordTone|RemoveChordTone|SetChordPitches|PutChord' src/editor/ --exclude-dir=__tests__
  ```
- **done_when:**
  - `npm run typecheck` and 100% of `src/editor/` Vitest suites (including `domainPurity.test.ts`, `keyIntentPolicy.test.ts`, `editorSession.test.ts`, `chromeViews.test.ts`, `editorShell.test.ts`) pass.
  - `editorSession.ts` is `<= 500` LOC, `ports.ts` and `chromeHeaderView.ts` have `0` lines changed, and non-test `web/src/editor/` references typed `*Chord*Command` names cleanly (`F-12N4`).

---

### `WEC-5` — Author Offline Playwright E2E Suite (`ac22-chords-and-multivoice.spec.ts`)

- **deps:** `["WEC-2", "WEC-4"]`
- **blast_radius:**
  - `web/e2e/ac22-chords-and-multivoice.spec.ts` *(new)*
- **Implementation Notes:**
  - Author `web/e2e/ac22-chords-and-multivoice.spec.ts` using `attachOfflineGuard` (blocking external network and asserting 0 `console.error` / 0 `pageerror` per `F-13N1`):
    - **`F-13A` (Interactive same-staff chord entry & Undo):** Click Single Melody -> press `Q`, enter `C`, `Shift+Digit3`, `Shift+Digit5` -> assert `.jiwa-page svg g.chord` count `>= 1` and `>= 3` child `g.note` elements with positive `boundingBox()`; click the chord -> assert `.jiwa-selection-rect`; press `Shift+Backspace` twice reducing `3 -> 2 -> 1` note (`g.chord` becomes `0`); press `Control+Z`/`Meta+Z` -> assert `g.chord` restored; trigger Save `.jiwa.json` -> assert exported JSON contains `"kind": "chord"`.
    - **`F-13B` (Interactive 4-voice creation & removal):** Press `Shift+V` x3 -> assert 4 rendered `g.layer` elements in bar 1; press `V` cycling `V1/4`..`V4/4` in `.jiwa-micro-hud`; open `Cmd+K` and invoke `Remove Active Voice (V2–V4)` on V2 -> assert 3 `g.layer` elements; Undo -> assert 4 `g.layer` elements restored.
    - **`F-13C` (Real `.mxl` corpus upload):** Upload `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` and `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` via the real `jiwa ▾ -> Import .musicxml / .mxl…` file chooser -> assert `import-error-banner` hidden, `>= 10` `g.chord` and `>= 50` `g.note` elements with positive bboxes, and `0` `WarnChordTruncated` / `WarnExtraVoiceDropped` warnings.
- **oracle:**
  ```bash
  cd web && npx playwright test e2e/ac22-chords-and-multivoice.spec.ts
  ```
- **done_when:**
  - All tests in `e2e/ac22-chords-and-multivoice.spec.ts` (`F-13A`, `F-13B`, `F-13C`, `F-13N1`) pass in Chromium with `0` console errors, `0` page errors, and positive bounding boxes on rendered `g.chord` and `g.note` elements.

---

### `WEC-6` — Full Verification Gate (Go Race, Ontology, Typecheck, Vitest, Build, E2E & Protected-Path Audit)

- **deps:** `["WEC-5"]`
- **blast_radius:**
  - Read-only verification across repository (zero production edits expected; fix any regression surfaced inside `web-editor-chords` exclusive write scope only).
- **Implementation Notes:**
  - Run the complete Go test & purity suite, `bizwf ontology check`, WASM gzip budget check (`< 2,621,440 B`), TypeScript typecheck, full Vitest suite, Vite production build (verifying built `dist/` references `jiwa-core.wasm?v=<sha256>`), and full Playwright E2E suite (confirming zero Epic 1/2/MXL regressions).
  - Verify `git diff --name-only` touches ZERO protected or out-of-scope files (`docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `pkg/core/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/chromeHeaderView.ts`).
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && (cd web && npm run typecheck && npm test && npm run build && grep -Eq 'jiwa-core\.wasm\?v=[0-9a-f]+' dist/assets/*.js && npx playwright test) && test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum pkg/core web/src/engraver web/src/editor/domain/ports.ts web/src/editor/adapters/chromeHeaderView.ts)"
  ```
- **done_when:**
  - Every command in the compound oracle exits `0`.
  - Built `web/dist/assets/*.js` embeds a SHA-256 `?v=<sha256>` cache-buster on `jiwa-core.wasm`.
  - Zero protected or out-of-scope paths appear in `git diff --name-only`.
