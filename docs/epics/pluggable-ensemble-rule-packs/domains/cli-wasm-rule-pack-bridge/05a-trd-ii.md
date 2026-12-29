# 05a. TRD II — Domain & Essential Complexity Design (`cli-wasm-rule-pack-bridge`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `cli-wasm-rule-pack-bridge` (Wave 2 of 3; depends on Wave 1 `lint-rule-pack-core` on `main`; prerequisite for Wave 3 `web-rule-pack-editor-ui`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`), `02b-epic-prd.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`cli-wasm-rule-pack-bridge`)  
> **State Diagram:** `state_diagram_needed: false` *(explicit opt-out matching `01`, `02b`, and `04a`: CLI argument parsing is a stateless pure projection and WASM rule-pack selection is a single atomic swap with fail-closed validation, not a multi-stage lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `cmd/jiwa-cli` and `cmd/jiwa-wasm` are adapter entrypoints consuming pure `pkg/core/*` domains; zero edits to `docs/ontology.cue` or `pkg/core/**`)  
> **Exclusive Write Scope:** `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/main.go`, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/protocol_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/**` *(Wave 1 / frozen)*, `web/**` *(Wave 3)*, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Once Wave 1 lands pluggable rule packs in `pkg/core/lint`, the CLI (`jiwa-cli lint`) still ignores `--pack` and `--rules` flags and HTML-escapes `>=` in JSON output, while the WASM bridge (`cmd/jiwa-wasm`) hardcodes `ChoralLinter` with no `listRulePacks` or `setRulePack` exports. This design introduces a pure, order-independent CLI lint flag parser with `SetEscapeHTML(false)` parity, an encapsulated `RulePackSessionState` controller and `1 MiB` `RulePackPayloadPolicy` inside `BridgeHandler`, and `js.TypeUndefined`/`js.TypeNull`-safe `syscall/js` exports under the `2.5 MB` gzipped WASM ceiling. Completing Wave 2 turns Oracle Checks 3 and 4 green, preserves byte-identical CLI↔WASM JSON parity in `gate2Parity.test.ts`, and unblocks Wave 3 (`web-rule-pack-editor-ui`) on `main`.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **CLI Flag Grammar** | Hand-rolled loop supporting `--pack`, `--rules`, `=` and space forms before/after `<path\|->`, and `--` |
| **CLI↔WASM Byte Parity** | Both CLI `lint` and WASM `marshalCompact` encode with `SetEscapeHTML(false)` and non-nil `[]` normalization |
| **WASM Statefulness** | `RulePackSessionState` persists `activePack` across all mutations, resets to `choral` on `NewSession()` |
| **Fail-Closed Atomicity** | Invalid `setRulePack` or `lint(optPack)` never mutates `activePack`; `> 1 MiB` rejected before Go string copy |
| **JS Undefined Guard** | `main.go` explicitly guards `js.TypeUndefined` and `js.TypeNull` so zero-arg `lint()` uses `activePack` |
| **WASM Size Budget** | Stdlib only (`encoding/json`, `bytes`, `strings`, `fmt`); zero `regexp`; unstripped gzip `< 2,621,440` B |
| **State Diagram** | `state_diagram_needed: false` (stateless CLI parser + single atomic active-pack swap) |

---

## 1. First-Principles Domain Invariants

Before naming any CLI flag package, OS I/O handle, or `syscall/js` binding, `cli-wasm-rule-pack-bridge` is governed by **eight irreducible domain truths** across two deterministic transition boundaries:

```text
CLI Lint Pipeline:
  parseLintArgs:     []string              -> LintCLIOptions | DomainError
  resolveRulePack:   LintCLIOptions        -> lint.RulePack  | DomainError
  executeLint:       (Score, RulePack)     -> CompactJSON([]Diagnostic)   [HTML-unescaped, never null]

WASM Rule-Pack State Machine (Single Atomic Register):
  SetRulePack:       (Session_t, Pack_t) x SetRulePackRequest -> (Session_t, Pack_{t+1}, SetRulePackResponse{ok:true})
                                                               | (Session_t, Pack_t,     SetRulePackResponse{ok:false, error})
  MutateScore:       (Session_t, Pack_t) x ScoreCmd           -> (Session_{t+1}, Pack_t, DispatchResponse{diagnostics: Analyze(S_{t+1}, Pack_t)})
  StatelessLint:     (Session_t, Pack_t) x OptPackArg         -> CompactJSON(Analyze(S_t, Resolve(OptPackArg ?? Pack_t)))  [Pack_t unchanged]
  NewSession:        (Session_t, Pack_t) x Reset              -> (Session_0, Pack_choral, SessionInitResponse)
```

### 1.1 Irreducible Domain Truths

1. **Order-Independent, Fail-Closed CLI Flag Grammar (`AC-4`):**
   - `jiwa-cli lint` MUST accept `--pack <id>`, `--pack=<id>`, `--rules <path>`, and `--rules=<path>` **either before or after** the positional `<score-path | ->` target, plus `--` to terminate option parsing.
   - Standard Go `flag.FlagSet` is **forbidden** here because it stops parsing at the first positional argument (breaking `jiwa-cli lint score.json --pack=strings`) and emits plain-text stderr errors instead of compact `DomainError` JSON.
   - Single `-` MUST be parsed as the positional stdin target, never as an unknown flag.
   - When neither `--pack` nor `--rules` is supplied, the pack defaults strictly to `lint.PackIDChoral` (`"choral"`).
   - Every invalid invocation MUST exit `1` with **empty `stdout`** and a single compact JSON `score.DomainError` line on `stderr`:
     - Mutually exclusive `--pack` and `--rules` -> `ErrInvalidTarget`
     - Repeated `--pack` or repeated `--rules` -> `ErrInvalidTarget`
     - Unknown flag (e.g., `--bogus`, `-x`) -> `ErrInvalidTarget`
     - Missing flag value (trailing `--pack`/`--rules` or empty `--pack=`/`--rules=`) -> `ErrInvalidTarget`
     - Missing positional target or `> 1` positional targets -> `ErrInvalidTarget`
     - Double stdin (`--rules - -`, attempting to read both rules and score from stdin) -> `ErrInvalidTarget`
     - Unknown built-in pack ID (`--pack jazz`) -> `ErrInvalidTarget`
     - Unreadable `--rules` file -> `ErrInvalidScore`
     - Invalid or oversized custom JSON rules file -> exact `*score.DomainError` returned by `lint.ParseRulePackJSON` (`ErrPayloadTooLarge`, `ErrInvalidScore`, `ErrInvalidTarget`, `ErrOutOfRange`, `ErrInvalidDuration`).

2. **Byte-Identical CLI↔WASM JSON Encoding Parity (`AC-4`, `AC-6`):**
   - Both `cmd/jiwa-cli` (`lint`) and `cmd/jiwa-wasm` (`marshalCompact`) MUST serialize JSON via `json.NewEncoder` with `enc.SetEscapeHTML(false)` and normalize `nil` diagnostic slices to `[]lint.Diagnostic{}`.
   - `TESSITURA_STRAIN` diagnostic messages contain literal `>=`; omitting `SetEscapeHTML(false)` escapes `>=` to `\u003e=` and immediately breaks `F-AC4-ESC`, `F-AC6-PARITY`, and `web/src/core-client/__tests__/gate2Parity.test.ts`.
   - `--pack none` and clean scores MUST emit `[]\n` (CLI) / `[]` (WASM), never `null`.

3. **Stateful Active Pack Persistence & `NewSession` Reset (`AC-5`):**
   - `BridgeHandler` MUST persist its active `lint.RulePack` (initialized to built-in `choral`) inside `RulePackSessionState` so **every** score operation that calls `nonNilDiagnostics()` — `Dispatch`, `ParseDslAndApply`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXMLBytes`, `ImportMusicXML`, `DecodeRehearsalLink`, `NewPreset`, `Lint()`, and error responses — evaluates `lint.AnalyzeWithPack(h.session.Snapshot(), h.rulePacks.Active())`.
   - `NewSession()` MUST reset `RulePackSessionState` back to built-in `choral` while keeping the `SessionInitResponse` JSON envelope unchanged (`{ok, score, history}`).

4. **Fail-Closed `setRulePack` Atomicity (`AC-5`, `AC-6`):**
   - `SetRulePack` MUST validate the request completely and resolve the candidate `lint.RulePack` into a local variable before replacing the active pack.
   - Exactly one of `packId` or `customJson` MUST be supplied; payloads with unknown JSON fields, trailing tokens, malformed JSON, empty input, neither field, both fields (even if one is empty string), unknown `packId`, or invalid `customJson` MUST return:
     `{ "ok": false, "activePack": <unchanged>, "diagnostics": <current>, "error": <DomainError> }`
     with **zero** mutation to `activePack` or `session`.
   - On success, `SetRulePack` atomically swaps `activePack` and returns:
     `{ "ok": true, "activePack": <newSummary>, "diagnostics": <recomputed> }`.

5. **Stateless One-Off Override on `lint(optPackArg?)` (`AC-5`):**
   - Calling `lint()` with no argument, empty/whitespace string, `undefined`, or `null` evaluates `h.rulePacks.Active()`.
   - Calling `lint(optPackArg)` with a non-empty built-in pack ID (e.g., `"none"`, `"strings"`) or raw custom `RulePack` JSON (`{...}`) evaluates `lint.AnalyzeWithPack(h.session.Snapshot(), overridePack)` **without mutating** `h.rulePacks.Active()`.
   - Calling `lint(invalidArg)` fails closed without mutating `h.rulePacks.Active()` (never silently falling back to `choral`).

6. **JS `js.TypeUndefined` / `js.TypeNull` & Pre-Copy `1 MiB` Guard (`AC-5`):**
   - `GlobalWasmCommandBridge.call(method, arg?)` (`web/src/core-client/wasmLoader.ts:70`) invokes `raw[method](arg)` unconditionally, meaning zero-arg calls like `lint()` arrive in Go WASM with `len(args) == 1` and `args[0].Type() == js.TypeUndefined`.
   - Both `lint` and `setRulePack` wrappers in `cmd/jiwa-wasm/main.go` MUST check `len(args) < 1 || args[0].Type() == js.TypeUndefined || args[0].Type() == js.TypeNull` before invoking `args[0].String()`.
   - Before calling `args[0].String()` on `setRulePack` or `lint(optPackArg)`, `main.go` MUST read UTF-16 string length via `objectCtor.Invoke(arg).Get("length").Int()` (CSP-safe, avoiding `syscall/js` primitive-string panic) and reject lengths `> MaxRulePackBytes` (`1 << 20` = `1,048,576` B) with `ErrPayloadTooLarge` before allocating Go heap memory, followed by UTF-8 `len(raw) > MaxRulePackBytes` verification after conversion.

7. **Exact CamelCase Wire Alignment & Disposed Safety (`AC-5`):**
   - `listRulePacks()` returns the compact JSON array of `[]lint.RulePackSummary` in canonical order (`choral`, `strings`, `keyboard`, `none`) with camelCase `"builtIn": true`, or `"[]"` if the bridge is disposed.
   - `setRulePack(...)` returns `disposedErr` if the bridge is disposed, and `handler.RejectRulePack(err)` (preserving live `activePack` and `diagnostics`) on JS-boundary type/size rejections.

8. **Strict WASM Size Budget (`< 2.5 MB` Gzipped) & Zero Forbidden Edits (`AC-5`, `AC-12`):**
   - `cmd/jiwa-cli` and `cmd/jiwa-wasm` MUST use only already-linked Go stdlib packages (`bytes`, `encoding/json`, `errors`, `fmt`, `io`, `os`, `strconv`, `strings`, `sync`, `syscall/js`). NEVER import `regexp` (~80 KiB gzip bloat).
   - Unstripped `GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` MUST compress under `gzip -c` to strictly `< 2,621,440` bytes (`2.50 MiB`), matching `scripts/goal-rule-packs-oracle.sh` Check 1.
   - Zero edits to `pkg/core/**`, `web/**`, `docs/ontology.cue`, or any protected path.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. CLI parsing is a pure stateless pipeline (`args -> LintCLIOptions -> RulePack -> JSON`) and WASM active-pack management is a single atomic value register (`Pack_t -> Pack_{t+1} | Error`) with no multi-phase lifecycle transitions.

---

## 2. Essential Complexity (Pure Domain Core)

Essential complexity in `cli-wasm-rule-pack-bridge` consists of pure, zero-I/O, natively testable Go types and functions with zero `os.*` file calls and zero `syscall/js` imports:

1. **CLI Lint Option Value Object & Pure Parser (`cmd/jiwa-cli/main.go`):**
   - `LintCLIOptions` value object (`PackID`, `RulesPath`, `ScoreTarget`, `hasPack`, `hasRules`) constructed strictly by `parseLintArgs(args []string) (LintCLIOptions, error)`.
   - Encapsulates validation invariants (`Validate() error`: required target, non-conflicting `--pack`/`--rules`, `--rules - -` double-stdin guard) and pure resolution (`ResolvePack(catalog RulePackCatalog, readRules func(string) ([]byte, error)) (lint.RulePack, error)`).
   - Zero direct `os.ReadFile` or `os.Stdin` coupling inside `parseLintArgs` or `ResolvePack`.

2. **WASM Payload Guard & Atomic Active-Pack Controller (`cmd/jiwa-wasm/protocol.go`):**
   - `RulePackPayloadPolicy` value object (`MaxBytes: MaxRulePackBytes`) with `ValidateLength(n int) error` and `ValidateBytes(raw []byte) error` emitting typed `score.ErrPayloadTooLarge` errors.
   - `RulePackSessionState` stateful controller owning `catalog RulePackCatalog`, `defaultPack lint.RulePack`, and `active lint.RulePack`, enforcing atomic fail-closed replacement (`Apply(reqJSON string)`), stateless one-off override resolution (`ResolveOverride(optArg string)`), canonical listing (`List()`), and session reset (`Reset()`).
   - `BridgeHandler` protocol facade delegating `ListRulePacks()`, `SetRulePack(reqJSON)`, `RejectRulePack(err)`, `Lint(optPackArg ...string)`, `NewSession()`, and `nonNilDiagnostics()` through `RulePackSessionState` and `RulePackPayloadPolicy` with zero `syscall/js` references so every path is race-tested natively via `go test -race ./cmd/jiwa-wasm/...`.

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

| File | Role | Current LOC | Est. Post-Edit LOC | Ceiling |
| :--- | :--- | :---: | :---: | :---: |
| `cmd/jiwa-cli/main.go` | Add `RulePackCatalog`, `LintCLIOptions`, `parseLintArgs`, `runLint`, `writeCompactJSON`; wire `case "lint":` | 314 | ~435 | `<= 500` |
| `cmd/jiwa-cli/main_test.go` | Add `TestCLILintRulePacks` covering `F-AC4-DEFAULT`, `F-AC4-FLAGS`, `F-AC4-ESC`, all 9 `F-AC4-ERR-*`, and `F-AC6-PARITY` | 346 | ~560 | test |
| `cmd/jiwa-wasm/protocol.go` | Add `MaxRulePackBytes`, `RulePackPayloadPolicy`, `RulePackCatalog`, `RulePackSessionState`, `SetRulePackRequest/Response`, `ListRulePacks`, `SetRulePack`, `RejectRulePack`, `Lint(optPackArg ...string)`; wire `nonNilDiagnostics` & `NewSession` | 393 | ~495 | `<= 500` |
| `cmd/jiwa-wasm/main.go` | Add `extractBoundedString`; register `listRulePacks`, `setRulePack`, and `js.TypeUndefined`/`js.TypeNull`-safe `lint` | 181 | ~235 | `<= 500` |
| `cmd/jiwa-wasm/protocol_test.go` | Add `TestWasmProtocolRulePacks` covering `F-AC5-LIST`, `F-AC5-STATE`, `F-AC5-UNDEF`, `F-AC5-1MIB`, `F-AC6-ATOMIC`, `F-AC6-PARITY` | 1215 | ~1440 | test |

> **LOC Vigilance on `cmd/jiwa-wasm/protocol.go`:** Currently 393 lines. Keep additions concise (~90–100 LOC) or extract the pure `RulePackPayloadPolicy` + `RulePackSessionState` + `SetRulePackRequest`/`Response` types cleanly into a sibling file `cmd/jiwa-wasm/rulepack_bridge.go` (~130 LOC) inside the same `package main` (strictly within Charter Allowed Paths `cmd/**`) if `protocol.go` approaches `490` lines, ensuring every non-test file stays comfortably `<= 450` LOC and every function stays `<= 50` LOC with `<= 3` nesting depth.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All runtime I/O, OS process concerns, and JS interop stay strictly at the outer adapter edge:

1. **CLI I/O Shell (`cmd/jiwa-cli/main.go`):**
   - `main()` passes `os.Args[1:]`, `os.Stdin`, `os.Stdout`, `os.Stderr` into `run(...)` and forwards the integer exit code to `os.Exit`.
   - `readInput(target, stdin)` and bounded rules-file reading (`io.LimitReader(stdin, lint.MaxRulePackJSONBytes+1)` when `--rules -` is used, or `os.ReadFile(path)` passed to `lint.ParseRulePackJSON`) isolate filesystem and pipe I/O from pure option parsing.
   - `writeCompactJSON(w, v)` and `writeErr(stderr, err)` isolate JSON framing (`SetEscapeHTML(false)`).
2. **WASM JS-Interop Shell (`cmd/jiwa-wasm/main.go`, `//go:build js && wasm`):**
   - Registers `listRulePacks`, `setRulePack`, and `lint` on `globalThis.__jiwaCore` via `js.FuncOf`, tracked in `funcs` for leak-free release inside `dispose()`.
   - `extractBoundedString(arg, objectCtor, policy)` boxes primitive JS strings via `objectCtor.Invoke(arg)` to inspect UTF-16 `.length` in O(1) before `arg.String()` copies bytes into Go WASM heap, preventing OOM from hostile `> 1 MiB` payloads.
   - Guards `handler == nil` (disposed bridge), `len(args) < 1`, `js.TypeUndefined`, `js.TypeNull`, and non-`js.TypeString` arguments before entering `BridgeHandler`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (`ISP <= 4`, `DIP`)

| Package | Interface | Methods | ISP Budget | Implementation |
| :--- | :--- | :--- | :---: | :--- |
| `cmd/jiwa-cli` | `RulePackCatalog` | `Get(id string) (lint.RulePack, bool)` | `1 / 4` | `*lint.RulePackRegistry` (`lint.DefaultRulePackRegistry()`) |
| `cmd/jiwa-wasm` | `RulePackCatalog` | `List() []lint.RulePackSummary`, `Get(id string) (lint.RulePack, bool)` | `2 / 4` | `*lint.RulePackRegistry` (`lint.DefaultRulePackRegistry()`) |

Both binaries own their narrow consumer interfaces (DIP) and accept `RulePackCatalog` rather than coupling internal resolution helpers directly to registry construction, while defaulting to `lint.DefaultRulePackRegistry()` at construction time.

### 4.2 Exact CLI Contract (`cmd/jiwa-cli`)

```text
Usage:
  jiwa-cli lint [--pack <id> | --pack=<id> | --rules <path> | --rules=<path>] [--] <score-path | ->

Defaults:
  --pack choral    (when neither --pack nor --rules is provided)

Exit Codes & Streams:
  0  stdout = compact JSON array of lint.Diagnostic (SetEscapeHTML(false), "[]" when empty/none), stderr = empty
  1  stdout = empty, stderr = compact JSON score.DomainError (SetEscapeHTML(false))
```

| Error Condition | `DomainError.Code` |
| :--- | :--- |
| `--pack` and `--rules` both set | `ErrInvalidTarget` |
| Duplicate `--pack` or duplicate `--rules` | `ErrInvalidTarget` |
| Unknown flag (`--bogus`, `-x`) | `ErrInvalidTarget` |
| Missing value for `--pack` / `--rules` (or empty `--pack=` / `--rules=`) | `ErrInvalidTarget` |
| Missing score target or extra positional arguments | `ErrInvalidTarget` |
| Both `--rules -` and score target `-` | `ErrInvalidTarget` |
| Unknown built-in pack ID (`--pack jazz`) | `ErrInvalidTarget` |
| Unreadable `--rules` file or score file | `ErrInvalidScore` |
| Invalid or oversized custom JSON rules file | Typed `*score.DomainError` from `lint.ParseRulePackJSON` |

### 4.3 Exact WASM Bridge Contract (`cmd/jiwa-wasm`)

```go
const MaxRulePackBytes = 1 << 20 // 1 MiB JS->WASM payload cap

type SetRulePackRequest struct {
	PackID     string `json:"packId,omitempty"`
	CustomJSON string `json:"customJson,omitempty"`
}

type SetRulePackResponse struct {
	Ok          bool                 `json:"ok"`
	ActivePack  lint.RulePackSummary `json:"activePack"`
	Diagnostics []lint.Diagnostic    `json:"diagnostics"`
	Error       *score.DomainError   `json:"error,omitempty"`
}
```

#### Wire Decode Rules for `SetRulePack(reqJSON string)`

Decode `reqJSON` using an internal pointer-field wire struct (`packId *string`, `customJson *string`) with `dec.DisallowUnknownFields()` and a trailing-token EOF check (`dec.Decode(&struct{}{}) != io.EOF`):

| Input Payload | Behavior | Error Code | `activePack` Mutated? |
| :--- | :--- | :--- | :---: |
| `len(reqJSON) > MaxRulePackBytes` | Reject before/at boundary | `ErrPayloadTooLarge` | No |
| `""` / whitespace / malformed JSON / unknown field / trailing tokens | Reject | `ErrInvalidScore` | No |
| `{}` (neither `packId` nor `customJson`) | Reject | `ErrInvalidTarget` | No |
| `{"packId":"...","customJson":"..."}` (both keys present) | Reject | `ErrInvalidTarget` | No |
| `{"packId":"choral"}` (valid built-in ID) | Swap `activePack`, recompute `diagnostics` | `nil` (`ok: true`) | **Yes** |
| `{"packId":"unknown"}` or `{"packId":""}` | Reject | `ErrInvalidTarget` | No |
| `{"customJson":"<valid RulePack JSON>"}` | Parse via `lint.ParseRulePackJSON`, swap `activePack` (`builtIn: false`), recompute `diagnostics` | `nil` (`ok: true`) | **Yes** |
| `{"customJson":"<invalid RulePack JSON>"}` | Return `ParseRulePackJSON` error | Typed `*score.DomainError` | No |

#### Wire Rules for `Lint(optPackArg ...string)`

- `len(optPackArg) == 0`, or trimmed arg is `""`, `"undefined"`, or `"null"` -> returns `marshalCompact(h.nonNilDiagnostics())` using `h.rulePacks.Active()`.
- Non-empty trimmed arg:
  - If `len(arg) > MaxRulePackBytes` -> returns `h.errorResponse(score.NewDomainError(score.ErrPayloadTooLarge, ...))`, `activePack` unchanged.
  - If `strings.HasPrefix(trimmed, "{")` -> resolves via `lint.ParseRulePackJSON([]byte(trimmed))`; on error returns `h.errorResponse(err)`, `activePack` unchanged; on success returns `marshalCompact(nonNilLint(lint.AnalyzeWithPack(h.session.Snapshot(), pack)))`, `activePack` unchanged.
  - Otherwise -> resolves built-in ID via `catalog.Get(trimmed)` (stripping optional surrounding JSON quotes only if valid built-in ID? Prefer strict raw string `"none"` / `"choral"` / `"strings"` / `"keyboard"` matching `F-AC5-STATE` `lint("none")`, rejecting unknown IDs with `ErrInvalidTarget`), returning `marshalCompact(nonNilLint(...))` without mutating `activePack`.

#### `globalThis.__jiwaCore` Export Surface Delta (`cmd/jiwa-wasm/main.go`)

| Export | JS Args | Disposed Return | `undefined`/`null` Handling |
| :--- | :--- | :--- | :--- |
| `listRulePacks()` | `0` args | `"[]"` | Ignored |
| `setRulePack(reqJson)` | `1` JSON string (`<= 1 MiB`) | `disposedErr` | Returns `handler.RejectRulePack(ErrInvalidScore)` |
| `lint(optPackArg?)` | `0` or `1` optional string (`<= 1 MiB`) | `"[]"` | Evaluates `h.activePack` cleanly (no panic) |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `cli-wasm-rule-pack-bridge` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new Go dependencies (`go.mod`, `go.sum` untouched; stdlib only, zero `regexp`) |
| **III. Config & IV. Backing Services** | Zero env vars, network calls, or remote registries; built-in packs compiled into binary, custom packs passed inline or via local `--rules` file |
| **V. Build/Release/Run Parity** | Identical `pkg/core/lint` engine compiled into both native `jiwa-cli` and `GOOS=js GOARCH=wasm` `jiwa-core.wasm` (`< 2.5 MB` gzipped) |
| **VI. Stateless CLI & Isolated WASM State** | `jiwa-cli lint` is 100% stateless per invocation; WASM active pack is isolated in `RulePackSessionState` and reset on `NewSession()` |
| **IX. Disposability & X. Dev/Prod Parity** | `dispose()` releases every registered `js.Func` (including `listRulePacks` and `setRulePack`); native Go `-race` tests exercise the exact `BridgeHandler` protocol compiled into WASM |
| **XI. Logs & 12-Factor Agent** | Zero debug `fmt.Print` noise on stdout; deterministic compact JSON diagnostics on stdout and typed `DomainError` JSON on stderr |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new domain type in `cli-wasm-rule-pack-bridge` carries explicit invariant-enforcing behavior (zero anemic `0`-method core domain structs; wire request/response DTOs are strictly serialization boundaries):

1. **Value Object (`LintCLIOptions` & `RulePackPayloadPolicy`):**
   - `LintCLIOptions` (`cmd/jiwa-cli/main.go`) encapsulates validated CLI lint intent with `Validate() error` and `ResolvePack(catalog, readFile) (lint.RulePack, error)`, enforcing mutual exclusion, double-stdin rejection, and default `choral` resolution through parse-don't-validate semantics.
   - `RulePackPayloadPolicy` (`cmd/jiwa-wasm/protocol.go`) mirrors the existing `ImportPayloadPolicy` pattern with `ValidateLength(n int) error` and `ValidateBytes(raw []byte) error`, enforcing the `1 MiB` `ErrPayloadTooLarge` boundary before Go heap allocation.
2. **Encapsulated State Controller (`RulePackSessionState` in `cmd/jiwa-wasm`):**
   - Owns private `catalog`, `defaultPack`, and `active` pack behind `Active()`, `List()`, `Apply(reqJSON)`, `ResolveOverride(arg)`, and `Reset()`.
   - Enforces atomic fail-closed state transitions (`Apply` never mutates `active` on any validation failure), stateless `ResolveOverride` evaluation, and deterministic `Reset()` on `NewSession()`. `BridgeHandler` never mutates `active` directly.
3. **Consumer-Owned Port (`RulePackCatalog`, `1–2` methods `<= 4` ISP):**
   - Defined by `cmd/jiwa-cli` and `cmd/jiwa-wasm` and satisfied by `*lint.RulePackRegistry`, preserving DIP and allowing isolated unit tests without leaking registry internals.
4. **Protocol Bridge Facade (`BridgeHandler` in `cmd/jiwa-wasm/protocol.go`):**
   - Mediates all JSON-envelope routing over `session.Session` and `RulePackSessionState`, keeping `cmd/jiwa-wasm/main.go` a thin `syscall/js` transport wrapper while enabling 100% deterministic native `go test -race` verification.

---

## 7. Stage 5 Tech-Lead Review Checklist (Rejection Criteria)

During Stage 5 review of `domains/cli-wasm-rule-pack-bridge/06-software.md`, reject immediately if **any** of the following occur:

- `cmd/jiwa-cli/main.go` uses Go's `flag.FlagSet` (breaking post-positional flags), omits `SetEscapeHTML(false)` (escaping `>=` to `\u003e=`), returns `null` instead of `[]` for `--pack none`, or fails to reject any of the 9 `F-AC4-ERR-*` cases with compact `DomainError` JSON on `stderr` and exit code `1`.
- `cmd/jiwa-wasm/protocol.go` mutates `activePack` directly bypassing `RulePackSessionState`, mutates `activePack` on failed `SetRulePack` or stateless `Lint(override)`, forgets to reset `activePack` to `choral` in `NewSession()`, or fails to wire `nonNilDiagnostics()` to `lint.AnalyzeWithPack`.
- `cmd/jiwa-wasm/main.go` omits `js.TypeUndefined`/`js.TypeNull` guards on `lint` or `setRulePack`, omits the pre-copy `objectCtor.Invoke(arg).Get("length")` `1 MiB` check returning `ErrPayloadTooLarge`, or forgets to release `listRulePacks`/`setRulePack` `js.Func`s via `register(...)`.
- Any non-test file exceeds `500` LOC, any function violates `coding-ontology/v1` complexity discipline without justification, `regexp` is imported, or unstripped `GOOS=js GOARCH=wasm go build` gzipped size is `>= 2,621,440` bytes.
- Any file outside the 5 exclusive Wave 2 paths (or optional sibling `cmd/jiwa-wasm/rulepack_bridge.go` within `cmd/jiwa-wasm/`) is modified — especially `pkg/core/**`, `web/**`, `docs/ontology.cue`, or any protected path.
- `go test -race -count=1 ./cmd/... ./pkg/core/...`, `gate2Parity.test.ts`, `bizwf ontology check --json`, or `./scripts/goal-rule-packs-oracle.sh` Checks 3 & 4 fail.
