# 03c. Independent Test Plan & Fixtures — `shared-mcp-engine-cli-and-wasm`

> **Epic:** `shared-mcp-engine-cli-and-wasm` (Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: human`)  
> **Author:** QA Agent (Black-Box Independence — zero inspection of `internal/adapters/*` or `src/*`)  
> **Target Consumer:** `SEiT` (`07-working-tool.md`) and Domain `SWE` verification gates

---

## Coverage Matrix (`AC-1` – `AC-12`)

| AC | Domain | Scope | Primary Mutant Killed | SEiT Oracle Command |
| :--- | :--- | :--- | :--- | :--- |
| **AC-1** | `mcp-core-router` | JSON-RPC 2.0 framing, polymorphic `id`, notifications | Conflating `"id": null` with omitted `id`; replying to notifications; accepting batches | `go test -race -count=1 -run TestRouterFraming ./pkg/mcp/...` |
| **AC-2** | `mcp-core-router` | `initialize`, `ping`, `tools/list` & schemas | Missing/reordered tools; missing `additionalProperties: false`; wrong protocol version | `go test -race -count=1 -run TestMCPDiscovery ./pkg/mcp/...` |
| **AC-3** | `mcp-core-router` | Two-tier protocol (`-32602`) vs domain (`isError: true`) errors | Returning `-32602` for domain failures or `isError: true` for schema errors | `go test -race -count=1 -run TestTwoTierErrors ./pkg/mcp/...` |
| **AC-4** | `mcp-core-router` | 7-tool golden parity & zero HTML escaping | `json.Marshal` escaping `&`, `<`, `>`; missing `isError: false`; v1.0 decode failure | `go test -race -count=1 -run TestToolsGoldenParity ./pkg/mcp/...` |
| **AC-5** | `mcp-core-router` | Subtle tool invariants & atomic rollback | `humanize` defaulting to `false`; `rate: 0` bypassing validation; partial batch commit | `go test -race -count=1 -run TestToolInvariants ./pkg/mcp/...` |
| **AC-6** | `cli-mcp-stdio` | `jiwa-cli mcp` arity & existing CLI regressions | Extra args accepted; error written to `stdout`; existing subcommands broken | `go test -race -count=1 ./cmd/jiwa-cli/...` |
| **AC-7** | `cli-mcp-stdio` | `> 64 KiB` stdio framing, CRLF, EOF, O(1) drain | `bufio.Scanner` 64 KiB truncation; stream desync after oversized line; pipe deadlock | `go test -race -count=1 -run TestStdioFraming ./pkg/mcp/... ./cmd/jiwa-cli/...` |
| **AC-8** | `wasm-mcp-bridge` | Host-testable WASM bridge & session isolation | Build-tag hiding tests; mutating `BridgeHandler` state/history/rulePack | `go test -race -count=1 ./cmd/jiwa-wasm/...` |
| **AC-9** | `wasm-mcp-bridge` | `__jiwaMcp` export, mount order & disposal | Mounting `__jiwaCore` before `__jiwaMcp`; post-dispose panic; leaking `js.Func` | `go test -race -count=1 -run TestMCPBridgeLifecycle ./cmd/jiwa-wasm/...` + source check |
| **AC-10** | Cross-domain | Purity, zero-float, zero core churn & race safety | Introducing `float32`/`float64` in `pkg/mcp`; editing `pkg/core/**` or `go.mod` | `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...` + import/diff check |
| **AC-11** | `wasm-mcp-bridge` | WASM gzip budget (`< 2.5 MB`) & dep hygiene | Linking `regexp`/`net`/`crypto/*`/etc.; gzipped binary `>= 2,621,440` bytes | `GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm` + build & `gzip -9` check |
| **AC-12** | Cross-domain | Oracle milestone (`>= 4/7`) & allowed paths | Regression on Checks 1, 3, 4, 5; edits outside allowed Charter paths | `./scripts/goal-agent-mcp-oracle.sh` + `git diff --name-only` |

---

## Global Pre-Flight & Shared Invariants

1. **Zero HTML escaping:** Every JSON wire response from `pkg/mcp` must be checked as raw bytes (`string(resp)`) for absence of `\u0026`, `\u003c`, and `\u003e`.
2. **Deterministic canonical output:** Repeated identical calls to `Router.HandleRequest` must return byte-identical output across goroutines and runs.
3. **Shared payload ceiling:** `pkg/mcp.MaxMCPMessageBytes == 33554432` (`32 << 20`).
4. **Allowed Charter paths only:** Only `pkg/mcp/**`, `cmd/**`, and `docs/epics/**` may be modified.

---

## Acceptance Criteria Test Fixtures (`AC-1` – `AC-12`)

### AC-1 — JSON-RPC 2.0 Framing, Polymorphic `id` & Notifications

**Verification Oracle:**
```bash
go test -race -count=1 -v -run TestRouterFraming ./pkg/mcp/...
```

#### Deterministic Input/Output Fixtures

| Case ID | Input JSON | Expected Output / Behavior |
| :--- | :--- | :--- |
| `AC1-01` | `{"jsonrpc":"2.0","id":1,"method":"ping"}` | `ok=true`, `{"jsonrpc":"2.0","id":1,"result":{}}` |
| `AC1-02` | `{"jsonrpc":"2.0","id":"req-abc","method":"ping"}` | `ok=true`, `{"jsonrpc":"2.0","id":"req-abc","result":{}}` |
| `AC1-03` | `{"jsonrpc":"2.0","id":null,"method":"ping"}` | `ok=true`, `{"jsonrpc":"2.0","id":null,"result":{}}` (explicit `null` echoed, NOT treated as notification) |
| `AC1-04` | `{"jsonrpc":"2.0","method":"notifications/initialized"}` | `ok=false`, `resp=nil` (0 bytes emitted) |
| `AC1-05` | `{"jsonrpc":"2.0","method":"notifications/unknown","params":{}}` | `ok=false`, `resp=nil` (0 bytes emitted) |
| `AC1-06` | `{"jsonrpc":"2.0","method":"unknown/no-id"}` | `ok=false`, `resp=nil` (omitted `id` is a notification) |
| `AC1-07` | `{"jsonrpc":"2.0","id":9,"method":"nonexistent/method"}` | `ok=true`, `error.code == -32601`, `id == 9` |

#### Boundary & Mutant-Killing Cases

| Case ID | Input JSON | Expected Error Code | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC1-B01` | `[{"jsonrpc":"2.0","id":1,"method":"ping"}]` | `-32600` (`id: null`) | Accepts batch array instead of single object |
| `AC1-B02` | `{"jsonrpc":"1.0","id":1,"method":"ping"}` | `-32600` (`id: 1`) | Skips `jsonrpc == "2.0"` check |
| `AC1-B03` | `{"jsonrpc":"2.0","id":1,"method":""}` | `-32600` (`id: 1`) | Allows empty method string |
| `AC1-B04` | `{"jsonrpc":"2.0","id":true,"method":"ping"}` | `-32600` (`id: null`) | Accepts boolean `id` |
| `AC1-B05` | `{"jsonrpc":"2.0","id":[1],"method":"ping"}` | `-32600` (`id: null`) | Accepts array `id` |
| `AC1-B06` | `{"jsonrpc":"2.0","id":{"a":1},"method":"ping"}` | `-32600` (`id: null`) | Accepts object `id` |
| `AC1-B07` | `{"jsonrpc":"2.0","id":5,"method":"notifications/initialized"}` | `-32600` (`id: 5`) | Allows `id` on `notifications/*` |
| `AC1-B08` | `{"jsonrpc":"2.0","id":1,"method":"ping"` (truncated) | `-32700` (`id: null`) | Returns `-32600` instead of `-32700` on bad JSON |
| `AC1-B09` | `{"jsonrpc":"2.0","id":1,"method":"ping"}{"extra":1}` | `-32700` (`id: null`) | Fails to reject trailing JSON tokens |
| `AC1-B10` | `""` or `"   \t  "` | `-32700` (`id: null`) | Panics or returns silent `ok=false` on direct `HandleRequest` |
| `AC1-B11` | `42` or `"hello"` or `null` (non-object root) | `-32600` (`id: null`) | Returns `-32700` for valid non-object JSON root |

---

### AC-2 — MCP Discovery & Complete `inputSchema`

**Verification Oracle:**
```bash
go test -race -count=1 -v -run TestMCPDiscovery ./pkg/mcp/...
```

#### Deterministic Input/Output Fixtures

| Case ID | Input JSON | Expected Output |
| :--- | :--- | :--- |
| `AC2-01` | `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"qa","version":"1.0"}}}` | `result.protocolVersion == "2024-11-05"`, `result.capabilities.tools.listChanged == false`, `result.serverInfo.name != ""`, `result.serverInfo.version != ""` |
| `AC2-02` | `{"jsonrpc":"2.0","id":2,"method":"initialize"}` | Same valid `initialize` response (stateless; params optional) |
| `AC2-03` | `{"jsonrpc":"2.0","id":3,"method":"ping"}` | `result == {}` (no prior `initialize` required) |
| `AC2-04` | `{"jsonrpc":"2.0","id":4,"method":"tools/list"}` | `result.tools` length `== 7`, exact order: `["validate_score","lint_score","dispatch_commands","compile_playback","encode_rehearsal_link","import_musicxml","export_musicxml"]` |

#### Boundary & Mutant-Killing Cases

| Case ID | Check | Mutant Killed |
| :--- | :--- | :--- |
| `AC2-B01` | Every tool in `tools/list` has non-empty `name`, `description`, and `inputSchema` with `type == "object"` and `additionalProperties == false` | Missing schema constraint allowing silent unknown keys |
| `AC2-B02` | Calling `tools/list` twice returns byte-identical JSON | Non-deterministic map iteration ordering |
| `AC2-B03` | Calling `tools/call` without prior `initialize` or `notifications/initialized` still succeeds | Hidden stateful handshake gate breaking WASM/stateless callers |
| `AC2-B04` | `tools/list` with `{"cursor":"invalid"}` or omitted `params` does not panic | Nil pointer dereference on optional `params` |

---

### AC-3 — Two-Tier Protocol (`-32602`) vs. Domain Error (`isError: true`) Contract

**Verification Oracle:**
```bash
go test -race -count=1 -v -run TestTwoTierErrors ./pkg/mcp/...
```

#### Tier 1 (`-32602` Invalid Params) Fixtures

| Case ID | Input `tools/call` (wrapped in JSON-RPC 2.0 `id: 1`) | Expected Error | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC3-01` | `params: "not-an-object"` | `-32602` | Ignores non-object `params` |
| `AC3-02` | `params: {"name":"unknown_tool","arguments":{}}` | `-32602` | Returns `-32601` or `isError: true` for unknown tool |
| `AC3-03` | `params: {"name":"validate_score","arguments":"bad"}` | `-32602` | Ignores non-object `arguments` |
| `AC3-04` | `params: {"name":"validate_score","arguments":{"score":{},"bogus":1}}` | `-32602` | Silently drops unknown top-level arg key |
| `AC3-05` | `params: {"name":"validate_score","arguments":{}}` | `-32602` | Missing required `score` |
| `AC3-06` | `params: {"name":"validate_score","arguments":{"score":null}}` | `-32602` | Accepts `null` for required `score` |
| `AC3-07` | `params: {"name":"validate_score","arguments":{"score":"{\"a\":1}"}}` | `-32602` | Accepts stringified JSON instead of inline object |
| `AC3-08` | `params: {"name":"dispatch_commands","arguments":{"score":{},"commands":[]}}` | `-32602` | Allows empty `commands: []` |
| `AC3-09` | `params: {"name":"dispatch_commands","arguments":{"score":{},"commands":[/* 1025 items */]}}` | `-32602` | Misses `> 1024` command ceiling |
| `AC3-10` | `params: {"name":"compile_playback","arguments":{"score":{},"revision":-1}}` | `-32602` | Allows negative `revision` |
| `AC3-11` | `params: {"name":"lint_score","arguments":{"score":{},"pack":"choral","customJson":"{}"}}` | `-32602` | Misses `pack` XOR `customJson` mutual exclusion |
| `AC3-12` | `params: {"name":"import_musicxml","arguments":{}}` | `-32602` | Misses required `xml` XOR `mxlBase64` |
| `AC3-13` | `params: {"name":"import_musicxml","arguments":{"xml":"<score-partwise/>","mxlBase64":"UEsDB"}}` | `-32602` | Allows both `xml` and `mxlBase64` |

#### Tier 2 (`result.isError: true`) Fixtures

| Case ID | Input `tools/call` | Expected Output |
| :--- | :--- | :--- |
| `AC3-D01` | `validate_score` with `{"score":{"notAScore":true}}` | JSON-RPC `result` (no `error`), `result.isError == true`, `result.content[0].type == "text"`, `text` parses as JSON containing `DomainError` `code` and `message` |
| `AC3-D02` | `lint_score` with valid score + `pack: "does-not-exist"` | `result.isError == true` with `DomainError` JSON in `content[0].text` |
| `AC3-D03` | `import_musicxml` with `{"xml":"<invalid/>"}` | `result.isError == true` with `DomainError` JSON in `content[0].text` |

---

### AC-4 — 7-Tool Functional Parity & Zero HTML Escaping

**Verification Oracle:**
```bash
go test -race -count=1 -v -run TestToolsGoldenParity ./pkg/mcp/...
```

#### Golden Fixture Sources

- **Primary 4-part hymn:** `web/src/editor/adapters/demoAbideWithMe.json` (`~53.4 KiB`)
- **v1.0 schema score:** Minimal inline v1.0 JSON score (validates transparent v1.0 → v2.0 upgrade)
- **Real `.mxl` archive:** Synthesized in-test ZIP with `META-INF/container.xml` pointing to a valid MusicXML rootfile, encoded with `base64.StdEncoding`

#### Deterministic Parity Assertions (All 7 Tools)

| Tool | Expected Output Parity Assertion | Raw Wire Escaping Check |
| :--- | :--- | :--- |
| `validate_score` | `result.isError == false`; `content[0].text` matches `valid: true`, `schemaVersion`, `title`, `composer`, `partCount`, `measureCount`, `tempoBpm`, `timeSignature`, `keySignature`, `parts` | No `\u0026`, `\u003c`, `\u003e` |
| `lint_score` | `result.isError == false`; default `pack` is `"choral"`; `diagnostics` is `[]` (non-nil JSON array), `diagnosticCount == 0` on clean hymn | Literal `>=` if present in diagnostic text |
| `dispatch_commands` | `result.isError == false`; returns upgraded v2.0 `score`, `changed: true`, `appliedCount`, `affectedMeasureIds`, `createdEventIds`, `diagnostics` | No HTML escaping |
| `compile_playback` | `result.isError == false`; `content[0].text` byte-identical to `playback.MarshalPlan` | No HTML escaping |
| `encode_rehearsal_link` | `result.isError == false`; `ok: true`, `hash` contains literal `&` (e.g. `&mode=rehearse&focus=all`), `charLength == len(hash)` | MUST contain literal `&`, zero `\u0026` |
| `import_musicxml` | `result.isError == false`; both `xml` and `.mxl` `mxlBase64` return `ok: true`, valid `score`, sorted `warnings` | No HTML escaping |
| `export_musicxml` | `result.isError == false`; `xml` contains literal `<score-partwise`, `byteLength == len(xml)` | MUST contain literal `<` and `>`, zero `\u003c`/`\u003e` |

---

### AC-5 — Subtle Tool Invariants & Atomic Rollback

**Verification Oracle:**
```bash
go test -race -count=1 -v -run TestToolInvariants ./pkg/mcp/...
```

| Case ID | Tool | Input Payload | Expected Outcome | Mutant Killed |
| :--- | :--- | :--- | :--- | :--- |
| `AC5-01` | `compile_playback` | `humanize` omitted vs `humanize: null` vs `humanize: true` vs `humanize: false` | Omitted == `null` == `true`; output differs from `false` | Go zero-value `bool` defaulting `humanize` to `false` |
| `AC5-02` | `encode_rehearsal_link` | `rate: 0` | `result.isError == true`, `DomainError.code == ErrInvalidTempo` | Bypassing validation when `RateBps == 0` |
| `AC5-03` | `encode_rehearsal_link` | `rate: 0.00001` | `result.isError == true`, `DomainError.code == ErrInvalidTempo` | Truncating sub-bps rate to 0 without error |
| `AC5-04` | `encode_rehearsal_link` | `rate: 0.5` and `rate: 1.25` | `result.isError == false` (boundary inclusive) | Off-by-one `<` / `>` bound error |
| `AC5-05` | `dispatch_commands` | `commands: [validCmd, overflowingInvalidCmd]` | `result.isError == true`, `DomainError.message` prefixed with `"command[1]: "`, preserves `code` & `overflow`; original caller score untouched | Partial commit or swallowed command index |
| `AC5-06` | `dispatch_commands` | Valid nested `BatchCommand` inside `commands` | `result.isError == false`, applied cleanly | Using `score.BatchCommand` wrapper hitting nesting cap |
| `AC5-07` | `import_musicxml` | `mxlBase64` whose `DecodedLen > 16 MiB` | `result.isError == true` (rejected BEFORE base64 decoding) | Unbounded heap allocation in WASM |
| `AC5-08` | `import_musicxml` | `mxlBase64` decoding to plain text (not ZIP magic `PK\x03\x04`) | `result.isError == true`, `code == ErrUnsupportedMusicXML` | Passing non-ZIP bytes to ZIP reader |
| `AC5-09` | `import_musicxml` | `xml` starting with `PK\x03\x04` (ZIP magic) | `result.isError == true`, `code == ErrUnsupportedMusicXML` | Accepting binary ZIP payload in `xml` field |

---

### AC-6 — `jiwa-cli mcp` Arity & Zero CLI Regression

**Verification Oracle:**
```bash
go test -race -count=1 ./cmd/jiwa-cli/...
```

| Case ID | Command | Stdin | Expected Exit | Stdout | Stderr |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `AC6-01` | `jiwa-cli mcp` | empty (`EOF`) | `0` | `""` (0 bytes) | `""` (0 bytes) |
| `AC6-02` | `jiwa-cli mcp extra` | empty | `1` | `""` | JSON `DomainError` with `code == ErrInvalidTarget` |
| `AC6-03` | `jiwa-cli mcp -` | empty | `1` | `""` | JSON `DomainError` with `code == ErrInvalidTarget` |
| `AC6-04` | `jiwa-cli mcp --` | empty | `1` | `""` | JSON `DomainError` with `code == ErrInvalidTarget` |
| `AC6-05` | `jiwa-cli mcp --port` | empty | `1` | `""` | JSON `DomainError` with `code == ErrInvalidTarget` |
| `AC6-06` | `jiwa-cli` (no args) | empty | `!= 0` | `""` | Usage error |
| `AC6-07` | Existing 8 subcommands missing arg | empty | Unchanged from baseline | Unchanged | Unchanged |

---

### AC-7 — Large-Payload (`> 64 KiB`) Stdio Framing & Recovery

**Verification Oracle:**
```bash
go test -race -count=1 -v -run TestStdioFraming ./pkg/mcp/... ./cmd/jiwa-cli/...
```

| Case ID | Input Stream | Expected Behavior | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC7-01` | Single-line `import_musicxml` containing `testdata/corpus/chamber/corelli-op3no1-grave.xml` (`> 100 KiB` JSON-escaped) | Returns single valid JSON-RPC response line with `isError: false` | `bufio.Scanner` `64 KiB` token limit truncation |
| `AC7-02` | CRLF-terminated frames (`\r\n`), including `\r\n` split across buffer boundary | Parsed cleanly without trailing `\r` parse errors | Naive `TrimSuffix(line, "\n")` leaving `\r` |
| `AC7-03` | Blank / whitespace-only lines (`"\n   \t\r\n"`) | Silently skipped (0 bytes emitted) | Emitting `-32700` for blank lines |
| `AC7-04` | Final valid JSON-RPC request lacking trailing `\n` before `io.EOF` | Processed and response written before exiting `0` | Dropping final unterminated frame |
| `AC7-05` | Notification line followed by `ping` over `io.Pipe()` | 0 bytes written for notification; `ping` response flushed immediately before stdin closes | Buffered output deadlock on interactive pipe |
| `AC7-06` | Line exceeding `maxBytes` (e.g., `maxBytes: 1024`, input `2048` bytes no newline until end) followed by valid `ping` | Emits one `-32600` (`id: null`) response for oversized line, drains remaining bytes to `\n`, then processes subsequent `ping` cleanly | OOM allocation or stream desync after oversized line |
| `AC7-07` | Writer returning `io.ErrClosedPipe` / write error | `ServeStdioWithOptions` returns non-nil error; CLI exits `1` | Silently ignoring stdout write failures |

---

### AC-8 — Host-Testable WASM MCP Bridge & Session Isolation

**Verification Oracle:**
```bash
go test -race -count=1 ./cmd/jiwa-wasm/...
```

| Case ID | Scenario | Expected Outcome | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC8-01` | Run `go test -race -count=1 ./cmd/jiwa-wasm/...` on host OS (no `js/wasm` tags) | `mcp_bridge.go` compiles and all tests execute on host | Hiding bridge logic behind `//go:build js && wasm` |
| `AC8-02` | `MCPBridgeHandler.HandleRequest` with all 7 tools | Returns `isError: false` matching `pkg/mcp.Router` byte-for-byte | Divergent WASM vs CLI routing |
| `AC8-03` | Valid notification JSON string | Returns `""` (empty string) | Returning `"null"` or `"{}"` |
| `AC8-04` | Empty, whitespace-only, or malformed JSON string | Returns JSON-RPC `-32700` (`id: null`) | Returning empty string or panicking |
| `AC8-05` | Payload exceeding `MaxMCPMessageBytes` | Returns JSON-RPC `-32600` (`id: null`) | Passing oversized payload to router |
| `AC8-06` | Load score & rule pack in `BridgeHandler`, execute `dispatch_commands` + `lint_score` via `MCPBridgeHandler` | `BridgeHandler`'s active score, `HistoryMeta`, and `activePack` are byte-identical before and after | Shared mutable session state between editor and MCP bridge |

---

### AC-9 — WASM Global Export, Mount Order & Clean Disposal

**Verification Oracle:**
```bash
go test -race -count=1 -v -run TestMCPBridgeLifecycle ./cmd/jiwa-wasm/... && grep -n "__jiwaMcp\|__jiwaCore\|dispose" cmd/jiwa-wasm/main.go
```

| Case ID | Check | Expected Behavior |
| :--- | :--- | :--- |
| `AC9-01` | Mount order in `cmd/jiwa-wasm/main.go` | `globalThis.__jiwaMcp` is set strictly **before** `globalThis.__jiwaCore` (prevents polling race with `BrowserWasmLoader`) |
| `AC9-02` | Argument type & O(1) length guard | Guards disposal first; rejects missing, `undefined`, `null`, non-string with `-32600`; checks `objectCtor.Invoke(arg).Get("length").Int()` before copying to Go memory |
| `AC9-03` | Cleanup in `dispose()` | Releases `handleMcpRequest` `js.Func`, calls `mcpHandler.Dispose()`, deletes both `__jiwaMcp` and `__jiwaCore` |
| `AC9-04` | Post-dispose `MCPBridgeHandler.HandleRequest` | Returns deterministic JSON-RPC `-32603` error without panicking (safe on repeated calls) |

---

### AC-10 — Purity, Zero-Float & Race Safety

**Verification Oracle:**
```bash
go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/... && ! grep -rnE '\bfloat(32|64)\b' pkg/mcp/ && git diff --stat -- pkg/core/ go.mod go.sum
```

- `go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/...` exits `0` with zero race warnings.
- `pkg/mcp/**` contains zero `float32`/`float64` tokens.
- `pkg/mcp/**` imports only Go stdlib and `pkg/core/{lint,musicxml,playback,score,session}`.
- `git diff --stat -- pkg/core/ go.mod go.sum` is empty (0 lines changed).

---

### AC-11 — WASM Gzip Budget & Dependency Hygiene

**Verification Oracle:**
```bash
! GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm | grep -E '^(regexp|net|net/http|crypto/|text/template|html/template|compress/gzip|log/slog|flag)$' && GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm && gzip -9 -c /tmp/jiwa-core.wasm | wc -c
```

- Zero forbidden heavy stdlib packages linked in `GOOS=js GOARCH=wasm go list -deps ./cmd/jiwa-wasm`.
- Gzipped size strictly `< 2,621,440` bytes (`2.5 MB`).

---

### AC-12 — Oracle Milestone & Charter Proof Gate

**Verification Oracle:**
```bash
./scripts/goal-agent-mcp-oracle.sh && git diff --name-only
```

- At least `4/7` checks pass (`BIZWF_ORACLE_METRIC >= 57.14`):
  - `check:go-core-zero-regression`
  - `check:cli-mcp-stdio-jsonrpc`
  - `check:wasm-mcp-jsonrpc-bridge`
  - `check:web-typecheck-and-unit-tests`
- Every modified tracked file in `git diff --name-only` is under `pkg/mcp/**`, `cmd/**`, or `docs/epics/**`.
