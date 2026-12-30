# 05a. TRD II — Domain & Essential Complexity Design (`wasm-mcp-client`)

> **Epic:** `byo-agent-compose-ghost-diff-and-review-ports` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 3 of 4)  
> **Bounded Domain:** `wasm-mcp-client` (Wave 1B of 4; executes in parallel with Wave 1A `agent-contracts` with zero file overlap)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`wasm-mcp-client`)  
> **State Diagram:** `state_diagram_needed: false` *(explicit opt-out for a stateless transport client domain: every MCP tool call is a pure stateless JSON-RPC 2.0 request/response projection over `__jiwaMcp`, and client lifecycle is a single irreversible `active -> disposed` boolean guard with a monotonic request ID counter)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_core_client` at `web/src/core-client` allows imports strictly from `["web_contracts"]`)  
> **Exclusive Write Scope:** `web/src/core-client/mcpTypes.ts` *(new)*, `web/src/core-client/wasmMcpClient.ts` *(new)*, `web/src/core-client/index.ts` *(modify)*, `web/src/core-client/__tests__/wasmMcpClient.test.ts` *(new)*  
> **Frozen / Forbidden Paths:** `web/src/contracts/**` *(Wave 1A)*, `web/src/editor/**` *(Waves 2–3)*, `web/src/main.ts` *(Wave 3)*, `web/src/core-client/{wasmClient,wasmLoader,deltaCache,types}.ts`, `web/e2e/**`, `pkg/**`, `cmd/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Epics 1 and 2 exposed the stateless pure-Go MCP router inside `jiwa-core.wasm` at `globalThis.__jiwaMcp.handleMcpRequest`, yet the TypeScript web client currently wraps only the mutable editor session (`WasmScoreCoreClient` / `__jiwaCore`). This design adds a standalone, stateless JSON-RPC 2.0 client (`WasmMcpClient`) in `web/src/core-client/` with a UTF-8 byte-length `32 MiB` pre-call guard, strict two-tier protocol vs. domain error decoding, and zero interaction with `__jiwaCore`. Keeping `wasm-mcp-client` dependent only on existing `web/src/contracts` symbols lets Wave 1B compile, test, and merge in parallel with Wave 1A (`agent-contracts`) while providing a structurally compatible bridge for Wave 3 (`BrowserAgentBridgeAdapter`).

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Session Isolation** | Zero references to `globalThis.__jiwaCore`, `WasmScoreCoreClient`, or `BrowserWasmLoader`; `dispose()` never calls `__jiwaCore.dispose()` |
| **Wave 1B Independence** | Imports strictly existing types from `../contracts` (`ScoreDTO`, `Command`, `LintDiagnostic`, `PlaybackPlan`, `DomainError`, `TimeSignature`, `KeySignature`) |
| **Pre-Call Payload Cap** | `McpPayloadPolicy` measures exact UTF-8 bytes via `TextEncoder` (`<= 33,554,432` B / `32 MiB`) before invoking WASM, preventing UTF-16 `.length` undercount |
| **Two-Tier Error Decoding** | Discriminates Tier 1 JSON-RPC protocol errors (`kind: "protocol"`) from Tier 2 tool domain errors (`kind: "domain"`, parsing JSON `DomainError` or plain-text fallback) |
| **Fail-Closed Contract** | Missing bridge, disposed client, malformed response, or synchronous transport throw return typed `-32603` results — never unhandled exceptions |
| **Ontology & ISP** | `web_core_client -> ["web_contracts"]`; `RawMcpTransport` port has `2 <= 4` methods; 4 stateless score methods match Wave 1A `McpScoreBridgePort` (`4 <= 4`) |
| **State Diagram** | `state_diagram_needed: false` (stateless JSON-RPC client + single-step idempotent `active -> disposed` guard) |

---

## 1. First-Principles Domain Invariants

Before naming `globalThis` or WebAssembly, `wasm-mcp-client` is governed by **eight irreducible domain truths** across one tiny lifecycle state machine and one pure request/response codec:

```text
Lifecycle State Space:
  State ∈ { Active(transport: RawMcpTransport, policy: McpPayloadPolicy, nextId: Nat >= 1), Disposed }

Transitions (State_t × Call -> State_{t+1} × McpCallResult<T>):
  CallTool(name, args):
    Disposed                  × (name, args)               -> (Disposed, ProtocolErr(-32603, "WasmMcpClient has been disposed"))
    Active(t, p, id)          × invalid pre-guard args     -> (Active(t, p, id), ProtocolErr(-32602, reason))
    Active(t, p, id)          × !t.isAvailable()           -> (Active(t, p, id), ProtocolErr(-32603, "MCP WASM bridge is unavailable"))
    Active(t, p, id)          × utf8Bytes(frame) > p.max() -> (Active(t, p, id), ProtocolErr(-32600, payload limit))
    Active(t, p, id)          × valid frame                -> (Active(t, p, id + 1), decode(t.handleMcpRequest(frame), id))

  Dispose():
    Active(_, _, _)           × Dispose                    -> (Disposed, ())
    Disposed                  × Dispose                    -> (Disposed, ())   [idempotent]

Response Decoding Function (RawResponse × ExpectedId -> McpCallResult<T>):
  non-JSON | non-object | jsonrpc != "2.0"                 -> ProtocolErr(-32603)
  has error { code: number, message: string }              -> ProtocolErr(error.code, error.message)
  id !== expectedId                                        -> ProtocolErr(-32603, "Mismatched JSON-RPC response id")
  malformed result | empty content | content[0].type!="text" -> ProtocolErr(-32603)
  result.isError === true (valid DomainError JSON)         -> DomainErr(parsedDomainError, rawText)
  result.isError === true (plain text fallback)            -> DomainErr({ code: "ErrInvalidScore", message: rawText }, rawText)
  result.isError === false (valid JSON payload T)          -> Success(data: T)
  result.isError === false (malformed JSON / wrong shape)  -> ProtocolErr(-32603)
```

### 1.1 Irreducible Domain Truths

1. **Strict Stateless Isolation from `__jiwaCore` (`AC-4`, `FIX-AC4-03`):**
   - `WasmMcpClient` and `GlobalMcpTransport` MUST hold **zero** references to `globalThis.__jiwaCore`, `WasmScoreCoreClient`, `BrowserWasmLoader`, or `DeltaScoreCache`.
   - `WasmMcpClient.dispose()` marks only the client instance disposed and detaches its transport reference; it MUST NEVER call `globalThis.__jiwaCore.dispose()` or delete `globalThis.__jiwaMcp` (WASM instance lifecycle remains owned solely by `WasmScoreCoreClient`).

2. **Exact UTF-8 Byte-Length Ceiling Before Transport Crossing (`AC-4`, `FIX-AC4-01`, `FIX-AC4-05`):**
   - `MCP_MAX_MESSAGE_BYTES` MUST equal `32 * 1024 * 1024` (`33_554_432`), matching Go's `mcp.MaxMCPMessageBytes`.
   - `McpPayloadPolicy` MUST measure the serialized JSON-RPC frame's **UTF-8 byte length** via `TextEncoder` (`new TextEncoder().encode(raw).byteLength`), **never** JS UTF-16 `.length`.
   - Any frame with `utf8ByteLength > policy.max()` MUST return `{ ok: false, kind: "protocol", code: -32600, message: ... }` **before** calling `transport.handleMcpRequest(...)` (`0` transport calls).

3. **Zero Unhandled Exceptions (Total Fail-Closed Semantics, `AC-4`, `FIX-AC4-03`):**
   - Every public method on `WasmMcpClient` MUST return a discriminated `McpCallResult<T>` and NEVER throw synchronous or asynchronous exceptions on missing bridge, disposed state, oversized payload, malformed JSON response, invalid tool arguments, or synchronous transport throw.
   - Missing bridge (`globalThis.__jiwaMcp` absent or `handleMcpRequest` non-function) and post-`dispose()` calls MUST return `{ ok: false, kind: "protocol", code: -32603, message: ... }` without invoking any transport.

4. **Strict Two-Tier Error Discrimination (`AC-4`, `FIX-AC4-04`):**
   - **Tier 1 (`kind: "protocol"`):** JSON-RPC 2.0 `error` frames (`-32700` Parse Error, `-32600` Invalid Request, `-32601` Method Not Found, `-32602` Invalid Params, `-32603` Internal Error), including bridge-synthesized frames carrying `"id": null`.
   - **Tier 2 (`kind: "domain"`):** JSON-RPC 2.0 `result` frames carrying `isError: true`. The decoder MUST parse `result.content[0].text` as a structured `DomainError` (`{ code, message, overflow? }`) when valid JSON with string `code` and `message`, and gracefully fall back to `{ code: "ErrInvalidScore", message: rawText || "MCP tool returned an error" }` when `rawText` is plain text (preserving `rawText` verbatim in both cases).
   - Never misclassify a plain-text `isError: true` response as a Tier 1 protocol error or throw from `JSON.parse`.

5. **Exact Go `pkg/mcp` Schema Parity (`DisallowUnknownFields`, `AC-5`, `FIX-AC5-01`, `FIX-AC5-02`):**
   - Go's `pkg/mcp/schemas.go` enforces `dec.DisallowUnknownFields()` on every tool's `arguments` object.
   - Request builders MUST emit only the exact defined keys for each tool:
     - `validate_score`: `{ score }`
     - `dispatch_commands`: `{ score, commands }` (plus `pack` only when `pack !== undefined`)
     - `lint_score`: `{ score }` (plus `pack` xor `customJson`; passing both fails closed pre-call with `-32602` `"pack and customJson are mutually exclusive"`)
     - `compile_playback`: `{ score }` (plus `humanize` only when defined, `revision` only when defined; negative or non-integer `revision` fails closed pre-call with `-32602` `"revision must be non-negative"`)
   - Response DTOs MUST match `pkg/mcp/schemas.go` JSON tags verbatim (`validateScoreOutput`, `dispatchCommandsOutput`, `lintScoreOutput`, and `playback.Plan`).

6. **Wave 1B Parallelism & Structural Compatibility (`docs/ontology.cue`):**
   - `web/src/core-client/mcpTypes.ts` and `wasmMcpClient.ts` MUST import ONLY from `../contracts` (existing symbols already on `main`: `Command`, `DomainError`, `DomainErrorCode`, `KeySignature`, `LintDiagnostic`, `PlaybackPlan`, `ScoreDTO`, `TimeSignature`) and sibling `./mcpTypes`.
   - Zero imports from `web/src/contracts/agent.ts` (parallel Wave 1A) or `web/src/editor/**` (forbidden by `docs/ontology.cue`).
   - Method signatures on `WasmMcpClient` MUST structurally satisfy Wave 1A's `McpScoreBridgePort` so Wave 3's `web/src/main.ts` wires `new WasmMcpClient()` into `BrowserAgentBridgeAdapter` with zero adapter glue changes.

7. **Zero Idle Network & Zero Secret Posture (`AC-6`, `AC-12`):**
   - Zero `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `sessionStorage`, DOM APIs, or hardcoded URLs/credential prefixes anywhere in `web/src/core-client/mcpTypes.ts` or `wasmMcpClient.ts`.

8. **Strict Charter & Wave 1B Scope Containment (`AC-14`):**
   - Tracked code changes are restricted exclusively to `web/src/core-client/mcpTypes.ts`, `web/src/core-client/wasmMcpClient.ts`, `web/src/core-client/index.ts`, and `web/src/core-client/__tests__/wasmMcpClient.test.ts` (plus `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/domains/wasm-mcp-client/**`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

`wasm-mcp-client` is a purely stateless JSON-RPC 2.0 transport client. Each call constructs one request frame, checks bounds, crosses one synchronous transport boundary, and decodes one response without retaining scores, drafts, or UI state. Its only mutable state is a monotonic positive integer request counter and a single irreversible `active -> disposed` guard, so a dedicated Excalidraw state machine diagram would be premature ceremony (`state_diagram_needed: false`).

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity lives in pure, deterministic, I/O-free domain units inside `web/src/core-client/wasmMcpClient.ts` (relying strictly on standard ECMAScript + `TextEncoder` with zero browser DOM or global access):

1. **`McpPayloadPolicy` (Value Object):**
   - Private immutable `maxBytes: number` (default `MCP_MAX_MESSAGE_BYTES = 32 * 1024 * 1024`; non-positive or non-finite values normalize safely to `MCP_MAX_MESSAGE_BYTES`, floored to integer).
   - Shared static/module `TextEncoder` instance for exact UTF-8 byte measurement (`measureUtf8Bytes(raw: string): number`).
   - Behavioral methods:
     - `max(): number`
     - `measureUtf8Bytes(raw: string): number`
     - `validateFrame(raw: string): McpProtocolError | null` — returns `null` when `bytes <= this.maxBytes`, else `{ ok: false, kind: "protocol", code: MCP_RPC_ERROR_CODES.INVALID_REQUEST, message: "MCP request payload size <bytes> exceeds <max> byte limit" }`.
   - Static factory constructors: `McpPayloadPolicy.default()` and `McpPayloadPolicy.withLimit(maxBytes: number)`.

2. **`McpRpcCodec` (Pure Protocol Codec Service):**
   - Pure JSON-RPC 2.0 encoder/decoder with zero `globalThis`, DOM, or side effects.
   - Behavioral methods:
     - `encodeToolCall(id: number, name: McpToolName, args: Record<string, unknown>): string` — builds compact `{ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }`.
     - `decodeToolCallResponse<T>(rawResponse: string, expectedId: number, isValidPayload?: (value: unknown) => value is T): McpCallResult<T>` — enforces:
       1. Non-empty string check & safe `JSON.parse` (returning `-32603` on parse failure).
       2. Plain JSON object check & `jsonrpc === "2.0"` check (`-32603` on mismatch).
       3. Tier 1 `error` branch first (`typeof err.code === "number" && typeof err.message === "string"`) -> `{ ok: false, kind: "protocol", code: err.code, message: err.message }` (accepts `id: null` or matching `id`).
       4. Response `id === expectedId` check on non-error frames (`-32603` on mismatch).
       5. `result` envelope check (`isRecord(result) && typeof result.isError === "boolean" && Array.isArray(result.content) && result.content.length > 0 && content[0].type === "text" && typeof content[0].text === "string"`).
       6. Tier 2 `result.isError === true` branch -> parses `DomainError` JSON (`typeof code === "string" && typeof message === "string"`) or wraps plain text as `{ code: "ErrInvalidScore", message: rawText || "MCP tool returned an error" }` -> `{ ok: false, kind: "domain", error, rawText }`.
       7. Success `result.isError === false` branch -> parses `content[0].text` via `JSON.parse`, runs optional `isValidPayload` structural guard, and returns `{ ok: true, data }`.

3. **`WasmMcpClient` (Stateless Bridge Facade & Lifecycle Controller):**
   - Private fields: `transport: RawMcpTransport | null`, `readonly policy: McpPayloadPolicy`, `readonly codec: McpRpcCodec`, `nextRequestId = 1`, `disposed = false`.
   - Constructor: `constructor(transport: RawMcpTransport = new GlobalMcpTransport(), options?: WasmMcpClientOptions)` (DIP injection for deterministic unit tests and configurable payload limits).
   - Behavioral methods:
     - `validateScore(score: ScoreDTO): McpCallResult<McpValidateScoreData>`
     - `dispatchCommands(score: ScoreDTO, commands: readonly Command[], pack?: string): McpCallResult<McpDispatchCommandsData>`
     - `lintScore(score: ScoreDTO, opts?: McpLintScoreOptions): McpCallResult<McpLintScoreData>`
     - `compilePlayback(score: ScoreDTO, opts?: McpCompilePlaybackOptions): McpCallResult<PlaybackPlan>`
     - `isDisposed(): boolean`
     - `dispose(): void`
   - Private execution pipeline `callTool<T>(name, args, isValidPayload)`:
     1. Flat guard: if `this.disposed || this.transport === null` -> `-32603` (`"WasmMcpClient has been disposed"`).
     2. Flat guard: if `this.transport.isAvailable && !this.transport.isAvailable()` -> `-32603` (`"MCP WASM bridge is unavailable"`).
     3. Allocate `requestId = this.nextRequestId` and serialize `frame = this.codec.encodeToolCall(requestId, name, args)` inside a `try/catch` (guarding non-serializable inputs -> `-32602`).
     4. Validate `const sizeErr = this.policy.validateFrame(frame)`; if non-null, return `sizeErr` (`-32600`, `0` transport calls).
     5. Increment `this.nextRequestId += 1`, invoke `this.transport.handleMcpRequest(frame)` inside `try/catch` (converting synchronous throws to `-32603`), and decode via `this.codec.decodeToolCallResponse<T>(rawResponse, requestId, isValidPayload)`.

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

| File | Role | Current LOC | Est. Post-Edit LOC | Ceiling |
| :--- | :--- | :---: | :---: | :---: |
| `web/src/core-client/mcpTypes.ts` | Constants, `RawMcpTransport` port (`2 <= 4` methods), `McpCallResult<T>` union, tool option & response DTOs | 0 (new) | ~115 | `<= 500` |
| `web/src/core-client/wasmMcpClient.ts` | `McpPayloadPolicy`, `McpRpcCodec`, `GlobalMcpTransport`, `WasmMcpClient` | 0 (new) | ~230 | `<= 500` |
| `web/src/core-client/index.ts` | Re-export `WasmMcpClient`, `McpPayloadPolicy`, `McpRpcCodec`, `GlobalMcpTransport`, constants & MCP types | 12 | ~38 | `<= 500` |
| `web/src/core-client/__tests__/wasmMcpClient.test.ts` | Unit & boundary tests (`FIX-AC4-01..05`, `FIX-AC5-01..02`, `FIX-AC8-03`, UTF-8 guard, `__jiwaCore` trap) | 0 (new) | ~320 | test |
| `web/src/core-client/{wasmClient,wasmLoader,deltaCache,types}.ts` | Untouched (`WasmScoreCoreClient` remains isolated) | existing | unchanged | `<= 500` |

Every function/method stays `<= 50` LOC, nesting `<= 3`, parameters `<= 4`, using flat early-return guard clauses.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser/WASM global interop is quarantined strictly inside one small adapter class (`GlobalMcpTransport`) implementing `RawMcpTransport`:

1. **Lazy Global Resolution (`GlobalMcpTransport`):**
   - Resolves `const bridge = (globalThis as Record<string, unknown>)["__jiwaMcp"]` lazily on each `isAvailable()` / `handleMcpRequest()` call (never cached at constructor time so `new WasmMcpClient()` works safely before `WasmScoreCoreClient.init()` completes WASM boot).
   - Verifies `bridge !== null && typeof bridge === "object" && typeof (bridge as RawJiwaMcpGlobal).handleMcpRequest === "function"`.
   - Never reads, writes, or deletes `globalThis.__jiwaCore`.
   - Never calls `fetch`, DOM APIs, timers, or Web Storage.
2. **External Runtime Boundary Assumptions:**
   - `cmd/jiwa-wasm/main.go` mounts `globalThis.__jiwaMcp` strictly before `globalThis.__jiwaCore` and deletes both inside `globalThis.__jiwaCore.dispose()`.
   - When `globalThis.__jiwaMcp` is absent (pre-boot or after `WasmScoreCoreClient.dispose()`), `GlobalMcpTransport.isAvailable()` returns `false` and `WasmMcpClient` fails closed with `-32603` (`kind: "protocol"`).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (`ISP <= 4`, `DIP`)

| Owner / Consumer | Interface | Methods | ISP Budget | Production Binding |
| :--- | :--- | :--- | :---: | :--- |
| `wasm-mcp-client` (`WasmMcpClient`) | `RawMcpTransport` | `handleMcpRequest(rawJson: string): string`, `isAvailable?(): boolean` | `2 / 4` | `GlobalMcpTransport` (`globalThis.__jiwaMcp`) |
| `editor-agent-ui` (Wave 3, via Wave 1A `McpScoreBridgePort`) | Structural `McpScoreBridgePort` | `validateScore`, `dispatchCommands`, `lintScore`, `compilePlayback` | `4 / 4` | `WasmMcpClient` (wired strictly in `web/src/main.ts`) |

- **DIP:** `WasmMcpClient` depends only on the abstract `RawMcpTransport` interface, never on browser globals directly.
- **ISP:** Every exported interface has `<= 4` methods.

### 4.2 Exact Public TypeScript Contract (`web/src/core-client/mcpTypes.ts`)

```ts
import type {
  Command,
  DomainError,
  KeySignature,
  LintDiagnostic,
  PlaybackPlan,
  ScoreDTO,
  TimeSignature,
} from "../contracts";

export const MCP_MAX_MESSAGE_BYTES = 32 * 1024 * 1024; // 33,554,432 bytes (matches Go mcp.MaxMCPMessageBytes)

export const MCP_RPC_ERROR_CODES = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
} as const;

export type McpToolName =
  | "validate_score"
  | "dispatch_commands"
  | "lint_score"
  | "compile_playback";

export interface RawMcpTransport {
  handleMcpRequest(rawJson: string): string;
  isAvailable?(): boolean;
}

export interface WasmMcpClientOptions {
  readonly maxPayloadBytes?: number;
}

export interface McpProtocolError {
  readonly ok: false;
  readonly kind: "protocol";
  readonly code: number;
  readonly message: string;
}

export interface McpDomainError {
  readonly ok: false;
  readonly kind: "domain";
  readonly error: DomainError;
  readonly rawText: string;
}

export interface McpSuccess<T> {
  readonly ok: true;
  readonly data: T;
}

export type McpCallResult<T> = McpSuccess<T> | McpProtocolError | McpDomainError;

export interface McpPartSummary {
  readonly partId: string;
  readonly name: string;
  readonly shortName: string;
  readonly role: string;
  readonly staffCount: number;
}

export interface McpValidateScoreData {
  readonly valid: boolean;
  readonly schemaVersion: string;
  readonly title: string;
  readonly composer: string;
  readonly partCount: number;
  readonly measureCount: number;
  readonly tempoBpm: number;
  readonly timeSignature: TimeSignature;
  readonly keySignature: KeySignature;
  readonly parts: readonly McpPartSummary[];
}

export interface McpDispatchCommandsData {
  readonly score: ScoreDTO;
  readonly changed: boolean;
  readonly appliedCount: number;
  readonly affectedMeasureIds: readonly string[];
  readonly createdEventIds: readonly string[];
  readonly diagnostics: readonly LintDiagnostic[];
}

export interface McpLintScoreOptions {
  readonly pack?: string;
  readonly customJson?: string;
}

export interface McpLintScoreData {
  readonly packId: string;
  readonly packName: string;
  readonly builtIn: boolean;
  readonly diagnosticCount: number;
  readonly diagnostics: readonly LintDiagnostic[];
}

export interface McpCompilePlaybackOptions {
  readonly humanize?: boolean;
  readonly revision?: number;
}
```

### 4.3 Exact `WasmMcpClient` Public API (`web/src/core-client/wasmMcpClient.ts`)

```ts
export class WasmMcpClient {
  public constructor(transport?: RawMcpTransport, options?: WasmMcpClientOptions);
  public validateScore(score: ScoreDTO): McpCallResult<McpValidateScoreData>;
  public dispatchCommands(
    score: ScoreDTO,
    commands: readonly Command[],
    pack?: string,
  ): McpCallResult<McpDispatchCommandsData>;
  public lintScore(score: ScoreDTO, opts?: McpLintScoreOptions): McpCallResult<McpLintScoreData>;
  public compilePlayback(score: ScoreDTO, opts?: McpCompilePlaybackOptions): McpCallResult<PlaybackPlan>;
  public isDisposed(): boolean;
  public dispose(): void;
}
```

### 4.4 Deterministic JSON-RPC 2.0 Wire Mapping

| Method | MCP Tool | Exact `params.arguments` Keys Sent | Success Payload `T` |
| :--- | :--- | :--- | :--- |
| `validateScore(score)` | `validate_score` | `{ score }` | `McpValidateScoreData` |
| `dispatchCommands(score, commands, pack?)` | `dispatch_commands` | `{ score, commands }` + optional `pack` | `McpDispatchCommandsData` |
| `lintScore(score, opts?)` | `lint_score` | `{ score }` + optional `pack` XOR `customJson` | `McpLintScoreData` |
| `compilePlayback(score, opts?)` | `compile_playback` | `{ score }` + optional `humanize`, `revision` | `PlaybackPlan` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `wasm-mcp-client` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm packages (`package.json` untouched); uses only standard TS/JS + `TextEncoder` |
| **III. Config & Secrets** | Zero credentials, API keys, endpoints, or env vars; payload cap injectable cleanly via `WasmMcpClientOptions` |
| **IV. Backing Services** | 100% offline local WASM transport (`globalThis.__jiwaMcp`) abstracted behind `RawMcpTransport` |
| **VI. Stateless Processes** | Stores zero scores, rule packs, or undo stacks; every tool call is an independent stateless JSON-RPC frame |
| **IX. Disposability** | Idempotent `dispose()` detaches local transport safely without disturbing `WasmScoreCoreClient` or `__jiwaCore` |
| **X. Dev/Prod Parity** | Injected `RawMcpTransport` tests run identically in Node/Vitest while `GlobalMcpTransport` invokes the exact browser WASM binary |
| **XI. Deterministic Agent Loop** | Strict two-tier protocol vs. domain error union (`McpCallResult<T>`) gives callers structured, copyable diagnostics with zero silent failures |

---

## 6. Domain Design Patterns & Behavioral Richness

Every domain class introduced in `wasm-mcp-client` encapsulates concrete invariant-enforcing behavior (zero anemic `0`-method domain classes; interfaces in `mcpTypes.ts` are strictly boundary wire DTOs and port contracts):

1. **Value Object (`McpPayloadPolicy`):**
   - *Pull Precondition:* Enforces the `32 MiB` UTF-8 byte-size boundary consistently before crossing the JS↔WASM boundary, defeating UTF-16 `.length` undercounting on multi-byte Unicode (`FIX-AC4-05`).
   - *Behavioral Richness:* Immutable `maxBytes` with factory constructors (`default()`, `withLimit()`), `max()`, `measureUtf8Bytes(raw)`, and `validateFrame(raw)` returning a canonical `-32600` `McpProtocolError` on overflow.
2. **Pure Protocol Codec Service (`McpRpcCodec`):**
   - *Pull Precondition:* Isolates JSON-RPC 2.0 framing, strict ID correlation, and two-tier protocol vs. domain (`isError: true` JSON/plain-text) response decoding from transport I/O.
   - *Behavioral Richness:* Provides `encodeToolCall(...)` and `decodeToolCallResponse<T>(...)` with zero globals or side effects, keeping `WasmMcpClient` flat and shallow.
3. **Consumer-Owned Port & Adapter (`RawMcpTransport` / `GlobalMcpTransport`, ISP `2/4`, DIP):**
   - *Pull Precondition:* Decouples `WasmMcpClient` from browser globals (`globalThis.__jiwaMcp`) so unit tests exercise every protocol, domain error, boundary, and failure path deterministically with zero WASM boot cost.
   - *Behavioral Richness:* `GlobalMcpTransport` resolves `globalThis.__jiwaMcp` lazily per call (`isAvailable()`, `handleMcpRequest()`) without ever touching `globalThis.__jiwaCore`.
4. **Lifecycle Facade (`WasmMcpClient`):**
   - *Pull Precondition:* Coordinates monotonic JSON-RPC request IDs, `Active -> Disposed` lifecycle guards, pre-call parameter validation (`lintScore` mutual exclusivity, `compilePlayback` non-negative integer `revision`), payload bounds, and fail-closed error capture across all 4 stateless score tools.
   - *Behavioral Richness:* Encapsulates private `transport`, `policy`, `codec`, `nextRequestId`, and `disposed` strictly behind typed tool methods and idempotent `dispose()` / `isDisposed()`.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/wasm-mcp-client/06-software.md`, reject immediately if **any** of the following occur:

- Any file in `web/src/core-client/` imports from `web/src/editor/**` or from non-existent Wave 1A `web/src/contracts/agent.ts` (violating `docs/ontology.cue` or Wave 1B parallelism).
- `WasmMcpClient` or `GlobalMcpTransport` references `globalThis.__jiwaCore`, `WasmScoreCoreClient`, or calls `__jiwaCore.dispose()` inside `dispose()`.
- Payload size check uses JS string `.length` instead of UTF-8 byte length via `TextEncoder`, fails to reject `> 32 MiB` (`33,554,432` bytes) before invoking transport, or uses a different error code than `-32600`.
- Missing bridge, disposed client, malformed response, mismatched response `id`, or synchronous transport throw raises an unhandled exception instead of returning `{ ok: false, kind: "protocol", code: -32603, ... }`.
- Tier 2 `result.isError === true` with plain-text `content[0].text` (non-JSON, e.g., `"bar overflow"`) fails to decode as `{ ok: false, kind: "domain", error: { code: "ErrInvalidScore", message: ... }, rawText }` or crashes `JSON.parse`.
- `lintScore` allows sending both `pack` and `customJson` simultaneously (instead of failing closed with `-32602`), or any tool request emits unknown JSON keys that break Go `DisallowUnknownFields()`.
- Any exported interface exceeds `4` methods (`ISP`), any domain class is an anemic `0`-method struct, any non-test file exceeds `500` LOC, or any function violates `coding-ontology/v1` complexity ceilings (`fn <= 50` LOC, `nesting <= 3`, `params <= 4`).
- Any file outside the exclusive Wave 1B write scope (`web/src/core-client/{mcpTypes,wasmMcpClient,index}.ts`, `web/src/core-client/__tests__/wasmMcpClient.test.ts`, and `docs/epics/byo-agent-compose-ghost-diff-and-review-ports/domains/wasm-mcp-client/**`) is modified.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, real-WASM smoke verification, or `bizwf ontology check --json` fails.
