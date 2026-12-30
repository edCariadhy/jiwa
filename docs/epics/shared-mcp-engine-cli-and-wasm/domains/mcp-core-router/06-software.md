# 06. Software Implementation Report — `mcp-core-router` (`shared-mcp-engine-cli-and-wasm`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `mcp-core-router` (Wave 1)  
> **Status:** Complete — Ready for Tier 2 Tech Lead review (`bizwf handoff`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md)

---

## Summary

Implemented Jiwa's stateless, stdlib-only MCP `2024-11-05` JSON-RPC 2.0 router, canonical 7-tool catalog, and bounded `32 MiB` `O(1)`-drain stdio framing adapter under `pkg/mcp/`. Zero edits were made to `pkg/core/**`, `cmd/**`, `web/**`, `go.mod`, `go.sum`, or `docs/ontology.cue`.

---

## Delivered Files & Line Counts (`<= 500` LOC Ratchet)

| File | LOC | Responsibility |
| :--- | :---: | :--- |
| `pkg/mcp/protocol.go` | `387` | Protocol constants, 1-method `RequestHandler` port, `RequestID`, `RPCError`, `RPCRequest`, `RPCResponse`, `ToolContent`, `ToolCallResult`, `MarshalCompact` (`SetEscapeHTML(false)`), `MarshalErrorResponse`, strict single-JSON-value frame parser |
| `pkg/mcp/schemas.go` | `189` | `ToolDefinition`, 2-method `Tool` Strategy port, canonical 7-tool JSON Schema `inputSchema` definitions (`additionalProperties: false`), wire DTOs, strict argument decoders (`DisallowUnknownFields`) |
| `pkg/mcp/tools.go` | `475` | All 7 stateless `Tool` implementations delegating to `pkg/core/{score,session,lint,playback,musicxml}` with atomic rollback, zero-float `rate` validation, default `humanize: true`, and pre-decode `.mxl` bounds |
| `pkg/mcp/router.go` | `198` | Immutable, concurrency-safe `Router`, `NewRouter()`, defensive panic recovery (`-32603`), stateless dispatch for `initialize`, `notifications/*`, `ping`, `tools/list`, and `tools/call` |
| `pkg/mcp/stdio.go` | `152` | `StdioOptions`, `ServeStdio`, `ServeStdioWithOptions` using 64 KiB `bufio.ReaderSize`/`WriterSize`, `ReadSlice('\n')`, CRLF/EOF handling, `O(1)` oversized drain, and per-line flush |
| `pkg/mcp/router_test.go` | `401` | `TestRouterFraming` (`AC1-01..07`, `AC1-B01..B11`, value-object methods, panic recovery, concurrent `-race`), `TestMCPDiscovery` (`AC2-01..04`, `AC2-B01..B04`), `TestTwoTierErrors` (`AC3-01..13`, `AC3-D01..D03`) |
| `pkg/mcp/tools_test.go` | `369` | `TestToolsGoldenParity` (`AC-4` across *Abide With Me*, v1.0 upgrade, and synthesized `.mxl`), `TestToolInvariants` (`AC5-01..09`) |
| `pkg/mcp/stdio_test.go` | `232` | `TestStdioFraming` (`AC7-01..07` including `corelli-op3no1-grave.xml` `> 64 KiB`, split CRLF, `io.Pipe()` flush, `70 KiB` oversized `O(1)` drain recovery, exact `maxBytes`+CRLF, write-error propagation) |

---

## Task Checklist (`05b-tasks.md`)

- **`MCP-01` (Protocol Value Objects, ISP Port & Compact Marshaler):** Done (`pkg/mcp/protocol.go`).
- **`MCP-02` (Canonical 7-Tool JSON Schemas & `Tool` Strategy Port):** Done (`pkg/mcp/schemas.go`).
- **`MCP-03` (Pure Stateless Tool Handlers over `pkg/core/*`):** Done (`pkg/mcp/tools.go`).
- **`MCP-04` (Stateless MCP `2024-11-05` JSON-RPC 2.0 Router):** Done (`pkg/mcp/router.go`).
- **`MCP-05` (Bounded O(1)-Drain Stdio Framing Adapter):** Done (`pkg/mcp/stdio.go`).
- **`MCP-06` (Framing, Discovery, Errors, Golden Parity, Invariants, Stdio & Race Tests):** Done (`pkg/mcp/{router,tools,stdio}_test.go`).
- **`MCP-07` (Purity, Zero-Float, Stdlib Hygiene, Ontology & Scope Gate):** Done — all checks green (note on `os`/`syscall/js` transitive WASM runtime deps below).

---

## Refactor Note During Verification

- Initial `pkg/mcp/tools.go` measured `556` LOC (`> 500` LOC domain ratchet). Moved the unexported wire DTO structs (`partSummary`, `validateScoreOutput`, `lintScoreOutput`, `dispatchCommandsOutput`, `exportMusicXMLOutput`, `rehearsalLoopArg`) and strict argument helpers (`decodeStrictArgs`, `requireInlineScore`) into `pkg/mcp/schemas.go`, bringing `tools.go` down to `475` LOC and `schemas.go` to `189` LOC while keeping every function `<= 40` LOC.
- Fixed test command wire names from struct names (`SetTempoCommand`, `PutEventCommand`) to canonical `score.CommandKind` values (`SetTempo`, `PutEvent`), and built the oversized `mxlBase64` test JSON via `strings.Builder`.

---

## Verification Evidence

- **Go Vet & Race Tests (`pkg/mcp`, `pkg/core`, `cmd`):**
  - `go test -race -count=1 ./pkg/core/... ./cmd/...` -> **PASS** (`pkg/core`..`session`, `cmd/jiwa-cli`, `cmd/jiwa-wasm` all green).
  - `go vet ./pkg/mcp/... && go test -race -count=1 ./pkg/mcp/...` (re-run after `tools.go`/`schemas.go` refactor) -> **PASS** (`4.563s`, 0 races, all `TestRouterFraming`, `TestMCPDiscovery`, `TestTwoTierErrors`, `TestToolsGoldenParity`, `TestToolInvariants`, and `TestStdioFraming` subtests green).
- **WASM Cross-Build:** `GOOS=js GOARCH=wasm go build ./pkg/mcp/...` -> **PASS** (exit `0`).
- **Zero-Float Check:** `grep -rnE '\bfloat(32|64)\b' pkg/mcp/protocol.go pkg/mcp/schemas.go pkg/mcp/tools.go pkg/mcp/router.go pkg/mcp/stdio.go` -> **0 matches**.
- **Direct Import Hygiene (`GOOS=js GOARCH=wasm`):**
  - Direct imports of `pkg/mcp`: `bufio`, `bytes`, `encoding/base64`, `encoding/json`, `errors`, `fmt`, `io`, `strings`, plus `pkg/core/{lint,measure,musicxml,note,playback,score,session}` — **zero** direct `regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`, `os`, `os/exec`, or `syscall/js`.
  - **Note on transitive deps:** `GOOS=js GOARCH=wasm go list -deps ./pkg/mcp` lists **zero** forbidden heavy stdlib packages (`regexp`, `net`, `net/http`, `crypto/*`, `text/template`, `html/template`, `compress/gzip`, `log/slog`, `flag`, `os/exec`). Go's own `js/wasm` stdlib runtime transitively includes `os` and `syscall/js` (identical to existing `pkg/core/musicxml`, confirmed directly).
- **Ontology Check:** `bizwf ontology check --json` -> `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":186,"diagnostics":null}`.
- **Protected Path Diff Check:** `git diff --name-only -- pkg/core/ go.mod go.sum docs/ontology.cue` -> **empty**.
- **Craft Invariants:** Every exported struct carries `>= 1` receiver method; exported interfaces stay `<= 2` methods (`RequestHandler`: 1, `Tool`: 2); every production file is `<= 475` LOC; every production function is `<= 40` LOC.
