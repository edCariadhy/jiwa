# 05b. Implementation Task DAG — `core` (`go-core-adjacent-add-part-divisi`)

> **Epic:** `go-core-adjacent-add-part-divisi` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 1, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope (5 files):** `pkg/core/score/command_v2.go`, `pkg/core/score/apply_structure.go`, `pkg/core/score/divisi_test.go`, `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/commands.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/score/command.go`, `pkg/core/score/id.go`, `pkg/core/score/span.go`, `pkg/core/score/delta.go`, `pkg/core/score/apply_helpers.go`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/playback/**`, `pkg/core/musicxml/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, `web/src/editor/**`, `web/src/styles/**`, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`DIV-01`** | `AddPartCommand.InsertAfterPartID` Schema, Syntax Validation, Fail-Fast Adjacent Insertion & Pure-Go Unit/Session Tests | `[]` | `InsertAfterPartID NodeID` on `AddPartCommand`, `validateAddPart`/`findPartIndex` + adjacent insertion in `apply_structure.go`, ordering/undo-redo/validation tests in `divisi_test.go` |
| **`DIV-02`** | WASM Bridge JSON Protocol Round-Trip Tests for Adjacent `AddPart` | `["DIV-01"]` | `TestWasmProtocolAddPartAdjacentDivisi` in `cmd/jiwa-wasm/protocol_test.go` verifying JSON dispatch, `fullScore.parts[1]`, `createdEventId`, Undo/Redo, append fallback & `ErrInvalidTarget` |
| **`DIV-03`** | TypeScript Wire Contract Parity (`web/src/contracts/commands.ts`) | `["DIV-01"]` | Optional `readonly insertAfterPartId?: string;` on the `"AddPart"` `Command` union variant + green `web` typecheck & unit tests |
| **`DIV-04`** | Full Core/CLI/WASM Race Suite, Purity, WASM Size Budget, Web Tests, Ontology & Frozen Oracle Gate (`>= 2/8 = 25.0%`) | `["DIV-02", "DIV-03"]` | Deterministic verification of Gates 1–4 from `01-destination-document.md`, strict 5-file scope check, `<= 500` LOC check, and `./scripts/goal-arrange-ergonomics-oracle.sh` |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Floating-Point Types in `pkg/core/score`:** Never use `float32` or `float64` in any non-test `pkg/core/score/*.go` file; `pkg/core/score` remains stdlib-only with zero `"regexp"` imports (`TestStaticCorePurity`, `bizwf ontology check`, and `scripts/goal-arrange-ergonomics-oracle.sh`).
2. **File-Size & Complexity Ceilings (`coding-ontology/v1`):** `pkg/core/score/command_v2.go` is currently **497 LOC**. Do **not** push it past `500` LOC: declare `InsertAfterPartID NodeID` on `AddPartCommand` in `command_v2.go` and delegate `AddPartCommand.Validate()` to `validateAddPart(c)` in `pkg/core/score/apply_structure.go` (currently `249` LOC), keeping every non-test file in `pkg/core/score/` `<= 500` LOC, functions `<= 50` LOC, nesting `<= 3`, and flat early-return guard clauses.
3. **Fail-Fast & Zero Slice Aliasing:** Resolve `c.InsertAfterPartID` against `s.Parts` *before* `cloneScoreShallow(s)` or `next.MintID(...)` so invalid targets never waste allocations or drift `NextID`. Allocate a fresh `make([]Part, 0, len(next.Parts)+1)` slice for insertion so `s.Parts` is never mutated in place.
4. **No Redundant Wiring or UI Drift:** `pkg/core/score/command.go:75` already decodes `CmdAddPart` into `AddPartCommand` for both `cmd/jiwa-wasm` and `cmd/jiwa-cli`, and `buildStructuralPatch` already captures `BeforeParts`/`AfterParts`/`BeforeNextID`/`AfterNextID` for `session.Undo()`/`Redo()` and `BatchCommand`. Do not edit `command.go`, `apply_helpers.go`, `span.go`, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-cli/**`, `web/src/editor/domain/actions.ts`, or `web/src/editor/domain/ports.ts`.
5. **Backward Compatibility & Oracle Substring Contract:** `InsertAfterPartID` MUST be strictly optional (`json:"insertAfterPartId,omitempty"`), preserve exact append-to-end behavior when omitted, and keep the exact field identifier `InsertAfterPartID` in `pkg/core/score/command_v2.go` (checked directly by `scripts/goal-arrange-ergonomics-oracle.sh`).

---

## 3. Detailed Task Specifications

### `DIV-01` — `AddPartCommand.InsertAfterPartID` Schema, Syntax Validation, Fail-Fast Adjacent Insertion & Pure-Go Unit/Session Tests
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/score/command_v2.go` *(modify — add `InsertAfterPartID` field on `AddPartCommand`, delegate `Validate()` to `validateAddPart(c)` so file stays `<= 500` LOC)*
  - `pkg/core/score/apply_structure.go` *(modify — add `validateAddPart`, `findPartIndex`, and adjacent insertion in `Score.applyAddPart`)*
  - `pkg/core/score/divisi_test.go` *(modify — append new tests; keep all existing SSAATTBB and rehearsal-link tests intact)*
- **Implementation Requirements:**
  - In `pkg/core/score/command_v2.go`:
    - Add `InsertAfterPartID NodeID \`json:"insertAfterPartId,omitempty"\`` to `AddPartCommand`.
    - Delegate `func (c AddPartCommand) Validate() error { return validateAddPart(c) }` so `command_v2.go` stays strictly `<= 500` LOC while preserving `AddPartCommand`'s `Command` receiver methods (`CommandType`, `Validate`).
  - In `pkg/core/score/apply_structure.go`:
    - Add `validateAddPart(c AddPartCommand) error` enforcing all existing role/clef/transpose/timbre checks plus canonical part-ID syntax when `c.InsertAfterPartID != ""`:
      - If `c.InsertAfterPartID.Prefix() != PrefixPart || c.InsertAfterPartID.Validate() != nil`, return `NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid insertAfterPartId %q", c.InsertAfterPartID))`.
    - Add pure helper `findPartIndex(parts []Part, id NodeID) int` (reused in `applyAddPart` and `applyRemovePart`).
    - In `Score.applyAddPart(c AddPartCommand)`:
      1. Validate timbre reference (`s.validateCustomTimbreRef(normTimbre)`).
      2. Compute `insertPos := len(s.Parts)`. If `c.InsertAfterPartID != ""`:
         - Look up `idx := findPartIndex(s.Parts, c.InsertAfterPartID)`.
         - If `idx < 0`, return `nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, fmt.Sprintf("part %s not found", c.InsertAfterPartID))` *before* cloning or minting IDs.
         - Set `insertPos = idx + 1`.
      3. Clone `s` via `cloneScoreShallow(s)` and mint the new synchronized rest-filled `Part` (preserving all clefs, measures, voices, rests, transpose, and timbre behavior).
      4. Build `parts := make([]Part, 0, len(next.Parts)+1)` by appending `next.Parts[:insertPos]`, `p`, and `next.Parts[insertPos:]`, then assign `next.Parts = parts`.
      5. Return `next, buildStructuralPatch(s, next), allMeasureIDs(next), string(p.PartID), true, nil`.
  - In `pkg/core/score/divisi_test.go`, append pure-Go unit and session tests (keeping all existing tests untouched):
    - `TestAddPartAdjacentDivisiOrdering`:
      - Start from `score.NewPreset(score.PresetSATBChoir, score.Config{})`, add pitched notes in Soprano/Alto/Tenor/Bass and a span (e.g., slur or dynamic) on Soprano so sibling state is non-trivial.
      - Apply `AddPartCommand` with `InsertAfterPartID: s.Parts[0].PartID` (`Soprano 2`, `S2`, `RoleSoprano`, `[]string{string(score.ClefTreble)}`).
      - Assert `next.Validate() == nil`, `len(next.Parts) == 5`, exact part names `["Soprano", "Soprano 2", "Alto", "Tenor", "Bass"]`, `createdID == string(next.Parts[1].PartID)`, new part has synchronized rest-filled measures matching `MeasureMap`, all sibling notes/spans/PartIDs are preserved verbatim, and the original pre-apply `s.Parts` slice still has length `4` in order `[Soprano, Alto, Tenor, Bass]` (proving zero backing-array aliasing).
      - Verify middle insertion (`InsertAfterPartID: altoPartID` places `Alto 2` immediately after `Alto`) and tail insertion (`InsertAfterPartID: bassPartID` places `Bass 2` at the final index).
    - `TestAddPartAdjacentUndoRedoAndBatch`:
      - Use `session.New()`, dispatch `InitEnsemblePresetCommand{Preset: score.PresetSATBChoir}`, snapshot `beforeJSON` via `score.EncodeJSON(sess.Snapshot())`.
      - Dispatch adjacent `AddPartCommand` after Soprano, verify index 1 placement, snapshot `afterJSON`.
      - Call `sess.Undo()` and assert byte-exact match against `beforeJSON` (including `NextID` and `Parts`); call `sess.Redo()` and assert byte-exact match against `afterJSON`.
      - Exercise `BatchCommand` containing two adjacent `AddPartCommand`s (e.g. `Soprano 2` after Soprano and `Alto 2` after Alto) and verify atomic 1-step `Undo()` / `Redo()` restores both byte-identically.
    - `TestAddPartInsertAfterPartIDValidationAndDefaultAppend`:
      - Table-driven negative cases asserting `*score.DomainError` with `Code == score.ErrInvalidTarget` and zero score/`NextID` mutation: nonexistent `"p_9999"`, malformed `"p_0"`, `"p_"`, `"bad"`, `"P_1"`, wrong-prefix `"m_1"`, `"s_1"`, `"v_1"`, `"e_1"`.
      - Verify omitted `InsertAfterPartID: ""` appends to end (`len(next.Parts)-1`) and `score.UnmarshalCommand` decodes both payloads with and without `"insertAfterPartId"`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(AddPart|SSAATTBB|RehearsalLink)' ./pkg/core/score/...
  ```
- **`done_when`:** All tests in `pkg/core/score/divisi_test.go` (existing + new) pass with `-race`, `command_v2.go` and `apply_structure.go` both stay `<= 500` LOC with zero floats, and `command_v2.go` declares `InsertAfterPartID`.

---

### `DIV-02` — WASM Bridge JSON Protocol Round-Trip Tests for Adjacent `AddPart`
- **`deps`:** `["DIV-01"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol_test.go` *(modify — append `TestWasmProtocolAddPartAdjacentDivisi`; zero edits to `cmd/jiwa-wasm/protocol.go` or `cmd/jiwa-wasm/main.go`)*
- **Implementation Requirements:**
  - Append `TestWasmProtocolAddPartAdjacentDivisi` in `cmd/jiwa-wasm/protocol_test.go` exercising `NewBridgeHandler()`:
    1. Call `h.NewPreset("\"satb-choir\"")`; assert `ok: true` and 4 SATB parts; capture `beforeJSON := h.ExportJSON()` and `sopranoID := string(presetResp.FullScore.Parts[0].PartID)`.
    2. Dispatch `{"type":"AddPart","role":"soprano","name":"Soprano 2","shortName":"S2","clefs":["treble"],"insertAfterPartId":"` + `sopranoID` + `"}`:
       - Assert `resp.Ok == true`, `resp.FullScore != nil`, `len(resp.FullScore.Parts) == 5`, `resp.FullScore.Parts[1].Name == "Soprano 2"`, `resp.FullScore.Parts[1].ShortName == "S2"`, `string(resp.FullScore.Parts[1].PartID) == resp.CreatedEventID`, and part order is `["Soprano", "Soprano 2", "Alto", "Tenor", "Bass"]`.
    3. Capture `afterJSON := h.ExportJSON()`; call `h.Undo()` -> assert `ok: true` and `h.ExportJSON() == beforeJSON`; call `h.Redo()` -> assert `ok: true` and `h.ExportJSON() == afterJSON`.
    4. Dispatch `{"type":"AddPart","role":"piano","name":"Piano","shortName":"Pno","clefs":["treble","bass"]}` (omitting `insertAfterPartId`) -> assert `ok: true` and Piano lands at the final index `len(Parts)-1`.
    5. Capture `stableJSON := h.ExportJSON()`; dispatch invalid `"insertAfterPartId"` values (`"p_9999"`, `"m_1"`, `"bad"`) -> assert `resp.Ok == false`, `resp.Error != nil`, `resp.Error.Code == score.ErrInvalidTarget`, and `h.ExportJSON() == stableJSON`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestWasmProtocolAddPartAdjacentDivisi' ./cmd/jiwa-wasm/...
  ```
- **`done_when`:** `TestWasmProtocolAddPartAdjacentDivisi` passes with `-race` and `cmd/jiwa-wasm/protocol.go` remains untouched.

---

### `DIV-03` — TypeScript Wire Contract Parity (`web/src/contracts/commands.ts`)
- **`deps`:** `["DIV-01"]`
- **`blast_radius`:**
  - `web/src/contracts/commands.ts` *(modify — add optional `readonly insertAfterPartId?: string;` to the `"AddPart"` `Command` variant)*
- **Implementation Requirements:**
  - In `web/src/contracts/commands.ts`, add `readonly insertAfterPartId?: string;` to the `{ readonly type: "AddPart"; ... }` union member of `Command`.
  - Keep all other `Command` variants, `web/src/editor/domain/actions.ts`, `web/src/editor/domain/ports.ts` (15 `export interface` blocks), and all UI/CSS/E2E files completely untouched.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test
  ```
- **`done_when`:** `web/src/contracts/commands.ts` exposes `readonly insertAfterPartId?: string;` on `"AddPart"`, `npm --prefix web run typecheck && npm --prefix web run test` exits `0`, and zero other files under `web/` are modified.

---

### `DIV-04` — Full Core/CLI/WASM Race Suite, Purity, WASM Size Budget, Web Tests, Ontology & Frozen Oracle Gate (`>= 2/8 = 25.0%`)
- **`deps`:** `["DIV-02", "DIV-03"]`
- **`blast_radius`:** Verification-only (zero file edits; proves Gates 1–4 of `01-destination-document.md`).
- **Implementation Requirements:**
  - Run full Go race suite (`go test -race -count=1 ./pkg/... ./cmd/...`) including `pkg/core/purity_test.go`.
  - Verify every non-test Go file under `pkg/core/score/` is strictly `<= 500` LOC (`coding-ontology/v1`) and contains zero `float32`/`float64` or `"regexp"` imports.
  - Verify `jiwa-cli replay` + `validate` with `AddPart` carrying `"insertAfterPartId":"p_5"` on `satb-choir` (where Soprano is `p_5`), asserting output part order `["Soprano", "Soprano 2", "Alto", "Tenor", "Bass"]`.
  - Build WASM (`GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-adjacent.wasm ./cmd/jiwa-wasm`) and confirm gzipped size `< 2,621,440` bytes (`2.5 MB`), then clean up `/tmp/jiwa-core-adjacent.wasm`.
  - Run `npm --prefix web run typecheck && npm --prefix web run test`.
  - Run `bizwf ontology check` (`0` diagnostics).
  - Verify `git diff --name-only main` contains zero edits outside the 5 target code/test files and `docs/epics/go-core-adjacent-add-part-divisi/**`.
  - Run `./scripts/goal-arrange-ergonomics-oracle.sh` (expected exit `1` until downstream UI/E2E epics implement checks 2–4 & 6–8) and confirm `BIZWF_ORACLE_METRIC >= 25.0` (`>= 2/8` checks) with zero failures on `check:go-core-adjacent-add-part-and-zero-regression` and `check:web-typecheck-and-unit-tests`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/... ./cmd/... && \
  ! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/score/ && \
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' $(ls pkg/core/score/*.go | grep -v '_test.go$') && \
  echo '{"preset":"satb-choir","ops":[{"type":"AddPart","role":"soprano","name":"Soprano 2","shortName":"S2","clefs":["treble"],"insertAfterPartId":"p_5"}]}' | go run ./cmd/jiwa-cli replay - | tee /tmp/adjacent-replay.json | go run ./cmd/jiwa-cli validate - && \
  python3 -c 'import json; s=json.load(open("/tmp/adjacent-replay.json")); names=[p["name"] for p in s["parts"]]; assert names==["Soprano","Soprano 2","Alto","Tenor","Bass"], names' && rm -f /tmp/adjacent-replay.json && \
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-adjacent.wasm ./cmd/jiwa-wasm && \
  GZ_BYTES=$(gzip -9 -c /tmp/jiwa-core-adjacent.wasm | wc -c) && rm -f /tmp/jiwa-core-adjacent.wasm && test "$GZ_BYTES" -lt 2621440 && \
  npm --prefix web run typecheck && npm --prefix web run test && \
  bizwf ontology check && \
  test -z "$(git diff --name-only main -- docs/ontology.cue pkg/core/measure pkg/core/note pkg/core/playback pkg/core/musicxml pkg/core/session pkg/core/lint pkg/core/dsl pkg/core/purity_test.go pkg/core/score/command.go pkg/core/score/id.go pkg/core/score/span.go pkg/core/score/delta.go pkg/core/score/apply_helpers.go cmd/jiwa-cli cmd/jiwa-wasm/protocol.go cmd/jiwa-wasm/main.go web/src/editor web/src/styles web/e2e testdata/corpus scripts/goal-arrange-ergonomics-oracle.sh scripts/install-jiwa-cli.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-arrange-ergonomics-oracle.sh > /tmp/adjacent-divisi-oracle.out 2>&1 || true) && \
  cat /tmp/adjacent-divisi-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=' /tmp/adjacent-divisi-oracle.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 25.0)}' /tmp/adjacent-divisi-oracle.out && \
  ! grep -qE '^FAIL check:(go-core-adjacent-add-part-and-zero-regression|web-typecheck-and-unit-tests):' /tmp/adjacent-divisi-oracle.out && \
  rm -f /tmp/adjacent-divisi-oracle.out
  ```
- **`done_when`:** All commands in the oracle exit `0`, WASM gzipped size is `< 2,621,440` bytes, `bizwf ontology check` exits `0`, zero protected/out-of-scope files are modified, and `./scripts/goal-arrange-ergonomics-oracle.sh` reports `checks>=2/8` (`BIZWF_ORACLE_METRIC >= 25.0`) with both `check:go-core-adjacent-add-part-and-zero-regression` and `check:web-typecheck-and-unit-tests` passing.
