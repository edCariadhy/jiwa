# 05a. TRD II — Domain & Essential Complexity Design (`mcp-core-router`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `mcp-core-router` (Wave 1 — merges onto `main` before parallel Wave 2A `cli-mcp-stdio` and Wave 2B `wasm-mcp-bridge`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: human`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`mcp-core-router`)  
> **State Diagram:** `state_diagram_needed: false` *(Stateless JSON-RPC 2.0 request/response router `RawFrame -> (ResponseFrame, emit)` with ephemeral per-call `session.Session` inside `dispatch_commands` — zero persistent workflow lifecycle or cross-call mutable state)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — zero edits; `pkg/mcp/**` resides outside `pkg/core/` so `pkg/core/purity_test.go` and `bizwf ontology check` stay 100% green at `186` checked files, `0` diagnostics)  
> **Exclusive Write Scope:** `pkg/mcp/protocol.go`, `pkg/mcp/schemas.go`, `pkg/mcp/tools.go`, `pkg/mcp/router.go`, `pkg/mcp/stdio.go`, `pkg/mcp/router_test.go`, `pkg/mcp/tools_test.go`, `pkg/mcp/stdio_test.go`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `cmd/**`, `web/**`, `go.mod`, `go.sum`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`

---

## In Three Sentences

`mcp-core-router` delivers Jiwa's single, stdlib-only MCP `2024-11-05` JSON-RPC 2.0 engine (`pkg/mcp`) that both `jiwa-cli mcp` and `globalThis.__jiwaMcp` mount verbatim in Wave 2. All wire framing, strict top-level JSON schema enforcement, two-tier protocol-versus-domain error separation, and all seven pure score tools live in zero-I/O domain code, while bounded `32 MiB` newline-delimited stdio framing with `O(1)` oversized drain is isolated behind the 1-method `RequestHandler` port in `pkg/mcp/stdio.go`. Keeping the package outside `pkg/core/`, free of floating-point types and heavy stdlib packages, guarantees zero core churn, zero race conditions, and `< 2.5 MB` gzipped WASM headroom.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Files (4)** | `protocol.go`, `schemas.go`, `tools.go`, `router.go` — zero I/O, zero `float32`/`float64`, each `<= 500` LOC |
| **Stream Adapter File (1)** | `stdio.go` — bounded `bufio.ReaderSize` + `ReadSlice('\n')` with `O(1)` drain and per-line flush |
| **ISP Ports (`<= 4` methods)** | `RequestHandler` (`1` method), `Tool` (`2` methods), `ScoreCodec`/`RulePackCatalog` reuse via `pkg/core/*` |
| **Canonical Tool Catalog (7)** | `validate_score`, `lint_score`, `dispatch_commands`, `compile_playback`, `encode_rehearsal_link`, `import_musicxml`, `export_musicxml` |
| **Wire Escaping & Framing** | Single `MarshalCompact` (`SetEscapeHTML(false)`) preserving literal `&`, `<`, `>`, `>=`; `MaxMCPMessageBytes = 32 << 20` |
| **WASM Dependency Hygiene** | Uses only already-linked stdlib packages; strictly bans `regexp`, `net*`, `crypto/*`, `*/template`, `compress/gzip`, `log/slog`, `flag` |

---

## Worked Example (Stateless Request Routing, Atomic Rollback & Bounded Framing)

Trace three concrete frames through `pkg/mcp` with zero shared mutable state:

1. **Polymorphic ID & Silent Notification (`AC-1`, `AC-2`):**
   - `{"jsonrpc":"2.0","id":null,"method":"ping"}` parses into `RequestID{Raw: "null", Present: true}` -> returns `({"jsonrpc":"2.0","id":null,"result":{}}, true)`.
   - `{"jsonrpc":"2.0","method":"notifications/initialized"}` parses into `RequestID{Present: false}` -> returns `(nil, false)` so stdio emits `0` bytes and WASM returns `""`.
   - `{"jsonrpc":"2.0","id":5,"method":"notifications/initialized"}` violates notification framing -> returns `-32600` echoing `"id":5`.
2. **Atomic `dispatch_commands` with Domain Error Prefix (`AC-3`, `AC-5`):**
   - A client sends `tools/call` for `dispatch_commands` with `score` (inline *Abide With Me* JSON) and `commands: [validCmd, overflowingCmd]`.
   - `dispatchCommandsTool` validates schema shape (non-empty `1..1024` JSON objects), decodes the score via `score.DecodeJSON`, pre-decodes both commands via `score.UnmarshalCommand`, and runs them sequentially on a fresh `session.NewFromScore(s)`.
   - Command `0` succeeds; command `1` fails with `*score.DomainError{Code: ErrBarOverflow, Overflow: ...}`. The temporary session is discarded cleanly (atomic rollback), and the router returns a JSON-RPC `result` with `"isError":true` whose `content[0].text` contains the exact `DomainError` JSON with `"command[1]: "` prefixed to `message` and `code` + `overflow` intact.
3. **Oversized Stdio Drain Recovery (`AC-7`):**
   - A caller streams a `2048`-byte line into `ServeStdioWithOptions` configured with `MaxMessageBytes: 1024`, followed by a valid `ping` line.
   - `readBoundedLine` drops the partial buffer as soon as the ceiling is breached, drains remaining bytes to `\n` in `O(1)` memory, emits one `-32600` (`id: null`) JSON-RPC error line, flushes stdout, and then cleanly processes the following `ping` request without stream desync.

---

## 1. First-Principles Domain Invariants

Before naming any CLI subcommand, OS pipe, or JS/WASM global, `mcp-core-router` is governed by pure algebraic transitions:

```text
Frame Parse:        RawBytes -> RPCRequest | RPCError(-32700 | -32600)
Route Dispatch:     Router x RPCRequest -> (RPCResponse, emit=true) | (nil, emit=false)
Tool Execution:     Tool x RawArgJSON -> ToolCallResult(isError=false|true) | RPCError(-32602 | -32603)
Atomic Batch:       Score x [Cmd_0..Cmd_{k-1}] -> (Score_k, Changed, Affected, Created, Diags) | DomainError("command[i]: ...")
Stdio Framing:      Stream(Lines) x MaxBytes x RequestHandler -> Stream(ResponseLines) | ioError
```

### 1.1 Irreducible Domain Truths

1. **Strict Distinction Between Omitted `id` and Explicit `"id": null` (`AC-1`):**
   - Bare `*json.RawMessage` is **forbidden** for `RPCRequest.ID` because Go's `encoding/json` decodes explicit `"id": null` as `nil`, conflating requests with notifications.
   - `RequestID{Raw json.RawMessage, Present bool}` always sets `Present = true` inside `UnmarshalJSON`.
   - Valid `RequestID` tokens are strictly JSON strings (`"..."`), finite JSON numbers (`-?[0-9]...`), or literal `null`. Booleans (`true`/`false`), arrays (`[...]`), and objects (`{...}`) are valid JSON (not `-32700`) and MUST fail envelope validation with `-32600 Invalid Request` (`id: null`).
2. **Single-Object Wire Framing & Silent Notifications (`AC-1`):**
   - Empty/whitespace input, malformed JSON, or trailing tokens after the first JSON value (e.g. `{...}{...}`) return `-32700 Parse error` (`id: null`).
   - Valid JSON roots that are not JSON objects (batch arrays `[...]`, numbers, strings, booleans, `null`), non-string or `!= "2.0"` `jsonrpc`, or missing/empty/non-string `method` return `-32600 Invalid Request` (echoing valid `id` if present, else `null`).
   - Any valid JSON-RPC `2.0` frame with `!id.Present` is a notification and returns `(nil, false)` — covering `notifications/initialized`, unknown `notifications/*`, and `id`-less unknown methods.
   - Any `notifications/*` method carrying `id.Present == true` returns `-32600 Invalid Request` echoing `id`.
3. **Stateless Handshake-Free Dispatch (`AC-2`):**
   - `Router` holds zero per-connection state. `ping`, `tools/list`, and `tools/call` succeed identically with or without a prior `initialize` or `notifications/initialized` frame, guaranteeing parity between interactive CLI sessions and one-shot browser WASM calls.
   - `Router.HandleRequest` is 100% concurrency-safe under `go test -race` across parallel goroutines with zero shared mutable state.
4. **Two-Tier Error Separation (`AC-3`):**
   - **Tier 1 (JSON-RPC `error` object):** Transport, framing, routing, and `inputSchema` violations:
     - `-32700`: Parse error (empty, malformed JSON, trailing tokens).
     - `-32600`: Invalid Request (non-object root, batch array, bad `jsonrpc`, invalid `id` type, `id` on `notifications/*`, oversized stdio frame).
     - `-32601`: Method not found (unknown non-notification method with `id`).
     - `-32602`: Invalid params (non-object `params`, unknown tool name in `tools/call`, non-object `arguments`, unknown top-level argument keys via `DisallowUnknownFields`, wrong JSON types, `null` for required fields, missing required fields, empty `commands: []`, `len(commands) > 1024`, negative or non-integer `revision`, non-number `rate`, mutual-exclusion violations `pack`+`customJson` or `xml`+`mxlBase64` or neither).
     - `-32603`: Internal error (defensive `recover()` panic trap).
   - **Tier 2 (MCP Tool `result.isError: true`):** Validly shaped arguments whose musical payload is rejected by `pkg/core/*` (invalid score schema, bar overflow, unknown built-in rule pack, invalid custom rule pack JSON, invalid tempo/rate bounds, oversized/non-ZIP MusicXML or `.mxl`). Returns JSON-RPC `result` containing `content: [{ "type": "text", "text": "<compact DomainError JSON>" }]` and `"isError": true`.
   - Every successful tool call MUST explicitly serialize `"isError": false` (never `omitempty`).
5. **Single Compact Marshaler with Zero HTML Escaping (`AC-4`):**
   - All JSON serialization in `pkg/mcp` routes through `MarshalCompact` (`json.NewEncoder` + `SetEscapeHTML(false)` + strip trailing `\n`).
   - Raw response bytes MUST NEVER contain `\u0026`, `\u003c`, or `\u003e`, preserving verbatim rehearsal hashes (`&mode=rehearse&focus=all`), MusicXML tags (`<score-partwise>`), and lint messages (`>=`).
6. **Exact Core Tool Semantics & Atomic Rollback (`AC-4`, `AC-5`):**
   - All six score-taking tools require `score` as an inline JSON object (rejecting `null`, strings, arrays, primitives with `-32602`), decoding via `score.DecodeJSON` (transparently upgrading v1.0 to v2.0).
   - Optional nullable fields accept JSON `null` identically to omission, while mismatched JSON types return `-32602`.
   - `compile_playback` uses `*bool` for `humanize` so omitted or `null` defaults to `true`.
   - `encode_rehearsal_link` parses explicit `rate` JSON numbers without `float64` via `score.RehearsalLinkParams.UnmarshalJSON` and explicitly enforces `5000 <= RateBps <= 12500` whenever `rate` is present and non-null, catching explicit `"rate": 0` and `"rate": 0.00001` with `score.ErrInvalidTempo` (`isError: true`).
   - `dispatch_commands` executes pre-decoded commands sequentially on a fresh ephemeral `session.NewFromScore(s)` (supporting nested `BatchCommand` items cleanly without hitting wrapper nesting caps), rolling back atomically on any failure at index `i` with `"command[i]: "` prefixed to `DomainError.Message` while preserving `Code` and `Overflow`.
   - `import_musicxml` enforces `xml` XOR `mxlBase64` (`-32602`), rejects ZIP magic (`PK\x03\x04`, `PK\x05\x06`, `PK\x07\x08`) inside `xml` (`ErrUnsupportedMusicXML`), rejects `len(xml) > MaxMusicXMLBytes` (`ErrPayloadTooLarge`), checks encoded/decoded `mxlBase64` size strictly `<= MaxMXLDecodedBytes` (`16 MiB`) **before** allocating/decoding (`ErrPayloadTooLarge`), and requires `PK\x03\x04` ZIP magic after base64 decoding (`ErrUnsupportedMusicXML`).
7. **Zero-Float Purity & WASM Dependency Hygiene (`AC-10`, `AC-11`):**
   - Non-test `pkg/mcp/*.go` files MUST contain zero `float32`/`float64` tokens, zero edits to `pkg/core/**` or `go.mod`, and zero imports outside already-linked Go stdlib (`bufio`, `bytes`, `encoding/base64`, `encoding/json`, `errors`, `fmt`, `io`, `sort`, `strconv`, `strings`) plus `pkg/core/{lint,musicxml,playback,score,session}`.
   - Strictly forbidden imports: `regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`, `os`, `os/exec`, `syscall/js`.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. `pkg/mcp` is a pure stateless request/response router (`RawFrame -> (ResponseFrame, emit)`) with no persistent state machine or multi-stage entity lifecycle; `dispatch_commands` spins up and discards a local ephemeral `session.Session` within one synchronous call.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & Craft Ceilings (`<= 500` LOC per file)

| File | Est. LOC | Pure Core Responsibility (Zero I/O, Zero `os`, Zero `float64`) |
| :--- | :---: | :--- |
| `pkg/mcp/protocol.go` | ~220 | Protocol constants, `RequestHandler` ISP port, `RequestID`, `RPCError`, `RPCRequest`, `RPCResponse`, `ToolContent`, `ToolCallResult`, `MarshalCompact`, `MarshalErrorResponse`, strict single-JSON-value parsing helpers |
| `pkg/mcp/schemas.go` | ~250 | `ToolDefinition`, `Tool` Strategy interface, canonical 7-tool `inputSchema` definitions in fixed order with `additionalProperties: false` |
| `pkg/mcp/tools.go` | ~420 | Strict typed argument parsers (`DisallowUnknownFields` + JSON object/type guards) and all 7 stateless `Tool` implementations delegating to `pkg/core/*` |
| `pkg/mcp/router.go` | ~190 | Immutable `Router`, `NewRouter()`, defensive panic recovery, method dispatch (`initialize`, `notifications/*`, `ping`, `tools/list`, `tools/call`) |

Every non-test function MUST stay `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and `<= 4` parameters using flat early-return guard clauses.

### 2.2 Strict Wire Envelope Decoding (`pkg/mcp/protocol.go`)

To prevent `encoding/json` from misclassifying invalid JSON-RPC field types (e.g. `"id": true`, `"method": 123`, `"jsonrpc": 2`) as `-32700 Parse error` instead of `-32600 Invalid Request`, `parseRPCFrame(raw []byte)` runs in four flat stages:

1. **Trim & Empty Guard:** If `len(bytes.TrimSpace(raw)) == 0`, return `-32700 Parse error` (`id: null`).
2. **Single JSON Value Verification:** Decode one `json.RawMessage` via `json.NewDecoder`, then probe one more token (`dec.Token()`). If the first decode fails or the second call does not return `io.EOF`, return `-32700 Parse error` (`id: null`).
3. **Object Root Guard:** Inspect the first non-whitespace byte of the decoded value. If it is not `'{'` (e.g. `'['` batch array, digit, quote, `'t'`, `'f'`, `'n'`), return `-32600 Invalid Request` (`id: null`).
4. **Top-Level Field Extraction (`map[string]json.RawMessage`):**
   - Extract optional `"id"` into `RequestID{Raw: trimmed, Present: true}`. Validate `id.Validate()`; if invalid (`true`, `[1]`, `{"a":1}`), return `-32600 Invalid Request` with `id: null`.
   - Extract `"jsonrpc"` (must unmarshal to string `"2.0"`) and `"method"` (must unmarshal to non-empty string). On failure, return `-32600 Invalid Request` echoing `req.EffectiveResponseID()`.
   - Extract optional `"params"` raw slice verbatim.
   - Apply notification rule:
     - If `!req.ID.Present`: return `(req, nil)` -> router immediately returns `(nil, false)` (silent notification).
     - If `strings.HasPrefix(req.Method, "notifications/")`: return `-32600 Invalid Request` echoing `req.ID.ResponseRaw()`.

### 2.3 Strict Tool Argument Parsing (`pkg/mcp/tools.go`)

Define one reusable strict object decoder (`decodeStrictArgs[T any](raw json.RawMessage, target *T) *RPCError`):

1. Reject missing/empty or `null` `arguments` when required fields exist; allow omitted or `null` `arguments` only as `{}` (which then fails required-field checks cleanly with `-32602`).
2. Reject non-object `arguments` (first non-whitespace byte `!= '{'`) with `-32602 Invalid params`.
3. Decode with `json.NewDecoder` + `dec.DisallowUnknownFields()` and verify trailing `io.EOF`, mapping any unknown field or type mismatch to `-32602 Invalid params`.
4. Validate inline `score` raw bytes via `isJSONObject(raw)` (non-empty trimmed bytes starting with `'{'`, rejecting `null`, `"..."`, `[]`, numbers, booleans with `-32602`) before calling `score.DecodeJSON(raw)`.

### 2.4 Tool-by-Tool Behavioral Specification (`pkg/mcp/tools.go`)

| # | Tool | Strict Schema Guards (`-32602`) | Core Delegation & Domain Invariants (`isError: true` on failure) |
| :--- | :--- | :--- | :--- |
| 1 | `validate_score` | Req inline object `score` | `score.DecodeJSON` (auto-upgrades v1.0 -> v2.0); builds `ValidateScoreOutput` using `s.SchemaVersion`, `s.Metadata`, `len(s.Parts)`, `len(s.MeasureMap)`, `s.ActiveTempo(0).BPM`, `s.ActiveTimeSignature(0)`, `s.ActiveKeySignature(0)`, and non-nil `parts` summary list |
| 2 | `lint_score` | Req inline object `score`; Opt `pack` (`*string`) XOR `customJson` (`*string`); both non-null -> `-32602` | `score.DecodeJSON`; if `customJson != nil`, `lint.ParseRulePackJSON([]byte(*customJson))`, else `lint.DefaultRulePackRegistry().Get(packID)` (default `"choral"`, unknown -> `ErrInvalidTarget`); `lint.AnalyzeWithPack(s, pack)`; guarantee non-nil `diagnostics: []` |
| 3 | `dispatch_commands` | Req inline object `score`; Req `commands` JSON array (`1 <= len <= 1024`) of JSON objects; Opt `pack` (`*string`) | `score.DecodeJSON`; resolve `pack` (default `"choral"`, unknown -> `ErrInvalidTarget`); pre-decode all items via `score.UnmarshalCommand` (on error at `i` -> `prefixCommandError(i, err)`); run sequentially on ephemeral `session.NewFromScore(s)` (on error at `i` -> discard session, `prefixCommandError(i, err)` preserving `Code` & `Overflow`); aggregate `changed`, `appliedCount`, deduplicated ordered `affectedMeasureIds`, `createdEventIds`, and `lint.AnalyzeWithPack` |
| 4 | `compile_playback` | Req inline object `score`; Opt `humanize` (`*bool`, nil -> `true`); Opt `revision` (`*int`, nil -> `0`, `< 0` -> `-32602`) | `score.DecodeJSON`; `(playback.DefaultPlaybackCompiler{}).Compile(s, rev, playback.CompileOptions{Humanize: humanize})`; `playback.MarshalPlan(plan)` -> `NewToolRawSuccess` (byte-identical) |
| 5 | `encode_rehearsal_link` | Req inline object `score`; Opt `mode` (`*string`), `focus` (`*string`), `loop` (`*RehearsalLoopArg`, strict `{startBar, endBar}`), `rate` (`json.RawMessage`, must be JSON number or `null`) | `score.DecodeJSON`; if `rate` present & non-null: verify JSON number (`-32602` if wrong type), parse via `score.RehearsalLinkParams.UnmarshalJSON` (zero `float64`), enforce `5000 <= bps <= 12500` (`ErrInvalidTempo` catches `0`, `0.00001`, negatives, out-of-range); `(score.RehearsalLinkCodec{}).Encode(s, params)` |
| 6 | `import_musicxml` | Req XOR: `xml` (`*string`) or `mxlBase64` (`*string`); both or neither -> `-32602` | `xml`: reject `len > MaxMusicXMLBytes` (`ErrPayloadTooLarge`) and ZIP magic `PK\x03\x04`/`PK\x05\x06`/`PK\x07\x08` (`ErrUnsupportedMusicXML`). `mxlBase64`: check `exceedsMXLBase64Limit(*mxlBase64)` **before** decoding (`ErrPayloadTooLarge`), `base64.StdEncoding.DecodeString` (`ErrUnsupportedMusicXML`), verify `len <= MaxMXLDecodedBytes` and `PK\x03\x04` prefix (`ErrUnsupportedMusicXML`). Delegate to `(musicxml.MusicXMLCodec{}).Import(payload)` |
| 7 | `export_musicxml` | Req inline object `score` | `score.DecodeJSON`; `(musicxml.MusicXMLCodec{}).Export(s)`; return `{ "xml": string(xmlBytes), "byteLength": len(xmlBytes) }` with `SetEscapeHTML(false)` |

> **Pre-Decode Base64 Bound Nuance (`AC5-07`):** Because `base64.StdEncoding.DecodedLen(n)` rounds up by up to 2 bytes when `=` padding is present, compute the exact pre-decode bound by checking `len(s) > base64.StdEncoding.EncodedLen(MaxMXLDecodedBytes)` (which is `22,369,624` bytes for `16 MiB`, exact with zero false positives and zero heap allocation before rejection), then confirm `len(decoded) <= MaxMXLDecodedBytes` after decoding.

> **Command Failure Prefix Helper (`AC5-05`):**
> ```go
> func prefixCommandError(index int, err error) *score.DomainError {
>     dom := score.ToDomainError(err)
>     cp := *dom
>     cp.Message = fmt.Sprintf("command[%d]: %s", index, dom.Message)
>     return &cp
> }
> ```
> Cloning `*dom` avoids mutating any shared sentinel/error pointer while preserving `Code` and `*BarOverflowDetails` verbatim.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Bounded O(1)-Drain Stdio Transport (`pkg/mcp/stdio.go`, ~150 LOC)

`pkg/mcp/stdio.go` is the **sole** I/O-facing file in `pkg/mcp` and depends strictly on Go's `bufio`, `bytes`, `errors`, `fmt`, and `io` (zero `os.Stdin`/`os.Stdout`/`os.Exit` references — those stay inside Wave 2A `cmd/jiwa-cli/main.go`).

- **Public Entrypoints:**
  ```go
  type StdioOptions struct {
      MaxMessageBytes int // defaults to MaxMCPMessageBytes (32 MiB) when <= 0
  }

  func (o StdioOptions) EffectiveMaxBytes() int
  func (o StdioOptions) Validate() error

  func ServeStdio(in io.Reader, out io.Writer, handler RequestHandler) error
  func ServeStdioWithOptions(in io.Reader, out io.Writer, handler RequestHandler, opts StdioOptions) error
  ```
- **Framing Algorithm (`readBoundedLine`):**
  1. Guard `in == nil || out == nil || handler == nil` -> return descriptive error immediately (fail closed, zero panic).
  2. Wrap `in` in `bufio.NewReaderSize(in, 64*1024)` and `out` in `bufio.NewWriterSize(out, 64*1024)`.
  3. Read each line via repeated `br.ReadSlice('\n')`:
     - Allow up to `maxBytes + 2` raw bytes during accumulation so an exact `maxBytes` payload terminated by `\r\n` (even when `\r` and `\n` split across buffer boundaries) is never falsely rejected.
     - On `err == bufio.ErrBufferFull`: append `chunk` to `buf`; if `len(buf) > maxBytes+2`, release `buf = nil` immediately and enter `drainToNewline(br)` which calls `br.ReadSlice('\n')` in a constant-memory loop until `err == nil` or `err == io.EOF` (or fatal I/O error).
     - On `err == nil` or `err == io.EOF`: append final `chunk`, strip trailing `'\n'` and then optional trailing `'\r'`, and check `len(line) > maxBytes`.
  4. **Dispatch & Immediate Flush:**
     - If `oversized`: write `MarshalErrorResponse(nil, CodeInvalidRequest, ...)` + `'\n'`, flush `bw` (propagate write error), and continue to the next frame if `!eof`.
     - If `len(bytes.TrimSpace(line)) == 0`: skip silently (zero bytes written).
     - Otherwise invoke `resp, emit := handler.HandleRequest(line)`. If `emit && len(resp) > 0`, write `resp` + `'\n'` and call `bw.Flush()` immediately so interactive `io.Pipe()` callers never deadlock.
     - On `eof`: return `nil`. On non-EOF read error or any write/flush error: return the error immediately.

### 3.2 Wave 2 Adapter Boundary (Zero Coupling Back to `cmd/**`)

- **Wave 2A (`cli-mcp-stdio`):** Imports `pkg/mcp.NewRouter()` and `pkg/mcp.ServeStdio(stdin, stdout, router)`.
- **Wave 2B (`wasm-mcp-bridge`):** Imports `pkg/mcp.RequestHandler`, `pkg/mcp.NewRouter()`, `pkg/mcp.MaxMCPMessageBytes`, and `pkg/mcp.MarshalErrorResponse` (guaranteeing byte-identical `-32600`/`-32700`/`-32603` envelopes in WASM without duplicating JSON-RPC formatting).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Segregated Consumer-Owned Interfaces (`ISP <= 4` Methods)

```go
// pkg/mcp/protocol.go — 1 method (ISP <= 4), consumed by ServeStdio and Wave 2 WASM bridge.
type RequestHandler interface {
	HandleRequest(raw []byte) (resp []byte, emit bool)
}

// pkg/mcp/schemas.go — 2 methods (ISP <= 4), Strategy contract for each pure MCP tool.
type Tool interface {
	Definition() ToolDefinition
	Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError)
}
```

### 4.2 Exported Go API Surface (`pkg/mcp`)

```go
// pkg/mcp/protocol.go
const (
	ProtocolVersion     = "2024-11-05"
	ServerName          = "jiwa-mcp"
	ServerVersion       = "0.1.0"
	MaxMCPMessageBytes  = 32 << 20 // 33,554,432 bytes
	MaxDispatchCommands = 1024
	MaxMusicXMLBytes    = 32 << 20
	MaxMXLDecodedBytes  = 16 << 20

	CodeParseError     = -32700
	CodeInvalidRequest = -32600
	CodeMethodNotFound = -32601
	CodeInvalidParams  = -32602
	CodeInternalError  = -32603
)

type RequestID struct {
	Raw     json.RawMessage
	Present bool
}
func (id *RequestID) UnmarshalJSON(data []byte) error
func (id RequestID) MarshalJSON() ([]byte, error)
func (id RequestID) Validate() error
func (id RequestID) IsNull() bool
func (id RequestID) ResponseRaw() json.RawMessage

type RPCError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}
func (e RPCError) Error() string
func (e RPCError) IsProtocolError() bool

type RPCRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      RequestID       `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}
func (r RPCRequest) IsNotification() bool
func (r RPCRequest) Validate() *RPCError
func (r RPCRequest) EffectiveResponseID() json.RawMessage

type RPCResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *RPCError       `json:"error,omitempty"`
}
func (r RPCResponse) MarshalCompact() ([]byte, error)
func (r RPCResponse) IsError() bool

type ToolContent struct {
	Type string `json:"type"`
	Text string `json:"text"`
}
func (c ToolContent) Validate() error

type ToolCallResult struct {
	Content []ToolContent `json:"content"`
	IsError bool          `json:"isError"` // never omitempty!
}
func (r ToolCallResult) Validate() error
func NewToolSuccess(payload any) (ToolCallResult, error)
func NewToolRawSuccess(rawJSON []byte) ToolCallResult
func NewToolDomainError(err error) ToolCallResult

func MarshalCompact(v any) ([]byte, error)
func MarshalErrorResponse(id json.RawMessage, code int, msg string) []byte

// pkg/mcp/schemas.go
type ToolDefinition struct {
	Name        string          `json:"name"`
	Description string          `json:"description"`
	InputSchema json.RawMessage `json:"inputSchema"`
}
func (d ToolDefinition) Validate() error

// pkg/mcp/router.go
type Router struct { /* immutable ordered tools + lookup map + serverInfo */ }
func NewRouter() *Router
func (r *Router) HandleRequest(raw []byte) (resp []byte, emit bool)
func (r *Router) ToolDefinitions() []ToolDefinition

// pkg/mcp/stdio.go
type StdioOptions struct {
	MaxMessageBytes int
}
func (o StdioOptions) EffectiveMaxBytes() int
func (o StdioOptions) Validate() error
func ServeStdio(in io.Reader, out io.Writer, handler RequestHandler) error
func ServeStdioWithOptions(in io.Reader, out io.Writer, handler RequestHandler, opts StdioOptions) error
```

### 4.3 Frozen Wire & Tool Output JSON Schemas

- **`initialize` Result:**
  ```json
  {"protocolVersion":"2024-11-05","capabilities":{"tools":{"listChanged":false}},"serverInfo":{"name":"jiwa-mcp","version":"0.1.0"}}
  ```
- **`ping` Result:** `{}`
- **`tools/list` Result:** `{"tools":[ ...7 ToolDefinitions in canonical order... ]}` where every `inputSchema` specifies `"type":"object"`, `"properties"`, `"required"`, and `"additionalProperties":false`.
- **`tools/call` Params:** `{"name":"<tool>","arguments":{...},"_meta":{...}}` (`_meta` optional object, `arguments` optional object; unknown keys inside `params` rejected via `DisallowUnknownFields` -> `-32602`).
- **Tool Output Contracts (`content[0].text` JSON when `isError: false`):**
  1. `validate_score`: `{"valid":true,"schemaVersion":"2.0","title":"...","composer":"...","partCount":4,"measureCount":16,"tempoBpm":84,"timeSignature":{"beats":4,"beatType":4},"keySignature":{"fifths":-3,"mode":"major"},"parts":[{"partId":"p_1","name":"Soprano","shortName":"S","role":"soprano","staffCount":1}]}`
  2. `lint_score`: `{"packId":"choral","packName":"Choral (SATB)","builtIn":true,"diagnosticCount":0,"diagnostics":[]}`
  3. `dispatch_commands`: `{"score":{...},"changed":true,"appliedCount":2,"affectedMeasureIds":["m_1"],"createdEventIds":["ev_99"],"diagnostics":[]}`
  4. `compile_playback`: Exact `playback.MarshalPlan(plan)` output (`scoreRevision`, `tempoBpm`, `totalDurationBeat`, `totalDurationSec`, `partTimbres`, `events`, `playheadSpans`, `measureSpans`).
  5. `encode_rehearsal_link`: `score.RehearsalLinkEncodeResult` (`{"ok":true,"hash":"#s=1...&mode=rehearse&focus=all","charLength":...}`).
  6. `import_musicxml`: `musicxml.ImportResult` (`{"ok":true,"score":{...},"warnings":[...]}`).
  7. `export_musicxml`: `{"xml":"<?xml version=\"1.0\" ...><score-partwise ...>","byteLength":...}`.

---

## 5. 12-Factor App / Agent Compliance

| Factor | Domain-Level Enforcement in `mcp-core-router` |
| :--- | :--- |
| **Dependencies (II)** | Zero external Go modules (`go.mod` frozen); stdlib-only packages already linked into `jiwa-wasm` |
| **Config (III)** | Zero environment variables, global mutable state, or filesystem reads inside `pkg/mcp` |
| **Stateless Processes (VI)** | `Router` is immutable after `NewRouter()`; `dispatch_commands` creates and discards a fresh `session.Session` per invocation |
| **Disposability & Bounds (IX)** | `32 MiB` frame ceiling with `O(1)` oversized drain, `1024`-command ceiling, pre-decode `16 MiB` base64 bound, defensive `recover()` returning `-32603` |
| **Dev/Prod Parity (X)** | Identical `pkg/mcp.Router` and `MarshalCompact` run natively (CLI/tests) and under `GOOS=js GOARCH=wasm` |
| **Deterministic Agent Contracts (XI)** | Complete JSON Schema `inputSchema` for all 7 tools, explicit `isError`, typed `score.DomainError` JSON payloads, zero HTML escaping, silent notifications |

---

## 6. Domain Design Patterns & Behavioral Richness

Every exported struct in `pkg/mcp` owns its invariants and behavior (zero anemic `0`-method structs):

- **Value Objects (`RequestID`, `RPCError`, `RPCRequest`, `RPCResponse`, `ToolContent`, `ToolCallResult`, `ToolDefinition`, `StdioOptions`):**
  - `RequestID` encapsulates polymorphic JSON-RPC ID presence vs. explicit `null` (`UnmarshalJSON`, `MarshalJSON`, `Validate`, `IsNull`, `ResponseRaw`).
  - `RPCRequest` validates JSON-RPC `2.0` envelope and notification semantics (`IsNotification`, `Validate`, `EffectiveResponseID`).
  - `RPCResponse` owns compact zero-HTML-escaping serialization (`MarshalCompact`, `IsError`).
  - `RPCError`, `ToolContent`, `ToolCallResult`, `ToolDefinition`, and `StdioOptions` each validate their own invariants (`Validate`, `Error`/`IsProtocolError`, `EffectiveMaxBytes`).
- **Strategy / Command (`Tool` interface + 7 stateless tool structs):**
  - Each of the 7 tools (`validateScoreTool`, `lintScoreTool`, `dispatchCommandsTool`, `compilePlaybackTool`, `encodeRehearsalLinkTool`, `importMusicXMLTool`, `exportMusicXMLTool`) implements the 2-method `Tool` interface (`Definition()`, `Execute(rawArgs)`), avoiding a monolithic `switch` statement and keeping every tool cohesive and independently testable.
- **Immutable Router / Factory (`Router`, `NewRouter()`):**
  - `NewRouter()` registers all 7 `Tool` strategies once in fixed canonical order into an immutable slice and lookup map, exposing `HandleRequest(raw)` (implementing `RequestHandler`) and `ToolDefinitions()` (defensive copy).
- **Consumer-Owned Port (`RequestHandler`):**
  - `ServeStdio` / `ServeStdioWithOptions` (and Wave 2B's `MCPBridgeHandler`) depend solely on the 1-method `RequestHandler` interface (DIP + ISP `<= 4`), enabling clean stub/fake testing of stdio framing without coupling to concrete router internals.
