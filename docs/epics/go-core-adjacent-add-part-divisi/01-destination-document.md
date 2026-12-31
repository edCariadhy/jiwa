# 01. Destination Document — `go-core-adjacent-add-part-divisi`

> **Epic:** `go-core-adjacent-add-part-divisi` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, `.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`, Vertical Epic 1)  
> **Workflow Track:** `--type fast` (single bounded pure-Go core + WASM protocol + TS wire-contract slice: 5 target files)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `arrange-studio-ergonomics-and-mcp-onboarding` (`.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`)
- **Rationale:** Unblocks `check:go-core-adjacent-add-part-and-zero-regression` (raising oracle progress from 1/8 to 2/8) and establishes the core Go command and TypeScript wire contract required by the upcoming Arrange Parts & Divisi split UI without disturbing existing UI or E2E suites.

## Target Paths

- `pkg/core/score/command_v2.go`
- `pkg/core/score/apply_structure.go`
- `pkg/core/score/divisi_test.go`
- `cmd/jiwa-wasm/protocol_test.go`
- `web/src/contracts/commands.ts`
- `docs/epics/go-core-adjacent-add-part-divisi/**`

## Verification Criteria

- `AddPartCommand` in `pkg/core/score/command_v2.go` declares optional `InsertAfterPartID NodeID` (`json:"insertAfterPartId,omitempty"`) and validates it when non-empty.
- `Score.applyAddPart` in `pkg/core/score/apply_structure.go` inserts the new part immediately after `InsertAfterPartID` when provided, returns `ErrInvalidTarget` if the referenced part ID does not exist, and preserves append-to-end behavior when omitted.
- Unit tests in `pkg/core/score/divisi_test.go` verify adjacent divisi insertion ordering, byte-exact undo/redo via session, invalid `InsertAfterPartID` rejection, and default append behavior; `cmd/jiwa-wasm/protocol_test.go` verifies JSON round-trip dispatch of `AddPart` with `insertAfterPartId`.
- `web/src/contracts/commands.ts` adds optional `insertAfterPartId?: string` to the `AddPart` command contract and `npm --prefix web run typecheck && npm --prefix web run test` passes.
- Zero `float64` in pure core packages, `go test -race -count=1 ./pkg/... ./cmd/...` passes, and `GOOS=js GOARCH=wasm go build -ldflags="-s -w" ./cmd/jiwa-wasm` builds within the 2.5 MB gzip budget.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`Score.applyAddPart` (`pkg/core/score/apply_structure.go:88`) unconditionally appends new parts to the end of `Score.Parts` (`next.Parts = append(next.Parts, p)`). When an arranger splits `Soprano` in an SATB score into divisi (`Soprano` + `Soprano 2`), `AddPartCommand` places `Soprano 2` below `Bass` at index 4 instead of immediately beneath `Soprano` at index 1. There is no way to insert a synchronized, rest-filled divisi staff adjacent to its parent vocal part without rebuilding the entire score and losing existing notes.

### Target Outcome & Measurable Exit Criteria
Deliver backward-compatible optional `InsertAfterPartID` support on `AddPartCommand` in pure Go core, verified across `pkg/core/score`, `cmd/jiwa-wasm`, and `web/src/contracts/commands.ts` — turning `check:go-core-adjacent-add-part-and-zero-regression` green alongside `check:web-typecheck-and-unit-tests` (2/8 oracle checks) with zero regressions.

- **Measurable Exit Criteria:**
  1. **Command Schema & Syntax Validation (`pkg/core/score/command_v2.go`):**
     - Add `InsertAfterPartID NodeID \`json:"insertAfterPartId,omitempty"\`` to `AddPartCommand`.
     - In `AddPartCommand.Validate()`, when `c.InsertAfterPartID != ""`, enforce canonical part-ID syntax (`c.InsertAfterPartID.Prefix() == PrefixPart && c.InsertAfterPartID.Validate() == nil`), returning `*DomainError` with code `ErrInvalidTarget` on malformed or non-part IDs (`"p_0"`, `"m_1"`, `"s_1"`, `"bad"`).
  2. **Fail-Fast Adjacent Insertion (`pkg/core/score/apply_structure.go`):**
     - In `Score.applyAddPart`, when `c.InsertAfterPartID != ""`, locate `insertIdx` in `s.Parts` *before* cloning the score or minting any IDs; return `NewDomainError(ErrInvalidTarget, fmt.Sprintf("part %s not found", c.InsertAfterPartID))` if absent.
     - Insert the newly minted `Part` at `insertPos := insertIdx + 1` using a newly allocated `[]Part` slice (zero backing-array aliasing) so head (`idx=0` -> index 1), middle, and tail (`idx=len-1` -> append) insertions all work identically.
     - When `c.InsertAfterPartID == ""`, preserve exact append-to-end behavior.
     - Existing parts' `PartID`s, notes, lyrics, spans, transpositions, and timbres remain untouched; `buildStructuralPatch(s, next)` records `StructureChanged: true` so `session.Undo()` / `session.Redo()` restore the score byte-for-byte.
  3. **Pure-Go & WASM Protocol Verification (`pkg/core/score/divisi_test.go`, `cmd/jiwa-wasm/protocol_test.go`):**
     - `pkg/core/score/divisi_test.go` tests: (a) SATB `Soprano` split places `Soprano 2` at index 1 ahead of `Alto`/`Tenor`/`Bass` while preserving existing notes/spans in all sibling parts, (b) insertion after middle (`Alto`) and tail (`Bass`) parts, (c) byte-exact JSON undo/redo via `session.Session` (verifying `NextID` and `Parts` restore identically), (d) `ErrInvalidTarget` on nonexistent (`"p_9999"`), malformed (`"p_0"`, `"bad"`), and wrong-prefix (`"m_1"`, `"s_1"`) `InsertAfterPartID`, and (e) default append behavior when `InsertAfterPartID` is omitted.
     - `cmd/jiwa-wasm/protocol_test.go` tests JSON `Dispatch` of `AddPart` with `"insertAfterPartId"` on an SATB preset, asserting `ok: true`, `fullScore.parts[1]` is the inserted divisi part, `createdEventId` matches the new `PartID`, `Undo`/`Redo` round-trip cleanly, and invalid `"insertAfterPartId"` returns `ok: false` with `ErrInvalidTarget`.
  4. **TypeScript Wire Contract (`web/src/contracts/commands.ts`):**
     - Add `readonly insertAfterPartId?: string;` to the `"AddPart"` union member in `Command`.

### Core Architectural Invariants (Non-Negotiable)
1. **Pure Stdlib Go & Zero Floats (`AGENTS.md`, `pkg/core/purity_test.go`):** Zero `float32`/`float64` in non-test `pkg/core/**`; zero external dependencies; preserve 8-domain acyclic DAG.
2. **Backward Compatibility:** `InsertAfterPartID` is strictly optional (`omitempty`); all existing `AddPart` JSON payloads, CLI replays, WASM dispatches, and golden fixtures remain valid with zero behavior change.
3. **WASM Size Budget & ISP Gate:** `jiwa-core.wasm` remains `< 2.5 MB` (2,621,440 bytes) gzipped; `web/src/editor/domain/ports.ts` remains untouched (15 `export interface` blocks).

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single bounded pure-Go core + 1-line TS wire-contract slice touching 5 files with deterministic unit, WASM protocol, and typecheck verification.
- **`dev_needed: true`**: Requires production Go changes in `command_v2.go` and `apply_structure.go`, a 1-line TS union property in `commands.ts`, and unit/protocol tests.
- **`fe_needed: false`**: Zero UI, CSS, DOM, or Playwright E2E changes; only the `Command` wire DTO in `web/src/contracts/commands.ts` is updated.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. `AddPartCommand` is a single synchronous command application with no multi-stage stateful lifecycle, status transitions, or approval gates.

### Anti-Agreement Challenges & Zero-Code Falsification Findings

A zero-code audit of `pkg/core/score/{command.go,command_v2.go,apply_structure.go,apply_helpers.go,delta.go,id.go,span.go}`, `cmd/jiwa-wasm/protocol_test.go`, `web/src/contracts/commands.ts`, `web/src/editor/domain/{actions.ts,editorSession.ts}`, and `scripts/goal-arrange-ergonomics-oracle.sh` surfaced **five concrete technical findings**:

1. **Use `NodeID` (Not Raw `string`) for `InsertAfterPartID` (`pkg/core/score/command_v2.go`, `id.go`):**
   - *Empirical finding:* All structural ID fields across `command_v2.go` (`RemovePartCommand.PartID`, `SetStaffClefCommand.StaffID`, `ApplyVoicingTransformCommand.EndMeasureID`) use `NodeID` (underlying type `string`). Using `NodeID` serializes identically to `string` in JSON (`json:"insertAfterPartId,omitempty"`), satisfies the oracle substring check (`"InsertAfterPartID" in cmd_v2`), and enables direct `c.InsertAfterPartID.Prefix() == PrefixPart && c.InsertAfterPartID.Validate() == nil` validation.
   - *Decision:* Declare `InsertAfterPartID NodeID \`json:"insertAfterPartId,omitempty"\`` and reject wrong-prefix IDs (e.g. `"m_1"`, `"s_1"`) at `Validate()` time with `ErrInvalidTarget`.

2. **Fail Fast Before Cloning or Minting IDs & Avoid Slice Aliasing (`pkg/core/score/apply_structure.go`):**
   - *Empirical finding:* `Score.applyAddPart` currently calls `cloneScoreShallow(s)` and `next.MintID(...)` immediately after timbre validation. If `InsertAfterPartID` lookup happens after cloning/minting, failed commands waste allocations; additionally, inserting into `next.Parts` via `append(next.Parts[:pos], ...)` can overwrite elements in place if capacity permits.
   - *Decision:* Resolve `insertIdx` against `s.Parts` *before* `cloneScoreShallow(s)` and allocate a fresh `make([]Part, 0, len(next.Parts)+1)` slice when inserting at `insertIdx + 1`.

3. **Zero Coupling with `Span`s, `Patch` Undo/Redo, or `BatchCommand` (`span.go`, `apply_helpers.go`):**
   - *Empirical finding:* `Span` (`pkg/core/score/span.go:65`) references `StaffID`, `StartEventID`, and `EndEventID` — never `partIdx`. `buildStructuralPatch(s, next)` (`apply_helpers.go:99`) snapshots `BeforeParts`, `AfterParts`, `BeforeNextID`, and `AfterNextID` with `StructureChanged: true`. `applyBatch` delegates to `applyWithoutReconcile` + `buildDiffPatch` -> `buildStructuralPatch`.
   - *Decision:* No changes needed in `delta.go`, `apply_helpers.go`, `span.go`, or `pkg/core/session/`. Adjacent insertion inherits byte-exact Undo/Redo and atomic `BatchCommand` support automatically.

4. **Zero Wire-Routing Changes Needed in `command.go`, `cmd/jiwa-cli`, or `cmd/jiwa-wasm/protocol.go`:**
   - *Empirical finding:* `pkg/core/score/command.go:75` registers `CmdAddPart: decodeCommand[AddPartCommand]`, which unmarshals directly into `AddPartCommand`. Both `cmd/jiwa-wasm` (`BridgeHandler.Dispatch`) and `cmd/jiwa-cli` (`replay`) decode through `UnmarshalCommand`.
   - *Decision:* Keep production Go edits strictly confined to `command_v2.go` and `apply_structure.go`.

5. **Keep `web/src/editor/domain/actions.ts` Out of This Fast-Track Slice:**
   - *Empirical finding:* `web/src/editor/domain/actions.ts:190` defines a separate `EditorAction` `"AddPart"` variant forwarded by `editorSession.ts:361`. Modifying `actions.ts` is not needed to satisfy `check:go-core-adjacent-add-part-and-zero-regression` or `web/src/contracts/commands.ts` parity.
   - *Decision:* Leave `web/src/editor/domain/actions.ts` for the downstream Arrange Left Dock (`Split Divisi`) epic so this epic stays cleanly within its 5 target files.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope:**
- `AddPartCommand.InsertAfterPartID` field and validation in `pkg/core/score/command_v2.go`.
- Adjacent part insertion and `ErrInvalidTarget` guard in `pkg/core/score/apply_structure.go`.
- Unit and session undo/redo tests in `pkg/core/score/divisi_test.go`.
- WASM bridge JSON round-trip tests in `cmd/jiwa-wasm/protocol_test.go`.
- Optional `insertAfterPartId?: string` on the `AddPart` `Command` variant in `web/src/contracts/commands.ts`.

**Explicitly Out of Scope (Deferred to Downstream `arrange-studio-ergonomics-and-mcp-onboarding` Epics):**
- `web/src/styles/{tokens.css,editor.css}` spacing/layout token system.
- `web/src/editor/domain/actions.ts` and `web/src/editor/adapters/**` (Left Arrange Studio Dock, `Split Divisi` UI, `+ Add Staff` picker, Right Tabbed Inspector, Agent Studio modal redesign).
- Playwright E2E specs (`web/e2e/arrange-ergonomics-and-mcp.spec.ts`).
- Any edits to frozen/protected paths (`scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).

---

## Acceptance & Verification

1. **Gate 1 — Pure-Go Unit, Race & Purity Gate:**
   - `go test -race -count=1 ./pkg/... ./cmd/...` passes with zero errors, including `pkg/core/purity_test.go`, `pkg/core/score/divisi_test.go`, and `cmd/jiwa-wasm/protocol_test.go`.
2. **Gate 2 — WASM Build Size Budget Gate:**
   - `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` builds cleanly with gzipped size `< 2,621,440` bytes (`2.5 MB`).
3. **Gate 3 — TypeScript Contract & Web Unit Test Gate:**
   - `npm --prefix web run typecheck && npm --prefix web run test` passes with zero errors.
4. **Gate 4 — Frozen Goal Oracle Gate:**
   - `./scripts/goal-arrange-ergonomics-oracle.sh` passes `check:go-core-adjacent-add-part-and-zero-regression` and `check:web-typecheck-and-unit-tests` (`>= 2/8` checks, `BIZWF_ORACLE_METRIC >= 25.0`) with zero diffs outside Allowed Paths.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, go-core-purity-reviewer]`

1. **`symbolic-music-ast-architect`**: Verifies `AddPartCommand.InsertAfterPartID` part-ordering semantics, span/event isolation when inserting mid-score, and byte-exact structural patch undo/redo invariants.
2. **`go-core-purity-reviewer`**: Verifies zero `float32`/`float64` in `pkg/core/**`, canonical `PrefixPart` `NodeID` validation, slice-aliasing safety, WASM `< 2.5 MB` gzip budget, and strict 5-file fast-track containment.
