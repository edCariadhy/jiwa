# 05b. Implementation Task DAG — `cli-wasm-rule-pack-bridge` (`pluggable-ensemble-rule-packs`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `cli-wasm-rule-pack-bridge` (Wave 2 of 3 — starts after Wave 1 `lint-rule-pack-core` merges to `main`; must merge to `main` before Wave 3 `web-rule-pack-editor-ui` starts)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `cmd/jiwa-cli/main.go`, `cmd/jiwa-cli/main_test.go`, `cmd/jiwa-wasm/main.go`, `cmd/jiwa-wasm/protocol.go` *(and optional sibling `cmd/jiwa-wasm/rulepack_bridge.go` if needed to stay `<= 500` LOC)*, `cmd/jiwa-wasm/protocol_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`CWB-01`** | Pure CLI `lint` Flag Parser (`--pack`, `--rules`, `--`), RulePack Resolution & `SetEscapeHTML(false)` Parity | `[]` | `AC-4`, `AC-6` (`F-AC4-DEFAULT`, `F-AC4-FLAGS`, `F-AC4-ESC`, `F-AC4-ERR-*`) |
| **`CWB-02`** | Comprehensive CLI `--pack`, `--rules`, HTML-Unescaped JSON & Fail-Closed Error Tests | `["CWB-01"]` | `AC-4`, `AC-6`, `AC-10` (`F-AC4-*`, `M-AC4-1..3`) |
| **`CWB-03`** | Stateful WASM `RulePackSessionState`, `RulePackPayloadPolicy` & `BridgeHandler` RulePack Protocol | `[]` | `AC-5`, `AC-6` (`F-AC5-LIST`, `F-AC5-STATE`, `F-AC5-1MIB`, `F-AC6-ATOMIC`) |
| **`CWB-04`** | `syscall/js` Exports (`listRulePacks`, `setRulePack`, `lint`) with `js.TypeUndefined`/`1 MiB` Guards & Protocol Tests | `["CWB-03"]` | `AC-5`, `AC-6`, `AC-10` (`F-AC5-*`, `F-AC6-*`, `M-AC5-1..4`, `M-AC6-1..2`) |
| **`CWB-05`** | Wave 2 Verification Gate: `-race` Tests, Unstripped `< 2.5 MB` WASM Gzip, `gate2Parity`, Ontology & Oracle Checks 3–4 | `["CWB-02", "CWB-04"]` | `AC-4`, `AC-5`, `AC-6`, `AC-10`, `AC-12` (`F-AC5-GZIP`, `F-AC6-PARITY`) |

---

## 2. Detailed Task Specifications

### `CWB-01` — Pure CLI `lint` Flag Parser (`--pack`, `--rules`, `--`), RulePack Resolution & `SetEscapeHTML(false)` Parity
- **`deps`:** `[]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main.go` *(modify)*
- **Implementation Requirements:**
  - Define narrow 1-method consumer interface `RulePackCatalog` (`Get(id string) (lint.RulePack, bool)`) satisfied by `*lint.RulePackRegistry`.
  - Implement `LintCLIOptions` value object and pure hand-rolled `parseLintArgs(args []string) (LintCLIOptions, error)` (do **not** use Go's `flag.FlagSet`):
    - Accept `--pack <id>`, `--pack=<id>`, `--rules <path>`, and `--rules=<path>` before **or** after the positional `<score-path | ->` target.
    - Honor `--` to end option parsing so subsequent args are strictly positional.
    - Treat bare `"-"` as the positional stdin target, never as an unknown flag.
    - Fail closed with `score.NewDomainError(score.ErrInvalidTarget, ...)` on: mutually exclusive `--pack` and `--rules`, repeated `--pack` or `--rules`, unknown flags (`--bogus`, `-x`), missing or empty flag values (`--pack` at end, `--pack=`, `--rules` at end, `--rules=`), missing positional target, extra positional arguments, and double stdin (`--rules - -`).
  - Implement `(o LintCLIOptions) ResolvePack(catalog RulePackCatalog, readRules func(string) ([]byte, error)) (lint.RulePack, error)`:
    - Default to `lint.PackIDChoral` when neither `--pack` nor `--rules` is set.
    - For `--pack`: look up via `catalog.Get(o.PackID)`; reject unknown pack IDs with `score.ErrInvalidTarget`.
    - For `--rules`: read file (or stdin with `io.LimitReader` capped at `lint.MaxRulePackJSONBytes+1` when `--rules -` and score target is a file path), return `score.ErrInvalidScore` on read failure, and validate via `lint.ParseRulePackJSON(raw)` returning its exact typed `*score.DomainError`.
  - Wire `case "lint":` in `run(...)` to a focused `runLint(args []string, stdin io.Reader, stdout, stderr io.Writer) int` helper calling `lint.AnalyzeWithPack(s, pack)`.
  - Add `writeCompactJSON(w io.Writer, v any)` configured with `enc.SetEscapeHTML(false)` (mirroring `cmd/jiwa-wasm/protocol.go:marshalCompact`) and normalize `nil` `[]lint.Diagnostic` to `[]lint.Diagnostic{}` so `--pack none` outputs `[]\n` and `TESSITURA_STRAIN` emits literal `>=` (never `\u003e=`). Use compact JSON on `stderr` via `writeErr` with empty `stdout` on exit `1`.
  - Keep `cmd/jiwa-cli/main.go` `<= 500` LOC, every function `<= 50` LOC, nesting `<= 3`, flat guard clauses, and zero new dependencies.
- **`oracle`:**
  ```bash
  go build ./cmd/jiwa-cli && go test -race -count=1 ./cmd/jiwa-cli/...
  ```
- **`done_when`:** `cmd/jiwa-cli` compiles cleanly, all existing CLI tests pass with `-race`, `jiwa-cli lint --pack choral|strings|keyboard|none` and `--rules` work in all flag positions, and `cmd/jiwa-cli/main.go` is `<= 500` LOC.

---

### `CWB-02` — Comprehensive CLI `--pack`, `--rules`, HTML-Unescaped JSON & Fail-Closed Error Tests
- **`deps`:** `["CWB-01"]`
- **`blast_radius`:**
  - `cmd/jiwa-cli/main_test.go` *(modify)*
- **Implementation Requirements:**
  - Add `TestCLILintRulePacks` (with table-driven subtests) covering every `AC-4` fixture and mutant killer from `03c-test-fixtures.md`:
    1. **`F-AC4-DEFAULT`:** `jiwa-cli lint <score.json>` defaults to `choral`, exits `0`, emits compact JSON array with `"rulePackId":"choral"` on violating scores and `[]\n` on *Abide With Me* (`web/src/editor/adapters/demoAbideWithMe.json`).
    2. **`F-AC4-FLAGS`:** Verify all flag forms before and after positional target plus `--` and stdin:
       - `lint --pack none <score.json>` -> exit `0`, stdout strictly `"[]\n"` (not `"null\n"`).
       - `lint <score.json> --pack=strings` -> exit `0`, detects string quartet violations (kills `M-AC4-1` `flag.FlagSet` mutant).
       - `lint --pack keyboard -` -> exit `0`, checks 2-staff piano range without parallel-fifth false positives.
       - `lint --rules <tight.json> <score.json>` and `lint --rules=<tight.json> -` -> exit `0`, emits diagnostics stamped `"rulePackId":"custom-tight-soprano"`.
       - `lint -- <score.json>` -> exit `0`, treats path after `--` as positional target.
       - `lint --rules - <score.json>` -> exit `0`, reads custom rules from stdin and score from file.
    3. **`F-AC4-ESC`:** Lint a score triggering `TESSITURA_STRAIN` (e.g., soprano G5 MIDI `79` sustained `>= 3/4`); assert raw stdout contains literal `>=` and does **not** contain `\u003e=` (kills `M-AC4-2`).
    4. **All 9 Fail-Closed Error Fixtures (`F-AC4-ERR-*`):** Assert exit code `1`, empty `stdout`, and valid `score.DomainError` JSON on `stderr` for:
       - `F-AC4-ERR-MUTEX` (`--pack choral --rules tight.json <score.json>`)
       - `F-AC4-ERR-DUP-PACK` (`--pack choral --pack strings <score.json>`)
       - `F-AC4-ERR-DUP-RULES` (`--rules a.json --rules b.json <score.json>`)
       - `F-AC4-ERR-UNKNOWN-FLAG` (`--bogus <score.json>`)
       - `F-AC4-ERR-MISSING-VAL` (`--pack`, `--rules`, `--pack=`, `--rules=`)
       - `F-AC4-ERR-UNKNOWN-PACK` (`--pack jazz <score.json>`)
       - `F-AC4-ERR-EXTRA-POS` (`a.json b.json`)
       - `F-AC4-ERR-DOUBLE-STDIN` (`--rules - -`)
       - `F-AC4-ERR-BAD-RULES-FILE` (`--rules invalid.json <score.json>` and missing rules file).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestCLILintRulePacks' ./cmd/jiwa-cli/...
  ```
- **`done_when`:** All `TestCLILintRulePacks` subtests and existing CLI tests pass under `-race`.

---

### `CWB-03` — Stateful WASM `RulePackSessionState`, `RulePackPayloadPolicy` & `BridgeHandler` RulePack Protocol
- **`deps`:** `[]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol.go` *(modify)*
  - `cmd/jiwa-wasm/rulepack_bridge.go` *(optional create inside `cmd/jiwa-wasm/` if needed to keep both files comfortably `<= 450` LOC)*
- **Implementation Requirements:**
  - Define `MaxRulePackBytes = 1 << 20` (`1 MiB`), `RulePackPayloadPolicy` value object (`ValidateLength(n int) error`, `ValidateBytes(raw []byte) error` returning `score.ErrPayloadTooLarge`), and 2-method consumer interface `RulePackCatalog` (`List() []lint.RulePackSummary`, `Get(id string) (lint.RulePack, bool)`).
  - Define wire DTOs `SetRulePackRequest` (`packId,omitempty`, `customJson,omitempty`) and `SetRulePackResponse` (`ok`, `activePack`, `diagnostics`, `error,omitempty`).
  - Implement encapsulated `RulePackSessionState` controller owning `catalog`, `defaultPack` (`choral`), and `active`:
    - `NewRulePackSessionState(catalog RulePackCatalog) *RulePackSessionState` initializes `active` to built-in `choral`.
    - `Active() lint.RulePack`, `List() []lint.RulePackSummary`, `Reset()` (restores `choral`).
    - `Apply(reqJSON string) (lint.RulePack, error)`: checks `RulePackPayloadPolicy`, decodes with `DisallowUnknownFields()` + trailing EOF check using pointer fields (`packId *string`, `customJson *string`), enforces strictly one of `packId` or `customJson`, resolves built-in or `lint.ParseRulePackJSON`, and mutates `active` **only** after full validation succeeds.
    - `ResolveOverride(optArg string) (lint.RulePack, error)`: resolves a non-empty built-in ID or raw JSON `RulePack` (`{...}`) without mutating `active`.
  - Wire `BridgeHandler`:
    - Replace hardcoded `h.linter` usage in `nonNilDiagnostics()` with `lint.AnalyzeWithPack(h.session.Snapshot(), h.rulePacks.Active())` (normalizing `nil` to `[]lint.Diagnostic{}`).
    - Reset `h.rulePacks.Reset()` inside `NewSession()` while keeping `SessionInitResponse` unchanged.
    - Add `ListRulePacks() string`, `SetRulePack(reqJSON string) string`, `RejectRulePack(err error) string`, and variadic `Lint(optPackArg ...string) string` (evaluating `active` when omitted/blank/`"undefined"`/`"null"`, or stateless `ResolveOverride` without mutating `active`, failing closed on invalid override).
  - Keep every non-test file `<= 500` LOC, every function `<= 50` LOC, nesting `<= 3`, and import zero external packages (never `regexp`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/...
  ```
- **`done_when`:** All existing `cmd/jiwa-wasm` protocol tests pass with `-race`, `BridgeHandler` exposes `ListRulePacks`, `SetRulePack`, `RejectRulePack`, and `Lint(optPackArg ...string)`, and every non-test file stays `<= 500` LOC.

---

### `CWB-04` — `syscall/js` Exports (`listRulePacks`, `setRulePack`, `lint`) with `js.TypeUndefined`/`1 MiB` Guards & Protocol Tests
- **`deps`:** `["CWB-03"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/main.go` *(modify)*
  - `cmd/jiwa-wasm/protocol_test.go` *(modify)*
- **Implementation Requirements:**
  - In `cmd/jiwa-wasm/main.go`:
    - Add `extractBoundedString(arg, objectCtor js.Value, policy RulePackPayloadPolicy) (string, error)` that checks UTF-16 `objectCtor.Invoke(arg).Get("length").Int()` against `policy.ValidateLength` **before** calling `arg.String()`, then validates UTF-8 `len(raw)` after conversion.
    - Register `listRulePacks`: returns `"[]"` if `handler == nil`, otherwise `handler.ListRulePacks()`.
    - Register `setRulePack`: returns `disposedErr` if `handler == nil`; guards `len(args) < 1 || args[0].Type() == js.TypeUndefined || args[0].Type() == js.TypeNull` and `args[0].Type() != js.TypeString` via `handler.RejectRulePack(score.NewDomainError(score.ErrInvalidScore, ...))`; extracts bounded string (returning `handler.RejectRulePack(err)` on `> 1 MiB` `ErrPayloadTooLarge`); delegates to `handler.SetRulePack(reqJSON)`.
    - Update `lint`: returns `"[]"` if `handler == nil`; guards `len(args) == 0 || args[0].Type() == js.TypeUndefined || args[0].Type() == js.TypeNull` to call `handler.Lint()` cleanly; rejects non-string args or `> 1 MiB` strings via `handler.errorResponse(...)`; delegates non-empty strings to `handler.Lint(optPack)`.
    - Ensure all new exports use `register(...)` so `dispose()` releases every `js.Func`.
  - In `cmd/jiwa-wasm/protocol_test.go`, add `TestWasmProtocolRulePacks` covering all `AC-5` and `AC-6` fixtures from `03c-test-fixtures.md`:
    1. **`F-AC5-LIST`:** `ListRulePacks()` returns 4 summaries in exact order `["choral", "strings", "keyboard", "none"]` with raw JSON containing `"builtIn":true`.
    2. **`F-AC5-STATE`:** On an SATB score with a soprano MIDI `70` note:
       - `SetRulePack({"packId":"choral"})` -> `ok: true`, `Lint()` returns `[]`.
       - `SetRulePack({"customJson": <J-CUSTOM-TIGHT-SOPRANO>})` -> `ok: true`, `activePack.id == "custom-tight-soprano"`, `activePack.builtIn == false`, diagnostics stamped `"rulePackId":"custom-tight-soprano"`.
       - Verify `activePack` persists across `Lint()`, `Dispatch`, `ParseDslAndApply`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`, and `NewPreset`.
       - Call `Lint("none")` -> returns `"[]"` **without** mutating `activePack` (subsequent `Lint()` still emits `custom-tight-soprano` diagnostics).
       - Call `NewSession()` -> resets `activePack` back to `choral`.
    3. **`F-AC5-UNDEF`:** `Lint()`, `Lint("")`, `Lint("undefined")`, and `Lint("null")` all evaluate `activePack` cleanly with zero error; also verify `GOOS=js GOARCH=wasm go build ./cmd/jiwa-wasm` compiles `main.go` cleanly.
    4. **`F-AC5-1MIB`:** `RulePackPayloadPolicy.ValidateLength((1<<20)+1)` and `SetRulePack` with a `(1<<20)+1`-byte payload return `{ ok: false, error: { code: "ErrPayloadTooLarge" } }` without mutating `activePack`.
    5. **`F-AC6-ATOMIC`:** With `activePack == choral`, test `""`, `"not-json"`, `"{}"`, `{"packId":"choral","customJson":"{}"}`, `{"packId":"choral","customJson":""}`, `{"packId":"unknown"}`, `{"packId":"choral","extra":1}`, and `{"customJson":"{\"id\":\"\"}"}`; assert every call returns `ok: false`, non-nil `error`, `activePack.id == "choral"`, and subsequent `Lint()` still reflects `choral`.
    6. **`F-AC6-PARITY`:** Verify `TESSITURA_STRAIN` diagnostics emit literal `>=` (no `\u003e=`) and match `lint.AnalyzeWithPack` across `choral`, `strings`, `keyboard`, `none`, and custom JSON.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestWasmProtocolRulePacks' ./cmd/jiwa-wasm/... && GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core-cwb04.wasm ./cmd/jiwa-wasm && rm -f /tmp/jiwa-core-cwb04.wasm
  ```
- **`done_when`:** All `TestWasmProtocolRulePacks` subtests pass with `-race` and `GOOS=js GOARCH=wasm go build ./cmd/jiwa-wasm` succeeds with zero warnings or errors.

---

### `CWB-05` — Wave 2 Verification Gate: `-race` Tests, Unstripped `< 2.5 MB` WASM Gzip, `gate2Parity`, Ontology & Oracle Checks 3–4
- **`deps`:** `["CWB-02", "CWB-04"]`
- **`blast_radius`:**
  - Read-only verification only (zero tracked source edits)
- **Implementation Requirements:**
  - Run full Go race suite across core and both binaries: `go test -race -count=1 ./pkg/core/... ./cmd/...`.
  - Build **unstripped** `GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core-w2.wasm ./cmd/jiwa-wasm` and verify `gzip -c /tmp/jiwa-core-w2.wasm | wc -c` is strictly `< 2,621,440` bytes (`2.50 MiB`, matching `scripts/goal-rule-packs-oracle.sh` Check 1 and `F-AC5-GZIP`).
  - Run `npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts` to verify real browser-runtime WASM boot (`< 300ms`), `raw["lint"](undefined)` (`F-AC5-UNDEF`), latency/heap budgets, stripped `gzip -9 < 2.5 MB`, and byte-identical CLI↔WASM JSON parity across all 11 golden fixtures (`F-AC6-PARITY`).
  - Run `bizwf ontology check --json` and confirm `status: "ok"` (`0` diagnostics).
  - Verify `git diff --name-only` touches **only** Wave 2 exclusive paths (`cmd/jiwa-cli/*`, `cmd/jiwa-wasm/*`) with zero edits to `pkg/core/**`, `web/**`, `docs/ontology.cue`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
  - Run `./scripts/goal-rule-packs-oracle.sh` and confirm Checks 1, 2, 3 (`check:cli-lint-pack-flags`), 4 (`check:wasm-rule-pack-bridge`), and 5 pass (`5/7` after Wave 2; Checks 6 & 7 await Wave 3 and Epic 2).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./cmd/... && \
  GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core-w2.wasm ./cmd/jiwa-wasm && \
  test "$(gzip -c /tmp/jiwa-core-w2.wasm | wc -c)" -lt 2621440 && \
  rm -f /tmp/jiwa-core-w2.wasm && \
  npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- pkg/core web docs/ontology.cue testdata/corpus scripts/goal-rule-packs-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  (./scripts/goal-rule-packs-oracle.sh || true)
  ```
- **`done_when`:** `go test -race`, unstripped WASM gzip `< 2,621,440` B, `gate2Parity.test.ts`, and `bizwf ontology check --json` all exit `0`; zero forbidden files are modified; and `./scripts/goal-rule-packs-oracle.sh` passes Checks 1–5 (`check:cli-lint-pack-flags` and `check:wasm-rule-pack-bridge` green, unblocking Wave 3 `web-rule-pack-editor-ui`).
