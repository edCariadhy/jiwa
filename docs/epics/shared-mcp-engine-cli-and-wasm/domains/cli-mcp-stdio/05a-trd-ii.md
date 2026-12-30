# 05a. TRD II — Domain & Essential Complexity Design (`cli-mcp-stdio`)

> **Epic:** `shared-mcp-engine-cli-and-wasm` (`jiwa` — Goal `agent-mcp-byo-and-review-ports`, Vertical Epic 1 of 3)  
> **Bounded Domain:** `cli-mcp-stdio` (Wave 2 of 2 — depends on Wave 1 `mcp-core-router` merged on `main`; runs in parallel with Wave 2 `wasm-mcp-bridge`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`), `02b-epic-prd.md` (`approved_by: human`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:agent-mcp-byo-and-review-ports`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`cli-mcp-stdio`)  
> **State Diagram:** `state_diagram_needed: false` *(explicit opt-out matching `01`, `02b`, and `04a`: `cli-mcp-stdio` is a stateless CLI dispatcher and newline-delimited stdio adapter with no multi-stage workflow lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only; `bizwf ontology check` verified `186` files, `0` diagnostics — `cmd/jiwa-cli` is an outer transport adapter consuming Wave 1 `pkg/mcp` and frozen `pkg/core/*`)  
> **Exclusive Write Scope:** `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/mcp.go` *(sibling file inside `cmd/jiwa-cli/` to keep `main.go <= 500` LOC)*, `cmd/jiwa-cli/main_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `pkg/mcp/**` *(Wave 1)*, `cmd/jiwa-wasm/**` *(Wave 2B)*, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-agent-mcp-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Local AI coding assistants cannot launch `jiwa-cli mcp` today because the command-line router rejects every zero-argument subcommand before dispatch and lacks a framed JSON-RPC stdio server. This design adds a two-stage argument guard in the CLI entrypoint and a thin, fail-closed `mcp` runner that streams frames directly through the shared `pkg/mcp` router up to `32 MiB`. Isolating the new command in a small sibling file keeps `cmd/jiwa-cli/main.go` under 500 lines, preserves all eight existing subcommands untouched, and turns Oracle Check 3 green.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **CLI Arity Guard** | Two-stage check: `len(args) < 1`, route `mcp`, then `len(args) < 2` |
| **Fail-Closed Args** | Any extra arg or flag to `mcp` exits `1` with `ErrInvalidTarget` |
| **Stdio Framing** | Delegates to `pkg/mcp.ServeStdioWithOptions` at `32 MiB` ceiling |
| **Stdout Hygiene** | JSON-RPC responses only on stdout; errors only on stderr |
| **File LOC Budget** | `main.go` stays `~475` LOC; new logic lives in `mcp.go` (`~95` LOC) |
| **State Diagram** | `state_diagram_needed: false` (stateless CLI dispatch and pipe loop) |

---

## Concrete Worked Example (Local Agent Linting & Importing via `jiwa-cli mcp`)

Follow developer Maya's local assistant running a complete MCP session over pipes:

1. **Spawn zero-arg server:** The agent launches `jiwa-cli mcp` with stdin and stdout pipes and zero trailing arguments. The two-stage guard checks `len(args) >= 1`, sees `args[0] == "mcp"`, and hands off to the MCP runner before the legacy two-argument guard.
2. **Validate options fail-closed:** The parser validates zero extra arguments and binds the `32 MiB` frame ceiling (`MaxMCPMessageBytes`). If a caller mistakenly runs `jiwa-cli mcp --port`, the runner writes a compact `ErrInvalidTarget` JSON line to stderr, writes nothing to stdout, and exits `1`.
3. **Handshake and silence notifications:** The agent sends `initialize` (`id: 1`), then an `id`-free `notifications/initialized` frame, then `tools/list` (`id: 2`). The server flushes two response lines on stdout and emits zero bytes for the notification.
4. **Stream payloads above `64 KiB`:** The agent sends `lint_score` (`id: 3`) with the `53,387`-byte *Abide With Me* score, followed by `import_musicxml` (`id: 4`) carrying the `102,397`-byte Corelli MusicXML fixture. Both lines exceed `bufio.Scanner`'s default `64 KiB` cap and succeed without truncation or HTML escaping.
5. **Close cleanly on EOF:** The agent closes stdin. The transport returns `nil`, stdout flushes cleanly with zero extra bytes, and `jiwa-cli mcp` exits `0`.

---

## 1. First-Principles Domain Invariants

Before naming OS streams or Go standard library types, `cli-mcp-stdio` is governed by a pure CLI dispatch transition and six irreducible truths:

```text
CLI Top-Level Dispatch:
  RouteCLI:       []string                         -> CommandIntent | DomainError(ErrInvalidTarget)
  ParseMCPArgs:   []string                         -> MCPCLIOptions | DomainError(ErrInvalidTarget)
  RunMCPCommand:  (MCPCLIOptions, InStream, Out)   -> ExitCode(0)   | (ExitCode(1), DomainError on stderr)
```

### 1.1 Irreducible Domain Truths

1. **Two-Stage Arity Preservation (`AC-6`):**
   - `run()` currently rejects `len(args) < 2` before switching on the subcommand, which blocks `jiwa-cli mcp` (`len(args) == 1`).
   - Stage 1 rejects `len(args) < 1` with exit `1`, empty stdout, and a compact `ErrInvalidTarget` usage JSON line on stderr.
   - Immediately after Stage 1, `args[0] == "mcp"` routes directly to `runMCP(args[1:], stdin, stdout, stderr)`.
   - Stage 2 retains `len(args) < 2` for all remaining commands so the eight legacy subcommands keep identical missing-argument behavior.

2. **Strict Zero-Argument Fail-Closed `mcp` Contract (`AC-6`):**
   - `jiwa-cli mcp` accepts strictly zero trailing arguments and zero flags.
   - Any extra token (`extra`, `-`, `--`, `--port`, or empty string `""`) fails closed before reading stdin.
   - On rejection, the process exits `1`, writes zero bytes to stdout, and writes one compact `DomainError` JSON line with `code == "ErrInvalidTarget"` to stderr.

3. **Pure Protocol Delegation & Large-Payload Framing (`AC-7`):**
   - `cli-mcp-stdio` owns zero JSON-RPC parsing, tool schemas, or `bufio.Scanner` loops; it delegates 100% of framing and routing to Wave 1 `pkg/mcp`.
   - The server enforces the shared `32 MiB` ceiling (`mcp.MaxMCPMessageBytes`), handling single-line requests strictly above `65,536` bytes such as `corelli-op3no1-grave.xml` (`102,397` bytes raw).
   - CRLF frames, blank lines, trailing unterminated lines at EOF, immediate per-response flushing over interactive pipes, and `O(1)` oversized-line drain recovery flow directly through `pkg/mcp.ServeStdioWithOptions`.

4. **Strict Stdout vs. Stderr Stream Separation (`AC-6`, `AC-7`):**
   - Stdout carries strictly newline-delimited JSON-RPC 2.0 responses produced by `pkg/mcp.RequestHandler` (zero banners, logs, or domain errors).
   - Notifications emit zero bytes on stdout; empty stdin emits zero bytes on stdout and stderr and exits `0`.
   - All CLI usage errors, extra-argument rejections, and fatal transport I/O errors write compact HTML-unescaped `DomainError` JSON strictly to stderr and exit `1`.

5. **Defensive Stream & Server Guards (`AC-6`, `AC-7`):**
   - Unit tests and callers may pass `nil` for `stdin`, `stdout`, or `stderr` during error-path calls.
   - `MCPCommandRunner.Run` normalizes `nil` readers to an empty reader and `nil` writers to `io.Discard` before invoking the transport, eliminating nil-dereference panics.

6. **Zero Core Churn, Zero Floats, Zero Forbidden Imports (`AC-10`, `AC-12`):**
   - `cmd/jiwa-cli` never edits `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-wasm/**`, `web/**`, `go.mod`, or `docs/ontology.cue`.
   - New CLI code introduces zero `float32`/`float64` tokens and imports only existing stdlib packages plus `github.com/jiwa/jiwa/pkg/mcp` and `github.com/jiwa/jiwa/pkg/core/score`.

### 1.2 State Diagram Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Argument parsing is a pure stateless projection and `jiwa-cli mcp` delegates its request/response loop to the stateless `pkg/mcp.Router` with no multi-stage workflow transitions.

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity in `cli-mcp-stdio` consists of pure, zero-I/O option validation and command orchestration testable without spawning OS child processes:

1. **`MCPCLIOptions` Value Object (`cmd/jiwa-cli/mcp.go`):**
   - Holds unexported `extraArgs []string` and `maxMessageBytes int` (defaulting to `mcp.MaxMCPMessageBytes`).
   - `parseMCPArgs(args []string) (MCPCLIOptions, error)` copies caller slices defensively, applies defaults, calls `Validate()`, and returns a guaranteed-valid value object (parse-don't-validate).
   - `Validate() error` enforces zero extra arguments (`ErrInvalidTarget`) and positive `maxMessageBytes` (`ErrInvalidTarget`).
   - `StdioOptions() mcp.StdioOptions` projects validated limits cleanly into the Wave 1 framing options struct.

2. **`MCPCommandRunner` Command Controller (`cmd/jiwa-cli/mcp.go`):**
   - Owns a narrow consumer-owned `MCPStdioServer` port (1 method) rather than calling package globals directly.
   - `Run(args []string, stdin io.Reader, stdout, stderr io.Writer) int` executes the deterministic flat guard sequence: parse options, normalize nil streams, verify non-nil server, invoke `Serve`, map any fatal transport error via `writeErr(stderr, err)`, and return `0` or `1`.
   - Keeps nesting depth `<= 2` and function length `<= 30` LOC via flat early returns.

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

`cmd/jiwa-cli/main.go` currently sits at `466` LOC. Isolating the new MCP domain types and runner in a dedicated sibling file `cmd/jiwa-cli/mcp.go` inside `package main` keeps every non-test file comfortably below the `500` LOC ceiling.

| File | Role | LOC (Now -> Est.) | Ceiling |
| :--- | :--- | :---: | :---: |
| `cmd/jiwa-cli/main.go` | Two-stage arity guard and `mcp` branch in `run()` | `466 -> ~475` | `<= 500` |
| `cmd/jiwa-cli/mcp.go` | `MCPCLIOptions`, `MCPStdioServer`, `MCPCommandRunner`, `runMCP` | `0 -> ~95` | `<= 500` |
| `cmd/jiwa-cli/main_test.go` | `TestCLIMCPArityAndRegression` and `TestStdioFraming` | `599 -> ~860` | test |

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All OS process boundaries and concrete stream framing remain isolated at the outer adapter edge:

1. **OS Entrypoint Shell (`cmd/jiwa-cli/main.go`):**
   - `main()` wires `os.Args[1:]`, `os.Stdin`, `os.Stdout`, and `os.Stderr` into `run(...)` and exits with its integer status code.
   - `run(...)` updates the usage message to include `mcp` and delegates `args[0] == "mcp"` directly to `runMCP`.

2. **Stdio Transport Adapter (`stdioMCPServer` in `cmd/jiwa-cli/mcp.go`):**
   - Thin adapter holding `handler mcp.RequestHandler` and implementing `MCPStdioServer.Serve(in, out, opts)` by delegating directly to `mcp.ServeStdioWithOptions(in, out, s.handler, opts)`.
   - `runMCP(...)` wires the production composition root: `NewMCPCommandRunner(stdioMCPServer{handler: mcp.NewRouter()}).Run(args, stdin, stdout, stderr)`.

3. **Error Framing Adapter (`writeErr` in `cmd/jiwa-cli/main.go`):**
   - Reuses the existing `writeErr(stderr, err)` helper backed by `writeCompactJSON` (`SetEscapeHTML(false)`) and `score.ToDomainError(err)`, guaranteeing uniform compact JSON errors on stderr across every CLI subcommand.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (`ISP <= 4`, `DIP`)

| Interface (Package) | Method Signature | ISP Budget | Implementation |
| :--- | :--- | :---: | :--- |
| `MCPStdioServer` (`cmd/jiwa-cli`) | `Serve(in io.Reader, out io.Writer, opts mcp.StdioOptions) error` | `1 / 4` | `stdioMCPServer` (prod) and test fakes |
| `RequestHandler` (`pkg/mcp`) | `HandleRequest(raw []byte) ([]byte, bool)` | `1 / 4` | `*mcp.Router` (`mcp.NewRouter()`) |

`cmd/jiwa-cli` owns `MCPStdioServer` (DIP) at the stream I/O boundary. Concrete constructors (`NewMCPCommandRunner`) accept the interface and return concrete types (`MCPCommandRunner`), enabling deterministic unit tests of error-exit paths alongside full integration tests with `mcp.NewRouter()`.

### 4.2 Exact CLI Invocation & Stream Contract

```text
Usage:
  jiwa-cli <validate|replay|compile-playback|lint|import-xml|export-xml|encode-link|decode-link|mcp> [flags] [path|-]

MCP Mode:
  jiwa-cli mcp

Streams & Exit Codes:
  0  stdin reached clean io.EOF; stdout contains only newline-delimited JSON-RPC responses; stderr is empty
  1  invalid args or fatal stdio read/write error; stdout receives no error text; stderr holds compact DomainError JSON
```

### 4.3 CLI Arity & Error Mapping Matrix

| Invocation / Condition | Exit Code | Stdout | Stderr (`DomainError.Code`) |
| :--- | :---: | :--- | :--- |
| `jiwa-cli mcp` (empty stdin / EOF) | `0` | Empty (`0` bytes) | Empty (`0` bytes) |
| `jiwa-cli mcp` (valid JSON-RPC stream) | `0` | Compact JSON-RPC lines | Empty (`0` bytes) |
| `jiwa-cli mcp extra` | `1` | Empty (`0` bytes) | `ErrInvalidTarget` |
| `jiwa-cli mcp -` | `1` | Empty (`0` bytes) | `ErrInvalidTarget` |
| `jiwa-cli mcp --` | `1` | Empty (`0` bytes) | `ErrInvalidTarget` |
| `jiwa-cli mcp --port` | `1` | Empty (`0` bytes) | `ErrInvalidTarget` |
| `jiwa-cli` (no args) | `1` | Empty (`0` bytes) | `ErrInvalidTarget` (usage) |
| Any legacy subcommand missing target | `1` | Empty (`0` bytes) | `ErrInvalidTarget` (usage) |
| Fatal `stdin` read or `stdout` write error | `1` | Prior flushed lines only | `ErrInvalidScore` (via `ToDomainError`) |

### 4.4 Upstream Wave 1 (`pkg/mcp`) Symbols Consumed

| Wave 1 Symbol | Kind | Usage in `cli-mcp-stdio` |
| :--- | :--- | :--- |
| `mcp.MaxMCPMessageBytes` | Constant (`32 << 20`) | Default `maxMessageBytes` in `MCPCLIOptions` |
| `mcp.RequestHandler` | Interface (1 method) | Held by `stdioMCPServer` |
| `mcp.StdioOptions` | Struct (`MaxMessageBytes`) | Produced by `MCPCLIOptions.StdioOptions()` |
| `mcp.NewRouter()` | Factory | Wired in `runMCP` composition root |
| `mcp.ServeStdioWithOptions` | Function | Called by `stdioMCPServer.Serve` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `cli-mcp-stdio` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single repo; zero edits to `go.mod` or `go.sum`; imports stdlib plus internal `pkg/mcp` and `pkg/core/score` |
| **III. Config & IV. Backing Services** | Zero env vars, network sockets, or external daemons; operates purely on local stdin and stdout pipes |
| **VI. Stateless Processes** | Every `jiwa-cli mcp` process runs a stateless `mcp.Router` with zero disk mutations or persisted session state |
| **IX. Disposability** | Instant startup with zero banners; terminates cleanly with exit `0` immediately upon stdin `io.EOF` |
| **X. Dev/Prod & Transport Parity** | Shares exact `pkg/mcp.Router` and `32 MiB` ceiling with `cmd/jiwa-wasm`, producing byte-identical JSON-RPC responses |
| **XI. Logs & Deterministic Agent I/O** | Zero stdout log pollution; machine-readable JSON-RPC on stdout and compact `DomainError` JSON on stderr |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new type in `cli-mcp-stdio` carries explicit invariant-enforcing behavior (zero anemic `0`-method domain structs):

1. **Value Object (`MCPCLIOptions` in `cmd/jiwa-cli/mcp.go`):**
   - *Pull precondition:* CLI argument parsing sits at an untrusted process boundary where raw `[]string` must be validated before entering the streaming loop.
   - *Behavior:* `parseMCPArgs` constructs an immutable validated `MCPCLIOptions` backed by `Validate() error` (rejecting any unexpected argument or non-positive frame cap) and `StdioOptions() mcp.StdioOptions`.
2. **Consumer-Owned Port (`MCPStdioServer`, `1 / 4` ISP) & Adapter (`stdioMCPServer`):**
   - *Pull precondition:* Stdio framing is an external I/O boundary requiring both production `pkg/mcp.ServeStdioWithOptions` wiring and deterministic fake/stub testing of fatal transport errors and exit codes.
   - *Behavior:* `MCPStdioServer` exposes `Serve(in, out, opts) error`; `stdioMCPServer` bridges `mcp.RequestHandler` to `mcp.ServeStdioWithOptions`.
3. **Command Controller / Runner (`MCPCommandRunner` in `cmd/jiwa-cli/mcp.go`):**
   - *Pull precondition:* Encapsulates the multi-step `parse -> normalize streams -> guard server -> serve -> map exit code` workflow cleanly away from `run()` in `main.go`.
   - *Behavior:* `NewMCPCommandRunner(server)` and `Run(args, stdin, stdout, stderr) int` guarantee fail-closed exit `1` with zero stdout pollution on every error path.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/cli-mcp-stdio/06-software.md`, reject immediately if **any** of the following occur:

- `cmd/jiwa-cli/main.go` retains `if len(args) < 2` before routing `mcp`, breaks missing-argument errors on any of the 8 existing subcommands, or exceeds `500` LOC.
- `jiwa-cli mcp` accepts any extra argument or flag (`extra`, `-`, `--`, `--port`), writes anything to `stdout` on error, or emits non-`ErrInvalidTarget` stderr errors on argument rejection.
- `cmd/jiwa-cli` implements its own `bufio.Scanner` or duplicate JSON-RPC router instead of delegating to Wave 1 `pkg/mcp.ServeStdioWithOptions` and `mcp.NewRouter()`.
- Any new domain type is an anemic `0`-method struct, any interface exceeds `4` methods, any function exceeds `50` LOC or nesting depth `3`, or `float32`/`float64` appears in `cmd/jiwa-cli/mcp.go`.
- `TestStdioFraming` omits any `AC7-01..AC7-07` case (`> 64 KiB` Corelli XML, CRLF, blank lines, EOF without newline, interactive `io.Pipe()` flush, oversized `O(1)` drain recovery, fatal stdout write error) or omits `AC6-01..AC6-07` arity/regression checks.
- Any file outside `cmd/jiwa-cli/{main.go,mcp.go,main_test.go}` (and `domains/cli-mcp-stdio/06-software.md`) is modified — especially `pkg/core/**`, `pkg/mcp/**`, `cmd/jiwa-wasm/**`, `web/**`, `go.mod`, or `docs/ontology.cue`.
- `go test -race -count=1 ./cmd/jiwa-cli/...`, `bizwf ontology check --json`, or `./scripts/goal-agent-mcp-oracle.sh` Check 3 (`check:cli-mcp-stdio-jsonrpc`) fails.
