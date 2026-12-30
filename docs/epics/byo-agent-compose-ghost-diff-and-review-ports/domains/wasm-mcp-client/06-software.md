# 06. Software Implementation — `wasm-mcp-client`

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `wasm-mcp-client` (Wave 1B of 4 — parallel with Wave 1A `agent-contracts`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Ready for Tier 2 Tech Lead review (`WMC-01`–`WMC-04` complete; all domain oracles green)

---

## 1. Summary of Changes

Implemented the standalone, stateless JSON-RPC 2.0 WebAssembly MCP client (`WasmMcpClient`) in `web/src/core-client/` with exact UTF-8 byte-length `32 MiB` pre-call payload guarding, strict two-tier protocol vs. domain error decoding, lazy `globalThis.__jiwaMcp` resolution, and zero interaction with `globalThis.__jiwaCore` or `WasmScoreCoreClient`.

| File | Action | LOC | Purpose |
| :--- | :--- | :---: | :--- |
| [mcpTypes.ts](../../../../../../web/src/core-client/mcpTypes.ts) | created | 103 | Exports `MCP_MAX_MESSAGE_BYTES` (`33_554_432`), `MCP_RPC_ERROR_CODES`, `McpToolName`, consumer-owned `RawMcpTransport` port (`2 <= 4` methods), `WasmMcpClientOptions`, discriminated `McpCallResult<T>` (`ok: true` / `kind: "protocol"` / `kind: "domain"`), and Go `pkg/mcp/schemas.go`-matched DTOs. Imports strictly existing symbols from `../contracts`. |
| [wasmMcpClient.ts](../../../../../../web/src/core-client/wasmMcpClient.ts) | created | 321 | Implements `McpPayloadPolicy` (immutable UTF-8 `TextEncoder` guard, normalizing non-positive/non-finite limits to `32 MiB`), pure `McpRpcCodec` (compact JSON-RPC 2.0 encode, strict envelope/ID/content checks, two-tier structured `DomainError` JSON and plain-text fallback decoding), `GlobalMcpTransport` (lazy `globalThis.__jiwaMcp` lookup), and `WasmMcpClient` (4 stateless tools, pre-call `-32602` validation, monotonic request IDs, idempotent `dispose()`, total fail-closed `-32603` error capture). Zero `__jiwaCore` or `fetch(` references. |
| [index.ts](../../../../../../web/src/core-client/index.ts) | modified | 34 | Re-exports `MCP_MAX_MESSAGE_BYTES`, `MCP_RPC_ERROR_CODES`, `GlobalMcpTransport`, `McpPayloadPolicy`, `McpRpcCodec`, `WasmMcpClient`, and all public MCP types without modifying existing `WasmScoreCoreClient` exports. |
| [wasmMcpClient.test.ts](../../../../../../web/src/core-client/__tests__/wasmMcpClient.test.ts) | created | 631 | 7 deterministic Vitest tests covering 4-tool exact wire framing & custom-pack follow-up (`FIX-AC5-01`, `FIX-AC5-02`), pre-call `-32602` guards, Tier 1 protocol vs. Tier 2 structured/plain-text domain errors (`FIX-AC4-04`, `FIX-AC8-03`), malformed/throwing transport fail-closed `-32603`, exact UTF-8 byte boundary + 4-byte emoji mutant killer (`FIX-AC4-01`, `FIX-AC4-05`), missing bridge / lazy mount / idempotent disposal / throwing `__jiwaCore` getter trap (`FIX-AC4-03`), and live end-to-end interop with `web/public/jiwa-core.wasm`. |

---

## 2. Task Completion Matrix

| Task ID | Status | Key Verification |
| :--- | :---: | :--- |
| **`WMC-01`** | Done | `web/src/core-client/mcpTypes.ts` created (103 LOC `<= 500`), `tsc --noEmit` exits `0`, imports strictly existing symbols from `../contracts`. |
| **`WMC-02`** | Done | `web/src/core-client/wasmMcpClient.ts` created (321 LOC `<= 500`) and `web/src/core-client/index.ts` updated (34 LOC); zero `__jiwaCore` references; zero `fetch(` calls; every function `<= 50` LOC, nesting `<= 3`, params `<= 4`. |
| **`WMC-03`** | Done | TDD Red confirmed (7/7 failed prior to implementation), then Green: `wasmMcpClient.test.ts` passed **7/7** including live `jiwa-core.wasm` interop (88ms) with clean `clearGoRuntimeTimeouts` teardown. |
| **`WMC-04`** | Done | `typecheck`, full Vitest suite (**47/47 files, 373/373 tests**), `bizwf ontology check --json` (`status: "ok"`, `checked_files: 189`), static secret/network hygiene scan, and Wave 1B scope containment verified. |

---

## 3. Verification Evidence

### 3.1 Typecheck & Full Web Test Suite
```text
npm --prefix web run typecheck -> exit 0 (tsc --noEmit)

Test Files  47 passed (47)
     Tests  373 passed (373)
  Duration  8.72s
```
- `src/core-client/__tests__/wasmMcpClient.test.ts`: **7/7 passed** (99ms targeted / 139ms full suite), including end-to-end `GlobalMcpTransport` -> `web/public/jiwa-core.wasm` (`validateScore`, `dispatchCommands(..., "none")`, `lintScore` built-in & custom JSON, `compilePlayback`, domain error on missing measure, and `dispose()` leaving `__jiwaCore` intact).
- `src/core-client/__tests__/gate2Parity.test.ts`: **6/6 passed** (`raw=8084628 bytes`, `gzip-9=2138546 bytes`, cold boot `68.21ms`, 100x p95 `7.547ms`, 1000x dispatch+undo heapDelta `4.94 MB`).

### 3.2 Ontology, Hygiene & Structural Compatibility
- `bizwf ontology check --json`:
  ```json
  {"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":189,"diagnostics":null}
  ```
- Static hygiene check (`! grep -nE '(__jiwaCore|\bfetch\s*\()' web/src/core-client/mcpTypes.ts web/src/core-client/wasmMcpClient.ts`): **clean (0 matches)**.
- Secret-prefix scan (`sk-proj-`, `AIzaSy`, `AKIA`) over `mcpTypes.ts`, `wasmMcpClient.ts`, `index.ts`: **clean (0 matches)**.
- Line counts: `mcpTypes.ts` `103` LOC, `wasmMcpClient.ts` `321` LOC, `index.ts` `34` LOC (all well under the `500` LOC ceiling).
- Cross-wave read-only check: `WasmMcpClient` matches Wave 1A's `McpScoreBridgePort` (`web/src/contracts/agent.ts`) structurally verbatim (`validateScore`, `dispatchCommands`, `lintScore`, `compilePlayback`, `kind: "protocol" | "domain"`), with zero imports from `../contracts/agent` or `../editor/**`.

---

## 4. Scope Containment Note

- Wave 1B (`wasm-mcp-client`) modified strictly:
  - `web/src/core-client/mcpTypes.ts` *(new)*
  - `web/src/core-client/wasmMcpClient.ts` *(new)*
  - `web/src/core-client/index.ts` *(modified)*
  - `web/src/core-client/__tests__/wasmMcpClient.test.ts` *(new)*
  - `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/domains/wasm-mcp-client/06-software.md` *(this document)*
- Concurrent working-tree changes in `web/src/contracts/{agent.ts,index.ts,__tests__/}` and `web/src/editor/domain/ports.ts` originate from the parallel Wave 1A (`agent-contracts`) worker sharing this workspace and were left untouched. Zero edits were made by Wave 1B to `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/src/core-client/{wasmClient,wasmLoader,deltaCache,types}.ts`, `web/e2e/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
