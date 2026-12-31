# 06. Software Delivery — `core` (`go-core-adjacent-add-part-divisi`)

> **Epic:** `go-core-adjacent-add-part-divisi` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 1, `--type fast`)  
> **Bounded Domain:** `core`  
> **Task DAG:** [05b-tasks.md](05b-tasks.md) | **Destination Doc:** [01-destination-document.md](../../01-destination-document.md)  
> **Status:** Complete — ready for Tier 2 Tech Lead review

---

## 1. Summary of Changes

Implemented optional adjacent-part insertion on `AddPartCommand` across the pure-Go core, WASM bridge protocol tests, and TypeScript wire contract — strictly within the 5-file blast radius declared in `05b-tasks.md`:

| File | LOC | Change |
| :--- | :---: | :--- |
| `pkg/core/score/command_v2.go` | 479 | Added `InsertAfterPartID NodeID \`json:"insertAfterPartId,omitempty"\`` to `AddPartCommand` and delegated `AddPartCommand.Validate()` to `validateAddPart(c)` (reduced file from 497 to 479 LOC, staying below the 500-LOC ratchet). |
| `pkg/core/score/apply_structure.go` | 290 | Added `validateAddPart(c)` (enforcing `PrefixPart` and `NodeID.Validate()` when `InsertAfterPartID != ""`) and `findPartIndex(parts, id)` (reused by both `applyAddPart` and `applyRemovePart`). Updated `applyAddPart` to resolve `insertPos` against `s.Parts` *before* cloning/minting IDs (fail-fast `ErrInvalidTarget`) and to insert into a freshly allocated `make([]Part, 0, len(next.Parts)+1)` slice (zero backing-array aliasing). |
| `pkg/core/score/divisi_test.go` | 527 | Appended `TestAddPartAdjacentDivisiOrdering`, `TestAddPartAdjacentUndoRedoAndBatch`, and `TestAddPartInsertAfterPartIDValidationAndDefaultAppend` (keeping existing SSAATTBB and rehearsal-link tests intact). |
| `cmd/jiwa-wasm/protocol_test.go` | 1839 | Appended `TestWasmProtocolAddPartAdjacentDivisi` covering SATB adjacent insertion, `createdEventId`, exact `parts[1]` order, byte-identical Undo/Redo, default append fallback, and `ErrInvalidTarget` rejection without session mutation (`protocol.go` untouched). |
| `web/src/contracts/commands.ts` | 304 | Added optional `readonly insertAfterPartId?: string;` to the `"AddPart"` member of the `Command` union. |

### Non-Modified Protected & Out-of-Scope Paths

Verified clean against `main` via `git diff --name-only main -- ...`: `docs/ontology.cue`, `pkg/core/{measure,note,playback,musicxml,session,lint,dsl}/**`, `pkg/core/purity_test.go`, `pkg/core/score/{command,id,span,delta,apply_helpers}.go`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/{protocol,main}.go`, `web/src/{editor,styles}/**`, `web/e2e/**`, `testdata/corpus/**`, `scripts/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 2. TDD Verification Evidence

- **Red:** Added tests first and ran `go test -race -count=1 -run 'Test(AddPart|WasmProtocolAddPartAdjacentDivisi)' ./pkg/core/score/... ./cmd/jiwa-wasm/...`:
  - `pkg/core/score/divisi_test.go` failed compilation (`unknown field InsertAfterPartID in struct literal of type score.AddPartCommand`).
  - `cmd/jiwa-wasm/protocol_test.go` failed assertion (`part order got=[Soprano Alto Tenor Bass Soprano 2], want=[Soprano Soprano 2 Alto Tenor Bass]`).
- **Green:** Implemented minimal changes in `command_v2.go`, `apply_structure.go`, and `web/src/contracts/commands.ts`, then verified all targeted and full-suite gates.

### Task & Gate Oracles

| Task / Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **`DIV-01`** | `go test -race -count=1 -v -run 'Test(AddPart|SSAATTBB|RehearsalLink)' ./pkg/core/score/...` | **PASS** (all existing + 3 new tests / 9 invalid-ID subtests) |
| **`DIV-02`** | `go test -race -count=1 -v -run 'TestWasmProtocolAddPartAdjacentDivisi' ./cmd/jiwa-wasm/...` | **PASS** |
| **`DIV-03`** | `npm --prefix web run typecheck && npm --prefix web run test` | **PASS** (`tsc --noEmit` 0 errors; Vitest **52/52 files, 409/409 tests**) |
| **`DIV-04` Go Race** | `go test -race -count=1 ./pkg/... ./cmd/...` | **PASS** (all 12 packages including `pkg/core` purity test, `pkg/mcp`, `cmd/jiwa-cli`, `cmd/jiwa-wasm`) |
| **`DIV-04` Purity & LOC** | Zero `"regexp"` imports & zero `float32`/`float64` in `pkg/core/score/*.go`; all non-test files `<= 500` LOC | **PASS** (`command_v2.go`=479, `apply_structure.go`=290) |
| **`DIV-04` CLI Replay** | `go run ./cmd/jiwa-cli replay - \| go run ./cmd/jiwa-cli validate -` with `op: "dispatch"` + `insertAfterPartId: "p_5"` | **PASS** (`{"ok":true}`, order `['Soprano', 'Soprano 2', 'Alto', 'Tenor', 'Bass']`) |
| **`DIV-04` WASM Budget** | `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-adjacent.wasm ./cmd/jiwa-wasm` | **PASS** (`2,126,020` bytes gzipped `< 2,621,440` bytes / 2.5 MB) |
| **`DIV-04` Ontology** | `bizwf ontology check` | **PASS** (`199` files checked, `0` diagnostics) |
| **`DIV-04` Frozen Oracle** | `./scripts/goal-arrange-ergonomics-oracle.sh` | **PASS** (`BIZWF_ORACLE_METRIC=25.0`, `checks=2/8`; `check:go-core-adjacent-add-part-and-zero-regression` & `check:web-typecheck-and-unit-tests` passed; remaining 6 failures belong to downstream UI/E2E epics) |

### Note on `05b-tasks.md` CLI Snippet

`cmd/jiwa-cli replay` expects each entry in `ops` to follow the `replayOp` envelope (`{"op":"dispatch","command":{...}}`). The `DIV-04` check in `05b-tasks.md` omitted the `"op":"dispatch"` wrapper; verification ran against the actual `replayOp` contract and passed with `{"ok":true}`.

---

## 3. Non-Blocking Notes for Follow-Up Epics

- `pkg/core/score/apply_structure.go:applyRemovePart` still uses `append(next.Parts[:idx], next.Parts[idx+1:]...)`; left untouched to preserve minimal diff scope, worth hardening to allocate a fresh slice if touched in a future epic.
- `web/src/editor/domain/actions.ts` remains unchanged per `05b-tasks.md` and should gain `insertAfterPartId?: string` in the downstream Arrange Left Dock (`Split Divisi`) epic.
