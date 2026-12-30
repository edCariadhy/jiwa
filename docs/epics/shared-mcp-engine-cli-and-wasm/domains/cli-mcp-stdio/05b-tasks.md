# 05b. Implementation Task DAG — `cli-mcp-stdio` (`shared-mcp-engine-cli-and-wasm`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `cli-mcp-stdio` (Wave 2A of 2 — starts after Wave 1 `mcp-core-router` merges onto `main`; runs in parallel with Wave 2B `wasm-mcp-bridge`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/mcp.go` *(sibling file inside `cmd/jiwa-cli/` to keep `main.go <= 500` LOC)*, `cmd/jiwa-cli/main_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `pkg/mcp/**` *(Wave 1)*, `cmd/jiwa-wasm/**` *(Wave 2B)*, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`CMS-01`** | Two-Stage CLI Arity Guard & Fail-Closed `jiwa-cli mcp` Runner | `[]` | `AC-6`, `AC-7`, `AC-10` (`AC6-01..07`) |
| **`CMS-02`** | Arity, Fail-Closed Error Matrix & CLI Regression Tests | `["CMS-01"]` | `AC-6`, `AC-10` (`AC6-01..07`) |
| **`CMS-03`** | Large-Payload (`> 64 KiB`) Stdio Framing & Oracle Parity Tests | `["CMS-02"]` | `AC-7`, `AC-10` (`AC7-01..07`, Oracle Check 3) |
| **`CMS-04`** | Wave 2A Verification Gate: `-race`, Binary Smoke, Ontology & Oracle Check 3 | `["CMS-03"]` | `AC-6`, `AC-7`, `AC-10`, `AC-12` |

> **Wave 1 Precondition Check:** Before starting `CMS-01`, verify Wave 1 `mcp-core-router` (`pkg/mcp`) is present on `main` (`go test -race -count=1 ./pkg/mcp/...`). If `pkg/mcp` is not yet merged, do not stub or duplicate `pkg/mcp`; escalate cleanly via `bizwf block`.

---

## 2. Detailed Task Specifications

### `CMS-01` — Two-Stage CLI Arity Guard & Fail-Closed `jiwa-cli mcp` Runner
- **`deps`:** `[]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main.go` *(modify)*
  - `cmd/jiwa-cli/mcp.go` *(create)*
- **Implementation Requirements:**
  - Create `cmd/jiwa-cli/mcp.go` (in `package main`, importing only stdlib plus `github.com/jiwa/jiwa/pkg/core/score` and `github.com/jiwa/jiwa/pkg/mcp`):
    - Define `MCPCLIOptions` value object with unexported `extraArgs []string` and `maxMessageBytes int`, plus `Validate() error` (rejects any extra argument with `score.NewDomainError(score.ErrInvalidTarget, ...)`, rejects `maxMessageBytes <= 0`) and `StdioOptions() mcp.StdioOptions`.
    - Implement `parseMCPArgs(args []string) (MCPCLIOptions, error)` copying `args`, defaulting `maxMessageBytes` to `mcp.MaxMCPMessageBytes`, and validating before return.
    - Define 1-method consumer-owned port `MCPStdioServer` (`Serve(in io.Reader, out io.Writer, opts mcp.StdioOptions) error`) and concrete adapter `stdioMCPServer` holding `handler mcp.RequestHandler` delegating directly to `mcp.ServeStdioWithOptions(in, out, s.handler, opts)`.
    - Implement `MCPCommandRunner` (`NewMCPCommandRunner(server MCPStdioServer) MCPCommandRunner` and `Run(args []string, stdin io.Reader, stdout, stderr io.Writer) int`):
      - Validate `args` via `parseMCPArgs(args)` first; on error call `writeErr(stderr, err)` and return `1` with zero bytes written to `stdout`.
      - Normalize `nil` `stdin` to `strings.NewReader("")`, `nil` `stdout` to `io.Discard`, and `nil` `stderr` to `io.Discard`.
      - Guard `r.server == nil` defensively (write `ErrInvalidTarget` to `stderr`, return `1`).
      - Invoke `r.server.Serve(stdin, stdout, opts.StdioOptions())`; on non-nil error call `writeErr(stderr, err)` and return `1`; on `nil` return `0`.
    - Implement thin entrypoint `runMCP(args []string, stdin io.Reader, stdout, stderr io.Writer) int` wiring `NewMCPCommandRunner(stdioMCPServer{handler: mcp.NewRouter()}).Run(args, stdin, stdout, stderr)`.
  - Update `run(args []string, stdin io.Reader, stdout, stderr io.Writer) int` in `cmd/jiwa-cli/main.go`:
    - Extract a tiny `cliUsageErr()` helper returning `score.NewDomainError(score.ErrInvalidTarget, "usage: jiwa-cli <validate|replay|compile-playback|lint|import-xml|export-xml|encode-link|decode-link|mcp> [flags] [path|-]")`.
    - Stage 1 guard: `if len(args) < 1 { writeErr(stderr, cliUsageErr()); return 1 }`.
    - Immediate zero-arg route: `if args[0] == "mcp" { return runMCP(args[1:], stdin, stdout, stderr) }`.
    - Stage 2 guard: `if len(args) < 2 { writeErr(stderr, cliUsageErr()); return 1 }` before the existing `switch subcmd` so all 8 legacy subcommands remain untouched.
  - Keep `cmd/jiwa-cli/main.go` `<= 500` LOC, `cmd/jiwa-cli/mcp.go` `<= 150` LOC, every function `<= 50` LOC, nesting `<= 3`, flat early returns, and zero `float32`/`float64` tokens.
- **`oracle`:**
  ```bash
  go build ./cmd/jiwa-cli && go test -race -count=1 ./cmd/jiwa-cli/... && wc -l cmd/jiwa-cli/main.go cmd/jiwa-cli/mcp.go
  ```
- **`done_when`:** `cmd/jiwa-cli` builds cleanly, all existing CLI tests pass under `-race`, `main.go` and `mcp.go` are each strictly `<= 500` LOC, and `jiwa-cli mcp` routes through `pkg/mcp.ServeStdioWithOptions`.

---

### `CMS-02` — Arity, Fail-Closed Error Matrix & CLI Regression Tests
- **`deps`:** `["CMS-01"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main_test.go` *(modify)*
- **Implementation Requirements:**
  - Add `TestCLIMCPArityAndRegression` in `cmd/jiwa-cli/main_test.go` covering every `AC-6` case from `03c-test-fixtures.md`:
    1. **`AC6-01` (Empty stdin EOF):** `run([]string{"mcp"}, strings.NewReader(""), &out, &errBuf)` exits `0` with `out.Len() == 0` and `errBuf.Len() == 0`.
    2. **`AC6-02..AC6-05` (Fail-closed extra arguments):** Table-driven subtests for `["mcp", "extra"]`, `["mcp", "-"]`, `["mcp", "--"]`, and `["mcp", "--port"]` (including `stdin == nil`) assert exit code `1`, `out.Len() == 0`, and valid compact `score.DomainError` JSON on `stderr` with `Code == score.ErrInvalidTarget`.
    3. **`AC6-06` (No args):** `run([]string{}, nil, &out, &errBuf)` exits `1`, `out.Len() == 0`, and `stderr` parses as `score.DomainError{Code: score.ErrInvalidTarget}` containing `"mcp"` in usage text.
    4. **`AC6-07` (Zero regression on all 8 legacy subcommands):** Table-driven check across `validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, and `decode-link` invoked with missing target (`len(args) == 1`) asserting exit `1`, empty `stdout`, and `DomainError{Code: score.ErrInvalidTarget}` on `stderr`.
    5. **`MCPCommandRunner` Unit Tests with Stub `MCPStdioServer`:** Verify `MCPCommandRunner` forwards `mcp.MaxMCPMessageBytes` into `opts.MaxMessageBytes`, maps stub `Serve` errors (e.g., `io.ErrClosedPipe`) to exit `1` + compact `DomainError` JSON on `stderr` with empty `stdout`, and handles `nil` server defensively.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestCLIMCPArityAndRegression' ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All `AC6-01..AC6-07` and `MCPCommandRunner` unit subtests pass under `-race`.

---

### `CMS-03` — Large-Payload (`> 64 KiB`) Stdio Framing & Oracle Parity Tests
- **`deps`:** `["CMS-02"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main_test.go` *(modify)*
- **Implementation Requirements:**
  - Add `TestStdioFraming` in `cmd/jiwa-cli/main_test.go` (matching the exact `-run TestStdioFraming` command in `03c-test-fixtures.md`) covering every `AC-7` fixture plus Oracle Check 3 parity:
    1. **`AC7-01` (`> 64 KiB` Corelli XML import):** Load `testdata/corpus/chamber/corelli-op3no1-grave.xml` (`102,397` B), wrap it in a single-line JSON-RPC `tools/call` for `import_musicxml` (asserting raw line length `> 65536`), run via `run([]string{"mcp"}, ...)`, and assert exit `0`, empty `stderr`, single JSON-RPC response line with `result.isError == false`, and zero HTML escaping (`\u0026`, `\u003c`, `\u003e`).
    2. **`AC7-02` (CRLF framing):** Stream CRLF-terminated (`\r\n`) `ping` and `initialize` requests through `run([]string{"mcp"}, ...)` and verify clean JSON-RPC responses with exit `0`.
    3. **`AC7-03` (Blank/whitespace lines):** Intersperse `"\n   \t\r\n"` blank lines between valid requests and assert zero error lines emitted for blank lines.
    4. **`AC7-04` (Trailing frame without newline before EOF):** Send a valid `ping` JSON line with no trailing `\n` and verify the response is emitted and exit code is `0`.
    5. **`AC7-05` (Interactive `io.Pipe()` flush & silent notification):** Connect `run([]string{"mcp"}, prIn, pwOut, &errBuf)` in a goroutine over `io.Pipe()`; write `notifications/initialized` (no `id`) followed by `ping` (`id: 1`) without closing stdin; assert the first line read from `prOut` is the `ping` response (`id: 1`, `result: {}`) before closing `pwIn` and asserting clean exit `0` (kills pipe-buffering deadlocks and notification leaks).
    6. **`AC7-06` (Oversized line `O(1)` drain recovery):** Run `NewMCPCommandRunner` with a `1024`-byte `maxMessageBytes` override (via `MCPCLIOptions` or test helper wrapping `stdioMCPServer` with `StdioOptions{MaxMessageBytes: 1024}`) against a `2048`-byte oversized line followed by a valid `ping` line; assert response 1 is `-32600` (`id: null`) and response 2 is the clean `ping` response (`id: 2`, `result: {}`) with exit `0`.
    7. **`AC7-07` (Fatal stdout write error):** Pass a failing `io.Writer` returning `io.ErrClosedPipe` to `run([]string{"mcp"}, ...)` with a valid `ping` input; assert exit `1` and compact `DomainError` JSON on `stderr`.
    8. **Oracle Check 3 End-to-End Parity (`demoAbideWithMe.json`):** Stream `initialize` (`id: 1`), `notifications/initialized` (no `id`), `tools/list` (`id: 2`), and `tools/call` `lint_score` (`id: 3`, `web/src/editor/adapters/demoAbideWithMe.json` + `pack: "choral"`) into `run([]string{"mcp"}, ...)`; assert exit `0`, empty `stderr`, exactly `3` response lines, all `7` tools in canonical order, `lint_score` `isError == false` with `diagnosticCount == 0`, and zero HTML escaping.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestStdioFraming' ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All `AC7-01..AC7-07` and Oracle Check 3 parity subtests pass under `-race` with zero flakes or deadlocks.

---

### `CMS-04` — Wave 2A Verification Gate: `-race`, Binary Smoke, Ontology & Oracle Check 3
- **`deps`:** `["CMS-03"]`
- **`blast_radius`:**
  - Verification only (no code edits unless fixing a failing gate within `cmd/jiwa-cli/{main.go,mcp.go,main_test.go}`).
- **Implementation Requirements:**
  - Run full Go race suite across `pkg/core`, `pkg/mcp`, and `cmd/jiwa-cli`.
  - Verify zero `float32`/`float64` in `cmd/jiwa-cli/mcp.go` and verify non-test file LOC ceilings (`cmd/jiwa-cli/main.go <= 500`, `cmd/jiwa-cli/mcp.go <= 500`).
  - Run `bizwf ontology check --json` and confirm `status: ok` with `0` diagnostics.
  - Verify `git diff --name-only` stays strictly inside `cmd/jiwa-cli/` (plus `docs/epics/shared-mcp-engine-cli-and-wasm/domains/cli-mcp-stdio/06-software.md`) with zero edits to `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-wasm/**`, `web/**`, `go.mod`, `go.sum`, or `docs/ontology.cue`.
  - Run `./scripts/goal-agent-mcp-oracle.sh` (or capture its output) and confirm `check:cli-mcp-stdio-jsonrpc` passes (alongside `check:go-core-zero-regression` and `check:web-typecheck-and-unit-tests`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./pkg/mcp/... ./cmd/jiwa-cli/... && ! grep -rnE '\bfloat(32|64)\b' cmd/jiwa-cli/mcp.go && bizwf ontology check --json && git diff --stat -- pkg/core/ pkg/mcp/ cmd/jiwa-wasm/ web/ go.mod go.sum docs/ontology.cue
  ```
- **`done_when`:** All race tests pass, `bizwf ontology check --json` returns `status: ok`, `check:cli-mcp-stdio-jsonrpc` passes in `./scripts/goal-agent-mcp-oracle.sh`, and zero protected or out-of-scope paths are modified.
