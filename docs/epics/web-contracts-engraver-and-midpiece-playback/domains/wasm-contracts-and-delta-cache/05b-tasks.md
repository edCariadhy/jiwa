# 05b. Implementation Task DAG — `wasm-contracts-and-delta-cache` (`web-contracts-engraver-and-midpiece-playback`)

> **Epic:** `web-contracts-engraver-and-midpiece-playback` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 3 of 5)  
> **Bounded Domain:** `wasm-contracts-and-delta-cache` (Wave 1 foundation — merges onto `main` before Wave 2 domains)  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/score.ts`, `web/src/contracts/commands.ts`, `web/src/contracts/ports.ts`, `web/src/contracts/playback.ts`, `web/src/contracts/index.ts`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, `pkg/core/**`, `web/src/editor/**` (`ports.ts` locked at `15` interfaces), `web/src/engraver/**`, `web/src/playback/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`, `web/package-lock.json`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`WCD-01`** | Wire-Exact TypeScript Score, Command, Delta & Playback Contracts | `[]` | 13 `DynamicLevel` tokens, `DirectionSpanDTO`, `DirectorNoteDTO`, `4` command interfaces + `AddSpanPayload` direction variant, `ScoreDelta` flags, `TimedEvent.timbrePresetId`, barrel re-exports |
| **`WCD-02`** | `ImmutableDeltaScoreCache` `omitempty` `directorNotes` Splicing & Unit/Type Tests | `["WCD-01"]` | Pure `resolveNextDirectorNotes` in `deltaCache.ts`, full `AC-1`–`AC-3` unit + `@ts-expect-error` mutant-killer tests in `deltaCache.test.ts` |
| **`WCD-03`** | WASM Bridge Expressive Directions, Director Notes & Timbre Protocol Tests | `[]` | Round-trip Go tests in `cmd/jiwa-wasm/protocol_test.go` covering `AC-4` (4 commands, `AddSpan`, raw JSON `omitempty`, `>16`-bar `DeleteMeasure`, undo/redo, `CompilePlayback` timbre switches) |
| **`WCD-04`** | Wave 1 Certification Gate — Go/WASM Budget, Typecheck, Vitest, Vite Bundle, Ontology & Guardrails | `["WCD-01", "WCD-02", "WCD-03"]` | Full Go race tests, WASM `< 2.5 MB` gz, `typecheck`, Vitest, Vite bundle budget, `15`-interface `ports.ts` check, `bizwf ontology check`, and `check:wasm-build-contracts-and-budget` verification |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Strict 1:1 Go Wire Parity:** Verify every TypeScript field name and optionality against `pkg/core/score/{direction,director_note,command_direction,span,delta,score}.go` and `pkg/core/playback/playback.go`. In particular:
   - `SetDynamic` MUST use `startEventId` (not `eventId`) and required nullable `level: DynamicLevel | null` (never `level?:`).
   - `AddSpanPayload` (`kind: "direction"`) omits `spanId`, matching the existing `tie`/`slur`/`dynamic`/`hairpin` variants.
2. **Zero Go Production Changes:** Do NOT touch `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, or `pkg/core/**`.
3. **Zero Editor / Sibling-Domain Changes:** Do NOT touch `web/src/editor/**`, `web/src/engraver/**`, or `web/src/playback/**`. `web/src/editor/domain/ports.ts` stays at exactly `15` `export interface` declarations.
4. **Canonical `omitempty` Delta Semantics:** When `delta.directorNotesChanged === true` and `delta.directorNotes` is `undefined` or `[]`, omit the `directorNotes` own property on `nextScore` (`Object.prototype.hasOwnProperty.call(nextScore, "directorNotes") === false`). When `!delta.directorNotesChanged`, preserve `prev.directorNotes` by exact reference without mutating `prev`.
5. **Ontology & Complexity Ceilings (`coding-ontology/v1`):** Keep `web_contracts` imports at `[]` and `web_core_client` imports strictly within `["web_contracts"]` + sibling files. Keep every new helper `<= 50` LOC, `nesting <= 3`, `cognitive <= 15`, `params <= 4`, and `deltaCache.ts <= 500` LOC.

---

## 3. Detailed Task Specifications

### `WCD-01` — Wire-Exact TypeScript Score, Command, Delta & Playback Contracts (`AC-1`, `AC-2`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/score.ts` *(modify — widen `DynamicLevel`, add `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO`, update `SpanDTO` and `ScoreDTO`)*
  - `web/src/contracts/commands.ts` *(modify — add `kind: "direction"` to `AddSpanPayload`, export `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, add all 4 to `Command`)*
  - `web/src/contracts/ports.ts` *(modify — add optional `directorNotesChanged` and `directorNotes` to `ScoreDelta`)*
  - `web/src/contracts/playback.ts` *(modify — add optional `timbrePresetId` to `TimedEvent`)*
  - `web/src/contracts/index.ts` *(modify — re-export all 8 new types)*
- **Implementation Requirements:**
  - In `web/src/contracts/score.ts`:
    - Widen `DynamicLevel` to exact 13 tokens: `"ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff" | "sfz" | "sf" | "fz" | "fp" | "sfp"`.
    - Export `DirectionCategory = "technique" | "expression" | "tempo" | "rehearsal"` and `DirectionPlacement = "above" | "below"`.
    - Export `DirectionSpanDTO` (`spanId`, `kind: "direction"`, `staffId`, `startEventId`, `category`, `text`, `placement?: DirectionPlacement`) and include it in `SpanDTO`.
    - Export `DirectorNoteDTO` (`noteId`, `measureId`, `partId?: string`, `text`) and add `readonly directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDTO`.
  - In `web/src/contracts/commands.ts`:
    - Import `DirectionCategory` and `DirectionPlacement` from `./score`.
    - Add the `kind: "direction"` variant (`staffId`, `startEventId`, `category`, `text`, `placement?: DirectionPlacement` — no `spanId`) to `AddSpanPayload`.
    - Export `SetDynamic` (`type: "SetDynamic"`, `staffId: string`, `startEventId: string`, required nullable `level: DynamicLevel | null`), `UpsertDirection`, `UpsertDirectorNote`, and `RemoveDirectorNote` matching `05a-trd-ii.md` Section 4.2 verbatim, and append them to `Command`.
  - In `web/src/contracts/ports.ts`:
    - Import `DirectorNoteDTO` from `./score` and add `readonly directorNotesChanged?: boolean` and `readonly directorNotes?: readonly DirectorNoteDTO[]` to `ScoreDelta`. Leave `ScoreCorePort` untouched.
  - In `web/src/contracts/playback.ts`:
    - Add `readonly timbrePresetId?: TimbrePresetID` to `TimedEvent`. Leave `PlaybackPort` and `StemExportPort` untouched.
  - In `web/src/contracts/index.ts`:
    - Re-export `DirectionCategory`, `DirectionPlacement`, `DirectionSpanDTO`, `DirectorNoteDTO` from `./score`, and `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote` from `./commands` using `export type`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  bizwf ontology check --json
  ```
- **`done_when`:** `npm --prefix web run typecheck` exits `0` with zero errors across the entire `web/src/**` workspace (including `web/src/editor/**`, `web/src/engraver/**`, and `web/src/playback/**`), `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics), and all 6 required oracle contract tokens (`"sfz"`, `SetDynamic`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`, `DirectorNoteDTO`) plus `TimedEvent.timbrePresetId` are present.

---

### `WCD-02` — `ImmutableDeltaScoreCache` `omitempty` `directorNotes` Splicing & Unit/Type Tests (`AC-1`, `AC-2`, `AC-3`)
- **`deps`:** `["WCD-01"]`
- **`blast_radius`:**
  - `web/src/core-client/deltaCache.ts` *(modify — import `DirectorNoteDTO`, extract pure `resolveNextDirectorNotes`, splice `directorNotes` with `omitempty` own-property omission)*
  - `web/src/core-client/__tests__/deltaCache.test.ts` *(modify — add `AC-3` delta cases `3a`–`3f` + frozen-input & stale-overwrite mutant killers + `AC-1`/`AC-2` barrel & `@ts-expect-error` type-level contract tests)*
- **Implementation Requirements:**
  - In `web/src/core-client/deltaCache.ts`:
    - Import `DirectorNoteDTO` from `../contracts`.
    - Add pure helper `resolveNextDirectorNotes(prev: ScoreDTO, delta: ScoreDelta): readonly DirectorNoteDTO[] | undefined`:
      - If `delta.directorNotesChanged === true`, return `delta.directorNotes && delta.directorNotes.length > 0 ? delta.directorNotes : undefined`.
      - Otherwise return `prev.directorNotes`.
    - Inside `applyDelta(delta)`, include `...(nextDirectorNotes !== undefined ? { directorNotes: nextDirectorNotes } : {})` on `nextScore`.
  - In `web/src/core-client/__tests__/deltaCache.test.ts`:
    - Preserve all existing tests untouched.
    - Add tests covering all `AC-3` cases and mutant killers:
      - `3a` Insert from absent `prev.directorNotes` (`Object.freeze(prev)` untouched; `"directorNotes" in prev === false`; `next.directorNotes` equals `[dn1]`).
      - `3b` Update existing `[dn1]` -> `[dn1, dn2]` without mutating `Object.freeze(prev.directorNotes)`.
      - `3c` Clear via `{ directorNotesChanged: true }` (undefined `directorNotes`) -> `Object.prototype.hasOwnProperty.call(next, "directorNotes") === false` and `JSON.stringify(next)` does not contain `"directorNotes"`.
      - `3d` Clear via `{ directorNotesChanged: true, directorNotes: [] }` -> `Object.prototype.hasOwnProperty.call(next, "directorNotes") === false`.
      - `3e` Unrelated edit with notes present (`directorNotesChanged: false`, omitted, AND stale `{ directorNotesChanged: false, directorNotes: [dn2] }`) -> `next.directorNotes === prev.directorNotes` (strict reference equality).
      - `3f` Unrelated edit with notes absent -> `Object.prototype.hasOwnProperty.call(next, "directorNotes") === false`.
      - Measure-order splice (`measureOrderChanged: true`) combined with `directorNotesChanged: true` (pruned to `[]`/undefined -> key omitted) and `directorNotesChanged` omitted (preserved by reference).
    - Add `AC-1` & `AC-2` barrel re-export and compile-time `@ts-expect-error` assertions:
      - Exact cardinality `13` for `DynamicLevel`, `4` for `DirectionCategory`, `2` for `DirectionPlacement`.
      - Valid `DirectionSpanDTO` (assignable to `SpanDTO`), `DirectorNoteDTO` (part-scoped & bar-wide), `ScoreDelta`, `TimedEvent.timbrePresetId`, `AddSpanPayload` (`kind: "direction"`), and all 4 named commands (`SetDynamic` with `"sfz"` and `null`, `UpsertDirection`, `UpsertDirectorNote`, `RemoveDirectorNote`).
      - `@ts-expect-error` mutant killers: omitting `level` on `SetDynamic`, invalid `DynamicLevel` (`"rfz"`), invalid `DirectionCategory` (`"ornament"`), invalid `DirectionPlacement` (`"left"`), missing `category`/`text` on `DirectionSpanDTO` and `AddSpanPayload`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/core-client/__tests__/deltaCache.test.ts
  ```
- **`done_when`:** `typecheck` passes (proving every `@ts-expect-error` catches its targeted mutant), all existing and new `deltaCache.test.ts` cases pass, and `deltaCache.ts` remains well below `500` LOC with zero non-`web_contracts` external imports.

---

### `WCD-03` — WASM Bridge Expressive Directions, Director Notes & Timbre Protocol Tests (`AC-4`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol_test.go` *(modify — append deterministic `BridgeHandler` round-trip tests; zero edits to `protocol.go` or `main.go`)*
- **Implementation Requirements:**
  - Append dedicated test function(s) (e.g., `TestWasmProtocolExpressiveDirectionsDirectorNotesAndTimbre`) in `cmd/jiwa-wasm/protocol_test.go` exercising `NewBridgeHandler()` over the two-bar string quartet worked fixture and `>16`-bar delta mode:
    1. **`SetDynamic` lifecycle:**
       - Insert `"sfz"` on `(s_1, ev_1)` -> `ok: true`, `delta != nil`, `delta.SpansChanged == true`, `createdEventId != ""`, dynamic span persisted with `level == "sfz"`.
       - Replace in-place with `"fp"` on same `(s_1, ev_1)` -> `ok: true`, `delta.SpansChanged == true`, dynamic count unchanged (no duplicate).
       - Clear with explicit JSON `"level":null` -> `ok: true`, `delta.SpansChanged == true`, dynamic span removed.
       - Invalid level `"rfz"` -> `ok: false`, non-nil `error`, score JSON byte-identical before and after.
    2. **`UpsertDirection` & `AddSpan` (`direction`):**
       - Insert all 4 categories (`technique` `"pizz."`, `expression` `"dolce"`, `tempo` `"rit."`, `rehearsal` `"A"`, `technique` `"arco"`) via `UpsertDirection`, update one in-place by `spanId`, and insert another via `AddSpan` (`kind: "direction"`). Verify persistence, default/explicit placement, and blank-text rejection leaving score JSON byte-identical.
    3. **`UpsertDirectorNote` & `RemoveDirectorNote` (`omitempty` raw JSON):**
       - Insert bar-wide note (`partId` omitted) -> `delta.DirectorNotesChanged == true`, `createdEventId != ""`, raw score JSON contains `"directorNotes"`.
       - Update/promote same `noteId` to part-scoped (`partId`) -> single note entry preserved with updated `partId` and `text`.
       - Unrelated `SetTempo` edit -> inspect raw delta JSON via `map[string]any` and assert neither `"directorNotesChanged"` nor `"directorNotes"` key is present.
       - Remove last note via `RemoveDirectorNote` -> inspect raw delta JSON (`"directorNotesChanged": true`, `"directorNotes"` key omitted) and raw `ExportJSON()` map (`_, hasNotes := rawScore["directorNotes"]; !hasNotes`).
       - `RemoveDirectorNote` on nonexistent `noteId` -> `ok: false`, score JSON unchanged.
    4. **`>16`-bar `DeleteMeasure` note pruning:**
       - Append measures to `18` bars, attach a director note on bar 17 (`m17`), delete `m17` -> `resp.FullScore == nil && resp.Delta != nil`, `resp.Delta.MeasureOrderChanged == true`, `resp.Delta.DirectorNotesChanged == true`, note pruned, raw score JSON omits `"directorNotes"`.
    5. **Undo / Redo round-trips:**
       - Undo/Redo `SetDynamic` and `UpsertDirection` -> assert `delta.SpansChanged == true` (allowing empty `affectedMeasureIds`) and byte-identical JSON restoration.
       - Undo/Redo `UpsertDirectorNote` and `RemoveDirectorNote` -> assert `delta.DirectorNotesChanged == true` (allowing empty `affectedMeasureIds`) and byte-identical JSON restoration.
    6. **`CompilePlayback` `timbrePresetId` serialization:**
       - Bowed string quartet base + bar-2 beat-0 `pizz.` + bar-2 beat-2 `arco` -> inspect raw compiled JSON events: bar-2 beats 0–1 carry `"timbrePresetId": "pizzicato-strings"`, beat 2 omits `"timbrePresetId"`.
       - `SetPartTimbre` to `"pizzicato-strings"` base + bar-2 `arco` -> bar-2 events carry `"timbrePresetId": "bowed-strings"`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./cmd/jiwa-wasm/... -run TestWasmProtocolExpressive && \
  go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...
  ```
- **`done_when`:** All new and existing `pkg/core/...` and `cmd/jiwa-wasm/...` race tests exit `0`, with zero edits to `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, or `pkg/core/**`.

---

### `WCD-04` — Wave 1 Certification Gate — Go/WASM Budget, Typecheck, Vitest, Vite Bundle, Ontology & Guardrails (`AC-11`, `AC-12` Wave 1)
- **`deps`:** `["WCD-01", "WCD-02", "WCD-03"]`
- **`blast_radius`:** Verification-only (zero tracked file edits; certifies all Wave 1 gates before PR handoff and Wave 2 unlock).
- **Implementation Requirements:**
  - Run `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/...`.
  - Build stripped WASM (`GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm`) and assert level-9 gzipped size `<= 2,621,440` bytes (`< 2.5 MB`).
  - Run `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build`.
  - Verify Vite production bundle has `>= 4` JS chunks in `web/dist/assets/` and `web/dist/assets/index-*.js` is `<= 163,840` bytes raw and `<= 61,440` bytes gzip-9.
  - Verify `web/src/editor/domain/ports.ts` has exactly `15` `export interface` blocks and zero diff under `web/src/editor/**`.
  - Verify `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics).
  - Run `./scripts/goal-expressive-directions-oracle.sh` (non-fatal for Wave 2/Epic 4–5 checks) and confirm `check:wasm-build-contracts-and-budget` passes (no `FAIL check:wasm-build-contracts-and-budget` and `checks=6/11` alongside all 5 pre-existing checks).
  - Verify `git diff --name-only` touches strictly the 8 exclusive Wave 1 write paths (plus `docs/epics/web-contracts-engraver-and-midpiece-playback/**` if on the same branch) and zero forbidden, protected, or Wave 2 paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./cmd/jiwa-wasm/... && \
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm && \
  test "$(gzip -9 -c /tmp/jiwa-core.wasm | wc -c)" -le 2621440 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  test "$(find web/dist/assets -maxdepth 1 -name '*.js' | wc -l)" -ge 4 && \
  ENTRY_JS="$(find web/dist/assets -maxdepth 1 -name 'index-*.js' | head -n 1)" && \
  test -n "$ENTRY_JS" && \
  test "$(wc -c < "$ENTRY_JS")" -le 163840 && \
  test "$(gzip -9 -c "$ENTRY_JS" | wc -c)" -le 61440 && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- pkg/core cmd/jiwa-wasm/protocol.go cmd/jiwa-wasm/main.go web/src/editor web/src/engraver web/src/playback web/e2e docs/ontology.cue scripts .bizwf .github Makefile go.mod go.sum web/package.json web/package-lock.json testdata)" && \
  (./scripts/goal-expressive-directions-oracle.sh | tee /tmp/expressive-w1-oracle.out || true) && \
  ! grep -q 'FAIL check:wasm-build-contracts-and-budget' /tmp/expressive-w1-oracle.out && \
  grep -q 'checks=6/11' /tmp/expressive-w1-oracle.out
  ```
- **`done_when`:** Every test, build, size budget, locked-port, ontology, and path-guardrail check exits `0`, and the frozen goal oracle advances from `5/11` to `6/11` with `check:wasm-build-contracts-and-budget` passing and zero regressions on Checks 1–5.
