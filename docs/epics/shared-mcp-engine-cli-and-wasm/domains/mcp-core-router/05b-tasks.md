# 05b. Implementation Task DAG — `mcp-core-router` (`shared-mcp-engine-cli-and-wasm`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `mcp-core-router` (Wave 1 — merges onto `main` before parallel Wave 2A `cli-mcp-stdio` and Wave 2B `wasm-mcp-bridge`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `pkg/mcp/protocol.go`, `pkg/mcp/schemas.go`, `pkg/mcp/tools.go`, `pkg/mcp/router.go`, `pkg/mcp/stdio.go`, `pkg/mcp/router_test.go`, `pkg/mcp/tools_test.go`, `pkg/mcp/stdio_test.go`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `cmd/**`, `web/**`, `go.mod`, `go.sum`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`MCP-01`** | Protocol Value Objects, ISP Port & Compact Marshaler | `[]` | `pkg/mcp/protocol.go` (`RequestHandler`, `RequestID`, `RPCError`, `RPCRequest`, `RPCResponse`, `ToolContent`, `ToolCallResult`, `MarshalCompact`, `MarshalErrorResponse`, strict frame parser) |
| **`MCP-02`** | Canonical 7-Tool JSON Schemas & `Tool` Strategy Port | `["MCP-01"]` | `pkg/mcp/schemas.go` (`ToolDefinition`, `Tool` interface, canonical 7-tool `inputSchema` definitions with `additionalProperties: false`) |
| **`MCP-03`** | Pure Stateless Tool Handlers over `pkg/core/*` | `["MCP-02"]` | `pkg/mcp/tools.go` (strict `DisallowUnknownFields` arg decoders + all 7 stateless tools with atomic rollback, zero-float `rate`, default `humanize: true`, pre-decode `.mxl` bounds) |
| **`MCP-04`** | Stateless MCP `2024-11-05` JSON-RPC 2.0 Router | `["MCP-03"]` | `pkg/mcp/router.go` (`Router`, `NewRouter()`, `HandleRequest`, `ToolDefinitions()`, defensive `recover()`, silent notifications, two-tier errors) |
| **`MCP-05`** | Bounded O(1)-Drain Stdio Framing Adapter | `["MCP-01"]` | `pkg/mcp/stdio.go` (`StdioOptions`, `ServeStdio`, `ServeStdioWithOptions`, `bufio.ReaderSize` + `ReadSlice('\n')`, O(1) drain, CRLF/EOF handling, immediate flush) |
| **`MCP-06`** | Comprehensive Framing, Parity, Invariant, Stdio & Race Tests | `["MCP-04", "MCP-05"]` | `pkg/mcp/router_test.go`, `pkg/mcp/tools_test.go`, `pkg/mcp/stdio_test.go` covering `AC-1`–`AC-5`, `AC-7` stdio framing, and `AC-10` race safety |
| **`MCP-07`** | Wave 1 Purity, Zero-Float, Stdlib Hygiene, Ontology & Scope Gate | `["MCP-06"]` | Verification-only gate confirming `-race`, zero floats, zero forbidden stdlib deps, `bizwf ontology check`, and strictly scoped diff |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Core Churn & Zero External Modules:** Never touch `pkg/core/**`, `go.mod`, `go.sum`, or `docs/ontology.cue`. Import only Go stdlib and `pkg/core/{lint,musicxml,playback,score,session}` inside `pkg/mcp/**`.
2. **Zero Floating-Point Types & WASM Hygiene:** Non-test `pkg/mcp/*.go` files MUST contain zero `float32`/`float64` tokens and MUST NOT import `regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`, `os`, `os/exec`, or `syscall/js`.
3. **Zero HTML Escaping (`SetEscapeHTML(false)`):** Route every wire JSON marshal through `MarshalCompact` so `&`, `<`, `>`, and `>=` are emitted verbatim.
4. **Zero Anemic Exported Structs & ISP `<= 4`:** Every exported struct in `pkg/mcp` must carry `>= 1` cohesive receiver method (`RequestID`, `RPCError`, `RPCRequest`, `RPCResponse`, `ToolContent`, `ToolCallResult`, `ToolDefinition`, `Router`, `StdioOptions`). Every exported interface (`RequestHandler`, `Tool`) must have `<= 4` methods.
5. **Cognitive & File-Size Ceilings:** Keep each production file in `pkg/mcp/*.go` strictly `<= 500` LOC, functions `<= 50` LOC, nesting `<= 3`, parameters `<= 4`, and cognitive complexity `<= 15` with flat guard clauses.

---

## 3. Detailed Task Specifications

### `MCP-01` — Protocol Value Objects, ISP Port & Compact Marshaler
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/mcp/protocol.go` *(new — pure Go, zero I/O, zero floats, `<= 500` LOC)*
- **Implementation Requirements:**
  - Define frozen constants: `ProtocolVersion = "2024-11-05"`, `ServerName = "jiwa-mcp"`, `ServerVersion = "0.1.0"`, `MaxMCPMessageBytes = 32 << 20`, `MaxDispatchCommands = 1024`, `MaxMusicXMLBytes = 32 << 20`, `MaxMXLDecodedBytes = 16 << 20`, and JSON-RPC error codes (`CodeParseError = -32700`, `CodeInvalidRequest = -32600`, `CodeMethodNotFound = -32601`, `CodeInvalidParams = -32602`, `CodeInternalError = -32603`).
  - Define `RequestHandler` (`HandleRequest(raw []byte) (resp []byte, emit bool)` — 1 method, ISP `<= 4`).
  - Implement rich value objects with receiver methods per `05a-trd-ii.md` Section 4.2:
    - `RequestID{Raw json.RawMessage, Present bool}` (`UnmarshalJSON` always sets `Present = true` and clones trimmed token without failing on invalid JSON types so `Validate()` returns `-32600`; `MarshalJSON`, `Validate()`, `IsNull()`, `ResponseRaw()`).
    - `RPCError` (`Error()`, `IsProtocolError()`).
    - `RPCRequest` (`IsNotification()`, `Validate() *RPCError`, `EffectiveResponseID()`).
    - `RPCResponse` (`MarshalCompact()`, `IsError()`).
    - `ToolContent` (`Validate()`) and `ToolCallResult` (explicit `"isError"` with **no** `omitempty`, `Validate()`, plus constructors `NewToolSuccess`, `NewToolRawSuccess`, `NewToolDomainError`).
  - Implement `MarshalCompact(v any) ([]byte, error)` using `json.NewEncoder(&buf)` with `enc.SetEscapeHTML(false)` and trailing `'\n'` stripped, plus `MarshalErrorResponse(id json.RawMessage, code int, msg string) []byte`.
  - Implement `parseRPCFrame(raw []byte) (RPCRequest, *RPCError, json.RawMessage)` verifying:
    - Empty/whitespace, malformed JSON, or trailing tokens after first JSON value -> `-32700` (`id: null`).
    - Non-object JSON roots (arrays `[...]`, primitives, `null`) -> `-32600` (`id: null`).
    - Invalid `id` type (bool, array, object) -> `-32600` (`id: null`).
    - Non-string or `!= "2.0"` `jsonrpc`, or empty/non-string `method` -> `-32600` echoing valid `id` (or `null`).
    - `notifications/*` with `id.Present == true` -> `-32600` echoing `id`.
- **`oracle`:**
  ```bash
  go build ./pkg/mcp/... && go vet ./pkg/mcp/...
  ```
- **`done_when`:** `pkg/mcp/protocol.go` compiles and passes `go vet`, stays `<= 500` LOC, contains zero `float32`/`float64` or forbidden imports, and defines all protocol value objects, constants, `RequestHandler`, and compact marshaling.

---

### `MCP-02` — Canonical 7-Tool JSON Schemas & `Tool` Strategy Port
- **`deps`:** `["MCP-01"]`
- **`blast_radius`:**
  - `pkg/mcp/schemas.go` *(new — pure Go, zero I/O, zero floats, `<= 500` LOC)*
- **Implementation Requirements:**
  - Define `ToolDefinition{Name, Description, InputSchema json.RawMessage}` with `Validate() error` (verifying non-empty name/description and valid JSON object `inputSchema` declaring `"type": "object"` and `"additionalProperties": false`).
  - Define `Tool` Strategy interface (`Definition() ToolDefinition`, `Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError)` — 2 methods, ISP `<= 4`).
  - Define compact, valid JSON Schema `inputSchema` literals for all 7 tools in fixed canonical order (`validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml`), specifying `"type": "object"`, complete `"properties"`, `"required"`, and `"additionalProperties": false` on top-level objects and nested `loop`.
- **`oracle`:**
  ```bash
  go build ./pkg/mcp/... && go vet ./pkg/mcp/...
  ```
- **`done_when`:** `pkg/mcp/schemas.go` compiles and passes `go vet`, stays `<= 500` LOC, and every tool schema passes `ToolDefinition.Validate()`.

---

### `MCP-03` — Pure Stateless Tool Handlers over `pkg/core/*`
- **`deps`:** `["MCP-02"]`
- **`blast_radius`:**
  - `pkg/mcp/tools.go` *(new — pure Go, zero I/O, zero floats, `<= 500` LOC)*
- **Implementation Requirements:**
  - Implement strict argument decoder helpers (`decodeStrictArgs`, `isJSONObject`, `isJSONNumber`, `prefixCommandError`, `hasZipMagic`, `exceedsMXLBase64Limit`) ensuring unknown top-level keys, wrong types, `null` required fields, and trailing JSON tokens return `-32602`, while optional fields treat JSON `null` as omitted.
  - Implement all 7 stateless `Tool` structs delegating purely to `pkg/core/{score,session,lint,playback,musicxml}`:
    1. **`validate_score`**: Inline JSON object `score` -> `score.DecodeJSON` (v1.0 -> v2.0) -> `ValidateScoreOutput` (`valid`, `schemaVersion`, `title`, `composer`, `partCount`, `measureCount`, `tempoBpm`, `timeSignature`, `keySignature`, non-nil `parts`).
    2. **`lint_score`**: Inline JSON object `score`, optional XOR `pack` (default `"choral"`) / `customJson` (`-32602` if both set) -> `DefaultRulePackRegistry().Get` or `lint.ParseRulePackJSON` -> `lint.AnalyzeWithPack` -> `LintScoreOutput` (`packId`, `packName`, `builtIn`, `diagnosticCount`, non-nil `diagnostics: []`).
    3. **`dispatch_commands`**: Inline JSON object `score`, required `commands` array (`1..1024` JSON objects; empty or `> 1024` or non-object item -> `-32602`), optional `pack` (default `"choral"`) -> pre-decode all commands via `score.UnmarshalCommand` -> apply sequentially on fresh `session.NewFromScore(s)` with atomic rollback on failure at index `i` (`prefixCommandError(i, err)` preserving `Code` and `Overflow`) -> run `lint.AnalyzeWithPack` -> return upgraded v2.0 `score`, `changed`, `appliedCount`, non-nil `affectedMeasureIds`, non-nil `createdEventIds`, and non-nil `diagnostics`.
    4. **`compile_playback`**: Inline JSON object `score`, optional `*bool` `humanize` (default `true` when omitted or `null`), optional `*int` `revision` (`>= 0`, negative -> `-32602`) -> `playback.DefaultPlaybackCompiler{}.Compile` -> `playback.MarshalPlan` -> `NewToolRawSuccess`.
    5. **`encode_rehearsal_link`**: Inline JSON object `score`, optional `mode`, `focus`, strict `loop` (`{startBar, endBar}`), optional JSON number `rate` (`-32602` if non-number) parsed via `score.RehearsalLinkParams.UnmarshalJSON` (zero `float64`) with explicit guard enforcing `5000 <= RateBps <= 12500` whenever `rate` is explicitly provided (`ErrInvalidTempo`, `isError: true` for `0` or `0.00001`) -> `(score.RehearsalLinkCodec{}).Encode`.
    6. **`import_musicxml`**: Required XOR `xml` (`*string`) or `mxlBase64` (`*string`) (`-32602` if both or neither); for `xml`, cap at `MaxMusicXMLBytes` (`ErrPayloadTooLarge`) and reject ZIP magic (`ErrUnsupportedMusicXML`); for `mxlBase64`, enforce `exceedsMXLBase64Limit` **before** `base64.StdEncoding.DecodeString` (`ErrPayloadTooLarge`), reject invalid base64 or non-`PK\x03\x04` decoded bytes (`ErrUnsupportedMusicXML`) -> `(musicxml.MusicXMLCodec{}).Import`.
    7. **`export_musicxml`**: Inline JSON object `score` -> `score.DecodeJSON` -> `(musicxml.MusicXMLCodec{}).Export` -> `{"xml": string(xmlBytes), "byteLength": len(xmlBytes)}`.
- **`oracle`:**
  ```bash
  go build ./pkg/mcp/... && go vet ./pkg/mcp/... && ! grep -rnE '\bfloat(32|64)\b' pkg/mcp/
  ```
- **`done_when`:** `pkg/mcp/tools.go` compiles cleanly with zero `float32`/`float64` tokens, stays `<= 500` LOC, keeps every helper `<= 50` LOC / nesting `<= 3`, and implements all 7 stateless tools per `05a-trd-ii.md` Section 2.4.

---

### `MCP-04` — Stateless MCP `2024-11-05` JSON-RPC 2.0 Router
- **`deps`:** `["MCP-03"]`
- **`blast_radius`:**
  - `pkg/mcp/router.go` *(new — pure Go, zero I/O, zero floats, `<= 500` LOC)*
- **Implementation Requirements:**
  - Define immutable `Router` holding canonical ordered `tools []Tool` and `byName map[string]Tool`, constructed via `NewRouter() *Router` (implementing `RequestHandler`).
  - Expose `ToolDefinitions() []ToolDefinition` returning a fresh defensive slice in canonical order.
  - Implement `(r *Router) HandleRequest(raw []byte) (resp []byte, emit bool)`:
    - Install defensive `defer recover()` returning compact `-32603` error response (using valid request `id` if already parsed, else `null`).
    - Parse via `parseRPCFrame(raw)`. Return `(MarshalErrorResponse(...), true)` on envelope errors.
    - If `req.IsNotification()`, return `(nil, false)` immediately (0 bytes emitted).
    - Validate optional `params` (must be omitted, `null`, or JSON object `{...}`, else `-32602`).
    - Dispatch:
      - `"initialize"` -> `{"protocolVersion":"2024-11-05","capabilities":{"tools":{"listChanged":false}},"serverInfo":{"name":"jiwa-mcp","version":"0.1.0"}}`.
      - `"ping"` -> `{}`.
      - `"tools/list"` -> `{"tools": r.ToolDefinitions()}` (tolerating optional `{cursor?}` object or omitted/null params).
      - `"tools/call"` -> strict decode `{name, arguments?, _meta?}` (`DisallowUnknownFields`; non-object `params`, missing/empty/unknown `name`, non-object `arguments` -> `-32602`), invoke `tool.Execute(args)`, return `RPCResponse{Result: callResult}` or `RPCResponse{Error: rpcErr}`.
      - Any other method -> `-32601 Method not found`.
- **`oracle`:**
  ```bash
  go build ./pkg/mcp/... && go vet ./pkg/mcp/...
  ```
- **`done_when`:** `pkg/mcp/router.go` compiles and passes `go vet`, stays `<= 500` LOC, handles all 5 MCP methods statelessly with zero race-prone mutable fields, and returns compact `SetEscapeHTML(false)` JSON.

---

### `MCP-05` — Bounded O(1)-Drain Stdio Framing Adapter
- **`deps`:** `["MCP-01"]`
- **`blast_radius`:**
  - `pkg/mcp/stdio.go` *(new — pure stdlib `bufio`/`bytes`/`errors`/`fmt`/`io`, zero `os`, `<= 500` LOC)*
- **Implementation Requirements:**
  - Implement `StdioOptions{MaxMessageBytes int}` with `EffectiveMaxBytes() int` (defaults to `MaxMCPMessageBytes` when `<= 0`) and `Validate() error`.
  - Implement `ServeStdio(in io.Reader, out io.Writer, handler RequestHandler) error` delegating to `ServeStdioWithOptions(in, out, handler, StdioOptions{})`.
  - Implement `ServeStdioWithOptions` using `bufio.NewReaderSize(in, 64*1024)` and `bufio.NewWriterSize(out, 64*1024)`:
    - Read line chunks via `ReadSlice('\n')`, accumulating up to `maxBytes + 2` raw bytes so exact `maxBytes` frames ending in `\r\n` (including split `\r`/`\n` across buffer boundaries) succeed cleanly.
    - Immediately drop the buffer and drain to `\n` or `io.EOF` in `O(1)` memory when a line exceeds `maxBytes`, emitting one `-32600` (`id: null`) JSON-RPC error line, flushing `out`, and continuing cleanly to the next frame.
    - Skip blank/whitespace-only lines silently (`0` bytes emitted).
    - Process a final non-empty frame lacking trailing `\n` before `io.EOF`.
    - Emit `0` bytes when `emit == false` (notifications).
    - Flush `bufio.Writer` after every emitted line so interactive `io.Pipe()` callers never deadlock.
    - Return `nil` on clean `io.EOF` and propagate fatal read/write/flush errors (or nil `in`/`out`/`handler`).
- **`oracle`:**
  ```bash
  go build ./pkg/mcp/... && go vet ./pkg/mcp/...
  ```
- **`done_when`:** `pkg/mcp/stdio.go` compiles cleanly, stays `<= 500` LOC, imports zero `os`/forbidden packages, and handles arbitrary `> 64 KiB` frames up to `MaxMCPMessageBytes` with `O(1)` oversized drain.

---

### `MCP-06` — Comprehensive Framing, Parity, Invariant, Stdio & Race Tests
- **`deps`:** `["MCP-04", "MCP-05"]`
- **`blast_radius`:**
  - `pkg/mcp/router_test.go` *(new — `AC-1`, `AC-2`, `AC-3`, concurrency race tests)*
  - `pkg/mcp/tools_test.go` *(new — `AC-4`, `AC-5` golden parity & subtle tool invariants)*
  - `pkg/mcp/stdio_test.go` *(new — `AC-7` bounded stdio framing, `> 64 KiB`, CRLF, EOF, O(1) drain, `io.Pipe()`, write-error propagation)*
- **Implementation Requirements:**
  - Match exact test prefixes from `03c-test-fixtures.md` so SEiT oracles (`-run TestRouterFraming`, `-run TestMCPDiscovery`, `-run TestTwoTierErrors`, `-run TestToolsGoldenParity`, `-run TestToolInvariants`, `-run TestStdioFraming`) execute cleanly:
    - `TestRouterFraming` (`AC1-01..07`, `AC1-B01..B11`): int/string/`null` IDs, silent omitted-`id` notifications (`notifications/initialized`, `notifications/unknown`, `unknown/no-id`), `-32601` unknown method, `-32600` batch array / bad `jsonrpc` / empty `method` / bool-array-object `id` / `id` on `notifications/*` / non-object root, `-32700` truncated JSON / trailing tokens / empty-whitespace; plus concurrent `-race` stress test calling `Router.HandleRequest` from parallel goroutines and verifying deterministic byte-identical output and panic recovery (`-32603`).
    - `TestMCPDiscovery` (`AC2-01..04`, `AC2-B01..B04`): `initialize` with & without params, `ping` without prior `initialize`, `tools/list` canonical 7-tool order, every `inputSchema` validated as JSON object with `additionalProperties: false`, byte-identical repeated `tools/list`, `tools/call` without prior handshake, optional `cursor` param.
    - `TestTwoTierErrors` (`AC3-01..13`, `AC3-D01..D03`): every Tier 1 `-32602` fixture (non-object `params`, unknown tool, non-object `arguments`, unknown top-level arg key, missing required `score`, `score: null`, stringified `score`, empty `commands: []`, `1025` commands, negative `revision`, `pack`+`customJson`, neither `xml` nor `mxlBase64`, both `xml` and `mxlBase64`) and Tier 2 `isError: true` fixtures (invalid score payload, unknown pack `"does-not-exist"`, invalid XML `<invalid/>`).
    - `TestToolsGoldenParity` (`AC-4`): all 7 tools against `../../web/src/editor/adapters/demoAbideWithMe.json` (`53,387` B), a v1.0 score fixture (upgrading cleanly to v2.0), and an in-test `.mxl` ZIP archive (`META-INF/container.xml` + valid MusicXML rootfile), verifying explicit `"isError":false`, exact parity with `pkg/core/*`, and raw wire assertion checking zero `\u0026`, `\u003c`, `\u003e` (with literal `&`, `<`, `>` verified on `encode_rehearsal_link` and `export_musicxml`).
    - `TestToolInvariants` (`AC5-01..09`): `compile_playback` omitted == `null` == `true` != `false`; `encode_rehearsal_link` rejecting `rate: 0` and `rate: 0.00001` (`ErrInvalidTempo`, `isError: true`) while accepting inclusive `0.5` and `1.25`; `dispatch_commands` atomic rollback on `[validCmd, overflowingInvalidCmd]` with `"command[1]: "` prefix, preserved `Code` and `Overflow`, untouched input score, plus nested `BatchCommand` success; `import_musicxml` pre-decode `> 16 MiB` base64 rejection, non-ZIP `mxlBase64` (`ErrUnsupportedMusicXML`), and ZIP magic inside `xml` (`ErrUnsupportedMusicXML`).
    - `TestStdioFraming` (`AC7-01..07`): single-line `> 100 KiB` `import_musicxml` wrapping `../../testdata/corpus/chamber/corelli-op3no1-grave.xml`, CRLF frames including split `\r\n` across buffer boundary, silent blank/whitespace lines, trailing frame without `\n` before EOF, `io.Pipe()` interactive flush (notification emits 0 bytes + `ping` flushes before stdin closes), oversized line (`maxBytes: 1024`, `2048`-byte line) emitting one `-32600` (`id: null`) and recovering cleanly on subsequent `ping`, and writer returning `io.ErrClosedPipe` propagating non-nil error.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v ./pkg/mcp/...
  ```
- **`done_when`:** All test functions (`TestRouterFraming`, `TestMCPDiscovery`, `TestTwoTierErrors`, `TestToolsGoldenParity`, `TestToolInvariants`, `TestStdioFraming`) pass with `-race` and zero skipped or weakened assertions.

---

### `MCP-07` — Wave 1 Purity, Zero-Float, Stdlib Hygiene, Ontology & Scope Gate
- **`deps`:** `["MCP-06"]`
- **`blast_radius`:** Verification-only (zero file edits; proves Wave 1 readiness before PR handoff to Wave 2).
- **Implementation Requirements:**
  - Verify full Go race test suite across `pkg/core/...`, `pkg/mcp/...`, and `cmd/...`.
  - Verify zero `float32`/`float64` tokens in non-test `pkg/mcp/*.go`.
  - Verify zero forbidden heavy stdlib imports (`regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`, `os`, `os/exec`, `syscall/js`) in `GOOS=js GOARCH=wasm go list -deps ./pkg/mcp`.
  - Verify every non-test file in `pkg/mcp/*.go` is `<= 500` LOC.
  - Verify `bizwf ontology check --json` reports `status: "ok"` with `0` diagnostics, and `git diff --stat -- pkg/core/ go.mod go.sum docs/ontology.cue` is strictly empty.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/... && \
  ! grep -rnE '\bfloat(32|64)\b' pkg/mcp/*.go --exclude='*_test.go' && \
  ! GOOS=js GOARCH=wasm go list -deps ./pkg/mcp | grep -E '^(regexp|net|net/http|crypto/|text/template|html/template|compress/gzip|log/slog|flag|os|os/exec|syscall/js)$' && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- pkg/core/ go.mod go.sum docs/ontology.cue)"
  ```
- **`done_when`:** All commands in the oracle exit `0` with zero race warnings, zero purity/ontology diagnostics, zero forbidden imports, and zero edits outside `pkg/mcp/**` and `docs/epics/shared-mcp-engine-cli-and-wasm/**`.
