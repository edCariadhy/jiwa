# 05b. Implementation Task DAG — `wasm-mcp-client` (`byo-agent-compose-ghost-diff-and-review-ports`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `wasm-mcp-client` (Wave 1B of 4 — runs in parallel with Wave 1A `agent-contracts` with zero file overlap)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/core-client/mcpTypes.ts` *(new)*, `web/src/core-client/wasmMcpClient.ts` *(new)*, `web/src/core-client/index.ts` *(modify)*, `web/src/core-client/__tests__/wasmMcpClient.test.ts` *(new)*  
> **Frozen / Forbidden Paths:** `web/src/contracts/**`, `web/src/editor/**`, `web/src/main.ts`, `web/src/core-client/{wasmClient,wasmLoader,deltaCache,types}.ts`, `web/e2e/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`WMC-01`** | Stateless MCP Wire Contracts, Constants & `RawMcpTransport` Port (`web/src/core-client/mcpTypes.ts`) | `[]` | `AC-4`, `AC-5`, `AC-12` (`FIX-AC4-03..04`, `FIX-AC5-01`) |
| **`WMC-02`** | `McpPayloadPolicy`, `McpRpcCodec`, `GlobalMcpTransport`, `WasmMcpClient` & Barrel Exports (`wasmMcpClient.ts`, `index.ts`) | `["WMC-01"]` | `AC-4`, `AC-5`, `AC-8`, `AC-12` (`FIX-AC4-01..05`, `FIX-AC5-01..02`, `FIX-AC8-03`) |
| **`WMC-03`** | Deterministic Unit, UTF-8 Boundary, Two-Tier Error & `__jiwaCore` Isolation Suite (`wasmMcpClient.test.ts`) | `["WMC-02"]` | `AC-4`, `AC-5`, `AC-8`, `AC-13` (`FIX-AC4-01..05`, `FIX-AC5-01..02`, `FIX-AC8-03`) |
| **`WMC-04`** | Wave 1B Certification Gate: Typecheck, Full Web Test Suite, Real-WASM Interop Smoke, Ontology & Scope Check | `["WMC-03"]` | `AC-4`, `AC-5`, `AC-6`, `AC-12`, `AC-13`, `AC-14` |

---

## 2. Detailed Task Specifications

### `WMC-01` — Stateless MCP Wire Contracts, Constants & `RawMcpTransport` Port (`web/src/core-client/mcpTypes.ts`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/core-client/mcpTypes.ts` *(create)*
- **Implementation Requirements:**
  - Import strictly existing types from `../contracts` (`Command`, `DomainError`, `KeySignature`, `LintDiagnostic`, `PlaybackPlan`, `ScoreDTO`, `TimeSignature`) — zero imports from `../contracts/agent` or `../editor/**`.
  - Export constants:
    - `MCP_MAX_MESSAGE_BYTES = 32 * 1024 * 1024` (`33_554_432`, matching Go `mcp.MaxMCPMessageBytes`).
    - `MCP_RPC_ERROR_CODES` (`PARSE_ERROR: -32700`, `INVALID_REQUEST: -32600`, `METHOD_NOT_FOUND: -32601`, `INVALID_PARAMS: -32602`, `INTERNAL_ERROR: -32603`).
  - Export `McpToolName = "validate_score" | "dispatch_commands" | "lint_score" | "compile_playback"`.
  - Export consumer-owned `RawMcpTransport` port (`2 <= 4` methods: `handleMcpRequest(rawJson: string): string` and optional `isAvailable?(): boolean`) and `WasmMcpClientOptions` (`{ readonly maxPayloadBytes?: number }`).
  - Export discriminated two-tier result union `McpCallResult<T> = McpSuccess<T> | McpProtocolError | McpDomainError`:
    - `McpSuccess<T>`: `{ readonly ok: true; readonly data: T }`
    - `McpProtocolError`: `{ readonly ok: false; readonly kind: "protocol"; readonly code: number; readonly message: string }`
    - `McpDomainError`: `{ readonly ok: false; readonly kind: "domain"; readonly error: DomainError; readonly rawText: string }`
  - Export exact Go `pkg/mcp/schemas.go`-matched tool DTOs and option types:
    - `McpPartSummary`, `McpValidateScoreData`
    - `McpDispatchCommandsData`
    - `McpLintScoreOptions`, `McpLintScoreData`
    - `McpCompilePlaybackOptions`
  - Keep `mcpTypes.ts` `<= 150` LOC (`<= 500` ceiling), zero `any`, zero browser globals, and zero forbidden secret tokens.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/core-client/mcpTypes.ts)" -le 500
  ```
- **`done_when`:** `web/src/core-client/mcpTypes.ts` compiles cleanly under `tsc --noEmit`, exports every required DTO/constant/port matching `05a-trd-ii.md` Section 4.2, and imports only existing symbols from `../contracts`.

---

### `WMC-02` — `McpPayloadPolicy`, `McpRpcCodec`, `GlobalMcpTransport`, `WasmMcpClient` & Barrel Exports (`web/src/core-client/wasmMcpClient.ts`, `index.ts`)
- **`deps`:** `["WMC-01"]`
- **`blast_radius`:**
  - `web/src/core-client/wasmMcpClient.ts` *(create)*
  - `web/src/core-client/index.ts` *(modify)*
- **Implementation Requirements:**
  - Implement `McpPayloadPolicy` value object in `web/src/core-client/wasmMcpClient.ts`:
    - Normalizes non-positive or non-finite `maxBytes` to `MCP_MAX_MESSAGE_BYTES` (`33_554_432`), flooring positive finite values.
    - Static factories `McpPayloadPolicy.default()` and `McpPayloadPolicy.withLimit(maxBytes)`.
    - Uses a shared module-level `TextEncoder` in `measureUtf8Bytes(raw: string): number` (never JS UTF-16 `.length`).
    - `validateFrame(raw: string): McpProtocolError | null` rejects `bytes > this.maxBytes` with `{ ok: false, kind: "protocol", code: MCP_RPC_ERROR_CODES.INVALID_REQUEST, message: ... }`.
  - Implement pure `McpRpcCodec` in `web/src/core-client/wasmMcpClient.ts` (zero `globalThis` or I/O):
    - `encodeToolCall(id: number, name: McpToolName, args: Record<string, unknown>): string` emitting compact JSON-RPC 2.0 `{ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }`.
    - `decodeToolCallResponse<T>(rawResponse: string, expectedId: number, isValidPayload?: (value: unknown) => value is T): McpCallResult<T>` enforcing:
      1. Invalid JSON / non-object / `jsonrpc !== "2.0"` -> Tier 1 `-32603`.
      2. JSON-RPC `error` object (`typeof code === "number" && typeof message === "string"`) -> Tier 1 `{ ok: false, kind: "protocol", code, message }` (allowing `id: null` or matching `id`).
      3. Non-error frame with `id !== expectedId` -> Tier 1 `-32603`.
      4. Malformed `result` (`typeof isError !== "boolean"`, missing/empty `content`, `content[0].type !== "text"`, `typeof content[0].text !== "string"`) -> Tier 1 `-32603`.
      5. `result.isError === true` -> parse `content[0].text` as `DomainError` JSON when valid (`typeof code === "string" && typeof message === "string"`), otherwise fall back cleanly to `{ code: "ErrInvalidScore", message: rawText || "MCP tool returned an error" }`; return `{ ok: false, kind: "domain", error, rawText }`.
      6. `result.isError === false` -> `JSON.parse(content[0].text)` + optional `isValidPayload` guard -> `{ ok: true, data }` (or Tier 1 `-32603` on malformed payload).
  - Implement `GlobalMcpTransport` implementing `RawMcpTransport`:
    - Lazily reads `(globalThis as Record<string, unknown>)["__jiwaMcp"]` on `isAvailable()` and `handleMcpRequest(rawJson)`.
    - Strictly NEVER reads, writes, or touches `globalThis.__jiwaCore`.
  - Implement `WasmMcpClient` lifecycle facade:
    - Constructor `(transport: RawMcpTransport = new GlobalMcpTransport(), options?: WasmMcpClientOptions)`.
    - Methods:
      - `validateScore(score: ScoreDTO): McpCallResult<McpValidateScoreData>` -> sends `{ score }` to `validate_score` and checks object payload (`typeof valid === "boolean"`).
      - `dispatchCommands(score: ScoreDTO, commands: readonly Command[], pack?: string): McpCallResult<McpDispatchCommandsData>` -> sends `{ score, commands }` (adding `pack` only when `pack !== undefined`) to `dispatch_commands`.
      - `lintScore(score: ScoreDTO, opts?: McpLintScoreOptions): McpCallResult<McpLintScoreData>` -> fails closed with `-32602` (`"pack and customJson are mutually exclusive"`) when both `opts?.pack !== undefined` and `opts?.customJson !== undefined` (`0` transport calls); otherwise sends `{ score }` plus defined option to `lint_score`.
      - `compilePlayback(score: ScoreDTO, opts?: McpCompilePlaybackOptions): McpCallResult<PlaybackPlan>` -> fails closed with `-32602` (`"revision must be a non-negative integer"`) when `opts?.revision !== undefined && (!Number.isInteger(opts.revision) || opts.revision < 0)` (`0` transport calls); otherwise sends `{ score }` plus defined options to `compile_playback`.
      - `isDisposed(): boolean` and idempotent `dispose(): void` (sets `disposed = true`, detaches `transport = null`, never touches `__jiwaCore`).
    - Enforce flat early-return guard order inside `callTool`: disposed (`-32603`) -> transport unavailable (`-32603`) -> serialize (`-32602` on throw) -> UTF-8 payload bound (`-32600`, `0` transport calls) -> transport invoke inside `try/catch` (`-32603` on throw) -> `codec.decodeToolCallResponse`.
  - Update `web/src/core-client/index.ts` to re-export `MCP_MAX_MESSAGE_BYTES`, `MCP_RPC_ERROR_CODES`, `GlobalMcpTransport`, `McpPayloadPolicy`, `McpRpcCodec`, `WasmMcpClient`, and all public types from `./mcpTypes`.
  - Keep `wasmMcpClient.ts` `<= 300` LOC (`<= 500` ceiling), every function `<= 50` LOC, nesting `<= 3`, params `<= 4`, zero `any`, zero `__jiwaCore` references.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  test "$(wc -l < web/src/core-client/wasmMcpClient.ts)" -le 500 && \
  ! grep -n "__jiwaCore" web/src/core-client/mcpTypes.ts web/src/core-client/wasmMcpClient.ts
  ```
- **`done_when`:** `tsc --noEmit` exits `0`, `wasmMcpClient.ts` is `<= 500` LOC with zero `__jiwaCore` references, and `web/src/core-client/index.ts` exports the full `WasmMcpClient` public surface without altering existing `WasmScoreCoreClient` exports.

---

### `WMC-03` — Deterministic Unit, UTF-8 Boundary, Two-Tier Error & `__jiwaCore` Isolation Suite (`web/src/core-client/__tests__/wasmMcpClient.test.ts`)
- **`deps`:** `["WMC-02"]`
- **`blast_radius`:**
  - `web/src/core-client/__tests__/wasmMcpClient.test.ts` *(create)*
- **Implementation Requirements:**
  - Cover every `wasm-mcp-client` acceptance criterion and mutant killer from `03c-test-fixtures.md`:
    1. **Typed 4-tool wire framing & exact argument keys (`FIX-AC5-01`, `FIX-AC5-02`):**
       - `validateScore(score)` sends `method: "tools/call"`, `params.name: "validate_score"`, `params.arguments: { score }`, and decodes `McpValidateScoreData`.
       - `dispatchCommands(score, commands)` omits `pack` when `undefined`; `dispatchCommands(score, commands, "none")` includes `pack: "none"` (custom-pack follow-up contract) and decodes `McpDispatchCommandsData`.
       - `lintScore(score)`, `lintScore(score, { pack: "choral" })`, and `lintScore(score, { customJson: "..." })` send only defined keys; passing BOTH `pack` and `customJson` fails closed with `{ ok: false, kind: "protocol", code: -32602 }` and `0` transport calls.
       - `compilePlayback(score)`, `compilePlayback(score, { humanize: false, revision: 3 })` send only defined keys and decode `PlaybackPlan`; negative (`-1`) or fractional (`1.5`) `revision` fails closed with `-32602` and `0` transport calls.
       - Verify strictly monotonic request IDs (`1, 2, 3, ...`) across successive calls.
    2. **Two-tier JSON-RPC 2.0 error decoding (`FIX-AC4-04`, `FIX-AC8-03`):**
       - Tier 1 protocol errors (`-32700`, `-32600` with `id: null`, `-32602`, `-32603`) decode as `{ ok: false, kind: "protocol", code, message }`.
       - Tier 2 tool domain error (`result.isError === true`) with structured `DomainError` JSON (including `ErrBarOverflow` + `overflow` details) decodes as `{ ok: false, kind: "domain", error, rawText }`.
       - Tier 2 tool domain error (`result.isError === true`) with plain-text `content[0].text` (`"bar overflow"`, `FIX-AC4-04` Input B) decodes as `{ ok: false, kind: "domain", error: { code: "ErrInvalidScore", message: "bar overflow" }, rawText: "bar overflow" }` without throwing.
       - Malformed responses (invalid JSON, `jsonrpc: "1.0"`, empty `content`, non-`"text"` content type, missing boolean `isError`, mismatched `id` on success, malformed JSON inside `content[0].text`, and synchronous throw inside transport) all fail closed as `{ ok: false, kind: "protocol", code: -32603 }` without throwing.
    3. **Pre-call UTF-8 byte-length guard & multi-byte mutant killer (`FIX-AC4-01`, `FIX-AC4-05`):**
       - Verify `MCP_MAX_MESSAGE_BYTES === 33_554_432` (`32 * 1024 * 1024`) and `McpPayloadPolicy.default().max() === 33_554_432` (and `withLimit(0)` / `withLimit(-1)` fall back safely to `33_554_432`).
       - Exact byte boundary test: with custom `maxPayloadBytes`, a serialized frame of exact `maxBytes` UTF-8 bytes succeeds (`1` transport call); a frame of `maxBytes + 1` bytes fails closed with `{ ok: false, kind: "protocol", code: -32600 }` and `0` transport calls.
       - **Multi-byte UTF-8 mutant killer (`FIX-AC4-05`):** Construct a score title containing 4-byte Unicode characters (e.g., `"🎵"`) so the serialized JSON-RPC frame satisfies `frame.length <= maxBytes` (UTF-16 code units) while `new TextEncoder().encode(frame).byteLength > maxBytes`; assert rejection with `-32600` and `0` transport calls.
    4. **Missing bridge, disposal lifecycle & strict `__jiwaCore` isolation (`FIX-AC4-03`):**
       - With `globalThis.__jiwaMcp` undefined, `new WasmMcpClient()` returns `{ ok: false, kind: "protocol", code: -32603 }` without throwing.
       - With `globalThis.__jiwaMcp` mounted AFTER `new WasmMcpClient()` construction (lazy boot order), calls succeed immediately; deleting `globalThis.__jiwaMcp` later makes subsequent calls fail closed with `-32603`.
       - Calling `client.dispose()` twice is idempotent, sets `client.isDisposed() === true`, causes subsequent calls to return `-32603` with `0` transport calls, and does NOT delete `globalThis.__jiwaMcp`.
       - Install a throwing getter trap on `globalThis.__jiwaCore` (restored in `finally` / `afterEach`) during `new WasmMcpClient()`, `validateScore`, `dispatchCommands`, `lintScore`, `compilePlayback`, and `dispose()` — proving strictly `0` accesses to `__jiwaCore` and `0` calls to `__jiwaCore.dispose()`.
    5. **Live WASM interop smoke (`GlobalMcpTransport` -> `web/public/jiwa-core.wasm`):**
       - Boot `web/public/jiwa-core.wasm` via `web/public/wasm_exec.js` (mirroring `gate2Parity.test.ts` with `clearGoRuntimeTimeouts` cleanup in `finally`), load `web/src/editor/adapters/demoAbideWithMe.json`, and invoke `validateScore`, `dispatchCommands(score, [SetTempo 112], "none")`, `lintScore(updated, { pack: "choral" })`, `lintScore(updated, { customJson })`, and `compilePlayback(updated, { humanize: false, revision: 1 })` through `new WasmMcpClient()`.
       - Assert every valid call returns `{ ok: true }` with exact Go-decoded fields (`measureCount === 8`, `tempoBpm === 112`, `changed === true`), an invalid target measure returns `{ ok: false, kind: "domain" }`, and `client.dispose()` leaves `globalThis.__jiwaCore` intact until test teardown calls `globalThis.__jiwaCore.dispose()`.
- **`oracle`:**
  ```bash
  npm --prefix web run test -- src/core-client/__tests__/wasmMcpClient.test.ts
  ```
- **`done_when`:** All unit, boundary, and live-WASM interop tests in `wasmMcpClient.test.ts` pass deterministically offline in Vitest with zero warnings, zero leaked globals or Go runtime timers, and zero skipped assertions.

---

### `WMC-04` — Wave 1B Certification Gate: Typecheck, Full Web Test Suite, Ontology, Secret Scan & Scope Check
- **`deps`:** `["WMC-03"]`
- **`blast_radius`:**
  - Read-only verification only (zero tracked source edits)
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck` and full `npm --prefix web run test` (confirming `wasmMcpClient.test.ts` live WASM interop + zero regressions in `wasmClient.test.ts`, `gate2Parity.test.ts`, `deltaCache.test.ts`, and editor tests).
  - Run `bizwf ontology check --json` and verify `status: "ok"` (`0` diagnostics).
  - Run static secret-token and network-hygiene scan over `web/src/core-client/{mcpTypes,wasmMcpClient,index}.ts` (`0` forbidden prefixes, `0` `fetch` calls, `0` `__jiwaCore` references).
  - Verify strict Wave 1B scope containment via `git diff --name-only` (only `web/src/core-client/{mcpTypes,wasmMcpClient,index}.ts`, `web/src/core-client/__tests__/wasmMcpClient.test.ts`, and `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/domains/wasm-mcp-client/**`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check --json && \
  ! grep -nE '(__jiwaCore|\bfetch\s*\()' web/src/core-client/mcpTypes.ts web/src/core-client/wasmMcpClient.ts && \
  python3 -c 'import sys; bad=("sk-"+"proj-","AIza"+"Sy","AK"+"IA"); files=["web/src/core-client/mcpTypes.ts","web/src/core-client/wasmMcpClient.ts","web/src/core-client/index.ts"]; hits=[f+":"+t for f in files for t in bad if t in open(f).read()]; sys.exit("\n".join(hits) if hits else 0)' && \
  test -z "$(git diff --name-only -- web/src/contracts web/src/editor web/src/main.ts web/src/core-client/wasmClient.ts web/src/core-client/wasmLoader.ts web/src/core-client/deltaCache.ts web/src/core-client/types.ts web/e2e pkg cmd docs/ontology.cue testdata/corpus scripts/goal-agent-mcp-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** Typecheck, full Vitest suite (including live WASM interop in `wasmMcpClient.test.ts`), `bizwf ontology check --json`, static hygiene scan, and forbidden-path zero-diff check all exit `0`.
