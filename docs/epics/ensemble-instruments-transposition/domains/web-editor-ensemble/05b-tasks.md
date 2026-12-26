# 05b. Implementation Task DAG — `web-editor-ensemble` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Domain:** `web-editor-ensemble` (Wave 3 — executes after Wave 1 `score-core` & `engraver-mei-playback` and Wave 2 `musicxml-playback`)  
> **Exclusive Write Scope:** `web/src/contracts/commands.ts`, `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/editor/**` (excl. `rehearsalState.ts` & `ports.ts`), `web/src/main.ts`, `web/e2e/**`  
> **Must Never Touch:** `pkg/core/**`, `cmd/jiwa-cli/**`, `web/src/contracts/{score,playback,interop,index}.ts`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/{ports,rehearsalState,keyIntentPolicy}.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `WE1 -> WE2`, `WE1 -> WE3 -> WE4`, `[WE2, WE4] -> WE5 -> WE6`.

- `WE1` adds `SetPartInstrument`, `SetPartTransposition`, and optional `AddPart.transpose` to `web/src/contracts/commands.ts`, extends `cmd/jiwa-wasm/protocol_test.go`, and rebuilds `web/public/jiwa-core.wasm` strictly under the `2.5 MB` gzip-9 budget (`FIX-AC11-01`).
- `WE2` extends `web/src/core-client/__tests__/gate2Parity.test.ts` with Slice 6 Fixture #9 (chamber presets, `SetPartInstrument`, `SetPartTransposition`, `AddPart` with `transpose`, Undo/Redo, 5/6-col `JW1`, and `FullScore`/delta-cache parity) plus strengthened corpus parity assertions on `weber-concertino-clarinet.mxl`, `mozart-k155-mvt1.mxl`, and `corelli-op3no1-grave.mxl` (`FIX-AC11-02`).
- `WE3` creates pure `web/src/editor/domain/ensemblePartPolicy.ts` (`EnsemblePartPolicy`, `EnsemblePartBadgeSpec`, `TranspositionSelectModel`), updates `actions.ts`, and wires `editorSession.ts` (`<= 488` LOC `< 500` ratchet; `ports.ts`, `rehearsalState.ts`, and `keyIntentPolicy.ts` untouched) with written-key chord stacking, sounding MIDI audition, and comprehensive domain unit tests (`FIX-AC12-03`, `FIX-AC12-04`).
- `WE4` wires thin adapters and bootstrap (`web/src/main.ts`, `chromeHeaderView.ts`, `emptyPresetView.ts`, `onCanvasTokenView.ts`, `commandPaletteView.ts`, `cursorMicroHudView.ts`) preserving `"jiwa ▾"`, `"New: Single Melody"`, header `<= 6` groups, and `button.jiwa-token-chip` indices `0..5`, with Vitest adapter and shell coverage (`FIX-AC12-01`..`FIX-AC12-04`).
- `WE5` authors offline Playwright Chromium E2E `web/e2e/ac26-ensemble-instruments-transposition.spec.ts` covering `FIX-AC13-01` through `FIX-AC13-05` with real user entry points, SVG bounding-box assertions, and zero runtime errors.
- `WE6` executes the full Wave 3 and epic release verification gate (`go test -race`, `bizwf ontology check`, WASM gzip & `?v=<sha256>` cache-bust check, `0` new audio assets, `npm run typecheck && npm test && npm run build`, Playwright E2E regression suite, protected-path diff audit, `./scripts/goal-corpus-oracle.sh` reaching **`16/16`, `8/8`, `100.0`**, and live GitHub Pages `./scripts/goal-verify.sh` verification, `FIX-AC14-01`, `FIX-AC14-02`).

---

### `WE1` — Add Ensemble Command Contracts, WASM Bridge Tests & Rebuild `jiwa-core.wasm` (`FIX-AC11-01`)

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
  - `web/src/contracts/commands.ts` imports `PartTranspositionDTO` from `./score`, adds optional `transpose?: PartTranspositionDTO` on `AddPart`, and adds `SetPartInstrument` (`partId`, `role`, optional `name`, `shortName`) and `SetPartTransposition` (`partId`, `transpose: PartTranspositionDTO | null`) matching `pkg/core/score/command_ensemble.go` 1:1.
  - `web/src/contracts/{score,playback,interop,index}.ts` remain untouched.
  - `cmd/jiwa-wasm/protocol_test.go` verifies `NewPreset("string-quartet")`, `NewPreset("clarinet-piano")`, `BridgeHandler.Dispatch` for `SetPartInstrument` (1-staff melody -> 2-staff piano synthesizing bass staff + `FullScore` envelope + 1-step Undo; 2-staff piano -> organ keeping 2 staves), `SetPartTransposition` (Bb -> Concert C + Undo/Redo), `AddPart` with `transpose`, and `ImportMusicXMLBytes` + `CompilePlayback` on `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl`.
  - Rebuilt `web/public/jiwa-core.wasm` compresses strictly below `2,621,440` bytes (`2.5 MB`) with `gzip -9` (`FIX-AC11-01`), and `cd web && npm run typecheck` exits `0`.

---

### `WE2` — Extend CLI-WASM Parity Across Ensemble Presets, Commands & Corpus Scores (`FIX-AC11-02`)

- **deps:** `["WE1"]`
- **blast_radius:**
  - `web/src/core-client/__tests__/gate2Parity.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/core-client/__tests__/gate2Parity.test.ts
  ```
- **done_when:**
  - `gate2Parity.test.ts` adds Slice 6 Fixture #9 replaying `PresetStringQuartet`, `PresetClarinetPiano`, `SetPartInstrument` (1-staff melody -> piano -> Undo -> Redo; piano -> organ), `SetPartTransposition` (Concert C -> Bb -> F -> `null` -> Undo -> Redo), and `AddPart` with `transpose`, asserting byte-identical CLI <-> WASM `.jiwa.json`, `PlaybackPlan` (humanized & clean), `LintDiagnostic[]`, exported MusicXML, `JW1` rehearsal hash (5-col Concert C and 6-col `tr=-1:-2:0`), and `client.getScore()` deep-equality with `JSON.parse(client.exportJson())` (`FIX-AC11-02`).
  - Test #6 corpus parity asserts exact inferred `PartRole`s, `Part.Transpose`, concert key `-3`, `0` `WarnTranspositionApplied`, and 6-family `InstrumentKind` plan validation (`ValidatedPlaybackPlan.fromDTO`) on `ensemble/weber-concertino-clarinet.mxl`, `chamber/mozart-k155-mvt1.mxl`, and `chamber/corelli-op3no1-grave.mxl`, with `pendingTimeouts() === 0` after dispose.

---

### `WE3` — Create Pure `ensemblePartPolicy.ts` & Integrate `EditorSession` (`<= 488` LOC) (`FIX-AC12-03`, `FIX-AC12-04`)

- **deps:** `["WE1"]`
- **blast_radius:**
  - `web/src/editor/domain/ensemblePartPolicy.ts`
  - `web/src/editor/domain/actions.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `web/src/editor/domain/__tests__/ensemblePartPolicy.test.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
- **oracle:**
  ```bash
  cd web && npx vitest run src/editor/domain/__tests__/
  ```
- **done_when:**
  - `web/src/editor/domain/ensemblePartPolicy.ts` (`<= 220` LOC, zero DOM/WASM/Verovio/adapter imports) exports `CANONICAL_PART_ROLES`, `PART_ROLE_LABELS`, `TRANSPOSITION_PRESETS`, `EnsemblePartAction`, `EnsemblePartBadgeSpec`, `TranspositionSelectModel`, and `EnsemblePartPolicy` (`resolveActivePart`, `buildCommand`, `resolveWrittenKeySignature`, `toSoundingMidiPitches`, `rejectionMessage`).
  - `actions.ts` adds `SetPartInstrument`, `SetPartTransposition`, and optional `AddPart.transpose` to `EditorAction`.
  - `editorSession.ts` delegates `SetPartInstrument` and `SetPartTransposition` to `EnsemblePartPolicy`, passes written key signature into `ChordVoicePolicy` chord-stacking methods, passes sounding MIDI pitches (clamped `[21..108]`) into `AuditionChord`, and stays **`<= 488` LOC** (`<= 500` ratchet, `FIX-AC12-04`).
  - `ports.ts` (`15` interfaces, `<= 4` methods), `rehearsalState.ts` (Wave 1 owner), and `keyIntentPolicy.ts` (zero new single-key shortcuts) remain completely untouched.
  - `ensemblePartPolicy.test.ts`, `editorSession.test.ts`, `keyIntentPolicy.test.ts`, and `domainPurity.test.ts` pass with `0` failures, proving exact written-key lattice math (Concert C, Bb, F, Eb, A, Octave Down, chromatic-only fallback, `[-7..+7]` wrapping), sounding audition clamping `[21..108]`, zero-normalization to `null`, empty Concert C `EnsemblePartBadgeSpec`, and dynamic custom `<select>` model round-trip.

---

### `WE4` — Wire Presets, On-Canvas Part `<select>` Controls, `Cmd+K` & Micro-HUD Badge (`FIX-AC12-01`..`FIX-AC12-04`)

- **deps:** `["WE3"]`
- **blast_radius:**
  - `web/src/main.ts`
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/emptyPresetView.ts`
  - `web/src/editor/adapters/onCanvasTokenView.ts`
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/cursorMicroHudView.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **oracle:**
  ```bash
  cd web && npm run typecheck && npx vitest run src/editor/
  ```
- **done_when:**
  - `web/src/main.ts` accepts `?preset=string-quartet` and `?preset=clarinet-piano` in `parseConfig()`.
  - `ChromeHeaderView` appends `"New: String Quartet"` and `"New: Clarinet + Piano"` strictly *after* `"New: Single Melody"` inside `"jiwa ▾"`, without renaming `"jiwa ▾"` or `"New: Single Melody"` and keeping `<= 6` `.jiwa-header-control` groups (`<= 40px`, `FIX-AC12-01`, `FIX-AC12-04`).
  - `EmptyPresetView` appends `"New: String Quartet"` and `"New: Clarinet + Piano"` strictly *after* `"Single Melody"` without renaming existing buttons (`FIX-AC12-01`).
  - `OnCanvasTokenView` appends `data-testid="part-instrument-select"` (`aria-label="Active Part Instrument"`, all 12 roles) and `data-testid="part-transposition-select"` (`aria-label="Active Part Transposition"`, 6 canonical presets + dynamic `Custom (...)` option) as `<select class="jiwa-token-chip">` strictly *after* `clefSelect`, leaving `button.jiwa-token-chip` indices `0..5` untouched and calling `focusCanvas()` on change (`FIX-AC12-02`).
  - `CommandPaletteView` exposes `"New: String Quartet"`, `"New: Clarinet + Piano"`, all 12 `"Set Part Instrument: ..."` actions, and all 6 `"Transpose Part: ..."` actions.
  - `CursorMicroHudView` displays `in Bb (-2)` (via `EnsemblePartBadgeSpec`) strictly when transposed, keeping Concert C text byte-identical (`FIX-AC12-03`).
  - `editorShell.ts` remains untouched; `chromeViews.test.ts` and `editorShell.test.ts` pass with `0` failures.

---

### `WE5` — Author Offline Playwright E2E `ac26-ensemble-instruments-transposition.spec.ts` (`FIX-AC13-01`..`FIX-AC13-05`)

- **deps:** `["WE2", "WE4"]`
- **blast_radius:**
  - `web/e2e/ac26-ensemble-instruments-transposition.spec.ts`
- **oracle:**
  ```bash
  cd web && npx playwright test e2e/ac26-ensemble-instruments-transposition.spec.ts
  ```
- **done_when:**
  - `FIX-AC13-01`: Creating String Quartet (4 staves) and Clarinet + Piano (3 staves) via Empty Picker, `"jiwa ▾"` dropdown, and `?preset=` renders accurate positive-bbox SVG staves and matching exported `.jiwa.json` roles and transposition.
  - `FIX-AC13-02`: Switching `part-instrument-select` and `part-transposition-select` on Single Melody updates rendered SVG `g.keySig` (positive bbox), displays `in Bb (-2)` in `.jiwa-micro-hud` (hidden on Concert C), restores canvas focus for immediate keyboard note entry, and unwinds/redoes cleanly via `Control+z` / `Control+Shift+z`.
  - `FIX-AC13-03`: Invoking `"Set Part Instrument: Clarinet"` and `"Transpose Part: Bb (-2)"` via `Control+k` followed by chord entry produces written-key notes rendered as positive-bbox `g.note` elements.
  - `FIX-AC13-04`: Uploading `testdata/corpus/ensemble/weber-concertino-clarinet.mxl` and `testdata/corpus/chamber/mozart-k155-mvt1.mxl` via real `"jiwa ▾" -> import-musicxml-btn` renders `>= 20` positive-bbox `g.note` elements, reflects preserved instrument/transposition metadata with zero `WarnTranspositionApplied`, and plays/stops cleanly with `0` console/page errors.
  - `FIX-AC13-05`: Asserts `.jiwa-header .jiwa-header-control` count `<= 6`, header height `<= 40px`, `.jiwa-token-bar button.jiwa-token-chip` indices `0..5` intact, and `guard.assertZeroErrors()`.

---

### `WE6` — Full Build, Cache-Busted WASM, Protected-Path Audit, `100.0` Corpus Oracle & Live Verify (`FIX-AC14-01`, `FIX-AC14-02`)

- **deps:** `["WE5"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check && test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && (cd web && npm run typecheck && npm test && npm run build && npx playwright test e2e/ac26-ensemble-instruments-transposition.spec.ts e2e/ac25-repeats-and-voltas.spec.ts e2e/ac21-mxl-import.spec.ts e2e/ac02-v1-compat-presets.spec.ts e2e/ac02-happy-birthday.spec.ts e2e/ac16-flexible-meter-300bars.spec.ts) && ./scripts/goal-corpus-oracle.sh
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check` exit `0` with `0` diagnostics.
  - `gzip -9 -c web/public/jiwa-core.wasm | wc -c < 2621440`, built `web/dist/assets/*.js` references `jiwa-core.wasm?v=<sha256>` matching the SHA-256 prefix of `web/public/jiwa-core.wasm` (`FIX-AC11-01`), and `git status` shows `0` new `.mp3`/`.wav` files under `web/public/`.
  - `cd web && npm run typecheck && npm test && npm run build` exits `0` with zero skipped tests and zero regressions.
  - Playwright `ac26-ensemble-instruments-transposition.spec.ts` and all regression E2E specs pass offline with `0` console/page errors.
  - `./scripts/goal-corpus-oracle.sh` reports **`scores=16/16`, `pillars=8/8`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`** (`FIX-AC14-01`).
  - Protected-path diff check (`git diff --name-only main...HEAD | grep -E '^(docs/ontology\.cue|testdata/corpus/|scripts/goal-(corpus-oracle|verify)\.sh|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.(mod|sum)$)'`) returns empty (`FIX-AC14-02`).
  - Live GitHub Pages gate `./scripts/goal-verify.sh` passes with `0` console, page, or HTTP `>= 400` errors upon deployment (`FIX-AC14-02`).
