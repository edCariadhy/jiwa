# 06. Software Implementation — `agent-contracts` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `agent-contracts` (Wave 1A of 4)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Ready for Review (`review_status: ready_for_review`)

---

## 1. Summary

Implemented the provider-agnostic Wave 1A contract layer and consumer-owned editor port aliases strictly within the exclusive write scope:

- **`web/src/contracts/agent.ts`** (new, `442` LOC, `<= 500` ceiling):
  - Runtime constants: `AGENT_MAX_COMMANDS = 1024`, `AGENT_MAX_MCP_BYTES = 32 * 1024 * 1024`, `BYOK_PROTOCOLS`, `BYOK_STORAGE_MODES`, `BAR_REVIEW_SEVERITIES`.
  - Complete DTOs and discriminated unions matching `04a-trd-i-c4.md` §6.1 and `pkg/mcp/schemas.go`: `AgentProposal`, `AgentPromptPacket`, `AgentErrorStage`, `AgentValidationError`, `AgentValidationResult`, `GhostDiffStatus`, `AuditionTrack`, `GhostDiffEventChange`, `GhostDiffSummary`, `GhostDiffModel`, `ByokProtocol`, `ByokStorageMode`, `ByokProviderConfig`, `ByokRedactedSummary`, `ByokComposeResult`, `BarReviewSeverity`, `BarReviewItem`, `BarReviewMap`, `AgentBridgeValidateRequest`, `AgentCompilePlaybackResult`, `AgentByokComposeRequest`, `McpPartSummary`, `McpValidateScoreData`, `McpLintScoreData`, `McpDispatchCommandsData`, `McpProtocolError`, `McpDomainToolError`, `McpToolResult<T>`.
  - Segregated ports: 4-method `McpScoreBridgePort` (`ISP 4/4`) and 1-method `ContractSpecification<T>` (`ISP 1/4`).
  - Immutable behavioral Value Objects & Specifications: `AgentErrorVO`, `AgentProposalBoundsVO`, `ByokConfigPolicyVO`, `IsValidByokProtocolSpec`, `IsValidBarReviewSeveritySpec`, `IsWithinAgentBoundsSpec`.
  - Imports strictly sibling files in `web/src/contracts/` (`./commands`, `./errors`, `./lint`, `./playback`, `./score`).
- **`web/src/contracts/index.ts`** (modified, `172` LOC):
  - Re-exported all types/interfaces via `export type { ... } from "./agent"` (`isolatedModules: true` safe).
  - Re-exported all 5 runtime constants, 3 Value Objects, and 3 Specifications from `./agent`.
- **`web/src/editor/domain/ports.ts`** (modified, `190` LOC):
  - Added `export type AgentBridgePort` (`3` methods) and `export type BarReviewOverlayPort` (`4` methods) as `export type` aliases, preserving the exact `15` `export interface` ratchet and `domainPurity.test.ts` hygiene.
- **`web/src/contracts/__tests__/agentContracts.test.ts`** (new, 13 tests):
  - Written TDD Red-first (12 failed / 1 passed before implementation; 13/13 passed after implementation).
  - Covers constants, `AgentProposalBoundsVO` inclusive/fail-closed boundaries and `RangeError` guards, `AgentErrorVO` normalization/mapping/retryability, `ByokConfigPolicyVO` defaults/redaction/malformed-URL safety/immutable key clearing, `ContractSpecification<T>` predicates, `McpScoreBridgePort` structural assignability and result discrimination, static `15` `export interface` ratchet + alias method counts, and zero-secret / zero-cloud-URL audit.

---

## 2. Task Completion Matrix (`05b-tasks.md`)

| Task ID | Status | Files Touched | Oracle Evidence |
| :--- | :--- | :--- | :--- |
| **`AC-01`** | Done | `web/src/contracts/agent.ts` | `442` LOC (`<= 500`); zero forbidden imports / duplicate `Rational` |
| **`AC-02`** | Done | `web/src/contracts/index.ts` | `tsc --noEmit` exits `0` with `isolatedModules: true` |
| **`AC-03`** | Done | `web/src/editor/domain/ports.ts` | `valueObjects.test.ts` (10/10, exact `15` `export interface`) and `domainPurity.test.ts` (1/1) pass |
| **`AC-04`** | Done | `web/src/contracts/__tests__/agentContracts.test.ts` | `13/13` tests pass; imports exclusively from `../index` + `vitest`/`node:fs`/`node:path` |
| **`AC-05`** | Done | Read-only gate | `typecheck` exit `0`, Vitest `46/46` files (`366/366` tests, excluding parallel Wave 1B WIP test during execution), `bizwf ontology check --json` `status: "ok"`, secret scan OK, zero forbidden path diffs |

---

## 3. Verification Output Summary

- **TDD Red:** `npm --prefix web run test -- src/contracts/__tests__/agentContracts.test.ts` -> `12 failed | 1 passed (13)` prior to implementation.
- **Targeted Wave 1A Suite:** `npm --prefix web run test -- src/contracts/__tests__/agentContracts.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts` -> `3 passed (3)` files, `24 passed (24)` tests.
- **Full Web Unit Suite (excluding parallel Wave 1B WIP file during its Red phase):** `npm --prefix web run test -- --exclude src/core-client/__tests__/wasmMcpClient.test.ts` -> `46 passed (46)` files, `366 passed (366)` tests.
- **Typecheck:** `npm --prefix web run typecheck` -> `EXIT:0`.
- **Ontology Check:** `bizwf ontology check --json` -> `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":188,"diagnostics":null}`.
- **Secret / Cloud URL Scan:** `OK: zero forbidden secret tokens or cloud URLs` across `web/src/contracts/agent.ts`, `web/src/contracts/index.ts`, and `web/src/editor/domain/ports.ts`.
- **Line Counts:** `web/src/contracts/agent.ts` = `442` LOC, `web/src/contracts/index.ts` = `172` LOC, `web/src/editor/domain/ports.ts` = `190` LOC.
- **Scope Proof:** `git diff --name-only -- pkg cmd web/src/core-client web/e2e docs/ontology.cue scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum` -> empty (`OK: zero forbidden path diffs`).

> **Note:** Parallel Wave 1B (`wasm-mcp-client`) was actively writing `web/src/core-client/` in the same workspace; those files were left untouched.

---

## 4. Diff Scope

- Added: `web/src/contracts/agent.ts`
- Added: `web/src/contracts/__tests__/agentContracts.test.ts`
- Modified: `web/src/contracts/index.ts`
- Modified: `web/src/editor/domain/ports.ts`
- Updated: `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/domains/agent-contracts/06-software.md`
