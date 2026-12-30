# 05b. Implementation Task DAG — `agent-contracts` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `agent-contracts` (Wave 1A of 4; runs in parallel with Wave 1B `wasm-mcp-client` with zero file overlap)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/contracts/agent.ts` *(new)*, `web/src/contracts/index.ts` *(modify)*, `web/src/editor/domain/ports.ts` *(modify)*, `web/src/contracts/__tests__/agentContracts.test.ts` *(new)*  
> **Frozen / Forbidden Paths:** `web/src/core-client/**`, all other `web/src/editor/**` *(including `valueObjects.test.ts` and `domainPurity.test.ts`)*, `web/e2e/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`AC-01`** | Author Provider-Agnostic Agent DTOs, Value Objects, Specs & `McpScoreBridgePort` (`web/src/contracts/agent.ts`) | `[]` | `AC-4`, `AC-5`, `AC-6`, `AC-10`, `AC-12` |
| **`AC-02`** | Re-Export Agent Contracts & Value Objects from Barrel (`web/src/contracts/index.ts`) | `["AC-01"]` | `AC-6`, `AC-10`, `AC-12` |
| **`AC-03`** | Add `AgentBridgePort` & `BarReviewOverlayPort` Type Aliases (`web/src/editor/domain/ports.ts`) | `["AC-02"]` | `AC-10`, `AC-12` (`FIX-AC12-01..03`) |
| **`AC-04`** | Author Contract Unit & Static ISP/Security Test Suite (`web/src/contracts/__tests__/agentContracts.test.ts`) | `["AC-01", "AC-02", "AC-03"]` | `AC-4`, `AC-6`, `AC-10`, `AC-12`, `AC-13` |
| **`AC-05`** | Wave 1A Certification Gate: Typecheck, Unit Suite, Ontology Check, Secret Scan & Scope Proof | `["AC-04"]` | `AC-6`, `AC-12`, `AC-13`, `AC-14` |

---

## 2. Detailed Task Specifications

### `AC-01` — Author Provider-Agnostic Agent DTOs, Value Objects, Specs & `McpScoreBridgePort` (`web/src/contracts/agent.ts`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/agent.ts` *(create)*
- **Implementation Requirements:**
  - Import strictly from sibling files inside `web/src/contracts/` (`./commands`, `./errors`, `./lint`, `./playback`, `./score`). Zero imports from `web/src/core-client/**`, `web/src/editor/**`, DOM globals, or third-party packages (`docs/ontology.cue` `web_contracts` has `allowed_imports: []`).
  - Export runtime constants:
    - `AGENT_MAX_COMMANDS = 1024`
    - `AGENT_MAX_MCP_BYTES = 32 * 1024 * 1024`
    - `BYOK_PROTOCOLS = ["openai-compatible", "gemini", "anthropic"] as const`
    - `BYOK_STORAGE_MODES = ["memory", "session", "local"] as const`
    - `BAR_REVIEW_SEVERITIES = ["info", "warning", "error"] as const`
  - Export all provider-agnostic DTOs and unions verbatim from [05a-trd-ii.md](./05a-trd-ii.md) Section 4:
    - `AgentProposal`, `AgentPromptPacket`, `AgentErrorStage`, `AgentValidationError`, `AgentValidationResult`
    - `GhostDiffStatus`, `AuditionTrack`, `GhostDiffEventChange`, `GhostDiffSummary`, `GhostDiffModel`
    - `ByokProtocol`, `ByokStorageMode`, `ByokProviderConfig`, `ByokRedactedSummary`, `ByokComposeResult`
    - `BarReviewSeverity`, `BarReviewItem`, `BarReviewMap`
    - `AgentBridgeValidateRequest`, `AgentCompilePlaybackResult`, `AgentByokComposeRequest`
    - `McpPartSummary`, `McpValidateScoreData`, `McpLintScoreData`, `McpDispatchCommandsData`, `McpProtocolError`, `McpDomainToolError`, `McpToolResult<T>`, and 4-method `McpScoreBridgePort`
    - 1-method `ContractSpecification<T>`
  - Implement behavioral Value Objects and Specifications:
    - **`AgentErrorVO`:** Private constructor with `create(stage, code, message)`, `fromDomainError(err)`, `fromProtocolError(code, message)` (mapping `-32603` to `"bridge"`, other JSON-RPC codes to `"protocol"`), `isRetryableByAssistant()`, and `toDTO()`. Normalize blank code/message safely and produce deterministic `copyableText` (`[stage:code] message`).
    - **`AgentProposalBoundsVO`:** `DEFAULT` singleton (`1024`, `32 MiB`), `of(maxCommands, maxMcpBytes)` throwing `RangeError` on non-integer or `<= 0` inputs, `isCommandCountValid(count)`, `isByteLengthValid(byteLength)`, `validateCommandCount(count)`, and `validateByteLength(byteLength)`.
    - **`ByokConfigPolicyVO`:** `empty(protocol?)` returning empty `endpointUrl`/`model`/`apiKey` and `storageMode: "memory"`, `fromConfig(config)` normalizing unsupported protocol/storage values fail-closed, static type guards `isSupportedProtocol` and `isSupportedStorageMode`, `usesVolatileMemoryOnly()`, `isReadyToSend()`, zero-secret `redactedSummary()` (parsing host safely without throwing on invalid URLs and never returning `apiKey`), and immutable `withClearedKey()`.
    - **`IsValidByokProtocolSpec`**, **`IsValidBarReviewSeveritySpec`**, and **`IsWithinAgentBoundsSpec`** implementing `ContractSpecification<T>`.
  - Keep `web/src/contracts/agent.ts` `<= 400` LOC (`<= 500` ceiling), every function/method `<= 50` LOC, nesting `<= 3`, parameters `<= 4`, zero `class Rational` declarations, zero hardcoded cloud URLs, and zero forbidden secret token prefixes.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  test "$(wc -l < web/src/contracts/agent.ts)" -le 500 && \
  ! grep -rnE '(\.\./(core-client|editor)|class\s+Rational)' web/src/contracts/agent.ts
  ```
- **`done_when`:** `web/src/contracts/agent.ts` compiles cleanly under strict TypeScript, stays `<= 500` LOC, imports only sibling contract files, and implements all required DTOs, constants, `McpScoreBridgePort`, Value Objects, and Specifications.

---

### `AC-02` — Re-Export Agent Contracts & Value Objects from Barrel (`web/src/contracts/index.ts`)
- **`deps`:** `["AC-01"]`
- **`blast_radius`:**
  - `web/src/contracts/index.ts` *(modify)*
- **Implementation Requirements:**
  - Add `export type { ... } from "./agent";` exporting every type and interface declared in `agent.ts` (preserving `isolatedModules: true` compatibility).
  - Add `export { AGENT_MAX_COMMANDS, AGENT_MAX_MCP_BYTES, BAR_REVIEW_SEVERITIES, BYOK_PROTOCOLS, BYOK_STORAGE_MODES, AgentErrorVO, AgentProposalBoundsVO, ByokConfigPolicyVO, IsValidBarReviewSeveritySpec, IsValidByokProtocolSpec, IsWithinAgentBoundsSpec } from "./agent";`.
  - Do not alter or break any existing re-export in `web/src/contracts/index.ts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck
  ```
- **`done_when`:** Every new type, constant, Value Object, and Specification from `./agent` is cleanly re-exported from `web/src/contracts/index.ts` with zero TypeScript `isolatedModules` or duplicate-export errors.

---

### `AC-03` — Add `AgentBridgePort` & `BarReviewOverlayPort` Type Aliases (`web/src/editor/domain/ports.ts`)
- **`deps`:** `["AC-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/ports.ts` *(modify)*
- **Implementation Requirements:**
  - Extend the `import type { ... } from "../../contracts";` block at the top of `web/src/editor/domain/ports.ts` to import `AgentBridgeValidateRequest`, `AgentByokComposeRequest`, `AgentCompilePlaybackResult`, `AgentValidationResult`, `BarReviewItem`, `BarReviewMap`, and `ByokComposeResult`.
  - Declare both new ports strictly as `export type` aliases (NEVER `export interface`, following `TimbreStoragePort` and `RulePackPort`) so `valueObjects.test.ts` continues to count **strictly `15`** `export interface` blocks:
    - `export type AgentBridgePort` (`3` methods: `validateReply`, `compileProposedPlayback`, `composeWithByok?`)
    - `export type BarReviewOverlayPort` (`4` methods: `getReviews`, `setReviews`, `clear`, `subscribe`)
  - Keep `web/src/editor/domain/ports.ts` strictly `<= 500` split lines and free of every `domainPurity.test.ts` banned token (including inside JSDoc comments — never mention `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, or `class Rational`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test -- src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `typecheck`, `valueObjects.test.ts` (asserting exact `15` `export interface` blocks `<= 4` methods each), and `domainPurity.test.ts` all pass with zero modifications to any test file under `web/src/editor/`.

---

### `AC-04` — Author Contract Unit & Static ISP/Security Test Suite (`web/src/contracts/__tests__/agentContracts.test.ts`)
- **`deps`:** `["AC-01", "AC-02", "AC-03"]`
- **`blast_radius`:**
  - `web/src/contracts/__tests__/agentContracts.test.ts` *(create)*
- **Implementation Requirements:**
  - Import runtime values and types exclusively from `../index` (plus `vitest`, `node:fs`, and `node:path`). NEVER import from `../../editor/**` or `../../core-client/**` so `web_contracts` retains `allowed_imports: []` in `docs/ontology.cue`.
  - Cover all Wave 1A behavioral contracts and boundary mutant killers:
    1. **Constants & `AgentProposalBoundsVO` (`FIX-AC4-01`, `FIX-AC5-03`):**
       - Verify `AGENT_MAX_COMMANDS === 1024` and `AGENT_MAX_MCP_BYTES === 32 * 1024 * 1024`.
       - Verify `1` and `1024` commands pass; `0`, `-1`, `1025`, `1.5`, `NaN` fail with `stage: "parse"`.
       - Verify `1` and `32 MiB` bytes pass; `0`, `-1`, `32 MiB + 1`, `Infinity` fail with `stage: "protocol"`.
       - Verify `AgentProposalBoundsVO.of(0, 100)` and `of(10, -5)` throw `RangeError`.
    2. **`AgentErrorVO` Factory & Retryability (`FIX-AC4-02`, `FIX-AC4-04`):**
       - Verify `create`, `fromDomainError`, and `fromProtocolError` (`-32603` -> `"bridge"`, `-32602` -> `"protocol"`).
       - Verify deterministic `copyableText`, blank fallback normalization, and `isRetryableByAssistant()` (`true` for `"parse"` / `"domain"`, `false` for `"protocol"` / `"bridge"`).
    3. **`ByokConfigPolicyVO` Defaults, Redaction & Clear Key (`FIX-AC6-01`, `FIX-AC6-03`):**
       - Verify `ByokConfigPolicyVO.empty()` defaults to empty `endpointUrl`/`model`/`apiKey`, `storageMode: "memory"`, `usesVolatileMemoryOnly() === true`, `isReadyToSend() === false`.
       - Verify `redactedSummary()` exposes `hasApiKey: true` and parsed host while containing zero characters of the supplied secret key.
       - Verify `withClearedKey()` returns a new object with `apiKey: ""`, `isReadyToSend() === false`, and original instance unchanged.
    4. **`ContractSpecification<T>` Predicates (`FIX-AC6-01`, `FIX-AC10-01`):**
       - Verify `IsValidByokProtocolSpec` accepts strictly `"openai-compatible"`, `"gemini"`, `"anthropic"` and rejects unknown/non-string values.
       - Verify `IsValidBarReviewSeveritySpec` accepts strictly `"info"`, `"warning"`, `"error"` and rejects unknown values.
       - Verify `IsWithinAgentBoundsSpec` validates combined `{ commandCount, byteLength }` candidates cleanly.
    5. **Compile-time `McpScoreBridgePort` Structural Assignability:**
       - Instantiate a minimal typed fake object satisfying `McpScoreBridgePort` (all 4 methods: `validateScore`, `dispatchCommands`, `lintScore`, `compilePlayback`) and assert its return unions discriminate `{ ok: true }`, `{ ok: false, kind: "protocol" }`, and `{ ok: false, kind: "domain" }`.
    6. **Static ISP & Zero-Secret Contract Audit (`FIX-AC6-04`, `FIX-AC12-01`):**
       - Read `src/editor/domain/ports.ts` via `node:fs` and assert:
         - Exactly `15` `export interface` blocks remain.
         - `export type AgentBridgePort` exists with `3` methods (`<= 4`).
         - `export type BarReviewOverlayPort` exists with `4` methods (`<= 4`).
       - Read `src/contracts/agent.ts` and `src/editor/domain/ports.ts` and assert zero forbidden credential prefixes (`"sk-" + "proj-"`, `"AIza" + "Sy"`, `"AK" + "IA"`) and zero hardcoded `https://` cloud URLs.
- **`oracle`:**
  ```bash
  npm --prefix web run test -- src/contracts/__tests__/agentContracts.test.ts
  ```
- **`done_when`:** All unit tests in `agentContracts.test.ts` pass with zero skipped assertions and zero cross-domain imports.

---

### `AC-05` — Wave 1A Certification Gate: Typecheck, Unit Suite, Ontology Check, Secret Scan & Scope Proof
- **`deps`:** `["AC-04"]`
- **`blast_radius`:**
  - Read-only verification only (zero source edits)
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck` (zero errors).
  - Run full web unit test suite `npm --prefix web run test` (including `agentContracts.test.ts`, `valueObjects.test.ts`, and `domainPurity.test.ts`).
  - Run `bizwf ontology check --json` and verify `status: "ok"` (`0` diagnostics).
  - Run static forbidden-secret and hardcoded-cloud-URL scan across `web/src/contracts/agent.ts`, `web/src/contracts/index.ts`, and `web/src/editor/domain/ports.ts`.
  - Verify zero edits to any forbidden/protected path or sibling domain path (`pkg/**`, `cmd/**`, `web/src/core-client/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check --json && \
  python3 -c '
import sys
bad_tokens = ("sk-" + "proj-", "AIza" + "Sy", "AK" + "IA", "https://api.", "https://generativelanguage.")
for path in ("web/src/contracts/agent.ts", "web/src/contracts/index.ts", "web/src/editor/domain/ports.ts"):
    txt = open(path, encoding="utf-8").read()
    for tok in bad_tokens:
        if tok in txt:
            print(f"FORBIDDEN TOKEN {tok!r} in {path}")
            sys.exit(1)
print("OK: zero forbidden secret tokens or cloud URLs")
' && \
  test -z "$(git diff --name-only -- pkg cmd web/src/core-client web/e2e docs/ontology.cue scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** Typecheck, full Vitest suite, `bizwf ontology check --json`, static secret/URL scan, and Charter scope proof all exit `0`.
